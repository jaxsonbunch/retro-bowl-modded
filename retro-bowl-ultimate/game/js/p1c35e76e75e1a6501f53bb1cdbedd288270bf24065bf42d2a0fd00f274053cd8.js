/*
 * RBC27 switching defenders: the SWITCH button, offline and
 * online (the host switches). Shared helpers: defense-controls.js.
 * Split out of defense-controls.js by topic (Dec 2026 cleanup); code unchanged.
 */
(function (root) {
  'use strict';
  var DC = root && root.RBC27DefenseControls;
  if (!DC || !DC.lib || DC.loaded['switch']) return;
  DC.loaded['switch'] = true;
  var lib = DC.lib, defense = lib.defense, knob = lib.knob, tuning = lib.tuning, enabled = lib.debug;
  var list = lib.list, onlineMatch = lib.onlineMatch, liveDefense = lib.liveDefense,
    currentBall = lib.currentBall, ballInAir = lib.ballInAir, liveCarrier = lib.liveCarrier,
    cpuHasBall = lib.cpuHasBall, blitzerCount = lib.blitzerCount, gml = lib.gml;
  var ASSET_CONTROLLER = lib.ASSET_CONTROLLER, ASSET_OFFENSE = lib.ASSET_OFFENSE, ASSET_DEFENSE = lib.ASSET_DEFENSE;
  var OBJ_BUTTON = lib.OBJ_BUTTON, cornerX = lib.cornerX, cornerY = lib.cornerY;

  // ---- Switching defenders on touch (offline). Touch play locks your
  // defender at the snap; only a controller could switch (Cross/A cycles).
  // Tapping another defender can't be the switch, because after the snap any
  // press anywhere is the floating stick, so a steer near a teammate would
  // jump to him. Instead:
  // - SWITCH button (shipped; debug switch retired Dec 7): bottom-left corner during the
  //   play. It takes the defender nearest the ball (the carrier, or where a
  //   pass will land); tapping again within 1.2s steps to the next nearest.
  //   It is read from the browser's own touch events, so it works with a
  //   second finger while the first keeps steering (the engine only sees
  //   the first finger), and a press on it never reaches the stick or the
  //   double-tap dive.
  // (An auto-switch on the throw was tested behind a debug switch and
  // removed Dec 15 without shipping.)
  // A defender you leave goes back to the AI with his native acceleration,
  // so switching can't hand the AI your boosted one.
  var SWITCH_W = 84, SWITCH_H = 30, SWITCH_CYCLE_MS = 1200;
  var switchUI = null, switchState = {order: null, index: 0, at: 0};
  function switchActive(cont) {
    if(root.RBC27&&root.RBC27.modifiers&&!root.RBC27.modifiers('control.defenseCalls').apply(true,{cont:cont}))return false;
    // Online: the button shows while you are defending a live play; the host
    // does the switching (RBC27H2HGameplay.switchDefender).
    var h = onlineMatch();
    if (h) return !!h.switchWindow;
    return !!(liveDefense(cont) &&
      defense.selected && Array.isArray(defense.players) && defense.players.length > 1);
  }
  function switchRect() {
    var x = cornerX(), y = cornerY(SWITCH_H);
    return [x, y, x + SWITCH_W, y + SWITCH_H];
  }
  function inSwitchRect(gx, gy) {
    if (!switchUI) return false;
    var r = switchRect(), pad = 6;
    return gx >= r[0] - pad && gx <= r[2] + pad && gy >= r[1] - pad && gy <= r[3] + pad;
  }
  function pointerOnSwitch(e) {
    try {
      var canvas = root.document.getElementById('canvas');
      if (!switchUI || !canvas) return false;
      var rect = canvas.getBoundingClientRect();
      var gx = (e.clientX - rect.left) / rect.width * Number(root.display_get_gui_width());
      var gy = (e.clientY - rect.top) / rect.height * Number(root.display_get_gui_height());
      return inSwitchRect(gx, gy);
    } catch (_) { return false; }
  }
  function switchFocus() {
    var ball = currentBall();
    var carrier = liveCarrier(ball);
    if (carrier) return carrier;
    if (ballInAir(ball) && defense.passLanding) return defense.passLanding;
    if (ball && ball.gmlholder && ball.gmlholder !== -4) {
      try { var h = root.GetWithArray(ball.gmlholder)[0]; if (h) return h; } catch (_) {}
    }
    return ball;
  }
  function switchCandidates(focus) {
    var cur = defense.selected;
    return defense.players.filter(function (p) {
      return p && p !== cur && !p.gmldead && (p.id == null || root.instance_exists(p.id));
    }).map(function (p) {
      return {p: p, d: focus ? Math.hypot(p.x - focus.x, p.y - focus.y) : 0};
    }).sort(function (a, b) { return a.d - b.d; });
  }
  // Stash each defender's AI acceleration before your boosts are applied,
  // so it can be put back when you switch off him.
  if (defense && typeof defense.restoreControlledAcceleration === 'function') {
    var accelBeforeSwitch = defense.restoreControlledAcceleration;
    defense.restoreControlledAcceleration = function (p) {
      if (p && !p.gmloffense && p.rbSwitchBaseAccel == null && Number.isFinite(Number(p.gmlmy_accel)))
        p.rbSwitchBaseAccel = Number(p.gmlmy_accel);
      return accelBeforeSwitch.apply(this, arguments);
    };
  }
  function switchTo(p, why) {
    var old = defense.selected;
    if (!p || p === old) return false;
    if (old) {
      if (DC.releaseBurst) DC.releaseBurst(old); // burst: defense-defender.js
      if (old.rbSwitchBaseAccel != null) old.gmlmy_accel = old.rbSwitchBaseAccel;
      old.rbSwitchBaseAccel = null;
      old.rbManualAccelRestored = false;
      old.rbDebugAccelApplied = false;
      old.gmljforce = 0;
    }
    defense.selected = p;
    defense.padPreview = p;
    defense.restoreControlledAcceleration(p);
    // Keep any held stick direction (the new defender takes it), but drop
    // a coasting flick and the auto-steer that belonged to the old one.
    if (!defense.press) defense.moveUntil = 0;
    defense.rushCarrier = false;
    switchState.lastWhy = why;
    if (enabled) defense.debug('Switched defender to #' + p.gmlinum + ' (' + why + ')');
    return true;
  }
  function pressSwitch() {
    var cont = list(ASSET_CONTROLLER)[0];
    if (!switchActive(cont)) return false;
    var h = onlineMatch();
    if (h) return typeof h.switchDefender === 'function' && h.switchDefender();
    var now = Date.now(), s = switchState;
    if (s.order && now - s.at < SWITCH_CYCLE_MS) {
      // Step through the same order you started with (it includes the
      // defender you started on, last), so repeated taps never ping-pong.
      var live = s.order.filter(function (p) { return p && !p.gmldead; });
      if (!live.length) return false;
      s.index = (s.index + 1) % live.length;
      s.at = now;
      return switchTo(live[s.index], 'button again');
    }
    var order = switchCandidates(switchFocus()).map(function (c) { return c.p; });
    if (!order.length) return false;
    order.push(defense.selected);
    s.order = order; s.index = 0; s.at = now;
    return switchTo(order[0], 'button');
  }
  function syncSwitchButton(cont) {
    var want = !!switchActive(cont);
    if (switchUI && (!want || !gml('layer_exists') || !root.layer_exists(switchUI.layer))) {
      try { if (gml('layer_exists') && root.layer_exists(switchUI.layer)) root.layer_destroy(switchUI.layer); } catch (_) {}
      switchUI = null;
    }
    if (!want) { switchState.order = null; return; }
    if (switchUI) {
      // Follow the corner if the safe area changes (rotation).
      var rr = switchRect();
      switchUI.inst.x = rr[0]; switchUI.inst.y = rr[1];
      return;
    }
    if (!gml('instance_create_layer') || !gml('layer_create')) return;
    var r = switchRect(), layer = root.layer_create(-950, 'RBC27Switch');
    var id = root.instance_create_layer(r[0], r[1], layer, root.YYASSET_REF(OBJ_BUTTON));
    if (id && typeof id === 'object' && 'value' in id) id = id.value;
    var b = root.GetWithArray(id)[0];
    if (!b) { root.layer_destroy(layer); return; }
    b.image_xscale = SWITCH_W / Number(b.sprite_width || SWITCH_W);
    b.image_yscale = SWITCH_H / Number(b.sprite_height || SWITCH_H);
    b.gmltext = 'SWITCH';
    b.gmlonClickAction = function () {}; // handled from the touch event below
    switchUI = {layer: layer, inst: b};
  }
  function updateSwitch(cont) {
    syncSwitchButton(cont);
  }
  // Pointers that started on the button. Online input (head2head-gameplay.js)
  // skips them, so the tap is never also a steer or a defender pick.
  var switchPointers = {};
  root.addEventListener('pointerdown', function (e) {
    if (!e.target || e.target.tagName !== 'CANVAS' || !pointerOnSwitch(e)) return;
    e.rbSwitchHandled = true;
    switchPointers[e.pointerId] = true;
    try { pressSwitch(); } catch (_) {}
  }, true);
  function forgetSwitchPointer(e) {
    if (!switchPointers[e.pointerId]) return;
    // Let this lift's other listeners still see the pointer as ours.
    root.setTimeout(function () { delete switchPointers[e.pointerId]; }, 0);
  }
  root.addEventListener('pointerup', forgetSwitchPointer, true);
  root.addEventListener('pointercancel', forgetSwitchPointer, true);
  // The engine sees a press on the button too (when it is the first finger).
  // Hide that press from RBDefense so it neither steers nor starts a drag;
  // the rest of its step (CPU QB reads) still runs.
  var switchGuard = false;
  if (defense && typeof defense.onPointer === 'function') {
    var pointerBeforeSwitch = defense.onPointer;
    defense.onPointer = function (cont) {
      var pressed = root.mouse_check_button_pressed, held = root.mouse_check_button;
      if (switchUI && pressed(1) && gml('device_mouse_x_to_gui') &&
          inSwitchRect(Number(root.device_mouse_x_to_gui(0)), Number(root.device_mouse_y_to_gui(0)))) switchGuard = true;
      if (switchGuard && !held(1)) switchGuard = false;
      if (!switchGuard) return pointerBeforeSwitch.apply(this, arguments);
      root.mouse_check_button_pressed = function (b) { return b === 1 ? false : pressed.apply(this, arguments); };
      root.mouse_check_button = function (b) { return b === 1 ? false : held.apply(this, arguments); };
      try { return pointerBeforeSwitch.apply(this, arguments); }
      finally { root.mouse_check_button_pressed = pressed; root.mouse_check_button = held; }
    };
  }
  root.RBC27Switch = {press: function () { return pressSwitch(); }, rect: function () { return switchUI ? switchRect() : null; },
    owns: function (id) { return !!switchPointers[id]; },
    state: function () { return switchState; },
    pointerOn: pointerOnSwitch}; // a page tap on the button (not a dive)
  DC.onFrame(function (cont) { updateSwitch(cont); });
})(typeof window !== 'undefined' ? window : null);
