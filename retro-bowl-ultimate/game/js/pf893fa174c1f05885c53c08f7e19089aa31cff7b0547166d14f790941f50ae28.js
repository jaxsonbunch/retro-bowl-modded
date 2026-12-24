/* RBC27 coach jobs: at season end you see the real openings from the
 * coaching carousel, apply to up to 3 (4 if you took calls in season), and
 * hear back before the CPU carousel fills the rest. Replaces the native Job Offers chooser in
 * college dynasty (debug toggle 'coachJobs' until it ships).
 *
 * Who owns what:
 *   openings          dynasty-coaches.js (RBC27Coaches.openings): the same
 *                     firing / retirement rules as the carousel, decided on
 *                     this season's record and kept for the rollover
 *   hiring fit       coach-ladder.js (RBC27CoachLadder.requirement /
 *                     reachable): team rating + ladder bar, one level up
 *   expectations     job-security.js (RBC27JobSecurity.preview)
 *   season review     job-security.js (RBC27JobSecurity.season / fired):
 *                     run at the job step; fired = no STAY, jobs at or below
 *                     your level, and one of them always offers
 *   this file         fit labels, applications, offers, the HTML screen,
 *                     and the hand-off to the native job move
 *
 * Plug-ins (RBC27.modifiers, applied here; dynasty/dilemmas.js and
 * dynasty/decision-cards.js add to them):
 *   coachJobs.applications        how many you may pick (knob jobApps)
 *   coachJobs.offerChance         one school's chance of an offer
 *   coachJobs.voluntaryDeparture  you took a job you applied for
 *   coachJobs.stayed              you kept your job (STAY, not fired)
 *   coachJobs.rows                more openings (coordinator-start.js adds
 *                                 OC and DC jobs: rows with role and rung)
 *   coachJobs.accepted            you took a job (any job, fired or not)
 *   coachJobs.take                a row's own rule makes the move instead
 *                                 of the native job move (pro-league.js:
 *                                 NFL rows); call ctx.accept() once the
 *                                 job is secured, then return true
 *   coachJobs.fired               you were fired somewhere else too
 *   coachJobs.screen              the screen's data (pro-league.js: your
 *                                 NFL club in the CURRENT panel)
 *                                 (pro-league.js: by your NFL club)
 *
 * Plain logic (RBC27CoachJobs.fit / .resolve) runs in Node tests
 * (tests/coach-jobs.test.cjs). Offline only.
 */
(function (root) {
  'use strict';

  // ---- Plain logic ---------------------------------------------------------
  var SHIPPED = {jobStrong: 0.85, jobRunning: 0.5, jobLong: 0.15, jobJump: 0.08, jobJumpWins: 0.75, jobApps: 3};
  // margin = your coach rating - what the job asks (team rating + ladder bar)
  function fit(margin) {
    if (margin >= 2) return 'strong';
    if (margin >= 0) return 'running';
    if (margin >= -3) return 'long';
    return 'locked';
  }
  // 'jump' = a job two levels up: always shown as a long shot, with its own
  // (smaller) chance.
  var LABEL = {strong: 'STRONG FIT', running: 'IN THE RUNNING', long: 'LONG SHOT', jump: 'LONG SHOT', locked: 'OUT OF REACH'};
  // One seeded number per school and season, so re-opening the screen or
  // reloading the save never rerolls a decision.
  function hashRand(seed, year, uid) {
    var a = (Number(seed) || 1) ^ Math.imul(Number(year) || 1, 2246822519) ^ Math.imul((Number(uid) || 0) + 7, 3266489917);
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  // apps: [{uid, label}]  ->  [{uid, label, offer}]
  function resolve(apps, seed, year, knobs, adjustChance) {
    knobs = knobs || SHIPPED;
    var chance = {strong: knobs.jobStrong, running: knobs.jobRunning, long: knobs.jobLong, jump: knobs.jobJump, locked: 0};
    return apps.map(function (a) {
      var base = chance[a.label] || 0;
      var odds = adjustChance ? adjustChance(base, a) : base;
      return {uid: a.uid, label: a.label, offer: hashRand(seed, year, a.uid) < odds};
    });
  }
  var api = {fit: fit, resolve: resolve, hashRand: hashRand, LABEL: LABEL, SHIPPED: SHIPPED};
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  if (!root || root.RBC27CoachJobs) return;
  root.RBC27CoachJobs = api;
  if (!root.RBC27) return;
  var RBC27 = root.RBC27, OWNER = 'dynasty/coach-jobs';

  RBC27.knobs('Coach jobs + security', [
    {key: 'coachJobs', label: 'Coach jobs screen: apply to up to 3 real openings at season end (4 after taking calls)', toggle: true, on: true, fixed: true},
    {key: 'jobStrong', label: 'Coach jobs: chance a Strong fit school offers', min: 0, max: 1, step: 0.05, base: SHIPPED.jobStrong, pct: true, fixed: true},
    {key: 'jobRunning', label: 'Coach jobs: chance an In the running school offers', min: 0, max: 1, step: 0.05, base: SHIPPED.jobRunning, pct: true, fixed: true},
    {key: 'jobLong', label: 'Coach jobs: chance a Long shot school offers', min: 0, max: 1, step: 0.05, base: SHIPPED.jobLong, pct: true, fixed: true},
    {key: 'jobJump', label: 'Coach jobs: chance a school two levels up offers', min: 0, max: 0.5, step: 0.01, base: SHIPPED.jobJump, pct: true, fixed: true},
    {key: 'jobJumpWins', label: 'Coach jobs: win share you need this season before schools two levels up look at you', min: 0, max: 1, step: 0.05, base: SHIPPED.jobJumpWins, pct: true, fixed: true},
    {key: 'jobApps', label: 'Coach jobs: applications allowed', min: 1, max: 6, step: 1, base: SHIPPED.jobApps}
  ]);
  RBC27.feature({id: 'coachJobs', area: 'dynasty', name: 'Coach jobs screen', default: true, online: 'off',
    tuning: {jobStrong: SHIPPED.jobStrong, jobRunning: SHIPPED.jobRunning, jobLong: SHIPPED.jobLong, jobJump: SHIPPED.jobJump, jobJumpWins: SHIPPED.jobJumpWins, jobApps: SHIPPED.jobApps}});
  function knobs() {
    var out = {};
    Object.keys(SHIPPED).forEach(function (k) { var v = RBC27.value('coachJobs', k); out[k] = v == null ? SHIPPED[k] : v; });
    return out;
  }

  // ---- Reading the game ----------------------------------------------------
  function exists(t) { return !!(t && t !== -4 && root.ds_exists(t, 1)); }
  function get(t, k) { return root.ds_map_find_value(t, k); }
  function num(t, k, d) { var v = Number(get(t, k)); return Number.isFinite(v) ? v : d; }
  function coachDynasty(m) {
    try { return !!(m && m.gmlco_mode && !m.gmlqb_mode && !RBC27.modifiers?.('coaches.playerCareer')?.apply(false, m) && !(root.global && root.global.gmlexhibition)); }
    catch (_) { return false; }
  }
  var LEVEL = ['D2', 'FCS', 'G5', 'POWER'];
  // Job security (job-security.js, shipped): the season review
  // and whether your school fired you. Fired = no STAY, jobs at or below
  // your level, and one of them always offers.
  function security() { var J = root.RBC27JobSecurity; return J && J.active && J.active() ? J : null; }
  function wasFired(m) {
    var J = security();
    return !!RBC27.modifiers('coachJobs.fired').apply(!!(J && J.fired(m)), {master: m});
  }
  // Your win share this season (ties count half), read before the rollover.
  function seasonShare(m) {
    var me = m.gmlmyteam;
    if (!exists(me)) return 0;
    var w = num(me, 'wins', 0), l = num(me, 'losses', 0), d = num(me, 'ties', 0);
    return w + l + d ? (w + d / 2) / (w + l + d) : 0;
  }
  function teamRow(m, t, why) {
    var off = 0, def = 0;
    try {
      off = Number(root.gml_Script_s_get_team_offense_with_reputation_boost(m, m, t)) || 0;
      def = Number(root.gml_Script_s_get_team_defense_with_reputation_boost(m, m, t)) || 0;
    } catch (_) {}
    var ladder = root.RBC27CoachLadder;
    var fit = applicationFit(m, t, off + def);
    return {
      uid: Number(get(t, 'uid')), t: t, name: String(get(t, 'name') || ''),
      level: LEVEL[ladder ? ladder.level(t) : 2] || '', why: why,
      prestige: Math.round(num(t, 'rb_nil_prestige', 50)),
      off: off / 2, def: def / 2, need: Math.round(fit.need * 10) / 10,
      wins: num(t, 'wins', 0), losses: num(t, 'losses', 0), label: fit.label, reachable: fit.reachable
    };
  }
  // Your level on the ladder (one lower while you are a coordinator).
  function userLevel(m) {
    var L = root.RBC27CoachLadder;
    return L.userLevel ? L.userLevel(m) : L.level(m.gmlmyteam);
  }
  function rung(r) { return r.rung != null ? r.rung : LEVEL.indexOf(r.level); }
  function applicationFit(m, t, fallback) {
    var ladder = root.RBC27CoachLadder, rating = Number(m.gmlcoach_rating) || 1;
    var need = ladder ? ladder.requirement(t) : fallback;
    // You compete with CPU candidates, so the ladder is softer here than for
    // native offers: one level up is normal, two levels up is a long shot
    // (jobJump), and Power schools prefer coaches who've been at that level
    // (moving up into Power tops out at In the running).
    var gap = ladder && m.gmlmyteam != null ? ladder.level(t) - userLevel(m) : 0;
    var reachable = gap <= 2;
    // Native rule: no offer from your favourite team before year 3.
    if (Number(m.gmlyear) < 3 && Number(get(t, 'uid')) === Number(m.gmlfavourite_team_id)) reachable = false;
    var label = reachable ? fit(rating - need) : 'locked';
    // A jump also needs a big season (jobJumpWins, 75% = 9-3): your coach
    // rating is career-long, so a 6-6 year alone shouldn't open Power doors.
    if (gap === 2) label = reachable && rating - need >= -5 && seasonShare(m) >= knobs().jobJumpWins ? 'jump' : 'locked';
    else if (label === 'strong' && gap === 1 && ladder.level(t) === 3) label = 'running';
    return {need: need, label: label, reachable: reachable};
  }
  function read() {
    var m = RBC27.master();
    if (!coachDynasty(m) || !root.RBC27Coaches || !root.RBC27Coaches.openings) return null;
    var rows = root.RBC27Coaches.openings(m)
      .filter(function (o) { return exists(o.t) && Number(get(o.t, 'uid')) !== Number(m.gmlmyteam_id); })
      .map(function (o) { return teamRow(m, o.t, o.why); });
    // Coordinator jobs (dynasty/coordinator-start.js): a row with role OC or
    // DC, and rung = the ladder level it counts as (a Power OC job is a G5
    // rung).
    rows = RBC27.modifiers('coachJobs.rows').apply(rows, {master: m, row: function (t, why) { return teamRow(m, t, why); }});
    // Best jobs first, like CFB 27: the highest level and prestige you can
    // reach lead the list (a national champion sees Power jobs, not D2 ones).
    // Jobs out of reach and step-downs below your level fold away (render).
    var me = root.gml_Script_s_get_team_by_id(m, m, m.gmlmyteam_id);
    var myLevel = root.RBC27CoachLadder && exists(me) ? userLevel(m) : 0;
    // 'coachJobs.fired': another job can fire you too (dynasty/pro-league.js: the NFL).
    var fired = wasFired(m);
    // Fired: every job at or below your level will at least look at you
    // (a long shot at worst, whatever your rating); jobs above it are shut.
    if (fired) rows.forEach(function (r) { if (rung(r) <= myLevel && r.label === 'locked' && r.reachable) r.label = 'long'; });
    if (fired && !rows.some(function (r) { return r.label !== 'locked' && rung(r) <= myLevel; })) {
      // Nowhere to go: the worst-judged coach at or below your level goes.
      var t = root.RBC27Coaches.forceOpening ? root.RBC27Coaches.forceOpening(m, myLevel) : null;
      if (t) { var forced = teamRow(m, t, 'fired'); if (forced.label === 'locked') forced.label = 'long'; rows.push(forced); }
    }
    rows.forEach(function (r) {
      var lv = rung(r);
      r.group = r.label === 'locked' ? 'reach' : fired ? (lv > myLevel ? 'reach' : 'main') : lv < myLevel ? 'below' : 'main';
      if (fired && r.group === 'reach') r.label = 'locked';
      r.lv = lv;
    });
    var group = {main: 0, reach: 1, below: 2};
    rows.sort(function (a, b) { return group[a.group] - group[b.group] || b.lv - a.lv || b.prestige - a.prestige; });
    var J = security(), expectations = new Map();
    // Previews only mean something while job security sets the goals; with it
    // off, the screen keeps its old tap-to-take behaviour.
    var previews = !!(J && J.preview && !m.rbHS && (!J.active || J.active()));
    if (previews) rows.forEach(function (row) {
      if (!row.role) row.preview = J.preview(m, row.t, expectations);
    });
    if(m.rbHS)rows.forEach(function(row){
      var t=root.ds_list_find_value(m.gmlteamlist,row.uid);
      row.level=m.rbHS.classes[Number(root.gml_Script_s_get_subdivision(m,m,t))-1]?.name||'HS';
    });
    var mine = exists(me) ? teamRow(m, me, '') : {off: 0, def: 0};
    var review = J && Number(m.gmlcollege_draft_stage) === 99 ? J.season(m) : null, live = null;
    try { live = J && !review ? J.view() : null; } catch (_) {}
    var secNow = review ? review.sec : live ? live.sec : null;
    // Applications: the knob, plus what this season's decisions added (a
    // coach who took calls from other schools gets one more).
    var apps = Math.max(1, Math.round(Number(RBC27.modifiers('coachJobs.applications').apply(knobs().jobApps, {master: m})) || knobs().jobApps));
    return RBC27.modifiers('coachJobs.screen').apply({m: m, rows: rows, previews: previews, apps: apps, rating: Number(m.gmlcoach_rating) || 1, year: Number(m.gmlyear) || 1,
      fired: fired, review: review, sec: secNow, secStatus: secNow != null && root.RBC27JobSecurity.status ? root.RBC27JobSecurity.status(secNow) : '',
      seed: Number(m.gmlschedule_seed) || 1, myName: exists(me) ? String(get(me, 'name') || '') : '',
      myUid: Number(m.gmlmyteam_id), myW: exists(me) ? num(me, 'wins', 0) : 0, myL: exists(me) ? num(me, 'losses', 0) : 0,
      myPrestige: exists(me) ? Math.round(num(me, 'rb_nil_prestige', 50)) : 0, myOff: mine.off, myDef: mine.def,
      myLevel: m.rbHS?m.rbHS.classes[Number(root.gml_Script_s_get_subdivision(m,m,me))-1]?.name:root.RBC27CoachLadder && exists(me) ? LEVEL[root.RBC27CoachLadder.level(me)] : ''}, {master: m});
  }

  // ---- Screen ----------------------------------------------------------------
  // The game's layout (menus/ui-kit.js stage): your school on the left in a
  // CURRENT frame, the openings as team-colour tiles (Exhibition style) with
  // the fit and mandate under each, and STAY / APPLY in the bottom row.
  var UI = root.RBC27UI, at = UI.at, gp = UI.gp, esc = UI.esc;
  var PER = 6;  // tiles per page, 3 x 2
  var TAG = {strong: 'rbc-ui-good', running: '', long: 'rbc-ui-dim', jump: 'rbc-ui-dim', locked: 'rbc-ui-dim'};
  var css = document.createElement('style');
  css.textContent = [
    '#rbc-jobs{z-index:99991}',
    '#rbc-jobs .rbc-ui-tile .tn{max-width:100%;padding:0 ' + gp(3) + ';white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#rbc-jobs .rbc-ui-tile .tn.jb-long{font-size:' + gp(7) + '}',
    '#rbc-jobs .rbc-ui-tile .lv{font-size:' + gp(8) + '}',
    '#rbc-jobs .jb-c{text-align:center;white-space:nowrap}',
    '#rbc-jobs .jb-note{font-size:' + gp(7) + ';line-height:' + gp(10) + '}',
    '#rbc-jobs .jb-detail-name{font-size:' + gp(10) + ';line-height:' + gp(15) + ';overflow:hidden;text-overflow:ellipsis}',
    '#rbc-jobs .jb-role{white-space:normal;font-size:' + gp(7) + ';line-height:' + gp(11) + '}',
    '#rbc-jobs .jb-mandate{overflow:hidden;text-overflow:ellipsis}',
    '#rbc-jobs .jb-pop{position:absolute;left:0;top:0;width:100%;height:100%;background:var(--rbc-ui-fill)}',
    '#rbc-jobs .jb-pop>*{position:absolute}'
  ].join('');
  var screen = null, state = null, visible = false;
  function build() {
    if (screen) return;
    document.head.appendChild(css);
    screen = document.createElement('div');
    screen.id = 'rbc-jobs';
    screen.className = 'rbc-ui-screen';
    screen.addEventListener('click', onClick);
    document.body.appendChild(screen);
  }
  function frame(x, y, w, h, title) {
    return '<div class="rbc-ui-frame" style="' + at(x, y, w, h) + '">' + (title ? '<div class="rbc-ui-ft"><span>' + title + '</span></div>' : '') + '</div>';
  }
  function text(x, y, w, html, cls) {
    return '<div class="jb-c' + (cls ? ' ' + cls : '') + '" style="' + at(x, y, w) + '">' + html + '</div>';
  }
  function btn(label, act, x, y, w, h, cls, off) {
    var attrs = {'data-jb': act, style: at(x, y, w, h)};
    if (off) attrs.disabled = '';
    return UI.button(label, {cls: (cls || '') + (off ? ' rbc-ui-off' : ''), attrs: attrs});
  }
  function tile(r, x, y, picked, pickable, w) {
    var club = r.nflClub != null && root.RBC27Franchise && root.RBC27Franchise.club(r.nflClub);
    var col = club ? '#' + club.primary : root.RBC27TeamPicker && root.RBC27TeamPicker.color(r.uid);
    var name = (club && club.mascot || r.name).toUpperCase();
    return '<button type="button" class="rbc-ui-btn rbc-ui-tile' + (picked ? ' rbc-ui-mark' : '') + (pickable ? '' : ' rbc-ui-off') + '" data-jb="row" data-uid="' + r.uid +
      '" style="' + at(x, y, w || 100, 52) + (pickable && col ? ';--rbc-ui-fill:' + col : '') + '"' + (pickable ? '' : ' disabled') + '>' +
      '<span class="tn' + (club && name.length >= (w ? 8 : 10) ? ' jb-long' : '') + '">' + esc(name) + '</span>' +
      '<span>' + UI.stars(Math.round(r.off), 'o') + ' ' + UI.stars(Math.round(r.def), 'd') + '</span>' +
      '<span class="lv">' + esc((r.role ? r.role + ' ' : '') + r.level + ' ' + r.wins + '-' + r.losses) + '</span></button>';
  }
  // The rows this view shows: jobs you can really get first; MORE adds the
  // ones out of reach and the step-downs below your level. Once schools have
  // answered, only the ones you applied to.
  function shown() {
    var d = state.data;
    if (state.results) return d.rows.filter(function (r) { return state.results[r.uid] && inSide(r); });
    return d.rows.filter(function (r) { return (state.all || r.group === 'main') && inSide(r); });
  }
  // College and NFL openings on one screen (Coach mode, dynasty/pro-league.js
  // and pro-staff.js add NFL rows, marked nflClub): ALL / COLLEGE / NFL
  // tabs also remain available on the answers page.
  function side(r) { return r.nflClub != null ? 'nfl' : 'college'; }
  function inSide(r) { return !state.side || state.side === 'all' || side(r) === state.side; }
  function sides() {
    var d = state.data, seen = {};
    d.rows.forEach(function (r) { seen[side(r)] = 1; });
    return !!(root.RBC27CoachMode?.enabled?.() || (seen.nfl && seen.college));
  }
  function details(r, picked, limit) {
    var p = r.preview;
    var fit = state.results ? (state.results[r.uid].offer ? 'OFFER' : 'PASSED') : r.guaranteed ? 'OFFER WAITING' : LABEL[r.label];
    var h = '<div class="jb-pop" role="dialog" aria-label="Job expectations">' + UI.header('JOB EXPECTATIONS');
    h += text(40, 44, 400, esc(r.name.toUpperCase()), 'jb-detail-name') +
      text(34, 63, 412, esc((r.role ? r.role + ' JOB  ·  ' : '') + r.level + '  ·  ' + r.wins + '-' + r.losses + '  ·  ' + fit), 'rbc-ui-dim') +
      frame(54, 89, 372, 103, r.role ? 'THE JOB' : 'PROJECTED YEAR 1');
    if (r.role) {
      h += text(68, 107, 344, esc(r.roleLine || ''), 'jb-role rbc-ui-gold') +
        text(68, 146, 344, esc(r.roleNote || 'THE HEAD COACH STAYS. YOU RUN YOUR SIDE OF THE BALL.'), 'jb-role');
    } else if (p) {
      h += text(68, 105, 344, esc(p.mandate) + (p.rebuild ? '  ·  LOWER YEAR-ONE TARGETS' : ''), 'rbc-ui-gold');
      if (!p.goals.length) h += text(68, 124, 344, 'GOALS SET AFTER YOUR FIRST GAME', 'jb-note rbc-ui-dim');
      p.goals.forEach(function (goal, i) { h += text(68, 123 + i * 14, 344, esc(goal), 'jb-note'); });
      h += text(24, 199, 432, p.schedule ? 'BASED ON RETURNING ROSTER, LAST SCHEDULE' : 'BASED ON RETURNING ROSTER') +
        text(24, 213, 432, 'OFFICIAL GOALS SET AFTER YOUR FIRST GAME', 'jb-note rbc-ui-dim');
    } else {
      h += text(68, 128, 344, 'EXPECTATIONS UNAVAILABLE', 'rbc-ui-dim');
    }
    h += btn('BACK', 'back', 65, 233, 110, 28);
    if (state.results) {
      if (state.results[r.uid].offer) h += btn('TAKE JOB', 'consider', 270, 233, 145, 28);
    } else if (r.guaranteed) {
      h += btn('VIEW OFFER', 'send', 270, 233, 145, 28);
    } else if (r.label !== 'locked') {
      var selected = !!state.apps[r.uid];
      h += btn(selected ? 'REMOVE FROM LIST' : 'ADD TO LIST', 'pick', 270, 233, 145, 28, '', !selected && picked >= limit);
    }
    return h + '</div>';
  }
  function render() {
    var d = state.data, picked = Object.keys(state.apps).length;
    if (state.confirm) {
      var title = state.confirm.role === 'NFL' ? 'NFL ' + (state.confirm.nflRole || 'HC') : state.confirm.role || 'HEAD COACHING';
      screen.innerHTML = '<div class="rbc-ui-stage"><div class="jb-pop">' + UI.header('NEW JOB') + frame(52, 70, 376, 100, '') +
        text(64, 104, 352, 'TAKE THE ' + esc(title) + ' JOB AT<br>' + esc(state.confirm.name.toUpperCase()) + '?', 'jb-role') +
        btn('CANCEL', 'no', 130, 200, 100, 30) + btn('CONFIRM', 'yes', 250, 200, 100, 30) + '</div></div>';
      return;
    }
    if (state.detail) {
      screen.innerHTML = '<div class="rbc-ui-stage">' + details(state.detail, picked, d.apps) + '</div>';
      return;
    }
    var h = '<div class="rbc-ui-stage">' + UI.header('COACHING JOBS', {right: 'Y' + d.year});
    // Your school.
    h += frame(14, 44, 104, 178, 'CURRENT');
    var me = {uid: Number(d.myUid), name: d.myName || '', off: d.myOff, def: d.myDef, level: d.myLevel, wins: d.myW, losses: d.myL};
    if (d.myLevel === 'NFL') me.nflClub = me.uid;
    // Inside the frame (14..118): an 88-wide tile, centred like the lines under it.
    h += tile(me, 22, 56, false, true, 88).replace('data-jb="row"', 'data-jb="none" tabindex="-1"');
    // Job security (job-security.js) under the rating, like the mockup's SAFE.
    var sec = d.fired ? {t: 'FIRED', c: 'rbc-ui-bad'} : d.sec != null ?
      {t: d.secStatus, c: d.sec >= 45 ? 'rbc-ui-good' : d.sec >= 25 ? 'rbc-ui-gold' : 'rbc-ui-bad'} : null;
    h += text(16, 118, 100, esc(d.myW + '-' + d.myL)) + (d.myPrestige != null ? text(16, 134, 100, 'PRESTIGE ' + d.myPrestige) : '') +
      text(16, 150, 100, '<span class="rbc-ui-dim">COACH</span>') + text(16, 165, 100, '<span class="rbc-ui-dim">RATING</span> ' + d.rating) +
      (sec ? text(16, 184, 100, '<span class="' + sec.c + '">' + sec.t + '</span>', sec.t.length > 10 ? 'jb-note' : '') : '');
    // Openings.
    var rows = shown(), pages = Math.max(1, Math.ceil(rows.length / PER));
    state.page = Math.min(state.page || 0, pages - 1);
    h += frame(128, 44, 338, 178, state.results ? 'ANSWERS' : 'OPENINGS (' + picked + '/' + d.apps + ' PICKED)');
    if (!rows.length) {
      h += text(138, 120, 318, state.results ? 'NO APPLICATION RESULTS IN THIS LEAGUE.' : state.side === 'nfl' ? 'NO NFL TEAMS CALLED THIS YEAR.' : d.fired ? 'NO JOBS AT OR BELOW YOUR LEVEL OPENED.' : !d.rows.length ? 'NO HEAD COACHING JOBS OPENED THIS YEAR.' :
        'NO JOBS YOU CAN REACH OPENED THIS YEAR.', 'rbc-ui-dim');
    }
    rows.slice(state.page * PER, state.page * PER + PER).forEach(function (r, i) {
      var x = 138 + (i % 3) * 108, y = 56 + Math.floor(i / 3) * 80, res = state.results && state.results[r.uid];
      h += tile(r, x, y, !!state.apps[r.uid], d.previews || (res ? res.offer : r.label !== 'locked'));
      var tag = res ? (res.offer ? '<span class="rbc-ui-gold">OFFER</span>' : '<span class="rbc-ui-dim">PASSED</span>') :
        r.guaranteed ? '<span class="rbc-ui-gold">OFFER WAITING</span>' :
          '<span class="' + TAG[r.label] + '">' + LABEL[r.label] + '</span>';
      h += text(x - 4, y + 55, 108, tag, 'jb-note');
      if (r.preview) h += text(x - 4, y + 66, 108, esc(r.preview.mandate), 'jb-note jb-mandate rbc-ui-gold');
    });
    if (pages > 1) {
      h += '<button type="button" class="rbc-ui-tri rbc-ui-l" data-jb="prev" aria-label="Previous" style="' + at(0, 120) + '"' + (state.page > 0 ? '' : ' disabled') + '></button>' +
        '<button type="button" class="rbc-ui-tri rbc-ui-r" data-jb="next" aria-label="Next" style="' + at(466, 120) + '"' + (state.page < pages - 1 ? '' : ' disabled') + '></button>';
    }
    // Bottom row: a short note, MORE JOBS, STAY, APPLY.
    var note;
    if (state.results) {
      var offers = d.rows.filter(function (r) { return state.results[r.uid] && state.results[r.uid].offer; }).length;
      note = offers ? (d.previews ? 'TAP AN OFFER TO REVIEW IT.' : 'TAP AN OFFER TO TAKE IT.') : 'NO OFFERS. YOU STAY.';
    } else {
      note = d.fired ? esc(d.myName.toUpperCase()) + ' LET YOU GO' + (d.review ? ' AFTER ' + d.review.w + '-' + d.review.l : '') + '. ONE JOB WILL OFFER.' :
        (d.previews ? 'TAP A TEAM TO REVIEW. ' : '') + 'PICK UP TO ' + d.apps + '.';
    }
    var hidden = d.rows.filter(function (r) { return r.group !== 'main' && inSide(r); }).length;
    if (sides()) {
      // The tabs take the note's place (the frame title still counts picks).
      [['all', 'ALL'], ['college', 'COLLEGE'], ['nfl', 'NFL']].forEach(function (tab, i) {
        var sel = (state.side || 'all') === tab[0];
        h += UI.button('<span style="font-size:' + gp(i === 1 ? 6 : 7) + '">' + tab[1] + '</span>',
          {cls: sel ? 'rbc-ui-sel' : '', attrs: {'data-jb': 'side', 'data-side': tab[0], style: at(6 + [0, 36, 92][i], 232, [34, 54, 44][i], 30)}});
      });
    } else h += '<div class="jb-note rbc-ui-dim" style="' + at(10, 230, 132) + '">' + note + '</div>';
    if (hidden && !state.results) h += btn(state.all ? 'BEST JOBS' : 'MORE (' + hidden + ')', 'all', 146, 232, 100, 30);
    if (!d.fired) h += btn('STAY', 'stay', 254, 232, 96, 30);
    var guaranteed = d.rows.some(function (r) { return r.guaranteed; });
    if (!state.results) h += btn(picked ? 'APPLY (' + picked + ')' : guaranteed ? 'VIEW OFFER' : 'APPLY',
      'send', 358, 232, 108, 30, '', !picked && !guaranteed);
    screen.innerHTML = h + '</div>';
  }
  function toggleApplication(r, limit) {
    if (r.label === 'locked') return;
    if (state.apps[r.uid]) delete state.apps[r.uid];
    else if (Object.keys(state.apps).length < limit) state.apps[r.uid] = r.label;
  }
  function onClick(e) {
    var t = e.target.closest && e.target.closest('[data-jb]');
    if (!t || t.disabled || !visible || !state) return;
    var act = t.getAttribute('data-jb'), limit = state.data.apps;
    switch (act) {
      case 'row':
        var uid = Number(t.getAttribute('data-uid'));
        var r = state.data.rows.find(function (row) { return row.uid === uid; });
        if (!r) return;
        if (state.data.previews) state.detail = r;
        else if (state.results) { if (state.results[uid] && state.results[uid].offer) state.confirm = r; }
        else toggleApplication(r, limit);
        break;
      case 'back': state.detail = null; break;
      case 'pick':
        if (!state.results && state.detail) toggleApplication(state.detail, limit);
        state.detail = null;
        break;
      case 'consider':
        if (state.detail && state.results && state.results[state.detail.uid]?.offer) state.confirm = state.detail;
        break;
      case 'prev': state.page--; break;
      case 'next': state.page++; break;
      case 'all': state.all = !state.all; state.page = 0; break;
      case 'side': state.side = t.getAttribute('data-side'); state.page = 0; break;
      case 'stay': stay(); return;
      case 'send': send(); return;
      case 'no': state.confirm = null; break;
      case 'yes': var pick = state.confirm; state.confirm = null; accept(pick); return;
      default: return;
    }
    render();
  }
  function send() {
    var d = state.data, apps = Object.keys(state.apps).map(function (uid) { return {uid: Number(uid), label: state.apps[uid]}; });
    if (state.results || (!apps.length && !d.rows.some(function (r) { return r.guaranteed; }))) return;
    var results = {};
    resolve(apps, d.seed, d.year, knobs(), function (chance, application) {
      return RBC27.modifiers('coachJobs.offerChance').apply(chance, {master: d.m, application: application});
    }).forEach(function (r) { results[r.uid] = r; });
    secureOffer(d, results);
    state.results = results;
    state.detail = null;
    if (!shown().length) state.side = 'all';
    state.page = 0;
    var m = d.m, me = root.gml_Script_s_get_team_by_id(m, m, m.gmlmyteam_id);
    // Keep the answers with the season and exact role, not just the club.
    d.rows.forEach(function (r) { if (results[r.uid]) results[r.uid].role = roleKey(r); });
    if (exists(me)) root.ds_map_set(me, 'rb_jobs_answers', JSON.stringify({year: d.year, results: results}));
    render();
  }
  function roleKey(row) { return row.role === 'NFL' ? 'NFL-' + (row.nflRole || 'HC') : row.role || 'HC'; }
  function secureOffer(d, results) {
    d.rows.forEach(function (r) {
      if (r.guaranteed && !results[r.uid]?.expired)
        results[r.uid] = {uid: r.uid, label: r.label, role: roleKey(r), offer: true};
    });
    // Fired: if nobody offered, the best job you can get does (strong fits
    // first, then the list's best-first order).
    if (d.fired && !Object.keys(results).some(function (uid) { return results[uid].offer; })) {
      var main = d.rows.filter(function (r) { return r.group === 'main' && r.label !== 'locked' && !results[r.uid]?.expired; });
      var rank = {strong: 0, running: 1, long: 2, jump: 3};
      main.sort(function (a, b) { return rank[a.label] - rank[b.label]; });
      if (main[0]) results[main[0].uid] = {uid: main[0].uid, label: main[0].label, role: roleKey(main[0]), offer: true};
    }
  }
  function accept(r) {
    var d = state.data, m = d.m;
    if (!r || !state.results?.[r.uid]?.offer || !visible) return;
    if (m !== RBC27.master() || d.year !== Number(m.gmlyear)) return close();
    var me = root.gml_Script_s_get_team_by_id(m, m, m.gmlmyteam_id);
    // A club id also names a native map. Never take a stale NFL offer
    // through the native college job handler or mark a departure early.
    if (r.role === 'NFL') {
      if (RBC27.modifiers('coachJobs.take').apply(false, {master: m, row: r, year: d.year, accept: depart})) {
        if (visible) depart(); // A legacy take handler may resolve without an accept callback.
        return;
      }
      state.detail = null;
      state.results[r.uid].offer = false;
      state.results[r.uid].expired = true;
      secureOffer(d, state.results);
      if (exists(me)) root.ds_map_set(me, 'rb_jobs_answers', JSON.stringify({year: d.year, results: state.results}));
      return render();
    }
    depart();
    if (RBC27.modifiers('coachJobs.take').apply(false, {master: m, row: r, year: d.year})) return;
    m.gmlnewteam = r.t;
    root.gml_Script_btn_response_confirm_new_team_loading(m, m);
    function depart() {
      if (!visible) return;
      close();
      leave(d, me, r);
    }
  }
  function leave(d, me, r) {
    var m = d.m;
    // The school you leave opens up; the carousel fills it at rollover.
    if (exists(me) && d.myLevel !== 'NFL') root.ds_map_set(me, 'rb_user_left_year', d.year);
    // A coordinator job leaves that school's head coach in place.
    if (exists(r.t) && !r.role) { root.ds_map_set(r.t, 'rb_coach_open', 0); root.ds_map_set(r.t, 'rb_coach_since', d.year + 1); }
    if (!d.fired && d.myLevel !== 'NFL') RBC27.modifiers('coachJobs.voluntaryDeparture').apply(null, {master: m, destination: r.t, role: r.role || ''});
    RBC27.modifiers('coachJobs.accepted').apply(null, {master: m, destination: r.t, role: r.role || '', fired: !!d.fired});
  }
  function stay() {
    var m = state && state.data && state.data.m;
    if (state && state.data && state.data.fired) return; // fired: there is no staying
    if (m) RBC27.modifiers('coachJobs.stayed').apply(null, {master: m, applied: !!state.results});
    close();
    if (m && m.rbHS) return root.gml_Script_s_start_new_season(m,m,false);
    if (m) root.gml_Script_btn_click_ChooseReject_loading(m, m);
  }
  function screenColour() {
    var c = Number(root.global && root.global.gmlc_background);
    if (!Number.isFinite(c) || c < 0) return null;
    var hex = function (v) { return ('0' + (v & 255).toString(16)).slice(-2); };
    return '#' + hex(c) + hex(c >> 8) + hex(c >> 16);
  }
  function open() {
    var data = read();
    if (!data) return false;
    build();
    var bg = screenColour();
    screen.style.setProperty('--rbc-ui-fill', bg || '#0b3069');
    state = {data: data, apps: {}, results: null, page: 0, all: false,
      side: data.myLevel === 'NFL' && (root.RBC27CoachMode?.enabled?.() ||
        data.rows.some(function (r) { return side(r) === 'nfl'; })) ? 'nfl' : 'all',
      detail: null, confirm: null};
    // Answers already given this season (save reloaded mid-step).
    try {
      var me = root.gml_Script_s_get_team_by_id(data.m, data.m, data.m.gmlmyteam_id);
      var saved = exists(me) && JSON.parse(String(get(me, 'rb_jobs_answers') || 'null'));
      if (saved && saved.year === data.year && saved.results) {
        var results = {};
        data.rows.forEach(function (r) {
          var answer = saved.results[r.uid];
          if (!answer || typeof answer.offer !== 'boolean' || (answer.role && answer.role !== roleKey(r)) || r.label === 'locked') return;
          results[r.uid] = answer;
          state.apps[r.uid] = answer.label;
        });
        secureOffer(data, results);
        if (Object.keys(results).length) {
          state.results = results;
          if (!shown().length) state.side = 'all';
        }
      }
    } catch (_) {}
    screen.style.display = 'flex';
    visible = true;
    render();
    return true;
  }
  function close() {
    if (screen) screen.style.display = 'none';
    visible = false;
  }

  // ---- Hooks: where the job step happens -----------------------------------
  // College seasons end: review, pro draft, then s_end_college_draft_late.
  // It asks s_count_joboffers and, if any, opens the native team chooser
  // (room 0x33, mode 2). With this on, the job step always happens (you can
  // apply even when no school would have offered), and opens this screen
  // instead of the chooser. Accept and stay finish through the same native
  // functions the chooser uses.
  function jobStep(m) {
    return coachDynasty(m) && Number(m.gmlcollege_draft_stage) === 99 && (m.rbHS || RBC27.on('coachJobs') || wasFired(m));
  }
  RBC27.hook('s_count_joboffers', OWNER, function (previous) {
    return function (inst, other) {
      var m = RBC27.master();
      // The season review (job security) comes first: it decides whether
      // you are fired before anyone counts offers.
      try { var J = security(); if (J && coachDynasty(m) && Number(m.gmlcollege_draft_stage) === 99) J.season(m); }
      catch (e) { console.warn('[RBC27 coach jobs] season review failed', e); }
      if (jobStep(m) && (Number(m.gmlyear) > 1 || wasFired(m) ||
          (RBC27.on('coachMode') && root.RBC27CoachMode?.saved?.()))) return 1;
      return previous.apply(this, arguments);
    };
  });
  RBC27.hook('s_goto_room', OWNER, function (previous) {
    return function (inst, other, room, params) {
      try {
        var m = RBC27.master();
        if (room === root.YYASSET_REF(0x03000033) && params && Number(params.gmlmode) === 2 && jobStep(m) && open()) return;
      } catch (e) { console.warn('[RBC27 coach jobs] falling back to the native chooser', e); }
      return previous.apply(this, arguments);
    };
  });

  api.open = open;
  api.close = close;
  api.read = read;
  api.canApply = function (m, t) { return coachDynasty(m) && exists(t) && teamRow(m, t, '').label !== 'locked'; };
  Object.defineProperty(api, 'visible', {get: function () { return visible; }});
})(typeof window !== 'undefined' ? window : null);
