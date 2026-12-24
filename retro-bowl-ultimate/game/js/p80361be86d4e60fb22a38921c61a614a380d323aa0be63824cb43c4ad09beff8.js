/*
 * RBC27 play stats: the one owner of which player is credited yards after a
 * live play (s_update_yard_gain), so the in-game stat line, the box score
 * and the season/career totals built from it read right.
 *
 * Sacks. Native s_update_yard_gain sorts a play into "running play" or "pass
 * play" by cont.running_play. A sacked QB never took off (s_qb_run sets that
 * flag), so a sack falls into the pass branch, which was written for a
 * completed catch: it gives the ball carrier a pass attempt and the gain as
 * passing yards, then gives the QB the gain as passing yards again. When
 * the carrier IS the QB, a 7-yard sack took 14 yards off his passing line
 * and added a pass attempt (lower completion %).
 *
 * A sack is already recorded where it happens (s_set_ball_down adds
 * stat_sacks to the QB and the defender), and the QB line shows it under
 * INT/SCK. So this file undoes the pass-branch credit: after a sack the QB's
 * attempts, passing yards and long are what they were before the play.
 * Sack yards don't go into his rushing either: native never lets a QB's
 * negative runs lower his rushing (the running branch only credits a QB on
 * a gain), and NFL-style scoring keeps sack yards off the QB's own line.
 *
 * Rule: the ball is downed in the QB's hands on a play that was not a run,
 * for no gain or a loss. Anything that gained yards is left to native.
 *
 * Owns: s_update_yard_gain (hand-edited in RetroBowl.js for TD credit; that
 * edit is left as is and still runs inside this wrapper).
 * Uses: nothing.
 * Online: runs on every device, like the native stat code it corrects.
 * Debug toggle: none (plain bug fix).
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27PlayStats) return;
  var RBC27 = root.RBC27, OWNER = 'gameplay/play-stats';
  var QB = 1;
  var FIELDS = ['stat_attempts', 'stat_yards', 'stat_longest'];

  function first(id) {
    if (id === undefined || id === null || id === -4) return null;
    if (typeof id === 'object' && id.gmlposition !== undefined) return id;
    try {
      var list = root.GetWithArray(id);
      return list && list[0];
    } catch (_) { return null; }
  }
  function num(v) { v = Number(v); return Number.isFinite(v) ? v : 0; }

  // Before native runs: if this play can only end as a sack (QB holding the
  // ball, not a run), remember his passing fields.
  function snapshot(ball, cont) {
    if (!ball || !cont || cont.gmlrunning_play) return null;
    var holder = first(ball.gmlholder);
    if (!holder || Number(holder.gmlposition) !== QB || !holder.gmloffense) return null;
    var pmap = holder.gmlpmap;
    if (!pmap || pmap === -1) return null; // native skips a falsy map too
    var saved = {pmap: pmap};
    FIELDS.forEach(function (k) { saved[k] = root.ds_map_find_value(pmap, k); });
    return saved;
  }
  // After native: put them back unless the play somehow gained yards.
  function restore(saved) {
    if (!saved) return false;
    if (num(root.ds_map_find_value(saved.pmap, 'stat_yards')) > num(saved.stat_yards)) return false;
    FIELDS.forEach(function (k) { root.ds_map_set(saved.pmap, k, saved[k]); });
    return true;
  }

  RBC27.hook('s_update_yard_gain', OWNER, function (native) {
    return function (ball) {
      var saved = null;
      try { saved = snapshot(ball, RBC27.controller()); }
      catch (e) { console.warn('[RBC27 play stats] snapshot failed', e); }
      var cont = RBC27.controller();
      var liveBall = ball;
      var holder = liveBall && first(liveBall.gmlholder);
      var state = liveBall && Number(liveBall.gmlstate);
      var result = native.apply(this, arguments);
      RBC27.modifiers('play.resolved').apply(false, {ball:liveBall, cont:cont, holder:holder, state:state});
      try { restore(saved); }
      catch (e) { console.warn('[RBC27 play stats] sack fix failed', e); }
      return result;
    };
  });

  root.RBC27PlayStats = {snapshot: snapshot, restore: restore};
})(typeof window !== 'undefined' ? window : null);
