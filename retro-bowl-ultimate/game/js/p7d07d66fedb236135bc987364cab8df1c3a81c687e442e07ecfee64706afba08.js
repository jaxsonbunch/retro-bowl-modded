/* RBC27 kickoff coverage AI: native kickoff coverage lanes and post-catch
 * pursuit for the CPU. Loaded after defense-rework and offense-rework,
 * before GameMaker_Init. Preserves the game's native PAT/FG blocking, ball
 * flight and tackles.
 * Split out of html5game/v2/special-teams-ai.js (Dec 2026 cleanup); code unchanged.
 * Siblings: kickoff.js (user kickoffs), punt.js, phases.js (GAMEPLAY options
 * page), pause.js, kick-power-guard.js.
 */
(function (root) {
  'use strict';
  if (!root || root.__rbc27SpecialTeamsAI) return;

  // Existing live-defense null-path fix: preserve the behavior for valid paths.
  var nativePathExists = root.path_exists;
  if (typeof nativePathExists === 'function' && !root.__rbc27NullPathGuard) {
    root.path_exists = function (path) {
      if (path == null || (typeof path === 'object' && path.id == null))
        return false;
      return nativePathExists.apply(this, arguments);
    };
    root.__rbc27NullPathGuard = true;
  }

  // In the "Both" drive-direction option, bothDirection() describes the
  // KICKING team's normal offensive direction. Native kickoff formations,
  // however, interpret gmldrivedir as the RECEIVER'S direction (they flip
  // the kick/coverage-facing and ball's kickoff target automatically).
  // Apply the receiving direction ONLY while down 99 is being set up.
  // Do not alter possession, fixed-direction modes, or ordinary drives.
  var originalBothSync = root.RBDefense && root.RBDefense.syncBothDirection;
  if (typeof originalBothSync === 'function') {
    root.RBDefense.syncBothDirection = function (cont) {
      if (cont && Number(cont.gmldown) === 99 &&
          typeof this.bothEnabled === 'function' && this.bothEnabled(cont) &&
          typeof this.bothDirection === 'function') {
        var kickerDrive = Number(this.bothDirection(cont));
        if (kickerDrive === 1 || kickerDrive === -1) {
          var receiverDrive = -kickerDrive;
          if (Number(cont.gmldrivedir) === receiverDrive) return false;
          cont.gmldrivedir = receiverDrive;
          return true;
        }
      }
      return originalBothSync.apply(this, arguments);
    };
  }

  // IMPORTANT: The native player Step calls s_get_destination. When the ball
  // has been caught (state 5), the destination pipeline is:
  //   s_get_destination -> s_received_AI_new -> s_received_AI_kickoff
  // It does NOT call s_aim_AI_kickoff at this point. That earlier function
  // handles the in-flight/native lane behavior. Do not replace it.
  var originalReceived = root.gml_Script_s_received_AI_kickoff;
  var originalAim = root.gml_Script_s_aim_AI_kickoff;
  if (typeof originalReceived !== 'function' || typeof originalAim !== 'function') {
    console.warn('[RBC27 special teams] Native kickoff AI hooks unavailable');
    return;
  }

  var ASSET_CONTROLLER = 0x00000069;
  var ASSET_DEFENSE = 0x0000006d;
  var activeReturns = 0;
  var receivedCalls = 0;
  var aimCalls = 0;
  var pursuitApplications = 0;
  var lastReason = 'no kickoff return evaluated';

  function firstInstance(handle) {
    if (handle == null || handle === -4) return null;
    // GameMaker uses instance HANDLES, including reference objects. The handle
    // is not the mutable player/ball instance; GetWithArray must resolve it.
    try {
      var found = root.GetWithArray(handle);
      if (found) {
        if (Array.isArray(found)) {
          if (found.length) return found[0];
        } else {
          var keys = Object.keys(found);
          if (keys.length) return found[keys[0]];
        }
      }
    } catch (_) {}
    // Already-resolved GameMaker instance (not an arbitrary ref wrapper).
    if (typeof handle === 'object' && Number.isFinite(Number(handle.x)) &&
        Number.isFinite(Number(handle.y))) return handle;
    try {
      if (typeof root.yyInst === 'function') {
        var resolved = root.yyInst(null, null, handle);
        if (resolved && Number.isFinite(Number(resolved.x))) return resolved;
      }
    } catch (_) {}
    return null;
  }
  function controller() { return firstInstance(root.YYASSET_REF(ASSET_CONTROLLER)); }
  function ball() {
    if (!root.global) return null;
    // Mirrors the game's own RBDefense.ball() and original receive_ball:
    // GetWithArray(global.gmlmaster_ball)[0]. NEVER return the raw handle.
    var b = firstInstance(root.global.gmlmaster_ball);
    return b && typeof b.gmlstate !== 'undefined' ? b : null;
  }
  function carrierOf(b) { return b ? firstInstance(b.gmlholder) : null; }
  function liveKickReturn(cont, b) {
    return cont && b && Number(cont.gmlstate) === 2 &&
      Number(cont.gmldown) === 99 && Number(b.gmlstate) === 5 &&
      !b.gmlis_dead;
  }
  function coveragePlayer(p, carrier) {
    // The original kickoff puts the coverage team in obj_playerDF, with
    // gmlposition 12. The kicker (position 1) is NOT affected.
    return p && !p.gmloffense && Number(p.gmlposition) === 12 &&
      !p.gmldead && !(p.gmltackling && p.gmltackling !== -4) &&
      carrier && !carrier.gmldead && !!carrier.gmloffense &&
      carrier.gmloffense !== p.gmloffense &&
      Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)) &&
      Number.isFinite(Number(carrier.x)) && Number.isFinite(Number(carrier.y));
  }
  function pursue(p, carrier) {
    var dx = Number(carrier.x) - Number(p.x);
    var dy = Number(carrier.y) - Number(p.y);
    var distance = Math.hypot(dx, dy);
    // Lead by at most two animation frames. No lane Y offset after the catch;
    // outside gunners must move UP/DOWN to close on the actual returner.
    var lead = Math.min(2, distance / 130);
    var vx = Number(carrier.hspeed) || 0;
    var vy = Number(carrier.vspeed) || 0;
    var tx = Number(carrier.x) + vx * lead;
    var ty = Math.max(140, Math.min(460, Number(carrier.y) + vy * lead));
    if (typeof root.point_direction === 'function') {
      p.gmljdir = root.point_direction(p.x, p.y, tx, ty);
      p.gmljforce = 1.2;
      pursuitApplications++;
    }
  }

  function correctPostCatchSteering(p) {
    var cont = controller();
    var b = ball();
    if (!liveKickReturn(cont, b)) {
      lastReason = !b ? 'ball handle not resolved' :
        'not live held kickoff (state=' + b.gmlstate + ', down=' +
        (cont && cont.gmldown) + ')';
      return;
    }
    var carrier = carrierOf(b);
    if (!carrier) { lastReason = 'holder handle not resolved'; return; }
    if (!coveragePlayer(p, carrier)) {
      lastReason = 'not an eligible coverage player';
      return;
    }
    lastReason = 'pursuing returner';
    pursue(p, carrier);
    activeReturns++;
  }

  // First route after catch: s_get_destination -> s_received_AI_new ->
  // s_received_AI_kickoff. Apply pursuit after native blockers and returner AI.
  root.gml_Script_s_received_AI_kickoff = function (p, other) {
    var result = originalReceived.apply(this, arguments);
    receivedCalls++;
    correctPostCatchSteering(p);
    return result;
  };

  // IMPORTANT SECOND ROUTE: the custom player Step in RetroBowl.js invokes
  // RBDefenseRework.updateDestination AFTER s_get_destination, and that calls
  // s_aim_AI_defense -> s_aim_AI_kickoff AGAIN even after the catch. Without
  // this second hook it overwrites pursuit with straight horizontal lanes.
  // For the airborne kickoff (state != 5) use 100% original lane behavior.
  root.gml_Script_s_aim_AI_kickoff = function (p, other) {
    var result = originalAim.apply(this, arguments);
    aimCalls++;
    correctPostCatchSteering(p);
    return result;
  };

  root.__rbc27SpecialTeamsAI = true;
  root.RBC27SpecialTeamsAI = {
    version: '3.3',
    debug: function () {
      var cont = controller();
      var b = ball();
      var holder = carrierOf(b);
      var defenders = [];
      try {
        defenders = root.GetWithArray(root.YYASSET_REF(ASSET_DEFENSE)) || [];
      } catch (_) {}
      var coverageCount = 0;
      for (var i = 0; i < defenders.length; i++) {
        if (defenders[i] && !defenders[i].gmloffense &&
            Number(defenders[i].gmlposition) === 12 && !defenders[i].gmldead)
          coverageCount++;
      }
      return {
        version: '3.3',
        kicking: cont ? cont.gmlkicking : null,
        down: cont ? cont.gmldown : null,
        ballState: b ? b.gmlstate : null,
        ballResolved: !!b,
        holderId: b ? b.gmlholder : null,
        holderOffense: holder ? holder.gmloffense : null,
        holderPosition: holder ? { x: holder.x, y: holder.y } : null,
        coverageCount: coverageCount,
        receivedCalls: receivedCalls,
        aimCalls: aimCalls,
        pursuitApplications: pursuitApplications,
        pursuingFrames: pursuitApplications, // Backward-compatible debug field.
        lastReason: lastReason
      };
    }
  };
  console.info('[RBC27 special teams] v3.3 native kickoff pursuit');
})(typeof window !== 'undefined' ? window : null);
