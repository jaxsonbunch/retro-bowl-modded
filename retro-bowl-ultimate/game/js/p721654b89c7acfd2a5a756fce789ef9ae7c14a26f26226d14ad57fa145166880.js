/*
 * RBC27 team picker: the game's own way to choose a school (Exhibition >
 * CHANGE TEAM), for HTML screens that used to show a browser dropdown.
 *
 *   step 1  division row (FBS / FCS / D2) and that division's conferences
 *   step 2  the conference (gold) and its schools as team-colour tiles
 *
 * It opens on step 2 for the school already picked (one tap to change
 * within the conference); the back arrow goes to step 1, then closes.
 *
 * RBC27TeamPicker.open({
 *   title:    'CHANGE TEAM',
 *   teams:    {uid: {name, conference}},       schools that may be picked
 *   confs:    {id: {name, tla, tier}},         tier 1 FBS, 2 FCS, 3 D2
 *   conferenceTabs: true,                     optional direct AFC/NFC tabs for pro tiles with team.color
 *   selected: uid,                             marked with a gold line
 *   onPick:   function (uid) {},               called once, then it closes
 *   onClose:  function () {}                   back out without a pick
 *   zIndex:   100001                           optional, to open above a screen
 * })
 * RBC27TeamPicker.color(uid) = the school colour ('#rrggbb') or null.
 *
 * Plain HTML on the ui-kit stage (menus/ui-kit.js); no game hooks, so it is
 * safe anywhere, online included.
 */
(function (root) {
  'use strict';
  if (!root || root.RBC27TeamPicker) return;
  var UI = root.RBC27UI;
  if (!UI) return;
  var at = UI.at;

  var DIVISIONS = [[1, 'FBS'], [2, 'FCS'], [3, 'D2']];
  var PER_PAGE = 16;   // 4 x 4 tiles, like the game's conference page

  // School colours from the same lookups the online lobby and team menus read.
  var colors = {};
  ['html5game/v2/lookup.csv', 'html5game/v2/d2/lookup.csv'].forEach(function (src) {
    try {
      root.fetch(src).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
        var rows = t.replace(/\r/g, '').split('\n'), head = (rows.shift() || '').split('\t');
        var iu = head.indexOf('uid'), ic = head.indexOf('color');
        rows.forEach(function (line) {
          var p = line.split('\t'), uid = Number(p[iu]);
          if (uid > 0 && !colors[uid] && /^[0-9a-f]{6}$/i.test(p[ic] || '')) colors[uid] = '#' + p[ic];
        });
      }).catch(function () {});
    } catch (_) {}
  });
  function color(uid) { return colors[uid] || null; }

  var css = document.createElement('style');
  css.textContent = '#rbc-tpick{--rbc-ui-fill:var(--rbu-fill,#0b3069);z-index:99995}' +
    '#rbc-tpick .rbc-ui-tile{letter-spacing:0!important}#rbc-tpick .rbc-ui-tile .tn{max-width:100%;padding:0 ' + UI.gp(3) + ';line-height:1.15}' +
    '#rbc-tpick .conf-card{padding-left:' + UI.gp(30) + ';padding-right:' + UI.gp(4) + ';white-space:normal}' +
    '#rbc-tpick .conf-card .tn{padding:0}' +
    '#rbc-tpick .conf-card img{position:absolute;left:' + UI.gp(1) + ';width:' + UI.gp(27) + ';height:' + UI.gp(26) +
      ';background:white;object-fit:contain;image-rendering:pixelated;pointer-events:none}';
  var screen = null, opts = null, step = 2, division = 1, conf = null, page = 0;

  function build() {
    if (screen) return;
    document.head.appendChild(css);
    screen = document.createElement('div');
    screen.id = 'rbc-tpick';
    screen.className = 'rbc-ui-screen';
    screen.setAttribute('role', 'dialog');
    screen.addEventListener('click', onClick);
    document.body.appendChild(screen);
    // Only the first open can beat the conference JSON on a cold connection.
    root.RBC27TeamCards?.conferenceReady?.then(function () {
      if (step === 1 && screen.style.display === 'flex') render();
    });
  }
  function confsIn(tier) {
    var used = {};
    Object.keys(opts.teams).forEach(function (uid) { used[opts.teams[uid].conference] = true; });
    return Object.keys(opts.confs).map(Number).filter(function (c) { return used[c] && Number(opts.confs[c].tier) === tier; })
      .sort(function (a, b) { return String(opts.confs[a].tla).localeCompare(String(opts.confs[b].tla)); });
  }
  function teamsIn(c) {
    return Object.keys(opts.teams).map(Number).filter(function (uid) { return opts.teams[uid].conference === c; })
      .sort(function (a, b) { return opts.teams[a].name.localeCompare(opts.teams[b].name); });
  }
  function btn(label, attrs, cls) { return UI.button(label, {cls: cls || '', attrs: attrs}); }
  function render() {
    var h = '<div class="rbc-ui-stage"><div class="rbc-ui-head"><h1>' + UI.esc(opts.title || 'CHANGE TEAM') + '</h1></div>';
    if (step === 1) {
      DIVISIONS.forEach(function (d, i) {
        if (!confsIn(d[0]).length) return;
        h += btn(d[1], {'data-div': d[0], style: at(80 + i * 110, 33, 100, 30)}, d[0] === division ? 'rbc-ui-pick' : '');
      });
      var cs = confsIn(division), pages = Math.max(1, Math.ceil(cs.length / PER_PAGE));
      page = Math.min(page, pages - 1);
      cs.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE).forEach(function (c, i) {
        var row = opts.confs[c], caption = row.tla || row.name, label = UI.esc(caption);
        var card = root.RBC27TeamCards?.conferenceCard?.(row.tier, row.tla, row.name);
        var attrs = {'data-conf': c, style: at(26 + (i % 4) * 110, 74 + Math.floor(i / 4) * 38, 102, 30)};
        if (card) {
          attrs.style += ';--rbc-ui-fill:' + card.primary;
          // Online groups may use full names like CONFERENCE CAROLINAS.
          var longest = Math.max.apply(null, caption.split(/\s+/).map(function (word) { return word.length; }));
          if (longest > 7) attrs.style += ';font-size:' + UI.gp(62 / longest);
          label = '<img alt="" src="html5game/logos/' + card.logo + '"><span class="tn">' + label + '</span>';
        }
        h += btn(label, attrs, card ? 'rbc-ui-tile conf-card' : '');
      });
      h += pager(pages);
    } else {
      if (opts.conferenceTabs) {
        Object.keys(opts.confs).map(Number).forEach(function (c, i) {
          h += btn(UI.esc(opts.confs[c].name), {'data-conf': c, style: at(135+i*110, 33, 100, 30)}, conf===c?'rbc-ui-pick':'');
        });
      } else h += btn(UI.esc(opts.confs[conf].tla || opts.confs[conf].name), {'data-back': 1, style: at(190, 33, 100, 30)}, 'rbc-ui-pick');
      var ts = teamsIn(conf), tp = Math.max(1, Math.ceil(ts.length / PER_PAGE));
      page = Math.min(page, tp - 1);
      ts.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE).forEach(function (uid, i) {
        var name = String(opts.teams[uid].name).toUpperCase();
        var fill = opts.conferenceTabs && /^#[0-9a-f]{6}$/i.test(opts.teams[uid].color) ? opts.teams[uid].color : color(uid);
        h += '<button type="button" class="rbc-ui-btn rbc-ui-tile' + (uid === opts.selected ? ' rbc-ui-mark' : '') + '" data-team="' + uid +
          '" style="' + at(26 + (i % 4) * 110, 74 + Math.floor(i / 4) * 38, 102, 30) + ';--rbc-ui-fill:' + (fill || 'var(--rbu-fill,#05326e)') + '">' +
          '<span class="tn">' + UI.esc(name) + '</span></button>';
      });
      h += pager(tp);
    }
    h += UI.icon('back', {label: 'Back', attrs: {'data-back': 1, style: at(5, 230, 32, 31)}}) + '</div>';
    screen.innerHTML = h;
  }
  function pager(pages) {
    if (pages < 2) return '';
    return '<button type="button" class="rbc-ui-tri rbc-ui-l" data-page="-1" aria-label="Previous" style="' + at(0, 140) + '"' + (page > 0 ? '' : ' disabled') + '></button>' +
      '<button type="button" class="rbc-ui-tri rbc-ui-r" data-page="1" aria-label="Next" style="' + at(466, 140) + '"' + (page < pages - 1 ? '' : ' disabled') + '></button>';
  }
  function onClick(e) {
    var t = e.target.closest && e.target.closest('button');
    if (!t) return;
    if (t.dataset.team) { var o = opts; close(); if (o.onPick) o.onPick(Number(t.dataset.team)); return; }
    if (t.dataset.page) { page += Number(t.dataset.page); render(); return; }
    if (t.dataset.div) { division = Number(t.dataset.div); page = 0; render(); return; }
    if (t.dataset.conf) { conf = Number(t.dataset.conf); step = 2; page = 0; render(); return; }
    if (t.dataset.back) {
      if (step === 2 && !opts.conferenceTabs) { step = 1; division = Number(opts.confs[conf].tier) || division; page = 0; render(); return; }
      var c = opts; close(); if (c.onClose) c.onClose();
    }
  }
  function open(o) {
    opts = o || {};
    if (!opts.teams || !opts.confs) return;
    build();
    var sel = opts.teams[opts.selected];
    // A new online player has no previous club. Open the first pro tab
    // without marking a team or showing the college division selector.
    conf = sel ? sel.conference : opts.conferenceTabs ? Number(Object.keys(opts.confs)[0]) : null;
    step = conf != null ? 2 : 1;
    division = conf != null ? Number(opts.confs[conf].tier) || 1 : (confsIn(1).length ? 1 : confsIn(2).length ? 2 : 3);
    page = 0;
    if (step === 2) { var i = teamsIn(conf).indexOf(Number(opts.selected)); page = i > 0 ? Math.floor(i / PER_PAGE) : 0; }
    screen.style.setProperty('--rbc-ui-fill', opts.fill || 'var(--rbu-fill,#0b3069)');
    screen.style.zIndex = opts.zIndex || '';
    render();
    screen.style.display = 'flex';
  }
  function close() { if (screen) screen.style.display = 'none'; }

  root.RBC27TeamPicker = {open: open, close: close, color: color,
    get visible() { return !!(screen && screen.style.display === 'flex'); }};
})(typeof window !== 'undefined' ? window : null);
