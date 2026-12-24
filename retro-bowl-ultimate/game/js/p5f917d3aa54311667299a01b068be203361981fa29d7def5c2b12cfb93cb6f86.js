/* College coach decisions. Owns the pregame dilemma check, native-chain
 * pacing (a 24-man roster chains a second incident as often as a 12-man
 * one did, see chainCheck), the coach's postmatch interview and the rating
 * it reads (s_do_postmatch_dilemma, s_get_match_rating; plug-ins
 * 'dilemma.postmatch' and 'postmatch.rating'), and every dilemma answer
 * (s_dilemma_choice; plug-in 'dilemma.answer'), with custom effects. The
 * mixed rotation is an offline playtest.
 *
 * Mixed rotation (coachDecisionRotation): each week picks one card from
 *   1. follow-ups that are due (a promise three weeks on, a budget request),
 *      plus the dismissal and rivalry-visit cards, which can't wait;
 *   2. otherwise about a third of weeks the stock (native) card, and the
 *      stock card also fills any week where no new card fits;
 *   3. otherwise a new card, weighted by the team's situation (a losing
 *      streak brings the AD and the press, a winning one brings rumors and
 *      hype, late season brings portal pressure, early season the depth
 *      chart).
 * Cards come in families that share a cooldown, so three "give him the
 * ball" cards can't land in a row. A family can show again two weeks after
 * its last card; the touches family waits four.
 *
 * Other files add cards with RBC27CoachDecisions.add({...}) (see the
 * comment above add() for the fields) and use RBC27CoachDecisions.kit for
 * the effects every card shares: morale, XP, condition, fans, AD trust,
 * coach credits, recruiting hours, sitting a player, portal pressure,
 * follow-ups and win/loss bets with the AD. dynasty/decision-cards.js holds
 * the modern management deck.
 *
 * Job calls (the COACHING RUMORS card here and the deck's A BIGGER JOB
 * CALLS): one answer a season, about one named school on the hot seat.
 *   Take calls: a 4th application on the coach jobs screen and better odds
 *     at that school, but morale, AD trust and a smaller recruiting budget
 *     for the rest of the season. Stay anyway (no offer, or you turn them
 *     down) and the AD knows: less job security, and players already
 *     thinking about the portal lean further.
 *   Pledge to stay: morale (and AD trust on the interview card). Leave
 *     anyway and your next school starts you with less job security. */
(function (root) {
  'use strict';
  if (!root || !root.RBC27) return;
  var RBC27 = root.RBC27, OWNER = 'dynasty/dilemmas', KEY = 'rb_coach_decisions';
  // stockShare is the roll for a stock card in a week where one may show.
  // Stock never shows two weeks running, so .44 comes out near a third of
  // all weeks with the full deck (tests/decision-cards.test.cjs).
  var RULES = {promiseMorale: 12, brokenMorale: 10, prepXP: 8, mentorMorale: 12, projectXP: 55,
    mentorCost: 2, stayMorale: 4, marketMorale: 3, portalChange: .12, stockShare: .44,
    callOdds: .15, callTrust: 2, callRecruit: .15, shoppedSecurity: 8, shoppedUnrest: .10, brokeStart: 10};
  RBC27.knobs('New features (test)', [
    {key: 'coachDecisions', label: 'Coach decisions: role promises, mentoring, visits and job rumors', toggle: true, on: false},
    {key: 'creditShortMorale', label: 'Dilemmas: no credits to Defend costs that player\'s side of the ball, not all 24', toggle: true, on: false}
  ]);
  // Native: a card answer that costs more coach credits than you have sets
  // credits to 0 and takes 5-10 morale from EVERY roster player instead
  // (s_dilemma_choice; the leave-rescue cards excepted). With this on, in
  // college mode, only the player's own side of the ball (offense or
  // defense) loses shortMin-shortMax.
  var SHORT = {shortMin: 2, shortMax: 5};
  // Bye-week visits: the five stock bye-week cards with HOST VISITS paid
  // the old scholarship fund, which college saves no longer take, so the
  // native check skipped them every time. They show again, and HOST VISITS
  // adds recruiting hours to this week. Always on (Keegan, Dec 15: no debug
  // switch).
  var FUND = {fundraiserHours: 20};
  RBC27.feature({id: 'creditShortMorale', area: 'dynasty', name: 'Credit-short answers hit one side', default: false, online: 'off', tuning: SHORT});
  RBC27.feature({id: 'coachDecisions', area: 'dynasty', name: 'Coach Decisions', default: false, online: 'off', tuning: RULES});
  RBC27.feature({id: 'coachDecisionRotation', area: 'dynasty', name: 'Mixed Coach Decisions', default: true, online: 'off'});
  function rule(k) { return RBC27.value('coachDecisions', k) ?? RULES[k]; }

  var state = null, open = null;
  RBC27.saveFields.add(OWNER, {
    save: function (io) { io.string(KEY, state ? encodeURIComponent(JSON.stringify(state)) : ''); },
    load: function (io) {
      state = open = null;
      try {
        var saved = JSON.parse(decodeURIComponent(io.string(KEY, '') || 'null'));
        if (saved && saved.v === 1 && saved.used) state = saved;
      } catch (_) {}
    },
    fresh: function () { state = open = null; }
  });

  function active(m) {
    return !!(m && m.gmlco_mode && !m.rbHS && !m.gmlqb_mode &&
      !RBC27.modifiers('coaches.playerCareer').apply(false, m) && !(root.global && root.global.gmlexhibition) &&
      !RBC27.online() && (RBC27.on('coachDecisions') || RBC27.on('coachDecisionRotation')));
  }
  function get(map, key) { return root.ds_map_find_value(map, key); }
  function set(map, key, val) { root.ds_map_set(map, key, val); }
  function num(map, key) { return Number(get(map, key)) || 0; }
  function year(m) { return Number(m.gmlyear); }
  function week(m) { return Number(m.gmlweek); }
  function team(m) { return Number(m.gmlmyteam_id); }
  function current(m) { return state && state.year === year(m) && state.team === team(m); }
  function mixed() { return RBC27.on('coachDecisionRotation'); }
  function roster(m) {
    var list = [];
    for (var i = 0; i < root.ds_list_size(m.gmlroster); i++) {
      var p = root.ds_list_find_value(m.gmlroster, i);
      if (p && p !== -4 && root.ds_exists(p, 1)) list.push(p);
    }
    return list;
  }
  function ref(p) { return String(get(p, 'rb_dynasty_id') || ''); }
  function first(s) { return String(s || '').trim().split(/\s+/)[0].slice(0, 12); }
  function last(p) { return first(get(p, 'lname')) || 'Player'; }
  function ready(m, p) {
    return p && !get(p, 'rb_reserve') && !get(p, 'rb_benched') && !get(p, 'backup') &&
      !get(p, 'redshirt') && num(p, 'condition') > 0 &&
      (!root.gml_Script_s_player_benched || !root.gml_Script_s_player_benched(m, m, p));
  }
  function morale(p, delta) { set(p, 'attitude', Math.max(1, Math.min(100, (num(p, 'attitude') || 70) + delta))); }
  function xp(p, value) { set(p, 'xp_gain', num(p, 'xp_gain') + value); }
  // While an answer is applied, its news is collected and shown right away
  // (see the s_dilemma_choice hook), not queued for the hub after the game.
  var answering = null;
  function news(m, text) {
    if (answering) { answering.push(text); return; }
    root.gml_Script_s_add_news(m, m, 'COACH DECISIONS\n\n' + text);
  }
  function promiseTarget(m, receiver) {
    // Short quarters have fewer snaps. op_matchlength: -1 short, 0 standard, 1 or 3 long.
    var length = Number(m.gmlop_matchlength);
    return receiver ? (length === -1 ? 2 : length > 0 ? 5 : 4) :
      (length === -1 ? 4 : length > 0 ? 10 : 8);
  }

  function role(m, players, receiver) {
    var target = promiseTarget(m, receiver), unit = receiver ? 'targets' : 'carries';
    var eligible = players.filter(function (p) { return ref(p) && num(p, 'position') === (receiver ? 4 : 2) && ready(m, p); });
    if (!receiver) eligible = eligible.slice(0, 1);
    var athlete = eligible.find(function (p) {
      var games = num(p, 'season_games');
      return num(p, 'age') < 22 && games >= 2 &&
        num(p, receiver ? 'season_complete' : 'season_rush_attempts') < games * (receiver ? target - 1 : target);
    });
    if (!athlete) return null;
    return {
      id: receiver ? 'receiver' : 'role', title: receiver ? 'MORE TARGETS' : 'MORE CARRIES',
      labels: ['PROMISE', 'KEEP PLAN'], person: athlete, target: target, unit: unit, on: [athlete, null],
      effects: [[['spr_attitude', rule('promiseMorale')]], [['spr_xp', rule('prepXP')]]],
      message: last(athlete) + ' wants a bigger role.\n\nPromise him ' + target + ' ' + unit + ' this game. Keep it and he trusts you more. Miss it and he may look elsewhere.'
    };
  }
  function mentor(m, players) {
    if (!(Number(m.gmlcoach_credit) >= rule('mentorCost'))) return null;
    var senior = players.find(function (p) { return num(p, 'age') >= 21; });
    if (!senior) return null;
    var young = players.filter(function (p) { return num(p, 'age') <= 19 && num(p, 'age') >= 18 && !get(p, 'redshirt'); });
    young.sort(function (a, b) {
      return num(b, 'season_games') - num(a, 'season_games') || num(b, 'starrating') - num(a, 'starrating');
    });
    var regular = young.find(function (p) {
      return ready(m, p) && num(p, 'season_games') > 0 && num(p, 'attitude') <= 75;
    });
    if (!regular) return null;
    var project = young.slice().reverse().find(function (p) {
      return p !== regular && num(p, 'season_games') < num(regular, 'season_games');
    });
    if (!project) return null;
    return {
      id: 'mentor', title: 'VETERAN MENTOR', labels: ['BUILD TRUST', 'BUILD DEPTH'],
      players: [regular, project], on: [regular, project],
      effects: [[['spr_attitude', rule('mentorMorale')]], [['spr_credit', -rule('mentorCost')], ['spr_xp', rule('projectXP')]]],
      message: last(senior) + ' has time to mentor one player.\n\nHelp ' + last(regular) + ' get his confidence back, or develop ' + last(project) + ' for the future.'
    };
  }
  function rivalryVisit(m, fixture) {
    var R = root.RBC27Recruiting, C = root.RBC27RecruitCore, w = week(m);
    if (!R || !C || !R.active(m) || num(fixture, 'home_team') !== team(m) ||
        get(fixture, 'neutral_site') || !get(fixture, 'rivalry_name')) return null;
    var pool = R.pool(), options = C.options(R.options());
    if (!pool || pool.stage !== 'season' || pool.year !== year(m) || !options.book) return null;
    var u = pool.user, ticket = u.visitWk || {};
    var booked = (u.visits || []).filter(function (id) { return Number(ticket[id]) === w; }).length;
    if (booked !== options.visitsPerWeek - 1) return null;
    var homes = [w];
    // Only close races make this a choice: a recruit you already lead by a
    // mile, or one far out of reach, doesn't need the last slot.
    function closeCall(p) {
      var rival = (p.suitors || []).reduce(function (best, s) { return Math.max(best, Number(s[1]) || 0); }, 0);
      return Math.abs((Number(p.user) || 0) - rival) <= 15;
    }
    var candidates = pool.prospects.filter(function (p) {
      return p.board && p.status === 0 && (u.visits || []).indexOf(p.id) < 0 &&
        !C.canBook(pool, p, w, w, options, homes) && closeCall(p);
    });
    candidates.sort(function (a, b) { return b.stars - a.stars || b.user - a.user; });
    if (candidates.length < 2) return null;
    var needs = new Set(R.needs(m).filter(function (n) { return n.start || n.leaving; }).map(function (n) { return n.pos; }));
    var top = candidates[0];
    var other = candidates.slice(1).find(function (p) { return needs.has(p.pos) !== needs.has(top.pos); });
    var pair = [top, other || candidates[1]];
    function recruitName(p) { return first(String(p.name || '').split(/\s+/).pop()) || p.pos; }
    return {
      id: 'visit', title: 'ONE VISIT LEFT', labels: pair.map(recruitName).map(function (n) { return n.toUpperCase(); }),
      pool: pool, pair: pair, options: options, homes: homes,
      effects: pair.map(function (p) { return [['spr_star', p.stars]]; }),
      message: 'One visit slot is left for the rivalry game: ' + pair.map(function (p) { return p.pos + ' ' + recruitName(p); }).join(' or ') + '.\n\n' +
        pair.filter(function (p) { return needs.has(p.pos); }).map(function (p) { return recruitName(p) + ' fills a need. '; }).join('') +
        'The other can visit a later game.'
    };
  }
  // A bigger job that may open: a school above your prestige whose coach is
  // on the hot seat (the same list as League > NEWS > HOT SEAT). Rumors only
  // make sense when there is a seat to be rumored for.
  function biggerJob(m) {
    var C = root.RBC27Coaches, J = root.RBC27CoachJobs, me = m.gmlmyteam;
    if (!C || !C.seats || !J || !J.canApply || !m.gmlteamlist || !me || me === -4) return null;
    var records = {}, teams = {}, mine = num(me, 'rb_nil_prestige') || 50;
    for (var i = 0; i < root.ds_list_size(m.gmlteamlist); i++) {
      var t = root.ds_list_find_value(m.gmlteamlist, i);
      if (!t || t === -4 || !root.ds_exists(t, 1)) continue;
      var uid = num(t, 'uid');
      teams[uid] = t;
      records[uid] = {w: num(t, 'wins'), l: num(t, 'losses'), st: 0};
    }
    var hot = C.seats(m, records).filter(function (s) {
      var t = teams[s.uid];
      return t && !s.mine && s.uid !== team(m) && s.heat >= .5 && (num(t, 'rb_nil_prestige') || 50) >= mine + 5 && J.canApply(m, t);
    }).map(function (s) { return teams[s.uid]; });
    hot.sort(function (a, b) { return num(b, 'rb_nil_prestige') - num(a, 'rb_nil_prestige'); });
    return hot[0] || null;
  }
  // The school a job call is about: needs the coach jobs screen (from year
  // 2, when it opens), no answer yet this season, and a bigger school on
  // the hot seat. {uid, name} or null.
  function jobCall(m) {
    if (!RBC27.on('coachJobs') || year(m) < 2 || calls(m)) return null;
    var job = biggerJob(m), name = job && String(get(job, 'name') || '').trim().slice(0, 20);
    return name ? {uid: num(job, 'uid'), name: name} : null;
  }
  function rumor(m) {
    var t = m.gmlmyteam;
    if (!t || t === -4 || num(t, 'wins') < 6 || num(t, 'wins') < 2 * num(t, 'losses')) return null;
    var job = jobCall(m);
    if (!job) return null;
    return {
      id: 'rumor', title: 'COACHING RUMORS', labels: ['REASSURE', 'TAKE CALLS'], school: job.name, uid: job.uid,
      on: ['team', 'team'],
      effects: [[['spr_attitude', rule('stayMorale')]], [['AD', -rule('callTrust')], ['spr_attitude', -rule('marketMorale')]]],
      message: job.name + "'s coach is on the hot seat, and your name keeps coming up.\n\n" +
        'Take calls for an extra job application, but recruits will hear. Reassure the team and leaving later will follow you.'
    };
  }
  function select(m, fixture, season) {
    var w = week(m), used = season.used;
    // Let the schedule pick the rivalry opportunity. The other events have
    // separate windows and each can happen once per season when eligible.
    if (!used.visit) {
      var visit = rivalryVisit(m, fixture);
      if (visit) return visit;
    }
    if (w >= 4 && w <= 7 && !used.role) {
      var request = role(m, roster(m));
      if (request) return request;
    }
    if (w >= 6 && w <= 10 && !used.receiver) {
      var receiverRequest = role(m, roster(m), true);
      if (receiverRequest) return receiverRequest;
    }
    if (w >= 3 && w <= 8 && !used.mentor) {
      var mentoring = mentor(m, roster(m));
      if (mentoring) return mentoring;
    }
    return w >= 9 && !used.rumor ? rumor(m) : null;
  }
  function roll(m, key) {
    var value = ((Number(m.gmlschedule_seed) || 1) ^ Math.imul(year(m), 1597334677) ^
      Math.imul(week(m), 2246822519) ^ Math.imul(team(m), 2654435761)) >>> 0;
    for (var i = 0; i < key.length; i++) value = Math.imul(value ^ key.charCodeAt(i), 16777619);
    value = Math.imul(value ^ (value >>> 16), 0x85ebca6b);
    value = Math.imul(value ^ (value >>> 13), 0xc2b2ae35);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
  }
  function card(id, title, labels, effects, message, details) {
    return Object.assign({id: id, title: title, labels: labels, effects: effects, message: message}, details);
  }
  function gameAt(m, w) {
    var R = root.RBC27Recruiting;
    return R && R.gameOf && w > 0 ? R.gameOf(m, w) : null;
  }
  function trust(m, id, amount, gameResult) {
    var J = root.RBC27JobSecurity;
    return J && J.applyDecisionTrust ? J.applyDecisionTrust(m, id, amount, gameResult) : 0;
  }
  // This season's answer to a job call: {answer, uid, name} with answer
  // 'listening' (took calls), 'pledged', then 'stayed' or 'left' at the job
  // step; null before any answer. Saves from before job calls kept only
  // state.rumor ('pledged' / 'listening' / 'left').
  function calls(m) {
    if (!active(m) || !current(m)) return null;
    if (!state.calls && state.rumor) state.calls = {answer: state.rumor, uid: -1, name: ''};
    return state.calls || null;
  }
  function takeCalls(m, job) {
    if (!active(m) || !current(m) || calls(m)) return false;
    state.calls = {answer: 'listening', uid: Number(job && job.uid), name: String(job && job.name || '')};
    var t = trust(m, 'calls', -rule('callTrust'));
    news(m, 'You are taking calls. ' + (state.calls.name || 'Other schools') + ' will look hard at you.' +
      (t ? '\nAD trust ' + signed(t) + '. Recruits are hearing it.' : '\nRecruits are hearing it.'));
    return true;
  }
  function pledge(m, job) {
    if (!active(m) || !current(m) || calls(m)) return false;
    state.calls = {answer: 'pledged', uid: Number(job && job.uid), name: String(job && job.name || '')};
    return true;
  }
  function available(m, p) {
    return ref(p) && !get(p, 'rb_reserve') && !get(p, 'rb_benched') && !get(p, 'redshirt') &&
      num(p, 'condition') > 0 && (!root.gml_Script_s_player_benched || !root.gml_Script_s_player_benched(m, m, p));
  }
  // ---- Families, situation and the card registry --------------------------
  // Cards in one family share a cooldown: weeks after the family's last card
  // before any card of that family can show again (default 2).
  var FAMILY = {role: 'touches', receiver: 'touches', breakout: 'touches', mentor: 'touches',
    promiseAgain: 'touches', promiseUpset: 'touches', qb: 'qb', discipline: 'discipline', dismissal: 'discipline',
    donor: 'money', donorFavor: 'money', upset: 'momentum', ad: 'job', rumor: 'job', visit: 'recruiting',
    rest: 'energy', coordinator: 'staff', senior: 'event'};
  var COOLDOWN = {touches: 4};
  function familyOf(d) { return d.family || FAMILY[d.id] || d.id; }
  function cooled(m, d) {
    var last = state.family && state.family[familyOf(d)];
    return last == null || week(m) - last >= (COOLDOWN[familyOf(d)] || 2);
  }
  // What the season looks like going into this week. Cards read it to decide
  // whether they fit and how likely they are (weight).
  function situation(m, fixture) {
    var w = week(m), lastWeek = Number(m.gmllast_week_regular) || 12, games = [];
    for (var i = w - 1; i >= 1; i--) {
      var g = gameAt(m, i);
      if (g && g.played) games.push(g);
    }
    var streak = 0;
    for (var j = 0; j < games.length && !games[j].tie && !games[0].tie && games[j].win === games[0].win; j++) streak++;
    var wins = games.filter(function (g) { return g.win; }).length;
    var J = root.RBC27JobSecurity, seat = J && J.seat ? J.seat(m) : null, t = m.gmlmyteam;
    var rank = t && t !== -4 ? num(t, 'rank') : 0;
    return {week: w, lastWeek: lastWeek, phase: w <= 4 ? 'early' : w >= lastWeek - 3 ? 'late' : 'mid',
      games: games.length, wins: wins, losses: games.length - wins, pct: games.length ? wins / games.length : .5,
      last: games[0] || null, winStreak: games[0] && games[0].win ? streak : 0,
      loseStreak: games[0] && !games[0].win && !games[0].tie ? streak : 0,
      heat: seat ? Number(seat.heat) || 0 : 0, rank: rank, ranked: rank >= 1 && rank <= 25,
      rivalry: !!(fixture && get(fixture, 'rivalry_name')),
      home: !!fixture && Number(get(fixture, 'home_team')) === team(m) && !get(fixture, 'neutral_site')};
  }
  // Situation weights for the built-in cards. A registered card brings its own.
  var WEIGHT = {
    ad: function (s) { return 1 + 2 * s.heat + (s.loseStreak >= 2 ? 1 : 0); },
    rumor: function (s) { return 1 + Math.min(2, s.winStreak / 2); },
    qb: function (s) { return s.last && !s.last.win ? 1.5 : 1; },
    rest: function (s) { return s.phase === 'late' ? 1.5 : 1; },
    upset: function () { return 1.5; },
    donor: function () { return 1.5; }
  };
  function weightOf(d, sit) {
    var f = d.weight || WEIGHT[d.id], v = typeof f === 'function' ? Number(f(sit)) : 1;
    return v > 0 && isFinite(v) ? v : 0;
  }
  function pick(m, options, sit) {
    var weighted = options.map(function (d) { return {d: d, w: weightOf(d, sit)}; }).filter(function (x) { return x.w > 0; });
    var total = weighted.reduce(function (sum, x) { return sum + x.w; }, 0), r = roll(m, 'event') * total;
    for (var i = 0; i < weighted.length; i++) {
      r -= weighted[i].w;
      if (r < 0) return weighted[i].d;
    }
    return weighted.length ? weighted[weighted.length - 1].d : null;
  }

  // Registered cards (RBC27CoachDecisions.add). A definition:
  //   id        unique; also the key for once-a-season use
  //   family    cooldown group (see FAMILY)
  //   build(ctx, kit) -> a card from kit.card(...) or null when it doesn't fit.
  //             A card's effects are one list per answer for its EFFECT box
  //             (see effectRows); details.on ([left, right]: a player or
  //             coach map, 'team', or null) shows that player's card or the
  //             team MORALE box above the answer, like the native press
  //             interview. Keep numbers out of the message.
  //             ctx: {master, week, lastWeek, year, fixture, sit, players,
  //             previous (last week's game), data (this card's saved object
  //             for the season), follow (a follow-up's data)}
  //   apply(ctx, kit, card, left)  the answer; left = the first button
  //   weight(sit, ctx) -> how likely next to the other cards that fit (1)
  //   repeat    weeks before it may come back (default: once a season)
  //   followUp  true: only shown when kit.follow() queued it, ahead of
  //             everything else, within two weeks of the due week
  //   urgent    true: shown ahead of the weekly rotation whenever it fits
  //             (like the dismissal card); build() decides when it fits
  // Anything stored on the card object lives until the answer; anything that
  // must outlast a reload goes in ctx.data or a follow-up's data (plain JSON).
  var catalog = {};
  function register(def) {
    if (!def || !def.id || typeof def.build !== 'function' || typeof def.apply !== 'function') {
      console.warn('[RBC27 coach decisions] a card needs id, build and apply', def);
      return;
    }
    catalog[def.id] = def;
  }
  function context(m, fixture, sit, def, extra) {
    state.cards = state.cards || {};
    var data = def ? (state.cards[def.id] = state.cards[def.id] || {}) : null;
    return Object.assign({master: m, week: week(m), lastWeek: Number(m.gmllast_week_regular) || 12, year: year(m),
      fixture: fixture, sit: sit, players: roster(m), previous: gameAt(m, week(m) - 1), data: data}, extra);
  }
  function build(def, ctx) {
    try {
      var d = def.build(ctx, kit);
      if (!d) return null;
      d.id = def.id;
      d.family = d.family || def.family;
      d.def = def;
      if (ctx.follow) d.follow = ctx.follow;
      if (def.weight) d.weight = function (s) { return def.weight(s, ctx); };
      return d;
    } catch (error) {
      console.warn('[RBC27 coach decisions] card ' + def.id + ' could not be built', error);
      return null;
    }
  }
  // Follow-ups: a card queued by an earlier answer. Shown ahead of anything
  // else once due; dropped two weeks later if it never fit (byes, sims).
  function follow(m, id, weeks, data) {
    state.follow = (state.follow || []).filter(function (f) { return f.id !== id; });
    state.follow.push({id: id, due: week(m) + Math.max(1, Math.round(Number(weeks) || 1)), data: data || {}});
  }
  function nextFollowUp(m, fixture, sit) {
    var w = week(m), found = null;
    state.follow = (state.follow || []).filter(function (f) {
      if (found || w < f.due) return true;
      if (w > f.due + 2 || !catalog[f.id]) return false;
      found = build(catalog[f.id], context(m, fixture, sit, catalog[f.id], {follow: f.data}));
      return !found;
    });
    return found;
  }
  // A win/loss bet with the AD on one game (a guarantee, a target). Settled
  // at that week's rollover; a bye or an unplayed game drops it.
  function bet(m, id, w, win, loss, text) {
    state.bets = (state.bets || []).filter(function (b) { return b.id !== id; });
    state.bets.push({id: id, week: w, win: win, loss: loss, text: text || ''});
  }
  // Pressure toward (or away from) the transfer portal for one player, kept
  // for the season and read by recruiting.portalUnrest below. why is the
  // reason the portal screens show (portal-wants.js WHY).
  function pushUnrest(m, player, delta, why) {
    var id = typeof player === 'string' ? player : ref(player);
    if (!id || !delta) return;
    state.unrest = state.unrest || {};
    var u = state.unrest[id] || {d: 0, why: null};
    u.d = Math.round(Math.max(-.4, Math.min(.6, u.d + delta)) * 1000) / 1000;
    if (delta > 0 && why) u.why = why;
    state.unrest[id] = u;
  }
  // Extra recruiting hours this week (negative takes them away), counted in
  // the season budget too so the recruiting screen's totals agree.
  function bonusHours(m, n) {
    var R = root.RBC27Recruiting, pool = R && R.pool && R.pool();
    if (!pool || pool.stage !== 'season' || pool.year !== year(m) || !pool.user) return 0;
    var bank = Number(pool.user.bank) || 0, change = Math.max(-bank, Math.round(n));
    pool.user.bank = bank + change;
    state.bonusHours = (state.bonusHours || 0) + change;
    return change;
  }
  function signed(n) { return (n >= 0 ? '+' : '') + n; }
  var kit = {
    get: get, set: set, num: num, roster: roster, ref: ref, last: last, first: first, card: card, roll: roll,
    ready: ready, available: available, morale: morale, xp: xp, condition: condition, news: news,
    fans: changeFans, trust: trust, swapDepth: swapDepth, gameAt: gameAt, follow: follow, bet: bet,
    unrest: pushUnrest, hours: bonusHours, signed: signed, promiseTarget: promiseTarget,
    // Job calls (see the header): the school a call is about, this season's
    // answer, and the two answers.
    jobCall: jobCall, calls: calls, takeCalls: takeCalls, pledge: pledge,
    // Sit a player for this week's game (or week w): coachUnavailable below.
    sit: function (m, player, reason, w) { absent(m, player, reason, w); },
    find: function (m, id) { return roster(m).find(function (p) { return ref(p) === id; }) || null; },
    // A card's saved object for this season (the same one its ctx.data is),
    // for modifiers that read an answer later; null outside a dynasty season.
    data: function (m, id) {
      if (!active(m) || !current(m)) return null;
      state.cards = state.cards || {};
      return (state.cards[id] = state.cards[id] || {});
    },
    credits: function (m) { return Number(m.gmlcoach_credit) || 0; },
    spend: function (m, n) {
      if (!(Number(m.gmlcoach_credit) >= n)) return false;
      m.gmlcoach_credit -= n;
      return true;
    },
    pool: function (m) {
      var R = root.RBC27Recruiting, pool = R && R.pool && R.pool();
      return pool && pool.stage === 'season' && pool.year === year(m) ? pool : null;
    },
    // Your players most likely to enter the portal right now (THIS WEEK list).
    portalWatch: function (m) {
      var R = root.RBC27Recruiting;
      try { return R && R.portalWatch ? R.portalWatch(m) || [] : []; } catch (_) { return []; }
    }
  };

  function choices(m, fixture, sit) {
    var w = week(m), players = roster(m), used = state.used, options = [];
    var previous = gameAt(m, w - 1);
    function offer(id, build) { if (!used[id]) { var d = build(); if (d) options.push(d); } }
    function primary(id, minimum, maximum, build) { if (w >= minimum && w <= maximum) offer(id, build); }
    offer('visit', function () { return rivalryVisit(m, fixture); });
    primary('role', 4, 9, function () { return !pendingPromise(m) && role(m, players, false); });
    primary('receiver', 5, 11, function () { return !pendingPromise(m) && role(m, players, true); });
    primary('mentor', 3, 10, function () { return mentor(m, players); });
    if (w >= 9) offer('rumor', function () { return rumor(m); });
    if (previous && previous.played) offer('breakout', function () {
      var back = players.find(function (p) { return num(p, 'position') === 2 && ready(m, p) && ref(p); });
      if (!back || num(back, 'stat_rush_yards') < 100 || pendingPromise(m)) return null;
      var target = promiseTarget(m, false);
      return card('breakout', 'THE RUN GAME CLICKED', ['FEATURE HIM', 'KEEP THE PLAN'],
        [[['spr_attitude', rule('promiseMorale')]], [['spr_xp', rule('prepXP')]]],
        last(back) + ' ran for ' + num(back, 'stat_rush_yards') + ' yards last game.\n\nPromise him ' + target + ' carries this time, or keep the game plan.',
        {person: back, target: target, unit: 'carries', on: [back, null]});
    });
    if (previous && previous.played && previous.win && (previous.ranked || previous.rivalry)) {
      offer('upset', function () {
        return card('upset', 'AFTER THE BIG WIN', ['LIGHT PRACTICE', 'KEEP TRAINING'],
          [[['spr_nrg', 6]], [['spr_xp', 12]]],
          'The team beat ' + first(previous.opponent) + '.\n\nEase off this week to rest legs, or keep practicing hard.');
      });
      offer('donor', function () {
        // Read the season pool; never build one from an eligibility check.
        var R = root.RBC27Recruiting, pool = R && R.pool && R.pool();
        if (!pool || pool.stage !== 'season' || pool.year !== year(m)) return null;
        return card('donor', 'EXTRA BUDGET', ['RECRUITING', 'DEVELOPMENT'],
          [[['HRS', 24]], [['spr_xp', 18]]],
          'The school board approved extra funding. Use it for recruiting this week or for player development.\n\nThe board may ask for a favor later.');
      });
    }
    primary('qb', 4, 11, function () {
      var qbs = players.filter(function (p) { return num(p, 'position') === 1 && available(m, p); });
      var backup = qbs[1];
      if (!backup || num(backup, 'age') >= 22 || num(backup, 'attitude') > 75 || !root.ds_list_replace) return null;
      return card('qb', 'THE BACKUP QB WANTS IN', ['START BACKUP', 'KEEP STARTER'],
        [[['spr_attitude', 8]], [['spr_attitude', -8]]],
        last(backup) + ', your backup QB, wants a start.\n\nMake him QB1 and he is more likely to stay. Keep your starter and he may enter the portal.',
        {person: backup, starter: qbs[0], on: [backup, qbs[0]]});
    });
    primary('ad', 5, Number(m.gmllast_week_regular) - 3, function () {
      var J = root.RBC27JobSecurity, seat = J && J.seat && J.seat(m);
      // Only a warm seat: a coach the AD is happy with gets no ultimatum.
      if (!seat || seat.tenure < 2 || seat.heat < .35) return null;
      var games = 0;
      for (var i = w; i <= Number(m.gmllast_week_regular) && games < 3; i++) {
        var g = root.gml_Script_s_get_human_fixture_by_week(m, m, i);
        if (g && g !== -4 && root.ds_exists(g, 1)) games++;
      }
      if (games < 3) return null;
      return card('ad', 'THE AD WANTS ANSWERS', ['SET TARGET', 'SEASON REVIEW'],
        [[['AD', 2], ['AD', '+2/-6']], []],
        'The AD wants a turnaround: win 2 of your next 3 games.\n\nSet the target and the AD holds you to it. Or stick to your season goals.');
    });
    primary('rest', 3, 14, function () {
      var player = players.find(function (p) {
        return ready(m, p) && ref(p) && num(p, 'position') !== 1 && num(p, 'condition') <= 58;
      });
      if (!player) return null;
      return card('rest', 'PLAY OR RECOVER', ['REST ONE GAME', 'PLAY HIM'], [[['spr_nrg', 16], 'SITS'], []],
        last(player) + ' is worn down but cleared to play.\n\nRest him and he misses this game, or keep him in the lineup.', {person: player, on: [player, null]});
    });
    primary('discipline', 4, 12, function () {
      var player = players.find(function (p) {
        return ref(p) && ready(m, p) && [2, 3, 4, 6, 7, 8, 9].includes(num(p, 'position')) && num(p, 'attitude') <= 64;
      });
      if (!player || roll(m, 'discipline') >= .3) return null;
      return card('discipline', 'MISSED TEAM MEETING', ['SIT ONE GAME', 'FINAL WARNING'],
        [[['AD', 3], ['spr_attitude', -8]], []],
        last(player) + ' missed a required meeting.\n\nSuspend him for this game, or give him a final warning. A repeat can cost him his roster spot.',
        {person: player, on: [player, null]});
    });
    primary('coordinator', 9, Number(m.gmllast_week_regular), function () {
      var interview = Number(RBC27.modifiers('dilemmas.coordinatorInterviewChance').apply(.22, {master: m}));
      if (!m.gmlstafflist || Number(m.gmlcoach_credit) < 5 || roll(m, 'coordinator') >= interview ||
          typeof root.gml_Script_s_get_staff !== 'function') return null;
      var staff = [101, 102].map(function (role) { return root.gml_Script_s_get_staff(m, m, role); });
      var coach = staff.find(function (p) { return p && p !== -4 && root.ds_exists(p, 1) && num(p, 'contract') === 1; });
      if (!coach) return null;
      return card('coordinator', 'COORDINATOR INTERVIEW', ['EXTEND CONTRACT', 'LET THEM TALK'],
        [[['spr_credit', -5]], ['LEAVES']],
        last(coach) + ' has an expiring contract and an interview at another school.\n\nExtend him by a year, or let the deal run out.',
        {person: coach, on: [coach, null]});
    });
    if (state.warning && w >= state.warning.week + 3 && roll(m, 'dismissal') < .16) {
      offer('dismissal', function () {
        var player = players.find(function (p) { return ref(p) === state.warning.ref && num(p, 'attitude') <= 55; });
        if (!player || players.length <= 16 || !root.gml_Script_s_remove_player) return null;
        return card('dismissal', 'THE FINAL WARNING FAILED', ['DISMISS PLAYER', 'KEEP PLAYER'],
          [['CUT', ['spr_attitude', 4]], [['spr_attitude', -10], ['spr_fans', -12]]],
          last(player) + ' missed another team meeting after his final warning.\n\nDismissing him is permanent. Keeping him costs you with the AD.',
          {person: player, on: [player, 'team']});
      });
    }
    primary('senior', Number(m.gmllast_week_regular) - 3, Number(m.gmllast_week_regular), function () {
      if (Number(get(fixture, 'home_team')) !== team(m) ||
          !players.some(function (p) { return num(p, 'age') >= 22; })) return null;
      for (var i = w + 1; i <= Number(m.gmllast_week_regular); i++) {
        var g = root.gml_Script_s_get_human_fixture_by_week(m, m, i);
        if (g && g !== -4 && Number(get(g, 'home_team')) === team(m)) return null;
      }
      var seniors = players.filter(function (p) { return num(p, 'age') >= 22; })
        .sort(function (a, b) { return num(b, 'starrating') - num(a, 'starrating'); }).slice(0, 3).map(last);
      var named = seniors.length > 1 ? seniors.slice(0, -1).join(', ') + ' and ' + seniors[seniors.length - 1] : seniors[0];
      return card('senior', 'SENIOR DAY', ['HONOR SENIORS', 'DEVELOP YOUTH'], [[['spr_fans', 6]], [['spr_xp', 30]]],
        'Your final regular-season home game. ' + named + ' play their last one here.\n\nHonor the seniors, or give the freshmen and sophomores an extra session.');
    });
    // The old generic practice cards (extra session, training plan,
    // community day, captains' meeting) are gone: they had no person or
    // story behind them. Registered cards fill that space instead.
    Object.keys(catalog).forEach(function (id) {
      var def = catalog[id], seen = used[id];
      if (def.followUp || (seen && !(def.repeat && w - seen.week >= def.repeat))) return;
      var d = build(def, context(m, fixture, sit, def));
      if (d) options.push(d);
    });
    return {options: options};
  }
  function rotated(m, fixture, native) {
    var w = week(m), sit = situation(m, fixture);
    // A coordinator sees only cards about players on his side of the ball
    // (dynasty/coordinator-start.js answers 'dilemmas.allow'; card null is
    // the stock card). Follow-ups too.
    var allow = function (d) { return RBC27.modifiers('dilemmas.allow').apply(true, {master: m, card: d}) !== false; };
    var due = nextFollowUp(m, fixture, sit);
    if (due && allow(due)) return due;
    var deck = choices(m, fixture, sit);
    deck.options = deck.options.filter(allow);
    var urgent = deck.options.find(function (d) { return d.id === 'dismissal' || d.id === 'visit' || !!(d.def && d.def.urgent); });
    if (urgent) return urgent;
    var options = deck.options.filter(function (d) { return cooled(m, d) && weightOf(d, sit) > 0; });
    if (!options.length && roll(m, 'bye') < .18 && w - (state.lastDecision || 0) <= 1) return null;
    // Stock effects are still dispatched by the stock answer handler. It
    // gets about a third of the weeks, never two weeks running, and fills
    // any week where no new card fits.
    if (year(m) > 1 && state.nativeWeek !== w && w !== state.nativeWeek + 1 &&
        allow(null) && (!options.length || roll(m, 'source') < rule('stockShare'))) {
      if (native()) {
        state.nativeWeek = w;
        state.lastDecision = w;
        return true;
      }
      m.gmlprematch_dilemma_done = false;
    }
    return pick(m, options, sit);
  }
  // Fit body copy and choice labels in native game pixels. Treat single
  // line breaks in authored cards as soft wraps, and preserve paragraphs.
  function fitCopy(value, width, height, measure, lineHeight, maxLines) {
    var paragraphs = String(value).trim().replace(/\r/g, '').split(/\n\s*\n/);
    var lines = [];
    paragraphs.forEach(function (paragraph, index) {
      var line = '';
      paragraph.trim().split(/\s+/).forEach(function (word) {
        var next = line ? line + ' ' + word : word;
        if (line && measure(next) > width) {
          lines.push(line);
          line = word;
        } else line = next;
      });
      if (line) lines.push(line);
      if (index + 1 < paragraphs.length) lines.push('');
    });
    if (maxLines === 2 && lines.length > 2) {
      var words = lines.filter(Boolean).join(' ').split(' '), bestWidth = Infinity;
      for (var i = 1; i < words.length; i++) {
        var left = words.slice(0, i).join(' '), right = words.slice(i).join(' ');
        var rowWidth = Math.max(measure(left), measure(right));
        if (rowWidth < bestWidth) { bestWidth = rowWidth; lines = [left, right]; }
      }
    }
    var widest = Math.max(1, ...lines.map(measure));
    var totalY = Math.max(lineHeight, lines.reduce(function (h, line) { return h + lineHeight * (line ? 1 : .5); }, 0));
    return {lines: lines, scale: Math.min(1, width / widest, height / totalY), width: widest, height: totalY};
  }
  function dilemmaObjects(id) {
    return Object.values(root.GetWithArray(root.YYASSET_REF(id)) || {});
  }
  function nativeCopy(inst, other, value, width, height, maxLines) {
    var game = root.global, font = game.gmlfnt_small_flex;
    root.draw_set_font(font);
    var hd = game.gmlhd_fonts ? .25 : 1;
    var key = [value, font, hd, width, height, maxLines].join('|');
    if (inst.rbDilemmaCopy && inst.rbDilemmaCopy.key === key) return inst.rbDilemmaCopy;
    var measure = function (line) { return Number(root.gml_Script_string_hd_width(inst, other, line)) || 0; };
    var lineHeight = Math.max(8, Number(root.gml_Script_string_hd_height(inst, other, 'Ag')) || 0);
    var fit = fitCopy(value, width, height, measure, lineHeight, maxLines);
    fit.key = key;
    fit.lineHeight = lineHeight;
    fit.hd = hd;
    return inst.rbDilemmaCopy = fit;
  }
  function drawCopy(fit, x, y) {
    var row = fit.lineHeight * fit.scale, fy = y - fit.height * fit.scale / 2;
    var scale = fit.scale * fit.hd;
    fit.lines.forEach(function (line) {
      if (line) root.draw_text_transformed(x, fy + row / 2, line, scale, scale, 0);
      fy += row * (line ? 1 : .5);
    });
  }
  // The EFFECT box under each answer, drawn the way the native press
  // interview draws it (obj_smallbox), with room for a second row. A card
  // gives each answer a list of up to two effects:
  //   ['spr_xp', 10]   the native icon and a signed number (spr_credit,
  //                    spr_credit_rec, spr_nrg, spr_fans, spr_star unsigned)
  //   ['spr_attitude', 6]  a morale face, no number, as native shows it
  //                    (happy for a gain, unhappy for a loss)
  //   ['AD', 2]        a signed number and a short unit: AD trust, HRS
  //                    (recruiting hours); a string amount ('+4/-6') as is
  //   'MAY LEAVE'      a few plain words for what has no number
  // The old single form ['spr_xp', 10] still works. A zero amount shows
  // nothing.
  var MORALE_GAIN = 5, MORALE_LOSS = 2, ROW_GAP = 12;
  function effectRows(side) {
    if (!Array.isArray(side)) return [];
    var list = typeof side[0] === 'string' && /^spr_/.test(side[0]) && side.length === 2 && !Array.isArray(side[1]) ? [side] : side;
    return list.map(function (e) {
      if (typeof e === 'string') return e ? {text: e.toUpperCase()} : null;
      if (!Array.isArray(e) || e[1] == null || e[1] === 0 || e[1] === '') return null;
      var unit = String(e[0]), n = e[1];
      if (unit === 'spr_attitude') return {img: unit, face: n > 0 ? MORALE_GAIN : MORALE_LOSS};
      if (/^spr_/.test(unit)) return {img: unit, text: unit === 'spr_star' || typeof n !== 'number' ? String(n) : signed(n)};
      return {text: (typeof n === 'number' ? signed(n) : String(n)) + ' ' + unit.toUpperCase()};
    }).filter(Boolean).slice(0, 2);
  }
  function drawEffectRow(inst, other, row, cx, cy, room) {
    var game = root.global, hd = game.gmlhd_fonts ? .25 : 1;
    var sprite = row.img ? root.gml_Script_s_convert_string_to_sprite(inst, other, row.img) : -4;
    var spriteW = row.img ? Number(root.sprite_get_width(sprite)) || 0 : 0;
    var textW = row.text ? Number(root.gml_Script_string_hd_width(inst, other, row.text)) || 0 : 0;
    var scale = Math.min(1, room / Math.max(1, textW + (row.text && row.img ? 2 : 0) + spriteW));
    if (!row.text) {
      root.draw_sprite_ext(inst, sprite, row.face || 0, cx, cy, 1, 1, 0, inst.gmlimg_colour, 1);
      return;
    }
    // Native: the number centered left of the icon, two pixels apart.
    var half = row.img ? (textW * scale / 2 + 2 + spriteW / 2) / 2 : 0;
    root.draw_text_transformed(cx - half, cy, row.text, scale * hd, scale * hd, 0);
    if (row.img) root.draw_sprite_ext(inst, sprite, 0, cx + half, cy, 1, 1, 0, inst.gmlimg_colour, 1);
  }
  function installDilemmaLayout() {
    var objects = root.JSON_game && root.JSON_game.GMObjects;
    if (!objects || typeof root.gml_Script_s_create_dilemma !== 'function') return;
    function object(name) { return objects.find(function (ob) { return ob && ob.pName === name; }); }
    var message = object('obj_messagebox'), button = object('obj_button'), box = object('obj_smallbox');
    if (!message || !button || typeof message.DrawGUI !== 'function' || typeof button.DrawGUI !== 'function') return;
    var drawMessage = message.DrawGUI, drawButton = button.DrawGUI;
    message.DrawGUI = function (inst, other) {
      if (!inst.rbDilemmaBody) return drawMessage.apply(this, arguments);
      var fit = nativeCopy(inst, other, inst.gmltext, inst.rbDilemmaBody, 140);
      var w = Math.ceil(fit.width * fit.scale / 2) + 8, h = Math.ceil(fit.height * fit.scale / 2) + 8;
      var x = Number(inst.x), y = Number(inst.y);
      root.draw_set_halign(1);
      root.draw_set_valign(1);
      if (inst.gmldraw_box) {
        root.draw_set_color(16777215);
        root.draw_rectangle(x - w, y - h, x + w, y + h, false);
        root.draw_set_color(inst.gmlcolour);
        root.draw_rectangle(x - w + 2, y - h + 2, x + w - 2, y + h - 2, false);
      }
      if (inst.gmltext_shadow) {
        root.draw_set_color(0);
        drawCopy(fit, x - 1, y + 1);
      }
      root.draw_set_color(inst.gmltext_col);
      drawCopy(fit, x, y);
      root.draw_set_color(16777215);
    };
    button.DrawGUI = function (inst, other) {
      if (!inst.rbDilemmaButton || (inst.gmlimage && inst.gmlimage !== -4) || inst.gmlcustom_draw_gui !== -4)
        return drawButton.apply(this, arguments);
      var label = inst.gmltext;
      try {
        inst.gmltext = '';
        drawButton.apply(this, arguments);
      } finally { inst.gmltext = label; }
      var w = Number(inst.sprite_width), h = Number(inst.sprite_height), pressed = inst.gmlclicked || !inst.gmlactive;
      var fit = nativeCopy(inst, other, String(label).toUpperCase(), Math.max(1, w - 14), Math.max(1, h - 9), 2);
      root.draw_set_halign(1);
      root.draw_set_valign(1);
      root.draw_set_color(inst.gmlactive ? inst.gmlcolour_text : 4210752);
      drawCopy(fit, Number(inst.x) + w / 2 + (pressed ? -1 : 1), Number(inst.y) + h / 2 + (pressed ? 1 : -1));
      root.draw_set_color(16777215);
    };
    if (box && typeof box.DrawGUI === 'function') {
      var drawBox = box.DrawGUI;
      box.DrawGUI = function (inst, other) {
        var rows = inst.rbEffects;
        if (!rows) return drawBox.apply(this, arguments);
        // The native frame and EFFECT title, then the rows.
        var text = inst.gmltext, image = inst.gmlimage;
        try {
          inst.gmltext = '';
          inst.gmlimage = -4;
          drawBox.apply(this, arguments);
        } finally { inst.gmltext = text; inst.gmlimage = image; }
        var w = Number(inst.sprite_width), h = Number(inst.sprite_height);
        var cx = Number(inst.x) + w / 2, cy = Number(inst.y) + h / 2 - (rows.length - 1) * ROW_GAP / 2;
        root.draw_set_font(root.global.gmlfnt_small_flex);
        root.draw_set_halign(1);
        root.draw_set_valign(1);
        root.draw_set_color(16777215);
        rows.forEach(function (row, i) { drawEffectRow(inst, other, row, cx, cy + i * ROW_GAP, w - 8); });
      };
    }
    RBC27.hook('s_create_dilemma', OWNER, function (native) {
      return function () {
        var messages = new Set(dilemmaObjects(0x50)), buttons = new Set(dilemmaObjects(0x2a)), boxes = new Set(dilemmaObjects(EFFECT_BOX));
        var result = native.apply(this, arguments);
        fundraiserLabel(arguments[2], dilemmaObjects(EFFECT_BOX).filter(function (b) { return !boxes.has(b); }));
        dilemmaObjects(0x50).forEach(function (inst) {
          if (!messages.has(inst)) inst.rbDilemmaBody = 244;
        });
        dilemmaObjects(0x2a).forEach(function (inst) {
          if (!buttons.has(inst)) inst.rbDilemmaButton = true;
        });
        return result;
      };
    });
  }
  // The stock bye-week visit EFFECT box showed the old scholarship
  // fund money ($20k). With the recruiting revamp the answer pays hours
  // (fundraiser() below), so the box says so.
  function fundraiserLabel(map, boxes) {
    var m = RBC27.master();
    if (!boxes.length || !fundraiserOn(m) || !map || map === -4 || !root.ds_exists(map, 1)) return;
    boxes.forEach(function (box) {
      if (get(map, 'cost_img' + (side(box) + 1)) === 'spr_credit_rec') box.rbEffects = effectRows([['HRS', FUND.fundraiserHours]]);
    });
  }
  installDilemmaLayout();
  // A side's subject above its EFFECT box, as on the native interview: a
  // player's (or coach's) card, or the team MORALE box. d.on = [left, right],
  // each a player map, 'team' or null.
  var EFFECT_BOX = 0x45, PROFILE = 0x32, TEAM_MORALE = 0x42;
  function side(inst) { return Number(inst.x) < 240 ? 0 : 1; }
  function show(m, other, decision) {
    var map = root.ds_map_create(), before = {};
    [EFFECT_BOX, PROFILE, TEAM_MORALE].forEach(function (id) { before[id] = new Set(dilemmaObjects(id)); });
    function created(id) { return dilemmaObjects(id).filter(function (inst) { return !before[id].has(inst); }); }
    var rows = decision.labels.map(function (label, i) { return effectRows(decision.effects && decision.effects[i]); });
    var on = decision.on || [];
    try {
      set(map, 'title', decision.title);
      set(map, 'msg', decision.message);
      decision.labels.forEach(function (label, i) {
        var slot = i + 1, icon = rows[i].find(function (r) { return r.img; });
        set(map, 'btn_txt' + slot, label);
        set(map, 'cost_amt' + slot, 0);
        set(map, 'cost_img' + slot, icon ? icon.img : 'spr_xp');
        set(map, 'cost_typ' + slot, '');
        set(map, 'effect_on' + slot, '');
      });
      root.gml_Script_s_create_dilemma(m, other, map);
      created(EFFECT_BOX).forEach(function (box) {
        box.rbEffects = rows[side(box)];
        if (decision.hideEmptyEffects && !box.rbEffects.length) box.visible = false;
      });
      created(PROFILE).forEach(function (card) {
        var who = on[side(card)];
        if (who && who !== 'team' && who !== -4 && root.ds_exists(who, 1)) {
          card.gmlpmap = who;
          card.gmlactive = false;
        }
      });
      created(TEAM_MORALE).forEach(function (box) { box.visible = on[side(box)] === 'team'; });
    } finally { root.ds_map_destroy(map); }
  }
  // Direct calls and chained stock incidents can bypass the college check.
  // Career writes its own card through dilemma.playerPrematch instead.
  if (typeof root.gml_Script_s_do_prematch_dilemma === 'function') {
    RBC27.hook('s_do_prematch_dilemma', OWNER, function (native) {
      return function () {
        if (root.RBC27Career?.signedPlayer?.(RBC27.master())) return false;
        return native.apply(this, arguments);
      };
    });
  }
  RBC27.hook('s_college_dilemma_check', OWNER, function (native) {
    return function (inst, other) {
      var m = RBC27.master();
      if (RBC27.modifiers('coaches.playerCareer').apply(false, m)) {
        return RBC27.modifiers('dilemma.playerPrematch').apply(false, m);
      }
      if (!active(m)) return native.apply(this, arguments);
      if (m.gmlprematch_dilemma_done || week(m) > Number(m.gmllast_week_regular)) return false;
      if (open && open.master === m && open.week === week(m)) return true;
      var fixture = root.gml_Script_s_get_human_fixture_by_week(m, other, week(m));
      if (!fixture || fixture === -4 || !root.ds_exists(fixture, 1)) return false;
      if (!current(m)) state = {v: 1, year: year(m), team: team(m), used: {}, seenWeek: 0};
      if (state.seenWeek === week(m)) return false;
      try {
        var decision = mixed() ? rotated(m, fixture, function () { return native.call(this, inst, other); }.bind(this)) :
          select(m, fixture, state);
        if (decision === true) return true;
        if (!decision) return false;
        show(m, other, decision);
        open = {master: m, week: week(m), decision: decision};
        // Count the card as seen now, not only when it is answered. If the
        // answer never reaches the hook below (a reload, or the stock handler
        // taking it), the same card must not come back next week.
        state.used[decision.id] = {week: week(m), choice: null};
        state.shown = {week: week(m), id: decision.id};
        state.family = state.family || {};
        state.family[familyOf(decision)] = week(m);
        state.seenWeek = week(m);
        if (mixed()) state.lastDecision = week(m);
        return true;
      } catch (error) {
        console.warn('[RBC27 coach decisions] could not open dilemma', error);
        return native.apply(this, arguments);
      }
    };
  });
  // Native chain: after a card closes (s_dilemma_end), the first check of
  // the week opens a second pregame incident when irandom(20) < roster size
  // - 2, and the second check opens a third 5% of the time. The chained
  // card skips the year-one and 2-in-3 gates. Retro Bowl College rosters
  // held 12 players (10 of 21 rolls, about 48%); at RBC27's 24 the roll
  // always passes, so every card brought a second incident. Larger rosters
  // roll as a 12-man one. QB mode keeps the native roll.
  var NATIVE_ROSTER = 12;

  // The coach's postmatch press interview (s_do_postmatch_dilemma) picks a
  // random starter and reads his match rating: above 7 praise, below 4 a
  // "poor play" question. Plug-ins:
  //   RBC27.modifiers('dilemma.postmatch')  (handled, {master}) -> true when
  //     a file ran its own interview (career/career-week.js: the QB's press
  //     conference); the native one is then skipped.
  //   RBC27.modifiers('postmatch.player')   (ok, {master, player}) -> false
  //     to keep a player out of the interview (dynasty/coordinator-start.js:
  //     a coordinator is asked only about their side). Another starter is
  //     drawn; with none allowed there is no interview.
  //   RBC27.modifiers('postmatch.rating')   (rating, {master, player}) ->
  //     the rating that interview reads (dynasty/morale-roles.js rates by
  //     role on 24-man rosters). s_get_match_rating is rescaled only while
  //     the native interview runs; XP, awards and stat screens read the
  //     native number.
  var postmatchRating = RBC27.modifiers('postmatch.rating'), interview = null;
  RBC27.hook('s_get_match_rating', OWNER, function (native) {
    return function (inst, other, p) {
      var r = native.apply(this, arguments);
      if (!interview) return r;
      var v = Number(postmatchRating.apply(r, {master: interview, player: p}));
      return Number.isFinite(v) ? v : r;
    };
  });
  var postmatchPlayer = RBC27.modifiers('postmatch.player');
  RBC27.hook('s_get_random_player', OWNER, function (native) {
    return function (inst, other, any) {
      var p = native.apply(this, arguments);
      if (!interview || any) return p;
      for (var tries = 0; tries < 30; tries++) {
        if (p === -4 || p == null || postmatchPlayer.apply(true, {master: interview, player: p}) !== false) return p;
        p = native.apply(this, arguments);
      }
      return -4;
    };
  });
  RBC27.hook('s_do_postmatch_dilemma', OWNER, function (native) {
    return function (inst, other) {
      var m = RBC27.master();
      if (RBC27.modifiers('dilemma.postmatch').apply(false, {master: m})) return;
      if (root.RBC27Career?.signedPlayer?.(m)) return root.gml_Script_s_play(m, m, 1);
      interview = m;
      try { return native.apply(this, arguments); } finally { interview = null; }
    };
  });
  function chainCheck(m, inst, other) {
    m.gmlprofile_back_to = -1;
    // The chained incident is a stock card about any player, so a
    // coordinator (no stock cards, see 'dilemmas.allow') never gets one.
    if (RBC27.modifiers('dilemmas.allow').apply(true, {master: m, card: null}) === false) return false;
    if (!root.gml_Script_s_is_co_mode(inst, other) || !(Number(m.gmlstage) === 2 || Number(m.gmlstage) === 1)) {
      root.gml_Script_slog(inst, other, 's_dilemma_college_check_chained ignored');
      return false;
    }
    m.gmlprematch_dilemma_shown_count = (Number(m.gmlprematch_dilemma_shown_count) || 0) + 1;
    var count = m.gmlprematch_dilemma_shown_count;
    root.gml_Script_slog(inst, other, 's_dilemma_college_check_chained - Checking for chained dilemma. count:' + count);
    if ((count === 1 && root.irandom(20) < NATIVE_ROSTER - 2) || (count === 2 && root.random_range(0, 1) < 0.05)) {
      root.gml_Script_s_msg_clear(inst, other);
      root.gml_Script_s_do_prematch_dilemma(inst, other, true);
      return true;
    }
    return false;
  }
  if (typeof root.gml_Script_s_dilemma_college_check_chained === 'function') {
    RBC27.hook('s_dilemma_college_check_chained', OWNER, function (native) {
      return function (inst, other) {
        var m = RBC27.master();
        if (root.RBC27Career?.signedPlayer?.(m)) return false;
        if (active(m) && mixed() && current(m) && state.nativeWeek === week(m)) return false;
        if (active(m) && current(m) && state.resultWeek === week(m)) return false;
        if (m && !m.gmlqb_mode && m.gmlroster && root.ds_list_size(m.gmlroster) > NATIVE_ROSTER)
          return chainCheck(m, inst, other);
        return native.apply(this, arguments);
      };
    });
  }

  function changeFans(m, delta) {
    m.gmlfans = Math.max(0, Math.min(100, (Number(m.gmlfans) || 0) + delta));
  }
  function condition(p, delta) {
    var value = num(p, 'condition');
    if (value > 0) set(p, 'condition', Math.min(100, value + delta));
  }
  function swapDepth(m, a, b) {
    var players = roster(m), aIndex = -1, bIndex = -1;
    if (!players.includes(a) || !players.includes(b)) return false;
    for (var i = 0; i < root.ds_list_size(m.gmlroster); i++) {
      var p = root.ds_list_find_value(m.gmlroster, i);
      if (p === a) aIndex = i;
      if (p === b) bIndex = i;
    }
    if (aIndex < 0 || bIndex < 0) return false;
    root.ds_list_replace(m.gmlroster, aIndex, b);
    root.ds_list_replace(m.gmlroster, bIndex, a);
    if (root.gml_Script_s_tag_backups_internal) root.gml_Script_s_tag_backups_internal(m, m, m.gmlroster);
    return true;
  }
  // Sit a player for one game: this week's unless w names a later week.
  // Older saves kept a single state.absence; it is still read below.
  function absent(m, player, reason, w) {
    var at = w || week(m);
    state.absences = (state.absences || []).filter(function (a) { return a.ref !== ref(player) || a.week !== at; });
    state.absences.push({ref: ref(player), week: at, reason: reason});
    if (at === week(m) && root.gml_Script_s_tag_backups_internal) root.gml_Script_s_tag_backups_internal(m, m, m.gmlroster);
  }
  function absenceOf(m, p) {
    var w = week(m), id = ref(p);
    if (state.absence && state.absence.week === w && state.absence.ref === id) return state.absence;
    return (state.absences || []).find(function (a) { return a.week === w && a.ref === id; }) || null;
  }
  function recordPortalResult(player, result, unit) {
    state.roleResults = state.roleResults || {};
    state.roleResults[ref(player)] = {ref: ref(player), result: result, unit: unit};
  }
  function applyRotation(m, d, left) {
    var players = roster(m), player = d.person, who = player && last(player), credit;
    switch (d.id) {
      case 'upset':
        if (left) players.forEach(function (p) { condition(p, 6); });
        else players.forEach(function (p) { xp(p, 12); });
        break;
      case 'donor':
        if (left) {
          var pool = root.RBC27Recruiting.pool();
          if (pool && pool.stage === 'season') {
            state.donorHours = 24;
            pool.user.bank = (Number(pool.user.bank) || 0) + state.donorHours;
            news(m, 'The board approved 24 more recruiting hours this week.');
            // The board follows up in three weeks.
            follow(m, 'donorFavor', 3, {});
          }
        } else players.forEach(function (p) { xp(p, 18); });
        break;
      case 'qb':
        if (left && swapDepth(m, d.starter, player)) {
          state.qbStart = {ref: ref(player), week: week(m)};
          morale(player, 8);
          news(m, who + ' moved to QB1 for the next game.');
        } else if (!left) {
          morale(player, -8);
          recordPortalResult(player, 'broken', 'start');
          news(m, who + ' remains QB2. He is more likely to consider the portal.');
        }
        break;
      case 'ad':
        if (left) {
          state.adPromise = {week: week(m), games: 0, wins: 0, last: 0};
          credit = trust(m, 'turnaround-open', 2);
          news(m, 'The AD wants two wins in the next three games. AD trust ' + (credit >= 0 ? '+' : '') + credit + '.');
        }
        break;
      case 'rest':
        if (left) {
          absent(m, player, 'RESTING');
          condition(player, 16);
          news(m, who + ' will sit this game to recover.');
        }
        break;
      case 'discipline':
        if (left) {
          absent(m, player, 'SUSPENDED');
          morale(player, -8);
          credit = trust(m, 'suspension', 3);
          news(m, who + ' is suspended for this game. AD trust +' + credit + '.');
        } else {
          state.warning = {ref: ref(player), week: week(m)};
          news(m, who + ' received a final warning and remains available.');
        }
        break;
      case 'coordinator':
        if (left && Number(m.gmlcoach_credit) >= 5 && num(player, 'contract') === 1) {
          m.gmlcoach_credit -= 5;
          set(player, 'contract', 2);
          news(m, who + ' signed a one-year extension.');
        } else if (!left && root.RBC27Coaches && root.RBC27Coaches.coordinatorLeaves) {
          // With coordinator jobs on, he takes a real opening in the carousel.
          root.RBC27Coaches.coordinatorLeaves(m, player);
        }
        break;
      case 'dismissal':
        state.warning = null;
        if (left) {
          root.gml_Script_s_remove_player(m, m, player, 'cut', '');
          roster(m).forEach(function (p) { morale(p, 4); });
          news(m, who + ' was dismissed from the team. Team morale rose.');
        } else {
          players.forEach(function (p) { morale(p, -10); });
          changeFans(m, -12);
          credit = trust(m, 'dismissal-keep', -4);
          news(m, who + ' stayed. Team morale and fans dropped. AD trust ' + credit + '.');
        }
        break;
      case 'senior':
        if (left) changeFans(m, 6);
        else players.filter(function (p) { return num(p, 'age') <= 19; }).forEach(function (p) { xp(p, 30); });
        break;
      case 'focus':
        players.forEach(function (p) {
          if (left) morale(p, 3);
          else if (num(p, 'position') <= 5) xp(p, 12);
        });
        break;
      case 'recovery':
        players.forEach(function (p) {
          if (left) condition(p, 4);
          else if ([6, 7, 8, 9].includes(num(p, 'position'))) xp(p, 12);
        });
        break;
      case 'community':
        if (left) changeFans(m, 4);
        else players.filter(function (p) { return num(p, 'age') <= 19; }).forEach(function (p) { xp(p, 18); });
        break;
      case 'captainPrep':
        players.forEach(function (p) {
          if (left && num(p, 'age') <= 19) morale(p, 3);
          if (!left && num(p, 'age') >= 21) xp(p, 18);
        });
        break;
    }
  }
  function apply(m, d, left) {
    switch (d.id) {
      case 'role': case 'receiver': case 'breakout':
        if (left) {
          state.promise = {week: week(m), ref: ref(d.person), name: last(d.person), target: d.target, unit: d.unit, result: 'pending'};
        } else {
          root.gml_Script_s_add_xp_gain_all(m, m, rule('prepXP'), true);
        }
        break;
      case 'mentor':
        if (left) morale(d.players[0], rule('mentorMorale'));
        else if (Number(m.gmlcoach_credit) >= rule('mentorCost')) {
          m.gmlcoach_credit -= rule('mentorCost');
          xp(d.players[1], rule('projectXP'));
        }
        break;
      case 'visit':
        var index = left ? 0 : 1;
        if (root.RBC27Recruiting.pool() === d.pool) {
          root.RBC27RecruitCore.book(d.pool, d.pair[index], week(m), week(m), d.options, d.homes);
        }
        break;
      case 'rumor':
        var job = {uid: d.uid, name: d.school};
        if (left ? pledge(m, job) : takeCalls(m, job))
          roster(m).forEach(function (p) { morale(p, left ? rule('stayMorale') : -rule('marketMorale')); });
        break;
      default:
        if (d.def) d.def.apply(context(m, null, null, d.def, {follow: d.follow}), kit, d, left);
        else applyRotation(m, d, left);
    }
  }
  function shortValue(k) { var v = RBC27.value('creditShortMorale', k); return v == null ? SHORT[k] : v; }
  // The native short-of-credits branch with the morale hit on one side of
  // the ball. Returns true when it handled the answer.
  function creditShort(m, inst, answer) {
    if (!m || !m.gmlco_mode || m.gmlqb_mode || m.rbHS || (root.global && root.global.gmlexhibition) ||
        RBC27.online() || !RBC27.on('creditShortMorale')) return false;
    var map = m.gmlmap_dilemma, btn = String(answer);
    if (!map || !root.ds_exists(map, 1) || get(map, 'cost_img' + btn) !== 'spr_credit') return false;
    var key = String(get(map, 'msg_key') || '');
    if (key.indexOf('leaverescue') >= 0) return false;
    if ((Number(m.gmlcoach_credit) || 0) + (Number(get(map, 'cost_amt' + btn)) || 0) >= 0) return false;
    var player = m.gmlplayer_profile, players = roster(m);
    if (!players.includes(player)) return false; // a coach's question: native
    var offense = !!root.gml_Script_s_is_offensive_player(m, m, player);
    var lo = Math.round(shortValue('shortMin')), hi = Math.max(lo, Math.round(shortValue('shortMax')));
    if (key.indexOf('party') >= 0) root.gml_Script_s_clear_party_meter(m, inst, player);
    m.gmlcoach_credit = 0;
    var before = root.gml_Script_s_get_morale(m, inst);
    players.forEach(function (p) {
      if (!!root.gml_Script_s_is_offensive_player(m, m, p) !== offense) return;
      set(p, 'attitude', Math.max(1, Math.min(100, num(p, 'attitude') - root.irandom_range(lo, hi))));
    });
    root.gml_Script_s_meter_change(m, inst, 4, before, -4, '');
    return true;
  }
  // Bye-week visits (fundraiserHours): college only, offline.
  function fundraiserOn(m) {
    return !!(m && m.gmlco_mode && !m.rbHS && !m.gmlqb_mode &&
      !RBC27.modifiers('coaches.playerCareer').apply(false, m) && !RBC27.online() &&
      root.RBC27Recruiting && root.RBC27Recruiting.pool);
  }
  RBC27.hook('s_reject_dilemma_not_enough_RC', OWNER, function (native) {
    return function (inst, other) {
      if (fundraiserOn(RBC27.master())) return false;
      return native.apply(this, arguments);
    };
  });
  function fundraiser(m, inst, answer) {
    if (!fundraiserOn(m)) return false;
    var map = m.gmlmap_dilemma, btn = String(answer);
    if (!map || !root.ds_exists(map, 1) || get(map, 'cost_img' + btn) !== 'spr_credit_rec') return false;
    if (!current(m)) state = {v: 1, year: year(m), team: team(m), used: {}, seenWeek: 0};
    var got = bonusHours(m, FUND.fundraiserHours);
    if (got <= 0) return false;
    root.gml_Script_s_create_message(m, m, '', 'Hosting visits gave you ' + got + ' more recruiting hours this week.',
      root.gml_Script_s_str(m, m, 'ui_Continue'), '', (typeof kgml_Script_s_dilemma_end !== 'undefined' ? kgml_Script_s_dilemma_end : -4), -1, root.global.gmlc_background, 1);
    return true;
  }
  // Native buttons clear the popup before dispatching this function. Native
  // dilemmas still use their original effects when we have no pending choice.
  // RBC27.modifiers('dilemma.answer') (handled, {master, answer}) -> true
  // when a file took the answer itself (career/career-week.js: career cards);
  // it runs before anything else here.
  RBC27.hook('s_dilemma_choice', OWNER, function (native) {
    return function (inst, other, answer) {
      var m = RBC27.master(), pending = open;
      if (RBC27.modifiers('dilemma.answer').apply(false, {master: m, answer: answer})) return;
      if ((!pending || pending.master !== m) && fundraiser(m, inst, answer)) return;
      if ((!pending || pending.master !== m) && creditShort(m, inst, answer)) return;
      if (!pending || pending.master !== m || pending.week !== week(m) || !current(m)) {
        if (active(m) && current(m) && state.shown && state.shown.week === week(m) && state.nativeWeek !== week(m)) {
          console.warn('[RBC27 coach decisions] the answer to ' + state.shown.id + ' went to the stock handler', {
            open: !!pending, sameMaster: !!pending && pending.master === m, openWeek: pending && pending.week, week: week(m)});
        }
        return native.apply(this, arguments);
      }
      open = null;
      state.shown = null;
      state.used[pending.decision.id] = {week: week(m), choice: pending.decision.labels[Number(answer) === 1 ? 0 : 1]};
      state.seenWeek = week(m);
      if (mixed()) state.lastDecision = week(m);
      m.gmlprematch_dilemma_done = true;
      // A coach card closes straight into the game, not through
      // s_dilemma_end, so count it as the week's card here. Otherwise the
      // postmatch interview's chain check sees no card yet and rolls a
      // second incident as if it were the first.
      m.gmlprematch_dilemma_shown_count = (Number(m.gmlprematch_dilemma_shown_count) || 0) + 1;
      var told = [];
      answering = told;
      try { apply(m, pending.decision, Number(answer) === 1); }
      catch (error) { console.warn('[RBC27 coach decisions] could not apply choice', error); }
      finally { answering = null; }
      root.gml_Script_s_savegame(m, other);
      if (!told.length) return root.gml_Script_s_play(m, other, 1);
      // The answer's result now, before the game. Continue goes through
      // s_dilemma_end to the game; resultWeek keeps it from rolling a
      // chained incident.
      state.resultWeek = week(m);
      root.gml_Script_s_create_message(m, m, '', told.join('\n\n'), root.gml_Script_s_str(m, m, 'ui_Continue'), '',
        (typeof kgml_Script_s_dilemma_end !== 'undefined' ? kgml_Script_s_dilemma_end : -4), -1, root.global.gmlc_background, 1);
    };
  });

  function pendingPromise(m) {
    var p = current(m) && state.promise;
    return p && p.result === 'pending' && p.week === week(m) ? p : null;
  }
  // Manual passes have no selected receiver ID. Estimate the intended catch
  // point using the native release velocity and gravity. Ignore throwaways
  // and overlapping routes, then give completed passes to the actual catcher.
  function passIntent(ball, receivers) {
    var speed = Number(ball.gmlvelocity), vz = Number(ball.gmlzvel), h = Number(ball.gmlheight);
    var angle = Number(ball.gmldirec) * Math.PI / 180;
    if (speed <= 0 || ![speed, vz, h, angle].every(Number.isFinite)) return null;
    var frames = 0, distance = 0;
    do {
      frames++; speed *= .986; distance += speed; vz -= .08; h += vz;
    } while (frames < 100 && (vz > 0 || h > 18));
    var x = ball.x + Math.cos(angle) * distance, y = ball.y + Math.sin(angle) * distance;
    if (frames >= 100 || y < 128 || y > 472 || x < 100 || x > 2500) return null;
    var lead = Math.min(frames, 14);
    var scores = receivers.map(function (r) {
      return {player: r, gap: Math.hypot(r.x + (Number(r.hspeed) || 0) * lead - x, r.y + (Number(r.vspeed) || 0) * lead - y)};
    }).filter(function (r) { return r.gap <= 90; }).sort(function (a, b) { return a.gap - b.gap; });
    return scores.length && (!scores[1] || scores[1].gap - scores[0].gap >= 18) ? scores[0].player : null;
  }
  var targetCount = null;
  RBC27.modifiers('pass.released').add(OWNER, function (result, ctx) {
    var m = RBC27.master(), p = m && active(m) && pendingPromise(m), cont = RBC27.controller(), ball = ctx.ball;
    if (!p || p.unit !== 'targets' || !cont || !ball || Number(ball.gmlstate) !== 3 || m.gmlgamepractice ||
        Number(cont.gmldown) > 4 || cont.gmlrunning_play || Number(cont.gmlpossession) !== Number(cont.gmlhuman_team)) return;
    if (!targetCount || targetCount.promise !== p || targetCount.cont !== cont) targetCount = {promise: p, cont: cont, count: 0};
    var receivers = Object.values(root.GetWithArray(root.YYASSET_REF(0x0000006c))).filter(function (r) {
      return r && !r.gmldead && !r.gmlte_blocking && Number(r.gmlposition) >= 2 && Number(r.gmlposition) <= 4;
    });
    var intended = passIntent(ball, receivers);
    var credited = intended && intended.gmlpmap != null && intended.gmlpmap !== -4 && ref(intended.gmlpmap) === p.ref ? 1 : 0;
    targetCount.count += credited;
    targetCount.flight = {ball: ball, receivers: receivers, credited: credited};
  });
  RBC27.modifiers('play.resolved').add(OWNER, function (result, ctx) {
    var flight = targetCount && targetCount.flight, holder = ctx.holder;
    if (!flight || ctx.cont !== targetCount.cont || ctx.ball !== flight.ball || !flight.receivers.includes(holder)) return;
    var caught = holder.gmlpmap != null && holder.gmlpmap !== -4 && ref(holder.gmlpmap) === targetCount.promise.ref ? 1 : 0;
    targetCount.count += caught - flight.credited;
    targetCount.flight = null;
  });
  function settle(m, played) {
    var promise = active(m) && pendingPromise(m);
    if (!promise) return;
    var p = roster(m).find(function (candidate) { return ref(candidate) === promise.ref; });
    var unit = promise.unit || 'carries';
    var touches = unit === 'targets' ? (targetCount && targetCount.promise === promise ? targetCount.count : 0) :
      (p ? num(p, 'stat_rush_attempts') : 0);
    if (!played || !p || (!ready(m, p) && touches < promise.target)) {
      promise.result = 'waived';
      news(m, promise.name + "'s " + unit + ' promise was waived ' + (played ? 'after a lineup change.' : 'because the game was simulated.'));
      return;
    }
    promise.result = touches >= promise.target ? 'kept' : 'broken';
    state.roleResults = state.roleResults || {};
    state.roleResults[promise.ref] = promise;
    morale(p, promise.result === 'kept' ? rule('promiseMorale') : -rule('brokenMorale'));
    // In the mixed rotation the promise has a second act: a kept one makes
    // him ask again, a broken one comes back as a sit-down or the portal.
    // Each second act shows once a season, so a re-made promise can't chain.
    var next = promise.result === 'kept' ? 'promiseAgain' : 'promiseUpset';
    if (mixed() && !state.used[next]) follow(m, next, next === 'promiseAgain' ? 3 : 2, {ref: promise.ref, name: promise.name, unit: unit});
    news(m, promise.name + ' got ' + touches + ' of ' + promise.target + ' promised ' + unit + '.\nPromise ' +
      (promise.result === 'kept' ? 'kept. Morale rises.' : 'missed. Morale drops.'));
  }
  RBC27.matchEnd.listen(OWNER, {
    after: function (ctx) {
      var m = RBC27.master();
      if (m && pendingPromise(m)) settle(m, !root.gml_Script_s_simming_action(m, ctx.inst));
    }
  });
  // A Quick Sim bypasses matchEnd. Settle before the week moves forward.
  function trustResult(change) {
    return change ? ' AD trust ' + signed(change) + '.' : ' Job security stays the same.';
  }
  function settleRotation(m, w) {
    if (!active(m) || !current(m)) return null;
    var result = [], ad = state.adPromise, game = gameAt(m, w);
    if (ad && w >= ad.week && w > ad.last && game && game.played) {
      ad.last = w;
      ad.games++;
      if (game.win) ad.wins++;
      if (ad.games === 3 || w === Number(m.gmllast_week_regular)) {
        var kept = ad.wins >= 2, change = trust(m, 'turnaround-result', kept ? 2 : -6, true);
        result.push('Turnaround promise ' + (kept ? 'kept' : 'missed') + '. Won ' + ad.wins + ' of ' + ad.games +
          ' games.' + trustResult(change));
        state.adPromise = null;
      }
    }
    (state.bets || []).slice().forEach(function (b) {
      if (b.week > w) return;
      state.bets.splice(state.bets.indexOf(b), 1);
      if (b.week !== w || !game || !game.played) return;
      var change = trust(m, 'bet-' + b.id, game.win ? b.win : b.loss, true);
      result.push((b.text ? b.text + ' ' : '') + (game.win ? 'You won.' : game.tie ? 'You tied.' : 'You lost.') + trustResult(change));
    });
    var qb = state.qbStart;
    if (qb && w >= qb.week && game && game.played) {
      var player = roster(m).find(function (p) { return ref(p) === qb.ref; });
      if (player) {
        var started = roster(m).find(function (p) { return num(p, 'position') === 1 && available(m, p); }) === player;
        var outcome = started && num(player, 'stat_attempts') > 0 ? 'kept' : 'waived';
        recordPortalResult(player, outcome, 'start');
        result.push(last(player) + (outcome === 'kept' ? ' got his start. He is more likely to stay.' : "'s start could not be verified. The promise was waived."));
      }
      state.qbStart = null;
    }
    return result;
  }
  RBC27.week.listen(OWNER, {
    before: function (ctx) { settle(ctx.master, false); return settleRotation(ctx.master, ctx.week); },
    after: function (ctx, results) {
      (results || []).forEach(function (message) { news(ctx.master, message); });
      if (!active(ctx.master) || !current(ctx.master)) return;
      var w = week(ctx.master), before = (state.absences || []).length + (state.absence ? 1 : 0);
      if (state.absence && w > state.absence.week) state.absence = null;
      state.absences = (state.absences || []).filter(function (a) { return a.week >= w; });
      // Re-tag backups whenever someone came back, or someone sits this new week.
      if ((before !== state.absences.length + (state.absence ? 1 : 0) || absentNow(ctx.master)) &&
          root.gml_Script_s_tag_backups_internal)
        root.gml_Script_s_tag_backups_internal(ctx.master, ctx.master, ctx.master.gmlroster);
    }
  });
  function absentNow(m) {
    return (state.absences || []).some(function (a) { return a.week === week(m); });
  }
  RBC27.modifiers('roster.coachUnavailable').add(OWNER, function (result, ctx) {
    var m = ctx.master, p = ctx.player, a = active(m) && current(m) && absenceOf(m, p);
    if (a) return a.reason || 'SUSPENDED';
  });
  RBC27.modifiers('recruiting.seasonBudget').add(OWNER, function (base, ctx) {
    var m = ctx.master;
    if (!active(m) || !current(m)) return;
    // Taking calls: rivals tell recruits you won't be there, so the rest of
    // the season's recruiting budget shrinks.
    var c = calls(m), cut = c && c.answer === 'listening' ? Math.round(base * rule('callRecruit')) : 0;
    var extra = (state.donorHours || 0) + (state.bonusHours || 0) - cut;
    if (extra) return Math.max(0, base + extra);
  });

  // Job calls at the job step (coach-jobs.js).
  RBC27.modifiers('coachJobs.applications').add(OWNER, function (value, ctx) {
    var c = calls(ctx.master);
    if (c && c.answer === 'listening') return value + 1;
  });
  RBC27.modifiers('coachJobs.offerChance').add(OWNER, function (value, ctx) {
    var c = calls(ctx.master), app = ctx.application;
    if (value > 0 && c && c.answer === 'listening' && app && Number(app.uid) === c.uid) {
      return Math.min(1, value + rule('callOdds'));
    }
  });
  RBC27.modifiers('coachJobs.voluntaryDeparture').add(OWNER, function (value, ctx) {
    var m = ctx.master, c = calls(m);
    if (!c || c.answer !== 'pledged') return;
    c.answer = 'left';
    state.rumor = null;
    roster(m).forEach(function (p) { morale(p, -rule('stayMorale')); });
    var J = root.RBC27JobSecurity;
    if (J && J.carryToNextJob) J.carryToNextJob(m, 'brokenPledge', -rule('brokeStart'));
  });
  RBC27.modifiers('coachJobs.stayed').add(OWNER, function (value, ctx) {
    var m = ctx.master, c = calls(m);
    if (!c || c.answer !== 'listening') return;
    c.answer = 'stayed';
    var J = root.RBC27JobSecurity, hit = J && J.applyOffseasonTrust ? J.applyOffseasonTrust(m, 'shopped', -rule('shoppedSecurity')) : 0;
    news(m, 'You stayed after taking calls. The AD noticed' + (hit ? ': job security ' + signed(hit) + '.' : '.') +
      '\nPlayers thinking about leaving are leaning further.');
  });
  RBC27.modifiers('recruiting.portalUnrest').add(OWNER, function (result, ctx) {
    var m = ctx.master;
    var season = year(m) - (ctx.offseason ? 1 : 0);
    if (!active(m) || !state || state.year !== season || state.team !== ctx.team) return;
    var change = rule('portalChange'), promise = (state.roleResults && state.roleResults[ctx.player.ref]) || state.promise;
    var c = state.calls || (state.rumor ? {answer: state.rumor} : null), answer = c && c.answer;
    var score = result.score + (answer === 'left' ? change / 2 : 0), why = result.why;
    // You took calls and stayed: players already near the portal lean
    // further, and the coach is the reason.
    if (answer === 'stayed' && result.score >= .15) {
      score += rule('shoppedUnrest');
      if (rule('shoppedUnrest') >= .08) why = 'trust';
    }
    if (promise && promise.ref === ctx.player.ref) {
      if (promise.result === 'kept') score -= change;
      if (promise.result === 'broken') { score += change; why = promise.unit === 'targets' ? 'targetPromise' : promise.unit === 'start' ? 'qbRole' : 'promise'; }
    }
    // Pressure from this season's decision cards (kit.unrest). A push big
    // enough to matter also becomes the reason the portal screens show.
    var pushed = state.unrest && state.unrest[ctx.player.ref];
    if (pushed) {
      score += pushed.d;
      if (pushed.d >= .08 && pushed.why) why = pushed.why;
    }
    return Object.assign({}, result, {score: Math.max(0, Math.min(1, score)), why: why});
  });

  // ---- Follow-ups for the built-in cards -------------------------------------
  register({id: 'promiseAgain', family: 'touches', followUp: true,
    build: function (ctx, K) {
      var m = ctx.master, f = ctx.follow, p = K.find(m, f.ref);
      if (!p || !ready(m, p) || pendingPromise(m)) return null;
      var target = promiseTarget(m, f.unit === 'targets');
      return K.card('promiseAgain', 'HE WANTS IT EVERY WEEK', ['PROMISE AGAIN', 'BACK TO PLAN'],
        [[['spr_attitude', rule('promiseMorale')]], [['spr_attitude', -4]]],
        last(p) + ' liked the bigger role and wants it to stay.\n\nPromise him ' + target + ' ' + f.unit + ' again, or go back to the plan and he starts looking around.',
        {person: p, target: target, unit: f.unit, on: [p, p]});
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master;
      if (left) {
        state.promise = {week: week(m), ref: ref(d.person), name: last(d.person), target: d.target, unit: d.unit, result: 'pending'};
      } else {
        morale(d.person, -4);
        pushUnrest(m, d.person, .08, 'ball');
        news(m, last(d.person) + ' is back to his old role. He is not happy about it.');
      }
    }
  });
  register({id: 'promiseUpset', family: 'touches', followUp: true,
    build: function (ctx, K) {
      var m = ctx.master, f = ctx.follow, p = K.find(m, f.ref);
      if (!p || K.credits(m) < 2) return null;
      return K.card('promiseUpset', "HE HASN'T FORGOTTEN", ['SIT DOWN', 'LET IT GO'],
        [[['spr_credit', -2], ['spr_attitude', 10]], [['spr_attitude', -3]]],
        last(p) + ' is still upset about the ' + f.unit + ' you promised him.\n\nSit down with him and he settles. Let it go and he is more likely to enter the portal.',
        {person: p, unit: f.unit, on: [p, p]});
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master;
      if (left && K.spend(m, 2)) {
        morale(d.person, 10);
        pushUnrest(m, d.person, -.1);
        news(m, 'You sat down with ' + last(d.person) + '. He is ready to move on.');
      } else if (!left) {
        morale(d.person, -3);
        pushUnrest(m, d.person, .1, d.unit === 'targets' ? 'targetPromise' : 'promise');
        news(m, last(d.person) + ' still feels misled. Watch for him at the portal.');
      }
    }
  });
  register({id: 'donorFavor', family: 'money', followUp: true,
    build: function (ctx, K) {
      if (!K.pool(ctx.master)) return null;
      return K.card('donorFavor', 'A BOARD REQUEST', ['SAY YES', 'SAY NO'],
        [[['spr_fans', 3], ['AD', -2]], [['HRS', -12]]],
        'The board wants sideline passes and a say in recruiting.\n\nSay yes and upset the AD. Say no and lose recruiting hours.');
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master;
      if (left) {
        changeFans(m, 3);
        news(m, 'You agreed to the board request. The AD is uneasy. AD trust ' + signed(trust(m, 'donor-favor', -2)) + '.');
      } else {
        news(m, 'You declined. The board cut ' + -bonusHours(m, -12) + ' recruiting hours.');
      }
    }
  });

  // effectRows(list): a card's effect list as the rows an EFFECT box
  // (obj_smallbox with rbEffects) draws: icons for CC, morale, fans, XP.
  // The NFL decisions on the Franchise screens use the same boxes.
  root.RBC27CoachDecisions = {add: register, kit: kit, families: FAMILY, cooldowns: COOLDOWN, fitCopy: fitCopy, effectRows: effectRows,
    situation: function () { var m = RBC27.master(); return m ? situation(m, null) : null; }};
})(typeof window !== 'undefined' ? window : null);
