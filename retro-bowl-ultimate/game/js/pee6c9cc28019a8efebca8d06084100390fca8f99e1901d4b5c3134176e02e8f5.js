/* RBC27 night games: some games kick off under the lights.
 *
 * Look: one pass at the end of the controller's draw-begin (after the field,
 * crowd and sidelines, before any player). The stands and sidelines go dark
 * navy, the playing surface stays mostly lit under a soft warm wash, light
 * banks glow along the top of the stands. All of it is a handful of
 * rectangles a frame (no textures), snapped
 * to the art's pixel grid. Players are drawn after this pass, so they stay
 * at full colour and read as floodlit. During a home touchdown celebration
 * the banks fade out and the field, players and goalposts dim together.
 *
 * Schedule: there are no kickoff times in the save, so the night flag is a
 * hash of season, week and the two schools (like the crowd-size roll). The
 * same game is always day or always night, across reloads, with nothing
 * added to the save. Base odds 16%, more for ranked matchups, rivalries and
 * big postseason games: about 3 night games in a 12-game season.
 *
 * Exhibition: a TIME OF DAY row (Random / Day / Night) under the other options,
 * added to the native options room. Random is 30% night.
 *
 * Time of day (with LIGHTING): the same pass also
 * draws golden hour (amber light, the stands' shadow stepped across the near
 * side) and dusk (purple stands, lights at half). Each game gets a kickoff
 * slot from a second hash: day, afternoon (day, golden by the 2nd quarter,
 * dusk in the 4th), evening (dusk, night by the 2nd quarter) or night. Rain
 * and snow swap golden light for a grey sky. Domes use the ungraded field art. Debug
 * choice `todForce` pins one look. Exhibition adds Afternoon and Evening.
 *
 * Noon (needs time of day): day
 * games get their own grade instead of the plain art. Richer grass that
 * brightens toward the far sideline, cool shade on the stands, the stands'
 * roofline shadow across the near sideline, and a slightly darker top and bottom.
 * The shadow grows through the season as the
 * sun gets lower (week 1 to week 12, full depth in the postseason).
 *
 * Extras with time of day (shipped; debug off-switches retired Dec 7):
 * `playerLight` redraws each player as a faint silhouette in the light's
 * colour (amber at golden hour, purple at dusk, cool in the noon or golden
 * shadow, grey in rain), so players sit in the same light as the field.
 * `goldenRim` gives golden hour the noon roofline shadow, longer.
 * `rainGrade` replaces the flat grey of rain and snow days with a wet-turf
 * grade (rain) or a cold blue one (snow).
 *
 * Career's senior-season games use the lighting.nightRequired modifier:
 * always a night kickoff, independently of exhibition or debug time choices.
 * Player setting LIGHTING (Options page 3, on by default).
 * Debug choice `nightForce` makes every game a day or a night game.
 * RBC27Night.force(true|false|null) overrides both, for scripts.
 */
(function (root) {
  'use strict';
  // Debug-panel knobs this file reads (values: html5game/mod/tuning.js).
  if (root && root.RBC27) {
    root.RBC27.knobs('Test tools', [
      {key: 'nightForce', label: 'Force day or night', min: 0, max: 2, step: 1, base: 0, names: ['by chance', 'day', 'night']},
      {key: 'todForce', label: 'Force a look (time of day on)', min: 0, max: 5, step: 1, base: 0, names: ['by kickoff', 'day', 'golden hour', 'dusk', 'night', 'overcast']}
    ]);
  }
  if (!root || root.__rbc27Night) return;
  root.__rbc27Night = true;

  var forced = null;
  var rivals = null;

  // Player setting LIGHTING on Options page 3 (settings.js) covers night
  // games and time of day.
  function on() {
    var s = root.RBC27Settings;
    return !!(s && s.on('lighting'));
  }
  // Time of day (golden hour, dusk, overcast, light that changes during the
  // match). Brings night scheduling with it, so it works on its own.
  function todOn() {
    var s = root.RBC27Settings;
    return !!(s && s.on('lighting'));
  }
  function anyOn() { return on() || todOn(); }
  // Noon grade for day games (part of time of day).
  function noonOn() { return todOn(); }
  function controller() {
    try { return root.GetWithArray(root.YYASSET_REF(0x69))[0] || null; } catch (_) { return null; }
  }
  function master() {
    try { return root.GetWithArray(root.YYASSET_REF(0x62))[0] || null; } catch (_) { return null; }
  }

  fetch('html5game/v2/Rivalries_CO.txt').then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
    rivals = new Set();
    t.split(/\r?\n/).slice(1).forEach(function (line) {
      var p = line.split('\t'), a = Number(p[0]), b = Number(p[1]);
      if (a && b) { rivals.add(a + ':' + b); rivals.add(b + ':' + a); }
    });
  }).catch(function () { rivals = new Set(); });

  function hash01(a, b, c, d) {
    var x = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719 + d * 3.117 + 0.5) * 43758.5453;
    return x - Math.floor(x);
  }
  function rank(team) {
    try { return typeof root.rb_crowd_rank === 'function' ? root.rb_crowd_rank(team) : 0; } catch (_) { return 0; }
  }
  // Chance of a night kickoff for this matchup.
  // `c` is any instance that can look up the fixture (the match controller,
  // or the prematch screen before kickoff); away and home are team maps.
  function nightChance(c, m, away, home) {
    var a = Number(root.ds_map_find_value(away, 'uid')), h = Number(root.ds_map_find_value(home, 'uid'));
    if (a >= 900000 && h >= 900000) return Number(m.gmlweek) > 18 ? 0.45 : 0.16;
    var p = 0.16;
    var ra = rank(away), rh = rank(home);
    if (ra && rh) p += 0.3; else if (ra || rh) p += 0.1;
    if (rivals && rivals.has(a + ':' + h)) p += 0.2;
    try {
      var fix = root.rb_crowd_get_fixture(c, c, m, home, away);
      var type = root.rb_crowd_game_type(fix);
      if (type === 'conference_title' || type === 'cfp') p = Math.max(p, 0.6);
      else if (type !== 'regular') p = Math.max(p, 0.45);
    } catch (_) {}
    return Math.min(0.85, p);
  }
  // Script override first, then the debug choice (0 roll, 1 day, 2 night).
  function override() {
    if (forced !== null) return forced;
    var d = root.RBC27Debug, v = d && d.tuning ? Number(d.tuning.nightForce) : 0;
    return v === 1 ? false : v === 2 ? true : null;
  }
  // "The Game" is a noon kickoff: Ohio State vs Michigan is never rolled as
  // a night game (Keegan, Dec 3). Weather still can happen. Only an explicit
  // choice (exhibition Night, debug force) puts it under the lights.
  var DAY_ONLY = [['ohio state', 'michigan']];
  function dayOnly(c) { return dayOnlyTeams(c.gmlteam[0], c.gmlteam[1]); }
  function dayOnlyTeams(away, home) {
    var a = String(root.ds_map_find_value(away, 'name') || '').toLowerCase();
    var h = String(root.ds_map_find_value(home, 'name') || '').toLowerCase();
    return DAY_ONLY.some(function (p) { return (a === p[0] && h === p[1]) || (a === p[1] && h === p[0]); });
  }
  function decide(c) {
    var f = override();
    if (f !== null) return f;
    var m = master();
    if (!anyOn() || !m || m.gmlgamepractice || !c.gmlteam) return false;
    if (root.global.gmlexhibition) {
      var pick = exhibitionPick();
      if (pick === 2) return true;
      if (pick === 0) return !dayOnly(c) && Math.random() < 0.3; // rolled once per game
      return false; // Day, Afternoon, Evening
    }
    return scheduledNight(c, m, c.gmlteam[0], c.gmlteam[1]);
  }
  // A scheduled (dynasty / career) game's night roll. Only the season, week
  // and the two schools go in, so the prematch screen gets the same answer
  // the match will.
  function scheduledNight(c, m, away, home) {
    if (dayOnlyTeams(away, home)) return false;
    var a = Number(root.ds_map_find_value(away, 'uid'));
    var h = Number(root.ds_map_find_value(home, 'uid'));
    return hash01(Number(m.gmlyear) || 1, Number(m.gmlweek) || 0, a, h) < nightChance(c, m, away, home);
  }
  // Scoped match rule, evaluated before the normal cached rolls. Online never
  // consumes local career state or modifiers.
  function nightRequired(c) {
    return !!(c && !online() && root.RBC27.modifiers('lighting.nightRequired').apply(false, {controller: c}));
  }
  function isNight(c) {
    if (!c) return false;
    if (online()) return slot(c) === 'night';
    if (nightRequired(c)) return true;
    var f = override();
    if (c.rbNight === undefined || (f !== null && c.rbNight !== f) || (f === null && c.rbNightForced)) {
      c.rbNightForced = f !== null;
      try { c.rbNight = decide(c); } catch (_) { c.rbNight = false; }
      if (c.rbNight) console.info('[Night] Night game');
    }
    return c.rbNight;
  }

  // ---- exhibition: TIME OF DAY  [Random | Day | Night]
  // The options room (rm_options_exh) is plain data until the room starts, so
  // a label and a button are appended to it here, one row below QUARTERS,
  // using the same objects and spacing as the native rows. The button's click
  // action is a JS function (script_execute accepts one). The choice is kept
  // on this device, not in the save.
  var EXH_KEY = 'rbc27-exh-kickoff';
  // Stored values: 0 Random, 1 Day, 2 Night, 3 Afternoon, 4 Evening (0-2 kept
  // from the night-only version). Afternoon/Evening only with time of day on.
  var EXH_NAMES = ['Random', 'Day', 'Night', 'Afternoon', 'Evening'];
  function exhibitionOrder() { return todOn() ? [0, 1, 3, 4, 2] : [0, 1, 2]; }
  function exhibitionPick() {
    try {
      var v = Number(root.localStorage.getItem(EXH_KEY));
      return exhibitionOrder().indexOf(v) > 0 ? v : 0;
    } catch (_) { return 0; }
  }
  function addExhibitionRow() {
    var game = root.JSON_game, rooms = game && game.GMRooms, room = null;
    if (!Array.isArray(rooms)) return;
    for (var i = 0; i < rooms.length; i++) if (rooms[i] && rooms[i].pName === 'rm_options_exh') { room = rooms[i]; break; }
    if (!room || !Array.isArray(room.pInstances)) return;
    var label = null, button = null;
    room.pInstances.forEach(function (d) {
      if (d.id === 100811) label = d;     // QUARTERS label
      if (d.id === 100809) button = d;    // QUARTERS button
    });
    if (!label || !button) return;
    var LABEL_ID = 109901, BUTTON_ID = 109902;
    if (room.pInstances.some(function (d) { return d.id === BUTTON_ID; })) return;
    room.pInstances.push(Object.assign({}, label, {id: LABEL_ID, y: label.y + 42, pPreCreateCode: function (inst) {
      inst.gmltext = 'Time of Day';
      inst.gmldraw_box = false;
      inst.gmlhalign = 2;
      if (!anyOn()) inst.visible = false;
    }}));
    room.pInstances.push(Object.assign({}, button, {id: BUTTON_ID, y: button.y + 42, pPreCreateCode: function (inst) {
      inst.gmltext = EXH_NAMES[exhibitionPick()];
      inst.gmlonClickAction = function (self) {
        var order = exhibitionOrder();
        var next = order[(order.indexOf(exhibitionPick()) + 1) % order.length];
        try { root.localStorage.setItem(EXH_KEY, String(next)); } catch (_) {}
        self.gmltext = EXH_NAMES[next];
      };
      if (!anyOn()) { inst.visible = false; inst.gmlactive = false; }
    }}));
    (room.layers || []).forEach(function (layer) {
      if (layer.pName === 'Instances' && Array.isArray(layer.iinstIDs)) {
        layer.iinstIDs.push(LABEL_ID, BUTTON_ID);
        layer.icount = layer.iinstIDs.length;
      }
    });
  }
  try { addExhibitionRow(); } catch (e) { console.warn('[Night] Exhibition option not added', e); }

  // ---- drawing (room coordinates; the room is 2600 wide)
  // y 0-66 stands, 66-132 top sideline, 132-470 field, 470+ bottom sideline.
  var NAVY = 0x2a1206;     // BGR of #06122a
  var WARM = 0x9ad7f0;     // BGR of #f0d79a, a warm floodlight tone
  var FIELD_DARK = 0.2;    // darkness left on the playing surface (was 0.26)
  // Look: the smooth night lighting Keegan picked, with the edges snapped to
  // the art's pixel grid (the field art is drawn at 2x, so one art pixel is
  // 2x2 room px). Gradient steps land on whole art-pixel rows, and the glow
  // under each light bank is built from per-row strips, so its outline is a
  // stair-stepped pixel circle instead of a smooth vector ellipse.
  var PX = 2;                     // room px per art pixel
  var STYLE = 'pixel';            // 'pixel' or 'classic' (smooth edges)
  var LIGHT_BAR = false;          // white fixture bar at each light bank
  // Pixel style is posterized like hand-made pixel art: gradients in a few
  // flat shades (8 room px = 4 art px per step, alpha in 0.08 steps) and
  // glows in 3 flat rings whose outlines step in 2x2 art-pixel blocks.
  var BAND_STEP = 8, ALPHA_STEP = 0.08, GLOW_BLOCK = 4, GLOW_RINGS = 3;
  function snap(v, unit) { unit = unit || PX; return STYLE === 'pixel' ? Math.round(v / unit) * unit : Math.round(v); }
  // K scales the whole look while the light changes during a match; AST is
  // the alpha step of the look being drawn (night 0.08, softer looks 0.04).
  var K = 1, AST = ALPHA_STEP;
  function shade(a) { a *= K; return STYLE === 'pixel' ? Math.round(a / AST) * AST : a; }
  // Rectangles go through rect(), which joins a rectangle onto the previous
  // one when it has the same colour and alpha and continues it edge to edge
  // (same columns and the next row, or same rows and the next column). The
  // posterized bands and the stepped shadow are mostly runs of identical
  // strips, so golden hour goes from ~400 rectangle calls a frame to ~20.
  // A filled rectangle covers x1..x2+1, y1..y2+1, so strips that end one
  // pixel short of the next one tile exactly, and the joined rectangle
  // covers the same pixels once each with the same colour and alpha: the
  // picture is unchanged. Rectangles that overlap are never joined.
  var curA = 1, run = null;
  // Blend the already posterized colours over time. Quantizing the fade
  // itself would make the floodlights switch off in a single step.
  var dim = 0;
  function setA(a, unlit) {
    curA = shade(a);
    if (dim) curA += ((unlit || 0) - curA) * dim;
  }
  function rect(x1, y1, x2, y2, col) {
    var r = run;
    if (r && r.c === col && r.a === curA) {
      if (r.x1 === x1 && r.x2 === x2 && r.y2 + 1 === y1) { r.y2 = y2; return; }
      if (r.y1 === y1 && r.y2 === y2 && r.x2 + 1 === x1) { r.x2 = x2; return; }
    }
    flush();
    run = {x1: x1, y1: y1, x2: x2, y2: y2, c: col, a: curA};
  }
  function flush() {
    var r = run;
    if (!r) return;
    run = null;
    root.draw_set_alpha(r.a);
    root.draw_rectangle_colour(r.x1, r.y1, r.x2, r.y2, r.c, r.c, r.c, r.c, false);
  }
  function band(y1, y2, a1, a2, col, dark1, dark2) {
    // Vertical gradient by stacking thin bands (draw_set_alpha is per call).
    var step = STYLE === 'pixel' ? BAND_STEP : 6;
    var steps = Math.max(1, Math.round(Math.abs(y2 - y1) / step));
    for (var i = 0; i < steps; i++) {
      var t = (i + 0.5) / steps;
      setA(a1 + (a2 - a1) * t, dark1 && dark1 + (dark2 - dark1) * t);
      // Filled rectangles include both edges, so stop one pixel short of the
      // next band or the overlaps show up as stripes.
      var ya = snap(y1 + (y2 - y1) * i / steps), yb = snap(y1 + (y2 - y1) * (i + 1) / steps) - 1;
      if (yb >= ya) rect(0, ya, 2600, yb, col);
    }
  }
  // Same, left to right, for the strips behind each end line.
  function bandX(x1, x2, y1, y2, a1, a2, col) {
    var step = STYLE === 'pixel' ? BAND_STEP : 6;
    var steps = Math.max(1, Math.round(Math.abs(x2 - x1) / step));
    for (var i = 0; i < steps; i++) {
      var t = (i + 0.5) / steps;
      setA(a1 + (a2 - a1) * t);
      var xa = snap(x1 + (x2 - x1) * i / steps), xb = snap(x1 + (x2 - x1) * (i + 1) / steps);
      rect(Math.min(xa, xb), y1, Math.max(xa, xb) - 1, y2, col);
    }
  }
  // One glow layer: an ellipse centred at (cx, cy). Classic draws the vector
  // ellipse; pixel draws one strip per art-pixel row, widths snapped to the
  // grid, so the edge steps like a sprite. Only rows below y=0 are skipped.
  function glow(cx, cy, rx, ry, col) {
    if (STYLE !== 'pixel') { flush(); root.draw_set_alpha(curA); root.draw_ellipse_colour(cx - rx, cy - ry, cx + rx, cy + ry, col, col, false); return; }
    var B = GLOW_BLOCK;
    for (var y = snap(cy - ry, B); y < cy + ry; y += B) {
      if (y + B <= 0) continue;
      var dy = (y + B / 2 - cy) / ry;
      if (Math.abs(dy) >= 1) continue;
      var half = snap(rx * Math.sqrt(1 - dy * dy), B);
      if (half > 0) rect(cx - half, y, cx + half - 1, y + B - 1, col);
    }
  }
  // Interpolate the navy shade in one pass. The warm wash, floodlight
  // banks and end-line strips fade away as the playing surface darkens.
  function drawNight() {
    AST = ALPHA_STEP;
    var alpha = root.draw_get_alpha();
    band(0, 66, 0.93, 0.88, NAVY, 0.96, 0.92);
    band(66, 140, 0.85, 0.52, NAVY, 0.92, 0.78);
    band(140, 175, 0.52, FIELD_DARK, NAVY, 0.78, 0.72);
    band(175, 440, FIELD_DARK, FIELD_DARK, NAVY, 0.72, 0.72);
    band(440, 600, FIELD_DARK + 0.04, 0.85, NAVY, 0.72, 0.96);
    if (dim === 1) return;
    // Behind the end lines (x < 100 and x > 2500): fade to dark like the sidelines.
    bandX(2500, 2600, 175, 439, 0.05, 0.62, NAVY);
    bandX(100, 0, 175, 439, 0.05, 0.62, NAVY);
    // Warm floodlight wash on the playing surface. Everything here uses normal
    // blending: switching blend modes mid-pass also changed how the batched
    // dark bands above were blended in the HTML5 runtime.
    band(150, 455, 0.06, 0.06, WARM);
    // Light banks along the top of the stands, with a glow under each
    // (placeholder until TFM's light texture).
    for (var x = 200; x < 2600; x += 440) {
      // Soft glow: stacked layers, each smaller and a little brighter.
      if (STYLE === 'pixel') {
        // Three flat rings (same total light as the five smooth layers).
        for (var r = 0; r < GLOW_RINGS; r++) {
          setA(0.11);
          glow(x, 4, 120 - r * 36, 46 - r * 13, 0xdff6ff);
        }
      } else for (var g = 0; g < 5; g++) {
        setA(0.07);
        glow(x, 4, 120 - g * 22, 46 - g * 8, 0xdff6ff);
      }
      // No bright fixture in the middle (Keegan): just the light it throws.
      if (LIGHT_BAR) {
        setA(0.95);
        rect(x - 22, 2, x + 21, 7, 0xdff6ff);
      }
    }
    flush();
    root.draw_set_alpha(alpha);
  }

  // ---- other times of day. Same pass, same rules:
  // flat rectangles on the art grid, drawn before the players.
  function bgr(hex) { var n = parseInt(hex, 16); return ((n & 255) << 16) | (n & 0xff00) | (n >> 16); }
  var AMBER = bgr('ff7a1a'), AMBER2 = bgr('ff9a30'), AMBER3 = bgr('ffa83a'), SHADOW = bgr('2a2050');
  var DUSK1 = bgr('24143e'), DUSK2 = bgr('331a52'), PINK = bgr('ff8a5a'), GREY = bgr('7a8696');
  // Stadium shadow: columns 4 art px wide, depth snapped to 4 art px, so the
  // edge steps like a sprite. Deeper under the press box at midfield.
  function stadiumShadow(y0, a) {
    var B = 8;
    setA(a);
    for (var x = 0; x < 2600; x += B) {
      var cx = x + B / 2, d = 66 + 150 - 90 * cx / 2600;
      if (cx > 1050 && cx < 1550) d += 34;
      if (cx > 1110 && cx < 1490) d += 10;
      d = Math.round(d / B) * B;
      rect(x, y0, x + B - 1, y0 + d - 1, SHADOW);
    }
  }
  // Late afternoon: low sun, amber light, the stands' shadow across the near side.
  function drawGolden() {
    band(0, 66, 0.28, 0.24, AMBER);
    band(66, 132, 0.20, 0.20, AMBER2);
    band(132, 470, 0.16, 0.16, AMBER3);
    band(470, 600, 0.16, 0.16, AMBER2);
    if (todOn()) { flush(); rimShadow(GOLD_RIM, 0.34, SHADOW); }
    else stadiumShadow(66, 0.34);
  }
  // Sunset into lights-on: purple stands, field a quarter dark, lights at half.
  function drawDusk() {
    band(0, 66, 0.76, 0.68, DUSK1);
    band(66, 140, 0.60, 0.30, DUSK2);
    band(140, 470, 0.24, 0.24, DUSK2);
    band(132, 470, 0.10, 0.10, PINK);
    // Near sideline fades to dark from the field's edge (y 470). Starting it
    // at 440 stacked it on the field's purple and pink, a darker strip
    // across the bottom of the field.
    band(470, 600, 0.30, 0.66, DUSK1);
    for (var x = 200; x < 2600; x += 440)
      for (var r = 0; r < GLOW_RINGS; r++) { setA(0.10); glow(x, 4, 120 - r * 36, 46 - r * 13, 0xdff6ff); }
  }
  // Grey sky for rain and snow games in daylight.
  function drawOvercast() {
    if (!todOn()) { band(0, 600, 0.18, 0.18, GREY); return; }
    var snow = weatherType(noonCtl) === 2, v = view();
    if (snow) {
      // Cold, bright and flat: blue-grey stands, the grass pulled toward a
      // cold blue, no shadow (the sky is one big softbox).
      band(0, 66, 0.28, 0.20, bgr('3a4a78'));
      band(66, 600, 0.16, 0.16, bgr('7a9ad0'));
    } else {
      // Rain: stands in grey shade, the grass darker and greener like wet
      // turf, a thin grey haze over everything, darker edges.
      band(0, 66, 0.30, 0.22, bgr('2a3658'));
      band(132, 470, 0.16, 0.24, bgr('2e5a26'));
      band(66, 132, 0.18, 0.18, bgr('2e5a26'));
      band(470, 600, 0.18, 0.18, bgr('2e5a26'));
      band(0, 600, 0.08, 0.08, GREY);
    }
    flush();
    if (v) edges(v, snow ? 0.08 : 0.14);
  }

  // Noon: the sun is high, so the light is about colour more than shadow.
  // Every rectangle uses normal blending, which can only pull the art toward
  // a colour: a pale wash bleaches it, so the grass is pulled toward a
  // saturated green instead (richer, not paler) and the stands toward a deep
  // blue (they read as shaded, and the field stands out against them).
  var VIVID = bgr('8ccc1e'), DEEPBLUE = bgr('20307a'), NOON_SHADE = bgr('1c2650'), EDGE = bgr('10183a');
  // How far through the season this game is, 0 (week 1) .. 1 (week 12 and
  // the postseason). Exhibition and online games use early-season light.
  var seasonForced = null;   // RBC27Night.noonSeason(0..1), for scripts
  function seasonT(c) {
    if (seasonForced !== null) return seasonForced;
    var m = master();
    if (!m || root.global.gmlexhibition || online()) return 0;
    var w = Number(m.gmlweek) || 0;
    return Math.max(0, Math.min(1, (w - 1) / 11));
  }
  // Roofline of the far stands: deepest at midfield, shallower toward the
  // end zones, with a flat step for the press box at the 50. Stepped in 4x4
  // art-pixel blocks like the golden-hour shadow.
  function rimDepth(cx, base, amp, box) {
    var u = (cx - 1300) / 1300, d = base + amp * (1 - u * u);
    if (cx > 1060 && cx < 1540) d += box;
    return Math.round(d / 8) * 8;
  }
  function noonRim(t) { return {base: 46 + 26 * t, amp: 18 + 8 * t, box: 10 + 2 * t}; }
  function rimShadow(r, a, col) {
    var B = 8;
    setA(a);
    for (var x = 0; x < 2600; x += B) rect(x, 66, x + B - 1, 66 + rimDepth(x + 4, r.base, r.amp, r.box) - 1, col);
    // Soft edge: one thin row past the hard edge.
    setA(a * 0.45);
    for (var x2 = 0; x2 < 2600; x2 += B) { var e = 66 + rimDepth(x2 + 4, r.base, r.amp, r.box); rect(x2, e, x2 + B - 1, e + 3, col); }
  }
  function noonShadow(t) { rimShadow(noonRim(t), 0.22 + 0.02 * t, NOON_SHADE); }
  // Slightly darker top and bottom of the screen, 4 flat steps.
  function view() {
    try {
      var cam = root.g_pBuiltIn.view_camera[0];
      var v = {x: +root.camera_get_view_x(cam), y: +root.camera_get_view_y(cam), w: +root.camera_get_view_width(cam), h: +root.camera_get_view_height(cam)};
      return Number.isFinite(v.x) && v.w > 0 ? v : null;
    } catch (_) { return null; }
  }
  function edges(v, k) {
    var S = 24, n = 4;
    for (var i = 0; i < n; i++) {
      setA(k * (n - i) / n);
      var o = i * S;
      rect(v.x, v.y + o, v.x + v.w, v.y + o + S - 1, EDGE); flush();
      rect(v.x, v.y + v.h - o - S, v.x + v.w, v.y + v.h - o - 1, EDGE); flush();
    }
    // No left and right strips: they stayed fixed to the screen while the
    // field scrolled under them, so they read as dark shadows down both
    // sides of the field. Top and bottom fall on the stands and behind the
    // scoreboard.
  }
  var noonCtl = null;
  // Lighting extras: on with time of day and the LIGHTING setting, each with
  // its own debug off-switch.
  function weatherType(c) {
    try {
      var w = root.GetWithArray(root.YYASSET_REF(0x76))[0];
      var t = w ? Number(w.gmltype) : 0;
      if (t === 1 || t === 2) return t;
    } catch (_) {}
    return c && c.gmlfield_type === 2 ? 2 : c && c.gmlfield_type === 1 ? 1 : 0;
  }
  // Golden hour with the same roofline as noon, much longer (low sun).
  var GOLD_RIM = {base: 120, amp: 56, box: 20};
  // Players pick up the light: after a player's sprite is drawn, the same
  // frame is drawn again as a flat silhouette (fog colour) at low alpha,
  // which pulls the sprite toward the light's colour without touching the
  // team palette shader.
  var lastLooks = [], lastCtl = null, lastAt = 0;
  var TINT = {golden: [bgr('ff8a30'), 0.20], dusk: [bgr('4a2a7a'), 0.30], overcast: [bgr('5a6a80'), 0.16]};
  function inShadow(inst, rim) {
    var y = Number(inst.y);
    return y < 66 + rimDepth(Number(inst.x), rim.base, rim.amp, rim.box);
  }
  function spriteTint(inst, post) {
    // Only while a match is drawing its lighting (not in menus after one).
    if (!lastLooks.length || Date.now() - lastAt > 250 || !todOn()) return;
    var col = null, a = 0;
    for (var i = 0; i < lastLooks.length; i++) {
      var name = lastLooks[i][0], k = lastLooks[i][1], tint = TINT[name];
      if (post && name === 'night') tint = [NAVY, 0.16];
      if (name === 'noon' && inShadow(inst, noonRim(lastCtl ? seasonT(lastCtl) : 0))) tint = [NOON_SHADE, 0.18];
      if (name === 'golden' && todOn() && inShadow(inst, GOLD_RIM)) tint = [SHADOW, 0.26];
      if (tint && tint[1] * k > a) { col = tint[0]; a = tint[1] * k; }
    }
    if (lastDim) {
      col = NAVY;
      a += ((post ? 0.66 : 0.48) - a) * lastDim;
    }
    if (post) a *= inst.image_alpha;
    if (col === null || a <= 0.01) return;
    var alpha = root.draw_get_alpha();
    root.gpu_set_fog(true, col, 0, 0);
    try {
      root.draw_sprite_ext(inst, inst.sprite_index, inst.image_index, inst.x,
        Number(inst.y) - (Number(inst.gmlz) || 0), inst.image_xscale, inst.image_yscale,
        post ? inst.image_angle : 0, 0xffffff, a);
    } finally {
      root.gpu_set_fog(false, 0, 0, 0);
      root.draw_set_alpha(alpha);
    }
  }
  (function patchSpriteDraw() {
    var objects = root.JSON_game?.GMObjects;
    if (!Array.isArray(objects)) return;
    objects.forEach(function (obj) {
      if (!obj) return;
      // The stand and each upright have separate depths. Keep the original
      // draw at each depth so a player or a kick can pass between them.
      var post = obj.pName === 'obj_goal_stand' || obj.pName === 'obj_goal_post';
      if (!post && obj.pName !== 'obj_player') return;
      var prior = obj.DrawEvent;
      if (typeof prior !== 'function' && !(post && typeof root.draw_self === 'function')) return;
      obj.DrawEvent = function (inst) {
        var r = prior ? prior.apply(this, arguments) : root.draw_self(inst);
        try { spriteTint(inst, post); } catch (_) {}
        return r;
      };
    });
  })();
  function drawNoon() {
    band(0, 66, 0.22, 0.14, DEEPBLUE);
    band(132, 470, 0.09, 0.17, VIVID);
    band(470, 600, 0.13, 0.13, VIVID);
    flush();
    noonShadow(noonCtl ? seasonT(noonCtl) : 0);
    flush();
    var v = view();
    if (v) edges(v, 0.10);
  }
  var LOOKS = {golden: drawGolden, dusk: drawDusk, overcast: drawOvercast, night: drawNight, noon: drawNoon};

  // Kickoff slot for a game: day, afternoon (day -> golden -> dusk), evening
  // (dusk -> night) or night. Night uses the night-game roll above; the other
  // slots are a second hash of the same game, so nothing goes in the save.
  function slotFor(c) {
    if (isNight(c)) return 'night';
    var m = master();
    if (!todOn() || !m || m.gmlgamepractice || !c.gmlteam) return 'day';
    if (root.global.gmlexhibition) {
      var pick = exhibitionPick();
      if (pick === 3) return 'afternoon';
      if (pick === 4) return 'evening';
      if (pick === 1 || dayOnly(c)) return 'day';
      var r = Math.random();
      return r < 0.3 ? 'afternoon' : r < 0.5 ? 'evening' : 'day';
    }
    return scheduledDaySlot(m, c.gmlteam[0], c.gmlteam[1]);
  }
  function scheduledDaySlot(m, away, home) {
    if (dayOnlyTeams(away, home)) return 'day';   // The Game kicks off at noon
    var a = Number(root.ds_map_find_value(away, 'uid'));
    var h = Number(root.ds_map_find_value(home, 'uid'));
    var x = hash01(Number(m.gmlyear) || 1, (Number(m.gmlweek) || 0) + 17, h, a);
    return x < 0.28 ? 'afternoon' : x < 0.42 ? 'evening' : 'day';
  }
  // Kickoff slot of this week's scheduled game, before the match exists (the
  // prematch screen). Same rolls as slot() will make at kickoff, so what the
  // screen shows is what the game plays. null where the slot is not fixed in
  // advance: exhibitions (rolled at kickoff), online, practice, LIGHTING off.
  function upcomingSlot(inst, away, home) {
    var m = master();
    if (!anyOn() || !m || m.gmlgamepractice || !away || !home) return null;
    if (root.global.gmlexhibition || root.global.rbCollegeExhibition || online()) return null;
    return scheduledSlot(inst, m, away, home);
  }
  function scheduledSlot(inst, m, away, home) {
    var f = override();
    if (f === true) return 'night';
    if (f === null && scheduledNight(inst, m, away, home)) return 'night';
    if (!todOn()) return 'day';
    return scheduledDaySlot(m, away, home);
  }
  // Online (Head 2 Head): the host rolls the slot the same way a Random
  // exhibition does, and sends it to the guest in each state packet
  // (html5game/mod/online/head2head-gameplay.js). The guest never rolls its own, so both
  // devices show the same kickoff time and the light changes with the
  // host's clock, which the guest mirrors. Purely visual: nothing here
  // touches play, so it cannot put the two devices out of step.
  function online() { return root.RBC27.online(); }
  function onlineGuest() { return root.RBC27.onlineGuest(); }
  var SLOTS = ['day', 'afternoon', 'evening', 'night'];
  function onlineRoll(c) {
    if (!anyOn() || !c.gmlteam || dayOnly(c)) return 'day';
    var f = override();
    if (f === true) return 'night';
    if (f === null && Math.random() < 0.3) return 'night';
    if (!todOn()) return 'day';
    var r = Math.random();
    return r < 0.3 ? 'afternoon' : r < 0.5 ? 'evening' : 'day';
  }
  function slot(c) {
    if (onlineGuest()) return SLOTS.indexOf(c.rbOnlineSlot) >= 0 && anyOn() ? c.rbOnlineSlot : 'day';
    if (online()) {
      // Rolled once per match on the host's controller.
      if (c.rbOnlineSlot === undefined) {
        try { c.rbOnlineSlot = onlineRoll(c); } catch (_) { c.rbOnlineSlot = 'day'; }
        console.info('[Night] Online kickoff slot: ' + c.rbOnlineSlot);
      }
      return c.rbOnlineSlot;
    }
    if (nightRequired(c)) return 'night';
    var key = String(override()) + todOn();
    if (c.rbSlot === undefined || c.rbSlotKey !== key) {
      c.rbSlotKey = key;
      try { c.rbSlot = slotFor(c); } catch (_) { c.rbSlot = 'day'; }
      if (c.rbSlot !== 'day') console.info('[Night] Kickoff slot: ' + c.rbSlot);
    }
    return c.rbSlot;
  }
  // Game progress 0..4 (quarters), from the quarter and its clock. Quarter
  // length is the most time seen in the quarter, so any match length works.
  function progress(c) {
    var q = Number(c.gmlquarter) || 1;
    if (q > 4 || c.gmlcollege_overtime) return 4;
    var left = (Number(c.gmlminutes) || 0) * 60 + (Number(c.gmlseconds) || 0);
    if (c.rbTodQ !== q) { c.rbTodQ = q; c.rbTodLen = 0; }
    c.rbTodLen = Math.max(c.rbTodLen || 0, left);
    var f = c.rbTodLen > 0 ? 1 - left / c.rbTodLen : 0;
    return q - 1 + Math.max(0, Math.min(1, f));
  }
  // Light changes in 4 steps across a quarter, like a palette swap.
  function steps(f) { return Math.round(Math.max(0, Math.min(1, f)) * 4) / 4; }
  function wet(c) {
    if (c && (c.gmlfield_type === 1 || c.gmlfield_type === 2)) return true;
    try {
      var w = root.GetWithArray(root.YYASSET_REF(0x76))[0];
      var t = w ? Number(w.gmltype) : 0;
      return t === 1 || t === 2;
    } catch (_) { return false; }
  }
  // Debug choice todForce: 0 by slot, 1 day, 2 golden, 3 dusk, 4 night, 5 overcast.
  function forcedLook() {
    var d = root.RBC27Debug, v = d && d.tuning ? Number(d.tuning.todForce) : 0;
    return ['', 'day', 'golden', 'dusk', 'night', 'overcast'][v] || '';
  }
  // Which looks to draw now, each with a strength 0..1.
  function looksNow(c) {
    // The kickoff clock still runs indoors. Skip every overlay, including
    // forced looks, player tints and the noon grade, even on playoff art.
    if (c.rbIndoor || c.gmlfield_type === 3 || c.gmlfield_type === 4) return [];
    // The scheduled kickoff is night even with LIGHTING disabled, but honor
    // that setting by omitting the visual lighting pass. No debug look or
    // weather transition turns a required night game into a day game.
    if (nightRequired(c)) return anyOn() ? [['night', 1]] : [];
    var s = slot(c);
    if (!todOn()) return s === 'night' ? [['night', 1]] : [];
    var f = forcedLook();
    if (f) return f === 'day' ? (noonOn() ? [['noon', 1]] : []) : [[f, 1]];
    if (s === 'night') return [['night', 1]];
    var p = progress(c), out = [];
    var day = noonOn() ? 'noon' : '';
    if (s === 'day') out = day ? [[day, 1]] : [];
    else if (s === 'afternoon') {
      if (p < 1) out = day ? [[day, 1]] : [];
      else if (p < 2) { var h = steps(p - 1); out = [['golden', h]]; if (day) out.unshift([day, 1 - h]); }
      else if (p < 3) out = [['golden', 1]];
      else { var g = steps(p - 3); out = [['golden', 1 - g], ['dusk', g]]; }
    } else if (s === 'evening') {
      if (p < 1) out = [['dusk', 1]];
      else if (p < 2) { var n = steps(p - 1); out = [['dusk', 1 - n], ['night', n]]; }
      else out = [['night', 1]];
    }
    // No golden sun in the rain: grey sky instead (dusk and night stay).
    if (wet(c)) {
      var grey = 1;
      out = out.filter(function (l) { if (l[0] === 'golden') { grey = Math.max(grey, l[1]); return false; } return l[0] !== 'noon'; });
      out.push(['overcast', grey]);
    }
    return out.filter(function (l) { return l[1] > 0; });
  }
  var fadeCtl = null, lastDim = 0, fromDim = 0, targetDim = 0, fadeStart = 0;
  function blackout(c, list) {
    // Replay is a separate shot. Never carry a dark frame across the cut,
    // even if the engine jumps directly to playback.
    var night = Number(c.gmlstate) !== 3 && todOn() &&
      list.some(function (l) { return l[0] === 'night' && l[1] >= 0.5; });
    if (fadeCtl !== c || !night) {
      fadeCtl = c;
      lastDim = targetDim = fromDim = 0;
    }
    if (!night) return 0;
    var goal = root.RBC27TouchdownCelebration?.active(c) ? 1 : 0;
    if (lastDim === goal && targetDim === goal) return goal;
    var now = root.g_pBuiltIn?.get_current_time?.() ?? Date.now();
    if (targetDim !== goal) {
      targetDim = goal; fromDim = lastDim; fadeStart = now;
    }
    var t = Math.max(0, Math.min(1, (now - fadeStart) / (goal ? 180 : 220)));
    return fromDim + (goal - fromDim) * t * t * (3 - 2 * t);
  }
  function drawLooks(c) {
    var list = looksNow(c);
    lastDim = blackout(c, list);
    lastLooks = list; lastCtl = c; lastAt = Date.now();
    if (!list.length) return;
    var alpha = root.draw_get_alpha();
    for (var i = 0; i < list.length; i++) {
      dim = list[i][0] === 'night' ? lastDim : 0;
      K = list[i][1] * (dim ? 1 : 1 - lastDim);
      if (!K) continue;
      AST = list[i][0] === 'night' ? ALPHA_STEP : list[i][0] === 'noon' ? 0.02 : 0.04;
      noonCtl = c;
      try { LOOKS[list[i][0]](); } catch (_) {}
      try { flush(); } catch (_) { run = null; }
    }
    dim = 0; K = 1; AST = ALPHA_STEP;
    root.draw_set_alpha(alpha);
  }

  var original = root.gml_Script_s_obj_controller_draw_begin;
  if (typeof original === 'function') {
    root.gml_Script_s_obj_controller_draw_begin = function (inst) {
      var result = original.apply(this, arguments);
      try {
        drawLooks(inst);
      } catch (_) {}
      return result;
    };
    root.RBC27?.layer?.('s_obj_controller_draw_begin', 'gameday/night-games', original);
  }

  root.RBC27Night = {
    force: function (v) { forced = v === null || v === undefined ? null : !!v; },
    style: function (v) { if (v === 'pixel' || v === 'classic') STYLE = v; return STYLE; },
    lightBar: function (v) { if (typeof v === 'boolean') LIGHT_BAR = v; return LIGHT_BAR; },
    fieldDark: function (v) { if (v >= 0 && v <= 0.6) FIELD_DARK = v; return FIELD_DARK; },
    isNight: function () { return isNight(controller()); },
    slot: function () { var c = controller(); return c ? slot(c) : null; },
    // Before kickoff: this week's game between two team maps (prematch).
    franchiseSlot: function (season, week, away, home) {
      if (!anyOn() || online() || !away || !home) return null;
      return scheduledSlot(null, {gmlyear: season, gmlweek: week}, away, home);
    },
    upcoming: function (inst, away, home) { try { return upcomingSlot(inst, away, home); } catch (_) { return null; } },
    // Head 2 Head: the host sends its slot, the guest takes it.
    hostSlot: function (c) { return c ? slot(c) : null; },
    guestSlot: function (c, s) { if (c && SLOTS.indexOf(s) >= 0) c.rbOnlineSlot = s; },
    noonSeason: function (t) { seasonForced = t === null || t === undefined ? null : Math.max(0, Math.min(1, Number(t) || 0)); return seasonForced; },
    looks: function () {
      var c = controller(), list = c ? looksNow(c) : [];
      if (c && c === lastCtl && lastDim && Number(c.gmlstate) !== 3) {
        if (lastDim === 1) return [['blackout', 1]];
        list.push(['blackout', lastDim]);
      }
      return list;
    }
  };
})(typeof window !== 'undefined' ? window : this);
