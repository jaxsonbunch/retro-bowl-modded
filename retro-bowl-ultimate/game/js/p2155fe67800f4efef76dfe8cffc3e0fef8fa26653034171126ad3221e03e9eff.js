/* Stage the saved Franchise fixture for Dynasty's Play button and match
 * controller. Pro exhibition and NFL H2H use the opening league and share
 * only clubs, art and lineup conversion. Neither reads a Franchise slot. */
(function(root){
  'use strict';
  const R=root.RBC27, C=root.RBC27FranchiseCore;
  const owner='dynasty/franchise-match';
  let session=null;
  // Asset stems in franchise-core division order. Keep paths out of saves.
  const teams=[
    'Buffalo_Bills','Miami_Dolphins','New_England_Patriots','New_York_Jets',
    'Denver_Broncos','Kansas_City_Chiefs','Los_Angeles_Chargers','Las_Vegas_Raiders',
    'Baltimore_Ravens','Cincinnati_Bengals','Cleveland_Browns','Pittsburgh_Steelers',
    'Houston_Texans','Indianapolis_Colts','Jacksonville_Jaguars','Tennessee_Titans',
    'Dallas_Cowboys','New_York_Giants','Philadelphia_Eagles','Washington_Commanders',
    'Arizona_Cardinals','Los_Angeles_Rams','San_Francisco_49ers','Seattle_Seahawks',
    'Chicago_Bears','Detroit_Lions','Green_Bay_Packers','Minnesota_Vikings',
    'Atlanta_Falcons','Carolina_Panthers','New_Orleans_Saints','Tampa_Bay_Buccaneers'
  ].map((name,id)=>({name,uid:900000+id,conference:id<16?'AFC':'NFC'}));
  // Separate from the online force() setting. Auto picks the NFL broadcast
  // only for pro teams; the debug choice can preview it in any offline match.
  const broadcasts=['nflespn','cbs','nflfox','nflnbc','nfltnf','nflnetflix'];
  const PRIMETIME='proPrimetime';
  R.feature?.({id:PRIMETIME,area:'dynasty',name:'NFL primetime games',default:true,online:'off'});
  function primetime(s,game=C.game(s),week=s.week){
    return R.on(PRIMETIME)&&!R.online()?C.primetime(s,game,week):null;
  }
  function primetimeGames(s,week){
    return R.on(PRIMETIME)&&!R.online()?C.primetimeGames(s,week):[];
  }
  R.modifiers('lighting.nightRequired').add(owner,(required,{controller})=>
    required||!!(session?.primetime&&unit(controller?.gmlteam?.[0])&&unit(controller?.gmlteam?.[1])));
  R.knobs?.('Render',[{key:'nflScorebug',label:'NFL scorebug (offline)',
    select:true,names:['Automatic','NFL ESPN','NFL CBS','NFL FOX','NFL NBC','NFL Prime TNF','NFL Netflix'],min:0,max:broadcasts.length,step:1,base:0,online:0}]);
  function debugScorebug(){
    if(R.online())return '';
    return broadcasts[Number(root.RBC27Knobs?.knob('nflScorebug'))-1] || '';
  }
  function scorebug(){
    if(R.online())return root.RBC27H2HGameplay?.nflScorebug||null;
    return valid()&&R.on('proFranchise')?session.scorebug:null;
  }
  function teamInfo(uid){
    const n=Number(uid),id=n-900000;
    if(!Number.isInteger(id)||id<0||id>=teams.length)return null;
    if(R.online()){
      const v=root.RBC27H2HGameplay?.nflVenue;
      if(!v || (n!==v.away.uid && n!==v.home.uid))return null;
    }
    const club=root.RBC27Franchise?.club(id);
    return club ? {...club,uid:n,assetStem:teams[id].name} : null;
  }
  // The deployed field-art loader decrypts these assets on demand. Native
  // sprite_add takes a URL, so convert each tiny logo once for the shared
  // bounded team-card sprite cache (the 2D scorebug uses the decoded Image).
  const logoUrls=new Map();
  function logoUrl(uid){
    const team=teamInfo(uid),art=root.RBC27FranchiseArt;
    if(!team||!art?.logo)return null;
    let entry=logoUrls.get(team.uid);
    if(!entry){
      entry={url:null};
      logoUrls.set(team.uid,entry);
      entry.ready=Promise.resolve().then(()=>art.logo(team.assetStem)).then(image=>{
        const canvas=root.document.createElement('canvas');
        canvas.width=image.naturalWidth||image.width;
        canvas.height=image.naturalHeight||image.height;
        canvas.getContext('2d').drawImage(image,0,0);
        return entry.url=canvas.toDataURL('image/png');
      }).catch(error=>{
        console.warn('[Franchise] Team logo unavailable',team.assetStem,error);
        // Avoid triggering a network retry on every DrawGUI frame.
        setTimeout(()=>logoUrls.delete(team.uid),5000);
        return null;
      });
    }
    return entry.url;
  }
  // HTML previews can await the same cache that the native scorebug and
  // team-card sprite loader poll synchronously.
  function logoUrlReady(uid){
    if(!teamInfo(uid))return Promise.resolve(null);
    const url=logoUrl(uid);
    const entry=logoUrls.get(Number(uid));
    return url ? Promise.resolve(url) : entry?.ready || Promise.resolve(null);
  }
  function venue(s){
    const game=C.game(s);
    if(!game)return null;
    const home=teams[game.home],away=teams[game.away];
    const icon=['Wild_Card','Playoffs',home.conference+'_Championship','Super_Bowl'][s.week-19];
    // The bracket already reseeds the conference finalists with the top seed at home.
    const neutral=s.week===22 || (s.week!==21 && game.neutral===true);
    return {home,away,icon,midfield:s.week===22?'NFL':null,neutral};
  }
  // Share franchise IDs, colors and venue metadata with pro exhibition.
  function exhibitionTeams(){
    return teams.map((t,id)=>{
      const club=root.RBC27Franchise.club(id);
      // The stand-alone exhibition picker has only one name line, so keep
      // the two Los Angeles clubs distinguishable there.
      const name=club.name==='Los Angeles'?club.name+' '+club.mascot:club.name;
      return {...club,name,uid:t.uid,pro:true,stateCode:'',mascot:''};
    });
  }
  function exhibitionVenue(pair){
    const away=teams.find(t=>t.uid===pair[0].uid),home=teams.find(t=>t.uid===pair[1].uid);
    return away&&home?{away,home,neutral:false}:null;
  }
  // Resolve asset names locally from the confirmed IDs, never from peer data.
  function onlineVenue(away,home){
    return exhibitionVenue([{uid:Number(away)},{uid:Number(home)}]);
  }
  async function preloadOnline(away,home){
    const v=onlineVenue(away,home);
    if(!v)throw Error('Invalid NFL matchup');
    const art=root.RBC27FranchiseArt;
    if(!art?.preload || !root.RBC27HighSchools?.startOnlinePro || !root.RBC27FranchiseUniforms)
      throw Error('NFL match data is unavailable');
    await Promise.all([C.ensureRosters(),art.preload(v),art.logo(v.away.name),art.logo(v.home.name)]);
    // Fail before the lobby commits START if either club cannot be staged.
    openingLineup(v.away.uid);
    openingLineup(v.home.uid);
    return true;
  }
  function field(away,home){
    const v=R.online()?root.RBC27H2HGameplay?.nflVenue:
      valid()&&R.on('proFranchise')?session.venue:root.RBC27HighSchools?.proSelection?.();
    return v&&v.away.uid===Number(away)&&v.home.uid===Number(home)?v:null;
  }
  function valid(){
    return session && !R.online() && session.master.gmlfixturelist===session.fixtures;
  }
  function unit(team){
    return valid()?session.units.get(team):null;
  }
  function opponentRoster(cont){
    if(valid() && unit(cont.gmlteam?.[1-session.side]))return session.rosters[1-session.side];
  }
  // A defender can be spawned before the controller enters live state.
  // Resolve any missing maps when native selection becomes available.
  R.modifiers('defense.selectionPlayers').add(owner,(players,{cont})=>{
    if(!valid() || !unit(cont?.gmlteam?.[session.side]) || !root.RBDefense?.playing(cont))return;
    const roster=session.rosters[session.side];
    for(const p of players){
      if(p.gmlpmap && p.gmlpmap!==-4)continue;
      const map=root.RBDefense.defensiveStarMap(p,cont,roster);
      if(map && map!==-4){
        p.gmlpmap=map;
        p.rbDefensiveRosterStar=true;
      }
    }
  });
  // Original's stock bottom label follows the ball. On defensive snaps
  // request the same native two-sided nameplate as the NFL broadcasts.
  R.modifiers('scoreboard.playerIndicator').add(owner,(use,{cont})=>{
    if(valid() && unit(cont?.gmlteam?.[session.side]) && root.RBDefense?.selected &&
       root.RBDefense.playing(cont))return true;
  });
  // First pixel of each three-pixel stripe on all 32 pro field tiles.
  const hashRows=Object.freeze([100,132]);
  function matchVenue(cont){
    if((!valid()&&!root.global?.rbCollegeExhibition) || !cont?.gmlteam) return null;
    const uid=team=>Number(root.ds_map_find_value(team,'uid'));
    return field(uid(cont.gmlteam[0]),uid(cont.gmlteam[1]));
  }
  function overtimeMode(cont){
    if(!matchVenue(cont))return null;
    // A ranked record needs a winner. Carry a tied period into the next OT.
    if(R.online())return 'playoff';
    return valid() && session.venue.icon ? 'playoff' : 'regular';
  }
  function lineup(s,id) {
    const active=C.lineup(s,id);
    const players=active.map(p=>{
      const value=C.unitRating(s,id,p);
      const last=p.last||p.name.slice(p.name.indexOf(' ')+1);
      const first=p.name.slice(0,-last.length-1);
      const [rbSkill,rbStrength,rbSpeed,rbStamina,rbMaxSkill,rbMaxStrength,rbMaxSpeed,rbMaxStamina]=C.abilities(p,value);
      const {skin,face_x,face_y}=C.portrait(p);
      return {name:p.name,pos:p.pos,rb_community_first:first,rb_community_last:last,
        rb_franchise_id:p.id,rbFranchiseMorale:p.rbMorale,face_x,face_y,
        age:p.age,skin,stars:value/2,rbSkill,rbStrength,rbSpeed,rbStamina,
        rbMaxSkill,rbMaxStrength,rbMaxSpeed,rbMaxStamina};
    });
    const [offense,defense]=C.teamRatings(s,id,active);
    return {players,offense,defense,useUnitRatings:true};
  }
  // Exhibition owns a fresh copy of the opening league, never a save slot.
  let exhibitionLeague=null;
  const exhibitionLineups=new Map();
  function openingLineup(uid){
    const id=uid-900000;
    if(!exhibitionLineups.has(id)){
      if(!exhibitionLeague)exhibitionLeague=C.create(0,'Exhibition',0x50524f);
      exhibitionLineups.set(id,lineup(exhibitionLeague,id));
    }
    return exhibitionLineups.get(id);
  }
  R.modifiers('exhibition.roster').add(owner,(_,ctx)=>{
    if(session)return;
    const v=R.online()?root.RBC27H2HGameplay?.nflVenue:root.RBC27HighSchools?.proSelection?.();
    if(!v||(ctx.uid!==v.away.uid&&ctx.uid!==v.home.uid))return;
    return openingLineup(ctx.uid);
  });
  function playerLines(rosters){
    if(!root.RBC27BoxScore)return;
    const lines=new Map();
    for(let side=0;side<2;side++){
      const list=rosters?.[side];
      if(list==null||list===-4||!root.ds_exists(list,2))continue;
      for(let i=0;i<root.ds_list_size(list);i++){
        const map=root.ds_list_find_value(list,i);
        if(!root.ds_exists(map,1))continue;
        const id=root.ds_map_find_value(map,'rb_franchise_id');
        if(!Number.isInteger(id))continue;
        const line={};
        for(const key of root.RBC27BoxScore.KEYS){
          const n=Number(root.ds_map_find_value(map,'stat_'+key));
          if(Number.isFinite(n)&&n)line[key]=n;
        }
        lines.set(id,line);
      }
    }
    return lines;
  }
  function periods(c,score){
    const overtime=Number(c.gmlquarter)>4||!!c.rbNflOvertime;
    const quarters=[session.master.gmlqtr_scores0,session.master.gmlqtr_scores1].map((q,i)=>{
      const [a,b,d,e]=q;
      return [a,b,d,overtime?e:score[i]-a-b-d];
    });
    const extra=quarters.map((q,i)=>score[i]-q.reduce((a,b)=>a+b,0));
    if([...quarters.flat(),...extra].some(n=>!Number.isInteger(n)||n<0))return;
    return {quarters,ot:overtime?extra:null};
  }
  R.matchEnd.listen(owner,{
    route(ctx){
      if(!valid())return false;
      const run=session;
      if(run.finished)return true;
      const c=ctx.inst?.gmlteam_score?ctx.inst:R.controller();
      if(!c||!unit(c.gmlteam?.[0])||!unit(c.gmlteam?.[1]))return false;
      run.finished=true;
      c.gmlcomm_stage=31;
      try{
        const score=[Number(c.gmlteam_score[0]),Number(c.gmlteam_score[1])];
        if(!score.every(n=>Number.isInteger(n)&&n>=0))throw Error('Invalid final score');
        run.periods=periods(c,score);
        run.lines=playerLines(c.gmlteam_roster);
        run.score=score;
      }catch(e){run.error=e.message;}
      // Leave the controller before freeing its DS lists. Never enter the
      // college postmatch controller, which writes a college save on Create.
      if(c.gmlstate===10)root.audio_resume_all?.();
      root.audio_sound_gain?.(root.YYASSET_REF(0x02000014),0,3000);
      root.RBC27FranchiseRooms.park(()=>finish(run,run.error));
      return true;
    }
  });
  // The native controller asks for college rankings on every scheduled
  // kickoff. NFL teams have no subdivision or poll data to look up.
  if(root.gml_Script_s_get_string_conf_tag)R.hook('s_get_string_conf_tag',owner,native=>function(inst,other,team){
    return unit(team)?'':native.apply(this,arguments);
  });
  function finish(run,error){
    if(session!==run)return;
    clearInterval(run.timer);
    session=null;
    Object.assign(run.master,run.saved);
    for(const list of run.lists)if(root.ds_exists(list,2))root.ds_list_destroy(list);
    for(const map of run.maps)if(root.ds_exists(map,1))root.ds_map_destroy(map);
    if(run.previous){
      const d=root.RBC27Difficulty;
      if(d.realismOn()!==run.previous.realism)d.toggleRealism();
      d.set(run.previous.setting);
    }
    if(!R.online())run.done(run.score,error,run.lines,run.periods);
  }
  function monitor(run){
    if(session!==run||run.finished)return;
    const room=root.room_get_name(root.g_pBuiltIn.get_current_room());
    if(room==='rm_match'){run.entered=true;return;}
    if(run.entered||++run.wait>150)finish(run,'Match exited. Week unchanged.');
  }
  function stage(run,s,clubs,game,options){
    const m=run.master,U=root.RBC27FranchiseUniforms;
    function list(...items){
      const id=root.ds_list_create();run.lists.push(id);
      for(const item of items)root.ds_list_add(id,item);
      return id;
    }
    function map(data){
      const id=root.ds_map_create();run.maps.push(id);
      for(const [k,v] of Object.entries(data))root.ds_map_set(id,k,v);
      return id;
    }
    function lend(fields){
      for(const key of Object.keys(fields))run.saved[key]=m[key];
      Object.assign(m,fields);
    }
    const pair=[game.away,game.home].map(id=>({...clubs[id],uid:teams[id].uid}));
    const rows=C.table(s);
    const maps=pair.map((t,i)=>{
      const id=i?game.home:game.away,unit=lineup(s,id),r=rows[id];
      const team=map({uid:t.uid,name:t.name,mascot:t.mascot,tla:t.code,conference:-1,division:0,
        offense:unit.offense,defense:unit.defense,wins:r.w,losses:r.l,ties:r.t,roof:0,rainfall:0,snowfall:0,
        colhelmet:'$'+t.helmet,colshirt:'$'+t.primary,colpants:'$'+t.pants,coltertiary:'$'+t.secondary});
      run.units.set(team,unit);
      return team;
    });
    const [away,home]=pair.map(t=>t.uid);
    const fix=map({week:s.week,away_team:away,home_team:home,human_win:'unplayed',cid:-1,cat:'nfl'});
    run.fixtures=list(fix);
    run.rosters=[list(),list()];
    // Play1 advances stage 3 to 4 and verifies this week's human fixture.
    // The startup wrapper skips the college checkpoint during this session.
    // Franchise already has a verified checkpoint before Play.
    lend({gmlfixturelist:run.fixtures,gmlschedule:list(fix),gmlfix:fix,gmlteamlist:list(...maps),
      gmlteam:maps,gmlmyteam:maps[run.side],gmlmyteam_id:pair[run.side].uid,gmlplayerteamindex:run.side,
      gmlroster:run.rosters[run.side],gmlstafflist:list(),gmlco_mode:1,gmlqb_mode:false,gmlgamepractice:0,
      gmlweek:s.week,gmlyear:s.year,gmlstage:3,gmlgamestarts:0,gmlfirst_load:true,gmlsim_action:false,
      gmlqtr_scores0:[0,0,0,0],gmlqtr_scores1:[0,0,0,0],gmlconferences:[],gmlcompetitions:[],
      gmlforce_uniform_sel1:U.clamp(pair[0],options.away),gmlforce_uniform_sel2:U.clamp(pair[1],options.home),
      gmlop_ball:Number.isInteger(options.ball)&&options.ball>=0&&options.ball<=5?options.ball:(m.gmlop_ball??0),
      gmlop_matchlength:s.matchLength??0,
      rbCrowdMatchContext:{fixture:fix,week:s.week,homeUid:home,awayUid:away,neutral:run.venue.neutral,cid:'none',cat:'nfl'}});
    maps.forEach((team,i)=>{
      const roster=run.rosters[i],unit=run.units.get(team),side=i?'home':'away';
      root.RBC27CommunityRosters.fillMatchList(m,m,team,roster,unit);
      const count=root.ds_list_size(roster);
      const moraleById=new Map(unit.players.map(p=>[p.rb_franchise_id,p.rbFranchiseMorale]));
      for(let j=0;j<count;j++){
        const player=root.ds_list_find_value(roster,j);
        run.maps.push(player);
        const morale=moraleById.get(root.ds_map_find_value(player,'rb_franchise_id'));
        if(options.career && i===run.side && root.ds_map_find_value(player,'rb_franchise_id')===options.career.id){
          for(const [key,value] of Object.entries(options.career.fields))root.ds_map_set(player,key,value);
        }
        if(Number.isFinite(morale))root.ds_map_set(player,'attitude',morale);
        // Native star assignment and the defensive HUD use this marker
        // to recognize the opponent's ball carrier on a scheduled drive.
        if(i!==run.side)root.ds_map_set(player,'rb_dynasty_cpu_match',1);
      }
      if(count!==unit.players.length)throw Error('Incomplete lineup');
      const kit=U.kit(pair[i],m['gmlforce_uniform_sel'+(i+1)],!!i);
      const colors={};
      for(const [part,hex] of Object.entries({...kit,socks1:kit.socks,socks2:kit.socks,endzone:pair[i].primary})){
        if(part==='socks')continue;
        const rgb=[4,2,0].map(j=>parseInt(hex.slice(j,j+2),16)/255);
        if(['shirt','pants','stripe'].includes(part))root.gml_Script_s_blackwhite_colour_hack?.(m,m,rgb);
        colors['gmlcol_'+part+'_'+side]=rgb;
      }
      colors['gmlcol_pants_'+side+'_b']=colors['gmlcol_pants_'+side].slice();
      lend(colors);
    });
    root.gml_Script_slog(m,m,'[Field] Bowl CID: none');
    root.gml_Script_slog(m,m,'[Field] Match CID: none; Neutral: '+run.venue.neutral+'; Category: nfl');
    root.gml_Script_slog(m,m,'Team '+away+' @ Team '+home);
    root.gml_Script_btn_click_Play1(m,m);
    if(m.gmlstage!==4)throw Error('Scheduled fixture unavailable');
  }
  function play(s,clubs,done,options={}){
    const m=R.master(),game=C.game(s),g=root.global;
    if(!R.on('proFranchise') || R.online() || !m || !game || session || s.pendingResult || g.gmlexhibition ||
      g.rbCollegeExhibition || g.rbCareerHS || root.RBC27Career?.onlineBusy?.())
      return done(null,'Match unavailable');
    const window=primetime(s,game);
    const run=session={master:m,done,coachMode:!!s.rbYou,venue:venue(s),primetime:window,side:game.home===s.user?1:0,wait:0,
      saved:{},maps:[],lists:[],units:new Map(),
      scorebug:s.scorebug==='original'?'rb':window?.broadcast||broadcasts[Math.floor(Math.random()*broadcasts.length)]};
    try{
      const d=root.RBC27Difficulty;
      if(d){
        run.previous={setting:d.setting(),realism:d.realismOn()};
        if(d.realismOn()!==!!s.realism)d.toggleRealism();
        d.set(s.difficulty??2);
      }
      stage(run,s,clubs,game,options);
      run.timer=setInterval(()=>monitor(run),80);
    }catch(e){
      console.error('[Franchise] setup',e);
      finish(run,'Match setup failed');
    }
  }
  root.RBC27FranchiseMatch={play,active:()=>!!valid(),coachMode:()=>!!valid()&&session.coachMode,unit,opponentRoster,venue,field,exhibitionTeams,exhibitionVenue,onlineVenue,preloadOnline,teamInfo,logoUrl,logoUrlReady,primetime,primetimeGames,debugScorebug,scorebug,overtimeMode,matchVenue,hashRows};
})(window);
