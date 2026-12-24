/* RBC27 recruiting-hours overhaul. Loaded after roster-overhaul.js and
 * before GameMaker_Init. Keeps native saves and player-card controls intact.
 * One 40-player admissions class belongs to the selected FBS/FCS/D2 league.
 */
(function(root){
"use strict";
if(!root||root.__rbc27RecruitingHours)return;
root.__rbc27RecruitingHours=true;
var bands={1:[25,75],2:[50,100],3:[100,200],4:[175,300],5:[300,400]};
var statBands={1:[1,3,4,6,0,0],2:[2,4,6,8,4,6],
  3:[3,5,7,9,5,7],4:[4,6,8,10,6,8],5:[5,8,10,10,0,0]};
var counts={1:7,2:11,3:12,4:7,5:3};
// Hours weights (sum to 1). Credits never buy hours directly: they reach the
// budget through facilities (bought with credits) and staff hires.
// Facilities .15 / coordinators .30 since Dec 6 (were .10 / .35), so facility
// upgrades count a little more.
var WEIGHTS={success:.30,coordinators:.30,conference:.10,prestige:.15,facilities:.15};
function weights(){return WEIGHTS;}
// Draft hours: players leaving for the pro draft add hours to YOUR next
// season's budget in place of scholarship funds.
// Hours = draft credits x rate (round 1 50, early-declared junior 100,
// round 2 40 / 80, round 3 30, graduate 10), the class capped. Saved on your
// team map for the season it counts in. Still inside the 400-1500 budget, so
// a school already at 1500 gains nothing. Always on in college (Keegan,
// Dec 15: no debug switch).
var DRAFT={draftHoursRate:.34,draftHoursCap:60};
var RB=root.RBC27;
function draftOn(){return !(RB&&RB.online&&RB.online());}
function draftValue(k){return DRAFT[k];}
function draftBonus(m,t){
  if(!draftOn()||!m||!t||Number(map(t,"uid"))!==Number(m.gmlmyteam_id))return 0;
  if(Number(map(t,"rb_recruit_draft_year"))!==Number(m.gmlyear))return 0;
  return Math.max(0,Number(map(t,"rb_recruit_draft_hours"))||0);
}
function clamp(v,lo,hi){return Math.max(lo,Math.min(hi,Number(v)||0));}
function roll(lo,hi){return lo+Math.floor(Math.random()*(hi-lo+1));}
function map(p,k){return root.ds_map_find_value(p,k);}
function set(p,k,v){root.ds_map_set(p,k,v);}
function exists(p){return !!(p&&p!==-4&&root.ds_exists(p,1));}
function master(a,b){try{return root.yyInst(a,b,root.YYASSET_REF(0x00000062));}catch(_){return null;}}
function division(m,t){
  try{var d=Number(root.gml_Script_s_get_subdivision(m,m,t));
    if(d===1||d===2||d===3)return d;}catch(_){}
  return Number(map(t,"uid"))>=299?3:1;
}
function confShare(m,t){
  var name="";
  try {
    var conf=root.gml_Script_s_get_struct_in_array_by_uid(m,m,m.gmlconferences,map(t,"conference"));
    if(conf!==-4&&conf){
      var o=root.yyInst(m,m,conf);
      name=String(o.gmlname||"")+" "+String(o.gmltla||"");
    }
  }catch(_){}
  name=name.toLowerCase();
  var d=division(m,t);
  if(d===1){
    if(/\b(sec|southeastern)\b/.test(name))return 1;
    if(/\b(big ten|big 10|b1g)\b/.test(name))return .97;
    if(/\b(acc|atlantic coast|big 12|b12)\b/.test(name))return .85;
    if(/\b(american|pac 12|pacific 12)\b/.test(name))return .68;
    return .25;
  }
  if(d===2){
    if(/missouri valley|mvfc|big sky/.test(name))return 1;
    if(/coastal athletic|caa|southern|socon|southland/.test(name))return .82;
    if(/big south|ovc|swac|ivy/.test(name))return .65;
    return .30;
  }
  if(/gliac|miaa|lone star|lsc/.test(name))return 1;
  if(/psac|rmac|nsic|sac|gsc/.test(name))return .85;
  if(/glvc|gmac|siac|ciaa|mec/.test(name))return .70;
  return .35;
}
function coordinatorShare(m,t){
  var user=Number(map(t,"uid"))===Number(m.gmlmyteam_id),sum=0;
  [102,101].forEach(function(pos,i){
    var star=NaN;
    if(user&&m.gmlstafflist&&root.ds_exists(m.gmlstafflist,2)){
      try{
        // Staff "rating" is 1-10 (10 = five stars), so halve it for stars.
        var staff=root.gml_Script_s_get_staff(m,m,pos);
        if(exists(staff))star=Number(map(staff,"rating"))/2;
      }catch(_){}
    }
    if(!Number.isFinite(star)){
      var saved=Number(map(t,i===0?"rb_recruit_oc_rating":"rb_recruit_dc_rating"));
      if(saved>=.5&&saved<=5)star=saved;
    }
    if(!Number.isFinite(star)||star<.5)
      star=clamp(Number(map(t,i===0?"offense":"defense"))/2,.5,5);
    sum+=clamp(star,.5,5);
  });
  return clamp(((sum/2)-.5)/4.5,0,1);
}
function successShare(t){
  var v=Number(map(t,"rb_recruit_prev_success"));
  return root.ds_map_exists(t,"rb_recruit_prev_success")?clamp(v,0,1):.35;
}
function facilityShare(m,t){
  // Facility ratings are saved on the controlled dynasty's manager, not
  // on the per-school team maps. Never use the user's upgrades for CPU teams.
  if(!m||!t||Number(map(t,"uid"))!==Number(m.gmlmyteam_id))return .5;
  var keys=["gmlfacility_stadium","gmlfacility_training","gmlfacility_rehab"];
  var sum=0;
  keys.forEach(function(key){
    var rating=Number(m[key]);
    if(!Number.isFinite(rating)||rating<1)rating=5;
    sum+=clamp((rating-1)/9,0,1);
  });
  return sum/keys.length;
}
function factors(m,t){
  var prestige=clamp(((Number(map(t,"rb_nil_prestige"))||50)-20)/80,0,1);
  return {success:successShare(t),coordinators:coordinatorShare(m,t),
    conference:confShare(m,t),prestige:prestige,facilities:facilityShare(m,t)};
}
function hoursFor(m,t){
  if(m&&m.rbHS)return 0;
  if(!m||!exists(t))return 400;
  var f=factors(m,t);
  // Facilities: stadium, training and rehab (mean of their 1-10 ratings).
  var w=weights();
  var weight=w.success*f.success+w.coordinators*f.coordinators+
    w.conference*f.conference+w.prestige*f.prestige+w.facilities*f.facilities;
  if(f.success===0&&f.coordinators===0&&f.prestige===0&&f.facilities===0)
    return 400;
  return clamp(Math.round((400+1100*weight)/5)*5+draftBonus(m,t),400,1500);
}
function captureSeason(m){
  if(!m||!m.gmlteamlist||!root.ds_exists(m.gmlteamlist,2))return;
  var wins=Object.create(null),games=Object.create(null),titles=Object.create(null),
      conferenceTitles=Object.create(null);
  if(m.gmlschedule&&root.ds_exists(m.gmlschedule,2))
  for(var i=0;i<root.ds_list_size(m.gmlschedule);i++){
    var f=root.ds_list_find_value(m.gmlschedule,i);
    if(!exists(f))continue;
    var a=Number(map(f,"away_team")),h=Number(map(f,"home_team"));
    var as=Number(map(f,"away_score")),hs=Number(map(f,"home_score"));
    if(!Number.isFinite(as)||!Number.isFinite(hs)||as<0||hs<0||as===hs)continue;
    games[a]=(games[a]||0)+1;games[h]=(games[h]||0)+1;
    var winner=as>hs?a:h;
    wins[winner]=(wins[winner]||0)+1;
    var cid=Number(map(f,"cid")),cat=String(map(f,"cat")||"").toLowerCase();
    var mid=String(map(f,"mid")||"");
    if(cat==="cc"||(cid>=6000&&cid<=7103))conferenceTitles[winner]=1;
    if(cid===1000||cid===2000||cid===3000||
      ((cid===4000||cid===4100)&&/^1\./.test(mid)))titles[winner]=1;
  }
  for(var j=0;j<root.ds_list_size(m.gmlteamlist);j++){
    var team=root.ds_list_find_value(m.gmlteamlist,j);
    if(!exists(team))continue;
    var uid=Number(map(team,"uid"));
    var n=games[uid]||0,w=wins[uid]||0;
    if(!n){
      w=Number(map(team,"wins"))||0;
      n=w+(Number(map(team,"losses"))||0);
    }
    if(n<2)continue;
    var pct=w/n;
    // A national title is the full bonus; a conference championship
    // adds a smaller reward, without equating it to winning the nation.
    var titleBonus=titles[uid]?1:(conferenceTitles[uid]?.30:0);
    var score=.6*clamp((pct-.2)/.8,0,1)+.4*titleBonus;
    set(team,"rb_recruit_prev_success",clamp(score,0,1));
    set(team,"rb_recruit_prev_wins",w);
    set(team,"rb_recruit_prev_games",n);
    set(team,"rb_recruit_prev_title",titles[uid]?1:0);
    set(team,"rb_recruit_prev_year",Number(m.gmlyear)||1);
  }
}
function generatePool(){
  var pool=[];
  for(var star=5;star>=1;star--)
    for(var j=0;j<counts[star];j++)pool.push(star);
  for(var i=pool.length-1;i>0;i--){
    var j=roll(0,i),temp=pool[i];pool[i]=pool[j];pool[j]=temp;
  }
  return pool;
}
function price(star){
  var tier=clamp(Math.round(Number(star)||1),1,5),b=bands[tier];
  return Math.round(roll(b[0]/5,b[1]/5)*5*1.10); // 10% higher cost
}
function applyStats(p,star){
  if(!exists(p))return;
  var tier=clamp(Math.round(Number(star)||1),1,5);
  var b=statBands[tier],boost=tier>=2&&tier<=4?roll(0,3):-1;
  ["speed","strength","skill","stamina"].forEach(function(k,i){
    var actual=roll(i===boost?b[4]:b[0],i===boost?b[5]:b[1]);
    var potential=tier===5?10:roll(b[2],b[3]);
    set(p,k,actual);
    set(p,"max_"+k,Math.max(actual,potential));
  });
  set(p,"rb_nil_stars",tier);
  set(p,"rb_recruit_potential_tier",tier);
  set(p,"rb_stat_band_v2",tier);
  set(p,"rb_recruit_class",1);
}
function install(name,func){
  var previous=root[name];
  root[name]=func;
  var g=root.JSON_game;
  if(!g||!Array.isArray(g.Scripts))return;
  for(var i=0;i<g.Scripts.length;i++)if(g.Scripts[i]===previous||
    (Array.isArray(g.ScriptNames)&&(g.ScriptNames[i]===name||g.ScriptNames[i]===name.replace(/^gml_Script_/,''))))g.Scripts[i]=func;
}
var originalPrestigeUpdate=root.rb_nil_update_prestige_after_season;
root.rb_nil_update_prestige_after_season=function(m){
  captureSeason(m);
  return originalPrestigeUpdate.apply(this,arguments);
};
root.rb_nil_budget_for_team=hoursFor;
root.rb_nil_price=price;
var previousRecruitAbility=root.rb_nil_set_recruit_ability;
var creatingRecruitClass=false;
root.rb_nil_set_recruit_ability=function(p,stars){
  if(creatingRecruitClass)return applyStats(p,stars);
  return previousRecruitAbility.apply(this,arguments);
};
// One calculation applies to all college player cards, including the draft,
// saved team rosters, freshmen, and veterans. Native returns half-star units:
// 1 through 10 represent half-star increments from 0.5 to 5.
function nativeStarUnits(p,potential){
  if(!exists(p))return null;
  var fields=["strength","skill","speed","stamina"],total=0;
  for(var i=0;i<fields.length;i++){
    var key=potential?"max_"+fields[i]:fields[i];
    if(!root.ds_map_exists(p,key))return null;
    var value=Number(map(p,key));
    if(!Number.isFinite(value))return null;
    if(potential){
      var current=Number(map(p,fields[i]));
      if(Number.isFinite(current))value=Math.max(value,current);
    }
    total+=clamp(value,0,10);
  }
  return clamp(Math.ceil(total/4),1,10);
}
function isCollege(inst,other,p){
  var m=master(inst,other);
  return !!((m&&m.gmlco_mode)||(inst&&inst.gmlco_mode)||
    (root.global&&root.global.rbCollegeExhibition)||
    (exists(p)&&(root.ds_map_exists(p,"rb_recruit_class")||
      root.ds_map_exists(p,"rb_roster_star_tier")||
      root.ds_map_exists(p,"rb_stat_band_v2"))));
}
var nativeRating=root.gml_Script_s_get_player_rating;
install("gml_Script_s_get_player_rating",function(inst,other,p){
  if(isCollege(inst,other,p)){
    var result=nativeStarUnits(p,false);
    if(result!=null)return result;
  }
  return nativeRating.apply(this,arguments);
});
var nativePotential=root.gml_Script_s_get_player_potential;
if(typeof nativePotential==="function")
install("gml_Script_s_get_player_potential",function(inst,other,p){
  if(isCollege(inst,other,p)){
    var result=nativeStarUnits(p,true);
    if(result!=null)return result;
  }
  return nativePotential.apply(this,arguments);
});
root.rbc27NativeStarsFromBars=nativeStarUnits;
root.rb_nil_format=function(value){
  return String(Math.max(0,Math.round(Number(value)||0)))+"h";
};
root.rb_nil_price_label=function(value){
  return String(Math.max(0,Math.round(Number(value)||0)))+" HRS";
};
// One 40-prospect class, with the original tier proportions.
root.rb_nil_create_star_pool=generatePool;
root.rb_nil_migrate_economy=function(m){
  if(m&&m.rbHS){m.gmlrecruitment_credits_cap=m.gmlrecruitment_credits=m.gmlboost_recruitment_credits_cap=0;return;}
  if(!m||m.gmlmyteam_id<0)return;
  var t=root.gml_Script_s_get_team_by_id(m,m,m.gmlmyteam_id);
  if(!exists(t))return;
  var cap=Number(m.gmlrecruitment_credits_cap)||0;
  if(cap>=400&&cap<=1500)return; // saved hours; never refill mid-class
  cap=hoursFor(m,t);
  m.gmlrecruitment_credits_cap=cap;
  m.gmlrecruitment_credits=cap;
  m.gmlboost_recruitment_credits_cap=0;
  m.gmlrc_season_earned=cap;m.gmlrc_season_spent=0;
  if(m.gmldraftlist&&root.ds_exists(m.gmldraftlist,2))
    for(var i=0;i<root.ds_list_size(m.gmldraftlist);i++){
      var p=root.ds_list_find_value(m.gmldraftlist,i);
      if(exists(p)&&root.ds_map_exists(p,"rb_nil_stars")&&
        Number(map(p,"rc_cost"))>400)
        set(p,"rc_cost",price(map(p,"rb_nil_stars")));
    }
};
// Retain native creation, cleanup, grading, sort and save. Patch the
// college-only loop bound and legacy 50-person minimum checks.
function compileNative(name,needle,replacement){
  var original=root[name];
  if(typeof original!=="function")return null;
  var source=Function.prototype.toString.call(original);
  if(source.split(needle).length!==2)return null;
  try{return root.Function("return ("+source.replace(needle,replacement)+");")();}catch(_){return null;}
}
var nativeCreateDraft=root.RBC27NativeCollegeDraft40?root.gml_Script_s_create_draftlist:
  compileNative("gml_Script_s_create_draftlist","? 100 : 50","? 40 : 50");
var qbDraftCheck=compileNative("gml_Script_s_do_qb_draft_round",
  "yyfless(ds_list_size(yyInst(_inst, _other, YYASSET_REF(0x00000062)).gmldraftlist), 50)",
  "yyfless(ds_list_size(yyInst(_inst, _other, YYASSET_REF(0x00000062)).gmldraftlist), yyGetBool(gml_Script_s_is_co_mode(_inst, _other)) ? 1 : 50)");
if(nativeCreateDraft){
  if(qbDraftCheck)install("gml_Script_s_do_qb_draft_round",qbDraftCheck);
  install("gml_Script_s_create_draftlist",function(inst,other){
    creatingRecruitClass=true;
    try{return nativeCreateDraft.apply(this,arguments);}
    finally{creatingRecruitClass=false;}
  });
}else{
  // Keep the legacy engine usable if the compiled runner changes.
  root.rb_nil_create_star_pool=function(){var pool=generatePool();return pool.concat(pool, pool.slice(0,20));};
  console.warn("[RBC27 recruiting] Native class signatures changed; retaining legacy count");
}
var nativeUpdatePage=root.gml_Script_s_update_draft_page;
install("gml_Script_s_update_draft_page",function(inst,other){
  var m=master(inst,other);
  if(!m||!m.gmlco_mode)return nativeUpdatePage.apply(this,arguments);
  var n=root.ds_list_size(m.gmldraftlist);
  var pages=Math.max(1,Math.ceil(n/40));
  var group=clamp(Math.floor(Number(m.gmldraft_page)||1),1,pages);
  var remaining=Math.max(0,n-(group-1)*40);
  var sub=clamp(Math.floor(Number(m.rbRecruitSubpage)||0),0,
    Math.max(0,Math.min(3,Math.ceil(remaining/10)-1)));
  var first=(group-1)*40+sub*10,last=Math.min(n,first+10);
  m.gmldraft_page=Math.floor(first/10)+1;
  inst.gmlpage_max=Math.max(1,Math.ceil(n/10));
  try{return nativeUpdatePage.apply(this,arguments);}
  finally{
    m.gmldraft_page=group;m.rbRecruitSubpage=sub;inst.gmlpage_max=pages;
    try {
      root.yyInst(inst,other,100064).gmltext=
        "PAGE "+group+"/"+pages+" ["+(first+1)+"-"+last+"/"+Math.min(group*40,n)+"]";
      root.yyInst(inst,other,100062).visible=first>0;
      root.yyInst(inst,other,100063).visible=last<n;
    }catch(e){console.warn("[Recruiting] Page indicators",e);}
  }
});
function movePage(inst,other,direction){
  var m=master(inst,other);
  if(!m||!m.gmlco_mode)return false;
  var draft=root.yyInst(inst,other,root.YYASSET_REF(0x0000009b));
  if(!draft)return false;
  var n=root.ds_list_size(m.gmldraftlist),pages=Math.max(1,Math.ceil(n/40));
  var group=clamp(Number(m.gmldraft_page)||1,1,pages);
  var sub=clamp(Number(m.rbRecruitSubpage)||0,0,3);
  var first=(group-1)*40+sub*10;
  if(direction>0){
    if(sub<3&&first+10<n)sub++;
    else{group=group>=pages?1:group+1;sub=0;}
  }else{
    if(sub>0)sub--;
    else{group=group<=1?pages:group-1;
      sub=clamp(Math.ceil((n-(group-1)*40)/10)-1,0,3);}
  }
  m.gmldraft_page=group;m.rbRecruitSubpage=sub;
  root.gml_Script_s_update_draft_page(draft,inst);
  return true;
}
var oldNext=root.gml_Script_btn_click_DraftNext;
install("gml_Script_btn_click_DraftNext",function(inst,other){
  if(movePage(inst,other,1))return;
  return oldNext.apply(this,arguments);
});
var oldPrev=root.gml_Script_btn_click_DraftPrev;
install("gml_Script_btn_click_DraftPrev",function(inst,other){
  if(movePage(inst,other,-1))return;
  return oldPrev.apply(this,arguments);
});
// The HOURS meters (Admissions header, obj_salarycap bar on the staff and
// facility screens). With the recruiting revamp on, native Admissions is
// gone and the saved scholarship fund (gmlrecruitment_credits) is never
// spent, so the meters show the revamp's season budget instead: hours not
// yet spent this season / this season's hours (the same hoursFor formula,
// so staff and facility upgrades show up here right away).
function meterHours(m){
  var R=root.RBC27Recruiting;
  if(R&&typeof R.seasonHours==="function"&&R.active(m)){
    try{var h=R.seasonHours(m);if(h&&h.total>0)return h;}catch(_){}
  }
  return {left:Number(m.gmlrecruitment_credits)||0,total:Number(m.gmlrecruitment_credits_cap)||0};
}
var oldMeter=root.gml_Script_draw_custom_recruitment_credits_display;
install("gml_Script_draw_custom_recruitment_credits_display",function(inst,other,x,y){
  var m=master(inst,other);
  if(m&&m.rbHS)return;
  if(!m||!m.gmlco_mode)return oldMeter.apply(this,arguments);
  root.draw_set_halign(0);
  var h=meterHours(m);
  return root.gml_Script_draw_hd_text(inst,other,x,y,
    "HOURS "+root.rb_nil_format(h.left)+"/"+root.rb_nil_format(h.total));
});
var oldSalaryCreate=root.gml_Object_obj_salarycap_Create_0;
root.gml_Object_obj_salarycap_Create_0=function(inst,other){
  var r=oldSalaryCreate.apply(this,arguments),m=master(inst,other);
  if(m&&m.rbHS){inst.visible=false;inst.gmlactive=false;return r;}
  if(m&&m.gmlco_mode){
    var h=meterHours(m);
    inst.gmltitle="RECRUITING HOURS "+root.rb_nil_format(h.left)+
      " / "+root.rb_nil_format(h.total);
    inst.gmlpercent=h.total>0?100*h.left/h.total:0;
  }
  return r;
};
if(root.JSON_game&&Array.isArray(root.JSON_game.GMObjects)){
  var salary=root.JSON_game.GMObjects.find(function(o){return o&&o.pName==="obj_salarycap";});
  if(salary)salary.CreateEvent=root.gml_Object_obj_salarycap_Create_0;
}
var oldNews=root.gml_Script_s_add_news;
install("gml_Script_s_add_news",function(inst,other,msg){
  // 'news.drop': a news item nobody should see (Coach mode: college news
  // about the school you are parked on while you coach in the NFL,
  // dynasty/pro-league.js). Nobody listening = every item shows.
  if(root.RBC27&&root.RBC27.modifiers&&root.RBC27.modifiers('news.drop').apply(false,{master:master(inst,other),text:msg}))return;
  if(typeof msg==="string"&&/NIL Budget:|NIL budget has been refilled/.test(msg)){
    if(master(inst,other)?.rbHS)return;
    arguments[2]=msg.replace("NIL Budget:","Recruiting Hours:").
      replace("Your NIL budget has been refilled.","Your recruiting hours have been refilled.");
  }
  return oldNews.apply(this,arguments);
});
// End of the pro draft review. Native adds each departing player's bonus
// to the scholarship fund, but college saves never take new fund money
// (RetroBowl.js recruitment_credits_add), and the fund always reads full,
// so it showed a "fund is now filled, you received $0" pop-up every
// season. College keeps the achievement checks and skips the money.
var oldEndDraft=root.gml_Script_s_end_college_draft;
if(typeof oldEndDraft==="function")install("gml_Script_s_end_college_draft",function(inst,other){
  var m=master(inst,other);
  if(!m||!m.gmlco_mode)return oldEndDraft.apply(this,arguments);
  var list=m.gmlcollege_draft,credits=0,drafted=0;
  if(list&&root.ds_exists(list,2))
    for(var i=0;i<root.ds_list_size(list);i++){
      var entry=root.ds_list_find_value(list,i);
      root.gml_Script_s_college_draft_check_achievements(inst,other,entry);
      credits+=Number(map(entry,"credits"))||0;
      if(Number(map(entry,"pick_round"))<4)drafted++;
    }
  if(!m.rbHS&&draftOn())saveDraftHours(inst,other,m,credits,drafted);
  return false;
});
// Draft hours: stored for next season (gmlyear goes up when it starts).
function saveDraftHours(inst,other,m,credits,drafted){
  var t=root.gml_Script_s_get_team_by_id(m,m,m.gmlmyteam_id);
  if(!exists(t))return 0;
  var year=(Number(m.gmlyear)||1)+1;
  if(Number(map(t,"rb_recruit_draft_year"))===year)return Number(map(t,"rb_recruit_draft_hours"))||0;
  var hours=Math.round(Math.min(draftValue('draftHoursCap'),credits*draftValue('draftHoursRate')));
  set(t,"rb_recruit_draft_hours",hours);
  set(t,"rb_recruit_draft_year",year);
  if(hours>0)root.gml_Script_s_add_news(inst,other,(drafted?(drafted===1?"1 player":drafted+" players")+
    " went in the pro draft. ":"")+"Your leaving players add "+hours+" recruiting hours to next season's budget.");
  return hours;
}
["gml_Script_recruitment_credits_toggle_roster_size",
 "gml_Script_recruitment_credits_button_click_boost",
 "gml_Script_btn_response_boost_recruitment_credits"].forEach(function(name){
  var original=root[name];
  if(typeof original==="function")install(name,function(inst,other){
    var m=master(inst,other);
    if(m&&m.gmlco_mode)return;
    return original.apply(this,arguments);
  });
});
// The CPU recruits in its OWN FBS/FCS/D2 division at the same star bands and
// hour prices. Remove the old half-star FCS exception from roster-overhaul.
root.rb_dynasty_ai_recruit_class=function(m){
  if(m&&m.rbHS)return;
  if(!m||!m.gmlco_mode||!m.gmlteamlist)return;
  var year=Number(m.gmlyear)||1;if(year===1)return;
  var slots=root.rb_dynasty_positions||["QB","RB","WR","WR","WR","TE",
    "OL","OL","OL","OL","OL","DL","DL","DL","DL","OLB","OLB","MLB",
    "DB","DB","S","S","K","P"];
  // Each division's 1-5-star class is rated relative to its peers.
  // 65% program prestige, 35% last-season success drive CPU talent.
  var low=[0,.58,.30,.10,.018,.002],high=[0,.04,.10,.24,.40,.22];
  function chooseStar(q){
    var p=Math.random(),total=0;
    for(var s=1;s<=5;s++){
      total+=low[s]*(1-q)+high[s]*q;
      if(p<total)return s;
    }
    return 5;
  }
  function choosePosition(roster){
    var need={},have={};
    slots.forEach(function(pos){need[pos]=(need[pos]||0)+1;});
    roster.forEach(function(p){if(p)have[p.pos]=(have[p.pos]||0)+1;});
    var gaps=slots.filter(function(pos){return (have[pos]||0)<need[pos];});
    if(gaps.length)return gaps[roll(0,gaps.length-1)];
    var depth=slots.filter(function(pos){return pos!=="K"&&pos!=="P";});
    return depth[roll(0,depth.length-1)];
  }
  for(var i=0;i<root.ds_list_size(m.gmlteamlist);i++){
    var t=root.ds_list_find_value(m.gmlteamlist,i);
    // The user's 4-8 possible additions remain managed via Admissions.
    if(!exists(t)||Number(map(t,"uid"))===Number(m.gmlmyteam_id)||
      Number(map(t,"rb_dynasty_last_class"))===year)continue;
    var roster=root.rb_dynasty_from_team(t)||root.rb_dynasty_generate_roster(m,t,year);
    if(!Array.isArray(roster))continue;
    var savedYear=Number(map(t,"rb_dynasty_roster_year"))||year;
    if(savedYear<year&&typeof root.rb_dynasty_advance_roster==="function")
      for(var season=savedYear+1;season<=year;season++)
        roster=root.rb_dynasty_advance_roster(m,t,season,roster);
    roster=roster.slice(0,30);
    var target=Math.min(30-roster.length,roll(4,8));
    var available=hoursFor(m,t),f=factors(m,t);
    var quality=clamp(.65*f.prestige+.35*f.success,0,1);
    for(var j=0;j<target;j++){
      // Reserve minimal hours for every remaining recruit.
      var allowance=available-(target-j-1)*Math.round(bands[1][0]*1.10);
      var cost=0,star=1;
      for(var n=0;n<12;n++){
        var sampled=chooseStar(quality),candidateCost=price(sampled);
        if(candidateCost<=allowance){star=sampled;cost=candidateCost;break;}
      }
      if(!cost)for(var retry=0;retry<12;retry++){
        var minCost=price(1);if(minCost<=allowance){cost=minCost;break;}
      }
      if(!cost)break;
      var pos=choosePosition(roster);
      var p=root.rb_dynasty_make_player(t,pos,star,cost,year);
      if(!p)continue;
      // The roster factory already assigns both current and potential
      // attributes using the same band table as the 40-player draft.
      // Do not reroll a new CPU player's four bars a second time.
      p.age=18;p.nil=cost;
      root.rb_dynasty_seed_past(p,year);
      roster.push(p);available-=cost;
    }
    if(typeof root.rb_dynasty_reserve_depth==="function")
      root.rb_dynasty_reserve_depth(roster);
    roster.sort(function(a,b){
      return slots.indexOf(a.pos)-slots.indexOf(b.pos)||b.stars-a.stars;
    });
    root.rb_dynasty_save_roster(t,roster,year);
    set(t,"rb_dynasty_last_class",year);
  }
};
// Extra CPU classes are applied once per season and never exceed 30.
// Read-only developer diagnostics, accessible in the browser console.
root.rbc27RecruitingDebug=function(){
  var m=typeof root.rb_dynasty_ui_master==='function'?root.rb_dynasty_ui_master():master(null,null);
  if(!m||!m.gmlco_mode){console.warn("Open a college dynasty save first.");return null;}
  var t=root.gml_Script_s_get_team_by_id(m,m,m.gmlmyteam_id);
  var info={division:division(m,t),hours:hoursFor(m,t),factors:factors(m,t),weights:weights(),
    available:Number(m.gmlrecruitment_credits),
    prospects:m.gmldraftlist&&root.ds_exists(m.gmldraftlist,2)?
      root.ds_list_size(m.gmldraftlist):0};
  console.table(info);return info;
};
console.info("[RBC27 recruiting] 40 division-specific recruits; 400-1500 hours; 4 x 10 browsing");
})(typeof window!=="undefined"?window:null);
