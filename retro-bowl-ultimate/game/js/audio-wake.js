/*
 * A game opened while the phone or tab is muted can leave its sound asleep for
 * good: the browser suspends it and nothing wakes it again. Wake it on any tap
 * or key, and whenever the game comes back to the front.
 */
(function (root) {
  'use strict';
  function wake() {
    const ctx = root.g_WebAudioContext;
    if (!ctx || ctx.state === 'running' || ctx.state === 'closed' || root.document.hidden) return;
    Promise.resolve(ctx.resume()).catch(() => {});
  }
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'focus', 'pageshow'])
    root.addEventListener(type, wake, {capture: true, passive: true});
  root.document.addEventListener('visibilitychange', wake);
  root.navigator.mediaDevices?.addEventListener?.('devicechange', wake);
})(window);
