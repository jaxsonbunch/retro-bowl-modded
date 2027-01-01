/*
 * The CPU's quarterback only does what yours can.
 * He dives like any other runner. The game turns a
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

  // He can't walk forward with the ball either; your quarterback can't. In
  // throwing stance he only holds or gives ground, and once he takes off he
  // runs like a runner instead of strolling in the walk animation.
  const walking = p => String(root.sprite_get_name?.(p.sprite_index) || '').startsWith('spr_qb_walk');
  const cpuMatch = c => c && !R.online() && !R.bothHuman() && !root.RBC27Online?.busy &&
    Number(c.gmlpossession) !== Number(c.gmlhuman_team);
  let held = null;
  function holdGround() {
    const c = R.controller?.(), ball = c && Number(c.gmlstate) === 2 && root.RBDefense?.ball?.();
    const state = ball ? Number(ball.gmlstate) : -1;
    const qb = cpuMatch(c) && (state === 1 || state === 2 || state === 5) &&
      ball.gmlholder && ball.gmlholder !== -4 && root.GetWithArray(ball.gmlholder)?.[0];
    if (!qb || !qb.gmloffense || Number(qb.gmlposition) !== 1) { held = null; return; }
    if (state === 5) {
      held = null;
      if (Number(qb.gmlanim) === 2 && walking(qb)) root.gml_Script_s_set_anim(qb, c, 2);
      return;
    }
    const dir = Number(c.gmldrivedir), play = c.gmlplaystart_time;
    if (!held || held.id !== qb.id || held.play !== play) held = {id: qb.id, play, x: qb.x};
    else if ((qb.x - held.x) * dir > 0) {
      qb.x = held.x;
      if ((Number(qb.hspeed) || 0) * dir > 0) qb.hspeed = 0;
    } else held.x = qb.x;
  }
  const loop = () => {
    try { holdGround(); } catch (error) { held = null; console.warn('cpu qb', error); }
    root.requestAnimationFrame?.(loop);
  };
  root.requestAnimationFrame?.(loop);
})(typeof window !== 'undefined' ? window : globalThis);
