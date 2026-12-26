/* RBC27 procedural college football schedules. No per-frame work. */
var RBC27Schedule = (function buildScheduleModule() {
  "use strict";
  var Policy = typeof RBC27ScheduleRules!=="undefined" ? RBC27ScheduleRules :
    (typeof require==="function" ? require("./schedule-policy.js") : null);
  var Conferences = typeof RBC27Conferences!=="undefined" ? RBC27Conferences :
    (typeof require==="function" ? require("./conferences.js") : null);
  var RIVALRIES = [
    ["Michigan","Ohio State",14], ["Alabama","Auburn",14],
    ["Texas","Oklahoma",7,"Cotton Bowl"], ["Georgia","Auburn",11],
    ["South Carolina","Clemson",14],
    ["Georgia","Georgia Tech",14], ["Florida","Florida State",14],
    ["Kentucky","Louisville",14], ["Utah","BYU",13],
    ["Notre Dame","USC",12],["Notre Dame","Navy",9],
    ["Notre Dame","Stanford",10]
  ];
  var ACC_PAIRS = [
    ["Clemson","Florida State"],["Clemson","NC State"],["Clemson","Georgia Tech"],
    ["Virginia","Virginia Tech"],["North Carolina","NC State"],["North Carolina","Duke"],
    ["Duke","Wake Forest"],["Miami","Florida State"],["Miami","Virginia Tech"],
    ["Pitt","Syracuse"],["Pitt","Boston College"],["California","Stanford"],
    ["SMU","Stanford"],["Georgia Tech","Wake Forest"],["Louisville","Pitt"],
    ["Boston College","Syracuse"]
  ];
  var BIGTEN_PAIRS = [
    ["Michigan","Michigan St"],["Oregon","Washington"],["USC","UCLA"],
    ["Iowa","Nebraska"],["Purdue","Indiana"],["Minnesota","Wisconsin"],
    ["Iowa","Minnesota"],["Penn State","Rutgers"],["Maryland","Rutgers"],
    ["Illinois","Northwestern"]
  ];
  var BIG12_PAIRS = [
    ["Kansas","Kansas State"],["Baylor","TCU"],["Arizona","Arizona State"],
    ["Oklahoma State","Texas Tech"],["Iowa State","Kansas State"],
    ["Cincinnati","West Virginia"],["Houston","Texas Tech"]
  ];
  var STATES = {
    AL:[32.8,-86.8],AK:[64,-150],AZ:[34.3,-111.7],AR:[35,-92.4],
    CA:[37,-120],CO:[39,-105.5],CT:[41.6,-72.7],DE:[39,-75.5],
    FL:[28.5,-82],GA:[32.5,-83.4],HI:[21.3,-157.8],ID:[44,-114],
    IL:[40,-89],IN:[40,-86],IA:[42,-93.5],KS:[38.5,-98],
    KY:[37.8,-85.7],LA:[31,-92.3],ME:[45,-69],MD:[39,-76.7],
    MA:[42.3,-71.8],MI:[44.2,-85.5],MN:[46,-94.3],MS:[32.7,-89.7],
    MO:[38.5,-92.5],MT:[47,-110],NE:[41.5,-99.8],NV:[39.3,-116.5],
    NH:[43.7,-71.6],NJ:[40,-74.5],NM:[34.5,-106],NY:[42.8,-75],
    NC:[35.5,-79.9],ND:[47.5,-100],OH:[40.5,-82.8],OK:[35.5,-97.4],
    OR:[44,-120],PA:[41,-77.5],RI:[41.7,-71.5],SC:[33.8,-80.9],
    SD:[44.5,-100],TN:[35.8,-86],TX:[31,-99.2],UT:[39.3,-111.7],
    VT:[44,-72.7],VA:[37.5,-78.5],WA:[47.5,-120.5],WV:[38.6,-80.6],
    WI:[44.5,-89.5],WY:[43,-107.5],DC:[38.9,-77]
  };
  function hash(value) {
    var h = 2166136261;
    for (var i=0;i<String(value).length;i++) {h=Math.imul(h ^ String(value).charCodeAt(i),16777619);}
    return h>>>0;
  }
  function rng(n) {
    n=n>>>0;
    return function() {n+=0x6d2b79f5;var t=n;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
  }
  // Pure, and asked millions of times about a few hundred names while a
  // season is built, so remember each answer.
  var normalized=new Map();
  function normalize(s){
    var key=String(s||""),out=normalized.get(key);
    if(out===undefined){out=key.toLowerCase().replace(/[^a-z0-9]/g,"");normalized.set(key,out);}
    return out;
  }
  function isLongFCSYear(year) {
    var d=new Date(Date.UTC(year,8,1)),labor=1+((8-d.getUTCDay())%7);
    var nov=new Date(Date.UTC(year,10,1)),thu=1+((4-nov.getUTCDay()+7)%7)+21;
    return (Date.UTC(year,10,thu)-Date.UTC(year,8,labor)) / 86400000 >= 84;
  }
  function distance(a,b) {
    var x=STATES[a.state],y=STATES[b.state];
    if(!x||!y)return 1800;
    var r=(x[0]-y[0])*65, s=(x[1]-y[1])*50;
    return Math.sqrt(r*r+s*s);
  }
  function getConferenceTarget(t,n) {
    if(n<2)return 0;
    var target=t.tier===3 ? Math.min(8,n-1) : (t.tier===2 ?
      (t.conference===24 ? 7:8) : ([4,16,17].indexOf(t.conference)!==-1 ? 9 : (t.conference===7?0:8)));
    if(t.conference===7||t.conference===38||t.conference===56)return 0;
    target=Math.min(target,n-1,t.target-1);
    // An odd-sized FCS league cannot give every member an odd number of
    // conference games: the sum of team degrees would be odd. Drop the
    // league-wide target by one rather than shorting one arbitrary school.
    if((t.tier===2||t.tier===3||t.balancedConference) && n%2!==0 && target%2!==0)target--;
    return target;
  }
  function generate(input,season,saveSeed,options) {
    options=options||{};
    season=Math.max(1,Math.floor(Number(season)||1));
    var year=(Number(options.startYear)||2026)+season-1;
    var random=rng(hash(String(saveSeed)+":"+season+":"+(options.matchRetry||0)));
    var all=input.filter(function(x){return x&&x.active!==false&&Number(x.active)!==0&&Number(x.tier)>0&&Number(x.id)>=0;}).map(function(x){
      var t={id:+x.id,name:String(x.name),state:String(x.state||""),conference:+x.conference,
        tier:+x.tier,balancedConference:(options.changedConferences||[]).includes(+x.conference),
        games:0,confGames:0,fbsHome:0,home:0,fbsAway:0,
        fbsVisitors:0,fcsVisitors:0,d2Visitors:0,played:new Set(),money:0,p4Ooc:0,p4Visitors:0};
      // RBC27 FCS standard: 12 every season, except Ivy League's 10.
      // The FCS calendar no longer changes the roster game count.
      t.target=(t.tier===3?11:(t.tier===1?12:(t.conference===24?10:12)))-
        (options.reducedTargets?Number(options.reducedTargets[t.id]||0):0);
      // The separate active Army–Navy game competition (ID 8000) already
      // supplies the twelfth game in Week 16; do not generate it twice.
      if(t.tier===1 && (normalize(t.name)==="army"||normalize(t.name)==="navy"))t.target=11;
      var key=normalize(t.name);
      t.academy=key==="army"?1:key==="navy"?2:0;
      return t;
    });
    var byId=new Map(),byName=new Map(),confs=new Map();
    all.forEach(function(t){byId.set(t.id,t);byName.set(normalize(t.name),t);
      if(!confs.has(t.conference))confs.set(t.conference,[]);
      confs.get(t.conference).push(t);
    });
    var games=[], warnings=[],extraHawaii=null;
    // A D2 move can change the parity of the national fixture total, since
    // D2 has an 11-game target and FCS has a 12-game target. In that case
    // assign one rotating D2 school a ten-game slate before pairing anyone.
    if(options.realigned && all.reduce(function(sum,t){return sum+t.target;},0)%2) {
      var parityTeams=all.filter(function(t){return t.tier===3&&t.target===11;});
      if(parityTeams.length){
        var parityTeam=parityTeams[(season-1)%parityTeams.length];
        parityTeam.target=10;
        warnings.push("Realignment parity: "+parityTeam.name+" plays a ten-game D2 slate");
      }
    }
    // G5 schools may play up to two P4 teams (options.g6P4Max=1: the old rule).
    var g6P4Max=options.g6P4Max||2;
    function pairKey(a,b){return Math.min(a.id,b.id)+":"+Math.max(a.id,b.id);}
    var reservedContracts=new Set();
    if(Policy)Policy.contracts.forEach(function(block){
      block.choices.forEach(function(pair){
        var a=byName.get(normalize(pair[0])),b=byName.get(normalize(pair[1]));
        if(a&&b)reservedContracts.add(pairKey(a,b));
      });
    });
    function isP4(t){return t.tier===1 && Conferences.isPower(t.conference);}
    // With g5Schedule on, the Big 12 also keeps one P4/ND game; otherwise
    // the extra G5 games come out of its nonconference P4 slate.
    function isMandate(t){return t.tier===1 && (g6P4Max>1?Conferences.POWER:[14,16,17]).indexOf(t.conference)!==-1;}
    function isG6(t){return t.tier===1 && !isP4(t) && t.conference!==7;}
    function rotationBonus(a,b){
      // Rotate nonconference partners nationally rather than favoring local repeat games.
      var k=pairKey(a,b),bucket=hash(String(saveSeed)+':ooc:'+k)%7;
      var current=(season-1)%7,previous=(season+5)%7;
      return (bucket===previous?-120:bucket===current?75:0)+hash(String(saveSeed)+':'+season+':'+k)%31;
    }
    function protectedPair(a,b) {
      return a && b && a.conference===b.conference && a.conference!==7 && a.conference!==38 && a.conference!==56;
    }
    function isArmyNavy(a,b) {
      return a.academy!==0 && b.academy!==0 && a.academy!==b.academy;
    }
    function permitted(a,b,mode) {
      if(!a||!b||a.id===b.id||a.games>=a.target||b.games>=b.target||a.played.has(b.id)||isArmyNavy(a,b))return false;
      // Cheapest rejection first: most pairs fail on the conference rule.
      var conf=protectedPair(a,b);
      if(mode==="conf"&&!conf)return false;
      if((mode==="ooc"||mode==="repair")&&conf)return false;
      if(mode!=="contract" && reservedContracts.size && reservedContracts.has(pairKey(a,b)))return false;
      if(a.tier===1&&b.tier===1&&isP4(a)!==isP4(b)){
        var lower=isG6(a)?a:isG6(b)?b:null;
        // Existing annual rivalries/contracts take precedence over this cap.
        if(lower&&lower.p4Visitors>=g6P4Max&&mode!=="annual"&&mode!=="contract"&&mode!=="repair")return false;
      }
      if(a.tier!==b.tier) {
        // NCAA does not allow FBS-D2 fixtures. FCS-D2 games only occur in
        // explicitly chosen regional showcases, never in random OOC repairs.
        if(a.tier===3||b.tier===3)
          return a.tier!==1&&b.tier!==1&&mode==="showcase"&&
            a.d2Visitors<1&&b.d2Visitors<1;
        var fbs=a.tier===1?a:b, fcs=a.tier===2?a:b;
        // The last-pair repair below exists for schools that already have
        // their one FBS-FCS game, so the cap doesn't apply to it.
        if(mode!=="repair" && (fbs.fcsVisitors>=1 || fcs.fbsVisitors>=1))return false;
      }
      return true;
    }
    function chooseHome(a,b,opts) {
      if(opts.home!==undefined) return opts.home===a.id?a:b;
      if(opts.money) return a.tier===1?a:b;
      if(Policy && !protectedPair(a,b) && a.tier===1 && b.tier===1 &&
         Policy.isP4(a.conference)!==Policy.isP4(b.conference))
        return Policy.isP4(a.conference)?a:b;
      if(opts.neutral)return (season%2===0 ? a:b);
      if(a.tier===1&&b.tier===1){
        if(a.fbsHome<5 && b.fbsHome>=5)return a;
        if(b.fbsHome<5 && a.fbsHome>=5)return b;
        if(a.fbsHome!==b.fbsHome)return a.fbsHome<b.fbsHome?a:b;
      }
      if(a.home!==b.home)return a.home<b.home?a:b;
      return random()<0.5?a:b;
    }
    function addGame(a,b,opts) {
      opts=opts||{};
      if(!permitted(a,b,opts.kind||undefined))return false;
      var conf=protectedPair(a,b);
      var home=chooseHome(a,b,opts),away=home===a?b:a;
      var g={home:home.id,away:away.id,week:opts.week===undefined?null:opts.week,
        requestedWeek:opts.week===undefined?null:opts.week,locked:opts.locked===true,
        conference:conf,kind:conf?"conference":"ooc",name:opts.name||"",
        neutral:opts.neutral||false,requestedHome:opts.requestedHome===true,guarantee:opts.money?400000+Math.floor(random()*1100001):0};
      games.push(g);a.played.add(b.id);b.played.add(a.id);a.games++;b.games++;
      if(conf){a.confGames++;b.confGames++;}
      if(home.tier===1 && away.tier===1)home.fbsHome++;
      if(home.tier===1)home.home++;
      if(away.tier===1)away.fbsAway++;
      if(home.tier===2||home.tier===3)home.home++;
      if(a.tier===1&&b.tier===1&&isP4(a)!==isP4(b)){
        if(isG6(a))a.p4Visitors++;
        if(isG6(b))b.p4Visitors++;
      }
      if(a.tier!==b.tier){
        if(a.tier===3||b.tier===3){a.d2Visitors++;b.d2Visitors++;}
        else {var fbs=a.tier===1?a:b,fcs=a.tier===2?a:b;
          fbs.fcsVisitors++;fcs.fbsVisitors++;fcs.money++;}
      }
      if(!conf && a.tier===1 && b.tier===1 && (isP4(a)||normalize(a.name)==="notredame") &&
         (isP4(b)||normalize(b.name)==="notredame")){a.p4Ooc++;b.p4Ooc++;}
      return g;
    }
    var find=function(name){return byName.get(normalize(name));};
    // Week 0 games only exist in season 1. From season 2 on, Freshman
    // Admissions opens at the start of Week 1, so a Week 0 game would be
    // played with last year's graduates gone and no freshmen yet (a team
    // could take the field with 9 players). Later seasons place the same
    // games in a week both teams have open instead.
    var weekZero=season===1 && options.weekZero!==false;
    // One compensated Hawaii trip per season (its 13th game): Week 0 in
    // season 1, a shared open week after that.
    var hawaii=find("Hawaii");
    if(hawaii && options.weekZero!==false){
      var road=all.filter(function(t){return t.tier===1&&t.id!==hawaii.id &&t.conference!==hawaii.conference;})
        .sort(function(a,b){return (hash(a.id+":"+season)%997)-(hash(b.id+":"+season)%997);});
      if(road.length){extraHawaii=road[0];hawaii.target=13;extraHawaii.target=13;
        addGame(extraHawaii,hawaii,weekZero?{home:hawaii.id,week:0,locked:true,name:"Hawaii Week 0"}:
          {home:hawaii.id,name:"Hawaii trip"});}
    }
    // Tennessee's announced 2026 slate (utsports.com): [opponent, week, home].
    if(season===1 && (Number(options.startYear)||2026)===2026){
      var vols=find("Tennessee");
      [["Furman",1,true],["Georgia Tech",2,false],["Kennesaw State",3,true],["Texas",4,true],
       ["Auburn",5,true],["Arkansas",6,false],["Alabama",7,true],["South Carolina",8,false],
       ["Kentucky",10,true],["Texas A&M",11,false],["LSU",12,true],["Vanderbilt",14,false]
      ].forEach(function(r){
        var foe=find(r[0]);if(!vols||!foe||vols.played.has(foe.id))return;
        addGame(vols,foe,{week:r[1],locked:true,home:r[2]?vols.id:foe.id});
      });
    }
    // Hard, season-independent rivalry locks; location and home fields are metadata.
    (Policy ? Policy.annualGames(season) : RIVALRIES).forEach(function(r){
      var a=find(r[0]),b=find(r[1]);if(!a||!b||a.played.has(b.id))return;
      var host=(season%2===0?a:b);
      addGame(a,b,{kind:"annual",week:r[2],locked:r[2]!==null && r[2]!==undefined,
        name:r[0]+" vs "+r[1],neutral:r[3]||false,home:host.id});
    });
    // Keep tracked rivalries involving a school that moved, including an
    // FCS–D2 showcase or an FBS–FCS nonconference date.
    (options.realignmentRivals||[]).forEach(function(pair){
      var a=byId.get(pair[0]),b=byId.get(pair[1]);
      if(!a||!b||a.played.has(b.id))return;
      var crossD2=a.tier!==b.tier&&(a.tier===3||b.tier===3);
      addGame(a,b,{kind:crossD2?"showcase":"annual",
        name:a.name+" vs "+b.name,home:(season%2===0?a:b).id});
    });
    // Historical FCS-D2 games: Tuskegee vs Alabama State is mandatory in
    // Week 14. The other HBCU matchups rotate in early weeks after Year 1.
    var heritage=[
      ["Alabama A&M","Miles"],["Jackson State","Albany State"],
      ["Grambling","Clark Atlanta"],["Florida A&M","Savannah State"],
      ["South Carolina State","Virginia State"]
    ];
    var asu=find("Alabama State"),tuskegee=find("Tuskegee");
    if(asu&&tuskegee)addGame(asu,tuskegee,{kind:"showcase",week:14,
      locked:true,home:season%2===1?asu.id:tuskegee.id,
      name:"Tuskegee vs Alabama State"});
    heritage.forEach(function(pair,i){
      if(season!==1 && hash(pair[0]+":"+season+":"+saveSeed)%4===0)return;
      var fcs=find(pair[0]),d2=find(pair[1]);
      if(fcs&&d2)addGame(fcs,d2,{kind:"showcase",week:1+(i%3),
        locked:true,home:fcs.id,name:pair[0]+" vs "+pair[1]});
    });
    // Five additional rotating, regional FCS-D2 series across the country.
    // Prefer shared states, then neighboring states, and spread the showcases
    // geographically. Never route a D2 team to an FBS opponent.
    var nearby={
      WA:"OR ID",OR:"WA ID CA",CA:"OR NV AZ",ID:"WA OR MT WY",MT:"ID WY ND SD",
      WY:"MT ID UT CO",CO:"WY UT NM KS NE",NM:"CO AZ TX OK",AZ:"NM UT CA",
      UT:"AZ CO WY NV",NV:"CA UT AZ",ND:"MT SD MN",SD:"ND MN NE WY MT",
      NE:"SD IA KS CO MO",KS:"NE MO OK CO",OK:"KS TX AR MO NM",TX:"OK AR NM LA",
      MN:"ND SD IA WI",IA:"MN WI MO NE IL",WI:"IA MN IL MI",MI:"WI IN OH",
      IL:"IA WI IN MO KY",IN:"IL MI OH KY",OH:"MI IN PA WV KY",
      MO:"IA IL KS AR NE OK TN KY",AR:"MO OK TX LA MS TN",LA:"TX AR MS",
      MS:"LA AR AL TN",AL:"MS GA FL TN",FL:"AL GA",GA:"FL AL SC NC TN",
      TN:"KY NC GA AL MS AR MO VA",KY:"TN OH WV IN IL VA",SC:"GA NC",
      NC:"SC GA VA TN",VA:"NC WV MD KY TN",WV:"VA PA OH KY MD",
      MD:"VA WV PA DE",PA:"WV NY OH NJ MD",NY:"PA NJ CT MA VT",
      NJ:"NY PA DE",CT:"NY MA RI",MA:"CT NH VT NY RI",NH:"MA ME VT",
      ME:"NH",VT:"NY NH MA",RI:"MA CT",DE:"MD NJ",DC:"MD VA"
    };
    var regionalD2=all.filter(function(t){return t.tier===3&&t.d2Visitors===0;});
    var regionalFCS=all.filter(function(t){return t.tier===2&&t.d2Visitors===0;});
    regionalFCS.sort(function(a,b){return hash(a.id+":"+season+":"+saveSeed)-hash(b.id+":"+season+":"+saveSeed);});
    var usedRegions=new Set(),countRegional=0;
    var d2Slots=all.reduce(function(n,t){return n+(t.tier===3?t.target-t.games:0);},0);
    // D2's remaining games are internal. Each one uses two D2 slots.
    var regionalTarget=Math.min(d2Slots, d2Slots%2===0?4:5);
    for(var rr=0;rr<regionalFCS.length && countRegional<regionalTarget;rr++){
      var f=regionalFCS[rr];
      var local=regionalD2.filter(function(d){
        return d.d2Visitors===0 && d.games<d.target &&
          (d.state===f.state||(nearby[f.state]||"").split(" ").indexOf(d.state)!==-1)&&
          permitted(f,d,"showcase");
      });
      if(!local.length)continue;
      local.sort(function(a,b){
        return (a.state===f.state?-100:0)-(b.state===f.state?-100:0)+
          (hash(a.id+":"+f.id+":"+season)%500)-(hash(b.id+":"+f.id+":"+season)%500);
      });
      var pick=local[0],region=pick.region||Math.floor(pick.conference/5);
      if(usedRegions.has(region)&&countRegional<3)continue;
      if(addGame(f,pick,{kind:"showcase",home:f.id,
        week:1+(hash(f.id+":"+season)%5),name:"Regional FCS-D2 matchup"})){
        countRegional++;usedRegions.add(region);
      }
    }
    if(countRegional!==regionalTarget)warnings.push("Only "+countRegional+" of "+regionalTarget+" regional FCS-D2 showcases available");
    // Conference partner helper retained for possible future realignment
    // policies. The active SEC slate is exclusively sourced from Policy.
    function lockCandidates(conference,pairs,limit) {
      var ts=confs.get(conference)||[],counts=new Map();
      ts.forEach(function(t){counts.set(t.id,0);});
      games.forEach(function(g){if(g.conference && byId.get(g.home).conference===conference){
        counts.set(g.home,(counts.get(g.home)||0)+1);counts.set(g.away,(counts.get(g.away)||0)+1);
      }});
      var candidates=pairs.map(function(p){return [find(p[0]),find(p[1])];})
        .filter(function(p){return p[0]&&p[1]&&p[0].conference===conference&&p[1].conference===conference;});
      candidates.forEach(function(p){
        var a=p[0],b=p[1];if(a.played.has(b.id)){return;}
        if((counts.get(a.id)||0)<limit&&(counts.get(b.id)||0)<limit){
          if(addGame(a,b,{kind:"conf",name:"Protected rivalry"})){counts.set(a.id,counts.get(a.id)+1);counts.set(b.id,counts.get(b.id)+1);}
        }
      });
      if(conference!==17 && conference!==14)return;
      var wanted=new Map(),total=0;
      ts.forEach(function(t){var target=Math.min(limit,ts.length-1);if(conference===14 && ts.length%2 && t.id===ts[season%ts.length].id)target--;
        wanted.set(t.id,target);total+=target;});
      if(total%2!==0)wanted.set(ts[season%ts.length].id,wanted.get(ts[season%ts.length].id)-1);
      var cap=ts.length*ts.length;
      while(cap-->0){
        var eligible=ts.filter(function(t){return counts.get(t.id)<wanted.get(t.id);})
          .sort(function(a,b){return (wanted.get(b.id)-counts.get(b.id))-(wanted.get(a.id)-counts.get(a.id));});
        if(!eligible.length)break;
        var best=null,bs=-1e9;
        for(var i=0;i<eligible.length;i++)for(var j=i+1;j<eligible.length;j++){
          var a=eligible[i],b=eligible[j];if(a.played.has(b.id))continue;
          var sc=(wanted.get(a.id)-counts.get(a.id))+(wanted.get(b.id)-counts.get(b.id))+
            (a.state===b.state?0.3:0)+random();
          if(sc>bs){bs=sc;best=[a,b];}
        }
        if(!best)break;
        if(addGame(best[0],best[1],{kind:"conf",name:"Permanent partner"})){
          counts.set(best[0].id,counts.get(best[0].id)+1);counts.set(best[1].id,counts.get(best[1].id)+1);
        }
      }
    }
    // Protected matchups come from policy; other league opponents rotate.
    // Complete conference degree sequences using a randomized Havel-Hakimi
    // matching. This supports newly realigned leagues without a fixture CSV.
    function fillConference(members) {
      if(members.length<2)return;
      var desired=new Map(),sum=0;
      members.forEach(function(t){var x=getConferenceTarget(t,members.length);desired.set(t.id,x);sum+=x;});
      if(sum%2){var one=members[(season-1)%members.length];desired.set(one.id,desired.get(one.id)-1);}
      var needed=new Map();members.forEach(function(t){needed.set(t.id,Math.max(0,desired.get(t.id)-t.confGames));});
      var best=[],bestRemaining=1e9;
      for(var attempt=0;attempt<120;attempt++){
        var rem=new Map(needed),pairs=[],used=new Set();
        var existing=new Set();
        members.forEach(function(t){t.played.forEach(function(id){existing.add(pairKey(t,byId.get(id)||t));});});
        for(var k=0;k<members.length*12;k++){
          var piv=members.filter(function(t){return rem.get(t.id)>0;})
            .sort(function(a,b){return rem.get(b.id)-rem.get(a.id)+(random()-0.5)*0.4;})[0];
          if(!piv)break;
          var candidates=members.filter(function(b){return b!==piv &&rem.get(b.id)>0 &&
            !existing.has(pairKey(piv,b))&&!used.has(pairKey(piv,b))&&permitted(piv,b,"conf");});
          if(!candidates.length)break;
          candidates.sort(function(a,b){
            var ra=rem.get(a.id),rb=rem.get(b.id);
            var ca=ra*15 + (a.state===piv.state?1.5:0) +
              ((hash(piv.id+":"+a.id+":"+Math.floor((season-1)/2))%100)/100);
            var cb=rb*15 + (b.state===piv.state?1.5:0) +
              ((hash(piv.id+":"+b.id+":"+Math.floor((season-1)/2))%100)/100);
            return cb-ca+(random()-0.5)*2;
          });
          var b=candidates[0];
          pairs.push([piv,b]);used.add(pairKey(piv,b));rem.set(piv.id,rem.get(piv.id)-1);rem.set(b.id,rem.get(b.id)-1);
        }
        var remaining=0;members.forEach(function(t){remaining+=rem.get(t.id);});
        if(remaining<bestRemaining){best=pairs;bestRemaining=remaining;}
        if(remaining===0)break;
      }
      best.forEach(function(p){addGame(p[0],p[1],{kind:"conf"});});
      if(bestRemaining)warnings.push("Conference "+members[0].conference+" missing "+bestRemaining+" conference appearances");
    }
    Array.from(confs.values()).forEach(fillConference);
    // Multi-year regional and historical rivalry contracts.
    var nd=find("Notre Dame");
    if(Policy)Policy.contracts.forEach(function(block){
      if(!Policy.contractActive(block,season,saveSeed))return;
      var options=Policy.choices(block,season,saveSeed);
      for(var i=0;i<options.length;i++){
        var ca=find(options[i][0]),cb=find(options[i][1]);
        if(!permitted(ca,cb,"contract"))continue;
        var other=ca===nd?cb:(cb===nd?ca:null);
        if(other && other.conference===14){
          var ndCount=games.filter(function(g){return !g.conference &&
            (g.home===nd.id||g.away===nd.id) &&
            byId.get(g.home===nd.id?g.away:g.home).conference===14;}).length;
          if(ndCount>=5)continue;
        }
        if(addGame(ca,cb,{kind:"contract",name:"Rivalry contract: "+block.id}))break;
      }
    });
    // Non-conference games a coach asked for (nonconf-schedule.js), after
    // conference games and rivalry contracts, before the generator's own
    // non-conference fill. Same rules as any other OOC game (permitted).
    (options.requests||[]).forEach(function(r){
      var a=byId.get(Number(r.team)),b=byId.get(Number(r.opponent));
      if(a&&b)addGame(a,b,{kind:"ooc",home:r.home?a.id:b.id,name:r.name||"",requestedHome:true});
    });
    // Notre Dame has five ACC opponents (including protected Stanford).
    var acc=confs.get(14)||[];
    if(nd && nd.conference===7){
      function accGames(){return games.filter(function(g){return !g.conference &&
        (g.home===nd.id||g.away===nd.id) &&
        (byId.get(g.home).conference===14||byId.get(g.away).conference===14);}).length;}
      var tries=acc.length*2;
      while(accGames()<5 && tries-->0){
        var picks=acc.filter(function(t){return permitted(nd,t,"ooc");})
          .sort(function(a,b){return (a.games-b.games)||distance(nd,a)-distance(nd,b)+(random()-0.5)*300;});
        if(!picks.length)break;
        addGame(nd,picks[0],{kind:"ooc",name:"Notre Dame–ACC agreement"});
      }
    }
    // SEC, B1G and ACC (and Big 12, see isMandate) teams need a non-conference Power Four/ND match.
    var mandates=all.filter(isMandate).sort(function(a,b){return a.p4Ooc-b.p4Ooc||a.games-b.games;});
    mandates.forEach(function(a){
      if(a.p4Ooc||a.games>=a.target)return;
      var candidates=all.filter(function(b){return permitted(a,b,"ooc") && b.tier===1 &&
        (isP4(b)||b===nd);}).sort(function(b,c){
          var sb=(isMandate(b)&&!b.p4Ooc?500:0)+(b.target-b.games)*15-distance(a,b)/100;
          var sc=(isMandate(c)&&!c.p4Ooc?500:0)+(c.target-c.games)*15-distance(a,c)/100;
          return sc-sb+(random()-0.5)*5;
        });
      if(candidates.length)addGame(a,candidates[0],{kind:"ooc",name:"Power Four OOC"});
    });
    // One FCS guarantee game at home for each Power Four school.
    var p4s=all.filter(isP4).sort(function(a,b){return (a.games-b.games)||a.id-b.id;});
    p4s.forEach(function(a){
      if(a.fcsVisitors||a.games>=a.target)return;
      var fcs=all.filter(function(b){return b.tier===2&&permitted(a,b,"ooc");})
        .sort(function(b,c){
          return rotationBonus(a,c)-rotationBonus(a,b)+
            (hash(a.id+":"+b.id+":"+season)%100-hash(a.id+":"+c.id+":"+season)%100)/10;
        });
      // SEC/ACC reserve Week 12 for a weaker opponent, except SEC–ACC
      // Thanksgiving rivals and Stanford's late Notre Dame fixture.
      var finale=games.some(function(g){return g.locked && !g.conference &&
        (g.home===a.id||g.away===a.id) && g.requestedWeek>=12;});
      var late=(a.conference===17||a.conference===14)&&!finale;
      if(fcs.length)addGame(a,fcs[0],{kind:"ooc",money:true,
        week:late?12:undefined,locked:late,name:"FCS guarantee"});
    });
    // Prioritize FBS–FCS games before filling any remaining FCS-only OOC
    // games. Even Ivy and Pioneer teams may accept an available FBS payday.
    var lastProceduralGuarantee=null;
    all.filter(function(t){return t.tier===2&&t.fbsVisitors===0;})
      .sort(function(a,b){return a.games-b.games;}).forEach(function(a){
        var fbs=all.filter(function(b){return b.tier===1&&permitted(a,b,"ooc");})
          .sort(function(b,c){return (c.target-c.games-(b.target-b.games))*2+
            rotationBonus(a,c)-rotationBonus(a,b)+(random()-0.5)*2;});
        if(fbs.length){
          var guarantee=addGame(a,fbs[0],{kind:"ooc",money:true,name:"FBS guarantee"});
          if(guarantee)lastProceduralGuarantee=guarantee;
        }
      });
    // Once the cross-tier games are placed, both tiers need an even number
    // of internal game slots. Keep the signed and protected games intact.
    if(options.realigned && lastProceduralGuarantee &&
       all.reduce(function(sum,t){return sum+(t.tier===1?t.target-t.games:0);},0)%2){
      var fbsHost=byId.get(lastProceduralGuarantee.home);
      var fcsGuest=byId.get(lastProceduralGuarantee.away);
      games.splice(games.indexOf(lastProceduralGuarantee),1);
      fbsHost.played.delete(fcsGuest.id);
      fcsGuest.played.delete(fbsHost.id);
      fbsHost.games--;fcsGuest.games--;fbsHost.home--;
      fbsHost.fcsVisitors--;fcsGuest.fbsVisitors--;fcsGuest.money--;
    }
    function scorePartner(a,b) {
      var sameTier=a.tier===b.tier, dist=distance(a,b),sc=0;
      if(a.state&&b.state&&a.state===b.state&&a.tier!==1&&b.tier!==1)sc+=100;
      sc+=sameTier?100:10;
      // FBS opponents may come from anywhere in the country.
      if(a.tier!==1&&b.tier!==1)sc+=Math.max(0,5000-dist)/200;
      if(!protectedPair(a,b))sc+=rotationBonus(a,b);
      sc+=(b.target-b.games)*3;
      if(a.tier===1&&b.tier===1){
        sc+=90; if(a.fbsHome<5||b.fbsHome<5)sc+=40;
        if(Policy && Policy.isP4(a.conference)!==Policy.isP4(b.conference))sc+=18;
        // A G5 school's first P4 game is preferred; a second is allowed
        // when a P4 school still has an open date (g5Schedule toggle).
        var g6=isG6(a)?a:isG6(b)?b:null;
        if(g6&&(isP4(a)||isP4(b))&&g6P4Max>1)sc+=!g6.p4Visitors?60:g6.p4Visitors<g6P4Max?-40:-200;
        else if((isG6(a)&&a.p4Visitors)||(isG6(b)&&b.p4Visitors))sc-=200;
        if(isP4(a)&&isP4(b))sc+=12;
      }
      if(a.tier===2 && b.tier===2)sc+=45;
      return sc+random()*3;
    }
    function missing(){return all.reduce(function(n,t){return n+t.target-t.games;},0);}
    // Fill remaining OOC degrees; use complete feasible graph with retries
    // and local edge switching if the residual graph reaches a dead end.
    var spins=0;
    while(missing()>0 && spins++<all.length*18) {
      var remaining=all.filter(function(t){return t.games<t.target;});
      // Only inspect the tightest 24 remaining teams, not all 266 each
      // time; retain full fallback for rare stranded teams.
      remaining.sort(function(a,b){
        return (a.target-a.games)-(b.target-b.games)||
          b.tier-a.tier || a.id-b.id;
      });
      function findPivots(pool) {
        return pool.map(function(t){
          var can=remaining.filter(function(b){return permitted(t,b,"ooc");});
          return {t:t,can:can};
        }).filter(function(x){return x.can.length;})
          .sort(function(a,b){return (a.can.length-b.can.length)||
            ((b.t.target-b.t.games)-(a.t.target-a.t.games));});
      }
      var pivots=findPivots(remaining.slice(0,options.exhaustive ? remaining.length : (options.retryWide ? 96 : 24)));
      if(!pivots.length)pivots=findPivots(remaining);
      if(!pivots.length)break;
      var cur=pivots[0],choice=null,best=-Infinity;
      cur.can.forEach(function(b){
        var z=scorePartner(cur.t,b);
        if(z>best){best=z;choice=b;}
      });
      if(!choice)break;
      addGame(cur.t,choice,{kind:"ooc"});
    }
    // Fast residual-degree repair: replace one ordinary FBS OOC game
    // with two games involving the final pair of under-scheduled schools.
    // This preserves the old opponents' totals without a full regeneration.
    function unlinkFbsOoc(g){
      var h=byId.get(g.home),a=byId.get(g.away);
      games.splice(games.indexOf(g),1);
      h.played.delete(a.id);a.played.delete(h.id);
      h.games--;a.games--;h.fbsHome--;h.home--;a.fbsAway--;
      if(isG6(h)&&isP4(a))h.p4Visitors--;
      if(isG6(a)&&isP4(h))a.p4Visitors--;
      if((isP4(h)||normalize(h.name)==="notredame") &&
         (isP4(a)||normalize(a.name)==="notredame")){h.p4Ooc--;a.p4Ooc--;}
    }
    function relinkFbsOoc(g){
      var h=byId.get(g.home),a=byId.get(g.away);
      games.push(g);
      h.played.add(a.id);a.played.add(h.id);
      h.games++;a.games++;h.fbsHome++;h.home++;a.fbsAway++;
      if(isG6(h)&&isP4(a))h.p4Visitors++;
      if(isG6(a)&&isP4(h))a.p4Visitors++;
      if((isP4(h)||normalize(h.name)==="notredame") &&
         (isP4(a)||normalize(a.name)==="notredame")){h.p4Ooc++;a.p4Ooc++;}
    }
    for(var rescue=0;rescue<12&&missing()>0;rescue++){
      var shortFbs=all.filter(function(t){return t.tier===1&&t.games<t.target;});
      var rescued=false;
      for(var ri=0;ri<shortFbs.length&&!rescued;ri++)
        for(var rj=ri+1;rj<shortFbs.length&&!rescued;rj++){
          var a=shortFbs[ri],b=shortFbs[rj];
          for(var gi=0;gi<games.length;gi++){
            var g=games[gi],host=byId.get(g.home),guest=byId.get(g.away);
            if(g.locked||g.name||g.conference||g.week!==null||
               host.tier!==1||guest.tier!==1||
               (isMandate(host)&&host.p4Ooc<=1&&isP4(guest))||
               (isMandate(guest)&&guest.p4Ooc<=1&&isP4(host)))continue;
            unlinkFbsOoc(g);
            var forward=permitted(a,host,"ooc")&&permitted(b,guest,"ooc");
            var reverse=!forward&&permitted(a,guest,"ooc")&&permitted(b,host,"ooc");
            if(forward||reverse){
              addGame(a,forward?host:guest,{kind:"ooc"});
              addGame(b,forward?guest:host,{kind:"ooc"});
              rescued=true;break;
            }
            relinkFbsOoc(g);
          }
        }
      if(!rescued)break;
    }
    // A single school can finish two games short while everyone else is
    // full (most often Hawaii with its 13-game Week 0 entitlement). Split an
    // ordinary, unprotected same-tier OOC game A–B into A–school and B–school.
    // A and B retain their totals; the short school gains exactly two games.
    // Preserve the original home team's FBS-home credit, and make the short
    // school host the formerly away team. This avoids an expensive full
    // schedule-generation retry and does not touch FBS–FCS paydays.
    if(missing()===2){
      var soloCandidates=all.filter(function(t){return t.target-t.games>0;});
      if(soloCandidates.length===1 &&
         soloCandidates[0].target-soloCandidates[0].games===2){
        var solo=soloCandidates[0];
        var swapGame=games.find(function(g){
          if(g.locked||g.name||g.conference||g.week!==null)return false;
          var host=byId.get(g.home),guest=byId.get(g.away);
          if(host.tier!==solo.tier||guest.tier!==solo.tier)return false;
          if(solo.played.has(host.id)||solo.played.has(guest.id)||
             protectedPair(solo,host)||protectedPair(solo,guest))return false;
          if(reservedContracts.has(pairKey(solo,host))||
             reservedContracts.has(pairKey(solo,guest)))return false;
          // Keep Power Four opponents paired if either needs the matchup
          // for its annual major-conference/Notre Dame requirement.
          if(solo.tier===1 && isP4(host) && isP4(guest))return false;
          return true;
        });
        if(swapGame){
          var originalHome=byId.get(swapGame.home),originalAway=byId.get(swapGame.away);
          games.splice(games.indexOf(swapGame),1);
          originalHome.played.delete(originalAway.id);
          originalAway.played.delete(originalHome.id);
          originalHome.games--;originalAway.games--;
          if(solo.tier===1){
            originalHome.fbsHome--;
            originalAway.fbsAway--;
            originalHome.home--;
          } else {
            originalHome.home--;
          }
          addGame(solo,originalHome,{kind:"ooc",home:originalHome.id});
          addGame(solo,originalAway,{kind:"ooc",home:solo.id});
        }
      }
    }
    // Close rare odd-degree OOC residue (typically one FBS and one FCS
    // both already with a guarantee game). One extra FCS guarantee is
    // better than silently dropping the final match for two schools.
    if(missing()===2){
      var leftover=all.filter(function(t){return t.games<t.target;});
      if(leftover.length===2 && permitted(leftover[0],leftover[1],"repair") &&
          leftover[0].tier!==leftover[1].tier){
        addGame(leftover[0],leftover[1],{kind:"repair",money:true,name:"Additional FCS guarantee"});
      }
    }
    if(missing() && !options.exhaustive){
      // First widen the candidate shortlist; only run the expensive
      // exhaustive pairing if the wider deterministic retry also fails.
      var retryOptions=Object.assign({},options,
        options.retryWide?{exhaustive:true}:(options.matchRetry?{retryWide:true}:{matchRetry:1}));
      return generate(input,season,saveSeed,retryOptions);
    }
    if(missing())warnings.push("Unfilled game appearances: "+missing());
    // Trade home dates along a path of reversible same-tier games. FBS
    // counts home games against FBS schools. FCS aims for five home games
    // on a 12-game schedule. Intermediate teams keep their home totals.
    function homeCount(t){return t.tier===1?t.fbsHome:t.home;}
    function homeTarget(t){return t.tier===1?5:Math.floor(t.target/2)-1;}
    for(var attempt=0;attempt<10;attempt++){
      var improved=false;
      all.filter(function(t){return t.tier<3&&homeCount(t)<homeTarget(t);}).forEach(function(start){
        var q=[start.id],prev=new Map(),seen=new Set([start.id]),donor=null;
        while(q.length && donor===null){
          var uid=q.shift();
          var routes=games.filter(function(g){
            return !g.locked&&!g.requestedHome&&!g.neutral&&g.away===uid&&
              byId.get(g.home).tier===start.tier&&(start.tier===1||!g.name);
          });
          for(var ri=0;ri<routes.length;ri++){
            var g=routes[ri],next=g.home;
            if(seen.has(next))continue;
            seen.add(next);prev.set(next,{from:uid,game:g});
            if(homeCount(byId.get(next))>homeTarget(byId.get(next))){donor=next;break;}
            q.push(next);
          }
        }
        if(donor!==null){
          var cur=donor;
          while(cur!==start.id){
            var step=prev.get(cur),g=step.game,guest=byId.get(step.from),host=byId.get(cur);
            g.away=host.id;g.home=guest.id;
            host.home--;guest.home++;
            if(start.tier===1){host.fbsHome--;guest.fbsHome++;host.fbsAway++;guest.fbsAway--;}
            cur=step.from;
          }
          improved=true;
        }
      });
      if(!improved)break;
    }
    // C-USA deliberately uses the TV window in Week 0 (season 1 only, see
    // weekZero). This moves one of its ordinary 12 fixtures; unlike the
    // Hawaii exception it does not award a 13th game to either program.
    var usedZero=new Set();
    games.forEach(function(g){if(g.week===0){usedZero.add(g.home);usedZero.add(g.away);}});
    var showcases=games.filter(function(g){
      if(g.locked||g.conference || usedZero.has(g.home)||usedZero.has(g.away))return false;
      var a=byId.get(g.home),b=byId.get(g.away);
      return a&&b&&a.tier===1&&b.tier===1 &&
        (a.conference===6||b.conference===6);
    }).sort(function(a,b){
      return (hash(a.home+":"+a.away+":"+season+":"+saveSeed)%10000)-
        (hash(b.home+":"+b.away+":"+season+":"+saveSeed)%10000);
    });
    for(var sw=0,si=0;weekZero && si<showcases.length && sw<2;si++){
      var sg=showcases[si];
      if(usedZero.has(sg.home)||usedZero.has(sg.away))continue;
      sg.week=0;sg.requestedWeek=0;sg.locked=true;
      sg.name=sg.name?"C-USA Week 0: "+sg.name:"C-USA Week 0";
      usedZero.add(sg.home);usedZero.add(sg.away);sw++;
    }
    // Assign each fixture one week, with one game per team per week.
    var occupied=new Map();all.forEach(function(t){occupied.set(t.id,new Map());});
    function assign(g,w) {
      if(g.week!==null && g.week!==undefined){
        if(occupied.get(g.home).get(g.week)===g)occupied.get(g.home).delete(g.week);
        if(occupied.get(g.away).get(g.week)===g)occupied.get(g.away).delete(g.week);
      }
      g.week=w;occupied.get(g.home).set(w,g);occupied.get(g.away).set(w,g);
    }
    function weeks(g,allowAll) {
      var a=byId.get(g.home),b=byId.get(g.away),conf=g.conference;
      var list=[];
      for(var w=1;w<=14;w++){
        if(options.reservedWeeks&&((options.reservedWeeks[g.home]||[]).indexOf(w)>=0||
          (options.reservedWeeks[g.away]||[]).indexOf(w)>=0))continue;
        var legal=!Policy || (Policy.weekAllowed(a,b,g,w)&&Policy.weekAllowed(b,a,g,w));
        if(!legal && !allowAll)continue;
        var score=random()*4;
        if(!legal)score-=500;
        if(conf){score+=(w>=4&&w<=14?55:-30);score+=(w>=8&&w<=13?5:0);}
        else {score+=(w<=3?60:-5); if(w===12 &&
          ([14,17].indexOf(a.conference)!==-1 || [14,17].indexOf(b.conference)!==-1)&&
          (a.tier===2||b.tier===2||[3,6,10,12,13,15].indexOf(a.conference)!==-1||
           [3,6,10,12,13,15].indexOf(b.conference)!==-1))score+=40;}
        if(g.name==="FCS guarantee" && w<=3)score+=10;
        if(g.requestedWeek!==null && w===g.requestedWeek)score+=120;
        if(Policy)score+=Policy.weekBonus(a,b,g,w)+Policy.weekBonus(b,a,g,w);
        if(w===14 && !g.requestedWeek)score-=4;
        if(allowAll)score+=random()*30;
        list.push({week:w,score:score});
      }
      list.sort(function(x,y){return y.score-x.score;});
      return list.map(function(x){return x.week;});
    }
    var fixed=games.filter(function(g){return g.locked;});
    fixed.forEach(function(g){if(g.week===0){assign(g,0);} else if(g.requestedWeek!==null){
      // Weeks reserved by another file's games (the FCS-D2 series) are
      // taken too, or that school plays twice and the season is thrown out.
      var kept=options.reservedWeeks||{},wk=g.requestedWeek;
      if(!occupied.get(g.home).has(wk)&&!occupied.get(g.away).has(wk)&&
         (kept[g.home]||[]).indexOf(wk)<0&&(kept[g.away]||[]).indexOf(wk)<0)
        assign(g,g.requestedWeek);
      else{g.locked=false;g.week=null;warnings.push("Conflicting fixed rivalry week for "+g.name);}
    }});
    // A preferred date is still a flexible fixture. Let the week placer
    // reserve it for both teams and use requestedWeek as its preference.
    var flex=games.filter(function(g){return !g.locked;});
    flex.forEach(function(g){g.week=null;});
    // Greedy edge coloring with bounded recoloring and independent restarts.
    // With 14 week-colors and a maximum of 13 games, an ordinary full
    // season has adequate time slots; restarts avoid unlucky early choices.
    function tryPlace(g,w,depth,seen){
      if(g.locked&&g.requestedWeek!==w)return false;
      var k=g.home+":"+g.away+":"+w;if(seen.has(k))return false;seen.add(k);
      var ga=occupied.get(g.home).get(w),gb=occupied.get(g.away).get(w);
      if((!ga||ga===g)&&(!gb||gb===g)){assign(g,w);return true;}
      if(depth<=0)return false;
      var blockers=ga===gb?(ga?[ga]:[]):[ga,gb].filter(function(x){return x&&x!==g;});
      for(var i=0;i<blockers.length;i++){
        var blocker=blockers[i];if(blocker.locked)continue;
        var alternatives=weeks(blocker,true);
        for(var j=0;j<alternatives.length;j++){
          var alt=alternatives[j];
          if(alt===w||alt===blocker.week)continue;
          if(tryPlace(blocker,alt,depth-1,new Set(seen))&&
            (!occupied.get(g.home).has(w)||occupied.get(g.home).get(w)===g)&&
            (!occupied.get(g.away).has(w)||occupied.get(g.away).get(w)===g)){
            assign(g,w);return true;
          }
        }
      }
      return false;
    }
    var legalCounts=new Map();
    flex.forEach(function(g){
      var n=0;
      for(var w=1;w<=14;w++)if((!options.reservedWeeks ||
        ((options.reservedWeeks[g.home]||[]).indexOf(w)<0&&
         (options.reservedWeeks[g.away]||[]).indexOf(w)<0))&&
         (!Policy || (Policy.weekAllowed(byId.get(g.home),byId.get(g.away),g,w) &&
        Policy.weekAllowed(byId.get(g.away),byId.get(g.home),g,w))))n++;
      legalCounts.set(g,n);
    });
    var bestScore=Number.MAX_SAFE_INTEGER,bestWeeks=[];
    for(var restart=0;restart<4;restart++){
      all.forEach(function(t){occupied.get(t.id).clear();});
      fixed.forEach(function(g){if(g.locked&&g.requestedWeek!==null)assign(g,g.requestedWeek);});
      flex.forEach(function(g){g.week=null;});
      var order=flex.slice().sort(function(a,b){
        var da=legalCounts.get(a),db=legalCounts.get(b);
        return da-db || (!a.conference && b.conference?-1:(a.conference&&!b.conference?1:0)) ||
          ((hash(a.home+":"+a.away+":"+restart+":"+season)%1000)-
           (hash(b.home+":"+b.away+":"+restart+":"+season)%1000));
      });
      order.forEach(function(g){var ws=weeks(g,false);
        for(var i=0;i<ws.length;i++){
          if(!occupied.get(g.home).has(ws[i])&&!occupied.get(g.away).has(ws[i])){assign(g,ws[i]);break;}
        }
      });
      var missed=order.filter(function(g){return g.week===null;});
      // Prefer a free exceptional slot over a costly recursive search.
      missed.forEach(function(g){var ws=weeks(g,true);
        for(var j=0;j<ws.length;j++)if(!occupied.get(g.home).has(ws[j])&&
           !occupied.get(g.away).has(ws[j])){assign(g,ws[j]);break;}
      });
      missed=order.filter(function(g){return g.week===null;});
      missed.forEach(function(g){var ws=weeks(g,true);
        for(var j=0;j<ws.length;j++)if(tryPlace(g,ws[j],2,new Set()))break;
      });
      missed=order.filter(function(g){return g.week===null;});
      var deviations=Policy ? order.filter(function(g){return g.week!==null&&
        (!Policy.weekAllowed(byId.get(g.home),byId.get(g.away),g,g.week) ||
         !Policy.weekAllowed(byId.get(g.away),byId.get(g.home),g,g.week));}).length : 0;
      var score=missed.length*1000+deviations;
      if(score<bestScore){bestScore=score;bestWeeks=flex.map(function(g){return g.week;});}
      if(bestScore===0)break;
    }
    all.forEach(function(t){occupied.get(t.id).clear();});
    fixed.forEach(function(g){if(g.locked&&g.requestedWeek!==null)assign(g,g.requestedWeek);});
    flex.forEach(function(g){g.week=null;});
    flex.forEach(function(g,i){if(bestWeeks[i]!==null)assign(g,bestWeeks[i]);});
    var unplaced=flex.filter(function(g){return g.week===null;}).length;
    if(unplaced)warnings.push("Unplaced fixtures: "+unplaced);
    // Recolor conference and OOC edges after the complete first pass.
    // Strict moves never introduce new week-window exceptions or move a
    // hard-locked date. The reversible trail prevents partial failed swaps.
    function policyLegal(g,w) {
      if(options.reservedWeeks&&((options.reservedWeeks[g.home]||[]).indexOf(w)>=0||
         (options.reservedWeeks[g.away]||[]).indexOf(w)>=0))return false;
      return !Policy||(Policy.weekAllowed(byId.get(g.home),byId.get(g.away),g,w)&&
        Policy.weekAllowed(byId.get(g.away),byId.get(g.home),g,w));
    }
    var trail=[],strictWeekCache=new Map();
    function strictOptions(g){
      if(!strictWeekCache.has(g))strictWeekCache.set(g,weeks(g,false));
      return strictWeekCache.get(g).slice();
    }
    function undo(mark) {
      while(trail.length>mark){
        var last=trail.pop();
        assign(last.game,last.week);
      }
    }
    function strictMove(g,w,depth,visiting,keepPreferred) {
      if(g.week===w)return true;
      if(g.locked || (keepPreferred&&g.requestedWeek!==null) || !policyLegal(g,w) || visiting.has(g))return false;
      var seen=new Set(visiting);seen.add(g);
      var mark=trail.length;
      var ga=occupied.get(g.home).get(w),gb=occupied.get(g.away).get(w);
      var blockers=ga===gb?(ga&&ga!==g?[ga]:[]):[ga,gb].filter(function(x){return x&&x!==g;});
      if(blockers.length && depth<=0)return false;
      for(var i=0;i<blockers.length;i++){
        var blocker=blockers[i],moved=false,opts=strictOptions(blocker);
        opts.sort(function(a,b){
          var aa=Number(occupied.get(blocker.home).has(a))+Number(occupied.get(blocker.away).has(a));
          var bb=Number(occupied.get(blocker.home).has(b))+Number(occupied.get(blocker.away).has(b));
          return aa-bb;
        });
        for(var j=0;j<opts.length;j++){
          var alt=opts[j];
          if(alt===w||alt===blocker.week)continue;
          var checkpoint=trail.length;
          if(strictMove(blocker,alt,depth-1,seen,keepPreferred)){moved=true;break;}
          undo(checkpoint);
        }
        if(!moved){undo(mark);return false;}
      }
      if((occupied.get(g.home).has(w)&&occupied.get(g.home).get(w)!==g)||
         (occupied.get(g.away).has(w)&&occupied.get(g.away).get(w)!==g)){
        undo(mark);return false;
      }
      trail.push({game:g,week:g.week,destination:w});assign(g,w);
      return true;
    }
    for(var pass=0;pass<4;pass++){
      var repaired=0;
      var bad=flex.filter(function(g){return g.week!==null&&!policyLegal(g,g.week);});
      for(var k=0;k<bad.length;k++){
        var game=bad[k],targets=strictOptions(game);
        targets.sort(function(a,b){
          var aa=Number(occupied.get(game.home).has(a))+Number(occupied.get(game.away).has(a));
          var bb=Number(occupied.get(game.home).has(b))+Number(occupied.get(game.away).has(b));
          return aa-bb;
        });
        for(var j=0;j<targets.length;j++){
          var checkpoint=trail.length;
          if(strictMove(game,targets[j],3,new Set())){repaired++;trail.length=0;break;}
          undo(checkpoint);
        }
      }
      if(!repaired)break;
    }
    // Improve road stretches only through legal date changes. A bye does
    // not break a run of road games, but a home or neutral game does.
    function roadCost(id){
      var run=0,cost=0,dates=occupied.get(id);
      for(var week=0;week<=14;week++){
        var game=dates.get(week);
        if(!game)continue;
        run=game.away===id&&!game.neutral?run+1:0;
        if(run>=4)cost+=run-3;
      }
      return cost;
    }
    for(var balancePass=0;balancePass<2;balancePass++){
      var changed=false;
      flex.forEach(function(game){
        if(game.week===null||game.requestedWeek!==null||!roadCost(game.away))return;
        var targets=strictOptions(game), previousWeek=game.week;
        for(var i=0;i<targets.length;i++){
          var week=targets[i];
          if(week===previousWeek)continue;
          if(!strictMove(game,week,1,new Set(),true))continue;
          // Compare all schools in the move, including displaced fixtures.
          var affected=new Set();
          trail.forEach(function(move){affected.add(move.game.home);affected.add(move.game.away);});
          var after=0;
          affected.forEach(function(id){after+=roadCost(id);});
          var moves=trail.slice();
          undo(0);
          var before=0;
          affected.forEach(function(id){before+=roadCost(id);});
          if(after>=before)continue;
          moves.forEach(function(move){assign(move.game,move.destination);});
          changed=true;
          break;
        }
      });
      if(!changed)break;
    }
    var outside=Policy ? flex.filter(function(g){return g.week!==null&&!policyLegal(g,g.week);}).length:0;
    if(outside)warnings.push("Week-window exceptions: "+outside);
    if(Policy)games.forEach(function(g){
      if(g.week!==null){g.day=Policy.weekday(g,g.week,byId);
        g.midweek=g.day==="Tuesday"||g.day==="Wednesday";}
    });
    var diagnostics=validate(games,all);
    warnings=warnings.concat(diagnostics.errors);
    return {games:games.filter(function(g){return g.week!==null;}).sort(function(a,b){return a.week-b.week||a.home-b.home;}),
      year:year,season:season,seed:saveSeed,warnings:warnings,report:diagnostics,teamCount:all.length};
  }
  function validate(games,teams) {
    var count=new Map(),busy=new Set(),opponents=new Set(),errors=[],byId=new Map();
    teams.forEach(function(t){count.set(t.id,{games:0,conference:0,homeFbs:0});byId.set(t.id,t);});
    games.forEach(function(g){
      var a=byId.get(g.away),b=byId.get(g.home);if(!a||!b){errors.push("Unknown team");return;}
      if(g.week===null){errors.push("Unscheduled game "+a.id+":"+b.id);return;}
      var k=Math.min(a.id,b.id)+":"+Math.max(a.id,b.id);
      if(opponents.has(k))errors.push("Duplicate matchup "+k);opponents.add(k);
      [a,b].forEach(function(t){var w=t.id+":"+g.week;if(busy.has(w))errors.push("Multiple fixtures for "+w);busy.add(w);count.get(t.id).games++;if(g.conference)count.get(t.id).conference++;});
      if(b.tier===1&&a.tier===1)count.get(b.id).homeFbs++;
    });
    var short=teams.filter(function(t){return count.get(t.id).games!==t.target;});
    // FCS conferences need a uniform conference-game count, including
    // odd-sized or newly realigned leagues. Independents all have zero.
    var fcsGroups=new Map();
    teams.forEach(function(t){
      if(t.tier!==2)return;
      if(!fcsGroups.has(t.conference))fcsGroups.set(t.conference,[]);
      fcsGroups.get(t.conference).push(t);
    });
    fcsGroups.forEach(function(members,id){
      var required=getConferenceTarget(members[0],members.length);
      members.forEach(function(t){
        if(count.get(t.id).conference!==required)
          errors.push("FCS conference "+id+" "+t.name+
            " has "+count.get(t.id).conference+" of "+required+" games");
      });
    });
    var lessHome=teams.filter(function(t){return t.tier===1&&count.get(t.id).homeFbs<5;});
    if(short.length)errors.push(short.length+" teams below/above target games");
    if(lessHome.length)errors.push(lessHome.length+" FBS teams below five FBS home games");
    return {errors:errors,shortTeams:short.map(function(t){return {id:t.id,name:t.name,got:count.get(t.id).games,want:t.target};}),
      lowHome:lessHome.map(function(t){return {id:t.id,name:t.name,homeFbs:count.get(t.id).homeFbs};}),
      games:games.length,count:count.size};
  }
  // Sort two tied single-table teams by the requested college tiebreak order.
  function tiebreak(a,b,fixtures,teams) {
    if(!a||!b||a.id===b.id||a.conference!==b.conference)return 0;
    var members=teams.filter(function(t){return t.conference===a.conference;});
    var byId=new Map(members.map(function(t){return [t.id,t];}));
    var rec=new Map();
    members.forEach(function(t){rec.set(t.id,{w:+t.wins_cnf||0,l:+t.losses_cnf||0,opp:new Map()});});
    fixtures.forEach(function(g){if((+g.away_score)<0||(+g.home_score)<0)return;
      var aa=byId.get(+g.away_team),bb=byId.get(+g.home_team);
      if(!aa||!bb)return;
      var win=+g.away_score>+g.home_score,draw=+g.away_score===+g.home_score;
      var x=rec.get(aa.id).opp,y=rec.get(bb.id).opp;
      x.set(bb.id,(x.get(bb.id)||0)+(draw?0.5:win?1:0));
      y.set(aa.id,(y.get(aa.id)||0)+(draw?0.5:win?0:1));
    });
    var ar=rec.get(a.id),br=rec.get(b.id);
    if(ar.opp.has(b.id)) {var h=ar.opp.get(b.id)-br.opp.get(a.id);if(h)return h>0?-1:1;}
    var common=Array.from(ar.opp.keys()).filter(function(id){return br.opp.has(id)&&id!==a.id&&id!==b.id;});
    if(common.length){
      var aaWins=common.reduce(function(n,id){return n+ar.opp.get(id);},0),bbWins=common.reduce(function(n,id){return n+br.opp.get(id);},0);
      if(aaWins!==bbWins)return aaWins>bbWins?-1:1;
      common.sort(function(x,y){
        var rx=rec.get(x),ry=rec.get(y),px=rx.w/(rx.w+rx.l||1),py=ry.w/(ry.w+ry.l||1);
        return py-px||x-y;
      });
      for(var i=0;i<common.length;i++){var id=common[i],d=ar.opp.get(id)-br.opp.get(id);if(d)return d>0?-1:1;}
    }
    function sos(r) {var pts=0,num=0;r.opp.forEach(function(_,id){var t=rec.get(id);if(t){pts+=t.w/(t.w+t.l||1);num++;}});return num?pts/num:0;}
    var d=sos(ar)-sos(br);if(Math.abs(d)>0.000001)return d>0?-1:1;
    var r1=Number(a.ranking_points)||0,r2=Number(b.ranking_points)||0;
    if(r1!==r2)return r1>r2?-1:1;
    return a.id-b.id;
  }
  // Adapter for GameMaker standings. Compute a conference snapshot once per
  // standings week rather than rescanning every game for each comparison.
  function tiebreakGML(manager,a,b) {
    if(!manager || !a || !b) return null;
    var conference=Number(a.gmlcnf_id);
    if(!Number.isFinite(conference) || conference!==Number(b.gmlcnf_id))return null;
    var cache=manager.__rbc27_schedule_tiebreak;
    if(!cache || cache.year!==Number(manager.gmlyear) ||
       cache.week!==Number(manager.gmlweek) || cache.conf!==conference) {
      var teams=[],fixtures=[],ids=new Set();
      var teamList=manager.gmlteamlist;
      for(var i=0;i<ds_list_size(teamList);i++) {
        var m=ds_list_find_value(teamList,i);
        if(!ds_exists(m,1) || Number(ds_map_find_value(m,"conference"))!==conference)continue;
        var id=Number(ds_map_find_value(m,"uid"));
        ids.add(id);
        teams.push({id:id,conference:conference,
          wins_cnf:Number(ds_map_find_value(m,"wins_cnf"))||0,
          losses_cnf:Number(ds_map_find_value(m,"losses_cnf"))||0,
          ranking_points:Number(ds_map_find_value(m,"ranking_points"))||0});
      }
      var schedule=manager.gmlschedule;
      for(var j=0;j<ds_list_size(schedule);j++) {
        var f=ds_list_find_value(schedule,j);
        if(!ds_exists(f,1))continue;
        var away=Number(ds_map_find_value(f,"away_team"));
        var home=Number(ds_map_find_value(f,"home_team"));
        if(!ids.has(away) || !ids.has(home))continue;
        var as=Number(ds_map_find_value(f,"away_score")),hs=Number(ds_map_find_value(f,"home_score"));
        if(as<0||hs<0)continue;
        fixtures.push({away_team:away,home_team:home,away_score:as,home_score:hs});
      }
      cache={year:Number(manager.gmlyear),week:Number(manager.gmlweek),
        conf:conference,teams:teams,fixtures:fixtures};
      manager.__rbc27_schedule_tiebreak=cache;
    }
    return tiebreak({id:Number(a.gmluid),conference:conference,ranking_points:Number(a.gmlrank_pts)||0},
      {id:Number(b.gmluid),conference:conference,ranking_points:Number(b.gmlrank_pts)||0},
      cache.fixtures,cache.teams);
  }
  // A schedule the game can't use: games left unplaced, slots unfilled,
  // repeats, or teams above/below their game count.
  function fatal(result){
    return result.warnings.some(function(s){return /Unplaced|Unfilled|Duplicate|Multiple|below\/above/.test(s);});
  }
  return {generate:generate,validate:validate,fatal:fatal,distance:distance,tiebreak:tiebreak,tiebreakGML:tiebreakGML,isLongFCSYear:isLongFCSYear};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = RBC27Schedule;


/* Install only in the GameMaker browser runtime, after RetroBowl.js and
   before GameMaker_Init(). Keep the original static loader as a safe fallback. */
(function installRBC27DynamicScheduling(){
  "use strict";
  if(typeof gml_Script_s_load_college_schedule!=="function")return;
  var originalLoader=gml_Script_s_load_college_schedule;
  var currentManager=null;

  // Field selection for selected conference title games: use the first-place
  // finalist in the ACTUAL current conference standings, not home/away order.
  // Return null if standings are unavailable (e.g. a console preview before
  // a save is loaded). This is read-only and does not alter scheduling.
  window.RBC27ConferenceTitleTopSeedUid=function(awayUid,homeUid){
    try {
      var manager=currentManager;
      if(!manager||!manager.gmlteamlist)return null;
      var ids=[Number(awayUid),Number(homeUid)];
      if(!Number.isFinite(ids[0])||!Number.isFinite(ids[1]))return null;
      var chosen=[null,null];
      for(var i=0;i<ds_list_size(manager.gmlteamlist);i++){
        var item=ds_list_find_value(manager.gmlteamlist,i);
        if(!ds_exists(item,1))continue;
        var uid=Number(ds_map_find_value(item,"uid"));
        var pos=ids.indexOf(uid);
        if(pos<0)continue;
        chosen[pos]={
          uid:uid,
          conference:Number(ds_map_find_value(item,"conference")),
          wins:Number(ds_map_find_value(item,"wins_cnf"))||0,
          losses:Number(ds_map_find_value(item,"losses_cnf"))||0,
          rank:Number(ds_map_find_value(item,"ranking_points"))||0
        };
        if(chosen[0]&&chosen[1])break;
      }
      var a=chosen[0],b=chosen[1];
      if(!a||!b||a.conference!==b.conference)return null;
      var aPlayed=a.wins+a.losses,bPlayed=b.wins+b.losses;
      if(aPlayed<=0||bPlayed<=0)return null;
      var ap=a.wins/aPlayed,bp=b.wins/bPlayed;
      if(Math.abs(ap-bp)>0.000001)return ap>bp?a.uid:b.uid;
      if(a.wins!==b.wins)return a.wins>b.wins?a.uid:b.uid;
      // Tied records: use the existing college conference standings tiebreak
      // (head-to-head, common opponents, SOS, then ranking points).
      if(typeof RBC27Schedule!=="undefined" &&
         typeof RBC27Schedule.tiebreakGML==="function"){
        var result=RBC27Schedule.tiebreakGML(manager,
          {gmluid:a.uid,gmlcnf_id:a.conference,gmlrank_pts:a.rank},
          {gmluid:b.uid,gmlcnf_id:b.conference,gmlrank_pts:b.rank});
        if(typeof result==="number"&&Number.isFinite(result)&&result!==0)
          return result<0?a.uid:b.uid;
      }
      if(a.rank!==b.rank)return a.rank>b.rank?a.uid:b.uid;
      return Math.min(a.uid,b.uid);
    }catch(e){
      console.warn("[Field] Could not resolve conference #1 from standings",e);
      return null;
    }
  };
  // The generator's input for a college save: every team in a conference
  // with a tier, as the team maps say right now.
  function scheduleTeams(manager){
    var tiers=Object.create(null);
    for(var i=0;i<array_length(manager.gmlconferences);i++){
      var conference=yyInst(manager,manager,manager.gmlconferences[i]);
      tiers[Number(conference.gmluid)]=Number(conference.gmltier);
    }
    var teams=[];
    for(var t=0;t<ds_list_size(manager.gmlteamlist);t++){
      var team=ds_list_find_value(manager.gmlteamlist,t);
      if(!ds_exists(team,1))continue;
      var cid=Number(ds_map_find_value(team,"conference"));
      if(!(tiers[cid]>0))continue;
      teams.push({id:Number(ds_map_find_value(team,"uid")),
        name:String(ds_map_find_value(team,"name")),
        conference:cid,state:String(ds_map_find_value(team,"state")||""),
        tier:tiers[cid],active:Number(ds_map_find_value(team,"active"))!==0});
    }
    return teams;
  }
  function scheduleSeed(manager){
    var seed=Number(manager.gmlschedule_seed);
    if(!Number.isFinite(seed)||seed<=0){
      seed=Math.floor(Math.random()*2147483646)+1;
      manager.gmlschedule_seed=seed;
    }
    return seed;
  }
  // For files that test a future season before committing to it
  // (dynasty/realignment.js): same input and seed the rollover will use.
  window.RBC27ScheduleInput={teams:scheduleTeams,seed:scheduleSeed};
  function generatedCollegeSchedule(_inst,_other){
    var manager=yyInst(_inst,_other,YYASSET_REF(0x00000062));
    currentManager=manager;
    if(manager.rbHS)return window.RBC27HighSchoolDynasty.schedule(manager);
    var schedule=ds_list_create();
    if(!yyGetBool(variable_instance_exists(YYASSET_REF(0x00000062),"competitions")))
      return schedule;
    if(!manager.gmlconferences || !manager.gmlteamlist){
      ds_list_destroy(schedule);
      throw new Error("Conference and team data must be loaded first");
    }
    var season=Number(manager.gmlyear)||1;
    // Conference moves that start this season change the "conference" key
    // on the team maps before anything reads them (dynasty/realignment.js).
    if(typeof RBC27!=="undefined"&&RBC27.modifiers)
      RBC27.modifiers("schedule.membership").apply(null,{master:manager,season:season});
    var teams=scheduleTeams(manager);
    var seed=scheduleSeed(manager);
    // Games you scheduled yourself, and games other files add through
    // RBC27.modifiers('schedule.requests') ([request], {master, season}):
    // signed contracts such as guarantee-games.js. If they leave the season
    // unbuildable, try the signed games alone, then build without any (the
    // generator's own schedule).
    var requests=typeof RBC27NonConf!=="undefined"&&RBC27NonConf.requests?RBC27NonConf.requests(manager,season):[];
    var signed=typeof RBC27!=="undefined"&&RBC27.modifiers?RBC27.modifiers("schedule.requests").apply([],{master:manager,season:season}):[];
    if(!Array.isArray(signed))signed=[];
    var fatal=RBC27Schedule.fatal;
    var hasModifiers=typeof RBC27!=="undefined"&&!!RBC27.modifiers;
    var schedOptions,result;
    // The D2 extension (d2-schedule.js) throws where the generator warns;
    // read both as a season that did not build.
    function generate(o){
      try{return RBC27Schedule.generate(teams,season,seed,o);}
      catch(e){return {games:[],warnings:["Unplaced: "+(e&&e.message||e)],report:{errors:[String(e&&e.message||e)]}};}
    }
    function build(){
      // Extra generator options other files need every season
      // ('schedule.options': realignment's changed conferences and rivals).
      var extra=hasModifiers?RBC27.modifiers("schedule.options").apply({},{master:manager,season:season,teams:teams}):{};
      if(!extra||typeof extra!=="object")extra={};
      var withExtra=function(o){return Object.assign({},extra,o);};
      schedOptions=withExtra({requests:signed.concat(requests)});
      result=generate(schedOptions);
      if(schedOptions.requests.length&&fatal(result)&&signed.length&&requests.length){
        console.warn("[RBC27 schedule] Your non-conference picks did not fit; building with signed games only",result.warnings);
        schedOptions=withExtra({requests:signed});
        result=generate(schedOptions);
      }
      if(schedOptions.requests.length&&fatal(result)){
        console.warn("[RBC27 schedule] Requested games did not fit; building without them",result.warnings);
        schedOptions=withExtra({requests:[]});
        result=generate(schedOptions);
      }
    }
    build();
    // A conference move that leaves the season unbuildable waits a year:
    // 'schedule.membershipFailed' puts the schools back (realignment.js)
    // and answers true when it did, and the season is built again.
    if(fatal(result)&&hasModifiers&&
       RBC27.modifiers("schedule.membershipFailed").apply(false,{master:manager,season:season})===true){
      console.warn("[RBC27 schedule] A conference move did not fit; it waits a year",result.warnings);
      teams=scheduleTeams(manager);
      build();
    }
    if(requests.length&&typeof RBC27NonConf!=="undefined"&&RBC27NonConf.placed)
      RBC27NonConf.placed(manager,season,schedOptions.requests.filter(function(r){return !r.signed&&result.games.some(function(g){
        return (g.home===r.team&&g.away===r.opponent)||(g.home===r.opponent&&g.away===r.team);});}));
    if(result.warnings.length){
      console.warn("[RBC27 schedule] Diagnostics",result.warnings);
      if(fatal(result)) {
        ds_list_destroy(schedule);
        throw new Error("Incomplete generated season: "+result.warnings.join("; "));
      }
    }
    for(var j=0;j<result.games.length;j++){
      var game=result.games[j],map=ds_map_create();
      ds_map_set(map,"year",season);
      ds_map_set(map,"week",game.week);
      ds_map_set(map,"away_team",game.away);
      ds_map_set(map,"home_team",game.home);
      ds_map_set(map,"away_score",-1);
      ds_map_set(map,"home_score",-1);
      ds_map_set(map,"cid",-4);
      if(game.day)ds_map_set(map,"kickoff_day",game.day);
      if(game.midweek)ds_map_set(map,"midweek",1);
      if(game.name)ds_map_set(map,"rivalry_name",game.name);
      if(game.neutral)ds_map_set(map,"neutral_site",game.neutral);
      if(game.guarantee)ds_map_set(map,"fcs_guarantee",game.guarantee);
      ds_list_add(schedule,map);
    }
    // GameMaker normally starts at Week 1; include the special Hawaii Week 0.
    if(result.games.some(function(g){return g.week===0;})&&Number(manager.gmlweek)===1)
      manager.gmlweek=0;
    // Retain ALL existing conference title, CFP, FCS playoff and bowl behavior.
    gml_Script_s_reset_competitions_and_subdivisions_pools_and_rankings(_inst,_other);
    for(var k=0;k<array_length(manager.gmlcompetitions);k++){
      var competition=manager.gmlcompetitions[k];
      gml_Script_s_competition_reset_standings(_inst,_other,competition);
      if(yyGetBool(real(yyInst(_inst,_other,competition).gmlactive)))
        gml_Script_s_schedule_generation(_inst,_other,competition,schedule,manager.gmlyear);
    }
    console.info("[RBC27 schedule] Generated",result.games.length,
      "regular-season games for season",season,"seed",seed);
    return schedule;
  }
  gml_Script_s_load_college_schedule=function(_inst,_other){
    // A college fallback contains unrelated team IDs and can corrupt an HS
    // save. Keep the HS path outside the legacy college fallback.
    var manager=yyInst(_inst,_other,YYASSET_REF(0x00000062));
    if(manager&&manager.rbHS)return generatedCollegeSchedule(_inst,_other);
    try{return generatedCollegeSchedule(_inst,_other);}
    catch(e){
      console.error("[RBC27 schedule] Falling back to legacy static schedule",e);
      return originalLoader.apply(this,arguments);
    }
  };
  // Existing dynasty saves retain their fixture maps. Only preserve the
  // procedural seed across load/save so that *next* season keeps its dynasty.
  // Stored as a save field (html5game/mod/dynasty/save-fields.js).
  if(typeof RBC27!=="undefined" && RBC27.saveFields){
    RBC27.saveFields.add("scheduleSeed",{
      save:function(io){
        try{io.real("rbc27_schedule_seed",Number(currentManager&&currentManager.gmlschedule_seed)||0);}
        catch(e){console.warn("[RBC27 schedule] Could not persist seed",e);}
      },
      load:function(io){
        var m=RBC27.master();
        if(!m)return;
        m.gmlschedule_seed=Number(io.real("rbc27_schedule_seed",0))||0;
        currentManager=m;
      }
    });
  }
  // The league's stock regular-season schedule begins at Week 1, hiding
  // Hawaii's legitimate Week 0 fixture. Expose Week 0 in that panel only.
  if(typeof gml_Script_s_league_create_schedule_panels==='function'){
    var originalPanels=gml_Script_s_league_create_schedule_panels;
    gml_Script_s_league_create_schedule_panels=function(_inst,_other){
      var result=originalPanels.apply(this,arguments);
      try {
        var manager=yyInst(_inst,_other,YYASSET_REF(0x00000062));
        if(!manager||!manager.gmlco_mode||!manager.gmlschedule||
           !ds_exists(manager.gmlschedule,2))return result;
        var hasWeekZero=false;
        for(var i=0;i<ds_list_size(manager.gmlschedule);i++){
          var fixture=ds_list_find_value(manager.gmlschedule,i);
          if(fixture&&ds_exists(fixture,1)&&Number(ds_map_find_value(fixture,'week'))===0){
            hasWeekZero=true;break;
          }
        }
        if(!hasWeekZero)return result;
        var room=yyInst(_inst,_other,global.gmlrm);
        var panel=room&&yyInst(_inst,_other,room.gmlp1);
        if(panel&&Number(panel.gml_mode)===2){
          panel.gml_min_week=0;
          if(Number(manager.gmlweek)===0)panel.gml_week=0;
          gml_Script_s_co_schedule_init(panel,_inst);
        }
      }catch(e){console.warn('[RBC27 schedule] Week 0 panel fallback',e);}
      return result;
    };
  }

  if(typeof gml_Script_s_co_teams_tiebreak==="function"){
    var oldTiebreak=gml_Script_s_co_teams_tiebreak;
    gml_Script_s_co_teams_tiebreak=function(_inst,_other,first,second,quick){
      if(quick!==true){
        try{
          var manager=yyInst(_inst,_other,YYASSET_REF(0x00000062));
          if(manager)currentManager=manager;
          var result=RBC27Schedule.tiebreakGML(manager,
            yyInst(_inst,_other,first),yyInst(_inst,_other,second));
          if(typeof result==="number"&&Number.isFinite(result))return result;
        }catch(e){console.warn("[RBC27 schedule] Standings fallback",e);}
      }
      return oldTiebreak.apply(this,arguments);
    };
  }
})();
