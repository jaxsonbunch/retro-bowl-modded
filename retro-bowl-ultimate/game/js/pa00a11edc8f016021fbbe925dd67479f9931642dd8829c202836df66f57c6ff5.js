/* RBC27 recruiting, game side: feeds recruit-core.js schools from the save,
 * keeps the pool in the save, runs one recruiting week each time the game
 * moves on a week, and hands Signing Day classes to the real rosters.
 * Offline college Dynasty, with shared Offer Day for freshmen and transfers.
 *
 * Who owns what:
 *   rules (interest, commits, rounds, Signing Day)   recruit-core.js
 *   reading schools, the save key, the weekly hook,
 *   replacing native Admissions, writing rosters      this file
 *   the screen                                        recruit-screen.js
 *   CPU classes outside your division                 dynasty-balance.js (unchanged)
 *
 * Timeline: the pool for next year's class is made at the start of a season
 * and recruited week by week. Native Admissions (week 1 of the next season)
 * becomes the offer rounds and Signing Day; the classes are written to the
 * rosters and the native "done" step (CPU classes elsewhere, rank update,
 * news, save) runs as before. Schools that signed here are marked with
 * rb_dynasty_last_class so the other class builders skip them.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27Recruiting) return;
  var RBC27 = root.RBC27, Core = root.RBC27RecruitCore, OWNER = 'dynasty/recruiting';
  var Eligibility = root.RBC27CollegeEligibility, GRAD_AGE = Eligibility.lastAge;
  if (!Core) { console.warn('[RBC27 recruiting] recruit-core.js missing'); return; }

  // ---- Knobs: every engine number, plus the roster cap --------------------
  var D = Core.DEFAULTS;
  var SHIPPED = {cap: D.cap, poolScale: D.poolScale, bidGain: D.bidGain, visitGain: D.visitGain,
    visitWeek: D.visitWeek, visitsPerWeek: D.visitsPerWeek, commitWeek: D.commitWeek, commitAt: D.commitAt,
    commitLead: D.commitLead, roundShare: D.roundShare, signAt: D.signAt, reachFloor: D.reachFloor, budgetScale: 1};
  RBC27.knobs('Recruiting + portal', [
    {key: 'readyWeeks', label: 'Ready to Sign: consecutive updates leading above the interest threshold', min: 1, max: 4, step: 1, base: D.readyWeeks},
    {key: 'readyStrongLead', label: 'Ready to Sign: lead needed to qualify in one update', min: D.round2Lead, max: 25, step: 1, base: D.readyStrongLead},
    {key: 'recruiting', label: 'Recruiting: shared prospect pool, weekly hours + visits, offer rounds, Signing Day', toggle: true, on: true, fixed: true},
    {key: 'cap', label: 'Recruiting: roster size every school recruits to', min: 20, max: D.cap, step: 1, base: SHIPPED.cap},
    {key: 'poolScale', label: 'Recruiting: prospects per open spot', min: 1, max: 2, step: 0.05, base: SHIPPED.poolScale},
    {key: 'budgetScale', label: 'Recruiting: hours budget (all schools)', min: 0.5, max: 2, step: 0.05, base: 1, pct: true},
    {key: 'bidGain', label: 'Recruiting: interest per hour spent', min: 0.4, max: 3, step: 0.1, base: SHIPPED.bidGain},
    {key: 'visitGain', label: 'Recruiting: interest from a home visit', min: 0, max: 30, step: 1, base: SHIPPED.visitGain},
    {key: 'visitWeek', label: 'Recruiting: first week of visits', min: 1, max: 10, step: 1, base: SHIPPED.visitWeek, fixed: true},
    {key: 'visitsPerWeek', label: 'Recruiting: visitors per home game', min: 1, max: 6, step: 1, base: SHIPPED.visitsPerWeek, fixed: true},
    {key: 'commitWeek', label: 'Recruiting: first week prospects commit', min: 1, max: 14, step: 1, base: SHIPPED.commitWeek, fixed: true},
    {key: 'commitAt', label: 'Recruiting: interest needed to commit', min: 40, max: 95, step: 1, base: SHIPPED.commitAt},
    {key: 'commitLead', label: 'Recruiting: lead over 2nd school needed to commit', min: 0, max: 40, step: 1, base: SHIPPED.commitLead},
    {key: 'roundShare', label: 'Recruiting: hours per offer round (share of season)', min: 0, max: 0.5, step: 0.01, base: SHIPPED.roundShare, pct: true, fixed: true},
    {key: 'signAt', label: 'Recruiting: Signing Day interest an uncommitted prospect needs', min: 0, max: 80, step: 1, base: SHIPPED.signAt, fixed: true},
    {key: 'reachFloor', label: 'Recruiting: how much your hours count on prospects far above your level', min: 0.1, max: 1, step: 0.05, base: SHIPPED.reachFloor, pct: true}
  ]);
  RBC27.feature({id: 'recruiting', area: 'dynasty', name: 'Recruiting revamp (shared pool)', default: true, online: 'off', tuning: SHIPPED});
  // Booked visits (recruit-core.js o.book): invite a prospect ahead for one
  // of your home games, only while you are in his top 3; CPU schools book
  // theirs too, so a weekend can be gone if you wait. Off: the old rule
  // (invite anyone for your next home game).
  RBC27.knobs('Recruiting + portal', [
    {key: 'visitBooking', label: 'Recruiting visits: book ahead on a home game, top 3 schools only (off = invite anyone for the next home game)', toggle: true, on: true, fixed: true}
  ]);
  RBC27.feature({id: 'visitBooking', area: 'dynasty', name: 'Booked recruiting visits', default: true, online: 'off'});
  // Recruiting race (recruit-core.js RACE): hours on one player keep paying,
  // a school that outworks the field pulls ahead of it, and players above
  // your level cost more effort, and each high schooler narrows his list to
  // his top 5 and then 3 finalists (Core.CUTS). Replaces bidGain and
  // reachFloor above while on. Off: the old capped interest meter.
  var RACE = Core.RACE, RACE_KNOBS = {racePull: 'pull', raceBidPow: 'bidPow', raceTaperAt: 'taperAt', raceReachFall: 'reachFall'};
  RBC27.knobs('New features (test)', [
    {key: 'recruitingRace', label: 'Recruiting race: effort decides who leads (hours keep paying, rivals fall back when you outwork them)', toggle: true, on: true},
    {key: 'racePull', label: 'Recruiting race: share of the field\'s gain each school loses every week', min: 0, max: 1, step: 0.05, base: RACE.pull, pct: true},
    {key: 'raceBidPow', label: 'Recruiting race: how hours add up on one player (0.5 = square root, 1 = straight)', min: 0.5, max: 1, step: 0.05, base: RACE.bidPow, plain: true},
    {key: 'raceTaperAt', label: 'Recruiting race: interest where gains start to slow', min: 50, max: 95, step: 1, base: RACE.taperAt},
    {key: 'raceReachFall', label: 'Recruiting race: how fast hours lose value on players above your level', min: 1, max: 8, step: 0.5, base: RACE.reachFall, plain: true},
    {key: 'raceTop5Week', label: 'Recruiting race: week a recruit cuts his list to 5 schools (0 = never)', min: 0, max: 12, step: 1, base: Core.CUTS[0][0]},
    {key: 'raceTop3Week', label: 'Recruiting race: week a recruit names his 3 finalists (0 = never)', min: 0, max: 13, step: 1, base: Core.CUTS[1][0]}
  ]);
  RBC27.feature({id: 'recruitingRace', area: 'dynasty', name: 'Recruiting race', default: true, online: 'off',
    tuning: {racePull: RACE.pull, raceBidPow: RACE.bidPow, raceTaperAt: RACE.taperAt, raceReachFall: RACE.reachFall,
      raceTop5Week: Core.CUTS[0][0], raceTop3Week: Core.CUTS[1][0]}});
  var PORTAL = {portalRate: .2, portalStarters: .03, portalUserMax: 2, portalShare: D.portalShare};
  RBC27.knobs('Recruiting + portal', [
    {key: 'transferPortal', label: 'Transfer portal: 2 weeks before the offer rounds (needs Recruiting on)', toggle: true, on: true, fixed: true},
    {key: 'portalRate', label: 'Portal: share of backups (2+ stars, with eligibility remaining) who enter', min: 0, max: 0.6, step: 0.01, base: PORTAL.portalRate, pct: true, fixed: true},
    {key: 'portalStarters', label: 'Portal: share of starters who enter', min: 0, max: 0.2, step: 0.01, base: PORTAL.portalStarters, pct: true, fixed: true},
    {key: 'portalUserMax', label: 'Portal: most of your players who can leave a year', min: 0, max: 6, step: 1, base: PORTAL.portalUserMax, fixed: true},
    {key: 'portalShare', label: 'Portal: hours per portal week (share of season)', min: 0, max: 0.4, step: 0.01, base: PORTAL.portalShare, pct: true, fixed: true}
  ]);
  RBC27.feature({id: 'transferPortal', area: 'dynasty', name: 'Transfer portal', default: true, online: 'off', tuning: PORTAL});
  // Portal wants (portal-wants.js): players enter because the season missed
  // what they wanted (the ball, the offense, playing time, winning, a bigger
  // stage), losing, a new coach or low morale. Off: the flat rates above.
  var Wants = root.RBC27PortalWants, WANT_KEYS = Wants ? Wants.DEFAULTS : {};
  RBC27.knobs('Recruiting + portal', [
    {key: 'portalWants', label: 'Portal wants: players leave over what they wanted (carries, offense, playing time, winning, a bigger stage, morale, a new coach)', toggle: true, on: true, fixed: true},
    {key: 'wantBase', label: 'Portal wants: chance a happy player still leaves', min: 0, max: 0.2, step: 0.01, base: WANT_KEYS.base, pct: true},
    {key: 'wantSpread', label: 'Portal wants: extra chance at full unrest (x unrest squared)', min: 0, max: 2, step: 0.05, base: WANT_KEYS.spread, plain: true},
    {key: 'wantTeamMax', label: 'Portal wants: most players a CPU school loses a year', min: 1, max: 6, step: 1, base: WANT_KEYS.teamMax, fixed: true},
    {key: 'wantUserMax', label: 'Portal wants: most of your players who can leave a year', min: 0, max: 6, step: 1, base: WANT_KEYS.userMax, fixed: true}
  ]);
  RBC27.feature({id: 'portalWants', area: 'dynasty', name: 'Portal wants', default: true, online: 'off',
    tuning: {wantBase: WANT_KEYS.base, wantSpread: WANT_KEYS.spread, wantTeamMax: WANT_KEYS.teamMax, wantUserMax: WANT_KEYS.userMax}});
  function wantsOn(m) { return !!Wants && portalOn(m) && RBC27.on('portalWants'); }
  function wantOptions() {
    var v = function (k, d) { var x = RBC27.value('portalWants', k); return x == null ? d : Number(x); };
    return {base: v('wantBase', WANT_KEYS.base), spread: v('wantSpread', WANT_KEYS.spread),
      teamMax: v('wantTeamMax', WANT_KEYS.teamMax), userMax: v('wantUserMax', WANT_KEYS.userMax)};
  }
  function portalOn(m) { return active(m) && RBC27.on('transferPortal'); }
  RBC27.feature({id: 'recruitingOffers', area: 'dynasty', name: 'Shared Offer Day',
    default: true, online: 'off', tuning: {readyWeeks: D.readyWeeks, readyStrongLead: D.readyStrongLead}});
  function options() {
    var o = {};
    Object.keys(SHIPPED).forEach(function (k) { var v = RBC27.value('recruiting', k); o[k] = v == null ? SHIPPED[k] : Number(v); });
    o.cap = clamp(Math.round(o.cap), 20, D.cap);
    o.book = RBC27.on('visitBooking') ? 1 : 0;
    o.recruitingOffers = RBC27.on('recruitingOffers');
    if (RBC27.on('recruitingRace')) {
      Object.keys(RACE).forEach(function (k) { o[k] = RACE[k]; });
      Object.keys(RACE_KNOBS).forEach(function (k) { var v = RBC27.value('recruitingRace', k); if (v != null) o[RACE_KNOBS[k]] = Number(v); });
      var w5 = RBC27.value('recruitingRace', 'raceTop5Week'), w3 = RBC27.value('recruitingRace', 'raceTop3Week');
      o.cuts = [[w5 == null ? Core.CUTS[0][0] : +w5, 5], [w3 == null ? Core.CUTS[1][0] : +w3, 3]].filter(function (c) { return c[0] > 0; });
      if (!o.cuts.length) o.cuts = null;
    }
    o.readyWeeks = RBC27.value('recruitingOffers', 'readyWeeks');
    o.readyStrongLead = RBC27.value('recruitingOffers', 'readyStrongLead');
    Object.keys(PORTAL).forEach(function (k) { var v = RBC27.value('transferPortal', k); o[k] = v == null ? PORTAL[k] : Number(v); });
    // Your hours only (recruit-core bidFor); CPU schools keep bidGain.
    var me = RBC27.modifiers && typeof RBC27.master === 'function' ? RBC27.master() : null;
    var gain = me ? Number(RBC27.modifiers('recruiting.userInterestGain').apply(1, {master: me})) : 1;
    o.userGain = gain > 0 ? gain : 1;
    return o;
  }

  function userOptions(m) {
    var o = options(), S = split(m);
    if (S) o.userPos = S.user;
    o.userVisitLimit = function (limit, week, processing) {
      return RBC27.modifiers('recruiting.visitLimit').apply(limit, {master:m, week:week, processing:processing});
    };
    o.extraVisitBooked = function (week) {
      RBC27.modifiers('recruiting.extraVisitBooked').apply(null, {master:m, week:week});
    };
    return o;
  }

  // ---- Reading the game ----------------------------------------------------
  var SLOTS = ['QB','RB','WR','WR','WR','TE','OL','OL','OL','OL','OL','DL','DL','DL','DL','OLB','OLB','MLB','DB','DB','S','S','K','P'];
  var NATIVE = {QB: 1, RB: 2, TE: 3, WR: 4, OL: 5, DL: 6, OLB: 7, MLB: 7, DB: 8, S: 9, K: 10, P: 10};
  var ROLE = {1: 'QB', 2: 'RB', 3: 'TE', 4: 'WR', 5: 'OL', 6: 'DL', 7: 'OLB', 8: 'DB', 9: 'S', 10: 'K', 11: 'K'};
  function exists(t) { return !!(t && t !== -4 && root.ds_exists(t, 1)); }
  function get(t, k) { return root.ds_map_find_value(t, k); }
  function set(t, k, v) { root.ds_map_set(t, k, v); }
  function num(t, k, d) { var v = Number(get(t, k)); return Number.isFinite(v) ? v : d; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, Number(v) || 0)); }
  function coachDynasty(m) {
    try { return !!(m && !m.rbHS && m.gmlco_mode && !m.gmlqb_mode && !(root.global && root.global.gmlexhibition)); }
    catch (_) { return false; }
  }
  function active(m) { return RBC27.on('recruiting') && !RBC27.online() && coachDynasty(m); }
  function admissionsDue(m) {
    return Number(m.gmlyear) > 1 && Number(m.gmlweek) === 1 && Number(m.gmlcollege_admissions_draft_round) > 0;
  }
  function teamById(m, uid) { try { return root.gml_Script_s_get_team_by_id(m, m, uid); } catch (_) { return null; } }
  function division(m, t) { try { return Number(root.gml_Script_s_get_subdivision(m, m, t)) || 0; } catch (_) { return 0; } }
  function eachTeam(m, fn) {
    for (var i = 0; i < root.ds_list_size(m.gmlteamlist); i++) {
      var t = root.ds_list_find_value(m.gmlteamlist, i);
      if (exists(t)) fn(t);
    }
  }
  // Who is on a roster now: [{pos, age}] (CPU JSON roster or your native list).
  function rosterOf(m, t) {
    if (Number(get(t, 'uid')) === Number(m.gmlmyteam_id)) {
      var out = [];
      for (var i = 0; i < root.ds_list_size(m.gmlroster); i++) {
        var p = root.ds_list_find_value(m.gmlroster, i);
        if (!exists(p)) continue;
        var r = String(get(p, 'rb_depth_pos') || '');
        var bars = ['speed', 'strength', 'skill', 'stamina'].reduce(function (a, k) { return a + num(p, k, 3); }, 0);
        out.push({pos: SLOTS.indexOf(r) >= 0 ? r : ROLE[num(p, 'position', 0)] || '', age: num(p, 'age', 18),
          stars: num(p, 'rb_nil_stars', 0) || bars / 8, bars: bars, ref: String(get(p, 'rb_dynasty_id') || ''), name: String(get(p, 'lname') || '')});
      }
      return out;
    }
    var ros = typeof root.rb_dynasty_from_team === 'function' ? root.rb_dynasty_from_team(t) : null;
    return (Array.isArray(ros) ? ros : []).filter(Boolean).map(function (p) {
      return {pos: p.pos, age: Number(p.age) || 18, stars: Number(p.stars) || 0, ref: String(p.id || ''),
        bars: (Number(p.rbSpeed) || 3) + (Number(p.rbStrength) || 3) + (Number(p.rbSkill) || 3) + (Number(p.rbStamina) || 3)};
    });
  }
  // Count returning starters and room for one backup at each non-specialist
  // position. Draft exits are reflected in the roster after rollover.
  function rosterNeeds(roster) {
    var slots = {}, have = {}, starters = {}, depth = {};
    SLOTS.forEach(function (r) { slots[r] = (slots[r] || 0) + 1; });
    roster.forEach(function (p) { have[p.pos] = (have[p.pos] || 0) + 1; });
    Object.keys(slots).forEach(function (r) {
      var count = have[r] || 0;
      if (slots[r] > count) starters[r] = slots[r] - count;
      if (r !== 'K' && r !== 'P' && slots[r] + 1 > count) depth[r] = slots[r] + 1 - count;
    });
    return {starters: starters, depth: depth};
  }
  // inSeason: spots this class can fill = the cap minus players who stay.
  // At Admissions the rollover has already removed the graduates.
  function schoolOf(m, t, o, inSeason, departing) {
    var roster = rosterOf(m, t), year = Number(m.gmlyear) || 1;
    var returning = inSeason ? roster.filter(function (p) { return !Eligibility.finalSeason(p.age); }) : roster;
    var nextRoster = returning;
    if (departing.length) {
      var leaving = new Set(departing);
      nextRoster = returning.filter(function (p) { return !leaving.has(p.ref); });
    }
    var need = rosterNeeds(nextRoster);
    var staying = returning.length;
    var prestige = num(t, 'rb_nil_prestige', 50);
    // Recruiting reads a coach perk here; the school's real prestige is untouched.
    if (RBC27.modifiers && Number(get(t, 'uid')) === Number(m.gmlmyteam_id))
      prestige = clamp(Number(RBC27.modifiers('recruiting.userPrestige').apply(prestige, {master: m})) || prestige, 0, 100);
    var prev = root.ds_map_exists(t, 'rb_recruit_prev_success') ? clamp(get(t, 'rb_recruit_prev_success'), 0, 1) : .35;
    var w = num(t, 'wins', 0), l = num(t, 'losses', 0);
    var success = w + l >= 3 ? .5 * prev + .5 * w / (w + l) : prev;
    var since = num(t, 'rb_coach_since', year - 3);
    var budget = typeof root.rb_nil_budget_for_team === 'function' ? Number(root.rb_nil_budget_for_team(m, t)) || 0 : 300;
    return {uid: Number(get(t, 'uid')), name: String(get(t, 'name') || ''), tla: String(get(t, 'tla') || ''),
      prestige: prestige, success: success, state: String(get(t, 'state') || ''),
      open: clamp(o.cap - staying, inSeason ? 2 : 0, 10) + departing.length,
      walkOnOpen: Math.max(0, Math.min(o.cap, SLOTS.length) - staying + departing.length),
      needs: need.starters, depthNeeds: need.depth,
      stability: clamp((year - since) / 6, 0, 1), atmosphere: clamp(.7 * (prestige - 20) / 80 + .3 * success, 0, 1),
      budget: Math.round(budget * o.budgetScale), conference: num(t, 'conference', 0)};
  }
  // Every school's home weeks this season ({uid: [week]}; neutral sites
  // don't count), for booked visits.
  function homeWeeksAll(m) {
    var out = {};
    for (var i = 0; i < root.ds_list_size(m.gmlschedule); i++) {
      var f = root.ds_list_find_value(m.gmlschedule, i);
      if (!exists(f) || get(f, 'neutral_site')) continue;
      var h = Number(get(f, 'home_team')), w = Number(get(f, 'week'));
      if (Number.isFinite(h) && Number.isFinite(w)) (out[h] = out[h] || []).push(w);
    }
    Object.keys(out).forEach(function (k) { out[k].sort(function (a, b) { return a - b; }); });
    return out;
  }
  // Your home games still to play: [{week, opp (team map), played}].
  function homeGames(m) {
    var me = Number(m.gmlmyteam_id), now = Number(m.gmlweek) || 0, out = [];
    for (var i = 0; i < root.ds_list_size(m.gmlschedule); i++) {
      var f = root.ds_list_find_value(m.gmlschedule, i);
      if (!exists(f) || get(f, 'neutral_site') || Number(get(f, 'home_team')) !== me) continue;
      var w = Number(get(f, 'week'));
      if (w < now) continue;
      var opp = teamById(m, Number(get(f, 'away_team')));
      out.push({week: w, opp: exists(opp) ? String(get(opp, 'tla') || get(opp, 'name') || '') : '', oppName: exists(opp) ? String(get(opp, 'name') || '') : ''});
    }
    return out.sort(function (a, b) { return a.week - b.week; });
  }
  // Your division's schools (the pool is shared by them).
  function schools(m, inSeason) {
    var o = options(), me = teamById(m, m.gmlmyteam_id), d = exists(me) ? division(m, me) : 0, out = [];
    if (d < 1) return out;
    var homes = homeWeeksAll(m);
    // A portal player who committed to another school is a projected
    // opening: his old school can recruit a replacement right away (he is
    // still on its roster until Signing Day writes the move). Players still
    // deciding don't count yet; freshmen and transfers share the spots.
    var cur = inSeason ? null : mine(m);
    var away = {};
    if (cur) cur.prospects.forEach(function (p) {
      if (p.kind === 'T' && (p.status === 1 || p.status === 2) && p.to !== p.from) (away[p.from] = away[p.from] || []).push(p.ref);
    });
    eachTeam(m, function (t) {
      if (Number(get(t, 'active')) === 0 || division(m, t) !== d) return;
      var sc = schoolOf(m, t, o, inSeason, away[Number(get(t, 'uid'))] || []);
      sc.homeWeeks = homes[sc.uid] || [];
      out.push(sc);
    });
    return out;
  }

  // ---- What you need next season (the RECOMMENDED tab) ------------------------
  // Per position: starting slots minus capable players who stay (within a star of your roster's middle player;
  // in season, only players in their final year must leave), minus players committed to you, minus your
  // portal players committed elsewhere. A position with no backup behind
  // its starters counts as a depth need. best = bars of your best player
  // who stays there (a transfer above it would start).
  function needs(m) {
    var me = teamById(m, m.gmlmyteam_id), cur = mine(m);
    if (!exists(me) || !cur) return [];
    var inSeason = cur.stage === 'season', uid = Number(m.gmlmyteam_id);
    var gone = {};
    cur.prospects.forEach(function (p) { if (p.kind === 'T' && p.from === uid && p.status >= 1 && p.status <= 2 && p.to !== uid) gone[p.ref] = 1; });
    var currentRoster = rosterOf(m, me);
    var roster = currentRoster.filter(function (p) { return !(inSeason && Eligibility.finalSeason(p.age)) && !gone[p.ref]; });
    var slots = {}, out = [];
    SLOTS.forEach(function (r) { slots[r] = (slots[r] || 0) + 1; });
    // Capable = within a star of the roster's middle player (2 stars at most),
    // so a small school's 1.5-star starter still counts.
    var st = roster.map(function (p) { return p.stars; }).sort(function (a, b) { return a - b; });
    var floor = Math.min(2, (st.length ? st[Math.floor(st.length / 2)] : 2) - 1);
    Object.keys(slots).forEach(function (pos) {
      var here = roster.filter(function (p) { return p.pos === pos; });
      var capable = here.filter(function (p) { return p.stars >= floor; }).length;
      var signed = cur.prospects.filter(function (p) { return p.to === uid && (p.status === 1 || p.status === 2) && p.pos === pos; }).length;
      var graduating = inSeason ? currentRoster.filter(function (p) { return p.pos === pos && Eligibility.finalSeason(p.age); }) : [];
      var start = Math.max(0, slots[pos] - capable - signed);
      var depth = start ? 0 : here.length + signed <= slots[pos] ? 1 : 0;
      out.push({pos: pos, start: start, depth: depth, leaving: graduating.length, have: here.length, signed: signed,
        graduating: graduating, returning: here,
        best: here.reduce(function (a, p) { return Math.max(a, p.bars || 0); }, 0)});
    });
    return out.sort(function (a, b) { return b.start - a.start || b.depth - a.depth || SLOTS.indexOf(a.pos) - SLOTS.indexOf(b.pos); });
  }

  // ---- The pool and the save -------------------------------------------------
  // One pool per save, kept as a compact text key in the save file
  // (savegame / rbc27_recruit_pool), written with the year key like
  // dynamic-schedule.js does with its seed. ~60 bytes a prospect.
  var KEY = 'rbc27_recruit_pool', pool = null;
  function saveSeed(m) { return Number(m.gmlschedule_seed) || 1; }
  function mine(m) {
    if (!pool) return null;
    if (pool.seed !== saveSeed(m)) { pool = null; return null; } // a different save
    return Core.syncCuts(pool, options());
  }
  function namePool(m, p) {
    try {
      var f = String(root.gml_Script_s_get_random_first_name(m, m, 1) || ''), l = String(root.gml_Script_s_get_random_last_name(m, m) || '');
      if (f && l) p.name = (f + ' ' + l).replace(/[,|;#="]/g, '');
    } catch (_) {}
  }
  // The class you recruit during season `year` signs at the next Admissions.
  function generatePool(m, year, list, o) {
    var gems = root.RBC27RecruitGems;
    var useGems = gems && gems.active(m);
    var generated = Core.generate({seed: saveSeed(m), year: year, schools: list, userUid: Number(m.gmlmyteam_id),
      options: o, pickGem: useGems ? gems.pick : null});
    if (useGems) gems.seedClass(generated, Core.hash);
    return generated;
  }
  function ensure(m) {
    if (!active(m) || admissionsDue(m)) return null;
    var year = Number(m.gmlyear) || 1, cur = mine(m);
    // Only the Admissions entry point can use last year's pool. Once the
    // season starts, a leftover offseason pool would give the weekly board
    // an offer round's hours and prevent the weekly recruiting tick.
    // follow() drops the pool when the new job is in another division; the
    // fresh pool below then belongs to the new school.
    if (cur && cur.year === year && cur.stage === 'season') { follow(m, cur); if (pool) return pool; }
    var list = schools(m, true);
    if (!list.length) return null;
    var o = options();
    pool = generatePool(m, year, list, o);
    pool.seed = saveSeed(m);
    pool.prospects.forEach(function (p) { namePool(m, p); });
    console.info('[RBC27 recruiting] new pool: ' + pool.prospects.length + ' prospects for ' + list.length + ' schools');
    return pool;
  }
  // You took another job: your old school keeps the commits it has; the
  // prospects keep half the interest they had in you.
  function follow(m, cur) {
    var uid = Number(m.gmlmyteam_id);
    if (cur.user.uid === uid) return;
    var list = schools(m, true);
    if (!list.some(function (s) { return s.uid === cur.user.uid; }) || !list.some(function (s) { return s.uid === uid; })) {
      pool = null; return; // new division: next season starts a new pool
    }
    var old = cur.user.uid;
    cur.prospects.forEach(function (p) {
      var asSuitor = Core.interestOf(p, uid, -1);
      p.suitors = p.suitors.filter(function (s) { return s[0] !== uid; });
      if (p.suitors.length < Core.DEFAULTS.suitors) p.suitors.push([old, p.user]);
      p.user = Math.max(asSuitor, p.user * .5);
      delete p.ready;
      delete p.leadWeeks;
      delete p.offerResult;
      p.board = 0;
    });
    cur.user.uid = uid; cur.user.alloc = {}; cur.user.visits = [];
  }
  // The pool is a save field (html5game/mod/dynasty/save-fields.js).
  RBC27.saveFields.add('recruitPool', {
    save: function (io) { var m = RBC27.master(); io.string(KEY, m && mine(m) ? Core.encode(pool) : ''); },
    load: function (io) {
      try { pool = Core.decode(String(io.string(KEY, '') || '')); } catch (_) { pool = null; }
    }
  });

  // Each school keeps its reports for the class, even if the staff changes.
  // These are separate from shared prospect scouting and carry no interest.
  var SCOUT_LIMIT = 3, scoutReports = null;
  RBC27.saveFields.add('coordinatorScoutReports', {
    fresh: function () { scoutReports = null; },
    save: function (io) { io.string('rbc27_coordinator_scout_reports', scoutReports ? JSON.stringify(scoutReports) : ''); },
    load: function (io) {
      try { scoutReports = JSON.parse(io.string('rbc27_coordinator_scout_reports', '') || 'null'); }
      catch (_) { scoutReports = null; }
    }
  });
  function scoutReport(m, p) {
    var cur = active(m) && mine(m), position = p && NATIVE[p.pos];
    if (!cur || !position || p.kind === 'T' || cur.user.uid !== Number(m.gmlmyteam_id))
      return {known: false, left: 0};
    var side = position <= 5 ? 102 : 101;
    var year = cur.year, school = cur.user.uid, key = p.id + ':' + p.name;
    var schools = scoutReports && scoutReports.year === year && scoutReports.schools;
    var team = schools && schools[school], reports = team && team[side];
    if (!Array.isArray(reports)) reports = [];
    var known = reports.indexOf(key) !== -1, left = 0;
    if (!known && p.status === 0 && (p.scout || 0) < 2 && cur.stage === 'season' &&
        !admissionsDue(m) && !Core.isOut(p, school) && reports.length < SCOUT_LIMIT) {
      var staff = root.gml_Script_s_get_staff(m, m, side);
      if (exists(staff) && num(staff, 'trait', 0) === 9) left = SCOUT_LIMIT - reports.length;
    }
    return {known: known, left: left, side: side};
  }
  function useScoutReport(m, id) {
    var cur = active(m) && mine(m);
    var p = cur && cur.prospects.find(function (prospect) { return prospect.id === id; });
    if (!p) return false;
    var report = scoutReport(m, p);
    if (!report.left) return false;
    if (!scoutReports || scoutReports.year !== cur.year || !scoutReports.schools)
      scoutReports = {year: cur.year, schools: {}};
    var schools = scoutReports.schools, school = cur.user.uid;
    var team = schools[school] || (schools[school] = {});
    var reports = team[report.side] || (team[report.side] = []);
    reports.push(p.id + ':' + p.name);
    return true;
  }

  // ---- One week ------------------------------------------------------------------
  // Runs as the game moves on a week (played game, Quick Sim or bye), before
  // the week number goes up. A played game noted the crowd at full time.
  var live = null;
  if (RBC27.matchEnd) RBC27.matchEnd.listen(OWNER, {before: function () {
    var m = RBC27.master();
    if (!active(m)) return;
    var pulse = 0;
    try { pulse = root.RBC27Pulse ? Number(root.RBC27Pulse.level()) || 0 : 0; } catch (_) {}
    live = {year: Number(m.gmlyear), week: Number(m.gmlweek), pulse: pulse || .5};
  }});
  function gameOf(m, week) {
    var me = Number(m.gmlmyteam_id);
    for (var i = 0; i < root.ds_list_size(m.gmlschedule); i++) {
      var f = root.ds_list_find_value(m.gmlschedule, i);
      if (!exists(f) || Number(get(f, 'week')) !== week) continue;
      var home = Number(get(f, 'home_team')), away = Number(get(f, 'away_team'));
      if (home !== me && away !== me) continue;
      var ms = Number(get(f, home === me ? 'home_score' : 'away_score')), ts = Number(get(f, home === me ? 'away_score' : 'home_score'));
      if (!(ms >= 0 && ts >= 0)) return {played: false, scheduled: true};
      var opp = teamById(m, home === me ? away : home);
      var simmed = !(live && live.year === Number(m.gmlyear) && live.week === week);
      return {played: true, home: home === me && !get(f, 'neutral_site'), win: ms > ts, tie: ms === ts,
        ranked: exists(opp) && root.rb_crowd_rank(opp) > 0, rivalry: !!get(f, 'rivalry_name'),
        simmed: simmed, pulse: simmed ? 0 : live.pulse, score: ms + '-' + ts, opponent: exists(opp) ? String(get(opp, 'name')) : ''};
    }
    return {played: false};
  }
  var lastReport = null;
  // A coordinator (dynasty/coordinator-start.js answers 'recruiting.split'
  // with {user, staff, share}) recruits his side with his share of the
  // program's hours; the head coach spends the rest on the other side.
  function split(m) {
    var S = RBC27.modifiers ? RBC27.modifiers('recruiting.split').apply(null, {master: m}) : null;
    if (!S || !Array.isArray(S.user) || !Array.isArray(S.staff)) return null;
    var full = fullBudget(m), share = Math.max(0, Math.min(1, Number(S.share) || .5));
    return {user: S.user, staff: S.staff, budget: Math.round(full * (1 - share)), share: share};
  }
  function budgetFor(m) {
    var S = split(m), full = fullBudget(m);
    return S ? Math.round(full * S.share) : full;
  }
  function fullBudget(m) {
    var me = teamById(m, m.gmlmyteam_id);
    var b = exists(me) && typeof root.rb_nil_budget_for_team === 'function' ? Number(root.rb_nil_budget_for_team(m, me)) || 0 : 300;
    var base = Math.round(b * options().budgetScale), p = mine(m);
    return p && p.stage === 'season' && RBC27.modifiers ?
      RBC27.modifiers('recruiting.seasonBudget').apply(base, {master:m, seasonWeeks:Core.options(options()).seasonWeeks}) : base;
  }
  // Dilemmas can lower the budget after the previous week carried the
  // board forward. Reconcile before drawing the board or spending its bids.
  function available(m) {
    var p = mine(m);
    if (!p) return 0;
    var o = Core.options(options()), hours = Core.available(p, budgetFor(m), o);
    if (p.stage === 'season' || /^portal/.test(p.stage)) Core.fitPlan(p, hours, o);
    return hours;
  }
  // Auto recruiting is a player setting (GAMEPLAY page, menus/settings.js):
  // the core plays any week you leave empty like a CPU school would.
  function autoOn() { var st = root.RBC27Settings; return !!(st && st.on('autoRecruit')); }
  function runWeek(m) {
    var p = ensure(m);
    if (!p || p.stage !== 'season' || p.year !== (Number(m.gmlyear) || 1)) return null;
    var week = Number(m.gmlweek) || 0;
    if (week <= p.week && p.weekly) return null; // already ran this week
    var budget = budgetFor(m), o = Core.options(userOptions(m));
    Core.fitPlan(p, Core.available(p, budget, o), o);
    var coach = root.RBC27CoachDevelopment, coachOptions = {};
    if (coach && coach.rank(m, 'recruiter')) {
      var vacancies = new Set(needs(m).filter(function (n) { return n.start > 0; }).map(function (n) { return n.pos; }));
      coachOptions.coachVisit = function (base, prospect) {
        return RBC27.modifiers('recruiting.coachVisit').apply(base, {master: m, prospect: prospect, need: vacancies.has(prospect.pos)});
      };
    }
    var report = Core.week(p, Object.assign({week: week, schools: schools(m, true), budget: budget, game: gameOf(m, week),
      options: o, auto: autoOn(), split: split(m)}, coachOptions));
    report.game = gameOf(m, week);
    lastReport = report;
    if (report.commits.length || report.flips.length) {
      var me = Number(m.gmlmyteam_id);
      var yours = report.commits.filter(function (c) { return c.to === me; }).length;
      var lost = report.flips.filter(function (f) { return f.from === me; }).length;
      if (yours || lost) console.info('[RBC27 recruiting] week ' + week + ': ' + yours + ' committed to you, ' + lost + ' flipped away');
    }
    return report;
  }
  // The week's results are in and the week hasn't moved yet (dynasty/week-events.js owns the rollover).
  RBC27.week.listen(OWNER, {before: function (ctx) {
    try { if (active(ctx.master)) runWeek(ctx.master); }
    catch (e) { console.warn('[RBC27 recruiting] week skipped', e); }
    // Portal wants: the season so far, kept for the offseason portal.
    try { if (wantsOn(ctx.master) && ctx.week >= 3) snapshot(ctx.master); }
    catch (e) { console.warn('[RBC27 recruiting] portal moods skipped', e); }
  }});

  // ---- Admissions: offer rounds, Signing Day, rosters -----------------------
  // Native Admissions opens at week 1 of a new season (never year 1). With
  // recruiting on, the recruiting screen opens there instead.
  RBC27.hook('s_college_admissions_check_trigger', OWNER, function (previous) {
    return function (inst, other) {
      try {
        var m = RBC27.master();
        if (active(m) && admissionsDue(m) &&
            root.RBC27RecruitScreen && admissionsPool(m) && root.RBC27RecruitScreen.open('offseason')) return true;
      } catch (e) { console.warn('[RBC27 recruiting] falling back to native Admissions', e); }
      return previous.apply(this, arguments);
    };
  });
  // Offer Day borrows the native roster and player profiles, including cut
  // confirmation and roster restrictions. Only this visit owns Roster Back.
  var offerRoster = null;
  function rosterRefs(m) {
    var refs = new Set();
    for (var i = 0; i < root.ds_list_size(m.gmlroster); i++) {
      var player = root.ds_list_find_value(m.gmlroster, i);
      if (exists(player)) refs.add(nativeRef(player));
    }
    return refs;
  }
  // A trip that ends without its own Back press (another save loaded, the
  // pool replaced) still tells the screen, so the screen never waits for it.
  function abandon(trip) {
    if (offerRoster === trip) offerRoster = null;
    try { if (trip.onLost) trip.onLost(); } catch (err) { console.warn('[RBC27 recruiting] roster trip cleanup failed', err); }
  }
  function openOfferRoster(m, onReturn, onLost) {
    var cur = mine(m);
    if (!active(m) || !cur || cur.stage === 'signed') return false;
    var origin = root.g_pBuiltIn.get_current_room();
    // The runner keeps its room list as JSON_game.GMRooms (index = room asset).
    var roster = (root.JSON_game.GMRooms || []).findIndex(function (room) { return room && room.pName === 'rm_roster'; });
    if (roster < 0 || root.room_get_name(origin) === 'rm_roster') return false;
    // Only the recruiting screen starts a trip, and it is never open while a
    // trip is under way, so a trip still held here was abandoned.
    if (offerRoster) abandon(offerRoster);
    var trip = {master: m, pool: cur, origin: origin, roster: rosterRefs(m), onReturn: onReturn, onLost: onLost};
    offerRoster = trip;
    try { root.room_goto(root.YYASSET_REF(0x03000000 | roster)); }
    catch (err) { offerRoster = null; throw err; }
    return true;
  }
  RBC27.hook('btn_click_Roster_Back', OWNER, function (previous) {
    return function (inst, other) {
      var trip = offerRoster;
      if (!trip || root.room_get_name(root.g_pBuiltIn.get_current_room()) !== 'rm_roster') {
        return previous.apply(this, arguments);
      }
      offerRoster = null;
      var m = RBC27.master();
      if (!active(m) || m !== trip.master || mine(m) !== trip.pool) {
        abandon(trip);
        return previous.apply(this, arguments);
      }
      var remaining = rosterRefs(m);
      var me = Number(m.gmlmyteam_id);
      // A cut player who entered the portal can no longer take a CPU spot or
      // count as a projected departure on top of the vacancy the cut created.
      trip.pool.prospects = trip.pool.prospects.filter(function (p) {
        return p.kind !== 'T' || p.from !== me || !trip.roster.has(p.ref) || remaining.has(p.ref);
      });
      root.room_goto(trip.origin);
      trip.onReturn();
    };
  });
  // The pool recruited last season, or a fresh one if there was none (the
  // toggle was turned on mid-save): no weekly phase, so the offer rounds
  // carry more hours.
  function admissionsPool(m) {
    var year = Number(m.gmlyear) || 1, cur = mine(m);
    // Signed already (a save made after Signing Day, before Admissions
    // finished): the class is on the rosters, so show it, never re-sign.
    if (cur && cur.year === year - 1 && cur.stage === 'signed') return cur;
    if (cur && cur.year === year - 1 && cur.stage !== 'signed') {
      follow(m, cur);
      if (pool && pool.stage === 'season') Core.endSeason(pool); // the season is over: offer-round hours from here
      if (pool) return pool;
    }
    var list = schools(m, false);
    if (!list.length) return null;
    pool = generatePool(m, year - 1, list, options());
    pool.seed = saveSeed(m);
    pool.prospects.forEach(function (p) { namePool(m, p); });
    pool.stage = 'offseason';
    return pool;
  }
  function round(m, n) {
    var p = mine(m);
    if (!p) return null;
    if (typeof root.rb_dynasty_sync_rosters === 'function') root.rb_dynasty_sync_rosters(m);
    return Core.offerRound(p, {schools: schools(m, false), budget: budgetFor(m), options: Object.assign(options(), {recruitingOffers: false}), auto: autoOn(), split: split(m)}, n);
  }
  // ---- Transfer portal ---------------------------------------------------------
  // Who enters: backups (returning sophomores through graduates) at 2+ stars, a
  // few starters, and at most portalUserMax of yours. Seeded per save,
  // season and player, so reloading never changes the list.
  function chance(seed, year, key) { return Core.rng(Core.hash(seed + ':enter:' + year + ':' + key))(); }
  function entrants(m) {
    if (wantsOn(m)) return wantEntrants(m);
    var o = options(), year = Number(m.gmlyear) || 1, seed = saveSeed(m), me = Number(m.gmlmyteam_id), out = [];
    var me_t = teamById(m, me), d = exists(me_t) ? division(m, me_t) : 0;
    if (d < 1) return out;
    eachTeam(m, function (t) {
      if (Number(get(t, 'active')) === 0 || division(m, t) !== d) return;
      var uid = Number(get(t, 'uid')), st = String(get(t, 'state') || '');
      if (uid === me) {
        var mineOut = [];
        for (var i = 0; i < root.ds_list_size(m.gmlroster); i++) {
          var p = root.ds_list_find_value(m.gmlroster, i);
          if (!exists(p)) continue;
          var age = num(p, 'age', 18), stars = Math.round(num(p, 'rb_nil_stars', 0) || num(p, 'starrating', 0));
          if (age < 19 || age > GRAD_AGE || stars < 2) continue;
          var ref = String(get(p, 'rb_dynasty_id') || '');
          if (!ref) { ref = 'u' + year + '-' + i + '-' + Math.floor(chance(seed, year, 'id' + i) * 1e6); set(p, 'rb_dynasty_id', ref); }
          if (chance(seed, year, ref) >= (num(p, 'rb_reserve', 0) ? o.portalRate : o.portalStarters)) continue;
          mineOut.push({pos: String(get(p, 'rb_depth_pos') || ROLE[num(p, 'position', 0)] || 'WR'), stars: Math.min(5, stars), age: age, ref: ref, from: uid, st: st,
            name: String(get(p, 'fname') || '') + ' ' + String(get(p, 'lname') || ''),
            bars: ['speed', 'strength', 'skill', 'stamina'].map(function (k) { return num(p, k, 3); }),
            pots: ['speed', 'strength', 'skill', 'stamina'].map(function (k) { return Math.max(num(p, k, 3), num(p, 'max_' + k, 6)); })});
        }
        out = out.concat(mineOut.sort(function (a, b) { return b.stars - a.stars; }).slice(0, o.portalUserMax));
        return;
      }
      (root.rb_dynasty_from_team(t) || []).forEach(function (p) {
        if (!p || !p.id || p.age < 19 || p.age > GRAD_AGE || Math.round(p.stars) < 2) return;
        if (chance(seed, year, p.id) >= (p.rb_reserve ? o.portalRate : o.portalStarters)) return;
        out.push({pos: p.pos, stars: Math.min(5, Math.round(p.stars)), age: p.age, ref: p.id, from: uid, st: st, name: p.name,
          bars: BARS.map(function (b) { return Number(p['rb' + b]) || 3; }),
          pots: BARS.map(function (b) { return Math.max(Number(p['rb' + b]) || 3, Number(p['rbMax' + b]) || 6); })});
      });
    });
    return out;
  }
  function portalOpen(m) {
    var p = mine(m);
    if (!p || !portalOn(m)) return 0;
    if (typeof root.rb_dynasty_sync_rosters === 'function') root.rb_dynasty_sync_rosters(m);
    return Core.portalOpen(p, {schools: schools(m, false), entrants: entrants(m), options: options(), league: wantsOn(m) ? leagueQuality(m) : null});
  }

  // ---- Portal wants: what each player's season was like -----------------------
  // Every week from week 3 (before the rollover moves the week) the season so
  // far is read for every school in your division: each player's games and
  // touches, his team's record and pass share. What his want missed by
  // (Wants.unmet) is kept in the save ('rb_portal_moods'), so at Admissions,
  // after the rollover has cleared season stats, the portal still knows why
  // he wants out. Your own players' morale is read live at the portal.
  // moods = {y, s (save seed), b: baselines, t: {uid: [pct, prestige]},
  //          u: {ref: unmet 0-1}, left: {ref: why}}
  var MOOD_KEY = 'rb_portal_moods', moods = null;
  RBC27.saveFields.add('portalMoods', {
    save: function (io) { io.string(MOOD_KEY, moods ? encodeURIComponent(JSON.stringify(moods)) : ''); },
    load: function (io) {
      moods = null;
      try { var t = String(io.string(MOOD_KEY, '') || ''); if (t) moods = JSON.parse(decodeURIComponent(t)); } catch (_) { moods = null; }
    },
    fresh: function () { moods = null; }
  });
  function userRef(m, p, i, year) {
    var ref = String(get(p, 'rb_dynasty_id') || '');
    if (!ref) { ref = 'u' + year + '-' + i + '-' + Math.floor(chance(saveSeed(m), year, 'id' + i) * 1e6); set(p, 'rb_dynasty_id', ref); }
    return ref;
  }
  // [{ref, pos, age, stars, games, touches, att, rush, redshirt, attitude}]
  // for one school, season so far. Touches = passes thrown or caught
  // ("attempts" natively) + carries.
  function seasonOf(m, t) {
    var year = Number(m.gmlyear) || 1, out = [];
    if (Number(get(t, 'uid')) === Number(m.gmlmyteam_id)) {
      for (var i = 0; i < root.ds_list_size(m.gmlroster); i++) {
        var p = root.ds_list_find_value(m.gmlroster, i);
        if (!exists(p)) continue;
        var att = num(p, 'season_attempts', 0), rush = num(p, 'season_rush_attempts', 0);
        var red = false;
        try { red = typeof root.rb_dynasty_redshirt_this_year === 'function' && !!root.rb_dynasty_redshirt_this_year(p, year); } catch (_) {}
        out.push({ref: userRef(m, p, i, year), pos: String(get(p, 'rb_depth_pos') || ROLE[num(p, 'position', 0)] || ''), age: num(p, 'age', 18),
          stars: Math.round(num(p, 'rb_nil_stars', 0) || num(p, 'starrating', 0)), games: num(p, 'season_games', 0),
          att: att, rush: rush, touches: att + rush, redshirt: red, attitude: num(p, 'attitude', 70),
          name: String(get(p, 'fname') || '') + ' ' + String(get(p, 'lname') || '')});
      }
      return out;
    }
    var ros = typeof root.rb_dynasty_from_team === 'function' ? root.rb_dynasty_from_team(t) : null;
    (Array.isArray(ros) ? ros : []).forEach(function (p) {
      if (!p || !p.id) return;
      var st = p.stats || {}, att = Number(st.attempts) || 0, rush = Number(st.rush_attempts) || 0;
      out.push({ref: String(p.id), pos: p.pos, age: Number(p.age) || 18, stars: Math.round(Number(p.stars) || 0), games: Number(st.games) || 0,
        att: att, rush: rush, touches: att + rush, redshirt: !!p.redshirt, attitude: null, name: p.name || '', cpu: p});
    });
    return out;
  }
  function teamSeason(t, list) {
    var w = num(t, 'wins', 0), l = num(t, 'losses', 0), pass = 0, rush = 0;
    list.forEach(function (p) { if (p.pos === 'QB') pass += p.att; rush += p.rush; });
    var st = list.map(function (p) { return p.stars; }).sort(function (a, b) { return a - b; });
    return {games: w + l, pct: w + l ? w / (w + l) : .5, pass: pass + rush > 40 ? pass / (pass + rush) : null,
      median: st.length ? st[st.length >> 1] : 3, prestige: num(t, 'rb_nil_prestige', 50), newCoach: false};
  }
  function divisionTeams(m) {
    var me = teamById(m, m.gmlmyteam_id), d = exists(me) ? division(m, me) : 0, out = [];
    if (d < 1) return out;
    eachTeam(m, function (t) { if (Number(get(t, 'active')) !== 0 && division(m, t) === d) out.push(t); });
    return out;
  }
  // Keeps the players who could be in next offseason's portal (19-22 then,
  // 18-21 now) with what their want has missed by so far.
  function snapshot(m) {
    var year = Number(m.gmlyear) || 1, all = [], teams = [];
    divisionTeams(m).forEach(function (t) {
      var list = seasonOf(m, t), team = teamSeason(t, list);
      teams.push({t: t, list: list, team: team});
      list.forEach(function (p) { all.push(p); });
    });
    var base = Wants.league(all, teams.map(function (x) { return x.team; }));
    var snap = {y: year, s: saveSeed(m), b: base, t: {}, u: {}, games: {}, left: {}};
    teams.forEach(function (x) {
      snap.t[Number(get(x.t, 'uid'))] = [Math.round(x.team.pct * 1000) / 1000, x.team.prestige];
      x.list.forEach(function (p) {
        if (p.age < 18 || p.age >= GRAD_AGE || p.stars < 2) return;
        var u = Wants.unmet(Wants.want(p.ref, p.pos), p, x.team, base);
        if (Number(get(x.t, 'uid')) === Number(m.gmlmyteam_id)) snap.games[p.ref] = p.games;
        if (u > 0.005) snap.u[p.ref] = Math.round(u * 100) / 100;
      });
    });
    moods = snap;
    return snap;
  }
  // Admissions run in the new year: last season's snapshot is the one.
  function currentMoods(m) {
    var year = Number(m.gmlyear) || 1;
    return moods && moods.s === saveSeed(m) && (moods.y === year || moods.y === year - 1) ? moods : null;
  }
  // Every college player in the division: a transfer's level is measured
  // against them (recruit-core portalOpen), not against high schoolers.
  function leagueQuality(m) {
    var out = [];
    divisionTeams(m).forEach(function (t) {
      rosterOf(m, t).forEach(function (p) { var b = (Number(p.bars) || 12) / 4; out.push({stars: Number(p.stars) || 0, bars: [b, b, b, b]}); });
    });
    return out;
  }
  // Who enters with wants on: unrest from the snapshot (neutral when the save
  // has none, e.g. the toggle went on mid-season), a new head coach this
  // offseason, and your players' morale now. Seeded per save, year, player.
  function wantEntrants(m) {
    var year = Number(m.gmlyear) || 1, seed = saveSeed(m), me = Number(m.gmlmyteam_id);
    var snap = currentMoods(m) || {t: {}, u: {}}, o = wantOptions(), cand = [];
    divisionTeams(m).forEach(function (t) {
      var uid = Number(get(t, 'uid')), st = String(get(t, 'state') || ''), tm = snap.t[uid] || [.5, num(t, 'rb_nil_prestige', 50)];
      var newCoach = uid !== me && num(t, 'rb_coach_since', -1) === year;
      seasonOf(m, t).forEach(function (p) {
        if (p.age < 19 || p.age > GRAD_AGE || p.stars < 2) return;
        var want = Wants.want(p.ref, p.pos), unmet = snap.u[p.ref] || 0;
        var r = Wants.combine(want, unmet, {pct: tm[0], newCoach: newCoach, attitude: uid === me ? p.attitude : null});
        r = RBC27.modifiers('recruiting.portalUnrest').apply(r, {master: m, team: uid, player: p, offseason: true});
        cand.push({key: p.ref, uid: uid, user: uid === me, score:r.score, why:r.why, stars:p.stars, p:p, st:st,
          fulfilledRole:!!snap.u && (want === 'time' || want === 'ball') && unmet <= .25 &&
            !!(snap.games && snap.games[p.ref] >= 4)});
      });
    });
    var picked = Wants.entrants(cand, o, function (key) { return chance(seed, year, 'want:' + key); }, function (risk, candidate) {
      return RBC27.modifiers('recruiting.portalChance').apply(risk, {master: m, candidate: candidate});
    });
    var leaving = new Set(picked.filter(function (c) { return c.user; }).map(function (c) { return c.key; }));
    RBC27.modifiers('recruiting.portalResult').apply(null, {master: m, retained: cand.filter(function (c) {
      return c.user && c.stars >= o.minStars && Wants.chance(c.score, o) >= 0.2 && !leaving.has(c.key);
    }).map(function (c) { return c.key; })});
    var left = {}, out = [];
    picked.forEach(function (c) {
      var p = c.p, pref = [Wants.PREF[c.why] || 'playing', c.why === 'stage' ? 'winning' : 'playing'], bars, pots, gem;
      if (pref[0] === pref[1]) pref[1] = 'prestige';
      if (c.user) {
        var pm = null;
        for (var i = 0; i < root.ds_list_size(m.gmlroster); i++) {
          var q = root.ds_list_find_value(m.gmlroster, i);
          if (exists(q) && String(get(q, 'rb_dynasty_id') || '') === c.key) pm = q;
        }
        if (!pm) return;
        gem = get(pm, 'rb_recruit_gem');
        bars = ['speed', 'strength', 'skill', 'stamina'].map(function (k) { return num(pm, k, 3); });
        pots = ['speed', 'strength', 'skill', 'stamina'].map(function (k) { return Math.max(num(pm, k, 3), num(pm, 'max_' + k, 6)); });
      } else {
        gem = p.cpu.rb_recruit_gem;
        bars = BARS.map(function (b) { return Number(p.cpu['rb' + b]) || 3; });
        pots = BARS.map(function (b) { return Math.max(Number(p.cpu['rb' + b]) || 3, Number(p.cpu['rbMax' + b]) || 6); });
      }
      left[c.key] = c.why;
      out.push({pos: SLOTS.indexOf(p.pos) >= 0 ? p.pos : 'WR', stars: Math.min(5, p.stars), age: p.age, ref: c.key, from: c.uid, st: c.st,
        name: p.name, prefs: pref, bars: bars, pots: pots, gem: gem || undefined});
    });
    if (!moods) moods = {y: year - 1, s: seed, b: null, t: {}, u: {}, left: {}};
    moods.left = left;
    return out;
  }
  // Why a transfer left his school (the card), or ''. short: 13 letters.
  function portalWhy(p, short) {
    var why = moods && moods.left && p && moods.left[String(p.ref)];
    return why && Wants ? (short ? Wants.watchText(why, p.pos) : Wants.whyText(why, p.pos)) : '';
  }
  // In season: your players likely to enter the portal if it opened now (the
  // THIS WEEK warning), unhappiest first: [{name, pos, why, chance, ref}].
  function portalWatch(m) {
    if (!wantsOn(m) || Number(m.gmlweek) < 4) return [];
    var me = teamById(m, m.gmlmyteam_id);
    if (!exists(me)) return [];
    var list = seasonOf(m, me), team = teamSeason(me, list), o = wantOptions(), out = [];
    var base = moods && moods.b || Wants.league([], []);
    list.forEach(function (p) {
      if (p.age < 18 || p.age >= GRAD_AGE || p.stars < 2) return; // next year's sophomores through graduates
      var r = Wants.unrest(p, team, base, o);
      r = RBC27.modifiers('recruiting.portalUnrest').apply(r, {master: m, team: Number(m.gmlmyteam_id), player: p});
      var ch = Wants.chance(r.score, o);
      if (ch >= 0.2) out.push({name: p.name, pos: p.pos, why: Wants.watchText(r.why, p.pos), chance: ch, ref: p.ref});
    });
    return out.sort(function (a, b) { return b.chance - a.chance; });
  }

  function portalWeek(m, n) {
    var p = mine(m);
    if (!p) return null;
    var report = Core.portalWeek(p, {schools: schools(m, false), budget: budgetFor(m), options: options(), auto: autoOn(), split: split(m)}, n);
    // The window closed: the big moves go in the news (dynasty/news.js).
    if (n === 2 && p.stage === 'round0') news(m, 'TRANSFER PORTAL', {commits: p.prospects.filter(function (x) { return x.kind === 'T' && x.status === 1 && x.to !== x.from; })});
    return report;
  }
  // ---- News: big recruiting moments as plain facts for news-core.js ----------
  function names(m) {
    var out = {};
    eachTeam(m, function (t) { out[Number(get(t, 'uid'))] = String(get(t, 'name') || ''); });
    return out;
  }
  function fact(x) { return {n: String(x.name || ''), pos: x.pos, stars: x.stars, kind: x.kind === 'T' ? 'T' : 'H', to: x.to, from: x.from}; }
  function news(m, label, ev) {
    var N = root.RBC27News;
    if (!N || !N.post) return;
    try {
      N.post(label, {me: Number(m.gmlmyteam_id), names: names(m), commits: (ev.commits || []).map(fact), flips: [], classes: ev.classes || null});
    } catch (e) { console.warn('[RBC27 recruiting] news failed', e); }
  }
  // This week's commits and flips (news.js adds them to the week's page).
  function newsEvents(m) {
    var p = mine(m);
    if (!active(m) || !p || !p.last || typeof p.last.w !== 'number' || p.stage !== 'season') return null;
    var byId = {};
    p.prospects.forEach(function (x) { byId[x.id] = x; });
    return {me: Number(m.gmlmyteam_id), names: names(m),
      commits: p.last.commits.map(function (c) { var x = byId[c[0]]; return x ? Object.assign(fact(x), {to: c[1]}) : null; }).filter(Boolean),
      flips: p.last.flips.map(function (f) { var x = byId[f[0]]; return x ? Object.assign(fact(x), {from: f[1], to: f[2]}) : null; }).filter(Boolean)};
  }
  // ---- Moving portal players ---------------------------------------------------
  // A transfer moves as the same player: id, name, face, ratings, age and
  // career stats go with him in both directions (CPU rosters are JSON, yours
  // are native player maps; the career_* keys and careerStats share names).
  // He leaves his old roster only after his new school has written him.
  var CAREER = ['games', 'attempts', 'complete', 'yards', 'touchdowns', 'int', 'longest', 'rush_attempts', 'rush_yards', 'rush_touchdowns',
    'rush_longest', 'tackles', 'sacks', 'fumbles', 'return_attempts', 'return_yards', 'return_tds', 'return_longest'];
  function nativeRef(p) { return String(get(p, 'rb_dynasty_id') || ''); }
  // Your player as a CPU roster entry.
  function cpuFromNative(m, n, x, year) {
    var careerStats = {};
    CAREER.forEach(function (k) { var v = Number(get(n, 'career_' + k)); if (v) careerStats[k] = v; });
    var name = (String(get(n, 'fname') || '') + ' ' + String(get(n, 'lname') || '')).trim() || x.name;
    var o = {id: x.ref, name: name, pos: x.pos, stars: x.stars, age: num(n, 'age', x.age), nil: num(n, 'rc_cost', 0),
      joined: num(n, 'signed_year', year), skin: num(n, 'skin', 0), face_x: num(n, 'face_x', 0), face_y: num(n, 'face_y', 0),
      injuredWeeks: 0, progress: 0, potential: x.stars, stats: {}, careerStats: careerStats, rb_prior_seeded: 1};
    BARS.forEach(function (b) {
      var k = b.toLowerCase();
      o['rb' + b] = num(n, k, 3); o['rbMax' + b] = Math.max(o['rb' + b], num(n, 'max_' + k, 6));
    });
    if (num(n, 'rb_redshirt_used', 0)) o.rb_redshirt_used = 1;
    var gem = get(n, 'rb_recruit_gem');
    if (gem) o.rb_recruit_gem = gem;
    return o;
  }
  // Who is moving, found on their old rosters without removing anyone yet:
  // {ref: CPU roster entry} (your players converted to one).
  function movers(m, classes, year) {
    var me = Number(m.gmlmyteam_id), leaving = {}, out = {};
    Object.keys(classes).forEach(function (uid) {
      classes[uid].forEach(function (x) { if (x.kind === 'T') (leaving[x.from] = leaving[x.from] || {})[x.ref] = x; });
    });
    Object.keys(leaving).forEach(function (from) {
      from = Number(from);
      if (from === me) {
        for (var i = 0; i < root.ds_list_size(m.gmlroster); i++) {
          var n = root.ds_list_find_value(m.gmlroster, i), x = exists(n) && leaving[from][nativeRef(n)];
          if (x) out[x.ref] = cpuFromNative(m, n, x, year);
        }
        return;
      }
      (root.rb_dynasty_from_team(teamById(m, from)) || []).forEach(function (p) { if (p && leaving[from][p.id]) out[p.id] = p; });
    });
    return out;
  }
  // Take the players who were written to their new school off their old roster.
  function removeMovers(m, gone) {
    var me = Number(m.gmlmyteam_id), year = Number(m.gmlyear) || 1;
    Object.keys(gone).forEach(function (from) {
      from = Number(from);
      var refs = gone[from];
      if (from === me) {
        for (var i = root.ds_list_size(m.gmlroster) - 1; i >= 0; i--) {
          var p = root.ds_list_find_value(m.gmlroster, i);
          if (exists(p) && refs[nativeRef(p)]) { root.ds_list_delete(m.gmlroster, i); root.ds_map_destroy(p); }
        }
        if (typeof root.rb_dynasty_normalize_user === 'function') root.rb_dynasty_normalize_user(m);
        return;
      }
      var t = teamById(m, from);
      if (!exists(t)) return;
      var ros = (root.rb_dynasty_from_team(t) || []).filter(function (p) { return !(p && refs[p.id]); });
      if (typeof root.rb_dynasty_reserve_depth === 'function') root.rb_dynasty_reserve_depth(ros);
      root.rb_dynasty_save_roster(t, ros, year);
    });
  }

  function price(star) { return typeof root.rb_nil_price === 'function' ? Number(root.rb_nil_price(star)) || 50 * star : 50 * star; }
  var BARS = ['Speed', 'Strength', 'Skill', 'Stamina'];
  // Each returns the entries it actually wrote to the roster.
  function cpuSign(m, t, list, year, moved) {
    var ros = root.rb_dynasty_from_team(t);
    if (!Array.isArray(ros)) ros = root.rb_dynasty_generate_roster(m, t, year);
    if (!Array.isArray(ros)) return [];
    var done = [];
    list.forEach(function (x) {
      if (ros.length >= D.cap) return;
      if (x.kind === 'T') {
        var mv = moved[x.ref];
        if (!mv) return; // not found on his old roster: he stays put
        mv = JSON.parse(JSON.stringify(mv)); mv.transferred = year;
        ros.push(mv); done.push(x); return;
      }
      var cost = price(x.stars), p = root.rb_dynasty_make_player(t, x.pos, x.stars, cost, year, x.name || undefined);
      if (!p) return;
      BARS.forEach(function (b, i) { p['rb' + b] = x.bars[i]; p['rbMax' + b] = Math.max(x.bars[i], x.pots[i]); });
      if (typeof root.rb_dynasty_current_stars === 'function') p.stars = root.rb_dynasty_current_stars(p);
      if (x.name) p.name = x.name;
      p.age = 18; p.nil = cost; p.rb_pool_id = x.id;
      if (x.walkOn) p.rb_walk_on = true;
      if (x.gem) p.rb_recruit_gem = x.gem;
      root.rb_dynasty_seed_past(p, year);
      ros.push(p); done.push(x);
    });
    if (typeof root.rb_dynasty_reserve_depth === 'function') root.rb_dynasty_reserve_depth(ros);
    ros.sort(function (a, b) { return SLOTS.indexOf(a.pos) - SLOTS.indexOf(b.pos) || b.stars - a.stars; });
    root.rb_dynasty_save_roster(t, ros, year);
    return done;
  }
  function userSign(m, list, year, moved) {
    var done = [];
    list.forEach(function (x) {
      if (root.ds_list_size(m.gmlroster) >= D.cap) return;
      var mv = x.kind === 'T' ? moved[x.ref] : null;
      if (x.kind === 'T' && !mv) return;
      var age = mv ? Number(mv.age) || x.age : 18;
      var p = root.gml_Script_s_create_player(m, m, NATIVE[x.pos], age, 1, 2);
      if (!exists(p)) return;
      set(p, 'position', NATIVE[x.pos]); set(p, 'rb_depth_pos', x.pos);
      set(p, 'age', age); if (mv) set(p, 'rb_transfer_year', year); set(p, 'teamid', m.gmlmyteam_id); set(p, 'signed_year', year);
      set(p, 'condition', 100); set(p, 'rc_cost', x.walkOn ? 0 : price(x.stars));
      if (x.walkOn) set(p, 'rb_walk_on', 1);
      var name = mv ? String(mv.name || x.name || '') : x.name;
      if (name) { var sp = name.indexOf(' '); set(p, 'fname', sp > 0 ? name.slice(0, sp) : name); set(p, 'lname', sp > 0 ? name.slice(sp + 1) : ''); }
      if (typeof root.rb_nil_set_recruit_ability === 'function') root.rb_nil_set_recruit_ability(p, x.stars);
      try { root.gml_Script_s_college_correct_new_player(m, m, p); } catch (_) {}
      // The bars you scouted are the bars you get.
      ['speed', 'strength', 'skill', 'stamina'].forEach(function (k, i) {
        set(p, k, x.bars[i]); set(p, 'max_' + k, Math.max(x.bars[i], x.pots[i]));
      });
      set(p, 'rb_pool_id', x.id); set(p, 'rb_depth_pos', x.pos);
      var gem = mv ? mv.rb_recruit_gem : x.gem;
      if (gem) set(p, 'rb_recruit_gem', gem);
      if (mv) {
        // The same player: his id, face and career numbers come with him.
        set(p, 'rb_dynasty_id', String(mv.id));
        set(p, 'skin', clamp(mv.skin, 0, 2)); set(p, 'face_x', Number(mv.face_x) || 0); set(p, 'face_y', Number(mv.face_y) || 0);
        var cs = mv.careerStats || {};
        CAREER.forEach(function (k) { if (Number(cs[k])) set(p, 'career_' + k, Number(cs[k])); });
        if (mv.rb_redshirt_used) set(p, 'rb_redshirt_used', 1);
      }
      if (typeof root.rb_nil_refresh_owned_market_value === 'function') root.rb_nil_refresh_owned_market_value(p);
      root.ds_list_add(m.gmlroster, p); done.push(x);
    });
    if (done.length && typeof root.rb_dynasty_normalize_user === 'function') root.rb_dynasty_normalize_user(m);
    return done;
  }
  // Signing Day: write every class in your division, then finish through
  // the native Admissions "done" step. Everything shown afterwards (your
  // class, the class rankings) comes from what was actually written: a
  // signee who couldn't be written goes back in the pool unsigned, and a
  // transfer who couldn't be written stays at his old school.
  function signingDay(m, plan) {
    var p = mine(m);
    if (!p || p.stage === 'signed') return null; // never sign the same class twice
    if (typeof root.rb_dynasty_sync_rosters === 'function') root.rb_dynasty_sync_rosters(m);
    var year = Number(m.gmlyear) || 1, me = Number(m.gmlmyteam_id);
    var o = options();
    o.recruitingOffers = !!plan && (o.recruitingOffers || p.stage === 'offerday');
    var projected = {};
    if (root.RBC27CoachDevelopment && RBC27.on('coachDevelopment')) needs(m).forEach(function (n) { projected[n.pos] = n.start + n.signed; });
    var result = Core.signingDay(p, {schools: schools(m, false), options: o, plan: plan, split: split(m)});
    var moved = movers(m, result.classes, year), written = {}, signed = {cpu: 0, user: 0};
    var uids = Object.keys(result.classes);
    function write(uid, list) {
      if (!list.length) return [];
      if (Number(uid) === me) return userSign(m, list, year, moved);
      var team = teamById(m, Number(uid));
      return exists(team) ? cpuSign(m, team, list, year, moved) : [];
    }
    // Settle transfers before freshmen fill their old spots. A school may
    // need a transfer to leave before it can accept another one. Retry the
    // remaining transfers only when someone's departure opened a spot.
    var pending = {};
    uids.forEach(function (uid) {
      pending[uid] = result.classes[uid].filter(function (x) { return x.kind === 'T' && moved[x.ref]; });
      written[uid] = [];
    });
    for (;;) {
      var gone = {};
      uids.forEach(function (uid) {
        var done = write(uid, pending[uid]);
        if (!done.length) return;
        written[uid].push.apply(written[uid], done);
        pending[uid] = pending[uid].filter(function (x) { return done.indexOf(x) < 0; });
        done.forEach(function (x) { (gone[x.from] = gone[x.from] || {})[x.ref] = 1; });
      });
      if (!Object.keys(gone).length) break;
      removeMovers(m, gone);
    }
    uids.forEach(function (uid) {
      var list = result.classes[uid];
      var done = written[uid].concat(write(uid, list.filter(function (x) { return x.kind !== 'T'; })));
      written[uid] = done;
      if (Number(uid) === me) signed.user = done.length;
      else {
        signed.cpu += done.length;
        var t = teamById(m, Number(uid));
        if (exists(t)) set(t, 'rb_dynasty_last_class', year);
      }
      list.forEach(function (x) {
        if (done.indexOf(x) >= 0) return;
        if (x.kind === 'T') { x.status = 3; x.to = x.from; } else { x.status = 0; x.to = -1; x.walkOn = 0; }
        if (x.offerResult === 'accepted') x.offerResult = 'roster';
        console.warn('[RBC27 recruiting] could not write ' + x.name + ' to ' + uid);
      });
    });
    if (o.recruitingOffers) {
      var transfers = Object.values(written).flat().filter(function (x) { return x.kind === 'T'; });
      news(m, 'TRANSFER PORTAL', {commits: transfers});
    }
    var filled = (written[me] || []).filter(function (x) {
      if (x.walkOn || !projected[x.pos]) return false;
      projected[x.pos]--; return true;
    }).length;
    if (filled) RBC27.modifiers('recruiting.coachSigned').apply(null, {master: m, filled: filled});
    result.classes = written;
    result.signed = signed;
    // Signing Day in the news: the top classes, yours, and 5-star signings.
    var ranked = Object.keys(written).map(function (u) { return {uid: Number(u), score: Core.classScore(written[u])}; })
      .filter(function (x) { return written[x.uid].length; }).sort(function (a, b) { return b.score - a.score; });
    var fives = [];
    Object.keys(written).forEach(function (u) { written[u].forEach(function (x) { if (x.kind !== 'T' && x.stars >= 5 && x.status === 2 && !x.walkOn) fives.push(x); }); });
    news(m, 'SIGNING DAY', {commits: fives, classes: ranked});
    console.info('[RBC27 recruiting] Signing Day: you signed ' + signed.user + ', division CPU schools ' + signed.cpu);
    return result;
  }
  function finish(m) {
    // CPU schools elsewhere, rank update, news, save, back to the hub.
    root.gml_Script_btn_response_college_admissions_draft_done_yes(m, m);
  }

  root.RBC27Recruiting = {
    active: active, ensure: ensure, pool: function () { var m = RBC27.master(); return m ? mine(m) : null; },
    schools: schools, options: options, userOptions:userOptions, budget: budgetFor, runWeek: runWeek, gameOf: gameOf,
    round: round, signingDay: signingDay, portalOn: portalOn, portalOpen: portalOpen, portalWeek: portalWeek, entrants: entrants, finish: finish, openOfferRoster: openOfferRoster, offerRosterOpen: function () { return !!offerRoster; },
    wantsOn: wantsOn, portalWhy: portalWhy, portalWatch: portalWatch, snapshot: snapshot, lastReport: function () { return lastReport; },
    // Interest each of hours[] would add to p this week (the screen's hours guide).
    preview: function (m, p, h) { var pool = mine(m); return pool ? Core.preview(pool, {schools: schools(m, pool.stage === 'season'), options: options()}, p, h) : 0; },
    available: available, scoutReport: scoutReport, useScoutReport: useScoutReport,
    needs: needs, newsEvents: newsEvents, SLOTS: SLOTS, homeGames: homeGames,
    // This season's recruiting hours for the old meters (recruiting-hours.js):
    // {left, total} = budget not yet spent this season, and the whole budget.
    seasonHours: function (m) {
      var p = mine(m), total = budgetFor(m);
      return {left: Math.max(0, Math.round(total - (p && p.stage === 'season' ? Number(p.user.spent) || 0 : 0))), total: total};
    }
  };
})(typeof window !== 'undefined' ? window : null);
