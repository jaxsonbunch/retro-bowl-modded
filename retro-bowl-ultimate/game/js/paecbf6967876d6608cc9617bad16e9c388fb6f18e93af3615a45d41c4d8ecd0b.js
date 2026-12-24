/* Career awards read the same standings and saved winners as dynasty. */
(function(root){
  'use strict';
  const H=root.RBC27Journey,C=root.RBC27Career;
  if(!H||!C)return;
  const {text:t,box,portrait,logo,gold,muted,green}=H.ui;
  function medals(history,x,name){
    const earned=[];
    for(const year of Object.keys(history).map(Number).sort((a,b)=>b-a)){
      if(year<(x.s.enrollmentYear||1)||year>x.m.gmlyear)continue;
      const w=history[year];
      function add(title,a){
        if(a&&a.n===name&&(Number(year)!==Number(x.m.gmlyear)||Number(a.uid)===Number(x.m.gmlmyteam_id)))
          earned.push({...a,title:'Y'+year+'   '+title});
      }
      add('HEISMAN',w.heisman);
      for(const k in w.best)add('BEST '+k,w.best[k]);
      for(const a of w.allAmerica||[])add('ALL-AMERICA',a);
      for(const a of w.freshman||[])add('FRESHMAN AA',a);
    }
    return earned;
  }
  H.page('awards',x=>{
    const A=root.RBC27Awards,m=x.m,frame=H.frame(),tab=frame.tab||0;
    const name=['fname','lname'].map(k=>(x.p!=null&&C.get(x.p,k))||x.s[k]).filter(Boolean).join(' ')||'JORDAN HILL';
    const from=A?.RULES?.from||4,live=!x.preview&&A&&x.p!=null;
    const board=live?A.season(m,m.gmlweek):null;
    const race=board&&!board.winner?A.race(m,Number(m.gmlmyteam_id),name):null;
    const mine=medals(live?A.history(m)||{}:{},x,name);
    const watch=board?.winner?[board.winner]:board?.heisman||[];
    const best=Object.entries(board?.best||{}).filter(([,a])=>a).map(([k,a])=>({...a,title:'BEST '+k}));
    const rows=[watch,best,board?.allAmerica||[],board?.freshman||[],mine][tab];
    const last=Math.max(0,Math.ceil(rows.length/5)-1),page=Math.min(last,frame.list||0);
    const s=x.s.season||{};
    const winner=board?.winner;
    const summary=winner?winner.n===name&&Number(winner.uid)===Number(m.gmlmyteam_id)?'HEISMAN WINNER':'VOTING CLOSED':
      race?'HEISMAN   #'+race.place:'YEAR '+m.gmlyear;
    let out=box(10,70,147,159)+portrait(x,47,76,73)+
      t(name.toUpperCase(),16,151,135,17,9,gold,'center')+
      t(x.pos+'    '+(s.g||0)+' GP    '+(s.w||0)+' W',16,168,135,16,8,muted,'center')+
      t(summary,16,187,135,18,8,green,'center')+
      t(mine.length+' HONORS',16,205,135,17,8,'#fff','center');
    ['HEISMAN','POSITION','ALL-AMERICA','FRESHMEN','MY CASE'].forEach((title,i)=>{
      out+=H.button(title,10+i*93,35,88,29,()=>{frame.tab=i;frame.list=0;},tab===i?'j-selected':'j-tab');
    });
    let footer='';
    if(!rows.length){
      out+=box(163,70,307,159)+
        t(tab===4?'TROPHY CASE':x.preview?'TEST PLAYER':'WATCH LIST',175,107,283,21,10,gold,'center')+
        t(tab===4?'Season honors will appear here.':x.preview?'Play a signed season to see rankings.':
          m.gmlweek<from?'Rankings begin in week '+from+'.':'No eligible players yet.',175,137,283,20,8,'#fff','center');
    }else{
      rows.slice(page*5,page*5+5).forEach((a,i)=>{
        const y=70+32*i,me=a.n===name&&Number(a.uid)===Number(m.gmlmyteam_id);
        out+=box(163,y,307,30,me?'#594073':'#281e3c')+logo(a.uid,168,y+2,26)+
          t(a.title||(!tab?(winner?'WINNER':'#'+(i+1))+'  ':'')+a.pos,200,y,100,15,8,gold)+
          t(a.n,304,y,159,15,8,me?green:'#fff','right')+
          t(a.school,200,y+14,100,15,7,muted)+t(a.line||a.pts+' PTS',304,y+14,159,15,7,muted,'right');
      });
      footer=last?H.button('PREV',165,237,95,28,page?()=>frame.list=page-1:null)+
        t((page+1)+' / '+(last+1),267,237,96,28,8,gold,'center')+
        H.button('NEXT',374,237,96,28,page<last?()=>frame.list=page+1:null):
        t(race&&!tab?(race.place===1?'You lead the race':(race.leader-race.pts)+' points behind the leader'):
        tab===4?'CAREER HONORS':winner?'FINAL RESULTS':'WEEK '+m.gmlweek+'    WATCH LIST',155,237,313,28,8,muted,'right');
    }
    return {title:'COLLEGE AWARDS',extra:out,footer};
  });
})(typeof window!=='undefined'?window:globalThis);
