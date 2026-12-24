/* Field work uses live intrasquad snaps and the same stat line as a game.
 * Film, combine events and the position battle use the menu rep controls. */
(function(root){
  'use strict';
  const B = root.RBC27CareerBattle, C = root.RBC27Career, H = root.RBC27Journey;
  const clamp = (v,min=0,max=100)=>Math.min(max,Math.max(min,v));
  const average = values=>Math.round(values.reduce((a,b)=>a+b,0)/Math.max(1,values.length));
  const sign = n=>(n>=0?'+':'')+n;
  const grade = points=>points>=95?'A+':points>=85?'A':points>=75?'B':points>=60?'C':points>=45?'D':'F';
  const trustDelta = {'A+':6,A:5,B:3,C:1,D:-2,F:-5};
  // Keep the assignment, target and attribute together. The match adapter
  // calls each play, and the scorecard reads only the trainee's native stats.
  function goal(name,play,focus,stat,target,label){
    return {name,play,focus,stat,target,label};
  }
  const drills = {
    QB:[goal('QUICK GAME','pass','position','comp',3,'Complete 3 passes'),
        goal('MOVE THE CHAINS','pass','awareness','yds',25,'Pass for 25 yards'),
        goal('FINISH THE DRIVE','pass','mental','td',1,'Throw a touchdown'),
        goal('POCKET ESCAPE','pass','agility','rushYds',10,'Scramble for 10 yards')],
    RB:[goal('POWER RUN','run','strength','rushYds',12,'Rush for 12 yards'),
        goal('BREAKAWAY','run','agility','rushYds',25,'Rush for 25 yards'),
        goal('FINISH THE DRIVE','run','position','rushTd',1,'Rush for a touchdown'),
        goal('CHECKDOWN','pass','catching','rec',2,'Catch 2 passes')],
    WR:[goal('ROUTE PRECISION','pass','agility','rec',2,'Catch 2 passes'),
        goal('HANDS TEAM','pass','catching','rec',3,'Catch 3 passes'),
        goal('GO DEEP','pass','speed','yds',30,'Gain 30 receiving yards'),
        goal('CATCH AND RUN','pass','position','yac',8,'8 yards after the catch')],
    TE:[goal('AFTER CONTACT','pass','strength','yac',5,'5 yards after the catch'),
        goal('SEAM ROUTE','pass','speed','yds',20,'Gain 20 receiving yards'),
        goal('HANDS TEAM','pass','catching','rec',3,'Catch 3 passes'),
        goal('FIND THE GAP','pass','awareness','rec',2,'Catch 2 passes')],
    OL:[goal('PASS PROTECTION','pass','position','blocks',2,'Make 2 pass blocks'),
        goal('PULL AND LEAD','run','agility','blocks',2,'Make 2 run blocks'),
        goal('BLITZ PICKUP','pass','awareness','blocks',3,'Make 3 pass blocks'),
        goal('LEVERAGE','run','strength','blocks',3,'Make 3 run blocks')],
    DL:[goal('PASS RUSH','pass','speed','sacks',1,'Sack the quarterback'),
        goal('SHED THE BLOCK','run','strength','tackles',1,'Tackle the runner'),
        goal('GAP DISCIPLINE','run','awareness','tackles',2,'Make 2 tackles'),
        goal('STUNT','pass','agility','stops',2,'Get 2 tackles or sacks')],
    LB:[goal('PURSUIT','run','speed','tackles',2,'Make 2 tackles'),
        goal('WRAP TACKLE','run','strength','tackles',1,'Tackle the runner'),
        goal('READ AND REACT','pass','awareness','stops',1,'Make a tackle or sack'),
        goal('UNDERNEATH ZONE','pass','position','coverage',1,'Break up or pick a pass')],
    DB:[goal('MAN COVERAGE','pass','agility','coverage',1,'Break up or pick a pass'),
        goal('BALL HAWK','pass','position','int',1,'Intercept a pass'),
        goal('RUN SUPPORT','run','strength','tackles',1,'Tackle the runner'),
        goal('ROUTE READ','pass','awareness','tackles',2,'Make 2 tackles')],
    S:[goal('DEEP HALF','pass','speed','coverage',1,'Break up or pick a pass'),
       goal('PLAY RECOGNITION','run','awareness','tackles',2,'Make 2 tackles'),
       goal('OPEN FIELD','run','position','tackles',1,'Tackle the runner'),
       goal('JUMP THE PASS','pass','agility','int',1,'Intercept a pass')],
    K:[goal('FIRST KICK','kick','position','kicks',1,'Make a kick'),
       goal('BACK TO BACK','kick','mental','kicks',2,'Make both kicks'),
       goal('FIELD GOAL UNIT','kick','position','fg',1,'Make a field goal'),
       goal('CLUTCH KICKS','kick','awareness','fg',2,'Make 2 field goals')]
  };
  const drillSnaps=pos=>pos==='K'?2:4;
  const goalUnits={
    rec:'PASSES CAUGHT',comp:'PASSES COMPLETED',yac:'YARDS AFTER CATCH',
    td:'PASSING TD',rushTd:'RUSHING TD',scores:'TOUCHDOWN',sacks:'SACK',
    stops:'TACKLE OR SACK',coverage:'BREAKUP OR INT',int:'INTERCEPTION'
  };
  function liveGoal(session){
    if(!session?.goal||session.event==='camp'||session.event==='spring')return '';
    const {goal,position}=session,{stat,target}=goal;
    const line=root.RBC27CareerStart?.practiceLine?.(session)||session.line;
    const n=B.practiceProgress(goal,line);
    let unit=goalUnits[stat];
    if(stat==='yds')unit=position==='QB'?'PASSING YARDS':'RECEIVING YARDS';
    if(stat==='rushYds')unit=position==='QB'?'SCRAMBLE YARDS':'RUSHING YARDS';
    if(stat==='blocks')unit=(goal.play==='pass'?'PASS ':goal.play==='run'?'RUN ':'')+'BLOCKS';
    if(stat==='stops'&&target>1)unit='TACKLES OR SACKS';
    if(stat==='tackles')unit=target===1?'TACKLE':'TACKLES';
    if(stat==='fg')unit=target===1?'FIELD GOAL':'FIELD GOALS';
    if(stat==='kicks')unit=target===1?'KICK MADE':'KICKS MADE';
    return n+'/'+target+' '+(unit||goal.label.toUpperCase());
  }
  // Options rotate independently on each rep. Each situation specifies
  // the assignment first, including leverage or defensive help.
  const reads = {
    QB:[['Cover 2. Both safeties widen.','Attack the seam','Throw into the flat','Force a fade'],
      ['The corner blitzes. No safety rotates.','Hit the vacated flat','Hold the ball','Run at the corner']],
    RB:[['The guard seals his man inside.','Follow outside hip','Run into the guard','Reverse field'],
      ['The linebacker shoots A. B gap is clear.','Hit B','Wait in A','Retreat']],
    WR:[['Corner plays outside leverage.','Win inside','Drift wider','Stop at the snap'],
      ['Two feet in. Ball coming high near the line.','Tap the toes','Turn upfield first','Jump out past the line']],
    TE:[['Two linebackers split. A safety stays deep.','Sit between them','Run into the safety','Block the corner'],
      ['Run right. You own the edge.','Seal the end','Run a seam','Release to the flat']],
    OL:[['Inside zone. Nose slants toward your gap.','Take the nose','Leave him free','Pull outside'],
      ['Pass set. Rusher threatens outside.','Slide with him','Turn away','Dive at his feet']],
    DL:[['Contain assignment. QB starts to roll out.','Keep outside arm free','Crash down inside','Retreat to the post'],
      ['Guard pulls away. Back follows.','Pursue down the line','Stand upfield','Sprint outside']],
    LB:[['Man on the back. He slips out wide.','Follow the back','Attack the guard','Chase the QB'],
      ['Read the mesh. QB gives the ball.','Track the back','Wait on the QB','Turn your back']],
    DB:[['Man coverage. No safety help.','Stay on top','Gamble on the curl','Take the flat'],
      ['Cover 2 flat. Outside WR runs deep.','Pass him to safety','Chase to end zone','Blitz']],
    S:[['Last defender. Runner in space.','Break down and wrap','Dive early','Go for the strip'],
      ['Deep middle. Post and checkdown are open.','Protect the post','Crash the flat','Chase the QB']],
    K:[['The strong tailwind adds distance.','Ease power','Add power','Aim wide left'],
      ['Wind blowing right.','Aim left','Aim farther right','Ignore the wind']]
  };
  const interviews = [
    ['You missed a check and cost the team six.','Own it and review','Blame the call','Avoid the press'],
    ['The starter goes down. What changes?','Confirm the plan','Skip warmups','Change the offense'],
    ['A teammate is lost on a new call.','Walk through it','Call him out','Tell him to guess'],
    ['How will you work on your weak side?','Daily targeted reps','Avoid it in games','Ignore the film']
  ];
  const tests = [
    ['40 YARD DASH','dash','speed','START'],['BENCH PRESS','rhythm','strength','PRESS'],
    ['VERTICAL JUMP','time','physical','JUMP'],['BROAD JUMP','time','physical','LAUNCH'],
    ['THREE CONE','cut','agility'],['SHORT SHUTTLE','shuttle','agility'],
    ['POSITION TEST','drive','position'],['TEAM INTERVIEW','interview','mental']
  ];
  function measure(id,n){
    return [(5.72-.0147*n).toFixed(2)+' SEC', Math.round(5+.33*n)+' REPS',
      (19+.255*n).toFixed(1)+' IN',Math.round(80+.57*n)+' IN',
      (8.4-.019*n).toFixed(2)+' SEC',(5.3-.014*n).toFixed(2)+' SEC',grade(n),grade(n)][id];
  }
  function status(x){
    const d=x.j.practice||(x.j.practice={});
    if(!Array.isArray(d.history))d.history=[];
    return d;
  }
  function weeklyKey(x){
    return !x.pro && x.j.phase==null ? x.m.gmlyear+':'+x.m.gmlweek : x.key;
  }
  function rotation(x){
    if(x.p && !x.preview && !x.pro){
      const live=root.RBC27CareerWeek?.rotation(x.m);
      if(live)return live;
    }
    // The test sandbox has no roster maps. Its explicitly simulated
    // competition is scaled so the selected player can contest the job.
    const me={overall:root.RBC27CareerBuilder?.grade(x.s)||60,coach:x.m.gmlrelationship_boss,
      trust:root.RBC27CareerSocial?.trust(x.s)};
    const club=x.pro&&!x.preview&&x.pro.club>=0?root.RBC27ProLeague.state()?.teams[x.pro.club]:null;
    if(club)me.overall=x.pro.rating;
    const players=x.pro?.club<0?[]:club?club.filter(p=>p.pos===x.pro.player?.pos&&p.id!==x.pro.player.id).map(p=>({
      name:p.name,year:p.age,bars:p.ovr/10,cpu:p})):Array.from({length:B.starters[x.pos]+1},(_,i)=>({
      name:'CAMP '+x.pos+(i+1),year:20-i%3,bars:clamp(me.overall+(B.starters[x.pos]-i)*4-3,10,98)/10}));
    const k=C.knobs(), depth=B.competition(x.s,k,me,players);
    const plan=B.rotation(x.s,k,depth,weeklyKey(x),!x.s.suspended&&!(x.pro?.club<0),100);
    if(x.pro?.club>=0&&x.pro.player){
      plan.starter=!!x.pro.player.start;plan.reps=0;
      plan.rank=plan.starter?Math.min(plan.slots,plan.rank):Math.max(plan.slots+1,plan.rank);
    }
    return {depth,plan};
  }
  function award(x,type,drill,score,live=false){
    const d=status(x), k=C.knobs(), key=weeklyKey(x), g=grade(score), delta=trustDelta[g];
    const good=score>=75;
    const rec={key:x.key,type,name:drill[0],score,grade:g,delta};
    if(type==='spring'||type==='camp')d[type]=String(x.pro?.year||x.m.gmlyear);
    else if(type==='practice'||type==='drill'){
      d.used=x.key;
      x.s.action={key,id:type==='practice'?'scrimmage':'drill',correct:good,grade:g,gain:good?2:0};
    }
    x.s.form=clamp((Number(x.s.form)||0)+(good?2:score<45?-1:0),-20,20);
    if(type==='film'){
      d.film=x.key;
      x.s.playbook=clamp((x.s.playbook||0)+Math.round(k.crFilmPlaybook*(.3+.7*score/100)));
    }
    if(type==='film' && good){
      rec.focus='awareness';
      rec.gain=root.RBC27CareerBuilder?.train(x.s,'awareness',1)||0;
    }
    if(type!=='film'){
      root.RBC27CareerDevelopment?.earnPractice(x.s,key);
      const boost=root.RBC27CareerSocial?.training(x.s)||0;
      rec.gain=root.RBC27CareerBuilder?.train(x.s,drill[2],(score>=85?2:score>=45?1:0)+boost)||0;
      rec.focus=drill[2];
    }
    const social=root.RBC27CareerSocial;
    if(social?.practice)social.practice(x.s,g,delta);
    else x.m.gmlrelationship_boss=clamp((Number(x.m.gmlrelationship_boss)||50)+delta);
    if(x.p&&!x.preview)root.RBC27CareerBuilder?.sync?.(x.s,x.m,x.p);
    d.history.push(rec);
    d.history=d.history.slice(-12);
    d.last=rec;
    const effect={energy:type==='film'?-k.crFilmEnergy:-k.crPracticeEnergy};
    if(!live && x.p && !x.preview)root.RBC27CareerWeek?.applyNative(x.m,effect);
    return effect;
  }
  function finishTeam(m,session,s){
    const j=s.journey, type=session.event, d=session.drill;
    if(!j||!['practice','drill','spring','camp'].includes(type)||!session.line||!B.practiceComplete(session,session.line))return null;
    if(session.journeyKey!==j.key||session.position!==s.position||type==='drill'&&!d)return null;
    const x={m,s,j,p:session.player,key:j.key,pos:s.position,pro:session.pro};
    if(!eligible(x,type))return null;
    const goal=session.goal,progress=B.practiceProgress(goal,session.line);
    // A completed drill is worth at least a B even if it took one snap.
    // Short drills cannot be compared with a full game's passing yardage.
    const rating=root.RBC27CareerSenior.performance(session.line);
    const points=clamp(Math.round(24+Math.min(progress/goal.target,1)*(d?52:40)+rating*4));
    const name=d?.name||({practice:'TEAM PRACTICE',camp:'FALL CAMP',spring:'SPRING GAME'})[type];
    const effect=award(x,type,[name,null,d?.focus||'position'],points,true);
    Object.assign(status(x).last,{line:root.RBC27CareerSenior.lineText(session.line),snaps:session.snaps,
      target:goal.target,progress,label:goal.label});
    if(x.pro)root.RBC27ProLeague.careerPractice(m,type,points);
    return effect;
  }
  // Validate again on entry so a stored menu callback cannot grant a later
  // week's credit, or apply a sandbox rep to a live player after a teleport.
  function eligible(x,type){
    const d=status(x);
    if(type==='combine')return true;
    if(type==='film')return d.film!==x.key;
    if(x.s.suspended>0||x.pro?.club<0||x.pro?.finished||x.p!=null&&
      (C.get(x.p,'suspended')||C.get(x.p,'injured')||C.get(x.p,'resting')))return false;
    if(x.p && Number(C.get(x.p,'condition'))<=C.knobs().crPracticeEnergy)return false;
    if(type==='battle')return d.battle?.key!==weeklyKey(x);
    if(type==='camp'||type==='spring')return d[type]!==String(x.pro?.year||x.m.gmlyear);
    return d.used!==x.key&&!B.actionUsed(x.s,weeklyKey(x));
  }
  function startTeam(x,type,id){
    if(!['spring','camp','practice','drill'].includes(type)||!C.fullAllowed?.()||C.onlineBusy?.())return false;
    const current=H.context();
    if(!current||current.s!==x.s||current.key!==x.key||current.pos!==x.pos||!eligible(current,type))
      return H.toast('No reps available. Check condition and weekly work.');
    // The disposable preview has no native player, team or scratch roster.
    if(x.preview)return H.open('testSign');
    const drill=type==='drill'&&drills[x.pos]?.[id];
    if(type==='drill'&&!drill)return false;
    const spec=drill?{...drill,id,snaps:drillSnaps(x.pos)}:null;
    if(spec?.play==='kick')spec.spot=[42,39,31,25][id];
    else if(spec?.stat==='td'||spec?.stat==='rushTd')spec.spot=43;
    H.save();
    if(!root.RBC27CareerStart?.startPractice(x.m,type,spec,current.pro,id==='series'))
      return H.toast('Field unavailable. Check your roster and condition.');
    H.close();
    return true;
  }
  let run=null;
  function setRep(r){
    const i=r.scores.length;
    let mode=r.drill[1];
    if(mode==='drive')mode=['read','cut','lead'][i%3];
    if(mode==='dash')mode=i===0?'go':'rhythm';
    r.mode=mode; r.correct=null; r.wait=0; r.elapsed=0;
    r.cue=.75+Math.random()*1.7;
    r.target=mode==='rhythm'?.5:.23+.54*Math.random();
    r.rate=mode==='rhythm'?(r.drill[1]==='dash'?1.25:.84):.57+.03*i;
    r.limit=mode==='interview'?18:mode==='read'?12:mode==='go'?r.cue+1.3:
      mode==='shuttle'||mode==='cut'?2.5:mode==='rhythm'?1/r.rate:3.7;
    r.actions=[r.drill[1]==='dash'&&i?'DRIVE':r.drill[3]||'EXECUTE'];
    r.prompt=mode==='go'?'WAIT FOR GO. REACT AS QUICKLY AS YOU CAN.':
      mode==='rhythm'?'HIT THE CENTER ON EACH REP':'STOP THE BAR AT THE GOLD MARK';
    if(mode==='cut'||mode==='shuttle'){
      r.actions=mode==='cut'?['LEFT','STRAIGHT','RIGHT']:['LEFT','RIGHT'];
      r.correct=mode==='cut'?Math.floor(Math.random()*3):i%2;
      r.prompt='FOLLOW THE CALL. CHOOSE A LANE BEFORE TIME EXPIRES.';
      r.cue=.25+Math.random()*.5;
    }
    if(mode==='read'||mode==='interview'){
      let pos=r.pos, card=B.drill(pos,i+':'+r.key);
      let bank=mode==='interview'?interviews:reads[pos];
      if(mode==='read'&&i%3===2){
        r.prompt=card.prompt;r.actions=card.options;r.correct=card.correct;
      }else{
        const row=bank[i%bank.length], offset=Math.floor(Math.random()*3);
        r.prompt=row[0];r.actions=[0,1,2].map(n=>row[1+(n+offset)%3]);r.correct=(3-offset)%3;
      }
    }
  }
  function start(x,type,drill,id){
    if(!eligible(x,type))return H.toast('Session unavailable this week. Check your condition.');
    if(type==='combine'&&x.j.combine?.[id])return H.toast('That result is already filed.');
    const versus=type==='battle'?rotation(x).depth.best:null;
    if(type==='battle'&&!versus)return H.toast('No rival is challenging for this job.');
    const count=type==='battle'?9:drill[1]==='drive'?6:drill[1]==='interview'?4:
      drill[1]==='rhythm'?8:drill[1]==='read'||type==='film'?3:5;
    run={key:x.key,owner:x.s,pos:x.pos,type,drill,id,count,scores:[],versus};
    run.before={stock:type==='combine'?H.scouting?.(x)?.score:null,playbook:x.s.playbook||0,
      trust:root.RBC27CareerSocial?.trust(x.s)?.coach,condition:x.p!=null?C.get(x.p,'condition'):null};
    setRep(run); H.open('reps');
  }
  function battleResult(scores,opponent,random=Math.random){
    const ours=[],theirs=[];
    for(let i=0;i<3;i++){
      ours.push(average(scores.slice(3*i,3*i+3)));
      theirs.push(clamp(Math.round(46+opponent*.33+(random()-.5)*27)));
    }
    const wins=ours.filter((n,i)=>n>theirs[i]).length;
    return {ours,theirs,wins,won:wins>=2};
  }
  function complete(x,r){
    const score=average(r.scores), type=r.type;
    const lines=[r.drill[0]+'   '+grade(score)+'   '+score+'/100'];
    if(type==='combine'){
      const results=x.j.combine||(x.j.combine={});
      const skill=root.RBC27CareerBuilder?.ratings?.(x.s)?.[r.drill[2]]||root.RBC27CareerBuilder?.grade(x.s)||60;
      const final=Math.round(score*.75+skill*.25);
      if(x.j.combineStart==null)x.j.combineStart=r.before.stock;
      results[r.id]={score:final,mark:measure(r.id,final)};
      x.j.combineGrade=average(Object.values(results).map(e=>e.score));
      lines.push('OFFICIAL RESULT   '+results[r.id].mark+'   '+final+'/100',
        'COMBINE AVERAGE   '+x.j.combineGrade+'   '+Object.keys(results).length+'/8');
    }else{
      award(x,type,r.drill,score);
      const d=status(x);
      lines.push('TRUST '+sign(d.last.delta)+(d.last.focus?'    '+d.last.focus.toUpperCase()+' '+sign(d.last.gain):'    PLAYBOOK '+x.s.playbook));
      if(type==='battle'){
        const b=battleResult(r.scores,r.versus.overall);
        d.battle=Object.assign({key:weeklyKey(x),name:r.versus.name},b);
        lines.push('YOU   '+b.ours.join(' / '),r.versus.name+'   '+b.theirs.join(' / '),
          b.won?'YOU WON THE START':'RIVAL WON THE START');
      }
      if(type==='film'&&d.last.focus)lines.push('PLAYBOOK '+x.s.playbook);
      if(x.pro&&!x.preview){
        root.RBC27ProLeague.careerPractice(x.m,type,score,d.battle?.won);
        x.pro=root.RBC27ProLeague.careerStatus(x.m);
      }
      const p=rotation(x).plan;
      lines.push(role(x,p));
    }
    r.result=lines; H.save();
  }
  function cursor(r){const f=(r.elapsed*r.rate)%2;return f>1?2-f:f;}
  function aim(r){return r.mode==='lead'?clamp(r.target+.18*Math.sin(4*r.elapsed),.08,.92):r.target;}
  function judge(r,index){
    if(index<0)return 0;
    const t=r.elapsed, m=r.mode;
    if(m==='read'||m==='interview')return index===r.correct?100:0;
    if(m==='go'||m==='cut'||m==='shuttle'){
      if(t<r.cue||(m!=='go'&&index!==r.correct))return 0;
      const speed=m==='go'?1:.48;
      return clamp(Math.round(114-(t-r.cue)*speed*83));
    }
    return clamp(Math.round(106-255*Math.abs(cursor(r)-aim(r))));
  }
  function rep(x,r,index){
    if(r.result||r.wait||r!==run||r.owner!==x.s||r.key!==x.key)return;
    const points=judge(r,index);
    r.scores.push(points);
    if(r.scores.length===r.count){complete(x,r);return;}
    r.wait=.72;
    r.feedback=points+' / 100';
    if(index<0)r.feedback='TIME EXPIRED';
    else if(r.mode==='go'&&!points)r.feedback='FALSE START';
    else if(!points&&Number.isInteger(r.correct))r.feedback='READ   '+r.actions[r.correct];
  }
  function label(text,y,size=9){
    const U=root.RBC27UI;
    return '<div style="'+U.at(14,y,452,19)+';text-align:center;font-size:'+U.gp(Math.min(size,440/Math.max(1,text.length)))+'">'+U.esc(text)+'</div>';
  }
  function repView(x){
    const r=run;
    if(!r||r.owner!==x.s||r.key!==x.key)return {title:'PRACTICE',body:'Choose a session from the practice menu.'};
    if(r.result&&H.ui)return resultView(x,r);
    if(r.result)return {title:'SESSION REPORT',extra:r.result.map((t,i)=>label(t,55+i*22)).join('')+H.button('CONTINUE',139,191,202,30,H.back)};
    const U=root.RBC27UI;
    let html=label(r.prompt,61,9);
    html+='<div data-rep-cue style="'+U.at(20,89,440,24)+';text-align:center;font-size:'+U.gp(13)+'"></div>';
    html+='<div class="rbc-ui-bar" style="'+U.at(40,115,400,11)+'"><i data-rep-value style="width:0"></i>'+
      '<span class="rbc-ui-gold" data-rep-target style="position:absolute;top:'+U.gp(-5)+';font-size:'+U.gp(18)+';left:50%"></span></div>';
    const tall=r.mode==='read'||r.mode==='interview';
    r.actions.forEach((v,i)=>{
      const w=438/r.actions.length;
      html+=H.button(v,tall?27:22+i*w,tall?132+i*31:159,tall?426:w-4,tall?28:44,()=>rep(x,r,i));
    });
    // Update the bar in place. Replacing the button DOM on every frame
    // would drop pointer-up events and reset the gamepad's focus.
    function tick(dt){
      if(r!==run||r.result)return true;
      if(r.wait){
        r.wait=Math.max(0,r.wait-dt);
        if(!r.wait){setRep(r);return true;}
      }else{
        r.elapsed+=dt;
        if(r.elapsed>=r.limit){rep(x,r,-1);return true;}
      }
      const el=name=>root.document.querySelector('#rbc-journey [data-rep-'+name+']');
      const bar=el('value'),target=el('target'),cue=el('cue');
      if(!bar||!target||!cue)return false;
      const timing=['time','rhythm','lead'].includes(r.mode);
      bar.style.width=(100*(timing?cursor(r):clamp(1-r.elapsed/r.limit,0,1)))+'%';
      if(timing){target.textContent='|';target.style.left=(aim(r)*100)+'%';}
      cue.textContent=r.wait?r.feedback:timing?'':tall?Math.ceil(r.limit-r.elapsed)+' SEC':
        r.elapsed<r.cue?'SET':r.mode==='go'?'GO':r.actions[r.correct];
      return false;
    }
    const i=Math.min(r.count,r.scores.length+(r.wait?0:1));
    const note=(r.type==='battle'?'POSSESSION '+Math.ceil(i/3)+' OF 3     ':'')+'REP '+i+' / '+r.count+'     AVG '+average(r.scores);
    return {title:r.drill[0],note,extra:html,tick};
  }
  function role(x,p){
    return x.pos+p.rank+' / '+(!p.available?'UNAVAILABLE':p.starter?'STARTER':p.reps?p.reps+' REPS / '+p.reason:'RESERVE / SIM UNLESS NEEDED');
  }
  const item=(label,detail,go,disabled=false)=>({label,detail,go,disabled});
  const link=(name,detail,id)=>item(name,detail,()=>H.open(id));
  function recap(x){
    const r=status(x).last;
    return r?r.name+' / '+r.grade+' / TRUST '+sign(r.delta)+(r.line?' / '+r.line:''):'Practice is optional. A B or better earns backup reps.';
  }
  function team(x,type){
    const d=status(x),played=d[type]===String(x.pro?.year||x.m.gmlyear);
    const label=type==='spring'?'SPRING GAME':'FALL CAMP';
    return {title:label,note:played?recap(x):role(x,rotation(x).plan),items:[
      item(played?'COMPLETE':'PLAY SCRIMMAGE',x.preview?'Choose a test slot for live football':'Live intrasquad game / '+2*C.knobs().crPracticeSnaps+' snaps',
        ()=>startTeam(x,type),played||!eligible(x,type)),
      item(x.preview?'WALKTHROUGH':'TEAM SERIES','Six reps / '+x.pos,
        ()=>x.preview?start(x,type,[label,'drive','position']):startTeam(x,type,'series'),played||!eligible(x,type)),
      link('DEPTH CHART','Check your position and coach feedback','depth'),
      link('WORK LOG','Grades and development','worklog'),
      item('RETURN','Back to calendar',()=>x.j.phase!=null?H.home('offseason'):H.back())
    ]};
  }
  function overview(x){
    const goal=B.practiceGoal(x.pos,weeklyKey(x));
    return {title:'PRACTICE',note:recap(x),items:[
      link('POSITION DRILLS',eligible(x,'drill')?'Choose 1 live session':'No more field work this week','drills'),
      item('TEAM PRACTICE',x.preview?'Sign in a test slot for live practice':goal.label+'   /   '+C.knobs().crPracticeSnaps+' SNAPS MAX',
        ()=>startTeam(x,'practice'),!eligible(x,'practice')),
      link('FILM ROOM','Playbook and awareness','film'),
      link('POSITION BATTLE',role(x,rotation(x).plan),'battle'),
      link('WORK LOG','Your last twelve sessions','worklog')
    ]};
  }
  function canBattle(x,r){
    return !!r.depth.best && r.plan.available && (x.preview || r.depth.warning ||
      Math.abs(r.depth.gap+r.plan.fatigue)<=C.knobs().crBattleMargin+5 ||
      (x.j.offer?.pledge==='POSITION BATTLE'&&!x.j.offer.reviewed));
  }
  function depthView(){
    return {title:'DEPTH CHART',items:[
      link('SCORE DETAILS','','depthscore'),link('POSITION BATTLE','','battle'),
      link('PRACTICE','','practice'),link('PROMISE','','promises'),link('WORK LOG','','worklog')
    ]};
  }
  const scoreView=()=>({title:'COACH FEEDBACK'});
  function battle(x){
    const r=rotation(x), b=status(x).battle, rival=r.depth.best;
    const done=b?.key===weeklyKey(x),go=canBattle(x,r);
    return {title:'POSITION BATTLE',note:done?(b.won?'YOU START':'RIVAL STARTS')+' / '+b.ours.join(' ')+' VS '+b.theirs.join(' '):
      rival?'YOU '+r.depth.me+' VS '+rival.name+' '+rival.score:'No eligible rival for this slot.',items:[
      item('CHALLENGE',!go?'No close competition':done?'Result filed':'Win 2 of 3 possessions',
        ()=>start(x,'battle',['POSITION BATTLE','drive','position']),!go||!eligible(x,'battle')),
      link('COACH FEEDBACK','Read the call, cut, finish each drive','depthscore'),
      link('WORK LOG','A tie goes to your opponent','worklog')
    ]};
  }
  const promise=()=>({title:'SIGNING DAY'});
  function review(x){
    const p=x.j.offer;
    if(!p||p.reviewed||x.j.phase!=null||x.pro||Number(x.m.gmlweek)<2)return;
    const r=rotation(x);
    if(!r.plan.available)return;
    const kept=p.pledge==='IMMEDIATE ROTATION'?r.plan.starter||r.plan.rank===r.plan.slots+1:
      p.pledge==='STARTING CHANCE'?r.plan.starter||r.depth.warning:
      p.pledge==='POSITION BATTLE'?r.plan.starter||!!status(x).battle||canBattle(x,r):true;
    p.reviewed=kept?'KEPT':'BROKEN';
    if(!kept){
      root.RBC27CareerSocial?.breach(x.s,p.pledge);
      x.j.transferInterest=clamp((x.j.transferInterest||0)+30);
      if(x.p&&!x.preview)root.RBC27CareerWeek?.news(x.m,'Staff missed its signing promise. '+p.pledge+'.');
    }
  }
  function combine(x){
    const results=x.j.combine||{};
    return {title:'PRO COMBINE',note:Object.keys(results).length+'/8 FILED / GRADE '+(x.j.combineGrade??'--')+' / 75% REPS + 25% SKILL',
      items:tests.map((row,i)=>item(row[0],results[i]?results[i].mark+' / '+results[i].score+' OF 100':
        ['React and drive four steps','Find the rhythm for eight reps','Time your jump at the line',
          'Plant on the marker','Follow the cone calls','Reverse on the signal',x.pos+' reads and execution',
          'Answer four team questions'][i],()=>start(x,'combine',row,i),!!results[i]))};
  }
  const gold='#ffda78', mint='#74e5bd', muted='#c2badb', red='#ff9a93', ink='var(--j-ink,#211930)', strip='var(--j-strip,#372a50)';
  const button=(a,x,y,w,h,cls='j-tab',label=a.label)=>H.button(label,x,y,w,h,a.disabled?null:a.go,cls);
  const athlete=x=>[x.s.fname,x.s.lname].filter(Boolean).join(' ')||x.pro?.player?.name||
    (x.p!=null?C.get(x.p,'lname'):'')||'YOU';
  function shortName(name){
    const parts=String(name||'').trim().split(/\s+/);
    return name?.length>14?parts[parts.length-1].slice(0,14):name;
  }
  function head(x,q,l,y,n){
    // College rivals have native player maps. For pros the franchise
    // creates deterministic faces from its roster, without changing saves.
    if(!q)return H.ui.portrait(x,l,y,n);
    const face=q.cpu&&root.RBC27FranchiseCore?.portrait?.(q.cpu);
    if(q.id==null&&!face)return H.ui.person?H.ui.person(x,{name:q.name,pos:x.pos},l,y,n):H.ui.text(x.pos,l,y,n,n,9,muted,'center');
    const s=face?{skin:face.skin,faceX:face.face_x,faceY:face.face_y}:{};
    return H.ui.portrait({m:x.m,p:q.id,s,j:{},pos:x.pos,pro:x.pro},l,y,n);
  }
  function availability(x,p){
    if(x.s.suspended>0||x.p!=null&&C.get(x.p,'suspended'))return 'SUSPENDED';
    if(x.p!=null&&C.get(x.p,'injured'))return 'INJURED';
    if(x.p!=null&&C.get(x.p,'resting'))return 'RESTING';
    if(x.pro?.club<0)return 'UNSIGNED';
    if(!p.available)return 'INACTIVE';
    return p.starter?'STARTER':p.reps?'ROTATION':'RESERVE';
  }
  function feedback(x,r){
    const {plan:p,depth:d}=r,part=d.parts||{};
    if(!p.available)return 'Sit out until cleared.';
    if(p.fatigue)return 'Rest before kickoff.';
    if(part.practice<70)return 'Aim for a B in practice.';
    if(part.playbook<75)return 'Study the playbook.';
    return 'Keep producing in games.';
  }
  function gapLine(x,r){
    const {plan:p,depth:d}=r;
    if(x.pro?.club<0)return 'Sign with a team first.';
    if(!p.available)return 'No game reps this week.';
    if(!d.best)return 'Open starting spot.';
    if(status(x).battle?.key===weeklyKey(x))return p.starter?'Won the start this week.':'Rival won this week.';
    if(x.pro)return p.starter?'First unit this week.':'Win a battle to start.';
    const gap=+(d.gap+p.fatigue-C.knobs().crBattleMargin).toFixed(1);
    return gap>0?gap+' pts to start':(-gap)+' pts above cutoff';
  }
  const reason=(x,type)=>!eligible(x,type)?type==='film'?'Film reviewed this week':
    x.s.suspended>0?'Suspended':x.p!=null&&C.get(x.p,'injured')?'Injured':
    x.pro?.club<0?'Sign with a team first':x.pro?.finished?'Season complete':
    x.p!=null&&C.get(x.p,'resting')?'Resting this week':
    x.p!=null&&C.get(x.p,'condition')<=C.knobs().crPracticeEnergy?'Rest to recover':
    type==='battle'?'Battle complete':'Session complete':
    '';
  function costLine(x,type){
    const k=C.knobs(),energy=type==='film'?k.crFilmEnergy:k.crPracticeEnergy;
    return 'NO BLOCKS'+(x.p!=null?'   -'+energy+' CONDITION':'');
  }
  function card(x,r){
    const {text:t,box:b,bar,portrait}=H.ui,p=r.plan;
    const trust=root.RBC27CareerSocial?.trust(x.s)?.coach??r.depth.parts?.coach??50;
    const stats=[['PLAYBOOK',x.s.playbook||0],['HC TRUST',trust]];
    if(x.p!=null)stats.unshift(['CONDITION',C.get(x.p,'condition')??100]);
    let out=b(9,35,168,195,ink)+portrait(x,13,39,46)+t(shortName(athlete(x)),64,40,106,15,9,gold)+
      t(x.pos+p.rank+' '+availability(x,p),64,57,108,15,8,p.available?mint:red);
    stats.forEach(([name,v],i)=>{
      const y=88+i*28;
      out+=t(name,17,y,112,13,8,muted)+t(v,130,y,37,13,8,'#fff','right')+bar(17,y+15,150,6,v);
    });
    return out+t(gapLine(x,r),16,178,154,15,8,gold)+
      t(p.starter?'Full game reps':!p.available?'Unavailable':p.reps?p.reps+' bonus reps':'Sim unless needed',16,197,154,18);
  }
  function workouts(x,v,id){
    const {box:b,text:t,bar}=H.ui,items=v.items,r=rotation(x),d=status(x);
    let out=card(x,r);
    if(id==='practice'){
      out+=t('ON THE FIELD',188,35,140,15,9,gold)+t(costLine(x,'practice'),302,35,166,15,8,muted,'right')+
        button(items[0],186,54,137,32,'j-primary')+button(items[1],328,54,141,32)+
        t(reason(x,'practice')||items[1].detail,187,89,282,16,8,mint)+
        b(185,111,285,48,strip)+button(items[2],190,116,101,37)+
        t(costLine(x,'film'),298,118,166,13,8,gold)+t(reason(x,'film')||'Playbook + awareness',298,135,166,13)+
        button(items[3],186,167,150,30)+H.button('DEPTH CHART',341,167,128,30,()=>H.open('depth'),'j-tab')+
        t(d.last?'LAST   '+d.last.name+'   '+d.last.grade:'B or better can earn game reps.',187,203,282,22,8,muted);
      v.footer=t('One field session a week',154,238,190,28,8,muted)+button(items[4],352,238,117,28,'j-flat');
    }else if(id==='film'){
      out+=t('FILM STUDY',188,42,280,20,12,gold)+t(costLine(x,'film'),188,66,279,16,9,muted)+
        t('Read the assignment. Pick one answer',188,94,279,15)+t('before the play clock expires.',188,109,279,15)+
        t('Three reads build your playbook.',188,134,279,15,8,mint)+t('Earn a B to train awareness.',188,151,279,15,8,mint)+
        t(reason(x,'film'),188,171,279,16,8,red)+button(items[0],187,192,139,35,'j-primary')+
        button(items[1],331,192,138,35,'j-tab','STAFF GRADE');
    }else{
      const done=items[0].label==='COMPLETE';
      out+=t(done?'SESSION COMPLETE':id==='spring'?'SPRING EVALUATION':'PRESEASON',188,42,279,20,11,gold)+
        t(done?recap(x):costLine(x,id),188,66,279,19,8,muted)+
        t(done?'Review your new role and grades.':x.pro?'Score 85 to earn the opening start.':'Get graded on reads and execution.',188,90,279,18,8,mint)+
        button(items[0],187,115,282,30,'j-primary')+t(items[0].detail,188,149,279,15)+
        button(items[1],187,168,136,28)+button(items[2],328,168,141,28)+
        t(x.preview?'Six practice reads and timing reps.':'Team series uses six live snaps.',188,201,279,21,8,muted);
      v.footer=button(items[3],240,238,106,28,'j-flat')+button(items[4],351,238,118,28,'j-tab','CALENDAR');
    }
    return out;
  }
  function drillCards(x,v){
    const {box:b,text:t}=H.ui;
    let out=t(costLine(x,'drill'),11,34,221,17,8,gold)+
      t(reason(x,'drill')||'One session per week',240,34,228,17,8,muted,'right');
    v.items.forEach((a,i)=>{
      const l=10+(i%2)*232,y=55+Math.floor(i/2)*87,d=drills[x.pos][i];
      out+=b(l,y,227,83,ink)+t(a.label,l+8,y+4,211,18,10,gold)+
        t(a.detail,l+8,y+24,210,14)+t('TRAIN',l+8,y+45,109,12,7,muted)+
        t(d.focus.toUpperCase(),l+8,y+58,112,17,9,mint)+
        button(a,l+124,y+44,96,31,'j-tab',a.disabled?'LOCKED':'START');
    });
    v.footer=t(x.preview?'Sign in a test slot for live drills':'Hit your goal or play '+drillSnaps(x.pos)+' snaps',154,238,312,27,8,muted,'right');
    return out;
  }
  // DEPTH CHART: the whole position room with faces, rank badges and scores
  // on the left; where the player stands and what the coach says on the right.
  function roomView(x,v){
    const ui=H.ui,{box:b,text:t,bar}=ui,r=rotation(x),{plan:p,depth:d}=r;
    const rows=d.rivals.slice();
    rows.splice(p.rank-1,0,null);
    const mine=rows.indexOf(null),frame=H.frame(),pages=Math.ceil(rows.length/5);
    const page=Math.min(frame.roomPage??Math.floor(mine/5),pages-1),first=page*5;
    const top=Math.max(1,...rows.map(q=>q?Number(q.score)||0:+(d.me-p.fatigue)));
    let out=b(9,34,296,197,ink)+t(x.pos+' ROOM'+(pages>1?'  '+(page+1)+'/'+pages:''),16,36,137,15,9,gold)+
      t('OVR',222,37,30,13,7,muted,'center')+t('SCORE',255,37,44,13,7,muted,'right');
    rows.slice(first,first+5).forEach((q,i)=>{
      const rank=i+first+1,y=53+i*35,me=!q;
      const starts=rank<=p.slots+(!p.available&&mine<p.slots?1:0);
      const score=q?Number(q.score):+(d.me-p.fatigue).toFixed(1);
      out+=b(12,y,290,33,me?'#225046':i%2?ink:strip)+
        b(15,y+4,25,25,starts?'#dcb057':'#433457')+t(x.pos+rank,15,y+4,25,25,x.pos.length>2?6:7,starts?'#241530':'#fff','center')+
        head(x,q,45,y+1,31)+
        t(shortName(q?q.name:athlete(x)).toUpperCase(),80,y+3,136,14,9,me?gold:'#fff')+
        t(q?(starts?'STARTER':'RESERVE')+(q.age?'   AGE '+q.age:''):'YOU   '+availability(x,p),80,y+17,136,12,7,me?(p.available?mint:red):muted)+
        t(q?q.overall:d.parts?.ability??x.pro?.rating??'--',218,y,36,33,13,gold,'center')+
        t(score,258,y+3,40,13,8,me?gold:'#fff','right')+bar(258,y+20,40,5,score,top,me?mint:'#8a7aa3');
    });
    const trust=root.RBC27CareerSocial?.trust(x.s)||{};
    out+=b(311,34,159,73,ink)+t('YOUR STANDING',318,37,145,13,8,gold)+
      t(p.available?x.pos+p.rank:availability(x,p),318,50,80,24,16,p.starter?mint:gold)+
      t(!p.available?'':p.starter?'STARTER':p.reps?p.reps+' REPS':'RESERVE',396,55,68,14,8,muted,'right')+
      t(gapLine(x,r),318,76,145,12,7,mint);
    out+=t('HC '+(trust.coach??'--')+'  OC '+(trust.coord??'--')+'  TEAM '+(trust.team??'--'),318,90,145,11,7,muted)+
      bar(318,101,145,3,trust.coach??50,100,gold);
    // The head coach says the one thing to work on.
    out+=b(311,111,159,48,ink)+ui.person(x,{name:root.RBC27CareerSocial?.coachName?.(x.s)||'HEAD COACH'},312,114,36,true)+
      ui.bubble(feedback(x,r)+' '+(!p.available?'':p.starter?'Full game reps.':p.reps?p.reps+' reps this week.':'Sim unless needed.'),349,115,118,40,false,undefined,7);
    out+=button(v.items[1],311,164,159,32,'j-primary')+button(v.items[0],311,200,159,31,'j-tab','SCORE DETAILS');
    v.footer=button(v.items[2],157,238,98,28)+button(v.items[3],260,238,106,28,'j-flat','PROMISE')+button(v.items[4],371,238,98,28,'j-flat');
    if(pages>1){
      v.footer=H.button('MORE',153,238,58,28,()=>{frame.roomPage=(page+1)%pages;H.refresh();},'j-tab')+
        button(v.items[2],215,238,87,28)+button(v.items[3],306,238,80,28,'j-flat','PROMISE')+button(v.items[4],390,238,80,28,'j-flat');
    }
    return out;
  }
  function gradeView(x,v){
    const {box:b,text:t,bar}=H.ui,r=rotation(x),p=r.plan;
    let out=b(9,35,264,194,ink)+t('SCORE FACTORS',16,40,135,16,9,gold)+t('WEIGHT',206,40,58,16,8,muted,'right');
    Object.entries(B.weights).forEach(([key,weight],i)=>{
      const n=Math.round(clamp(r.depth.parts?.[key]??50)),y=63+i*23;
      out+=t(key.toUpperCase(),16,y,96,17)+bar(115,y+5,72,7,n)+t(n,191,y,30,17,8,'#fff','right')+t(weight+'%',226,y,39,17,8,muted,'right');
    });
    out+=t('GAMEDAY SCORE',284,36,184,18,9,gold)+t(+(r.depth.me-p.fatigue).toFixed(1),285,58,65,25,15,mint)+
      t('FATIGUE  -'+p.fatigue,352,58,114,25,8,muted)+t(gapLine(x,r),284,88,183,17)+
      t(feedback(x,r),284,107,184,17,8,mint)+t('Last 3 sessions count.',284,132,183,15,8,muted)+
      t('Teammates set 20% of',284,150,183,15,8,muted)+t('your staff grade.',284,166,183,15,8,muted)+
      H.button('PRACTICE',284,191,183,35,()=>H.open('practice'),'j-primary');
    v.footer=t('Late margin of '+C.knobs().crReserveMargin+' opens reserve reps.',152,238,315,27,8,muted,'right');
    return out;
  }
  function challenge(x,v){
    const {box:b,text:t}=H.ui,r=rotation(x),d=r.depth,battle=status(x).battle;
    const done=battle?.key===weeklyKey(x),q=d.best;
    let out=b(10,35,460,103,ink)+head(x,null,24,44,67)+
      t(shortName(athlete(x)),96,51,115,17,10,gold)+t('SCORE '+d.me,96,76,115,18,9,mint)+t('VS',214,66,52,25,15,muted,'center');
    if(q)out+=head(x,q,387,44,67)+t(shortName(q.name),270,51,111,17,10,gold,'right')+t('SCORE '+q.score,270,76,111,18,9,'#fff','right');
    else out+=t('OPEN SPOT',282,59,160,29,11,muted,'center');
    out+=t(done?v.note:'Win two of three possessions for the next start.',18,112,444,21,9,gold,'center')+
      t(!q?'No eligible rival.':!done&&!canBattle(x,r)?'Get within '+(5+C.knobs().crBattleMargin)+' points to challenge.':
        reason(x,'battle')||costLine(x,'battle'),10,144,460,18,9,mint,'center')+
      t('Three reps per drive. Ties go to your rival.',10,164,460,16,8,muted,'center')+
      button(v.items[0],10,190,180,36,'j-primary')+button(v.items[1],195,190,151,36)+button(v.items[2],351,190,119,36);
    return out;
  }
  function promiseView(x){
    const {box:b,text:t,bar}=H.ui,p=x.j.offer,u=p?H.ui.team({...x,pro:null}):H.ui.team(x);
    let out=b(9,35,164,193,ink)+H.ui.logo(u.uid,48,45,84,!p&&!!x.pro)+t(u.name,15,136,152,19,11,gold,'center');
    if(!p)return out+t('No signing promise recorded.',181,97,288,33,9,muted,'center');
    const transfer=p.pledge==='TRANSFER';
    out+=t(p.position+(p.rank||'?')+'   '+p.role,14,162,155,16,8,mint,'center')+
      t('SCHEME FIT  '+p.fit,16,187,150,14,8,muted,'center')+bar(24,207,134,6,p.fit)+
      t(p.pledge,185,37,190,19,10,gold)+t(p.reviewed||'PENDING',375,37,94,19,9,p.reviewed==='BROKEN'?red:mint,'right')+
      t('First start estimate   '+p.eta,185,64,282,16)+t('NIL $'+p.nil+' / wk'+(p.tenure?'   Coach year '+p.tenure:''),185,84,282,16)+
      t(p.veteran?'Top '+p.position+'   '+p.veteran+'   '+p.ovr+' OVR':'No returning starter',185,104,282,16)+
      t(transfer?'Role projected at portal signing.':'Reviewed after your first eligible week.',185,130,282,17,8,muted)+
      t(transfer?'Practice and team performance':'A broken promise costs trust and',185,150,282,16,8,muted)+t(transfer?'determine your playing time.':'raises transfer interest.',185,167,282,16,8,muted)+
      t('TRANSFER INTEREST   '+(x.j.transferInterest||0),185,192,282,16,8,gold)+bar(185,214,279,6,x.j.transferInterest||0);
    return out;
  }
  function worklog(x,v){
    const {box:b,text:t}=H.ui,rows=status(x).history.slice().reverse();
    if(!rows.length)return card(x,rotation(x))+t('No sessions recorded yet.',184,97,281,30,9,muted,'center')+
      H.button('PRACTICE',224,145,209,34,()=>H.open('practice'),'j-primary');
    let out=t('WEEK',15,34,83,14,8,gold)+t('SESSION',107,34,127,14,8,gold)+t('GRADE',243,34,50,14,8,gold)+
      t('TRUST',301,34,47,14,8,gold)+t('TRAINING',354,34,110,14,8,gold);
    rows.forEach((a,i)=>{
      const y=51+i*15;
      out+=b(10,y,460,15,i%2?ink:strip)+t(a.key.replace(/^week:/,''),15,y,84,15,8,muted)+
        t(a.name,107,y,130,15)+t(a.grade+' '+a.score,243,y,51,15,8,a.score>=75?mint:'#fff')+
        t(sign(a.delta),301,y,47,15,8,a.delta<0?red:mint)+t(a.focus?a.focus.toUpperCase()+' '+sign(a.gain):'--',354,y,112,15);
    });
    v.footer=t(rows[0].line||'Latest 12 sessions',154,238,312,27,8,muted,'right');
    return out;
  }
  function combineView(x,v){
    const {box:b,text:t,bar}=H.ui,s=H.scouting(x),results=x.j.combine||{},count=Object.keys(results).length;
    const delta=s.score-(x.j.combineStart??s.score);
    let out=b(9,35,462,37,ink)+t('GRADE  '+(x.j.combineGrade??'--'),17,39,102,15,9,gold)+
      bar(17,58,98,6,x.j.combineGrade||0)+t(count+' / 8 FILED',129,44,103,18)+
      t('STOCK  '+s.score+'  '+sign(delta),242,44,133,18,9,delta<0?red:mint)+t(s.round,378,44,84,18,9,gold,'right');
    v.items.forEach((a,i)=>{
      const l=9+233*(i%2),y=77+39*Math.floor(i/2),mark=results[i];
      out+=b(l,y,228,35,i<2||i>=4&&i<6?strip:ink)+t(a.label,l+6,y+3,143,14,8,mark?mint:'#fff')+
        t(mark?mark.mark:a.detail,l+6,y+18,147,14,8,muted);
      if(mark)out+=t(mark.score+'/100',l+158,y+5,63,24,9,gold,'right');
      else out+=button(a,l+160,y+3,65,29,'j-tab','START');
    });
    v.footer=t('75% reps   25% skill',153,238,182,27,8,muted)+H.button('DRAFT STOCK',344,238,126,28,()=>H.open('scouting'),'j-tab');
    return out;
  }
  function resultView(x,r){
    const {box:b,text:t,bar}=H.ui,d=status(x),n=average(r.scores),mark=x.j.combine?.[r.id];
    let out=b(9,35,146,194,ink)+t(r.drill[0],16,43,132,20,10,gold,'center')+
      t(grade(n),15,71,134,55,36,n>=75?mint:n>=45?gold:red,'center')+
      t(n+' / 100',16,134,132,18,10,'#fff','center')+bar(23,158,117,7,n)+
      t('REP SCORES',16,178,132,15,8,muted,'center')+t(r.scores.join(' '),14,196,136,18,8,'#fff','center');
    if(mark){
      const s=H.scouting(x),delta=s.score-r.before.stock;
      out+=t('OFFICIAL  '+mark.mark,168,43,296,22,13,gold)+t('FINAL SCORE  '+mark.score+'    COMBINE  '+x.j.combineGrade,168,74,296,18)+
        t('DRAFT STOCK   '+r.before.stock+' TO '+s.score+'   '+sign(delta),168,103,296,19,9,delta<0?red:mint)+
        t('PROJECTED  '+s.round,168,133,296,19,9,gold)+t(Object.keys(x.j.combine).length+' of 8 events filed',168,157,296,16,8,muted);
    }else{
      const rec=d.last,trust=root.RBC27CareerSocial?.trust(x.s)?.coach,delta=trust!=null&&r.before.trust!=null?trust-r.before.trust:rec.delta;
      out+=t('HC TRUST   '+sign(delta),168,41,148,17,9,delta<0?red:mint)+
        t(rec.focus?rec.focus.toUpperCase()+'  '+sign(rec.gain):'',316,41,150,17,9,gold)+
        t(r.type==='film'?'PLAYBOOK   '+sign(x.s.playbook-r.before.playbook):role(x,rotation(x).plan),168,68,296,18);
      if(r.type==='battle')out+=t('YOU   '+d.battle.ours.join(' / '),168,96,296,18)+
        t(r.versus.name+'   '+d.battle.theirs.join(' / '),168,118,296,18)+t(d.battle.won?'YOU START':'RIVAL STARTS',168,145,296,20,10,gold);
      else out+=t(feedback(x,rotation(x)),168,104,296,19,9,muted)+
        t(x.p!=null?'CONDITION   '+sign(C.get(x.p,'condition')-r.before.condition):'NO BLOCKS USED',168,137,296,19);
    }
    return {title:'SESSION REPORT',extra:out+H.button('CONTINUE',169,190,299,36,H.back,'j-primary')};
  }
  function fieldReport(x){
    const rec=status(x).last;
    if(!rec?.line)return {title:'SESSION REPORT',body:'No graded snaps this week.'};
    const {box:b,text:t,bar}=H.ui,met=rec.progress>=rec.target;
    const out=b(9,35,146,194,ink)+t(rec.name,16,43,132,20,10,gold,'center')+
      t(rec.grade,15,70,134,55,36,rec.score>=75?mint:rec.score>=45?gold:red,'center')+
      t(rec.score+' / 100',16,134,132,18,10,'#fff','center')+bar(23,158,117,7,rec.score)+
      t(rec.snaps+' LIVE SNAP'+(rec.snaps===1?'':'S'),16,185,132,18,9,muted,'center')+
      t(rec.label,168,42,296,19,10,gold)+
      t((met?'MET':'MISSED')+'   '+rec.progress+' / '+rec.target,168,65,296,17,9,met?mint:red)+
      t(rec.line,168,90,296,17)+
      t('HC TRUST   '+sign(rec.delta),168,118,148,17,9,rec.delta<0?red:mint)+
      t(rec.focus.toUpperCase()+'  '+sign(rec.gain),316,118,150,17,9,gold)+
      t(role(x,rotation(x).plan),168,148,296,18,8,muted)+
      H.button('WORK LOG',168,188,137,33,()=>H.open('worklog'),'j-tab')+
      H.button('CONTINUE',310,188,154,33,H.back,'j-primary');
    return {title:'SESSION REPORT',extra:out};
  }
  function fieldPage(id,model,draw=workouts){
    H.page(id,x=>{
      const v=model(x);
      if(!H.ui)return v;
      const extra=draw(x,v,id);
      return {title:v.title,extra,footer:v.footer,fill:v.fill};
    });
  }
  const api={rotation,gapLine,drills,tests,grade,trustDelta,measure,judge,battleResult,liveGoal,finishTeam,startTeam,review};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(!H||!C||!B)return;
  root.RBC27CareerPractice=api;
  fieldPage('practice',overview);
  H.page('fieldReport',fieldReport);
  fieldPage('drills',x=>({title:x.pos+' DRILLS',note:'One session / up to '+drillSnaps(x.pos)+' snaps',
    items:drills[x.pos].map((d,i)=>item(d.name,d.label,()=>startTeam(x,'drill',i),!eligible(x,'drill')))}),drillCards);
  fieldPage('film',x=>({title:'FILM ROOM',note:'Read the assignment. Pick one answer before time expires.',
    items:[item('STUDY TAPE','Three reads',()=>start(x,'film',['FILM ROOM','read','awareness']),!eligible(x,'film')),
      link('PLAYBOOK '+x.s.playbook,'See how staff grades you','depthscore')]}));
  fieldPage('worklog',()=>({title:'WORK LOG'}),worklog);
  H.page('reps',repView);
  fieldPage('spring',x=>team(x,'spring'));
  fieldPage('camp',x=>team(x,'camp'));
  fieldPage('depth',depthView,roomView);
  fieldPage('depthscore',scoreView,gradeView);
  fieldPage('promises',promise,promiseView);
  fieldPage('battle',battle,challenge);
  fieldPage('combine',combine,combineView);
  H.week('practice',review);
})(typeof window!=='undefined'?window:globalThis);
