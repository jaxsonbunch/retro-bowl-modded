/* D2 postseason: regional bracket pages after the native FCS bracket,
 * pixel team logos reused from native team cards, and FCS-style advancing
 * teams news. All fixtures and existing GameMaker postseason logic stay native. */
(function(root){
"use strict";
if(!root||root.__rbc27D2PostseasonUI)return;
root.__rbc27D2PostseasonUI=true;
var REGION_IDS=[4101,4102,4103,4104,4100],NAME_CACHE=new Map();
function install(name,handler){
 var old=root[name];
 if(typeof old!=="function")return;
 var wrapped=handler(old),game=root.JSON_game,indices=[];
 root[name]=wrapped;
 if(game&&Array.isArray(game.Scripts)){
  if(Array.isArray(game.ScriptNames)){
   var named=game.ScriptNames.indexOf(name);
   if(named>=0)indices.push(named);
  }
  for(var i=0;i<game.Scripts.length;i++)
   if(game.Scripts[i]===old)indices.push(i);
  indices.forEach(function(i){game.Scripts[i]=wrapped;});
 }
}
function value(map,key){
 try{return root.ds_map_find_value(map,key);}catch(e){return undefined;}
}
function manager(inst,other){
 try{return root.yyInst(inst,other,root.global.gmlg_m);}catch(e){return null;}
}
function isD2(inst,other,gm){
 if(!gm)return false;
 if(Number(gm.gmlmyteam_id)>=299&&Number(gm.gmlmyteam_id)<=458)return true;
 try{return Number(root.gml_Script_s_get_subdivision(inst,other,gm.gmlmyteam))===3;}
 catch(e){return false;}
}
function region(conf){
 if(conf>=40&&conf<=43)return 0;
 if(conf>=44&&conf<=47)return 1;
 if(conf>=48&&conf<=51)return 2;
 if(conf>=52&&conf<=56)return 3;
 return 0;
}
function scan(gm){
 var list=[],byMatch=new Map();
 if(!gm||!gm.gmlschedule)return {list:list,byMatch:byMatch};
 try{
  for(var i=0,n=root.ds_list_size(gm.gmlschedule);i<n;i++){
   var f=root.ds_list_find_value(gm.gmlschedule,i),
       cid=Number(value(f,"cid"));
   if(REGION_IDS.indexOf(cid)<0)continue;
   list.push(f);
   byMatch.set(cid+":"+String(value(f,"mid")),f);
  }
 }catch(e){console.warn("[D2 bracket] Schedule read failed",e);}
 return {list:list,byMatch:byMatch};
}
function teamName(inst,other,id){
 id=Number(id);
 if(!(id>=0))return "TBD";
 if(NAME_CACHE.has(id))return NAME_CACHE.get(id);
 var name=String(id);
 try{
  var t=root.gml_Script_s_get_team_by_id(inst,other,id);
  name=String(value(t,"tla")||value(t,"name")||id);
 }catch(e){}
 NAME_CACHE.set(id,name);
 return name;
}
function fullName(inst,other,id){
 try{
  var name=root.gml_Script_s_get_team_name_by_id(inst,other,id);
  if(name&&name!==-4)return String(name);
 }catch(e){}
 return teamName(inst,other,id);
}
function label(inst,other,x,y,str){
 if(typeof root.gml_Script_draw_hd_text==="function")
  root.gml_Script_draw_hd_text(inst,other,x,y,String(str));
}
function drawLogo(panel,other,id,x,y){
 if(!(id>=0)){label(panel,other,x,y,"TBD");return;}
 var image=null;
 try{
  var api=root.RBC27TeamCards;
  if(api&&typeof api.logoForUid==="function")image=api.logoForUid(id);
 }catch(e){}
 if(image && Number(image.width)>0 && Number(image.height)>0 &&
    typeof root.draw_sprite_ext==="function"){
  var scale=Math.min(26/image.width,19/image.height,1.5);
  var w=image.width*scale,h=image.height*scale;
  root.draw_sprite_ext(panel,image.sprite,0,x-w/2,y-h/2,
    scale,scale,0,16777215,1);
 }else{
  // Loading/deleted sprites get a legible name until their PNG is ready.
  label(panel,other,x,y,teamName(panel,other,id));
 }
}
function match(panel,other,f,x,y){
 var away=Number(value(f,"away_team")),home=Number(value(f,"home_team")),
     as=Number(value(f,"away_score")),hs=Number(value(f,"home_score"));
 if(!f){away=home=-1;as=hs=-1;}
 drawLogo(panel,other,away,x-25,y);
 drawLogo(panel,other,home,x+25,y);
 label(panel,other,x,y-2,"VS");
 if(away>=0&&home>=0&&as>=0&&hs>=0){
  label(panel,other,x-25,y+13,as);
  label(panel,other,x+25,y+13,hs);
 }
}
function drawBracket(panel,other){
 var page=Number(panel.gml_page)-Number(panel.gmlrbcD2Base);
 if(page<0||page>=REGION_IDS.length)return;
 var cid=REGION_IDS[page],x=Number(panel.x)||0,y=Number(panel.y)||0;
 var fixture=function(mid){return panel.gmlrbcD2Fixtures.get(cid+":"+mid);};
 var prev={
  font:typeof root.draw_get_font==="function"?root.draw_get_font():null,
  color:typeof root.draw_get_color==="function"?root.draw_get_color():null,
  halign:typeof root.draw_get_halign==="function"?root.draw_get_halign():null,
  valign:typeof root.draw_get_valign==="function"?root.draw_get_valign():null,
  alpha:typeof root.draw_get_alpha==="function"?root.draw_get_alpha():null
 };
 try{
  if(typeof root.draw_set_font==="function")root.draw_set_font(root.global.gmlfnt_small_flex);
  if(typeof root.draw_set_halign==="function")root.draw_set_halign(1);
  if(typeof root.draw_set_valign==="function")root.draw_set_valign(1);
  if(typeof root.draw_set_alpha==="function")root.draw_set_alpha(1);
  if(typeof root.draw_set_color==="function")root.draw_set_color(16777215);
  if(page<4){
   label(panel,other,x+80,y+18,"FIRST ROUND");
   label(panel,other,x+215,y+18,"SECOND ROUND");
   label(panel,other,x+348,y+18,"REGIONAL FINAL");
   for(var i=0;i<4;i++)match(panel,other,fixture("3.0"+(i+1)),x+80,y+39+i*25);
   match(panel,other,fixture("2.01"),x+215,y+53);
   match(panel,other,fixture("2.02"),x+215,y+103);
   match(panel,other,fixture("1.01"),x+348,y+78);
  }else{
   label(panel,other,x+125,y+18,"NATIONAL SEMIFINALS");
   label(panel,other,x+330,y+18,"NATIONAL FINAL");
   match(panel,other,fixture("2.01"),x+125,y+54);
   match(panel,other,fixture("2.02"),x+125,y+104);
   match(panel,other,fixture("1.01"),x+330,y+79);
   label(panel,other,x+229,y+130,"SUPER REGION WINNERS RESEEDED 1-4");
  }
 }finally{
  if(prev.font!=null&&typeof root.draw_set_font==="function")root.draw_set_font(prev.font);
  if(prev.color!=null&&typeof root.draw_set_color==="function")root.draw_set_color(prev.color);
  if(prev.halign!=null&&typeof root.draw_set_halign==="function")root.draw_set_halign(prev.halign);
  if(prev.valign!=null&&typeof root.draw_set_valign==="function")root.draw_set_valign(prev.valign);
  if(prev.alpha!=null&&typeof root.draw_set_alpha==="function")root.draw_set_alpha(prev.alpha);
 }
}
// The native FCS 2-page bracket uses "mid" IDs shared by every D2 region.
// Filter D2 bkt entries from ONLY the native FCS display so they do not
// overwrite FCS's match positions; D2 remains in the real schedule/news.
install("gml_Script_s_co_schedule_filter_format",function(old){
 return function(inst,other,out,week,mode,format){
  var before=Array.isArray(out)?out.length:0;
  var result=old.apply(this,arguments);
  if(Number(mode)!==3||format!=="bkt"||!Array.isArray(out))return result;
  var gm=manager(inst,other),list=gm&&gm.gmlschedule;
  if(!list||gm.rbHS)return result;
  var cids=[];
  try{
   for(var i=0,n=root.ds_list_size(list);i<n;i++){
    var f=root.ds_list_find_value(list,i);
    if(String(value(f,"show"))!=="bkt")continue;
    if(week!==undefined&&week!==-4&&Number(value(f,"week"))!==Number(week))continue;
    cids.push(Number(value(f,"cid")));
   }
  }catch(e){return result;}
  if(out.length-before!==cids.length)return result;
  for(var j=cids.length-1;j>=0;j--)
   if(cids[j]!==4000)out.splice(before+j,1);
  return result;
 };
});
install("gml_Script_s_co_schedule_init",function(old){
 return function(inst,other){
  var result=old.apply(this,arguments);
  var gm=manager(inst,other);
  if(!inst||Number(inst.gml_mode)!==3||!gm)return result;
  var f=scan(gm);
  if(f.list.length===0)return result; // Legacy D1-only schedules.
  // The stock game hides the FCS bracket at Week 21 because its last
  // "bkt" round is Week 20 (the title game uses "std"). Keep the native
  // FCS pages visible through the title week so D2 really stays below it.
  if(Number(inst.gml_week)>=21&&!inst.gml_show_bracket&&
     Number(inst.gml_playoffs_size)>0&&Array.isArray(inst.gml_playoffs)){
   if(typeof root.gml_Script_s_set_matchlist_bracket_coords==="function")
    root.gml_Script_s_set_matchlist_bracket_coords(inst,other,inst.gml_playoffs,inst.id);
   inst.gml_max_page=Number(inst.gml_max_page)+2;
   inst.gml_show_bracket=true;
  }
  // Preserve the native FCS pages (already included in gml_max_page).
  // Append five D2 pages AFTER them, not over them.
  var first=Number(inst.gml_max_page)+1;
  if(!Number.isFinite(first)||first<0)first=0;
  inst.gmlrbcD2=true;
  inst.gmlrbcD2Base=first;
  inst.gmlrbcD2Fixtures=f.byMatch;
  inst.gml_max_page=first+REGION_IDS.length-1;
  if(isD2(inst,other,gm)&&Number(gm.gmlweek)>=17)
   inst.gml_page=first+region(Number(gm.gmlmyconference));
  if(typeof root.gml_Script_s_co_schedule_refresh==="function")
   root.gml_Script_s_co_schedule_refresh(inst,other);
  return result;
 };
});
install("gml_Script_s_co_schedule_refresh",function(old){
 return function(inst,other){
  var result=old.apply(this,arguments);
  if(inst&&inst.gmlrbcD2&&Number(inst.gml_page)>=Number(inst.gmlrbcD2Base)){
   var p=Number(inst.gml_page)-Number(inst.gmlrbcD2Base);
   var heading=p===4?"NATIONAL FINAL FOUR":"SUPER REGION "+(p+1);
   inst.gmltitle="D2 "+heading+" ("+(Number(inst.gml_page)+1)+"/"+
     (Number(inst.gml_max_page)+1)+")";
  }
  return result;
 };
});
// Other files can take over the plain match rows (frame, title and bracket
// stay native): RBC27.modifiers('league.scheduleRows').add(id, fn) where
// fn(drawer, {inst, other}) returns a function(inst, other) that draws them
// (set .keepRows on it to draw after the native rows instead).
function rowsDrawer(inst,other){
 var R=root.RBC27;
 if(!R||typeof R.modifiers!=="function")return null;
 var d=R.modifiers("league.scheduleRows").apply(null,{inst:inst,other:other});
 return typeof d==="function"?d:null;
}
function drawSchedule(old,self,args,inst,other){
 var rows=rowsDrawer(inst,other);
 if(!rows)return old.apply(self,args);
 if(rows.keepRows){var r=old.apply(self,args);rows(inst,other);return r;}
 var size=inst.gml_schedule_size;
 inst.gml_schedule_size=0;
 try{old.apply(self,args);}
 finally{inst.gml_schedule_size=size;}
 rows(inst,other);
}
install("gml_Script_s_co_schedule_draw_gui",function(old){
 return function(inst,other){
  if(!inst||!inst.gmlrbcD2)
   return drawSchedule(old,this,arguments,inst,other);
  if(Number(inst.gml_page)<Number(inst.gmlrbcD2Base)){
   // Native FCS bracket pages are located relative to max_page. The five
   // appended D2 pages must not shift those native draw coordinates.
   var total=inst.gml_max_page;
   inst.gml_max_page=Number(inst.gmlrbcD2Base)-1;
   try{return drawSchedule(old,this,arguments,inst,other);}
   finally{inst.gml_max_page=total;}
  }
  var shown=inst.gml_show_bracket;
  inst.gml_show_bracket=false;
  try{old.apply(this,arguments);}
  finally{inst.gml_show_bracket=shown;}
  drawBracket(inst,other);
 };
});
// Use the EXACT "msg_TeamsAdvance" template/Continue workflow that FCS uses.
// Read every completed D2 fixture (including the human's own match), so
// the news does not silently omit user-controlled teams.
function resultRow(inst,other,cid,level,title,names){
 var obj=null,ctor=root.gml_Script____struct___152_s_create_postseason_result_gml_GlobalScript_s_college_postseason;
 try{
  if(typeof root.__yy_gml_object_create==="function"&&
     typeof root.__yy_method==="function"&&typeof ctor==="function"){
   obj=root.__yy_gml_object_create(inst,root.__yy_method(inst,ctor),
     "bkt",level,cid,title,names.join("\n"));
  }
 }catch(e){}
 if(!obj)obj={gmlshow:"bkt",gmllevel:level,gmlcomp_id:cid,
  gmlcomp_str:title,gmlteam_names:names.join("\n"),gmlsort:1000};
 obj.gmlsort=999; // after the native FCS advancing-teams news
 return obj;
}
install("gml_Script_s_postseason_results",function(old){
 return function(inst,other,week){
  var base=old.apply(this,arguments);
  if(!Array.isArray(base)||![17,18,19,20].includes(Number(week)))return base;
  var gm=manager(inst,other),games=scan(gm).list;
  if(!games.length)return base;
  var regional=new Map(),national=[];
  games.forEach(function(f){
   if(Number(value(f,"week"))!==Number(week))return;
   var cid=Number(value(f,"cid"));
   if(!((cid>=4101&&cid<=4104)||cid===4100))return;
   var away=Number(value(f,"away_team")),home=Number(value(f,"home_team")),
       as=Number(value(f,"away_score")),hs=Number(value(f,"home_score"));
   if(away<0||home<0||as<0||hs<0||as===hs)return;
   var name=fullName(inst,other,as>hs?away:home);
   if(cid===4100)national.push(name);
   else{
    if(!regional.has(cid))regional.set(cid,[]);
    regional.get(cid).push(name);
   }
  });
  if(!regional.size&&!national.length)return base;
  // Replace the native D2 result notices; otherwise the engine emits both
  // "winner score" notices and "teams advance" for the same regional finals.
  for(var i=base.length-1;i>=0;i--){
   var id=Number(base[i]&&base[i].gmlcomp_id);
   if(id===4100||(id>=4101&&id<=4104))base.splice(i,1);
  }
  if(Number(week)===19){
   var all=[];
   for(var cid=4101;cid<=4104;cid++){
    var winning=regional.get(cid);
    if(winning)all.push.apply(all,winning);
   }
   if(all.length)base.push(resultRow(inst,other,4100,3,
     "NCAA Division II National Championship",all));
  }else if(Number(week)===20){
   if(national.length)base.push(resultRow(inst,other,4100,2,
     "NCAA Division II National Championship",national));
  }else{
   for(var cid=4101;cid<=4104;cid++){
    var winners=regional.get(cid);
    if(winners&&winners.length)base.push(resultRow(inst,other,cid,
      Number(week)===17?3:2,"NCAA Division II Super Region "+(cid-4100),
      winners));
   }
  }
  base.sort(function(a,b){return Number(b.gmlsort||0)-Number(a.gmlsort||0);});
  return base;
 };
});
root.RBC27D2BracketDiagnostics={regions:REGION_IDS,superRegion:region,
 inspect:function(){var gm=manager(null,null),f=scan(gm);
  return {fixtures:f.list.length,regions:REGION_IDS.length};}
};
})(typeof window!=="undefined"?window:null);
