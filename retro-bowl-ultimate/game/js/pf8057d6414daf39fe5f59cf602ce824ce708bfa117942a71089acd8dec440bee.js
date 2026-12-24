/* RBC27 team-color menus: dynasty screens take your school's color instead
 * of the stock navy. Career's selected high school supplies the same palette
 * before college commitment, without changing the saved college team.
 *
 * The college UI reads one global, c_background (navy 5,50,110, set in
 * s_update_ui_colours). Every room blends its Background layer with it, and
 * buttons, panels and message boxes copy it when they are created. So the
 * swap is: keep that global on your team's color while you coach a dynasty
 * team, and when a room's background is set, repaint anything on screen that
 * still holds the old color.
 *
 * The gold accents (c_primary: schedule band, bars, highlights) work the
 * same way and take the school's other color.
 *
 * Color: lookup.csv primary; a primary too light for white text (LSU gold)
 * uses the secondary; black or grey schools get charcoal. Lightness is then
 * pulled to the navy's level so white text and the gold accents read the same.
 *
 * Player setting TEAM COLORS (Options page 3, on by default). Exhibition and online
 * use the generic purple fill and gold accents. Owns draw_hd_text and
 * draw_hd_text_color for native menu labels only. Match drawing is unchanged.
 * Check rooms as well as flags because co_mode stays on after
 * you leave a dynasty, and the exhibition flag is set only at kickoff.
 */
(function (root) {
  'use strict';
  if (!root || root.__rbc27TeamMenus) return;
  root.__rbc27TeamMenus = true;

  var NAVY = [5, 50, 110];
  var GOLD = [181, 158, 101];   // c_primary in college mode (s_get_college_primary_col)
  var colors = {};   // uid -> [primary, secondary] hex strings

  // Player setting TEAM COLORS on Options page 3 (settings.js), default on.
  function on() {
    var s = root.RBC27Settings;
    return !!(s && s.on('teamColors'));
  }
  fetch('html5game/v2/lookup.csv').then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
    var rows = t.split(/\r?\n/), head = (rows[0] || '').split('\t');
    var ic = head.indexOf('color'), ic2 = head.indexOf('color2');
    rows.slice(1).forEach(function (line) {
      var p = line.split('\t'), uid = Number(p[0]);
      if (uid > 0 && !colors[uid] && /^[0-9a-f]{6}$/i.test(p[ic] || '')) colors[uid] = [p[ic], p[ic2] || ''];
    });
  }).catch(function () {});

  function rgb(hex) { var n = parseInt(hex, 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  // Keep NAVY as the engine's original color for detecting untouched screens.
  function generic() {
    return rgb((root.RBC27Ultimate?.fill || '#392751').slice(1));
  }
  function lum(c) { return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255; }
  function sat(c) { return Math.max.apply(null, c) - Math.min.apply(null, c); }
  function toHls(c) {
    var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    var l = (mx + mn) / 2, h = 0, s = 0, d = mx - mn;
    if (d) {
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h /= 6;
    }
    return [h, l, s];
  }
  function fromHls(h, l, s) {
    function f(p, q, t) {
      if (t < 0) t += 1; if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    }
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    return [f(p, q, h + 1 / 3), f(p, q, h), f(p, q, h - 1 / 3)].map(function (v) { return Math.round(v * 255); });
  }
  // The menu color for a school, or null to keep the generic fill.
  function menuColor(uid) {
    var c = Array.isArray(uid) ? uid : root.RBC27HighSchoolDynasty?.live() ? schoolColors(root.RBC27HighSchoolDynasty.team(uid)) : colors[uid];
    if (!c) return null;
    var p = rgb(c[0]), s = /^[0-9a-f]{6}$/i.test(c[1]) ? rgb(c[1]) : null, pick = p;
    if (lum(p) > 0.5 && s && sat(s) > 40 && lum(s) < 0.5) pick = s;
    if (sat(pick) < 24) return [30, 30, 38];
    var hls = toHls(pick);
    return fromHls(hls[0], Math.max(0.18, Math.min(0.27, hls[1])), Math.max(0.55, hls[2]));
  }

  // The accent (stock gold) for a school: its other color, at a lightness
  // where white text still reads on it. White, black or grey seconds become
  // silver. If the accent would match the menu color, keep gold.
  function accentColor(uid) {
    var c = Array.isArray(uid) ? uid : root.RBC27HighSchoolDynasty?.live() ? schoolColors(root.RBC27HighSchoolDynasty.team(uid)) : colors[uid];
    if (!c) return null;
    var p = rgb(c[0]), s = /^[0-9a-f]{6}$/i.test(c[1]) ? rgb(c[1]) : null;
    var usedSecond = lum(p) > 0.5 && s && sat(s) > 40 && lum(s) < 0.5;
    var pick = usedSecond ? p : s;
    if (!pick || sat(pick) < 24) return [150, 152, 162];
    var hls = toHls(pick), bg = menuColor(uid);
    if (bg && sat(bg) >= 24) {
      var dh = Math.abs(hls[0] - toHls(bg)[0]);
      if (!Array.isArray(uid) && Math.min(dh, 1 - dh) < 0.05) return null; // high school keeps its actual secondary hue
    }
    return fromHls(hls[0], Math.max(0.5, Math.min(0.62, hls[1])), Math.max(0.4, Math.min(0.85, hls[2])));
  }

  function master() {
    try { return root.GetWithArray(root.YYASSET_REF(0x62))[0] || null; } catch (_) { return null; }
  }
  // Screens outside the dynasty keep the generic fill even while a dynasty is loaded
  // (co_mode stays on after you back out to the home screen).
  var NAVY_ROOMS = /^rm_(exhibition|exhibition_options|exhibition_postmatch|options_exh|title|kongregate|debug|choose_team|choose_team_college|params|params_save)$/;
  function roomName() {
    try { return String(root.room_get_name(root.g_pBuiltIn.get_current_room()) || ''); } catch (_) { return ''; }
  }
  function mine() {
    var g = root.global, m = master();
    try {
      var club = root.RBC27Franchise?.menuClub?.();
      if (club) return on() ? schoolColors(club) : null;
      if (on() && m && m.gmlco_mode && !g.gmlexhibition && !g.rbCollegeExhibition && !NAVY_ROOMS.test(roomName()) &&
          !(root.RBC27.online())) {
        if(root.RBC27HighSchoolDynasty?.live(m))
          return schoolColors(root.RBC27HighSchoolDynasty.team(m.gmlmyteam_id));
        var start = root.RBC27CareerStart;
        var pair = start && start.menuSchool && schoolColors(start.menuSchool());
        return pair || Number(m.gmlmyteam_id);
      }
    } catch (_) {}
    return null;
  }
  // The high school database is separate from lookup.csv. Feed the same
  // color transformations a validated pair instead of registering synthetic
  // IDs globally (which could leak across saves).
  function schoolColors(school) {
    if (!school) return null;
    var p=String(school.primary||'').replace(/^[$#]/,''),s=String(school.secondary||'').replace(/^[$#]/,'');
    return /^[0-9a-f]{6}$/i.test(p)?[p,s]:null;
  }
  function css(c) {
    return '#' + c.map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join('');
  }
  function paletteForSchool(school) {
    var pair = on() && schoolColors(school);
    return {background: css(pair && menuColor(pair) || generic()),
      accent: css(pair && accentColor(pair) || GOLD)};
  }
  function target() {
    var uid = mine(), c = uid === null ? null : menuColor(uid);
    c = c || generic();
    return root.make_color_rgb(c[0], c[1], c[2]);
  }
  function accentTarget() {
    var uid = mine(), c = uid === null ? null : accentColor(uid);
    c = c || GOLD;
    return root.make_color_rgb(c[0], c[1], c[2]);
  }
  var originalBlend = root.layer_background_blend;
  var navyValue = null;
  function navy() {
    if (navyValue === null) try { navyValue = root.make_color_rgb(NAVY[0], NAVY[1], NAVY[2]); } catch (_) {}
    return navyValue;
  }
  var goldValue = null;
  function gold() {
    if (goldValue === null) try { goldValue = root.make_color_rgb(GOLD[0], GOLD[1], GOLD[2]); } catch (_) {}
    return goldValue;
  }
  // Swap one global (background or accent) if it still holds the stock college
  // color or our own; returns [old, new] when it changed.
  var ours = {};   // every color this file has put on screen
  function swap(key, stock, mark, want) {
    var g = root.global, before = g[key];
    ours[want] = true;
    if (before !== stock && before !== g[mark]) return null;
    g[mark] = want;
    if (want === before) return null;
    g[key] = want;
    return [before, want];
  }
  // Point the globals at the right colors; repaint instances holding the old ones.
  function apply() {
    var g = root.global;
    if (!g || typeof root.make_color_rgb !== 'function') return null;
    var bg = swap('gmlc_background', navy(), 'rbTeamMenuColor', target());
    var ac = swap('gmlc_primary', gold(), 'rbTeamAccentColor', accentTarget());
    if (bg || ac) {
      try {
        root.GetWithArray(-3).forEach(function (o) {
          [bg, ac].forEach(function (sw) {
            if (!sw) return;
            if (o.gmlcolour === sw[0]) o.gmlcolour = sw[1];
            if (o.gmlbg_colour === sw[0]) o.gmlbg_colour = sw[1];
          });
        });
      } catch (_) {}
    }
    // The room may already have blended its Background layer with the old
    // color (exhibition: the room is set up before the exhibition flag), so
    // re-blend it when it still shows that color.
    if (typeof originalBlend === 'function') {
      try {
        var id = root.layer_background_get_id(root.layer_get_id('Background')), cur = g.gmlc_background;
        if (id !== -1) {
          var shown = root.layer_background_get_blend(id);
          if (shown !== cur && ours[shown] && (cur === navy() || cur === g.rbTeamMenuColor)) originalBlend.call(root, id, cur);
        }
      } catch (_) {}
    }
    var now = g.gmlc_background;
    return now === navy() || now === g.rbTeamMenuColor ? now : null;
  }

  // Buttons use the current drawing ink. Labels supply four corner colors.
  // Only recolor yellow and stock gold lettering on generic surfaces, leaving shadows,
  // special states, team panels and all match text in their original colors.
  var genericFill, genericInk;
  function menuInk(inst) {
    if (!inst || inst.gmltext == null || !root.global || !root.RBC27Ultimate) return null;
    if (genericFill == null) {
      genericFill = root.make_color_rgb.apply(root, generic());
      genericInk = root.make_color_rgb.apply(root, rgb(root.RBC27Ultimate.gold.slice(1)));
    }
    if (root.global.gmlc_background !== genericFill || roomName() === 'rm_match') return null;
    var face = inst.gmlcolour;
    if (face != null && face !== genericFill && !white(face)) return null;
    return genericInk;
  }
  function white(color) { return (color & 0xffffff) === 0xffffff; }
  function accentText(color) {
    var value = color & 0xffffff;
    return value === 0xffff || value === gold();
  }
  if (root.RBC27?.hook) {
    root.RBC27.hook('draw_hd_text', 'dynasty/team-menus', function (native) {
      return function (inst) {
        var ink = menuInk(inst);
        if (ink == null) return native.apply(this, arguments);
        var saved = root.draw_get_color();
        if (!accentText(saved)) return native.apply(this, arguments);
        root.draw_set_color(ink);
        try { return native.apply(this, arguments); }
        finally { root.draw_set_color(saved); }
      };
    });
    root.RBC27.hook('draw_hd_text_color', 'dynasty/team-menus', function (native) {
      return function (inst, other, x, y, text, a, b, c, d, alpha) {
        var ink = menuInk(inst);
        if (ink == null || !accentText(a) || a !== b || b !== c || c !== d)
          return native.apply(this, arguments);
        return native.call(this, inst, other, x, y, text, ink, ink, ink, ink, alpha);
      };
    });
  }

  var originalUi = root.gml_Script_s_update_ui_colours;
  if (typeof originalUi === 'function') {
    root.gml_Script_s_update_ui_colours = function () {
      var r = originalUi.apply(this, arguments);
      try { apply(); } catch (_) {}
      return r;
    };
  }
  // Each room's creation code blends its Background layer with the global.
  if (typeof originalBlend === 'function') {
    root.layer_background_blend = function (id, col) {
      try {
        // The engine uses a separate hardcoded blue for the loading room.
        if (col === root.make_color_rgb(12, 49, 105) && roomName() === 'rm_master')
          col = root.make_color_rgb.apply(root, generic());
        var g = root.global;
        if (g && (col === g.gmlc_background || col === navy() || col === g.rbTeamMenuColor)) {
          var now = apply();
          if (now !== null && (col === navy() || col === g.rbTeamMenuColor)) col = g.gmlc_background;
        }
      } catch (_) {}
      return originalBlend.call(this, id, col);
    };
  }
  // Some screens change mode without calling either hook (Exhibition from the
  // home screen sets its flag after the room is built), so check twice a second.
  setInterval(function () {
    if (on() || root.global && root.global.rbTeamMenuColor !== undefined) try { apply(); } catch (_) {}
  }, 500);
  root.RBC27TeamMenus = {apply: apply, colorFor: menuColor, accentFor: accentColor, paletteForSchool: paletteForSchool};
})(typeof window !== 'undefined' ? window : this);
