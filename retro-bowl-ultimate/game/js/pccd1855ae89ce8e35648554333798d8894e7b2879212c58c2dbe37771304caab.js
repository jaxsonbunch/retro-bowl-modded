/*
 * RBC27 screen wake lock: ask iOS/iPadOS to keep the screen awake while
 * the web game is visible. This is a best-effort platform request, not a
 * background execution guarantee; iOS can deny or revoke it at any time.
 *
 * Owns: nothing (no engine hooks).
 * Uses: browser visibility, page lifecycle and input events.
 * Online: both; local screen protection only, never changes the simulation.
 * Debug toggle: screenWakeLock (shipped off while being tested).
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27ScreenWakeLock) return;
  var RBC27 = root.RBC27, doc = root.document, nav = root.navigator;
  RBC27.knobs('New features (test)', [
    {key: 'screenWakeLock', label: 'Screen wake lock (iOS)', toggle: true, on: false}
  ]);
  RBC27.feature({id: 'screenWakeLock', area: 'platform', name: 'Screen wake lock',
    default: false, online: 'both'});

  var ua = nav && nav.userAgent || '';
  var ios = /iPhone|iPad|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && Number(nav.maxTouchPoints) > 1);
  var supported = !!(doc && ios && !/RBC27App/.test(ua) &&
    !(root.Capacitor && typeof root.Capacitor.isNativePlatform === 'function' &&
      root.Capacitor.isNativePlatform()) &&
    nav.wakeLock && typeof nav.wakeLock.request === 'function');
  var lock = null, requesting = false, pageActive = true, generation = 0;
  var retryAt = 0, RETRY_DELAY = 30000;

  function wanted() {
    return supported && pageActive && doc.visibilityState === 'visible' &&
      RBC27.on('screenWakeLock');
  }

  function release(sentinel) {
    if (!sentinel || sentinel.released) return Promise.resolve();
    try { return Promise.resolve(sentinel.release()).catch(function () {}); }
    catch (_) { return Promise.resolve(); }
  }

  function stop() {
    generation++;
    retryAt = 0;
    var old = lock;
    lock = null;
    release(old);
  }

  function sync() {
    if (!wanted()) { stop(); return; }
    if (lock && lock.released) lock = null;
    if (lock || requesting || Date.now() < retryAt) return;

    requesting = true;
    var attempt = generation, request;
    function failed() {
      requesting = false;
      // The browser may refuse a lock in Low Power Mode. Do not hammer the API.
      if (attempt === generation) retryAt = Date.now() + RETRY_DELAY;
      else if (wanted()) sync();
    }
    try {
      // Call in the input event itself where possible, for gesture-gated browsers.
      request = nav.wakeLock.request('screen');
    } catch (_) { failed(); return; }
    Promise.resolve(request).then(function (sentinel) {
      if (attempt !== generation || !wanted()) {
        // The request completed after the page hid or the toggle was disabled.
        // Never retain a stale lock; finish releasing it before trying again.
        release(sentinel).then(function () {
          requesting = false;
          if (wanted()) sync();
        });
        return;
      }
      requesting = false;
      if (!sentinel || sentinel.released) {
        retryAt = Date.now() + RETRY_DELAY;
        return;
      }
      lock = sentinel;
      sentinel.addEventListener('release', function () {
        if (lock !== sentinel) return;
        lock = null;
        // OS revocation (battery, power saver, etc.) is not a signal to spin.
        if (wanted()) retryAt = Date.now() + RETRY_DELAY;
      });
    }, failed);
  }

  root.RBC27ScreenWakeLock = {
    supported: supported,
    active: function () { return !!(lock && !lock.released); }
  };
  if (!supported) return;

  doc.addEventListener('visibilitychange', sync);
  root.addEventListener('pagehide', function () { pageActive = false; stop(); });
  root.addEventListener('pageshow', function () { pageActive = true; sync(); });
  root.addEventListener('focus', sync);
  root.addEventListener('load', sync);
  ['pointerup', 'touchend', 'keydown'].forEach(function (type) {
    root.addEventListener(type, sync, {capture: true, passive: true});
  });
  // Reconcile after the debug controls have applied an on/off change,
  // including controls that stop propagation. No recurring timer.
  ['change', 'click'].forEach(function (type) {
    root.addEventListener(type, function () { root.setTimeout(sync, 0); },
      {capture: true, passive: true});
  });
  sync();
})(typeof window !== 'undefined' ? window : null);
