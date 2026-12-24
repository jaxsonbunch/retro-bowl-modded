/* RBC27 NFL owner expectations in Coach Mode.
 * Requires the NFL league in dynasty/pro-league.js.
 *
 * As an NFL head coach your owner sets a mandate and goals each season
 * (rules: dynasty/pro-owner-core.js). They show on the same JOB SECURITY
 * page as college (job-security.js, through 'jobSecurity.view'), opened
 * from a MY JOB button on the Franchise Front Office. When your
 * season ends, the goals met go on your coach record, where
 * pro-league-core.seat() counts them: meet them all and you keep your job.
 * After week 10, if the season's pace (the rest played as the roster
 * should) would get you fired, AROUND THE LEAGUE carries the
 * owner's warning (pro-news.js).
 *
 * As an NFL OC or DC the same page shows your head coach judging your unit:
 * its rank among the 32 (pro-staff-core.js rules: bottom four are fired,
 * a top-five unit brings head coach offers).
 *
 * Uses: 'proLeague.advanced' (every NFL week), 'proLeague.officeButton'
 * (the Front Office button), 'proLeague.ownerWins' and 'jobSecurity.view'. Saved inside the NFL
 * league state (rbOwner; your coach record's goals). Online: off.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27ProOwner) return;
  var R = root.RBC27, ID = 'coachMode';
  var O = root.RBC27ProOwnerCore;
  if (!O) return;
  var KEEP_YEARS = 12, WARN_WEEK = 10;

  function on() { try { return !!(R.on(ID) && R.on('proLeague') && root.RBC27ProLeague) && !R.online(); } catch (_) { return false; } }
  function L() { return root.RBC27ProLeague; }
  function P() { return root.RBC27ProLeagueCore; }
  function you(s) { var c = L() ? L().coaching() : -1; return c >= 0 && s && s.user === c ? c : -1; }
  function role() { return L() && L().role ? L().role() : ''; }
  function seat(s, club) { try { return s.rbCoaches ? P().seat(s, club) : null; } catch (_) { return null; } }
  // Where you'd stand at season end if the rest of the regular season goes
  // as the roster should (college's job security projects the same way),
  // so two early losses don't read as a firing.
  function projected(s, club) {
    var st = seat(s, club);
    if (!st || s.phase !== 'season' || s.week > 18) return st;
    var rows = [], i, n = 17;
    for (i = 0; i < 32; i++) rows.push({w: 0, l: 0, t: 0, po: false});
    (s.weeks || []).slice(0, 18).forEach(function (wk) {
      (wk || []).forEach(function (g) {
        if (g.h == null || g.a == null) return;
        [g.home, g.away].forEach(function (id) { var m = (g.h - g.a) * (id === g.home ? 1 : -1); rows[id][m > 0 ? 'w' : m < 0 ? 'l' : 't']++; });
      });
    });
    var r = rows[club], left = Math.max(0, n - r.w - r.l - r.t);
    r.w += st.expect * left; r.l += (1 - st.expect) * left;
    try { return P().seat(s, club, undefined, rows); } catch (_) { return st; }
  }
  function clubName(club) {
    var F = root.RBC27Franchise, c = F && F.club ? F.club(club) : null;
    return c ? (c.city + ' ' + c.mascot) : L() ? L().team(club) : '';
  }

  // This season's plan, set the first time the season is seen (week 1).
  function planFor(s, club) {
    var all = s.rbOwner || (s.rbOwner = {});
    var p = all[s.year];
    if (p && p.club === club) return p;
    if (s.phase !== 'season') return null;
    var st = seat(s, club), str = (s.teams || []).map(function (t) { return P().strength(t); }), rank = 1;
    str.forEach(function (v, i) { if (i !== club && v > str[club]) rank++; });
    p = all[s.year] = O.plan(s, club, st ? st.expect : .5, rank);
    // A big name asks for less (Coach mode's Pedigree ranks put c.edge.wins
    // on your coach record, dynasty/pro-development.js).
    var c = s.rbCoaches && s.rbCoaches[club], less = c && c.edge ? Number(c.edge.wins) || 0 : 0;
    less = R.modifiers('proLeague.ownerWins').apply(less, {state: s, club: club});
    if (less > 0 && p.goals[0] && p.goals[0].id === 'wins') p.goals[0].n = Math.max(O.RULES.minWins, p.goals[0].n - less);
    var years = Object.keys(all).map(Number).sort(function (a, b) { return a - b; });
    while (years.length > KEEP_YEARS) delete all[years.shift()];
    return p;
  }
  function week(s) {
    var club = you(s);
    if (club < 0 || role()) return;
    var p = planFor(s, club);
    if (!p) return;
    var prog = O.progress(s, club, p);
    // The season is over for you: the goals go on your record for seat().
    if (prog.done && !p.result) {
      p.result = {met: prog.met, of: prog.of};
      var c = s.rbCoaches && s.rbCoaches[club];
      if (c && c.you) c.goals = {year: s.year, met: prog.met, of: prog.of};
    }
    // The owner's warning, once a season, in this week's news.
    if (s.phase === 'season' && s.week > WARN_WEEK && s.week <= 19 && s.rbOwnerWarned !== s.year) {
      var st = projected(s, club), news = s.rbNews && s.rbNews.weeks;
      if (st && st.status === 'HOT' && news && news.length) {
        s.rbOwnerWarned = s.year;
        news[news.length - 1].items.unshift({k: 'OWNER', t: 'Ownership has lost patience. Turn it around or they will make a change.', s: ''});
      }
    }
  }
  // Its own id: a modifier list keeps one function per id, and pro-news.js
  // listens to this list too.
  R.modifiers('proLeague.advanced').add('proOwner', function (v, c) {
    if (on() && c && c.state) { try { week(c.state); } catch (e) { console.warn('[NFL owner] Week failed', e); } }
    return v;
  });

  // ---- the JOB SECURITY page ------------------------------------------------
  function ordinal(n) { var s = ['TH', 'ST', 'ND', 'RD'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
  function statusOf(sec) { return sec >= 70 ? 'SECURE' : sec >= 45 ? 'STABLE' : sec >= 25 ? 'UNDER PRESSURE' : 'HOT SEAT'; }
  function headView(s, club, v) {
    var c = s.rbCoaches && s.rbCoaches[club], st = projected(s, club), p = planFor(s, club);
    var prog = p ? O.progress(s, club, p) : null, sec = O.meter(st, P().DEFAULTS.coach.you);
    if (s.phase === 'season' && prog && prog.record === '0-0' && (!st || st.seasons <= 1)) sec = 60; // a new coach starts at 60, as in college
    var hist = ((c && c.hist) || []).slice().reverse().map(function (h) {
      var r = (s.rbOwner || {})[h[0]], res = r && r.club === club ? r.result : null;
      return {y: h[0], w: h[1], l: h[2], met: res ? res.met : 0, of: res ? res.of : 0, delta: 0};
    });
    return Object.assign({}, v, {school: clubName(club), year: st ? st.seasons : 1, role: '', boss: 'OWNER',
      sec: sec, status: statusOf(sec), live: null, last: null, set: !!p,
      exp: p ? p.goals[0].n + ' WINS' : '', mandate: p ? p.mandate : '', record: prog ? prog.record : '0-0',
      goals: prog ? prog.rows : [], hist: hist, decisionTrust: null, unset: 'GOALS ARRIVE WITH WEEK 1.'});
  }
  function unitView(s, v) {
    var SC = root.RBC27ProStaffCore, c = SC ? SC.you(s) : null;
    if (!c) return v;
    var r = SC.ranks(s), k = c.role === 'OC' ? r.off[c.club] : r.def[c.club], Y = SC.DEFAULTS.you, side = c.role === 'OC' ? 'OFFENSE' : 'DEFENSE';
    var g = 0, w = 0, l = 0;
    (s.weeks || []).slice(0, 18).forEach(function (wk) {
      (wk || []).forEach(function (x) {
        if (x.h == null || (x.home !== c.club && x.away !== c.club)) return;
        var m = (x.h - x.a) * (x.home === c.club ? 1 : -1);
        g++; if (m > 0) w++; else if (m < 0) l++;
      });
    });
    var pts = c.role === 'OC' ? r.pf[c.club] : r.pa[c.club];
    var head = s.rbCoaches && s.rbCoaches[c.club] ? s.rbCoaches[c.club].n : '';
    var sec = !g ? 60 : k >= Y.cut ? 10 : k >= Y.cut - 4 ? 20 : k > Y.newHead ? 38 : k <= Y.offer ? 85 : 60;
    return Object.assign({}, v, {school: clubName(c.club), year: s.year - (c.since || s.year) + 1, boss: 'HEAD COACH',
      role: c.role === 'OC' ? 'OFFENSIVE COORDINATOR' : 'DEFENSIVE COORDINATOR', sec: sec, status: statusOf(sec), live: null, last: null,
      judge: (head ? 'HEAD COACH ' + String(head).toUpperCase() : 'YOUR HEAD COACH') + ' JUDGES YOUR ' + side,
      unit: g ? side + ' RANKS ' + ordinal(k) + ' OF 32' : side + ' RANK ARRIVES AFTER WEEK 1',
      unitStat: g ? (Math.round(pts / g * 10) / 10) + ' POINTS A GAME ' + (c.role === 'OC' ? 'SCORED' : 'ALLOWED') : '',
      rule: 'BOTTOM ' + (33 - Y.cut) + ' ARE FIRED. TOP ' + Y.offer + ' GETS HEAD COACH CALLS.',
      record: w + '-' + l + (g - w - l ? '-' + (g - w - l) : ''), hist: [], decisionTrust: null});
  }
  R.modifiers('jobSecurity.view').add(ID, function (v, ctx) {
    if (!on() || !v) return v;
    var s = L().state(), club = L().coaching();
    if (!s || club < 0) return v;
    try { return role() ? unitView(s, v) : headView(s, club, v); }
    catch (e) { console.warn('[NFL owner] View failed', e); return v; }
  });
  // Franchise Front Office: JOB SECURITY opens the page.
  R.modifiers('proLeague.officeButton').add(ID, function (v) {
    if (!on() || !root.RBC27JobSecurity || !root.RBC27JobSecurity.active()) return v;
    return {label: 'MY JOB', go: function () { root.RBC27JobSecurity.open(); }};
  });

  root.RBC27ProOwner = {plan: function () { var s = L() && L().state(); return s && you(s) >= 0 ? planFor(s, you(s)) : null; }};
})(typeof window !== 'undefined' ? window : null);
