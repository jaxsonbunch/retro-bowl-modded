/* RBC27 Stadium Pulse: a home crowd that gets loud and makes life harder for
 * the visiting offense when it matters.
 *
 * Two parts make up what the meter shows:
 *  - Mood (0-100): rises on home scores, takeaways, sacks and stops, falls
 *    when the visitors score or convert, and settles back to half the
 *    ceiling over about half a minute.
 *  - Surge: while the visitors line up for a 3rd or 4th down (or the play
 *    after a sack) the crowd gets up, adding up to 30 points over ~2 s.
 *    Other visitor snaps get a small surge. It drops away after the snap.
 * Both are capped by the stadium's ceiling: the crowd size the stadium code
 * works out (rb_crowd_attendance, levels 1-8 from prestige, fans and
 * record), plus a bonus for the home team's ranking this season, so a top-10
 * Boise State rocks like an unranked Alabama. Bigger schools still start
 * higher.
 *
 * Effects hit only the AWAY offense and are fixed at the snap from how loud
 * it was then: nothing below 50, full at 100.
 *  - Your throws as the visitor: up to +6% chance of a slightly off-target
 *    pass (on top of the normal 8%).
 *  - CPU visiting QB (you at home): pass accuracy down up to 3% (half: this
 *    is mostly about your road games).
 *  - Visiting receivers: up to +4% chance to drop a catchable ball.
 * Plus the big-play roar, held from when the visitors line up for a
 * pressure snap until the snap (and a one-off roar on a sack), a short screen shake when the crowd erupts, a rumble before
 * loud pressure snaps, and the crowd bed swelling with the meter.
 * The scoreboard matters: a 14+ point game (either way) quiets the place,
 * a one-score game in the second half gets it louder. The meter hushes to
 * about a third while the home offense has the ball.
 * Field goals: the crowd surges and roars while the visitors line up a
 * kick, and on a loud kick the aim sweeps up to 35% faster (the native sweep
 * already slows for better kickers). A visiting miss gets a roar and a
 * shake; a home make shakes the place too.
 * The meter only appears while the crowd is affecting the visitors; it goes
 * blue, orange, red and reads LOUD before a pressure snap. At red, the
 * visiting player can't audible for the rest of the lineup.
 *
 * Two-way home field (pulseTwoWay, Realism only, testing): CPU road QBs
 * lose up to 8% accuracy instead of 3%, and loud snaps let the home defense
 * read the visitors' runs up to 25% sooner. Rivalry (+1.5) and night (+1)
 * games raise the crowd ceiling.
 * Off at neutral sites (bowls, title games, later CFP rounds, neutral
 * rivalries): no home crowd there. No penalties (Keegan, Dec 3: no
 * false-start flags). Off online.
 * A counter for good QBs (composure) comes after testing.
 * Player setting STADIUM PULSE (Options page 3, on by default).
 *
 * How it plugs in (html5game/mod/core.js): registered features stadiumPulse,
 * pulseCrowd, pulseRoutes, pulseComposure, pulseExtras (offline only).
 * Hooks it owns: s_draw_wind (meter, crowd, shake), s_draw_my_route (route
 * wobble), s_exhibition_abandon and btn_response_quit_exhibition_confirm
 * (stop the crowd). Rules owned elsewhere, changed through modifiers:
 * pass.released + pass.cpuAccuracy (passing.js), catch.tipped (catching.js),
 * kick.direction (kickoff.js), control.audible (defense-rework.js).
 * Full time is asked of RBC27.matchEnd.over()
 * (gameplay/match-end.js owns s_end_match).
 */
(function (root) {
  'use strict';
  // Debug-panel knobs this file reads (values: html5game/mod/tuning.js).
  if (root && root.RBC27) {
    // The Realism-only Pulse pieces are still tested, so they sit with the
    // other Realism knobs. The rest of Pulse shipped (switches retired Dec 7).
    root.RBC27.knobs('Realism', [
      {key: 'pulseTwoWay', label: 'Pulse (Realism): CPU road QBs rattle as much as you do, home defense reads runs sooner when loud', toggle: true, on: true, fixed: true},
      {key: 'pulseRush', label: 'Pulse (Realism): loud home crowd slows the visiting line\'s pass sets and the CPU road QB\'s first read', toggle: true, on: true, fixed: true}
    ]);
  }
  if (root && root.RBC27) {
    root.RBC27.knobs('Game day + render', [
      {key: 'bigPlayCheer', label: 'Crowd roars on big runs and catches (15+ yards)', toggle: true, on: true, fixed: true}
    ]);
  }
  if (!root || !root.RBC27 || root.__rbc27Pulse) return;
  root.__rbc27Pulse = true;
  var RBC27 = root.RBC27, OWNER = 'gameday/stadium-pulse';
  // Registered features (html5game/mod/core.js). Stadium Pulse follows the
  // player's STADIUM PULSE setting; the newer pieces ship on with it (their
  // debug off-switches were retired Dec 7). All of it is offline only.
  RBC27.feature({id: 'stadiumPulse', area: 'gameday', name: 'Stadium Pulse', online: 'off', setting: 'pulse'});
  [['pulseCrowd', 'Layered big-moment crowd'], ['pulseRoutes', 'Route art wobble on loud road snaps'],
   ['pulseComposure', 'QB composure against crowd noise'], ['pulseExtras', 'Big gains quiet the crowd, phone buzz']]
    .forEach(function (f) { RBC27.feature({id: f[0], area: 'gameday', name: f[1], online: 'off', setting: 'pulse'}); });

  // New (Dec 11, Discord ask), behind its debug toggle while it is tested.
  // Works with or without Stadium Pulse, and at neutral sites.
  RBC27.feature({id: 'bigPlayCheer', area: 'gameday', name: 'Crowd roars on big plays', default: true, online: 'off'});

  var MAX_EXTRA_MISS = 0.06;   // your away throws, at full strength
  var MAX_CPU_ACC_CUT = 0.03;  // CPU away QB accuracy target, at full strength
  var SETTLE = 0.5;            // resting mood, share of the ceiling
  var LOUD_FROM = 50;          // no effect below this
  var SURGE_POINTS = 30;       // pressure-snap surge at a full-size stadium
  var CALM_SURGE = 0.3;        // share of the surge on other visitor snaps
  var SURGE_UP = 0.5;          // per second (about 2 s to peak)
  var SURGE_DOWN = 0.8;        // per second after the snap
  var CROWD_LOOP = 0x02000014; // snd_audience_idle, the native crowd bed (gain 0.2)
  var CHEER = 0x02000002;      // snd_audience_fg, the big-play roar (catches, field goals)
  var MAX_EXTRA_DROP = 0.04;   // visiting receivers, at full strength, once per catch
  var HUSH = 0.35;             // meter while the home offense has the ball
  var METER_FROM = 0.2;        // meter appears above this strength (Pulse 60+)
  var AUDIBLE_LOCK_FROM = 75;  // the meter's red band
  var MAX_AIM_RUSH = 0.35;     // visiting FG aim sweeps up to 35% faster, at full strength

  // Player setting STADIUM PULSE on Options page 3 (settings.js), default on.
  function on() { return RBC27.on('stadiumPulse'); }
  function flag(key) { return RBC27.on(key); }
  // Dynamic crowd audio takes over the speakers only after a loop starts.
  // Continue tracking the meter, pressure, haptics and gameplay effects.
  var crowdReplaced = false;
  function replaceCrowd(on) {
    if (crowdReplaced === on) return;
    crowdReplaced = on;
    if (game) game.gain = -1;
    if (on) {
      roarOff(0);
      if (root.RBC27CrowdMix) root.RBC27CrowdMix.cut();
    }
  }
  function mix() { return !crowdReplaced && flag('pulseCrowd') && root.RBC27CrowdMix; }
  function online() { return root.RBC27.online(); }
  function controller() {
    try { return root.GetWithArray(root.YYASSET_REF(0x69))[0] || null; } catch (_) { return null; }
  }
  function master() {
    try { return root.GetWithArray(root.YYASSET_REF(0x62))[0] || null; } catch (_) { return null; }
  }
  function lowPower() {   // PERFORMANCE setting (html5game/mod/platform/perf-mode.js)
    var p = root.RBC27PerfMode;
    return !!(p && p.on());
  }

  // ---- ceiling: crowd size plus this season's ranking
  function rankBonus(rank) {
    if (!rank) return 0;
    return rank <= 5 ? 3 : rank <= 10 ? 2.5 : rank <= 15 ? 2 : 1.5;
  }
  function ceilingFor(c) {
    var level = Number(c.rbCrowdLevel) || 4, rank = 0;
    try {
      if (!root.global.gmlexhibition && typeof root.rb_crowd_rank === 'function') rank = root.rb_crowd_rank(c.gmlteam[1]);
    } catch (_) {}
    return Math.max(25, Math.min(100, (level + rankBonus(rank) + bigGame(c)) / 8 * 100));
  }
  // Two-way home field (Realism): rivalry games (+1.5) and night games (+1)
  // draw a louder crowd, on the same 1-8 scale as the crowd level.
  function bigGame(c) {
    if (!twoWay(c) || root.global.gmlexhibition) return 0;
    var extra = 0;
    try {
      var home = c.gmlteam[1], away = c.gmlteam[0], get = root.ds_map_find_value;
      if (Number(get(home, 'rival')) === Number(get(away, 'uid')) || Number(get(away, 'rival')) === Number(get(home, 'uid'))) extra += 1.5;
    } catch (_) {}
    try { if (root.RBC27Night && root.RBC27Night.isNight()) extra += 1; } catch (_) {}
    return extra;
  }

  var game = null; // per-match state, keyed to the controller instance
  function state(c) {
    if (!c) return null;
    if (game && game.c === c) {
      // The crowd level is worked out a moment after kickoff; pick it up.
      if (!game.levelSeen && Number(c.rbCrowdLevel) > 0) {
        game.levelSeen = true;
        game.ceiling = ceilingFor(c);
        game.mood = game.ceiling * SETTLE;
      }
      return game;
    }
    var ceiling = ceilingFor(c);
    game = {c: c, ceiling: ceiling, mood: ceiling * SETTLE, surge: 0, levelSeen: Number(c.rbCrowdLevel) > 0,
            last: null, lastTick: Date.now(), shakeUntil: 0, shakeAmp: 0, faded: false,
            wasPresnap: false, sackSeen: false, sackPending: false, play: {loud: 0}, gain: -1,
            hush: 0};
    return game;
  }
  function active(c) {
    var m = master();
    return on() && !online() && c && m && !m.gmlgamepractice && !root.RBC27CareerStart?.practice?.() && !neutralSite(c, m);
  }
  // No Pulse at neutral sites (Keegan, Dec 7): bowls, conference title
  // games, CFP rounds after the first and the neutral rivalries (Florida-
  // Georgia, Texas-Oklahoma) have no home crowd, so nobody gets the meter,
  // roar, shake or effects; the native crowd sound plays as normal. The
  // stadium code answers which games those are (the same rule that paints
  // their stands as a split crowd), once per match.
  var neutralFor = null, neutralAnswer = false;
  function neutralSite(c, m) {
    if (neutralFor === c) return neutralAnswer;
    var answer = false;
    var home = c.gmlteam && c.gmlteam[1], away = c.gmlteam && c.gmlteam[0];
    if (!home || !away) return false;   // teams not set up yet: ask again next frame
    try {
      if (!root.global.gmlexhibition) {
        var ctx = root.rb_crowd_match_context(c, c, m, home, away);
        var split = root.rb_crowd_neutral_split_theme(ctx, home, away, [0], [0]);
        answer = !!(split && split.mode === 'split');
      }
    } catch (_) { answer = false; }
    neutralFor = c;
    neutralAnswer = answer;
    return answer;
  }
  function add(s, amount, erupt) {
    s.mood = Math.max(0, Math.min(s.ceiling, s.mood + amount));
    if (erupt && shown(s) >= 60) shake(s, 380, 1.5 + 2 * (shown(s) / 100));
  }
  // What the meter shows: mood plus surge, capped by the ceiling.
  function shown(s) {
    var v = Math.min(s.ceiling, s.mood + s.surge * SURGE_POINTS * s.ceiling / 100 * scoreFactor(s.c).surge);
    return v * (1 - (1 - HUSH) * s.hush);
  }
  // The scoreboard: a blowout quiets the place (either way), a close game
  // late gets everyone up. Returns multipliers for the resting mood and surge.
  function scoreFactor(c) {
    var score = (c && c.gmlteam_score) || [0, 0];
    var margin = (Number(score[1]) || 0) - (Number(score[0]) || 0), q = Number(c && c.gmlquarter) || 1;
    var gap = Math.abs(margin);
    if (gap >= 21) return {rest: 0.5, surge: 0.5};
    if (gap >= 14) return {rest: 0.7, surge: 0.7};
    if (gap <= 7 && q >= 4) return {rest: 1.3, surge: 1.25};
    if (gap <= 7 && q >= 3) return {rest: 1.15, surge: 1.15};
    return {rest: 1, surge: 1};
  }
  function level() { return game && game.c === controller() ? shown(game) / 100 : 0; }
  function loudness(v) { return Math.max(0, Math.min(1, (v - LOUD_FROM) / (100 - LOUD_FROM))); }
  function pressureSnap(s, c) {
    return Number(c.gmlpossession) === 0 && (Number(c.gmldown) >= 3 || s.sackPending);
  }
  // Effect strength 0-1 for the play in progress (fixed at the snap), less
  // whatever the offense's QB shrugs off.
  function strength() {
    var c = controller();
    if (!game || game.c !== c || !active(c)) return 0;
    return loudness(game.play.loud) * (1 - (game.play.calm || 0));
  }

  // ---- composure (pulseComposure): a QB who has seen it before shrugs off
  // part of the noise. The game has no awareness rating, so it is built from
  // what a QB does have: throw accuracy (skill 1-10, half of it), age as
  // experience (18 = true freshman, 22 = fifth year; 30%) and attitude
  // (0-20; 20%). An average QB (about 0.4) gets nothing back; from there up
  // to 60% of the effect goes away for a perfect one.
  var MAX_CALM = 0.6, CALM_FROM = 0.4;
  function offenseQB() {
    try {
      var list = root.GetWithArray(root.YYASSET_REF(0x6b));
      for (var i = 0; i < list.length; i++)
        if (list[i] && list[i].gmloffense && Number(list[i].gmlposition) === 1 && list[i].gmlpmap != null && list[i].gmlpmap !== -4) return list[i];
    } catch (_) {}
    return null;
  }
  function composure(qb, c) {
    if (!qb) return 0;
    var m = qb.gmlpmap, skill = NaN;
    try { skill = Number(root.gml_Script_s_get_attribute(qb, c, m, 'skill')); } catch (_) {}
    if (!Number.isFinite(skill)) skill = Number(root.ds_map_find_value(m, 'skill'));
    var age = Number(root.ds_map_find_value(m, 'age')), att = Number(root.ds_map_find_value(m, 'attitude'));
    var clamp = function (v) { return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.5; };
    return 0.5 * clamp((skill - 1) / 9) + 0.3 * clamp((age - 18) / 4) + 0.2 * clamp(att / 20);
  }
  function calmFor(c) {
    if (!flag('pulseComposure')) return 0;
    var v = composure(offenseQB(), c);
    return MAX_CALM * Math.max(0, (v - CALM_FROM) / (1 - CALM_FROM));
  }

  // ---- reading the game: scores, downs, possession and the ball, once per frame
  function ball() {
    try { return root.GetWithArray(root.global.gmlmaster_ball)[0] || null; } catch (_) { return null; }
  }
  // A field goal before the kick: power bar, aim and run-up (ball states 0-2).
  function fgSetup(c) {
    if (Number(c.gmlkicking) !== 1) return false;
    var b = ball(), st = b ? Number(b.gmlstate) : -1;
    return st === 0 || st === 1 || st === 2 || st === 18;
  }
  function presnap() {
    var b = ball();
    return !!b && (Number(b.gmlstate) === 0 || Number(b.gmlstate) === 18);
  }
  function canHinderAudible(c) {
    return Number(c.gmlstate) === 2 && Number(c.gmlkicking) === 0 &&
      Number(c.gmlhuman_team) === 0 && Number(c.gmlpossession) === 0 &&
      Number(c.gmldown) >= 1 && Number(c.gmldown) <= 4 && Number(c.gmlaudibles) > 0;
  }
  function audibleLocked(c, s) {
    return s && s.c === c && s.audibleLock && canHinderAudible(c) && presnap();
  }
  RBC27.modifiers('control.audible').add(OWNER, function (allowed, ctx) {
    if (!allowed) return;
    var c = controller();
    if (audibleLocked(c, game) && active(c)) {
      // CALL polls this every frame. Only an actual Change Play attempt
      // should consume the tap, or the crowd also blocks the snap.
      if (ctx && ctx.attempt && typeof root.mouse_clear === 'function') root.mouse_clear(1);
      return false;
    }
  });
  function snapshot(c) {
    var score = c.gmlteam_score || [0, 0];
    return {s0: Number(score[0]) || 0, s1: Number(score[1]) || 0, pos: Number(c.gmlpossession),
            down: Number(c.gmldown), kicking: Number(c.gmlkicking) || 0};
  }
  function trackSnap(c, s, dt) {
    var pre = presnap();
    if (!pre && s.wasPresnap) {                        // snapped
      s.play = {loud: Number(c.gmlpossession) === 0 ? shown(s) : 0,
                pos: Number(c.gmlpossession), scrim: Number(c.gmlscrimmage), pressure: pressureSnap(s, c) && !Number(c.gmlkicking),
                calm: Number(c.gmlpossession) === 0 && !Number(c.gmlkicking) ? calmFor(c) : 0};
      var mx = mix();
      if (mx && s.play.pressure) mx.hold();
      s.buzzed = false;
      s.sackPending = false;
      s.sackSeen = false;
    }
    // Lined up again: a visiting gain of 20+ yards takes the air out of the
    // place for a while (as in CFB).
    if (pre && !s.wasPresnap && flag('pulseExtras') && s.play.pos === 0 && Number(c.gmlpossession) === 0 &&
        Number.isFinite(s.play.scrim) && Number(c.gmlscrimmage) - s.play.scrim >= 20) {
      add(s, -18, false);
      s.surge = 0;
    }
    if (pre && !s.wasPresnap) s.lineupAt = Date.now();
    s.wasPresnap = pre;
    // Surge: the crowd gets up while the visitors line up.
    var target = 0;
    if (pre && Number(c.gmlpossession) === 0 && !Number(c.gmlkicking))
      target = pressureSnap(s, c) ? 1 : CALM_SURGE;
    // A visiting field goal is always a pressure kick, through the aim.
    if (Number(c.gmlpossession) === 0 && fgSetup(c)) target = 1;
    if (s.surge < target) s.surge = Math.min(target, s.surge + SURGE_UP * dt);
    else s.surge = Math.max(target, s.surge - SURGE_DOWN * dt);
    // Once the crowd drowns out an audible, keep the play call for this
    // lineup even if the meter falls before the snap.
    if (!pre) s.audibleLock = false;
    else if (!s.audibleLock && canHinderAudible(c) && pressureSnap(s, c) &&
        shown(s) >= AUDIBLE_LOCK_FROM) s.audibleLock = true;
    // The stadium roars as the visitors line up for a pressure snap, and keeps
    // roaring until the ball is snapped.
    var k = loudness(shown(s)), mx = mix();
    if (mx) {
      roarOff(300);
      // Keep the mixer alive every frame; it only makes noise while lined up
      // for a pressure snap, then holds through the snap (hold() above).
      var build = pre && target === 1 ? Math.min(1, (Date.now() - (s.lineupAt || Date.now())) / 8000) : 0;
      mx.drive({level: target === 1 && k > 0.15 ? 0.35 + 0.65 * k : 0, build: build});
    } else if (target === 1 && k > 0.15) roarOn(k);
    else roarOff(target === 1 ? 900 : 500);
    // Phone buzz once per snap when it reads LOUD (Android; iPhone browsers
    // have no vibration).
    if (flag('pulseExtras') && pre && target === 1 && k > 0.5 && !s.buzzed) { s.buzzed = true; buzz([70, 50, 70]); }
    // Sacks: the native ball-down code puts the ball in state 11.
    var b = ball();
    if (!pre && b && Number(b.gmlstate) === 11 && !s.sackSeen) {
      s.sackSeen = true;
      if (Number(c.gmlpossession) === 0) {
        s.sackPending = true; add(s, 14, true);
        var mxs = mix();
        if (mxs) mxs.swell(Math.max(0.5, loudness(shown(s))));
        cheer(Math.max(0.4, loudness(shown(s))));
        if (flag('pulseExtras')) buzz(140);
      }
      else add(s, -3, false);
    }
  }
  // Field goal result: a make shows up as 3 points; no points a few seconds
  // after the kick is a miss.
  function trackFieldGoal(c, s, now) {
    var score = c.gmlteam_score || [0, 0];
    var s0 = Number(score[0]) || 0, s1 = Number(score[1]) || 0;
    var setup = fgSetup(c), kicked = s.fgSetup && !setup && Number(c.gmlkicking) === 1;
    s.fgSetup = setup;
    if (!s.fg) {
      if (kicked) s.fg = {pos: Number(c.gmlpossession), t: now, s0: s0, s1: s1};
      return;
    }
    var homeKick = s.fg.pos === 1;
    var made = homeKick ? s1 > s.fg.s1 : s0 > s.fg.s0;
    if (made) {
      if (homeKick && s.ceiling >= 50) shake(s, 700, 1.5 + 2.5 * s.ceiling / 100);
      s.fg = null;
    } else if (now - s.fg.t > 3500) {
      if (homeKick) add(s, -8, false);
      else {
        add(s, 18, false);
        if (mix()) mix().swell(Math.max(0.5, s.ceiling / 100));
        if (s.ceiling >= 50) shake(s, 600, 1.5 + 2.5 * s.ceiling / 100);
        cheer(Math.max(0.4, s.ceiling / 100));
      }
      s.fg = null;
    }
  }
  function tick(c) {
    var s = state(c);
    var now = Date.now(), dt = Math.min(1, (now - s.lastTick) / 1000);
    s.lastTick = now;
    var rest = Math.min(s.ceiling, s.ceiling * SETTLE * scoreFactor(c).rest);
    s.mood += (rest - s.mood) * dt * 0.03; // settles over roughly half a minute
    // The home crowd hushes while its own offense has the ball.
    var homeBall = Number(c.gmlpossession) === 1 && !Number(c.gmlkicking);
    s.hush = homeBall ? Math.min(1, s.hush + dt / 1.5) : Math.max(0, s.hush - dt / 1.5);
    trackSnap(c, s, dt);
    trackFieldGoal(c, s, now);
    var cur = snapshot(c), prev = s.last;
    s.last = cur;
    if (!prev) return;
    var home = cur.s1 - prev.s1, away = cur.s0 - prev.s0;
    if (home > 0) add(s, home >= 6 ? 30 : home >= 3 ? 14 : 8, true);
    if (away > 0) add(s, away >= 6 ? -22 : -10, false);
    if (home > 0 || away > 0) return;
    if (cur.pos !== prev.pos) s.sackPending = false;
    if (cur.pos !== prev.pos && prev.down >= 1 && prev.down <= 4 && !prev.kicking) {
      // Possession changed without a score: a takeaway on downs 1-3, a stop
      // on 4th. Punts also land here as a smaller "stop" cheer.
      var homeGotBall = cur.pos === 1;
      var takeaway = prev.down <= 3;
      add(s, homeGotBall ? (takeaway ? 25 : 8) : (takeaway ? -14 : -3), homeGotBall && takeaway);
      if (homeGotBall && (takeaway || prev.down === 4) && mix()) mix().swell(Math.max(0.5, loudness(shown(s))));
      return;
    }
    if (cur.pos === prev.pos && cur.down !== prev.down) {
      var homeBall = cur.pos === 1;
      if (cur.down === 4 && prev.down === 3 && !homeBall) {               // third-down stop
        add(s, 14, true);
        if (mix()) mix().swell(Math.max(0.5, loudness(shown(s))));
      }
      else if (cur.down === 1 && prev.down > 1) {
        // A first down. The visitors converting on 3rd or 4th quiets the place.
        if (homeBall) add(s, 3, false);
        else add(s, prev.down >= 3 ? -12 : -4, false);
      }
    }
  }

  // ---- crowd sound: a sustained roar until the snap
  // The roar clip is 4.3 s, so two looped copies run half a clip apart at
  // slightly different pitches; their seams never line up, which reads as one
  // continuous roar rather than a repeating sample.
  var roar = null;
  function soundOn() {
    var m = master();
    try { return !!(m && root.ds_map_find_value(m.gmlmap_options, 'op_soundfx')); } catch (_) { return false; }
  }
  function roarGain(k) { return 0.3 + 0.4 * Math.min(1, k); }   // per copy
  function roarOn(k) {
    if (crowdReplaced || !soundOn()) return;
    var g = Math.round(roarGain(k) * 20) / 20;
    if (!roar) {
      roar = {voices: [], gain: g, timer: null};
      var start = function (pitch) {
        if (!roar) return;
        var v = root.audio_play_sound(root.YYASSET_REF(CHEER), 1, true);
        root.audio_sound_pitch(v, pitch);
        root.audio_sound_gain(v, 0, 0);
        root.audio_sound_gain(v, roar.gain, 700);
        roar.voices.push(v);
      };
      start(0.93 + Math.random() * 0.03);
      roar.timer = setTimeout(function () { start(0.97 + Math.random() * 0.03); }, 2150);
      return;
    }
    if (g !== roar.gain) {
      roar.gain = g;
      roar.voices.forEach(function (v) { root.audio_sound_gain(v, g, 300); });
    }
  }
  function roarOff(fadeMs) {
    if (!roar) return;
    var r = roar;
    roar = null;
    clearTimeout(r.timer);
    r.voices.forEach(function (v) {
      try { root.audio_sound_gain(v, 0, fadeMs); } catch (_) {}
      setTimeout(function () { try { root.audio_stop_sound(v); } catch (_) {} }, fadeMs + 50);
    });
  }

  function buzz(pattern) {
    try { if (root.navigator && typeof root.navigator.vibrate === 'function' && soundOn()) root.navigator.vibrate(pattern); } catch (_) {}
  }

  // ---- crowd sound: one-off roar (sacks)
  function cheer(strengthNow, gain) {
    if (crowdReplaced) return;
    try {
      var m = master();
      if (!m || !root.ds_map_find_value(m.gmlmap_options, 'op_soundfx')) return;
      var snd = root.audio_play_sound(root.YYASSET_REF(CHEER), 1, false);
      root.audio_sound_pitch(snd, 0.9 + Math.random() * 0.1);
      root.audio_sound_gain(snd, gain != null ? gain : 0.45 + 0.55 * Math.min(1, strengthNow), 0);
      root.audio_sound_gain(snd, 0, 2600);   // the native catch roar fades the same way
    } catch (_) {}
  }

  // ---- crowd sound: the native crowd bed swells with the meter
  function crowdSound(s) {
    if (crowdReplaced || s.faded) return;
    try {
      if (!root.audio_is_playing(root.YYASSET_REF(CROWD_LOOP))) return;
      var p = shown(s) / 100;
      var gain = Math.round((0.2 + 0.5 * p * p) * 50) / 50;   // 0.2 quiet, 0.7 full house
      if (gain === s.gain) return;
      s.gain = gain;
      root.audio_sound_gain(root.YYASSET_REF(CROWD_LOOP), gain, 400);
    } catch (_) {}
  }
  function restoreSound() {
    if (crowdReplaced || !game || game.gain < 0 || game.faded) return;
    game.gain = -1;
    try {
      if (root.audio_is_playing(root.YYASSET_REF(CROWD_LOOP))) root.audio_sound_gain(root.YYASSET_REF(CROWD_LOOP), 0.2, 400);
    } catch (_) {}
  }
  // The native game fades the crowd out at full time (s_end_match, owned by
  // gameplay/match-end.js, which answers whether the match is over) and when
  // an exhibition is abandoned. Stop steering the crowd from then on.
  function matchOver(c) {
    if (!game || game.faded || !RBC27.matchEnd.over(c)) return false;
    game.faded = true;
    roarOff(600);
    if (root.RBC27CrowdMix) root.RBC27CrowdMix.cut();
    return true;
  }
  RBC27.hook('s_exhibition_abandon', OWNER, function (native) {
    return function () {
      if (game) game.faded = true;
      roarOff(600);
      if (root.RBC27CrowdMix) root.RBC27CrowdMix.cut();
      return native.apply(this, arguments);
    };
  });

  // Quitting an exhibition from the pause menu skips both of those. The
  // roar loops were paused with everything else, so stop them outright or the
  // next audio_resume_all (the next unpause) brings them back forever.
  RBC27.hook('btn_response_quit_exhibition_confirm', OWNER, function (native) {
    return function () {
      try { offMatch(0); } catch (_) {}
      return native.apply(this, arguments);
    };
  });
  RBC27.modifiers('career.practiceStart').add(OWNER, function () { offMatch(0); });
  function offMatch(fadeMs) {
    stopShake();
    restoreSound();
    roarOff(fadeMs);
    if (root.RBC27CrowdMix) root.RBC27CrowdMix.cut();
  }

  // ---- screen shake: CSS transform on the game canvas (no effect on logic)
  var canvas = null;
  function shake(s, ms, amp) {
    if (lowPower()) amp *= 0.5;
    s.shakeUntil = Date.now() + ms;
    s.shakeAmp = Math.max(s.shakeAmp && Date.now() < s.shakeUntil ? s.shakeAmp : 0, amp);
  }
  function applyShake(c, s) {
    canvas = canvas || root.document.getElementById('canvas');
    if (!canvas) return;
    var now = Date.now(), amp = 0;
    if (now < s.shakeUntil) amp = s.shakeAmp * ((s.shakeUntil - now) / 380);
    // Faint rumble while the visitors line up for a loud pressure snap.
    else if ((presnap() || fgSetup(c)) && pressureSnap(s, c) && loudness(shown(s)) >= 0.5) amp = 0.6;
    if (amp > 0.05) {
      var dx = (Math.random() * 2 - 1) * amp, dy = (Math.random() * 2 - 1) * amp;
      canvas.style.transform = 'translate(' + dx.toFixed(2) + 'px,' + dy.toFixed(2) + 'px)';
      canvas.rbPulseShaking = true;
    } else if (canvas.rbPulseShaking) {
      canvas.style.transform = '';
      canvas.rbPulseShaking = false;
    }
  }
  function stopShake() {
    if (canvas && canvas.rbPulseShaking) { canvas.style.transform = ''; canvas.rbPulseShaking = false; }
  }

  // ---- meter: drawn in the match GUI pass (s_draw_wind runs every frame)
  // Shown only while it is doing something (Keegan, Dec 3): the visitors
  // have the ball and the crowd is loud enough to matter (Pulse 60+, so the
  // throw effects are at least a fifth of full) before the snap, or the play
  // in progress was snapped into a loud crowd. It fades in and out.
  function meterWanted(c, s) {
    var kick = Number(c.gmlkicking);
    if (Number(c.gmlpossession) !== 0 || (kick && kick !== 1)) return false;
    if (kick === 1 && !fgSetup(c)) return false;
    return audibleLocked(c, s) || (presnap() ? loudness(shown(s)) : loudness(s.play.loud)) > METER_FROM;
  }
  function drawMeter(inst, c, s) {
    var now = Date.now(), dt = Math.min(0.1, (now - (s.meterTick || now)) / 1000);
    s.meterTick = now;
    s.meterA = Math.max(0, Math.min(1, (s.meterA || 0) + (meterWanted(c, s) ? dt : -dt) / 0.25));
    if (s.meterA <= 0) return;
    var A = s.meterA;
    var gw = root.display_get_gui_width();
    var w = 54, h = 4, x = Math.round(gw / 2 - w / 2), y = 13;
    var p = shown(s) / 100, cap = s.ceiling / 100;
    var col = p < 0.45 ? 0xd8a24a : p < AUDIBLE_LOCK_FROM / 100 ? 0x2a8fe0 : 0x2e2ec8; // BGR: blue, orange, red
    var a = root.draw_get_alpha();
    root.draw_set_alpha(0.55 * A);
    root.draw_rectangle_colour(x - 1, y - 1, x + w + 1, y + h + 1, 0, 0, 0, 0, false);
    root.draw_set_alpha(0.35 * A);
    root.draw_rectangle_colour(x, y, x + Math.round(w * cap), y + h, 0x606060, 0x606060, 0x606060, 0x606060, false);
    root.draw_set_alpha(A);
    if (p > 0.01) root.draw_rectangle_colour(x, y, x + Math.max(1, Math.round(w * p)), y + h, col, col, col, col, false);
    try {
      root.draw_set_font(root.global.gmlfnt_small_flex);
      root.draw_set_halign(1);
      root.draw_set_valign(1);
      var loud = (presnap() || fgSetup(c)) && pressureSnap(s, c) && loudness(shown(s)) > 0.2;
      var label = audibleLocked(c, s) ? 'TOO LOUD TO AUDIBLE' : loud ? 'LOUD' : 'CROWD';
      root.gml_Script_draw_hd_text(inst, inst, gw / 2, y - 6, label);
    } catch (_) {}
    root.draw_set_alpha(a);
  }

  // ---- big plays: the crowd roars when a run or catch goes 15+ yards
  // While the ball is live on a scrimmage play (downs 1-4, not a kick), the
  // carrier's distance past the line of scrimmage is watched every frame.
  // The first time it reaches 15 yards (a long run, or a catch that far
  // downfield) the stadium roars once (the native catch roar, snd_audience_
  // fg): full for the home team, under half for the visitors' fans, 80% at
  // a neutral site. 35+ yards (a breakaway) roars again, louder.
  // With Stadium Pulse on, a home big play also lifts the meter and swells
  // the layered crowd. A visiting big play still quiets the place after the
  // play (pulseExtras, above).
  var BIG_PLAY_YARDS = 15, BREAKAWAY_YARDS = 35, PX_PER_YARD = 20;
  var bigPlay = {c: null, play: 0, steps: 0};
  function carrierGain(c, b) {
    if (!b || Number(b.gmlstate) !== 5 || b.gmlis_dead) return -1;
    var holder = null;
    try { holder = root.GetWithArray(b.gmlholder)[0] || null; } catch (_) {}
    // The offense still has it (a pick or fumble return is not a big play).
    if (!holder || !holder.gmloffense) return -1;
    var dir = 0;
    try { dir = Number(root.RBDefense.attackDirection(c, holder)); } catch (_) {}
    var los = Number(c.gmlx_scrim);
    if ((dir !== 1 && dir !== -1) || !Number.isFinite(los)) return -1;
    return (Number(holder.x) - los) * dir / PX_PER_YARD;
  }
  function trackBigPlay(c) {
    if (!RBC27.on('bigPlayCheer') || !c) return;
    var m = master();
    if (!m || m.gmlgamepractice || root.RBC27CareerStart?.practice?.() || RBC27.matchEnd.over(c)) return;
    if (bigPlay.c !== c) bigPlay = {c: c, play: 0, steps: 0};
    if (presnap()) { bigPlay.steps = 0; return; }   // a new play resets it
    var down = Number(c.gmldown);
    if (Number(c.gmlstate) !== 2 || Number(c.gmlkicking) || !(down >= 1 && down <= 4)) return;
    var gain = carrierGain(c, ball());
    var step = gain >= BREAKAWAY_YARDS ? 2 : gain >= BIG_PLAY_YARDS ? 1 : 0;
    if (step <= bigPlay.steps) return;
    bigPlay.steps = step;
    var home = Number(c.gmlpossession) === 1;
    var neutral = !root.global.gmlexhibition && neutralSite(c, m);
    cheer(0, (neutral ? 0.8 : home ? 1 : 0.45) * (step === 2 ? 1 : 0.8));
    if (home && !neutral && active(c)) {
      var st = state(c);
      add(st, step === 2 ? 10 : 6, step === 2);
      if (mix()) mix().swell(Math.max(0.5, loudness(shown(st))));
    }
  }

  // The meter, crowd and shake run in the match GUI pass: s_draw_wind runs
  // every frame of a match.
  RBC27.hook('s_draw_wind', OWNER, function (native) {
    return function (inst, other) {
      var result = native.apply(this, arguments);
      try {
        var c = controller();
        if (!online() && c && Number(c.gmlstate) !== 10) trackBigPlay(c);
        if (active(c)) matchOver(c);
        if (active(c) && Number(c.gmlstate) === 10) {
          // Paused: freeze the crowd. No rumble under the pause menu, and the
          // roar stops (the mixer fades out on its own once it is not driven).
          stopShake();
          roarOff(150);
          state(c).lastTick = Date.now();
        } else if (active(c)) {
          var s = state(c);
          tick(c);
          applyShake(c, s);
          crowdSound(s);
          drawMeter(inst, c, s);
        } else offMatch(300);
      } catch (_) {}
      return result;
    };
  });

  // ---- effects on the visiting offense
  // Passing is owned by html5game/mod/gameplay/passing.js; this is one of
  // its 'pass.released' modifiers (runs after the native launch).
  RBC27.modifiers('pass.released').add('crowdNoise', function (result, ctx) {
      var b = ctx.ball;
      try {
        var c = controller(), k = strength();
        // You are the visitor and you have the ball.
        if (k > 0 && Number(c.gmlpossession) === 0 && Number(c.gmlhuman_team) === 0 &&
            b && Number(b.gmlstate) === 3 && Number.isFinite(Number(b.gmldirec)) &&
            Math.random() < MAX_EXTRA_MISS * k)
          b.gmldirec = Number(b.gmldirec) + (Math.random() < 0.5 ? -1 : 1) * (1 + Math.random() * 1.4);
      } catch (_) {}
  });
  // The CPU QB's clean-throw chance is owned by passing.js too; CPU visitors
  // throwing into your home crowd are one of its 'pass.cpuAccuracy' modifiers.
  RBC27.modifiers('pass.cpuAccuracy').add('crowdNoise', function (v) {
    try {
      var c = controller(), k = strength();
      if (k > 0 && Number(c.gmlpossession) === 0 && Number(c.gmlhuman_team) === 1)
        return v * (1 - (twoWay(c) ? TWO_WAY_CPU_ACC_CUT : MAX_CPU_ACC_CUT) * k);
    } catch (_) {}
  });

  // ---- two-way home field (pulseTwoWay, Realism only). Without it the
  // crowd mostly hurts YOU on the road: +6% misthrows and +4% drops, while
  // a CPU visitor only loses 3% accuracy and nobody on the home side gets
  // anything. With it the CPU road QB loses up to 8% (about what your +6%
  // misthrow costs you), and on a loud snap the home defenders read a run
  // up to 25% sooner, whichever side is home. Reads only: nobody runs
  // faster. Scales with the stadium like every Pulse effect.
  var TWO_WAY_CPU_ACC_CUT = 0.08, TWO_WAY_READ = 0.25;
  function twoWay(c) {
    var r = root.RBC27Realism, k = root.RBC27Knobs;
    return !!(k && k.knob('pulseTwoWay') && r && r.active && r.active(c));
  }
  // The read timer is owned by defense-rework.js; this is one of its
  // 'run.readDelay' modifiers. The visitors (possession 0) are running.
  RBC27.modifiers('run.readDelay').add('crowdHomeDefense', function (delay, ctx) {
    try {
      var c = ctx && ctx.cont;
      if (!c || Number(c.gmlpossession) !== 0 || !twoWay(c)) return delay;
      var k = strength();
      return k > 0 ? Number(delay) * (1 - TWO_WAY_READ * k) : delay;
    } catch (_) { return delay; }
  });

  // ---- loud pass rush (pulseRush, Realism only, with pulseTwoWay). On a
  // loud visiting pass the offensive line gets off the ball late: its block
  // strength (tackling.js owns it; this is a 'tackle.strength' modifier) drops
  // up to 15%, so the home rush gets home a bit sooner. And a CPU road QB
  // takes up to 25% longer to find his first read (cpu-brain.js owns the
  // timer; 'cpu.passDelay' modifier). Nobody gets faster.
  var RUSH_BLOCK_CUT = 0.15, ROAD_READ = 0.25;
  function rush(c) { var k = root.RBC27Knobs; return !!(k && k.knob('pulseRush')) && twoWay(c); }
  RBC27.modifiers('tackle.strength').add('crowdPassRush', function (value, ctx) {
    try {
      var c = ctx && ctx.cont || controller(), a = ctx && ctx.attacker, t = ctx && ctx.target, b = ctx && ctx.ball;
      if (!c || Number(c.gmlpossession) !== 0 || !a || !a.gmloffense || Number(a.gmlposition) !== 5 ||
          !t || t.gmloffense || c.gmlrunning_play || (b && Number(b.gmlstate) === 19) || !rush(c)) return value;
      var k = strength();
      return k > 0 ? Number(value) * (1 - RUSH_BLOCK_CUT * k) : value;
    } catch (_) { return value; }
  });
  RBC27.modifiers('cpu.passDelay').add('crowdRoadQB', function (delay, ctx) {
    try {
      var c = ctx && ctx.cont;
      if (!c || Number(c.gmlpossession) !== 0 || Number(c.gmlhuman_team) !== 1 || !rush(c)) return delay;
      var k = strength();
      return k > 0 ? Number(delay) * (1 + ROAD_READ * k) : delay;
    } catch (_) { return delay; }
  });

  // Visiting field goals: the aim sweeps faster on a loud kick. The native
  // sweep moves gmlkicky between 200 and 400 each frame; add a share of
  // that frame's step and re-aim at the new point.
  // Kick aim is owned by html5game/mod/gameplay/kickoff.js; this is one of
  // its 'kick.direction' modifiers (runs after this frame's sweep).
  RBC27.modifiers('kick.direction').add('crowdNoise', function (result, ctx) {
    var b = ctx.ball, before = ctx.before;
    try {
      var c = controller(), k = strength();
      if (k > 0 && b && Number(c.gmlkicking) === 1 && Number(c.gmlpossession) === 0 && Number.isFinite(before)) {
        var step = Number(b.gmlkicky) - before;
        var h = root.GetWithArray(b.gmlholder)[0];
        if (step && h) {
          var y = Math.max(200, Math.min(400, Number(b.gmlkicky) + step * MAX_AIM_RUSH * k));
          b.gmlkicky = y;
          return -root.point_direction(h.x, h.y, b.gmlkickx, y);
        }
      }
    } catch (_) {}
  });

  // Visiting receivers: one extra drop roll per catch on loud snaps.
  // Once per pass: passing.js counts throws.
  function throwId() { return root.RBC27Passing ? root.RBC27Passing.throwCount() : 0; }
  // Catching is owned by html5game/mod/gameplay/catching.js; crowd noise is
  // one of its 'catch.tipped' modifiers (runs after the native bobble check).
  RBC27.modifiers('catch.tipped').add('crowdNoise', function (tipped, ctx) {
      var inst = ctx.inst, other = ctx.other;
      try {
        var c = controller(), k = strength(), b = root.GetWithArray(root.global.gmlmaster_ball)[0];
        if (!tipped && k > 0 && inst && inst.gmloffense && Number(c.gmlpossession) === 0 &&
            b && Number(b.gmlstate) === 3 && b.rbPulseRoll !== throwId()) {
          b.rbPulseRoll = throwId();
          if (Math.random() < MAX_EXTRA_DROP * k) {
            root.gml_Script_slog(inst, other, '>>> Tipped: crowd noise');
            root.gml_Script_s_sound_bounce(inst, other);
            root.gml_Script_s_drop_ball(inst, other, false);
            return true;
          }
        }
      } catch (_) {}
      return tipped;
  });

  // ---- route art wobble (pulseRoutes): before a loud visiting snap your
  // route lines sway and squiggle, more toward the end of each route and the
  // louder it is (CFB's "routes squiggle"). Only the drawing moves: the
  // native draw also sets the route's end direction, which receiver AI reads,
  // so that is worked out again from the real route afterwards.
  var MAX_WOBBLE = 7;   // GUI px at the far end of a route, full noise
  function wobbleStrength(c) {
    if (!flag('pulseRoutes') || !game || game.c !== c || !active(c)) return 0;
    // Route art is only drawn for your own offense, so no human-team check.
    if (Number(c.gmlpossession) !== 0 || Number(c.gmlkicking)) return 0;
    var now = Date.now();
    if (presnap() && (!game.calmAt || now - game.calmAt > 1000)) { game.calmAt = now; game.calmNow = calmFor(c); }
    var k = presnap() && pressureSnap(game, c) ? loudness(shown(game)) * (1 - (game.calmNow || 0)) : 0;
    // Ease in and out so it does not snap on or off.
    var dt = Math.min(0.1, (now - (game.wobbleTick || now)) / 1000);
    game.wobbleTick = now;
    game.wobble = (game.wobble || 0) + (k - (game.wobble || 0)) * Math.min(1, dt * 4);
    return game.wobble < 0.03 ? 0 : game.wobble;
  }
  // Same walk as the native draw (and RBDefense.hideRouteAndUpdateDirection),
  // on the real route points.
  function realEndDir(p, c) {
    if (!root.path_exists(p.gmlmy_route)) return;
    var count = root.path_get_number(p.gmlmy_route), dir = Number(c.gmldrivedir);
    var lastX = p.gmlmy_route_startx, lastY = p.gmlmy_route_starty, end = 999;
    for (var i = 0; i < count; i++) {
      var nextX = Math.round(p.gmlmy_route_startx + root.path_get_point_x(p.gmlmy_route, i));
      var oy = root.path_get_point_y(p.gmlmy_route, i);
      var nextY = Math.round(p.gmlmy_route_starty > 300 ? p.gmlmy_route_starty - oy : p.gmlmy_route_starty + oy);
      if ((dir === -1 && nextX <= lastX) || (dir === 1 && nextX >= lastX)) end = root.point_direction(lastX, lastY, nextX, nextY);
      lastX = nextX; lastY = nextY;
    }
    p.gmlmy_route_end_dir = end;
  }
  // Route colours go through 'route.colour' (value = the native BGR colour,
  // ctx = {inst}); career-matchday.js turns the coach's preferred route gold.
  var routeColours = RBC27.modifiers('route.colour');
  function withRouteColour(inst, run) {
    var set = root.draw_set_colour;
    if (!routeColours.ids().length || typeof set !== 'function') return run();
    root.draw_set_colour = function (col) { return set.call(this, routeColours.apply(col, {inst: inst})); };
    try { return run(); } finally { root.draw_set_colour = set; }
  }
  RBC27.hook('s_draw_my_route', OWNER, function (nativeRoute) {
    return function (inst, other) {
      if(!RBC27.modifiers('route.visible').apply(true,{inst:inst})){
        // Route endpoints still matter to CPU receivers even when hidden.
        if(root.RBDefense&&root.RBDefense.hideRouteAndUpdateDirection)root.RBDefense.hideRouteAndUpdateDirection(inst);
        return;
      }
      var self = this, args = arguments;
      return withRouteColour(inst, function () { return wobbleRoute.apply(self, args); });
    };
    function wobbleRoute(inst, other) {
      var originalRoute = nativeRoute;
      var k = 0, c = null;
      try { c = controller(); k = c ? wobbleStrength(c) : 0; } catch (_) {}
      var px = root.path_get_point_x, py = root.path_get_point_y;
      if (!k || !inst || typeof px !== 'function' || typeof py !== 'function' ||
          (root.RBDefense && root.RBDefense.playing && root.RBDefense.playing(c)))
        return originalRoute.apply(this, arguments);
      var n = 1;
      try { n = Math.max(1, root.path_get_number(inst.gmlmy_route) - 1); } catch (_) {}
      var t = Date.now() / 1000, seed = (Number(inst.id) || 0) * 1.37, speed = 2.2 + 3.5 * k;
      function amp(i) { return MAX_WOBBLE * k * (0.25 + 0.75 * Math.min(1, i / n)); }
      root.path_get_point_x = function (path, i) {
        return px(path, i) + amp(i) * Math.sin(t * speed + i * 1.9 + seed) * (0.7 + 0.3 * Math.sin(t * 7.3 + i));
      };
      root.path_get_point_y = function (path, i) {
        return py(path, i) + amp(i) * Math.cos(t * speed * 1.27 + i * 2.6 + seed);
      };
      try { return originalRoute.apply(this, arguments); }
      finally {
        root.path_get_point_x = px;
        root.path_get_point_y = py;
        try { realEndDir(inst, c); } catch (_) {}
      }
    }
  });

  root.RBC27Pulse = {replaceCrowd: replaceCrowd, level: level, strength: strength, rankBonus: rankBonus,
                     composure: function () { var c = controller(); return {qb: composure(offenseQB(), c), calm: c ? calmFor(c) : 0}; },
                     state: function () { return game && {mood: game.mood, surge: game.surge, shown: shown(game), ceiling: game.ceiling, meter: game.meterA || 0, play: game.play, sackPending: game.sackPending, gain: game.gain}; },
                     bump: function (n) { var c = controller(); if (c) add(state(c), n, true); }};
})(typeof window !== 'undefined' ? window : this);
