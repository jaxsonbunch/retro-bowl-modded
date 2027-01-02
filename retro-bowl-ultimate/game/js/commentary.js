/* RBC27 play-by-play commentary: one announcer, general calls only (no school
 * or player names), in every mode. Adapted from the RBH v22 play-by-play
 * player. It watches the ball and the match and never changes either.
 * Switch: COMMENTARY on the options page; SOUND FX off also silences it. */
(function(root){
'use strict';
if(!root||!root.RBC27||root.__rbc27Commentary) return;
root.__rbc27Commentary=true;
root.RBC27.feature({id:'commentary',area:'audio',name:'Play-by-play commentary',setting:'commentary',online:'both'});
var CLIPS=new Set(["alltheway","at10","at10_r","at20","at20_r","away","backtothrow","ballgame","ballgame_r","ballis","bandfired","battling","biggain","biggain_r","bigone","booming","booming_r","breaking","bringing","brought","caught","caught_r","chains","champions","champline","cheer","control","couldnthang","crowdloving","cutout","cutout_r","deep","deep_r","defcomes","defcomes_r","dialup","digging","dominant","doneit","doneit_r","down","downmid","downmid_r","dragged","endquarter","energy","enough","everyplay","falls","fields","finish","finish2","fires","fires_r","firstdown","firstgoal","firstten","fourth","fourth_r","fridaynight","ften","fumble","givesback","goingfortwo","goingfortwo_r","good","good_r","goodnight","gotit","gotit_r","gotroom","gotto","gotto_r","greatreturn","halftime","handsoff","handsoff_r","hauls","hauls_r","heartbreaker","held","herekick","herekick_r","herekickoff","heresthrow","heresthrow_r","herewego","hit","hit_r","huddle","inches","incomplete","incomplete_r","intercepted","justshort","justwide","justwide_r","keeping","kickunit","kickup","kickup_r","kidding","knocking","knocking_r","lane","lead","lead_r","letsfly","letsfly_r","lineup","lineupfg","listen","listen_r","long2","long3","longone","lookgo","lookgo_r","lookout","loose","makes","makes_r","minute","minute_r","missed","missed_r","money","money_r","movingon","n1","n10","n11","n12","n13","n14","n15","n16","n17","n18","n19","n2","n20","n21","n22","n23","n24","n25","n26","n27","n28","n29","n3","n30","n31","n32","n33","n34","n35","n36","n37","n38","n39","n4","n40","n41","n42","n43","n44","n45","n46","n47","n48","n49","n5","n50","n6","n7","n8","n9","needfast","needplay","night","nobody","nobody_r","nobodyleaving","nobodythere","nogood","nogood_r","notmuch","notmuchreturn","nowhere","nowhere_r","offenseline","oh","ohno","ohwow","omg","ondowns","outbounds","overthrown","overtime","overtime_r","packed","pickeddef","pickeddef_r","pickedoff","punt","q2","q4","qbtrouble","qbtrouble_r","quick","quick_r","redzone","rkidding","sacked","safety","safety_r","seasonends","seconddown","secondhalf","setkick","short2","short3","startat","stillfeet","stillfeet_r","stopped","student","stuffed","stuffed_r","survive","t_a","t_a_r","t_end","t_end_r","t_house","t_house_r","t_in","t_in_r","t_scores","t_scores_r","t_six","t_six_r","t_what","t_what_r","takeover","td1","td1_r","third","tie","tie_r","timeout","touchback","tough","unbelievable","underway","underway_r","upmiddle","welcome","whatagame","whatagame_r","whatagrab","whatagrab_r","whatathrow","whatathrow_r","whatawin","whoa","wingohome","wire","wrapped","xpgood","xpmiss","y1","y10","y11","y12","y13","y14","y15","y16","y17","y18","y19","y2","y20","y21","y22","y23","y24","y25","y26","y27","y28","y29","y3","y30","y31","y32","y33","y34","y35","y36","y37","y38","y39","y4","y40","y41","y42","y43","y44","y45","y46","y47","y48","y49","y5","y50","y6","y7","y8","y9","zips","zips_r"]);
var S={log:[],buf:{},size:{},order:[],cur:null,next:null,err:null,snap:null,over:true,last:'',state:-1,passed:false,done:false,run:0,catchX:null,rv:0};
root.rbuCommentary=S; S.played=[]; S.recent=[];
/* everyday calls he sometimes lets go by, so he is not talking over every snap */
var QUIET={heresthrow:.35,letsfly:.35,fires:.35,handsoff:.3,upmiddle:.3,givesback:.3,brought:.2,hit:.2,down:.2,wrapped:.2,dragged:.2,herekick:.2};
function duck(){}
/* breath between two clips of one call: a yard line runs straight on, a reaction gets a beat */
var REACT=/^(oh|ohwow|whoa|ohno|lookout|rkidding|kidding|unbelievable)$/;
var LEADIN=/^(takeover|ballis|ften|startat|firstten)(_r)?$/;
/* a lead-in running into a yard number stops as soon as the last word is out, without the drawn-out tail */
var NAMEY=/^(br|nm|bx)_/;
/* which part of a clip to play: lead-ins drop their drawn-out tail, and both sides of a school's name are cut close */
function clipEnd(b,name,prev,next,e){
  var from=e.from, to=e.from+e.dur, fade=0.02, lead=LEADIN.test(name)&&/^(y|n)\d+(_r)?$/.test(next||'');
  var joinIn=!!prev&&(NAMEY.test(prev)||NAMEY.test(name)), joinOut=!!next&&(NAMEY.test(next)||NAMEY.test(name));
  if(!lead&&!joinIn&&!joinOut) return {from:from,dur:to-from,fade:fade};
  var d=b.getChannelData(0), sr=b.sampleRate, peak=0, i, a=0, z=d.length-1;
  for(i=0;i<d.length;i++){ var v=Math.abs(d[i]); if(v>peak) peak=v; }
  var th=peak*(lead?0.08:0.06);
  while(a<d.length-1&&Math.abs(d[a])<th) a++;
  while(z>a&&Math.abs(d[z])<th) z--;
  if(joinIn) from=Math.max(from,a/sr-0.012);
  if(joinOut||lead){ to=Math.min(to,z/sr+(lead?0.015:0.025)); fade=lead?0.06:0.045; }
  if(lead&&/^ballis/.test(name)) to=Math.min(to,0.83);   /* he holds "is..." for a long time */
  return {from:from,dur:to-from,fade:fade};
}
function gap(prev,next){
  prev=prev.replace(/_r$/,''); next=next.replace(/_r$/,'');   /* his calm takes join the same way */
  if(/^(y|n)\d+$/.test(next)&&LEADIN.test(prev)) return -0.05;   /* the number overlaps the tail of the lead-in */
  if(REACT.test(prev)) return 0.15;
  if(NAMEY.test(prev)&&NAMEY.test(next)) return -0.035;   /* a bridge and a name are one sentence */
  if(NAMEY.test(prev)||NAMEY.test(next)) return 0.05;
  return 0.16;
}
/* where the talking starts and stops inside a clip, so joins don't carry its silent edges */
function edges(b){
  if(b._e) return b._e;
  var d=b.getChannelData(0), n=d.length, peak=0, i;
  for(i=0;i<n;i++){ var v=Math.abs(d[i]); if(v>peak) peak=v; }
  var th=peak*0.025, a=0, z=n-1;
  while(a<n-1&&Math.abs(d[a])<th) a++;
  while(z>a&&Math.abs(d[z])<th) z--;
  var from=Math.max(0,a/b.sampleRate-0.008), to=Math.min(b.duration,z/b.sampleRate+0.025);
  return (b._e={from:from,dur:to-from});
}
function num(v){ v=Number(v); return isNaN(v)?0:v; }
function match(){ try{ return root.RBC27.controller()||null; }catch(e){ return null; } }
function master(){ try{ return root.RBC27.master()||null; }catch(e){ return null; } }
function ball(){ try{ return root.GetWithArray(root.global.gmlmaster_ball)[0]||null; }catch(e){ return null; } }
function option(k){ try{ var m=master(); return num(root.ds_map_find_value(m.gmlmap_options,k)); }catch(e){ return 0; } }
function enabled(){ return !!root.RBC27.on('commentary')&&option('op_soundfx')>0; }
function ctx(){ return typeof g_WebAudioContext!=='undefined'?g_WebAudioContext:null; }
function has(k){ return CLIPS.has(k); }
/* a random call among those recorded */
function pick(){
  var a=[].filter.call(arguments,has); if(!a.length) return arguments[0];
  var fresh=a.filter(function(k){ return S.recent.indexOf(k)<0; }); if(fresh.length) a=fresh;
  return a[Math.floor(Math.random()*a.length)];
}
/* yards from a spot to the goal the offense is heading for */
function toGoal(m,x){ var d=num(m.gmldrivedir)||1; return ((d>0?2300:300)-num(x))*d/20; }
/* Voice 3 has calm re-takes (name_r) of some clips. The shouted original is kept for big moments. */
var BIG=/^(td\d|t_\w+|champions|whatawin|survive|alltheway|nobody|breaking|omg|intercepted|pickedoff|pickeddef|unbelievable|kidding|finish2)$/;
var PLAIN=/^(y\d+|n\d+|takeover|ballis|ften|firstten|startat)$/;
function hype(keys){
  var chance=0.12, m=match();
  if(keys.some(function(k){ return BIG.test(k); })) chance=0.7;
  else if(m&&num(m.gmlquarter)>=4&&m.gmlteam_score&&Math.abs(num(m.gmlteam_score[0])-num(m.gmlteam_score[1]))<=8) chance=0.4;
  return Math.random()<chance;
}
/* Decoded speech is far bigger than its mp3. Keeping every clip ever played
   runs a phone out of memory, so only the most recently used ones stay. */
var KEEP=(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||navigator.maxTouchPoints>1?12:48)*1048576;
function touch(k){
  var i=S.order.indexOf(k); if(i>=0) S.order.splice(i,1); S.order.push(k);
}
function trim(k,b){
  S.size[k]=b.length*b.numberOfChannels*4;
  var total=S.order.reduce(function(n,x){ return n+(S.size[x]||0); },0);
  for(var i=0;total>KEEP&&i<S.order.length;){
    var old=S.order[i];
    if(old===k||!S.size[old]){ i++; continue; }
    total-=S.size[old]; delete S.size[old]; delete S.buf[old]; S.order.splice(i,1);
  }
}
function load(k,loud){
  var a=ctx(); if(!a) return Promise.reject(new Error('no audio'));
  if(!has(k)) k='td1';
  if(!loud||PLAIN.test(k)){ if(has(k+'_r')) k+='_r'; }
  S.played.push(k); if(S.played.length>300) S.played.shift();
  if(!S.buf[k]){
    S.buf[k]=fetch('commentary/'+k+'.mp3').then(function(r){ if(!r.ok) throw new Error(r.status+' '+k); return r.arrayBuffer(); })
      .then(function(data){ return new Promise(function(res,rej){ a.decodeAudioData(data,res,rej); }); })
      .then(function(b){ trim(k,b); return b; });
    S.buf[k].catch(function(){ delete S.buf[k]; });
  }
  touch(k);
  return S.buf[k];
}
function stop(){
  var c=S.cur; S.cur=null; S.next=null; if(!c) return;
  var a=ctx();
  c.srcs.forEach(function(v){ v.src.onended=null; try{ v.g.gain.setTargetAtTime(0,a.currentTime,0.02); v.src.stop(a.currentTime+0.08); }catch(e){} });   /* a short fade, never a click */
}
/* pri 1 = chatter, 2 = action, 3 = result. Only a result (or anything, over filler) cuts him off
   mid-sentence; the rest wait their turn. */
function say(keys,pri){
  keys=[].concat(keys).filter(Boolean).filter(function(k){ return has(k)||/^td\d$/.test(k); });
  if(!keys.length) return;
  if(!enabled()) return;
  var a=ctx(); if(!a||a.state!=='running') return;
  if(S.cur){
    if(pri>S.cur.pri&&(pri>=3||S.cur.pri<1)) stop();
    else { if(pri>=2&&(!S.next||pri>=S.next.pri)) S.next={keys:keys,pri:pri,t:performance.now()}; return; }
  }
  if(keys.length===1&&QUIET[keys[0]]&&Math.random()<QUIET[keys[0]]) return;
  var loud=hype(keys);
  S.recent=S.recent.concat(keys).slice(-16);
  S.log.push(keys.join('+')); if(S.log.length>300) S.log.shift();
  var me=S.cur={pri:pri,srcs:[]};
  if(loud) S.loudAt=performance.now();
  duck(true);
  function done(){
    if(S.cur!==me) return; S.cur=null; S.spokeAt=performance.now(); if(loud) S.loudAt=S.spokeAt;
    var n=S.next; S.next=null; if(n&&performance.now()-n.t<3500) say(n.keys,n.pri); else duck(false);
  }
  /* decode the whole call first, then lay the clips on the audio clock so the joins are even */
  var names=[];
  Promise.all(keys.map(function(k,n){ var p=load(k,loud); names[n]=S.played[S.played.length-1]; return p; })).then(function(bufs){
    if(S.cur!==me) return;
    var t=a.currentTime+0.02;
    bufs.forEach(function(b,n){
      var src=a.createBufferSource(), g=a.createGain(); g.gain.value=1; src.buffer=b; src.connect(g); g.connect(a.destination);
      if(n) t+=gap(names[n-1],names[n]);
      var e=clipEnd(b,names[n],names[n-1],names[n+1],edges(b)), fo=Math.min(e.fade,e.dur/4);
      g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(1,t+0.004); g.gain.setValueAtTime(1,t+e.dur-fo); g.gain.linearRampToValueAtTime(0,t+e.dur);
      me.srcs.push({src:src,g:g}); src.start(t,e.from,e.dur); t+=e.dur;
      if(n===bufs.length-1) src.onended=done;
    });
  }).catch(function(e){ S.err=String(e); done(); });
}
S.say=say;
function live(){ return match(); }
function kickoff(m){ return num(m.gmldown)===99; }
function kicking(m){ return !!num(m.gmlkicking); }
/* yards the ball carrier has gone past the line of scrimmage (or past the catch, on a kickoff) */
function gain(m,b){ var from=kickoff(m)?S.catchX:num(m.gmlx_scrim); if(from===null) return 0; return (num(b.x)-from)*(num(m.gmldrivedir)||1)/20; }
function carrier(b){ try{ if(!(num(b.gmlholder)>0)) return null; var L=root.GetWithArray(b.gmlholder); return (L&&L[0])||null; }catch(e){ return null; } }
function isQB(p){ return !!p&&num(p.gmlposition)===1; }
function fresh(){ S.passed=false; S.caught=false; S.done=false; S.run=0; S.cut=false; S.tg=null; S.fumbled=false; S.trouble=false; S.catchX=null; S.gave=false; S.back=false; S.snapAt=0; }
function result(st){
  var m=live(), b=ball(); if(!m||!b) return;
  var prev=S.state; S.state=st; if(st===prev) return;
  if(st===4){ tackled(); return; }
  if(st===13){ S.done=true; S.fumbled=true; say(react(0.5,['lookout','whoa','ohno'],pick('fumble','loose')),3); return; }
  if(st===0){ fresh(); return; }
  if(st===3){
    if(kickoff(m)){
      var q=num(m.gmlquarter), sc=m.gmlteam_score||[0,0];
      if(q===1&&!S.started&&!num(sc[0])&&!num(sc[1])){ S.started=true; say('underway',2); }
      else if(q===3&&!S.second){ S.second=true; say(pick('secondhalf','underway'),2); }
      else say(pick('herekickoff','herekick','booming'),1);
      S.over=true; S.fielded=false; S.brought=false; }
    else if(kicking(m)){ var punt=num(m.gmldown)<=4&&num(m.gmlscrimmage)<0; say(punt?pick('punt','booming'):kickoff(m)?'herekick':pick('herekick','kickup'),2); if(punt) S.over=true; }
    else if(!S.passed&&(prev===5||prev===2||prev===1)){ S.passed=true;
      var quick=S.snapAt&&performance.now()-S.snapAt<900;
      say(quick?pick('quick','quick','heresthrow'):pick('heresthrow','letsfly','fires'),2); }
  }
  else if(st===5){
    S.catchX=num(b.x);
    if(!S.passed&&!kickoff(m)&&!kicking(m)) S.snapAt=performance.now();   /* the quarterback has the snap */
  }
  else if(st===6){ S.done=true; S.over=true; say(num(m.gmldown)===6?'good':react(0.3,['ohwow','unbelievable','kidding'],pick('td1','td2','td3','t_a','t_in','t_six','t_house','t_end','t_scores','t_what')),3);   /* a two-point try is not a touchdown */ }
  else if(st===7){ S.done=true; say(pick('incomplete','couldnthang','falls','nobodythere'),3); }
  else if(st===8){ S.done=true; say(S.passed&&prev===3&&!S.caught&&!carrier(b)?'overthrown':pick('stopped','outbounds'),2);   /* out of bounds with the ball in hand is not an overthrow */ }
  else if(st===9){ S.done=true; S.over=true; say(react(0.4,['ohno','whoa','rkidding'],pick('intercepted','pickedoff','pickeddef')),3); }
  else if(st===10){ S.over=true; if(S.fumbled) say('defcomes',3); }
  else if(st===11){ if(!S.done){ S.done=true; say(pick('sacked','gotto'),3); } }
  else if(st===12){ S.done=true; S.over=true; say('safety',3); }
  else if(st===14){ S.over=true; say(num(m.gmldown)===6&&has('xpgood')?'xpgood':pick('good','downmid'),3); }
  else if(st===15){ S.over=true; if(num(m.gmldown)===6&&has('xpmiss')) say('xpmiss',3); else say(Math.abs(num(b.y)-360)>50?pick('nogood','missed','justwide'):pick('nogood','missed'),3); }
  else if(st===20){ S.over=true; say('touchback',2); }
}
function tackled(){
  var m=live(), b=ball(); if(!m||!b||S.done||kicking(m)) return;
  S.done=true; var st=num(b.gmlstate);
  if(st===11){ say(pick('sacked','down','gotto'),3); return; }
  
  if(!kickoff(m)&&!S.passed&&isQB(carrier(b))&&gain(m,b)<-1){ say(pick('sacked','down','gotto'),3); return; }
  var g=gain(m,b);
  if(kickoff(m)&&has('greatreturn')){
    if(g>=25){ say('greatreturn',2); return; }
    if(g<12){ say(pick('notmuchreturn','brought'),2); return; }
  }
  S.short=!kickoff(m)&&g<2;
  var call;
  if(!kickoff(m)&&g<=0) call=pick('stopped','hit','stuffed','nowhere');
  else if(!kickoff(m)&&g<2) call=pick('stopped','hit','wrapped');
  else if(g>=15) call=pick('brought','biggain','biggain','dragged');
  else call=pick('brought','brought','hit','down','wrapped','dragged');
  say(g>=15?react(0.35,['oh','whoa'],call):call,2);
}
/* clock, downs and drives */
function watch(){
  var m=match(); if(!m){ S.final=false; S.otSaid=false; S.otAt=0; S.welcomed=false; S.started=false; S.second=false; S.stage=null; if(S.snap){ stop(); S.snap=null; S.over=true; S.rv=0; S.opened=0; S.state=-1; S.score=undefined; S.away=false; S.minute=false; S.red=false; S.knock=false; S.short=false; S.lineupAt=0; S.filledAt=0; S.welcomed=false; S.started=false; S.second=false; S.stage=null; S.unit=false; } return; }
  if(!enabled()){ if(S.cur) stop(); S.snap=S.snap||{o:0,dn:0,r:0,togo:0}; return; }
  if(!S.cur) duck(false);
  var q=num(m.gmlquarter);
  welcome(m);
  scores(m);
  if(!S.minute&&q===4&&num(m.gmlminutes)===0&&num(m.gmlseconds)>0&&num(m.gmlstate)===2){ S.minute=true; say('minute',2); }
  if(S.rv&&q>S.rv){ var end=q>=5?[]:[q===3?'halftime':'endquarter'];
    if(q===2&&has('q2')) end.push('q2');
    if(q===4&&has('q4')) end.push('q4');
    if(q===4&&Math.abs(num(m.gmlteam_score[0])-num(m.gmlteam_score[1]))<=8) end.push('whatagame');
    if(end.length) say(end,3); if(q===3||q>=5) S.over=true; }
  S.rv=q;
  /* the engine moves to "quarter 5" whenever regulation ends, overtime or not: wait for a real tied lineup before saying it */
  var bl=ball(), tied=m.gmlteam_score&&num(m.gmlteam_score[0])===num(m.gmlteam_score[1]);
  if(q>=5&&tied&&!S.final&&!S.otSaid&&num(m.gmlstate)===2&&bl&&num(bl.gmlstate)===0){
    if(!S.otAt) S.otAt=performance.now();
    else if(performance.now()-S.otAt>1500){ S.otSaid=true; say('overtime',3); }
  } else S.otAt=0;
  var b=ball(); if(!b) return; var st=num(b.gmlstate), dn=num(m.gmldown);
  if(st!==S.state) result(st);   /* a score leaves the live state at the same moment */
  if(num(m.gmlstate)!==2) return;
  if(st===5&&!S.done&&!kicking(m)){
    /* a catch changes the ball without going through the result function, so it is picked up here */
    if(S.passed&&!S.caught&&!kickoff(m)){ S.caught=true; say((num(b.x)-num(m.gmlx_scrim))*(num(m.gmldrivedir)||1)/20>=20&&has('omg')&&Math.random()<0.6?'omg':pick('caught','gotit','whatagrab','hauls','makes','whatathrow','money'),2); }
    if(S.catchX===null) S.catchX=num(b.x);
    var g=gain(m,b), c=carrier(b);
    if(kickoff(m)){
      if(!S.fielded){ S.fielded=true; if(toGoal(m,b.x)>=85) say('fields',1); }
      if(!S.brought&&g>=3){ S.brought=true; say('bringing',1); }
    }
    if(!kickoff(m)&&!S.passed&&c){
      if(!isQB(c)&&!S.gave){ S.gave=true; say(pick('handsoff','upmiddle','givesback'),2); }
      else if(isQB(c)&&!S.gave&&g>=1){ S.gave=true; say('keeping',2); }
      else if(isQB(c)&&!S.gave&&!S.back&&S.snapAt&&performance.now()-S.snapAt>800){ S.back=true; if(Math.random()<0.7) say(pick('backtothrow','deep'),1); }
    }
    if(c&&!S.cut&&g>=3&&Math.abs(num(b.y)-360)>150){ S.cut=true; say('cutout',1); }
    var tg=toGoal(m,b.x), was=S.tg; S.tg=tg;
    if(c&&was!==null&&g>=5){ if(was>20&&tg<=20&&tg>10) say('at20',2); else if(was>10&&tg<=10&&tg>0) say('at10',2); }
    if(S.run<1&&g>=9){ S.run=1; say(pick('gotroom','lane'),2); }
    else if(S.run<2&&g>=20){ S.run=2; say(pick('breaking','lookgo','stillfeet'),2); }
    else if(S.run<3&&g>=34){ S.run=3; say(pick('nobody','alltheway'),2); }
  }
  /* "going for two" waits for the snap: down 6 is also showing while the choice is still open */
  if(dn!==6) S.two=false;
  else if(!S.two&&!kicking(m)&&(st===2||st===5)){ S.two=true; say('goingfortwo',2); }
  if(!kicking(m)||kickoff(m)) S.unit=false;
  else if(!S.unit&&st>=0&&st<=2){ S.unit=true; say(dn<=4?pick('kickunit','lineupfg'):'kickunit',2); }
  if(dn!==4) S.four=false;
  else if(!S.four&&!kicking(m)&&(st===2||st===5)){ S.four=true; say('fourth',2); }
  if(!S.trouble&&!S.passed&&!S.done&&!S.gave&&!kickoff(m)&&!kicking(m)&&(st===1||st===2||st===5)&&S.snapAt&&performance.now()-S.snapAt>4000){ S.trouble=true; say('qbtrouble',1); }
  if(st!==0){ S.lineupAt=0; return; }
  
  filler(m,dn);
  var o=num(m.gmlpossession), r=num(m.gmlscrimmage), key=[q,o,dn,Math.round(r)].join('|');
  if(key===S.last) return; S.last=key;
  if(dn===6){ S.over=true; return; }
  if(dn<1||dn>4) return;
  var p=S.snap, yd=Math.max(1,Math.min(50,Math.round(50-Math.abs(r))));
  var togo=Math.round(num(m.gmlyards));
  if(dn===1){
    var same=p&&!S.over&&p.o===o;
    if(same&&r-p.r>=p.togo-0.6){
      var call=[pick('firstdown','chains','enough')]; if(togo===10&&Math.random()<0.5) call=call.concat(spot(yd,true));
      situation(m,call); say(call,2);
    } else if(!same||p.dn!==1){
      var open=(p&&!S.over&&p.dn===4?['ondowns']:[]).concat(drive(yd));
      S.red=false; S.knock=false; situation(m,open); say(open,2);
    }
  }
  else if(dn>1) downCall(m,dn,togo);
  else if(!S.knock&&toGoal(m,m.gmlx_scrim)<=5){ S.knock=true; say('knocking',2); }
  S.over=false; S.snap={o:o,dn:dn,r:r,togo:togo};
}
/* extra line for a first down near the goal */
function situation(m,call){
  var tg=toGoal(m,m.gmlx_scrim);
  if(tg<=10&&has('firstgoal')) call.push('firstgoal');
  else if(tg<=20&&!S.red&&has('redzone')){ S.red=true; call.push('redzone'); }
}
/* a new drive */
function drive(yd){ return spot(yd,false); }
/* tie, lead change, blowout */
function scores(m){
  var sc=m.gmlteam_score; if(!sc) return;
  var a=num(sc[0]), b=num(sc[1]), d=a-b, sig=d>0?1:d<0?-1:0, key=a+'-'+b;
  if(S.score===undefined){ S.score=key; S.sig=sig; return; }
  if(key===S.score) return; S.score=key;
  var turned=sig!==S.sig, big=!turned&&!S.away&&Math.abs(d)>=17; if(turned) S.sig=sig; if(big) S.away=true;
  if(turned) say(sig?'lead':'tie',3); else if(big) say('away',3);
}
/* filler for the quiet moments: only at a lineup, only when nothing else is talking, and no line again until its group is used up */
var FILL={
  any:['night','crowdloving','listen','bandfired','battling','energy','cheer','packed'],
  presnap:['herewego','offenseline','digging','dialup','bigone','needplay'],
  quiet:['notmuch','held','lineup','huddle'],
  close:['wire','nobodyleaving','everyplay','finish'],
  ahead:['control','longone','needfast']
};
S.used={};
function filler(m,dn){
  var now=performance.now();
  if(!S.lineupAt){ S.lineupAt=now; S.fillRoll=Math.random(); return; }
  if(S.cur||dn<1||dn>4||!m.gmlteam_score) return;
  if(now-S.lineupAt<2500||now-(S.spokeAt||0)<2500||now-(S.filledAt||-1e9)<22000||S.fillRoll>0.6) return;
  var q=num(m.gmlquarter), d=Math.abs(num(m.gmlteam_score[0])-num(m.gmlteam_score[1])), late=q>=4;
  var group=S.short?'quiet':late&&d<=8?'close':d>=17?'ahead':pick2(['any','any','presnap']);
  var pool=FILL[group].filter(function(k){ return has(k)&&!(k==='needfast'&&late&&num(m.gmlminutes)===0); });
  if(!pool.length) return;
  var fresh=pool.filter(function(k){ return !S.used[k]; });
  if(!fresh.length){ pool.forEach(function(k){ delete S.used[k]; }); fresh=pool; }
  var k=pick2(fresh); S.used[k]=true; S.filledAt=now; S.fillRoll=1; S.short=false;
  say(k,0.5);
}
function pick2(a){ return a[Math.floor(Math.random()*a.length)]; }
/* where the ball is: whole phrases ("At the ...") when the voice has them, else a lead-in plus a bare number */
function spot(yd,first){
  if(!has('y'+yd)) return first?['firstten','n'+yd]:['startat','n'+yd];
  return [first?'ften':pick('takeover','ballis'),'y'+yd];
}
/* now and then a short reaction in front of a big call */
function react(chance,keys,call){
  var a=keys.filter(has);
  return a.length&&Math.random()<chance?[pick2(a)].concat(call):[].concat(call);
}
/* second, third and fourth down: say how far there is to go */
function downCall(m,dn,togo){
  var yards=num(m.gmlyards), goal=toGoal(m,m.gmlx_scrim)<=togo+0.5, size=togo>=7?'long':togo<=3?'short':'';
  if(dn===4&&yards<1&&has('inches')) return say('inches',2);
  if(!goal&&yards<=1&&has('justshort')&&Math.random()<0.7) return say('justshort',2);
  if(dn===2&&Math.random()<0.55){ var a=size==='long'?'long2':size==='short'?'short2':null; return say(a&&Math.random()<0.6?[a]:['seconddown'],2); }
  if(dn===3&&Math.random()<0.7) say(size==='long'?pick('long3','third'):size==='short'?pick('short3','third'):'third',2);
}
/* the welcome, once a match, when it starts scoreless: never the same opening two games running */
var OPENERS=[['welcome','setkick'],['packed','setkick'],['listen','setkick'],['energy','setkick'],['setkick']];
function opener(){
  var last=-1; try{ last=Number(root.localStorage.getItem('rbu_opener')||-1); }catch(e){}
  var i=Math.floor(Math.random()*OPENERS.length); if(i===last) i=(i+1)%OPENERS.length;
  try{ root.localStorage.setItem('rbu_opener',i); }catch(e){}
  return OPENERS[i];
}
function welcome(m){
  var a=ctx(), sc=m.gmlteam_score; if(S.welcomed||!a||a.state!=='running'||!enabled()||!sc) return;
  S.welcomed=true;
  if(num(m.gmlquarter)!==1||num(sc[0])||num(sc[1])) return;
  say(opener(),2);
}
function finish(){
  var m=match(); if(!m||S.final) return; S.final=true;
  var call=['ballgame'], u=num(m.gmlhuman_team), f=m.gmlteam_score;
  // Both online players hear this audio. The human side follows possession.
  if(!root.RBC27.online()&&f&&num(f[0])!==num(f[1])&&(u===0||u===1)){
    var d=num(f[u])-num(f[1-u]), won=d>0, near=Math.abs(d)<=8;
    if(won) call.push(near?pick('survive','whatawin','doneit','finish2'):d>=17?pick('dominant','doneit'):pick('doneit','whatawin'));
    else call.push(near?pick('tough','heartbreaker'):'tough');
  }
  call.push('goodnight');
  stop(); say(call,3);
}
function hook(name,fn){
  root.RBC27.hook(name,'audio/commentary',function(native){
    return function(){ try{ fn(); }catch(e){ S.err=name+' '+e; } return native.apply(this,arguments); };
  });
}
root.RBC27.matchEnd.listen('audio/commentary',{before:finish});
hook('s_do_timeout',function(){ say('timeout',2); });
hook('s_punt',function(){ if(match()) say('punt',3); });
setInterval(function(){ try{ watch(); }catch(e){ S.err='watch '+(e&&e.stack||e); } },60);
})(window);
