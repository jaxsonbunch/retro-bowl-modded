/*
 * RBC27 career start: create your player -> high school season -> commit ->
 * freshman year.
 *
 * The New Career screen asks for your name, face, setup, high school and
 * difficulty, and STARTING high school from the shared high-school picker.
 * Continue opens the HIGH SCHOOL page (career-recruit.js): your
 * senior season, a week at a time, with the recruiting board, official visits
 * and Signing Day (rules: career-senior.js). PLAY starts that week's game
 * straight at kickoff with the real high-school exhibition teams, uniforms,
 * generated rosters and fields, no team or uniform screens, and
 * you are the QB (the engine's QB mode, on for the match room only; defense
 * is simmed like every career game). Your stat line is graded with the native
 * QB game rating (the Performance screen's GAME RATING) plus 2 for a win, 1
 * for a tie; the season grade (later games count more) makes you a 1-5 star
 * prospect (thresholds crStar5..crStar2) and sets your starting skills.
 * Signing uses the selected college in native Coach Mode setup, then
 * tags a freshman on its final roster for career-matchday.js.
 * The season happens before the career save exists, so it is kept in
 * localStorage (RBC27Career.hsKeep) and picked up again on the New Career
 * screen after a reload. Stage lives in global.rbCareerHS:
 * senior (the page) <-> game -> graded -> senior ... -> commit.
 * Without career-recruit.js: one game, then the plain offers screen.
 *
 * Owns (RBC27.hook): btn_click_Details_Continue (others hold a dynasty start
 * through the 'setup.holdContinue' modifier, and act once a new dynasty's
 * school is set through 'setup.started' ({master})), s_set_up_qb_pmap,
 * s_college_details_starting_btn_action, s_get_college_details_starting_label_text
 * ('setup.startingLabel' and 'setup.startingPick' ({inst}: truthy = taken)
 * let another new-game flow own the STARTING column).
 * Adds to 'message.text' (menus/messages.js): the career welcome message.
 * Also wraps the hand-written exhibition helpers in RetroBowl.js (not
 * gml scripts, so not in the hook registry): rb_college_exh_begin (any
 * exhibition from a career save plays without qb_mode: QB mode reads your QB
 * from the career roster, which the exhibition swaps for a scratch one; the
 * exit restores the snapshot, qb_mode included), rb_college_exh_rosters
 * (your name and face on the high school QB) and rb_college_exh_postmatch
 * (read the stat line before the exhibition wipes the match rosters).
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || !root.RBC27Career || root.RBC27CareerStart) return;
  var RBC27 = root.RBC27, C = root.RBC27Career, OWNER = 'career/career-start';
  var ROOM_MATCH = 17, ROOM_DETAILS = 2, ROOM_HOME = 14;
  // Legacy unfinished careers retain their original fictional schedule.
  var HS_NAMES = ['Lincoln HS', 'Central HS'];
  var selection = null;
  var POSITIONS=root.RBC27CareerSenior.positions;
  var setup={file:null,position:0,stars:3};
  function currentSetup(){
    var file=root.global&&root.global.gmlg_savename1;
    if(setup.file!==file)setup={file:file,position:0,stars:3};
    return setup;
  }
  function initialGrade(stars){
    var k=C.knobs();
    return [0,k.crStar2/2,(k.crStar2+k.crStar3)/2,k.crHsPrior,(k.crStar4+k.crStar5)/2,k.crStar5+1][stars]||k.crHsPrior;
  }
  function setupLabels(inst,other,col){
    var cfg=currentSetup(), pos=POSITIONS[cfg.position];
    col.gmltitle='SETUP';col.gmltext=pos;
    var top=root.yyInst(inst,other,col.gmlbtn_label), bottom=root.yyInst(inst,other,col.gmlbtn_inst);
    // Replace the passive native label with the same real button object as
    // the rating control. It then receives the engine's usual mouse, touch,
    // keyboard and controller button handling.
    if(top && bottom && !col.rbSetupPositionButton){
      var id=root.instance_create_layer(top.x,top.y,top.layer,root.YYASSET_REF(0x14));
      var btn=root.yyInst(inst,other,id);
      if(btn){
        btn.image_xscale=bottom.image_xscale;btn.image_yscale=bottom.image_yscale;
        btn.gmlcol=bottom.gmlcol;btn.gmlactive=true;btn.visible=true;
        btn.gmlcolour=bottom.gmlcolour;btn.gmlbg_colour=bottom.gmlbg_colour;
        top.visible=false;top.gmlaction_tap=-4;
        col.rbSetupPositionButton=btn;
      }
    }
    var positionButton=col.rbSetupPositionButton;
    if(positionButton){
      positionButton.gmltext=col.gmltext;
      positionButton.gmlonClickAction=function(self,other){
        cfg.position=(cfg.position+1)%POSITIONS.length;setupLabels(self,other,col);
      };
    }
    if(bottom){
      bottom.gmltext=cfg.stars+' STAR';
      bottom.gmlonClickAction=function(self,other){cfg.stars=cfg.stars%5+1;setupLabels(self,other,col);};
    }
  }
  RBC27.hook('s_college_details_bottom_panel_init',OWNER,function(native){
    return function(inst,other){
      var result=native.apply(this,arguments);
      RBC27.modifiers('setup.panel').apply(null,inst);
      if(newCareer() && !hsStage('commit') && inst.gml_col){
        var col=root.yyInst(inst,other,inst.gml_col[0]);
        if(col)setupLabels(inst,other,col);
      }
      return result;
    };
  });
  function chosen() { return selection && selection.file === root.global.gmlg_savename1 ? selection : null; }
  function startingName() { var h=hs(), pick=chosen(); return h&&h.school ? h.school.name : pick ? pick.school.name : 'Select School'; }
  // The senior season's opponents, week 1 first (career-recruit.js PLAY WK n).
  // Short names: the HIGH SCHOOL page's schedule strip fits about 8 letters.
  var HS_RIVALS = ['Central HS', 'Weston HS', 'Lakeview HS', 'St. Paul', 'Valley HS', 'Eastside HS', 'Jackson HS', 'Oak Ridge HS'];

  function hs() { return !C.onlineBusy() && root.global && fixLook(root.global.rbCareerHS) || null; }
  // A player who never opens Appearance has skin and face -1. Store the look
  // the creator previews for that, so the field and portraits match it.
  function fixLook(h) {
    if (h) {
      if (!(h.skin >= 0 && h.skin <= 2)) h.skin = 2;
      if (!(h.faceX >= 0)) h.faceX = 7;
      if (!(h.faceY >= 0)) h.faceY = 2;
    }
    return h;
  }
  function hsStage(name) { var h = hs(); return !!(h && h.stage === name); }
  // Friday night football: only the senior-season exhibition scratch match,
  // including legacy careers. Never change the player's exhibition preference.
  RBC27.modifiers('lighting.nightRequired').add(OWNER, function (required) {
    return required || !!(root.global && root.global.rbCollegeExhibition &&
      (hsStage('game') || hsStage('graded')));
  });
  function list(asset) { try { return root.GetWithArray(root.YYASSET_REF(asset)) || []; } catch (_) { return []; } }

  // ---- Stars and offers (plain rules) ------------------------------------
  function stars(grade, k) {
    return grade >= k.crStar5 ? 5 : grade >= k.crStar4 ? 4 : grade >= k.crStar3 ? 3 : grade >= k.crStar2 ? 2 : 1;
  }
  function letterGrade(g) {
    return g >= 15 ? 'A+' : g >= 13 ? 'A' : g >= 11.5 ? 'A-' : g >= 10 ? 'B+' : g >= 8 ? 'B' : g >= 6.5 ? 'B-' :
      g >= 5 ? 'C+' : g >= 3.5 ? 'C' : g >= 2 ? 'C-' : 'D';
  }
  // Chance a school offers, by how far its size (0-5 stars, career-offers.js
  // programStars) sits above the prospect's stars.
  function offerChance(gap) { return gap > 0.75 ? 0 : gap > 0 ? 0.25 : gap > -1.5 ? 0.6 : 0.15; }
  function schools(m) {
    var stars = root.RBC27CareerOffers.programStars(m);
    return Object.keys(stars).map(function (uid) { return {uid: Number(uid), s: stars[uid]}; });
  }
  function makeOffers(m, top) {
    var all = schools(m), rows = all.filter(function (r) { return Math.random() < offerChance(r.s - top); });
    rows.sort(function (a, b) { return b.s - a.s; });
    var offers = rows.slice(0, 3 + 2 * top).map(function (r) { return r.uid; });
    if (!offers.length && all.length) {
      // Nobody bit: the weakest program in the country takes a walk-on.
      all.sort(function (a, b) { return a.s - b.s; });
      offers = [all[0].uid];
    }
    return offers;
  }

  // ---- High school game ----------------------------------------------------
  // h = the senior year's record when playing a later week (keeps name and
  // the open recruiting board); a fresh one for the opener.
  // High school uses native exhibition drive direction instead of the
  // dynasty key. Temporarily mirror the career's normal option for the
  // scratch game, and restore the separate exhibition preference afterward.
  var savedExhDirection=null;
  function applyCareerDirection(m){
    var map=m.gmlmap_options;
    if(!savedExhDirection)savedExhDirection={map:map,value:C.get(map,'exh_op_drivedir')};
    var dir=Number(C.get(map,'op_drivedir'));
    C.set(map,'exh_op_drivedir',[-1,0,1].includes(dir)?dir:1);
  }
  function restoreCareerDirection(){
    if(!savedExhDirection)return;
    C.set(savedExhDirection.map,'exh_op_drivedir',savedExhDirection.value);
    savedExhDirection=null;
  }
  function careerLevel(h){
    var d=root.RBC27Difficulty;
    if(!d)return;
    if(typeof h.realism==='boolean'&&h.realism!==d.realismOn())d.toggleRealism();
    if(h.difficulty!=null)d.set(h.difficulty);
  }
  function startHighSchool(m, h) {
    if (C.onlineBusy()) return false;
    h = h || {stage: 'game', fname: String(m.gmlfname || ''), lname: String(m.gmllname || ''), week: 1};
    h.stage = 'game'; h.over = false;
    root.global.rbCareerHS = h;
    careerLevel(h);
    root.rb_college_exh_begin(m, m);
    if (!root.global.rbCollegeExhibition || !root.global.gmlexh_fix) {
      if (h.school || h.week > 1) h.stage = 'senior'; else root.global.rbCareerHS = null;
      return false;
    }
    if (h.school) {
      var opponent = h.schedule && h.schedule[(h.week || 1) - 1];
      var home=!!(opponent&&opponent.homeGame);
      // Exhibition indexes: 0 = away, 1 = home. Select the actual human
      // team, not just the stadium or uniform.
      m.gmlplayerteamindex=home?1:0;
      if (!opponent || !root.RBC27HighSchools || !root.RBC27HighSchools.startCareerMatch(home?[opponent,h.school]:[h.school,opponent])) {
        root.rb_college_exh_exit(m, m); h.stage = 'senior'; return false;
      }
      h.kicked = false;
      return true;
    }
    // Legacy pre-update careers only: two low-rated schools stand in for high schools.
    var pool = [];
    for (var i = 0; i < root.ds_list_size(m.gmlteamlist); i++) {
      var t = root.ds_list_find_value(m.gmlteamlist, i), uid = Number(C.get(t, 'uid'));
      if (uid >= 32) pool.push({t: t, uid: uid, r: (Number(C.get(t, 'offense')) || 0) + (Number(C.get(t, 'defense')) || 0)});
    }
    pool.sort(function (a, b) { return a.r - b.r; });
    var low = pool.slice(0, Math.max(2, Math.floor(pool.length / 4)));
    var a = low.splice(Math.floor(Math.random() * low.length), 1)[0], b = low[Math.floor(Math.random() * low.length)];
    C.set(a.t, 'name', HS_NAMES[0]); C.set(b.t, 'name', HS_RIVALS[(Math.max(1, h.week || 1) - 1) % HS_RIVALS.length]);
    C.set(root.global.gmlexh_fix, 'away_team', a.uid);
    C.set(root.global.gmlexh_fix, 'home_team', b.uid);
    // Straight to kickoff: the uniform room opens (its Create picks each
    // side's kit; skipping it left both teams in plain black and white) and
    // kickoff() presses its PLAY at once.
    h.kicked = false;
    return true;
  }
  var ROOM_UNIFORMS = 47;
  var scrimmage = null, returnToPractice = false;
  RBC27.modifiers('exhibition.venue').add(OWNER, function (venue) {
    return scrimmage && !scrimmage.pro ? {uid:scrimmage.uid,neutral:false} : venue;
  });
  RBC27.modifiers('stadium.roof').add(OWNER, function (roof) {
    return scrimmage ? {name:'Practice',roof:'fixed'} : roof;
  });
  var practiceFields = ['fname','lname','position','rb_depth_pos','skin','face_x','face_y','face_set',
    'age','attitude','condition','backup','rb_reserve','rb_dynasty_id','rb_facescan_id',
    'skill','strength','speed','stamina','max_skill','max_strength','max_speed','max_stamina'];

  function startPractice(m, event, drill, pro, series) {
    var W = root.RBC27CareerWeek, B = root.RBC27CareerBattle;
    var setup = W?.rotation(m), s = C.state(m), uid = Number(m?.gmlmyteam_id);
    if (scrimmage || !setup?.plan.available || !s || !Number.isInteger(uid) || uid < 32 ||
        C.onlineBusy() || root.global.rbCollegeExhibition || !root.RBC27CareerMatchday ||
        root.RBC27FranchiseMatch?.active() || (event === 'drill' && !drill)) return false;
    var key = W.weekKey(m), k = C.knobs();
    if ((!event && B.actionUsed(s,key)) || C.get(setup.player,'injured') ||
        Number(C.get(setup.player,'condition')) <= k.crPracticeEnergy) return false;
    var camp = event === 'spring' || event === 'camp';
    var goalKey=event && s.journey?.key || key;
    scrimmage = {key:key, journeyKey:s.journey?.key, event:event, uid:uid, player:setup.player,
      file:root.global.gmlg_savename1,position:s.position || 'QB', ability:s.ability, gear:s.gear,
      gloves:s.journey?.build?.look?.gloves,
      matchLength:m.gmlop_matchlength,
      drill:drill, pro:pro, goal:drill || B.practiceGoal(s.position,goalKey),
      cap:drill ? drill.snaps : series ? 6 : (camp ? 2 : 1)*k.crPracticeSnaps, startedAt:Date.now(), snaps:0, kicked:false};
    try {
      RBC27.modifiers('career.practiceStart').apply(null, scrimmage);
      if (pro) return proPractice(m,scrimmage);
      var roster = scrimmage.roster = [], peers = m.gmlroster, trainee;
      for (var i = 0; i < root.ds_list_size(peers); i++) {
        var map = root.ds_list_find_value(peers,i);
        if (!C.exists(map) || C.get(map,'injured') || C.get(map,'suspended') || C.get(map,'resting')) continue;
        var row = {};
        practiceFields.forEach(function (field) { row[field] = C.get(map,field); });
        if (map === setup.player) {
          row.backup = false;
          row.rb_reserve = 0;
          trainee = row;
        } else roster.push(row);
      }
      if (!trainee) throw Error('Practice player unavailable');
      roster.unshift(trainee);
      root.rb_college_exh_begin(m,m);
      if (!root.global.rbCollegeExhibition || !C.exists(root.global.gmlexh_fix)) throw Error('Could not set up practice');
      C.set(root.global.gmlexh_fix,'away_team',uid);
      C.set(root.global.gmlexh_fix,'home_team',uid);
      m.gmlplayerteamindex = 1;
      m.gmlsim_action = 0;
      root.RBC27CareerScreen.close();
      return true;
    } catch (error) {
      if (root.global.rbCollegeExhibition) root.rb_college_exh_exit(m,m);
      scrimmage = null;
      C.warn('practice setup',error);
      return false;
    }
  }
  function proPractice(m,h) {
    // Stage a home scrimmage in a disposable copy. The franchise adapter
    // owns DS cleanup. No scheduled fixture or player stats are submitted.
    var q=h.pro;
    if (!q.player || q.finished || q.club<0 || !root.RBC27FranchiseMatch) throw Error('No practice team');
    var state=JSON.parse(JSON.stringify(root.RBC27ProLeague.state()));
    state.user=q.club;
    state.phase='season';
    state.week=1;
    state.pendingResult=null;
    state.weeks[0]=[{home:q.club,away:q.club,h:null,a:null}];
    state.rbDepthChart={club:q.club,ids:[q.player.id]};
    state.matchLength=m.gmlop_matchlength;
    state.difficulty=root.RBC27Difficulty?.setting();
    state.realism=root.RBC27Difficulty?.realismOn();
    var clubs=state.teams.map(function (_,id) {return root.RBC27Franchise.club(id);});
    var fields={rb_career_practice:1,backup:false,rb_reserve:0};
    ['skin','face_x','face_y','face_set','fname','lname','rb_depth_pos','condition'].forEach(function (field) {
      var value=C.get(h.player,field);
      if(value!=null)fields[field]=value;
    });
    root.RBC27FranchiseMatch.play(state,clubs,function (score,error) {
      if (!h.kicked) { scrimmage=null; return; }
      if (error || !score) h.line=null;
      finishPractice(h);
    },{career:{id:q.player.id,fields:fields}});
    if (scrimmage!==h) return false;
    h.kicked=true;
    return true;
  }
  function practiceRosters() {
    if (!scrimmage || scrimmage.pro) return;
    // Do not match slots by position in the default Year 1 roster. A
    // transfer, new position or promoted reserve might have no such slot.
    var m=C.master();
    for (var side = 0; side < 2; side++) {
      var list = side ? root.global.gmlexh_roster_p1 : root.global.gmlexh_roster_p0;
      if (list == null || !root.ds_exists(list,2)) continue;
      var count=root.ds_list_size(list), rows=scrimmage.roster;
      for (var i = 0; i < rows.length; i++) {
        var row=rows[i], map;
        if(i<count)map=root.ds_list_find_value(list,i);
        else {
          map=root.gml_Script_s_create_player(m,m,row.position,row.age||18,1,10);
          root.ds_list_add(list,map);
        }
        practiceFields.forEach(function (key) { if (row[key] != null) C.set(map,key,row[key]); });
        C.set(map,'teamid',scrimmage.uid);
        // Exhibition can reuse and reorder maps when the uniform room
        // rebuilds. Never leave the previous trainee marked on a teammate.
        if (side === 1 && i === 0) {
          C.set(map,'rb_career_practice',1);
          scrimmage.scratchPlayer = map;
        } else if (C.get(map,'rb_career_practice')) C.set(map,'rb_career_practice',0);
      }
      for (var extra=count-1;extra>=rows.length;extra--) {
        var unused=root.ds_list_find_value(list,extra);
        root.ds_list_delete(list,extra);
        if(C.exists(unused))root.ds_map_destroy(unused);
      }
    }
  }
  // Reading the on-field tracker must not commit a partial rep to a save.
  function practiceLine(session, c) {
    if (!session || session !== scrimmage) return null;
    c = c || RBC27.controller();
    if (!c) return null;
    var p = session.scratchPlayer;
    if (!C.exists(p)) p = root.RBC27CareerMatchday.statMap?.(c,session.position);
    if (!C.exists(p)) return null;
    return root.RBC27CareerSenior.statLine(session.position,function (key) {
      return C.get(p,key);
    });
  }
  function practiceSnapshot(c) {
    var line = practiceLine(scrimmage,c);
    if (line) scrimmage.line = line;
  }
  function finishPractice(session) {
    if (session !== scrimmage) return;
    var m = C.master(), W = root.RBC27CareerWeek, B = root.RBC27CareerBattle;
    if (root.global.rbCollegeExhibition) root.rb_college_exh_exit(m,m);
    restoreCareerDirection();
    scrimmage = null;
    if (C.onlineBusy() || root.global.gmlg_savename1 !== session.file || !C.signedPlayer(m) ||
        C.player(m) !== session.player || W.weekKey(m) !== session.key) return;
    if (session.pro) {
      var current=root.RBC27ProLeague.careerStatus(m);
      if (current?.player?.id!==session.pro.player.id || current.club!==session.pro.club ||
          current.year!==session.pro.year || current.week!==session.pro.week) return;
    }
    var s = C.state(m), effect;
    if (session.line && s) {
      effect = session.event ? root.RBC27CareerPractice.finishTeam(m,session,s) :
        B.finishPractice(s,C.knobs(),session.key,session.goal,session.line);
      if (effect && !session.event) root.RBC27CareerDevelopment?.earnPractice(s,session.key);
      if (effect && C.save(s,m)) {
        W.applyNative(m,effect);
        root.gml_Script_s_savegame(m,m);
      }
    }
    var rooms = root.JSON_game?.GMRooms || [];
    var hub = rooms.findIndex(function (room) { return room?.pName === 'rm_home'; });
    if (hub >= 0) {
      returnToPractice = effect && session.event ? 'fieldReport' : session.event === 'drill' ? 'drills' : session.event || true;
      root.room_goto(root.YYASSET_REF(0x03000000 + hub));
    }
  }
  function practiceStep() {
    if (returnToPractice && root.room_get_name?.(C.room()) === 'rm_home') {
      var page = returnToPractice;
      returnToPractice = false;
      if (typeof page === 'string' && root.RBC27Journey) root.RBC27Journey.open(page);
      else root.RBC27CareerScreen.open('qbroom');
    }
    var h = scrimmage, m = C.master();
    if (!h || !m) return;
    if (C.onlineBusy()) {
      h.line = null;
      finishPractice(h);
      return;
    }
    if (!h.pro && !root.global.rbCollegeExhibition) { restoreCareerDirection(); scrimmage = null; return; }
    if (!h.kicked && C.room() === ROOM_UNIFORMS) {
      h.kicked = true;
      m.gmlplayerteamindex = 1;
      applyCareerDirection(m);
      root.gml_Script_s_set_up_uniforms_exhibition(m,m);
      if (!C.exists(h.scratchPlayer)) { finishPractice(h); return; }
      root.gml_Script_btn_click_Exhibition_Play(m,m);
      if(h.matchLength!=null)m.gmlop_matchlength=h.matchLength;
    }
    var c = RBC27.controller();
    if (!h.pro && C.room() !== ROOM_MATCH && !h.ending && Date.now() - h.startedAt > 30000) { finishPractice(h); return; }
    if (!h.kicked || h.ending || C.room() !== ROOM_MATCH || !c || !h.snaps ||
        Number(c.gmlstate) !== 1 || Number(c.gmlcomm_stage) === 14 || h.kickPending || root.global.gmlreplay_do) return;
    practiceSnapshot(c);
    if (root.RBC27CareerBattle.practiceComplete(h,h.line)) {
      h.ending = true;
      var score = c.gmlteam_score || [], side = Number(c.gmlhuman_team);
      root.gml_Script_s_end_match(c,c,Math.sign((Number(score[side]) || 0) - (Number(score[1-side]) || 0)));
    }
  }

  function kickoff() {
    var h = hs(), m = C.master();
    if (!h || !m || h.stage !== 'game' || h.kicked || C.room() !== ROOM_UNIFORMS) return;
    h.kicked = true;
    try {
      if(h.school){var fixture=h.schedule&&h.schedule[(h.week||1)-1];m.gmlplayerteamindex=fixture&&fixture.homeGame?1:0;}
      applyCareerDirection(m);
      root.gml_Script_s_set_up_uniforms_exhibition(m, m);
      root.gml_Script_btn_click_Exhibition_Play(m, m);
      // Play copies Exhibition's length to the scratch master. The match
      // room opens next step, so only change that copy before kickoff.
      if (h.matchLength != null) m.gmlop_matchlength = h.matchLength;
    } catch (e) { restoreCareerDirection(); C.warn('hs kickoff', e); }
  }
  // In the match you are the QB, like every career game: the engine's QB mode
  // is on for the high school match room only (the exhibition clears it, and
  // its post-match screens are not QB-mode screens), off again at full time.
  function hsQbMode() {
    var h = hs(), m = C.master();
    if (!h || !m) return;
    var want = (h.stage === "game" && C.room() === ROOM_MATCH && !h.over) ? 1 : 0;
    if (h.stage === 'game' && Number(m.gmlqb_mode) !== want) m.gmlqb_mode = want;
  }
  RBC27.matchEnd.listen(OWNER, {before: function () {
    var h = hs(), m = C.master();
    if (scrimmage) practiceSnapshot(RBC27.controller());
    if (h && h.stage === 'game' && m) { h.over = true; m.gmlqb_mode = 0; }
  }});

  var nativeBegin = root.rb_college_exh_begin;
  if (typeof nativeBegin === 'function') root.rb_college_exh_begin = function (inst, other) {
    var career = C.inCareerSave();
    var r = nativeBegin.apply(this, arguments);
    try {
      var m = C.master();
      if (career && m && root.global.rbCollegeExhibition) m.gmlqb_mode = 0;
    } catch (e) { C.warn('exhibition', e); }
    return r;
  };
  var nativeRosters = root.rb_college_exh_rosters;
  if (typeof nativeRosters === 'function') root.rb_college_exh_rosters = function () {
    var r = nativeRosters.apply(this, arguments);
    if (scrimmage) { practiceRosters(); return r; }
    try {
      var h = hs(), m = C.master();
      var l = m&&Number(m.gmlplayerteamindex)===1?root.global.gmlexh_roster_p1:root.global.gmlexh_roster_p0;
      if (h && h.stage === 'game' && m && l >= 0) {
        var wanted=root.RBC27CareerSenior.positionId(h.position||'QB'),p=null,fallback=null;
        for(var i=0;i<root.ds_list_size(l);i++){
          var candidate=root.ds_list_find_value(l,i),role=Number(C.get(candidate,'position'));
          if(role===wanted){p=candidate;break;}
          if(wanted===9&&role===8&&fallback===null)fallback=candidate;
        }
        if(p===null&&fallback!==null){p=fallback;C.set(p,'position',9);C.set(p,'rb_depth_pos','S');}
        if(p===null){C.warn('hs roster position missing',h.position);return r;}
        C.set(p, 'fname', h.fname); C.set(p, 'lname', h.lname);
        C.set(p,'rb_career_hs',1);['targets','pbu','yac','td_allowed'].forEach(function(k){C.set(p,'stat_career_'+k,0);});
        var ability=Number(h.ability)||Number(h.stars)||3;
        ['skill','speed','strength','stamina'].forEach(function(k){C.set(p,k,k==='speed'?5+Math.max(1,Math.min(5,Math.round(ability))):Math.max(1,Math.min(10,Math.round(ability*2))));});
        C.set(p, 'skin', h.skin ?? m.gmlmy_skin); C.set(p, 'face_x', h.faceX ?? m.gmlmyface_x); C.set(p, 'face_y', h.faceY ?? m.gmlmyface_y);
      }
    } catch (e) { C.warn('hs roster', e); }
    return r;
  };
  var nativePost = root.rb_college_exh_postmatch;
  if (typeof nativePost === 'function') root.rb_college_exh_postmatch = function () {
    try { if (hsStage('game')) grade(); } catch (e) { C.warn('hs grade', e); }
    var session = scrimmage;
    var result = nativePost.apply(this, arguments);
    if (session) root.setTimeout(function () { finishPractice(session); },0);
    return result;
  };

  function grade() {
    var h = hs(), m = C.master(), c = list(0x69)[0];
    if (!c || !c.gmlteam_roster) return;
    var side=Number(c.gmlhuman_team)===1?1:0;
    var qb = null, roster = c.gmlteam_roster[side];
    for (var i = 0; roster >= 0 && i < root.ds_list_size(roster); i++) {
      var p = root.ds_list_find_value(roster, i);
      if (C.get(p,'rb_career_hs')===1 || (Number(C.get(p,'position'))===root.RBC27CareerSenior.positionId(h.position||'QB')&&C.get(p,'fname')===h.fname&&C.get(p,'lname')===h.lname)) { qb = p; break; }
    }
    var st = function (k) { return qb ? Math.round(Number(C.get(qb, k)) || 0) : 0; };
    var us = Number(c.gmlteam_score[side]) || 0, them = Number(c.gmlteam_score[1-side]) || 0;
    var rules=root.RBC27CareerSenior;
    h.stats=Object.assign(rules.statLine(h.position||'QB',st),{us:us,them:them});
    h.stats.g=rules.performance(h.stats);
    h.grade=h.stats.g+(us>them?2:us===them?1:0);
    // The recruiting board owns gradual development; do not overwrite its
    // stored rating with a single game's grade.
    if(!board())h.stars=stars(h.grade,C.knobs());
    h.stage = 'graded';
  }

  function intro(h) {
    var s = h.stats || {}, n = (h.offers || []).length;
    var line=(s.us>s.them?'Won ':s.us<s.them?'Lost ':'Tied ')+s.us+'-'+s.them+'. '+root.RBC27CareerSenior.lineText(s)+'.';
    var ev = root.RBC27CareerEvents, quip = ev ? ev.line('hsGrade' + h.stars, {name: h.fname + ' ' + h.lname}) : '';
    return 'Senior night: ' + line + '\n\nRecruiters graded you a ' + letterGrade(h.grade) + ' (' + h.stars + '-star prospect). ' +
      n + (n === 1 ? ' school has' : ' schools have') + ' offered you a scholarship.' + (quip ? '\n\n' + quip : '');
  }
  function showOffers() {
    var m = C.master(), h = hs();
    if (!m || !h) return;
    restoreCareerDirection();
    if (root.global.rbCollegeExhibition) root.rb_college_exh_exit(m, m);
    m = C.master();
    // Leaving the exhibition lands on Options. The senior-year pages belong to
    // the career room (the board hides itself anywhere else), so go there.
    root.room_goto(root.YYASSET_REF(0x03000000 + ROOM_DETAILS));
    if (board()) {
      // A week you played: back to the page with its result.
      h.stage = 'senior';
      root.RBC27CareerRecruit.played(h);
      return;
    }
    if (root.RBC27CareerRecruit && seniorYear(m, h)) return;
    h.offers = makeOffers(m, h.stars);
    h.stage = 'offers';
    root.RBC27CareerOffers.open({
      title: 'Scholarship Offers', confirm: 'Commit to $teamname?', offers: h.offers, intro: intro(h),
      commit: function (uid) {
        h.commit = uid;
        if(!C.fullAllowed()){ stopDemoCommit(h); return; }
        h.stage = 'commit';
        root.room_goto(root.YYASSET_REF(0x03000000 + ROOM_DETAILS));
      }
    });
  }
  function board() { return !!(root.RBC27CareerRecruit && root.RBC27CareerRecruit.state()); }
  function schedule(h) {
    if (h && Array.isArray(h.schedule)) return h.schedule.map(function(t){return t.name;});
    // Do not extend a fictional senior season already saved under the old rules.
    return HS_RIVALS.slice(0,7);
  }
  // Continue on the New Career screen: the HIGH SCHOOL page, before any game.
  function openHighSchool(m) {
    if (C.onlineBusy()) return false;
    var pick = chosen();
    if (!pick || !root.RBC27CareerRecruit) return false;
    var h = {stage: 'senior', fname: String(m.gmlfname || ''), lname: String(m.gmllname || ''), week: 0, stars: currentSetup().stars, initialStars: currentSetup().stars, position: POSITIONS[currentSetup().position],
      skin:m.gmlmy_skin, faceX:m.gmlmyface_x, faceY:m.gmlmyface_y,
      school: pick.school, schedule: pick.schedule};
    root.global.rbCareerHS = h;
    if (root.RBC27Journey?.create(m,h,function(){
      if (!seniorYear(m,h)) root.global.rbCareerHS=null;
    })) return true;
    if (seniorYear(m, h)) return true;
    root.global.rbCareerHS = null;
    return false;
  }
  // Back on the New Career screen after a reload: pick the season up again.
  var resumedFile = null;
  // Debug jump requests are tied to an empty Career file on the originating
  // tab. Use the normal recruiting board and the actual state schedule.
  const JUMP_KEY='rbc27-career-jump';
  let jumping=false;
  // Reuse the native school picker and the existing senior-season board.
  // Nothing is persisted until the player accepts the complete profile.
  function beginCreation(m){
    const H=root.RBC27Journey;
    if(jumping||!H||H.current()||!m||!C.fullAllowed()||!newCareer()||hs()||board()||C.isCollegeSave())return;
    const cfg=currentSetup(),h={stage:'senior',week:0,stars:cfg.stars,initialStars:cfg.stars,position:POSITIONS[cfg.position],
      fname:root.gml_Script_s_get_random_first_name(m,m,true),lname:root.gml_Script_s_get_random_last_name(m,m),
      skin:m.gmlmy_skin,faceX:m.gmlmyface_x,faceY:m.gmlmyface_y};
    H.create(m,h,function(){
      if(!newCareer()||!C.fullAllowed()||!h.school)return;
      h.initialStars=h.stars;
      m.gmlfname=h.fname;m.gmllname=h.lname;
      root.global.rbCareerHS=h;
      if(!seniorYear(m,h))root.global.rbCareerHS=null;
    });
  }
  function jumpRequest(m){
    if(!C.fullAllowed()||!m||C.room()!==ROOM_DETAILS||!C.active())return;
    var req;
    try{req=JSON.parse(root.sessionStorage.getItem(JUMP_KEY));}catch(_){return;}
    if(!req||req.file!==root.global.gmlg_savename1)return;
    root.sessionStorage.removeItem(JUMP_KEY);
    if(Date.now()-req.at>180000||C.hsSaved()||C.isCollegeSave())return;
    var HS=root.RBC27HighSchools;
    jumping=true;
    HS.loadState({id:'40',code:'SC',name:'South Carolina',available:true}).then(function(data){
      if(!newCareer()||hs()||req.file!==root.global.gmlg_savename1)return;
      var school=data.teams.find(function(t){return /byrnes/i.test(t.name);})||data.teams[0];
      var h={stage:'senior',fname:'Jordan',lname:'Hill',week:0,stars:4,initialStars:4,
        position:POSITIONS.includes(req.pos)?req.pos:'QB',skin:m.gmlmy_skin,faceX:m.gmlmyface_x,faceY:m.gmlmyface_y,
        school:school,schedule:HS.schedule(data,school),journey:{testSlot:true}};
      if(h.schedule.length!==10||!seniorYear(m,h))return;
      if(req.sign)for(var n=0;n<10;n++){
        var btn=root.document.querySelector('#rbc-recruit [data-act="sim"]');
        if(!btn)break;
        btn.click();
      }
    }).catch(function(e){C.warn('high school jump',e);}).finally(()=>{jumping=false;});
  }
  function resume() {
    // A hidden home screen can mean matchmaking, exhibition or Options,
    // not that the player selected Continue Career.
    var home = root.RBC27Home && root.RBC27Home.state;
    if (C.onlineBusy() || (home && (home.visible || home.away))) return;
    var m = C.master(), saved = C.hsSaved();
    if(!saved&&C.room()===ROOM_DETAILS){jumpRequest(m);beginCreation(m);}
    if (!saved || !saved.h || !saved.st || !m || C.room() !== ROOM_DETAILS || !C.active()) return;
    if (resumedFile === saved.file || (root.RBC27Home && root.RBC27Home.state.visible)) return;
    resumedFile = saved.file;
    var h = saved.h;
    if(h.stage!=='demo-news'&&h.stage!=='demo-end')h.stage = 'senior';
    root.global.rbCareerHS = h;
    if (h.fname) m.gmlfname = h.fname;
    if (h.lname) m.gmllname = h.lname;
    if (!seniorYear(m, h, saved.st)) root.global.rbCareerHS = null;
  }
  // Senior year (career-recruit.js): the rest of the high school season,
  // visits and Signing Day. The board starts empty and discovers schools
  // from the full college pool after each completed week.
  function seniorYear(m, h, st) {
    if (C.onlineBusy()) return false;
    var all=schools(m),year=Number(m.gmlyear)||1;
    var off=root.RBC27CareerOffseason;
    var board=all.map(function(r){
      var t=root.gml_Script_s_get_team_by_id(m,m,r.uid),since=Number(C.get(t,'rb_coach_since'));
      var level=root.RBC27Conferences.level(Number(C.get(t,'conference')),r.uid);
      return {uid:r.uid,name:String(C.get(t,'name')||'?').toUpperCase(),stars:r.s,level:level,
        state:String(C.get(t,'state')||'').trim().toUpperCase(),
        depth:off?.positionDepth(m,r.uid,h.position||'QB'),
        tenure:since>0?Math.max(1,year-since+1):3};
    });
    if(!board.length)return false;
    // Old saves retain their current offers/visits; future weeks discover
    // more programs from the same complete college pool.
    if(st){
      if(!Array.isArray(st.pool)){st.pool=board;st.homeState=h.school&&h.school.stateCode||'';}
      var current=new Map(board.map(function(row){return [row.uid,row.depth];}));
      st.rows.concat(st.pool).forEach(function(row){if(current.get(row.uid))row.depth=current.get(row.uid);});
    }
    // Old seasons did not save venues. Keep completed away games and fill
    // in the remaining schedule once; the recruiting board persists it.
    if(Array.isArray(h.schedule)&&root.RBC27HighSchools&&h.schedule.some(function(t){return typeof t.homeGame!=='boolean';})){
      h.schedule=root.RBC27HighSchools.assignVenues(h.schedule,st?Number(st.week)||0:0);
    }
    var demoStage=!C.fullAllowed()&&(h.stage==='demo-news'||h.stage==='demo-end')?h.stage:null;
    if(!demoStage)h.stage = 'senior';
    root.RBC27CareerRecruit.open({m: m, h: h, schools: board, st: st, demoStage:demoStage, prior: initialGrade(h.initialStars||h.stars||3), discover: true, homeState: h.school&&h.school.stateCode||'', schedule: schedule(h), commit: function (uid, info) {
      h.commit = uid; h.stars = info.stars; h.grade = info.grade; h.nil = info.nil; h.record = info.record; h.offer=info.offer;
      if(!C.fullAllowed()){
        // Demo ends before any college roster or college save is created.
        root.RBC27CareerRecruit.showDemo(uid,info);
        return;
      }
      h.stage = 'commit';
      h.pressed = false;
      // The recruiting overlay stays opaque until the college hub is ready.
      // If the details room is already underneath it, initialize in place.
      if(C.room()!==ROOM_DETAILS)root.room_goto(root.YYASSET_REF(0x03000000 + ROOM_DETAILS));
    }});
    return true;
  }
  function exitHighSchool(completed){
    var h=hs(), R=root.RBC27CareerRecruit;
    if(completed)C.hsKeep(null);
    else if(h&&R&&R.state())C.hsKeep(h,R.state());
    if(R)R.leave();
    root.global.rbCareerHS=null;
    resumedFile=null;
    if(completed)selection=null;
    if(root.RBC27Home){root.RBC27Home.tab('home');root.RBC27Home.open();}
  }
  // Online owns the native exhibition scratch space. Release any leftover
  // high-school UI and match before joining a lobby. The last persisted
  // recruiting board remains untouched, so an interrupted week can be replayed.
  function suspendForOnline() {
    if (RBC27.online()) return false;
    var g = root.global, h = g && g.rbCareerHS, R = root.RBC27CareerRecruit;
    var practiceActive = typeof scrimmage !== 'undefined' && scrimmage;
    var scratch = (practiceActive || (h && (h.stage === 'game' || h.stage === 'graded'))) && g.rbCollegeExhibition;
    if (g) g.rbCareerHS = null;
    resumedFile = null;
    if (R) R.leave();
    try {
      restoreCareerDirection();
      if (scratch) {
        var m = C.master();
        if (!m || typeof root.rb_college_exh_exit !== 'function') return false;
        root.rb_college_exh_exit(m, m);
        if (practiceActive) scrimmage = null;
      }
    } catch (e) { C.warn('suspend for online', e); return false; }
    return true;
  }
  function stopDemoCommit(h) {
    // Legacy offers or a stale pending commit must never initialize college.
    var R=root.RBC27CareerRecruit;
    if(h&&R&&R.state()&&typeof R.showDemo==='function'){
      R.showDemo(h.commit,{stars:h.stars,grade:h.grade,nil:h.nil,record:h.record});
    }else{
      exitHighSchool(true);
      if(root.RBC27Home)root.RBC27Home.toast('CAREER DEMO COMPLETE');
    }
  }
  function finishCommit() {
    var h = hs(), m = C.master();
    if(!h||!m)return false;
    if(!C.fullAllowed()){stopDemoCommit(h);return false;}
    var first = root.yyInst(m, m, 100025), last = root.yyInst(m, m, 100026), fave = root.yyInst(m, m, 100037);
    var sel = root.global.gmlg_m && root.yyInst(m, m, root.global.gmlg_m).gmlteam_selections;
    if (!first || !last || !sel) return false;
    first.gmltext = h.fname; last.gmltext = h.lname;
    if (fave) fave.gmlstate = false;
    sel.gmlstarting_team_id = h.commit;
    sel.gmlfavorite_team_id = h.commit; // no Favorite selector in Career
    root.gml_Script_btn_click_Details_Continue(m, m);
    return true;
  }
  function applyProspect(m) {
    var h = hs();
    var life = C.state(m);
    if (life) {
      life.enrollmentYear = Number(m.gmlyear) || 1;
      if (h.offer) { life.journey = life.journey || {}; life.journey.offer=h.offer; }
      life.stars = h.stars; life.ability=Number(h.ability)||h.stars;life.position=h.position||'QB';life.hsGrade = h.grade; life.school = Number(m.gmlmyteam_id);
      if(h.journey){
        life.journey=Object.assign({},life.journey,h.journey);
        root.RBC27CareerSocial?.signing?.(life,h);
        ['skin','faceX','faceY','fname','lname'].forEach(function(k){if(h[k]!=null)life[k]=h[k];});
        delete life.journey.key;
        root.RBC27CareerBuilder?.sync(life,m,C.player(m));
      }
      if (h.school) { life.highSchool = h.school.name; life.highSchoolId = h.school.uid; }
      life.clout = Math.min(100, life.clout + 6 * (h.stars - 1));
      // The collective's NIL pitch from senior year (career-recruit.js).
      if (h.nil > 0) life.deals.push({brand: String(C.get(m.gmlmyteam, 'name')).toUpperCase() + ' COLLECTIVE', pay: h.nil, weeks: 12, energy: 0});
      C.save(life, m);
    }
    var ev = root.RBC27CareerEvents;
    var news = h.fname + ' ' + h.lname + ', a ' + h.stars + '-star '+(h.position||'QB')+' from ' + (h.school ? h.school.name : HS_NAMES[0]) + ', has committed to ' + String(C.get(m.gmlmyteam, 'name')) + '.';
    root.gml_Script_s_add_news(m, m, news + (ev ? ' ' + ev.line('commitQuip' + Math.min(h.stars, 5), {}) : ''));
  }

  function setupPositionPlayer(m,h){
    var pos=h.position||'QB', nativePos=root.RBC27CareerSenior.positionId(pos);
    var p=root.gml_Script_s_create_player(m,m,nativePos,18,1,10);
    if(!C.exists(p))return null;
    C.set(p,'position',nativePos);C.set(p,'rb_depth_pos',pos==='LB'?'OLB':pos);
    C.set(p,'teamid',m.gmlmyteam_id);
    C.set(p,'fname',h.fname);C.set(p,'lname',h.lname);
    C.set(p,'rb_facescan_id','');C.set(p,'rb_year1_real_roster',0);C.set(p,'rb_reserve',0);
    C.set(p,'age',18);C.set(p,'contract',C.knob('crEligibility'));C.set(p,'signed_year',m.gmlyear);C.set(p,'condition',100);C.set(p,'backup',false);
    C.set(p,'skin',h.skin??m.gmlmy_skin);C.set(p,'face_x',h.faceX??m.gmlmyface_x);C.set(p,'face_y',h.faceY??m.gmlmyface_y);
    C.set(p,'xp',0);C.set(p,'xp_level',1);C.set(p,'attitude',50);
    ['skill','speed','strength','stamina'].forEach(function(k){
      C.set(p,k,k==='speed'?5+Math.max(1,Math.min(5,Math.round(Number(h.ability)||h.stars||3))):Math.max(1,Math.min(10,Math.round((Number(h.ability)||h.stars||3)*2))));
      C.set(p,'max_'+k,10);
    });
    C.set(p,'rb_career',JSON.stringify({position:pos,ability:Number(h.ability)||h.stars,stars:h.stars}));
    if (C.placePlayer(m, p)) return p;
    root.ds_map_destroy(p);
    return null;
  }
  RBC27.hook('s_set_up_qb_pmap', OWNER, function (native) {
    return function () {
      var r = native.apply(this, arguments);
      try {
        var m = C.master(), p = m && m.gmlco_mode ? C.qb(m) : null;
        if (p) { C.set(p, 'age', 18); C.set(p, 'contract', C.knob('crEligibility')); }
      } catch (e) { C.warn('qb pmap', e); }
      return r;
    };
  });

  // Attach after native Continue, which replaces the entire opening roster.
  RBC27.hook('btn_click_Details_Continue', OWNER, function (native) {
    return function (inst, other) {
      if (C.onlineBusy()) return;
      var m = C.master();
      if(m&&C.collegeBlocked()){C.enforceCollegeGate();return;}
      if(m&&C.active()&&hs()){
        // Native Continue is never an alternate way past the high-school board.
        if(!hsStage('commit'))return;
        if(!C.fullAllowed()){stopDemoCommit(hs());return;}
      }
      if (m && C.active() && !hs()) {
        // New careers must select a real high school before continuing.
        if (!chosen()) { chooseHighSchool(inst); return; }
        try {
          m.gmlfname = String(root.yyInst(inst, other, 100025).gmltext || '') || root.gml_Script_s_get_random_first_name(m, m, true);
          m.gmllname = String(root.yyInst(inst, other, 100026).gmltext || '') || root.gml_Script_s_get_random_last_name(m, m);
          if (openHighSchool(m)) return;
        } catch (e) { C.warn('hs start', e); root.global.rbCareerHS = null; }
        return; // never fall through to a native college start before commitment
      }
      // A dynasty (not a career) can be held here by another rule, e.g. Coach
      // Development's starter pick; that rule calls resume() to go on.
      if (!m) return native.apply(this, arguments);
      if (!C.active()) {
        var self = this, args = arguments;
        if (RBC27.modifiers('setup.holdContinue').apply(false,
            {master: m, resume: function () { var r0 = native.apply(self, args); started(); return r0; }}) === true) return;
        var result = native.apply(this, arguments);
        started();
        return result;
      }
      var h = hs();
      if (!h || !C.sign(m, h.position || 'QB')) return;
      careerLevel(h);
      var news = root.ds_list_size(m.gmlnewslist);
      var r = native.apply(this, arguments);
      m = C.master();
      careerLevel(h); // New-file defaults can turn Realism back on.
      if (h.matchLength != null) m.gmlop_matchlength = h.matchLength;
      // Replace the announcement that the freshman was hired as head coach.
      if (root.ds_list_size(m.gmlnewslist) > news) root.ds_list_delete(m.gmlnewslist, news);
      var player = setupPositionPlayer(m, h);
      if (!C.exists(player) || C.player(m) !== player || Number(m.gmlmyteam_id) !== Number(h.commit))
        throw new Error('Career signing did not attach to the selected college');
      applyProspect(m);
      var coach = root.RBC27Coaches?.person(m.gmlmyteam);
      if (coach?.n) {
        var names = coach.n.split(' ');
        m.gmlfname_coach = names.shift();
        m.gmllname_coach = names.join(' ');
      }
      started(true);
      root.RBC27ProLeague?.ensure();
      root.gml_Script_s_savegame(m, m);
      root.global.rbCareerHS = null;
      C.hsKeep(null);
      if (root.RBC27CareerRecruit) root.RBC27CareerRecruit.finishTransition();
      return r;
    };
  });

  function started(playerCareer) {
    try { RBC27.modifiers('setup.started').apply(null, {master: C.master(), playerCareer: !!playerCareer}); }
    catch (e) { C.warn('setup.started', e); }
  }

  setInterval(function () {
    try {
      hsQbMode(); kickoff(); practiceStep();
      if(!scrimmage&&!returnToPractice&&!hs()&&C.fullAllowed()&&!C.onlineBusy()){
        if(C.room()===ROOM_DETAILS&&!root.RBC27Journey?.current())resume();
        else if(C.room()===ROOM_HOME)root.RBC27Journey?.returnToHub?.();
      }
    }
    catch (e) {
      if (scrimmage) {
        var session = scrimmage;
        session.line = null;
        C.warn('practice',e);
        finishPractice(session);
      }
    }
  },100);
  setInterval(function () {
    try {
      if (C.onlineBusy() || scrimmage || returnToPractice) return;
      var h = hs();
      if (!h) { resume(); return; }
      if (h.stage === 'game' && !root.global.rbCollegeExhibition) {
        // Quit the game: back to the page, the week unplayed.
        restoreCareerDirection();
        if (board()) {
          h.stage = 'senior'; root.RBC27CareerRecruit.reopen();
          if (C.room() !== ROOM_DETAILS) root.room_goto(root.YYASSET_REF(0x03000000 + ROOM_DETAILS));
        }
        else root.global.rbCareerHS = null;
      }
      else if (h.stage === 'graded' && C.room() !== ROOM_MATCH) showOffers();
      else if (h.stage === 'commit' && C.room() === ROOM_DETAILS && !h.pressed) { if (finishCommit()) h.pressed = true; }
    } catch (e) { C.warn('hs step', e); }
  }, 500);

  // PLAY WEEK n on the senior-year board.
  function playWeek(week) {
    var m = C.master(), h = hs();
    if (!m || !h) return false;
    h.week = week;
    return startHighSchool(m, h);
  }
  // ---- New Career screen ---------------------------------------------------
  // STARTING opens the shared picker; the college UID is only set on commitment.
  function newCareer() { return C.active() && C.room() === ROOM_DETAILS; }
  // Only the pre-college menu uses this school. Never expose a stale
  // selection to another save, a normal exhibition or the college career.
  function menuSchool() {
    if (!C.active() || (root.RBC27Home && root.RBC27Home.state && root.RBC27Home.state.visible)) return null;
    var h = hs();
    if (h && h.stage !== 'commit' && h.school && (newCareer() || (root.RBC27CareerRecruit && root.RBC27CareerRecruit.visible))) return h.school;
    if (!h && newCareer()) { var pick = chosen(); return pick ? pick.school : null; }
    return null;
  }
  function chooseHighSchool(button) {
    var hsApi=root.RBC27HighSchools;
    if (!hsApi || !newCareer() || hs()) return;
    var file=root.global.gmlg_savename1, old=startingName().toUpperCase();
    hsApi.openSchool({valid:function(){return newCareer()&&!hs()&&root.global.gmlg_savename1===file;},
      onPick:function(school,games){
        selection={file:file,school:school,schedule:games};
        if (root.RBC27TeamMenus) root.RBC27TeamMenus.apply();
        // Native details buttons can cache their text on room creation. Update
        // the matching instance as well as the dynamic label hook below.
        var m=C.master(), label=school.name.toUpperCase();
        if(button && typeof button.gmltext==='string' && button.gmltext.toUpperCase()===old)button.gmltext=label;
        try {
          var rooms=root.JSON_game&&root.JSON_game.GMRooms;
          var room=rooms&&rooms[ROOM_DETAILS];
          (room&&room.pInstances||[]).forEach(function(x){
            var inst;
            try {inst=root.yyInst(m,m,x.id);} catch (_) {return;}
            if(inst && typeof inst.gmltext==='string' && inst.gmltext.toUpperCase()===old)inst.gmltext=label;
          });
        } catch (_) {}
      }});
  }
  RBC27.hook('s_get_college_details_starting_label_text', OWNER, function (native) {
    return function () {
      try { if (newCareer() && !hsStage('commit')) return startingName().toUpperCase(); } catch (_) {}
      return RBC27.modifiers('setup.startingLabel').apply(native.apply(this, arguments), {});
    };
  });
  RBC27.hook('s_college_details_starting_btn_action', OWNER, function (native) {
    return function () {
      try { if (newCareer()) { if (!hsStage('commit')) chooseHighSchool(arguments[0]); return; } } catch (_) {}
      // Another start's own STARTING pick (truthy = taken), e.g. Coach mode's NFL club.
      if (RBC27.modifiers('setup.startingPick').apply(false, {inst: arguments[0]})) return;
      return native.apply(this, arguments);
    };
  });
  RBC27.modifiers('message.text').add(OWNER, function (text) {
    try {
      if (newCareer() && text === root.gml_Script_s_str(C.master(), C.master(), 'msg_Welcome_CO')) {
        return 'Welcome to Retro Bowl Ultimate!\n\nChoose your starting high school and your initial prospect rating. You start with no interested colleges.\n\n' +
          'Play your games, take your official visits and commit before Signing Day. Play well and the big schools come calling. Play badly and you\'ll be walking on.';
      }
    } catch (_) {}
  });

  root.RBC27CareerStart = {owner: OWNER, practice:function () { return scrimmage; }, startPractice:startPractice, suspendForOnline:suspendForOnline, exitHighSchool:exitHighSchool, menuSchool: menuSchool, highSchool: function () { return C.onlineBusy() ? null : (hs() || C.hsSaved()); }, playWeek: playWeek, stars: stars, letterGrade: letterGrade, offerChance: offerChance, stage: function () { var h = hs(); return h && h.stage; }};
  root.RBC27CareerStart.practiceLine = practiceLine;
})(typeof window !== 'undefined' ? window : globalThis);
