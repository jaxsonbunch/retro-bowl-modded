/*
 * RBC27 League screen buttons: the one owner of the college League screen's
 * setup (the compiled s_rm_league_co_init).
 *
 * Features that add a button to the League screen register it here instead
 * of wrapping the script:
 *   RBC27.leagueButtons.add('news', {
 *     text: 'NEWS', x: 402, y: 1, xscale: 2.3, yscale: .8,  // room pixels (480 x 270)
 *     modes: null,          // League views to show it on (gmlmode), null = all
 *     when: function () { return RBC27.on('newsFeed'); },
 *     click: function () { ... }
 *   });
 * Free room on the native layout: the title row's right end (every view)
 * and, on the SCHEDULE view (mode 2), the gap between REVIEW and PAGE UP.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27.leagueButtons) return;
  var RBC27 = root.RBC27, OWNER = 'menus/league-buttons';
  var BUTTON = 0x14; // the native menu button object

  var buttons = [];
  function add(id, def) {
    if (typeof id !== 'string' || !def || typeof def.click !== 'function') return false;
    var entry = Object.assign({id: id}, def);
    for (var i = 0; i < buttons.length; i++) if (buttons[i].id === id) { buttons[i] = entry; return true; }
    buttons.push(entry);
    return true;
  }

  RBC27.hook('s_rm_league_co_init', OWNER, function (native) {
    return function (inst, other) {
      var result = native.apply(this, arguments);
      buttons.forEach(function (def) {
        try {
          if (!inst || (def.modes && def.modes.indexOf(Number(inst.gmlmode)) < 0)) return;
          if (typeof def.when === 'function' && !def.when()) return;
          var id = root.instance_create_layer(def.x, def.y, root.yyInst(inst, other, inst.id).layer, root.YYASSET_REF(BUTTON));
          var b = root.yyInst(inst, other, id);
          if (!b) return;
          b.gmltext = def.text;
          b.gmlonClickAction = function () { def.click(); };
          if (def.xscale) b.image_xscale = def.xscale;
          if (def.yscale) b.image_yscale = def.yscale;
        } catch (e) { console.warn('[RBC27 league buttons] ' + def.id + ' failed', e); }
      });
      return result;
    };
  });

  RBC27.leagueButtons = {
    add: add,
    ids: function () { return buttons.map(function (b) { return b.id; }); }
  };
})(typeof window !== 'undefined' ? window : this);
