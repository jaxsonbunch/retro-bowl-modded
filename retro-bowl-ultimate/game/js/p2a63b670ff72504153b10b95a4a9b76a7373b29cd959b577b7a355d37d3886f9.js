/*
 * RBC27 catching: the one owner of what happens when a pass reaches players.
 *
 * Owns two compiled scripts (RBC27.hook, see html5game/mod/core.js):
 *   s_check_ball_collision  a player touching the airborne ball: catch, pick,
 *                           tip. Layers, inside out: native check -> balance
 *                           (reach by side, two-deflection budget) -> ball
 *                           skills + contested catches for YOUR defender.
 *   s_check_tipped          native bobble check, then 'catch.tipped'
 *                           modifiers from other files (crowd noise, wet ball).
 * To change how catching works, change this file. To make something else
 * affect catching, add a modifier instead of wrapping these scripts:
 *   RBC27.modifiers('catch.tipped').add('myThing', function (tipped, ctx) {
 *     // ctx.inst = the player, ctx.other; return true to make it a drop
 *   });
 * The core refuses a second owner of these scripts.
 *
 * Moved here unchanged (Dec 2026 cleanup) from gameplay-balance-2026.js
 * (catch balancing) and debug-overlay.js (ball skills, contested catches).
 * The CPU receiver's catch assist itself is native (obj_player step).
 *
 * Online: shared gameplay. In Head to Head the shipped values below are used
 * on both devices; debug overrides on either device do not apply.
 */
(function (root) {
  'use strict';
  // Debug-panel knobs this file reads (values: html5game/mod/tuning.js).
  if (root && root.RBC27) {
    root.RBC27.knobs('Defense: your defender', [
      {key: 'pickChance', label: 'Pick chance when in position (x0.6 on Heisman)', min: 0, max: 1, step: 0.05, base: 0.6, pct: true, fixed: true}
    ]);
  }
  if (!root || !root.RBC27 || root.RBC27Catching || !root.RBDefense || !root.RBGameplayRatings) return;
  var RBC27 = root.RBC27, OWNER = 'gameplay/catching';
  var defense = root.RBDefense, ratings = root.RBGameplayRatings;
  var ASSET_CONTROLLER = RBC27.ASSET.CONTROLLER, ASSET_OFFENSE = RBC27.ASSET.OFFENSE;

  // Shipped values; the debug panel (debug-overlay.js knobs) can override
  // them offline while debug is on.
  var SHIPPED = {pickChance: 0.6};
  RBC27.feature({id: 'ballSkills', area: 'gameplay', name: 'Ball skills by position + contested catches',
    online: 'host', tuning: {pickChance: SHIPPED.pickChance}});
  function setting(key) {
    if (RBC27.online()) return SHIPPED[key];
    var t = root.RBC27Tuning;
    return t && Object.prototype.hasOwnProperty.call(t, key) ? t[key] : SHIPPED[key];
  }
  var tippedModifiers = RBC27.modifiers('catch.tipped');
  var reachModifiers = RBC27.modifiers('catch.reach');
  var saveBobble = RBC27.modifiers('catch.canSaveBobble');
  var completed = RBC27.modifiers('catch.completed');
  var BOBBLE_FIELDS = ['gmldirec','gmlvelocity','gmlzvel','gmlroll','gmldropped_time','gmlstate','gmlholder'];
  var receiverCheck = null;

  function list(asset) {
    try { return root.GetWithArray(root.YYASSET_REF(asset)) || []; } catch (_) { return []; }
  }
  function controller() { return RBC27.controller(); }
  function onlineMatch() { return root.RBC27.online() ? root.RBC27H2HGameplay : null; }
  function liveDefense(cont) {
    return !!(defense && cont && defense.liveSnap && !defense.waitingForSelection &&
      typeof defense.playing === 'function' && defense.playing(cont));
  }
  function currentBall() {
    try { return defense && defense.ball ? defense.ball() : null; } catch (_) { return null; }
  }
  // The live airborne football (gmlmaster_ball is usually a handle).
  function ball() {
    var handle = root.global && root.global.gmlmaster_ball;
    if (handle && typeof handle === 'object' &&
        handle.gmlstate !== undefined) return handle;
    try {
      var found = root.GetWithArray(handle);
      if (found && found[0] && found[0].gmlstate !== undefined)
        return found[0];
    } catch (_) {}
    try { return defense.ball ? defense.ball() : null; } catch (_) { return null; }
  }
  function playerIsCPU(p, c) { return ratings.playerIsCPU(p, c || controller()); }

  // Catch balancing applies to the real airborne football, not the engine's
  // instance handle. CPU defenders retain the existing 15% reduction;
  // human-team defenders are cut to 55% of their previous interception reach.
  // CPU offensive receivers gain roughly 25% relative catching reach.
  // Saved skill bars, kickoffs, fumbles and user receiving are untouched.
  // Downs 1-4 and the two-point try (down 6): passes on a try follow the
  // same catch rules as any other snap. Kicks and PATs keep native catching.
  function scrimmageSnap(c) {
    var down = Number(c && c.gmldown);
    return !!c && ((down >= 1 && down <= 4) || down === 6) &&
      Number(c.gmlkicking) === 0;
  }
  function balancedCollision(previous) {
    return function (p, other) {
      var c=controller(), b=ball();
      if (!p || !c || !b || Number(b.gmlstate)!==3 || b.gmlis_dead ||
          !scrimmageSnap(c))
        return previous.apply(this,arguments);
      // At most two distinct airborne deflections can be contested by the
      // defense; additional defender touches cannot create pinball picks.
      if (!p.gmloffense && Number(b.rbRbc27DeflectionCount)>=2) return false;
      var original=Number(p.gmlballdist), factor=1;
      if (p.gmloffense) {
        if (playerIsCPU(p,c) && [2,3,4].indexOf(Number(p.gmlposition))>=0)
          factor=1/1.25;
      } else {
        factor=playerIsCPU(p,c)?1/0.85:1/(0.85*0.55);
      }
      var beforeDir=Number(b.gmldirec), beforeZ=Number(b.gmlzvel),
          beforeSpeed=Number(b.gmlvelocity), beforeTouch=b.gmllast_touched_by,
          beforeDrop=Number(b.gmldropped_time);
      var context = {player:p, cont:c, ball:b};
      var oldDistance = original * factor, reach = 0, limit = 20;
      var check = null, previousCheck = receiverCheck;
      if (Number.isFinite(original) && (!b.gmlholder || b.gmlholder === -4) &&
          original <= 25 && (p.gmloffense || Number(p.gmlposition) === 8)) {
        reach = reachModifiers.apply(0, context);
        if (p.gmloffense && (reach || saveBobble.apply(false, context))) {
          var master = RBC27.master(), radius = (Number(c.gmldifficulty) + 5) / 15;
          if (master && Number(master.gmlop_difficulty) >= 3 && p.gmlpmap)
            radius = Number(root.gml_Script_s_get_attribute(p, other, p.gmlpmap, 'skill')) / 11;
          limit = Math.min(20, 15 + 5 * radius);
          check = receiverCheck = {player:p, ctx:context, canSave:oldDistance <= limit, saved:false};
        }
      }
      if(Number.isFinite(original))p.gmlballdist=Math.max(0, oldDistance-reach);
      var result;
      try { result=previous.apply(this,arguments); }
      finally {
        receiverCheck=previousCheck;
        if(Number.isFinite(original))p.gmlballdist=original;
      }
      if ((!b.gmlis_dead && b.gmlholder == p.id) && (p.gmloffense || reach > 0)) {
        context.savedBobble=!!(check && check.saved);
        context.extendedReach=reach>0 && oldDistance>limit;
        completed.apply(false, context);
      }
      // Only treat an actual change to the airborne ball's trajectory or
      // touch attribution DURING collision as a tip. Merely checking a
      // nearby player each frame must never exhaust the tip budget.
      if(Number(b.gmlstate)===3 && !b.gmlis_dead) {
        var dir=Number(b.gmldirec),z=Number(b.gmlzvel),
            speed=Number(b.gmlvelocity);
        // Native check_tipped() calls drop_ball(), which updates dropped_time
        // before the ball resumes flight; this is the most reliable marker.
        var dropped=Number(b.gmldropped_time);
        var tipped=(Number.isFinite(dropped) && dropped!==beforeDrop) ||
          (beforeTouch!==b.gmllast_touched_by &&
             b.gmllast_touched_by!==undefined &&
             b.gmllast_touched_by!==null && b.gmllast_touched_by!==-4) ||
          (Number.isFinite(beforeDir)&&Number.isFinite(dir)&&
            Math.abs(((dir-beforeDir+540)%360)-180)>2) ||
          (Number.isFinite(beforeZ)&&Number.isFinite(z)&&
            Math.abs(z-beforeZ)>0.18) ||
          (Number.isFinite(beforeSpeed)&&Number.isFinite(speed)&&
            Math.abs(speed-beforeSpeed)>0.25);
        if(tipped) {
          b.rbRbc27DeflectionCount=(Number(b.rbRbc27DeflectionCount)||0)+1;
          if(b.rbRbc27DeflectionCount>=2) {
            // Kill the second ricochet's hang time so the ball falls rather
            // than floating through a crowd for another easy interception.
            if(Number.isFinite(z))b.gmlzvel=Math.min(z,-0.35);
            if(Number.isFinite(speed))b.gmlvelocity=speed*0.72;
          }
        }
      }
      return result;
    };
  }

  // ---- Ball skills by position. The balance script shrinks every human
  // defender's catch reach to 55% (and the native code then cancels 40% of
  // the picks that remain), so a defender in perfect position often watches
  // the ball go through to the receiver. With this on, YOUR defender's reach
  // depends on where he is: level with or ahead of the receiver (closer to
  // the ball) gets the CPU defenders' reach, and timing the high jump gets
  // the full native reach. Trailing keeps today's reduced reach. When you are
  // in position and the pick roll fails, the ball is deflected instead of
  // passing through you. CPU defenders and the human offense are unchanged.
  var HUMAN_DEF_FACTOR = 1 / (0.85 * 0.55), stats = {breakups: 0, picks: 0};
  // Difficulty scaling, indexed by difficulty level 1-4 (4 = Heisman). Harder
  // modes need tighter position to count, convert fewer contacts into picks
  // (slider x mult) and let some failed picks through to the native catch
  // check instead of a guaranteed knockdown. Timing the jump keeps full reach
  // on every mode, so the skill reward stays while the free outcomes shrink.
  var BALL_SKILL_SCALE = {
    // px you may be farther from the ball than the receiver and still play
    // it. 1 px on Heisman meant being dead level or ahead; trailing by the
    // width of a foot lost the ball. A timed jump adds jumpReach on top.
    window:  [0, 10, 8, 7, 6],
    jumpReach: [0, 6, 6, 5, 5],
    pick:    [0, 1, 0.9, 0.75, 0.6], // x pickChance slider
    breakup: [0, 1, 0.95, 0.85, 0.7] // knockdown chance when the pick fails
  };
  function contestSlack(level, jumping) {
    var o = root.__rbOverrides; // headless measurement only
    var win = o && o.ballWindow || BALL_SKILL_SCALE.window, jr = o && o.jumpReach || BALL_SKILL_SCALE.jumpReach;
    return win[level] + (jumping ? jr[level] : 0);
  }
  function ballSkillLevel(cont) { return root.RBC27Difficulty.defender(cont); } // online = 4
  root.RBC27Debug_ballSkillScale = function () {
    var level = ballSkillLevel(list(ASSET_CONTROLLER)[0]);
    return {level: level, slack: contestSlack(level, false), jumpSlack: contestSlack(level, true),
      pick: setting('pickChance') * BALL_SKILL_SCALE.pick[level], breakup: BALL_SKILL_SCALE.breakup[level]};
  };
  function intendedReceiver(ball) {
    var best = null, bestD = Infinity;
    list(ASSET_OFFENSE).forEach(function (o) {
      var r = Number(o && o.gmlposition);
      if (!o || o.gmldead || (r !== 2 && r !== 3 && r !== 4)) return;
      var d = Math.hypot(o.x - ball.x, o.y - ball.y);
      if (d < bestD) { bestD = d; best = o; }
    });
    return best ? {p: best, d: bestD} : null;
  }
  var collisionCheck = null;
  function creditBreakup(p, ball, cont) {
    if (!ball || ball.rbCareerBreakupSerial === defense.passSerial) return;
    ball.rbCareerBreakupSerial = defense.passSerial;
    RBC27.modifiers('catch.breakup').apply(false, {player:p, ball:ball, cont:cont});
  }
  // s_check_tipped: the native "did the receiver bobble it" check, then each
  // outside influence registered as a 'catch.tipped' modifier (Stadium
  // Pulse's crowd noise, weather's wet ball, in load order), then the ball
  // skills bookkeeping below. Nobody else wraps this script.
  RBC27.hook('s_check_tipped', OWNER, function (native) {
    return function (p, other) {
      var check=receiverCheck, b=check && check.ctx.ball;
      var canSave=check && check.player===p && check.canSave &&
        saveBobble.apply(false, check.ctx);
      var before=canSave && BOBBLE_FIELDS.map(function (key) { return b[key]; });
      var tipped = native.apply(this, arguments);
      if (tipped && before) {
        BOBBLE_FIELDS.forEach(function (key,i) { b[key]=before[i]; });
        tipped=false; check.saved=true;
      }
      tipped = tippedModifiers.apply(tipped, {inst: p, other: other});
      if (collisionCheck && collisionCheck.p === p && !tipped) collisionCheck.reachedRoll = true;
      return tipped;
    };
  });
  // ---- Contested catches. The CPU's target receiver catches anything that
  // comes down within 28 px of him (a catch assist in obj_player's step),
  // while your defender has to be within about 17 px, even level with him or
  // jumping. So in a straight race to the ball the receiver always got there
  // first, and the window above almost never came into play. Now, on the
  // frame the receiver is about to catch, your defender gets a contest if he
  // is in position: no farther from the ball than the receiver plus the
  // window (wider while a jump is in the air). The contest is one roll per
  // pass: pick, break-up, or the receiver holds on. A timed jump has the
  // better odds; trailing by more than the window gets no contest at all.
  var CONTEST = {
    //            Easy  Med   Hard  Heis
    pick:     [0, 0.20, 0.15, 0.12, 0.10],
    pickJump: [0, 0.35, 0.30, 0.25, 0.20],
    breakup:  [0, 0.45, 0.42, 0.40, 0.38]  // share of the rest, jump or not
  };
  root.RBC27Debug_contestTable = function () { return CONTEST; };  // debug panel
  var contestStats = {contests: 0, jumps: 0, picks: 0, breakups: 0, caught: 0};
  root.RBC27Debug_contestStats = function () { return contestStats; };
  function contestOdds(level, jumping) {
    var o = root.__rbOverrides, t = o && o.contest || CONTEST;
    // The pick slider scales picks around its shipped 60%.
    var pick = (jumping ? t.pickJump : t.pick)[level] * setting('pickChance') / 0.6;
    return {pick: Math.min(0.95, pick), breakup: t.breakup[level]};
  }
  function contestDefender(receiver, ball, cont) {
    var d = defense.selected;
    if (!d || d.gmldead || d.gmloffense || (d.gmltackling && d.gmltackling !== -4)) return null;
    var anim = Number(d.gmlanim);
    if (anim === 4 || anim === 5) return null; // down, or diving at someone
    var level = ballSkillLevel(cont), jumping = anim === 10;
    var mine = Math.hypot(d.x - ball.x, d.y - ball.y);
    var theirs = Math.hypot(receiver.x - ball.x, receiver.y - ball.y);
    if (mine > theirs + contestSlack(level, jumping)) return null;
    return {p: d, level: level, jumping: jumping};
  }
  function resolveContest(receiver, other, ball, cont, c) {
    var d = c.p, odds = contestOdds(c.level, c.jumping), roll = Math.random();
    contestStats.contests++; if (c.jumping) contestStats.jumps++;
    if (roll < odds.pick) {
      // Through the native catch code, so the pick, its message, stats and
      // touchback rules are the game's own. Count the pick as already won.
      var saved = Number(d.gmlballdist), type = defense.playType, released = defense.passReleased;
      d.rbHumanPickSerial = defense.passSerial; d.rbHumanPickSuccess = true;
      d.gmlballdist = 0;
      defense.playType = 'pass'; defense.passReleased = true;
      try { originalCollision.call(this, d, other); }
      catch (_) {}
      finally { d.gmlballdist = saved; defense.playType = type; defense.passReleased = released; }
      if (ball.gmlholder == d.id) { contestStats.picks++; stats.picks++; return true; }
      // The native code tipped it instead (a low ball): that is a break-up.
      if (Number(ball.gmlstate) !== 3 || ball.gmlholder) { contestStats.breakups++; stats.breakups++; creditBreakup(d, ball, cont); return true; }
    }
    if (roll < odds.pick + (1 - odds.pick) * odds.breakup) {
      try {
        if (typeof root.gml_Script_s_sound_bounce === 'function') root.gml_Script_s_sound_bounce(d, other);
        root.gml_Script_s_drop_ball(d, other, false);
        if (typeof root.gml_Script_s_fieldtxt === 'function') root.gml_Script_s_fieldtxt(d, other, 'BROKEN UP!');
      } catch (_) {}
      contestStats.breakups++; stats.breakups++;
      creditBreakup(d, ball, cont);
      return true;
    }
    contestStats.caught++;
    return false;
  }
  // s_check_ball_collision: the balance layer (reach factors, deflection
  // budget) wraps the native check; ball skills and contested catches wrap
  // that. Same order as before the move (balance inside, skills outside).
  var originalCollision = null;
  RBC27.hook('s_check_ball_collision', OWNER, function (native) {
    originalCollision = balancedCollision(native);
    return function (p, other) {
      var cont = list(ASSET_CONTROLLER)[0], ball = currentBall();
      // A short kick can touch the holder as it leaves his hands. The
      // field-goal step cannot advance a caught pass (ball state 5).
      // Leave field goals and PATs to the kick logic. Kickoffs can be caught.
      if (cont && (cont.gmlkicking === 1 || cont.gmlkicking === 2) && onlineMatch()) return false;
      // The receiver side: contest the catch before the native code makes it.
      if (p && p.gmloffense && !p.gmldead && defense &&
          ball && Number(ball.gmlstate) === 3 && !ball.gmlis_dead &&
          (!ball.gmlholder || ball.gmlholder === -4) && liveDefense(cont) &&
          scrimmageSnap(cont) &&
          Number(ball.gmlzvel) < 0 && Number(ball.gmlheight) <= 30 &&
          Number(p.gmlballdist) <= 25 && ball.rbContestSerial !== defense.passSerial) {
        var c = contestDefender(p, ball, cont);
        if (c) {
          ball.rbContestSerial = defense.passSerial;
          if (resolveContest.call(this, p, other, ball, cont, c)) return false;
        }
      }
      if (!p || p.gmloffense || !defense || p !== defense.selected ||
          !ball || Number(ball.gmlstate) !== 3 || ball.gmlis_dead || !liveDefense(cont) ||
          !scrimmageSnap(cont))
        return originalCollision.apply(this, arguments);
      var target = intendedReceiver(ball);
      var mine = Math.hypot(p.x - ball.x, p.y - ball.y);
      var level = ballSkillLevel(cont);
      var jumping = Number(p.gmlanim) === 10;
      var inPosition = !target || mine <= target.d + contestSlack(level, jumping);
      var factor = inPosition ? (jumping ? 1 : 1 / 0.85) : HUMAN_DEF_FACTOR;
      var original = Number(p.gmlballdist), result;
      // Roll the pick for this pass with the slider value at the first
      // in-position contact (the native code keeps one roll per defender per
      // pass and will use this one). Out of position, the native 60% roll
      // happens as before. Native ignores the ball beyond 20px of reach.
      if (inPosition && p.rbHumanPickSerial !== defense.passSerial &&
          Number.isFinite(original) && original * factor <= 20) {
        p.rbHumanPickSerial = defense.passSerial;
        p.rbHumanPickSuccess = Math.random() < setting('pickChance') * BALL_SKILL_SCALE.pick[level];
      }
      if (Number.isFinite(original)) p.gmlballdist = original * factor / HUMAN_DEF_FACTOR;
      collisionCheck = {p: p, reachedRoll: false};
      var check = collisionCheck;
      // The native pick roll only runs when playType is 'pass', so throws
      // after a rollout or scramble skip it and every contact is a pick.
      // Present this airborne throw as a pass for this one defender's
      // check, so the roll (and the knockdown below) apply to every throw.
      var savedType = defense.playType, savedReleased = defense.passReleased;
      defense.playType = 'pass'; defense.passReleased = true;
      try { result = originalCollision.apply(this, arguments); }
      finally {
        defense.playType = savedType; defense.passReleased = savedReleased;
        collisionCheck = null;
        if (Number.isFinite(original)) p.gmlballdist = original;
      }
      if (Number(ball.gmlstate) === 9 && ball.gmlholder == p.id && p.rbDebugPickSerial !== defense.passSerial) {
        p.rbDebugPickSerial = defense.passSerial; stats.picks++;
      } else if (check.reachedRoll && inPosition && Number(ball.gmlstate) === 3 &&
          !p.rbHumanPickSuccess && p.rbDebugDeflectSerial !== defense.passSerial) {
        p.rbDebugDeflectSerial = defense.passSerial;
        // One knockdown roll per pass; a miss leaves the ball live for the
        // receiver's native catch check.
        if (Math.random() < BALL_SKILL_SCALE.breakup[level]) try {
          if (typeof root.gml_Script_s_sound_bounce === 'function') root.gml_Script_s_sound_bounce(p, other);
          root.gml_Script_s_drop_ball(p, other, false);
          stats.breakups++;
          creditBreakup(p, ball, cont);
        } catch (_) {}
      }
      return result;
    };
  });


  root.RBC27Catching = {
    owner: OWNER,
    stats: function () { return stats; },
    contestStats: function () { return contestStats; },
    skillLevel: ballSkillLevel
  };
})(typeof window !== 'undefined' ? window : this);
