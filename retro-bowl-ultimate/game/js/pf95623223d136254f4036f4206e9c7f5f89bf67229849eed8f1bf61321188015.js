/* RBC27 NFL news and awards (Coach mode): plain rules, no game globals.
 * dynasty/pro-news.js ties them to the NFL league in a dynasty save
 * (dynasty/pro-league.js); tests/pro-news-core.test.cjs runs them in Node.
 *
 *   RBC27ProNewsCore.awards(s, ctx)     -> the season's NFL awards (or the race)
 *   RBC27ProNewsCore.digest(s, week, ctx) -> one week of AROUND THE LEAGUE
 *   RBC27ProNewsCore.offseason(s, entry, awards, ctx) -> the coaching carousel
 *                                         and award winners, after the season
 *   RBC27ProNewsCore.records(s, weeks)  -> records and streaks after N weeks
 *
 * s is a franchise-core league (dynasty/franchise-core.js): s.teams[club] =
 * players {id, name, pos, seasonStats, lastGame, college?}, s.weeks[w] =
 * games {home, away, h, a}, s.picks = this season's draft log [pick, club, id].
 *
 * ctx = {A: RBC27Awards (points, statLine), names: club nicknames,
 *        codes: club codes (KC), strength: [club] roster strength,
 *        expect: [club] expected win share 0-1, coaches: s.rbCoaches,
 *        seat: function (club) -> {status, rep, pct, seasons} or null,
 *        you: your club or -1}
 *
 * Awards. Players are scored with the college award points (awards.js), on
 * regular-season stats: pass the stats as they stood after week 18 (pro-news
 * keeps that snapshot). MVP = points x team success (.6 + .6 x win share,
 * the Heisman's weight); Offensive Player = best offensive points other
 * than the MVP (real MVPs are QBs; the OPOY usually goes elsewhere);
 * Points count by position for the MVP (MVP_WEIGHT).
 * Defensive Player = best defender (sacks and picks count more than
 * tackles: tackles x .4, sacks x 6, picks x 8); rookies = the same among this season's
 * draft picks; All-Pro = one QB, RB and TE, two WR, DL, LB and DB, one S;
 * Coach of the Year = wins above what the roster should win (expect), a
 * winning record needed.
 */
(function (root) {
  'use strict';

  var RULES = {from: 4, mvpTop: 5, coachTop: 3, upsetGap: 2.5, streak: 4, hotFrom: 5, minGames: 10};
  var OFFENSE = {QB: 1, RB: 1, WR: 1, TE: 1};
  var DEFENSE = {DL: 1, OLB: 1, MLB: 1, DB: 1, S: 1};
  // All-Pro first team: [label, positions, how many].
  var ALL_PRO = [['QB', ['QB'], 1], ['RB', ['RB'], 1], ['WR', ['WR'], 2], ['TE', ['TE'], 1],
    ['DL', ['DL'], 2], ['LB', ['OLB', 'MLB'], 2], ['DB', ['DB'], 2], ['S', ['S'], 1]];
  // The MVP leans to quarterbacks, as the real award does (points alone
  // would hand it to a 1,700-yard receiver).
  var MVP_WEIGHT = {QB: 1, RB: .85, WR: .75, TE: .75};
  var STAGE = ['WILD CARD', 'DIVISIONAL', 'CONF TITLES', 'SUPER BOWL'];

  function n0(v) { v = Number(v); return Number.isFinite(v) ? v : 0; }
  function short(name) {
    var p = String(name || '').split(' ');
    return p.length > 1 ? p[0].charAt(0) + '. ' + p.slice(1).join(' ') : String(name || '');
  }
  function label(week) { return week <= 18 ? 'WK ' + week : STAGE[week - 19] || 'OFFSEASON'; }
  function rec(r) { return r.w + '-' + r.l + (r.t ? '-' + r.t : ''); }

  // Records after the first `weeks` weeks of the regular season, with each
  // club's current streak (+3 = won three straight, -2 = lost two).
  function records(s, weeks) {
    var rows = [];
    for (var i = 0; i < 32; i++) rows.push({w: 0, l: 0, t: 0, streak: 0});
    (s.weeks || []).slice(0, Math.min(18, weeks)).forEach(function (games) {
      games.forEach(function (g) {
        if (g.h === null || g.h === undefined) return;
        [g.home, g.away].forEach(function (id) {
          var r = rows[id], m = (g.h - g.a) * (id === g.home ? 1 : -1);
          if (m > 0) { r.w++; r.streak = r.streak > 0 ? r.streak + 1 : 1; }
          else if (m < 0) { r.l++; r.streak = r.streak < 0 ? r.streak - 1 : -1; }
          else { r.t++; r.streak = 0; }
        });
      });
    });
    return rows;
  }

  // Every player with points: {id, n, club, pos, off, pts, mvp, line, rookie, alum}.
  function scored(s, ctx, stats) {
    var A = ctx.A, rows = records(s, 18), rookies = {};
    (s.picks || []).forEach(function (k) { rookies[k[2]] = 1; });
    var out = [];
    (s.teams || []).forEach(function (team, club) {
      var r = rows[club], g = r.w + r.l + r.t, share = g ? (r.w + r.t / 2) / g : .5;
      (team || []).forEach(function (p) {
        if (!OFFENSE[p.pos] && !DEFENSE[p.pos]) return;
        var st = stats ? stats[p.id] : p.seasonStats;
        if (!st) return;
        var pts = A.points({pos: p.pos, s: st});
        // Defenders are ranked on sacks and picks more than tackles (a
        // linebacker's 190 tackles shouldn't beat a 14-sack end).
        if (DEFENSE[p.pos]) pts = n0(st.tackles) * .4 + n0(st.sacks) * 6 + n0(st.int) * 8;
        if (!(pts > 0)) return;
        out.push({id: p.id, n: p.name, club: club, pos: p.pos, off: !!OFFENSE[p.pos], pts: pts, mvp: pts * (.6 + .6 * share) * (MVP_WEIGHT[p.pos] || .6),
          line: A.statLine({pos: p.pos, s: st}), rookie: !!rookies[p.id] || p.rbCareerRookieYear === s.year, alum: !!(p.college && p.college.mine),
          school: p.college ? p.college.school || '' : ''});
      });
    });
    return out;
  }
  function slim(x, key, ctx) {
    return x ? {id: x.id, n: x.n, club: x.club, team: (ctx.codes || [])[x.club] || '', pos: x.pos, line: x.line,
      pts: Math.round(x[key || 'pts']), alum: x.alum, school: x.school} : null;
  }
  function best(list, test) {
    var top = null;
    list.forEach(function (x) { if (test(x) && (!top || x.pts > top.pts)) top = x; });
    return top;
  }

  // Coach of the Year: wins above what each roster should win.
  function coaches(s, ctx) {
    var rows = records(s, 18), E = ctx.expect || [], C = ctx.coaches || [], out = [];
    rows.forEach(function (r, club) {
      var g = r.w + r.l + r.t;
      if (g < RULES.minGames && g < 18 || r.w <= r.l) return;
      var above = (r.w + r.t / 2) - n0(E[club] != null ? E[club] : .5) * g;
      var c = C[club] || {};
      out.push({club: club, n: c.you ? 'YOU' : c.n || '', team: (ctx.codes || [])[club] || '', you: !!c.you,
        w: r.w, l: r.l, t: r.t, above: Math.round(above * 10) / 10, pts: above + r.w * .1});
    });
    return out.sort(function (a, b) { return b.pts - a.pts; }).slice(0, RULES.coachTop);
  }

  // stats = {playerId: season stats} (the week-18 snapshot) or null (live).
  // final = the regular season is over (winners), else the race so far.
  function awards(s, ctx, stats, final) {
    var list = scored(s, ctx, stats);
    var mvp = list.slice().sort(function (a, b) { return b.mvp - a.mvp; }).slice(0, RULES.mvpTop);
    var top = mvp[0] ? mvp[0].id : null;
    var opoy = best(list, function (x) { return x.off && x.id !== top; });
    var dpoy = best(list, function (x) { return !x.off; });
    var oroy = best(list, function (x) { return x.rookie && x.off; });
    var droy = best(list, function (x) { return x.rookie && !x.off; });
    var allPro = [];
    ALL_PRO.forEach(function (row) {
      list.filter(function (x) { return row[1].indexOf(x.pos) >= 0; }).sort(function (a, b) { return b.pts - a.pts; })
        .slice(0, row[2]).forEach(function (x) { var o = slim(x, null, ctx); o.slot = row[0]; allPro.push(o); });
    });
    return {year: s.year, final: !!final, rookies: (s.picks || []).length > 0,
      mvp: mvp.map(function (x) { return slim(x, 'mvp', ctx); }),
      opoy: slim(opoy, null, ctx), dpoy: slim(dpoy, null, ctx), oroy: slim(oroy, null, ctx), droy: slim(droy, null, ctx),
      allPro: allPro, coy: coaches(s, ctx)};
  }

  // ---- weekly news ----------------------------------------------------------
  function nick(ctx, club) { return String((ctx.names || [])[club] || 'Team ' + club); }
  function code(ctx, club) { return String((ctx.codes || [])[club] || nick(ctx, club)); }
  function winner(g) { return g.h > g.a ? g.home : g.away; }
  function loser(g) { return g.h > g.a ? g.away : g.home; }
  function score(g) { return Math.max(g.h, g.a) + '-' + Math.min(g.h, g.a); }
  // A notable line from one game: two touchdowns, 100 yards, a sack, a pick.
  function bigGame(p) {
    var l = p.lastGame || {};
    var td = n0(l.touchdowns) + n0(l.rush_touchdowns), bits = [];
    if (p.pos === 'QB' && n0(l.yards) >= 250) bits.push(n0(l.yards) + ' YDS');
    else if (n0(l.rush_yards) >= 100) bits.push(n0(l.rush_yards) + ' RUSH YDS');
    else if (p.pos !== 'QB' && n0(l.yards) >= 100) bits.push(n0(l.yards) + ' REC YDS');
    if (td >= 2) bits.push(td + ' TD');
    if (n0(l.sacks) >= 2) bits.push(n0(l.sacks) + ' SACKS');
    if (n0(l.int) >= 1 && p.pos !== 'QB') bits.push(n0(l.int) + ' INT');
    return bits.join(', ');
  }

  // One week's digest, shaped like dynasty/news.js digests so
  // news-screen.js draws it: {year, week, label, top, items, hot, gotw,
  // myLine, awards}. fresh = the week just played (players' lastGame is
  // this week's), so player stories can be told.
  function digest(s, week, ctx, fresh) {
    var games = (s.weeks || [])[week - 1] || [], you = ctx.you != null ? ctx.you : -1;
    var after = records(s, week), before = records(s, week - 1), str = ctx.strength || [];
    var d = {year: s.year, week: week, label: label(week), top: null, items: [], hot: [], gotw: null, myLine: null, awards: null};
    var upsets = [], broadcast = ctx.primetime?.(week) || [];
    var primetime = broadcast.find(function (x) { return x.code === 'MNF'; }) ||
      broadcast.find(function (x) { return x.code === 'SNF'; }) || broadcast[0];
    games.forEach(function (g) {
      if (!Number.isFinite(g.h) || !Number.isFinite(g.a)) return;
      var w = winner(g), l = loser(g), gap = n0(str[l]) - n0(str[w]);
      if (week <= 18 && g.h !== g.a && gap >= RULES.upsetGap) upsets.push({g: g, gap: gap, w: w, l: l});
      if (week > 18) {
        var champ = week === 22;
        d.items.push({k: champ ? 'SUPER BOWL' : 'POSTSEASON', t: champ ? 'The ' + nick(ctx, w) + ' win the Super Bowl' :
          'The ' + nick(ctx, w) + ' beat the ' + nick(ctx, l), s: score(g), teams: [w, l]});
      }
      if (primetime && primetime.game.home === g.home && primetime.game.away === g.away) {
        var first = [w, l], result = after[w];
        var star = fresh && (s.teams[w] || []).filter(function (p) { return p.lastGameWeek === s.year * 100 + week; })
          .map(function (p) { return {name: short(p.name), line: bigGame(p), td: n0(p.lastGame?.touchdowns) + n0(p.lastGame?.rush_touchdowns)}; })
          .filter(function (p) { return p.line; }).sort(function (a, b) { return b.td - a.td; })[0];
        var final = {MNF: 'MONDAY NIGHT FINAL', SNF: 'SUNDAY NIGHT FINAL', TNF: 'THURSDAY NIGHT FINAL'};
        d.items.push({k: 'PRIMETIME', banner: final[primetime.code], teams: first, s: score(g),
          t: nick(ctx, w) + (g.h === g.a ? ' tie the ' : Math.abs(g.h - g.a) <= 7 ? ' edge the ' : ' beat the ') + nick(ctx, l),
          sub: result.streak >= 3 ? result.streak + ' straight wins for ' + nick(ctx, w) :
            star ? star.name + ': ' + star.line : nick(ctx, w) + ' now ' + rec(result)});
      }
      if (g.home === you || g.away === you) {
        var mine = (g.h - g.a) * (g.home === you ? 1 : -1), opp = g.home === you ? g.away : g.home;
        d.myLine = {res: mine > 0 ? 'W' : mine < 0 ? 'L' : 'T', score: Math.max(g.h, g.a) + '-' + Math.min(g.h, g.a),
          team: you, opp: (g.home === you ? 'VS ' : 'AT ') + code(ctx, opp), rec: week <= 18 ? rec(after[you]) : ''};
      }
    });
    upsets.sort(function (a, b) { return b.gap - a.gap; }).forEach(function (u) {
      d.items.push({k: 'UPSET', t: 'The ' + nick(ctx, u.w) + ' stun the ' + nick(ctx, u.l), s: score(u.g), gap: u.gap, teams: [u.w, u.l],
        sub: before[u.l].l === 0 && before[u.l].w >= 3 ? nick(ctx, u.l) + ' suffer their first loss' : nick(ctx, u.w) + ' now ' + rec(after[u.w])});
    });
    if (week <= 18) after.forEach(function (r, club) {
      var b = before[club];
      if (r.l === 0 && r.w >= RULES.streak && b.w < r.w) d.items.push({k: 'UNBEATEN', t: 'The ' + nick(ctx, club) + ' are ' + rec(r), s: '', teams: [club]});
      else if (r.w === 0 && r.l >= RULES.streak && b.l < r.l) d.items.push({k: 'WINLESS', t: 'The ' + nick(ctx, club) + ' fall to ' + rec(r), s: '', teams: [club]});
      else if (r.streak >= RULES.streak && r.streak % 2 === 0) d.items.push({k: 'STREAK', t: 'The ' + nick(ctx, club) + ' have won ' + r.streak + ' straight', s: rec(r), teams: [club]});
      else if (r.streak <= -RULES.streak && r.streak % 2 === 0) d.items.push({k: 'SLIDE', t: 'The ' + nick(ctx, club) + ' have lost ' + (-r.streak) + ' straight', s: rec(r), teams: [club]});
    });
    if (you >= 0 && after[you] && week <= 18 && !d.myLine) d.myLine = {team: you, rec: rec(after[you])};
    // Your players: your rookies and your former college players.
    if (fresh) (s.teams || []).forEach(function (team, club) {
      (team || []).forEach(function (p) {
        var alum = p.college && p.college.mine, rookie = club === you && (s.picks || []).some(function (k) { return k[2] === p.id; });
        if ((!alum && !rookie) || p.lastGameWeek !== s.year * 100 + week) return;
        var line = bigGame(p);
        if (line) d.items.push({k: alum ? 'YOUR GUY' : 'ROOKIE', t: short(p.name) + (alum ? ' shines for ' + nick(ctx, club) : ' stands out as a rookie'), sub: line, s: '', teams: [club]});
      });
    });
    // The MVP race (weeks RULES.from to 18) on the side and as a story.
    if (week >= RULES.from && week <= 18 && ctx.A && !ctx.historical) {
      var race = awards(s, ctx, null, false).mvp;
      if (race.length) {
        d.awards = {heisman: race.map(function (x) { return {id: x.id, n: x.n, club: x.club, line: x.line}; })};
      }
    }
    // Next week's best matchup (both teams' win share).
    if (week < 18) {
      var next = (s.weeks || [])[week] || [], pick = null, val = -1;
      next.forEach(function (g) {
        var a = after[g.away], h = after[g.home], v = (a.w - a.l) + (h.w - h.l) - Math.abs((a.w - a.l) - (h.w - h.l)) / 2;
        if (v > val) { val = v; pick = g; }
      });
      if (pick && val > 0) {
        var slot = ctx.primetime?.(week + 1)?.find(function (x) { return x.game.home === pick.home && x.game.away === pick.away; });
        var detail = [rec(after[pick.away]), rec(after[pick.home])];
        d.gotw = {a: code(ctx, pick.away) + ' (' + detail[0] + ')', h: code(ctx, pick.home) + ' (' + detail[1] + ')',
          teams: [pick.away, pick.home], when: slot?.name};
      }
    }
    if (!ctx.historical && week >= RULES.hotFrom && week <= 18) d.hot = hot(s, ctx, after);
    d.top = topStory(d);
    if (d.top) d.items.splice(d.items.indexOf(d.top), 1);
    d.items.forEach(function (i) { delete i.gap; });
    if (d.top) delete d.top.gap;
    return d;
  }
  function topStory(d) {
    var order = ['SUPER BOWL', 'UPSET', 'POSTSEASON', 'PRIMETIME', 'UNBEATEN', 'STREAK', 'WINLESS', 'SLIDE'];
    for (var i = 0; i < order.length; i++) {
      var hit = d.items.filter(function (x) { return x.k === order[i]; })[0];
      if (hit) return hit;
    }
    return null;
  }
  // HOT SEAT: head coaches the owner would fire today, then the warm ones.
  // You are always listed. Rows as news-screen.js draws them.
  function hot(s, ctx, rows) {
    rows = rows || records(s, 18);
    var out = [], you = ctx.you != null ? ctx.you : -1;
    (ctx.coaches || []).forEach(function (c, club) {
      var st = ctx.seat ? ctx.seat(club) : null;
      if (!st || (st.status === 'SECURE' && club !== you)) return;
      var r = rows[club];
      out.push({n: (club === you ? 'YOU' : short(c.n)) + ', ' + nick(ctx, club), rec: rec(r), tenure: st.seasons,
        why: r.streak <= -3 ? 'LOST ' + (-r.streak) + ' STRAIGHT' : st.status === 'HOT' ? (st.seasons <= 1 ? 'A ROUGH FIRST YEAR' : 'OWNER UNHAPPY') : st.status === 'WARM' ? 'BELOW WHAT THE ROSTER SHOULD DO' : 'SAFE FOR NOW',
        heat: Math.max(.05, Math.min(1, .5 - n0(st.rep))), level: st.status === 'SECURE' ? 'SECURE' : st.status, you: club === you, club: club});
    });
    var rank = {HOT: 0, WARM: 1, SECURE: 2};
    return out.sort(function (a, b) { return rank[a.level] - rank[b.level] || b.heat - a.heat; });
  }

  // After the season: award winners and the coaching carousel (the NFL's
  // firings and hires, pro-league-core.closeSeason's log entry).
  function offseason(s, entry, aw, ctx) {
    var d = {year: aw ? aw.year : s.year, week: 99, label: 'OFFSEASON', top: null, items: [], hot: [], gotw: null, myLine: null, awards: null};
    if (aw && aw.mvp && aw.mvp[0]) {
      var m = aw.mvp[0];
      d.items.push({k: 'MVP', t: short(m.n) + ', ' + nick(ctx, m.club) + ' ' + m.pos, s: '', sub: m.line, teams: [m.club]});
      [['OPOY', aw.opoy], ['DPOY', aw.dpoy], ['ROOKIE', aw.oroy], ['ROOKIE', aw.droy]].forEach(function (x) {
        if (x[1]) d.items.push({k: x[0], t: short(x[1].n) + ', ' + nick(ctx, x[1].club) + ' ' + x[1].pos, s: '', sub: x[1].line, teams: [x[1].club]});
      });
      if (aw.coy && aw.coy[0]) d.items.push({k: 'COACH', t: (aw.coy[0].you ? 'You' : short(aw.coy[0].n)) + ', ' + nick(ctx, aw.coy[0].club), s: rec(aw.coy[0])});
      d.awards = {winner: {n: short(m.n) + ' ' + m.team}};
    }
    if (entry) {
      (entry.fired || []).forEach(function (f) { d.items.push({k: 'FIRED', t: 'The ' + nick(ctx, f.club) + ' fire ' + f.n, s: ''}); });
      (entry.retired || []).forEach(function (f) { d.items.push({k: 'RETIRED', t: f.n + ' retires from the ' + nick(ctx, f.club), s: ''}); });
      (entry.hires || []).forEach(function (h) { d.items.push({k: 'HIRED', t: 'The ' + nick(ctx, h.club) + ' hire ' + h.n + (h.from ? ' from ' + h.from : ''), s: ''}); });
    }
    d.top = d.items.filter(function (x) { return x.k === 'MVP'; })[0] || d.items[0] || null;
    if (d.top) d.items.splice(d.items.indexOf(d.top), 1);
    return d;
  }

  // One news item with the season's award winners, for the coach of club
  // `you` (his All-Pros last). aw = awards(); ctx.names = club nicknames.
  // Starts 'NFL AWARDS' (the NFL news page titles it). '' with no winners.
  function awardsNews(aw, ctx, you) {
    if (!aw || !aw.mvp || !aw.mvp[0]) return '';
    var who = function (x) { return short(x.n) + ', ' + nick(ctx, x.club) + ' ' + x.pos; };
    var lines = ['MVP: ' + who(aw.mvp[0]) + '.'];
    if (aw.opoy) lines.push('Offensive Player: ' + who(aw.opoy) + '.');
    if (aw.dpoy) lines.push('Defensive Player: ' + who(aw.dpoy) + '.');
    var rookies = [aw.oroy, aw.droy].filter(Boolean);
    if (rookies.length) lines.push('Rookie' + (rookies.length > 1 ? 's' : '') + ': ' + rookies.map(who).join('; ') + '.');
    var c = aw.coy && aw.coy[0];
    if (c) lines.push('Coach of the Year: ' + (c.you ? 'You' : short(c.n)) + ', ' + nick(ctx, c.club) + ' (' + rec(c) + ').');
    var mine = (aw.allPro || []).filter(function (p) { return p.club === you; });
    return 'NFL AWARDS\n\n' + lines.join('\n') + '\n\n' +
      (mine.length ? 'Your All-Pros: ' + mine.map(function (p) { return p.slot + ' ' + short(p.n); }).join(', ') + '.' : 'None of your players made All-Pro.');
  }

  var api = {RULES: RULES, ALL_PRO: ALL_PRO, records: records, awards: awards, digest: digest, offseason: offseason, hot: hot, label: label, short: short,
    awardsNews: awardsNews};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (root) root.RBC27ProNewsCore = api;
})(typeof window === 'undefined' ? null : window);
