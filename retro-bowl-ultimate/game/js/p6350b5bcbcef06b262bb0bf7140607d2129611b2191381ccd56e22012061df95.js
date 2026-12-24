/*
 * RBC27 Perf Mode: the one owner of the PERFORMANCE player setting and of how
 * many pixels the game draws. Other files ask RBC27PerfMode; none read the
 * stored setting themselves.
 *
 *   RBC27PerfMode.on()                 is Perf Mode on?
 *   RBC27PerfMode.set(on)              the player's choice (Options > GAME DAY)
 *   RBC27PerfMode.renderDpr(dpr, cssHeight, guiHeight, gameplay)
 *                                      device pixel ratio to draw at (index.html
 *                                      display script calls it for every layout)
 *   RBC27PerfMode.afterCrash()         crash-report.js calls it when the last
 *                                      session crashed; true = just switched on
 *   RBC27PerfMode.autoOn               switched on by a crash at this launch
 *   RBC27PerfMode.onChange(fn)         fn() after the setting or render cap changes
 *   RBC27PerfMode.sampleFrame(ms)      elapsed display time from the mobile clock
 *   RBC27PerfMode.reducedEffects()     sustained slow frames in this match
 *
 * Why draw fewer pixels: the game is 480x270 pixel art, so its gameplay
 * GUI is 270 game pixels tall. A 3x iPhone drew it at its full 2556x1179,
 * about 4.4 screen pixels for every game pixel, and every one of those pixels
 * is filled (and lit, and rained on) each frame. Past 2-3 screen pixels per game pixel the
 * extra pixels only repeat the same art, so:
 *   normal     at most 3 screen pixels per game pixel (looks the same)
 *   Perf Mode  at most 2 (still the same art; motion moves in half-pixel
 *              steps instead of thirds)
 * The canvas is stretched to the screen with nearest-neighbour sampling
 * (index.html), so the art stays sharp. Both numbers are debug knobs.
 *
 * All mobile devices and desktop Perf Mode disable preserveDrawingBuffer
 * so the browser can swap frames instead of copying one every frame. The
 * game redraws the whole screen each frame and never reads it back. That
 * part is set before the game starts, so it applies from the next launch.
 *
 * After a crash (crash-report.js) Perf Mode turns itself on, and the crash
 * popup says so. If the player turns it off after that, it is never turned
 * on automatically again on this device.
 *
 * Loaded in <head> before crash-report.js. The index.html display script
 * (after core.js) declares the debug knobs and calls beforeInit().
 *
 * The storage key is the old Low Power key, so players who had Low Power
 * on keep Perf Mode on.
 */
(function (root) {
  'use strict';
  if (!root || root.RBC27PerfMode) return;

  var KEY = 'rbc27-low-power';     // '1' = on
  var AUTO = 'rbc27-perf-auto';    // 'on' = a crash turned it on, 'declined' = player turned it back off
  var NORMAL_SCALE = 3, PERF_SCALE = 2;
  var nav = root.navigator || {};
  var appleMobile = /iPhone|iPad|iPod/i.test(nav.userAgent) ||
    (/Macintosh/i.test(nav.userAgent) && nav.maxTouchPoints > 1);
  var android = /Android/i.test(nav.userAgent);
  var mobile = android || appleMobile;
  // Start conservatively on modest Android hardware. Unknown values are
  // common on WebView, so also measure the actual display on every phone.
  var initialCap = android && ((nav.deviceMemory > 0 && nav.deviceMemory <= 4) ||
    (nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 4)) ? 2 : Infinity;
  var inMatch = false, cap = initialCap, reduced = false;
  var frames = 0, duration = 0, good = 0, recoveryWindows = 4;

  function read(k) { try { return root.localStorage.getItem(k); } catch (_) { return null; } }
  function write(k, v) {
    try { if (v == null) root.localStorage.removeItem(k); else root.localStorage.setItem(k, v); } catch (_) {}
  }

  var enabled = read(KEY) === '1';
  var listeners = [];
  // Retire obsolete mode storage without touching any other player settings.
  write('rbc27-compatibility', null);
  write('rbc27-compat-crashes', null);
  function notify() {
    listeners.slice().forEach(function (fn) { try { fn(enabled); } catch (_) {} });
  }

  function on() { return enabled; }
  function store(v) {
    enabled = !!v;
    write(KEY, enabled ? '1' : '0');
    notify();
  }
  // The player's own choice.
  function set(v) {
    v = !!v;
    if (!v && enabled && read(AUTO) === 'on') write(AUTO, 'declined');
    else if (v) write(AUTO, null);
    store(v);
  }
  function afterCrash() {
    if (enabled || read(AUTO) === 'declined') return false;
    write(AUTO, 'on');
    store(true);
    api.autoOn = true;
    return true;
  }

  function knob(key, base) {
    var K = root.RBC27Knobs, v = K && K.tuning ? Number(K.tuning[key]) : NaN;
    return Number.isFinite(v) && v > 0 ? v : base;
  }
  function scale() {
    return enabled ? knob('perfModeScale', PERF_SCALE) : knob('perfNormalScale', NORMAL_SCALE);
  }
  // Never write adaptive limits to storage or change the player's options.
  // One slow window can lower detail. Require six seconds of headroom to
  // raise it, then wait longer between probes on borderline hardware.
  function resetSamples() { frames = duration = good = 0; }
  function sampleFrame(ms) {
    if (!mobile || !inMatch || !(ms > 0) || ms > 500) return;
    frames++;
    duration += Math.min(ms, 150);
    if (duration < 1500) return;
    var fps = frames * 1000 / duration;
    frames = duration = 0;
    var previous = Math.min(cap, scale());
    if (fps < 43) {
      reduced = true;
      cap = Math.min(cap, fps < 29 ? 1 : 2);
      good = 0;
    } else if (fps >= 55 && cap !== Infinity) {
      if (++good >= recoveryWindows) {
        good = 0;
        cap = cap === 1 ? 2 : Infinity;
        reduced = false;
        recoveryWindows = Math.min(20, recoveryWindows * 2);
      }
    } else good = 0;
    if (previous !== Math.min(cap, scale())) notify();
  }
  function reducedEffects() { return inMatch && reduced; }

  // Highest pixel ratio that still gives `scale()` screen pixels per game
  // pixel. Never above the device's own ratio; may go below 1 on large
  // screens (a 1080p monitor in Perf Mode draws 960x540).
  function renderDpr(deviceDpr, cssHeight, guiHeight, gameplay) {
    if (mobile && inMatch !== !!gameplay) {
      inMatch = !!gameplay;
      resetSamples();
      cap = initialCap;
      reduced = false;
      recoveryWindows = 4;
    }
    var dpr = Number(deviceDpr) || 1;
    if (!(cssHeight > 0) || !(guiHeight > 0)) return dpr;
    var target = inMatch ? Math.min(cap, scale()) : scale();
    return Math.min(dpr, target * guiHeight / cssHeight);
  }

  // GameMaker redraws the full screen. Mobile never needs a retained copy,
  // independent of the player's resolution preference.
  function beforeInit(game) {
    if ((mobile || enabled) && game && game.Options && game.Options.WebGLPreserveDrawingBuffer)
      game.Options.WebGLPreserveDrawingBuffer = 0;
  }

  function declareKnobs() {
    if (!root.RBC27 || api.knobsDeclared) return;
    api.knobsDeclared = true;
    root.RBC27.knobs('Render', [
      {key: 'perfNormalScale', label: 'Render: screen px per game px, normal (next screen; 5 = full res)',
        min: 1, max: 5, step: 0.5, base: NORMAL_SCALE, plain: true},
      {key: 'perfModeScale', label: 'Render: screen px per game px, PERFORMANCE on (next screen)',
        min: 1, max: 4, step: 0.5, base: PERF_SCALE, plain: true}
    ]);
  }

  var api = root.RBC27PerfMode = {
    on: on, set: set, afterCrash: afterCrash, autoOn: false,
    renderDpr: renderDpr, scale: scale, beforeInit: beforeInit, appleMobile: appleMobile, android: android,
    sampleFrame: sampleFrame, resetSamples: resetSamples, reducedEffects: reducedEffects,
    declareKnobs: declareKnobs, knobsDeclared: false,
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); },
    NORMAL_SCALE: NORMAL_SCALE, PERF_SCALE: PERF_SCALE
  };
})(typeof window !== 'undefined' ? window : null);
