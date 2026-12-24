/* RBC27 dynasty news: the story rules, as plain code (no GameMaker calls).
 *
 * dynasty/news.js reads the game once a week and hands this file a plain
 * picture of the week; this file decides what is news and writes the lines.
 * Kept apart so the rules can be tested in node (tests/news-core.test.cjs).
 *
 *   RBC27NewsCore.digest(week)  -> {year, week, label, top, items, gotw, my, hot, headline}
 *   RBC27NewsCore.offseason(o)  -> a digest for the coaching carousel
 *
 * week = {
 *   upsetOdds (debug knob newsUpsetOdds; default RULES.upsetOdds),
 *   year, week, label ('WEEK 9', 'TITLE WEEK', ...), post (postseason?), final (title game week?),
 *   postKind (tag for postseason games: 'CONF TITLE' or 'POSTSEASON'),
 *   teams:  {uid: {n: name, tier: 1 FBS / 2 FCS / 3 D2, pr: prestige 0-100}},
 *   games:  [{a, h, as, hs, p}]   away/home uid, scores, p = home win chance before kickoff
 *   before: {uid: rank}           poll places when the week started (null = no poll yet)
 *   after:  {uid: rank}           poll places now
 *   records:{uid: {w, l, st}}     st = streak, +3 = won 3 straight, -2 = lost 2
 *   next:   [{a, h}]              next week's games (game of the week)
 *   my: uid, myRank, myRankBefore poll places in your own division
 *   hot:    [{uid, heat, odds, tenure, w, l, expW}]  from RBC27Coaches.seats(); mine = your own seat (job-security.js), listed in any division
 *   awards: RBC27Awards.season() result {heisman, best, winner, coach, justAwarded} or null
 *   heismanLeader: last week's Heisman leader's name (a new leader is a story)
 * }
 * Ranks count in each team's own division; national stories are FBS only.
 */
(function (root) {
  'use strict';

  var RULES = {
    upsetOdds: .75,    // the loser had at least this win chance
    upsetPrestige: 85, // ...and was ranked, or a big name (prestige)
    skidPrestige: 80,  // losing streaks only make news at programs this big
    skidLength: 4,     // ...at 4 straight, then every second loss (6, 8, ...)
    maxSkids: 2,
    unbeatenFrom: 6,   // unbeaten count from this week
    hotFrom: 5,        // hot seat from this week (enough games to judge)
    hotMin: .2,        // heat below this is not listed
    maxItems: 6,
    headlineScore: 60  // a story this big also pops up on the hub
  };

  function ranked(r, u) { return r && r[u] && r[u] <= 25 ? r[u] : 0; }
  function tag(r, u) { var k = ranked(r, u); return k ? '#' + k + ' ' : ''; }
  function rec(w, u) { var r = w.records && w.records[u]; return r ? r.w + '-' + r.l : ''; }
  function odds(p) {
    if (p >= .9) return 'a huge favorite';
    var n = Math.round(p / (1 - p));
    return n >= 2 ? 'a ' + n + '-to-1 favorite' : 'the favorite';
  }
  function ordinal(n) { var s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }


  function digest(w) {
    var T = w.teams || {}, before = w.before || null, after = w.after || {};
    var fbs = function (u) { return T[u] && T[u].tier === (w.schoolClasses?w.myTier:1); };
    var name = function (u) { return T[u] ? T[u].n : '?'; };
    var items = [], upsetOdds = w.upsetOdds > 0 ? w.upsetOdds : RULES.upsetOdds;
    function add(kind, score, text, scoreLine, sub, teams) {
      items.push({k: kind, v: score, t: text, s: scoreLine || '', sub: sub || '', teams: teams});
    }

    (w.games || []).forEach(function (g) {
      if (!(g.as >= 0 && g.hs >= 0) || g.as === g.hs || !T[g.a] || !T[g.h]) return;
      var homeWon = g.hs > g.as, W = homeWon ? g.h : g.a, L = homeWon ? g.a : g.h;
      var line = Math.max(g.as, g.hs) + '-' + Math.min(g.as, g.hs);
      var pL = typeof g.p === 'number' ? (homeWon ? 1 - g.p : g.p) : null;
      var rL = ranked(before, L), rW = ranked(before, W);
      var lower = !w.schoolClasses && T[W].tier > T[L].tier;
      if (w.post) {
        if(w.schoolClasses && w.final)return add('STATE',100,name(W)+' win the '+w.schoolClasses[T[W].tier-1].name+' title',line,'Beat '+name(L)+'.',[W,L]);
        if (!fbs(W) && !fbs(L)) return;
        if (w.final) return add('CHAMPIONS', 100, name(W) + ' win the national title', line,
          'Beat ' + tag(after, L) + name(L) + ' to finish ' + rec(w, W) + '.', [W, L]);
        if (rW || rL) add(w.postKind || 'POSTSEASON', 40 - (rW || 30) / 2 - (rL || 30) / 2 + (pL >= upsetOdds ? 15 : 0),
          tag(before, W) + name(W) + ' beat ' + tag(before, L) + name(L), line, '', [W, L]);
        return;
      }
      if (!fbs(L)) return;
      if (pL !== null && pL >= upsetOdds && (rL || T[L].pr >= RULES.upsetPrestige || lower)) {
        var r = w.records && w.records[L];
        var sub = name(L) + ' came in ' + odds(pL) + '.' + (r && r.l === 1 && r.w >= 3 ? ' Their first loss of the year.' : '');
        add('UPSET', 50 + 40 * pL + (rL && rL <= 10 ? 15 : 0) + (lower ? 10 : 0),
          tag(before, W) + name(W) + (lower ? ' (' + (T[W].tier === 2 ? 'FCS' : 'D2') + ')' : '') + ' stuns ' + tag(before, L) + name(L), line, sub, [W, L]);
      } else if (rW && rL) {
        add('TOP 25', 45 - rL / 2 - rW / 2, '#' + rW + ' ' + name(W) + ' beats #' + rL + ' ' + name(L), line, '', [W, L]);
      }
    });

    var order = Object.keys(after).filter(fbs).sort(function (x, y) { return after[x] - after[y]; });
    var one = order[0];
    if (!w.post && before && one && before[one] !== 1) {
      var old = Object.keys(before).filter(function (u) { return fbs(u) && before[u] === 1; })[0];
      add('POLL', w.year === 1 && w.week <= 3 ? 40 : 70, name(one) + ' takes over #1', rec(w, one), old ? name(old) + ' fell to #' + (after[old] || '?') + '.' : '', [Number(one)]);
    }
    if (!w.post && before) {
      var climb = null;
      order.slice(0, 25).forEach(function (u) {
        var gain = (before[u] || 99) - after[u];
        if (gain >= 6 && (!climb || gain > climb.gain)) climb = {u: u, gain: gain};
      });
      if (climb) add('RISING', 30, name(climb.u) + ' jumps ' + (climb.gain > 40 ? 'into the top 25' : climb.gain + ' spots') + ' to #' + after[climb.u], rec(w, climb.u), '', [Number(climb.u)]);
    }
    if (!w.post && w.week >= RULES.unbeatenFrom) {
      var unb = Object.keys(w.records || {}).filter(function (u) { var r = w.records[u]; return fbs(u) && r.l === 0 && r.w >= 3; })
        .sort(function (x, y) { return (after[x] || 999) - (after[y] || 999); });
      if (unb.length) add('UNBEATEN', unb.length <= 5 ? 38 : 20,
        unb.length === 1 ? name(unb[0]) + ' is the last unbeaten team' :
        unb.length + (w.schoolClasses?' schools':' FBS teams')+' still perfect, led by ' + name(unb[0]), '', '', [Number(unb[0])]);
    }
    if (!w.post) {
      var skids = [];
      Object.keys(w.records || {}).forEach(function (u) {
        var r = w.records[u], n = -r.st;
        if (!fbs(u)) return;
        if (r.w === 0 && r.l >= 5) add('WINLESS', 22 + r.l / 2, name(u) + ' is still looking for a win', r.w + '-' + r.l, '', [Number(u)]);
        else if (n >= RULES.skidLength && (n - RULES.skidLength) % 2 === 0 && T[u].pr >= RULES.skidPrestige)
          skids.push({v: 20 + T[u].pr / 10 + n, u: u, n: n, r: r});
      });
      skids.sort(function (a, b) { return b.v - a.v; }).slice(0, RULES.maxSkids).forEach(function (x) {
        add('SLIDE', x.v, name(x.u) + ' drops its ' + ordinal(x.n) + ' straight', x.r.w + '-' + x.r.l, '', [Number(x.u)]);
      });
    }

    // Awards come ready-made from dynasty/awards.js; the news only tells them.
    var aw = w.awards || null;
    var race = aw && !aw.winner && !w.post ? raceMove(aw.heisman, w.previous?.awards?.heisman, 'college') : null;
    if (aw && aw.winner && aw.justAwarded) {
      add('HEISMAN', 92, aw.winner.n + ' wins the Heisman Trophy', '', aw.winner.school + ' ' + aw.winner.pos + ': ' + aw.winner.line + '.', [aw.winner.uid]);
      // Coach of the Year (awards.js, when its toggle is on): the FBS winner,
      // and yours if you won your own division's award.
      var cy = aw.coach || {}, fbsCoach = cy[1] && cy[1][0], myCoach = null;
      [1, 2, 3].forEach(function (d) { var c = cy[d] && cy[d][0]; if (c && String(c.uid) === String(w.my)) myCoach = c; });
      // As a coordinator (dynasty/coordinator-start.js) the award is your boss's.
      var CS = root && root.RBC27CoordinatorStart, who = CS && CS.role && CS.role() ? 'Your head coach is' : 'You are';
      if (fbsCoach) add('COACH', 70, myCoach === fbsCoach ? who + ' Coach of the Year' : fbsCoach.school + "'s coach is Coach of the Year", '', fbsCoach.line + '.', [fbsCoach.uid]);
      if (myCoach && myCoach !== fbsCoach) add('COACH', 75, who + ' ' + (myCoach.tier === 2 ? 'FCS' : 'D2') + ' Coach of the Year', '', myCoach.line + '.', [myCoach.uid]);
    } else if (race) {
      add('HEISMAN', 37, race.n + (race.rank === 1 ? ' takes the Heisman lead' : ' climbs to #' + race.rank + ' in the Heisman race'),
        '', race.line, [race.team]);
    } else if (aw && !aw.winner && !w.post && aw.heisman && aw.heisman[0] && w.heismanLeader && w.heismanLeader !== aw.heisman[0].n) {
      var lead = aw.heisman[0];
      add('HEISMAN', 34, lead.n + ' takes the Heisman lead', '', lead.school + ' ' + lead.pos + ': ' + lead.line + '.', [lead.uid]);
    }

    items.sort(function (a, b) { return b.v - a.v; });
    items = items.slice(0, RULES.maxItems);
    var top = items.length && items[0].v >= 30 ? items.shift() : null;

    var gotw = null, matchupRank = Infinity;
    (w.next || []).forEach(function (g) {
      var a = ranked(after, g.a), h = ranked(after, g.h);
      if (!a || !h || !fbs(g.a) || !fbs(g.h)) return;
      if (a + h < matchupRank) {
        matchupRank = a + h;
        gotw = {a: '#' + a + ' ' + name(g.a), h: '#' + h + ' ' + name(g.h), teams: [g.a, g.h]};
      }
    });

    var my = null, myLine = null;
    if (w.my != null && T[w.my]) {
      var game = (w.games || []).filter(function (g) { return g.a === w.my || g.h === w.my; })[0];
      var r0 = w.myRankBefore, r1 = w.myRank, move = '';
      if (r1 && r1 <= 25) {
        if (r0 && r0 <= 25 && r0 !== r1) move = (r1 < r0 ? 'Up ' + (r0 - r1) : 'Down ' + (r1 - r0)) + (Math.abs(r0 - r1) === 1 ? ' spot' : ' spots') + ' to #' + r1;
        else if (!r0 || r0 > 25) move = 'Into the top 25 at #' + r1;
        else move = 'Holding at #' + r1;
      } else if (r0 && r0 <= 25) move = 'Out of the top 25';
      var res = '';
      if (game && game.as >= 0 && game.hs >= 0) {
        var mine = game.a === w.my ? game.as : game.hs, theirs = game.a === w.my ? game.hs : game.as;
        var opp = game.a === w.my ? game.h : game.a;
        res = (mine > theirs ? 'beating ' : mine < theirs ? 'losing to ' : 'tying ') + name(opp) + ' ' + Math.max(mine, theirs) + '-' + Math.min(mine, theirs);
      }
      // The same facts in parts, for the page to colour: result letter,
      // opponent and score, then record and poll place.
      var myRec = (w.records || {})[w.my], rank = r1 && r1 <= 25 ? r1 : null;
      if (game && game.as >= 0 && game.hs >= 0 || myRec || rank) {
        myLine = {res: res ? (mine > theirs ? 'W' : mine < theirs ? 'L' : 'T') : null, score: res ? Math.max(mine, theirs) + '-' + Math.min(mine, theirs) : null,
          team: w.my, opp: res ? name(opp) : null, rec: myRec ? myRec.w + '-' + myRec.l : null, rank: rank, move: r0 && r0 <= 25 && rank ? r0 - rank : null};
      }
      if (move && res) my = move + ' after ' + res + '.';
      else if (move) my = move + '.';
      else if (res) my = (res.charAt(0).toUpperCase() + res.slice(1)).replace(/^Beating/, 'Beat').replace(/^Losing to/, 'Lost to').replace(/^Tying/, 'Tied') + '.';
    }

    var hot = [];
    // Bigger programs first among equally hot seats: that is where the noise is.
    var heatKey = function (h) { return h.heat * (.7 + .3 * (T[h.uid] ? T[h.uid].pr : 50) / 100); };
    if (!w.post && w.week >= RULES.hotFrom) hot = (w.hot || []).filter(function (h) { return h.heat >= RULES.hotMin && (fbs(h.uid) || h.mine); })
      .sort(function (a, b) { return heatKey(b) - heatKey(a); }).slice(0, 5).map(function (h) {
        var streak = w.records?.[h.uid]?.st || 0;
        var why = streak <= -3 ? 'lost ' + (-streak) + ' straight' : h.w === 0 ? 'winless' : h.expW - h.w >= 2.5 ? 'roster built for ' + Math.round(h.expW) + ' wins' :
          h.w <= 1 ? 'one win' : h.tenure >= 3 && h.l > h.w ? 'year ' + h.tenure + ' and still losing' : 'losing to weaker rosters';
        return {team: h.uid, n: name(h.uid) + (h.mine ? ' (YOU)' : ''), rec: h.w + '-' + h.l, tenure: h.tenure, heat: Math.round(h.heat * 100) / 100,
          level: h.odds >= .75 ? 'SCORCHING' : h.odds >= .5 ? 'HOT' : 'WARM', why: why};
      });

    var GAME = {UPSET: 1, 'TOP 25': 1, POSTSEASON: 1, 'CONF TITLE': 1, CHAMPIONS: 1};
    var headline = top && top.v >= RULES.headlineScore ? top.t + (top.s && GAME[top.k] ? ', ' + top.s : '') + '.' : null;
    return {year: w.year, week: w.week, label: w.label || ('WEEK ' + w.week), top: top, items: items,
      gotw: gotw, my: my, myLine: myLine, hot: seatTrends(hot, w.previous?.hot), awards: aw, raceMove: race, headline: headline};
  }

  // o = {year, fired: [name], retired: [name], hires: ['X hires Y's head coach.']}
  function offseason(o) {
    var items = [];
    (o.hires || []).slice(0, 5).forEach(function (t) { items.push({k: 'HIRED', v: 40, t: String(t).replace(/\.$/, ''), s: '', sub: ''}); });
    // o.people: {school: coach name} when named coaches are on.
    var who = function (n) { return o.people && o.people[n]; };
    (o.fired || []).slice(0, 4).forEach(function (n) { items.push({k: 'FIRED', v: 35, t: n + ' fires ' + (who(n) || 'its head coach'), s: '', sub: ''}); });
    (o.retired || []).slice(0, 2).forEach(function (n) { items.push({k: 'RETIRED', v: 30, t: who(n) ? who(n) + ' retires from ' + n : n + "'s head coach retires", s: '', sub: ''}); });
    (o.nfl || []).slice(0, 2).forEach(function (n) { items.push({k: 'NFL', v: 32, t: n + ' loses ' + (who(n) || 'its head coach') + ' to the NFL', s: '', sub: ''}); });
    var n = (o.fired || []).length + (o.retired || []).length + (o.nfl || []).length;
    var top = n ? {k: 'CAROUSEL', v: 60, t: n + ' head coaching job' + (n === 1 ? '' : 's') + ' changed hands', s: '',
      sub: (o.hires && o.hires[0]) ? String(o.hires[0]) : ''} : null;
    return {year: o.year, week: 99, label: 'OFFSEASON', top: top, items: items.slice(0, RULES.maxItems), gotw: null, my: null, hot: [],
      headline: top ? top.t + '.' : null};
  }

  // Recruiting moments. recruit-bridge.js hands over plain facts:
  // ev = {me, names: {uid: name}, commits: [{n, pos, stars, kind ('T' =
  // transfer), to, from}], flips: [{n, pos, stars, from, to}], classes:
  // [{uid, score}] best first (Signing Day only)}. Big moments only: 5-star
  // commits, 4-star+ transfers and flips, and anything that involves you.
  function recruiting(ev) {
    var items = [], N = function (u) { return ev.names && ev.names[u] || '?'; }, you = function (u) { return u === ev.me; };
    function who(x) { return x.stars + '-star ' + x.pos + ' ' + x.n; }
    // Other schools' moves: the two best of each kind, below the week's big
    // games; yours always, and higher.
    var others = {COMMIT: 0, TRANSFER: 0};
    (ev.commits || []).slice().sort(function (a, b) { return b.stars - a.stars; }).forEach(function (c) {
      var mine = you(c.to) || you(c.from), k = c.kind === 'T' ? 'TRANSFER' : 'COMMIT';
      if (!(mine ? (k === 'TRANSFER' || c.stars >= 4) : c.stars >= (k === 'TRANSFER' ? 4 : 5))) return;
      if (!mine && others[k]++ >= 2) return;
      items.push({k: k, v: (mine ? 40 : 24) + c.stars * 3, t: who(c) + (k === 'TRANSFER' ? ' leaves ' + N(c.from) + ' for ' + N(c.to) : ' commits to ' + N(c.to)), s: '', sub: '', teams: [c.to]});
    });
    (ev.flips || []).forEach(function (f) {
      var mine = you(f.to) || you(f.from);
      if (f.stars >= 4 || mine) items.push({k: 'FLIP', v: (mine ? 42 : 28) + f.stars * 3, t: who(f) + ' flips from ' + N(f.from) + ' to ' + N(f.to), s: '', sub: '', teams: [f.to]});
    });
    var cl = ev.classes || [];
    if (cl.length) {
      var at = -1;
      cl.forEach(function (x, i) { if (you(x.uid)) at = i; });
      items.push({k: 'SIGNING DAY', v: 72, t: N(cl[0].uid) + ' signs the top class', s: '', sub: cl[1] ? 'Ahead of ' + N(cl[1].uid) + (cl[2] ? ' and ' + N(cl[2].uid) : '') + '.' : '', teams: [cl[0].uid]});
      if (at > 0) items.push({k: 'SIGNING DAY', v: 56, t: N(ev.me) + "'s class ranks " + ordinal(at + 1) + ' of ' + cl.length, s: '', sub: '', teams: [ev.me]});
    }
    return items.sort(function (a, b) { return b.v - a.v; });
  }
  // Add stories to a week's digest (or start one) and pick its top story again.
  function addStories(d, items, base) {
    if (!items || !items.length) return d;
    d = d || base;
    var all = (d.top ? [d.top] : []).concat(d.items || [], items).sort(function (a, b) { return b.v - a.v; }).slice(0, RULES.maxItems + 1);
    d.top = all.length && all[0].v >= 30 ? all.shift() : null;
    d.items = all;
    return d;
  }
  function blank(year, week, label) { return {year: year, week: week, label: label, top: null, items: [], gotw: null, my: null, hot: [], headline: null}; }

  // Trends compare two real, adjacent weekly snapshots. A save that predates
  // the IDs can still show its original headlines and current standings.
  function raceMove(current, previous, league) {
    if (!current?.length || !previous?.length) return null;
    function same(a, b) {
      if (league === 'nfl') return a.id != null && a.id === b.id;
      return a.uid != null && a.uid === b.uid && a.n === b.n;
    }
    var best = null;
    current.slice(0, 3).forEach(function (p, i) {
      var from = previous.findIndex(function (old) { return same(p, old); });
      if (from <= i) return;
      if (!best || from - i > best.from - best.rank) {
        best = {n: p.n, team: league === 'nfl' ? p.club : p.uid, from: from + 1, rank: i + 1,
          line: p.line || '', id: p.id};
      }
    });
    return best;
  }

  function seatTrends(rows, previous) {
    if (!previous) return rows;
    var rank = {SECURE: 0, WARM: 1, HOT: 2, SCORCHING: 3};
    var prior = new Map(previous.filter(function (x) { return (x.team ?? x.club) != null; })
      .map(function (x) { return [x.team ?? x.club, x]; }));
    if (previous.length && !prior.size) return rows;
    return rows.map(function (row) {
      var old = prior.get(row.team ?? row.club);
      var change = old && old.n === row.n ? rank[row.level] - rank[old.level] : null;
      var trend = change === null ? (row.level === 'SECURE' ? '' : 'NEW THIS WEEK') :
        change > 0 || (!change && row.heat - old.heat >= .08) ? 'HEATING UP' :
        change < 0 || (!change && old.heat - row.heat >= .08) ? 'COOLING' : '';
      return Object.assign({}, row, {trend: trend});
    });
  }

  var api = {raceMove: raceMove, seatTrends: seatTrends, digest: digest, offseason: offseason, recruiting: recruiting, addStories: addStories, blank: blank, RULES: RULES};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.RBC27NewsCore = api;
})(typeof window !== 'undefined' ? window : null);
