/*
 * Android browser, installed game / WebView and iPhone/iPad. The staged
 * VSYNC helper avoids duplicate frames but caps a 20 Hz display at 20
 * simulation steps per second. A slow renderer must not slow down plays.
 * Give both runners one elapsed-time clock. Leave loading, input processing,
 * host selection and the browser's own RAF functions alone.
 */
(function (root) {
  'use strict';
  var mode = root?.RBC27PerfMode;
  if (!mode || !(mode.appleMobile || mode.android) || !root.RBC27 ||
      root.__RBC27WebFramePacing || typeof root.requestAnimationFrame !== 'function' ||
      typeof root.cancelAnimationFrame !== 'function' ||
      typeof root._EE3 !== 'function' || typeof root._9E3 !== 'function' ||
      typeof root._7E3 !== 'function') return;

  // Recognize both versions before installing hooks. The staged runner
  // already counts gameFrames and replaces the _7E3 scheduler in _EE3.
  var source = Function.prototype.toString.call(root._EE3);
  var staged = typeof root.rbc27AndroidRequestFrame === 'function' &&
    source.includes('rbc27AndroidRequestFrame();') && source.includes('__RBC27Perf.gameFrames++');
  if (!source.includes('__D3 + 1000 / _Q93') || (!staged && !source.includes('window._7E3(_9E3)')) ||
      !source.includes('_7F3()') || typeof root._7F3 !== 'function' ||
      !Function.prototype.toString.call(root._7F3).includes('if (_mM)')) return;

  var owner = 'platform/mobile-frame-pacing', nativeStep = root._EE3;
  var running = false, pending = null, last = null, remainder = 0, rate = 0;
  var perf = root.__RBC27Perf = {vsyncFrames:0, gameFrames:0, capFps:60};
  var extra = 0, resets = 0;
  function hidden() { return root.document.hidden || root.document.visibilityState === 'hidden'; }
  function request() {
    if (running && pending === null && !hidden())
      pending = root.requestAnimationFrame(frame);
  }
  function reset() {
    last = null;
    remainder = 0;
    mode.resetSamples();
    if (pending !== null) root.cancelAnimationFrame(pending);
    pending = null;
  }
  function resume() { reset(); request(); }
  function frame(now) {
    pending = null;
    if (hidden()) { reset(); return; }
    request();
    if (!Number.isFinite(now)) now = root.performance.now();
    perf.vsyncFrames++;
    var speed = root._v3 ? root._x3._y3() : root._t3?._u3();
    var hz = speed > 0 && Number.isFinite(speed) ? Math.min(60, speed) : 60;
    var interval = 1000 / hz, elapsed = now - last;
    if (last !== null && elapsed > 0 && !root._Wz2) mode.sampleFrame(elapsed);
    var sustained = mode.reducedEffects();
    if (last === null || elapsed < 0 || elapsed > (sustained ? 180 : 120) || rate !== hz) {
      // Discard suspended time in both our accumulator and the runner's
      // real-time alarms. Never fast-forward a play on return from Settings.
      resets++;
      rate = perf.capFps = hz;
      remainder = interval;
      root._ZD3 = root.g_pBuiltIn._n_2 = Date.now();
    } else {
      if (!elapsed) return;
      remainder += elapsed;
    }
    last = now;
    // Allow a little timestamp rounding at 60/120 Hz. Discard any backlog
    // beyond this callback's work limit, keeping the fractional remainder.
    var due = Math.floor(remainder / interval + 0.125);
    if (due < 1) return;
    remainder -= due * interval;
    // At 15/20/24/30 Hz run up to 4/3/3/2 steps but draw just once.
    // Avoid a feedback loop if JS itself has used most of a frame, or
    // after an isolated long stall. Never carry skipped work forward.
    var limit = Math.min(due, elapsed > 80 && !sustained ? 2 : 4);
    var deadline = limit > 2 && root.performance ? root.performance.now() + elapsed * 0.85 : Infinity;
    var room = root._t3;
    step();
    if (limit > 1) {
      // Draw first so Draw GUI sees press/release edges. Further steps
      // still process native input, physics, timers and replay state.
      var draw = root._mM;
      root._mM = false;
      try {
        for (var i = 1; i < limit; i++) {
          if (root._Wz2 || root._t3 !== room || hidden()) break;
          if (i >= 2 && deadline !== Infinity && root.performance.now() >= deadline) break;
          extra++;
          step();
        }
      } finally { root._mM = draw; }
    }
  }
  function step() {
    // Reset the old deadline. In the loose runner this also selects the
    // direct _7E3 branch, so it never queues a second timer.
    root.__D3 = Date.now() - 1000 / perf.capFps;
    if (!staged && !root._Wz2) perf.gameFrames++;
    nativeStep.call(root);
  }
  var scheduler = staged ? 'window.rbc27AndroidRequestFrame' : 'window._7E3';
  root.RBC27.hook(scheduler, owner, function (nativeRequest) {
    return function (callback) {
      if (running && (staged || callback === root._9E3)) return;
      return nativeRequest.apply(this, arguments);
    };
  });
  root.RBC27.hook('window._EE3', owner, function () {
    // The final outstanding loading callback also enters here. It must
    // never start a second stream of steps.
    return function () {
      if (!running) { running = true; request(); }
    };
  });
  root.document.addEventListener('visibilitychange', resume);
  root.addEventListener('pagehide', reset);
  root.addEventListener('pageshow', resume);
  root.addEventListener('focus', resume);
  root.__RBC27WebFramePacing = {
    enabled:true, version:'mobile-fixed-step-v2', staged:staged,
    status:function () {
      return {enabled:true, pending:pending !== null, capFps:perf.capFps,
        vsyncFrames:perf.vsyncFrames, gameFrames:perf.gameFrames, extraSteps:extra, resets:resets};
    }
  };
})(typeof window !== 'undefined' ? window : null);
