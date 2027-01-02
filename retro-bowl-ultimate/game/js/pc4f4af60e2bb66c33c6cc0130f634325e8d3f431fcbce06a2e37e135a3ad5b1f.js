/*
 * RBC27 passing: the one owner of what happens when the QB lets go of the ball.
 *
 * Owns one compiled script (RBC27.hook, see html5game/mod/core.js):
 *   s_throw_ball   Layers, in the order they run:
 *     1. count the throw (RBC27Passing.throwCount(), used by once-per-pass
 *        rolls such as the wet ball and crowd-noise drops)
 *     2. accuracy: release skill x0.92 (lob x0.75 more), a manual misthrow
 *        chance from the QB's rating (double for lobs), reset the tipped-ball budget for the new pass
 *     3. 'pass.prepare' modifiers, before the native launch (gameplay-ratings:
 *        rated throw range, lob arc, locked aim point)
 *     4. native s_throw_ball
 *     5. 'pass.released' modifiers, after the launch (stadium-pulse: visiting
 *        offense misthrow)
 * To change how passing works, change this file. To make something else
 * affect a pass, add a modifier instead of wrapping s_throw_ball:
 *   RBC27.modifiers('pass.released').add('myThing', function (result, ctx) {
 *     // ctx.ball, ctx.other; ctx.ball.gmldirec is the launch direction
 *   });
 * The core refuses a second owner of s_throw_ball.
 *
 * Moved here unchanged (Dec 2026 cleanup) from gameplay-balance-2026.js
 * (accuracy), gameplay-ratings.js (range, now a modifier), stadium-pulse.js
 * (now a modifier) and the throw counters in stadium-pulse.js and weather.js.
 *
 * Also owns RBDefense.passAccuracyTarget, the CPU QB's clean-throw chance:
 *   1. native target (59-88% by QB rating) x0.92, kept in 1-99% (moved
 *      unchanged from gameplay-balance-2026.js)
 *   2. 'pass.cpuAccuracy' modifiers (stadium-pulse: CPU visiting QB in a
 *      loud road stadium), ctx = {rating}
 *
 * Online: shared gameplay with no debug knobs; it runs the same on the host.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27Passing || !root.RBGameplayRatings) return;
  var RBC27 = root.RBC27, OWNER = 'gameplay/passing';
  var ratings = root.RBGameplayRatings;
  var prepare = RBC27.modifiers('pass.prepare');
  var released = RBC27.modifiers('pass.released');
  var cpuAccuracy = RBC27.modifiers('pass.cpuAccuracy');
  var throws = 0;

  function controller() { return RBC27.controller(); }
  function playerIsCPU(p, c) { return ratings.playerIsCPU(p, c || controller()); }

  // 0.5% for a 10 QB, 4% for a 5, 6.8% for a 1; double for a lob.
  function misthrowChance(skill, lob) {
    var s = Number.isFinite(skill) ? Math.max(1, Math.min(10, skill)) : 5;
    return (0.005 + (10 - s) * 0.007) * (lob ? 2 : 1);
  }
  // Your own bullets get there a little sooner, on a flatter line.
  var BULLET_PACE = 1.08;

  // From gameplay-balance-2026.js, unchanged except for the inner call.
  function accuracy(previous) {
    return function (b,other) {
      var qb=null, held=b && b.gmlholder;
      try {
        var a=root.GetWithArray(held);
        qb=a&&a[0];
      } catch (_) {}
      if (!qb || Number(qb.gmlposition)!==1)
        return previous.apply(this,arguments);
      // Capture the mode before the native launch clears it. A lob has 75%
      // of normal manual placement accuracy (0.92 * 0.75 = 0.69).
      var lob=!!b.rbLobMode && Number(b.gmlstate)===2;
      var nativeSkill=Number(qb.gmlskill), result;
      if (Number.isFinite(nativeSkill)) qb.gmlskill=nativeSkill*0.92*(lob?0.75:1);
      try { result=previous.apply(this,arguments); }
      finally {
        if (Number.isFinite(nativeSkill)) qb.gmlskill=nativeSkill;
      }
      // Reset tipped-ball tracking for the new pass, not each defender check.
      if (b && Number(b.gmlstate)===3) {
        b.rbRbc27DeflectionCount=0;
        b.rbRbc27TipSequence=(Number(b.rbRbc27TipSequence)||0)+1;
      }
      // The native manual pass already chooses a fixed drag direction before
      // throw_ball, so reducing skill here alone would not change accuracy.
      // The error chance follows the QB's rating, so a good aim with a good
      // arm is rarely wasted; lobs are twice as risky as bullets.
      // A remote human's lob is also manual even if roster ownership
      // classifies their QB as CPU on the authoritative host.
      // CPU passes still use the 0.92 passAccuracyTarget multiplier.
      if ((lob || !playerIsCPU(qb,controller())) && b &&
          Number(b.gmlstate)===3 && Number.isFinite(Number(b.gmldirec)) &&
          Math.random()<misthrowChance(nativeSkill,lob))
        b.gmldirec=Number(b.gmldirec)+
          (Math.random()<0.5?-1:1)*(1.2+Math.random()*1.6);
      return result;
    };
  }

  RBC27.hook('RBDefense.passAccuracyTarget', OWNER, function (native) {
    return function (rating) {
      var v = Math.max(0.01, Math.min(0.99, native.apply(this, arguments) * 0.92));
      return cpuAccuracy.apply(v, {rating: rating});
    };
  });
  // Use the native per-frame drag and gravity. Shorten flight time and
  // solve for the same first-bounce distance, leaving the aim preview intact.
  function quickenFlight(ball, pace) {
    var speed = Number(ball.gmlvelocity), rise = Number(ball.gmlzvel), height = Number(ball.gmlheight);
    if (!(pace > 1 && speed > 0 && Number.isFinite(rise) && Number.isFinite(height))) return false;
    var frames = 0, y = height;
    do { frames++; rise -= .08; y += rise; } while (y > 1 && frames < 300);
    var faster = Math.max(1, Math.round(frames / pace));
    if (faster === frames || frames === 300) return false;
    ball.gmlvelocity = speed * (1 - Math.pow(.986, frames)) / (1 - Math.pow(.986, faster));
    ball.gmlzvel = (1 - height + .04 * faster * (faster + 1)) / faster - 1e-8;
    return true;
  }
  RBC27.hook('s_throw_ball', OWNER, function (native) {
    var launch = accuracy(function (b, other) {
      prepare.apply(undefined, {ball: b, other: other});
      return native.apply(this, arguments);
    });
    return function (b, other) {
      throws++;
      var qb;
      try { qb = b && root.GetWithArray(b.gmlholder)[0]; } catch (_) {}

      var cont = controller();
      var bullet = !!(qb && b && !b.rbLobMode && Number(qb.gmlposition) === 1 && !playerIsCPU(qb, cont));
      var result = launch.apply(this, arguments);
      result = released.apply(result, {ball: b, other: other});
      if (qb && b && Number(b.gmlstate) === 3) {
        var ctx = {qb:qb, ball:b, cont:cont};
        var pace = RBC27.modifiers('pass.flightPace').apply(bullet ? BULLET_PACE : 1, ctx);
        if (quickenFlight(b, pace)) RBC27.modifiers('pass.flightPaced').apply(false, ctx);
      }
      return result;
    };
  });

  root.RBC27Passing = {
    owner: OWNER,
    throwCount: function () { return throws; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
