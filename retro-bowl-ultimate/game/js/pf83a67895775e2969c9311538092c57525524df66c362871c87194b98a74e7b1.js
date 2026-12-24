/* RBC27 conference moves: your school is invited up a level after a run of
 * strong seasons (toggle conferenceMoves, on by default).
 *
 * How it plays:
 *   - Weeks 1-3 of a season, a coach decision card (MOVING UP) asks whether
 *     your school accepts an invite from a conference one level up:
 *     D2 -> FCS, FCS -> FBS (Group of Five), FBS -> Power. It is urgent, so
 *     it comes ahead of the weekly cards, and it only shows while the coach
 *     decision cards are on.
 *   - ACCEPT plans the move one year ahead: you play this season in your
 *     conference and join the new one at the next rollover. NOT NOW: the
 *     invite can come back next season if you still qualify.
 *   - The move belongs to the school, like a real conference move: if you
 *     take another job before it starts, the school still moves.
 *
 * Who qualifies (your school's last `moveYears` seasons in the yearbook,
 * all at this school and in this conference, 5 by default):
 *   - win share .70 or better in 3 of them, top-two conference finishes (or
 *     a conference title) in 2, a .68 average and .58 in each of the last two;
 *   - prestige 55 (D2), 62 (FCS) or 72 (G5) or more;
 *   - not an independent, Ivy or Pioneer school, not a service academy, and
 *     the old conference keeps more than 7 (8 for FBS) members.
 * Where to: active conferences one level up with fewer than 20 members,
 *   near you (the nearest 4 members average 600 miles or less, the nearest
 *   425 or less) and within 24 prestige of their median member. The best
 *   offer is the closest fit: miles + 9 per point of prestige gap + 14 per
 *   member, with a bonus when your rival is already a member. The rules
 *   come from the draft realignment tool (tools/realignment on PR 248),
 *   with five seasons in place of eight.
 * Schedules: the move starts at the rollover, before next season is built.
 *   If that season can't be built with it, the school goes back and the move
 *   waits a year (the news says so). Your rivals stay on the schedule every
 *   season after the move ('schedule.options' below).
 *
 * Owns: the card (RBC27CoachDecisions.add, id conferenceMove), the team map
 *   field rb_conference_move (the school's moves, saved with the team).
 * Uses: the 'schedule.membership', 'schedule.membershipFailed' and
 *   'schedule.options' modifiers that dynamic-schedule.js applies when it
 *   builds a season.
 * Online: off (dynasty only).
 *
 * The rules (RBC27Realignment.core) are plain code with no game calls, so
 * tests/realignment.test.cjs can run them in Node.
 */
var RBC27RealignmentCore = (function () {
  'use strict';
  var SPECIAL = [7, 24, 30, 38, 56];     // independents, Ivy, Pioneer
  var STEPS = {
    0: {to: 1, prestige: 55, minSize: 7, label: 'FCS'},
    1: {to: 2, prestige: 62, minSize: 7, label: 'FBS'},
    2: {to: 3, prestige: 72, minSize: 8, label: 'Power'}
  };
  var RULES = {years: 5, strong: .70, strongYears: 3, topYears: 2, average: .68, recent: .58,
    maxMembers: 20, travel: 600, nearest: 425, gap: 24, perGap: 9, perMember: 14, rivalBonus: 95};
  // conferences.js loads first (index.html, and the tests' load order).
  function level(conference, teamId) { return RBC27Conferences.level(conference, teamId); }
  function special(conference) { return SPECIAL.indexOf(Number(conference)) >= 0; }

  // rows: your yearbook rows {year, uid, conference, wins, losses, ties,
  // place (0 = first), title}. team: {id, name, conference, prestige}.
  // -> {step, seasons} or null.
  function eligible(team, rows, season, years) {
    years = Math.max(1, Math.round(Number(years) || RULES.years));
    var step = STEPS[level(team.conference, team.id)];
    if (!step || special(team.conference) || /^(Army|Navy|Air Force)$/i.test(team.name || '') ||
        !(Number(team.prestige) >= step.prestige)) return null;
    var last = [];
    for (var y = season - years; y < season; y++) {
      var row = rows.find(function (r) { return Number(r.year) === y; });
      if (!row || Number(row.uid) !== Number(team.id) || Number(row.conference) !== Number(team.conference)) return null;
      var games = (Number(row.wins) || 0) + (Number(row.losses) || 0) + (Number(row.ties) || 0);
      if (games < 8) return null;
      last.push({pct: (Number(row.wins) || 0) / games, top: Number(row.place) <= 1 && Number(row.place) >= 0 || !!row.title});
    }
    // Shorter runs (a tuned moveYears) scale the counts down.
    var scale = years / RULES.years;
    var strong = last.filter(function (r) { return r.pct >= RULES.strong; }).length;
    var top = last.filter(function (r) { return r.top; }).length;
    var avg = last.reduce(function (s, r) { return s + r.pct; }, 0) / last.length;
    if (strong < Math.ceil(RULES.strongYears * scale) || top < Math.ceil(RULES.topYears * scale) ||
        avg < RULES.average || last.slice(-2).some(function (r) { return r.pct < RULES.recent; })) return null;
    return {step: step, seasons: last.length};
  }

  // teams: [{id, name, state, conference, tier, active, prestige, rival}],
  // conferences: [{id, active, tier}]. Best fit first.
  function destinations(team, step, teams, conferences, distance) {
    var groups = {};
    teams.forEach(function (t) {
      if (t.active === false) return;
      (groups[t.conference] = groups[t.conference] || []).push(t);
    });
    if ((groups[team.conference] || []).length <= step.minSize) return [];
    var offers = [];
    conferences.forEach(function (c) {
      var members = groups[c.id];
      if (!c.active || special(c.id) || !members || members.length >= RULES.maxMembers || level(c.id) !== step.to) return;
      var nearest = members.map(function (t) { return distance(team, t); }).sort(function (a, b) { return a - b; }).slice(0, 4);
      var travel = nearest.reduce(function (s, d) { return s + d; }, 0) / nearest.length;
      if (travel > RULES.travel || nearest[0] > RULES.nearest) return;
      var prestige = members.map(function (t) { return Number(t.prestige) || 50; }).sort(function (a, b) { return a - b; });
      var gap = prestige[Math.floor(prestige.length / 2)] - team.prestige;
      if (gap > RULES.gap) return;
      var rival = members.some(function (t) { return t.id === team.rival || t.rival === team.id; });
      offers.push({conference: c, travel: Math.round(travel), rival: rival,
        rank: travel + RULES.perGap * Math.abs(gap) + RULES.perMember * members.length - (rival ? RULES.rivalBonus : 0)});
    });
    return offers.sort(function (a, b) { return a.rank - b.rank || a.conference.id - b.conference.id; });
  }

  // Rivalries the move would split: your rival, and schools whose rival is you.
  function rivals(team, teams) {
    return teams.filter(function (t) { return t.id !== team.id && (t.id === team.rival || t.rival === team.id); })
      .map(function (t) { return [team.id, t.id]; });
  }
  function moved(teams, id, conference, tier) {
    return teams.map(function (t) { return t.id === id ? Object.assign({}, t, {conference: conference, tier: tier}) : t; });
  }
  // The generator options for a season, from every move already made.
  // moves: [{season, from, to, rivals}] (applied ones).
  function options(moves, season) {
    var done = moves.filter(function (mv) { return mv.applied && Number(mv.season) <= season; });
    if (!done.length) return null;
    var confs = [], pairs = [], seen = {};
    done.forEach(function (mv) {
      [mv.from, mv.to].forEach(function (c) { if (confs.indexOf(c) < 0) confs.push(c); });
      (mv.rivals || []).forEach(function (p) {
        var key = Math.min(p[0], p[1]) + ':' + Math.max(p[0], p[1]);
        if (!seen[key]) { seen[key] = 1; pairs.push(p); }
      });
    });
    return {realigned: true, changedConferences: confs, realignmentRivals: pairs};
  }
  // The planned move to the best destination, or null. The schedule is
  // checked when the move starts (a full season build is too slow to run
  // while a card is up).
  function plan(team, step, teams, conferences, season, distance) {
    var best = destinations(team, step, teams, conferences, distance)[0];
    if (!best) return null;
    var c = best.conference;
    return {season: season, from: team.conference, to: c.id, toTier: c.tier, rivals: rivals(team, teams),
      travel: best.travel, rival: best.rival};
  }
  return {RULES: RULES, STEPS: STEPS, SPECIAL: SPECIAL.slice(), eligible: eligible, destinations: destinations,
    rivals: rivals, moved: moved, options: options, plan: plan};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = RBC27RealignmentCore;

(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27Realignment) return;
  var R = root.RBC27, ID = 'conferenceMoves', KEY = 'rb_conference_move', OWNER = 'dynasty/realignment';
  var Core = RBC27RealignmentCore, TUNING = {moveYears: Core.RULES.years};
  R.knobs('New features (test)', [
    {key: ID, label: 'Conference moves: your school gets invited up a level after strong seasons', toggle: true, on: true},
    {key: 'moveYears', label: 'Conference moves: strong seasons needed before an invite', min: 1, max: 8, step: 1, base: TUNING.moveYears}
  ]);
  R.feature({id: ID, area: 'dynasty', name: 'Conference moves', default: true, online: 'off', tuning: TUNING});

  function on() { try { return !!R.on(ID); } catch (_) { return false; } }
  function years() { var v = Number(R.value(ID, 'moveYears')); return v > 0 ? v : TUNING.moveYears; }
  function get(map, key) { return root.ds_map_find_value(map, key); }
  function set(map, key, value) { root.ds_map_set(map, key, value); }
  function num(map, key, d) { var v = Number(get(map, key)); return Number.isFinite(v) ? v : (d === undefined ? 0 : d); }
  function exists(map) { return !!(map && map !== -4 && root.ds_exists(map, 1)); }
  function dynasty(m) {
    return !!(m && m.gmlco_mode && !m.rbHS && !m.gmlqb_mode && !(root.global && root.global.gmlexhibition) && !R.online());
  }
  function teamMaps(m) {
    var out = [];
    if (!m || !m.gmlteamlist) return out;
    for (var i = 0; i < root.ds_list_size(m.gmlteamlist); i++) {
      var t = root.ds_list_find_value(m.gmlteamlist, i);
      if (exists(t)) out.push(t);
    }
    return out;
  }
  function teamMap(m, uid) { return teamMaps(m).find(function (t) { return num(t, 'uid', -1) === Number(uid); }) || null; }
  function moves(t) {
    try { var list = JSON.parse(String(get(t, KEY) || '[]')); return Array.isArray(list) ? list : []; }
    catch (_) { return []; }
  }
  function store(t, list) { set(t, KEY, list.length ? JSON.stringify(list) : ''); }
  function pending(t) { return moves(t).find(function (mv) { return !mv.applied; }) || null; }
  function conference(m, uid) {
    try {
      var c = root.gml_Script_s_get_struct_in_array_by_uid(m, m, m.gmlconferences, Number(uid));
      return c && c !== -4 ? root.yyInst(m, m, c) : null;
    } catch (_) { return null; }
  }
  function confName(m, uid, long) {
    var c = conference(m, uid);
    if (!c) return 'the new conference';
    return String((long ? c.gmlreal_life_name || c.gmlname : c.gmltla) || c.gmlname || '').trim();
  }
  function conferences(m) {
    var out = [];
    for (var i = 0; i < root.array_length(m.gmlconferences); i++) {
      var c = root.yyInst(m, m, m.gmlconferences[i]);
      out.push({id: Number(c.gmluid), tier: Number(c.gmltier), active: Number(c.gmlactive) !== 0});
    }
    return out;
  }
  // The schedule generator's teams, plus prestige and rival for the rules.
  function plainTeams(m) {
    var extra = {};
    teamMaps(m).forEach(function (t) {
      extra[num(t, 'uid', -1)] = {prestige: num(t, 'rb_nil_prestige', 50), rival: num(t, 'rival', -1)};
    });
    return root.RBC27ScheduleInput.teams(m).map(function (t) { return Object.assign(t, extra[t.id] || {}); });
  }
  function allMoves(m) {
    var out = [];
    teamMaps(m).forEach(function (t) { moves(t).forEach(function (mv) { out.push(Object.assign({team: num(t, 'uid', -1)}, mv)); }); });
    return out;
  }
  function yearbook(m) {
    var rows = [];
    if (!m.gmlhistory || !root.ds_exists(m.gmlhistory, 2)) return rows;
    for (var i = 0; i < root.ds_list_size(m.gmlhistory); i++) {
      var h = root.ds_list_find_value(m.gmlhistory, i);
      if (!exists(h)) continue;
      rows.push({year: num(h, 'year'), uid: num(h, 'uid', -1), conference: num(h, 'conference', -1),
        wins: num(h, 'wins'), losses: num(h, 'losses'), ties: num(h, 'ties'),
        place: num(h, 'conference_finish_place', -1), title: num(h, 'conf_champ_win', -1) >= 0});
    }
    return rows;
  }

  // ---- The invite ----------------------------------------------------------
  // Worked out once per season and school (the schedule check is the slow
  // part): the planned move, or null.
  var cache = {key: '', offer: null};
  function invite(m) {
    var me = m.gmlmyteam, year = Number(m.gmlyear) || 1;
    if (!exists(me) || pending(me)) return null;
    var key = year + ':' + num(me, 'uid', -1) + ':' + years();
    if (cache.key === key) return cache.offer;
    cache = {key: key, offer: null};
    try {
      var teams = plainTeams(m), mine = teams.find(function (t) { return t.id === num(me, 'uid', -1); });
      if (!mine) return null;
      var earned = Core.eligible(mine, yearbook(m), year, years());
      if (!earned) return null;
      cache.offer = Core.plan(mine, earned.step, teams, conferences(m), year + 1, root.RBC27Schedule.distance);
      if (cache.offer) cache.offer.label = earned.step.label;
    } catch (error) { console.warn('[RBC27 conference moves] could not check the invite', error); }
    return cache.offer;
  }
  // The division a school joins: the smaller one, in a two-division league.
  function division(m, to) {
    var c = conference(m, to);
    if ((Number(c && c.gmldivisions) || 1) < 2) return 0;
    var count = [0, 0];
    teamMaps(m).forEach(function (t) { if (num(t, 'conference') === to) count[num(t, 'division') ? 1 : 0]++; });
    return count[1] < count[0] ? 1 : 0;
  }
  var D = root.RBC27CoachDecisions;
  if (D && D.add) D.add({id: 'conferenceMove', family: 'program', urgent: true,
    build: function (ctx, K) {
      var m = ctx.master;
      if (!on() || !dynasty(m) || ctx.week < 1 || ctx.week > 3) return null;
      var offer = invite(m);
      if (!offer) return null;
      var me = m.gmlmyteam, from = confName(m, offer.from), to = confName(m, offer.to);
      var where = offer.label === 'Power' ? 'a Power conference' : offer.label;
      return K.card('conferenceMove', 'MOVING UP', ['ACCEPT', 'NOT NOW'],
        [['JOIN ' + to, 'NEXT SEASON'], ['STAY IN ' + from]],
        'The ' + confName(m, offer.to, true) + ' wants ' + String(get(me, 'name') || 'you') +
        ', a step up to ' + where + '.\n\nPlay this season in the ' + from + ', then move up.' +
        (offer.rivals.length ? ' Your rivals stay on the schedule.' : ''),
        {offer: offer});
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master, me = m.gmlmyteam;
      if (!left || !exists(me) || pending(me)) return;
      var o = d.offer;
      store(me, moves(me).concat([{season: o.season, from: o.from, to: o.to, rivals: o.rivals, accepted: ctx.year}]));
      cache = {key: '', offer: null};
      // The answer box doesn't wrap: short lines (conference abbreviations).
      K.news(m, 'You accepted the ' + confName(m, o.to) + ' invite.\nOne more season in the ' + confName(m, o.from) +
        ',\nthen you move up.');
    }
  });

  // ---- The rollover --------------------------------------------------------
  // Moves that start this season change the team map before the schedule is
  // built. If the season then won't build, dynamic-schedule.js asks
  // 'schedule.membershipFailed': the schools go back and the move waits a year.
  function news(m, text) {
    try { root.gml_Script_s_add_news(m, m, 'CONFERENCE MOVE\n\n' + text); } catch (_) {}
  }
  var justMoved = [];
  R.modifiers('schedule.membership').add(OWNER, function (value, ctx) {
    var m = ctx && ctx.master, season = Number(ctx && ctx.season);
    justMoved = [];
    if (!dynasty(m) || !(season > 0)) return value;
    teamMaps(m).forEach(function (t) {
      var list = moves(t), mv = list.find(function (x) { return !x.applied; });
      if (!mv || Number(mv.season) > season || !conference(m, mv.to)) return;
      mv.from = num(t, 'conference');
      mv.division = num(t, 'division');
      mv.applied = true;
      mv.season = season;
      set(t, 'conference', mv.to);
      set(t, 'division', division(m, mv.to));
      store(t, list);
      justMoved.push(t);
      news(m, String(get(t, 'name') || 'A school') + ' joins the ' + confName(m, mv.to, true) + ' this season.');
    });
    return value;
  });
  R.modifiers('schedule.membershipFailed').add(OWNER, function (undone, ctx) {
    var m = ctx && ctx.master, season = Number(ctx && ctx.season);
    if (!justMoved.length) return undone;
    justMoved.forEach(function (t) {
      var list = moves(t), mv = list.find(function (x) { return x.applied && Number(x.season) === season; });
      if (!mv) return;
      set(t, 'conference', mv.from);
      set(t, 'division', mv.division || 0);
      mv.applied = false;
      mv.season = season + 1;
      store(t, list);
      news(m, String(get(t, 'name') || 'A school') + '\'s move to the ' + confName(m, mv.to, true) +
        ' waits a year: next season\'s schedule did not work with it.');
    });
    justMoved = [];
    return true;
  });
  R.modifiers('schedule.options').add(OWNER, function (opts, ctx) {
    var m = ctx && ctx.master, season = Number(ctx && ctx.season);
    if (!m || !(season > 0)) return opts;
    var extra = Core.options(allMoves(m), season);
    return extra ? Object.assign({}, opts, extra) : opts;
  });

  root.RBC27Realignment = {core: Core, invite: invite, moves: function (m) { return allMoves(m); },
    pending: function (m) { return exists(m && m.gmlmyteam) ? pending(m.gmlmyteam) : null; }};
})(typeof window !== 'undefined' ? window : null);
