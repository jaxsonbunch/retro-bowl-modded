/*
 * RBC27 timeouts: regulation allotments, dead-ball runoff and CPU timeouts.
 *
 * The game clock only runs during a play and for a few seconds after an
 * in-bounds tackle (s_update_game_timer ticks it while the ball is down);
 * a timeout (gmltimeout_called) stops that.
 *
 * Each team starts both regulation halves with three timeouts, regardless
 * of quarter length. Overtime timeout resets use the existing rules.
 *
 *  Dead-ball runoff. A play can ask for extra seconds to come off after the
 *  whistle (RBC27Timeouts.runoff(cont, seconds)): the CPU's kneel-down takes
 *  about 2 s itself and the rest of its time is the clock running before
 *  the next snap. Those seconds tick off quickly while the ball is down, and
 *  stop if a timeout is called. A timeout called before the next snap gives
 *  back what the runoff already took, as if it was called at the whistle.
 *  So your Stop Clock button on defense works against a kneel. Seconds the
 *  runoff hasn't taken by the next snap are dropped.
 *
 *  CPU timeouts. In a one-player game the CPU
 *  gets the same timeouts you do, each half (the native second-player count
 *  gmltimeouts_p2, which the game already resets at halftime and overtime
 *  and nothing reads in one-player games). After a play ends in bounds,
 *  the CPU calls one on offense or defense when cpu-brain.js says so
 *  (modifier list 'timeout.cpuCall'). It stops the clock the
 *  same way yours does. The in-match scorebug (html5game/scorebug.js) shows
 *  its count under its name (RBC27Timeouts.shown). In CPU Sim both
 *  sidelines get a decision, with the offense asked first.
 *
 * Owns: s_pause_btn_init, s_set_timeouts, s_update_game_timer.
 * Uses: 'timeout.cpuCall' modifiers (value false, ctx {cont, ball}); return
 * true to call a CPU timeout.
 * Online: both players use the same regulation allotment. CPU calls and
 * extra dead-ball runoff are offline only.
 * Debug toggle: none.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27Timeouts) return;
  var RBC27 = root.RBC27, OWNER = 'gameplay/timeouts';
  var BALL_DOWN = 4, BALL_SACKED = 11;
  var REGULATION_TIMEOUTS = 3;

  // The controller's Create event calls this after initializing both
  // timeout counters and before the first kickoff.
  RBC27.hook('s_pause_btn_init', OWNER, function (native) {
    return function (cont, other) {
      if (Number(cont.gmlquarter) === 1) {
        cont.gmltimeouts = REGULATION_TIMEOUTS;
        cont.gmltimeouts_p2 = REGULATION_TIMEOUTS;
      }
      return native.apply(this, arguments);
    };
  });

  // Native commentary advances the quarter before resetting timeouts.
  RBC27.hook('s_set_timeouts', OWNER, function (native) {
    return function (cont, other, count) {
      if (Number(cont.gmlquarter) === 3) count = REGULATION_TIMEOUTS;
      return native.call(this, cont, other, count);
    };
  });

  // One second of runoff per 250 ms: a kneel's 7 s are gone in under 2 s,
  // inside the ~2.5 s the game waits before the next snap, and slow enough
  // to see the clock running and reach Stop Clock.
  var RUNOFF_TICK_MS = 250;

  var cpuCall = RBC27.modifiers('timeout.cpuCall');

  function first(id) {
    if (id === undefined || id === null || id === -4) return null;
    try { var l = root.GetWithArray(id); return l && (Array.isArray(l) ? l[0] : Object.values(l)[0]); } catch (_) { return null; }
  }
  function masterBall() {
    try { return first(root.global.gmlmaster_ball); } catch (_) { return null; }
  }
  function now() {
    try { return Number(root.g_pBuiltIn.get_current_time()); } catch (_) { return Date.now(); }
  }
  function secondsLeft(c) { return Number(c.gmlminutes) * 60 + Number(c.gmlseconds); }
  function setSeconds(c, s) {
    s = Math.max(0, Math.round(s));
    c.gmlminutes = Math.floor(s / 60);
    c.gmlseconds = s % 60;
  }
  function cpuGame() { return !RBC27.online() && !RBC27.bothHuman(); }
  function cpuHasBall(c) {
    var pos = Number(c.gmlpossession), human = Number(c.gmlhuman_team);
    return (pos === 0 || pos === 1) && (human === 0 || human === 1) && pos !== human;
  }
  // The ball is down in bounds after an offensive play (a tackle or a sack)
  // and the clock would keep running: what native s_update_game_timer ticks.
  function downInBounds(c, ball) {
    var st = ball ? Number(ball.gmlstate) : NaN;
    if (st !== BALL_DOWN && st !== BALL_SACKED) return null;
    var carrier = first(ball.gmlholder);
    if (!carrier || !carrier.gmloffense) return null;
    var down = Number(c.gmldown);
    if (!(down >= 1 && down <= 4) || Number(c.gmlkicking) === 2 || c.gmlcollege_overtime) return null;
    if (down === 4 && Number(carrier.gmlremaining_dist) > 0) return null; // turnover on downs
    try { if (root.gml_Script_s_is_kickoff(c, c, false)) return null; } catch (_) {}
    return carrier;
  }

  // ---- Dead-ball runoff --------------------------------------------------
  var pending = null;
  function runoff(c, seconds) {
    var ball = masterBall();
    seconds = Math.round(Number(seconds));
    if (!c || !ball || !(seconds > 0)) return false;
    pending = {ball: ball, left: seconds, taken: 0, last: 0};
    return true;
  }
  function stepRunoff(c) {
    if (!pending) return;
    var ball = masterBall();
    if (!ball || ball !== pending.ball) { pending = null; return; }  // next play: drop the rest
    if (c.gmltimeout_called) {
      if (pending.taken > 0) { setSeconds(c, secondsLeft(c) + pending.taken); stats.refunded += pending.taken; }
      pending = null;
      return;
    }
    if (Number(ball.gmlstate) !== BALL_DOWN || pending.left <= 0) return;
    var t = now();
    if (pending.last && t - pending.last < RUNOFF_TICK_MS) return;
    var sec = secondsLeft(c);
    if (!(sec > 0)) { pending.left = 0; return; }
    pending.last = t;
    setSeconds(c, sec - 1);
    pending.left--; pending.taken++; stats.runoff++;
  }

  // ---- CPU timeouts ------------------------------------------------------
  function cpuTimeoutsLeft(c) {
    var n = Number(c && c.gmltimeouts_p2);
    return Number.isFinite(n) ? Math.max(0, n) : 0;
  }
  function callCpu(c, ball, defending) {
    var counter = defending ? 'gmltimeouts' : 'gmltimeouts_p2';
    if (!c || !(Number(c[counter]) > 0) || c.gmltimeout_called) return false;
    c[counter]--;
    c.gmltimeout_called = true;
    try {
      var m = RBC27.master();
      if (m && root.ds_map_find_value(m.gmlmap_options, 'op_soundfx')) {
        root.audio_play_sound(root.YYASSET_REF(0x02000006), 1, false);
        root.audio_play_sound(root.YYASSET_REF(0x02000011), 1, false);
      }
    } catch (_) {}
    try { root.gml_Script_s_fieldtxt(ball, c, root.gml_Script_s_str(ball, c, 'match_TimeOut') + '!'); } catch (_) {}
    // The clock is stopped now: your Stop Clock button has nothing to do.
    try { root.instance_destroy(c, root.YYASSET_REF(0x7b)); } catch (_) {}
    stats.cpuCalls++;
    return true;
  }
  var askedFor = null, askedAt;
  function stepCpu(c) {
    if (!cpuGame()) return;
    var ball = masterBall();
    if (!ball) return;
    if (Number(c.gmlstate) === 2 && c.rbCpuClockBall !== ball) {
      c.rbCpuClockBall = ball;
      c.rbCpuKickRunningQuarter = null;
    }
    if (!downInBounds(c, ball)) return;
    if (!c.gmltimeout_called && cpuHasBall(c)) c.rbCpuKickRunningQuarter = Number(c.gmlquarter);
    var sec = secondsLeft(c);
    if (c.gmltimeout_called || !(sec > 0) || (askedFor === ball && askedAt === sec)) return;
    var defenseCanCall = c.gmltimeouts > 0 && RBC27.online() === false && root.RBC27ExhibitionSides?.watching();
    if (cpuTimeoutsLeft(c) <= 0 && !defenseCanCall) return;
    // If it waited for the clock to run down, check again on the next tick.
    askedFor = ball;
    askedAt = sec;
    if (cpuTimeoutsLeft(c) > 0 && cpuCall.apply(false, {cont: c, ball: ball}) === true) {
      if (callCpu(c, ball)) c.rbCpuKickRunningQuarter = null;
    } else if (defenseCanCall) {
      // Ask the same clock logic from the other sideline without switching
      // the real controller's roles, even briefly.
      var view = Object.create(c);
      view.gmlhuman_team = Number(c.gmlpossession);
      view.gmltimeouts_p2 = c.gmltimeouts;
      view.gmltimeouts = c.gmltimeouts_p2;
      if (cpuCall.apply(false, {cont: view, ball: ball}) === true && callCpu(c, ball, true))
        c.rbCpuKickRunningQuarter = null;
    }
  }

  RBC27.hook('s_update_game_timer', OWNER, function (native) {
    return function (c) {
      var result = native.apply(this, arguments);
      if (c && c.gmlminutes !== undefined) {
        try { stepRunoff(c); } catch (e) { pending = null; console.warn('[RBC27] timeouts runoff', e); }
        try { stepCpu(c); } catch (e) { console.warn('[RBC27] timeouts cpu', e); }
      }
      return result;
    };
  });

  var stats = {runoff: 0, refunded: 0, cpuCalls: 0};
  root.RBC27Timeouts = {
    owner: OWNER,
    runoff: runoff,
    pending: function () { return pending ? {left: pending.left, taken: pending.taken} : null; },
    cpuLeft: function (c) { return cpuTimeoutsLeft(c || RBC27.controller()); },
    // The CPU's timeouts to show on the scorebug, or null (no CPU side).
    shown: function (c) {
      c = c || RBC27.controller();
      return c && cpuGame() ? cpuTimeoutsLeft(c) : null;
    },
    callCpu: callCpu,
    stats: stats
  };
})(typeof window !== 'undefined' ? window : globalThis);
