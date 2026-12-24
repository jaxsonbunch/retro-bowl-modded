/*
 * RBC27 career: the CAREER page (HTML, menus/ui-kit.js stage look), opened
 * from the hub's LIFE button in a career. One page with tabs along the top;
 * each tab lives in its own file and registers here:
 *   RBC27CareerScreen.tab('qbroom', {label: 'QB ROOM', order: 1,
 *     draw: function (m, ui) { return html; },        // stage markup, game px
 *     act: function (name, el, m) { ... }  });         // a data-act button
 * The native Life room (energy drinks, lifestyle) stays one tap away
 * (the NRG button), so nothing native is lost.
 *
 * Hub: menus/hub-buttons.js owns the hub setup; this file claims the LIFE
 * button (it goes to rm_qb_life, room 0x27) as MY CAREER while a career is
 * active. career-hub.js takes VIEW as FEED.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || !root.RBC27Career || !root.RBC27UI || root.RBC27CareerScreen) return;
  var RBC27 = root.RBC27, C = root.RBC27Career, UI = root.RBC27UI, at = UI.at, gp = UI.gp;
  var RM_QB_LIFE = 0x03000027;

  function esc(v) { return UI.esc(String(v == null ? '' : v)); }
  // Shared pieces for the tab files.
  var ui = {
    esc: esc, at: at, gp: gp,
    frame: function (x, y, w, h, title) {
      return '<div class="rbc-ui-frame" style="' + at(x, y, w, h) + '">' + (title ? '<div class="rbc-ui-ft"><span>' + title + '</span></div>' : '') + '</div>';
    },
    // Column labels along a frame's top line: [[x, label], ...] (stage px).
    cols: function (x, y, w, h, labels) {
      return '<div class="rbc-ui-frame" style="' + at(x, y, w, h) + '"></div>' + labels.map(function (l) {
        return '<div class="cr-lbl" style="' + at(l[0], y - 4) + '">' + l[1] + '</div>';
      }).join('');
    },
    text: function (x, y, html, w, cls) {
      return '<div class="cr-t ' + (cls || '') + '" style="' + at(x, y, w) + '">' + html + '</div>';
    },
    right: function (x, y, w, html, cls) {
      return '<div class="cr-t ' + (cls || '') + '" style="' + at(x, y, w) + ';text-align:right">' + html + '</div>';
    },
    bar: function (x, y, w, h, pct, fill) {
      return '<div class="rbc-ui-bar" style="' + at(x, y, w, h) + (fill ? ';--rbc-ui-barfill:' + fill : '') + '"><i style="width:' + Math.max(0, Math.min(100, pct)) + '%"></i></div>';
    },
    mark: function (x, y, h, colour) { return '<div style="' + at(x, y, 1, h) + ';position:absolute;background:' + (colour || '#fff') + '"></div>'; },
    button: function (x, y, w, h, label, act, cls) {
      return UI.button(label, {cls: cls || '', attrs: {'data-act': act, style: at(x, y, w, h)}});
    },
    // A faceless player card (64 x 80): position colour top, name, stars, one line.
    card: function (x, y, pos, name, stars, line, cls) {
      return '<div class="rbc-ui-card ' + (cls || '') + '" style="' + at(x, y, 64, 80) + '"><div class="top"><b>' + esc(pos) + '</b>' + UI.stars(stars) + '</div>' +
        '<div class="nm">' + esc(String(name).toUpperCase()) + '</div><div class="ln">' + line + '</div></div>';
    },
    GOLD: '#e8c86a', GOOD: '#7fe08a', BAD: '#ff6a4a'
  };

  var tabs = [];
  function tab(id, def) {
    if (typeof id !== 'string' || !def || typeof def.draw !== 'function') return false;
    var entry = Object.assign({id: id, order: 9}, def);
    tabs = tabs.filter(function (t) { return t.id !== id; }).concat([entry]).sort(function (a, b) { return a.order - b.order; });
    return true;
  }

  var css = document.createElement('style');
  css.textContent = [
    '#rbc-career{z-index:99991}',
    '#rbc-career .cr-t{position:absolute;white-space:nowrap;overflow:hidden}',
    '#rbc-career .cr-s{font-size:' + gp(7) + '}',
    '#rbc-career .cr-lbl{position:absolute;background:var(--rbc-ui-fill);padding:0 ' + gp(2) + ';white-space:nowrap}',
    '#rbc-career .cr-wrap{white-space:normal;line-height:' + gp(12) + '}',
    '#rbc-career .rbc-ui-card .nm{white-space:nowrap;overflow:hidden;padding:0 ' + gp(2) + '}',
    '#rbc-career .rbc-ui-card .top .rbc-ui-stars{position:absolute;left:0;right:0;bottom:' + gp(5) + ';justify-content:center;font-size:' + gp(11) + '}',
    '#rbc-career .rbc-ui-card.me{box-shadow:0 0 0 ' + gp(1) + ' #e8c86a,' + gp(-2) + ' ' + gp(2) + ' 0 ' + gp(1) + ' #606060}'
  ].join('');

  var page = null, current = null, proError = '';
  function screenColour() {
    var c = Number(root.global && root.global.gmlc_background);
    if (!Number.isFinite(c) || c < 0) return null;
    var hex = function (v) { return ('0' + (v & 255).toString(16)).slice(-2); };
    return '#' + hex(c) + hex(c >> 8) + hex(c >> 16); // GameMaker colours are BGR
  }
  function render() {
    var m = C.master();
    if (!page || !m) return;
    var pro = root.RBC27ProLeague?.careerStatus(m);
    if (pro) {
      renderPro(pro);
      return;
    }
    var visibleTabs = tabs.filter(function (tab) { return !tab.when || tab.when(m); });
    var t = visibleTabs.filter(function (x) { return x.id === current; })[0] || visibleTabs[0];
    if (!t) return;
    current = t.id;
    var s = C.state(m) || {};
    var h = '<div class="rbc-ui-stage">' + UI.header(t.title || t.label, {coin: Math.round(Number(s.clout) || 0), right: 'Y' + esc(m.gmlyear) + ' WK ' + esc(m.gmlweek)});
    // Tabs: the selected one grey (like League / Yearbook).
    var w = Math.min(96, Math.floor((452 - (visibleTabs.length - 1) * 8) / visibleTabs.length));
    var x0 = 240 - (visibleTabs.length * (w + 8) - 8) / 2;
    visibleTabs.forEach(function (x, i) {
      h += UI.button(x.label, {cls: x.id === current ? 'rbc-ui-sel' : '', attrs: {'data-tab': x.id, style: at(x0 + i * (w + 8), 36, w, 20)}});
    });
    try { h += t.draw(m, ui); } catch (e) { C.warn('screen ' + t.id, e); }
    h += UI.icon('back', {label: 'Back', attrs: {'data-act': 'back', style: at(5, 230, 32, 31)}});
    if (C.active()) h += ui.button(400, 232, 72, 30, 'NRG', 'nrg');
    page.innerHTML = h + '</div>';
  }
  function renderPro(info) {
    var league = root.RBC27ProLeague, entry = info.entry, p = info.player;
    var h = '<div class="rbc-ui-stage">' + UI.header('NFL CAREER', {badges: false, right: 'Y' + entry.rookieYear + ' WK ' + info.week});
    var draft = entry.pick ? 'ROUND ' + Math.ceil(entry.pick / 32) + ' · PICK ' + entry.pick + ' · ' + league.team(entry.draftClub) : 'UNDRAFTED FREE AGENT';
    h += ui.frame(18, 43, 444, 54, 'DRAFT NIGHT') + ui.text(30, 53, esc(p?.name || 'YOUR PLAYER'), 420) +
      ui.text(30, 73, esc(draft.toUpperCase()), 420, 'rbc-ui-gold');
    h += ui.frame(18, 112, 444, 103, 'ROOKIE SEASON');
    var club = info.club >= 0 ? league.team(info.club) : '';
    var awards = root.RBC27Awards;
    if (info.offers.length) {
      h += ui.text(30, 124, 'CHOOSE A TEAM WITH ROOM TO SIGN YOU', 420);
      info.offers.forEach(function (offer, i) {
        h += ui.button(30 + i * 143, 157, 134, 32, esc(league.team(offer.club).toUpperCase()), 'sign-' + offer.club);
      });
    } else {
      var note = info.finished ? 'ROOKIE SEASON COMPLETE' :
        info.club < 0 ? 'UNSIGNED · NO CURRENT OFFERS' : club.toUpperCase() + ' · ' + p.pos + (p.start ? ' · STARTER' : ' · RESERVE');
      h += ui.text(30, 123, esc(note), 420);
      var line = p?.stats && awards?.statLine({pos: p.pos, s: p.stats});
      var opponent = info.opponent >= 0 ? 'NEXT GAME · ' + league.team(info.opponent).toUpperCase() :
        info.club < 0 ? 'CHECK BACK AFTER THE NEXT LEAGUE WEEK' : info.week <= 18 ? 'BYE WEEK' : 'NO GAME THIS ROUND';
      h += ui.text(30, 145, line ? esc(p.stats.games + ' GP · ' + line.toUpperCase()) : 'NO NFL STATS YET', 420, 'cr-s');
      var rookie = [info.award?.oroy, info.award?.droy].find(function (candidate) { return candidate?.id === p?.id && candidate; });
      if (rookie) h += ui.text(30, 167, 'ROOKIE OF THE YEAR', 420, 'rbc-ui-gold');
      if (!info.finished) h += ui.text(30, 188, esc(opponent), 420, 'cr-s') +
        ui.button(314, 232, 150, 30, 'SIM NFL WEEK', 'pro-week-' + info.week);
    }
    if (proError) h += ui.text(30, 201, esc(proError.toUpperCase()), 420, 'cr-s rbc-ui-bad');
    h += UI.icon('back', {label: 'Back', attrs: {'data-act': 'back', style: at(5, 230, 32, 31)}});
    page.innerHTML = h + '</div>';
  }
  function open(id) {
    if (!C.playerSeason(C.master())) return false;
    if(!id && root.RBC27Journey?.open('hub'))return true;
    if (!page) {
      document.head.appendChild(css);
      page = document.createElement('div');
      page.id = 'rbc-career';
      page.className = 'rbc-ui-screen';
      document.body.appendChild(page);
      page.addEventListener('click', function (e) {
        var tb = e.target.closest && e.target.closest('[data-tab]');
        if (tb) { current = tb.getAttribute('data-tab'); render(); return; }
        var b = e.target.closest && e.target.closest('[data-act]');
        if (!b) return;
        var act = b.getAttribute('data-act');
        if (act === 'back') { close(); return; }
        var league = root.RBC27ProLeague, m = C.master();
        if (league?.careerStatus(m)) {
          proError = '';
          try {
            if (/^pro-week-\d+$/.test(act)) league.careerWeek(m, Number(act.slice(9)));
            else if (/^sign-\d+$/.test(act)) league.careerSign(m, Number(act.slice(5)));
          } catch (e) { C.warn('NFL career', e); proError = 'Could not save. Try again.'; }
          render();
          return;
        }
        if (act === 'nrg') { close(); try { root.room_goto(root.YYASSET_REF(RM_QB_LIFE)); } catch (err) { C.warn('nrg', err); } return; }
        var t = tabs.filter(function (x) { return x.id === current; })[0];
        if (t && t.act) { try { t.act(act, b, C.master()); } catch (err) { C.warn('screen act', err); } }
        render();
      });
    }
    if (id) current = id;
    proError = '';
    page.style.setProperty('--rbc-ui-fill', screenColour() || '#0b3069');
    render();
    page.style.display = 'flex';
    return true;
  }
  function close() { if (page) page.style.display = 'none'; }

  RBC27.hubButtons.swap('career', {
    find: function (b) {
      if (C.signedPlayer(C.master())) {
        var view = typeof kgml_Script_s_btn_division_home_view !== 'undefined' ? kgml_Script_s_btn_division_home_view : 100055;
        return Number(b.gmlonClickAction) === Number(view);
      }
      return Number(b.gmlgoto_room) === Number(root.YYASSET_REF(RM_QB_LIFE));
    },
    text: 'My Career',
    when: function () { var m = C.master(); return C.playerSeason(m) && !(Number(m.gmlintro) > 0); },
    click: function () { open(); }
  });

  root.RBC27CareerScreen = {tab: tab, open: open, close: close, render: render, ui: ui,
    get visible() { return !!(page && page.style.display === 'flex'); }};
})(typeof window !== 'undefined' ? window : null);
