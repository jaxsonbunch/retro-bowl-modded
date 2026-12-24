/*
 * RBC27 career: plain rules for the transfer portal from the player's side
 * (no game calls; tests/career-transfer.test.cjs). career-portal.js draws the
 * page and feeds these the game's numbers.
 *
 * The window is crPortalWeeks weeks. Each school on your board has:
 *   spot      STARTER / BATTLE / BACKUP: your QB strength (bars / 2, in
 *             stars) against the best QB already on their roster
 *   nil       NIL per week their collective pays (program stars, your worth)
 *   interest  0-100. COMMIT needs crPortalCommitAt. A VISIT (one a week)
 *             adds crPortalVisitInterest and raises the NIL; every school you
 *             didn't visit cools by about crPortalDecay a week, and a school
 *             under crPortalDropAt moves on ("schools won't wait forever").
 * Leaving the window without a school: you withdraw and go back.
 */
(function (root) {
  'use strict';

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function num(v, d) { v = Number(v); return Number.isFinite(v) ? v : d; }

  // Your strength against their best QB, both in stars (0.5-5).
  function spot(mine, theirs, k) {
    var gap = num(mine, 2.5) - num(theirs, 0);
    return gap >= k.crPortalStarterEdge ? 'STARTER' : gap > -k.crPortalStarterEdge ? 'BATTLE' : 'BACKUP';
  }
  // input = {worth, mine, schools: [{uid, name, stars, qb}]}; worth and mine in stars.
  function board(input, k, rnd) {
    rnd = rnd || Math.random;
    var worth = num(input.worth, 2.5);
    return (input.schools || []).map(function (sc) {
      var st = num(sc.stars, 2.5);
      var depth = sc.depth?.stars ?? sc.qb;
      var sp = depth == null ? 'BATTLE' : spot(input.mine, depth, k);
      // Schools like a QB who would start for them; big programs are pickier.
      var interest = 55 + 18 * (worth - st) + (sp === 'STARTER' ? 10 : sp === 'BACKUP' ? -10 : 0) + (rnd() * 20 - 10);
      var nil = k.crPortalNil * st * (0.6 + worth / 5) * (0.85 + rnd() * 0.3);
      return {uid: sc.uid, name: sc.name, stars: st, spot: sp, nil: Math.round(nil / 50) * 50,
        interest: Math.round(clamp(interest, 20, 95)), visited: 0};
    }).sort(function (a, b) { return b.stars - a.stars || b.interest - a.interest; });
  }
  function start(input, k, rnd) { return {week: 1, rows: board(input, k, rnd), visit: 0, dropped: []}; }
  // One visit a week. Returns false if this week's visit is used.
  function visit(p, uid, k) {
    if (p.visit === p.week) return false;
    var row = p.rows.filter(function (r) { return r.uid === uid; })[0];
    if (!row) return false;
    p.visit = p.week;
    row.visited = p.week;
    row.interest = Math.min(100, row.interest + k.crPortalVisitInterest);
    row.nil = Math.round(row.nil * (1 + k.crPortalVisitNil) / 50) * 50;
    return true;
  }
  function canCommit(row, k) { return !!row && row.interest >= k.crPortalCommitAt; }
  // Next week. Returns false once the window has closed (no school picked).
  function advance(p, k, rnd) {
    rnd = rnd || Math.random;
    p.dropped = [];
    p.rows.forEach(function (r) {
      if (r.visited !== p.week) r.interest = Math.round(r.interest - k.crPortalDecay * (0.5 + rnd()));
    });
    p.rows = p.rows.filter(function (r) {
      if (r.interest >= k.crPortalDropAt) return true;
      p.dropped.push(r.name);
      return false;
    });
    p.week += 1;
    return p.week <= k.crPortalWeeks && p.rows.length > 0;
  }
  // Coach trust on day one at the new school.
  function trust(sp) { return sp === 'STARTER' ? 60 : sp === 'BATTLE' ? 50 : 40; }

  var api = {spot: spot, board: board, start: start, visit: visit, canCommit: canCommit, advance: advance, trust: trust};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root && !root.RBC27CareerTransfer) root.RBC27CareerTransfer = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null));
