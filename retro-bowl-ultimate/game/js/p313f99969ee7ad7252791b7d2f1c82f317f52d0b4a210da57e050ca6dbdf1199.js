/* RBC27: sort player bodies by field Y after each native End Step. */
(function (root) {
  'use strict';
  var game = root.JSON_game;
  var objects = game && game.GMObjects;
  if (!Array.isArray(objects)) {
    console.warn('[RBC27 depth] GameMaker object registry unavailable.');
    return;
  }
  var player = objects.find(function (o) { return o && o.pName === 'obj_player'; });
  if (!player || typeof player.StepEndEvent !== 'function') {
    console.warn('[RBC27 depth] Player End Step handler unavailable.');
    return;
  }
  if (player.rbYDepthFixed) return;
  var nativeEndStep = player.StepEndEvent;
  player.StepEndEvent = function (inst, other) {
    var result = nativeEndStep.apply(this, arguments);
    if (inst && Number.isFinite(Number(inst.y))) {
      // GameMaker draws lower depth values in front. On-field Y grows downward.
      // Preserve the tiny original per-player tie-breaker at identical Y.
      inst.depth = -Number(inst.y) * 10 +
        (Number(inst.gmlrandyards) || 0) * 0.1;
    }
    return result;
  };
  player.rbYDepthFixed = true;
  console.info('[RBC27 depth] Player Y sorting restored for both teams.');
})(typeof window !== 'undefined' ? window : null);
