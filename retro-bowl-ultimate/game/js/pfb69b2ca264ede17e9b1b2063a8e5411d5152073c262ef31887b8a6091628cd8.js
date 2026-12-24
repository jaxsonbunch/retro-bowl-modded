/* RBC27 NFL coach decisions (Coach mode): plain rules, no game globals.
 * dynasty/pro-dilemmas.js rolls them after your NFL weeks and shows them;
 * tests/pro-dilemmas-core.test.cjs.
 *
 * College decisions (dilemmas.js, decision-cards.js) run inside the native
 * college match flow, which NFL games never enter, and their effects are
 * written for college player maps. The NFL deck is its own: each card is
 * tied to something true in the league state (a contract year, a QB
 * battle, a losing record at the deadline) and changes franchise data:
 * player morale and contracts, Front Office morale/fans, facilities,
 * staff, your standing with the owner (c.rep, which pro-league-core
 * seat() reads), and Coaching Credits (returned as cc for the bridge).
 *
 * A card: {id, fam, when(x) -> subject or null, text(x, sub) -> {title, msg},
 * labels: [a, b], rows(x, sub) -> [[row...], [row...]], act(x, sub, i) -> {cc}}.
 * A row is [label, n] ('PLAYER MORALE', 'MORALE', 'FANS', 'OWNER', 'CC', 'CAP',
 * 'FACILITY', 'STAFF'). x = {s, club, week, roster, start, o, coach, lib, rec,
 * last, next}: lib = the franchise-core API (also accepts a minimal test fixture).
 *
 *   RBC27ProDilemmasCore.context(s, club, lib)    -> x for the week just played
 *   RBC27ProDilemmasCore.pick(x, seen, rnd)       -> {card, sub} or null
 *   RBC27ProDilemmasCore.settle(s, club, bets)    -> [{text, fans, rep}] finished bets
 */
(function (root) {
  'use strict';

  var RULES = {chance: .75, famCooldown: 2, lastWeek: 17, rep: .03, repSmall: .02};
  var ROOKIE_AGE = 23;
  // $p = the player ('J. Simmons'), $pos = his position.
  var INCIDENT = [
    '$p was late for practice today.',
    '$p ignored the travel dress code on the team flight.',
    '$p tore up his scouting report in front of the coaches.',
    '$p made a very late hit on a teammate in practice today.',
    '$p was verbally abusive towards the coaching staff today.',
    'You caught $p playing Retro Bowl during a team meeting.',
    '$p posted a photo of the locker room with this week\'s game plan in the background.',
    'The team bus waited half an hour for $p to finish signing autographs.',
    '$p left film review early to record his podcast.',
    '$p refused to run the last drill. Three teammates followed him off the field.',
    '$p missed the walkthrough for a commercial shoot.',
    '$p told reporters which plays the team plans to run in the red zone.',
    '$p ignored the no-contact rule at a walkthrough and knocked a teammate down.',
    '$p held a private workout during a mandatory team meeting.',
    '$p skipped his media session and left a teammate to answer for him.'
  ];
  var TOXIC = [
    'Teammates stopped speaking to $p after posts claiming he is the only player on the team with any talent.',
    '$p did not turn up for practice at all today. He had flown home without telling anyone.',
    'Players say they caught $p going through their bags in the locker room.',
    'Neighbors have complained again about $p playing bass-heavy music at 3am.',
    '$p told a radio host the team would be better if the front office traded half the roster.'
  ];
  var ROOKIE = [
    'Rookie $pos $p left his team-issued playbook on the flight home.',
    'Rookie $pos $p missed the team bus and took a cab to practice.',
    'Rookie $pos $p was caught filming a prank during a walkthrough.',
    'Rookie $pos $p skipped a mandatory rookie meeting to train with a private coach.'
  ];
  // [first answer, second answer, the question].
  var BYE = [
    ['TEAM', 'MEDIA', 'Spend extra time with the team, or line up some media interviews?'],
    ['OWNER', 'TEAM', 'Work on the finances with the owner, or get the team ready for the next game?'],
    ['MEDIA', 'COACHES', 'Do the media rounds, or put in work with your coaching staff?'],
    ['OWNER', 'COACHES', 'Work with the owner, or develop new strategies with your staff?'],
    ['TEAM', 'COACHES', 'Extra training for the team, or for your coaches?'],
    ['OWNER', 'MEDIA', 'Work with the owner, or arrange some media interviews?']
  ];
  function line(t, p) { return String(t).replace(/\$pos/g, p.pos).replace(/\$p/g, short(p)); }

  function num(v, d) { v = Number(v); return Number.isFinite(v) ? v : d; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function short(p) { var n = String(p.name || 'PLAYER').split(' '); return n.length > 1 ? n[0].charAt(0) + '. ' + n.slice(1).join(' ') : n[0]; }
  function winner(g) { return g.h > g.a ? g.home : g.a > g.h ? g.away : -1; }
  function gameOf(s, club, week) {
    var games = s.weeks && s.weeks[week - 1];
    for (var i = 0; games && i < games.length; i++) if (games[i].home === club || games[i].away === club) return games[i];
    return null;
  }
  function record(s, club, upto) {
    var w = 0, l = 0, form = [];
    for (var k = 1; k <= upto && k <= 18; k++) {
      var g = gameOf(s, club, k);
      if (!g || g.h == null || g.a == null) continue;
      var r = winner(g) === club ? 'W' : winner(g) < 0 ? 'T' : 'L';
      if (r === 'W') w++; else if (r === 'L') l++;
      form.push(r);
    }
    return {w: w, l: l, form: form};
  }
  // The week just played (week = s.week - 1) and the game coming up.
  function context(s, club, lib, role) {
    var week = s.week - 1, roster = (s.teams && s.teams[club]) || [];
    var c = s.rbCoaches && s.rbCoaches[club];
    var g = gameOf(s, club, week), next = gameOf(s, club, s.week);
    var unit = role === 'OC' ? ['QB', 'RB', 'WR', 'TE', 'OL'] :
      role === 'DC' ? ['DL', 'MLB', 'OLB', 'DB', 'S'] : null;
    var start = lib.lineup ? lib.lineup(s, club) : lib.starters(roster);
    if (unit) {
      roster = roster.filter(function (p) { return unit.indexOf(p.pos) >= 0; });
      start = start.filter(function (p) { return unit.indexOf(p.pos) >= 0; });
    }
    return {s: s, club: club, week: week, roster: roster, start: start, role: role, o: s.user === club ? s.office : null,
      coach: c && c.you ? c : null, lib: lib, rec: record(s, club, week),
      last: g && g.h != null && g.a != null ? (winner(g) === club ? 'W' : winner(g) < 0 ? 'T' : 'L') : '', next: next,
      // The most recent draft follows the player, even if his team changed.
      rookies: Array.isArray(s.picks) ? s.picks.filter(Array.isArray).map(function (p) { return p[2]; }) :
        roster.filter(function (p) { return p.age < ROOKIE_AGE; }).map(function (p) { return p.id; })};
  }
  function bench(x) { return x.roster.filter(function (p) { return x.start.indexOf(p) < 0 && !p.retired; }); }
  function best(list, f) { return list.filter(f).sort(function (a, b) { return b.ovr - a.ovr || a.id - b.id; })[0] || null; }
  function room(x, p, years) {
    if (x.s.rbMarketOffer && x.s.rbMarketOffer.replacement === p.id) return null;
    var C = x.lib, salary = Math.max(p.salary, C.veteranSalary ? C.veteranSalary(x.s, p, years) : C.cost(p.ovr));
    var space = C.room ? C.room(x.s, x.club) : C.ceiling(x.s) - C.payroll(x.roster);
    return salary - p.salary <= space ? {salary: salary, years: years} : null;
  }
  function morale(x, p, n) {
    p.rbMorale = clamp(num(p.rbMorale, num(x.o && x.o.morale, 66)) + n, 0, 100);
  }
  function office(x, k, n) { if (x.o) x.o[k] = clamp(num(x.o[k], 0) + n, 0, 100); }
  function rep(x, n) { if (x.coach) x.coach.rep = num(x.coach.rep, 0) + n; }
  function sign(n) { return n > 0 ? '+' + n : String(n); }

  var DECK = [
    {id: 'holdout', fam: 'contract', labels: ['PAY HIM', 'HOLD FIRM'],
      when: function (x) {
        if (x.week > 6) return null;
        var p = best(x.start, function (p) { return p.years === 1 && p.ovr >= 80; });
        var deal = p && room(x, p, 3);
        return p && deal && deal.salary > p.salary ? {p: p, deal: deal} : null;
      },
      text: function (x, u) { return {title: 'HOLDOUT', msg: short(u.p) + ' skipped practice in the final year of his contract.\n\nHis agent wants $' + u.deal.salary + 'M a year for ' + u.deal.years + ' years, starting now. Pay him?'}; },
      rows: function (x, u) { return [[['CAP', -(u.deal.salary - u.p.salary)], ['MORALE', 2]], [['PLAYER MORALE', -8], ['MORALE', -3]]]; },
      act: function (x, u, i) {
        if (!i) { u.p.salary = u.deal.salary; u.p.years = u.deal.years; office(x, 'morale', 2); }
        else { morale(x, u.p, -8); office(x, 'morale', -3); }
      }},
    {id: 'diva', fam: 'ego', labels: ['FEATURE HIM', 'TEAM FIRST'],
      when: function (x) {
        if (x.week < 3 || x.week > 14) return null;
        var p = best(x.start, function (p) { return (p.pos === 'WR' || p.pos === 'TE') && p.years === 1 && p.ovr >= 74; });
        return p ? {p: p} : null;
      },
      text: function (x, u) { return {title: 'CONTRACT YEAR', msg: short(u.p) + ' is playing for his next contract and wants the ball more. The rest of the room has noticed.\n\nMake him the focus, or keep it team first.'}; },
      rows: function () { return [[['PLAYER MORALE', 4], ['MORALE', -2]], [['PLAYER MORALE', -4], ['MORALE', 3]]]; },
      act: function (x, u, i) { morale(x, u.p, i ? -4 : 4); office(x, 'morale', i ? 3 : -2); }},
    {id: 'guarantee', fam: 'media', labels: ['GUARANTEE IT', 'NO PROMISES'],
      when: function (x) {
        if (x.week < 4 || !x.next || !x.o || !x.coach) return null;
        var opp = x.next.home === x.club ? x.next.away : x.next.home;
        var them = record(x.s, opp, x.week);
        return them.w >= them.l && x.rec.w >= x.rec.l ? {opp: opp, week: x.week + 1} : null;
      },
      text: function () { return {title: 'MEDIA WEEK', msg: 'The press wants a prediction. Guarantee a win?\n\nWin and gain 4 more fans plus owner trust. Lose or tie and lose 8 fans and owner trust.'}; },
      rows: function () { return [[['FANS', 4]], [['MORALE', 1]]]; },
      act: function (x, u, i) {
        if (i) return office(x, 'morale', 1);
        office(x, 'fans', 4);
        (x.s.rbDilemma.bets = x.s.rbDilemma.bets || []).push({club: x.club, week: u.week, win: {fans: 4, rep: RULES.repSmall}, loss: {fans: -8, rep: -RULES.rep}});
      }},
    {id: 'ownerOC', fam: 'owner', labels: ['DEMOTE HIM', 'BACK HIM'],
      when: function (x) {
        if (!x.o || !x.coach || x.last !== 'L' || x.rec.form.slice(-3).filter(function (r) { return r === 'L'; }).length < 2) return null;
        return x.o.staff && x.o.staff[0] && x.o.staff[0].level >= 3 ? {staff: 0} : null;
      },
      text: function (x) { return {title: 'OWNER', msg: 'After another loss the owner wants to scale back the duties of your OC, ' + x.o.staff[0].name + '.\n\nDemote him a level or stand by him?'}; },
      rows: function () { return [[['OWNER', '+'], ['OC LEVEL', -1], ['MORALE', -3]], [['OWNER', '-'], ['MORALE', 3]]]; },
      act: function (x, u, i) {
        if (!i) { x.o.staff[0].level = Math.max(1, x.o.staff[0].level - 1); rep(x, RULES.rep); office(x, 'morale', -3); }
        else { rep(x, -RULES.rep); office(x, 'morale', 3); }
      }},
    {id: 'qb', fam: 'qb', labels: ['BACK STARTER', 'BACKUP REPS'],
      when: function (x) {
        if (x.last !== 'L' || !x.o) return null;
        var qb = x.start.filter(function (p) { return p.pos === 'QB'; })[0];
        var b = qb && best(bench(x), function (p) { return p.pos === 'QB' && p.ovr >= qb.ovr - 4; });
        return b ? {qb: qb, b: b} : null;
      },
      text: function (x, u) { return {title: 'QB CONTROVERSY', msg: 'Fans chanted for ' + short(u.b) + ' during the loss.\n\nBack starter ' + short(u.qb) + ' or give his backup more practice reps?'}; },
      rows: function () { return [[['STARTER MORALE', 4], ['FANS', -4]], [['BACKUP MORALE', 8], ['STARTER MORALE', -4], ['FANS', 3]]]; },
      act: function (x, u, i) {
        if (!i) { morale(x, u.qb, 4); office(x, 'fans', -4); }
        else { morale(x, u.b, 8); morale(x, u.qb, -4); office(x, 'fans', 3); }
      }},
    {id: 'captain', fam: 'leader', labels: ['NAME CAPTAIN', 'LET IT GROW'], cost: [2, 0],
      when: function (x) {
        if (x.week > 8 || !x.o) return null;
        var p = best(x.start, function (p) { return p.age >= 31; });
        return p ? {p: p} : null;
      },
      text: function (x, u) { return {title: 'LOCKER ROOM', msg: 'Veteran ' + short(u.p) + ' wants to lead. Making him captain means team dinners and a trip on your dime.\n\nName him captain, or let leaders emerge.'}; },
      rows: function () { return [[['CC', -2], ['MORALE', 5]], [['MORALE', -1]]]; },
      act: function (x, u, i) { office(x, 'morale', i ? -1 : 5); return i ? null : {cc: -2}; }},
    {id: 'hazing', fam: 'rookies', labels: ['SHUT IT DOWN', 'TRADITION'],
      when: function (x) {
        if (x.week > 4 || !x.o) return null;
        var r = x.roster.filter(function (p) { return x.rookies.indexOf(p.id) >= 0; });
        return r.length >= 2 ? {r: r} : null;
      },
      text: function () { return {title: 'ROOKIES', msg: 'The veterans are hazing the rookies. Some of it is fun, some of it is costing them sleep.\n\nShut it down, or let the tradition run.'}; },
      rows: function () { return [[['ROOKIE MORALE', 4], ['MORALE', -2]], [['ROOKIE MORALE', -4], ['MORALE', 3]]]; },
      act: function (x, u, i) { u.r.forEach(function (p) { morale(x, p, i ? -4 : 4); }); office(x, 'morale', i ? 3 : -2); }},
    {id: 'trip', fam: 'owner', labels: ['TAKE THE TRIP', 'SAY NO'],
      when: function (x) {
        if (x.week < 5 || x.week > 12 || !x.o || !x.coach || !Array.isArray(x.o.facilities)) return null;
        var low = 0;
        x.o.facilities.forEach(function (v, i) { if (v < x.o.facilities[low]) low = i; });
        return x.o.facilities[low] < 10 ? {low: low} : null;
      },
      text: function (x, u) { return {title: 'OWNER', msg: 'The owner will upgrade your ' + ['stadium', 'training facilities', 'rehab facilities'][u.low] + ' if the team goes on a promotional tour.\n\nThe players want the time off. Take the trip?'}; },
      rows: function () { return [[['FACILITY', 1], ['MORALE', -4]], [['OWNER', '-']]]; },
      act: function (x, u, i) {
        if (!i) { x.o.facilities[u.low]++; office(x, 'morale', -4); }
        else rep(x, -RULES.repSmall);
      }},
    {id: 'charity', fam: 'media', labels: ['ATTEND', 'FILM ROOM'], cost: [1, 0],
      when: function (x) { return x.o && x.o.fans < 60 ? {} : null; },
      text: function () { return {title: 'COMMUNITY', msg: 'A charity gala wants the head coach on your night off. It means a lot to the city.\n\nGo shake hands, or stay in the film room with your staff.'}; },
      rows: function () { return [[['CC', -1], ['FANS', 6]], [['MORALE', 2]]]; },
      act: function (x, u, i) { if (i) office(x, 'morale', 2); else { office(x, 'fans', 6); return {cc: -1}; } }},
    {id: 'post', fam: 'ego', labels: ['FINE HIM', 'TALK IT OUT'], cost: [0, 2],
      when: function (x) {
        if (x.last !== 'L' || !x.o || !x.coach) return null;
        var p = best(x.start, function (p) { return p.ovr >= 75 && p.age >= 25; });
        return p ? {p: p} : null;
      },
      text: function (x, u) { return {title: 'SOCIAL MEDIA', msg: short(u.p) + ' posted after the loss that the play calling is the problem. Reporters want your answer.\n\nFine him, or sit down and talk it out.'}; },
      rows: function () { return [[['PLAYER MORALE', -4], ['OWNER', '+']], [['CC', -2], ['MORALE', 2]]]; },
      act: function (x, u, i) {
        if (!i) { morale(x, u.p, -4); rep(x, RULES.repSmall / 2); }
        else { office(x, 'morale', 2); return {cc: -2}; }
      }},
    {id: 'extend', fam: 'contract', labels: ['EXTEND NOW', 'WAIT'],
      when: function (x) {
        if (x.week > 10) return null;
        var p = best(x.start, function (p) { return p.age <= 25 && p.ovr >= 82 && p.years === 2; });
        var deal = p && room(x, p, 4);
        return p && deal ? {p: p, deal: deal} : null;
      },
      text: function (x, u) { return {title: 'EXTENSION', msg: short(u.p) + ' has two years left and wants a new deal.\n\nReplace it with ' + u.deal.years + ' years at $' + u.deal.salary + 'M per year, starting now?'}; },
      rows: function (x, u) { return [[['CAP', -(u.deal.salary - u.p.salary)], ['MORALE', 2]], [['PLAYER MORALE', -4]]]; },
      act: function (x, u, i) {
        if (!i) { u.p.salary = u.deal.salary; u.p.years = u.deal.years; office(x, 'morale', 2); }
        else morale(x, u.p, -4);
      }},
    {id: 'deadline', fam: 'owner', labels: ['RELEASE HIM', 'KEEP HIM'],
      when: function (x) {
        if (x.week < 6 || x.s.week > 9 || x.rec.w >= x.rec.l || !x.o || !x.coach) return null;
        var p = bench(x).filter(function (p) {
          return p.salary >= 4 && !(x.s.rbMarketOffer && x.s.rbMarketOffer.replacement === p.id);
        }).sort(function (a, b) { return b.salary - a.salary || a.id - b.id; })[0];
        return p ? {p: p} : null;
      },
      text: function (x, u) { return {title: 'TRADE DEADLINE', msg: 'The season is slipping. The owner wants to cut ' + short(u.p) + ' to free up cap space before the deadline.\n\nRelease him, or keep him for the locker room?'}; },
      rows: function (x, u) { return [[['CAP', u.p.salary], ['OWNER', '+']], [['OWNER', '-'], ['MORALE', 2]]]; },
      act: function (x, u, i) {
        if (!i) {
          x.lib.release(x.s, u.p.id);
          rep(x, RULES.repSmall);
        } else { rep(x, -RULES.repSmall); office(x, 'morale', 2); }
      }},

    // ---- The native Retro Bowl player cards, rewritten for the pros ----------
    // Same families and answers as the college deck (Ignore / Discipline,
    // Defend / Criticize, side with the coach or the player, the bye week),
    // with the campus taken out. These can come back during a season (max),
    // each time about a player picked at random and one line from the pool.
    {id: 'incident', coordinator: true, fam: 'discipline', max: 4, labels: ['IGNORE IT', 'DISCIPLINE'],
      pool: INCIDENT, title: 'PLAYER ISSUE',
      when: function (x) { var l = x.roster.filter(function (p) { return !p.retired && x.rookies.indexOf(p.id) < 0; }); return l.length ? {list: l} : null; },
      text: function (x, u) { return {title: this.title, msg: line(this.pool[u.v], u.p) + '\n\nLet it go, or discipline him?'}; },
      rows: function () { return [[['MORALE', -3]], [['PLAYER MORALE', -4], ['MORALE', 1]]]; },
      act: function (x, u, i) { if (i) { morale(x, u.p, -4); office(x, 'morale', 1); } else office(x, 'morale', -3); }},
    {id: 'toxic', coordinator: true, fam: 'locker', max: 2, labels: ['DEFEND HIM', 'CRITICIZE'], cost: [2, 0],
      pool: TOXIC, title: 'LOCKER ROOM',
      when: function (x) { var l = x.start.filter(function (p) { return p.age >= 23; }); return l.length ? {list: l} : null; },
      text: function (x, u) { return {title: this.title, msg: line(this.pool[u.v], u.p) + '\n\nDefend him in public, or criticize him?'}; },
      rows: function () { return [[['CC', -2]], [['PLAYER MORALE', -8]]]; },
      act: function (x, u, i) { if (i) morale(x, u.p, -8); else return {cc: -2}; }},
    {id: 'rookie', coordinator: true, fam: 'rookie', max: 2, labels: ['IGNORE IT', 'DISCIPLINE'],
      pool: ROOKIE, title: 'ROOKIE',
      when: function (x) {
        if (x.week > 9) return null;
        var l = x.roster.filter(function (p) { return !p.retired && x.rookies.indexOf(p.id) >= 0; });
        return l.length ? {list: l} : null;
      },
      text: function (x, u) { return {title: this.title, msg: line(this.pool[u.v], u.p) + '\n\nLet it go, or discipline him?'}; },
      rows: function () { return [[['MORALE', -2]], [['PLAYER MORALE', -4], ['MORALE', 1]]]; },
      act: function (x, u, i) { if (i) { morale(x, u.p, -4); office(x, 'morale', 1); } else office(x, 'morale', -2); }},
    {id: 'bustup', fam: 'staff', labels: ['BACK THE COACH', 'BACK HIM'],
      when: function (x) {
        if (!x.o || !x.o.staff || !x.o.staff[0] || !x.o.staff[1]) return null;
        var l = x.start.filter(function (p) { return p.ovr >= 70 && p.pos !== 'K' && p.pos !== 'P'; });
        return l.length ? {list: l} : null;
      },
      text: function (x, u) {
        var side = ['QB', 'RB', 'WR', 'TE', 'OL'].indexOf(u.p.pos) >= 0 ? 0 : 1;
        return {title: 'COACHING STAFF', msg: 'Your ' + (side ? 'defensive' : 'offensive') + ' coordinator, ' + String(x.o.staff[side].name || '') + ', had a shouting match with ' + short(u.p) + ' in front of the whole team.\n\nWhose side are you on?'};
      },
      rows: function () { return [[['PLAYER MORALE', -4]], [['MORALE', -2]]]; },
      act: function (x, u, i) { if (i) office(x, 'morale', -2); else morale(x, u.p, -4); }},
    {id: 'bye', fam: 'bye', labels: null, pool: BYE, title: 'BYE WEEK',
      when: function (x) {
        if (!x.o || !x.coach) return null;
        var games = x.s.weeks && x.s.weeks[x.s.week - 1];
        if (!games || x.s.week > 18) return null;
        // Your bye is the coming week (no game for your club).
        return games.some(function (g) { return g.home === x.club || g.away === x.club; }) ? null : {};
      },
      text: function (x, u) { return {title: this.title, msg: 'You have a bye this week. ' + this.pool[u.v][2]}; },
      choice: function (u) { return this.pool[u.v]; },
      rows: function (x, u) { return this.pool[u.v].slice(0, 2).map(function (k) { return FOCUS[k].rows; }); },
      act: function (x, u, i) { return FOCUS[this.pool[u.v][i]].act(x); }}
  ];
  // The bye-week focus choices (native FocusTeam / Media / Owner / Coaches).
  var FOCUS = {
    TEAM: {label: 'THE TEAM', rows: [['MORALE', 4]], act: function (x) { office(x, 'morale', 4); }},
    MEDIA: {label: 'THE MEDIA', rows: [['FANS', 5]], act: function (x) { office(x, 'fans', 5); }},
    OWNER: {label: 'THE OWNER', rows: [['OWNER', '+']], act: function (x) { rep(x, RULES.repSmall); }},
    COACHES: {label: 'YOUR STAFF', rows: [['CC', 2]], act: function () { return {cc: 2}; }}
  };
  DECK.forEach(function (c) {
    if (c.id === 'bye') c.labelsFor = function (u) { return c.pool[u.v].slice(0, 2).map(function (k) { return FOCUS[k].label; }); };
  });

  function eligible(card, x) {
    return x.role && x.role !== 'HC' && !card.coordinator ? null : card.when(x);
  }
  function live(x) {
    return x.s.phase === 'season' && x.week >= 1 && x.week <= RULES.lastWeek && !!x.last &&
      (!x.next || (x.next.h == null && x.next.a == null));
  }

  // One card for this week, or none. seen = {year, ids: {id: week}, fam: {fam: week}}.
  function pick(x, seen, rnd) {
    rnd = rnd || Math.random;
    if (!live(x)) return null;
    seen = seen || {};
    var ids = seen.ids || {}, fam = seen.fam || {};
    // A different family can come up next week. The bridge checks each week once.
    if (Object.keys(ids).some(function (k) { return ids[k] === x.week; })) return null;
    if (rnd() >= RULES.chance) return null;
    var count = seen.count || {};
    var open = DECK.filter(function (c) {
      if (!x.next && c.id !== 'bye') return false;
      var used = c.max ? (count[c.id] || 0) >= c.max : ids[c.id] != null;
      return !used && !(fam[c.fam] != null && x.week - fam[c.fam] < RULES.famCooldown);
    }).map(function (c) { return {card: c, sub: eligible(c, x)}; }).filter(function (o) { return o.sub; });
    if (!open.length) return null;
    var o = open[Math.floor(rnd() * open.length) % open.length];
    if (o.card.pool) {
      var old = seen.lines && Array.isArray(seen.lines[o.card.id]) ? seen.lines[o.card.id] : [];
      var unused = o.card.pool.map(function (_, i) { return i; }).filter(function (i) { return old.indexOf(i) < 0; });
      o.sub.v = unused.length ? unused[Math.floor(rnd() * unused.length) % unused.length] : 0;
    }
    if (o.sub.list) {
      var list = o.sub.list.filter(function (p) { return p.id !== seen.lastPlayer; });
      if (!list.length) list = o.sub.list;
      o.sub.p = list[Math.floor(rnd() * list.length) % list.length];
    }
    return o;
  }
  // The card's answers (the bye week's depend on the question).
  function labels(card, sub) { return card.labelsFor ? card.labelsFor(sub) : card.labels; }
  // Rebuild a waiting card's subject: the same line and player, if the
  // player is still there.
  function restore(card, x, keep) {
    var sub = eligible(card, x);
    if (!sub) return null;
    if (card.pool) sub.v = clamp(Math.floor(num(keep.v, 0)), 0, card.pool.length - 1);
    if (sub.list) { sub.p = sub.list.filter(function (p) { return p.id === keep.pid; })[0]; if (!sub.p) return null; }
    if (keep.pid != null && (!sub.p || sub.p.id !== keep.pid)) return null;
    if (keep.qb != null && (!sub.qb || sub.qb.id !== keep.qb || sub.b.id !== keep.backup)) return null;
    return sub;
  }
  // Bets on games that are now played: what happened.
  function settle(s, club, bets) {
    var done = [];
    (Array.isArray(bets) ? bets : []).forEach(function (b) {
      if (!b || (b.club != null && b.club !== club) || !Number.isInteger(b.week) || b.week < 1 || b.week > 18) return;
      var g = gameOf(s, club, b.week);
      if (!g || g.h == null || g.a == null) return;
      var won = winner(g) === club, outcome = won ? b.win : b.loss;
      if (outcome && Number.isFinite(outcome.fans) && Number.isFinite(outcome.rep))
        done.push({won: won, fans: outcome.fans, rep: outcome.rep, bet: b});
    });
    return done;
  }
  function rowText(r) {
    var n = r[1];
    if (r[0] === 'CAP' && typeof n === 'number') return sign(n) + 'M CAP';
    return typeof n === 'number' ? sign(n) + ' ' + r[0] : r[0] + ' ' + n;
  }
  // Match the 0..100 bounds used by the player and Front Office meters.
  // A group can have several different changes if just some hit the limit.
  function effects(card, x, sub) {
    var meters = {FANS: x.o.fans, MORALE: x.o.morale};
    function attitude(p) { return num(p.rbMorale, x.o.morale); }
    if (sub.p) meters['PLAYER MORALE'] = attitude(sub.p);
    if (sub.qb) {
      meters['STARTER MORALE'] = attitude(sub.qb);
      meters['BACKUP MORALE'] = attitude(sub.b);
    }
    return card.rows(x, sub).map(function (side) {
      return side.map(function (row) {
        var key = row[0], n = row[1], value = meters[key];
        if (key === 'ROOKIE MORALE' && sub.r) {
          var deltas = sub.r.map(function (p) { var m = attitude(p); return clamp(m + n, 0, 100) - m; });
          return deltas.every(function (d) { return d === deltas[0]; }) ? [key, deltas[0]] :
            [key, 'UP TO ' + sign(n > 0 ? Math.max.apply(null, deltas) : Math.min.apply(null, deltas))];
        }
        return value == null ? row : [key, clamp(value + n, 0, 100) - value];
      });
    });
  }

  var api = {RULES: RULES, DECK: DECK, context: context, live: live, pick: pick, settle: settle, effects: effects, rowText: rowText, record: record, labels: labels, restore: restore, eligible: eligible};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (root) root.RBC27ProDilemmasCore = api;
})(typeof window === 'undefined' ? null : window);
