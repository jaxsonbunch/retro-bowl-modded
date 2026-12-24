/* RBC27 dynasty awards: the ONE owner of who leads and who wins the
 * season's player awards (the Heisman, and the best QB, running back,
 * receiver and defender).
 *
 *   RBC27Awards.season(m, week)  -> {heisman: top 5, best: {QB, RB, WR, DEF},
 *                                   allAmerica, freshman, winner, justAwarded}
 *                                   or null before week 4
 *   RBC27Awards.history(m)       -> {year: {heisman, best, allAmerica, freshman}}
 *   RBC27Awards.race(m, uid, name) -> {place, pts, leader, of}: one player's Heisman spot
 *   RBC27Awards.watch(input)     plain rules (tests/awards.test.cjs):
 *       input = {players: [{n, uid, pos, s, fr}], teams: {uid: {n, tier}},
 *                records: {uid: {w, l}}, ranks: {uid: poll place}}
 *       Each listed player: {n, uid, school, pos, line, pts}.
 *
 * Coach of the Year (debug toggle 'coachOfYear', on by default): one per
 * division (FBS, FCS, D2), picked with the Heisman and kept with it
 * (winners[year].coach = {1: top 3, 2: top 3, 3: top 3}). A coach is judged
 * on wins above what his roster should win (the carousel's curve, from
 * RBC27Coaches.expectAll), his final poll place and the rise from last
 * season's record (RBC27Awards.coachOfYear, plain). RBC27Awards.coachRace(m)
 * gives the leaders before the vote.
 *
 * All-America first team: the best QB, two backs, three receivers and four
 * defenders by points (team success not counted). Freshman All-America:
 * the top five first-year players by points. Drawn by awards-screen.js.
 *
 * Points from season stats (box-score.js makes them for simulated games):
 * offense counts yards and touchdowns, a QB loses points for interceptions
 * thrown. A yard is worth more the rarer it is: a back's yard counts about 2.5x a
 * passing yard and a receiver's 4x, because a 2,000-yard back or a
 * 1,600-yard receiver is as rare as a 4,000-yard passer. Weighted so that,
 * over many simulated seasons, QBs win about 4 in 5 trophies and backs and
 * receivers split the rest, as in real Heisman history. In games you play
 * one receiver can catch half the passing, which those weights never saw,
 * so a receiver's catches past RULES.share (a quarter) of his school's
 * count at the passer's rate;
 * defenders count tackles, sacks and interceptions, scaled down (the trophy
 * rarely goes to defense). The Heisman also weighs the team's record and a
 * top-10 / top-25 ranking. FBS players only.
 *
 * The trophy is decided once, at the first week rollover (RBC27.week) after
 * the conference title games (postseason chunk 1), or sooner if the news or
 * the awards page asks first, and kept in the save: a JSON
 * string on the league's first team map, key rb_awards. Nothing here changes
 * a game. Read today by the weekly news (news.js); a trophy case or player
 * pages can read the same answers later.
 */
(function (root) {
  'use strict';

  var RULES = {from: 4, top: 5, freshman: 5, share: .25};
  var ALL_AMERICA = {QB: 1, RB: 2, WR: 3, DEF: 4};
  var GROUP = {QB: 'QB', RB: 'RB', WR: 'WR', TE: 'WR', DL: 'DEF', OLB: 'DEF', MLB: 'DEF', LB: 'DEF', DB: 'DEF', CB: 'DEF', S: 'DEF'};
  var KEYS = ['attempts', 'complete', 'yards', 'touchdowns', 'int', 'sacks', 'tackles', 'rush_attempts', 'rush_yards', 'rush_touchdowns'];

  // ---- Rules (plain) ----------------------------------------------------
  function n0(v) { v = Number(v); return Number.isFinite(v) ? v : 0; }
  // A receiver's yard is worth 4x a passing yard because one receiver rarely
  // gets much of a team's passing (about a quarter in simulated games). In
  // games you play, one receiver can catch half of it, and his QB is scored
  // on the same throws. So catches past that share of the team's
  // receiving count at the passer's rate (a yard /20, a TD 5).
  // team = {yards, td}: the school's receiving totals; share: 0..1 (RULES.share).
  function receiving(s, team, share) {
    var y = n0(s.yards), td = n0(s.touchdowns);
    if (!share || !team || !(team.yards > 0)) return y / 5 + td * 7;
    var capY = team.yards * share, capT = n0(team.td) * share;
    return Math.min(y, capY) / 5 + Math.max(0, y - capY) / 20 + Math.min(td, capT) * 7 + Math.max(0, td - capT) * 5;
  }
  function points(p, team, share) {
    var s = p.s || {}, g = GROUP[p.pos];
    if (g === 'QB') return n0(s.yards) / 20 + n0(s.touchdowns) * 5 - n0(s.int) * 3 + n0(s.rush_yards) / 10 + n0(s.rush_touchdowns) * 6;
    if (g === 'RB') return n0(s.rush_yards) / 7.75 + n0(s.rush_touchdowns) * 6 + n0(s.yards) / 10 + n0(s.touchdowns) * 6;
    if (g === 'WR') return receiving(s, team, share) + n0(s.rush_yards) / 10 + n0(s.rush_touchdowns) * 7;
    if (g === 'DEF') return (n0(s.tackles) + n0(s.sacks) * 4 + n0(s.int) * 6) * .8;
    return 0;
  }
  function commas(v) { return String(Math.round(n0(v))).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function statLine(p) {
    var s = p.s || {}, g = GROUP[p.pos];
    if (g === 'QB') return commas(s.yards) + ' YDS · ' + n0(s.touchdowns) + ' TD · ' + n0(s.int) + ' INT' +
      (n0(s.rush_touchdowns) ? ' · ' + n0(s.rush_touchdowns) + ' RUSH TD' : '');
    if (g === 'RB') return commas(s.rush_yards) + ' RUSH YDS · ' + (n0(s.rush_touchdowns) + n0(s.touchdowns)) + ' TD';
    if (g === 'WR') return commas(s.yards) + ' REC YDS · ' + (n0(s.touchdowns) + n0(s.rush_touchdowns)) + ' TD';
    if (g === 'DEF') return n0(s.tackles) + ' TKL · ' + n0(s.sacks) + ' SACK · ' + n0(s.int) + ' INT';
    return '';
  }
  // Everyone with points, scored: pts = stats only, h = Heisman (team success counted).
  // input.share: the receiver share (see receiving); null scores every catch at the receiver rate.
  function scored(input) {
    var T = input.teams || {}, R = input.records || {}, ranks = input.ranks || {}, share = n0(input.share), catches = {};
    if (share) (input.players || []).forEach(function (p) {
      if (GROUP[p.pos] !== 'WR' && GROUP[p.pos] !== 'RB') return;
      var c = catches[p.uid] || (catches[p.uid] = {yards: 0, td: 0});
      c.yards += n0(p.s && p.s.yards); c.td += n0(p.s && p.s.touchdowns);
    });
    return (input.players || []).filter(function (p) { return T[p.uid] && T[p.uid].tier === 1 && GROUP[p.pos]; }).map(function (p) {
      var r = R[p.uid] || {w: 0, l: 0}, g = r.w + r.l, rank = ranks[p.uid] || 0;
      var team = (.6 + .6 * (g ? r.w / g : .5)) * (rank && rank <= 10 ? 1.15 : rank && rank <= 25 ? 1.05 : 1);
      var pts = points(p, catches[p.uid], share);
      return {n: p.n, uid: p.uid, school: T[p.uid].n, pos: p.pos, g: GROUP[p.pos], line: statLine(p), pts: pts, h: pts * team, fr: !!p.fr};
    }).filter(function (x) { return x.pts > 0; });
  }
  // Where one player stands in the Heisman race: {place, pts, leader, of}.
  function place(input, uid, name) {
    var list = scored(input).sort(function (a, b) { return b.h - a.h; });
    for (var i = 0; i < list.length; i++) {
      if (list[i].uid === uid && (!name || list[i].n === name)) return {place: i + 1, pts: Math.round(list[i].h), leader: Math.round(list[0].h), of: list.length};
    }
    return null;
  }
  function watch(input) {
    var list = scored(input);
    var slim = function (x, h) { return x ? {n: x.n, uid: x.uid, school: x.school, pos: x.pos, line: x.line, pts: Math.round(h ? x.h : x.pts)} : null; };
    var byPts = function (a, b) { return b.pts - a.pts; };
    var best = {}, allAmerica = [];
    ['QB', 'RB', 'WR', 'DEF'].forEach(function (g) {
      var group = list.filter(function (x) { return x.g === g; }).sort(byPts);
      best[g] = slim(group[0]);
      group.slice(0, ALL_AMERICA[g]).forEach(function (x) { allAmerica.push(slim(x)); });
    });
    return {heisman: list.slice().sort(function (a, b) { return b.h - a.h; }).slice(0, RULES.top).map(function (x) { return slim(x, true); }),
      best: best, allAmerica: allAmerica,
      freshman: list.filter(function (x) { return x.fr; }).sort(byPts).slice(0, RULES.freshman).map(function (x) { return slim(x); })};
  }

  // ---- Coach of the Year (plain) -----------------------------------------
  // One award per division (1 FBS, 2 FCS, 3 D2). A coach is judged on wins
  // above what his roster should win, by the carousel's own curve
  // (dynasty-coaches.js), plus his final poll place and how far the record
  // rose from last season. Winning record and COACH.games games needed.
  // input = {teams: {uid: {n, tier}}, records: {uid: {w, l, t}},
  //          exp: {uid: expected win share 0-1}, ranks: {uid: poll place in its division},
  //          prev: {uid: {w, g}} last season's record (optional),
  //          minGames: games needed (default COACH.games; the race before
  //          the vote passes 2 so it shows after week 3)}
  // -> {1: [top COACH.top], 2: [...], 3: [...]}, each {uid, school, tier, w, l, above, rank, line, pts}
  var COACH = {games: 8, top: 3, rank4: 1.5, rank10: 1, rank25: .5, turnaround: .25};
  function coachOfYear(input) {
    var T = input.teams || {}, R = input.records || {}, E = input.exp || {}, ranks = input.ranks || {}, P = input.prev || {};
    var out = {1: [], 2: [], 3: []}, need = Number.isFinite(input.minGames) ? input.minGames : COACH.games;
    Object.keys(T).forEach(function (u) {
      var t = T[u], r = R[u], e = E[u];
      if (!t || !out[t.tier] || !r || !Number.isFinite(e)) return;
      var w = n0(r.w) + n0(r.t) / 2, g = n0(r.w) + n0(r.l) + n0(r.t);
      if (g < need || w <= g / 2) return;
      var above = w - e * g, rank = n0(ranks[u]);
      var poll = rank && rank <= 4 ? COACH.rank4 : rank && rank <= 10 ? COACH.rank10 : rank && rank <= 25 ? COACH.rank25 : 0;
      var p = P[u], rise = p && p.g > 0 ? Math.max(0, w - p.w * g / p.g) : 0;
      var pts = above + poll + COACH.turnaround * rise;
      out[t.tier].push({uid: Number(u), school: t.n, tier: t.tier, w: n0(r.w), l: n0(r.l), above: Math.round(above * 10) / 10,
        rank: rank || 0, pts: Math.round(pts * 10) / 10,
        line: n0(r.w) + '-' + n0(r.l) + (n0(r.t) ? '-' + n0(r.t) : '') + ' · ' + (above >= 0 ? '+' : '') + (Math.round(above * 10) / 10).toFixed(1) +
          ' WINS VS EXPECTED' + (rank && rank <= 25 ? ' · #' + rank : '')});
    });
    Object.keys(out).forEach(function (k) { out[k] = out[k].sort(function (a, b) { return b.pts - a.pts; }).slice(0, COACH.top); });
    return out;
  }

  var api = {watch: watch, place: place, points: points, statLine: statLine, coachOfYear: coachOfYear, COACH: COACH, RULES: RULES, ALL_AMERICA: ALL_AMERICA};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root || root.RBC27Awards) return;
  root.RBC27Awards = api;

  // Coach of the Year: picked with the Heisman and kept with it in the save.
  // Debug toggle 'coachOfYear' (on by default; kept as an off-switch).
  var R27 = root.RBC27;
  if (R27 && R27.knobs) R27.knobs('New features (test)', [{key: 'coachOfYear', label: 'Coach of the Year: one per division, picked with the Heisman', toggle: true, on: true}]);
  if (R27 && R27.feature) R27.feature({id: 'coachOfYear', area: 'dynasty', name: 'Coach of the Year', default: true, online: 'off'});
  function coachOn() { try { return !!(R27 && R27.on && R27.on('coachOfYear')); } catch (_) { return false; } }


  // ---- Reading the game ---------------------------------------------------
  var KEY = 'rb_awards';
  var POS = ['', 'QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'OLB', 'MLB', 'DB', 'S', 'K', 'P'];
  function exists(map) { return !!(map && map !== -4 && root.ds_exists(map, 1)); }
  function get(map, k) { return root.ds_map_find_value(map, k); }
  function num(v, d) { v = Number(v); return Number.isFinite(v) ? v : d; }
  function tier(m, t) { try { return num(root.gml_Script_s_get_subdivision(m, m, t), 0); } catch (_) { return 0; } }
  function holder(m) {
    var t = m && m.gmlteamlist && root.ds_list_size(m.gmlteamlist) ? root.ds_list_find_value(m.gmlteamlist, 0) : null;
    return exists(t) ? t : null;
  }
  function load(m) {
    var t = holder(m), raw = t ? get(t, KEY) : null, s = null;
    if (typeof raw === 'string' && raw) { try { s = JSON.parse(raw); } catch (_) {} }
    return s && s.v === 1 ? s : {v: 1, winners: {}};
  }
  function save(m, s) { var t = holder(m); if (t) root.ds_map_set(t, KEY, JSON.stringify(s)); }

  // FBS players' season stats. CPU schools keep them on their dynasty roster;
  // your own team keeps them on the native roster maps (season_* fields).
  function read(m) {
    var players = [], teams = {}, records = {}, ranks = {}, me = num(m.gmlmyteam_id, -1);
    for (var i = 0; i < root.ds_list_size(m.gmlteamlist); i++) {
      var t = root.ds_list_find_value(m.gmlteamlist, i);
      if (!exists(t) || tier(m, t) !== 1) continue;
      var uid = num(get(t, 'uid'), -1);
      teams[uid] = {n: String(get(t, 'name') || '?'), tier: 1};
      records[uid] = {w: num(get(t, 'wins'), 0), l: num(get(t, 'losses'), 0)};
      if (uid === me) {
        if (!m.gmlroster || !root.ds_exists(m.gmlroster, 2)) continue;
        for (var j = 0; j < root.ds_list_size(m.gmlroster); j++) {
          var pm = root.ds_list_find_value(m.gmlroster, j), st = {};
          if (!exists(pm)) continue;
          KEYS.forEach(function (k) { st[k] = num(get(pm, 'season_' + k), 0); });
          // A career QB (native QB mode) has no depth tag: fall back to the position number.
          players.push({n: String(get(pm, 'fname') || '') + ' ' + String(get(pm, 'lname') || ''), uid: uid,
            pos: String(get(pm, 'rb_depth_pos') || POS[num(get(pm, 'position'), 0)] || ''), s: st, fr: num(get(pm, 'age'), 20) <= 18});
        }
        continue;
      }
      var roster = typeof root.rb_dynasty_from_team === 'function' ? root.rb_dynasty_from_team(t) : null;
      (Array.isArray(roster) ? roster : []).forEach(function (p) {
        if (p && p.stats && Number(p.stats.games) > 0) players.push({n: String(p.name || '?'), uid: uid, pos: String(p.pos || ''), s: p.stats,
          fr: num(p.age, 20) <= 18}); // first-year players are 18 (opening rosters all say joined = year 1)
      });
    }
    var R = root.RBC27Rankings;
    if (R && typeof R.order === 'function') R.order(m, 1).forEach(function (t, i) { ranks[num(get(t, 'uid'), -1)] = i + 1; });
    return {players: players, teams: teams, records: records, ranks: ranks, share: RULES.share};
  }

  // Every school's record, expected win share (dynasty-coaches.js), poll
  // place in its own division and last season's record, for coachOfYear().
  function readCoaches(m) {
    var teams = {}, records = {}, ranks = {}, prev = {}, year = num(m.gmlyear, 1);
    var C = root.RBC27Coaches, exp = C && typeof C.expectAll === 'function' ? C.expectAll(m) : {};
    for (var i = 0; i < root.ds_list_size(m.gmlteamlist); i++) {
      var t = root.ds_list_find_value(m.gmlteamlist, i), d = exists(t) ? tier(m, t) : 0;
      if (d < 1 || d > 3) continue;
      var uid = num(get(t, 'uid'), -1);
      teams[uid] = {n: String(get(t, 'name') || '?'), tier: d};
      records[uid] = {w: num(get(t, 'wins'), 0), l: num(get(t, 'losses'), 0), t: num(get(t, 'ties'), 0)};
      if (num(get(t, 'rb_recruit_prev_year'), 0) === year - 1) prev[uid] = {w: num(get(t, 'rb_recruit_prev_wins'), 0), g: num(get(t, 'rb_recruit_prev_games'), 0)};
    }
    var R = root.RBC27Rankings;
    if (R && typeof R.order === 'function') [1, 2, 3].forEach(function (d) {
      try { R.order(m, d).forEach(function (t, i) { ranks[num(get(t, 'uid'), -1)] = i + 1; }); } catch (_) {}
    });
    return {teams: teams, records: records, exp: exp, ranks: ranks, prev: prev};
  }
  function coachPick(m, minGames) { try { var input = readCoaches(m); if (minGames) input.minGames = minGames; return coachOfYear(input); } catch (e) { console.warn('[RBC27 awards] coach pick failed', e); return null; } }

  function season(m, week) {
    if (!m || !m.gmlteamlist) return null;
    var year = num(m.gmlyear, 1), s = load(m), done = s.winners[year];
    if (done) return {heisman: [], best: done.best || {}, allAmerica: done.allAmerica || [], freshman: done.freshman || [], winner: done.heisman, coach: done.coach || null, justAwarded: false};
    var post = false, chunk = 0;
    try { post = !!root.gml_Script_s_is_co_postseason(m, m, week); } catch (_) {}
    if (post) { try { chunk = num(root.gml_Script_s_get_postseason_chunk(m, m, week), 0); } catch (_) {} }
    if (!post && week < RULES.from) return null;
    var w = watch(read(m));
    if (post && chunk >= 1 && w.heisman[0]) {
      var coach = coachOn() ? coachPick(m) : null;
      s.winners[year] = {heisman: w.heisman[0], best: w.best, allAmerica: w.allAmerica, freshman: w.freshman};
      if (coach) s.winners[year].coach = coach;
      save(m, s);
      return {heisman: w.heisman, best: w.best, allAmerica: w.allAmerica, freshman: w.freshman, winner: w.heisman[0], coach: coach, justAwarded: true};
    }
    return {heisman: w.heisman, best: w.best, allAmerica: w.allAmerica, freshman: w.freshman, winner: null, justAwarded: false};
  }

  api.season = season;

  // Lock the winners at the week rollover too. season() only saves them when
  // something asks for them after the conference title games, and before
  // this only the weekly news (off by default) and the AWARDS page asked, so
  // most seasons ended with no winner on record. 'before' = this week's
  // results are in and the week has not moved yet, as news.js reads it.
  if (root.RBC27 && root.RBC27.week) {
    root.RBC27.week.listen('dynasty/awards', {before: function (ctx) {
      var m = ctx.master;
      if (!m || !m.gmlco_mode || !Number.isFinite(ctx.week)) return;
      try { season(m, ctx.week); } catch (e) { console.warn('[RBC27 awards] lock failed', e); }
    }});
  }
  // Your place in this season's Heisman race (the career page's line).
  api.race = function (m, uid, name) { return m && m.gmlteamlist ? place(read(m), uid, name) : null; };
  api.history = function (m) { return load(m).winners; };
  // Coach of the Year: on = the debug toggle; race = this season's leaders
  // before the vote (null before week RULES.from or with the toggle off).
  api.coachOn = coachOn;
  api.coachRace = function (m) {
    if (!coachOn() || !m || !m.gmlteamlist || num(m.gmlweek, 0) < RULES.from) return null;
    // Eight games are needed for the vote. The race shows once week 3 is
    // played (RULES.from), when a school with a bye has played only two.
    return coachPick(m, 2);
  };
})(typeof window !== 'undefined' ? window : null);
