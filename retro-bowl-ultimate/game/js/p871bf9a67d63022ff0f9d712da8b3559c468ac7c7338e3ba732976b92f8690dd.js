/*
 * RBC27 guarantee games: a coach decision card for smaller schools. A big
 * program has an open date next season and offers to pay you to play at
 * its place. Sign it and the game goes on next season's schedule as a road
 * game; you get coach credits once the game is played, whatever the score.
 * Pull the upset and the program gets more out of it (prestige, AD trust,
 * fans, team morale). The cost is a tough game on your record and a
 * trip that takes condition from your starters either way.
 *
 * Owns: the contract and its payout. The card is one of the coach
 *   decision deck's (RBC27CoachDecisions.add, family 'money'), so it shows
 *   only while Coach Decisions or Mixed Coach Decisions is on; dilemmas.js
 *   decides when.
 * Uses: RBC27.modifiers('schedule.requests') (dynasty/dynamic-schedule.js
 *   places the game, after conference games and rivalry contracts and
 *   before its own fill) and RBC27.week.listen (the payout at the rollover
 *   after the game, played or simmed).
 * The contract is saved on the smaller school's team map
 *   (rb_guarantee_contract), so it belongs to the school, not the coach: if
 *   you take another job before the game, the school still plays it and the
 *   check goes to whoever coaches there. If the game doesn't fit next
 *   season's schedule, the deal is off and the news says so.
 * Smaller school: prestige SMALL or lower, FBS or FCS. Big school: FBS,
 *   prestige BIG or higher, outside your conference.
 * Online: off (dynasty only). Debug toggle: none of its own; it ships with
 *   the coach decision toggles.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27GuaranteeGames) return;
  var RBC27 = root.RBC27, D = root.RBC27CoachDecisions, OWNER = 'dynasty/guarantee-games';
  var KEY = 'rb_guarantee_contract', NAME = 'Guarantee game';
  // pay: coach credits after the game. Upset: prestige, AD trust, fans and
  // roster morale on a win. Toll:
  // condition off your `beaten` best healthy starters, win or lose.
  var RULES = {small: 70, big: 85, gap: 15, pay: 8, upsetPrestige: 3, upsetTrust: 3, upsetFans: 6,
    upsetMorale: 6, toll: 8, beaten: 4, offer: .5, firstWeek: 3, lastWeek: 10};

  function get(map, key) { return root.ds_map_find_value(map, key); }
  function set(map, key, value) { root.ds_map_set(map, key, value); }
  function num(map, key) { return Number(get(map, key)) || 0; }
  function exists(map) { return !!(map && map !== -4 && root.ds_exists(map, 1)); }
  function dynasty(m) {
    return !!(m && m.gmlco_mode && !m.rbHS && !m.gmlqb_mode && !(root.global && root.global.gmlexhibition) && !RBC27.online());
  }
  function teams(m) {
    var list = [];
    if (!m || !m.gmlteamlist) return list;
    for (var i = 0; i < root.ds_list_size(m.gmlteamlist); i++) {
      var t = root.ds_list_find_value(m.gmlteamlist, i);
      if (exists(t)) list.push(t);
    }
    return list;
  }
  function teamById(m, uid) {
    return teams(m).find(function (t) { return num(t, 'uid') === Number(uid); }) || null;
  }
  function myTeam(m) { return teamById(m, m.gmlmyteam_id); }
  // 1 FBS, 2 FCS, 3 D2 (0 when unknown).
  function tier(m, t) { try { return Number(root.gml_Script_s_get_subdivision(m, m, t)) || 0; } catch (_) { return 0; } }
  function prestige(t) { var p = Number(get(t, 'rb_nil_prestige')); return Number.isFinite(p) ? p : 50; }
  function name(t) { return String(get(t, 'name') || '').trim().slice(0, 20); }
  function contract(t) {
    if (!exists(t)) return null;
    try {
      var c = JSON.parse(String(get(t, KEY) || 'null'));
      return c && Number(c.season) > 0 && Number(c.opp) >= 0 ? c : null;
    } catch (_) { return null; }
  }
  function store(t, c) { set(t, KEY, c ? JSON.stringify(c) : ''); }

  // Big schools that would pay this school to visit: FBS, prestige BIG+,
  // at least GAP above yours, outside your conference.
  function suitors(m, me) {
    var mine = prestige(me), conf = num(me, 'conference');
    return teams(m).filter(function (t) {
      return num(t, 'uid') !== num(me, 'uid') && num(t, 'conference') !== conf && num(t, 'active') !== 0 &&
        tier(m, t) === 1 && prestige(t) >= RULES.big && prestige(t) >= mine + RULES.gap;
    }).sort(function (a, b) { return prestige(b) - prestige(a) || num(a, 'uid') - num(b, 'uid'); });
  }

  // ---- Next season's schedule -------------------------------------------
  // Every signed contract for the season being built, whoever coaches the
  // school now. Contracts from past seasons are cleared here.
  RBC27.modifiers('schedule.requests').add(OWNER, function (list, ctx) {
    var m = ctx && ctx.master, season = Number(ctx && ctx.season);
    if (!m || !(season > 0)) return;
    var out = (list || []).slice();
    teams(m).forEach(function (t) {
      var c = contract(t);
      if (!c) return;
      if (Number(c.season) < season) { store(t, null); return; }
      if (Number(c.season) === season)
        out.push({team: num(t, 'uid'), opponent: Number(c.opp), home: false, name: NAME, signed: true});
    });
    return out;
  });

  // ---- The card ----------------------------------------------------------
  if (D && D.add) D.add({id: 'roadGuarantee', family: 'money',
    build: function (ctx, K) {
      var m = ctx.master, me = myTeam(m);
      if (!exists(me) || ctx.week < RULES.firstWeek || ctx.week > Math.min(RULES.lastWeek, ctx.lastWeek - 1)) return null;
      if (prestige(me) > RULES.small || [1, 2].indexOf(tier(m, me)) < 0 || contract(me)) return null;
      if (K.roll(m, 'roadGuarantee') >= RULES.offer) return null;
      var list = suitors(m, me).slice(0, 8);
      if (!list.length) return null;
      var big = list[Math.floor(K.roll(m, 'roadGuarantee-school') * list.length)];
      var school = name(big);
      if (!school) return null;
      return K.card('roadGuarantee', 'GUARANTEE GAME', ['SIGN IT', 'PASS'],
        [['spr_credit', RULES.pay], ['spr_credit', 0]],
        school + '\ninvites you to play there next season.\n\n' +
        RULES.pay + ' CC after the game. Win for prestige,\nAD trust, fan support and morale.\n' +
        'Either way, ' + RULES.beaten + ' top starters lose\n' + RULES.toll + ' condition each.',
        {school: school, uid: num(big, 'uid'), hideEmptyEffects: true});
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master, me = myTeam(m);
      if (!left || !exists(me)) return;
      store(me, {season: ctx.year + 1, opp: d.uid, name: d.school, signed: ctx.year});
      K.news(m, 'You signed to play at ' + d.school + '\nnext season. The check comes after\nthe game.');
    }
  });

  // ---- The game ----------------------------------------------------------
  // This season's road game at the contract school: {week, played, win, tie}
  // or null when it isn't on the schedule.
  function fixtureOf(m, c) {
    var me = Number(m.gmlmyteam_id);
    for (var i = 0; i < root.ds_list_size(m.gmlschedule); i++) {
      var f = root.ds_list_find_value(m.gmlschedule, i);
      if (!exists(f) || Number(get(f, 'away_team')) !== me || Number(get(f, 'home_team')) !== Number(c.opp)) continue;
      if (get(f, 'year') !== undefined && Number(get(f, 'year')) !== Number(m.gmlyear)) continue;
      var mine = Number(get(f, 'away_score')), theirs = Number(get(f, 'home_score'));
      var played = mine >= 0 && theirs >= 0;
      return {week: Number(get(f, 'week')), played: played, win: played && mine > theirs, tie: played && mine === theirs};
    }
    return null;
  }
  function settle(m, w) {
    var me = myTeam(m), c = contract(me);
    if (!c || Number(c.season) !== Number(m.gmlyear)) return null;
    var K = D && D.kit, game = fixtureOf(m, c), school = String(c.name || 'the big school');
    if (!game) {
      store(me, null);
      return 'The ' + school + ' game did not fit\nthis season\'s schedule. The deal is off.';
    }
    if (game.week !== w || !game.played) return null;
    store(me, null);
    m.gmlcoach_credit = (Number(m.gmlcoach_credit) || 0) + RULES.pay;
    var players = K ? K.roster(m) : [];
    // The beating: the best healthy starters take a pounding either way.
    players.filter(function (p) { return K.available(m, p) && !get(p, 'backup'); })
      .sort(function (a, b) { return num(b, 'starrating') - num(a, 'starrating'); })
      .slice(0, RULES.beaten).forEach(function (p) { K.condition(p, -RULES.toll); });
    if (game.win) {
      set(me, 'rb_nil_prestige', Math.max(20, Math.min(100, prestige(me) + RULES.upsetPrestige)));
      var trust = K ? K.trust(m, 'guarantee-upset', RULES.upsetTrust, true) : 0;
      if (K) K.fans(m, RULES.upsetFans);
      players.forEach(function (p) { K.morale(p, RULES.upsetMorale); });
      return 'UPSET AT ' + school.toUpperCase() + '!\nYou took their check and the win.\n+' + RULES.pay +
        ' CC, prestige +' + RULES.upsetPrestige + (trust ? ', AD trust ' + K.signed(trust) : '') + '.';
    }
    return 'The ' + school + ' check cleared: +' + RULES.pay + ' CC.\n' +
      (game.tie ? 'A tie at their place. Not bad.' : 'The long trip home was a quiet one.');
  }
  RBC27.week.listen(OWNER, {
    before: function (ctx) {
      var m = ctx.master;
      if (!dynasty(m)) return null;
      try { return settle(m, ctx.week); }
      catch (error) { console.warn('[RBC27 guarantee games] could not settle', error); return null; }
    },
    after: function (ctx, message) {
      if (message) root.gml_Script_s_add_news(ctx.master, ctx.master, 'COACH DECISIONS\n\n' + message);
    }
  });

  root.RBC27GuaranteeGames = {rules: RULES, contract: function (m) { return contract(myTeam(m)); },
    suitors: function (m) { var me = myTeam(m); return exists(me) ? suitors(m, me) : []; }, settle: settle};
})(typeof window !== 'undefined' ? window : null);
