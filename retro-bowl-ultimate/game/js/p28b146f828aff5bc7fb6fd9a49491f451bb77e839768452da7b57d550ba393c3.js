/*
 * RBC27 high school and pro exhibition team sources.
 * Owns: ChangeTeamAway/Home, the exhibition setup lifecycle, high-school
 * setup name/mascot rendering, and uniform rows for synthetic IDs (school CSV or standalone pro database, generated defaults otherwise). College uses native data.
 * Uses: UI kit, the native exhibition scratch team list and fixture, and
 * the field/stadium modules' RBC27HighSchools.active() query.
 * The switch is offline only. NFL H2H stages the two confirmed pro teams
 * directly into the native exhibition scratch list, without opening a picker.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27HighSchools) return;
  var R = root.RBC27, OWNER = 'menus/high-school-exhibition', ID = 'highSchoolExhibition';
  R.feature({id: ID, area: 'ui', name: 'High Schools in exhibition', default: true, released: true, online: 'off'});
  var PRO_ID = 'proExhibition';
  R.feature({id:PRO_ID,area:'ui',name:'Pro Exhibition',default:true,released:true,online:'off'});
  var PER_PAGE = 16, WHITE = 'FFFFFF', BASE = 'html5game/v2/highschools/', ALL_CONFS = '__all_conferences__';
  var db = null, request = null, session = null, screen = null, picker = null, generation = 0;

  // CSV contains quoted school and region names, including commas.
  function csv(text) {
    var rows = [], row = [], cell = '', quoted = false;
    text = String(text).replace(/^\uFEFF/, '');
    for (var i = 0; i <= text.length; i++) {
      var c = i === text.length ? '\n' : text[i];
      if (quoted) {
        if (c === '"' && text[i+1] === '"') { cell += '"'; i++; }
        else if (c === '"') quoted = false;
        else cell += c;
      } else if (c === '"' && !cell) quoted = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i+1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.some(Boolean)) rows.push(row);
        row = [];
      } else cell += c;
    }
    var keys = rows.shift() || [];
    return rows.map(function (r) {
      var o = Object.create(null);
      keys.forEach(function (k, i) { o[k.trim()] = (r[i] || '').trim(); });
      return o;
    });
  }
  function hex(v, fallback) {
    v = String(v || '').replace(/^#/, '').toUpperCase();
    return /^[0-9A-F]{6}$/.test(v) ? v : fallback;
  }
  function groupKey(s, l, c) { return [s, l, c].join(':'); }
  function sortName(a,b) { return a.name.localeCompare(b.name, 'en', {numeric:true}); }
  function makeDb(statesText, teamsText, divisionsText) {
    var states = Array.isArray(statesText) ? statesText : parseStates(statesText);
    var stateCodes = Object.create(null);
    states.forEach(function(s){stateCodes[s.id]=s.code;});
    var names = Object.create(null), teams = [], seen = Object.create(null), leagues = Object.create(null);
    csv(divisionsText).forEach(function (d) {
      names[groupKey(d.state_id,d.league_id,d.conf_id)] = d.division_name;
    });
    csv(teamsText).forEach(function (r) {
      if (!/^\d+$/.test(r.team_id) || !stateCodes[r.state_id] || !r.league_id || !r.conf_id || !r.school_name) return;
      var key = r.state_id + ':' + r.team_id;
      if (seen[key]) return;
      seen[key] = true;
      // Use a disjoint UID range; IDs remain stable even if CSV rows are reordered.
      var uid = 1000000 + Number(r.state_id)*100000 + Number(r.team_id);
      var t = {uid:uid, state:r.state_id, stateCode:stateCodes[r.state_id] || '', league:r.league_id, conf:r.conf_id,
        name:r.school_name, mascot:r.mascot || '', city:r.city, classification:r.classification,
        conference:names[groupKey(r.state_id,r.league_id,r.conf_id)] || r.conference_region || ('Conference '+r.conf_id),
        primary:hex(r.primary_hex,'0B3069'), secondary:hex(r.secondary_hex,WHITE)};
      teams.push(t);
      var k = groupKey(t.state,t.league,'');
      (leagues[k] || (leagues[k] = [])).push(t);
    });
    return {states:states, teams:teams, leagues:leagues};
  }
  // Labels are a presentation layer: keep the source IDs and exact membership.
  function cleanName(name) { return String(name || '').trim().replace(/\s+/g,' '); }
  function stripState(name, code) {
    name=cleanName(name);
    return code && name.slice(0,code.length+1).toUpperCase()===code.toUpperCase()+' ' ? name.slice(code.length+1) : name;
  }
  function className(name) {
    name=cleanName(name);
    // Texas and Tennessee use several spellings for the same division notation.
    return name.replace(/^(\d+A)[ -]+D(?:II|2)$/i,'$1 D2')
      .replace(/^(\d+A)[ -]+D(?:I|1)$/i,'$1 D1')
      .replace(/^DI-(\d+A)$/i,'$1')
      .replace(/^DII-([A-Z]+)$/i,'DII $1')
      .replace(/^([A-Z]{3,})-(.+)$/,'$1 $2')
      .replace(/^Playoff class unassigned$/i,'Unassigned')
      .replace(/^Division Open$/i,'Open')
      .replace(/^Independent-([AB])$/i,'Independent $1')
      .replace(/^Independent-11-Man$/i,'Independent 11-man');
  }
  function normalized(name) {
    return cleanName(name).replace(/[- ]+/g,' ').toUpperCase();
  }
  function removePrefix(name,prefix) {
    var words=normalized(prefix).split(' ');
    if(!prefix || !words.length)return name;
    var pattern=words.map(function(w){return w.replace(/[.*+?^$()[\]{}|\\]/g,'\\$&');}).join('[ -]+');
    return name.replace(new RegExp('^'+pattern+'(?=$|[ -])(?:[ -]+)?','i'),'').trim();
  }
  function association(t) {
    var name=stripState(t.conference,t.stateCode);
    // Known associations only: do not mistake a classification or region for a governing body.
    var m=name.match(/^(AHSAA|SCHSL|SCISA|AIA|CIF|CHSAA|CIAC|NEPSAC|DIAA|FHSAA|SSAA|SSIA|GHSA|GIAA|GAPPS|NCISAA|LHSAA|MAIS|MPA|IAC|MAC|MIAA|MPSSAA|WCAC|MHSAA|TSSAA|NIAA|NHIAA|NJSIAA|NMAA|CHSFL|NYSPHSAA|PSAL|NCHSAA|PIAA|RIIL|UHSAA|VPA|VHSL|VISAA|ASAA|AAA|HHSAA|IHSAA|IHSA|GPCAC|KSHSAA|KHSAA|MSHSL|MSHSAA|MHSA|NSAA|NDHSAA|OHSAA|SOIL|OSSAA|OSAA|SDHSAA|WIAA|WVSSAC|WHSAA)(?= |$)/i);
    return m?m[1].toUpperCase():({AL:'AHSAA',SC:'SCHSL'}[t.stateCode]||'');
  }
  function leagueChoices(rows) {
    var byLeague=Object.create(null);
    rows.forEach(function(t){(byLeague[t.league]||(byLeague[t.league]=[])).push(t);});
    var choices=Object.keys(byLeague).map(function(id){
      var teams=byLeague[id], classes=Array.from(new Set(teams.map(function(t){return className(t.classification);}).filter(Boolean))).sort(function(a,b){return a.localeCompare(b,'en',{numeric:true});});
      var assoc=association(teams[0]);
      var name=classes.join(' / ') || assoc || 'Unclassified';
      if(assoc==='AHSAA' && /^A{1,2}$/.test(name))name='Private '+name;
      if(assoc==='GPCAC' || assoc==='SOIL')name=assoc+' '+name;
      return {id:id,name:name,association:assoc};
    });
    var counts=Object.create(null);
    choices.forEach(function(c){var k=normalized(c.name);counts[k]=(counts[k]||0)+1;});
    choices.forEach(function(c){
      // Keep separate private/prep associations identifiable even when classes match.
      if(counts[normalized(c.name)]>1 && c.association && normalized(c.name).indexOf(c.association)!==0)c.name=c.association+' '+c.name;
    });
    return uniqueLabels(choices).sort(sortName);
  }
  function uniqueLabels(choices) {
    var used=Object.create(null);
    choices.forEach(function(c){
      var base=c.name, key=normalized(base), n=2;
      if(used[key] && c.original && !used[normalized(c.original)]){c.name=c.original;key=normalized(c.name);}
      while(used[key]){c.name=base+' ('+n+++')';key=normalized(c.name);}
      used[key]=true;
    });
    return choices;
  }
  function conferenceName(t) {
    var original=stripState(t.conference,t.stateCode), name=original;
    var pipe=name.indexOf('|');
    if(pipe>=0)name=cleanName(name.slice(pipe+1));
    else {
      name=removePrefix(name,association(t));
      // Source strings often use classification before the conference, e.g.
      // SC 5A Region 1, TX 5A-D1 District 1, FL Independent-A North.
      var raw=cleanName(t.classification), cls=className(raw);
      var variants=[raw,cls,raw.replace(/^(\d+A)[ -]DII$/i,'$1-D2'),raw.replace(/^(\d+A)[ -]DI$/i,'$1-D1')];
      if(association(t))variants.push(removePrefix(raw,association(t)));
      variants.sort(function(a,b){return b.length-a.length;});
      for(var i=0;i<variants.length;i++){
        var shorter=removePrefix(name,variants[i]);
        if(shorter!==name){name=shorter;break;}
      }
    }
    // A pipe suffix can still repeat the selected class (DE, ME, MD, CO).
    // Remove only this class, not a different or mixed classification.
    var c=cleanName(t.classification), display=className(c);
    var prefixes=[c,display,c.replace(/\//g,''),'Class '+c,'Class '+c.replace(/\//g,'')];
    if(association(t))prefixes.push(removePrefix(c,association(t)));
    prefixes.sort(function(a,b){return b.length-a.length;});
    for(var j=0;j<prefixes.length;j++){
      var rest=removePrefix(name,prefixes[j]);
      if(rest!==name){name=rest;break;}
    }
    // NC includes the class at the end of named conferences. Keep mixed
    // classes intact: they are useful cross-class conference information.
    if(/^\d+A$/i.test(c))name=name.replace(new RegExp(' '+c+'$','i'),'');
    name=cleanName(name);
    // Arkansas encodes the same numbered region as e.g. 2A-2 or 2A Region 2.
    if(t.stateCode==='AR' && association(t)==='AAA' && /^\d+$/.test(name))name='Region '+name;
    // Alaska's suffix repeats the selected division.
    if(t.stateCode==='AK')name=name.replace(/ \((?:DI|DII|DIII)\)$/i,'');
    return name || 'All schools';
  }
  // Tournament assignments are not compulsory regular-season opponents.
  function regularGroup(team,name){
    if(/^(independent|unassigned|freelance|non-region)\b/i.test(name))return false;
    return !((team.stateCode==='OH' && /^Region \d+/.test(name)) ||
      (team.stateCode==='IN' && /^Sectional \d+/.test(name)) ||
      (team.stateCode==='MO' && /^District \d+/.test(name)));
  }
  // Conference navigation has two views. Classification is still a filter;
  // the all-conferences route exposes complete named, cross-class leagues.
  // Never infer that numbered districts/regions in different classes match.
  function conferenceGroups(rows, all) {
    var groups=Object.create(null);
    rows.forEach(function(t){
      var name=conferenceName(t), assoc=association(t);
      var raw=stripState(t.conference,t.stateCode), pipe=raw.indexOf('|');
      var original=pipe>=0?cleanName(raw.slice(pipe+1)):name;
      // Only exact named conference evidence may cross a class boundary.
      // Generic geographic labels, playoff groups and independent categories
      // stay scoped to their original classification.
      var generic=/^(?:(?:region|district|section|sectional|group|conference|division|special district|class|tier)\b|(?:north|south|east|west|central|northern|southern|eastern|western|statewide|independent|independents|freelance|non-region|all schools|unassigned|other)(?:$|[ -](?:region|district|section|division|group|[0-9]+)$))/i.test(name);
      var shared=all && !!assoc && !generic && name!=='All schools' && pipe>=0;
      // These names recur in unrelated CIF sections and in separate
      // AIA and Vermont divisions (e.g. Ocean, Metro and VIFL).
      if(['CA','AZ','VT'].includes(t.stateCode)||/\b(?:freelance|independent)\b/i.test(name))shared=false;
      // NC explicitly repeats a mixed-class named conference without a pipe.
      if(all && t.stateCode==='NC' && assoc==='NCHSAA' && /\d+A\/\d+A/i.test(name))shared=true;
      // Match only the exact raw conference label across classes; stripping a
      // class prefix for display must not merge otherwise different groups.
      var key=shared?'named:'+assoc+':'+normalized(original)
        :'class:'+t.league+':'+assoc+':'+normalized(name);
      if(name==='All schools')key+=':'+t.conf;
      var g=groups[key];
      if(!g)g=groups[key]={id:key,name:name,original:raw,teams:[],classes:new Set(),leagueIds:new Set()};
      g.teams.push(t);g.classes.add(className(t.classification));g.leagueIds.add(t.league);
    });
    var result=Object.keys(groups).map(function(k){return groups[k];});
    if(all){
      var counts=Object.create(null);
      result.forEach(function(g){var k=normalized(g.name);counts[k]=(counts[k]||0)+1;});
      result.forEach(function(g){
        if(counts[normalized(g.name)]>1){
          var cls=Array.from(g.classes).filter(Boolean).sort().join('/');
          var assoc=association(g.teams[0]);
          // Distinguish otherwise identical class-specific playoff groups.
          g.name=g.name+(cls?' ('+cls+')':'');
        }
      });
    }
    // Only add the association if class-qualified labels still collide.
    if(all){
      var counts2=Object.create(null);
      result.forEach(function(g){var k=normalized(g.name);counts2[k]=(counts2[k]||0)+1;});
      result.forEach(function(g){var assoc=association(g.teams[0]);if(counts2[normalized(g.name)]>1 && assoc)g.name+=' '+assoc;});
    }
    return uniqueLabels(result).sort(sortName);
  }
  // Picker databases are immutable and released when the picker closes.
  // Walking every region in a state must not regroup its schools per click.
  var groupsByState=new WeakMap();
  function options(data, step, state, league, conf) {
    if (step === 0) return data.states;
    var rows = data.teams.filter(function(t) {return t.state===state;});
    if (step === 1) {
      if(!rows.length)return [];
      var choices=leagueChoices(rows);
      // Always offer conference-first browsing, including states whose
      // classifications are already aligned with their regions.
      choices.push({id:ALL_CONFS,name:'All conferences'});
      return choices;
    }
    var all=league===ALL_CONFS;
    if(!all)rows=rows.filter(function(t){return t.league===league;});
    var cache=groupsByState.get(data);
    if(!cache){cache=new Map();groupsByState.set(data,cache);}
    var key=String(state)+':'+league;
    if(!cache.has(key))cache.set(key,conferenceGroups(rows,all));
    var groups=cache.get(key);
    if(step===2)return groups.map(function(g){return {id:g.id,name:g.name};});
    var selected=groups.find(function(g){return g.id===conf;});
    // Legacy numeric selection supported for tests/other callers, not used
    // by the current picker. Alias groups still expose all matching schools.
    if(!selected && !all)selected=groups.find(function(g){return g.teams.some(function(t){return t.conf===conf;});});
    return selected?selected.teams.slice().sort(sortName):[];
  }
  // Shared career/dynasty high-school schedule rules. City centroids are
  // straight-line distance estimates, not school addresses or drive times.
  function cityKey(state, city) {return String(state).toUpperCase()+':'+cleanName(city).toUpperCase();}
  function coordinates(text,state) {
    var points=Object.create(null);
    csv(text).forEach(function(r){
      if(r.state!==state || !r.city || !r.latitude || !r.longitude)return;
      var lat=Number(r.latitude), lon=Number(r.longitude);
      if(Number.isFinite(lat)&&Number.isFinite(lon))points[cityKey(r.state,r.city)]=[lat,lon];
    });
    return points;
  }
  function classGap(a,b) {
    var x=normalized(className(a)),y=normalized(className(b));
    if(x===y && x)return 0;
    // Handles 5A, 5A D1/D2, DI-5A, and 5A/6A mixed classes.
    function nums(v){return (v.match(/\d+\s*A\b/g)||[]).map(function(n){return parseInt(n,10);});}
    var divisions=['I','II','III','IV','V','VI','VII','VIII'];
    function level(v){
      var m=/^(?:CLASS |DIVISION )([0-9]+|[IV]+)$/.exec(v);
      return m?(Number(m[1])||divisions.indexOf(m[1])+1):0;
    }
    if(level(x)&&level(y))return Math.abs(level(x)-level(y));
    var aa=nums(x),bb=nums(y);
    if(aa.length && bb.length)return Math.min.apply(null,aa.flatMap(function(n){return bb.map(function(m){return Math.abs(n-m);});}));
    if(/^[A]+$/.test(x)&&/^[A]+$/.test(y))return Math.abs(x.length-y.length);
    return 99;
  }
  function km(a,b) {
    if(!a || !b)return 1e6;
    var rad=Math.PI/180, dlat=(b[0]-a[0])*rad, dlon=(b[1]-a[1])*rad;
    var h=Math.sin(dlat/2)**2+Math.cos(a[0]*rad)*Math.cos(b[0]*rad)*Math.sin(dlon/2)**2;
    return 12742*Math.asin(Math.sqrt(Math.min(1,h)));
  }
  // Annual non-region rivalry pairs, keyed by permanent high-school source UID.
  // Shared by the single-school Career schedule and the statewide Dynasty schedule.
  var annualNonRegionPairs=[[5000001,5000008],[5000001,5000044],[5000001,5000012],[5000001,5000042]];
  function annualRivals(uid) {
    uid=Number(uid);
    return annualNonRegionPairs.filter(function(p){return p.includes(uid);})
      .map(function(p){return p[0]===uid?p[1]:p[0];});
  }
  function schedule(data,school,points,random) {
    random=random||Math.random;points=points||{};
    var state=data.teams.filter(function(t){return t.state===school.state;});
    var groups=conferenceGroups(state,true);
    var region=groups.find(function(g){return g.teams.some(function(t){return t.uid===school.uid;});});
    var regional=(region?region.teams:[]).filter(function(t){return t.uid!==school.uid;});
    // Independent/unassigned schools do not have mandatory region games.
    if(!regularGroup(school,region?.name||''))regional=[];
    var regionalIds=new Set(regional.map(function(t){return t.uid;}));
    function shuffled(rows){return rows.map(function(t){return {t:t,r:random()};}).sort(function(a,b){return a.r-b.r;}).map(function(x){return x.t;});}
    var pickedRegion=shuffled(regional).slice(0,8);
    var byTeam=new Map();
    groups.forEach(function(g){
      var ps=g.teams.map(function(t){return points[cityKey(t.stateCode,t.city)];}).filter(Boolean);
      if(!ps.length)return;
      var center=[ps.reduce(function(n,p){return n+p[0];},0)/ps.length,ps.reduce(function(n,p){return n+p[1];},0)/ps.length];
      g.teams.forEach(function(t){byTeam.set(t.uid,center);});
    });
    function point(t){return points[cityKey(t.stateCode,t.city)]||byTeam.get(t.uid);}
    var origin=point(school);
    function rank(t) {
      var gap=classGap(school.classification,t.classification);
      // Prefer opponents from the same governing association.
      if(association(school) && association(t) && association(school)!==association(t))gap+=2;
      var distance=school.city && cityKey(school.stateCode,school.city)===cityKey(t.stateCode,t.city)?0:km(origin,point(t));
      // 75 km penalty for adjacent class: nearby 5A is favored over 4A,
      // without forcing a long trip when a suitable adjacent-class school is close.
      return {t:t,gap:gap,distance:distance,score:distance+75*gap,r:random()};
    }
    var candidates=state.filter(function(t){return t.uid!==school.uid&&!regionalIds.has(t.uid);}).map(rank);
    // Same/adjacent class first; widen only when there aren't enough opponents.
    candidates.sort(function(a,b){return (a.gap>1)-(b.gap>1)||a.score-b.score||a.r-b.r;});
    var required=new Set(annualRivals(school.uid));
    var locked=candidates.filter(function(x){return required.has(Number(x.t.uid));});
    var non=locked.concat(candidates.filter(function(x){return !required.has(Number(x.t.uid));}))
      .slice(0,10-pickedRegion.length).map(function(x){return x.t;});
    return assignVenues(shuffled(non).map(function(t){return Object.assign({},t,{regionGame:false});})
      .concat(pickedRegion.map(function(t){return Object.assign({},t,{regionGame:true});})),0,random);
  }
  // Persist venue with the opponent. Preserve completed games on older saves
  // (which were all away), and distribute the remaining home games randomly.
  function assignVenues(fixtures, completed, random) {
    random=random||Math.random;
    var games=fixtures.map(function(t){return Object.assign({},t);});
    var missing=[],homes=0;
    games.forEach(function(t,i){
      if(typeof t.homeGame!=='boolean'){
        if(i<completed)t.homeGame=false;
        else missing.push(i);
      }
      if(t.homeGame===true)homes++;
    });
    var needed=Math.max(0,Math.min(missing.length,Math.floor(games.length/2)-homes));
    // Fisher-Yates: venue selection does not change the order of opponents.
    for(var i=missing.length-1;i>0;i--){
      var j=Math.floor(random()*(i+1)),tmp=missing[i];missing[i]=missing[j];missing[j]=tmp;
    }
    missing.forEach(function(index,i){games[index].homeGame=i<needed;});
    return games;
  }
  function randomPair(data, random) {
    random = random || Math.random;
    var groups = Object.keys(data.leagues).map(function(k){return data.leagues[k];}).filter(function(g){return g.length>=2;});
    if (!groups.length) return null;
    var g=groups[Math.floor(random()*groups.length)], a=Math.floor(random()*g.length);
    var b=Math.floor(random()*(g.length-1)); if(b>=a)b++;
    return [g[a],g[b]];
  }
  function pageOf(rows,page) {
    var pages=Math.max(1,Math.ceil(rows.length/PER_PAGE));
    page=Math.max(0,Math.min(pages-1,page));
    return {page:page,pages:pages,rows:rows.slice(page*PER_PAGE,(page+1)*PER_PAGE)};
  }
  // The small shared override table uses the same stable school UID as fields.csv.
  // Dynasty uses a temporary native UID, so look up its persistent source UID.
  var uniformOverrides=new Map(), uniformRequest=null;
  function parseUniformOverrides(text) {
    var result=new Map(), parts=['helmet','mask','jersey','sleeve','pants','stripe','socks'];
    csv(text).forEach(function(row){
      var uid=String(row.uid), slot=String(row.slot||'').toLowerCase();
      if(!/^\d+$/.test(uid)||!/^(?:home|away|alt(?:[1-9]|10))$/.test(slot))return;
      var colors=parts.map(function(part){return hex(row[part],null);});
      if(colors.some(function(c){return !c;}))return;
      if(row.logo){var logo=hex(row.logo,null);if(!logo)return;colors.push(logo);}
      var sets=result.get(uid);
      if(!sets){sets=Object.create(null);result.set(uid,sets);}
      if(!sets[slot])sets[slot]=colors;
    });
    return result;
  }
  function loadUniformOverrides() {
    if(!uniformRequest){
      uniformRequest=read('uniforms.csv').then(function(text){
        uniformOverrides=parseUniformOverrides(text);
      }).catch(function(e){
        // Missing/older offline builds still use generated uniforms; retry on next school load.
        uniformRequest=null;
        console.warn('[High Schools] Uniform overrides unavailable',e);
      });
    }
    return uniformRequest;
  }
  function uniform(t, overrides) {
    var p=t.primary,s=t.secondary,fields=['helmet','mask','logo','shirt','sleeve','pants','stripe','socks1','socks2'];
    var home=[p,WHITE,s,p,s,p,s,p,p], away=[s,WHITE,p,WHITE,p,WHITE,p,WHITE,WHITE];
    var keys=['uid','name','tla'], values=[String(t.uid),t.name,tla(t)];
    var sets=t.pro ? root.RBC27FranchiseUniforms?.overrides(t) : (overrides||uniformOverrides).get(String(t.source||t.uid));
    if(t.pro){
      home=[t.helmet,WHITE,s,p,s,t.pants,p,p,p];
      away=[t.helmet,WHITE,p,WHITE,p,WHITE,p,WHITE,WHITE];
    }
    var slots=['home','away'];
    if(sets)for(var n=1;n<=10;n++)if(sets['alt'+n])slots.push('alt'+n);
    slots.forEach(function(side,i){
      var c=sets&&sets[side];
      // The database specifies one socks color; native uniforms have two.
      // Explicit helmet logo color, with the original contrast rule for older rows.
      var row=c?[c[0],c[1],c[7]||(c[0]===p?s:p),c[2],c[3],c[4],c[5],c[6],c[6]]:(i?away:home);
      fields.forEach(function(f,j){keys.push(side+'_'+f);values.push(row[j]);});
    });
    keys.push('roof','rainfall','snowfall','endzone'); values.push('0','0','0',p);
    return {keys:keys,values:values};
  }
  function tla(t) {
    if(t.pro)return t.code;
    var words=t.name.replace(/[^A-Za-z0-9 ]/g,'').trim().split(/\s+/);
    return (words.length>1?words.map(function(w){return w[0];}).join(''):words[0]).slice(0,4).toUpperCase() || 'HS';
  }
  function parseStates(text) {
    return csv(text).map(function(s){
      return {id:s.state_id,code:s.state_code,name:s.state_name,available:s.available==='1'};
    }).sort(sortName);
  }
  function read(path,signal) {
    return root.fetch(BASE+path,{signal:signal}).then(function(r){
      if(!r.ok)throw new Error(path+' HTTP '+r.status);
      return r.text();
    });
  }
  // Only the currently browsed state's teams and divisions are decoded.
  // No module-level Promise or nationwide CSV retains completed requests.
  async function loadState(state,signal,reader) {
    if(!state.available || !/^[A-Z]{2}$/.test(state.code))throw new Error('State unavailable');
    reader=reader || read;
    var code=state.code.toLowerCase();
    var a=await Promise.all([reader('teams_by_state/'+code+'_teams.csv',signal),
      reader('divisions_by_state/'+code+'_divisions.csv',signal)]);
    if(root.JSON_game && typeof root.fetch==='function')await loadUniformOverrides();
    if(signal && signal.aborted)throw new Error('State request cancelled');
    var data=makeDb([state],a[0],a[1]);
    if(!data.teams.length)throw new Error('Empty state database: '+code);
    return data;
  }
  async function openingPair(states,signal,reader,random) {
    random=random || Math.random;
    var available=states.filter(function(s){return s.available;});
    while(available.length) {
      if(signal && signal.aborted)throw new Error('State request cancelled');
      var state=available.splice(Math.floor(random()*available.length),1)[0];
      var data=await loadState(state,signal,reader);
      var pair=randomPair(data,random);
      if(pair)return pair;
    }
    return null;
  }
  function unload() {
    generation++;
    if(request)request.abort();
    request=null;db=null;
    if(picker)picker.visible=[];
  }
  function pickerAllowed() {return picker&&picker.context? !R.online()&&picker.context.valid():inSetup()&&enabled()&&(!picker?.pro||proEnabled());}
  function valid(token) {
    if(token!==generation || !picker)return false;
    if(!pickerAllowed()){close();return false;}
    return true;
  }
  function browseState(state) {
    unload();
    var p=picker, token=generation;
    request=new root.AbortController();
    p.state=state.id;p.league=null;p.conf=null;p.step=1;p.page=0;p.loading=true;p.error='';
    render();
    loadState(state,request.signal).then(function(data){
      if(!valid(token))return;
      request=null;db=data;p.loading=false;render();
    }).catch(function(e){
      if(!valid(token))return;
      request=null;db=null;p.loading=false;p.step=0;p.state=null;
      p.error='High-school data is not installed in this copy.';render();
      console.warn('[High Schools]',e);
    });
  }
  function exhibition() {
    return !R.online() && !!(root.global && root.global.gmlexhibition && root.global.rbCollegeExhibition);
  }
  function enabled() {return exhibition();}
  function proEnabled() {return exhibition() && R.on(PRO_ID) && !!root.RBC27Franchise?.club && !!root.RBC27FranchiseMatch?.exhibitionTeams;}
  function current() {
    var m=R.master();
    if(session && !(exhibition() && m && session.fixture===root.global.gmlexh_fix && session.list===m.gmlteamlist)){
      Object.keys(session.maps).forEach(function(uid){root.RBC27CommunityRosters?.releaseHighSchool(uid);});
      session=null;
    }
    return session;
  }
  function active() {var s=current();return !!(s && s.mode);}
  function proSelection() {
    var s=current();
    return s&&s.mode&&s.kind==='pro'&&proEnabled()?s.proVenue:null;
  }
  function nextMode(s,allowPro) {
    if(!s || !s.mode)return 'highSchool';
    return s.kind==='highSchool'&&allowPro?'pro':'college';
  }
  function setupAllowed(s) {return enabled()&&(!s||s.kind!=='pro'||proEnabled());}
  // Only expose the two selected teams; never retain a state database for field art.
  function fieldTeam(uid) {
    var school=root.RBC27HighSchoolDynasty?.team(uid);
    if(school)return Object.assign({},school,{uid:school.source});
    var s=current();if(!s || !s.mode || !enabled())return null;
    var t=s.pair.find(function(t){return String(t.uid)===String(uid);});
    return t?{uid:t.uid,name:t.name,mascot:t.mascot,primary:t.primary,secondary:t.secondary}:null;
  }
  function inSetup() {
    try{return exhibition() && root.room_get_name(root.g_pBuiltIn.get_current_room())==='rm_exhibition';}
    catch(e){return false;}
  }
  function freshRoom(){root.room_goto(root.YYASSET_REF(0x0300002f));}
  function fixtureValue(k){return root.ds_map_find_value(root.global.gmlexh_fix,k);}
  function setFixture(a,h){
    root.ds_map_set(root.global.gmlexh_fix,'away_team',a);
    root.ds_map_set(root.global.gmlexh_fix,'home_team',h);
    root.global.gmlexh_use_roster_p0=true;
    root.global.gmlexh_use_roster_p1=true;
  }
  function ensureTeam(s,t) {
    if(s.maps[t.uid])return;
    var m=R.master(), map=root.ds_map_create();
    // Native Teams_CO keys. No college conference, logo, rival or record.
    var values={uid:t.uid,name:t.name,mascot:t.mascot,tla:tla(t),conference:-1,division:0,active:0,starting:0,
      colhelmet:'$'+t.primary,colshirt:'$'+t.primary,colpants:'$'+t.primary,coltertiary:'$'+t.secondary,
      offense:5,defense:5,wins:0,losses:0,ties:0,roof:0,rainfall:0,snowfall:0,helmet:0,rival:-1,
      academics:0,type:0,state:t.stateCode,reputation:'y:1:0000',rb_nil_prestige:50};
    Object.keys(values).forEach(function(k){root.ds_map_set(map,k,values[k]);});
    root.gml_Script_s_reset_co_team_data(m,m,map);
    root.ds_map_set(map,'rb_high_school',1);
    root.ds_list_add(s.list,map);
    s.maps[t.uid]={map:map,team:t};
  }
  function setPair(s,pair) {
    ensureTeam(s,pair[0]);ensureTeam(s,pair[1]);
    s.pair=pair;
    s.proVenue=s.kind==='pro'?root.RBC27FranchiseMatch.exhibitionVenue(pair):null;
    setFixture(pair[0].uid,pair[1].uid);
  }
  function startOnlinePro(){
    var v=root.RBC27H2HGameplay?.nflVenue,m=R.master(),g=root.global;
    if(!R.online() || !v || !m || !g?.rbCollegeExhibition || !g.gmlexhibition || !g.gmlexh_fix)
      throw Error('NFL exhibition fixture unavailable');
    // No picker session is retained. Native exhibition exit owns all maps.
    var s={list:m.gmlteamlist,maps:Object.create(null)};
    var clubs=root.RBC27FranchiseMatch.exhibitionTeams();
    for(var t of clubs)if(t.uid===v.away.uid || t.uid===v.home.uid)ensureTeam(s,t);
    if(!s.maps[v.away.uid] || !s.maps[v.home.uid])throw Error('NFL teams unavailable');
    setFixture(v.away.uid,v.home.uid);
  }
  function start(pair,kind) {
    if(!enabled() || !inSetup() || (kind==='pro'&&!proEnabled()))return;
    if(!pair){error('No high-school league has two teams yet.');return;}
    var m=R.master(), previous=current();
    session=previous&&previous.mode?previous:{fixture:root.global.gmlexh_fix,list:m.gmlteamlist,
      college:[fixtureValue('away_team'),fixtureValue('home_team')],
      uniforms:[m.gmlforce_uniform_sel1,m.gmlforce_uniform_sel2],maps:Object.create(null)};
    session.mode=true;session.kind=kind||'highSchool';
    setPair(session,pair);
    m.gmlforce_uniform_sel1=0;m.gmlforce_uniform_sel2=0;
    close();freshRoom();
  }
  async function startPro(button){
    if(!proEnabled()||!inSetup()||!button.gmlactive)return;
    const previous=current(),fix=root.global.gmlexh_fix;
    button.gmlactive=false;
    button.gmltext='Loading...';
    try{
      await root.RBC27FranchiseCore.ensureRosters();
    }catch(e){
      console.warn('[Pro Exhibition] NFL roster load failed',e);
      if(inSetup()&&current()===previous)root.RBC27Home?.toast?.('NFL rosters unavailable. Try again.');
      return;
    }finally{
      button.gmlactive=true;button.gmltext='Switch to\r\nPro';
    }
    if(!proEnabled()||!inSetup()||current()!==previous||root.global.gmlexh_fix!==fix||picker)return;
    var teams=root.RBC27FranchiseMatch.exhibitionTeams();
    if(teams.length<2)return;
    var a=Math.floor(Math.random()*teams.length),h=Math.floor(Math.random()*(teams.length-1));
    if(h>=a)h++;
    start([teams[a],teams[h]],'pro');
  }
  // Career already entered the native exhibition scratch list. Use the
  // same synthetic teams, uniforms, rosters, field and scorebug as exhibition
  // without navigating back through its team selection room.
  function startCareerMatch(pair) {
    if(!enabled() || !pair || pair.length!==2 || pair[0].uid===pair[1].uid)return false;
    var m=R.master();current();
    if(!m || !root.global.gmlexh_fix)return false;
    session={fixture:root.global.gmlexh_fix,list:m.gmlteamlist,mode:true,kind:'career',
      college:[fixtureValue('away_team'),fixtureValue('home_team')],
      uniforms:[m.gmlforce_uniform_sel1,m.gmlforce_uniform_sel2],maps:Object.create(null)};
    setPair(session,pair);
    m.gmlforce_uniform_sel1=0;m.gmlforce_uniform_sel2=0;
    return true;
  }
  function toCollege() {
    var s=current();if(!s || !s.mode)return;
    s.mode=false;
    setFixture(s.college[0],s.college[1]);
    var m=R.master();m.gmlforce_uniform_sel1=s.uniforms[0];m.gmlforce_uniform_sel2=s.uniforms[1];
    close();freshRoom();
  }
  // Called once the new setup room is being initialized, when old room
  // instances no longer hold the old maps. Exit otherwise frees the entire
  // native scratch list. Nothing is inserted into the saved dynasty list.
  function prune(s) {
    if(!s)return;
    var keep=s.mode?s.pair.map(function(t){return t.uid;}):[];
    for(var i=root.ds_list_size(s.list)-1;i>=0;i--){
      var map=root.ds_list_find_value(s.list,i), uid=Number(root.ds_map_find_value(map,'uid'));
      if(s.maps[uid] && keep.indexOf(uid)<0){
        root.ds_list_delete(s.list,i);root.ds_map_destroy(map);delete s.maps[uid];
        root.RBC27CommunityRosters?.releaseHighSchool(uid);
        if(R.master().rbCollegeExhibitionYear1Cache)delete R.master().rbCollegeExhibitionYear1Cache[uid];
      }
    }
    if(!s.mode)session=null;
  }
  function build() {
    if(screen)return;
    screen=root.document.createElement('div');screen.id='rbc-highschool-picker';
    screen.className='rbc-ui-screen';screen.style.zIndex='99995';screen.style.display='none';
    screen.style.setProperty('--rbc-ui-fill','var(--rbu-fill,#0b3069)');
    screen.setAttribute('role','dialog');
    screen.addEventListener('click',click);
    ['pointerdown','pointerup','mousedown','mouseup','touchstart','touchend'].forEach(function(n){
      screen.addEventListener(n,function(e){e.stopPropagation();},{passive:true});
    });
    root.document.body.appendChild(screen);
  }
  function close(){
    var onClose=picker?.context?.onClose;
    unload();picker=null;
    if(screen){screen.style.display='none';screen.innerHTML='';}
    if(onClose)queueMicrotask(onClose);
  }
  function error(msg){if(picker){picker.error=msg;render();}}
  function open(side,context) {
    if(context ? (R.online() || !context.valid()) : (!enabled() || !inSetup()))return false;
    build();close();var token=generation;
    request=new root.AbortController();
    var signal=request.signal;
    picker={side:side,context:context||null,step:0,page:0,state:null,league:null,conf:null,states:[],visible:[],error:'',loading:true};
    screen.style.display='flex';render();
    read('state-index.csv',signal).then(function(text){
      if(!valid(token))return;
      picker.states=parseStates(text);
      if(side===null)return openingPair(picker.states,signal).then(function(pair){
        if(!valid(token))return;
        request=null;picker.loading=false;
        if(pair)start(pair);else error('No high-school league has two teams yet.');
      });
      request=null;picker.loading=false;render();
    }).catch(function(e){
      if(!valid(token))return;
      request=null;picker.loading=false;picker.error='High-school data is not installed in this copy.';render();
      console.warn('[High Schools]',e);
    });
  }
  function openPro(side){
    if(!inSetup()||!proEnabled())return;
    build();close();
    picker={side:side,pro:true,step:0,page:0,visible:[],error:'',loading:false,
      teams:root.RBC27FranchiseMatch.exhibitionTeams().sort(sortName)};
    screen.style.display='flex';render();
  }
  function openSchool(context) {
    if(!context || typeof context.onPick!=='function' || typeof context.valid!=='function')return false;
    if(R.online() || !context.valid())return false;
    open(-1,context);return true;
  }
  function render() {
    if(!picker)return;
    var U=root.RBC27UI, p=picker;
    if(!U)return;
    var title=p.pro?('PRO EXHIBITION - '+(p.side===0?'AWAY':'HOME')):p.context?'STARTING HIGH SCHOOL':p.side===null?'HIGH SCHOOLS':('EXHIBITION - '+(p.side===0?'AWAY':'HOME'));
    var h='<div class="rbc-ui-stage">'+U.header(title,{badges:false});
    var subtitles=['SELECT STATE','SELECT CLASSIFICATION / LEAGUE','SELECT CONFERENCE / REGION','SELECT SCHOOL'];
    if(p.loading)h+='<div style="position:absolute;text-align:center;'+U.at(32,118,416,24)+'">LOADING HIGH SCHOOLS...</div>';
    else if(p.pro || (p.side!==null && (p.step===0 || db))){
      h+='<div style="position:absolute;text-align:center;'+U.at(26,36,428,20)+'">'+(p.pro?'SELECT TEAM':subtitles[p.step])+'</div>';
      var view=pageOf(p.pro?p.teams:p.step===0?p.states:options(db,p.step,p.state,p.league,p.conf),p.page);
      p.page=view.page;p.visible=view.rows;
      view.rows.forEach(function(item,i){
        var style=U.at(26+i%4*110,65+Math.floor(i/4)*37,102,30)+';white-space:normal;line-height:1.1;overflow-wrap:anywhere';
        if(p.step===1 || p.step===2)style+=';font-size:'+U.gp(item.name.length>36?4.7:item.name.length>22?5.5:6.5);
        if(p.pro || p.step===3)style+=';--rbc-ui-fill:#'+item.primary+';font-size:'+U.gp(5.5);
        h+=U.button(U.esc(item.name.toUpperCase()),{cls:'rbc-ui-tile',attrs:{style:style,'data-choice':i}});
      });
      if(view.pages>1){
        h+='<button type="button" class="rbc-ui-tri rbc-ui-l" aria-label="Previous page" data-page="-1" style="'+U.at(0,133)+'"'+(p.page===0?' disabled':'')+'></button>';
        h+='<button type="button" class="rbc-ui-tri rbc-ui-r" aria-label="Next page" data-page="1" style="'+U.at(466,133)+'"'+(p.page===view.pages-1?' disabled':'')+'></button>';
        h+='<div style="position:absolute;text-align:center;'+U.at(205,219,70,12)+'">'+(p.page+1)+' / '+view.pages+'</div>';
      }
    }
    if(p.error)h+='<div role="status" style="position:absolute;color:#ff5252;text-align:center;'+U.at(43,239,394,20)+'">'+U.esc(p.error)+'</div>';
    h+=U.icon('back',{label:'Back',attrs:{'data-back':1,style:U.at(5,230,32,31)}})+'</div>';
    screen.innerHTML=h;
  }
  function click(e) {
    var b=e.target.closest && e.target.closest('button'),p=picker;
    if(!b || !p)return;
    if(!pickerAllowed()){close();return;}
    if(b.dataset.back){
      if(p.step===0 || p.side===null){close();return;}
      if(p.context && p.step===3 && p.loading){generation++;if(request)request.abort();request=null;p.loading=false;}
      if(p.step===1){unload();p.state=null;p.league=null;p.conf=null;p.loading=false;}
      p.step--;p.page=0;p.error='';render();return;
    }
    if(p.loading)return;
    if(b.dataset.page){p.page+=Number(b.dataset.page);p.error='';render();return;}
    if(b.dataset.choice===undefined)return;
    var item=p.visible[Number(b.dataset.choice)];if(!item)return;
    p.error='';
    if(p.pro){
      var pro=current();
      if(!pro || pro.kind!=='pro' || !pro.mode || !proEnabled()){close();return;}
      if(pro.pair[1-p.side].uid===item.uid){error('Select a different team.');return;}
      var selected=pro.pair.slice();selected[p.side]=item;
      setPair(pro,selected);
      var m=R.master();
      if(p.side===0)m.gmlforce_uniform_sel1=0;else m.gmlforce_uniform_sel2=0;
      close();freshRoom();return;
    }
    if(p.step===0){
      if(!item.available){error("This state hasn't been applied yet");return;}
      browseState(item);return;
    } else if(p.step===1)p.league=item.id;
    else if(p.step===2)p.conf=item.id;
    else {
      if(p.context){
        var data=db, token=generation, context=p.context;
        p.loading=true;render();request=new root.AbortController();
        read('city-coordinates.csv',request.signal).then(function(body){return coordinates(body,item.stateCode);})
          .catch(function(e){console.warn('[High Schools] city coordinates unavailable',e);return {};})
          .then(function(points){
            if(!valid(token))return;
            request=null;p.loading=false;
            if(context.dynasty){
              try { context.onPick(item,data,points); close(); }
              catch(e){console.warn('[HS Dynasty] selection',e);error('Could not load this state. Choose another.');}
              return;
            }
            var games=schedule(data,item,points);
            if(games.length!==10){error('Not enough distinct opponents for ten games.');return;}
            close();context.onPick(item,games);
          }).catch(function(e){if(valid(token)){request=null;p.loading=false;error('Schedule could not be generated.');console.warn('[High Schools]',e);}});
        return;
      }
      var s=current();if(!s || !s.mode){close();return;}
      if(s.pair[1-p.side].uid===item.uid){error('Select a different school.');return;}
      var pair=s.pair.slice();pair[p.side]=item;
      setPair(s,pair);close();freshRoom();return;
    }
    p.step++;p.page=0;render();
  }
  // Native button adjacent to STADIUM HOME, cloned from the original CHANGE
  // TEAM instance so the gamepad, mouse and touch follow native behavior.
  function addButton() {
    var game=root.JSON_game, rooms=game && game.GMRooms;
    if(!Array.isArray(rooms))return;
    var room=rooms.find(function(r){return r && r.pName==='rm_exhibition';});
    if(!room || !Array.isArray(room.pInstances))return;
    var id=109905, source=room.pInstances.find(function(x){return x.id===100793;});
    if(!source || room.pInstances.some(function(x){return x.id===id;}))return;
    room.pInstances.push(Object.assign({},source,{id:id,x:303,y:232,scaleX:3.4,
      pPreCreateCode:function(inst){
        var labels={highSchool:'Switch to\r\n'+(proEnabled()?'High School':'High Schools'),pro:'Switch to\r\nPro',college:'Switch to\r\n'+(proEnabled()?'College':'Colleges')};
        inst.gmltext=labels[nextMode(current(),proEnabled())];
        inst.visible=enabled() || active();inst.gmlactive=inst.visible;
        inst.gmlonClickAction=function(){
          var next=nextMode(current(),proEnabled());
          if(next==='college')toCollege();
          else if(next==='pro')startPro(inst);
          else if(enabled())open(null);
        };
      }}));
    (room.layers||[]).forEach(function(l){
      if(l.pName==='Instances' && Array.isArray(l.iinstIDs)){l.iinstIDs.push(id);l.icount=l.iinstIDs.length;}
    });
  }
  // Native exhibition draws the name at full size, with only one line.
  // For high schools draw the same uniform ticks and mirrored rating rows,
  // reserving a separate centered line for the mascot, like the team screen.
  // Both names are measured using the game's actual HD-aware font metrics.
  function fitName(text,maxWidth,measure) {
    text=cleanName(text).toUpperCase();
    var width=Number(measure(text));
    return {text:text,scale:width>0?Math.min(1,maxWidth/width):1};
  }
  function drawSetup(inst,other,s) {
    var g=root.global, master=R.master(), w=root.display_get_gui_width(), h=root.display_get_gui_height();
    var y=h*0.65, limit=w*0.44;
    root.rb_uni_draw_ticks(inst,other,100791,g.rb_uni_choices_away,master.gmlforce_uniform_sel1,21,40);
    root.rb_uni_draw_ticks(inst,other,100792,g.rb_uni_choices_home,master.gmlforce_uniform_sel2,21,38);
    function line(text,x,yy,font,max){
      root.draw_set_font(font);root.draw_set_halign(1);root.draw_set_valign(1);
      var fitted=fitName(text,max,function(str){return root.gml_Script_string_hd_width(inst,other,str);});
      if(fitted.text)root.gml_Script_draw_hd_text_transformed_color(inst,other,x,yy,fitted.text,
        fitted.scale,fitted.scale,0,16777215,16777215,16777215,16777215,1);
    }
    s.pair.forEach(function(t,i){
      var x=w*(i===0?0.24:0.76);
      line(t.name,x,y-3,g.gmlfnt_flex,limit);
      if(t.mascot)line(t.mascot,x,y+8,g.gmlfnt_small_flex,limit);
      root.draw_set_font(g.gmlfnt_small_flex);
      root.draw_set_halign(i===0?2:0);root.draw_set_valign(1);
      var kinds=i===0?['Defense','Offense']:['Offense','Defense'];
      kinds.forEach(function(kind,j){
        var yy=y+22+j*13, defense=kind==='Defense';
        root.gml_Script_draw_hd_text(inst,other,x,yy,String(root.gml_Script_s_str(inst,other,'ui_'+kind)).toUpperCase());
        root.draw_sprite_ext(inst,root.YYASSET_REF(0x01000073),(defense?inst.gmldefense:inst.gmloffense)[i],
          x+(i===0?5:-5),yy,i===0?1:-1,1,0,defense?g.gmlc_defense:g.gmlc_offense,1);
      });
    });
  }
  function installSetupDraw() {
    var name='gml_Object_obj_rm_exhibition_Draw_64', native=root[name];
    if(typeof native!=='function')return;
    var wrapped=function(inst,other){
      var s=current();
      if(!s || !s.mode || s.kind==='pro' || !enabled() || !s.pair || !inst)return native.apply(this,arguments);
      return drawSetup(inst,other,s);
    };
    root[name]=wrapped;
    var objects=root.JSON_game && root.JSON_game.GMObjects;
    if(Array.isArray(objects))objects.forEach(function(o){
      if(o && o.pName==='obj_rm_exhibition' && o.DrawGUI===native)o.DrawGUI=wrapped;
    });
  }
  // Tests can exercise data/selection without booting GameMaker.
  root.RBC27HighSchools={active:function(){return active()||!!root.RBC27HighSchoolDynasty?.live();},enabled:enabled,proEnabled:proEnabled,proSelection:proSelection,nextMode:nextMode,fieldTeam:fieldTeam,openSchool:openSchool,startCareerMatch:startCareerMatch,schedule:schedule,annualRivals:annualRivals,assignVenues:assignVenues,coordinates:coordinates,classGap:classGap,cityKey:cityKey,distanceKm:km,makeDb:makeDb,options:options,regionGroups:conferenceGroups,regularGroup:regularGroup,randomPair:randomPair,pageOf:pageOf,uniform:uniform,parseUniformOverrides:parseUniformOverrides,parseStates:parseStates,loadState:loadState,openingPair:openingPair,parseCsv:csv,shortName:tla,fitName:fitName,drawSetup:drawSetup};
  root.RBC27HighSchools.startOnlinePro=startOnlinePro;
  if(!root.JSON_game)return;
  // Preload before the first uniform lookup, including an existing dynasty save.
  if(typeof root.fetch==='function')loadUniformOverrides();
  addButton();
  installSetupDraw();
  root.addEventListener('pagehide',close);
  ['btn_click_ChangeTeamAway','btn_click_ChangeTeamHome'].forEach(function(name,side){
    R.hook(name,OWNER,function(native){return function(){
      if(active()){
        var s=current();
        if(!setupAllowed(s))toCollege();else if(s.kind==='pro')openPro(side);else open(side);
        return;
      }
      return native.apply(this,arguments);
    };});
  });
  R.hook('s_set_up_uniforms_exhibition',OWNER,function(native){return function(){
    var s=current();
    if(s && s.mode && !setupAllowed(s)){
      s.mode=false;setFixture(s.college[0],s.college[1]);
      var m=R.master();m.gmlforce_uniform_sel1=s.uniforms[0];m.gmlforce_uniform_sel2=s.uniforms[1];
    }
    prune(s);
    return native.apply(this,arguments);
  };});
  R.hook('btn_click_Exhibition_Play',OWNER,function(native){return function(){
    if(active() && !setupAllowed(current())){toCollege();return;}
    return native.apply(this,arguments);
  };});
  R.hook('window.rb_uni_find_team',OWNER,function(native){return function(inst,other,file,uid){
    if(root.RBC27H2HGameplay?.nflVenue){
      var club=root.RBC27FranchiseMatch.teamInfo(uid);
      if(club)return uniform(Object.assign({pro:true},club));
    }
    var s=current(), record=s && s.mode && s.maps[Number(uid)];
    var school=root.RBC27HighSchoolDynasty?.team(uid);
    if(school)return uniform(school);
    return record?uniform(record.team):native.apply(this,arguments);
  };});
})(typeof window!=='undefined'?window:null);
