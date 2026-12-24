/* RBC27 kickoff time on the prematch screen (shipped Dec 10, no toggle).
 *
 * A small box above the UNIFORMS buttons says when this week's game kicks
 * off (a sun at noon, an orange sun at 3:30, a setting sun at 7:00, a moon
 * at 8:00), so a night or dusk game is not a surprise once the match loads.
 *
 * The time is not stored anywhere: night-games.js decides every scheduled
 * game's kickoff slot from the season, week and the two schools, and
 * RBC27Night.upcoming() makes that same roll before the match exists. This
 * file only shows it, so the box and the match can never disagree.
 *
 * The slot is the local kickoff time at the home stadium (the lighting is
 * drawn for that hour), so the box shows it in the home school's time zone:
 * 7:00 PM PT at Oregon, 7:00 PM AKT for an Alaska high school. The zone
 * comes from the school's state (Teams_CO.txt, high-school rows, the HS
 * league's state) with the few schools in a split state listed by name, and
 * from the club for NFL games. A school with no state shows ET.
 *
 * Shown for scheduled games (dynasty, career) with the LIGHTING setting on.
 * Exhibitions roll their kickoff when the match starts and online matches
 * take the host's roll, so neither gets the box.
 *
 * Layout: the box sits under the WEEK title where the UNIFORMS frame title
 * was; the uniforms frame loses its title and moves down 4 px to make room.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.__rbc27KickoffTime) return;
  root.__rbc27KickoffTime = true;
  var RBC27 = root.RBC27;

  // Slot -> local kickoff time at the home stadium.
  var CLOCK = {day: '12:00 PM', afternoon: '3:30 PM', evening: '7:00 PM', night: '8:00 PM'};
  var TIMES = {};
  Object.keys(CLOCK).forEach(function (k) { TIMES[k] = CLOCK[k] + ' ET'; });

  // ---- time zones: home school's state, then split-state exceptions
  var ZONE_OF = {};
  [['ET', 'ME NH VT MA RI CT NY NJ PA DE MD DC VA WV NC SC GA FL OH MI IN KY'],
    ['CT', 'AL MS TN LA AR MO IA MN WI IL TX OK KS NE SD ND'],
    ['MT', 'MT WY CO UT NM AZ ID'],
    ['PT', 'WA OR CA NV'],
    ['AKT', 'AK'],
    ['HT', 'HI']].forEach(function (z) { z[1].split(' ').forEach(function (st) { ZONE_OF[st] = z[0]; }); });
  // Schools on the other side of their state's time-zone line.
  var SCHOOL_ZONE = {
    'western kentucky': 'CT', 'murray state': 'CT',
    'tennessee': 'ET', 'chattanooga': 'ET', 'east tennessee state': 'ET', 'carson-newman': 'ET', 'tusculum': 'ET',
    'west florida': 'CT', 'valparaiso': 'CT', 'utep': 'MT',
    'chadron state': 'MT', 'black hills state': 'MT', 'south dakota mines': 'MT', 'idaho': 'PT'
  };
  // NFL clubs, in franchise-match.js order (uid 900000 + index).
  var NFL_ZONE = ['ET', 'ET', 'ET', 'ET', 'MT', 'CT', 'PT', 'PT', 'ET', 'ET', 'ET', 'ET', 'CT', 'ET', 'ET', 'CT',
    'CT', 'ET', 'ET', 'ET', 'MT', 'PT', 'PT', 'PT', 'CT', 'ET', 'CT', 'CT', 'ET', 'ET', 'CT', 'ET'];
  function field(t, k) { try { return root.ds_map_find_value(t, k); } catch (_) { return undefined; } }
  // The home team's zone: 'ET', 'CT', 'MT', 'PT', 'AKT' or 'HT'.
  function zoneFor(home, m) {
    var uid = Number(field(home, 'uid'));
    if (uid >= 900000 && NFL_ZONE[uid - 900000]) return NFL_ZONE[uid - 900000];
    var high = Number(field(home, 'rb_high_school')) === 1 || !!(m && m.rbHS);
    var name = String(field(home, 'name') || '').toLowerCase().trim();
    if (!high && SCHOOL_ZONE[name]) return SCHOOL_ZONE[name];
    var st = String(field(home, 'state') || '').toUpperCase().trim();
    if (!ZONE_OF[st] && m && m.rbHS && m.rbHS.state) st = String(m.rbHS.state).toUpperCase();
    return ZONE_OF[st] || 'ET';
  }
  function timeText(slot, home, m) { return CLOCK[slot] ? CLOCK[slot] + ' ' + zoneFor(home, m) : ''; }
  // 9 x 9 pixel icons, one string per row ('#' main colour, '+' second).
  // Drawn as rectangles in game pixels, like the rest of the native UI.
  var ICONS = {
    day: ['    #    ', ' #     # ', '   ###   ', '  #####  ', '# ##### #', '  #####  ', '   ###   ', ' #     # ', '    #    '],
    afternoon: ['         ', '  #   #  ', '   ###   ', '  #####  ', ' ####### ', '  #####  ', '   ###   ', '  #   #  ', '         '],
    evening: ['         ', '         ', '  #   #  ', '    #    ', '   ###   ', ' # ### # ', '  #####  ', '+++++++++', '         '],
    night: ['   ###   ', '  ##     ', ' ##      ', ' ##      ', ' ##      ', ' ##      ', '  ##   + ', '   #### +', '         ']
  };
  // GameMaker colours are BGR.
  var COLOURS = {day: [0x40e0ff, 0], afternoon: [0x2898ff, 0], evening: [0x2060ff, 0xffffff], night: [0xb8f4ff, 0xffffff]};
  function drawIcon(slot, x, y) {
    var rows = ICONS[slot], col = COLOURS[slot];
    if (!rows) return;
    for (var r = 0; r < rows.length; r++) {
      for (var c = 0; c < rows[r].length; c++) {
        var ch = rows[r].charAt(c);
        if (ch === ' ') continue;
        root.draw_set_colour(ch === '#' ? col[0] : col[1]);
        root.draw_rectangle(x + c, y + r, x + c + 0.9, y + r + 0.9, false);
      }
    }
    root.draw_set_colour(0xffffff);
  }

  var BOX_ID = 109930, FRAME_ID = 100396, AWAY_ID = 100398, HOME_ID = 100399;
  var SHIFT = 4;
  var BOX = {x: 188, y: 26, w: 104, h: 15};

  function lightingOn() {
    var s = root.RBC27Settings;
    return !!(s && s.on('lighting'));
  }
  // Decided when the room starts: scheduled game with LIGHTING on.
  function wanted() {
    var g = root.global || {};
    if (!lightingOn() || g.gmlexhibition || g.rbCollegeExhibition || RBC27.online()) return false;
    try { return !!root.gml_Script_s_is_co_mode(null, null); } catch (_) { return false; }
  }

  // ---- room layout (rm_pre_match is plain data until the room starts)
  function install() {
    var rooms = root.JSON_game && root.JSON_game.GMRooms, room = null;
    if (!Array.isArray(rooms)) return;
    for (var i = 0; i < rooms.length; i++) if (rooms[i] && rooms[i].pName === 'rm_pre_match') { room = rooms[i]; break; }
    if (!room || !Array.isArray(room.pInstances)) return;
    if (room.pInstances.some(function (d) { return d.id === BOX_ID; })) return;
    var frame = null;
    room.pInstances.forEach(function (d) {
      if (d.id === FRAME_ID) frame = d;
      if (d.id === FRAME_ID || d.id === AWAY_ID || d.id === HOME_ID) wrapPreCreate(d, d.id === FRAME_ID);
    });
    if (!frame) return;
    // Same object as the UNIFORMS frame (obj_vbox draws its own border and
    // centred text). Width/height become scale of the frame sprite.
    var spr = root.JSON_game.Sprites && root.JSON_game.Sprites[155];
    var sw = (spr && spr.width) || 160, sh = (spr && spr.height) || 128;
    room.pInstances.push(Object.assign({}, frame, {
      id: BOX_ID, x: BOX.x, y: BOX.y, scaleX: BOX.w / sw, scaleY: BOX.h / sh,
      pPreCreateCode: function (inst) {
        inst.gmltitle = '';
        inst.gmltext = '';
        inst.rbKickoffBox = true;
        if (!wanted()) inst.visible = false;
      }
    }));
  }
  function wrapPreCreate(d, isFrame) {
    var native = d.pPreCreateCode;
    d.pPreCreateCode = function (inst) {
      var r = typeof native === 'function' ? native.apply(this, arguments) : undefined;
      if (wanted()) {
        inst.y = d.y + SHIFT;
        if (isFrame) inst.gmltitle = '';
      }
      return r;
    };
  }

  // ---- text and icon, drawn with the prematch screen
  function box() {
    try {
      var list = root.GetWithArray(BOX_ID);
      var b = Array.isArray(list) ? list[0] : list;
      return b && b.rbKickoffBox ? b : null;
    } catch (_) { return null; }
  }
  var cache = {stamp: '', slot: null, text: ''};
  function slotFor(inst) {
    var m = RBC27.master(), a = inst.gmlteam0, h = inst.gmlteam1;
    if (!m || !a || !h) return null;
    var stamp = [m.gmlyear, m.gmlweek, root.ds_map_find_value(a, 'uid'), root.ds_map_find_value(h, 'uid')].join('|');
    if (cache.stamp !== stamp || cache.slot === null) {
      cache.stamp = stamp;
      cache.slot = root.RBC27Night && root.RBC27Night.upcoming ? root.RBC27Night.upcoming(inst, a, h) : null;
      cache.text = cache.slot ? timeText(cache.slot, h, m) : '';
    }
    return cache.slot;
  }
  function drawBox(inst) {
    var b = box();
    if (!b || !b.visible) return;
    var s = slotFor(inst);
    if (!s || !CLOCK[s] || !cache.text) return;
    // The box draws only its border; icon and time are drawn here as one
    // centred group (icon, 4 px gap, time) in the box's font.
    var text = cache.text, tw = 0;
    root.draw_set_font(root.global.gmlfnt_small_flex);
    tw = Number(root.gml_Script_string_hd_width(inst, inst, text)) || 0;
    var cx = b.x + BOX.w / 2, cy = b.y + BOX.h / 2;
    var left = Math.round(cx - (9 + 4 + tw) / 2);
    root.draw_set_halign(0);
    root.draw_set_valign(1);
    root.gml_Script_draw_hd_text(inst, inst, left + 13, cy, text);
    drawIcon(s, left, Math.round(cy) - 5);
  }

  var objects = root.JSON_game && root.JSON_game.GMObjects;
  var prematch = Array.isArray(objects) && objects.find(function (o) { return o && o.pName === 'obj_prematch'; });
  if (prematch && typeof prematch.DrawGUI === 'function') {
    var nativeDraw = prematch.DrawGUI, warned = false;
    prematch.DrawGUI = function (inst) {
      var r = nativeDraw.apply(this, arguments);
      try { drawBox(inst); } catch (e) { if (!warned) { warned = true; console.warn('[RBC27 kickoff] box not drawn', e); } }
      return r;
    };
  }
  install();

  root.RBC27KickoffTime = {times: TIMES, zone: zoneFor, text: timeText, franchise: function (s, widget) {
    if (!widget || RBC27.online()) return '';
    var primetime = root.RBC27FranchiseMatch?.primetime?.(s);
    if (primetime) return primetime.time;
    if (!lightingOn()) return '';
    var slot = root.RBC27Night && root.RBC27Night.franchiseSlot(s.year, s.week, widget.gmlteam0, widget.gmlteam1);
    return timeText(slot, widget.gmlteam1);
  }, refresh: function () { cache.stamp = ''; }, slot: function () {
    try { var p = root.GetWithArray(100392); p = Array.isArray(p) ? p[0] : p; return p ? slotFor(p) : null; } catch (_) { return null; }
  }};
})(typeof window !== 'undefined' ? window : this);
