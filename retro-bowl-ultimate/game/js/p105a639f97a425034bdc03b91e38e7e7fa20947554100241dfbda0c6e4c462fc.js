/* Offline Pro Franchise. The save picker owns five slots (separate from
 * Dynasty in Ultimate).
 * Native rooms own presentation. Embedded Coach Mode uses the host's
 * trade center and depth chart instead of the standalone cap shop.
 * League changes commit to the selected
 * slot only after the save owner verifies the write. */
(function(root){
  'use strict';
  const R=root.RBC27,C=root.RBC27FranchiseCore,UI=root.RBC27FranchiseRooms,Saves=root.RBC27Saves;
  const ID='proFranchise';
  R.feature({id:ID,name:'Pro Franchise',area:'dynasty',default:true,released:true,online:'off'});
  const OFFERS='franchiseContractOffers';
  R.feature({id:OFFERS,name:'Franchise contract offers',area:'dynasty',default:true,online:'off'});
  const DEPTH='proDepthChart';
  R.feature({id:DEPTH,name:'NFL Coach Mode depth chart',area:'dynasty',default:true,online:'off'});
  const enabled=()=>R.on(ID)&&!R.online()&&!root.RBC27Online?.busy;
  const MARKET='franchiseMarketOffers';
  R.feature({id:MARKET,name:'Weekly free agency offers',area:'dynasty',default:true,online:'off'});
  const groups=['AFC EAST','AFC WEST','AFC NORTH','AFC SOUTH','NFC EAST','NFC WEST','NFC NORTH','NFC SOUTH'];
  // Club order follows the 0-31 league IDs. Curated kits live in franchise-uniforms.js.
  const clubs=[
    ['BUF','Buffalo','Bills','00338D','C60C30'],['MIA','Miami','Dolphins','008E97','F58220'],
    ['NE','New England','Patriots','002244','C60C30','B0B7BC'],['NYJ','New York Jets','Jets','125740','FFFFFF','125740'],
    ['DEN','Denver','Broncos','E94D13','002244','002244'],['KC','Kansas City','Chiefs','C8102E','FFB81C','C8102E'],
    ['LAC','Los Angeles','Chargers','007BC4','FFC20E'],['LV','Las Vegas','Raiders','151515','A5ACAF','A5ACAF'],
    ['BAL','Baltimore','Ravens','241773','BC9428','181818'],['CIN','Cincinnati','Bengals','171717','FB4F14','FB4F14'],
    ['CLE','Cleveland','Browns','311D00','FF3C00','FF3C00'],['PIT','Pittsburgh','Steelers','161616','FFB612','161616','FFB612'],
    ['HOU','Houston','Texans','03202F','A71930','03202F'],['IND','Indianapolis','Colts','002C5F','FFFFFF'],
    ['JAX','Jacksonville','Jaguars','006778','D7A22A','111111'],['TEN','Tennessee','Titans','0C2340','4B92DB','0C2340'],
    ['DAL','Dallas','Cowboys','002244','9CA8B8','9CA8B8','9CA8B8'],['NYG','New York Giants','Giants','0B2265','A71930','0B2265'],
    ['PHI','Philadelphia','Eagles','004C54','A5ACAF','004C54'],['WAS','Washington','Commanders','5A1414','FFB612','5A1414'],
    ['ARI','Arizona','Cardinals','97233F','181818'],['LAR','Los Angeles','Rams','003594','FFD100','003594','FFD100'],
    ['SF','San Francisco','49ers','AA0000','B3995D','B3995D','B3995D'],['SEA','Seattle','Seahawks','002244','69BE28','002244','002244'],
    ['CHI','Chicago','Bears','0B162A','C83803','0B162A'],['DET','Detroit','Lions','0076B6','B0B7BC','B0B7BC','B0B7BC'],
    ['GB','Green Bay','Packers','203731','FFB612','FFB612','FFB612'],['MIN','Minnesota','Vikings','4F2683','FFC62F','4F2683'],
    ['ATL','Atlanta','Falcons','161616','A71930','161616'],['CAR','Carolina','Panthers','101820','0085CA','BFC0BF'],
    ['NO','New Orleans','Saints','151515','D3BC8D','D3BC8D','D3BC8D'],['TB','Tampa Bay','Buccaneers','B51924','65575A','65575A']
  ].map(([code,name,mascot,primary,secondary,helmet='FFFFFF',pants='FFFFFF'])=>({
    code,name,mascot,primary,secondary,helmet,pants,
    // New York's existing picker names include the nickname; don't repeat it in the matchup.
    city:name.endsWith(' '+mascot)?name.slice(0,-mascot.length-1):name
  }));
  let s,slot,revision,page,view,selected,notice,busy=false,opening=false,matchOptions,viewedTeam,leagueBack='standings';
  // Embedded league: an NFL league that lives inside a college dynasty save
  // (dynasty/pro-league.js) opens these screens with a host instead of a
  // slot. host = {save(next), close(), ready(), advance(), syncWeek()?, draft(next), slot(s)?, news(s)?, office(s)?,
  // canManage(s)?, gm(next)?}:
  // ready() false = the host's world must move first (advance()); the host
  // keeps the league, decides when your game can be played (the college
  // calendar) and supplies the draft class. Null for a Franchise slot.
  let host=null;
  const code=id=>clubs[id].code;
  function marketResultText(result){
    if(!result)return '';
    const name=result.name.split(' ').at(-1);
    return result.status==='signed'?'SIGNED '+name:
      result.status==='lost'?name+' SIGNED WITH '+code(result.winner):'OFFER CLOSED';
  }
  const record=r=>r.w+'-'+r.l+(r.t?'-'+r.t:'');
  const stage=w=>w<=18?'WEEK '+w:['WILD CARD','DIVISIONAL','CONFERENCE','CHAMPIONSHIP'][w-19];
  // Old debug builds stored five JSON saves outside IndexedDB. Only offer
  // them when the player deliberately chooses an empty franchise slot.
  function legacy(){
    const found=[];
    for(let i=1;i<=5;i++){
      try{
        const key='rbc27-franchise-v1-'+i,text=root.localStorage.getItem(key);
        if(text)found.push({key,text,state:C.validate(JSON.parse(text))});
      }catch(_){/* Leave unreadable originals untouched. */}
    }
    return found;
  }
  function open(id,fresh){
    if(!enabled()||busy||opening||id!==Saves.active())throw Error('Franchise unavailable');
    const stored=Saves.franchise(id);
    if(fresh!==!stored.state)throw Error('Slot changed. Reopen your save.');
    current(id,stored);
    draftCoach=randomCoach();conference=s?s.user>>4:0;mode=1;
    // Keep the main menu visible until the queued native room has built its controls.
    opening=true;
    try{
      go(s?(s.pendingResult?'results':'hub'):legacy().length?'restore':'coach','',()=>{
        opening=false;root.RBC27Home.close();
      });
    }catch(e){opening=false;UI.close();s=null;throw e;}
  }
  function current(id,stored){
    slot=id;revision=stored.revision;s=stored.state;
  }
  function showHome(toMenu,error){
    s=null;opening=false;
    const home=root.RBC27Home;
    if(toMenu){home.open();home.tab('home');}
    else home.dynastySlots('franchise');
    if(error)home.toast(error);
  }
  function close(error){
    s=null;opening=false;
    if(host){const h=host;host=null;return UI.park(()=>h.close(error));}
    UI.park(()=>showHome(false,error));
  }
  function openEmbedded(state,h,target,message){
    if(!enabled()||busy||opening||!h)throw Error('Franchise unavailable');
    const next=C.validate(state);
    host=h;slot=null;revision=null;s=next;
    selected=detail=null;rosterSource='hub';leagueBack='standings';
    conference=s.user>>4;mode=1;
    go(s.pendingResult?'results':target||'hub',message);
  }
  function go(target,message='',ready){
    if(target==='hub'&&host?.decision?.(s))target='decision';
    page=0;view=target;notice=message;
    if(target==='pregame')matchOptions={away:0,home:0,ball:Math.max(0,Math.min(5,Number(R.master()?.gmlop_ball)||0))};
    render(ready);
  }
  function showDecision(){
    if(!UI.active()||busy||!host?.decision?.(s))return false;
    if(!s.pendingResult)go('decision');
    return true;
  }
  function render(ready){
    UI.open(view,build,close,notice||'',ready,!!host);
    notice='';
  }
  async function commit(next,then='hub',message='',old){
    if(busy)return;
    busy=true;UI.lock(true);UI.warn('SAVING...');
    try{
      if(host){
        const owner=host;
        if(await owner.save(next)===false||owner!==host){
          if(owner===host&&UI.active()){UI.lock(false);UI.warn('Save not applied. Reopen your team.');}
          return false;
        }
      }else revision=await Saves.saveFranchise(slot,revision,next);
      s=next;
      if(old){
        try{
          if(root.localStorage.getItem(old.key)===old.text)root.localStorage.removeItem(old.key);
        }catch(_){/* The original can safely remain if storage is blocked. */}
      }
      if(typeof then==='function')then();
      else if(then)go(then,message);
      else {notice=message;render();}
      return true;
    }catch(e){
      if(UI.active()){UI.warn(e.message);UI.lock(false);}
      else go('hub',e.message);
      return false;
    }finally{busy=false;}
  }
  // An embedded league drafts its host's class (college players).
  function draftClass(next){return host?host.draft(next):C.draft(next);}
  // An embedded league's host may keep you out of the front office
  // (host.canManage(s) false: you are a coordinator); host.gm(next) then
  // runs contracts and the draft for your club.
  function manage(){return !host||!host.canManage||host.canManage(s);}
  function finishContractReview(){
    if(!R.on(MARKET)||!manage())return change(draftClass);
    selected=null;
    return change(C.openOffseasonMarket,'market');
  }
  function change(fn,then='hub',message=''){
    const copy=JSON.parse(JSON.stringify(s));
    fn(copy);
    return commit(copy,then,message);
  }
  // The shared native Options room owns the UI and device options. Only
  // these franchise-specific values are committed to the JSON save on exit.
  function openSettings(){
    if(busy)return;
    const settings=root.RBC27Settings;
    if(!settings?.openFranchise)return UI.warn('Options unavailable');
    const activeHost=host, activeSlot=Saves.active();
    UI.close();
    try{
      settings.openFranchise(s,(values,toMenu)=>{
        if(!enabled()||host!==activeHost||activeSlot!==Saves.active())return close();
        const changed=Object.keys(values).some(key=>s[key]!==values[key]);
        // Never save while the native Options room can still take input:
        // park in an inert room first, then commit and leave from there.
        if(changed){
          const next={...JSON.parse(JSON.stringify(s)),...values};
          return UI.park(()=>commit(next,toMenu?()=>activeHost?close():showHome(true):'hub'));
        }
        if(toMenu)return activeHost?close():UI.park(()=>showHome(true));
        go('hub');
      });
    }catch(e){go('hub',e.message);}
  }
  function menuClub(){
    return s&&enabled()&&(UI.active()||root.RBC27Settings?.franchiseOpen())?clubs[s.user]:null;
  }
  // Use the same seeded scoring plays as the simulated player box score.
  // Assign their quarters separately so viewing results never rolls league RNG.
  function simQuarters(g){
    const box=root.RBC27BoxScore;
    const seed=box.gameSeed(s.year,s.week,g.away,g.home);
    const sim=box.game(seed,g.a,g.h,{away:box.style(s.year,g.away),home:box.style(s.year,g.home)});
    return ['away','home'].map(side=>{
      const r=box.sideRng(seed,side),q=[0,0,0,0];
      const {xp,two,xpMiss,fg,saf}=sim[side].scoring;
      for(const [n,points] of [[xp,7],[two,8],[xpMiss,6],[fg,3],[saf,2]])
        for(let i=0;i<n;i++)q[Math.floor(r()*4)]+=points;
      return q;
    });
  }
  function completeWeek(score,lines,periods){
    const next=JSON.parse(JSON.stringify(s)),g=C.game(next);
    const ratings=g&&[g.away,g.home].map(id=>C.teamRatings(s,id));
    C.advance(next,score,lines,host?.developmentRole?.());
    if(!g&&host&&s.week>18){
      // An embedded league (Coach mode): out of the playoffs, one press
      // plays the rest of them (or the bye week) and says who won.
      while(next.phase==='season'&&!C.game(next))C.advance(next);
      const sb=next.phase==='renew'?next.history.at(-1):null;
      return commit(next,'hub',sb?superBowlText(sb):'');
    }
    if(!g)return commit(next,'hub',next.rbMarketResult?.club===s.user&&next.rbMarketResult.week===s.week?
      marketResultText(next.rbMarketResult):'');
    // Commit the week and the screen together. Reopening and continuing
    // only read this fixture, even after the Super Bowl enters renewal.
    next.pendingResult={week:s.week,ratings,previousFans:s.office.fans,credits:next.office.credits-s.office.credits,
      quarters:score?periods?.quarters:simQuarters(g),ot:periods?.ot};
    return commit(next,'results');
  }
  function superBowlText(g){
    const lost=g.champ===g.home?g.away:g.home;
    return 'Super Bowl: '+clubs[g.champ].mascot+' beat the '+clubs[lost].mascot+' '+Math.max(g.h,g.a)+'-'+Math.min(g.h,g.a);
  }
  function play(){
    UI.close();
    root.RBC27FranchiseMatch.play(s,clubs,(score,error,lines,periods)=>{
      if(!score)return go('hub',error||'Game exited. Week unchanged.');
      try{completeWeek(score,lines,periods);}
      catch(e){go('hub','Result unsaved. '+e.message);}
    },matchOptions);
  }
  let draftCoach,conference,mode,detail,rosterSource,staffIndex;
  const gold='#ffda64';
  const randomCoach=()=>{
    const pick=a=>a[Math.floor(Math.random()*a.length)];
    return {first:pick(['Evan','James','Marcus','Cole','Andre','Owen','Ty','Ryan']),
      last:pick(['Scott','Williams','Moore','Mills','Jones','West','King','Carter']),
      face:Math.floor(Math.random()*36),team:0,difficulty:2};
  };
  function difficulty(n){
    const m=R.master();
    return (m&&root.gml_Script_s_get_difficulty_str?.(m,m,n)||['','Freshman','Varsity','All-American','Heisman'][n]).toUpperCase();
  }
  function build({btn,label,frame,top,input,make,action,icon,badge,matchline,card,face,sprite,list,map,prematch,nativeProfile,nativeStats,nativeEdit,nativeFaces,widget,nativeResults,nativeRoster,fanMeter,leagueRosters,nativePlayoffs}){
    const home=()=>go('hub');
    const user=s?.user, club=clubs[user], roster=s?.teams[user], office=s?.office;
    function pages(count,per){
      const n=Math.max(1,Math.ceil(count/per));
      page=Math.min(page,n-1);
      const rosterPage=['roster','draft','market','trade','renew'].includes(view);
      if(page>0)icon('PREV',rosterPage?0:384,rosterPage?112:232,()=>{page--;render();});
      if(page+1<n)icon('NEXT',rosterPage?448:438,rosterPage?112:232,()=>{page++;render();});
      if(n>1)label((page+1)+' / '+n,rosterPage?404:304,rosterPage?12:244,72);
      return page*per;
    }
    function restore(){
      top('IMPORT OLD SAVE',close);
      label('MOVE A PREVIEW SAVE INTO EMPTY SLOT '+Saves.label(slot),0,43,480,8,gold);
      legacy().forEach(({state:n,...old},i)=>{
        btn(code(n.user)+'   '+n.coach+'   Y'+n.year+'   '+stage(n.week),85,62+i*31,310,
          ()=>commit(n,'hub','Franchise moved to slot '+Saves.label(slot),old));
      });
      btn('START NEW INSTEAD',131,232,218,()=>go('coach'),32);
    }
    function picker(){
      const browse=view==='league_pick';
      top(browse?'LEAGUE ROSTERS':'CHOOSE TEAM',()=>go(browse?leagueBack:'coach'));
      const start=conference*4;
      groups.slice(start,start+4).forEach((group,i)=>{
        const x=9+117*i;
        label(group,x,42,110,8,gold);
        clubs.slice((start+i)*4,(start+i+1)*4).forEach((team,j)=>{
          const id=(start+i)*4+j;
          btn(team.name.toUpperCase(),x,60+40*j,110,()=>{
            if(browse){viewedTeam=id;go('league_roster');}
            else {draftCoach.team=id;go('coach');}
          },34,'#'+team.primary);
        });
      });
      tabs();
    }
    function tabs(){
      ['AFC','NFC'].forEach((name,i)=>btn(name,96+i*96,232,90,()=>{
        conference=i;
        if(view==='pick'||view==='league_pick')render();else go('standings');
      },32,conference===i&&view!=='schedule'?'#b6ad10':null));
    }
    function setup(){
      const d=draftCoach;
      top(root.RBC27Ultimate?.enabled('modes') ? 'NEW FRANCHISE' : 'NEW CAREER',close);
      frame('YOUR NAME',104,48,272,72);
      frame('FACE',384,48,80,72);
      const first=input(64,d.first),last=input(88,d.last);
      first.gmlnext_input=last.id;
      label('FIRST NAME',112,68,88);label('LAST NAME',112,92,88);
      const portrait=make('headshot',392,64);
      const paint=()=>face(portrait,d.face,clubs[d.team]);
      paint();action(portrait,()=>{d.face=(d.face+1)%36;paint();});
      const read=()=>{d.first=first.gmltext.trim();d.last=last.gmltext.trim();};
      frame('FRANCHISE',104,136,272,78);
      label('TEAM',116,150,120);label('DIFFICULTY',244,150,120);
      btn(clubs[d.team].name.toUpperCase(),116,166,120,()=>{
        read();conference=d.team>>4;go('pick');
      },34);
      const level=btn(difficulty(d.difficulty),244,166,120,()=>{
        d.difficulty=d.difficulty%4+1;level.rbLabel=level.gmltext=difficulty(d.difficulty);
      },34);
      btn('RANDOM CHARACTER',200,232,90,()=>{
        const next=randomCoach();
        first.gmltext=next.first;last.gmltext=next.last;d.face=next.face;paint();
      },32);
      btn('CONTINUE',384,232,90,async()=>{
        read();conference=d.team>>4;
        UI.lock(true);UI.warn('LOADING NFL ROSTERS...');
        try{
          await C.ensureRosters();
          if(!enabled()||!UI.active()||draftCoach!==d||view!=='coach')return;
          await commit(C.create(d.team,[d.first,d.last].filter(Boolean).join(' '),Math.floor(Math.random()*4294967296),d.difficulty,d.face));
        }catch(e){
          console.warn('[Franchise] NFL roster load failed',e);
          UI.warn('ROSTERS UNAVAILABLE. TRY AGAIN.');
        }finally{if(view==='coach'&&draftCoach===d)UI.lock(false);}
      },32);
    }
    function ratings(id){return C.teamRatings(s,id);}
    function division(d,x,y,rows,places,kind){
      const ids=places[d],b=make('division',x,y);
      const stats=ids.map(id=>rows[id]);
      const units=ids.map(ratings);
      Object.assign(b,{gmltitle:groups[d],gmlmode:kind,gmlalpha:d===(user>>2)?1:0.68,
        rbLogoTeams:ids,gmlteam_name:ids.map(id=>clubs[id].name),gmlcol_txt:ids.map(id=>id===user?root.global.gmlc_primary:16777215),
        gmlwins:stats.map(r=>String(r.w)),gmllosses:stats.map(r=>String(r.l)),gmlties:stats.map(r=>String(r.t)),
        gmlnet:stats.map(r=>String(r.diff)),gmlpct:stats.map(r=>((r.w+r.t/2)/(r.w+r.t+r.l||1)).toFixed(3).replace(/^0/,'')),
        gmloffense:units.map(u=>String(u[0]/2)),gmldefense:units.map(u=>String(u[1]/2))});
      if(view==='results')return b;
      b.rbLabel='LEAGUE';
      action(b,()=>{if(view==='hub'){conference=user>>4;go('standings');}else cycleView();});
    }
    function cycleView(){mode=(mode+1)%3;render();}
    function morale(x,y){
      const b=make('box_morale',x,y);
      Object.assign(b,{gmltitle:'MORALE',gmltext:office.morale+'%',gmlimage:sprite(107),
        gmlimage_num:Math.max(0,Math.ceil(office.morale/15)-1)});
    }
    function sim(){return completeWeek();}
    // Several weeks in one go. Every week saves exactly like a single SIM WEEK,
    // and it stops at the playoffs or when the coach has a decision waiting.
    async function simAhead(weeks){
      if(busy)return;
      const before={...C.table(s)[user]};let done=0;
      for(;done<weeks&&s&&s.phase==='season'&&s.week<=18&&!host?.decision?.(s);done++){
        const next=JSON.parse(JSON.stringify(s));
        C.advance(next,undefined,undefined,host?.developmentRole?.());
        if(!await commit(next,()=>{}))return;
      }
      if(!s)return;
      const after=C.table(s)[user];
      // A decision that came up takes over the screen; a notice would cover it.
      go('hub',host?.decision?.(s)?'':'Simmed '+done+(done===1?' week: ':' weeks: ')+record({w:after.w-before.w,l:after.l-before.l,t:after.t-before.t}));
    }
    function simMenu(){
      top('SIM AHEAD',()=>go('pregame'));
      label(stage(s.week)+'.  SIMMING STOPS AT THE PLAYOFFS.',0,52,480);
      const left=19-s.week;let y=84;
      const option=(text,weeks)=>{btn(text,112,y,256,()=>simAhead(weeks),32);y+=40;};
      if(left>3)option('SIM 3 WEEKS',3);
      if(s.week<10)option('SIM TO WEEK 10',10-s.week);
      option('SIM TO THE PLAYOFFS',left);
    }
    function decision(){
      const d=host?.decision?.(s);
      if(!d){
        top('DILEMMA');
        btn('CONTINUE',384,232,90,home,32);
        return;
      }
      // Laid out like the college decisions (s_create_dilemma): the card's
      // title on top, its text in the native message box, the two answers
      // in the middle of the bottom row with an EFFECT box on each side.
      const title=make('roomtitle',232,8);
      Object.assign(title,{gmltext:d.title,gmlshow_stars:false});
      badge(32,d.credits,true);
      if(d.trade){
        const columns=[['YOU SEND',d.trade.send],['YOU RECEIVE',d.trade.receive]];
        label(d.message,24,49,432,9);
        columns.forEach(([title,assets],i)=>{
          const x=18+226*i;
          frame(title,x,68,218,142);
          let y=85;
          assets.forEach(asset=>{
            label(asset.name,x+6,y,206,8);
            y+=16;
            if(asset.detail){
              label(asset.detail,x+6,y,206,8,gold);
              y+=19;
            }
          });
        });
        d.choices.forEach((choice,i)=>btn(choice,104+i*168,224,104,()=>{
          if(d.answer(i))home();
          else go('hub','OFFER CHANGED. CHECK AND RETRY.');
        },32));
        return;
      }
      // Match the college interview. Put the people above their EFFECT
      // boxes and give the native word wrapper the same full center column.
      const y=d.boxes?136:82;
      const portrait=(p,x)=>Object.assign(playerCard(p,()=>{}),{x,y,gmlactive:false});
      if(d.staff!=null){
        const c=office.staff[d.staff];
        card(32,y,club,c,102-d.staff,c.level,office.morale,()=>{}).gmlactive=false;
      }
      if(d.player)portrait(d.player,d.staff!=null?384:32);
      if(d.backup)portrait(d.backup,384);
      else if(d.teamMorale&&!(d.staff!=null&&d.player))morale(384,y+48);
      const msg=make('messagebox',240,d.boxes?128:100);
      Object.assign(msg,{gmltext:d.message,gmlcolour:root.global.gmlc_background,gmlmsg_width:260,
        gmlactive:false,rbDilemmaBody:244});
      d.choices.forEach((choice,i)=>{
        const short=d.costs[i]>d.credits, side=i?384:32;
        // An embedded league's host may give the effects as the college
        // decisions' EFFECT box rows (d.boxes: icons for CC and morale).
        const rows=d.boxes?.[i];
        if(rows&&rows.length<=2){
          const box=make('smallbox',side,224);
          Object.assign(box,{gmltitle:'EFFECT',gmltext:'',gmlimage:-4,rbEffects:rows,gmlactive:false});
        }else{
          const x=24+i*224;
          frame('EFFECT',x,172,208,46);
          const start=192-Math.round((d.effects[i].length-1)*5.5);
          d.effects[i].forEach((effect,j)=>label(effect,x+4,start+j*11,200,8));
        }
        const left=d.boxes?104+i*182:83+i*224;
        const answer=btn(short?'NEED '+d.costs[i]+' CC':choice,left,224,90,()=>{
          if(d.answer(i))home();
          else go('hub','DECISION NOT SAVED. TRY AGAIN.');
        },32);
        Object.assign(answer,{rbDilemmaButton:true,gmlactive:!short});
      });
    }
    function results(){
      const r=s.pendingResult,g=s.weeks[r.week-1].find(game=>C.has(game,user));
      const rows=C.table(s);
      const panel=division(user>>2,16,184,rows,C.placesFor(rows),1);
      conferenceBox(user>>4,256,32,rows,s.seeds.length?s.seeds:C.seeds(rows));
      const board=nativeResults(office,r,panel,()=>{
        page=r.week-1;view='schedule';render();
      },()=>{
        const player=developmentPlayers()[0];
        if(player)openDevelopment(player);
        else finishResults();
      });
      const scores=(side,total)=>[...(r.quarters?.[side]||['-','-','-','-']),total];
      Object.assign(board,{
        gmlteamnames:[code(g.away),code(g.home)],gmlratings1:r.ratings[0],gmlratings2:r.ratings[1],
        gmlcol1:g.away===user?root.global.gmlc_primary:16777215,gmlcol2:g.home===user?root.global.gmlc_primary:16777215,
        gmlscores1:scores(0,g.a),gmlscores2:scores(1,g.h)});
      if(s.rbMarketResult?.club===user&&s.rbMarketResult.week===r.week)
        label(marketResultText(s.rbMarketResult).toUpperCase(),117,17,247,7,gold);
    }
    function finishResults(){
      return change(n=>{delete n.pendingResult;});
    }
    function developmentPlayers(){
      const role=host?.developmentRole?.();
      return role==null?[]:roster.filter(p=>C.canDevelop(p,role)&&C.developmentPoints(p)>0);
    }
    function openDevelopment(player){
      detail={p:player,from:'results',develop:true};
      go('profile');
    }
    function developmentProfile(){
      const p=detail.p,postgame=detail.from==='results',role=host?.developmentRole?.();
      const points=C.canDevelop(p,role)?C.developmentPoints(p):0;
      const bars=C.abilities(p,C.rating(p));
      const back=()=>{
        if(postgame)return finishResults();
        detail.develop=false;
        render();
      };
      const next=()=>{
        const player=postgame&&developmentPlayers().find(q=>q.id!==p.id);
        return player?openDevelopment(player):back();
      };
      const upgrade=i=>change(n=>C.develop(n,p.id,i,role),()=>{
        detail.p=s.teams[user].find(q=>q.id===p.id);
        render();
      });
      nativeProfile(playerData(),back,null,null,null,{
        points,available:bars.slice(0,4).map((value,i)=>value<bars[i+4]),upgrade,next
      });
      widget(100443).gmltext='AGE: '+p.age;
      widget(100447).gmltext=club.name;
      if(p.college?.school)widget(100436).gmltext=p.college.school.toUpperCase();
    }
    function unitBoxes(y,id=user,showMorale=true){
      if(showMorale)morale(y===176?248:264,y);
      ratings(id).forEach((stars,i)=>{
        const type=i?'defense':'offense';
        Object.assign(make('box_'+type,(y===176?320:336)+72*i,y),{gmltitle:type.toUpperCase(),
          gmlimage_num:stars,gmlimg_colour:root.global['gmlc_'+type]});
      });
    }
    function capMeter(x,y,pay,cap){
      const room=s.rbSalaryCap?(s.rbOffMarket?C.offseasonRoom(s):C.room(s)):cap-pay;
      const title=pay>cap?'OVER CAP BY $'+(pay-cap)+'M':room<cap-pay?
        '$'+pay+'/'+cap+'M   '+(room<0?'SHORT $'+(-room):'FREE $'+room)+'M':'SALARY CAP '+pay+'M / '+cap+'M';
      Object.assign(make('salarycap',x,y),{gmltitle:title,
        gmlpercent:Math.min(100,100*pay/cap),gmlcolour:room<=0?255:root.global.gmlc_primary});
    }
    function continueHub(season,gm,renew,market){
      let syncNotice='';
      if(host&&!host.ready()){
        const synced=host.syncWeek?.();
        if(!synced){host.advance();return close();}
        syncNotice=synced.notice;
      }
      if(gm)return change(n=>host.gm(n),'hub','Your GM ran '+(renew?'contracts and the draft':'the draft'));
      if(season)return C.game(s)?go('pregame',syncNotice):sim();
      if(market){selected=null;return go('market');}
      go(renew?'renew':'draft');
    }
    function hub(){
      top('FRANCHISE');badge(32,office.credits,true);badge(448,'Y'+s.year);
      matchline(s,clubs,stage);
      const rows=C.table(s);
      division(user>>2,24,128,rows,C.placesFor(rows),1);
      fanMeter(248,128,office.fans);
      unitBoxes(176);
      icon('OPTIONS',8,232,openSettings);
      btn('NFL',48,232,42,()=>{conference=user>>4;go('standings');},32);
      // A host may claim the first slot (host.slot(s) = {label, go}); HALL OF
      // FAME then stays one tap away on the Front Office coach card.
      const extra=host&&host.slot?host.slot(s):null,shift=extra?96:0;
      if(extra)btn(extra.label,96,232,90,()=>extra.go(),32);
      btn('FRONT OFFICE',96+shift,232,90,()=>go('office'),32);
      btn('ROSTER',192+shift,232,90,()=>{rosterSource='hub';go('roster');},32);
      if(!extra)btn('HALL OF FAME',288,232,90,()=>go('history'),32);
      const season=s.phase==='season',renew=s.phase==='renew';
      const market=s.rbOffMarket,primetime=season&&root.RBC27FranchiseMatch?.primetime?.(s);
      // An embedded league's contract review waits on its host (Coach mode:
      // the college draft class). Until then CONTINUE moves the host on.
      const waiting=renew&&!market&&host&&!host.ready();
      if(!season)label(waiting?'SEASON OVER':market?'OFFSEASON FREE AGENCY':renew?'CONTRACT REVIEW':'DRAFT ROUND '+C.draftRound(s)+' OF '+C.rounds,0,109,480,8,gold);
      else if(primetime)label(primetime.name,0,109,480,8,gold);
      else if(s.week>18&&!C.game(s))
        label(s.week===19&&s.seeds[user>>4]?.[0]===user?'FIRST-ROUND BYE':'OUT OF PLAYOFFS',0,109,480,8,gold);
      const gm=!season&&!manage();
      const next=btn(season||gm||waiting?'CONTINUE':market?'FREE AGENTS':renew?'CONTRACTS':'DRAFT R'+C.draftRound(s),384,232,90,
        ()=>continueHub(season,gm,renew,market),32);
      next.gmlcontinue_icon=sprite(147);
    }
    // Both entry points commit through the same embedded save owner. Never
    // fall through to the old 1-for-1 exchange if Coach trades are disabled.
    const tradesOn=()=>host&&manage()&&host.trade&&root.RBC27ProTrades?.on();
    function tradeCenter(player){
      const done=(fn,message,stay)=>change(fn,stay?()=>UI.lock(false):player?'roster':'office',message);
      if(!tradesOn()||!host.trade(s,player,done))UI.warn('Trades unavailable');
    }
    function frontOffice(){
      top('FRONT OFFICE');badge(32,office.credits,true);
      const cap=C.ceiling(s),pay=C.payroll(s.phase==='renew'?roster.filter(p=>p.years&&!p.retired):roster);
      capMeter(16,40,pay,cap);
      if(s.rbSalaryCap&&pay>cap)label('CUT OR TRADE TO REDUCE PAYROLL',16,75,208,7,gold);
      morale(232,40);
      const gm=!manage();
      ['STADIUM','TRAINING FACILITIES','REHAB FACILITIES'].forEach((title,i)=>{
        const y=89+i*49,n=office.facilities[i];
        Object.assign(make('facility',16,y),{gmltitle:title,gmlpercent:n,gmlcolour:n<2?255:root.global.gmlc_primary});
        if(gm)return;
        const b=btn(n===10?'MAX':String(n+1),232,y,64,()=>change(t=>C.upgrade(t,'facility',i),'office','Upgraded '+title),32);
        if(n<10)b.gmlimage=sprite(105);else b.gmlactive=false;
      });
      frame('STAFF',304,40,160,179);
      const rings=s.history.filter(g=>g.champ===user).length;
      card(351,50,club,{name:s.coach,face:s.face,rings},100,Math.min(10,2+rings),office.morale,host?.career||(()=>go('history')));
      office.staff.forEach((c,i)=>card(312+i*80,134,club,c,102-i,c.level,office.morale,()=>{
        if(gm)return;
        staffIndex=i;go('staff');
      }));
      icon('HOME',8,232,home);
      // An embedded league's host may add one button here (host.office(s) = {label, go}).
      const extra=host&&host.office?host.office(s):null;
      if(extra)btn(extra.label,396,8,78,()=>extra.go(),28);
      if(gm){label('YOUR GM RUNS THE FRONT OFFICE',88,245,282,8,gold);return;}
      if(!host)btn('INCREASE SALARY CAP',88,232,90,()=>go('increase'),32);
      // Coach mode has TRADES too, so its bottom row holds four narrower buttons.
      const slot=i=>host?[88+i*70,232,66]:[88+i*96,232,90];
      if(!host)btn('INCREASE SALARY CAP',...slot(0),()=>go('increase'),32);
      else{
        if(tradesOn())btn('TRADES',...slot(0),()=>tradeCenter(null),32);
        btn('RAISE CAP',...slot(3),()=>go('increase'),32);
      }
      btn('FREE AGENTS',...slot(1),()=>{
        if(s.phase!=='season'||s.week>18)return UI.warn('Free agency opens in week 1');
        rosterSource='office';selected=null;
        if(R.on(MARKET)||s.market.some(p=>!p.retired&&p.years>0&&C.fits(roster.concat(p),cap)))go('market');
        else go('roster','Choose a player to replace');
      },32);
      btn('STAFF HIRES',...slot(2),()=>{staffIndex=0;go('staff');},32);
      frame('DRAFT PICKS',376,232,96,32);
      const picks=tradesOn()&&root.RBC27ProTrades.picks?.(s,user);
      if(picks){
        const rounds=picks.filter(p=>p.year===s.year).map(p=>p.round);
        label(rounds.length>7?rounds.length+' PICKS':rounds.join(' ')||'NONE',376,245,96);
      }else{
        const used=Math.max(0,C.draftRound(s)-1);
        label(Array.from({length:C.rounds},(_,i)=>i<used?'-':i+1).join(' '),376,245,96);
      }
    }
    function hire(){
      top('STAFF HIRES',()=>go('office'));badge(32,office.credits,true);
      const i=staffIndex,c=office.staff[i],offer=C.candidate(s,i);
      ['OFFENSE','DEFENSE'].forEach((t,j)=>btn(t,144+96*j,43,90,()=>{staffIndex=j;render();},32,i===j?'#b6ad10':null));
      frame('CURRENT',100,91,116,114);frame('AVAILABLE',264,91,116,114);
      const buy=()=>change(n=>C.upgrade(n,'hire',i),'office','Hired '+offer.name);
      card(125,108,club,c,102-i,c.level,office.morale,()=>go('office'));
      if(c.level<10){
        card(289,108,club,offer,102-i,offer.level,office.morale,buy);
        btn('HIRE FOR '+(c.level+2)+' CC',168,232,144,buy,32);
      }else label('MAX RATING',264,140,116);
    }
    function pregame(){
      const game=C.game(s),venue=root.RBC27FranchiseMatch.venue(s),rows=C.table(s);
      top(stage(s.week),()=>go('hub'));
      const pair=[game.away,game.home].map(id=>{
        const [offense,defense]=ratings(id);
        return {...clubs[id],uid:900000+id,...rows[id],record:record(rows[id]),offense,defense};
      });
      const window=root.RBC27FranchiseMatch.primetime?.(s,game);
      const kind=window?window.name:venue.icon?venue.icon.replaceAll('_',' ').toUpperCase():
        (game.away>>2)===(game.home>>2)?'DIVISION GAME':
        venue.away.conference===venue.home.conference?'CONFERENCE GAME':'CROSS-CONFERENCE';
      const widget=prematch(pair,kind,matchOptions,side=>{
        if(side==='ball')matchOptions.ball=(matchOptions.ball+1)%6;
        else matchOptions[side]=(matchOptions[side]+1)%root.RBC27FranchiseUniforms.count(pair[side==='home'?1:0]);
        render();
      },s);
      UI.previewBadge(venue,widget);
      btn('QUICK SIM',280,232,90,sim,32).rbLabel='SIM WEEK';
      if(s.week<18)btn('SIM AHEAD',176,232,90,()=>go('simahead'),32);
      const next=btn('PLAY',384,232,90,play,32);
      next.gmlcontinue_icon=sprite(147);
    }
    function summary(g){
      return code(g.away)+(g.h===null?'  @  ':'  '+g.a+' - '+g.h+'  ')+code(g.home);
    }
    function league(){
      if(s.pendingResult){
        top(stage(page+1)+' RESULTS',()=>go('results'));
        return scheduleBox(s.weeks[page]);
      }
      top('LEAGUE');
      btn('ROSTERS',384,8,90,()=>{leagueBack='standings';go('league_pick');},28);
      // An embedded league's host may add a NEWS button (host.news(s)).
      if(host&&host.news)btn('NEWS',6,8,90,()=>host.news(s),28);
      icon('HOME',8,232,home);
      btn('VIEW',48,232,42,view==='schedule'?()=>go('standings'):cycleView,32);
      tabs();
      btn('SCHEDULE',288,232,90,()=>{goSchedule(s.week-1);},32,view==='schedule'?'#b6ad10':null);
      btn('PLAYOFFS',384,232,90,()=>go('playoffs'),32);
      function goSchedule(i){page=i;view='schedule';render();}
      if(view==='standings'){
        const rows=C.table(s),places=C.placesFor(rows);
        for(let i=0;i<4;i++)division(conference*4+i,24+i%2*224,40+(i>>1)*96,rows,places,mode);
      }else{
        const b=scheduleBox(s.weeks[page]);
        const count=s.weeks.length;
        icon('PREV',0,112,()=>goSchedule((page+count-1)%count));
        icon('NEXT',448,112,()=>goSchedule((page+1)%count));
        if(page>=18){
          const bye=page===18&&s.seeds[user>>4]?.[0]===user;
          const status=b.gmlhighlight>=0?'':bye?'   '+code(user)+' BYE':'   '+code(user)+' OUT';
          label(stage(page+1)+status,0,209,480,8,gold);
        }else if(b.gmlhighlight<0)label(code(user)+' BYE WEEK',0,219,480,8,gold);
      }
    }
    function scheduleBox(games){
      const b=make('schedulebox',32,56);
      const column=fn=>Array.from({length:16},(_,i)=>games[i]?fn(games[i]):'');
      const featured=root.RBC27FranchiseMatch?.primetimeGames?.(s,page+1)||[];
      if(featured.length)label(featured.map(w=>w.code+' '+code(w.game.away)+' @ '+code(w.game.home)).join('   /   '),12,208,456,8,gold);
      Object.assign(b,{rbLogoGames:games,gmlsweek:page+1,gmlbuf:24,gmlhighlight:games.findIndex(g=>C.has(g,user)),
        gmlstr_fix_alf:column(g=>C.has(g,user)?1:0.8).map(n=>n||0),
        gmlstr_fix_a:column(g=>code(g.away)),gmlstr_fix_h:column(g=>code(g.home)),
        gmlstr_fix_vs:column(g=>g.h===null?(page===21||g.neutral?'v':'@'):'-'),gmlstr_scr_a:column(g=>String(g.a??'')),gmlstr_scr_h:column(g=>String(g.h??''))});
      return b;
    }
    function conferenceBox(i,x,y,rows,seeds){
      const ids=seeds[i].concat(rows.filter(r=>(r.id>>4)===i&&!seeds[i].includes(r.id))
        .sort((a,b)=>C.compareRecord(a,b)||b.conf-a.conf||b.diff-a.diff||a.id-b.id).map(r=>r.id));
      Object.assign(make('conference',x,y),{gmltext:i?'NFC':'AFC',gmlplayoff12:false,
        gmlwildcards:3,gmlseedlist:list(ids.map(id=>(id===user?'yel_':'')+clubs[id].name.replace(/^New York /,'NY ').toUpperCase())),
        gmllist_w:list(ids.map(id=>String(rows[id].w))),gmllist_l:list(ids.map(id=>String(rows[id].l))),
        gmllist_t:list(ids.map(id=>String(rows[id].t)))});
    }
    function archive(){
      const hof=view==='history';
      if(!hof&&s.week>18)return nativePlayoffs(s,clubs,()=>go('standings'));
      top(hof?'HALL OF FAME':'PLAYOFF PICTURE',hof?home:()=>go('standings'));
      if(hof){
        const titles=s.history.filter(g=>g.champ===user).length;
        label(s.coach.toUpperCase()+'    '+code(user)+'    TITLES '+titles,0,39,480,8,gold);
        frame('CHAMPIONSHIP HISTORY',64,67,352,141);
        if(!s.history.length)label('NO CHAMPIONS YET',64,134,352);
        const start=pages(s.history.length,7);
        s.history.slice().reverse().slice(start,start+7).forEach((g,i)=>
          label('Y'+g.year+'    '+summary(g)+'    '+code(g.champ),70,81+17*i,340,8,g.champ===user?gold:'white'));
      }else{
        const rows=C.table(s),seeds=s.seeds.length?s.seeds:C.seeds(rows);
        for(const i of [0,1])conferenceBox(i,32+i*224,40,rows,seeds);
      }
    }
    const positions={QB:1,RB:2,TE:3,WR:4,OL:5,DL:6,OLB:7,MLB:7,DB:8,S:9,K:10,P:11};
    function playerCard(p,fn,id=user){
      const stars=view==='draft'?C.rating(p):C.unitRating(s,id,p);
      // A rookie's cost belongs to the current pick, not the prospect.
      const shown=view==='draft'&&s.rbSalaryCap?{...p,salary:C.pickSalary(s)}:p;
      const b=card(0,0,clubs[id],shown,positions[p.pos],stars,p.rbMorale??office.morale,fn);
      if(['roster','league_roster'].includes(view)&&host&&(p.college?.mine||p.college?.coached))b.rbProFooter='ALUM';
      b.rbLabel=p.pos+' '+p.name;
      b.rbRetired=!!p.retired;
      if(view==='renew')b.rbProFooter=p.retired?'RETIRED':'EXPIRED';
      if(view==='draft'&&host?.draftShortlist?.(s,p))b.rbProFooter='TARGET';
      return b;
    }
    function identity(p){
      const last=p.last||p.name.slice(p.name.indexOf(' ')+1);
      return {first:p.name.slice(0,-last.length-1),last,index:C.portrait(p).index};
    }
    // Build short-lived native maps from this slot. The exported profile
    // rounds its map in place and expects lists even for unsigned players.
    function playerData(){
      const {p,id=user,from,statView}=detail,renew=from==='renew';
      const {first,last}=identity(p),{skin,face_x,face_y}=C.portrait(p);
      const [skill,strength,speed,stamina,max_skill,max_strength,max_speed,max_stamina]=
        C.abilities(p,from==='draft'||detail.develop?C.rating(p):C.unitRating(s,id,p));
      const scout=from==='draft'?host?.draftScout?.(s,p):null, hidden=scout&&!scout.report;
      const quote=renew&&!p.retired&&R.on(OFFERS)?C.renewalQuote(s,p.id):null;
      const fields={position:p.pos==='P'?10:positions[p.pos],rb_depth_pos:p.pos,fname:first,lname:last,
        age:p.age,skin,face_x,face_y,face_set:0,teamid:id,skill,strength,speed,stamina,
        max_skill:hidden?skill:max_skill,max_strength:hidden?strength:max_strength,
        max_speed:hidden?speed:max_speed,max_stamina:hidden?stamina:max_stamina,
        salary:quote?.salary??(renew?C.veteranSalary(s,p,3):from==='draft'?C.pickSalary(s):p.salary),
        contract:quote?.years??(renew?3:p.years),
        attitude:p.rbMorale??office.morale,condition:100,resting:0,scouted:1,xp:0,xp_level:1,xp_gain:0,skill_points:0,outtrade_pick:0};
      for(const [prefix,line] of [['stat',p.lastGame],['season',p.seasonStats],['career',p.careerStats]])
        for(const key of ['games','longest','rush_longest',...root.RBC27BoxScore.KEYS])
          fields[prefix+'_'+key]=line?.[key]||0;
      const player=map(fields),empty=list();
      return {gmlplayer_profile:player,gmlroster:list([player]),gmldraftlist:empty,gmltradelist:empty,
        gmlfreeagentlist:empty,gmlfixturelist:empty,gmlstafflist:empty,gmlmyteam_id:id,gmlviewing_hof_players:false,
        gmlqb_mode:false,gmlco_mode:false,gmlintro:0,gmltag_kr_message_done:true,gmlstat_view:statView||1};
    }
    function navigatePlayer(){
      if(!['league_roster','roster'].includes(detail.from))return;
      const team=s.teams[detail.id??user];
      return step=>{
        const i=(team.findIndex(p=>p.id===detail.p.id)+step+team.length)%team.length;
        detail.p=team[i];detail.statView=1;
        detail.backPage=Math.floor(i/root.RBC27RosterPages.size);
        render();
      };
    }
    function stats(){
      nativeStats(playerData(),detail.p,()=>go('profile'),statView=>{
        detail.statView=statView;render();
      },navigatePlayer());
    }
    function edit(){
      const {p,id=user,draft}=detail;
      nativeEdit(draft,clubs[id],()=>go('profile'),()=>{
        page=Math.floor(draft.index/24);view='faces';render();
      },()=>change(n=>C.editPlayer(n,id,p.id,draft.first,draft.last,draft.index),()=>{
        detail.p=s.teams[id].find(q=>q.id===p.id);
        go('profile');
      }));
    }
    function faces(){
      const {draft,id=user}=detail;
      nativeFaces(clubs[id],page,()=>go('edit'),index=>{draft.index=index;go('edit');},
        delta=>{page=(page+delta+4)%4;render();});
    }
    function profile(){
      if(detail.develop)return developmentProfile();
      const {p,from,backPage,out}=detail,id=detail.id??user;
      const back=()=>{view=from;page=backPage;render();};
      const renew=from==='renew',rosterView=from==='roster',league=from==='league_roster';
      const editable=league||rosterView||renew;
      const openEdit=()=>{detail.draft=identity(p);go('edit');};
      const canView=editable||((from==='trade'||from==='market')&&p.careerStats);
      const controller=nativeProfile(playerData(),back,editable&&openEdit,canView&&(()=>go('stats')),navigatePlayer());
      // Retirement follows the NFL offseason decision, not a fixed age.
      widget(100443).gmltext='AGE: '+p.age;
      if(p.retired)widget(100435).gmltext='RETIRED';
      else if(!renew&&!p.years)widget(100435).gmltext='CONTRACT EXPIRED';
      // Use the native value and offer slots for franchise-specific details.
      // Team morale belongs to the user's club, never a prospect or opponent.
      if(editable&&!p.retired){
        if(id===user)widget(100447).gmltext=clubs[id].name;
        else{
          controller.gmlshow_spr_attitude=false;
          widget(100441).gmltext=clubs[id].name;
        }
        const status=widget(100448);
        status.gmlflashtext=false;
        status.gmltcolour=0xffffff;
        status.gmltext=C.lineup(s,id).includes(p)?'STARTER':'RESERVE';
        // In a college dynasty's NFL, a drafted player keeps his school on
        // the card, in the slot the draft board uses for it.
        if(host&&p.college?.school)widget(100436).gmltext=p.college.school.toUpperCase();
      }else{
        controller.gmlshow_spr_condition=controller.gmlshow_spr_attitude=false;
        widget(100436).visible=widget(100441).visible=false;
      }
      if(league)return;
      // Reuse the room's actual action buttons, including the native Pick
      // layer for contracts, trades and the draft. Keep their original sizes.
      const optionButton=(id,title,fn)=>{
        const b=widget(id);
        b.gmlactive=true;b.rbLabel=title;b.gmltext=title.replace(/^(FREE|OFFER|EXTEND|DRAFT &|SIGN &|DRAFT|SIGN) /,'$1\n');
        return action(b,fn);
      };
      const pick=(title,fn)=>{
        root.layer_set_visible(controller.gmllayer_pick,true);
        return optionButton(100409,title,fn);
      };
      if(rosterView){
        // The Pick layer sits directly on top of Trade. Keep development
        // and lineup controls inside the left panel under the rating stars.
        const role=host?.depthRole?.(),starting=C.lineup(s).includes(p);
        const pinned=C.lineupChoices(s).includes(p.id);
        const train=C.canDevelop(p,host?.developmentRole?.())&&C.developmentPoints(p)>0;
        const lineup=C.canSetStarter(s,p,role)&&(!starting||pinned||C.canBench(s,p,role));
        if(train){
          btn('UPGRADE',lineup?32:83,179,90,()=>{
            detail.develop=true;
            render();
          },32);
        }
        if(lineup){
          const bench=starting&&!pinned;
          const button=btn(bench?'BENCH':pinned?'AUTO LINEUP':'START HIM',train?134:83,179,90,
            ()=>change(n=>bench?C.bench(n,p.id,role):C.toggleStarter(n,p.id,role),()=>{
            detail.p=s.teams[user].find(q=>q.id===p.id);
            render();
          }),32);
          if(pinned)button.gmltext='AUTO\nLINEUP';
        }
        const open=type=>{selected=p.id;go(type);};
        if(s.phase==='season'&&s.week<=18&&manage()){
          optionButton(100428,'FREE AGENTS',()=>open('market'));
          if(s.week<=9&&(!host||tradesOn()))
            optionButton(100425,'TRADE',()=>host?tradeCenter(p):open('trade'));
          if(!starting){
            optionButton(100426,'RELEASE',()=>go('release'));
          }
        }
      }else if(renew){
        if(!p.retired&&manage()){
          if(R.on(OFFERS))pick('NEGOTIATE',()=>{
            detail.offer=C.renewalQuote(s,p.id);
            go('negotiate');
          });
          else pick('EXTEND 3 YEARS',()=>change(n=>C.extend(n,p.id),'renew','Extended '+p.name));
        }
      }else if(from==='draft'){
        widget(100441).gmltext='ROUND '+C.draftRound(s)+' OF '+C.rounds;
        if(p.college?.school)widget(100436).gmltext=p.college.school.toUpperCase();
        const scout=host?.draftScout?.(s,p);
        if(scout){
          const status=widget(100441);
          status.visible=true;
          status.gmltext=scout.report?'CEILING '+C.starText(scout.report.ceiling):'UPSIDE UNKNOWN';
        }
        const option=C.draftOption(s,p);
        if(!option)return widget(100436).gmltext='NO ROSTER SPACE';
        if(option.release)widget(100436).gmltext='RELEASE '+(option.release.last||option.release.name.split(' ').at(-1));
        pick(option.release?'DRAFT & RELEASE':'DRAFT PLAYER',
          ()=>change(n=>C.select(n,p.id,option.release?.id??null),'hub','Drafted '+p.name));
      }else if(from==='market'&&(s.rbOffMarket||R.on(MARKET))&&manage()){
        widget(100441).gmltext='FREE AGENT';
        const off=s.rbOffMarket;
        if(off&&(off.round>C.offseasonRounds||off.club!==user))return;
        const pending=off?off.offers.find(o=>o.id===p.id):
          s.rbMarketOffer?.id===p.id&&s.rbMarketOffer.club===user?s.rbMarketOffer:null;
        if(pending)widget(100436).gmltext='OFFER PENDING';
        pick(pending?'VIEW OFFER':'MAKE OFFER',()=>{
          detail.marketOffer=pending||(off?C.offseasonQuote(s,p.id):C.marketQuote(s,p.id,{replacement:out?.id}));
          go('market_offer');
        });
      }else if(from==='market'&&!out){
        widget(100441).gmltext='SIGN TO '+club.name;
        pick('SIGN PLAYER',()=>change(n=>C.sign(n,p.id),'office','Signed '+p.name));
      }else{
        widget(100441).gmltext='REPLACE '+(out.last||out.name.split(' ').at(-1));
        widget(100436).gmltext='CAP CHANGE '+(out.salary-p.salary)+'M';
        if(detail.id!=null)widget(100447).gmltext=clubs[id].name;
        pick(from==='trade'?'OFFER TRADE':'SIGN & RELEASE',()=>change(n=>C.replace(n,out.id,p.id,detail.id),'roster','Added '+p.name));
      }
    }
    function negotiate(){
      const {p,offer}=detail;
      const q=C.renewalQuote(s,p.id,offer.years,offer.salary);
      top('CONTRACT OFFER',()=>go('profile'));
      label(p.name.toUpperCase()+'  '+p.pos+'  '+(host?C.starText(p.ovr):p.ovr+' OVR'),16,40,448,8,gold);
      frame('YOUR OFFER',16,61,218,139);
      frame('AGENT',246,61,218,139);
      const revise=(years,salary)=>{
        detail.offer={years,salary};
        notice='';
        render();
      };
      const control=(title,value,y,less,more)=>{
        label(title,30,y,190,7);
        btn('-',30,y+14,34,less||(()=>{}),24).gmlactive=!!less;
        label(value,68,y+21,114,9);
        btn('+',184,y+14,34,more||(()=>{}),24).gmlactive=!!more;
      };
      control('LENGTH',q.years+' '+(q.years===1?'YEAR':'YEARS'),80,
        q.years>1?()=>revise(q.years-1,q.salary):null,q.years<4?()=>revise(q.years+1,q.salary):null);
      control('ANNUAL SALARY','$'+q.salary+'M',135,
        q.salary>1?()=>revise(q.years,q.salary-1):null,q.salary<q.room?()=>revise(q.years,q.salary+1):null);
      label('PREFERS '+q.preferredYears+' YEARS',256,86,198,7);
      label((q.accepts?'READY TO SIGN':'COUNTER  $'+q.minimum+'M / YEAR'),256,115,198,7,gold);
      label(q.canFit?'$'+q.roomAfter+'M CAP ROOM AFTER':q.roomAfter<0?'OVER SALARY CAP':'ROSTER FULL',256,147,198,6);
      label('STARTERS + PICKS RESERVED',256,172,198,5);
      const takeCounter=!q.accepts&&q.minimum<=q.room;
      if(takeCounter)btn('USE COUNTER',152,232,134,()=>revise(q.years,q.minimum),32);
      const submit=q.canFit&&q.accepts&&manage()&&R.on(OFFERS);
      btn('SIGN EXTENSION',304,232,160,submit?
        ()=>change(n=>C.extend(n,p.id,q),'renew','Extended '+p.name):()=>{},32).gmlactive=submit;
    }
    function marketOffer(){
      const {p,marketOffer:offer}=detail, off=s.rbOffMarket;
      const q=off?C.offseasonQuote(s,p.id,offer):C.marketQuote(s,p.id,offer);
      const pending=s.rbMarketOffer?.club===user?s.rbMarketOffer:null;
      const own=off?off.offers.some(o=>o.id===p.id):pending?.id===p.id;
      const available=own||(off?off.offers.length<C.offseasonOfferLimit:!pending);
      const withdraw=off?C.withdrawOffseasonOffer:C.withdrawMarketOffer;
      const submitOffer=off?C.submitOffseasonOffer:C.submitMarketOffer;
      top('FREE AGENT OFFER',()=>go('profile'));
      label(p.name.toUpperCase()+'  '+p.pos+'  '+(host?C.starText(p.ovr):p.ovr+' OVR'),16,40,448,8,gold);
      frame('YOUR OFFER',16,61,218,139);
      frame('TOP CPU OFFER',246,61,218,139);
      const revise=(years,salary)=>{
        detail.marketOffer={...offer,years,salary};
        render();
      };
      const adjust=(title,value,y,less,more)=>{
        label(title,30,y,190,7);
        btn('-',30,y+14,34,less||(()=>{}),24).gmlactive=!!less;
        label(value,68,y+21,114,9);
        btn('+',184,y+14,34,more||(()=>{}),24).gmlactive=!!more;
      };
      adjust('LENGTH',q.years+' '+(q.years===1?'YEAR':'YEARS'),80,
        q.years>1?()=>revise(q.years-1,q.salary):null,q.years<4?()=>revise(q.years+1,q.salary):null);
      adjust('ANNUAL SALARY','$'+q.salary+'M',135,
        q.salary>1?()=>revise(q.years,q.salary-1):null,q.room>0?()=>revise(q.years,q.salary+1):null);
      const rival=q.rival;
      label(rival?code(rival.club):'NO COMPETING BID',256,78,198,7);
      if(rival)label(rival.years+' YR / $'+rival.salary+'M PER YR',256,94,198,7);
      label(q.salary<q.minimum?'ASKING $'+q.minimum+'M / YR':
        !rival?'MEETS ASK':q.leads?'YOUR OFFER LEADS':q.tied?'CPU WINS TIES':
        q.years===rival.years&&q.salary===rival.salary?'CPU HAS BETTER ROLE FIT':'YOUR OFFER TRAILS',256,115,198,7,gold);
      label(q.canFit?'$'+q.room+'M CAP ROOM AFTER':q.room!=null&&q.room<0?'OVER SALARY CAP':'ROSTER FULL',256,140,198,6);
      label(off?'DECIDES AFTER ROUND '+off.round:!available?'ANOTHER OFFER IS ACTIVE':'DECIDES AFTER THIS WEEK',256,169,198,6);
      if(own)btn('WITHDRAW',148,232,130,()=>change(n=>withdraw(n,p.id),'market',off?'':'Offer withdrawn'),32);
      const submit=available&&q.canFit&&q.salary>=q.minimum&&manage()&&(!!off||R.on(MARKET));
      btn(own?'UPDATE OFFER':'SUBMIT OFFER',304,232,160,submit?
        ()=>change(n=>submitOffer(n,p.id,q),'market',off?'':'Offer submitted'):()=>{},32).gmlactive=submit;
    }
    // Bind the native roster controller and the same ten-card layout
    // used by Dynasty. Opening a card must preserve the source and page.
    function rosterPage(rows,caption,starters){
      const grid=root.RBC27RosterPages;
      page=Math.min(page,Math.max(0,Math.ceil(rows.length/grid.size)-1));
      const text=nativeRoster(rows.length,page,starters?.size,next=>{page=next;render();});
      text.gmldraw_box=false;
      text.gmltext=caption;
      return page*grid.size;
    }
    function players(){
      const out=roster.find(p=>p.id===selected);
      const trade=view==='trade',market=view==='market',draft=view==='draft',renew=view==='renew';
      const off=market?s.rbOffMarket:null;
      const title={trade:'TRADE',market:off?(off.round>C.offseasonRounds?'FREE AGENCY CLOSED':'FREE AGENCY R'+off.round):'FREE AGENTS',draft:'DRAFT R'+C.draftRound(s)+'/'+C.rounds,
        renew:'CONTRACTS',roster:rosterSource==='office'?'REPLACE PLAYER':'ROSTER'}[view];
      top(title,()=>go(off?'hub':market&&!out?'office':trade||market?'roster':view==='roster'&&rosterSource==='office'?'office':'hub'),draft&&!!host?.scoutingBoard);
      const keep=roster.filter(p=>p.years&&!p.retired);
      const cost=C.payroll(renew||s.phase==='renew'&&s.rbSalaryCap?keep:roster),cap=C.ceiling(s);
      const room=s.rbSalaryCap?C.room(s):cap-cost;
      let rows=roster.map(p=>({p}));
      if(renew)rows=rows.filter(({p})=>p.retired||!p.years)
        .sort((a,b)=>Number(!!b.p.retired)-Number(!!a.p.retired));
      if(market)rows=s.market.filter(p=>!p.retired&&p.years>0&&
        (off|| (out?p.pos===out.pos:R.on(MARKET)||C.fits(roster.concat(p),cap)))).map(p=>({p}));
      if(trade)rows=s.teams.flatMap((team,id)=>id===user?[]:team.filter(p=>p.pos===out.pos).map(p=>({p,id}))).sort((a,b)=>b.p.ovr-a.p.ovr);
      if(draft)rows=s.board.filter(p=>C.draftOption(s,p)).map(p=>({p}))
        .sort((a,b)=>Number(!!host?.draftShortlist?.(s,b.p))-Number(!!host?.draftShortlist?.(s,a.p)));
      const own=view==='roster',starters=own?new Set(C.lineup(s)):null;
      if(own&&rosterSource!=='office'){
        leagueRosters(()=>{leagueBack='roster';conference=user>>4;go('league_pick');});
      }
      const retired=renew?rows.filter(({p})=>p.retired).length:0;
      const signedNeeds=[...new Set(C.needs(keep))];
      const contracts=renew&&host?
        (rows.length-retired)+' EXPIRING / $'+room+'M ROOM / '+(signedNeeds.slice(0,4).join(' ')||'DEPTH') :
        retired?retired+' RETIRED   '+(rows.length-retired)+' EXPIRING':'EXPIRING CONTRACTS';
      const grid=root.RBC27RosterPages;
      const start=own||renew?rosterPage(rows,renew?contracts:'PLAYERS '+roster.length+' / '+C.limit,starters):
        pages(rows.length,grid.size);
      badge(32,office.credits,true);
      if(!own&&!renew){
        const needs=[...new Set(C.needs(roster))].slice(0,4).join(' ')||'DEPTH';
        const text=make('text',240,35);
        text.gmldraw_box=false;
        text.gmltext=off?'$'+C.offseasonRoom(s)+'M AVAILABLE   OFFERS '+(off.club===user?off.offers.length:0)+' / '+C.offseasonOfferLimit+(host?'   NEED '+needs:''):
          draft&&s.rbSalaryCap?'PICK $'+C.pickSalary(s)+'M / 4 YRS   $'+room+'M FREE   NEED '+needs:
          '$'+room+'M FREE   '+(draft||host&&market?'NEED '+needs:'PLAYERS '+roster.length+' / '+C.limit);
      }
      if(!rows.length)label(renew?'CONTRACT REVIEW COMPLETE':draft?'NO ROOM FOR A PICK. PASS TO CONTINUE.':'NO PLAYERS AVAILABLE',0,120,480);
      grid.layout(rows.length,start,index=>{
        const {p,id}=rows[index];
        const b=playerCard(p,()=>{
          if(own&&rosterSource==='office'){selected=p.id;go('market');return;}
          detail={from:view,backPage:page,p,id,out};go('profile');
        },id);
        if(own)root.ds_map_set(b.gmlpmap,'backup',starters.has(p)?0:1);
        return b;
      });
      if(renew)btn(R.on(MARKET)?'OPEN FREE AGENCY':'RELEASE REST & START DRAFT',68,232,224,()=>{
        if(rows.some(({p})=>!p.retired))go('confirm');else finishContractReview();
      },32);
      if(off){
        const closed=off.round>C.offseasonRounds;
        if(off.round>1){
          const signed=off.results.filter(r=>r.status==='signed').length;
          const missed=off.results.length-signed;
          label('LAST ROUND   SIGNED '+signed+'   MISSED '+missed+'   CPU SIGNINGS '+off.cpuSignings,12,210,456,7,gold);
        }
        btn(closed?'START DRAFT':'RESOLVE ROUND',300,232,166,closed?
          ()=>change(draftClass):()=>change(C.resolveOffseasonRound,'market'),32);
      }else if(market&&R.on(MARKET)){
        const pending=s.rbMarketOffer, result=s.rbMarketResult;
        if(pending?.club===user){
          const target=s.market.find(p=>p.id===pending.id);
          if(target)label('OFFER PENDING  '+target.name.toUpperCase(),12,214,456,7,gold);
        }else if(result?.club===user){
          label(marketResultText(result).toUpperCase(),12,214,456,7,gold);
        }
      }
      if(!renew)capMeter(48,232,cost,cap);
      if(view==='roster')unitBoxes(232);
      if(draft)btn('PASS PICK',264,232,90,()=>change(n=>C.select(n,null)),32);
      // An embedded league's host may add one button beside it
      // (host.draftButton(s, done) = {label, go}). done(fn, message) commits
      // like change(), then shows the draft if you are still on the clock.
      if(draft&&host?.scoutingBoard)btn('SCOUTING',62,3,82,host.scoutingBoard,26);
      const extra=draft&&host?.draftButton?.(s,(fn,message)=>change(fn,()=>go(s.phase==='draft'?'draft':'hub',message)));
      if(extra)btn(extra.label,358,232,108,extra.go,32);
      if((market||trade)&&out)label('REPLACE '+out.name.toUpperCase(),260,244,214);
      if(market&&!out&&!off)btn('REPLACE PLAYER',300,232,166,()=>go('roster','Choose a player to replace'),32);
    }
    function leagueRoster(){
      const id=viewedTeam,team=clubs[id],players=s.teams[id];
      top(team.name.toUpperCase()+"'S ROSTER",()=>go('league_pick'));
      const start=rosterPage(players,'PLAYERS '+players.length+' / '+C.limit);
      const starters=new Set(C.lineup(s,id));
      root.RBC27RosterPages.layout(players.length,start,index=>{
        const p=players[index];
        const b=playerCard(p,()=>{
          detail={from:'league_roster',backPage:page,p,id};go('profile');
        },id);
        root.ds_map_set(b.gmlpmap,'backup',starters.has(p)?0:1);
        return b;
      });
      unitBoxes(232,id,false);
      btn('TEAMS',48,232,90,()=>go('league_pick'),32);
    }
    switch(view){
      case 'restore':return restore();
      case 'confirm':
        top('CONTRACTS',()=>go('renew'));
        label('RELEASE ALL REMAINING EXPIRED CONTRACTS?',0,92,480);
        btn(R.on(MARKET)?'RELEASE & OPEN MARKET':'RELEASE & START DRAFT',112,139,256,finishContractReview,32);break;
      case 'increase':
        if(host&&!manage())return frontOffice();
        top('SALARY CAP',()=>go('office'));badge(32,office.credits,true);
        label('INCREASE CAP FROM $'+C.ceiling(s)+'M TO $'+(C.ceiling(s)+25)+'M?',0,92,480);
        btn('INCREASE FOR '+(host?100:20)+' CC',112,139,256,()=>change(n=>C.upgrade(n,'cap'),'office','Salary cap increased'),32);break;
      case 'release':
        top('RELEASE PLAYER',()=>go('profile'));
        label('RELEASE '+detail.p.name.toUpperCase()+'?',0,92,480);
        btn('RELEASE RESERVE',128,139,224,()=>change(n=>C.release(n,detail.p.id),'roster','Player released'),32);break;
      case 'pick':case 'league_pick':return picker();
      case 'league_roster':return leagueRoster();
      case 'coach':return setup();
      case 'hub':return hub();
      case 'office':return frontOffice();
      case 'staff':return hire();
      case 'pregame':return pregame();
      case 'simahead':return simMenu();
      case 'results':return results();
      case 'decision':return decision();
      case 'schedule':case 'standings':return league();
      case 'playoffs':case 'history':return archive();
      case 'profile':return profile();
      case 'negotiate':return negotiate();
      case 'stats':return stats();
      case 'edit':return edit();
      case 'faces':return faces();
      case 'market_offer':return marketOffer();
      default:return players();
    }
  }
  // An embedded league's draft tracker (pro-draft.js) sends you from the
  // hub straight to the draft board when you are on the clock.
  function showDraft(){
    if(!host||busy||!s||s.phase!=='draft'||view!=='hub'||!manage()||!UI.active())return false;
    go('draft');return true;
  }
  root.RBC27Franchise={open,openEmbedded,showDecision,showDraft,enabled,club:id=>clubs[id],menuClub,menuColors:()=>menuClub()?s.teamColors:undefined};
})(window);
