/*
 * RBC27 career mode: the shared core every career file reads from.
 *
 * High school and legacy QB saves use the engine's QB mode. Signing Day
 * starts a normal college Coach save with rb_player_career set to the
 * selected position. Only game day uses the player lock. Keep qb_mode off
 * after signing so the regular hub, league and offseason all run.
 *
 * The college build also deletes any save it loads with qb_mode=1 (the pro
 * QB career wasn't part of the college game), so in a career save this file
 * runs the startup load without that delete.
 *
 * Owns (RBC27.hook): s_setup_for_mode_CO, s_startup_handle_saved_game,
 * s_get_qb_pmap, s_choose_face. Acts after s_startup through
 * platform/startup.js's 'startup.after' list.
 *
 * Every career number lives in SHIPPED below (one table for the whole mode),
 * registered as the careerMode feature's tuning, so the debug panel can tune
 * it and RBC27Career.knob(key) reads it. Only the new careerCoach debug switch enables entry.
 *
 * Career files:
 *   career-core.js       this file: save detection, qb_mode, numbers, state
 *   career-text.js       college text for pro QB mode (strings, title)
 *   career-offers.js     the offers screen: scholarships, transfers, no coach jobs
 *   career-start.js      create QB -> high school season -> commit; HS games straight to kickoff
 *   career-life.js       plain rules: life stats, weekly tick, NIL, grades, health
 *   career-events.js     what happens to you: events, news, radio (writers' file)
 *   career-week.js       weekly bridge: prematch events, choices, news, benching
 *   career-matchday.js   game day: offense only, focus and injuries on the field
 *   career-coach.js      your school changes head coaches: scheme fit, trust, portal
 *   career-senior.js     plain rules: senior-year recruitment (weeks, offers, visits, pitch)
 *   career-recruit.js    HIGH SCHOOL page (senior season, board, visits) and OFFICIAL VISIT
 *   career-transfer.js   plain rules: the portal from your side (spot, NIL, interest, visits)
 *   career-portal.js     the TRANSFER PORTAL page (2-week window), opened by the offseason
 *   career-offseason.js  class signing, eligibility, transfer window, draft ending
 *   career-battle.js     plain rules: QB depth chart (starter battle), film, practice
 *   career-screen.js     the CAREER page shell (tabs); career-qbroom.js, career-lifepage.js
 *   career-feed.js       plain rules: the week's coach goal, draft stock words, THE FEED's posts
 *   career-hub.js        the hub's THIS WEEK panel, goal checks, THE FEED page (hub FEED button)
 *   career-journey.js    navigation, setup session, weekly clock and menu checkpoints
 *   career-ui.js         shared player screens, safe area and native team/fixture presentation
 *   career-hq.js         signed player's hub, training camp, league views, timeline and debug directory
 *   career-builder.js    creation, build choices, development and talents
 *   career-look.js       portrait composition and equipment previews
 *   career-settings.js   career difficulty, gameplay options and dynasty settings
 *   career-awards.js     award races, position leaders and personal honors
 *   career-social.js     relationships, commitments and finances
 *   career-phone.js      phone apps, mood, personal purchases and deal screens
 *   career-practice.js   player rotation, practice, position battles and combine
 *   career-pro.js        draft, contracts, professional games and retirement
 *
 * Console: RBC27Career.status(), RBC27Career.state().
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27Career) return;
  var RBC27 = root.RBC27, OWNER = 'career/career-core';


  // ---- Numbers ---------------------------------------------------------
  // One table for the career. Keys are unique across the game's knobs.
  var SHIPPED = {
    crDemoMode: 0,         // default to Signing Day into Coach Mode
    // Start: high school grade -> stars (native QB game rating + 2 win / 1 tie)
    crStar5: 13, crStar4: 10, crStar3: 6.5, crStar2: 3.5,
    // Life stats (0-100 unless noted)
    crFocusBase: 70,        // focus drifts back toward this each week
    crFocusDrift: 0.35,     // share of the gap closed per week
    crMisthrowPerFocus: 0.0025, // extra misthrow chance per focus point under 60
    crGradeStart: 3.0,      // GPA a freshman starts with (0.0-4.0)
    crGradeSuspend: 2.0,    // GPA below this at a grade check = suspended a game
    crGradeDrift: 0.05,     // weekly GPA pull toward 3.0 when nothing happens
    crClassCost: 0.25,      // GPA lost per skipped class / missed exam choice
    crCoachFloor: 20,       // coach meter never falls below this from life events
    crInjuryBase: 0.02,     // chance per played game of an injury at full condition
    crInjuryTired: 0.06,    // extra chance at condition 0 (linear)
    crInjuryPlayThrough: 2, // injury chance multiplier while playing hurt
    // NIL (dollars)
    crNilOfferClout: 35,    // clout needed for the first real NIL offer
    crNilPayScale: 1,       // multiplies every NIL deal's pay
    crNilEnergy: 6,         // condition a promo appearance costs per week
    // Events
    crEventChance: 0.85,    // chance a career event replaces the native prematch dilemma
    crPressSkip: 0.35,      // chance there's no press conference after a game you played
    crIncumbentBase: 2,     // the incumbent QB's bars: this + 0.8 x program stars (+-1)
    crStarterGap: 1,        // a school this many stars below you has no incumbent: you start day one
    crGoalCoach: 4,         // coach meter for meeting the week's goal (career-hub.js THIS WEEK)
    crGoalMiss: 2,          // coach meter lost for missing it
    crRomanceWeek: 3,       // earliest week of year 1 someone shows interest
    // Transfers
    crTransferMax: 2,       // transfers allowed in a career
    crTransferTrust: 35,    // coach meter at or below this at season end opens the portal
    // Senior-year recruitment (career-senior.js rules, career-recruit.js pages)
    crSrWeeks: 10,          // new real high school seasons; saved schedule length is authoritative
    crHsPrior: 7,           // the grade schools assume before your first high school game (a low 3-star)
    crSrVisits: 3,          // official visits, one a week
    crSrOfferAt: 60,        // interest a school needs to offer
    crSrReach: 1,           // a school this many stars above you is a reach...
    crSrReachAt: 92,        // ...and offers only at this interest (the "wowza" offer)
    crSrPerGrade: 2.5,      // interest per game-grade point above / below 9
    crSrNil: 250,           // NIL per week per program star a recruit is pitched
    crSrVisitBase: 10,      // interest a visit adds before the pitch is weighed
    // Transfer portal from your side (career-transfer.js rules, career-portal.js page)
    crPortalWeeks: 2,          // weeks the window stays open
    crPortalStarterEdge: 0.5,  // stars ahead of their best QB to walk in as STARTER (within = BATTLE)
    crPortalNil: 400,          // NIL per week per program star (scaled by your worth)
    crPortalVisitInterest: 20, // VISIT: interest gained
    crPortalVisitNil: 0.2,     // VISIT: NIL offer raised by this share
    crPortalDecay: 12,         // interest a school you didn't visit loses in a week (about)
    crPortalDropAt: 25,        // a school under this moves on
    crPortalCommitAt: 50,      // interest a school needs before you can commit
    // Coaching change (career-coach.js)
    crCoachTrustReset: 40,  // coach trust under a new head coach (+ scheme fit -5 / +5 / +10)
    crCoachQbChance: 0.4,   // chance a QB follows the new coach from the portal
    // Eligibility and draft
    crEligibility: 4,
    crDeclareYear: 3,       // first college year you may declare for the draft
    // QB depth chart (career-battle.js): 10 points per skill-bar point
    crBattleMargin: 3,      // a rival this far ahead of you at kickoff starts instead
    crFormKeep: 0.6,        // share of your form kept after each game
    crFormPerRating: 2,     // form per native game-rating point above / below 5
    crPlaybookStart: 30,    // playbook a freshman knows (0-100, adds playbook/10)
    crPlaybookWeekly: 1,    // playbook from team meetings each week
    crFilmPlaybook: 6,      // EXTRA FILM: playbook gained
    crFilmEnergy: 4,        // EXTRA FILM: condition it costs
    crPracticeForm: 3,      // PRACTICE: form gained
    crRepFreshness: 70,    // below this, fatigue starts to affect the depth chart
    crRepFatigue: 0.25,    // depth chart points per condition point below freshness
    crBackupGameReps: 2,   // opening reps for the first backup
    crPracticeGameReps: 4, // opening reps earned with a correct practice read
    crReserveMargin: 21,   // fourth-quarter margin for reserve snaps
    crPracticeSnaps: 10,   // maximum live formation setups in one field session
    crPracticeEnergy: 8,    // PRACTICE: condition it costs
    // Life page actions (career-life.js lifeAct), one a week
    crStudyGpa: 0.15,       // STUDY: GPA gained
    crStudyEnergy: 5,       // STUDY: condition it costs
    crDateHarmony: 12,      // DATE NIGHT: relationship gained
    crDateEnergy: 6,        // DATE NIGHT: condition it costs
    crAskOutChance: 0.45    // single: chance asking someone out works (+ clout/400)
  };
  RBC27.knobs('Career (test)', [
    {key: 'careerCoach', label: 'Career Mode: high school to Coach Mode', toggle: true, on: true},
    {key:'crDemoMode',label:'Career mode (full requires debug unlock)',min:0,max:1,step:1,base:SHIPPED.crDemoMode,select:true,names:['Full Career','Career Demo (High School Only)']},
    {key: 'crStar5', label: 'Career: high school grade for a 5-star', min: 8, max: 20, step: 0.5, base: SHIPPED.crStar5, plain: true},
    {key: 'crStar4', label: 'Career: high school grade for a 4-star', min: 5, max: 16, step: 0.5, base: SHIPPED.crStar4, plain: true},
    {key: 'crFocusBase', label: 'Career: focus resting level', min: 30, max: 100, step: 5, base: SHIPPED.crFocusBase, plain: true},
    {key: 'crMisthrowPerFocus', label: 'Career: extra misthrow chance per focus point under 60', min: 0, max: 0.01, step: 0.0005, base: SHIPPED.crMisthrowPerFocus, plain: true},
    {key: 'crGradeSuspend', label: 'Career: GPA below this = suspended at a grade check', min: 0, max: 3, step: 0.1, base: SHIPPED.crGradeSuspend, plain: true},
    {key: 'crCoachFloor', label: 'Career: coach meter floor from life events', min: 0, max: 40, step: 5, base: SHIPPED.crCoachFloor, plain: true},
    {key: 'crInjuryBase', label: 'Career: injury chance per game (rested)', min: 0, max: 0.1, step: 0.005, base: SHIPPED.crInjuryBase, plain: true},
    {key: 'crInjuryTired', label: 'Career: extra injury chance when exhausted', min: 0, max: 0.2, step: 0.01, base: SHIPPED.crInjuryTired, plain: true},
    {key: 'crNilPayScale', label: 'Career: NIL pay multiplier', min: 0.25, max: 4, step: 0.25, base: SHIPPED.crNilPayScale},
    {key: 'crEventChance', label: 'Career: chance of a career event before a game', min: 0, max: 1, step: 0.05, base: SHIPPED.crEventChance, plain: true},
    {key: 'crTransferTrust', label: 'Career: coach meter that opens the transfer portal', min: 0, max: 60, step: 5, base: SHIPPED.crTransferTrust, plain: true},
    {key: 'crSrOfferAt', label: 'Career senior year: interest a school needs to offer', min: 30, max: 90, step: 5, base: SHIPPED.crSrOfferAt, plain: true},
    {key: 'crSrReachAt', label: 'Career senior year: interest a reach school needs to offer', min: 60, max: 100, step: 2, base: SHIPPED.crSrReachAt, plain: true},
    {key: 'crPortalCommitAt', label: 'Career portal: interest a school needs before you can commit', min: 20, max: 90, step: 5, base: SHIPPED.crPortalCommitAt, plain: true},
    {key: 'crPortalDecay', label: 'Career portal: weekly interest loss without a visit', min: 0, max: 30, step: 1, base: SHIPPED.crPortalDecay, plain: true},
    {key: 'crCoachTrustReset', label: 'Career: coach trust under a new head coach', min: 10, max: 80, step: 5, base: SHIPPED.crCoachTrustReset, plain: true},
    {key: 'crCoachQbChance', label: 'Career: chance a QB follows a new coach', min: 0, max: 1, step: 0.05, base: SHIPPED.crCoachQbChance, plain: true},
    {key: 'crBattleMargin', label: 'Career: QB battle lead a rival needs to start', min: 0, max: 15, step: 1, base: SHIPPED.crBattleMargin, plain: true},
    {key: 'crFormPerRating', label: 'Career: QB battle form per game-rating point', min: 0, max: 5, step: 0.5, base: SHIPPED.crFormPerRating, plain: true}
  ]);
  RBC27.feature({id: 'careerMode', area: 'career', name: 'Career mode', debugKey: 'careerCoach', default: false, released: false, online: 'off', tuning: SHIPPED});
  function knob(key) {
    var v = RBC27.value('careerMode', key);
    return v == null ? SHIPPED[key] : v;
  }
  function knobs() {
    var out = {};
    Object.keys(SHIPPED).forEach(function (k) { out[k] = knob(k); });
    return out;
  }

  // ---- Game access -----------------------------------------------------
  function master() { var m = RBC27.master(); return m && !m.gmldead ? m : null; }
  function room() { try { return root.g_pBuiltIn.get_current_room(); } catch (_) { return -1; } }
  function exists(map) { try { return map != null && map !== -4 && root.ds_exists(map, 1); } catch (_) { return false; } }
  function get(map, key) { try { return root.ds_map_find_value(map, key); } catch (_) { return undefined; } }
  function set(map, key, value) { try { root.ds_map_set(map, key, value); } catch (_) {} }
  function exhibition() { return !!(root.global && (root.global.gmlexhibition || root.global.rbCollegeExhibition)); }
  function warn(where, e) { try { console.warn('[RBC27 career] ' + where, e); } catch (_) {} }

  // ---- Which save is a career -------------------------------------------
  var NEW_KEY = 'rbc27-career-new';
  // High school happens before the career save exists, so its season is
  // kept here ({file, h, st}) until you commit (career-start.js).
  var HS_KEY = 'rbc27-career-hs';
  function hsKey(file) { return HS_KEY + ':' + file; }
  function hsSaved(file) {
    file = file || activeFile();
    try {
      var storage = root.localStorage;
      var v = JSON.parse(storage.getItem(hsKey(file)) || storage.getItem(HS_KEY) || 'null');
      return v && v.file === file ? v : null;
    } catch (_) { return null; }
  }
  function hsKeep(h, st, file) {
    file = file || activeFile();
    if (!file) return;
    try {
      var storage = root.localStorage;
      if (h) storage.setItem(hsKey(file), JSON.stringify({file: file, h: h, st: st || null}));
      else storage.removeItem(hsKey(file));
      // Retire the old shared record only when this exact slot was saved or cleared.
      var old = JSON.parse(storage.getItem(HS_KEY) || 'null');
      if (old && old.file === file) storage.removeItem(HS_KEY);
    } catch (_) {}
  }
  function activeFile() { return root.global && root.global.gmlg_savename1; }
  function fileText(file) {
    var s = root.RBSaveStorage;
    try { return s && s.has(file) ? s.read(file) : null; } catch (_) { return null; }
  }
  function pendingFile() { try { return root.localStorage.getItem(NEW_KEY); } catch (_) { return null; } }
  function collegeText(text){return !!(text&&/\[savegame\]/i.test(text)&&(/(?:^|\n)\s*qb_mode\s*=\s*"?1(?:\.0+)?"?\s*(?:\r?\n|$)/i.test(text)||/(?:^|\n)\s*rb_player_career\s*=/i.test(text)));}
  var collegeCache = {file:null,text:null,value:false};
  function isCollegeSave(file) {
    file=file||activeFile(); if(!file)return false;
    var text=fileText(file);
    if(collegeCache.file!==file||collegeCache.text!==text)collegeCache={file:file,text:text,value:collegeText(text)};
    return collegeCache.value;
  }
  var cache = {file: null, career: false};
  function inCareerSave() {
    var file = activeFile();
    if (!file) return false;
    if (cache.file === file) return cache.career;
    var text = fileText(file), career;
    if (text && /\[savegame\]/i.test(text)) {
      career = collegeText(text);
      // The new career has been written: the mark has done its job.
      if (career && pendingFile() === file) { try { root.localStorage.removeItem(NEW_KEY); } catch (_) {} }
    } else {
      career = unlocked() && pendingFile() === file;
    }
    cache = {file: file, career: career};
    return career;
  }
  // The home screen calls this before reloading into an empty slot.
  // career false clears a mark left by an abandoned new career.
  // keepHs: going back to this slot's unfinished high school season.
  function prepareNew(file, career, keepHs) {
    if (!unlocked()) return;
    try {
      // Otherwise a high school season left unfinished in this slot ends here.
      if (!keepHs && hsSaved(file)) hsKeep(null, null, file);
    } catch (_) {}
    try {
      if (career) root.localStorage.setItem(NEW_KEY, file);
      else if (pendingFile() === file) root.localStorage.removeItem(NEW_KEY);
    } catch (_) {}
    cache.file = null;
  }
  // Both the high school demo and full mode share the release switch.
  // Full college career requires both the unreleased debug feature and
  // the explicit Full Career selection. Never enable either mode online.
  // Lobby and matchmaking are online-owned before the native simulation starts.
  // Do not broaden RBC27.online(): gameplay hooks need its match-only meaning.
  function onlineBusy() {
    return RBC27.online() || !!(root.RBC27Online && root.RBC27Online.busy);
  }
  function allowsCollege(debug,feature,mode,online){return !online&&debug===true&&feature===true&&Number(mode)===0;}
  function fullAllowed() { return unlocked() && allowsCollege(true,RBC27.on('careerMode'),knob('crDemoMode'),onlineBusy()); }
  function demo() { return unlocked() && !fullAllowed(); }
  function unlocked() { return RBC27.on('careerMode') && !onlineBusy(); }
  function collegeBlocked() { return !fullAllowed() && !onlineBusy() && !exhibition() && isCollegeSave(); }
  // Runtime safety net for an older/imported save or an unexpected enrollment.
  // Never clear qb_mode or delete/overwrite the existing college save.
  var redirecting=false;
  function enforceCollegeGate() {
    if(redirecting||!master()||room()<=0||!collegeBlocked())return false;
    var home=root.RBC27Home,saves=root.RBC27Saves;
    if(home&&home.lockCollege)home.lockCollege();
    var target=saves&&saves.safeDynastySlot&&saves.safeDynastySlot();
    if(target&&target!==saves.active()){
      var result=saves.select(target,false,true);
      if(result===true)redirecting=true;
    }else if(!home&&root.location&&/[?&]home=0(?:&|$)/.test(root.location.search||'')){
      // The optional no-home test URL must not suppress the lock screen.
      var url=new URL(root.location.href);url.searchParams.delete('home');redirecting=true;root.location.replace(url.href);
    }
    return true;
  }
  function active() {
    var m = master();
    return !!(unlocked() && !onlineBusy() && m && m.gmlco_mode && m.gmlqb_mode && inCareerSave() && !exhibition());
  }

  // Separate from active(): the old QB hub and QB-only events must stay
  // dormant for a player using the regular Coach Mode season.
  var signedPosition = null;
  if (RBC27.saveFields) RBC27.saveFields.add(OWNER, {
    fresh: function () { signedPosition = null; },
    load: function (io) { signedPosition = io.string('rb_player_career', '') || null; },
    save: function (io) { if (signedPosition) io.string('rb_player_career', signedPosition); }
  });
  function sign(m, position) {
    if (!fullAllowed() || !inCareerSave() || exhibition() || !m) return false;
    signedPosition = position;
    m.gmlqb_mode = 0;
    return true;
  }
  function coachPosition() {
    return signedPosition && fullAllowed() && !exhibition() && inCareerSave() ? signedPosition : null;
  }
  function signedPlayer(m) {
    return !!(m && m === master() && m.gmlco_mode && !m.rbHS && coachPosition());
  }
  function playerSeason(m) {
    return !!(m && m === master() && !m.rbHS && (active() || signedPlayer(m)) && qb(m) != null);
  }
  // Consult this before the draft owner removes athletes from the college roster.
  RBC27.modifiers('collegeDraft.playerManaged').add(OWNER, function (managed, ctx) {
    return managed || (playerSeason(ctx.master) && ctx.player === qb(ctx.master));
  });
  RBC27.modifiers('coaches.playerCareer').add(OWNER, function (isPlayer, m) {
    return isPlayer || signedPlayer(m);
  });
  RBC27.modifiers('proLeague.playerCareer').add(OWNER, function (isPlayer, m) {
    // Keep older enrolled QB careers eligible for the same NFL progression.
    return isPlayer || signedPlayer(m) || (fullAllowed() && isCollegeSave() && playerSeason(m));
  });

  // ---- qb_mode on in a career save --------------------------------------
  function careerOn(inst) {
    if (signedPosition || !unlocked() || onlineBusy() || !inst || inst.gmlqb_mode || !inCareerSave() || exhibition()) return;
    inst.gmlqb_mode = 1;
    inst.gmlfr_mode = 0;
    if (!inst.gmlrelationship_boss) inst.gmlrelationship_boss = 50;
    try { root.gml_Script_s_update_ui_colours(inst, inst); root.gml_Script_s_refresh_strings(inst, inst); } catch (e) { warn('ui', e); }
  }
  // s_startup is owned by platform/startup.js; it runs this list once
  // startup is done (the engine clears qb_mode during startup).
  RBC27.modifiers('startup.after').add(OWNER, function (_, inst) { careerOn(inst); });
  RBC27.hook('s_setup_for_mode_CO', OWNER, function (native) {
    return function () {
      var r = native.apply(this, arguments);
      try { careerOn(master()); } catch (e) { warn('college setup', e); }
      RBC27.modifiers('setup.afterMode').apply(null,master());
      return r;
    };
  });

  // Coach-only roster controls (REDSHIRT / RESERVE on player profiles, drawn
  // by the hand-written rb_dynasty_profile_* helpers in RetroBowl.js) are not
  // yours to use as a player. Wrapped like career-start.js wraps the
  // exhibition helpers: not a gml script, so not in the hook registry.
  var nativeProfileControls = root.rb_dynasty_profile_controls_allowed;
  if (typeof nativeProfileControls === 'function') root.rb_dynasty_profile_controls_allowed = function () {
    try { if (active() || signedPlayer(master())) return false; } catch (_) {}
    return nativeProfileControls.apply(this, arguments);
  };

  // Native s_startup_handle_saved_game, minus the step that deletes a save
  // loaded with qb_mode=1 and starts a new one. Other saves run the native.
  RBC27.hook('s_startup_handle_saved_game', OWNER, function (native) {
    return function (inst, other) {
      if (!inCareerSave()) return native.apply(this, arguments);
      inst.gmlfirst_load = false;
      var file = root.gml_Script_s_get_savename(inst, other);
      if (root.file_exists(file)) {
        root.gml_Script_s_loadgame(inst, other, file);
        inst.gmlfirst_load = true;
      } else {
        root.gml_Script_s_create_new_save(inst, other);
      }
      if (!root.ds_exists(inst.gmlteamlist, 2) || root.ds_list_size(inst.gmlteamlist) < 32) root.gml_Script_s_create_new_save(inst, other);
    };
  });

  // ---- Career state -----------------------------------------------------
  // Everything the career tracks beyond the native meters lives as one JSON
  // string on your QB's own player map (rb_career). Player maps are saved
  // with the roster, so it saves with the game and moves with you when you
  // transfer (the map itself moves to the new roster).
  var STATE_KEY = 'rb_career', ROOM_MATCH = 17, nativeQBDepth=0;
  function withNativeQB(fn){nativeQBDepth++;try{return fn();}finally{nativeQBDepth--;}}
  function qb(m) {
    m = m || master();
    if (signedPlayer(m)) {
      var list = roster();
      if (list >= 0) for (var i = 0; i < root.ds_list_size(list); i++) {
        var map = root.ds_list_find_value(list, i);
        if (exists(map) && get(map, STATE_KEY) != null) return map;
      }
      return null;
    }
    if (!m || !m.gmlqb_mode) return null;
    try { var p = root.gml_Script_s_get_qb_pmap(m, m); return exists(p) ? p : null; } catch (_) { return null; }
  }
  // The engine's "your QB" is the first quarterback on your roster. A pro QB
  // career never signs another QB, but a college roster does (recruits,
  // transfers), so in a career "your QB" is the one carrying rb_career, and
  // he is moved back to the front of the roster (outside a match, where the
  // lineup is already built) so the engine starts him as well.
  RBC27.hook('s_get_qb_pmap', OWNER, function (native) {
    return function () {
      var p = native.apply(this, arguments);
      try {
        if(nativeQBDepth)return p;
        if (exists(p) && get(p, STATE_KEY) != null) return p;
        var m = master();
        if (onlineBusy() || !m || !m.gmlco_mode || !m.gmlqb_mode || !inCareerSave()) return p;
        var list = roster();
        if (list < 0) return p;
        var at = -1, mine = -1;
        for (var i = 0; i < root.ds_list_size(list); i++) {
          var q = root.ds_list_find_value(list, i);
          if (q === p) at = i;
          else if (exists(q) && get(q, STATE_KEY) != null) { mine = i; break; }
        }
        if (mine < 0) return p;
        var me = root.ds_list_find_value(list, mine);
        if (at >= 0 && Number(get(me,'position'))===1 && room() !== ROOM_MATCH) { root.ds_list_set(list, at, me); root.ds_list_set(list, mine, p); }
        return me;
      } catch (e) { warn('qb map', e); return p; }
    };
  });
  // In a career your face (myface_x/y) is a player face, from the 8x8 player
  // grid, but s_choose_face marks it in the 9x4 coach grid when that grid
  // fills up, which throws (grid out of bounds) while new staff are made at
  // the season rollover. In a career the coach grid leaves your face out.
  RBC27.hook('s_choose_face', OWNER, function (native) {
    return function (inst, other, pmap, grid) {
      var m = master();
      if (onlineBusy() || !m || !m.gmlqb_mode || grid !== m.gmlface_grid_C || !inCareerSave()) return native.apply(this, arguments);
      var fx = m.gmlmyface_x, fy = m.gmlmyface_y;
      m.gmlmyface_x = -1; m.gmlmyface_y = -1;
      try { return native.apply(this, arguments); } finally { m.gmlmyface_x = fx; m.gmlmyface_y = fy; }
    };
  });
  // Your team's roster list (the one s_get_qb_pmap reads) and a player's
  // skill bars (average of the four, 1-10).
  // In a match the controller holds the lineup; on menus it's master.roster
  // (the same two places s_get_qb_pmap looks).
  function roster() {
    var c = RBC27.controller(), list = c && c.gmlteam_roster ? c.gmlteam_roster[Number(c.gmlhuman_team) || 0] : -1;
    if (!(list >= 0) || !root.ds_exists(list, 2)) { var m = master(); list = m ? m.gmlroster : -1; }
    return list >= 0 && root.ds_exists(list, 2) ? list : -1;
  }
  // Give the athlete a playable slot while keeping the school's other players.
  // At 30, the head coach must release a reserve before adding a scholarship.
  function placePlayer(m, p) {
    var list = m.gmlroster, count = root.ds_list_size(list), cut = -1, incumbent = null;
    var role = get(p, 'rb_depth_pos');
    for (var i = count - 1; i >= 0; i--) {
      var q = root.ds_list_find_value(list, i);
      if (!exists(q)) continue;
      if (Number(get(q, 'rb_reserve')) === 1) {
        if (cut < 0 || bars(q) < bars(root.ds_list_find_value(list, cut))) cut = i;
      } else if (Number(get(q, 'position')) === Number(get(p, 'position'))) {
        var otherRole = get(q, 'rb_depth_pos');
        if (!role || !otherRole || role === otherRole) {
          if (incumbent == null || !role || role === otherRole) incumbent = q;
        }
      }
    }
    if (count >= 30) {
      if (cut < 0) return false;
      var released = root.ds_list_find_value(list, cut);
      root.ds_list_delete(list, cut);
      root.ds_map_destroy(released);
    }
    if (incumbent != null && root.rb_dynasty_user_active_count?.(m) >= 24) set(incumbent, 'rb_reserve', 1);
    set(p, 'rb_reserve', 0);
    set(p, 'backup', false);
    root.ds_list_insert(list, 0, p);
    root.rb_dynasty_normalize_user?.(m);
    return true;
  }
  function bars(p) {
    return ['skill', 'speed', 'strength', 'stamina'].reduce(function (t, k) { return t + (Number(get(p, k)) || 1); }, 0) / 4;
  }
  var stateCache = {map: null, raw: null, obj: null};
  function state(m) {
    var p = qb(m);
    if (!p) return null;
    var raw = get(p, STATE_KEY);
    if (stateCache.map === p && stateCache.raw === raw && stateCache.obj) return stateCache.obj;
    var obj = null;
    try { obj = raw ? JSON.parse(String(raw)) : null; } catch (_) { obj = null; }
    if (!obj || typeof obj !== 'object') obj = {};
    if (root.RBC27CareerLife) root.RBC27CareerLife.normalize(obj, knobs());
    if (root.RBC27CareerBattle) root.RBC27CareerBattle.normalize(obj, knobs());
    root.RBC27CareerDevelopment?.restore(obj, m || master(), p);
    stateCache = {map: p, raw: raw, obj: obj};
    return obj;
  }
  function save(obj, m) {
    var p = qb(m);
    if (!p || !obj) return false;
    var raw = JSON.stringify(obj);
    set(p, STATE_KEY, raw);
    stateCache = {map: p, raw: raw, obj: obj};
    return true;
  }

  function status() {
    var m = master(), p = active() || coachPosition() ? qb(m) : null;
    if (!p) return {active: false, unlocked: unlocked(), careerSave: inCareerSave()};
    var benched = 0;
    try { benched = root.gml_Script_s_qb_mode_benched_status(m, m); } catch (_) {}
    return {active: true, unlocked: unlocked(), careerSave: true,
      player: String(get(p, 'fname') || '') + ' ' + String(get(p, 'lname') || ''), age: get(p, 'age'),
      eligibility: get(p, 'contract'), year: m.gmlyear, week: m.gmlweek, coach: m.gmlrelationship_boss,
      condition: get(p, 'condition'), benched: benched, life: state(m)};
  }

  if(typeof root.setInterval==='function')root.setInterval(function(){try{enforceCollegeGate();}catch(e){warn('college gate',e);}},500);

  root.RBC27Career = {
    owner: OWNER, sign: sign, coachPosition: coachPosition, signedPlayer: signedPlayer, playerSeason: playerSeason, SHIPPED: SHIPPED, knob: knob, knobs: knobs,
    onlineBusy: onlineBusy, unlocked: unlocked, demo: demo, fullAllowed:fullAllowed, isCollegeSave:isCollegeSave, collegeBlocked:collegeBlocked, enforceCollegeGate:enforceCollegeGate, active: active, roster: roster, bars: bars, inCareerSave: inCareerSave, prepareNew: prepareNew, hsSaved: hsSaved, hsKeep: hsKeep,
    master: master, placePlayer: placePlayer, qb: qb, player: qb, withNativeQB:withNativeQB,state: state, save: save, status: status,
    room: room, exists: exists, get: get, set: set, exhibition: exhibition, warn: warn
  };
})(typeof window !== 'undefined' ? window : globalThis);
