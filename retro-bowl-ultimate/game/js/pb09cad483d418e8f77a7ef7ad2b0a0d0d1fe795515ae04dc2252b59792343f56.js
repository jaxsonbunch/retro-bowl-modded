/* RBC27 CPU brain (Realism only): the CPU plays to its roster and learns you.
 *
 * Today every CPU team plays the same way whoever is on its roster: run or
 * pass from a fixed down-and-distance table (RBDefense.passChance), the QB
 * throws to whoever is most open, and the defense never notices that you
 * run every play. Under Realism this file adds, each behind a debug toggle
 * while it is tested:
 *
 *  cpuIdentity  The CPU offense leans to its strength: its QB + receivers
 *               against its back, compared by rating, moves early-down pass
 *               calls up to 12 points either way. It also leans away from
 *               your stronger unit (your DBs against your front, up to 8).
 *               Its QB looks for its best receiver first (a bonus in the
 *               read score, RBDefense.passReadScore), when he is clearly
 *               better than the rest.
 *  cpuLearnsYou The CPU defense keeps a count of your runs and passes by
 *               situation (down and distance). Run a lot and its defenders
 *               read your handoffs sooner (up to half the read time); pass
 *               a lot and they sit back, so a run surprises them. Mixing it
 *               up beats it. Reads only: nobody gets faster.
 *  cpuFourth    The CPU goes for it on 4th and short in plus territory
 *               instead of always punting (the native coach only goes for
 *               it when trailing late).
 *  cpuSmartFourth  On by default: trailing in the 4th, 4th downs
 *               follow scores needed and time left (see its section).
 *
 * How strongly each one plays follows the CPU's reads level
 * (RBC27Difficulty.brain: Freshman 25% .. Heisman 100%), so the Difficulty
 * button still decides how smart the other coach is, and in a dynasty the
 * CPU head coach's rating moves it x0.75 to x1.25.
 *
 *  cpuCoverage  Your favorite receiver (40%+ of 5+ throws) draws the deep
 *               help (defense-rework.js 'defense.shade'), and a QB who holds
 *               the ball (average 1.6-3 s) sees more zone pressure, up to +25
 *               points ('defense.blitzChance').
 *  cpuGameManagement  On (Realism, offline; debug off-switch): a CPU head coach who calls
 *                     the game on what he has seen, never on hidden
 *                     information or buffs. How often he gets each call
 *                     right follows the reads level and his coach rating
 *                     (smarts(), one roll per snap). Adds, without
 *                     repeating what the live switches already do:
 *                     - 4th downs outside the late comeback (cpuSmartFourth
 *                       keeps that): go / kick / punt by expected points,
 *                       pricing the field goal with the engine's own odds,
 *                       nudged by the coach's appetite for risk;
 *                     - an early-down call sheet: what has worked for it
 *                       this game (its own yards per run and per pass, from
 *                       finished snaps), a change-up after stuffed runs, the
 *                       score in the second half, a light box at the snap;
 *                     - 3rd-down / red-zone / hot-route QB reads (end zone
 *                       only; sideline reads stay with cpuSidelineReads);
 *                     - end of the first half: score before the break
 *                       instead of the native kneel-it-out;
 *                     - defensive calls from your habits by situation
 *                       ('defense.coverageWeights' / 'defense.front',
 *                       defense-rework.js applies them) and deep help on a
 *                       lane you keep throwing to.
 *  cpuClock     Two-minute drill from 2:00 of the 4th when down one score
 *               (sideline and sticks count more in its reads), protect a
 *               4th-quarter lead from 2:00, and kneel when the clock can run
 *               out even if you use your timeouts (native kneel pose,
 *               gameplay/kneel.js; the time after the whistle is runoff
 *               your timeout stops, gameplay/timeouts.js).
 *
 * Owns: RBDefense.passChance, RBDefense.passReadScore, RBDefense.clockSituation,
 * RBDefense.startOffense (adds 'cpu.passDelay' modifiers), s_go_for_it_or_not
 * (RBC27.hook). Adds a 'run.readDelay' modifier (defense-rework.js owns the
 * read) and a 'pass.released' modifier (passing.js) to count your throws.
 * Offline only, and only with the REALISM switch on.
 *
 * CPU timeouts (every mode, timeouts.js): the CPU manages the clock on
 * offense and stops it on defense late when trailing, through 'timeout.cpuCall'.
 *
 * Endgame (all modes, not Realism; see the section near the end): owns
 * s_update_commentary (including the 'commentary.before' modifier for
 * overtime transitions) for two CPU coach decisions the native commentary
 * script made on its own: a stalled simulated drive late in the 4th asks
 * the coach (go for it when it needs a touchdown) instead of kicking, and
 * when the CPU onside-kicks. phases.js layers the CPU two-point try on the
 * same script.
 */
(function (root) {
  'use strict';
  if (root && root.RBC27) {
    root.RBC27.knobs('CPU brain', [
      {key: 'cpuIdentity', label: 'CPU brain: offense leans to its strengths and away from yours, QB looks for his best receiver', toggle: true, on: true, fixed: true},
      {key: 'cpuLearnsYou', label: 'CPU brain: defense learns your run/pass habits by situation', toggle: true, on: true, fixed: true},
      {key: 'cpuFourth', label: 'CPU brain: goes for it on 4th and short in plus territory', toggle: true, on: true},
      {key: 'cpuCoverage', label: 'CPU brain: deep help shades your favorite receiver, blitzes come when you hold the ball', toggle: true, on: true, fixed: true},
      {key: 'cpuGameManagement', label: 'CPU brain: game management (4th downs by points, calls on what worked, end of half, defense calls on your habits)', toggle: true, on: true},
      {key: 'cpuClock', label: 'CPU brain: two-minute drill from 2:00, runs out the clock and kneels with a late lead', toggle: true, on: true}
    ]);
  }
  if (root && root.RBC27) {
    root.RBC27.knobs('CPU brain', [
      {key: 'cpuScramble', label: 'CPU running QBs: fast QBs scramble when the rush comes and sometimes keep it on run plays; slow QBs throw it away', toggle: true, on: true, fixed: true}
    ]);
  }
  if (!root || !root.RBC27 || !root.RBDefense || root.__rbc27CpuBrain) return;
  root.__rbc27CpuBrain = true;
  var RBC27 = root.RBC27, OWNER = 'gameplay/cpu-brain';
  var OFFENSE = 0x6c, DEFENSE = 0x6d;
  var MANAGEMENT = {window: 120, exchangeSeconds: 10, fieldGoalDrive: 30, touchdownDrive: 40,
    cpuFourthMargin: 0.45, cpuScoutWeight: 0.02, cpuScriptTilt: 0.10, cpuHabitCalls: 0.5};
  RBC27.knobs('CPU brain', [
    {key: 'cpuFourthMargin', label: 'CPU game management: points going for it must beat a kick or punt by (bold coaches less)', min: 0, max: 1.5, step: .05, base: MANAGEMENT.cpuFourthMargin, plain: true},
    {key: 'cpuScoutWeight', label: 'CPU game management: early-down pass lean per yard its passes out-gain its runs', min: 0, max: .05, step: .005, base: MANAGEMENT.cpuScoutWeight, plain: true},
    {key: 'cpuScriptTilt', label: 'CPU game management: run (ahead) or pass (behind) lean with a 14+ point game in the 4th', min: 0, max: .25, step: .01, base: MANAGEMENT.cpuScriptTilt, plain: true},
    {key: 'cpuHabitCalls', label: 'CPU game management: how far its defensive calls follow your run/pass habit', min: 0, max: 1, step: .05, base: MANAGEMENT.cpuHabitCalls, pct: true}
  ]);
  RBC27.feature({id: 'cpuGameManagement', area: 'gameplay', name: 'CPU game management',
    default: true, online: 'off', tuning: MANAGEMENT});

  function knob(key) {
    var k = root.RBC27Knobs;
    return !!(k && k.knob(key));
  }
  function realism(cont) {
    var r = root.RBC27Realism;
    return !!(r && typeof r.active === 'function' && r.active(cont)) && !RBC27.online();
  }
  function on(key, cont) { return knob(key) && realism(cont); }
  function managesGame(c) {
    return realism(c) && !RBC27.bothHuman() && RBC27.on('cpuGameManagement');
  }
  // Share of each effect by the CPU's reads level 1-4.
  function scale(cont) {
    var b = 3;
    try { b = Number(root.RBC27Difficulty.brain(cont)) || 3; } catch (_) {}
    var share = [0, 0.25, 0.5, 0.75, 1][Math.max(1, Math.min(4, Math.round(b)))];
    return Math.max(0, Math.min(1.15, share * coachFactor(cont)));
  }
  // Dynasty: a better CPU head coach (dynasty-coaches.js rates them, about
  // -2.5 to +2.5) adapts more, a poor one less: x0.75 to x1.25. Exhibition
  // and coaches off: x1. A coaching hire changes how a rival plays you.
  function coachFactor(cont) {
    return 1 + 0.1 * coachQuality(cont);
  }
  // The CPU head coach's rating, -2.5..2.5 (0: exhibition, no coach data).
  function coachQuality(cont) {
    var C = root.RBC27Coaches;
    if (!C || !cont || !Array.isArray(cont.gmlteam) || root.global && root.global.gmlexhibition) return 0;
    try {
      var cpu = cont.gmlteam[1 - Number(cont.gmlhuman_team)];
      if (!root.ds_exists(cpu, 1)) return 0;
      var q = typeof C.quality === 'function' ? Number(C.quality(cpu)) : Number(root.ds_map_find_value(cpu, 'rb_coach_q'));
      return Number.isFinite(q) ? Math.max(-2.5, Math.min(2.5, q)) : 0;
    } catch (_) { return 0; }
  }
  // cpuGameManagement: the chance the coach makes the smart call this snap
  // (Freshman 25% .. Heisman 100%, x0.75-1.25 by coach rating). One roll
  // per snap, so a call never flickers within a play. Below it, the
  // native call stands: a weaker coach is predictable, not cheated.
  function smarts(cont) { return Math.min(1, scale(cont)); }
  var smartRoll = {key: null, ok: false};
  function callKey(c) {
    var sc = c.gmlteam_score || [];
    return [c.gmlquarter, c.gmlpossession, c.gmldown, c.gmlyards, c.gmlscrimmage, sc[0], sc[1]].join('|');
  }
  function smartCall(c) {
    var key = callKey(c);
    if (smartRoll.key !== key) smartRoll = {key: key, ok: Math.random() < smarts(c)};
    return smartRoll.ok;
  }
  function list(id) {
    try { var l = root.GetWithArray(root.YYASSET_REF(id)); return Array.isArray(l) ? l : Object.values(l || {}); } catch (_) { return []; }
  }
  function attr(p, key) {
    if (!p || p.gmlpmap == null || p.gmlpmap === -4) return 5;
    try {
      var v = Number(root.gml_Script_s_get_attribute(p, p, p.gmlpmap, key));
      return Number.isFinite(v) && v > 0 ? v : 5;
    } catch (_) { return 5; }
  }
  function avg(a) { return a.length ? a.reduce(function (s, v) { return s + v; }, 0) / a.length : null; }
  function cpuHasBall(cont) {
    var pos = Number(cont && cont.gmlpossession), human = Number(cont && cont.gmlhuman_team);
    return (pos === 0 || pos === 1) && (human === 0 || human === 1) && pos !== human;
  }
  function humanHasBall(cont) {
    var pos = Number(cont && cont.gmlpossession), human = Number(cont && cont.gmlhuman_team);
    return (pos === 0 || pos === 1) && pos === human;
  }

  // ---- cpuIdentity -------------------------------------------------------
  // Ratings of the units on the field right now (CPU offense, your defense).
  function units() {
    var off = list(OFFENSE), def = list(DEFENSE), pass = [], run = [], recv = [], cover = [], front = [];
    off.forEach(function (p) {
      var pos = Number(p && p.gmlposition);
      if (pos === 1) pass.push((attr(p, 'skill') + attr(p, 'strength')) / 2);
      else if (pos === 3 || pos === 4) recv.push({p: p, r: (attr(p, 'speed') + attr(p, 'skill')) / 2});
      else if (pos === 2) run.push((attr(p, 'speed') + attr(p, 'strength')) / 2);
      else if (pos === 5) run.push(attr(p, 'strength'));
    });
    recv.sort(function (a, b) { return b.r - a.r; });
    recv.slice(0, 2).forEach(function (x) { pass.push(x.r); });
    def.forEach(function (p) {
      var pos = Number(p && p.gmlposition);
      if (pos === 8 || pos === 9) cover.push((attr(p, 'speed') + attr(p, 'skill')) / 2);
      else if (pos === 6 || pos === 7) front.push((attr(p, 'strength') + attr(p, 'speed')) / 2);
    });
    return {pass: avg(pass), run: avg(run), cover: avg(cover), front: avg(front), receivers: recv};
  }
  var lastLean = null;
  function lean(cont) {
    var u = units();
    var own = u.pass !== null && u.run !== null ? Math.max(-1, Math.min(1, (u.pass - u.run) / 3)) : 0;
    // Your cover men better than your front: run at you (negative).
    var yours = u.cover !== null && u.front !== null ? Math.max(-1, Math.min(1, (u.front - u.cover) / 3)) : 0;
    lastLean = {own: own, yours: yours};
    return (0.12 * own + 0.08 * yours) * scale(cont);
  }
  RBC27.hook('RBDefense.passChance', OWNER, function (previous) {
    return function (down, distance) {
      var base = previous.apply(this, arguments), cont = RBC27.controller();
      if (!on('cpuIdentity', cont) || !cpuHasBall(cont)) return base;
      var shift = lean(cont) * (Number(distance) <= 3 ? 0.5 : 1);
      return Math.max(0.1, Math.min(0.97, base + shift));
    };
  });
  // The QB's best receiver gets a read bonus when he is clearly the best
  // (1.5+ rating points over the next man): about 1.5 yards of value.
  RBC27.hook('RBDefense.passReadScore', OWNER, function (previous) {
    return function (read, cont) {
      var score = previous.apply(this, arguments);
      if (read && cpuHasBall(cont)) score += clockReadBonus(read, cont) * Math.min(1, scale(cont));
      if (!read || !on('cpuIdentity', cont) || !cpuHasBall(cont)) return score;
      var r = units().receivers;
      if (r.length >= 2 && r[0].r - r[1].r >= 1.5 && read.player === r[0].p) score += 4 * scale(cont);
      return score;
    };
  });

  // ---- cpuLearnsYou ------------------------------------------------------
  var habits = {}, counted = {};
  function situation(cont) {
    try { return root.RBDefenseRework.classifySituation(cont); } catch (_) { return 'any'; }
  }
  function snapKey(cont) {
    return [cont.gmlquarter, cont.gmlminutes, cont.gmlseconds, cont.gmldown, cont.gmlscrimmage].join('|');
  }
  function count(cont, kind) {
    var key = snapKey(cont);
    if (counted.key === key) return;
    counted.key = key;
    [situation(cont), 'all'].forEach(function (s) {
      var h = habits[s] || (habits[s] = {run: 0, pass: 0});
      h[kind]++;
    });
  }
  // Smoothed run share for this situation, falling back to the whole game.
  function runShare(cont) {
    var h = habits[situation(cont)];
    if (!h || h.run + h.pass < 3) h = habits.all;
    if (!h || h.run + h.pass < 3) return 0.5;
    return (h.run + 1) / (h.run + h.pass + 2);
  }
  // A new match starts a new count.
  var lastMatch = null;
  function freshMatch(cont) {
    if (cont !== lastMatch) {
      lastMatch = cont;
      habits = {}; counted = {}; targets = {}; holds = []; lanes = [];
      rushHistory = []; rushSnap = null; hotScanAt = 0;
      runResults = []; lastRunBall = null; changeupSnaps = 0; ownSnaps = []; ownSnap = null;
      laneShade = {key: null, receiver: null};
    }
  }
  RBC27.modifiers('pass.released').add('cpuBrainCount', function (result, ctx) {
    var cont = RBC27.controller();
    if (!cont || !humanHasBall(cont) || !on('cpuLearnsYou', cont)) return;
    freshMatch(cont);
    count(cont, 'pass');
  });
  RBC27.modifiers('run.readDelay').add('cpuBrainReads', function (delay, ctx) {
    var cont = ctx && ctx.cont;
    if (!cont || !humanHasBall(cont) || !on('cpuLearnsYou', cont)) return delay;
    freshMatch(cont);
    var s = runShare(cont), k = scale(cont);
    count(cont, 'run');
    // Expecting the run: read it up to 50% sooner. Expecting the pass: up
    // to 30% later, so a well-timed run catches them sitting back.
    var f = s >= 0.5 ? 1 - 0.5 * k * (s - 0.5) * 2 : 1 + 0.3 * k * (0.5 - s) * 2;
    return Number(delay) * f;
  });

  // ---- Defensive calls from your habits (cpuGameManagement) --------------
  // The calls are made before the snap from plays you have already run
  // (the cpuLearnsYou count by situation). Run it a lot on, say, 2nd and
  // short and the defense loads the box with man coverage and a pinched
  // front; throw it a lot and it drops into zone with a spread front. Mix
  // it up (40-60%) and the native calls stand. Nobody reads faster or runs
  // faster for it: the right call just puts bodies where you have been going.
  var RUN_ROW = [30, 50, 15, 5, 0], PASS_ROW = [0, 15, 40, 45, 0];
  function habitPull(cont) {
    if (!cont || !humanHasBall(cont) || !managesGame(cont) || !on('cpuLearnsYou', cont)) return 0;
    freshMatch(cont);
    var h = habits[situation(cont)];
    if (!h || h.run + h.pass < 4 || !smartCall(cont)) return 0;
    var s = (h.run + 1) / (h.run + h.pass + 2);
    return s >= .6 ? Math.min(1, (s - .5) * 2) : s <= .4 ? -Math.min(1, (.5 - s) * 2) : 0;
  }
  RBC27.modifiers('defense.coverageWeights').add('cpuBrainHabits', function (row, ctx) {
    var pull = habitPull(ctx && ctx.cont);
    if (!pull) return;
    var k = Math.abs(pull) * RBC27.value('cpuGameManagement', 'cpuHabitCalls');
    var target = pull > 0 ? RUN_ROW : PASS_ROW;
    var sum = row.reduce(function (a, w) { return a + w; }, 0) - row[4];
    habitStats[pull > 0 ? 'run' : 'pass']++;
    return row.map(function (w, i) { return i === 4 ? w : w * (1 - k) + k * target[i] * sum / 100; });
  });
  RBC27.modifiers('defense.front').add('cpuBrainHabits', function (front, ctx) {
    var pull = habitPull(ctx && ctx.cont);
    if (!pull || Math.random() >= Math.abs(pull) * RBC27.value('cpuGameManagement', 'cpuHabitCalls') * 1.4) return;
    return pull > 0 ? 'pinched' : 'spread';
  });
  var habitStats = {run: 0, pass: 0};

  // ---- cpuFourth ---------------------------------------------------------
  // Native coach: comm_stage 5 punt, 6 field goal, 24 go for it.
  var coachAsked = false;   // see "Endgame" below
  RBC27.hook('s_go_for_it_or_not', OWNER, function (previous) {
    return function (inst, other) {
      coachAsked = true;
      var result = previous.apply(this, arguments), c = inst;
      if (!c || !cpuSide(c)) return result;
      // The specific fourth-quarter playtest gets first choice. If it
      // leaves the call open, use the general game-management rules.
      if (smartFourth(c)) return result;
      if (managesGame(c) && chooseFourthDown(c)) return result;
      if (mustKeepPossession(c)) { c.gmlcomm_stage = 24; return result; }
      if (Number(c.gmlcomm_stage) === 24) return result;
      if (!on('cpuFourth', c)) return result;
      var togo = Number(c.gmlyards), spot = Number(c.gmlscrimmage), q = Number(c.gmlquarter);
      var pos = Number(c.gmlpossession), own = Number(c.gmlteam_score && c.gmlteam_score[pos]) || 0;
      var opp = Number(c.gmlteam_score && c.gmlteam_score[1 - pos]) || 0;
      if (q >= 4 && own - opp >= 9) return result;   // protecting a lead: kick
      // 4th and 1 from the own 40 on; 4th and 2 from the opponent's 35 to 13.
      var fit = (togo <= 1 && spot >= -10 && spot <= 49) || (togo <= 2 && spot >= 15 && spot <= 37);
      if (fit && Math.random() < 0.3 + 0.55 * scale(c)) c.gmlcomm_stage = 24;
      return result;
    };
  });

  // ---- cpuCoverage -------------------------------------------------------
  // Who you throw to and how long you hold it, counted per match from each
  // release. The target is the receiver closest to the throw's line.
  var targets = {}, holds = [], lanes = [];
  function angleGap(a, b) { var d = Math.abs(((a - b) % 360 + 540) % 360 - 180); return d; }
  function throwTarget(b) {
    var dir = Number(b && b.gmldirec), best = null, bestGap = 18;
    if (!Number.isFinite(dir)) return null;
    list(OFFENSE).forEach(function (r) {
      var pos = Number(r && r.gmlposition);
      if (!r || r.gmldead || pos < 2 || pos > 4) return;
      var g = angleGap(dir, root.point_direction(b.x, b.y, r.x, r.y));
      if (g < bestGap) { bestGap = g; best = r; }
    });
    return best;
  }
  function keyOf(r) { return r && r.gmlpmap != null && r.gmlpmap !== -4 ? 'p' + r.gmlpmap : r ? 'n' + r.gmlinum : null; }
  RBC27.modifiers('pass.released').add('cpuBrainTargets', function (result, ctx) {
    var cont = RBC27.controller();
    if (!cont || !humanHasBall(cont) || !on('cpuCoverage', cont)) return;
    freshMatch(cont);
    var r = throwTarget(ctx && ctx.ball), k = keyOf(r);
    if (k) {
      targets[k] = (targets[k] || 0) + 1;
      if (managesGame(cont)) rememberLane(r.y);
    }
    var held = root.g_pBuiltIn.get_current_time() - Number(cont.gmlplay_start);
    if (Number.isFinite(held) && held > 0 && held < 15000) { holds.push(held); if (holds.length > 8) holds.shift(); }
  });
  // Your favorite: 5+ throws in the match and 40%+ of them to one man.
  function favorite() {
    var total = 0, best = null, n = 0;
    for (var k in targets) { total += targets[k]; if (targets[k] > n) { n = targets[k]; best = k; } }
    if (total < 5 || n / total < 0.4) return null;
    var live = list(OFFENSE).filter(function (r) { return keyOf(r) === best; })[0];
    return live && !live.gmldead ? live : null;
  }
  // React to a seam or outside lane even if several receivers share it.
  // The existing safety shade moves one helper, signposting the space left
  // elsewhere. A true receiver favorite still takes precedence.
  function passLane(y) { return y < 245 ? 0 : y > 355 ? 2 : 1; }
  function rememberLane(y) {
    if (!Number.isFinite(Number(y))) return;
    lanes.push(passLane(Number(y)));
    if (lanes.length > 8) lanes.shift();
  }
  // One pick per snap (the receiver nearest the lane's middle when the
  // play starts), so the safety doesn't hop between receivers mid-route.
  var laneShade = {key: null, receiver: null};
  function laneReceiver(cont) {
    var key = cont ? [cont.gmlquarter, cont.gmlplay_start, cont.gmldown, cont.gmlscrimmage].join('|') : null;
    if (key !== null && laneShade.key === key) return laneShade.receiver && !laneShade.receiver.gmldead ? laneShade.receiver : null;
    var r = pickLaneReceiver();
    laneShade = {key: key, receiver: r};
    return r;
  }
  function pickLaneReceiver() {
    if (lanes.length < 5) return null;
    var counts = [0, 0, 0];
    lanes.forEach(function (lane) { counts[lane]++; });
    var lane = counts.indexOf(Math.max.apply(null, counts));
    if (counts[lane] / lanes.length < .6) return null;
    var center = [190, 300, 410][lane];
    var candidates = list(OFFENSE).filter(function (p) {
      return p && !p.gmldead && Number(p.gmlposition) >= 3 && Number(p.gmlposition) <= 4 &&
        Number.isFinite(Number(p.y)) && passLane(Number(p.y)) === lane;
    });
    candidates.sort(function (a, b) { return Math.abs(a.y - center) - Math.abs(b.y - center); });
    return candidates[0] || null;
  }
  RBC27.modifiers('defense.shade').add('cpuBrainFavorite', function (value, ctx) {
    var cont = ctx && ctx.cont;
    if (!cont || !humanHasBall(cont) || !on('cpuCoverage', cont)) return;
    freshMatch(cont);
    var r = favorite();
    if (r) return {receiver: r, weight: Math.min(1, scale(cont))};
    var lane = managesGame(cont) && smartCall(cont) ? laneReceiver(cont) : null;
    if (lane) return {receiver: lane, weight: .65 * Math.min(1, scale(cont))};
  });
  // Average hold of your last throws: from 1.6 s on the zone-pressure chance
  // climbs, by up to 25 points at 3 s and above (scaled by reads level).
  var HOLD_FROM = 1600, HOLD_FULL = 3000, HOLD_BLITZ = 0.25;
  function holdShare() {
    if (holds.length < 4) return 0;
    var avg = holds.reduce(function (a, b) { return a + b; }, 0) / holds.length;
    return Math.max(0, Math.min(1, (avg - HOLD_FROM) / (HOLD_FULL - HOLD_FROM)));
  }
  RBC27.modifiers('defense.blitzChance').add('cpuBrainHold', function (chance, ctx) {
    var cont = ctx && ctx.cont;
    if (!cont || !humanHasBall(cont) || !on('cpuCoverage', cont)) return;
    freshMatch(cont);
    return Number(chance) + HOLD_BLITZ * holdShare() * Math.min(1, scale(cont));
  });

  // ---- Situational reads --------------------------------------------------
  var rushHistory = [], rushSnap = null, hotScanAt = 0;
  function repeatedRush(c, elapsed, pressure) {
    freshMatch(c);
    var snap = [c.gmlquarter, c.gmlplay_start, c.gmldown, c.gmlscrimmage].join('|');
    if (snap !== rushSnap && elapsed >= 450) {
      rushSnap = snap; hotScanAt = 0;
      rushHistory.push(pressure <= 44 ? 1 : 0);
      if (rushHistory.length > 5) rushHistory.shift();
    }
    return rushHistory.length >= 3 &&
      rushHistory.reduce(function (n, hit) { return n + hit; }, 0) >= Math.ceil(rushHistory.length * .6);
  }
  function lightBox(c) {
    var scrimmage = Number(c.gmlx_scrim), defense = list(DEFENSE).filter(function (p) {
      return p && !p.gmldead && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y));
    });
    return Number.isFinite(scrimmage) && defense.length >= 7 && defense.filter(function (p) {
      return Math.abs(p.x - scrimmage) <= 145 && Math.abs(p.y - 300) <= 112;
    }).length <= 4;
  }
  function readDepth(read) {
    return (Number(read.depth) || 0) + Math.max(0, Math.min(10, Number(read.projectedGain) || 0));
  }
  function gameReadScore(read, yards, down, goal, hot, closing) {
    var depth = readDepth(read), score = Number(read.quality) || 0;
    score += Math.min(depth, yards) * 2;
    if (down >= 3) score += depth >= yards ? 18 : -Math.min(18, (yards - depth) * 4);
    // A red-zone catch has less space for YAC. Favor an actual route
    // into the end zone over a projection that relies on breaking a tackle.
    if (goal <= 20) {
      score += Number(read.depth) >= goal ? (down >= 3 ? 20 : 11) : 0;
      score -= Math.max(0, (Number(read.depth) || 0) - goal - 5) * 1.6;
    }
    // Last shot before a kick: a real route into the end zone. Where the
    // clock stops is cpuSidelineReads' call (sidelineRead runs after this).
    if (closing && Number(read.depth) >= goal) score += 20;
    if (hot && depth >= 1 && depth <= 9) score += down >= 3 && depth < yards ? 6 : 21;
    return score;
  }
  function tacticalRead(ai, qb, c, original, elapsed, pressure) {
    var down = Number(c.gmldown), yards = Math.max(1, Number(c.gmlyards) || 10);
    var goal = 50 - Number(c.gmlscrimmage);
    var close = closingDrive(c), shot = close && close.play === 'take-shot';
    var hot = repeatedRush(c, elapsed, pressure) && pressure <= 50;
    if (!original.target) {
      if (!hot || elapsed < 520 || elapsed - hotScanAt < 100) return original;
      hotScanAt = elapsed;
    } else if (!hot && !shot && down < 3 && !(goal <= 20)) return original;
    var defenders = list(DEFENSE), best = null, bestScore = -Infinity;
    var current = original.target && ai.receiverRead(original.target, defenders, qb, c);
    if (current) bestScore = gameReadScore(current, yards, down, goal, hot, shot) + 5;
    var distanceLimit = ai.qbMaxPassPixels(qb, c);
    list(OFFENSE).forEach(function (receiver) {
      if (!receiver || receiver === original.target || receiver.gmldead ||
          Math.hypot(receiver.x - qb.x, receiver.y - qb.y) > distanceLimit) return;
      var read = ai.receiverRead(receiver, defenders, qb, c);
      if (!read || !read.open || read.dangerous || Number(read.projectedSeparation) < 31 ||
          ai.cpuThrowLaneBlocked(qb, receiver, defenders)) return;
      var depth = readDepth(read);
      if (hot && !original.target && !(depth >= 1 && depth <= 9)) return;
      if (!hot && Number(receiver.gmlposition) === 2 && !ai.cpuCheckdownAllowed(c, elapsed, pressure)) return;
      var score = gameReadScore(read, yards, down, goal, hot, shot);
      if (score > bestScore) { bestScore = score; best = read; }
    });
    if (!best) return original;
    return Object.assign({}, original, {target: best.player, release: true, hasCandidate: true,
      forced: false, open: true, deep: Number(best.depth) >= 14});
  }
  if (typeof root.RBDefense.qbDecisionMatrix === 'function') {
    RBC27.hook('RBDefense.qbDecisionMatrix', OWNER, function (previous) {
      return function (qb, c, elapsed, pressure) {
        var plan = previous.apply(this, arguments);
        if (!plan || !qb || !cpuSide(c)) return plan;
        if (managesGame(c) && smartCall(c)) plan = tacticalRead(this, qb, c, plan, elapsed, pressure);
        return sidelineRead(this, qb, c, plan, elapsed);
      };
    });
  }

  // ---- cpuSidelineReads --------------------------------------------------
  // The QB's first read (qbDecisionMatrix) only values depth in a hurry; it
  // never asks where the clock stops. With this on, a CPU offense in its
  // hurry-up (RBDefense.clockSituation 'hurry') weighs where each catch
  // ends: near a sideline the runner can step out, at the sticks the chains
  // move, in the end zone the game changes. A short catch in the middle
  // keeps the clock running and counts less. How much this matters follows
  // how badly it needs the clock stopped (clockUrgency): no timeouts and
  // under 40 seconds is the most, three timeouts at 2:00 the least.
  // Only safe reads count (open, not dangerous, lane clear): it changes
  // which open man the QB picks, never makes him throw into coverage.
  // Debug toggle cpuSidelineReads (on by default), Realism only, offline.
  var SIDELINE = {sidelineEdgePx: 70, cpuSidelineBonus: 24, cpuMiddlePenalty: 14, cpuSidelineSwitch: 4};
  RBC27.knobs('CPU brain', [
    {key: 'cpuSidelineReads', label: 'CPU brain: in its hurry-up the QB throws to the sideline and the sticks, more with fewer timeouts', toggle: true, on: true},
    {key: 'cpuSidelineBonus', label: 'CPU sideline reads: value of a sideline catch at full urgency', min: 0, max: 48, step: 2, base: SIDELINE.cpuSidelineBonus, plain: true},
    {key: 'cpuMiddlePenalty', label: 'CPU sideline reads: cost of a short middle catch at full urgency', min: 0, max: 30, step: 2, base: SIDELINE.cpuMiddlePenalty, plain: true}
  ]);
  RBC27.feature({id: 'cpuSidelineReads', area: 'gameplay', name: 'CPU sideline reads',
    default: true, online: 'off', tuning: SIDELINE});
  var TIMEOUT_URGENCY = [1, .6, .35, .2];
  // 0..1: how much a stopped clock is worth to the CPU offense right now.
  function clockUrgency(c) {
    if (!c || !cpuSide(c) || !hurrying(c)) return 0;
    var sec = secondsLeft(c);
    if (!(sec > 0 && sec <= 150)) return 0;
    var stops = TIMEOUT_URGENCY[RBC27.clamp(Math.round(Number(c.gmltimeouts_p2) || 0), 0, 3)];
    return stops * RBC27.clamp((160 - sec) / 120, .35, 1);
  }
  // Where the catch should land across the field (the runner's drift over
  // the ball's flight), as distance to the nearer sideline (y 132 / 468).
  function sidelineGap(read) {
    var p = read.player, y = Number(p.y) + (Number(p.vspeed) || 0) * 18;
    return Math.min(y - 132, 468 - y);
  }
  function stopsClock(read, c) {
    return Number(read.depth) >= 50 - Number(c.gmlscrimmage) ||
      sidelineGap(read) < RBC27.value('cpuSidelineReads', 'sidelineEdgePx');
  }
  function sidelineScore(read, c, u) {
    var yards = Math.max(1, Number(c.gmlyards) || 10), down = Number(c.gmldown);
    var depth = readDepth(read);
    var bonus = RBC27.value('cpuSidelineReads', 'cpuSidelineBonus');
    var score = (Number(read.quality) || 0) * .5 + Math.min(depth, 25) * 1.2 + (depth >= yards ? 8 : 0);
    if (down >= 3 && depth < yards) score -= Math.min(24, (yards - depth) * 3);
    if (stopsClock(read, c)) score += bonus * u;
    else if (depth < 15) score -= RBC27.value('cpuSidelineReads', 'cpuMiddlePenalty') * u;
    return score;
  }
  function safeRead(ai, receiver, defenders, qb, c, limit) {
    if (!receiver || receiver.gmldead || Math.hypot(receiver.x - qb.x, receiver.y - qb.y) > limit) return null;
    var read = ai.receiverRead(receiver, defenders, qb, c);
    if (!read || !read.open || read.dangerous || Number(read.projectedSeparation) < 31 ||
        ai.cpuThrowLaneBlocked(qb, receiver, defenders)) return null;
    return read;
  }
  function sidelineRead(ai, qb, c, plan, elapsed) {
    if (!realism(c) || !RBC27.on('cpuSidelineReads')) return plan;
    var u = clockUrgency(c) * Math.min(1, scale(c));
    if (u < .15) return plan;
    // No target yet means the QB is still waiting on routes. Only a QB who
    // badly needs the clock stopped lets a safe sideline route go early.
    if (!plan.target && (u < .5 || elapsed < 700)) return plan;
    var defenders = list(DEFENSE), limit = ai.qbMaxPassPixels(qb, c);
    var yards = Math.max(1, Number(c.gmlyards) || 10), down = Number(c.gmldown);
    var current = plan.target && ai.receiverRead(plan.target, defenders, qb, c);
    var bestScore = current ? sidelineScore(current, c, u) + RBC27.value('cpuSidelineReads', 'cpuSidelineSwitch') : -Infinity;
    var best = null;
    list(OFFENSE).forEach(function (receiver) {
      if (receiver === plan.target) return;
      if (Number(receiver && receiver.gmlposition) === 2 && !ai.cpuCheckdownAllowed(c, elapsed, 100)) return;
      var read = safeRead(ai, receiver, defenders, qb, c, limit);
      if (!read || (down === 4 && readDepth(read) < yards)) return;
      // Letting it go early is only for a catch that stops the clock or moves the chains.
      if (!current && !(stopsClock(read, c) || readDepth(read) >= yards)) return;
      var score = sidelineScore(read, c, u);
      if (score > bestScore) { bestScore = score; best = read; }
    });
    if (!best) return plan;
    sidelineStats.switched++;
    return Object.assign({}, plan, {target: best.player, release: true, hasCandidate: true,
      forced: false, open: true, deep: Number(best.depth) >= 14});
  }
  var sidelineStats = {switched: 0};

  // Judge what the offense's own calls accomplished. Samples come from
  // completed snaps, so a play call never knows how its current snap ends.
  // ownSnaps: each live CPU snap this match, {type: 'run'|'pass', yards},
  // opened at the snap (startOffense) and filled in when the play ends
  // ('play.resolved'); an incompletion stays at 0, a turnover counts -10.
  var runResults = [], lastRunBall = null, changeupSnaps = 0, ownSnaps = [], ownSnap = null;
  function openSnap(D, c) {
    freshMatch(c);
    ownSnap = {type: D.playType === 'pass' ? 'pass' : 'run', yards: 0};
    ownSnaps.push(ownSnap);
    if (ownSnaps.length > 24) ownSnaps.shift();
  }
  RBC27.modifiers('play.resolved').add('cpuBrainOffenseReview', function (result, ctx) {
    var c = ctx && ctx.cont, ball = ctx && ctx.ball, carrier = ctx && ctx.holder;
    if (!c || !ball || !cpuSide(c) || !managesGame(c) || !carrier || Number(c.gmlkicking) !== 0) return;
    freshMatch(c);
    var dir = Number(c.gmldrivedir), yards = (Number(ball.gmlxdead) - Number(c.gmlx_scrim)) * dir / 20;
    if (Math.abs(dir) !== 1 || !Number.isFinite(yards)) return;
    if (ownSnap) ownSnap.yards = carrier.gmloffense ? RBC27.clamp(yards, -15, 25) : -10;
    // Stuffed handoffs: a back's carry on a called run.
    if (!carrier.gmloffense || !c.gmlrunning_play || Number(carrier.gmlanim) === 19 ||
        Number(carrier.gmlposition) !== 2 || root.RBDefense.playType !== 'run') return;
    if (lastRunBall === ball) return;
    lastRunBall = ball;
    runResults.push(yards < Math.min(3, Math.max(1, Number(c.gmlyards) || 10)) ? 1 : 0);
    if (runResults.length > 4) runResults.shift();
    if (runResults.reduce(function (total, stopped) { return total + stopped; }, 0) >= 3) {
      changeupSnaps = 2;
      runResults = [];
    }
  });
  function useCallSheet(c) {
    return Number(c.gmldown) <= 2 && Number(c.gmlyards) >= 3 && !clockPlan(c) && !closingDrive(c) && !hurrying(c);
  }
  // What has worked for it this game: its yards per pass call against its
  // yards per run call, once it has 4+ of each. (Roster strengths are
  // cpuIdentity's lean in RBDefense.passChance; this only adds results.)
  function scoutTilt() {
    var run = [], pass = [];
    ownSnaps.forEach(function (s) { (s.type === 'pass' ? pass : run).push(s.yards); });
    if (run.length < 4 || pass.length < 4) return 0;
    var w = RBC27.value('cpuGameManagement', 'cpuScoutWeight');
    return RBC27.clamp((avg(pass) - avg(run)) * w, -.12, .12);
  }
  // The score in the second half: ahead by 14+ it leans on the run to use
  // the clock, behind by 14+ it throws more (half as much in the 3rd).
  function scriptTilt(c) {
    var q = Number(c.gmlquarter), d = cpuDeficit(c);
    if (q !== 3 && q !== 4 || Math.abs(d) < 14) return 0;
    return (d > 0 ? 1 : -1) * RBC27.value('cpuGameManagement', 'cpuScriptTilt') * (q === 4 ? 1 : .5);
  }
  function callSheetChance(c, base) {
    if (!useCallSheet(c)) return base;
    freshMatch(c);
    if (changeupSnaps) return Math.max(base, .75);
    var tilt = scoutTilt() + scriptTilt(c) + (aggression(c) - .5) * .08;
    return RBC27.clamp(base + RBC27.clamp(tilt, -.17, .17), .10, .92);
  }

  // ---- cpuClock ----------------------------------------------------------
  // Native clock management (RBDefense.clockSituation): hurry only in the
  // final minute (or 2:30 when down 9+), protect only in the final minute.
  // With cpuClock a CPU offense trailing by one score runs its two-minute
  // drill from 2:00 of the 4th and protects a 4th-quarter lead from 2:00.
  RBC27.hook('RBDefense.clockSituation', OWNER, function (previous) {
    return function (cont) {
      var s = previous.apply(this, arguments);
      if (!s || !cont || !cpuHasBall(cont)) return s;
      var plan = managesGame(cont) ? clockPlan(cont) : null;
      var closing = managesGame(cont) ? closingDrive(cont) : null;
      if (closing && closing.play === 'take-shot')
        return {mode: 'hurry', seconds: closing.seconds, margin: -closing.deficit};
      // This feeds the primary QB reads as well as the original receiver
      // scorer. A short setup play in range needn't force a fast deep throw.
      if (canSetUpKick(cont, plan)) return {mode: 'normal', seconds: plan.seconds, margin: -plan.deficit};
      var half = managesGame(cont) ? halfPlan(cont) : null;
      if (half) return {mode: half, seconds: secondsLeft(cont), margin: s.margin};
      if (s.mode !== 'normal' || !on('cpuClock', cont)) return s;
      var q = Number(cont.gmlquarter), sec = Number(s.seconds), m = Number(s.margin);
      if (q !== 4 || !(sec > 0 && sec <= 120) || !Number.isFinite(m)) return s;
      if (m < 0 && m >= -8) return {mode: 'hurry', seconds: sec, margin: m};
      if (m > 0) return {mode: 'protect', seconds: sec, margin: m};
      return s;
    };
  });
  // End of the first half (cpuGameManagement): the native coach kneels out
  // the last minute with any lead, even at midfield with timeouts left, and
  // hurries from his own 10 when behind. Points before the break cost a lead
  // nothing; a turnover deep in his own end can. Inside 1:15 of the 2nd: own
  // 35 or better with 20+ s, go score; inside his own 20 with 40 s or
  // less, run it out.
  function halfPlan(c) {
    if (Number(c.gmlquarter) !== 2) return null;
    var sec = secondsLeft(c), spot = Number(c.gmlscrimmage);
    if (!(sec > 0 && sec <= 75) || !Number.isFinite(spot) || !smartCall(c)) return null;
    if (spot >= -15 && sec >= 20) return 'hurry';
    if (spot < -30 && sec <= 40) return 'protect';
    return null;
  }
  if (typeof root.RBDefense.clockPassChance === 'function') {
    RBC27.hook('RBDefense.clockPassChance', OWNER, function (previous) {
      return function (c) {
        var play = RBC27.modifiers('cpu.playType').apply(null, {cont:c});
        if (play === 'run' || play === 'pass') return play === 'pass' ? 1 : 0;
        var base = previous.apply(this, arguments);
        if (!cpuSide(c) || !managesGame(c) || !smartCall(c)) return base;
        var closing = closingDrive(c);
        if (closing && closing.play === 'take-shot') return Math.max(base, .85);
        var plan = clockPlan(c), yards = Number(c.gmlyards), down = Number(c.gmldown);
        if (!plan) {
          // Tight field in the red zone: run in short yardage and avoid
          // handing off against a long third or a likely passing situation.
          base = callSheetChance(c, base);
          if (down <= 2 && yards <= 7 && !hurrying(c) && !changeupSnaps && lightBox(c)) return Math.min(base, .42);
          if (Number(c.gmlscrimmage) < 30) return base;
          if (down >= 3 && yards > 3) return Math.max(base, .82);
          if (yards <= 2) return Math.min(base, .46);
          return base;
        }
        // A first down can put the game away. Run when the clock is enough;
        // call a pass when a predictable run is unlikely to move the chains.
        if (plan.deficit < 0 && !kneelTime(c) && down >= 2 && yards >= 4)
          return Math.max(base, down >= 3 ? (yards <= 6 ? .51 : .59) : .31);
        // Inside kicking range, a manageable run can set up the last shot.
        if (canSetUpKick(c, plan))
          return Math.min(base, .55);
        return base;
      };
    });
  }
  // Two-minute reads: the QB values the sideline (stops the clock) and the
  // sticks more when hurrying.
  function hurrying(cont) {
    try { return root.RBDefense.clockSituation(cont).mode === 'hurry'; } catch (_) { return false; }
  }
  function clockReadBonus(read, cont) {
    if (!read || !read.player || !on('cpuClock', cont) || !hurrying(cont)) return 0;
    var y = Number(read.player.y), edge = Math.min(y - 132, 468 - y);
    var depth = (Number(read.depth) || 0) + (Number(read.projectedGain) || 0);
    return (edge < 70 ? 3 : 0) + (depth >= Number(cont.gmlyards) ? 2 : 0);
  }
  // Kneel-down: up late in the 4th with the clock able to run out before the
  // other team gets the ball back. A kneel is the QB taking a knee at the
  // snap (the native kneel pose, gameplay/kneel.js: a ball down, not a
  // sack). It takes KNEEL_PLAY_SECONDS itself; the rest of a run play's time
  // (measured runs and passes take 10-13 s) is the clock running after the
  // whistle, KNEEL_RUNOFF, which your timeout stops (gameplay/timeouts.js).
  // So it only kneels when the clock dies even if you use your timeouts:
  // each one turns a 12 s snap into about TIMEOUT_SNAP seconds.
  var PLAY_SECONDS = 12, KNEEL_PLAY_SECONDS = 2, KNEEL_RUNOFF = 7, TIMEOUT_SNAP = 3;
  function userTimeouts(cont) {
    // One-player games: gmltimeouts is yours (s_count_timeouts).
    var n = Number(cont.gmltimeouts);
    return Number.isFinite(n) ? Math.max(0, n) : 0;
  }
  function kneelTime(cont) {
    if (!on('cpuClock', cont) || !cpuHasBall(cont)) return false;
    var q = Number(cont.gmlquarter), sec = Number(cont.gmlminutes) * 60 + Number(cont.gmlseconds);
    var pos = Number(cont.gmlpossession), sc = cont.gmlteam_score || [];
    var margin = (Number(sc[pos]) || 0) - (Number(sc[1 - pos]) || 0), down = Number(cont.gmldown);
    if (q !== 4 || !(margin > 0) || !(down >= 1 && down <= 4) || !(sec > 0)) return false;
    // A kneel from the gun loses about 4 yards: never inside the own 7
    // (scrimmage is yards from midfield, own goal -50), where it risks a safety.
    if (!(Number(cont.gmlscrimmage) > -43)) return false;
    // On 4th down only when the clock dies before a turnover on downs matters.
    var snapsLeft = 4 - down + 1, stops = Math.min(userTimeouts(cont), snapsLeft);
    var burn = clockBurn(snapsLeft, stops);
    var last = stops > 0 ? KNEEL_PLAY_SECONDS : PLAY_SECONDS - 5;
    return sec <= burn - (down === 4 ? 0 : 5) && (down < 4 || sec <= last);
  }
  function kneel(ball, cont) {
    var qb = null;
    try { qb = root.GetWithArray(ball.gmlholder)[0]; } catch (_) {}
    if (!qb || Number(qb.gmlposition) !== 1) return false;
    var D = root.RBDefense;
    D.playType = 'scramble'; D.passReleased = true; D.onPassSnap = false; D.qbRollout = null;
    cont.gmlrunning_play = true;
    root.gml_Script_s_receive_ball(qb, cont);
    qb.speed = 0; qb.hspeed = 0; qb.vspeed = 0;
    if (!(root.RBC27Kneel && root.RBC27Kneel.take(qb, cont))) root.gml_Script_s_set_anim(qb, cont, 4);
    var left = Number(cont.gmlminutes) * 60 + Number(cont.gmlseconds), after = Math.max(1, left - KNEEL_PLAY_SECONDS);
    if (Number.isFinite(left) && left > after) { cont.gmlminutes = Math.floor(after / 60); cont.gmlseconds = after % 60; }
    if (root.RBC27Timeouts) root.RBC27Timeouts.runoff(cont, KNEEL_RUNOFF);
    lastKneel = {down: Number(cont.gmldown), seconds: Number(cont.gmlminutes) * 60 + Number(cont.gmlseconds)};
    return true;
  }
  var lastKneel = null;

  // Protect timeouts until the remaining clock affects the drive. Setting up
  // a final kick normally needs a running clock, not a timeout at 0:45.
  function cpuWantsTimeout(cont) {
    if (!cont || RBC27.online() || RBC27.bothHuman()) return false;
    var q = Number(cont.gmlquarter), sec = secondsLeft(cont), spot = Number(cont.gmlscrimmage);
    var down = Number(cont.gmldown), deficit = cpuDeficit(cont);
    if (!(sec > 0) || (q !== 2 && q !== 4)) return false;
    // On defense the score delta is from the human offense's perspective.
    if (humanHasBall(cont)) {
      if (twoScoreStop(cont, q, sec, deficit)) return true;
      if (q !== 4 || sec > MANAGEMENT.window || deficit >= 0 || deficit < -8) return false;
      var defensePlan = managesGame(cont) ? clockPlan(cont) : null;
      if (!defensePlan) return true;
      var stopsToPunt = Math.max(0, 3 - down);
      return sec <= 75 || sec - clockBurn(stopsToPunt + 2, defensePlan.timeouts) <= defensePlan.driveSeconds + RBC27.value('cpuGameManagement', 'exchangeSeconds');
    }
    if (!cpuHasBall(cont) || !Number.isFinite(spot)) return false;
    if (q === 4 && (deficit < 0 || (deficit > 8 && (deficit > 16 || sec <= 30)))) return false;
    var kickWinsOrTies = q === 2 || deficit <= 3;
    var kickRange = inKickRange(cont);
    if (kickWinsOrTies && kickRange) {
      if (sec <= 6) return true; // leave a snap for the kick
      if (down >= 3) return false; // keep the clock running into the kick
      return spot >= 24 && sec <= 24; // enough field position for another shot
    }
    if (q === 2) return sec <= 35 && spot >= 0 && down < 4;
    if (down >= 4) return spot >= 0 && deficit > 3 && sec <= 25;
    var plan = managesGame(cont) ? clockPlan(cont) : null;
    if (plan && deficit > 0 && deficit <= 8) {
      var goal = kickWinsOrTies ? 14 : 50;
      var snaps = Math.max(1, Math.ceil((goal - spot) / 9));
      return sec <= Math.min(68, clockBurn(snaps, 0) + (kickWinsOrTies ? 8 : 4));
    }
    return sec <= (spot >= 0 ? 65 : spot >= -25 ? 32 : 23);
  }
  // ---- cpuTwoScoreTimeouts ----------------------------------------------
  // Down 9-16 the CPU needs two more possessions, but it only stopped the
  // clock on defense when one score down, so you could run out the last
  // three minutes against it. With this on (Realism), a CPU defense down two
  // scores stops the clock after your in-bounds plays from 3:00 of the 4th.
  // Debug toggle cpuTwoScoreTimeouts (on by default), offline only.
  var TWO_SCORE = {cpuTwoScoreWindow: 180};
  RBC27.knobs('CPU brain', [
    {key: 'cpuTwoScoreTimeouts', label: 'CPU brain: down two scores (9-16) late, the CPU defense uses its timeouts to get the ball back', toggle: true, on: true},
    {key: 'cpuTwoScoreWindow', label: 'CPU two-score timeouts: from this many seconds left in the 4th', min: 60, max: 300, step: 15, base: TWO_SCORE.cpuTwoScoreWindow, plain: true}
  ]);
  RBC27.feature({id: 'cpuTwoScoreTimeouts', area: 'gameplay', name: 'CPU two-score timeouts',
    default: true, online: 'off', tuning: TWO_SCORE});
  // deficit: CPU score minus yours (you have the ball), so -9 is down nine.
  function twoScoreStop(cont, q, sec, deficit) {
    if (q !== 4 || !(deficit <= -9 && deficit >= -16) || !realism(cont) || !RBC27.on('cpuTwoScoreTimeouts')) return false;
    return sec <= RBC27.value('cpuTwoScoreTimeouts', 'cpuTwoScoreWindow');
  }
  RBC27.modifiers('timeout.cpuCall').add('cpuBrain', function (call, ctx) {
    if (ctx && cpuWantsTimeout(ctx.cont)) return true;
  });
  // The CPU's first-read timer is set at the snap (native startOffense);
  // other files stretch it through 'cpu.passDelay' (stadium-pulse.js: a
  // road QB in a loud stadium reads slower).
  // ---- CPU QB scrambles. Owner of which CPU QB scrambles happen.
  // The pass AI (RetroBowl.js updatePassAI, defense-performance.js) calls
  // scrambleQB only as a last resort: no catchable read, every lane closed,
  // or the rush arriving first. Shipped rule (Dec 2026, moved here from
  // offense-rework.js): keep 40% of those and turn the rest into a safe
  // throwaway, whoever the QB is.
  // cpuScramble (shipped on, offline only) makes it the QB's call:
  //  - last-resort scrambles are kept by his speed (KEEP: 10% for a 1,
  //    about 60% for a 10) and only when a running lane is open;
  //  - a fast QB (curved speed 5+) with no open receiver yet may tuck and
  //    run early when the rush gets close and a lane is open, also while
  //    rolling out of the pocket (EARLY, once per play, by difficulty);
  //  - once he runs he gets the runner speed band (gameplay-ratings.js,
  //    the same rule as your QB). No defender changes.
  var KEEP_OLD = 0.40;
  var KEEP = {base: 0.10, perPoint: 0.072, max: 0.62};
  var EARLY = {minRating: 5, perPoint: 0.12, minMs: 650, pressurePx: 60, arrivalFrames: 24,
    difficulty: [0.8, 0.6, 0.8, 1, 1.1]};
  var scrambleStats = {calls: 0, kept: 0, early: 0, keepers: 0, throwaways: 0, earlyChecks: 0, noPressure: 0, rolledOut: 0, noLane: 0, missedRoll: 0};
  function overrides() { var o = root.__rbOverrides; return o && typeof o === 'object' ? o : null; }
  function scrambleOn() {
    var o = overrides();
    if (o && typeof o.cpuScramble === 'boolean') return o.cpuScramble;
    return knob('cpuScramble') && !RBC27.online();
  }
  function cpuQB(qb, cont) {
    return qb && cont && qb.gmloffense && cpuHasBall(cont) && !RBC27.bothHuman();
  }
  function qbSpeed(qb) {
    var r = Number(qb && qb.rbGameplaySpeed);
    return Number.isFinite(r) ? r : 5;
  }
  function keepChance(qb) {
    return Math.max(KEEP.base, Math.min(KEEP.max, KEEP.base + KEEP.perPoint * (qbSpeed(qb) - 1)));
  }
  // An open lane: one of five headings (straight, 35 or 60 degrees either way)
  // has no defender within 26px of it for the next 90px.
  function laneOpen(qb, cont) {
    var dir = Number(cont.gmldrivedir) === -1 ? -1 : 1;
    var defenders = list(DEFENSE).filter(function (d) { return d && !d.gmldead; });
    return [0, 35, -35, 60, -60].some(function (deg) {
      var a = deg * Math.PI / 180, ux = Math.cos(a) * dir, uy = Math.sin(a);
      return defenders.every(function (d) {
        var dx = Number(d.x) - Number(qb.x), dy = Number(d.y) - Number(qb.y);
        var along = dx * ux + dy * uy, across = Math.abs(dx * uy - dy * ux);
        return along < -6 || along > 90 || across > 26;
      });
    });
  }
  function startRun(qb, normalBoost) {
    try { if (root.RBC27QbRun && root.RBC27QbRun.boost) root.RBC27QbRun.boost(qb, normalBoost); } catch (_) {}
  }
  var forcedScramble = false;
  RBC27.hook('RBDefense.scrambleQB', OWNER, function (previous) {
    return function (qb, ball, cont) {
      var wasScrambling = this.playType === 'scramble';
      var on = scrambleOn() && cpuQB(qb, cont);
      if (!forcedScramble && this.playType === 'pass' && !this.passReleased && qb && ball && cont &&
          !this.rb27ScrambleThrowawayPending && typeof this.throwAway === 'function') {
        scrambleStats.calls++;
        var keep = on ? Math.random() < keepChance(qb) && laneOpen(qb, cont) : Math.random() < KEEP_OLD;
        var clock = pocketClock(cont);
        if (clock) { keep = clock === 'keep'; pocketStats[clock]++; }
        if (!keep) {
          // throwAway can itself call scrambleQB when BOTH sideline lanes
          // are blocked. Don't recurse; let that emergency exit finish.
          this.rb27ScrambleThrowawayPending = true;
          try { this.throwAway(qb, ball, cont); }
          finally { this.rb27ScrambleThrowawayPending = false; }
          if (this.passReleased) { scrambleStats.throwaways++; return; }
        }
      }
      var result = previous.apply(this, arguments);
      if (this.playType === 'scramble') {
        scrambleStats.kept++;
        if (!wasScrambling && cpuQB(qb, cont) && (on || RBC27.on('recruitGems'))) startRun(qb, on);
      }
      return result;
    };
  });
  // Early scramble: after the pass AI's own read (it holds when nobody is
  // open yet), a fast QB under pressure with an open lane may take off.
  RBC27.hook('RBDefense.updatePassAI', OWNER, function (previous) {
    return function (ball, cont, now) {
      var result = previous.apply(this, arguments);
      try { clockThrowaway(this, ball, cont, now); } catch (_) {}
      try { earlyScramble(this, ball, cont, now); } catch (_) {}
      return result;
    };
  });
  function earlyScramble(D, ball, cont, now) {
    if (D.playType !== 'pass' || D.passReleased || !ball || Number(ball.gmlstate) !== 2) return;
    if (!scrambleOn() || pocketClock(cont) === 'throw') return;
    var roll = D.rbEarlyScramble && D.rbEarlyScramble.play === D.passStart ? D.rbEarlyScramble : null;
    if (roll && !roll.go) return; // decided against it this play
    var qb = null;
    try { qb = root.GetWithArray(ball.gmlholder)[0]; } catch (_) {}
    if (!qb || qb.gmldead || Number(qb.gmlposition) !== 1 || !cpuQB(qb, cont)) return;
    if (now - D.passStart < EARLY.minMs) return;
    scrambleStats.earlyChecks++;
    if (D.qbRollout) scrambleStats.rolledOut++; // a rolling QB may still take off
    var r = qbSpeed(qb);
    if (r < EARLY.minRating) return;
    if (!roll) {
      var pocket = D.qbPocketThreat(qb);
      if (!(pocket.distance < EARLY.pressurePx || pocket.arrivalFrames < EARLY.arrivalFrames)) { scrambleStats.noPressure++; return; }
      // One roll per play, when the rush first gets close. A QB who decides
      // to run waits for a lane for the rest of the play.
      var level = 2;
      try { level = root.RBC27Difficulty.table(cont); } catch (_) {}
      var chance = (r - EARLY.minRating + 1) * EARLY.perPoint * (EARLY.difficulty[level] || 1);
      roll = D.rbEarlyScramble = {play: D.passStart, go: Math.random() < chance};
      if (!roll.go) { scrambleStats.missedRoll++; return; }
    }
    if (!laneOpen(qb, cont)) { scrambleStats.noLane++; return; }
    scrambleStats.early++;
    forcedScramble = true;
    try { D.scrambleQB(qb, ball, cont, 'fast QB takes off under pressure'); }
    finally { forcedScramble = false; }
  }

  // ---- cpuClockPocket -----------------------------------------------------
  // What a CPU QB does when the pocket breaks depends on the clock. A sack
  // or a scramble that ends in bounds keeps the clock running; a throwaway
  // stops it. With this on (Realism):
  //  - hurry-up (RBDefense.clockSituation 'hurry') with no CPU timeouts, or
  //    one timeout under 0:40: never scramble, and throw it away instead of
  //    taking a sack once a rusher is about to arrive. Not on 4th down,
  //    where an incompletion hands you the ball.
  //  - protecting a late lead ('protect'): keep a last-resort scramble
  //    instead of throwing it away (the runner stays in bounds there).
  // Debug toggle cpuClockPocket (on by default), offline only.
  var POCKET = {cpuClockSackFrames: 9};
  RBC27.knobs('CPU brain', [
    {key: 'cpuClockPocket', label: 'CPU brain: QB under pressure plays the clock (throws it away when it needs the clock stopped, keeps it in bounds with a lead)', toggle: true, on: true}
  ]);
  RBC27.feature({id: 'cpuClockPocket', area: 'gameplay', name: 'CPU clock-smart pocket',
    default: true, online: 'off', tuning: POCKET});
  var pocketStats = {throw: 0, keep: 0, sacksAvoided: 0};
  // 'throw', 'keep' or null (no clock reason to change the QB's call).
  function pocketClock(cont) {
    if (!cont || !cpuSide(cont) || !realism(cont) || !RBC27.on('cpuClockPocket')) return null;
    var mode = 'normal';
    try { mode = root.RBDefense.clockSituation(cont).mode; } catch (_) {}
    if (mode === 'protect') return 'keep';
    if (mode !== 'hurry' || Number(cont.gmldown) >= 4) return null;
    var timeouts = Number(cont.gmltimeouts_p2) || 0;
    return timeouts <= 0 || (timeouts === 1 && secondsLeft(cont) <= 40) ? 'throw' : null;
  }
  function clockThrowaway(D, ball, cont, now) {
    if (D.playType !== 'pass' || D.passReleased || !ball || Number(ball.gmlstate) !== 2 ||
        D.rb27ScrambleThrowawayPending || typeof D.throwAway !== 'function') return;
    if (now - D.passStart < 450 || pocketClock(cont) !== 'throw') return;
    var qb = null;
    try { qb = root.GetWithArray(ball.gmlholder)[0]; } catch (_) {}
    if (!qb || qb.gmldead || Number(qb.gmlposition) !== 1 || !cpuQB(qb, cont)) return;
    var pocket = D.qbPocketThreat(qb);
    if (!(pocket.arrivalFrames < RBC27.value('cpuClockPocket', 'cpuClockSackFrames') || pocket.distance < 20)) return;
    D.rb27ScrambleThrowawayPending = true;
    try { D.throwAway(qb, ball, cont); }
    finally { D.rb27ScrambleThrowawayPending = false; }
    if (D.passReleased) pocketStats.sacksAvoided++;
  }

  // QB keeper (same toggle): on a CPU run play a fast QB sometimes keeps
  // the snap instead of handing off, behind the run blocking that a
  // scramble from a passing drop never gets. The RB runs his path as a fake.
  var KEEPER = {minRating: 5, perPoint: 0.07, difficulty: [0.8, 0.6, 0.8, 1, 1.1]};
  function keeper(D, ball, cont) {
    if (D.playType !== 'run' || !scrambleOn() || !cpuHasBall(cont)) return false;
    var qb = null;
    try { qb = root.GetWithArray(ball.gmlholder)[0]; } catch (_) {}
    if (!qb || qb.gmldead || Number(qb.gmlposition) !== 1 || !cpuQB(qb, cont)) return false;
    var r = qbSpeed(qb);
    if (r < KEEPER.minRating) return false;
    var level = 2;
    try { level = root.RBC27Difficulty.table(cont); } catch (_) {}
    var chance = (r - KEEPER.minRating + 1) * KEEPER.perPoint * (KEEPER.difficulty[level] || 1);
    if (Math.random() >= chance) return false;
    D.playType = 'scramble'; D.passReleased = true; D.onPassSnap = false; D.qbRollout = null;
    cont.gmlrunning_play = true;
    root.gml_Script_s_receive_ball(qb, cont);
    startRun(qb);
    scrambleStats.keepers++;
    return true;
  }

  var passDelayModifiers = RBC27.modifiers('cpu.passDelay');
  RBC27.hook('RBDefense.startOffense', OWNER, function (previous) {
    return function (ball, cont) {
      var result = previous.apply(this, arguments);
      try {
        if (ball && cont && cpuHasBall(cont) && kneelTime(cont) && kneel(ball, cont)) { ownSnap = null; return result; }
        if (ball && cont && cpuSide(cont) && managesGame(cont) && useCallSheet(cont)) {
          freshMatch(cont);
          if (changeupSnaps > 0) changeupSnaps--;
        }
        var kept = keeper(this, ball, cont);
        if (ball && cont && cpuSide(cont) && managesGame(cont)) openSnap(this, cont);
        if (kept) return result;
        if (this.playType === 'pass' && Number.isFinite(Number(this.passDelay)))
          this.passDelay = Number(passDelayModifiers.apply(Number(this.passDelay), {cont: cont, ball: ball})) || this.passDelay;
      } catch (e) { console.warn('[RBC27] cpu-brain startOffense', e); }
      return result;
    };
  });

  // ---- Endgame (every CPU, every difficulty: plain fixes, not Realism) ---
  // Two native coach slips in the commentary script (s_update_commentary):
  //  1. Simulated CPU drive that stalls (stage 8, "tackled short") kicks
  //     straight away: a field goal from past midfield, else a punt, without
  //     asking the coach (s_go_for_it_or_not). Down 6 with 18 seconds left it
  //     kicked the field goal. The coach now keeps the ball late in a
  //     one-score game unless the kick can tie or take the lead.
  //  2. CPU onside kicks (stage 1, before the kickoff) only came when down
  //     1-8 with 60 s or less, or down 9-16 with MORE than 60 s (so down 10
  //     at 14:00 went onside and down 10 at 0:40 kicked deep). Now: down one
  //     score (1-8) with 1:40 or less, the window you get the onside prompt
  //     in yourself, or down 9-24 with 4:00 or less.
  // Commentary stages: 1 kickoff, 5 punt, 6 field goal, 8 drive result,
  // 27 CPU onside kick. Two-player games have no CPU and are left alone.
  var ONSIDE_ONE_SCORE = 100, ONSIDE_MORE = 240;
  function secondsLeft(c) { return Number(c.gmlminutes) * 60 + Number(c.gmlseconds); }
  function cpuDeficit(c) {
    var pos = Number(c.gmlpossession), sc = c.gmlteam_score || [];
    return (Number(sc[1 - pos]) || 0) - (Number(sc[pos]) || 0);
  }
  function cpuSide(c) { return cpuHasBall(c) && !RBC27.bothHuman(); }
  function inKickRange(c) { return Number(c.gmlscrimmage) >= 14; }
  function clockBurn(snaps, stops) {
    return PLAY_SECONDS * snaps - (PLAY_SECONDS - TIMEOUT_SNAP) * Math.min(snaps, stops);
  }
  // Approximate game seconds, including the exchange of punts. Check both
  // a three-and-out and a drive with one first down before giving up the ball.
  function clockPlan(c) {
    if (!c || Number(c.gmlquarter) !== 4) return null;
    var seconds = secondsLeft(c);
    if (!(seconds > 0 && seconds <= RBC27.value('cpuGameManagement', 'window'))) return null;
    var deficit = cpuDeficit(c) * (humanHasBall(c) ? -1 : 1);
    var timeouts = RBC27.clamp(Number(c.gmltimeouts_p2) || 0, 0, 3);
    var driveSeconds = RBC27.value('cpuGameManagement', deficit > 3 ? 'touchdownDrive' : 'fieldGoalDrive');
    var exchangeSeconds = RBC27.value('cpuGameManagement', 'exchangeSeconds');
    var afterPunt = seconds - exchangeSeconds - clockBurn(3, timeouts);
    var afterFirstDown = seconds - exchangeSeconds - clockBurn(5, timeouts);
    return {seconds: seconds, deficit: deficit, timeouts: timeouts, driveSeconds: driveSeconds,
      afterPunt: afterPunt, afterFirstDown: afterFirstDown,
      canPunt: afterPunt >= driveSeconds && afterFirstDown >= driveSeconds - PLAY_SECONDS};
  }
  // The coach's appetite for risk, 0..1. Better-rated coaches lean to the
  // analytic call (go for it in plus territory more often); each coach also
  // has a stable style of his own (school + hire year), so two coaches of
  // the same rating still differ. A new hire brings a new style.
  function aggression(c) {
    var style = .5, t = c.gmlteam && c.gmlteam[Number(c.gmlpossession)];
    if (t && t !== -4 && root.ds_map_find_value) {
      var uid = Number(root.ds_map_find_value(t, 'uid'));
      var since = Number(root.ds_map_find_value(t, 'rb_coach_since')) || 0;
      if (Number.isFinite(uid))
        style = ((Math.imul(uid + 1, 2654435761) ^ Math.imul(since + 1, 2246822519)) >>> 0) / 4294967296;
    }
    return RBC27.clamp(.5 + .4 * (style - .5) + .1 * coachQuality(c), 0, 1);
  }
  // A run to set up the last kick needs the clock stopped after it: a
  // timeout, or time for the run, the runoff and the kick (28 s).
  function canSetUpKick(c, plan) {
    return plan && plan.deficit >= 0 && plan.deficit <= 3 && inKickRange(c) &&
      plan.seconds > 18 && plan.seconds <= 34 && (plan.timeouts > 0 || plan.seconds >= 28) &&
      Number(c.gmldown) < 3 && Number(c.gmlyards) <= 4;
  }
  // ---- 4th downs by expected points (cpuGameManagement) ------------------
  // Points a first down at `spot` is worth to the team that has it
  // (scrimmage: yards from midfield, +50 their goal): about 0.6 at its own
  // 25, 2.3 at midfield, 3.9 at your 25.
  function pointsAt(spot) { return -1 + (RBC27.clamp(spot, -50, 50) + 50) * .065; }
  // The engine's own odds for a CPU field goal (commentary stage 14: the
  // snap 4 yards back, distance = yards to goal + 10, 17-63; missed when
  // irandom(75) < irandom(distance)): make = 1 - distance / 152. The
  // kicker's rating doesn't enter it (only a Sweep gem, 'kick.cpuDifficultyDistance').
  function fieldGoal(c) {
    var toGoal = 50 - (Number(c.gmlscrimmage) - 4);
    toGoal = Number(RBC27.modifiers('kick.cpuDifficultyDistance').apply(toGoal, {cont: c})) || toGoal;
    var d = RBC27.clamp(Math.round(toGoal + 10), 17, 63);
    return {distance: d, make: 1 - d / 152};
  }
  var evStats = {go: 0, kick: 0, punt: 0};
  // Chance to convert 4th and 1..5 (college averages, about).
  var FOURTH_CONVERT = [0, .68, .58, .5, .43, .37];
  // Outside the late comeback (cpuSmartFourth owns that) the coach weighs
  // going for it, kicking and punting by points. He needs going for it to
  // be clearly better (cpuFourthMargin), less so for a bold coach. Long
  // field goals (59+) are left to a punt or the go.
  function chooseFourthDown(c) {
    var spot = Number(c.gmlscrimmage), yards = Number(c.gmlyards), q = Number(c.gmlquarter);
    if (!Number.isFinite(spot) || !(yards > 0) || yards > 5 || q > 4) return false;
    var deficit = cpuDeficit(c), sec = secondsLeft(c);
    if (q === 4 && deficit > 0) return false;          // cpuSmartFourth / native comeback rules
    if (q === 4 && clockPlan(c)) return false;          // late lead: the clock rules decide
    if (q === 2 && sec <= 30) return false;             // end of the half: native kick or punt
    if (!smartCall(c)) return false;                    // a plain call this snap
    var p = FOURTH_CONVERT[yards];
    var go = p * pointsAt(spot + yards) - (1 - p) * pointsAt(-spot);
    var fg = fieldGoal(c), kick = -Infinity;
    if (fg.distance <= 58) kick = fg.make * (3 - pointsAt(-25)) - (1 - fg.make) * pointsAt(-Math.min(spot - 4, 30));
    // A punt nets about 40 yards, downed no deeper than your 12.
    var punt = spot < 30 ? -pointsAt(-Math.min(spot + 40, 38)) : -Infinity;
    var margin = RBC27.value('cpuGameManagement', 'cpuFourthMargin') - (aggression(c) - .5);
    if (q === 4 && deficit < 0) margin += .3;           // protecting a lead
    if (q >= 3 && deficit >= 9) margin -= .2;           // chasing two scores
    var call = go > Math.max(kick, punt) + margin ? 24 : kick >= punt ? 6 : 5;
    evStats[call === 24 ? 'go' : call === 6 ? 'kick' : 'punt']++;
    c.gmlcomm_stage = call;
    return true;
  }
  function mustKeepPossession(c) {
    var sec = secondsLeft(c), deficit = cpuDeficit(c), stage = Number(c.gmlcomm_stage);
    if (Number(c.gmlquarter) !== 4 || !(sec > 0 && sec <= 75) || !(deficit > 0 && deficit <= 8)) return false;
    return stage === 5 || (stage === 6 && (deficit > 3 || !inKickRange(c)));
  }
  // ---- cpuSmartFourth ----------------------------------------------------
  // In the 4th the native coach goes for it from anywhere when down 8+, at
  // any time (4th and 9 from its own 10 with the whole quarter left), and
  // always punts in its own half when down 17+, even with no time left to
  // get the ball back. Debug toggle cpuSmartFourth (on by default), offline
  // Realism only, prices 4th downs in the 4th quarter by the scores it
  // needs against the time left. Only while trailing; leading or tied stays
  // with the native coach and cpuFourth.
  //  - scores needed: deficit / 8, rounded up; each takes about
  //    cpuSecondsPerScore game seconds (its drive and your possession);
  //  - a punt is affordable when the time left over still covers the
  //    exchange and three of your snaps (its timeouts shorten those).
  // In kick range, a field goal when it cuts a score off what it needs
  // (down 1-3, 9-11, 17-19) on 4th and 3+, or to tie or win when a punt is
  // not affordable. Otherwise no punt affordable: go for it. With time to
  // spare, 4th and 3+ in its own half: punt instead of the native go.
  var FOURTH = {cpuSecondsPerScore: 60};
  RBC27.knobs('CPU brain', [
    {key: 'cpuSmartFourth', label: 'CPU brain: 4th downs in the 4th quarter by scores needed and time left', toggle: true, on: true},
    {key: 'cpuSecondsPerScore', label: 'CPU smart 4th downs: game seconds each score it needs takes', min: 30, max: 120, step: 5, base: FOURTH.cpuSecondsPerScore, plain: true}
  ]);
  RBC27.feature({id: 'cpuSmartFourth', area: 'gameplay', name: 'CPU smart 4th downs',
    default: true, online: 'off', tuning: FOURTH});
  var fourthStats = {go: 0, punt: 0, kick: 0};
  function smartFourth(c) {
    if (Number(c.gmlquarter) !== 4 || !realism(c) || !RBC27.on('cpuSmartFourth')) return false;
    var deficit = cpuDeficit(c), sec = secondsLeft(c), spot = Number(c.gmlscrimmage), yards = Number(c.gmlyards);
    if (!(deficit > 0) || !(sec > 0) || !Number.isFinite(spot) || !(yards > 0)) return false;
    var scores = Math.ceil(deficit / 8), afterKick = Math.ceil(Math.max(0, deficit - 3) / 8);
    var timeouts = RBC27.clamp(Number(c.gmltimeouts_p2) || 0, 0, 3);
    var spare = sec - scores * RBC27.value('cpuSmartFourth', 'cpuSecondsPerScore');
    var canPunt = spare >= MANAGEMENT.exchangeSeconds + clockBurn(3, timeouts);
    var kickHelps = inKickRange(c) && afterKick < scores;
    var stage = Number(c.gmlcomm_stage), call = null;
    if (kickHelps && (yards >= 3 || (afterKick === 0 && !canPunt))) call = 6;
    else if (!canPunt) call = 24;
    else if (stage === 24 && spot < 0 && yards >= 3) call = 5;
    if (call === null) return false;
    if (call !== stage) fourthStats[call === 24 ? 'go' : call === 5 ? 'punt' : 'kick']++;
    c.gmlcomm_stage = call;
    return true;
  }
  // Price a shot and a kick together on live drives with spare downs.
  function closingDrive(c) {
    var q = Number(c.gmlquarter), sec = secondsLeft(c), deficit = cpuDeficit(c);
    if ((q !== 2 && q !== 4) || !(sec > 0 && sec <= 24) ||
        (q === 4 && (deficit < 0 || deficit > 3))) return null;
    var down = Number(c.gmldown), running = c.rbCpuKickRunningQuarter === q && !c.gmltimeout_called;
    var inRange = inKickRange(c);
    var hasStop = Number(c.gmltimeouts_p2) > 0;
    var shot = down >= 1 && down < 4 && inRange &&
      (hasStop ? sec >= 15 : !running && sec >= (Number(c.gmlscrimmage) >= 20 ? 16 : 20));
    return {seconds: sec, deficit: deficit, running: running,
      play: !inRange ? 'continue' : shot ? 'take-shot' : 'kick'};
  }
  if (typeof root.RBDefense.shouldCpuKickLate === 'function') {
    RBC27.hook('RBDefense.shouldCpuKickLate', OWNER, function (previous) {
      return function (c) {
        if (!c || !cpuSide(c) || !managesGame(c) || Number(c.gmlkicking) !== 0 ||
            !(Number(c.gmldown) >= 1 && Number(c.gmldown) <= 4)) return previous.apply(this, arguments);
        var plan = closingDrive(c);
        return plan ? plan.play === 'kick' : previous.apply(this, arguments);
      };
    });
  }
  function wantsOnside(c) {
    var d = cpuDeficit(c), sec = secondsLeft(c);
    if (Number(c.gmlquarter) !== 4 || !(d > 0) || !Number.isFinite(sec)) return false;
    return d <= 8 ? sec <= ONSIDE_ONE_SCORE : d <= 24 && sec <= ONSIDE_MORE;
  }
  function nativeOnside(c) {
    var d = cpuDeficit(c), sec = secondsLeft(c);
    return Number(c.gmlquarter) === 4 && d > 0 && ((d <= 8 && sec <= 60) || (d > 8 && d <= 16 && sec > 60));
  }
  var resolvingCpuFieldGoal = null;
  // The native CPU field goal uses the distance only for its make/miss
  // roll at commentary stage 7. Scope the adjustment to that roll so the
  // displayed attempt distance and field position stay accurate.
  if (typeof root.gml_Script_s_convert_scrimmage_to_goal_distance === 'function')
    RBC27.hook('s_convert_scrimmage_to_goal_distance', OWNER, function (native) {
      return function (c) {
        var yards = native.apply(this, arguments);
        if (c !== resolvingCpuFieldGoal) return yards;
        return RBC27.modifiers('kick.cpuDifficultyDistance').apply(yards, {cont:c});
      };
    });
  var humanOnside = null, ONSIDE_BASE_CHANCE = 9;
  // Native uses the same kicker skill read for the prompt and the roll.
  RBC27.modifiers('ratings.matchAttribute').add(OWNER, function (skill, ctx) {
    if (!humanOnside || ctx.inst !== humanOnside.cont ||
        Number(ctx.inst.gmlcomm_stage) !== humanOnside.stage || ctx.attribute !== 'skill') return;
    return RBC27.modifiers('kick.onsideChance').apply(ONSIDE_BASE_CHANCE + skill,
      {cont:ctx.inst, kicker:ctx.map}) - ONSIDE_BASE_CHANCE;
  });
  RBC27.hook('s_update_commentary', OWNER, function (previous) {
    return function (c, other) {
      if (RBC27.modifiers('commentary.before').apply(false, {cont:c, other:other})) return;
      var stage = c ? Number(c.gmlcomm_stage) : NaN;
      if ((stage === 1 || stage === 27) && Number(c.gmlquarter) === 4 &&
          Number(c.gmlpossession) === Number(c.gmlhuman_team)) {
        var oldOnside = humanOnside;
        humanOnside = {cont:c, stage:stage};
        try { return previous.apply(this, arguments); }
        finally { humanOnside = oldOnside; }
      }
      if (stage === 27 && cpuSide(c)) {
        var onside = previous.apply(this, arguments);
        if (Number(c.gmlcomm_stage) === 29) {
          var chance = RBC27.modifiers('kick.onsideChance').apply(ONSIDE_BASE_CHANCE, {cont:c});
          // Native CPU attempts have a flat 9% chance. Upgrade only enough
          // of the remaining misses to reach the new overall probability.
          if (chance > ONSIDE_BASE_CHANCE &&
              root.random(100 - ONSIDE_BASE_CHANCE) < chance - ONSIDE_BASE_CHANCE) c.gmlcomm_stage = 28;
        }
        return onside;
      }
      if (stage === 2 && c) c.rbCpuKickRunningQuarter = null;
      if (stage === 7 && cpuSide(c)) {
        // The native kick consumes its own time. The clock can already have
        // run between plays, so don't subtract another pre-kick runoff here.
        var oldKick = resolvingCpuFieldGoal;
        resolvingCpuFieldGoal = c;
        try { return previous.apply(this, arguments); }
        finally { resolvingCpuFieldGoal = oldKick; }
      }
      if (stage === 1 && cpuSide(c) && Number(c.gmlquarter) === 4) {
        var quarterOver = false;
        try { quarterOver = !!root.gml_Script_s_is_quarter_over(c, other); } catch (_) {}
        var want = wantsOnside(c);
        if (!quarterOver && want !== nativeOnside(c)) {
          if (want) {   // what the native onside branch does
            c.gmlcomm_stage = 27;
            c.gmlscrimmage = -15;
            return root.gml_Script_s_update_commentary(c, other);
          }
          return root.gml_Script_s_kick_off(c, other);   // the native deep kick
        }
      }
      var smart = c && Number(c.gmlquarter) <= 4 && cpuSide(c) && managesGame(c);
      if (stage !== 8 || !cpuSide(c) || c.gmlgoforit || (Number(c.gmlquarter) !== 4 && !smart))
        return previous.apply(this, arguments);
      var pos = c.gmlpossession;
      coachAsked = false;
      var result = previous.apply(this, arguments);
      var kick = Number(c.gmlcomm_stage) === 5 || Number(c.gmlcomm_stage) === 6;
      if (kick && !coachAsked && c.gmlpossession === pos && !c.gmlgoforit) {
        var close = smart ? closingDrive(c) : null;
        // The simulated stall already used its drive. Keep an in-range
        // closing kick without asking for an extra live down.
        var closingKick = close && Number(c.gmlcomm_stage) === 6 && inKickRange(c);
        if (!closingKick && (cpuDeficit(c) > 0 || smart)) root.gml_Script_s_go_for_it_or_not(c, other);
      }
      return result;
    };
  });

  root.RBC27CpuBrain = {
    owner: OWNER,
    endgame: {clockPlan: clockPlan, wantsOnside: wantsOnside, ONSIDE_ONE_SCORE: ONSIDE_ONE_SCORE, ONSIDE_MORE: ONSIDE_MORE},
    habits: function () { return habits; },
    runShare: function (cont) { return runShare(cont || RBC27.controller()); },
    lean: function () { return lastLean; },
    favorite: function () { return favorite(); },
    holdShare: function () { return holdShare(); },
    lastKneel: function () { return lastKneel; },
    kneelTime: function (cont) { return kneelTime(cont || RBC27.controller()); },
    wantsTimeout: function (cont) { return cpuWantsTimeout(cont || RBC27.controller()); },
    sideline: {stats: sidelineStats, urgency: function (cont) { return clockUrgency(cont || RBC27.controller()); }},
    pocket: {stats: pocketStats, clock: function (cont) { return pocketClock(cont || RBC27.controller()); }},
    fourth: {stats: fourthStats, decide: smartFourth},
    management: {
      fourth: evStats, habitCalls: habitStats, ownSnaps: function () { return ownSnaps; },
      decideFourth: function (c) { return chooseFourthDown(c || RBC27.controller()); },
      fieldGoal: function (c) { return fieldGoal(c || RBC27.controller()); },
      aggression: function (c) { return aggression(c || RBC27.controller()); },
      smarts: function (c) { return smarts(c || RBC27.controller()); },
      half: function (c) { return halfPlan(c || RBC27.controller()); }
    },
    scramble: {stats: scrambleStats, keepChance: keepChance, laneOpen: laneOpen, on: scrambleOn, KEEP: KEEP, EARLY: EARLY, KEEPER: KEEPER}
  };
})(typeof window !== 'undefined' ? window : globalThis);
