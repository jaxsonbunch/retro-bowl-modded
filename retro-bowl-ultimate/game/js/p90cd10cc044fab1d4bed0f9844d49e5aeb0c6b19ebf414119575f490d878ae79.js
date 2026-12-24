/* RBC27 run defense: CPU defenders read YOUR runs quickly.
 *
 * Why runs were too strong (measured headless, straight-ahead handoffs with
 * no jukes; yards per carry Easy 27.4, Medium 13.7, Hard 7.6, Heisman 2.9):
 *  - Difficulty scales every CPU player's speed in gameplay-ratings.js
 *    (x0.75 Easy, x1 Medium, x1.25 Hard, x1.28 Heisman), CPU defenders
 *    included, but your back is never scaled.
 *  - Every CPU defender also waits out a "read the handoff" timer before he
 *    chases (defense-rework.js runRead: 7-22 frames by position, up to 18
 *    more for low stamina, up to 7 random). While waiting his force is
 *    capped at 0.40 and his speed bleeds 4% a frame. On Easy and Medium the
 *    front stood still for up to ~0.8 s while the back hit the hole.
 *
 * While the HUMAN team's RB or QB carries on a scrimmage play, this
 * shortens that read (a 'run.readDelay' modifier on defense-rework.js).
 * It used to also add speed to every CPU defender the moment you had the
 * ball (x1.6 Easy, x1.4 Medium), which made the whole defense visibly
 * change gear at the handoff; that was removed Dec 2026. Running is now
 * held in check by reads, pursuit angles (a 'run.interceptShare' modifier:
 * by difficulty, how much of a true intercept defenders take on your runs;
 * defense-rework.js owns the angle math), your line (blocking.js) and normal speed. On Easy the
 * CPU's x0.75 speed is eased back up to its real rating after the read.
 * CPU runs against you, passes, returns and online games are not touched.
 *
 * Shipped; its debug switch was retired Dec 7.
 */
(function (root) {
  'use strict';
  if (!root || root.__rbc27RunDefense) return;
  root.__rbc27RunDefense = true;

  // Per difficulty 1-4 (Easy, Medium, Hard, Heisman); index 0 unused.
  // read:  multiplier on the handoff read timer (1 = unchanged).
  // intercept: share of a true intercept angle defenders take on your
  //         runs (0 = the old short lead, 1 = full intercept). The old
  //         lead aims 7-12 frames ahead, so a back who beats the first
  //         man is usually gone; full intercept removed nearly every
  //         breakaway but dropped Medium to ~2-3 yds/carry. Heisman keeps
  //         the old lead because it already stops runs.
  // speed:  the most a CPU defender's speed may rise on your carries, as a
  //         share of his normal (difficulty-scaled) top speed. Easy runs
  //         every CPU player at x0.75 (gameplay-ratings.js teamBuff), so
  //         x1/0.75 lifts him back to exactly his real rating, never above
  //         it. Ramped in over RAMP frames so the defense never changes gear.
  var TABLE = {
    read:  [1, 0.1, 0.15, 0.75, 1],
    speed: [1, 1 / 0.75, 1, 1, 1],
    intercept: [0, 0.7, 0.5, 0.35, 0]
  };
  var RAMP = 60;
  var stats = {reads: 0};

  function overrides() {
    var o = root.__rbOverrides;            // headless measurement only
    return o && typeof o === 'object' ? o : null;
  }
  function on() {
    var o = overrides();
    if (o && typeof o.on === 'boolean') return o.on;
    return true;
  }
  function level(cont) { return root.RBC27Difficulty.rows(cont); }
  function value(name, cont) {
    var o = overrides(), t = (o && o[name]) || TABLE[name];
    return Number(t[level(cont)]);
  }
  function online() { return root.RBC27.online(); }
  function resolve(id) {
    try { return id != null && id !== -4 ? root.GetWithArray(id)[0] : null; } catch (_) { return null; }
  }
  // CPU defender (not the one you control) while your RB or QB carries
  // on a live scrimmage play.
  function humanRun(p, cont, ball) {
    if (!p || p.gmloffense || p.gmldead || !cont || !ball) return null;
    if (Number(cont.gmlstate) !== 2 || Number(cont.gmlkicking) !== 0) return null;
    if (Number(cont.gmlpossession) !== Number(cont.gmlhuman_team)) return null;
    if (Number(ball.gmlstate) !== 5 || ball.gmlis_dead) return null;
    var carrier = resolve(ball.gmlholder);
    if (!carrier || !carrier.gmloffense || carrier.gmldead) return null;
    var pos = Number(carrier.gmlposition);
    if (pos !== 1 && pos !== 2) return null;
    var defense = root.RBDefense;
    if (defense && defense.selected === p && defense.liveSnap) return null;
    return carrier;
  }

  // The read timer is owned by defense-rework.js (runRead); adjust it
  // through its modifier rather than wrapping the pursuit step.
  if (root.RBC27) root.RBC27.modifiers('run.readDelay').add('yourRuns', function (delay, ctx) {
    var p = ctx.player, cont = ctx.cont, ball = ctx.ball;
    if (!on() || online() || !humanRun(p, cont, ball)) return delay;
    stats.reads++;
    return Number(delay) * value('read', cont);
  });
  // Intercept angles on your runs: how much of a true intercept defenders
  // take (defense-rework.js owns the angle math and the leverage rule; this
  // only picks the share by difficulty). Smarter, not faster.
  if (root.RBC27) root.RBC27.modifiers('run.interceptShare').add('yourRunsIntercept', function (share, ctx) {
    var p = ctx.player, cont = ctx.cont, c = ctx.carrier;
    if (!on() || online() || !ctx.run || !p || !c || p.gmloffense) return share;
    if (Number(cont && cont.gmlpossession) !== Number(cont && cont.gmlhuman_team)) return share;
    var pos = Number(c.gmlposition);
    if (pos !== 1 && pos !== 2) return share;
    return value('intercept', cont);
  });

  // Real speed on your runs (Easy only by default), eased in after the read.
  if (root.RBC27) root.RBC27.modifiers('run.pursuit').add('yourRunsRealSpeed', function (_, ctx) {
    var p = ctx.player, cont = ctx.cont, ball = ctx.ball;
    if (!on() || online() || !humanRun(p, cont, ball)) return;
    var f = value('speed', cont), read = p.rbRunRead;
    if (!(f > 1) || !read || read.frames < read.delay) return;
    if (Number(p.gmlposition) === 6 || Number(p.rbTackleBrakeFrames) > 0 ||
        (p.gmltackling && p.gmltackling !== -4) || !(Number(p.gmljforce) > 0.2)) return;
    read.rbRealSpeedFrames = (read.rbRealSpeedFrames || 0) + 1;
    var share = Math.min(1, read.rbRealSpeedFrames / RAMP);
    var vx = Number(p.hspeed) || 0, vy = Number(p.vspeed) || 0;
    var speed = Math.hypot(vx, vy), accel = Number(p.gmlmy_accel) || 0;
    if (speed <= 0.25 || accel <= 0) return;
    // Extra push along his heading; with the engine's x0.94 drag his top
    // speed rises by about (f - 1) x share. Never steers him.
    var extra = accel * (f - 1) * share * Math.min(1, Number(p.gmljforce));
    p.hspeed = vx + vx / speed * extra;
    p.vspeed = vy + vy / speed * extra;
  });
  root.RBC27RunDefense = { table: TABLE, on: on, stats: stats };
})(typeof window !== 'undefined' ? window : null);
