/*
 * RBC27 career week: the bridge between the career's life rules
 * (career-life.js, career-events.js) and the game.
 *
 * A career week, all on native screens:
 *   hub -> Continue -> maybe a career event (the native dilemma card) or an
 *   NIL offer -> the game (or a simmed game if you're benched, hurt or
 *   suspended) -> Performance screen -> news reacts -> hub.
 *
 * What it does:
 *   - Before a game, crEventChance of the time a career event or an NIL
 *     offer takes the place of the native QB dilemma. The native card shows
 *     it: title, text, two buttons, each with its biggest effect as the
 *     native icon (condition, fans, morale, XP, GPA, money). Picking one
 *     applies its effects and shows the follow-up line, then the game starts
 *     as it would after a native dilemma.
 *   - After a game you played: season tallies, clout and focus from how you
 *     played, and Big Tony's radio take in the news.
 *   - Each week rollover: NIL pay and appearances, focus / grades /
 *     relationship drift, grade checks (midterms week 6, finals week 12).
 *   - Benched while suspended (academics, compliance, resting an injury):
 *     the engine's own benched path sims the game without you.
 *
 *   - After a game you played: a QB press conference (career-events.js PRESS)
 *     in place of the coach's postmatch press interview.
 *
 * Owns (RBC27.hook): s_do_prematch_dilemma_qb, s_qb_mode_benched_status.
 * Listens: RBC27.week ('career/career-week'), RBC27.matchEnd ('career/career-week').
 * Plugs in (owner dynasty/dilemmas.js): RBC27.modifiers('dilemma.answer') for
 * a career card's answer, 'dilemma.postmatch' for the postmatch interview.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || !root.RBC27Career || !root.RBC27CareerLife || !root.RBC27CareerEvents || root.RBC27CareerWeek) return;
  var RBC27 = root.RBC27, C = root.RBC27Career, L = root.RBC27CareerLife, E = root.RBC27CareerEvents, B = root.RBC27CareerBattle;
  var OWNER = 'career/career-week';
  var pending = null; // the career card on screen: {event | offer, choices}

  // ---- Reading the game ------------------------------------------------------
  function myTeam(m) { return C.exists(m.gmlmyteam) ? m.gmlmyteam : null; }
  function teamName(t) { return t ? String(C.get(t, 'name') || '') : ''; }
  function nextOpponent(m) {
    try {
      var f = root.gml_Script_s_get_human_fixture_next(m, m);
      if (!C.exists(f)) return null;
      var me = Number(m.gmlmyteam_id), home = Number(C.get(f, 'home_team')), away = Number(C.get(f, 'away_team'));
      var uid = home === me ? away : home;
      return root.gml_Script_s_get_team_by_id(m, m, uid);
    } catch (_) { return null; }
  }
  function isRival(m, opp) {
    var me = myTeam(m);
    if (!me || !opp) return false;
    return Number(C.get(me, 'rival')) === Number(C.get(opp, 'uid')) || Number(C.get(opp, 'rival')) === Number(m.gmlmyteam_id);
  }
  // QB mode keeps the head coach's name on the master (news_NewCareerQB).
  function headCoach(m) { return String(m.gmllname_coach || '') || 'the coach'; }
  function context(m) {
    var opp = nextOpponent(m);
    return {year: Number(m.gmlyear) || 1, week: Number(m.gmlweek) || 0, coach: Number(m.gmlrelationship_boss) || 0,
      rival: isRival(m, opp), opp: opp};
  }
  function vars(m, s, extra) {
    var p = C.qb(m), ctx = context(m);
    var v = {name: p ? String(C.get(p, 'fname')) + ' ' + String(C.get(p, 'lname')) : 'You', last: p ? String(C.get(p, 'lname')) : 'You',
      school: teamName(myTeam(m)), opp: teamName(ctx.opp) || 'next week\'s opponent', coach: headCoach(m),
      gf: s && s.romance && s.romance.name ? s.romance.name : (s && s.nextName) || 'Jordan', gpa: s ? s.gpa.toFixed(1) : ''};
    for (var k in extra || {}) v[k] = extra[k];
    return v;
  }
  // Career lines go to the hub's news and to THE FEED (career-hub.js).
  function news(m, text) {
    if (!text) return;
    try { root.gml_Script_s_add_news(m, m, text); } catch (e) { C.warn('news', e); }
    if (root.RBC27CareerHub) root.RBC27CareerHub.note(m, text);
  }

  // ---- Native meters -----------------------------------------------------------
  function applyNative(m, n) {
    if (!n) return;
    var k = C.knobs(), p = C.qb(m);
    if (n.coach) m.gmlrelationship_boss = L.coachAfter(Number(m.gmlrelationship_boss) || 0, n.coach, k);
    if (n.fans) m.gmlfans = Math.max(0, Math.min(100, Math.round((Number(m.gmlfans) || 0) + n.fans)));
    if (n.team) {
      for (var i = 0; i < root.ds_list_size(m.gmlroster); i++) {
        var q = root.ds_list_find_value(m.gmlroster, i);
        if (!C.exists(q) || q === p) continue;
        C.set(q, 'attitude', Math.max(1, Math.min(100, (Number(C.get(q, 'attitude')) || 50) + n.team)));
      }
    }
    if (p && n.energy) {
      var cond = Number(C.get(p, 'condition'));
      if (cond >= 0) C.set(p, 'condition', Math.max(0, Math.min(100, Math.round(cond + n.energy))));
    }
    if (p && n.xp) C.set(p, 'xp_gain', Math.max(0, Math.round((Number(C.get(p, 'xp_gain')) || 0) + n.xp)));
  }

  // ---- The card -------------------------------------------------------------------
  // The native card shows one effect per button: the biggest one, as its icon.
  var ICONS = {energy: ['spr_nrg', 1], fans: ['spr_fans', 1], team: ['spr_attitude', 1], coach: ['spr_attitude', 1],
    xp: ['spr_xp', 1], gpa: ['spr_gpa', 10], money: ['spr_credit', 0.01], focus: ['spr_nrg', 1], clout: ['spr_fans', 1]};
  function icon(fx) {
    var best = null, size = 0;
    Object.keys(fx || {}).forEach(function (k) {
      if (!ICONS[k] || typeof fx[k] !== 'number') return;
      var s = Math.abs(fx[k] * ICONS[k][1]);
      if (s > size) { size = s; best = k; }
    });
    if (!best) return {img: '-1', amt: 0};
    var amt = best === 'gpa' ? Math.round(fx[best] * 10) / 10 : best === 'money' ? Math.round(fx[best]) : Math.round(fx[best]);
    return {img: ICONS[best][0], amt: amt};
  }
  function showCard(m, title, text, a, b) {
    var map = root.ds_map_create();
    var ia = icon(a.fx), ib = icon(b.fx);
    C.set(map, 'title', title); C.set(map, 'msg', text); C.set(map, 'msg_key', 'rb_career');
    C.set(map, 'btn_txt1', a.label); C.set(map, 'btn_txt2', b.label);
    C.set(map, 'cost_img1', ia.img); C.set(map, 'cost_img2', ib.img);
    C.set(map, 'cost_amt1', ia.amt); C.set(map, 'cost_amt2', ib.amt);
    C.set(map, 'effect_on1', ''); C.set(map, 'effect_on2', '');
    C.set(map, 'rb_career', 1);
    try { if (C.exists(m.gmlmap_dilemma)) root.ds_map_destroy(m.gmlmap_dilemma); } catch (_) {}
    m.gmlmap_dilemma = map;
    m.gmlplayer_profile = C.qb(m);
    root.gml_Script_s_create_dilemma(m, m, map);
  }

  // An NIL offer on the native card. fromHub: opened from the Life page, so
  // its Continue goes back to the hub instead of on to kickoff.
  function nilCard(m, fromHub) {
    var s = C.state(m), k = C.knobs();
    if (!s || s.deals.length >= 3) return false;
    var offer = L.nilOffer(s, k, E.BRANDS);
    if (!offer) return false;
    var weeks = offer.weeks, pay = offer.pay;
    var text = offer.pitch + '\n\n$' + pay + ' a week for ' + weeks + ' weeks. Appearances cost condition.';
    pending = {kind: 'nil', offer: offer, fromHub: !!fromHub, choices: [
      {label: 'Sign', fx: {deal: offer, clout: 2 * offer.tier}, result: E.line('nilSigned', vars(m, s, {brand: offer.brand}))},
      {label: 'Pass', fx: {focus: 2}, result: 'You pass on ' + offer.brand + '. Your agent sighs dramatically.'}
    ]};
    // Show the deal's real cost on the button: weekly condition.
    showCard(m, 'NIL Offer', text, {label: 'Sign', fx: {money: pay * weeks, energy: -offer.energy}}, {label: 'Pass', fx: {focus: 2}});
    return true;
  }
  function careerCard(m) {
    var s = C.state(m), k = C.knobs();
    if (!s) return false;
    var ctx = context(m);
    ctx.starter = !!rotation(m)?.plan.starter;
    if (Math.random() >= k.crEventChance) return false;
    // NIL offers come in between events once you're known.
    if (s.clout >= k.crNilOfferClout * 0.6 && s.deals.length < 3 && Math.random() < 0.3 + s.clout / 300 && nilCard(m, false)) return true;
    if (!s.nextName) { s.nextName = E.GF_NAMES[Math.floor(Math.random() * E.GF_NAMES.length)]; C.save(s, m); }
    var ev = L.pick(E.EVENTS, s, ctx, k);
    if (!ev) return false;
    var v = vars(m, s);
    pending = {kind: 'event', event: ev, choices: [ev.a, ev.b], vars: v};
    showCard(m, ev.title, E.fill(ev.text, v), ev.a, ev.b);
    return true;
  }

  function effectLine(fx, before, after, m) {
    var parts = [];
    var add = function (label, d) { if (d) parts.push(label + ' ' + (d > 0 ? '+' : '') + d); };
    add('COACH', fx.coach); add('TEAM', fx.team); add('FANS', fx.fans); add('CONDITION', fx.energy); add('XP', fx.xp);
    add('FOCUS', Math.round(after.focus - before.focus));
    if (after.gpa !== before.gpa) parts.push('GPA ' + after.gpa.toFixed(1));
    add('CLOUT', Math.round(after.clout - before.clout));
    if (after.money !== before.money) parts.push('NIL $' + (after.money - before.money));
    if (fx.suspend > 0) parts.push('SIT ' + fx.suspend + (fx.suspend === 1 ? ' GAME' : ' GAMES'));
    if (fx.hurt > 0) parts.push('PLAYING HURT');
    return parts.join('   ');
  }
  function choose(m, btn) {
    var card = pending, s = C.state(m), k = C.knobs();
    pending = null;
    if (card.onPick) return card.onPick(btn);
    var choice = card.choices[btn - 1] || card.choices[0], fx = choice.fx || {};
    var ctx = context(m);
    var before = {focus: s.focus, gpa: s.gpa, clout: s.clout, money: s.money};
    var res = L.apply(s, k, fx, {year: ctx.year, week: ctx.week, name: s.nextName});
    if (fx.romance === 'start') s.nextName = null;
    if (card.event) L.seen(s, card.event, ctx);
    C.save(s, m);
    applyNative(m, res.native);
    if (C.active() && !card.fromHub && card.kind !== 'press') noteKickoff(m);
    var v = card.vars || vars(m, s);
    var text = E.fill(choice.result || '', v);
    var line = effectLine(fx, before, s, m);
    try { root.gml_Script_s_msg_clear(m, m); } catch (_) {}
    root.gml_Script_s_create_message(m, m, '', text + (line ? '\n\n' + line : ''), root.gml_Script_s_str(m, m, 'ui_Continue'), '',
      card.fromHub ? kgml_Script_s_msg_clear : kgml_Script_s_dilemma_end, -1, root.global.gmlc_background, 1);
  }

  // Benched or not is decided before kickoff. By full time (and at the week
  // rollover) your condition has dropped from playing, which would read as
  // "benched for fatigue", so the pregame status is kept for the week.
  var kickoff = {key: '', benched: false, counted: false};
  function weekKey(m) { return Number(m.gmlyear) + ':' + Number(m.gmlweek); }
  // Native position 10 contains both specialists. A punter cannot take
  // the kicker's job or fill his spot in the field-goal formation.
  function competesAt(q,pos) {
    return Number(C.get(q,'position'))===pos && !(pos===10&&C.get(q,'rb_depth_pos')==='P');
  }
  // The QB room: you against every other QB on your roster (career-battle.js).
  function qbRoom(m) {
    var s = C.state(m), p = C.qb(m), list = C.roster();
    if (!s || !p || list < 0) return null;
    var rivals = [], pos=Number(C.get(p,'position'));
    for (var i = 0; i < root.ds_list_size(list); i++) {
      var q = root.ds_list_find_value(list, i);
      if (q === p || !C.exists(q) || !competesAt(q,pos)) continue;
      rivals.push({id: q, name: String(C.get(q, 'lname') || ''), bars: C.bars(q), year: Number(C.get(q, 'age')) || 0});
    }
    var room = B.room(s, C.knobs(), {bars: C.bars(p), coach: Number(m.gmlrelationship_boss)}, rivals);
    room.myBars = C.bars(p);
    return room;
  }
  function eligibleForSnap(m, p) {
    return C.exists(p) && Number(C.get(p, 'condition')) > 0 && !C.get(p, 'resting') &&
      !C.get(p, 'suspended') && !root.rb_dynasty_redshirt_this_year?.(p, Number(m.gmlyear));
  }
  function rotation(m) {
    if (!C.signedPlayer(m)) return null;
    var p = C.player(m), s = C.state(m), list = m.gmlroster;
    if (!s || !C.exists(p) || !root.ds_exists(list, 2)) return null;
    var rivals = [], pos = Number(C.get(p, 'position'));
    for (var i = 0; i < root.ds_list_size(list); i++) {
      var q = root.ds_list_find_value(list, i);
      if (q === p || !eligibleForSnap(m, q) || !competesAt(q,pos)) continue;
      rivals.push({id: q, name: String(C.get(q, 'lname') || ''), bars: C.bars(q), year: Number(C.get(q, 'age')) || 0});
    }
    var k = C.knobs(), me = {bars:C.bars(p), coach:m.gmlrelationship_boss};
    var depth;
    if (root.RBC27CareerPractice && C.fullAllowed()) {
      me.overall = root.RBC27CareerBuilder?.grade(s) || Math.round(me.bars*10);
      me.trust = root.RBC27CareerSocial?.trust(s);
      depth = B.competition(s,k,me,rivals);
    } else depth = B.room(s,k,me,rivals);
    var plan = B.rotation(s, k, depth, weekKey(m), eligibleForSnap(m, p) && !(s.suspended > 0), C.get(p, 'condition'));
    return {plan:plan, depth:depth, player:p};
  }
  // Pregame: decide who starts this week (again after a pregame card).
  function decideStarter(m) {
    var s = C.state(m), key = weekKey(m);
    if (!s || !B) return;
    var r = qbRoom(m);
    if (!r) return;
    var was = s.depth && s.depth.benched;
    s.depth = {key: key, benched: r.benched, gap: r.gap, rival: r.best ? r.best.name : ''};
    C.save(s, m);
    if (r.benched && !was) news(m, E.line('lostJob', vars(m, s, {rival: s.depth.rival})));
    else if (!r.benched && was) news(m, E.line('wonJob', vars(m, s, {rival: s.depth.rival})));
  }
  function noteKickoff(m) {
    var life=C.state(m),player=C.player(m);
    if(life&&C.exists(player)){
      var stars=Math.max(1,Math.min(5,Math.round(Number(life.ability)||Number(life.stars)||3)));
      C.set(player,'max_speed',10);C.set(player,'speed',5+stars);
    }
    try { decideStarter(m); } catch (e) { C.warn('starter', e); }
    var b = false;
    try { b = !!root.gml_Script_s_qb_mode_benched_status(m, m); } catch (_) {}
    var key = weekKey(m);
    kickoff = {key: key, benched: b, counted: kickoff.key === key && kickoff.counted};
  }
  RBC27.modifiers('dilemma.playerPrematch').add(OWNER, function (handled, m) {
    if (handled || !C.playerSeason(m) || m.gmlprematch_dilemma_done) return handled;
    if (Number(m.gmlweek) === 0) return false;
    if (root.RBC27ProLeague?.careerStatus(m)) return !!root.RBC27CareerScreen?.open();
    if (Number(m.gmlweek) === 1 && Number(m.gmlyear) === 1) return false;
    if (!(Number(m.gmlweek) <= Number(m.gmllast_week_regular))) return false;
    if (!careerCard(m)) return false;
    m.gmlprematch_dilemma_done = true;
    return true;
  });
  RBC27.hook('s_do_prematch_dilemma_qb', OWNER, function (native) {
    return function (inst, other) {
      try {
        var m = C.master();
        if (C.playerSeason(m) && root.RBC27ProLeague?.careerStatus(m)) {
          root.RBC27CareerScreen?.open();
          return true;
        }
        if (m && C.active()) noteKickoff(m);
        if (m && C.active() && !(Number(m.gmlyear) === 1 && Number(m.gmlweek) === 1)) {
          if (careerCard(m)) { m.gmlprematch_dilemma_done = true; return true; }
        }
      } catch (e) { C.warn('prematch card', e); pending = null; }
      // Signed players already went through dilemma.playerPrematch.
      // A week without a player event continues directly into the game.
      if (m && C.signedPlayer(m)) return false;
      return native.apply(this, arguments);
    };
  });
  // After the game: your press conference, not the coach's. The native one
  // asks the head coach about a random player and costs coach credits.
  function pressCard(m) {
    var s = C.state(m), p = C.qb(m);
    if (!s || !p || !E.PRESS) return false;
    var f = root.gml_Script_s_get_human_fixture_by_week(m, m, m.gmlweek);
    var res = C.exists(f) ? String(C.get(f, 'human_win') || '') : '';
    var rating = Number(root.gml_Script_s_get_match_rating(m, m, p)) || 0;
    var tag = rating >= 7 ? 'good' : rating < 4 ? 'bad' : res === 'win' ? 'win' : res === 'loss' ? 'loss' : '';
    var pool = E.PRESS.filter(function (e) { return e.when === tag; });
    if (!pool.length || Math.random() < C.knob('crPressSkip')) return false;
    var ev = pool[Math.floor(Math.random() * pool.length)];
    var hs = C.exists(f) ? Number(C.get(f, 'home_score')) || 0 : 0, as = C.exists(f) ? Number(C.get(f, 'away_score')) || 0 : 0;
    var v = vars(m, s, {score: Math.max(hs, as) + '-' + Math.min(hs, as)});
    pending = {kind: 'press', event: null, choices: [ev.a, ev.b], vars: v};
    showCard(m, ev.title, E.fill(ev.text, v), ev.a, ev.b);
    return true;
  }
  // dynasty/dilemmas.js owns s_do_postmatch_dilemma; in the career this
  // takes the interview over (return true) and the native one never runs.
  RBC27.modifiers('dilemma.postmatch').add(OWNER, function (handled) {
    if (handled) return;
    try {
      var m = C.master();
      if (!C.playerSeason(m)) return;
      var benched = C.signedPlayer(m) && kickoff.key === weekKey(m) && kickoff.benched;
      try { benched = benched || !!root.gml_Script_s_qb_mode_benched_status(m, m); } catch (_) {}
      if (benched || !pressCard(m)) root.gml_Script_s_play(m, m, 1);
      return true;
    } catch (e) { C.warn('press card', e); pending = null; }
  });
  // dynasty/dilemmas.js owns s_dilemma_choice; a career card's answer is
  // taken here (return true) before the owner or the native handler sees it.
  RBC27.modifiers('dilemma.answer').add(OWNER, function (handled, ctx) {
    if (handled) return;
    var m = C.master();
    if (pending && m && C.exists(m.gmlmap_dilemma) && Number(C.get(m.gmlmap_dilemma, 'rb_career')) === 1) {
      try { choose(m, Number(ctx && ctx.answer) || 1); return true; } catch (e) { C.warn('choice', e); pending = null; }
    }
  });

  // Suspended (or resting an injury by choice): sit the game. 1 = the coach's
  // call, which is what the native screens say for any benching.
  RBC27.hook('s_qb_mode_benched_status', OWNER, function (native) {
    return function () {
      var r = native.apply(this, arguments);
      try {
        if (!r && C.active()) {
          var s = C.state(), m = C.master();
          if (s && s.suspended > 0) return 1;
          // Lost the QB battle this week (career-battle.js).
          if (s && m && s.depth && s.depth.benched && s.depth.key === weekKey(m)) return 1;
        }
      } catch (_) {}
      return r;
    };
  });

  // Read the selected player's own native counters. The same rules grade
  // a played high school game, a simulated game and a college game.
  function readLine(p,s,win){
    var S=root.RBC27CareerSenior;
    var line=S.statLine(s&&s.position||'QB',function(key){return C.get(p,key);});
    line.rating=S.performance(line);line.win=!!win;line.rush=line.rushYds||0;
    return line;
  }
  function developPlayer(m,s,line,key){
    if(s.lastDevelopmentWeek===key)return;
    var p=C.player(m),S=root.RBC27CareerSenior;if(!p)return;
    if (C.signedPlayer(m)) root.RBC27CareerDevelopment?.earnGame(s,line,key);
    var floors=s.development?.floors || {};
    var old=Number(s.ability)||Math.max(1,Math.min(5,C.bars(p)/2));
    var next=S.develop(old,line.rating);
    var delta=Math.round(next*2)-Math.round(old*2);
    if(delta)['skill','strength','stamina'].forEach(function(k){
      var max=Number(C.get(p,'max_'+k))||10;
      C.set(p,k,Math.max(floors[k]||1,Math.min(max,Number(C.get(p,k))+delta)));
    });
    s.ability=next;s.stars=Math.max(1,Math.min(5,Math.round(next)));
    C.set(p,'max_speed',10);C.set(p,'speed',Math.max(floors.speed||1,5+s.stars));
    s.lastDevelopmentWeek=key;
  }

  // ---- After a game ------------------------------------------------------------
  function backfillRushing(m,s,line){
    var season=s.season;
    if(line.position!=='RB'||!season||!season.g||season.recYds!==undefined)return;
    var p=C.player(m);
    if(!C.exists(p))return;
    var yds=Math.max(0,(Number(C.get(p,'season_rush_yards'))||0)-(line.rushYds||0));
    var td=Math.max(0,(Number(C.get(p,'season_rush_touchdowns'))||0)-(line.rushTd||0));
    season.recYds=season.yds||0;season.rushYds=yds;season.rushTd=td;
    season.yds=season.recYds+yds;season.td=(season.td||0)+td;
  }

  RBC27.matchEnd.listen(OWNER, {
    before: function () {
      try {
        var m = C.master(), c = RBC27.controller();
        if (!C.playerSeason(m) || !c || !c.gmlteam_score) return null;
        var p = C.qb(m), human = Number(c.gmlhuman_team);
        if (!p) return null;
        var us = Number(c.gmlteam_score[human]) || 0, them = Number(c.gmlteam_score[1 - human]) || 0;
        var snaps = root.RBC27CareerMatchday?.playedSnaps(c);
        var benched = snaps != null ? snaps === 0 : kickoff.key === weekKey(m) && kickoff.benched;
        // Your line, read before the native full time files it away.
        var line=readLine(p,C.state(m),us>them);
        var opp = context(m).opp;
        line.rival = isRival(m, opp);
        return {benched: benched, line: line};
      } catch (e) { C.warn('match before', e); return null; }
    },
    after: function (ctx, before) {
      try {
        var m = C.master();
        if (!before || !C.playerSeason(m)) return;
        var s = C.state(m), k = C.knobs();
        if (!s) return;
        var v = vars(m, s);
        // Benched games are counted at the week rollover (a simmed game
        // never reaches full time here).
        if (before.benched) {
          if (C.signedPlayer(m)) kickoff = {key: weekKey(m), benched: true, counted: false};
          return;
        }
        if (kickoff.key !== weekKey(m)) kickoff = {key: weekKey(m), benched: false, counted: true};
        else kickoff.counted = true;
        backfillRushing(m,s,before.line);
        L.game(s,k,before.line);
        developPlayer(m,s,before.line,weekKey(m));
        if (B) B.afterGame(s, k, before.line.rating);
        var r = before.line.rating;
        news(m, E.line(r >= 9 ? 'radioGreat' : r >= 4 ? 'radioGood' : 'radioBad', v));
        C.save(s, m);
      } catch (e) { C.warn('match after', e); }
    }
  });

  // ---- Week rollover ----------------------------------------------------------------
  RBC27.week.listen(OWNER, {
    before: function (ctx) {
      var m = ctx.master;
      if (!C.playerSeason(m)) return null;
      var played = true, benched = false;
      try { played = !root.gml_Script_s_is_bye_week(m, m, Number(m.gmlweek)); } catch (_) {}
      var key = weekKey(m);
      benched = played && kickoff.key === key && kickoff.benched && !kickoff.counted;
      var s=C.state(m),p=C.player(m),line=null;
      if(played&&!benched&&p&&s&&s.lastDevelopmentWeek!==key){
        line=readLine(p,s,false);
        // The native quick-sim box score has already populated stat_*.
        // If the stats were cleared, don't fabricate another game line.
        var fields=Object.keys(line).filter(function(k){return !['rating','position','win','rush'].includes(k);});
        if(!fields.some(function(k){return Number(line[k])!==0;}))line=null;
        try{
          var fix=root.gml_Script_s_get_human_fixture_by_week(m,m,Number(ctx.week));
          if(line&&C.exists(fix)){
            var home=Number(C.get(fix,'home_team'))===Number(m.gmlmyteam_id);
            var a=Number(C.get(fix,'away_score')),b=Number(C.get(fix,'home_score'));
            if(Number.isFinite(a)&&Number.isFinite(b))line.win=home?b>a:a>b;
          }
        }catch(_){}
      }
      return {played:played,benched:benched,line:line,key:key};
    },
    after: function (ctx, before) {
      try {
        var m = ctx.master;
        if (!before || !C.playerSeason(m)) return;
        var s = C.state(m), k = C.knobs();
        if (!s) return;
        if (before.benched) { L.benchedWeek(s); news(m, E.line('radioBenched', vars(m, s))); }
        else if(before.line&&s.lastDevelopmentWeek!==before.key){backfillRushing(m,s,before.line);L.game(s,k,before.line);developPlayer(m,s,before.line,before.key);}
        var out = L.week(s, k, {year: ctx.year, week: ctx.week, played: before.played});
        if (B) B.week(s, k);
        C.save(s, m);
        applyNative(m, out.native);
        out.news.forEach(function (n) { news(m, E.line(n.key, vars(m, s, n.vars))); });
      } catch (e) { C.warn('week', e); }
    }
  });

  root.RBC27CareerWeek = {owner: OWNER, pending: function () { return pending; }, applyNative: applyNative, vars: vars, qbRoom: qbRoom, rotation: rotation, weekKey: weekKey, nilCard: nilCard,
    context: context, news: news, showCard: showCard,readLine:readLine,developPlayer:developPlayer,
    // Another career file's two-button card: onPick(1 | 2) shows what's next.
    custom: function (m, card) {
      pending = {kind: 'custom', onPick: card.onPick, choices: [card.a, card.b]};
      showCard(m, card.title, card.text, card.a, card.b);
    },
    // Console/testing: force a career card now (on the hub).
    card: function () { var m = C.master(); return m ? careerCard(m) : false; }};
})(typeof window !== 'undefined' ? window : globalThis);
