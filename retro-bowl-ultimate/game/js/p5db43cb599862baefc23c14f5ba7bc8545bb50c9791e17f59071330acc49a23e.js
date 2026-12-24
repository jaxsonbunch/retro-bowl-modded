/* RBC27 live CPU punt / user punt return.
 * Shares the kickoff ball, player instances, return catch and replay pipeline.
 * No punt out-of-bounds penalty: the ball is spotted where it goes dead.
 * Split out of html5game/v2/special-teams-ai.js (Dec 2026 cleanup); code unchanged.
 */
(function(root) {
  'use strict';
  if (!root || root.__rbc27PuntReturn || !root.RBDefense ||
      typeof root.gml_Script_s_set_up_kickoff !== 'function') return;

  var CONT=0x69, MASTER=0x62, OFFENSE=0x6c, DEFENSE=0x6d;
  var active=null, punts=0, catches=0, completed=0, userPunts=0;
  var cpuReturnContext=null;
  function num(v, fallback) {
    var n=Number(v); return Number.isFinite(n)?n:fallback;
  }
  function clamp(n,lo,hi) {return Math.max(lo,Math.min(hi,n));}
  function instances(handle) {
    if (handle == null || handle === -4 || !root.GetWithArray) return [];
    try {
      var a=root.GetWithArray(handle);
      return Array.isArray(a)?a:a&&typeof a==='object'?Object.keys(a).map(function(k){return a[k];}):[];
    } catch (_) {return [];}
  }
  function first(handle) {return instances(handle)[0]||null;}
  function asset(id) {return typeof root.YYASSET_REF==='function'?root.YYASSET_REF(id):id;}
  function controller() {return first(asset(CONT));}
  function football() {return root.global?first(root.global.gmlmaster_ball):null;}
  function now() {return root.g_pBuiltIn&&root.g_pBuiltIn.get_current_time?
    root.g_pBuiltIn.get_current_time():0;}
  function onlineHeadToHead() {
    return root.RBC27.online();
  }
  function enabled(phase) {
    // Both online teams are human-controlled. Local dynasty preferences
    // must not turn their live punt into a simulated H/H punt.
    var online=onlineHeadToHead();
    if (online || phase==='punt') return false;
    if (!online && typeof root.rb_phase_enabled==='function' &&
        !root.rb_phase_enabled(phase || 'punt_return'))return false;
    if (!online && root.global && root.global.rbSpecialTeamsMode===false) return false;
    var m=first(asset(MASTER));
    if (!m || m.gmlgamepractice || m.gmlqb_mode) return false;
    if (!online && m.gmlmap_options && root.ds_map_exists && root.ds_map_find_value) {
      try {
        if(root.ds_map_exists(m.gmlmap_options,'rb_special_teams') &&
           !root.ds_map_find_value(m.gmlmap_options,'rb_special_teams'))return false;
      } catch (_) {}
    }
    return true;
  }
  // Exhibition live punts require exactly one human controller.
  // -1 means both teams are controlled by people.
  function exhibitionHasCpuOpponent() {
    if (!root.global || !root.global.gmlexhibition) return true;
    // Only the online bridge overrides the offline H/H punt restriction.
    if (onlineHeadToHead()) return true;
    var m = first(asset(MASTER));
    return !!m && (Number(m.gmlplayerteamindex) === 0 ||
      Number(m.gmlplayerteamindex) === 1);
  }
  // Preserve the sideline dead-ball transaction even when native kickoff
  // bookkeeping clears down 99 or the kicking flag before the alarm.
  function pendingPuntOob(cont,tx) {
    if(!cont || !tx || cont.rbLivePunt!==tx || tx.ball!==football() ||
       tx.phase!=='flight')return false;
    if(tx.sidelineOob)return true;
    var b=tx.ball;
    if(num(b.gmlstate,0)===8 && (num(b.y,300)<132||num(b.y,300)>468)){
      queuePuntOob(cont,tx);
      return true;
    }
    return false;
  }
  // Native position checking normally arranges the dead-ball alarm. Since
  // our sideline override bypasses that path, explicitly stop the ball and
  // arm the controller's next alarm. Latch the spot before any other event
  // can move the football, and never re-arm on subsequent position checks.
  function queuePuntOob(cont,tx) {
    if(tx.sidelineOob)return;
    var b=tx.ball;
    tx.sidelineOob=true;
    tx.sidelineX=Math.round(num(b.gmlxdead,0)||num(b.x,tx.lineX));
    tx.sidelineY=Math.round(num(b.y,tx.hashY));
    b.gmlstate=8;
    b.gmlxdead=tx.sidelineX;b.gmlydead=tx.sidelineY;
    b.gmlis_dead=true;b.gmlvelocity=0;b.gmlzvel=0;
    cont.gmly_down=tx.sidelineY;
    if(cont.alarm)cont.alarm[0]=1;
  }
  function live(cont) {
    if(pendingPuntOob(cont,active))return true;
    if(!active || !cont || cont.rbLivePunt!==active ||
       num(cont.gmlstate,0)!==2 || num(cont.gmldown,0)!==99)
      return false;
    var possession=num(cont.gmlpossession,-1);
    var kicking=num(cont.gmlkicking,0);
    if(kicking===3 && possession===active.kickingTeam)return true;
    // The native kickoff code can hand the ball to the receiving team
    // BEFORE a punt is caught (a rolling, unfielded or touchback punt).
    // Requiring a recorded catch here abandons the transaction and lets
    // the native dead-ball alarm award possession a second time.
    return !!(active.ball && (active.phase==='flight' ||
      active.phase==='return') &&
      possession===active.receivingTeam && (kicking===0 || kicking===3));
  }
  // Prevent a native callback from handing the same live punt back to the
  // kicking team after the receiver already owns it. Normal drives and
  // native kickoffs continue to use the original possession handler.
  var previousPuntPossessionChange=root.gml_Script_s_change_possession;
  if(typeof previousPuntPossessionChange==='function'){
    root.gml_Script_s_change_possession=function(cont,other){
      var tx=active;
      if(tx && cont && cont.rbLivePunt===tx &&
         (num(cont.gmldown,0)===99 || pendingPuntOob(cont,tx)) &&
         (tx.phase==='flight'||tx.phase==='return') &&
         num(cont.gmlpossession,-1)===tx.receivingTeam){
        console.info('[RBC27 punt] Suppressed duplicate receiving possession handoff');
        return;
      }
      return previousPuntPossessionChange.apply(this,arguments);
    };
    if (root.RBC27 && root.RBC27.layer) root.RBC27.layer('s_change_possession', 'gameplay/punt', previousPuntPossessionChange);
    var puntPossessionScripts=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(puntPossessionScripts))
      for(var pci=0;pci<puntPossessionScripts.length;pci++)
        if(puntPossessionScripts[pci]===previousPuntPossessionChange)
          puntPossessionScripts[pci]=root.gml_Script_s_change_possession;
  }
  // Player strength alone does not govern pancakes: live contact pressure
  // also uses tackleStrengthBonus. Reduce only the PUNTING team's blockers,
  // leaving return-team blocking, normal offense and actual tackles intact.
  // Tackling is owned by html5game/mod/gameplay/tackling.js; this is one of
  // its 'tackle.strength' modifiers.
  if(root.RBC27)
    root.RBC27.modifiers('tackle.strength').add('puntCoverage',function(bonus,ctx) {
      var attacker=ctx.attacker,target=ctx.target,ball=ctx.ball,cont=ctx.cont;
      if(live(cont||controller()) && attacker && target &&
         attacker.rbPuntSide==='kick' && target.rbPuntSide==='return' &&
         (!ball || ball.gmlholder!==attacker.id)) {
        if(attacker.rbPuntRole==='line')return bonus*0.25;
        if(attacker.rbPuntRole==='shield' ||
           attacker.rbPuntRole==='back-shield')return bonus*0.50;
      }
      return bonus;
    });
  // Resolve the real punting team's name from the game team map.
  function puntTeamName(cont,index) {
    var team=cont && cont.gmlteam && cont.gmlteam[index],name='';
    try {if(team && root.ds_map_find_value)
      name=root.ds_map_find_value(team,'name')||'';
    } catch (_) {}
    if(!name && cont && cont.gmlteam_name)
      name=cont.gmlteam_name[index]||'';
    return String(name||'Opponent').trim();
  }
  // Confirm only on a NEW input, never the click carried over from 4th down.
  function puntConfirmed(tx) {
    var pad=null;
    try {if(root.RBDefense && typeof root.RBDefense.gamepad==='function')
      pad=root.RBDefense.gamepad();} catch (_) {}
    if(!pad && root.global)pad=root.global.gmlgp;
    var slot=pad?num(pad.gmlslot,-1):-1;
    var select=root.global && root.global.gmlgp_select;
    var heldMouse=!!(root.mouse_check_button && root.mouse_check_button(1));
    var heldPad=!!(slot>=0 && root.gamepad_button_check &&
      (root.gamepad_button_check(slot,32769) ||
        (select!=null && root.gamepad_button_check(slot,select))));
    var heldKey=!!(root.keyboard_check &&
      (root.keyboard_check(13)||root.keyboard_check(32)));
    if(!tx.confirmArmed) {
      if(!heldMouse && !heldPad && !heldKey)tx.confirmArmed=true;
      return false;
    }
    var click=!!(root.mouse_check_button_pressed && root.mouse_check_button_pressed(1));
    var padConfirm=!!(slot>=0 && root.gamepad_button_check_pressed &&
      (root.gamepad_button_check_pressed(slot,32769) ||
        (select!=null && root.gamepad_button_check_pressed(slot,select))));
    var keyConfirm=!!(root.keyboard_check_pressed &&
      (root.keyboard_check_pressed(13)||root.keyboard_check_pressed(32)));
    return click||padConfirm||keyConfirm;
  }
  function roleOf(map) {
    var tag='';
    try {tag=String(root.ds_map_find_value(map,'rb_depth_pos')||'').toUpperCase();}catch (_) {}
    var pos=num(root.ds_map_find_value(map,'position'),0);
    if(tag) return tag;
    return ({1:'QB',2:'RB',3:'TE',4:'WR',5:'OL',6:'DL',
      7:'OLB',8:'DB',9:'S',10:'K'})[pos]||'';
  }
  function rating(map,key) {
    if(!map || map===-4) return 1;
    try {
      if(typeof root.gml_Script_s_get_attribute==='function')
        return clamp(num(root.gml_Script_s_get_attribute(null,null,map,key),1),1,10);
    } catch (_) {}
    try {return clamp(num(root.ds_map_find_value(map,key),1),1,10);}catch(_){return 1;}
  }
  function eligibleMap(map) {
    if(!map || map===-4)return false;
    try {
      if (num(root.ds_map_find_value(map,'condition'),1)<0 ||
          root.ds_map_find_value(map,'backup') ||
          root.ds_map_find_value(map,'rb_reserve') ||
          root.ds_map_find_value(map,'redshirt'))return false;
      if(typeof root.gml_Script_s_player_benched==='function' &&
         root.gml_Script_s_player_benched(null,null,map))return false;
    } catch (_) {return false;}
    return true;
  }
  // Unique roster assignment for each special-teams unit.
  function rosterScore(map,priority) {
    var speed=rating(map,'speed'), strength=rating(map,'strength'),
      skill=rating(map,'skill'), stamina=rating(map,'stamina');
    var average=(speed+strength+skill+stamina)/4;
    var metrics={speed:speed,strength:strength,skill:skill,
      stamina:stamina,average:average,shield:strength+average,
      rush:strength+speed};
    return priority.map(function(key){return metrics[key]||0;});
  }
  // Priority values compare lexicographically; PR keeps the previous
  // speed -> stamina -> strength -> skill selection order.
  function bestRosterPlayer(cont,team,roles,used,priority) {
    var roster=cont.gmlteam_roster&&cont.gmlteam_roster[team];
    if (!roster || roster===-4 || !root.ds_list_size || !root.ds_list_find_value)
      return null;
    var best=null,score=null,n=0;
    try {n=root.ds_list_size(roster);}catch(_){return null;}
    for(var i=0;i<n;i++) {
      var map;
      try {map=root.ds_list_find_value(roster,i);}catch(_){continue;}
      if(!eligibleMap(map) || (used&&used.indexOf(map)>=0) ||
         roles.indexOf(roleOf(map))<0)continue;
      var attrs=rosterScore(map,priority||['speed','stamina','strength','skill']);
      var better=!best;
      if(best)for(var k=0;k<attrs.length;k++) {
        if(attrs[k]!==score[k]){better=attrs[k]>score[k];break;}
      }
      if(better){best=map;score=attrs;}
    }
    return best;
  }
  function assignRosterPlayer(cont,team,p,roles,used,priority,label) {
    var map=bestRosterPlayer(cont,team,roles,used,priority);
    if(map) {
      used.push(map);
      bindStar(p,map,label||roles[0]);
    }
    return map;
  }
  function bindStar(p,map,posLabel) {
    if(!p || !map)return;
    p.gmlpmap=map;
    // Native star visuals use this flag for RED CPU roster markers.
    p.rbPuntRosterStar=true;
    p.rbCpuRosterStar=p.rbPuntSide===(active&&active.humanKick?'return':'kick');
    try {
      var firstName=String(root.ds_map_find_value(map,'fname')||'');
      var lastName=String(root.ds_map_find_value(map,'lname')||'');
      p.gmlpos_name2=(firstName?firstName.charAt(0)+'.':'')+lastName;
      p.gmlpos_name=p.gmlpos_name2+' ['+posLabel+']';
    } catch (_) {}
    var speed=rating(map,'speed'),strength=rating(map,'strength'),
      skill=rating(map,'skill'),stamina=rating(map,'stamina');
    p.gmlskill=skill;p.gmlstamina=stamina;
    p.rbGameplaySpeed=speed;
    // The native kickoff initialized appearances before our punt roster
    // assignment; reuse the normal profile skin when one is available.
    if(root.gml_Script_s_get_skin_colour_by_index &&
       root.color_get_red && root.color_get_green && root.color_get_blue) {
      try {
        var skin=Number(root.ds_map_find_value(map,'skin'));
        if(Number.isFinite(skin) && skin>=0 && skin<=2) {
          var color=root.gml_Script_s_get_skin_colour_by_index(p,p,skin);
          p.gmlcol_skin_r=root.color_get_red(color)/255;
          p.gmlcol_skin_g=root.color_get_green(color)/255;
          p.gmlcol_skin_b=root.color_get_blue(color)/255;
        }
      } catch (_) {}
    }
    if(posLabel==='PR') {
      // Keep original returner speed and strength calibration.
      p.gmlmy_accel=0.062+0.0058*speed;
      p.gmlstrength=1+0.20*strength;
    } else if(posLabel==='P') {
      p.gmlmy_kick_skill=skill;
      p.gmlmy_kick_power=0.065+0.001235*strength;
    } else {
      // Native kickoff's 12/13 positions do not use ordinary roster ratings.
      p.gmlmy_accel=num(p.gmlmy_accel,0.085)*(0.78+0.044*speed);
      p.gmlstrength=num(p.gmlstrength,5)*(0.73+0.052*strength);
      if(Number.isFinite(Number(p.gmlmy_tackle_limit)))
        p.gmlmy_tackle_limit*=0.84+0.025*skill;
    }
  }
  function position(p, x, y, facing, role, isPunting) {
    if(!p)return;
    p.x=clamp(x,115,2485);
    p.y=clamp(y,145,455);
    p.hspeed=0;p.vspeed=0;p.gmljforce=0;
    p.rbPuntRole=role;
    p.rbPuntSide=isPunting?'kick':'return';
    p.rbPuntPeelAt=0;p.rbPuntPeeling=false;
    // Reused kickoff actors must not retain a previous player's label.
    // Incomplete roster slots remain nameless generic players.
    p.gmlpmap=-4;p.gmlpos_name2='';p.gmlpos_name='';
    p.gmlpos_name3='';
    p.rbPuntRosterStar=false;p.rbCpuRosterStar=false;
    p.rbDefensiveRosterStar=false;
    // CPU coverage actors all wear the team red marker. A player without
    // a real profile remains generic (no fake player map/name).
    p.rbPuntCpuMarker=isPunting?!active.humanKick:!!active.humanKick;
    p.gmlfacing=facing;
    p.image_xscale=facing*2;
    p.gmlgoalline_attack=facing===1?2300:300;
    p.gmlgoalline_defend=facing===1?300:2300;
    p.gmlposition=role==='punter'?1:role==='returner'?14:isPunting?12:13;
  }
  // Native punt animation helpers; change only the live punt actors.
  function standGunners(tx,cont) {
    if(!tx||!tx.gunners)return;
    tx.gunners.forEach(function(p) {
      if(!p||p.gmldead)return;
      if(num(p.gmlanim,-1)!==0||num(p.image_index,-1)!==0) {
        if(root.gml_Script_s_set_anim)
          try {root.gml_Script_s_set_anim(p,cont,0);}catch(_){}
        p.gmlanim=0;p.image_index=0;p.image_speed=0;
        if(root.gml_Script_s_spr_from_bt)
          try {p.sprite_index=root.gml_Script_s_spr_from_bt(
            p,cont,asset(0x01000025),p.gmlbody_type);}catch(_){}
      }
    });
  }
  function startPunterReach(tx,cont,t) {
    var p=tx.punter;
    if(!p||tx.reachStarted)return;
    tx.reachStarted=t;
    // Native 10: jump high with both arms reaching up for the snap.
    if(root.gml_Script_s_set_anim)
      try {root.gml_Script_s_set_anim(p,cont,10);}catch(_){}
    if(num(p.gmlanim,-1)!==10) {
      p.gmlanim=10;
      if(root.gml_Script_s_spr_from_bt)
        try {p.sprite_index=root.gml_Script_s_spr_from_bt(
          p,cont,asset(0x01000037),p.gmlbody_type);}catch(_){}
      p.image_index=0;
    }
    // Slow the native reaching frames as well as the vertical leap.
    p.image_speed=0.55;
    p.gmljforce=0;
  }
  function updatePunterReach(tx,cont,t) {
    if(!tx.reachStarted||tx.reachFinished)return;
    var p=tx.punter;
    if(!p)return;
    var fraction=clamp((t-tx.reachStarted)/400,0,1);
    if(num(p.gmlanim,-1)===10)p.image_speed=0.55;
    p.gmlz=12*Math.sin(fraction*Math.PI);
    if(fraction>=1) {
      p.gmlz=0;tx.reachFinished=true;
      if(num(p.gmlanim,-1)===10&&root.gml_Script_s_set_anim)
        try {root.gml_Script_s_set_anim(p,cont,0);}catch(_){}
    }
  }
  function formation(cont,tx) {
    var punt=instances(asset(DEFENSE)).sort(function(a,b){return num(a.gmlinum,0)-num(b.gmlinum,0);});
    var ret=instances(asset(OFFENSE)).sort(function(a,b){return num(a.gmlinum,0)-num(b.gmlinum,0);});
    if(punt.length!==11 || ret.length!==11)return false;
    var d=tx.kickerDir, x=tx.lineX, y=tx.hashY;
    var backLimit=(d===1?x-125:2475-x)/20;
    var depth=clamp(Math.min(14,backLimit),2,14);
    var shieldDepth=clamp(Math.min(7,depth-1.5),0.5,7);
    // Third shield is another 2 yards back, unless the endzone is close.
    tx.backShieldDepth=Math.max(shieldDepth+0.5,
      Math.min(shieldDepth+2.5,depth-1));
    tx.punterDepth=depth;
    var ol=[-52,-26,0,26,52];
    position(punt[0],x-d*depth*20,y,d,'punter',true);
    for(var i=0;i<5;i++)
      position(punt[i+1],x-d*10,y+ol[i],d,'line',true);
    // Numbers are 7-10 actual FIELD-WIDTH yards in from the sidelines:
    // playable width is 336px for about 53.3 yards (6.3px per yard).
    position(punt[6],x-d*12,185,d,'gunner',true);
    position(punt[7],x-d*12,415,d,'gunner',true);
    position(punt[8],x-d*shieldDepth*20,y-26,d,'shield',true);
    position(punt[9],x-d*shieldDepth*20,y+26,d,'shield',true);
    position(punt[10],x-d*tx.backShieldDepth*20,
      y+(y<300?26:-26),d,'back-shield',true);

    var rush=[-64,-38,-12,12,38,64];
    for(i=0;i<6;i++)position(ret[i],x+d*22,y+rush[i],-d,'rush',false);
    position(ret[6],x+d*20,185,-d,'jam',false);
    position(ret[7],x+d*20,415,-d,'jam',false);
    position(ret[8],x+d*150,y-50,-d,'safety',false);
    position(ret[9],x+d*150,y+50,-d,'safety',false);
    position(ret[10],x+d*840,y,-d,'returner',false);
    tx.punter=punt[0];tx.returner=ret[10];
    tx.puntPlayers=punt;tx.returnPlayers=ret;
    tx.gunners=[punt[6],punt[7]];
    // Reuse the kickoff selection flow, but only offer two gunners
    // and the central shield: the punter and the returners are AI-owned.
    tx.choices=[punt[6],punt[7],punt[10]];
    tx.selected=null;tx.preview=tx.choices[0];
    tx.jammers=[ret[6],ret[7]];
    var kickingUsed=[],receivingUsed=[];
    var punterMap=assignRosterPlayer(cont,tx.kickingTeam,punt[0],
      ['P'],kickingUsed,['skill','strength'],'P');
    // Retain older/exhibition roster fallback for a missing P position.
    if(!punterMap)punterMap=assignRosterPlayer(cont,tx.kickingTeam,punt[0],
      ['K'],kickingUsed,['skill','strength'],'P');

    // Reserve the returner BEFORE any defensive backs. A DB selected as
    // PR must not also occupy a jammer spot.
    // The KR the user picked on the player profile returns punts too
    // (kickoff.js owns that pick); otherwise the fastest WR/RB/DB.
    var chosenKr=root.RBC27KickReturner&&
      root.RBC27KickReturner.chosen(cont,tx.receivingTeam);
    var returnMap=null;
    if(chosenKr) {
      receivingUsed.push(chosenKr);
      bindStar(ret[10],chosenKr,'PR');
      returnMap=chosenKr;
    } else returnMap=assignRosterPlayer(cont,tx.receivingTeam,ret[10],
      ['WR','RB','DB'],receivingUsed,
      ['speed','stamina','strength','skill'],'PR');

    // Five punt linemen: TE / LB / OL long snapper / LB / LB.
    // Choose the best snapping OL by skill then strength.
    var lineRoles=[['TE'],['OLB','MLB','LB'],['OL'],
      ['OLB','MLB','LB'],['OLB','MLB','LB']];
    for(i=0;i<5;i++) {
      var priority=i===2?['skill','strength','average']:
        i===0?['strength','average','speed']:
        ['rush','average','strength'];
      assignRosterPlayer(cont,tx.kickingTeam,punt[i+1],lineRoles[i],
        kickingUsed,priority,i===2?'LS':i===0?'TE':'LB');
    }
    // Strongest remaining offensive/defensive linemen form the 3-man
    // punt shield. Defensive backs play the two gunner slots.
    for(i=8;i<=10;i++)
      assignRosterPlayer(cont,tx.kickingTeam,punt[i],
        ['OL','DL'],kickingUsed,
        ['shield','strength','average','stamina'],'SH');
    for(i=6;i<=7;i++)
      assignRosterPlayer(cont,tx.kickingTeam,punt[i],
        ['DB'],kickingUsed,['speed','stamina','skill'],'DB');

    // Return unit: two fastest DL and four available linebackers rush,
    // two DBs jam the gunners, and two safeties remain back.
    for(i=0;i<2;i++)
      assignRosterPlayer(cont,tx.receivingTeam,ret[i],
        ['DL'],receivingUsed,['speed','stamina','strength','skill'],'DL');
    for(i=2;i<6;i++)
      assignRosterPlayer(cont,tx.receivingTeam,ret[i],
        ['OLB','MLB','LB'],receivingUsed,['rush','average','speed'],'LB');
    for(i=6;i<8;i++)
      assignRosterPlayer(cont,tx.receivingTeam,ret[i],
        ['DB'],receivingUsed,['speed','stamina','skill'],'DB');
    for(i=8;i<10;i++)
      assignRosterPlayer(cont,tx.receivingTeam,ret[i],
        ['S'],receivingUsed,['speed','skill','stamina'],'S');

    // Do this AFTER star ratings have been bound, so rostered TE/LBs
    // cannot undo the weaker blocking of the five punt linemen.
    for(i=1;i<=5;i++) {
      var lineman=punt[i];
      lineman.gmlstrength=num(lineman.gmlstrength,1)*0.225;
      if(Number.isFinite(Number(lineman.gmlmy_tackle_limit)))
        lineman.gmlmy_tackle_limit*=0.35;
    }
    // The shield's resistance was untouched by the old line-only nerf.
    for(i=8;i<=10;i++) {
      var shield=punt[i];
      if(Number.isFinite(Number(shield.gmlmy_tackle_limit)))
        shield.gmlmy_tackle_limit*=0.55;
    }
    tx.puntStarCount=kickingUsed.length;
    tx.returnStarCount=receivingUsed.length;
    tx.punterMap=punterMap;
    tx.power=punterMap?rating(punterMap,'strength'):5;
    tx.accuracy=punterMap?rating(punterMap,'skill'):5;
    tx.returnSpeed=returnMap?rating(returnMap,'speed'):5;
    standGunners(tx,cont);
    return true;
  }
  function begin(cont,other,humanKick) {
    if(humanKick||onlineHeadToHead())return false;
    var d=num(cont.gmldrivedir,1)===-1?-1:1;
    var spot=num(cont.gmlscrimmage,-20);
    var y=root.RBOffenseRework?.proSnapY?.(cont) ?? clamp(num(cont.gmly_down,cont.gmly_scrim||300),192,408);
    var tx={phase:'setup',humanKick:!!humanKick,
      kickingTeam:num(cont.gmlpossession,0),
      humanTeam:num(cont.gmlhuman_team,-1),
      masterTeam:num((first(asset(MASTER))||{}).gmlplayerteamindex,-1),
      receivingTeam:1-num(cont.gmlpossession,0),kickerDir:d,receiverDir:-d,
      spot:spot,lineX:1300+spot*20*d,hashY:y,started:now(),
      caughtAt:0,flightAt:0,landingX:0,landingY:0,returned:false,
      confirmArmed:false};
    cont.rbLivePunt=tx;active=tx;
    cont.rbKickoffOutOfBoundsPending=null;
    if(cont.alarm&&cont.alarm.length>1)cont.alarm[1]=0;
    if(root.RBDefense&&typeof root.RBDefense.clearScoringTransition==='function')
      root.RBDefense.clearScoringTransition();
    cont.gmldrivedir=-d; // native kickoff player roles face the RECEIVER
    cont.gmldown=99;cont.gmlstate=2;
    try {root.gml_Script_s_set_up_kickoff(cont,other);}catch(e) {
      console.warn('[RBC27 punt] Could not set up live punt',e);
      active=null;cont.rbLivePunt=null;
      cont.gmldrivedir=d;cont.gmldown=4;cont.gmlscrimmage=spot;
      return false;
    }
    cont.gmlkicking=3;
    cont.gmlscrimmage=spot;
    cont.gmlx_scrim=tx.lineX;
    cont.gmlx_yards=tx.lineX+num(cont.gmlyards,10)*20*d;
    cont.gmly_scrim=y;
    if(!formation(cont,tx)) {
      active=null;cont.rbLivePunt=null;
      cont.gmldrivedir=d;cont.gmldown=4;cont.gmlkicking=0;
      cont.gmlscrimmage=spot;
      return false;
    }
    var b=football();
    if(!b) {
      active=null;cont.rbLivePunt=null;
      cont.gmldrivedir=d;cont.gmldown=4;cont.gmlkicking=0;
      cont.gmlscrimmage=spot;
      return false;
    }
    tx.ball=b;
    b.gmlstate=0;b.gmlholder=tx.punter.id;
    b.gmllast_touched_by=-4;b.gmlis_dead=false;
    b.gmlheight=1;b.gmlvelocity=0;b.gmlzvel=0;b.gmlbouncecount=0;
    b.x=tx.lineX;b.y=tx.hashY;
    cont.gmlplaystart_time=now();
    cont.gmlcomm_proceed=false;
    tx.prompt=puntTeamName(cont,tx.kickingTeam)+' DECIDES TO PUNT';
    cont.gmltap_msg=tx.prompt;
    tx.phase=humanKick?'select':'presnap';
    tx.inputArmed=false;tx.releaseInput=false;tx.padLatched=false;
    tx.aimFlip=1;tx.aimY=y;tx.aimDirection=0;
    tx.aimWidth=235+(10-clamp(tx.accuracy,1,10))*8;
    tx.manualPower=55;
    if(humanKick){
      cont.gmltap_msg='SELECT A PUNT COVERAGE PLAYER';
      userPunts++;
    }
    punts++;
    console.info('[RBC27 punt] live return setup',tx.kickingTeam,'to',
      tx.receivingTeam,'LOS',spot,'punter',tx.punter.gmlpos_name2,
      'returner',tx.returner.gmlpos_name2);
    return true;
  }
  function cancel(cont) {
    if(cont && active && cont.rbLivePunt===active) cont.rbLivePunt=null;
    active=null;
  }
  // Same three stages as manual kickoff, with the restricted punt unit.
  function pad() {
    if(root.RBDefense&&typeof root.RBDefense.gamepad==='function')
      try {var p=root.RBDefense.gamepad();if(p)return p;}catch(_){}
    var p=root.global&&root.global.gmlgp;
    return p&&num(p.gmlslot,-1)>=0?p:null;
  }
  function padStick(p) {
    if(root.RBDefense&&typeof root.RBDefense.padStick==='function')
      try {return root.RBDefense.padStick(p);}catch(_){}
    var x=num(p&&p.gmlaxisl_h,0),y=num(p&&p.gmlaxisl_v,0);
    if(root.gamepad_axis_value&&p) {
      x=num(root.gamepad_axis_value(p.gmlslot,32785),x);
      y=num(root.gamepad_axis_value(p.gmlslot,32786),y);
    }
    return {x:x,y:y,mag:Math.hypot(x,y)};
  }
  function pressed() {
    var p=pad(),select=root.global&&root.global.gmlgp_select;
    return !!((root.mouse_check_button_pressed&&root.mouse_check_button_pressed(1)) ||
      (root.keyboard_check_pressed&&(root.keyboard_check_pressed(13) ||
       root.keyboard_check_pressed(32))) ||
      (p&&root.gamepad_button_check_pressed&&
       (root.gamepad_button_check_pressed(p.gmlslot,32769) ||
        (select!=null&&root.gamepad_button_check_pressed(p.gmlslot,select)))));
  }
  function held() {
    var p=pad(),select=root.global&&root.global.gmlgp_select;
    return !!((root.mouse_check_button&&root.mouse_check_button(1)) ||
      (root.keyboard_check&&(root.keyboard_check(13)||root.keyboard_check(32))) ||
      (p&&root.gamepad_button_check&&
       (root.gamepad_button_check(p.gmlslot,32769) ||
        (select!=null&&root.gamepad_button_check(p.gmlslot,select)))));
  }
  function steerSelected(p,tx) {
    if(!tx.humanKick||tx.selected!==p||p.gmldead)return;
    var dx=0,dy=0;
    if(root.keyboard_check){
      if(root.keyboard_check(37)||root.keyboard_check(65))dx--;
      if(root.keyboard_check(39)||root.keyboard_check(68))dx++;
      if(root.keyboard_check(38)||root.keyboard_check(87))dy--;
      if(root.keyboard_check(40)||root.keyboard_check(83))dy++;
    }
    var gp=pad(),stick=gp&&padStick(gp);
    if(stick&&stick.mag>0.2){dx=stick.x;dy=stick.y;}
    if(Math.hypot(dx,dy)<0.2)return;
    drive(p,p.x+dx*100,p.y+dy*100,1.2);
  }
  function steerCpuReturner(p,cont,b) {
    var ai=root.RBDefense;
    if(!ai||typeof ai.steerCarrier!=='function'){
      drive(p,p.x+active.receiverDir*100,p.y,1);return;
    }
    if(!cpuReturnContext||Object.getPrototypeOf(cpuReturnContext)!==ai) {
      cpuReturnContext=Object.create(ai);
      cpuReturnContext.liveSnap=true;
      cpuReturnContext.playing=function(){return true;};
      cpuReturnContext.clockSituation=function(){
        return {mode:'normal',seconds:Infinity,margin:0};
      };
    }
    ai.steerCarrier.call(cpuReturnContext,p,cont,b);
  }
  function userInput(tx,cont,t) {
    if(!tx.humanKick)return;
    if(tx.phase==='flight'||tx.phase==='return') {
      // In online games an ordinary touch/swipe is movement input. The
      // selected coverage player must not cycle on every new swipe.
      // Offline manual punts retain their original cycle-on-confirm behavior.
      if(!onlineHeadToHead() && pressed()) {
        var index=tx.choices.indexOf(tx.selected);
        tx.selected=tx.choices[(index+1+tx.choices.length)%tx.choices.length];
        tx.preview=tx.selected;
      }
      return;
    }
    if(tx.phase!=='select'&&tx.phase!=='direction'&&tx.phase!=='power')return;
    if(!tx.inputArmed) {
      if(!held())tx.inputArmed=true;
      return;
    }
    if(tx.releaseInput) {
      if(!held())tx.releaseInput=false;
      return;
    }
    if(tx.phase==='select') {
      var gp=pad(),stick=gp&&padStick(gp);
      if(stick&&stick.mag<0.3)tx.padLatched=false;
      else if(stick&&stick.mag>=0.55&&!tx.padLatched){
        tx.padLatched=true;
        var origin=tx.preview||tx.choices[0],best=null,score=-Infinity;
        tx.choices.forEach(function(p){
          if(p===origin)return;
          var dx=p.x-origin.x,dy=p.y-origin.y;
          var projected=dx*stick.x+dy*stick.y;
          var lateral=Math.abs(dx*stick.y-dy*stick.x);
          var s=projected-1.65*lateral-0.08*Math.hypot(dx,dy);
          if(projected>2 && s>score){best=p;score=s;}
        });
        if(best)tx.preview=best;
      }
      if(!pressed())return;
      var candidate=null;
      if(root.mouse_check_button_pressed&&root.mouse_check_button_pressed(1)&&
         root.g_pBuiltIn&&root.g_pBuiltIn.get_mouse_x) {
        var mx=root.g_pBuiltIn.get_mouse_x(),my=root.g_pBuiltIn.get_mouse_y();
        var closest=38;
        tx.choices.forEach(function(p) {
          var d=Math.hypot(p.x-mx,p.y-my);
          if(d<closest){closest=d;candidate=p;}
        });
        if(!candidate)return;
      }
      tx.selected=candidate||tx.preview||tx.choices[0];
      tx.phase='direction';tx.releaseInput=true;
      cont.gmltap_msg='SELECT PUNT DIRECTION';
      return;
    }
    if(tx.phase==='direction') {
      // Use kickoff's swinging aim, here based on the punter's accuracy.
      var speed=clamp(12.7-0.83*tx.accuracy,4.3,12);
      tx.aimY+=tx.aimFlip*speed;
      if(tx.aimY>tx.hashY+tx.aimWidth){
        tx.aimY=tx.hashY+tx.aimWidth;tx.aimFlip=-1;
      } else if(tx.aimY<tx.hashY-tx.aimWidth){
        tx.aimY=tx.hashY-tx.aimWidth;tx.aimFlip=1;
      }
      var targetX=tx.punter.x+tx.kickerDir*800;
      tx.aimDirection=Math.atan2(tx.aimY-tx.punter.y,
        targetX-tx.punter.x)*180/Math.PI;
      tx.ball.gmldirec=tx.aimDirection;
      if(pressed()){
        tx.lockedDirection=tx.aimDirection;
        tx.phase='power';tx.releaseInput=true;tx.powerStarted=t;
        tx.ball.gmlkickpow=0;
        cont.gmltap_msg='SELECT PUNT POWER';
      }
      return;
    }
    if(tx.phase==='power') {
      var oscillation=(t-tx.powerStarted)/850;
      var fraction=((oscillation%2)+2)%2;
      tx.ball.gmlkickpow=55*(fraction<=1?fraction:2-fraction);
      if(pressed()) {
        tx.manualPower=clamp(num(tx.ball.gmlkickpow,0),0,55);
        tx.phase='snap';tx.snappedAt=t;tx.releaseInput=true;
        cont.gmltap_msg='';choosePeelers(tx);
      }
    }
  }
  function getDirection(p,x,y) {
    return root.point_direction?root.point_direction(p.x,p.y,x,y):
      Math.atan2(y-p.y,x-p.x)*180/Math.PI;
  }
  function drive(p,x,y,force) {
    if(!p || p.gmldead)return;
    var distance=Math.hypot(x-p.x,y-p.y);
    p.gmljdir=getDirection(p,x,y);
    p.gmljforce=distance<12?0:force;
  }
  function nearestPlayer(p,list,limit) {
    var closest=null,best=limit;
    for(var i=0;i<list.length;i++) {
      var other=list[i];
      if(!other || other.gmldead || other===p)continue;
      var dist=Math.hypot(other.x-p.x,other.y-p.y);
      if(dist<best){best=dist;closest=other;}
    }
    return closest;
  }
  function protect(p,tx) {
    var line=p.rbPuntRole==='line';
    var threat=nearestPlayer(p,tx.returnPlayers,line?54:90);
    if(threat)drive(p,threat.x,threat.y,line?0.40:0.70);
    else p.gmljforce=0;
  }
  // Small, varying per-rusher chance to disengage and retreat to block.
  // Outside rushers peel a little more often; maximum two per punt.
  function choosePeelers(tx) {
    var odds=[0.12,0.085,0.055,0.055,0.085,0.12];
    tx.peelers=[];
    for(var i=0;i<6;i++) {
      var p=tx.returnPlayers[i];
      if(!p || tx.peelers.length>=2)continue;
      if(Math.random()<odds[i]) {
        p.rbPuntPeelAt=tx.snappedAt+320+Math.random()*340;
        tx.peelers.push(p);
      }
    }
  }
  function peelBack(p,tx) {
    // Retreat at least 10.5 yards toward the returner before engaging
    // another coverage player; otherwise the rush can resume immediately.
    if((p.x-tx.lineX)*tx.kickerDir<210)
      drive(p,clamp(tx.returner.x-tx.kickerDir*130,130,2470),
        clamp(tx.returner.y+(p.y<tx.hashY?-45:45),155,445),1.12);
    else block(p,tx);
  }
  function block(p,tx) {
    var carrier=tx.ballCarrier||tx.returner;
    var pursuer=nearestPlayer(p,tx.puntPlayers,130);
    if(pursuer)drive(p,pursuer.x,pursuer.y,0.95);
    else drive(p,carrier.x-tx.kickerDir*70,
      carrier.y+(p.y<carrier.y?-30:30),1);
  }
  function movement(p,tx) {
    if(!p || p.gmldead)return;
    var role=p.rbPuntRole,b=tx.ball;
    var carrier=tx.ballCarrier||tx.returner;
    var snapped=['snap','hold','flight','return'].indexOf(tx.phase)>=0;
    var kicked=tx.phase==='flight'||tx.phase==='return';
    if(!snapped){p.gmljforce=0;return;}
    if(p.rbPuntSide==='kick') {
      if(role==='punter') {
        if(kicked)drive(p,carrier.x,carrier.y,0.97);
        else p.gmljforce=0;
      } else if(role==='gunner') {
        // Gunners on the PUNTING team pursue the opposing RETURNER.
        drive(p,carrier.x,carrier.y,1.15);
      } else if(role==='back-shield'&&!kicked) {
        if(tx.phase==='hold')
          drive(p,tx.lineX-tx.kickerDir*tx.backShieldDepth*20,
            tx.hashY,0.80);
        else p.gmljforce=0;
      } else if(!kicked)protect(p,tx);
      else drive(p,carrier.x,carrier.y,1.08);
      steerSelected(p,tx);
      return;
    }
    if(role==='returner' || (tx.phase==='return' && p===tx.ballCarrier)) {
      var holder=first(b&&b.gmlholder);
      if(tx.phase==='return' && holder!==p) {
        // Another returning-team player may field a short punt instead.
        block(p,tx);
      } else if(kicked && holder!==p) {
        drive(p,clamp(tx.landingX,140,2460),
          clamp(tx.landingY,105,495),0.85);
      } else if(holder===p && tx.phase==='return'){
        // Online receiving controls come from the remote/local H2H input
        // adapter after the native step. Never apply the host's physical
        // keys/gamepad to the other participant's punt returner.
        if(onlineHeadToHead()){p.gmljforce=0;return;}
        // Native kickoff return input is applied first; WASD/arrows and
        // the controller stick can explicitly steer the caught ball.
        var dx=0,dy=0;
        if(root.keyboard_check) {
          if(root.keyboard_check(37)||root.keyboard_check(65))dx--;
          if(root.keyboard_check(39)||root.keyboard_check(68))dx++;
          if(root.keyboard_check(38)||root.keyboard_check(87))dy--;
          if(root.keyboard_check(40)||root.keyboard_check(83))dy++;
        }
        var gp=root.RBDefense&&root.RBDefense.gamepad&&root.RBDefense.gamepad();
        if(gp&&root.RBDefense.padStick){
          var stick=root.RBDefense.padStick(gp);
          if(stick&&stick.mag>0.2){dx=stick.x;dy=stick.y;}
        }
        if(Math.hypot(dx,dy)>0.2)drive(p,p.x+dx*100,p.y+dy*100,1.1);
        // Otherwise native ballcarrier autorun remains in control.
      } else p.gmljforce=0;
      return;
    }
    if(role==='rush') {
      if(!p.rbPuntPeeling && p.rbPuntPeelAt &&
         now()>=p.rbPuntPeelAt)p.rbPuntPeeling=true;
      if(p.rbPuntPeeling)peelBack(p,tx);
      else if(!kicked)drive(p,tx.punter.x,tx.punter.y,1.1);
      else block(p,tx);
    } else if(role==='jam') {
      var idx=tx.jammers.indexOf(p);
      var gunner=tx.gunners[idx]||tx.gunners[0];
      if(!kicked&&now()-tx.snappedAt<300)drive(p,gunner.x,gunner.y,0.85);
      else if(!kicked)drive(p,tx.returner.x+tx.kickerDir*110,gunner.y,1.06);
      else block(p,tx);
    } else if(role==='safety'){
      if(kicked && tx.phase==='return')block(p,tx);
      else drive(p,tx.returner.x-tx.kickerDir*85,
        tx.returner.y+(p.gmlinum===9?-40:40),0.97);
    }
  }
  function placement(punter, line, range, simulated) {
    return root.RBC27 ? root.RBC27.modifiers('punt.landing').apply(null,
      {punter:punter, line:line, range:range, simulated:simulated}) : null;
  }
  function kick(cont,other,tx) {
    var b=tx.ball,p=tx.punter,d=tx.kickerDir;
    if(!b || !p)return;
    var maxYards=35+(clamp(tx.power,1,10)-1)*20/9;
    // A full power bar reaches the stat-based maximum. Even a soft punt
    // remains within the intended 35-55 yard window measured from the LOS.
    var yards=tx.humanKick?35+(maxYards-35)*
      clamp(num(tx.manualPower,55)/55,0,1):maxYards;
    var goal=placement(tx.punterMap,tx.spot,yards);
    var distance=goal == null ? yards : goal-tx.spot;
    tx.landingX=clamp(tx.lineX+d*distance*20,125,2475);
    var lateral=0;
    if(tx.humanKick&&num(tx.lockedDirection,null)!==null)
      lateral=Math.tan(tx.lockedDirection*Math.PI/180)*
        (tx.landingX-p.x);
    // Preserve punt-only sideline behavior (no kickoff OOB penalty).
    tx.landingY=clamp(tx.hashY+lateral+
      (Math.random()*2-1)*(10-tx.accuracy)*11,105,495);
    var dx=tx.landingX-p.x,dy=tx.landingY-p.y;
    // ~3.7 seconds of hangtime at 60fps (formerly ~2.3s).
    // Use the same gravity and drag to preserve the intended punt distance.
    var z=3.3,h=1,flightUnit=0;
    for(var i=0;i<300;i++) {
      z-=0.03;h+=z;flightUnit+=Math.pow(0.9995,i+1);
      if(h<=1)break;
    }
    var speed=Math.hypot(dx,dy)/Math.max(1,flightUnit);
    b.x=p.x;b.y=p.y;b.gmlheight=1;b.gmlbouncecount=0;
    b.gmlholder=p.id;
    b.gmlkickpow=tx.humanKick?tx.manualPower:55;
    b.gmldirec=Math.atan2(dy,dx)*180/Math.PI;
    b.gmlvelocity=speed;b.gmlzvel=3.3;
    if(root.gml_Script_s_kick_ball)
      root.gml_Script_s_kick_ball(b,other);
    // Native kickoff kick_ball adds 2.2 to loft and scales velocity;
    // restore our stat-calibrated punt trajectory after its animation/audio.
    b.gmlvelocity=speed;b.gmlzvel=3.3;
    b.gmldirec=Math.atan2(dy,dx)*180/Math.PI;
    b.gmlstate=3;b.gmlholder=-4;
    b.gmlxthrow=b.x;b.gmlythrow=b.y;
    if (goal != null && root.RBC27) root.RBC27.modifiers('punt.placed').apply(false,{player:p,cont:cont});
    tx.phase='flight';tx.flightAt=now();
    cont.gmltap_msg='';
  }
  function tick() {
    var cont=controller(),tx=active;
    if(!live(cont) || tx.ball!==football()){
      if(tx)cancel(cont);
      return;
    }
    // Fallback for runtimes which never dispatch the scheduled alarm.
    if(pendingPuntOob(cont,tx)){
      spot(cont,null,tx);
      return;
    }
    var b=tx.ball,t=now();
    if(tx.humanKick)userInput(tx,cont,t);
    if(tx.phase==='select'||tx.phase==='direction'||tx.phase==='power'){
      cont.gmltap_msg=tx.phase==='select'?'SELECT A PUNT COVERAGE PLAYER':
        tx.phase==='direction'?'SELECT PUNT DIRECTION':'SELECT PUNT POWER';
      return;
    }
    if(tx.phase==='presnap') {
      // Hold the formation and notice until a fresh click/confirm press.
      standGunners(tx,cont);
      cont.gmltap_msg=tx.prompt;
      if(puntConfirmed(tx)) {
        cont.gmltap_msg='';
        tx.phase='snap';tx.snappedAt=t;
        choosePeelers(tx);
      }
    }
    if(tx.phase==='snap') {
      if(!tx.reachStarted&&t-tx.snappedAt>=140)
        startPunterReach(tx,cont,t);
      var f=clamp((t-tx.snappedAt)/260,0,1);
      b.x=tx.lineX+(tx.punter.x-tx.lineX)*f;
      b.y=tx.hashY+(tx.punter.y-tx.hashY)*f;
      if(f>=1) {
        tx.phase='hold';tx.caughtAt=t;
        b.gmlstate=5;b.gmlholder=tx.punter.id;
        b.x=tx.punter.x;b.y=tx.punter.y;
      }
    }
    if(tx.reachStarted&&(tx.phase==='snap'||tx.phase==='hold'))
      updatePunterReach(tx,cont,t);
    if(tx.phase==='hold' && tx.reachFinished && t-tx.caughtAt>=
       300+(10-clamp(tx.accuracy,1,10))*1200/9)kick(cont,null,tx);
    if(tx.phase==='flight' && num(b.gmlstate,0)===5) {
      var caughtBy=first(b.gmlholder);
      if(tx.returnPlayers.indexOf(caughtBy)>=0) {
        tx.ballCarrier=caughtBy;
        tx.phase='return';
        if(!tx.returned){tx.returned=true;catches++;}
      }
    }
    if(tx.phase==='return' && b.gmlis_dead) {
      // Native ball alarm will complete the play.
    }
    if(tx.phase==='flight' && num(b.gmlstate,0)===3 &&
       t-tx.flightAt>7500 && !b.gmlis_dead) {
      // Do not let a rolling unfielded punt strand the game indefinitely.
      b.gmlxdead=b.x;b.gmlydead=b.y;b.gmlstate=7;
      if(cont.alarm)cont.alarm[0]=1;
    }
  }
  // Offensive direction for the receiving team once a live punt is over:
  // fixed Left/Right settings always use the setting, dynasty "Both" uses
  // RBDefense.bothDirection for the new possession, and otherwise the
  // direction in force before the punt (native keeps one direction for
  // both offenses until the quarter changes).
  function puntReceiverDrive(cont,tx) {
    var m=first(asset(MASTER)), dd=0;
    try {
      if(m&&m.gmlmap_options!=null&&typeof root.ds_map_find_value==='function')
        dd=num(root.ds_map_find_value(m.gmlmap_options,
          root.global&&root.global.gmlexhibition?'exh_op_drivedir':'op_drivedir'),0);
    } catch(_) {dd=0;}
    if(dd===1||dd===-1)return dd;
    var defense=root.RBDefense;
    if(defense&&typeof defense.bothEnabled==='function'&&defense.bothEnabled(cont)) {
      var both=num(defense.bothDirection(cont),0);
      if(both===1||both===-1)return both;
    }
    return tx.kickerDir;
  }
  function spot(cont,other,tx) {
    var b=tx.ball;
    var holder=first(b.gmlholder);
    var x=num(b.gmlxdead,num(b.x,tx.lineX));
    // gmlxdead is initialized to zero before the native first-touch marker.
    if(x===0)x=num(b.x,tx.lineX);
    var sideline=pendingPuntOob(cont,tx);
    var touchdown=!sideline && num(b.gmlstate,0)===6 && holder && holder.gmloffense;
    if(sideline){
      x=tx.sidelineX;
      // Clear only this completed punt's alarm before starting the replay.
      // Otherwise the fallback could leave a second native alarm queued.
      if(cont.alarm)cont.alarm[0]=0;
    }
    var touchback=!sideline && num(b.gmlstate,0)===20;
    var target=touchback?-30:clamp((x-1300)*tx.receiverDir/20,-49,49);
    // A native catch / untouched punt may already have transferred ownership.
    // Only change it when the kicker still owns the ball. Keep the transaction
    // active through the change so a reentrant callback cannot reverse it.
    if(num(cont.gmlpossession,-1)===tx.kickingTeam &&
       root.gml_Script_s_change_possession)
      root.gml_Script_s_change_possession(cont,other);
    if(num(cont.gmlpossession,-1)!==tx.receivingTeam){
      console.warn('[RBC27 punt] Correcting dead-ball possession to receiver',
        tx.receivingTeam);
      cont.gmlpossession=tx.receivingTeam;
    }
    // Do not send an already-awarded offline user sideline punt through
    // native replay resolution: it still sees a kickoff-style ball and can
    // interpret the OOB again after rbLivePunt is cleared. End at the normal
    // possession commentary boundary instead, with the same first-down
    // fields the native sim-to-live handoff uses.
    var directUserSideline=sideline && tx.humanKick && !onlineHeadToHead() &&
      (tx.humanTeam===0||tx.humanTeam===1);
    cancel(cont);
    // The punt ran with drivedir flipped to the receiver-facing kickoff
    // convention and nothing flipped it back: native only switches drive
    // direction at quarter breaks, not on a change of possession. The next
    // drive then went the wrong way (a Left-only game played right) until
    // the next quarter. Restore the offensive direction explicitly.
    cont.gmldrivedir=puntReceiverDrive(cont,tx);
    cont.gmlkicking=0;
    cont.gmldown=1;cont.gmlyards=10;cont.gmlscrimmage=target;
    cont.gmly_down=clamp(sideline?tx.sidelineY:num(b.y,tx.hashY),140,460);
    cont.gmllast_play=5;
    completed++;
    if(directUserSideline){
      if(typeof root.gml_Script_s_destroy_match_objects==='function')
        root.gml_Script_s_destroy_match_objects(cont,other);
      var m=first(asset(MASTER));
      if(m && (tx.masterTeam===0||tx.masterTeam===1))
        m.gmlplayerteamindex=tx.masterTeam;
      // Restore AFTER native cleanup/possession routines, before any new
      // formation is created. The other team owns the ball, not the user.
      cont.gmlhuman_team=tx.humanTeam;
      cont.gmlpossession=tx.receivingTeam;
      cont.gmlkicking=0;
      cont.gmldown=1;cont.gmlyards=10;cont.gmlscrimmage=target;
      cont.gmly_down=clamp(tx.sidelineY,140,460);
      cont.gmllast_play=5;
      cont.gmlphase=0;
      cont.gmlstate=1;
      cont.gmlcomm_stage=2;
      cont.gmlcomm_proceed=true;
      cont.gmltap_msg='';
      if(cont.alarm){
        cont.alarm[0]=0;
        if(cont.alarm.length>1)cont.alarm[1]=0;
      }
      if(root.global){
        root.global.gmlreplay_do=false;
        root.global.rbReplaySkipGrace=0;
      }
      var defense=root.RBDefense;
      if(defense){
        if(typeof defense.clearScoringTransition==='function')
          defense.clearScoringTransition();
        defense.waitingForSelection=false;
        defense.liveSnap=false;
        defense.players=[];
        defense.selected=null;
      }
      return;
    }
    if(touchdown && root.gml_Script_s_action_result) {
      cont.gmlscored_by=tx.receivingTeam;
      root.gml_Script_s_action_result(cont,other,1);
      return;
    }
    if(root.gml_Script_s_start_replay)
      root.gml_Script_s_start_replay(cont,other,0);
  }

  // Freeze players during the same three selection stages as user kickoffs.
  // The controller step remains active to accept clicks and update the HUD.
  var oldAwaitPunt=root.RBDefense.awaitingSelection;
  if(typeof oldAwaitPunt==='function')
    root.RBDefense.awaitingSelection=function(cont) {
      if(active&&active.humanKick&&live(cont)&&
         (active.phase==='select'||active.phase==='direction'||
          active.phase==='power'))return true;
      return oldAwaitPunt.apply(this,arguments);
    };

  // The fourth-down punt button normally calls action_result(..., 5), which
  // skips straight to a simulated result. Intercept the user's actual choice;
  // do not trigger a punt just because the down changes to fourth.
  var oldActionResult=root.gml_Script_s_action_result;
  if(typeof oldActionResult==='function') {
    root.gml_Script_s_action_result=function(cont,other,action) {
      if(num(action,-1)===5 && enabled('punt') && cont &&
         num(cont.gmldown,0)===4 && num(cont.gmlkicking,0)===0 &&
         num(cont.gmlpossession,-1)===num(cont.gmlhuman_team,-2) &&
         !cont.gmlcollege_overtime && exhibitionHasCpuOpponent() &&
         !(root.gml_Script_s_simming_action &&
           root.gml_Script_s_simming_action(cont,cont))) {
        if(begin(cont,other,true))return;
      }
      return oldActionResult.apply(this,arguments);
    };
    var actionScripts=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(actionScripts))
      for(var ai=0;ai<actionScripts.length;ai++)
        if(actionScripts[ai]===oldActionResult)
          actionScripts[ai]=root.gml_Script_s_action_result;
  }
  var originalDecide=root.RBDefense.decideFourth;
  if(typeof originalDecide==='function') {
    root.RBDefense.decideFourth=function(cont,other) {
      if(!enabled('punt_return') || !cont || !this.opponent(cont) ||
         num(cont.gmldown,0)!==4 || num(cont.gmlkicking,0)!==0 ||
         cont.gmlcollege_overtime || !exhibitionHasCpuOpponent())
        return originalDecide.apply(this,arguments);
      if(!root.gml_Script_s_go_for_it_or_not)
        return originalDecide.apply(this,arguments);
      root.gml_Script_s_go_for_it_or_not(cont,other);
      var choice=num(cont.gmlcomm_stage,0);
      cont.gmlgoforit=choice===24;
      if(choice===5 && begin(cont,other))return false;
      if(choice===24) {
        cont.gmlcomm_stage=3;
        return true;
      }
      // Preserve the existing simulated FG or a punt if setup failed,
      // WITHOUT calling the coach a second time and changing its choice.
      if(root.gml_Script_s_destroy_match_objects)
        root.gml_Script_s_destroy_match_objects(cont,other);
      this.players=[];this.selected=null;
      this.waitingForSelection=false;this.liveSnap=false;
      cont.gmlstate=1;cont.gmlcomm_proceed=true;
      return false;
    };
  }

  // When live defense is disabled, the native commentary engine still reaches
  // s_punt on a CPU fourth down. Intercept that path independently so users
  // can play punt returns without enabling full live defense.
  var oldNativePunt=root.gml_Script_s_punt;
  if(typeof oldNativePunt==='function') {
    root.gml_Script_s_punt=function(cont,other) {
      if(enabled('punt_return') && !active && cont &&
         num(cont.gmldown,0)===4 && num(cont.gmlkicking,0)===0 &&
         num(cont.gmlpossession,-1)!==num(cont.gmlhuman_team,-2) &&
         !cont.gmlcollege_overtime &&
         exhibitionHasCpuOpponent() &&
         !(root.gml_Script_s_simming_action &&
           root.gml_Script_s_simming_action(cont,cont))) {
        if(begin(cont,other,false))return;
      }
      var line=num(cont && cont.gmlscrimmage,0), team=num(cont && cont.gmlpossession,-1);
      var gems=root.RBC27RecruitGems;
      var punter=gems && gems.hasLiveGems() && team >= 0 ?
        bestRosterPlayer(cont,team,['P'],[],['strength','skill']) : null;
      var range=punter ? 35+(rating(punter,'strength')-1)*20/9 : 0;
      var goal=punter ? placement(punter,line,range,true) : null;
      var result=oldNativePunt.apply(this,arguments);
      if (Number.isFinite(goal) && num(cont.gmlpossession,-1) !== team &&
          -Math.round(goal) < num(cont.gmlscrimmage,Infinity)) {
        cont.gmlscrimmage=-Math.round(goal);
        cont.gmlcomm_txt=String(cont.gmlcomm_txt || '')+' PINPOINT: OWN '+(50+cont.gmlscrimmage);
      }
      return result;
    };
    var nativePuntScripts=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(nativePuntScripts))
      for(var pn=0;pn<nativePuntScripts.length;pn++)
        if(nativePuntScripts[pn]===oldNativePunt)
          nativePuntScripts[pn]=root.gml_Script_s_punt;
  }

  // The native kickoff collision handler changes possession AFTER calling
  // receive_ball. Latch that receive before native clears its kicking flag,
  // so a same-frame catch and tackle cannot cancel the live punt.
  var oldReceiveBall=root.gml_Script_s_receive_ball;
  if(typeof oldReceiveBall==='function') {
    root.gml_Script_s_receive_ball=function(p,other) {
      var cont=controller(),tx=active;
      var puntCatch=!!(tx && live(cont) && tx.phase==='flight' &&
        tx.ball===football() && tx.returnPlayers.indexOf(p)>=0);
      var result=oldReceiveBall.apply(this,arguments);
      if(puntCatch) {
        tx.ballCarrier=p;
        tx.phase='return';
        if(!tx.returned){tx.returned=true;catches++;}
      }
      return result;
    };
    var receiveScripts=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(receiveScripts))
      for(var script=0;script<receiveScripts.length;script++)
        if(receiveScripts[script]===oldReceiveBall)
          receiveScripts[script]=root.gml_Script_s_receive_ball;
  }

  var oldDestination=root.gml_Script_s_get_destination;
  if(typeof oldDestination==='function') {
    root.gml_Script_s_get_destination=function(p,other) {
      if(!live(controller()) || !p || !p.rbPuntRole)
        return oldDestination.apply(this,arguments);
      if(active.returnPlayers.indexOf(p)>=0 && active.phase==='return' &&
         active.ballCarrier===p) {
        if(active.humanKick && onlineHeadToHead()){
          // The offline human-punt receiver is normally a CPU. In H2H,
          // the other human owns the returner, so don't invoke the offline
          // CPU chase/autorun that would overwrite their movement commands.
          p.gmljforce=0;
          return;
        }
        if(active.humanKick) {
          // Native kickoff return reads the pad unconditionally. Zero its
          // force for the CPU carrier, then let kickoff's runner-cut AI drive.
          var gp=pad(),previous=gp&&gp.gmlaxisl_force;
          if(gp)gp.gmlaxisl_force=0;
          try {oldDestination.apply(this,arguments);}
          finally {if(gp)gp.gmlaxisl_force=previous;}
          if(!p.gmldead)steerCpuReturner(p,controller(),active.ball);
          return;
        }
        oldDestination.apply(this,arguments);
      }
      movement(p,active);
    };
    if (root.RBC27 && root.RBC27.layer) root.RBC27.layer('s_get_destination', 'gameplay/punt', oldDestination);
  }
  var oldHumanControl=root.gml_Script_s_check_human_control;
  if(typeof oldHumanControl==='function')
    root.gml_Script_s_check_human_control=function(p,other) {
      if(live(controller())&&active.humanKick&&p&&p.rbPuntRole&&
         p!==active.selected)return;
      return oldHumanControl.apply(this,arguments);
    };
    if (root.RBC27 && root.RBC27.layer) root.RBC27.layer('s_check_human_control', 'gameplay/punt', oldHumanControl);
  // Defense-rework runs a second AI route after the destination callback.
  var oldDefAim=root.gml_Script_s_aim_AI_defense;
  if(typeof oldDefAim==='function') {
    root.gml_Script_s_aim_AI_defense=function(p,other) {
      if(live(controller()) && p && p.rbPuntSide==='kick'){
        movement(p,active);return;
      }
      return oldDefAim.apply(this,arguments);
    };
    // Preserve the latest wrapper in GameMaker's cached numeric dispatch.
    var aimScripts=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(aimScripts))
      for(var ai=0;ai<aimScripts.length;ai++)
        if(aimScripts[ai]===oldDefAim)
          aimScripts[ai]=root.gml_Script_s_aim_AI_defense;
  }
  // Extend the original GameMaker star renderer through the whole punt.
  // rbCpuRosterStar already makes a rostered CPU player's native star red
  // and persistent; user stars need a supplement while the ball is flying.
  function drawPuntStar(p,other) {
    if(!live(controller()) || !p || !p.rbPuntRole ||
       !root.draw_sprite_ext)return;
    var b=active.ball,stage=num(b&&b.gmlstate,-1);
    var cpu=!!p.rbPuntCpuMarker;
    var hasStar=!!(p.rbPuntRosterStar && p.gmlpmap &&
      p.gmlpmap!==-4);
    if(!cpu && !hasStar)return;
    var y=num(p.y,0)-num(p.gmlz,0);
    var alpha=(Math.sin(now()/200)+1)/2;
    if(cpu && active.phase==='presnap' && !hasStar &&
       root.gml_Script_s_spr_from_bt) {
      // Only unnamed CPU players need a presnap outline. No live trails.
      try {
        var spr=root.gml_Script_s_spr_from_bt(p,other,
          asset(0x01000024),p.gmlbody_type);
        if(spr!=null && spr!==-1)
          root.draw_sprite_ext(p,spr,num(p.image_index,0),
            p.x,y,num(p.image_xscale,2),num(p.image_yscale,2),
            0,255,alpha*0.65+0.25);
      } catch (_) {}
    }
    // Native draw handles every rostered CPU star, stationary ball stars,
    // and the caught human ballcarrier. Avoid duplicate icons there.
    var nativeStar=hasStar && (cpu || stage===0 || stage===2 ||
      (stage===5 && b.gmlholder===p.id));
    if(nativeStar)return;
    // Original game overhead star asset, red for CPU/yellow for user.
    // A missing CPU profile can still carry a red coverage-team marker;
    // missing user profiles never receive a fabricated star.
    root.draw_sprite_ext(p,asset(0x01000055),0,
      p.x,y-num(p.sprite_height,0)-6,
      num(p.image_xscale,2),num(p.image_yscale,2),0,
      cpu?255:65535,alpha);
  }
  var oldPlayerDraw=root.gml_Object_obj_player_Draw_0;
  if(typeof oldPlayerDraw==='function')
    root.gml_Object_obj_player_Draw_0=function(p,other) {
      drawPuntStar(p,other);
      // Native draws the stationary silhouette while the snap ball is
      // state 0. Mask only its draw state and restore immediately.
      var tx=active,b=tx&&tx.ball;
      if(tx&&p&&p.rbPuntRole&&tx.phase==='snap'&&
         live(controller())&&b&&num(b.gmlstate,-1)===0) {
        b.gmlstate=2;
        try {return oldPlayerDraw.apply(this,arguments);}
        finally {b.gmlstate=0;}
      }
      return oldPlayerDraw.apply(this,arguments);
    };
  // Reuse the kickoff rings, direction triangle, and native kicking power HUD.
  var oldControllerDraw=root.gml_Object_obj_controller_Draw_72;
  if(typeof oldControllerDraw==='function')
    root.gml_Object_obj_controller_Draw_72=function(inst,other) {
      var result=oldControllerDraw.apply(this,arguments),tx=active;
      if(!tx||!tx.humanKick||!live(controller())||!root.draw_sprite_ext ||
         (onlineHeadToHead() && !root.RBC27H2HGameplay.localPuntKicker))
        return result;
      tx.choices.forEach(function(p){
        if(!p||p.gmldead)return;
        var picked=p===tx.selected ||
          (tx.phase==='select'&&p===tx.preview);
        var color=picked&&root.make_color_rgb?
          root.make_color_rgb(255,75,75):
          root.global&&root.global.gmlc_routes_rb||16777215;
        root.draw_sprite_ext(p,asset(0x01000050),0,p.x,p.y,
          picked?3.05:2.75,picked?3.05:2.75,0,color,
          tx.phase==='select'?1:picked?0.78:0.23);
      });
      return result;
    };
  // Share the offline punt aim drawing with the remote kicking player.
  // This is the same triangle, arrow and native sprite in both modes.
  function drawPuntGuide(tx) {
      var b=tx.ball,p=tx.punter;
      if(!b||!p)return;
      // Unlike a kickoff, the snap ball begins on the line while the
      // punter is backfield; aim from the punter's feet.
      var x=num(p.x,tx.lineX),y=num(p.y,tx.hashY);
      var a=(tx.phase==='power'?tx.lockedDirection:tx.aimDirection)*
        Math.PI/180;
      var endX=p.x+tx.kickerDir*800;
      var upper=Math.atan2(tx.hashY-tx.aimWidth-p.y,endX-p.x);
      var lower=Math.atan2(tx.hashY+tx.aimWidth-p.y,endX-p.x);
      if(root.draw_triangle&&root.draw_set_colour&&root.make_color_rgb&&
         root.draw_set_alpha&&root.draw_line_width) {
        root.draw_set_colour(root.make_color_rgb(218,235,255));
        root.draw_set_alpha(0.21);
        root.draw_triangle(x,y,x+Math.cos(upper)*480,y+Math.sin(upper)*480,
          x+Math.cos(lower)*480,y+Math.sin(lower)*480,false);
        root.draw_set_alpha(0.45);
        root.draw_line_width(x,y,x+Math.cos(upper)*480,
          y+Math.sin(upper)*480,2);
        root.draw_line_width(x,y,x+Math.cos(lower)*480,
          y+Math.sin(lower)*480,2);
      }
      if(root.draw_line_width&&root.draw_set_colour&&root.draw_set_alpha) {
        root.draw_set_colour(16777215);root.draw_set_alpha(0.9);
        root.draw_line_width(x,y,x+Math.cos(a)*310,y+Math.sin(a)*310,4);
        if(root.draw_sprite_ext)
          root.draw_sprite_ext(b,asset(0x0100004d),0,
            x+Math.cos(a)*310,y+Math.sin(a)*310,0.93,0.93,-a*180/Math.PI,
            16777215,0.95);
        root.draw_set_alpha(1);
      }
  }
  var oldPuntMetaDraw=root.gml_Object_obj_metaball_Draw_0;
  if(typeof oldPuntMetaDraw==='function')
    root.gml_Object_obj_metaball_Draw_0=function(inst,other) {
      var tx=active,preKick=!!(tx&&live(controller())&&
        tx.phase!=='flight'&&tx.phase!=='return');
      var result;
      if(!preKick)result=oldPuntMetaDraw.apply(this,arguments);
      if(preKick&&tx.humanKick&&
         (tx.phase==='direction'||tx.phase==='power')&&
         (!onlineHeadToHead() || root.RBC27H2HGameplay.localPuntKicker))
        drawPuntGuide(tx);
      return result;
    };
  root.RBC27PuntGuide=function(ui) {
    if(!ui || !ui.punter || !football() ||
       (ui.phase!=='direction'&&ui.phase!=='power'))return;
    drawPuntGuide(Object.assign({ball:football()},ui));
  };
  var oldCpuAutoPunt=root.gml_Script_s_cpu_is_kicking_off;
  if(typeof oldCpuAutoPunt==='function') {
    root.gml_Script_s_cpu_is_kicking_off=function(inst,other) {
      if(active&&active.humanKick&&live(controller())&&
         active.phase==='power')return false;
      return oldCpuAutoPunt.apply(this,arguments);
    };
    if(root.JSON_game&&Array.isArray(root.JSON_game.Scripts))
      for(var ki=0;ki<root.JSON_game.Scripts.length;ki++)
        if(root.JSON_game.Scripts[ki]===oldCpuAutoPunt)
          root.JSON_game.Scripts[ki]=root.gml_Script_s_cpu_is_kicking_off;
  }
  // Bypass native kickoff-only ownership/goal-line logic for an untouched
  // punt at the sideline; the punt alarm awards the field spot, no penalty.
  var oldPuntBallPosition=root.gml_Script_s_check_ball_position;
  if(typeof oldPuntBallPosition==='function'){
    root.gml_Script_s_check_ball_position=function(b,other){
      var cont=controller(),tx=active;
      if(pendingPuntOob(cont,tx) && b===tx.ball)return;
      if(tx && live(cont) && tx.phase==='flight' && b===tx.ball &&
         num(b.gmlstate,0)===3 && !b.gmlis_dead &&
         (num(b.y,300)<132||num(b.y,300)>468)){
        b.gmlxdead=Math.round(num(b.x,tx.lineX));
        queuePuntOob(cont,tx);
        return;
      }
      return oldPuntBallPosition.apply(this,arguments);
    };
    var positionScripts=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(positionScripts)){
      for(var pi=0;pi<positionScripts.length;pi++)
        if(positionScripts[pi]===oldPuntBallPosition)
          positionScripts[pi]=root.gml_Script_s_check_ball_position;
      positionScripts[1748]=root.gml_Script_s_check_ball_position;
    }
  }
  var oldBallStep=root.gml_Object_obj_ball_Step_0;
  if(typeof oldBallStep==='function')
    root.gml_Object_obj_ball_Step_0=function(b,other){
      if(live(controller()) && b===active.ball &&
         (['select','direction','power','presnap','snap','hold']
         .indexOf(active.phase)>=0))
        return;
      return oldBallStep.apply(this,arguments);
    };
  var oldTick=root.gml_Object_obj_controller_Step_0;
  if(typeof oldTick==='function')
    root.gml_Object_obj_controller_Step_0=function(inst,other) {
      // Alarm events normally run before Step. If this sideline punt is
      // still pending, complete it here before native live-play logic can
      // process another kickoff or resume the dead ball.
      var cont=controller();
      if(inst===cont && pendingPuntOob(cont,active)){
        spot(cont,other,active);
        return;
      }
      var result=oldTick.apply(this,arguments);
      if(active)tick();
      return result;
    };
  var oldAlarm=root.gml_Object_obj_controller_Alarm_0;
  if(typeof oldAlarm==='function')
    root.gml_Object_obj_controller_Alarm_0=function(inst,other) {
      if(live(controller()) && active.ball===football()) {
        spot(controller(),other,active);
        return;
      }
      return oldAlarm.apply(this,arguments);
    };

  // GameMaker caches both object event pointers and numeric script pointers
  // before GameMaker_Init; patch both in the same module as user kickoffs.
  var objects=root.JSON_game&&root.JSON_game.GMObjects;
  if(Array.isArray(objects))objects.forEach(function(obj){
    if(!obj)return;
    if(obj.pName==='obj_controller') {
      if(typeof root.gml_Object_obj_controller_Step_0==='function')
        obj.StepNormalEvent=root.gml_Object_obj_controller_Step_0;
      if(typeof root.gml_Object_obj_controller_Draw_72==='function')
        obj.DrawEventBegin=root.gml_Object_obj_controller_Draw_72;
      if(typeof root.gml_Object_obj_controller_Alarm_0==='function')
        obj.ObjAlarm0=root.gml_Object_obj_controller_Alarm_0;
    }
    if(obj.pName==='obj_metaball' &&
       typeof root.gml_Object_obj_metaball_Draw_0==='function')
      obj.DrawEvent=root.gml_Object_obj_metaball_Draw_0;
    if(obj.pName==='obj_ball' &&
       typeof root.gml_Object_obj_ball_Step_0==='function')
      obj.StepNormalEvent=root.gml_Object_obj_ball_Step_0;
    // Helmet-overlay.js subsequently wraps obj_player.DrawEvent;
    // keep our original-player draw wrapper underneath that overlay.
    if(obj.pName==='obj_player' &&
       typeof root.gml_Object_obj_player_Draw_0==='function')
      obj.DrawEvent=root.gml_Object_obj_player_Draw_0;
  });
  var scripts=root.JSON_game&&root.JSON_game.Scripts;
  if(Array.isArray(scripts)) {
    if(typeof root.gml_Script_s_get_destination==='function')
      scripts[1846]=root.gml_Script_s_get_destination;
    // The player's Step event calls human control through numeric script
    // index 1848. Updating the global function alone leaves that cached
    // dispatch pointing at the native handler, which lets the USER steer
    // the CPU receiving team after a manual punt.
    if(typeof root.gml_Script_s_check_human_control==='function')
      scripts[1848]=root.gml_Script_s_check_human_control;
  }

  root.__rbc27PuntReturn=true;
  root.RBC27PuntReturn={
    version:'1.8',
    debug:function() {
      return {active:!!active,phase:active&&active.phase,
        humanKick:!!(active&&active.humanKick),
        selectedRole:active&&active.selected&&active.selected.rbPuntRole,
        choices:active&&active.choices&&active.choices.map(
          function(p){return p.rbPuntRole;}),
        manualPower:active&&active.manualPower,
        aimDirection:active&&active.lockedDirection,
        userPunts:userPunts,
        kickingTeam:active&&active.kickingTeam,
        receivingTeam:active&&active.receivingTeam,
        punter:active&&active.punter&&active.punter.gmlpos_name2,
        returner:active&&active.returner&&active.returner.gmlpos_name2,
        power:active&&active.power,accuracy:active&&active.accuracy,
        lineX:active&&active.lineX,landingX:active&&active.landingX,
        backShieldDepth:active&&active.backShieldDepth,
        earlyBlockers:active&&active.peelers&&active.peelers.length,
        puntStars:active&&active.puntStarCount,
        returnStars:active&&active.returnStarCount,
        redCpuMarkers:active&&active.puntPlayers&&active.puntPlayers.filter(
          function(p){return !!p.rbPuntCpuMarker;}).length,
        userStarMarkers:active&&active.returnPlayers&&active.returnPlayers.filter(
          function(p){return !!p.rbPuntRosterStar;}).length,
        punts:punts,catches:catches,completed:completed};
    }
  };
  console.info('[RBC27 punt] live CPU punts and user returns enabled');
})(typeof window!=='undefined'?window:null);
