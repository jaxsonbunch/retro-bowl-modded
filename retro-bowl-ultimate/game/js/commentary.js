/* RBC27 play-by-play commentary: a two man booth over the CFB generic bank
 * (commentary/call, commentary/extra, commentary/spot; see commentary/README.txt
 * and js/commentary-bank.js). The play-by-play voice calls the game, the booth
 * analyst (the long extra analysis takes and call/booth*) answers him, and the
 * fan voices (extra/fans*, extra/pump, ...) are the crowd. It watches the ball
 * and the match and never changes either.
 * Switch: COMMENTARY on the options page; SOUND FX off also silences it. */
(function(root){
'use strict';
if(!root||!root.RBC27||root.__rbc27Commentary) return;
root.__rbc27Commentary=true;
root.RBC27.feature({id:'commentary',area:'audio',name:'Play-by-play commentary',setting:'commentary',online:'both'});

var BANK=(root.RBU_COMMENTARY_BANK&&root.RBU_COMMENTARY_BANK.groups)||{};

/* The bank is one recorded booth. The analyst takes (long answers and the
 * call/booth* files) are played back lower and warmer and the fan takes sit
 * back in the stands, so the game has the two-announcer booth two voices
 * instead of one. */
var ANALYST={};
[
'extra/badHit','extra/badLob','extra/badOT','extra/badPass','extra/badRain','extra/badSnow',
'extra/beatBlitz','extra/bigSack','extra/bigYac','extra/blitzSack','extra/blowQ3','extra/broken',
'extra/closeQ3','extra/crossYac','extra/deepFourth','extra/doubleOT','extra/dragYac','extra/earlySack',
'extra/earlyTwo','extra/endDrop','extra/fourthOne','extra/hitch','extra/hitchYAC','extra/hotBack',
'extra/kickFumble','extra/kickScore','extra/lastFG','extra/lastFumble','extra/lastMiss','extra/lastOpp',
'extra/lastOwn','extra/lastPick','extra/lastPunt','extra/lastSix','extra/lastTD','extra/lateOne',
'extra/lateSack','extra/longFG','extra/longFourth','extra/longPressure','extra/longRun','extra/longSack',
'extra/loseHigh','extra/loss','extra/midFourth','extra/missChip','extra/missPost','extra/missShort',
'extra/moved','extra/openKickScore','extra/otFG','extra/ownFourth','extra/ownFumble','extra/ownOne',
'extra/passLoss','extra/passZero','extra/pickScore','extra/qb100','extra/qb200','extra/qb300Day',
'extra/qb300Night','extra/quickFG','extra/quickTD','extra/rainIntro','extra/rb100','extra/rbCatch',
'extra/rbFumble','extra/rbMark','extra/rbScore','extra/rbUnder','extra/rec100','extra/rec200',
'extra/rival','extra/runScore','extra/rush20','extra/rush40','extra/rush70','extra/sackOne',
'extra/sackTwo','extra/shortMiss','extra/shortPuntScore','extra/shortSlant','extra/shortYac',
'extra/slotCatch','extra/snowFumble','extra/snowIntro','extra/stuff','extra/swat','extra/teCatch',
'extra/teScore','extra/threeOut','extra/tieQ1','extra/tieQ3','extra/tieScore','extra/tightStop',
'extra/tip','extra/trailTwo','extra/twoTD','extra/victory','extra/wetFumble','extra/wheelScore',
'extra/win','extra/winClose','extra/winOT','extra/winTD','extra/windIntro','extra/wrCatch',
'extra/wrFumble','extra/yacScore','extra/zeroQ1','extra/zeroQ3',
'call/boothBlock','call/boothBlowout','call/boothHeat','call/boothLoss','call/boothLow','call/boothMiss','call/boothSack','call/boothThird'
].forEach(function(g){ ANALYST[g]=1; });
var CROWD={};
[
'extra/fansHit','extra/fansLoose','extra/fansPick','extra/fansSack','extra/fumbleVoices','extra/goPass',
'extra/goRun','extra/goalRush','extra/goalStop','extra/kickFans','extra/nearGoal','extra/pickVoices',
'extra/pump','extra/redZone','extra/returnD','extra/returnO','extra/runVoices','extra/stopPass',
'extra/stopRun'
].forEach(function(g){ CROWD[g]=1; });
function voiceOf(g){ if(CROWD[g]) return 'f'; if(ANALYST[g]) return 'c'; return 'p'; }

var S={log:[],buf:{},size:{},order:[],bag:{},bagLast:{},used:[],usedFill:{},cur:null,queue:[],err:null,snap:null,
  over:true,last:'',state:-1,passed:false,done:false,run:0,catchX:null,rv:0,played:[]};
root.rbuCommentary=S;

function num(v){ v=Number(v); return isNaN(v)?0:v; }
function chance(p){ return Math.random()<p; }
function match(){ try{ return root.RBC27.controller()||null; }catch(e){ return null; } }
function master(){ try{ return root.RBC27.master()||null; }catch(e){ return null; } }
function ball(){ try{ return root.GetWithArray(root.global.gmlmaster_ball)[0]||null; }catch(e){ return null; } }
function option(k){ try{ var m=master(); return num(root.ds_map_find_value(m.gmlmap_options,k)); }catch(e){ return 0; } }
function enabled(){ return !!root.RBC27.on('commentary')&&option('op_soundfx')>0; }
function ctx(){ return typeof g_WebAudioContext!=='undefined'?g_WebAudioContext:null; }
function has(g){ var b=BANK[g]; return !!(b&&b.files&&b.files.length); }

/* ---------- picking clips -------------------------------------------------- */
/* a shuffled bag per group: every take is used before any repeats */
function nextId(g){
  var b=BANK[g], bag=S.bag[g];
  if(!bag||!bag.length){
    bag=b.files.map(function(_,i){ return i; });
    for(var i=bag.length-1;i>0;i--){ var j=Math.floor(Math.random()*(i+1)), t=bag[i]; bag[i]=bag[j]; bag[j]=t; }
    if(bag.length>1&&bag[bag.length-1]===S.bagLast[g]){ var k=bag[0]; bag[0]=bag[bag.length-1]; bag[bag.length-1]=k; }
    S.bag[g]=bag;
  }
  var n=bag.pop(); S.bagLast[g]=n;
  return b.files[n];
}
/* one group out of a weighted list, avoiding the ones just used */
function one(list){
  var a=[],i;
  for(i=0;i<list.length;i++){ var g=list[i]; if(typeof g==='string'&&has(g)) a.push(g); }
  if(!a.length) return null;
  var fresh=a.filter(function(g){ return S.used.indexOf(g)<0; });
  if(fresh.length) a=fresh;
  return a[Math.floor(Math.random()*a.length)];
}
function touchGroup(g){ var i=S.used.indexOf(g); if(i>=0) S.used.splice(i,1); S.used.push(g); if(S.used.length>16) S.used.shift(); }
function resolveStep(v){
  var g=typeof v==='string'?v:(v&&v.g);
  if(!g||!has(g)) return null;
  var b=BANK[g], id=(v&&v.f)||nextId(g), idx=b.files.indexOf(id);
  if(idx<0){ id=nextId(g); idx=b.files.indexOf(id); }
  return {g:g,id:id,gain:(b.gain&&b.gain[idx])||0,voice:voiceOf(g)};
}

/* ---------- audio --------------------------------------------------------- */
/* one gentle compressor for the whole booth so loud takes never clip */
function bus(){
  var a=ctx(); if(!a) return null;
  if(!S.bus||S.busCtx!==a){
    var c=a.createDynamicsCompressor();
    c.threshold.value=-16; c.knee.value=12; c.ratio.value=4; c.attack.value=0.004; c.release.value=0.18;
    c.connect(a.destination);
    S.bus=c; S.busCtx=a;
  }
  return S.bus;
}
function voiceChain(a,voice){
  if(voice==='c'){
    var ls=a.createBiquadFilter(); ls.type='lowshelf'; ls.frequency.value=190; ls.gain.value=2.5;
    var hs=a.createBiquadFilter(); hs.type='highshelf'; hs.frequency.value=5200; hs.gain.value=-3;
    var hp=a.createBiquadFilter(); hp.type='highpass'; hp.frequency.value=75;
    ls.connect(hs); hs.connect(hp);
    return {inp:ls,out:hp,rate:0.94,vol:0.94};
  }
  if(voice==='f'){
    var hp2=a.createBiquadFilter(); hp2.type='highpass'; hp2.frequency.value=220;
    var lp2=a.createBiquadFilter(); lp2.type='lowpass'; lp2.frequency.value=3600;
    hp2.connect(lp2);
    return {inp:hp2,out:lp2,rate:1,vol:0.58};
  }
  return {inp:null,out:null,rate:1,vol:0.96};
}
/* speech edges inside a decoded clip, so joins do not carry its silent ends */
function edges(b){
  if(b._e) return b._e;
  var d=b.getChannelData(0), n=d.length, peak=0, i;
  for(i=0;i<n;i++){ var v=Math.abs(d[i]); if(v>peak) peak=v; }
  var th=peak*0.02, a=0, z=n-1;
  while(a<n-1&&Math.abs(d[a])<th) a++;
  while(z>a&&Math.abs(d[z])<th) z--;
  var sr=b.sampleRate;
  var from=Math.max(0,a/sr-0.012), to=Math.min(b.duration,z/sr+0.035);
  if(to-from<0.2) to=Math.min(b.duration,from+0.2);
  return (b._e={from:from,dur:Math.max(0.15,to-from)});
}
/* Decoded speech is far bigger than its mp3. Keeping every clip ever played
 * runs a phone out of memory, so only the most recently used ones stay. */
var KEEP=(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||navigator.maxTouchPoints>1?12:48)*1048576;
function touch(k){
  var i=S.order.indexOf(k); if(i>=0) S.order.splice(i,1); S.order.push(k);
}
function trimBuf(k,b){
  S.size[k]=b.length*b.numberOfChannels*4;
  var total=S.order.reduce(function(n,x){ return n+(S.size[x]||0); },0);
  for(var i=0;total>KEEP&&i<S.order.length;){
    var old=S.order[i];
    if(old===k||!S.size[old]){ i++; continue; }
    total-=S.size[old]; delete S.size[old]; delete S.buf[old]; S.order.splice(i,1);
  }
}
function loadBuf(step){
  var a=ctx(); if(!a) return Promise.reject(new Error('no audio'));
  var k=step.g+'/'+step.id;
  if(S.played.indexOf(k)<0){ S.played.push(k); if(S.played.length>400) S.played.shift(); }
  if(!S.buf[k]){
    S.buf[k]=fetch('commentary/'+k+'.mp3').then(function(r){ if(!r.ok) throw new Error(r.status+' '+k); return r.arrayBuffer(); })
      .then(function(data){ return new Promise(function(res,rej){ a.decodeAudioData(data,res,rej); }); })
      .then(function(b){ trimBuf(k,b); return b; });
    S.buf[k].catch(function(){ delete S.buf[k]; });
  }
  touch(k);
  return S.buf[k];
}
function gapFor(pv,nv){
  if(pv!==nv) return (nv==='f'||pv==='f')?0.07:0.14;
  return 0.07;
}

/* ---------- talking ------------------------------------------------------- */
/* pri: 1.4 colour answer, 2 play call, 3 result. A play call or a result is
 * never cut off by a later line; only idle colour and crowd shouts make way.
 * That is what used to happen mid-sentence. */
function say(x,pri){
  if(!x||!enabled()) return false;
  var a=ctx(); if(!a||a.state!=='running') return false;
  var list=[].concat(x).filter(function(v){
    if(!v) return false;
    return typeof v==='string'?has(v):!!(v&&has(v.g));
  });
  if(!list.length) return false;
  pri=pri==null?2:pri;
  var job={steps:list.map(resolveStep).filter(Boolean),pri:pri,t:performance.now()};
  if(!job.steps.length) return false;
  job.steps.forEach(function(st){ touchGroup(st.g); });
  if(S.cur){
    if(pri>S.cur.pri){
      if(S.cur.pri<1.6) cut();
      else { push(job); return true; }
    } else {
      if(pri>=1.4||(pri>=1.2&&S.cur.pri>=2)) push(job);
      return true;
    }
  }
  start(job);
  return true;
}
function sigOf(j){ return j.steps.map(function(s){ return s.g+'/'+s.id; }).join('|'); }
function push(job){
  var sig=sigOf(job), i;
  /* a newer call or result makes older queued calls stale; colour answers
   * stay queued and wait their turn behind the calls */
  if(job.pri>=3) S.queue=[];
  else if(job.pri>=2) S.queue=S.queue.filter(function(q){ return q.pri!==job.pri&&q.pri>=2||q.pri<2; });
  else if(S.queue.some(function(q){ return sigOf(q)===sig; })) return;
  i=0; while(i<S.queue.length&&S.queue[i].pri>=job.pri) i++;
  S.queue.splice(i,0,job);
  if(S.queue.length>3) S.queue.length=3;
}
function cut(){
  var me=S.cur; if(!me) return;
  S.cur=null;
  var a=ctx(); if(!a){ next(); return; }
  var now=a.currentTime;
  me.srcs.forEach(function(s){
    try{
      s.g.gain.cancelScheduledValues(now);
      s.g.gain.setValueAtTime(Math.max(0.0001,s.g.gain.value),now);
      s.g.gain.linearRampToValueAtTime(0,now+0.10);
      s.src.onended=null; s.src.stop(now+0.13);
    }catch(e){}
  });
  S.spokeAt=performance.now();
  next();
}
function stopAll(){
  if(S.cur) cut();
  S.queue=[];
}
function start(job){
  var a=ctx(); if(!a) return;
  var me=S.cur={pri:job.pri,srcs:[],startedAt:performance.now(),endAt:a.currentTime+0.1};
  S.log.push(job.steps.map(function(s){ return s.voice+':'+s.g+'/'+s.id.slice(3); }).join('+'));
  if(S.log.length>400) S.log.shift();
  var o=bus();
  Promise.all(job.steps.map(function(s){ return loadBuf(s).catch(function(e){ S.err=String(e); return null; }); })).then(function(list){
    if(S.cur!==me) return;
    var t=a.currentTime+0.02, last=null, pv=null, any=false;
    list.forEach(function(b,n){
      if(!b) return;
      var st=job.steps[n], ch=voiceChain(a,st.voice);
      var src=a.createBufferSource(); src.buffer=b; src.playbackRate.value=ch.rate;
      var g=a.createGain();
      var e=edges(b);
      var dur=Math.min(e.dur,Math.max(0.15,b.duration-e.from));
      var real=dur/ch.rate;
      if(any) t+=gapFor(pv,st.voice);
      var vol=Math.pow(10,st.gain/20)*ch.vol;
      var fo=Math.min(0.03,real*0.25);
      g.gain.setValueAtTime(0,t);
      g.gain.linearRampToValueAtTime(vol,t+0.012);
      g.gain.setValueAtTime(vol,t+Math.max(0.015,real-fo));
      g.gain.linearRampToValueAtTime(0,t+real);
      if(ch.inp){ src.connect(ch.inp); ch.out.connect(g); } else src.connect(g);
      g.connect(o);
      me.srcs.push({src:src,g:g});
      src.start(t,e.from,dur);
      t+=real; pv=st.voice; last=src; any=true;
    });
    if(!last){ jobDone(me); return; }
    me.endAt=t;
    last.onended=function(){ jobDone(me); };
  }).catch(function(e){ S.err=String(e); if(S.cur===me) jobDone(me); });
}
function jobDone(me){
  if(S.cur!==me) return;
  S.cur=null; S.spokeAt=performance.now(); next();
}
function next(){
  if(S.cur) return;
  var now=performance.now();
  while(S.queue.length){
    var j=S.queue.shift();
    if(now-j.t>(j.pri>=3?9000:j.pri>=2?4500:6000)) continue;
    var a=ctx(); if(!a||a.state!=='running') return;
    start(j); return;
  }
}
/* colour answer: at most one every so often, and it queues behind a call */
function booth(list,pri){
  if(performance.now()-(S.boothAt||-1e9)<12000) return false;
  var g=one(list); if(!g) return false;
  S.boothAt=performance.now();
  return say(g,pri||1.4);
}
S.say=say; S.has=has; S.one=one; S.opener=opener; S.voiceOf=voiceOf;
S.test={result:result,tackled:tackled,chore:chore,fresh:fresh,downCall:downCall,firstDownCall:firstDownCall,
  fourthCall:fourthCall,kickSet:kickSet,quarters:quarters,scores:scores,welcome:welcome,fumbleOOB:fumbleOOB,
  kickReturnEnd:kickReturnEnd,puntReturnEnd:puntReturnEnd,watch:watch,finish:finish,idle:idle,
  lastDriveLine:lastDriveLine,closeMiss:closeMiss,notePuntEnd:notePuntEnd,
  creditPass:creditPass,creditRush:creditRush,creditQbRush:creditQbRush};
/* crowd shout, short and behind the booth */
function cheer(list){
  if(performance.now()-(S.cheerAt||-1e9)<4500) return false;
  var g=one(list); if(!g) return false;
  S.cheerAt=performance.now();
  return say(g,1.2);
}

/* ---------- match helpers ------------------------------------------------- */
function kickoff(m){ return num(m.gmldown)===99||num(m.gmlkicking)===3; }
function kicking(m){ return num(m.gmlkicking)>0; }
function toGoal(m,x){ var d=num(m.gmldrivedir)||1; return ((d>0?2300:300)-num(x))*d/20; }
function gain(m,b){ var from=kickoff(m)?S.catchX:num(m.gmlx_scrim); if(from===null||from===undefined) return 0; return (num(b.x)-from)*(num(m.gmldrivedir)||1)/20; }
function carrier(b){ try{ if(!(num(b.gmlholder)>0)) return null; var L=root.GetWithArray(b.gmlholder); return (L&&L[0])||null; }catch(e){ return null; } }
function isQB(p){ return !!p&&num(p.gmlposition)===1; }
function scoresOf(m){ var s=m.gmlteam_score||[0,0]; return [num(s[0]),num(s[1])]; }
function margin(m){ var s=scoresOf(m); return s[0]-s[1]; }
function clockLeft(m){ return num(m.gmlminutes)*60+num(m.gmlseconds); }
function quarter(m){ return num(m.gmlquarter); }
function late(m){ return quarter(m)===4&&clockLeft(m)<=70; }
function sideOf(m,b){
  var y=num(b.y)-360, d=num(m.gmldrivedir)||1;
  if(Math.abs(y)<65) return 'M';
  return (y*d>0)?'R':'L';
}
/* the throw as it lands: rifle or lob when it was deep, side to side */
function throwDetail(side,deep){
  if(deep) return side==='L'?one(['extra/bulletL','extra/lobL']):side==='R'?one(['extra/bulletR','extra/lobR']):one(['extra/bulletM','extra/lobM']);
  return one([side==='L'?'extra/midL':side==='R'?'extra/midR':'extra/midM']);
}

/* teams, conference, weather, rivalry (all read-only) */
var CONF={2:'ACC',3:'AAC',4:'B12',5:'B1G',6:'CUSA',8:'MAC',9:'MWC',10:'P12',11:'SEC',12:'SBC',13:'MWC',14:'ACC',15:'MAC',16:'B1G',17:'SEC'};
function conference(m){
  try{
    var ids=m&&m.gmlteam||[];
    for(var i=0;i<ids.length;i++){ var t=CONF[Number(root.ds_map_find_value(ids[i],'conference'))]; if(t) return t; }
  }catch(e){}
  return null;
}
function nightGame(){ try{ return !!(root.RBC27Night&&root.RBC27Night.isNight&&root.RBC27Night.isNight()); }catch(e){ return false; } }
function weatherNow(){
  try{
    var t=root.RBC27Weather&&root.RBC27Weather.type?root.RBC27Weather.type():'';
    if(t==='rain'||t==='snow') return t;
    var w=root.GetWithArray(root.YYASSET_REF(0x76))[0];
    if(w){ var k=Number(w.gmltype); if(k===1) return 'rain'; if(k===2) return 'snow'; }
  }catch(e){}
  return 'clear';
}
function windNow(){ try{ var w=root.GetWithArray(root.YYASSET_REF(0x76))[0]; return w?num(w.gmlwind):0; }catch(e){ return 0; } }
function rivalryGame(m){ try{ return !!(root.RBC27Rivalries&&root.RBC27Rivalries.name&&m&&m.gmlteam&&root.RBC27Rivalries.name(m.gmlteam[0],m.gmlteam[1])); }catch(e){ return false; } }

/* ---------- the opening line --------------------------------------------- */
/* Never twice the same: the conference line (day/night by the real kickoff
 * slot) when the schools have one, else one of the call/opening takes. The
 * old bank's "Welcome to Friday night football" clip is gone. */
function opener(m){
  var last=''; try{ last=root.localStorage.getItem('rbu_opener')||''; }catch(e){}
  var conf=conference(m), cg=conf?'call/conference/'+(nightGame()?'night':'day')+'/'+conf:null;
  var pickG=null;
  if(cg&&has(cg)&&(last.indexOf(cg+'#')!==0||chance(0.55))) pickG=cg;
  if(!pickG) pickG='call/opening';
  if(pickG===cg&&(cg+'#'+BANK[cg].files[0])===last) pickG='call/opening';
  var files=BANK[pickG].files;
  var ids=files.filter(function(id){ return pickG+'#'+id!==last; });
  if(!ids.length) ids=files;
  var id=ids[Math.floor(Math.random()*ids.length)];
  try{ root.localStorage.setItem('rbu_opener',pickG+'#'+id); }catch(e){}
  var out=[], wx=weatherNow();
  if(wx==='rain'&&chance(0.6)) out.push('extra/rainIntro');
  else if(wx==='snow'&&chance(0.6)) out.push('extra/snowIntro');
  else if(windNow()>=6&&chance(0.35)) out.push('extra/windIntro');
  else if(rivalryGame(m)&&chance(0.5)) out.push('extra/rival');
  out.push({g:pickG,f:id});
  return out;
}
function welcome(m){
  var a=ctx(), sc=m.gmlteam_score; if(S.welcomed||!a||a.state!=='running'||!enabled()||!sc) return;
  S.welcomed=true;
  if(num(m.gmlquarter)!==1||num(sc[0])||num(sc[1])) return;
  say(opener(m),2);
}

/* ---------- score, quarter, overtime, final ------------------------------- */
function scores(m){
  var sc=m.gmlteam_score; if(!sc) return;
  var a=num(sc[0]),b=num(sc[1]),d=a-b,sig=d>0?1:d<0?-1:0,key=a+'-'+b;
  if(S.score===undefined){ S.score=key; S.sig=sig; return; }
  if(key===S.score) return; S.score=key;
  var turned=sig!==S.sig; if(turned) S.sig=sig;
  if(!turned){ if(!S.away&&Math.abs(d)>=17) S.away=true; return; }
  var q=quarter(m), left=clockLeft(m);
  if(sig===0){
    var g=q>=4?one(['extra/lateTie','extra/lateTiePass','extra/tieScore']):one(['extra/tieScore','extra/tieQ1','extra/tieQ3','call/lead']);
    if(g) say(g,3);
  } else if(q>=4&&left<=15&&chance(0.5)){
    say('call/longWinner',3);
  } else {
    var ln=q>=4?(left<=120?one(['call/finalLead','call/lateLead']):one(['call/lateLead','call/lead'])):one(['call/lead','call/lead']);
    if(ln) say(ln,3);
  }
}
function quarters(m,q){
  var s=scoresOf(m), a=s[0], b=s[1], d=Math.abs(a-b), tied=a===b;
  if(S.rv&&q>S.rv){
    if(q===2){
      var g;
      if(!a&&!b) g=one(['extra/zeroQ1','extra/tieQ1','call/secondQuarter']);
      else if(tied) g=one(['call/firstTied','extra/tieQ1','call/secondQuarter']);
      else g=one(['call/secondQuarter','call/secondQuarter','extra/tieQ1']);
      if(g) say(g,2);
    } else if(q===4){
      var cx=tied?one(['extra/tieQ3','extra/closeQ3']):(!a&&!b?'extra/zeroQ3':d>=17?'extra/blowQ3':one(['extra/closeQ3','extra/tieQ3']));
      say(cx?['call/fourthQuarter',cx]:'call/fourthQuarter',2);
    }
  }
  S.rv=q;
  /* the engine moves to "quarter 5" whenever regulation ends; wait for a real
   * tied lineup before saying it */
  var bl=ball();
  if(q>=5&&tied&&!S.otSaid&&num(m.gmlstate)===2&&bl&&num(bl.gmlstate)===0){
    if(!S.otAt) S.otAt=performance.now();
    else if(performance.now()-S.otAt>1500){
      S.otSaid=true;
      say(q>=6?'extra/doubleOT':'call/ot',3);
    }
  } else S.otAt=0;
}
function finish(){
  var m=match(); if(!m||S.final) return; S.final=true;
  var s=scoresOf(m), d=Math.abs(s[0]-s[1]), q=quarter(m);
  var ot=q>=5||S.otSaid, g;
  if(ot) g=one(['extra/winOT','extra/winOT','extra/winClose']);
  else if(d>=17) g=one(['call/boothBlowout','extra/win']);
  else if(s[0]+s[1]<=17) g=one(['call/boothLow','extra/loseHigh','extra/win']);
  else if(d<=8) g=one(['extra/winClose','extra/winTD','extra/win']);
  else g=one(['extra/win','extra/winClose','extra/winClose']);
  if(g) say(g,3);
}

/* ---------- play bookkeeping ---------------------------------------------- */
function fresh(){
  S.passed=false; S.caught=false; S.done=false; S.run=0; S.cut=false; S.tg=null; S.fumbled=false;
  S.catchX=null; S.gave=false; S.back=false; S.snapAt=0; S.deep=false; S.handoff=false; S.fielded=false;
  S.brought=false; S.qbRun=false; S.sack=false; S.picked=false; S.pickRet=false; S.kick=false; S.puntKick=false;
  S.puntRet=false; S.kickRet=false; S.yacBig=false; S.yacMed=false; S.runBig=false; S.runMed=false; S.pocket=false;
  S.lateOne=false; S.rushSaid=false; S.tgScrim=null; S.liveX=null; S.liveDir=null; S.fielded=false;
  S.qbId=null; S.rushId=null; S.recId=null; S.qbrId=null; S.quickRelease=false; S.moved=false; S.pickX=null;
}
function live(){ return match(); }
function endDrive(team,result,extra){
  if(team==null||result==null) return;
  S.teamLast=S.teamLast||{};
  var e={type:result,plays:(S.drive&&S.drive.team===team)?S.drive.plays:1};
  if(extra) for(var k in extra) e[k]=extra[k];
  S.teamLast[team]=e;
}
function lastDriveLine(team){
  var r=(S.teamLast||{})[team]; if(!r) return null;
  if(r.type==='punt'){ if(r.plays<=3) return 'extra/threeOut'; return chance(0.35)?'extra/lastPunt':null; }
  if(r.type==='downs') return chance(0.5)?(r.own?'extra/lastOwn':'extra/lastOpp'):null;
  if(r.type==='fgmiss') return chance(0.5)?'extra/lastMiss':null;
  if(r.type==='fg') return chance(0.35)?'extra/lastFG':null;
  if(r.type==='fumble') return chance(0.45)?'extra/lastFumble':null;
  if(r.type==='pick6') return chance(0.5)?'extra/lastSix':null;
  if(r.type==='int') return chance(0.45)?'extra/lastPick':null;
  if(r.type==='td') return chance(0.35)?'extra/lastTD':null;
  return null;
}

/* ---------- game stats for milestone colour ------------------------------- */
/* only what the booth needs: team passing yards and per-player rushing and
 * receiving yards, counted from the plays we just called. */
function stats(){ if(!S.stats) S.stats={pass:[0,0],rush:{},rec:{},qbr:{}}; return S.stats; }
function bump(map,key,delta){ var o=map[key]||0; map[key]=o+delta; return [o,map[key]]; }
function creditPass(m,g){
  if(g<=0||!m) return;
  var st=stats(), tm=num(m.gmlpossession), a=st.pass[tm]||0, now=a+g;
  st.pass[tm]=now;
  var out=null;
  if(a<200&&now>=200) out='extra/qb200';
  if(a<300&&now>=300) out=nightGame()?'extra/qb300Night':'extra/qb300Day';
  if(S.recId!=null){
    var r=bump(st.rec,S.recId,g);
    if(r[0]<100&&r[1]>=100) out=out||'extra/rec100';
    if(r[0]<200&&r[1]>=200) out=out||'extra/rec200';
  }
  if(out&&has(out)) say(out,1.5);
}
function creditRush(m,g){
  if(!m) return;
  var st=stats(), tm=num(m.gmlpossession), id=S.rushId!=null?S.rushId:'t'+tm;
  var r=bump(st.rush,id,g), out=null;
  if(r[0]<100&&r[1]>=100) out='extra/rbMark';
  else if(r[0]>=100&&r[1]<100) out='extra/rbUnder';
  else if(r[0]>=100&&g<0) out='extra/rb100';
  if(out&&has(out)) say(out,1.5);
}
function creditQbRush(m,g){
  if(g<=0||!m) return;
  var st=stats(), id=S.qbrId!=null?S.qbrId:'qb'+num(m.gmlpossession);
  var r=bump(st.qbr,id,g);
  if(r[0]<100&&r[1]>=100) say('extra/qb100',1.5);
}
function creditPlay(m,b,g){
  if(S.kickRet||S.puntRet||S.puntKick||S.fumbled) return;
  if(S.passed) creditPass(m,g); else if(S.qbRun) creditQbRush(m,g); else creditRush(m,g);
}
function kickReturnEnd(g){
  if(g>=25) say(one(['extra/breakaway','call/room','extra/spaceJuke']),2);
  else if(g<8) say(one(['call/returnStop','call/returnStop','extra/puntStop']),2);
  else say(one(['call/returnStop','call/returnStop','extra/returnStop']),2);
  cheer(['extra/returnD','extra/returnO']);
  booth(['extra/returnD','extra/returnO','extra/longRun','extra/broken']);
}
function puntReturnEnd(g){
  if(g>=20) say(one(['call/return','extra/breakaway','extra/spaceJuke']),2);
  else say(one(['call/returnStop','extra/puntStop','extra/puntZero']),2);
  cheer(['extra/returnD','extra/returnO']);
  booth(['extra/puntStop','extra/puntZero','call/pin']);
  notePuntEnd(S.drive?S.drive.team:null);
}
/* ball.gmlstate: 0 set, 1-2 aim, 3 released, 4 down, 5 received, 6 touchdown,
 * 7 incomplete, 8 out of bounds, 9 intercepted, 10 turnover, 11 sacked,
 * 12 safety, 13 fumbled, 14 kick good, 15 kick bad, 20 touchback */
function result(st){
  var m=live(), b=ball(); if(!m||!b) return;
  var prev=S.state; S.state=st; if(st===prev) return;
  var dn=num(m.gmldown), q=quarter(m), team=S.drive?S.drive.team:num(m.gmlpossession);
  if(st===0){
    /* kick and punt returns can drop straight from live to the next lineup */
    if(prev===5&&!S.done&&S.catchX!=null&&S.liveX!=null&&(S.kickRet||S.puntRet)){
      var rg=(S.liveX-S.catchX)*(S.liveDir||1)/20;
      if(S.kickRet) kickReturnEnd(rg);
      else puntReturnEnd(rg);
    }
    fresh(); return;
  }
  if(st===4){
    if(S.picked&&(S.pickRet||S.pickX!=null)){
      if(S.pickRet||Math.abs(num(b.x)-num(S.pickX||0))>25){
        say(one(['call/returnStop','extra/pickBreak','call/juke']),2);
        cheer(['extra/pickVoices','extra.returnD']);
      }
      S.picked=false; S.pickRet=false;
      return;
    }
    tackled(); return;
  }
  if(st===13){
    S.done=true; S.fumbled=true; S.fumbleTeam=num(m.gmlpossession);
    S.prev={type:'fumble',down:dn};
    say(one(['call/loose','call/loose','extra/strip']),3);
    cheer(['extra/fansLoose','extra/fumbleVoices']);
    return;
  }
  if(st===3){
    if(kickoff(m)){
      S.over=true; S.fielded=false; S.brought=false;
      if(q===3&&!S.second){ S.second=true; say('call/half',2); }
    } else if(num(m.gmlkicking)===2){
      S.over=true; S.puntKick=true; S.puntRet=false;
      S.prev={type:'punt',down:dn};
      say(one(['call/punt','call/punt']),2);
    } else if(kicking(m)){
      S.kick=true;
    } else if(!S.passed&&(prev===5||prev===2||prev===1)){
      S.passed=true;
      if(chance(0.2)) S.deep=true;
      var quick=S.snapAt&&performance.now()-S.snapAt<750;
      S.quickRelease=!!quick;
      var atGoal=S.tgScrim!=null&&S.tgScrim<=10;
      var call;
      if(atGoal) call=one(['extra/goalThrow','call/zonePass','call/pass']);
      else if(late(m)&&chance(0.4)) call=one(['extra/lateDeep','call/deep','call/pass']);
      else if(S.qbRun||S.moved) call=one(['extra/onMove','extra/rollL','extra/rollR','call/pass']);
      else if(quick) call=one(['extra/quick','call/pass','call/pass']);
      else if(dn===2) call=one(['call/go2','call/pass','call/pass']);
      else if(dn===3) call=one(['call/go3','call/pass','call/pass']);
      else if(dn===4) call=one(['call/go4','call/pass']);
      else call=one(['call/pass','call/pass','call/drop','call/deep','call/deep','call/heat','call/pocket']);
      say(call,2);
      if(chance(0.25)) cheer(['extra/goPass','extra/goRun']);
    }
    return;
  }
  if(st===5){
    S.catchX=num(b.x);
    if(!S.passed&&!kickoff(m)&&!kicking(m)&&!S.snapAt){ S.snapAt=performance.now(); S.tgScrim=toGoal(m,num(m.gmlx_scrim)); }
    return;
  }
  if(st===6){
    S.done=true; S.over=true;
    if(dn===6){
      S.prev={type:'twopoint',down:dn};
      say(one(['call/two','call/twoRun','call/two']),3);
      if(q>=4) booth(['extra/lateTie','extra/lateTiePass','extra/tieScore']);
      cheer(['extra/goRun']);
      return;
    }
    if(S.picked){
      S.prev={type:'int',down:dn,pick6:true};
      say('call/pickSix',3);
      cheer(['extra/fansPick']);
      booth(['extra/pickScore','extra/pickScore','call/boothThird']);
      endDrive(team,'pick6');
      S.picked=false;
      return;
    }
    var passTd=S.passed;
    S.prev={type:passTd?'pass':'run',down:dn,td:true};
    creditPlay(m,b,Math.max(0,gain(m,b)));
    var td=passTd?one(['call/passTD','call/passTD','call/score','call/score','extra/endCatch','extra/breakScore','extra/six'])
                 :one(['call/rushTD','call/rushTD','call/score','call/score','extra/six','extra/shortScore','extra/breakScore']);
    say(td,3);
    cheer(['extra/nearGoal','extra/goalRush']);
    var cols;
    if(passTd) cols=['extra/yacScore','extra/wrScore','extra/teScore','extra/rbScore','extra/wheelScore','extra/slotCatch','extra/teCatch','extra/wrCatch','extra/quickTD','extra/twoTD','extra/shortSlant'];
    else cols=['extra/runScore','extra/rush20','extra/rush40','extra/rush70','extra/shortScore','extra/broken','extra/spaceJuke'];
    if(S.kickRet) cols=['extra/openKickScore','extra/openScore','extra/kickScore','extra/kickScore'];
    if(S.puntRet) cols=['extra/puntScore','extra/shortPuntScore'];
    if(S.fumbled) cols=['extra/rbFumble','extra/wrFumble'];
    if(q>=4&&Math.abs(margin(m))<=8) cols.unshift('extra/winTD');
    booth(cols);
    endDrive(num(m.gmlpossession),'td');
    return;
  }
  if(st===7){
    S.done=true;
    S.prev={type:'incomplete',down:dn};
    if(dn===6){
      say(one(['call/twoMiss','call/twoMiss']),3);
      cheer(['extra/goalStop']);
      return;
    }
    if(dn===4){
      say(one(['call/fourthMiss','call/fourthMiss']),3);
      cheer(['extra/stopPass','extra/redZone']);
      endDrive(team,'downs',{own:toGoal(m,num(m.gmlx_scrim))<50});
      return;
    }
    var nearZone=toGoal(m,num(b.x))<=8;
    if((num(b.x)-num(m.gmlx_scrim))*(num(m.gmldrivedir)||1)/20>=17) S.deep=true;
    var c7;
    if(nearZone) c7=one(['call/zoneMiss','call/zoneMiss','call/miss']);
    else if(dn===3&&chance(0.55)) c7=one(['call/miss3','call/miss3','call/miss']);
    else if(dn===2&&chance(0.35)) c7=one(['call/secondMiss','call/miss']);
    else c7=one(['call/miss','call/miss','call/miss','call/miss']);
    say(c7,3);
    cheer(['extra/stopPass','extra/redZone','extra/returnD']);
    var ib=['extra/badLob','extra/badPass','extra/swat','extra/firstSwat','extra/nearPick','extra/drop','extra/endDrop','extra/hurryMiss','extra/outMiss','extra/shortMiss','extra/tip','extra/zoneSwat','extra/badHit','call/boothMiss','spot/almostFirst'];
    if(dn===3) ib.unshift('call/boothThird','extra/thirdSwat','extra/thirdMiss','extra/thirdShortPass');
    if(S.deep) ib.unshift('extra/deepMiss','extra/badLob','extra/discard','spot/outsidePocket','extra/outMiss');
    if(chance(0.5)) booth(ib);
    return;
  }
  if(st===8){
    S.done=true;
    if(S.fumbled){ fumbleOOB(m,b); return; }
    if(S.puntKick){ say(one(['call/puntOut','call/puntOut','call/pin']),2); notePuntEnd(team); return; }
    if(S.passed&&!S.caught&&!carrier(b)){ say(one(['call/miss','extra/outMiss','call/miss']),2); return; }
    if(!S.puntKick&&(S.passed&&S.caught||S.handoff||S.qbRun)) creditPlay(m,b,gain(m,b));
    if(late(m)) say('extra/lateOut',2);
    else say(one(['call/tackle','call/shortGain']),2);
    return;
  }
  if(st===9){
    S.done=true; S.over=true; S.picked=true; S.pickRet=false; S.pickX=num(b.x);
    S.prev={type:'int',down:dn};
    endDrive(team,'int');
    var pi=one(['call/interception','call/interception','call/pickTip','call/jumpPick','extra/bulletPick','extra/trafficPick','extra/pickDouble','extra/zonePick']);
    say(pi,3);
    cheer(['extra/fansPick']);
    var bb=['extra/badPass','extra/badPass','extra/badLob','extra/badHit','extra/badOT','extra/otPick','extra/tip','extra/swat','extra/bulletPick','extra/trafficPick','extra/pickDouble','extra/zonePick','call/boothThird','call/boothSack'];
    if(q>=5) bb.unshift('extra/otPick','extra/badOT');
    booth(bb);
    return;
  }
  if(st===10){
    S.over=true;
    if(S.fumbled){
      var same=num(m.gmlpossession)===num(S.fumbleTeam);
      if(same){
        say(one(['call/recover','call/recover','extra/ownRecovery','extra/lateRecover']),3);
      } else {
        say(one(['call/recoverDefense','call/recoverDefense','extra/defRecovery']),3);
        cheer(['extra/fansLoose','extra/fansPick']);
        var wx=weatherNow();
        booth(wx==='rain'?['extra/wetFumble','extra/badRain']:wx==='snow'?['extra/snowFumble','extra/badSnow']:['extra/ownFumble','extra/wrFumble','extra/rbFumble','extra/kickFumble','extra/strip']);
        endDrive(S.fumbleTeam,'fumble');
      }
      S.fumbled=false;
    }
    return;
  }
  if(st===11){
    S.done=true; S.over=true; S.prev={type:'sack',down:dn};
    if(!S.sack){
      S.sack=true;
      say(one(['call/sack','call/sack','call/sackRun','extra/pressureSack','extra/blitzStop','extra/lateSacked']),3);
      cheer(['extra/fansSack']);
      var sc=['call/boothSack','extra/bigSack','extra/earlySack','extra/lateSack','extra/blitzSack','extra/longSack','extra/longPressure','extra/sackOne','extra/sackTwo','extra/pressureSack','call/boothHeat','call/boothLoss'];
      if(late(m)) sc.unshift('extra/lateSack','extra/lateSacked');
      if(dn===3) sc.unshift('extra/thirdSack','extra/blitzSack');
      booth(sc);
    }
    return;
  }
  if(st===12){
    S.done=true; S.over=true;
    say('call/safety',3);
    booth(['call/boothLoss','extra/ownFumble']);
    endDrive(team,'safety');
    return;
  }
  if(st===14){
    S.over=true; S.done=true;
    if(dn===6){
      say(one(['call/pat','call/pat','call/good']),3);
    } else {
      var closeness=clockLeft(m)<=20||q>=4;
      if(closeness&&chance(0.35)) say(one(['call/winKick','call/winPAT']),3);
      else say('call/good',3);
      if(chance(0.35)) booth(q>=5?['extra/otFG','extra/otFG','extra.quickFG']:['extra/quickFG']);
    }
    cheer(['extra/kickFans']);
    endDrive(team,'fg');
    return;
  }
  if(st===15){
    S.over=true; S.done=true;
    var travelled=Math.abs(num(b.x)-num(m.gmlx_scrim))/20;
    if(travelled<8&&num(m.gmlkicking)===1){
      say(one(['call/blocked','call/blocked']),3);
      cheer(['extra/fansHit']);
      booth(['call/boothBlock','call/boothBlock']);
      endDrive(team,'fgmiss');
      return;
    }
    if(dn===6){
      say('call/patMiss',3);
    } else if(closeMiss(m)){
      say(one(['call/closeMiss','call/noGood']),3);
    } else {
      say(one(['call/noGood','call/noGood','call/miss']),3);
    }
    cheer(['extra/kickFans']);
    booth(q>=5?['extra/otMissFirst','extra/otMissSecond','extra/longMiss']:['extra/missChip','extra/missPost','extra/missShort','extra/longMiss','extra/missPost']);
    endDrive(team,'fgmiss');
    return;
  }
  if(st===20){
    S.over=true;
    say(S.puntKick?one(['call/puntBack','call/touchback']):'call/touchback',2);
    if(S.puntKick){ notePuntEnd(team); if(chance(0.4)) booth(['extra/puntStop','extra/puntZero','call/pin']); }
    return;
  }
}
function notePuntEnd(team){ endDrive(team,'punt'); S.puntKick=false; S.puntRet=false; }
function closeMiss(m){
  var q=quarter(m), left=clockLeft(m);
  return (q===2&&left<=10)||(q>=4&&left<=15);
}
function fumbleOOB(m,b){
  var g=(num(b.x)-num(m.gmlx_scrim))*(num(m.gmldrivedir)||1)/20;
  var side=Math.abs(num(b.y)-360)>140;
  var grp=side?'spot/fumbleSideline':g>=8?'spot/fumbleHuge':g>=3?'spot/fumbleLarge':g>=1?'spot/fumbleGain':g>-1?'spot/fumbleZero':g>-5?'spot/fumbleSmall':'spot/fumbleLarge';
  var pool=[grp,'spot/fumbleZero','spot/lostOut'];
  if(S.puntKick||num(m.gmldown)===4) pool.unshift('spot/fumblePunt');
  say(one(pool),2);
  booth(['extra/ownRecovery','extra/lateRecover','spot/lostOut']);
}

/* ---------- tackled (ball down) ------------------------------------------- */
function tackled(){
  var m=live(), b=ball(); if(!m||!b||S.done||kicking(m)) return;
  S.done=true;
  var dn=num(m.gmldown), g=gain(m,b), c=carrier(b), q=quarter(m);
  var togo=num(m.gmlyards), left=clockLeft(m);
  S.lastGain=g;
  if(S.kickRet){ kickReturnEnd(g); return; }
  if(S.puntRet){ puntReturnEnd(g); return; }
  if(dn===6){ S.prev={type:'twopoint',down:dn}; say(one(['call/twoMiss','extra/goalStop']),3); cheer(['extra/goalStop']); return; }
  if(q===4&&left<=45&&g<=0.5&&!S.passed&&margin(m)!==0&&chance(0.8)){
    S.prev={type:'run',down:dn,gain:g};
    say('call/kneel',2); booth(['extra/victory','call/boothLow']); return;
  }
  if(S.passed&&S.caught){
    S.prev={type:'pass',down:dn,gain:g};
    creditPass(m,g);
    if(toGoal(m,num(b.x))<=0.5) return;   /* the touchdown state follows */
    if(dn===4&&g<togo){
      var fy=toGoal(m,num(m.gmlx_scrim));
      say(one(['call/fourthMiss','extra/fourthPassStop']),3);
      cheer(['extra/stopPass','extra.redZone']);
      endDrive(S.drive?S.drive.team:null,'downs',{own:fy<50});
      return;
    }
    if(g<=0){ say(one(['call/noGain','call/loss','call/loss']),2); booth(['extra/passLoss','extra/passZero','extra/loss','extra/lossCatch','extra/shortYac','extra/tightStop']); }
    else if(g<5){ say(one(['call/tackle','call/tackle','spot/swarm','extra/catchSmall']),2); booth(['extra/passZero','extra/passLoss','extra/shortYac','extra/tightStop','extra/catchSmall','extra/catchMed','extra/hotBack']); }
    else if(g<12){ say(one(['call/tackle','extra/rushMed','call/mediumGain','spot/swarm','call/mediumGain']),2); booth(['extra/bigYac','extra/catchMed','extra/catchSmall','extra/yacScore','extra/shortYac','extra/hotBack']); }
    else { say(one(['extra/rushGood','call/room','call/room','extra/rush20']),2); booth(['extra/hugePass','extra/longRun','extra/bigYac','extra/yacScore','extra/rush20','extra/rush40','extra/crossYac','extra/dragYac','extra/beatBlitz']); }
    return;
  }
  if(S.picked){
    S.prev={type:'int',down:dn};
    say(one(['call/returnStop','extra/pickBreak','call/juke']),2);
    cheer(['extra/pickVoices','extra.returnD']);
    return;
  }
  if(S.handoff||(!S.passed&&c&&!isQB(c))){
    S.prev={type:'run',down:dn,gain:g};
    creditRush(m,g);
    if(dn===4&&g<togo){ fourthDownFail(m,togo,g); return; }
    if(dn===3&&g<togo-0.6&&chance(0.6)){
      say(one(['spot/swarmThird','extra/thirdStop','call/fourthShort','extra/thirdFail']),2);
      boothsThird();
      return;
    }
    if(g<=0){
      var lg=g<=-7&&chance(0.6);
      say(one(lg?['spot/longLoss','call/loss','call/noGain']:['call/noGain','call/loss','call/loss','call/tackle']),2);
      booth(['extra/loss','extra/stuff','spot/swarmShort','spot/swarm','extra/tightStop','extra/goalStop1','extra/goalStop2']);
      return;
    }
    if(g<3){ say(one(['call/shortGain','call/tackle','spot/swarmShort','spot/swarm','extra/rushSmall','extra/rushSmall']),2); booth(['extra/stuff','spot/swarmShort','extra/tightStop','extra/goalStop1','extra/goalStop2']); return; }
    if(g<8){ say(one(['extra/rushMed','extra/rushMed','call/tackle','extra/rushGood','spot/swarm','spot/afterCut','spot/afterCutMed']),2); booth(['extra/rushMed','extra/rushGood','extra/stuff']); return; }
    if(g<16){ say(one(['extra/rushGood','extra/rushGood','call/room','spot/afterCutMed','extra/jukeFirst','call/tackle']),2); booth(['extra/rushGood','extra/broken','extra/truck','extra/spaceJuke','spot/afterCutMed','spot/afterCut']); return; }
    say(one(['call/room','extra/breakaway','extra/spaceJuke','extra/rush20','extra/hugeRun','call/juke']),2);
    cheer(['extra/runVoices','extra/pump']);
    booth(g>=35?['extra/longRun','extra/rush40','extra/rush70','extra/broken','extra/runScore']:['extra/rush20','extra/rush40','extra/broken','extra/longRun','extra/truck']);
    return;
  }
  if(!S.passed&&c&&isQB(c)){
    S.prev={type:'qbrun',down:dn,gain:g};
    creditQbRush(m,g);
    if(dn===4&&g<togo){ fourthDownFail(m,togo,g); return; }
    if(toGoal(m,num(b.x))<=10&&chance(0.6)) say('extra/scrambleGoal',2);
    else if(g<2) say(one(['call/tackle','call/noGain','extra/shortQB','call/shortGain']),2);
    else if(g<10) say(one(['extra/medQB','extra/shortQB','call/tackle','spot/qbShort','call/room','extra/rollL','extra/rollR']),2);
    else { say(one(['extra/longQB','call/room','extra/breakaway','spot/qbShort','extra/qbMarker','call/escape','extra/pressureEscape']),2); cheer(['extra/runVoices','extra/pump']); }
    booth(['extra/shortQB','extra/medQB','extra/longQB','extra/rush20','extra/rush40','extra/longRun','extra/qbMarker']);
    return;
  }
  if(g<=0) say(one(['call/noGain','call/tackle']),2);
  else say(one(['call/tackle','call/shortGain']),2);
}
function fourthDownFail(m,togo,g){
  var y=toGoal(m,num(m.gmlx_scrim));
  if(S.passed) say(one(['call/fourthMiss','extra/fourthPassStop']),3);
  else {
    var spotG=togo<=0.6?'spot/fourthAndInches':togo<=1.2?'spot/fourthAndOne':togo<=2.2?'spot/fourthAndTwo':'extra/fourthRunStop';
    say(one([spotG,'extra/fourthRunStop','call/fourthShort','call/turnover']),3);
  }
  cheer(['extra/stopRun','extra/stopPass']);
  endDrive(S.drive?S.drive.team:null,'downs',{own:y<50});
}
function boothsThird(){
  booth(['extra/thirdStop','extra/thirdFail','extra/thirdSwat','extra/thirdMiss','extra/thirdShortPass','spot/swarmThird','call/boothThird']);
}

/* ---------- the live play ------------------------------------------------- */
function watch(){
  var m=match();
  if(!m){
    if(S.cur||S.queue.length) stopAll();
    S.final=false; S.otSaid=false; S.otAt=0; S.welcomed=false; S.second=false; S.otFirst=false;
    S.state=-1; S.snap=null; S.over=true; S.rv=0; S.score=undefined; S.sig=0; S.teamLast={}; S.drive=null;
    S.stats=null;
    S.lineAt=0; S.fillAt=0; S.rvQ=0; S.last='';
    return;
  }
  if(!enabled()){ if(S.cur||S.queue.length) stopAll(); return; }
  var a=ctx(); if(!a||a.state!=='running') return;
  var q=quarter(m);
  welcome(m);
  scores(m);
  quarters(m,q);
  var b=ball(); if(!b) return;
  var st=num(b.gmlstate);
  if(st!==S.state) result(st);
  if(num(m.gmlstate)!==2) return;
  S.snapAt=S.snapAt||0;

  /* an interception that is being run back: the defender moves off the catch spot */
  if(S.picked&&!S.pickRet&&(st===9||st===5)&&carrier(b)&&S.pickX!=null&&Math.abs(num(b.x)-num(S.pickX))>25){
    S.pickRet=true;
    say(one(['call/pickReturn','call/pickReturn','extra/pickBreak']),2);
    cheer(['extra/pickVoices','extra.fansPick']);
    S.pickX=num(b.x);
  }
  if(st===5&&!S.done&&!kicking(m)){
    if(S.picked&&!S.pickRet&&carrier(b)){
      S.pickRet=true;
      say(one(['call/pickReturn','call/pickReturn','extra/pickBreak']),2);
      cheer(['extra/pickVoices','extra/fansPick']);
    }
    if(S.puntKick&&!S.puntRet&&carrier(b)){
      S.puntRet=true;
      say(one(['call/puntReturn','call/return','call/puntReturn']),2);
      cheer(['extra/returnO','extra/pump']);
    }
    if(S.passed&&!S.caught&&!kickoff(m)&&!S.picked){
      S.caught=true;
      var air=(num(b.x)-num(m.gmlx_scrim))*(num(m.gmldrivedir)||1)/20;
      var side=sideOf(m,b), deep=air>=17||S.deep;
      var catchG;
      if(deep){
        catchG=one(['extra/deepCatch','extra/deepCatch','extra/leapDeep','extra/leapDeep','call/catch','call/jump','call/roomCatch']);
        if(chance(0.35)) cheer(['extra/fansHit']);
      } else if(side==='M'){
        catchG=one(['call/catch','call/catch','call/middle','call/middle','call/deflectCatch','extra/cross','extra/cross','extra/quickIn','extra/quickCatch','extra/mediumCatch','extra/rebound','extra/slant','extra/comeback','extra/traffic','extra/tight','extra/tightShort','extra/back','extra/backMiddle','extra/checkdown']);
      } else {
        catchG=one(['call/catch','call/catch','call/sideline','extra/wideCatch','extra/quickOut','extra/boundary','extra/slotCatch','extra/comeback','extra/corner']);
      }
      var det=chance(0.4)?throwDetail(side,deep):null;
      say(det?[det,catchG]:catchG,2);
      if(S.quickRelease&&chance(0.4)) booth(['extra/hitch','extra/quickCatch','extra/quickIn','extra/quickOut']);
      else if(deep&&chance(0.35)) booth(['extra/beatBlitz','extra/bigYac','extra.hugePass']);
      if(chance(0.35)){
        var col=[];
        if(deep) col.push('extra/deepCatch','extra/leapDeep','extra/wideCatch','extra/wrCatch','extra/hugePass');
        if(side==='M') col.push('extra/shortSlant','extra/cross','extra/slotCatch','extra/teCatch','extra/quickIn','extra/traffic');
        if(side!=='M') col.push('extra/boundary','extra/wideCatch','extra/quickOut','extra/corner');
        if(S.quickRelease) col.push('extra/hitch','extra/quickCatch','extra/quickIn');
        if(deep) col.push('extra/beatBlitz','extra/bulletM','extra/lobM');
        col.push('extra/rbCatch','extra/teCatch','extra/traffic','extra/rbTarget','extra/teTarget');
        booth(col);
      }
    }
    if(S.catchX===null) S.catchX=num(b.x);
    var g=gain(m,b), c=carrier(b);
    if(c){
      if(S.passed&&S.caught) { if(S.recId==null) S.recId=num(b.gmlholder); }
      else if(isQB(c)) { S.qbId=num(b.gmlholder); if(!S.handoff) S.qbrId=num(b.gmlholder); if(Math.abs(num(b.y)-360)>110) S.moved=true; }
      else { S.rushId=num(b.gmlholder); }
    }
    if(kickoff(m)){
      S.liveX=num(b.x); S.liveDir=num(m.gmldrivedir)||1;
      if(!S.fielded){ S.fielded=true; S.kickRet=true; if(toGoal(m,num(b.x))>=80) say('call/return',1.8); }
      if(!S.brought&&g>=3){ S.brought=true; S.kickRet=true; say(one(['call/return','call/return','extra/breakaway']),1.8); }
      if(!S.kickRet&&g>=18){ S.kickRet=true; say(one(['call/room','extra/breakaway','extra/spaceJuke']),2); cheer(['extra/returnO','extra/pump']); }
    } else if(S.puntKick&&S.puntRet){
      S.liveX=num(b.x); S.liveDir=num(m.gmldrivedir)||1;
    }
    if(!kickoff(m)&&!S.kickRet&&!S.puntKick&&!S.puntRet&&!S.passed&&c){
      if(!isQB(c)&&!S.gave){
        S.gave=true; S.handoff=true;
        var dir=sideOf(m,b);
        var runCall;
        if(dir==='M') runCall=one(['spot/goMiddle','call/handoff','call/handoff','extra/inside']);
        else runCall=one([(dir==='R'?'extra/outsideR':'extra/outsideL'),'spot/goEdge','call/handoff','call/handoff']);
        say(runCall,2);
        if(chance(0.3)) cheer(['extra/runVoices','extra/goRun','extra/pump']);
      } else if(isQB(c)&&!S.gave){
        var gq=gain(m,b);
        if(gq>=1){ S.gave=true; S.qbRun=true; say(one(['extra/qbMarker','call/scramble','extra/shortQB','extra/medQB','extra/rollL','extra/rollR','call/escape']),2); }
        else if(!S.back&&S.snapAt&&performance.now()-S.snapAt>900){ S.back=true; if(chance(0.7)) say(one(['call/drop','call/pocket','call/check','extra/pullDown']),1.8); }
      }
    }
    if(S.passed&&c&&!S.picked){
      if(g>=25&&!S.yacBig){ S.yacBig=true; say(one(['call/room','extra/breakaway','extra/spaceJuke','call/juke']),2); cheer(['extra/pump','extra/fansHit']); booth(['extra/bigYac','extra/yacScore','extra/hugePass','extra/crossYac','extra/dragYac','extra/hitchYAC']); }
      else if(g>=14&&!S.yacMed){ S.yacMed=true; say(one(['call/room','spot/afterCutMed','extra/jukeFirst','extra/spaceJuke']),2); booth(['extra/bigYac','extra/yacScore','extra/hitchYAC','extra/crossYac','extra/dragYac']); }
    }
    if(S.handoff&&c){
      if(g>=12&&!S.runBig){ S.runBig=true; say(one(['call/room','extra/breakaway','extra/spaceJuke','extra/jukeFirst','call/rushLine']),2); cheer(['extra/runVoices','extra/runVoices','extra/pump']); booth(g>=30?['extra/rush20','extra/rush40','extra/longRun','extra/broken','extra/runScore']:['extra/broken','extra/rush20','extra/rush40','extra/rushGood','extra/longRun']); }
      else if(g>=1&&!S.rushSaid&&chance(0.35)){ S.rushSaid=true; say('call/rushLine',1.8); }
    }
    if(c&&!S.cut&&g>=3&&Math.abs(num(b.y)-360)>150){ S.cut=true; say(one(['call/sideline','extra/boundary','spot/goEdge']),1.8); }
    var tg=toGoal(m,num(b.x)), was=S.tg; S.tg=tg;
    if(c&&was!==null&&was>20&&tg<=20&&tg>10&&!S.red){ S.red=true; say(one(['call/red','call/red','extra/lateOne']),2); }
    if(S.passed&&c&&g>=9&&!S.runBig&&S.run<1){ S.run=1; say(one(['extra/rushGood','call/room','extra/jukeFirst','extra/medQB']),2); }
  }

  /* pre-snap and lineup: only when the ball is set */
  if(st!==0){ S.lineAt=0; return; }
  chore(m,b,dnOf(m),q);
}
function dnOf(m){ return num(m.gmldown); }

/* ---------- pre-snap ------------------------------------------------------ */
function chore(m,b,dn,q){
  var now=performance.now();
  if(!S.lineAt){ S.lineAt=now; S.fillRoll=Math.random(); }
  var o=num(m.gmlpossession), r=num(m.gmlscrimmage), k=num(m.gmlkicking);
  var key=[q,o,dn,Math.round(r),k].join('|');
  if(key===S.last){ idle(m,dn,q,now); return; }
  S.last=key;
  var s=scoresOf(m), togo=num(m.gmlyards), y=toGoal(m,num(m.gmlx_scrim));
  var newDrive=!S.drive||S.drive.team!==o;
  if(newDrive) S.drive={team:o,plays:1}; else S.drive.plays++;
  if(dn!==6) S.two=false;

  if(k===1||k===2){ kickSet(m,dn,q,togo,y,k); S.over=false; S.snap={o:o,dn:dn,r:r,togo:togo}; return; }
  if(dn===6){
    if(!S.two){
      S.two=true;
      var t;
      if(q>=5) t=one(['extra/tiedTwo','extra/otTwo','extra/trailTwo','extra/two']);
      else if(q===4&&Math.abs(s[0]-s[1])<=8) t=one(['extra/forceOT','extra/trailTwo','extra/lateTie','extra/two']);
      else t=one(['extra/earlyTwo','extra/two','extra/two']);
      if(t) say(t,2);
    }
    S.over=false; S.snap={o:o,dn:dn,r:r,togo:togo}; return;
  }
  if(dn<1||dn>5){ S.over=false; S.snap={o:o,dn:dn,r:r,togo:togo}; return; }

  if(q>=5&&!S.otFirst){ S.otFirst=true; say(one(['call/otFirst','extra/otTied','call/otFirst']),2); }

  if(dn===1){
    var p=S.snap;
    var converted=p&&!S.over&&p.o===o&&r-p.r>=p.togo-0.8;
    if(newDrive){
      S.red=false;
      var rec=lastDriveLine(o);
      if(rec&&(togo<=3||chance(0.55))) say(rec,2);
      else {
        var dd;
        if(y<=20){ S.red=true; dd=one(['call/red','call/red','call/down1']); }
        else if(late(m)&&Math.abs(s[0]-s[1])<=8) dd=one(['extra/lateOne','spot/mustScore','call/down1']);
        else dd=one(['call/down1','call/down1','call/cadence','extra/firstTen','call/down1','call/down1']);
        if(dd) say(dd,2);
      }
    } else if(converted){
      firstDownCall(m,p,togo,y,q);
    } else {
      var dd2=one(['call/down1','call/cadence']);
      if(dd2) say(dd2,1.8);
    }
    situation(m,s,q,y);
  } else {
    if(dn===4){
      if(S.snap&&S.snap.dn===3&&chance(0.55)) boothsThird();
      fourthCall(m,togo,y,q);
    } else downCall(m,dn,togo,y,q,s);
    situation(m,s,q,y);
  }
  S.over=false; S.snap={o:o,dn:dn,r:r,togo:togo};
  idle(m,dn,q,now);
}

function firstDownCall(m,p,togo,y,q){
  S.prev=S.prev||{};
  if(p.dn===4){
    say(one(['extra/fourthMade','extra/fourthMade','extra/fourthBig','extra/fourthCatch','call/first']),2);
    cheer(['extra/goRun']);
    return;
  }
  if(p.dn===3&&chance(0.6)){ say(one(['call/bigThird','call/first','call/first']),2); return; }
  var g;
  if(y<=6) g=one(['extra/firstGoal','extra/firstGoal','call/goal1']);
  else if(S.prev.type==='qbrun') g=one(['extra/firstQB','extra/qbMarker','spot/qbShort','call/first','call/first']);
  else if(S.prev.type==='run') g=one(['call/firstRush','call/firstRush','call/first','call/bigFirst','extra/jukeFirst','extra/moved']);
  else g=one(['call/first','call/first','call/bigFirst','call/first','extra/moved','extra/jukeFirst']);
  if(g) say(g,2);
  if(chance(0.3)) booth(['extra/moved','extra/rushGood','extra/broken','extra/rushMed','extra/spaceJuke']);
}

function downCall(m,dn,togo,y,q,s){
  var prev=S.prev||{};
  if(dn===2){
    if(!chance(0.55)) return;
    var g;
    if(y<=togo+0.5) g=one(['call/goal2','call/down2','call/short2']);
    else if(prev.type==='sack') g=one(['extra/secondSack','call/down2','call/short2','call/long2']);
    else if(prev.type==='incomplete') g=one(['call/secondMiss','call/down2','call/down2']);
    else if(prev.type==='run') g=one(['extra/secondRun','call/down2','call/short2','call/long2']);
    else if(prev.type==='pass') g=one(['extra/secondPass','call/down2','call/short2','call/long2']);
    else if(togo<=3) g=one(['call/short2','call/short2','call/down2']);
    else if(togo>=7) g=one(['call/long2','call/long2','call/down2']);
    else g=one(['call/down2','call/down2','extra/secondRun','extra/secondPass']);
    if(g) say(g,2);
    return;
  }
  if(dn===3){
    if(!chance(0.7)) return;
    var goals=y<=togo+0.5;
    var gg, prevRun=prev.type==='run'||prev.type==='qbrun';
    if(goals) gg=one(['extra/thirdGoal','call/goal3','call/down3']);
    else if(prev.type==='sack') gg=one(['extra/thirdSack','call/down3']);
    else if(togo<=3) gg=one(['call/down3','call/down3','extra/thirdShortRun','extra/thirdRush','call/thirdShort']);
    else if(togo>=7) gg=one(['extra/thirdLong','extra/thirdLong','call/down3','call/down3']);
    else if(prev.type==='incomplete') gg=one(['extra/thirdMiss','extra/thirdSwat','call/down3']);
    else gg=one(['call/down3','call/down3','extra/thirdRun','extra/thirdRush','extra/thirdShortPass','extra/thirdShortRun']);
    if(prevRun&&chance(0.3)) gg=one([gg,'extra/thirdRun','extra/thirdRush','extra/thirdShortRun']);
    if(q>=4&&Math.abs(s[0]-s[1])<=8&&chance(0.35)) gg=one(['call/critical','extra/lateOne',gg]);
    if(gg) say(gg,2);
    return;
  }
}
function fourthCall(m,togo,y,q){
  if(!chance(0.9)) return;
  var g;
  if(togo<=0.6) g=one(['call/inches','call/inches','extra/inches']);
  else if(late(m)) g=one(['extra/lateFourth','extra/lateFourth','extra/goFourth','call/down4']);
  else if(y>=70) g=one(['extra/ownFourth','extra/ownOne','call/down4','extra/goFourth']);
  else if(y>=35) g=one(['extra/midFourth','extra/longFourth','call/down4','extra/goFourth']);
  else if(y<=togo+0.5) g=one(['call/goal4','extra/goFourth','call/down4']);
  else g=one(['extra/deepFourth','extra/goFourth','call/down4','extra/deepFourth']);
  if(g) say(g,2);
  if(chance(0.45)) cheer(['extra/stopRun','extra/stopPass']);
  if(chance(0.4)) booth(['extra/longFourth','extra/midFourth','extra/deepFourth','extra/ownFourth','extra/ownOne','extra/fourthOne']);
}
function kickSet(m,dn,q,togo,y,k){
  if(k===2){
    say(one(['call/puntSet','call/puntSet','call/puntFourth','call/puntFourth']),2);
    if(chance(0.4)) say(one(['call/pin','call/puntSet']),1.8);
    return;
  }
  if(dn===6){ say(one(['call/setPAT','call/setPAT','call/pat']),2); return; }
  if(q>=5){ say(one(['call/otKick','call/setFG','call/setFG']),2); return; }
  say(one(['call/setFG','call/setFG','call/setFG']),2);
  if(togo<=1) booth(['extra/fourthOne','extra/longFG','extra/missChip']);
  else if(y>=47) booth(['extra/longFG','extra/missShort','extra/missChip']);
  else if(chance(0.4)) booth(['extra/longFG','extra/missPost']);
}
function situation(m,s,q,y){
  var d=Math.abs(s[0]-s[1]);
  if(q>=4&&d<=8&&!S.lateOne&&chance(0.5)){ S.lateOne=true; booth(['extra/lateOne','spot/mustScore']); }
  if(q>=4&&d<=8&&chance(0.3)) cheer(['extra/redZone','extra/stopRun','extra/stopPass','extra/pump']);
}

/* quiet moments: a pre-snap word now and then, never over a call */
var FILL={
  form:['extra/bunch','extra/empty','extra/gun','extra/pistol','call/check','call/cadence','extra/firstTen','extra/blitzShow'],
  crowd:['extra/pump','extra/redZone','extra/stopRun','extra/stopPass','extra/goRun','extra/goPass','extra/returnO','extra/kickFans'],
  talk:['extra/threeOut','extra/closeQ3','extra/zeroQ3','extra/tieQ3']
};
function idle(m,dn,q,now){
  if(S.cur||S.queue.length) return;
  if(dn<1||dn>4) return;
  if(now-S.lineAt<2400||now-(S.spokeAt||0)<2600||now-(S.fillAt||-1e9)<20000||S.fillRoll>0.55) return;
  var pool=chance(0.45)?FILL.form.slice():chance(0.55)?FILL.crowd.slice():FILL.talk.slice();
  pool=pool.filter(has).filter(function(g){ return !S.usedFill[g]; });
  if(!pool.length){ S.usedFill={}; pool=FILL.form.concat(FILL.crowd,FILL.talk).filter(has); }
  if(!pool.length) return;
  var g=pool[Math.floor(Math.random()*pool.length)];
  S.fillAt=now; S.fillRoll=1; S.usedFill[g]=1;
  if(CROWD[g]){ say(g,1.2); return; }
  if(ANALYST[g]){
    if(performance.now()-(S.boothAt||-1e9)<12000) return;
    S.boothAt=performance.now(); say(g,1.4); return;
  }
  say(g,1.8);
}

/* ---------- hooks --------------------------------------------------------- */
function hook(name,fn){
  root.RBC27.hook(name,'audio/commentary',function(native){
    return function(){ try{ fn(); }catch(e){ S.err=name+' '+e; } return native.apply(this,arguments); };
  });
}
root.RBC27.matchEnd.listen('audio/commentary',{before:finish});
hook('s_do_timeout',function(){
  var m=match(); if(!m) return;
  say(one(['call/timeout','call/timeout','call/offTimeout','call/defTimeout']),2);
  if(chance(0.4)) booth(['extra/lateFourth','extra/ownFourth']);
});
hook('s_punt',function(){
  var m=match(); if(!m) return;
  if(chance(0.6)) say(one(['call/puntFourth','call/puntSet']),2);
});
setInterval(function(){ try{ watch(); }catch(e){ S.err='watch '+(e&&e.stack||e); } }, 60);
})(window);
