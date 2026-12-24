/* RBC27 independent live/sim phases (saved alongside existing game options).
 * Extend the native RBC27 options menu without rewriting RetroBowl.js and
 * without changing existing dynasty save or kickoff return data.
 * Split out of html5game/v2/special-teams-ai.js (Dec 2026 cleanup); code unchanged.
 */
(function(root) {
  'use strict';
  if(!root || root.__rbc27PhaseToggles || !root.RBDefense)return;
  root.__rbc27PhaseToggles=true;
  // Never honor old saved rb_phase_kickoff values.
  var defaults={punt_return:true,defense:true,offense:true};
  var keys=Object.keys(defaults);
  var MASTER=0x62;
  function firstMaster() {
    if(!root.GetWithArray||!root.YYASSET_REF)return null;
    try {
      var list=root.GetWithArray(root.YYASSET_REF(MASTER));
      if(Array.isArray(list))return list[0]||null;
      for(var id in list)if(Object.prototype.hasOwnProperty.call(list,id)&&
         list[id]&&list[id].gmlmap_options!=null)return list[id];
    }catch(_){}
    return null;
  }
  function setting(key) {
    var raw=rawSetting(key);
    return root.RBC27.online()?raw:root.RBC27.modifiers('gameplay.phase').apply(raw,{key:key});
  }
  function rawSetting(key) {
    if(key==='punt')return false;
    if(key==='punt_return'&&root.RBC27.online())return false;
    if(!Object.prototype.hasOwnProperty.call(defaults,key))return false;
    // Online H/H is two human players regardless of either device's career
    // settings. These are transient effective values, not saved option writes.
    // No online kickoff controls: kickoffs are handled by native sim instead.
    if(root.RBC27.online() &&
       (key==='offense'||key==='defense'))
      return true;
    var m=firstMaster(),map=m&&m.gmlmap_options;
    if(map!==undefined&&map!==null&&map!==-1 &&
       root.ds_map_exists&&root.ds_map_find_value) {
      try {
        if(root.ds_map_exists(map,'rb_phase_'+key))
          return !!Number(root.ds_map_find_value(map,'rb_phase_'+key));
      }catch(_){}
    }
    return defaults[key];
  }
  root.rb_phase_enabled=setting;
  function setPhase(key,enable,other) {
    if(!Object.prototype.hasOwnProperty.call(defaults,key))return false;
    var m=firstMaster(),map=m&&m.gmlmap_options;
    if(map===undefined||map===null||map===-1||
       !root.ds_map_set)return false;
    try {
      root.ds_map_set(map,'rb_phase_'+key,enable?1:0);
      if(root.gml_Script_s_save_options)
        root.gml_Script_s_save_options(m,other);
      return true;
    }catch(e) {
      console.warn('[RBC27 phases] Unable to save '+key,e);
      return false;
    }
  }

  // Passing controls are a local saved preference, independent of phase toggles.
  function passingStyle() {
    var m=firstMaster(),map=m&&m.gmlmap_options;
    try {
      if(map!=null&&map!==-1&&root.ds_map_exists(map,'rb_passing_style'))
        return Number(root.ds_map_find_value(map,'rb_passing_style'))===1?'new':'original';
    }catch(_){}
    return 'original';
  }
  root.rb_passing_style=passingStyle;
  function togglePassingStyle(other) {
    var m=firstMaster(),map=m&&m.gmlmap_options;
    if(map==null||map===-1)return;
    try {
      root.ds_map_set(map,'rb_passing_style',passingStyle()==='new'?0:1);
      if(root.gml_Script_s_save_options)root.gml_Script_s_save_options(m,other);
    }catch(e){console.warn('[RBC27 passing] Unable to save preference',e);}
  }

  // Native menu page 2 is RBC27 Options; reuse normal stock text buttons.
  // Original page 1 button locations and callbacks are restored on exit.
  // Page 2: native buttons for Punt Return, Punt, Defense and User Offense.
  // The other column begins with Scorebug; all positions are in game pixels
  // (480-wide room). Keep labels right-aligned just LEFT of their buttons.
  // Two columns on the same grid as the GAME DAY page (settings.js).
  var buttons=[
    {key:'punt_return',name:'PUNT RETURN',btn:100298,label:100307,x:150,y:56},
    {key:'defense',name:'DEFENSE',btn:100303,label:100312,x:150,y:96},
    {key:'offense',name:'USER OFFENSE',btn:100301,label:100310,x:372,y:56},
    {key:'passing',name:'PASSING',btn:100293,label:100309,x:372,y:96}
  ];
  var original=Object.create(null);
  function obj(id) {
    if(!root.yyInst)return null;
    try{return root.yyInst(null,null,id)||null;}catch(_){return null;}
  }
  function snapshot() {
    buttons.forEach(function(pair){
      [pair.btn,pair.label].forEach(function(id){
        var o=obj(id);
        if(!o)return;
        original[id]={x:o.x,y:o.y,visible:o.visible,active:o.gmlactive,
          text:o.gmltext,action:o.gmlonClickAction,
          drawBox:o.gmldraw_box,align:o.gmlhalign};
      });
    });
  }
  function restore() {
    buttons.forEach(function(pair){
      [pair.btn,pair.label].forEach(function(id){
        var o=obj(id),s=original[id];
        if(!o||!s)return;
        o.x=s.x;o.y=s.y;o.gmltext=s.text;
        o.gmlonClickAction=s.action;o.gmldraw_box=s.drawBox;
        o.gmlhalign=s.align;
      });
    });
  }
  // PERFORMANCE (was LOW POWER MODE) lives on the GAME DAY options page now (settings.js).
  function render() {
    if(root.rb_options_page!==1||!root.rb_options_ready)return;
    [100297,100308].forEach(function(id){var item=obj(id);if(item){item.visible=false;item.gmlactive=false;}});
    buttons.forEach(function(pair){
      var b=obj(pair.btn),l=obj(pair.label);
      if(!b||!l)return;
      b.visible=true;b.gmlactive=true;
      b.x=pair.x;b.y=pair.y;
      b.gmltext=pair.key==='passing'?(passingStyle()==='new'?'NEW':'ORIGINAL'):(setting(pair.key)?'ON':'OFF');
      if(!pair.action)pair.action=function(_inst,_other){
        if(pair.key==='passing')togglePassingStyle(_other);
        else setPhase(pair.key,!setting(pair.key),_other);
        render();
      };
      b.gmlonClickAction=pair.action;
      l.visible=true;l.gmlactive=true;
      l.x=pair.x-2;l.y=pair.y+16;
      l.gmldraw_box=false;l.gmlhalign=2;l.gmltext=pair.name;
    });
  }
  var oldApply=root.rb_options_apply_page;
  if(typeof oldApply==='function')
    root.rb_options_apply_page=function(){
      var result=oldApply.apply(this,arguments);
      render();
      return result;
    };
  var oldChange=root.rb_options_change;
  if(typeof oldChange==='function')
    root.rb_options_change=function(delta){
      var before=root.rb_options_page;
      var after=Math.max(0,Math.min(2,before+delta));
      if(before===0&&after!==0)snapshot();
      if(before===1&&after!==1)restore();
      return oldChange.apply(this,arguments);
    };
  // The GameMaker runner caches obj_options.StepNormalEvent. Keep the
  // native controls visible on page 2 after each original room Step.
  var oldOptionsStep=root.gml_Object_obj_options_Step_0;
  if(typeof oldOptionsStep==='function') {
    root.gml_Object_obj_options_Step_0=function(inst,other) {
      var result=oldOptionsStep.apply(this,arguments);
      render();
      return result;
    };
    if(root.JSON_game && Array.isArray(root.JSON_game.GMObjects))
      root.JSON_game.GMObjects.forEach(function(obj){
        if(obj && obj.pName==='obj_options')
          obj.StepNormalEvent=root.gml_Object_obj_options_Step_0;
      });
  }

  // USER OFFENSE OFF uses native commentary Quick Sim for all user drives,
  // including player stats, scoring and turnovers. Never mutate the global
  // quick sim option, so CPU possessions retain their own behavior.
  function autoSimHumanDrive(cont) {
    // Never turn a human-owned online possession into an offline Quick Sim
    // commentary cycle. The host's real native play is the only authority.
    if(root.RBC27.online())return false;
    if(!cont || setting('offense'))return false;
    var human=Number(cont.gmlhuman_team),side=Number(cont.gmlpossession),
      down=Number(cont.gmldown);
    if((human!==0&&human!==1)||side!==human ||
       !((down>=1&&down<=4)||down===6))return false;
    var m=firstMaster();
    return !(m&&m.gmlgamepractice);
  }
  // The career module can request simulation for either possession, including
  // high-school exhibition games where the native engine treats both sides
  // as human. Do not change ordinary exhibition or online possession rules.
  function careerSim(cont) {
    return !!(cont&&!root.RBC27.online()&&
      root.RBC27.modifiers('gameplay.simPossession').apply(false,{cont:cont}));
  }
  function simPossession(cont) {
    return autoSimHumanDrive(cont)||careerSim(cont);
  }
  function hasLiveObjects() {
    try {
      var players=root.GetWithArray(root.YYASSET_REF(0x6b))||[];
      var ball=root.global&&root.global.gmlmaster_ball;
      var balls=ball==null||ball===-4?[]:root.GetWithArray(ball)||[];
      return Object.keys(players).length>0||Object.keys(balls).length>0;
    }catch(_){return false;}
  }
  // Commentary is a different engine state, not a frozen live snap.
  // Destroy the whole native formation (including its shadows, ball and
  // route/control objects), not just hide sprites. Never touch roster maps,
  // scoring latches, clock or the next commentary stage.
  function clearSimFormation(cont,other) {
    if(hasLiveObjects()&&typeof root.gml_Script_s_destroy_match_objects==='function')
      root.gml_Script_s_destroy_match_objects(cont,other);
    defense.waitingForSelection=false;
    defense.liveSnap=false;
    defense.players=[];
    defense.selected=null;
    defense.validatedGoalLine=false;
    cont.gmltap_msg='';
    if(root.global)root.global.gmlreplay_do=false;
    root.RBC27.modifiers('gameplay.simHandoff').apply(false,{cont:cont});
  }
  function cleanupCommentary(cont,other) {
    if(!cont||Number(cont.gmlstate)!==1||root.RBC27.online())return;
    // In a career every commentary segment is off the field, even if
    // the next possession will be played by the career player.
    if(simSpecialTeams(cont)||simPossession(cont))clearSimFormation(cont,other);
  }
  function rebindScript(original,replacement) {
    var scripts=root.JSON_game&&root.JSON_game.Scripts;
    if(!Array.isArray(scripts))return;
    for(var i=0;i<scripts.length;i++)
      if(scripts[i]===original)scripts[i]=replacement;
  }
  function simSpecialTeams(cont) {
    return !root.RBC27.online()&&root.RBC27.modifiers&&
      root.RBC27.modifiers('gameplay.simSpecialTeams').apply(false,{cont:cont});
  }
  // A career simulates special teams, including the CPU's post-TD try.
  // Use team identity instead of the current down: stage 16 can be reached
  // after a simulated touchdown with a stale scrimmage down.
  function simCpuTwoPoint(cont) {
    if(!cont||!simSpecialTeams(cont))return false;
    var human=Number(cont.gmlhuman_team),side=Number(cont.gmlpossession);
    return (human===0||human===1)&&(side===0||side===1)&&side!==human;
  }
  var forceSimKickoff=0;
  var simulateKickoff=root.RBC27.modifiers('gameplay.simKickoff');
  var originalSimmingAction=root.gml_Script_s_simming_action;
  if(typeof originalSimmingAction==='function') {
    root.gml_Script_s_simming_action=function(cont,other) {
      // Keep native kickoff-return simulation isolated to the kickoff call.
      if(forceSimKickoff>0)return true;
      if(simCpuTwoPoint(cont)&&Number(cont.gmlstate)===1&&
        [15,16].includes(Number(cont.gmlcomm_stage)))return true;
      if(cont&&simSpecialTeams(cont)&&(Number(cont.gmlkicking)>0||Number(cont.gmldown)===99||
        (Number(cont.gmlstate)===1&&[1,5,6,7,10,11,25,26,27,28,29].includes(Number(cont.gmlcomm_stage)))))return true;
      // Replay-end turnover callbacks may leave replay_do true after the
      // controller has returned to commentary state 1. Only actual REPLAY
      // state 3 should prevent native simulation, not the stale flag.
      if(simPossession(cont) &&
         (Number(cont.gmlstate)===1 ||
          (Number(cont.gmlstate)===2 &&
           !(root.global&&root.global.gmlreplay_do))))return true;
      return originalSimmingAction.apply(this,arguments);
    };
    rebindScript(originalSimmingAction,root.gml_Script_s_simming_action);
  }

  // USER OFFENSE OFF must simulate kick returns too. Native s_kick_off
  // otherwise enables a live return through op_kickoffs/exh_op_kickoffs.
  // Leave all saved options untouched and scope the sim flag to this call.
  var originalKickOffForPhases=root.gml_Script_s_kick_off;
  if(typeof originalKickOffForPhases==='function') {
    root.gml_Script_s_kick_off=function(cont,other) {
      if(!cont||(setting('offense')&&!simSpecialTeams(cont)&&!simulateKickoff.apply(false,{cont:cont})))
        return originalKickOffForPhases.apply(this,arguments);
      forceSimKickoff++;
      try {return originalKickOffForPhases.apply(this,arguments);}
      finally {forceSimKickoff--;}
    };
    rebindScript(originalKickOffForPhases,root.gml_Script_s_kick_off);
  }

  // Keep the native pre-snap change-call buttons available on human fourth
  // downs in field-goal territory, even when no timeouts are left.
  var fourthSetup = null, fourthChange = null;
  function humanFourth(c) {
    var m = firstMaster();
    return !!(c && m && !m.gmlqb_mode && !m.gmlgamepractice && !root.RBC27.online() &&
      Number(c.gmldown) === 4 && Number(c.gmlscrimmage) > 0 && !root.RBDefense.opponent(c));
  }
  function withFourthSetup(native, self, args, c) {
    var allow = root.RBC27.modifiers('control.kickChoice').apply(true, {cont:c});
    if (allow && !humanFourth(c)) return native.apply(self, args);
    var previous = fourthSetup;
    fourthSetup = allow;
    try { return native.apply(self, args); }
    finally { fourthSetup = previous; }
  }
  var allowStopClock=root.RBC27.modifiers('control.stopClock');
  root.RBC27.hook('s_count_timeouts', 'gameplay/phases', function (native) {
    return function (inst) {
      // Limit change-call suppression to formation setup, leaving the
      // scoreboard's timeout count and stop-clock control intact.
      if (fourthSetup === false) return 0;
      // The ball checks this to create STOP CLOCK. Leave the HUD's counts intact.
      if (inst && inst.gmlholder && !allowStopClock.apply(true, {ball:inst})) return 0;
      return fourthSetup ? 1 : native.apply(this, arguments);
    };
  });
  root.RBC27.hook('s_set_up_fieldgoal', 'gameplay/phases', function (native) {
    return function (c, other, attempt) {
      var k = root.RBC27.controller() || c;
      if (root.RBC27.modifiers('gameplay.simKickAttempt').apply(false, {cont:k,attempt:Number(attempt)})) {
        // Same action codes as native QB mode, before any live ball, kicker
        // or attempt count is created. Commentary owns the scoring roll.
        return root.gml_Script_s_action_result(k,other,Number(attempt) === 2 ? 11 : 10);
      }
      if (Number(attempt) === 2) {
        restoreReturnTry(k);
        // No live extra point for a simulated offense (see simulateTry).
        // A try still waiting is simulated; one already played is left be.
        if (k && Number(k.gmldown) === 6 && Number(k.gmlpossession) === Number(k.gmlhuman_team) && simPossession(k)) {
          if (Number(k.gmlstate) === 2) simulateTry(k, other);
          return;
        }
      }
      return withFourthSetup(native, this, arguments, k);
    };
  });
  root.RBC27.hook('s_update_timeouts', 'gameplay/phases', function (native) {
    return function (c, other, delta) {
      if (fourthChange === c && Number(delta) === -1) return;
      return native.apply(this, arguments);
    };
  });
  ['btn_match_goforit', 'btn_match_kick'].forEach(function (name) {
    root.RBC27.hook(name, 'gameplay/phases', function (native) {
      return function () {
        var c = root.RBC27.controller();
        if (!root.RBC27.modifiers('control.kickChoice').apply(true, {cont:c})) return;
        if (!humanFourth(c)) return native.apply(this, arguments);
        var kick = Number(c.gmlkicking) === 1;
        var ball = root.RBDefense.ball();
        if (Number(c.gmlstate) !== 2 || !ball || Number(ball.gmlstate) !== 0 ||
            kick !== (name === 'btn_match_goforit')) return;
        // FG setup counts a kick before it is taken. Back out that count
        // when changing the call back to a scrimmage play.
        if (kick) c.gmlkicks = Math.max(0, (Number(c.gmlkicks) || 0) - 1);
        fourthChange = c;
        try { return native.apply(this, arguments); }
        finally { fourthChange = null; }
      };
    });
  });

  // Live kickoff returns and interceptions can end a replay by calling
  // s_set_up_play DIRECTLY. That function spawns 22 players and a live ball,
  // bypassing the commentary's sim check entirely. Redirect the handoff
  // before spawning anything; keep the existing team and exact field spot.
  var originalSetUpPlay=root.gml_Script_s_set_up_play;
  if(typeof originalSetUpPlay==='function') {
    root.gml_Script_s_set_up_play=function(cont,other,force) {
      restoreReturnTry(cont);
      // A new snap ends any kick. The native setup clears this too late
      // for the checks below, which would leave the offense live.
      if(cont)cont.gmlkicking=0;
      if (root.RBC27.modifiers('gameplay.beforeSnap').apply(false,{cont:cont,other:other,force:force})) return;
      var cpuTry=simCpuTwoPoint(cont)&&Number(cont.gmldown)===6&&Number(cont.gmlkicking)===0;
      if((!simPossession(cont)&&!cpuTry) ||
         (Number(cont.gmlstate)!==1&&Number(cont.gmlstate)!==2)) {
        var restore = root.RBC27.modifiers('gameplay.snapLineup').apply(null,{cont:cont});
        try { return withFourthSetup(originalSetUpPlay,this,arguments,cont); }
        finally { if (typeof restore === 'function') restore(); }
      }
      clearSimFormation(cont,other);
      if(cpuTry)cont.rbCpuTwoPointLive=false;
      // Stage 2 = possession commentary; stage 16 = simulated two-point try.
      // Preserve down, yardage, possession, score and replay result.
      if(Number(cont.gmldown)===1)cont.gmlphase=0;
      cont.gmlstate=1;
      cont.gmlcomm_stage=Number(cont.gmldown)===6?16:2;
      cont.gmlcomm_proceed=true;
      cont.gmltap_msg='';
      cont.gmlkicking=0;
      if(cont.alarm&&cont.alarm.length)cont.alarm[0]=0;
      if(root.global)root.global.gmlreplay_do=false;
      return;
    };
    if (root.RBC27 && root.RBC27.layer) root.RBC27.layer('s_set_up_play', 'gameplay/phases', originalSetUpPlay);
    rebindScript(originalSetUpPlay,root.gml_Script_s_set_up_play);
  }

  // An intercepted pass can finish through action_result rather than the
  // next set_up_play. Clear the now-stale replay flag only AFTER replay ends.
  var originalEndReplay=root.gml_Script_s_end_replay;
  if(typeof originalEndReplay==='function') {
    root.gml_Script_s_end_replay=function(cont,other) {
      var result=originalEndReplay.apply(this,arguments);
      cleanupCommentary(cont,other);
      return result;
    };
    rebindScript(originalEndReplay,root.gml_Script_s_end_replay);
  }

  // Don't merely disable input on CPU offense: use the stock simulated
  // commentary/drive logic by making the opponent ineligible for live defense.
  var defense=root.RBDefense;
  // Keep CPU opponent identification intact even when live defense is
  // disabled: it is also needed to suppress human FG/punt decision dialogs.
  // Only LIVE eligibility changes; native commentary handles simulated plays.
  var oldEligible=defense.eligible;
  if(typeof oldEligible==='function')
    defense.eligible=function(cont) {
      // The player steps ask this many times per tick. Rule out ordinary
      // non-defense downs before reading options and career modifiers.
      var tryPlay=cont&&Number(cont.gmldown)===6&&cont.rbCpuTwoPointLive;
      if(!tryPlay&&!oldEligible.apply(this,arguments))return false;
      if(!setting('defense'))return false;
      if(cont&&(Number(cont.gmlkicking)>0||Number(cont.gmldown)===99)&&simSpecialTeams(cont))return false;
      return tryPlay ? !simCpuTwoPoint(cont)&&this.opponent(cont) : true;
    };
  var previousFourth=defense.decideFourth;
  if(typeof previousFourth==='function')
    defense.decideFourth=function(cont,other) {
      var result=previousFourth.apply(this,arguments);
      if(!setting('defense') && cont &&
         Number(cont.gmldown)===4 && cont.gmlgoforit===true &&
         this.opponent(cont)) {
        // The CPU can still choose to go for it, but resolve that choice
        // through the engine's simulated stage-4 drive.
        cont.gmlcomm_stage=4;cont.gmlstate=1;
        cont.gmlcomm_proceed=true;
        clearSimFormation(cont,other);
        return false;
      }
      return result;
    };

  // A live CPU try is one untimed down, independent of the ordinary drive
  // down counter. Preserve its identity through replay/turnover callbacks.
  function beginCpuTwoPoint(cont) {
    cont.rbCpuTwoPointLive=true;
    cont.gmldown=6;
    cont.gmlkicking=0;
    cont.gmlstate=2;
    cont.gmlcomm_proceed=false;
    if(cont.alarm&&cont.alarm.length)cont.alarm[0]=0;
    if(root.global)root.global.gmlreplay_do=false;
    defense.liveSnap=false;
    defense.waitingForSelection=false;
    defense.validatedGoalLine=false;
  }

  // Stock update_commentary stage 16 simulates the CPU two-point try (stage
  // 15 sets the announcement). Redirect only CPU tries with defense enabled.
  var oldCommentary=root.gml_Script_s_update_commentary;
  if(typeof oldCommentary==='function')
    root.gml_Script_s_update_commentary=function(cont,other) {
      if (restoreReturnTry(cont)) {
        // A stale drive or automatic PAT stage cannot advance a live try.
        // Setup can send the human's two-point play to Quick Sim explicitly.
        if (Number(cont.gmlcomm_stage) === 16 && simPossession(cont)) {
          var simResult = oldCommentary.apply(this, arguments);
          if ([1, 17].includes(Number(cont.gmlcomm_stage))) cont.rbReturnTryTeam = null;
          return simResult;
        }
        cont.gmlstate = 2;
        cont.gmlcomm_proceed = false;
        return;
      }
      cleanupCommentary(cont,other);
      if(cont&&Number(cont.gmlcomm_stage)===16&&Number(cont.gmlstate)===1&&simCpuTwoPoint(cont))
        cont.rbCpuTwoPointLive=false;
      if(cont&&Number(cont.gmlcomm_stage)===16&&
         Number(cont.gmlpossession)!==Number(cont.gmlhuman_team) &&
         !simCpuTwoPoint(cont) &&
         setting('defense') && defense.opponent(cont) &&
         !cont.rbCpuTwoPointLive && Number(cont.gmlstate)===1) {
        beginCpuTwoPoint(cont);
        // Mirror the native human two-point commentary preamble, without
        // allowing the CPU's random conversion result to run first.
        cont.gmllast_stage=cont.gmlcomm_stage;
        cont.gmltap_msg='';
        if(cont.alarm && cont.alarm.length>1)cont.alarm[1]=100;
        if(typeof defense.debug==='function')
          defense.debug('CPU two-point attempt: live user defense');
        return;
      }
      var result=oldCommentary.apply(this,arguments);
      cleanupCommentary(cont,other);
      return result;
    };
  // The CPU coach owns this script (cpu-brain.js, loaded later); this is
  // a different rule at the same moment, so register it as a layer.
  if(typeof oldCommentary==='function'&&root.RBC27&&root.RBC27.layer)
    root.RBC27.layer('s_update_commentary','gameplay/phases',oldCommentary);
  // College overtime has a separate CPU touchdown handler which previously
  // auto-awarded the conversion. From round 2 onward the CPU attempts two:
  // hand that snap to live defense instead of rolling a random conversion.
  // The stock down-6 action_result still awards exactly 2 on success and
  // advances the native overtime coordinator on either result.
  var oldCpuOtConversion=defense.finishCpuOvertimeConversion;
  if(typeof oldCpuOtConversion==='function')
    defense.finishCpuOvertimeConversion=function(cont,other) {
      if(setting('defense')&&cont&&cont.gmlcollege_overtime &&
         !simCpuTwoPoint(cont)&&Number(cont.gmlcollege_overtime_round)>=2&&this.opponent(cont)) {
        if(cont.rbOtCpuTdHandled)return true;
        cont.rbOtCpuTdHandled=true;
        beginCpuTwoPoint(cont);
        return true;
      }
      return oldCpuOtConversion.apply(this,arguments);
    };

  // Goal line on a live CPU try. RBDefense.enforceLiveTouchdown scores a
  // carrier the moment he crosses the line, but only on downs 1-4. On the
  // try (down 6) two things went wrong without it:
  // - CPU carrier: the native check needs the ball strictly past the line
  //   AND the carrier facing forward on that frame, and at down 6 a carrier
  //   downed or pushed out in the end zone ends the try as a miss. So a
  //   receiver who caught it in the end zone facing the QB and was tackled
  //   right away, or a runner who crossed sideways, scored nothing.
  // - Your defender returning a pick or fumble the length of the field:
  //   correctFalseTouchdown only accepts a defensive score on downs 1-4, so
  //   it turned the return into a ball-down (a "safety", then a miss).
  // Mark the real crossing so both reach the native down-6 action_result,
  // which owns the points (+2 to whoever scored). Nothing is added here.
  function tryCarrierCrossed(cont,ball,runner) {
    if(runner.gmloffense)return defense.crossedGoalLine(cont,ball,runner);
    var by=Number(runner.y),bx=Number(runner.x),ballX=Number(ball.x);
    if(!Number.isFinite(by)||by<132||by>468||
       !Number.isFinite(bx)||!Number.isFinite(ballX))return false;
    // The try is snapped at the offense's 3, so the scrimmage side says
    // which way the offense attacks; the defense returns the other way.
    var offenseRight=Number(cont.gmlx_scrim)>1300;
    return offenseRight?Math.min(bx,ballX)<=300:Math.max(bx,ballX)>=2300;
  }
  var oldEnforceTd=defense.enforceLiveTouchdown;
  if(typeof oldEnforceTd==='function')
    defense.enforceLiveTouchdown=function(ball,cont) {
      if(!cont||!cont.rbCpuTwoPointLive||Number(cont.gmldown)!==6)
        return oldEnforceTd.apply(this,arguments);
      if(!ball||!this.playing(cont)||!this.liveSnap||
         Number(cont.gmlkicking)!==0||Number(ball.gmlstate)===6)return false;
      if(!ball.gmlholder||ball.gmlholder===-4)return false;
      var holders=root.GetWithArray(ball.gmlholder);
      var runner=holders&&holders[0];
      if(!runner||runner.gmldead||!tryCarrierCrossed(cont,ball,runner))
        return false;
      this.validatedGoalLine=true;
      ball.gmlstate=6;
      cont.gmly_down=Number(runner.y);
      cont.gmltd_time=root.g_pBuiltIn.get_current_time();
      cont.gmlscored_by=runner.gmloffense?cont.gmlpossession:cont.gmlhuman_team;
      if(typeof defense.debug==='function')
        defense.debug('GOAL LINE: two-point try scored by '+
          (runner.gmloffense?'CPU':'defense')+' at x='+Math.round(Number(ball.x)));
      return true;
    };

  // Normal alarm/replay handling can change down 6 to 7 (incomplete,
  // tackle) or 1 (touchback/first down), and replay result 0 then attempts
  // to set up another scrimmage play. A try must end instead.
  // Native ACTION_RESULT 4 is a missed try at down 6; 1 is a successful
  // try and 2 is a defensive return. Never add or synthesize points here.
  function normalizeTryResult(action) {
    return Number(action)===1?1:Number(action)===2?2:4;
  }
  var oldTryReplay=root.gml_Script_s_start_replay;
  if(typeof oldTryReplay==='function') {
    root.gml_Script_s_start_replay=function(cont,other,action) {
      if (restoreReturnTry(cont)) {
        var result = Number(cont.gmlkicking) === 2 ? action : normalizeTryResult(action);
        return oldTryReplay.call(this, cont, other, result);
      }
      if(!cont||!cont.rbCpuTwoPointLive)
        return oldTryReplay.apply(this,arguments);
      cont.gmldown=6;
      cont.gmlkicking=0;
      return oldTryReplay.call(this,cont,other,normalizeTryResult(action));
    };
    if (root.RBC27 && root.RBC27.layer) root.RBC27.layer('s_start_replay', 'gameplay/phases', oldTryReplay);
    rebindScript(oldTryReplay,root.gml_Script_s_start_replay);
  }
  function humanReturnTry(c) {
    var m = firstMaster();
    return c && m && !m.gmlqb_mode && !m.gmlgamepractice && !c.gmlcollege_overtime &&
      !root.RBC27.bothHuman() && !root.RBC27.online();
  }
  function restoreReturnTry(c) {
    if (!c || c.rbReturnTryTeam == null) return false;
    c.gmlpossession = c.rbReturnTryTeam;
    c.gmldown = 6;
    if (typeof defense.syncBothDirection === 'function') defense.syncBothDirection(c);
    return true;
  }
  function beginReturnTry(c) {
    // Save the touchdown team across formation setup, replay, and scoring.
    // gmlscored_by is a display field and is cleared by both try formations.
    c.rbReturnTryTeam = Number(c.gmlhuman_team);
    restoreReturnTry(c);
    c.gmlkicking = 0;
    c.gmlstate = 2;
    c.gmlcomm_proceed = false;
    if (c.alarm && c.alarm.length > 1) c.alarm[1] = 0;
    if (c.alarm && c.alarm.length) c.alarm[0] = 0;
    if (root.global) root.global.gmlreplay_do = false;
  }
  // Your touchdown when your offense is simulated (USER OFFENSE off, a
  // coordinator start as DC, a career player on defense): a pick-six,
  // fumble return or punt return. The try belongs to the simulated offense,
  // so there is no 1/2 choice and no live kick. Native COMM_STAGE_PAT_CHOOSE
  // (10) picks the extra point or two from the score, the same call it makes
  // after a simulated touchdown, and simulates it (stage 11 kick, stage 15/16
  // two-point try). Before this, the choice stayed on screen while the
  // controller's next step had already simulated a two-point try, and EXTRA
  // POINT then built a live kick for a simulated possession: a softlock.
  function simulatedTry(c) {
    var human = c && Number(c.gmlhuman_team);
    if ((human !== 0 && human !== 1) || !humanReturnTry(c)) return false;
    c.gmlpossession = human;
    c.gmldown = 6;
    return simPossession(c);
  }
  function simulateTry(c, other) {
    try { root.gml_Script_s_msg_clear(c, other); } catch (_) {}
    c.rbReturnTryTeam = null;
    clearSimFormation(c, other);
    c.gmlkicking = 0;
    c.gmlstate = 1;
    c.gmlcomm_stage = 10;
    c.gmlcomm_proceed = true;
    if (c.alarm && c.alarm.length) c.alarm[0] = 0;
  }
  if (typeof defense.finishDefensiveTouchdown === 'function') {
    root.RBC27.hook('RBDefense.finishDefensiveTouchdown', 'gameplay/phases', function (native) {
      return function (c, other) {
        var scored = native.apply(this, arguments);
        if (scored && humanReturnTry(c)) {
          if (simulatedTry(c)) simulateTry(c, other);
          else beginReturnTry(c);
        }
        return scored;
      };
    });
  }
  function offerReturnTry(c, other) {
    if (simulatedTry(c)) { simulateTry(c, other); return; }
    var names = root.JSON_game && root.JSON_game.ScriptNames;
    var one = names ? names.indexOf('gml_Script_btn_response_1pt') : -1;
    var two = names ? names.indexOf('gml_Script_btn_response_2pt') : -1;
    if (one < 0 || two < 0) return;
    beginReturnTry(c);
    var label = function (id) { return root.gml_Script_s_str(c, other, id); };
    root.gml_Script_s_create_message(c, other, '', label('matchmsg_PATor2'), label('match_1pt'),
      label('match_2pt'), one + 100000, two + 100000, 16777215, 0.7);
  }
  var oldAction=root.gml_Script_s_action_result;
  if(typeof oldAction==='function')
    root.gml_Script_s_action_result=function(cont,other,action){
      var c = cont && cont.gmlteam_score ? cont : root.RBC27.controller();
      if (restoreReturnTry(c)) {
        var tryResult = Number(c.gmlkicking) === 2 ? action : normalizeTryResult(action);
        var returnResult = oldAction.call(this, cont, other, tryResult);
        if (Number(c.gmlstate) === 1 && [1, 17].includes(Number(c.gmlcomm_stage))) {
          c.rbReturnTryTeam = null;
        }
        cleanupCommentary(c, other);
        return returnResult;
      }
      if(!cont||!cont.rbCpuTwoPointLive){
        // Native action 2 can handle a return after replay without going
        // through finishDefensiveTouchdown (which already opens the choice).
        var human = c && Number(c.gmlhuman_team);
        var returnTd = Number(action) === 2 && humanReturnTry(c) &&
          (human === 0 || human === 1) && Number(c.gmlpossession) !== human && Number(c.gmldown) < 6;
        var score = returnTd && Number(c.gmlteam_score[human]);
        // Native action 1 offers the 1/2 choice after your own live
        // touchdown (a punt return when your offense is simulated).
        var liveTd = Number(action) === 1 && c && c.gmlteam_score && (human === 0 || human === 1) &&
          Number(c.gmldown) < 6 && Number(c.gmlkicking) !== 2;
        var before = liveTd && Number(c.gmlteam_score[human]);
        var result=oldAction.apply(this,arguments);
        cleanupCommentary(cont,other);
        if (returnTd && Number(c.gmlpossession) === human && Number(c.gmlcomm_stage) === 10 &&
            Number(c.gmlteam_score[human]) === score + 6) offerReturnTry(c, other);
        else if (liveTd && Number(c.gmlstate) !== 1 && Number(c.gmldown) === 6 &&
            Number(c.gmlpossession) === human && Number(c.gmlteam_score[human]) === before + 6 &&
            simulatedTry(c)) simulateTry(c, other);
        return result;
      }
      // A rejected goal-line score can start replay instead. Keep the
      // CPU's try active until native scoring returns to commentary.
      cont.gmldown=6;
      cont.gmlkicking=0;
      var result=oldAction.call(this,cont,other,normalizeTryResult(action));
      if(Number(cont.gmlstate)===1) {
        cont.rbCpuTwoPointLive=false;
        if(cont.alarm&&cont.alarm.length)cont.alarm[0]=0;
        if(root.global)root.global.gmlreplay_do=false;
        defense.liveSnap=false;
        defense.waitingForSelection=false;
        defense.validatedGoalLine=false;
      }
      cleanupCommentary(cont,other);
      return result;
    };
  // Compiled GameMaker scripts may retain numeric function references.
  var scripts=root.JSON_game&&root.JSON_game.Scripts;
  if(Array.isArray(scripts))[
    [oldCommentary,root.gml_Script_s_update_commentary],
    [oldAction,root.gml_Script_s_action_result]
  ].forEach(function(pair){
    if(typeof pair[0]!=='function'||typeof pair[1]!=='function')return;
    for(var i=0;i<scripts.length;i++)if(scripts[i]===pair[0])scripts[i]=pair[1];
  });

  root.RBC27Phases={
    enabled:setting,
    set:setPhase,
    debug:function(){
      return {punt_return:setting('punt_return'),punt:setting('punt'),
        kickoff:setting('kickoff'),defense:setting('defense'),
        offense:setting('offense'),
        optionsPage:root.rb_options_page,optionsReady:root.rb_options_ready};
    }
  };
  console.info('[RBC27 phases] independent phase simulation switches installed');
})(typeof window!=='undefined'?window:null);
