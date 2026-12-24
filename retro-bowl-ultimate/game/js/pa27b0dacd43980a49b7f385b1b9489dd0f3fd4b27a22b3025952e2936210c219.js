/* RBC27 dynasty balance: prestige, recruiting and player development.
 * Tested in a 10-season CPU league sim before landing here. All of these are
 * permanent (their debug off-switches were retired, Dec 2026); only the
 * numbers simK and divisionScale stay adjustable in the debug panel.
 *
 *   prestigeSeedFix       Opening prestige was matched by name PREFIX, so 36
 *                         schools inherited a bigger school's number
 *                         (Michigan Tech = Michigan 96, Oklahoma Baptist = 94,
 *                         Miami (OH) = Miami 89). Exact names only now, and
 *                         saves that already have the wrong seed are corrected
 *                         once, keeping any prestige earned since.
 *   prospectBoard         CPU classes: prospects pick schools (prestige,
 *                         last season, an open starting spot, plus a good
 *                         dose of luck), best prospects first, instead of each school
 *                         buying 4-8 random players. Your class size follows
 *                         your needs (open starting spots + 2, 8 to 10), and
 *                         the pool shrinks toward what schools above or below
 *                         you would take instead of at random.
 *   devTraits             CPU offseason growth by a hidden development trait
 *                         (normal / impact / star / elite) instead of a flat
 *                         70% chance of one point, so the league keeps its
 *                         Year 1 talent and some low-rated players break out.
 *   movingPrestige        Prestige moves toward a blend of program history and
 *                         the last three seasons (titles count), a quarter of
 *                         the way each year, instead of a flat +/-3.
 *   userGrowth (test)     Your players get the same dev-trait offseason growth
 *                         as CPU players (they only grew through match XP, so
 *                         a 5-star signing peaked around 4 stars). Also on
 *                         whenever the recruiting revamp is on.
 *   admissionsFix         Your admissions: each signing removes 2 other
 *                         prospects (was 25% of the pool) and prices are 40%
 *                         lower, so a full class is reachable.
 *   quickSimCurve         Your Quick Sim uses the same curve as CPU games
 *                         (home field and division edges included); your
 *                         3% edge stays.
 *   simModel              CPU vs CPU winners from a logistic on the rating
 *                         gap instead of the native cube-ratio draw, so top
 *                         teams lose ~1-2 games a year instead of ~4.
 *   divisionGap           Cross-division games in both curves above: team
 *                         ratings are relative to their own division (an
 *                         average FCS team rates like an average G5 team),
 *                         so the lower side's rating is shrunk to FBS scale
 *                         first. FBS then beats FCS ~95% of the time, as in
 *                         real life (FCS went 4-122 in 2025).
 *   FBS newcomers         North Dakota State moved up to the Mountain West but
 *                         kept FCS numbers: a 92 prestige seed (Oregon's) and a
 *                         tier-1 opening roster from its FCS ratings, the best
 *                         in FBS. It now seeds at 80 (old saves drop 12 once)
 *                         and roster-overhaul.js opens unauthored Group of 5
 *                         rosters no higher than tier 3.
 * Load after recruiting-hours.js, before debug-overlay.js.
 */
(function (root) {
  'use strict';
  // Debug-panel knobs this file reads (values: html5game/mod/tuning.js).
  if (root && root.RBC27) {
    root.RBC27.knobs('Dynasty: sims, prestige, coaches', [
      {key: 'simK', label: 'CPU game steepness (higher = favorites win more)', min: 0.2, max: 0.7, step: 0.05, base: 0.4, fixed: true},
      {key: 'divisionScale', label: 'Lower-division rating weight vs higher (lower = bigger gap)', min: 0.25, max: 0.7, step: 0.05, base: 0.45, fixed: true},
      {key: 'realismSims', label: 'Realism saves: talent counts more in sims (x1.25 steeper), home edge sized by the crowd', toggle: true, on: true, fixed: true}
    ]);
    root.RBC27.knobs('Dynasty: roster + recruiting', [
      {key: 'userGrowth', label: 'Your players get the same offseason growth as CPU players', toggle: true, on: true, fixed: true},
      {key: 'openingTalent', label: 'Year 1 FBS rosters rated by program tier (new dynasties)', toggle: true, on: true, fixed: true}
    ]);
    root.RBC27.feature({id: 'userGrowth', area: 'dynasty', name: 'Your players grow in the offseason like CPU players',
      default: true, online: 'off'});
    root.RBC27.feature({id: 'openingTalent', area: 'dynasty', name: 'Year 1 FBS rosters rated by program tier',
      default: true, online: 'off'});
  }
  if (!root || root.__rbc27DynastyBalance) return;
  root.__rbc27DynastyBalance = true;

  var SLOTS = ['QB','RB','WR','WR','WR','TE','OL','OL','OL','OL','OL',
    'DL','DL','DL','DL','OLB','OLB','MLB','DB','DB','S','S','K','P'];
  var ROLE = {1:'QB',2:'RB',3:'TE',4:'WR',5:'OL',6:'DL',7:'OLB',8:'DB',9:'S',10:'K',11:'K'};

  function tuning() { var d = root.RBC27Debug; return d && d.tuning || {}; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, Number(v) || 0)); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function exists(p) { return !!(p && p !== -4 && root.ds_exists(p, 1)); }
  function get(t, k) { return root.ds_map_find_value(t, k); }
  function set(t, k, v) { root.ds_map_set(t, k, v); }
  function masterOf(inst, other) {
    try { return root.yyInst(inst, other, root.YYASSET_REF(0x00000062)); } catch (_) {}
    try { return root.GetWithArray(root.YYASSET_REF(0x00000062))[0]; } catch (_) { return null; }
  }
  function isUser(m, t) { return Number(get(t, 'uid')) === Number(m.gmlmyteam_id); }
  function division(m, t) {
    try { return Number(root.gml_Script_s_get_subdivision(m, m, t)) || 0; } catch (_) { return 0; }
  }
  // Optional hooks from dynasty-coaches.js (0 / 1 when it is off or absent).
  function coach(fn, t, dflt) {
    var c = root.RBC27Coaches;
    try { return c && typeof c[fn] === 'function' ? Number(c[fn](t)) : dflt; } catch (_) { return dflt; }
  }
  function prestige(t) { var p = Number(get(t, 'rb_nil_prestige')); return Number.isFinite(p) ? p : 50; }
  function eachTeam(m, fn) {
    if (!m || !m.gmlteamlist) return;
    for (var i = 0; i < root.ds_list_size(m.gmlteamlist); i++) {
      var t = root.ds_list_find_value(m.gmlteamlist, i);
      if (exists(t)) fn(t);
    }
  }
  function gapsOf(roles) {
    var need = {}, have = {}, out = [];
    SLOTS.forEach(function (r) { need[r] = (need[r] || 0) + 1; });
    roles.forEach(function (r) { have[r] = (have[r] || 0) + 1; });
    Object.keys(need).forEach(function (r) { for (var i = have[r] || 0; i < need[r]; i++) out.push(r); });
    return out;
  }
  // Replace a compiled script on window and in the script table.
  function install(name, func) {
    var previous = root[name];
    root[name] = func;
    var g = root.JSON_game;
    if (!g || !Array.isArray(g.Scripts)) return;
    for (var i = 0; i < g.Scripts.length; i++) if (g.Scripts[i] === previous) g.Scripts[i] = func;
  }

  // ---- 1. Prestige seed fix ---------------------------------------------
  var ALIAS = {'michigan st': 'michigan state', 'miami fl': 'miami', 'texas a and m': 'texas a m'};
  function seedFor(name) {
    var seeds = root.rb_nil_prestige_seeds || [];
    var key = ALIAS[name] || name;
    for (var i = 0; i < seeds.length; i++) if (seeds[i][0] === key) return seeds[i];
    return null;
  }
  function prefixSeed(name) {
    var seeds = root.rb_nil_prestige_seeds || [];
    for (var i = 0; i < seeds.length; i++)
      if (name === seeds[i][0] || name.indexOf(seeds[i][0] + ' ') === 0) return seeds[i];
    return null;
  }
  // FBS newcomers: North Dakota State's seed (92) is an FCS number, the same
  // as Oregon's. In FBS it starts where James Madison (83) and Memphis (84)
  // do: a strong Group of 5 brand, not a blue blood. Applies while the school
  // plays in an FBS conference (level 2+).
  var NEWCOMER_SEEDS = {'north dakota state': 80};
  function newcomerSeed(m, t, name) {
    if (!Object.prototype.hasOwnProperty.call(NEWCOMER_SEEDS, name)) return null;
    var level = 0;
    try { level = Number(root.rb_nil_conference(m, t).level) || 0; } catch (_) {}
    return level >= 2 ? NEWCOMER_SEEDS[name] : null;
  }
  function basePrestige(m, t) {
    var conf = root.rb_nil_conference(m, t);
    var base = conf.level === 5 ? 78 : conf.level === 4 ? 72 : conf.level === 3 ? 67 :
      conf.level === 2 ? 59 : conf.level === 1 ? 60 : 55;
    var off = Number(get(t, 'offense')), def = Number(get(t, 'defense'));
    if (Number.isFinite(off) && Number.isFinite(def)) base += ((off + def) / 2 - 5) * 2;
    var seed = seedFor(root.rb_nil_norm(get(t, 'name')));
    if (seed) base = seed[1];
    var moved = newcomerSeed(m, t, root.rb_nil_norm(get(t, 'name')));
    if (moved !== null) base = moved;
    return clamp(Math.round(base), 20, 100);
  }
  var nativeInitPrestige = root.rb_nil_initialize_prestige;
  if (typeof nativeInitPrestige === 'function') {
    root.rb_nil_initialize_prestige = function (m) {
      if (m && m.gmlteamlist) {
        var freshSeed = {}; // seeded just now, already on the FBS number
        eachTeam(m, function (t) {
          if (root.ds_map_exists(t, 'rb_prestige_seed_v2')) return;
          var name = root.rb_nil_norm(get(t, 'name'));
          if (!root.ds_map_exists(t, 'rb_nil_prestige')) {
            set(t, 'rb_nil_prestige', basePrestige(m, t));
            freshSeed[get(t, 'uid')] = 1;
          } else {
            // Existing save: undo only a wrong prefix seed, keep the change since.
            var wrong = prefixSeed(name), right = seedFor(name);
            if (wrong && (!right || right[0] !== wrong[0])) {
              var earned = prestige(t) - wrong[1];
              set(t, 'rb_nil_prestige', clamp(Math.round(basePrestige(m, t) + earned), 20, 100));
            }
          }
          set(t, 'rb_prestige_seed_v2', 1);
        });
        // Saves started before this fix: take the same amount off the
        // old FCS seed once, keeping whatever was earned or lost since.
        eachTeam(m, function (t) {
          if (root.ds_map_exists(t, 'rb_newcomer_seed_v1')) return;
          var name = root.rb_nil_norm(get(t, 'name')), moved = newcomerSeed(m, t, name);
          if (moved === null) return;
          var old = seedFor(name), drop = old ? old[1] - moved : 0;
          if (drop > 0 && !freshSeed[get(t, 'uid')]) {
            set(t, 'rb_nil_prestige', clamp(prestige(t) - drop, 20, 100));
            var hist = Number(get(t, 'rb_prestige_history'));
            if (Number.isFinite(hist)) set(t, 'rb_prestige_history', clamp(hist - drop, 20, 100));
          }
          set(t, 'rb_newcomer_seed_v1', 1);
        });
      }
      return nativeInitPrestige.apply(this, arguments);
    };
  }

  // ---- 2. Development traits (CPU offseason growth) ---------------------
  var TRAITS = [['normal', .58, 1], ['impact', .27, 1.6], ['star', .12, 2.3], ['elite', .03, 3.2]];
  var GROWTH_BASE = 1.5, GROWTH_SPREAD = .25;
  function traitOf(p) {
    if (!p.rb_dev) {
      var u = Math.random(), acc = 0;
      for (var i = 0; i < TRAITS.length; i++) { acc += TRAITS[i][1]; if (u < acc) { p.rb_dev = TRAITS[i][0]; break; } }
      p.rb_dev = p.rb_dev || 'normal';
      var bump = p.rb_dev === 'elite' ? 2 : p.rb_dev === 'star' ? 1 : 0;
      if (bump) ['Speed','Strength','Skill','Stamina'].forEach(function (s) {
        var k = 'rbMax' + s; p[k] = Math.min(10, (Number(p[k]) || 10) + bump);
      });
    }
    for (var j = 0; j < TRAITS.length; j++) if (TRAITS[j][0] === p.rb_dev) return TRAITS[j][2];
    return 1;
  }
  function grow(p, points) {
    var fields = ['rbSpeed','rbStrength','rbSkill','rbStamina'];
    if (!fields.every(function (k) { return p[k] != null; })) return;
    for (var g = 0; g < points; g++) {
      var open = fields.filter(function (k) {
        var cap = Number(p['rbMax' + k.slice(2)]);
        return (Number(p[k]) || 1) < Math.min(10, Number.isFinite(cap) && cap > 0 ? cap : 10);
      });
      if (!open.length) break;
      var k = open[Math.floor(Math.random() * open.length)];
      p[k] = (Number(p[k]) || 1) + 1;
    }
    if (typeof root.rb_dynasty_current_stars === 'function') p.stars = root.rb_dynasty_current_stars(p);
  }
  var previousAdvance = root.rb_dynasty_advance_roster;
  if (typeof previousAdvance === 'function') {
    root.rb_dynasty_advance_roster = function (m, t, year, roster) {
      if(m && m.rbHS)return previousAdvance.apply(this,arguments);
      var out = [];
      var devMult = coach('devMult', t, 1);
      (roster || []).forEach(function (p) {
        if (!p) return;
        if (!root.RBC27CollegeEligibility.advanceAge(p)) return;
        p.stats = {}; root.rb_dynasty_player_stats(p); p.injuredWeeks = 0;
        grow(p, Math.round(GROWTH_BASE * devMult * traitOf(p) * rnd(1 - GROWTH_SPREAD, 1 + GROWTH_SPREAD)));
        out.push(p);
      });
      if (typeof root.rb_dynasty_reserve_depth === 'function') root.rb_dynasty_reserve_depth(out);
      root.rb_dynasty_save_roster(t, out, year);
      return out;
    };
  }

  // ---- 2b. Your players grow in the offseason too (userGrowth, test) ------
  // CPU players grow ~1.4 bar points a season week by week plus the dev-trait
  // jump above each offseason (~2 points). Yours only grew through match XP:
  // ~1-2 skill points a season, and fewer each year since every level costs
  // 100 XP more, so a 5-star signing (bars 5-8) left as a ~4-star. With the
  // toggle on, your players get the same hidden-trait offseason jump (coach
  // development bonus included); match XP and skill points stay on top.
  var USER_BARS = ['speed', 'strength', 'skill', 'stamina'];
  function userTrait(p) {
    var dev = String(get(p, 'rb_dev') || '');
    if (!TRAITS.some(function (t) { return t[0] === dev; })) {
      var u = Math.random(), acc = 0;
      dev = 'normal';
      for (var i = 0; i < TRAITS.length; i++) { acc += TRAITS[i][1]; if (u < acc) { dev = TRAITS[i][0]; break; } }
      set(p, 'rb_dev', dev);
      var bump = dev === 'elite' ? 2 : dev === 'star' ? 1 : 0;
      if (bump) USER_BARS.forEach(function (k) {
        set(p, 'max_' + k, Math.min(10, (Number(get(p, 'max_' + k)) || 10) + bump));
      });
    }
    for (var j = 0; j < TRAITS.length; j++) if (TRAITS[j][0] === dev) return TRAITS[j][2];
    return 1;
  }
  function growUser(p, points) {
    for (var g = 0; g < points; g++) {
      var open = USER_BARS.filter(function (k) {
        var cap = Number(get(p, 'max_' + k));
        return (Number(get(p, k)) || 1) < Math.min(10, Number.isFinite(cap) && cap > 0 ? cap : 10);
      });
      if (!open.length) return g;
      var k = open[Math.floor(Math.random() * open.length)];
      set(p, k, (Number(get(p, k)) || 1) + 1);
    }
    return points;
  }
  function userOffseasonGrowth(m) {
    if (!m || !m.gmlco_mode || !m.gmlroster || !root.ds_exists(m.gmlroster, 2)) return;
    var me = root.gml_Script_s_get_team_by_id(m, m, m.gmlmyteam_id);
    if (!exists(me)) return;
    var year = Number(m.gmlyear) || 1;
    if (Number(get(me, 'rb_user_growth_year')) === year) return;
    set(me, 'rb_user_growth_year', year);
    var devMult = coach('devMult', me, 1);
    for (var i = 0; i < root.ds_list_size(m.gmlroster); i++) {
      var p = root.ds_list_find_value(m.gmlroster, i);
      if (!exists(p)) continue;
      // Career mode: your own QB grows through the career's own rules.
      if (m.gmlqb_mode && Number(get(p, 'position')) === 1) continue;
      // Players just signed this offseason.
      if ((Number(get(p, 'age')) || 0) <= 18) continue;
      growUser(p, Math.round(GROWTH_BASE * devMult * userTrait(p) * rnd(1 - GROWTH_SPREAD, 1 + GROWTH_SPREAD)));
    }
  }
  if (root.RBC27) root.RBC27.hook('s_update_contracts', 'dynasty/dynasty-balance', function (previous) {
    return function (inst) {
      var result = previous.apply(this, arguments);
      if (root.RBC27.master()?.rbHS) root.RBC27.modifiers('roster.afterContracts').apply(null,root.RBC27.master());
      // The recruiting revamp brings it along: the stars you land should develop.
      if (root.RBC27.on('userGrowth') || root.RBC27.on('recruiting')) {
        try { userOffseasonGrowth(inst && inst.gmlco_mode ? inst : masterOf(inst, inst)); }
        catch (e) { console.warn('[RBC27 balance] user growth failed', e); }
      }
      return result;
    };
  });

  // ---- 3. Prospect board: CPU classes -------------------------------------
  var STAR_SHARE = [0, .30, .36, .24, .08, .02];
  // Prospect choice weights (prestige, last season, open starting spot, luck).
  var BOARD = {prestige: .6, success: .35, need: .12, luck: .35};
  function price(star) {
    return typeof root.rb_nil_price === 'function' ? root.rb_nil_price(star) : 50 * star;
  }
  function boardClasses(m) {
    var year = Number(m.gmlyear) || 1;
    if (year === 1) return;
    var byDiv = {};
    eachTeam(m, function (t) {
      if (isUser(m, t) || Number(get(t, 'rb_dynasty_last_class')) === year) return;
      var d = division(m, t);
      if (d < 1) return; // pro placeholder schools
      var ros = root.rb_dynasty_from_team(t) || root.rb_dynasty_generate_roster(m, t, year);
      if (!Array.isArray(ros)) return;
      var saved = Number(get(t, 'rb_dynasty_roster_year')) || year;
      for (var s = saved + 1; s <= year; s++) ros = root.rb_dynasty_advance_roster(m, t, s, ros);
      ros = ros.slice(0, 30);
      var gaps = gapsOf(ros.map(function (p) { return p && p.pos; }));
      var x = {t: t, ros: ros, gaps: gaps,
        need: Math.min(clamp(gaps.length + 2, 4, 10), 30 - ros.length),
        pull: coach('pull', t, 0) + BOARD.prestige * clamp((prestige(t) - 20) / 80, 0, 1) +
          BOARD.success * (root.ds_map_exists(t, 'rb_recruit_prev_success') ? clamp(get(t, 'rb_recruit_prev_success'), 0, 1) : .35)};
      (byDiv[d] = byDiv[d] || []).push(x);
    });
    // With the recruiting revamp on, every division's CPU classes use its
    // star mix (recruit-core.js owns it), so talent holds at Year 1 levels
    // league-wide, not only in your division.
    var core = root.RBC27RecruitCore;
    var share = root.RBC27 && root.RBC27.on('recruiting') && core && core.DEFAULTS.starShare || STAR_SHARE;
    Object.keys(byDiv).forEach(function (d) {
      var list = byDiv[d];
      var spots = list.reduce(function (a, x) { return a + Math.max(0, x.need); }, 0);
      var board = [];
      for (var i = 0; i < Math.round(spots * 1.25); i++) {
        var u = Math.random(), acc = 0, star = 1;
        for (var s = 1; s <= 5; s++) { acc += share[s]; if (u < acc) { star = s; break; } }
        board.push({star: star, pos: SLOTS[Math.floor(Math.random() * SLOTS.length)]});
      }
      board.sort(function (a, b) { return b.star - a.star; });
      board.forEach(function (b) {
        var best = null, score = -1;
        for (var j = 0; j < list.length; j++) {
          var x = list[j];
          if (x.need <= 0) continue;
          var sc = x.pull + (x.gaps.indexOf(b.pos) >= 0 ? BOARD.need : 0) + Math.random() * BOARD.luck;
          if (sc > score) { score = sc; best = x; }
        }
        if (!best) return;
        best.need--;
        var gi = best.gaps.indexOf(b.pos); if (gi >= 0) best.gaps.splice(gi, 1);
        var cost = price(b.star);
        var p = root.rb_dynasty_make_player(best.t, b.pos, b.star, cost, year);
        if (!p) return;
        p.age = 18; p.nil = cost;
        root.rb_dynasty_seed_past(p, year);
        best.ros.push(p);
      });
      list.forEach(function (x) {
        if (typeof root.rb_dynasty_reserve_depth === 'function') root.rb_dynasty_reserve_depth(x.ros);
        x.ros.sort(function (a, b) { return SLOTS.indexOf(a.pos) - SLOTS.indexOf(b.pos) || b.stars - a.stars; });
        root.rb_dynasty_save_roster(x.t, x.ros, year);
        set(x.t, 'rb_dynasty_last_class', year);
      });
    });
  }
  var previousClass = root.rb_dynasty_ai_recruit_class;
  if (typeof previousClass === 'function') {
    root.rb_dynasty_ai_recruit_class = function (m) {
      if(m && m.rbHS)return;
      if (m && m.gmlco_mode && m.gmlteamlist) {
        try { boardClasses(m); } catch (e) { console.warn('[RBC27 balance] board failed, using old classes', e); }
      }
      // Any school the board skipped gets the old class.
      return previousClass.apply(this, arguments);
    };
  }

  // ---- 3b. Prospect board: your admissions --------------------------------
  function userRoles(m) {
    var out = [];
    for (var i = 0; i < root.ds_list_size(m.gmlroster); i++) {
      var p = root.ds_list_find_value(m.gmlroster, i);
      if (!exists(p)) continue;
      var r = String(get(p, 'rb_depth_pos') || '');
      out.push(SLOTS.indexOf(r) >= 0 ? r : ROLE[Number(get(p, 'position'))] || '');
    }
    return out;
  }
  function classMax(m) {
    var year = Number(m.gmlyear) || 1;
    if (m.rbClassMaxYear !== year) {
      // Fixed when admissions opens, so signing players doesn't shrink it.
      m.rbClassMaxYear = year;
      m.rbClassMax = clamp(gapsOf(userRoles(m)).length + 2, 8, 10);
    }
    return m.rbClassMax;
  }
  var previousMax = root.rb_nil_max_signings;
  root.rb_nil_max_signings = function () {
    var base = typeof previousMax === 'function' ? previousMax.apply(this, arguments) : 8;
    var m = masterOf(null, null);
    return m && m.gmlco_mode && m.gmlroster ? Math.max(base, classMax(m)) : base;
  };
  // The recruiting-limit lines, through 'message.text' (menus/messages.js
  // owns s_create_message).
  if (root.RBC27) root.RBC27.modifiers('message.text').add('dynasty/dynasty-balance', function (text) {
    var n = root.rb_nil_max_signings();
    if (text === 'Only 8 players can be recruited each season.' ||
        text === 'Only 4 players can be recruited each season.')
      return 'Only ' + n + ' players can be recruited this season.';
    if (/^Recruiting limit reached: \d+\/\d+\.$/.test(String(text)))
      return 'Recruiting limit reached: ' + n + '/' + n + '.';
    return text;
  });
  // Where your prestige sits in your division, 0 (bottom) to 1 (top).
  function userStanding(m) {
    var me = root.gml_Script_s_get_team_by_id(m, m, m.gmlmyteam_id);
    if (!exists(me)) return .5;
    var d = division(m, me), mine = prestige(me), below = 0, n = 0;
    eachTeam(m, function (t) {
      if (t === me || division(m, t) !== d) return;
      n++; if (prestige(t) < mine) below++;
    });
    return n ? below / n : .5;
  }
  // admissionsFix: the old shrink took 25% of the remaining pool per signing
  // (9 prospects on the first pick), and 400-1500 hours bought ~5 of the 8-10
  // players a class needs (Texas after a title: ~5 signings at 3.6 stars).
  // Now each signing costs the pool 2 prospects, and prospect prices are 40%
  // lower, so a class can be filled at about the level CPU schools of the
  // same standing reach on the board.
  var LOSE_PER_SIGNING = 2, PRICE_SCALE = .6;
  function scalePool(m) {
    if (!m || !m.gmlco_mode || !m.gmldraftlist ||
        !root.ds_exists(m.gmldraftlist, 2)) return;
    for (var i = 0; i < root.ds_list_size(m.gmldraftlist); i++) {
      var p = root.ds_list_find_value(m.gmldraftlist, i);
      if (!exists(p) || !root.ds_map_exists(p, 'rb_nil_stars') || get(p, 'rb_price_v2')) continue;
      var cost = Number(get(p, 'rc_cost')) || 0;
      set(p, 'rc_cost', Math.max(5, Math.round(cost * PRICE_SCALE / 5) * 5));
      set(p, 'rb_price_v2', 1);
    }
  }
  var previousPage = root.gml_Script_s_update_draft_page;
  if (typeof previousPage === 'function') {
    install('gml_Script_s_update_draft_page', function (inst, other) {
      try { scalePool(masterOf(inst, other)); } catch (e) { console.warn('[RBC27 balance] price scale failed', e); }
      return previousPage.apply(this, arguments);
    });
  }
  var nativePick = root.gml_Script_s_college_admissions_pick_player;
  if (typeof nativePick === 'function') {
    install('gml_Script_s_college_admissions_pick_player', function (inst, other, index) {
      if (!inst || !inst.gmlco_mode)
        return nativePick.apply(this, arguments);
      if (root.rb_nil_roster_pick_count(inst) >= root.rb_nil_max_signings()) return;
      root.gml_Script_recruitment_credits_add(inst, other, -1 * Number(get(inst.gmlplayer_profile, 'rc_cost')));
      var list = inst.gmldraftlist;
      root.ds_list_delete(list, index);
      // Each signing, other schools take 2 prospects: a low-prestige school
      // loses its best targets first, a top school its weakest.
      var lose = Math.min(LOSE_PER_SIGNING, root.ds_list_size(list));
      var k = 1.2 * (.5 - userStanding(inst));
      for (var i = 0; i < lose && root.ds_list_size(list) > 0; i++) {
        var weights = [], total = 0;
        for (var j = 0; j < root.ds_list_size(list); j++) {
          var star = Number(get(root.ds_list_find_value(list, j), 'rb_nil_stars')) || 1;
          var w = Math.exp(k * (star - 3)); weights.push(w); total += w;
        }
        var u = Math.random() * total, at = 0;
        while (at < weights.length - 1 && u > weights[at]) { u -= weights[at]; at++; }
        root.ds_list_delete(list, at);
      }
      inst.gmlcollege_admissions_draft_round = Number(inst.gmlcollege_admissions_draft_round) + 1;
      var m = masterOf(inst, other);
      if (m) m.gmlcollege_admissions_doing_player_draft_sign = true;
    });
  }

  // ---- 4. Moving prestige -------------------------------------------------
  var previousPrestige = root.rb_nil_update_prestige_after_season;
  if (typeof previousPrestige === 'function') {
    root.rb_nil_update_prestige_after_season = function (m) {
      var before = {};
      eachTeam(m, function (t) { before[get(t, 'uid')] = prestige(t); });
      var result = previousPrestige.apply(this, arguments); // records the season
      var year = Number(m.gmlyear) || 1;
      eachTeam(m, function (t) {
        var games = Number(get(t, 'rb_recruit_prev_games')) || 0;
        if (games < 2 || Number(get(t, 'rb_recruit_prev_year')) !== year) return;
        if (Number(get(t, 'rb_prestige_moved_year')) === year) return;
        var old = before[get(t, 'uid')];
        if (!Number.isFinite(old)) old = prestige(t);
        var pct = (Number(get(t, 'rb_recruit_prev_wins')) || 0) / games;
        var success = Number(get(t, 'rb_recruit_prev_success')) || 0;
        var titleBonus = (success - .6 * clamp((pct - .2) / .8, 0, 1)) / .4; // 1 national, .3 conference
        var perf = 30 + 70 * pct + (titleBonus > .9 ? 14 : titleBonus > .2 ? 6 : 0);
        var hist = Number(get(t, 'rb_prestige_history'));
        if (!Number.isFinite(hist)) hist = old;
        var recent = [];
        try { recent = JSON.parse(get(t, 'rb_prestige_recent') || '[]'); } catch (_) {}
        recent.push(perf); if (recent.length > 3) recent.shift();
        var wsum = 0, w = 0;
        recent.forEach(function (v, i) { wsum += v * (i + 1); w += i + 1; });
        var target = .45 * hist + .55 * (wsum / w);
        set(t, 'rb_nil_prestige', clamp(Math.round(old + .25 * (target - old)), 20, 100));
        set(t, 'rb_prestige_history', hist + .05 * (old - hist));
        set(t, 'rb_prestige_recent', JSON.stringify(recent));
        set(t, 'rb_prestige_moved_year', year);
      });
      return result;
    };
  }

  // ---- 5. CPU game results ------------------------------------------------
  // Native: each side's strength (offense + defense + reputation, +1 at home)
  // is cubed after adding 5, and the winner is drawn in proportion. That is
  // flat: a top-10 team beats a median team only ~66% of the time, so the best
  // teams finish 8-4. Here the winner comes from a logistic on the strength
  // gap instead (1 point = SIM_K), and the native score is kept, with the two
  // sides swapped when the winner changes. Your own games are not affected.
  var SIM_K = .4;
  // Realism saves (realismSims, testing): sims weigh talent more and home
  // field follows the crowd the stadium draws (rb_crowd_attendance, 1-8):
  // 0.55 points for a small crowd up to 1.6 for a full house, instead of a
  // flat 1. Same scale as the strength gap (1 star of team = 4 points).
  var REALISM_K = 1.25;
  function realismSims() {
    var k = root.RBC27Knobs, d = root.RBC27Difficulty;
    return !!(k && k.knob('realismSims') && d && d.realismOn && d.realismOn());
  }
  function steep(k) { return realismSims() ? k * REALISM_K : k; }
  function homeEdge(m, home, away) {
    if (!realismSims() || typeof root.rb_crowd_attendance !== 'function') return 1;
    var level = 4;
    try { level = Number(root.rb_crowd_attendance(m, m, m, home, away)) || 4; } catch (_) {}
    return 0.4 + 0.15 * Math.max(1, Math.min(8, level));
  }
  // ---- Division gap (used by sections 5 and 6) ----------------------------
  // Each division's ratings run on their own 1-10 scale, so a 4-star FCS team
  // is not a 4-star FBS team. For a cross-division game the lower division's
  // strength is mapped onto the higher one's: x DIV_SCALE + DIV_SHIFT, once
  // per division step (FBS 1, FCS 2, D2 3). With .45 / -1.5 the best FCS
  // teams land around a weak-to-average G5 team and an average FCS team
  // below the worst FBS teams; measured on a Year 1 schedule (128 FBS-FCS
  // games), P4 win ~98%, G5 ~93%, ~6 FCS upsets a season.
  var DIV_SCALE = .45, DIV_SHIFT = -1.5;
  function divisionStep(m, a, b) {
    if(m && m.rbHS)return 0;
    var ta = division(m, a), tb = division(m, b);
    if (!(ta >= 1 && ta <= 3 && tb >= 1 && tb <= 3)) return 0;
    return tb - ta; // > 0: b is the lower division
  }
  function toUpperScale(strength, steps) {
    var scale = Number(tuning().divisionScale) > 0 ? Number(tuning().divisionScale) : DIV_SCALE;
    for (var i = 0; i < steps; i++) strength = strength * scale + DIV_SHIFT;
    return strength;
  }
  // Strengths of away and home after the division gap.
  function divisionAdjust(m, away, home, sAway, sHome) {
    var step = divisionStep(m, away, home);
    if (step > 0) sHome = toUpperScale(sHome, step);
    else if (step < 0) sAway = toUpperScale(sAway, -step);
    return [sAway, sHome];
  }
  // Extra strength other rules give a team in sims (recruit gems), in the
  // same points as offense + defense + reputation.
  function teamEdge(m, t) {
    if (!root.RBC27 || t == null) return 0;
    var v = Number(root.RBC27.modifiers('sim.teamEdge').apply(0, {master: m, team: t}));
    return Number.isFinite(v) ? v : 0;
  }
  function simStrength(inst, other, t) {
    return teamEdge(inst, t) + coach('edge', t, 0) + (Number(get(t, 'offense')) || 5) + (Number(get(t, 'defense')) || 5) +
      (Number(root.gml_Script_s_get_reputation_points(inst, other, t)) || 0);
  }
  // Home team's chance in a CPU game. Also read by the weekly news (an upset
  // is a loss the favorite had this chance of avoiding).
  function cpuHomeChance(inst, other, away, home, homeField) {
    var off = typeof root.rb_college_match_offset === 'function' ? root.rb_college_match_offset(inst, other, away, home) : 0;
    var sides = divisionAdjust(inst, away, home,
      simStrength(inst, other, away), simStrength(inst, other, home));
    var gap = (sides[1] - off * 2 + (homeField === false ? 0 : homeEdge(inst, home, away))) - (sides[0] + off * 2);
    var k = steep(Number(tuning().simK) > 0 ? Number(tuning().simK) : SIM_K);
    return 1 / (1 + Math.exp(-k * gap));
  }
  var previousSim = root.gml_Script_s_co_get_sim_results;
  if (typeof previousSim === 'function') {
    install('gml_Script_s_co_get_sim_results', function (inst, other, away, home, homeField, sa, sh) {
      var rated = sa !== undefined && sa !== -4;
      var sim;
      if (rated && Number.isFinite(Number(sa)) && Number.isFinite(Number(sh))) {
        var ea = teamEdge(inst, away), eh = teamEdge(inst, home);
        sim = ea || eh ? previousSim.call(this, inst, other, away, home, homeField, Number(sa) + ea, Number(sh) + eh)
          : previousSim.apply(this, arguments);
      } else sim = previousSim.apply(this, arguments);
      if (rated || !sim) return sim;
      if (!root.gml_Script_s_is_co_mode(inst, other) || typeof away !== 'number' || typeof home !== 'number' ||
          !root.ds_exists(away, 1) || !root.ds_exists(home, 1)) return sim;
      var homeWins = Math.random() < cpuHomeChance(inst, other, away, home, homeField);
      var S = root.RBC27SimCore;
      if (S && S.scores) {
        // The score: the shared sim on college numbers (dynasty/sim-core.js),
        // from the same strengths that picked the winner. The native score
        // was built for its own winner, so swapping it made an upset a
        // blowout (a small school 45-10 over a top-two team).
        var stars = cpuStars(inst, other, away, home);
        var both = S.scores(homeWins ? stars[1] : stars[0], homeWins ? stars[0] : stars[1], 'college', Math.random);
        rescore(sim.gmlscoredataHome, homeWins ? both.win : both.lose);
        rescore(sim.gmlscoredataAway, homeWins ? both.lose : both.win);
        return sim;
      }
      var a = Number(get(sim.gmlscoredataAway, 'points')), h = Number(get(sim.gmlscoredataHome, 'points'));
      if ((h > a) !== homeWins) {
        var tmp = sim.gmlscoredataAway;
        sim.gmlscoredataAway = sim.gmlscoredataHome;
        sim.gmlscoredataHome = tmp;
      }
      return sim;
    });
  }
  // A CPU game's two sides in stars (strength points / 4), as cpuHomeChance
  // sees them: [away, home].
  function cpuStars(inst, other, away, home) {
    var off = typeof root.rb_college_match_offset === 'function' ? root.rb_college_match_offset(inst, other, away, home) : 0;
    var sides = divisionAdjust(inst, away, home, simStrength(inst, other, away), simStrength(inst, other, home));
    return [Math.max(.5, (sides[0] + off * 2) / 4), Math.max(.5, (sides[1] - off * 2) / 4)];
  }
  // Put a built score on a native score map: points and touchdowns from the
  // scoring plays, yards scaled with the points (sacks and picks stay).
  function rescore(map, built) {
    if (map == null || !built) return;
    var was = Number(get(map, 'points')) || 0, yards = Number(get(map, 'yards')) || 0;
    set(map, 'points', built.points);
    set(map, 'tds', built.events.filter(function (e) { return e >= 6; }).length);
    set(map, 'yards', Math.max(0, Math.round(yards * (built.points + 10) / (was + 10))));
  }

  // ---- 6. Your Quick Sim on the same curve ---------------------------------
  // Native Quick Sim: your win chance rises in a straight line, ~11 points per
  // star of (offense + defense) / 4, plus 3% for you, with no home field or
  // division edge. Here the winner comes from the same logistic as CPU games
  // (stars x 4 = strength points), with home field (none at bowls) and the
  // FBS/FCS and P4/G6 edges. The 3% edge for you and the native score builder
  // are kept.
  var previousQuick = root.rb_quick_simulate;
  if (typeof previousQuick === 'function') {
    root.rb_quick_simulate = function (starsAway, starsHome, options) {
      if (typeof root.rb_quick_quarters !== 'function' || !root.RBC27SimCore)
        return previousQuick.apply(this, arguments);
      options = options || {};
      var qa = Math.max(.5, Math.min(5, Number(starsAway) || .5));
      var qh = Math.max(.5, Math.min(5, Number(starsHome) || .5));
      var aT = options.awayTeam, hT = options.homeTeam;
      var pa = 4 * qa, ph = 4 * qh, m = null;
      if (exists(aT) && exists(hT)) {
        try { m = root.GetWithArray(root.YYASSET_REF(0x00000062))[0]; } catch (_) {}
        if (m) {
          pa += teamEdge(m, aT); ph += teamEdge(m, hT);
          var sides = divisionAdjust(m, aT, hT, pa, ph);
          pa = sides[0]; ph = sides[1];
        }
      }
      var gap = ph - pa + (options.neutral ? 0 : m && exists(aT) && exists(hT) ? homeEdge(m, hT, aT) : 1);
      if (m && typeof root.rb_college_match_offset === 'function') {
        try { gap -= 4 * root.rb_college_match_offset(m, m, aT, hT); } catch (_) {}
      }
      var k = steep(Number(tuning().simK) > 0 ? Number(tuning().simK) : SIM_K);
      var homeChance = 1 / (1 + Math.exp(-k * gap));
      if (options.userSide === 1) homeChance += .03; else if (options.userSide === 0) homeChance -= .03;
      homeChance = Math.max(.01, Math.min(.99, homeChance));
      // The native shortcut (a P4 school vs an NIL level 0-1 school is a sure
      // thing) is replaced by the division gap: level 0 also takes in Army,
      // Navy and Air Force.
      var homeWins = Math.random() < homeChance;
      // Score builder as in the native Quick Sim, on the stars after the
      // division gap, so an FBS win over an FCS school is usually lopsided.
      var ea = Math.max(.5, pa / 4), eh = Math.max(.5, ph / 4);
      var winnerRating = homeWins ? eh : ea, loserRating = homeWins ? ea : eh;
      // The score: the shared sim's college numbers (dynasty/sim-core.js;
      // the NFL in a dynasty uses the same model on NFL numbers).
      var both = root.RBC27SimCore.scores(winnerRating, loserRating, 'college', Math.random);
      var win = both.win, lose = both.lose;
      var away = homeWins ? lose : win, home = homeWins ? win : lose;
      return {away: away.points, home: home.points, awayQuarters: root.rb_quick_quarters(away.events),
        homeQuarters: root.rb_quick_quarters(home.events), homeWinChance: homeChance,
        winner: homeWins ? 1 : 0, starsAway: qa, starsHome: qh};
    };
  }

  root.RBC27DynastyBalance = {board: BOARD, userOffseasonGrowth: userOffseasonGrowth, boardClasses: boardClasses, seedFor: seedFor, prefixSeed: prefixSeed,
    basePrestige: basePrestige, userStanding: userStanding, classMax: classMax, scalePool: scalePool,
    simK: function (k) { if (k != null) SIM_K = Number(k); return SIM_K; },
    toUpperScale: toUpperScale, divisionAdjust: divisionAdjust, cpuHomeChance: cpuHomeChance};
})(typeof window !== 'undefined' ? window : null);
