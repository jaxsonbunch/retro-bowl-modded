/* RBC27 NFL owner expectations (Coach mode): plain rules, no game globals.
 * dynasty/pro-owner.js ties them to the NFL league (dynasty/pro-league.js)
 * and the JOB SECURITY page (job-security.js); tests/pro-owner-core.test.cjs.
 *
 * At the start of each season the owner looks at the roster you have and
 * sets a mandate from where it ranks among the 32 (NFL rosters are close,
 * so the rank says more than the win share), and goals:
 *   CONTEND  (top 4)    win 11+ games, win the division, win a playoff game
 *   COMPETE  (5-12)     win 10+ games, finish top 2 in the division, make the playoffs
 *   BUILD    (13-22)    win 8+ games
 *   REBUILD  (23-32)    win N games
 * N = what the roster should win (expect x 17, the win share
 * pro-league-core.seat() judges you on) when that is more, never fewer than
 * RULES.minWins. At season end the goals met (met / of) go on
 * your coach record (c.goals) and seat() counts them: every goal met keeps
 * you (unless the year is a collapse), and the share met nudges your
 * standing up or down (pro-league-core DEFAULTS.coach.you.goals).
 *
 *   RBC27ProOwnerCore.plan(s, club, expect, rank) -> {year, mandate, expect, rank, goals}
 *   RBC27ProOwnerCore.progress(s, club, plan)   -> {rows, met, of, done}
 *   RBC27ProOwnerCore.postseason(s, club)       -> 0 none .. 4 Super Bowl win
 *   RBC27ProOwnerCore.meter(seat, o)            -> 0-100 for the page's bar
 */
(function (root) {
  'use strict';

  var RULES = {contend: 4, compete: 12, build: 22, minWins: 4, games: 17, wins: {CONTEND: 11, COMPETE: 10, BUILD: 8, REBUILD: 4}};
  var POST = ['', 'MAKE THE PLAYOFFS', 'WIN A PLAYOFF GAME', 'REACH THE SUPER BOWL', 'WIN THE SUPER BOWL'];
  var ORD = ['', '1ST', '2ND', '3RD', '4TH'];

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  // rank = the roster's place among the 32 (1 = best).
  function plan(s, club, expect, rank) {
    var e = clamp(Number(expect) || .5, .05, .95), k = Number(rank) || 16;
    var mandate = k <= RULES.contend ? 'CONTEND' : k <= RULES.compete ? 'COMPETE' : k <= RULES.build ? 'BUILD' : 'REBUILD';
    var n = Math.max(RULES.minWins, RULES.wins[mandate], Math.round(e * RULES.games));
    var goals = [{id: 'wins', n: n}];
    if (mandate === 'CONTEND') goals.push({id: 'div', n: 1}, {id: 'post', n: 2});
    if (mandate === 'COMPETE') goals.push({id: 'div', n: 2}, {id: 'post', n: 1});
    return {year: s.year, club: club, mandate: mandate, expect: Math.round(e * 100) / 100, rank: k, goals: goals};
  }
  function goalText(g) {
    if (g.id === 'wins') return 'WIN ' + g.n + '+ GAMES';
    if (g.id === 'div') return g.n === 1 ? 'WIN THE DIVISION' : 'FINISH TOP ' + g.n + ' IN THE DIVISION';
    return POST[g.n] || '';
  }

  // Regular season so far: records, games played, place in the division.
  function season(s) {
    var rows = [];
    for (var i = 0; i < 32; i++) rows.push({w: 0, l: 0, t: 0, g: 0});
    (s.weeks || []).slice(0, 18).forEach(function (games) {
      (games || []).forEach(function (g) {
        if (g.h == null || g.a == null) return;
        [g.home, g.away].forEach(function (id) {
          var r = rows[id], m = (g.h - g.a) * (id === g.home ? 1 : -1);
          r.g++; if (m > 0) r.w++; else if (m < 0) r.l++; else r.t++;
        });
      });
    });
    return rows;
  }
  function games(s, club) {
    var n = 0;
    (s.weeks || []).slice(0, 18).forEach(function (week) {
      (week || []).forEach(function (g) { if (g.home === club || g.away === club) n++; });
    });
    return n || RULES.games;
  }
  function place(rows, club) {
    var d = club >> 2, me = rows[club], pct = function (r) { return r.g ? (r.w + r.t / 2) / r.g : 0; }, k = 1;
    for (var i = d * 4; i < d * 4 + 4; i++) if (i !== club && (pct(rows[i]) > pct(me) || pct(rows[i]) === pct(me) && rows[i].w > me.w)) k++;
    return k;
  }
  function done(s) { return s.phase !== 'season' || s.week > 18; }
  // How far the season went: 0 missed, 1 made the playoffs, 2 won a playoff
  // game, 3 won the conference (Super Bowl), 4 won the Super Bowl.
  function postseason(s, club) {
    if (!done(s)) return 0;
    var seeds = s.seeds || [], made = seeds.some(function (c) { return (c || []).indexOf(club) >= 0; });
    if (!made) return 0;
    var wins = 0, sb = 0;
    (s.weeks || []).slice(18, 22).forEach(function (week, i) {
      (week || []).forEach(function (g) {
        if (g.h == null || g.a == null || (g.home !== club && g.away !== club)) return;
        var won = (g.h - g.a) * (g.home === club ? 1 : -1) > 0;
        if (won) { wins++; if (i === 3) sb = 1; }
      });
    });
    var reached = (s.weeks || [])[21] && s.weeks[21].some(function (g) { return g.home === club || g.away === club; });
    return sb ? 4 : reached ? 3 : wins ? 2 : 1;
  }
  // Each goal's line for the page: {t, tag, cls} (job-security.js rows).
  function progress(s, club, p) {
    var rows = season(s), r = rows[club], left = Math.max(0, games(s, club) - r.g), over = done(s);
    var post = postseason(s, club);
    // Still alive in the playoffs: your game this week is still to play,
    // or a first-round bye (the top seed sits out the wild card round).
    var bye = s.week === 19 && (s.seeds || []).some(function (c) { return c && c[0] === club; });
    var alive = s.phase === 'season' && s.week > 18 && (bye || ((s.weeks || [])[s.week - 1] || []).some(function (g) {
      return (g.home === club || g.away === club) && g.h == null;
    }));
    var met = 0;
    var out = (p && p.goals || []).map(function (g) {
      var t = goalText(g), ok = false, row;
      if (g.id === 'wins') {
        ok = r.w >= g.n;
        row = ok ? {tag: 'MET', cls: 'good'} : r.w + left < g.n || over ? {tag: 'MISSED', cls: 'bad'} : !r.g ? {tag: 'TO PLAY', cls: ''} :
          r.w / r.g * (r.g + left) >= g.n - .25 ? {tag: 'ON PACE', cls: ''} : {tag: 'BEHIND', cls: 'bad'};
      } else if (g.id === 'div') {
        var k = place(rows, club);
        ok = over && k <= g.n;
        row = over ? {tag: ok ? 'MET' : 'MISSED', cls: ok ? 'good' : 'bad'} : {tag: 'NOW ' + ORD[k], cls: k <= g.n ? '' : 'bad'};
      } else {
        ok = post >= g.n;
        row = ok ? {tag: 'MET', cls: 'good'} : over && !alive ? {tag: 'MISSED', cls: 'bad'} : {tag: alive ? 'TO PLAY' : 'POSTSEASON', cls: 'dim'};
      }
      if (ok) met++;
      return {t: t, tag: row.tag, cls: row.cls, met: ok};
    });
    return {rows: out, met: met, of: out.length, done: over && !alive,
      record: r.w + '-' + r.l + (r.t ? '-' + r.t : '')};
  }
  // The page's bar, 0-100, from seat(): rep around the warm line, kept
  // inside the band its status says (HOT under 25, WARM 25-44, SECURE 45+).
  function meter(st, o) {
    if (!st) return 60;
    var warm = o && Number.isFinite(o.warm) ? o.warm : -.03;
    var v = Math.round(55 + (st.rep - warm) * 150);
    if (st.status === 'HOT') return clamp(v, 3, 24);
    if (st.status === 'WARM') return clamp(v, 25, 44);
    return clamp(v, 45, 100);
  }

  var api = {RULES: RULES, plan: plan, progress: progress, postseason: postseason, meter: meter, goalText: goalText, place: place};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (root) root.RBC27ProOwnerCore = api;
})(typeof window === 'undefined' ? null : window);
