/*
 * RBC27 difficulty: the one place that answers "how hard is this snap?".
 *
 *   RBC27Difficulty.setting()       the Difficulty button, 1-4 (Easy,
 *                                   Medium, Hard, Heisman); an old Dynamic
 *                                   save (any other value) becomes Medium
 *   RBC27Difficulty.realism(cont)   Realism's smooth level 1-4 for this snap,
 *                                   or null when Realism is off / online
 *   RBC27Difficulty.level(cont)     what the game plays at: Realism rounded,
 *                                   else the setting (= RBDefense.difficultyLevel)
 *   RBC27Difficulty.table(cont)     level clamped to 1-4 (2 if unknown), for
 *                                   tables keyed by difficulty
 *   RBC27Difficulty.rows(cont)       table(), but Realism's top level uses the
 *                                   Hard rows (knob realismHardRows)
 *   RBC27Difficulty.heismanRules(cont) rows(cont) === 4: the Heisman-only
 *                                   run rules tuned for a flat-10 CPU
 *   RBC27Difficulty.defender(cont)  your-defender tables: online always 4
 *                                   (online is shared rules at full values)
 *   RBC27Difficulty.brain(cont)     the CPU's reads (call habits, blitz
 *                                   recognition): Realism scales them with
 *                                   the Difficulty button
 *
 *   RBC27Difficulty.realismOn()     true when the REALISM switch is ON
 *   RBC27Difficulty.toggleRealism() flips it (Options page 1)
 *
 * Two separate settings (Keegan, Dec 5): the Difficulty button cycles
 *   FRESHMAN -> VARSITY -> ALL-AMERICAN -> HEISMAN, and REALISM is its own
 * ON/OFF switch next to it. Realism changes how games work (the matchup,
 * not a flat level, decides how strong the CPU plays); the Difficulty
 * button still says how hard that is, so Realism + Freshman is gentle and
 * Realism + Heisman is brutal (realism.js reads setting() as its baseline).
 *
 * With Realism ON the compiled game never sees op_difficulty 4: about fifty
 * compiled checks read it (== 4 for Heisman's flat 5-star cheats, >= 3,
 * switches with no case for 5), and the cheats would undo the matchup. So
 * Realism + Heisman stores the button in master.rbRealismBase and keeps
 * op_difficulty at 3 underneath (off the field it plays as All-American,
 * the same as the old REALISM picker slot). Freshman to All-American are
 * stored as themselves. Online (H2H) ignores Realism, like every Realism rule.
 *
 * Saved per save file, like op_difficulty: rb_realism and rb_realism_base
 * are save fields (dynasty/save-fields.js), and loading op_difficulty is
 * filtered there to apply them. A save
 * from the old REALISM picker slot (rb_realism 1, no base) loads as
 * Realism ON + All-American, which plays exactly as before. A save with no
 * rb_realism key takes the older REALISM switch from the GAMEPLAY page.
 * A brand-new save starts with Realism ON (Dec 12 launch: Realism is the
 * default mode) at whatever Difficulty the button holds; the player can
 * still switch it off on OPTIONS page 1. Existing saves keep their setting.
 *
 * The name a played game is stamped with (your fixture's "difficulty", shown
 * on the post-game screen, replay watermark and schedule) says "Realism" when
 * Realism is on, through a full-time listener (RBC27.matchEnd).
 *
 * Owns RBDefense.difficultyLevel (RBC27.hook). Before this file, the setting
 * was read in gameplay-balance-2026.js, Realism wrapped difficultyLevel in
 * realism.js, and catching, tuning, run defense, trucking and the defense
 * controls each had their own "clamp to 1-4, default 2" copy.
 * Realism's matchup model stays in realism.js; this file only asks it for
 * the level. The REALISM button itself is drawn by menus/settings.js.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27Difficulty || !root.RBDefense) return;
  var RBC27 = root.RBC27, OWNER = 'gameplay/difficulty';

  function master() {
    try {
      var a = root.GetWithArray(root.YYASSET_REF(0x00000062));
      return a && a[0];
    } catch (_) { return null; }
  }
  // From gameplay-balance-2026.js; with Realism on, the button lives in
  // master.rbRealismBase (see the header).
  function setting() {
    var m = master();
    if (!m) return 2;
    if (m.rbRealism === true && !online() && [1, 2, 3, 4].includes(Number(m.rbRealismBase)))
      return Number(m.rbRealismBase);
    var n = Number(m.gmlop_difficulty);
    if (![1, 2, 3, 4].includes(n)) {
      m.gmlop_difficulty = 2; // Old Dynamic saves migrate to Medium.
      return 2;
    }
    return n;
  }
  // What the compiled game is allowed to see: never Heisman under Realism.
  var REALISM_NATIVE_MAX = 3;
  function store(m, button, realismOn) {
    m.rbRealism = !!realismOn;
    m.rbRealismBase = button;
    m.gmlop_difficulty = realismOn ? Math.min(button, REALISM_NATIVE_MAX) : button;
  }
  function realismOn() {
    var m = master();
    return !!(m && m.rbRealism === true);
  }
  function realism(cont) {
    var r = root.RBC27Realism;
    return r && typeof r.level === 'function' ? r.level(cont) : null;
  }
  // IMPOSSIBLE sits above Heisman: the Heisman game underneath (Realism off)
  // plus the sharper CPU set up at the bottom of this file.
  var LABEL = 'IMPOSSIBLE';
  function impossible() {
    var m = master();
    return !!(m && m.rbImpossible === true) && !online();
  }
  function setImpossible(m, on) {
    if (on && !m.rbImpossible) {
      m.rbRealismBefore = m.rbRealism === true;
      store(m, 4, false);
      m.rbImpossible = true;
    } else if (!on && m.rbImpossible) {
      m.rbImpossible = false;
      store(m, setting(), m.rbRealismBefore === true);
    }
  }
  function level(cont) {
    var e = realism(cont);
    return e === null || e === undefined ? setting() : Math.round(e);
  }
  function table(cont) {
    var n = 2;
    try { n = Number(root.RBDefense.difficultyLevel(cont)) || 2; } catch (_) {}
    return Math.max(1, Math.min(4, n));
  }
  // Heisman-only rules (run-defense rows, the CPU's weaker chase help and
  // your blockers' extra contact on your runs) were tuned against Heisman's
  // flat-10 CPU. Realism's CPU keeps its real ratings, so under Realism
  // those rules made a stronger defense softer against the run once the
  // matchup level rounded to 4. With knob realismHardRows (Realism section,
  // on) Realism plays its top level on the Hard rows instead.
  function hardRowsUnderRealism(cont) {
    var k = root.RBC27Knobs;
    return realism(cont) !== null && realism(cont) !== undefined &&
      !!(k && k.knob('realismHardRows'));
  }
  function rows(cont) {
    var n = table(cont);
    return n === 4 && hardRowsUnderRealism(cont) ? 3 : n;
  }
  function heismanRules(cont) {
    return rows(cont) === 4;
  }
  function online() { return root.RBC27.online(); }

  // ---- The Difficulty button and the REALISM switch -----------------------
  function setDifficulty(n) {
    var m = master();
    if (!m || ![1,2,3,4].includes(Number(n))) return false;
    setImpossible(m, false);
    store(m, Number(n), realismOn());
    return true;
  }
  // Freshman, Varsity, All-American, Heisman, IMPOSSIBLE, round again.
  function cycle() {
    var m = master();
    if (!m) return;
    if (m.rbImpossible) return setDifficulty(1);
    if (setting() === 4) return setImpossible(m, true);
    setDifficulty(setting() + 1);
  }
  function toggleRealism() {
    var m = master();
    if (!m) return;
    // Turning Realism on steps down from IMPOSSIBLE to Heisman.
    m.rbImpossible = false;
    store(m, setting(), !realismOn());
  }
  // The button's label (Options page 1, instance 100303) comes from
  // op_difficulty; under Realism + Heisman that reads All-American, so it is
  // rewritten from setting().
  var difficultyName = null;
  RBC27.hook('btn_click_OptionsDifficulty', OWNER, function () {
    return function (inst, other) {
      cycle();
      if (typeof root.gml_Script_s_update_options === 'function')
        root.gml_Script_s_update_options(inst, other);
    };
  });
  RBC27.hook('s_update_options', OWNER, function (previous) {
    return function (inst, other) {
      var result = previous.apply(this, arguments);
      if (realismOn() && difficultyName) {
        try { var l = root.yyInst(inst, other, 100303); if (l) l.gmltext = difficultyName(inst, other, setting()); } catch (_) {}
      }
      return result;
    };
  });
  // New-dynasty screen button and label.
  RBC27.hook('s_college_details_difficulty_btn_action', OWNER, function () {
    return function (inst, other) {
      cycle();
      if (inst && inst.gmlcol != null && typeof root.yyInst === 'function') {
        try {
          var label = root.yyInst(inst, other, inst.gmlcol);
          if (label) label.gmltext = root.gml_Script_s_get_college_details_difficulty_label_text(inst, other);
        } catch (_) {}
      }
    };
  });
  RBC27.hook('s_get_difficulty_str', OWNER, function (previous) {
    difficultyName = function (inst, other, n) { return String(previous.call(root, inst, other, n)).toUpperCase(); };
    return function (inst, other, requested) {
      if (requested === 0 || requested == null || inst && requested === inst.undefined) requested = setting();
      if (Number(requested) === 4 && impossible()) return LABEL;
      return previous.call(this, inst, other, requested);
    };
  });

  // ---- The difficulty a played game is stamped with -------------------------
  // s_end_match writes the difficulty name into your fixture (key
  // "difficulty"), and that string is what the post-game screen and replay
  // watermark (obj_difficulty_watermark), the schedule and the season tally
  // show later. It is built from op_difficulty, which Realism holds at 1-3,
  // so a Realism game read "All-American" (or "Sim H"). Rewrite it to
  // "Realism" / "Sim R" once the native script has written it. Readers only
  // look for the "Sim" prefix, so the rest of the string is free text.
  var REALISM_NAME = 'Realism';
  function nativeNames(inst, other) {
    var keys = ['ui_Easy', 'ui_Medium', 'ui_Hard', 'ui_Extreme'], names = {};
    for (var i = 0; i < keys.length; i++) {
      try { names[String(root.gml_Script_s_str(inst, other, keys[i]))] = true; } catch (_) {}
    }
    return names;
  }
  function stampRealism(inst, other) {
    if (!realismOn() || online()) return null;
    var m = master();
    if (!m || typeof root.gml_Script_s_get_human_fixture_by_week !== 'function') return null;
    var fix = root.gml_Script_s_get_human_fixture_by_week(m, m, m.gmlweek);
    if (fix === undefined || fix === null || fix < 0 || !root.ds_exists(fix, 1) ||
        !root.ds_map_exists(fix, 'difficulty')) return null;
    var was = String(root.ds_map_find_value(fix, 'difficulty'));
    var sim = String(root.gml_Script_s_str(m, m, 'ui_Sim'));
    var now = null;
    if (nativeNames(m, m)[was]) now = REALISM_NAME;
    else if (/^ [EMHX]$/.test(was.slice(sim.length)) && was.indexOf(sim) === 0) now = sim + ' R';
    if (now) root.ds_map_set(fix, 'difficulty', now);
    return now;
  }
  if (RBC27.matchEnd) {
    RBC27.matchEnd.listen('difficultyName', {
      after: function (ctx) { stampRealism(ctx.inst, ctx.other); }
    });
  }

  // ---- Saves ---------------------------------------------------------------
  function legacyRealism() {
    var s = root.RBC27Settings;
    try { return !!(s && s.get('realism')); } catch (_) { return false; }
  }
  // Saved through dynasty/save-fields.js (the one owner of extra save values).
  RBC27.saveFields.add('realism', {
    save: function (io) {
      io.real('rb_realism', realismOn() ? 1 : 0);
      io.real('rb_realism_base', setting());
      io.real('rb_impossible', master() && master().rbImpossible ? 1 : 0);
    },
    fresh: function () {
      var m = master();
      if (m) { m.rbImpossible = false; store(m, setting(), true); }
    }
  });
  RBC27.saveFields.filter('op_difficulty', function (value, io) {
    var m = master(), r = Number(io.real('rb_realism', -1)), base = Number(io.real('rb_realism_base', -1));
    var on = r === -1 ? legacyRealism() : r === 1;
    var n = Number(value);
    // The old REALISM picker slot saved op_difficulty 3 and no base.
    if (![1, 2, 3, 4].includes(base)) base = on ? 3 : ([1, 2, 3, 4].includes(n) ? n : 2);
    var hard = Number(io.real('rb_impossible', 0)) === 1;
    if (m) { m.rbImpossible = hard; store(m, hard ? 4 : base, on && !hard); }
    if (hard) return 4;
    return on ? Math.min(base, REALISM_NATIVE_MAX) : base;
  });

  // The old chain: balance replaced it with setting(), Realism wrapped that
  // with its rounded level. Same answer, one function.
  RBC27.hook('RBDefense.difficultyLevel', OWNER, function () {
    return function (cont) { return level(cont); };
  });

  // ---- What IMPOSSIBLE changes --------------------------------------------
  // Only against a CPU, and only the CPU side.
  function vsCpu(c) {
    return impossible() && !!c && !RBC27.bothHuman() && !(root.RBC27Online && root.RBC27Online.busy);
  }
  function cpuTeam(p, c) {
    return !!p.gmloffense === (Number(c.gmlpossession) !== Number(c.gmlhuman_team));
  }
  // The CPU quarterback: misses far less and gets the ball out sooner.
  RBC27.modifiers('pass.cpuAccuracy').add(OWNER, function (v) {
    return vsCpu(RBC27.controller()) ? 1 - (1 - Number(v)) * 0.2 : v;
  });
  RBC27.modifiers('cpu.passDelay').add(OWNER, function (delay, ctx) {
    return vsCpu(ctx && ctx.cont) ? delay * 0.65 : delay;
  });
  // CPU players are quicker off the mark and faster.
  RBC27.modifiers('ratings.matchSetup').add(OWNER, function (_, ctx) {
    var p = ctx.player, c = ctx.cont;
    if (!p || !vsCpu(c) || !cpuTeam(p, c)) return;
    p.gmlmy_accel *= 1.14;
    if (p.rbOffenseSpeedCap) p.rbOffenseSpeedCap *= 1.1;
  });
  // Their defenders hit and hold harder, read your runs at once and blitz more.
  RBC27.modifiers('tackle.strength').add(OWNER, function (v, ctx) {
    if (!vsCpu(ctx.cont) || !ctx.attacker) return v;
    return cpuTeam(ctx.attacker, ctx.cont) ? v * 1.3 : v * 0.8;
  });
  RBC27.modifiers('run.readDelay').add(OWNER, function (delay, ctx) {
    var c = ctx && ctx.cont;
    return vsCpu(c) && Number(c.gmlpossession) === Number(c.gmlhuman_team) ? Math.max(1, delay * 0.4) : delay;
  });
  RBC27.modifiers('defense.blitzChance').add(OWNER, function (chance, ctx) {
    return vsCpu(ctx && ctx.cont) ? Math.min(1, Number(chance) + 0.15) : chance;
  });

  root.RBC27Difficulty = {
    impossible: impossible,
    owner: OWNER,
    setting: setting,
    set: setDifficulty,
    realism: realism,
    realismOn: realismOn,
    toggleRealism: toggleRealism,
    level: level,
    table: table,
    rows: rows,
    heismanRules: heismanRules,
    defender: function (cont) { return online() ? 4 : table(cont); },
    // REALISM switch label for menus/settings.js.
    realismLabel: function () { return realismOn() ? 'ON' : 'OFF'; },
    brain: function (cont) {
      var r = root.RBC27Realism, b = r && typeof r.brainLevel === 'function' ? r.brainLevel(cont) : null;
      return b !== null && b !== undefined ? b : table(cont);
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
