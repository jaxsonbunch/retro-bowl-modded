/*
 * RBC27 Athletics Office buttons: the one owner of the Athletics Office
 * setup (the compiled s_check_intro_rm_frontoffice).
 *
 * Features that add a button to the Athletics Office register it here
 * instead of wrapping the script:
 *   RBC27.officeButtons.add('yearbook', {
 *     text: 'Yearbook', x: 184, y: 234, xscale: 2.8,   // room pixels (480 x 270)
 *     when: function () { return RBC27.on('recruiting'); },
 *     click: function (button) { ... }
 *   });
 * Free room on the native layout: the bottom row between the home button
 * and STAFF HIRES (x 46-180 and x 184-274 at y 234).
 *
 * Native buttons this file removes (HIDDEN, matched by click script):
 *   - the 100-credit boost beside RECRUITING HOURS, in college saves. It
 *     raised the old Scholarship Fund cap; recruiting hours come from the
 *     program instead (dynasty/recruiting-hours.js), so the button did
 *     nothing when tapped.
 *   - any native button a file asks to hide through the modifier
 *     RBC27.modifiers('office.hide') (hide, {master, script}) -> true to
 *     remove it (dynasty/coordinator-start.js: facilities and STAFF HIRES
 *     belong to the head coach).
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27.officeButtons) return;
  var RBC27 = root.RBC27, OWNER = 'menus/office-buttons';
  var BUTTON = 0x14; // the native menu button object

  var HIDDEN = [
    {script: 'gml_Script_btn_click_Boost_Salary_Cap', when: function (m) { return !!(m && m.gmlco_mode); }}
  ];
  function clickScript(b) {
    var a = b && b.gmlonClickAction, names = root.JSON_game && root.JSON_game.ScriptNames;
    return typeof a === 'number' && names ? names[a - 100000] : null;
  }
  function hideNative() {
    var m = RBC27.master(), list = root.GetWithArray(root.YYASSET_REF(BUTTON)), all = [];
    for (var k in list) if (Object.prototype.hasOwnProperty.call(list, k) && list[k]) all.push(list[k]);
    all.forEach(function (b) {
      var name = clickScript(b);
      var hide = HIDDEN.some(function (h) { return name === h.script && h.when(m); }) ||
        (!!name && RBC27.modifiers('office.hide').apply(false, {master: m, script: name}) === true);
      if (hide) root.instance_destroy(b);
    });
  }

  var buttons = [];
  function add(id, def) {
    if (typeof id !== 'string' || !def || typeof def.click !== 'function') return false;
    var entry = Object.assign({id: id}, def);
    for (var i = 0; i < buttons.length; i++) if (buttons[i].id === id) { buttons[i] = entry; return true; }
    buttons.push(entry);
    return true;
  }

  RBC27.hook('s_check_intro_rm_frontoffice', OWNER, function (native) {
    return function (inst, other) {
      var result = native.apply(this, arguments);
      buttons.forEach(function (def) {
        try {
          if (!inst || (typeof def.when === 'function' && !def.when())) return;
          var id = root.instance_create_layer(def.x, def.y, root.yyInst(inst, other, inst.id).layer, root.YYASSET_REF(BUTTON));
          var b = root.yyInst(inst, other, id);
          if (!b) return;
          b.gmltext = def.text;
          b.gmlonClickAction = function () { def.click(b); };
          if (def.xscale) b.image_xscale = def.xscale;
          if (def.yscale) b.image_yscale = def.yscale;
        } catch (e) { console.warn('[RBC27 office buttons] ' + def.id + ' failed', e); }
      });
      return result;
    };
  });

  // The college-only native buttons are made at the END of the room's create
  // event, after s_check_intro_rm_frontoffice, so hiding runs once the whole
  // create event is done (same object-event wrap recruiting-hours.js uses
  // for obj_salarycap).
  var nativeCreate = root.gml_Object_obj_frontoffice_Create_0;
  if (typeof nativeCreate === 'function') {
    root.gml_Object_obj_frontoffice_Create_0 = function () {
      var result = nativeCreate.apply(this, arguments);
      try { hideNative(); } catch (e) { console.warn('[RBC27 office buttons] hiding native buttons failed', e); }
      return result;
    };
    var objects = root.JSON_game && root.JSON_game.GMObjects;
    if (Array.isArray(objects)) objects.forEach(function (o) {
      if (o && o.CreateEvent === nativeCreate) o.CreateEvent = root.gml_Object_obj_frontoffice_Create_0;
    });
  }

  RBC27.officeButtons = {
    add: add,
    ids: function () { return buttons.map(function (b) { return b.id; }); }
  };
})(typeof window !== 'undefined' ? window : this);
