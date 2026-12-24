/*
 * RBC27 coverage picker: call your coverage (and a disguise) before the
 * snap, with buttons built from the game's own; online through the match
 * bridge (RBC27CoverageCall). Shared helpers: defense-controls.js.
 * Split out of defense-controls.js by topic (Dec 2026 cleanup); code unchanged.
 */
(function (root) {
  'use strict';
  var DC = root && root.RBC27DefenseControls;
  if (!DC || !DC.lib || DC.loaded['coverage']) return;
  DC.loaded['coverage'] = true;
  var lib = DC.lib, defense = lib.defense, knob = lib.knob, tuning = lib.tuning, enabled = lib.debug;
  var list = lib.list, onlineMatch = lib.onlineMatch, liveDefense = lib.liveDefense,
    currentBall = lib.currentBall, ballInAir = lib.ballInAir, liveCarrier = lib.liveCarrier,
    cpuHasBall = lib.cpuHasBall, blitzerCount = lib.blitzerCount, gml = lib.gml;
  var ASSET_CONTROLLER = lib.ASSET_CONTROLLER, ASSET_OFFENSE = lib.ASSET_OFFENSE, ASSET_DEFENSE = lib.ASSET_DEFENSE;
  var OBJ_BUTTON = lib.OBJ_BUTTON, cornerX = lib.cornerX, cornerY = lib.cornerY;

  // ---- Coverage picker. Before the snap (while you choose a defender), a
  // button shows your defense's call; tap it to open a row of coverages and
  // change it. Uses the same re-plan as the in-game Coverage audible, without
  // spending one. Built from the game's own buttons (see below).
  // Disguise: -1 shows your real call; otherwise the coverage whose
  // alignment (and blitz creep) you show before the snap.
  var showLook = -1;
  function realCoverage(cont) {
    var d = cont && cont.rbDisguise;
    if (d && d.serial === cont.rbDefensePlanSerial) return d.real;
    return Number(cont && cont.rbDefenseCoverage);
  }
  function activeDisguise(cont) {
    var d = cont && cont.rbDisguise;
    return d && d.serial === cont.rbDefensePlanSerial ? d : null;
  }
  // Plan the real call first (coverage, blitz package, looks), then align
  // every defender as the shown call, then restore the real plan without
  // moving anyone. At the snap defenders run from the shown spots to their
  // real jobs, so a disguise costs a step; in exchange the CPU QB's pre-snap
  // read (blitz recognition) keys off what you showed.
  function callCoverage(cont, real, show) {
    var api = root.RBDefenseRework;
    if (show == null) show = showLook;
    if (show < 0 || show === real) {
      cont.rbDisguise = null;
      return api.applyCoverage(cont, real);
    }
    api.applyCoverage(cont, real);
    var keep = {cov: cont.rbDefenseCoverage, preset: cont.rbDefensePreset,
      native: cont.gmldefensive_cover, looks: cont.rbDefenseLooks,
      blitz: cont.rbDefenseBlitz, slots: cont.rbDefenseBlitzSlots};
    api.applyCoverage(cont, show);
    var shownBlitzers = blitzerCount(cont);
    cont.rbDefenseCoverage = keep.cov; cont.rbDefensePreset = keep.preset;
    cont.gmldefensive_cover = keep.native; cont.rbDefenseLooks = keep.looks;
    cont.rbDefenseBlitz = keep.blitz; cont.rbDefenseBlitzSlots = keep.slots;
    cont.rbDefensePlanSerial = (Number(cont.rbDefensePlanSerial) || 0) + 1;
    cont.rbDefenseAssignments = null; cont.rbDefenseDeepLanes = null;
    cont.rbDisguise = {serial: cont.rbDefensePlanSerial, real: real, shown: show,
      shownBlitz: show === 0 || shownBlitzers > 0};
    return true;
  }
  // Online head-to-head. The host runs the simulation, so a call goes
  // through the match bridge: the host applies it here (via
  // RBC27CoverageCall), a guest's call is sent to the host first. The bridge
  // only takes calls before the snap, and the offense still snaps whenever it
  // wants; the picker closes as soon as it does.
  root.RBC27CoverageCall = {
    apply: function (cont, real, show) {
      if (!cont || !root.RBDefenseRework || typeof root.RBDefenseRework.applyCoverage !== 'function') return false;
      return callCoverage(cont, real, show);
    },
    disguised: function (cont) { return activeDisguise(cont); }
  };
  function requestCoverage(cont, real) {
    var h = onlineMatch();
    if (h) return h.callCoverage(real, showLook);
    return callCoverage(cont, real);
  }
  function canCallCoverage(cont) {
    if(root.RBC27&&root.RBC27.modifiers&&!root.RBC27.modifiers('control.defenseCalls').apply(true,{cont:cont}))return false;
    var h = onlineMatch();
    if (h) return !!(cont &&
      typeof h.coverageWindow === 'function' && h.coverageWindow());
    return !!(cont && defense && defense.waitingForSelection &&
      Number(cont.gmlstate) === 2 && Number(cont.gmldown) <= 4 && cont.rbDefensePreset &&
      cpuHasBall(cont) && root.RBDefenseRework && typeof root.RBDefenseRework.applyCoverage === 'function');
  }
  function updateCoverageBar(cont) { syncNativeCoverage(cont); }

  // ---- Native coverage buttons. The same picker built from the game's own
  // obj_button_9s instances (the pause menu's buttons), so it looks and
  // responds like Retro Bowl UI and can take custom button art later.
  // Buttons live on their own GUI layer above the field and below popups.
  var NATIVE_COLOUR_ON = 0x00D7FF; // gold, BGR
  var NATIVE_LABELS = ['COVER 0', 'COVER 1', 'COVER 2', 'COVER 3', 'PREVENT'];
  var SHOW_LABELS = {'-1': 'SHOW\r\nREAL', '0': 'SHOW\r\nBLITZ', '2': 'SHOW\r\nCOVER 2', '3': 'SHOW\r\nCOVER 3'};
  var SHOW_ORDER = [-1, 0, 2, 3];
  // The game's button font fits about 7 letters across a rail button.
  var COVER_HINTS = ['BLITZ', 'MAN', '2 DEEP', '3 DEEP', 'NO DEEP'];
  var RAIL_H = 28, RAIL_GAP = 2, RAIL_DROP = 4;
  var native = null; // {layer, open, buttons:[{inst, kind, index}], rects}
  var nativeOpen = false;
  function destroyNativeCoverage() {
    if (!native) return;
    try {
      if (gml('layer_exists') && root.layer_exists(native.layer)) root.layer_destroy(native.layer);
    } catch (_) {}
    native = null;
  }
  function makeButton(layer, x, y, w, h, text, onClick) {
    // instance_create_layer returns an id (newer runtimes: a {type, value}
    // reference), not the instance itself.
    var id = root.instance_create_layer(x, y, layer, root.YYASSET_REF(OBJ_BUTTON));
    if (id && typeof id === 'object' && 'value' in id) id = id.value;
    var b = root.GetWithArray(id)[0];
    if (!b) return null;
    b.image_xscale = w / Number(b.sprite_width || w);
    b.image_yscale = h / Number(b.sprite_height || h);
    b.gmltext = text;
    b.rbCoverageButton = true; // lets the online bridge accept the tap on defense
    b.gmlonClickAction = function () {
      var cont = list(ASSET_CONTROLLER)[0];
      if (canCallCoverage(cont)) onClick(cont);
    };
    return b;
  }
  // Collapsed: one button in the bottom-left corner naming your call, so the
  // field stays tappable. Open: the sideline rail (below).
  function buildNativeCoverage(cont) {
    var guiW = Number(root.display_get_gui_width()), guiH = Number(root.display_get_gui_height());
    if (!(guiW > 0 && guiH > 0) || !gml('instance_create_layer') || !gml('layer_create')) return;
    var layer = root.layer_create(-950, 'RBC27Coverage'), h = 30, gap = 4;
    var y = cornerY(h), x0 = cornerX();
    native = {layer: layer, open: nativeOpen, buttons: [], rects: []};
    function add(x, w, kind, index, text, onClick) {
      var b = makeButton(layer, x, y, w, h, text, onClick);
      if (!b) return;
      native.buttons.push({inst: b, kind: kind, index: index});
      native.rects.push([x - 3, y - 3, x + w + 3, y + h + 3]);
    }
    if (!nativeOpen) {
      add(x0, 100, 'summary', -1, '', function () { nativeOpen = true; });
      return;
    }
    // Open: two columns up the left sideline, so the formation stays in
    // view. Left: the coverages, each with a line on what it does (picking
    // one closes the picker). Right: the look you show before the snap,
    // every option visible at once, and DONE.
    var rows = NATIVE_LABELS.length, wCover = 78, wShow = 78, col2 = x0 + wCover + 4;
    var top = y + h + RAIL_DROP - rows * RAIL_H - (rows - 1) * RAIL_GAP;
    function addAt(x, by, w, kind, index, text, onClick) {
      var b = makeButton(layer, x, by, w, RAIL_H, text, onClick);
      if (!b) return;
      native.buttons.push({inst: b, kind: kind, index: index});
      native.rects.push([x - 3, by - 3, x + w + 3, by + RAIL_H + 3]);
    }
    NATIVE_LABELS.forEach(function (label, i) {
      addAt(x0, top + i * (RAIL_H + RAIL_GAP), wCover, 'cover', i, label + '\r\n' + COVER_HINTS[i],
        function (c) { requestCoverage(c, i); nativeOpen = false; });
    });
    SHOW_ORDER.forEach(function (look, i) {
      addAt(col2, top + i * (RAIL_H + RAIL_GAP), wShow, 'show', look, SHOW_LABELS[String(look)], function (c) {
        showLook = look;
        requestCoverage(c, realCoverage(c));
      });
    });
    addAt(col2, top + SHOW_ORDER.length * (RAIL_H + RAIL_GAP), wShow, 'close', -1, 'DONE', function () { nativeOpen = false; });
  }
  function summaryText(cont) {
    var d = activeDisguise(cont), real = realCoverage(cont);
    var name = NATIVE_LABELS[real] || 'COVERAGE';
    return d ? name + '\r\nSHOW ' + (d.shown === 0 ? 'BLITZ' : 'C' + d.shown) : 'CALL\r\n' + name;
  }
  function syncNativeCoverage(cont) {
    var want = canCallCoverage(cont);
    if (!want) nativeOpen = false;
    if (native && (!want || !gml('layer_exists') || !root.layer_exists(native.layer) ||
        native.open !== nativeOpen)) destroyNativeCoverage();
    if (!want) return;
    if (!native) { buildNativeCoverage(cont); if (!native) return; }
    var current = realCoverage(cont);
    native.buttons.forEach(function (entry) {
      var b = entry.inst;
      var on = entry.kind === 'cover' ? entry.index === current : entry.kind === 'show' && entry.index === showLook;
      b.gmlcolour = on ? NATIVE_COLOUR_ON : root.global.gmlc_background;
      if (entry.kind === 'summary') b.gmltext = summaryText(cont);
    });
  }
  function pointerOnNativeCoverage() {
    if (!native || !gml('device_mouse_x_to_gui')) return false;
    var x = Number(root.device_mouse_x_to_gui(0)), y = Number(root.device_mouse_y_to_gui(0));
    return native.rects.some(function (r) { return x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]; });
  }
  root.RBC27Debug_nativeCoverage = function () { return native && native.rects; };
  // Tap guard. Before the snap, RBDefense selects the nearest defender
  // within 38px of any press, which also starts the play. A press that lands
  // on a coverage button must not reach it, for as long as it is held.
  var guardHeld = false;
  if (defense && typeof defense.onPointer === 'function') {
    var originalOnPointer = defense.onPointer;
    defense.onPointer = function (cont) {
      if (native && this.waitingForSelection && !this.selected) {
        if (gml('mouse_check_button_pressed') && root.mouse_check_button_pressed(1) &&
            pointerOnNativeCoverage()) guardHeld = true;
        if (guardHeld) {
          if (!root.mouse_check_button(1)) guardHeld = false;
          return;
        }
      } else guardHeld = false;
      return originalOnPointer.apply(this, arguments);
    };
  }
  DC.onFrame(function (cont) { updateCoverageBar(cont); });
})(typeof window !== 'undefined' ? window : null);
