/*
 * RBC27 defense controls: everything about playing defense yourself, in one
 * small hub plus a file per topic (loaded right after this one, in order):
 *   defense-defender.js  your defender: acceleration, top speed, break on the
 *                        ball (burst), tackle reach/strength (tackling.js
 *                        modifiers), swipe force, DB/WR acceleration
 *   defense-touch.js     dive tackle and jump for the ball (double-tap), touch
 *                        feel (floating stick, stop on release, no pursuit)
 *   defense-coverage.js  coverage picker + disguise (native coverage buttons)
 *   defense-switch.js    SWITCH button / switching defenders
 *   aim-hold.js          throw where you aimed (your offense's release)
 *   defense-cpu.js       CPU side: stiff arms, Smart Heisman, blitz answer
 * This hub holds what they share (ball/carrier helpers, the bottom-left
 * corner layout, knob access) and the one per-frame tick: each topic adds its
 * step with DC.onFrame(fn), and steps run in load order.
 * Values: html5game/mod/tuning.js (RBC27Knobs.knob). The debug panel
 * (debug-overlay.js) only shows and edits them, and reads the counters
 * exported on RBC27DefenseControls.
 *
 * History: moved out of debug-overlay.js (Dec 2026), then split by topic.
 * With debug ON, CPU stiff arms are thinned for the live ball carrier exactly
 * as with debug off (the panel's sampler used to pass its own carrier pick).
 */
(function (root) {
  'use strict';
  if (!root || !root.document || root.RBC27DefenseControls || !root.RBC27Knobs) return;

  var ASSET_CONTROLLER = 0x69, ASSET_OFFENSE = 0x6c, ASSET_DEFENSE = 0x6d;
  var defense = root.RBDefense;

  // Values come from html5game/mod/tuning.js (shipped, or this device's
  // debug overrides); knob() adds the online values and difficulty scaling.
  var K = root.RBC27Knobs;
  var tuning = K.tuning, knob = K.knob;
  var enabled = K.debug; // only for debug log lines

  function wrap(obj, name, after) {
    var original = obj && obj[name];
    if (typeof original !== 'function') return;
    obj[name] = function () {
      var result = original.apply(this, arguments);
      return after.call(this, result, arguments);
    };
  }
  function isDB(p) { var r = Number(p && p.gmlposition); return r === 8 || r === 9; }
  function isReceiver(p) { var r = Number(p && p.gmlposition); return r === 3 || r === 4; }
  function liveDefense(cont) {
    return !!(defense && cont && defense.liveSnap && !defense.waitingForSelection &&
      typeof defense.playing === 'function' && defense.playing(cont));
  }
  function currentBall() {
    try { return defense && defense.ball ? defense.ball() : null; } catch (_) { return null; }
  }
  function ballInAir(ball) {
    return !!(ball && !ball.gmlis_dead && Number(ball.gmlstate) === 3 &&
      (!ball.gmlholder || ball.gmlholder === -4));
  }
  function liveCarrier(ball) {
    if (!ball || Number(ball.gmlstate) !== 5 || !ball.gmlholder || ball.gmlholder === -4) return null;
    try {
      var c = root.GetWithArray(ball.gmlholder)[0];
      return c && c.gmloffense && !c.gmldead ? c : null;
    } catch (_) { return null; }
  }
  function cpuHasBall(cont) {
    try { return !!(defense && cont && defense.opponent(cont)); } catch (_) { return false; }
  }
  function blitzerCount(cont) {
    var slots = cont && cont.rbDefenseBlitzSlots;
    return Array.isArray(slots) ? slots.length : 0;
  }
  // Head to Head match running? (returns the online bridge, or null)
  function onlineMatch() { return root.RBC27.online() ? root.RBC27H2HGameplay : null; }
  var OBJ_BUTTON = 0x14;
  function gml(name) { return typeof root[name] === 'function' ? root[name] : null; }
  // Bottom-left buttons (CALL COVERAGE, SWITCH) sit above the full-width
  // broadcast scorebugs (CW, ESPN, FOX...: the bottom ~40 GUI px) and clear of
  // the iPhone's Dynamic Island / notch, which is on the left or right edge in
  // landscape. The safe-area inset is measured once per layout in CSS px and
  // converted to GUI px; at least 24 GUI px in from the edge either way.
  var CORNER_ABOVE_SCOREBUG = 54, CORNER_MIN_X = 24;
  var safeProbe = null, safeCache = {key: '', left: 0};
  function cornerX() {
    try {
      var canvas = root.document.getElementById('canvas');
      var guiW = Number(root.display_get_gui_width());
      if (!canvas || !(guiW > 0)) return CORNER_MIN_X;
      var rect = canvas.getBoundingClientRect();
      var key = rect.left + ':' + rect.width + ':' + root.innerWidth + ':' + root.innerHeight;
      if (safeCache.key !== key) {
        if (!safeProbe) {
          safeProbe = root.document.createElement('div');
          safeProbe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
            'padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right)';
          root.document.body.appendChild(safeProbe);
        }
        var cs = root.getComputedStyle(safeProbe);
        // The island can be on either side; clear the larger inset, minus
        // whatever the canvas letterboxing already leaves.
        var inset = Math.max(parseFloat(cs.paddingLeft) || 0, parseFloat(cs.paddingRight) || 0);
        safeCache = {key: key, left: Math.max(0, inset - rect.left) * guiW / rect.width};
      }
      return Math.round(Math.max(CORNER_MIN_X, 8 + safeCache.left));
    } catch (_) { return CORNER_MIN_X; }
  }
  function cornerY(h) {
    var guiH = Number(root.display_get_gui_height && root.display_get_gui_height()) || 270;
    return Math.round(guiH - CORNER_ABOVE_SCOREBUG - h);
  }
  function list(asset) {
    try { return root.GetWithArray(root.YYASSET_REF(asset)) || []; } catch (_) { return []; }
  }

  // Once per animation frame: what gameplay needs every frame. Each topic
  // file adds its step; they run in load order (burst, coverage bar, switch,
  // then the CPU's stiff arms and call tracking during a live snap).
  var steps = [];
  var playStart = null;
  function tick() {
    var cont = list(ASSET_CONTROLLER)[0];
    var ballRef = root.global && root.global.gmlmaster_ball;
    var ball = null;
    try { ball = ballRef != null && ballRef !== -4 ? root.GetWithArray(ballRef)[0] : null; } catch (_) {}
    var snap = !!(defense && defense.liveSnap && cont && Number(cont.gmlstate) === 2);
    if (snap) { if (playStart === null) playStart = Date.now(); } else playStart = null;
    for (var i = 0; i < steps.length; i++) {
      try { steps[i](cont, ball, snap, playStart); } catch (_) {}
    }
  }
  function frame() {
    try { tick(); } catch (_) {}
    finally { root.requestAnimationFrame(frame); }
  }
  root.requestAnimationFrame(frame);

  // Topic files add their own exports here (tryDive, dives, burstOn,
  // blitzStats, tendencies, situation, ...).
  root.RBC27DefenseControls = {
    cpuHasBall: cpuHasBall, isDB: isDB, isReceiver: isReceiver,
    loaded: {},
    onFrame: function (fn) { steps.push(fn); },
    lib: {
      defense: defense, knob: knob, tuning: tuning, debug: enabled,
      ASSET_CONTROLLER: ASSET_CONTROLLER, ASSET_OFFENSE: ASSET_OFFENSE, ASSET_DEFENSE: ASSET_DEFENSE,
      OBJ_BUTTON: OBJ_BUTTON, wrap: wrap, isDB: isDB, isReceiver: isReceiver, list: list, gml: gml,
      onlineMatch: onlineMatch, liveDefense: liveDefense, currentBall: currentBall,
      ballInAir: ballInAir, liveCarrier: liveCarrier, cpuHasBall: cpuHasBall,
      blitzerCount: blitzerCount, cornerX: cornerX, cornerY: cornerY
    }
  };
})(typeof window !== 'undefined' ? window : null);
