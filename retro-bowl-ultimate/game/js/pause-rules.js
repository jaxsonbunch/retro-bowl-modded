/*
 * No pausing to break up a play: not while a pass is in the air, and not by the
 * defense while the ball is live.
 */
(function (root) {
  'use strict';
  const R = root.RBC27;
  if (!R?.hook) return;
  R.hook('s_pause_is_available', 'gameplay/no-midplay-pause', function (native) {
    return function (c) {
      const state = Number(c?.gmlstate) === 2 ? Number(root.RBDefense?.ball?.()?.gmlstate) : -1;
      const defending = !R.online() && root.RBDefense?.playing?.(c);
      if (state === 3 || (defending && [1, 2, 5].includes(state))) return false;
      return native.apply(this, arguments);
    };
  });
})(window);
