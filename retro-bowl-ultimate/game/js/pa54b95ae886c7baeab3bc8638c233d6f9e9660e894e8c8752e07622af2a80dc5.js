/* D2 runtime compatibility: activate a third GameMaker college subdivision.
 * Applied before GameMaker_Init; leaves existing FBS/FCS saves unchanged. */
(function(root){
"use strict";
if(!root||root.__rbc27D2Compatibility)return;
root.__rbc27D2Compatibility=true;
function replace(name,handler){
  var original=root[name];
  root[name]=handler;
  if(root.RBC27&&root.RBC27.layer)root.RBC27.layer(name,"dynasty/d2-compatibility",original); // visible to the owner check (core.js)
  var game=root.JSON_game;
  if(!game||!Array.isArray(game.Scripts))return;
  // GameMaker's numeric script calls are resolved from Scripts[], not window.
  var index={
    gml_Script_s_custom_data_template:1703,
    gml_Script_s_custom_data_load:1692,
    gml_Script_s_get_subdiv_name:646,
    gml_Script_s_get_custom_data_subdivision:1711,
    gml_Script_s_reset_competitions_and_subdivisions_pools_and_rankings:2227,
    gml_Script_s_competitions_status_update:2228,
    gml_Script_s_subdivision_update_rankings:2240,
    gml_Script_s_co_subdivision_init:1765,
    gml_Script_s_competition_pool_team:424
  };
  var i=Array.isArray(game.ScriptNames)?game.ScriptNames.indexOf(name):-1;
  if(i<0)i=index[name];
  if(Number.isInteger(i))game.Scripts[i]=handler;
}
function makeNative(inst,constructorName,argumentsList){
  try{
    if(typeof root.__yy_gml_object_create!=="function"||
       typeof root.__yy_method!=="function"||
       typeof root[constructorName]!=="function")return null;
    return root.__yy_gml_object_create.apply(null,
      [inst,root.__yy_method(inst,root[constructorName])].concat(argumentsList||[]));
  }catch(e){console.warn("[D2] Native struct fallback",e);return null;}
}
function extendData(data,inst){
  if(data&&data!==-4&&Array.isArray(data.gmlsubdivisions)){
    if(!data.gmlsubdivisions[3]){
      var native=makeNative(inst,
        "gml_Script____struct___139_s_custom_data_template_gml_GlobalScript_s_college_custom_data",["D2"]);
      data.gmlsubdivisions[3]=native||{gmlname:"D2"};
    }
    data.gmlsubdivisions[3].gmlname="D2";
  }
  return data;
}
if(typeof root.gml_Script_s_custom_data_load==="function"){
  var origLoad=root.gml_Script_s_custom_data_load;
  replace("gml_Script_s_custom_data_load",function(inst,other){
    return extendData(origLoad.apply(this,arguments),inst);
  });
}
if(typeof root.gml_Script_s_custom_data_template==="function"){
  var origTemplate=root.gml_Script_s_custom_data_template;
  replace("gml_Script_s_custom_data_template",function(inst,other){
    return extendData(origTemplate.apply(this,arguments),inst);
  });
}
if(typeof root.gml_Script_s_get_subdiv_name==="function"){
  var origName=root.gml_Script_s_get_subdiv_name;
  replace("gml_Script_s_get_subdiv_name",function(inst,other,tier){
    return Number(tier)===3?"D2":origName.apply(this,arguments);
  });
}
if(typeof root.gml_Script_s_get_custom_data_subdivision==="function"){
  var originalCustomSubdivision=root.gml_Script_s_get_custom_data_subdivision;
  replace("gml_Script_s_get_custom_data_subdivision",function(inst,other,tier){
    if(Number(tier)!==3)return originalCustomSubdivision.apply(this,arguments);
    var master=null;
    try{master=root.yyInst(inst,other,root.YYASSET_REF(0x00000062));}catch(_){}
    if(master&&master.gmlcustom_data){
      extendData(master.gmlcustom_data,inst);
      return master.gmlcustom_data.gmlsubdivisions[3];
    }
    return {gmlname:"D2"};
  });
}
function ensureRankings(inst,other){
  try{
    var master=null;
    try{if(root.global&&root.global.gmlg_m!=null)
      master=root.yyInst(inst,other,root.global.gmlg_m);}catch(_){}
    if(!master&&typeof root.YYASSET_REF==="function")
      master=root.yyInst(inst,other,root.YYASSET_REF(0x00000062));
    if(master&&Array.isArray(master.gmlsubdiv_data)&&!master.gmlsubdiv_data[3]){
      master.gmlsubdiv_data[3]=makeNative(master,
        "gml_Script____struct___178_s_reset_competitions_and_subdivisions_pools_and_rankings_gml_GlobalScript_s_college_competitions",[])||
        {gmlrankings:[],gmlrankings_week:0,gmlrankings_week_done:0};
    }
    return master;
  }catch(e){console.warn("[D2] Ranking initialization deferred",e);return null;}
}
if(typeof root.gml_Script_s_reset_competitions_and_subdivisions_pools_and_rankings==="function"){
  var origReset=root.gml_Script_s_reset_competitions_and_subdivisions_pools_and_rankings;
  replace("gml_Script_s_reset_competitions_and_subdivisions_pools_and_rankings",function(inst,other){
    var result=origReset.apply(this,arguments);
    ensureRankings(inst,other);
    return result;
  });
}
if(typeof root.gml_Script_s_competitions_status_update==="function"){
  var origStatus=root.gml_Script_s_competitions_status_update;
  replace("gml_Script_s_competitions_status_update",function(inst,other){
    var master=ensureRankings(inst,other);
    if(master&&master.rbHS){
      for(var tier=3;tier<=master.rbHS.classes.length;tier++)
        root.gml_Script_s_subdivision_update_rankings(inst,other,tier);
    }else if(master&&master.gmlco_mode&&master.gmlteamlist&&master.gmlsubdiv_data[3]){
      try{root.gml_Script_s_subdivision_update_rankings(inst,other,3);}
      catch(e){console.warn("[D2] Rankings update deferred",e);}
    }
    return origStatus.apply(this,arguments);
  });
}
if(typeof root.gml_Script_s_subdivision_update_rankings==="function"){
  var originalD2Rank=root.gml_Script_s_subdivision_update_rankings;
  replace("gml_Script_s_subdivision_update_rankings",function(inst,other,tier){
    if(Number(tier)===3)ensureRankings(inst,other);
    return originalD2Rank.apply(this,arguments);
  });
}
if(typeof root.gml_Script_s_co_subdivision_init==="function"){
  var originalD2Panel=root.gml_Script_s_co_subdivision_init;
  replace("gml_Script_s_co_subdivision_init",function(inst,other){
    if(Number(inst&&inst.gml_tier)===3)ensureRankings(inst,other);
    return originalD2Panel.apply(this,arguments);
  });
}
// The D2 Final Four pool uses tm:c_win:4101,4102,4103,4104. The native
// competition_pool_team parser recognizes only win/best_win/excl_any/rank_fill;
// c_win exists as a fixture SOURCE but is not a supported pool directive.
// Resolve the completed week-19 regional *finals* (not the first round).
if(typeof root.gml_Script_s_competition_pool_team==="function"){
  var originalPoolTeam=root.gml_Script_s_competition_pool_team;
  replace("gml_Script_s_competition_pool_team",function(inst,other,pool,source,ids){
    if(source!=="c_win")return originalPoolTeam.apply(this,arguments);
    var master=null;
    try{master=root.yyInst(inst,other,root.YYASSET_REF(0x00000062));}catch(_){}
    var standings=pool&&pool.gmlrankings;
    var fixtures=master&&master.gmlschedule;
    if(!Array.isArray(standings)||!fixtures||typeof root.ds_list_size!=="function")
      return;
    var wanted=String(ids||"").split(",").map(Number);
    var count=Number(root.ds_list_size(fixtures))||0;
    for(var k=0;k<wanted.length;k++){
      var cid=wanted[k],champion=-1;
      if(!Number.isInteger(cid)||cid<4101||cid>4104)continue;
      for(var i=0;i<count;i++){
        var fix=root.ds_list_find_value(fixtures,i);
        if(!fix||Number(root.ds_map_find_value(fix,"cid"))!==cid||
           Number(root.ds_map_find_value(fix,"week"))!==19)continue;
        var awayScore=Number(root.ds_map_find_value(fix,"away_score"));
        var homeScore=Number(root.ds_map_find_value(fix,"home_score"));
        if(awayScore<0||homeScore<0||!Number.isFinite(awayScore)||
           !Number.isFinite(homeScore))break;
        champion=Number(root.gml_Script_s_get_fix_winner_id(inst,other,fix));
        break;
      }
      if(champion<0)continue;
      for(var j=0;j<standings.length;j++){
        var team=root.yyInst(inst,other,standings[j]);
        if(team&&Number(team.gmluid)===champion){
          root.gml_Script_s_competition_pool_add_team(inst,other,pool,standings[j]);
          break;
        }
      }
    }
  });
}
root.RBC27D2CompatibilityStats=function(){
  try{
    var master=root.yyInst(null,null,root.global.gmlg_m);
    return {rankings:!!(master.gmlsubdiv_data&&master.gmlsubdiv_data[3]),
      customData:!!(master.gmlcustom_data&&master.gmlcustom_data.gmlsubdivisions&&
        master.gmlcustom_data.gmlsubdivisions[3])};
  }catch(e){return {error:String(e)};}
};
})(typeof window!=="undefined"?window:null);
