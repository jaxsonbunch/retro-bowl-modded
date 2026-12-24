/* RBC27 recruiting screen (HTML, the game's layout via ui-kit.js). Two modes:
 *   season     from the hub's RECRUITING button
 *   offseason  replaces native Admissions: the transfer portal (2 weeks, then
 *              a recap), Offer Day (legacy: two offer rounds), then the native
 *              Admissions "done" step
 * Three tabs, MY BOARD first (like CFB 27):
 *   MY BOARD     THIS WEEK (commits, flips, visits, close races; in portal
 *                weeks the portal overview) beside your board's cards
 *   RECOMMENDED  players for the positions you need next season, one reason
 *                each, with one-tap Add + Prioritize (+ adds him and puts
 *                a starting bid on him, editable on his page)
 *   ALL          every prospect, with filters (TOP = 4 stars+, LIKES YOU)
 * Rules live in recruit-core.js, game reads/writes in recruit-bridge.js;
 * this file only draws and collects your choices.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27RecruitScreen) return;
  var RBC27 = root.RBC27, Core = root.RBC27RecruitCore;
  function R() { return root.RBC27Recruiting; }

  var STEP = 5;          // hours per tap
  var WANT = {prestige: 'PRESTIGE', winning: 'WINNING', playing: 'PLAYING TIME', home: 'HOME', stability: 'STABLE COACH', atmosphere: 'GAME DAY'};

  // Drawn on the ui-kit stage (menus/ui-kit.js) in the game's own grammar:
  // your board as Admissions-style player cards, everyone else as plain rows
  // in one frame, a prospect as a full page like the player profile, filters
  // as a picker page. Only things you can press look like buttons.
  var UI = root.RBC27UI, at = UI.at, gp = UI.gp;
  var esc = function (v) { return UI.esc(String(v == null ? '' : v)); };
  var CARDS = 8;         // board cards per page (4 x 2, THIS WEEK on the left)
  var ROWS = 10;         // list rows per page
  var SIDE = {QB: 'o', RB: 'o', WR: 'o', TE: 'o', OL: 'o', DL: 'd', OLB: 'd', MLB: 'd', DB: 'd', S: 'd', K: 'k', P: 'k'};
  var SIDE_COL = {o: ['#5cc8ff', '#57bcf0'], d: ['#f0464b', '#e33e44'], k: ['#ec6a1c', '#de5f14']};
  var POS_NAME = {QB: 'QUARTERBACK', RB: 'RUNNING BACK', WR: 'WIDE RECEIVER', TE: 'TIGHT END', OL: 'OFFENSIVE LINE', DL: 'DEFENSIVE LINE',
    OLB: 'OUTSIDE LINEBACKER', MLB: 'MIDDLE LINEBACKER', DB: 'DEFENSIVE BACK', S: 'SAFETY', K: 'KICKER', P: 'PUNTER'};

  var css = document.createElement('style');
  css.textContent = [
    '#rbc-rec{z-index:99991;text-transform:uppercase}',
    '#rbc-rec .rc-news{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center;cursor:pointer}',
    '#rbc-rec .rc-name{text-align:center;white-space:nowrap;overflow:hidden}',
    '#rbc-rec .rbc-ui-card .nm{white-space:nowrap;overflow:hidden;padding:0 ' + gp(2) + '}',
    '#rbc-rec .rbc-ui-card .top .rbc-ui-stars{position:absolute;left:0;right:0;bottom:' + gp(5) + ';justify-content:center;font-size:' + gp(11) + '}',
    '#rbc-rec .rbc-ui-card .top em{color:#ffe14a}',
    '#rbc-rec .rbc-ui-row.rbc-ui-tap:active{color:#e8c86a}',
    '#rbc-rec .rc-text{line-height:' + gp(12) + '}',
    '#rbc-rec .rc-hours{text-align:center}',
    '#rbc-rec .rc-pop{position:absolute;left:0;top:0;width:100%;height:100%;background:var(--rbc-ui-fill)}',
    '#rbc-rec .rc-pop>*{position:absolute}',
    '#rbc-rec .rc-wk{overflow:hidden}',
    '#rbc-rec .rc-wk>div{height:' + gp(25) + ';cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:' + gp(11) + '}',
    '#rbc-rec .rc-wk>div.rc-plain{cursor:default;white-space:normal;height:auto}',
    '#rbc-rec .rc-wk>div>i{display:block;font-style:normal;overflow:hidden;text-overflow:ellipsis}',
    '#rbc-rec .rc-grp{color:#e8c86a}',
    '#rbc-rec .rc-add{height:' + gp(13) + ';font-size:' + gp(8) + '}',
    '#rbc-rec .rc-tab{height:' + gp(17) + '}',
    '#rbc-rec .rc-outlook-pos{flex-direction:column;gap:' + gp(1) + '}'
  ].join('');

  var screen = null, st = null, visible = false;
  function build() {
    if (screen) return;
    document.head.appendChild(css);
    screen = document.createElement('div');
    screen.id = 'rbc-rec';
    screen.className = 'rbc-ui-screen';
    screen.setAttribute('role', 'dialog');
    screen.addEventListener('click', onClick);
    document.body.appendChild(screen);
  }
  function screenColour() {
    var c = Number(root.global && root.global.gmlc_background);
    if (!Number.isFinite(c) || c < 0) return null;
    var hex = function (v) { return ('0' + (v & 255).toString(16)).slice(-2); };
    return '#' + hex(c) + hex(c >> 8) + hex(c >> 16);
  }

  // ---- Data for drawing ----------------------------------------------------
  function context() {
    var m = RBC27.master(), pool = R().pool();
    if (!m || !pool) return null;
    var schools = R().schools(m, st.mode === 'season');
    var byUid = {};
    schools.forEach(function (s) { byUid[s.uid] = s; });
    return {m: m, pool: pool, hours: R().available(m), schools: schools, byUid: byUid, me: byUid[pool.user.uid], o: Core.options(R().userOptions(m)), commits: Core.commitsBy(pool)};
  }
  function used(pool) {
    var n = 0;
    Object.keys(pool.user.alloc).forEach(function (id) { n += Number(pool.user.alloc[id]) || 0; });
    return n;
  }
  // The school ahead of you among those that still have room (a full
  // school's interest no longer matters to him).
  function leader(p, c) {
    var best = null;
    p.suitors.forEach(function (s) {
      var sc = c.byUid[s[0]];
      if (Core.isOut(p, s[0])) return;
      if (sc && (c.commits[s[0]] || 0) >= sc.open && !(p.status === 1 && p.to === s[0])) return;
      if (!best || s[1] > best[1]) best = s;
    });
    return best ? {uid: best[0], name: (c.byUid[best[0]] || {}).tla || (c.byUid[best[0]] || {}).name || '?', v: best[1]} : null;
  }
  function nextHome(c) {
    var week = Number(c.m.gmlweek) || 0;
    var me = Number(c.m.gmlmyteam_id);
    for (var i = 0; i < root.ds_list_size(c.m.gmlschedule); i++) {
      var f = root.ds_list_find_value(c.m.gmlschedule, i);
      if (!f || Number(root.ds_map_find_value(f, 'week')) !== week) continue;
      if (Number(root.ds_map_find_value(f, 'home_team')) === me && !root.ds_map_find_value(f, 'neutral_site')) return true;
    }
    return false;
  }

  // ---- Small pieces ---------------------------------------------------------
  // Which way he moved toward you since the last week or round (from his
  // trend): an arrow only, the size of the move stays hidden.
  function change(p) {
    var t = p.trend;
    if (!t || t.length < 2) return '';
    var d = t[t.length - 1][1] - t[t.length - 2][1];
    return d ? ' ' + UI.arrow(d > 0) : '';
  }
  // How he feels about you as a word (Core.mood); numbers stay hidden.
  var MOOD_CLS = {COLD: 'rbc-ui-dim', WARM: '', HOT: 'rbc-ui-gold', LEANING: 'rbc-ui-good'};
  function mood(p, c) {
    var lead = leader(p, c);
    return Core.mood(p.user, lead && lead.uid !== c.pool.user.uid ? lead.v : null, bar(c.o).at);
  }
  var SHORT_MOOD = {'NEEDS INTEREST': 'LOW', 'READY TO SIGN': 'READY', 'TIGHT RACE': 'CLOSE', 'CLASS FULL': 'FULL', 'TRAILING': 'BEHIND', 'LEADING': 'LEAD'};
  function moodHtml(p, c, w) {
    // In a narrow column (w game pixels), a long word gives way to a short one.
    function tag(cls, word) {
      if (w && textEm(word) * 8 > w && SHORT_MOOD[word]) word = SHORT_MOOD[word];
      return '<span class="' + cls + '">' + (w ? fit(word, w) : word) + '</span>';
    }
    if (Core.isOut(p, c.pool.user.uid)) return tag('rbc-ui-bad', 'CUT YOU');
    if (st.revised) {
      var lead = leader(p, c), full = !openSpots(c), floor = Core.revisedFinalFloor(c.o);
      if (full) return tag('rbc-ui-dim', 'CLASS FULL');
      if (p.ready) return tag('rbc-ui-good', 'READY TO SIGN');
      if (p.user >= floor && lead && Math.abs(p.user - lead.v) < c.o.round2Lead) return tag('rbc-ui-gold', 'TIGHT RACE');
      if (p.user >= floor && (!lead || p.user >= lead.v)) return tag('rbc-ui-good', 'LEADING');
      if (p.user >= floor) return tag('rbc-ui-dim', 'TRAILING');
      if (p.user > 0 && (!lead || p.user > lead.v) || st.view === 'plan') return tag('rbc-ui-gold', 'NEEDS INTEREST');
    }
    var word = mood(p, c);
    if (st.revised && word === 'LEANING') word = 'HOT';
    return tag(MOOD_CLS[word], word);
  }
  // Can you spend hours on him right now? Transfers in portal weeks, high
  // schoolers otherwise; open (or committed elsewhere, still flippable).
  function planNow(p, me) {
    var open = p.status === 0 || (p.status === 1 && p.to !== me && st.mode !== 'signed');
    return open && !Core.isOut(p, me) && !(st.revised && p.ready) && st.phase !== 'offerday' && st.mode !== 'signed' && (p.kind === 'T') === portalPhase() && !(p.kind === 'T' && p.from === me);
  }
  function tla(c, uid) { var sc = c.byUid[uid] || {}; return String(sc.tla || sc.name || '?').toUpperCase(); }
  // Width of upper-case text in the screen font (PixelOperator8 Bold), in
  // ems: most letters 1, I and punctuation .75, M and W 1.125, a space .5.
  function textEm(s) {
    var n = 0;
    String(s).toUpperCase().split('').forEach(function (ch) {
      n += ch === ' ' ? .5 : /[!',\-.\/:;I|]/.test(ch) ? .75 : /[MW#@$~]/.test(ch) ? 1.125 : ch === '_' ? .625 : 1;
    });
    return n;
  }
  // A name in a box w game pixels wide: shrinks the font (8 down to 6) until
  // it fits, then cuts with an ellipsis, so a long name never runs into the
  // next column or gets clipped mid-letter.
  function fit(s, w, size) {
    size = size || 8;
    var need = textEm(s) * size, px = need > w ? Math.max(6, Math.floor(size * w / need * 4) / 4) : size;
    var cut = textEm(s) * px > w;
    return px === size && !cut ? esc(s) : '<span style="font-size:' + gp(px) + (cut ? ';display:inline-block;max-width:' + gp(w) + ';overflow:hidden;text-overflow:ellipsis;vertical-align:bottom' : '') + '">' + esc(s) + '</span>';
  }
  function surname(p) { var n = String(p.name || ('Prospect ' + p.id)).split(' '); return n[n.length - 1]; }
  function initialName(p) { var n = String(p.name || ('Prospect ' + p.id)).toUpperCase().split(' '); return n.length > 1 ? n[0].charAt(0) + '. ' + n.slice(1).join(' ') : n[0]; }
  // One short status line: where he stands with you (w: box width, as in moodHtml).
  function status(p, c, w) {
    var me = c.pool.user.uid;
    if (p.kind === 'T' && p.from === me) return p.status === 3 ? 'STAYING' : p.status > 0 ? 'LEFT: ' + tla(c, p.to) : '<span class="rbc-ui-bad">LEAVING</span>';
    if (p.status === 3) return '<span class="rbc-ui-dim">WENT BACK</span>';
    if (p.status === 2) return p.to === me ? '<span class="rbc-ui-gold">SIGNED</span>' : '<span class="rbc-ui-dim">' + tla(c, p.to) + '</span>';
    if (p.status === 1) return p.to === me ? '<span class="rbc-ui-gold">COMMIT</span>' : '<span class="rbc-ui-dim">TO ' + tla(c, p.to) + '</span>';
    if (Core.isOut(p, me)) return '<span class="rbc-ui-bad">CUT YOU</span>';
    if (!p.user && !(Number(c.pool.user.alloc[p.id]) > 0)) return '<span class="rbc-ui-dim">NEW</span>';
    return moodHtml(p, c, w);
  }
  // One school in his race: rank, logo, abbreviation, then a bar of its
  // interest out of 100. Last week's move sits at the bar's end: green for
  // what it gained, red for what it lost. Yours is gold.
  var RACE_W = 150;
  function raceRow(c, x, k, me, x0, y) {
    var mine = x[0] === me, now = Math.max(0, Math.min(100, x[1])), d = x[2] || 0;
    var cards = root.RBC27TeamCards, url = null;
    try { url = cards && cards.logoUrl ? cards.logoUrl(x[0]) : null; } catch (_) {}
    var base = d > 0 ? now - d : now, gain = d > 0 ? d : 0, lost = d < 0 ? Math.min(-d, 100 - now) : 0;
    function seg(from, w, col) {
      return w > 0 ? '<i style="position:absolute;top:0;height:100%;left:' + from + '%;width:max(' + w + '%,' + gp(1) + ');background:' + col + '"></i>' : '';
    }
    return text(x0, y, (k + 1) + '.', 'width:' + gp(12)) +
      (url ? '<img alt="" src="' + esc(url) + '" style="' + at(x0 + 13, y - 1, 10, 10) + ';object-fit:contain;image-rendering:pixelated">' : '') +
      text(x0 + 26, y, '<span' + (mine ? ' class="rbc-ui-gold"' : '') + '>' + (mine ? 'YOU' : esc(tla(c, x[0]))) + '</span>', 'width:' + gp(34) + ';white-space:nowrap;overflow:hidden') +
      '<div class="rbc-ui-bar" style="' + at(x0 + 62, y, RACE_W, 8) + '">' +
        seg(0, Math.max(0, base), mine ? '#e8c86a' : '#969aa2') + seg(Math.max(0, base), gain, '#7fe08a') + seg(now, lost, '#ff6a6a') + '</div>';
  }
  function btn(label, act, x, y, w, h, cls, extra) {
    return UI.button(label, {cls: cls || '', attrs: Object.assign({'data-rc': act, style: at(x, y, w, h)}, extra || {})});
  }
  function frame(x, y, w, h, title) {
    return '<div class="rbc-ui-frame" style="' + at(x, y, w, h) + '">' + (title ? '<div class="rbc-ui-ft"><span>' + title + '</span></div>' : '') + '</div>';
  }
  function tri(dir, act, x, y, on) {
    return '<button type="button" class="rbc-ui-tri rbc-ui-' + dir + '" data-rc="' + act + '" aria-label="' + (dir === 'l' ? 'Previous' : 'Next') + '" style="' + at(x, y) + '"' + (on ? '' : ' disabled') + '></button>';
  }
  function text(x, y, html, style) { return '<div style="' + at(x, y) + ';' + (style || '') + '">' + html + '</div>'; }
  function boardList(c) {
    var me = c.pool.user.uid;
    var ours = function (p) { return (p.status === 1 || p.status === 2) && p.to === me; };
    return c.pool.prospects.filter(function (p) { return p.board || ours(p); })
      .sort(function (a, b) { return ours(a) - ours(b) || b.stars - a.stars || b.user - a.user; });
  }

  // ---- Board: THIS WEEK beside Admissions-style cards ---------------------------
  function cardHtml(p, c, x, y) {
    var side = SIDE[p.pos] || 'o', col = SIDE_COL[side], h = Number(c.pool.user.alloc[p.id]) || 0;
    var vis = (c.pool.user.visits || []).indexOf(p.id) >= 0;
    return '<div class="rbc-ui-card" data-rc="card" data-id="' + p.id + '" style="' + at(x, y, 64, 80) + ';--pos:' + col[0] + ';--pos2:' + col[1] + '">' +
      '<div class="top"><b>' + esc(p.pos) + '</b>' + (h || vis ? '<em>' + (h ? h + 'H' : '') + (vis ? (h ? ' ' : '') + 'V' : '') + '</em>' : '') + UI.stars(p.stars) + '</div>' +
      '<div class="nm">' + fit(surname(p).toUpperCase(), 56) + '</div>' +
      '<div class="st">' + cardList(p, c) + '</div>' +
      '<div class="ln">' + status(p, c, 60) + '</div></div>';
  }
  // Once his list is cut (Recruiting race), where you are on it; otherwise
  // where he's from, as before.
  function cardList(p, c) {
    if (p.status === 0 && p.cut) return Core.isOut(p, c.pool.user.uid) ? '<span class="rbc-ui-bad">OUT</span>' : '<span class="rbc-ui-gold">TOP ' + p.cut + '</span>';
    return '<span class="rbc-ui-dim">' + esc(p.kind === 'T' ? tla(c, p.from).slice(0, 6) : p.st) + '</span>';
  }
  function hoursFrame(c, x, w) {
    var can = c.hours, left = Math.max(0, can - used(c.pool)), auto = root.RBC27Settings && root.RBC27Settings.get('autoRecruit');
    return frame(x, 233, w, 26, 'HOURS ' + left + 'H / ' + can + 'H' + (auto ? ' &middot; AUTO' : '')) +
      '<div class="rbc-ui-bar" style="' + at(x + 7, 242, w - 14, 11) + ';--rbc-ui-barfill:#b59e65"><i style="width:' + (can ? Math.round(left / can * 100) : 0) + '%"></i></div>';
  }
  var ACTION = {portal1: 'NEXT WEEK', portal2: 'CLOSE PORTAL', round1: 'MAKE OFFERS', round2: 'FINAL OFFERS'};
  // Home (season), hours, and the round's action button.
  function bottomBar(c) {
    var h = '';
    if (st.mode === 'season') h += UI.icon('home', {label: 'Done', attrs: {'data-rc': 'close', style: at(5, 230, 32, 31)}});
    h += hoursFrame(c, 46, 196);
    if (st.mode === 'round') h += btn(ACTION[st.phase], 'offers', 358, 232, 108, 30);
    return h;
  }
  // The three tabs under the title.
  function tabs() {
    var t = [['board', 'MY BOARD', 92], ['rec', 'RECOMMENDED', 112], ['all', portalPhase() ? 'PORTAL' : 'ALL', 64]];
    if (st.mode === 'season' && RBC27.on('rosterOutlook')) t.push(['outlook', 'ROSTER OUTLOOK', 125]);
    var x = 240 - (t.reduce(function (w, tab) { return w + tab[2] + 6; }, -6)) / 2, h = '';
    t.forEach(function (v) { h += btn(v[1], 'tab', x, 31, v[2], 17, 'rc-tab' + (st.view === v[0] ? ' rbc-ui-sel' : ''), {'data-v': v[0]}); x += v[2] + 6; });
    return h;
  }
  function viewBoard(c) {
    var list = boardList(c), pages = Math.max(1, Math.ceil(list.length / CARDS));
    st.page = Math.min(st.page, pages - 1);
    var h = portalPhase() ? portalFrame(c) : weekFrame(c);
    if (!list.length) {
      h += frame(196, 92, 252, 80, 'EMPTY BOARD') + text(206, 114, 'TAP RECOMMENDED TO ADD ' + (portalPhase() ? 'TRANSFERS' : 'PROSPECTS') + ' IN ONE TAP.', 'width:' + gp(232) + ';text-align:center;white-space:normal;line-height:' + gp(12));
    }
    list.slice(st.page * CARDS, st.page * CARDS + CARDS).forEach(function (p, i) { h += cardHtml(p, c, 184 + (i % 4) * 70, 54 + Math.floor(i / 4) * 86); });
    if (pages > 1) h += text(184, 221, '<span class="rbc-ui-dim">PAGE ' + (st.page + 1) + '/' + pages + '</span>', 'width:' + gp(274) + ';text-align:center');
    h += tri('l', 'prev', 168, 118, st.page > 0) + tri('r', 'next', 466, 118, st.page < pages - 1);
    return h + bottomBar(c);
  }

  // ---- THIS WEEK: what happened, and who needs you ------------------------------
  // From the last week / round the engine remembered (pool.last, kept in the
  // save) plus the board right now. Words only, never the numbers.
  function weekItems(c) {
    var pool = c.pool, me = pool.user.uid, L = pool.last, out = [], seen = {};
    function add(p, tag, cls, why) { if (p && !seen[p.id + tag]) { seen[p.id + tag] = 1; out.push({p: p, tag: tag, cls: cls, why: why, line: why}); } }
    if (L) {
      L.commits.forEach(function (x) {
        var p = byId(c, x[0]);
        if (!p) return;
        if (x[1] === me) add(p, 'COMMITTED', 'rbc-ui-gold', p.kind === 'T' ? 'TRANSFERS TO YOU' : 'COMMITTED TO YOU');
        else if (p.board) add(p, 'LOST', 'rbc-ui-bad', 'COMMITTED TO ' + tla(c, x[1]));
      });
      L.flips.forEach(function (x) {
        var p = byId(c, x[0]);
        if (x[2] === me) add(p, 'FLIPPED', 'rbc-ui-good', 'FLIPPED TO YOU');
        else if (x[1] === me) add(p, 'FLIPPED', 'rbc-ui-bad', 'FLIPPED TO ' + tla(c, x[2]));
      });
      // His list narrowed: whether you made it (board players you had hours on).
      (L.cuts || []).forEach(function (x) {
        var p = byId(c, x[0]);
        if (!p || p.status !== 0) return;
        if (!x[2]) add(p, 'CUT', 'rbc-ui-bad', x[3] > 0 ? 'CUT YOU · ' + x[3] + 'H BACK' : 'CUT YOU FROM HIS LIST');
        else add(p, 'CUT', 'rbc-ui-good', x[1] <= 3 ? 'YOU ARE A FINALIST' : 'YOU MADE HIS TOP ' + x[1]);
      });
      L.visits.forEach(function (x) {
        var p = byId(c, x[0]), from = x[1], to = x[2];
        if (!p || p.status === 1 && p.to === me) return;
        add(p, 'VISIT', 'rbc-ui-good', to === 1 && from > 1 ? 'VISIT: NOW HIS TOP SCHOOL' : from > 3 && to <= 3 ? 'VISIT: INTO HIS TOP 3' :
          to < from ? 'VISIT: MOVED UP HIS LIST' : x[3] ? 'VISIT: ENJOYED IT' : 'VISIT: QUIET, AFTER A LOSS');
      });
    }
    // Needs your attention: a close race on your board, a visit coming up.
    var b = bar(c.o);
    boardList(c).forEach(function (p) {
      if (p.status !== 0 || !planNow(p, me)) return;
      var lead = leader(p, c);
      if (lead && lead.uid !== me && p.user >= b.at * 0.65 && Math.abs(p.user - lead.v) < b.lead) add(p, 'CLOSE RACE', 'rbc-ui-gold', 'CLOSE RACE WITH ' + lead.name.toUpperCase());
    });
    var now = Number(c.m.gmlweek) || 0;
    (pool.user.visits || []).slice().sort(function (a, b) { return Core.userWeek(pool, a) - Core.userWeek(pool, b); }).forEach(function (id) {
      var p = byId(c, id), wk = Core.userWeek(pool, id);
      if (p) add(p, 'VISIT SET', '', wk > 0 ? (wk === now ? 'VISITS THIS WEEK' : 'VISIT: WK ' + wk) : st.canVisit ? 'VISITS THIS WEEK' : 'VISIT: NEXT GAME');
    });
    // A rival has his next weekend: your board players visiting someone else soon.
    if (c.o.book && st.mode === 'season') boardList(c).forEach(function (p) {
      if (p.status !== 0 || Core.userWeek(pool, p.id) >= 0) return;
      var b = (p.booked || []).filter(function (x) { return x[1] <= now + 1; }).sort(function (x, y) { return x[1] - y[1]; })[0];
      if (b) add(p, 'RIVAL VISIT', 'rbc-ui-bad', 'VISITS ' + tla(c, b[0]) + (b[1] === now ? ' THIS WEEK' : ' WK ' + b[1]));
    });
    return out;
  }
  function itemsHtml(items, x, y, w, max) {
    var h = '<div class="rc-wk" style="' + at(x, y, w, max * 25) + '">';
    items.slice(0, max).forEach(function (it) {
      h += '<div' + (it.p.id ? ' data-rc="card" data-id="' + it.p.id + '"' : '') + '>' + (it.p.pos ? fit(it.p.pos + ' ' + initialName(it.p), w) : '&nbsp;') +
        '<i class="' + (it.cls || 'rbc-ui-dim') + '">' + fit(it.line || it.why, w) + '</i></div>';
    });
    return h + '</div>';
  }
  function weekFrame(c) {
    var items = weekItems(c), me = c.pool.user.uid;
    var full = c.me && c.pool.prospects.filter(function (p) { return p.status > 0 && p.status < 3 && p.to === me; }).length >= c.me.open;
    var title = st.mode === 'season' ? 'THIS WEEK' : c.pool.last && /^R/.test(String(c.pool.last.w)) ? 'LAST ROUND' : 'OFFER ROUNDS';
    var h = frame(10, 54, 156, 172, title);
    // Portal wants: your players who'd likely enter the portal (two at most).
    if (st.mode === 'season' && R().portalWatch) {
      R().portalWatch(c.m).slice(0, 2).reverse().forEach(function (x) {
        items.unshift({p: {id: 0, pos: x.pos, name: x.name}, tag: 'UNHAPPY', cls: 'rbc-ui-bad', line: 'RISK: ' + x.why});
      });
    }
    if (full) items.unshift({p: {id: 0, pos: '', name: ''}, tag: 'CLASS FULL', cls: 'rbc-ui-gold', line: 'CLASS FULL: NO OPEN SPOTS'});
    if (!items.length) return h + '<div class="rc-wk" style="' + at(18, 64, 142) + '"><div class="rc-plain rbc-ui-dim">' +
      (st.mode === 'season' ? 'NO NEWS YET. ADD PLAYERS FROM RECOMMENDED, GIVE THEM HOURS AND INVITE THEM TO A HOME GAME.' :
        'OFFER HOURS TO THE OPEN PLAYERS ON YOUR BOARD, THEN PRESS ' + ACTION[st.phase] + '.') + '</div></div>';
    h += itemsHtml(items, 18, 64, 142, 6);
    if (items.length > 6) h += text(18, 214, '<span class="rbc-ui-dim">+ ' + (items.length - 6) + ' MORE</span>', 'cursor:pointer" data-rc="more');
    return h;
  }
  // Portal weeks: your players in the portal, open spots, who needs a new plan.
  function portalFrame(c) {
    var pool = c.pool, me = pool.user.uid, h = frame(10, 54, 156, 172, 'PORTAL');
    var commits = pool.prospects.filter(function (p) { return p.status > 0 && p.status < 3 && p.to === me; }).length;
    var mineOut = pool.prospects.filter(function (p) { return p.kind === 'T' && p.from === me; });
    var deciding = mineOut.filter(function (p) { return p.status === 0; }).length;
    var lines = ['<div class="rc-plain">SPOTS OPEN: <span class="rbc-ui-gold">' + Math.max(0, (c.me ? c.me.open : 0) - commits) + '</span></div>',
      '<div class="rc-plain">YOUR PLAYERS IN IT: ' + mineOut.length + (deciding ? ' <span class="rbc-ui-dim">(' + deciding + ' DECIDING)</span>' : '') + '</div>'];
    var h2 = '<div class="rc-wk" style="' + at(18, 64, 142) + '">' + lines.join('') + '</div>';
    var items = mineOut.slice(0, 3).map(function (p) {
      return {p: p, cls: p.status === 0 ? 'rbc-ui-gold' : p.status === 3 ? 'rbc-ui-good' : 'rbc-ui-bad',
        line: p.status === 0 ? (R().portalWhy && R().portalWhy(p, true) ? 'WHY: ' + R().portalWhy(p, true) : 'YOURS: DECIDING') : p.status === 3 ? 'YOURS: STAYING' : 'YOURS: LEFT FOR ' + tla(c, p.to)};
    });
    // A target who went elsewhere frees his hours: he needs a new decision.
    weekItems(c).forEach(function (it) { if (it.tag === 'LOST') it.line = 'NEW PLAN: WENT TO ' + tla(c, it.p.to); items.push(it); });
    return h + h2 + itemsHtml(items, 18, 96, 142, 5);
  }

  // ---- RECOMMENDED: your needs next season, best realistic fits ------------------
  var REASON = {home: 'WANTS TO STAY CLOSE', playing: 'WANTS PLAYING TIME', prestige: 'LIKES YOUR PRESTIGE', winning: 'LIKES A WINNER',
    stability: 'LIKES A STEADY COACH', atmosphere: 'LOVES YOUR GAME DAYS'};
  function barSum(p) { return p.bars[0] + p.bars[1] + p.bars[2] + p.bars[3]; }
  function transferSeasons(p) {
    var n = root.RBC27CollegeEligibility.seasonsLeft(p.age);
    return n + (n === 1 ? ' SEASON LEFT' : ' SEASONS LEFT');
  }
  // One reason per player, the strongest that's true.
  function reason(p, c, need, reach) {
    var f = c.me ? Core.factors(c.me, p) : null, lead = leader(p, c), me = c.pool.user.uid;
    if (p.user >= 20 && (!lead || p.user >= lead.v)) return 'YOU ARE HIS TOP SCHOOL';
    if (p.kind === 'T' && need && barSum(p) > need.best) return 'WOULD START FOR YOU';
    if (p.kind === 'T' && p.age <= 19) return transferSeasons(p);
    // His card's wants, playing time last (every transfer wants it).
    var wants = p.prefs.slice().sort(function (a, b) { return (a === 'playing') - (b === 'playing'); });
    for (var i = 0; f && i < wants.length; i++) {
      var k = wants[i];
      if (f[k] >= .6 && (k !== 'playing' || (need && need.start))) return REASON[k];
    }
    var w = mood(p, c);
    if (p.user && (w === 'HOT' || w === 'LEANING' || w === 'WARM')) return 'ALREADY INTERESTED';
    if (p.kind === 'T') return transferSeasons(p);
    if (f && f.home >= .6) return 'CLOSE TO HOME';
    if (reach >= 1 && p.stars >= 4) return 'TOP TALENT IN RANGE';
    return need && need.start ? 'FILLS A NEED' : 'ADDS DEPTH';
  }
  function recList(c) {
    var me = c.pool.user.uid, T = portalPhase(), reach = Core.reachOf(c.pool, c.byUid, c.o), needs = R().needs(c.m) || [];
    var groups = needs.filter(function (n) { return n.start; }).concat(needs.filter(function (n) { return !n.start && n.depth; }));
    function score(p, n) {
      return p.stars * 2 + reach(p) * 2 + (c.me ? Core.fit(c.me, p) * 3 : 0) + Math.min(p.user, 60) / 15 +
        (T ? root.RBC27CollegeEligibility.seasonsLeft(p.age) * .7 + Math.max(0, barSum(p) - (n ? n.best : 0)) / 4 : 0);
    }
    // Realistic targets: open, the right kind for this phase, and in range or
    // a stretch (long shots stay in ALL for coaches who want to reach).
    var pickable = c.pool.prospects.filter(function (p) {
      return p.status === 0 && (p.kind === 'T') === T && planNow(p, me) && reach(p) >= .6;
    });
    var rows = [];
    groups.forEach(function (n) {
      if (rows.filter(function (r) { return r.group; }).length >= 5) return;
      var top = pickable.filter(function (p) { return p.pos === n.pos; }).sort(function (a, b) { return score(b, n) - score(a, n); }).slice(0, 3);
      if (!top.length) return;
      rows.push({group: n});
      top.forEach(function (p) { rows.push({p: p, why: reason(p, c, n, reach(p))}); });
    });
    if (!rows.length) {
      rows.push({group: {pos: '', start: 0, depth: 0, best: 0}});
      pickable.sort(function (a, b) { return score(b) - score(a); }).slice(0, 9).forEach(function (p) { rows.push({p: p, why: reason(p, c, null, reach(p))}); });
    }
    return rows;
  }
  function groupLabel(n) {
    if (!n.pos) return 'BEST FITS FOR YOU';
    var what = n.start ? 'NEED ' + (n.start > 1 ? n.start + ' STARTERS' : 'A STARTER') : 'NEED DEPTH';
    return (POS_NAME[n.pos] || n.pos) + ' &middot; ' + what + (n.leaving ? ' &middot; ' + n.leaving + ' LEAVING' : '');
  }
  // The + button: add him and prioritize him (or his hours, once added).
  function addCell(p, c) {
    var h = Number(c.pool.user.alloc[p.id]) || 0;
    if (p.board) return '<span class="rbc-ui-gold" style="width:' + gp(34) + ';text-align:center">' + (h ? h + 'H' : '●') + '</span>';
    return UI.button('ADD', {cls: 'rc-add', attrs: {'data-rc': 'qadd', 'data-id': p.id, 'aria-label': 'Add and prioritize', style: 'position:relative;width:' + gp(34)}});
  }
  var REC_ROWS = 10;
  function viewRec(c) {
    var rows = recList(c), pages = Math.max(1, Math.ceil(rows.length / REC_ROWS));
    st.page = Math.min(st.page, pages - 1);
    var h = '<div class="rbc-ui-frame" style="' + at(22, 54, 436, 172) + '"><div class="rbc-ui-ft rbc-ui-cols">' +
      '<span style="left:' + gp(10) + '">NAME</span><span style="left:' + gp(124) + '">STARS</span><span style="left:' + gp(180) + '">' + (portalPhase() ? 'FROM' : 'HOME') +
      '</span><span style="left:' + gp(222) + '">WHY</span>' + (pages > 1 ? '<span style="right:' + gp(10) + '">' + (st.page + 1) + '/' + pages + '</span>' : '') + '</div></div>';
    h += '<div style="' + at(30, 62, 420) + '">';
    rows.slice(st.page * REC_ROWS, st.page * REC_ROWS + REC_ROWS).forEach(function (r) {
      if (r.group) { h += '<div class="rbc-ui-row rc-grp">' + groupLabel(r.group) + '</div>'; return; }
      var p = r.p;
      h += '<div class="rbc-ui-row rbc-ui-tap" data-rc="card" data-id="' + p.id + '">' +
        '<span style="width:' + gp(114) + '">' + fit(p.pos + ' ' + initialName(p), 110) + '</span>' +
        '<span style="width:' + gp(56) + '">' + UI.stars(p.stars) + '</span>' +
        '<span style="width:' + gp(42) + '">' + esc(p.kind === 'T' ? tla(c, p.from).slice(0, 5) : p.st) + '</span>' +
        '<span style="width:' + gp(170) + '" class="rbc-ui-dim">' + esc(r.why) + '</span>' + addCell(p, c) + '</div>';
    });
    if (!rows.length) h += '<div class="rbc-ui-row rbc-ui-dim">NOBODY TO RECOMMEND RIGHT NOW.</div>';
    h += '</div>' + tri('l', 'prev', 4, 124, st.page > 0) + tri('r', 'next', 466, 124, st.page < pages - 1);
    return h + bottomBar(c);
  }

  function viewOutlook(c) {
    var needs = R().needs(c.m), current = needs.find(function (n) { return n.pos === st.outlookPos; }) || needs[0];
    var h = frame(22, 55, 185, 171, 'NEXT SEASON');
    if (!current) return h + text(33, 70, 'NO ROSTER DATA') + bottomBar(c);
    st.outlookPos = current.pos;
    h += text(35, 63, 'FINAL / BACK / COMMITS', 'white-space:nowrap');
    needs.forEach(function (n, i) {
      var val = '<span>' + esc(n.pos) + '</span><span>' + [n.leaving, n.have, n.signed].join(' / ') + '</span>';
      h += btn(val, 'outlookpos', 29 + i % 2 * 86, 75 + Math.floor(i / 2) * 24, 82, 22,
        'rc-outlook-pos' + (n.pos === current.pos ? ' rbc-ui-sel' : ''), {'data-v': n.pos,
          'aria-label': (POS_NAME[n.pos] || n.pos) + ' ' + n.leaving + ' in their final year, ' + n.have + ' returning, ' + n.signed + ' committed'});
    });
    var title = (POS_NAME[current.pos] || current.pos) + (current.start ? ' · NEED ' + current.start + ' STARTER' + (current.start === 1 ? '' : 'S') :
      current.depth ? ' · NEED DEPTH' : '');
    h += frame(216, 55, 242, 171, esc(title));
    function list(players, label) {
      return '<div class="rbc-ui-dim" style="margin-top:' + gp(7) + '">' + label + '</div>' +
        (players.length ? players.map(function (p) {
          var fifthNext = c.pool.stage === 'season' && root.RBC27CollegeEligibility.seasonsLeft(p.age) === 2;
          return '<div style="display:flex;justify-content:space-between">' +
            '<span>' + fit((p.name || 'Player').toUpperCase(), fifthNext ? 107 : 160) +
            (fifthNext ? ' <span class="rbc-ui-dim">Y5 NEXT</span>' : '') + '</span>' + UI.stars(p.stars) + '</div>';
        }).join('') : '<div>NONE</div>');
    }
    h += '<div style="' + at(229, 63, 214, 145) + ';overflow:auto;line-height:1.6">' +
      list(current.graduating, 'FINAL YEAR · LEAVING') + list(current.returning, 'PROJECTED RETURNERS') +
      (current.signed ? '<div class="rbc-ui-gold">' + current.signed + ' COMMITTED</div>' : '') + '</div>';
    return h + bottomBar(c) + btn('VIEW RECRUITS', 'outlookrecruits', 319, 232, 132, 30);
  }

  // ---- ALL: plain rows in one frame -----------------------------------------------
  // The LEADER cell once he's off the board (committed, signed, went back),
  // as one word that fits its 52-pixel column.
  function leaderWord(p, c) {
    var me = c.pool.user.uid;
    if (p.kind === 'T' && p.from === me) return p.status === 3 ? fit('STAYING', 50) : '<span class="rbc-ui-bad">' + fit('LEFT: ' + tla(c, p.to), 50) + '</span>';
    if (p.status === 3) return '<span class="rbc-ui-dim">' + 'STAYED' + '</span>';
    if (p.to === me) return '<span class="rbc-ui-gold">' + (p.status === 2 ? 'SIGNED' : 'YOU') + '</span>';
    return '<span class="rbc-ui-dim">' + fit((p.status === 2 ? '' : 'TO ') + tla(c, p.to), 50) + '</span>';
  }
  var SORTS = [['stars', 'STARS'], ['interest', 'YOU'], ['fit', 'FIT']];
  function viewList(c) {
    var list = filtered(c), pages = Math.max(1, Math.ceil(list.length / ROWS)), me = c.pool.user.uid, f = st.filter;
    st.page = Math.min(st.page, pages - 1);
    var sortKey = f.sort;
    var lab = function (k, t) { return sortKey === k ? '<span class="rbc-ui-gold">' + t + '▾</span>' : t; };
    var h = '<div class="rbc-ui-frame" style="' + at(22, 54, 436, 172) + '"><div class="rbc-ui-ft rbc-ui-cols">' +
      '<span style="left:' + gp(10) + '">NAME</span><span style="left:' + gp(118) + '">POS</span><span style="left:' + gp(148) + '">' + lab('stars', 'STARS') + '</span>' +
      '<span style="left:' + gp(196) + '">' + (st.kind === 'T' ? 'FROM' : 'HOME') + '</span><span style="left:' + gp(236) + '">' + lab('interest', 'YOU') + '</span>' +
      '<span style="left:' + gp(300) + '">LEADER</span><span style="left:' + gp(352) + '">HRS</span>' +
      '<span style="right:' + gp(10) + '">' + list.length + (pages > 1 ? ' &middot; ' + (st.page + 1) + '/' + pages : '') + '</span></div></div>';
    var h2 = '<div style="' + at(30, 62, 420) + '">';
    list.slice(st.page * ROWS, st.page * ROWS + ROWS).forEach(function (p) {
      var mine = (p.status === 1 || p.status === 2) && p.to === me, gone = p.status > 0 && !mine || Core.isOut(p, me);
      var uid = p.status === 0 ? Core.openLeader(p, me, function (id) {
        var school = c.byUid[id];
        return !!school && (c.commits[id] || 0) < school.open;
      }, st.revised ? Core.revisedFinalFloor(c.o) : bar(c.o).at) : null;
      var right = p.status !== 0 ? leaderWord(p, c) : uid === me ? '<span class="rbc-ui-gold">YOU</span>' :
        uid == null ? '<span class="rbc-ui-dim">-</span>' : fit(String(tla(c, uid)).toUpperCase(), 50);
      h2 += '<div class="rbc-ui-row rbc-ui-tap' + (gone ? ' rbc-ui-dim' : '') + '" data-rc="card" data-id="' + p.id + '">' +
        '<span style="width:' + gp(110) + '"' + (mine ? ' class="rbc-ui-gold"' : '') + '>' + fit(initialName(p), 106) + '</span>' +
        '<span style="width:' + gp(30) + '">' + esc(p.pos) + '</span>' +
        '<span style="width:' + gp(56) + '">' + UI.stars(p.stars) + '</span>' +
        '<span style="width:' + gp(40) + '">' + esc(p.kind === 'T' ? tla(c, p.from).slice(0, 5) : p.st) + '</span>' +
        '<span style="width:' + gp(64) + '">' + (p.user ? moodHtml(p, c, 62) : '<span class="rbc-ui-dim">-</span>') + '</span>' +
        '<span style="width:' + gp(52) + '">' + right + '</span>' + (planNow(p, me) && p.status === 0 ? addCell(p, c) : '') + '</div>';
    });
    if (!list.length) h2 += '<div class="rbc-ui-row rbc-ui-dim">NO PROSPECTS MATCH.</div>';
    h += h2 + '</div>' + tri('l', 'prev', 4, 124, st.page > 0) + tri('r', 'next', 466, 124, st.page < pages - 1);
    var set = (f.pos ? 1 : 0) + (f.stars ? 1 : 0) + (f.state ? 1 : 0) + (f.likes ? 1 : 0) + (f.status !== 'open' ? 1 : 0);
    var sortName = (SORTS.filter(function (x) { return x[0] === f.sort; })[0] || SORTS[0])[1];
    var hasPortal = portalPhase() || c.pool.prospects.some(function (p) { return p.kind === 'T'; });
    if (st.mode === 'season') h += UI.icon('home', {label: 'Done', attrs: {'data-rc': 'close', style: at(5, 230, 32, 31)}});
    h += btn('FILTER' + (set ? ' (' + set + ')' : ''), 'filter', 46, 232, 78, 30) +
      btn('TOP 4' + UI.stars(1) + '+', 'ftop', 130, 232, 78, 30, f.stars >= 4 ? 'rbc-ui-pick' : '', {'aria-label': 'Top prospects, four stars and up'}) +
      btn('LIKES YOU', 'flikes', 214, 232, 78, 30, f.likes ? 'rbc-ui-pick' : '') +
      btn('SORT: ' + sortName, 'sort', 298, 232, 78, 30);
    if (hasPortal) h += btn(st.kind === 'T' ? 'RECRUITS' : 'PORTAL', 'swap', 382, 232, 78, 30);
    else if (st.mode === 'round') h += btn(ACTION[st.phase], 'offers', 382, 232, 84, 30);
    return h;
  }
  // ---- Filter: a picker page ----------------------------------------------
  function viewFilter(c) {
    var f = st.filter, h = '';
    h += frame(22, 44, 436, 62, 'POSITION');
    ['', 'QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'OLB', 'MLB', 'DB', 'S', 'K', 'P'].forEach(function (p, i) {
      var x = i === 0 ? 32 : 32 + ((i - 1) % 6 + 1) * 60, y = i === 0 ? 54 : i <= 6 ? 54 : 78;
      if (i === 0) y = 66;
      h += btn(p || 'ALL', 'fpos', x, y, i === 0 ? 52 : 54, 20, f.pos === p ? 'rbc-ui-pick' : '', {'data-v': p});
    });
    h += frame(22, 118, 212, 62, 'STARS');
    [[0, 'ANY'], [2, '2+'], [3, '3+'], [4, '4+'], [5, '5']].forEach(function (v, i) {
      h += btn(v[1], 'fstars', i < 3 ? 32 + i * 66 : 65 + (i - 3) * 66, i < 3 ? 128 : 152, 60, 20, Number(f.stars) === v[0] ? 'rbc-ui-pick' : '', {'data-v': v[0]});
    });
    h += frame(246, 118, 212, 62, 'SHOW');
    [['open', 'OPEN'], ['all', 'EVERYONE'], ['need', 'FILLS A NEED']].forEach(function (v, i) {
      h += btn(v[1], 'fstatus', i === 2 ? 256 : 256 + i * 100, i === 2 ? 152 : 128, i === 2 ? 192 : 92, 20, f.status === v[0] ? 'rbc-ui-pick' : '', {'data-v': v[0]});
    });
    h += btn(f.state === 'near' ? 'NEAR YOU' : 'ANYWHERE', 'fnear', 76, 190, 160, 22, f.state === 'near' ? 'rbc-ui-pick' : '');
    h += btn('LIKES YOU', 'flikes', 244, 190, 160, 22, f.likes ? 'rbc-ui-pick' : '');
    h += text(22, 218, '<span class="rbc-ui-dim">' + filtered(c).length + ' MATCH</span>', 'width:' + gp(436) + ';text-align:center');
    h += UI.icon('back', {label: 'Back', attrs: {'data-rc': 'tab', 'data-v': 'all', style: at(5, 230, 32, 31)}}) +
      btn('CLEAR', 'fclear', 188, 232, 104, 30) + UI.icon('next', {label: 'Done', attrs: {'data-rc': 'tab', 'data-v': 'all', style: at(434, 230, 32, 31)}});
    return h;
  }

  // ---- Prospect page (like the player profile) ---------------------------------
  var BAR_NAME = ['SPEED', 'STRENGTH', 'SKILL', 'STAMINA'];
  function viewCard(c) {
    var p = c.pool.prospects.filter(function (x) { return x.id === st.cardId; })[0];
    if (!p) { st.view = st.back || 'board'; return draw(c); }
    var scout = R().scoutReport(c.m, p);
    var me = c.pool.user.uid, known = Core.scouted(p, scout.known), f = c.me ? Core.factors(c.me, p) : null;
    var gems = root.RBC27RecruitGems;
    var gem = gems && gems.active(c.m) && (scout.known || p.kind === 'T' || (p.scout || 0) >= 2) ? gems.info(p.pos, p.gem) : null;
    var nm = p.pos + ' - ' + String(p.name || ('Prospect ' + p.id)).toUpperCase();
    var h = '<div class="rbc-ui-head"><h1 style="font-size:' + gp(nm.length > 22 ? 8 : 16) + '">' + esc(nm) + '</h1></div>';
    var ring = st.ring || [], i = ring.indexOf(p.id);
    h += tri('l', 'cprev', 0, 100, ring.length > 1) + tri('r', 'cnext', 466, 100, ring.length > 1);
    // Who he is.
    h += frame(16, 40, 216, 124, p.kind === 'T' ? 'TRANSFER' : esc(POS_NAME[p.pos] || p.pos));
    // Portal wants: why a transfer left (his age moves to the rating line).
    var why = p.kind === 'T' && R().portalWhy ? R().portalWhy(p) : '';
    var lines = [
      p.kind === 'T' ? 'FROM: ' + esc(String((c.byUid[p.from] || {}).name || '?').toUpperCase()) : 'HOME: ' + esc(p.st),
      why ? 'WHY: <span class="rbc-ui-gold">' + esc(why.replace(/^WANTED /, '')) + '</span>' : p.kind === 'T' ? 'AGE: ' + esc(p.age) : 'CLASS: HIGH SCHOOL',
      'RATING: ' + UI.stars(p.stars) + (why ? ' &middot; AGE ' + esc(p.age) : '')
    ];
    p.prefs.forEach(function (k, j) {
      var v = f ? f[k] : .5, cls = v >= .6 ? 'rbc-ui-good' : v < .35 ? 'rbc-ui-bad' : '';
      lines.push((j ? '&nbsp; &nbsp; &nbsp; ' : 'WANTS: ') + '<span class="' + cls + '">' + esc(WANT[k] || Core.PREF_LABEL[k]) + '</span>');
    });
    if (c.me && p.from !== me) lines.push('REACH: ' + Core.reachWord(Core.reachOf(c.pool, c.byUid, c.o)(p)));
    var myWk = Core.userWeek(c.pool, p.id);
    lines.push(p.visit ? 'VISITED: WEEK ' + p.visit : myWk > 0 ? 'VISIT: <span class="rbc-ui-gold">WK ' + myWk + '</span>' : 'VISIT: NOT YET');
    h += '<div style="' + at(26, 50, 200) + '">' + lines.map(function (l) { return '<div class="rbc-ui-row" style="height:' + gp(14.5) + '">' + l + '</div>'; }).join('') + '</div>';
    // Ratings: white = now, grey = potential (a range until he is scouted).
    h += frame(244, 40, 220, 124, known ? 'RATINGS' : 'RATINGS &middot; POTENTIAL ?');
    BAR_NAME.forEach(function (b, k) {
      var y = 48 + k * 26, now = p.bars[k] * 10, lo = known ? known[k][0] * 10 : 0, hi = known ? known[k][1] * 10 : 0;
      var num = known ? p.bars[k] + '/' + (known[k][0] === known[k][1] ? known[k][0] : known[k][0] + '-' + known[k][1]) : p.bars[k] + '/?';
      var attribute = ['speed', 'strength', 'skill', 'stamina'][k];
      if (gem && gem.trait.attribute === attribute) {
        var current = gems.effective(p.bars[k], gem, attribute);
        now = Math.min(100, current * 10);
        if (known) {
          var first = gems.effective(known[k][0], gem, attribute);
          var last = gems.effective(known[k][1], gem, attribute);
          num = current + '/' + (first === last ? first : first + '-' + last);
          lo = Math.min(100, first * 10);
          hi = Math.min(100, last * 10);
        } else num = current + '/?';
      }
      h += text(254, y, b) + text(254, y, num, 'width:' + gp(200) + ';text-align:right');
      h += '<div class="rbc-ui-bar" style="' + at(254, y + 10, 200, 11) + '">' +
        (hi ? '<i style="position:absolute;left:0;top:0;width:' + hi + '%;background:#55555f"></i><i style="position:absolute;left:0;top:0;width:' + lo + '%;background:#969aa2"></i>' : '') +
        '<i style="position:absolute;left:0;top:0;width:' + now + '%;background:#fff"></i></div>';
    });
    if (gem) {
      h += '<div class="rbc-ui-gold" style="' + at(254, 150, 200, 11) +
        ';display:flex;align-items:center;gap:' + gp(4) + ';white-space:nowrap;font-size:' + gp(6) + '">' +
        '<span style="display:flex;width:' + gp(9) + ';height:' + gp(8) + ';flex:none">' +
        gems.sprite +
        '</span>' + esc(gems.label(gem)) + '</div>';
    } else {
      h += text(254, 152, '<span class="rbc-ui-dim">' + (scout.known ? 'SCOUTED BY COORDINATOR' : !known ? 'NOT SCOUTED' : (p.scout || 0) < 2 ? 'PARTLY SCOUTED' : 'SCOUTED') + '</span>');
    }
    // Who else is after him: his top three as bars (interest out of 100,
    // no numbers), each with its move since last week in green or red, plus
    // how he feels about you as a word.
    h += frame(16, 172, 448, 52, p.status === 0 && p.cut ? (p.cut <= 3 ? 'HIS FINALISTS' : 'HIS TOP ' + p.cut) + (p.cutWk > 0 ? ' &middot; SINCE WK ' + p.cutWk : '') : 'INTEREST');
    var top = Core.race(p, me, 3);
    top.forEach(function (x, k) { h += raceRow(c, x, k, me, 26, 180 + k * 13); });
    if (!top.length) h += text(26, 180, '<span class="rbc-ui-dim">NOBODY YET</span>');
    var open0 = p.status === 0 && p.from !== me;
    var place = open0 && p.user > 0 ? Core.race(p, me).map(function (x) { return x[0]; }).indexOf(me) + 1 : 0;
    var youLine = '<span class="rbc-ui-dim">YOU' + (place > 3 ? ' #' + place : '') + '</span>&nbsp; ' + (open0 ? (p.user ? moodHtml(p, c) + change(p) : '<span class="rbc-ui-dim">NOT IN TOUCH</span>') :
      p.status === 2 ? 'SIGNED ' + (p.to === me ? 'WITH YOU' : tla(c, p.to)) : p.status === 1 ? 'COMMITTED ' + (p.to === me ? 'TO YOU' : tla(c, p.to)) :
      p.status === 3 ? 'WENT BACK' : p.from === me ? 'LEAVING' : '-');
    var right = [youLine];
    var can = p.board && planNow(p, me);
    if (can) {
      right.push(Math.max(0, c.hours - used(c.pool)) + 'H LEFT');
      if (st.mode === 'season' && c.o.book) right.push(visitNote(p, c));
      else if (st.mode === 'season') right.push(st.canVisit ? 'VISITS ' + Core.visitsTaken(p) + '/' + c.o.visitCap :
        (Number(c.m.gmlweek) || 0) < c.o.visitWeek ? 'VISITS FROM WK ' + c.o.visitWeek : 'NO HOME GAME');
    }
    // The schools he cut, in the last line (the VISIT button still shows his visit).
    var cutLine = open0 ? cutNames(p, c, 194) : '';
    if (cutLine) right[Math.min(right.length, 2)] = cutLine;
    h += '<div class="rbc-ui-dim" style="' + at(266, 180, 194) + ';line-height:' + gp(13) + ';white-space:nowrap;overflow:hidden;text-align:right">' + right.join('<br>') + '</div>';
    // Actions: hours, visit, board.
    h += UI.icon('back', {label: 'Back', attrs: {'data-rc': 'cback', style: at(5, 230, 32, 31)}});
    if (can) {
      var hrs = Number(c.pool.user.alloc[p.id]) || 0;
      h += btn('−', 'hminus', 46, 232, 30, 30) + text(78, 243, '<span class="' + (hrs ? 'rbc-ui-gold' : '') + '">' + hrs + 'H</span>', 'width:' + gp(40) + ';text-align:center') + btn('+', 'hplus', 120, 232, 30, 30);
      if (st.mode === 'season' && c.o.book) h += visitButton(p, c);
      else if (st.mode === 'season') {
        var on = (c.pool.user.visits || []).indexOf(p.id) >= 0, full = Core.visitsTaken(p) >= c.o.visitCap;
        var vOff = p.visit || (full && !on) || !st.canVisit;
        h += btn(p.visit ? 'VISITED' : full && !on ? 'NO VISITS' : 'VISIT', 'visit', 158, 232, 96, 30, vOff ? 'rbc-ui-off' : on ? 'rbc-ui-pick' : '', vOff ? {disabled: 'disabled'} : null);
      }
    }
    if (scout.left && st.mode === 'season')
      h += btn('SCOUT ' + scout.left, 'scout', 260, 232, 62, 30, '', {'aria-label': 'Use a coordinator scouting report. ' + scout.left + ' left'});
    if (p.status < 2 && st.mode !== 'signed' && !(p.status > 0 && p.to === me) && !(p.kind === 'T' && p.from === me))
      h += btn(p.board ? 'DROP' : 'ADD TO BOARD', 'toggle', p.board ? 366 : 326, 232, p.board ? 100 : 140, 30);
    return h;
  }

  // "HE CUT OSU, KENT, +2": the other schools he dropped from his list, as
  // many as fit w game pixels.
  function cutNames(p, c, w) {
    var me = c.pool.user.uid, names = (p.out || []).filter(function (x) { return x[0] !== me; }).map(function (x) { return tla(c, x[0]); });
    if (!names.length) return '';
    var line = 'HE CUT ' + names[0];
    for (var i = 1; i < names.length; i++) {
      var more = names.length - i - 1, next = line + ', ' + names[i];
      if (textEm(next + (more ? ', +' + more : '')) * 8 > w) return esc(line + ', +' + (names.length - i));
      line = next;
    }
    return esc(line);
  }

  // ---- Booked visits (Core.book): pick one of your home games -------------------
  // Only his top 3 schools can invite him, and he takes one visit a weekend:
  // a week another school booked first is gone. The picker shows your home
  // games left, which are open and which a rival has.
  function visitWhy(p, c, week) { return Core.canBook(c.pool, p, week, Number(c.m.gmlweek) || 0, c.o, R().homeGames(c.m).map(function (g) { return g.week; })); }
  function visitOpen(p, c) { // any home game left he could visit?
    return R().homeGames(c.m).some(function (g) { return visitWhy(p, c, g.week) === ''; });
  }
  function visitNote(p, c) {
    var wk = Core.userWeek(c.pool, p.id);
    if (p.visit) return 'VISITED WK ' + p.visit;
    if (wk > 0) return '<span class="rbc-ui-gold">VISIT WK ' + wk + '</span>';
    if (!Core.inTop(p, c.pool.user.uid, c.pool.user.uid, c.o)) return 'VISITS: HIS TOP 3 ONLY';
    if (Core.visitsPlanned(c.pool, p) >= c.o.visitCap) return 'NO VISITS LEFT';
    return visitOpen(p, c) ? 'VISITS ' + Core.visitsTaken(p) + '/' + c.o.visitCap : 'NO OPEN HOME GAME';
  }
  function visitButton(p, c) {
    var wk = Core.userWeek(c.pool, p.id);
    if (p.visit) return btn('VISITED', 'visit', 158, 232, 96, 30, 'rbc-ui-off', {disabled: 'disabled'});
    if (wk > 0) return btn('VISIT WK ' + wk, 'visit', 158, 232, 96, 30, 'rbc-ui-pick');
    var top = Core.inTop(p, c.pool.user.uid, c.pool.user.uid, c.o), ok = top && Core.visitsPlanned(c.pool, p) < c.o.visitCap && visitOpen(p, c);
    return btn(!top ? 'NOT TOP 3' : 'VISIT', 'visit', 158, 232, 96, 30, ok ? '' : 'rbc-ui-off', ok ? null : {disabled: 'disabled'});
  }
  var WHY = {CUT: 'CUT YOU', TAKEN: '', FULL: 'FULL: 3 VISITORS', WEEK: 'TOO EARLY', TOP: 'NOT IN HIS TOP 3', CAP: 'NO VISITS LEFT', VISITED: 'VISITED'};
  function viewVisit(c) {
    var p = byId(c, st.cardId);
    if (!p) { st.view = 'card'; return viewCard(c); }
    var me = c.pool.user.uid, mine = Core.userWeek(c.pool, p.id), games = R().homeGames(c.m);
    var h = text(20, 31, esc(p.pos + ' ' + initialName(p)) + ' &nbsp;' + UI.stars(p.stars), 'width:' + gp(440) + ';text-align:center');
    h += frame(70, 48, 340, 176, 'YOUR HOME GAMES');
    if (!games.length) h += text(80, 70, '<span class="rbc-ui-dim">NO HOME GAMES LEFT THIS SEASON.</span>', 'width:' + gp(320) + ';text-align:center');
    games.slice(0, 7).forEach(function (g, i) {
      var y = 60 + i * 22, why = visitWhy(p, c, g.week), by = Core.bookedBy(c.pool, p, g.week);
      var label = 'WK ' + g.week + ' &nbsp;VS ' + esc(String(g.opp).toUpperCase());
      if (g.week === mine) h += btn(label + ' &middot; BOOKED', 'vbook', 80, y, 320, 19, 'rbc-ui-pick', {'data-v': 0});
      else if (!why) h += btn(label + ' &middot; OPEN', 'vbook', 80, y, 320, 19, '', {'data-v': g.week});
      else h += btn(label + ' &middot; ' + (why === 'TAKEN' ? tla(c, by) + ' VISIT' : WHY[why] || why), 'vbook', 80, y, 320, 19, 'rbc-ui-off', {disabled: 'disabled'});
    });
    h += text(20, 228, '<span class="rbc-ui-dim">ONE VISIT A WEEKEND. ' + (mine > 0 ? 'TAP YOUR WEEK TO CANCEL.' : 'RIVALS BOOK AHEAD TOO.') + '</span>', 'width:' + gp(440) + ';text-align:center');
    h += UI.icon('back', {label: 'Back', attrs: {'data-rc': 'vback', style: at(5, 230, 32, 31)}});
    return h;
  }

  var OFFER_RESULT = {
    full: 'NO SPOT LEFT',
    cut: 'CUT YOU',
    interest: 'NEEDED MORE INTEREST',
    outbid: 'RIVAL LED',
    roster: 'ROSTER MOVE FAILED',
    nooffer: 'NO OFFER SENT'
  };

  function openSpots(c) { return Math.max(0, (c.me ? c.me.open : 0) - myCommits(c)); }

  function canAcceptOffer(p, c) {
    if (Core.isOut(p, c.pool.user.uid)) return false;
    var rival = leader(p, c);
    return p.ready || (p.user >= Core.revisedFinalFloor(c.o) && (!rival || p.user >= rival.v));
  }

  function offerTargets(c) {
    return c.pool.prospects.filter(function (p) {
      return p.status === 0 && p.from !== c.pool.user.uid && !Core.isOut(p, c.pool.user.uid) && (p.board || canAcceptOffer(p, c));
    }).sort(function (a, b) {
      return Number(!!b.ready) - Number(!!a.ready) || b.user - a.user || b.stars - a.stars || a.id - b.id;
    });
  }

  function openOffers(c) {
    st.offerPool = c.pool;
    st.view = 'plan'; st.page = 0; st.newsOpen = false;
    if (!st.offerPlanStarted && root.RBC27Settings && root.RBC27Settings.get('autoRecruit')) {
      st.offerIds = Core.autoOfferIds(c.pool, c.me, offerTargets(c).filter(function (p) { return canAcceptOffer(p, c) && Core.yoursToRecruit(c.o, p); }));
    }
    st.offerPlanStarted = true;
  }

  // Offer Day NEEDS: each position you still need (starters, else depth),
  // OK once your offers cover it, SHORT if not, DONE when commits filled it.
  function needsFrame(c, ids) {
    var h = frame(10, 43, 134, 157, 'NEEDS'), offered = {};
    ids.forEach(function (id) { var p = byId(c, id); if (p) offered[p.pos] = (offered[p.pos] || 0) + 1; });
    var rows = (R().needs(c.m) || []).filter(function (n) { return n.start || n.depth || n.signed; }).slice(0, 9);
    if (!rows.length) return h + text(18, 54, '<span class="rbc-ui-dim">NO NEEDS LEFT</span>');
    h += '<div style="' + at(18, 52, 120) + '">';
    rows.forEach(function (n) {
      var need = n.start || n.depth, word = !need ? ['rbc-ui-dim', 'DONE'] : (offered[n.pos] || 0) >= need ? ['rbc-ui-good', 'OK'] : ['rbc-ui-gold', 'SHORT'];
      h += '<div class="rbc-ui-row"><span style="width:' + gp(30) + '">' + esc(n.pos) + '</span><span style="width:' + gp(48) + '">NEED ' + need +
        '</span><span class="' + word[0] + '" style="width:' + gp(42) + ';text-align:right">' + word[1] + '</span></div>';
    });
    return h + '</div>';
  }
  function viewOfferPlan(c) {
    var ids = st.offerIds, spots = openSpots(c);
    var list = offerTargets(c), rank = new Map(ids.map(function (id, i) { return [id, i + 1]; }));
    list.sort(function (a, b) { return (rank.get(a.id) || Infinity) - (rank.get(b.id) || Infinity); });
    var pages = Math.max(1, Math.ceil(list.length / 7));
    st.page = Math.min(st.page, pages - 1);
    var h = needsFrame(c, ids) + frame(160, 43, 306, 157, 'YOUR OFFERS, IN ORDER');
    list.slice(st.page * 7, st.page * 7 + 7).forEach(function (p, i) {
      var place = rank.get(p.id), y = 52 + i * 20;
      var transfer = p.kind === 'T', years = root.RBC27CollegeEligibility.seasonsLeft(transfer ? p.age : 18);
      h += btn(place ? '#' + place : 'OFFER', 'offerpick', 168, y, 50, 19, place ? 'rbc-ui-pick' : '',
        {'data-id': p.id, 'aria-label': (place ? 'Remove offer for ' : 'Offer ') + p.name});
      h += '<div class="rbc-ui-row" style="' + at(224, y, 208, 19) + '"><span style="width:' + gp(28) + '">' + esc(p.pos) +
        '</span><span style="width:' + gp(86) + '"' + (transfer ? ' title="Transfer, ' + years + ' seasons left"' : '') + '>' +
        fit(initialName(p) + (transfer ? ' · TR' : ''), 84) +
        '</span><span style="width:' + gp(46) + '">' + UI.stars(p.stars) + '</span><span style="width:' + gp(48) + '">' + moodHtml(p, c, 46) + '</span></div>';
      if (place > 1) h += btn('↑', 'offerup', 434, y, 24, 19, '', {'data-id': p.id, 'aria-label': 'Move ' + p.name + ' up'});
    });
    if (!list.length) h += text(172, 66, 'NO PROSPECTS TO OFFER.');
    h += tri('l', 'prev', 146, 110, st.page > 0) + tri('r', 'next', 466, 110, st.page + 1 < pages);
    if (pages > 1) h += text(386, 210, 'PAGE ' + (st.page + 1) + '/' + pages, 'width:' + gp(80) + ';text-align:right');
    h += text(10, 210, '<span class="rbc-ui-dim">OFFERS GO OUT IN ORDER. EXTRAS ARE BACKUPS.</span>');
    h += text(22, 237, spots + ' OPEN · ' + ids.length + ' OFFERS');
    h += btn('MANAGE ROSTER', 'offerroster', 155, 232, 143, 30);
    return h + btn(ids.length ? 'CONFIRM OFFERS' : 'SIGN CLASS', 'offerconfirm', 310, 232, 148, 30);
  }

  function offerResults(c) {
    return c.pool.prospects.filter(function (p) {
      return !!OFFER_RESULT[p.offerResult] && p.to !== c.pool.user.uid;
    }).sort(function (a, b) { return b.stars - a.stars; });
  }

  function viewOfferResults(c) {
    var list = offerResults(c), pages = Math.max(1, Math.ceil(list.length / 8));
    st.page = Math.min(st.page, pages - 1);
    var h = frame(24, 46, 432, 162, 'OFFER RESULTS');
    list.slice(st.page * 8, st.page * 8 + 8).forEach(function (p, i) {
      var dest = p.status === 3 ? ' · RETURNED' : p.to > 0 ? ' · ' + tla(c, p.to) : '';
      h += text(34, 57 + 18 * i, esc(initialName(p) + ' · ' + OFFER_RESULT[p.offerResult] + dest));
    });
    return h + tri('l', 'prev', 0, 110, st.page > 0) + tri('r', 'next', 466, 110, st.page + 1 < pages) +
      btn('BACK', 'resultback', 350, 232, 106, 30);
  }

  // ---- Signing Day --------------------------------------------------------------
  function viewSigned(c) {
    var h = text(40, 31, esc(st.news || ''), 'width:' + gp(400) + ';text-align:center');
    h += frame(14, 44, 250, 178, 'YOUR CLASS (' + st.signed.length + ')');
    h += '<div style="' + at(24, 54, 234) + '">';
    st.signed.slice(0, 10).forEach(function (p) {
      h += '<div class="rbc-ui-row" data-rc="card" data-id="' + p.id + '"><span style="width:' + gp(34) + '">' + esc(p.pos) + '</span>' +
        '<span style="width:' + gp(130) + '">' + fit(initialName(p), 126) + '</span><span style="width:' + gp(56) + '">' + UI.stars(p.stars) + '</span></div>';
    });
    if (!st.signed.length) h += '<div class="rbc-ui-row rbc-ui-dim">NOBODY SIGNED WITH YOU.</div>';
    if (st.signed.length > 10) h += '<div class="rbc-ui-row rbc-ui-dim">+ ' + (st.signed.length - 10) + ' MORE</div>';
    h += '</div>' + frame(274, 44, 192, 178, 'TOP CLASSES');
    h += '<div style="' + at(284, 54, 176) + '">' + (st.topList || []).map(function (x, i) {
      return '<div class="rbc-ui-row' + (x.me ? ' rbc-ui-gold' : '') + '"><span style="width:' + gp(18) + '">' + (i + 1) + '</span><span style="width:' + gp(114) + '">' + esc(x.name.toUpperCase()) + '</span><span style="width:' + gp(44) + ';text-align:right">' + x.score + '</span></div>';
    }).join('') + '</div>';
    h += text(46, 242, '<span class="rbc-ui-dim">YOUR CLASS JOINS THE ROSTER NOW.</span>') +
      UI.icon('next', {label: 'Continue', attrs: {'data-rc': 'finish', style: at(434, 230, 32, 31)}});
    if (offerResults(c).length) {
      h += btn('OFFER RESULTS', 'results', 294, 231, 130, 27);
    }
    return h;
  }

  // ---- Portal recap: who came, who left, who stayed -----------------------------
  function viewRecap(c) {
    var pool = c.pool, me = pool.user.uid, h = '';
    var inc = pool.prospects.filter(function (p) { return p.kind === 'T' && p.status === 1 && p.to === me; });
    var dep = pool.prospects.filter(function (p) { return p.kind === 'T' && p.from === me && p.status === 1 && p.to !== me; });
    var ret = pool.prospects.filter(function (p) { return p.kind === 'T' && p.from === me && p.status === 3; });
    var commits = pool.prospects.filter(function (p) { return (p.status === 1 || p.status === 2) && p.to === me; }).length;
    function col(x, title, list, why) {
      var o = frame(x, 52, 148, 160, title + ' (' + list.length + ')') + '<div style="' + at(x + 8, 62, 134) + '">';
      list.slice(0, 9).forEach(function (p) {
        o += '<div class="rbc-ui-row rbc-ui-tap" data-rc="card" data-id="' + p.id + '"><span style="width:' + gp(28) + '">' + esc(p.pos) + '</span><span style="width:' + gp(why ? 72 : 106) + '">' + fit(initialName(p), why ? 70 : 102) + '</span>' +
          (why ? '<span class="rbc-ui-dim" style="width:' + gp(34) + ';text-align:right">' + esc(why(p)) + '</span>' : '') + '</div>';
      });
      if (!list.length) o += '<div class="rbc-ui-row rbc-ui-dim">NOBODY</div>';
      return o + '</div>';
    }
    h += col(12, 'INCOMING', inc) + col(166, 'DEPARTING', dep, function (p) { return tla(c, p.to).slice(0, 4); }) + col(320, 'RETURNING', ret);
    h += text(12, 218, 'SPOTS LEFT FOR FRESHMEN: <span class="rbc-ui-gold">' + Math.max(0, (c.me ? c.me.open : 0) - commits) + '</span>', 'width:' + gp(330));
    h += btn('OFFER ROUNDS', 'recapok', 346, 232, 120, 30);
    return h;
  }

  // ---- Frame of every page --------------------------------------------------
  var ROUND_NAME = {portal1: 'PORTAL WK 1', portal2: 'PORTAL WK 2', round1: 'OFFER ROUND 1', round2: 'OFFER ROUND 2'};
  function portalPhase() { return st.mode === 'round' && st.phase.indexOf('portal') === 0; }
  function myCommits(c) { var me = c.pool.user.uid; return c.pool.prospects.filter(function (p) { return (p.status === 1 || p.status === 2) && p.to === me; }).length; }
  function draw(c) {
    var commits = myCommits(c), tabbed = st.mode !== 'signed' && (st.view === 'board' || st.view === 'rec' || st.view === 'all' || st.view === 'outlook');
    var title = st.view === 'plan' ? 'OFFER DAY' : st.view === 'results' ? 'RECRUITING RESULTS' : st.view === 'filter' ? 'FILTER' : st.view === 'recap' ? 'PORTAL CLOSED' : st.view === 'visit' ? 'OFFICIAL VISIT' :
      st.mode === 'season' ? 'RECRUITING' : st.mode === 'signed' ? 'SIGNING DAY' : ROUND_NAME[st.phase];
    var h = '<div class="rbc-ui-stage">';
    if (st.view !== 'card') {
      h += UI.header(title, {right: st.mode === 'season' ? 'WK ' + (Number(c.m.gmlweek) || 0) : st.mode === 'signed' ? 'CLASS ' + st.signed.length : null});
      if (st.mode !== 'signed') h += '<div class="rbc-ui-panel rbc-ui-pill" style="left:' + gp(8) + '">CLASS ' + commits + '/' + (c.me ? c.me.open : '?') + '</div>';
    }
    if (tabbed) h += tabs();
    h += st.view === 'card' ? viewCard(c) : st.view === 'visit' ? viewVisit(c) : st.view === 'all' ? viewList(c) : st.view === 'rec' ? viewRec(c) : st.view === 'outlook' ? viewOutlook(c) : st.view === 'filter' ? viewFilter(c) :
      st.view === 'plan' ? viewOfferPlan(c) : st.view === 'results' ? viewOfferResults(c) : st.view === 'recap' ? viewRecap(c) : st.mode === 'signed' ? viewSigned(c) : viewBoard(c);
    if (st.newsOpen) {
      h += '<div class="rc-pop">' + UI.header('NEWS') + frame(52, 60, 376, 130, '') +
        '<div class="rc-text" style="' + at(64, 72, 352) + ';text-align:center;line-height:1.6;max-height:' + gp(112) + ';overflow:hidden">' + (st.newsMarkup || esc(st.news || '')) + '</div>' +
        btn('CONTINUE', 'newsok', 346, 220, 100, 30) + '</div>';
    }
    screen.innerHTML = h + '</div>';
  }
  function render() {
    var c = context();
    if (!c) { close(); return; }
    draw(c);
  }
  function onClick(e) {
    var t = e.target.closest && e.target.closest('[data-rc]');
    if (!t || t.disabled) return;
    var act = t.getAttribute('data-rc'), c = context();
    if (!c) return;
    var f = st.filter;
    switch (act) {
      case 'close': close(); return;
      case 'newsok': st.newsOpen = false; st.newsMarkup = ''; break;
      case 'more': st.newsMarkup = ''; st.news = weekItems(c).map(function (it) { return String(it.p.name || '').toUpperCase() + ': ' + it.line; }).join(' · '); st.newsOpen = true; break;
      case 'tab': st.view = t.getAttribute('data-v'); st.page = 0; break;
      case 'outlookpos': st.outlookPos = t.getAttribute('data-v'); break;
      case 'outlookrecruits':
        st.filter = {pos: st.outlookPos, stars: 0, state: '', status: 'open', likes: false, sort: 'stars'};
        st.kind = 'H'; st.page = 0; st.view = 'all'; break;
      case 'recapok': st.view = 'board'; st.page = 0; break;
      case 'offerpick': case 'offerup': {
        var id = Number(t.getAttribute('data-id')), ids = st.offerIds, rank = ids.indexOf(id);
        if (act === 'offerup' && rank > 0) {
          ids[rank] = ids[rank - 1];
          ids[rank - 1] = id;
        } else if (act === 'offerpick') {
          var op = byId(c, id);
          if (rank < 0 && op && headCoachs(op, c)) return;
          if (rank < 0) ids.push(id); else ids.splice(rank, 1);
        }
        break;
      }
      case 'offerroster': manageOfferRoster(c); return;
      case 'offerconfirm': signing({ids: st.offerIds}); return;
      case 'results': st.resultBack = st.view; st.view = 'results'; st.page = 0; break;
      case 'resultback': st.view = st.resultBack; st.page = 0; break;
      case 'swap': st.kind = st.kind === 'T' ? 'H' : 'T'; st.page = 0; break;
      case 'ftop': f.stars = f.stars >= 4 ? 0 : 4; st.page = 0; break;
      case 'flikes': f.likes = !f.likes; st.page = 0; break;
      case 'qadd': var pq = byId(c, Number(t.getAttribute('data-id'))); if (pq) quickAdd(pq, c); return;
      case 'filter': st.view = 'filter'; break;
      case 'sort': var k = SORTS.map(function (x) { return x[0]; }); f.sort = k[(k.indexOf(f.sort) + 1) % k.length]; st.page = 0; break;
      case 'prev': st.page = Math.max(0, st.page - 1); break;
      case 'next': st.page++; break;
      case 'fpos': f.pos = t.getAttribute('data-v'); st.page = 0; break;
      case 'fstars': f.stars = Number(t.getAttribute('data-v')); st.page = 0; break;
      case 'fstatus': f.status = t.getAttribute('data-v'); st.page = 0; break;
      case 'fnear': f.state = f.state === 'near' ? '' : 'near'; st.page = 0; break;
      case 'fclear': st.filter = {pos: '', stars: 0, state: '', status: 'open', likes: false, sort: f.sort}; st.page = 0; break;
      case 'card':
        st.back = st.view; st.cardId = Number(t.getAttribute('data-id'));
        st.ring = (st.view === 'all' ? filtered(c) : st.view === 'rec' ? recList(c).filter(function (r) { return r.p; }).map(function (r) { return r.p; }) :
          st.mode === 'signed' ? st.signed : boardList(c)).map(function (p) { return p.id; });
        st.view = 'card'; break;
      case 'cback': st.view = st.back || 'board'; break;
      case 'cprev': case 'cnext':
        var r = st.ring || [], i = r.indexOf(st.cardId);
        if (r.length) st.cardId = r[(i + (act === 'cnext' ? 1 : -1) + r.length) % r.length];
        break;
      case 'hminus': case 'hplus':
        var p1 = byId(c, st.cardId); if (p1) setHours(p1, (Number(c.pool.user.alloc[p1.id]) || 0) + (act === 'hplus' ? STEP : -STEP)); return;
      case 'scout': R().useScoutReport(c.m, st.cardId); break;
      case 'visit':
        if (c.o.book) { st.view = 'visit'; break; }
        var p2 = byId(c, st.cardId); if (p2) toggleVisit(p2); return;
      case 'vback': st.view = 'card'; break;
      case 'vbook':
        var pv = byId(c, st.cardId);
        if (pv) Core.book(c.pool, pv, Number(t.getAttribute('data-v')) || 0, Number(c.m.gmlweek) || 0, c.o, R().homeGames(c.m).map(function (g) { return g.week; }));
        if (pv && Core.userWeek(c.pool, pv.id) > 0) st.view = 'card';
        break;
      case 'toggle': var p3 = byId(c, st.cardId); if (p3) toggleBoard(p3); return;
      case 'offers': makeOffers(); return;
      case 'finish': finish(); return;
      default: return;
    }
    render();
  }
  function byId(c, id) { return c.pool.prospects.filter(function (p) { return p.id === id; })[0] || (st.signed || []).filter(function (p) { return p.id === id; })[0]; }
  // What it takes to commit right now (season, portal week or offer round).
  function bar(o) {
    var ph = st.mode === 'round' ? st.phase : 'season';
    return ph === 'portal1' ? {at: o.portalAt, lead: o.portalLead} : ph === 'round1' ? {at: o.round1At, lead: o.round1Lead} :
      ph === 'round2' || ph === 'portal2' ? {at: o.round2At, lead: o.round2Lead} : {at: o.commitAt, lead: o.commitLead};
  }
  // As a coordinator (Core input.split) your head coach recruits the other
  // side of the ball: no hours, visits, board spots or offers there.
  function headCoachs(p, c) {
    if (Core.yoursToRecruit(c.o, p)) return false;
    st.newsMarkup = ''; st.news = 'YOUR HEAD COACH RECRUITS ' + (SIDE[p.pos] === 'd' ? 'DEFENSE' : SIDE[p.pos] === 'o' ? 'OFFENSE' : 'SPECIALISTS') + '. YOU RECRUIT YOUR SIDE.';
    st.newsOpen = true; render(); return true;
  }
  function setHours(p, h) {
    var c = context(), pool = c.pool;
    if (h > 0 && headCoachs(p, c)) return;
    var can = c.hours, rest = used(pool) - (Number(pool.user.alloc[p.id]) || 0);
    h = Math.max(0, Math.min(h, can - rest));
    if (h) pool.user.alloc[p.id] = h; else delete pool.user.alloc[p.id];
    render();
  }
  function toggleVisit(p) {
    var c = context(), v = c.pool.user.visits = c.pool.user.visits || [], i = v.indexOf(p.id);
    if (i < 0 && headCoachs(p, c)) return;
    if (i >= 0) v.splice(i, 1);
    else {
      var home = R().homeGames(c.m)[0], week = home && home.week;
      var limit = week ? c.o.userVisitLimit(c.o.visitsPerWeek, week, false) : c.o.visitsPerWeek;
      if (v.length < limit) {
        v.push(p.id);
        if (week && v.length > c.o.visitsPerWeek) c.o.extraVisitBooked(week);
      }
    }
    render();
  }
  // Add + Prioritize: on the board with a starting bid (10H a week in season;
  // in the portal and offer rounds an even share of the round's hours over
  // your open spots). Edit it on his page.
  function quickAdd(p, c) {
    if (headCoachs(p, c)) return;
    if (!p.board) {
      if (c.pool.prospects.filter(function (x) { return x.board; }).length >= c.o.boardMax) { st.newsMarkup = ''; st.news = 'YOUR BOARD IS FULL (' + c.o.boardMax + '). DROP SOMEONE FIRST.'; st.newsOpen = true; render(); return; }
      p.board = 1;
    }
    var can = c.hours, left = can - used(c.pool), spots = Math.max(1, (c.me ? c.me.open : 1) - myCommits(c));
    var want = st.mode === 'season' ? 10 : Math.max(STEP, Math.round(can / Math.max(3, spots) / STEP) * STEP);
    var h = Math.min(want, Math.floor(left / STEP) * STEP);
    if (h > 0 && !(Number(c.pool.user.alloc[p.id]) > 0)) c.pool.user.alloc[p.id] = h;
    render();
  }
  function toggleBoard(p) {
    var c = context();
    if (p.board) {
      // Dropping him ends everything you had planned: hours and his visit.
      p.board = 0; delete c.pool.user.alloc[p.id];
      Core.book(c.pool, p, 0);
    }
    else if (headCoachs(p, c)) return;
    else if (c.pool.prospects.filter(function (x) { return x.board; }).length < c.o.boardMax) p.board = 1;
    render();
  }
  function filtered(c) {
    var f = st.filter, me = c.me, list = c.pool.prospects.slice();
    list = list.filter(function (p) {
      if ((st.kind === 'T') !== (p.kind === 'T')) return false;
      if (f.likes && !(p.user > 0 && mood(p, c) !== 'COLD')) return false;
      if (f.pos && p.pos !== f.pos) return false;
      if (f.stars && p.stars < f.stars) return false;
      if (f.state === 'near' && me && Core.factors(me, p).home < .45) return false;
      if (f.state && f.state !== 'near' && p.st !== f.state) return false;
      if (f.status === 'open' && p.status > 0) return false;
      if (f.status === 'need' && !(me && me.needs[p.pos] > 0)) return false;
      return true;
    });
    var key = f.sort === 'interest' ? function (p) { return p.user; } : f.sort === 'fit' && me ? function (p) { return Core.fit(me, p); } :
      function (p) { return p.stars * 100 + p.bars[0] + p.bars[1] + p.bars[2] + p.bars[3]; };
    return list.sort(function (a, b) { return key(b) - key(a); });
  }

  function describe(report, c) {
    var me = c.pool.user.uid, byId = {};
    c.pool.prospects.forEach(function (p) { byId[p.id] = p; });
    var nm = function (id) { var p = byId[id]; return p ? esc(String(p.name).toUpperCase()) + ' ' + UI.stars(p.stars) : '#' + id; };
    var parts = [];
    var mineNow = report.commits.filter(function (x) { return x.to === me; }).map(function (x) { return nm(x.id); });
    if (mineNow.length) parts.push('COMMITTED TO YOU: ' + mineNow.join(', '));
    var lost = report.commits.filter(function (x) { return x.to !== me && byId[x.id] && byId[x.id].board; }).map(function (x) { return nm(x.id) + ' (' + esc((c.byUid[x.to] || {}).tla || '') + ')'; });
    if (lost.length) parts.push('BOARD PLAYERS GONE: ' + lost.join(', '));
    var flips = report.flips.filter(function (x) { return x.from === me || x.to === me; }).map(function (x) { return nm(x.id) + (x.to === me ? ' FLIPPED TO YOU' : ' FLIPPED AWAY'); });
    if (flips.length) parts.push(flips.join(', '));
    if (report.visits && report.visits.length) parts.push('VISITED: ' + report.visits.map(function (v) { return nm(v.id); }).join(', '));
    return parts.join(' · ');
  }
  function makeOffers() {
    var c = context();
    var ph = st.phase;
    var report = ph.indexOf('portal') === 0 ? R().portalWeek(c.m, +ph.slice(-1)) : R().round(c.m, +ph.slice(-1));
    if (!report) return;
    var portalHours = st.revised && ph === 'portal1';
    st.newsMarkup = portalHours ? '' : describe(report, c);
    st.news = portalHours ? 'HOURS APPLIED. TRANSFERS DECIDE ON OFFER DAY.' :
      ph.indexOf('portal') === 0 ? 'No transfers committed this week.' : 'No one committed this round.';
    var next = st.phases[st.phases.indexOf(ph) + 1];
    st.newsOpen = ph !== 'portal2';
    if (next) {
      st.phase = next; st.page = 0; st.kind = next.indexOf('portal') === 0 ? 'T' : 'H';
      if (next === 'offerday') openOffers(c);
      else st.view = ph === 'portal2' ? 'recap' : 'board';
      render(); return;
    }
    signing();
  }
  function signing(plan) {
    var c = context(), res = R().signingDay(c.m, plan);
    if (!res) return;
    showSigned(c, res.classes);
  }
  // Signing Day recap from the classes that were written to the rosters
  // (or, after a reload, from the signed pool). Class rank = Core.classScore.
  function showSigned(c, classes) {
    var me = c.pool.user.uid;
    st.mode = 'signed';
    st.signed = (classes[me] || []).slice().sort(function (a, b) { return b.stars - a.stars; });
    st.topList = Object.keys(classes).map(function (u) { return [Number(u), Core.classScore(classes[u])]; })
      .sort(function (a, b) { return b[1] - a[1]; }).slice(0, 10)
      .map(function (x) { return {name: String((c.byUid[x[0]] || {}).name || x[0]), score: x[1], me: x[0] === me}; });
    st.view = 'board';
    var walk = st.signed.filter(function (p) { return p.walkOn; }).length;
    var tr = st.signed.filter(function (p) { return p.kind === 'T'; }).length;
    st.news = 'You signed ' + st.signed.length + (tr ? ' (' + tr + (tr === 1 ? ' transfer)' : ' transfers)') : '') + (walk ? ', ' + walk + (walk === 1 ? ' walk-on' : ' walk-ons') : '') + '.';
    render();
  }
  function signedClasses(pool) {
    var out = {};
    pool.prospects.forEach(function (p) { if (p.status === 2) (out[p.to] = out[p.to] || []).push(p); });
    return out;
  }
  function finish() {
    var m = RBC27.master();
    close();
    if (m) R().finish(m);
  }

  function manageOfferRoster(c) {
    var offerView = st;
    offerView.rosterOpen = true;
    try {
      if (R().openOfferRoster(c.m, function () {
        if (st !== offerView) return;
        offerView.rosterOpen = false;
        screen.style.display = 'flex';
        visible = true;
        render();
      }, function () { offerView.rosterOpen = false; })) {
        close();
        return;
      }
    } catch (err) { console.warn('[RBC27 recruiting] could not open roster', err); }
    offerView.rosterOpen = false;
    offerView.newsMarkup = '';
    offerView.news = 'COULD NOT OPEN THE ROSTER.';
    offerView.newsOpen = true;
    render();
  }

  function open(mode) {
    var m = RBC27.master();
    if (!m || !R() || !R().active(m)) return false;
    if (mode === 'season' && !R().ensure(m)) return false;
    build();
    var bg = screenColour();
    screen.style.setProperty('--rbc-ui-fill', bg || '#0b3069');
    var portal = mode === 'offseason' && R().portalOn(m);
    var pool = R().pool(), opts = R().options();
    // Away on the roster: Roster Back brings the screen back. If that trip
    // is gone (it ended some other way), rebuild the screen as usual.
    var away = st && st.rosterOpen && (!R().offerRosterOpen || R().offerRosterOpen());
    if (mode === 'offseason' && st && st.offerPool === pool && (visible || away)) return true;
    var revised = !!(pool && (pool.stage === 'offerday' || opts.recruitingOffers && !/^round[12]$/.test(pool.stage)));
    st = {mode: mode === 'offseason' ? 'round' : 'season', revised: revised,
      phases: (portal ? ['portal1', 'portal2'] : []).concat(revised ? ['offerday'] : ['round1', 'round2']),
      offerIds: [],
      view: 'board', kind: 'H', page: 0, news: '', newsOpen: false,
      filter: {pos: '', stars: 0, state: '', status: 'open', likes: false, sort: 'stars'}};
    if (!pool) return false;
    var c = context();
    st.canVisit = st.mode === 'season' && (Number(m.gmlweek) || 0) >= c.o.visitWeek && nextHome(c);
    st.phase = st.mode === 'round' ? st.phases[0] : 'season';
    if (st.mode === 'round' && c.pool.stage === 'signed') {
      // Reloaded after Signing Day: the class is already on the rosters.
      screen.style.display = 'flex';
      visible = true;
      showSigned(c, signedClasses(c.pool));
      return true;
    }
    if (st.mode === 'round') {
      // Resume where a reloaded save left off.
      var stage = c.pool.stage;
      if (stage === 'portal1') st.phase = 'portal2';
      else if (stage === 'offerday') st.phase = 'offerday';
      else if (stage === 'round0') st.phase = revised ? 'offerday' : 'round1';
      else if (stage === 'round1') st.phase = 'round2';
      else if (stage === 'round2') { screen.style.display = 'flex'; visible = true; signing(); return true; } // both rounds done
      else if (portal && stage !== 'portal0') R().portalOpen(m);
      if (st.phases.indexOf(st.phase) < 0) st.phase = revised ? 'offerday' : 'round1';
      var nT = c.pool.prospects.filter(function (p) { return p.kind === 'T'; }).length;
      if (portalPhase()) { st.kind = 'T'; st.news = 'THE TRANSFER PORTAL IS OPEN: ' + nT + ' PLAYERS. YOU HAVE TWO WEEKS.'; st.newsOpen = c.pool.stage !== 'portal1'; }
    }
    // An empty board opens on RECOMMENDED (MY BOARD is the home tab).
    if (!c.pool.prospects.some(function (p) { return p.board && p.status < 2 && planNow(p, c.pool.user.uid); }) && !boardList(c).length) st.view = 'rec';
    if (st.mode === 'round' && st.phase === 'offerday') openOffers(c);
    screen.style.display = 'flex';
    visible = true;
    render();
    return true;
  }
  function close() {
    if (screen) screen.style.display = 'none';
    visible = false;
  }

  // Entry points. With recruiting on, the hub's Yearbook button becomes
  // RECRUITING, and Yearbook moves into the Athletics Office (the empty slot
  // left of STAFF HIRES). With recruiting off, both rooms stay native.
  var HALL_OF_FAME = 100717; // kgml_Script_btn_click_HallOfFame
  function showing(m) { return R() && R().active(m) && !(Number(m.gmlintro) > 0); }
  function yearbook(inst) { root.gml_Script_btn_click_HallOfFame(inst, inst); }
  // The hub: menus/hub-buttons.js owns the room setup.
  RBC27.hubButtons.swap('recruiting', {
    find: function (b) { return b.gmlonClickAction === HALL_OF_FAME || b.gmlonClickAction === root.gml_Script_btn_click_HallOfFame; },
    text: 'Recruiting',
    when: function () { return showing(RBC27.master()); },
    click: function () { open('season'); }
  });

  // Athletics Office: menus/office-buttons.js owns the room setup.
  RBC27.officeButtons.add('yearbook', {
    text: 'Yearbook', x: 184, y: 234, xscale: 2.8,
    when: function () { return showing(RBC27.master()); },
    click: function (b) { yearbook(b); }
  });

  RBC27.feature({id: 'rosterOutlook', area: 'dynasty', name: 'Roster Outlook', default: true, online: 'off'});
  root.RBC27RecruitScreen = {open: open, close: close, get visible() { return visible; }};
})(typeof window !== 'undefined' ? window : null);
