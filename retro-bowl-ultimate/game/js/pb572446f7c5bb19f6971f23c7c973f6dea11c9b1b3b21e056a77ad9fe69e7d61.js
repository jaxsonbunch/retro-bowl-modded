/*
 * RBC27 career offseason: between seasons, from the player's side.
 *
 * QB mode sends the offseason down the pro path (s_check_draft ->
 * s_check_draft_QB: three NFL draft rounds on your roster, "contract
 * expired" when your contract runs out) and never reaches college
 * admissions, so the roster would shrink by each graduating class. In a
 * career, the first Continue of a new season (week 1) runs this instead, as
 * a short chain of native cards and messages:
 *   1. Season review: your line, Big Tony's verdict.
 *   2. Out of eligibility: enter the shared NFL draft.
 *   3. Junior year on (crDeclareYear seasons played): declare for the draft
 *      or come back, with your projected round on the card.
 *   3b. Coaching change (career-coach.js step(), when your school hired one)
 *   4. Transfer portal (career-life.js portalReason: coach meter at or under
 *      crTransferTrust, benched 4+ games, outgrown the school, or a new head
 *      coach): enter it and work the TRANSFER PORTAL page (career-portal.js:
 *      two weeks of visits and offers), or stay. A transfer moves your
 *      player (skills, life, stats) to the new school's roster; coach trust
 *      starts by your QB spot there and their collective NIL deal starts.
 *   5. Your head coach signs the recruiting class (best prospect he can
 *      afford, thin positions first, no more QBs than one backup), and the
 *      NFL rounds are skipped.
 * Then the native step runs as usual.
 *
 * Your QB stays off the list of players who may declare (the college draft
 * room): you decide that yourself in step 3 (modifier 'collegeDraft.playerManaged'
 * of dynasty/roster-overhaul.js, which owns s_calculate_college_draft).
 *
 * Owns (RBC27.hook): s_check_draft, s_dilemma_end (the chain's Continue;
 * any other dilemma's end goes to the native one).
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || !root.RBC27Career || !root.RBC27CareerLife || !root.RBC27CareerWeek || root.RBC27CareerOffseason) return;
  var RBC27 = root.RBC27, C = root.RBC27Career, L = root.RBC27CareerLife, E = root.RBC27CareerEvents, W = root.RBC27CareerWeek;
  var OWNER = 'career/career-offseason', ROOM_HOME = 14, ROSTER_CAP = 30;
  var chain = null, draftPending = null; // {steps: [fn], at}

  function teamStars(m, t) {
    var stars = root.RBC27CareerOffers.programStars(m);
    return stars[Number(C.get(t, 'uid'))] || 2.5;
  }
  function skills(p) {
    return ['skill', 'speed', 'strength', 'stamina'].reduce(function (t, k) { return t + (Number(C.get(p, k)) || 1); }, 0) / 4;
  }
  function remaining(m, p) {
    if (!C.signedPlayer(m)) return Number(C.get(p, 'contract')) || 0;
    var enrolled = Number(C.state(m)?.enrollmentYear) || 1;
    return Math.max(0, C.knob('crEligibility') - Math.max(0, Number(m.gmlyear) - enrolled));
  }
  function message(m, text) {
    root.gml_Script_s_create_message(m, m, '', text, root.gml_Script_s_str(m, m, 'ui_Continue'), '',
      kgml_Script_s_dilemma_end, -1, root.global.gmlc_background, 1);
  }
  function next() {
    var m = C.master();
    if (!chain || !m) { chain = null; return; }
    try { root.gml_Script_s_msg_clear(m, m); } catch (_) {}
    var step = chain.steps[chain.at++];
    if (!step) { chain = null; return; }
    try { step(m); } catch (e) { C.warn('offseason step', e); next(); }
  }

  // Back in school: drop the draft flags, or the week screen stays on Draft Prep.
  function stayInSchool() {
    var H = root.RBC27Journey, x = H?.context?.();
    if (!x || x.preview || !(x.j.declaring || x.j.filed)) return;
    x.j.declaring = false; x.j.filed = false; H.save();
  }

  // ---- Steps -------------------------------------------------------------------
  function review(m) {
    var s = C.state(m), year = Number(m.gmlyear) - 1;
    if (s.closedYear === year) return next();
    var season = L.closeSeason(s, {year: year, school: Number(m.gmlmyteam_id)});
    s.closedYear = year;
    C.save(s, m);
    var v = W.vars(m, s, {yds: season.yds, td: season.td});
    var text = 'YEAR ' + year + ' IN REVIEW\n\n' + season.g + ' games, ' + season.w + ' wins. ' + season.yds + (s.position === 'RB' ? ' scrimmage yds (' + (season.rushYds || 0) + ' rushing)' :
        s.position === 'WR' || s.position === 'TE' ? ' receiving yds' : ' passing yds') + ', ' +
      season.td + ' TD, ' + season.int + ' INT' + (season.benched ? ', ' + season.benched + ' games on the bench' : '') + '.\n' +
      'GPA ' + s.gpa.toFixed(1) + '   CLOUT ' + Math.round(s.clout) + '   NIL $' + s.money + '\n\n' + E.line('seasonEnd', v);
    message(m, text);
  }
  function draftNight(m) {
    if (draftPending || !chain) return;
    // Draft Prep can outlive the chain that opened it, so restart it if needed.
    if (root.RBC27Journey?.preDraft?.(m, function(){
      if (chain) draftNight(C.master()); else root.RBC27CareerOffseason.resumeDraft();
    })) return;
    var league = root.RBC27ProLeague, p = C.qb(m), flow = chain;
    draftPending = Promise.resolve(league?.ensure()).then(function () {
      if (!C.playerSeason(m) || C.master() !== m || C.qb(m) !== p || chain !== flow) {
        if (chain === flow) chain = null; // never leave a dead chain behind
        return;
      }
      var result = league?.careerDraft(m, p);
      if (!result) throw Error('NFL league or draft class unavailable');
      chain = null;
      if(!root.RBC27Journey?.open('draftNight'))root.RBC27CareerScreen?.open();
    }).catch(function (error) {
      if (C.master() !== m || chain !== flow) return;
      C.warn('draft night', error);
      chain.steps.splice(chain.at, chain.steps.length, draftNight);
      message(m, 'NFL DRAFT\n\nThe draft could not be saved. Continue to retry.');
    }).finally(function () { draftPending = null; });
  }
  function summary(m) {
    var s = C.state(m), td = 0, yds = 0, g = 0, w = 0;
    s.seasons.forEach(function (x) { td += x.td; yds += x.yds; g += x.g; w += x.w; });
    var text = 'CAREER OVER\n\n' + s.seasons.length + ' seasons, ' + g + ' games, ' + w + ' wins.\n' + yds + ' yds, ' + td + ' TD. ' +
      'NIL earnings $' + s.money + '.' + (s.transfers ? ' Transfers: ' + s.transfers + '.' : '') + '\n\nThanks for playing your college career.';
    chain.steps.splice(chain.at, chain.steps.length, function () {
      chain = null;
      if (root.RBC27Home && root.RBC27Home.open) root.RBC27Home.open();
    });
    message(m, text);
  }
  function eligibility(m) {
    var p = C.qb(m);
    if (remaining(m, p) < 1) return draftNight(m);
    next();
  }
  function declare(m) {
    var s = C.state(m), p = C.qb(m);
    if (C.knob('crEligibility') - remaining(m, p) < C.knob('crDeclareYear') || s.declinedYear === Number(m.gmlyear)) return next();
    var round = L.draftRound(s, {skills: skills(p), teamStars: teamStars(m, m.gmlmyteam)});
    var proj = round ? 'Scouts project you as a round ' + round + ' pick.' : 'Scouts don\'t see you getting drafted yet.';
    W.custom(m, {title: 'Declare?', text: 'The pro draft is calling. ' + proj + ' You have ' + remaining(m, p) + ' year(s) of eligibility left.',
      a: {label: 'Declare', fx: {}}, b: {label: 'Come back', fx: {team: 5}},
      onPick: function (btn) {
        if (btn === 1) return draftNight(m);
        s.declinedYear = Number(m.gmlyear); C.save(s, m);
        stayInSchool();
        W.applyNative(m, {team: 5});
        message(m, 'You\'re coming back for another year. The locker room erupts. Big Tony calls it "the right move, probably".');
      }});
  }
  function portal(m) {
    var s = C.state(m), p = C.qb(m), k = C.knobs();
    if (s.portalYear === Number(m.gmlyear)) return next();
    var reason = L.portalReason(s, k, {coach: m.gmlrelationship_boss, eligibility: remaining(m, p), teamStars: teamStars(m, m.gmlmyteam),
      force: s.portalForce === Number(m.gmlyear)});
    if (!reason) return next();
    s.portalYear = Number(m.gmlyear); C.save(s, m);
    var why = reason === 'newcoach' ? 'Coach ' + W.vars(m, s).coach + ' didn\'t recruit you.' :
      reason === 'coach' ? 'You and Coach ' + W.vars(m, s).coach + ' aren\'t seeing eye to eye.' :
      reason === 'benched' ? 'You spent too much of last season on the bench.' :
      reason === 'outgrown' ? 'You\'ve outgrown ' + W.vars(m, s).school + '.' : 'Want a change of scenery?';
    W.custom(m, {title: 'Transfer Portal', text: why + ' The transfer portal is open. Your coach trust, your NIL deals and your spot on the depth chart all start over somewhere new.',
      a: {label: 'Enter', fx: {}}, b: {label: 'Stay', fx: {coach: reason === 'open' ? 0 : 5}},
      onPick: function (btn) {
        if (btn !== 1) {
          if (reason !== 'open') W.applyNative(m, {coach: 5});
          return message(m, 'You stay. Coach appreciates the loyalty. For now.');
        }
        var offers = portalOffers(m, p);
        if (!offers.length) return message(m, 'You enter the portal. Nobody calls. You withdraw and pretend it never happened.');
        W.news(m, E.line('portalOpen', W.vars(m, s)));
        openPortal(m, p, offers);
      }});
  }
  // The TRANSFER PORTAL page (career-portal.js): a 2-week window of visits
  // and offers. Commit = transfer with that school's collective NIL deal and
  // a coach trust that follows your QB spot; withdraw = back to your school.
  function positionDepth(m, uid, pos) {
    var t = root.gml_Script_s_get_team_by_id(m, m, uid);
    var roster = C.exists(t) && typeof root.rb_dynasty_from_team === 'function' ? root.rb_dynasty_from_team(t) : null;
    return root.RBC27CareerSenior.depthAt(roster, pos);
  }
  function openPortal(m, p, offers) {
    var stars = root.RBC27CareerOffers.programStars(m);
    var pos = C.state(m)?.position || 'QB';
    var schools = offers.slice(0, 7).map(function (uid) { // seven rows fit the board
      var t = root.gml_Script_s_get_team_by_id(m, m, uid);
      return {uid: uid, name: String(C.get(t, 'name') || '?').toUpperCase(), stars: stars[uid] || 2.5, depth: positionDepth(m, uid, pos)};
    });
    if (!root.RBC27CareerPortal) return next();
    var mine = skills(p) / 2;
    root.RBC27CareerPortal.open({m: m, schools: schools, worth: worth(m, p), mine: mine,
      commit: function (row) {
        transfer(m, row.uid);
        var s = C.state(m);
        if (s.journey && Number(m.gmlmyteam_id) === Number(row.uid)) {
          var school = schools.find(function (sc) { return sc.uid === row.uid; });
          var offer = root.RBC27CareerSenior.projection(school, {position:pos, ability:mine, stars:mine}, C.knobs());
          // The portal projects a role but offers no freshman rotation guarantee.
          s.journey.offer = Object.assign(offer, {role:row.spot, nil:row.nil, pledge:'TRANSFER', reviewed:'SIGNED'});
        }
        m.gmlrelationship_boss = root.RBC27CareerTransfer.trust(row.spot);
        if (row.nil > 0) s.deals.push({brand: row.name + ' COLLECTIVE', pay: row.nil, weeks: 12, energy: 0});
        C.save(s, m);
        W.news(m, 'You commit to ' + row.name + ' as a ' + row.spot.toLowerCase() + '. Their collective pays $' + row.nil + ' a week.');
        finish(m);
        root.room_goto(root.YYASSET_REF(0x03000000 + ROOM_HOME));
      },
      withdraw: function () {
        W.applyNative(m, {coach: -8});
        message(m, 'The window closes. You withdraw from the portal and walk back into the facility like nothing happened. Everyone saw.');
      }});
  }
  function worth(m, p) {
    var s = C.state(m), last = s.seasons[s.seasons.length - 1];
    return Math.min(5, Math.max(0.5, skills(p) / 2 + (last && last.g ? last.rating / last.g / 4 : 0)));
  }
  // Offers at your level: schools near what your play is worth.
  function portalOffers(m, p) {
    var w = worth(m, p);
    var out = [], stars = root.RBC27CareerOffers.programStars(m);
    Object.keys(stars).forEach(function (key) {
      var uid = Number(key), gap = stars[key] - w;
      if (uid === Number(m.gmlmyteam_id)) return;
      if (Math.random() < (gap > 1 ? 0 : gap > 0 ? 0.2 : gap > -1.5 ? 0.5 : 0.1)) out.push({uid: uid, s: stars[key]});
    });
    out.sort(function (a, b) { return b.s - a.s; });
    return out.slice(0, 8).map(function (r) { return r.uid; });
  }
  // Your player map leaves the old roster and joins the new school's, which
  // the dynasty roster code builds the same way it does for a coach's new job.
  function transfer(m, uid) {
    var p = C.qb(m), s = C.state(m), team = root.gml_Script_s_get_team_by_id(m, m, uid);
    if (!p || !C.exists(team)) return;
    var old = String(C.get(m.gmlmyteam, 'name'));
    var i = root.ds_list_find_index(m.gmlroster, p);
    if (i >= 0) root.ds_list_delete(m.gmlroster, i);
    if (typeof root.rb_dynasty_sync_rosters === 'function') root.rb_dynasty_sync_rosters(m);
    m.gmlmyteam = team;
    m.gmlmyteam_id = uid;
    m.gmlmyconference = Number(C.get(team, 'conference'));
    m.gmlmydivision = Number(C.get(team, 'division'));
    if (typeof root.rb_dynasty_seed_human_new_job === 'function') root.rb_dynasty_seed_human_new_job(m);
    root.ds_list_insert(m.gmlroster, 0, p);
    C.set(p, 'teamid', uid);
    C.set(p, 'attitude', 50);
    syncSchedule(m);
    m.gmlrelationship_boss = 50;
    s.transfers += 1; s.schools.push(uid); s.deals = [];
    if (s.journey) {
      delete s.journey.offer;
      s.journey.transferInterest = 0;
    }
    s.coach = null; // career-coach.js's note was about the old school's new coach
    C.save(s, m);
    try { root.gml_Script_s_refresh_strings(m, m); root.gml_Script_s_update_ui_colours(m, m); } catch (_) {}
    W.news(m, E.line('transferred', W.vars(m, s)) + ' (from ' + old + ')');
  }
  // The game keeps your own schedule as a separate saved list, so a transfer
  // has to rebuild it from the league schedule or you play the old school's games.
  function syncSchedule(m) {
    var old = m.gmlfixturelist, mine = Number(m.gmlmyteam_id), stale = false;
    if (!root.ds_exists(old, 2)) return false;
    for (var i = 0; i < root.ds_list_size(old); i++) {
      var f = root.ds_list_find_value(old, i);
      if (C.exists(f) && Number(C.get(f, 'away_team')) !== mine && Number(C.get(f, 'home_team')) !== mine) stale = true;
    }
    if (!stale) return false;
    var list = root.gml_Script_s_create_my_fixture_list(m, m);
    // Weeks already behind you are never played again.
    for (var j = root.ds_list_size(list) - 1; j >= 0; j--) {
      var g = root.ds_list_find_value(list, j);
      if (Number(C.get(g, 'week')) < Number(m.gmlweek) && C.get(g, 'human_win') === 'unplayed') root.ds_list_delete(list, j);
    }
    m.gmlfixturelist = list;
    root.gml_Script_s_destroy_map_file(m, m, old);
    return true;
  }
  // Saves made by an earlier transfer still hold the old school's list.
  RBC27.saveFields?.add('career/transfer-schedule', {loaded: function () {
    var m = C.master();
    if (m && C.state(m)?.transfers > 0) syncSchedule(m);
  }});
  // The head coach signs the class: the player doesn't recruit.
  function roleOf(p) { return String(C.get(p, 'rb_depth_pos') || C.get(p, 'position')); }
  function isQb(p) { return Number(C.get(p, 'position')) === 1; }
  function qbCount(m) {
    var n = 0;
    for (var i = 0; i < root.ds_list_size(m.gmlroster); i++) {
      var p = root.ds_list_find_value(m.gmlroster, i);
      if (C.exists(p) && isQb(p)) n++;
    }
    return n;
  }
  // No affordable QB recruit (or no room for one): a walk-on at the school's level.
  function ensureQbs(m) {
    for (var n = qbCount(m); n < 2; n++) {
      var q = root.gml_Script_s_create_player(m, m, 1, 19, 1, 2);
      if (!C.exists(q)) return;
      C.set(q, 'position', 1); C.set(q, 'rb_depth_pos', 'QB'); C.set(q, 'age', 19);
      C.set(q, 'teamid', m.gmlmyteam_id); C.set(q, 'signed_year', m.gmlyear);
      C.set(q, 'condition', 100); C.set(q, 'rc_cost', 0);
      try { root.gml_Script_s_college_correct_new_player(m, m, q); } catch (_) {}
      var level = teamStars(m, m.gmlmyteam) * 1.6 - n;
      ['skill', 'speed', 'strength', 'stamina'].forEach(function (k) {
        var v = Math.max(1, Math.min(10, Math.round(level + Math.random())));
        C.set(q, k, v); C.set(q, 'max_' + k, Math.min(10, v + 2));
      });
      root.ds_list_add(m.gmlroster, q);
    }
  }
  function coachSignsClass(m) {
    if (!(Number(m.gmlcollege_admissions_draft_round) > 0)) return;
    if (Number(m.gmlcollege_admissions_draft_round) === 1 || !(m.gmldraftlist >= 0 && root.ds_exists(m.gmldraftlist, 2)))
      root.gml_Script_s_create_draftlist(m, m);
    var max = typeof root.rb_nil_max_signings === 'function' ? root.rb_nil_max_signings() : 8;
    var counts = {};
    for (var i = 0; i < root.ds_list_size(m.gmlroster); i++) {
      var r = root.ds_list_find_value(m.gmlroster, i);
      if (C.exists(r)) counts[roleOf(r)] = (counts[roleOf(r)] || 0) + 1;
    }
    var signed = 0;
    while (signed < max && root.ds_list_size(m.gmldraftlist) > 0 && root.ds_list_size(m.gmlroster) < ROSTER_CAP) {
      var best = -1, bestScore = -1e9, credits = Number(m.gmlrecruitment_credits) || 0;
      for (var j = 0; j < root.ds_list_size(m.gmldraftlist); j++) {
        var q = root.ds_list_find_value(m.gmldraftlist, j);
        if (!C.exists(q) || (Number(C.get(q, 'rc_cost')) || 0) > credits) continue;
        var have = counts[roleOf(q)] || 0;
        if (Number(C.get(q, 'position')) === 1 && have >= 2) continue;
        var score = Number(root.gml_Script_s_get_player_rating(m, m, q)) + 3 * Math.max(0, 2 - have) + Math.random();
        if (isQb(q) && qbCount(m) < 2) score += 1000;
        if (score > bestScore) { bestScore = score; best = j; }
      }
      if (best < 0) break;
      var pick = root.ds_list_find_value(m.gmldraftlist, best);
      C.set(pick, 'signed_year', m.gmlyear);
      C.set(pick, 'teamid', m.gmlmyteam_id);
      root.ds_list_add(m.gmlroster, pick);
      m.gmlplayer_profile = pick;
      // Native bookkeeping: charges NIL, drops the pick and part of the pool.
      root.gml_Script_s_college_admissions_pick_player(m, m, best);
      counts[roleOf(pick)] = (counts[roleOf(pick)] || 0) + 1;
      signed++;
    }
    // Same close-out as btn_response_college_admissions_draft_done_yes,
    // without its trip to the hub.
    if (typeof root.rb_dynasty_sync_rosters === 'function') root.rb_dynasty_sync_rosters(m);
    if (typeof root.rb_dynasty_ai_recruit_class === 'function') root.rb_dynasty_ai_recruit_class(m);
    m.gmlcollege_admissions_draft_round = 0;
    root.gml_Script_s_destroy_draftlist(m, m);
    root.gml_Script_s_update_rank_after_adminssion_draft(m, m);
    W.news(m, 'Your head coach signed ' + signed + (signed === 1 ? ' recruit' : ' recruits') + ' for next season.');
  }
  function finish(m) {
    var s = C.state(m);
    root.RBC27ProLeague?.careerDraft(m, null);
    try { coachSignsClass(m); } catch (e) { C.warn('class', e); }
    try { ensureQbs(m); if (typeof root.rb_dynasty_sync_rosters === 'function') root.rb_dynasty_sync_rosters(m); } catch (e) { C.warn('qb', e); }
    if (Number(m.gmldraft_round) < 4) m.gmldraft_round = 4; // no NFL draft rounds
    s.offYear = Number(m.gmlyear);
    C.save(s, m);
    stayInSchool();
    chain = null;
  }

  function offseasonDue(m) {
    var s = C.state(m);
    return !!(s && Number(m.gmlweek) === 1 && Number(m.gmlyear) > 1 && s.offYear !== Number(m.gmlyear));
  }
  RBC27.modifiers('proLeague.careerReturning').add(OWNER, function (value, m) {
    return value || (C.playerSeason(m) && Number(m.gmlweek) === 1 && C.state(m)?.offYear === Number(m.gmlyear));
  });
  RBC27.hook('s_check_draft', OWNER, function (native) {
    return function (inst, other) {
      var m = C.master();
      try {
        if (C.playerSeason(m)) {
          if (root.RBC27ProLeague?.careerStatus(m)) {
            root.RBC27CareerScreen?.open();
            return;
          }
          if (draftPending) return;
          var s = C.state(m);
          if (s && s.done) {
            // The career is over: show the ending again.
            chain = {steps: [summary], at: 0};
            next();
            return;
          }
          if (offseasonDue(m)) {
            chain = {steps: [review, eligibility, declare, function (mm) {
              // A new head coach (career-coach.js) comes before the portal.
              if (root.RBC27CareerCoach) root.RBC27CareerCoach.step(mm, next); else next();
            }, portal, function (mm) {
              if(!root.RBC27Journey?.offseason?.(mm,next))next();
            }, function (mm) {
              finish(mm);
              root.gml_Script_s_check_draft(mm, mm);
            }], at: 0};
            next();
            return;
          }
          if (Number(m.gmlweek) === 1 && Number(m.gmlyear) > 1 && Number(m.gmldraft_round) < 4) m.gmldraft_round = 4;
        }
      } catch (e) { C.warn('offseason', e); chain = null; }
      return native.apply(this, arguments);
    };
  });
  RBC27.hook('s_dilemma_end', OWNER, function (native) {
    return function () {
      if (chain) { next(); return; }
      return native.apply(this, arguments);
    };
  });
  root.RBC27CareerOffseason = {owner: OWNER, running: function () { return !!chain; }, transfer: transfer, syncSchedule: syncSchedule, portalOffers: portalOffers, positionDepth: positionDepth,
    // The player already chose to declare, but the step waiting on Draft Prep
    // is only held in memory, so a reload loses it. Run draft night again.
    resumeDraft: function () {
      var m = C.master();
      if (!m || chain || draftPending || !C.playerSeason(m)) return false;
      chain = {steps: [draftNight], at: 0};
      next();
      return true;
    },
    // Console/testing: run the offseason chain now.
    run: function () { var m = C.master(); if (!m) return false; var s = C.state(m); s.offYear = 0; s.closedYear = 0; C.save(s, m); root.gml_Script_s_check_draft(m, m); return true; }};
})(typeof window !== 'undefined' ? window : globalThis);
