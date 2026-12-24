/*
 * RBC27 career text: college words for the engine's pro QB mode.
 *
 * With qb_mode on, the engine swaps its override strings file to
 * LanguageUS_QB.txt (pro QB words), which the college build never shipped,
 * and drops the college strings. In a career this file loads the college file
 * there instead, then ours on top (html5game/LanguageUS_QB.txt: college QB
 * news, dilemmas, labels such as NIL for salary). Dilemmas and news are
 * picked by scanning those files for a tag, so ours is scanned as well. The
 * title the engine sets in code ("Retro Bowl MVP") goes back to college.
 * The Ultimate preview uses this same language data to label every mode.
 *
 * Owns (RBC27.hook): s_select_override_lang_file, s_co_load_strings,
 * s_add_tag_matches_to_list, s_update_game_title.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || !root.RBC27Career || root.RBC27CareerText) return;
  var RBC27 = root.RBC27, C = root.RBC27Career, OWNER = 'career/career-text';
  var QB_TEXT = 'QB', TITLE = 'Retro Bowl College';

  function careerText() { var m = C.master(); return !!(m && m.gmlqb_mode && m.gmlco_mode); }
  function langFile(inst, other, mode) {
    var lang = 'US';
    try { lang = root.gml_Script_s_select_lang(inst, other); } catch (_) {}
    return 'Language' + lang + '_' + mode + '.txt';
  }
  RBC27.hook('s_select_override_lang_file', OWNER, function (native) {
    return function (inst, other) {
      return careerText() ? langFile(inst, other, 'CO') : native.apply(this, arguments);
    };
  });
  RBC27.hook('s_co_load_strings', OWNER, function (native) {
    return function (inst, other, map) {
      var r = native.apply(this, arguments);
      if (careerText()) {
        try { root.gml_Script_s_load_language_file(inst, other, map, langFile(inst, other, QB_TEXT)); } catch (e) { C.warn('text', e); }
      }
      // Rewrite only the in-memory UI strings on load. The original welcome
      // text is a lookup key for other modules and gets styled at display time.
      var preview = root.RBC27Ultimate;
      if (preview?.enabled('brand') && map) {
        var keys = ['msg_TickerTwitter', 'msg_TickerReddit', 'info_StartWithFave'];
        for (var i = 1; i <= 36; i++) keys.push('tip_' + i);
        keys.forEach(function (key) {
          var hash = root.variable_get_hash(key), val = root.struct_get_from_hash(map, hash);
          if (typeof val !== 'string') return;
          var updated = val.replace(/TFM's RBC 27\b|\bRetro Bowl College\b/g, preview.title)
                           .replace(/\bRBC ?27\b/g, preview.shortTitle);
          if (updated !== val) root.struct_set_from_hash(map, hash, updated);
        });
      }
      return r;
    };
  });
  RBC27.hook('s_add_tag_matches_to_list', OWNER, function (native) {
    return function (inst, other, list, tag, file) {
      var r = native.apply(this, arguments);
      try {
        if (careerText() && file === langFile(inst, other, 'CO')) {
          var args = Array.prototype.slice.call(arguments);
          args[4] = langFile(inst, other, QB_TEXT);
          native.apply(this, args);
        }
      } catch (e) { C.warn('tags', e); }
      return r;
    };
  });
  RBC27.hook('s_update_game_title', OWNER, function (native) {
    return function (inst, other) {
      var r = native.apply(this, arguments);
      try {
        var g = root.global, preview = root.RBC27Ultimate;
        var title = preview?.enabled('brand') ? preview.title : careerText() ? TITLE : null;
        if (title && g && g.gmlg_m != null)
          root.struct_set_from_hash(root.yyInst(inst, other, g.gmlg_m).gmllangdata, root.variable_get_hash('game_Title'), title);
      } catch (e) { C.warn('title', e); }
      return r;
    };
  });

  root.RBC27CareerText = {owner: OWNER};
})(typeof window !== 'undefined' ? window : globalThis);
