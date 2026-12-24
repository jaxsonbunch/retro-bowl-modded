/* Use the actual on-field player's attributes for both teams. */
(function (root) {
  'use strict';
  if (!root || !root.RBDefense) return;
  var defense = root.RBDefense;
  var attributeCaps = root.RBC27 && root.RBC27.modifiers('ratings.attributeCap');
  var releaseBurst = root.RBC27 && root.RBC27.modifiers('ratings.releaseBurst');
  // The blocker contact cut moved to html5game/mod/gameplay/tackling.js,
  // the one owner of RBDefense.tackleStrengthBonus.
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function controller() {
    var all = root.GetWithArray(root.YYASSET_REF(0x69));
    return all && all[0];
  }
  function rosterContains(list, map) {
    if (!list || list === -4 || map == null || map === -4 ||
        typeof root.ds_list_size !== 'function' ||
        typeof root.ds_list_find_value !== 'function') return false;
    try {
      var length=root.ds_list_size(list);
      for(var i=0;i<length;i++)
        if(root.ds_list_find_value(list,i)===map)return true;
    }catch(e){}
    return false;
  }
  // Offline dynasty receiver-name Easter egg. Keep the permanent flag on
  // the native saved player map; merely naming someone James Stegall is
  // not sufficient to grant the special movement multiplier.
  function secretMaster(inst,other) {
    if(root.global&&(root.global.gmlexhibition||root.global.rbCollegeExhibition))return null;
    var m=inst&&inst.gmlco_mode&&inst.gmlroster?inst:null;
    if(!m)try{m=root.yyInst(inst,other,root.YYASSET_REF(0x00000062));}catch(_){}
    if(!m)try{m=root.GetWithArray(root.YYASSET_REF(0x00000062))[0];}catch(_){}
    return m&&m.gmlco_mode&&m.gmlroster?m:null;
  }
  function secretReceiver(map) {
    return map!=null&&map!==-4&&root.ds_exists(map,1)&&
      Number(root.ds_map_find_value(map,'position'))===4;
  }
  function secretCode(map) {
    return secretReceiver(map)&&
      String(root.ds_map_find_value(map,'fname')||'').trim().toLowerCase()==='layoshi'&&
      String(root.ds_map_find_value(map,'lname')||'').trim().toLowerCase()==='lover67';
  }
  function secretMarked(map) {
    return secretReceiver(map)&&
      Number(root.ds_map_find_value(map,'rb_stegall_easter_egg'))===1;
  }
  function unlockSecretReceiver(map,master) {
    if(!master||(!secretCode(map)&&!secretMarked(map))||
       !rosterContains(master.gmlroster,map))return false;
    root.ds_map_set(map,'fname','James');
    root.ds_map_set(map,'lname','Stegall');
    ['speed','strength','skill','stamina'].forEach(function(k){
      root.ds_map_set(map,k,10);
      root.ds_map_set(map,'max_'+k,10);
    });
    // Page 4 / 8, first row / second column in the native face picker.
    // This exact face is encoded as skin 2, face_set 1, x 1, y 0.
    root.ds_map_set(map,'skin',2);
    root.ds_map_set(map,'face_x',1);
    root.ds_map_set(map,'face_y',0);
    root.ds_map_set(map,'face_set',1);
    root.ds_map_set(map,'rb_stegall_easter_egg',1);
    return true;
  }
  function secretSpeedMultiplier(p) {
    if(!p||!p.gmloffense||!secretReceiver(p.gmlpmap))return 1;
    var map=p.gmlpmap;
    if(!secretCode(map)&&Number(root.ds_map_find_value(map,'rb_stegall_easter_egg'))!==1)return 1;
    var master=secretMaster(p,p);
    if(!master||!rosterContains(master.gmlroster,map))return 1;
    unlockSecretReceiver(map,master);
    return Number(root.ds_map_find_value(map,'rb_stegall_easter_egg'))===1?10:1;
  }
  // Run before native serialization, regardless of keyboard implementation.
  var secretOriginalSave=root.gml_Script_s_savegame;
  if(typeof secretOriginalSave==='function'){
    root.gml_Script_s_savegame=function(inst,other){
      var m=secretMaster(inst,other);
      if(m&&root.ds_exists(m.gmlroster,2)){
        for(var i=0,n=root.ds_list_size(m.gmlroster);i<n;i++){
          var map=root.ds_list_find_value(m.gmlroster,i);
          if(secretCode(map)||secretMarked(map))unlockSecretReceiver(map,m);
        }
      }
      return secretOriginalSave.apply(this,arguments);
    };
    var secretScripts=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(secretScripts))for(var si=0;si<secretScripts.length;si++)
      if(secretScripts[si]===secretOriginalSave)secretScripts[si]=root.gml_Script_s_savegame;
  }
  // Also recognize a committed edit on returning to the profile, even if
  // the native editor delays its save. Never run this on an opponent card.
  var secretOriginalProfile=root.gml_Object_obj_player_profile_Draw_64;
  if(typeof secretOriginalProfile==='function'){
    root.gml_Object_obj_player_profile_Draw_64=function(inst,other){
      var map=inst&&inst.gmlpmap;
      if((secretCode(map)||secretMarked(map))&&
          unlockSecretReceiver(map,secretMaster(inst,other))&&
          typeof root.gml_Script_s_savegame==='function')
        root.gml_Script_s_savegame(inst,other);
      return secretOriginalProfile.apply(this,arguments);
    };
    var secretObjects=root.JSON_game&&root.JSON_game.GMObjects;
    if(Array.isArray(secretObjects)){
      var secretProfileObject=secretObjects.find(function(o){return o&&o.pName==='obj_player_profile';});
      if(secretProfileObject)secretProfileObject.DrawGUI=root.gml_Object_obj_player_profile_Draw_64;
    }
  }
  function playerIsCPU(p,cont) {
    if(!p||!cont)return false;
    var map=p.gmlpmap;
    // The controlled school is determined by roster ownership, never by
    // which player is selected. The game can call skill setup while the
    // possession/controller flags are not yet synchronized.
    if(map!=null&&map!==-4&&map!==0) {
      var master=null;
      try {master=root.yyInst(p,p,root.YYASSET_REF(0x00000062));}
      catch(e) {
        try {master=root.GetWithArray(root.YYASSET_REF(0x00000062))[0];}
        catch(_){}
      }
      if(master&&rosterContains(master.gmlroster,map))return false;
      if(rosterContains(cont.rbDynastyCpuList,map))return true;
    }
    var possession=Number(cont.gmlpossession), human=Number(cont.gmlhuman_team);
    if(!Number.isFinite(possession)||!Number.isFinite(human)||
       (possession!==0&&possession!==1)||(human!==0&&human!==1))
      return false; // Missing team metadata must never buff a user teammate.
    var side=p.gmloffense?possession:1-possession;
    return side!==human;
  }
  function cpuDifficulty(p, cont) {
    if (!playerIsCPU(p,cont)) return 0;
    return typeof defense.difficultyLevel === 'function' ?
      Number(defense.difficultyLevel(cont)) || 0 : 0;
  }
  // Realism (realism.js): the effective level for this snap, or null.
  function realismLevel(cont) {
    var r = root.RBC27Realism;
    return r && typeof r.level === 'function' ? r.level(cont || controller()) : null;
  }
  function attribute(p, key, fallback) {
    var cont = controller(), extreme = cpuDifficulty(p, cont) === 4;
    var realism = realismLevel(cont) !== null && playerIsCPU(p, cont);
    var heismanCurve = extreme && !realism ? root.RBC27HeismanRating : null;
    var rated = fallback, overCap = 0;
    if (p && p.gmlpmap != null && p.gmlpmap !== 0 && p.gmlpmap !== -4 &&
        (!extreme || realism || typeof heismanCurve === 'function' ||
          key === 'speed' && root.RBC27 && root.RBC27.on('recruitGems'))) {
      var raw = Number(root.gml_Script_s_get_attribute(p, p, p.gmlpmap, key));
      if (Number.isFinite(raw) && raw > 0) {
        rated = clamp(raw, 1, 10);
        if (raw > 10 && attributeCaps)
          overCap = clamp(raw, 1, attributeCaps.apply(10, {player:p, key:key, cont:cont}));
      }
    }
    // Only a permitted position-specific gem crosses ten. Ordinary CPU
    // difficulty ceilings still apply to the underlying attributes.
    if (overCap > 10) return overCap;
    if (realism) return clamp(rated + root.RBC27Realism.boost(), 1, 10);
    if (!extreme) return rated;
    var curved = typeof heismanCurve === 'function' ? Number(heismanCurve(p, key, rated)) : NaN;
    return Number.isFinite(curved) ? clamp(curved, 1, 10) : 10;
  }
  function division(team, cont) {
    if (!team || !cont || typeof root.gml_Script_s_get_subdivision !== 'function')
      return 0;
    try {
      var tier=Number(root.gml_Script_s_get_subdivision(cont,cont,team));
      return tier===1||tier===2||tier===3?tier:0;
    } catch (_) { return 0; }
  }
  function interdivisionMultiplier(p, cont) {
    if (!p || !cont || !Array.isArray(cont.gmlteam)) return 1;
    var possession=Number(cont.gmlpossession);
    if (possession!==0&&possession!==1) return 1;
    var side=p.gmloffense?possession:1-possession;
    var own=division(cont.gmlteam[side],cont), other=division(cont.gmlteam[1-side],cont);
    if (!own||!other||own===other) return 1;
    // Existing roster quality already reflects division. Keep a modest
    // additional disadvantage for the smaller program, rather than cutting
    // every live stat AND movement speed in half.
    if (own===2&&other===1 || own===3&&other===2) return 0.85;
    if (own===3&&other===1) return 0.70;
    return 1; // Higher divisions receive no extra cross-division boost.
  }
  function teamBuff(p, cont) {
    var level=cpuDifficulty(p,cont);
    var difficulty=level===1?0.75:level===3?1.25:level===4?1.28:1;
    // Realism: the same table, read smoothly at the matchup's level.
    var e=level?realismLevel(cont):null;
    if(e!==null)difficulty=root.RBC27Realism.lerp(root.RBC27Realism.buffTable(),e)+
      (typeof root.RBC27Realism.heavyweight==='function'?root.RBC27Realism.heavyweight(cont):0);
    // Applies to each on-field side, regardless of user/CPU ownership.
    return difficulty * interdivisionMultiplier(p,cont);
  }
  // CPU corners and safeties get an extra multiplier on top of teamBuff.
  // A WR and a DB share the same acceleration band, so with equal ratings a
  // CPU DB is (teamBuff x this) as quick as your receiver. The old flat x1.12
  // made that 0.84 / 1.12 / 1.40 / 1.43 on Easy / Medium / Hard / Heisman:
  // on Hard and up a DB out-accelerated your WR by 40%, so routes never got
  // open. The table below makes it 0.84 / 1.00 / 1.15 / 1.22, so the DB
  // still has the edge on the hard modes, just not a runaway one.
  var CPU_DB_FACTOR=[1.12,1.12,1.00,0.92,0.953]; // by difficulty 0-4
  function cpuDBFactor(cont) {
    var o=root.__rbOverrides; // headless measurement only
    var table=o&&Array.isArray(o.cpuDBFactor)?o.cpuDBFactor:CPU_DB_FACTOR;
    var level=0;
    try{level=Number(defense.difficultyLevel(cont))||0;}catch(_){}
    var e=level?realismLevel(cont):null;
    if(e!==null)return root.RBC27Realism.lerp(table.slice(1),e);
    return Number(table[level])||1.12;
  }
  // Exactly the same native acceleration/physics baseline on Medium.
  // Do not stack the old hidden +10% or Extreme -15% movement modifiers.
  function movementAdjustment(p, cont) { return 1; }
  function statBuff(p, cont) { return teamBuff(p, cont); }
  // Realism (knob realismFairLegs, on): the hidden CPU multiplier is about
  // pace and contact. It is not applied to kicking leg, kick aim or a QB's
  // throw range, so a CPU kicker or arm is exactly as good as its ratings
  // (plus the rating boost Realism gives a stronger CPU side). At x1.26 a
  // 6-rated CPU kicker carried ~115 yards to your 6-rated kicker's 73, and
  // any CPU QB rated about 5+ threw the 36-yard maximum. The division
  // multiplier still applies to both sides, as before.
  function legBuff(p, cont) {
    var k = root.RBC27Knobs;
    if (realismLevel(cont) !== null && k && k.knob('realismFairLegs'))
      return interdivisionMultiplier(p, cont);
    return statBuff(p, cont);
  }
  // Soft-cap only the on-field effects of ratings above 6. A 6 or below
  // remains byte-for-byte equivalent in every existing gameplay formula.
  // The curve is monotonic (7=6.81, 8=7.37, 9=7.78, 10=8.08);
  // saved attributes, stars, recruiting and displayed bars remain 1-10.
  function gameplayRating(raw) {
    return curvedRating(clamp(Number(raw)||1,1,10));
  }
  function curvedRating(rating) {
    if (rating<=6) return rating;
    var excess=rating-6;
    // Realism loosens the cap so a 9 really separates from a 7 (10 = 8.7
    // at the shipped 0.12; knob realismSoftCap in realism.js).
    var k=realismLevel()!==null?root.RBC27Realism.softCap():0.23;
    return 6 + excess/(1+k*excess);
  }
  // Speed-only floor: lift slower players without changing elite movement,
  // the existing upper soft cap, or any other saved/visible attribute.
  // Shipped for offline play; keep Head to Head physics unchanged.
  if (root.RBC27) {
    root.RBC27.knobs('Your offense', [
      {key: 'speedFloorLift', label: 'Speed curve: lowest rating lift', min: 0, max: 3.5, step: 0.25, base: 3, plain: true, fixed: true}
    ]);
    root.RBC27.feature({id: 'speedFloorCurve', area: 'gameplay', name: 'Player speed curve',
      default: true, online: 'off', tuning: {speedFloorLift: 3}});
  }
  function speedRating(raw) {
    var rating = raw > 10 ? curvedRating(raw) : gameplayRating(raw);
    if (!root.RBC27 || !root.RBC27.on('speedFloorCurve')) return rating;
    var top = gameplayRating(10);
    var lift = clamp(Number(root.RBC27.value('speedFloorCurve', 'speedFloorLift')) || 0, 0, 3.5);
    var remaining = clamp((top - rating) / (top - 1), 0, 1);
    return rating + lift * remaining * remaining;
  }
  // Throw power has a stronger high-end taper than speed/contact ratings.
  // Preserve lower ratings; sharply reduce the marginal benefit from 7-10.
  // This affects ONLY quarterback throw velocity, not other strength uses.
  function throwStrengthRating(raw) {
    var rating=clamp(Number(raw)||1,1,10);
    if(rating<=6) return rating;
    var excess=rating-6;
    return 6+excess/(1+0.75*excess);
  }
  var MIN_PASS_PIXELS=360; // 18 yards at 20 pixels per yard.
  var MAX_PASS_PIXELS=720; // 36 yards: hard ceiling for every QB and difficulty.
  function capThrowVelocity(speed) {
    if(flightDistance(speed,speed*0.35,1)<=MAX_PASS_PIXELS)
      return speed;
    var low=0,high=speed;
    for(var i=0;i<24;i++){
      var mid=(low+high)/2;
      if(flightDistance(mid,mid*0.35,1)>MAX_PASS_PIXELS)
        high=mid;
      else low=mid;
    }
    return low;
  }
  function fallbackRating(p) {
    var cont = controller();
    if (!cont) return 1;
    var team = p.gmloffense ? Number(cont.gmlpossession) : 1-Number(cont.gmlpossession);
    var ratings = p.gmloffense ? cont.gmlteam_offense : cont.gmlteam_defense;
    return clamp(Number(ratings && ratings[team]) || 1, 1, 10);
  }
  function maxPassPixels(qb) {
    // An already-created quarterback may carry a stale range from an earlier
    // play/build; the universal ceiling must still apply to launch limiting.
    if (qb && Number.isFinite(qb.rbThrowMaxPixels))
      return Math.min(MAX_PASS_PIXELS, qb.rbThrowMaxPixels);
    var speed = throwPower(qb) * 100;
    return Math.min(MAX_PASS_PIXELS, flightDistance(speed, speed * 0.35, 1));
  }
  function flightDistance(speed, z, height) {
    var distance = 0;
    for (var i = 0; i < 300 && height > 0; i++) {
      speed *= 0.986; z -= 0.08; height += z; distance += speed;
    }
    return distance;
  }
  // Find a launch speed whose full-power flight reaches the desired yardage.
  // Keeping this in distance space avoids velocity multipliers exceeding 36yd.
  function speedForPassPixels(pixels) {
    var low=0, high=30;
    for(var i=0;i<30;i++) {
      var mid=(low+high)/2;
      if(flightDistance(mid,mid*0.35,1)>pixels) high=mid;
      else low=mid;
    }
    return low;
  }
  function throwPower(qb) {
    var rating=throwStrengthRating(attribute(qb,'strength',fallbackRating(qb)));
    var fullRating=throwStrengthRating(10);
    // 1 strength = 18yd; 10 strength = 36yd. Ratings 7-10
    // still have the stronger upper-end diminishing returns.
    var progress=clamp((rating-1)/(fullRating-1),0,1);
    var range=MIN_PASS_PIXELS+(MAX_PASS_PIXELS-MIN_PASS_PIXELS)*
      clamp(progress*legBuff(qb,controller()),0,1);
    return capThrowVelocity(speedForPassPixels(range))/100;
  }
  function apply(p) {
    if (!p) return;
    var pos = Number(p.gmlposition);
    if (pos < 1 || pos > 10) return;
    var secretMultiplier = secretSpeedMultiplier(p);
    var fallback = fallbackRating(p);
    var speed = attribute(p, 'speed', fallback), strength = attribute(p, 'strength', fallback);
    var skill = attribute(p, 'skill', fallback), stamina = attribute(p, 'stamina', fallback);
    // Retain the raw 1-10 values for visible team stars, native fatigue,
    // and roster integrity. Only physical gameplay outputs use the curve.
    var runSpeed=speedRating(speed), power=gameplayRating(strength);
    var handling=gameplayRating(skill), endurance=gameplayRating(stamina);
    var cont = controller();
    var buff = statBuff(p, cont);
    var pace = movementAdjustment(p, cont);
    var speedBuff = teamBuff(p, cont) * pace *
      (!p.gmloffense && (pos===8 || pos===9) && playerIsCPU(p,cont) ? cpuDBFactor(cont) : 1);
    // DL are 20% faster than the previous 50%-speed tune while remaining
    // 40% slower than their original baseline. Never modify saved ratings.
    if (!p.gmloffense && pos === 6) speedBuff *= 0.60;
    // CPU pass catchers (WR and TE) run 10% slower, including their live
    // velocity cap; the user's receiving corps and roster stats are untouched.
    if (p.gmloffense && (pos === 3 || pos === 4) && playerIsCPU(p,cont))
      speedBuff *= 0.90;
    speedBuff *= secretMultiplier;
    p.rbGameplayTeamBuff = buff;
    p.rbGameplaySpeedBuff = speedBuff;
    p.rbGameplayPursuitScale = pace;
    p.rbGameplayEffectiveStars = cpuDifficulty(p,controller())===4 ? 5 :
      (Math.min(speed, 10) + strength + skill + stamina) / 8;
    var bands = {1:[0.055,0.006],2:[0.072,0.009],3:[0.065,0.008],
      4:[0.075,0.009],5:[0.035,0.0038],6:[0.045,0.006],
      7:[0.060,0.009],8:[0.075,0.009],9:[0.075,0.009],10:[0.055,0.006]};
    var band = bands[pos];
    p.rbGameplaySpeed = runSpeed;
    p.rbQbRunRated = false;
    p.rbScrambleBurst = null;
    p.rbScrambleStarted = false;
    p.gmlmy_accel = (band[0] + band[1] * runSpeed) * speedBuff;
    // Runtime bonuses may exceed ten; the stored roster ratings never change.
    p.gmlskill = handling * buff;
    p.gmlstamina = endurance * buff;
    p.gmlstrength = (pos === 5 ? 3 + 0.4 * power : pos === 6 ? 0.9 + 0.32 * power :
      0.7 + 0.2 * power) * (0.8 + 0.04 * handling) * buff;
    // The stock OL/TE formulas include controller difficulty even on the
    // user's team. Build contact resistance from the same player attributes.
    p.gmlmy_tackle_limit = (pos === 5 ? (24 + 2 * handling) * 5 :
      pos === 3 ? (15 + handling) * 4 : pos === 2 ? 8 + power * 0.8 :
      pos === 1 ? 6 + power : 3 + power * 0.5 + handling * 0.25) * buff;
    // Preserve the same historical baseline blocker physics for BOTH sides;
    // difficulty and division scaling are already in 'buff' above.
    if (p.gmloffense) {
      p.gmlstrength *= 0.55;
      if (pos === 5) {
        // Modest additional pass-block nerf: 16.7% less OL contact strength
        // and resistance than the previous tune, without changing run AI.
        p.gmlstrength *= 0.50;
        p.gmlmy_tackle_limit *= 0.50;
      }
    }
    // RB tackle-breaking: retain 40% of the prior contact strength,
    // tackle resistance, and expected stiff-arm attempts. This affects both
    // teams but does not nerf the RB's running speed or receiving stats.
    if (p.gmloffense && pos === 2) {
      p.gmlstrength *= 1.10 * 0.40;
      p.gmlmy_tackle_limit *= 1.20 * 0.40;
      // Preserve the existing 20% bonus charge and two-charge maximum
      // BEFORE reducing each charge's survival chance by 60%.
      var nativeStiffArms=Math.max(0,Math.min(2,Math.floor(Number(p.gmlstiff_arm)||0)));
      if (nativeStiffArms>0 && nativeStiffArms<2 && Math.random()<0.20)
        nativeStiffArms++;
      var retainedStiffArms=0;
      for (var charge=0;charge<nativeStiffArms;charge++)
        if (Math.random()<0.40) retainedStiffArms++;
      p.gmlstiff_arm=retainedStiffArms;
    }
    // Spreadsheet: LB tackling strength, in addition to contact resolution.
    if (!p.gmloffense && pos === 7) p.gmlstrength *= 1.25;
    p.rbOffenseSpeedCap = p.gmlmy_accel * 0.94 / 0.06;
    // The cap derives from acceleration, which already has the +12% DB
    // multiplier. Do not apply that percentage a second time.
    if (p.gmloffense && pos===5) {
      p.rbOLBaseStrength=p.gmlstrength;
      p.rbOLBaseTackleLimit=p.gmlmy_tackle_limit;
    }
    // Do not overwrite the native Extreme CPU defender cap. It is tuned
    // independently from offensive/player-controlled movement speed.
    // Keep the native stamina fatigue calculation, expressed as a fraction
    // of the fresh throwing power, when initializing the QB each play.
    if (pos === 1) {
      var fatigue = clamp((Number(p.gmlmy_throw_power) || (0.08 + 0.004 * strength)) /
        (0.08 + 0.004 * strength), 0.65, 1);
      // Fatigue can reduce the rated distance, but not below the 18yd
      // minimum full-power capability. Short touch passes remain available.
      p.gmlmy_throw_power = Math.max(
        speedForPassPixels(MIN_PASS_PIXELS)/100,throwPower(p)*fatigue);
      var v = p.gmlmy_throw_power * 100;
      p.rbThrowMaxPixels = flightDistance(v, v * 0.35, 1);
    }
    if (pos === 1 || pos === 10) {
      var kickFatigue = clamp((Number(p.gmlmy_kick_power) || (0.065 + 0.001235 * strength)) /
        (0.065 + 0.001235 * strength), 0.65, 1);
      var leg = legBuff(p, cont);
      p.gmlmy_kick_power = (0.065 + 0.001235 * power) * kickFatigue * leg;
      p.gmlmy_kick_skill = handling * leg;
    }
  }
  // ---- Running QBs (qbRun: shipped on, fixed knob; offline only).
  // A QB keeps the QB speed band above for his whole play, even after
  // native s_qb_run turns him into a runner. That band is the flattest of
  // any ball carrier, so a 10-speed QB tops out at about a 5-speed LB and
  // speed barely separates a scrambler from a statue. Once he takes off, this
  // re-rates him on a steeper "runner" band, from the same curved rating and
  // the same team/difficulty buff:
  //   accel = max(QB band, (QB_RUN[0] + QB_RUN[1] * rating) * scale)
  // Below the crossover (curved rating ~3.5) the QB band is higher, so slow
  // QBs run exactly as they do today; a 10 reaches a 10-speed receiver.
  // Only HIS speed changes: defenders, their reads and pursuit are untouched.
  var QB_RUN = [0.045, 0.0105];
  if (root.RBC27) root.RBC27.knobs('Your offense', [
    {key: 'qbRun', label: 'Running QBs: fast QBs run like receivers once they take off (slow QBs unchanged)', toggle: true, on: true, fixed: true},
    {key: 'qbRunScale', label: 'Running QBs: runner band strength', min: 0.8, max: 1.2, step: 0.02, base: 1, fixed: true}
  ]);
  function qbRunOn() {
    var o = root.__rbOverrides; // headless measurement only
    if (o && typeof o.qbRun === 'boolean') return o.qbRun;
    var t = root.RBC27Tuning;
    return !!(t && t.qbRun === true) && !(root.RBC27 && root.RBC27.online());
  }
  function qbRunScale() {
    var o = root.__rbOverrides, t = root.RBC27Tuning;
    var k = Number(o && o.qbRunScale != null ? o.qbRunScale : t && t.qbRunScale);
    return Number.isFinite(k) && k > 0 ? k : 1;
  }
  // The re-rated acceleration for a QB with this curved speed rating and
  // movement buff (exported for tests and the harness).
  function qbRunAccel(rating, speedBuff, scale) {
    var qbBand = (bandsQB[0] + bandsQB[1] * rating) * speedBuff;
    var runner = (QB_RUN[0] + QB_RUN[1] * rating) * speedBuff * (scale || 1);
    return Math.max(qbBand, runner);
  }
  var bandsQB = [0.055, 0.006]; // must match bands[1] in apply()
  function rerateScrambler(ball) {
    if (!ball || Number(ball.gmlstate) !== 5) return;
    var qb = null;
    try { qb = root.GetWithArray(ball.gmlholder)[0]; } catch (_) {}
    if (!qb || !qb.gmlqb_rushing) return;
    boostRunner(qb, qbRunOn());
  }
  // Re-rate a QB who has become a ball carrier (once per play). Also used
  // for CPU QB scrambles (cpu-brain.js, cpuScramble).
  function boostRunner(qb, normalBoost) {
    if (!qb || qb.rbScrambleStarted) return false;
    qb.rbScrambleStarted = true;
    var rating = Number(qb.rbGameplaySpeed), buff = Number(qb.rbGameplaySpeedBuff);
    if (!Number.isFinite(rating) || !Number.isFinite(buff) || buff <= 0) return false;
    var now = Number(qb.gmlmy_accel), accel = normalBoost === false ? now : qbRunAccel(rating, buff, qbRunScale());
    if (accel > now) {
      qb.gmlmy_accel = accel;
      qb.rbOffenseSpeedCap = accel * 0.94 / 0.06;
      qb.rbQbRunRated = true;
    }
    var burst = root.RBC27 && root.RBC27.modifiers('ratings.scrambleBurst').apply(null,
      {player:qb, cont:controller()});
    if (!burst) return accel > now;
    qb.rbScrambleBurst = {x:qb.x, y:qb.y, factor:burst.factor, distance:burst.distance, maxSteps:burst.maxSteps, steps:0};
    qb.gmlmy_accel *= burst.factor;
    return true;
  }
  if (root.RBC27 && typeof root.RBC27.hook === 'function') {
    root.RBC27.hook('s_qb_run', 'gameplay-ratings', function (previous) {
      return function (ball) {
        var result = previous.apply(this, arguments);
        try { rerateScrambler(ball); } catch (_) {}
        return result;
      };
    });
  }
  root.RBC27QbRun = {accel: qbRunAccel, band: QB_RUN, on: qbRunOn, rating: gameplayRating, boost: boostRunner};

  function ratedSkills(originalSkills) {
    return function (p, other) {
      var result = originalSkills.apply(this, arguments);
      apply(p);
      if (p && root.RBC27) {
        root.RBC27.modifiers('ratings.matchSetup').apply(false, {player:p, cont:controller()});
        p.rbRatedAcceleration = p.gmlmy_accel;
      }
      return result;
    };
  }
  if (root.RBC27) root.RBC27.hook('s_set_skills_and_skin', 'gameplay-ratings', ratedSkills);
  else root.gml_Script_s_set_skills_and_skin = ratedSkills(root.gml_Script_s_set_skills_and_skin);
  // Respect individual speed on all difficulties, including manual defense.
  var originalCap = defense.capOffenseVelocity;
  defense.capOffenseVelocity = function (p, cont) {
    if (!p || !p.rbGameplaySpeed) return originalCap.apply(this, arguments);
    if (!p.gmloffense || !cont || Number(cont.gmlstate) !== 2) return;
    var scale = 1;
    if (Number(p.gmlposition) === 4 && releaseBurst) {
      scale = releaseBurst.apply(1, {player:p, cont:cont, ball:defense.ball ? defense.ball() : null});
      if (scale !== 1 || p.rbRatedBurst) p.gmlmy_accel = p.rbRatedAcceleration * scale;
      p.rbRatedBurst = scale !== 1;
    }
    var scramble = p.rbScrambleBurst;
    if (scramble) {
      var ball = defense.ball && defense.ball();
      if (++scramble.steps > scramble.maxSteps || Math.hypot(p.x - scramble.x, p.y - scramble.y) >= scramble.distance ||
          ball && ball.gmlholder != p.id) {
        p.gmlmy_accel /= scramble.factor;
        p.rbScrambleBurst = null;
      } else scale = scramble.factor;
    }
    var speed = Math.hypot(p.hspeed, p.vspeed), cap = p.rbOffenseSpeedCap * scale;
    if (speed > cap) { p.hspeed *= cap / speed; p.vspeed *= cap / speed; }
  };
  var originalControlledCap = defense.controlledSpeedCap;
  defense.controlledSpeedCap = function (cont) {
    return this.selected && this.selected.rbGameplaySpeed ?
      this.selected.rbOffenseSpeedCap : originalControlledCap.call(this, cont);
  };
  defense.qbArmTalent = function (qb) { return gameplayRating(attribute(qb, 'strength', 1)); };
  // Selecting an AI teammate must not change their underlying acceleration.
  defense.restoreControlledAcceleration = function (p) { if (p) p.rbManualAccelRestored = true; };
  defense.qbMaxPassPixels = maxPassPixels;
  function limitThrow(ball, qb) {
    if (!qb || Number(qb.gmlposition) !== 1) return;
    var v = Number(ball.gmlvelocity), z = Number(ball.gmlzvel), height = Math.max(1, Number(ball.gmlheight) || 1);
    if (!Number.isFinite(v) || !Number.isFinite(z)) return;
    var max = ball.rbLobMode ? maxLobPixels(qb) : maxPassPixels(qb);
    if (flightDistance(v, z, height) <= max) return;
    var low = 0, high = 1;
    for (var i = 0; i < 24; i++) {
      var scale = (low + high) / 2;
      if (flightDistance(v * scale, z * scale, height) > max) high = scale; else low = scale;
    }
    ball.gmlvelocity = v * low; ball.gmlzvel = z * low;
  }
  // Passing is owned by html5game/mod/gameplay/passing.js; rated range,
  // lob arc and the locked aim point are its 'pass.prepare' modifier.
  if (root.RBC27) root.RBC27.modifiers('pass.prepare').add('throwRange', function (_, ctx) {
    var ball = ctx.ball;
    var holders = root.GetWithArray(ball.gmlholder);
    if(ball.rbLobMode && Number(ball.gmlstate)===2)applyLobPreview(ball);
    limitThrow(ball, holders && holders[0]);
    ball.rbLobMode=false;
    // Capture the actual user-aimed pass endpoint at release. This is the
    // same launch direction and velocity used by the on-screen aiming reticle,
    // not a later estimate reconstructed from moving-ball samples.
    var thrower=holders&&holders[0];
    if(ball&&thrower&&thrower.gmloffense&&Number(thrower.gmlposition)===1&&
       Number.isFinite(Number(ball.gmldirec))&&
       Number.isFinite(Number(ball.gmlvelocity))&&
       Number.isFinite(Number(ball.gmlzvel))){
      var launchDistance=flightDistance(
        Number(ball.gmlvelocity),Number(ball.gmlzvel),
        Math.max(1,Number(ball.gmlheight)||1));
      var aimRadians=Number(ball.gmldirec)*Math.PI/180;
      if(Number.isFinite(launchDistance)&&launchDistance>0){
        ball.rbStegallLockedLanding={
          x:clamp(Number(ball.x)+Math.cos(aimRadians)*launchDistance,108,2492),
          y:Number(ball.y)-Math.sin(aimRadians)*launchDistance
        };
        ball.rbStegallAimCaptured=true;
      }
    }
  });
  // Human passing uses the same native ball launch and the QB's rated range.
  // A 0.52 touch-lob arc adds useful loft over the normal 0.35 pass,
  // without returning to the overly slow old 0.65 trajectory.
  // Solve horizontal speed for the same manually aimed landing distance.
  // Extra lob range is based on the QB's effective 1-10 throw-power stat,
  // not the already-tapered normal range or temporary stamina fatigue.
  // Strength 1 gains 2 yards; strength 10 gains 5, linearly in between.
  var LOB_ARC=0.52, LOB_MIN_EXTRA_PIXELS=40, LOB_MAX_EXTRA_PIXELS=100;
  function maxLobPixels(qb){
    var strength=clamp(attribute(qb,'strength',fallbackRating(qb)),1,10);
    var extra=LOB_MIN_EXTRA_PIXELS+(LOB_MAX_EXTRA_PIXELS-LOB_MIN_EXTRA_PIXELS)*
      (strength-1)/9;
    return maxPassPixels(qb)+extra;
  }
  function lobSpeed(distance,height) {
    var low=0, high=30;
    for(var i=0;i<30;i++){
      var mid=(low+high)/2;
      if(flightDistance(mid,mid*LOB_ARC,height)>distance) high=mid;
      else low=mid;
    }
    return low;
  }
  function lobTarget(ball,qb) {
    var max=maxLobPixels(qb),height=Math.max(1,Number(ball.gmlheight)||1);
    var dir=Number(ball.gmldirec)||0;
    var drag=clamp(Number(ball.gmldragdist)||0,0,100);
    var power=Number(qb.gmlmy_throw_power)||throwPower(qb);
    var standard=drag*power,full=100*power;
    // Preserve the native stick's distance curve and exact direction.
    // Never inspect receiver positions or snap to a player.
    var fraction=drag>=100?1:drag<=0?0:
      clamp(flightDistance(standard,standard*0.35,height)/
        Math.max(1,flightDistance(full,full*0.35,height)),0,1);
    var distance=max*fraction;
    var speed=distance>0?lobSpeed(distance,height):0;
    return {direction:dir,speed:speed,z:speed*LOB_ARC,distance:distance};
  }
  function livePass(ball) {
    var c=controller();
    if(!ball||!c||Number(c.gmlstate)!==2||Number(c.gmlkicking)!==0||
       Number(ball.gmlstate)!==2)return null;
    var holders=root.GetWithArray(ball.gmlholder),qb=holders&&holders[0];
    if(!qb||Number(qb.gmlposition)!==1||!qb.gmloffense||qb.gmldead)return null;
    return {qb:qb,cont:c};
  }
  function togglePassMode(ball,mode) {
    if(!livePass(ball))return false;
    if(mode==='lob'){
      ball.rbLobMode=!ball.rbLobMode;
      ball.gmlbullet_throw=false;ball.gmlbullet_throw_hold=false;
    }else if(mode==='bullet'){
      ball.rbLobMode=false;
      ball.gmlbullet_throw=!ball.gmlbullet_throw;
      ball.gmlbullet_throw_hold=false;
    }else return false;
    return true;
  }
  // The original two-mode touch toggle uses the normal native loft and
  // bullet; the new mode adds the higher rated manual lob as a third state.
  function cycleTouchPassMode(ball) {
    if(!livePass(ball))return false;
    if(ball.rbLobMode){
      ball.rbLobMode=false;ball.gmlbullet_throw=false;
    }else if(ball.gmlbullet_throw){
      ball.rbLobMode=true;ball.gmlbullet_throw=false;
    }else{
      ball.rbLobMode=false;ball.gmlbullet_throw=true;
    }
    ball.gmlbullet_throw_hold=false;
    return true;
  }
  // Keyboard uses the same passing-style choice as the secondary touch.
  function cycleConfiguredPassMode(ball) {
    return typeof root.rb_passing_style==='function'&&root.rb_passing_style()==='new'
      ? cycleTouchPassMode(ball) : togglePassMode(ball,'bullet');
  }
  function applyLobPreview(ball) {
    var live=livePass(ball);
    if(!live||!ball.rbLobMode)return false;
    var target=lobTarget(ball,live.qb);
    // Native direction is unchanged; only the plotted launch speeds change.
    ball.gmlvelocity=target.speed;
    ball.gmlzvel=target.z;ball.gmlbullet_throw=false;ball.gmlbullet_throw_hold=false;
    ball.gmlroll=0;
    return true;
  }
  function finishLobAim(ball){
    if(Number(ball.gmlstate)!==2){ball.rbLobMode=false;return;}
    // The native Circle/B button and left trigger retain their bullet action.
    if(ball.gmlbullet_throw)ball.rbLobMode=false;
    if(ball.rbLobMode)applyLobPreview(ball);
  }
  // The HTML5 startup clears gmlmobile_device for every browser, bypassing
  // the original second-finger bullet toggle. Restore that native branch
  // only for a live touch aim, not for menus, kicking or desktop mouse input.
  var touchAim=false,secondaryReleased=false,primaryTouch=null;
  var canvas=root.document&&root.document.getElementById('canvas');
  if(canvas&&canvas.addEventListener){
    canvas.addEventListener('touchstart',function(e){
      if(primaryTouch===null&&e.touches.length){
        primaryTouch=e.touches[0].identifier;secondaryReleased=false;
      }
      touchAim=e.touches.length>0;
    },true);
    canvas.addEventListener('touchend',function(e){
      var remaining=Array.from(e.touches||[]);
      if(remaining.some(function(t){return t.identifier===primaryTouch;})&&
         Array.from(e.changedTouches||[]).some(function(t){return t.identifier!==primaryTouch;}))
        secondaryReleased=true;
      if(!remaining.length){touchAim=false;primaryTouch=null;secondaryReleased=false;}
    },true);
    canvas.addEventListener('touchcancel',function(){
      touchAim=false;primaryTouch=null;secondaryReleased=false;
    },true);
  }
  var originalUpdateBall=root.gml_Script_s_update_ball;
  if(typeof originalUpdateBall==='function'){
    root.gml_Script_s_update_ball=function(ball,other){
      var c=controller(),g=root.global;
      if(!ball)return originalUpdateBall.apply(this,arguments);
      if(!g||!livePass(ball)||
         (!ball.rbVirtualPassInput&&typeof defense.playing==='function'&&defense.playing(c))){
        ball.rbLobMode=false;
        return originalUpdateBall.apply(this,arguments);
      }
      // Space is an edge-triggered mode selection while the local QB aims.
      // The virtual guest input is handled by its explicit pass-action packet.
      if(!g.gmlgamepad&&!ball.rbVirtualPassInput&&!c.rbLivePunt&&!root.RBC27.onlineGuest()&&
         (root.RBC27.onlineHost()?Number(c.gmlpossession)===1:
           root.RBC27.bothHuman()||Number(c.gmlpossession)===Number(c.gmlhuman_team))&&
         typeof root.keyboard_check_pressed==='function'&&root.keyboard_check_pressed(32)&&
         !(typeof root.gml_Script_s_is_paused_or_just_unpaused==='function'&&
           root.gml_Script_s_is_paused_or_just_unpaused(ball,other)))
        cycleConfiguredPassMode(ball);
      if(g.gmlgamepad&&!ball.rbVirtualPassInput){
        var pads=root.GetWithArray(g.gmlgp),pad=pads&&pads[0];
        // Triangle/Y selects the lob, not the launch. Native X/A still
        // calls s_throw_ball, which applies the very same preview physics.
        var pressed=root.gamepad_button_check_pressed;
        if(pad&&typeof pressed==='function'&&pressed(pad.gmlslot,32772)&&
           !(typeof root.gml_Script_s_is_paused_or_just_unpaused==='function'&&
             root.gml_Script_s_is_paused_or_just_unpaused(ball,other)))
          togglePassMode(ball,'lob');
      }
      var result;
      var nativePointer=!g.gmlgamepad&&!ball.rbVirtualPassInput;
      var touchInput=nativePointer&&(touchAim||secondaryReleased);
      var newCycle=nativePointer&&typeof root.rb_passing_style==='function'&&root.rb_passing_style()==='new';
      if(!touchInput&&!newCycle){
        result=originalUpdateBall.apply(this,arguments);
      }else{
        var mobile=g.gmlmobile_device,release=root.device_mouse_check_button_released;
        var mouseRelease=root.mouse_check_button_released;
        var queued=touchInput&&secondaryReleased,cycled=false;
        if(touchInput)secondaryReleased=false;
        function consumeCycle(){
          if(!cycled){cycleTouchPassMode(ball);cycled=true;}
          return false; // Native must not also toggle the bullet flag.
        }
        try{
          if(touchInput)g.gmlmobile_device=true;
          if((queued||newCycle)&&typeof release==='function')
            root.device_mouse_check_button_released=function(device,button){
              var secondary=device===1&&button===1;
              var released=secondary&&queued?true:release.apply(this,arguments);
              return newCycle&&secondary&&released?consumeCycle():released;
            };
          if(newCycle&&typeof mouseRelease==='function')
            root.mouse_check_button_released=function(button){
              var released=mouseRelease.apply(this,arguments);
              return button===2&&released?consumeCycle():released;
            };
          result=originalUpdateBall.apply(this,arguments);
        }finally{
          g.gmlmobile_device=mobile;
          root.device_mouse_check_button_released=release;
          root.mouse_check_button_released=mouseRelease;
        }
      }
      finishLobAim(ball);
      return result;
    };
  }
  // Contact rating for one-on-one matchups (blocks, tackles): the mean of
  // strength and skill as this play rates them (same curve, caps and
  // Heisman/Realism rules as the rest of the match), 1-10.
  function power(p) {
    var f = fallbackRating(p);
    return (attribute(p, 'strength', f) + attribute(p, 'skill', f)) / 2;
  }
  root.RBGameplayRatings = {apply:apply, playerIsCPU:playerIsCPU, power:power,
    cpuDifficulty:cpuDifficulty, attribute:attribute, gameplayRating:gameplayRating, speedRating:speedRating,
    throwPower:throwPower, throwStrengthRating:throwStrengthRating,
    maxPassDistancePixels:MAX_PASS_PIXELS, minPassDistancePixels:MIN_PASS_PIXELS,
    capThrowVelocity:capThrowVelocity,
    teamBuff:teamBuff,
    division:division, interdivisionMultiplier:interdivisionMultiplier,
    maxPassPixels:maxPassPixels, maxLobPixels:maxLobPixels, flightDistance:flightDistance,
    limitThrow:limitThrow, lobTarget:lobTarget, togglePassMode:togglePassMode, cycleTouchPassMode:cycleTouchPassMode, applyLobPreview:applyLobPreview};
})(typeof window !== 'undefined' ? window : null);
