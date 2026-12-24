/* RBC27 NFL coordinators: plain rules (no game objects), for the NFL
 * league inside a college dynasty (dynasty/pro-staff.js is the bridge).
 *
 * s = the NFL league state (dynasty/franchise-core.js) with:
 *   s.rbStaff[club] = {OC: coord, DC: coord}   (null = an open job)
 *   s.rbStaffPool   = coordinators out of work (fired, let go)
 *   s.rbStaffLog    = one entry per offseason: {nflYear, moves: [...]}
 *   coord = {id, n, age, role: 'OC'|'DC', club, since, rep, from, you,
 *            hist: [[nflYear, unit rank]], why/out when out of work}
 *
 * A coordinator's unit is his club's offense (points scored) or defense
 * (points allowed); its rank among the 32 (1 = best) is how he is judged.
 *   grade(s)        once per NFL season: ranks into rep and hist
 *   judgeYou(s)     your fate as a coordinator after the season
 *   promote(s, ...) a head coach opening takes a coordinator
 *   turnover(s, ...) the offseason: new head coaches bring their own
 *                   staff, bad units cost jobs, old coaches retire, and
 *                   the open jobs fill (college, rehires, retired players
 *                   through o.former, new names)
 *   takeOne(s, ...) a college school hires an NFL coordinator away
 *   collegeCalls / collegeOffers  NFL coordinator jobs that call you as a
 *                   college coach (how many, and which clubs)
 * rnd() is any 0-1 random source; the bridge passes a seeded one.
 */
(function (root) {
  'use strict';
  var ROLES = ['OC', 'DC'];
  var DEFAULTS = {
    keep: .45,          // a new head coach keeps each coordinator at this chance
    fireRank: 28,       // a unit ranked this low or worse ...
    fireChance: .5,     // ... costs its coordinator his job at this chance
    leave: .04,         // leaves on his own (college staff, out of football)
    retire: [[68, .5], [64, .2], [60, .06]],
    repKeep: .6,        // rep = rep * repKeep + this season's grade
    promote: .8,        // a head coach opening filled from the NFL's ranks promotes a coordinator
    college: .3,        // an open coordinator job hires from a college staff
    rehire: .3,         // ... or an out-of-work NFL coordinator
    poolYears: 4,
    // You: fired at this rank or worse; a new head coach keeps you only at
    // this rank or better; head coach offers at offer (one) / offers2 (two).
    you: {cut: 29, newHead: 16, offer: 5, offers2: 2},
    // You in college: NFL coordinator offers. A head coach at a school of
    // at least this prestige with this win share (a title: two offers); a
    // coordinator whose unit ranked this high in its conference at a
    // school of at least level (2 = G5; Power top unit: two offers).
    calls: {prestige: 55, share: .6, unitRank: 2, unitLevel: 2}
  };
  function num(v, d) { v = Number(v); return Number.isFinite(v) ? v : d; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function odds(age, table) {
    for (var i = 0; i < table.length; i++) if (age >= table[i][0]) return table[i][1];
    return 0;
  }

  function make(s, role, club, rnd, from) {
    s.rbStaffNext = (s.rbStaffNext || 0) + 1;
    var c = {id: s.rbStaffNext, n: '', age: Math.round(clamp(42 + (rnd() + rnd() + rnd() - 1.5) * 8, 30, 64)), role: role,
      club: club, since: s.year, rep: 0, from: '', hist: []};
    if (from) Object.keys(from).forEach(function (k) { if (from[k] != null && from[k] !== 0) c[k] = from[k]; });
    return c;
  }
  // real = optional [{club, oc: {n, age}, dc: {n, age}}]; name(rnd) makes
  // a name for a job with no real coordinator.
  function seed(s, rnd, real, name) {
    if (Array.isArray(s.rbStaff) && s.rbStaff.length === 32) return s.rbStaff;
    var byClub = {};
    (real || []).forEach(function (r) { if (r && r.club >= 0 && r.club < 32) byClub[r.club] = r; });
    s.rbStaff = [];
    for (var club = 0; club < 32; club++) {
      var r = byClub[club] || {}, row = {};
      ROLES.forEach(function (role) {
        var d = r[role.toLowerCase()];
        var c = make(s, role, club, rnd, d ? {n: d.n, age: d.age > 0 ? d.age : null} : null);
        if (!c.n) c.n = name(rnd);
        c.since = s.year - Math.floor(rnd() * 3);
        row[role] = c;
      });
      s.rbStaff.push(row);
    }
    s.rbStaffPool = s.rbStaffPool || [];
    s.rbStaffLog = s.rbStaffLog || [];
    return s.rbStaff;
  }

  // Unit ranks for the regular season (weeks 1-18): off[club] by points
  // scored, def[club] by points allowed, 1 = best. Ties keep club order.
  function ranks(s) {
    var pf = [], pa = [];
    for (var i = 0; i < 32; i++) { pf.push(0); pa.push(0); }
    (s.weeks || []).slice(0, 18).forEach(function (games) {
      (games || []).forEach(function (g) {
        if (g.h == null || g.a == null) return;
        pf[g.home] += g.h; pa[g.home] += g.a; pf[g.away] += g.a; pa[g.away] += g.h;
      });
    });
    var order = function (vals, desc) {
      var ids = vals.map(function (_, k) { return k; }).sort(function (a, b) { return (desc ? vals[b] - vals[a] : vals[a] - vals[b]) || a - b; });
      var out = [];
      ids.forEach(function (club, k) { out[club] = k + 1; });
      return out;
    };
    return {off: order(pf, true), def: order(pa, false), pf: pf, pa: pa};
  }
  function rankOf(r, c) { return c.role === 'OC' ? r.off[c.club] : r.def[c.club]; }

  // Once per NFL season (after its last game): every coordinator's rank
  // goes on his record. Returns the ranks.
  function grade(s, o) {
    o = o || DEFAULTS;
    var r = ranks(s);
    if (s.rbStaffGraded === s.year) return r;
    s.rbStaffGraded = s.year;
    (s.rbStaff || []).forEach(function (row) {
      ROLES.forEach(function (role) {
        var c = row && row[role];
        if (!c) return;
        var k = rankOf(r, c);
        c.rep = c.rep * o.repKeep + (16.5 - k) / 32;
        c.hist = (c.hist || []).concat([[s.year, k]]).slice(-6);
      });
    });
    return r;
  }
  function you(s) {
    for (var club = 0; club < (s.rbStaff || []).length; club++) {
      var row = s.rbStaff[club];
      for (var i = 0; row && i < ROLES.length; i++) if (row[ROLES[i]] && row[ROLES[i]].you) return row[ROLES[i]];
    }
    return null;
  }
  // Your season as a coordinator: {rank, status, out: '' | 'fired' |
  // 'let go', offers}. newHead = your club changed head coaches. You
  // leave the staff here when out.
  function judgeYou(s, newHead, o) {
    o = o || DEFAULTS;
    var c = you(s);
    if (!c) return null;
    var r = grade(s, o), Y = o.you, k = rankOf(r, c);
    var out = k >= Y.cut ? 'fired' : newHead && k > Y.newHead ? 'let go' : '';
    var res = {club: c.club, role: c.role, rank: k, out: out,
      status: k >= Y.cut - 4 ? 'HOT' : k > Y.newHead ? 'WARM' : 'SECURE',
      offers: out ? 0 : k <= Y.offers2 ? 2 : k <= Y.offer ? 1 : 0,
      points: c.role === 'OC' ? r.pf[c.club] : r.pa[c.club]};
    if (out) leave(s, c, out);
    return res;
  }
  function leave(s, c, why) {
    var row = s.rbStaff[c.club];
    if (row && row[c.role] === c) row[c.role] = null;
    c.why = why; c.out = s.year; c.last = c.club; c.club = -1;
    if (!c.you) (s.rbStaffPool = s.rbStaffPool || []).push(c);
  }
  // A head coach opening (club) is filled from the NFL's ranks: the best
  // coordinator elsewhere (rep, a little luck) moves up, or null (the
  // opening keeps its generated hire). Not you.
  function promote(s, rnd, club, o) {
    o = o || DEFAULTS;
    if (rnd() >= o.promote) return null;
    var best = null, top = -1e9;
    (s.rbStaff || []).forEach(function (row, k) {
      if (k === club || !row) return;
      ROLES.forEach(function (role) {
        var c = row[role];
        if (!c || c.you || c.age >= 64) return;
        var sc = c.rep + (rnd() - .5) * .15;
        if (sc > top) { top = sc; best = c; }
      });
    });
    if (best) leave(s, best, 'promoted');
    if (best) s.rbStaffPool.splice(s.rbStaffPool.indexOf(best), 1);
    return best;
  }
  // A college school hires an NFL coordinator as head coach: one of the
  // better ones (top third by rep), or null. His job fills at once.
  function takeOne(s, rnd, name, o) {
    o = o || DEFAULTS;
    var all = [];
    (s.rbStaff || []).forEach(function (row) {
      ROLES.forEach(function (role) { var c = row && row[role]; if (c && !c.you && c.age < 62) all.push(c); });
    });
    if (!all.length) return null;
    all.sort(function (a, b) { return b.rep - a.rep; });
    var c = all[Math.floor(rnd() * Math.max(1, Math.ceil(all.length / 3)))];
    var club = c.club;
    leave(s, c, 'college');
    s.rbStaffPool.splice(s.rbStaffPool.indexOf(c), 1);
    var moves = [];
    fill(s, rnd, club, c.role, null, name, o, moves);
    return {c: c, club: club, moves: moves};
  }
  // Fill one open job. lend(role) -> {n, age, from} from a college staff, or null.
  function fill(s, rnd, club, role, lend, name, o, moves) {
    var c = null, src = 'new', next = s.phase === 'season' ? s.year : s.year + 1;
    var roll = rnd();
    if (lend && roll < o.college) {
      var l = lend(role);
      if (l) { c = make(s, role, club, rnd, {n: l.n, age: l.age, from: l.from}); src = 'college'; }
    }
    if (!c && roll < o.college + o.rehire) {
      var back = null;
      (s.rbStaffPool || []).forEach(function (x) {
        if (x.role !== role || x.last === club || x.age >= 64 || next - x.out > o.poolYears) return;
        if (!back || x.rep > back.rep) back = x;
      });
      if (back) {
        s.rbStaffPool.splice(s.rbStaffPool.indexOf(back), 1);
        c = back; delete c.why; delete c.out; c.club = club; src = 'rehire';
      }
    }
    // o.former(role, rnd) -> {n, age, pid, pos} or null: a retired player
    // starts coaching (dynasty/people.js, through the bridge).
    var fp = !c && typeof o.former === 'function' ? o.former(role, rnd) : null;
    if (fp && fp.n) { c = make(s, role, club, rnd, {n: fp.n, age: fp.age, pid: fp.pid, from: fp.pos ? 'EX-' + fp.pos : ''}); src = 'former'; }
    if (!c) { c = make(s, role, club, rnd); c.n = name(rnd); }
    c.since = next; c.club = club;
    s.rbStaff[club][role] = c;
    moves.push({club: club, role: role, n: c.n, src: src, from: c.from || '',
      uid: src === 'college' && l ? l.uid : null, fromClub: src === 'rehire' ? c.last : null});
    return c;
  }
  // The offseason, once per NFL year (after the head coach carousel):
  // newHeads = clubs with a new head coach. Returns the log entry.
  function turnover(s, rnd, newHeads, lend, name, o) {
    o = o || DEFAULTS;
    var log = s.rbStaffLog || (s.rbStaffLog = []);
    var entry = log.filter(function (e) { return e.nflYear === s.year; })[0];
    if (entry) return entry;
    var r = grade(s, o), fresh = {};
    (newHeads || []).forEach(function (club) { fresh[club] = true; });
    entry = {nflYear: s.year, out: [], moves: []};
    s.rbStaff.forEach(function (row, club) {
      ROLES.forEach(function (role) {
        var c = row[role];
        if (!c || c.you) return;
        var why = '';
        if (fresh[club] && rnd() >= o.keep) why = 'let go';
        else if (rankOf(r, c) >= o.fireRank && rnd() < o.fireChance) why = 'fired';
        else if (rnd() < odds(c.age, o.retire)) why = 'retired';
        else if (rnd() < o.leave) why = 'left';
        if (!why) return;
        entry.out.push({club: club, role: role, n: c.n, why: why});
        leave(s, c, why);
        if (why === 'retired' || why === 'left') s.rbStaffPool.splice(s.rbStaffPool.indexOf(c), 1);
      });
    });
    s.rbStaff.forEach(function (row, club) {
      ROLES.forEach(function (role) { if (!row[role]) fill(s, rnd, club, role, lend, name, o, entry.moves); });
    });
    s.rbStaff.forEach(function (row) { ROLES.forEach(function (role) { if (row[role]) row[role].age++; }); });
    var next = s.year + 1;
    s.rbStaffPool = (s.rbStaffPool || []).filter(function (c) { c.age++; return next - c.out <= o.poolYears; });
    log.push(entry);
    while (log.length > 8) log.shift();
    return entry;
  }
  // You join a club's staff (a new dynasty, or a job): the coordinator
  // there goes out of work.
  function placeYou(s, club, role, me) {
    if (!Number.isInteger(club) || club < 0 || club >= 32 || !s.rbStaff?.[club] ||
        ROLES.indexOf(role) < 0 || !me || you(s)) return null;
    var old = s.rbStaff[club][role];
    if (old && !old.you) leave(s, old, 'let go');
    var c = {id: (s.rbStaffNext = (s.rbStaffNext || 0) + 1), n: me.n, age: num(me.age, 40), role: role, club: club,
      since: s.phase === 'season' ? s.year : s.year + 1, rep: 0, from: me.from || '', hist: [], you: true};
    s.rbStaff[club][role] = c;
    return c;
  }
  // You leave the staff (a head coach job, a college job).
  function removeYou(s) {
    var c = you(s);
    if (c) { var club = c.club; leave(s, c, 'left'); return {club: club, role: c.role}; }
    return null;
  }

  // NFL coordinator offers for you as a college coach: how many.
  // me = {role: '' | 'OC' | 'DC', prestige, share, title, level (ladder
  // 0-3), unitRank (conference rank of your unit, coordinators)}.
  function collegeCalls(me, o) {
    var Y = (o || DEFAULTS).calls;
    if (!me) return 0;
    if (!me.role) return num(me.prestige, 0) < Y.prestige ? 0 : me.title ? 2 : num(me.share, 0) >= Y.share ? 1 : 0;
    var k = num(me.unitRank, 99), lv = num(me.level, 0);
    if (k > Y.unitRank || lv < Y.unitLevel) return 0;
    return k === 1 && lv >= 3 ? 2 : 1;
  }
  // Which coordinator jobs call: the clubs whose coordinator in that role
  // has the worst record (they want a change), skipping skip[club]. A head
  // coach hears from either side (the worse unit of the two); a
  // coordinator from his own side. Returns [{club, role, n}] (n = the
  // coordinator you would replace).
  function collegeOffers(s, role, count, skip) {
    var all = [];
    (s.rbStaff || []).forEach(function (row, club) {
      if (!row || (skip && skip[club])) return;
      ROLES.forEach(function (r) {
        var c = row[r];
        if ((role && r !== role) || !c || c.you) return;
        all.push({club: club, role: r, n: c.n, rep: c.rep});
      });
    });
    all.sort(function (a, b) { return a.rep - b.rep || a.club - b.club || (a.role < b.role ? -1 : 1); });
    var out = [], used = {};
    for (var i = 0; i < all.length && out.length < count; i++) {
      if (used[all[i].club]) continue;
      used[all[i].club] = 1;
      out.push({club: all[i].club, role: all[i].role, n: all[i].n});
    }
    return out;
  }
  var api = {DEFAULTS: DEFAULTS, collegeCalls: collegeCalls, collegeOffers: collegeOffers, ROLES: ROLES, seed: seed, ranks: ranks, grade: grade, judgeYou: judgeYou, promote: promote,
    takeOne: takeOne, fill: fill, turnover: turnover, placeYou: placeYou, removeYou: removeYou, you: you};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (root) root.RBC27ProStaffCore = api;
})(typeof window === 'undefined' ? null : window);
