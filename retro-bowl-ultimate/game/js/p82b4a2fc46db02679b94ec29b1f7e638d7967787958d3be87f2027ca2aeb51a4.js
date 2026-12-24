/* Shared player-mode stage. Coordinates are native game pixels. */
(function(root){
  'use strict';
  const H=root.RBC27Journey,C=root.RBC27Career,U=root.RBC27UI;
  if(!H||!C||!U)return;
  const gold='#f7d379',muted='#cbbfdf',green='#7ce0b5';
  function text(str,x,y,w,h,size=8,color='#fff',align='left'){
    const v=String(str??'');
    return '<div class="j-label" style="'+U.at(x,y,w,h)+';line-height:'+U.gp(h)+';font-size:'+U.gp(Math.min(size,w/Math.max(1,v.length)))+';color:'+color+';text-align:'+align+'">'+U.esc(v)+'</div>';
  }
  function box(x,y,w,h,fill='var(--j-pane,#281e3c)'){
    return '<div aria-hidden="true" style="'+U.at(x,y,w,h)+';pointer-events:none;background:'+fill+'"></div>';
  }
  function bar(x,y,w,h,n,max=100,color=green){
    const length=Math.round(w*Math.min(1,Math.max(0,(Number(n)||0)/Math.max(1,max))));
    return box(x,y,w,h,'var(--j-well,#160e28)')+(length?box(x,y,length,h,color):'');
  }
  function logo(uid,x,y,size,pro=false){
    if(uid==null||uid<0||!U.teamLogo)return '';
    return U.teamLogo(pro?'nfl':'college',uid,U.at(x,y,size,size)+';object-fit:contain;image-rendering:pixelated;pointer-events:none');
  }
  function portrait(x,left,y,size){return root.RBC27CareerLook?.portrait?.(x,left,y,size)||'';}
  function team(x){
    if(x.pro)return {uid:x.pro.club,name:x.pro.club<0?'FREE AGENT':root.RBC27ProLeague.team(x.pro.club)};
    if(x.setup)return {uid:null,name:x.s.school?.name||'CHOOSE HIGH SCHOOL'};
    const uid=x.m.gmlmyteam_id;
    return {uid,name:(!x.preview&&C.get(x.m.gmlmyteam,'name'))||root.RBC27TeamMenus?.nameFor?.(uid)||'TEST COLLEGE'};
  }
  function matchup(x,week){
    if(week==null&&!x.setup&&!x.pro&&Number(x.m.gmlweek)===0)return {uid:null,name:'TRAINING CAMP'};
    if(week==null)week=Math.max(1,x.m.gmlweek);
    const bye={uid:null,name:'BYE WEEK'};
    if(x.pro){
      const uid=x.pro.opponent;
      if(x.pro.club<0||x.pro.finished)return {uid:null,name:x.pro.finished?'OFFSEASON':'FREE AGENCY'};
      return uid>=0?{uid,name:root.RBC27ProLeague.team(uid)}:bye;
    }
    if(x.setup)return {uid:null,name:x.s.schedule?.[x.s.week]?.name||'SENIOR SEASON'};
    if(x.preview)return {uid:null,name:'TEST WEEK '+week};
    try{
      const f=root.gml_Script_s_get_human_fixture_by_week?.(x.m,x.m,week);
      if(!C.exists(f))return bye;
      const home=Number(C.get(f,'home_team')),away=Number(C.get(f,'away_team'));
      const at=home!==Number(x.m.gmlmyteam_id),uid=at?home:away;
      if(!(uid>=0))return bye;
      const t=root.gml_Script_s_get_team_by_id(x.m,x.m,uid);
      if(C.exists(t))return {uid,name:C.get(t,'name')||'TBD',at,fixture:f};
    }catch(_){}
    return bye;
  }
  function header(x,title){
    let out=box(0,0,480,28,'var(--j-head,#241934)')+box(0,28,480,1,'var(--j-rule,#796093)');
    const test=x.preview||x.j.testSlot;
    if(test)out+=text('TEST',9,3,36,21,8,gold);
    out+=text(title,test?51:12,2,265,24,11);
    if((!x.setup||!H.creating())&&!x.j.retired){
      out+=text(x.time+' FREE',312,4,64,20,8,muted,'right');
      for(let i=0;i<7;i++)out+=box(385+12*i,10,9,9,i<x.time?gold:'var(--j-off,#59486b)');
    }
    return out;
  }
  function install(overlay){
    const style=document.createElement('style');
    style.textContent=
      '#rbc-journey{padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);touch-action:manipulation}'+
      '#rbc-journey .j-label{pointer-events:none;white-space:nowrap;overflow:hidden}'+
      '#rbc-journey .j-go{justify-content:flex-start;padding-left:calc(var(--rbc-gp)*12);font-size:calc(var(--rbc-gp)*12)}'+
      '#rbc-journey .j-cell{position:absolute;inset:0;pointer-events:none}#rbc-journey .j-cell>*{position:absolute;pointer-events:none}'+
      '#rbc-journey .rbc-ui-btn{--rbc-ui-line:var(--j-btn-line,#917aa7);letter-spacing:0}'+
      '#rbc-journey .rbc-ui-btn:where(:not(.rbc-ui-sel,.rbc-ui-pick)){--rbc-ui-fill:var(--j-btn,#503a69)}'+
      '#rbc-journey .rbc-ui-btn:where(.rbc-ui-sel,.rbc-ui-pick){--rbc-ui-line:#fff;color:#211632}'+
      '#rbc-journey .j-primary{--rbc-ui-line:#ffe394;--rbc-ui-fill:#dcb057;color:#241530}'+
      '#rbc-journey .j-selected{--rbc-ui-line:#f7d379;--rbc-ui-fill:var(--j-sel,#76557c);color:#fff4bf}'+
      '#rbc-journey .j-tab{--rbc-ui-line:var(--j-tab-line,#73598b);--rbc-ui-fill:var(--j-tab,#3f2c58)}'+
      '#rbc-journey .j-flat{--rbc-ui-line:var(--j-flat,#413059);--rbc-ui-fill:var(--j-flat,#413059)}'+
      '#rbc-journey .rbc-ui-off{--rbc-ui-fill:var(--j-dead,#302541);--rbc-ui-line:var(--j-dead-line,#514161);color:#aa9abb}'+
      '#rbc-journey .rbc-ui-btn.j-quiet{background:transparent;box-shadow:none;clip-path:none}'+
      '#rbc-journey .rbc-ui-btn.j-quiet:active:not(:disabled){transform:none;background:var(--j-lift,#49345f)}'+
      '#rbc-journey .j-destination[aria-current=page]{color:#f7d379;background:var(--j-pane,#281e3c);box-shadow:inset 0 calc(var(--rbc-gp)*-2) #f7d379}'+
      '#rbc-journey .j-barb:not(.j-primary,.j-selected){background:transparent;box-shadow:none;clip-path:none;color:#fff}'+
      '#rbc-journey .j-barb:not(.j-primary,.j-selected):active:not(:disabled){transform:none;background:var(--j-lift,#49345f)}'+
      '#rbc-journey .j-barb.rbc-ui-off{color:#7d6c90}'+
      '#rbc-journey .j-week-play{font-size:calc(var(--rbc-gp)*11)}'+
      '#rbc-journey [data-rbc-pad-focus],#rbc-journey .rbc-ui-btn:focus-visible{--rbc-ui-line:#fff;outline:2px solid #fff;outline-offset:-3px}'+
      '#rbc-journey .j-primary[data-rbc-pad-focus]{--rbc-ui-line:#fff;outline-color:#281638}';
    document.head.appendChild(style);
    function fit(){
      if(overlay.style.display!=='flex')return;
      const c=root.getComputedStyle(overlay);
      const size=Math.min((overlay.clientWidth-parseFloat(c.paddingLeft)-parseFloat(c.paddingRight))/480,
        (overlay.clientHeight-parseFloat(c.paddingTop)-parseFloat(c.paddingBottom))/270);
      const native=parseFloat(root.getComputedStyle(document.documentElement).getPropertyValue('--rbc-gp'));
      overlay.style.setProperty('--rbc-gp',((native>0&&native<=size&&native>=size*.93)?native:size)+'px');
    }
    root.addEventListener('resize',fit);
    if(root.ResizeObserver)new root.ResizeObserver(fit).observe(overlay);
    H.ui.fit=fit;
  }


  // ---- Menu colours ---------------------------------------------------------
  // Purple by default. With TEAM COLORS on, every Career menu takes the
  // school's (or NFL club's) menu colour, the same one Dynasty uses.
  const PURPLE={fill:'#392751',pane:'#281e3c',head:'#241934',rule:'#796093',well:'#160e28',off:'#59486b',
    btn:'#503a69','btn-line':'#917aa7',tab:'#3f2c58','tab-line':'#73598b',flat:'#413059',sel:'#76557c',
    dead:'#302541','dead-line':'#514161',ink:'#211930',strip:'#372a50',screen:'#1d1630',lift:'#49345f'};
  const PREF='rbc27-career-menu-colors';
  const menus={team:()=>{try{return root.localStorage.getItem(PREF)==='team';}catch(_){return false;}},
    set:on=>{try{root.localStorage.setItem(PREF,on?'team':'purple');}catch(_){}}};
  function shade(c,k){return 'rgb('+c.map(v=>Math.max(0,Math.min(255,Math.round(k>=1?v+(255-v)*(k-1):v*k)))).join(',')+')';}
  function theme(x){
    let base=null;
    if(menus.team()&&x){
      const uid=x.pro?null:team(x).uid;
      base=uid!=null?root.RBC27TeamMenus?.colorFor?.(uid):root.RBC27Franchise?.menuColors?.()?.background||null;
    }
    if(!Array.isArray(base))return PURPLE;
    return {fill:shade(base,1),pane:shade(base,.62),head:shade(base,.52),rule:shade(base,1.45),well:shade(base,.32),off:shade(base,1.3),
      btn:shade(base,1.22),'btn-line':shade(base,1.75),tab:shade(base,.9),'tab-line':shade(base,1.45),flat:shade(base,.82),sel:shade(base,1.5),
      dead:shade(base,.7),'dead-line':shade(base,1.05),ink:shade(base,.5),strip:shade(base,.78),screen:shade(base,.42),lift:shade(base,1.15)};
  }
  function paint(overlay,x){
    const t=theme(x);
    for(const k in t)overlay.style.setProperty(k==='fill'?'--rbc-ui-fill':'--j-'+k,t[k]);
  }
  // A phone: dark bezel, a screen and a status line.
  function phone(x,y,w,h,left,right){
    return box(x,y,w,h,'#0d0a14')+box(x+1,y+1,w-2,h-2,'#3a3346')+box(x+4,y+4,w-8,h-8,'var(--j-screen,#1d1630)')+
      box(x+4,y+4,w-8,13,'rgba(0,0,0,.35)')+text(left||'',x+9,y+5,w/2,11,7,'#fff')+text(right||'',x+w/2,y+5,w/2-9,11,7,muted,'right')+
      box(x+w-3,y+h/2-8,1,16,'#5d566a');
  }
  // ---- Career world pieces: native art, people, records ---------------------
  // Crop a frame straight from the game's loaded texture pages (2048 wide).
  const images=new Map();
  function sprite(name,x,y,size,index=0){
    const game=root.JSON_game;
    const sp=game?.Sprites?.find(v=>v?.pName===(String(name).startsWith('spr_')?name:'spr_'+name));
    if(!sp)return '';
    const e=game.TPageEntries[sp.TPEntryIndex[index%sp.TPEntryIndex.length]];
    const file=game.Textures[e?.tp];
    if(!file)return '';
    if(!images.has(file)){
      const res=root.performance?.getEntriesByType('resource').find(r=>r.name.split('?')[0].endsWith('/'+file));
      images.set(file,res?.name||new URL('html5game/'+file,root.document.baseURI).href);
    }
    const scale=size/Math.max(e.w,e.h),w=e.w*scale,h=e.h*scale;
    const style=U.at(x+(size-w)/2,y+(size-h)/2,w,h)+';position:absolute;pointer-events:none;image-rendering:pixelated;'+
      'background:url("'+images.get(file)+'") no-repeat '+U.gp(-e.x*scale)+' '+U.gp(-e.y*scale)+' / '+U.gp(2048*scale)+' auto';
    return '<span aria-hidden="true" style="'+U.esc(style)+'"></span>';
  }
  // Sprites drawn in the game's key colours (pure red, green and magenta)
  // are repainted in team colours on a canvas once the page is in place.
  let serial=0;
  function keyed(name,x,y,size,index=0,kit){
    const game=root.JSON_game,sp=game?.Sprites?.find(v=>v?.pName===(String(name).startsWith('spr_')?name:'spr_'+name));
    if(!sp)return '';
    const e=game.TPageEntries[sp.TPEntryIndex[index%sp.TPEntryIndex.length]];
    if(!e)return '';
    const id='career-keyed-'+(++serial),scale=size/Math.max(e.w,e.h),w=e.w*scale,h=e.h*scale;
    const colors=kit||[[241,185,50],[76,96,158],[255,255,255]];
    root.requestAnimationFrame(()=>{
      const canvas=document.getElementById(id),file=game.Textures[e.tp];
      if(!canvas||!file)return;
      const img=new Image();
      img.onload=()=>{
        const c=canvas.getContext('2d');c.drawImage(img,e.x,e.y,e.w,e.h,0,0,e.w,e.h);
        const data=c.getImageData(0,0,e.w,e.h),px=data.data;
        for(let i=0;i<px.length;i+=4){
          const r=px[i],g=px[i+1],b=px[i+2];
          const k=r===255&&g===0&&b===0?0:r===0&&g===255&&b===0?1:r===255&&g===0&&b===255?2:-1;
          if(k>=0){px[i]=colors[k][0];px[i+1]=colors[k][1];px[i+2]=colors[k][2];}
        }
        c.putImageData(data,0,0);
      };
      img.src=new URL('html5game/'+file,root.document.baseURI).href;
    });
    return '<canvas id="'+id+'" width="'+e.w+'" height="'+e.h+'" style="position:absolute;pointer-events:none;image-rendering:pixelated;'+U.at(x+(size-w)/2,y+(size-h)/2,w,h)+'"></canvas>';
  }
  // A school's kit for keyed sprites: shirt, trim, white.
  function kit(uid){
    const c=uid!=null&&root.RBC27TeamMenus?.colorFor?.(uid);
    return c?[c.slice(0,3),[Math.round(c[0]*.45),Math.round(c[1]*.45),Math.round(c[2]*.45)],[255,255,255]]:null;
  }
  const hash=v=>{let n=0;for(const ch of String(v))n=(n*31+ch.charCodeAt(0))>>>0;return n;};
  // A face for anyone in the player's world. Roster players pass their
  // native look; everyone else gets a stable generated one.
  function person(x,p,left,y,size,coach=false){
    const n=hash(p?.name);
    if(coach)return keyed('coaches_0'+(1+n%4),left,y,size,n%9,kit(team(x).uid));
    const [skin,face,row,set]=p?.face||[n%3,n%8,0,0];
    const s={position:p?.pos||x.pos,journey:{build:{look:{skin,face,row,set}}}};
    return portrait({...x,p:null,s,pos:p?.pos||x.pos},left,y,size);
  }
  function para(str,x,y,w,lines=3,size=8,color='#fff',lead=size+5){
    let out='',v=String(str??'');
    const cols=Math.max(4,Math.floor(w/(size*.96)));
    for(let i=0;v&&i<lines;i++){
      let n=v.length;
      if(n>cols)n=v.lastIndexOf(' ',cols)>0?v.lastIndexOf(' ',cols):cols;
      let line=v.slice(0,n);
      if(i===lines-1&&v.length>n)line=v.slice(0,cols-2).trimEnd()+'..';
      out+=text(line,x,y+i*lead,w,lead,size,color);
      v=v.slice(n).trimStart();
    }
    return out;
  }
  // A dialogue bubble. own=true points right, like the player's own texts.
  function bubble(str,x,y,w,h,own=false,fill=own?'#e6c46a':'#f2eee6',size=8,ink='#241a35'){
    return box(x+2,y,w-4,h,fill)+box(x,y+2,w,h-4,fill)+box(own?x+w-9:x+3,y+h,6,3,fill)+
      para(str,x+7,y+4,w-13,Math.max(1,Math.floor((h-5)/(size+4))),size,ink,size+4);
  }
  // A dark panel with a gold caption, the frame every section sits in.
  function panel(x,y,w,h,title,right,fill){
    return box(x,y,w,h,fill)+(title?text(title,x+7,y+3,w-14,14,8,gold):'')+(right!=null?text(right,x+7,y+3,w-14,14,8,muted,'right'):'');
  }
  // A labelled meter: label, value and a bar under it.
  function meter(label,n,x,y,w,color=green,icon,frame=0){
    const l=icon?x+18:x;
    return (icon?sprite(icon,x,y+1,15,frame):'')+text(label,l,y,w-(l-x),10,7,muted)+
      bar(l,y+12,w-(l-x)-22,5,n,100,color)+text(Math.round(n),x+w-21,y+9,21,11,8,'#fff','right');
  }
  // The game's mood face for a morale value.
  const face=n=>n>=78?6:n>=62?5:n>=50?4:n>=35?3:n>=20?2:1;
  const cell=body=>'<span class="j-cell">'+body+'</span>';
  function pips(n,max,x,y,on=gold,off='#4d3c62'){
    let out='';for(let i=0;i<max;i++)out+=box(x+i*8,y,6,6,i<n?on:off);return out;
  }
  // A large button with a native icon over its label and an optional badge.
  function tile(label,icon,x,y,w,h,go,badge,cls='j-tab'){
    const size=Math.min(h-17,22);
    const body=cell((icon?sprite(icon,(w-size)/2,3,size):'')+text(label,2,h-14,w-4,11,label.length*7>w-4?6:7,'#fff','center')+
      (badge?box(w-17,2,14,11,'#b44857')+text(badge,w-17,2,14,11,7,'#fff','center'):''));
    return H.button(body,x,y,w,h,go,cls,true);
  }
  // A team's win-loss record from the save, or null.
  function record(uid){
    if(uid==null||uid<0)return null;
    try{
      const m=C.master(),t=root.gml_Script_s_get_team_by_id(m,m,uid);
      if(C.exists(t))return (C.get(t,'wins')||0)+'-'+(C.get(t,'losses')||0);
    }catch(_){}
    return null;
  }
  // This week's game: both logos, names, records and where it is played.
  function banner(x,left,y,w,h=46,info={}){
    const us=team(x),them=info.opp||matchup(x),pro=!!x.pro;
    let out=box(left,y,w,h,info.fill);
    const side=Math.min(h-10,34),mid=left+w/2;
    out+=logo(us.uid,left+6,y+(h-side)/2,side,pro)+text(String(us.name).toUpperCase(),left+side+12,y+5,w/2-side-30,15,9)+
      text(record(us.uid)||(info.line||''),left+side+12,y+21,w/2-side-30,13,8,muted);
    out+=text(them.uid==null?'':them.at?'AT':'VS',mid-14,y,28,h,9,gold,'center');
    out+=logo(them.uid,left+w-side-6,y+(h-side)/2,side,pro)+text(String(them.name).toUpperCase(),mid+16,y+5,w/2-side-30,15,9,'#fff','right')+
      text(record(them.uid)||info.right||'',mid+16,y+21,w/2-side-30,13,8,muted,'right');
    if(info.label)out+=box(left+w/2-50,y-6,100,11,'#241934')+text(info.label,left+w/2-50,y-6,100,11,7,gold,'center');
    return out;
  }
  H.ui={text,box,bar,logo,portrait,header,team,matchup,install,gold,muted,green,
    sprite,keyed,kit,person,para,bubble,panel,meter,pips,tile,record,banner,hash,face,cell,theme,paint,menus,phone};
})(typeof window!=='undefined'?window:globalThis);
