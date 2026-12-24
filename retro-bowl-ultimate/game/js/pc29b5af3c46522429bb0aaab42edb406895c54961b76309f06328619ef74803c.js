/* RBC27 playoff format: the one owner of the dynasty playoff field and
 * bracket (4, 8, 12 or 24 teams). The rules are in playoff-core.js; this
 * file applies them to the game.
 *
 *   RBC27Playoffs.size()       the size you picked (Options, GAMEPLAY page)
 *   RBC27Playoffs.built()      the size this season's bracket was built with
 *   RBC27Playoffs.cycle()      pick the next size (4 -> 8 -> 12 -> 24 -> 4)
 *   RBC27Playoffs.label()      button text ('24 TEAMS')
 *   RBC27Playoffs.name()       button label ('PLAYOFF', or 'PLAYOFF\n NEXT YEAR'
 *                              once the change waits for next season)
 *
 * How the game builds the playoff: every bowl and round is a competition
 * in html5game/v2/Competitions_CO.txt. At the start of each season the
 * schedule builder turns each active competition into a fixture whose
 * teams are tags (tm:majpool_c:5 = seed 5, tm:c_win:3100 = winner of
 * competition 3100); the engine fills them in from the seed week on.
 * This file owns:
 *   s_reset_competitions_and_subdivisions_pools_and_rankings
 *        runs right before the builder: switch the round competitions on
 *        or off and rewire which seed or winner feeds each bowl
 *   s_schedule_generation   notes which size this season was built with
 *   s_cfp12_get_seed        the field and seeds (a seed tag asks it); the
 *        compiled 12-team rule is used as is for 12
 * Changing the size before the conference title games rebuilds this
 * season's playoff fixtures straight away; later, it starts next season.
 * Saved per save file as save fields (dynasty/save-fields.js):
 * rb_playoff_size and rb_playoff_built. Saves made before this load as 12.
 * New feature, behind the playoffFormat debug toggle: off = 12 teams and
 * no button. A save that was built with another size keeps that season's
 * seeding either way, so its bracket can still finish.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27Playoffs) return;
  var RBC27 = root.RBC27, OWNER = 'dynasty/playoff-format';
  var Core = root.RBC27PlayoffCore;
  if (!Core) { console.warn('[RBC27 playoffs] playoff-core.js missing'); return; }

  RBC27.knobs('Dynasty: new screens (test)', [
    {key: 'playoffFormat', label: 'Playoff size option (4/8/12/24)', toggle: true, on: true, fixed: true}
  ]);
  RBC27.feature({id: 'playoffFormat', area: 'dynasty', name: 'Playoff size option', default: true, online: 'off'});

  // One native championship per classification. Use distinct match IDs
  // across all brackets because the engine resolves m_win globally.
  // New California saves use multiple section titles followed by regional
  // bowls and state finals. Legacy saves retain their original fixture IDs.
  function californiaPlayoffs(meta,plan){
    const rounds=[],titles=[],covered=new Set(plan.sections.map(s=>s.tier));
    let next=100;
    const addTitle=(uid,name,scheme,tier,size,time,seed)=>titles.push({uid,name,scheme,type:'ch',time,seed_time:seed,cat:'f',state:'CA',
      history_rec:'h_champ',victory_show:'v_gold',pool_cfg:'tier:'+tier+'; num:'+size+'; tm:rank_fill; sort:rank;'});
    const addGame=(scheme,week,a,b,final)=>{const mid=++next;rounds.push({scheme,type:'gm',awd:'',mid,time:week,cat:final?'f':'po',
      src1:b,src2:a,show:'std',notify:final?'cv_wl':'cv_r',reputation:'',history_rec:final?'h_champ':'h_round',
      victory_show:final?'v_gold':'none',reward:'none'});return mid;};
    const win=mid=>'tm:m_win:'+mid,pool=i=>'tm:pool:'+i;
    const seedBracket=(scheme,size,last,final=true)=>{
      const tree=HS.bracket([size]),mids=new Map(),depth=Math.max(...tree.games.map(g=>g.round));
      const src=x=>x.winner?win(mids.get(x.winner)):pool(x.seed);
      for(const g of tree.games)mids.set(g.id,addGame(scheme,last-depth+g.round,src(g.a),src(g.b),final&&g.id===tree.champion.winner));
      return mids.get(tree.champion.winner);
    };
    for(const s of plan.sections){
      const scheme='hs_ca_'+s.uid,depth=Math.ceil(Math.log2(s.size));
      const last=s.kind==='ncs-open'?13:14,extra=s.kind==='ncs-d1'?1:0;
      addTitle(s.uid,s.name,scheme,s.tier,s.size+extra,last-depth+1-extra,11);
      const mid=seedBracket(scheme,s.size,last-extra,!extra);
      if(extra)addGame(scheme,14,win(mid),pool(s.size+1),true);
    }
    // Non-CIF associations continue to have their own championships and
    // cannot enter the CIF state bowls.
    meta.classes.forEach((cls,i)=>{
      if(covered.has(i+1)||cls.count<2)return;
      let size=2;while(size<16&&size*2<=cls.count)size*=2;
      const scheme='hs_ca_other_'+(i+1);
      addTitle(10000+i+1,cls.name+' Championship',scheme,i+1,size,15-Math.log2(size),11);
      seedBracket(scheme,size,14);
    });
    for(const b of plan.bowls){
      const scheme='hs_ca_'+b.uid;
      addTitle(b.uid,b.name,scheme,plan.sections[0].tier,b.open?2:4,b.open?16:15,15);
      if(b.open)addGame(scheme,16,pool(1),pool(2),true);
      else{
        const n=addGame(scheme,15,pool(1),pool(2),false),s=addGame(scheme,15,pool(3),pool(4),false);
        addGame(scheme,16,win(n),win(s),true);
      }
    }
    return {rounds,titles};
  }
  function schoolPlayoffs(meta) {
    const ca=root.RBC27HighSchoolPlayoffCore?.californiaPlan(meta);
    if(ca)return californiaPlayoffs(meta,ca);
    var rounds=[],titles=[],next=100,sectionFinals=new Map();
    var bowls=root.RBC27HighSchoolPlayoffCore?.californiaBowls(meta)||[];
    var bowlTiers=new Set(bowls.flatMap(b=>b.north.concat(b.south)));
    meta.classes.forEach(function(cls,i){
      if(cls.count<2)return;
      var tier=i+1,scheme='hs_'+tier;
      var dual=root.RBC27HighSchoolPlayoffCore?.texasDualPlan(meta,tier);
      if(dual){
        var tree=root.RBC27HighSchoolPlayoffCore.fixedSlots(dual.slots);
        var last=root.RBC27HighSchoolPlayoffCore.formatFinalWeek(meta);
        for(let div=0;div<2;div++){
          const cid=(div===0?10000:30000)+tier,sch='hs_tx6_'+tier+'_'+div;
          titles.push({uid:cid,name:'6A Division '+(div===0?'I':'II')+' State Championship',type:'ch',time:last-5,
            seed_time:11,scheme:sch,cat:'f',state:meta.state,history_rec:'h_champ',victory_show:'v_gold',
            pool_cfg:'tier:'+tier+'; num:64; tm:rank_fill; sort:rank;'});
          const mids=new Map(tree.games.map(g=>[g.id,++next]));
          const src=x=>x.winner?'tm:m_win:'+mids.get(x.winner):'tm:pool:'+x.team;
          for(const g of tree.games){
            const final=g.id===tree.champion.winner;
            rounds.push({scheme:sch,type:'gm',awd:'',mid:mids.get(g.id),time:last-6+g.round,cat:final?'f':'po',
              src1:src(g.b),src2:src(g.a),show:'std',notify:final?'cv_wl':'cv_r',reputation:'',
              history_rec:final?'h_champ':'h_round',victory_show:final?'v_gold':'none',reward:'none'});
          }
        }
        return;
      }
      var fmt=root.RBC27HighSchoolPlayoffCore?.formatPlan(meta,tier);
      var plan=fmt?(fmt.kind==='seeded'?fmt:null):root.RBC27HighSchoolPlayoffCore?.ncDynastyPlan(meta,tier);
      var ms=fmt?.ms||(!fmt&&root.RBC27HighSchoolPlayoffCore?.msDynastyPlan(meta,tier));
      var ga=!fmt&&root.RBC27HighSchoolPlayoffCore?.gaDynastyPlan(meta,tier);
      if(ga)plan=ga;
      var size=2;
      while(size<16 && size*2<=cls.count)size*=2;
      var finalWeek=root.RBC27HighSchoolPlayoffCore?.formatFinalWeek(meta)||(meta.state==='NC'&&meta.playoffVersion===1?16:(meta.state==='MS'&&meta.msPlayoffVersion===1||meta.state==='GA'&&meta.gaPlayoffVersion===1)?15:14);
      if(bowlTiers.has(tier))finalWeek=14;
      var first=finalWeek+1-Math.log2(size);
      if(plan){
        size=plan.size;
        var tree=plan.grouped?root.RBC27HighSchoolPlayoffCore.groupBracket(plan.fields):root.RBC27HighSchoolPlayoffCore.bracket(plan.fields);
        var maxRound=Math.max(...tree.games.map(g=>g.round));
        first=finalWeek+1-maxRound;
      }
      var fixedPlan=fmt?.kind==='fixed'?fmt:ms;
      if(fixedPlan){
        size=fixedPlan.size;
        first=finalWeek+1-fixedPlan.rounds;
      }
      titles.push({uid:10000+tier,name:cls.name+(fmt?.rule.mode==='section-only'?' Championship':' State Championship'),type:'ch',time:first,
        seed_time:11,scheme:scheme,cat:'f',state:meta.state,history_rec:'h_champ',victory_show:'v_gold',
        pool_cfg:'tier:'+tier+'; num:'+size+'; tm:rank_fill; sort:rank;'});
      if(fixedPlan){
        var fixed=root.RBC27HighSchoolPlayoffCore.fixedSlots(fixedPlan.slots);
        var msMids=new Map(fixed.games.map(g=>[g.id,++next]));
        var src=x=>x.winner?'tm:m_win:'+msMids.get(x.winner):'tm:pool:'+x.team;
        for(var g of fixed.games){
          var final=g.id===fixed.champion.winner;
          rounds.push({scheme:scheme,type:'gm',awd:'',mid:msMids.get(g.id),time:first+g.round-1,cat:final?'f':'po',
            src1:src(g.b),src2:src(g.a),show:'std',notify:final?'cv_wl':'cv_r',
            reputation:'',history_rec:final?'h_champ':'h_round',victory_show:final?'v_gold':'none',reward:'none'});
        }
        return;
      }
      if(plan){
        var mids=new Map(tree.games.map(g=>[g.id,++next]));
        if(bowlTiers.has(tier))sectionFinals.set(tier,mids.get(tree.champion.winner));
        var source=x=>x.winner?'tm:m_win:'+mids.get(x.winner):'tm:pool:'+(x.seed+plan.fields.slice(0,x.side).reduce((a,b)=>a+b,0));
        for(var g of tree.games){
          var final=g.id===tree.champion.winner;
          rounds.push({scheme:scheme,type:'gm',awd:'',mid:mids.get(g.id),time:first+g.round-1,cat:final?'f':'po',
            src1:source(g.b),src2:source(g.a),show:'std',notify:final?'cv_wl':'cv_r',
            reputation:'',history_rec:final?'h_champ':'h_round',victory_show:final?'v_gold':'none',reward:'none'});
        }
        return;
      }
      var seeds=[1,2];
      while(seeds.length<size){
        var sum=seeds.length*2+1;
        seeds=seeds.flatMap(function(x){return [x,sum-x];});
      }
      var sources=seeds.map(function(x){return 'tm:pool:'+x;});
      for(var week=first;sources.length>1;week++){
        var following=[],final=sources.length===2;
        for(var j=0;j<sources.length;j+=2){
          var mid=++next;
          rounds.push({scheme:scheme,type:'gm',awd:'',mid:mid,time:week,cat:final?'f':'po',
            src1:sources[j+1],src2:sources[j],show:'std',notify:final?'cv_wl':'cv_r',
            reputation:'',history_rec:final?'h_champ':'h_round',victory_show:final?'v_gold':'none',reward:'none'});
          following.push('tm:m_win:'+mid);
        }
        sources=following;
      }
    });
    for(const b of bowls){
      if(!b.north.concat(b.south).every(t=>sectionFinals.has(t)))continue;
      const tree=root.RBC27HighSchoolPlayoffCore.bracket([b.north.length,b.south.length]),sch='hs_cif_'+b.uid;
      const mids=new Map(tree.games.map(g=>[g.id,++next]));
      const src=x=>x.winner?'tm:m_win:'+mids.get(x.winner):'tm:m_win:'+sectionFinals.get((x.side===0?b.north:b.south)[x.seed-1]);
      titles.push({uid:b.uid,name:b.name,type:'ch',time:15,seed_time:15,scheme:sch,cat:'f',state:'CA',
        history_rec:'h_champ',victory_show:'v_gold',pool_cfg:''});
      for(const g of tree.games){
        const final=g.id===tree.champion.winner;
        rounds.push({scheme:sch,type:'gm',awd:'',mid:mids.get(g.id),time:14+g.round,cat:final?'f':'po',
          src1:src(g.b),src2:src(g.a),show:'std',notify:final?'cv_wl':'cv_r',reputation:'',
          history_rec:final?'h_champ':'h_round',victory_show:final?'v_gold':'none',reward:'none'});
      }
    }
    return {rounds:rounds,titles:titles};
  }
  RBC27.schoolPlayoffs=schoolPlayoffs;
  const HS=root.RBC27HighSchoolPlayoffCore;
  function ncPlan(m,tier){return m?.rbHS&&HS?.ncDynastyPlan(m.rbHS,tier);}
  function msPlan(m,tier){return m?.rbHS&&HS?.msDynastyPlan(m.rbHS,tier);}
  function gaPlan(m,tier){return m?.rbHS&&HS?.gaDynastyPlan(m.rbHS,tier);}
  function formatPlan(m,tier){return m?.rbHS&&HS?.formatPlan(m.rbHS,tier);}
  function texasDualForCid(m,cid){
    const div=cid>=30001&&cid<31000?1:0,tier=cid-(div?30000:10000);
    const plan=m?.rbHS&&HS?.texasDualPlan(m.rbHS,tier);
    return plan?{plan,div,tier}:null;
  }
  function nativeRankInputs(m,tier,rows){
    root.gml_Script_s_subdivision_update_rankings(m,m,tier);
    const ranked=root.yyInst(m,m,m.gmlsubdiv_data[tier]).gmlrankings.map(r=>Number(root.yyInst(m,m,r).gmluid));
    const records=new Map(rows.map(t=>{
      const row=root.ds_list_find_value(m.gmlteamlist,t.uid),get=k=>Number(root.ds_map_find_value(row,k))||0;
      const w=get('wins_cnf'),l=get('losses_cnf');return [t.uid,w+l?w/(w+l):0];
    }));
    return {ranked,records};
  }
  function texasField(m,dual){
    const meta=m.rbHS,year=Number(m.gmlyear);
    if(meta.texasPlayoffFields?.year!==year)meta.texasPlayoffFields={year,fields:{}};
    const cache=meta.texasPlayoffFields.fields;
    if(!cache[dual.tier]){
      const {ranked,records}=nativeRankInputs(m,dual.tier,dual.plan.rows);
      cache[dual.tier]=HS.texasDualFields(dual.plan,ranked,records);
    }
    return cache[dual.tier][dual.div];
  }
  function schoolField(m,tier){
    const fmt=formatPlan(m,tier);
    if(fmt){
      const meta=m.rbHS,year=Number(m.gmlyear);
      // Save the qualifier order so later playoff results cannot reseed it.
      if(meta.nativePlayoffFields?.year!==year)meta.nativePlayoffFields={year,fields:{}};
      const fields=meta.nativePlayoffFields.fields;
      if(!fields[tier]){
        root.gml_Script_s_subdivision_update_rankings(m,m,tier);
        const rows=root.yyInst(m,m,m.gmlsubdiv_data[tier]).gmlrankings;
        const ranked=rows.map(r=>Number(root.yyInst(m,m,r).gmluid));
        const conferenceRecords=new Map(fmt.rows.map(t=>{
          const row=root.ds_list_find_value(m.gmlteamlist,t.uid),get=k=>Number(root.ds_map_find_value(row,k))||0;
          const wins=get('wins_cnf'),losses=get('losses_cnf');return [t.uid,wins+losses?wins/(wins+losses):0];
        }));
        fields[tier]=HS.formatField(meta,tier,ranked,conferenceRecords);
      }
      return fields[tier];
    }
    const meta=m.rbHS,year=Number(m.gmlyear),list=m.gmlschedule;
    if(!m.rbHSFields||m.rbHSFields.year!==year||m.rbHSFields.list!==list||m.rbHSFields.meta!==meta){
      m.rbHSFields={year,list,meta,fields:new Map()};
    }
    const cache=m.rbHSFields;
    if(!cache.fields.has(tier)){
      // The regular-season schedule already owns these results. Keep only
      // the computed seed fields; let the duplicate schedule and ratings
      // scratch data go out of scope before a live match.
      const games=[];
      for(let i=0;i<root.ds_list_size(list);i++){
        const row=root.ds_list_find_value(list,i),get=k=>Number(root.ds_map_find_value(row,k));
        if(get('week')>10||get('week')<1||get('home_team')<32||get('away_team')<32)continue;
        games.push({home:get('home_team'),away:get('away_team'),homeScore:get('home_score'),awayScore:get('away_score')});
      }
      const ratings=meta.state==='NC'?HS.ncDynastyRatings(games,new Set(meta.playoffTeams.filter(t=>t.association==='NCHSAA').map(t=>t.uid))):meta.state==='GA'?HS.gaSimRatings(games,new Set(meta.playoffTeams.filter(t=>t.association==='GHSA').map(t=>t.uid))):null;
      cache.fields.set(tier,msPlan(m,tier)?HS.msDynastyField(meta,tier,games,year):gaPlan(m,tier)?HS.gaDynastyField(meta,tier,games,year,ratings):HS.ncDynastyField(meta,tier,games,year,ratings));
    }
    return cache.fields.get(tier);
  }
  function californiaCache(m){
    const meta=m.rbHS,year=Number(m.gmlyear);
    if(meta.californiaFields?.year!==year)meta.californiaFields={year,ranks:{},scores:{},state:null};
    return meta.californiaFields;
  }
  function californiaRank(m,plan,tier){
    const cache=californiaCache(m);
    if(!cache.ranks[tier]){
      root.gml_Script_s_subdivision_update_rankings(m,m,tier);
      const rows=root.yyInst(m,m,m.gmlsubdiv_data[tier]).gmlrankings;
      const allowed=new Set(m.rbHS.playoffTeams.filter(t=>t.tier===tier).map(t=>t.uid));
      const ranked=rows.map(r=>root.yyInst(m,m,r)).filter(r=>allowed.has(Number(r.gmluid)));
      if(ranked.length!==allowed.size||new Set(ranked.map(r=>Number(r.gmluid))).size!==allowed.size)throw Error('Incomplete CIF native ranking');
      cache.ranks[tier]=ranked.map(r=>Number(r.gmluid));
      ranked.forEach((r,i)=>{const score=Number(r.gmlrank_season);cache.scores[r.gmluid]={score:Number.isFinite(score)?score:-i,rank:i};});
    }
    return cache.ranks[tier];
  }
  function californiaResult(m,cid){
    const list=m.gmlschedule;if(!list)return null;
    for(let i=0;i<root.ds_list_size(list);i++){
      const f=root.ds_list_find_value(list,i),get=k=>root.ds_map_find_value(f,k);
      if(Number(get('cid'))!==cid||get('cat')!=='f')continue;
      const a=Number(get('away_team')),h=Number(get('home_team')),as=Number(get('away_score')),hs=Number(get('home_score'));
      if(a<32||h<32||!Number.isFinite(as)||!Number.isFinite(hs)||as<0||hs<0||as===hs)return null;
      return {winner:as>hs?a:h,loser:as>hs?h:a};
    }
    return null;
  }
  function californiaPool(m,plan,cid,position){
    if(!Number.isInteger(position)||position<1||Number(m.gmlweek)<11)return -1;
    const section=plan.sections.find(s=>s.uid===cid);
    if(section){
      const field=HS.californiaSectionField(plan,cid,californiaRank(m,plan,section.tier));
      if(section.kind==='ncs-d1'&&position===section.size+1){
        if(Number(m.gmlweek)<14)return -1;
        const open=plan.sections.find(s=>s.tier===section.tier&&s.kind==='ncs-open');
        return californiaResult(m,open.uid)?.loser??-1;
      }
      return field[position-1]??-1;
    }
    if(Number(m.gmlweek)<15)return -1;
    const cache=californiaCache(m);
    if(!cache.state){
      const champions=[],byId=new Map(m.rbHS.playoffTeams.map(t=>[t.uid,t]));
      for(const s of plan.sections.filter(s=>s.eligible)){
        const result=californiaResult(m,s.uid);
        if(!result)return -1;
        californiaRank(m,plan,s.tier);
        const row=byId.get(result.winner),rank=cache.scores[result.winner];
        if(!row||!rank)return -1;
        champions.push({cid:s.uid,uid:row.uid,latitude:row.latitude,...rank});
      }
      cache.state=HS.californiaStateFields(plan,champions);
    }
    return cache.state?.[cid]?.[position-1]??-1;
  }
  // Resolve native pool tags; the native schedule owns winner advancement.
  RBC27.hook('s_get_pool_position',OWNER,native=>function(inst,other,position,fix){
    const m=master();
    if(!m?.rbHS||!root.ds_exists(fix,1))return native.apply(this,arguments);
    const cid=Number(root.ds_map_find_value(fix,'cid')),ca=HS?.californiaPlan(m.rbHS);
    if(ca&&(ca.sections.some(s=>s.uid===cid)||ca.bowls.some(b=>b.uid===cid)))return californiaPool(m,ca,cid,Number(position));
    const dual=texasDualForCid(m,cid);
    if(dual)return Number(m.gmlweek)<11?-1:texasField(m,dual)[Number(position)-1]??-1;
    const tier=cid-10000;
    if(!formatPlan(m,tier)&&!ncPlan(m,tier)&&!msPlan(m,tier)&&!gaPlan(m,tier))return native.apply(this,arguments);
    if(Number(m.gmlweek)<11)return -1;
    return schoolField(m,tier)[Number(position)-1]??-1;
  });
  // The better original regional seed hosts even after an upset.
  RBC27.hook('s_schedule_move_better_team_to_home_slot',OWNER,native=>function(inst,other,fix){
    const m=master();
    if(!m?.rbHS||!root.ds_exists(fix,1))return native.apply(this,arguments);
    const get=k=>root.ds_map_find_value(fix,k),cid=Number(get('cid')),dual=texasDualForCid(m,cid);
    if(dual){
      const a=Number(get('away_team')),h=Number(get('home_team'));
      if(a<32||h<32)return;
      const field=texasField(m,dual);
      if(field.indexOf(a)%2<field.indexOf(h)%2){
        for(const [x,y] of [['home_team','away_team'],['home_src','away_src']]){
          const v=get(x);root.ds_map_set(fix,x,get(y));root.ds_map_set(fix,y,v);
        }
      }
      return;
    }
    const tier=cid-10000,fmt=formatPlan(m,tier),plan=fmt?.kind==='seeded'?fmt:ncPlan(m,tier)||gaPlan(m,tier);
    const ms=fmt?.ms||(!fmt&&msPlan(m,tier));
    if(!ms&&!fmt?.districtCross&&(!plan||get('cat')==='f'))return native.apply(this,arguments);
    const a=Number(get('away_team')),h=Number(get('home_team'));
    if(a<32||h<32)return;
    const field=schoolField(m,tier);
    let swap=false;
    if(ms){
      const week=Number(get('week')),round=week-((HS.formatFinalWeek(m.rbHS)||15)-ms.rounds),hosts=new Map();
      // Count prior completed playoff games only. Never count this fixture
      // or future placeholders, so reloading and repeated native calls agree.
      for(let i=0;i<root.ds_list_size(m.gmlschedule);i++){
        const f=root.ds_list_find_value(m.gmlschedule,i),v=k=>Number(root.ds_map_find_value(f,k));
        if(v('cid')!==10000+tier||v('week')>=week||v('home_score')<0||v('away_score')<0)continue;
        hosts.set(v('home_team'),(hosts.get(v('home_team'))||0)+1);
      }
      const row=uid=>{const i=field.indexOf(uid);if(i<0)throw Error('Missing MS qualifier');return {uid,seed:i%4+1,region:Math.floor(i/4)+1,hosted:hosts.get(uid)||0};};
      swap=HS.msHost(row(a),row(h),round,ms.rounds)===a;
    }else if(fmt?.districtCross){
      const seed=uid=>field.indexOf(uid)%fmt.rule.districtBids;
      swap=seed(a)<seed(h);
    }else{
      const seed=uid=>{let i=field.indexOf(uid);if(i<0)return Infinity;for(const n of plan.fields){if(i<n)return i;i-=n;}return Infinity;};
      swap=seed(a)<seed(h);
    }
    if(swap){
      for(const [x,y] of [['home_team','away_team'],['home_src','away_src']]){
        const v=get(x);root.ds_map_set(fix,x,get(y));root.ds_map_set(fix,y,v);
      }
    }
  });
  function master() { return RBC27.master(); }
  function on() { return RBC27.on('playoffFormat'); }
  function chosen(m) { return on() ? Core.size(m && m.rbPlayoffSize) : Core.DEFAULT; }
  function built(m) { return Core.size(m && m.rbPlayoffBuilt); }

  // ---- Competitions --------------------------------------------------------
  function isPlayoffCid(cid) { return (cid >= 1000 && cid <= 3006) || (cid >= 3100 && cid <= 3117); }
  function comps(m) {
    var out = [];
    try {
      var list = m && m.gmlcompetitions;
      for (var i = 0; list && i < root.array_length(list); i++) {
        var c = root.yyInst(m, m, list[i]);
        if (c && isPlayoffCid(Number(c.gmluid))) out.push(c);
      }
    } catch (e) { console.warn('[RBC27 playoffs] competitions unreadable', e); }
    return out;
  }
  // The values as loaded from the data file, kept on the competition the
  // first time we touch it (the data is reloaded when a college save opens,
  // which drops the copy with it).
  function native(c) {
    if (!c.rbPlayoffNative) c.rbPlayoffNative = {src1: c.gmlsrc1, src2: c.gmlsrc2, cat: c.gmlcat, active: c.gmlactive};
    return c.rbPlayoffNative;
  }
  function applyWiring(m, n) {
    var list = comps(m);
    if (!list.length) return false;
    var nat = {};
    list.forEach(function (c) { nat[Number(c.gmluid)] = native(c); });
    var w = Core.wiring(n, nat);
    list.forEach(function (c) {
      var v = w[Number(c.gmluid)];
      if (!v) return;
      var orig = c.rbPlayoffNative;
      c.gmlsrc1 = v.src1; c.gmlsrc2 = v.src2; c.gmlcat = v.cat;
      // Keep the data file's value type ('1' / 1).
      c.gmlactive = typeof orig.active === 'string' ? String(v.active ? 1 : 0) : (v.active ? 1 : 0);
    });
    return true;
  }

  // ---- Field and seeds -----------------------------------------------------
  function winnerOf(inst, other, cid, schedule) {
    try {
      var fix = root.gml_Script_s_get_fix_by_competition_id(inst, other, cid, schedule);
      if (fix === -4 || fix == null) return -1;
      if (!root.gml_Script_s_is_fix_filled(inst, other, fix) || !root.gml_Script_s_is_fix_played(inst, other, fix)) return -1;
      return Number(root.gml_Script_s_get_fix_winner_id(inst, other, fix));
    } catch (_) { return -1; }
  }
  function fieldList(inst, other, gm, n, rows) {
    if (gm.rbCfpField && gm.rbCfpField.year === gm.gmlyear && gm.rbCfpField.schedule === gm.gmlschedule &&
        gm.rbCfpField.size === n) return gm.rbCfpField.list;
    var ranked = rows.map(function (r) { return {uid: Number(r.gmluid), cnf: Number(r.gmlcnf_id), name: String(r.gmlname || '')}; });
    var inRankings = new Set(ranked.map(function (r) { return r.uid; }));
    // A Power champion that can't be read (title game missing) gives the
    // bid to that conference's best ranked team, like the 12-team rule.
    var champs = Core.POWER_TITLES.map(function (t) {
      var w = winnerOf(inst, other, t[0], gm.gmlschedule);
      if (inRankings.has(w)) return w;
      var best = ranked.find(function (r) { return t.slice(1).indexOf(r.cnf) >= 0; });
      return best ? best.uid : -1;
    });
    var list = Core.seedList(Core.field(n, ranked, champs));
    gm.rbCfpField = {year: gm.gmlyear, schedule: gm.gmlschedule, size: n, list: list};
    // Ordinary bowls skip these teams (the compiled bowl picker reads both).
    gm.gmlcfp12_seed_year = gm.gmlyear;
    gm.gmlcfp12_seed_schedule = gm.gmlschedule;
    gm.gmlcfp12_seed_uids = list.slice();
    console.info('[RBC27 playoffs] ' + n + '-team field, year ' + gm.gmlyear + ': ' + list.join(','));
    return list;
  }
  RBC27.hook('s_cfp12_get_seed', OWNER, function (nativeSeed) {
    return function (inst, other, requested) {
      var gm = master(), n = built(gm);
      if (!gm || n === 12) return nativeSeed.apply(this, arguments);
      var seed = Number(requested);
      if (!Number.isInteger(seed) || seed < 1 || Number(gm.gmlweek) < 17) return -1;
      try {
        root.gml_Script_s_subdivision_update_rankings(inst, other, 1);
        var rows = root.yyInst(inst, other, gm.gmlsubdiv_data[1]).gmlrankings;
        if (!Array.isArray(rows) || rows.length < 12) return -1;
        var list = fieldList(inst, other, gm, n, rows);
        if (seed > list.length) return -1;
        var picked = new Set(list);
        rows.forEach(function (r) { if (picked.has(Number(r.gmluid))) r.gmlseeded = true; });
        return list[seed - 1];
      } catch (e) {
        console.warn('[RBC27 playoffs] seeding failed', e);
        return -1;
      }
    };
  });

  // ---- Season build --------------------------------------------------------
  RBC27.hook('s_reset_competitions_and_subdivisions_pools_and_rankings', OWNER, function (nativeReset) {
    return function () {
      var result = nativeReset.apply(this, arguments);
      try {
        var m = master();
        if (m && m.rbHS) root.RBC27HighSchoolDynasty.resetRanks(m);
        else if (m && m.gmlco_mode) { m.rbPlayoffPending = chosen(m); applyWiring(m, m.rbPlayoffPending); }
      } catch (e) { console.warn('[RBC27 playoffs] wiring failed', e); }
      return result;
    };
  });
  RBC27.hook('s_schedule_generation', OWNER, function (nativeGen) {
    return function (inst, other, comp) {
      var result = nativeGen.apply(this, arguments);
      try {
        var m = master(), c = root.yyInst(inst, other, comp), cid = c && Number(c.gmluid);
        // The title game is in every format: this season was built now.
        if (m && (cid === 1000 || cid === 2000 || cid === 3000) && m.rbPlayoffPending)
          m.rbPlayoffBuilt = m.rbPlayoffPending;
      } catch (_) {}
      return result;
    };
  });

  // Rebuild this season's playoff fixtures (before the conference title
  // games, when nothing in them is filled yet).
  function canRebuild(m) {
    var first = Number(m.gmlfirst_week_postseason) || 15;
    return !!(m && m.gmlco_mode && m.gmlschedule && root.ds_exists(m.gmlschedule, 2) && Number(m.gmlweek) < first);
  }
  function rebuild(m, n) {
    var list = m.gmlschedule;
    for (var i = root.ds_list_size(list) - 1; i >= 0; i--) {
      var f = root.ds_list_find_value(list, i);
      if (!root.ds_exists(f, 1) || !isPlayoffCid(Number(root.ds_map_find_value(f, 'cid')))) continue;
      root.ds_list_delete(list, i);
      root.ds_map_destroy(f);
    }
    m.rbPlayoffPending = n;
    applyWiring(m, n);
    comps(m).forEach(function (c) {
      if (root.yyGetBool(root.real(c.gmlactive))) root.gml_Script_s_schedule_generation(m, m, c, list, m.gmlyear);
    });
    m.rbPlayoffBuilt = n;
    m.rbCfpField = null;
  }

  // ---- Picking a size ------------------------------------------------------
  function cycle() {
    var m = master();
    if (!m || m.rbHS || !on()) return;
    var n = Core.next(chosen(m));
    m.rbPlayoffSize = n;
    if (canRebuild(m) && built(m) !== n) {
      try { rebuild(m, n); }
      catch (e) { console.warn('[RBC27 playoffs] rebuild failed; starts next season', e); }
    }
    // Saved with the save file, like Difficulty (no save here either).
  }
  // Button text is the size; the label says when it waits for next season.
  function waiting() {
    var m = master();
    return !!(m && m.gmlco_mode && m.gmlschedule && built(m) !== chosen(m) && !canRebuild(m));
  }
  function label() { return Core.label(chosen(master())); }
  function name() { return waiting() ? 'PLAYOFF\nNEXT YEAR' : 'PLAYOFF'; }

  // ---- Saves ---------------------------------------------------------------
  // Save fields (dynasty/save-fields.js). Saves made before this load as 12.
  RBC27.saveFields.add('playoffs', {
    save: function (io) {
      var m = master();
      io.real('rb_playoff_size', Core.size(m && m.rbPlayoffSize));
      io.real('rb_playoff_built', built(m));
    },
    load: function (io) {
      var m = master();
      if (!m) return;
      m.rbPlayoffSize = Core.size(io.real('rb_playoff_size', Core.DEFAULT));
      m.rbPlayoffBuilt = Core.size(io.real('rb_playoff_built', Core.DEFAULT));
      m.rbCfpField = null;
    }
  });

  root.RBC27Playoffs = {
    owner: OWNER,
    on: on,
    size: function () { return chosen(master()); },
    built: function () { return built(master()); },
    cycle: cycle,
    label: label,
    name: name,
    waiting: waiting
  };
})(typeof window !== 'undefined' ? window : this);
