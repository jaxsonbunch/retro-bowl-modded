/* RBC27 awards page (HTML, the game's layout via ui-kit.js): the season's
 * Heisman watch, All-America and Freshman All-America teams, and past
 * winners. Shared by dynasty (News > AWARDS) and career (CAREER > AWARDS).
 *
 *   RBC27AwardsScreen.open({mine: {uid, name}, note: 'line', onClose: fn})
 *     mine  = rows to show in gold: your school (dynasty) or your QB (career)
 *     note  = an extra line under the list (career: your place in the race)
 *
 * Draws only; dynasty/awards.js decides every list and winner.
 */
(function (root) {
  'use strict';
  if (!root || root.RBC27AwardsScreen || typeof document === 'undefined') return;

  var UI = root.RBC27UI, at = UI.at, gp = UI.gp;
  var css = document.createElement('style');
  css.textContent = [
    '#rbc-awards{z-index:99992;text-transform:uppercase}',
    '#rbc-awards .aw-c{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#rbc-awards .aw-e{text-align:center;line-height:1.4}',
    '#rbc-awards .aw-r{text-align:right}',
    '#rbc-awards .aw-s{font-size:' + gp(7) + '}',
    '#rbc-awards .aw-list{overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;scrollbar-width:none}',
    '#rbc-awards .aw-list::-webkit-scrollbar{display:none}'
  ].join('');

  var PITCH = 15.5;
  var TABS = [['heisman', 'HEISMAN', 86], ['all', 'ALL-AMERICA', 104], ['fresh', 'FRESHMAN', 92], ['past', 'PAST', 70]];
  // With Coach of the Year on (awards.js toggle 'coachOfYear'), a COACH tab
  // joins and the tabs narrow to fit.
  var TABS_COACH = [['heisman', 'HEISMAN', 80], ['all', 'ALL-AMERICA', 104], ['fresh', 'FRESHMAN', 86], ['coach', 'COACH', 64], ['past', 'PAST', 58]];
  function tabs() { var A = root.RBC27Awards; return A && A.coachOn && A.coachOn() ? TABS_COACH : TABS; }
  var screen = null, opts = {}, view = 'heisman';
  function esc(v) { return UI.esc(String(v == null ? '' : v)); }
  function num(v, d) { v = Number(v); return Number.isFinite(v) ? v : d; }
  function master() { return root.RBC27 && root.RBC27.master ? root.RBC27.master() : null; }

  function build() {
    if (screen) return screen;
    document.head.appendChild(css);
    screen = document.createElement('div');
    screen.id = 'rbc-awards';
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
    var ft = !title ? '' : title.cols != null ? '<div class="rbc-ui-ft rbc-ui-cols">' + title.cols + '</div>' :
      '<div class="rbc-ui-ft"><span>' + title + '</span></div>';
    return '<div class="rbc-ui-frame" style="' + at(x, y, w, h) + '">' + ft + '</div>';
  }
  function text(x, y, w, html, cls) { return '<div class="' + (cls || '') + '" style="' + at(x, y, w) + '">' + html + '</div>'; }
  function isMine(p) {
    var me = opts.mine;
    return !!(me && p && Number(p.uid) === Number(me.uid) && (!me.name || p.n === me.name));
  }
  // Column labels sit in the frame's top line, like the game's lists.
  // Returns the frame title markup; frame() wraps strings, so pass an object.
  var COLX = [22, 44, 176, 262, 434];
  function cols(labels) {
    return {cols: labels.map(function (c, i) {
      return c ? '<span style="left:' + gp(COLX[i] - 14 - 2) + '">' + c + '</span>' : '';
    }).join('')};
  }
  // One list row: [first column, player, school, line, pts].
  function row(first, p, pts, noPos, gold) {
    var cls = gold || isMine(p) ? 'rbc-ui-gold' : '';
    var logo = UI.teamLogo('college', p.uid, 'width:' + gp(13) + ';height:' + gp(13) + ';object-fit:contain;image-rendering:pixelated');
    return '<div class="rbc-ui-row ' + cls + '" style="height:' + gp(PITCH) + '">' +
      '<span style="width:' + gp(22) + '">' + (String(first).charAt(0) === '<' ? first : esc(first)) + '</span>' +
      '<span style="display:flex;align-items:center;gap:' + gp(3) + ';width:' + gp(128) + '">' + logo +
      '<span class="aw-c">' + esc(p.n) + (p.pos && !noPos ? ' ' + esc(p.pos) : '') + '</span></span>' +
      '<span class="aw-c" style="width:' + gp(84) + ';padding-left:' + gp(4) + '">' + esc(p.school) + '</span>' +
      '<span class="aw-c aw-s" style="width:' + gp(170) + ';padding-left:' + gp(4) + '">' + esc(p.line) + '</span>' +
      '<span class="aw-r" style="flex:1">' + (pts == null ? '' : esc(pts)) + '</span></div>';
  }
  function list(rows, h) {
    h = Math.floor(h / PITCH) * PITCH;
    var more = rows.length * PITCH > h + 1;
    return '<div class="aw-list" style="' + at(22, 54, 436, h) + '">' + rows.join('') + '</div>' +
      (more ? '<div class="aw-s" style="' + at(456, 54 + h - 1) + '">&#9662;</div>' : '');
  }
  // Centered in the frame like the News tab. (The class used to carry a
  // second style attribute, so the browser dropped the position and the
  // message sat at the top of the screen.)
  function empty(title, msg) { return frame(14, 44, 452, 178, title) + text(24, 124, 432, esc(msg), 'aw-e rbc-ui-dim'); }
  function footer(lines) {
    var y = 222 - 8 - lines.length * 12;
    return lines.map(function (l, i) { return text(24, y + i * 12, 432, l, 'aw-c'); }).join('');
  }

  function current() {
    var m = master(), A = root.RBC27Awards;
    if (!m || !A) return null;
    try { return A.season(m, num(m.gmlweek, 0)); } catch (e) { console.warn('[RBC27 awards] season failed', e); return null; }
  }
  function heismanView(a) {
    var title = cols(['#', 'PLAYER', 'SCHOOL', 'LINE', 'PTS']);
    if (!a) return empty(title, 'The Heisman watch starts after week 3.');
    var notes = [];
    if (a.winner) {
      var rows = [row(UI.stars(1), a.winner, '')];
      notes.push('<span class="rbc-ui-good">' + esc(a.winner.n) + ' WINS THE HEISMAN TROPHY</span>');
    } else {
      var move = opts.move;
      rows = (a.heisman || []).map(function (p, i) { return row(String(i + 1), p, p.pts, false, move?.team === p.uid && move.n === p.n); });
      if (move) notes.push('<span class="rbc-ui-gold">' + esc(move.n + ' UP TO #' + move.rank + ' · ' + move.line) + '</span>');
      notes.push('<span class="rbc-ui-dim">VOTES AFTER THE CONFERENCE TITLE GAMES</span>');
    }
    if (opts.note) notes.push(opts.note);
    return frame(14, 44, 452, 178, title) + list(rows, 178 - 22 - notes.length * 12) + footer(notes);
  }
  function teamView(a, key, title, firstOf) {
    var t = cols(['', 'PLAYER', 'SCHOOL', 'LINE', 'PTS']);
    var people = a && a[key] || [];
    if (!people.length) return empty(t, key === 'freshman' ? 'No first-year players with numbers yet.' : 'The All-America team takes shape after week 3.');
    var rows = people.map(function (p, i) { return row(firstOf(p, i), p, p.pts, true); });
    var notes = ['<span class="rbc-ui-dim">' + title + (a.winner ? '' : ' &middot; SO FAR') + '</span>'];
    return frame(14, 44, 452, 178, t) + list(rows, 178 - 22 - notes.length * 12) + footer(notes);
  }
  // Coach of the Year: the top three in each division, FBS first.
  function coachView(a) {
    var m = master(), A = root.RBC27Awards, title = cols(['#', 'SCHOOL', 'DIVISION', 'SEASON', 'PTS']);
    var won = !!(a && a.coach), c = won ? a.coach : null;
    if (!c) { try { c = m && A && A.coachRace ? A.coachRace(m) : null; } catch (_) { c = null; } }
    var me = m ? num(m.gmlmyteam_id, -1) : -1, rows = [];
    [1, 2, 3].forEach(function (d) {
      (c && c[d] || []).forEach(function (x, i) {
        rows.push(row(won && i === 0 ? UI.stars(1) : String(i + 1), {n: x.school, school: ['', 'FBS', 'FCS', 'D2'][d], line: x.line, uid: x.uid},
          x.pts, true, Number(x.uid) === me));
      });
    });
    if (!rows.length) return empty(title, 'The Coach of the Year race starts after week 3. Coaches need a winning record.');
    var notes = ['<span class="rbc-ui-dim">' + (won ? 'WINS ABOVE WHAT THE ROSTER SHOULD WIN' : 'VOTES AFTER THE CONFERENCE TITLE GAMES') + '</span>'];
    return frame(14, 44, 452, 178, title) + list(rows, 178 - 22 - notes.length * 12) + footer(notes);
  }
  function pastView() {
    var m = master(), A = root.RBC27Awards, h = {};
    try { h = m && A ? A.history(m) || {} : {}; } catch (_) {}
    var years = Object.keys(h).map(Number).sort(function (a, b) { return b - a; });
    var title = cols(['YEAR', 'HEISMAN', 'SCHOOL', 'LINE', '']);
    if (!years.length) return empty(title, 'No winners yet. The first trophy is handed out after this season\'s title games.');
    var rows = years.map(function (y) { return row('Y' + y, h[y].heisman || {n: '?'}, null); });
    return frame(14, 44, 452, 178, title) + list(rows, 178 - 22);
  }
  function draw() {
    var m = master(), a = view === 'past' ? null : current();
    var chip = m ? 'Y' + num(m.gmlyear, 1) + ' WK ' + num(m.gmlweek, 0) : '';
    if (view === 'coach' && tabs() !== TABS_COACH) view = 'heisman';
    var title = view === 'heisman' ? (a && a.winner ? 'HEISMAN TROPHY' : 'HEISMAN WATCH') : view === 'past' ? 'PAST WINNERS' : view === 'fresh' ? 'FRESHMEN' :
      view === 'coach' ? 'COACH OF THE YEAR' : 'ALL-AMERICA';
    var h = '<div class="rbc-ui-stage">' + UI.header(title, {right: esc(chip)});
    h += view === 'heisman' ? heismanView(a) :
      view === 'all' ? teamView(a, 'allAmerica', 'FIRST TEAM', function (p) { return p.pos; }) :
      view === 'fresh' ? teamView(a, 'freshman', 'FRESHMAN ALL-AMERICA', function (p) { return p.pos; }) :
      view === 'coach' ? coachView(a) : pastView();
    h += UI.icon('back', {label: 'Back', attrs: {'data-act': 'back', style: at(5, 230, 32, 31)}});
    var x = 64, list5 = tabs(), gap = list5.length > 4 ? 6 : 8;
    if (list5.length > 4) x = 50;
    list5.forEach(function (t) {
      h += UI.button(t[1], {cls: view === t[0] ? 'rbc-ui-sel' : '', attrs: {'data-act': t[0], style: at(x, 232, t[2], 30)}});
      x += t[2] + gap;
    });
    screen.innerHTML = h + '</div>';
    UI.loadTeamLogos(screen);
  }
  function screenColour() {
    var c = Number(root.global && root.global.gmlc_background);
    if (!Number.isFinite(c) || c < 0) return null;
    var hex = function (v) { return ('0' + (v & 255).toString(16)).slice(-2); };
    return '#' + hex(c) + hex(c >> 8) + hex(c >> 16); // GameMaker colours are BGR
  }
  function open(o) {
    opts = o || {};
    view = 'heisman';
    build();
    screen.style.setProperty('--rbc-ui-fill', screenColour() || '#0b3069');
    draw();
    screen.style.display = 'flex';
  }
  function close() {
    if (!screen) return;
    screen.style.display = 'none';
    if (typeof opts.onClose === 'function') try { opts.onClose(); } catch (_) {}
  }

  root.RBC27AwardsScreen = {open: open, close: close,
    get visible() { return !!(screen && screen.style.display === 'flex'); }};
})(typeof window !== 'undefined' ? window : null);
