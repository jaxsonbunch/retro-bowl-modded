/*
 * RBC27 League logos: team logos, Top 25 ranks and records on the League
 * screen, so a week's slate reads like a TV ticker instead of a list of
 * abbreviations.
 *
 *  - SCHEDULE (regular season): each match row becomes
 *      [logo] #4 LSU  24 17  UGA #12 [logo]
 *    and an unplayed game shows the two records in the middle (5-0 AT 4-1).
 *  - SCHEDULE (postseason): logos and ranks beside the two school names.
 *  - RANKING: a logo in the gap between the 1(1) rank and the school name.
 *
 * Ranks are each school's own division poll (FBS, FCS, D2), read from the
 * native ranking arrays the same way the dynasty schedule timeline does
 * (never s_subdivision_get_team_ranking, which recalculates while drawing).
 * Logos come from the shared team-card sprite cache (RBC27TeamCards); a
 * logo that is still loading is simply left out for that frame.
 *
 * Owns: nothing.
 * Uses: RBC27.modifiers('league.scheduleRows') (d2-postseason-ui.js, owner
 * of s_co_schedule_draw_gui) and RBC27.modifiers('league.tableDrawn')
 * (career-hub.js, owner of s_co_division_draw_gui).
 * Online: off (dynasty screen).
 * Debug toggle: leagueLogos (shipped off while being tested).
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27LeagueLogos) return;
  var RBC27 = root.RBC27;

  RBC27.knobs('Dynasty: new screens (test)', [
    {key: 'leagueLogos', label: 'League screen: logos, Top 25 ranks + records', toggle: true, on: true, fixed: true}
  ]);
  RBC27.feature({id: 'leagueLogos', area: 'dynasty', name: 'League logos + ranks', default: true, online: 'off'});

  // GameMaker colours are BGR.
  var GREY = 0xa29a96;
  function gold() { var g = root.global || {}; return g.gmlc_highlight != null ? g.gmlc_highlight : 0x82e6e6; }
  function num(v, d) { v = Number(v); return isFinite(v) ? v : d; }
  function field(map, key) { try { return root.ds_map_find_value(map, key); } catch (_) { return undefined; } }
  function hd() { var g = root.global || {}; return root.yyGetBool ? root.yyGetBool(g.gmlhd_fonts) : !!g.gmlhd_fonts; }

  function wanted() {
    if (!RBC27.on('leagueLogos')) return false;
    try { return !!root.gml_Script_s_is_co_mode(null, null); } catch (_) { return false; }
  }

  // ---- Top 25 of every division, cached until the polls change ----------
  var rankCache = {stamp: '', map: new Map()};
  function uidOf(item) {
    try { var t = root.yyInst(null, null, item); return Number(t && t.gmluid); } catch (_) { return NaN; }
  }
  function ranks() {
    var m = RBC27.master();
    if (!m || !Array.isArray(m.gmlsubdiv_data)) return rankCache.map;
    try { if (root.gml_Script_s_is_preseason_for_ranking(m, m)) return new Map(); } catch (_) {}
    var lists = [], stamp = [m.gmlyear, m.gmlweek];
    for (var tier = 1; tier <= 3; tier++) {
      var sub = null;
      try { sub = root.yyInst(m, m, m.gmlsubdiv_data[tier]); } catch (_) {}
      var list = sub && Array.isArray(sub.gmlrankings) ? sub.gmlrankings : [];
      lists.push(list);
      stamp.push(list.length, list.length ? uidOf(list[0]) : -1,
        list.length > 24 ? uidOf(list[24]) : -1, sub ? sub.gmlrankings_week : '');
    }
    stamp = stamp.join(':');
    if (stamp === rankCache.stamp) return rankCache.map;
    var map = new Map();
    lists.forEach(function (list) {
      for (var i = 0; i < Math.min(25, list.length); i++) {
        var uid = uidOf(list[i]);
        if (Number.isInteger(uid) && uid >= 0 && !map.has(uid)) map.set(uid, i + 1);
      }
    });
    rankCache = {stamp: stamp, map: map};
    return map;
  }

  // ---- drawing helpers (game pixels, 480 x 270 GUI) ----------------------
  function text(inst, x, y, s) { root.gml_Script_draw_hd_text(inst, inst, x, y, String(s)); }
  function width(inst, s) { return num(root.gml_Script_string_hd_width(inst, inst, String(s)), 0); }
  // A 3/4-size line of the same font for ranks and records.
  var SMALL = 0.75;
  function small(x, y, s) {
    var k = (hd() ? 0.25 : 1) * SMALL;
    root.draw_text_transformed(x, y + 1, String(s), k, k, 0);
  }
  function smallWidth(inst, s) { return width(inst, s) * SMALL; }
  // Draws a logo fitted inside w x h, centred on (cx, cy). False if not ready.
  function logo(inst, uid, cx, cy, w, h, alpha) {
    var cards = root.RBC27TeamCards, img = null;
    try { img = cards && cards.logoForUid ? cards.logoForUid(uid) : null; } catch (_) {}
    if (!img || !(img.width > 0) || !(img.height > 0)) return false;
    var k = Math.min(w / img.width, h / img.height);
    root.draw_sprite_ext(inst, img.sprite, 0, cx - img.width * k / 2, cy - img.height * k / 2, k, k, 0, 0xffffff, alpha);
    return true;
  }
  function record(team) {
    return num(field(team, 'wins'), 0) + '-' + num(field(team, 'losses'), 0);
  }
  function state() {
    return {
      c: root.draw_get_colour ? root.draw_get_colour() : 0xffffff,
      a: root.draw_get_alpha ? root.draw_get_alpha() : 1,
      h: root.draw_get_halign ? root.draw_get_halign() : 0
    };
  }
  function restore(s) { root.draw_set_colour(s.c); root.draw_set_alpha(s.a); root.draw_set_halign(s.h); }

  // ---- SCHEDULE: regular-season rows ---------------------------------------
  // Native layout: 7 lines x 2 columns, 16 px apart, starting 20 px under
  // the frame top; each column is half the panel.
  function drawWeekRows(inst) {
    var list = inst.gml_schedule || [], per = num(inst.gml_max_page_items, 14);
    var page = num(inst.gml_page, 0), lines = num(inst.gml_lines, 7), lh = num(inst.gml_line_height, 16);
    var colW = num(inst.sprite_width, 420) / num(inst.gml_columns, 2);
    var top = num(inst.y, 40) + 20, poll = ranks(), hi = gold(), s = state();
    root.draw_set_font(root.global.gmlfnt_small_flex);
    for (var i = page * per, j = 0; i < Math.min(list.length, (page + 1) * per); i++, j++) {
      var f = root.yyInst(inst, inst, list[i]);
      if (!f) continue;
      var col = Math.floor(j / lines), y = top + (j % lines) * lh, mid = y + 4;
      var left = num(inst.x, 30) + col * colW, right = left + colW, cx = left + colW / 2;
      var alpha = num(f.gmlalpha, 1), colour = f.gmlcolour;
      var aId = Number(f.gmlteam_a_id), hId = Number(f.gmlteam_h_id);
      var aTla = String(field(f.gmlteam_a, 'tla') || ''), hTla = String(field(f.gmlteam_h, 'tla') || '');
      var aRank = poll.get(aId) || 0, hRank = poll.get(hId) || 0;
      root.draw_set_alpha(alpha);
      // Away: logo at the column's left edge, then #rank, then the school.
      logo(inst, aId, left + 16, mid, 17, 13, alpha);
      var x = left + 27;
      root.draw_set_halign(0);
      if (aRank) { root.draw_set_colour(hi); small(x, y, '#' + aRank); x += smallWidth(inst, '#' + aRank) + 2; }
      root.draw_set_colour(colour);
      text(inst, x, y, aTla);
      var aEnd = x + width(inst, aTla);
      // Home: mirrored at the right edge.
      logo(inst, hId, right - 16, mid, 17, 13, alpha);
      x = right - 27;
      root.draw_set_halign(2);
      if (hRank) { root.draw_set_colour(hi); small(x, y, '#' + hRank); x -= smallWidth(inst, '#' + hRank) + 2; }
      root.draw_set_colour(colour);
      text(inst, x, y, hTla);
      var hStart = x - width(inst, hTla);
      // Middle: the score, or both records around AT before kickoff,
      // centred in whatever room the two names leave.
      if (f.gmlplayed) { root.draw_set_halign(1); text(inst, cx, y, f.gmlvs); continue; }
      var ra = record(f.gmlteam_a), rb = record(f.gmlteam_h);
      var wa = smallWidth(inst, ra), wb = smallWidth(inst, rb), wat = smallWidth(inst, 'AT');
      var lo = aEnd + 4, hiX = hStart - 4, gap = 5;
      var showAt = wa + wb + wat + 2 * gap <= hiX - lo;
      var need = wa + wb + (showAt ? wat + 2 * gap : gap);
      if (need > hiX - lo) continue;
      // Line up on the column centre when it fits, else slide into the room.
      var gx = Math.max(lo, Math.min(hiX - need, cx - need / 2));
      root.draw_set_halign(0);
      root.draw_set_colour(GREY);
      small(gx, y, ra);
      small(gx + need - wb, y, rb);
      if (showAt) { root.draw_set_colour(colour); small(gx + wa + gap, y, 'AT'); }
    }
    restore(s);
  }

  // ---- SCHEDULE: postseason (native rows stay, logos + ranks join them) ---
  // Native: 2 games x 60 px; the school names sit 30 px under each game's
  // top, right-aligned 40 px left of centre and left-aligned 40 px right.
  function drawBowlLogos(inst) {
    var list = inst.gml_schedule || [], per = num(inst.gml_max_page_items, 2);
    var page = num(inst.gml_page, 0), lh = num(inst.gml_line_height, 60);
    var cx = num(inst.x, 30) + num(inst.sprite_width, 420) / 2, top = num(inst.y, 40) + 24;
    var poll = ranks(), hi = gold(), s = state();
    root.draw_set_font(root.global.gmlfnt_small_flex);
    for (var i = page * per, j = 0; i < Math.min(list.length, (page + 1) * per); i++, j++) {
      var f = root.yyInst(inst, inst, list[i]);
      if (!f) continue;
      var y = top + j * lh + 30, alpha = num(f.gmlalpha, 1);
      var aId = Number(f.gmlteam_a_id), hId = Number(f.gmlteam_h_id);
      var aEdge = cx - 40 - width(inst, field(f.gmlteam_a, 'name') || '');
      var hEdge = cx + 40 + width(inst, field(f.gmlteam_h, 'name') || '');
      root.draw_set_alpha(alpha);
      logo(inst, aId, aEdge - 12, y + 4, 17, 14, alpha);
      logo(inst, hId, hEdge + 12, y + 4, 17, 14, alpha);
      root.draw_set_colour(hi);
      var aRank = poll.get(aId) || 0, hRank = poll.get(hId) || 0;
      if (aRank) { root.draw_set_halign(2); small(aEdge - 23, y, '#' + aRank); }
      if (hRank) { root.draw_set_halign(0); small(hEdge + 23, y, '#' + hRank); }
    }
    restore(s);
  }

  RBC27.modifiers('league.scheduleRows').add('dynasty/league-logos', function (drawer, ctx) {
    var inst = ctx && ctx.inst;
    if (drawer || !inst || !wanted() || !Array.isArray(inst.gml_schedule)) return;
    var mode = Number(inst.gml_mode);
    if (mode === 2) return drawWeekRows;
    if (mode === 3) {
      // Bowl pages keep the native rows; logos are drawn after them.
      var after = function (i) { drawBowlLogos(i); };
      after.keepRows = true;
      return after;
    }
  });

  // ---- RANKING: a logo between 1(1) and the school name ------------------
  // Native poll rows: rank text at x + 16, name at x + 76 (with the
  // previous-week rank shown), rows 16 px under the frame top plus scroll.
  RBC27.modifiers('league.tableDrawn').add('dynasty/league-logos', function (_, ctx) {
    var inst = ctx && ctx.inst;
    if (!inst || !inst.gml_show_prev_rank || !Array.isArray(inst.gml_teams) || !wanted()) return;
    if (num(inst.gml_columns, 1) !== 1) return;
    var teams = inst.gml_teams, lh = num(inst.gml_line_height, 16);
    var x = num(inst.x, 0) + 16, nameX = x + 60;
    var y = num(inst.y, 0) + 16 + num(inst.gml_scroll_y, 0);
    var alpha = num(inst.gmlalpha, 1), s = state();
    root.draw_set_font(root.global.gmlfnt_small_flex);
    for (var t = 0; t < teams.length; t++, y += lh) {
      var inside = false;
      try { inside = root.yyGetBool(root.gml_Script_s_panel_scroll_is_inside(inst, inst, y)); } catch (_) {}
      if (!inside) continue;
      var td = root.yyInst(inst, inst, teams[t]);
      if (!td) continue;
      var start = x + width(inst, td.gmlrank_s || '') + 2, room = nameX - 2 - start;
      if (room < 10) continue;
      logo(inst, Number(td.gmluid), start + room / 2, y + 3, Math.min(room, 17), 13, alpha);
    }
    restore(s);
  });

  root.RBC27LeagueLogos = {ranks: function () { return new Map(ranks()); }};
})(typeof window !== 'undefined' ? window : null);
