/*
 * RBC27 hub buttons: the one owner of the hub's setup (the compiled
 * s_check_intro_rm_home).
 *
 * Features that take over a native hub button register here instead of
 * wrapping the script:
 *   RBC27.hubButtons.swap('recruiting', {
 *     find: function (button) { return button.gmlonClickAction === 100717; },
 *     text: 'Recruiting',
 *     when: function () { return RBC27.on('recruiting'); },
 *     click: function (button) { ... }
 *   });
 * find picks the native button (by its click script or the room it goes
 * to); the first registered swap that claims a button wins. A native button
 * that goes to a room (gmlgoto_room) is cleared to -1 so the click runs
 * instead (obj button: goto_room first, else onClickAction).
 *
 * RBC27.hubButtons.enter(id, fn(master)) runs fn each time the hub is set
 * up, before the native setup reads your team (dynasty/pro-league.js parks
 * a new NFL coach here).
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27.hubButtons) return;
  var RBC27 = root.RBC27, OWNER = 'menus/hub-buttons';

  var swaps = [], enters = [];
  function enter(id, fn) {
    if (typeof id !== 'string' || typeof fn !== 'function') return false;
    enters = enters.filter(function (e) { return e.id !== id; }).concat([{id: id, fn: fn}]);
    return true;
  }
  function swap(id, def) {
    if (typeof id !== 'string' || !def || typeof def.find !== 'function' || typeof def.click !== 'function') return false;
    var entry = Object.assign({id: id}, def);
    for (var i = 0; i < swaps.length; i++) if (swaps[i].id === id) { swaps[i] = entry; return true; }
    swaps.push(entry);
    return true;
  }

  function apply(tries) {
    var live = swaps.filter(function (d) { try { return typeof d.when !== 'function' || d.when(); } catch (_) { return false; } });
    if (!live.length) return;
    var list = [];
    try { list = root.GetWithArray(-3) || []; } catch (_) {}
    var left = live.slice(), used = [];
    list.forEach(function (b) {
      if (!b || used.indexOf(b) >= 0) return;
      for (var i = 0; i < left.length; i++) {
        var def = left[i], hit = false;
        try { hit = def.find(b); } catch (_) {}
        if (!hit) continue;
        if (def.text != null) b.gmltext = def.text;
        b.gmlgoto_room = -1;
        b.gmlonClickAction = (function (d, btn) { return function () { d.click(btn); }; })(def, b);
        used.push(b);
        left.splice(i, 1);
        break;
      }
    });
    // obj_home can be created before the room's buttons: look again next frame.
    if (left.length && tries > 0) root.requestAnimationFrame(function () { apply(tries - 1); });
  }

  RBC27.hook('s_check_intro_rm_home', OWNER, function (native) {
    return function () {
      enters.forEach(function (e) { try { e.fn(RBC27.master()); } catch (err) { console.warn('[RBC27 hub buttons] ' + e.id + ' failed', err); } });
      var result = native.apply(this, arguments);
      try { apply(10); } catch (e) { console.warn('[RBC27 hub buttons] failed', e); }
      return result;
    };
  });

  RBC27.hubButtons = {
    swap: swap,
    enter: enter,
    ids: function () { return swaps.map(function (s) { return s.id; }); }
  };
})(typeof window !== 'undefined' ? window : this);
