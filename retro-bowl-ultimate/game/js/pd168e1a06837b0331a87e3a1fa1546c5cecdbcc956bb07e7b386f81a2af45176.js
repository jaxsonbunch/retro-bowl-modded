/* Offline Franchise. Use the native room layouts, object events, sprites and
 * UI navigation. The export hardwires College mode. Only tagged pro widgets
 * and offline NFL exhibition profiles may use the pro draw paths. Profile
 * help borrows the same temporary map as the native player controller. */
(function(root){
  'use strict';
  const game=root.JSON_game, R=root.RBC27;
  if(!game?.GMRooms || root.RBC27FranchiseRooms)return;
  const objects=game.GMObjects,rooms={},owner='menus/franchise-rooms';
  const obj=name=>objects.findIndex(o=>o?.pName==='obj_'+name);
  const sprite=n=>root.YYASSET_REF(0x01000000+n);
  const rgb=hex=>[4,2,0].map(i=>parseInt(hex.slice(i,i+2),16)/255);
  const color=hex=>hex==='white'?0xffffff:parseInt(hex.slice(5,7)+hex.slice(3,5)+hex.slice(1,3),16);
  let scene=null,art=null,parkReady=null;
  function clearArt(){art?.remove();art=null;}
  function dispose(){
    clearArt();
    if(!scene)return;
    root.document?.documentElement?.classList?.remove('rbc-coach-room');
    scene.closed=true;
    for(const id of scene.lists)root.ds_list_destroy(id);
    for(const id of scene.maps)root.ds_map_destroy(id);
    scene=null;
  }

  // The engine reads its team/fixture lists directly from obj_master in
  // Create and DrawGUI. Lend it only the fields it reads for that event.
  function withData(draw,b,other){
    if(b.rbScene?.closed || !b.rbScene)return;
    const master=R.master(),fields=b.rbData;
    if(!fields)return draw(b,other);
    const old={},oldGlobals={},globals=b.rbGlobals||{};
    for(const key in fields)old[key]=master[key];
    for(const key in globals)oldGlobals[key]=root.global[key];
    try{Object.assign(master,fields);Object.assign(root.global,globals);return draw(b,other);}
    finally{Object.assign(master,old);Object.assign(root.global,oldGlobals);}
  }
  // The franchise matchup reserves a second, smaller line for the nickname.
  // Keep the native record, ratings, game type and uniform ticks unchanged.
  function drawPrematch(draw,b,other){
    if(!b.rbScene || b.rbScene.closed)return;
    const names=b.gmlname;
    b.gmlname=b.rbBlankNames;
    try{withData(draw,b,other);}
    finally{b.gmlname=names;}
    const g=root.global,w=root.display_get_gui_width(),y=root.display_get_gui_height()*0.65;
    root.draw_set_color(0xffffff);
    root.draw_set_halign(1);root.draw_set_valign(1);
    for(let i=0;i<2;i++){
      const x=w*(i===0?0.24:0.76);
      root.draw_set_font(g.gmlfnt_flex);
      root.gml_Script_draw_hd_text(b,other,x,y-5,names[i].toUpperCase());
      root.draw_set_font(g.gmlfnt_small_flex);
      root.gml_Script_draw_hd_text(b,other,x,y+7,b.rbMascots[i].toUpperCase());
    }
  }
  // The native division widget starts rows at y + 16 and names at x + 16.
  // The schedule widget uses eight rows per column, whichever week is open.
  function drawLeagueLogos(b){
    if(!R.on('leagueLogos'))return;
    const cards=root.RBC27TeamCards;
    if(!cards?.logoForUid)return;
    function logo(id,cx,cy,alpha){
      const image=cards.logoForUid(900000+id);
      if(!(image?.width>0&&image.height>0))return;
      const scale=Math.min(12/image.width,12/image.height);
      root.draw_sprite_ext(b,image.sprite,0,cx-image.width*scale/2,cy-image.height*scale/2,scale,scale,0,0xffffff,alpha);
    }
    b.rbLogoTeams?.forEach((id,i)=>logo(id,b.x+8,b.y+16+16*i,b.gmlalpha??1));
    b.rbLogoGames?.forEach((g,i)=>{
      const x=b.x+b.sprite_width*(i<8?0.25:0.75),y=b.y+18+16*(i%8);
      const width=code=>Number(root.gml_Script_string_hd_width(b,b,code))||0;
      const alpha=b.gmlstr_fix_alf[i];
      logo(g.away,x-b.gmlbuf-width(b.gmlstr_fix_a[i])-8,y,alpha);
      logo(g.home,x+b.gmlbuf+width(b.gmlstr_fix_h[i])+8,y,alpha);
    });
  }
  // Pro exhibition opens the original profile room, without an rbScene.
  // Scope its pro layout to the profile controller and a verified NFL map.
  const profileIndex=obj('playerprofile_rm');
  function exhibitionProfile(b){
    if(b?.object_index!==profileIndex||!root.global?.gmlexhibition||R.online())return false;
    const p=b.gmlpmap,key='rb_community_exhibition_uid';
    return p!=null&&root.ds_exists(p,1)&&root.ds_map_exists(p,key)&&
      !!root.RBC27FranchiseMatch?.teamInfo(root.ds_map_find_value(p,key));
  }
  // College's custom Reserve button bypasses s_is_co_mode in both Draw
  // and Step. In a pro profile it would overlap the native rating stars.
  const collegeControls=root.rb_dynasty_profile_controls_allowed;
  if(typeof collegeControls==='function')root.rb_dynasty_profile_controls_allowed=function(inst){
    return !inst?.rbScene&&!exhibitionProfile(inst)&&collegeControls.apply(this,arguments);
  };
  if(root.gml_Script_s_is_co_mode)R.hook('s_is_co_mode',owner,previous=>function(inst){
    return inst?.rbScene||exhibitionProfile(inst) ? false : previous.apply(this,arguments);
  });
  if(root.gml_Script_rm_player_profile_exhibition_create)
    R.hook('rm_player_profile_exhibition_create',owner,previous=>function(inst,other){
      const result=previous.apply(this,arguments);
      if(exhibitionProfile(inst)){
        // No contracts, trade offers, experience or retirement in exhibition.
        for(const id of [100435,100446,100447,100448])root.yyInst(inst,other,id).visible=false;
        root.yyInst(inst,other,100443).gmltext='AGE: '+root.ds_map_find_value(inst.gmlpmap,'age');
        inst.gmly_rookie=-999;
      }
      return result;
    });
  if(root.gml_Script_s_do_info)R.hook('s_do_info',owner,previous=>function(inst,other){
    if(!inst?.rbScene||!inst.rbData)return previous.apply(this,arguments);
    return withData(()=>previous.apply(this,arguments),inst,other);
  });
  if(root.gml_Script_s_get_string_week)R.hook('s_get_string_week',owner,previous=>function(inst,other,week){
    return inst?.rbWeek ? inst.rbWeek(week) : previous.apply(this,arguments);
  });

  // Preserve the actual native DrawGUI, touch and gamepad events. Skip
  // initializers that populate these widgets from the college save.
  const variants={};
  for(const name of ['matchline','division','conference','schedulebox','headshot','player_profile',
    'salarycap','box_offense','box_defense','box_morale','prematch','uniform',
    'playerprofile_rm','stats_player','choose_face','roster','playoffs2']){
    const base=objects[obj(name)];
    if(!base)continue;
    const button=['division','headshot'].includes(name);
    const nativeStep=['matchline','roster','player_profile'].includes(name);
    const copy={...base,pName:'obj_franchise_'+name,CreateEvent:['uniform','player_profile'].includes(name)?base.CreateEvent:function(){},DestroyEvent(){},
      StepNormalEvent:nativeStep?function(b,other){
        if(scene&&b.rbScene===scene&&!scene.closed&&!scene.locked)base.StepNormalEvent(b,other);
      }:button?objects[obj('button')].StepNormalEvent:function(){},
      DrawGUI(b,other){
        if(name==='prematch'&&b.rbMascots)return drawPrematch(base.DrawGUI,b,other);
        // The cap caption inherits vertical alignment from the previous
        // object. The roster pager ends its draw using top alignment.
        if(name==='salarycap')root.draw_set_valign(1);
        if(base.DrawGUI)withData(base.DrawGUI,b,other);
        if(!b.rbScene?.closed&&(b.rbLogoTeams||b.rbLogoGames))drawLeagueLogos(b);
      }};
    variants[name]=objects.push(copy)-1;
  }
  // Keep the native segmented fan meter, including its animation. The
  // postgame target comes from Franchise, never the parked college club.
  const fans=objects[obj('meter_fans')];
  variants.meter_fans=objects.push({...fans,pName:'obj_franchise_meter_fans',CreateEvent(){},
    StepNormalEvent(b,other){withData(fans.StepNormalEvent,b,other);}
  })-1;
  // The native LEAGUE ROSTERS control draws scaled text and gamepad
  // focus. Use its normal button hit box with the Franchise team picker.
  variants.league_rosters=objects.push({...objects[obj('button_9s')],pName:'obj_franchise_league_rosters',
    DrawGUI(b,other){withData(root.rb_dynasty_draw_league_button,b,other);}
  })-1;
  const index=name=>variants[name]??obj(name);
  function draw(inst){
    if(!scene||inst.rbScene!==scene)return;
    const g=root.global;
    root.draw_set_valign(1);
    for(const line of scene.lines){
      if(line.hidden||!line.value)continue;
      root.draw_set_font(line.size===16?g.gmlfnt_flex:g.gmlfnt_small_flex);
      root.draw_set_color(line.tint);
      root.draw_set_halign(line.left?0:1);
      root.gml_Script_draw_hd_text(inst,inst,line.x,line.y,line.value);
    }
    root.draw_set_color(0xffffff);
    root.draw_set_halign(1);
  }
  objects.push({pName:'obj_franchise_menu',parent:-100,spriteIndex:-1,visible:true,
    DrawGUI:draw,TriggerEvents:[],CollisionEvents:[]});
  const templates={pick:'choose_team',league_pick:'choose_team',league_roster:'roster',coach:'details',hub:'home',roster:'roster',
    market:'freeagents',market_offer:'frontoffice',trade:'freeagents',draft:'draft',renew:'roster',office:'frontoffice',
    pregame:'pre_match',results:'post_match',schedule:'league',standings:'league',playoffs:'playoffs2',
    history:'halloffame',restore:'details',confirm:'frontoffice',release:'frontoffice',negotiate:'frontoffice',decision:'frontoffice',
    staff:'viewhires',profile:'profile_player',stats:'stats_player',edit:'profile_player',faces:'choose_face',increase:'frontoffice',simahead:'frontoffice'};
  // Keep the original room instance placements, including the FM layer
  // hidden in the college build. Drop the QB layer and college controllers.
  function nativeType(view,p){
    const name=objects[p.index]?.pName.slice(4);
    // Keep the IDs the stock Create events address, including controls they
    // initialize on inactive layers. Only explicitly bound actions are shown.
    if(view==='profile')return p.id===100451?null:name;
    if(view==='stats')return name==='stats_player_rm'?null:name==='roomtitle_special'?'roomtitle':name;
    if(view==='faces')return name;
    if(view==='edit')return null; // s_edit_field creates its own PopUps layer controls
    if(name==='roomtitle')return name;
    if(view==='coach' && ['input_box','headshot'].includes(name))return name;
    if(view==='coach' && name==='vbox' && p.x!==120)return name;
    if(view==='pregame' && ['uniform','prematch','button','button_sqr','button_9s','vbox'].includes(name)&&
      p.id!==100401)return name;
    if(view==='playoffs')return name;
    if(['roster','league_roster','renew','market','trade','draft','staff'].includes(view)){
      if(name==='txt_credit')return 'text';
      if(['roster','text','salarycap','box_offense','box_defense','box_morale','button','button_sqr','player_profile','vbox'].includes(name))return name;
    }
    if(view==='results'){
      // obj_postmatch writes the college slot and awards credits. The week
      // has already committed. Also omit the reward-ad button.
      return name==='postmatch'||p.id===100489?null:name;
    }
    if(view==='hub'){
      if(name==='meter_fans')return name;
      if(['matchline','division','box_morale','box_offense','box_defense'].includes(name))return name;
      if(name==='txt_credit'||name==='text_watermark'&&p.y===16)return 'text';
    }
    if(view==='office'){
      if(name?.startsWith('facility_'))return 'facility';
      if(name==='txt_credit')return 'text';
      if(['salarycap','box_morale','vbox','player_profile','button_9s'].includes(name))return name;
    }
    if(view==='standings' && name==='division')return name;
    if(view==='schedule' && (name==='schedulebox'||name==='button_sqr'))return name;
    if(['hub','office','coach','standings','schedule'].includes(view)&&
       p.y===232 && ['button','button_sqr','button_9s'].includes(name))return name;
  }
  let layerId=Math.max(...game.GMRooms.flatMap(r=>r?.layers?.map(l=>l.id)||[]))+1;
  for(const [view,name] of Object.entries(templates)){
    const template=game.GMRooms.find(r=>r?.pName==='rm_'+name);
    if(!template)continue;
    const layers=template.layers.map(l=>({...l,id:layerId++,icount:0,iinstIDs:[]}));
    const layer=layers.find(l=>l.type===2&&l.visible&&/^Instances(1)?$/.test(l.pName))||layers.find(l=>l.type===2&&l.visible);
    // Preserve native layer membership, depth and draw order. The coach
    // layer starts hidden in the export until the mode controller runs.
    const placement=new Map();
    template.layers.forEach((l,i)=>l.iinstIDs?.forEach(id=>placement.set(id,layers[i])));
    const pInstances=[];
    for(const p of template.pInstances||[]){
      const type=nativeType(view,p);
      const original=placement.get(p.id)||layer;
      if(!type||original.pName==='Instances_QB')continue;
      const useWidgets=['profile','stats','faces','results','playoffs'].includes(view)||
        (name==='roster'&&[100490,100491,100501].includes(p.id));
      pInstances.push({...p,index:index(type),pPreCreateCode:useWidgets?p.pPreCreateCode:undefined,pCode(b){
        b.visible=false;b.gmlactive=false;
        if(scene?.view===view){
          scene.placed.push({type,b});
          scene.widgets.set(p.id,b);
        }
      }});
      original.iinstIDs.push(p.id);
    }
    layers.forEach((l,i)=>{
      if(!l.iinstIDs.length)return;
      const order=template.layers[i].iinstIDs;
      l.iinstIDs.sort((a,b)=>order.indexOf(a)-order.indexOf(b));
      l.icount=l.iinstIDs.length;
      l.visible=1; // Every retained widget is hidden until explicitly bound.
    });
    const id=game.GMRooms.length;
    rooms[view]=id;
    game.GMRooms.push({...template,pName:'rm_franchise_'+view,layers,pInstances,
      views:template.views.map(v=>({...v})),pCode(inst,other){
        const active=scene;
        if(!active||active.view!==view)return;
        try{
          template.pCode?.(inst,other);
          const ui=controls(inst,layer.pName,active);
          active.render(ui);
          // Draw labels after the native frames, including the draft-picks box.
          const menu=ui.make('franchise_menu',0,0);
          if(active.popupDepth!=null)menu.depth=active.popupDepth;
          const left=view==='results'?224:8;
          active.status=ui.label(active.message,left,217,472-left,8,'#ffda64');
          const ready=active.ready;active.ready=null;
          if(scene===active)ready?.();
        }catch(e){
          console.error('[Franchise] Native screen failed',e);
          active.exit('Unable to open franchise menu');
        }
      }});
    game.RoomOrder.push(id);
  }

  // The HTML main menu needs a neutral engine room underneath it. A parked
  // franchise has no native widgets, pending scene or college controllers.
  const parkTemplate=game.GMRooms.find(r=>r?.pName==='rm_options');
  const parkLayer=parkTemplate.layers.find(l=>l.type===2&&l.pName==='Instances');
  const parkId=game.GMRooms.length;
  game.GMRooms.push({...parkTemplate,pName:'rm_franchise_park',pInstances:[],
    layers:[{...parkLayer,id:layerId++,icount:0,iinstIDs:[]}],LayerCount:1,
    views:parkTemplate.views.map(v=>({...v})),showColour:true,pCode(){
      const ready=parkReady;parkReady=null;ready?.();
    }});
  game.RoomOrder.push(parkId);

  function controls(inst,layer,active){
    function make(type,x,y,w,h){
      const found=active.placed.findIndex(v=>v.type===type&&(type==='roomtitle'||v.b.x===x&&v.b.y===y));
      let b;
      if(found>=0)b=active.placed.splice(found,1)[0].b;
      else{
        const id=root.instance_create_layer(x,y,layer,root.YYASSET_REF(index(type)));
        b=root.yyInst(inst,inst,id);
      }
      b.visible=true;b.gmlactive=true;b.rbScene=active;
      if(w)b.image_xscale=w/root.sprite_get_width(b.sprite_index);
      if(h)b.image_yscale=h/root.sprite_get_height(b.sprite_index);
      return b;
    }
    function map(fields){
      const id=root.ds_map_create();active.maps.push(id);
      for(const [key,value] of Object.entries(fields))root.ds_map_set(id,key,value);
      return id;
    }
    function list(items=[]){
      const id=root.ds_list_create();active.lists.push(id);
      for(const item of items)root.ds_list_add(id,item);
      return id;
    }
    function label(value,x,y,w,size=8,tint='white',align='center'){
      const left=align==='left';
      const line={value:String(value),x:left?x:x+w/2,y:y+size/2,size,tint:color(tint),left};
      active.lines.push(line);
      return line;
    }
    function action(b,fn){
      b.gmlgoto_room=-1;
      b.gmlonClickAction=()=>{
        if(scene!==active || active.locked)return;
        if(!root.RBC27Franchise.enabled())return active.exit();
        try{fn();}catch(e){warn(e.message);}
      };
      return b;
    }
    function btn(title,x,y,w,fn,h=26,tint){
      const native=w===90&&h===32;
      const b=make(native?'button':'button_9s',x,y,w,h);
      b.rbLabel=title;
      b.gmltext=native?title.replace(/^(FRONT|HALL OF|FREE|STAFF|RANDOM|INCREASE) /,'$1\n'):title;
      if(tint)b.gmlcolour=color(tint);
      return action(b,fn);
    }
    function icon(name,x,y,fn){
      const b=make('button_sqr',x,y);
      b.gmlimage=sprite(({HOME:159,BACK:142,OPTIONS:158,PREV:144,NEXT:146})[name]);
      b.rbLabel=name;
      if(name==='HOME'||name==='BACK')b.gmlgp_mapped_hidden=root.global.gmlgp_back;
      return action(b,fn);
    }
    function top(title,back,hideStars=false){
      const b=make('roomtitle',232,8);
      b.gmltext=title;b.gmlshow_stars=!hideStars;
      if(back)icon('BACK',8,232,back);
    }
    function frame(title,x,y,w,h){
      const b=make('vbox',x,y,w,h);
      b.gmlactive=false;b.gmltitle=title;b.gmltext='';
      return b;
    }
    function input(y,value,max=9,x=208,w=152){
      const box=make('input_box',x,y,w,16);
      box.gmltext=value;box.gmlmax_length=max;
      box.gmlfont=root.global.gmlfnt_small_flex;
      return box;
    }
    function badge(x,value,credit=false){
      const b=make('text',x,16);
      b.gmltext=String(value);
      if(credit)b.gmlicon=sprite(105);
    }
    function matchline(s,clubs,stage){
      const b=make('matchline',240,72);
      const fixtures=[],playoffs=[];
      s.weeks.forEach((week,i)=>{
        const mine=week.find(g=>root.RBC27FranchiseCore.has(g,s.user));
        // The native timeline has a separate fallback list for spectators.
        // Show a game from our conference, then the championship. Leave
        // the top seed's first-round bye free of unrelated fixtures.
        const bye=i===18&&s.seeds[s.user>>4]?.[0]===s.user;
        const g=mine||(!bye&&i>=18&&week.find(g=>i===21||(g.home>>4)===(s.user>>4)));
        if(!g)return;
        const margin=(g.h-g.a)*(g.home===s.user?1:-1);
        const entry=map({week:i+1,away_team:g.away,home_team:g.home,
          away_score:g.a??-1,home_score:g.h??-1,human_win:!mine||g.h===null?'unplayed':margin>0?'win':margin<0?'loss':'tie'});
        if(mine)fixtures.push(entry);
        if(i>=18)playoffs.push(entry);
      });
      b.rbData={gmlteamlist:list(clubs.map(c=>map({name:c.name,tla:c.code}))),
        gmlfixturelist:list(fixtures),gmlmyteam_id:s.user,gmlplayoffs:list(playoffs),
        gmlfirst_week_playoffs:19,gmllast_week_regular:18};
      b.rbWeek=stage;
      Object.assign(b,{x:240-(s.week-1)*192,gmlweek:s.week,gmlgap:192,gmlmax_w:21*192,
        gmlweek_superbowl:22,gmlweek_schedule_end:22,gmlline_nodes:22,gmlms_offset:0,
        gmlshow_difficulty:false,gmlclicked:false,gmlflick_lineX:0});
    }
    // Headshots pass RGB straight to the shader. Native roster cards
    // reverse the channels themselves, just like the uniform widget.
    function face(b,n,club,isCard=false){
      const channels=hex=>isCard?rgb(hex):rgb(hex).reverse();
      Object.assign(b,{gmlcoach_heads:1,gmlface_set:0,gmlface_x:n%9,gmlface_y:Math.floor(n/9),
        gmlskin:0,gmlhelmet:channels(club.helmet),gmlshirt:channels(club.primary),gmlpants:channels(club.pants)});
    }
    function playerFace(b,person,club,isCard=false){
      const data=root.RBC27FranchiseCore.portrait(person);
      face(b,0,club,isCard);
      Object.assign(b,{gmlcoach_heads:0,gmlface_x:data.face_x,gmlface_y:data.face_y,gmlskin:data.skin});
    }
    function card(x,y,club,person,position,stars,morale,fn){
      const b=make('player_profile',x,y);
      if(person.pos)playerFace(b,person,club,true);
      else face(b,person.face??0,club,true);
      b.gmlshow_arrow=0;
      b.gmlonHoldAction=0; // Never dispatch the college cut/save handler.
      const [skill,strength,speed,stamina]=person.pos?
        root.RBC27FranchiseCore.abilities(person,stars):[stars,stars,stars,stars];
      b.gmlpmap=map({position,rb_depth_pos:person.pos||'',face_set:0,face_x:b.gmlface_x,face_y:b.gmlface_y,skin:b.gmlskin,
        lname:person.last||person.name.split(' ').at(-1),age:person.age??40,attitude:morale,condition:100,
        teamid:0,resting:0,outtrade_pick:0,flash_time:-10000,salary:person.salary??0,
        rating:stars,skill,strength,speed,stamina});
      const cards=active.cards??=list();
      root.ds_list_add(cards,b.gmlpmap);
      // In the export a completed draft selects the native condition bar.
      // Available players keep their asking price in the same space.
      const signed=['roster','league_roster','decision'].includes(active.view);
      b.rbData={gmlstafflist:cards,gmlroster:cards,gmldraft_round:signed?4:0,gmlmyteam_id:0,gmlqb_mode:false};
      if(position===100)b.rbData.gmlachievements=list([map({tag:'ACH_WIN_RETROBOWL1',achieved:person.rings||0})]);
      return action(b,fn);
    }
    // Use the same renderer, uniform placement, records and stars as the
    // college and HS matchup room. All team maps are scoped to this scene.
    function prematch(pair,kind,options,onChange,season){
      const maps=pair.map(t=>map({uid:t.uid,name:t.name,mascot:t.mascot,tla:t.code,offense:t.offense,
        defense:t.defense,wins:t.w,losses:t.l,ties:t.t,conference:-1,division:0}));
      const U=root.RBC27FranchiseUniforms;
      const fields={gmlteam:maps,gmlforce_uniform_sel1:options.away,gmlforce_uniform_sel2:options.home};
      const b=make('prematch',0,0);
      const choices=team=>Array.from({length:U.count(team)},(_,i)=>i);
      b.rbData=fields;b.rbGlobals={rb_uni_choices_away:choices(pair[0]),rb_uni_choices_home:choices(pair[1])};
      Object.assign(b,{gmlteam0:maps[0],gmlteam1:maps[1],gmlstr_type:kind,
        gmlname:pair.map(t=>t.city||t.name),rbMascots:pair.map(t=>t.mascot||''),rbBlankNames:['',''],
        gmlrecord:pair.map(t=>t.record),
        gmloffense:pair.map(t=>t.offense),gmldefense:pair.map(t=>t.defense)});
      const kickoff=season && root.RBC27KickoffTime?.franchise(season,b);
      if(kickoff)label(kickoff,182,26,116,8,'#ffda64');
      frame(kickoff?'':'UNIFORMS',182,40,116,48);
      pair.forEach((team,i)=>{
        const home=!!i,side=home?'home':'away',kit=U.kit(team,options[side],home);
        const u=make('uniform',home?368:112,98);
        u.rbData=fields;u.rbFranchiseSide=i;u.gmltla=team.code;
        const {helmet,mask,logo,shirt,sleeve,pants,stripe,socks}=kit;
        u.gmlfacing_right=!home;u.gmlscale=7;u.gmlbackground_im=1;
        for(const [part,hex] of Object.entries({helmet,mask,logo,shirt,sleeve,
          pants,pants_b:pants,stripe,socks1:socks,socks2:socks,cleats:'111111'}))
          u['gml'+part]=rgb(hex);
        btn(U.label(team,options[side],home),home?242:190,48,48,()=>onChange(side),30);
      });
      frame('BALL '+(options.ball+1),196,99,88,44);
      const ball=btn('',203,106,74,()=>onChange('ball'),30);
      ball.rbLabel='BALL';ball.gmlimage=sprite(3);ball.gmlimage_num=options.ball;
      return b;
    }
    // Player screens reuse the export's own constructors and renderers.
    // Replace only navigation and persistence, which refer to college slots.
    function widget(id){
      const b=active.widgets.get(id);
      b.rbScene=active;b.visible=true;
      return b;
    }
    function bind(id,name,fn){
      const b=widget(id);
      b.gmlactive=true;b.rbLabel=name;
      return action(b,fn);
    }
    function start(type,b,fields){
      b.rbData=fields;
      withData(objects[obj(type)].CreateEvent,b,inst);
    }
    function leagueRosters(open){
      const b=make('league_rosters',2,84,56,40);
      b.rbData={gmlco_mode:true};
      b.rbLeagueFocus=b.id;
      b.rbLabel='LEAGUE ROSTERS';
      b.gmlgp_mapped_hidden=32772;
      return action(b,open);
    }
    function nativeRoster(count,page,activeCount,turn){
      const controller=widget(100492);
      controller.rbRosterPage=page+1;
      controller.rbRosterSource={count,active:activeCount,turn(next){
        if(scene===active&&!active.locked&&root.RBC27Franchise.enabled())turn(next-1);
      }};
      return widget(100501);
    }
    function fanMeter(x,y,fans,previous=fans){
      const meter=make('meter_fans',x,y);
      start('meter_fans',meter,{gmlfans:previous});
      meter.rbData.gmlfans=fans;
    }
    // rm_playoffs2 is the export's 14-team bracket. Its controller counts
    // one week per game, while Franchise groups games into four rounds.
    function nativePlayoffs(s,clubs,back){
      const teams=clubs.map((c,uid)=>map({uid,tla:c.code}));
      const games=s.weeks.slice(18).flat();
      const fixtures=games.map((g,i)=>map({week:19+i,away_team:g.away,home_team:g.home}));
      const pending=games.findIndex(g=>g.h===null);
      // Keep the native empty boxes for matchups still to be determined.
      for(const {type,b} of active.placed){
        b.rbScene=active;b.visible=type!=='conference';
        if(type==='text')b.gmltext='';
      }
      start('playoffs2',widget(100353),{gmlname_conf1:'AFC',gmlname_conf2:'NFC',gmlplayoff_proceed:false,
        gmlweek:19+(pending<0?games.length:pending),gmllast_week_regular:18,
        gmlteamlist:list(teams),gmlmyteam:teams[s.user],gmlplayoffs:list(fixtures)});
      widget(100367).gmltext='SUPER\nBOWL';
      // A bye already guarantees the first divisional home berth. The
      // scheduler does not create that game until both opponents are known.
      if(s.week===19)[100359,100375].forEach((id,i)=>{
        const team=s.seeds[i]?.[0],b=widget(id);
        if(!clubs[team])return;
        b.gmltext=clubs[team].code;
        if(team===s.user)b.gmlcolour=b.gmltcolour=root.global.gmlc_primary;
      });
      // A round has multiple pending games. Only flash the user's matchup.
      const mine=root.RBC27FranchiseCore.game(s);
      for(const {type,b} of active.placed)if(type==='text'){
        b.gmlflashtext=!!mine&&b.gmlalpha!==0.5&&
          (b.gmltext===clubs[mine.home].code||b.gmltext===clubs[mine.away].code);
      }
      const final=s.weeks[21]?.[0];
      if(final&&final.h!==null)widget(final.h>final.a?100366:100365).gmlalpha=1;
      bind(100383,'BACK',back);
    }
    function nativeResults(office,result,division,viewWeek,done){
      const title=widget(100480);
      if(result.ot)title.gmltext+=' (OT '+result.ot.join('-')+')';
      widget(100483).gmltext=String(office.credits);
      fanMeter(16,136,office.fans,result.previousFans);
      const cycle=()=>{division.gmlmode=(division.gmlmode+1)%3;};
      action(division,cycle);
      bind(100488,'VIEW',cycle);
      bind(100481,'RESULTS',viewWeek);
      bind(100479,'CONTINUE',done);
      return widget(100487);
    }
    function nativeProfile(fields,back,edit,stats,navigate,training){
      const profile=widget(100437);
      start('playerprofile_rm',profile,fields);
      // Retain the native details, attribute bars, help buttons and stars.
      for(const b of active.widgets.values()){b.gmlactive=false;b.visible=false;}
      for(const id of [100432,100433,100434,100435,100436,100437,100438,100439,100440,100441,100442,100443,100444,100445])
        widget(id);
      for(const id of [100449,100450,100452,100453,100454]){
        // The export groups the punter with kickers and only has kicker help.
        if(id===100449&&root.ds_map_find_value(fields.gmlplayer_profile,'rb_depth_pos')==='P')continue;
        const info=widget(id);
        info.gmlactive=true;info.rbData=fields;
      }
      profile.gmly_rookie=-999;
      for(const id of [100438,100439,100440,100444])widget(id).gmlbuff=0;
      bind(100430,'BACK',back);
      if(active.widgets.get(100429).x>root.display_get_gui_width()-32){
        widget(100434).gmlfont=root.global.gmlfnt_small_flex;
        root.gml_Script_s_position_edit_name_btn(profile,profile);
      }
      if(edit)bind(100429,'EDIT',edit);
      if(stats)bind(100427,'STATS',stats);
      if(navigate){
        bind(100403,'PREV',()=>navigate(-1));
        bind(100402,'NEXT',()=>navigate(1));
      }
      if(training){
        const meter=widget(100446);
        meter.gmltitle=training.points===1?'1 UPGRADE POINT':training.points+' UPGRADE POINTS';
        meter.gmlpercent=training.points?100:0;
        if(training.points){
          root.layer_set_visible(profile.gmllayer_xp,true);
          // The native widgets use skill, speed, strength, stamina order.
          [100405,100407,100406,100408].forEach((id,i)=>{
            bind(id,['SKILL','STRENGTH','SPEED','STAMINA'][i],()=>training.upgrade(i)).gmlactive=training.available[i];
            widget([100438,100440,100439,100444][i]).gmlflash=training.available[i];
          });
        }else{
          root.layer_set_visible(profile.gmllayer_xp_cont,true);
          bind(100404,'CONTINUE',training.next);
        }
      }
      return profile;
    }
    function nativeStats(fields,player,back,select,navigate){
      for(const id of [100509,100510,100511])widget(id);
      const lines=[player.lastGame,player.seasonStats,player.careerStats];
      for(const [i,id] of [100512,100514,100515].entries()){
        const b=widget(id);
        b.gmlstat_type=i;
        start('stats_player',b,fields);
        // The scene, not the original Destroy event, owns these lists.
        const text=b.gmllines;
        active.lists.push(text);
        // Keep the native zero-stat lines even before the first game.
        if(player.pos==='P'){
          // The native position switch stops at K. Use its normal line list.
          root.ds_list_clear(text);
          root.ds_list_add(text,'shad_PUNTING');
          if(i)root.ds_list_add(text,'GAMES: '+(lines[i]?.games||0));
          root.ds_list_add(text,'PUNTS: '+(lines[i]?.attempts||0));
        }else{
          // The Franchise totals do not track longest plays.
          const longest=root.gml_Script_s_str(b,b,'ui_stat_longest')+': ';
          for(let j=root.ds_list_size(text)-1;j>=0;j--)
            if(String(root.ds_list_find_value(text,j)).startsWith(longest))root.ds_list_delete(text,j);
        }
      }
      // The native room title has a fixed font. Reserve both arrow hit areas.
      const title=widget(100513);
      root.draw_set_font(root.global.gmlfnt_flex);
      const tooWide=()=>root.gml_Script_string_hd_width(title,title,title.gmltext.toUpperCase())>
        root.display_get_gui_width()-80;
      if(tooWide()){
        const last=root.ds_map_find_value(fields.gmlplayer_profile,'lname');
        title.gmltext=player.pos+' - '+player.name[0]+'. '+last;
        if(tooWide())title.gmltext=player.pos+' - '+last;
      }
      bind(100508,'BACK',back);
      if(navigate){
        bind(100516,'PREV',()=>navigate(-1));
        bind(100517,'NEXT',()=>navigate(1));
      }
      if(player.pos==='QB'||player.pos==='RB'){
        const buttons=game.GMRooms.find(r=>r?.pName==='rm_stats_player').pInstances;
        for(const [i,id] of [100507,100506].entries()){
          const b=bind(id,i?'RUSHING':player.pos==='QB'?'PASSING':'RECEIVING',()=>select(i+1));
          b.rbData=fields;
          withData(buttons.find(p=>p.id===id).pCode,b,inst);
        }
      }
    }
    function nativeEdit(draft,club,back,choose,save){
      const m=R.master(),old=[m.gmledit_box1,m.gmledit_box2];
      const data=root.RBC27FranchiseCore.portrait({portrait:draft.index});
      const str=k=>root.gml_Script_s_str(inst,inst,k);
      let first,last;
      try{
        root.gml_Script_s_edit_field(inst,inst,str('ui_FirstName'),str('ui_LastName'),
          draft.first,draft.last,data.skin,data.face_x,data.face_y,0,0);
        first=root.yyInst(inst,inst,m.gmledit_box1);
        last=root.yyInst(inst,inst,m.gmledit_box2);
      }finally{[m.gmledit_box1,m.gmledit_box2]=old;}
      first.gmlnext_input=last.id;first.gmlmax_length=16;last.gmlmax_length=18;
      first.gmlfont=last.gmlfont=root.global.gmlfnt_small_flex;
      const read=()=>{draft.first=first.gmltext;draft.last=last.gmltext;};
      // The native popup creates a title of its own, outside make().
      root.GetWithArray(root.YYASSET_REF(obj('roomtitle')))[0].rbScene=active;
      const head=root.GetWithArray(root.YYASSET_REF(obj('headshot')))[0];
      const confirm=root.GetWithArray(root.YYASSET_REF(obj('button')))[0];
      playerFace(head,{portrait:draft.index},club);
      head.rbLabel='CHANGE FACE';confirm.rbLabel='SAVE';
      action(head,()=>{read();choose();});
      action(confirm,()=>{read();save();});
      active.popupDepth=confirm.depth;
      icon('BACK',8,232,back).depth=confirm.depth;
    }
    function nativeFaces(club,page,back,select,turn){
      const controller=widget(100054);
      widget(100053);widget(100057);
      start('choose_face',controller,{gmlface_type_coach:0,gmlface_page:page+1});
      // The stock picker lays out six columns, 24 portraits per page.
      for(let i=0;i<controller.gmlbtn.length;i++){
        const b=root.yyInst(inst,inst,controller.gmlbtn[i]),index=24*page+i;
        playerFace(b,{portrait:index},club);
        b.rbLabel='FACE '+(index+1);
        action(b,()=>select(index));
      }
      bind(100058,'BACK',back);
      bind(100056,'PREV',()=>turn(-1));
      bind(100055,'NEXT',()=>turn(1));
    }
    return {label,btn,icon,frame,top,input,make,action,badge,matchline,card,face,sprite,list,map,prematch,
      nativeProfile,nativeStats,nativeEdit,nativeFaces,widget,nativeResults,nativeRoster,fanMeter,leagueRosters,nativePlayoffs};
  }
  // Keep playoff artwork in the middle of the native matchup. Field art is
  // loaded at kickoff as usual, rather than taking over the menu layout.
  function previewBadge(venue,widget){
    const source=root.RBC27FranchiseArt,current=scene;
    if(!source||!venue.icon)return;
    const stage=document.createElement('div');
    stage.className='rbc-ui-stage';
    art=document.createElement('div');
    art.style.cssText='position:fixed;inset:0;pointer-events:none;display:flex;align-items:center;justify-content:center;z-index:10';
    art.appendChild(stage);document.body.appendChild(art);
    Promise.resolve(source.badge(venue.icon)).then(image=>{
      if(scene!==current||current.locked)return;
      const canvas=document.createElement('canvas');
      canvas.width=image.naturalWidth||image.width;
      canvas.height=image.naturalHeight||image.height;
      canvas.style.cssText=root.RBC27UI.at(184,143,112,28)+';object-fit:contain;image-rendering:pixelated';
      canvas.getContext('2d').drawImage(image,0,0);
      stage.appendChild(canvas);widget.gmlstr_type='';
    }).catch(e=>console.warn('[Franchise] Artwork unavailable',e));
  }
  function warn(message){
    if(scene?.status)scene.status.value=String(message).toUpperCase().slice(0,55);
  }
  function open(view,render,exit,message,ready,embedded){
    // A missing room becomes asset zero and restarts the college host.
    if(!Number.isInteger(rooms[view]))throw Error('Unknown Franchise screen: '+view);
    dispose();parkReady=null;
    // The browser's corner controls otherwise intercept MY JOB, the
    // year badge and the native edit pencil on narrow landscape screens.
    if(embedded)root.document?.documentElement?.classList?.add('rbc-coach-room');
    scene={view,render,exit,message,ready,lines:[],maps:[],lists:[],placed:[],widgets:new Map(),locked:false};
    root.room_goto(root.YYASSET_REF(0x03000000+rooms[view]));
  }
  function close(){
    dispose();parkReady=null;
  }
  function park(ready){
    dispose();parkReady=ready;
    root.room_goto(root.YYASSET_REF(0x03000000+parkId));
  }
  root.RBC27FranchiseRooms={open,close,park,previewBadge,warn,active:()=>!!scene,lock(value){if(scene)scene.locked=value;}};
})(window);
