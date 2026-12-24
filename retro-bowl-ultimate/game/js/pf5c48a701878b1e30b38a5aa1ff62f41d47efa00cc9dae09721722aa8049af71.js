/* Career uses the same saved difficulty and option map as dynasty. */
(function(root){
  'use strict';
  const H=root.RBC27Journey,C=root.RBC27Career;
  if(!H||!C)return;
  const {box,text:t,gold,muted}=H.ui;
  H.page('settings',x=>{
    const m=x.m,D=root.RBC27Difficulty,S=root.RBC27Settings;
    const demo=x.preview?(x.j.testSettings||={}):null;
    const read=(key,value)=>demo?.[key]??value;
    const n=read('difficulty',(x.setup&&x.s.difficulty)||D?.setting()||2);
    const q=read('length',(x.setup?x.s.matchLength:m.gmlop_matchlength)??0);
    const real=read('realism',(x.setup?x.s.realism:null)??D?.realismOn()??false);
    const map=m.gmlmap_options;
    const opt=k=>map!=null?C.get(map,k):null;
    const write=(k,v)=>{
      // A fixed level must actually reach the engine. Realism otherwise
      // caps native Heisman at level three and re-rates the opponent.
      if(k==='difficulty'&&real)write('realism',false);
      if(k==='menus'){H.ui.menus?.set(v);return;}
      if(demo){demo[k]=v;return;}
      if(k==='difficulty'){
        if(D.set(v)&&x.setup)x.s.difficulty=v;
      }else if(k==='realism'){
        if(D.realismOn()!==v)D.toggleRealism();
        if(x.setup)x.s.realism=v;
      }
      else if(k==='length'){
        if(x.setup)x.s.matchLength=v;
        else m.gmlop_matchlength=v;
      }else if(k.startsWith('op_')){
        C.set(map,k,v);root.gml_Script_s_save_options(m,m);
      }else S.set(k,v,m);
    };
    let out=box(10,34,460,63)+t('DIFFICULTY',18,37,126,19,9,gold)+
      t(real?'Pick a level to turn Realism off':'Choose the level for your next game',144,37,316,19,8,muted,'right');
    ['EASY','MEDIUM','ALL-AMERICAN','HEISMAN'].forEach((label,i)=>{
      out+=H.button(label,16+i*113,59,108,31,()=>write('difficulty',i+1),!real&&n===i+1?'j-selected':'j-tab');
    });
    const z=[true,1,'true','1'].includes(read('op_zoom',opt('op_zoom')));
    const dir=Number(read('op_drivedir',opt('op_drivedir')??1));
    const replay=read('op_replays',root.RBC27Replays?.mode()||0);
    const toggle=(label,k,v=read(k,S?.get(k)))=>[label,k,v?'ON':'OFF',!v];
    const rows=[
      ['QUARTERS','length',(2+Number(q))+' MIN',S?.nextMatchLength(q)??0],toggle('REALISM','realism',real),
      toggle('CAM ZOOM','op_zoom',z),['DIRECTION','op_drivedir',['LEFT','BOTH','RIGHT'][dir+1],dir===1?-1:dir+1],
      ['REPLAYS','op_replays',['OFF','DYNAMIC','ALWAYS'][replay],(replay+1)%3],toggle('TOUCH STICK','touchStick'),
      toggle('WEATHER','weather'),toggle('LIGHTING','lighting'),
      ['MENU COLORS','menus',H.ui.menus?.team()?'TEAM':'PURPLE',!H.ui.menus?.team()]
    ];
    rows.forEach(([label,key,value,next],i)=>{
      const l=10+i%2*233,y=101+26*Math.floor(i/2);
      out+=t(label,l+5,y,112,24,8)+H.button(value,l+118,y,109,24,()=>write(key,next),'j-tab');
    });
    const more=()=>{H.close();root.gml_Script_btn_click_Options(m,m);};
    return {title:'CAREER SETTINGS',extra:out,footer:!x.setup&&!demo?
      H.button('ALL GAME SETTINGS',240,236,230,29,more,'j-primary'):
      t(demo?'Test settings only':'Options carry into your next game',155,236,310,28,8,muted,'right')};
  });
})(typeof window!=='undefined'?window:globalThis);
