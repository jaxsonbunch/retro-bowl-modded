/* Debug player career. One navigation stack and weekly clock for the whole career.
 * The preview never binds its player to a GameMaker map or a save slot. */
(function(root){
  'use strict';
  const C=root.RBC27Career, UI=root.RBC27UI, R=root.RBC27;
  if(!C||!UI||!R||root.RBC27Journey)return;
  const pages=new Map(), listeners=new Map(), held={}, stack=[];
  const destinations=[['hub','WEEK'],['football','FOOTBALL'],['player','PLAYER'],['social','PHONE']];
  let overlay, callbacks=[], view, preview, setup, notice='', timer, raf, last=0, busy=false, checkpoint;
  const top=()=>stack[stack.length-1];
  function context(){
    const temp=setup||preview, m=temp?temp.m:C.master();
    if(!temp&&(!m||!C.playerSeason(m)))return null;
    const s=temp?temp.s:C.state(m);
    if(!s)return null;
    const j=s.journey||(s.journey={}), p=temp?null:C.player(m);
    const pro=temp?temp.pro:root.RBC27ProLeague?.careerStatus(m);
    const key=setup?'hs:'+(root.RBC27CareerRecruit?.state()?.week||0):j.phase!=null?'camp:'+m.gmlyear+':'+j.phase:
      pro?'pro:'+ (j.proYear||1)+':'+pro.week:'week:'+m.gmlyear+':'+m.gmlweek;
    const x={m,s,p,j,pos:s.position||'QB',key,preview:!!preview,setup:!!setup,pro:pro||null};
    if(j.key!==key&&!busy){
      const prior=j.key;
      j.key=key; j.time=7; x.time=7;
      busy=true;
      try{
        if(prior&&!setup)listeners.forEach((fn,id)=>{try{fn(x);}catch(e){C.warn('week '+id,e);}});
        if(!temp)C.save(s,m);
      }finally{busy=false;}
    }
    x.time=j.time;
    return x;
  }
  function save(){
    const x=context();
    if(!x||x.preview)return;
    if(x.setup){
      const h=root.RBC27CareerRecruit?.state();
      if(!setup.creating&&h)C.hsKeep(x.s,h);
      return;
    }
    C.save(x.s,x.m);
    // Batch menu taps into one native checkpoint, and never use the scratch
    // roster of an exhibition, a practice, a different file or a live game.
    if(root.room_get_name?.(C.room())!=='rm_home')return;
    const file=root.global.gmlg_savename1;
    clearTimeout(checkpoint);
    checkpoint=setTimeout(()=>{
      if(!C.fullAllowed()||root.global.gmlg_savename1!==file||root.room_get_name(C.room())!=='rm_home'||
        C.exhibition()||!C.playerSeason(x.m)||C.player(x.m)!==x.p||root.RBC27FranchiseMatch?.active())return;
      try{root.gml_Script_s_savegame(x.m,x.m);}catch(e){C.warn('menu checkpoint',e);}
    },900);
  }
  function spend(n){
    const x=context();
    if(!x||!Number.isInteger(n)||n<0)return false;
    if(x.time<n){toast('You need '+n+' free blocks.');return false;}
    x.j.time-=n;
    return true;
  }
  function button(label,x,y,w,h,go,cls,html,attributes){
    const attrs={...attributes,'data-journey':callbacks.length,style:UI.at(x,y,w,h)};
    if(!html&&String(label).length*8>w-6)attrs.style+=';font-size:'+UI.gp((w-6)/String(label).length);
    if(!go)attrs.disabled='disabled';
    callbacks.push(go);
    return UI.button(html?label:UI.esc(label),{attrs,cls:go?cls:'rbc-ui-off'});
  }
  function rowLink(title,detail,go,x,y,w,h){
    const {cell,text:t,box,gold,muted}=root.RBC27Journey.ui;
    return button(cell(box(0,h-1,w,1,'var(--j-rule,#796093)')+
      t(title,8,3,w-31,16,9)+t(detail,8,19,w-31,13,7,muted)+t('›',w-19,5,12,24,11,gold,'right')),
      x,y,w,h,go,'j-quiet',true,{'aria-label':title});
  }
  function icon(name,x,go,cls){
    const attrs={'data-journey':callbacks.length};
    if(go===back)attrs['data-back']='';
    callbacks.push(go);
    return UI.icon(name,{style:UI.at(x,235,32,30),attrs,cls});
  }
  function label(str,x,y,w,h,size=8,style=''){
    return '<div style="'+UI.at(x,y,w,h)+';font-size:'+UI.gp(size)+';line-height:'+UI.gp(h)+';text-align:center;overflow:hidden;white-space:nowrap;'+style+'">'+UI.esc(String(str))+'</div>';
  }
  function wrap(str){
    const lines=[];
    String(str).split('\n').forEach(line=>{
      while(line.length>59){
        let n=line.lastIndexOf(' ',59);
        if(n<15)n=59;
        lines.push(line.slice(0,n));line=line.slice(n).trimStart();
      }
      lines.push(line);
    });
    return lines;
  }
  function render(){
    if(!top())return;
    const x=context(), current=top();
    if(!x||!C.fullAllowed()){close();return;}
    callbacks=[];
    view=pages.get(current.id)(x);
    const H=root.RBC27Journey, showDestinations=view.destinations&&!setup;
    let out=H.ui.header(x,view.title||'CAREER');
    const note=String(view.note||'');
    if(note)out+=H.ui.text(note,12,31,456,18,8,H.ui.muted);
    const items=view.items||[], lines=view.body?wrap(view.body):[];
    const count=Math.max(1,Math.ceil(items.length/5),Math.ceil(lines.length/10));
    const i=current.index=Math.min(count-1,Math.max(0,current.index));
    if(view.extra)out+=view.extra;
    else if(lines.length){
      out+=H.ui.box(12,52,456,178)+lines.slice(10*i,10*i+10).map((v,n)=>H.ui.text(v,20,58+n*16,440,16)).join('');
    }else items.slice(i*5,i*5+5).forEach((item,k)=>{
      const name=String(item.label||''), detail=String(item.detail||'');
      // Plain choices read as rows, like the Week screen; picked or primary ones keep their button.
      if(!item.cls||item.cls==='j-flat'){
        const go=item.disabled?null:item.go,{cell,text:t,box,gold,muted}=H.ui;
        out+=button(cell(box(0,32,452,1,'var(--j-rule,#796093)')+t(name,8,2,420,16,9,go?'#fff':muted)+
          t(detail,8,18,420,13,7,go?muted:'#7d6c90')+(go?t('›',428,5,16,24,11,gold,'right'):'')),
          14,52+36*k,452,33,go,'j-quiet',true,{'aria-label':name});
        return;
      }
      function span(v,w){
        return '<span style="pointer-events:none;text-align:left;white-space:nowrap;overflow:hidden;width:'+UI.gp(w)+';font-size:'+UI.gp(Math.min(8.5,w/Math.max(1,v.length)))+'">'+UI.esc(v)+'</span>';
      }
      out+=button(span(name,155)+'<span style="width:'+UI.gp(8)+'"></span>'+span(detail,261),14,55+35*k,452,31,item.disabled?null:item.go,item.cls||'j-flat',true);
    });
    // Every career page shares the Week screen's bottom bar.
    const bar=!setup;
    if(bar)out+=H.ui.box(0,234,480,36,'var(--j-head,#241934)');
    out+=icon('back',12,back,bar?'j-quiet':undefined);
    if(showDestinations){
      destinations.forEach(([id,title],index)=>{
        const selected=current.id===id;
        const unread=id==='social'?view.unread??H.inbox(x).unread:0;
        const caption=unread?title+' '+unread:title;
        out+=button(caption,50+index*106,235,102,32,()=>{if(!selected)home(id);},
          'j-quiet j-destination',false,selected?{'aria-current':'page'}:undefined);
      });
    }else{
      if(current.id==='teleport')out+=button('EXIT TEST',49,235,94,30,close);
      else if(current.id!=='hub'&&!setup){
        // The section this page belongs to, in place of MY CAREER.
        const root=stack.find(f=>destinations.some(([id])=>id===f.id))?.id||'hub';
        const title=destinations.find(([id])=>id===root)[1];
        out+=button(title,49,235,94,32,()=>home(root),'j-quiet j-destination',false,{'aria-current':'page','aria-label':'Back to '+title});
      }
      if(setup&&!setup.creating)out+=button('HIGH SCHOOL',50,235,98,30,finishSetup);
      let tail=view.footer||'';
      if(count>1){
        tail+=icon('back',173,()=>{current.index=(i+count-1)%count;render();},'j-quiet');
        tail+=label((i+1)+' / '+count,207,236,66,28)+icon('next',275,()=>{current.index=(i+1)%count;render();},'j-quiet');
      }
      // Footer buttons sit in the bar, so they read as quiet links like the tabs.
      if(tail)out+=bar?tail.replace(/class="rbc-ui-btn/g,'class="rbc-ui-btn j-barb'):tail;
    }
    rememberFocus();
    overlay.innerHTML='<div class="rbc-ui-stage">'+out+'</div>';
    overlay.dataset.page=current.id;
    // Purple, or the player's team colours when that menu option is on.
    H.ui.paint?.(overlay,x);
    UI.loadTeamLogos?.(overlay);
    if(current.focus!=null)overlay.querySelector('[data-journey="'+current.focus+'"]:not(:disabled)')?.setAttribute('data-rbc-pad-focus','');
    if(notice)showNotice();
    if(view.tick&&!raf){last=0;raf=root.requestAnimationFrame(frame);}
  }
  function rememberFocus(){
    if(!top()||overlay.dataset.page!==top().id)return;
    const id=overlay.querySelector('[data-rbc-pad-focus]')?.dataset.journey;
    if(id!=null)top().focus=id;
  }
  function navigate(code){
    const items=Array.from(overlay.querySelectorAll('button[data-journey]:not(:disabled)'));
    const selected=items.find(el=>el.hasAttribute('data-rbc-pad-focus'));
    if(code==='Space'||code==='Enter'){(selected||items[0])?.click();return;}
    let next=items[0];
    if(selected){
      const a=selected.getBoundingClientRect(), horizontal=code==='ArrowLeft'||code==='ArrowRight';
      const sign=code==='ArrowUp'||code==='ArrowLeft'?-1:1;
      let best=Infinity;next=selected;
      for(const el of items){
        const b=el.getBoundingClientRect(), dx=(b.left+b.right-a.left-a.right)/2,dy=(b.top+b.bottom-a.top-a.bottom)/2;
        const d=sign*(horizontal?dx:dy),cross=Math.abs(horizontal?dy:dx);
        if(d<=1)continue;
        const score=d+2.5*cross+cross*cross/d;
        if(score<best){next=el;best=score;}
      }
      selected.removeAttribute('data-rbc-pad-focus');
    }
    next?.setAttribute('data-rbc-pad-focus','');
  }
  function keys(){
    const pad=Array.from(root.navigator?.getGamepads?.()||[]).find(Boolean);
    const b=i=>pad?.buttons[i]?.pressed;
    return {left:!!(held.ArrowLeft||b(14)||pad?.axes[0]<-.45),right:!!(held.ArrowRight||b(15)||pad?.axes[0]>.45),
      up:!!(held.ArrowUp||b(12)||pad?.axes[1]<-.45),down:!!(held.ArrowDown||b(13)||pad?.axes[1]>.45),
      a:!!(held.Enter||held.Space||b(0)),b:!!(held.Escape||b(1))};
  }
  function frame(now){
    raf=0;
    if(!top()||!view?.tick)return;
    const dt=last?Math.min(.1,(now-last)/1000):0;last=now;
    if(view.tick(dt,keys()))render();
    if(!raf&&view?.tick)raf=root.requestAnimationFrame(frame);
  }
  function showNotice(){
    overlay.querySelector('[data-notice]')?.remove();
    const n=document.createElement('div');n.dataset.notice='';
    n.className='rbc-ui-panel';n.style.cssText=UI.at(12,32,456,23)+';z-index:3;pointer-events:none;text-align:center;line-height:'+UI.gp(20)+';font-size:'+UI.gp(Math.min(8,450/notice.length));
    n.textContent=notice;overlay.firstChild.appendChild(n);
  }
  function toast(message){
    notice=String(message);clearTimeout(timer);
    if(top())showNotice();
    timer=setTimeout(()=>{notice='';overlay?.querySelector('[data-notice]')?.remove();},2400);
  }
  function mount(){
    if(overlay)return;
    overlay=document.createElement('div');overlay.id='rbc-journey';overlay.className='rbc-ui-screen';
    overlay.style.cssText='z-index:2147483500;--rbc-ui-fill:#392751;color:white';
    document.body.appendChild(overlay);
    root.RBC27Journey.ui.install(overlay);
    overlay.addEventListener('click',e=>{
      const el=e.target.closest('[data-journey]');
      if(!el||el.disabled)return;
      const fn=callbacks[el.dataset.journey], before=callbacks;
      if(top())top().focus=el.dataset.journey;
      if(fn)fn();
      if(top()){save();if(before===callbacks)render();}
    });
    root.addEventListener('keydown',e=>{
      if(!top()||picking||/INPUT|SELECT|TEXTAREA/.test(e.target?.tagName))return;
      held[e.code]=true;
      if(!view?.tick&&/^(Arrow(Left|Right|Up|Down)|Space|Enter)$/.test(e.code)){
        e.preventDefault();e.stopImmediatePropagation();
        if(!e.repeat||e.code.startsWith('Arrow'))navigate(e.code);
        return;
      }
      if(e.repeat)return;
      if(e.code==='Escape'){e.preventDefault();e.stopImmediatePropagation();back();}
      if(e.code==='PageDown'||e.code==='PageUp'){top().index+=e.code==='PageDown'?1:-1;render();}
    },true);
    root.addEventListener('keyup',e=>{delete held[e.code];},true);
    root.addEventListener('blur',()=>Object.keys(held).forEach(key=>delete held[key]));
  }
  function open(id){
    if(!C.fullAllowed()||!pages.has(id)||!context())return false;
    mount();rememberFocus();overlay.style.display='flex';root.RBC27Journey.ui.fit();
    if(top()?.id!==id){
      const index=stack.findIndex(entry=>entry.id===id);
      if(index>=0)stack.length=index+1;else stack.push({id,index:0});
      notice='';
    }
    render();return true;
  }
  function home(id){stack.length=0;return open(id);}
  function close(){
    if(top()&&C.fullAllowed())save();
    if(overlay)overlay.style.display='none';
    if(raf)root.cancelAnimationFrame(raf);
    raf=0;stack.length=0;view=null;notice='';preview=null;setup=null;
  }
  function back(){
    if(view?.back){const fn=view.back;view.back=null;fn();return;}
    notice='';
    if(stack.length>1){stack.pop();render();}
    else if(setup)cancelSetup();
    else if(top()?.id==='hub'&&!preview){close();root.RBC27Home?.tab('home');root.RBC27Home?.open();}
    else if(view?.destinations&&top()?.id!=='hub')home('hub');
    else if(!preview&&context()?.j.declaring)home('draftPrep');
    else if(!preview&&context()?.j.phase!=null)home('offseason');
    else if(!preview&&context())home('hub');
    else close();
  }
  function create(m,h,done,id='builder'){
    if(!C.fullAllowed()||!pages.has('builder'))return false;
    setup={m,s:h,done,creating:id==='builder'};
    return home(id);
  }
  let picking=false;
  function chooseSchool(){
    if(!setup?.creating||picking)return;
    const session=setup;
    picking=true;
    overlay.style.visibility='hidden';
    function restore(){
      picking=false;
      overlay.style.visibility='';
      if(setup===session)render();
    }
    if(!root.RBC27HighSchools.openSchool({
      valid:()=>setup===session&&C.fullAllowed()&&C.active(),
      onPick(school,games){
        if(setup!==session)return;
        session.s.school=school;session.s.schedule=games;
      },onClose:restore
    }))restore();
  }
  function cancelSetup(){
    if(!setup)return;
    if(!setup.creating)return finishSetup();
    close();root.global.rbCareerHS=null;root.RBC27Home.dynastySlots('career');
  }
  function finishSetup(){
    if(!setup)return;
    if(setup.creating&&!setup.s.school)return chooseSchool();
    const done=setup.done;
    close();done();
  }
  function fixture(pos='QB',year=1,week=1){
    const m={gmlyear:year,gmlweek:week,gmlmyteam_id:1,gmlrelationship_boss:55};
    const s={position:pos,stars:3,ability:3,enrollmentYear:1,highSchool:'Byrnes',school:1,clout:50,money:3500};
    root.RBC27CareerLife.normalize(s,C.knobs());root.RBC27CareerBattle.normalize(s,C.knobs());
    preview={m,s};return context();
  }
  function teleport(){
    if(!C.fullAllowed()||setup)return false;
    if(!preview&&top())save();
    if(!preview)fixture();
    return home('teleport');
  }
  R.week.listen('career.journey',{after:function(){
    if(!preview&&!setup&&C.fullAllowed()&&C.playerSeason(C.master()))context();
  }});
  root.RBC27Journey={page:(id,fn)=>pages.set(id,fn),ids:()=>Array.from(pages.keys()),week:(id,fn)=>listeners.set(id,fn),rowLink,
    frame:top,creating:()=>!!setup?.creating,chooseSchool,cancelSetup,context,open,home,back,close,refresh:render,button,save,spend,toast,create,finishSetup,teleport,fixture,
    testPro:status=>{if(preview)preview.pro=status;},current:()=>top()?.id};
})(typeof window!=='undefined'?window:globalThis);
