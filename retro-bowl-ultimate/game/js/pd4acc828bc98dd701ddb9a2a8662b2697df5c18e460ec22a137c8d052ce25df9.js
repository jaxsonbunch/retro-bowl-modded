/* RBC27 NFL coordinators in Coach Mode.
 * Requires the NFL league in dynasty/pro-league.js.
 *
 * Every NFL club gets an offensive and a defensive coordinator: the real
 * 2026 ones first (dynasty/pro-staff-data.js, rebuilt by
 * tools/real-nfl-staff.cjs), then whoever the carousel brings. The rules
 * are plain code in dynasty/pro-staff-core.js; this file ties them to the
 * league and to the college carousel, so the two sides trade coaches:
 *   - NFL head coach openings filled from the NFL's own ranks promote a
 *     coordinator (best units first).
 *   - Open coordinator jobs hire off winning big-program college staffs
 *     (dynasty-coaches.js lend(), via 'coaches.nflHires'), rehire out-of-work
 *     NFL coordinators, or bring in new names.
 *   - Big college openings sometimes hire an NFL coordinator as head coach
 *     ('coaches.outsideHire').
 *   - New head coaches bring their own staff; bad units cost jobs.
 *
 * You as an NFL OC or DC (Coach mode start): the club keeps its head coach.
 * You play only your side in NFL games ('gameplay.phase' while a Franchise
 * match runs); the other side is simmed. Your unit's rank among the 32
 * (points scored for OC, allowed for DC) is your season: bottom four and
 * you are fired; a new head coach keeps you only from 16th up; a top-five
 * unit brings NFL head coach offers (two from the top two) on the coach
 * jobs screen.
 *
 * A college coach with a good season (a winning head coach at a decent
 * school, or a coordinator with a top unit in his conference) hears from
 * NFL clubs that want a new coordinator: rows on the coach jobs screen
 * (pro-league.js builds them from 'proLeague.staff' 'calls'; 'join' puts
 * you on the staff when you take one).
 *
 * Answers 'proLeague.staff' (pro-league.js), 'coaches.outsideHire'
 * (dynasty-coaches.js) and adds to 'gameplay.phase'. Saved inside the NFL
 * league state (rbStaff, rbStaffPool, rbStaffLog). Online: off.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27ProStaff) return;
  var R = root.RBC27, ID = 'coachMode', OWNER = 'dynasty/pro-staff';
  var S = root.RBC27ProStaffCore;
  if (!S) return;
  var COLLEGE_HIRE = {prestige: 72, chance: .15}; // a big college opening hires an NFL coordinator

  function on() { try { return !!(R.on(ID) && R.on('proLeague') && root.RBC27ProLeague) && !R.online(); } catch (_) { return false; } }
  function L() { return root.RBC27ProLeague; }
  function team(club) { return L() ? L().team(club) : ''; }
  function rng(s, tag) {
    var a = ((s.seed || 1) ^ Math.imul(tag + 1, 2654435761)) >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // A made-up name from the league's own players.
  function namer(s) {
    return function (rnd) {
      var first = [], last = [];
      (s.teams || []).forEach(function (t) {
        (t || []).forEach(function (p) {
          var parts = String(p && p.name || '').replace(/\s+(Jr\.?|Sr\.?|II|III|IV|V)$/i, '').split(' ');
          if (parts.length > 1) { first.push(parts[0]); last.push(parts[parts.length - 1]); }
        });
      });
      if (!first.length) return 'Coach ' + (1 + Math.floor(rnd() * 99));
      return first[Math.floor(rnd() * first.length)] + ' ' + last[Math.floor(rnd() * last.length)];
    };
  }
  function seed(s) {
    if (!s) return null;
    var D = root.RBC27ProStaffData;
    return S.seed(s, rng(s, s.year * 7 + 21), D && D.staff, namer(s));
  }
  function ordinal(n) { var v = n % 100; return n + (v >= 11 && v <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'); }

  // ---- the league's questions ('proLeague.staff') ----------------------------
  R.modifiers('proLeague.staff').add(OWNER, function (prev, ctx) {
    if (prev != null || !ctx || !ctx.state || !on()) return prev;
    var s = ctx.state;
    seed(s);
    switch (ctx.type) {
      case 'start':
      case 'join': return !!S.placeYou(s, ctx.club, ctx.role, ctx.you);
      case 'you': return S.you(s);
      case 'left': {
        // Your old job fills at once (the season may already be set).
        var gone = S.removeYou(s);
        if (gone) S.fill(s, rng(s, s.year * 7 + 25), gone.club, gone.role, null, namer(s), S.DEFAULTS, []);
        return gone;
      }
      case 'offers': {
        var me = S.you(s), review = s.rbStaffYou;
        return me && review && review.nflYear === lastSeason(s) && review.club === me.club &&
          review.role === me.role && me.since <= review.nflYear ? review.offers : 0;
      }
      case 'closed': return closed(s, ctx);
      case 'calls': return calls(s, ctx);
      case 'hired': return hired(s, ctx);
    }
    return prev;
  });
  // The NFL season that was just judged (the offseason runs between).
  function lastSeason(s) { return s.phase === 'season' ? s.year - 1 : s.year; }

  // You as a college coach: the NFL coordinator jobs that call this
  // offseason (pro-staff-core collegeCalls/collegeOffers), the same answer
  // all offseason. ctx.me = your season, ctx.skip = clubs already on the
  // list (head coach openings).
  function calls(s, ctx) {
    var year = num(ctx.year, 0), keep = s.rbStaffCalls;
    var recovery = !!ctx.recovery;
    if (keep && keep.year === year && !!keep.recovery === recovery) return keep.list;
    var n = recovery ? 1 : S.collegeCalls(ctx.me);
    var list = n ? S.collegeOffers(s, ctx.me.role || '', n, ctx.skip || {}) : [];
    s.rbStaffCalls = {year: year, n: n, list: list, recovery: recovery};
    return list;
  }
  function num(v, d) { v = Number(v); return Number.isFinite(v) ? v : d; }
  // The season is over: your unit's rank decides your job.
  function closed(s, ctx) {
    var me = S.you(s), m = ctx.master;
    S.grade(s);
    if (!me || s.rbStaffYou && s.rbStaffYou.nflYear === s.year) return true;
    var club = me.club, role = me.role, entry = ctx.entry || {};
    var res = S.judgeYou(s, (entry.open || []).indexOf(club) >= 0);
    s.rbStaffYou = Object.assign({nflYear: s.year}, res);
    var unit = role === 'OC' ? 'offense' : 'defense';
    var line = 'Your ' + unit + ' ranked ' + ordinal(res.rank) + ' in the NFL (' + res.points + ' points ' + (role === 'OC' ? 'scored' : 'allowed') + ').';
    if (res.out) {
      var why = res.out === 'fired' ? 'The ' + team(club) + ' fired you.' : 'The ' + team(club) + "'s new head coach let you go.";
      L().release(m, ctx.year, club, 'NFL: ' + line + ' ' + why + ' Check the coaching jobs board.');
    } else {
      L().review(m, ctx.year, 'NFL SEASON REVIEW\n\n' + line +
        (res.offers ? ' Head coaching offers are coming in.' : '') + '\n\nJob security: ' + res.status + '.');
    }
    return true;
  }
  // Head coaches are hired: promote coordinators into the openings the
  // NFL filled from its own ranks, then the staff moves.
  function hired(s, ctx) {
    var rnd = rng(s, s.year * 7 + 23), name = namer(s);
    (ctx.hires || []).forEach(function (h) {
      if (h.src !== 'coordinator') return;
      var c = S.promote(s, rnd, h.club);
      if (!c) return;
      var hc = s.rbCoaches && s.rbCoaches[h.club];
      if (hc) { hc.n = c.n; hc.age = c.age; hc.from = team(c.last).toUpperCase() + ' ' + c.role; if (typeof c.pid === 'string') hc.person = c.pid; }
      h.n = c.n; h.from = team(c.last).toUpperCase() + ' ' + c.role;
      h.fromClub = c.last; h.fromRole = c.role;
    });
    var heads = (ctx.hires || []).map(function (h) { return h.club; });
    // 'coaches.formerPlayer': a retired player who starts coaching
    // ({n, age, pid, pos} or null; dynasty/people.js answers).
    var o = Object.assign({}, S.DEFAULTS, {former: function (role, r) {
      return R.modifiers('coaches.formerPlayer').apply(null, {level: 'nfl', role: role, year: s.year, rnd: r});
    }});
    S.turnover(s, rnd, heads, typeof ctx.lend === 'function' ? ctx.lend : null, name, o);
    return true;
  }

  // ---- big college openings can hire an NFL coordinator --------------------
  R.modifiers('coaches.outsideHire').add(OWNER, function (prev, ctx) {
    var s = L() && L().state && L().state();
    if (prev || !on() || !s || !ctx || ctx.prestige < COLLEGE_HIRE.prestige || Math.random() >= COLLEGE_HIRE.chance) return prev;
    seed(s);
    var got = S.takeOne(s, Math.random, namer(s));
    if (!got) return prev;
    return {n: got.c.n, age: got.c.age, role: got.c.role,
      fromTeam: {level: 'nfl', id: got.club, name: team(got.club), role: got.c.role},
      from: (got.c.role === 'OC' ? 'offensive' : 'defensive') + ' coordinator of the ' + team(got.club)};
  });

  // ---- you play only your side of the ball in NFL games ---------------------
  R.modifiers('gameplay.phase').add(OWNER, function (enabled, ctx) {
    var F = root.RBC27FranchiseMatch, role = on() && L() && L().role ? L().role() : '';
    if ((role !== 'OC' && role !== 'DC') || !ctx || !F?.coachMode?.()) return enabled;
    if (ctx.key === (role === 'OC' ? 'defense' : 'offense')) return false;
    if (ctx.key === (role === 'OC' ? 'offense' : 'defense')) return true;
    return enabled;
  });

  root.RBC27ProStaff = {
    // The league's coordinators: [{OC, DC}] by club (seeded on first ask).
    staff: function () { var s = L() && L().state && L().state(); return on() && s ? seed(s) : null; },
    on: on
  };
})(typeof window !== 'undefined' ? window : null);
