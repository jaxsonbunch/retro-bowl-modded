/*
 * RBC27 aimHold: your pass is thrown where you last aimed, not where the
 * finger lifted. Shares the defense-controls.js helpers for the match
 * controller and the online check.
 * Split out of defense-controls.js by topic (Dec 2026 cleanup); code unchanged.
 */
(function (root) {
  'use strict';
  var DC = root && root.RBC27DefenseControls;
  if (!DC || !DC.lib || DC.loaded['aim']) return;
  DC.loaded['aim'] = true;
  var lib = DC.lib, defense = lib.defense, knob = lib.knob, tuning = lib.tuning, enabled = lib.debug;
  var list = lib.list, onlineMatch = lib.onlineMatch, liveDefense = lib.liveDefense,
    currentBall = lib.currentBall, ballInAir = lib.ballInAir, liveCarrier = lib.liveCarrier,
    cpuHasBall = lib.cpuHasBall, blitzerCount = lib.blitzerCount, gml = lib.gml;
  var ASSET_CONTROLLER = lib.ASSET_CONTROLLER, ASSET_OFFENSE = lib.ASSET_OFFENSE, ASSET_DEFENSE = lib.ASSET_DEFENSE;

  // ---- Throw where you aimed (aimHold). On the release frame the native pass
  // code (s_update_ball) does two things that can turn a forward pass into
  // a QB run:
  // 1. It re-measures the drag from where the finger LIFTED, not the last
  //    point you held (which drew the aim). A pass needs a 20 GUI px drag;
  //    a short pass sits just above that, and a finger rolling forward on
  //    release drops it under 20, which the native code reads as "run".
  // 2. On a quick flick the finger can lift on the first frame of aiming,
  //    before the native code has set any aim. The release then uses the
  //    ball's leftover direction and speed from earlier.
  // With this on, the release uses the last point you held, and a flick
  // first gets one aiming frame from where it lifted. Pulling back to the
  // start (under 20 px) while still holding still runs, as in the original.
  var lastAim = null;
  var updateBallBeforeAim = root.gml_Script_s_update_ball;
  if (typeof updateBallBeforeAim === 'function') {
    root.gml_Script_s_update_ball = function (ball, other) {
      if(root.RBC27.modifiers('ball.input').apply(false,{ball:ball,other:other}))return;
      var g = root.global;
      if (!ball || !g || g.gmlgamepad || ball.rbVirtualPassInput || onlineMatch() ||
          (defense && defense.playing && defense.playing(list(ASSET_CONTROLLER)[0])))
        return updateBallBeforeAim.apply(this, arguments);
      var st = Number(ball.gmlstate), held = root.mouse_check_button(1);
      if (st !== 2) lastAim = null;
      var result;
      if (st === 2 && !held) {
        var mx = root.device_mouse_x_to_gui, my = root.device_mouse_y_to_gui;
        var mb = root.mouse_check_button, dmb = root.device_mouse_check_button;
        try {
          if (!lastAim || lastAim.ball !== ball) {
            // Flick: one aiming frame at the lift point, then release.
            root.mouse_check_button = function (b) { return b === 1 ? true : mb.apply(this, arguments); };
            root.device_mouse_check_button = function (d, b) { return d === 0 && b === 1 ? true : dmb.apply(this, arguments); };
            updateBallBeforeAim.apply(this, arguments);
            root.mouse_check_button = mb; root.device_mouse_check_button = dmb;
            if (enabled) defense && defense.debug && defense.debug('aimHold: flick aimed at lift point');
          } else {
            var ax = lastAim.x, ay = lastAim.y;
            root.device_mouse_x_to_gui = function (d) { return d === 0 ? ax : mx.apply(this, arguments); };
            root.device_mouse_y_to_gui = function (d) { return d === 0 ? ay : my.apply(this, arguments); };
          }
          result = updateBallBeforeAim.apply(this, arguments);
        } finally {
          root.device_mouse_x_to_gui = mx; root.device_mouse_y_to_gui = my;
          root.mouse_check_button = mb; root.device_mouse_check_button = dmb;
        }
        lastAim = null;
        return result;
      }
      result = updateBallBeforeAim.apply(this, arguments);
      // Only a frame that STARTED in the aiming state ran the native aim
      // code (the frame that enters it does not), so only that one counts.
      if (st === 2 && Number(ball.gmlstate) === 2 && held)
        lastAim = {ball: ball, x: Number(root.device_mouse_x_to_gui(0)), y: Number(root.device_mouse_y_to_gui(0))};
      return result;
    };
  }
})(typeof window !== 'undefined' ? window : null);
