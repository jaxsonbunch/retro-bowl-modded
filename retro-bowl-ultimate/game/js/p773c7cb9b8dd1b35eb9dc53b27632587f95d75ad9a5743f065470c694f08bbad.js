/*
 * RBC27 touch defense: double-tap dive tackle and jump for the ball, and
 * touch feel (floating stick). Also the
 * RBC27DefenseTuning bridge the online input relay reads.
 * Split out of defense-controls.js by topic (Dec 2026 cleanup); code unchanged.
 */
(function (root) {
  'use strict';
  // Debug-panel knobs this file reads (values: html5game/mod/tuning.js).
  if (root && root.RBC27) {
    root.RBC27.knobs('Defense: touch controls', [
      {key: 'diveReach', label: 'Dive lunge', min: 0.6, max: 1.6, step: 0.05, scaled: 1, fixed: true}
    ]);
  }
  var DC = root && root.RBC27DefenseControls;
  if (!DC || !DC.lib || DC.loaded['touch']) return;
  DC.loaded['touch'] = true;
  var lib = DC.lib, defense = lib.defense, knob = lib.knob, tuning = lib.tuning, enabled = lib.debug;
  var list = lib.list, onlineMatch = lib.onlineMatch, liveDefense = lib.liveDefense,
    currentBall = lib.currentBall, ballInAir = lib.ballInAir, liveCarrier = lib.liveCarrier,
    cpuHasBall = lib.cpuHasBall, blitzerCount = lib.blitzerCount, gml = lib.gml;
  var ASSET_CONTROLLER = lib.ASSET_CONTROLLER, ASSET_OFFENSE = lib.ASSET_OFFENSE, ASSET_DEFENSE = lib.ASSET_DEFENSE;
  // Floating stick: shipped (debug switch retired Dec 7). Offline touch only;
  // online, each player's relay asks RBC27DefenseTuning.floatAnchor().
  function floatAnchor() { return !onlineMatch(); }
  function directControl() {
    return !!(root.RBC27&&!root.RBC27.online()&&
      root.RBC27.modifiers('defense.directControl').apply(false,{cont:defense.controller}));
  }
  // A throw changes the camera width. Use a fixed GUI-to-gesture scale
  // for the entire career drag, including the initial selection press.
  if(defense&&typeof defense.screenPointer==='function'){
    var originalScreenPointer=defense.screenPointer;
    defense.screenPointer=function(mx,my){
      if(directControl()){
        try{
          var w=Number(root.display_get_gui_width());
          var x=Number(root.device_mouse_x_to_gui(0)),y=Number(root.device_mouse_y_to_gui(0));
          if(w>0&&Number.isFinite(x)&&Number.isFinite(y))
            return {x:x*960/w,y:y*960/w};
        }catch(_){}
      }
      return originalScreenPointer.apply(this,arguments);
    };
    if(root.RBC27&&root.RBC27.layer)
      root.RBC27.layer('RBDefense.screenPointer','gameplay/defense-touch',originalScreenPointer);
  }
  // Clear any previously latched carrier assist before native steer can
  // rotate the requested heading. Keyboard and gamepad use the same path.
  if(defense&&typeof defense.steer==='function'){
    var originalSteer=defense.steer;
    defense.steer=function(p){
      if(p===this.selected&&directControl())this.rushCarrier=false;
      return originalSteer.apply(this,arguments);
    };
    if(root.RBC27&&root.RBC27.layer)
      root.RBC27.layer('RBDefense.steer','gameplay/defense-touch',originalSteer);
  }
  function pointerOnSwitch(e) { var s = root.RBC27Switch; return !!(s && s.pointerOn && s.pointerOn(e)); }

  // ---- Dive tackle on touch. Double-tap commits your defender to the native
  // dive (the same one the controller's Square/X uses). Contact during the
  // dive is an instant tackle; a miss leaves him on the ground. Aim only
  // corrects toward the carrier if you are already running roughly at him.
  var lastTap = null, lastDive = 0, diveCount = 0;
  if (defense && typeof defense.capControlledVelocity === 'function') {
    var originalCap = defense.capControlledVelocity;
    defense.capControlledVelocity = function (p) {
      // Let the dive lunge exceed the running speed cap, or it is erased.
      if (p && p.rbDebugDiveUntil && Date.now() < p.rbDebugDiveUntil && Number(p.gmlanim) === 5) return;
      return originalCap.apply(this, arguments);
    };
  }
  function tryDive() {
    var cont = list(ASSET_CONTROLLER)[0];
    var p = defense && defense.selected;
    var now = Date.now();
    if (!liveDefense(cont) || !p || p.gmldead || now - lastDive < 650) return false;
    var anim = Number(p.gmlanim);
    if (anim === 4 || anim === 5 || anim === 8 || anim === 10) return false;
    var carrier = liveCarrier(currentBall());
    if (!carrier) return false; // nobody to tackle yet
    var vx = Number(p.hspeed) || 0, vy = Number(p.vspeed) || 0;
    var spd = Math.hypot(vx, vy);
    var tx = carrier.x + (Number(carrier.hspeed) || 0) * 4 - p.x;
    var ty = carrier.y + (Number(carrier.vspeed) || 0) * 4 - p.y;
    var dist = Math.hypot(tx, ty);
    var cap = Number(defense.controlledSpeedCap(cont)) || 1.6;
    if (spd < 0.3) {
      // Standing dive: a short lunge at the carrier if he is close.
      if (dist > 45 || dist === 0) return false;
      spd = 0.6 * cap; vx = tx / dist * spd; vy = ty / dist * spd;
    } else if (dist > 0 && dist < 70 && (vx * tx + vy * ty) / (spd * dist) > 0.64) {
      vx = tx / dist * spd; vy = ty / dist * spd; // within ~50 degrees
    }
    p.hspeed = vx; p.vspeed = vy;
    lastDive = now; diveCount++;
    p.rbDebugDiveUntil = now + 700;
    root.gml_Script_s_set_anim(p, cont, 5); // native lunge: x1.9 / x1.7
    p.hspeed = Number(p.hspeed) * knob('diveReach');
    p.vspeed = Number(p.vspeed) * knob('diveReach');
    return true;
  }
  // ---- Jump for the ball. The native high jump (animation 10, the one the
  // controller's Circle/B uses) raises the height you can play the ball at
  // from 30 to 60 px and gives full catch reach, but touch had no way to do
  // it. Double-tap while the pass is in the air (Space or J on a keyboard).
  // Jump too early and you land before the ball arrives.
  var lastJump = 0, jumpCount = 0;
  function tryJump() {
    var cont = list(ASSET_CONTROLLER)[0];
    var p = defense && defense.selected;
    var now = Date.now();
    if (!liveDefense(cont) || !p || p.gmldead || now - lastJump < 650) return false;
    if (!ballInAir(currentBall()) || (p.gmltackling && p.gmltackling !== -4)) return false;
    var anim = Number(p.gmlanim);
    if (anim === 4 || anim === 5 || anim === 8 || anim === 10) return false;
    lastJump = now; jumpCount++;
    root.gml_Script_s_set_anim(p, cont, 10);
    return true;
  }
  root.addEventListener('keydown', function (e) {
    if (e.repeat || onlineMatch() || !/^(Space|KeyJ)$/.test(String(e.code || ''))) return;
    try { if (tryJump()) { e.preventDefault(); e.stopImmediatePropagation(); } } catch (_) {}
  }, true);
  root.addEventListener('pointerdown', function (e) {
    if (onlineMatch() || !e.target || e.target.tagName !== 'CANVAS') return;
    if (pointerOnSwitch(e)) { lastTap = null; return; } // two quick taps on SWITCH are not a dive
    var now = Date.now();
    if (lastTap && now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 60) {
      lastTap = null;
      try { tryDive() || tryJump(); } catch (_) {}
      return;
    }
    lastTap = {t: now, x: e.clientX, y: e.clientY};
  }, true);

  // Shared with the online input relay: each player's own touch settings,
  // and the host's dive (aim + lunge past the speed cap) for whichever
  // player is defending. dive() returns false when it does not apply.
  root.RBC27DefenseTuning = {
    floatAnchor: function () { return true; },
    dive: function () { try { return tryDive(); } catch (_) { return false; } },
    // Online SWITCH (head2head-gameplay.js): hand the defender you leave back
    // to the AI with his own acceleration, as switchTo() does offline.
    release: function (p) {
      if (!p) return;
      if (p.rbBurstBase != null) { p.gmlmy_accel = p.rbBurstBase; p.rbBurstBase = null; }
      if (p.rbSwitchBaseAccel != null) p.gmlmy_accel = p.rbSwitchBaseAccel;
      p.rbSwitchBaseAccel = null;
      p.rbDebugAccelApplied = false;
      p.gmljforce = 0;
    },
    FLOAT_RADIUS: 36, FULL_FORCE_PX: 150
  };

  // ---- Touch control feel (offline defense; RBDefense's swipe model).
  // A drag's direction is measured from where the finger first touched, and
  // its force grows with the drag's length (full force at about 140px).
  // - floatAnchor: the touch point trails the finger at FLOAT_RADIUS, so a
  //   reversal needs a short flick instead of dragging back past where you
  //   first touched. Force is kept at full once the anchor has moved.
  // Direct control (career) also keeps a swipe toward the ball carrier from
  // bending onto him. (The stop-on-release and no-pursuit test switches were
  // removed Dec 15; neither shipped.)
  var FLOAT_RADIUS = 36, FULL_FORCE_PX = 150;
  var touchPress = {at: 0, floated: false};
  if (defense && typeof defense.applySwipe === 'function') {
    var originalApplySwipe = defense.applySwipe;
    defense.applySwipe = function (dx, dy, now, sustained) {
      var mag = Math.hypot(dx, dy);
      if (floatAnchor() && touchPress.floated && mag > 0 && mag < FULL_FORCE_PX) {
        dx *= FULL_FORCE_PX / mag; dy *= FULL_FORCE_PX / mag;
      }
      var result = originalApplySwipe.call(this, dx, dy, now, sustained);
      if (directControl() && this.rushCarrier) {
        this.rushCarrier = false;
        this.moveUntil = now + (sustained ? 150 : this.swipeHoldMs);
      }
      return result;
    };
  }
  // Runs before RBDefense's own pointer step (wrapped again below by the
  // coverage tap guard, which only blocks presses on the picker).
  if (defense && typeof defense.onPointer === 'function') {
    var pointerBeforeFeel = defense.onPointer;
    defense.onPointer = function (cont) {
      try {
        if (root.mouse_check_button_pressed(1)) touchPress = {at: root.g_pBuiltIn.get_current_time(), floated: false};
        if (floatAnchor() && this.press && this.selected && root.mouse_check_button(1)) {
          var sp = this.screenPointer(root.g_pBuiltIn.get_mouse_x(), root.g_pBuiltIn.get_mouse_y());
          var ax = sp.x - this.press.sx, ay = sp.y - this.press.sy, d = Math.hypot(ax, ay);
          if (d > FLOAT_RADIUS) {
            this.press.sx = sp.x - ax / d * FLOAT_RADIUS;
            this.press.sy = sp.y - ay / d * FLOAT_RADIUS;
            touchPress.floated = true;
          }
        }
      } catch (_) {}
      return pointerBeforeFeel.apply(this, arguments);
    };
  }
  DC.tryDive = tryDive; DC.tryJump = tryJump;
  DC.dives = function () { return diveCount; };
  DC.jumps = function () { return jumpCount; };
})(typeof window !== 'undefined' ? window : null);
