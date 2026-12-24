/*
 * RBC27 career: plain rules for senior-year recruitment (no game calls;
 * tests/career-senior.test.cjs). career-recruit.js draws the SENIOR YEAR and
 * OFFICIAL VISIT pages and feeds these the game's numbers.
 *
 * New careers begin with no interested schools; every completed week discovers
 * 2-3 unique colleges with division and geography weighted by prospect stars.
 * Every week is a high school game you play (career-start.js grades it the
 * same way as the opener) or SIM (simulated around your level). Each game's
 * grade moves your season grade (an average where later games count more, so
 * a bad opener can be played off), so your stars can rise or fall, and moves
 * every school's interest. A school offers once its interest reaches crSrOfferAt,
 * unless it is more than crSrReach stars above you (then only a huge
 * interest, crSrReachAt, gets an offer: the "wowza" offer). Each week one
 * school sends a coach to your game; a big night there counts double.
 * You get crSrVisits official visits, one a week; a visit shows the pitch
 * against what you want (four priorities in your own order) and adds
 * interest by how well it matches. Signing Day comes after week crSrWeeks:
 * pick one of your offers.
 */
(function (root) {
  'use strict';

  var WANTS = ['PLAYING TIME', 'NIL', 'PRESTIGE', 'STABLE COACH'];
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function num(v, d) { v = Number(v); return Number.isFinite(v) ? v : d; }
  function gauss(rnd) { return (rnd() + rnd() + rnd() - 1.5) * 2; } // about -3..3, sd 1

  // Regional recruiting uses the school's state and neighboring states,
  // rather than assuming every college has coordinates. No network requests.
  var ADJ={AL:'FL GA MS TN',AK:'',AZ:'CA CO NM NV UT',AR:'LA MS MO OK TN TX',CA:'AZ NV OR',CO:'AZ KS NE NM OK UT WY',CT:'MA NY RI',DE:'MD NJ PA',FL:'AL GA',GA:'AL FL NC SC TN',HI:'',ID:'MT NV OR UT WA WY',IL:'IA IN KY MO WI',IN:'IL KY MI OH',IA:'IL MN MO NE SD WI',KS:'CO MO NE OK',KY:'IL IN MO OH TN VA WV',LA:'AR MS TX',ME:'NH',MD:'DE PA VA WV DC',MA:'CT NH NY RI VT',MI:'IN OH WI',MN:'IA ND SD WI',MS:'AL AR LA TN',MO:'AR IA IL KS KY NE OK TN',MT:'ID ND SD WY',NE:'CO IA KS MO SD WY',NV:'AZ CA ID OR UT',NH:'MA ME VT',NJ:'DE NY PA',NM:'AZ CO OK TX UT',NY:'CT MA NJ PA VT',NC:'GA SC TN VA',ND:'MN MT SD',OH:'IN KY MI PA WV',OK:'AR CO KS MO NM TX',OR:'CA ID NV WA',PA:'DE MD NJ NY OH WV',RI:'CT MA',SC:'GA NC',SD:'IA MN MT ND NE WY',TN:'AL AR GA KY MO MS NC VA',TX:'AR LA NM OK',UT:'AZ CO ID NM NV WY',VT:'MA NH NY',VA:'KY MD NC TN WV DC',WA:'ID OR',WV:'KY MD OH PA VA',WI:'IA IL MI MN',WY:'CO ID MT NE SD UT',DC:'MD VA'};
  function localChance(stars) { return [0, .90, .75, .60, .35, .15][clamp(Math.round(stars),1,5)]; }
  // Level weights are per draw, not per school, so the number of teams in
  // a division cannot drown out a recruit's natural level.
  var LEVELS=[[0,0,0],[82,17,1],[40,53,7],[8,40,52],[1,12,87],[0,2,98]];
  function division(sc) {return sc.level===0?0:sc.level===1?1:2;}
  function local(sc,state) {
    return !!(state && sc.state && (sc.state===state || (ADJ[state]||'').split(' ').includes(sc.state)));
  }
  function weighted(rows,weight,rnd) {
    var total=rows.reduce(function(n,r){return n+weight(r);},0);
    if(!total)return null;
    var x=rnd()*total;
    for(var i=0;i<rows.length;i++){x-=weight(rows[i]);if(x<0)return rows[i];}
    return rows[rows.length-1];
  }
  function rowFor(sc,my,rnd) {
    var st=num(sc.stars,2.5);
    return {uid:sc.uid,name:sc.name,stars:st,qb:num(sc.qb,2.5),depth:sc.depth,tenure:num(sc.tenure,3),level:sc.level,state:sc.state||'',fav:!!sc.fav,
      interest:Math.round(clamp(50+18*(my-st)+(rnd()*20-10)+(sc.fav?10:0),5,90)),offer:0,visited:0};
  }
  function discover(st,rnd) {
    if(!Array.isArray(st.pool))return [];
    var seen=new Set(st.rows.map(function(r){return r.uid;})), fresh=[], n=2+Math.floor(rnd()*2);
    var stars=clamp(Math.round(st.stars),1,5), levels=LEVELS[stars], state=st.homeState;
    for(var i=0;i<n;i++){
      var all=st.pool.filter(function(r){return !seen.has(r.uid);});
      if(!all.length)break;
      var buckets=[0,1,2].filter(function(d){return all.some(function(r){return division(r)===d;});});
      var tier=weighted(buckets,function(d){return levels[d];},rnd);
      if(tier===null)tier=buckets[Math.floor(rnd()*buckets.length)];
      var eligible=all.filter(function(r){return division(r)===tier;});
      var wantsLocal=rnd()<localChance(stars);
      var regional=eligible.filter(function(r){return local(r,state)===wantsLocal;});
      if(regional.length)eligible=regional;
      // Programs around your level dominate, without excluding all reach
      // or safety schools. Same-state schools get a modest local preference.
      var school=weighted(eligible,function(r){
        return Math.max(.04,Math.exp(-Math.abs(r.stars-stars)*1.7))*(wantsLocal&&r.state===state?2:1);
      },rnd);
      if(!school)break;
      seen.add(school.uid);st.rows.push(rowFor(school,stars,rnd));fresh.push(school.name);
    }
    return fresh;
  }

  // input = {grade, bonus (week 1's win bonus in grade), stars, prior, schools: [{uid, name, stars, qb, tenure, fav}]}.
  // No grade: the season hasn't started (week 0), and schools go on your
  // projection (prior, a grade) until you have played.
  function start(input, k, rnd) {
    rnd = rnd || Math.random;
    var my = num(input.stars, 3), wants = WANTS.slice();
    for (var i = wants.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), t = wants[i]; wants[i] = wants[j]; wants[j] = t; }
    var rows = input.discover ? [] : (input.schools || []).map(function(sc){return rowFor(sc,my,rnd);}).sort(function(a,b){return b.stars-a.stars;});
    // grades = game grades (win +2, as career-start grades week 1); perf = the
    // same without the win bonus, which the simulated games are centred on
    // (centring on grades would feed the bonus back in and inflate a season).
    var played = input.grade != null && Number.isFinite(Number(input.grade)), g0 = num(input.grade, 8);
    var st = {week: played ? 1 : 0, grades: played ? [g0] : [], perf: played ? [Math.max(0, g0 - num(input.bonus, 0))] : [],
      prior: num(input.prior, 7), stars: my, rows: rows, wants: wants, visitsLeft: k.crSrVisits, visitWeek: -1,
      games: [], news: []};
    if(input.discover){st.pool=(input.schools||[]).slice();st.homeState=input.homeState||'';}
    if(input.position){st.position=position(input.position);st.ability=clamp(my,1,5);}
    offers(st, k);
    return st;
  }
  // Later games count more (weight 1, 1.5, 2, ...), so a dud in week 1 can be
  // played off and a strong finish moves your stock.
  function seasonGrade(st) {
    var sum = 0, w = 0;
    st.grades.forEach(function (g, i) { var x = 1 + 0.5 * i; sum += g * x; w += x; });
    return w ? sum / w : num(st.prior, 0);
  }
  function offers(st, k) {
    var fresh = [];
    st.rows.forEach(function (r) {
      if (r.offer) return;
      var reach = r.stars - st.stars > k.crSrReach;
      if (r.interest >= (reach ? k.crSrReachAt : k.crSrOfferAt)) { r.offer = Math.max(1,st.week); fresh.push(r.name); }
    });
    return fresh;
  }
  // Shared position rules for live stat lines and simulated games. Native
  // player maps use stat_complete/yards/touchdowns for receiving and stat_int
  // for defensive picks. Do not confuse receiver stats with QB passing.
  var POSITIONS=['QB','RB','WR','TE','OL','DL','LB','DB','S','K'];
  var POS_ID={QB:1,RB:2,WR:4,TE:3,OL:5,DL:6,LB:7,DB:8,S:9,K:10};
  function position(p){return POSITIONS.includes(p)?p:'QB';}
  function depthAt(roster, pos) {
    if (!Array.isArray(roster) || !roster.length) return null;
    var aliases = {OL:['OL','OG','C','OT'], DL:['DL','DT','DE'], LB:['LB','OLB','MLB','ILB'], DB:['DB','CB'], S:['S','FS','SS']};
    var roles = aliases[position(pos)] || [position(pos)];
    var strongest = null, players = [];
    roster.forEach(function (p) {
      if (!p || !roles.includes(p.pos)) return;
      players.push({stars:num(p.stars,0), year:num(p.age,0), className:String(p.className||p.year||'')});
      if (!strongest || num(p.stars, 0) > num(strongest.stars, 0)) strongest = p;
    });
    players.sort(function(a,b){return b.stars-a.stars;});
    return {count:players.length, players:players, stars:strongest ? num(strongest.stars, 0) : 0,
      name: strongest ? String(strongest.name || [strongest.fname, strongest.lname].filter(Boolean).join(' ')) : ''};
  }
  function isDefense(p){return ['DL','LB','DB','S'].includes(position(p));}
  function statLine(pos,get){
    pos=position(pos);
    function n(k){return Math.max(0,Math.round(num(get('stat_'+k),0)));}
    var line={position:pos};
    if(pos==='QB')Object.assign(line,{comp:n('complete'),att:n('attempts'),yds:n('yards'),td:n('touchdowns'),int:n('int'),rushYds:n('rush_yards'),rushTd:n('rush_touchdowns'),sacks:n('sacks'),fumbles:n('fumbles'),compPct:n('attempts')?100*n('complete')/n('attempts'):0});
    else if(pos==='K')Object.assign(line,{fg:n('complete'),fga:n('attempts'),xp:n('complete_XP'),xpa:n('attempts_XP'),longest:n('longest')});
    else if(pos==='OL')line.blocks=n('tackles');
    else if(pos==='RB')Object.assign(line,{carries:n('rush_attempts'),rushYds:n('rush_yards'),rushTd:n('rush_touchdowns'),rec:n('attempts'),yds:n('yards'),td:n('touchdowns'),fumbles:n('fumbles')});
    else if(isDefense(pos))Object.assign(line,{tackles:n('tackles'),sacks:n('sacks'),int:n('int'),fumbles:n('fumbles'),returnYds:n('return_yards'),returnTd:n('return_tds'),pbu:n('career_pbu'),tdAllowed:n('career_td_allowed')});
    else Object.assign(line,{rec:n('attempts'),targets:Math.max(n('attempts'),n('career_targets')),yac:n('career_yac'),yds:n('yards'),td:n('touchdowns'),fumbles:n('fumbles')});
    return line;
  }
  function performance(line){
    var p=position(line.position),v=function(k){return Math.max(0,num(line[k],0));};
    var grade;
    // Center a solid game near 9, no team-win bonus in individual ability.
    if(p==='QB')grade=2+v('yds')/42+v('td')*1.7+v('rushYds')/32+v('rushTd')*2-v('int')*2-v('sacks')*.35-v('fumbles')*2;
    else if(p==='K')grade=6+v('fg')*1.8+v('xp')*.6+v('longest')/60-(v('fga')-v('fg'))*2-(v('xpa')-v('xp'))*3;
    else if(p==='OL')grade=3+v('blocks')*.85;
    else if(p==='RB')grade=2+v('rushYds')/16+v('yds')/24+(v('rushTd')+v('td'))*2-v('fumbles')*2;
    else if(p==='DL')grade=2+v('tackles')*1.1+v('sacks')*3+v('fumbles')*2;
    else if(p==='WR')grade=2+v('rec')*.55+v('yds')/23+v('td')*2.3-v('fumbles')*2.5;
    else if(p==='TE')grade=2+v('rec')*.8+v('yds')/20+v('td')*2.5-v('fumbles')*2.5;
    else if(p==='LB')grade=2+v('tackles')*.9+v('sacks')*2.8+v('int')*3.8+v('fumbles')*2;
    else grade=2+v('tackles')*(p==='S'?1.15:1.35)+v('int')*4.5+v('sacks')*2.2+v('fumbles')*2+v('returnTd')*2;
    if(p==='QB'&&v('att')>=5)grade+=(100*v('comp')/v('att')-60)/18;
    if(p==='WR'||p==='TE'){
      if(v('targets')>=3)grade+=(v('rec')/v('targets')-.6)*3;
      grade+=v('yac')/35;
    }
    if(isDefense(p))grade+=v('pbu')*1.5-v('tdAllowed')*2.5;
    return clamp(grade,0,18);
  }
  // Ability is continuous, separate from the integer recruiting display.
  // Excellent performances develop the player; a bad outing only removes
  // a small fraction of a star. One outlier cannot instantly gain/lose stars.
  function develop(ability,grade){
    var a=clamp(num(ability,3),1,5);
    var delta=grade>=9?Math.min(.24,(grade-9)*.035):Math.max(-.07,(grade-9)*.012);
    return clamp(a+delta,1,5);
  }
  function simulateLine(pos,ability,rnd){
    pos=position(pos);rnd=rnd||Math.random;
    var a=clamp(num(ability,3),1,5);
    function roll(base,scale){return Math.max(0,Math.round(base+gauss(rnd)*scale));}
    function count(n,p){var x=0;for(var i=0;i<n;i++)if(rnd()<p)x++;return x;}
    var line={position:pos};
    if(pos==='QB'){
      var att=roll(24+1.8*a,4),comp=count(att,.43+.065*a);
      Object.assign(line,{att:att,comp:comp,yds:comp?roll(comp*(8.5+a*.85),22):0,td:count(comp,.055+.014*a),int:count(att,.065-.009*a),rushYds:roll(5+a*4,12),rushTd:count(2,.05+.02*a),sacks:count(4,.45-.055*a),fumbles:count(2,.07)});
    }else if(pos==='K'){
      line.fga=roll(2,1);line.xpa=roll(3,1);
      line.fg=count(line.fga,.42+.1*a);line.xp=count(line.xpa,.79+.04*a);
      line.longest=line.fg?clamp(roll(31+3*a,6),18,65):0;
    }else if(pos==='OL'){
      line.blocks=count(14,.23+.1*a);
    }else if(pos==='RB'){
      line.carries=roll(9+a*2,3);line.rec=count(5,.25+a*.08);
      line.rushYds=roll(line.carries*(2.9+a*.55),15);line.yds=roll(line.rec*(4+a),line.rec);
      line.rushTd=count(line.carries,.02+a*.012);line.td=count(line.rec,.05);line.fumbles=count(line.carries,.01);
    }else if(!isDefense(pos)){
      var targets=roll((pos==='WR'?4:3)+a*.85,2),rec=count(targets,.45+.07*a);
      Object.assign(line,{targets:targets,rec:rec,yds:rec?roll(rec*(pos==='WR'?10+a:7+a),10):0,td:count(rec,.09+.016*a),fumbles:count(rec,.025)});
    }else{
      var opportunities=roll((pos==='LB'?7:pos==='S'?5:4)+a,2);
      Object.assign(line,{tackles:count(opportunities,.40+.075*a),sacks:count(pos==='LB'?4:1,.035+.027*a),int:count(pos==='DB'?5:pos==='S'?4:2,.025+.025*a),fumbles:count(2,.025+.012*a),returnYds:0,returnTd:0});
      if(pos==='DL'){line.sacks=count(5,.09+.035*a);line.int=0;}
      if(line.int){line.returnYds=roll(line.int*12,8);line.returnTd=count(line.int,.045);}
    }
    if(pos==='QB')line.compPct=line.att?100*line.comp/line.att:0;
    else if(isDefense(pos)){line.pbu=count(pos==='LB'?3:5,.08+.05*a);line.tdAllowed=count(2,.21-.025*a);}
    else if(pos==='WR'||pos==='TE')line.yac=Math.min(line.yds,roll(line.rec*(2+a*.65),4));
    line.g=performance(line);
    return line;
  }
  function lineText(g){
    if(!g)return '';
    var p=position(g.position);
    if(p==='QB')return (g.comp||0)+'/'+(g.att||0)+' '+(g.yds||0)+' YDS '+(g.td||0)+' TD'+(g.int?' '+g.int+' INT':'');
    if(p==='K')return (g.fg||0)+'/'+(g.fga||0)+' FG '+(g.xp||0)+'/'+(g.xpa||0)+' XP';
    if(p==='OL')return (g.blocks||0)+' BLOCKS';
    if(p==='RB')return (g.carries||0)+' CAR '+(g.rushYds||0)+' YDS '+(g.rushTd||0)+' TD';
    if(isDefense(p))return (g.tackles||0)+' TKL '+(g.sacks||0)+' SACK '+(g.int||0)+' INT';
    return (g.rec||0)+' REC '+(g.yds||0)+' YDS '+(g.td||0)+' TD';
  }
  function totals(games,pos){
    var keys=pos==='QB'?['comp','att','yds','td','int','rushYds','rushTd','sacks','fumbles']:isDefense(pos)?['tackles','sacks','int','fumbles','returnYds','returnTd','pbu','tdAllowed']:['rec','targets','yds','td','fumbles','yac'];
    if(pos==='K')keys=['fg','fga','xp','xpa'];
    if(pos==='OL')keys=['blocks'];
    if(pos==='RB')keys=['carries','rushYds','rushTd','rec','yds','td','fumbles'];
    var out={position:position(pos)};
    keys.forEach(function(k){out[k]=(games||[]).reduce(function(n,g){return n+num(g[k],0);},0);});
    if(pos==='QB')out.compPct=out.att?100*out.comp/out.att:0;
    return out;
  }
  // A simulated high school game around your season grade.
  function simGame(st, rnd) {
    if(st.position){
      var line=simulateLine(st.position,st.ability,rnd);
      var win=rnd()<clamp(.35+line.g*.035,.15,.85);
      var us=win?21+Math.floor(rnd()*28):7+Math.floor(rnd()*17);
      var them=win?Math.floor(rnd()*Math.max(7,us-3)):us+3+Math.floor(rnd()*17);
      return Object.assign(line,{win:win,us:us,them:them});
    }
    var perf = st.perf || st.grades, base = perf.length ? perf.reduce(function (a, b) { return a + b; }, 0) / perf.length : num(st.prior, 7);
    var g = clamp(base + gauss(rnd) * 2.2, 0, 18);
    var att = 20 + Math.floor(rnd() * 13), comp = Math.round(att * clamp(0.5 + g * 0.022, 0.4, 0.85));
    var win = rnd() < clamp(0.4 + g * 0.03, 0.15, 0.9);
    var us = win ? 21 + Math.floor(rnd() * 28) : 7 + Math.floor(rnd() * 17), them = win ? Math.floor(rnd() * Math.max(7, us - 3)) : us + 3 + Math.floor(rnd() * 17);
    return {g: g, win: win, us: us, them: them, comp: comp, att: att, yds: Math.round(110 + g * 17 + rnd() * 40),
      td: Math.max(0, Math.round(g / 4 + rnd() - 0.3)), int: Math.max(0, Math.round(2.2 - g / 6 + rnd() - 0.5))};
  }
  // Next week: the game you played (played = {g: rating, win, us, them, comp,
  // att, yds, td, int}) or a simulated one; move interest, hand out offers.
  // starsOf(grade) -> 1..5. Returns the week's report.
  function week(st, k, starsOf, rnd, played) {
    rnd = rnd || Math.random;
    st.week += 1;
    var game = played ? Object.assign({played: true}, played, {g: clamp(num(played.g, 0), 0, 18)}) : simGame(st, rnd);
    st.grades.push(game.g + (game.win ? 2 : 0));
    if (st.perf) st.perf.push(game.g);
    st.games.push(game);
    var before = st.stars;
    if(st.position){
      st.ability=develop(st.ability,game.g);st.stars=clamp(Math.round(st.ability),1,5);
    }else st.stars = starsOf(seasonGrade(st));
    var push = (game.g + (game.win ? 2 : 0) - 9) * k.crSrPerGrade;
    var pool = st.rows.filter(function (r) { return !r.offer || rnd() < 0.5; });
    var scout = pool.length ? pool[Math.floor(rnd() * pool.length)] : null;
    st.rows.forEach(function (r) {
      var d = push + (st.stars - before) * 8 + (rnd() * 6 - 3);
      if (r === scout) d += push;
      r.interest = Math.round(clamp(r.interest + d, 0, 100));
    });
    var discovered = discover(st,rnd);
    var fresh = offers(st, k), walk = walkOns(st, k);
    return {game: game, scout: scout ? scout.name : '', discovered: discovered, fresh: fresh.concat(walk), walkOn: walk.length > 0, starsWas: before, stars: st.stars};
  }
  function signingDay(st, k) { return st.week >= k.crSrWeeks; }
  // A verbal commitment is stored separately from signing. It does not
  // consume a week or end recruitment. The player can change commitments
  // until the final signing, and the final grade/NIL are evaluated then.
  function committed(st) {
    return st.rows.find(function(r){return r.uid===st.committedUid&&r.offer;})||null;
  }
  function commit(st,uid) {
    var row=st.rows.find(function(r){return r.uid===uid&&r.offer;});
    if(!row)return null;
    st.committedUid=row.uid;
    st.committedWeek=st.week;
    return row;
  }
  function canSign(st,k) {return signingDay(st,k)&&!!committed(st);}

  // Signing Day and nobody offered: the two smallest programs on your board
  // offer a preferred walk-on spot, so a bad season is a harder road, never
  // the end of the career.
  function walkOns(st, k) {
    if (!signingDay(st, k) || st.rows.some(function (r) { return r.offer; })) return [];
    var fresh = st.rows.slice().sort(function (a, b) { return a.stars - b.stars; }).slice(0, 2);
    fresh.forEach(function (r) { r.offer = st.week || 1; r.walkOn = true; });
    return fresh.map(function (r) { return r.name; });
  }

  // ---- Official visits ------------------------------------------------------
  // The pitch, each 1-5 stars: playing time (you vs their best QB), NIL, prestige, coach stability.
  function nil(row, st, k) { return Math.round(k.crSrNil * row.stars * (0.5 + st.stars / 5) / 50) * 50; }
  // Freeze the school's offer at signing. Its roster and your grade may
  // still change before opening day, so projected starts are estimates.
  function projection(row,st,k) {
    var pos=position(st.position), depth=row.depth, slots=root.RBC27CareerBattle?.starters[pos]||1;
    var mine=num(st.ability,st.stars), players=depth?.players||[];
    var lead=players[0], cls=lead?.className || (lead?.year>=18 ? ['FR','SO','JR','SR'][clamp(lead.year-18,0,3)] : '');
    var ahead=players.filter(function(p){return p.stars>mine;}).length;
    var rank=!depth ? null : 1+(players.length?ahead:Number(depth.stars>mine));
    var fit=clamp(Math.round(75+(mine-row.stars)*6+((Number(row.uid)||0)+POS_ID[pos]*7)%19-9),35,99);
    var role=!rank?'UNSCOUTED':rank<=slots?'STARTER':rank===slots+1?'ROTATION':'RESERVE';
    var eta=!rank?'TBD':rank<=slots?'YEAR 1':cls==='SR'||rank===slots+1?'YEAR 2':'YEAR 3+';
    var pledge=row.walkOn?'OPEN TRYOUT':role==='STARTER'?'STARTING CHANCE':
      role==='ROTATION'?'IMMEDIATE ROTATION':'POSITION BATTLE';
    return {uid:row.uid,position:pos,rank:rank,fit:fit,role:role,eta:eta,pledge:pledge,
      veteran:depth?.name||'',className:cls,ovr:depth?.stars?Math.min(99,Math.round(depth.stars*20)):0,
      tenure:row.tenure,nil:row.walkOn?0:nil(row,st,k)};
  }
  function pitch(row, st, k) {
    var pos = position(st.position), depth = row.depth;
    var rival = depth?.stars ?? (pos === 'QB' ? row.qb : null);
    var gap = rival == null ? 0 : st.stars - rival;
    var projection = rival == null ? 'DEPTH UNKNOWN' : depth?.count === 0 ? 'OPEN DEPTH CHART' :
      gap >= 0.5 ? pos + '1 IS YOURS TO WIN' : gap > -0.5 ? 'OPEN COMPETITION' : 'SIT BEHIND A STAR';
    return {
      'PLAYING TIME': {stars: clamp(Math.round(3 + gap * 1.5), 1, 5), line: projection},
      NIL: {stars: clamp(Math.round(nil(row, st, k) / k.crSrNil), 1, 5), line: '$' + nil(row, st, k).toLocaleString('en-US') + ' / WK'},
      PRESTIGE: {stars: clamp(Math.round(row.stars), 1, 5), line: row.stars >= 4.5 ? 'NATIONAL POWER' : row.stars >= 3.5 ? 'CONFERENCE CONTENDER' : row.stars >= 2.5 ? 'BOWL TEAM' : 'BUILDING'},
      'STABLE COACH': {stars: clamp(row.tenure >= 6 ? 5 : row.tenure >= 4 ? 4 : row.tenure >= 2 ? 3 : 2, 1, 5), line: row.tenure <= 1 ? 'NEW COACH' : 'COACH YEAR ' + row.tenure}
    };
  }
  function match(starsN) { return starsN >= 4 ? 'MATCH' : starsN >= 3 ? 'GOOD' : starsN >= 2 ? 'OK' : 'RISK'; }
  // One visit a week, crSrVisits in all. Returns {gain, pitch, best} or null.
  function visit(st, uid, k) {
    if (st.visitsLeft <= 0 || st.visitWeek === st.week) return null;
    var row = st.rows.filter(function (r) { return r.uid === uid; })[0];
    if (!row) return null;
    var p = pitch(row, st, k);
    // Your top priority counts most (4, 3, 2, 1).
    var score = 0;
    st.wants.forEach(function (w, i) { score += (4 - i) * (p[w].stars - 3); });
    var gain = Math.round(clamp(k.crSrVisitBase + score, 0, 30));
    var was = row.interest;
    row.interest = Math.min(100, row.interest + gain);
    row.visited = st.week + 1; // the week you went, counted from 1 (0 = never)
    st.visitsLeft -= 1; st.visitWeek = st.week;
    var fresh = offers(st, k);
    return {was: was, now: row.interest, pitch: p, fresh: fresh, best: st.wants.filter(function (w) { return p[w].stars >= 4; })[0] || ''};
  }

  var api = {WANTS: WANTS, start: start, week: week, simGame: simGame, seasonGrade: seasonGrade, signingDay: signingDay, walkOns: walkOns,
    projection:projection, pitch: pitch, match: match, visit: visit, nil: nil, discover:discover, localChance:localChance, committed:committed, commit:commit, canSign:canSign,
    positions:POSITIONS.slice(),positionId:function(p){return POS_ID[position(p)];},depthAt:depthAt,isDefense:isDefense,statLine:statLine,performance:performance,develop:develop,simulateLine:simulateLine,lineText:lineText,totals:totals};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root && !root.RBC27CareerSenior) root.RBC27CareerSenior = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null));
