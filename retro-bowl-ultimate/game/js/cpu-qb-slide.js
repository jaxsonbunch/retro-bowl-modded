/*
 * The CPU's quarterback dives like any other runner. The game turns a
 * quarterback's dive past the line into a feet-first slide; you can't call
 * that yourself, so the CPU doesn't get it either.
 */
(function (root) {
  'use strict';
  const R = root.RBC27;
  if (!R?.hook) return;
  const DIVE = 5;
  R.hook('s_set_anim', 'cpu-qb-slide', native => function (inst, other, anim) {
    const c = Number(anim) === DIVE && inst?.gmloffense && R.controller();
    const cpu = c && !R.online() && !R.bothHuman() && !root.RBC27Online?.busy &&
      Number(c.gmlpossession) !== Number(c.gmlhuman_team);
    // Well behind the line the same dive is a kneel-down, which stays.
    const past = cpu && (inst.x - Number(c.gmlx_scrim)) * Number(c.gmldrivedir) >= -30;
    if (!past || (Number(inst.gmlposition) !== 1 && !inst.gmlqb_rushing)) return native.apply(this, arguments);
    const {gmlposition, gmlqb_rushing} = inst;
    inst.gmlposition = 2;
    inst.gmlqb_rushing = false;
    try { return native.apply(this, arguments); }
    finally {
      inst.gmlposition = gmlposition;
      inst.gmlqb_rushing = gmlqb_rushing;
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
