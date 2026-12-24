/* RBC27 NFL AWARDS page (Coach mode; HTML, the game's layout via ui-kit.js).
 *
 *   RBC27ProAwardsScreen.open({current, past, you, chip, onClose})
 *     current = this season's awards (pro-news-core.awards: final winners,
 *               or the race so far), or null before the race starts
 *     past    = earlier seasons' awards, newest first
 *     you     = your NFL club (its players and coach show in gold)
 *
 * Tabs: AWARDS (MVP, Coach of the Year, Offensive / Defensive Player,
 * rookies), ALL-PRO, PAST. Draws only; dynasty/pro-news.js decides.
 */
(function (root) {
  'use strict';
  if (!root || root.RBC27ProAwardsScreen || typeof document === 'undefined') return;

  var UI = root.RBC27UI, at = UI.at, gp = UI.gp;
  var css = document.createElement('style');
  css.textContent = [
    '#rbc-pro-awards{z-index:99992;text-transform:uppercase}',
    '#rbc-pro-awards .pa-c{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#rbc-pro-awards .pa-r{text-align:right;white-space:nowrap}',
    '#rbc-pro-awards .pa-e{text-align:center;line-height:1.4}',
    '#rbc-pro-awards .pa-s{font-size:' + gp(7) + '}',
    '#rbc-pro-awards .pa-list{overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;scrollbar-width:none}',
    '#rbc-pro-awards .pa-list::-webkit-scrollbar{display:none}'
  ].join('');
  var TABS = [['awards', 'AWARDS', 92], ['allpro', 'ALL-PRO', 92], ['past', 'PAST', 82]];
  var SLOT = {QB: 'QB', RB: 'RB', WR: 'WR', TE: 'TE', DL: 'DL', LB: 'LB', DB: 'CB', S: 'S'};
  var screen = null, opts = {}, view = 'awards';
  function esc(v) { return UI.esc(String(v == null ? '' : v)); }

  function build() {
    if (screen) return screen;
    document.head.appendChild(css);
    screen = document.createElement('div');
    screen.id = 'rbc-pro-awards';
    screen.className = 'rbc-ui-screen';
    screen.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var act = b.getAttribute('data-act');
      if (act === 'back') return close();
      view = act; draw();
    });
    document.body.appendChild(screen);
    return screen;
  }
  function frame(x, y, w, h, title) {
    return '<div class="rbc-ui-frame" style="' + at(x, y, w, h) + '">' + (title ? '<div class="rbc-ui-ft"><span>' + title + '</span></div>' : '') + '</div>';
  }
  function text(x, y, w, html, cls) { return '<div class="' + (cls || '') + '" style="' + at(x, y, w) + '">' + html + '</div>'; }
  function mine(p) { return !!(p && (p.club === opts.you || p.alum)); }
  function logo(club, style) {
    return UI.teamLogo('nfl', club, (style || 'width:' + gp(13) + ';height:' + gp(13)) + ';object-fit:contain;image-rendering:pixelated');
  }
  function short(n) { var p = String(n || '').split(' '); return p.length > 1 ? p[0].charAt(0) + '. ' + p.slice(1).join(' ') : String(n || ''); }
  // The one number that says the season: a QB's touchdowns, a back's
  // yards, a receiver's yards, a defender's sacks or picks.
  function brief(p) {
    var parts = String(p.line || '').split(' · ');
    var pick = p.pos === 'QB' ? parts[1] : /DL|OLB/.test(p.pos) ? parts[1] : /DB|S/.test(p.pos) ? parts[2] : parts[0];
    return String(pick || parts[0] || '').replace(/ (RUSH|REC) YDS/, ' YDS');
  }
  // A row: [rank, name in gold if yours, team, right side].
  function row(first, p, right, nameW, firstW) {
    var gold = mine(p) || (view === 'awards' && opts.move?.id != null && p.id === opts.move.id) ? ' rbc-ui-gold' : '';
    var team = p.club == null ? esc(p.team) : logo(p.club) +
      '<span class="pa-s" style="padding-left:' + gp(2) + '">' + esc(p.team) + '</span>';
    return '<div class="rbc-ui-row" style="height:' + gp(15.5) + '">' +
      '<span style="width:' + gp(firstW || 16) + '">' + esc(first) + '</span>' +
      '<span class="pa-c' + gold + '" style="width:' + gp(nameW || 108) + '">' + esc(short(p.n)) + '</span>' +
      '<span class="pa-c" style="display:flex;align-items:center;width:' + gp(39) + '">' + team + '</span>' +
      '<span class="pa-r" style="flex:1">' + esc(right) + '</span></div>';
  }
  function list(x, y, w, h, rows) {
    h = Math.floor(h / 15.5) * 15.5;
    var more = rows.length * 15.5 > h + 1;
    return '<div class="pa-list" style="' + at(x, y, w, h) + '">' + rows.join('') + '</div>' +
      (more ? '<div class="pa-s" style="' + at(x + w - 4, y + h - 1) + '">&#9662;</div>' : '');
  }
  function empty(title, msg) { return frame(14, 44, 452, 178, title) + text(24, 124, 432, esc(msg), 'pa-e rbc-ui-dim'); }
  function rec(c) { return c.w + '-' + c.l + (c.t ? '-' + c.t : ''); }

  function awardsView(a) {
    if (!a || !(a.mvp && a.mvp.length)) return empty('MVP RACE', 'The MVP race starts after week 3.');
    var h = frame(14, 44, 222, 92, a.final ? 'MVP' : 'MVP RACE');
    h += list(20, 54, 210, 78, a.mvp.slice(0, 5).map(function (p, i) { return row(i + 1, p, p.pos + ' ' + brief(p), 92); }));
    h += frame(244, 44, 222, 92, 'COACH OF THE YEAR');
    var coy = (a.coy || []).map(function (c, i) {
      var p = {n: c.you ? 'YOU' : c.n, team: c.team, club: c.club};
      return row(i + 1, p, rec(c) + (c.above >= 1 ? ' +' + Math.round(c.above) : ''), 98);
    });
    h += coy.length ? list(250, 54, 210, 78, coy) : text(250, 86, 210, 'NEEDS A WINNING RECORD', 'pa-e rbc-ui-dim pa-s');
    var move = a.final ? null : opts.move;
    if (move) {
      h += frame(14, 144, 452, 28, 'ON THE RISE') + logo(move.team, at(24, 150, 17, 17)) +
        text(48, 154, 190, esc(short(move.n) + ' UP TO #' + move.rank), 'pa-c rbc-ui-gold') +
        text(246, 154, 210, esc(move.line), 'pa-c pa-r rbc-ui-dim');
    }
    var y = move ? 181 : 144, pitch = move ? 8 : 16;
    h += frame(14, y, 452, 222 - y, a.final ? 'MORE' : 'MORE &middot; SO FAR');
    var line = function (i, label, p, none) {
      var top = y + (move ? 7 : 12) + i * pitch;
      var who = p ? '<span class="' + (mine(p) ? 'rbc-ui-gold' : '') + '">' + esc(short(p.n)) + (p.school && p.alum ? ' (' + esc(p.school) + ')' : '') + '</span> ' + esc(p.team) +
        ' <span class="rbc-ui-dim">&middot; ' + esc(p.pos + ' ' + brief(p)) + '</span>' : '<span class="rbc-ui-dim">' + (none || 'NO ONE YET') + '</span>';
      return text(22, top, 126, esc(label), 'pa-c') + text(150, top, 308, who, 'pa-c');
    };
    var none = a.final && !a.rookies ? 'NO DRAFT CLASS YET' : 'NO ONE YET';
    h += line(0, 'OFFENSIVE', a.opoy) + line(1, 'DEFENSIVE', a.dpoy) + line(2, 'OFF. ROOKIE', a.oroy, none) + line(3, 'DEF. ROOKIE', a.droy, none);
    return h;
  }
  function allProView(a) {
    var people = a && a.allPro || [];
    if (!people.length) return empty('ALL-PRO', 'The All-Pro team takes shape after week 3.');
    var rows = people.map(function (p) { return row(SLOT[p.slot] || p.slot, p, String(p.line || ''), 110, 26); });
    return frame(14, 44, 452, 178, a.final ? 'ALL-PRO FIRST TEAM' : 'ALL-PRO &middot; SO FAR') + list(22, 54, 436, 164, rows);
  }
  function pastView() {
    var past = opts.past || [];
    if (!past.length) return empty('PAST WINNERS', 'No winners yet. The first awards come after this season\'s week 18.');
    var rows = past.map(function (a) {
      var m = a.mvp && a.mvp[0], c = a.coy && a.coy[0];
      return '<div class="rbc-ui-row" style="height:' + gp(15.5) + '"><span style="width:' + gp(34) + '">Y' + esc(a.year) + '</span>' +
        '<span class="pa-c" style="width:' + gp(200) + '"><span class="rbc-ui-dim">MVP </span><span class="' + (mine(m) ? 'rbc-ui-gold' : '') + '">' +
        esc(m ? short(m.n) + ' ' + m.team : '-') + '</span></span>' +
        '<span class="pa-c" style="flex:1"><span class="rbc-ui-dim">COACH </span><span class="' + (c && c.you ? 'rbc-ui-gold' : '') + '">' +
        esc(c ? (c.you ? 'YOU' : short(c.n)) + ' ' + c.team : '-') + '</span></span></div>';
    });
    return frame(14, 44, 452, 178, 'PAST WINNERS') + list(22, 54, 436, 164, rows);
  }
  function draw() {
    var a = opts.current;
    var title = view === 'past' ? 'PAST WINNERS' : view === 'allpro' ? 'ALL-PRO' : a && a.final ? 'NFL AWARDS' : 'AWARDS WATCH';
    var h = '<div class="rbc-ui-stage">' + UI.header(title, {right: esc(opts.chip || '')});
    h += view === 'allpro' ? allProView(a) : view === 'past' ? pastView() : awardsView(a);
    h += UI.icon('back', {label: 'Back', attrs: {'data-act': 'back', style: at(5, 230, 32, 31)}});
    var x = 64;
    TABS.forEach(function (t) {
      h += UI.button(t[1], {cls: view === t[0] ? 'rbc-ui-sel' : '', attrs: {'data-act': t[0], style: at(x, 232, t[2], 30)}});
      x += t[2] + 8;
    });
    screen.innerHTML = h + '</div>';
    UI.loadTeamLogos(screen);
  }
  function open(o) {
    opts = o || {};
    view = 'awards';
    build();
    screen.style.setProperty('--rbc-ui-fill', opts.fill || 'var(--rbu-fill,#0b3069)');
    draw();
    screen.style.display = 'flex';
  }
  function close() {
    if (!screen) return;
    screen.style.display = 'none';
    if (typeof opts.onClose === 'function') try { opts.onClose(); } catch (_) {}
  }

  root.RBC27ProAwardsScreen = {open: open, close: close,
    get visible() { return !!(screen && screen.style.display === 'flex'); }};
})(typeof window !== 'undefined' ? window : null);
