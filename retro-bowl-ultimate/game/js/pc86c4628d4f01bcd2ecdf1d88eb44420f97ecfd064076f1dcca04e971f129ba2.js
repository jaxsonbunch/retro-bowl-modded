/* RBC27: the match scoreboard box (obj_scoreboard) fits what the mod feeds it.
 *
 * obj_scoreboard is the framed box with both schools, the four quarter
 * scores, the total and each school's offense/defense stars. It shows on the
 * post-match RESULT screen, the dynasty hub's last-game box and the
 * exhibition result. Its native Draw GUI assumes what the original game
 * always gave it, and the mod breaks both assumptions:
 *
 *  1. Stars. The defense stars are placed after the offense stars with a
 *     switch on the offense rating that only knows the whole numbers 1..10
 *     (one per half star). Dynasty team strength (roster-overhaul.js) is the
 *     roster average, e.g. 7.6, so the switch matches nothing and the red
 *     stars are drawn on top of the blue ones. The star sprite itself floors
 *     the frame (7.6 shows 3.5 stars), so the box now gets the same whole
 *     number the sprite would show, kept within 1..10. Team strength itself
 *     is untouched: only what this box draws changes.
 *
 *  2. Names. The box has room for a three-letter abbreviation in the large
 *     font. College abbreviations are often four letters (PRES, RICE, MSST),
 *     which ran into the first quarter cell. A name wider than its cell is
 *     drawn smaller, just enough to fit, at the same spot.
 *
 * The native event still draws everything else; this wrapper only hands it
 * whole-number ratings and draws any too-wide name itself.
 */
(function (root) {
  'use strict';
  if (!root || root.RBC27Scoreboard) return;

  // Game px from the box's x to where the name may end: the first quarter
  // cell's line sits at x+66 and the name starts at x+8.
  var NAME_X = 8, NAME_MAX = 54;
  var NAME_Y = [14, 57];

  function starValue(v) {
    var n = Math.floor(Number(v));
    if (!isFinite(n)) return 1;
    return Math.max(1, Math.min(10, n));
  }

  function nameWidth(text) {
    return Number(root.gml_Script_string_hd_width(null, null, text)) || 0;
  }

  function wrap(original) {
    return function (inst, other) {
      if (!inst) return original.apply(this, arguments);
      var r1 = inst.gmlratings1, r2 = inst.gmlratings2, names = inst.gmlteamnames;
      var keep = { r1: r1, r2: r2, names: names };
      var squeeze = [];
      try {
        if (Array.isArray(r1)) inst.gmlratings1 = [starValue(r1[0]), starValue(r1[1])];
        if (Array.isArray(r2)) inst.gmlratings2 = [starValue(r2[0]), starValue(r2[1])];
        if (Array.isArray(names)) {
          root.draw_set_font(root.global.gmlfnt_flex);
          var shown = names.slice();
          for (var i = 0; i < 2; i++) {
            var text = names[i] == null ? '' : String(names[i]);
            var w = nameWidth(text);
            if (w > NAME_MAX) { squeeze.push({ i: i, text: text, scale: NAME_MAX / w }); shown[i] = ''; }
          }
          if (squeeze.length) inst.gmlteamnames = shown;
        }
      } catch (_) { squeeze = []; }
      try {
        return original.apply(this, arguments);
      } finally {
        inst.gmlratings1 = keep.r1;
        inst.gmlratings2 = keep.r2;
        inst.gmlteamnames = keep.names;
        if (squeeze.length) {
          try {
            root.draw_set_font(root.global.gmlfnt_flex);
            root.draw_set_halign(0);
            for (var k = 0; k < squeeze.length; k++) {
              var s = squeeze[k], col = s.i === 0 ? inst.gmlcol1 : inst.gmlcol2;
              root.gml_Script_draw_hd_text_transformed_color(inst, other,
                Number(inst.x) + NAME_X, Number(inst.y) + NAME_Y[s.i], s.text,
                s.scale, s.scale, 0, col, col, col, col, 1);
            }
          } catch (_) {}
        }
      }
    };
  }

  // Object events are read from the runtime's object table, so swap the
  // handler there as well as on window.
  var name = 'gml_Object_obj_scoreboard_Draw_64';
  var original = root[name];
  if (typeof original !== 'function') return;
  var wrapped = wrap(original);
  root[name] = wrapped;
  var objects = root.JSON_game && root.JSON_game.GMObjects;
  if (Array.isArray(objects))
    objects.forEach(function (o) {
      if (!o) return;
      for (var key in o)
        if (Object.prototype.hasOwnProperty.call(o, key) && o[key] === original) o[key] = wrapped;
    });

  root.RBC27Scoreboard = { starValue: starValue, NAME_MAX: NAME_MAX };
})(typeof window !== 'undefined' ? window : globalThis);
