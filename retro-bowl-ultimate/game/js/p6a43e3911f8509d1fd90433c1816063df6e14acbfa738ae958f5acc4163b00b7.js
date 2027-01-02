/*
 * RBC27 career game day: what changes on the field in a career.
 *
 *  - High school and signed Coach Mode players share the same position
 *    controls. Match only the tagged roster player in college. Simulate
 *    the other unit and special teams, including for defensive careers.
 *    Signed reserves control only the snaps their rotation gives them.
 *    The gameplay.snapLineup modifier scopes native lineup edits to setup.
 *  - Focus and injuries reach your arm: every throw you make has an extra
 *    misthrow chance when focus is under 60 or you're playing hurt
 *    (career-life.js misthrowChance), as a 'pass.released' modifier of
 *    gameplay/passing.js.
 *  - Playing hurt or exhausted risks a real injury: at full time, a roll
 *    (career-life.js injuryChance) can put you out for 1-3 weeks. Native
 *    injuries use negative condition (weeks out), which the engine's benched
 *    path already respects.
 *
 *  - The coach's preferred route (native QB mode draws it red, BGR 255) is
 *    gold, so it reads as "good" ('route.colour', gameday/stadium-pulse.js).
 *
 *  - The practice HUD uses the player line for a live drill goal. The
 *    native SIMPLE bar and the separate broadcast canvas both stay hidden.
 *
 * Owns s_draw_scoreboard and s_reset_match_stats.
 * Listens: RBC27.matchEnd ('career/career-matchday').
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || !root.RBC27Career || !root.RBC27CareerLife || root.RBC27CareerMatchday) return;
  var RBC27 = root.RBC27, C = root.RBC27Career, L = root.RBC27CareerLife;
  var OWNER = 'career/career-matchday', ROOM_MATCH = 17;

  function hsGame() { var h = root.global && root.global.rbCareerHS; return !!(h && h.stage === 'game'); }
  function practice() { return root.RBC27CareerStart?.practice?.(); }
  function careerMatch() { return C.room() === ROOM_MATCH && !C.onlineBusy() && (practice() || hsGame() || C.coachPosition?.() || C.active()); }

  var drawCrowd = root.rb_crowd_draw;
  if (typeof drawCrowd === 'function') root.rb_crowd_draw = function () {
    return practice() ? true : drawCrowd.apply(this,arguments);
  };
  // High school uses exhibition under the hood; a career may pause but may
  // not abandon a game through the exhibition Quit Game action.
  RBC27.modifiers('pause.quitAllowed').add(OWNER,function(allowed){
    return careerMatch() && !practice() ? false : allowed;
  });

  var GOLD = 0x4ac0e6; // #e6c04a as GameMaker BGR
  RBC27.modifiers('route.colour').add('career', function (col, ctx) {
    if (Number(col) !== 255 || !ctx || !ctx.inst || !ctx.inst.gmlrewarded_route) return;
    var m = C.master();
    if (m && m.gmlqb_mode && careerMatch()) return GOLD;
  });

  // Single-player identity is keyed to the roster map, not the current
  // ball carrier or a formation slot. Never inspect career state online.
  function position(){
    if(!careerMatch())return null;
    var session=practice();
    if(session)return session.position;
    var h=root.global&&root.global.rbCareerHS;
    if(h&&h.stage==='game')return h.position||'QB';
    var signed=C.coachPosition?.();if(signed)return signed;
    var life=C.state();
    return life&&life.position||'QB';
  }
  function cpuOffense(pos){return ['RB','WR','TE','OL'].includes(pos);}
  function isDefense(pos){return pos&&root.RBC27CareerSenior.isDefense(pos);}
  // College practice owns one exact roster map. Pro practice supplies a
  // marker through its franchise adapter instead. Sharing a drag between
  // two tagged players would reset its origin on every player step.
  function trainee(session,map,expected){
    if(C.exists(session.scratchPlayer))return map===session.scratchPlayer;
    return Number(C.get(map,'position'))===expected&&Number(C.get(map,'rb_career_practice'))===1;
  }
  function mine(p,c){
    if(!p||!c||p.gmldead)return false;
    var pos=position();if(!pos)return false;
    var side=p.gmloffense?Number(c.gmlpossession):1-Number(c.gmlpossession);
    if(side!==Number(c.gmlhuman_team))return false;
    var map=p.gmlpmap,h=root.global&&root.global.rbCareerHS;
    if(!C.exists(map))return false;
    var expected=root.RBC27CareerSenior.positionId(pos);
    var session=practice();
    if(session)return trainee(session,map,expected);
    if(h&&h.stage==='game')return Number(C.get(map,'rb_career_hs'))===1 ||
      (Number(C.get(map,'position'))===expected&&C.get(map,'fname')===h.fname&&C.get(map,'lname')===h.lname);
    if(C.coachPosition?.())return Number(C.get(map,'position'))===expected&&C.get(map,'rb_career')!=null;
    var me=C.qb();
    var first=C.exists(me)&&C.get(me,'fname'),last=C.exists(me)&&C.get(me,'lname');
    return Number(C.get(map,'position'))===expected&&(map===me||C.get(map,'rb_career')!=null||
      (typeof first==='string'&&first.length>0&&typeof last==='string'&&last.length>0&&
       C.get(map,'fname')===first&&C.get(map,'lname')===last));
  }
  function carrying(p){
    var id=root.global&&root.global.gmlmaster_ball;
    var b=id!=null&&id!==-4?(root.GetWithArray(id)||[])[0]:null;
    return !!(b&&!b.gmlis_dead&&b.gmlholder==p.id&&(Number(b.gmlstate)===5||Number(b.gmlstate)===9));
  }
  // Manual movement only; collisions, catches, tackling and animations
  // still belong to the normal engine.
  RBC27.modifiers('control.manualMovement').add(OWNER,function(manual,ctx){
    var pos=position(),p=ctx.player,c=ctx.cont,D=root.RBDefense;
    if(!pos||!c||Number(c.gmlstate)!==2||Number(c.gmlkicking)!==0||!mine(p,c))return manual;
    // Once he has the ball he is an ordinary ball carrier: he runs on his
    // own, and offense-touch steers him. Manual movement is for before that.
    if(['RB','WR','TE','OL'].includes(pos))return carrying(p)?manual:true;
    // After an interception the defender is a ball carrier too.
    return !!(isDefense(pos)&&D&&D.liveSnap&&D.selected===p&&!carrying(p));
  });
  // Career defenders use direct stick input for the whole snap. The
  // defense-touch owner disables pursuit steering and camera-relative
  // pointer scaling; the AI owner uses control.manualMovement per player.
  RBC27.modifiers('defense.directControl').add(OWNER,function(direct){
    return isDefense(position())?true:direct;
  });
  RBC27.modifiers('gameplay.simSpecialTeams').add(OWNER,function(sim,ctx){
    var pos=position(), c=ctx?.cont;
    // A kicker only owns field goals and extra points. Leave the return
    // unit, kickoffs and the opponent's conversion in commentary.
    if(pos==='K' && c && careerUnit(pos,c) && (Number(c.gmlkicking)===1||Number(c.gmlkicking)===2))return false;
    return pos?true:sim;
  });
  RBC27.modifiers('gameplay.simKickAttempt').add(OWNER,function(sim,ctx){
    var pos=position(), c=ctx.cont;
    if(!pos || !c)return sim;
    if(pos!=='K'||!careerUnit(pos,c))return true;
    var rotation=gameRotation(c);
    return !!(rotation&&!getsSnap(c,rotation));
  });
  RBC27.modifiers('control.kickChoice').add(OWNER,function(allowed){
    return allowed&&!careerMatch();
  });
  RBC27.modifiers('gameplay.kickoffPrompt').add(OWNER,function(visible){
    return practice()&&!C.onlineBusy()?false:visible;
  });
  var rotations = new WeakMap();
  function gameRotation(c) {
    if (!c || root.RBC27Journey?.proMatch?.() || !C.coachPosition?.() || !careerMatch()) return null;
    var current = rotations.get(c);
    if (current) return current;
    var m = C.master(), setup = root.RBC27CareerWeek?.rotation(m);
    if (!setup) return null;
    current = {plan: setup.plan, player: setup.player, depth: setup.depth, snaps: 0};
    rotations.set(c, current);
    return current;
  }
  function careerUnit(pos, c) {
    return isDefense(pos) ? Number(c.gmlpossession) !== Number(c.gmlhuman_team) :
      Number(c.gmlpossession) === Number(c.gmlhuman_team);
  }
  function getsSnap(c, rotation) {
    var score = c.gmlteam_score || [], human = Number(c.gmlhuman_team);
    var margin = (Number(score[human]) || 0) - (Number(score[1 - human]) || 0);
    var incumbent=rotation.depth?.best;
    if(rotation.plan.available && !rotation.plan.starter && rotation.plan.rank===rotation.plan.slots+1 &&
       incumbent && C.exists(incumbent.id) && Number(C.get(rotation.player,'condition'))>0) {
      var injured=Number(C.get(incumbent.id,'condition'))<=0;
      var struggling=Number(c.gmlquarter)>=3 && margin<=-14 && Number(C.get(incumbent.id,'stat_int'))>=2;
      if(injured || struggling)return true;
    }
    return Number(C.get(rotation.player, 'condition')) > 0 && root.RBC27CareerBattle.takeSnap(
      rotation.plan, rotation.snaps, Number(c.gmlquarter), margin, C.knobs());
  }
  // Native formations and simulated box scores read these same roster maps.
  // Keep all eligibility edits scoped to that read, even if the engine throws.
  function selectLineup(c, rotation, playing) {
    var list = c.gmlteam_roster?.[Number(c.gmlhuman_team)];
    if (list == null || !root.ds_exists(list, 2)) return null;
    var saved = [];
    function set(map, key, value) {
      saved.push([map, key, C.get(map, key)]);
      C.set(map, key, value);
    }
    var player = rotation.player, active = [], reserve = [], eligible = new Set();
    var role = C.get(player,'rb_depth_pos'), nativePos=Number(C.get(player,'position'));
    var slots = role==='OLB' ? 2 : role==='MLB' ? 1 : rotation.plan.slots;
    var needed = slots - (playing ? 1 : 0);
    for (var i = 0; i < root.ds_list_size(list); i++) {
      var map = root.ds_list_find_value(list, i);
      if (map===player || !C.exists(map) || Number(C.get(map,'position'))!==nativePos ||
          Number(C.get(map, 'condition')) <= 0) continue;
      // K and P both occupy native slot 10, rank 1.
      if (playing && nativePos===10) { set(map,'backup',true); continue; }
      // Native position 7 has two outside and one middle linebacker.
      if ((role==='OLB'||role==='MLB') && (C.get(map,'rb_depth_pos')||'OLB')!==role) continue;
      eligible.add(map);
    }
    // Keep the current starters, in depth-chart order. If the player's
    // rotation grants a snap, make room *before* native rating sort. Just
    // clearing the reserve flag otherwise leaves the better-rated starter
    // in the only available slot, with no controlled player on the field.
    var rivals=rotation.depth ? rotation.depth.rivals.map(function(q){return q.id;}) : Array.from(eligible);
    rivals.forEach(function (id) {
      if (!eligible.has(id)) return;
      (C.get(id,'backup') || C.get(id,'rb_reserve') ? reserve : active).push(id);
    });
    set(player, 'backup', !playing);
    if (playing) set(player, 'rb_reserve', 0);
    active.slice(needed).forEach(function (p) { set(p,'backup',true); });
    while (active.length < needed && reserve.length) {
      var promoted = reserve.shift();
      set(promoted, 'backup', false);
      set(promoted, 'rb_reserve', 0);
      active.push(promoted);
    }
    var replacement = active[0];
    // Native simulated QB stats look up the first QB without checking
    // backup status first. Move the eligible QB to that slot for the call.
    var from = -1, to = -1;
    if (!playing && replacement != null && Number(C.get(player, 'position')) === 1) {
      from = root.ds_list_find_index(list, player);
      to = root.ds_list_find_index(list, replacement);
      if (from >= 0 && to > from) {
        root.ds_list_set(list, from, replacement);
        root.ds_list_set(list, to, player);
      }
    }
    return function () {
      // The game re-orders this list while it works (it moves your player back
      // to the front). Writing to the old slots then would copy one player over
      // another, so only undo the swap if both are still where it left them.
      if (from >= 0 && to > from && root.ds_list_find_value(list, from) === replacement &&
          root.ds_list_find_value(list, to) === player) {
        root.ds_list_set(list, from, player);
        root.ds_list_set(list, to, replacement);
      }
      saved.forEach(function (entry) { C.set(entry[0], entry[1], entry[2]); });
    };
  }
  // Saves hit by the old bug hold the same player several times in place of
  // teammates. Keep one of each and sign new players for the empty spots.
  function repairRoster() {
    var m = C.master();
    if (!m || RBC27.controller() || !(C.active() || C.signedPlayer(m))) return;
    var list = m.gmlroster;
    if (list == null || !root.ds_exists(list, 2)) return;
    var groups = new Map(), extra = [];
    for (var i = 0; i < root.ds_list_size(list); i++) {
      var map = root.ds_list_find_value(list, i);
      if (!C.exists(map)) continue;
      var key = ['fname','lname','position','randnum'].map(function (k) { return C.get(map, k); }).join('|');
      var first = groups.get(key);
      if (first === undefined) { groups.set(key, i); continue; }
      // Of two copies, the one with more games behind it is the real one.
      if (Number(C.get(map,'career_games')) > Number(C.get(root.ds_list_find_value(list, first),'career_games')))
        root.ds_list_set(list, first, map);
      extra.push(i);
    }
    if (!extra.length) return;
    for (var e = extra.length - 1; e >= 0; e--) root.ds_list_delete(list, extra[e]);
    extra.forEach(function () {
      var pos = root.gml_Script_s_get_required_position(m, m, false);
      root.ds_list_add(list, root.gml_Script_s_create_player(m, m, pos,
        root.gml_Script_s_rookie_age_internal(m, m), 1, 4));
    });
  }
  setInterval(function () { try { repairRoster(); } catch (e) { C.warn('roster repair', e); } }, 3000);
  function taggedLineup(c,pos){
    if(!c.gmlteam_roster)return null;
    var player=statMap(c,pos);
    if(!C.exists(player))return null;
    return selectLineup(c,{player:player,plan:{slots:root.RBC27CareerBattle?.starters?.[pos]||1}},true);
  }
  RBC27.modifiers('gameplay.snapLineup').add(OWNER, function (restore, ctx) {
    var c = ctx.cont, pos = position(), r = gameRotation(c), session = practice();
    if (pos === 'K') return restore;
    if (c && pos && session && careerUnit(pos,c) && Number(c.gmlkicking) === 0 &&
        Number(c.gmldown) >= 1 && Number(c.gmldown) <= 4) {
      var prePractice = Number(c.gmlsnaps) || 0, revert=taggedLineup(c,pos);
      return function () {
        try {
          if(revert)revert();
          if (practice() === session && Number(c.gmlsnaps) > prePractice &&
              Object.values(root.GetWithArray(root.YYASSET_REF(0x6b)) || []).some(function (p) { return mine(p,c); })) session.snaps++;
        } finally { if (typeof restore === 'function') restore(); }
      };
    }
    if (!r || !pos || !careerUnit(pos, c) || Number(c.gmlkicking) !== 0 ||
        Number(c.gmldown) < 1 || Number(c.gmldown) > 4) return restore;
    var playing = getsSnap(c, r), last = Number(c.gmlsnaps) || 0;
    var undo = selectLineup(c, r, playing);
    return function () {
      try {
        if (undo) undo();
        if (playing && Number(c.gmlsnaps) > last &&
            Object.values(root.GetWithArray(root.YYASSET_REF(0x6b)) || []).some(function (p) { return mine(p, c); })) r.snaps++;
      } finally { if (typeof restore === 'function') restore(); }
    };
  });
  // Commentary stages 6 and 10 precede native simulated field-goal and
  // conversion attempts. Take over *before* the sim records an attempt.
  // The native kick formation, wind, controls, replay and score remain in
  // charge. Stage 14 is the engine's live kick setup, never intercepted.
  function playKick(c,other,kind) {
    if(!c || position()!=='K' || !careerUnit('K',c))return false;
    if(kind===2 && c.gmlcollege_overtime && Number(c.gmlcollege_overtime_round)>=2)return false;
    var r=gameRotation(c), session=practice();
    if(r&&!getsSnap(c,r))return false;
    if(kind===2)c.gmldown=6;
    c.gmltap_msg='';
    c.gmllast_stage=c.gmlcomm_stage;
    var undo=r ? selectLineup(c,r,true) : taggedLineup(c,'K');
    // QB mode makes the native setup score the kick itself. A career
    // kicker takes it live, so lift that only while the formation is built.
    var m=C.master(), qbMode=m?m.gmlqb_mode:0;
    if(m)m.gmlqb_mode=0;
    try { root.gml_Script_s_set_up_fieldgoal(c,other,kind); }
    finally { if(m)m.gmlqb_mode=qbMode; if(undo)undo(); }
    if(Number(c.gmlkicking)!==kind)return false;
    // In exhibition and college modes the native setup assumes a live
    // caller. When we came from commentary, advance the new formation
    // through the engine's kick-ready stage exactly once.
    if(Number(c.gmlstate)===1&&Number(c.gmlcomm_stage)!==14){
      c.gmlcomm_stage=14;
      c.gmlcomm_proceed=true;
    }
    if(session)session.kickPending=true;
    else if(r)r.snaps++;
    return true;
  }
  // A practice is a series of live reps. Both replay and commentary can
  // start the next formation, including after a turnover or a score. Keep
  // native player stats but don't simulate drives between those reps.
  function practiceRep(c,other,session){
    if(session.ending)return true;
    if(session.kickPending){
      if(Number(c.gmlcomm_stage)===14)return false;
      session.kickPending=false;
      session.snaps++;
    }
    c.gmlcomm_proceed=false;
    c.gmlcomm_txt=c.gmltap_msg='';
    c.gmlkicking=0;
    root.global.gmlreplay_do=false;
    if(c.alarm?.length)c.alarm[0]=0;
    // The next play can be set up before the practice timer runs. Hold
    // the dead ball so a winning rep never spawns an extra formation.
    if(root.RBC27CareerBattle.practiceComplete(session,root.RBC27CareerStart.practiceLine?.(session,c))){
      c.gmlstate=1; // practiceStep reads the final stats and ends exhibition
      return true;
    }
    var human=Number(c.gmlhuman_team);
    if(human!==0&&human!==1)return false;
    c.gmlpossession=isDefense(session.position)?1-human:human;
    c.gmlstate=2;
    c.gmlcomm_stage=3;
    c.gmldown=1;
    c.gmlyards=10;
    c.gmlphase=0;
    c.gmlminutes=1;
    c.gmlseconds=0;
    c.gmlscrimmage=session.drill?.spot??0;
    if(session.position==='K'){
      c.gmlscrimmage=(session.drill?.spot??35)-(session.snaps%4)*7;
      return playKick(c,other,1);
    }
    return false;
  }
  RBC27.modifiers('gameplay.beforeSnap').add(OWNER,function(handled,ctx){
    if(handled||!careerMatch())return handled;
    var c=ctx.cont,session=practice();
    if(session)return practiceRep(c,ctx.other,session);
    // Native setup keeps spawning a live formation after it asks what
    // to do on fourth down. Resolve a kick/punt before it gets that far.
    var down=Number(c.gmldown);
    if(!ctx.force&&Number(c.gmlstate)===2&&
       Number(c.gmlpossession)===Number(c.gmlhuman_team)&&Number(c.gmlkicking)===0&&
       (Number(c.gmlminutes)>0||Number(c.gmlseconds)>0||c.gmlcollege_overtime)&&
       (down===4||(!c.gmlcollege_overtime&&down>=1&&down<4&&Number(c.gmlscrimmage)>=-2&&
        root.gml_Script_s_last_secs_of_half?.(c,ctx.other,20)))){
      return coachKick(c,ctx.other);
    }
    return handled;
  });
  RBC27.modifiers('commentary.before').add(OWNER,function(handled,ctx){
    var c=ctx.cont, stage=Number(c?.gmlcomm_stage);
    if(handled||Number(c?.gmlstate)!==1)return handled;
    var session=practice();
    if(session&&stage!==14&&careerMatch()){
      practiceRep(c,ctx.other,session);
      return true;
    }
    if(stage!==6 && stage!==10)return handled;
    return playKick(c,ctx.other,stage===6?1:2);
  });
  // An off-field possession must use native commentary from the start,
  // including replay-to-next-snap paths that bypass the commentary check.
  RBC27.modifiers('gameplay.simPossession').add(OWNER,function(sim,ctx){
    var pos=position(),cont=ctx.cont;
    if(!pos||!cont)return sim;
    var human=Number(cont.gmlhuman_team),side=Number(cont.gmlpossession),down=Number(cont.gmldown);
    if((human!==0&&human!==1)||(side!==0&&side!==1)||
       !((down>=1&&down<=4)||down===6)||Number(cont.gmlkicking)!==0)return sim;
    if (!careerUnit(pos, cont)) return true;
    if (pos === 'K') {
      // A forced overtime two-point try belongs to the simulated offense.
      var kicker=gameRotation(cont);
      return down!==6 || !!(cont.gmlcollege_overtime && Number(cont.gmlcollege_overtime_round)>=2) ||
        !!(kicker && !getsSnap(cont,kicker));
    }
    var r = gameRotation(cont);
    return r ? !getsSnap(cont, r) : sim;
  });
  RBC27.modifiers('gameplay.simHandoff').add(OWNER,function(){
    if(!careerMatch())return;
    cpu=null;cpuBall=null;cpuStarted=false;padHeld=false;
  });
  RBC27.modifiers('control.localPlayer').add(OWNER,function(allowed,ctx){
    return position()?mine(ctx.player,ctx.cont):allowed;
  });
  RBC27.modifiers('control.receiver').add(OWNER,function(allowed,ctx){
    var pos=position();
    return cpuOffense(pos)?mine(ctx.player,ctx.cont):allowed;
  });
  RBC27.modifiers('route.visible').add(OWNER,function(visible,ctx){
    var pos=position();
    if(cpuOffense(pos))return mine(ctx.inst,RBC27.controller());
    if(isDefense(pos))return false;
    return visible;
  });
  RBC27.modifiers('defense.selectionPlayers').add(OWNER,function(players,ctx){
    if(!isDefense(position()))return players;
    // The candidate list only holds linebackers and defensive backs, so look
    // through the whole defense for the career player (linemen included).
    var field=root.GetWithArray(root.YYASSET_REF(0x6d))||[];
    var own=field.filter(function(p){return p&&!p.gmloffense&&mine(p,ctx.cont);});
    // Keep the normal choices if the player is not out there, so the snap
    // can always be started.
    return own.length?own.slice(0,1):players;
  });
  RBC27.modifiers('gameplay.phase').add(OWNER,function(enabled,ctx){
    var pos=position();if(!pos)return enabled;
    if(ctx.key==='defense')return !!isDefense(pos);
    if(ctx.key==='offense')return !isDefense(pos);
    if(ctx.key==='punt_return')return false;
    return enabled;
  });
  RBC27.modifiers('cpu.playType').add(OWNER,function(play){
    var drill=practice()?.drill;
    return drill?.play&&careerMatch()?drill.play:play;
  });
  RBC27.modifiers('offense.call').add(OWNER,function(call){
    var play=practice()?.drill?.play;
    if(!play||!careerMatch())return call;
    return play==='run'?'run':play==='pass'?'medium':call;
  });

  // CPU quarterback decisions use the existing defense AI in a private
  // offense context. Do not change the real controller's team ownership.
  var cpu=null,cpuBall=null,cpuStarted=false,padHeld=false;
  function receiverOffense(c){
    var pos=position();
    return cpuOffense(pos)&&c&&Number(c.gmlstate)===2&&
      Number(c.gmlpossession)===Number(c.gmlhuman_team)&&Number(c.gmlkicking)===0&&
      ((Number(c.gmldown)>=1&&Number(c.gmldown)<=4)||Number(c.gmldown)===6)&&!c.rbLivePunt;
  }
  function receiverPreference(read,cont){
    if(!receiverOffense(cont)||!read||read.dangerous||!mine(read.player,cont))return 0;
    if(practice()?.drill?.play==='pass')return 100;
    var h=root.global&&root.global.rbCareerHS;
    var life=practice() || (h&&h.stage==='game'?h:C.state());
    var stars=Number(life&&(life.ability||life.stars))||3;
    // A meaningful advantage even as a freshman; a five-star gets a
    // larger edge, not a guaranteed throw. Never change pass eligibility.
    return 10+6*(Math.max(1,Math.min(5,stars))-1);
  }
  RBC27.modifiers('ball.input').add(OWNER,function(handled,ctx){
    var c=RBC27.controller(),b=ctx.ball,D=root.RBDefense;
    if(!receiverOffense(c)||!b||!D){cpu=null;cpuBall=null;cpuStarted=false;padHeld=false;return handled;}
    if(b!==cpuBall){
      cpuBall=b;cpuStarted=false;cpu=Object.create(D);
      cpu.playing=function(cont){return receiverOffense(cont);};
      cpu.controller=c;cpu.liveSnap=true;
      // This private CPU QB belongs only to WR/TE careers. Bias the read
      // ranking after the ordinary open/contested and lane safety filters.
      cpu.passReadScore=function(read,cont){
        var score=D.passReadScore.call(this,read,cont);
        return score+receiverPreference(read,cont);
      };
    }
    var state=Number(b.gmlstate);
    if(b.gmlis_dead)return handled;
    if(!cpuStarted&&[0,1,18].includes(state)){
      // A fresh press is the only way to snap. Never auto-start because a
      // roster instance is missing or because a previous touch is held.
      var x=root.device_mouse_x_to_gui(0),y=root.device_mouse_y_to_gui(0);
      // The screen is wider than 480 on most phones; all of it snaps.
      var wide=Number(root.display_get_gui_width?.())||480;
      var pressed=root.mouse_check_button_pressed(1)&&y>=0&&y<230&&x>=0&&x<=wide;
      if(root.global.gmlgamepad){
        var pad=root.GetWithArray(root.global.gmlgp)[0],held=!!(pad&&Number(pad.gmlaxisl_force)>.2);
        pressed=pressed||(held&&!padHeld);padHeld=held;
      }else padHeld=false;
      pressed=RBC27.modifiers('control.receiverSnap').apply(!!pressed,{cont:c});
      if(pressed&&!root.gml_Script_s_is_paused_or_just_unpaused(b,ctx.other)){
        cpu.startOffense(b,c);cpuStarted=true;c.gmltap_msg='';
      }else c.gmltap_msg='TOUCH TO SNAP';
      return true;
    }
    if(cpuStarted&&state===19&&root.g_pBuiltIn.get_current_time()-cpu.runStart>1300){
      var backs=root.GetWithArray(root.YYASSET_REF(0x6c))||[];
      for(var i=0;i<backs.length;i++)if(backs[i]&&Number(backs[i].gmlposition)===2&&(position()!=='RB'||mine(backs[i],c))){
        root.gml_Script_s_receive_ball(backs[i],c);break;
      }
    }
    if(cpuStarted&&state===2){
      root.gml_Script_s_update_ball_offset(b,ctx.other);
      var oldSerial=cpu.passSerial;
      cpu.updatePassAI(b,c,root.g_pBuiltIn.get_current_time());
      if(cpu.passSerial!==oldSerial&&cpu.passTarget&&mine(cpu.passTarget,c)){
        var map=cpu.passTarget.gmlpmap;
        C.set(map,'stat_career_targets',(Number(C.get(map,'stat_career_targets'))||0)+1);
      }
      return true;
    }
    return handled;
  });
  RBC27.modifiers('control.cpuReceiverOffense').add(OWNER,function(result,ctx){
    if(!cpuStarted||!cpu||!receiverOffense(ctx.cont)||mine(ctx.player,ctx.cont))return result;
    var p=ctx.player,b=ctx.ball;
    if(!p||!p.gmloffense||!b)return result;
    if(cpu.playType==='pass'&&Number(p.gmlposition)===1)cpu.steerRolloutQB(p,ctx.cont,b);
    if(Number(b.gmlstate)===3)cpu.steerReceiver(p);
    if(Number(b.gmlstate)===5&&b.gmlholder==p.id)cpu.steerCarrier(p,ctx.cont,b);
    return result;
  });
  // A career quarterback checks out of the coach's call with Change Play,
  // with the usual allowance for his level. Other positions don't call the
  // play, and a practice drill's play is set by the drill.
  function canAudible(){return !careerMatch()||(!practice()&&position()==='QB');}
  RBC27.modifiers('control.audible').add(OWNER,function(allowed){
    return allowed&&canAudible();
  });
  RBC27.modifiers('control.defenseCalls').add(OWNER,function(allowed){
    return allowed&&!careerMatch();
  });
  // Block both button creation and activation (including controller input).
  RBC27.hook('s_check_skip_time_button',OWNER,function(native){
    return function(){if(careerMatch())return;return native.apply(this,arguments);};
  });
  RBC27.hook('btn_skip_time',OWNER,function(native){
    return function(){if(careerMatch())return;return native.apply(this,arguments);};
  });
  // The Change Play button is a compiled object with cached event pointers.
  // Suppress drawing and destroy it on step for every career position.
  var events={StepNormalEvent:'Step_0',DrawGUI:'Draw_64',DrawGUIEnd:'Draw_75'};
  Object.keys(events).forEach(function(event){
    var key='gml_Object_obj_btn_audible_'+events[event],native=root[key];
    if(typeof native!=='function')return;
    var wrapped=function(inst){
      if(!canAudible()){
        if(event==='StepNormalEvent')root.instance_destroy(inst);
        return;
      }
      return native.apply(this,arguments);
    };
    root[key]=wrapped;
    var objects=root.JSON_game&&root.JSON_game.GMObjects;
    if(Array.isArray(objects))objects.forEach(function(obj){
      if(obj&&obj.pName==='obj_btn_audible')obj[event]=wrapped;
    });
  });
  // Native QB interception/sack simulation must target the real passer,
  // not the player's profile map when the career belongs to a receiver or
  // defender. Native sim pass/TD still credits the receiving roster maps.
  ['s_sim_stat_interception','s_sim_stat_sack','s_sim_stat_pass','s_sim_stat_touchdown','s_sim_stat_run'].forEach(function(script){
    RBC27.hook(script,OWNER,function(native){
      return function(){
        var pos=position(),m=C.master();
        if(!pos&&C.active()){var s=C.state(m);pos=s&&s.position;}
        if(!pos||!m||RBC27.online())return native.apply(this,arguments);
        var self=this,args=arguments,mode=m.gmlqb_mode,c=RBC27.controller();
        var r=gameRotation(c),undo=r&&careerUnit(pos,c)&&!getsSnap(c,r)?selectLineup(c,r,false):null;
        try{
          if(pos==='QB')return native.apply(self,args);
          if(script==='s_sim_stat_pass'||script==='s_sim_stat_touchdown')m.gmlqb_mode=0;
          return C.withNativeQB(function(){return native.apply(self,args);});
        }finally{
          if(undo)undo();
          m.gmlqb_mode=mode;
        }
      };
    });
  });
  var saved = null;
  function syncDefense() {
    var d = root.RBDefense;
    if (!d) return;
    var on = careerMatch();
    // Practice has no kickoff screen, simulated possessions or commentary
    // to acknowledge. Advance only between reps; never start a live snap.
    if(on&&practice()&&!practice().ending){
      var c=RBC27.controller();
      if(c&&Number(c.gmlstate)===1&&!root.global.gmlreplay_do)c.gmlcomm_proceed=true;
    }
    if (on && saved === null) { saved = d.enabled; d.enabled = true; }
    else if (!on && saved !== null) { d.enabled = saved; saved = null; }
  }
  setInterval(function () { try { syncDefense(); } catch (_) {} }, 100);

  RBC27.modifiers('pass.released').add('career', function (result, ctx) {
    try {
      if (!C.active() || C.room() !== ROOM_MATCH || position()!=='QB') return;
      var c = RBC27.controller(), b = ctx.ball;
      if (!c || Number(c.gmlpossession) !== Number(c.gmlhuman_team)) return;
      var s = C.state();
      if (!s || !b || Number(b.gmlstate) !== 3 || !Number.isFinite(Number(b.gmldirec))) return;
      if (Math.random() < L.misthrowChance(s, C.knobs()))
        b.gmldirec = Number(b.gmldirec) + (Math.random() < 0.5 ? -1 : 1) * (1 + Math.random() * 1.6);
    } catch (_) {}
  });

  RBC27.matchEnd.listen(OWNER, {
    after: function () {
      try {
        var m = C.master();
        if (!m || !C.active()) return;
        var s = C.state(m), p = C.qb(m);
        if (!s || !p) return;
        var benched = false;
        try { benched = !!root.gml_Script_s_qb_mode_benched_status(m, m); } catch (_) {}
        var cond = Number(C.get(p, 'condition'));
        if (benched || !(cond >= 0)) return;
        if (Math.random() < L.injuryChance(s, C.knobs(), cond)) {
          var weeks = 1 + Math.floor(Math.random() * (s.hurt > 0 ? 3 : 2));
          C.set(p, 'condition', -weeks);
          C.set(p, 'injury_week', Number(m.gmlweek));
          s.hurt = 0;
          C.save(s, m);
          var W = root.RBC27CareerWeek, E = root.RBC27CareerEvents;
          if (W && E) W.news(m, E.line('injured', W.vars(m, s)) + ' (' + weeks + (weeks === 1 ? ' week)' : ' weeks)'));
        }
      } catch (e) { C.warn('injury', e); }
    }
  });

  // Resolve the career roster map for the existing native player nameplate.
  // The player need not be spawned on the field (e.g. a simulated drive).
  function statMap(c,pos){
    var h=root.global&&root.global.rbCareerHS,session=practice();
    var list=c&&c.gmlteam_roster&&c.gmlteam_roster[Number(c.gmlhuman_team)];
    if(list!=null&&root.ds_exists(list,2)){
      var expected=root.RBC27CareerSenior.positionId(pos);
      for(var i=0;i<root.ds_list_size(list);i++){
        var p=root.ds_list_find_value(list,i);
        if(!C.exists(p)||Number(C.get(p,'position'))!==expected)continue;
        if(session){
          if(trainee(session,p,expected))return p;
        }else if(h&&h.stage==='game'){
          if(Number(C.get(p,'rb_career_hs'))===1||(C.get(p,'fname')===h.fname&&C.get(p,'lname')===h.lname))return p;
        }else if(C.get(p,'rb_career')!=null)return p;
      }
    }
    if(practice() || (h&&h.stage==='game'))return null;
    var p=C.qb();
    return C.exists(p)&&Number(C.get(p,'position'))===root.RBC27CareerSenior.positionId(pos)?p:null;
  }
  // Same small pixel font and top-left baseline as rb_hud_draw_player.
  // Keep the assignment visible even when another player has the ball.
  function drawGoal(c,other,label){
    root.draw_set_font(root.global.gmlfnt_small_flex);
    root.draw_set_halign(0);
    root.draw_set_valign(1);
    root.draw_set_alpha(1);
    root.draw_set_colour(0);
    root.gml_Script_draw_hd_text(c,other,15,24,label);
    root.gml_Script_draw_hd_text(c,other,17,24,label);
    root.gml_Script_draw_hd_text(c,other,16,23,label);
    root.gml_Script_draw_hd_text(c,other,16,25,label);
    root.draw_set_colour(16777215);
    root.gml_Script_draw_hd_text(c,other,16,24,label);
    root.draw_set_valign(0);
  }
  function drawCareerStats(c,other){
    var pos=position();
    if(!pos)return false;
    var session=practice(),goal=session&&root.RBC27CareerPractice?.liveGoal?.(session);
    if(goal){drawGoal(c,other,goal);return true;}
    // Native player maps identify the receiver, rusher or interceptor.
    // Keep your career line between plays, but don't label a teammate's
    // catch or carry with your name and stats.
    var b=root.RBDefense?.ball?.();
    if(b&&Number(b.gmlstate)===5&&Number(b.gmlholder)>0&&typeof root.rb_hud_draw_player==='function'){
      var holder=root.GetWithArray(b.gmlholder)[0];
      if(holder&&!holder.gmldead&&C.exists(holder.gmlpmap)){
        root.rb_hud_draw_player(c,other,holder,false);
        return true;
      }
    }
    var map=statMap(c,pos);
    if(C.exists(map)&&typeof root.rb_hud_draw_player==='function'){
      // The original renderer derives the team outline from gmloffense.
      // A roster-backed view keeps it on your team even during CPU drives.
      root.rb_hud_draw_player(c,other,{gmlpmap:map,
        gmloffense:Number(c.gmlpossession)===Number(c.gmlhuman_team)},false);
    }
    return true;
  }
  // Advanced counters are game-local and belong only to the career map.
  function addStat(map,key,amount){
    C.set(map,'stat_career_'+key,(Number(C.get(map,'stat_career_'+key))||0)+amount);
  }
  RBC27.modifiers('catch.breakup').add(OWNER,function(_,ctx){
    if(isDefense(position())&&mine(ctx.player,ctx.cont))addStat(ctx.player.gmlpmap,'pbu',1);
  });
  RBC27.modifiers('play.resolved').add(OWNER,function(_,ctx){
    var pos=position(),c=ctx.cont,b=ctx.ball,h=ctx.holder;
    if(!pos||!c||!b||!h||!h.gmloffense||![4,6].includes(ctx.state)||
      Number(c.gmlkicking)!==0||Number(c.gmldown)>4||b.rbCareerResolved===c.gmlplay_start)return;
    b.rbCareerResolved=c.gmlplay_start;
    if((pos==='WR'||pos==='TE')&&mine(h,c)&&!c.gmlrunning_play){
      var end=Number(b.gmlxdead),start=Number(b.gmlxreceived),dir=Number(c.gmldrivedir);
      if(Number.isFinite(end)&&Number.isFinite(start)&&(dir===1||dir===-1))
        addStat(h.gmlpmap,'yac',Math.max(0,Math.round((Math.max(300,Math.min(2300,end))-start)*dir/20)));
    }
    if(isDefense(pos)&&ctx.state===6&&Number(c.gmlpossession)!==Number(c.gmlhuman_team)){
      var d=root.RBDefense&&root.RBDefense.selected,plan=c.rbDefenseAssignments;
      if(d&&mine(d,c)&&plan&&plan.bySlot&&plan.bySlot[Number(d.gmlinum)]===h)
        addStat(d.gmlpmap,'td_allowed',1);
    }
  });
  RBC27.hook('s_reset_match_stats',OWNER,function(native){
    return function(){
      var result=native.apply(this,arguments),m=C.master();
      if((C.active()||C.coachPosition?.())&&m){
        var p=C.player(m);
        if(C.exists(p))['targets','pbu','yac','td_allowed'].forEach(function(k){C.set(p,'stat_career_'+k,0);});
      }
      return result;
    };
  });
  // Use the original nameplate renderer, appending the PBU stat only when
  // the displayed roster map is the career defender.
  var D=root.RBDefense,format=D&&D.formatHudStats;
  if(typeof format==='function')D.formatHudStats=function(map){
    var label=format.apply(this,arguments),pos=position(),c=RBC27.controller();
    if(isDefense(pos)&&map===statMap(c,pos)){
      if((pos==='LB'||pos==='DL')&&!/SACK/.test(label))label+=' '+(Number(C.get(map,'stat_sacks'))||0)+' SACKS';
      label+=' '+(Number(C.get(map,'stat_career_pbu'))||0)+' PBU';
    }
    return label;
  };
  function coachKick(c,other){
    var stage=c.gmlcomm_stage;
    root.gml_Script_s_go_for_it_or_not(c,other);
    var choice=Number(c.gmlcomm_stage);c.gmlcomm_stage=stage;
    if(choice===5)root.gml_Script_s_action_result(c,other,5);
    else if(choice===6){
      if(!playKick(c,other,1))root.gml_Script_s_action_result(c,other,10);
    }else return false;
    return true;
  }
  // The coach makes choices; no popup is created. Native action paths
  // still perform the punt, field goal or conversion.
  RBC27.modifiers('message.choiceHandled').add(OWNER,function(handled,ctx){
    if(handled||!careerMatch())return handled;
    var c=RBC27.controller();if(!c)return;
    var l=ctx.left,r=ctx.right;
    // Engine callback IDs are top-level const declarations, not window props.
    var callbacks={
      kgml_Script_btn_response_kick_no:typeof kgml_Script_btn_response_kick_no==='undefined'?100999:kgml_Script_btn_response_kick_no,
      kgml_Script_btn_response_punt_yes:typeof kgml_Script_btn_response_punt_yes==='undefined'?101001:kgml_Script_btn_response_punt_yes,
      kgml_Script_btn_response_fg_yes:typeof kgml_Script_btn_response_fg_yes==='undefined'?101003:kgml_Script_btn_response_fg_yes,
      kgml_Script_btn_response_1pt:typeof kgml_Script_btn_response_1pt==='undefined'?101005:kgml_Script_btn_response_1pt,
      kgml_Script_btn_response_2pt:typeof kgml_Script_btn_response_2pt==='undefined'?101007:kgml_Script_btn_response_2pt
    };
    function matches(v,key){return v===callbacks[key];}
    if(matches(l,'kgml_Script_btn_response_kick_no')&&
       (matches(r,'kgml_Script_btn_response_punt_yes')||matches(r,'kgml_Script_btn_response_fg_yes'))){
      // The beforeSnap hook has already resolved the coach's decision.
      // Reaching this prompt means he chose to keep the offense out.
      return true;
    }
    if(matches(l,'kgml_Script_btn_response_1pt')&&matches(r,'kgml_Script_btn_response_2pt')){
      if(playKick(c,ctx.other,2))return true;
      c.gmlcomm_stage=10;c.gmlstate=1;c.gmlcomm_proceed=true;
      if(D){D.waitingForSelection=false;D.liveSnap=false;}
      return true;
    }
    if(matches(l,'kgml_Script_btn_response_fg_yes')&&matches(r,'kgml_Script_btn_response_2pt')){
      // In college overtime take the offensive possession, rather than
      // asking the player whether to kick immediately.
      return true;
    }
  });
  var nativeIndicator=root.rb_draw_scoreboard_player_indicator;
  if(typeof nativeIndicator==='function')root.rb_draw_scoreboard_player_indicator=function(c,other){
    if(drawCareerStats(c,other))return;
    return nativeIndicator.apply(this,arguments);
  };
  // Original RB scorebug has a separate legacy ball-holder label. Preserve
  // its score/time/downs but suppress only that name while rendering the
  // same original RBC27 nameplate used by all other scorebug styles.
  RBC27.hook('s_draw_scoreboard',OWNER,function(native){
    return function(c,other){
      var career=careerMatch();
      if(career&&practice()){drawCareerStats(c,other);return;}
      if(!career && !RBC27.modifiers('scoreboard.playerIndicator').apply(false,{cont:c}))
        return native.apply(this,arguments);
      var changed=[],balls=root.global&&root.global.gmlmaster_ball;
      if(balls!=null){
        var all=root.GetWithArray(balls)||[];
        Object.keys(all).forEach(function(k){
          var b=all[k],ref=b&&b.gmlholder;
          if(ref==null||Number(ref)<=0)return;
          var holders=root.GetWithArray(ref)||[];
          Object.keys(holders).forEach(function(id){
            var p=holders[id];
            if(p&&p.gmlpos_name){changed.push([p,p.gmlpos_name]);p.gmlpos_name='';}
          });
        });
      }
      var result;
      try{result=native.apply(this,arguments);}
      finally{changed.forEach(function(pair){pair[0].gmlpos_name=pair[1];});}
      if(career)drawCareerStats(c,other);
      else root.rb_draw_scoreboard_player_indicator(c,other);
      return result;
    };
  });
  root.RBC27CareerMatchday = {owner: OWNER, careerMatch: careerMatch, position:position,mine:mine,receiverPreference:receiverPreference,statMap:statMap,playedSnaps:function(c){return rotations.get(c)?.snaps;},defenseSimmed: function () { return saved !== null && !isDefense(position()); }};
})(typeof window !== 'undefined' ? window : globalThis);
