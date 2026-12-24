/* RBC27 pro league rules for a college dynasty: plain code, no game objects.
 *
 * The NFL league itself (schedule, sims, contracts, the draft) is
 * franchise-core.js, run with no human club (RBC27FranchiseCore.SPECTATOR).
 * This file owns only what links it to college:
 *   prospect(src)     a departing college player -> an NFL draft prospect
 *   classOf(list)     the best prospects for one draft board
 *   weeksDue(...)     how many NFL weeks a college week should advance
 *   alumni(s, uid)    every pro who played for a college school
 *   draftLog(s, year) the picks of one NFL draft, in order
 *   coaches           the 32 NFL head coaches: seedCoaches, closeSeason
 *                     (records, firings, retirements) and hire (fills the
 *                     openings, some with college head coaches the college
 *                     carousel offers as candidates). Kept in the league
 *                     state as rbCoaches / rbCoachPool / rbCoachLog.
 * Tuning numbers live in DEFAULTS; the bridge passes RBC27 knob values in.
 */
(function (root) {
  'use strict';
  var DEFAULTS = {
    rookieDrop: 2,     // college bars minus this = pro rookie bars
    potentialDrop: 1,  // college max bars minus this = pro max bars
    boardSize: 260,    // franchise-core's draft board
    scoutReports: 8,
    cpuJuniorOvr: 76,  // projected pro rating to leave after year three
    cpuSeniorOvr: 70,  // less eligibility to give up after year four
    // College bars are rated within each division (FBS, FCS, D2: a D2 star
    // and an SEC star can both show 10s), so lower divisions lose more on
    // the way up. P4 and G5 share the FBS scale.
    levelDrop: {p4: 0, g5: 0, fcs: 2, d2: 3},
    nflWeeks: 22,      // 18 regular season + 4 playoff rounds
    // NFL head coaches. fire: [seasons at the club at least, win share
    // below, or wins-above-roster (rep) below, chance]. late: a long run
    // with no playoffs. retire: [from age, chance each offseason].
    // hire: chance an opening goes to a college coach (when one
    // qualifies) or to a fired NFL coach; the rest promote a coordinator.
    // college: who qualifies (the old random "left for the NFL" rule).
    coach: {
      fire: [[2, .45, -.08, .62], [1, .25, -9, .5]],
      late: {seasons: 3, below: .55, chance: .4},
      secure: {seasons: 6, long: .4, title: .5}, // fire chance x long after 6+ seasons, x title with a title
      retire: [[70, .5], [66, .25], [62, .08]],
      hire: {college: .15, retread: .25},
      college: {rep: .15, prestige: 65, tenure: 2, maxAge: 60},
      retread: {years: 4, maxAge: 64}, // fired coaches sit out at least one season
      repKeep: .5,     // rep = rep * repKeep + this season's wins above roster
      // You, an NFL head coach: no dice, a plain bar that is higher than
      // college's. Year 1 only a collapse (pct below first) ends it; from
      // year 2 a win share below pct or a rep below rep does; and dry
      // seasons in a row without the playoffs below dryBelow do too.
      // goals: your owner's goals for the season (Coach mode, pro-owner.js
      // puts {year, met, of} on your coach record): every goal met keeps you
      // unless the year is a collapse (below first), and rep moves by
      // (share met - .5) x goals. No goals on file = no effect.
      you: {first: .2, pct: .3, rep: -.1, dry: 3, dryBelow: .5, warm: -.03, goals: .1},
      perOvr: .03      // expected win share per OVR point over the league mean
    }
  };
  var SLOTS = ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'OLB', 'MLB', 'DB', 'S', 'K', 'P'];
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function num(v, d) { v = Number(v); return Number.isFinite(v) ? v : d; }
  function opt(o, k) { return o && Number.isFinite(Number(o[k])) ? Number(o[k]) : DEFAULTS[k]; }
  // franchise-core's OVR from the 8 bars (kept identical to its overall()).
  function overall(b) { return Math.min(99, Math.round(45 + (b[0] + b[1] + b[3]) / .55)); }

  // src = {name, pos, age, skin, skill, strength, speed, stamina,
  //   maxSkill, maxStrength, maxSpeed, maxStamina, stars, school, uid, ref,
  //   stats, mine, round, qualified, level: 'p4' | 'g5' | 'fcs' | 'd2'}
  // Bars follow franchise-core's order: skill, strength, speed, stamina,
  // then the four maximums.
  function prospect(src, o) {
    if (!src || SLOTS.indexOf(src.pos) < 0) return null;
    var name = String(src.name || '').trim();
    if (!name) return null;
    var table = o && o.levelDrop || DEFAULTS.levelDrop;
    var extra = Math.max(0, num(table[src.level], 0));
    var drop = opt(o, 'rookieDrop') + extra, pdrop = opt(o, 'potentialDrop') + extra;
    var now = ['skill', 'strength', 'speed', 'stamina'].map(function (k) { return clamp(Math.round(num(src[k], 5)), 1, 10); });
    var max = ['maxSkill', 'maxStrength', 'maxSpeed', 'maxStamina'].map(function (k, i) { return clamp(Math.round(num(src[k], 10)), now[i], 10); });
    // Equal college bars can translate differently. Key the adjustment to
    // the player so the preview and final draft agree on repeat visits.
    var key = String(src.uid) + '|' + String(src.ref || name), profile = 2166136261;
    for (var i = 0; i < key.length; i++) profile = Math.imul(profile ^ key.charCodeAt(i), 16777619);
    var bars = now.map(function (v, i) {
      return Math.max(1, v - drop - Number(drop > 0 && v >= 8 && ((profile >>> (12 + i)) & 1)));
    });
    // Preserve physical speed across the FBS-to-NFL jump.
    bars[2] = Math.max(1, now[2] - Math.max(0, extra - 1));
    var ceilings = max.map(function (v, i) {
      var adjustment = Number(i !== 2 && pdrop > 0 && ((profile >>> (20 + i)) & 1));
      return clamp(v - pdrop - adjustment, bars[i], 10);
    });
    bars = bars.concat(ceilings);
    var parts = name.split(' ');
    return {
      name: name, last: parts.length > 1 ? parts.slice(1).join(' ') : name, pos: src.pos,
      age: clamp(Math.round(num(src.age, 22)), 21, 23), skin: [0, 1, 2].indexOf(Number(src.skin)) >= 0 ? Number(src.skin) : 0,
      bars: bars, ovr: overall(bars), nflPotential: overall(ceilings),
      college: {school: String(src.school || ''), uid: num(src.uid, -1), ref: src.ref == null || src.ref == -4 ? '' : String(src.ref),
        stars: num(src.stars, 0), level: String(src.level || ''), mine: !!src.mine, stats: src.stats || null,
        round: num(src.round, 0), ...(src.qualified ? {qualified: true} : {}), ...(src.coached ? {coached: true} : {})}
    };
  }
  // Native entries precede CPU entries. A player still on his old school's
  // roster after a transfer must not be drafted again under a new NFL id.
  // Without an id, never merge two people just because their names match.
  function eligibleClass(list, s) {
    var seen = new Set();
    function remember(p) {
      var ref = p && p.college && p.college.ref;
      if (!ref || ref === '-4') return !!p;
      if (seen.has(ref)) return false;
      seen.add(ref);
      return true;
    }
    if (s) {
      (s.teams || []).forEach(function (team) { team.forEach(remember); });
      (s.market || []).forEach(remember);
    }
    return list.filter(remember);
  }
  function cpuEarlyEntry(p, classYear) {
    if (!p?.college?.ref || p.college.ref === '-4') return false;
    if (classYear === 3) return p.ovr >= DEFAULTS.cpuJuniorOvr;
    return classYear === 4 && p.ovr >= DEFAULTS.cpuSeniorOvr;
  }

  // Your players the college draft projected in rounds 1-3 always make
  // the board. In the opening class, give the shipped roster cohorts the
  // remaining places ahead of generated placeholders. Rank the chosen
  // prospects by the same scouting ratings as any other season.
  function classOf(list, o) {
    var size = opt(o, 'boardSize');
    var order = function (a, b) {
      return b.ovr - a.ovr || Number(b.college.mine) - Number(a.college.mine) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    };
    var all = (list || []).filter(Boolean);
    var sure = all.filter(function (p) { return p.college.mine && p.college.round >= 1 && p.college.round <= 3; }).slice(0, size);
    var rest = all.filter(function (p) { return sure.indexOf(p) < 0; }).sort(function (a, b) {
      return Number(!!b.college.openingRoster) - Number(!!a.college.openingRoster) || order(a, b);
    }).slice(0, size - sure.length);
    return sure.concat(rest).sort(order);
  }
  function scoutKey(p) {
    if (!p || !p.college || !Array.isArray(p.bars) || p.bars.length !== 8) return null;
    return JSON.stringify([p.college.uid, p.college.ref || p.name, p.pos]);
  }
  function scoutBook(s) {
    var book = s.rbScoutReports;
    return book && book.year === s.year && book.club === s.user && Array.isArray(book.keys) ? book.keys : [];
  }
  function scouting(s, p) {
    var key = scoutKey(p);
    if (!key) return null;
    var keys = scoutBook(s), left = reportsLeft(s);
    if (keys.indexOf(key) < 0) return {left: left, report: null};
    return {left: left, report: {
      ceiling: p.nflPotential ?? overall(p.bars.slice(4)),
      skill: p.bars[4], strength: p.bars[5], speed: p.bars[6], stamina: p.bars[7]
    }};
  }
  function scout(s, p) {
    var key = scoutKey(p), keys = scoutBook(s);
    if (!key || keys.indexOf(key) !== -1 || keys.length >= DEFAULTS.scoutReports) return false;
    s.rbScoutReports = {year: s.year, club: s.user, keys: keys.concat(key)};
    return true;
  }
  function reportsLeft(s) { return Math.max(0, DEFAULTS.scoutReports - scoutBook(s).length); }

  function shortlist(s) {
    var list = s.rbDraftShortlist;
    return list && list.year === s.year && list.club === s.user && Array.isArray(list.keys) ? list.keys : [];
  }
  function toggleShortlist(s, p) {
    var key = scoutKey(p);
    if (!key) return false;
    var keys = shortlist(s);
    s.rbDraftShortlist = {year: s.year, club: s.user,
      keys: keys.indexOf(key) >= 0 ? keys.filter(function (k) { return k !== key; }) : keys.concat(key)};
    return true;
  }

  // College week w of a season whose last scheduled week is last (both as
  // the game counts them, starting at 0). The NFL season spreads evenly
  // over the college one and finishes with it. done = NFL weeks already
  // played this season.
  function weeksDue(w, last, done, o) {
    var total = opt(o, 'nflWeeks');
    last = Math.max(1, num(last, 21));
    var target = clamp(Math.ceil(total * (num(w, 0) + 1) / (last + 1)), 0, total);
    return Math.max(0, target - num(done, 0));
  }
  // Every player on an NFL roster (or retired this offseason) whose college
  // was this school, best first.
  function formerPlayers(s, club) {
    return ((s.teams || [])[club] || []).filter(function (p) {
      return p.college && (p.college.mine || p.college.coached) && p.years > 0 && !p.retired;
    }).sort(function (a,b) { return b.ovr - a.ovr || a.id - b.id; });
  }

  function alumni(s, uid) {
    var out = [];
    if (!s || !Array.isArray(s.teams)) return out;
    s.teams.forEach(function (team, club) {
      (team || []).forEach(function (p) {
        if (p && p.college && Number(p.college.uid) === Number(uid)) out.push({p: p, club: club});
      });
    });
    (s.market || []).forEach(function (p) {
      if (p && p.college && Number(p.college.uid) === Number(uid)) out.push({p: p, club: -1});
    });
    return out.sort(function (a, b) { return b.p.ovr - a.p.ovr; });
  }
  function draftLog(s, year) {
    return (s && s.rbDrafts || []).filter(function (d) { return year == null || d.year === year; });
  }

  // ---- NFL head coaches ----------------------------------------------------
  // coach = {id, n: name, age, club, since: first NFL season at the club,
  //   w, l: record at the club, po: playoff trips, sb: titles, rep, last:
  //   last season [w, l, playoffs], from: college school or '', uid:
  //   college uid or -1, pid: college person id or 0, why/out when fired}
  // rnd() is any 0-1 random source; the bridge passes a seeded one.
  function nameFrom(s, rnd) {
    var first = [], last = [];
    (s.teams || []).forEach(function (team) {
      (team || []).forEach(function (p) {
        var parts = String(p && p.name || '').replace(/\s+(Jr\.?|Sr\.?|II|III|IV|V)$/i, '').split(' ');
        if (parts.length > 1) { first.push(parts[0]); last.push(parts[parts.length - 1]); }
      });
    });
    if (!first.length) return 'Coach ' + (1 + Math.floor(rnd() * 99));
    return first[Math.floor(rnd() * first.length)] + ' ' + last[Math.floor(rnd() * last.length)];
  }
  function newCoach(s, club, rnd, from) {
    s.rbCoachNext = (s.rbCoachNext || 0) + 1;
    var c = {id: s.rbCoachNext, n: nameFrom(s, rnd), age: Math.round(clamp(44 + (rnd() + rnd() + rnd() - 1.5) * 8, 34, 62)),
      club: club, since: s.year, w: 0, l: 0, po: 0, sb: 0, rep: 0, from: '', uid: -1, pid: 0};
    if (from) Object.keys(from).forEach(function (k) { if (from[k] != null) c[k] = from[k]; });
    return c;
  }
  // real = optional [{club, n, age, since (seasons already at the club)}].
  function seedCoaches(s, rnd, real) {
    if (Array.isArray(s.rbCoaches) && s.rbCoaches.length === 32) return s.rbCoaches;
    var byClub = {};
    (real || []).forEach(function (r) { if (r && r.club >= 0 && r.club < 32) byClub[r.club] = r; });
    s.rbCoaches = [];
    for (var club = 0; club < 32; club++) {
      var r = byClub[club];
      var c = newCoach(s, club, rnd, r ? {n: r.n, age: r.age > 0 ? r.age : null} : null);
      c.since = s.year - (r ? Math.max(0, num(r.since, 0)) : Math.floor(rnd() * 6));
      // Coaches who have kept a job for years start with some credit.
      c.rep = Math.min(.15, (s.year - c.since) * .03);
      s.rbCoaches.push(c);
    }
    s.rbCoachPool = s.rbCoachPool || [];
    s.rbCoachLog = s.rbCoachLog || [];
    return s.rbCoaches;
  }
  function strength(roster) {
    var top = (roster || []).slice().sort(function (a, b) { return b.ovr - a.ovr; }).slice(0, 24);
    return top.length ? top.reduce(function (a, p) { return a + p.ovr; }, 0) / top.length : 70;
  }
  function seasonRows(s) {
    var rows = [];
    for (var i = 0; i < 32; i++) rows.push({w: 0, l: 0, t: 0, po: false});
    (s.weeks || []).forEach(function (games, wk) {
      (games || []).forEach(function (g) {
        if (g.h == null || g.a == null) return;
        if (wk >= 18) { rows[g.home].po = true; rows[g.away].po = true; return; }
        var home = g.h > g.a ? 'w' : g.h < g.a ? 'l' : 't', away = home === 'w' ? 'l' : home === 'l' ? 'w' : 't';
        rows[g.home][home]++; rows[g.away][away]++;
      });
    });
    return rows;
  }
  function retireOdds(age, o) {
    var t = o.retire;
    for (var i = 0; i < t.length; i++) if (age >= t[i][0]) return t[i][1];
    return 0;
  }
  // The NFL season is over (phase 'renew', before the draft): put it on
  // every coach's record and decide who is fired or retires. Once per NFL
  // season. Returns this offseason's log entry with the open clubs.
  // Your seat as an NFL head coach. rows/str/mean as closeSeason builds
  // them; pass the finished season to judge it, or a season in progress
  // to project it. {status: 'SECURE' | 'WARM' | 'HOT', fire, rep, pct,
  // expect, seasons}
  function seat(s, club, o, rows, str, mean) {
    o = o || DEFAULTS.coach;
    var Y = o.you, c = s.rbCoaches && s.rbCoaches[club];
    if (!c) return null;
    rows = rows || seasonRows(s);
    if (!str) { str = s.teams.map(strength); mean = str.reduce(function (a, b) { return a + b; }, 0) / 32; }
    var r = rows[club], g = r.w + r.l + r.t, pct = g ? (r.w + r.t / 2) / g : .5;
    var expect = clamp(.5 + (str[club] - mean) * o.perOvr, .1, .9);
    var rep = c.rep * o.repKeep + (pct - expect), seasons = s.year - c.since + 1;
    var G = c.goals && c.goals.year === s.year && c.goals.of > 0 ? c.goals : null;
    if (G) rep += (G.met / G.of - .5) * num(Y.goals, 0);
    // c.edge: your coach's standing with owners (Coach mode's Championship
    // Pedigree ranks, dynasty/pro-development.js): {rep, firstSafe}.
    var E = c.edge || {};
    rep += num(E.rep, 0);
    var dry = (c.hist || []).concat([[s.year, r.w, r.l, r.po ? 1 : 0]]).slice(-Y.dry);
    var fire = seasons <= 1 ? pct < Y.first :
      pct < Y.pct || rep < Y.rep || (dry.length >= Y.dry && dry.every(function (h) { return !h[3]; }) && pct < Y.dryBelow);
    if (G && G.met === G.of && pct >= Y.first) fire = false;
    if (E.firstSafe && seasons <= 1) fire = false;
    return {status: fire ? 'HOT' : rep < Y.warm ? 'WARM' : 'SECURE', fire: fire, rep: rep, pct: pct, expect: expect, seasons: seasons,
      goals: G ? {met: G.met, of: G.of} : null};
  }
  function closeSeason(s, rnd, collegeYear, o) {
    o = o || DEFAULTS.coach;
    if (!Array.isArray(s.rbCoaches)) seedCoaches(s, rnd);
    var log = s.rbCoachLog || (s.rbCoachLog = []);
    // Last offseason's openings were never filled (no college carousel
    // asked): fill them from the NFL's own ranks first.
    var prev = log[log.length - 1];
    if (prev && !prev.done && prev.nflYear !== s.year) hire(s, rnd, [], o);
    var entry = log.filter(function (e) { return e.nflYear === s.year; })[0];
    if (entry) return entry;
    var rows = seasonRows(s), champ = (s.history || []).slice(-1)[0];
    var str = s.teams.map(strength), mean = str.reduce(function (a, b) { return a + b; }, 0) / 32;
    entry = {nflYear: s.year, year: collegeYear, open: [], fired: [], retired: [], hires: [], done: false};
    s.rbCoaches.forEach(function (c, club) {
      var r = rows[club], g = r.w + r.l + r.t, pct = g ? (r.w + r.t / 2) / g : .5;
      var mine = c.you ? seat(s, club, o, rows, str, mean) : null;
      var expect = clamp(.5 + (str[club] - mean) * o.perOvr, .1, .9);
      c.w += r.w; c.l += r.l; c.po += r.po ? 1 : 0;
      if (champ && champ.year === s.year && champ.champ === club) c.sb++;
      c.rep = mine ? mine.rep : c.rep * o.repKeep + (pct - expect);
      c.hist = (c.hist || []).concat([[s.year, r.w, r.l, r.po ? 1 : 0]]).slice(-6);
      c.last = [r.w, r.l, r.po ? 1 : 0];
      var seasons = s.year - c.since + 1, why = '';
      // Long tenures and titles buy patience (a bad year rarely ends them).
      var safe = (seasons >= o.secure.seasons ? o.secure.long : 1) * (c.sb ? o.secure.title : 1);
      o.fire.forEach(function (f) {
        if (!why && seasons >= f[0] && (pct < f[1] || c.rep < f[2]) && rnd() < f[3] * safe) why = 'fired';
      });
      var dry = c.hist.slice(-o.late.seasons);
      if (!why && seasons >= o.late.seasons && dry.length >= o.late.seasons && dry.every(function (h) { return !h[3]; }) &&
        pct < o.late.below && rnd() < o.late.chance * safe) why = 'fired';
      if (!why && rnd() < retireOdds(c.age, o)) why = 'retired';
      // You (a human head coach) never retire, and are fired only by your
      // own bar (seat), not by a roll.
      if (mine) {
        why = mine.fire ? 'fired' : '';
        entry.you = {club: club, n: c.n, w: r.w, l: r.l, po: !!r.po, status: mine.status, fired: mine.fire, seasons: mine.seasons, goals: mine.goals};
      }
      if (why) {
        entry.open.push(club); entry[why].push({club: club, n: c.n, w: c.w, l: c.l});
        c.why = why; c.out = s.year; c.lastClub = club; c.club = -1;
        if (mine) c.you = false;
        else if (why === 'fired') s.rbCoachPool.push(c);
      }
    });
    // Clubs that finished worst hire first, like the real order.
    entry.open.sort(function (a, b) { return rows[a].w - rows[b].w || a - b; });
    log.push(entry);
    while (log.length > 8) log.shift();
    return entry;
  }
  // Fill the open clubs. candidates = college head coaches the college
  // carousel offers ({key, n, age, rep, prestige, tenure, school, uid,
  // pid}); those who take a job come back in the result so the college
  // side can open their schools. Once per offseason.
  // hold = clubs kept open for now (offered to you): they wait in
  // entry.held until fillHeld() or until you take one (takeJob()).
  function hire(s, rnd, candidates, o, hold) {
    o = o || DEFAULTS.coach;
    var entry = (s.rbCoachLog || []).slice(-1)[0];
    if (!entry || entry.done) return entry ? entry.hires : [];
    entry.held = (hold || []).filter(function (c) { return entry.open.indexOf(c) >= 0; });
    var Q = o.college, R = o.retread, taken = {}, next = entry.nflYear + 1;
    var pool = (candidates || []).filter(function (c) {
      return c && c.rep >= Q.rep && c.prestige >= Q.prestige && c.tenure >= Q.tenure && num(c.age, 50) < Q.maxAge;
    });
    entry.open.forEach(function (club) {
      if (entry.held.indexOf(club) >= 0) return;
      fill(club, pool, taken);
    });
    function fill(club, pool, taken) {
      var c = null, src = 'coordinator', roll = rnd();
      var college = pool.filter(function (x) { return !taken[x.key]; });
      if (college.length && roll < o.hire.college) {
        var best = null, top = -1e9;
        college.forEach(function (x) { var sc = x.rep + (rnd() - .5) * .1; if (sc > top) { top = sc; best = x; } });
        taken[best.key] = true;
        c = newCoach(s, club, rnd, {n: best.n, age: best.age, from: best.school, uid: best.uid, pid: best.pid || 0});
        c.key = best.key; src = 'college';
      } else if (roll < o.hire.college + o.hire.retread) {
        var back = null;
        (s.rbCoachPool || []).forEach(function (x) {
          if (x.why !== 'fired' || x.out >= entry.nflYear || next - x.out > R.years || x.age >= R.maxAge || x.lastClub === club) return;
          if (!back || x.rep > back.rep) back = x;
        });
        if (back) {
          s.rbCoachPool.splice(s.rbCoachPool.indexOf(back), 1);
          c = newCoach(s, club, rnd, {n: back.n, age: back.age, from: back.from, uid: back.uid, pid: back.pid});
          c.prev = back.prevClub != null ? back.prevClub : -1; src = 'retread';
        }
      }
      if (!c) c = newCoach(s, club, rnd);
      c.since = next;
      s.rbCoaches[club] = c;
      entry.hires.push({club: club, n: c.n, src: src, from: c.from, uid: c.uid, key: c.key || null,
        fromClub: src === 'retread' && back ? back.lastClub : null});
    }
    // A year older for every coach on file; the out-of-work list keeps
    // R.years seasons.
    s.rbCoaches.forEach(function (c) { c.age++; });
    s.rbCoachPool = (s.rbCoachPool || []).filter(function (c) { c.age++; return next - c.out <= R.years; });
    entry.done = true;
    return entry.hires;
  }
  // Fill the clubs hire() held for you (you stayed in college, or took one
  // of them): coordinators and fired NFL coaches only.
  function fillHeld(s, rnd, o) {
    o = o || DEFAULTS.coach;
    var entry = (s.rbCoachLog || []).slice(-1)[0];
    if (!entry || !entry.held || !entry.held.length) return [];
    var held = entry.held, out = [];
    entry.held = [];
    held.forEach(function (club) {
      var before = entry.hires.length;
      fillOne(s, rnd, o, entry, club);
      out = out.concat(entry.hires.slice(before));
    });
    return out;
  }
  function fillOne(s, rnd, o, entry, club) {
    var R = o.retread, next = entry.nflYear + 1, c = null, src = 'coordinator';
    if (rnd() < o.hire.retread / (1 - o.hire.college)) {
      var back = null;
      (s.rbCoachPool || []).forEach(function (x) {
        if (x.why !== 'fired' || x.out >= entry.nflYear || next - x.out > R.years || x.age >= R.maxAge || x.lastClub === club) return;
        if (!back || x.rep > back.rep) back = x;
      });
      if (back) {
        s.rbCoachPool.splice(s.rbCoachPool.indexOf(back), 1);
        c = newCoach(s, club, rnd, {n: back.n, age: back.age, from: back.from, uid: back.uid, pid: back.pid});
        src = 'retread';
      }
    }
    if (!c) c = newCoach(s, club, rnd);
    c.since = next;
    s.rbCoaches[club] = c;
    entry.hires.push({club: club, n: c.n, src: src, from: c.from, uid: c.uid, key: null,
      fromClub: src === 'retread' && back ? back.lastClub : null});
  }
  // You take one of the held clubs: you are its head coach from next
  // season (s.user is set by the caller). The other held clubs fill.
  function takeJob(s, rnd, club, you, o) {
    var entry = (s.rbCoachLog || []).slice(-1)[0];
    if (!entry || !entry.held || entry.held.indexOf(club) < 0) return false;
    entry.held.splice(entry.held.indexOf(club), 1);
    var c = newCoach(s, club, rnd, {n: you.n, age: you.age, from: you.school, uid: you.uid});
    c.since = entry.nflYear + 1; c.you = true;
    s.rbCoaches[club] = c;
    entry.hires.push({club: club, n: c.n, src: 'you', from: c.from, uid: c.uid, key: null});
    fillHeld(s, rnd, o);
    return true;
  }
  // You leave your NFL club for a college job: it opens, and is filled
  // with this offseason's hires (or at once if they are done).
  function leaveJob(s, rnd, o) {
    o = o || DEFAULTS.coach;
    var club = (s.rbCoaches || []).findIndex(function (c) { return c && c.you; });
    if (club < 0) return -1;
    var c = s.rbCoaches[club], entry = (s.rbCoachLog || []).slice(-1)[0];
    c.you = false; c.why = 'left'; c.out = s.year; c.lastClub = club; c.club = -1;
    if (!entry) return club;
    entry.left = {club: club, n: c.n};
    if (!entry.done) { if (entry.open.indexOf(club) < 0) entry.open.push(club); }
    else fillOne(s, rnd, o, entry, club);
    return club;
  }
  // A dynasty that starts in the NFL: you replace the club's coach now
  // (he joins the out-of-work list like a fired coach).
  function startAt(s, rnd, club, you) {
    if (!Array.isArray(s.rbCoaches)) seedCoaches(s, rnd);
    var old = s.rbCoaches[club];
    if (old) { old.why = 'fired'; old.out = s.year; old.lastClub = club; old.club = -1; (s.rbCoachPool = s.rbCoachPool || []).push(old); }
    var c = newCoach(s, club, rnd, {n: you.n, age: you.age});
    c.since = s.year; c.you = true;
    s.rbCoaches[club] = c;
    return c;
  }
  var api = {DEFAULTS: DEFAULTS, prospect: prospect, classOf: classOf, cpuEarlyEntry: cpuEarlyEntry, scoutKey: scoutKey, scouting: scouting, scout: scout, reportsLeft: reportsLeft, shortlist: shortlist, toggleShortlist: toggleShortlist, weeksDue: weeksDue,
    alumni: alumni, draftLog: draftLog, overall: overall,
    formerPlayers: formerPlayers, eligibleClass: eligibleClass,
    seedCoaches: seedCoaches, closeSeason: closeSeason, hire: hire, fillHeld: fillHeld, takeJob: takeJob, seat: seat, leaveJob: leaveJob, startAt: startAt, strength: strength};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (root) root.RBC27ProLeagueCore = api;
})(typeof window === 'undefined' ? null : window);
