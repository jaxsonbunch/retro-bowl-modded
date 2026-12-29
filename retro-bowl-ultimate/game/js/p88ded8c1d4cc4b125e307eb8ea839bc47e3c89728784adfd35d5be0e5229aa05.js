/* RBC27 defensive presets, fronts, coverage leverage, and user selection.
 * Owns the CPU's underneath handoffs and pocket lanes, an offline Realism
 * playtest under cpuCoordinatedDefense.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBDefense || root.RBDefense.enabled === false) return;

  var defense = root.RBDefense;
  var RBC27 = root.RBC27;
  if (RBC27 && typeof RBC27.feature === 'function') {
    RBC27.knobs('CPU brain', [
      {key:'cpuCoordinatedDefense', label:'CPU defense: zone handoffs and edge contain', toggle:true, on:false},
      {key:'cpuTwoMinuteScore', label:'CPU defense: two-minute calls by score', toggle:true, on:false}
    ]);
    RBC27.feature({id:'cpuCoordinatedDefense', area:'gameplay', name:'Coordinated CPU defense',
      default:false, online:'off'});
    RBC27.feature({id:'cpuTwoMinuteScore', area:'gameplay', name:'Score-aware CPU two-minute defense',
      default:false, online:'off'});
  }
  function coordinatedPass(cont, ball) {
    return ball && !ball.gmlis_dead && Number(ball.gmlstate) === 2 && !cont.gmlrunning_play &&
      Number(cont.gmlpossession) === Number(cont.gmlhuman_team) &&
      RBC27 && typeof RBC27.on === 'function' && RBC27.on('cpuCoordinatedDefense') &&
      !RBC27.bothHuman() && root.RBC27Realism && root.RBC27Realism.active(cont);
  }

  var names = ['cover0', 'cover1', 'cover2', 'cover3', 'prevent'];
  var weights = {
    first10:       [0, 20, 50, 30, 0],
    firstLong:     [10, 15, 35, 40, 0],
    secondShort:   [15, 45, 30, 10, 0],
    secondMedium:  [0, 25, 55, 20, 0],
    secondLong:    [15, 20, 30, 35, 0],
    thirdShort:    [35, 35, 20, 10, 0],
    thirdMedium:   [20, 25, 40, 15, 0],
    thirdLong:     [25, 10, 20, 45, 0],
    goalLine:      [40, 40, 20, 0, 0],
    twoMinute:     [10, 10, 15, 45, 20]
  };
  var ASSET_CONTROLLER = 0x00000069;
  var ASSET_OFFENSE = 0x0000006c;
  var ASSET_DEFENSE = 0x0000006d;
  var FIELD_CENTER_Y = 300;
  var FIELD_Y_MIN = 140;
  var FIELD_Y_MAX = 460;
  // The engine keeps possession live through these Y coordinates.
  var SIDELINE_Y_MIN = 132;
  var SIDELINE_Y_MAX = 468;

  // A single GameMaker step invokes the defense AI for several players.
  // On slower Android devices that step can last LONGER than the previous
  // 3ms list-cache window, causing repeated full instance scans and garbage
  // collection in the middle of the same simulation frame.
  // Reuse the stable membership for one GameMaker step, not 3 wall-clock ms.
  // The staged runner and mobile-frame-pacing.js count each _EE3 update.
  // Use the short wall-clock fallback when there is no frame counter.
  // Never cache empty lists: during setup GameMaker is still spawning players.
  var instanceRefs = Object.create(null);
  var instanceSnapshots = Object.create(null);
  var snapshotHits = 0, snapshotMisses = 0, snapshotFrameHits = 0;
  function list(asset, forceFresh) {
    try {
      var perf = root.__RBC27Perf;
      var frame = perf && Number.isFinite(perf.gameFrames) &&
        perf.gameFrames > 0 ? perf.gameFrames : -1;
      var now = frame >= 0 ? NaN :
        root.performance && typeof root.performance.now === 'function' ?
        root.performance.now() : NaN;
      var prior = instanceSnapshots[asset];
      var sameStep = !forceFresh && (frame >= 0 ? prior && prior.frame === frame :
        prior && Number.isFinite(now) && now >= prior.at && now - prior.at < 3);
      if (sameStep && prior.rows.length &&
          !prior.rows.some(function (p) { return p && p.gmldead === true; })) {
        snapshotHits++;
        if (frame >= 0) snapshotFrameHits++;
        return prior.rows;
      }
      if (!instanceRefs[asset]) instanceRefs[asset] = root.YYASSET_REF(asset);
      var result = root.GetWithArray(instanceRefs[asset]);
      var rows = Array.isArray(result) ? result : [];
      instanceSnapshots[asset] = {frame:frame, at:now, rows:rows};
      snapshotMisses++;
      return rows;
    } catch (_) {
      return [];
    }
  }
  function controllers() { return list(ASSET_CONTROLLER); }
  // The native AI calls into this module once per defender, not once per frame.
  // A live ball advances between engine steps; share the immutable roster
  // membership for defenders observing the same ball sample. Player objects
  // remain live references, so movement/route changes are never frozen.
  var offenseSample = null, offenseCacheHits = 0, offenseCacheMisses = 0;
  function liveOffenseSample() {
    var ball = currentBall();
    var state = Number(ball && ball.gmlstate);
    if (!ball || ball.gmlis_dead || (state !== 3 && state !== 5 && state !== 19))
      return null; // Pre-snap personnel may still be spawning.
    var x = Number(ball.x), y = Number(ball.y), height = Number(ball.gmlheight);
    var sequence = Number(ball.rbDefenseFlightSequence) || 0;
    if (offenseSample && offenseSample.ball === ball &&
        offenseSample.state === state && offenseSample.x === x &&
        offenseSample.y === y && offenseSample.height === height &&
        offenseSample.sequence === sequence) {
      offenseCacheHits++;
      return offenseSample;
    }
    var raw = list(ASSET_OFFENSE), players = [], eligible = [];
    for (var i = 0; i < raw.length; i++) {
      var p = raw[i];
      if (!p || !p.gmloffense || p.gmldead) continue;
      players.push(p);
      var pos = Number(p.gmlposition);
      if (pos >= 2 && pos <= 4) eligible.push(p);
    }
    offenseSample = {ball:ball,state:state,x:x,y:y,height:height,
      sequence:sequence,players:players,eligible:eligible};
    offenseCacheMisses++;
    return offenseSample;
  }
  function offense(forceFresh) {
    var sample = liveOffenseSample();
    return sample && !forceFresh ? sample.eligible : list(ASSET_OFFENSE, forceFresh).filter(function (p) {
      var pos = Number(p && p.gmlposition);
      return p && p.gmloffense && !p.gmldead && pos >= 2 && pos <= 4;
    });
  }
  function offensivePlayers() {
    var sample = liveOffenseSample();
    return sample ? sample.players : list(ASSET_OFFENSE).filter(function (p) {
      return p && p.gmloffense && !p.gmldead;
    });
  }
  function slotOf(p) { return Number(p && p.gmlinum) || 0; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function number(v, fallback) {
    v = Number(v);
    return Number.isFinite(v) ? v : fallback;
  }
  function fieldY(v) { return clamp(v, FIELD_Y_MIN, FIELD_Y_MAX); }
  function nearSideline(y) {
    return y <= FIELD_Y_MIN+8 || y >= FIELD_Y_MAX-8;
  }
  function driveDir(cont, p) {
    // The controller's drive direction points where offensive routes advance.
    // Defensive players face the opposite way in the engine, so using their
    // gmlfacing here would put the coverage shell behind the receivers.
    var dir = number(cont && cont.gmldrivedir, NaN);
    if (dir !== 1 && dir !== -1) {
      var facing = number(p && p.gmlfacing, 1);
      dir = p && !p.gmloffense ? -facing : facing;
    }
    return dir === -1 ? -1 : 1;
  }
  function scrimmageX(cont) {
    return number(cont && cont.gmlx_scrim, 1300);
  }
  function middleY(cont) {
    return number(cont && cont.gmly_scrim, 300);
  }
  function isGoalLine(cont) {
    return number(cont && cont.gmlscrimmage, -100) >= 45;
  }
  // Follow routes all the way into the end zone from the red zone.
  function isRedZone(cont) {
    return number(cont && cont.gmlscrimmage, -100) >= 35;
  }
  function isTwoMinute(cont) {
    var q = number(cont && cont.gmlquarter, 0);
    var seconds = number(cont && cont.gmlminutes, 99) * 60 +
      number(cont && cont.gmlseconds, 59);
    return (q === 2 || q === 4) && seconds >= 0 && seconds <= 120;
  }
  function classify(cont) {
    var down = Math.max(1, number(cont && cont.gmldown, 1));
    var need = Math.max(1, number(cont && cont.gmlyards, 10));
    if (Number(cont && cont.gmldown) === 6) return 'goalLine';
    if (isTwoMinute(cont)) return 'twoMinute';
    if (isGoalLine(cont)) return 'goalLine';
    if (down === 1) return need >= 11 ? 'firstLong' : 'first10';
    var downGroup = down === 2 ? 'second' : 'third';
    if (need <= 3) return downGroup + 'Short';
    if (need <= 6) return downGroup + 'Medium';
    return downGroup + 'Long';
  }
  function preventAllowed(cont) {
    var q = number(cont && cont.gmlquarter, 0);
    var seconds = number(cont && cont.gmlminutes, 99) * 60 + number(cont && cont.gmlseconds, 59);
    return (q === 2 || q === 4) && seconds >= 0 && seconds <= 60;
  }
  // Late in the 4th the CPU defense calls by score (cpuTwoMinuteScore,
  // offline Realism only, your ball). Behind by 1-16: it needs the ball
  // back, so it plays tight man and loads the box against the run.
  // Ahead by 1-16: it keeps everything in front and gives up the short
  // stuff. Outside those games the old score-blind twoMinute row stays.
  var scoreRows = {
    behind: [35, 45, 15, 5, 0],
    ahead:  [0, 5, 25, 40, 30]
  };
  function scoreAwareRow(cont) {
    if (!cont || !RBC27 || typeof RBC27.on !== 'function' || !RBC27.on('cpuTwoMinuteScore')) return null;
    if (RBC27.bothHuman() || !root.RBC27Realism || !root.RBC27Realism.active(cont)) return null;
    var human = Number(cont.gmlhuman_team);
    if (Number(cont.gmlpossession) !== human) return null;
    if (number(cont.gmlquarter, 0) !== 4 || !isTwoMinute(cont)) return null;
    var scores = cont.gmlteam_score || [];
    var lead = (Number(scores[human]) || 0) - (Number(scores[1 - human]) || 0);
    if (lead >= 1 && lead <= 16) return 'behind';
    if (lead <= -1 && lead >= -16) return 'ahead';
    return null;
  }
  // Other files can move the coverage weights through
  // 'defense.coverageWeights' (cpu-brain.js: calls from your run/pass habit);
  // the score-aware rows and the prevent rule below still have the last word.
  var coverageModifiers = root.RBC27 ? root.RBC27.modifiers('defense.coverageWeights') : null;
  var frontModifiers = root.RBC27 ? root.RBC27.modifiers('defense.front') : null;
  function chooseCoverage(cont, roll, exclude) {
    var scoreRow = scoreAwareRow(cont);
    var situation = classify(cont);
    var choices = (scoreRow ? scoreRows[scoreRow] : weights[situation] || weights.first10).slice();
    if (coverageModifiers && !scoreRow) {
      var moved = coverageModifiers.apply(choices, {cont: cont, situation: situation});
      if (Array.isArray(moved) && moved.length === choices.length &&
          moved.every(function (w) { return Number.isFinite(Number(w)) && w >= 0; })) choices = moved.slice();
    }
    if (!preventAllowed(cont) && scoreRow !== 'ahead') choices[4] = 0;
    if (exclude >= 0 && exclude <= 4) choices[exclude] = 0;
    return weightedChoice(choices, roll);
  }
  function shellDepth(depth, floor) { return Math.max(floor == null ? 2 : floor, depth - 2.5); }
  function weightedChoice(row, roll) {
    var n = Number(roll);
    if (!Number.isFinite(n)) n = 0;
    n = clamp(n, 0, 0.999999999) * row.reduce(function (sum, weight) { return sum + weight; }, 0);
    var total = 0;
    for (var i = 0; i < row.length; i++) {
      total += row[i];
      if (n < total) return i;
    }
    return 2;
  }
  function chooseFront(cont, situation) {
    var front = nativeFront(cont, situation);
    if (!frontModifiers) return front;
    var f = frontModifiers.apply(front, {cont: cont, situation: situation});
    return f === 'pinched' || f === 'spread' || f === 'under' || f === 'balanced' ? f : front;
  }
  function nativeFront(cont, situation) {
    var down = number(cont && cont.gmldown, 1);
    var need = number(cont && cont.gmlyards, 10);
    var goal = situation === 'goalLine';
    if (goal || ((down === 2 || down === 3) && need <= 3) ||
        (situation === 'twoMinute' && scoreAwareRow(cont) === 'behind'))
      return Math.random() < 0.70 ? 'pinched' : 'balanced';
    if (situation === 'twoMinute' ||
        ((down === 2 || down === 3) && need >= 7))
      return Math.random() < 0.65 ? 'spread' : 'balanced';
    if (situation === 'first10' ||
        (down === 2 && need >= 4 && need <= 6))
      return Math.random() < 0.30 ? 'under' : 'balanced';
    return 'balanced';
  }
  function chooseLooks(cont, situation, coverage) {
    var down = number(cont && cont.gmldown, 1);
    var need = number(cont && cont.gmlyards, 10);
    var goal = situation === 'goalLine';
    var short = need <= 3;
    var long = need >= 7;
    var looks = { front: chooseFront(cont, situation), lb: 'standard', db: 'standard' };

    if ((coverage === 0 || coverage === 1) && (down >= 3 || goal) &&
        Math.random() < 0.50) {
      looks.lb = 'mugged';
    } else if ((coverage === 3 || coverage === 4) && down >= 3 && long &&
               Math.random() < 0.60) {
      looks.lb = 'dropped';
    } else if ((coverage === 1 || coverage === 2 || coverage === 3) &&
               (situation === 'first10' || situation === 'secondMedium') &&
               Math.random() < 0.70) {
      looks.lb = 'stacked';
    }

    if (coverage === 0) looks.db = 'pressed';
    else if (coverage === 4) looks.db = 'off';
    else if (coverage === 1 && (short || goal) && Math.random() < 0.60)
      looks.db = 'pressed';
    else if (coverage === 3 && long && Math.random() < 0.70)
      looks.db = 'off';
    else if ((coverage === 1 || coverage === 2) &&
             (situation === 'secondMedium' || situation === 'thirdMedium') &&
             Math.random() < 0.40)
      looks.db = 'inside';
    return looks;
  }
  // Other files adjust the zone-pressure chance through 'defense.blitzChance'
  // modifiers (cpu-brain.js: blitz a quarterback who holds the ball) and the
  // deep safeties' help through 'defense.shade' (cpu-brain.js: shade your
  // favorite receiver). Both are owned here; they never change who is fast.
  var blitzModifiers = root.RBC27 ? root.RBC27.modifiers('defense.blitzChance') : null;
  var shadeModifiers = root.RBC27 ? root.RBC27.modifiers('defense.shade') : null;
  function blitzChance(cont, coverage, situation, base) {
    if (!blitzModifiers) return base;
    var v = Number(blitzModifiers.apply(base, {cont: cont, coverage: coverage, situation: situation}));
    return Number.isFinite(v) ? clamp(v, 0, 0.9) : base;
  }
  // {receiver, weight 0-1} or null: the receiver the deep help leans toward.
  function shadeFor(cont, p) {
    if (!shadeModifiers) return null;
    var s = shadeModifiers.apply(null, {cont: cont, safety: p});
    return s && s.receiver && !s.receiver.gmldead && Number(s.weight) > 0 ? s : null;
  }
  function chooseBlitz(cont, coverage, situation) {
    var down = number(cont && cont.gmldown, 1);
    var goal = situation === 'goalLine';
    var packageName = 'none';
    if (coverage === 0) {
      var packages = [
        'mike-a-gap', 'double-a-gap', 'strong-edge', 'weak-edge',
        'slot-pressure', 'safety-pressure', 'cross-dog', 'overload'
      ];
      packageName = packages[Math.floor(Math.random() * packages.length)];
    } else if (coverage !== 4 && Math.random() < blitzChance(cont, coverage, situation, goal || down >= 3 ? 0.48 : 0.34)) {
      // Never call an all-out deep-safety blitz from a zone shell.
      // A safety pressure here removed the last deep-half / middle defender.
      var zonePressure = ['mike-a-gap', 'strong-edge', 'weak-edge',
        'slot-pressure'];
      packageName = zonePressure[Math.floor(Math.random() * zonePressure.length)];
    }
    var extras = [];
    switch (packageName) {
      case 'mike-a-gap': extras = [10]; break;
      case 'double-a-gap': extras = [10, 5, 6]; break;
      case 'strong-edge': extras = [5]; break;
      case 'weak-edge': extras = [6]; break;
      case 'slot-pressure':
        extras = [number(cont && cont.rbDefenseStrongSide, -1) < 0 ? 7 : 8];
        break;
      case 'safety-pressure': extras = [11]; break;
      case 'cross-dog': extras = [5, 6]; break;
      case 'overload':
        extras = number(cont && cont.rbDefenseStrongSide, -1) < 0 ? [5, 7] : [6, 8];
        break;
    }
    if (coverage === 0) extras = extras.slice(0, 2);
    // Never send more extra rushers than available coverage bodies. Cover 1
    // must retain its deep safety and one defender for each eligible target.
    if (coverage === 0 || coverage === 1) {
      var targets = offense().length;
      var available = coverage === 0 ? 7 : 6;
      extras = extras.filter(function (slot) { return coverage !== 1 || slot !== 11; })
        .slice(0, Math.max(0, available - targets));
    }
    return {
      name: packageName,
      slots: coverage === 0 ? [1, 2, 3, 4].concat(extras) : extras
    };
  }
  function strongSide(players, mid) {
    var upper = 0, lower = 0, tightEnd = null;
    players.forEach(function (p) {
      var pos = Number(p.gmlposition);
      if (Number(p.y) < mid) upper++;
      else lower++;
      // GameMaker's native offense positions are 3=TE and 4=WR.
      if (pos === 3) tightEnd = p;
    });
    if (upper === lower && tightEnd)
      return Number(tightEnd.y) < mid ? -1 : 1;
    return upper >= lower ? -1 : 1;
  }
  function targetForSlot(slot, players, mid) {
    if (!players.length) return null;
    var elig = players.slice();
    var byY = elig.slice().sort(function (a, b) { return Number(a.y) - Number(b.y); });
    var wide = elig.filter(function (p) { return Number(p.gmlposition) === 4; })
      .sort(function (a, b) { return Number(a.y) - Number(b.y); });
    var tightEnd = elig.filter(function (p) { return Number(p.gmlposition) === 3; })[0];
    var back = elig.filter(function (p) { return Number(p.gmlposition) === 2; })[0];
    if (slot === 7) return wide[0] || byY[0];
    if (slot === 8) return wide[wide.length - 1] || byY[byY.length - 1];
    if (slot === 9 && wide.length) return wide[Math.floor((wide.length - 1) / 2)];
    if (slot === 9) return tightEnd || wide.reduce(function (best, p) {
      return Math.abs(Number(p.y) - mid) < Math.abs(Number(best.y) - mid) ? p : best;
    }, wide[0] || byY[0]);
    if (slot === 11) return back || byY.reduce(function (best, p) {
      return Number(p.x) > Number(best.x) ? p : best;
    }, byY[0]);
    if (slot === 10) return tightEnd || back || byY[0];
    if (slot === 5) {
      var upper = elig.filter(function (p) { return Number(p.y) < mid; });
      return upper.length ? upper.reduce(function (best, p) {
        return Math.abs(Number(p.y) - (mid - 70)) < Math.abs(Number(best.y) - (mid - 70)) ? p : best;
      }, upper[0]) : byY[0];
    }
    if (slot === 6) {
      var lower = elig.filter(function (p) { return Number(p.y) >= mid; });
      return lower.length ? lower.reduce(function (best, p) {
        return Math.abs(Number(p.y) - (mid + 70)) < Math.abs(Number(best.y) - (mid + 70)) ? p : best;
      }, lower[0]) : byY[byY.length - 1];
    }
    return null;
  }
  // Match a slot WR, TE and RB against the two OLBs and MLB by actual
  // lateral distance. The old "prefer any leftover WR" rule sent an upper
  // OLB to a receiver on the bottom of trips/bunch formations.
  function bestUnderneathTargets(players, mid, slots) {
    var best=null, bestCost=Infinity, path=[], used=[];
    var lanes={5:mid-76,6:mid+76,10:mid};
    function search(index,cost,assigned) {
      if(index>=slots.length) {
        if(assigned===players.length && cost<bestCost){
          bestCost=cost;best=path.slice();
        }
        return;
      }
      // When the package has fewer receivers, retain spare defenders as
      // zone help instead of forcing each LB onto a distant player.
      if(slots.length-index>players.length-assigned) {
        path[index]=null;
        search(index+1,cost,assigned);
      }
      for(var i=0;i<players.length;i++){
        if(used[i])continue;
        var r=players[i], slot=slots[index];
        var pos=Number(r.gmlposition);
        var lane=number(r.y,mid);
        var penalty=Math.abs(lane-lanes[slot]) +
          (slot===10 && pos===4?24:0) +
          (slot!==10 && pos===4?-12:0) +
          (slot===10 && pos===2?-28:0);
        used[i]=true;path[index]=r;
        search(index+1,cost+penalty,assigned+1);
        used[i]=false;
      }
    }
    // The cornerbacks already took the outside receivers. This searches
    // at most three eligible targets among three underneath defenders.
    if(players.length&&players.length<=slots.length&&slots.length<=3)
      search(0,0,0);
    var bySlot=Object.create(null);
    if(best)for(var j=0;j<slots.length;j++)bySlot[slots[j]]=best[j];
    return bySlot;
  }
  function assignments(cont, forceFresh) {
    var serial = Number(cont.rbDefensePlanSerial) || 0;
    var players = offense(forceFresh).slice().sort(function(a,b) { return slotOf(a)-slotOf(b); }), mid = middleY(cont);
    // A fully loaded 3 WR / TE / RB formation needs five individual
    // underneath matches. Late-spawned receivers must never be left open
    // because a pre-snap blitz was decided with fewer players on the field.
    if (players.length >= 5 && Array.isArray(cont.rbDefenseBlitzSlots)) {
      // blitzing() handles this count dynamically; don't mutate the called
      // package because it may be needed on the next snap.
      cont.rbDefenseNeedsFiveMatches = true;
    } else cont.rbDefenseNeedsFiveMatches = false;
    var inFlight = Number((currentBall() || {}).gmlstate) === 3;
    // Initial alignment can run before all eligible players have spawned or
    // received their position. Refresh the plan when that personnel changes.
    var cached = cont.rbDefenseAssignments;
    var pressureKey = [5,6,7,8,9,10,11].filter(function(slot){return blitzing(cont,slot);}).join(',');
    if (cached && cached.serial === serial && cached.pressureKey === pressureKey && cached.players &&
        cached.players.length === players.length &&
        cached.players.every(function (p, i) {
          // A released pass cannot reshuffle coverage just because a route
          // changes direction or GetWithArray changes the iteration order.
          return inFlight ? players.indexOf(p) >= 0 && !p.gmldead :
            p === players[i] &&
            cached.positions[i] === Number(p.gmlposition) &&
            (defense.liveSnap ||
              Math.abs(cached.startYs[i] - Number(p.y)) < 18);
        })) return cached.bySlot;
    var bySlot = Object.create(null);
    var remaining = players.slice();
    // Assign all eligible receivers once before adding any help coverage.
    // This includes WR3 in trips/bunch, rather than assigning two DBs to WR1.
    // Reserve underneath coverage first: CBs handle the outside WRs, then
    // OLBs handle slot WRs and flats, MLB handles TE/RB. Safeties are help,
    // never the ONLY primary match for an eligible receiver when a linebacker
    // is free. Cover 2 uses this same assignment order as Cover 0/1/3.
    var order = [7, 8, 5, 6, 10, 9, 11];
    var optimizedUnderneath=null;
    order.forEach(function (slot) {
      if(slot===5 && remaining.length&&remaining.length<=3) {
        var remainingSlots=[5,6,10].filter(function(s){
          return !blitzing(cont,s);
        });
        if(remainingSlots.length>=remaining.length)
          optimizedUnderneath=bestUnderneathTargets(remaining,mid,remainingSlots);
      }
      if (blitzing(cont, slot) || isDeepSafety({gmlinum:slot},cont)) return;
      var target = null;
      if (remaining.length) {
        if (optimizedUnderneath && (slot===5||slot===6||slot===10)) {
          target=optimizedUnderneath[slot] || null;
        } else if (slot === 7 || slot === 8) {
          var outside = remaining.filter(function (r) { return Number(r.gmlposition) === 4; })
            .sort(function (a,b) { return Number(a.y)-Number(b.y); });
          target = outside.length ?
            (slot === 7 ? outside[0] : outside[outside.length-1]) :
            targetForSlot(slot, remaining, mid);
        } else if (slot === 5 || slot === 6) {
          var wide = remaining.filter(function (r) { return Number(r.gmlposition) === 4; });
          target = wide.length ? targetForSlot(slot, wide, mid) :
            targetForSlot(slot, remaining, mid);
        } else {
          target = targetForSlot(slot, remaining, mid);
        }
      }
      bySlot[slot] = target;
      var index = remaining.indexOf(target);
      if (index >= 0) remaining.splice(index, 1);
    });
    // A late safety assignment does not replace the primary underneath match.
    // Expose any uncovered targets so zones can recruit a free help defender.
    cont.rbDefenseUncovered = remaining.slice();
    var assignedTargets = new Set();
    for (var assignedSlot in bySlot)
      if (bySlot[assignedSlot]) assignedTargets.add(bySlot[assignedSlot]);
    cont.rbDefenseAssignedTargets = assignedTargets;
    cont.rbDefenseAssignments = { serial: serial, pressureKey: pressureKey, bySlot: bySlot,
      players:players.slice(),
      positions:players.map(function (p) { return Number(p.gmlposition); }),
      startYs:players.map(function (p) { return Number(p.y); }) };
    var wide = players.filter(function (p) { return Number(p.gmlposition) === 4; })
      .sort(function (a, b) { return a.y-b.y; });
    cont.rbDefenseDeepLanes = wide.length >= 3 ? [wide[0].y, wide[1].y, wide[wide.length-1].y] : null;
    return bySlot;
  }
  function depthForCoverage(coverage) {
    return shellDepth(coverage === 0 ? 1 :
      coverage === 1 ? 4.5 :
      coverage === 2 ? 2.5 :
      coverage === 3 ? 7.5 : 13, 1);
  }
  function clampX(x) { return clamp(x, 280, 2320); }
  // Pre-snap alignment stays inside the goal lines; live coverage may
  // pursue to the back of the end zone (back lines x=100/2500).
  function clampLiveX(x) { return clamp(x, 115, 2485); }
  function lineOffset(slot, front, strong) {
    // Keep all four rushers over the five-man OL surface. Even the spread
    // and under looks stay inside the tackles instead of widening into space.
    var standard = {1: -12, 2: 12, 3: -24, 4: 24};
    var pinched = {1: -9, 2: 9, 3: -18, 4: 18};
    var spread = {1: -15, 2: 15, 3: -28, 4: 28};
    var underLeft = {1: -10, 2: -22, 3: -30, 4: 20};
    var underRight = {1: 10, 2: 22, 3: 30, 4: -20};
    if (front === 'pinched') return pinched[slot];
    if (front === 'spread') return spread[slot];
    if (front === 'under') return (strong < 0 ? underLeft : underRight)[slot];
    return standard[slot];
  }
  function baseAlignment(p, cont) {
    if (!p || !cont || !cont.rbDefensePreset) return;
    p.rbDefenseZoneMatch = null;
    p.rbCoverageCatchup = null;
    p.rbDBMatchedTarget = null;
    p.rbDBUnderSince = 0;
    p.rbDBUnderConfirmed = false;
    p.rbTackleBrakeFrames = 0;
    p.rbTackleBrakeCooldown = 0;
    p.rbRunRead = null;
    p.rbContestTried = false;
    p.rbDBPassBreakActive = false;
    var slot=slotOf(p), dir=driveDir(cont,p);
    var owners=assignments(cont,true), receivers=offense(), qb=quarterback(offensivePlayers());
    var spot=slot>=5?spacedAlignment(cont,dir,owners,receivers,qb)[slot]:
      idealAlignment(slot,cont,dir,owners,receivers,qb);
    if(!spot)return;
    p.gmlposition=spot.position;
    p.x=spot.x;
    p.y=spot.y;
    p.depth=-Number(p.y)*10+(Number(p.gmlrandyards)||0)*0.1;
  }
  function idealAlignment(slot,cont,dir,owners,receivers,qb) {
    var mid = middleY(cont), scrim = scrimmageX(cont);
    var coverage = Number(cont.rbDefenseCoverage);
    var look = cont.rbDefenseLooks || {front:'balanced', lb:'standard', db:'off'};
    var strong = strongSide(receivers, mid);
    cont.rbDefenseStrongSide = strong;
    var position=0, x = scrim + 20 * dir, y = mid, receiver = owners[slot] || null;
    var underCenter = qb && Math.abs(qb.x - scrim) <= 35;

    if (slot >= 1 && slot <= 4) {
      position = 6;
      y = mid + lineOffset(slot, look.front, strong);
    } else if (slot === 5 || slot === 6 || slot === 10) {
      position = 7;
      var lbDepth = coverage === 0 ?
        (slot === 10 ? 5 : 2) :
        coverage === 1 ? 4 :
        coverage === 2 ? 4.5 :
        coverage === 3 ? 4 : 6;
      if (look.lb === 'mugged') lbDepth = Math.max(1, lbDepth - 1);
      if (look.lb === 'dropped') lbDepth += 2.5;
      lbDepth = shellDepth(lbDepth, underCenter ? 4 : 2);
      x = scrim + lbDepth * 20 * dir;
      var lbWidth = look.lb === 'stacked' ? 36 :
        look.lb === 'mugged' ? 28 : look.lb === 'dropped' ? 72 : 54;
      y = slot === 5 ? mid - lbWidth : slot === 6 ? mid + lbWidth : mid;
      // Place LBs in the actual assignment's release lane, including TE,
      // backs, stacked WRs and wide splits. Don't line them on the wrong hash.
      if (receiver && Number(receiver.gmlposition) >= 2 &&
          Number(receiver.gmlposition) <= 4)
        y = Number(receiver.y);
    } else if (slot === 7 || slot === 8 || slot === 9) {
      // Slot 9 is the underneath/rotating safety, never another corner.
      position = slot === 9 ? 9 : 8;
      var dbDepth = depthForCoverage(coverage);
      if (coverage === 1 && look.db === 'pressed') dbDepth = 1;
      if (coverage === 3 && look.db === 'off') dbDepth = shellDepth(9, 1);
      if (receiver) {
        // Always anchor the pre-snap cushion to the LOS. A receiver can still
        // have stale route coordinates when this lineup is generated; using
        // his live X once placed corners 20-30 yards off their assignment.
        var releaseX = clamp((Number(receiver.x)-scrim)*dir,-38,12);
        x = scrim + (dbDepth*20+releaseX)*dir;
        if ((x - scrim) * dir < 12) x = scrim + 12 * dir;
        y = Number(receiver.y);
        if (look.db === 'inside') y += y < FIELD_CENTER_Y ? 12 : -12;
      } else {
        x = scrim + dbDepth * 20 * dir;
        y = slot === 7 ? mid - 120 : slot === 8 ? mid + 120 : mid;
      }
      if (coverage === 2 && slot === 9) {
        x = scrim + shellDepth(11) * 20 * dir;
        y = FIELD_CENTER_Y - 100;
      }
      if (slot === 9 && !receiver && coverage !== 2 && coverage !== 4) {
        // Rotate into the upper seam, not the MLB's central click target.
        x = scrim + shellDepth(coverage === 0 ? 2 : 7) * 20 * dir;
        y = FIELD_CENTER_Y - 112;
      }
    } else if (slot === 11) {
      position = 9;
      var safetyDepth = coverage === 0 ? 2 :
        coverage === 1 ? 13.5 :
        coverage === 2 ? 11 :
        coverage === 3 ? 13 : 16.5;
      x = scrim + shellDepth(safetyDepth) * 20 * dir;
      if (coverage === 0 && underCenter) x = scrim + 80 * dir;
      // Cover 0's shallow safety previously overlapped the central MLB.
      // Offset his lane so both remain individually selectable.
      y = coverage === 2 ? FIELD_CENTER_Y + 84 :
        coverage === 0 ? FIELD_CENTER_Y + 100 : FIELD_CENTER_Y;
      if (coverage === 3 && cont.rbDefenseDeepLanes) y = cont.rbDefenseDeepLanes[1];
      if (coverage === 0 && receiver) y = number(receiver.y,mid);
    }
    if (slot >= 7 && slot <= 9 && (x - scrim) * dir < 12) x = scrim + 12 * dir;
    // Preserve distinct click targets even when matching a tight formation:
    // linebackers occupy their own lane, and safety rotations are behind them.
    if (slot === 5 || slot === 6 || slot === 10) {
      var minY = slot === 5 ? mid - 72 : slot === 6 ? mid + 72 : mid;
      if (slot !== 10 && !receiver && Math.abs(y-mid) < 52) y = minY;
    }
    if (slot === 9 && !receiver) {
      var mlbX = scrim + shellDepth(coverage === 0 ? 5 :
        coverage === 1 ? 4 : coverage === 2 ? 5 : coverage === 3 ? 5.5 : 7) * 20 * dir;
      if (Math.abs(x-mlbX)<65 && Math.abs(y-mid)<82) y = FIELD_CENTER_Y-112;
    }
    if (slot === 5) y -= 9; else if (slot === 6) y += 9;
    else if (slot === 7) y -= 8; else if (slot === 8) y += 8;
    if (slot >= 5 && blitzing(cont, slot)) {
      // Show the called extra pressure near the line instead of deep in coverage.
      x = scrim + dir * (slot === 11 ? 42 : 26);
    }
    return {x:clampX(x),y:fieldY(y),position:position};
  }
  // Assignments are independent of the visual spacing pass. Stagger
  // defenders in depth rather than moving them away from their receiver.
  // Compute the complete set in slot order so native spawn order does
  // not change the result, and keep the four DL in their original front.
  function spacedAlignment(cont,dir,owners,receivers,qb) {
    var slots=[5,6,7,8,9,10,11], ideal=Object.create(null), result=Object.create(null), placed=[];
    var scrim=scrimmageX(cont), minDepth=12, separation=24;
    slots.forEach(function(slot){ideal[slot]=idealAlignment(slot,cont,dir,owners,receivers,qb);});
    slots.sort(function(a,b){
      function priority(s){return isDeepSafety({gmlinum:s},cont)?0:blitzing(cont,s)?1:owners[s]?2:3;}
      return priority(a)-priority(b)||a-b;
    });
    slots.forEach(function(slot){
      var base=ideal[slot], receiver=owners[slot], deep=isDeepSafety({gmlinum:slot},cont), blitz=blitzing(cont,slot);
      var best=null,bestCost=Infinity,bestFallback=null,bestGap=-Infinity;
      var yOffsets=[0,-6,6,-12,12,-18,18,-24,24,-30,30,-36,36];
      var xOffsets=deep?[0,12,24,36,48]:blitz?[0,8,-8,16,-16]:[0,12,24,36,48,60,72,84,-12,-24,-36,-48,-60];
      for(var i=0;i<xOffsets.length;i++)for(var j=0;j<yOffsets.length;j++){
        var x=clampX(base.x+dir*xOffsets[i]), y=fieldY(base.y+yOffsets[j]);
        if((x-scrim)*dir<Math.min(minDepth,(base.x-scrim)*dir))continue;
        if(receiver&&Math.abs(y-Number(receiver.y))>15)continue;
        if(deep&&Math.abs(y-base.y)>18)continue;
        var gap=placed.reduce(function(min,p){return Math.min(min,Math.hypot(x-p.x,y-p.y));},Infinity);
        var cost=Math.abs(x-base.x)+Math.abs(y-base.y)*1.7+(xOffsets[i]<0?8:0);
        var candidate={x:x,y:y,position:base.position};
        if(gap>bestGap){bestGap=gap;bestFallback=candidate;}
        if(gap>=separation&&cost<bestCost){bestCost=cost;best=candidate;}
      }
      var chosen=best||bestFallback||base;
      placed.push(chosen);result[slot]=chosen;
    });
    return result;
  }

  function commitPlan(cont) {
    var situation = classify(cont);
    var coverage = chooseCoverage(cont, Math.random());
    // Cover 2 cannot send a fifth rusher and keep two deep safeties plus
    // five receiver matches. Rotate some calls into a pressure-capable shell.
    if (coverage === 2 && Math.random() < 0.38) coverage = Math.random() < 0.65 ? 1 : 3;
    var looks = chooseLooks(cont, situation, coverage);
    cont.rbDefenseSituation = situation;
    cont.rbDefenseCoverage = coverage;
    cont.rbDefensePreset = names[coverage];
    cont.rbDefensePlanSerial = (Number(cont.rbDefensePlanSerial) || 0) + 1;
    cont.rbDefenseAssignments = null;
    cont.rbDefenseDeepLanes = null;
    cont.rbDefenseLooks = looks;
    cont.rbDefenseStrongSide = strongSide(offense(), middleY(cont));
    cont.rbDefenseBlitz = chooseBlitz(cont, coverage, situation);
    cont.rbDefenseBlitzSlots = cont.rbDefenseBlitz.slots;
    // Preserve the native 0-3 value range. Prevent uses Cover 3's engine mode
    // with its own deeper alignment and four-quarter zone behavior below.
    cont.gmldefensive_cover = coverage === 4 ? 3 : coverage;
    return cont.rbDefensePreset;
  }

  var originalChoose = root.gml_Script_s_choose_defensive_formation;
  if (typeof originalChoose === 'function') {
    root.gml_Script_s_choose_defensive_formation = function (inst, other) {
      var allControllers = controllers();
      allControllers.forEach(function (cont) {
        if (cont && Number(cont.gmldown) > 4 && Number(cont.gmldown) !== 6) {
          cont.rbDefensePreset = null;
          cont.rbDefenseCoverage = null;
          cont.rbDefenseAssignments = null;
          cont.rbDefenseBlitzSlots = [];
        }
      });
      var active = allControllers.filter(function (cont) {
        return cont && (Number(cont.gmldown) <= 4 ||
           (Number(cont.gmldown) === 6 && Number(cont.gmlkicking || 0) === 0));
      });
      if (!active.length) return originalChoose.apply(this, arguments);
      for (var i = 0; i < active.length; i++) commitPlan(active[i]);
    };
  }

  var originalPosition = root.gml_Script_s_set_position_defense;
  if (typeof originalPosition === 'function') {
    root.gml_Script_s_set_position_defense = function (inst, other) {
      var result = originalPosition.apply(this, arguments);
      var conts = controllers(), cont = null;
      for (var i = 0; i < conts.length; i++) {
        if (conts[i] && conts[i].rbDefensePreset) { cont = conts[i]; break; }
      }
      if (cont) {
        baseAlignment(inst, cont);
        // Native position setup can reuse a sprite facing from the prior
        // possession in fixed-direction games. Defenders face the offense.
        var facing = -driveDir(cont, inst);
        inst.gmlfacing = facing;
        inst.gmlgoalline_attack = facing === 1 ? 2300 : 300;
        inst.gmlgoalline_defend = facing === 1 ? 300 : 2300;
      }
      return result;
    };
  }

  function resolveId(value) {
    if (!value || value === -4) return null;
    if (typeof value === 'object') return value;
    try {
      var found = root.GetWithArray(value);
      return found && found.length ? found[0] : null;
    } catch (_) { return null; }
  }
  function currentBall() {
    try { return defense.ball ? defense.ball() : null; } catch (_) { return null; }
  }
  function setMove(p, tx, ty, maxForce) {
    // Keep AI destinations inside the playable end-zone backs.
    tx = clamp(Number(tx), 115, 2485);
    // Two-point coverage has only a short field. Leave room to decelerate
    // before the back line, rather than backpedaling out of the end zone.
    var active = controllers()[0];
    if (active && Number(active.gmldown) === 6 && Number(active.gmlkicking || 0) === 0) {
      var dir = driveDir(active,p);
      var edge = dir === 1 ? 2450 : 150;
      tx = dir === 1 ? Math.min(tx,edge) : Math.max(tx,edge);
      if ((Number(p.x)-edge)*dir >= -6 && Number(p.hspeed)*dir > 0) p.hspeed = 0;
    }
    var dx = Number(tx) - Number(p.x), dy = Number(ty) - Number(p.y);
    var distance = Math.hypot(dx, dy);
    if (!Number.isFinite(distance) || distance < 7) {
      p.gmljforce = 0;
      return;
    }
    var direction;
    try { direction = root.point_direction(p.x, p.y, Number(tx), Number(ty)); }
    catch (_) { direction = Math.atan2(dy, dx) * 180 / Math.PI; }
    p.gmljdir = direction;
    p.gmljforce = clamp(Math.max(0.22, distance / 36), 0.22,
      Math.max(number(maxForce, 0.84), coverageParityForce(p, active)));
  }

  // Coverage parity (on from the Program Builder launch; its debug switch
  // was retired Dec 15, coverageParity is a fixed knob).
  // Coverage steering caps a DB's stride at 82% (dbLeverageMove), tuned so
  // CPU corners, who carry the difficulty speed buff, trail YOUR receivers a
  // little. The same steering runs YOUR corners and safeties when the CPU
  // has the ball, but they get no buff while CPU receivers do (x1.13 on an
  // even All-American Realism game, more as the CPU gets better), so an
  // equal-rated DB ran ~70% of the receiver's top speed and every route
  // ended wide open. With the toggle, while the CPU has the ball and the
  // pass is not yet caught, your AI DBs and safeties may stride up to the
  // pace that puts them at knob parityRatio of an equal-rated CPU receiver,
  // the same edge a CPU DB has over your receiver (~0.93). Ratings still
  // decide it: a faster receiver still separates. Offline only; runs,
  // pursuit and your selected defender are unchanged.
  var PARITY = {ratio: 0.93, stride: 1.04};
  if (root.RBC27) {
    root.RBC27.knobs('CPU offense + difficulty', [
      {key: 'coverageParity', label: 'Coverage parity: your AI corners and safeties keep pace with CPU receivers the way CPU DBs keep pace with yours', toggle: true, on: true, fixed: true},
      {key: 'parityRatio', label: 'Coverage parity: your DB top speed vs an equal-rated CPU receiver', min: 0.7, max: 1.1, step: 0.01, base: PARITY.ratio, plain: true, fixed: true}
    ]);
    if (typeof root.RBC27.feature === 'function') root.RBC27.feature({id: 'coverageParity', area: 'gameplay', name: 'Coverage parity for your DBs',
      default: true, online: 'off', tuning: {parityRatio: PARITY.ratio}});
  }
  var parityWr = {frame: -1, buff: 0};
  function cpuReceiverBuff() {
    // Average speed buff of the CPU's WR/TE on the field (gameplay-ratings
    // sets rbGameplaySpeedBuff: difficulty/Realism buff x the 0.90 receiver
    // trim). Cached per step.
    var stamp = Number(root.__rbFrameCounter) || Date.now();
    if (parityWr.frame === stamp) return parityWr.buff;
    var sum = 0, n = 0;
    offensivePlayers().forEach(function (r) {
      var pos = Number(r && r.gmlposition);
      if (!r || r.gmldead || (pos !== 3 && pos !== 4)) return;
      var b = Number(r.rbGameplaySpeedBuff);
      if (Number.isFinite(b) && b > 0) { sum += b; n++; }
    });
    parityWr.frame = stamp;
    parityWr.buff = n ? sum / n : 0;
    return parityWr.buff;
  }
  function coverageParityForce(p, cont) {
    var R = root.RBC27;
    if (!p || p.gmloffense || !cont || !R || typeof R.on !== 'function' || !R.on('coverageParity')) return 0;
    var pos = Number(p.gmlposition);
    if ((pos !== 8 && pos !== 9) || p === defense.selected) return 0;
    var human = Number(cont.gmlhuman_team), possession = Number(cont.gmlpossession);
    if ((human !== 0 && human !== 1) || possession !== 1 - human) return 0;
    var ball = currentBall(), state = number(ball && ball.gmlstate, -1);
    if (!ball || ball.gmlis_dead || (state !== 2 && state !== 3)) return 0;
    var wr = cpuReceiverBuff(), own = number(p.rbGameplaySpeedBuff, 1);
    if (!(wr > 0) || !(own > 0)) return 0;
    var ratio = Number(R.value('coverageParity', 'parityRatio'));
    if (!Number.isFinite(ratio)) ratio = PARITY.ratio;
    return clamp(ratio * wr / own * PARITY.stride, 0, 1.4);
  }

  // Native switch_drivedirection flips every sprite even when a fixed
  // Left/Right option leaves the controller direction unchanged. Restore
  // the original facings on those no-op switches (including INT changes);
  // real direction switches retain GameMaker's original mirror behavior.
  var originalSwitchDrive = root.gml_Script_s_switch_drivedirection;
  if (typeof originalSwitchDrive === 'function') {
    root.gml_Script_s_switch_drivedirection = function (inst, other) {
      var matchController = controllers()[0];
      var beforeDir = matchController && Number(matchController.gmldrivedir);
      var onField = list(0x0000006b);
      var result = originalSwitchDrive.apply(this, arguments);
      if (matchController && (beforeDir === 1 || beforeDir === -1) &&
          Number(matchController.gmldrivedir) === beforeDir) {
        // In fixed Left/Right mode possession may change without changing
        // gmldrivedir. Restore each player's NEW role-facing, not their old
        // facing: restoring the old value can send the next CPU offense
        // toward the wrong end zone.
        onField.forEach(function (p) {
          if (!p || p.gmldead) return;
          var facing = p.gmloffense ? beforeDir : -beforeDir;
          p.gmlfacing = facing;
          p.gmlgoalline_attack = facing === 1 ? 2300 : 300;
          p.gmlgoalline_defend = facing === 1 ? 300 : 2300;
        });
      }
      return result;
    };
    // Mirror the overridden script through GameMaker's numeric dispatch.
    if (root.JSON_game && Array.isArray(root.JSON_game.Scripts)) {
      var switchIndex = root.JSON_game.Scripts.indexOf(originalSwitchDrive);
      if (switchIndex >= 0)
        root.JSON_game.Scripts[switchIndex] =
          root.gml_Script_s_switch_drivedirection;
    }
  }

  // Field goals are kicked behind a line of blockers. On the actual snap,
  // defenders attack those blockers rather than tracking the kicker's
  // backward starting position. PAT (gmlkicking=2) remains fully native.
  function rushFieldGoalLine(p, cont, ball, players) {
    if (!p || !cont || !ball || Number(cont.gmlkicking) !== 1 ||
        [18, 2, 3].indexOf(Number(ball.gmlstate)) < 0 || ball.gmlis_dead)
      return false;
    if (p.gmltackling && p.gmltackling !== -4) {
      var engaged = resolveId(p.gmltackling);
      if (engaged && !engaged.gmldead &&
          Math.hypot(Number(engaged.x)-Number(p.x),
            Number(engaged.y)-Number(p.y)) < 55) return true;
    }
    var dir = driveDir(cont, p), nearest = null, best = Infinity;
    for (var i = 0; i < players.length; i++) {
      var lineman = players[i];
      if (!lineman || lineman.gmldead ||
          !Number.isFinite(Number(lineman.x)) ||
          Math.abs(Number(lineman.x)-scrimmageX(cont)) > 85 ||
          Number(lineman.gmlposition) === 1)
        continue;
      var score = Math.abs(Number(lineman.y)-Number(p.y)) +
        (Number(lineman.gmlposition) === 5 ? 0 : 45);
      if (score < best) { best = score; nearest = lineman; }
    }
    // Attack the actual OL surface from the rusher's current side of it.
    // Do not derive the rush vector from a facing left over by a prior drive.
    var lineX = nearest ? Number(nearest.x) : scrimmageX(cont);
    var towardLine = Math.sign(lineX-number(p.x,lineX)) || -dir;
    var tx = lineX + towardLine * 18;
    var ty = nearest ? Number(nearest.y) : number(p.y, middleY(cont));
    setMove(p, clampX(tx), fieldY(ty), 1.06);
    return true;
  }

  // The return goes opposite the offense's direction at the moment of the
  // throw. Capture it in flight: possession metadata can flip on an INT.
  // One football object is reused. Each new thrown ball must snapshot the
  // offense's CURRENT drive direction before a catch can flip possession.
  function capturePassFlight(cont, ball) {
    if (!cont || !ball || Number(cont.gmlstate) !== 2 ||
        Number(cont.gmlkicking) !== 0) return;
    if (Number(ball.gmlstate) === 3)
      cont.rbDefensePassPlanSerial = Number(cont.rbDefensePlanSerial) || 0;
    if (Number(ball.gmlstate) !== 3) {
      if (cont.rbPassFlightBall === ball) cont.rbPassFlightActive = false;
      return;
    }
    if (!cont.rbPassFlightActive || cont.rbPassFlightBall !== ball) {
      cont.rbPassFlightBall = ball;
      cont.rbPassFlightActive = true;
      cont.rbPassOriginalDriveDir = driveDir(cont);
      ball.rbPassOriginalDriveDir = cont.rbPassOriginalDriveDir;
      ball.rbPassThrowingTeam = Number(cont.gmlpossession);
      ball.rbInterceptionReturnDir = 0;
      // The same football instance is reused each down. Reset samples and
      // reaction clocks for every new throw, not merely the first pass.
      ball.rbDefenseFlightSample = null;
      ball.rbDefenseArrivalCache = null;
      ball.rbDefenseFlightVelocity = null;
      ball.rbDefenseFlightAge = 0;
      ball.rbDefenseFlightSequence = (Number(ball.rbDefenseFlightSequence) || 0) + 1;
    }
  }
  function interceptionHolder(cont, ball) {
    if (!cont || !ball || ball.gmlis_dead ||
        Number(cont.gmlstate) !== 2 || Number(cont.gmlkicking) !== 0 ||
        Number(cont.gmldown) > 4 || Number(ball.gmlstate) !== 5 ||
        cont.rbPassFlightBall !== ball) return null;
    var carrier = resolveId(ball.gmlholder);
    return carrier && !carrier.gmloffense && !carrier.gmldead ? carrier : null;
  }
  function interceptionReturnDirection(cont, p) {
    // The ball keeps the throwing team's direction even when the controller
    // flips possession before the first returner's movement update.
    var b = currentBall();
    var cached = number(b && b.rbInterceptionReturnDir, 0);
    if (cached === 1 || cached === -1) return cached;
    var thrownDir = number(b && b.rbPassOriginalDriveDir, 0);
    if (thrownDir !== -1 && thrownDir !== 1)
      thrownDir = number(cont && cont.rbPassOriginalDriveDir, 0);
    var dir = thrownDir !== -1 && thrownDir !== 1 ?
      (number(p && p.gmlfacing, -driveDir(cont, p)) === -1 ? -1 : 1) :
      -thrownDir;
    if (b) b.rbInterceptionReturnDir = dir;
    return dir;
  }
  var CPU_RETURN_FORCE = 0.88;
  if (root.RBC27) root.RBC27.knobs('Defense: your defender', [
    {key: 'cpuInterceptionReturnForce', label: 'CPU interception return movement', base: CPU_RETURN_FORCE, fixed: true}
  ]);
  function steerInterceptionReturn(p, cont, holder) {
    if (!p || !holder || holder.gmldead) return;
    var dir = interceptionReturnDirection(cont, p);
    if (p === holder || (p.id != null && holder.id != null && p.id === holder.id)) {
      // The interceptor is now the ballcarrier; send him toward the *other*
      // end zone rather than reusing the offense's pre-pick route.
      p.gmlfacing = dir;
      p.gmlgoalline_attack = dir === 1 ? 2300 : 300;
      p.gmlgoalline_defend = dir === 1 ? 300 : 2300;
      // A downfield X target supplies forward movement instead of the
      // native returner's vertical-only sideline scan.
      var b = currentBall(), human = Number(cont.gmlhuman_team);
      var cpuReturn = root.RBC27 && !root.RBC27.bothHuman() && b &&
        (human === 0 || human === 1) && b.rbPassThrowingTeam === human;
      setMove(p, clampX(number(p.x, 1300) + dir * 170),
        fieldY(number(p.y, 300)), cpuReturn ?
          number(root.RBC27Knobs && root.RBC27Knobs.knob('cpuInterceptionReturnForce'), CPU_RETURN_FORCE) : 1);
      return;
    }
    // Other defenders escort the return toward the new scoring end zone.
    var leadX = number(holder.x, number(p.x, 1300)) + dir * 85;
    var laneY = number(holder.y, number(p.y, 300));
    var offset = clamp(number(p.y, laneY) - laneY, -65, 65);
    setMove(p, clampX(leadX), fieldY(laneY + offset), 0.9);
  }
  // The CPU interceptor's native movement comes through get_destination,
  // which can bypass the ordinary defensive coverage AI entirely.
  var originalDestination = root.gml_Script_s_get_destination;
  if (typeof originalDestination === 'function') {
    root.gml_Script_s_get_destination = function (p, other) {
      var result = originalDestination.apply(this, arguments);
      var cont = controllers()[0], ball = currentBall();
      capturePassFlight(cont, ball);
      var carrier = interceptionHolder(cont, ball);
      if (carrier && p && !p.gmldead && !(defense.selected === p && defense.liveSnap)) {
        if (p.gmloffense) {
          // The original offense has become the pursuit unit. In particular
          // the QB must leave the dropback spot and take a tackling angle.
          var target = interceptPoint(p, carrier) || carrier;
          setMove(p, target.x, fieldY(target.y), 1);
        } else {
          steerInterceptionReturn(p, cont, carrier);
        }
      }
      return result;
    };
    if (root.RBC27 && root.RBC27.layer) root.RBC27.layer('s_get_destination', 'gameplay/defense-rework', originalDestination);
  }
  function quarterback(players) {
    for (var i = 0; i < players.length; i++)
      if (Number(players[i].gmlposition) === 1) return players[i];
    return null;
  }
  function blitzing(cont, slot) {
    var slots = cont && cont.rbDefenseBlitzSlots;
    if (!Array.isArray(slots) || slots.indexOf(slot) < 0) return false;
    var shell=Number(cont && cont.rbDefenseCoverage);
    // Keep the roof even if an older plan or an online snapshot contains
    // a safety-pressure call. Cover 2 has two deep safeties, Cover 3 has
    // one, Cover 1 has a free safety; Prevent holds both safeties deep.
    if(slot===11 && shell!==0)return false;
    if(slot===9 && (shell===2 || shell===4))return false;
    // Never steal one of the five primary coverage bodies when all five
    // eligible receivers are present, regardless of the shell or call time.
    // Cover 0 can rotate both safeties into man coverage; Cover 1/3
    // can rotate the underneath safety while retaining the deep safety.
    if ([5,6,7,8,10].indexOf(slot)>=0 && offense().length>=5 &&
        (shell===2 || shell===4)) return false;
    if (shell===3 && slot>=5 && slots.filter(function(s){return s>=5;})[0]!==slot) return false;
    var coverage = Number(cont && cont.rbDefenseCoverage);
    if (coverage !== 0 && coverage !== 1) return true;
    // The formation is sometimes chosen before offensive player instances
    // exist. Recheck manpower at alignment and on live snaps, not just at call.
    if (slot <= 4) return true;
    if (coverage === 1 && slot === 11) return false;
    var extras = slots.filter(function (s) {
      return s >= 5 && s <= 11 && !(coverage === 1 && s === 11);
    });
    return extras.indexOf(slot) < Math.max(0,
      (coverage === 0 ? 7 : 6) - offense().length);
  }
  function rubberBand(p, target, cont) {
    // Corners should not receive extra catch-up acceleration while matching
    // routes; legitimate separation on cuts needs to survive for a throw.
    if (p && Number(p.gmlposition)===8 &&
        Number((currentBall()||{}).gmlstate)===2) return;
    if (!p || !target || !defense.liveSnap || !Array.isArray(defense.players) ||
        defense.players.indexOf(p) < 0) return;
    var distance = Math.hypot(Number(target.x) - Number(p.x), Number(target.y) - Number(p.y));
    var behind = (Number(target.x) - Number(p.x)) * driveDir(cont, p) > 0;
    if (!behind || distance <= 72 || distance > 400) return;
    p.gmljforce = Math.min(1.06, Math.max(0, number(p.gmljforce, 0)) * 1.10);
    // Match the native CPU chase aid with a small acceleration increase while
    // the AI is already moving toward a receiver/carrier. Direction decisions
    // remain with coverage logic; this only helps close an existing gap.
    var liveBall = currentBall();
    if (liveBall && Number(liveBall.gmlstate) === 5 &&
        resolveId(liveBall.gmlholder) === target) return; // Native carrier aid already handles this case.
    var vx = number(p.hspeed, 0), vy = number(p.vspeed, 0);
    var speed = Math.hypot(vx, vy), accel = number(p.gmlmy_accel, 0);
    var dx = Number(target.x) - Number(p.x), dy = Number(target.y) - Number(p.y);
    if (speed < 0.25 || accel <= 0 || (vx * dx + vy * dy) / (speed * distance) < 0.58) return;
    var extra = accel * 0.08 * Math.min(1, Math.max(0, number(p.gmljforce, 0)));
    p.hspeed = vx + vx / speed * extra;
    p.vspeed = vy + vy / speed * extra;
  }
  // Recognition delay is stamina-dependent; after it expires a beaten
  // defender turns and accelerates toward the receiver, not a static zone.
  function recoverCoverage(p, cont, target) {
    if (!p || !target || target.gmldead || !cont ||
        Number(cont.gmlstate) !== 2) return;
    var ball = currentBall(), state = number(ball && ball.gmlstate, -1);
    if (!ball || ball.gmlis_dead || [2, 3, 19].indexOf(state) < 0) {
      p.rbCoverageCatchup = null;
      return;
    }
    var dx = number(target.x, p.x) - number(p.x, 0);
    var dy = number(target.y, p.y) - number(p.y, 0);
    var distance = Math.hypot(dx, dy);
    if (dx * driveDir(cont, target) <= 25 || distance <= 52) {
      p.rbCoverageCatchup = null;
      return;
    }
    var recovery = p.rbCoverageCatchup;
    if (!recovery || recovery.target !== target) {
      recovery = {target:target, frames:0, ready:false};
      p.rbCoverageCatchup = recovery;
    }
    if (!recovery.ready) {
      recovery.frames++;
      var stamina = clamp(number(p.gmlstamina, 5), 1, 10);
      if (recovery.frames < Math.round(13 - stamina * 0.9)) return;
      recovery.ready = true;
    }
    var corner=Number(p.gmlposition)===8;
    var lead = clamp(distance / (corner?34:24), 3, corner?8:12);
    setMove(p, clampLiveX(number(target.x, p.x) +
      number(target.hspeed, 0) * lead),
      fieldY(number(target.y, p.y) + number(target.vspeed, 0) * lead),
      corner?0.85:1.08);
  }

  function rushLane(slot, packageName) {
    var base = {1:-22, 2:-7, 3:7, 4:22}[slot] || 0;
    if (packageName === 'strong-edge') return slot === 1 ? -36 : base;
    if (packageName === 'weak-edge') return slot === 4 ? 36 : base;
    if (packageName === 'double-a-gap' || packageName === 'mike-a-gap')
      return slot === 2 ? -4 : slot === 3 ? 4 : base;
    if (packageName === 'overload')
      return slot <= 2 ? -18 : 18;
    return base;
  }
  // Give one end outside leverage while the other three rush normally.
  // The contain side is set by the called front and stays put for the snap.
  function containPocket(p, cont, qb, packageName, distance) {
    if (distance <= 26 || !coordinatedPass(cont, currentBall())) return false;
    var slot = slotOf(p);
    var edge = packageName === 'strong-edge' ? 4 : packageName === 'weak-edge' ? 1 :
      (Number(cont.rbDefensePlanSerial) % 2 ? 1 : 4);
    if (slot !== edge) return false;
    var side = slot === 1 ? -1 : 1, center = middleY(cont), dir = driveDir(cont, qb);
    // Get to the QB's outside shoulder without crossing underneath a
    // blocker. As he steps up, leave the middle to the interior rushers.
    var lateral = center + side * Math.max(42, (number(qb.y, center) - center) * side + 48);
    setMove(p, qb.x + dir * 12, fieldY(lateral), 1);
    return true;
  }
  function rush(p, cont, players, packageName) {
    var qb = quarterback(players);
    if (!qb) { p.gmljforce = 0; return; }
    var distance = Math.hypot(qb.x - p.x, qb.y - p.y);
    if (containPocket(p, cont, qb, packageName, distance)) return;
    var lane = distance > 100 ? rushLane(slotOf(p), packageName) : 0;
    var lead = clamp(distance / 30, 0, 8);
    setMove(p, qb.x + number(qb.hspeed, 0) * lead,
      fieldY(qb.y + number(qb.vspeed, 0) * lead + lane), 1);
    // At contact, keep pressing the actual holder for native tackle checks.
    if (distance < 10) p.gmljforce = 1;
  }
  function nearestInZone(spec, players, baseX, preferred) {
    var best = null, bestScore = Infinity;
    for (var i = 0; i < players.length; i++) {
      var target = players[i], pos = Number(target.gmlposition);
      if (pos < 2 || pos > 4 || target.gmldead) continue;
      var lateral = Math.abs(Number(target.y) - spec.y);
      var depthDistance = Math.abs(Number(target.x) - baseX);
      // Match routes entering the zone and carry them briefly through its
      // edge. The previous strict lateral check ignored crossing routes as
      // soon as they moved past the landmark.
      if (lateral > spec.width / 2 + 52 ||
          depthDistance > (spec.deep ? 370 : 190)) continue;
      var score = lateral + depthDistance * 0.42;
      if (target === preferred) score -= spec.deep ? 180 : 36;
      if (score < bestScore) { bestScore = score; best = target; }
    }
    return best;
  }
  function zoneSpec(p, cont) {
    var slot = slotOf(p), coverage = Number(cont.rbDefenseCoverage);
    var dir = driveDir(cont, p), scrim = scrimmageX(cont);
    var depth = 5, y = FIELD_CENTER_Y, width = 170;
    if (coverage === 1 && slot === 11) {
      depth=13.5; width=290;
    } else if (coverage === 2) {
      if (slot === 7) { depth=3; y=FIELD_CENTER_Y-140; width=170; }
      else if (slot === 8) { depth=3; y=FIELD_CENTER_Y+140; width=170; }
      else if (slot === 9) { depth=11; y=FIELD_CENTER_Y-84; width=168; }
      else if (slot === 11) { depth=11; y=FIELD_CENTER_Y+84; width=168; }
      else if (slot === 5) { depth=4.5; y=FIELD_CENTER_Y-90; width=180; }
      else if (slot === 6) { depth=4.5; y=FIELD_CENTER_Y+90; width=180; }
      else if (slot === 10) { depth=5; y=FIELD_CENTER_Y; width=200; }
    } else if (coverage === 3) {
      if (slot === 7) { depth=11; y=FIELD_CENTER_Y-145; width=150; }
      else if (slot === 8) { depth=11; y=FIELD_CENTER_Y+145; width=150; }
      else if (slot === 9) { depth=4.5; y=FIELD_CENTER_Y; width=190; }
      else if (slot === 11) { depth=13; y=FIELD_CENTER_Y; width=300; }
      else if (slot === 5) { depth=5; y=FIELD_CENTER_Y-90; width=175; }
      else if (slot === 6) { depth=5; y=FIELD_CENTER_Y+90; width=175; }
      else if (slot === 10) { depth=5.5; y=FIELD_CENTER_Y; width=200; }
      assignments(cont);
      var lanes = cont.rbDefenseDeepLanes;
      if (lanes && (slot === 7 || slot === 8 || slot === 11)) {
        y = lanes[slot === 7 ? 0 : slot === 8 ? 2 : 1];
        width = slot === 11 ? 170 : 150;
      }
    } else if (coverage === 4) {
      if (slot === 7) { depth=15; y=FIELD_CENTER_Y-126; width=105; }
      else if (slot === 8) { depth=15; y=FIELD_CENTER_Y+126; width=105; }
      else if (slot === 9) { depth=15; y=FIELD_CENTER_Y-42; width=105; }
      else if (slot === 11) { depth=17; y=FIELD_CENTER_Y+42; width=105; }
      else if (slot === 5) { depth=7; y=FIELD_CENTER_Y-90; width=185; }
      else if (slot === 6) { depth=7; y=FIELD_CENTER_Y+90; width=185; }
      else if (slot === 10) { depth=7; y=FIELD_CENTER_Y; width=205; }
    }
    // Keep the deep assignment even when its starting cushion is reduced.
    var targetX=scrim+shellDepth(depth)*20*dir;
    if (Number(cont.gmldown)===6 && Number(cont.gmlkicking||0)===0)
      targetX=dir===1?Math.min(targetX,2420):Math.max(targetX,180);
    return {x:targetX, y:fieldY(y), width:width, deep:depth>=9};
  }
  function isDeepSafety(p,cont) {
    var slot=slotOf(p),shell=Number(cont && cont.rbDefenseCoverage);
    return (slot===11 && (shell===1 || shell===2 || shell===3 || shell===4)) ||
      (slot===9 && (shell===2 || shell===4));
  }
  // Free and deep-half safeties keep the roof rather than treating a short
  // comeback, hitch or RB flat as their man assignment. Their lateral
  // leverage may shade a seam but their X destination cannot collapse below
  // the deep shell. Once a pass reaches their zone, breakOnPass handles it.
  function deepSafetyMove(p,cont,players,spec) {
    var dir=driveDir(cont,p),scrim=scrimmageX(cont);
    var roof=(spec.x-scrim)*dir, shell=Number(cont.rbDefenseCoverage);
    var target=null,best=-Infinity,shade=shadeFor(cont,p);
    for(var i=0;i<players.length;i++){
      var r=players[i];
      if(!r||r.gmldead||r.gmlte_blocking)continue;
      var role=Number(r.gmlposition);
      if(role!==3&&role!==4)continue; // RB underneath is handled by linebackers.
      var lateral=Math.abs(number(r.y,spec.y)-spec.y);
      var favored=shade&&shade.receiver===r;
      if(lateral>spec.width/2+38+(favored?60*shade.weight:0))continue;
      var gain=(number(r.x,scrim)-scrim)*dir;
      var forward=number(r.hspeed,0)*dir;
      var ahead=gain+Math.max(0,forward)*16;
      // A short route only makes a deep-safety threat once it pushes INTO
      // his territory. Stationary curl/comeback receivers cannot pull him up.
      if(ahead<roof-55 || (forward<0.04 && gain<roof-18))continue;
      // Keep the second deep half available for a different vertical threat.
      var otherRoof = list(ASSET_DEFENSE).some(function(d) {
        return d && d!==p && !d.gmldead && !d.gmloffense &&
          isDeepSafety(d,cont) && d.rbDefenseZoneMatch===r;
      });
      if(otherRoof)continue;
      var score=ahead-lateral*0.65+(favored?70*shade.weight:0);
      if(score>best){best=score;target=r;}
    }
    var tx=spec.x,ty=spec.y;
    // No vertical threat yet: lean toward the favorite's side of the field.
    if(!target&&shade)ty=spec.y+clamp((number(shade.receiver.y,spec.y)-spec.y)*0.35*shade.weight,-60,60);
    if(target){
      var targetDepth=(number(target.x,scrim)-scrim)*dir;
      var velocity=Math.max(0,number(target.hspeed,0)*dir);
      // Never chase the receiver downward; stay ahead of a vertical seam.
      var cushion=shell===4?52:42;
      tx=scrim+dir*Math.max(roof,targetDepth+velocity*10+cushion);
      var travel=shell===3?82:shell===1?75:shell===4?36:54;
      ty=spec.y+clamp((number(target.y,spec.y)-spec.y)*0.65,-travel,travel);
    }
    p.rbDefenseZoneMatch=target;
    p.rbDBCoverageRead='deep-roof';
    setMove(p,clampLiveX(tx),fieldY(ty),0.92);
  }
  function deepZoneMove(p, cont, players, spec) {
    if (isDeepSafety(p,cont)) {
      deepSafetyMove(p,cont,players,spec);
      return;
    }
    var dir = driveDir(cont, p), base = spec.x * dir;
    var target = p.rbDefenseZoneMatch, peers = list(ASSET_DEFENSE);
    // Cover 2/3 deep corners still have a primary outside receiver. Carry
    // his comeback, curl and out across the break instead of dropping him
    // because he is no longer running vertically toward the end zone.
    var assigned = assignments(cont)[slotOf(p)];
    if (Number(p.gmlposition) === 8 && assigned &&
        !assigned.gmldead && !assigned.gmlte_blocking) {
      p.rbDefenseZoneMatch = assigned;
      dbLeverageMove(p, cont, assigned, true, 1);
      rubberBand(p, assigned, cont);
      recoverCoverage(p, cont, assigned);
      return;
    }
    if (isRedZone(cont)) {
      // Do not hold an end-zone landmark while a receiver runs past it.
      // Preserve primary coverage, otherwise find an undoubled live threat.
      var assigned = assignments(cont)[slotOf(p)];
      target = assigned && !assigned.gmldead ? assigned : null;
      if (!target) {
        var best = Infinity;
        players.forEach(function (r) {
          if (!r || r.gmldead || Number(r.gmlposition) < 2 ||
              Number(r.gmlposition) > 4) return;
          var doubled = peers.some(function (d) {
            return d && d !== p && !d.gmldead && d.rbDefenseZoneMatch === r;
          });
          if (doubled || (cont.rbDefenseAssignedTargets && cont.rbDefenseAssignedTargets.has(r))) return;
          var score = Math.abs(number(r.y, spec.y) - spec.y) * 0.8 +
            Math.abs(number(r.x, p.x) - p.x) * 0.13 +
            (doubled ? 110 : 0) - number(r.x, p.x) * dir * 0.04;
          if (score < best) { best = score; target = r; }
        });
      }
      p.rbDefenseZoneMatch = target;
      if (target) {
        dbLeverageMove(p, cont, target, true, 1);
        recoverCoverage(p, cont, target);
      } else {
        setMove(p, clampLiveX(spec.x), fieldY(spec.y), 0.92);
      }
      return;
    }
    // Retain an already matched deep receiver through a reversal. The old
    // forward-speed filter instantly forgot comebacks, leaving DBs stationary.
    if (!target || target.gmldead || players.indexOf(target) < 0 ||
        (target.x * dir < base - 180 &&
         Math.abs(number(target.y, spec.y) - spec.y) > spec.width / 2 + 70))
      target = null;
    if (!target) {
      var best = -Infinity;
      players.forEach(function (r) {
        if (r.gmldead || Number(r.gmlposition) < 2 || Number(r.gmlposition) > 4) return;
        var lateral = Math.abs(r.y - spec.y);
        if (lateral > spec.width / 2 + 35 || r.x * dir < base - 180) return;
        // Deep defenders divide threats; a second safety must not abandon
        // an uncovered seam to duplicate a teammate's vertical assignment.
        if (peers.some(function (d) { return d !== p && !d.gmldead &&
          zoneSpec(d, cont).deep && d.rbDefenseZoneMatch === r; })) return;
        var score = r.x * dir + Math.max(0, number(r.hspeed, 0) * dir) * 24 - lateral * 0.6;
        if (score > best) { best = score; target = r; }
      });
    }
    p.rbDefenseZoneMatch = target;
    // A safety already carrying a nearby receiver follows his route back
    // downfield instead of freezing at the original deep-zone landmark.
    if (target &&
        (number(target.hspeed, 0) * dir < -0.06 ||
         (/comeback|curl|hitch|out|drag/.test(
           String(target.gmlmy_route_name || '').toLowerCase()) &&
          number(target.hspeed, 0) * dir < 0.08)) &&
        Math.hypot(number(target.x, p.x)-p.x,
          number(target.y, p.y)-p.y) < 230) {
      dbLeverageMove(p, cont, target, true, 0.98);
      recoverCoverage(p, cont, target);
      return;
    }
    var depth = Math.max(base, p.x * dir), y = spec.y;
    if (target) {
      depth = Math.max(depth, target.x * dir +
        Math.max(0, number(target.hspeed, 0) * dir) * 18 + 40);
      y = target.y + number(target.vspeed, 0) * 10;
    }
    // A deep safety never drives toward a short route or a ball that has
    // only just left the QB. Break downhill after possession changes.
    setMove(p, clampLiveX(depth * dir), fieldY(y), 1);
  }
  // Route-aware DB footwork: backpedal with vertical releases, turn and run
  // once the receiver approaches, and drive inside/downhill on underneath
  // breaks. Never chase a receiver's current coordinates indiscriminately.
  function dbLeverageMove(p, cont, target, depth, force) {
    var dir=driveDir(cont,target), goal=isRedZone(cont);
    var forward=number(target.hspeed,0)*dir;
    var towardCenter=FIELD_CENTER_Y-number(target.y,p.y);
    // DBs no longer peek at the scripted route name to anticipate a cut.
    // A comeback must physically begin and stay broken for ~140 ms before
    // the DB changes from backpedaling to driving downhill. During that
    // recognition window he still follows his assignment over the top.
    var backward=forward < -0.10, now=Date.now();
    if (p.rbDBMatchedTarget!==target) {
      p.rbDBMatchedTarget=target;
      p.rbDBUnderSince=backward?now:0;
      p.rbDBUnderConfirmed=false;
    } else if (forward>0.14) {
      p.rbDBUnderSince=0;
      p.rbDBUnderConfirmed=false;
    } else if (backward) {
      if (!p.rbDBUnderSince) p.rbDBUnderSince=now;
      if (now-p.rbDBUnderSince>=140) p.rbDBUnderConfirmed=true;
    }
    var underneath=backward && !!p.rbDBUnderConfirmed;
    var vertical=!underneath && (forward > 0.14 || backward);
    var projected=number(target.x,p.x)+number(target.hspeed,0)*
      (vertical?8:underneath?5:6);
    var cushion=goal?(vertical?24:12):(vertical?46:22);
    var tx,ty,mode;
    if(underneath){
      // Break toward the QB/catch window, but stay between the inside
      // throwing lane and the receiver rather than running past the route.
      mode='under';
      // Attack the receiver's returning shoulder / actual catch window.
      // Keeping the vertical-route cushion here previously let the DB stop
      // over top while the receiver ran freely back underneath him.
      tx=projected+dir*(goal?6:10);
      ty=number(target.y,p.y)+number(target.vspeed,0)*5+
        clamp(towardCenter,-1,1)*Math.min(8,Math.abs(towardCenter));
    }else if(vertical){
      mode='vertical';
      // Stay over top while backpedaling, then turn and run. On the goal
      // line avoid opening an unnecessary multi-yard separation.
      tx=Math.max(projected*dir+ (goal?18:28),
        (number(target.x,p.x)+dir*cushion)*dir)*dir;
      ty=number(target.y,p.y)+number(target.vspeed,0)*8+
        clamp(towardCenter,-1,1)*Math.min(9,Math.abs(towardCenter));
    }else{
      mode='read';
      tx=number(target.x,p.x)+dir*(goal?16:30);
      ty=number(target.y,p.y)+number(target.vspeed,0)*6+
        clamp(towardCenter,-1,1)*Math.min(12,Math.abs(towardCenter));
    }
    p.rbDBCoverageRead=mode;
    p.rbDefenseZoneMatch=target;
    // DBs deliberately trail reactive cuts a little; catch-point reads
    // still accelerate fully after the pass is in flight.
    setMove(p,clampLiveX(tx),fieldY(ty),
      Math.min(0.82,force==null?0.82:force));
  }
  // Match shallow routes across the whole shell at once. Each defender
  // gets one lane and each route gets at most one underneath defender.
  // A small retention bonus lets a route leave one zone before its neighbor
  // picks it up. Everything comes from the route's current position.
  var underneath = null;
  function underneathMatches(cont, ball, players) {
    var serial = number(cont.rbDefensePlanSerial, 0);
    var now = root.g_pBuiltIn && typeof root.g_pBuiltIn.get_current_time === 'function' ?
      root.g_pBuiltIn.get_current_time() : Date.now();
    var prior = underneath && underneath.cont === cont && underneath.ball === ball &&
      underneath.serial === serial ? underneath : null;
    if (prior && now - prior.time < 72) return prior.matches;
    var pairs = [], matches = new Map(), coveredRoutes = new Set();
    var los = scrimmageX(cont), dir = driveDir(cont);
    var routes = players.filter(function (r) {
      var pos = Number(r.gmlposition), depth = (r.x - los) * dir;
      return !r.gmldead && !r.gmlte_blocking && pos >= 2 && pos <= 4 && depth >= -65 && depth <= 205;
    });
    list(ASSET_DEFENSE).forEach(function (d) {
      if (!d || d.gmloffense || d.gmldead || slotOf(d) < 5 || blitzing(cont, slotOf(d))) return;
      var spec = zoneSpec(d, cont);
      if (spec.deep) return;
      routes.forEach(function (r) {
        var lateral = Math.abs(r.y - spec.y);
        if (lateral > spec.width / 2 + 15) return;
        var cost = lateral + Math.abs(r.x - spec.x) * .36;
        if (prior && prior.matches.get(d) === r) cost -= 18;
        pairs.push({defender:d, route:r, cost:cost});
      });
    });
    pairs.sort(function (a, b) { return a.cost - b.cost || slotOf(a.defender) - slotOf(b.defender); });
    pairs.forEach(function (pair) {
      if (matches.has(pair.defender) || coveredRoutes.has(pair.route)) return;
      matches.set(pair.defender, pair.route);
      coveredRoutes.add(pair.route);
    });
    underneath = {cont:cont, ball:ball, serial:serial, time:now, matches:matches};
    return matches;
  }
  function zoneMove(p, cont, players, ball) {
    var spec = zoneSpec(p, cont), baseX = clampX(spec.x);
    if (spec.deep) {
      deepZoneMove(p, cont, players, spec);
      return;
    }
    if (Number(cont.rbDefenseCoverage) >= 2 && coordinatedPass(cont, ball)) {
      var handedOff = underneathMatches(cont, ball, players).get(p);
      p.rbDefenseZoneMatch = handedOff && !handedOff.gmldead ? handedOff : null;
      if (p.rbDefenseZoneMatch) {
        var handoffDir = driveDir(cont, p);
        var force = Number(p.gmlposition) === 8 ? 0.82 : 0.94;
        setMove(p, clampLiveX(handedOff.x + 14 * handoffDir + number(handedOff.hspeed, 0) * 6),
          fieldY(handedOff.y + number(handedOff.vspeed, 0) * 6), force);
      } else setMove(p, baseX, spec.y, 0.94);
      return;
    }
    var owners = assignments(cont), primary = owners[slotOf(p)];
    // RBs and TEs are eligible receivers too. Previously only a WR assigned
    // to a zone defender was followed; the LB could ignore his RB/TE entirely.
    // Carry the primary route while it is live, but don't chase a blocking TE
    // away from the underneath zone.
    if (primary && !primary.gmldead && !primary.gmlte_blocking &&
        Number(primary.gmlposition) >= 2 && Number(primary.gmlposition) <= 4) {
      // A corner in a matching zone uses the same route leverage as man,
      // especially on goal-line flats/slants and deep releases.
      if(Number(p.gmlposition)===8 && (slotOf(p)===7||slotOf(p)===8)){
        dbLeverageMove(p,cont,primary,spec.deep,0.98);
        rubberBand(p,primary,cont);
        recoverCoverage(p,cont,primary);
        return;
      }
      var dir = driveDir(cont, p), role = Number(primary.gmlposition);
      var lead = role === 4 ? 14 : 9;
      var carryX = Number(primary.x) + number(primary.hspeed, 0) * lead;
      carryX = isRedZone(cont) ? carryX + (role === 4 ? 18 : 8) * dir :
        Math.max(baseX * dir, carryX * dir + (role === 4 ? 18 : 8)) * dir;
      p.rbDefenseZoneMatch = primary;
      setMove(p, clampLiveX(carryX),
        fieldY(Number(primary.y) + number(primary.vspeed, 0) * lead), 0.98);
      rubberBand(p, primary, cont);
      recoverCoverage(p, cont, primary);
      return;
    }
    // Underneath help must not steal an already assigned WR while another
    // defender is responsible for the slot. Deep help is handled above.
    var assignedTargets = cont.rbDefenseAssignedTargets;
    players = players.filter(function (r) {
      if (!r || r.gmldead || r.gmlte_blocking || Number(r.gmlposition)<2 || Number(r.gmlposition)>4) return false;
      if (assignedTargets && assignedTargets.has(r)) return false;
      for (var key in owners) if (owners[key] === r) return false;
      // Do not duplicate another underneath defender's match (including TE/RB).
      return !list(ASSET_DEFENSE).some(function(d) {
        return d && d!==p && !d.gmldead && !d.gmloffense &&
          !isDeepSafety(d,cont) && d.rbDefenseZoneMatch===r;
      });
    });
    var preferred = p.rbDefenseZoneMatch || null;
    if (preferred && players.indexOf(preferred) < 0) {
      p.rbDefenseZoneMatch = null;
      preferred = null;
    }
    var target = preferred && spec.deep && !preferred.gmldead &&
      (number(preferred.hspeed, 0) * driveDir(cont, preferred) > 0.15) &&
      Math.abs(Number(preferred.x) - baseX) < 440 ? preferred :
      nearestInZone(spec, players, baseX, preferred);
    var tx = baseX, ty = spec.y;
    if (target) {
      var lateral = Math.abs(Number(target.y) - spec.y);
      var depthDistance = Math.abs(Number(target.x) - baseX);
      var enteringZone = lateral <= spec.width / 2 + 20 && depthDistance <= 145;
      // Match/carry routes that enter the defender's area instead of camping
      // at a landmark while receivers run through it. Keep a short hysteresis
      // window so crossing routes do not cause target thrashing.
      if (enteringZone || target === preferred) {
        p.rbDefenseZoneMatch = target;
        var lead = /streak|post|corner|dig/i.test(String(target.gmlmy_route_name || '')) ? 13 : 9;
        tx = Number(target.x) + number(target.hspeed, 0) * lead;
        ty = Number(target.y) + number(target.vspeed, 0) * lead;
        var verticalThreat = spec.deep &&
          (/streak|post|corner/i.test(String(target.gmlmy_route_name || '')) ||
           number(target.hspeed, 0) * driveDir(cont, target) > 0.28);
        if (verticalThreat) {
          var deepCushion = Number(cont.rbDefenseCoverage) === 4 ? 46 : 34;
          var offenseDir = driveDir(cont, target);
          tx = offenseDir > 0 ? Math.max(tx, Number(target.x) + deepCushion) :
            Math.min(tx, Number(target.x) - deepCushion);
        }
        if (Math.abs(Number(target.y) - spec.y) > spec.width / 2 + 52 ||
            Math.abs(Number(target.x) - baseX) > (spec.deep ? 370 : 190)) p.rbDefenseZoneMatch = null;
      } else {
        tx += clamp((Number(target.x) - baseX) * 0.11, -18, 18);
        ty += clamp((Number(target.y) - spec.y) * 0.14,
          -Math.min(24, spec.width * 0.12), Math.min(24, spec.width * 0.12));
      }
    } else {
      p.rbDefenseZoneMatch = null;
    }
    // Do not chase the football instantly: breakOnPass handles delayed reads.
    setMove(p, clampLiveX(tx), fieldY(ty), 0.94);
    if (p.rbDefenseZoneMatch) {
      rubberBand(p, p.rbDefenseZoneMatch, cont);
      recoverCoverage(p, cont, p.rbDefenseZoneMatch);
    }
  }
  function manMove(p, cont, bySlot) {
    var target = bySlot[slotOf(p)];
    if (!target || target.gmldead || target.gmlte_blocking) {
      zoneMove(p, cont, offense(), currentBall());
      return;
    }
    var slot = slotOf(p), dir = driveDir(cont, target);
    if(Number(p.gmlposition)===8 && (slot===7||slot===8)){
      dbLeverageMove(p,cont,target,false,0.98);
      rubberBand(p,target,cont);
      recoverCoverage(p,cont,target);
      return;
    }
    var route = String(target.gmlmy_route_name || '');
    // Carry vertical/developing routes before they reach the defender. Short
    // routes need less lead so the defender can break downhill on the catch.
    var leadFrames = /streak|post|corner|dig/i.test(route) ? 16 :
      /slant|out|flat|screen|hitch|curl/i.test(route) ? 9 : 12;
    var cushionYards = slot >= 7 ? depthForCoverage(Number(cont.rbDefenseCoverage)) : 1;
    var currentX = number(target.x, p.x);
    var predictedX = currentX + number(target.hspeed, 0) * leadFrames;
    var cushion = Math.max(12, cushionYards * 20);
    // Never aim at the receiver's current body. Keep the destination in front
    // of the route so a DB can turn and run with the release instead of
    // closing on the WR and then having to reverse direction.
    var tx = dir > 0 ? Math.max(predictedX, currentX + cushion) :
      Math.min(predictedX, currentX - cushion);
    // During the release, hold existing leverage instead of charging back
    // toward the LOS just because this play uses a tighter starting cushion.
    if (slot >= 7 && (currentX - scrimmageX(cont)) * dir < 60 &&
        number(target.hspeed, 0) * dir >= 0)
      tx = Math.max(tx * dir, Number(p.x) * dir) * dir;
    var ty = number(target.y, p.y) + number(target.vspeed, 0) * leadFrames;
    if (cont.rbDefenseLooks && cont.rbDefenseLooks.db === 'inside' && slot >= 7)
      ty += ty < FIELD_CENTER_Y ? 8 : -8;
    setMove(p, clampLiveX(tx), fieldY(ty), 0.94);
    rubberBand(p, target, cont);
    recoverCoverage(p, cont, target);
  }
  // Each live throw has one shared trajectory sample. Update its age once
  // when the FOOTBALL advances, not once per defender AI callback. This
  // keeps reaction time stable with five or eleven defenders on the field.
  function passArrival(ball) {
    if (!ball || Number(ball.gmlstate) !== 3 || ball.gmlis_dead ||
        (ball.gmlholder && ball.gmlholder !== -4)) return null;
    var x=Number(ball.x), y=Number(ball.y);
    var height=Number(ball.gmlheight), zvel=Number(ball.gmlzvel);
    if (![x,y,height,zvel].every(Number.isFinite)) return null;
    var memo=ball.rbDefenseArrivalCache;
    if (memo && memo.x === x && memo.y === y &&
        memo.height === height && memo.zvel === zvel)
      return memo.value;
    var prior=ball.rbDefenseFlightSample;
    if (!prior) {
      ball.rbDefenseFlightSample={x:x,y:y,height:height};
      ball.rbDefenseArrivalCache={x:x,y:y,height:height,zvel:zvel,value:null};
      return null; // Wait for a real movement sample before predicting.
    }
    if (prior.x!==x || prior.y!==y || prior.height!==height) {
      if (prior.x!==x || prior.y!==y)
        ball.rbDefenseFlightVelocity={
          x:clamp(x-prior.x,-24,24), y:clamp(y-prior.y,-24,24)
        };
      ball.rbDefenseFlightSample={x:x,y:y,height:height};
      ball.rbDefenseFlightAge=Math.min(150,
        (Number(ball.rbDefenseFlightAge)||0)+1);
    }
    var velocity=ball.rbDefenseFlightVelocity;
    if (!velocity) return null;
    // Solve the descending catch window from current height/vertical speed.
    // The horizontal game physics decays flight velocity by about 0.986 each
    // tick; an eventual landing point is better than chasing today's ball.x.
    var frames=0, h=height, vz=zvel, pastApex=vz<=0;
    while (frames<100) {
      h+=vz; vz-=0.08; frames++;
      if (vz<=0) pastApex=true;
      if (pastApex && h<=18) break;
    }
    if (frames>=100) return null;
    var travel=(1-Math.pow(0.986,frames))/(1-0.986);
    var result = {
      // Preserve the unclamped flight projection for offensive catches near
      // the back line; defensive coverage keeps its existing safe target.
      rawX:x+velocity.x*travel,
      x:clampLiveX(x+velocity.x*travel),
      y:fieldY(y+velocity.y*travel),
      frames:frames, age:Number(ball.rbDefenseFlightAge)||0,
      descending:zvel<0, height:height
    };
    ball.rbDefenseArrivalCache={x:x,y:y,height:height,zvel:zvel,value:result};
    return result;
  }
  function dbReactionFrames(p) {
    // 24-32 simulation frames to recognize the pass (4 more than before).
    // The DB continues matching his receiver until this read finishes.
    var read=number(p && p.gmlskill,5);
    var stamina=number(p && p.gmlstamina,5);
    return clamp(Math.round(33-read*0.55-stamina*0.35),24,32);
  }
  // Defenders hold their called assignment until they recognize the pass.
  // Then only the covering DB or a nearby help DB drives to its predicted
  // catch point. Unrelated DBs continue their own coverage responsibilities.
  function breakOnPass(p, cont, ball, arrival) {
    if (!p || !cont || !arrival || !ball ||
        (Number(p.gmlposition)!==8 && Number(p.gmlposition)!==9) ||
        arrival.age < dbReactionFrames(p)) return false;
    var dist=Math.hypot(number(p.x,0)-arrival.x,
      number(p.y,0)-arrival.y);
    var assigned=assignments(cont)[slotOf(p)];
    var receiverClose=false;
    if (assigned && !assigned.gmldead && !assigned.gmlte_blocking) {
      var lead=Math.min(14,arrival.frames);
      receiverClose=Math.hypot(
        number(assigned.x,0)+number(assigned.hspeed,0)*lead-arrival.x,
        number(assigned.y,0)+number(assigned.vspeed,0)*lead-arrival.y
      )<145;
    }
    var spec=zoneSpec(p,cont);
    // Do not surrender the last line of coverage to an underneath throw.
    // Short passes belong to the CBs and LBs; deep safeties can break only
    // once the projected catch point reaches their downfield third.
    if(isDeepSafety(p,cont) &&
       (arrival.x-scrimmageX(cont))*driveDir(cont,p) <
         (spec.x-scrimmageX(cont))*driveDir(cont,p)-45)
      return false;
    var inZone=Math.abs(arrival.y-spec.y)<=spec.width/2+32 &&
      Math.abs(arrival.x-spec.x)<(spec.deep?290:185);
    var passThreat=offense().some(function(r) {
      var lead=Math.min(12,arrival.frames);
      return Math.hypot(
        number(r.x,0)+number(r.hspeed,0)*lead-arrival.x,
        number(r.y,0)+number(r.vspeed,0)*lead-arrival.y
      )<115;
    });
    // Man corners cannot abandon their own receiver for an unrelated route.
    var assignedElsewhere=assigned && !assigned.gmldead && !receiverClose;
    // Cover 0 safeties have man assignments, not a free-roaming help role.
    var help=Number(p.gmlposition)===9 &&
      Number(cont.rbDefenseCoverage)!==0 && inZone && passThreat;
    var localZone=Number(cont.rbDefenseCoverage)>=2 &&
      inZone && passThreat && dist<125;
    if ((assignedElsewhere && !localZone && !help) ||
        (!receiverClose && !help && !localZone) ||
        dist>(receiverClose?310:235)) return false;
    p.rbDBPassBreakActive=true;
    setMove(p,arrival.x,arrival.y,1.00);
    return true;
  }
  // Give AI corners and safeties an occasional real jump-ball attempt.
  // The native animation raises the legal catch height to 60px, but the
  // existing collision/interception code still decides whether a pick occurs.
  function maybeContestPass(p, cont, ball, arrival) {
    if (!p || !ball) return;
    if (Number(ball.gmlstate) !== 3 || ball.gmlis_dead ||
        (ball.gmlholder && ball.gmlholder !== -4)) {
      p.rbContestTried = false;
      return;
    }
    if (p.rbContestTried || p.gmldead || p.gmloffense ||
        (p.gmltackling && p.gmltackling !== -4) ||
        Number(p.gmlposition) < 7 || Number(p.gmlposition) > 9 ||
        (Number(p.gmlanim) !== 0 && Number(p.gmlanim) !== 2)) return;
    var bx = Number(ball.x), by = Number(ball.y);
    var height = Number(ball.gmlheight), zvel = Number(ball.gmlzvel);
    if (![bx, by, height, zvel].every(Number.isFinite) ||
        zvel >= 0 || height < 16 || height > 60 || !arrival ||
        arrival.frames > 9 || arrival.age < dbReactionFrames(p) ||
        Math.hypot(p.x - arrival.x, p.y - arrival.y) > 32 ||
        Math.hypot(p.x - bx, p.y - by) > 62) return;
    // Roll once at a plausible contest point; failing does not re-roll each
    // frame. Nearby defenders with higher ball skills jump a little more.
    p.rbContestTried = true;
    var skill = clamp(number(p.gmlskill, 5), 1, 15);
    var chance = (Number(p.gmlposition) === 8 ? 0.065 :
      Number(p.gmlposition) === 9 ? 0.055 : 0.035) + 0.006 * skill;
    if (Math.random() < chance &&
        typeof root.gml_Script_s_set_anim === 'function') {
      root.gml_Script_s_set_anim(p, cont, 10);
    }
  }
  // Native check_dive automatically jumps at the projected ball landmark.
  // Keep manual defender controls and all tackling/dive logic on runs, but
  // use one selective contest attempt per airborne pass for CPU defenders.
  var originalCheckDive = root.gml_Script_s_check_dive;
  if (typeof originalCheckDive === 'function') {
    root.gml_Script_s_check_dive = function (p, other) {
      var ball = currentBall(), cont = controllers()[0];
      // Native check_dive is automatic AI, not the explicit input handlers.
      // A career defender must never jump or lunge in response to a pass
      // or nearby runner unless the player actually requests the action.
      if(p&&!p.gmloffense&&root.RBC27&&root.RBC27.modifiers&&
         root.RBC27.modifiers('control.manualMovement').apply(false,{player:p,cont:cont}))return;
      var manuallyControlled = p && defense.selected === p &&
        defense.liveSnap && typeof defense.playing === 'function' &&
        defense.playing(cont);
      if (p && !p.gmloffense && !p.gmldead && !manuallyControlled &&
          ball && !ball.gmlis_dead && Number(ball.gmlstate) === 3 &&
          (!ball.gmlholder || ball.gmlholder === -4)) return;
      return originalCheckDive.apply(this, arguments);
    };
  }

  // State 2 is still a passer; state 5 is a committed runner.
  // A completed pass to the RB is not a handoff.
  function runKind(cont, ball, carrier) {
    if (!cont || !ball || !carrier || !carrier.gmloffense || carrier.gmldead ||
        ball.gmlis_dead || Number(cont.gmlstate) !== 2 ||
        Number(cont.gmlkicking) !== 0 || Number(ball.gmlstate) !== 5 ||
        !cont.rbDefensePreset ||
        (Number(cont.gmldown) > 4 && Number(cont.gmldown) !== 6)) return '';
    var pos = Number(carrier.gmlposition);
    if (pos === 1) return 'qb';
    // Native s_qb_run relabels a scrambling QB as position 2 (RB) and sets
    // qb_rushing, which made every scramble read like a handoff.
    if (pos === 2 && carrier.gmlqb_rushing && scrambleReadOn()) return 'qb';
    if (pos === 2 && cont.rbDefensePassPlanSerial !==
        (Number(cont.rbDefensePlanSerial) || 0)) return 'rb';
    return '';
  }
  // Stable per-play staggering: no random rerolls on aim callbacks.
  function runRoll(cont, p, salt) {
    var n = Math.imul((Number(cont.rbDefensePlanSerial) || 0) + 1, 374761393) ^
      Math.imul(slotOf(p) + 1, 668265263) ^ Math.imul(salt, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }
  // QB scrambles (scrambleRead: shipped on, fixed knob; offline only).
  // Rushers chase at once. Coverage players keep their man or zone until
  // the QB nears the line, runs into them, or the cap below runs out.
  // Man defenders have their backs to the QB, so they react later than
  // zone defenders who face him. Harder modes read sooner; nobody is made
  // faster. Caps in frames, index = difficulty 1-4 (Easy..Heisman).
  var SCRAMBLE = {
    man:  [0, 60, 50, 42, 34],
    zone: [0, 42, 36, 30, 24],
    lb:   [0, 30, 26, 22, 18],
    losPx: 6,      // QB this close to the line (or past it): everyone reacts
    nearPx: 46     // QB this close to a defender: that defender reacts
  };
  if (root.RBC27) root.RBC27.knobs('Your offense', [
    {key: 'scrambleRead', label: 'QB scrambles: coverage stays with receivers until the QB nears the line', toggle: true, on: true, fixed: true}
  ]);
  function scrambleReadOn() {
    var t = root.RBC27Tuning;
    return !!(t && t.scrambleRead === true) && !(root.RBC27 && root.RBC27.online());
  }
  function scrambleDelay(p, cont, rushing, stamina) {
    if (rushing) return 0;
    var level = 2;
    try { level = root.RBC27Difficulty.table(cont) || 2; } catch (_) {}
    var coverage = Number(cont.rbDefenseCoverage), slot = slotOf(p);
    var man = (coverage === 0 || coverage === 1) && !(coverage === 1 && slot === 11);
    var lb = Number(p.gmlposition) === 7;
    var cap = lb && !man ? SCRAMBLE.lb[level] : man ? SCRAMBLE.man[level] : SCRAMBLE.zone[level];
    return Math.round(cap + (10 - stamina) * 1.5 + runRoll(cont, p, 2) * 6);
  }
  function scrambleTrigger(p, cont, carrier) {
    var dir = driveDir(cont, carrier);
    if ((carrier.x - scrimmageX(cont)) * dir > -SCRAMBLE.losPx) return true;
    return Math.hypot(carrier.x - p.x, carrier.y - p.y) <= SCRAMBLE.nearPx;
  }
  var readDelayModifiers = root.RBC27 && root.RBC27.modifiers('run.readDelay');
  var pursuitModifiers = root.RBC27 && root.RBC27.modifiers('run.pursuit');
  var pursuitTargetModifiers = root.RBC27 && root.RBC27.modifiers('run.pursuitTarget');
  var interceptShareModifiers = root.RBC27 && root.RBC27.modifiers('run.interceptShare');
  function runRead(p, cont, ball, carrier) {
    var kind = runKind(cont, ball, carrier);
    if (!kind) { p.rbRunRead = null; return null; }
    var serial = Number(cont.rbDefensePlanSerial) || 0;
    var read = p.rbRunRead;
    if (!read || read.serial !== serial || read.carrier !== carrier ||
        read.ball !== ball || read.kind !== kind) {
      var stamina = clamp(number(p.gmlstamina, 5), 1, 10);
      var slot = slotOf(p), line = slot >= 1 && slot <= 4;
      var lb = Number(p.gmlposition) === 7;
      var rushing = line || blitzing(cont, slot);
      // Let the run actually develop before the whole defense converges.
      // The QB's existing pass rush is still live; only coverage reads wait.
      var scramble = kind === 'qb' && carrier.gmlqb_rushing;
      var base = kind === 'qb' ? (rushing ? 0 : lb ? 22 : 32) :
        (line ? 7 : lb || rushing ? 14 : 22);
      var delay = kind === 'qb' && rushing ? 0 :
        Math.round(base + (10 - stamina) * (kind === 'qb' ? 2.3 : 2.0) +
          runRoll(cont, p, 1) * 7);
      // Other files adjust the read through 'run.readDelay' modifiers
      // (run-defense.js: quicker reads on your runs by difficulty).
      if (scramble) delay = scrambleDelay(p, cont, rushing, stamina);
      else if (readDelayModifiers) delay = Math.max(0, Math.round(Number(readDelayModifiers.apply(delay,
        {player:p, cont:cont, ball:ball, carrier:carrier, kind:kind})) || 0));
      read = p.rbRunRead = { serial:serial, ball:ball, carrier:carrier,
        kind:kind, frames:0, delay:delay, rushing:rushing,
        breakdownTried:false, gapY:fieldY(number(p.y, 300)) };
    }
    // A defender with the runner already at his feet does not need a
    // recognition timer to make an ordinary native tackle.
    if (Math.hypot(carrier.x-p.x,carrier.y-p.y) <= 15)
      read.frames = read.delay;
    else if (kind === 'qb' && carrier.gmlqb_rushing && read.frames < read.delay &&
        scrambleTrigger(p, cont, carrier))
      read.frames = read.delay;
    return read;
  }
  function continueCoverage(p, cont, players, ball) {
    var coverage = Number(cont.rbDefenseCoverage), slot = slotOf(p);
    if (coverage === 0 || coverage === 1) {
      if (coverage === 1 && slot === 11) zoneMove(p, cont, players, ball);
      else manMove(p, cont, assignments(cont));
    } else zoneMove(p, cont, players, ball);
  }

  var originalAim = root.gml_Script_s_aim_AI_defense;
  if (typeof originalAim === 'function') {
    root.gml_Script_s_aim_AI_defense = function (p, other) {
      var conts = controllers(), cont = null;
      for (var i = 0; i < conts.length; i++) {
        if (conts[i] && (conts[i].rbDefensePreset ||
            Number(conts[i].gmlkicking) === 1)) { cont = conts[i]; break; }
      }
      if(root.RBC27&&root.RBC27.modifiers&&root.RBC27.modifiers('control.manualMovement').apply(false,{player:p,cont:cont||conts[0]}))return;
      var liveBall = currentBall(), state = Number(liveBall && liveBall.gmlstate);
      capturePassFlight(cont || conts[0], liveBall);
      var handoff = !!(cont && Number(cont.gmlkicking) === 0 &&
        (state === 19 || (state === 2 && cont.gmlrunning_play)));
      var fgSnap = !!(cont && Number(cont.gmlkicking) === 1 &&
        liveBall && !liveBall.gmlis_dead && [18,2,3].indexOf(state) >= 0);
      // Native aim chases the RB immediately on a called run and occasionally
      // turns FG rushers away from the line. Do not run that native steering
      // on those states; apply our possession-aware AI below instead.
      // Native aim redirects defenders toward an airborne ball immediately.
      // Suppress only that native pass steering for autonomous defenders;
      // our route coverage and delayed ball-read logic handle the throw.
      var customPass = !!(cont && state===3 && p && !p.gmloffense &&
        !p.gmldead && !(defense.selected===p && defense.liveSnap));
      var manualRun = p && defense.selected === p && defense.liveSnap;
      var running = p && !p.gmloffense && !p.gmldead && !manualRun &&
        runKind(cont, liveBall, liveBall && resolveId(liveBall.gmlholder));
      var result = handoff || fgSnap || customPass || running ? undefined :
        originalAim.apply(this, arguments);
      if (!p || p.gmloffense || p.gmldead) return result;
      if (!cont || Number(cont.gmlstate) !== 2 ||
          (Number(cont.gmldown) > 4 && Number(cont.gmldown) !== 6 && Number(cont.gmlkicking) !== 1))
        return result;
      if (root.gml_Script_s_is_kickoff &&
          root.gml_Script_s_is_kickoff(p, other, true)) return result;
      if (defense.selected === p && defense.liveSnap) return result;

      var players = offensivePlayers(), ball = liveBall, slot = slotOf(p);
      // On kicking plays, never let normal scrimmage coverage override
      // the native pre-snap/PAT AI. A live field goal receives only the
      // dedicated OL-crashing rush above.
      if (Number(cont.gmlkicking) === 1) {
        rushFieldGoalLine(p, cont, ball, players);
        return result;
      }
      if (Number(cont.gmlkicking) !== 0) return result;
      var arrival = passArrival(ball);
      maybeContestPass(p, cont, ball, arrival);
      if (p.gmltackling && p.gmltackling !== -4) {
        var engaged = resolveId(p.gmltackling);
        if (engaged && !engaged.gmldead && Math.hypot(engaged.x-p.x, engaged.y-p.y) <= 48)
          return result;
        p.gmltackling = -4;
      }
      var holder = ball && resolveId(ball.gmlholder);
      if (ball && Number(ball.gmlstate) === 13) {
        setMove(p, ball.x, ball.y, 0.9);
        return result;
      }
      if (holder && !holder.gmloffense && Number(ball.gmlstate) === 5) {
        steerInterceptionReturn(p, cont, holder);
        return result;
      }
      if (holder && holder.gmloffense && !holder.gmldead &&
          Number(ball.gmlstate) === 5) {
        var read = runRead(p, cont, ball, holder);
        if (read && read.frames < read.delay) {
          if (read.kind === 'qb') {
            // Keep the called coverage until the scramble is recognized.
            continueCoverage(p, cont, players, ball);
          } else if (read.rushing) {
            // Read the exchange in the original gap. Chasing the QB during
            // this window sent the front straight past the actual handoff.
            setMove(p, scrimmageX(cont) + driveDir(cont, p) * 8,
              read.gapY, 0.64);
          } else {
            // Read the exchange without snapping toward the runner.
            p.gmljforce = Math.min(number(p.gmljforce, 0), 0.40);
          }
          return result;
        }
        var range = Math.hypot(holder.x-p.x, holder.y-p.y);
        // The ordinary movement helper stops 7px short, beyond some native
        // tackle radii. Finish the approach at the runner's body.
        if (range <= 20 && (read || nearSideline(holder.y))) {
          p.rbTackleBrakeFrames = 0;
          if (range > 0) p.gmljdir = root.point_direction(p.x,p.y,holder.x,holder.y);
          p.gmljforce = 1;
          return result;
        }
        if (read) {
          var target = fitTarget(p, cont, holder, read) || runPursuitTarget(p, cont, holder);
          setMove(p, target.x, target.y, p.rbTackleBrakeFrames > 0 ? 0.55 : 1);
          if (p.rbTackleBrakeFrames <= 0) rubberBand(p, holder, cont);
          return result;
        }
        var ahead = (p.x-holder.x)*driveDir(cont,holder) > 7;
        var pursuitLead = ahead && range < 85 ? clamp(range / 35, 0, 3) :
          clamp(range / 30, 0, 10);
        var spot = refinePursuit(p, cont, holder, {
          x: holder.x + number(holder.hspeed, 0) * pursuitLead,
          y: carrierPursuitY(holder, pursuitLead)});
        setMove(p, spot.x, spot.y, ahead && range < 70 ? 0.75 : 1);
        rubberBand(p, holder, cont);
        return result;
      }
      // During the QB-to-RB exchange (state 19), stay with the called
      // pass rush/coverage. Pursue the RB only after state 5 assigns him
      // actual ball possession above.
      if (slot >= 1 && slot <= 4) {
        if (ball && Number(ball.gmlstate) === 3) {
          setMove(p, ball.x, fieldY(ball.y), 1);
          return result;
        }
        rush(p, cont, players, cont.rbDefenseBlitz &&
          cont.rbDefenseBlitz.name);
        return result;
      }
      if (blitzing(cont, slot)) {
        rush(p, cont, players, cont.rbDefenseBlitz &&
          cont.rbDefenseBlitz.name);
        return result;
      }

      // Read the developing throw before reverting to the called coverage.
      // This also lets linebackers defend quick routes and crossing passes.
      if (ball && Number(ball.gmlstate) === 3 &&
          breakOnPass(p, cont, ball, arrival)) return result;
      var coverage = Number(cont.rbDefenseCoverage);
      var bySlot = assignments(cont);
      if (coverage === 0 || coverage === 1) {
        // Cover 1 keeps a single high safety; Cover 0 leaves every defender
        // accountable in man coverage while the called pressure attacks.
        if (coverage === 1 && slot === 11) zoneMove(p, cont, players, ball);
        else manMove(p, cont, bySlot);
      } else {
        zoneMove(p, cont, players, ball);
      }
      return result;
    };
  }

  // The engine sends linebackers through s_received_AI_new in several live
  // ball states instead of s_aim_AI_defense. That helper chases the nearest
  // opponent, so active coverage plans must route those calls through the
  // same assignment and zone logic used by DBs and safeties.
  var originalReceivedAI = root.gml_Script_s_received_AI_new;
  if (typeof originalReceivedAI === 'function') {
    root.gml_Script_s_received_AI_new = function (p, other) {
      if(root.RBC27&&root.RBC27.modifiers&&root.RBC27.modifiers('control.manualMovement').apply(false,{player:p,cont:controllers()[0]}))return;
      if (p && !p.gmloffense && !p.gmldead) {
        var allControllers = controllers(), active = null;
        for (var i = 0; i < allControllers.length; i++) {
          var candidate = allControllers[i];
          if (candidate &&
              (candidate.rbDefensePreset || Number(candidate.gmlkicking) === 1) &&
              Number(candidate.gmlstate) === 2 &&
              (Number(candidate.gmldown) <= 4 ||
               (Number(candidate.gmldown) === 6 && Number(candidate.gmlkicking || 0) === 0) ||
               Number(candidate.gmlkicking) === 1)) {
            active = candidate; break;
          }
        }
        if (active) {
          var b = currentBall(), holder = b && resolveId(b.gmlholder);
          var state = Number(b && b.gmlstate);
          if (!(defense.selected === p && defense.liveSnap) &&
              runKind(active, b, holder))
            return root.gml_Script_s_aim_AI_defense(p, other);
          if (b && !b.gmlis_dead &&
              ((Number(active.gmlkicking) === 1 &&
                [18,2,3].indexOf(state) >= 0) ||
               (Number(active.gmlkicking) === 0 &&
                (state === 19 || (state === 2 && active.gmlrunning_play))))) {
            // The native received-AI path bypasses aim for several linemen
            // and LBs. Route FG and pre-handoff frames through the same
            // guarded rush/coverage logic for all eleven defenders.
            return root.gml_Script_s_aim_AI_defense(p, other);
          }
          // The same football was recorded in flight on this pass. This
          // prevents punt returns or another team's possession from being
          // misidentified as an interception.
          if (b && b === active.rbPassFlightBall &&
              Number(b.gmlstate) === 5 &&
              holder && !holder.gmloffense) {
            var result = originalReceivedAI.apply(this, arguments);
            steerInterceptionReturn(p, active, holder);
            return result;
          }
          // Native received-AI otherwise overrides a corner/safety's route
          // match with nearest-player chasing on some airborne frames.
          // The native received-AI takes over on some presnap/dropback
          // frames and steers safeties straight at the closest short WR,
          // overriding the zone roof. Use the same coverage path both before
          // and after release (unless the player is manually controlled).
          var secondary=Number(p.gmlposition)===8 ||
            Number(p.gmlposition)===9;
          var manual=defense.selected===p && defense.liveSnap &&
            typeof defense.playing==='function' && defense.playing(active);
          if (!manual && (Number(p.gmlposition)===7 ||
              (secondary && (state===3 || (state===2 &&
               !active.gmlrunning_play)))))
            return root.gml_Script_s_aim_AI_defense(p, other);
        }
      }
      return originalReceivedAI.apply(this, arguments);
    };
  }

  // The controller can destroy one lineup and create another within the
  // same GameMaker frame. A cached old lineup may have no gmldead flags,
  // making all selection circles disappear even though fresh players exist.
  // Refresh only on setup and (occasionally) during the pre-snap selector.
  var selectionRecoveryCont = null, selectionRecoveryChecks = 0;
  function refreshSelectionPlayers(selector) {
    var defenders = list(ASSET_DEFENSE, true);
    // Personnel sometimes spawns after prepare() in the same engine tick.
    // Do not throw away a valid selection while that spawn is in progress.
    if (!defenders.length) return false;
    var live = new Set(defenders.filter(function(p){
      return p && !p.gmldead && !p.gmloffense;
    }));
    if (!Array.isArray(selector.players)) selector.players = [];
    var kept = 0, seen = new Set();
    for (var oldIndex = 0; oldIndex < selector.players.length; oldIndex++) {
      var candidate = selector.players[oldIndex];
      if (!live.has(candidate) || seen.has(candidate)) continue;
      selector.players[kept++] = candidate;
      seen.add(candidate);
    }
    selector.players.length = kept;
    var eligibleSlots = [5, 6, 7, 8, 9, 10, 11];
    for (var si = 0; si < eligibleSlots.length; si++) {
      var slot = eligibleSlots[si], found = null;
      for (var i = 0; i < defenders.length; i++) {
        var p = defenders[i];
        if (p && !p.gmldead && !p.gmloffense && slotOf(p) === slot &&
            [7, 8, 9].indexOf(Number(p.gmlposition)) >= 0) {
          found = p;
          break;
        }
      }
      if (found && selector.players.indexOf(found) < 0)
        selector.players.push(found);
    }
    if(root.RBC27)selector.players=root.RBC27.modifiers('defense.selectionPlayers').apply(selector.players,{cont:selector.controller});
    if (!selector.selected && !selector.liveSnap)
      selector.waitingForSelection = selector.players.length > 0;
    return selector.players.length > 0;
  }
  function recoverSelection(cont) {
    if (!cont || cont !== selectionRecoveryCont) return;
    // Never restore circles during a live snap, a punt/kick, a replay or
    // when the defense toggle is disabled. Do not undo a user's selection.
    if (!defense.playing || !defense.playing(cont) ||
        Number(cont.gmlstate) !== 2 ||
        Number(cont.gmldown) < 1 || Number(cont.gmldown) > 4 ||
        Number(cont.gmlkicking) !== 0 || cont.rbLivePunt ||
        defense.liveSnap || defense.selected) {
      selectionRecoveryCont = null;
      return;
    }
    selectionRecoveryChecks++;
    if (defense.waitingForSelection && Array.isArray(defense.players) &&
        defense.players.length && selectionRecoveryChecks % 12 !== 0)
      return;
    refreshSelectionPlayers(defense);
  }
  // On defense nothing happens until you pick a defender, which looks like a
  // frozen game unless the screen says so.
  var hint = null, hintSeen = 0;
  function snapHint(cont) {
    var doc = root.document;
    if (!doc || !defense.waitingForSelection || defense.selected ||
        !cont || Number(cont.gmlstate) !== 2 ||
        !defense.playing || !defense.playing(cont)) return;
    if (!hint) {
      hint = doc.createElement('div');
      hint.id = 'rbc-snap-hint';
      hint.style.cssText = 'position:fixed;left:50%;top:14%;transform:translateX(-50%);z-index:900;' +
        'pointer-events:none;white-space:nowrap;padding:6px 12px;border:2px solid #fff;border-radius:6px;' +
        'background:rgba(20,20,28,.88);color:#fff;font:clamp(11px,2.6vmin,18px) RBCOperator8,monospace';
      doc.body.appendChild(hint);
      root.setInterval(function () {
        if (Date.now() - hintSeen > 250) hint.style.display = 'none';
      }, 200);
    }
    var pad = defense.gamepad && defense.gamepad();
    var touch = root.matchMedia && root.matchMedia('(pointer: coarse)').matches;
    hint.textContent = pad ? 'PICK A DEFENDER AND PRESS A TO SNAP'
      : (touch ? 'TAP' : 'CLICK') + ' A CIRCLED DEFENDER TO SNAP';
    hint.style.display = 'block';
    hintSeen = Date.now();
  }
  var originalPrepare = defense.prepare;
  if (typeof originalPrepare === 'function') {
    defense.prepare = function (cont) {
      var result = originalPrepare.apply(this, arguments);
      if (!this.playing || !this.playing(cont)) {
        selectionRecoveryCont = null;
        return result;
      }
      selectionRecoveryCont = cont;
      selectionRecoveryChecks = 0;
      refreshSelectionPlayers(this);
      return result;
    };
    var originalControllerSelectionStep = root.gml_Object_obj_controller_Step_0;
    if (typeof originalControllerSelectionStep === 'function') {
      root.gml_Object_obj_controller_Step_0 = function(inst,other) {
        recoverSelection(inst);
        var result = originalControllerSelectionStep.apply(this,arguments);
        recoverSelection(inst);
        snapHint(inst);
        return result;
      };
      // Later special-teams hooks wrap this event again.
      var selectionObjects = root.JSON_game && root.JSON_game.GMObjects;
      if (Array.isArray(selectionObjects)) selectionObjects.forEach(function(o){
        if (o && o.pName === 'obj_controller')
          o.StepNormalEvent = root.gml_Object_obj_controller_Step_0;
      });
    }
  }

  // Lead the moving runner while closing, but aim at his body in the
  // contact window. No permanent leverage offset or low pursuit force.
  function carrierPursuitY(carrier, lead) {
    return clamp(carrier.y + number(carrier.vspeed,0)*lead, SIDELINE_Y_MIN, SIDELINE_Y_MAX);
  }
  // Where a defender runs to when he chases a ball carrier. Every chase uses
  // this, both teams, offline and online (handoffs, scrambles, catches,
  // returns of a fumble or pick are steered elsewhere).
  //  1. A short lead along the carrier's current velocity (7-12 frames).
  //  2. Blended toward a true intercept: the spot where he can meet the
  //     carrier at his own top speed. With smartPursuit (shipped
  //     on, fixed knob) interceptShare is the blend for every chase;
  //     without it the base is 0 (the old short lead).
  //     'run.interceptShare' modifiers may change it (run-defense.js: by
  //     difficulty on your RB/QB runs offline, as before).
  //  3. Leverage: a defender who is already goal-side of the carrier never
  //     aims behind him. With drag-to-run or a stick the carrier can run
  //     backwards; leading that path sent goal-side defenders upfield past
  //     him, so a backward loop turned every defender into a trailer.
  //     Goal-side defenders now aim just in front of him; while he retreats
  //     out of reach they hold their depth and mirror him sideways until he
  //     turns back upfield.
  // Angles only: nobody's speed changes here.
  var INTERCEPT = {share: 0.5, maxFrames: 90};
  var LEVERAGE = {px: 8, reach: 40, drift: 10};
  if (root.RBC27) {
    root.RBC27.knobs('CPU offense + difficulty', [
      {key: 'smartPursuit', label: 'Pursuit angles: every CPU-run defender (both teams, online too) cuts toward where he can meet the ball carrier instead of chasing his back', toggle: true, on: true, fixed: true},
      {key: 'interceptShare', label: 'Pursuit angles: share of a true intercept (0 = old short lead, 1 = full intercept)', min: 0, max: 1, step: 0.05, base: INTERCEPT.share, plain: true, fixed: true}
    ]);
    if (typeof root.RBC27.feature === 'function') root.RBC27.feature({id: 'smartPursuit', area: 'gameplay', name: 'Smarter pursuit angles',
      default: true, online: 'host', tuning: {interceptShare: INTERCEPT.share}});
  }
  function baseInterceptShare() {
    var R = root.RBC27;
    if (!R || typeof R.on !== 'function' || !R.on('smartPursuit')) return 0;
    var v = Number(R.value('smartPursuit', 'interceptShare'));
    return Number.isFinite(v) ? v : INTERCEPT.share;
  }
  function interceptPoint(p, carrier) {
    var vx = number(carrier.hspeed,0), vy = number(carrier.vspeed,0);
    var dx = carrier.x-p.x, dy = carrier.y-p.y;
    var s = number(p.rbOffenseSpeedCap, number(p.gmlmy_accel,0)*0.94/0.06);
    if (!(s > 0) || Math.hypot(dx,dy) <= 20 || Math.hypot(vx,vy) < 0.3) return null;
    // Solve |C + V t - P| = s t for the earliest t > 0.
    var a = vx*vx + vy*vy - s*s, b = 2*(vx*dx + vy*dy), k = dx*dx + dy*dy, t;
    if (Math.abs(a) < 1e-6) t = b < 0 ? -k/b : -1;
    else {
      var disc = b*b - 4*a*k;
      if (disc < 0) return null;              // he cannot meet him: keep chasing
      var r = Math.sqrt(disc), t1 = (-b-r)/(2*a), t2 = (-b+r)/(2*a);
      t = Math.min(t1 > 0 ? t1 : Infinity, t2 > 0 ? t2 : Infinity);
    }
    if (!(t > 0) || !Number.isFinite(t)) return null;
    t = Math.min(t, INTERCEPT.maxFrames);
    return {x: carrier.x + vx*t, y: clamp(carrier.y + vy*t, SIDELINE_Y_MIN, SIDELINE_Y_MAX)};
  }
  function runPursuitTarget(p, cont, carrier) {
    var dir = driveDir(cont, carrier);
    var distance = Math.hypot(carrier.x-p.x, carrier.y-p.y), ahead = (p.x-carrier.x)*dir > 5;
    var lead = distance <= 20 ? 0 : clamp((distance-20)/13,0,ahead?7:12);
    var x = carrier.x + number(carrier.hspeed,0)*lead;
    return refinePursuit(p, cont, carrier, {x:x,y:carrierPursuitY(carrier,lead)}, true);
  }
  // Steps 2 and 3 above, on top of a lead spot. run = a read run (handoff
  // or scramble), as opposed to a catch or other carry.
  function refinePursuit(p, cont, carrier, target, run) {
    var dir = driveDir(cont, carrier);
    var dx = carrier.x-p.x, dy = carrier.y-p.y;
    var distance = Math.hypot(dx,dy), ahead = -dx*dir > 5;
    var share = baseInterceptShare();
    if (interceptShareModifiers) share = Number(interceptShareModifiers.apply(share,
      {player:p, cont:cont, carrier:carrier, run:!!run}));
    share = clamp(number(share, 0), 0, 1);
    var meet = share > 0 ? interceptPoint(p, carrier) : null;
    if (meet) {
      target.x += (meet.x - target.x)*share;
      target.y += (meet.y - target.y)*share;
    }
    if (ahead && distance > 20) {
      // Retreating carrier out of reach: hold your depth (drift in a few
      // px at a time) and mirror him sideways, instead of running upfield
      // after a faster man and building momentum the wrong way. He has to
      // come back through you. Within reach, attack from the goal side.
      var back = number(carrier.hspeed,0)*dir < -0.3;
      var hold = LEVERAGE.px;
      if (back && distance > LEVERAGE.reach)
        hold = Math.max(LEVERAGE.px, -dx*dir - LEVERAGE.drift);
      if ((target.x - carrier.x)*dir < hold) target.x = carrier.x + dir*hold;
    }
    // Other files may still adjust the spot through 'run.pursuitTarget'.
    return pursuitTargetModifiers ? pursuitTargetModifiers.apply(target,
      {player:p, cont:cont, carrier:carrier}) : target;
  }

  // ---- Gap fits and contain on handoffs (runFits: on by default, debug
  // off-switch kept). Without this every defender, once he has read
  // the handoff, chases the ball carrier, so the whole front converges on
  // one spot and the hole the back picks has nobody in it. With it, when a
  // handoff is first read on a play, the box (DL and LBs) is split up:
  //   - the outermost box defender on each side keeps CONTAIN: he stays
  //     outside the back and a step downfield, so bouncing every run to the
  //     sideline is not free; he attacks once the back is inside and near;
  //   - the rest each own one GAP: the lanes between the offensive linemen
  //     and outside the tackles, matched by alignment. He fills his gap at
  //     the line (DL right at it, LBs a few yards off) and squeezes toward
  //     the back, and attacks when the back runs into his lane.
  // Everyone switches to normal pursuit once the back is past the line by
  // fitRelease px, or within fitAttack px of him. Defenders who are engaged
  // with a blocker stay engaged (the block decides the hole). Nobody is
  // faster: this only changes where a defender runs to.
  // Both teams' AI defenders, on RB handoffs only (not scrambles, catches).
  // Online: host, with shipped values (on).
  var FITS = {fitRelease: 14, fitAttack: 18, dlDepth: 6, lbDepth: 26, edgeOut: 16, edgeDepth: 12, squeeze: 8};
  // Share of box defenders who play their fit, by difficulty row 1-4
  // (Easy..Heisman); the others chase the ball as before. Lower levels keep
  // more open lanes, so running stays easier there.
  var FIT_SHARE = [1, 0.4, 0.8, 0.9, 1];
  if (root.RBC27) {
    root.RBC27.knobs('New features (test)', [
      {key: 'runFits', label: 'Run game: CPU-run defenders fill gaps + keep contain on handoffs; broken tackles and line blocks decided by ratings', toggle: true, on: true},
      {key: 'fitRelease', label: 'Run game: back this far past the line (px, 20 = 1 yd) and everyone pursues', min: 0, max: 40, step: 2, base: FITS.fitRelease, plain: true},
      {key: 'fitAttack', label: 'Run game: back this close to a gap defender (px) and he attacks', min: 8, max: 40, step: 2, base: FITS.fitAttack, plain: true}
    ]);
    if (typeof root.RBC27.feature === 'function') root.RBC27.feature({id: 'runFits', area: 'gameplay',
      name: 'Run game: gap fits, contain, rated tackles and blocks', default: true, online: 'host',
      tuning: {fitRelease: FITS.fitRelease, fitAttack: FITS.fitAttack}});
  }
  function fitsOn() {
    var R = root.RBC27;
    return !!(R && typeof R.on === 'function' && R.on('runFits'));
  }
  function fitNumber(key) {
    var R = root.RBC27, v = R && typeof R.value === 'function' ? Number(R.value('runFits', key)) : NaN;
    return Number.isFinite(v) ? v : FITS[key];
  }
  // Plain assignment (no engine calls; tests/run-fits.test.cjs).
  // box: [{key, y}], line: [y of each offensive lineman], mid: ball y.
  // Returns {key: {role: 'edge', side, y} | {role: 'gap', y}}.
  function assignFits(box, line, mid) {
    var out = {};
    if (!box || box.length < 3 || !line || line.length < 2) return out;
    var ys = line.slice().sort(function (a, b) { return a - b; });
    var lanes = [ys[0] - 14];
    for (var i = 0; i + 1 < ys.length; i++) lanes.push((ys[i] + ys[i + 1]) / 2);
    lanes.push(ys[ys.length - 1] + 14);
    var sorted = box.slice().sort(function (a, b) { return a.y - b.y; });
    var rest = sorted;
    if (sorted.length >= 4) {
      var low = sorted[0], high = sorted[sorted.length - 1];
      out[low.key] = {role: 'edge', side: -1, y: Math.min(low.y, lanes[0] - 16)};
      out[high.key] = {role: 'edge', side: 1, y: Math.max(high.y, lanes[lanes.length - 1] + 16)};
      rest = sorted.slice(1, -1);
    }
    // In alignment order, each takes the nearest lane not yet taken that
    // keeps the order (no two defenders crossing to swap gaps).
    var next = 0;
    rest.forEach(function (d, k) {
      var left = rest.length - k - 1, best = -1, gap = Infinity;
      for (var j = next; j < lanes.length - left; j++) {
        var g = Math.abs(lanes[j] - d.y);
        if (g < gap) { gap = g; best = j; }
      }
      if (best < 0) return;
      out[d.key] = {role: 'gap', y: lanes[best]};
      next = best + 1;
    });
    return out;
  }
  function runFitsFor(cont) {
    var serial = Number(cont.rbDefensePlanSerial) || 0;
    var cached = cont.rbRunFits;
    if (cached && cached.serial === serial) return cached.fits;
    var box = [], line = [], mid = middleY(cont), scrim = scrimmageX(cont), dir = driveDir(cont);
    list(ASSET_OFFENSE).forEach(function (o) {
      if (o && o.gmloffense && !o.gmldead && Number(o.gmlposition) === 5) line.push(number(o.y, mid));
    });
    list(ASSET_DEFENSE).forEach(function (d) {
      if (!d || d.gmloffense || d.gmldead) return;
      var pos = Number(d.gmlposition), depth = (number(d.x, scrim) - scrim) * dir;
      if ((pos === 6 || pos === 7) && depth < 140 && Math.abs(number(d.y, mid) - mid) < 110)
        box.push({key: slotOf(d), y: number(d.y, mid)});
    });
    var fits = assignFits(box, line, mid);
    cont.rbRunFits = {serial: serial, fits: fits};
    return fits;
  }
  // Where a fitting defender goes this tick, or null to pursue normally.
  function fitTarget(p, cont, carrier, read) {
    if (!read || read.kind !== 'rb' || !fitsOn()) return null;
    var fit = runFitsFor(cont)[slotOf(p)];
    if (!fit) return null;
    var row = 2;
    try { row = root.RBC27Difficulty.rows(cont) || 2; } catch (_) {}
    if (runRoll(cont, p, 5) >= FIT_SHARE[clamp(row, 1, 4)]) return null;
    var dir = driveDir(cont, carrier), scrim = scrimmageX(cont);
    if ((carrier.x - scrim) * dir > fitNumber('fitRelease')) return null;
    var attack = fitNumber('fitAttack');
    var dx = carrier.x - p.x, dy = carrier.y - p.y;
    if (Math.hypot(dx, dy) <= attack) return null;
    if (fit.role === 'edge') {
      // Outside the back: attack once he is inside you and close.
      var outside = (carrier.y - p.y) * fit.side; // > 0: he is outside you
      if (outside < 0 && Math.abs(dy) <= attack * 1.5 && Math.abs(dx) <= attack * 2) return null;
      var y = fit.side > 0 ? Math.max(fit.y, carrier.y + FITS.edgeOut) : Math.min(fit.y, carrier.y - FITS.edgeOut);
      var x = Math.max((carrier.x - scrim) * dir + FITS.edgeDepth, -FITS.edgeDepth);
      return {x: scrim + dir * x, y: fieldY(y)};
    }
    // Gap: the back is heading into your lane, take him on.
    if (Math.abs(carrier.y - fit.y) <= attack * 0.75 && Math.abs(dx) <= attack * 3) return null;
    var depth = Number(p.gmlposition) === 6 ? FITS.dlDepth : FITS.lbDepth;
    return {x: scrim + dir * depth, y: fieldY(fit.y + clamp(carrier.y - fit.y, -FITS.squeeze, FITS.squeeze))};
  }

  // Only correct a front-side defender who is actually about to cross
  // the runner's path while still laterally out of tackling range.
  // Never cap total speed, brake a trailing defender, or brake in contact.
  function guardRunApproach(p, cont, carrier) {
    var dir = driveDir(cont,carrier), dx = carrier.x-p.x, dy = carrier.y-p.y;
    var distance = Math.hypot(dx,dy), gap = -dx*dir;
    if (distance <= 20 || distance > 68 || gap <= 0 || Math.abs(dy) <= 15)
      return false;
    var vx = number(p.hspeed,0), vy = number(p.vspeed,0);
    var forward = vx*dir;
    // Only remove the excess downhill momentum when crossing is imminent.
    // Preserve lateral velocity and forward pursuit.
    var relative = forward-number(carrier.hspeed,0)*dir;
    if (forward >= -0.15 || relative >= 0 || gap+relative*6 >= 6) return false;
    var floor = Math.min(0,number(carrier.hspeed,0)*dir-Math.max(0,gap-6)/6);
    if (forward >= floor) return false;
    p.hspeed = Math.max(forward*0.65,floor)*dir;
    return true;
  }

  // Brief, cooldown-limited breakdown before tackling. The optional pause
  // is separate from the mandatory close-approach velocity guard above.
  function tackleBreakdown(p, cont, carrier, read) {
    if (!p || !carrier || carrier.gmldead) return false;
    var vx = number(p.hspeed, 0), vy = number(p.vspeed, 0);
    var dx = number(carrier.x, p.x) - number(p.x, 0);
    var dy = number(carrier.y, p.y) - number(p.y, 0);
    var distance = Math.hypot(dx, dy), speed = Math.hypot(vx, vy);
    if (read && (distance <= 20 || (p.x-carrier.x)*driveDir(cont,carrier) <= 0))
      p.rbTackleBrakeFrames = 0;
    if (p.rbTackleBrakeFrames > 0) {
      p.rbTackleBrakeFrames--;
      if (read) p.gmljforce = 0.55;
      p.hspeed = vx * (read ? 0.86 : 0.82);
      p.vspeed = vy * (read ? 0.90 : 0.82);
      p.rbChaseSpeed = 0;
      return true;
    }
    p.rbTackleBrakeCooldown = Math.max(0,
      number(p.rbTackleBrakeCooldown, 0) - 1);
    var ahead = (number(p.x, 0) - number(carrier.x, 0)) *
      driveDir(cont, carrier) > 7;
    var closing = distance > 0 ? (vx * dx + vy * dy) / distance : 0;
    if (read) {
      // Read the runner early enough to plant before he passes. A
      // dangerous crossing must trigger a breakdown regardless of chance.
      var relativeX = vx - number(carrier.hspeed,0);
      var gap = -dx*driveDir(cont,carrier);
      var crossing = gap > 0 && Math.abs(dy) > 15 &&
        vx*driveDir(cont,carrier) < -0.15 &&
        gap + relativeX*driveDir(cont,carrier)*6 < 6;
      if (read.breakdownTried || !ahead || speed < 0.8 || distance <= 24 ||
          distance > clamp(speed * 15 + 12, 35, 65) ||
          (!crossing && (closing < 0.55 || Math.abs(dy) <= 15))) return false;
      read.breakdownTried = true;
      if (!crossing && runRoll(cont, p, 2) >= 0.50) return false;
      p.rbTackleBrakeFrames = 3 + Math.floor(runRoll(cont, p, 3) * 4);
      p.gmljforce = 0.55;
      p.hspeed = vx * 0.72;
      p.vspeed = vy * 0.82;
      p.rbChaseSpeed = 0;
      return true;
    }
    if (!ahead || speed < 0.85 || closing < 0.8 || Math.abs(dy) > 70 ||
        distance > clamp(speed * 18 + 8, 28, 82) ||
        p.rbTackleBrakeCooldown > 0) return false;
    p.rbTackleBrakeFrames = 3;
    p.rbTackleBrakeCooldown = 18;
    p.hspeed = vx * 0.70;
    p.vspeed = vy * 0.70;
    p.rbChaseSpeed = 0;
    return true;
  }

  // All carrier pursuit now uses one shared steering/velocity path below.
  // The previous CPU-only force boost and user-only acceleration boost were
  // applied at different times and could be erased by subsequent caps.
  defense.pursueHumanScramblingQB = function () {};
  defense.applyHumanPursuit = function (p) { if (p) p.rbHumanPursuitActive = false; };

  root.RBDefensePerformanceStats = function () {
    return { offenseCacheHits: offenseCacheHits, offenseCacheMisses: offenseCacheMisses,
      instanceCacheHits: snapshotHits, instanceCacheMisses: snapshotMisses,
      instanceFrameHits: snapshotFrameHits };
  };
  root.RBDefenseRework = {
    // Your defense has no audible button: the coverage picker
    // (defense-coverage.js) replaced it. The native audible button's
    // events (RetroBowl.js hand edits) ask this while the CPU has the
    // ball, and destroy the button when it says no.
    canAudible: function () { return false; },
    updateDestination: function (p, other) {
      var ball = currentBall(), active = controllers()[0];
      if(root.RBC27&&root.RBC27.modifiers&&root.RBC27.modifiers('control.manualMovement').apply(false,{player:p,cont:active}))return;
      if (p && !p.gmloffense && !p.gmldead && ball && !ball.gmlis_dead &&
          ([2, 3, 5, 13, 19].indexOf(Number(ball.gmlstate)) >= 0 ||
           (Number(ball.gmlstate) === 18 && active &&
            Number(active.gmlkicking) === 1)))
        root.gml_Script_s_aim_AI_defense(p, other);
    },
    // Other files adjust a pursuer's velocity after this step through
    // 'run.pursuit' modifiers (run-defense.js: real speed on your runs).
    applyPursuitVelocity: function (p, cont, ball) {
      // Skip both native pursuit and downstream velocity modifiers for
      // a manually controlled career player; keep teammate AI intact.
      if(p&&!p.gmloffense&&root.RBC27&&root.RBC27.modifiers&&
         root.RBC27.modifiers('control.manualMovement').apply(false,{player:p,cont:cont})){
        p.rbChaseSpeed=0;return;
      }
      root.RBDefenseRework.pursuitVelocityNative(p, cont, ball);
      if (pursuitModifiers) pursuitModifiers.apply(undefined, {player:p, cont:cont, ball:ball});
    },
    pursuitVelocityNative: function (p, cont, ball) {
      var manuallyControlled = p && defense.selected === p &&
        defense.liveSnap && typeof defense.playing === 'function' &&
        defense.playing(cont);
      if (!p || p.gmloffense || p.gmldead || manuallyControlled ||
          !cont || Number(cont.gmlstate) !== 2 ||
          !ball || ball.gmlis_dead || Number(ball.gmlstate) !== 5 ||
          (p.gmltackling && p.gmltackling !== -4)) {
        if (p) p.rbChaseSpeed = 0;
        return;
      }
      var carrier = resolveId(ball.gmlholder), dir = driveDir(cont, p);
      if (!carrier || !carrier.gmloffense || carrier.gmldead) {
        p.rbChaseSpeed = 0; return;
      }
      // Tick on the native velocity step, not repeated aim callbacks.
      var read = runRead(p, cont, ball, carrier);
      if (read && read.frames < read.delay) {
        read.frames++;
        // Native momentum should not carry a defender through the gap
        // at full speed while he is still recognizing a handoff.
        if (read.kind === 'rb') {
          p.hspeed = number(p.hspeed,0)*0.96;
          p.vspeed = number(p.vspeed,0)*0.96;
        }
        p.rbChaseSpeed = 0;
        return;
      }
      if (read) {
        if (tackleBreakdown(p, cont, carrier, read)) {
          guardRunApproach(p,cont,carrier);
          return;
        }
        guardRunApproach(p,cont,carrier);
      }
      if (number(p.gmljforce, 0) < 0.2) {
        p.rbChaseSpeed = 0;
        return;
      }
      var dx = carrier.x - p.x, dy = carrier.y - p.y, distance = Math.hypot(dx, dy);
      if (!read && !(distance <= 20 && nearSideline(carrier.y)) &&
          tackleBreakdown(p, cont, carrier, null)) return;
      if ((!read && (carrier.x - scrimmageX(cont)) * dir < 160) ||
          (carrier.x - p.x) * dir < 3) {
        p.rbChaseSpeed = 0; return;
      }
      var vx = number(p.hspeed, 0), vy = number(p.vspeed, 0), speed = Math.hypot(vx, vy);
      if (speed < 0.1 || (vx * dx + vy * dy) / (speed * distance) < 0.55) {
        p.rbChaseSpeed = 0; return;
      }
      var rating = number(p.rbGameplaySpeed, 5);
      var runnerSpeed = Math.hypot(number(carrier.hspeed, 0), number(carrier.vspeed, 0));
      var extreme = !!(root.RBC27Difficulty && root.RBC27Difficulty.heismanRules(cont));
      var cpuExtreme = extreme &&
        Number(cont.gmlpossession) === Number(cont.gmlhuman_team);
      var userDefenseExtreme = extreme &&
        Number(cont.gmlpossession) !== Number(cont.gmlhuman_team);
      // Human-team CPU defenders should close attainable downfield gaps on
      // Extreme rather than permanently running a step behind the carrier.
      var pace = number(p.rbGameplayPursuitScale, 1);
      if (pace <= 0) pace = 1;
      if (userDefenseExtreme) pace = Math.max(1, pace);
      var ratio = userDefenseExtreme ? 1.10 + rating * 0.006 :
        (cpuExtreme ? 1.04 : 1.06) + rating * 0.006;
      var target = Math.max(speed, runnerSpeed * ratio * pace);
      var maximum = (userDefenseExtreme ? 3.45 : cpuExtreme ? 3.05 : 3.2) * pace;
      target = Math.max(speed, Math.min(maximum, target));
      // A modest acceleration ramp survives native friction without
      // teleporting or changing permanent attributes.
      p.rbChaseSpeed = Math.min(target,
        Math.max(speed, number(p.rbChaseSpeed, 0)) +
        (userDefenseExtreme ? 0.075 : 0.035));
      p.hspeed = vx / speed * p.rbChaseSpeed;
      p.vspeed = vy / speed * p.rbChaseSpeed;
    },
    pursuitTarget: runPursuitTarget,
    assignFits: assignFits,
    fitShare: FIT_SHARE,
    fitTarget: fitTarget,
    coverageParityForce: coverageParityForce,
    pursuit: INTERCEPT,
    names: names.slice(),
    weights: weights,
    classifySituation: classify,
    chooseLooks: chooseLooks,
    chooseCoverage: chooseCoverage,
    preventAllowed: preventAllowed,
    scoreAwareRow: scoreAwareRow,
    alignDefender: baseAlignment,
    zoneSpec: zoneSpec,
    zoneMove: zoneMove,
    manMove: manMove,
    dbLeverageMove: dbLeverageMove,
    isDeepSafety: isDeepSafety,
    deepSafetyMove: deepSafetyMove,
    bestUnderneathTargets: bestUnderneathTargets,
    predictPassArrival: passArrival,
    targetForSlot: targetForSlot,
    assignments: assignments,
    // Re-plan the pre-snap defense around a given coverage (0-4), realigning
    // every defender. Used by the coverage picker (defense-coverage.js).
    applyCoverage: function (cont, next) {
      next = Number(next);
      if (!cont || !(next >= 0 && next <= 4)) return false;
      cont.rbDefenseSituation = classify(cont);
      cont.rbDefenseCoverage = next;
      cont.rbDefensePreset = names[next];
      cont.gmldefensive_cover = next === 4 ? 3 : next;
      cont.rbDefenseLooks = chooseLooks(cont, cont.rbDefenseSituation, next);
      cont.rbDefenseBlitz = chooseBlitz(cont, next, cont.rbDefenseSituation);
      cont.rbDefenseBlitzSlots = cont.rbDefenseBlitz.slots;
      cont.rbDefensePlanSerial = (Number(cont.rbDefensePlanSerial) || 0) + 1;
      cont.rbDefenseAssignments = null;
      cont.rbDefenseDeepLanes = null;
      list(ASSET_DEFENSE).forEach(function (p) { if (p && !p.gmldead) baseAlignment(p, cont); });
      return true;
    }
  };
  // Audibles belong to your offense only. While the CPU has the ball the
  // count is 0, so the native play setup never creates the button, and a
  // stray press (gamepad) does nothing.
  var originalCountAudibles = root.gml_Script_s_count_audibles;
  if (typeof originalCountAudibles === 'function') {
    root.gml_Script_s_count_audibles = function (inst, other) {
      var cont = controllers()[0];
      if (cont && defense.opponent(cont)) return 0;
      var count = originalCountAudibles.apply(this, arguments);
      // The native QB setup reads the current side's count but always writes
      // to P1 (or both players for a backup). Initialize just this offense
      // on its first snap after each reset, using the normal QB allowance.
      if (count < 0 && cont && !cont.gmlkicking && inst && inst.gmlposition === 1 &&
          inst.gmlpmap != null && root.RBC27.onlineHost()) {
        count = inst.gmlpmap === -4 ? 3 : root.gml_Script_s_get_num_audibles(inst, other, inst.gmlpmap);
        if (cont.gmlpossession) cont.gmlaudibles_p2 = count;
        else cont.gmlaudibles = count;
      }
      return count;
    };
  }
  var originalDoAudible = root.gml_Script_s_do_audible;
  if (typeof originalDoAudible === 'function') {
    root.gml_Script_s_do_audible = function (inst, other) {
      if (root.RBC27 && !root.RBC27.modifiers('control.audible').apply(true, {attempt: true})) return;
      var cont = controllers()[0];
      if (cont && defense.opponent(cont)) return;
      return originalDoAudible.apply(this, arguments);
    };
    if (root.RBC27 && root.RBC27.layer) root.RBC27.layer('s_do_audible', 'gameplay/defense-rework', originalDoAudible);
  }
  // GameMaker keeps copies of native script functions in its numeric table.
  // Updating window functions alone does not change engine calls.
  var scripts = root.JSON_game && root.JSON_game.Scripts;
  if (Array.isArray(scripts)) {
    [[originalChoose, root.gml_Script_s_choose_defensive_formation],
     [originalPosition, root.gml_Script_s_set_position_defense],
     [originalDestination, root.gml_Script_s_get_destination],
     [originalAim, root.gml_Script_s_aim_AI_defense],
     [originalReceivedAI, root.gml_Script_s_received_AI_new],
     [originalCheckDive, root.gml_Script_s_check_dive],
     [originalSwitchDrive, root.gml_Script_s_switch_drivedirection],
     [originalCountAudibles, root.gml_Script_s_count_audibles],
     [originalDoAudible, root.gml_Script_s_do_audible]]
      .forEach(function (pair) {
        if (typeof pair[0] !== 'function' || typeof pair[1] !== 'function') return;
        for (var i = 0; i < scripts.length; i++)
          if (scripts[i] === pair[0]) scripts[i] = pair[1];
      });
  }
  console.info('[RBC27 defense] Sticky comeback coverage and delayed pass reads active.');
})(typeof window !== 'undefined' ? window : null);
