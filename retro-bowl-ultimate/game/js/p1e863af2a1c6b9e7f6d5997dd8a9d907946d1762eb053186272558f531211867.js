/* RBC27 D2 scheduling: 160 Division II schools, 11 games, 10 FCS showcases.
   The existing FBS/FCS procedural scheduler remains authoritative for D1. */
(function(root){
"use strict";
if(!root || !root.RBC27Schedule || root.RBC27Schedule.__d2Extension)return;
var api=root.RBC27Schedule,oldGenerate=api.generate;
function hash(s){var h=2166136261;s=String(s);for(var i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0;}
function clean(s){return String(s||"").toLowerCase().replace(/[^a-z0-9]/g,"");}
var near={
 WA:"OR ID",OR:"WA ID CA",CA:"OR NV AZ",ID:"WA OR MT WY",MT:"ID WY ND SD",
 WY:"MT ID UT CO",CO:"WY UT NM KS NE",NM:"CO AZ TX OK",AZ:"NM UT CA",UT:"AZ CO WY NV",
 ND:"MT SD MN",SD:"ND MN NE WY MT",NE:"SD IA KS CO MO",KS:"NE MO OK CO",
 OK:"KS TX AR MO NM",TX:"OK AR NM LA",MN:"ND SD IA WI",IA:"MN WI MO NE IL",
 WI:"IA MN IL MI",MI:"WI IN OH",IL:"IA WI IN MO KY",IN:"IL MI OH KY",
 OH:"MI IN PA WV KY",MO:"IA IL KS AR NE OK TN KY",AR:"MO OK TX LA MS TN",
 LA:"TX AR MS",MS:"LA AR AL TN",AL:"MS GA FL TN",FL:"AL GA",
 GA:"FL AL SC NC TN",TN:"KY NC GA AL MS AR MO VA",KY:"TN OH WV IN IL VA",
 SC:"GA NC",NC:"SC GA VA TN",VA:"NC WV MD KY TN",WV:"VA PA OH KY MD",
 MD:"VA WV PA DE",PA:"WV NY OH NJ MD",NY:"PA NJ CT MA VT",NJ:"NY PA DE",
 CT:"NY MA RI",MA:"CT NH VT NY RI",NH:"MA ME VT",VT:"NY NH MA",
 RI:"MA CT",ME:"NH",NV:"CA UT AZ",DE:"MD NJ",DC:"MD VA"
};
function nearby(a,b){return a.state===b.state||(near[a.state]||"").split(" ").indexOf(b.state)!==-1;}
function band(s){return /^(WA|OR|CA|ID|MT|WY|CO|UT|NM|AZ|NV)$/.test(s)?0:
 /^(ND|SD|NE|KS|OK|TX|MN|IA|WI|MI|IL|IN|OH|MO)$/.test(s)?1:
 /^(AR|LA|MS|AL|FL|GA|TN|KY|SC|NC)$/.test(s)?2:3;}
function showcases(input,season,seed){
 var byName=new Map(input.map(function(t){return [clean(t.name),t];}));
 var d1=input.filter(function(t){return +t.tier===2;}),d2=input.filter(function(t){return +t.tier===3;});
 var used=new Set(),games=[],reserved={};
 function add(a,b,w,desc){
   a=byName.get(clean(a));b=byName.get(clean(b));
   if(!a||!b||+a.tier!==2||+b.tier!==3||used.has(a.id)||used.has(b.id))return false;
   used.add(a.id);used.add(b.id);reserved[a.id]=[w];reserved[b.id]=[w];
   games.push({home:a.id,away:b.id,week:w,requestedWeek:w,locked:true,conference:false,
     kind:"ooc",name:desc,neutral:false,guarantee:0,day:"Saturday",midweek:false});
   return true;
 }
 if(!add("Alabama State","Tuskegee",14,"Tuskegee vs Alabama State"))
   throw Error("Required annual Tuskegee-Alabama State game not found");
 var heritage=[["Alabama A&M","Miles"],["Jackson State","Albany State"],
   ["Grambling","Clark Atlanta"],["Florida A&M","Savannah State"],
   ["South Carolina State","Virginia State"]];
 // One school rotates off the annual list; the other four still play early.
 // Ten FCS-D2 crossover fixtures keep both remaining 11-game slates even.
 heritage.forEach(function(v,i){if(i===(season+3)%5)return;
   add(v[0],v[1],1+i%4,v[0]+" vs "+v[1]);});
 var candidates=[];
 d1.forEach(function(a){d2.forEach(function(b){
   if(!used.has(a.id)&&!used.has(b.id)&&nearby(a,b))
     candidates.push({a:a,b:b,band:band(b.state),order:hash(seed+":"+season+":"+a.id+":"+b.id)});
 });});
 candidates.sort(function(a,b){return a.order-b.order;});
 var visited=new Set();
 for(var pass=0;pass<2&&games.length<10;pass++)
   for(var i=0;i<candidates.length&&games.length<10;i++){
     var c=candidates[i];if(pass===0&&visited.has(c.band))continue;
     if(add(c.a.name,c.b.name,1+c.order%5,"Regional FCS-D2 matchup"))
       visited.add(c.band);
   }
 if(games.length!==10)throw Error("Could not generate all five regional FCS-D2 matches");
 return {games:games,reservedWeeks:reserved};
}
function buildD2(d2,series,season,seed){
 var teams=d2.map(function(t){return Object.assign({},t,{target:11-(series.reservedWeeks[t.id]||[]).length,
   done:0,pairs:new Set()});}),byId=new Map(teams.map(function(t){return [t.id,t];}));
 var tenGames=null;
 // A school that moved up out of D2 (dynasty/realignment.js) can leave an
 // odd number of game slots, which no pairing fills. Then one school, a
 // different one each season, plays a ten-game slate.
 if(teams.reduce(function(s,t){return s+t.target;},0)%2){
   var ten=teams.filter(function(t){return t.target===11;}).sort(function(a,b){
     return hash(a.id+":"+season)-hash(b.id+":"+season)||a.id-b.id;})[0];
   if(ten){ten.target--;tenGames=ten.id;}
 }
 var conferences=new Map(),games=[];
 teams.forEach(function(t){if(!conferences.has(t.conference))conferences.set(t.conference,[]);
   conferences.get(t.conference).push(t);});
 function add(a,b,conference){
   if(!a||!b||a===b||a.done===a.target||b.done===b.target||a.pairs.has(b.id))return false;
   a.pairs.add(b.id);b.pairs.add(a.id);a.done++;b.done++;
   var host=(hash(seed+":"+season+":"+a.id+":"+b.id)%2)?a:b;
   games.push({home:host.id,away:host===a?b.id:a.id,week:null,requestedWeek:null,
     locked:false,conference:!!conference,kind:conference?"conference":"ooc",
     name:"",neutral:false,guarantee:0,day:"Saturday",midweek:false});
   return true;
 }
 // Round-robin conferences. Independents play all out-of-conference games.
 conferences.forEach(function(league,cid){
   if(league.length<2||cid===56)return;
   var order=league.slice().sort(function(a,b){
     return hash(a.id+":"+season+":"+seed)-hash(b.id+":"+season+":"+seed);
   }),n=order.length;
   if(n%2)order.push(null);
   var size=order.length,maxRounds=Math.min(size-1,n-1,8+(n%2&&n<=9?1:0));
   for(var round=0;round<maxRounds;round++){
     for(var i=0;i<size/2;i++)add(order[i],order[size-1-i],true);
     order=[order[0],order[size-1]].concat(order.slice(1,size-1));
   }
 });
 // Greedy highest-remaining-degree OOC pairings; across 160 schools the
 // available opponent pool is significantly larger than each 11-game slate.
 var iteration=0;
 while(iteration++<3500){
   var remaining=teams.filter(function(t){return t.done<t.target;});
   if(!remaining.length)break;
   remaining.sort(function(a,b){return b.target-b.done-(a.target-a.done)||
     hash(a.id+":"+seed+":"+iteration)-hash(b.id+":"+seed+":"+iteration);});
   var a=remaining[0],choice=null,best=-Infinity;
   for(var i=1;i<remaining.length;i++){
     var b=remaining[i];if(a.conference===b.conference||a.pairs.has(b.id))continue;
     var score=(b.target-b.done)*100+(nearby(a,b)?20:0)+hash(a.id+":"+b.id+":"+seed)%10;
     if(score>best){best=score;choice=b;}
   }
   if(!choice)break;
   add(a,choice,false);
 }
 var missing=teams.reduce(function(s,t){return s+t.target-t.done;},0);
 if(missing)throw Error("D2 unmatched appearances: "+missing);
 // Graph edge-coloring (14 weeks; max D2 degree 11, two or more free weeks).
 // Fixed FCS-D2 matches reserve dates but are never recolored.
 var booked=new Map(teams.map(function(t){return [t.id,new Map()];}));
 series.games.forEach(function(g){if(booked.has(g.away))booked.get(g.away).set(g.week,{fixed:true});
   if(booked.has(g.home))booked.get(g.home).set(g.week,{fixed:true});});
 function free(uid,w){return !booked.get(uid).has(w);}
 function assign(g,w){
   if(g.week){booked.get(g.home).delete(g.week);booked.get(g.away).delete(g.week);}
   g.week=w;booked.get(g.home).set(w,g);booked.get(g.away).set(w,g);
 }
 function alternate(g){
   var avail=[];for(var w=1;w<=14;w++)if(free(g.home,w)&&free(g.away,w))avail.push(w);
   avail.sort(function(a,b){
     var x=(g.conference?(a>=4?12:0):(a<=5?12:0))+hash(g.home+":"+a+":"+seed)%10,
       y=(g.conference?(b>=4?12:0):(b<=5?12:0))+hash(g.home+":"+b+":"+seed)%10;
     return y-x;
   });return avail;
 }
 function recolor(g){
   var aa=booked.get(g.home),bb=booked.get(g.away);
   var fa=[],fb=[];for(var w=1;w<=14;w++){if(!aa.has(w))fa.push(w);if(!bb.has(w))fb.push(w);}
   for(var u of fa)for(var v of fb){
     // Search the u/v Kempe-chain containing the home team.
     var queue=[g.home],seen=new Set(queue),component=new Set(),fixed=false;
     while(queue.length){
       var id=queue.shift(),taken=booked.get(id);
       for(var w of [u,v]){
         var e=taken.get(w);if(!e)continue;
         if(e.fixed){fixed=true;break;}
         component.add(e);
         var other=e.home===id?e.away:e.home;
         if(!seen.has(other)){seen.add(other);queue.push(other);}
       }
       if(fixed)break;
     }
     if(fixed||seen.has(g.away))continue;
     // A is missing u initially; after swap A is missing v.
     var swap=Array.from(component).map(function(e){return {g:e,w:e.week};});
     swap.forEach(function(x){booked.get(x.g.home).delete(x.w);booked.get(x.g.away).delete(x.w);});
     swap.forEach(function(x){var w=x.w===u?v:u;
       x.g.week=w;booked.get(x.g.home).set(w,x.g);booked.get(x.g.away).set(w,x.g);});
     if(free(g.home,v)&&free(g.away,v)){assign(g,v);return true;}
     throw Error("D2 color swap failed");
   }
   return false;
 }
 games.sort(function(a,b){return hash(a.home+":"+a.away+":"+seed)-hash(b.home+":"+b.away+":"+seed);});
 for(var g of games){var weeks=alternate(g);if(weeks.length)assign(g,weeks[0]);
   else if(!recolor(g))throw Error("Cannot assign a week for "+g.home+":"+g.away);}
 games.tenGames=tenGames;
 return games;
}

/* Finish the season without adjacent open weeks. Move flexible fixtures into
   two-week gaps; when the opponent is occupied, first slide that opponent's
   conflicting fixture into a different empty week. Locked dates stay put. */
function repairByeStreaks(fixtures,teams){
 var byId=new Map(teams.map(function(t){return [t.id,t];}));
 var booked=new Map(teams.map(function(t){return [t.id,new Map()];}));
 var at=new Map(teams.map(function(t){return [t.id,[]];}));
 fixtures.forEach(function(g){
   booked.get(g.home).set(g.week,g);booked.get(g.away).set(g.week,g);
   at.get(g.home).push(g);at.get(g.away).push(g);
 });
 function gaps(id){var b=booked.get(id),n=0;for(var w=1;w<14;w++)if(!b.has(w)&&!b.has(w+1))n++;return n;}
 function relocate(g,w){
   booked.get(g.home).delete(g.week);booked.get(g.away).delete(g.week);
   g.week=w;
   if(w!==null){booked.get(g.home).set(w,g);booked.get(g.away).set(w,g);}
 }
 function legal(g,w,strict){
   if(g.locked||g.week===0||g.week===w||booked.get(g.home).has(w)||booked.get(g.away).has(w))return false;
   if(strict&&typeof RBC27ScheduleRules!=="undefined"){
     var a=byId.get(g.home),b=byId.get(g.away);
     if(!RBC27ScheduleRules.weekAllowed(a,b,g,w)||!RBC27ScheduleRules.weekAllowed(b,a,g,w))return false;
   }
   return true;
 }
 function affectedGaps(ids){var n=0;ids.forEach(function(id){n+=gaps(id);});return n;}
 var order=teams.slice(),neutralMoves=new Set();
 for(var pass=0;pass<30;pass++){
   var changed=0;
   order.sort(function(a,b){return gaps(b.id)-gaps(a.id)||a.id-b.id;});
   for(var team of order){
     if(!gaps(team.id))break;
     var targets=[];
     for(var w=1;w<14;w++)if(!booked.get(team.id).has(w)&&!booked.get(team.id).has(w+1))targets.push(w,w+1);
     var best=null,benefit=0;
     for(var strict of [true,false]){
       for(var target of new Set(targets))for(var g of at.get(team.id)){
         if(g.locked||g.week===0||g.week===target||booked.get(team.id).has(target))continue;
         var other=g.home===team.id?g.away:g.home,blocker=booked.get(other).get(target);
         if(blocker&&blocker.locked)continue;
         var displaced=blocker&&blocker!==g?blocker:null;
         var options=displaced?[g.week]:[null];
         if(displaced)for(var alternate=1;alternate<=14;alternate++)options.push(alternate);
         for(var alt of options){
           var touched=new Set([g.home,g.away]);
           var oldSelf=gaps(team.id);
           if(displaced){touched.add(displaced.home);touched.add(displaced.away);}
           var before=affectedGaps(touched),old=g.week;
           relocate(g,null);
           var allowed=!booked.get(team.id).has(target)&&
             (!booked.get(other).has(target)||booked.get(other).get(target)===displaced);
           if(displaced){
             if(displaced.locked||displaced.week===0||displaced.week===alt||
                booked.get(displaced.home).has(alt)||booked.get(displaced.away).has(alt))allowed=false;
             if(allowed&&strict&&typeof RBC27ScheduleRules!=="undefined"){
               var c=byId.get(displaced.home),d=byId.get(displaced.away);
               if(!RBC27ScheduleRules.weekAllowed(c,d,displaced,alt)||
                  !RBC27ScheduleRules.weekAllowed(d,c,displaced,alt))allowed=false;
             }
           }
           if(allowed&&strict&&typeof RBC27ScheduleRules!=="undefined"){
             var a=byId.get(g.home),b=byId.get(g.away);
             if(!RBC27ScheduleRules.weekAllowed(a,b,g,target)||
                !RBC27ScheduleRules.weekAllowed(b,a,g,target))allowed=false;
           }
           if(allowed&&displaced)relocate(displaced,alt);
           if(allowed)relocate(g,target);
           var after=allowed?affectedGaps(touched):Infinity;
           var fixedSelf=allowed?oldSelf-gaps(team.id):0;
           if(allowed)relocate(g,null);
           if(allowed&&displaced)relocate(displaced,target);
           relocate(g,old);
           var key=g.home+':'+g.away+':'+old+':'+target+':'+(displaced?displaced.home+':'+displaced.away+':'+alt:'');
           var improvement=before-after;
           var merit=improvement>0?100*improvement+fixedSelf:
             (improvement===0&&fixedSelf>0&&!neutralMoves.has(key)?0.5:0);
           if(merit>benefit){benefit=merit;
             best={game:g,target:target,blocker:displaced,alternate:alt,key:key};}
         }
       }
       if(best)break;
     }
     if(best){
       neutralMoves.add(best.key);
       if(best.blocker){
         relocate(best.game,null);
         relocate(best.blocker,best.alternate);
       }
       relocate(best.game,best.target);
       changed++;
     }
   }
   if(!changed)break;
 }
 // Kickoff-day metadata needs to follow a fixture after changing its week.
 if(typeof RBC27ScheduleRules!=="undefined")fixtures.forEach(function(g){
   g.day=RBC27ScheduleRules.weekday(g,g.week,byId);
   g.midweek=g.day==="Tuesday"||g.day==="Wednesday";
 });
 return teams.filter(function(t){return gaps(t.id)>0;}).length;
}
api.generate=function(input,season,seed,options){
 if(!Array.isArray(input)||!input.some(function(t){return +t.tier===3&&t.active!==false&&+t.active!==0;}))
   return oldGenerate.apply(this,arguments);
 var active=input.filter(function(t){return t.active!==false&&+t.active!==0&&+t.tier>0;});
 var d1=active.filter(function(t){return +t.tier!==3;}),d2=active.filter(function(t){return +t.tier===3;});
 var series=showcases(active,season,seed),reduced={};
 series.games.forEach(function(g){reduced[g.home]=1;reduced[g.away]=1;});
 var d1Result=oldGenerate(d1,season,seed,Object.assign({},options||{},
   {reducedTargets:reduced,reservedWeeks:series.reservedWeeks}));
 var localD2=null,lastD2Error=null;
 // A new D2 OOC matching is sufficient if a fixed-week edge-coloring
 // attempt produces an impossible distribution. Never use the empty legacy slate.
 for(var retry=0;retry<16&&!localD2;retry++){
   try{localD2=buildD2(d2,series,season,String(seed)+':d2:'+retry);}
   catch(e){lastD2Error=e;}
 }
 if(!localD2)throw lastD2Error;
 var fixtures=d1Result.games.concat(localD2,series.games).sort(function(a,b){return a.week-b.week||a.home-b.home;});
 var byeStreakTeams=repairByeStreaks(fixtures,active);
 var seen=new Set(),matchups=new Set(),counts=new Map(),errors=[];
 active.forEach(function(t){counts.set(t.id,0);});
 fixtures.forEach(function(g){
   var key=Math.min(g.home,g.away)+":"+Math.max(g.home,g.away);
   if(matchups.has(key))errors.push("duplicate matchup "+key);matchups.add(key);
   if([1,3].includes(Number(active.find(function(t){return t.id===g.home;}).tier))&&
      [1,3].includes(Number(active.find(function(t){return t.id===g.away;}).tier))&&
      Number(active.find(function(t){return t.id===g.home;}).tier)!==
      Number(active.find(function(t){return t.id===g.away;}).tier))errors.push("FBS-D2 "+key);
   [g.home,g.away].forEach(function(id){var stamp=id+":"+g.week;
     if(seen.has(stamp))errors.push("double-booked "+stamp);seen.add(stamp);
     counts.set(id,(counts.get(id)||0)+1);});
 });
 d2.forEach(function(t){if(counts.get(t.id)!==(t.id===localD2.tenGames?10:11))errors.push("D2 "+t.name+" has "+counts.get(t.id)+" games");});
 if(d1Result.report.errors.length)errors=errors.concat(d1Result.report.errors);
 if(errors.length)throw Error("D2 validation: "+errors.slice(0,16).join("; "));
 return {games:fixtures,year:d1Result.year,season:season,seed:seed,byeStreakTeams:byeStreakTeams,d2SchedulingAttempts:retry,
   warnings:d1Result.warnings.filter(function(w){return !/regional FCS-D2/.test(w);}),
   report:{errors:[],shortTeams:[],lowHome:d1Result.report.lowHome,games:fixtures.length,count:active.length},
   teamCount:active.length,d2Showcases:series.games.length,d2Games:localD2.length};
};
api.__d2Extension=true;
root.RBC27D2Schedule={selectShowcases:showcases,buildD2:buildD2};
})(typeof globalThis!=="undefined"?globalThis:(typeof window!=="undefined"?window:null));
