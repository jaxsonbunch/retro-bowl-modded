/* Offline franchise rules, independent of the native college calendar and player maps.
 * Opening players come from v2/nfl_rosters.csv. Saves own their players.
 * IDs match Teams.txt. All random choices advance the saved league seed.
 * pro-league.js opts a shared Coach world into proSalaryCap once. Standalone
 * Franchise keeps its original salary rules and purchasable cap. */
(function (root) {
  'use strict';
  const range = n => Array.from({length:n}, (_,i)=>i);
  const ids = range(32), divisions = range(8);
  // A league with no human club (the NFL running inside a college dynasty)
  // uses this user id. Every club then drafts and signs as the CPU does.
  const SPECTATOR=-1;
  const userOK=id=>ids.includes(id)||id===SPECTATOR;
  const slots = 'QB RB WR WR WR TE OL OL OL OL OL DL DL DL DL OLB OLB MLB DB DB S S K P'.split(' ');
  // Each club starts with a complete 24-position lineup. The six reserve
  // slots are shared by veterans and rookies; full teams can replace a reserve.
  const rounds=7, rookieSalary=1, openingBudget=250, cap=300, limit=30;
  // All 24 starters, including emergency replacements, are paid. There
  // are no invisible salaries. Six depth spots are optional. A full set
  // of veteran deals at 80 OVR costs about the entire Coach cap.
  const proPay={
    cap:250, opening:225, base:52, divisor:72,
    weight:{QB:1.9,WR:1.07,DL:1.08,OLB:1.03,DB:1.04,RB:.76,S:.84,MLB:.84,TE:.82,K:.38,P:.29},
    // [last overall pick, annual salary in millions]. Four years per deal.
    picks:[[4,15],[10,13],[20,11],[32,9],[64,6],[96,4],[128,3],[160,2],[224,1]]
  };
  const shared=s=>s.rbSim==='shared';
  const scaled=s=>shared(s)&&s.rbSalaryCap===1;
  // Coach mode sells cap room too (100 CC a step). It is kept per club, so it
  // stays with the team you bought it for.
  const bought=(s,id)=>id!==s.user?0:shared(s)?(s.rbCapBought?.[id]||0):(s.office?.boost||0);
  const ceiling=(s,id=s.user)=>(scaled(s)?proPay.cap:cap)+bought(s,id);
  const rating=p=>Math.max(1,Math.min(10,Math.round((p.ovr-35)/6)));
  const starText=ovr=>rating({ovr})/2+' STARS';
  const staffNames=['Hayes','Martin','Reed','Carter','Mills','Ward','Jones','Hill'];
  function office(s){
    return s.office ||= {credits:3,boost:0,fans:30,morale:66,facilities:[1,2,3],
      staff:[0,1].map(i=>({name:staffNames[(s.user+8+i*3)%8],level:2,face:(s.user+9+i*14)%36}))};
  }
  function upgrade(s,kind,i){
    const o=office(s);
    let price;
    if(kind==='cap'){
      price=shared(s)?100:20;
    }else if(kind==='facility' && [0,1,2].includes(i)){
      check(o.facilities[i]<10,'Facility already at maximum');
      price=o.facilities[i]+1;
    }else{
      check(kind==='hire' && [0,1].includes(i) && o.staff[i].level<10,'No better hire available');
      price=o.staff[i].level+2;
    }
    check(o.credits>=price,'Not enough coaching credits');
    o.credits-=price;
    if(kind==='cap'&&shared(s))(s.rbCapBought||={})[s.user]=(s.rbCapBought[s.user]||0)+25;
    else if(kind==='cap')o.boost+=25;
    else if(kind==='facility')o.facilities[i]++;
    else o.staff[i]=candidate(s,i);
  }
  function candidate(s,i){
    const coach=office(s).staff[i];
    return {name:staffNames[(staffNames.indexOf(coach.name)+1)%8],face:(coach.face+5)%36,level:coach.level+1};
  }
  const bySkill = (a,b)=>b.ovr-a.ovr || a.id-b.id;
  function check(ok, message) { if (!ok) throw Error(message); }
  function roll(s,n) {
    s.seed = (Math.imul(s.seed,1664525) + 1013904223) >>> 0;
    return Math.floor(s.seed / 4294967296 * n);
  }
  function shuffle(s,rows) {
    for (let i=rows.length-1;i>0;i--) {
      const j=roll(s,i+1);
      [rows[i],rows[j]]=[rows[j],rows[i]];
    }
    return rows;
  }
  function fixture(away,home) { return {away,home,a:null,h:null}; }
  const division = id=>id>>2;
  const divisionIds = d=>range(4).map(i=>4*d+i);
  const has = (g,id)=>g.home===id || g.away===id;
  const winner = g=>g.h>g.a ? g.home : g.away;
  function calendar(s,places) {
    // Each row is a perfect matching. XOR pairs all four divisions in a
    // conference without repeats. The two placement rounds form a cycle.
    const y=s.year-1, rotation=1+y%3, cross=y%4;
    const rounds=[], rivals=[];
    function round() {const row=[]; rounds.push(row); return row;}
    function add(row,a,b,flip) {row.push(flip?fixture(b,a):fixture(a,b));}
    // Rotate the opening and final divisional opponents each season.
    for (let pair=0;pair<3;pair++) {
      const k=1+(pair+y)%3;
      const first=[], second=[];
      for (const i of ids) if (i<(i^k)) {
        add(first,i,i^k,(i+y+k)%2);
        add(second,i,i^k,(i+y+k+1)%2);
      }
      rivals.push(first,second);
    }
    for (let i=0;i<4;i++) {
      const same=round(), other=round();
      for (const d of divisions) {
        const opp=d^rotation;
        for(let j=0;j<4;j++){
          const team=d*4+j, pos=(i+j)%4;
          if(d<opp)add(same,team,opp*4+pos,(i+Math.floor(y/3))%2);
          if(d<4)add(other,team,(4+(d+cross)%4)*4+pos,(i+Math.floor(y/4))%2);
        }
      }
    }
    const rest=[1,2,3].filter(i=>i!==rotation), a=round(), b=round(), extra=round();
    for(const base of [0,4]){
      const loop=[base,base^rest[0],base^rotation,base^rest[1]];
      loop.forEach((d,i)=>places[d].forEach((id,j)=>
        add(i%2?b:a,id,places[loop[(i+1)%4]][j],y%2)));
    }
    for(let d=0;d<4;d++)places[d].forEach((id,j)=>add(extra,id,places[4+(d+cross+2)%4][j],y%2));
    // Spread byes over four weeks. Each conference supplies one division
    // per week, moving its two division games into the new week.
    shuffle(s,rounds);
    const middle=[rivals[2],rivals[4],rivals[1],rivals[3]];
    const order=shuffle(s,range(4)), moved=[];
    const byes=middle.map((row,i)=>row.filter(g=>{
      if(division(g.home)%4!==order[i])return true;
      moved.push(g);return false;
    }));
    // Separate divisional dates with a nondivision game, even across a
    // bye. Keep the rescheduled games in the same window (weeks 5-14).
    const start=4+roll(s,2);
    rounds.splice(1+roll(s,2),0,rivals[0]);
    [...byes,moved].forEach((row,i)=>rounds.splice(start+2*i,0,row));
    rounds.push(rivals[5]);
    return rounds;
  }
  const primeWindows=[
    {code:'TNF',name:'THURSDAY NIGHT FOOTBALL',time:'8:15 PM ET',broadcast:'nfltnf'},
    {code:'SNF',name:'SUNDAY NIGHT FOOTBALL',time:'8:20 PM ET',broadcast:'nflnbc'},
    {code:'MNF',name:'MONDAY NIGHT FOOTBALL',time:'8:15 PM ET',broadcast:'nflespn'}
  ];
  function primetimeGames(s,week=s.week){
    if(week<1||week>18)return [];
    // Use the slate and season only. Scores, signings and reloads can't
    // move the broadcast. Week 18 reserves the final Sunday window.
    const windows=week===18?[primeWindows[1]]:primeWindows;
    const seed=(s.year*37+week)*997;
    const priority=g=>{
      const n=(Math.imul(seed^Math.imul(g.away+1,197),22695477)^Math.imul(g.home+1,2654435761))>>>0;
      return (division(g.away)===division(g.home)?0.3:0)+n/4294967296;
    };
    const games=[...(s.weeks[week-1]||[])].sort((a,b)=>priority(b)-priority(a)||a.home-b.home||a.away-b.away);
    const previousMonday=week>1&&week<18?primetimeGames(s,week-1).find(w=>w.code==='MNF')?.game:null;
    return windows.flatMap(window=>{
      const i=games.findIndex(g=>window.code!=='TNF'||!previousMonday||
        (!has(previousMonday,g.home)&&!has(previousMonday,g.away)));
      return i<0?[]:[{...window,game:games.splice(i,1)[0]}];
    });
  }
  function primetime(s,game,week=s.week){
    if(!game)return null;
    return primetimeGames(s,week).find(w=>w.game.home===game.home&&w.game.away===game.away)||null;
  }
  function table(s) {
    const rows=ids.map(id=>({id,w:0,l:0,t:0,diff:0,div:0,conf:0}));
    for(const games of s.weeks.slice(0,18))for(const g of games){
      if(g.h===null)continue;
      for(const id of [g.home,g.away]){
        const r=rows[id], margin=(g.h-g.a)*(id===g.home?1:-1);
        r.diff+=margin;
        r[margin>0?'w':margin<0?'l':'t']++;
        const pts=margin>0?2:margin===0?1:0;
        if(division(g.home)===division(g.away))r.div+=pts;
        if((g.home>>4)===(g.away>>4))r.conf+=pts;
      }
    }
    return rows;
  }
  // Clubs play unequal numbers of games during bye weeks. A tie is half a win.
  function compareRecord(a,b){
    return (2*b.w+b.t)*(a.w+a.l+a.t||1)-(2*a.w+a.t)*(b.w+b.l+b.t||1);
  }
  function sortIds(rows,list,div=false){
    return list.slice().sort((i,j)=>{
      const a=rows[i],b=rows[j];
      return compareRecord(a,b) || (div && b.div-a.div) ||
        b.conf-a.conf || b.diff-a.diff || i-j;
    });
  }
  const placesFor = rows=>divisions.map(d=>sortIds(rows,divisionIds(d),true));
  function seeds(rows){
    const places=placesFor(rows);
    return [0,4].map(d=>{
      const group=places.slice(d,d+4);
      return sortIds(rows,group.map(r=>r[0])).concat(sortIds(rows,group.flatMap(r=>r.slice(1))).slice(0,3));
    });
  }
  function bracket(s,week) {
    // The wild card round comes from seeds alone. Later rounds reseed
    // the winners, with the best remaining seed hosting the worst.
    const winners=week===19?[]:s.weeks[week-2].map(winner);
    if(week===22)return [{...fixture(winners[0],winners[1]),neutral:true}];
    const games=[];
    for(const conf of s.seeds){
      const alive=week===19?conf.slice(1):conf.filter((id,i)=>(week===20&&i===0)||winners.includes(id));
      check(alive.length===2*(22-week),'Invalid playoff field');
      while(alive.length)games.push(fixture(alive.pop(),alive.shift()));
    }
    return games;
  }
  const first='Avery Evan Miles Oliver Terrell Cole Carson Blake Leon Chase Bryce Austin Andre James Ty Aaron Tristan Jesse Devin Darius Hunter Malik Isaiah Grant Elijah Nico Andre Justin Jordan Owen Ryan Cam'.split(' ');
  const last='Reed Kelly Long Sims Turner Mason Tate James Brooks Hill Bryant Taylor Bell Lee Blair Hudson Ford Parker Smith Price Williams Wallace Webb Boyd Walker West Scott Carter White Cole Fields Stone Davis Mills Moore Ellis Fuller Green Kent Baker Ross Cross Hayes Sanders Roberts Allen Ward Martin Cook Bellamy King Hillman Graham Jones Moss Daniels Wright Burns Hart Austin Brown Newton Mitchell Perry'.split(' ');
  function player(s,pos,ovr,age,years,salary){
    const p={id:++s.serial,name:first[roll(s,first.length)]+' '+last[roll(s,last.length)],pos,ovr,age,years,salary};
    // The linked college class has individual ceilings. Give generated
    // rookies, veterans and emergency starters a ceiling too, or any $1M
    // replacement can train to 99. Do not advance the league RNG again.
    if(scaled(s))p.nflPotential=Math.min(99,ovr+3+(s.seed>>>29));
    return p;
  }
  const cost = ovr=>Math.max(1,Math.round((ovr-50)**2/95));
  const payroll = roster=>roster.reduce((v,p)=>v+p.salary,0);
  // Price at today's ability, not at the player's last salary. Pay a
  // modest premium for still-developing players and for short contracts.
  function veteranSalary(s,p,years=3){
    if(!scaled(s))return cost(p.ovr);
    const potential=p.nflPotential??(p.bars?overall(p.bars.slice(4)):p.ovr);
    const upside=p.age<28?Math.min(2,Math.max(0,potential-p.ovr)*.2):0;
    const base=Math.max(0,p.ovr+upside-proPay.base)**2/proPay.divisor;
    const age=p.age>=33?.90:p.age>=30?.96:1;
    const term=(p.age>=30?[1.08,1,.98,.96]:[1.10,1.04,1,1.04])[years-1]??1;
    return Math.max(1,Math.round(base*(proPay.weight[p.pos]||1)*age*term));
  }
  function freeAgent(s,p){
    return scaled(s)?{...p,years:2,salary:veteranSalary(s,p,2)}:p;
  }
  function pickSalary(s,i=s.pick){
    if(!scaled(s))return rookieSalary;
    return proPay.picks.find(([last])=>i<last)?.[1]??rookieSalary;
  }
  // Migrate once, including mid-offseason loads. Existing contracts stand:
  // over-cap clubs can shed payroll, play and advance, but cannot spend more.
  // Only untouched opening rosters receive the initial mix of veteran and
  // discounted young contracts. Turning debug off cannot reprice a save.
  function coachEconomy(s,enabled,fresh=false){
    if(!shared(s))return;
    office(s).boost=0;
    if(s.rbDev)delete s.rbDev.cap;
    if(!enabled||scaled(s))return;
    s.rbSalaryCap=1;
    if(fresh)for(const roster of s.teams){
      const values=roster.map(p=>veteranSalary(s,p,p.years)*(p.age<=25?.55:1));
      const scale=Math.min(1,proPay.opening/values.reduce((v,n)=>v+n,0));
      roster.forEach((p,i)=>{p.salary=Math.max(1,Math.round(values[i]*scale));});
    }
    if(s.phase==='renew')s.order=draftOrder(s);
    s.market=s.market.map(p=>{
      if(fresh)p.nflPotential=Math.min(99,p.ovr+3+(Math.imul(p.id,2654435761)>>>29));
      return freeAgent(s,p);
    });
    // Keep pending bids at their offered terms. Like all bids, they are
    // checked again against today's minimum and room on resolution.
  }
  function draftReserve(s,id=s.user,trades=s.rbPickTrades){
    if(s.phase==='season')return 0;
    if(!scaled(s))return s.phase==='renew'?rounds*rookieSalary:0;
    const order=s.order.length===ids.length?s.order:draftOrder(s);
    const remaining=(club,r)=>{
      const i=order.indexOf(club)+(r-1)*ids.length;
      return i<s.pick?0:pickSalary(s,i);
    };
    let due=0;
    for(let r=1;r<=rounds;r++)due+=remaining(id,r);
    const seen=new Set();
    if(Array.isArray(trades))for(const t of trades){
      if(!t||t.year!==s.year||!ids.includes(t.club)||!Number.isInteger(t.round)||t.round<1||t.round>rounds)continue;
      // Match onClock(): one transfer per pick, first entry wins on
      // malformed old saves. Never rebate a traded pick twice.
      const key=t.round*ids.length+t.club;
      if(seen.has(key))continue;
      seen.add(key);
      if(!ids.includes(t.owner))continue;
      if(t.owner===id)due+=remaining(t.club,t.round);
      if(t.club===id)due-=remaining(t.club,t.round);
    }
    return due;
  }
  // Spendable room, not merely cap minus payroll. Reserve $1M per missing
  // position until it is filled. Never spend savings from an unresolved bid.
  function room(s,id=s.user,roster,trades=s.rbPickTrades){
    roster??=id===s.user&&s.rbOffMarket?pendingOffseasonRoster(s):s.teams[id]||[];
    const active=s.phase==='renew'?roster.filter(p=>p.years>0&&!p.retired):roster;
    const o=s.rbMarketOffer;
    const pending=o&&o.club===id&&o.year===s.year&&o.week===s.week?
      Math.max(0,o.salary-(active.find(p=>p.id===o.replacement)?.salary||0)):0;
    return ceiling(s,id)-payroll(active)-needs(active).length-draftReserve(s,id,trades)-pending;
  }
  const needs = roster=>{
    const unfilled=slots.slice();
    for(const p of roster){const i=unfilled.indexOf(p.pos);if(i>=0)unfilled.splice(i,1);}
    return unfilled;
  };
  function starters(roster){
    return selectLineup(roster,[]);
  }
  function selectLineup(roster,preferred){
    const order=new Map(preferred.map((id,i)=>[id,i]));
    const rank=p=>order.get(p.id)??preferred.length;
    const pool=roster.slice().sort((a,b)=>rank(a)-rank(b)||bySkill(a,b));
    return slots.flatMap(pos=>{
      const i=pool.findIndex(p=>p.pos===pos);
      return i<0?[]:pool.splice(i,1);
    });
  }
  function lineupChoices(s,id=s.user){
    const book=s.rbDepthChart;
    return book?.club===id&&id===s.user&&Array.isArray(book.ids)?book.ids:[];
  }
  function lineup(s,id=s.user){
    const roster=s.teams[id],preferred=lineupChoices(s,id);
    if(!preferred.length)return starters(roster);
    const active=new Set(roster.filter(p=>p.years>0&&!p.retired).map(p=>p.id));
    return selectLineup(roster,preferred.filter(id=>active.has(id)));
  }
  function canSetStarter(s,p,role){
    const i=slots.indexOf(p.pos);
    return s.phase==='season'&&role!=null&&!p.retired&&i>=0&&p.years>0&&
      (role==='OC'?i<11:role==='DC'?i>=11&&i<22:true);
  }
  function toggleStarter(s,id,role){
    const roster=s.teams[s.user],p=roster?.find(q=>q.id===id);
    check(p&&canSetStarter(s,p,role),'Starter choice unavailable');
    const byId=new Map(roster.map(q=>[q.id,q]));
    const ids=lineupChoices(s).filter(k=>byId.get(k)?.years>0&&!byId.get(k).retired);
    if(ids.includes(id)){
      s.rbDepthChart={club:s.user,ids:ids.filter(k=>k!==id)};
      return;
    }
    const limit=slots.filter(pos=>pos===p.pos).length;
    let held=0;
    s.rbDepthChart={club:s.user,ids:[id,...ids.filter(k=>byId.get(k).pos!==p.pos||++held<limit)]};
  }
  function benchOption(s,p,role){
    if(!p||!canSetStarter(s,p,role))return null;
    const active=lineup(s);
    if(!active.includes(p))return null;
    const replacement=s.teams[s.user].filter(q=>q.pos===p.pos&&canSetStarter(s,q,role)&&!active.includes(q))
      .sort(bySkill)[0];
    return replacement?{active,replacement}:null;
  }
  function canBench(s,p,role){
    return !!benchOption(s,p,role);
  }
  function bench(s,id,role){
    const roster=s.teams[s.user],p=roster?.find(q=>q.id===id),choice=benchOption(s,p,role);
    check(choice,'No eligible reserve at this position');
    const starters=choice.active.filter(q=>q.pos===p.pos).map(q=>q===p?choice.replacement.id:q.id);
    const other=lineupChoices(s).filter(k=>roster.some(q=>q.id===k&&q.pos!==p.pos&&q.years>0&&!q.retired));
    s.rbDepthChart={club:s.user,ids:starters.concat(other)};
  }
  function fits(roster,max=cap){
    const missing=needs(roster).length;
    return missing+roster.length<=limit && payroll(roster)+missing<=max;
  }
  // A draft signing can use an empty depth slot or replace a reserve.
  // Reserving space for any missing lineup positions remains mandatory.
  function draftOption(s,p,id=s.user){
    const roster=s.teams[id], wage=pickSalary(s);
    const max=ceiling(s,id)-(scaled(s)?draftReserve(s,id)-wage:0);
    if(scaled(s))p={...p,salary:wage};
    if(fits(roster.concat(p),max))return {release:null};
    const active=new Set(starters(roster));
    // Keep qualified rookies with the club that just drafted them.
    const release=roster.filter(q=>!active.has(q)&&
      !(q.college?.qualified&&s.picks?.some(pick=>pick[2]===q.id)))
      .sort((a,b)=>a.ovr-b.ovr||b.salary-a.salary||a.id-b.id)
      .find(q=>fits(roster.filter(v=>v!==q).concat(p),max));
    return release?{release}:null;
  }
  // The weekly market uses the same cap and position requirements as an
  // immediate signing. No roster or cash moves until a bid resolves.
  function marketPlayer(s,id){
    return s.market.find(p=>p.id===id&&!p.retired&&p.years>0);
  }
  function marketRoster(s,club,replacement,p){
    const roster=s.teams[club];
    if(!roster)return null;
    if(replacement==null)return roster;
    const outgoing=roster.find(q=>q.id===replacement);
    return outgoing?.pos===p.pos?roster.filter(q=>q!==outgoing):null;
  }
  function marketScore(roster,p,years,salary){
    return salary*4+years*3+Number(starters(roster.concat(p)).includes(p));
  }
  function rivalMarketOffers(s,p){
    const years=p.age>=30?1:2;
    const salary=scaled(s)?marketTerms(s,p,{years}).minimum:Math.max(1,p.salary,cost(p.ovr));
    const positionSlots=slots.filter(pos=>pos===p.pos).length;
    const viable=ids.filter(id=>id!==s.user).map(id=>{
      const roster=s.teams[id];
      const interest=(Math.imul((s.year^p.id)|0,31)+Math.imul(id+1,0x9e3779b1)+s.week*17)>>>0;
      const extra=Number(p.ovr>=75&&interest%5===0);
      const pay=salary+extra;
      if(!fits(roster.concat({...p,salary:pay}),ceiling(s,id)))return null;
      const starts=starters(roster.concat(p)).includes(p);
      if(!starts&&roster.filter(q=>q.pos===p.pos).length>positionSlots)return null;
      return {club:id,years,salary:pay,score:marketScore(roster,p,years,pay),interest,starts};
    }).filter(Boolean).sort((a,b)=>Number(b.starts)-Number(a.starts)||a.interest-b.interest);
    return viable.slice(0,p.ovr>=75?2:1).sort((a,b)=>b.score-a.score||a.club-b.club);
  }
  function marketTerms(s,p,terms){
    const years=terms.years??2;
    check(Number.isInteger(years)&&years>=1&&years<=4,'Choose one to four years');
    // No discount for long deals: the offer score already rewards years,
    // so a cheaper long deal would always beat the CPU's full-price offer.
    const minimum=Math.max(1,p.salary+(years===1?1:0),scaled(s)?veteranSalary(s,p,years):1);
    const salary=terms.salary??minimum;
    check(Number.isSafeInteger(salary)&&salary>=1,'Choose a positive annual salary');
    return {years,salary,minimum};
  }
  function marketQuote(s,id,terms={}){
    check(s.phase==='season'&&s.week<=18&&ids.includes(s.user),'Roster locked');
    const p=marketPlayer(s,id);
    check(p,'Player unavailable');
    const {years,salary,minimum}=marketTerms(s,p,terms), replacement=terms.replacement??null;
    const roster=marketRoster(s,s.user,replacement,p);
    const offers=rivalMarketOffers(s,p), rival=offers[0]??null;
    const canFit=!!roster&&fits(roster.concat({...p,salary}),ceiling(s));
    const score=roster?marketScore(roster,p,years,salary):null;
    const leads=!!roster&&(!rival||score>rival.score);
    const room=roster?ceiling(s)-payroll(roster)-salary-needs(roster.concat(p)).length:null;
    return {id,years,salary,replacement,minimum,canFit,leads,room,rival,tied:!!rival&&score===rival.score};
  }
  function submitMarketOffer(s,id,terms){
    check(!s.rbMarketOffer||(s.rbMarketOffer.id===id&&s.rbMarketOffer.club===s.user),'Withdraw your current offer first');
    const q=marketQuote(s,id,terms);
    check(q.salary>=q.minimum,'Offer below the agent minimum');
    check(q.canFit,'Roster or salary cap reached');
    s.rbMarketOffer={id,years:q.years,salary:q.salary,replacement:q.replacement,club:s.user,year:s.year,week:s.week};
  }
  function withdrawMarketOffer(s,id){
    check(s.rbMarketOffer?.id===id&&s.rbMarketOffer.club===s.user,'No offer for this player');
    delete s.rbMarketOffer;
  }
  function resolveMarketOffer(s){
    const o=s.rbMarketOffer;
    if(!o)return;
    delete s.rbMarketOffer;
    if(o.year!==s.year||o.week!==s.week||o.club!==s.user||!ids.includes(s.user))return;
    const p=marketPlayer(s,o.id);
    if(!p){
      s.rbMarketResult={club:o.club,week:o.week,name:'PLAYER',status:'unavailable'};
      return;
    }
    const q=marketQuote(s,p.id,o);
    const won=q.canFit&&o.salary>=q.minimum&&q.leads;
    const contract=won?o:q.rival;
    const result={club:o.club,week:o.week,name:p.name,status:won?'signed':contract?'lost':'unavailable'};
    if(contract){
      const roster=s.teams[contract.club];
      s.market.splice(s.market.indexOf(p),1);
      if(won&&o.replacement!=null){
        const i=roster.findIndex(player=>player.id===o.replacement);
        const [outgoing]=roster.splice(i,1);
        s.market.push(freeAgent(s,outgoing));
      }
      roster.push({...p,years:contract.years,salary:contract.salary});
      s.market.sort(bySkill);
      result.winner=contract.club;
    }
    s.rbMarketResult=result;
  }
  function sign(s,id){
    check(s.phase==='season'&&s.week<=18,'Roster locked');
    const roster=s.teams[s.user],p=s.market.find(q=>q.id===id);
    check(p&&!p.retired&&p.years>0,'Player unavailable');
    if(scaled(s)){
      check(!s.rbMarketOffer,'Withdraw your current offer first');
      check(p.salary>=veteranSalary(s,p,p.years),'Offer below the agent minimum');
    }
    check(fits(roster.concat(p),ceiling(s)),'Roster or salary cap reached');
    if(shared(s))p.rbSignedWeek=s.year*100+s.week;
    roster.push(p);s.market.splice(s.market.indexOf(p),1);
  }
  function release(s,id){
    check(s.phase==='season'&&s.week<=18,'Roster locked');
    const roster=s.teams[s.user], p=roster.find(q=>q.id===id);
    check(p&&!lineup(s).includes(p),'Only reserves can be released');
    if(scaled(s))check(s.rbMarketOffer?.replacement!==id,'Withdraw your current offer first');
    roster.splice(roster.indexOf(p),1);s.market.push(freeAgent(s,p));
  }
  function fill(s,roster){
    for(const pos of needs(roster))roster.push(player(s,pos,56+roll(s,8),22+roll(s,5),1,1));
  }
  function begin(s,places){
    delete s.rbMarketOffer;delete s.rbMarketResult;
    s.phase='season';s.week=1;s.seeds=[];s.weeks=calendar(s,places);
    s.order=[];s.board=[];s.pick=0;
    for(const roster of s.teams){
      fill(s,roster);
      for(const p of roster){delete p.seasonStats;delete p.lastGame;delete p.lastGameWeek;}
    }
    for(const p of s.market){delete p.seasonStats;delete p.lastGame;delete p.lastGameWeek;}
    while(s.market.length<48){
      const ovr=60+roll(s,26);
      s.market.push(freeAgent(s,player(s,slots[roll(s,24)],ovr,23+roll(s,10),2,cost(ovr))));
    }
    s.market.sort(bySkill);
  }
  // Like community_rosters.csv, with age in place of college class. Pro
  // names are unquoted and club UIDs match the exhibition scratch teams.
  let opening=null,request=null;
  const rosterPath='html5game/v2/nfl_rosters.csv';
  const header='Team,First Name,Last Name,Age,Position,Skill1,Skill2,Speed,Stamina,PotSkill1,PotSkill2,PotSpeed,PotStamina,Tone,Team UID';
  const validBars=a=>Array.isArray(a)&&a.length===8&&a.every((v,i)=>
    Number.isInteger(v)&&v>=1&&v<=10&&(i<4||v>=a[i-4]));
  // Inverse of the generator's point budget, within one OVR of Madden.
  // Speed is independent so slow linemen can still have elite ratings.
  const overall=a=>Math.min(99,Math.round(45+(a[0]+a[1]+a[3])/.55));
  function loadRosterCsv(text){
    const lines=text.trim().replace(/^\uFEFF/,'').split(/\r?\n/);
    check(lines.shift()===header,'Invalid NFL roster header');
    const teams=ids.map(()=>[]),names=new Set();
    for(const line of lines){
      const cells=line.split(',').map(v=>v.trim());
      const [team,first,last,age,pos]=cells,id=Number(cells[14])-900000;
      const bars=cells.slice(5,13).map(Number),skin=Number(cells[13]),name=first+' '+last;
      check(cells.length===15&&cells.every(Boolean)&&ids.includes(id)&&!line.includes('"')&&
        Number.isInteger(+age)&&+age>=18&&[0,1,2].includes(skin)&&validBars(bars)&&
        slots[teams[id].length]===pos&&!names.has(id+' '+name),'Invalid NFL player '+team+' '+name);
      names.add(id+' '+name);
      teams[id].push({name,last,pos,age:+age,skin,bars,ovr:overall(bars)});
    }
    check(teams.every(r=>r.length===slots.length),'Incomplete NFL rosters');
    opening=teams;
  }
  // Only the two offline pro entry points request this file. A failed load
  // is retryable and must never silently create a save with fictional teams.
  async function ensureRosters(){
    if(opening)return;
    if(!request)request=root.fetch(rosterPath,{cache:'no-cache',signal:root.AbortSignal?.timeout?.(15000)}).then(r=>{
      if(!r.ok)throw Error('NFL roster HTTP '+r.status);
      return r.text();
    }).then(loadRosterCsv).finally(()=>{request=null;});
    return request;
  }
  function create(user,coach,seed,difficulty=2,face=0){
    check(userOK(user),'Choose a team');
    const s={version:1,user,difficulty,realism:false,matchLength:0,teamColors:true,scorebug:'rbc27',face,coach:String(coach).trim().slice(0,18)||'Coach',seed:seed>>>0,
      year:1,serial:0,history:[],market:[],teams:[]};
    check(opening,'Load NFL rosters first');
    for(const team of opening){
      // Scale expensive teams together instead of shortchanging the last
      // positions in the file. Leave room for seven picks on every club.
      const total=team.reduce((a,p)=>a+cost(p.ovr),0);
      s.teams.push(team.map(p=>({...p,bars:p.bars.slice(),id:++s.serial,years:1+roll(s,4),
        salary:Math.max(1,Math.floor(cost(p.ovr)*Math.min(1,openingBudget/total)))})));
    }
    office(s);
    begin(s,divisions.map(d=>shuffle(s,divisionIds(d))));
    return s;
  }
  function game(s){
    return s.phase==='season'?s.weeks[s.week-1].find(g=>has(g,s.user)):null;
  }
  function unitRating(s,id,p){
    const i=slots.indexOf(p.pos);
    const bonus=id===s.user && i>=0 && i<22 ? Math.floor((office(s).staff[i<11?0:1].level-2)/2) : 0;
    return Math.min(10,rating(p)+bonus);
  }
  function abilities(p,value){
    // Legacy saves, free agents and draft picks have only a scalar rating.
    if(!p.bars){
      const max=p.nflPotential==null?10:Math.min(10,Math.max(value+Number(p.nflPotential>p.ovr),rating({ovr:p.nflPotential})));
      return [value,value,Math.max(3,value-(['DL','OL'].includes(p.pos)?2:0)),value,max,max,Math.max(3,max),max];
    }
    const delta=rating(p)-(p.rbBarsRating??rating({ovr:overall(p.bars)})),boost=value-rating(p);
    const a=p.bars.slice();
    for(let i=0;i<4;i++){
      a[i]=Math.max(1,Math.min(10,Math.min(a[i+4],a[i]+delta)+boost));
      a[i+4]=Math.max(a[i],a[i+4]);
    }
    return a;
  }
  // A point every four games in the starting lineup. Play and Quick Sim
  // award the same participation credit, including a simulated finish.
  const gamesPerDevelopmentPoint=4;
  const developmentPoints=p=>Math.floor((p.rbDevelopmentGames||0)/gamesPerDevelopmentPoint);
  function canDevelop(p,role){
    const i=slots.indexOf(p.pos);
    if(role==null||p.retired||i<0||(role==='OC'&&i>=11)||(role==='DC'&&(i<11||i>=22)))return false;
    if(p.ovr>=Math.min(99,p.nflPotential??99))return false;
    const a=abilities(p,rating(p));
    return a.slice(0,4).some((v,j)=>v<a[j+4]);
  }
  function develop(s,id,stat,role){
    const p=s.teams[s.user]?.find(q=>q.id===id);
    check(p&&canDevelop(p,role)&&developmentPoints(p)>0,'No player upgrade available');
    const a=abilities(p,rating(p));
    check(Number.isInteger(stat)&&stat>=0&&stat<4&&a[stat]<a[stat+4],'Attribute at potential');
    a[stat]++;
    p.bars=a;
    p.ovr=Math.min(99,p.nflPotential??99,p.ovr+2);
    p.rbBarsRating=rating(p);
    p.rbDevelopmentGames-=gamesPerDevelopmentPoint;
  }
  // The native pro atlas has eight columns. The three skin groups start
  // at portraits 0, 64 and 72. Preserve the old card for unedited players.
  function portrait(p){
    const index=p.portrait??([0,64,72][p.skin??p.id%3]+p.id%8);
    const skin=index<64?0:index<72?1:2,cell=index-[0,64,72][skin];
    // Both native renderers alias rows 5 and 6 to spr_dark_006.
    const row=Math.floor(cell/8);
    return {index,skin,face_x:cell%8,face_y:row>=6?row+1:row};
  }
  function editPlayer(s,id,playerId,first,last,index){
    const p=s.teams[id]?.find(q=>q.id===playerId);
    check(p,'Player unavailable');
    first=first.trim();last=last.trim();
    check(first&&last&&first.length<=16&&last.length<=18,'Enter first and last name');
    check(Number.isInteger(index)&&index>=0&&index<96,'Choose a face');
    p.name=first+' '+last;p.last=last;p.portrait=index;p.skin=portrait(p).skin;
  }
  function average(s,id,players){
    return players.reduce((sum,p)=>sum+p.ovr+(unitRating(s,id,p)-rating(p))*2,0)/(players.length||1);
  }
  function teamRatings(s,id,players=lineup(s,id)){
    // Center the narrower NFL unit distribution at 3.5 stars for 80 OVR.
    return [0,11].map(start=>{
      const unit=players.filter(p=>slots.indexOf(p.pos)>=start&&slots.indexOf(p.pos)<start+11);
      return Math.max(1,Math.min(10,Math.round(7+(average(s,id,unit)-80)/2)));
    });
  }
  function simulate(s,id){
    const avg=average(s,id,lineup(s,id));
    // Keep fractional team differences. Rounding here made nearly every
    // opening club in the 76-82 range simulate at exactly the same strength.
    const edge=(avg-72)/7,whole=Math.floor(edge);
    return 7*Math.max(0,roll(s,5)+whole+Number(roll(s,100)<100*(edge-whole)))+3*roll(s,4);
  }
  // One seeded roll per eligible veteran after the championship. The age
  // here is the player's age next season. No position has a forced cutoff.
  function retirementChance(p){
    const start=['QB','K','P'].includes(p.pos)?36:33;
    return Math.max(0,Math.min(75,10+12*(p.age-start)));
  }
  // Store sparse lines on the player so trades and signings keep history.
  // The box-score generator owns simulation and has its own RNG stream.
  function record(p,line,week){
    const stats={games:1};
    for(const key of root.RBC27BoxScore.KEYS)if(Number.isFinite(line[key])&&line[key])stats[key]=line[key];
    p.lastGame=stats;
    p.lastGameWeek=week;
    for(const totals of [p.seasonStats??={},p.careerStats??={}]){
      for(const [key,value] of Object.entries(stats))totals[key]=(totals[key]||0)+value;
    }
  }
  function recordGame(s,g,played,lines){
    const box=root?.RBC27BoxScore;
    if(!box)return;
    const seed=box.gameSeed(s.year,s.week,g.away,g.home),week=s.year*100+s.week;
    const sim=played?null:box.game(seed,g.a,g.h,{away:box.style(s.year,g.away),home:box.style(s.year,g.home)});
    for(const side of ['away','home']){
      const id=g[side],active=lineup(s,id);
      if(played){
        // Never substitute a simulated line for missing live data.
        for(const p of active)if(lines?.has(p.id))record(p,lines.get(p.id),week);
        continue;
      }
      const depth=active.map(p=>({role:p.pos,stars:unitRating(s,id,p)/2,speed:abilities(p,unitRating(s,id,p))[2],status:'active'}));
      const split=box.split(depth,sim[side],sim[side==='away'?'home':'away'],box.sideRng(seed,side));
      if(split.punter!==undefined)split.lines[split.punter].attempts=split.punts;
      active.forEach((p,i)=>record(p,split.lines[i],week));
    }
  }
  // A league inside a dynasty asks for the shared sim (state.rbSim, set by
  // dynasty/pro-league.js): its games use the same model as college
  // (dynasty/sim-core.js) on NFL numbers. Franchise saves keep simulate().
  function simGame(s,g){
    const shared=s.rbSim==='shared'&&root&&root.RBC27SimCore;
    if(!shared)return [simulate(s,g.away),simulate(s,g.home)];
    const stars=id=>{const r=teamRatings(s,id);return (r[0]+r[1])/4;};
    const r=shared.game(stars(g.home),stars(g.away),'nfl',{neutral:s.week===22,rng:()=>roll(s,1e6)/1e6});
    return [r.away,r.home];
  }
  function advance(s,score,lines,developmentRole){
    check(s.phase==='season','Season finished');
    const mine=game(s);
    if(score && s.week>18)check(score[0]!==score[1],'Tied playoff game. Replay required.');
    if(score)check(mine && score.length===2 && score.every(v=>Number.isInteger(v)&&v>=0),'Invalid score');
    for(const g of s.weeks[s.week-1]){
      [g.a,g.h]=score&&g===mine?score:simGame(s,g);
      if(s.week>18 && g.h===g.a)g[roll(s,2)?'a':'h']+=3;
      recordGame(s,g,!!score&&g===mine,lines);
    }
    if(mine){
      for(const p of lineup(s)){
        if(canDevelop(p,developmentRole))p.rbDevelopmentGames=(p.rbDevelopmentGames||0)+1;
      }
      const o=office(s), margin=(mine.h-mine.a)*(s.user===mine.home?1:-1);
      const clamp=v=>Math.min(100,Math.max(0,v));
      o.fans=clamp(o.fans+(margin>0?6:margin<0?-5:0)+Math.floor(o.facilities[0]/3));
      o.morale=clamp(o.morale+(margin>0?4:margin<0?-4:0)+Math.floor(o.facilities[2]/4));
      o.credits+=1+Number(margin>0)+Number(o.fans>=75);
    }
    if(s.week<=18)resolveMarketOffer(s);
    if(s.week===22){
      const final=s.weeks[21][0];
      s.history.push({year:s.year,...final,champ:winner(final)});
      // Human starters get a training choice every four appearances.
      // CPU coaches get one automatic offseason session for developing
      // starters. Like the normal annual growth below, this feeds the
      // rating delta in abilities(), not banked points a buyer can spend.
      if(scaled(s))for(const id of ids){
        if(id===s.user)continue;
        for(const p of lineup(s,id)){
          if(p.age<=26&&canDevelop(p,''))p.ovr=Math.min(99,p.nflPotential??99,p.ovr+2);
        }
      }
      s.phase='renew';
      if(scaled(s))s.order=draftOrder(s);
      s.market=[];
      for(const roster of s.teams)for(const p of roster){
        p.years--;p.age++;
        const bonus=roster===s.teams[s.user] && p.age<30 && office(s).facilities[1]>2 && roll(s,20)<office(s).facilities[1]-2?1:0;
        const ceiling=Number.isFinite(p.nflPotential)?Math.min(99,Math.max(p.ovr,p.nflPotential)):99;
        p.ovr=Math.max(50,Math.min(ceiling,p.ovr+bonus+roll(s,4)+(p.age<26?0:p.age>30?-4:-2)));
        const chance=retirementChance(p);
        if(chance && roll(s,100)<chance)p.retired=true;
      }
      return;
    }
    if(++s.week===19)s.seeds=seeds(table(s));
    if(s.week>=19)s.weeks.push(bracket(s,s.week));
  }
  function replace(s,id,incoming,other){
    check(s.phase==='season' && s.week<=18,'Roster locked');
    const roster=s.teams[s.user], index=roster.findIndex(p=>p.id===id);
    check(index>=0,'Player unavailable');
    const outgoing=roster[index], trading=other!=null;
    check(!trading||!shared(s),'Use the Coach trade center');
    if(trading)check(other!==s.user && ids.includes(other) && s.week<=9,'Trade deadline passed');
    const source=trading?s.teams[other]:s.market;
    const j=source.findIndex(p=>p.id===incoming), next=source[j];
    check(next && !next.retired && next.years>0 && next.pos===outgoing.pos,'Select the same position');
    if(scaled(s)){
      check(!s.rbMarketOffer,'Withdraw your current offer first');
      if(!trading)check(next.salary>=veteranSalary(s,next,next.years),'Offer below the agent minimum');
    }
    check(payroll(roster)-outgoing.salary+next.salary<=ceiling(s)||
      scaled(s)&&next.salary<outgoing.salary,'Over the salary cap');
    if(trading){
      const value=p=>p.ovr*2-p.age-p.salary+p.years;
      check(value(outgoing)+3>=value(next),'Trade declined');
      check(payroll(source)-next.salary+outgoing.salary<=ceiling(s,other),'Other team over the cap');
    }
    if(!trading&&shared(s))next.rbSignedWeek=s.year*100+s.week;
    roster[index]=next;source[j]=trading?outgoing:freeAgent(s,outgoing);
  }
  const renewalYears=[1,2,3,4];
  function renewalPlayer(s,id){
    const p=s.teams[s.user]?.find(p=>p.id===id);
    check(s.phase==='renew' && p && !p.years && !p.retired,'Cannot extend');
    return p;
  }
  function renewalCap(s,p){
    const keep=s.teams[s.user].filter(q=>q.years && !q.retired);
    const missing=needs(keep.concat(p)).length;
    return {room:offseasonCap(s)-payroll(keep)-missing,
      rosterFits:keep.length+1+missing<=limit};
  }
  // Standalone Franchise discounts every extra year. Coach contracts
  // use current market terms even if negotiation controls are disabled.
  function renewalQuote(s,id,years,salary){
    const p=renewalPlayer(s,id);
    const preferredYears=p.age>=30?2:3;
    years??=preferredYears;
    check(renewalYears.includes(years),'Choose one to four years');
    const value=cost(p.ovr), step=Math.max(1,Math.round(value*(p.age>=30?.12:.08)));
    const minimum=scaled(s)?veteranSalary(s,p,years):Math.max(1,value+(preferredYears-years)*step);
    salary??=minimum;
    check(Number.isSafeInteger(salary)&&salary>0,'Choose a positive annual salary');
    const {room,rosterFits}=renewalCap(s,p);
    return {years,salary,preferredYears,minimum,room,roomAfter:room-salary,
      canFit:rosterFits&&salary<=room,accepts:salary>=minimum};
  }
  function extend(s,id,terms){
    const p=renewalPlayer(s,id);
    if(terms||scaled(s)){
      const q=renewalQuote(s,id,terms?terms.years:3,terms?.salary);
      check(q.accepts,'Agent countered at $'+q.minimum+'M per year');
      check(q.canFit,'Reserve cap for starters and draft picks');
      Object.assign(p,{years:q.years,salary:q.salary});
      return;
    }
    const {room,rosterFits}=renewalCap(s,p), salary=cost(p.ovr);
    check(rosterFits&&salary<=room,'Reserve cap for starters and seven picks');
    Object.assign(p,{years:3,salary});
  }
  const offseasonRounds=2, offseasonOfferLimit=3;
  const offseasonCap=(s,id=s.user)=>ceiling(s,id)-draftReserve(s,id);
  function settleExpiringContracts(s,reservePicks){
    for(const id of ids){
      const keep=s.teams[id].filter(p=>!p.retired&&p.years);
      for(const p of s.teams[id].filter(p=>!p.retired&&!p.years).sort(bySkill)){
        const offer={...p,years:2,salary:veteranSalary(s,p,2)};
        if(id!==s.user && p.ovr>=72 && keep.length<25 && fits(keep.concat(offer),reservePicks||scaled(s)?offseasonCap(s,id):cap))keep.push(offer);
        else s.market.push(offer);
      }
      s.teams[id]=keep;
    }
    s.market=s.market.sort(bySkill).slice(0,72);
  }
  function openOffseasonMarket(s){
    check(s.phase==='renew'&&!s.rbOffMarket&&userOK(s.user),'Free agency unavailable');
    settleExpiringContracts(s,true);
    // Use a subphase of contract review so legacy saves and the Coach Mode
    // handoff to the draft keep the existing league phase and calendar.
    s.rbOffMarket={round:1,club:s.user,offers:[],results:[],cpuSignings:0};
  }
  function offseasonOpen(s){
    return s.phase==='renew'&&s.rbOffMarket&&s.rbOffMarket.round<=offseasonRounds;
  }
  function pendingOffseasonRoster(s,without){
    const m=s.rbOffMarket, roster=s.teams[s.user]||[];
    if(!m||m.club!==s.user)return roster;
    return roster.concat(m.offers.filter(o=>o.id!==without).flatMap(o=>{
      const p=marketPlayer(s,o.id);
      return p?[{...p,years:o.years,salary:o.salary}]:[];
    }));
  }
  function offseasonRoom(s){
    const roster=pendingOffseasonRoster(s);
    return room(s,s.user,roster);
  }
  // Each CPU club targets one affordable player per round. A club first
  // fills an open starting spot, then looks for its best starter upgrade.
  function offseasonRivals(s){
    const bids=new Map();
    for(const club of ids){
      if(club===s.user)continue;
      const roster=s.teams[club], open=needs(roster), active=starters(roster),max=offseasonCap(s,club);
      const weakest={};
      for(const p of active)weakest[p.pos]=Math.min(weakest[p.pos]??100,p.ovr);
      let best=null, priority=0;
      for(const p of s.market){
        if(p.retired||p.years<=0)continue;
        const missing=open.includes(p.pos), upgrade=p.ovr-(weakest[p.pos]??0);
        if(!missing&&upgrade<3)continue;
        const years=p.age>=30?1:2;
        const salary=scaled(s)?marketTerms(s,p,{years}).minimum:Math.max(p.salary,cost(p.ovr),1)+Number(years===1);
        // Slightly different scouting grades prevent every GM chasing
        // the same cheap player. Quotes and resolution see identical bids.
        const grade=scaled(s)?(Math.imul(p.id+1,Math.imul(club+1,2654435761))>>>29):0;
        const interest=(missing?100+p.ovr-salary:upgrade*2-salary)+grade;
        if(interest<=priority||!fits(roster.concat({...p,salary}),max))continue;
        best={id:p.id,club,years,salary,score:marketScore(roster,p,years,salary)};
        priority=interest;
      }
      if(best){
        const previous=bids.get(best.id);
        if(!previous||best.score>previous.score)bids.set(best.id,best);
      }
    }
    return bids;
  }
  function offseasonQuote(s,id,terms={}){
    const m=s.rbOffMarket;
    check(offseasonOpen(s)&&m.club===s.user,'Free agency closed');
    const p=marketPlayer(s,id);
    check(p,'Player unavailable');
    const {years,salary,minimum}=marketTerms(s,p,terms);
    const roster=pendingOffseasonRoster(s,id), planned=roster.concat({...p,salary});
    const rival=offseasonRivals(s).get(id)??null;
    const score=marketScore(s.teams[s.user],p,years,salary);
    return {id,years,salary,minimum,rival,canFit:fits(planned,offseasonCap(s)),
      room:offseasonCap(s)-payroll(planned)-needs(planned).length,
      leads:!rival||score>rival.score,tied:!!rival&&score===rival.score};
  }
  function submitOffseasonOffer(s,id,terms){
    const q=offseasonQuote(s,id,terms), offers=s.rbOffMarket.offers;
    const i=offers.findIndex(o=>o.id===id);
    check(i>=0||offers.length<offseasonOfferLimit,'Three outstanding offers already');
    check(q.salary>=q.minimum,'Offer below the agent minimum');
    check(q.canFit,'Reserve room for other offers, starters and draft picks');
    const offer={id,years:q.years,salary:q.salary};
    if(i<0)offers.push(offer);else offers[i]=offer;
  }
  function withdrawOffseasonOffer(s,id){
    const m=s.rbOffMarket;
    check(offseasonOpen(s)&&m.club===s.user,'Free agency closed');
    m.offers=m.offers.filter(o=>o.id!==id);
  }
  function resolveOffseasonRound(s){
    check(offseasonOpen(s),'Free agency closed');
    const m=s.rbOffMarket, rivals=offseasonRivals(s);
    const human=new Map(m.club===s.user?m.offers.map(o=>[o.id,o]):[]);
    const results=[];
    let cpuSignings=0;
    s.market=s.market.filter(p=>{
      const offer=human.get(p.id), rival=rivals.get(p.id);
      const won=offer&&offer.salary>=marketTerms(s,p,offer).minimum&&
        fits(s.teams[s.user].concat({...p,salary:offer.salary}),offseasonCap(s))&&
        (!rival||marketScore(s.teams[s.user],p,offer.years,offer.salary)>rival.score);
      const winner=won?{...offer,club:s.user}:rival;
      if(offer)results.push({name:p.name,status:won?'signed':rival?'lost':'unavailable',winner:winner?.club});
      if(!winner)return true;
      s.teams[winner.club].push({...p,salary:winner.salary,years:winner.years});
      if(!won)cpuSignings++;
      return false;
    });
    m.offers=[];m.results=results;m.cpuSignings=cpuSignings;m.round++;
  }
  function draftOrder(s){
    const rows=table(s);
    // Non-playoff teams pick first, then each round's eliminated clubs
    // in reverse standings order. The runner-up and champion pick last.
    const eliminated=ids.map(()=>0);
    s.weeks.slice(18,22).forEach((games,i)=>{
      for(const g of games)eliminated[winner(g)===g.home?g.away:g.home]=i+1;
    });
    eliminated[s.history.at(-1).champ]=5;
    return sortIds(rows,ids).reverse().sort((a,b)=>eliminated[a]-eliminated[b]);
  }
  // prospects: optional real players for this class (a linked college
  // dynasty's departing players). Generated rookies fill the rest of the
  // 260-player board, so a short or missing class still drafts normally.
  function draft(s,prospects=[]){
    check(s.phase==='renew','Finish the season first');
    s.order=draftOrder(s);
    if(s.rbOffMarket){
      while(s.rbOffMarket.round<=offseasonRounds)resolveOffseasonRound(s);
      delete s.rbOffMarket;
    }else settleExpiringContracts(s,false);
    const real=prospects.filter(p=>p&&slots.includes(p.pos)&&Number.isFinite(p.ovr)).slice(0,260)
      .map(p=>({...p,bars:validBars(p.bars)?p.bars.slice():undefined,id:++s.serial,years:4,salary:rookieSalary}));
    s.board=real.concat(range(260-real.length).map(i=>player(s,slots[i%24],57+roll(s,18)+roll(s,17),21+roll(s,3),4,rookieSalary))).sort(bySkill);
    s.phase='draft';s.pick=0;s.picks=[];
    auto(s);
  }
  // The club that makes overall pick i. Coach mode's NFL trades
  // (pro-trades-core.js) save who holds a traded pick in s.rbPickTrades
  // ({year, round, club, owner}); with none, it is the club in the order.
  function onClock(s,i=s.pick){
    const club=s.order[i%32],round=1+Math.floor(i/32);
    const t=Array.isArray(s.rbPickTrades)&&s.rbPickTrades.find(t=>t&&t.year===s.year&&t.round===round&&t.club===club);
    return t&&ids.includes(t.owner)?t.owner:club;
  }
  function take(s,p,releaseId=null){
    const id=onClock(s),roster=s.teams[id];
    if(p){
      const option=draftOption(s,p,id);
      check(s.board.includes(p)&&option,'Reserve space for missing starters');
      check((option.release?.id??null)===releaseId,'Confirm the reserve release before drafting');
      if(option.release){
        roster.splice(roster.indexOf(option.release),1);
        s.market.push(freeAgent(s,option.release));
      }
      if(scaled(s))p.salary=pickSalary(s);
      roster.push(p);s.board.splice(s.board.indexOf(p),1);
      // Pick log for this draft: [overall pick (0-based), club, player id].
      (s.picks||=[]).push([s.pick,id,p.id]);
    }
    s.pick++;
  }
  function auto(s){
    while(s.pick<rounds*ids.length){
      const id=onClock(s),roster=s.teams[id];
      if(id===s.user)return;
      const open=needs(roster);
      const max=scaled(s)?ceiling(s,id)-draftReserve(s,id):cap;
      const fitsNow=q=>fits(roster.concat(scaled(s)?{...q,salary:0}:q),max);
      // Place Coach Mode qualifiers with a club that can legally sign them.
      // Within that group the board still orders by NFL overall.
      const p=s.board.find(q=>q.college?.qualified&&draftOption(s,q,id))||
        s.board.find(q=>open.includes(q.pos)&&fitsNow(q))||
        s.board.find(fitsNow)||
        s.board.find(q=>{const option=draftOption(s,q,id);return option?.release&&q.ovr>option.release.ovr;});
      if(p)take(s,p,draftOption(s,p,id).release?.id??null);
      else{
        // A full CPU roster can waive its pick rather than cut a better
        // reserve. Consume the prospect once, even if no roster spot fits.
        check(s.board.length>0,'Draft board exhausted');
        s.market.push(freeAgent(s,s.board.shift()));
        s.pick++;
      }
    }
    const places=placesFor(table(s));
    // This draft's traded picks are used; later years' stay.
    if(Array.isArray(s.rbPickTrades))s.rbPickTrades=s.rbPickTrades.filter(t=>t&&t.year>s.year);
    // An undrafted Career prospect can still sign on the same NFL market.
    for(const p of s.board)if(p.rbCareerProspect)s.market.push(freeAgent(s,p));
    s.year++;
    begin(s,places);
  }
  // After a draft-day trade moves the pick on the clock away from you, the
  // CPU clubs pick until you are up again (or the draft ends).
  function continueDraft(s){
    check(s.phase==='draft','No draft');
    if(!draftRound(s))auto(s);
  }
  function draftRound(s){
    if(s.phase!=='draft'||!Number.isInteger(s.pick)||s.pick<0||s.pick>=rounds*ids.length||
       onClock(s)!==s.user)return 0;
    return 1+Math.floor(s.pick/ids.length);
  }
  function select(s,id,releaseId=null){
    check(draftRound(s),'No pick available');
    const p=s.board.find(q=>q.id===id);
    check(id===null || p,'Prospect unavailable');
    take(s,p,releaseId);auto(s);
  }
  function validate(s){
    const gameOK=g=>g&&ids.includes(g.home)&&ids.includes(g.away)&&g.home!==g.away;
    const playerOK=p=>p&&Number.isInteger(p.id)&&typeof p.name==='string'&&slots.includes(p.pos)&&
      [p.salary,p.age,p.ovr,p.years].every(Number.isFinite)&&
      (p.portrait===undefined||Number.isInteger(p.portrait)&&p.portrait>=0&&p.portrait<96)&&
      (p.bars===undefined||validBars(p.bars));
    check(s?.version===1 && userOK(s.user) && typeof s.coach==='string' &&
      Number.isInteger(s.year) && s.year>0 && Number.isInteger(s.week) && s.week>=1 && s.week<=22 &&
      ['season','draft','renew'].includes(s.phase) && Number.isInteger(s.seed) && Number.isInteger(s.serial) &&
      Array.isArray(s.weeks) && s.weeks.length===Math.max(18,s.week) &&
      s.weeks.every(w=>Array.isArray(w)&&w.length&&w.every(gameOK)) &&
      Array.isArray(s.teams) && s.teams.length===32 && s.teams.every(r=>Array.isArray(r)&&r.every(playerOK)) &&
      Array.isArray(s.market)&&s.market.every(playerOK)&&Array.isArray(s.board)&&s.board.every(playerOK)&&
      Array.isArray(s.history)&&s.history.every(gameOK)&&Array.isArray(s.order)&&Array.isArray(s.seeds)&&
      (s.phase==='season'||s.week===22&&s.history.at(-1)?.year===s.year)&&
      (s.phase!=='draft'||draftRound(s)&&s.order.length===ids.length&&
        new Set(s.order).size===ids.length&&s.order.every(id=>ids.includes(id))&&
        s.board.length>=rounds*ids.length-s.pick),'Invalid franchise save');
    const offer=s.rbMarketOffer;
    if(offer&&(!ids.includes(offer.club)||!Number.isSafeInteger(offer.id)||
      !Number.isInteger(offer.years)||offer.years<1||offer.years>4||
      !Number.isSafeInteger(offer.salary)||offer.salary<1||
      (offer.replacement!=null&&!Number.isSafeInteger(offer.replacement))||
      offer.year!==s.year||offer.week!==s.week||s.phase!=='season'||s.week>18))delete s.rbMarketOffer;
    const market=s.rbOffMarket;
    if(market){
      if(s.phase!=='renew'||!userOK(market.club)||!Number.isInteger(market.round)||
        market.round<1||market.round>offseasonRounds+1)delete s.rbOffMarket;
      else{
        const seen=new Set();
        market.offers=(Array.isArray(market.offers)?market.offers:[]).filter(o=>{
          if(!o||!Number.isSafeInteger(o.id)||!marketPlayer(s,o.id)||seen.has(o.id)||
            !Number.isInteger(o.years)||o.years<1||o.years>4||!Number.isSafeInteger(o.salary)||o.salary<1)return false;
          seen.add(o.id);return true;
        }).slice(0,offseasonOfferLimit);
        if(!Array.isArray(market.results))market.results=[];
      }
    }
    s.difficulty??=2;s.realism??=false;s.matchLength??=0;s.teamColors??=true;s.scorebug??='rbc27';s.face??=0;
    // Older franchise saves selected a single NFL broadcast. Both now use
    // the rotating RBC27 broadcast mode, with no other save changes.
    if(['nflespn','cbs'].includes(s.scorebug))s.scorebug='rbc27';
    const o=office(s);
    const validFace=n=>Number.isInteger(n)&&n>=0&&n<36;
    const level=n=>Number.isInteger(n)&&n>=1&&n<=10;
    check([1,2,3,4].includes(s.difficulty)&&typeof s.realism==='boolean'&&
      [-1,0,1,3].includes(s.matchLength)&&typeof s.teamColors==='boolean'&&['original','rbc27'].includes(s.scorebug)&&validFace(s.face)&&
      [o.credits,o.boost,o.fans,o.morale].every(n=>Number.isSafeInteger(n)&&n>=0)&&
      o.fans<=100&&o.morale<=100&&Array.isArray(o.facilities)&&o.facilities.length===3&&
      o.facilities.every(level)&&Array.isArray(o.staff)&&o.staff.length===2&&
      o.staff.every(c=>c&&typeof c.name==='string'&&validFace(c.face)&&level(c.level)),'Invalid franchise setup');
    // Older debug saves allowed 37 players. Keep the best player at every
    // required role and the strongest eligible reserves. Place released
    // contracted players in free agency so they remain available.
    for(const roster of s.teams){
      if(roster.length+needs(roster).length<=limit)continue;
      const active=lineup(s,s.teams.indexOf(roster)), keep=new Set(active);
      for(const p of roster.slice().sort(bySkill)){
        if(keep.has(p))continue;
        if(keep.size+needs([...keep]).length>=limit)break;
        keep.add(p);
      }
      const released=roster.filter(p=>!keep.has(p));
      roster.splice(0,roster.length,...roster.filter(p=>keep.has(p)));
      for(const p of released)if(!p.retired&&p.years>0)s.market.push(freeAgent(s,p));
    }
    return s;
  }
  const api={ensureRosters,loadRosterCsv,rating,abilities,canDevelop,developmentPoints,develop,portrait,editPlayer,teamRatings,create,validate,advance,retirementChance,game,table,compareRecord,placesFor,seeds,starters,needs,payroll,cost,replace,extend,renewalQuote,
    office,coachEconomy,veteranSalary,freeAgent,pickSalary,draftReserve,room,
    marketQuote,submitMarketOffer,withdrawMarketOffer,
    openOffseasonMarket,offseasonQuote,submitOffseasonOffer,withdrawOffseasonOffer,resolveOffseasonRound,
    offseasonRoom,offseasonRounds,offseasonOfferLimit,
    draft,select,continueDraft,draftOption,draftRound,sign,release,fill,cap,limit,slots,SPECTATOR,overall,validBars,has,fits,ceiling,rounds,unitRating,upgrade,candidate};
  api.lineup=lineup;
  api.lineupChoices=lineupChoices;
  api.canSetStarter=canSetStarter;
  api.toggleStarter=toggleStarter;
  api.canBench=canBench;
  api.bench=bench;
  api.starText=starText;
  api.primetime=primetime;
  api.primetimeGames=primetimeGames;
  if(typeof module!=='undefined' && module.exports)module.exports=api;
  else root.RBC27FranchiseCore=api;
})(typeof window==='undefined'?null:window);
