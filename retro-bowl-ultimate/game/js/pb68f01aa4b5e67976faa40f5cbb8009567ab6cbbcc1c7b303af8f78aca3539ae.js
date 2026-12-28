/* Career desk. The college save still owns fixtures, scores and rosters.
 * Only the disposable teleport player advances on a synthetic calendar. */
(function(root){
  'use strict';
  const H=root.RBC27Journey,C=root.RBC27Career,B=()=>root.RBC27CareerBuilder;
  if(!H||!C)return;
  const clamp=(n,lo=0,hi=100)=>Math.max(lo,Math.min(hi,n));
  const row=(label,detail,target)=>({label,detail,go:typeof target==='function'?target:()=>H.open(target)});
  const grade=x=>B()?.grade(x.s)||60;
  const name=x=>[x.s.fname||C.get(x.p,'fname'),x.s.lname||C.get(x.p,'lname')].filter(Boolean).join(' ')||'JORDAN HILL';
  const when=x=>x.pro?'NFL '+(x.j.proYear||1)+'  WEEK '+x.pro.week:'YEAR '+x.m.gmlyear+'  WEEK '+x.m.gmlweek;
  const stageNames=['WINTER LIFTS','SPRING PRACTICE','SPRING GAME','SUMMER TRAINING','NIL WEEK','MEDIA DAYS','FALL CAMP'];
  const stages=['work','practice','spring','attributes','nil','media','camp'];
  const narr=['Regain strength after bowl season','Learn the new playbook','Earn reps with the ones','Choose a skill to sharpen','Meet sponsors before camp','Talk to the press','Set the opening depth chart'];
  function news(x,title,detail){
    const log=x.j.covers||(x.j.covers=[]);
    if(log[0]?.title===title&&log[0].when===when(x))return;
    log.unshift({when:when(x),title,detail});
    if(log.length>90)log.length=90;
  }
  H.news=news;
  function desk(x){
    if(x.j.retired||x.pro?.retired)return 'retired';
    if(x.j.phase!=null)return 'offseason';
    // Saves already stuck: the offseason finished (back in school) with the flag still on.
    if(x.j.declaring&&!x.j.testSlot&&C.state(x.m)?.offYear===Number(x.m.gmlyear)){x.j.declaring=false;x.j.filed=false;}
    if(x.j.declaring)return 'draftPrep';
    if(x.pro)return 'pros';
    return Number(x.m.gmlweek)===0?'preseason':'week';
  }
  const {text:t,box,bar,logo,portrait,team,matchup,gold,green,muted,sprite}=H.ui;
  const btn=(label,id,x,y,w,h=28,cls)=>H.button(label,x,y,w,h,id==null?null:typeof id==='function'?id:()=>H.open(id),cls);
  const cash=n=>'$'+Math.round(Number(n)||0).toLocaleString('en-US');
  const year=x=>x.pro?'AGE '+x.pro.age:['FRESHMAN','SOPHOMORE','JUNIOR','SENIOR','GRADUATE'][clamp(x.m.gmlyear-(x.s.enrollmentYear||1),0,4)];
  const rotation=x=>root.RBC27CareerPractice.rotation(x).plan;
  function role(x,p){
    if(x.j.retired)return 'RETIRED';
    if(x.pro?.club<0)return 'FREE AGENT';
    if(x.s.suspended||x.p!=null&&C.get(x.p,'suspended'))return 'SUSPENDED';
    if(x.p!=null&&C.get(x.p,'injured'))return 'INJURED';
    if(!p.available)return 'INACTIVE';
    return x.pos+p.rank+'   '+(p.starter?'STARTER':p.reps?p.reps+' REPS':'RESERVE');
  }
  function nextGame(x,left,y,width){
    const camp=x.j.phase!=null,week=x.pro?x.pro.week:x.m.gmlweek;
    let opp=matchup(x),next=week;
    if(!x.pro&&!x.preview&&!x.setup&&!camp&&week>0&&opp.uid==null){
      for(let w=Math.max(1,week+1);w<=24;w++){
        const candidate=matchup(x,w);
        if(candidate.uid!=null){opp=candidate;next=w;break;}
      }
    }
    const title=camp?'OFFSEASON':x.j.retired?'CAREER COMPLETE':x.pro?.finished?'NFL':week?'WEEK '+week:'PRESEASON';
    const line=camp?stageNames[x.j.phase]:x.j.retired?'LEGACY':(opp.uid!=null?(opp.at?'AT ':'VS '):'')+opp.name;
    return box(left,y,width,43)+(!camp?logo(opp.uid,left+6,y+5,33,!!x.pro):'')+
      t(title+(next>week?'   /   NEXT WK '+next:''),left+46,y+4,width-52,14,8,gold)+t(line.toUpperCase(),left+46,y+17,width-52,22,10);
  }
  function goal(x,p,inbox){
    if(x.j.retired)return 'Review your career and awards';
    if(x.j.declaring)return 'Prepare for the draft';
    if(x.pro?.club<0)return 'Compare free agent offers';
    if(desk(x)==='preseason')return 'Get ready for the season at camp';
    if(!p.available)return 'Check availability in Depth';
    if(inbox.obligation)return inbox.obligation;
    if(!x.pro&&x.s.gpa<C.knob('crGradeSuspend')+.25)return 'Study before the next grade check';
    if(x.pro)return '$'+x.pro.salary+'M / YEAR   '+x.pro.years+' YR LEFT';
    if(x.j.phase!=null)return narr[x.j.phase];
    if(!p.starter&&!p.reps)return 'Practice for a chance at reps';
    return p.reps&&!p.starter?p.reps+' game reps earned':'Ready for game day';
  }
  function playerCard(x,p){
    const profile=B().profile(x.s),club=team(x);
    const color=!x.pro&&root.RBC27TeamMenus?.colorFor?.(club.uid);
    const condition=Math.round(x.p!=null?C.get(x.p,'condition')??100:100);
    const prep=x.pro?Math.round(x.s.playbook||0):Number(x.s.gpa).toFixed(2);
    const tint=color?'rgb('+color.join(',')+')':'var(--j-lift,#49345f)';
    return box(10,35,150,196,'var(--j-ink,#211930)')+box(10,35,150,106,tint)+
      logo(club.uid,17,44,25,!!x.pro)+portrait(x,25,43,98)+
      (root.RBC27CareerLook?.portrait?.(x,106,81,49,'spr_player_edit_co')||'')+
      t('#'+profile.number,117,44,35,16,9,'#fff','right')+
      t(name(x).toUpperCase(),16,143,138,20,12,'#fff','center')+
      t(role(x,p)+'  /  '+(x.pro?.rating??profile.grade)+' OVR',16,164,138,14,8,gold,'center')+
      box(17,183,136,1,'var(--j-rule,#796093)')+
      t('COND '+condition,18,186,65,15,8,condition>=60?green:'#ff977c')+
      t((x.pro?'PB ':'GPA ')+prep,84,186,68,15,8,muted,'right');
  }
  function weekLink(label,id,x,y,w,h,content){
    return H.button(H.ui.cell(content),x,y,w,h,typeof id==='function'?id:()=>H.open(id),'j-quiet',true,{'aria-label':label});
  }
  function weekAction(x,p,opp,next){
    if(next==='week'){
      const label=x.preview?'TEST WEEK':opp.uid==null?'ADVANCE WEEK':
        p.starter?'PLAY GAME':p.reps?'PLAY REPS':'ADVANCE WEEK';
      return {label,go:H.advance,regular:true};
    }
    if(next==='pros'){
      const q=x.pro,actions=H.proWeekActions(x);
      if(actions)return actions.play?{label:x.preview?'TEST GAME':'PLAY GAME',go:actions.play,sim:actions.sim,regular:true}:
        {label:opp.uid==null?'ADVANCE WEEK':'SIM WEEK',go:actions.sim,regular:true};
      return {label:q.finished?'SEASON COMPLETE':q.offers?.length?'REVIEW OFFERS':'PRO FOOTBALL',go:()=>H.open(next)};
    }
    const labels={preseason:'TRAINING CAMP',offseason:'OFFSEASON',draftPrep:'DRAFT PREP',retired:'RETIREMENT'};
    return {label:labels[next],go:()=>H.open(next)};
  }
  // Keep the weekly action beside its role and matchup. The activity rooms
  // still own their costs, eligibility and results.
  H.page('hub',x=>{
    const r=root.RBC27CareerPractice.rotation(x),p=r.plan,inbox=H.inbox(x),next=desk(x);
    if(!x.j.opening||x.j.opening.key!==x.key)x.j.opening=snapshot(x);
    const opp=matchup(x),action=weekAction(x,p,opp,next);
    const inSeason=action.regular;
    const event=next==='offseason'?stageNames[x.j.phase]:next==='retired'?'CAREER COMPLETE':
      next==='draftPrep'?'DRAFT PREPARATION':opp.uid!=null?(opp.at?'AT ':x.pro?'':'VS ')+opp.name:opp.name;
    const starting=inSeason&&p.starter&&p.available;
    const focus=starting?'STARTING THIS WEEK':inSeason?root.RBC27CareerPractice.gapLine(x,r):goal(x,p,inbox);
    const camp=x.pro?.week===1&&x.pro.club>=0&&!x.pro.finished&&!x.j.retired;
    const mark=opp.uid==null?null:opp.uid;
    const opponentRecord=mark!=null&&!x.pro?H.ui.record(mark):'';
    const roleDetail=starting?'COACH TRUST '+H.trust(x).hc:
      inSeason&&r.depth.best?'COMPETITION: '+r.depth.best.name.toUpperCase():role(x,p);
    const messages=inbox.unread?'MESSAGES '+inbox.unread:'MESSAGES';
    const highlights=x.j.recap?'recap':x.j.covers?.length?'news':'legacy';
    const highlight=x.j.recap?'LAST WEEK':highlights==='news'?'HEADLINES':'RECORD';
    const tools=x.preview?'TELEPORT':x.j.testSlot?'TEST TOOLS':null;
    let out=playerCard(x,p)+box(166,35,304,66,'var(--j-ink,#211930)')+
      box(166,35,304,2,gold)+weekLink('VIEW MATCHUP',inSeason?'schedule':next,166,35,304,66,
        t(when(x)+'  /  '+year(x),10,7,233,15,8,gold)+
        t(String(event).toUpperCase(),10,24,mark==null?280:226,25,15)+
        t(opponentRecord?'OPPONENT  '+opponentRecord:'',10,48,225,12,7,muted)+
        logo(mark,248,9,44,!!x.pro)+t('›',281,45,14,13,10,gold,'right'));
    out+=weekLink(camp?'CAMP':'DEPTH',camp?'camp':'depth',166,104,304,36,
        t(focus.toUpperCase(),10,3,273,15,10,gold)+t(roleDetail,10,18,271,13,8,muted)+
        t('›',281,8,14,19,10,gold,'right'))+
      box(176,142,284,1,'var(--j-rule,#796093)');
    const jobs=inbox.sponsorBlocks;
    const planWidth=jobs?102:144, messageWidth=jobs?108:160;
    out+=weekLink('WEEK PLAN','calendar',166,146,planWidth,36,
        t('WEEK PLAN',10,3,planWidth-26,16,9)+t(x.time+' FREE BLOCKS',10,18,planWidth-20,13,7,muted)+
        t('›',planWidth-14,4,12,14,9,gold))+
      weekLink(messages,'messages',166+planWidth,146,messageWidth,36,
        t('MESSAGES',10,3,messageWidth-26,16,9)+t(inbox.unread?inbox.unread+' UNREAD':'INBOX CLEAR',
          10,18,messageWidth-20,13,7,inbox.unread?gold:muted)+t('›',messageWidth-14,4,12,14,9,gold));
    if(jobs)out+=weekLink('JOBS DUE','nil',376,146,94,36,
      t('JOBS DUE',10,3,74,16,8)+t(jobs+' BLOCKS',10,18,74,13,7,gold));
    out+=H.button(action.label,166,186,action.sim?206:304,45,action.go,'rbc-ui-pick j-week-play');
    if(action.sim)out+=H.button('SIM WEEK',378,186,92,45,action.sim,'j-quiet');
    out+=btn(highlight,highlights,13,201,76,29,'j-quiet')+
      btn('SETTINGS','settings',89,201,69,29,'j-quiet');
    if(tools)out+=weekLink(tools,x.preview?H.teleport:'liveTest',2,0,45,28,t('TEST',7,3,32,21,8,gold));
    return {title:'THIS WEEK',extra:out,destinations:true,unread:inbox.unread};
  });
  H.page('football',x=>{
    const r=root.RBC27CareerPractice.rotation(x),p=r.plan,inbox=H.inbox(x);
    const state=H.frame(),section=state.footballSection||'depth';
    const headings=[['DEPTH CHART','depth'],['PRACTICE','practice'],['SCHEDULE','schedule'],['LEAGUE','league']];
    let out=box(10,35,460,30,'var(--j-head,#241934)');
    headings.forEach(([title,id],i)=>{
      const selected=section===id;
      out+=H.button(title,10+115*i,35,115,30,()=>{state.footballSection=id;},'j-quiet j-destination',false,
        selected?{'aria-current':'page'}:undefined);
    });
    let title,detail,status,primary,links;
    if(section==='practice'){
      title='PRACTICE';
      detail='Run a position drill or join the team session.';
      status='PLAYBOOK '+(x.s.playbook||0);
      primary=['FIELD WORK','practice'];
      links=[['POSITION BATTLE','Compete for your starting job','battle'],['FILM ROOM','Learn the playbook','film'],
        ['WEIGHT ROOM','Spend blocks on training','work'],['WORK LOG','Review recent sessions','worklog']];
    }else if(section==='schedule'){
      title='SEASON SCHEDULE';
      detail='Check your opponents and results.';
      primary=['VIEW SCHEDULE','schedule'];
      links=[['OFFSEASON CALENDAR','See the stages between seasons','calendarStages']];
    }else if(section==='league'){
      title=x.pro?'PRO LEAGUE':'COLLEGE LEAGUE';
      detail=x.pro?'Follow the standings and your club.':'Follow the standings and season news.';
      primary=['VIEW LEAGUE','league'];
      links=x.pro?[['CONTRACT','Review your pay and years remaining','contractInfo'],['PRO TEAM','Team screen and season decisions','pros']]:[];
    }else{
      title=role(x,p);
      detail=root.RBC27CareerPractice.gapLine(x,r);
      if(r.depth.best)status='RIVAL  '+r.depth.best.name.toUpperCase();
      primary=['VIEW DEPTH CHART','depth'];
      links=[['COACHES','Talk to your staff','coaches'],['PROMISES','See what the team committed to','promises']];
      if(!x.pro)links.push(['SCOUTING','Check your draft stock','scouting']);
    }
    const club=team(x);
    out+=box(10,73,206,158,'var(--j-ink,#211930)')+
      logo(club.uid,17,81,28,!!x.pro)+t(club.name.toUpperCase(),51,80,155,23,9,gold)+
      t(title,18,112,190,22,13)+H.ui.para(detail,18,138,188,2,8,muted,12)+
      t(status||'',18,167,190,13,7,gold)+
      btn(primary[0],primary[1],17,188,192,35,'rbc-ui-pick');
    if(section==='schedule')out+=nextGame(x,225,75,245);
    links.forEach(([label,description,id],i)=>{
      const y=(section==='schedule'?123:74)+i*39;
      out+=H.rowLink(label,description,()=>H.open(id),225,y,245,38);
    });
    return {title:'FOOTBALL',extra:out,destinations:true,unread:inbox.unread};
  });
  // Only own the resting native hub. Other rooms, live match prompts, news
  // and offseason transactions must complete on their original handlers.
  function available(m){
    const home=root.RBC27Home?.state;
    if(!C.fullAllowed()||!C.signedPlayer(m)||!C.playerSeason(m)||C.onlineBusy()||
       home?.visible||home?.away||m.gmlintro>0||root.room_get_name(C.room())!=='rm_home'||
       root.RBC27FranchiseMatch?.active()||root.RBC27CareerOffseason?.running()||
       root.RBC27CareerWeek?.pending()||root.RBC27CareerStart?.practice()||
       root.GetWithArray(root.YYASSET_REF(0x4f))?.length)return false;
    return !Array.from(document.querySelectorAll('.rbc-ui-screen')).some(n=>n.id!=='rbc-journey'&&n.offsetWidth&&n.offsetHeight);
  }
  let advancing=false;
  // Keep the last Career frame over the native hub until there is a real
  // destination. Yield immediately to a decision, a new room or an overlay.
  function continueFromHub(x){
    const bridge=document.getElementById('rbc-journey');
    const week=x.m.gmlweek,started=Date.now();
    function clear(){
      advancing=false;
      bridge.inert=false;
      if(!H.current())bridge.style.display='none';
    }
    function tick(){
      if(H.current()||!C.fullAllowed()||C.master()!==x.m||root.room_get_name(C.room())!=='rm_home'||
         x.m.gmlweek!==week||root.GetWithArray(root.YYASSET_REF(0x4f))?.length||
         root.RBC27Home?.state.visible||Date.now()-started>2200||
         Array.from(document.querySelectorAll('.rbc-ui-screen')).some(n=>n!==bridge&&n.offsetWidth&&n.offsetHeight)){
        clear();H.returnToHub();return;
      }
      root.requestAnimationFrame(tick);
    }
    advancing=true;
    try{
      H.close();
      bridge.inert=true;
      bridge.style.display='flex';
      root.gml_Script_btn_click_Continue(x.m,x.m);
      root.requestAnimationFrame(tick);
    }catch(e){clear();H.returnToHub();throw e;}
  }
  H.returnToHub=()=>{
    if(!advancing&&!H.current()&&available(C.master()))H.home('hub');
  };
  root.RBC27.hubButtons?.enter('career.playerHub',m=>{
    if(C.signedPlayer(m))root.requestAnimationFrame(H.returnToHub);
  });
  function train(x,focus,cost,pts){
    if(!H.spend(cost))return;
    const gain=B().train(x.s,focus,pts);
    if(!gain)x.j.time+=cost;
    if(x.p)B().sync(x.s,x.m,x.p);
    H.toast(gain?'Training complete.  +'+gain+' attribute points':'Already at your ceiling');
  }
  // WEIGHT ROOM: one card per lift with the rating it moves, a bar with
  // the gain shown ahead of time and its cost in free blocks.
  H.page('work',x=>{
    const r=B().ratings?.(x.s)||{},skills=B().skills?.(x.pos)||[];
    const avg=k=>k.length?Math.round(k.reduce((n,v)=>n+(r[v]||0),0)/k.length):0;
    const lifts=[['LIFT','STRENGTH','strength',r.strength,1,1,'spanner'],['SPEED WORK','SPEED','speed',r.speed,1,1,'star'],
      ['FOOTWORK','AGILITY','agility',r.agility,1,1,'cone'],['CONDITIONING','STAMINA','stamina',r.stamina,1,1,'condition'],
      ['POSITION GROUP',x.pos+' SKILLS','position',avg(skills),2,3,'details']];
    let out=box(10,34,460,22)+t('ONE SESSION A WEEK PER LIFT',18,34,260,22,8,muted)+t(x.time+' FREE BLOCKS',300,34,164,22,8,gold,'right');
    lifts.forEach(([label,stat,id,v,cost,pts,icon],i)=>{
      const l=i<3?10+i*155:10+(i-3)*232,y=i<3?60:146,w=i<3?150:227,h=82;
      const can=x.time>=cost,next=Math.min(99,(v||0)+pts);
      out+=H.button('',l,y,w,h,can?()=>train(x,id,cost,pts):null,can?'j-tab':'rbc-ui-off')+
        H.ui.sprite(icon,l+8,y+8,20)+t(label,l+34,y+6,w-40,13,8,can?'#fff':muted)+t(stat,l+34,y+20,w-40,11,7,gold)+
        t(v||'--',l+8,y+36,40,22,16,'#fff')+t('> '+next,l+48,y+40,60,16,9,green)+
        box(l+8,y+62,w-16,6,'var(--j-well,#160e28)')+box(l+8,y+62,(w-16)*(v||0)/99,6,gold)+box(l+8+(w-16)*(v||0)/99,y+62,(w-16)*pts/99+1,6,green)+
        H.ui.pips(cost,2,l+w-24,y+40,can?gold:'#7a6d8a');
    });
    return {title:'WEIGHT ROOM',extra:out};
  });
  function snapshot(x){
    return {key:x.key,when:when(x),ovr:grade(x),mood:H.mood(x),trust:H.trust(x).hc,money:x.s.money||0};
  }
  H.week('career.recap',x=>{
    const before=x.j.opening;
    if(!before||before.key===x.key||x.j.retired)return;
    const now=snapshot(x),changes=[];
    for(const k of ['ovr','trust','mood','money']){
      const n=now[k]-before[k];
      if(n)changes.push(k.toUpperCase()+' '+(n>0?'+':'')+n);
    }
    x.j.recap={line:'RECAP   '+(changes.slice(0,2).join('   ')||before.when),before,now};
    x.j.opening=now;
  });
  // WEEKLY RECAP: last week's result like a box score, the player's
  // headline, and how rating, trust, mood and money moved.
  H.page('recap',x=>{
    const r=x.j.recap,week=Math.max(1,(x.m.gmlweek||1)-1),last=!x.pro&&!x.preview?matchup(x,week):{uid:null};
    let us=null,them=null;
    if(last.fixture!=null){us=C.get(last.fixture,last.at?'away_score':'home_score');them=C.get(last.fixture,last.at?'home_score':'away_score');}
    const club=team(x),played=us!=null&&us>=0&&them>=0;
    let out=box(10,34,460,58);
    if(played){
      out+=logo(club.uid,18,40,46)+t(us,70,40,60,46,22,us>them?green:'#ff977c','center')+t(us>them?'WIN':us<them?'LOSS':'TIE',180,38,120,16,9,gold,'center')+
        t('WEEK '+week+(last.at?'  /  AWAY':'  /  HOME'),180,56,120,12,7,muted,'center')+t(them,350,40,60,46,22,'#fff','center')+logo(last.uid,416,40,46);
    }else out+=t('LAST WEEK',18,38,200,13,8,gold)+t(r?r.before.when:'Your first week is still ahead.',18,54,440,22,11);
    // The player's own story of the week.
    const head=x.j.covers?.[0];
    out+=box(10,98,180,133)+portrait(x,18,104,60)+t(name(x).toUpperCase(),84,108,102,14,8,gold)+t(role(x,rotation(x)),84,123,102,12,7,muted)+
      H.ui.para(head?.title||'Practice, games and friends move these numbers each week.',18,170,166,4,7,'#fff',12);
    out+=box(196,98,274,133)+t('THIS WEEK',204,101,120,13,8,gold);
    [['OVR','ovr','details'],['COACH TRUST','trust','profile'],['MOOD','mood','morale'],['BANK','money','store']].forEach(([label,k,icon],i)=>{
      const y=118+i*27,a=r?.before[k],b=r?.now[k],n=r?b-a:0,money=k==='money';
      const k$=v=>Math.abs(v)>=10000?'$'+(v/1000).toFixed(1)+'K':cash(v);
      const fmt=v=>v==null?'--':money?k$(v):v;
      out+=H.ui.sprite(icon,204,y+3,16)+t(label,226,y,80,22,8,'#fff')+t(fmt(a),300,y,56,22,8,muted,'right')+t('>',356,y,12,22,8,muted,'center')+
        t(fmt(b),368,y,52,22,8,'#fff','right')+t(r?(n>0?'+':'')+(money?k$(n):n):'',422,y,44,22,7,n<0?'#ff998d':n>0?green:muted,'right');
    });
    return {title:'WEEKLY RECAP',extra:out,footer:btn('PLAYER','player',156,237,96,28,'j-tab')+btn('MOOD','mood',258,237,96,28,'j-tab')+btn('NEWS','news',360,237,110,28,'j-tab')};
  });
  H.advance=function(){
    const x=H.context();
    if(x.j.retired)return H.open('retired');
    if(x.j.phase!=null)return H.open('offseason');
    if(x.pro)return H.open('pros');
    if(x.preview){
      if(++x.m.gmlweek>15){x.m.gmlyear++;x.m.gmlweek=1;x.j.phase=0;}
      H.home('hub');return;
    }
    if(!available(x.m))return H.toast('Finish the current decision first.');
    continueFromHub(x);
  };
  H.page('preseason',x=>{
    const p=rotation(x),club=team(x),d=x.j.practice||{},state=H.frame();
    const sessions=[['FALL CAMP','camp',d.camp===String(x.m.gmlyear)],
      ['PRACTICE','practice',d.used===x.key],['FILM ROOM','film',d.film===x.key]];
    const completed=sessions.filter(a=>a[2]).length;
    let out=box(10,36,221,144)+logo(club.uid,21,46,42)+
      t(String(club.name).toUpperCase(),71,47,151,18,10)+t('YEAR '+x.m.gmlyear,71,67,151,16,8,gold)+
      t(role(x,p),21,94,199,19,10,green)+t('COACH TRUST   '+H.trust(x).hc,21,116,199,17)+
      t('PLAYBOOK      '+(x.s.playbook||0),21,135,199,17)+
      t(completed+' OF 3 SESSIONS COMPLETE',21,154,200,19,8,muted)+
      t('PRESEASON WORK',241,36,226,19,10,gold)+t('Earn trust and compete for reps.',241,56,226,18);
    sessions.forEach(([label,id,done],i)=>{
      out+=btn(label+(done?'   /   DONE':''),done?'worklog':id,240,79+35*i,230,30,done?'j-tab':'');
    });
    out+=btn('DEPTH','depth',10,190,106,37,'j-tab')+btn('BATTLE','battle',122,190,109,37,'j-tab')+
      btn(state.confirm?'START WEEK 1':'FINISH CAMP',()=>{if(!state.confirm)state.confirm=true;else H.advance();},240,190,230,37,'j-primary');
    return {title:'TRAINING CAMP',extra:out,footer:t(state.confirm?'Leave camp and begin the season?':'Sessions cost no time blocks.',153,237,317,28,8,muted,'right')};
  });
  function leagueTable(x){
    if(x.preview)return H.toast('Standings require a signed career save.');
    H.close();
    if(x.pro)root.RBC27ProLeague.open('afc');
    else root.gml_Script_btn_click_League(x.m,x.m);
  }
  function headlines(x){
    if(x.preview||x.pro)return H.open('news');
    H.close();root.RBC27News.open();
  }
  // LEAGUE: your team and the teams on your schedule by record, with the
  // latest headline and every league room as an icon tile.
  H.page('league',x=>{
    const club=team(x),latest=x.j.covers?.[0];
    const mine=H.ui.record(club.uid)||(x.preview?'4-1':'');
    let out=box(10,34,224,197)+logo(club.uid,16,38,34,!!x.pro)+t(String(club.name).toUpperCase(),56,38,172,17,10)+
      t((mine?mine+'   ':'')+when(x),56,55,172,13,8,gold);
    // A table of the teams you play this year, best record first.
    const seen=new Map();
    if(!x.preview&&!x.pro)for(let i=1;i<=24;i++){const a=matchup(x,i);if(a.uid!=null&&!seen.has(a.uid))seen.set(a.uid,a);}
    const rec=uid=>{const r=H.ui.record(uid);if(!r)return [0,0];const [w,l]=r.split('-').map(Number);return [w,l];};
    const rows=[{uid:club.uid,name:club.name,me:true},...seen.values()].map(a=>({...a,r:rec(a.uid)}))
      .sort((a,b)=>(b.r[0]-b.r[1])-(a.r[0]-a.r[1])||b.r[0]-a.r[0]).slice(0,7);
    out+=t('TEAM',16,77,120,11,7,muted)+t('W-L',180,77,46,11,7,muted,'right')+box(14,89,216,1,'var(--j-rule,#796093)');
    if(rows.length<2)out+=H.ui.para(x.pro?'NFL standings live in the league table.':'Standings fill in with a signed career save.',18,100,206,3,8,muted);
    else rows.forEach((a,i)=>{
      const y=92+i*17;
      if(a.me)out+=box(14,y,216,16,'var(--j-sel,#76557c)');
      out+=t(i+1,18,y,12,16,7,gold)+logo(a.uid,32,y+1,14)+t(String(a.name).toUpperCase(),50,y,128,16,7,a.me?gold:'#fff')+t(a.r.join('-'),180,y,46,16,8,'#fff','right');
    });
    out+=t(rows.length>1?'TEAMS ON YOUR SCHEDULE':'',16,229-12,200,10,6,muted);
    // The newest headline, then the rooms.
    out+=box(240,34,230,72)+t('IN THE NEWS',248,37,140,13,8,gold)+t(latest?.when||when(x),330,37,134,13,7,muted,'right')+
      H.ui.para(latest?.title||'The season is under way.',248,54,214,2,9,'#fff',14)+
      btn('NEWS',()=>headlines(x),402,80,62,22,'j-tab');
    const rooms=[['STANDINGS','trophy',x.preview?null:()=>leagueTable(x)],['MEDIA','info',()=>H.open('media')],
      ['NFL','helmet',x.preview?(x.pro?()=>H.open('pros'):null):()=>{H.close();root.RBC27ProLeague.open('afc');}]];
    rooms.forEach(([label,icon,go],i)=>{out+=H.ui.tile(label,icon,240+i*78,112,74,56,go);});
    return {title:'LEAGUE',extra:out,footer:x.preview?t('Sign in a test slot for league standings',151,237,318,26,8,muted,'right'):''};
  });
  // SCHEDULE: the next game on top, the season in two columns of logos and
  // scores, and the seven offseason stages that follow along the bottom.
  const stageIcons=['spanner','details','star','weather','store','info','helmet'];
  const stageShort=['LIFTS','SPRING','SPRING GAME','SUMMER','NIL WEEK','MEDIA','FALL CAMP'];
  function strip(x,left,y,w,now){
    const cw=(w-6*3)/7;
    let out='';
    stageNames.forEach((title,k)=>{
      const l=left+k*(cw+3),on=k===now,done=now>k;
      out+=box(l,y,cw,30,on?'var(--j-sel,#76557c)':done?'var(--j-strip,#372a50)':'var(--j-pane,#281e3c)')+H.ui.sprite(stageIcons[k],l+3,y+3,12)+
        t(done?'OK':k+1,l+cw-16,y+2,13,10,7,on?gold:done?green:muted,'right')+
        t(stageShort[k],l+2,y+17,cw-4,11,7,on?gold:'#fff','center');
    });
    return out;
  }
  H.page('schedule',x=>{
    const opp=matchup(x),now=x.j.phase??-1;
    let out=opp.uid!=null?H.ui.banner(x,10,40,460,40,{label:when(x),opp}):
      box(10,34,460,40)+t(when(x),18,37,220,13,8,gold)+t(String(opp.name).toUpperCase(),18,51,440,20,11);
    if(x.pro)return {title:'NFL SCHEDULE',extra:out+box(10,84,460,108)+t('NFL WEEK '+x.pro.week,18,90,200,16,9,gold)+
      t(x.pro.club<0?'Sign with a club to see the slate.':'Your club plays one game a week through the playoffs.',18,110,440,16,8,muted)+
      btn('PRO FOOTBALL','pros',18,150,214,34,'j-primary')+btn('NFL LEAGUE',x.preview?null:()=>leagueTable(x),248,150,214,34)};
    const list=[];
    if(!x.preview)for(let i=1;i<=24;i++){
      const a=matchup(x,i);
      if(a.uid!=null||i<=14)list.push({week:i,...a});
    }
    const n=Math.max(1,Math.ceil(list.length/2)),h=Math.min(16,Math.floor(102/n));
    out+=x.preview?box(10,82,460,106)+t('Sign in a test slot to see real fixtures.',14,123,452,24,9,muted,'center'):box(10,82,227,106)+box(243,82,227,106);
    list.forEach((a,i)=>{
      const l=i<n?10:243,y=84+i%n*h;
      const us=a.fixture!=null?C.get(a.fixture,a.at?'away_score':'home_score'):null;
      const them=a.fixture!=null?C.get(a.fixture,a.at?'home_score':'away_score'):null;
      const played=a.fixture!=null&&us>=0&&them>=0&&a.week<x.m.gmlweek;
      if(a.week===Math.max(1,x.m.gmlweek))out+=box(l+2,y,223,h,'var(--j-sel,#76557c)');
      out+=t(a.week,l+5,y,17,h,7,gold)+logo(a.uid,l+23,y+1,h-2)+t((a.at?'AT ':'')+a.name,l+25+h,y,150-h,h,7)+
        t(played?(us>them?'W ':us<them?'L ':'T ')+us+'-'+them:'',l+170,y,51,h,7,played?(us>them?green:'#ff977c'):'#fff','right');
    });
    out+=t('AFTER THE SEASON',12,190,150,10,7,muted)+strip(x,10,200,460,now);
    return {title:'SEASON SCHEDULE',extra:out,footer:btn('OFFSEASON','calendarStages',328,237,142,28,'j-tab')};
  });
  H.page('calendarStages',x=>({title:'OFFSEASON CALENDAR',extra:timeline(x,x.j.phase??-1)+
    box(238,35,232,104)+t('AFTER THE SEASON',246,40,216,16,9,gold)+H.ui.para('Seven stages take you from bowl season to the opening depth chart. Sim any stage or play it.',246,60,216,4,8,muted)+
    btn('TRAINING','work',238,146,232,35,'j-primary')+btn('SCHEDULE','schedule',238,187,232,35)}));
  // A vertical stage list with the native icon for each stage.
  function timeline(x,i){
    let out=box(10,35,221,194)+box(23,45,2,176,'var(--j-rule,#796093)');
    stageNames.forEach((title,k)=>{
      const y=39+k*27,on=k===i,done=k<i;
      if(on)out+=box(14,y,213,24,'var(--j-sel,#76557c)');
      out+=box(18,y+7,11,11,on?gold:done?green:'var(--j-off,#59486b)')+H.ui.sprite(stageIcons[k],36,y+4,16)+
        t(title,58,y,128,24,9,on?gold:'#fff')+t(on?'NOW':done?'DONE':'',186,y,36,24,7,on?gold:green,'right');
    });
    return out;
  }
  let returnToCollege;
  H.offseason=(m,next)=>{
    const x=H.context();if(!x||x.preview||x.j.campYear===m.gmlyear)return false;
    returnToCollege=next;x.j.phase=x.j.phase??0;H.save();return H.home('offseason');
  };
  function nextPhase(x,skip){
    const i=x.j.phase;
    if(!skip&&[2,6].includes(i)&&String(x.j.practice?.[stages[i]])!==String(x.m.gmlyear))return H.open(stages[i]);
    if(i===2||i===6)news(x,stageNames[i],skip?'Coach ran the scrimmage.':'A fresh evaluation goes to the staff.');
    if(i<6){x.j.phase++;H.save();return H.refresh();}
    delete x.j.phase;x.j.campYear=x.m.gmlyear;
    H.save();
    if(!x.preview&&returnToCollege){const done=returnToCollege;returnToCollege=null;H.close();done();}
    else H.home('hub');
  }
  H.page('offseason',x=>{
    const i=x.j.phase??0;
    const out=timeline(x,i)+box(238,35,232,64)+t(stageNames[i],247,42,214,19,11,gold)+
      t(narr[i],247,67,214,22)+btn(['LIFT','PRACTICE','PLAY SPRING GAME','TRAIN','VIEW DEALS','INTERVIEW','REPORT TO CAMP'][i],stages[i],238,104,232,34)+
      btn('TRAIN','work',238,144,111,29,'j-tab')+btn('DEPTH','depth',355,144,115,29,'j-tab')+
      btn('SIM STAGE',()=>nextPhase(x,true),238,180,102,32,'j-tab')+
      btn('CONTINUE',()=>nextPhase(x,false),346,180,124,32,'j-primary')+
      t('NEXT   '+(stageNames[i+1]||'SEASON OPENER'),240,214,229,19,8,muted);
    return {title:'OFFSEASON',extra:out};
  });
  H.week('career.season',x=>{
    if(x.j.retired)return;
    if(!x.j.firstGame&&x.s.season?.g){x.j.firstGame=true;news(x,'FIRST COLLEGE GAME',name(x)+' takes the field at '+(C.get(x.m.gmlmyteam,'name')||'home')+'.');}
    if(!x.j.firstTD&&x.s.season?.td){x.j.firstTD=true;news(x,'FIRST TOUCHDOWN','The game ball is coming home.');}
    if(x.s.lastDevelopmentWeek&&x.j.lastMatch!==x.s.lastDevelopmentWeek){
      x.j.lastMatch=x.s.lastDevelopmentWeek;
      const rating=Number(x.s.season?.rating||0)/Math.max(1,x.s.season?.g||1);
      if(rating>=8)news(x,'ON THE WATCH LIST',name(x)+' is averaging '+rating.toFixed(1)+' this season.');
    }
  });
  // LEGACY: the legacy score, the road from high school to the pros, the
  // moments the press wrote about, and the honors still to earn.
  H.page('legacy',x=>{
    const college=x.s.school,pros=x.pro,club=team(x),seasons=x.s.seasons||[],pane=undefined;
    const collegeName=(!x.preview&&C.get(x.m.gmlmyteam,'name'))||(!pros?club.name:'COLLEGE');
    const entries=[
      ['HIGH SCHOOL',x.s.highSchool||'SENIOR YEAR',null,false,true],
      ['COLLEGE',collegeName,typeof college==='number'?college:x.preview?null:x.m.gmlmyteam_id,false,!pros||true],
      ['DRAFT',pros?.entry?.pick?'PICK '+pros.entry.pick:pros?'UNDRAFTED':'AHEAD',pros?.entry?.draftClub,true,!!pros],
      ['PRO',pros?club.name:'AHEAD',pros?.club,true,!!pros]
    ];
    const g=H.legacy?.(x)||{score:0,honors:[]};
    let out=box(10,34,460,22,pane)+H.ui.sprite('hof_s',14,37,16)+t('LEGACY  '+g.score+' / 100',34,34,120,22,9,gold)+
      bar(158,42,220,6,g.score,100,gold)+box(158+220*.75,40,1,10,'#fff')+t(g.score>=75?'INDUCTED':'HOF AT 75',384,34,80,22,7,g.score>=75?green:muted,'right');
    // The player and what they have put up.
    const all=seasons.concat(x.s.season?.g?[x.s.season]:[]);
    const sum=k=>all.reduce((n,a)=>n+(Number(a[k])||0),0);
    out+=box(10,60,128,144,pane)+portrait(x,37,63,74)+t(name(x).toUpperCase(),12,138,124,14,8,gold,'center')+
      t(all.length+' COLLEGE   '+(x.j.proYear||0)+' NFL',12,152,124,12,7,muted,'center');
    [['GP',sum('g')],['YDS',sum('yds')],['TD',sum('td')]].forEach(([k,v],i)=>{
      out+=t(v,14+i*41,166,40,14,9,'#fff','center')+t(k,14+i*41,180,40,10,6,muted,'center');
    });
    out+=t('EARNED '+cash(Math.max(x.j.proEarnings||0,x.j.social?.income||0)),12,190,124,12,7,green,'center');
    // The road: four stops joined by a line, the reached ones lit.
    out+=box(143,60,196,144,pane)+t('CAREER PATH',150,62,120,13,8,gold)+box(162,95,158,2,'var(--j-rule,#796093)');
    entries.forEach(([label,v,uid,pro,reached],i)=>{
      const l=146+i*48,on=reached&&v!=='AHEAD';
      out+=box(l+12,80,24,24,on?'var(--j-lift,#49345f)':'var(--j-well,#160e28)')+(uid!=null&&uid>=0?logo(uid,l+13,81,22,pro):box(l+19,87,10,10,on?gold:'var(--j-off,#59486b)'))+
        t(label==='HIGH SCHOOL'?'HS':label,l,106,48,10,7,on?'#fff':muted,'center')+t(String(v).toUpperCase(),l,116,48,10,6,on?gold:muted,'center');
    });
    // The moments the press wrote about, newest first.
    out+=t('TIMELINE',150,130,120,12,8,gold)+box(155,145,1,55,'var(--j-rule,#796093)');
    const covers=(x.j.covers||[]).slice(0,4);
    if(!covers.length)out+=t('Milestones appear here.',162,150,172,14,7,muted);
    covers.forEach((c,i)=>{
      const y=144+i*14;
      out+=box(152,y+4,7,7,i?'var(--j-off,#59486b)':gold)+t(c.when.replace(/YEAR (\d+)\s+WEEK (\d+)/,'Y$1 W$2'),162,y,46,14,6,muted)+t(c.title,208,y,128,14,6,i?'#fff':gold);
    });
    // Honors: a cup for each earned, a dark medal for each still open.
    out+=box(344,60,126,144,pane)+t('HONORS',351,62,80,13,8,gold)+t(g.honors.filter(h=>h[1]).length+'/'+g.honors.length,420,62,44,13,7,muted,'right');
    g.honors.forEach(([label,ok],i)=>{
      const y=78+i*15.5;
      out+=H.ui.sprite(ok?'cup':'medals',350,y,12)+t(label,366,y,100,13,label.length>14?6:7,ok?gold:muted);
    });
    const records=[['STATS','stats'],['AWARDS',x.pro?'honors':'awards'],['PHOTOS','memories'],['NEWS','news']];
    if(!x.pro)records.push(['HALL','honors']);
    const width=Math.floor(460/records.length);
    records.forEach(([l,id],i)=>{out+=btn(l,id,10+i*width,205,width-4,27,'j-quiet');});
    return {title:'LEGACY',extra:out,footer:btn('SCHEDULE','schedule',153,237,126,28,'j-tab')+
      (pros?btn(x.j.retired?'RETIREMENT':'RETIRE',x.j.retired?'retired':'retire',287,237,183,28):'')};
  });
  // COLLEGE STATS: one bar per season scaled to the best year, the best
  // year marked, career totals underneath.
  H.page('stats',x=>{
    const rows=(x.s.seasons||[]).slice();
    if(x.s.season&&(x.s.season.g||x.s.season.benched))rows.push(x.s.season);
    const yds=rows.map(r=>r.yds||0),best=Math.max(1,...yds),top=yds.indexOf(Math.max(...yds));
    const back=x.pos==='RB';
    let out=box(10,34,460,140)+t('SEASON',18,37,60,12,7,muted)+t(back?'TOTAL YARDS':'YARDS',90,37,90,12,7,muted)+
      t('GP',300,37,30,12,7,muted,'right')+t('W',330,37,26,12,7,muted,'right')+t('TD',360,37,30,12,7,muted,'right')+
      t(back?'REC':'INT',392,37,30,12,7,muted,'right')+t('RTG',426,37,38,12,7,muted,'right');
    if(!rows.length)out+=t('College stats appear after your first game.',18,92,444,24,9,muted,'center');
    rows.slice(0,5).forEach((r,i)=>{
      const y=54+i*24,me=i===top&&rows.length>1;
      out+=t('YEAR '+(i+1),18,y,66,20,8,me?gold:'#fff')+box(90,y+6,200,8,'var(--j-well,#160e28)')+box(90,y+6,200*(r.yds||0)/best,8,me?gold:green)+
        t(back?(r.yds||0)+' = '+(r.rushYds||0)+' RUSH + '+(r.recYds||0)+' CATCH':r.yds||0,90,y+16,200,8,6,muted)+t(r.g||0,300,y,30,20,8,'#fff','right')+t(r.w||0,330,y,26,20,8,'#fff','right')+
        t(r.td||0,360,y,30,20,8,'#fff','right')+t(back?r.rec||0:r.int||0,392,y,30,20,8,'#fff','right')+
        t(((r.rating||0)/Math.max(1,r.g||0)).toFixed(1),426,y,38,20,8,me?gold:'#fff','right');
      if(me)out+=H.ui.sprite('star_b',72,y+4,12);
    });
    const total=k=>rows.reduce((n,r)=>n+Number(r[k]||0),0);
    [['GAMES',total('g')],['WINS',total('w')],['YARDS',total('yds')],['TD',total('td')],back?['RUSH YDS',total('rushYds')]:['INT',total('int')],
      ['RATING',(total('rating')/Math.max(1,total('g'))).toFixed(1)]].forEach(([k,v],i)=>{
      out+=box(10+i*77.5,180,73,51)+t(v,10+i*77.5,186,73,22,13,i===2?gold:'#fff','center')+t(k,10+i*77.5,212,73,12,7,muted,'center');
    });
    return {title:'COLLEGE STATS',extra:out,footer:x.pro?btn('NFL SEASONS','proHistory',166,237,147,28)+btn('NFL STATS','proStats',320,237,150,28):''};
  });
  H.page('proHistory',x=>({title:'NFL SEASONS',body:(x.j.proLog||[]).map(a=>a.summary).join('\n\n')||'Finish an NFL season to see your year in review.'}));
  // NEWSSTAND: the newest story as a front page with the player's photo,
  // the older ones as headlines down the side.
  function frontPage(x,story,others){
    let out=box(10,34,300,197,'#efe9dc')+t('THE SPORTS DESK',18,38,284,22,13,'#241a35','center')+
      box(18,62,284,1,'#241a35')+t(story.when,18,64,140,12,7,'#5b4a66')+t(x.pos+' / '+String(team(x).name).toUpperCase(),150,64,152,12,7,'#5b4a66','right')+
      box(18,77,284,2,'#241a35')+H.ui.para(String(story.title).toUpperCase(),18,84,284,2,12,'#241a35',16)+
      box(18,122,92,92,'#d6cfbf')+portrait(x,22,126,84)+
      H.ui.para(story.detail||name(x),118,124,184,7,8,'#241a35',13);
    return out;
  }
  H.page('news',x=>{
    if(!x.j.covers?.length)news(x,'THE JOURNEY BEGINS',name(x)+'   /   '+x.pos+'   /   '+(x.s.highSchool||x.s.school?.name||'Senior year'));
    const list=x.j.covers,f=H.frame(),pick=Math.min(f.story||0,list.length-1);
    let out=frontPage(x,list[pick])+box(316,34,154,197)+t('HEADLINES',324,37,100,13,8,gold)+t(list.length,424,37,40,13,7,muted,'right');
    const start=Math.max(0,Math.min(pick-1,list.length-5));
    list.slice(start,start+5).forEach((r,i)=>{
      const n=start+i;
      out+=H.button('',320,52+i*35,146,33,()=>{f.story=n;},n===pick?'j-selected':'j-flat')+
        t(r.when.replace(/YEAR (\d+)\s+WEEK (\d+)/,'Y$1 W$2'),326,54+i*35,134,10,6,n===pick?gold:muted)+H.ui.para(r.title,326,64+i*35,136,2,6,'#fff',9);
    });
    return {title:'NEWSSTAND',extra:out,footer:btn('MEDIA','media',258,237,100,28,'j-tab')+btn('LEAGUE','league',364,237,106,28,'j-tab')};
  });
  H.page('cover',x=>{
    const story=x.j.covers?.[x.j.story||0]||{when:when(x),title:'ON THE RISE',detail:name(x)};
    return {title:'THE SPORTS DESK',extra:frontPage(x,story)+box(316,34,154,197)+t('ON THE BEAT',324,37,140,13,8,gold)+
      H.ui.para('Big games, transfers and milestones make the paper.',324,56,140,4,7,muted)+btn('ALL HEADLINES','news',320,190,146,34,'j-primary')};
  });
  const catalog={
    'MY PLAYER':'builder player playerLab identity name appearance physique attributes mental specialties positions switch profiles archetypes traits equipment accessories wardrobe settings',
    'FOOTBALL':'preseason work practice drills film depth depthscore promises battle spring camp worklog',
    'SOCIAL LIFE':'social socialLab storyLab socialEvents family messages snapgram romance textFirst dateIdeas gestures contacts coaches calendar mood',
    'LIFESTYLE':'lifestyle nil marketplace inventory banking media memories',
    'THE LEAGUE':'league schedule offseason scouting mock combine draftPrep draftNight pros contractInfo proStats proGame',
    'LEGACY':'legacy stats awards honors news cover retire retired'
  };
  H.page('teleport',x=>({title:'CAREER TELEPORT',note:'Disposable player   /   '+x.pos+'    '+when(x)+'    No slot writes',items:[
    row('JUMP TO STAGE','High school through retirement','jump'),row('CHANGE POSITION',x.pos+'    Reset test athlete','telePosition'),
    row('CAREER HOME','Play the test week','hub'),row('SOCIAL SCENARIOS','Relationships, deals and events','socialLab'),
    row('REFILL','7 blocks and $150,000',()=>{x.j.time=7;x.s.money+=150000;H.toast('Time and cash added');}),
    ...Object.keys(catalog).concat('MORE SCREENS').map(id=>row(id,'Choose a screen',()=>{x.j.category=id;H.open('directory');})),
    row('EXIT TEST','Return to your game',H.close)]}));
  H.page('directory',x=>{
    const cat=x.j.category,all=Object.values(catalog).join(' ').split(' ');
    const ids=catalog[cat]?.split(' ')||H.ids().filter(id=>!all.includes(id)&&!['directory','teleport','jump','telePosition'].includes(id));
    return {title:cat||'MORE SCREENS',items:ids.filter(id=>H.ids().includes(id)).map(id=>row(id.replace(/([A-Z])/g,' $1').toUpperCase(),'Open test screen',()=>{
      if(['pros','retire','retired','draftNight','contractInfo','proStats'].includes(id)&&!x.pro)H.mockPro(x);
      if(['textFirst','dateIdeas','gestures'].includes(id) && x.s.romance?.status!=='dating')H.mockDate(x);
      if(id==='offseason')x.j.phase=0;
      if(id==='preseason')H.fixture(x.pos,1,0);
      H.open(id);
    }))};
  });
  H.page('telePosition',x=>({title:'TEST POSITION',note:'Choose a fresh three-star prospect',items:root.RBC27CareerSenior.positions.map(pos=>
    row(pos,'New '+pos+' prospect',()=>{H.fixture(pos);H.home('teleport');}))}));
  H.page('jump',x=>{
    function jump(label,id,year=1,week=1,phase=null){
      return row(label,'Test as '+x.pos,()=>{
        const y=H.fixture(x.pos,year,week);
        if(phase!=null)y.j.phase=phase;
        if(year>1){B().train(y.s,'physical',year*6);B().train(y.s,'position',year*5);y.s.clout=clamp(year*21);}
        if(['draftPrep','draftNight','pros','retired'].includes(id))y.s.seasons=[{g:12,w:9,yds:1610,td:16,rating:104,benched:0}];
        if(['pros','retired','draftNight'].includes(id))H.mockPro(y,label);
        H.home('teleport');H.open(id);
      });
    }
    return {title:'JUMP TO STAGE',note:'Choose a fresh test scenario',items:[
      jump('CREATE PLAYER','builder'),row('HIGH SCHOOL','Real senior season in an empty slot','testSlot'),
      row('SIGNING DAY','Sim senior year in an empty slot','testSign'),
      jump('PRESEASON','hub',1,0),...['FRESHMAN','SOPHOMORE','JUNIOR','SENIOR','GRADUATE'].map((v,i)=>jump(v,'hub',i+1)),
      jump('POSITION BATTLE','battle',1,6),...stageNames.map((v,i)=>jump(v,'offseason',2,1,i)),
      jump('COMBINE','draftPrep',4),jump('DRAFT NIGHT','draftNight',4),jump('FREE AGENT','pros',4),
      jump('ROOKIE CAMP','pros',4),jump('VETERAN','pros',4),jump('RETIREMENT','retired',4)]};
  });
})(typeof window!=='undefined'?window:globalThis);
