/* RBC27 dynasty news: AROUND THE NATION (toggle newsFeed, debug only for now).
 *
 * Once a week, when the week's results are in, this file reads the game
 * (scores, polls, records, coach heat) into a plain picture and asks
 * news-core.js what is news. The digests are kept in the save; the page
 * (news-screen.js) opens from a NEWS button on the League screen, and the
 * week's biggest story (an upset, a new #1, the champion) also pops up once
 * on the hub through the game's own news queue.
 *
 * The Heisman watch and the winners come from dynasty/awards.js (the owner
 * of award rules); the news only reports them.
 *
 * Reads only. The odds a favorite had come from the CPU sim's own formula
 * (RBC27DynastyBalance.cpuHomeChance), the hot seat from the coaching
 * carousel's firing rule (RBC27Coaches.seats) and the polls from
 * RBC27Rankings.order, so the news always agrees with what the game does.
 *
 * Save: one JSON string on the first team map of the league (team maps are
 * saved whole, like rb_dynasty_roster), key rb_news. This season only.
 * Online: dynasty only, never in Head to Head.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27News) return;
  var RBC27 = root.RBC27, KEY = 'rb_news', PRE_TOP = 40;

  RBC27.knobs('Dynasty: new screens (test)', [
    {key: 'newsFeed', label: 'Weekly news: AROUND THE NATION (League > NEWS) + one hub headline a week', toggle: true, on: true, fixed: true},
    {key: 'newsUpsetOdds', label: 'News: an upset = the loser had at least this win chance', min: 0.6, max: 0.95, step: 0.05, base: 0.75, pct: true, fixed: true}
  ]);
  RBC27.feature({id: 'newsFeed', area: 'dynasty', name: 'Weekly news feed', default: true, online: 'off',
    tuning: {newsUpsetOdds: 0.75}});

  function on() { return RBC27.on('newsFeed'); }
  function exists(map) { return !!(map && map !== -4 && root.ds_exists(map, 1)); }
  function get(map, k) { return root.ds_map_find_value(map, k); }
  function num(v, d) { v = Number(v); return Number.isFinite(v) ? v : d; }
  function college(m) { return !!(m && m.gmlco_mode && !m.gmlqb_mode && m.gmlteamlist && m.gmlschedule); }
  function tier(m, t) { try { return num(root.gml_Script_s_get_subdivision(m, m, t), 0); } catch (_) { return 0; } }
  function team(m, uid) { try { var t = root.gml_Script_s_get_team_by_id(m, m, uid); return exists(t) ? t : null; } catch (_) { return null; } }

  // ---- Save ---------------------------------------------------------------
  function holder(m) {
    var t = m && m.gmlteamlist && root.ds_list_size(m.gmlteamlist) ? root.ds_list_find_value(m.gmlteamlist, 0) : null;
    return exists(t) ? t : null;
  }
  function load(m) {
    var t = holder(m), raw = t ? get(t, KEY) : null, s = null;
    if (typeof raw === 'string' && raw) { try { s = JSON.parse(raw); } catch (_) {} }
    if (!s || s.v !== 1) s = {v: 1, year: 0, pre: null, weeks: [], carousel: 0, popped: ''};
    return s;
  }
  function save(m, s) { var t = holder(m); if (t) root.ds_map_set(t, KEY, JSON.stringify(s)); }

  // ---- Reading the game -----------------------------------------------------
  function fixtures(m, week) {
    var out = [];
    for (var i = 0; i < root.ds_list_size(m.gmlschedule); i++) {
      var f = root.ds_list_find_value(m.gmlschedule, i);
      if (!exists(f) || (week != null && num(get(f, 'week'), -1) !== week)) continue;
      out.push({f: f, week: num(get(f, 'week'), 0), a: num(get(f, 'away_team'), -1), h: num(get(f, 'home_team'), -1),
        as: num(get(f, 'away_score'), -1), hs: num(get(f, 'home_score'), -1)});
    }
    return out;
  }
  function homeChance(m, g) {
    var B = root.RBC27DynastyBalance, a = team(m, g.a), h = team(m, g.h);
    if (!B || typeof B.cpuHomeChance !== 'function' || !a || !h) return null;
    var bowl = false;
    try { bowl = !!root.gml_Script_s_is_co_bowl_fix(m, m, g.f); } catch (_) {}
    try { var p = Number(B.cpuHomeChance(m, m, a, h, !bowl)); return Number.isFinite(p) ? Math.round(p * 1000) / 1000 : null; }
    catch (_) { return null; }
  }
  function poll(m, t, cut) {
    var R = root.RBC27Rankings, out = {};
    if (!R || typeof R.order !== 'function') return out;
    R.order(m, t).forEach(function (map, i) { if (!cut || i < cut) out[num(get(map, 'uid'), -1)] = i + 1; });
    return out;
  }
  function polls(m, myTier) {
    var r = poll(m, m.rbHS ? myTier : 1, PRE_TOP);
    if (myTier > 1) { var mine = poll(m, myTier, PRE_TOP), me = num(m.gmlmyteam_id, -1); if (mine[me]) r.my = mine[me]; }
    else if (r[num(m.gmlmyteam_id, -1)]) r.my = r[num(m.gmlmyteam_id, -1)];
    return r;
  }
  // A fresh season's poll is all zeros (year 1): no ranks yet.
  function pollReady(m) {
    var R = root.RBC27Rankings, top = R && R.order ? R.order(m, 1)[0] : null;
    return !!(top && num(get(top, 'ranking_points'), 0) !== 0);
  }
  function teamsAndRecords(m, upTo) {
    var teams = {}, records = {};
    for (var i = 0; i < root.ds_list_size(m.gmlteamlist); i++) {
      var t = root.ds_list_find_value(m.gmlteamlist, i);
      if (!exists(t)) continue;
      var uid = num(get(t, 'uid'), -1), tr = tier(m, t);
      teams[uid] = {n: String(get(t, 'name') || '?'), tier: tr, pr: num(get(t, 'rb_nil_prestige'), 50)};
      if (tr >= 1) records[uid] = {w: num(get(t, 'wins'), 0), l: num(get(t, 'losses'), 0), st: 0};
    }
    fixtures(m).filter(function (g) { return g.week <= upTo && g.as >= 0 && g.hs >= 0 && g.as !== g.hs; })
      .sort(function (x, y) { return x.week - y.week; }).forEach(function (g) {
        var W = g.hs > g.as ? g.h : g.a, L = W === g.h ? g.a : g.h;
        if (records[W]) records[W].st = records[W].st > 0 ? records[W].st + 1 : 1;
        if (records[L]) records[L].st = records[L].st < 0 ? records[L].st - 1 : -1;
      });
    return {teams: teams, records: records};
  }

  function build(m, s, week, year) {
    var games = fixtures(m, week).filter(function (g) { return g.as >= 0 && g.hs >= 0; });
    if (!games.length) return null;
    var pre = s.pre && s.pre.year === year && s.pre.week === week ? s.pre : null;
    var me = num(m.gmlmyteam_id, -1), myTeam = team(m, me), myTier = myTeam ? tier(m, myTeam) : 1;
    var post = false, final = false, label = 'WEEK ' + week, postKind = 'POSTSEASON', chunk = 0;
    try { post = !!root.gml_Script_s_is_co_postseason(m, m, week); } catch (_) {}
    if (post) {
      // Postseason chunks: 1-2 = conference title weeks, 3+ = bowls and playoff.
      chunk = 3;
      try { chunk = num(root.gml_Script_s_get_postseason_chunk(m, m, week), 3); } catch (_) {}
      try { final = week >= num(root.gml_Script_s_get_last_schedule_week(m, m), Infinity); } catch (_) {}
      if (chunk <= 2) { postKind = 'CONF TITLE'; label = chunk === 1 ? 'TITLE WEEK' : 'TITLE WEEK 2'; }
      else label = final ? 'TITLE GAME' : 'POSTSEASON ' + (chunk - 2);
    }
    if(m.rbHS && post){postKind='PLAYOFF';label=final?'STATE FINALS':'PLAYOFFS '+chunk;}
    var tr = teamsAndRecords(m, week), after = polls(m, myTier);
    var prev = s.weeks.filter(function (w) { return w.year === year && w.awards && w.awards.heisman && w.awards.heisman.length; }).pop();
    var awards = null;
    try { awards = !m.rbHS && root.RBC27Awards ? root.RBC27Awards.season(m, week) : null; } catch (e) { console.warn('[RBC27 news] awards failed', e); }
    // The digest is saved every week: keep only what the news tells (the
    // full lists live in awards.js and its page, awards-screen.js).
    if (awards) awards = {heisman: awards.heisman, best: awards.best, winner: awards.winner, coach: awards.coach || null, justAwarded: awards.justAwarded};
    var ready = pollReady(m);
    return root.RBC27NewsCore.digest({
      upsetOdds: RBC27.value('newsFeed', 'newsUpsetOdds'),
      year: year, week: week, label: label, post: post, final: final, postKind: postKind,
      schoolClasses:m.rbHS?.classes,myTier:myTier,
      teams: tr.teams, records: tr.records,
      games: games.map(function (g) {
        var p = pre && pre.odds && pre.odds[g.a + '-' + g.h];
        return {a: g.a, h: g.h, as: g.as, hs: g.hs, p: typeof p === 'number' ? p : homeChance(m, g)};
      }),
      before: pre && pre.ranks ? pre.ranks : null,
      after: ready ? after : {},
      next: fixtures(m, week + 1).map(function (g) { return {a: g.a, h: g.h}; }),
      my: me, myRank: ready ? after.my : null, myRankBefore: pre && pre.ranks ? pre.ranks.my : null,
      hot: root.RBC27Coaches && root.RBC27Coaches.seats ? root.RBC27Coaches.seats(m, tr.records) : [],
      awards: awards, previous: s.weeks.find(function (d) { return d.year === year && d.week === week - 1; }),
      heismanLeader: prev ? prev.awards.heisman[0].n : null
    });
  }
  // Odds and poll places as a week starts, so the news can say who was the
  // favorite and how far a team moved.
  function snapshot(m, s) {
    var week = num(m.gmlweek, 0), year = num(m.gmlyear, 1), odds = {};
    fixtures(m, week).forEach(function (g) { var p = homeChance(m, g); if (p !== null) odds[g.a + '-' + g.h] = p; });
    var myTeam = team(m, num(m.gmlmyteam_id, -1));
    s.pre = {year: year, week: week, odds: odds, ranks: pollReady(m) ? polls(m, myTeam ? tier(m, myTeam) : 1) : null};
  }

  // ---- The week rollover ----------------------------------------------------
  RBC27.week.listen('newsFeed', {
    before: function (ctx) {
      var m = ctx.master;
      if (!on() || !college(m)) return null;
      var s = load(m), year = ctx.year;
      // A new season starts a new page; last offseason's carousel news stays.
      if (s.year !== year) {
        s.weeks = s.weeks.filter(function (w) { return w.week === 99 && w.year >= year - 1; });
        s.year = year;
      }
      var log = root.RBC27Coaches && root.RBC27Coaches.log, last = log && log[log.length - 1];
      if (last && last.year > num(s.carousel, 0)) {
        s.carousel = last.year;
        s.weeks.push(root.RBC27NewsCore.offseason(last));
      }
      var d = null;
      try { d = build(m, s, ctx.week, year); } catch (e) { console.warn('[RBC27 news] digest failed', e); }
      if (d && !d.top && !d.items.length && !d.gotw && !d.hot.length && !d.awards) d = null; // nothing to say
      if (d) {
        s.weeks = s.weeks.filter(function (w) { return !(w.year === d.year && w.week === d.week); });
        s.weeks.push(d);
        if (s.weeks.length > 24) s.weeks.shift();
      }
      save(m, s);
      return d && d.headline && s.popped !== year + ':' + ctx.week ? d.headline : null;
    },
    after: function (ctx, headline) {
      var m = ctx.master;
      if (!on() || !college(m)) return;
      var s = load(m);
      try { snapshot(m, s); } catch (e) { console.warn('[RBC27 news] snapshot failed', e); }
      // Recruiting ran in its own 'before' (it loads after this file): add
      // the week's big recruiting moments to this week's page.
      try {
        var R = root.RBC27Recruiting, ev = !m.rbHS && R && R.newsEvents ? R.newsEvents(m) : null;
        if (ev) {
          var items = root.RBC27NewsCore.recruiting(ev), d = s.weeks.filter(function (w) { return w.year === ctx.year && w.week === ctx.week; })[0];
          if (items.length && !d) { d = root.RBC27NewsCore.blank(ctx.year, ctx.week, 'WEEK ' + ctx.week); s.weeks.push(d); }
          if (items.length) root.RBC27NewsCore.addStories(d, items);
        }
      } catch (e) { console.warn('[RBC27 news] recruiting stories failed', e); }
      // The rollover clears the hub's news, so the headline goes in after it.
      if (headline) {
        s.popped = ctx.year + ':' + ctx.week;
        try { root.gml_Script_s_add_news(m, m, (m.rbHS?'AROUND THE STATE':'AROUND THE NATION')+'\n\n' + headline + '\n\nMore in League > NEWS.'); } catch (_) {}
      }
      save(m, s);
    }
  });

  // ---- NEWS button on the League screen (top right, every view) -------------
  RBC27.leagueButtons.add('newsFeed', {
    text: 'NEWS', x: 402, y: 1, xscale: 2.3, yscale: .8,
    when: function () { return on() && college(RBC27.master()); },
    click: function () { open(); }
  });

  function digests() { var m = RBC27.master(); return college(m) ? load(m).weeks.slice() : []; }
  function open() {
    var S = root.RBC27NewsScreen, m = RBC27.master();
    if (!S || !college(m)) return;
    S.open({weeks: digests(), year: num(m.gmlyear, 1), week: num(m.gmlweek, 0)});
  }

  // A page outside the week rollover (the transfer portal, Signing Day):
  // ev as RBC27NewsCore.recruiting takes it. Kept with the offseason pages.
  function post(label, ev) {
    var m = RBC27.master();
    if (!on() || !college(m) || !ev) return;
    var items = root.RBC27NewsCore.recruiting(ev);
    if (!items.length) return;
    var s = load(m), year = num(m.gmlyear, 1);
    s.weeks = s.weeks.filter(function (w) { return !(w.year === year && w.week === 99 && w.label === label); });
    s.weeks.push(root.RBC27NewsCore.addStories(null, items, root.RBC27NewsCore.blank(year, 99, label)));
    if (s.weeks.length > 24) s.weeks.shift();
    save(m, s);
  }

  // The game's own career news was written for a coach hired with one week
  // left: "With just 1 week left in the season X have appointed Y" when a
  // dynasty starts, and "Y's first game in charge" after the last regular
  // season game of year one. A dynasty starts with a full season, so both
  // say season. Bug fix, no switch. Through 'message.text'
  // (menus/messages.js); dynasty/coordinator-start.js words them first for
  // an OC or DC, and dynasty/high-school-dynasty.js has its own.
  function dynastySave(m) { return !!(m && m.gmlco_mode && !m.gmlqb_mode && !m.rbHS && !(root.global && root.global.gmlexhibition)); }
  function careerNews(text, m) {
    if (typeof text !== 'string' || !dynastySave(m)) return text;
    var start = /^With just \d+ weeks? left in the season ([\s\S]+?) have appointed ([\s\S]+?) as their new head coach\.([\s\S]*)$/.exec(text);
    if (start) return start[1] + ' have appointed ' + start[2] + ' as their new head coach for the season.' + start[3];
    return text.replace(/'s first game in charge of /, "'s first season in charge of ");
  }
  RBC27.modifiers('message.text').add('dynasty/news', function (text) { return careerNews(text, RBC27.master()); });

  root.RBC27News = {open: open, careerNews: careerNews, digests: digests, post: post, build: function () {
    var m = RBC27.master(); return college(m) ? build(m, load(m), num(m.gmlweek, 0), num(m.gmlyear, 1)) : null;
  },
    // For career mode's feed (career/career-hub.js): the same week digest,
    // without this file's save or toggle. pre = what nationSnapshot returned
    // when the week started (odds and poll places), or null.
    nationSnapshot: function (m) { var s = {}; snapshot(m, s); return s.pre; },
    nationDigest: function (m, pre, week, year) { return build(m, {pre: pre || null, weeks: []}, week, year); }};
})(typeof window !== 'undefined' ? window : null);
