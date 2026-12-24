/*
 * RBC27 title celebration: a trophy hoist when your school wins the national
 * title or its conference.
 *
 * The game already ends a title season on its winners room (rm_winners:
 * your roster and coaches lined up, fireworks, brass). Before that room
 * shows, this page puts the moment on screen first: the trophy rises out of
 * the bottom, and the page says what you won (NATIONAL CHAMPIONS /
 * <CONFERENCE> CHAMPIONS), the title-game score, the season record and
 * which title it is. CONTINUE fades it out onto the native winners room.
 *
 * Trophy art: html5game/trophies/ (ncaa.png for national titles, the
 * conference drawings for FBS conferences; anything else falls back to the
 * national trophy tinted silver).
 *
 * Owns: s_show_rm_winners (the native call that opens the winners room).
 * Uses: nothing else. College dynasty only, never online.
 * Debug toggle: titleCelebration (shipped on; debug off-switch).
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || !root.RBC27UI || root.RBC27TitleCelebration) return;
  var RBC27 = root.RBC27, UI = root.RBC27UI, at = UI.at, gp = UI.gp, esc = UI.esc;
  var OWNER = 'dynasty/title-celebration';

  RBC27.knobs('Dynasty: new screens (test)', [
    {key: 'titleCelebration', label: 'Title celebration: trophy hoist', toggle: true, on: true, fixed: true}
  ]);
  RBC27.feature({id: 'titleCelebration', area: 'dynasty', name: 'Title celebration', default: true, online: 'off'});

  // ---- what was won ---------------------------------------------------------
  // Same name matching as the Trophy Room shelf (dynasty/trophy-screen.js).
  var CONF_ART = [
    [/^(atlantic coast|acc)\b/, 'acc'], [/^big 12\b/, 'big12'], [/^big ten\b/, 'big10'],
    [/^sun belt\b/, 'sunbelt'], [/^pac-?\s?12\b/, 'pac12'], [/^(southeastern|sec)\b/, 'sec'],
    [/^mountain west\b/, 'mw'], [/^(conference usa|c-?usa)\b/, 'cusa'], [/^(mid-american|mac)\b/, 'mac'],
    [/^american\b/, 'american']
  ];
  function confArt(name) {
    var n = String(name || '').toLowerCase();
    for (var i = 0; i < CONF_ART.length; i++) if (CONF_ART[i][0].test(n)) return CONF_ART[i][1];
    return '';
  }
  // "Southeastern Conference Championship Game" -> "SOUTHEASTERN CONFERENCE"
  function confTitle(name) {
    return String(name || '').replace(/\s*championship game\s*$/i, '').replace(/\s*championship\s*$/i, '').toUpperCase();
  }
  function ordinal(n) {
    var s = ['TH', 'ST', 'ND', 'RD'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }
  function field(map, key) { try { return root.ds_map_find_value(map, key); } catch (_) { return undefined; } }
  function hex(v, d) {
    var m = /^\$?#?([0-9a-f]{6})$/i.exec(String(v || '').trim());
    return m ? '#' + m[1] : d;
  }

  // The finished title game: the newest played fixture of this competition
  // with your school in it.
  function titleGame(m, cid) {
    var best = null;
    try {
      for (var i = 0, n = root.ds_list_size(m.gmlschedule); i < n; i++) {
        var f = root.ds_list_find_value(m.gmlschedule, i);
        if (Number(field(f, 'cid')) !== cid) continue;
        var a = Number(field(f, 'away_team')), h = Number(field(f, 'home_team')), me = Number(m.gmlmyteam_id);
        if ((a !== me && h !== me) || !(Number(field(f, 'away_score')) >= 0)) continue;
        if (!best || Number(field(f, 'week')) >= Number(field(best, 'week'))) best = f;
      }
    } catch (_) {}
    return best;
  }
  function teamTla(m, id) {
    try { return String(field(root.gml_Script_s_get_team_by_id(m, m, id), 'tla') || ''); } catch (_) { return ''; }
  }

  // Decide from the native call's arguments. Returns null for anything that
  // is not a national or conference title (bowls keep the native room).
  function moment(m, cid, tier, custom) {
    var team = m.gmlmyteam, comp = null, name = '';
    if (cid >= 0) {
      try { comp = root.yyInst(m, m, root.gml_Script_s_get_competition(m, m, cid)); name = String(comp && comp.gmlname || ''); } catch (_) {}
    }
    var kind = null;
    if (tier === 'v_gold') kind = 'national';
    else if (custom) { kind = 'conference'; name = String(custom); }
    else if (/conference|championship game/i.test(name) && !/bowl|playoff/i.test(name)) kind = 'conference';
    if (!kind) return null;
    var wins = Number(field(team, 'wins')) || 0, losses = Number(field(team, 'losses')) || 0;
    var count = Number(kind === 'national' ? m.gmlrec_champ_wins : m.gmlrec_conf_champ_wins) || 0;
    var fix = cid >= 0 ? titleGame(m, cid) : null, score = '';
    if (fix) {
      var a = Number(field(fix, 'away_team')), h = Number(field(fix, 'home_team'));
      score = teamTla(m, a) + ' ' + field(fix, 'away_score') + ' · ' + field(fix, 'home_score') + ' ' + teamTla(m, h);
    }
    var art = kind === 'national' ? 'ncaa' : confArt(name);
    return {
      kind: kind,
      title: kind === 'national' ? 'NATIONAL CHAMPIONS' : (confTitle(name) || 'CONFERENCE') + ' CHAMPIONS',
      school: String(field(team, 'name') || '').toUpperCase(),
      uid: Number(field(team, 'uid')),
      score: score,
      line: wins + '-' + losses + (count > 0 ? ' · ' + ordinal(count) + (kind === 'national' ? ' NATIONAL TITLE' : ' CONFERENCE TITLE') : ''),
      art: 'html5game/trophies/' + (art || 'ncaa') + '.png',
      silver: !art,
      colours: [hex(field(team, 'colhelmet'), '#c8102e'), hex(field(team, 'colshirt'), '#ffffff'), hex(field(team, 'coltertiary'), '#ffd34d')]
    };
  }

  // ---- logos (same lookup files as the home screen) ------------------------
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

  // ---- the page ---------------------------------------------------------------
  var css = document.createElement('style');
  css.textContent = [
    '#rbc-tc{z-index:99993;transition:opacity .45s}',
    '#rbc-tc.rbc-tc-out{opacity:0;pointer-events:none}',
    '#rbc-tc .rbc-ui-stage{overflow:hidden}',
    '#rbc-tc .tc-trophy{position:absolute;object-fit:contain;image-rendering:pixelated;animation:tc-hoist 1.6s steps(190,end) both}',
    '#rbc-tc .tc-trophy.tc-silver{filter:grayscale(1) brightness(1.25)}',
    '#rbc-tc .tc-logo{position:absolute;object-fit:contain;image-rendering:pixelated}',
    '#rbc-tc .tc-t{position:absolute;text-align:center;white-space:nowrap;overflow:hidden}',
    '#rbc-tc .tc-big{font-size:' + gp(16) + ';line-height:1;text-shadow:calc(var(--rbc-gp)*-1) calc(var(--rbc-gp)*1) 0 #000}',
    '#rbc-tc .tc-gold{color:#ffd34d}',
    '@keyframes tc-hoist{from{transform:translateY(calc(var(--rbc-gp)*190))}to{transform:none}}'
  ].join('');
  var page = null;

  function shade(c, k) {
    var n = parseInt(c.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    return 'rgb(' + Math.round(r * k) + ',' + Math.round(g * k) + ',' + Math.round(b * k) + ')';
  }
  function draw(w) {
    var logo = logos && logos[w.uid];
    var h = '<div class="rbc-ui-stage">';
    // Long conference names shrink to fit the width (about 1 game px per
    // font px per letter in this font).
    var fs = Math.min(16, Math.floor(464 / Math.max(1, w.title.length)));
    h += '<div class="tc-t tc-big" style="' + at(0, 10 + (16 - fs) / 2, 480) + ';font-size:' + gp(fs) + '">' + esc(w.title) + '</div>';
    h += '<div class="tc-t" style="' + at(0, 31, 480) + '">' + esc(w.school) + '</div>';
    if (w.score) h += '<div class="tc-t tc-gold" style="' + at(0, 44, 480) + '">' + esc(w.score) + '</div>';
    if (logo) {
      h += '<img class="tc-logo" alt="" src="' + esc(logo) + '" style="' + at(40, 90, 96, 80) + '">';
      h += '<img class="tc-logo" alt="" src="' + esc(logo) + '" style="' + at(344, 90, 96, 80) + '">';
    }
    h += '<img class="tc-trophy' + (w.silver ? ' tc-silver' : '') + '" alt="" src="' + esc(w.art) + '" style="' + at(190, 58, 100, 150) + '">';
    h += '<div class="rbc-ui-frame" style="' + at(140, 214, 200, 20) + '"></div>';
    h += '<div class="tc-t" style="' + at(140, 220, 200) + '">' + esc(w.line) + '</div>';
    h += UI.button('CONTINUE', {attrs: {'data-act': 'go', style: at(374, 232, 96, 30)}});
    page.innerHTML = h + '</div>';
  }
  function close() {
    if (!page || page.classList.contains('rbc-tc-out')) return;
    page.classList.add('rbc-tc-out');
    setTimeout(function () { if (page) page.style.display = 'none'; }, 500);
  }
  function open(w) {
    if (!page) {
      document.head.appendChild(css);
      page = document.createElement('div');
      page.id = 'rbc-tc';
      page.className = 'rbc-ui-screen';
      page.addEventListener('click', function (e) { if (e.target.closest('[data-act="go"]')) close(); });
      document.body.appendChild(page);
    }
    var c0 = w.colours[0];
    page.style.setProperty('--rbc-ui-fill', shade(c0, 0.55));
    page.style.background = shade(c0, 0.55);
    page.classList.remove('rbc-tc-out');
    draw(w);
    page.style.display = 'flex';
    loadLogos().then(function () { if (page.style.display === 'flex' && !page.classList.contains('rbc-tc-out')) draw(w); });
  }

  // ---- the native moment ----------------------------------------------------
  RBC27.hook('s_show_rm_winners', OWNER, function (native) {
    return function (inst, other, doAwards, cid, tier, custom) {
      var r = native.apply(this, arguments);
      try {
        var m = RBC27.master();
        if (RBC27.on('titleCelebration') && !RBC27.online() && m && Number(doAwards) === 0 &&
            root.gml_Script_s_is_co_mode(m, m) && !(root.global && root.global.gmlexhibition)) {
          var w = moment(m, Number(cid), String(tier || ''), custom ? String(custom) : '');
          if (w) open(w);
        }
      } catch (e) { console.warn('[RBC27 title celebration] skipped', e); }
      return r;
    };
  });

  root.RBC27TitleCelebration = {
    // Debug/preview: RBC27TitleCelebration.preview('national' | 'conference')
    preview: function (kind) {
      var m = RBC27.master();
      if (!m) return false;
      var w = moment(m, -1, kind === 'conference' ? '' : 'v_gold', kind === 'conference' ? 'Southeastern Conference Championship Game' : '');
      if (w) open(w);
      return !!w;
    },
    close: close
  };
})(typeof window !== 'undefined' ? window : null);
