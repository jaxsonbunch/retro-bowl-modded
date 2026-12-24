/* RBC27 AROUND THE LEAGUE and NFL AWARDS in Coach Mode.
 * Requires the NFL league in dynasty/pro-league.js.
 *
 * When you coach in the NFL, the Franchise screens' League page gets a NEWS
 * button: the same news page as college (news-screen.js) with the NFL's
 * week (results, upsets, streaks, your game, your rookies and your former
 * college players, the MVP race, next week's big game), its HOT SEAT
 * (head coaches the owners would fire today, and you) and an AWARDS tab
 * that opens the NFL AWARDS page (pro-awards-screen.js): MVP, Offensive
 * and Defensive Player, both rookie awards, All-Pro and Coach of the Year.
 * After the season, an OFFSEASON page lists the winners and the coaching
 * carousel, and an NFL coach gets one NFL AWARDS news item.
 *
 * Rules: dynasty/pro-news-core.js (plain, tested). The awards are decided
 * from regular-season stats the moment week 18 is done (playoff games
 * then add to the same season stats).
 *
 * Uses: 'proLeague.advanced' (every NFL week played) and 'proLeague.news'
 * (the NEWS button), both asked by pro-league.js. Saved inside the NFL
 * league state (rbNews, rbAwards). Online: off.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27ProNews) return;
  var R = root.RBC27, ID = 'coachMode';
  var N = root.RBC27ProNewsCore;
  if (!N) return;
  var KEEP_WEEKS = 30, KEEP_YEARS = 30;

  function on() { try { return !!(R.on(ID) && R.on('proLeague') && root.RBC27ProLeague) && !R.online(); } catch (_) { return false; } }
  function L() { return root.RBC27ProLeague; }
  function P() { return root.RBC27ProLeagueCore; }
  var codes = null, names = null;
  function clubs() {
    if (codes) return;
    var F = root.RBC27Franchise;
    codes = []; names = [];
    for (var i = 0; i < 32; i++) {
      var c = F && F.club ? F.club(i) : null;
      codes.push(c ? c.code : 'NFL'); names.push(L() ? L().team(i) : c ? c.mascot : '');
    }
  }
  // seat() holds every coach to your bar. Owners give a long-tenured or
  // Super Bowl-winning head coach more rope (closeSeason's secure rule), so
  // the HOT SEAT page cools them a step.
  function patience(s, club, st) {
    var c = s.rbCoaches[club], sec = P().DEFAULTS.coach.secure;
    if (!st || !c || c.you || !(c.sb > 0 || st.seasons >= sec.seasons)) return st;
    return Object.assign({}, st, {status: st.status === 'HOT' ? 'WARM' : 'SECURE'});
  }
  function ctx(s) {
    clubs();
    var core = P(), seats = [];
    var seat = function (club) {
      if (seats[club] === undefined) { try { seats[club] = core && s.rbCoaches ? patience(s, club, core.seat(s, club)) : null; } catch (_) { seats[club] = null; } }
      return seats[club];
    };
    var you = L() && L().coaching ? L().coaching() : -1;
    return {A: root.RBC27Awards, names: names, codes: codes, coaches: s.rbCoaches || [], seat: seat, you: you,
      primetime: function (week) { return root.RBC27FranchiseMatch?.primetimeGames(s, week) || []; },
      strength: (s.teams || []).map(function (t) { return core ? core.strength(t) : 75; }),
      expect: (s.teams || []).map(function (_, club) { var st = seat(club); return st ? st.expect : .5; })};
  }

  // Catch the news up with the league: award winners once week 18 is done,
  // a digest for every week played, the offseason page once the carousel ran.
  // fresh = called right after a week was played (its player lines are this week's).
  function sync(s, fresh) {
    if (!s || !Array.isArray(s.weeks) || !root.RBC27Awards) return;
    var c = ctx(s), news = s.rbNews || (s.rbNews = {weeks: [], done: {}}), aw = s.rbAwards || (s.rbAwards = {});
    if (!aw[s.year] && (s.phase !== 'season' || s.week > 18)) {
      aw[s.year] = N.awards(s, c, null, true);
      var years = Object.keys(aw).map(Number).sort(function (a, b) { return a - b; });
      while (years.length > KEEP_YEARS) delete aw[years.shift()];
    }
    var last = s.phase === 'season' ? s.week - 1 : s.weeks.length;
    for (var w = 1; w <= last; w++) {
      var key = s.year + ':' + w;
      if (news.done[key]) continue;
      var d = N.digest(s, w, Object.assign({}, c, {historical: w !== last}), fresh && w === last);
      var previous = news.weeks.find(function (x) { return x.year === s.year && x.week === w - 1; });
      var rules = root.RBC27NewsCore;
      if (rules) {
        d.hot = rules.seatTrends(d.hot, previous?.hot);
        d.raceMove = rules.raceMove(d.awards?.heisman, previous?.awards?.heisman, 'nfl');
        if (d.raceMove) {
          var move = d.raceMove;
          d.items.push({k: 'MVP RACE', t: move.n + (move.rank === 1 ? ' takes the MVP lead' : ' climbs to #' + move.rank + ' in MVP race'),
            sub: move.line, teams: [move.team]});
        }
      }
      var index = news.weeks.findIndex(function (x) { return x.year === d.year && x.week === d.week; });
      if (index < 0) news.weeks.push(d);
      else {
        d.items = (news.weeks[index].items || []).concat(d.items);
        news.weeks[index] = d;
      }
      news.done[key] = 1;
    }
    // The season is over: one news item with the winners for the coach of
    // an NFL club (pro-league.js shows NFL news on the Franchise hub).
    if (aw[s.year] && s.phase !== 'season' && !news.done['aw:' + s.year]) {
      news.done['aw:' + s.year] = 1;
      var text = c.you >= 0 ? N.awardsNews(aw[s.year], c, c.you) : '';
      var m = R.master();
      if (text && m) try { root.gml_Script_s_add_news(m, m, text); } catch (e) { console.warn('[NFL news] Awards news failed', e); }
    }
    var entry = (s.rbCoachLog || []).slice(-1)[0];
    if (entry && entry.nflYear != null && aw[entry.nflYear] && !news.done['off:' + entry.nflYear]) {
      var wrap = N.offseason(s, entry, aw[entry.nflYear], c);
      var index = news.weeks.findIndex(function (x) { return x.year === wrap.year && x.week === wrap.week; });
      if (index < 0) news.weeks.push(wrap);
      else {
        wrap.items = wrap.items.concat(news.weeks[index].items || []);
        news.weeks[index] = wrap;
      }
      news.done['off:' + entry.nflYear] = 1;
    }
    news.weeks.sort(function (a, b) { return a.year - b.year || a.week - b.week; });
    while (news.weeks.length > KEEP_WEEKS) news.weeks.shift();
    Object.keys(news.done).forEach(function (k) {
      var y = Number(k.replace(/^(off|aw):/, '').split(':')[0]);
      if (y < s.year - 1) delete news.done[k];
    });
  }

  function fill() {
    var col = Number(root.global && root.global.gmlc_background);
    if (!Number.isFinite(col) || col < 0) return null;
    var hex = function (v) { return ('0' + (v & 255).toString(16)).slice(-2); };
    return '#' + hex(col) + hex(col >> 8) + hex(col >> 16); // GameMaker colours are BGR
  }
  function current(s) {
    var aw = s.rbAwards || {};
    if (aw[s.year]) return aw[s.year];
    if (s.phase !== 'season' || s.week - 1 < N.RULES.from) return null;
    try { return N.awards(s, ctx(s), null, false); } catch (e) { console.warn('[NFL news] Award race failed', e); return null; }
  }
  function openAwards(s) {
    var S = root.RBC27ProAwardsScreen;
    if (!S) return;
    var aw = s.rbAwards || {}, cur = current(s);
    var past = Object.keys(aw).map(Number).filter(function (y) { return !cur || y !== cur.year; })
      .sort(function (a, b) { return b - a; }).map(function (y) { return aw[y]; });
    var week = (s.rbNews?.weeks || []).find(function (d) { return d.year === s.year && d.week === s.week - 1; });
    S.open({current: cur, past: past, move: cur && !cur.final ? week?.raceMove : null, you: ctx(s).you,
      fill: fill(), chip: 'Y' + s.year + (s.phase === 'season' && s.week <= 18 ? ' WK ' + (week?.week || s.week) : '')});
  }
  function openNews(s) {
    var S = root.RBC27NewsScreen;
    if (!S || !s) return;
    try { sync(s, false); } catch (e) { console.warn('[NFL news] Catch-up failed', e); }
    S.open({weeks: (s.rbNews && s.rbNews.weeks || []).slice(), year: s.year, week: s.week,
      league: 'nfl', title: 'AROUND THE LEAGUE', quiet: 'A QUIET WEEK AROUND THE LEAGUE.', mine: 'YOUR TEAM', race: 'MVP RACE', winner: 'MVP',
      onAwards: function () { openAwards(s); }});
  }

  // Its own id: a modifier list keeps one function per id, and pro-owner.js
  // listens to this list too.
  R.modifiers('proLeague.advanced').add('proNews', function (v, c) {
    if (on() && c && c.state) {
      try { sync(c.state, true); } catch (e) { console.warn('[NFL news] Week failed', e); }
    }
    return v;
  });
  R.modifiers('proLeague.news').add(ID, function (v) { return on() ? openNews : v; });

  root.RBC27ProNews = {open: function () { var s = L() && L().state(); if (s) openNews(s); },
    awards: function () { var s = L() && L().state(); if (s) openAwards(s); }, sync: sync};
})(typeof window !== 'undefined' ? window : null);
