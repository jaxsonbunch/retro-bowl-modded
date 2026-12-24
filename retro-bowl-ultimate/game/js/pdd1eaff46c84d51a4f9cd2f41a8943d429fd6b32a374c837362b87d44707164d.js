/* 2026+ FBS scheduling policies. The active Teams_CO.txt conferences take precedence
   over historical alignments: several protected games are now cross-league. */
var RBC27ScheduleRules = (function () {
  "use strict";
  var annual = [
    // SEC: hard dates on Thanksgiving weekend, marquee games in October.
    ["Alabama","Auburn",14],["Alabama","Tennessee",8],
    ["Texas","Oklahoma",7,"Cotton Bowl, Dallas"],["Texas","Texas A&M",14],
    ["Georgia","Florida",9,"EverBank Stadium, Jacksonville"],
    ["Georgia","Auburn",11],["Ole Miss","Mississippi State",14],
    ["LSU","Texas A&M",null],["Arkansas","Missouri",14],
    // Big Ten.
    ["Michigan","Ohio State",14],["Michigan","Michigan St",null],
    ["Illinois","Northwestern",14],["Indiana","Purdue",14],
    ["Iowa","Minnesota",null],["Iowa","Nebraska",14],
    ["Iowa","Wisconsin",null],["Minnesota","Wisconsin",14],
    ["Oregon","Washington",14],["USC","UCLA",14],
    // ACC: Week 14 cross-conference SEC rivalries are handled below.
    ["Florida State","Clemson",null],["North Carolina","Duke",null],
    ["North Carolina","NC State",14],["Virginia","Virginia Tech",14],
    ["California","Stanford",null],["Stanford","SMU",null],
    ["California","SMU",null],["Miami","Boston College",null],
    // Big 12.
    ["Utah","BYU",14],["Arizona","Arizona State",14],
    ["Kansas","Kansas State",null],["TCU","Baylor",null],
    ["West Virginia","Cincinnati",null],["Iowa State","Kansas State",14],
    // SEC/ACC crossover annual rivalry weekend.
    ["South Carolina","Clemson",14],["Georgia","Georgia Tech",14],
    ["Florida","Florida State",14],["Kentucky","Louisville",14],
    // American (Army–Navy is already a separate Week 16 competition).
    ["South Florida","Florida Atlantic",null],["Memphis","UAB",null],
    ["North Texas","UTSA",null],
    // Mountain West incl. historical PAC now cross-conference.
    ["Wyoming","Colorado State",null],["Air Force","Colorado State",null],
    ["Air Force","Wyoming",null],["Fresno State","San Jose State",null],
    ["Nevada","UNLV",null],["Hawaii","Wyoming",null],
    // Sun Belt.
    ["App State","Georgia Southern",14],["South Alabama","Troy",14],
    ["Louisiana","UL Monroe",null],["Southern Miss","Tulane",null],
    ["Coastal Carolina","App State",null],
    // MAC.
    ["Toledo","Bowling Green",null],["Miami (OH)","Ohio",null],
    ["Central Michigan","Western Michigan",null],
    ["Western Michigan","Eastern Michigan",null],
    ["Central Michigan","Eastern Michigan",null],["Akron","Kent State",null],
    // Conference USA; realignment makes the Battle of I-10 nonconference.
    ["Western Kentucky","Middle Tennessee",null],
    ["FIU","Jacksonville State",null],["UTEP","New Mexico State",null],
    ["Sam Houston","Louisiana Tech",null],
    // Rebuilt PAC-12.
    ["Oregon State","Washington State",14],
    ["Boise State","Fresno State",null],["San Diego State","Fresno State",null]
  ];
  // Authoritative 3-protected-opponent SEC slate (16 teams, 24 undirected
  // matchups). SEC schedule: these 3 plus 6 rotating conference opponents.
  var SEC_PROTECTED = {
    "Alabama":["Auburn","Tennessee","Mississippi State"],
    "Arkansas":["Missouri","Texas","LSU"],
    "Auburn":["Georgia","Alabama","Vanderbilt"],
    "Florida":["Georgia","South Carolina","Kentucky"],
    "Georgia":["Auburn","Florida","South Carolina"],
    "Kentucky":["South Carolina","Tennessee","Florida"],
    "LSU":["Arkansas","Ole Miss","Texas A&M"],
    "Mississippi State":["Ole Miss","Alabama","Vanderbilt"],
    "Missouri":["Arkansas","Texas A&M","Oklahoma"],
    "Oklahoma":["Texas","Ole Miss","Missouri"],
    "Ole Miss":["Mississippi State","LSU","Oklahoma"],
    "South Carolina":["Georgia","Kentucky","Florida"],
    "Tennessee":["Alabama","Vanderbilt","Kentucky"],
    "Texas":["Texas A&M","Arkansas","Oklahoma"],
    "Texas A&M":["Texas","LSU","Missouri"],
    "Vanderbilt":["Tennessee","Mississippi State","Auburn"]
  };
  function uniqueSECProtectedPairs() {
    var pairs=[],seen=new Set();
    Object.keys(SEC_PROTECTED).forEach(function(a){
      SEC_PROTECTED[a].forEach(function(b){
        var key=[a,b].sort().join("|");
        if(!seen.has(key)){seen.add(key);pairs.push([a,b]);}
      });
    });
    return pairs;
  }
  // Multi-year blocks: a deterministic 2–4 years active followed by 2–4
  // years inactive. Alternative options in a block never all fire together.
  var contracts = [
    {id:"backyard",choices:[["Pitt","West Virginia"]]},
    {id:"border",choices:[["Kansas","Missouri"]]},
    {id:"catholics",choices:[["Notre Dame","Miami"]]},
    {id:"bedlam",choices:[["Oklahoma","Oklahoma State"]]},
    {id:"shillelagh",choices:[["Notre Dame","Purdue"]]},
    {id:"megaphone",choices:[["Notre Dame","Michigan St"]]},
    {id:"neb-col",choices:[["Nebraska","Colorado"]]},
    {id:"ill-mizzou",choices:[["Illinois","Missouri"]]},
    {id:"tex-tech",choices:[["Texas Tech","Texas"],["Texas Tech","Texas A&M"]]},
    {id:"skillet",choices:[["SMU","TCU"]]},
    {id:"rocky-mtn",choices:[["Colorado","Colorado State"]]},
    {id:"victory-bell",choices:[["Cincinnati","Miami (OH)"]]},
    {id:"i4",choices:[["UCF","South Florida"]]},
    {id:"byu-us",choices:[["BYU","Utah State"]]},
    {id:"nevada-acc",choices:[["Nevada","Stanford"],["Nevada","California"],
      ["UNLV","Stanford"],["UNLV","California"]]},
    {id:"memphis-miss",choices:[["Memphis","Ole Miss"]]},
    {id:"iowa-midwest",choices:[["Iowa State","Northern Illinois"],
      ["Iowa State","Western Michigan"]]},
    {id:"bones",choices:[["UAB","Troy"]]},
    {id:"black-blue",choices:[["Southern Miss","Memphis"]]},
    {id:"river",choices:[["Ohio","Marshall"]]},
    {id:"toledo-ooc",choices:[["Toledo","Western Kentucky"],
      ["Toledo","Middle Tennessee"]]}
  ];
  function hash(s) {
    var h=2166136261;
    s=String(s);
    for(var i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
    return h>>>0;
  }
  function contractActive(block,season,seed) {
    var key=String(seed)+":contract:"+block.id;
    var on=2+hash(key+":on")%3,off=2+hash(key+":off")%3;
    var offset=hash(key+":offset")%(on+off);
    return ((season-1+offset)%(on+off))<on;
  }
  function choices(block,season,seed) {
    var offset=hash(String(seed)+":"+block.id+":choice");
    return block.choices.slice().sort(function(a,b){
      return hash(a.join(":")+":"+Math.floor((season-1)/3)+":"+offset)-
        hash(b.join(":")+":"+Math.floor((season-1)/3)+":"+offset);
    });
  }
  function annualGames(season) {
    var out=annual.slice();
    // Keep the existing SEC marquee/Thanksgiving fixed dates. Add every
    // remaining SEC protected pair as an annual fixture without double-booking.
    var listed=new Set(out.map(function(p){return [p[0],p[1]].sort().join("|");}));
    uniqueSECProtectedPairs().forEach(function(p){
      var key=p.slice().sort().join("|");
      if(!listed.has(key)){listed.add(key);out.push([p[0],p[1],null]);}
    });
    // USC and Stanford each remain annual Notre Dame opponents. Only one
    // gets the late-November contract date in a given season.
    if(season%2===1){
      out.push(["Notre Dame","USC",13]);
      out.push(["Notre Dame","Stanford",null]);
    }else{
      out.push(["Notre Dame","USC",null]);
      out.push(["Notre Dame","Stanford",13]);
    }
    out.push(["Notre Dame","Navy",null]);
    return out;
  }
  // Power conferences: mod/dynasty/conferences.js owns the list.
  var Conferences = typeof RBC27Conferences!=="undefined" ? RBC27Conferences :
    (typeof require==="function" ? require("./conferences.js") : null);
  function isP4(c){return Conferences.isPower(c);}
  function weekAllowed(team,opponent,g,w) {
    if(w<1||w>14)return false;
    // Override only for a named annual rivalry whose date is hard-locked.
    if(g.locked && g.requestedWeek===w)return true;
    if(team.tier!==1)return true;
    var c=team.conference, conf=!!g.conference;
    if(c===7)return true; // Notre Dame & UConn: independent.
    if(c===17||c===14){
      if(conf)return w>=4;
      // The Notre Dame–ACC agreement explicitly spreads five games through
      // the year; treating them as September-only makes 5 slots impossible.
      if(c===14 && opponent && opponent.name==="Notre Dame")return true;
      return w<=3||w===12;
    }
    if(c===16||c===4){
      if(conf)return w>=4;
      return w<=3;
    }
    if(c===3){
      if(conf)return w>=5;
      // Independents need some October / early-November opponents.
      if(opponent && opponent.name==="UConn")return w<=11;
      return w<=4||(w>=7&&w<=9);
    }
    if(c===13){
      if(conf)return w>=5;
      return w<=4;
    }
    if(c===12){
      if(conf)return w>=5;
      return w<=5;
    }
    if(c===15){
      if(conf)return w>=5;
      return w<=4;
    }
    if(c===6){
      if(conf)return w>=4;
      if(opponent && opponent.name==="UConn")return w<=11;
      return w<=9;
    }
    if(c===10){
      if(conf)return w>=5;
      // 8 current PAC schools play 7 unique conference opponents.
      // The fifth OOC game may need a break in October.
      return w<=4||w===8||w===9;
    }
    return true;
  }
  function weekBonus(team,opp,g,w) {
    if(team.tier!==1)return 0;
    var c=team.conference,conf=!!g.conference,bonus=0;
    if(conf){
      if(c===17||c===14||c===16||c===4)bonus+=(w>=4?8:-35);
      if(c===3||c===13||c===12||c===15||c===10)bonus+=(w>=5?10:-35);
      if(c===6&&w>=5&&w<=9)bonus+=6;
    }else{
      if(w<=3)bonus+=10;
      if(c===17||c===14){
        if(w===12 && (opp.tier===2 || (!isP4(opp.conference)&&opp.tier===1)))bonus+=18;
        if(w===12 && isP4(opp.conference))bonus-=15;
      }
      if(c===3 && w>=7 && w<=9)bonus+=3;
      if(c===6 && w>=6 && w<=9)bonus+=5;
      if(c===10 && w<=4)bonus+=8;
    }
    return bonus;
  }
  function weekday(g,w,byId) {
    var a=byId.get(g.away),b=byId.get(g.home);
    if(g.conference && a && b && a.conference===15 && b.conference===15 && w>=10&&w<=13)
      return (hash(g.away+":"+g.home+":"+w)%2)?"Tuesday":"Wednesday";
    if(g.conference && a && b && a.conference===6 && b.conference===6 && w>=5&&w<=9)
      return (hash(g.away+":"+g.home+":"+w)%2)?"Tuesday":"Wednesday";
    if(w===14 && g.locked)
      return ["Thursday","Friday","Saturday"][hash(g.away+":"+g.home+":"+w)%3];
    return "Saturday";
  }
  return {annualGames:annualGames,secProtected:SEC_PROTECTED,secProtectedPairs:uniqueSECProtectedPairs,
    contracts:contracts,contractActive:contractActive,
    choices:choices,weekAllowed:weekAllowed,weekBonus:weekBonus,weekday:weekday,isP4:isP4};
})();
if(typeof module!=="undefined" && module.exports)module.exports=RBC27ScheduleRules;
