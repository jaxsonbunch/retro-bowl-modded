/*
 * RBC27 dynasty week: the one owner of the week rollover (the compiled
 * s_do_next_week).
 *
 * The native script runs once a week in a college save, after every game of
 * the week has a result (played, Quick Sim or season sim): it moves the
 * season to the next week, trims the hub news, and starts the offseason
 * steps when the season ends.
 *
 * Owns (RBC27.hook, see html5game/mod/core.js):
 *   s_do_next_week(inst, other)
 * Files that need to act at the rollover add a listener instead of wrapping it:
 *   RBC27.week.listen('myThing', {
 *     before: function (ctx) { ... return state; },  // results in, week not moved yet
 *     after:  function (ctx, state) { ... }          // the new week has started
 *   });
 *   ctx = {inst, other, master, week, year} (week/year as they were before).
 * Same order rules as RBC27.matchEnd: the first listener registered sits
 * closest to the native script. A listener that throws is logged and
 * skipped.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27.week) return;
  var RBC27 = root.RBC27, OWNER = 'dynasty/week-events';

  var listeners = [];
  function listen(id, handlers) {
    if (typeof id !== 'string' || !id || !handlers) return false;
    var entry = {id: id, before: handlers.before, after: handlers.after};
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
    catch (e) { try { console.warn('[RBC27] week ' + entry.id + ' (' + phase + ') failed', e); } catch (_) {} }
    return undefined;
  }

  RBC27.hook('s_do_next_week', OWNER, function (native) {
    return function (inst, other) {
      if (!listeners.length) return native.apply(this, arguments);
      var m = RBC27.master();
      var ctx = {inst: inst, other: other, master: m, week: m ? Number(m.gmlweek) : NaN, year: m ? Number(m.gmlyear) : NaN};
      var active = listeners.slice(), states = new Array(active.length);
      for (var i = active.length - 1; i >= 0; i--) states[i] = call(active[i], 'before', ctx);
      var result = native.apply(this, arguments);
      for (var j = 0; j < active.length; j++) call(active[j], 'after', ctx, states[j]);
      return result;
    };
  });

  RBC27.week = {
    listen: listen,
    ids: function () { return listeners.map(function (l) { return l.id; }); }
  };
})(typeof window !== 'undefined' ? window : this);
