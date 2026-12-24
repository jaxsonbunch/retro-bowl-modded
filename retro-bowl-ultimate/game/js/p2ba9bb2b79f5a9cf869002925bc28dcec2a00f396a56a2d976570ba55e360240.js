/*
 * RBC27 match end: the one owner of full time (the compiled s_end_match).
 *
 * The native script runs once when a played match finishes: it records the
 * result, folds game stats into season totals, updates the coach rating and
 * sets the controller's comm_stage to 31. A Quick Sim never reaches it.
 *
 * Owns (RBC27.hook, see html5game/mod/core.js):
 *   s_end_match(inst, other, outcome)   outcome 1 = win, -1 = loss, 0 = tie
 * Files that need to act at full time add a listener instead of wrapping it:
 *   RBC27.matchEnd.listen('myThing', {
 *     route: function (ctx) { ... }, // true only for a separate save format that owns settlement
 *     before: function (ctx) { ... return state; },   // ahead of native
 *     after:  function (ctx, state) { ... }           // once native returns
 *   });
 *   ctx = {inst, other, outcome}; whatever before returns is passed to after.
 * Files that only need to know the match is over (drawn every frame, for
 * example) ask RBC27.matchEnd.over(controller) instead.
 *
 * Order: listeners nest the way the wraps they replaced did. The first one
 * registered sits closest to the native script, so `before` calls run from
 * the last registered to the first, and `after` calls from the first to the
 * last. Registration order is index.html load order (coach-ladder.js,
 * morale-roles.js, career-week.js, career-matchday.js today).
 *
 * A listener that throws is logged and skipped; the native script and the
 * other listeners still run. If the native script itself throws, no `after`
 * runs (as with the old wraps).
 *
 * Online: Head to Head matches end through the same native script; each
 * listener decides for itself whether it applies (the dynasty and career
 * ones check their own mode).
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27.matchEnd) return;
  var RBC27 = root.RBC27, OWNER = 'gameplay/match-end';
  var FULL_TIME_STAGE = 31; // controller comm_stage s_end_match sets

  var listeners = [];
  function listen(id, handlers) {
    if (typeof id !== 'string' || !id || !handlers) return false;
    var entry = {id: id, route: handlers.route, before: handlers.before, after: handlers.after};
    for (var i = 0; i < listeners.length; i++) {
      if (listeners[i].id === id) { listeners[i] = entry; return true; }
    }
    listeners.push(entry);
    return true;
  }
  function call(entry, phase, ctx, state) {
    var fn = entry[phase];
    if (typeof fn !== 'function') return undefined;
    try { return fn(ctx, state); }
    catch (e) { try { console.warn('[RBC27] match end ' + entry.id + ' (' + phase + ') failed', e); } catch (_) {} }
    return undefined;
  }

  RBC27.hook('s_end_match', OWNER, function (native) {
    return function (inst, other, outcome) {
      var active = listeners.slice(), states = new Array(active.length);
      var ctx = {inst: inst, other: other, outcome: outcome};
      // A separate offline save must settle instead of running college
      // season writes or any listeners that depend on those writes.
      for (var k = 0; k < active.length; k++)
        if (active[k].route && !RBC27.online() && call(active[k], 'route', ctx) === true) return;
      for (var i = active.length - 1; i >= 0; i--) states[i] = call(active[i], 'before', ctx);
      var result = native.apply(this, arguments);
      for (var j = 0; j < active.length; j++) call(active[j], 'after', ctx, states[j]);
      return result;
    };
  });

  RBC27.matchEnd = {
    listen: listen,
    ids: function () { return listeners.map(function (l) { return l.id; }); },
    over: function (controller) {
      return Number(controller && controller.gmlcomm_stage) === FULL_TIME_STAGE;
    }
  };
})(typeof window !== 'undefined' ? window : this);
