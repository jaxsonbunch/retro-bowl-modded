/* Native third college tab (D2) in career, Exhibition, team browsing and
 * League screens. Reuses GameMaker button assets and click callbacks. */
(function(root){
"use strict";
if(!root||root.__rbc27D2Selectors)return;
root.__rbc27D2Selectors=true;
function register(name,handler){
  var original=root[name];
  root[name]=handler;
  if(root.RBC27&&root.RBC27.layer)root.RBC27.layer(name,"dynasty/d2-selection",original); // visible to the owner check (core.js)
  var g=root.JSON_game;
  if(!g||!Array.isArray(g.Scripts))return;
  var ids={
    gml_Script_s_btn_minor:2393,
    gml_Script_s_rm_choose_team_co_init:2392,
    gml_Script_s_refresh_main_sections_buttons:2414,
    gml_Script_s_choose_team_conference_mode:2412,
    gml_Script_s_choose_team_subdivision_mode:2413,
    gml_Script_s_calc_grid_coords:2550,
    gml_Script_s_rm_league_co_init:49,
    gml_Script_s_league_refresh_subdivision:65,
    gml_Script_s_btn_league_next_conference:58
  };
  var idx=Array.isArray(g.ScriptNames)?g.ScriptNames.indexOf(name):-1;
  // ScriptNames can be absent in packaged GameMaker releases. Find the
  // original function in the live script table before using static indices.
  if(idx<0 && typeof original==="function")
    idx=g.Scripts.indexOf(original);
  if(idx<0)idx=ids[name];
  if(Number.isInteger(idx))g.Scripts[idx]=handler;
}
function instance(inst,other,handle){
  try{return handle&&root.yyInst(inst,other,handle);}catch(e){return null;}
}
function create(inst,other,x,ctor,text,action){
  if(typeof root.gml_Script_s_create_button!=="function"||
     typeof root.__yy_gml_object_create!=="function"||
     typeof root.__yy_method!=="function"||
     typeof root[ctor]!=="function")return null;
  var data=root.__yy_gml_object_create(inst,root.__yy_method(inst,root[ctor]),text,action,3.125);
  return root.gml_Script_s_create_button(inst,other,x,32,data);
}
function color(d2,tier){
  if(d2&&root.global){
    d2.gmlcolour=Number(tier)===3?root.global.gmlc_primary:root.global.gmlc_background;
  }
}
function show(inst,other,visible){
  // Native callbacks run on the button instance, not necessarily the room.
  var room=instance(inst,other,root.global&&root.global.gmlrm)||inst;
  var b=instance(inst,other,room&&room.gmlbtn_d2);
  if(b)b.visible=!!visible;
}
function chooseInit(inst,other){
  var major=instance(inst,other,inst.gmlbtn_major);
  var minor=instance(inst,other,inst.gmlbtn_minor);
  if(!major||!minor||inst.gmlbtn_d2)return;
  // Three 100px native buttons fit in the 480px GameMaker UI.
  major.x=80;minor.x=190;
  var b=create(inst,other,300,
    "gml_Script____struct___183_s_rm_choose_team_co_init_gml_GlobalScript_s_college_choose_team",
    "D2",102393);
  var d2=instance(inst,other,b);
  if(!d2){console.warn("[RBC27 D2] Could not create team-select D2 tab");return;}
  d2.gmlrbcD2=true;d2.visible=true;
  inst.gmlbtn_d2=b;color(d2,inst.gmltier);
}
if(typeof root.gml_Script_s_btn_minor==="function"){
  var originalMinor=root.gml_Script_s_btn_minor;
  register("gml_Script_s_btn_minor",function(inst,other){
    if(inst&&inst.gmlrbcD2){
      var room=instance(inst,other,root.global&&root.global.gmlrm);
      if(room){room.gmltier=3;
        return root.gml_Script_s_choose_team_refresh_subdivision(inst,other);}
    }
    return originalMinor.apply(this,arguments);
  });
}
if(typeof root.gml_Script_s_rm_choose_team_co_init==="function"){
  var originalChoose=root.gml_Script_s_rm_choose_team_co_init;
  register("gml_Script_s_rm_choose_team_co_init",function(inst,other){
    var result=originalChoose.apply(this,arguments);
    chooseInit(inst,other);
    return result;
  });
}
if(typeof root.gml_Script_s_refresh_main_sections_buttons==="function"){
  var originalButtons=root.gml_Script_s_refresh_main_sections_buttons;
  register("gml_Script_s_refresh_main_sections_buttons",function(inst,other){
    var result=originalButtons.apply(this,arguments);
    var room=instance(inst,other,root.global&&root.global.gmlrm)||inst;
    color(instance(inst,other,room&&room.gmlbtn_d2),room&&room.gmltier);
    return result;
  });
}
if(typeof root.gml_Script_s_choose_team_conference_mode==="function"){
  var originalConference=root.gml_Script_s_choose_team_conference_mode;
  register("gml_Script_s_choose_team_conference_mode",function(inst,other){
    var result=originalConference.apply(this,arguments);
    show(inst,other,false);
    return result;
  });
}
if(typeof root.gml_Script_s_choose_team_subdivision_mode==="function"){
  var originalSubdivision=root.gml_Script_s_choose_team_subdivision_mode;
  register("gml_Script_s_choose_team_subdivision_mode",function(inst,other){
    var result=originalSubdivision.apply(this,arguments);
    show(inst,other,true);
    var room=instance(inst,other,root.global&&root.global.gmlrm)||inst;
    color(instance(inst,other,room&&room.gmlbtn_d2),room&&room.gmltier);
    return result;
  });
}
// D2 has 17 active conference buttons. Four 100px columns need five
// rows and overlap both the navigation tabs and footer in the 480x240 UI.
// Use five 88px native buttons in four rows, without touching the grid
// used for individual teams or other subdivisions.
function layoutD2Conferences(inst,other,buttons,tier){
  var room=instance(inst,other,root.global&&root.global.gmlrm)||inst;
  if(!room||Number(tier)!==3||!Array.isArray(buttons))return buttons;
  var perRow=5,width=88,startX=8,gapX=95,startY=69,gapY=34;
  for(var i=0;i<buttons.length;i++){
    var btn=instance(inst,other,buttons[i]);
    if(!btn)continue;
    var col=i%perRow,row=Math.floor(i/perRow);
    btn.x=startX+col*gapX;
    btn.y=startY+row*gapY;
    btn.image_xscale=width/32;
    // Keep labels, outlines and click bounds inside the native button.
    if(typeof btn.image_yscale==="number")btn.image_yscale=1;
  }
  return buttons;
}
function hookConferenceGrid(name){
  if(typeof root[name]!=="function")return;
  var old=root[name];
  // Register using the original script-table reference before replacement.
  var game=root.JSON_game,idx=game&&Array.isArray(game.Scripts)?
    game.Scripts.indexOf(old):-1;
  var handler=function(inst,other,tier){
    var buttons=old.apply(this,arguments);
    return layoutD2Conferences(inst,other,buttons,tier);
  };
  root[name]=handler;
  if(idx>=0)game.Scripts[idx]=handler;
}
hookConferenceGrid("gml_Script_s_choose_team_create_conference_buttons");
// HS region browser: create only the current 20 buttons. Reuse the native
// conference payload, click script and page-arrow instances so mouse, touch
// and controller navigation all operate on the same visible buttons.
var HS_PAGE_SIZE=20;
function hsLive(){
  return !!root.RBC27HighSchoolDynasty?.live();
}
function hsRegionPage(room,other,tier){
  var all=root.gml_Script_s_get_conference_list(room,other,tier);
  var pages=Math.max(1,Math.ceil(all.length/HS_PAGE_SIZE));
  var page=room.rbHSRegionTier===Number(tier)?Number(room.rbHSRegionPage)||0:0;
  page=Math.max(0,Math.min(pages-1,page));
  room.rbHSRegionTier=Number(tier);room.rbHSRegionPage=page;room.rbHSRegionPages=pages;
  var rows=all.slice(page*HS_PAGE_SIZE,(page+1)*HS_PAGE_SIZE);
  var buttons=root.__yy_gml_array_create([]);
  var ctor=root.gml_Script____struct___22_s_league_create_conference_buttons_gml_GlobalScript_s_college_league;
  rows.forEach(function(conf,i){
    var data=root.__yy_gml_object_create(room,root.__yy_method(room,ctor),
      String(instance(room,other,conf).gmlname),conf,tier,100069,88/32);
    var handle=root.gml_Script_s_create_button(room,other,8+(i%5)*94,75+Math.floor(i/5)*38,data);
    var btn=instance(room,other,handle);
    if(btn)btn.rbHSFitLabel=true;
    buttons.push(handle);
  });
  var left=instance(room,other,room.gmlb_left),right=instance(room,other,room.gmlb_right);
  var view=instance(room,other,room.gmlb_view);
  if(left){left.x=180;left.y=232;left.visible=pages>1;left.gmlactive=page>0;}
  if(right){right.x=268;right.y=232;right.visible=pages>1;right.gmlactive=page+1<pages;}
  if(view){view.gmltext=pages>1?(page+1)+"/"+pages:"VIEW";}
  return buttons;
}
if(typeof root.gml_Script_s_league_create_conference_buttons==="function"){
  var originalRegionGrid=root.gml_Script_s_league_create_conference_buttons;
  register("gml_Script_s_league_create_conference_buttons",function(inst,other,tier){
    if(hsLive())return hsRegionPage(inst,other,tier);
    return layoutD2Conferences(inst,other,originalRegionGrid.apply(this,arguments),tier);
  });
}
if(typeof root.gml_Script_s_btn_league_next_conference==="function"){
  var originalRegionArrow=root.gml_Script_s_btn_league_next_conference;
  register("gml_Script_s_btn_league_next_conference",function(inst,other){
    var room=instance(inst,other,root.global&&root.global.gmlrm);
    if(!hsLive()||!room||Number(room.gmlmode)!==0||room.gmlconf_chosen||Number(room.gmltier)===0)
      return originalRegionArrow.apply(this,arguments);
    var next=Math.max(0,Math.min((room.rbHSRegionPages||1)-1,(room.rbHSRegionPage||0)+Number(inst.gmladd)));
    if(next===room.rbHSRegionPage)return;
    room.rbHSRegionPage=next;
    return root.gml_Script_s_league_refresh_subdivision(room,other);
  });
}
// Fit the actual game font, including HD fonts. Prefer a full-size label,
// otherwise choose the best two-line word break and scale to both bounds.
function fitHSLabel(text,width,height,measure,lineHeight){
  var words=String(text).trim().replace(/\s+/g," ").split(" ");
  var best=null;
  function candidate(lines){
    var w=Math.max(1,...lines.map(measure));
    var h=Math.max(1,lineHeight*lines.length);
    var scale=Math.min(1,width/w,height/h);
    if(!best||scale>best.scale+0.0001)best={lines:lines,scale:scale};
  }
  candidate([words.join(" ")]);
  if(best.scale<1)for(var i=1;i<words.length;i++)
    candidate([words.slice(0,i).join(" "),words.slice(i).join(" ")]);
  return best;
}
if(typeof root.gml_Script_draw_hd_text_ext==="function"){
  var originalRegionText=root.gml_Script_draw_hd_text_ext;
  register("gml_Script_draw_hd_text_ext",function(inst,other,x,y,text,sep,width){
    if(!inst.rbHSFitLabel)return originalRegionText.apply(this,arguments);
    var w=Math.max(1,Math.min(Number(width)||Infinity,Number(inst.sprite_width)-8));
    var h=Math.max(1,Number(inst.sprite_height)-8);
    var hd=!!root.global.gmlhd_fonts,font=root.draw_get_font();
    var key=String(text)+"|"+w+"|"+h+"|"+hd+"|"+font;
    var cache=inst.rbHSLabelLayout;
    if(!cache||cache.key!==key){
      var lineHeight=Math.max(1,Number(root.gml_Script_string_hd_height(inst,other,"AG")));
      var fit=fitHSLabel(text,w,h,function(t){return Number(root.gml_Script_string_hd_width(inst,other,t));},lineHeight);
      cache=inst.rbHSLabelLayout={key:key,lines:fit.lines,scale:fit.scale,lineHeight:lineHeight};
    }
    var oldV=root.draw_get_valign(),scale=cache.scale*(hd?0.25:1);
    root.draw_set_valign(1);
    try{
      cache.lines.forEach(function(line,i){
        root.draw_text_transformed(x,y+(i-(cache.lines.length-1)/2)*cache.lineHeight*cache.scale,line,scale,scale,0);
      });
    }finally{root.draw_set_valign(oldV);}
  });
}
// League browser: four tabs (My Conference, FBS, FCS, D2).
if(typeof root.gml_Script_s_rm_league_co_init==="function"){
  var originalLeague=root.gml_Script_s_rm_league_co_init;
  register("gml_Script_s_rm_league_co_init",function(inst,other){
    var result=originalLeague.apply(this,arguments);
    var ours=instance(inst,other,inst&&inst.gmlb_ours),
      major=instance(inst,other,inst&&inst.gmlb_major),
      minor=instance(inst,other,inst&&inst.gmlb_minor);
    if(!major||!minor||inst.gmlb_d2)return result;
    var mode=Number(inst.gmlmode),x=300,ctor=
      "gml_Script____struct___13_s_rm_league_co_init_gml_GlobalScript_s_college_league";
    if(mode===0){
      if(!ours)return result;
      ours.x=30;major.x=135;minor.x=240;x=345;
      ctor="gml_Script____struct___9_s_rm_league_co_init_gml_GlobalScript_s_college_league";
    }else if(mode===1){
      major.x=80;minor.x=190;
    }else return result;
    var b=create(inst,other,x,ctor,"D2",100054);
    var d2=instance(inst,other,b);
    if(d2){d2.gmltier=3;inst.gmlb_d2=b;color(d2,inst.gmltier);}
    // GameMaker's conference-view initializer switches on only tiers 0,1,2;
    // opening D2 would otherwise leave the center of the league screen blank.
    var hs=root.RBC27HighSchoolDynasty, m=root.RBC27.master();
    if(hs&&hs.live(m)){
      var classes=m.rbHS.classes,n=classes.length;
      var current=Number(inst.gmltier)||Number(root.gml_Script_s_get_subdivision(m,m,m.gmlmyteam));
      var region=instance(inst,other,inst.gmlb_conf);
      if(region)region.gmltext="REGION";
      // Keep native tier callbacks and a fixed width for any number of classes.
      if(ours)ours.rbHSFitLabel=true;
      [major,minor,d2].forEach(function(button,i){
        if(!button)return;
        button.rbHSFitLabel=true;
        var id=(current+n+i-2)%n+1;
        button.gmltier=id;
        button.gmltext=i===0?"PREV CLASS":i===2?"NEXT CLASS":classes[id-1].name;
        button.gmlcolour=Number(inst.gmltier)===id?root.global.gmlc_primary:root.global.gmlc_background;
      });
    }
    if(mode===0&&(Number(inst.gmltier)===3||(m?.rbHS&&Number(inst.gmltier)>3))){
      if(inst.gmlconf_chosen==null)inst.gmlconf_chosen=false;
      root.gml_Script_s_league_refresh_subdivision(inst,other);
    }
    return result;
  });
}
if(typeof root.gml_Script_s_league_refresh_subdivision==="function"){
  var originalLeagueRefresh=root.gml_Script_s_league_refresh_subdivision;
  register("gml_Script_s_league_refresh_subdivision",function(inst,other){
    var result=originalLeagueRefresh.apply(this,arguments);
    var room=instance(inst,other,root.global&&root.global.gmlrm)||inst;
    var d2=instance(inst,other,room&&room.gmlb_d2);
    if(d2){if(!root.RBC27.master()?.rbHS)color(d2,room.gmltier);d2.visible=!room.gmlconf_chosen;}
    return result;
  });
}
})(typeof window!=="undefined"?window:null);
