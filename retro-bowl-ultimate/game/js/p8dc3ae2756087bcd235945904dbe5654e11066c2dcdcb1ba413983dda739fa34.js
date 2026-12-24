/* Career-only progression. Points and purchased minimum ratings travel
 * with the athlete. Talents use the existing Recruit Gems gameplay rules.
 * Owns btn_click_XP_Continue for signed Career postgame upgrades. */
(function (root) {
  'use strict';

  var skills = {skill:'SKILL', strength:'STRENGTH', speed:'SPEED', stamina:'STAMINA'};
  var variants = {QB:['laser','escape'], RB:[''], WR:['','hands'], TE:['','block'],
    OL:[''], DL:[''], OLB:[''], MLB:[''], DB:[''], S:[''], K:['']};
  var rules = {attributeCost:2, eliteCost:10, generationalCost:18, eliteGames:6, generationalGames:18, strongGrade:8};

  function whole(value) {
    var n = Number(value);
    return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  }
  function games(s) {
    return (Array.isArray(s.seasons) ? s.seasons : []).reduce(function (sum, year) { return sum + whole(year.g); }, whole(s.season?.g));
  }
  function progress(s, initialBalance) {
    var old = s.development, result = {
      points: old ? whole(old.points) : initialBalance ?? games(s),
      floors: {}, gem: typeof old?.gem === 'string' ? old.gem : '',
      lastGame: old?.lastGame, lastPractice: old?.lastPractice
    };
    Object.keys(skills).forEach(function (key) {
      var floor = whole(old?.floors?.[key]);
      if (floor) result.floors[key] = Math.min(10,floor);
    });
    return result;
  }
  function earnGame(s, line, key) {
    // CareerLife.game has already counted this appearance in the season log.
    var d = progress(s,Math.max(0,games(s)-1));
    if (d.lastGame === key) return false;
    d.points += Number(line.rating) >= rules.strongGrade ? 2 : 1;
    d.lastGame = key;
    s.development = d;
    root?.RBC27CareerBuilder?.recordGame(s,line);
    return true;
  }
  function earnPractice(s, key) {
    var d = progress(s);
    if (s.action?.key !== key || s.action.id !== 'scrimmage' || !s.action.correct || d.lastPractice === key) return false;
    d.points++;
    d.lastPractice = key;
    s.development = d;
    root?.RBC27CareerBuilder?.train(s,'position',2);
    return true;
  }
  function skillOffer(s, key, current, max) {
    if (!Object.hasOwn(skills,key)) return null;
    var d = progress(s), ceiling = Math.min(10,whole(max) || 10), next = whole(current)+1;
    if (next > ceiling || d.points < rules.attributeCost) return null;
    d.points -= rules.attributeCost;
    d.floors[key] = next;
    return d;
  }
  function talentOffer(s, role, variant, id) {
    if (!Object.hasOwn(variants,role) || !variants[role].includes(variant)) return null;
    var d = progress(s);
    var level = String(id || '').split(':')[0];
    if (level === 'generational') return null;
    var upgraded = level === 'elite';
    if (upgraded && String(id).split(':').slice(1).join(':') !== variant) return null;
    var cost = upgraded ? rules.generationalCost : rules.eliteCost;
    var required = upgraded ? rules.generationalGames : rules.eliteGames;
    if (games(s) < required || d.points < cost) return null;
    d.points -= cost;
    d.gem = (upgraded ? 'generational' : 'elite') + (variant ? ':'+variant : '');
    return d;
  }
  var api = {rules:rules, progress:progress, games:games, earnGame:earnGame, earnPractice:earnPractice,
    skillOffer:skillOffer, talentOffer:talentOffer, variants:variants, role:role, gemId:gemId};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root?.RBC27CareerScreen || !root.RBC27Career) return;
  root.RBC27CareerDevelopment = api;
  var C = root.RBC27Career;

  // The native Continue button opens the first profile due a level, then
  // scans the whole team again after each choice. Resolve only the other
  // profiles here. Native code still banks partial XP and advances the week.
  function teamLevels(m, list, athlete, staff) {
    for (var i = 0; i < root.ds_list_size(list); i++) {
      var p = root.ds_list_find_value(list, i);
      if (p === athlete || !C.exists(p) || !root.gml_Script_s_has_xp_gain(m,m,p)) continue;
      var level = whole(C.get(p,'xp_level'));
      var xp = root.round(Number(C.get(p,'xp')) + Number(C.get(p,'xp_gain')));
      if (!level || !Number.isFinite(xp)) continue;
      while (xp >= level * 100) {
        // Both profile animations reset XP to 1 and consume at least one
        // more tick of gain, even when the threshold was reached exactly.
        xp = 1 + Math.max(1, xp - level * 100);
        level++;
        C.set(p,'attitude',Math.min(100,whole(C.get(p,'attitude')) + 10));
        if (staff ? C.get(p,'rating') >= 10 : root.gml_Script_s_player_at_max_potential(m,m,p)) {
          m.gmlcoach_credit = whole(m.gmlcoach_credit) + 1;
        } else if (staff) {
          C.set(p,'rating',whole(C.get(p,'rating')) + 1);
        } else {
          C.set(p,'skill_points',whole(C.get(p,'skill_points')) + 1);
          RBC27.modifiers('xp.spendFor').apply(0,{master:m,player:p});
        }
      }
      C.set(p,'xp',xp);
      C.set(p,'xp_level',level);
      C.set(p,'xp_gain',0);
    }
  }
  if (typeof root.gml_Script_btn_click_XP_Continue === 'function') {
    RBC27.hook('btn_click_XP_Continue','career/career-development',function (native) {
      return function () {
        var m = C.master();
        if (m?.gmlstage === 7 && C.signedPlayer(m)) {
          var athlete = C.player(m);
          if (C.exists(athlete)) {
            teamLevels(m,m.gmlroster,athlete,false);
            teamLevels(m,m.gmlstafflist,athlete,true);
          }
        }
        return native.apply(this,arguments);
      };
    });
  }

  function role(s,p) {
    return s.position === 'LB' ? (p!=null && C.get(p,'rb_depth_pos') === 'MLB' ? 'MLB' : 'OLB') : s.position || 'QB';
  }
  function gemId(s,p) {
    var id=p!=null && C.get(p,'rb_recruit_gem');
    return typeof id === 'string' && id ? id : progress(s).gem;
  }
  // The Career JSON is the purchase record, even if loading or moving a
  // native roster map drops fields it does not recognize.
  api.restore = function (s,m,p) {
    if (s.journey?.build && C.signedPlayer(m)) root.RBC27CareerBuilder?.sync(s,m,p);
    if (!s.development || !C.signedPlayer(m)) return;
    var d=progress(s);
    Object.entries(d.floors).forEach(function (entry) {
      if (whole(C.get(p,entry[0])) < entry[1]) C.set(p,entry[0],entry[1]);
    });
    if (d.gem && root.RBC27RecruitGems?.info(role(s,p),d.gem) && C.get(p,'rb_recruit_gem') !== d.gem)
      C.set(p,'rb_recruit_gem',d.gem);
  };
  root.RBC27CareerScreen.tab('development', {
    label:'UPGRADE', title:'PLAYER DEVELOPMENT', order:5,
    when:function (m) { return C.signedPlayer(m); },
    draw:function (m,ui) {
      var s=C.state(m), p=C.player(m), G=root.RBC27RecruitGems;
      if (!s || !C.exists(p)) return '';
      var d=progress(s), h=ui.frame(14,70,452,91,'ATTRIBUTES');
      h += ui.text(25,80,d.points+' DEVELOPMENT POINTS',410,'rbc-ui-gold');
      Object.entries(skills).forEach(function (entry,i) {
        var key=entry[0], x=25+(i%2)*220, y=98+Math.floor(i/2)*28;
        var current=whole(C.get(p,key)), max=whole(C.get(p,'max_'+key)) || 10;
        h += ui.text(x,y+5,entry[1]+' '+current+'/'+max,132);
        h += ui.button(x+128,y,74,23,'+1 · '+rules.attributeCost,key,skillOffer(s,key,current,max)?'':'rbc-ui-off');
      });
      var pos=role(s,p), currentId=gemId(s,p), existing=G?.info(pos,currentId);
      var next=existing?.tier.id === 'elite' ? 'generational' : 'elite';
      var need=next==='elite'?rules.eliteGames:rules.generationalGames;
      var price=next==='elite'?rules.eliteCost:rules.generationalCost;
      h += ui.frame(14,168,452,59,'POSITION TALENT');
      if (existing?.tier.id === 'generational') return h+ui.text(26,184,'GENERATIONAL · '+ui.esc(existing.trait.label),425,'rbc-ui-gold');
      var target=next.toUpperCase()+' · '+price+' PTS · '+games(s)+'/'+need+' GAMES';
      if (existing?.tier.id === 'elite') {
        h += ui.text(26,176,'ELITE '+ui.esc(existing.trait.label),190,'cr-s rbc-ui-gold');
        h += ui.right(214,176,234,target,'cr-s');
      } else h += ui.text(26,176,target,420,'cr-s');
      var list=existing?.tier.id === 'elite' ? [String(currentId).split(':')[1] || ''] : variants[pos] || [];
      list.forEach(function (variant,i) {
        var gem=G?.info(pos,next+(variant?':'+variant:''));
        if (gem) h += ui.button(26+i*215,194,204,25,ui.esc(gem.trait.label),'talent-'+variant,
          talentOffer(s,pos,variant,currentId)?'':'rbc-ui-off');
      });
      return h;
    },
    act:function (id,el,m) {
      if (!C.signedPlayer(m)) return;
      var before=C.state(m), p=C.player(m);
      if (!before || !C.exists(p)) return;
      var talent=id.startsWith('talent-'), field=talent?'rb_recruit_gem':id;
      var old=C.get(p,field), pos=role(before,p);
      var d=talent?talentOffer(before,pos,id.slice(7),gemId(before,p)):skillOffer(before,id,old,C.get(p,'max_'+id));
      if (!d || (talent && !root.RBC27RecruitGems?.info(pos,d.gem))) return;
      C.set(p,field,talent?d.gem:d.floors[id]);
      try {
        if (C.save(Object.assign({},before,{development:d}),m) && root.gml_Script_s_savegame(m,m)!==false) return;
      } catch (error) { C.warn('saving player upgrade',error); }
      C.set(p,field,old);
      C.save(before,m);
    }
  });
})(typeof window !== 'undefined' ? window : null);
