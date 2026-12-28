/*
 * RBC27 career hub: the native QB hub with a THIS WEEK panel, and THE FEED.
 *
 * Hub (rm_home in a career, all native): the division table on the left
 * becomes THIS WEEK, drawn in the table's own frame and font:
 *   RIVALRY · STARTER          your status for the next game (BACKUP, HURT...)
 *   GOAL: NO TURNOVERS         the coach's one ask (career-feed.js goal)
 *   DRAFT STOCK RD 2 ▲         projected round (career-life.js draftRound)
 *   ■ 3 NEW IN THE FEED
 * The VIEW button (it flipped the table's columns) becomes FEED; LIFE is
 * MY CAREER (career-screen.js); ROSTER, YEARBOOK and CONTINUE stay.
 *
 * The week:
 *   week starts  -> a goal is set (on first look at the hub), draft stock noted,
 *                   the nation's odds and polls snapshotted (dynasty/news.js)
 *   full time    -> goal checked: met = coach +crGoalCoach, missed = -crGoalMiss
 *   week ends    -> the feed gets the week: your headline, students, rival fans,
 *                   film room, draft board, campus, and AROUND THE NATION (the
 *                   same digest the dynasty news uses, so every school's results
 *                   can show up)
 * Career lines (radio, depth chart, NIL, grades) also land in the feed
 * (career-week.js news -> RBC27CareerHub.note).
 *
 * State: rb_career fields stakes {key, goal, draft, clout0, result}, line
 * (your last game), feed / feedNew (career-feed.js), card (YOUR WEEK),
 * nationPre.
 *
 * Owns (RBC27.hook): s_co_division_draw_gui (only the hub's table in a
 * career is redrawn; every other table is the native one, followed by the
 * RBC27.modifiers('league.tableDrawn') list for extras such as poll logos).
 * Listens: RBC27.matchEnd, RBC27.week ('career/career-hub'). Hub buttons via
 * menus/hub-buttons.js. Never online (careers are offline).
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || !root.RBC27Career || !root.RBC27CareerFeed || !root.RBC27CareerWeek || !root.RBC27UI || root.RBC27CareerHub) return;
  var RBC27 = root.RBC27, C = root.RBC27Career, F = root.RBC27CareerFeed, W = root.RBC27CareerWeek, L = root.RBC27CareerLife, UI = root.RBC27UI;
  var OWNER = 'career/career-hub', HUB_TABLE = 100241;
  var at = UI.at, gp = UI.gp;
  // GameMaker colours are BGR.
  var COL = {white: 0xffffff, gold: 0x6ac8e8, green: 0x8ae07f, red: 0x4a6aff, grey: 0xa29a96};

  function num(v, d) { v = Number(v); return Number.isFinite(v) ? v : d; }
  function myTeam(m) { return C.exists(m.gmlmyteam) ? m.gmlmyteam : null; }
  function teamName(t) { return t ? String(C.get(t, 'name') || '') : ''; }
  function stars(m, t) {
    try { return t ? root.RBC27CareerOffers.programStars(m)[num(C.get(t, 'uid'), -1)] || 2.5 : 2.5; } catch (_) { return 2.5; }
  }
  function bye(m, week) { try { return !!root.gml_Script_s_is_bye_week(m, m, week); } catch (_) { return false; } }
  function draftNow(m, s) {
    var p = C.qb(m);
    if (!p || !L) return 0;
    try { return L.draftRound(s, {skills: C.bars(p), teamStars: stars(m, myTeam(m))}); } catch (_) { return 0; }
  }

  // ---- The week's stakes ------------------------------------------------------
  // Set the first time the hub is seen in a week (the opponent is known by then).
  function stakes(m, s) {
    var key = W.weekKey(m);
    if (s.stakes && s.stakes.key === key) return s.stakes;
    var ctx = W.context(m), wk = num(m.gmlweek, 0), old = s.stakes || {};
    var g = null;
    if (ctx.opp && !bye(m, wk)) {
      g = F.goal({rival: ctx.rival, opp: teamName(ctx.opp), gap: stars(m, myTeam(m)) - stars(m, ctx.opp), year: ctx.year,
        games: s.season ? s.season.g : 0, pos: s.position, yds: s.season ? s.season.yds : 0, td: s.season ? s.season.td : 0, last: old.goal && old.goal.id});
    }
    var d = draftNow(m, s);
    s.stakes = {key: key, goal: g, draft: d, before: old.key ? old.draft : null, clout0: s.clout};
    C.save(s, m);
    return s.stakes;
  }

  // ---- Full time: the goal ------------------------------------------------------
  RBC27.matchEnd.listen(OWNER, {
    before: function () {
      try {
        var m = C.master(), c = RBC27.controller();
        if (!m || !C.active() || !c || !c.gmlteam_score) return null;
        var p = C.qb(m), human = num(c.gmlhuman_team, 0);
        if (!p) return null;
        var us=num(c.gmlteam_score[human],0),them=num(c.gmlteam_score[1-human],0);
        var line=Object.assign(W.readLine(p,C.state(m),us>them),{us:us,them:them});
        return line;
      } catch (e) { C.warn('hub match before', e); return null; }
    },
    after: function (ctx, line) {
      try {
        var m = C.master();
        if (!line || !m || !C.active()) return;
        var s = C.state(m);
        if (!s) return;
        var key=W.weekKey(m),played=(line.att||0)>0||(line.yds||0)!==0||(line.rushYds||0)!==0||(line.carries||0)>0||(line.rec||0)>0||(line.tackles||0)>0||(line.int||0)>0||(line.sacks||0)>0;
        s.line = Object.assign({key: key, played: played}, line);
        var st = s.stakes && s.stakes.key === key ? s.stakes : null;
        if (st && st.goal && played && !st.result) {
          var met = F.goalMet(st.goal, line);
          st.result = {met: met};
          W.applyNative(m, {coach: met ? C.knob('crGoalCoach') : -C.knob('crGoalMiss')});
        }
        C.save(s, m);
      } catch (e) { C.warn('hub match after', e); }
    }
  });

  // ---- Week ends: the feed --------------------------------------------------------
  function nation(m, s, week, year) {
    var N = root.RBC27News;
    if (!N || typeof N.nationDigest !== 'function') return [];
    try {
      var d = N.nationDigest(m, s.nationPre, week, year);
      return d ? [d.top].concat(d.items || []).filter(Boolean) : [];
    } catch (e) { C.warn('hub nation', e); return []; }
  }
  function fixtureLine(m, week) {
    try {
      var f = root.gml_Script_s_get_human_fixture_by_week(m, m, week);
      if (!C.exists(f)) return null;
      var me = num(m.gmlmyteam_id, -1), home = num(C.get(f, 'home_team'), -1);
      var hs = num(C.get(f, 'home_score'), -1), as = num(C.get(f, 'away_score'), -1);
      if (hs < 0 || as < 0) return null;
      var us = home === me ? hs : as, them = home === me ? as : hs;
      var opp = root.gml_Script_s_get_team_by_id(m, m, home === me ? num(C.get(f, 'away_team'), -1) : home);
      return {us: us, them: them, win: us > them, opp: teamName(C.exists(opp) ? opp : null), oppMap: C.exists(opp) ? opp : null};
    } catch (_) { return null; }
  }
  function isRival(m, opp) {
    var me = myTeam(m);
    return !!(me && opp) && (num(C.get(me, 'rival'), -1) === num(C.get(opp, 'uid'), -2) || num(C.get(opp, 'rival'), -1) === num(m.gmlmyteam_id, -2));
  }
  RBC27.week.listen(OWNER, {
    before: function (ctx) {
      try {
        var m = ctx.master;
        if (!m || !C.active()) return;
        var s = C.state(m), p = C.qb(m);
        if (!s || !p) return;
        var key = ctx.year + ':' + ctx.week, played = !bye(m, ctx.week);
        var fx = played ? fixtureLine(m, ctx.week) : null;
        var mine = s.line && s.line.key === key && s.line.played ? s.line : null;
        var st = s.stakes && s.stakes.key === key ? s.stakes : {};
        var v = W.vars(m, s);
        var w = {year: ctx.year, week: ctx.week, last: String(C.get(p, 'lname') || ''), school: v.school, opp: fx ? fx.opp : '', coach: v.coach,
          rival: fx ? isRival(m, fx.oppMap) : false, played: played && !!fx, benched: !mine,
          line: mine || (fx ? {us: fx.us, them: fx.them, win: fx.win} : {}),
          goal: st.goal && st.result ? {label: st.goal.label, met: st.result.met} : null,
          draft: {now: draftNow(m, s), before: st.key ? st.draft : null},
          dating: s.romance && s.romance.status === 'dating', gf: s.romance && s.romance.name,
          nation: nation(m, s, ctx.week, ctx.year)};
        F.add(s, F.week(w), w);
        s.card = {key: key, grade: mine ? F.grade(mine.rating) : '-', clout: Math.round(num(s.clout, 0) - num(st.clout0, s.clout)),
          draft: F.draftLabel(w.draft.now), move: F.draftMove(w.draft.now, w.draft.before)};
        C.save(s, m);
      } catch (e) { C.warn('hub week', e); }
    },
    after: function (ctx) {
      try {
        var m = ctx.master;
        if (!m || !C.active() || !root.RBC27News || !root.RBC27News.nationSnapshot) return;
        var s = C.state(m);
        if (!s) return;
        s.nationPre = root.RBC27News.nationSnapshot(m);
        C.save(s, m);
      } catch (e) { C.warn('hub snapshot', e); }
    }
  });

  // ---- THIS WEEK (the hub's table) ------------------------------------------------
  var cache = {t: 0, rows: null};
  function rows(m) {
    var now = Date.now();
    if (cache.rows && now - cache.t < 500) return cache.rows;
    var s = C.state(m), out = [];
    if (!s) return null;
    var st = stakes(m, s), ctx = W.context(m), wk = num(m.gmlweek, 0);
    var r1 = [];
    if (bye(m, wk)) r1.push(['BYE WEEK', 'grey']);
    else {
      if (ctx.rival) r1.push(['RIVALRY', 'red'], [' · ', 'white']);
      var room = null;
      try { room = W.qbRoom(m); } catch (_) {}
      if (s.suspended > 0) r1.push(['SUSPENDED', 'red']);
      else if (s.hurt > 0) r1.push(['HURT', 'red']);
      else if (room && room.benched) r1.push(['BACKUP', 'grey'], [' · ' + Math.ceil(room.gap) + ' BEHIND', 'grey']);
      else if (room && room.warning) r1.push(['STARTER', 'green'], [' · QB BATTLE', 'gold']);
      else r1.push(['STARTER', 'green']);
    }
    out.push(r1);
    out.push(st.goal ? [['GOAL: ', 'white'], [st.goal.label.slice(0, 22), 'gold']] : [['GOAL: ', 'white'], [bye(m, wk) ? 'REST UP' : '-', 'grey']]);
    var move = F.draftMove(st.draft, st.before);
    out.push([['DRAFT STOCK ', 'white'], [F.draftLabel(st.draft), st.draft ? 'green' : 'grey'], move ? [move > 0 ? 'up' : 'down', move > 0 ? 'green' : 'red'] : null].filter(Boolean));
    var n = num(s.feedNew, 0);
    out.push(n ? [['dot', 'gold'], [n + ' NEW IN THE FEED', 'gold']] : [['FEED: ALL CAUGHT UP', 'grey']]);
    cache = {t: now, rows: out};
    return out;
  }
  function drawTable(inst) {
    var m = C.master(), list = m ? rows(m) : null;
    if (!list) return false;
    var gx = num(inst.x, 0), gy = num(inst.y, 0), bg = root.global.gmlc_background;
    root.draw_rectangle_color(gx + 2, gy, gx + 2 + inst.sprite_width - 4, gy + 2 + inst.sprite_height - 4, bg, bg, bg, bg, 0);
    root.draw_sprite_ext(inst, inst.sprite_index, inst.image_index, gx, gy, inst.image_xscale, inst.image_yscale, 0, COL.white, 1);
    root.draw_set_font(root.global.gmlfnt_small_flex);
    root.draw_set_halign(0);
    root.draw_set_alpha(1);
    root.draw_set_colour(COL.white);
    root.gml_Script_draw_hd_text(inst, inst, gx + 16, gy, 'THIS WEEK', true);
    list.forEach(function (row, i) {
      var x = gx + 12, y = gy + 16 + i * 15.5;
      row.forEach(function (seg) {
        root.draw_set_colour(COL[seg[1]] || COL.white);
        if (seg[0] === 'up' || seg[0] === 'down') {
          var ty = y + 3, up = seg[0] === 'up';
          root.draw_triangle(x + 3, up ? ty + 6 : ty, x + 11, up ? ty + 6 : ty, x + 7, up ? ty : ty + 6, false);
          x += 14;
        } else if (seg[0] === 'dot') {
          root.draw_rectangle(x, y + 1, x + 3, y + 4, false);
          x += 8;
        } else {
          root.gml_Script_draw_hd_text(inst, inst, x, y, seg[0], false);
          x += num(root.gml_Script_string_hd_width(inst, inst, seg[0]), 0);
        }
      });
    });
    root.draw_set_colour(COL.white);
    return true;
  }
  function onHub() { try { return root.room_get_name(C.room()) === 'rm_home'; } catch (_) { return false; } }
  RBC27.hook('s_co_division_draw_gui', OWNER, function (native) {
    return function (inst, other) {
      try {
        if (inst && Number(inst.id) === HUB_TABLE && C.active() && onHub() && drawTable(inst)) return;
      } catch (e) { C.warn('hub table', e); }
      var result = native.apply(this, arguments);
      // Extras drawn over the native league tables (logos on the poll).
      RBC27.modifiers('league.tableDrawn').apply(undefined, {inst: inst, other: other});
      return result;
    };
  });

  // ---- THE FEED page -----------------------------------------------------------------
  var PER_PAGE = 4, TABS = [['all', 'ALL'], ['news', 'NEWS'], ['social', 'SOCIAL'], ['nation', 'NATION']];
  var CSS_COL = {gold: '#e8c86a', blue: '#5cc8ff', green: '#7fe08a', red: '#ff6a4a', grey: '#969aa2', white: '#fff'};
  var css = document.createElement('style');
  css.textContent = [
    '#rbc-feed{z-index:99991}',
    '#rbc-feed .cf-t{position:absolute;white-space:nowrap;overflow:hidden;font-size:' + gp(7) + '}',
    '#rbc-feed .cf-w{position:absolute;white-space:normal;overflow:hidden;font-size:' + gp(7) + ';line-height:' + gp(10) + '}'
  ].join('');
  var page = null, tab = 'all', pageNo = 0;
  function esc(v) { return UI.esc(String(v == null ? '' : v)); }
  function txt(x, y, html, w, colour) { return '<div class="cf-t" style="' + at(x, y, w) + (colour ? ';color:' + colour : '') + '">' + html + '</div>'; }
  function frame(x, y, w, h, title) {
    return '<div class="rbc-ui-frame" style="' + at(x, y, w, h) + '"><div class="rbc-ui-ft"><span>' + title + '</span></div></div>';
  }
  function render() {
    var m = C.master(), s = m ? C.state(m) : null;
    if (!page || !s) return;
    var posts = (s.feed || []).filter(function (p) { return tab === 'all' || p.k === tab; });
    var pages = Math.max(1, Math.ceil(posts.length / PER_PAGE));
    pageNo = Math.max(0, Math.min(pageNo, pages - 1));
    var shown = posts.slice(pageNo * PER_PAGE, pageNo * PER_PAGE + PER_PAGE);
    var top = shown[0];
    var h = '<div class="rbc-ui-stage">' + UI.header('THE FEED', {right: 'Y' + esc(m.gmlyear) + ' WK ' + esc(m.gmlweek)});
    h += frame(14, 34, 300, 190, (top ? 'Y' + top.y + ' WEEK ' + top.wk : 'NOTHING YET') + (pages > 1 ? ' (' + (pageNo + 1) + '/' + pages + ')' : ''));
    if (!shown.length) h += '<div class="cf-w" style="' + at(24, 50, 282, 40) + '">PLAY A WEEK AND THE INTERNET WILL HAVE OPINIONS.</div>';
    shown.forEach(function (p, i) {
      var y = 46 + i * 44;
      h += txt(24, y, esc(p.who), 282, CSS_COL[p.c] || '#fff');
      h += '<div class="cf-w" style="' + at(24, y + 11, 282, 30) + '">' + esc(p.t) + '</div>';
    });
    h += '<button type="button" class="rbc-ui-tri rbc-ui-l" data-act="prev" style="position:absolute;' + at(0, 117) + '"' + (pageNo > 0 ? '' : ' disabled') + '></button>';
    h += '<button type="button" class="rbc-ui-tri rbc-ui-r" data-act="next" style="position:absolute;' + at(466, 117) + '"' + (pageNo < pages - 1 ? '' : ' disabled') + '></button>';
    // TRENDING and YOUR WEEK.
    var p0 = C.qb(m), ctx = W.context(m);
    h += frame(324, 34, 142, 92, 'TRENDING');
    F.trending({last: p0 ? C.get(p0, 'lname') : '', next: teamName(ctx.opp), school: teamName(myTeam(m))}, s).forEach(function (t, i) {
      h += txt(332, 47 + i * 18, esc(t.t), 128, CSS_COL[t.c]);
    });
    var card = s.card || {};
    h += frame(324, 134, 142, 90, 'YOUR WEEK');
    [['GRADE', card.grade || '-', 'gold'], ['CLOUT', (card.clout > 0 ? '+' : '') + num(card.clout, 0), card.clout > 0 ? 'green' : card.clout < 0 ? 'red' : 'white'],
      ['FOLLOWERS', F.followers(s.clout), 'white'], ['DRAFT', (card.draft || F.draftLabel(s.stakes && s.stakes.draft)), card.move > 0 ? 'green' : card.move < 0 ? 'red' : 'white']]
      .forEach(function (r, i) {
        h += txt(332, 147 + i * 18, r[0], 76);
        h += '<div class="cf-t" style="' + at(392, 147 + i * 18, 66) + ';text-align:right;color:' + CSS_COL[r[2]] + '">' + (r[0] === 'DRAFT' && card.move ? UI.arrow(card.move > 0) + ' ' : '') + esc(r[1]) + '</div>';
      });
    h += UI.icon('back', {label: 'Back', attrs: {'data-act': 'back', style: at(5, 230, 32, 31)}});
    TABS.forEach(function (t, i) {
      h += UI.button(t[1], {cls: t[0] === tab ? 'rbc-ui-sel' : '', attrs: {'data-tab': t[0], style: at(72 + i * 90, 232, 84, 30)}});
    });
    page.innerHTML = h + '</div>';
  }
  function screenColour() {
    var c = Number(root.global && root.global.gmlc_background);
    if (!Number.isFinite(c) || c < 0) return null;
    var hex = function (v) { return ('0' + (v & 255).toString(16)).slice(-2); };
    return '#' + hex(c) + hex(c >> 8) + hex(c >> 16);
  }
  function open() {
    var m = C.master(), s = m && C.active() ? C.state(m) : null;
    if (!s) return false;
    if (!page) {
      document.head.appendChild(css);
      page = document.createElement('div');
      page.id = 'rbc-feed';
      page.className = 'rbc-ui-screen';
      document.body.appendChild(page);
      page.addEventListener('click', function (e) {
        var t = e.target.closest && e.target.closest('[data-tab]');
        if (t) { tab = t.getAttribute('data-tab'); pageNo = 0; render(); return; }
        var b = e.target.closest && e.target.closest('[data-act]');
        if (!b) return;
        var act = b.getAttribute('data-act');
        if (act === 'back') close();
        else if (act === 'prev') { pageNo--; render(); }
        else if (act === 'next') { pageNo++; render(); }
      });
    }
    s.feedNew = 0;
    C.save(s, m);
    cache.rows = null;
    tab = 'all'; pageNo = 0;
    page.style.setProperty('--rbc-ui-fill', screenColour() || '#0b3069');
    render();
    page.style.display = 'flex';
    return true;
  }
  function close() { if (page) page.style.display = 'none'; }

  // ---- Hub buttons ----------------------------------------------------------------------
  var VIEW = typeof kgml_Script_s_btn_division_home_view !== 'undefined' ? kgml_Script_s_btn_division_home_view : 100055;
  RBC27.hubButtons.swap('careerFeed', {
    find: function (b) { return Number(b.gmlonClickAction) === Number(VIEW); },
    text: 'FEED',
    when: function () { var m = C.master(); return C.active() && !(num(m && m.gmlintro, 0) > 0); },
    click: function () { open(); }
  });

  root.RBC27CareerHub = {owner: OWNER, open: open, close: close, render: render, rows: function () { var m = C.master(); cache.rows = null; return m ? rows(m) : null; },
    // A career line for the feed as well as the hub's news (career-week.js).
    note: function (m, text) {
      try {
        var s = m && C.active() ? C.state(m) : null;
        if (s && F.note(s, text, {year: num(m.gmlyear, 0), week: num(m.gmlweek, 0)})) { C.save(s, m); cache.rows = null; }
      } catch (e) { C.warn('hub note', e); }
    },
    get visible() { return !!(page && page.style.display === 'flex'); }};
})(typeof window !== 'undefined' ? window : null);
