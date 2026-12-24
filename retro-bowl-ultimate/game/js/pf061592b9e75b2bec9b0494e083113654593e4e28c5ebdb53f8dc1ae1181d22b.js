/* RBC27: which menu button a tap lands on. The one owner of that rule.
 *
 * Every native button (obj_button and its children) asks
 * rb_menu_button_hit(inst, x, y) in its Step whether the pointer is on it.
 * That function (a hand edit in RetroBowl.js) grows each button's box by
 * 6 x 7 GUI px on touch screens and, where grown boxes overlap, gives the
 * tap to the closest button only.
 *
 * Bug it had: every visible, active button took part in that contest, even
 * one hidden behind a popup. Popups (obj_msgbg: the week-end dilemma, press
 * interviews, message boxes) are drawn over the hub, and the hub's own
 * buttons stay active underneath. A button's Step ignores taps while an
 * obj_msgbg sits in front of it (lower depth), so the hub buttons can't be
 * pressed, but they still won the contest. The dilemma choices ("Study
 * Time", "Coaches", "Praise Faculty" ...) sit at y 224-258 and the hub row
 * (Athletics Office, Roster, Yearbook, Continue) at y 232-266, so the lower
 * part of each choice went to a hub button that then did nothing: only the
 * top strip, plus whatever side was nearer the choice's centre, worked.
 *
 * Fix: only buttons that could take the press themselves compete, using
 * the same checks their Step uses (visible, active, layer shown, no popup
 * in front). Everything else about the hit test is unchanged.
 *
 * Also here: rb_menu_touch_enabled is asked twice per button per frame, so
 * it keeps one live (pointer: coarse) query instead of building a new
 * matchMedia object every call (slow in mobile WebViews).
 */
(function (root) {
  'use strict';
  if (!root || root.__rbc27MenuTouch) return;
  root.__rbc27MenuTouch = true;

  var OBJ_BUTTON = 0x23;   // obj_button and all its children
  var OBJ_MSGBG = 0x4f;    // popup backdrop

  var coarsePointer = null;
  try {
    if (typeof root.matchMedia === 'function') coarsePointer = root.matchMedia('(pointer: coarse)');
  } catch (_) {}
  function touchEnabled() {
    return !!((root.navigator && root.navigator.maxTouchPoints > 0) ||
      (coarsePointer && coarsePointer.matches));
  }

  function list(id) {
    try {
      var l = root.GetWithArray(root.YYASSET_REF(id));
      if (Array.isArray(l)) return l;
      var out = [];
      for (var k in l) if (Object.prototype.hasOwnProperty.call(l, k) && l[k]) out.push(l[k]);
      return out;
    } catch (_) { return []; }
  }

  // Same early-outs as obj_button's Step: a button that fails them never
  // reacts to the pointer, so it must not take a tap from one that would.
  function canTakePress(b, popupDepth) {
    if (!b || !b.visible || !b.gmlactive) return false;
    if (!Number.isFinite(Number(b.sprite_width)) || !Number.isFinite(Number(b.sprite_height))) return false;
    if (b.layer && !root.layer_get_visible(b.layer)) return false;
    return !(Number(b.depth) > popupDepth);
  }

  function box(b) {
    var x1 = Number(b.x), y1 = Number(b.y);
    return {x1: x1, y1: y1, x2: x1 + Number(b.sprite_width), y2: y1 + Number(b.sprite_height)};
  }
  function gapSq(r, x, y) {
    var dx = Math.max(r.x1 - x, 0, x - r.x2);
    var dy = Math.max(r.y1 - y, 0, y - r.y2);
    return dx * dx + dy * dy;
  }
  function centreSq(r, x, y) {
    return Math.pow(x - (r.x1 + r.x2) / 2, 2) + Math.pow(y - (r.y1 + r.y2) / 2, 2);
  }

  function hit(inst, x, y) {
    var own = box(inst);
    var touch = touchEnabled();
    var px = touch ? 6 : 0, py = touch ? 7 : 0;
    if (x < own.x1 - px || x > own.x2 + px || y < own.y1 - py || y > own.y2 + py) return false;
    if (!touch) return true;

    // Frontmost popup: buttons behind it are switched off for now.
    var popupDepth = Infinity, popups = list(OBJ_MSGBG);
    for (var p = 0; p < popups.length; p++) popupDepth = Math.min(popupDepth, Number(popups[p].depth));

    // Grown boxes overlap: the closest button that can take the press wins.
    var ownGap = gapSq(own, x, y), ownCentre = centreSq(own, x, y);
    var others = list(OBJ_BUTTON);
    for (var i = 0; i < others.length; i++) {
      var other = others[i];
      if (other === inst || !canTakePress(other, popupDepth)) continue;
      var r = box(other);
      if (x < r.x1 - px || x > r.x2 + px || y < r.y1 - py || y > r.y2 + py) continue;
      var gap = gapSq(r, x, y);
      if (gap < ownGap) return false;
      if (gap === ownGap) {
        var centre = centreSq(r, x, y);
        if (centre < ownCentre) return false;
        // Same box and distance: lower id wins, so exactly one button fires.
        if (centre === ownCentre && Number(other.id) < Number(inst.id)) return false;
      }
    }
    return true;
  }

  if (typeof root.rb_menu_button_hit !== 'function') {
    console.warn('[RBC27] rb_menu_button_hit missing; menu touch fix not installed');
    return;
  }
  // Plain globals (not gml_Script_*), so RBC27.hook names them through
  // window: 'window.rb_menu_button_hit'. Call sites look the global up at
  // call time, so replacing it reaches every button.
  function own(name, fn) {
    if (root.window === root && root.RBC27 && typeof root.RBC27.hook === 'function')
      root.RBC27.hook('window.' + name, 'menus/menu-touch', function () { return fn; });
    else root[name] = fn;
  }
  own('rb_menu_touch_enabled', touchEnabled);
  own('rb_menu_button_hit', hit);
  root.RBC27MenuTouch = {hit: hit, touchEnabled: touchEnabled};
})(typeof window !== 'undefined' ? window : globalThis);
