/*
 * RBC27 CPU side of defense play: CPU stiff arms, Smart Heisman (the CPU
 * offense learns your coverage calls) and the CPU QB's blitz answer.
 * Shared helpers: defense-controls.js.
 * Split out of defense-controls.js by topic (Dec 2026 cleanup); code unchanged.
 */
(function (root) {
  'use strict';
  // Debug-panel knobs this file reads (values: html5game/mod/tuning.js).
  if (root && root.RBC27) {
    root.RBC27.knobs('CPU offense + difficulty', [
      {key: 'stiffArm', label: 'CPU stiff arms kept', min: 0, max: 1, step: 0.05, pct: true, base: 0.5, online: 1, scaled: 1, fixed: true},
      {key: 'heismanBoost', label: 'Heisman CPU rating boost +', min: 0, max: 5, step: 1, base: 3, fixed: true}
    ]);
  }
  var DC = root && root.RBC27DefenseControls;
  if (!DC || !DC.lib || DC.loaded['cpu']) return;
  DC.loaded['cpu'] = true;
  var lib = DC.lib, defense = lib.defense, knob = lib.knob, tuning = lib.tuning, enabled = lib.debug;
  var list = lib.list, onlineMatch = lib.onlineMatch, liveDefense = lib.liveDefense,
    currentBall = lib.currentBall, ballInAir = lib.ballInAir, liveCarrier = lib.liveCarrier,
    cpuHasBall = lib.cpuHasBall, blitzerCount = lib.blitzerCount, gml = lib.gml;
  var ASSET_CONTROLLER = lib.ASSET_CONTROLLER, ASSET_OFFENSE = lib.ASSET_OFFENSE, ASSET_DEFENSE = lib.ASSET_DEFENSE;
  function activeDisguise(cont) { return root.RBC27CoverageCall.disguised(cont); }

  // Ball skills by position and contested catches moved to
  // html5game/mod/gameplay/catching.js (one owner for catching). Their knobs
  // (pickChance) stays in this panel.
  // The CPU's reads: Realism keeps them at Hard or above (realism.js).
  function brainLevel(cont) { return root.RBC27Difficulty.brain(cont); }

  // ---- CPU stiff arms. A ball carrier spends one stiff-arm charge to shed a
  // tackle. Keep each of the CPU carrier's charges with this probability,
  // rolled once per carrier per play (never adds charges).
  function thinStiffArms(cont, carrier, playStart) {
    if (!carrier || knob('stiffArm') >= 1 || carrier.rbDebugStiffPlay === playStart || !cpuHasBall(cont)) return;
    carrier.rbDebugStiffPlay = playStart;
    var charges = Math.max(0, Math.floor(Number(carrier.gmlstiff_arm) || 0)), kept = 0;
    for (var i = 0; i < charges; i++) if (Math.random() < knob('stiffArm')) kept++;
    carrier.gmlstiff_arm = kept;
  }

  // ---- Smart Heisman. Instead of every CPU player being a flat 10/10, use
  // their real ratings plus a boost (applies from the next snap). The CPU
  // offense also learns which coverage you call in each situation (down and
  // distance) and favors pass concepts that beat it, so predictable calls
  // get punished and mixing it up is rewarded. Scaled down on lower
  // difficulties: Easy 25%, Medium 50%, Hard 75%, Heisman 100%.
  root.RBC27HeismanRating = function (p, key, real) {
    return Math.min(10, Number(real) + tuning.heismanBoost);
  };
  // Which coverage each route tends to beat: 0/1 man (blitz / one deep),
  // 2 two-deep zone, 3 three-deep zone, 4 prevent.
  var ROUTE_BEATS = [
    [/mesh|drag|quick_slant|slant2?$|deep_over|angle|inout|sluggo|switch|wheel|china|hitch|flat/, [1, 0, 0, 0, 0]],
    [/mesh|drag|slant|deep_over|angle|inout|sluggo|switch|wheel|china|bender/, [0, 1, 0, 0, 0]],
    [/streak|seam|fade|smash|corner|post|dig2|dig3/, [0, 0, 1, 0, 0]],
    [/flat|out3|curl|dig1|hitch|seam|comeback|spacing/, [0, 0, 0, 1, 0]],
    [/hitch|spacing|flat|drag|out1|dig1|curl|short_comeback/, [0, 0, 0, 0, 1]]
  ];
  var tendencies = {}, blitzTendencies = {}, conceptBeats = {}, lastRecordedSnap = null;
  function beatsFor(key, routes) {
    if (conceptBeats[key]) return conceptBeats[key];
    var out = [0, 0, 0, 0, 0], n = 0;
    (routes || []).forEach(function (name) {
      if (typeof name !== 'string') return;
      n++;
      ROUTE_BEATS.forEach(function (rule) {
        if (rule[0].test(name)) for (var c = 0; c < 5; c++) out[c] += rule[1][c];
      });
    });
    if (n) for (var c = 0; c < 5; c++) out[c] = Math.min(1, out[c] / n);
    return (conceptBeats[key] = out);
  }
  function situation(cont) {
    try { return root.RBDefenseRework.classifySituation(cont); } catch (_) { return 'any'; }
  }
  function recordCall(cont) {
    // One sample per snap: the coverage the human defense actually played.
    var serial = cont && cont.rbDefensePlanSerial;
    if (!cont || serial == null || serial === lastRecordedSnap || !cpuHasBall(cont)) return;
    var cov = Number(cont.rbDefenseCoverage);
    if (!(cov >= 0 && cov <= 4)) return;
    lastRecordedSnap = serial;
    var key = situation(cont);
    var t = tendencies[key] || (tendencies[key] = [0, 0, 0, 0, 0]);
    t[cov]++;
    var b = blitzTendencies[key] || (blitzTendencies[key] = [0, 0]);
    b[0] += blitzerCount(cont) > 0 ? 1 : 0; b[1]++;
  }
  root.RBC27ConceptBias = function (cont, key, routes) {
    if (!cpuHasBall(cont)) return 1;
    var t = tendencies[situation(cont)];
    var total = t ? t.reduce(function (a, b) { return a + b; }, 0) : 0;
    if (total < 3) return 1; // not enough history yet
    var level = brainLevel(cont);
    var scale = [0, 0.25, 0.5, 0.75, 1][Math.max(1, Math.min(4, level))];
    var beats = beatsFor(key, routes), edge = 0;
    for (var c = 0; c < 5; c++) {
      // Smoothed share of each call, minus an even 20% split: only calls
      // you lean on more than average count against you.
      var share = (t[c] + 0.5) / (total + 2.5);
      edge += Math.max(0, share - 0.2) * beats[c];
    }
    return 1 + 2.5 * scale * edge;
  };
  root.RBC27Debug_tendencies = function () { return tendencies; };

  // ---- CPU QB answers the blitz. Today the QB only throws once a receiver
  // has about 1.5 yards of separation and after a fixed minimum hold time, so
  // against a blitz (every receiver manned, extra rushers) nothing qualifies
  // before the rush arrives and most dropbacks end in a sack. With this on,
  // the QB may recognize the blitz (rolled once per pass, likelier on harder
  // modes and the more you blitz in this situation). A recognized blitz opens
  // a hot window: a quick throw to a short receiver with a smaller cushion,
  // or, against Cover 0, a shot to a receiver who has beaten his man with no
  // deep help. Unrecognized, the blitz plays out as before. Covering the hot
  // receiver with your own defender still wins the play.
  var BLITZ_SCALE = {
    recognize: [0, 0.6, 0.65, 0.75, 0.85], // base chance per pass
    hotAt:     [0, 520, 490, 450, 420]    // ms after the snap the hot window opens
  };
  var blitzStats = {passes: 0, recognized: 0, hot: 0, shots: 0, fooled: 0}, blitzRead = null;
  function blitzShare(cont) {
    var b = blitzTendencies[situation(cont)];
    return b && b[1] >= 3 ? b[0] / b[1] : 0;
  }
  var decisionBeforeBlitz = defense && defense.qbDecisionMatrix;
  if (typeof decisionBeforeBlitz === 'function') {
    defense.qbDecisionMatrix = function (qb, cont, elapsed, pressure) {
      var plan = decisionBeforeBlitz.apply(this, arguments);
      try {
        var cover0 = Number(cont && cont.rbDefenseCoverage) === 0;
        // A disguise changes what the QB reads before the snap: he reacts to
        // the blitz you SHOWED. Fooled (blitz shown, none coming), he throws
        // hot into the dropping coverage without waiting for a clean window.
        var disguise = activeDisguise(cont);
        var seenBlitz = disguise ? disguise.shownBlitz : (cover0 || blitzerCount(cont) > 0);
        var fooled = !!disguise && disguise.shownBlitz && !cover0 && blitzerCount(cont) === 0;
        var shotsOk = disguise ? disguise.shown === 0 && cover0 : cover0;
        if (!plan || plan.target || !cpuHasBall(cont) || !seenBlitz)
          return plan;
        var level = onlineMatch() ? 4 : brainLevel(cont), serial = this.passSerial;
        if (!blitzRead || blitzRead.serial !== serial) {
          // Blitzing on most snaps in a situation pushes recognition toward 95%.
          var chance = Math.min(0.95, BLITZ_SCALE.recognize[level] + 0.4 * blitzShare(cont));
          blitzRead = {serial: serial, recognized: Math.random() < chance};
          blitzStats.passes++;
          if (blitzRead.recognized) blitzStats.recognized++;
        }
        if (!blitzRead.recognized || elapsed < BLITZ_SCALE.hotAt[level]) return plan;
        var defenders = list(ASSET_DEFENSE), receivers = list(ASSET_OFFENSE);
        var best = null, bestScore = -Infinity, shot = false;
        for (var i = 0; i < receivers.length; i++) {
          var read = this.receiverRead(receivers[i], defenders, qb, cont);
          if (!read || (read.dangerous && !fooled) ||
              this.cpuThrowLaneBlocked(qb, read.player, defenders)) continue;
          var depth = Number(read.depth) || 0, isShot = false;
          var minSep = fooled ? 6 : 12, minProj = fooled ? 12 : 22;
          if (depth <= 9 && read.separation >= minSep && read.projectedSeparation >= minProj) {
            // quick game: short and catchable
          } else if (shotsOk && depth >= 12 && read.separation >= 22 && read.projectedSeparation >= 26) {
            isShot = true; // beat his man with no safety over the top
          } else continue;
          var score = read.projectedSeparation + depth * (isShot ? 1.2 : 0.6);
          if (score > bestScore) { bestScore = score; best = read.player; shot = isShot; }
        }
        if (best) {
          plan.target = best; plan.release = true; plan.forced = false; plan.hasCandidate = true;
          if (blitzRead.thrown !== serial) {
            blitzRead.thrown = serial;
            if (shot) blitzStats.shots++; else blitzStats.hot++;
            if (fooled) blitzStats.fooled++;
          }
        }
      } catch (_) {}
      return plan;
    };
  }
  root.RBC27Debug_blitzStats = function () { return blitzStats; };
  DC.onFrame(function (cont, ball, snap, playStart) {
    if (!snap) return;
    try { thinStiffArms(cont, liveCarrier(ball), playStart); } catch (_) {}
    try { recordCall(cont); } catch (_) {}
  });
  DC.blitzStats = blitzStats; DC.tendencies = tendencies; DC.situation = situation;
})(typeof window !== 'undefined' ? window : null);
