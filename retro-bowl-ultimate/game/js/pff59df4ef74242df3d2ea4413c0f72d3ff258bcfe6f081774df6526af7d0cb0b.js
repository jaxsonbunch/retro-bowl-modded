/*
 * RBC27 career: when your school changes head coaches. The dynasty coaching
 * carousel (dynasty/dynasty-coaches.js) fires, poaches and retires CPU
 * coaches every offseason; in a career your school is one of those CPU
 * schools (the 'coaches.userTeam' modifier below tells the carousel the
 * user doesn't coach it). This file is the one owner of what a new coach
 * means for you:
 *   - a BREAKING card in the offseason chain (career-offseason.js runs
 *     step() right before the portal step),
 *   - the new scheme and how your bars fit it,
 *   - coach trust starting over (crCoachTrustReset + fit),
 *   - sometimes a QB follows the new coach from the portal (crCoachQbChance),
 *   - STAY (a little trust) or PORTAL (opens the transfer window this year).
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || !root.RBC27Career || !root.RBC27CareerWeek || root.RBC27CareerCoach) return;
  var RBC27 = root.RBC27, C = root.RBC27Career, W = root.RBC27CareerWeek;

  // The carousel judges your school like any CPU school in a career.
  RBC27.modifiers('coaches.userTeam').add('career', function (coached) { return C.playerSeason(C.master()) ? false : coached; });

  // Schemes and the bar each one leans on.
  var SCHEMES = [
    {name: 'AIR RAID', bar: 'skill'}, {name: 'SPREAD OPTION', bar: 'speed'}, {name: 'PRO STYLE', bar: 'strength'},
    {name: 'WEST COAST', bar: 'skill'}, {name: 'RPO', bar: 'speed'}, {name: 'POWER RUN', bar: 'stamina'}
  ];
  function fit(p, scheme) {
    var bar = Number(C.get(p, scheme.bar)) || 1, avg = C.bars(p);
    var d = bar - avg;
    return d >= 1 ? {label: 'GREAT', trust: 10, cls: 'good'} : d >= 0 ? {label: 'GOOD', trust: 5, cls: 'good'} : {label: 'POOR', trust: -5, cls: 'bad'};
  }

  // Did your school change coaches this offseason? The carousel marks the
  // school with rb_coach_since = the new coach's first season.
  function change(m) {
    var t = m.gmlmyteam, year = Number(m.gmlyear);
    if (!C.exists(t) || Number(C.get(t, 'rb_coach_since')) !== year) return null;
    var s = C.state(m);
    if (!s || (s.coach && s.coach.since === year)) return null;
    var name = String(C.get(t, 'name') || ''), why = 'left';
    var log = (root.RBC27Coaches && root.RBC27Coaches.log) || [];
    var entry = log.filter(function (e) { return e.year === year - 1; }).pop();
    if (entry && entry.fired.indexOf(name) >= 0) why = 'fired';
    else if (entry && entry.retired.indexOf(name) >= 0) why = 'retired';
    return {why: why, school: name};
  }

  // true = the native men's first-name list (Names_F1.txt).
  function newCoachName(m) {
    try { return {f: String(root.gml_Script_s_get_random_first_name(m, m, true)), l: String(root.gml_Script_s_get_random_last_name(m, m))}; }
    catch (_) { return {f: 'Lane', l: 'Pruitt'}; }
  }
  // His QB: a transfer, about as good as you are.
  function bringQb(m, p) {
    var age = 20, mine = C.bars(p);
    var q = root.gml_Script_s_create_player(m, m, 1, age, 1, 2);
    if (!C.exists(q)) return null;
    C.set(q, 'position', 1); C.set(q, 'rb_depth_pos', 'QB'); C.set(q, 'age', age);
    C.set(q, 'teamid', m.gmlmyteam_id); C.set(q, 'signed_year', m.gmlyear); C.set(q, 'rb_transfer_year', m.gmlyear);
    C.set(q, 'condition', 100); C.set(q, 'rc_cost', 0);
    try { root.gml_Script_s_college_correct_new_player(m, m, q); } catch (_) {}
    ['skill', 'speed', 'strength', 'stamina'].forEach(function (k) {
      var v = Math.max(1, Math.min(10, Math.round(mine + Math.random() * 1.5 - 0.25)));
      C.set(q, k, v); C.set(q, 'max_' + k, Math.min(10, v + 2));
    });
    root.ds_list_add(m.gmlroster, q);
    return q;
  }

  function message(m, text) {
    root.gml_Script_s_create_message(m, m, '', text, root.gml_Script_s_str(m, m, 'ui_Continue'), '',
      kgml_Script_s_dilemma_end, -1, root.global.gmlc_background, 1);
  }

  // The offseason step. next() moves the chain on when nothing happened.
  function step(m, next) {
    var ch = change(m);
    if (!ch) return next();
    var s = C.state(m), p = C.qb(m), k = C.knobs(), year = Number(m.gmlyear);
    var old = String(m.gmllname_coach || '');
    var hire = root.RBC27Coaches?.person(m.gmlmyteam);
    var name = hire?.n?.split(' ');
    var coach = name?.length > 1 ? {f: name[0], l: name.slice(1).join(' ')} : newCoachName(m);
    var scheme = SCHEMES[Math.floor(Math.random() * SCHEMES.length)], f = fit(p, scheme);
    m.gmlfname_coach = coach.f; m.gmllname_coach = coach.l;
    var trustWas = Math.round(Number(m.gmlrelationship_boss) || 50);
    var trust = Math.max(5, Math.min(100, k.crCoachTrustReset + f.trust));
    m.gmlrelationship_boss = trust;
    // A new playbook: what you knew of the old one only partly carries over.
    var pbWas = Math.round(Number(s.playbook) || 0);
    s.playbook = Math.min(Number(s.playbook) || 0, k.crPlaybookStart);
    var qb = !C.signedPlayer(m) && Math.random() < k.crCoachQbChance ? bringQb(m, p) : null;
    var qbName = qb ? String(C.get(qb, 'fname')) + ' ' + String(C.get(qb, 'lname')) : '';
    s.coach = {since: year, name: coach.f + ' ' + coach.l, scheme: scheme.name, fit: f.label, old: old, why: ch.why, qb: qbName};
    C.save(s, m);
    var head = ch.why === 'fired' ? ch.school + ' fires Coach ' + old + '.' : ch.why === 'retired' ? 'Coach ' + old + ' retires.' :
      'Coach ' + old + ' leaves ' + ch.school + ' for a bigger job.';
    var text = 'BREAKING: ' + head + ' ' + coach.f + ' ' + coach.l + ' takes over and installs the ' + scheme.name + ' offense.\n\n' +
      'Scheme fit: ' + f.label + '. Coach trust ' + trustWas + ' -> ' + trust + '. Playbook ' + pbWas + ' -> ' + Math.round(s.playbook) + '.' +
      (qb ? ' ' + qbName + ' follows from the portal.' : '') + '\n\nThe transfer portal is open for anyone who wants out.';
    W.news(m, head + ' ' + coach.f + ' ' + coach.l + ' is the new head coach.');
    W.custom(m, {title: 'Coaching Change', text: text,
      a: {label: 'Stay', fx: {coach: 5}}, b: {label: 'Portal', fx: {}},
      onPick: function (btn) {
        if (btn === 1) {
          s.portalYear = year; C.save(s, m);
          W.applyNative(m, {coach: 5});
          return message(m, 'You shake Coach ' + coach.l + '\'s hand and say you\'re all in. The answer is "we\'ll see". Coaches love saying "we\'ll see".');
        }
        var L = root.RBC27CareerLife;
        if (L && !L.portalReason(s, k, {force: true, eligibility: C.get(p, 'contract')})) {
          s.portalYear = year; C.save(s, m);
          return message(m, 'You call the compliance office about the portal. They remind you that you\'re out of transfers, or out of time. Welcome to the ' + scheme.name + '.');
        }
        s.portalForce = year; C.save(s, m);
        return next();
      }});
  }

  root.RBC27CareerCoach = {step: step, change: change, fit: fit, SCHEMES: SCHEMES};
})(typeof window !== 'undefined' ? window : null);
