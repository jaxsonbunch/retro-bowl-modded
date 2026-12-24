/* User-controlled kickoffs, integrated from the prior user-kickoff module.
 * Five randomly offered coverage players (not the kicker), native kick timing,
 * roster kicker ratings, and user post-kick coverage direction.
 * Split out of html5game/v2/special-teams-ai.js (Dec 2026 cleanup); code unchanged.
 */
(function (root) {
  'use strict';
  if (!root || root.__rbc27UserKickoff) return;

  var CONT = 0x69, MASTER = 0x62, COVERAGE = 0x6d;
  var BALL_HELD = 5, BALL_FLYING = 3;
  var activeBall = null, selected = null, choices = [];
  var phase = 'idle'; // idle -> select -> direction -> power -> launch -> flight -> return
  var lockedDirection = null, aimWidth = 0, kickLimitApplied = false;
  var releaseSelectionInput = false, mouseDrag = null;
  var lastGamepadSelection = null, padAxisLatched = false;
  var userKicks = 0, catches = 0;
  // Manual user kickoffs are retired; use native simulated kickoffs.
  var enabled = false;

  function instances(handle) {
    if (handle == null || handle === -4 || typeof root.GetWithArray !== 'function') return [];
    try {
      var found = root.GetWithArray(handle);
      if (!found) return [];
      if (Array.isArray(found)) return found;
      return Object.keys(found).map(function (key) { return found[key]; });
    } catch (_) { return []; }
  }
  function first(handle) { return instances(handle)[0] || null; }
  function asset(id) { return root.YYASSET_REF(id); }
  function controller() { return first(asset(CONT)); }
  function master() { return first(asset(MASTER)); }
  function ball() { return root.global ? first(root.global.gmlmaster_ball) : null; }
  function clamp(v,lo,hi) {return Math.max(lo,Math.min(hi,v));}
  function numeric(v,fallback) {var n=Number(v);return Number.isFinite(n)?n:fallback;}
  // global.gmlgp is an INPUT STRUCT, not a GameMaker instance handle.
  // Use the exact source/stick mapping already proven by live defense.
  function gp() {
    if (!root.global || !root.global.gmlgamepad) return null;
    if (root.RBDefense && typeof root.RBDefense.gamepad==='function')
      return root.RBDefense.gamepad();
    var gamepad=root.global.gmlgp;
    return gamepad && Number.isFinite(Number(gamepad.gmlslot)) &&
      Number(gamepad.gmlslot)>=0 ? gamepad : null;
  }
  function buttonDown() {
    if (typeof root.mouse_check_button === 'function' && root.mouse_check_button(1)) return true;
    var p=gp();
    return !!(p && root.global && typeof root.gamepad_button_check === 'function' &&
      root.gamepad_button_check(p.gmlslot,root.global.gmlgp_select));
  }
  function isLive(cont) {
    if (!cont || !enabled || Number(cont.gmlstate) !== 2 ||
        !activeBall || ball() !== activeBall || activeBall.gmlis_dead ||
        (root.global && root.global.gmlreplay_do)) return false;
    // A receiving CPU can take possession DURING a playable user kickoff.
    // Native change_possession may clear gmlkicking and advance down to 1
    // at the catch; do not mistake that transition for a finished return.
    var down=Number(cont.gmldown), kicking=Number(cont.gmlkicking);
    if (down===99 && kicking===3) return true;
    return (phase==='flight' || phase==='return') &&
      Number(activeBall.gmlstate)===BALL_HELD &&
      (down===99 || down===1) && (kicking===0 || kicking===3);
  }
  function isManual(cont) {
    return isLive(cont) && phase !== 'idle';
  }
  function userHasKickoff(cont) {
    var m=master();
    if (!enabled || !cont || !m || m.gmlgamepractice || m.gmlqb_mode ||
        Number(cont.gmlquarter) > 4 || root.global && root.global.gmlreplay_do) return false;
    // Preserve the default simulated kickoffs for CPU teams and play-sim.
    if (Number(cont.gmlpossession) !== Number(cont.gmlhuman_team) &&
        !(root.global && root.global.gmlexhibition && Number(m.gmlplayerteamindex) === -1)) return false;
    if (typeof root.gml_Script_s_simming_action === 'function') {
      try { if (root.gml_Script_s_simming_action(cont,cont)) return false; } catch (_) {}
    }
    // Per-phase RBC27 toggle: OFF uses the game's original simulated kickoff.
    if (typeof root.rb_phase_enabled === 'function' &&
        !root.rb_phase_enabled('kickoff')) return false;
    if (root.global && root.global.rbSpecialTeamsMode === false) return false;
    if (m.gmlmap_options && typeof root.ds_map_exists === 'function') {
      try {
        if (root.ds_map_exists(m.gmlmap_options,'rb_special_teams') &&
            !root.ds_map_find_value(m.gmlmap_options,'rb_special_teams')) return false;
      } catch (_) {}
    }
    return true;
  }
  function isOrdinaryKickStage(cont) {
    // Normal kickoff commentary, not the legacy onside-kick choice/results.
    return [0,1,2,3,4,12,13].indexOf(Number(cont.gmlcomm_stage)) >= 0;
  }
  function clear() {
    phase='idle'; activeBall=null; selected=null; choices=[];
    releaseSelectionInput=false; mouseDrag=null; padAxisLatched=false;
    lockedDirection=null; aimWidth=0; kickLimitApplied=false;
    kickOutOfBounds=false;
    lastGamepadSelection=null;
  }
  function eligible(p) {
    return p && !p.gmloffense && Number(p.gmlposition) === 12 &&
      !p.gmldead && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y));
  }
  function makeChoices() {
    var players=instances(asset(COVERAGE)).filter(eligible);
    for (var i=players.length-1;i>0;i--) {
      var j=Math.floor(Math.random()*(i+1));
      var swap=players[j]; players[j]=players[i]; players[i]=swap;
    }
    choices=players.slice(0,5);
    lastGamepadSelection=choices[0]||null;
    return choices.length;
  }
  function useStarKicker(kicker,cont) {
    if (!kicker || !cont || Number(kicker.gmlposition) !== 1 || kicker.gmloffense) return;
    // The native kickoff keeps possession with the KICKING team until the
    // return ends. Its obj_playerDF kicker uses that team's real K roster.
    var rosters=cont.gmlteam_roster;
    var roster=rosters && rosters[Number(cont.gmlpossession)];
    var pmap=-4;
    if (roster != null && roster !== -4 &&
        typeof root.gml_Script_s_get_player_by_position_from_roster === 'function') {
      try {pmap=root.gml_Script_s_get_player_by_position_from_roster(kicker,cont,10,1,roster);} catch (_) {}
    }
    var strength, accuracy;
    if (pmap && pmap !== -4) {
      kicker.gmlpmap=pmap;
      try {
        strength=Number(root.gml_Script_s_get_attribute(kicker,cont,pmap,'strength'));
        accuracy=Number(root.gml_Script_s_get_attribute(kicker,cont,pmap,'skill'));
      } catch (_) {}
      try {
        var fname=String(root.ds_map_find_value(pmap,'fname')||'');
        var lname=String(root.ds_map_find_value(pmap,'lname')||'');
        kicker.gmlpos_name2=(fname?fname.slice(0,1)+'.':'')+lname;
        kicker.gmlpos_name=kicker.gmlpos_name2+' [K]';
        var skin=root.ds_map_find_value(pmap,'skin');
        if (skin != null && typeof root.gml_Script_s_get_skin_colour_by_index === 'function') {
          var color=root.gml_Script_s_get_skin_colour_by_index(kicker,cont,skin);
          kicker.gmlcol_skin_r=root.color_get_red(color)/255;
          kicker.gmlcol_skin_g=root.color_get_green(color)/255;
          kicker.gmlcol_skin_b=root.color_get_blue(color)/255;
        }
      } catch (_) {}
    }
    // Non-star kickers stay serviceable and scale with their team's quality,
    // rather than always receiving the minimum native kickoff values.
    var generic=cont.gmlteam_offense &&
      numeric(cont.gmlteam_offense[Number(cont.gmlpossession)],4);
    strength=clamp(numeric(strength,clamp(generic,2,7)),1,10);
    accuracy=clamp(numeric(accuracy,clamp(generic,2,7)),1,10);
    kicker.gmlmy_kick_power=0.065+0.001235*strength;
    kicker.gmlmy_kick_skill=accuracy;
    kicker.rbUserKickoffKicker=true;
  }
  function bindKicker(cont) {
    var football=ball();
    var kicker=football && first(football.gmlholder);
    if (!kicker || Number(kicker.gmlposition) !== 1 || kicker.gmloffense) {
      kicker=instances(asset(COVERAGE)).filter(function(p){
        return p && !p.gmloffense && Number(p.gmlposition)===1;
      })[0]||null;
      if (football && kicker) football.gmlholder=kicker.id;
    }
    if (kicker) useStarKicker(kicker,cont);
    return kicker;
  }
  // Real kickoff/return units share the punt roster-star convention.
  // Use the fastest ACTIVE skill-position players, never duplicate maps.
  // A school without enough eligible players gets anonymous native actors.
  var kickoffRoles={RB:true,WR:true,TE:true,OLB:true,MLB:true,
    LB:true,DB:true,S:true};
  var kickoffRosterStats={kicking:0,receiving:0};
  function kickoffMapValue(map,key,fallback) {
    try {
      var value=root.ds_map_find_value(map,key);
      return value==null?fallback:value;
    }catch(_){return fallback;}
  }
  function kickoffRole(map) {
    var tag=String(kickoffMapValue(map,'rb_depth_pos','')||'').toUpperCase();
    if(tag)return tag;
    return ({1:'QB',2:'RB',3:'TE',4:'WR',5:'OL',6:'DL',
      7:'OLB',8:'DB',9:'S',10:'K',11:'P'})[
        numeric(kickoffMapValue(map,'position',0),0)]||'';
  }
  function kickoffRating(map,key) {
    var value;
    try {
      if(typeof root.gml_Script_s_get_attribute==='function')
        value=Number(root.gml_Script_s_get_attribute(null,null,map,key));
    }catch(_){}
    if(!Number.isFinite(value))
      value=Number(kickoffMapValue(map,key,1));
    return clamp(numeric(value,1),1,10);
  }
  function kickoffPlayerPool(cont,team) {
    var roster=cont.gmlteam_roster&&cont.gmlteam_roster[team];
    if(!roster||roster===-4||!root.ds_list_size||
       !root.ds_list_find_value)return [];
    var found=[],n=0;
    try {n=root.ds_list_size(roster);}catch(_){return found;}
    for(var i=0;i<n;i++){
      var map;
      try {map=root.ds_list_find_value(roster,i);}catch(_){continue;}
      if(!map||map===-4||!kickoffRoles[kickoffRole(map)])continue;
      if(numeric(kickoffMapValue(map,'condition',1),1)<0 ||
         kickoffMapValue(map,'backup',false) ||
         kickoffMapValue(map,'rb_reserve',false) ||
         kickoffMapValue(map,'redshirt',false))continue;
      if(root.gml_Script_s_player_benched)
        try {if(root.gml_Script_s_player_benched(null,null,map))continue;}catch(_){}
      found.push(map);
    }
    // Speed first; stamina, skill and strength break ties.
    found.sort(function(a,b){
      var keys=['speed','stamina','skill','strength'];
      for(var k=0;k<keys.length;k++){
        var diff=kickoffRating(b,keys[k])-kickoffRating(a,keys[k]);
        if(diff)return diff;
      }
      return 0;
    });
    return found;
  }
  // The player tagged as kick returner on his profile (KR button: native
  // btn_click_KR_Select sets 'kr' on one roster map, and native kickoffs
  // read it in s_get_player_kick_returner). The roster-star pass below
  // replaces the native returner, so it must honor the same pick. Any
  // position counts, as in native; hurt, benched and redshirted players
  // don't play. punt.js uses this for its returner too.
  function chosenReturner(cont,team) {
    var roster=cont&&cont.gmlteam_roster&&cont.gmlteam_roster[team];
    if(!roster||roster===-4||!root.ds_list_size||!root.ds_list_find_value)
      return null;
    var n=0;
    try {n=root.ds_list_size(roster);}catch(_){return null;}
    for(var i=0;i<n;i++){
      var map;
      try {map=root.ds_list_find_value(roster,i);}catch(_){continue;}
      if(!map||map===-4)continue;
      var kr=kickoffMapValue(map,'kr',0);
      if(!(kr===true||Number(kr)===1))continue;
      if(numeric(kickoffMapValue(map,'condition',1),1)<0 ||
         kickoffMapValue(map,'redshirt',false))return null;
      if(root.gml_Script_s_player_benched)
        try {if(root.gml_Script_s_player_benched(null,null,map))return null;}catch(_){}
      return map;
    }
    return null;
  }
  root.RBC27KickReturner={chosen:chosenReturner};
  function bindKickoffStar(p,map,cpu) {
    p.gmlpmap=map;
    p.rbKickoffRosterStar=true;
    p.rbCpuRosterStar=cpu;
    p.rbDefensiveRosterStar=false;
    var tag=kickoffRole(map),firstName=String(kickoffMapValue(map,'fname','')||''),
      lastName=String(kickoffMapValue(map,'lname','')||'');
    p.gmlpos_name2=(firstName?firstName.charAt(0)+'.':'')+lastName;
    p.gmlpos_name=p.gmlpos_name2+' ['+tag+']';
    p.gmlpos_name3='';
    var speed=kickoffRating(map,'speed'),strength=kickoffRating(map,'strength'),
      skill=kickoffRating(map,'skill'),stamina=kickoffRating(map,'stamina');
    p.gmlskill=skill;p.gmlstamina=stamina;p.rbGameplaySpeed=speed;
    // Preserve kickoff lanes and return AI; only calibrate the native actor
    // to the chosen player in the same way as punt return stars.
    if(Number(p.gmlposition)===14) {
      p.gmlmy_accel=0.062+0.0058*speed;
      p.gmlstrength=1+0.20*strength;
    } else {
      p.gmlmy_accel=numeric(p.gmlmy_accel,0.085)*(0.78+0.044*speed);
      p.gmlstrength=numeric(p.gmlstrength,5)*(0.73+0.052*strength);
      if(Number.isFinite(Number(p.gmlmy_tackle_limit)))
        p.gmlmy_tackle_limit*=0.84+0.025*skill;
    }
    if(root.gml_Script_s_get_skin_colour_by_index&&root.color_get_red&&
       root.color_get_green&&root.color_get_blue) {
      try {
        var skin=Number(kickoffMapValue(map,'skin',-1));
        if(Number.isFinite(skin)&&skin>=0&&skin<=2) {
          var color=root.gml_Script_s_get_skin_colour_by_index(p,p,skin);
          p.gmlcol_skin_r=root.color_get_red(color)/255;
          p.gmlcol_skin_g=root.color_get_green(color)/255;
          p.gmlcol_skin_b=root.color_get_blue(color)/255;
        }
      }catch(_){}
    }
  }
  function assignKickoffUnit(players,pool,cpu) {
    var assigned=0;
    players.forEach(function(p){
      if(!p||p.gmldead)return;
      // Old native kick-returner maps may already be set. Clear before
      // assignment so missing spots never impersonate a real star.
      p.rbKickoffRosterStar=false;p.rbCpuRosterStar=false;
      p.rbDefensiveRosterStar=false;
      p.gmlpmap=-4;p.gmlpos_name2='';p.gmlpos_name='';
      p.gmlpos_name3='';
      var map=pool.shift();
      if(map){bindKickoffStar(p,map,cpu);assigned++;}
    });
    return assigned;
  }
  function populateKickoffStars(cont) {
    if(!cont||cont.rbLivePunt||Number(cont.gmldown)!==99 ||
       Number(cont.gmlkicking)!==3 ||
       root.global&&root.global.rbSpecialTeamsMode===false)return;
    var m=master();
    if(m&&m.gmlmap_options&&root.ds_map_exists&&root.ds_map_find_value)
      try {
        if(root.ds_map_exists(m.gmlmap_options,'rb_special_teams') &&
           !root.ds_map_find_value(m.gmlmap_options,'rb_special_teams'))return;
      }catch(_){}
    var kickingTeam=Number(cont.gmlpossession),receivingTeam=1-kickingTeam;
    if(kickingTeam!==0&&kickingTeam!==1)return;
    var kickers=instances(asset(COVERAGE)).filter(function(p){
      return p&&!p.gmloffense&&Number(p.gmlposition)!==1;
    });
    var receivers=instances(asset(0x6c)).filter(function(p){
      return p&&p.gmloffense;
    });
    // The primary returner is chosen first so the actual ball carrier has
    // the highest speed; the rest of the unit takes the remaining players.
    receivers.sort(function(a,b){
      return (Number(b.gmlposition)===14?1:0)-
        (Number(a.gmlposition)===14?1:0);
    });
    kickoffRosterStats.kicking=assignKickoffUnit(kickers,
      kickoffPlayerPool(cont,kickingTeam),
      kickingTeam!==Number(cont.gmlhuman_team));
    // The returner (sorted first above) takes the chosen KR when there is
    // one, ahead of the speed order.
    var receivePool=kickoffPlayerPool(cont,receivingTeam),
      kr=chosenReturner(cont,receivingTeam);
    if(kr&&receivers.length&&Number(receivers[0].gmlposition)===14) {
      receivePool=receivePool.filter(function(map){return map!==kr;});
      receivePool.unshift(kr);
    }
    kickoffRosterStats.receiving=assignKickoffUnit(receivers,
      receivePool,
      receivingTeam!==Number(cont.gmlhuman_team));
  }
  var originalSetUpKickoff=root.gml_Script_s_set_up_kickoff;
  if(typeof originalSetUpKickoff==='function') {
    root.gml_Script_s_set_up_kickoff=function(cont,other) {
      var result=originalSetUpKickoff.apply(this,arguments);
      populateKickoffStars(cont);
      return result;
    };
    // Engine script_execute may cache the old script pointer.
    if(root.JSON_game&&Array.isArray(root.JSON_game.Scripts))
      for(var kc=0;kc<root.JSON_game.Scripts.length;kc++)
        if(root.JSON_game.Scripts[kc]===originalSetUpKickoff)
          root.JSON_game.Scripts[kc]=root.gml_Script_s_set_up_kickoff;
  }
  // The stock player renderer already draws stars pre-kick, but it omits
  // non-carrier stars once the ball flies. Keep every REAL roster star
  // visible during both kickoff coverage and return, in its proper color.
  var originalKickoffPlayerDraw=root.gml_Object_obj_player_Draw_0;
  if(typeof originalKickoffPlayerDraw==='function')
    root.gml_Object_obj_player_Draw_0=function(p,other) {
      var cont=controller(),b=ball();
      if(p&&p.rbKickoffRosterStar&&cont&&!cont.rbLivePunt&&
         Number(cont.gmldown)===99&&Number(cont.gmlstate)===2&&
         root.draw_sprite_ext&&b) {
        var state=Number(b.gmlstate),cpu=!!p.rbCpuRosterStar;
        var nativeStar=state===0||state===2||
          (state===5&&b.gmlholder===p.id) ||
          (cpu&&!p.gmloffense);
        if(!nativeStar) {
          var alpha=(Math.sin((root.g_pBuiltIn&&
            root.g_pBuiltIn.get_current_time?
            root.g_pBuiltIn.get_current_time():0)/200)+1)/2;
          root.draw_sprite_ext(p,asset(0x01000055),0,
            p.x,numeric(p.y,0)-numeric(p.gmlz,0)-
              numeric(p.sprite_height,0)-6,
            numeric(p.image_xscale,2),numeric(p.image_yscale,2),
            0,cpu?255:65535,alpha);
        }
      }
      return originalKickoffPlayerDraw.apply(this,arguments);
    };
  root.RBC27KickoffStars={debug:function(){
    return {kicking:kickoffRosterStats.kicking,
      receiving:kickoffRosterStats.receiving};
  }};

  function start(cont,other) {
    clear();
    if (root.RBDefense && typeof root.RBDefense.clearScoringTransition==='function')
      root.RBDefense.clearScoringTransition();
    cont.rbKickoffOutOfBoundsPending=null;
    cont.gmldown=99;
    cont.gmlstate=2;
    cont.gmlcomm_proceed=false;
    cont.gmllast_play=1;
    // Stock s_kick_off enters a live return with possession STILL assigned
    // to the kicking side. obj_playerDF is that side; obj_playerOF receives.
    // Flipping possession here instead gave the kick to the CPU, placed our
    // team on return, and reversed the post-return possession again.
    root.gml_Script_s_set_up_play(cont,other,true);
    // Stage-one commentary can leave a pending alarm from the simulated
    // kickoff path; it must not interrupt a live kick in two seconds.
    if (cont.alarm && cont.alarm.length>1)cont.alarm[1]=0;
    activeBall=ball();
    if (!activeBall || Number(cont.gmlkicking)!==3) {
      clear();
      return false;
    }
    bindKicker(cont);
    makeChoices();
    // Direction first; do not let native power timing start until aimed.
    phase=choices.length?'select':'direction';
    releaseSelectionInput=false;
    cont.gmltap_msg=phase==='select'?
      'SELECT A KICKOFF COVERAGE PLAYER':'SELECT KICK DIRECTION';
    userKicks++;
    return true;
  }

  // Before native kickoff power calculation: differentiate user and CPU.
  var originalKickOff=root.gml_Script_s_kick_off;
  if (typeof originalKickOff==='function' && typeof root.gml_Script_s_set_up_play==='function') {
    root.gml_Script_s_kick_off=function(cont,other) {
      if (userHasKickoff(cont) && isOrdinaryKickStage(cont) && start(cont,other)) return;
      return originalKickOff.apply(this,arguments);
    };
  }

  // This stock test is TRUE on ALL kickoffs, so without this override the CPU
  // automatically locks 55 power and immediately kicks even for the user.
  var originalAutoKick=root.gml_Script_s_cpu_is_kicking_off;
  if (typeof originalAutoKick==='function') {
    root.gml_Script_s_cpu_is_kicking_off=function(inst,other) {
      if (isManual(controller())) return phase==='launch' || phase==='flight' || phase==='return';
      return originalAutoKick.apply(this,arguments);
    };
  }

  // Native GameMaker Steps already pause under RBDefense.awaitingSelection.
  // Also freeze the first frame until the circle click/button is released,
  // preventing that selection input from counting as the power-bar click.
  var previousAwait=root.RBDefense && root.RBDefense.awaitingSelection;
  if (typeof previousAwait==='function') {
    root.RBDefense.awaitingSelection=function(cont) {
      if (isManual(cont) && (phase==='select'||phase==='direction'||releaseSelectionInput)) return true;
      return previousAwait.apply(this,arguments);
    };
  }

  function select(p) {
    selected=p;
    phase='direction';
    releaseSelectionInput=true;
    mouseDrag=null;
    var cont=controller();
    if (cont)cont.gmltap_msg='SELECT KICK DIRECTION';
  }
  function padStick(gamepad) {
    if (root.RBDefense && typeof root.RBDefense.padStick==='function')
      return root.RBDefense.padStick(gamepad);
    var x=numeric(gamepad.gmlaxisl_h,0),y=numeric(gamepad.gmlaxisl_v,0);
    if (typeof root.gamepad_axis_value==='function') {
      x=numeric(root.gamepad_axis_value(gamepad.gmlslot,32785),x);
      y=numeric(root.gamepad_axis_value(gamepad.gmlslot,32786),y);
    }
    if (typeof root.gamepad_button_check==='function') {
      if (root.gamepad_button_check(gamepad.gmlslot,32783))x=-1;
      if (root.gamepad_button_check(gamepad.gmlslot,32784))x=1;
      if (root.gamepad_button_check(gamepad.gmlslot,32781))y=-1;
      if (root.gamepad_button_check(gamepad.gmlslot,32782))y=1;
    }
    return {x:x,y:y,mag:Math.hypot(x,y)};
  }
  function previewPlayer(x,y) {
    var origin=choices.indexOf(lastGamepadSelection)>=0?lastGamepadSelection:choices[0];
    if (!origin)return;
    var magnitude=Math.hypot(x,y);
    if (magnitude<0.45)return;
    x/=magnitude;y/=magnitude;
    var candidate=null,best=-Infinity;
    choices.forEach(function(p){
      if (!eligible(p)||p===origin)return;
      var dx=p.x-origin.x,dy=p.y-origin.y;
      var projected=dx*x+dy*y;
      if(projected<=2)return;
      var lateral=Math.abs(dx*y-dy*x);
      var score=projected-1.65*lateral-0.08*Math.hypot(dx,dy);
      if(score>best){best=score;candidate=p;}
    });
    if(candidate)lastGamepadSelection=candidate;
  }
  function padSelect() {
    var gamepad=gp();
    if (!gamepad || typeof root.gamepad_button_check_pressed!=='function'||!choices.length)return;
    var stick=padStick(gamepad);
    if(stick.mag<0.3)padAxisLatched=false;
    else if(stick.mag>=0.55&&!padAxisLatched){
      padAxisLatched=true;
      previewPlayer(stick.x,stick.y);
    }
    // Match defense: stick previews a player, bottom face (Cross/A) selects.
    if(root.gamepad_button_check_pressed(gamepad.gmlslot,32769))
      select(choices.indexOf(lastGamepadSelection)>=0?lastGamepadSelection:choices[0]);
  }
  function padSwitch() {
    var gamepad=gp();
    if(!gamepad||typeof root.gamepad_button_check_pressed!=='function'||
        !root.gamepad_button_check_pressed(gamepad.gmlslot,32769))return;
    var index=choices.indexOf(selected);
    for(var step=1;step<=choices.length;step++){
      var next=choices[(index+step+choices.length)%choices.length];
      if(!eligible(next)||next===selected||
          (typeof root.instance_exists==='function' && !root.instance_exists(next.id)))continue;
      selected=next;
      lastGamepadSelection=next;
      break;
    }
  }
  function pointer() {
    var cont=controller();
    if (!isManual(cont)) return;
    if (phase==='select') {
      padSelect();
      if (typeof root.mouse_check_button_pressed!=='function'||!root.mouse_check_button_pressed(1)) return;
      if (typeof root.g_pBuiltIn==='undefined') return;
      var mx=root.g_pBuiltIn.get_mouse_x(),my=root.g_pBuiltIn.get_mouse_y();
      var nearest=null,score=38;
      choices.forEach(function(p){var d=Math.hypot(p.x-mx,p.y-my);if(d<score){score=d;nearest=p;}});
      if (nearest)select(nearest);
    } else if (releaseSelectionInput) {
      if (!buttonDown())releaseSelectionInput=false;
    } else if (phase==='direction') {
      // Native ball/player steps pause during direction selection. Sweep
      // here in the controller step so the direction locks on the next click.
      if (activeBall) activeBall.gmldirec=
        root.gml_Script_s_get_kick_direction(activeBall,activeBall);
      var pad=gp();
      var padClick=!!(pad && root.global &&
        typeof root.gamepad_button_check_pressed==='function' &&
        root.gamepad_button_check_pressed(pad.gmlslot,32769));
      var mouseClick=typeof root.mouse_check_button_pressed==='function' &&
        root.mouse_check_button_pressed(1);
      if (mouseClick || padClick) {
        lockedDirection=activeBall ? numeric(activeBall.gmldirec,0) : 0;
        phase='power';
        releaseSelectionInput=true;
        if (activeBall) {
          activeBall.gmlstate=0;
          activeBall.gmlkickflip=1;
          activeBall.gmlkickpow=0;
        }
        cont.gmltap_msg='SELECT KICK POWER';
      }
    } else if (phase==='flight'||phase==='return') {
      padSwitch(); // Cross/A cycles the five user-owned coverage defenders.
      if (typeof root.mouse_check_button_pressed==='function'&&root.mouse_check_button_pressed(1) &&
          root.g_pBuiltIn) mouseDrag={x:root.g_pBuiltIn.get_mouse_x(),y:root.g_pBuiltIn.get_mouse_y()};
      if (!buttonDown())mouseDrag=null;
    }
  }
  // Controller Step runs even while player/ball Step are paused. Use the same
  // world's mouse coordinates and ring hit radius as the defense selector.
  var originalControllerStep=root.gml_Object_obj_controller_Step_0;
  if (typeof originalControllerStep==='function') {
    root.gml_Object_obj_controller_Step_0=function(inst,other) {
      var result=originalControllerStep.apply(this,arguments);
      var cont=controller();
      if (phase!=='idle' && (!isLive(cont) ||
          (activeBall && Number(activeBall.gmlstate)>=BALL_FLYING && activeBall.gmlis_dead))) {
        clear();
      } else if (isManual(cont)) {
        pointer();
        if (phase==='power' && activeBall && Number(activeBall.gmlstate)===1) {
          // The power click is the final click: native stage 1->2 performs
          // the run-up, and the kickoff auto trigger releases the kick.
          phase='launch';
          cont.gmltap_msg='';
        }
        if (activeBall && Number(activeBall.gmlstate)===BALL_FLYING) phase='flight';
        if (activeBall && Number(activeBall.gmlstate)===BALL_HELD) {
          if (phase!=='return')catches++;
          phase='return';
        }
      }
      return result;
    };
  }

  // Base kickoff aim is intended to be CPU-only: 9px/frame irrespective of
  // kicker skill. The human version swings slowly for accurate kickers and
  // more rapidly/widely for inaccurate kickers; second click locks the angle.
  // This file is the one owner of s_get_kick_direction (RBC27.hook). Other
  // files change kick aim (any kick: kickoffs, field goals) through the
  // 'kick.direction' modifiers, which run after the aim for this frame:
  //   RBC27.modifiers('kick.direction').add('myThing', function (dir, ctx) {
  //     // ctx.ball, ctx.before (ball.gmlkicky before this frame's sweep);
  //     // return a new direction, or nothing to keep it
  //   });
  var kickDirection=root.RBC27&&root.RBC27.modifiers('kick.direction');
  var kickSweep=root.RBC27&&root.RBC27.modifiers('kick.sweep');
  function aimDirection(originalDirection) {
    return function(football,other) {
      if (!isManual(controller()) || football!==activeBall) return originalDirection.apply(this,arguments);
      var kicker=first(football.gmlholder);
      if (!kicker) return originalDirection.apply(this,arguments);
      if (lockedDirection!==null) return lockedDirection;
      var rating=clamp(numeric(kicker.gmlmy_kick_skill,4),1,10);
      // Wider swing than stock kickoffs (200px) and prior 120-190px range.
      var speed=clamp(12.7-0.83*rating,4.3,12);
      var width=235+(10-rating)*8;
      aimWidth=width;
      var y=numeric(football.gmlkicky,300);
      var flip=numeric(football.gmlkickflip,1)||1;
      var next=y+flip*speed;
      if (next>300+width) {next=300+width;flip=-1;}
      if (next<300-width) {next=300-width;flip=1;}
      football.gmlkicky=next;
      football.gmlkickflip=flip;
      return -root.point_direction(kicker.x,kicker.y,football.gmlkickx,next);
    };
  }
  if (root.RBC27) root.RBC27.hook('s_get_kick_direction','gameplay/kickoff',function(native) {
    var aim=aimDirection(native);
    return function(football,other) {
      var before=football?Number(football.gmlkicky):NaN;
      var flip=football && football.gmlkickflip, cont=controller();
      var dir=aim.apply(this,arguments);
      if (cont && Number(cont.gmlkicking) === 1 && Number(cont.gmlpossession) === Number(cont.gmlhuman_team) &&
          football && Number.isFinite(before) && Number(football.gmlkicky) !== before) {
        var holder=first(football.gmlholder);
        if (holder) {
          var scale=kickSweep.apply(1,{kicker:holder, cont:cont});
          if (scale !== 1) {
            var y=before+(Number(football.gmlkicky)-before)*scale;
            football.gmlkicky=y;
            if (y >= 200 && y <= 400) football.gmlkickflip=flip;
            dir=-root.point_direction(holder.x,holder.y,football.gmlkickx,y);
          }
        }
      }
      return kickDirection.apply(dir,{ball:football,other:other,before:before});
    };
  });

  // Native power UI should appear only on the third stage.
  var originalDrawPower=root.gml_Script_s_draw_kicking_power;
  if (typeof originalDrawPower==='function') {
    root.gml_Script_s_draw_kicking_power=function(football,other) {
      if (isManual(controller()) &&
          (phase==='select' || phase==='direction')) return;
      return originalDrawPower.apply(this,arguments);
    };
  }

  // Native kickoff drag = 0.9995/frame; vertical gravity = 0.03/frame.
  // Predict first bounce and shorten horizontal travel only when necessary.
  // Endzone backs x=100/2500; goal lines x=300/2300; halfway x=200/2400.
  function capKickDistance(football) {
    var dir=numeric(football.gmldirec,0)*Math.PI/180;
    var speed=numeric(football.gmlvelocity,0);
    var z=numeric(football.gmlzvel,0);
    var h=numeric(football.gmlheight,1);
    if (!(speed>0 && z>0)) return;
    var distance=0;
    for (var i=0;i<1200;i++) {
      speed*=0.9995;
      z-=0.03;
      h+=z;
      distance+=speed;
      if (h<=1) break;
    }
    // Limit full flight distance, not just the x-component.
    var target=Math.cos(dir)>=0?2400:200;
    var maxDistance=Math.abs(target-numeric(football.x,1300))-8;
    if (distance>maxDistance && maxDistance>0)
      football.gmlvelocity*=maxDistance/distance;
    kickLimitApplied=true;
  }

  // Keep native kick animation, holder release, audio and ball states.
  var originalKickBall=root.gml_Script_s_kick_ball;
  if (typeof originalKickBall==='function') {
    root.gml_Script_s_kick_ball=function(football,other) {
      var manual=isManual(controller()) && football===activeBall;
      var power=manual?clamp(numeric(football.gmlkickpow,0),0,55):0;
      var result=originalKickBall.apply(this,arguments);
      if (manual && Number(football.gmlstate)===BALL_FLYING) {
        // Native very-short kick branch randomizes aim; retain user choice.
        if (lockedDirection!==null) football.gmldirec=lockedDirection;
        if (power>=15) {
          var fraction=(power-15)/40;
          football.gmlvelocity*=0.89+0.11*fraction;
          football.gmlzvel*=0.94+0.06*fraction;
        }
        capKickDistance(football);
        phase='flight';
      }
      return result;
    };
  }
  // The native kickoff bar is hidden because CPU_is_kicking_off always true.
  // Overriding that test above automatically restores the original bar HUD.

  // Kickoff OOB: detect the actual live, untouched ball crossing a SIDEline.
  // Never set down/spot while the kick is still live: doing so could let the
  // native controller/replay run the OOB award again during an ordinary drive.
  var kickOutOfBounds=false, outOfBoundsPenalties=0;
  function sidelineKick(cont, football) {
    return !!(cont && !cont.rbLivePunt && football && football === ball() &&
      Number(cont.gmlstate) === 2 && Number(cont.gmlkicking) === 3 &&
      Number(cont.gmldown) === 99 && Number(football.gmlstate) === 8 &&
      // The native ball can retain a GameMaker holder handle while flying;
      // holder is NOT a reliable way to classify a kickoff. Instead require
      // a recorded transition from BALL_FLYING to the native sideline state.
      // A kick beyond either goal line can STILL be outside the sidelines.
      // Do not exclude goal-line corners from the out-of-bounds award.
      (numeric(football.y,300)<132 || numeric(football.y,300)>468));
  }
  function recordSidelineKick(cont,football) {
    if (!sidelineKick(cont,football)) return;
    if (cont.rbKickoffOutOfBoundsPending &&
        cont.rbKickoffOutOfBoundsPending.football === football) return;
    cont.rbKickoffOutOfBoundsPending={
      football:football,kickingTeam:Number(cont.gmlpossession),awarded:false
    };
    kickOutOfBounds=true;
    outOfBoundsPenalties++;
    console.info('[RBC27 kickoff] OOB detected (no possession/down change until dead-ball alarm)',
      'kicker',cont.gmlpossession,'x',football.x,'y',football.y);
  }
  // A kicked ball going over the sideline is a ONE-TIME possession handoff.
  // The native Alarm_0 can change possession itself, sometimes AFTER our old
  // pre-alarm change, which flipped it straight back to the kicking team.
  // Scope every hook to the verified flying-ball -> sideline transition.
  var activeOOBAlarm=null;
  var nativeChangePossession=root.gml_Script_s_change_possession;
  if(typeof nativeChangePossession==='function') {
    root.gml_Script_s_change_possession=function(inst,other) {
      var tx=activeOOBAlarm;
      if(tx && tx.cont===controller() && tx.football===ball()) {
        // Some native branches assign the receiving team directly before
        // calling s_change_possession. Do not flip it BACK to the kicker.
        if(tx.awarded || Number(tx.cont.gmlpossession)!==tx.kickingTeam) {
          tx.awarded=true;
          console.info('[RBC27 kickoff] Duplicate native possession change suppressed');
          return tx.changeResult;
        }
        tx.awarded=true; // mark first: GameMaker callbacks can be reentrant
        var changed=nativeChangePossession.apply(this,arguments);
        tx.changeResult=changed;
        console.info('[RBC27 kickoff] OOB possession changed once',
          'kicker',tx.kickingTeam,'receiver',tx.cont.gmlpossession);
        return changed;
      }
      return nativeChangePossession.apply(this,arguments);
    };
    if (root.RBC27 && root.RBC27.layer) root.RBC27.layer('s_change_possession', 'gameplay/kickoff', nativeChangePossession);
    // GameMaker's script_execute may retain the original function reference.
    // Replace only entries which held THIS exact original implementation.
    var scripts=root.JSON_game && root.JSON_game.Scripts;
    if(Array.isArray(scripts))for(var scriptIdx=0;scriptIdx<scripts.length;scriptIdx++)
      if(scripts[scriptIdx]===nativeChangePossession)
        scripts[scriptIdx]=root.gml_Script_s_change_possession;
  }
  function awardSidelineKick(cont,other,tx) {
    if(!tx || tx.awarded || !cont || tx.football!==ball()) return;
    if(Number(cont.gmlpossession)===tx.kickingTeam &&
       typeof root.gml_Script_s_change_possession==='function')
      root.gml_Script_s_change_possession(cont,other);
    else if(Number(cont.gmlpossession)!==tx.kickingTeam) {
      // Native code might have changed possession via a direct callback.
      tx.awarded=true;
      console.info('[RBC27 kickoff] OOB already belongs to receiving team');
    }
  }
  // The native recorder keeps only 300 samples (about 20 seconds at one
  // sample per four steps). Preserve the same nine-value native snapshots but
  // retain up to 600, allowing longer plays to replay from their first frame.
  // This applies to dynasty, exhibition, and the H2H host's native engine;
  // online continues to skip replay CUTSCENES in its own bridge.
  var recordFrame=root.RBC27?.modifiers('replay.record');
  var originalReplayRecord=root.gml_Script_s_record_frame;
  if(typeof originalReplayRecord==='function' &&
     typeof root.ds_list_add==='function' &&
     typeof root.ds_list_size==='function' &&
     typeof root.ds_list_delete==='function') {
    root.gml_Script_s_record_frame=function(inst,other) {
      if(!inst || inst.gmlmy_replay==null ||
         inst.gmlmy_replay===-1 || inst.gmlmy_replay===-4)
        return originalReplayRecord.apply(this,arguments);
      // A live celebration may outlast the part worth playing back.
      if(recordFrame && !recordFrame.apply(true,inst))return;
      var history=inst.gmlmy_replay;
      var frame=[inst.x,inst.y,inst.gmlheight,inst.sprite_index,
        inst.image_index,inst.image_xscale,inst.depth,inst.gmlhidden,
        inst.gmlrotation];
      root.ds_list_add(history,frame);
      if(Number(root.ds_list_size(history))>600)
        root.ds_list_delete(history,0);
    };
    if (root.RBC27?.layer) root.RBC27.layer('s_record_frame', 'gameplay/kickoff', originalReplayRecord);
    var replayScriptList=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(replayScriptList))
      for(var ri=0;ri<replayScriptList.length;ri++)
        if(replayScriptList[ri]===originalReplayRecord)
          replayScriptList[ri]=root.gml_Script_s_record_frame;
  }

  // Native replay controls permit rewinding below zero, while the renderer
  // silently clamps its sample lookup. The negative global clock may then
  // take an unbounded time to catch back up and appears frozen. Keep the
  // actual clock in the recorded range; if a corrupt frame throws, finish
  // through the original game's replay-end/score/possession path.
  var originalReplayControls=root.gml_Script_s_replay_controls;
  if(typeof originalReplayControls==='function') {
    root.gml_Script_s_replay_controls=function(inst,other) {
      var cont=controller(),football=ball();
      if(!cont || Number(cont.gmlstate)!==3 ||
         !football || typeof root.ds_list_size!=='function')
        return originalReplayControls.apply(this,arguments);
      var count=0;
      try{count=Math.max(0,Number(root.ds_list_size(football.gmlmy_replay))||0);}
      catch(_){}
      if(root.global) {
        var prior=Number(root.global.gmlreplay_frame);
        root.global.gmlreplay_frame=Number.isFinite(prior)?
          Math.max(0,Math.min(prior,Math.max(0,count-1))):0;
      }
      var result;
      try{result=originalReplayControls.apply(this,arguments);}
      catch(error) {
        console.warn('[RBC27 replay] Corrupt replay frame; resolving native play',error);
        if(Number(cont.gmlstate)===3 && typeof root.gml_Script_s_end_replay==='function')
          return root.gml_Script_s_end_replay(inst,other);
        throw error;
      }
      if(Number(cont.gmlstate)===3 && root.global)
        root.global.gmlreplay_frame=Math.max(0,
          Math.min(Number(root.global.gmlreplay_frame)||0,Math.max(0,count-1)));
      return result;
    };
    var replayControlsScripts=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(replayControlsScripts))
      for(var rc=0;rc<replayControlsScripts.length;rc++)
        if(replayControlsScripts[rc]===originalReplayControls)
          replayControlsScripts[rc]=root.gml_Script_s_replay_controls;
  }
  var originalReplayEnd=root.gml_Script_s_end_replay;
  if(typeof originalReplayEnd==='function') {
    root.gml_Script_s_end_replay=function(inst,other) {
      var result=originalReplayEnd.apply(this,arguments);
      if(root.global && Number(controller()&&controller().gmlstate)!==3) {
        root.global.gmlreplay_do=false;
        root.global.rbReplaySkipGrace=0;
      }
      return result;
    };
    var replayEndScripts=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(replayEndScripts))
      for(var re=0;re<replayEndScripts.length;re++)
        if(replayEndScripts[re]===originalReplayEnd)
          replayEndScripts[re]=root.gml_Script_s_end_replay;
  }

  // The replay is the last safe point BEFORE the native game initializes the
  // next possession. It is only patched while an OOB kickoff Alarm_0 runs:
  // normal plays, later replays and turnovers never see activeOOBAlarm.
  var nativeStartReplay=root.gml_Script_s_start_replay;
  if(typeof nativeStartReplay==='function') {
    root.gml_Script_s_start_replay=function(inst,other) {
      var tx=activeOOBAlarm;
      if(tx && tx.cont===controller() && tx.football===ball()) {
        tx.replayed=true;
        awardSidelineKick(tx.cont,other,tx);
        if(Number(tx.cont.gmlpossession)!==tx.kickingTeam) {
          // s_change_possession negates scrimmage. Restore the receiving
          // team's own 35 for sideline OOB and own 25 for a real touchback
          // before the native replay starts the next drive.
          tx.cont.gmldown=1;
          tx.cont.gmlyards=10;
          tx.cont.gmlscrimmage=tx.touchback?-25:-15;
        }
        console.info('[RBC27 kickoff] OOB replay boundary',
          'possession',tx.cont.gmlpossession,
          'down',tx.cont.gmldown,'spot',tx.cont.gmlscrimmage);
      }
      var result=nativeStartReplay.apply(this,arguments);
      // The stock starter deliberately jumps to count-80. Start at the
      // first available native recording instead of the final few seconds.
      // Leave immediate replay skips, practice and H2H's own skip untouched.
      var cont=controller(),football=ball();
      if(cont && Number(cont.gmlstate)===3 && football && root.global &&
         typeof root.ds_list_size==='function') {
        var count=0;
        try{count=Number(root.ds_list_size(football.gmlmy_replay))||0;}catch(_){}
        if(count>=2) {
          root.global.gmlreplay_frame=0;
          if(typeof root.gml_Script_s_replay_frame==='function') {
            var instances=root.GetWithArray(root.YYASSET_REF(0x6a))||[];
            for(var i=0;i<instances.length;i++)
              if(instances[i])root.gml_Script_s_replay_frame(instances[i],inst);
          }
        }
      }
      return result;
    };
    if (root.RBC27 && root.RBC27.layer) root.RBC27.layer('s_start_replay', 'gameplay/kickoff', nativeStartReplay);
  }
  // Classify a scrimmage carrier BEFORE the native controller can award a
  // state-20 kickoff touchback. A completed tackle may mark the carrier dead;
  // that is not grounds for ignoring the actual offensive ball carrier.
  function correctOrdinaryGoalTouchback(cont,football,carrier) {
    var ordinaryDown=!!(cont && Number(cont.gmldown)>=1 &&
      Number(cont.gmldown)<=4 && Number(cont.gmlkicking)===0);
    if(!ordinaryDown || !football || Number(football.gmlstate)!==20 ||
       !carrier || !carrier.gmloffense) return false;
    var dir=Number(cont.gmldrivedir)===-1?-1:1;
    var attackGoal=dir===1?2300:300;
    var crossed=(Number(football.x)-attackGoal)*dir>=0 &&
      (Number(carrier.x)-attackGoal)*dir>=0;
    var ownGoal=dir===1?300:2300;
    var ownEnd=(Number(football.x)-ownGoal)*dir<0 &&
      (Number(carrier.x)-ownGoal)*dir<0 &&
      (dir===1?Number(carrier.gmlmax_x)<=300:
        Number(carrier.gmlmin_x)>=2300);
    football.gmlstate=crossed?6:ownEnd?12:4;
    football.gmlxdead=Math.max(300,Math.min(2300,Number(carrier.x)));
    football.gmlydead=Number(carrier.y);
    cont.gmly_down=Number(carrier.y);
    console.warn('[RBC27 goal line] Corrected scrimmage touchback to',
      crossed?'touchdown':ownEnd?'safety':'tackle');
    return true;
  }
  var originalCheckBallPosition=root.gml_Script_s_check_ball_position;
  if(typeof originalCheckBallPosition==='function') {
    root.gml_Script_s_check_ball_position=function(football,other) {
      var cont=controller();
      var airborneKickoff=!!(cont && !cont.rbLivePunt && football &&
        football===ball() && Number(cont.gmlstate)===2 &&
        Number(cont.gmlkicking)===3 && Number(cont.gmldown)===99 &&
        Number(football.gmlstate)===BALL_FLYING && !football.gmlis_dead);
      if(cont && (Number(cont.gmldown)!==99 || Number(cont.gmlkicking)!==3))
        cont.rbKickoffOutOfBoundsPending=null;

      // GameMaker's actual BALL_TOUCHBACK is state 20, NOT state 9.
      // Its kickoff branch tests x>300 && x<2300 before awarding a
      // sideline kick, and uses the OLD holder's Y when it is still valid.
      // Therefore an untouched airborne kick beyond either goal line (or
      // with a stale holder) can be incorrectly marked TOUCHBACK=20.
      // Resolve this rule from the football's actual coordinates BEFORE
      // calling native code; a position shim cannot reliably prevent it.
      var y=numeric(football && football.y,300);
      if(airborneKickoff && (y<132 || y>468)) {
        football.gmlstate=8; // Native BALL_OUT_OF_BOUNDS.
        football.gmlxdead=Math.round(numeric(football.x,1300));
        football.gmlydead=Math.round(y);
        cont.gmly_down=y;
        recordSidelineKick(cont,football);
        console.info('[RBC27 kickoff] Airborne sideline OOB (native state 20 bypassed)',
          'kicker',cont.gmlpossession,'x',football.x,'y',y);
        return; // Avoid native touchback and any false goal-line side effects.
      }
      // Some GameMaker paths classify a carried tackle as state 20 inside
      // this very call, before controller Alarm_0 gets the dead-ball state.
      // Capture the carrier before native code potentially clears the handle.
      var carrierBefore=football&&first(football.gmlholder);
      var result=originalCheckBallPosition.apply(this,arguments);
      correctOrdinaryGoalTouchback(cont,football,carrierBefore);
      return result;
    };
  }
  var originalControllerAlarm=root.gml_Object_obj_controller_Alarm_0;
  if(typeof originalControllerAlarm==='function') {
    root.gml_Object_obj_controller_Alarm_0=function(inst,other) {
      var cont=controller(),football=ball();
      // The native dead-ball alarm can still receive a state-20 tackle if
      // the classification happened outside s_check_ball_position.
      correctOrdinaryGoalTouchback(cont,football,
        football&&first(football.gmlholder));
      var pending=cont && cont.rbKickoffOutOfBoundsPending;
      var valid=!!(pending && pending.football===football &&
        sidelineKick(cont,football));
      // Actual engine touchback state 20: in-bounds kickoffs only.
      // Normal in-bounds touchbacks must also change to the receiving team
      // exactly once. The old OOB-only hook left this path unprotected when
      // native callbacks attempted two possession changes.
      var touchback=!!(cont && !cont.rbLivePunt && football && football===ball() &&
        Number(cont.gmlstate)===2 && Number(cont.gmlkicking)===3 &&
        Number(cont.gmldown)===99 && Number(football.gmlstate)===20 &&
        numeric(football.y,300)>=132 && numeric(football.y,300)<=468);
      var before=activeOOBAlarm;
      var tx=(valid||touchback)?{cont:cont,football:football,
        kickingTeam:valid?pending.kickingTeam:Number(cont.gmlpossession),
        touchback:touchback,awarded:false,
        changeResult:undefined,replayed:false}:null;
      if(tx)activeOOBAlarm=tx;
      try {
        return originalControllerAlarm.apply(this,arguments);
      } finally {
        if(tx) {
          // Alarm_0 normally calls s_start_replay synchronously. If a future
          // native update skips it, report that rather than resetting an
          // unrelated offensive play after the alarm.
          if(!tx.replayed)console.warn('[RBC27 kickoff] OOB alarm without replay',
            'possession',cont.gmlpossession,'down',cont.gmldown);
          if(Number(cont.gmlpossession)===tx.kickingTeam)
            console.warn('[RBC27 kickoff] OOB receiver not awarded',
              'native alarm returned with kicking team');
        }
        activeOOBAlarm=before;
        if(cont)cont.rbKickoffOutOfBoundsPending=null;
      }
    };
  }
  // GameMaker stores ObjAlarm0 as a FUNCTION reference in JSON_game.GMObjects
  // when RetroBowl.js loads. Replacing window.gml_Object_* by itself does not
  // replace the cached event handler executed by the game runtime.
  if (root.JSON_game && Array.isArray(root.JSON_game.GMObjects) &&
      typeof root.gml_Object_obj_controller_Alarm_0 === 'function') {
    var boundAlarm=false;
    root.JSON_game.GMObjects.forEach(function(object) {
      if (object && object.pName === 'obj_controller') {
        object.ObjAlarm0=root.gml_Object_obj_controller_Alarm_0;
        boundAlarm=true;
      }
    });
    console.info('[RBC27 kickoff] Native controller Alarm_0 registration',
      boundAlarm?'updated':'not found');
  }

  // During a manual kickoff the kicking team is the native DEFENSE.
  // The CPU receiving team's returner is an obj_playerOF and must NEVER
  // inherit the user's keyboard, mouse, dive or controller input. This is
  // especially important with the DEFENSE phase OFF: RBDefense.playing()
  // is false, so the native offensive player input path runs every frame.
  function cpuReceivingPlayer(cont,p){return isManual(cont) && p && !!p.gmloffense;}
  var originalHumanControl=root.gml_Script_s_check_human_control;
  if (typeof originalHumanControl==='function') {
    root.gml_Script_s_check_human_control=function(p,other) {
      if(cpuReceivingPlayer(controller(),p))return;
      return originalHumanControl.apply(this,arguments);
    };
    if (root.RBC27 && root.RBC27.layer) root.RBC27.layer('s_check_human_control', 'gameplay/kickoff', originalHumanControl);
  }
  // Reuse the normal CPU offensive ball-carrier AI rather than assigning a
  // straight horizontal run. It scans coverage players, chooses a clear lane,
  // and holds/changes evasive cuts using the same runnerScanMs and rbCutY logic
  // as CPU RBs and receivers. Kickoffs have no regular offensive snap, so pass
  // a kickoff-only context that satisfies that AI's normal-drive guards.
  // Do not change RBDefense.liveSnap/playing globally (other players need them).
  var kickoffCarrierContext=null;
  function steerCpuReturner(p,cont,football) {
    var ai=root.RBDefense;
    if (!ai || typeof ai.steerCarrier!=='function') {
      p.gmljdir=Number(p.gmlfacing)===-1?180:0;
      p.gmljforce=1;
      return;
    }
    if (!kickoffCarrierContext || Object.getPrototypeOf(kickoffCarrierContext)!==ai) {
      kickoffCarrierContext=Object.create(ai);
      kickoffCarrierContext.liveSnap=true;
      kickoffCarrierContext.playing=function(){return true;};
      // A return is a special-teams play, not a normal late-game CPU drive;
      // keep the offensive AI's open-field running and cuts, not clock-running.
      kickoffCarrierContext.clockSituation=function(){
        return {mode:'normal',seconds:Infinity,margin:0};
      };
    }
    ai.steerCarrier.call(kickoffCarrierContext,p,cont,football);
  }
  // The native returner's get_destination reads the gamepad even when human
  // control is disabled. Mask it only during the CPU carrier's update, run the
  // stock movement for blocking/collision, then steer with the offensive AI.
  var originalDestination=root.gml_Script_s_get_destination;
  if (typeof originalDestination==='function') {
    root.gml_Script_s_get_destination=function(p,other) {
      var cont=controller(),football=ball(),pad=gp();
      var cpuReturner=!!(cpuReceivingPlayer(cont,p) &&
        football && Number(football.gmlstate)===BALL_HELD &&
        first(football.gmlholder)===p);
      if (!cpuReturner) {
        // offense-rework's destination wrapper already applies the dropback.
        // Invoking it again here makes it advance twice in a single step.
        return originalDestination.apply(this,arguments);
      }
      var previous=pad&&pad.gmlaxisl_force;
      if(pad)pad.gmlaxisl_force=0;
      try{
        var result=originalDestination.apply(this,arguments);
        if(!p.gmldead)steerCpuReturner(p,cont,football);
        return result;
      }finally{if(pad)pad.gmlaxisl_force=previous;}
    };
    if (root.RBC27 && root.RBC27.layer) root.RBC27.layer('s_get_destination', 'gameplay/kickoff', originalDestination);
  }

  function controlDirection(p) {
    if (!selected||p!==selected||phase!=='flight'&&phase!=='return'||
        p.gmldead || !isManual(controller())) return;
    var dx=0,dy=0;
    if (typeof root.keyboard_check==='function') {
      if (root.keyboard_check(37)||root.keyboard_check(65))dx--;
      if (root.keyboard_check(39)||root.keyboard_check(68))dx++;
      if (root.keyboard_check(38)||root.keyboard_check(87))dy--;
      if (root.keyboard_check(40)||root.keyboard_check(83))dy++;
    }
    var pad=gp();
    if (pad && numeric(pad.gmlaxisl_force,0)>0.2) {
      dx=numeric(pad.gmlaxisl_h,0);
      dy=numeric(pad.gmlaxisl_v,0);
    }
    if (mouseDrag && buttonDown() && root.g_pBuiltIn) {
      var sx=root.g_pBuiltIn.get_mouse_x()-mouseDrag.x;
      var sy=root.g_pBuiltIn.get_mouse_y()-mouseDrag.y;
      if (Math.hypot(sx,sy)>8) {dx=sx;dy=sy;}
    }
    if (Math.hypot(dx,dy)<0.2) return; // AI steers when no input.
    p.gmljdir=root.point_direction(p.x,p.y,p.x+dx,p.y+dy);
    p.gmljforce=1.2;
  }
  // Execute AFTER both native kickoff branches and the v3.1 post-catch AI,
  // including the later RBDefenseRework.updateDestination overwrite.
  ['gml_Script_s_aim_AI_kickoff','gml_Script_s_received_AI_kickoff'].forEach(function(key){
    var original=root[key];
    if (typeof original!=='function') return;
    root[key]=function(p,other){var result=original.apply(this,arguments);controlDirection(p);return result;};
  });

  var originalDrawController=root.gml_Object_obj_controller_Draw_72;
  if (typeof originalDrawController==='function') {
    root.gml_Object_obj_controller_Draw_72=function(inst,other) {
      var result=originalDrawController.apply(this,arguments);
      if (!isManual(controller())) return result;
      choices.forEach(function(p) {
        if (!eligible(p))return;
        var picked=p===selected || (phase==='select' && !!gp() && p===lastGamepadSelection);
        var highlight=picked ? root.make_color_rgb(255,75,75) :
          root.global.gmlc_routes_rb;
        root.draw_sprite_ext(p,asset(0x01000050),0,p.x,p.y,
          picked?3.05:2.75,picked?3.05:2.75,0,highlight,
          phase==='select'?1:picked?0.78:0.23);
      });
      return result;
    };
  }
  var originalDrawMeta=root.gml_Object_obj_metaball_Draw_0;
  if (typeof originalDrawMeta==='function') {
    root.gml_Object_obj_metaball_Draw_0=function(inst,other) {
      var result=originalDrawMeta.apply(this,arguments);
      if (!isManual(controller()) || !activeBall ||
          (phase!=='direction'&&phase!=='power'&&phase!=='launch') ||
          Number(activeBall.gmlstate)>2) return result;
      var kicker=first(activeBall.gmlholder);
      if (!kicker)return result;
      var x=numeric(activeBall.x,kicker.x),y=numeric(activeBall.y,kicker.y);
      var dir=lockedDirection!==null?lockedDirection:numeric(activeBall.gmldirec,0);
      if (!Number.isFinite(dir))return result;
      var len=310, coneLen=480, rad=Math.PI/180;
      var width=aimWidth||280;
      var tx=numeric(activeBall.gmlkickx,x+800);
      var top=-root.point_direction(x,y,tx,300-width);
      var bottom=-root.point_direction(x,y,tx,300+width);
      if (typeof root.draw_triangle==='function') {
        root.draw_set_colour(root.make_color_rgb(218,235,255));
        root.draw_set_alpha(0.21);
        root.draw_triangle(x,y,x+Math.cos(top*rad)*coneLen,
          y+Math.sin(top*rad)*coneLen,
          x+Math.cos(bottom*rad)*coneLen,
          y+Math.sin(bottom*rad)*coneLen,false);
        root.draw_set_alpha(0.45);
        root.draw_line_width(x,y,x+Math.cos(top*rad)*coneLen,
          y+Math.sin(top*rad)*coneLen,2);
        root.draw_line_width(x,y,x+Math.cos(bottom*rad)*coneLen,
          y+Math.sin(bottom*rad)*coneLen,2);
      }
      var ax=x+Math.cos(dir*rad)*len;
      var ay=y+Math.sin(dir*rad)*len;
      root.draw_set_colour(16777215);
      root.draw_set_alpha(0.9);
      root.draw_line_width(x,y,ax,ay,4);
      root.draw_sprite_ext(activeBall,asset(0x0100004d),0,ax,ay,
        0.93,0.93,-dir,16777215,0.95);
      root.draw_set_alpha(1);
      return result;
    };
  }


  // GameMaker records object-event FUNCTION POINTERS in JSON_game.GMObjects
  // before these extension scripts load. Assigning window.gml_Object_* alone
  // does NOT replace the already-registered event. Patch the event records
  // before GameMaker_Init builds the runtime objects.
  function installEvent(objectName,eventName,fn) {
    var objects=root.JSON_game && root.JSON_game.GMObjects;
    if (!objects || typeof fn!=='function') return false;
    for (var i=0;i<objects.length;i++) {
      if (objects[i] && objects[i].pName===objectName) {
        objects[i][eventName]=fn;
        return true;
      }
    }
    return false;
  }
  var controllerTickRegistered=installEvent('obj_controller','StepNormalEvent',
    root.gml_Object_obj_controller_Step_0);
  var controllerRingsRegistered=installEvent('obj_controller','DrawEventBegin',
    root.gml_Object_obj_controller_Draw_72);
  var arrowRegistered=installEvent('obj_metaball','DrawEvent',
    root.gml_Object_obj_metaball_Draw_0);
  if (!controllerTickRegistered||!controllerRingsRegistered||!arrowRegistered)
    console.warn('[RBC27 kickoff] Object event registration missing',
      {controllerTickRegistered:controllerTickRegistered,
       controllerRingsRegistered:controllerRingsRegistered,
       arrowRegistered:arrowRegistered});

  root.__rbc27UserKickoff=true;
  root.RBC27UserKickoff={
    version:'1.4',
    get enabled(){return enabled;},
    set enabled(value){enabled=false;clear();},
    debug:function(){
      var b=ball(),cont=controller(),k=b&&first(b.gmlholder);
      return {phase:phase,enabled:enabled,down:cont&&cont.gmldown,
        kicking:cont&&cont.gmlkicking,ballState:b&&b.gmlstate,
        selectedSlot:selected&&selected.gmlinum,
        previewSlot:lastGamepadSelection&&lastGamepadSelection.gmlinum,
        gamepadSlot:gp()&&gp().gmlslot,
        choices:choices.map(function(p){return p.gmlinum;}),
        kickerName:k&&k.gmlpos_name2,kickerIsStar:!!(k&&k.gmlpmap&&k.gmlpmap!==-4),
        kickerPower:k&&k.gmlmy_kick_power,kickerAccuracy:k&&k.gmlmy_kick_skill,
        barPower:b&&b.gmlkickpow,lockedDirection:lockedDirection,
        currentDirection:b&&b.gmldirec,aimWidth:aimWidth,
        possession:cont&&cont.gmlpossession,human:cont&&cont.gmlhuman_team,
        kickLimitApplied:kickLimitApplied,
        kickOutOfBounds:kickOutOfBounds,outOfBoundsPenalties:outOfBoundsPenalties,
        userKicks:userKicks,returns:catches};
    }
  };
  if (root.RBC27SpecialTeamsAI) root.RBC27SpecialTeamsAI.userKickoff = root.RBC27UserKickoff;
  // Numeric GameMaker script dispatch sometimes holds the original function
  // rather than looking up the patched window property on each invocation.
  if (root.JSON_game && Array.isArray(root.JSON_game.Scripts)) {
    [[1942,'gml_Script_s_kick_off'],
     [131,'gml_Script_s_cpu_is_kicking_off'],
     [1748,'gml_Script_s_check_ball_position'],
     [2109,'gml_Script_s_start_replay'],
     [1846,'gml_Script_s_get_destination'],
     // Native script_execute caches this entry separately from the global
     // function used by player Step. Suppress human input on CPU returners.
     [1848,'gml_Script_s_check_human_control']]
      .forEach(function(entry) {
        if (typeof root[entry[1]] === 'function')
          root.JSON_game.Scripts[entry[0]]=root[entry[1]];
      });
  }
  console.info('[RBC27 special teams] user kickoff v1.4: sideline OOB own 35 + touchback own 25');
})(typeof window!=='undefined'?window:null);
