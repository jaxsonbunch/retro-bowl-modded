/* RBC27 Trophy Room page (HTML, the game's layout via ui-kit.js): every
 * save's titles, awards and records on this device. Opened from the home
 * screen's EXTRAS > TROPHY ROOM tile while the trophyRoom toggle is on.
 *
 *   RBC27TrophyScreen.open({onClose: fn})
 *
 * Tabs: CASE (a shelf of trophies + the picked one's details), LEGENDS
 * (award winners and career QBs), RECORDS (all-time bests across saves),
 * COACHES (one row per save). Draws only; dynasty/trophy-core.js decides
 * every list and dynasty/trophy-room.js keeps the data.
 */
(function (root) {
  'use strict';
  if (!root || root.RBC27TrophyScreen || typeof document === 'undefined' || !root.RBC27UI) return;

  var UI = root.RBC27UI, at = UI.at, gp = UI.gp, esc = function (v) { return UI.esc(String(v == null ? '' : v)); };
  var GOLD = '#e8c86a', SILVER = '#c9ccd2', BRONZE = '#c08a52', PITCH = 15.5;
  var css = document.createElement('style');
  css.textContent = [
    '#rbc-trophy{z-index:99993;text-transform:uppercase}',
    '#rbc-trophy .tr-c{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#rbc-trophy .tr-r{text-align:right}',
    '#rbc-trophy .tr-m{text-align:center}',
    '#rbc-trophy .tr-scroll{overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;scrollbar-width:none}',
    '#rbc-trophy .tr-scroll::-webkit-scrollbar{display:none}',
    '#rbc-trophy .tr-item{position:absolute;cursor:pointer;border:0;background:none;padding:0;color:inherit;font:inherit;text-transform:inherit}',
    '#rbc-trophy .tr-item.tr-on{outline:' + gp(1) + ' solid ' + GOLD + '}',
    '#rbc-trophy svg.tr-art{display:block;margin:0 auto;shape-rendering:crispEdges}',
    '#rbc-trophy img.tr-art{display:block;margin:0 auto;image-rendering:pixelated}',
    '#rbc-trophy img.tr-logo{position:absolute;object-fit:contain;image-rendering:pixelated}',
    '#rbc-trophy .tr-tag{color:#111;background:#5cc8ff;padding:0 ' + gp(2) + ';margin-left:' + gp(3) + '}'
  ].join('');

  // 16 x 16 pixel trophies: X = filled.
  var ART = {
    cup: ['................', '..XXXXXXXXXXXX..', 'XXXXXXXXXXXXXXXX', 'X.XXXXXXXXXXXX.X', 'X.XXXXXXXXXXXX.X', '.X.XXXXXXXXXX.X.', '..XXXXXXXXXXXX..', '...XXXXXXXXXX...',
      '....XXXXXXXX....', '......XXXX......', '.......XX.......', '.......XX.......', '.....XXXXXX.....', '....XXXXXXXX....', '...XXXXXXXXXX...', '...XXXXXXXXXX...'],
    bowl: ['................', '................', '................', '..XXXXXXXXXXXX..', '.XXXXXXXXXXXXXX.', 'XX.XXXXXXXXXX.XX', 'X..XXXXXXXXXX..X', '.X..XXXXXXXX..X.',
      '....XXXXXXXX....', '.....XXXXXX.....', '.......XX.......', '.......XX.......', '......XXXX......', '.....XXXXXX.....', '....XXXXXXXX....', '....XXXXXXXX....'],
    conf: ['................', '..XXXXXXXXXXXX..', '..XXXXXXXXXXXX..', '..XX........XX..', '..XX.XXXXXX.XX..', '..XX.XXXXXX.XX..', '..XX........XX..', '..XXXXXXXXXXXX..',
      '..XXXXXXXXXXXX..', '...XXXXXXXXXX...', '....XXXXXXXX....', '.....XXXXXX.....', '......XXXX......', '.......XX.......', '................', '................'],
    heis: ['........XX......', '.......XXX......', '.......XX.......', '...XX.XXXX......', '....XXXXXXX.....', '......XXXXXX....', '......XXXX.X....', '.....XXXX..XX...',
      '....XXX.XX......', '...XXX...XX.....', '..XX......XX....', '..X........X....', '.XXXXXXXXXXXXX..', '.XXXXXXXXXXXXX..', '..XXXXXXXXXXX...', '..XXXXXXXXXXX...'],
    star: ['................', '.......XX.......', '.......XX.......', '......XXXX......', 'XXXXXXXXXXXXXXXX', '.XXXXXXXXXXXXXX.', '..XXXXXXXXXXXX..', '...XXXXXXXXXX...',
      '...XXXXXXXXXX...', '..XXXXX..XXXXX..', '..XXX......XXX..', '.XX..........XX.', '................', '................', '................', '................']
  };
  var COLOUR = {cup: GOLD, heis: GOLD, star: GOLD, conf: BRONZE, bowl: SILVER};
  var paths = {};
  function art(kind, size) {
    if (!paths[kind]) {
      var d = '';
      ART[kind].forEach(function (row, y) { for (var x = 0; x < 16; x++) if (row[x] === 'X') d += 'M' + x + ' ' + y + 'h1v1h-1z'; });
      paths[kind] = d;
    }
    return '<svg class="tr-art" viewBox="0 0 16 16" style="width:' + gp(size) + ';height:' + gp(size) + ';fill:' + COLOUR[kind] + '"><path d="' + paths[kind] + '"/></svg>';
  }

  // Drawn trophies (html5game/trophies/). National titles get the NCAA
  // trophy; conference titles match on the title game's name as the save
  // stored it (dynasty/trophy-room.js short()). Anything without a picture
  // (FCS conferences, bowls, All-America) keeps the pixel
  // art above. To add one: drop the PNG in and add a row here.
  var PICTURE = [
    ['cup', /./, 'ncaa'],
    ['heis', /./, 'heisman'],
    ['conf', /^(atlantic coast|acc)\b/, 'acc'],
    ['conf', /^big 12\b/, 'big12'],
    ['conf', /^big ten\b/, 'big10'],
    ['conf', /^sun belt\b/, 'sunbelt'],
    ['conf', /^pac-?\s?12\b/, 'pac12'],
    ['conf', /^(southeastern|sec)\b/, 'sec'],
    ['conf', /^mountain west\b/, 'mw'],
    ['conf', /^(conference usa|c-?usa)\b/, 'cusa'],
    ['conf', /^(mid-american|mac)\b/, 'mac'],
    ['conf', /^american\b/, 'american']
  ];
  function picture(it) {
    var title = String(it.title || '').toLowerCase();
    for (var i = 0; i < PICTURE.length; i++) {
      if (PICTURE[i][0] === it.kind && PICTURE[i][1].test(title)) return 'html5game/trophies/' + PICTURE[i][2] + '.png';
    }
    return '';
  }
  // A trophy for a shelf item: its drawing when there is one, else pixel art.
  function trophy(it, size) {
    var src = picture(it);
    return src ? '<img class="tr-art" alt="" src="' + src + '" style="width:' + gp(size) + ';height:' + gp(size) + ';object-fit:contain">' : art(it.kind, size);
  }

  // School logos by uid (the same lookup files the home screen reads).
  var logos = null;
  function loadLogos() {
    if (logos) return Promise.resolve(logos);
    var map = {};
    return Promise.all(['html5game/v2/lookup.csv', 'html5game/v2/d2/lookup.csv'].map(function (src) {
      return fetch(src, {credentials: 'same-origin'}).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
        var lines = t.replace(/\r/g, '').split('\n'), head = (lines.shift() || '').split('\t').map(function (s) { return s.toLowerCase(); });
        var iu = head.indexOf('uid'), il = head.indexOf('logo');
        if (iu < 0 || il < 0) return;
        lines.forEach(function (line) {
          var p = line.split('\t'), uid = Number(p[iu]);
          if (Number.isInteger(uid) && p[il] && !map[uid]) map[uid] = 'html5game/logos/' + p[il].split('/').map(encodeURIComponent).join('/');
        });
      }).catch(function () {});
    })).then(function () { logos = map; return map; });
  }
  function logo(uid, x, y, w, h, grey) {
    var src = logos && logos[uid];
    return src ? '<img class="tr-logo" alt="" src="' + esc(src) + '" style="' + at(x, y, w, h) + (grey ? ';filter:grayscale(1);opacity:.6' : '') + '">' : '';
  }

  var TABS = [['case', 'CASE', 64], ['legends', 'LEGENDS', 84], ['records', 'RECORDS', 84], ['coaches', 'COACHES', 84]];
  var screen = null, opts = {}, tab = 'case', pick = 0, data = null, drawn = '';

  function frame(x, y, w, h, title) {
    var ft = !title ? '' : title.cols != null ? '<div class="rbc-ui-ft rbc-ui-cols">' + title.cols + '</div>' :
      '<div class="rbc-ui-ft"><span>' + title + '</span></div>';
    return '<div class="rbc-ui-frame" style="' + at(x, y, w, h) + '">' + ft + '</div>';
  }
  function text(x, y, w, html, cls, style) { return '<div class="' + (cls || '') + '" style="position:absolute;' + at(x, y, w) + (style ? ';' + style : '') + '">' + html + '</div>'; }
  function cols(labels) {
    return {cols: labels.map(function (c) { return '<span style="left:' + gp(c[0] - 16) + '">' + c[1] + '</span>'; }).join('')};
  }
  function empty(title, msg) {
    return frame(14, 44, 452, 178, title) + text(34, 120, 412, esc(msg), 'tr-m rbc-ui-dim', 'white-space:normal;line-height:1.4');
  }
  function list(rows) {
    var h = Math.floor(162 / PITCH) * PITCH, more = rows.length * PITCH > h + 1;
    return '<div class="tr-scroll" style="' + at(22, 56, 436, h) + '">' + rows.join('') + '</div>' +
      (more ? '<div style="' + at(456, 56 + h - 1) + '">&#9662;</div>' : '');
  }
  // One row of cells: [[width, html, cls]].
  function row(cells, cls) {
    return '<div class="rbc-ui-row ' + (cls || '') + '" style="height:' + gp(PITCH) + '">' + cells.map(function (c) {
      return '<span class="tr-c ' + (c[2] || '') + '" style="width:' + gp(c[0]) + '">' + c[1] + '</span>';
    }).join('') + '</div>';
  }
  function grey(s) { return '<span class="rbc-ui-dim">' + s + '</span>'; }
  function debugTag(x) { return x && x.debug ? '<span class="tr-tag">DEBUG</span>' : ''; }

  // The detail frame's title; the full conference or bowl name goes inside.
  var HEAD = {conf: 'CONF TITLE', bowl: 'BOWL WIN'};

  // ---- CASE ------------------------------------------------------------------
  function caseView() {
    var t = data.totals, items = data.items;
    var h = frame(14, 44, 452, 30, '');
    [[t.national, 'NATIONAL'], [t.conf, 'CONF'], [t.bowls, 'BOWLS'], [t.heisman, 'HEISMAN'], [t.careers, 'CAREERS']].forEach(function (s, i) {
      h += text(22 + i * 90, 54, 86, '<span class="rbc-ui-gold" style="font-size:' + gp(16) + '">' + s[0] + '</span> ' + grey(s[1]), 'tr-c');
    });
    if (!items.length) return h + frame(14, 84, 452, 138, 'TROPHY CASE') +
      text(34, 140, 412, 'NO TROPHIES YET. WIN A BOWL, A CONFERENCE OR A TITLE IN ANY SAVE AND IT LANDS HERE.', 'tr-m rbc-ui-dim', 'white-space:normal;line-height:1.4');
    if (pick >= items.length) pick = 0;
    h += frame(14, 84, 300, 138, 'TROPHY CASE');
    var cells = items.map(function (it, i) {
      var x = 4 + (i % 6) * 48, y = 2 + Math.floor(i / 6) * 60;
      var who = it.kind === 'heis' || it.kind === 'star' ? String(it.n || '').split(' ').pop() : it.tla || it.school;
      return '<button type="button" class="tr-item' + (i === pick ? ' tr-on' : '') + '" data-pick="' + i + '" style="' + at(x, y, 44, 56) + '">' +
        '<div style="height:' + gp(2) + '"></div>' + trophy(it, 32) +
        '<div class="tr-c tr-m" style="margin-top:' + gp(3) + '">Y' + it.y + '</div>' +
        '<div class="tr-c tr-m rbc-ui-dim" style="margin-top:' + gp(2) + '">' + esc(who) + '</div></button>';
    });
    var rows = Math.ceil(items.length / 6), more = rows > 2;
    h += '<div class="tr-scroll" style="' + at(20, 94, 292, 124) + '"><div style="position:relative;height:' + gp(rows * 60) + '">' + cells.join('') + '</div></div>';
    if (more) h += '<div style="' + at(304, 212) + '">&#9662;</div>';
    var it = items[pick];
    h += frame(324, 84, 142, 138, esc('Y' + it.y + ' ' + (HEAD[it.kind] || it.title)));
    if (picture(it) && it.uid) h += '<div style="' + at(334, 94) + '">' + trophy(it, 52) + '</div>' + logo(it.uid, 396, 100, 60, 40);
    else if (picture(it)) h += '<div style="' + at(366, 90) + '">' + trophy(it, 58) + '</div>';
    else if (it.uid) h += logo(it.uid, 365, 96, 60, 48);
    else h += '<div style="' + at(371, 98) + '">' + art(it.kind, 44) + '</div>';
    var big = it.kind === 'heis' || it.kind === 'star' ? it.n + (it.pos ? ' ' + it.pos : '') : it.school;
    h += text(330, 150, 130, esc(big), 'tr-c tr-m');
    var line = it.kind === 'heis' || it.kind === 'star' ? it.school : it.rec + (it.rank ? ' &middot; FINAL #' + it.rank : '');
    h += text(330, 164, 130, grey(it.kind === 'heis' || it.kind === 'star' ? esc(line) : line), 'tr-c tr-m');
    if (it.kind === 'conf' || it.kind === 'bowl') h += text(330, 180, 130, esc(it.kind === 'conf' ? String(it.title).replace(/ championship$/i, '') + ' CHAMPS' : it.title), 'tr-c tr-m');
    h += text(330, 200, 130, '<span style="color:#5cc8ff">' + esc(it.saveLabel) + '</span>' + debugTag(it), 'tr-c tr-m');
    return h;
  }

  // ---- LEGENDS -----------------------------------------------------------------
  var HONOR = {heisman: '<span class="rbc-ui-gold">HEISMAN</span>', aa: '<span class="rbc-ui-gold">ALL-AMERICA</span>', fraa: 'FRESHMAN AA'};
  function legendsView() {
    var title = cols([[24, 'YEAR'], [64, 'PLAYER'], [184, 'SCHOOL'], [292, 'HONOR'], [402, 'SAVE']]);
    if (!data.legends.length) return empty(title, 'NO LEGENDS YET. HEISMAN WINNERS, ALL-AMERICANS AND CAREER QBS SHOW UP HERE.');
    return frame(14, 44, 452, 178, title) + list(data.legends.map(function (l) {
      var honor = l.k === 'draft' ? '<span style="color:#5cc8ff">' + (l.round ? 'DRAFTED R' + l.round + ' #' + l.pick : 'UNDRAFTED') + '</span>' : HONOR[l.k] || '';
      return row([[40, 'Y' + l.y], [120, esc(l.n + (l.pos ? ' ' + l.pos : ''))], [108, esc(l.school)], [104, honor], [64, grey(esc(l.saveLabel)), 'tr-r']]);
    }));
  }

  // ---- RECORDS -----------------------------------------------------------------
  function recordsView() {
    var title = cols([[24, 'ALL-TIME RECORD'], [196, 'BEST'], [256, 'BY'], [384, 'WHERE']]);
    if (!data.records.length) return empty(title, 'NO RECORDS YET. PLAY A SEASON IN ANY SAVE.');
    return frame(14, 44, 452, 178, title) + list(data.records.map(function (r) {
      return row([[166, esc(r.label)], [54, '<span class="rbc-ui-gold">' + esc(r.value) + '</span>', 'tr-r'], [12, ''], [120, esc(r.who)], [84, grey(esc(r.where)), 'tr-r']]);
    }));
  }

  // ---- COACHES -----------------------------------------------------------------
  function coachesView() {
    var title = cols([[24, 'SAVE'], [96, 'COACH / PATH'], [296, 'YRS'], [348, 'W-L'], [412, 'TITLES']]);
    if (!data.coaches.length) return empty(title, 'NO SAVES YET. EVERY DYNASTY AND CAREER YOU PLAY GETS A ROW HERE.');
    var h = frame(14, 44, 452, 178, title), rows = '';
    data.coaches.forEach(function (c, i) {
      var y = i * 34, gone = c.gone;
      var name = c.mode === 'career' ? '<span style="color:#5cc8ff">' + esc(c.name) + ' QB</span>' : esc(c.name);
      rows += '<div style="position:absolute;' + at(0, y, 436, 34) + '">' +
        text(2, 2, 70, gone ? grey('DELETED') : esc(c.saveLabel), 'tr-c') + text(74, 2, 196, gone ? grey(name) : name, 'tr-c') +
        text(270, 2, 30, String(c.years), 'tr-r' + (gone ? ' rbc-ui-dim' : '')) + text(304, 2, 54, c.w + '-' + c.l, 'tr-r' + (gone ? ' rbc-ui-dim' : '')) +
        text(362, 2, 72, '<span class="' + (gone ? 'rbc-ui-dim' : 'rbc-ui-gold') + '">' + esc(c.titles) + '</span>', 'tr-r tr-c');
      (c.uids || []).slice(0, 7).forEach(function (u, j) { rows += logo(u, 74 + j * 26, 13, 20, 16, gone); });
      rows += '</div>';
    });
    var more = data.coaches.length * 34 > 162;
    h += '<div class="tr-scroll" style="' + at(22, 56, 436, 162) + '"><div style="position:relative;height:' + gp(data.coaches.length * 34) + '">' + rows + '</div></div>';
    if (more) h += '<div style="' + at(456, 212) + '">&#9662;</div>';
    return h;
  }

  function build() {
    if (screen) return screen;
    document.head.appendChild(css);
    screen = document.createElement('div');
    screen.id = 'rbc-trophy';
    screen.className = 'rbc-ui-screen';
    screen.addEventListener('click', function (e) {
      var p = e.target.closest('[data-pick]');
      if (p) { pick = Number(p.getAttribute('data-pick')) || 0; draw(); return; }
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var act = b.getAttribute('data-act');
      if (act === 'back') return close();
      tab = act; draw();
    });
    document.body.appendChild(screen);
    return screen;
  }
  function draw() {
    var R = root.RBC27TrophyRoom;
    data = R ? R.view() : {totals: {national: 0, conf: 0, bowls: 0, heisman: 0, careers: 0}, items: [], legends: [], records: [], coaches: []};
    // Saves on this device right now; rows for anything else are from deleted saves.
    var live = {};
    try {
      var S = root.RBSaveStorage;
      for (var slot = 1; slot <= 10; slot++) {
        var f = slot === 1 ? 'savedata.ini' : 'savedata' + slot + '.ini';
        var m = S && S.has(f) ? /(?:^|\n)\s*rb_trophy_id\s*=\s*"?([^"\r\n]*)/.exec(S.read(f)) : null;
        if (m) live[m[1]] = true;
      }
      var cur = R && R.current ? R.current().id : '';
      if (cur) live[cur] = true;
    } catch (_) {}
    data.coaches.forEach(function (c) { c.gone = !live[c.save]; c.uids = c.pathUids || []; });
    var h = '<div class="rbc-ui-stage">' + UI.header('TROPHY ROOM', {right: 'ALL SAVES'});
    h += tab === 'legends' ? legendsView() : tab === 'records' ? recordsView() : tab === 'coaches' ? coachesView() : caseView();
    h += UI.icon('back', {label: 'Back', attrs: {'data-act': 'back', style: at(5, 230, 32, 31)}});
    var x = 82;
    TABS.forEach(function (t) {
      h += UI.button(t[1], {cls: tab === t[0] ? 'rbc-ui-sel' : '', attrs: {'data-act': t[0], style: at(x, 232, t[2], 30)}});
      x += t[2] + 8;
    });
    // Picking a trophy redraws the page: keep the shelf where it was scrolled.
    var box = screen.querySelector('.tr-scroll'), keep = box && drawn === tab ? box.scrollTop : 0;
    screen.innerHTML = h + '</div>';
    drawn = tab;
    box = screen.querySelector('.tr-scroll');
    if (box && keep) box.scrollTop = keep;
  }
  function open(o) {
    opts = o || {};
    tab = 'case'; pick = 0;
    build();
    try { if (root.RBC27TrophyRoom) root.RBC27TrophyRoom.sync(); } catch (e) { console.warn('[RBC27 trophies] sync failed', e); }
    var home = document.getElementById('rbc-home');
    var fill = home ? getComputedStyle(home).getPropertyValue('--rbc-ui-fill').trim() : '';
    screen.style.setProperty('--rbc-ui-fill', fill || '#0b3069');
    draw();
    screen.style.display = 'flex';
    loadLogos().then(function () { if (screen.style.display === 'flex') draw(); });
  }
  function close() {
    if (!screen) return;
    screen.style.display = 'none';
    if (typeof opts.onClose === 'function') try { opts.onClose(); } catch (_) {}
  }

  root.RBC27TrophyScreen = {open: open, close: close,
    get visible() { return !!(screen && screen.style.display === 'flex'); }};
})(typeof window !== 'undefined' ? window : null);
