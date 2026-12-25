/* HS Dynasty. Adapts the selected state to native dynasty maps and tables.
 * Owns the pending coach selection, state metadata, and classroom labels.
 * Uses the existing save slots, setup, native schedule builder and season.
 * Online: off. High School Dynasty is available in all offline dynasty slots.
 */
(function (root) {
  'use strict';
  if(!root || !root.RBC27 || root.RBC27HighSchoolDynasty)return;
  const R=root.RBC27, H=root.RBC27HighSchools, D=root.RBC27HighSchoolDynastyData;
  const OWNER='dynasty/high-school-dynasty', ID='highSchoolDynasty', KEY='rbc27-hs-setup';
  R.feature({id:ID,area:'dynasty',name:'High School Dynasty',default:true,online:'off'});
  // Shipped feature: ignore stale device-local debug overrides.
  const enabled=()=>!R.online();
  let pending=null, college=null;
  // The welcome popup is built at boot, before this mode is picked, and a slot
  // already in play opens without a reload, so reword the popup where it is.
  function rewordWelcome() {
    if(!choosing())return;
    for(const inst of Object.values(root.GetWithArray(-3)||{}))
      if(typeof inst.gmltext==='string' && /^Welcome to Retro Bowl/.test(inst.gmltext))
        inst.gmltext=R.modifiers('message.text').apply(inst.gmltext,{inst});
  }
  function begin(slot,hs) {
    pending=null;
    if(hs){root.sessionStorage.setItem(KEY,String(slot));root.setTimeout(rewordWelcome,300);}
    else root.sessionStorage.removeItem(KEY);
  }
  function choosing() {
    return enabled() && root.sessionStorage.getItem(KEY)===String(root.RBC27Saves.active()) &&
      !R.master()?.rbHS && !root.global?.gmlexhibition;
  }
  function refreshLabels(){
    if(!choosing())return;
    for(const panel of root.GetWithArray(root.YYASSET_REF(0x1d))){
      const cols=panel.gml_col;
      if(!cols || cols.length!==3 || !cols[1]?.gmlbtn_action)continue;
      cols[0].gmltitle='STATE';cols[0].gmltext=pending?.meta.state||'SELECT';
      cols[1].gmltext=pending?pending.teams[pending.id-32].name.toUpperCase():'PICK SCHOOL';
    }
  }
  R.modifiers('setup.panel').add(OWNER,refreshLabels);
  function pick(){
    H.openSchool({dynasty:true,valid:choosing,onPick(school,data,points){
      pending=D.project(data,school,H,points);
      refreshLabels();
    }});
  }
  function live(m=R.master()){
    return !!m?.rbHS && !m.gmlqb_mode && !root.global?.gmlexhibition && !R.online();
  }
  // Regular-season leagues can span multiple native playoff tiers. Keep
  // each school's conference ID (and therefore subdivision) intact, but
  // use the persisted, picker-verified scheduleGroup for regional tables.
  function sharedRegion(meta, conference){
    const region=meta.regions?.[Number(conference)-500];
    return region && !region.optional && region.scheduleGroup!=null
      ? Number(region.scheduleGroup) : null;
  }
  R.hook('s_get_team_list',OWNER,native=>function(inst,other,conference,division){
    const rows=native.apply(this,arguments),m=R.master();
    if(!live(m))return rows;
    const group=sharedRegion(m.rbHS,conference);
    if(group===null)return rows;
    // Each native region is disjoint; use its own team list to preserve
    // native filtering and map references without changing the playoff tier.
    const result=rows.slice();
    m.rbHS.regions.forEach((region,i)=>{
      const id=500+i;
      if(id!==Number(conference)&&sharedRegion(m.rbHS,id)===group)
        result.push(...native.call(this,inst,other,id,division));
    });
    return result;
  });
  R.hook('s_co_conference_stats',OWNER,native=>function(inst,other){
    const result=native.apply(this,arguments),m=R.master();
    if(!live(m)||!m.rbHS.regions?.some(r=>!r.optional&&r.scheduleGroup!=null))return result;
    // Native recomputes same-class records from scratch. Add only completed
    // cross-class region games, once per recomputation; never count playoffs.
    const get=(map,k)=>Number(root.ds_map_find_value(map,k));
    const inc=(map,k)=>root.ds_map_set(map,k,(get(map,k)||0)+1);
    for(let i=0,n=root.ds_list_size(m.gmlschedule);i<n;i++){
      const fix=root.ds_list_find_value(m.gmlschedule,i);
      const week=get(fix,'week'),home=get(fix,'home_team'),away=get(fix,'away_team');
      const hs=get(fix,'home_score'),as=get(fix,'away_score');
      if(!Number.isFinite(week)||week<1||week>Number(m.gmllast_week_regular)||
         !Number.isFinite(hs)||!Number.isFinite(as)||hs<0||as<0||
         !Number.isInteger(home)||!Number.isInteger(away)||home<32||away<32||
         home>m.gmlmax_team_id||away>m.gmlmax_team_id||hs===as)continue;
      const h=root.ds_list_find_value(m.gmlteamlist,home),a=root.ds_list_find_value(m.gmlteamlist,away);
      const hc=get(h,'conference'),ac=get(a,'conference'),group=sharedRegion(m.rbHS,hc);
      if(hc===ac||group===null||sharedRegion(m.rbHS,ac)!==group)continue;
      const winner=hs>as?h:a,loser=hs>as?a:h;
      inc(winner,'wins_cnf');inc(loser,'losses_cnf');
      inc(winner,'wins_div');inc(loser,'losses_div');
    }
    return result;
  });
  function team(uid){
    const m=R.master();
    if(!live(m)||!(uid>=32&&uid<=m.gmlmax_team_id))return null;
    const map=root.ds_list_find_value(m.gmlteamlist,Number(uid));
    const get=k=>root.ds_map_find_value(map,k);
    if(!get('rb_hs_source'))return null;
    return {uid:Number(uid),source:Number(get('rb_hs_source')),name:get('name'),mascot:get('mascot'),
      primary:get('rb_hs_primary'),secondary:get('rb_hs_secondary')};
  }
  function map(row){
    const t=root.ds_map_create();
    for(const k of Object.keys(row))root.ds_map_set(t,k,row[k]);
    return t;
  }
  function structs(m,rows){
    const list=root.__yy_gml_array_create([]);
    const ctor=root.gml_Script____struct___132_load_data_to_struct_array_gml_GlobalScript_s_load_teams;
    for(const row of rows){
      const record=root.__yy_gml_object_create(m,root.__yy_method(m,ctor));
      for(const k of Object.keys(row))root.variable_struct_set(record,k,String(row[k]));
      list.push(record);
    }
    return list;
  }
  function tables(m,meta){
    if(m.gmlcompetitions?.some(c=>Number(c.gmluid)===100)){
      college={gmlconferences:m.gmlconferences,gmlcompetitions:m.gmlcompetitions,
        gmlrounds:m.gmlrounds,gmlsubdiv_data:m.gmlsubdiv_data};
    }
    const {rounds,titles}=R.schoolPlayoffs(meta);
    const confs=meta.regions.map((r,i)=>({uid:500+i,name:r.name,tla:r.name,div_0_name:r.name,
      div_1_name:'',tier:r.tier,divisions:1,active:1,real_life_tier_name:meta.classes[r.tier-1].name,
      real_life_name:r.name,prestige:1,completion:'table'}));
    const comps=confs.map((c,i)=>({uid:20000+i,name:c.name,type:'tb',conference:c.uid,division:0,time:1,seed_time:0}));
    const blank={conference:'',division:'',active:1,cycle:'',scheme:'',cat:'',city:'',state:'',src1:'',src2:'',
      show:'std',pool_cfg:'',pool:'',notify:'none',reputation:'',history_rec:'none',victory_show:'none',
      reward:'none',editor_group:'',editor_mode:''};
    m.gmlconferences=structs(m,confs);
    m.gmlcompetitions=structs(m,comps.concat(titles).map(c=>Object.assign({},blank,c)));
    m.gmlrounds=structs(m,rounds);
    m.gmlextra_weeks_endofseason=0;
    m.gmllast_week_regular=10;
    m.gmlfirst_week_postseason=11;
    m.gmlfirst_week_playoffs=11;
  }
  function resetRanks(m){
    const ctor=root.gml_Script____struct___178_s_reset_competitions_and_subdivisions_pools_and_rankings_gml_GlobalScript_s_college_competitions;
    for(let i=1;i<=m.rbHS.classes.length;i++){
      if(!m.gmlsubdiv_data[i])m.gmlsubdiv_data[i]=root.__yy_gml_object_create(m,root.__yy_method(m,ctor));
    }
  }
  function schedule(m){
    // A new schedule invalidates the old derived playoff cache. Do not
    // keep references to the previous year's metadata/seed arrays.
    m.rbHSFields=null;
    const teams=[];
    for(let uid=32;uid<=m.gmlmax_team_id;uid++){
      const t=root.ds_list_find_value(m.gmlteamlist,uid);
      teams.push({uid,conference:Number(root.ds_map_find_value(t,'conference')),rb_hs_source:Number(root.ds_map_find_value(t,'rb_hs_source'))});
    }
    // Persist a seed on first generation (also upgrades old saves at rollover).
    if(!Number.isInteger(m.rbHS.scheduleSeed))
      m.rbHS.scheduleSeed=Math.floor(Math.random()*4294967296)>>>0;
    const list=root.ds_list_create();
    for(const row of D.fixtures(teams,Number(m.gmlyear),m.rbHS,H))root.ds_list_add(list,map(row));
    m.gmllast_week_regular=10;m.gmlfirst_week_postseason=11;m.gmlfirst_week_playoffs=11;
    root.gml_Script_s_reset_competitions_and_subdivisions_pools_and_rankings(m,m);
    for(const comp of m.gmlcompetitions)root.gml_Script_s_schedule_generation(m,m,comp,list,m.gmlyear);
    return list;
  }
  function commit(m){
    if(!pending){pick();return false;}
    const {teams,id,meta}=pending;
    const list=root.ds_list_create();
    root.gml_Script_s_load_teams_data(m,m,list,'Teams.txt');
    if(root.ds_list_size(list)!==32){root.gml_Script_s_destroy_map_file(m,m,list);return false;}
    for(const t of teams){
      // Teams_CO is a TSV. Even numeric columns (including type and
      // academics) must be strings for native character creation.
      const row=map(Object.fromEntries(Object.entries(t).map(([k,v])=>[k,String(v)])));
      root.gml_Script_s_reset_co_team_data(m,m,row);
      root.ds_list_add(list,row);
    }
    const old={...Object.fromEntries(['gmlteamlist','gmlschedule','gmlfixturelist','gmlcompetitions','gmlrounds',
      'gmlconferences','gmlmyteam','gmlmyteam_id','gmlmin_team_id','gmlmax_team_id','gmlsubdiv_data',
      'gmllast_week_regular','gmlfirst_week_postseason','gmlfirst_week_playoffs','gmlweek'].map(k=>[k,m[k]]))};
    try{
      m.rbHS=meta;
      tables(m,meta);
      m.gmlteamlist=list;m.gmlweek=1;
      root.gml_Script_s_set_teams_min_max_ids(m,m);
      m.gmlmyteam_id=id;m.gmlmyteam=root.ds_list_find_value(list,id);
      m.rbDynastySyncYear=null;
      root.gml_Script_s_co_reset_teams_rank(m,m);
      m.gmlschedule=schedule(m);
      m.gmlfixturelist=root.gml_Script_s_create_my_fixture_list(m,m);
      m.gmlteam_selections.gmlstarting_team_id=id;
      m.gmlteam_selections.gmlfavorite_team_id=id;
      m.rbSetupTeamChoicesTouched=true;
    }catch(e){
      if(m.gmlschedule!==old.gmlschedule)root.gml_Script_s_destroy_map_file(m,m,m.gmlschedule);
      Object.assign(m,old);delete m.rbHS;
      root.gml_Script_s_destroy_map_file(m,m,list);
      console.error('[HS Dynasty] setup failed',e);return false;
    }
    for(const key of ['gmlfixturelist','gmlschedule','gmlteamlist'])root.gml_Script_s_destroy_map_file(m,m,old[key]);
    begin(null,false);
    return true;
  }
  // Exhibition takes a native snapshot BEFORE loading fresh teams. Supply
  // college tables for this temporary list too. Native exit restores the
  // snapshot, including the dynasty marker, tables, rosters and fixtures.
  R.hook('s_load_teams',OWNER,native=>function(inst,other){
    const m=R.master();
    if(m?.rbHS && root.global?.rbCollegeExhibition && root.global.rbCollegeExhibitionSnapshot){
      if(college)Object.assign(m,college);
      m.rbHS=null;
      const list=native.apply(this,arguments);
      m.gmlmin_team_id=32;m.gmlmax_team_id=root.ds_list_size(list)-1;
      return list;
    }
    return native.apply(this,arguments);
  });
  R.saveFields.add(ID,{
    save(io){
      const m=R.master();
      if(!live(m))return;
      io.real('rb_hs_version',1);
      io.string('rb_hs_state',encodeURIComponent(JSON.stringify(m.rbHS)));
      const school=team(m.gmlmyteam_id);
      io.string('rb_hs_school',school?.name||'High School');
      io.string('rb_hs_primary',school?.primary||'');
      io.string('rb_hs_secondary',school?.secondary||'');
    },
    load(io){
      const m=R.master();
      if(!m||io.real('rb_hs_version',0)!==1)return;
      m.rbHSFields=null;
      m.rbHS=JSON.parse(decodeURIComponent(io.string('rb_hs_state','')));
      tables(m,m.rbHS);
      // Upgrade pre-geography saves without touching their completed fixtures.
      const meta=m.rbHS;
      if(!meta.scheduleInfo){
        const base='html5game/v2/highschools/';
        const read=p=>root.fetch(base+p).then(r=>{if(!r.ok)throw Error(p);return r.text();});
        Promise.all([read('state-index.csv'),read('city-coordinates.csv')]).then(async ([index,coords])=>{
          const state=H.parseStates(index).find(s=>s.code===meta.state);
          if(!state||m.rbHS!==meta)return;
          const db=await H.loadState(state,null,read);
          if(m.rbHS!==meta)return;
          const rows=D.stateLeague(db,db.teams[0].state,H).teams;
          const bySource=new Map(rows.map(t=>[t.uid,t]));
          const ordered=[];
          for(let uid=32;uid<=m.gmlmax_team_id;uid++){
            const t=team(uid), row=t&&bySource.get(t.source);
            if(!row)return;
            ordered.push(row);
          }
          meta.scheduleInfo=D.scheduleInfo(ordered,H.coordinates(coords,meta.state),H);
        }).catch(e=>console.warn('[HS Dynasty] schedule metadata upgrade',e));
      }
      begin(null,false);
    }
  });
  R.hook('s_get_week_name',OWNER,native=>function(inst,other,week){
    if(live() && Number(week)>=11){
      const m=R.master(),last=root.RBC27HighSchoolPlayoffCore?.formatFinalWeek(m.rbHS)||(m.rbHS.state==='NC'&&m.rbHS.playoffVersion===1?16:(m.rbHS.state==='MS'&&m.rbHS.msPlayoffVersion===1||m.rbHS.state==='GA'&&m.rbHS.gaPlayoffVersion===1)?15:14),remaining=last-Number(week);
      if(remaining>=0)return remaining===0?'STATE FINALS':remaining===1?'SEMIFINALS':remaining===2?'QUARTERFINALS':'PLAYOFFS';
    }
    return native.apply(this,arguments);
  });
  // High school has no pro draft. Do not enter the college draft room or
  // run its panel teardown / loading callback from the home-room button.
  // Keep the native year rollover and the coaching carousel.
  R.hook('s_start_college_draft',OWNER,native=>function(inst,other){
    const m=R.master();
    if(!live(m))return native.apply(this,arguments);
    if(m.rbHSOffseasonRunning)return;
    m.rbHSOffseasonRunning=true;
    try{
      root.gml_Script_s_save_ranking_pos_end_of_season(m,m);
      m.gmlcollege_draft_stage=99;
      m.gmlcollege_admissions_draft_round=0;
      if(root.gml_Script_s_count_joboffers(m,m)>0){
        if(root.RBC27CoachJobs?.visible||root.RBC27CoachJobs?.open())return;
        // Native chooser remains a fallback if the custom screen cannot open.
        m.gmlcollege_draft=root.ds_list_create();
        return root.gml_Script_s_end_college_draft_late(m,m);
      }
      return root.gml_Script_s_start_new_season(m,m,false);
    }finally{m.rbHSOffseasonRunning=false;}
  });
  // An HS save must never accept the college dataset replacement at year end.
  R.hook('s_offer_data_upgrade',OWNER,native=>function(){
    if(live())return false;
    return native.apply(this,arguments);
  });
  // All season-start routes (stay, move school, first-year graduation) share
  // the same native rollover. Use the persistent master, not a room panel
  // that may have been destroyed. Persist only after the new year succeeds.
  R.hook('s_start_new_season',OWNER,native=>function(inst,other,moved){
    const m=R.master();
    if(!live(m))return native.apply(this,arguments);
    if(m.rbHSYearRolloverRunning)return;
    const year=Number(m.gmlyear);
    m.rbHSYearRolloverRunning=true;
    try{
      const result=native.call(this,m,m,moved);
      if(Number(m.gmlyear)===year+1&&Number(m.gmlweek)===1){
        m.gmlcollege_draft_stage=-1;
        m.gmlcollege_admissions_draft_round=0;
        m.gmlcollege_draft_skip=0;
        m.gmlcollege_draft_queueY3Msg=0;
        m.gmlstage=1;
        root.gml_Script_s_savegame(m,m);
      }
      return result;
    }finally{m.rbHSYearRolloverRunning=false;}
  });
  R.hook('s_check_draft_CO',OWNER,native=>function(inst,other){
    const m=R.master();
    if(!live(m))return native.apply(this,arguments);
    m.gmlcollege_admissions_draft_round=0;
    m.gmlprematch_dilemma_done=true;
    return root.gml_Script_s_play(m,m,1);
  });
  R.modifiers('message.text').add(OWNER,text=>{
    if(choosing() && /^Welcome to (Retro Bowl( College| Ultimate)?|Coach mode)!/i.test(text))
      return 'Welcome to High School Dynasty!\n\nChoose a state and a school, then lead your team to a state championship.\n\nEach offseason your seniors graduate and a new class of freshmen joins the team.';
    if(!live())return text;
    if(/time (?:for|to).*pro draft|professional draft|time for the draft/i.test(text))
      return 'The high school season is over. Seniors graduate and a new class of freshmen joins the team. Continue to the offseason.';
    if(/With just 1 week left in the season/.test(text))return team(R.master().gmlmyteam_id).name+' welcomes a new head coach for the upcoming season!';
    return text;
  });
  R.modifiers('setup.startingLabel').add(OWNER,label=>
    choosing()?(pending?pending.teams[pending.id-32].name.toUpperCase():'PICK SCHOOL'):label);
  R.hook('s_get_subdiv_name',OWNER,native=>function(inst,other,tier){
    return live() ? R.master().rbHS.classes[tier-1]?.name || 'Class' : native.apply(this,arguments);
  });
  R.modifiers('setup.afterMode').add(OWNER,(_,m)=>{
    if(live(m)){
      tables(m,m.rbHS);
      root.gml_Script_s_reset_competitions_and_subdivisions_pools_and_rankings(m,m);
      root.gml_Script_s_competitions_status_update(m,m);
    }
  });
  root.RBC27HighSchoolDynasty={enabled,begin,choosing,pick,commit,team,live,schedule,resetRanks};
})(typeof window!=='undefined'?window:null);
