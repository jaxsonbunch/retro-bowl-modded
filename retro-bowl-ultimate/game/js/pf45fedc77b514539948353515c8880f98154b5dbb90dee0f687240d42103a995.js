/*
 * A dynasty copies the college uniform table into its save when it starts,
 * so older saves would keep the old colors. When a saved kit still matches
 * what the game shipped before, read the current kit instead. Kits the player
 * edited differ, and are left alone. Nothing in the save is rewritten.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || typeof root.rb_uni_find_team !== 'function') return;
  var PREVIOUS = 'v2/uniforms_previous_CO.txt', CURRENT = 'v2/uniforms_default_CO.txt';
  var PARTS = ['helmet', 'logo', 'shirt', 'sleeve', 'pants', 'stripe', 'socks1', 'socks2'];
  function value(row, key) {
    var at = row.keys.indexOf(key);
    return at < 0 ? '' : String(row.values[at] == null ? '' : row.values[at]).trim().toLowerCase();
  }
  // menus/high-school-exhibition owns these lookups' script, so this is
  // registered as a layer. It loads after that file.
  var find = root.rb_uni_find_team;
  root.rb_uni_find_team = (function () {
    return function (inst, other, fileName, uid) {
      var saved = find.apply(this, arguments);
      if (!saved || String(fileName).indexOf('uniforms_custom_') !== 0) return saved;
      var before = find.call(this, inst, other, PREVIOUS, uid);
      var now = find.call(this, inst, other, CURRENT, uid);
      if (!before || !now) return saved;
      var row = {keys: saved.keys.slice(), values: saved.values.slice()};
      var kits = ['home', 'away'];
      for (var n = 1; n <= 10; n++) kits.push('alt' + n);
      kits.forEach(function (kit) {
        var untouched = PARTS.every(function (part) {
          var v = value(saved, kit + '_' + part);
          return !v || v === value(before, kit + '_' + part);
        });
        if (!untouched) return;
        PARTS.concat('mask').forEach(function (part) {
          var key = kit + '_' + part, at = row.keys.indexOf(key);
          if (at < 0) { at = row.keys.length; row.keys.push(key); }
          while (row.values.length < at) row.values.push('');
          row.values[at] = value(now, key);
        });
      });
      return row;
    };
  })();
  root.RBC27.layer('window.rb_uni_find_team', 'uniformRefresh', find);

  // A few teams wear white at home. The visitor's road kit is white too, so
  // start the visitor in its own home kit. The player can still switch it.
  function light(uid, fileName, kit) {
    var row = root.rb_uni_find_team(null, null, fileName, uid);
    var hex = row ? value(row, kit + '_shirt').replace(/^[$#]/, '') : '';
    return hex.length === 6 && [0, 2, 4].every(function (i) {
      return parseInt(hex.slice(i, i + 2), 16) >= 208;
    });
  }
  var swapped = null;
  root.RBC27.hook('window.rb_uni_prepare', 'uniformRefresh', function (prepare) {
    return function (inst, other, team0, team1, source0, source1) {
      var result = prepare.apply(this, arguments);
      var main = root.GetWithArray(root.YYASSET_REF(0x62))[0];
      if (!main) return result;
      if (swapped === main && Number(main.gmlforce_uniform_sel1) === 1) main.gmlforce_uniform_sel1 = 0;
      swapped = null;
      if (Number(main.gmlforce_uniform_sel1) || Number(main.gmlforce_uniform_sel2)) return result;
      var away = root.ds_map_find_value(team0, 'uid'), home = root.ds_map_find_value(team1, 'uid');
      if (light(home, source1, 'home') && light(away, source0, 'away') && !light(away, source0, 'home')) {
        main.gmlforce_uniform_sel1 = 1;
        swapped = main;
      }
      return result;
    };
  });
})(window);
