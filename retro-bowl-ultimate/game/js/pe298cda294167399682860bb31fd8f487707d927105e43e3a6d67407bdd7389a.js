/*
 * RBC27 kneel-downs: the QB taking a knee is a plain ball down, not a sack.
 *
 * The game has a kneel pose (anim 19, ANIM_KNEEL): a QB who dives well
 * behind the line on a late snap takes a knee instead (s_set_anim). But the
 * ball-down code (s_set_ball_down) calls ANY quarterback downed behind the
 * line of scrimmage a sack: ball state 11, "SACKED!" on screen, a sack on
 * the QB's line and on the nearest defender's. So every kneel, yours or the
 * CPU's, read as a sack.
 *
 * Rule: a QB in the kneel pose when the ball is downed is down where he
 * knelt (ball state 4, like a tackle). No SACKED!, no sack stats. The spot,
 * the yards and the clock are native.
 *
 * RBC27Kneel.take(qb, cont) puts a QB holding the ball in the native kneel
 * pose; cpu-brain.js uses it for the CPU's kneel-downs.
 *
 * Owns: s_set_ball_down (no other file wraps it; RetroBowl.js hand edits
 * inside it credit tackles and roster sacks and still run).
 * Uses: nothing.
 * Online: runs on every device, like the native ball-down code it corrects.
 * Debug toggle: none (plain bug fix).
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27Kneel) return;
  var RBC27 = root.RBC27, OWNER = 'gameplay/kneel';
  var QB = 1, ANIM_KNEEL = 19, BALL_DOWN = 4, BALL_SACKED = 11;
  var OFFENSE = 0x6c, DEFENSE = 0x6d;

  function first(id) {
    if (id === undefined || id === null || id === -4) return null;
    try { var l = root.GetWithArray(id); return l && (Array.isArray(l) ? l[0] : Object.values(l)[0]); } catch (_) { return null; }
  }
  function list(id) {
    try { var l = root.GetWithArray(root.YYASSET_REF(id)); return Array.isArray(l) ? l : Object.values(l || {}); } catch (_) { return []; }
  }
  function masterBall() {
    try { return first(root.global.gmlmaster_ball); } catch (_) { return null; }
  }
  function kneeling(ball) {
    var qb = ball && first(ball.gmlholder);
    return qb && qb.gmloffense && Number(qb.gmlposition) === QB && Number(qb.gmlanim) === ANIM_KNEEL ? qb : null;
  }
  function hasMap(p) { return p && p.gmlpmap && p.gmlpmap !== -4 && p.gmlpmap !== -1; }

  // Every sack count the native sack branch (and the hand-edited roster
  // credit inside it) can touch: the QB, the offense, the defense.
  function sackCounts(qb) {
    var out = [];
    [qb].concat(list(OFFENSE), list(DEFENSE)).forEach(function (p) {
      if (!hasMap(p) || out.some(function (e) { return e.pmap === p.gmlpmap; })) return;
      out.push({pmap: p.gmlpmap, v: root.ds_map_find_value(p.gmlpmap, 'stat_sacks')});
    });
    return out;
  }

  RBC27.hook('s_set_ball_down', OWNER, function (native) {
    return function (inst, other) {
      var ball = masterBall(), qb = kneeling(ball);
      if (!qb) return native.apply(this, arguments);
      var saved = sackCounts(qb), credited = ball.rbDefenderSackCredited;
      var result = native.apply(this, arguments);
      if (Number(ball.gmlstate) === BALL_SACKED) {
        ball.gmlstate = BALL_DOWN;
        ball.rbDefenderSackCredited = credited;
        saved.forEach(function (e) {
          try { root.ds_map_set(e.pmap, 'stat_sacks', e.v); } catch (_) {}
        });
        stats.kneels++;
      }
      return result;
    };
  });

  // The native kneel pose for a QB holding the snap. He stops where he is;
  // the ball goes down on the next frame (s_check_ball_position, ball height 0).
  function take(qb, cont) {
    if (!qb || Number(qb.gmlposition) !== QB) return false;
    qb.speed = 0; qb.hspeed = 0; qb.vspeed = 0;
    root.gml_Script_s_set_anim(qb, cont || qb, ANIM_KNEEL);
    return Number(qb.gmlanim) === ANIM_KNEEL;
  }

  var stats = {kneels: 0};
  root.RBC27Kneel = {owner: OWNER, take: take, kneeling: kneeling, stats: stats, ANIM_KNEEL: ANIM_KNEEL};
})(typeof window !== 'undefined' ? window : globalThis);
