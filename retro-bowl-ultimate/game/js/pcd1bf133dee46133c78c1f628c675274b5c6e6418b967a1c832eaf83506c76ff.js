/* RBC27 high school dynasty data adapter.
 * Owns: pure selected-state league mapping and four-year roster admission plans.
 * Uses: RBC27HighSchools.options for existing classification/region labels.
 * Native dynasty owners must consume these plans; no new simulation, save storage,
 * game hooks, or menu implementation lives here. The native owners consume these plans at setup and on rollover.
 * Online: off. High school entry is available in offline dynasty saves.
 */
var RBC27HighSchoolDynastyData = (function buildHighSchoolDynastyData() {
  'use strict';
  var STARTERS = ['QB','RB','WR','WR','WR','TE','OL','OL','OL','OL','OL','DL','DL','DL','DL','OLB','OLB','MLB','DB','DB','S','S','K','P'];
  var CAP = 30;
  function normalize(value) { return String(value == null ? '' : value).trim().replace(/\s+/g,' '); }
  function compare(a,b) { return String(a).localeCompare(String(b),'en',{numeric:true}); }
  // Reuse the existing HS picker's cleaned labels and exact source membership.
  // Split any mixed-class league by classification; never conflate numbered
  // regions from different classifications/associations.
  function stateLeague(data, state, picker) {
    if (!data || !Array.isArray(data.teams) || !picker || typeof picker.options !== 'function') throw new Error('High school data unavailable');
    var rows=data.teams.filter(function(t){return String(t.state)===String(state);});
    if (!rows.length) throw new Error('No high schools in selected state');
    var leagues=[], conferences=[], teams=[], seen=new Set();
    var sourceLeagues=picker.options(data,1,rows[0].state).filter(function(l){return l.id!=='__all_conferences__';});
    sourceLeagues.sort(function(a,b){return compare(a.id,b.id);}).forEach(function(source){
      var sourceRows=rows.filter(function(t){return String(t.league)===String(source.id);});
      var classes=Array.from(new Set(sourceRows.map(function(t){return normalize(t.classification)||'Unclassified';}))).sort(compare);
      // Compute the cleaned regions once per league, including mixed classes.
      var sourceRegions=(picker.regionGroups?picker.regionGroups(sourceRows,false):
        picker.options(data,2,rows[0].state,source.id)).slice().sort(function(a,b){return compare(a.id,b.id);});
      classes.forEach(function(cls){
        var leagueKey=String(state)+':'+source.id+':'+cls;
        var leagueName=classes.length===1?source.name:((source.association?source.association+' ':'')+cls);
        var league={key:leagueKey,name:leagueName,classification:cls,association:source.association||'',sourceLeague:String(source.id),conferenceKeys:[]};
        sourceRegions.forEach(function(region){
          var members=(region.teams||picker.options(data,3,rows[0].state,source.id,region.id)).filter(function(t){
            return String(t.state)===String(state) && String(t.league)===String(source.id) &&
              (normalize(t.classification)||'Unclassified')===cls;
          });
          if(!members.length)return;
          var key=leagueKey+':'+region.id;
          var conf={key:key,name:region.name,leagueKey:leagueKey,sourceRegion:String(region.id),teamIds:[]};
          members.sort(function(a,b){return Number(a.uid)-Number(b.uid);}).forEach(function(t){
            var uid=Number(t.uid);
            if(!Number.isSafeInteger(uid)||uid<1000000||seen.has(uid))throw new Error('Invalid or duplicate high school UID: '+t.uid);
            seen.add(uid);conf.teamIds.push(uid);
            teams.push(Object.assign({},t,{uid:uid,leagueKey:leagueKey,conferenceKey:key}));
          });
          conferences.push(conf);league.conferenceKeys.push(key);
        });
        if(league.conferenceKeys.length)leagues.push(league);
      });
    });
    if(seen.size!==rows.length)throw new Error('Incomplete state league: '+seen.size+'/'+rows.length);
    return {state:String(state),leagues:leagues,conferences:conferences,teams:teams};
  }
  function randomIndex(n,random){
    var value=Number(random());
    if(!Number.isFinite(value)||value<0||value>=1)throw new Error('Invalid random sample');
    return Math.floor(value*n);
  }
  // Pure admission plans only: owner creates native players from these specs.
  // Each class is 1-4; no college redshirt, graduate or draft year.
  function openingRoster(random){
    random=random||Math.random;
    var roles=STARTERS.slice();
    while(roles.length<CAP)roles.push(STARTERS[randomIndex(STARTERS.length,random)]);
    return roles.map(function(role){return {role:role,classYear:1+randomIndex(4,random)};});
  }
  function offseasonPlan(roster,random){
    random=random||Math.random;
    if(!Array.isArray(roster)||roster.length>CAP)throw new Error('Invalid high school roster');
    var returning=[],graduates=[];
    roster.forEach(function(p){
      if(!p||STARTERS.indexOf(p.role)<0||!Number.isInteger(p.classYear)||p.classYear<1||p.classYear>4)throw new Error('Invalid high school player');
      if(p.classYear===4)graduates.push(p);
      else returning.push(Object.assign({},p,{classYear:p.classYear+1}));
    });
    var remaining=STARTERS.slice();
    returning.forEach(function(p){var i=remaining.indexOf(p.role);if(i>=0)remaining.splice(i,1);});
    // A manually edited or legacy roster can be short at some positions
    // despite being full. Do not block the entire season or cut underclassmen
    // just to force a complete depth chart: admit only into available slots.
    var additions=remaining.slice(0,CAP-returning.length).map(function(role){return {role:role,classYear:1};});
    while(returning.length+additions.length<CAP)additions.push({role:STARTERS[randomIndex(STARTERS.length,random)],classYear:1});
    return {returning:returning,graduates:graduates,additions:additions};
  }
  // One shared state schedule, not independently generated player schedules.
  // Reserve round-robin region games first, then fill open dates with the
  // Career scheduler's class-gap and straight-line city-distance priorities.
  // Stable randomness per dynasty and year; do not use Math.random while
  // rebuilding a season. The same save/year always gives the same fixtures.
  function mix32(n){
    n=Math.imul(n^(n>>>16),0x21f0aaad);
    n=Math.imul(n^(n>>>15),0x735a2d97);
    return (n^(n>>>15))>>>0;
  }
  function fixtures(teams,year,meta,picker) {
    if(teams.length<2)return [];
    meta=meta||{}; var details=meta.scheduleInfo||[], games=[], played=new Set(), counts=new Map();
    var byId=new Map(teams.map(t=>[Number(t.uid),t]));
    var groups=new Map(), byes=new Map(), regionCounts=new Map();
    var key=(a,b)=>Math.min(a,b)+':'+Math.max(a,b);
    var cls=t=>details[t.uid-32]?.[0]||meta.classes?.[(meta.regions?.[t.conference-500]?.tier||1)-1]?.name||t.classification||'';
    // A native table has a single playoff tier. Shared league dates use
    // the picker's full membership even if those tiers differ.
    var group=t=>meta.regions?.[t.conference-500]?.scheduleGroup??t.conference;
    var same=(a,b)=>group(a)===group(b);
    // A postseason district is neither mandatory nor a reason to avoid
    // scheduling a nearby opponent during the regular season.
    var penalty=(a,b)=>same(a,b)&&!meta.regions?.[a.conference-500]?.optional?1e9:0;
    var association=t=>meta.classes?.[(meta.regions?.[t.conference-500]?.tier||0)-1]?.association;
    var info=t=>details[t.uid-32]||[];
    var point=t=>{var d=info(t);return Number.isFinite(d[1])&&Number.isFinite(d[2])?[d[1],d[2]]:null;};
    // Normalize class names once per class pair, not per proposed swap.
    var gaps=new Map();
    function gap(a,b){
      var x=cls(a),y=cls(b),row=gaps.get(x);
      if(!row){row=new Map();gaps.set(x,row);}
      if(!row.has(y))row.set(y,picker?.classGap?picker.classGap(x,y):(x===y?0:99));
      return row.get(y);
    }
    var distance=(a,b)=>info(a)[3]&&info(a)[3]===info(b)[3]?0:picker?.distanceKm?picker.distanceKm(point(a),point(b)):1e6;
    var seed=mix32((Number(meta.scheduleSeed)>>>0)^Math.imul(Number(year)||0,0x9e3779b1));
    // Temporary triangular cost table for this draw only. The same
    // pair is compared in multiple weeks and in both swap directions.
    const indices=new Map(teams.map((t,i)=>[t.uid,i]));
    const costs=new Float64Array(teams.length*(teams.length-1)/2);
    var score=(a,b)=>{
      const x=indices.get(a.uid),y=indices.get(b.uid),high=Math.max(x,y);
      const index=high*(high-1)/2+Math.min(x,y);
      if(costs[index])return costs[index];
      var g=gap(a,b),lo=Math.min(a.uid,b.uid),hi=Math.max(a.uid,b.uid);
      // Symmetric, repeatable noise equivalent to at most 35 km; never
      // removes the much larger penalty for a non-adjacent classification.
      var jitter=mix32(seed^Math.imul(lo,0x85ebca6b)^Math.imul(hi,0xc2b2ae35))/4294967296*35;
      return costs[index]=(g>1?1e8:0)+(association(a)!==association(b)?1e7:0)+75*g+distance(a,b)+jitter;
    };
    var ordered=teams.map(t=>Number(t.uid));
    var rng=seed;
    for(var i=ordered.length-1;i>0;i--){
      rng=mix32((rng+0x9e3779b9)>>>0);
      var j=Math.floor(rng/4294967296*(i+1));
      var tmp=ordered[i];ordered[i]=ordered[j];ordered[j]=tmp;
    }
    ordered.forEach(id=>{var t=byId.get(id), c=group(t);
      if(!groups.has(c))groups.set(c,[]);groups.get(c).push(id);});
    var weeks=Array.from({length:10},()=>[]);
    function add(week,a,b){
      if(a===b||played.has(key(a,b)))return false;
      played.add(key(a,b)); weeks[week].push([a,b]);
      counts.set(a,(counts.get(a)||0)+1);counts.set(b,(counts.get(b)||0)+1);
      if(same(byId.get(a),byId.get(b))){
        regionCounts.set(a,(regionCounts.get(a)||0)+1);regionCounts.set(b,(regionCounts.get(b)||0)+1);
      }
      return true;
    }
    groups.forEach((members,c)=>{
      var region=meta.regions?.[byId.get(members[0]).conference-500];
      if(members.length<2||region?.optional||/^(independent|unassigned|freelance|non-region)\b/i.test(region?.name||''))return;
      var ring=members.slice();if(ring.length%2)ring.push(null);
      // Odd regions need one extra date for their rotating bye.
      var rounds=Math.min(ring.length-1, members.length%2?9:8);
      for(var r=0;r<rounds;r++){
        for(var j=0;j<ring.length/2;j++){
          var a=ring[j],b=ring[ring.length-1-j];
          if(a!=null&&b!=null&&(regionCounts.get(a)||0)<8&&(regionCounts.get(b)||0)<8)
            add(10-rounds+r,a,b);
        }
        ring.splice(1,0,ring.pop());
      }
    });
    // Avoid leaving a single small league or a pair of independents
    // alone on multiple dates. Spread intact round-robin games into
    // open dates, drawing from different leagues to permit cross-play.
    if(teams.length<100){
      const busy=weeks.map(pairs=>new Set(pairs.flat()));
      for(let w=9;w>0;w--){
        const freq=new Map();
        const count=id=>freq.get(group(byId.get(id)))||0;
        const note=id=>freq.set(group(byId.get(id)),count(id)+1);
        for(const id of ordered)if(!busy[w].has(id))note(id);
        let open=ordered.length-busy[w].size;
        while(open>1 && (open<6 || Math.max(...freq.values())*2>open)){
          let pos=-1,to=-1,low=Infinity;
          for(const [i,pair] of weeks[w].entries()){
            const n=count(pair[0]);
            if(n>=low)continue;
            let dest=-1;
            for(let k=0;k<w;k++){
              if(busy[k].size+2>=busy[w].size || !pair.every(id=>!busy[k].has(id)))continue;
              if(dest<0||busy[k].size<busy[dest].size)dest=k;
            }
            if(dest>=0){pos=i;to=dest;low=n;}
          }
          if(pos<0)break;
          const pair=weeks[w].splice(pos,1)[0];weeks[to].push(pair);
          for(const id of pair){busy[w].delete(id);busy[to].add(id);note(id);}
          open+=2;
        }
      }
    }
    // Reserve annual non-region rivalries on mutually free dates before
    // the general matchup filler. Stable source IDs survive dynasty remaps.
    if(picker?.annualRivals){
      var sources=new Map(teams.map(t=>[Number(t.rb_hs_source||t.source||t.uid),Number(t.uid)]));
      var locked=[];
      sources.forEach((a,source)=>{
        for(var rival of picker.annualRivals(source)){
          var b=sources.get(rival);
          if(b===undefined||a>=b||same(byId.get(a),byId.get(b)))continue;
          locked.push([a,b]);
        }
      });
      var occupied=weeks.map(pairs=>new Set(pairs.flat()));
      // Small backtracking search: preserve all region dates and prevent
      // double-booking even when rivals have overlapping non-region dates.
      var dates=locked.map((pair,i)=>({pair,i,open:weeks.map((_,w)=>w)
        .filter(w=>pair.every(id=>!occupied[w].has(id)))
        .sort((a,b)=>mix32(seed^Math.imul(i+1,0x85ebca6b)^a)-mix32(seed^Math.imul(i+1,0x85ebca6b)^b))}))
        .sort((a,b)=>a.open.length-b.open.length);
      var chosen=[];
      function reserve(i){
        if(i===dates.length)return true;
        var item=dates[i],a=item.pair[0],b=item.pair[1];
        for(var w of item.open){
          if(occupied[w].has(a)||occupied[w].has(b))continue;
          occupied[w].add(a);occupied[w].add(b);chosen.push([w,a,b]);
          if(reserve(i+1))return true;
          chosen.pop();occupied[w].delete(a);occupied[w].delete(b);
        }
        return false;
      }
      if(reserve(0))chosen.forEach(p=>add(p[0],p[1],p[2]));
      // If future realignments make all rivalries impossible, preserve
      // region games and schedule as many annual non-region pairs as fit.
      else dates.forEach(item=>{
        var a=item.pair[0],b=item.pair[1];
        var w=item.open.find(w=>!occupied[w].has(a)&&!occupied[w].has(b));
        if(w!==undefined){occupied[w].add(a);occupied[w].add(b);add(w,a,b);}
      });
    }
    function allowed(a,b){
      if(a===b||played.has(key(a,b)))return false;
      // No ninth region game. Unassigned groups can play as non-region.
      if(!same(byId.get(a),byId.get(b)))return true;
      return (regionCounts.get(a)||0)<8&&(regionCounts.get(b)||0)<8;
    }
    // Fill the most constrained weeks first so rotating byes do not
    // repeatedly fall on the only team with an open date.
    var datesToFill=weeks.map((_,i)=>i).sort((a,b)=>weeks[b].length-weeks[a].length);
    for(var week of datesToFill){
      var used=new Set(weeks[week].flat()), free=ordered.filter(id=>!used.has(id));
      // Rotate unavoidable byes rather than repeatedly shorting one team.
      if(free.length%2){
        var bye=free.reduce((a,b)=>(byes.get(b)||0)<(byes.get(a)||0)?b:a);
        free.splice(free.indexOf(bye),1);byes.set(bye,(byes.get(bye)||0)+1);
      }
      var pairs=[];
      while(free.length){
        var a=free.shift(),ta=byId.get(a),best=-1,bestScore=Infinity;
        for(var i=0;i<free.length;i++){
          var b=free[i];if(!allowed(a,b))continue;
          var tb=byId.get(b), s=score(ta,tb)+penalty(ta,tb);
          if(s<bestScore){bestScore=s;best=i;}
        }
        if(best>=0){pairs.push([a,free.splice(best,1)[0]]);continue;}
        // Repair a stranded pair without moving already reserved region games.
        var b=free.shift(),repair=-1,flip=false;
        for(var j=0;j<pairs.length;j++){
          var x=pairs[j][0],y=pairs[j][1];
          if(allowed(a,x)&&allowed(b,y)){repair=j;break;}
          if(allowed(a,y)&&allowed(b,x)){repair=j;flip=true;break;}
        }
        if(repair>=0){var old=pairs.splice(repair,1)[0];pairs.push([a,old[flip?1:0]],[b,old[flip?0:1]]);}
        else if(allowed(a,b))pairs.push([a,b]);
        else {byes.set(a,(byes.get(a)||0)+1);byes.set(b,(byes.get(b)||0)+1);}
      }
      // Greedy pairing can strand the last few schools across the state.
      // Improve the most expensive pairs by swapping with another pair,
      // keeping weekly occupancy, reserved region games and prior opponents.
      var pairCost=(a,b)=>score(byId.get(a),byId.get(b))+penalty(byId.get(a),byId.get(b));
      for(var pass=0;pass<2;pass++){
        var work=pairs.map((p,i)=>({i,c:pairCost(p[0],p[1])})).sort((a,b)=>b.c-a.c);
        for(var item of work){
          var i=item.i,a=pairs[i][0],b=pairs[i][1],oldCost=pairCost(a,b);
          if(oldCost<150)continue;
          var bestGain=0,bestJ=-1,bestFlip=false;
          for(var j=0;j<pairs.length;j++){
            if(j===i)continue;
            var x=pairs[j][0],y=pairs[j][1],base=oldCost+pairCost(x,y);
            if(allowed(a,x)&&allowed(b,y)){
              var gain=base-pairCost(a,x)-pairCost(b,y);
              if(gain>bestGain){bestGain=gain;bestJ=j;bestFlip=false;}
            }
            if(allowed(a,y)&&allowed(b,x)){
              var gain=base-pairCost(a,y)-pairCost(b,x);
              if(gain>bestGain){bestGain=gain;bestJ=j;bestFlip=true;}
            }
          }
          if(bestJ>=0){
            var p=pairs[bestJ];pairs[i]=[a,p[bestFlip?1:0]];pairs[bestJ]=[b,p[bestFlip?0:1]];
          }
        }
      }
      pairs.forEach(p=>add(week,p[0],p[1]));
      ordered.push(ordered.shift());
    }
    // Orient each connected fixture graph along Euler trails. Add a dummy
    // edge for every odd-degree school; removing them leaves home/away
    // counts differing by at most one (exactly 5/5 for ten games).
    var edges=[],adj=new Map(),dummy=-1;
    function edge(a,b,w){var id=edges.length;edges.push({a,b,w,used:false});
      if(!adj.has(a))adj.set(a,[]);if(!adj.has(b))adj.set(b,[]);
      adj.get(a).push(id);adj.get(b).push(id);}
    weeks.forEach((pairs,w)=>pairs.forEach(p=>edge(p[0],p[1],w)));
    byId.forEach((_,id)=>{if((adj.get(id)||[]).length%2)edge(id,dummy,-1);});
    for(var start of adj.keys()){
      var stack=[start];
      while(stack.length){
        var v=stack[stack.length-1],list=adj.get(v),eid;
        while(list.length&&edges[list[list.length-1]].used)list.pop();
        if(!list.length){stack.pop();continue;}
        eid=list.pop();var e=edges[eid];e.used=true;
        var other=e.a===v?e.b:e.a;stack.push(other);
        if(e.w>=0)games.push({year:year,week:e.w+1,home_team:v,away_team:other,away_score:-1,home_score:-1,cid:-4});
      }
    }
    return games.sort((a,b)=>a.week-b.week||a.home_team-b.home_team);
  }

  function scheduleInfo(teams,points,picker){
    points=points||{};var centers=new Map(), result=[];
    teams.forEach(t=>{var p=points[picker.cityKey(t.stateCode,t.city)];if(!p)return;
      var c=centers.get(t.conferenceKey)||[0,0,0];c[0]+=p[0];c[1]+=p[1];c[2]++;centers.set(t.conferenceKey,c);});
    teams.forEach(t=>{var city=picker.cityKey(t.stateCode,t.city), c=centers.get(t.conferenceKey);
      var p=points[city]||(c?[c[0]/c[2],c[1]/c[2]]:null);
      result.push([t.classification||'',p?p[0]:null,p?p[1]:null,t.city?city:'']);});
    return result;
  }

  // Stable numeric indices for the native list. Persist the small table
  // definitions with the save. A later CSV reorder cannot move a school.
  function project(data,school,picker,points) {
    var state=stateLeague(data,school.state,picker);
    var classes=state.leagues.map(l=>({name:l.name,count:0,classification:l.classification,association:l.association,sourceLeague:l.sourceLeague}));
    var tiers=new Map(state.leagues.map((l,i)=>[l.key,i+1]));
    var regions=state.conferences.map(c=>({name:c.name,tier:tiers.get(c.leagueKey),sourceRegion:c.sourceRegion}));
    var ids=new Map(state.conferences.map((c,i)=>[c.key,500+i]));
    // Persist only an integer link between cross-class tables. Avoid
    // storing the picker database (and its team objects) in save slots.
    var regionBySchool=new Map(state.teams.map(t=>[t.uid,ids.get(t.conferenceKey)]));
    if(picker.regionGroups)for(const g of picker.regionGroups(state.teams,true)){
      const keys=new Set(g.teams.map(t=>regionBySchool.get(t.uid)));
      const optional=picker.regularGroup&&!picker.regularGroup(g.teams[0],g.name);
      for(const k of keys){
        if(keys.size>1)regions[k-500].scheduleGroup=Math.min(...keys);
        if(optional)regions[k-500].optional=true;
      }
    }
    var teams=state.teams.map((t,i)=>{
      classes[tiers.get(t.leagueKey)-1].count++;
      return {uid:i+32,name:t.name,mascot:t.mascot,tla:picker.shortName(t),state:t.stateCode,
        rb_hs_source:t.uid,rb_hs_primary:t.primary,rb_hs_secondary:t.secondary,
        conference:ids.get(t.conferenceKey),division:0,active:1,starting:1,
        colhelmet:'$'+t.primary,colshirt:'$'+t.primary,colpants:'$'+t.primary,coltertiary:'$'+t.secondary,
        defense:5,offense:5,wins:0,losses:0,ties:0,roof:0,rainfall:0,snowfall:0,helmet:0,
        rival:-1,academics:0,type:0,reputation:'y:1:0000'};
    });
    var selected=teams.find(t=>t.rb_hs_source===school.uid);
    if(!selected||teams.length<2)throw Error('Incomplete state data');
    var info=scheduleInfo(state.teams,points,picker);
    // Verified city aliases: First Flight is in Kill Devil Hills and
    // Mountain Island Charter is in Mount Holly. Use existing city data.
    if(school.stateCode==='NC'){
      const aliases={4303833:'Kill Devil Hills',4303932:'Mount Holly'};
      state.teams.forEach((t,i)=>{const alias=aliases[t.uid],p=alias&&points?.[picker.cityKey('NC',alias)];if(p){info[i][1]=p[0];info[i][2]=p[1];}});
    }
    var playoffTeams=teams.map((t,i)=>({uid:t.uid,tier:regions[t.conference-500].tier,
      association:classes[regions[t.conference-500].tier-1].association,name:t.name,latitude:info[i][1],longitude:info[i][2],
      group:regions[t.conference-500].name,
      district:Number(/\bDistrict\s+(\d+)\b/i.exec(regions[t.conference-500].name)?.[1])||null,
      section:Number(/\bSection(?:al)?\s+(\d+)\b/i.exec(regions[t.conference-500].name)?.[1])||null,
      region:Number(/^Region (\d+)$/i.exec(regions[t.conference-500].name)?.[1])||null}));
    // 2026 IHSAA tournament draw excludes South Newton, Greenwood
    // Christian Academy, Henryville and Wabash from the original alignment.
    // Preserve their picker entries and regular seasons.
    if(school.stateCode==='IN'){
      const out=new Set([2410948,2410974,2410990,2411012]);
      playoffTeams.forEach((t,i)=>{if(out.has(teams[i].rb_hs_source))t.ineligible=true;});
    }
    if(school.stateCode==='FL')for(const t of playoffTeams){
      if(t.association!=='FHSAA'||!t.district)continue;
      const cls=classes[t.tier-1].classification;
      // FHSAA 2026-28 football: 12, 10 or 16 districts per class.
      const ends=cls==='1A'?[3,6,9,12]:cls==='2A'?[3,6,8,10]:[4,8,12,16];
      t.region=ends.findIndex(end=>t.district<=end)+1||null;
    }
    return {meta:{state:school.stateCode,alignmentYear:2026,classes:classes,regions:regions,scheduleInfo:info,playoffVersion:1,playoffFormatVersion:3,extraChampionships:1,californiaPlayoffVersion:school.stateCode==='CA'?2:0,
      msPlayoffVersion:school.stateCode==='MS'?1:0,gaPlayoffVersion:school.stateCode==='GA'?1:0,playoffDraw:Math.floor(Math.random()*4294967296)>>>0,playoffTeams:playoffTeams},teams:teams,id:selected.uid};
  }
  return {project:project,fixtures:fixtures,scheduleInfo:scheduleInfo,stateLeague:stateLeague,openingRoster:openingRoster,offseasonPlan:offseasonPlan,STARTERS:STARTERS.slice(),CAP:CAP};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = RBC27HighSchoolDynastyData;
