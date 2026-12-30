/* Career athlete development. The save holds earned increments, separate from
 * build choices, position talents and temporary game-day modifiers. */
(function (root) {
  'use strict';
  var C=root?.RBC27Career, H=root?.RBC27Journey, R=root?.RBC27;
  var physical='speed acceleration agility strength balance stamina jumping durability recovery'.split(' ');
  var mental='awareness mentality footballIQ composure discipline workEthic leadership confidence toughness playbook'.split(' ');
  // A role shifts two tools up and one down. Switching never refunds earned points.
  var positions={
    QB:['shortAccuracy mediumAccuracy deepAccuracy throwPower pocketPresence onTheRun decisions',
      'FIELD GENERAL:decisions awareness speed','GUNSLINGER:throwPower deepAccuracy discipline','SCRAMBLER:agility speed pocketPresence',
      'DUAL THREAT:speed onTheRun deepAccuracy','IMPROVISER:onTheRun composure shortAccuracy','GAME MANAGER:shortAccuracy decisions throwPower'],
    RB:['vision carrying trucking elusiveness stiffArm catching passBlock',
      'POWER BACK:trucking strength speed','SCAT BACK:elusiveness acceleration passBlock','THIRD DOWN:catching passBlock trucking'],
    WR:['release routeRunning catching spectacularCatch contestedCatch separation',
      'DEEP THREAT:speed separation contestedCatch','ROUTE TECH:routeRunning release strength','POSSESSION:contestedCatch catching speed','SLOT:agility acceleration jumping'],
    TE:['runBlock passBlock catching routeRunning physicality contestedCatch',
      'INLINE:runBlock strength speed','MOVE TE:routeRunning agility passBlock','RED ZONE:contestedCatch jumping acceleration'],
    OL:['passBlock runBlock footwork handPlacement anchor recognition',
      'PASS PRO:passBlock footwork runBlock','MAULER:runBlock strength agility','PULLER:footwork acceleration anchor'],
    DL:['blockShed powerMoves finesseMoves pursuit tackling passRush',
      'NOSE TACKLE:strength blockShed speed','EDGE:passRush finesseMoves strength','BULL RUSH:powerMoves acceleration agility'],
    LB:['recognition tackling pursuit passRush zoneCoverage blockShed',
      'FIELD CAPTAIN:recognition tackling passRush','BLITZER:passRush acceleration zoneCoverage','COVER LB:zoneCoverage agility strength'],
    DB:['manCoverage zoneCoverage press recoverySpeed ballSkills tackling',
      'LOCKDOWN:manCoverage press tackling','BALL HAWK:ballSkills jumping strength','ZONE CORNER:zoneCoverage recoverySpeed press'],
    S:['zoneCoverage pursuit hitPower recognition tackling ballSkills',
      'CENTER FIELDER:zoneCoverage speed hitPower','ENFORCER:hitPower tackling agility','HYBRID:recognition pursuit jumping'],
    K:['kickPower kickAccuracy consistency timing kickoffPower',
      'BIG LEG:kickPower kickoffPower consistency','PRECISION:kickAccuracy consistency kickPower','CLUTCH:composure timing kickoffPower']
  };
  var sizes={QB:[75,215],RB:[70,210],WR:[73,195],TE:[77,250],OL:[77,310],DL:[76,285],LB:[74,235],DB:[71,190],S:[72,205],K:[72,190]};
  function clamp(v,lo,hi){return Math.max(lo,Math.min(hi,Math.round(Number(v)||0)));}
  function posOf(s){return Object.hasOwn(positions,s.position)?s.position:'QB';}
  function label(k){return k.replace(/([a-z])([A-Z])/g,'$1 $2').toUpperCase();}
  function skills(pos){return positions[pos][0].split(' ');}
  function build(s) {
    s.journey=s.journey||{};
    var b=s.journey.build||(s.journey.build={}), sz=sizes[posOf(s)];
    b.gains=b.gains||{}; b.roles=b.roles||{}; b.traits=b.traits||{}; b.records=b.records||{};
    b.height=clamp(b.height||sz[0],65,82);
    b.weight=clamp(b.weight||sz[1],155,355);
    b.body=clamp(b.body,0,2);
    b.number=clamp(b.number??(posOf(s)==='QB'?12:1),0,99);
    return b;
  }
  function select(s,pos){
    if(!Object.hasOwn(positions,pos))return false;
    var b=build(s),prev=posOf(s);
    if(prev!==pos){
      if(!b.customSize){b.height=sizes[pos][0];b.weight=sizes[pos][1];}
      s.position=pos;
      if(s.development?.gem) {
        b.talents=b.talents||{};
        b.talents[prev]=s.development.gem;
        s.development.gem='';
      }
      if(s.development&&b.talents?.[pos])s.development.gem=b.talents[pos];
    } else s.position=pos;
    return true;
  }
  function role(s){
    var p=posOf(s), i=clamp(build(s).roles[p]||1,1,positions[p].length-1);
    return positions[p][i].split(':');
  }
  function ratings(s) {
    var b=build(s), pos=posOf(s), r={}, keys=physical.concat(mental,skills(pos));
    var base=33+10*Math.min(5,Math.max(1,Number(s.ability)||Number(s.stars)||3));
    var changes=role(s)[1].split(' ');
    var mass=clamp((b.weight-sizes[pos][1])/20,-5,5);
    var height=clamp((b.height-sizes[pos][0])/2,-4,4);
    var adjustments={strength:mass, speed:-mass, jumping:height, agility:-height};
    keys.forEach(function(k) {
      var tendency=changes.indexOf(k), bias=(k.length*3+k.charCodeAt(0))%9-4;
      var offset=tendency<0?0:tendency<2?8:-6;
      r[k]=clamp(base+bias+offset+(adjustments[k]||0)+clamp(b.gains[k],0,99),1,99);
    });
    return r;
  }
  function mean(r,keys){return keys.reduce(function(sum,k){return sum+r[k];},0)/keys.length;}
  function grade(s) {
    var r=ratings(s);
    return Math.round(mean(r,physical)*.3+mean(r,mental)*.2+mean(r,skills(posOf(s)))*.5);
  }
  // Apply each rep to a different low skill in the group. A named rep cannot
  // silently turn into a different purchase if the chosen skill is capped.
  function train(s,focus,points) {
    var b=build(s), r=ratings(s), keys=focus==='physical'?physical:focus==='mental'?mental:
      Object.hasOwn(r,focus)?[focus]:skills(posOf(s));
    var count=0;
    for(var i=0;i<clamp(points,0,99);i++) {
      var k=keys.reduce(function(low,next){return r[next]<r[low]?next:low;});
      if(r[k]>=99)break;
      b.gains[k]=clamp(b.gains[k],0,98)+1;r[k]++;count++;
    }
    return count;
  }
  var traits=[
    ['ice','ICE IN HIS VEINS','5 wins with an 8+ rating','composure'],
    ['road','ROAD WARRIOR','3 road wins','toughness'],
    ['film','FILM JUNKIE','Reach 85 playbook','awareness'],
    ['coach',"COACH'S FAVORITE",'Reach 85 head coach trust','discipline'],
    ['leader','LOCKER ROOM LEADER','Reach 85 teammate trust','leadership'],
    ['iron','IRON MAN','12 appearances in a row','stamina'],
    ['rival','RIVALRY HERO','Win a rivalry game','confidence'],
    ['big','BIG GAME PLAYER','3 games rated 9+','mentality'],
    ['home','HOMETOWN HERO','5 wins at home','recovery'],
    ['revenge','REVENGE TOUR','Win after a loss','workEthic']
  ];
  function unlock(s,trust) {
    var b=build(s),t=b.traits,r=b.records;
    var achieved=[r.ice>=5,r.road>=3,s.playbook>=85,trust?.hc>=85,trust?.team>=85,
      r.streak>=12,r.rival>=1,r.big>=3,r.home>=5,r.revenge>=1];
    traits.forEach(function(row,i){if(achieved[i])t[row[0]]=true;});
  }
  function recordGame(s,line) {
    var b=build(s),r=b.records;
    function inc(k){r[k]=(Number(r[k])||0)+1;}
    if(line.win){
      if(line.rating>=8)inc('ice');
      if(line.rival)inc('rival');
      if(r.lost)inc('revenge');
      var away=line.away??b.away;
      if(typeof away==='boolean')inc(away?'road':'home');
    }
    if(line.rating>=9)inc('big');
    var benched=Number(s.season?.benched)||0;
    if(r.benched<benched)r.streak=0;
    r.benched=benched;r.lost=line.win===false;
    inc('streak');unlock(s);
    train(s,line.rating>=8?'position':'mental',line.rating>=8?3:1);
  }
  function effective(s,bonus,chemistry){
    var r=ratings(s),t=build(s).traits;
    mental.forEach(function(k){r[k]=clamp(r[k]+clamp(bonus,-6,4),1,99);});
    traits.forEach(function(row){if(t[row[0]])r[row[3]]=clamp(r[row[3]]+3,1,99);});
    skills(posOf(s)).forEach(function(k){r[k]=clamp(r[k]+clamp((chemistry-50)/18,-2,2),1,99);});
    return r;
  }
  function nativeStats(s,r) {
    var keys=skills(posOf(s)), power=posOf(s)==='QB'?'throwPower':posOf(s)==='K'?'kickPower':'strength';
    return {skill:clamp((mean(r,keys)*.7+mean(r,mental)*.3)/10,1,10),
      speed:clamp((r.speed*.6+r.agility*.2+r.acceleration*.2)/10+1,1,10),
      strength:clamp((r[power]*.85+r.balance*.15)/10,1,10),
      stamina:clamp((r.stamina*.65+r.durability*.2+r.recovery*.15)/10,1,10)};
  }
  function sync(s,m,p){
    if(!C || !C.exists(p))return;
    var b=build(s),pos=posOf(s),attrs=nativeStats(s,ratings(s));
    ['fname','lname'].forEach(function(k){if(s[k])C.set(p,k,s[k]);});
    if(b.look)root.RBC27CareerLook?.defaults(s,p);
    if(s.skin!=null)C.set(p,'skin',s.skin);
    if(s.faceX!=null)C.set(p,'face_x',s.faceX);
    if(s.faceY!=null)C.set(p,'face_y',s.faceY);
    if(b.look)C.set(p,'face_set',b.look.set);
    var id=root.RBC27CareerSenior?.positionId(pos);
    if(id&&Number(C.get(p,'position'))!==id) {
      C.set(p,'position',id); C.set(p,'rb_depth_pos',pos==='LB'?'OLB':pos);
      C.set(p,'rb_recruit_gem',s.development?.gem||'');
    }
    Object.keys(attrs).forEach(function(k){
      // Keep native and purchased gains; track only the part added by this build.
      var prior=b.bars?.[k], current=Number(C.get(p,k))||1;
      var next=Math.max(s.development?.floors?.[k]||1,attrs[k],prior==null?1:current-prior+attrs[k]);
      C.set(p,k,Math.min(10,next));
      if(Number(C.get(p,'max_'+k))<next)C.set(p,'max_'+k,Math.min(10,next));
    });
    b.bars=attrs;
  }
  var api={build:build,select:select,ratings:ratings,grade:grade,role:role,train:train,recordGame:recordGame,
    positions:positions,skills:skills,traits:traits,unlock:unlock,effective:effective,nativeStats:nativeStats,sync:sync};
  // All trainable skills share the same hard cap. Read from a copy so that
  // drawing the hub never initializes a build in the live save.
  api.profile=function(s){
    var copy={...s,journey:{build:{...s.journey?.build}}};
    return {number:build(copy).number,archetype:role(copy)[0],grade:grade(copy),potential:99};
  };
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(!root)return;
  root.RBC27CareerBuilder=api;
  if(!H||!C)return;

  var D=root.RBC27CareerDevelopment;
  var tuning={crBuildBoost:8,crRepGain:4};
  R.feature({id:'careerBuild',area:'career',name:'Player development',debugKey:'careerCoach',default:false,released:false,online:'off',tuning:tuning});
  R.knobs('Career (test)',[
    {key:'crBuildBoost',label:'Career: effect of athletic skills (%)',min:0,max:15,step:1,base:tuning.crBuildBoost,plain:true},
    {key:'crRepGain',label:'Career: attribute points per upgrade',min:1,max:8,step:1,base:tuning.crRepGain,plain:true}
  ]);
  function knob(k){return R.value('careerBuild',k)??tuning[k];}
  function trust(x){return H.trust?.(x)||{};}
  function dayRatings(x){
    var rel=trust(x);
    unlock(x.s,rel);
    var bonus=root.RBC27CareerSocial?.mood?.(x.s)?.bonus??Math.round(((H.mood?.(x)??50)-50)/10);
    return effective(x.s,bonus,rel.chemistry??50);
  }
  function save(x){if(x.p!=null)sync(x.s,x.m,x.p);H.save();}
  function info(x){return x.pos+'  /  '+role(x.s)[0]+'  /  '+grade(x.s)+' OVR';}
  function link(name,detail,id){return {label:name,detail:detail,go:function(){H.open(id);}};}
  function nameOf(x,key) {
    return String(x.s[key] || (x.p!=null?C.get(x.p,key):'') || (key==='fname'?'Alex':'Smith'));
  }
  function inches(n){return Math.floor(n/12)+"' "+n%12+'"';}
  function sizeText(b){return inches(b.height)+'  /  '+b.weight+' LB';}
  function go(id){return function(){H.open(id);};}
  function editable(x){return !x.pro&&(H.creating()||x.preview);}
  function table(x,key,label,left,y,owner,step,min,max,display){
    var ui=H.ui,value=owner[key];
    function adjust(delta){
      owner[key]=clamp(value+delta,min,max);
      if(key==='height'||key==='weight')owner.customSize=true;
      if(key==='stars')x.s.initialStars=x.s.stars;
      save(x);
    }
    return ui.box(left,y,155,46)+ui.text(label,left,y,155,17,8,ui.muted,'center')+
      H.button('-',left,y+17,34,29,value>min?function(){adjust(-step);}:null)+
      ui.text(display,left+35,y+17,85,29,9,'#fff','center')+
      H.button('+',left+121,y+17,34,29,value<max?function(){adjust(step);}:null);
  }
  function measurements(x,y){
    var b=build(x.s);
    return table(x,'height','HEIGHT',154,y,b,1,65,82,inches(b.height))+
      table(x,'weight','WEIGHT',315,y,b,5,155,355,b.weight+' LB');
  }
  function customize(x){
    var ui=H.ui,b=build(x.s),creating=H.creating();
    function edit(k){return function(){field=k;H.open('name');};}
    var out=ui.box(10,34,137,195)+ui.portrait(x,23,35,112)+
      ui.text(x.pos+'   '+grade(x.s)+' OVR',14,147,129,18,9,ui.gold,'center')+
      H.button('APPEARANCE',14,168,129,28,go('appearance'))+
      H.button('LOCKER',14,199,129,28,go('equipment'),'j-tab');
    out+=ui.text('FIRST NAME',154,31,155,15,8,ui.muted)+ui.text('LAST NAME',315,31,155,15,8,ui.muted)+
      H.button(nameOf(x,'fname'),154,46,155,27,edit('fname'))+H.button(nameOf(x,'lname'),315,46,155,27,edit('lname'))+
      H.button('POSITION   '+x.pos,154,77,155,27,editable(x)?go('positions'):null,'j-tab')+
      H.button(role(x.s)[0],315,77,155,27,go('archetypes'),'j-tab')+
      table(x,'number','NUMBER',154,108,b,1,0,99,'#'+b.number);
    if(creating)out+=table(x,'stars','RECRUIT RATING',315,108,x.s,1,1,5,(x.s.stars||3)+' STAR');
    else out+=ui.box(315,108,155,46)+ui.text('BODY TYPE',316,108,154,17,8,ui.muted,'center')+
      H.button(['AUTO','LEAN','BULKY'][b.body],315,125,155,29,go('physique'),'j-tab');
    out+=measurements(x,158);
    var school=x.s.school?.name;
    if(creating){
      out+=ui.text(school||'Select a high school to start your senior year.',154,206,316,24,8,school?ui.gold:ui.muted);
      return {title:'CREATE PLAYER',extra:out,back:H.cancelSetup,
        footer:H.button('CANCEL',51,237,78,29,H.cancelSetup,'j-flat')+H.button('MORE',133,237,68,29,go('physique'),'j-tab')+
          H.button('HIGH SCHOOL',205,237,129,29,H.chooseSchool,school?'j-selected':'j-primary')+
          H.button('START',338,237,132,29,school?H.finishSetup:null,'j-primary')};
    }
    out+=ui.text('More height adds jump. Extra weight adds strength.',154,207,316,22,8,ui.muted);
    return {title:'EDIT PLAYER',extra:out,footer:H.button('BACKGROUND',175,237,139,29,go('family'),'j-tab')+
      H.button('DONE',318,237,152,29,H.back,'j-primary')};
  }
  H.page('builder',customize);
  H.page('identity',customize);
  var field='fname';
  H.page('name',function(x){
    var f=H.frame(),key=field,n=f.nameText??nameOf(x,key),ui=H.ui;
    function set(v){f.nameText=v.slice(0,14);}
    var out=ui.box(12,35,456,34)+ui.text(n+'_',22,36,349,32,11)+ui.text(n.length+'/14',380,36,76,32,8,ui.muted,'right');
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ-' ".split('').forEach(function(c,i){
      out+=H.button(c===' '?'SPACE':c,12+46*(i%10),76+38*Math.floor(i/10),c===' '?88:42,34,
        function(){set(n+(n&&!/[ '-]$/.test(n)?c.toLowerCase():c));},'j-tab');
    });
    out+=H.button('CLEAR',12,192,137,34,function(){set('');},'j-flat')+H.button('ERASE',153,192,154,34,function(){set(n.slice(0,-1));})+
      H.button('DONE',311,192,157,34,n.trim()?function(){x.s[key]=n.trim();save(x);H.back();}:null,'j-primary');
    return {title:key==='fname'?'FIRST NAME':'LAST NAME',extra:out};
  });
  H.page('physique',function(x){
    var ui=H.ui,b=build(x.s),r=ratings(x.s);
    var out=ui.box(10,35,137,194)+ui.portrait(x,16,40,125)+ui.text(sizeText(b),13,170,131,20,8,'#fff','center')+
      ui.text(role(x.s)[0],13,194,131,22,8,ui.gold,'center')+measurements(x,35);
    ['AUTO','LEAN','BULKY'].forEach(function(type,i){
      out+=H.button(type,154+i*106,89,103,30,function(){b.body=i;},i===b.body?'j-selected':'j-tab');
    });
    ['jumping','agility','strength','speed'].forEach(function(k,i){
      var left=154+161*(i%2),y=126+35*Math.floor(i/2);
      out+=ui.box(left,y,155,31)+ui.text(label(k),left+7,y,99,19,8)+ui.text(r[k],left+108,y,39,19,8,ui.gold,'right')+
        ui.bar(left+7,y+21,140,5,r[k],99);
    });
    out+=ui.text('Taller adds jump, lowers agility.',154,197,316,16,8,ui.muted)+
      ui.text('Heavier adds strength, lowers speed.',154,213,316,16,8,ui.muted);
    return {title:'BUILD',extra:out,footer:H.button('BACKGROUND',179,237,135,29,go('family'),'j-tab')+
      H.button('DONE',318,237,152,29,H.back,'j-primary')};
  });
  function positionPicker(x){
    var ui=H.ui,open=editable(x),out=ui.box(10,35,460,42)+ui.text(x.pos+'   '+role(x.s)[0],20,37,299,37,11,ui.gold)+
      ui.text(grade(x.s)+' OVR',325,37,135,37,11,'#fff','right');
    Object.keys(positions).forEach(function(pos,i){
      var left=10+92*(i%5),y=84+61*Math.floor(i/5);
      var trial={...x.s,journey:{build:{...build(x.s),talents:{...build(x.s).talents}}},development:{...x.s.development}};
      select(trial,pos);
      out+=ui.box(left,y,89,56)+H.button(pos,left,y,89,33,open?function(){
        if(!editable(x))return;
        select(x.s,pos);H.back();
      }:null,pos===x.pos?'j-selected':'j-tab')+ui.text(grade(trial)+' OVR',left,y+33,89,22,8,ui.muted,'center');
    });
    out+=ui.text(open?'Choose a position. Your archetype and build follow it.':'Position locked after player creation.',10,209,460,22,8,ui.muted);
    return {title:'POSITION',extra:out};
  }
  H.page('positions',positionPicker);
  H.page('switch',positionPicker);
  H.page('archetypes',function(x){
    var b=build(x.s),ui=H.ui,out=ui.text(x.pos+'   /   '+role(x.s)[0],11,32,222,25,10,ui.gold)+
      ui.text('Training gains carry over.',240,32,230,25,8,ui.muted,'right');
    positions[x.pos].slice(1).forEach(function(row,i){
      var parts=row.split(':'),skills=parts[1].split(' ').map(label),left=10+(i%2)*232,y=60+58*Math.floor(i/2);
      out+=ui.box(left,y,228,55)+H.button(parts[0],left,y,228,26,function(){b.roles[x.pos]=i+1;save(x);H.back();},
        role(x.s)[0]===parts[0]?'j-selected':'j-tab')+
        ui.text('+8 '+skills[0]+'  +8 '+skills[1],left+4,y+26,220,15,8,ui.green,'center')+
        ui.text('-6 '+skills[2],left+4,y+41,220,14,8,'#ffb09b','center');
    });
    return {title:'ARCHETYPE',extra:out};
  });

  // In the NFL, game points and leftover college points are one balance.
  function inPros(x){return !!(x.pro&&!x.preview&&x.pro.player&&!x.pro.retired&&!x.j.retired);}
  function points(x){return D.progress(x.s).points+(inPros(x)?x.pro.entry?.points||0:0);}
  function effect(key,position){
    if(mental.includes(key))return 'Handling and skill';
    if(key==='speed'||key==='agility'||key==='acceleration')return 'Speed and burst';
    if(key==='jumping'||key==='contestedCatch'||key==='ballSkills')return 'Catch reach';
    if(key==='release')return 'Release burst';
    if(key==='throwPower'||key==='kickPower')return 'Power';
    if(key==='balance')return 'Power rating';
    if(key==='strength'||key==='tackling'||key==='runBlock')return 'Contact strength';
    if(physical.includes(key))return 'Stamina';
    return position+' skill and handling';
  }
  var groups=['attributes','mental','specialties'];
  function group(x,start){
    var ui=H.ui,f=H.frame(),pos=posOf(x.s),day=dayRatings(x),r=ratings(x.s);
    var sets=[physical,mental,skills(pos)],names=['ATHLETIC','MENTAL',pos+' SKILLS'];
    if(x.p!=null&&!x.pro){
      sets.push(['skill','speed','strength','stamina']);names.push('ROSTER');
    }
    var tab=f.tab??start,keys=sets[tab],native=tab===3,k=keys.includes(f.selected)?f.selected:keys[0];
    var dp=points(x),out='',width=Math.floor(364/names.length);
    names.forEach(function(name,i){
      out+=H.button(name,10+i*width,33,width-3,27,function(){f.tab=i;f.selected=null;},tab===i?'j-selected':'j-tab');
    });
    out+=ui.box(375,33,95,27)+ui.text(dp+' DP',378,34,89,25,10,ui.gold,'center');
    function score(key){return native?Number(C.get(x.p,key))||0:r[key];}
    function ceiling(key){return native?Math.min(10,Number(C.get(x.p,'max_'+key))||10):99;}
    keys.forEach(function(key,i){
      var left=10+232*(i%2),y=65+28*Math.floor(i/2),val=score(key),cap=ceiling(key);
      out+=ui.box(left,y,228,25)+H.button(label(key),left,y,132,25,function(){f.selected=key;},key===k?'j-selected':'j-flat')+
        ui.bar(left+138,y+10,58,6,val,cap,key===k?ui.gold:ui.green)+ui.text(val,left+198,y,26,25,8,'#fff','center');
    });
    var current=score(k),max=ceiling(k),cost=native?D.rules.attributeCost:current>=90?3:current>=80?2:1;
    var gain=Math.max(0,Math.min(max-current,native?1:Math.round(knob('crRepGain'))));
    var trial={...x.s,journey:{...x.j,build:{...build(x.s),gains:{...build(x.s).gains}}}};
    if(!native)train(trial,k,gain);
    var game=native?'CAP '+max:'GAME DAY '+day[k]+' > '+dayRatings({...x,s:trial,j:trial.journey})[k];
    out+=ui.box(10,207,460,24,'#413059')+ui.text(label(k)+'   '+current+' > '+(current+gain),17,207,224,24,8,ui.gold)+
      ui.text(game,243,207,218,24,8,ui.green,'right');
    function spend(){
      var d=D.progress(x.s);
      var total=points(x),college=Math.min(d.points,cost),pros=inPros(x);
      if(total<cost||!gain||(!native&&ratings(x.s)[k]!==current))return;
      if(native){
        if(score(k)!==current)return;
        d=D.skillOffer(x.s,k,current,ceiling(k));
        if(!d)return;
        C.set(x.p,k,d.floors[k]);
      }else{
        if(pros){
          try{if(!root.RBC27ProLeague.careerSpend(x.m,cost,college))return H.toast('Upgrade could not be saved. Try again.');}
          catch(e){C.warn('pro training',e);return H.toast('Upgrade could not be saved. Try again.');}
        }
        if(!train(x.s,k,gain))return;
        d.points-=college;
        if(!pros)d.points-=cost-college;
      }
      x.s.development=d;save(x);
      H.toast(label(k)+'  +'+gain+'   /   '+(total-cost)+' DP LEFT');
    }
    var action=!gain?'AT LIMIT':dp<cost?'NEED '+cost+' DP':'+'+gain+' FOR '+cost+' DP';
    return {title:'TRAIN ATTRIBUTES',extra:out,
      footer:ui.text(inPros(x)?'3 DP = +1 NFL OVR':native?'Roster rating':effect(k,pos),151,237,165,29,8,ui.muted)+
        H.button(action,320,237,150,29,gain&&dp>=cost?spend:null,'j-primary')};
  }
  groups.forEach(function(id,i){H.page(id,function(x){return group(x,i);});});
  H.page('traits',function(x){
    var b=build(x.s),ui=H.ui,rel=trust(x),f=H.frame(),r=b.records,index=f.trait||0;
    unlock(x.s,rel);
    var now=[r.ice,r.road,x.s.playbook,rel.hc,rel.team,r.streak,r.rival,r.big,r.home,r.revenge];
    var goals=[5,3,85,85,85,12,1,3,5,1],out='';
    traits.forEach(function(row,i){
      var l=10+i%2*232,y=35+31*Math.floor(i/2),earned=b.traits[row[0]],goal=goals[i],val=earned?goal:clamp(now[i],0,goal);
      out+=ui.box(l,y,228,28)+H.button(row[1],l,y,148,28,function(){f.trait=i;},i===index?'j-selected':'j-flat')+
        ui.text(earned?'EARNED':val+'/'+goal,l+151,y,73,18,8,earned?ui.green:ui.muted,'center')+
        ui.bar(l+155,y+19,66,5,val,goal,earned?ui.green:ui.gold);
    });
    var row=traits[index];
    out+=ui.box(10,191,460,40)+ui.text(row[2],18,191,226,40,8)+
      ui.text('+3 '+label(row[3])+' ON GAME DAY',244,191,217,40,8,ui.gold,'right');
    return {title:'SIGNATURE TRAITS',extra:out,
      footer:ui.text('Earn through play. No DP required.',160,237,304,28,8,ui.muted,'right')};
  });
  var gemEffects={laser:'Increases pass velocity',escape:'Adds a burst on scrambles',speed:'Adds speed beyond the normal cap',
    hands:'Saves bobbled catches',reach:'Increases catch reach',block:'Improves lead blocks',edge:'Resists outside runs',
    finish:'Improves tackling',break:'Expands pass breakup reach',angle:'Improves pursuit angles',stiff:'Adds stiff arms',
    hold:'Holds blocks longer',shed:'Sheds blocks faster',sweep:'Slows the kicking meter',arm:'Adds arm strength'};
  H.page('talents',function(x){
    var ui=H.ui,G=root.RBC27RecruitGems,f=H.frame(),role=D.role(x.s,x.p),variants=D.variants[role]||[];
    var id=D.gemId(x.s,x.p),existing=G?.info(role,id),owned=existing?.tier.level||0;
    var current=String(id).split(':')[1]||'',variant=owned?current:(f.path??variants[0]);
    var suffix=variant?':'+variant:'',gem=G?.info(role,'elite'+suffix),games=D.games(x.s),dp=points(x);
    var live=!!gem&&!x.pro&&(x.preview||G.active(x.m));
    var out=ui.box(10,34,460,29)+ui.text(role+'  /  '+games+' GAMES',18,34,277,29,9)+ui.text(dp+' DP',307,34,154,29,10,ui.gold,'right');
    variants.forEach(function(option,i){
      var target=G?.info(role,'elite'+(option?':'+option:''));
      if(target)out+=H.button(target.trait.label,10+232*i,67,variants.length===1?460:228,27,
        owned&&option!==current?null:function(){f.path=option;},variant===option?'j-selected':'j-tab');
    });
    var offer=live&&D.talentOffer(x.s,role,variant,id);
    ['elite','generational'].forEach(function(tier,i){
      var left=10+244*i,cost=D.rules[tier+'Cost'],required=D.rules[tier+'Games'],has=owned>i,available=!!offer&&i===owned;
      var color=has?ui.green:available?ui.gold:ui.muted;
      out+=ui.box(left,100,216,99)+ui.text(tier.toUpperCase(),left+38,102,172,25,10,color)+
        ui.text(has?'OWNED':available?'AVAILABLE':i&&!owned?'NEEDS ELITE':'LOCKED',left+9,129,199,19,8,color)+
        ui.text(required+' GAMES',left+9,150,113,19,8)+ui.text(cost+' DP',left+126,150,80,19,8,ui.gold,'right')+
        ui.bar(left+9,177,197,8,games,required,color);
      if(G?.sprite)out+='<div style="'+root.RBC27UI.at(left+9,105,21,19)+';opacity:'+(has||available?1:.42)+'">'+G.sprite+'</div>';
    });
    out+=ui.text('>',227,128,26,36,13,ui.gold,'center')+
      ui.text(live?gemEffects[gem.trait.id]||gem.trait.label:'Gems are available in college.',10,202,460,28,9,ui.muted,'center');
    function unlockGem(){
      if(!live||D.gemId(x.s,x.p)!==id)return;
      var d=D.talentOffer(x.s,role,variant,id);
      if(!d||!G.info(role,d.gem))return;
      x.s.development=d;
      if(x.p!=null)C.set(x.p,'rb_recruit_gem',d.gem);
      save(x);
    }
    var cost=owned===1?D.rules.generationalCost:D.rules.eliteCost;
    return {title:'POSITION TALENT',extra:out,
      footer:H.button('SIGNATURES',154,237,120,29,go('traits'),'j-quiet')+
        H.button(owned===2?'MAX TIER':'SPEND '+cost+' DP',331,237,139,29,offer?unlockGem:null,'j-primary')};
  });
  H.page('player',function(x){
    var ui=H.ui,r=ratings(x.s),b=build(x.s),p=api.profile(x.s),club=ui.team(x);
    var color=!x.pro&&root.RBC27TeamMenus?.colorFor?.(club.uid);
    var tint=color?'rgb('+color.join(',')+')':'var(--j-lift,#49345f)';
    unlock(x.s,trust(x));
    var count=traits.filter(function(row){return b.traits[row[0]];}).length;
    var gem=root.RBC27RecruitGems?.info(D.role(x.s,x.p),D.gemId(x.s,x.p));
    var out=ui.box(10,35,164,196,'var(--j-ink,#211930)')+ui.box(10,35,164,111,tint)+
      ui.logo(club.uid,17,45,25,!!x.pro)+ui.portrait(x,24,47,99)+
      root.RBC27CareerLook.portrait(x,115,89,46,'spr_player_edit_co')+
      ui.text(nameOf(x,'fname')+' '+nameOf(x,'lname'),16,150,152,20,11,'#fff','center')+
      ui.text('#'+b.number+'  '+x.pos+'   '+sizeText(b),16,171,152,14,8,ui.muted,'center')+
      ui.text(p.archetype,16,187,152,13,8,ui.gold,'center')+
      H.button('EDIT PLAYER',17,201,150,29,go('builder'),'j-quiet');
    out+=ui.box(184,35,286,42,'var(--j-ink,#211930)');
    [['OVERALL',x.pro?.rating??p.grade],['POTENTIAL',p.potential],['AVAILABLE',points(x)+' DP']].forEach(function(pair,i){
      var l=184+95*i;
      out+=ui.text(pair[0],l+3,38,89,15,7,ui.muted,'center')+
        ui.text(pair[1],l+3,52,89,21,12,i===2?ui.gold:'#fff','center');
    });
    [physical,mental,skills(x.pos)].forEach(function(keys,i){
      var l=184+96*i,val=Math.round(mean(r,keys)),label=['ATHLETIC','MENTAL',x.pos+' SKILLS'][i];
      out+=H.button(ui.cell(ui.text(label,4,5,80,13,8,'#fff','center')+
        ui.bar(11,25,45,4,val,99)+ui.text(val,58,19,24,16,8,ui.gold,'center')),
        l,81,92,37,go(groups[i]),'j-quiet',true,{'aria-label':label});
    });
    var sections=[['TALENTS',(gem?.trait.label||'Gem path')+'  /  '+count+' signatures','talents'],
      ['LOCKER','Appearance, gear and the field store','equipment'],
      ['CAREER RECORD','Stats, awards, headlines and photos','legacy']];
    sections.forEach(function(section,i){
      out+=H.rowLink(section[0],section[1],go(section[2]),184,119+i*37,286,36);
    });
    return {title:'MY PLAYER',extra:out,destinations:!x.setup};
  });

  H.week('player',function(x){unlock(x.s,trust(x));if(x.p!=null)sync(x.s,x.m,x.p);});

  // Only a fixture can receive debug grants. Check the current context again
  // at activation, including callbacks retained after leaving the sandbox.
  H.page('playerLab',function(x){
    function sandbox(y){return !!y?.preview&&!y.setup&&y.p==null&&y.s===x.s;}
    if(!sandbox(x))return {title:'PLAYER TEST',note:'Available in the disposable test player only.',items:[]};
    function grant(name,detail,run){
      return {label:name,detail:detail,go:function(){
        if(!sandbox(H.context()))return;
        run(x.s);H.toast(name+' / TEST PLAYER ONLY');
      }};
    }
    return {title:'PLAYER TEST',note:info(x)+'  /  '+points(x)+' DP',items:[
      grant('ADD 100 DP','Spend points on any skill',function(s){
        s.development=D.progress(s);s.development.points+=100;
      }),
      grant('TRAITS','Unlock every signature trait',function(s){
        traits.forEach(function(row){build(s).traits[row[0]]=true;});
      }),
      grant('FULL LOCKER','Unlock gear and six outfit presets',function(s){
        var G=root.RBC27CareerGear,L=root.RBC27CareerLook;
        s.gear={owned:Object.keys(G.items),equipped:{}};
        for(var i=0;i<6;i++){
          var selected=i;
          Object.keys(G.items).forEach(function(id){
            var key=G.items[id].slot;
            var options=s.gear.owned.filter(function(k){return G.items[k].slot===key;});
            s.gear.equipped[key]=options[selected%options.length];
          });
          L.defaults(s).gloves=i%5;
          L.profile(s,i,true);
        }
        L.profile(s,0,false);
      }),
      grant('MAX ATTRIBUTES','Raise all current skills to 99',function(s){
        Object.keys(ratings(s)).forEach(function(k){train(s,k,99);});
      }),
      link('MY PLAYER','Review ratings and traits','player'),
      link('LOCKER','Try an outfit or change gear','equipment')
    ]};
  });

  // Apply only after the native engine has built this user's match instance.
  // Other players, CPU games and online games keep the native coefficients.
  function profile(p,c) {
    if(!C.fullAllowed()||C.onlineBusy()||!root.RBC27CareerMatchday?.mine(p,c))return;
    var hs=root.global?.rbCareerHS;
    var s=hs?.stage==='game'?hs:C.state();
    if(!s?.journey?.build)return;
    return {s:s,m:C.master(),p:p.gmlpmap,j:s.journey,pos:posOf(s)};
  }
  R.modifiers('ratings.matchSetup').add('career/builder',function(_,ctx){
    var p=ctx.player,x=profile(p,ctx.cont);
    if(p.rbCareerBuild)p.rbCareerBuild=null;
    if(!x)return;
    var b=build(x.s), r=dayRatings(x), power=knob('crBuildBoost')/100;
    if(b.body)p.gmlbody_type=b.body;
    if(!root.RBC27CareerStart?.practice?.())b.away=Number(ctx.cont.gmlhuman_team)===0;
    function scale(v){return 1+power*(v-65)/35;}
    var speed=scale(mean(r,['speed','agility','acceleration'])), skill=mean(r,skills(x.pos));
    var handling=scale(skill*.55+mean(r,mental)*.45);
    p.rbCareerBuild={look:b.look,burst:scale(r.release||skill),reach:scale((r.jumping+(r.contestedCatch||r.ballSkills||skill))/2),
      contact:scale((r.strength+(r.tackling||r.runBlock||skill))/2)};
    ['gmlmy_accel','rbOffenseSpeedCap','rbDefenseSpeedCap'].forEach(function(k){if(Number.isFinite(p[k]))p[k]*=speed;});
    if(Number.isFinite(p.gmlskill))p.gmlskill*=handling;
    if(Number.isFinite(p.gmlstamina))p.gmlstamina*=scale(mean(r,['stamina','durability','recovery']));
    if(Number.isFinite(p.gmlstrength))p.gmlstrength*=scale(r.throwPower||r.kickPower||r.strength);
  });
  [['ratings.releaseBurst','burst'],['catch.reach','reach'],['tackle.strength','contact']].forEach(function(pair){
    R.modifiers(pair[0]).add('career/builder',function(value,ctx){
      var scale=(ctx.player||ctx.attacker)?.rbCareerBuild?.[pair[1]];
      if(scale&&C.fullAllowed()&&!C.onlineBusy())return value*scale;
    });
  });
})(typeof window!=='undefined'?window:null);
