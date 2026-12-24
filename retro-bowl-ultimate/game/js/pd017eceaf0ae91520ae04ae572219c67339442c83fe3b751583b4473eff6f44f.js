/* Accelerate CPU passing against live user defense without changing ball physics or reads. */
(function (root) {
  'use strict';
  var ai = root && root.RBDefense;
  if (!ai || typeof ai.speedForDistance !== 'function' ||
      typeof ai.cpuArcClear !== 'function' || typeof ai.flight !== 'function') return;

  // CPU reads and release share the native human QB's standard 0.35 launch.
  // Keep the stock receiver selection, leading, accuracy, and throwaway logic.
  ai.throwAway = function(qb,ball,cont) {
    if (this.passReleased || !qb || !ball) return;
    var dir = Number(cont.gmldrivedir) === -1 ? -1 : 1;
    var tx = qb.x + dir * 75;
    var defenders = GetWithArray(YYASSET_REF(0x0000006d));
    var options = qb.y < 300 ? [102,498] : [498,102];
    var ty = options[0], safeArc = null;
    for(var a=0;a<options.length;a++) {
      var candidate={x:tx,y:options[a]};
      var arc=this.cpuSafePassArc(qb,candidate,defenders,0.35);
      if(arc!==null){ty=options[a];safeArc=arc;break;}
    }
    if(safeArc===null){
      // A sideline throw is not safe with a rusher standing in its path.
      // Do not manufacture an interception on an intended throwaway.
      this.scrambleQB(qb,ball,cont,'both throwaway lanes obstructed');
      return;
    }
    var flightDist = Math.hypot(tx-qb.x,ty-qb.y);
    var speed = this.speedForDistance(flightDist,safeArc);
    ball.gmldirec = Math.atan2(ty-qb.y,tx-qb.x)*180/Math.PI;
    ball.gmlvelocity = speed;
    ball.gmlzvel = speed*safeArc;
    ball.gmlheight = 1;
    ball.gmlbouncecount = 0;
    ball.gmlroll = 0;
    ball.gmlrotation = 0;
    ball.gmlbullet_throw = false;
    ball.gmldragdist = Math.min(100,flightDist/5);
    this.passSerial++;
    this.passReleased = true;
    this.qbRollout=null;
    this.passAccurate = false;
    this.passTarget = null;
    this.onPassSnap = false;
    cont.gmlrunning_play = false;
    cont.gmlkicking=0;
    gml_Script_s_throw_ball(ball,cont);
    if(!qb.gmldead)gml_Script_s_set_anim(qb,cont,12);
    this.debug('CPU THROWAWAY: no viable lane after extended reads');
  };
  ai.receiverLeadAim = function(qb,receiver,cont,arcRatio,defenders) {
    var dir=this.attackDirection(cont,qb);
    var vx=Number(receiver.hspeed)||0,vy=Number(receiver.vspeed)||0;
    var cap=Number(receiver.rbOffenseSpeedCap);
    if(!Number.isFinite(cap)||cap<0.2)cap=2.3;
    cap=Math.max(0.5,Math.min(3.5,cap));
    // If a newly released receiver is still accelerating into a route, the
    // instantaneous hspeed is lower than its speed during most of the pass.
    // Account for the native jdir steering without overwriting a real cut.
    var force=Number(receiver.gmljforce)||0;
    var angle=Number(receiver.gmljdir);
    if(Math.hypot(vx,vy)<0.65 && force>0.35 && Number.isFinite(angle)) {
      var rad=angle*Math.PI/180;
      var headingX=Math.cos(rad),headingY=-Math.sin(rad);
      if(headingX*dir>0.55) {
        vx=vx*0.65+headingX*cap*0.35;
        vy=vy*0.65+headingY*cap*0.35;
      }
    }
    var speed=Math.hypot(vx,vy);
    if(speed>cap){vx*=cap/speed;vy*=cap/speed;}
    var forward=vx*dir;
    var runway=forward>0.35;
    if(runway && defenders) {
      for(var i=0;i<defenders.length;i++) {
        var d=defenders[i];if(!d||d.gmldead)continue;
        var ahead=(Number(d.x)-receiver.x)*dir;
        if(ahead>0 && ahead<95 && Math.abs(Number(d.y)-receiver.y)<30){
          runway=false;break;
        }
      }
    }
    var factor=forward>0.35?(runway?1.0:0.88):0.86;
    var tx=receiver.x,ty=receiver.y,frames=1;
    // Fixed-point ballistics: predict travel time to the future catch point,
    // then update that point. Prevent the old systematic short-lead error.
    for(var iter=0;iter<4;iter++) {
      var dist=Math.hypot(tx-qb.x,ty-qb.y);
      var v=this.speedForDistance(dist,arcRatio);
      frames=this.flight(v,v*arcRatio,1,18).frames;
      frames=Math.max(1,Math.min(85,frames));
      tx=receiver.x+vx*frames*factor;
      ty=receiver.y+vy*frames*Math.min(factor,0.91);
      if(runway)tx+=dir*Math.min(10,Math.max(2,forward*frames*0.09));
      tx=Math.max(165,Math.min(2435,tx));
      ty=Math.max(155,Math.min(445,ty));
    }
    return {x:tx,y:ty,frames:frames,vx:vx,vy:vy,
      forward:forward,runway:runway};
  };
  ai.updatePassAI = function (ball, cont, now) {
    if (this.playType !== 'pass' || this.passReleased || !ball) return;
    // A sack or turnover while dropping back must not trigger a later throw.
    if (Number(ball.gmlstate) !== 2) {
      this.passReleased = true;
      return;
    }
    var holders = GetWithArray(ball.gmlholder);
    var qb = holders.length ? holders[0] : null;
    if (!qb || qb.gmldead || !qb.gmloffense || Number(qb.gmlposition) !== 1) {
      this.passReleased = true;
      return;
    }
    var elapsed = now - this.passStart;
    var pocket=this.qbPocketThreat(qb);
    // Project the rush only for release urgency; don't pretend a defender
    // is already touching the QB because of an optimistic velocity forecast.
    var pressure=pocket.distance;
    if(pocket.arrivalFrames<9)pressure=Math.min(pressure,17);
    else if(pocket.arrivalFrames<18)pressure=Math.min(pressure,44);
    // A rare moving pocket is a PASS play, not a converted scramble. The
    // QB may still throw at any moment during his lateral movement.
    this.maybeStartRollout(qb,cont,elapsed,pressure,now);
    var plan=this.qbDecisionMatrix(qb,cont,elapsed,pressure);
    // Give a moving passer time for a second read instead of converting a
    // perfectly viable escape into an immediate ball-carrier scramble.
    if(this.qbRollout)plan.deadline+=650;
    var extreme=this.difficultyLevel(cont)===4;
    var target=plan.target;
    var forcedWindow=plan.forced;
    if(!target) {
      // Never stand idle indefinitely: keep a final deep option on Extreme
      // but retain occasional throwaways and real QB scrambles.
      if(elapsed>=plan.deadline && !plan.hasCandidate){
        if(this.qbRollout)return; // keep scanning until the move finishes
        if(this.difficultyLevel(cont)===4)
          target=this.extremeDownfieldReceiver(qb,cont);
        if(!target){
          if(pressure<20 && Math.random()<0.20)
            this.scrambleQB(qb,ball,cont,'rush closed before a viable read');
          else if(pressure>=20 && elapsed>=1900 && Math.random()<0.10)
            this.throwAway(qb,ball,cont);
          else this.scrambleQB(qb,ball,cont,'no catchable passing route');
          this.qbRollout=null;
          return;
        }
        forcedWindow=true;
      } else if(elapsed>=plan.deadline && plan.hasCandidate){
        if(this.qbRollout)return; // give the shifted pocket a new look
        // Last fallback is the best currently catchable route, not waiting
        // for a future defender to drift clear.
        target=this.chooseReceiver(qb,cont,elapsed,pressure) ||
          this.chooseContestedReceiver(qb,cont,true,true,0) ||
          (this.difficultyLevel(cont)===4?this.extremeDownfieldReceiver(qb,cont):null);
        forcedWindow=!!target;
        if(!target){
          // Every named receiver was fully smothered or the throw lane was
          // blocked. Choose a real exit, not an endless pocket freeze.
          if(pressure<20 || Math.random()<0.90)
            this.scrambleQB(qb,ball,cont,'all passing lanes closed');
          else this.throwAway(qb,ball,cont);
          this.qbRollout=null;
          return;
        }
      }
      if(!target)return;
    }
    var throwingOnMove=!!this.qbRollout||now<this.qbMovingUntil;
    // Ball physics loses 1.4% of horizontal speed and 0.08 vertical speed
    // per frame. v0.4's sqrt(dist/8.3) ignored air resistance, meaning many
    // passes fell well short before the receiver could get to them.
    var direct = Math.hypot(target.x - qb.x, target.y - qb.y);
    var defendersForArc=GetWithArray(YYASSET_REF(0x0000006d));
    var throwRead=this.receiverRead(target,defendersForArc,qb,cont);
    var arcRatio=this.passArcRatio(qb,cont,direct,throwRead);
    // Lead to the FUTURE catch point using the same projectile physics as
    // the actual ball. Applies on every difficulty, including open streaks.
    var lead=this.receiverLeadAim(qb,target,cont,arcRatio,defendersForArc);
    var vx=lead.vx,vy=lead.vy,leadFrames=lead.frames;
    var tx=lead.x,ty=lead.y;
    var catchWindow=this.finalPassSafety(qb,target,cont,defendersForArc,
      tx,ty,leadFrames);
    if(!catchWindow.safe){
      // Do not gamble at a defender just because a deadline has elapsed.
      // After a brief additional read, abandon the unsafe route normally.
      if(elapsed>plan.deadline+620){
        if(pressure<22)this.scrambleQB(qb,ball,cont,'covered landing under rush');
        else this.throwAway(qb,ball,cont);
      }
      return;
    }
    var offenseRating = this.offenseRating(cont);
    var difficulty = this.difficultyFactors(cont);
    var qbAccuracy=offenseRating;
    if(qb.gmlpmap && qb.gmlpmap!==-4) {
      var rbSkill=Number(gml_Script_s_get_attribute(qb,cont,qb.gmlpmap,'skill'));
      if(Number.isFinite(rbSkill))qbAccuracy=this.scaledCpuSkill(rbSkill,cont);
    }
    // Faster DBs must not turn ordinary, correctly read passes into
    // arbitrary interceptions. Throw placement still depends on QB skill.
    var aimChance = Math.max(0.65, Math.min(0.97,
      this.passAccuracyTarget(qbAccuracy) + (difficulty.level>=3?0.09:0)));
    // A risky window should be harder to hit than a clean read.
    if (forcedWindow) aimChance *= difficulty.level>=3?0.98:0.92;
    if (throwingOnMove) aimChance *= 0.90; // 10% relative accuracy penalty
    this.passAccurate = Math.random() < aimChance;
    if (!this.passAccurate) {
      var errant = this.inaccurateAim(qb, target, tx, ty, offenseRating);
      tx = errant.x;
      ty = errant.y;
    }
    // A receiver's lead or an inaccurate throw must NEVER end up behind
    // the QB. Keep the released ball forward even on a badly missed pass.
    var throwDir = this.attackDirection(cont, qb);
    if ((tx - qb.x) * throwDir < 22) tx = qb.x + throwDir * 22;
    tx = Math.max(115, Math.min(2485, tx));
    if ((tx - qb.x) * throwDir <= 2) {
      this.throwAway(qb, ball, cont);
      return;
    }
    // Check the FINAL trajectory too; leading a receiver or simulating a
    // miss can accidentally steer an otherwise safe pass into a lineman.
    // Treat it as a blocked throw, not an interception handed to the defense.
    var clearArc=this.cpuSafePassArc(qb,{x:tx,y:ty},defendersForArc,arcRatio);
    if(clearArc===null) {
      // A lead adjustment can move the final aim behind a rusher even when
      // the receiver was selectable. Retry a shorter lead before abandoning
      // the play; NEVER turn this ordinary aim adjustment into a throwaway.
      // Do not aim back at the current position of a WR sprinting into open
      // space. If a led route is blocked, test slightly shorter safe leads;
      // otherwise hold for the next read instead of throwing behind him.
      var factors=lead.runway?[0.94,0.84,0.76]:[0.80,0.65,0.50];
      for(var retry=0;retry<factors.length && clearArc===null;retry++){
        var altX=target.x+(lead.x-target.x)*factors[retry];
        var altY=target.y+(lead.y-target.y)*factors[retry];
        altX=Math.max(165,Math.min(2435,altX));
        altY=Math.max(155,Math.min(445,altY));
        if((altX-qb.x)*throwDir<22)continue;
        var altArc=this.cpuSafePassArc(qb,{x:altX,y:altY},defendersForArc,arcRatio);
        if(altArc!==null){tx=altX;ty=altY;clearArc=altArc;}
      }
    }
    if(clearArc===null) {
      // Wait for a new read or a genuine pressure escape. A geometric
      // rejection must not generate an instant sideline incompletion.
      this.rbLastLaneReject=now;
      this.debug('CPU read held: no safe projectile over near-line defender');
      return;
    }
    arcRatio=clearArc;
    // A shorter lead/re-aim must not convert a safe first read into a pick.
    if(this.passAccurate && !this.finalPassSafety(qb,target,cont,
       defendersForArc,tx,ty,leadFrames).safe){
      if(elapsed>plan.deadline+620)this.throwAway(qb,ball,cont);
      return;
    }
    var flightDist = Math.hypot(tx - qb.x, ty - qb.y);
    // A deep ball must be physically possible for this passer.
    if(flightDist>this.qbMaxPassPixels(qb,cont)) {
      // The receiver was within arm range when the read was made, but the
      // lead moved the aim point too far. Shorten the lead; do not scramble.
      var limit=this.qbMaxPassPixels(qb,cont)*0.97;
      var aimScale=limit/flightDist;
      tx=qb.x+(tx-qb.x)*aimScale;
      ty=qb.y+(ty-qb.y)*aimScale;
      flightDist=Math.hypot(tx-qb.x,ty-qb.y);
      // Shortening an out-of-range pass moves its landing point; never
      // launch the adjusted ball toward a defender without checking again.
      if(!this.finalPassSafety(qb,target,cont,defendersForArc,
         tx,ty,leadFrames).safe){
        if(elapsed>plan.deadline+620)this.throwAway(qb,ball,cont);
        return;
      }
    }
    // Re-solve velocity AFTER leading the receiver and limiting arm range.
    // The selected launch arc is preserved for the actual projectile.
    var speed = this.speedForDistance(flightDist,arcRatio);
    if (!Number.isFinite(speed) || speed < 1.05) {
      this.debug('PASS cancelled: no valid throw solution');
      this.passReleased = true;
      this.playType = 'scramble';
      cont.gmlrunning_play = true;
      gml_Script_s_receive_ball(qb, cont);
      return;
    }
    // GameMaker ball displacement uses +sin for screen coordinates, unlike
    // player jdir, which is measured anticlockwise from screen-right.
    // CPU passing never intentionally uses laterals. Keep native handling
    // for future user or custom lateral mechanics, but not CPU QB throws.
    ball.rbBackwardLateral = false;
    ball.gmldirec = Math.atan2(ty - qb.y, tx - qb.x) * 180 / Math.PI;
    ball.gmlvelocity = speed;
    ball.gmlzvel = speed * arcRatio;
    ball.gmlheight = 1;
    ball.gmlbouncecount = 0;
    ball.gmlroll = 0;
    ball.gmlrotation = 0;
    ball.gmlbullet_throw = false;
    ball.gmldragdist = Math.min(100, flightDist / 5);
    this.passSerial++;
    this.passTarget = target;
    this.severePressureTarget = null;
    this.passLanding = {x: tx, y: ty};
    this.passReleased = true;
    this.qbRollout=null;
    this.onPassSnap = false;
    cont.gmlrunning_play = false;
    // Native throw sets the ball at the QB and lets each Step render real
    // projectile flight. No receiver position or ball location is jumped.
    // Preserve the correct native passing animation. A stale kick decision
    // could otherwise switch the QB to a kicker pose at the release frame.
    cont.gmlkicking=0;
    gml_Script_s_throw_ball(ball, cont);
    if(qb && !qb.gmldead)gml_Script_s_set_anim(qb,cont,12);
    var airtime = this.flight(speed, speed * arcRatio, 1, 18).frames;
    this.debug('CPU PASS to #' + target.gmlinum + ' (offense=' +
      (offenseRating / 2).toFixed(1) + ' stars, nominal accuracy=' +
      (aimChance * 100).toFixed(1) + '%, ' +
      (this.passAccurate ? 'ON TARGET' : 'OFF TARGET') +
      (throwingOnMove ? ', MOVING -10% ACC' : '') +
      (forcedWindow ? ', CONTESTED' : ', OPEN') +
      ', air=' + Math.round(flightDist / 20) + 'yd, velocity=' +
      speed.toFixed(2) + ', flight=' + airtime + ' frames)');
  };
  ai.cpuArcClear = function(qb,receiver,defenders,arc) {
    if(!qb||!receiver)return false;
    var dx=Number(receiver.x)-Number(qb.x),dy=Number(receiver.y)-Number(qb.y);
    var dist=Math.hypot(dx,dy);
    if(!Number.isFinite(dist)||dist<24)return false;
    var speed=this.speedForDistance(dist,arc);
    var z0=speed*arc;
    if(!Number.isFinite(speed)||speed<1.05)return false;
    var limit=Math.min(160,dist*0.65);
    for(var i=0;i<defenders.length;i++) {
      var d=defenders[i];if(!d||d.gmldead)continue;
      var ox=Number(d.x)-Number(qb.x),oy=Number(d.y)-Number(qb.y);
      if(!Number.isFinite(ox)||!Number.isFinite(oy))continue;
      var along=(ox*dx+oy*dy)/dist;
      if(along<8||along>limit)continue;
      var cross=Math.abs(ox*dy-oy*dx)/dist;
      if(cross>25)continue;
      // Actual GameMaker step: velocity *= .986; zvel -= .08; height += zvel.
      // Fractional frame at which the football crosses this defender's lane.
      var remaining=1-along*0.014/(speed*0.986);
      if(remaining<=0)continue;
      var frames=Math.max(0,Math.log(remaining)/Math.log(0.986));
      var height=1+frames*z0-0.04*frames*(frames+1);
      // A defender near this flight path might take a step toward the pass.
      var closeCross=cross<18||cross<25 && along<48;
      if(closeCross && height<30)return false;
    }
    return true;
  };

  ai.passArcRatio = function () { return 0.35; };
  ai.cpuSafePassArc = function(qb,receiver,defenders) {
    if(!qb||!receiver)return null;
    var dist=Math.hypot(receiver.x-qb.x,receiver.y-qb.y);
    if(!Number.isFinite(dist)||dist<24)return null;
    return this.cpuArcClear(qb,receiver,defenders,0.35)?0.35:null;
  };
  var nativeFlight = ai.flight;
  var nativeArcClear = ai.cpuArcClear;
  var drag = 0.986;
  var gravity = 0.08;
  var maxFrames = 150;
  // Same per-step vertical integration as RBDefense.flight: z -= .08; h += z.
  // Solve the descending crossing analytically instead of simulating up to
  // 150 steps inside EACH of the 24 pass-speed binary-search iterations.
  function fastFlightDistance(velocity, z0) {
    var a = z0 - gravity / 2;
    var discriminant = a * a - 4 * (gravity / 2) * (18 - 1);
    if (discriminant < 0 || !Number.isFinite(discriminant))
      return nativeFlight.call(ai, velocity, z0, 1, 18).distance;
    var frames = Math.min(maxFrames, Math.max(1,
      Math.ceil((a + Math.sqrt(discriminant)) / gravity)));
    function landed(n) {
      return n >= 1 && z0 - gravity * n < 0 &&
        1 + n * (z0 - gravity / 2) - gravity / 2 * n * n <= 18;
    }
    // Correct round-off at the discrete crossing; preserve native frame counts.
    while (frames > 1 && landed(frames - 1)) frames--;
    while (frames < maxFrames && !landed(frames)) frames++;
    return velocity * drag * (1 - Math.pow(drag, frames)) / (1 - drag);
  }

  ai.speedForDistance = function (distance, arcRatio) {
    var arc = Number.isFinite(arcRatio) ? arcRatio : 0.35;
    var lo = 1.05, hi = 18.5;
    for (var i = 0; i < 24; i++) {
      var mid = (lo + hi) / 2;
      var travel = fastFlightDistance(mid, mid * arc);
      if (travel < distance) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };

  // Most routes have no defender close enough to obstruct the *near-QB*
  // ball flight. If no one occupies the original test's precise corridor,
  // all arcs are clear and we can skip the trajectory solver entirely.
  // Congested lanes still use the unchanged original geometry and thresholds.
  ai.cpuArcClear = function (qb, receiver, defenders, arc) {
    if (!qb || !receiver || !defenders || typeof defenders.length !== 'number')
      return nativeArcClear.apply(this, arguments);
    var dx = Number(receiver.x) - Number(qb.x);
    var dy = Number(receiver.y) - Number(qb.y);
    var distance = Math.hypot(dx, dy);
    if (!Number.isFinite(distance) || distance < 24)
      return nativeArcClear.apply(this, arguments);
    var limit = Math.min(160, distance * 0.65);
    for (var i = 0; i < defenders.length; i++) {
      var d = defenders[i];
      if (!d || d.gmldead) continue;
      var ox = Number(d.x) - Number(qb.x);
      var oy = Number(d.y) - Number(qb.y);
      if (!Number.isFinite(ox) || !Number.isFinite(oy)) continue;
      var along = (ox * dx + oy * dy) / distance;
      if (along < 8 || along > limit) continue;
      var cross = Math.abs(ox * dy - oy * dx) / distance;
      if (cross < 18 || (cross < 25 && along < 48))
        return nativeArcClear.apply(this, arguments);
    }
    return true;
  };
  root.RBC27DefensePerformance = { version: 2, fastFlightDistance: fastFlightDistance };
})(typeof window !== 'undefined' ? window : null);
