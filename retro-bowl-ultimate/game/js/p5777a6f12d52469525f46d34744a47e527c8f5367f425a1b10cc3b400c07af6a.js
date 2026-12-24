/*
 * RBC27 your defender: acceleration and top speed, break on the ball
 * (burst), tackle reach/strength (tackling.js modifiers), swipe force, and
 * the DB / WR acceleration scaling. Shared helpers: defense-controls.js.
 * Split out of defense-controls.js by topic (Dec 2026 cleanup); code unchanged.
 */
(function (root) {
  'use strict';
  // Knobs this file reads (values: html5game/mod/tuning.js). The swipe and
  // your-defender numbers shipped and are fixed (no longer in the debug
  // panel, Dec 7); they still scale by difficulty and use online values.
  if (root && root.RBC27) {
    root.RBC27.knobs('Defense: touch controls', [
      {key: 'swipeForce', label: 'Swipe force', min: 0.5, max: 1.6, step: 0.05, fixed: true}
    ]);
    root.RBC27.knobs('Defense: your defender', [
      {key: 'h2hRushRampFrames', label: 'H2H pass rush acceleration frames', base: 18, online: 18, fixed: true},
      {key: 'h2hRushStartCap', label: 'H2H initial pass rush speed', base: 0.45, online: 0.45, fixed: true},
      {key: 'h2hRushEngagedCap', label: 'H2H engaged pass rush speed', base: 0.55, online: 0.55, fixed: true},
      {key: 'h2hRushBackfieldCap', label: 'H2H free pass rush backfield speed', base: 0.90, online: 0.90, fixed: true},
      {key: 'userAccel', label: 'Acceleration', min: 0.5, max: 2, step: 0.05, base: 1.3, scaled: 1, fixed: true},
      {key: 'userCap', label: 'Top speed', min: 0.5, max: 1.6, step: 0.05, base: 1.15, scaled: 1, fixed: true},
      {key: 'burst', label: 'Break burst', min: 1, max: 1.6, step: 0.05, base: 1.25, scaled: 1, fixed: true},
      {key: 'tackleReach', label: 'Tackle reach +px', min: 0, max: 12, step: 1, base: 3, scaled: 0, fixed: true},
      {key: 'tackleSpeed', label: 'Tackle strength', min: 0.5, max: 3, step: 0.05, base: 1.25, scaled: 1, fixed: true}
    ]);
    root.RBC27.knobs('CPU offense + difficulty', [
      {key: 'wrAccel', label: 'CPU WR/TE acceleration', min: 0.5, max: 2, step: 0.05, fixed: true},
      {key: 'wrCap', label: 'CPU WR/TE top speed', min: 0.5, max: 1.6, step: 0.05, fixed: true},
      {key: 'dbAccel', label: 'All DB/S acceleration', min: 0.5, max: 2, step: 0.05, fixed: true}
    ]);
  }
  var DC = root && root.RBC27DefenseControls;
  if (!DC || !DC.lib || DC.loaded['defender']) return;
  DC.loaded['defender'] = true;
  var lib = DC.lib, defense = lib.defense, knob = lib.knob, tuning = lib.tuning, enabled = lib.debug;
  var list = lib.list, onlineMatch = lib.onlineMatch, liveDefense = lib.liveDefense,
    currentBall = lib.currentBall, ballInAir = lib.ballInAir, liveCarrier = lib.liveCarrier,
    cpuHasBall = lib.cpuHasBall, blitzerCount = lib.blitzerCount, gml = lib.gml;
  var ASSET_CONTROLLER = lib.ASSET_CONTROLLER, ASSET_OFFENSE = lib.ASSET_OFFENSE, ASSET_DEFENSE = lib.ASSET_DEFENSE;
  var wrap = lib.wrap, isDB = lib.isDB, isReceiver = lib.isReceiver;

  if (defense) {
    wrap(defense, 'restoreControlledAcceleration', function (result, args) {
      var p = args[0];
      if (p && !p.rbDebugAccelApplied && Number.isFinite(Number(p.gmlmy_accel))) {
        p.gmlmy_accel = Number(p.gmlmy_accel) * knob('userAccel');
        p.rbDebugAccelApplied = true;
      }
      return result;
    });
    wrap(defense, 'controlledSpeedCap', function (result) {
      // Online selection never calls restoreControlledAcceleration, so
      // apply your accel the first time the selected defender's cap is read.
      var sel = this.selected;
      if (sel && !sel.rbDebugAccelApplied && !sel.gmloffense && Number.isFinite(Number(sel.gmlmy_accel))) {
        if (sel.rbSwitchBaseAccel == null) sel.rbSwitchBaseAccel = Number(sel.gmlmy_accel);
        sel.gmlmy_accel = Number(sel.gmlmy_accel) * knob('userAccel');
        sel.rbDebugAccelApplied = true;
      }
      if (sel && onlineMatch()) onlineBurst(sel);
      var cap=Number(result) * knob('userCap') * (burstActive() ? knob('burst') : 1);
      var h=onlineMatch(),blocking=root.RBC27Blocking;
      if (h && sel && blocking && blocking.onlinePassRusher(sel)) {
        // Simulation ticks, not wall time or input packets: switching players
        // and network pacing cannot restart or skip the snap's acceleration.
        var t=Math.max(0,Math.min(1,(Number(h.passRushFrames)||0)/knob('h2hRushRampFrames')));
        var start=knob('h2hRushStartCap');
        cap*=start+(1-start)*t;
        if (blocking.onlineRushEngaged(sel)) cap*=knob('h2hRushEngagedCap');
        else {
          // Edge rushers who beat the line still give the QB a little more
          // time. Use the actual line of scrimmage and either drive direction.
          // The host-only pass-rush predicate above stops this on throws/runs.
          var cont=root.RBC27.controller();
          var los=Number(cont && cont.gmlx_scrim), dir=Number(cont && cont.gmldrivedir);
          if (cont && cont.gmlx_scrim != null && Number.isFinite(los) &&
              (dir===1 || dir===-1) && (Number(sel.x)-los)*dir<0)
            cap*=knob('h2hRushBackfieldCap');
        }
      }
      return cap;
    });
    // Contact radius and tackle strength for YOUR defender against the ball
    // carrier. The originals return 0 / 1 whenever they do not apply, so the
    // extra reach and strength only affect that same situation.
    // Tackling is owned by html5game/mod/gameplay/tackling.js; these are its
    // modifiers until the defender buffs move out of the debug panel.
    if (root.RBC27) {
      root.RBC27.modifiers('tackle.reach').add('tackleReach', function (result) {
        return Number(result) > 0 ? Number(result) + knob('tackleReach') : result;
      });
      root.RBC27.modifiers('tackle.strength').add('tackleSpeed', function (result) {
        return Number(result) !== 1 ? Number(result) * knob('tackleSpeed') : result;
      });
    }
    wrap(defense, 'applySwipe', function (result) {
      if (Number.isFinite(Number(this.swipeForce))) this.swipeForce = Number(this.swipeForce) * knob('swipeForce');
      return result;
    });
  }

  // ---- Break on the ball. While a pass is in the air, your defender gets a
  // higher top speed and acceleration, like a DB driving on the throw. It ends
  // the moment the ball is caught, dropped or intercepted.
  var burstPlayer = null, burstBaseAccel = 0;
  // Online, the selected defender only exists inside the host's per-player
  // step (where the speed cap is read), so the burst accel is switched there.
  function onlineBurst(p) {
    var want = !p.gmldead && ballInAir(currentBall());
    if (p.rbBurstBase != null && !want) { p.gmlmy_accel = p.rbBurstBase; p.rbBurstBase = null; }
    else if (want && p.rbBurstBase == null && Number.isFinite(Number(p.gmlmy_accel))) {
      p.rbBurstBase = Number(p.gmlmy_accel);
      p.gmlmy_accel = p.rbBurstBase * knob('burst');
    }
  }
  function burstActive() {
    return !!(defense && defense.selected && ballInAir(currentBall()));
  }
  function updateBurst(cont) {
    var p = defense && defense.selected;
    var want = liveDefense(cont) && p && !p.gmldead && ballInAir(currentBall());
    if (burstPlayer && (!want || burstPlayer !== p)) {
      // Restore from the stored base, so nothing can compound across plays.
      burstPlayer.gmlmy_accel = burstBaseAccel;
      burstPlayer = null;
    }
    if (want && !burstPlayer && Number.isFinite(Number(p.gmlmy_accel))) {
      burstPlayer = p;
      burstBaseAccel = Number(p.gmlmy_accel);
      p.gmlmy_accel = burstBaseAccel * knob('burst');
    }
  }
  DC.onFrame(function (cont) { updateBurst(cont); });
  // A defender you switch off (defense-switch.js) gets his base accel back.
  function releaseBurst(p) {
    if (burstPlayer === p) { p.gmlmy_accel = burstBaseAccel; burstPlayer = null; }
  }

  // Per-player speed is set by gameplay-ratings.js inside
  // s_set_skills_and_skin (acceleration, and a top speed derived from it), and
  // the older RBDefense balance hooks are disabled. Scale its final values.
  root.RBC27.modifiers('ratings.matchSetup').add('gameplay/defense-defender', function (_, ctx) {
    var p = ctx.player;
    var accel = Number(p.gmlmy_accel), cap = Number(p.rbOffenseSpeedCap);
    var k = 1, c = 1;
    if (!p.gmloffense && isDB(p)) { k = tuning.dbAccel; c = tuning.dbAccel; }
    else if (p.gmloffense && isReceiver(p)) { k = tuning.wrAccel; c = tuning.wrAccel * tuning.wrCap; }
    if (k !== 1 && Number.isFinite(accel)) p.gmlmy_accel = accel * k;
    if (c !== 1 && Number.isFinite(cap)) p.rbOffenseSpeedCap = cap * c;
  });
  DC.burstOn = function () { return !!burstPlayer; };
  DC.releaseBurst = releaseBurst;
})(typeof window !== 'undefined' ? window : null);
