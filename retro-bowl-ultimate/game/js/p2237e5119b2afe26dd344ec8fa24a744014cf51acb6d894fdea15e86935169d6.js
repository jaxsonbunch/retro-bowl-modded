/* RBC27 Realism: the rating gap, not the difficulty button, decides how
 * strong the CPU plays.
 *
 * Each snap compares the two units facing each other (CPU offense vs your
 * defense, or your offense vs their defense), in stars. That gap sets a
 * continuous effective level:
 *   gap -3 -> 1.3 (Easy)    gap -2 -> 2 (Medium)    gap 0 (even) -> 3.4
 *   (between Hard and Heisman)    gap +2 or better -> 4 (Heisman)
 * with straight lines between (those are All-American; the Difficulty
 * button shifts the whole line, see EVEN_SHIFT). In a dynasty the programs count too:
 * prestige, shifted by division tier, adds up to 1.5 stars either way, so a
 * loaded FCS team still has a hill to climb at Alabama. Once you're ranked
 * there's a target on your back (up to +1 star with a rivalry), so the top
 * stays hard without inflating every team the way Heisman does. The ceiling is Heisman, never beyond, so a
 * big underdog can still win.
 *
 * What reads it:
 *   - RBDefense.difficultyLevel() (difficulty.js) returns the nearest whole level, so every
 *     table keyed on difficulty (ball skills, blitz reads, run defense,
 *     defender boosts, trucking) follows the matchup.
 *   - gameplay-ratings.js reads RBC27Realism.level() directly for the smooth
 *     parts: the CPU speed/stat multiplier, and the CPU rating boost (real
 *     ratings, plus up to +1.5 only when the CPU is much better; never the
 *     flat 10 or +3 of Heisman). It also loosens the soft cap above 6, so
 *     a 9 separates from a 7.
 *
 * Turned on with the REALISM switch on Options page 1 (difficulty.js owns
 * it and saves it per save file). The Difficulty button is its baseline:
 * it moves where an even matchup plays (Freshman 1.8 .. Heisman 3.9) and
 * how sharp the CPU's reads get. Offline only; online is unchanged.
 * RBC27Realism.gap() / level() report the current snap, for the overlay.
 */
(function (root) {
  'use strict';
  // Debug-panel knobs (values: html5game/mod/tuning.js). The bases are what
  // ships; moving one only changes this device while debug is on.
  if (root && root.RBC27) {
    root.RBC27.knobs('Realism', [
      {key: 'realismEven', plain: true, label: 'Even matchup on All-American plays at (2 Varsity, 3 All-American, 4 Heisman); Freshman -1.6, Varsity -0.8, Heisman +0.5', min: 2, max: 4, step: 0.1, base: 3.4},
      {key: 'realismEase', plain: true, label: 'Easier per star you are better (levels)', min: 0.2, max: 1.5, step: 0.05, base: 0.7},
      {key: 'realismRamp', plain: true, label: 'Harder per star they are better (levels)', min: 0, max: 1, step: 0.05, base: 0.3},
      {key: 'realismPrestigePts', plain: true, label: 'Prestige points per star (dynasty; lower = prestige counts more)', min: 10, max: 60, step: 5, base: 30},
      {key: 'realismPrestigeCap', plain: true, label: 'Prestige gap cap (stars)', min: 0, max: 3, step: 0.25, base: 1.5},
      {key: 'realismTarget', label: 'Target on your back when ranked (x: top 5 0.75, top 10 0.5, top 25 0.25, rival +0.25 stars)', min: 0, max: 2, step: 0.25, base: 1},
      {key: 'realismBoostRate', plain: true, label: 'CPU rating boost per star they are better', min: 0, max: 1.5, step: 0.05, base: 0.75},
      {key: 'realismBoostCap', plain: true, label: 'CPU rating boost cap', min: 0, max: 3, step: 0.25, base: 1.5},
      {key: 'realismSmarts', label: 'CPU reads never below (1 Freshman .. 4 Heisman)', min: 1, max: 4, step: 1, base: 3},
      {key: 'realismSoftCap', plain: true, label: 'Rating soft cap above 6 (0 = none, 0.23 = other modes)', min: 0, max: 0.23, step: 0.01, base: 0.12},
      {key: 'realismRankedFloor', label: 'Ranked floor: a top-10 you never faces an FBS-or-higher team below the floor level', toggle: true, on: true, fixed: true},
      {key: 'realismFloorLevel', plain: true, label: 'Ranked floor level on All-American (top 10; the Difficulty button shifts it like an even game)', min: 1, max: 3.4, step: 0.1, base: 2.3, fixed: true},
      {key: 'realismTrapGames', label: 'Trap games: an unranked team sometimes gets fired up for a ranked you', toggle: true, on: true, fixed: true},
      {key: 'realismTrapChance', plain: true, label: 'Trap game chance per game (unranked vs ranked you)', min: 0, max: 0.5, step: 0.01, base: 0.17, fixed: true},
      {key: 'realismTrapStars', plain: true, label: 'Trap game lift (stars)', min: 0, max: 1.5, step: 0.25, base: 0.5, fixed: true},
      {key: 'realismHeavy', label: 'Heavyweights: CPU teams 1+ star better (all in) get up to x1.32 instead of x1.28', toggle: true, on: true, fixed: true},
      {key: 'realismPaceShare', plain: true, label: 'Fair pace: share of the hidden CPU speed/strength edge kept (1 = old x1.26 even on All-American, 0.5 = x1.13)', min: 0, max: 1, step: 0.05, base: 0.5, fixed: true},
      {key: 'realismHardRows', label: 'Fair top level: Realism never uses the Heisman-only run rules (built for flat-10 CPU players); level 4 plays on the Hard rows', toggle: true, on: true, fixed: true},
      {key: 'realismFairLegs', label: 'Fair legs: no hidden CPU multiplier on kick power, kick aim or QB throw range (ratings only)', toggle: true, on: true, fixed: true}
    ]);
  }
  if (!root || root.__rbc27Realism) return;
  root.__rbc27Realism = true;
  var defense = root.RBDefense;
  if (!defense) return;

  // The REALISM switch (difficulty.js owns it, menus/settings.js draws it).
  function on() {
    var d = root.RBC27Difficulty;
    return !!(d && d.realismOn());
  }
  // The Difficulty button is Realism's baseline: it shifts where an even
  // matchup plays (knob realismEven is the All-American value). Freshman
  // 1.8, Varsity 2.6, All-American 3.4, Heisman 3.9 at the shipped 3.4.
  var EVEN_SHIFT = {1: -1.6, 2: -0.8, 3: 0, 4: 0.5};
  function button() {
    var d = root.RBC27Difficulty, n = d ? Number(d.setting()) : 3;
    return EVEN_SHIFT[n] !== undefined ? n : 3;
  }
  function controller() {
    try { return root.GetWithArray(root.YYASSET_REF(0x69))[0] || null; } catch (_) { return null; }
  }
  function online() { return root.RBC27.online(); }
  var BASE = {realismEven: 3.4, realismEase: 0.7, realismRamp: 0.3, realismPrestigePts: 30,
    realismPrestigeCap: 1.5, realismTarget: 1, realismBoostRate: 0.75, realismBoostCap: 1.5,
    realismSmarts: 3, realismSoftCap: 0.12,
    realismRankedFloor: 1, realismFloorLevel: 2.3, realismTrapGames: 1, realismTrapChance: 0.17, realismTrapStars: 0.5, realismHeavy: 1, realismHardRows: 1, realismFairLegs: 1, realismPaceShare: 0.5};
  function knob(key) {
    var k = root.RBC27Knobs, v = k ? Number(k.knob(key)) : NaN;
    return Number.isFinite(v) ? v : BASE[key];
  }
  function active(cont) {
    if (!on() || online()) return false;
    cont = cont && cont.gmlteam_offense ? cont : controller();
    return !!(cont && cont.gmlteam_offense && cont.gmlteam_defense);
  }
  // Stars of the CPU unit minus your unit, for the current possession.
  function gap(cont) {
    cont = cont && cont.gmlteam_offense ? cont : controller();
    if (!cont) return 0;
    var pos = Number(cont.gmlpossession), human = Number(cont.gmlhuman_team);
    if ((pos !== 0 && pos !== 1) || (human !== 0 && human !== 1)) return 0;
    var off = Number(cont.gmlteam_offense[pos]), def = Number(cont.gmlteam_defense[1 - pos]);
    if (!Number.isFinite(off) || !Number.isFinite(def)) return 0;
    // Ratings are 0-10 (half stars). CPU has the ball: their offense vs your
    // defense. You have the ball: their defense vs your offense.
    var diff = pos === human ? def - off : off - def;
    return diff / 2;
  }
  // Program pull, dynasty only: prestige (20-100) is ranked within each
  // division, so North Dakota State's 92 is an FCS 92. Shift it by tier
  // before comparing, then 30 points = 1 star, capped at 1.5 stars
  // (knobs realismPrestigePts, realismPrestigeCap).
  var TIER = {5: 0, 4: -4, 3: -10, 2: -15, 1: -30, 0: -35};
  function master() {
    try { return root.GetWithArray(root.YYASSET_REF(0x62))[0] || null; } catch (_) { return null; }
  }
  function program(m, t) {
    var p = Number(root.ds_map_find_value(t, 'rb_nil_prestige'));
    if (!Number.isFinite(p)) p = 50;
    var level = 2;
    try {
      var name = String(root.ds_map_find_value(t, 'name') || '').toLowerCase();
      level = /\b(army|navy|air force)\b/.test(name) ? 2 : root.rb_nil_conference(m, t).level;
    } catch (_) {}
    return p + (TIER[level] !== undefined ? TIER[level] : -15);
  }
  function prestigeGap(cont) {
    cont = cont && cont.gmlteam ? cont : controller();
    var m = master(), g = root.global;
    if (!cont || !cont.gmlteam || !m || !m.gmlco_mode || (g && (g.gmlexhibition || g.rbCollegeExhibition))) return 0;
    var human = Number(cont.gmlhuman_team);
    if (human !== 0 && human !== 1) return 0;
    try {
      var mine = cont.gmlteam[human], cpu = cont.gmlteam[1 - human];
      if (!root.ds_exists(mine, 1) || !root.ds_exists(cpu, 1)) return 0;
      var cap = knob('realismPrestigeCap'), d = (program(m, cpu) - program(m, mine)) / Math.max(1, knob('realismPrestigePts'));
      return Math.max(-cap, Math.min(cap, d));
    } catch (_) { return 0; }
  }
  // Target on your back, dynasty only: once you're ranked, opponents get up
  // for you (top 5 +0.75 star, top 10 +0.5, top 25 +0.25), plus 0.25 in a
  // rivalry game. Capped at 1 star, then scaled by knob realismTarget.
  function uidOf(t) { return Number(root.ds_map_find_value(t, 'uid')); }
  function targetGap(cont) {
    cont = cont && cont.gmlteam ? cont : controller();
    var m = master(), g = root.global;
    if (!cont || !cont.gmlteam || !m || !m.gmlco_mode || (g && (g.gmlexhibition || g.rbCollegeExhibition))) return 0;
    var human = Number(cont.gmlhuman_team);
    if (human !== 0 && human !== 1) return 0;
    try {
      var mine = cont.gmlteam[human], cpu = cont.gmlteam[1 - human];
      if (!root.ds_exists(mine, 1) || !root.ds_exists(cpu, 1)) return 0;
      var rank = Math.floor(Number(root.ds_map_find_value(mine, 'ranking_pos')) || 0), t = 0;
      if (rank >= 1 && rank <= 5) t = 0.75;
      else if (rank >= 6 && rank <= 10) t = 0.5;
      else if (rank >= 11 && rank <= 25) t = 0.25;
      if (Number(root.ds_map_find_value(cpu, 'rival')) === uidOf(mine) ||
          Number(root.ds_map_find_value(mine, 'rival')) === uidOf(cpu)) t += 0.25;
      return Math.min(1, t) * knob('realismTarget');
    } catch (_) { return 0; }
  }
  // Dynasty game context: your team, the CPU team and your ranking, or null
  // outside a dynasty game (exhibitions included).
  function dynastyGame(cont) {
    cont = cont && cont.gmlteam ? cont : controller();
    var m = master(), g = root.global;
    if (!cont || !cont.gmlteam || !m || !m.gmlco_mode || (g && (g.gmlexhibition || g.rbCollegeExhibition))) return null;
    var human = Number(cont.gmlhuman_team);
    if (human !== 0 && human !== 1) return null;
    try {
      var mine = cont.gmlteam[human], cpu = cont.gmlteam[1 - human];
      if (!root.ds_exists(mine, 1) || !root.ds_exists(cpu, 1)) return null;
      var rank = function (t) { var r = Math.floor(Number(root.ds_map_find_value(t, 'ranking_pos')) || 0); return r >= 1 && r <= 25 ? r : 0; };
      return {m: m, cont: cont, mine: mine, cpu: cpu, myRank: rank(mine), cpuRank: rank(cpu)};
    } catch (_) { return null; }
  }
  // Trap games (knob realismTrapGames): now and then an unranked team gets
  // up for a ranked you, the upset scare of a real season. Picked once per
  // game from the year, week and both schools, so it holds for the whole game
  // and through a reload. Rivalries already count in targetGap.
  function hash01(a, b, c, d) {
    var x = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719 + d * 3.117 + 0.5) * 43758.5453;
    return x - Math.floor(x);
  }
  function trapGame(cont) {
    if (!knob('realismTrapGames')) return false;
    var d = dynastyGame(cont);
    if (!d || !d.myRank || d.cpuRank) return false;
    var year = Number(d.m.gmlyear) || 1, week = Number(d.m.gmlweek) || 0;
    return hash01(year, week + 31, uidOf(d.cpu) || 0, uidOf(d.mine) || 0) < knob('realismTrapChance');
  }
  function trapGap(cont) { return trapGame(cont) ? knob('realismTrapStars') : 0; }
  function totalGap(cont) { return gap(cont) + prestigeGap(cont) + targetGap(cont) + trapGap(cont); }
  // Ranked floor (knob realismRankedFloor): a top-10 you never sees a team
  // from your division or higher play below the floor level, so weak weeks
  // still take a full game. Lower-division cupcakes (FCS for an FBS team)
  // skip it. The knob is the All-American value; the Difficulty button
  // shifts it like the rest of the line (EVEN_SHIFT), so the floor always
  // sits the same distance below an even game: Freshman 0.7 (no floor),
  // Varsity 1.5, All-American 2.3, Heisman 2.8. Unshifted, a top-10
  // Freshman team's cupcakes played harder (2.3) than an even game (1.8).
  function division(cont, t) {
    try { var v = Number(root.gml_Script_s_get_subdivision(cont, cont, t)); return v >= 1 && v <= 3 ? v : 0; } catch (_) { return 0; }
  }
  function floorFor(cont) {
    if (!knob('realismRankedFloor')) return 0;
    var d = dynastyGame(cont);
    if (!d || !d.myRank || d.myRank > 10) return 0;
    var mine = division(d.cont, d.mine), cpu = division(d.cont, d.cpu);
    if (mine && cpu && cpu > mine) return 0;
    return Math.max(0, knob('realismFloorLevel') + EVEN_SHIFT[button()]);
  }
  // Even matchups play between Hard and Heisman; 2 stars worse is Medium,
  // 2 stars better is Heisman (the ceiling). Only 3+ stars worse reaches Easy.
  // (knobs realismEven, realismEase, realismRamp)
  function levelFor(g) {
    var even = knob('realismEven') + EVEN_SHIFT[button()];
    var e = g <= 0 ? even + knob('realismEase') * g : even + knob('realismRamp') * g;
    return Math.max(1, Math.min(4, e));
  }
  function level(cont) {
    return active(cont) ? Math.max(levelFor(totalGap(cont)), Math.min(4, floorFor(cont))) : null;
  }
  // CPU speed/stat multiplier by level. (A "ratings first" table tested
  // behind a debug switch was removed Dec 15 without shipping.)
  var USUAL_BUFF = [0.75, 1, 1.25, 1.28];
  function paceShare() {
    var v = knob('realismPaceShare');
    return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
  }
  // Linear interpolation over a table indexed by level 1-4.
  function lerp(table, e) {
    var i = Math.max(1, Math.min(4, e)), lo = Math.floor(i), hi = Math.min(4, lo + 1), t = i - lo;
    return table[lo - 1] + (table[hi - 1] - table[lo - 1]) * t;
  }

  // RBDefense.difficultyLevel (Realism rounded, else the Difficulty button)
  // is owned by html5game/mod/gameplay/difficulty.js.

  var lastLog = '';
  root.RBC27Realism = {
    active: active,
    gap: function (cont) { return totalGap(cont); },
    unitGap: function (cont) { return gap(cont); },
    prestigeGap: prestigeGap,
    targetGap: targetGap,
    trapGame: trapGame,
    floor: floorFor,
    // The CPU's reads (your call habits, blitz recognition) never drop below
    // Hard (knob realismSmarts), and run one step sharper when you're the
    // stronger side: weak teams are slower, not dumber. Both follow the
    // Difficulty button: on Freshman the floor is 1 and the sharp step 2.
    brainLevel: function (cont) {
      var e = level(cont);
      if (e === null) return null;
      var b = button(), floor = Math.min(knob('realismSmarts'), b), top = Math.min(4, b + 1);
      return totalGap(cont) < 0 ? top : Math.min(top, Math.max(floor, Math.round(e)));
    },
    level: level,
    lerp: lerp,
    // CPU rating boost: none unless the CPU is the stronger side, up to +1.5
    // at 2 stars better (knobs realismBoostRate, realismBoostCap). Ratings
    // first drops it: the CPU's real ratings already carry its edge.
    boost: function (cont) {
      if (level(cont) === null) return 0;
      return Math.min(knob('realismBoostCap'), Math.max(0, totalGap(cont)) * knob('realismBoostRate'));
    },
    // How much ratings above 6 are tapered under Realism (gameplay-ratings.js
    // gameplayRating; the other modes use 0.23).
    softCap: function () { return knob('realismSoftCap'); },
    // The CPU speed/stat multiplier by level 1-4 (gameplay-ratings.js
    // teamBuff reads it at the matchup's level). The usual table lets an even
    // game's CPU run x1.26, more than the whole 3-star to 5-star gap, so
    // fair pace below keeps only part of it.
    // Fair pace (knob realismPaceShare, 0.5 ships): only this share of the
    // CPU's hidden edge over x1 is kept. Your players never get the
    // multiplier, so at the usual x1.26 an even All-American CPU ran and hit
    // 26% harder than its ratings; at half it is x1.13. With the CPU WR
    // (x0.9) and CPU DB (x0.92 at level 3) factors in gameplay-ratings.js, an
    // even CPU receiver is then about as fast as your equal DB, and their DB
    // about as fast as your equal receiver. 1 = the old table.
    buffTable: function () {
      var share = paceShare();
      return USUAL_BUFF.map(function (b) { return 1 + (b - 1) * share; });
    },
    paceShare: paceShare,
    // Heavyweights (knob realismHeavy): the usual table is flat above level 3
    // (x1.25 to x1.28), so a ranked conference foe and a playoff giant play
    // at the same pace. A CPU side 1+ star better in all (units, program,
    // target, trap) adds up to +0.04 more, reached at 2 stars: x1.32.
    heavyweight: function (cont) {
      if (level(cont) === null || !knob('realismHeavy')) return 0;
      return Math.max(0, Math.min(0.04, (totalGap(cont) - 1) * 0.04)) * paceShare();
    },
    log: function (cont) {
      var e = level(cont);
      if (e === null) return;
      var s = 'units ' + gap(cont).toFixed(1) + ' + program ' + prestigeGap(cont).toFixed(1) + ' + target ' + targetGap(cont).toFixed(1) + (trapGame(cont) ? ' + TRAP ' + trapGap(cont).toFixed(1) : '') + ' stars -> level ' + e.toFixed(2) + (floorFor(cont) ? ' (floor ' + floorFor(cont).toFixed(1) + ')' : '');
      if (s !== lastLog) { lastLog = s; console.info('[Realism] ' + s); }
    }
  };
})(typeof window !== 'undefined' ? window : this);
