/* RBC27 Coach Development on the NFL side in Coach Mode.
 * Requires the NFL league in dynasty/pro-league.js.
 *
 * Your archetype and ranks (dynasty/coach-development.js) go with you to
 * the NFL. There each path does its NFL job (rules and the page's words:
 * dynasty/pro-development-core.js): draft picks that arrive better than
 * their grade, offseason growth, morale/fans and starters who put off
 * retiring, Front Office credits/staff/facilities, and owner patience.
 * Tactician's on-field edges already apply in the NFL games you play.
 * NFL results pay Coaching Credits as college games do, so you can keep
 * buying ranks. NFL results also unlock the paths that are not starters
 * (a division title, a Super Bowl, ...).
 *
 * The archetype page opens from the NFL JOB SECURITY page (COACH
 * DEVELOPMENT, bottom right).
 *
 * Uses: 'proLeague.advanced' (every NFL week and phase change),
 * 'coachDevelopment.text', 'coachDevelopment.unlocked', 'jobSecurity.view',
 * 'proLeague.callShare', 'proLeague.ownerWins', 'coachDevelopment.purchased'.
 * Writes c.edge on your NFL coach record (read by
 * pro-league-core seat() and pro-owner.js). Saved inside the NFL league
 * state (rbDev) and the dynasty's Coaching Credits. Online: off.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27ProDevelopment) return;
  var R = root.RBC27, ID = 'coachMode', OWNER = 'proDevelopment';
  var D = root.RBC27ProDevelopmentCore;
  if (!D) return;
  var PATH_IDS = ['recruiter', 'developer', 'culture', 'tactician', 'program', 'champion'];

  function on() { try { return !!(R.on(ID) && R.on('proLeague') && root.RBC27ProLeague) && !R.online(); } catch (_) { return false; } }
  function L() { return root.RBC27ProLeague; }
  function C() { return root.RBC27FranchiseCore; }
  function nfl() { try { return !!(root.RBC27CoachMode && root.RBC27CoachMode.side() === 'nfl'); } catch (_) { return false; } }
  function ranks() {
    var CD = root.RBC27CoachDevelopment, m = R.master(), out = {};
    if (!CD || !CD.rank || !m) return out;
    PATH_IDS.forEach(function (id) { out[id] = Number(CD.rank(m, id)) || 0; });
    return out;
  }
  function starters(s, club) {
    // Keep pinned starters in the actual lineup when checking achievements.
    return function (roster) {
      if (C() && C().lineup && roster === s.teams[club]) return C().lineup(s, club);
      return C() && C().starters ? C().starters(roster) : [];
    };
  }
  function dev(s) {
    var d = s.rbDev || (s.rbDev = {});
    d.progress = d.progress || {};
    return d;
  }
  // The last NFL week whose results are in (22 once the Super Bowl is).
  function lastDone(s) {
    if (s.phase === 'season') return Math.max(0, s.week - 1);
    var h = (s.history || []).slice(-1)[0];
    return h && h.year === s.year ? 22 : 0;
  }

  // Your draft class arrives: picks gain what your scouts saw.
  function draftClass(s, club, d, rk) {
    if (s.phase !== 'season' || d.boosted === s.year) return;
    d.boosted = s.year;
    d.rookies = (s.picks || []).filter(function (p) { return p[1] === club; }).map(function (p) { return p[2]; });
    var roster = s.teams[club] || [];
    D.draftBoosts(s, club, rk).forEach(function (b) {
      var p = roster.filter(function (x) { return x.id === b.id; })[0];
      if (p) { p.ovr = Math.min(99, p.ovr + b.n); p.rbScout = b.n; }
    });
  }
  // Results since the last look: credits, Front Office numbers, unlocks.
  function weeks(s, club, d, rk, mine) {
    var to = lastDone(s), from = d.year === s.year ? (d.week || 0) + 1 : 1;
    if (d.year !== s.year) { d.year = s.year; d.week = 0; d.progress.lastLost = false; }
    var credits = 0, o = mine ? s.office : null, lineup = starters(s, club);
    for (var w = from; w <= to; w++) {
      var award = D.pay(s, club, w);
      D.progress(s, club, w, d.progress, lineup, d.rookies || []);
      if (o) {
        var g = (s.weeks[w - 1] || []).filter(function (x) { return x.home === club || x.away === club; })[0];
        var add = D.weekOffice(g, club, rk);
        o.morale = Math.max(0, Math.min(100, o.morale + add.morale));
        o.fans = Math.max(0, Math.min(100, o.fans + add.fans));
        award += add.credits;
      }
      if (s.pendingResult && s.pendingResult.week === w) s.pendingResult.credits = (Number(s.pendingResult.credits) || 0) + award;
      credits += award;
      d.week = w;
    }
    // The host has already booked the native game payout. Add only this
    // listener's awards, then mirror the wallet before the next save.
    var m = R.master();
    if (credits && m) m.gmlcoach_credit = (Number(m.gmlcoach_credit) || 0) + credits;
    if (o && m) o.credits = Number(m.gmlcoach_credit) || 0;
  }
  // Right after the Super Bowl (phase 'renew'): growth, who stays, staff.
  function offseason(s, club, d, rk, mine) {
    if (s.phase !== 'renew' || d.grown === s.year) return;
    d.grown = s.year;
    var out = D.offseason(s, club, rk, starters(s, club), d.rookies || []), roster = s.teams[club] || [];
    var find = function (id) { return roster.filter(function (p) { return p.id === id; })[0]; };
    out.grow.forEach(function (g) { var p = find(g.id); if (p) p.ovr += g.n; });
    out.stay.forEach(function (id) { var p = find(id); if (p) { p.retired = false; p.rbStayed = s.year; } });
    var o = mine ? s.office : null;
    if (o) {
      out.staff.forEach(function (i) { if (o.staff[i] && o.staff[i].level < 10) o.staff[i].level++; });
      if (out.facility >= 0 && o.facilities[out.facility] < 10) o.facilities[out.facility]++;
    }
    d.last = {year: s.year, grow: out.grow.length, stay: out.stay.length, staff: o ? out.staff.length : 0, facility: o ? out.facility : -1};
  }
  function edge(s, club, rk) {
    var c = s.rbCoaches && s.rbCoaches[club];
    if (!c || !c.you) return;
    var e = D.edge(rk);
    if (e.rep || e.wins || e.firstSafe) c.edge = e; else delete c.edge;
  }
  function look(s) {
    var club = L().coaching();
    // Job offers can be accepted during the previous club's offseason.
    // Never award the new club's completed season to its incoming staff.
    if (club < 0 || !s || s.user !== club || !Array.isArray(s.teams) || s.rbYou && s.rbYou.since > s.year) return;
    var d = dev(s), rk = ranks(), mine = s.user === club;
    draftClass(s, club, d, rk);
    weeks(s, club, d, rk, mine);
    offseason(s, club, d, rk, mine);
    edge(s, club, rk);
  }
  R.modifiers('proLeague.advanced').add(OWNER, function (v, c) {
    if (on() && c && c.state) { try { look(c.state); } catch (e) { console.warn('[NFL development] Week failed', e); } }
    return v;
  });

  // ---- the archetype page ---------------------------------------------------
  R.modifiers('coachDevelopment.text').add(OWNER, function (t, c) {
    if (t || !on() || !c || !D.PATHS[c.path]) return t;
    // While choosing a starter, the NFL team is not installed until the
    // native Continue script runs. From then on only the current job matters.
    var mode = root.RBC27CoachMode, start = c.setup && mode && mode.saved && mode.saved();
    if (!nfl() && !(start && start.side === 'nfl')) return t;
    var p = D.PATHS[c.path];
    return {name: p.name, unlock: p.unlock, ranks: p.ranks};
  });
  R.modifiers('coachDevelopment.unlocked').add(OWNER, function (v, c) {
    if (v || !on() || !c) return v;
    var s = L().state();
    return !!(s && s.rbDev && D.unlocked(s.rbDev.progress)[c.id]);
  });
  R.modifiers('coachDevelopment.purchased').add(OWNER, function (v, c) {
    if (!on() || !nfl() || !c) return v;
    var s = L().state(), club = L().coaching();
    if (club < 0 || !s || s.user !== club) return v;
    if (s.office) s.office.credits = c.master.gmlcoach_credit;
    if (c.id === 'champion') edge(s, club, ranks());
    return v;
  });
  // The owner sets targets before the first weekly development callback.
  R.modifiers('proLeague.ownerWins').add(OWNER, function (less) {
    return on() && nfl() ? D.edge(ranks()).wins : less;
  });
  // NFL JOB SECURITY: COACH DEVELOPMENT, bottom right.
  R.modifiers('jobSecurity.view').add(OWNER, function (v) {
    var CD = root.RBC27CoachDevelopment;
    if (!v || !on() || !R.on('coachDevelopment') || !nfl() || L().coaching() < 0 || !CD || !CD.open) return v;
    v.more = {label: 'COACH DEVELOPMENT', go: function () { CD.open(); }};
    return v;
  });
  // College coach with Pedigree ranks: NFL teams call sooner.
  R.modifiers('proLeague.callShare').add(OWNER, function (share) {
    if (!on()) return share;
    return share - D.edge(ranks()).share;
  });

  root.RBC27ProDevelopment = {look: function () { var s = L() && L().state(); if (on() && s) look(s); }};
})(typeof window !== 'undefined' ? window : null);
