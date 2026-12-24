/* RBC27 dynasty: start as a coordinator and work up to head coach.
 *
 *   coordinatorStart (requires namedCoaches)
 *     A new dynasty asks how you start: head coach (as always), offensive
 *     coordinator or defensive coordinator. As a coordinator you play only
 *     your side of the ball and the other side is simmed (the 'gameplay.phase'
 *     modifier). Your school has a named CPU head coach, who the carousel
 *     judges like any other CPU coach (the 'coaches.userTeam' modifier).
 *     'coordinatorStart.preset' ({master} -> {id, club?} or null) answers
 *     the start pick for a flow that asked it earlier (dynasty/coach-mode.js).
 *     You become head coach when:
 *       - he is fired, retires or leaves: the school promotes you
 *         ('coaches.claimOpening', from dynasty-coaches.js), or
 *       - you take a head coaching job on the coach jobs screen. Your old
 *         boss stays ('coaches.userLeft'); his job rides on his own record.
 *     While you are a coordinator:
 *       - Recruiting: you recruit your side with 45% of the hours; your head
 *         coach recruits the other side and the specialists with the rest,
 *         the way auto recruiting does ('recruiting.split').
 *       - Your unit's conference rank (points a game scored for OC, allowed
 *         for DC) sets your coach rating at season end
 *         ('coachLadder.seasonRating') and your job security
 *         ('jobSecurity.review'). The AD stays out of it ('jobSecurity.quiet').
 *       - Head coaching jobs treat you as one level lower than your school
 *         ('coachLadder.userLevel'), and the coach jobs screen adds OC/DC jobs
 *         at bigger schools ('coachJobs.rows', 'coachJobs.accepted').
 *       - Facilities and staff hiring are the head coach's: the Athletics
 *         Office hides those buttons ('office.hide') and this file hooks the
 *         four native buttons. Coach Development stays yours.
 *       - Coach decisions are only about players on your side
 *         ('dilemmas.allow'), and the bye week's booster card is the head
 *         coach's (this file hooks s_do_bye_week).
 *       - You upgrade your side's players; your head coach spends the other
 *         side's and the specialists' skill points each week (this file
 *         hooks the four upgrade buttons).
 *       - The game's opening and job news, your portrait ('position.caption')
 *         and the job security page ('jobSecurity.view') say OC or DC.
 *
 * Owns: the start pick, the save field rb_coordinator_start, the four
 * facility and staff button hooks, the four upgrade button hooks,
 * s_do_bye_week, and the rules above. Loads after dynasty-coaches.js and week-events.js, and before
 * coach-development.js so the start pick comes before the archetype pick.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27CoordinatorStart) return;
  var R = root.RBC27, ID = 'coordinatorStart', KEY = 'rb_coordinator_start';
  R.feature({id: ID, area: 'dynasty', name: 'Coordinator start', default: true, online: 'off'});

  var ROLES = {OC: {name: 'OFFENSIVE COORDINATOR', plays: 'offense', sims: 'defense'},
    DC: {name: 'DEFENSIVE COORDINATOR', plays: 'defense', sims: 'offense'}};
  // role: '' (head coach) or OC/DC. team: the school you are coordinator at
  // (set in week 1). promoted: the season you became head coach there.
  var state, awaitingSetup = false;
  function reset() { state = {role: '', team: -1, since: 0, promoted: 0, left: -1}; }
  reset();
  function write(io) { io.string(KEY, JSON.stringify(state)); }
  R.saveFields.add(ID, {
    fresh: function () { reset(); awaitingSetup = true; }, save: write,
    load: function (io) {
      reset(); awaitingSetup = false;
      try { Object.assign(state, JSON.parse(io.string(KEY, '') || '{}')); } catch (_) { reset(); }
    }
  });
  function persist() { try { R.saveFields.writeNow(write); } catch (_) {} }

  function on() {
    try { return !!(R.on(ID) && R.on('namedCoaches')); } catch (_) { return false; }
  }
  function dynasty(m) {
    return !!(m && m.gmlco_mode && !m.gmlqb_mode && !m.rbHS && !(root.global && root.global.gmlexhibition));
  }
  function uid(t) { return Number(root.ds_map_find_value(t, 'uid')); }
  // You are a coordinator right now: the role is set and you are still at
  // that school (a job elsewhere makes you its head coach).
  function role(m) {
    if (!on() || !dynasty(m) || R.online() || !ROLES[state.role] ||
        root.RBC27FranchiseMatch?.active?.() || root.RBC27CoachMode?.side?.() === 'nfl') return '';
    return state.team < 0 || state.team === Number(m.gmlmyteam_id) ? state.role : '';
  }
  function myTeam(m) {
    try { var t = root.gml_Script_s_get_team_by_id(m, m, m.gmlmyteam_id); return t && t !== -4 && root.ds_exists(t, 1) ? t : null; }
    catch (_) { return null; }
  }
  function schoolName(m) { var t = myTeam(m); return t ? String(root.ds_map_find_value(t, 'name') || 'your school') : 'your school'; }
  function coachName(m) {
    var n = (String(m.gmlfname || '').trim() + ' ' + String(m.gmllname || '').trim()).trim();
    return n || 'you';
  }

  // ---- Rules -------------------------------------------------------------
  // Play your side; the other side is simmed.
  R.modifiers('gameplay.phase').add(ID, function (enabled, ctx) {
    var r = role(R.master());
    if (!r || !ctx) return enabled;
    if (ctx.key === ROLES[r].sims) return false;
    if (ctx.key === ROLES[r].plays) return true;
    return enabled;
  });
  // A CPU head coach runs your school while you are a coordinator.
  R.modifiers('coaches.userTeam').add(ID, function (coached, ctx) {
    return role(ctx && ctx.master) ? false : coached;
  });
  // Your boss is gone: the school promotes you instead of hiring.
  R.modifiers('coaches.claimOpening').add(ID, function (claimed, ctx) {
    var m = ctx && ctx.master, r = role(m);
    if (claimed || !r || !ctx.t || uid(ctx.t) !== Number(m.gmlmyteam_id)) return claimed;
    state.role = ''; state.promoted = Number(ctx.year) || Number(m.gmlyear) || 1;
    root.ds_map_set(ctx.t, 'rb_coach_q', 0);
    persist();
    var n = coachName(m);
    return {n: n, role: r, text: schoolName(m) + ' promotes ' + r + ' ' + n + ' to head coach.'};
  });
  // You left the school where you were a coordinator. Your old boss stays
  // either way: his job rides on his own record, judged by the carousel.
  // A coordinator job elsewhere keeps your role; a head coaching job ends it.
  R.modifiers('coaches.userLeft').add(ID, function (mode, ctx) {
    if (!on() || !ROLES[state.role] || !ctx || !ctx.t) return mode;
    var u = uid(ctx.t);
    if (state.left >= 0 && u === state.left) { state.left = -1; persist(); return 'stay'; }
    if (u !== state.team) return mode;
    state.role = '';
    persist();
    return 'stay';
  });
  R.modifiers('coachJobs.accepted').add(ID, function (v, ctx) {
    var m = ctx && ctx.master;
    if (!role(m) || !ROLES[ctx.role] || !ctx.destination) return v;
    // A coordinator job at another school: same role, new head coach.
    state.left = Number(m.gmlmyteam_id); state.team = -1; state.since = 0;
    persist();
    return v;
  });
  // Recruiting: you recruit your side with your share of the hours; the head
  // coach recruits the other side and the specialists with the rest at the
  // auto-recruit rate (recruiting/recruit-bridge.js, recruit-core.js).
  var SIDES = {offense: ['QB', 'RB', 'WR', 'TE', 'OL'], defense: ['DL', 'OLB', 'MLB', 'DB', 'S']};
  R.modifiers('recruiting.split').add(ID, function (split, ctx) {
    var r = role(ctx && ctx.master);
    if (split || !r) return split;
    return {user: SIDES[ROLES[r].plays].slice(), staff: SIDES[ROLES[r].sims].concat(['K', 'P']), share: .45};
  });
  // ---- Your unit ------------------------------------------------------------
  // Your side's conference rank this regular season: points a game scored
  // (OC) or allowed (DC), from the schedule's played games.
  function unit(m) {
    var r = role(m), me = myTeam(m);
    if (!r || !me || !m.gmlschedule || !m.gmlteamlist) return null;
    var conf = Number(root.ds_map_find_value(me, 'conference')), teams = {}, last = Number(m.gmllast_week_regular) || 99, i;
    for (i = 0; i < root.ds_list_size(m.gmlteamlist); i++) {
      var t = root.ds_list_find_value(m.gmlteamlist, i);
      if (t && root.ds_exists(t, 1) && Number(root.ds_map_find_value(t, 'conference')) === conf) teams[uid(t)] = {g: 0, f: 0, a: 0};
    }
    for (i = 0; i < root.ds_list_size(m.gmlschedule); i++) {
      var f = root.ds_list_find_value(m.gmlschedule, i);
      if (!f || !root.ds_exists(f, 1) || Number(root.ds_map_find_value(f, 'week')) > last) continue;
      var h = Number(root.ds_map_find_value(f, 'home_team')), a = Number(root.ds_map_find_value(f, 'away_team'));
      var hs = Number(root.ds_map_find_value(f, 'home_score')), as = Number(root.ds_map_find_value(f, 'away_score'));
      if (!(hs >= 0 && as >= 0)) continue;
      if (teams[h]) { teams[h].g++; teams[h].f += hs; teams[h].a += as; }
      if (teams[a]) { teams[a].g++; teams[a].f += as; teams[a].a += hs; }
    }
    var mine = teams[Number(m.gmlmyteam_id)];
    if (!mine || !mine.g) return null;
    var oc = r === 'OC', score = function (x) { return (oc ? x.f : x.a) / x.g; }, ppg = score(mine), rank = 1, of = 0;
    Object.keys(teams).forEach(function (k) {
      var x = teams[k];
      if (!x.g) return;
      of++;
      if (oc ? score(x) > ppg : score(x) < ppg) rank++;
    });
    return {role: r, rank: rank, of: of, ppg: Math.round(ppg * 10) / 10};
  }
  function ordinal(n) { var s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
  // Coach rating at season end: your unit's rank, on the ladder's scale
  // (+4/+3/+2/0 for a top-4 finish, -2 outside it). Postseason wins still
  // add their +2 (coach-ladder.js).
  R.modifiers('coachLadder.seasonRating').add(ID, function (rating, ctx) {
    var u = unit(ctx && ctx.master);
    if (!u) return rating;
    var d = [0, 4, 3, 2, 0][u.rank];
    return Math.max(1, Math.min(20, Math.round((Number(ctx.before) || 1) + (d == null ? -2 : d))));
  });
  // Head coaching jobs: you are hired from one level below your school
  // (a Power OC gets G5 jobs at normal odds, Power jobs as long shots).
  R.modifiers('coachLadder.userLevel').add(ID, function (level, ctx) {
    return role(ctx && ctx.master) ? Math.max(0, level - 1) : level;
  });
  // Job security: you answer to your head coach, not the AD. No AD posts in
  // season, and the season review rates your unit.
  R.modifiers('jobSecurity.quiet').add(ID, function (quiet, ctx) { return quiet || !!role(ctx && ctx.master); });
  R.modifiers('jobSecurity.review').add(ID, function (res, ctx) {
    var m = ctx && ctx.master, u = unit(m);
    if (!u || !res) return res;
    var before = Number(ctx.before) || 0, top = Math.ceil(u.of / 2);
    var delta = [0, 14, 10, 6, 2][u.rank];
    if (delta == null) delta = u.rank <= top ? -4 : -10;
    if (delta < 0 && Number(ctx.tenure) <= 1) delta = Math.round(delta / 2);
    var sec = Math.max(0, Math.min(100, Math.round(before + delta)));
    var fired = Number(ctx.tenure) >= 3 && sec < Number(ctx.knobs && ctx.knobs.secFireBelow || 10);
    var C = root.RBC27Coaches, boss = C && C.person ? C.person(myTeam(m)) : null, J = root.RBC27JobSecurity;
    var tone = u.rank <= 2 ? 'Outstanding work. Keep it up.' : u.rank <= 4 ? 'Good work. We are heading the right way.' :
      u.rank <= top ? 'Not good enough. I expect more next year.' : 'That unit let us down this year.';
    var text = 'SEASON REVIEW\n\n' + ctx.wins + '-' + ctx.losses + '. Your ' + ROLES[u.role].plays + ' ranked ' + ordinal(u.rank) + ' of ' + u.of +
      ' in the conference (' + u.ppg + ' points a game ' + (u.role === 'OC' ? 'scored' : 'allowed') + ').\n\n' +
      (boss ? 'Head coach ' + boss.n + ': ' : '') + tone +
      '\n\nJob security: ' + (J && J.status ? J.status(sec) : sec) + (sec > before ? ', and rising.' : sec < before ? ', and falling.' : '.');
    return Object.assign({}, res, {sec: sec, delta: sec - before, fired: fired, performance: delta, text: text});
  });
  // First week as a coordinator (and after a move): note the school. The
  // news that says who you work for is the game's own opening (or job move)
  // news, reworded below, so it shows when you start, not after week 1.
  // Player upgrades: you spend the skill points of your side. Your head
  // coach spends the rest each week (the other side and the specialists),
  // one point at a time on the rating furthest below its cap.
  var ATTRS = [[1, 'skill'], [2, 'speed'], [3, 'strength'], [4, 'stamina']];
  function sideOf(p) {
    var pos = Number(root.ds_map_find_value(p, 'position'));
    return pos >= 1 && pos <= 5 ? 'offense' : pos >= 6 && pos <= 9 ? 'defense' : pos === 10 || pos === 11 ? 'kicker' : '';
  }
  function yours(m, p) { var r = role(m); return !r || sideOf(p) === ROLES[r].plays; }
  // Spends one player's skill points the head coach's way.
  function spendFor(m, p) {
    var spent = 0;
    for (var guard = 0; guard < 40 && Number(root.ds_map_find_value(p, 'skill_points')) > 0; guard++) {
      var best = null, gap = 0;
      ATTRS.forEach(function (a) {
        var g = (Number(root.ds_map_find_value(p, 'max_' + a[1])) || 0) - (Number(root.ds_map_find_value(p, a[1])) || 0);
        if (g > gap) { gap = g; best = a[0]; }
      });
      if (best == null) break;
      var before = Number(root.ds_map_find_value(p, 'skill_points'));
      root.gml_Script_s_increase_player_attribute(m, m, p, best);
      if (!(Number(root.ds_map_find_value(p, 'skill_points')) < before)) break;
      spent++;
    }
    return spent;
  }
  // Other modes can delegate an individual upgrade to the same head coach.
  R.modifiers('xp.spendFor').add(ID, function (spent, ctx) {
    return spent || spendFor(ctx.master, ctx.player);
  });
  function staffUpgrades(m) {
    if (!role(m) || !m.gmlroster || !root.ds_exists(m.gmlroster, 2)) return 0;
    var spent = 0;
    for (var i = 0; i < root.ds_list_size(m.gmlroster); i++) {
      var p = root.ds_list_find_value(m.gmlroster, i);
      if (!p || p === -4 || !root.ds_exists(p, 1) || !sideOf(p) || yours(m, p)) continue;
      spent += spendFor(m, p);
    }
    return spent;
  }
  R.week.listen(ID, {before: function (ctx) {
    var m = ctx.master;
    if (!on() || !dynasty(m) || !ROLES[state.role] || state.since || !(ctx.week >= 1)) return null;
    state.team = Number(m.gmlmyteam_id); state.since = Number(m.gmlyear) || 1;
    return null;
  }, after: function (ctx) {
    try { staffUpgrades(ctx.master); } catch (_) {}
    try { seatStaff(ctx.master); } catch (_) {}
  }});
  // The upgrade buttons on an other-side player's profile.
  ['btn_click_AddSkill', 'btn_click_AddSpeed', 'btn_click_AddStrength', 'btn_click_AddStamina'].forEach(function (name) {
    if (typeof R.hook !== 'function' || typeof root['gml_Script_' + name] !== 'function') return;
    R.hook(name, 'dynasty/coordinator-start', function (native) {
      return function (inst, other) {
        var m = R.master(), r = role(m), p = m && m.gmlplayer_profile;
        if (!r || !p || p === -4 || !root.ds_exists(p, 1) || !sideOf(p) || yours(m, p)) return native.apply(this, arguments);
        // The profile opens on the upgrade buttons alone while a player has
        // points, so a note by itself leaves no way off the page. The head
        // coach spends them, and the page moves on as after a native pick.
        try { spendFor(m, p); } catch (_) {}
        try {
          root.GetWithArray(root.YYASSET_REF(0x94)).forEach(function (pp) {
            ['gmllayer_back', 'gmllayer_main', 'gmllayer_pick', 'gmllayer_xp'].forEach(function (k) { if (pp[k] != null) root.layer_set_visible(pp[k], false); });
            if (pp.gmllayer_xp_cont != null) root.layer_set_visible(pp.gmllayer_xp_cont, true);
          });
        } catch (_) {}
        try {
          root.gml_Script_s_create_message(m, inst, '', 'Your head coach develops the ' + ROLES[r].sims +
            ' and the specialists, so they spent this player\'s points.', root.gml_Script_s_str(m, inst, 'ui_Continue'), '',
            msgClear(), '', root.global.gmlc_background, 1);
        } catch (_) {}
      };
    });
  });
  function boss(m) { var C = root.RBC27Coaches, b = C && C.person ? C.person(myTeam(m)) : null; return b && b.n ? b.n : ''; }
  // Button actions are the game's script ids. They are top-level consts in
  // RetroBowl.js, so they are not properties of window: root.kgml_... is
  // undefined, and a message button with an undefined action stops the game
  // (the black screens after Continue).
  function msgClear() { return typeof kgml_Script_s_msg_clear !== 'undefined' ? kgml_Script_s_msg_clear : -4; }
  function dilemmaEnd() { return typeof kgml_Script_s_dilemma_end !== 'undefined' ? kgml_Script_s_dilemma_end : -4; }
  // Your staff: the game's coordinator on your side of the ball sits in the
  // head coach's seat. While you are a coordinator he carries your head
  // coach's name and reads HC; his own name comes back when you stop being
  // one. The other coordinator reads OC or DC.
  function seatStaff(m) {
    if (!m || typeof root.gml_Script_s_get_staff !== 'function') return;
    var r = role(m), b = r ? boss(m) : '';
    [101, 102].forEach(function (pos) {
      var p;
      try { p = root.gml_Script_s_get_staff(m, m, pos); } catch (_) { return; }
      if (p == null || p === -4 || !root.ds_exists(p, 1)) return;
      var seat = !!r && (r === 'DC') === (pos === 101), kept = root.ds_map_find_value(p, 'rb_seat');
      if (seat && b) {
        if (kept == null) root.ds_map_set(p, 'rb_seat', String(root.ds_map_find_value(p, 'fname') || '') + '|' + String(root.ds_map_find_value(p, 'lname') || ''));
        var parts = b.split(' '), first = parts.shift();
        root.ds_map_set(p, 'fname', first);
        root.ds_map_set(p, 'lname', parts.join(' ') || first);
      } else if (kept != null && !seat) {
        var was = String(kept).split('|');
        root.ds_map_set(p, 'fname', was[0]);
        root.ds_map_set(p, 'lname', was[1] || '');
        if (typeof root.ds_map_delete === 'function') root.ds_map_delete(p, 'rb_seat'); else root.ds_map_set(p, 'rb_seat', undefined);
      }
    });
  }
  // The game's news assumes a head coach (and a hire with one week left).
  // As a coordinator it says what you are and who you work for.
  R.modifiers('message.text').add(ID, function (text) {
    var m = R.master(), r = role(m);
    if (!r || typeof text !== 'string') return text;
    var job = ROLES[r].name.toLowerCase(), b = boss(m), under = b ? ' under head coach ' + b : '';
    var start = /^With just \d+ weeks? left in the season ([\s\S]+?) have appointed ([\s\S]+?) as their new head coach\.[\s\S]*$/.exec(text);
    if (start) return start[1] + ' have hired ' + start[2] + ' as their ' + job + under + '.\n\nYou play the ' + ROLES[r].plays +
      ' and the ' + ROLES[r].sims + ' is simmed. Win, and a head coaching job can follow.';
    var moved = /^([\s\S]+?) walks out on them to become the new head coach of ([\s\S]+?)\. [\s\S]*$/.exec(text);
    if (moved) return moved[1] + ' walks out on them to become the new ' + job + ' at ' + moved[2] + under + '.';
    if (/'s first (?:regular season|game) in charge of /.test(text))
      return text.replace(/'s first (?:regular season|game) in charge of /, "'s first season as " + job + ' at ');
    return text;
  });
  // Your portrait and the staff screen read your role, not HC
  // (dynasty/roster-overhaul.js 'position.caption'; 100 is the user).
  var FULL = {OC: 'Offensive Coordinator', DC: 'Defensive Coordinator', HC: 'Head Coach'};
  R.modifiers('position.caption').add(ID, function (caption, ctx) {
    var pos = ctx ? Number(ctx.pos) : 0;
    if (pos !== 100 && pos !== 101 && pos !== 102) return caption;
    var m = R.master(), r = role(m);
    try { seatStaff(m); } catch (_) {}
    if (!r) return caption;
    var k = pos === 100 ? r : (r === 'DC') === (pos === 101) ? 'HC' : pos === 101 ? 'DC' : 'OC';
    return ctx.full ? FULL[k] : k;
  });
  // Job security page: your head coach judges your unit, not the AD.
  R.modifiers('jobSecurity.view').add(ID, function (v, ctx) {
    var m = ctx && ctx.master, r = role(m);
    if (!r || !v) return v;
    var u = unit(m), b = boss(m), side = ROLES[r].plays.toUpperCase();
    return Object.assign({}, v, {
      role: ROLES[r].name,
      judge: (b ? 'HEAD COACH ' + b.toUpperCase() : 'YOUR HEAD COACH') + ' JUDGES YOUR ' + side,
      unit: u ? side + ' RANKS ' + ordinal(u.rank).toUpperCase() + ' OF ' + u.of + ' IN THE CONFERENCE' : side + ' RANK ARRIVES AFTER YOUR FIRST GAME',
      unitStat: u ? u.ppg + ' POINTS A GAME ' + (r === 'OC' ? 'SCORED' : 'ALLOWED') : '',
      rule: 'TOP 4 RAISES IT. BOTTOM HALF LOWERS IT.'
    });
  });

  // ---- Head coach's calls ----------------------------------------------------
  // Facilities and staff hiring belong to the head coach: the Athletics
  // Office hides the facility upgrades and STAFF HIRES for a coordinator
  // (menus/office-buttons.js 'office.hide'), and the hooks below answer if
  // one is reached another way (the staff profile's Hire button). Coach
  // Development (your archetype and its upgrades) stays yours.
  var LOCKED = ['btn_click_FacilityStadium', 'btn_click_FacilityStaff', 'btn_click_FacilityTraining', 'btn_click_HireStaff'];
  var HIDE = LOCKED.concat(['btn_click_ViewHires']).map(function (n) { return 'gml_Script_' + n; });
  R.modifiers('office.hide').add(ID, function (hide, ctx) {
    return hide || (!!role(ctx && ctx.master) && HIDE.indexOf(ctx.script) >= 0);
  });
  LOCKED.forEach(function (name) {
    if (typeof R.hook !== 'function' || typeof root['gml_Script_' + name] !== 'function') return;
    R.hook(name, 'dynasty/coordinator-start', function (native) {
      return function (inst, other) {
        var m = R.master(), r = role(m);
        if (!r) return native.apply(this, arguments);
        try {
          root.gml_Script_s_create_message(m, inst, '', 'Your head coach runs the facilities and the staff. As ' + r +
            ' you run the ' + ROLES[r].plays + '.', root.gml_Script_s_str(m, inst, 'ui_Continue'), '', msgClear(), '',
            root.global.gmlc_background, 1);
        } catch (_) {}
      };
    });
  });
  // Bye week: the boosters' fundraiser or the team meeting is the head
  // coach's call. A coordinator gets the native bye week's effects (the
  // schedule, rehab, morale and XP below are native s_do_bye_week's own
  // steps) and a plain note instead of the card.
  if (typeof root.gml_Script_s_do_bye_week === 'function') {
    R.hook('s_do_bye_week', 'dynasty/coordinator-start', function (native) {
      return function (inst, other) {
        var m = R.master(), r = role(m);
        var athlete = root.RBC27Career?.signedPlayer?.(m);
        if (!r && !athlete) return native.apply(this, arguments);
        root.gml_Script_s_do_schedule(m, inst, false);
        root.gml_Script_s_rehab_effect(m, inst, (Number(m.gmlfacility_rehab) || 0) * 10, false);
        root.gml_Script_s_injury_effect_on_attitude(m, inst);
        root.gml_Script_s_toxic_effect_on_morale(m, inst);
        // Camp has its own graded practices. Week zero has no game XP or
        // roster level-up decisions. Run the native end-of-week rollover.
        if (athlete && Number(m.gmlweek) === 0) {
          m.gmlstage = 7;
          return root.gml_Script_s_play(m, m, 1);
        }
        root.gml_Script_s_add_xp_gain_all(m, inst, 8, false);
        if (athlete) {
          m.gmlstage = 5;
          return root.gml_Script_s_play(m, m, 1);
        }
        var b = boss(m);
        root.gml_Script_s_create_message(m, m, '', 'Bye week. ' + (b ? 'Head coach ' + b : 'Your head coach') + ' handles the boosters and the team meeting. ' +
          'Your ' + ROLES[r].plays + ' gets a week of rest and film.', root.gml_Script_s_str(m, m, 'ui_Continue'), '',
          dilemmaEnd(), -1, root.global.gmlc_background, 1);
        m.gmlstage = 5;
      };
    });
  }
  // Coach decisions: only cards about a player on your side of the ball
  // (positions 1-5 offense, 6-9 defense). No stock cards, no program cards.
  function playerSide(p) {
    if (p == null || typeof p === 'string' || !root.ds_exists(p, 1)) return '';
    var pos = Number(root.ds_map_find_value(p, 'position'));
    return pos >= 1 && pos <= 5 ? 'offense' : pos >= 6 && pos <= 9 ? 'defense' : '';
  }
  // The postmatch interview asks only about a player on your side.
  R.modifiers('postmatch.player').add(ID, function (ok, ctx) {
    var r = role(ctx && ctx.master);
    if (!ok || !r) return ok;
    return playerSide(ctx.player) === ROLES[r].plays;
  });
  R.modifiers('dilemmas.allow').add(ID, function (ok, ctx) {
    var r = role(ctx && ctx.master);
    if (!ok || !r) return ok;
    var d = ctx.card;
    if (!d) return false;
    var on = Array.isArray(d.on) ? d.on : [], who = [d.person, on[0], on[1]].filter(function (p) { return playerSide(p); })[0];
    return !!who && playerSide(who) === ROLES[r].plays;
  });
  // Coach jobs: OC/DC openings at your level and the one above (a bigger
  // school at your own level), a few a year. A coordinator job counts one
  // rung lower on the ladder. Fired: your level and the one below.
  function chance(year, u) {
    var x = Math.sin(year * 12.9898 + u * 78.233) * 43758.5453;
    return x - Math.floor(x);
  }
  R.modifiers('coachJobs.rows').add(ID, function (rows, ctx) {
    var m = ctx && ctx.master, r = role(m), L = root.RBC27CoachLadder, me = myTeam(m);
    if (!r || !L || !me || !Array.isArray(rows) || !m.gmlteamlist) return rows;
    var J = root.RBC27JobSecurity, fired = !!(J && J.fired && J.fired(m)), year = Number(m.gmlyear) || 1;
    var mine = L.level(me), pr = function (t) { return Number(root.ds_map_find_value(t, 'rb_nil_prestige')) || 50; };
    var taken = {}, list = [], u = unit(m), C = root.RBC27Coaches;
    rows.forEach(function (x) { taken[x.uid] = 1; });
    taken[uid(me)] = 1;
    for (var i = 0; i < root.ds_list_size(m.gmlteamlist); i++) {
      var t = root.ds_list_find_value(m.gmlteamlist, i);
      if (!t || !root.ds_exists(t, 1) || Number(root.ds_map_find_value(t, 'active')) === 0 || taken[uid(t)]) continue;
      var lv = L.level(t);
      if (fired ? lv > mine || lv < mine - 1 : lv < mine || lv > mine + 1 || (lv === mine && pr(t) <= pr(me))) continue;
      if (chance(year, uid(t)) < .15) list.push({t: t, lv: lv});
    }
    list.sort(function (a, b) { return b.lv - a.lv || pr(b.t) - pr(a.t); });
    // Fit: your unit's conference rank; a level up is one step harder.
    var STEPS = ['strong', 'running', 'long', 'locked'];
    var base = !u ? 1 : u.rank <= 2 ? 0 : u.rank <= 4 ? 1 : u.rank <= Math.ceil(u.of / 2) ? 2 : 3;
    if (fired) base = Math.min(base, 2);
    return rows.concat(list.slice(0, 4).map(function (o) {
      var row = ctx.row(o.t, 'coordinator'), boss = C && C.person ? C.person(o.t) : null;
      row.role = r; row.rung = Math.max(0, o.lv - 1); row.reachable = true;
      row.label = STEPS[Math.min(3, base + (o.lv > mine ? 1 : 0))];
      row.roleLine = ROLES[r].name + (boss ? ' UNDER ' + String(boss.n).toUpperCase() : '');
      return row;
    }));
  });

  // ---- Start pick ----------------------------------------------------------
  // career/career-start.js owns the Continue button; this holds it first,
  // then hands it on so Coach Development can hold it for its own pick.
  var page = null, setup = null;
  R.modifiers('setup.holdContinue').add(ID, function (held, ctx) {
    var m = ctx && ctx.master;
    if (held || !awaitingSetup || !on() || !dynasty(m)) return held;
    setup = {master: m, ctx: ctx};
    // A start already picked elsewhere (Coach mode): {id, club?} skips the page.
    var preset = R.modifiers('coordinatorStart.preset').apply(null, {master: m});
    if (preset && preset.id != null) { pick(String(preset.id), preset); return true; }
    show();
    return true;
  });
  // Another start (a row added through 'coordinatorStart.rows', e.g. the
  // NFL in dynasty/pro-league.js) takes the pick through
  // 'coordinatorStart.pick' ({master, id, club, done, back}): truthy = it
  // shows its own step and calls done() to go on, or back() to return here.
  // club: the NFL club already picked (Coach mode), else undefined.
  function pick(id, preset) {
    var s = setup;
    if (!s) return;
    if (id && !ROLES[id]) {
      if (page) page.style.display = 'none';
      if (R.modifiers('coordinatorStart.pick').apply(false, {master: s.master, id: id, club: preset && preset.club, role: preset && preset.role,
        done: function () { finish(''); }, back: show})) return;
    }
    finish(id);
  }
  function finish(id) {
    var s = setup;
    if (!s) return;
    state.role = ROLES[id] ? id : '';
    awaitingSetup = false; setup = null;
    if (page) page.style.display = 'none';
    // Re-ask the other holds (this one now passes), then go on.
    if (R.modifiers('setup.holdContinue').apply(false, s.ctx) !== true) s.ctx.resume();
  }
  function screenColour() {
    var c = Number(root.global && root.global.gmlc_background);
    if (!Number.isFinite(c) || c < 0) return '#0b3069';
    return 'rgb(' + (c & 255) + ',' + ((c >> 8) & 255) + ',' + ((c >> 16) & 255) + ')';
  }
  function show() {
    var UI = root.RBC27UI;
    if (!UI || !root.document) { pick(''); return; }
    if (!page) {
      page = root.document.createElement('div'); page.className = 'rbc-ui-screen'; page.id = 'rbc-coordinator-start';
      page.style.zIndex = 99993;
      root.document.body.appendChild(page);
      page.addEventListener('click', function (e) {
        var b = e.target.closest('[data-cs]');
        if (b) pick(b.getAttribute('data-cs'));
      });
    }
    page.style.setProperty('--rbc-ui-fill', screenColour());
    var at = UI.at, gp = UI.gp, esc = UI.esc;
    var rows = [['', 'HEAD COACH', 'Run the whole program and play both sides.'],
      ['OC', ROLES.OC.name, 'Play offense. Defense is simmed. Earn the top job.'],
      ['DC', ROLES.DC.name, 'Play defense. Offense is simmed. Earn the top job.']];
    rows = R.modifiers('coordinatorStart.rows').apply(rows, {master: setup && setup.master});
    var step = rows.length > 3 ? 50 : 62, bh = rows.length > 3 ? 30 : 34;
    var h = '<div class="rbc-ui-stage">' + UI.header('HOW DO YOU START?', {badges: false});
    rows.forEach(function (r, i) {
      var y = (rows.length > 3 ? 46 : 52) + i * step;
      h += UI.button('<span style="font-size:' + gp(8) + '">' + esc(r[1]) + '</span>',
        {attrs: {'data-cs': r[0], style: at(100, y, 280, bh)}});
      h += '<div class="rbc-ui-dim" style="' + at(100, y + bh + 3, 280) + ';text-align:center;font-size:' + gp(6) + '">' + esc(r[2]) + '</div>';
    });
    page.innerHTML = h + '</div>';
    page.style.display = 'flex';
  }

  root.RBC27CoordinatorStart = {
    role: function (m) { return role(m || R.master()); },
    canTrain: yours,
    state: function () { return JSON.parse(JSON.stringify(state)); },
    // Your unit's conference rank this season: {role, rank, of, ppg} or null.
    unit: function (m) { return unit(m || R.master()); },
    // You left college coaching for a job outside it (the NFL): no role.
    clear: function () { reset(); persist(); },
    pick: pick
  };
})(typeof window !== 'undefined' ? window : null);
