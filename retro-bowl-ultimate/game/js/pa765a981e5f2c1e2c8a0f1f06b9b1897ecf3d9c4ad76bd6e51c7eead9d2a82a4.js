/* RBC27 recruiting engine: one prospect pool per season, shared by you and
 * every CPU school in your division, resolved week by week and finished with
 * offer rounds and Signing Day.
 *
 * Plain code: no GameMaker calls, no DOM, no Math.random (a seeded stream
 * per season and week), so it runs the same in the browser, in Node tests
 * (tests/recruit-core.test.cjs) and later on a server for online dynasty.
 * recruit-bridge.js feeds it schools from the game and writes the signed
 * classes back; recruit-screen.js draws it.
 *
 * Data:
 *   school  {uid, name, prestige 20-100, success 0-1, state 'OH', open
 *            (spots for this class), walkOnOpen (optional user walk-on limit),
 *            needs {POS: open starting slots},
 *            stability 0-1, atmosphere 0-1, budget (hours this season)}
 *   pool    {v, year, seed, week, stage, user, prospects, rounds}
 *   prospect{id, pos, stars, bars [spd str skl stm], pots [same], dev 0-3,
 *            st (home state), prefs [a, b], name (seed), status 0 open /
 *            1 committed / 2 signed, to (school uid), user (your interest),
 *            suitors [[uid, interest] x up to 5], visit (week), board,
 *            cpuVisit [uids of CPU schools that hosted him], booked [[uid,
 *            week] CPU visits set for a coming home game], scout (what you
 *            know of his potential: 0 nothing, 1 a range, 2 exact)}
 *   pool.user.visits [ids you invited], pool.user.visitWk {id: the home
 *            week you booked; missing = your next home game}
 */
(function (root) {
  'use strict';

  var VERSION = 1;
  // Positions, in roster order (roster-overhaul.js slots).
  var POS = ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'OLB', 'MLB', 'DB', 'S', 'K', 'P'];
  // What a prospect can care about. Two are shown on his card; those count double.
  var PREFS = ['prestige', 'winning', 'playing', 'home', 'stability', 'atmosphere'];
  var PREF_LABEL = {prestige: 'PRESTIGE', winning: 'WINNING', playing: 'PLAYING TIME', home: 'CLOSE TO HOME',
    stability: 'COACH STABILITY', atmosphere: 'GAME DAY'};
  // Bars by star: [current lo, hi, potential lo, hi, strong lane lo, hi]
  // (the same table as roster-overhaul.js applyTalentBand).
  var BANDS = {1: [1, 3, 4, 6, 0, 0], 2: [2, 4, 6, 8, 4, 6], 3: [3, 5, 7, 9, 5, 7], 4: [4, 6, 8, 10, 6, 8], 5: [5, 8, 10, 10, 0, 0]};
  var DEV = [.58, .27, .12, .03]; // normal, impact, star, elite
  var STATES = {
    AL: [32.8, -86.8], AK: [64, -150], AZ: [34.3, -111.7], AR: [35, -92.4], CA: [37, -120], CO: [39, -105.5],
    CT: [41.6, -72.7], DE: [39, -75.5], FL: [28.5, -82], GA: [32.5, -83.4], HI: [21.3, -157.8], ID: [44, -114],
    IL: [40, -89], IN: [40, -86], IA: [42, -93.5], KS: [38.5, -98], KY: [37.8, -85.7], LA: [31, -92.3],
    ME: [45, -69], MD: [39, -76.7], MA: [42.3, -71.8], MI: [44.2, -85.5], MN: [46, -94.3], MS: [32.7, -89.7],
    MO: [38.5, -92.5], MT: [47, -110], NE: [41.5, -99.8], NV: [39.3, -116.5], NH: [43.7, -71.6], NJ: [40, -74.5],
    NM: [34.5, -106], NY: [42.8, -75], NC: [35.5, -79.9], ND: [47.5, -100], OH: [40.5, -82.8], OK: [35.5, -97.4],
    OR: [44, -120], PA: [41, -77.5], RI: [41.7, -71.5], SC: [33.8, -80.9], SD: [44.5, -100], TN: [35.8, -86],
    TX: [31, -99.2], UT: [39.3, -111.7], VT: [44, -72.7], VA: [37.5, -78.5], WA: [47.5, -120.5], WV: [38.6, -80.6],
    WI: [44.5, -89.5], WY: [43, -107.5], DC: [38.9, -77]
  };
  var STATE_CODES = Object.keys(STATES);

  // Every number a designer may want to turn (recruit-bridge.js exposes them
  // as debug knobs). Interest runs 0-100.
  var DEFAULTS = {
    poolScale: 1.3,      // prospects per open spot in the division
    poolCap: 1200,       // hard cap on tracked prospects (save size)
    suitors: 5,          // CPU schools tracked per prospect
    suitorWindow: .2,    // how far (share of the prestige ladder) suitors come from his level
    radarFloor: .35,     // your starting interest with prospects far above or below your level
    reachFloor: .5,      // your hours and visits count this much with prospects far above your level
    reachFall: 2,        // how fast that drops once he is past your level window
    starShare: [0, .17, .37, .24, .15, .07], // class star mix (1-5); keeps 4-5 star talent at Year 1 levels
    bidGain: 1.2,        // interest per hour spent in a week, raised to bidPow
    bidPow: .5,          // 0.5 = square root: the 20th hour on a player buys far less than the 5th
    taperAt: 50,         // interest gains slow from here and nearly stop near 100
    pull: 0,             // race: share of the field's mean gain each school loses (0 = off)
    cuts: null,          // his list narrowing, [[week, schools kept]] (null = off; CUTS below)
    visitGain: 12,       // a home visit after a win (half after a loss)
    pulseVisit: .5,      // extra share of a visit at a full-volume crowd
    winGain: 1.5, lossGain: -1, rankedGain: 1, rivalryGain: 1,
    visitWeek: 5,        // first week you can host visits
    visitsPerWeek: 3,
    visitCap: 5,         // official visits a prospect takes in all (every school), one a week
    book: 1,             // visits are booked ahead on a home game, only by his top schools (0 = old: invite for this week)
    visitTop: 3,         // with book: a school must be in his top this-many to invite him
    bookAhead: 4,        // with book: CPU schools book up to this many weeks ahead
    commitWeek: 6,       // first week prospects commit
    commitAt: 60, commitLead: 12, flipLead: 22,
    roundShare: .15,     // each offer round's hours (share of the season budget) after a weekly season
    roundShareOffseason: .5, // same, when the season had no weekly recruiting
    portalShare: .12,    // hours per portal week (share of the season budget), you and CPU alike
    portalAt: 55, portalLead: 10, // a portal player commits this warm with this lead (week 2: round 2 numbers)
    recruitingOffers: false,
    readyWeeks: 2,       // consecutive qualifying leads
    readyStrongLead: 12, // a clear lead can qualify in one update
    signAt: 50,          // Signing Day: an uncommitted prospect only picks a school this warm
    walkOnStars: 2,      // your empty spots on Signing Day fill with leftovers this good or worse
    round1At: 55, round1Lead: 10, round2At: 48, round2Lead: 5,
    seasonWeeks: 14,     // budget is released over this many weeks
    bankWeeks: 1,        // unspent weekly hours you can carry
    boardMax: 25,
    autoEffort: .85,     // auto recruiting spends this share of your hours (a bit below a CPU school)
    cap: 30              // total college roster, including reserves
  };
  // The recruiting race (recruit-bridge.js recruitingRace): what changes
  // when effort decides the race instead of a capped meter.
  //  - Hours keep paying: gains grow with hours^0.75, not the square root,
  //    so 40 hours on one player buy about 2.8x what 10 hours do (2x
  //    before), and the taper only starts at 80, so a school's hours still
  //    count past 50 interest.
  //  - Zero-sum weeks (pull 1): each week every school on a prospect's list
  //    loses the mean of what the others gained. Even effort leaves the race
  //    where it was; the school that outworks the field pulls ahead and the
  //    rest fall back. Before, every big program climbed to 99 on the same
  //    5-star and he could not pick (a commit needs a lead).
  //  - Reaching costs more: hours on a player above your level fall off
  //    faster (reachFall 4.5, floor .2), so a small school all-in on one
  //    3-star lands him about 1 in 4 and a 4-star about 1 in 7, and a
  //    spread of hours over many reaches lands almost none.
  //  - bidGain .82 keeps a CPU school's usual weekly gain on a target (about
  //    5 hours) where it was; radarFloor .4 starts you a little warmer with
  //    players outside your level window.
  // His list narrows (recruit-bridge.js recruitingRace): after week 8 he
  // keeps his top 5 schools, after week 12 his top 3 finalists. A school he
  // cut can't spend hours on him, host him or win him, so the race ends in
  // steps you can see (you learn you're out in week 8, not on Offer Day) and
  // the hours you had on him come back for someone else. If none of his
  // remaining schools has room left at the end, the cut ones count again.
  var CUTS = [[8, 5], [12, 3]];
  var RACE = {bidGain: .82, bidPow: .75, taperAt: 80, pull: 1, reachFloor: .2, reachFall: 4.5, radarFloor: .4, cuts: CUTS};

  // ---- Seeded random ------------------------------------------------------
  function hash(s) {
    var h = 2166136261; s = String(s);
    for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  }
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function roll(r, lo, hi) { return lo + Math.floor(r() * (hi - lo + 1)); }
  function pick(r, weights) {
    var total = 0, i;
    for (i = 0; i < weights.length; i++) total += weights[i];
    var u = r() * total;
    for (i = 0; i < weights.length; i++) { u -= weights[i]; if (u < 0) return i; }
    return weights.length - 1;
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function opts(o) { var out = {}, k; for (k in DEFAULTS) out[k] = DEFAULTS[k]; for (k in (o || {})) if (o[k] != null) out[k] = o[k]; return out; }

  // ---- What a school offers a prospect (each 0-1) -------------------------
  function km(a, b) {
    var A = STATES[a], B = STATES[b];
    if (!A || !B) return 1500;
    var dx = (A[1] - B[1]) * 85 * Math.cos((A[0] + B[0]) / 2 * Math.PI / 180), dy = (A[0] - B[0]) * 111;
    return Math.sqrt(dx * dx + dy * dy);
  }
  function factors(school, p) {
    return {
      prestige: clamp((school.prestige - 20) / 80, 0, 1),
      winning: clamp(school.success, 0, 1),
      playing: clamp((school.needs && school.needs[p.pos] || 0) > 0 ? 1 : .25, 0, 1),
      home: Math.exp(-km(school.state, p.st) / 700),
      stability: clamp(school.stability == null ? .5 : school.stability, 0, 1),
      atmosphere: clamp(school.atmosphere == null ? .5 : school.atmosphere, 0, 1)
    };
  }
  var WEIGHT = {prestige: .35, winning: .2, playing: .2, home: .15, stability: .05, atmosphere: .05};
  // How well a school matches what he wants, 0-1 (preferences count double;
  // better prospects lean harder on prestige).
  function fit(school, p) {
    var f = factors(school, p), sum = 0, wsum = 0;
    PREFS.forEach(function (k) {
      var w = WEIGHT[k] * (p.prefs.indexOf(k) >= 0 ? 2 : 1) * (k === 'prestige' ? .7 + .15 * p.stars : 1);
      sum += w * f[k]; wsum += w;
    });
    return sum / wsum;
  }
  function startInterest(school, p, r) { return clamp(12 + 50 * fit(school, p) + (r() - .5) * 16, 0, 100); }

  // Prospect quality 0-1 from stars and bars.
  function quality(p) { return (p.stars - 1 + (p.bars[0] + p.bars[1] + p.bars[2] + p.bars[3]) / 40) / 5; }
  // Where a quality sits in this year's high school class, 0 (weakest) to 1
  // (best). Level windows compare this with school prestige rank, so both
  // sides use the same scale: the top 3% of a class hears from the top 3% of
  // schools. (Raw quality put a 4-star at ~0.7, which left the top dozen
  // programs chasing only the few 5-stars and filling up with leftovers.)
  function levels(prospects) {
    return levelsOf(prospects.filter(function (p) { return p.kind !== 'T'; }).map(quality));
  }
  function levelsOf(list) {
    var sorted = list.slice().sort(function (a, b) { return a - b; });
    return function (q) {
      if (sorted.length < 2) return .5;
      var below = 0, same = 0;
      for (var i = 0; i < sorted.length; i++) { if (sorted[i] < q) below++; else if (sorted[i] === q) same++; }
      return clamp((below + same / 2) / sorted.length, 0, 1);
    };
  }
  // Level window: quality level q vs school prestige rank. His suitors are drawn
  // from schools near his level, leaning to the ones he likes best, so a
  // 3-star hears from mid programs, not only the top.
  // info (optional) gets lift: how far the drawn suitors' starting interest
  // sits above the average school in his window. The draw favors schools he
  // already likes, so lift is the head start being picked gives them.
  function suitorsFor(p, q, ranked, o, r, exclude, info) {
    ranked = ranked.filter(function (s) { return Number(s.uid) !== exclude; });
    var lo = Math.floor(clamp(q - o.suitorWindow, 0, 1) * ranked.length);
    var hi = Math.max(lo + o.suitors, Math.ceil(clamp(q + o.suitorWindow, 0, 1) * ranked.length));
    if (hi > ranked.length) { lo = Math.max(0, lo - (hi - ranked.length)); hi = ranked.length; }
    var window = ranked.slice(lo, hi).map(function (s) { return [s, startInterest(s, p, r)]; }), out = [];
    var all = window.reduce(function (a, x) { return a + x[1]; }, 0) / Math.max(1, window.length);
    while (out.length < o.suitors && window.length) {
      var at = pick(r, window.map(function (x) { return x[1] * x[1]; }));
      var got = window.splice(at, 1)[0];
      out.push([Number(got[0].uid), Math.round(got[1] * 10) / 10]);
    }
    if (info) info.lift = out.length ? Math.max(0, out.reduce(function (a, x) { return a + x[1]; }, 0) / out.length - all) : 0;
    return out.sort(function (x, y) { return y[1] - x[1]; });
  }
  // You are on every prospect's list without being drawn, so you get the
  // drawn suitors' head start (lift) too: you start where a CPU school at
  // your level starts, still by how well you fit him, fading outside his
  // level window as before.
  function radar(me, myRank, p, q, o, r, lift) {
    var off = Math.max(0, Math.abs(myRank - q) - o.suitorWindow);
    return Math.round(clamp(startInterest(me, p, r) + (Number(lift) || 0), 0, 100) * Math.max(o.radarFloor, 1 - off * 2.5) * 10) / 10;
  }
  // Reaching: your hours and visits count less with a prospect above your
  // level window, so a small school lands a blue-chip now and then, not
  // every year. As your prestige climbs, the same prospects come in range.
  function reachOf(pool, schools, o) {
    var me = schools[pool.user.uid];
    if (!me) return function () { return 1; };
    var list = Object.keys(schools).map(function (k) { return schools[k]; })
      .filter(function (sc) { return Number(sc.uid) !== pool.user.uid; });
    var myRank = list.filter(function (sc) { return sc.prestige < me.prestige; }).length / Math.max(1, list.length);
    var level = levels(pool.prospects);
    return function (p) {
      var off = Math.max(0, level(quality(p)) - myRank - o.suitorWindow);
      return Math.max(o.reachFloor, 1 - off * o.reachFall);
    };
  }

  // How a prospect feels about you, as a word instead of a number, so the
  // screens never show the commit line or the lead it takes. you = your
  // interest, lead = the best interest among schools with room (or null),
  // at = the commit line right now. LEANING = you lead and he is close.
  var MOODS = ['COLD', 'WARM', 'HOT', 'LEANING'];
  function mood(you, lead, at) {
    you = Number(you) || 0; at = Number(at) || 60;
    if (you < at * 0.4) return 'COLD';
    if (you < at * 0.65) return 'WARM';
    return you >= at * 0.85 && (lead == null || you >= lead) ? 'LEANING' : 'HOT';
  }
  // Reach as a word: how much your hours count with him.
  function reachWord(reach) { return reach >= 1 ? 'IN RANGE' : reach >= 0.6 ? 'STRETCH' : 'LONG SHOT'; }

  // ---- Pool -----------------------------------------------------------------
  // input: {seed, year, schools: [school], userUid, options}
  function generate(input) {
    var o = opts(input.options), r = rng(hash(input.seed + ':pool:' + input.year));
    var schools = input.schools.slice(), userUid = Number(input.userUid);
    var spots = schools.reduce(function (a, s) { return a + Math.max(0, s.open); }, 0);
    var size = Math.min(o.poolCap, Math.round(spots * o.poolScale));
    // Positions follow what the division needs; states follow where its schools are.
    var posWeight = POS.map(function (pos) {
      return schools.reduce(function (a, s) { return a + (s.needs && s.needs[pos] || 0); }, 0) + (pos === 'K' || pos === 'P' ? .5 : 3);
    });
    var stateWeight = STATE_CODES.map(function (c) {
      return schools.reduce(function (a, s) { return a + (s.state === c ? 1 : 0); }, 0) + .3 + (c === 'TX' || c === 'FL' || c === 'CA' || c === 'GA' ? 3 : 0);
    });
    // Schools sorted by prestige: a prospect's suitors come from schools near
    // his level (a 5-star hears from top programs, a 1-star from small ones).
    var ranked = schools.filter(function (s) { return Number(s.uid) !== userUid; })
      .sort(function (a, b) { return a.prestige - b.prestige; });
    var me = schools.filter(function (s) { return Number(s.uid) === userUid; })[0];
    var myRank = me ? ranked.filter(function (s) { return s.prestige < me.prestige; }).length / Math.max(1, ranked.length) : 0;
    var prospects = [];
    for (var i = 0; i < size; i++) {
      var stars = 1 + pick(r, o.starShare.slice(1));
      // One bar of a 2-4 star gets the stronger lane (roster-overhaul.js
      // applyTalentBand), so prospects look like the players they become.
      var b = BANDS[stars], bars = [], pots = [], lane = stars >= 2 && stars <= 4 ? roll(r, 0, 3) : -1;
      for (var k = 0; k < 4; k++) {
        var v = k === lane ? roll(r, b[4], b[5]) : roll(r, b[0], b[1]);
        bars.push(v); pots.push(stars === 5 ? 10 : Math.max(v, roll(r, b[2], b[3])));
      }
      var a = pick(r, [1, 1, 1, 1, 1, 1]), c = pick(r, [1, 1, 1, 1, 1, 1]);
      if (c === a) c = (a + 1 + roll(r, 0, 4)) % PREFS.length;
      prospects.push({id: i + 1, pos: POS[pick(r, posWeight)], stars: stars, bars: bars, pots: pots, dev: pick(r, DEV),
        st: STATE_CODES[pick(r, stateWeight)], prefs: [PREFS[a], PREFS[c]], name: hash(input.seed + ':n:' + input.year + ':' + i),
        status: 0, to: -1, user: 0, suitors: [], visit: 0, board: 0});
    }
    if (input.pickGem) prospects.forEach(function (p) {
      var roll = rng(hash(input.seed + ':gem:' + input.year + ':' + p.id));
      var gem = input.pickGem(p.pos, p.stars, roll(), roll());
      if (gem) p.gem = gem;
    });
    var level = levels(prospects);
    prospects.forEach(function (p) {
      var q = level(quality(p));
      var info = {};
      p.suitors = suitorsFor(p, q, ranked, o, r, -1, info);
      // You start on his radar the same way: full interest when your school
      // sits in his level window, fading the further you are from it.
      if (me) p.user = radar(me, myRank, p, q, o, r, info.lift);
    });
    return {v: VERSION, year: input.year, seed: input.seed, week: 0, stage: 'season', weekly: 0,
      user: {uid: userUid, spent: 0, bank: 0, alloc: {}, visits: []}, prospects: prospects, log: []};
  }

  // ---- Helpers ------------------------------------------------------------------
  function byUid(schools) { var m = {}; schools.forEach(function (s) { m[Number(s.uid)] = s; }); return m; }
  function interestOf(p, uid, userUid) {
    if (uid === userUid) return p.user;
    for (var i = 0; i < p.suitors.length; i++) if (p.suitors[i][0] === uid) return p.suitors[i][1];
    return 0;
  }
  // Interest gains slow down past taperAt (o.taperAt, 50 by default) and
  // nearly stop near 100, so the schools chasing a top player spread out
  // instead of all sitting at 100 (a tie no one can win, since a commit
  // needs a lead).
  function grown(cur, gain, at) {
    if (gain <= 0) return clamp(cur + gain, 0, 100);
    at = at == null ? DEFAULTS.taperAt : at;
    var room = clamp((100 - cur) / (100 - at), .08, 1);
    return clamp(cur + gain * room, 0, 99);
  }
  function addInterest(p, uid, userUid, gain, o) {
    var at = o ? o.taperAt : null;
    if (uid === userUid) { p.user = Math.round(grown(p.user, gain, at) * 10) / 10; return; }
    for (var i = 0; i < p.suitors.length; i++) if (p.suitors[i][0] === uid) {
      p.suitors[i][1] = Math.round(grown(p.suitors[i][1], gain, at) * 10) / 10; return;
    }
  }
  // The race (o.pull): where every school stood with each open prospect of
  // this kind before a week, portal week or offer round ...
  function snapshot(pool, kind) {
    var out = {};
    pool.prospects.forEach(function (p) {
      if (p.status >= 2 || !isKind(p, kind)) return;
      var m = {};
      m[pool.user.uid] = p.user;
      p.suitors.forEach(function (s) { m[s[0]] = s[1]; });
      out[p.id] = m;
    });
    return out;
  }
  // ... then each school loses pull x the mean of what the others on his
  // list gained since. Even effort leaves the race where it was; outworking
  // the field moves you up and the field down. Losses never go below 0.
  function compete(pool, before, o) {
    if (!o.pull) return;
    var me = pool.user.uid;
    pool.prospects.forEach(function (p) {
      var was = before[p.id];
      if (!was) return;
      var list = p.suitors.filter(function (s) { return !isOut(p, s[0]); }).map(function (s) { return [s[0], s[1]]; });
      if (p.from !== me && !isOut(p, me)) list.push([me, p.user]);
      var gains = list.map(function (x) { return Math.max(0, x[1] - (was[x[0]] || 0)); });
      var total = gains.reduce(function (a, g) { return a + g; }, 0), n = list.length;
      if (n < 2 || !total) return;
      list.forEach(function (x, i) {
        var drop = o.pull * (total - gains[i]) / (n - 1);
        if (!drop) return;
        var v = Math.round(clamp(x[1] - drop, 0, 100) * 10) / 10;
        if (x[0] === me) { p.user = v; return; }
        for (var k = 0; k < p.suitors.length; k++) if (p.suitors[k][0] === x[0]) p.suitors[k][1] = v;
      });
    });
  }
  // Leader and runner-up among the schools that still have room.
  function standings(p, userUid, room) {
    var list = p.suitors.map(function (s) { return [s[0], s[1]]; });
    list.push([userUid, p.user]);
    list = list.filter(function (s) { return room(s[0]) || p.to === s[0]; });
    // Schools he cut are out while one he kept still has room.
    var kept = list.filter(function (s) { return !isOut(p, s[0]); });
    if (kept.length) list = kept;
    list.sort(function (a, b) { return b[1] - a[1]; });
    return list;
  }
  // The board can show an open race even when every CPU suitor filled up.
  // A baseline interest score below the signing floor is not a user lead.
  function openLeader(p, userUid, room, floor) {
    var list = standings(p, userUid, room).filter(function (s) {
      return !isOut(p, s[0]) && s[0] !== p.from && s[1] > 0;
    });
    var best = list[0];
    if (best && (best[0] !== userUid || best[1] >= floor)) return best[0];
    return null;
  }

  function syncCuts(pool, o) {
    if (o.cuts) return pool;
    pool.prospects.forEach(function (p) {
      if (p.out) delete p.out;
      if (p.cut) { delete p.cut; delete p.cutWk; }
    });
    if (pool.last && pool.last.cuts && pool.last.cuts.length) pool.last.cuts = [];
    return pool;
  }

  // ---- His list narrowing (o.cuts) ------------------------------------------
  // p.out = [[uid, week]] schools he cut (you included); p.cut = how many he
  // kept at his last cut, p.cutWk = its week.
  function isOut(p, uid) {
    if (!p.out) return false;
    for (var i = 0; i < p.out.length; i++) if (p.out[i][0] === uid) return true;
    return false;
  }
  // A player whose kept schools have all filled their classes opens his list
  // again, so the schools he cut can still sign him.
  function reopenFull(pool, room) {
    pool.prospects.forEach(function (p) {
      if (p.status !== 0 || !p.out) return;
      var kept = p.suitors.filter(function (s) { return !isOut(p, s[0]); });
      if (!isOut(p, pool.user.uid) && p.user > 0 && room(pool.user.uid)) return;
      if (kept.some(function (s) { return room(s[0]); })) return;
      delete p.out; delete p.cut; delete p.cutWk;
    });
  }
  // After a cut week, every open high schooler keeps his top n schools by
  // interest and drops the rest.
  function cutLists(pool, o, week, report, room) {
    room = room || function () { return true; };
    var me = pool.user.uid;
    (o.cuts || []).forEach(function (c) {
      var at = c[0], keep = c[1];
      if (week < at) return;
      pool.prospects.forEach(function (p) {
        if (p.status !== 0 || p.kind === 'T' || (p.cut && p.cut <= keep)) return;
        // Schools with a full class are cut first.
        var list = p.suitors.filter(function (s) { return !isOut(p, s[0]) && room(s[0]); }).map(function (s) { return [s[0], s[1]]; });
        p.suitors.forEach(function (s) { if (!isOut(p, s[0]) && !room(s[0])) (p.out = p.out || []).push([s[0], week]); });
        // You're on his list once you've spent on him; a school he never heard
        // from isn't cut, it just starts far behind.
        if (!isOut(p, me) && p.user > 0 && room(me)) list.push([me, p.user]);
        list.sort(function (a, b) { return b[1] - a[1] || (a[0] === me ? -1 : b[0] === me ? 1 : 0); });
        var wasOut = isOut(p, me);
        var dropped = list.slice(keep);
        p.cut = keep; p.cutWk = week;
        dropped.forEach(function (x) { (p.out = p.out || []).push([x[0], week]); });
        // [id, kept, made it, hours you had on him if he cut you (they come back)]
        var out = isOut(p, me);
        if (report && !wasOut && p.board && p.user > 0 && room(me)) report.cuts.push([p.id, keep, out ? 0 : 1]);
      });
    });
  }
  // 'T' = transfer portal player, anything else a high school prospect.
  function isKind(p, kind) { return (kind || 'H') === (p.kind === 'T' ? 'T' : 'H'); }
  function p2(p) { return p.bars[0] + p.bars[1] + p.bars[2] + p.bars[3] + p.pots[0] + p.pots[1] + p.pots[2] + p.pots[3]; }
  function commitsBy(pool) {
    var c = {};
    pool.prospects.forEach(function (p) { if (p.status === 1 || p.status === 2) c[p.to] = (c[p.to] || 0) + 1; });
    return c;
  }
  // Hours you can spend this week: one share of the season budget plus what
  // you banked (up to bankWeeks shares).
  function weeklyHours(budget, o) { return Math.round(budget / o.seasonWeeks); }
  // Offer rounds: a fresh share of the season budget for you and for every
  // CPU school (a small top-up after a weekly season, half each round when
  // the season had no weekly recruiting).
  function roundShare(pool, o) {
    if (/^portal/.test(pool.stage)) return o.portalShare;
    return pool.weekly ? o.roundShare : o.roundShareOffseason;
  }
  function available(pool, budget, o) {
    if (pool.stage !== 'season') return Math.round(budget * roundShare(pool, o));
    return Math.max(0, Math.min(Math.round(budget - pool.user.spent), weeklyHours(budget, o) + pool.user.bank));
  }

  // CPU schools spread their weekly hours over the prospects they chase:
  // best value first (stars, an open starting spot, how close they are to
  // leading), as many as they still have spots for times two.
  function cpuEffort(pool, schools, o, hoursFor, room, kind, season) {
    var bySchool = {};
    pool.prospects.forEach(function (p) {
      if (p.status >= 2 || !isKind(p, kind) || (o.recruitingOffers && p.ready)) return;
      p.suitors.forEach(function (s, rank) {
        var sc = schools[s[0]];
        if (!sc || !room(s[0]) || isOut(p, s[0])) return;
        if (p.status === 1 && p.to !== s[0] && s[1] + o.flipLead < interestOf(p, p.to, pool.user.uid) + 5) return;
        var value = p.stars + (sc.needs && sc.needs[p.pos] > 0 ? 1.5 : 0) + (3 - rank) * .3 + s[1] / 50;
        (bySchool[s[0]] = bySchool[s[0]] || []).push({p: p, v: value});
      });
    });
    var commits = commitsBy(pool);
    Object.keys(bySchool).forEach(function (uid) {
      uid = Number(uid);
      var sc = schools[uid], list = bySchool[uid].sort(function (a, b) { return b.v - a.v; });
      var left = Math.max(0, sc.open - (commits[uid] || 0));
      var targets = list.slice(0, Math.max(2, left * 2));
      var hours = hoursFor(sc);
      if (!targets.length || hours <= 0) return;
      var each = hours / targets.length;
      targets.forEach(function (t) { addInterest(t.p, uid, pool.user.uid, o.bidGain * Math.pow(each, o.bidPow) * (.6 + .8 * fit(sc, t.p)), o); });
      if (!season) return;
      // In season CPU schools also play games and host visits, like you do:
      // their board moves by their expected result (from their record), and
      // from visitWeek they host their top targets every other week.
      var win = clamp(Number(sc.success) || 0, 0, 1);
      var swing = win * o.winGain + (1 - win) * o.lossGain;
      targets.forEach(function (t) { addInterest(t.p, uid, pool.user.uid, swing, o); });
      // A prospect takes one visit a week (yours first: you host before CPU
      // schools do) and visitCap visits in all.
      if (o.book) { bookCpu(pool, sc, targets, o, season); return; }
      if (season.week >= o.visitWeek && (season.week + uid) % 2 === 0) {
        targets.filter(function (t) {
          return (!t.p.cpuVisit || t.p.cpuVisit.indexOf(uid) < 0) && t.p.visit !== season.week && !season.visited[t.p.id] && visitsTaken(t.p) < o.visitCap;
        }).slice(0, o.visitsPerWeek).forEach(function (t) {
          season.visited[t.p.id] = 1;
          (t.p.cpuVisit = t.p.cpuVisit || []).push(uid);
          addInterest(t.p, uid, pool.user.uid, o.visitGain * (.5 + .5 * win) * (1 + o.pulseVisit * clamp(Number(sc.atmosphere) || .5, 0, 1) * .7), o);
        });
      }
    });
  }
  // ---- Booked visits (o.book) -------------------------------------------------
  // A visit is set ahead for one of the host's home games. A prospect takes
  // one visit a week, so whoever books a week first has it: wait, and a
  // rival may already have him that weekend. Only his top visitTop schools
  // can invite him (you and CPU schools alike), checked when the visit is
  // booked; a booked visit stands even if he cools on you before it.
  function homeWeeks(sc) {
    if (sc && Array.isArray(sc.homeWeeks)) return sc.homeWeeks;
    var out = []; // no schedule given (tests, sims): every other week
    for (var w = 1; w <= 16; w++) if ((w + Number(sc && sc.uid || 0)) % 2 === 0) out.push(w);
    return out;
  }
  function inTop(p, uid, userUid, o) {
    var list = race(p, userUid), at = -1;
    for (var i = 0; i < list.length; i++) if (list[i][0] === uid) { at = i; break; }
    return at >= 0 && at < o.visitTop;
  }
  function userWeek(pool, id) {
    var wk = pool.user.visitWk && pool.user.visitWk[id];
    return (pool.user.visits || []).indexOf(id) >= 0 ? (Number(wk) || 0) : -1;
  }
  // Who has his visit for a week: your uid, a CPU uid, or 0 (free).
  function bookedBy(pool, p, week) {
    if (userWeek(pool, p.id) === week || p.visit === week) return pool.user.uid;
    var b = (p.booked || []).filter(function (x) { return x[1] === week; })[0];
    return b ? b[0] : 0;
  }
  // Visits he has taken plus the ones booked (his visitCap counts both).
  function visitsPlanned(pool, p) {
    return visitsTaken(p) + (p.booked ? p.booked.length : 0) + (!p.visit && userWeek(pool, p.id) >= 0 ? 1 : 0);
  }
  // Can you book him for week (one of your home games, from week `now`)?
  // '' = yes, else why not: VISITED, TOP, CAP, TAKEN, FULL, WEEK.
  function visitLimit(o, week, processing) {
    return o.userVisitLimit ? o.userVisitLimit(o.visitsPerWeek, week, processing) : o.visitsPerWeek;
  }
  function canBook(pool, p, week, now, o, homes) {
    var me = pool.user.uid, mine = userWeek(pool, p.id);
    if (p.visit) return 'VISITED';
    if (p.status === 2 || p.kind === 'T') return 'CAP';
    if (isOut(p, me)) return 'CUT';
    if (week < Math.max(now, o.visitWeek) || (homes && homes.indexOf(week) < 0)) return 'WEEK';
    if (mine < 0 && !inTop(p, me, me, o)) return 'TOP';
    if (mine < 0 && visitsPlanned(pool, p) >= o.visitCap) return 'CAP';
    var by = bookedBy(pool, p, week);
    if (by && by !== me) return 'TAKEN';
    var n = (pool.user.visits || []).filter(function (id) { return id !== p.id && userWeek(pool, id) === week; }).length;
    return n >= visitLimit(o, week, false) ? 'FULL' : '';
  }
  // Book (or move) your visit; week 0 cancels it. Returns canBook's answer.
  function book(pool, p, week, now, o, homes) {
    var u = pool.user;
    u.visits = u.visits || []; u.visitWk = u.visitWk || {};
    if (!week) { u.visits = u.visits.filter(function (id) { return id !== p.id; }); delete u.visitWk[p.id]; return ''; }
    var why = canBook(pool, p, week, now, o, homes);
    if (why) return why;
    if (u.visits.indexOf(p.id) < 0) u.visits.push(p.id);
    u.visitWk[p.id] = week;
    if (o.extraVisitBooked && u.visits.filter(function (id) { return userWeek(pool, id) === week; }).length > o.visitsPerWeek)
      o.extraVisitBooked(week);
    return '';
  }
  // This week's booked CPU visits happen (after a CPU school's game; a
  // school that wins more puts on a better weekend).
  function cpuVisitsNow(pool, schools, o, week) {
    pool.prospects.forEach(function (p) {
      if (!p.booked || !p.booked.length) return;
      p.booked = p.booked.filter(function (b) {
        if (b[1] > week) return true;
        var sc = schools[b[0]];
        if (b[1] === week && sc && p.status < 2 && !isOut(p, b[0])) {
          var win = clamp(Number(sc.success) || 0, 0, 1);
          (p.cpuVisit = p.cpuVisit || []).push(b[0]);
          addInterest(p, b[0], pool.user.uid, o.visitGain * (.5 + .5 * win) * (1 + o.pulseVisit * clamp(Number(sc.atmosphere) || .5, 0, 1) * .7), o);
        }
        return false;
      });
      if (!p.booked.length) delete p.booked;
    });
  }
  // A CPU school books its best targets (where it is in his top schools) on
  // its next free home games, up to bookAhead weeks out, visitsPerWeek a game.
  function bookCpu(pool, sc, targets, o, season) {
    var uid = Number(sc.uid), now = season.week, homes = homeWeeks(sc).filter(function (w) {
      return w > now && w <= now + o.bookAhead && w >= o.visitWeek;
    });
    if (!homes.length) return;
    var load = season.load || (season.load = {}); // "uid:week" -> visitors booked
    if (!season.loaded) {
      season.loaded = 1;
      pool.prospects.forEach(function (p) { (p.booked || []).forEach(function (b) { load[b[0] + ':' + b[1]] = (load[b[0] + ':' + b[1]] || 0) + 1; }); });
    }
    targets.forEach(function (t) {
      var p = t.p;
      if (p.status >= 2 || (p.cpuVisit && p.cpuVisit.indexOf(uid) >= 0) || (p.booked || []).some(function (b) { return b[0] === uid; })) return;
      if (visitsPlanned(pool, p) >= o.visitCap || !inTop(p, uid, pool.user.uid, o)) return;
      for (var i = 0; i < homes.length; i++) {
        var w = homes[i], k = uid + ':' + w;
        if ((load[k] || 0) >= o.visitsPerWeek || bookedBy(pool, p, w)) continue;
        (p.booked = p.booked || []).push([uid, w]);
        load[k] = (load[k] || 0) + 1;
        return;
      }
    });
  }
  function decideCommits(pool, schools, o, at, lead, report, kind) {
    var userUid = pool.user.uid, commits = commitsBy(pool);
    function room(uid) { var s = schools[uid]; return !!s && (commits[uid] || 0) < s.open; }
    // Best prospects decide first.
    var order = pool.prospects.filter(function (p) { return p.status < 2 && isKind(p, kind); })
      .sort(function (a, b) { return b.stars - a.stars || b.id - a.id; });
    order.forEach(function (p) {
      if (o.recruitingOffers && p.ready) return;
      var list = standings(p, userUid, room);
      if (!list.length) return;
      var best = list[0], second = list[1] ? list[1][1] : 0;
      if (p.status === 0) {
        if (o.recruitingOffers && best[0] === userUid) return;
        if (best[1] >= at && best[1] - second >= lead && room(best[0])) {
          p.status = 1; p.to = best[0]; commits[best[0]] = (commits[best[0]] || 0) + 1;
          report.commits.push({id: p.id, to: best[0]});
        }
      } else if (p.status === 1 && best[0] !== p.to && best[1] - interestOf(p, p.to, userUid) >= o.flipLead && room(best[0])) {
        var from = p.to;
        commits[from]--; p.to = best[0]; commits[best[0]] = (commits[best[0]] || 0) + 1;
        report.flips.push({id: p.id, from: from, to: best[0]});
      }
    });
  }
  // Interest your hours buy before the taper: the hours raised to bidPow
  // (square root by default: the 20th hour on a player buys less than the
  // 5th), his fit with your school, and the reach cost for players above
  // your level.
  function bidFor(o, me, p, h, reach) {
    return o.bidGain * (o.userGain || 1) * Math.pow(Math.max(0, h), o.bidPow) * (.6 + .8 * (me ? fit(me, p) : .5)) * reach(p);
  }
  // What each of hours[] on p would add to your interest this week (after
  // the taper), for the screen's hours guide. Same formula applyUser uses.
  function preview(pool, input, p, hours) {
    var o = opts(input.options), schools = byUid(input.schools), me = schools[pool.user.uid], reach = reachOf(pool, schools, o);
    return hours.map(function (h) { return Math.round((grown(p.user, bidFor(o, me, p, h, reach), o.taperAt) - p.user) * 10) / 10; });
  }
  // Progress on your board: after each week, portal week or offer round,
  // [label, your interest, the leader's] for every board player. The screen
  // shows the change since last time (▲3), so two entries are enough.
  var TREND_MAX = 2;
  function noteTrend(pool, label) {
    pool.prospects.forEach(function (p) {
      if (!p.board || p.status >= 2) return;
      var lead = p.suitors.reduce(function (a, s) { return Math.max(a, s[1]); }, 0);
      (p.trend = p.trend || []).push([String(label), Math.round(p.user), Math.round(lead)]);
      if (p.trend.length > TREND_MAX) p.trend.shift();
    });
  }
  // Where every school stood with him before this week, portal week or
  // offer round (p.was = [[uid, interest]], you included), so the card can
  // show each bar's move since last time in green or red. Board players
  // only (everyone starts with some interest in you, so 'in touch' would be
  // the whole pool). A school missing from it is new to his list.
  function noteRace(pool) {
    var me = pool.user.uid;
    pool.prospects.forEach(function (p) {
      if (p.status >= 2 || !p.board) { delete p.was; return; }
      p.was = race(p, me).map(function (x) { return [x[0], x[1]]; });
    });
  }
  // His race as the card draws it: the top n schools by interest, each
  // [uid, now, change since last time (null = no earlier reading)].
  function race(p, userUid, n) {
    var list = p.suitors.filter(function (s) { return !isOut(p, s[0]); }).map(function (s) { return [s[0], s[1]]; });
    if (p.from !== userUid && p.user > 0 && !isOut(p, userUid)) list.push([userUid, p.user]);
    var was = {};
    (p.was || []).forEach(function (w) { was[w[0]] = w[1]; });
    return list.sort(function (a, b) { return b[1] - a[1]; }).slice(0, n || list.length).map(function (x) {
      return [x[0], x[1], p.was ? Math.round((x[1] - (was[x[0]] || 0)) * 10) / 10 : null];
    });
  }
  // Your place on his list (1 = his favourite school).
  function placeOf(p, userUid) {
    return 1 + p.suitors.filter(function (s) { return s[0] !== userUid && s[1] > p.user; }).length;
  }
  function visitsTaken(p) { return (p.visit ? 1 : 0) + (p.cpuVisit ? p.cpuVisit.length : 0); }
  function applyUser(pool, schools, o, can, report, kind, followUp) {
    var userUid = pool.user.uid, me = schools[userUid], spent = 0, reach = reachOf(pool, schools, o);
    var byId = {};
    pool.prospects.forEach(function (p) { if (isKind(p, kind) && p.from !== userUid) byId[p.id] = p; });
    Object.keys(pool.user.alloc || {}).forEach(function (id) {
      var p = byId[id], h = Math.max(0, Math.round(Number(pool.user.alloc[id]) || 0));
      if (!p || p.status >= 2 || (o.recruitingOffers && p.ready) || isOut(p, userUid) || !h || spent + h > can || !yoursToRecruit(o, p)) return;
      spent += h;
      var gain = bidFor(o, me, p, h, reach);
      if (followUp) gain = followUp(gain, p);
      addInterest(p, userUid, userUid, gain, o);
      p.scout = Math.max(p.scout || 0, 1);
      report.bids.push({id: p.id, hours: h, gain: Math.round(gain * 10) / 10});
    });
    pool.user.spent += spent;
    return {spent: spent, can: can};
  }

  // ---- One week of the season (after each of your games or byes) ---------
  // input: {week, schools, budget (yours, this season), game: {played, win,
  //         home, ranked, rivalry, pulse 0-1, simmed}, options}
  function week(pool, input) {
    var o = splitOptions(opts(input.options), input), schools = byUid(input.schools), userUid = pool.user.uid;
    syncCuts(pool, o);
    var report = {week: input.week, bids: [], visits: [], commits: [], flips: [], cuts: [], spent: 0};
    var budget = Number(input.budget) || 0;
    var r = rng(hash(pool.seed + ':wk:' + pool.year + ':' + input.week));
    noteRace(pool);
    var before = o.pull ? snapshot(pool, 'H') : null;
    // 1. Your hours (auto recruiting fills a week you left empty).
    if (input.auto) autoPlan(pool, input, 'H');
    var used = applyUser(pool, schools, o, available(pool, budget, o), report, undefined, input.coachFollowUp);
    report.spent = used.spent;
    pool.weekly = 1;
    pool.user.bank = Math.min(weeklyHours(budget, o) * o.bankWeeks, Math.max(0, used.can - used.spent));
    staffPlan(pool, input, 'H', o, schools, (Number(input.split && input.split.budget) || 0) / o.seasonWeeks, report);
    // 2. Visits: only at a home game, from visitWeek. The crowd helps; a
    // Quick-Simmed game counts as a quiet one.
    var g = input.game || {};
    var byId = {};
    pool.prospects.forEach(function (p) { byId[p.id] = p; });
    if (g.played && g.home && input.week >= o.visitWeek) {
      var reach = reachOf(pool, schools, o);
      (pool.user.visits || []).filter(function (id) {
        var wk = userWeek(pool, id);
        return !o.book || wk === 0 || wk === input.week; // booked for a later game: not yet
      }).slice(0, visitLimit(o, input.week, true)).forEach(function (id) {
        var p = byId[id];
        // A prospect you dropped from your board doesn't come for his visit.
        if (!p || !p.board || p.status === 2 || p.visit || isOut(p, userUid) || visitsTaken(p) >= o.visitCap || !yoursToRecruit(o, p)) return;
        var baseVisit = input.coachVisit ? input.coachVisit(o.visitGain, p) : o.visitGain;
        var gain = baseVisit * (g.win ? 1 : .5) * (1 + o.pulseVisit * clamp(g.simmed ? 0 : Number(g.pulse) || 0, 0, 1)) * reach(p);
        var before = placeOf(p, userUid);
        addInterest(p, userUid, userUid, gain, o);
        p.visit = input.week; p.scout = 2;
        // Where you sit on his list before and after (the screen says
        // "moved into his top 3", never the numbers).
        report.visits.push({id: p.id, gain: Math.round(gain * 10) / 10, from: before, to: placeOf(p, userUid), win: g.win ? 1 : 0});
      });
    }
    // 3. The result moves everyone on your board a little.
    if (g.played) {
      var swing = g.win ? o.winGain + (g.ranked ? o.rankedGain : 0) + (g.rivalry ? o.rivalryGain : 0) : g.tie ? 0 : o.lossGain;
      pool.prospects.forEach(function (p) { if ((p.board || p.staff) && p.status < 2) addInterest(p, userUid, userUid, swing, o); });
    }
    // 4. CPU schools (their visits booked for this week happen first).
    if (o.book) cpuVisitsNow(pool, schools, o, input.week);
    var commits = commitsBy(pool);
    cpuEffort(pool, schools, o, function (sc) { return (Number(sc.budget) || 0) / o.seasonWeeks; },
      function (uid) { var s = schools[uid]; return !!s && (commits[uid] || 0) < s.open; }, 'H', {week: input.week, visited: {}});
    if (before) compete(pool, before, o);
    // A little noise so ties break and races stay alive.
    pool.prospects.forEach(function (p) {
      if (p.status === 2) return;
      p.suitors.forEach(function (s) { s[1] = Math.round(clamp(s[1] + (r() - .5) * 1.5, 0, 100) * 10) / 10; });
    });
    // 5. His list narrows, then commits and flips.
    if (o.cuts) {
      var filled = commitsBy(pool), open = function (uid) { var s = schools[uid]; return !!s && (filled[uid] || 0) < s.open; };
      reopenFull(pool, open);
      cutLists(pool, o, input.week, report, open);
      var paid = new Map(report.bids.map(function (b) { return [b.id, b.hours]; }));
      var refund = 0;
      report.cuts.forEach(function (cut) {
        var hours = !cut[2] ? paid.get(cut[0]) || 0 : 0;
        if (!hours) return;
        cut[3] = hours;
        refund += hours;
        paid.delete(cut[0]);
      });
      pool.user.spent -= refund;
      pool.user.bank += refund;
      report.spent -= refund;
    }
    if (input.week >= o.commitWeek) {
      if (o.recruitingOffers) markReady(pool, schools, o, 'H', o.commitAt);
      decideCommits(pool, schools, o, o.commitAt, o.commitLead, report);
    }
    pool.week = input.week;
    noteTrend(pool, input.week);
    if (input.auto) { // auto plans hours each week afresh; booked visits stay
      pool.user.alloc = {};
      if (o.book) keepVisits(pool, o); else pool.user.visits = [];
    }
    else carryPlan(pool, budget, o);
    remember(pool, report);
    pool.log.push({w: input.week, c: report.commits.length, f: report.flips.length});
    if (pool.log.length > 30) pool.log.shift();
    return report;
  }

  // The latest week / portal week / offer round, kept in the save so the
  // screen's THIS WEEK list survives a reload.
  function remember(pool, report) {
    pool.last = {w: report.week != null ? report.week : report.portal != null ? 'P' + report.portal : 'R' + report.round,
      commits: report.commits.map(function (c) { return [c.id, c.to]; }),
      flips: report.flips.map(function (f) { return [f.id, f.from, f.to]; }),
      visits: (report.visits || []).map(function (v) { return [v.id, v.from || 0, v.to || 0, v.win ? 1 : 0]; }),
      cuts: (report.cuts || []).slice()};
  }
  // Keep only commitments of time that can still be spent this week.
  // A READY prospect's past bids bought his interest; only future plans end.
  function canCarryPlan(p, me, o) {
    return p && p.board && !(o.recruitingOffers && p.ready) && !isOut(p, me) &&
      (p.status === 0 || (p.status === 1 && p.to !== me));
  }
  function fitPlan(pool, left, o) {
    var alloc = pool.user.alloc || {}, ids = Object.keys(alloc);
    if (!ids.length) return;
    var byId = {}, keep = {}, me = pool.user.uid;
    pool.prospects.forEach(function (p) { byId[p.id] = p; });
    ids.forEach(function (id) {
      var h = Math.max(0, Math.round(Number(alloc[id]) || 0));
      if (!canCarryPlan(byId[id], me, o) || !h || left <= 0) return;
      h = Math.min(h, left); left -= h; keep[id] = h;
    });
    pool.user.alloc = keep;
  }
  function carryPlan(pool, budget, o) {
    fitPlan(pool, available(pool, budget, o), o);
    keepVisits(pool, o);
  }
  // Visits still to come stay set (an invite for "next home game" waits
  // through away games and byes); used, past or dropped ones go.
  function keepVisits(pool, o) {
    var byId = {}, me = pool.user.uid, wk = pool.user.visitWk || {};
    pool.prospects.forEach(function (p) { byId[p.id] = p; });
    pool.user.visits = (pool.user.visits || []).filter(function (id) {
      var p = byId[id], w = Number(wk[id]) || 0;
      return canCarryPlan(p, me, o) && !p.visit && (w ? w > pool.week : visitsTaken(p) < o.visitCap);
    });
    var keep = {};
    pool.user.visits.forEach(function (id) { if (wk[id]) keep[id] = wk[id]; });
    pool.user.visitWk = keep;
  }
  // The season is over: offer rounds have their own hours, so the weekly plan ends.
  function endSeason(pool) {
    if (pool.stage === 'season') pool.stage = 'offseason';
    pool.user.alloc = {}; pool.user.visits = []; pool.user.visitWk = {};
    pool.prospects.forEach(function (p) { delete p.booked; });
  }

  function markReady(pool, schools, o, kind, at) {
    var me = pool.user.uid, commits = commitsBy(pool);
    var room = function (uid) { return schools[uid] && (commits[uid] || 0) < schools[uid].open; };
    pool.prospects.forEach(function (p) {
      if (!isKind(p, kind) || p.status !== 0 || p.from === me || p.ready) return;
      var lead = p.user - p.suitors.reduce(function (best, s) {
        return room(s[0]) && !isOut(p, s[0]) ? Math.max(best, s[1]) : best;
      }, 0);
      var qualifies = p.board && room(me) && !isOut(p, me) && p.user >= at && lead >= o.round2Lead;
      p.leadWeeks = qualifies ? (p.leadWeeks || 0) + 1 : 0;
      if (qualifies && (p.leadWeeks >= o.readyWeeks || lead >= o.readyStrongLead)) p.ready = 1;
    });
  }

  function revisedFinalFloor(o) { return Math.min(o.signAt, o.round2At); }

  // Resolve the coach's offers in the order submitted. Both modes use the same
  // final interest floor and count all existing commitments against capacity.
  function resolveOffers(pool, o, plan, room, commits) {
    var me = pool.user.uid, picked = new Set(), floor = revisedFinalFloor(o);
    var list = pool.prospects.filter(function (p) {
      return p.status === 0 && p.from !== me;
    });
    var byId = new Map(list.map(function (p) { return [p.id, p]; }));
    var order = plan && Array.isArray(plan.ids) ? plan.ids : [];
    order.forEach(function (id) {
      var p = byId.get(id);
      if (!p || picked.has(id)) return;
      picked.add(id);
      var best = standings(p, me, room)[0];
      if (!room(me)) p.offerResult = 'full';
      else if (isOut(p, me) && best && best[0] !== me) p.offerResult = 'cut';
      else if (!p.ready && p.user < floor) p.offerResult = 'interest';
      else if (!p.ready && best && best[1] > p.user) {
        p.status = 1; p.to = best[0]; p.offerResult = 'outbid';
        commits[best[0]] = (commits[best[0]] || 0) + 1;
      } else {
        p.status = 1; p.to = me; p.offerResult = 'accepted';
        commits[me] = (commits[me] || 0) + 1;
      }
    });
    list.forEach(function (p) {
      if (p.board && !picked.has(p.id)) p.offerResult = 'nooffer';
    });
  }

  // ---- Offseason: two offer rounds, then Signing Day ---------------------
  // Your remaining budget goes where you put it; CPU schools spend a round's
  // share of theirs; prospects commit at a lower bar each round.
  function offerRound(pool, input, round) {
    var o = splitOptions(opts(input.options), input), schools = byUid(input.schools);
    var report = {round: round, bids: [], visits: [], commits: [], flips: [], spent: 0};
    syncCuts(pool, o);
    pool.stage = 'round' + round;
    noteRace(pool);
    var before = o.pull ? snapshot(pool, 'H') : null;
    if (input.auto) autoPlan(pool, input, 'H');
    var used = applyUser(pool, schools, o, available(pool, Number(input.budget) || 0, o), report);
    report.spent = used.spent;
    staffPlan(pool, input, 'H', o, schools, (Number(input.split && input.split.budget) || 0) * roundShare(pool, o), report);
    var commits = commitsBy(pool);
    cpuEffort(pool, schools, o, function (sc) { return (Number(sc.budget) || 0) * roundShare(pool, o); },
      function (uid) { var s = schools[uid]; return !!s && (commits[uid] || 0) < s.open; });
    if (before) compete(pool, before, o);
    decideCommits(pool, schools, o, round === 1 ? o.round1At : o.round2At, round === 1 ? o.round1Lead : o.round2Lead, report);
    noteTrend(pool, 'R' + round);
    // Round 1 offers carry into round 2 for players still in play; hours on
    // anyone who committed come back to you.
    if (round === 1 && !input.auto) carryPlan(pool, Number(input.budget) || 0, o); else pool.user.alloc = {};
    remember(pool, report);
    return report;
  }
  // Every committed prospect signs; open ones sign with the school they like
  // most that still has room; schools still short are listed (walk-ons).
  function signingDay(pool, input) {
    var o = splitOptions(opts(input.options), input), schools = byUid(input.schools), userUid = pool.user.uid, commits = commitsBy(pool);
    function room(uid) { var s = schools[uid]; return !!s && (commits[uid] || 0) < s.open; }
    syncCuts(pool, o);
    if (o.recruitingOffers) {
      // Your own players still deciding in the portal choose first. Shared
      // Offer Day keeps every transfer open until now, so your spot count
      // never included the players who leave: a READY transfer could be
      // turned away as "no spot left" and the spot he would have taken
      // opened anyway a moment later. Each one who leaves frees his spot
      // for your offers (the bridge writes his move before your class).
      var leaving = settleTransfers(pool, o, room, commits, null, userUid);
      if (leaving && schools[userUid]) {
        var mine = schools[userUid] = Object.assign({}, schools[userUid]);
        mine.open += leaving;
        if (mine.walkOnOpen != null) mine.walkOnOpen += leaving;
      }
    }
    if (o.cuts) reopenFull(pool, room);
    if (o.recruitingOffers) {
      resolveOffers(pool, o, staffOffers(pool, o, input, schools), room, commits);
      settleTransfers(pool, o, room, commits);
    }
    var order = pool.prospects.filter(function (p) { return p.status === 0 && isKind(p, 'H'); })
      .sort(function (a, b) { return b.stars - a.stars || b.id - a.id; });
    order.forEach(function (p) {
      var school = finalSchool(p, userUid, room, o);
      if (school == null) return;
      p.status = 1; p.to = school; commits[school] = (commits[school] || 0) + 1;
    });
    // Walk-ons can fill the active roster. Reserve spots are available
    // for players the coach recruits.
    var left = pool.prospects.filter(function (p) { return p.status === 0 && isKind(p, 'H'); });
    var userSchool = schools[userUid];
    var walkOnOpen = userSchool && (userSchool.walkOnOpen == null ? userSchool.open : userSchool.walkOnOpen);
    if (room(userUid)) {
      var eligible = left.filter(function (p) { return p.stars <= o.walkOnStars; })
        .sort(function (a, b) { return b.stars - a.stars || p2(b) - p2(a) || a.id - b.id; });
      var walk = rankAutoTargets(pool, userSchool, eligible, false).map(function (t) { return t.player; });
      while (room(userUid) && (commits[userUid] || 0) < walkOnOpen && walk.length) {
        var w = walk.shift();
        left.splice(left.indexOf(w), 1);
        w.status = 1; w.to = userUid; w.walkOn = 1; commits[userUid] = (commits[userUid] || 0) + 1;
      }
    }
    // CPU schools take turns, one player each, the school with the most empty
    // spots first (a seeded order breaks ties, reversed every pass), so no school wins the
    // leftovers by its place in the team list. Each takes the leftover it
    // wants most: interest, then a position it needs, then talent.
    var cpu = Object.keys(schools).map(Number).filter(function (uid) { return uid !== userUid; });
    var tie = {};
    cpu.forEach(function (uid) { tie[uid] = hash(pool.seed + ':left:' + pool.year + ':' + uid); });
    function want(p, uid) {
      var sc = schools[uid];
      return interestOf(p, uid, userUid) + (sc.needs && sc.needs[p.pos] > 0 ? 15 : 0) + p.stars * 3 + p2(p) / 20;
    }
    for (var pass = 0; left.length; pass++) {
      // Snake order: the tie-break flips every pass, like a draft.
      var turn = cpu.filter(room).sort(function (a, b) {
        return (schools[b].open - (commits[b] || 0)) - (schools[a].open - (commits[a] || 0)) || (pass % 2 ? tie[b] - tie[a] : tie[a] - tie[b]);
      });
      if (!turn.length) break;
      turn.forEach(function (uid) {
        if (!left.length || !room(uid)) return;
        var best = 0;
        for (var i = 1; i < left.length; i++) if (want(left[i], uid) > want(left[best], uid)) best = i;
        var p = left.splice(best, 1)[0];
        p.status = 1; p.to = uid; p.leftover = 1; commits[uid] = (commits[uid] || 0) + 1;
      });
    }
    var classes = {}, short = {};
    pool.prospects.forEach(function (p) {
      if (p.status !== 1) return;
      p.status = 2;
      (classes[p.to] = classes[p.to] || []).push(p);
    });
    Object.keys(schools).forEach(function (uid) {
      var n = (classes[uid] || []).length, need = Math.max(0, schools[uid].open - n);
      if (need) short[uid] = need;
    });
    pool.stage = 'signed';
    return {classes: classes, short: short};
  }

  // Class ranking points: the best signee counts fully and each next one a
  // little less (like the real class rankings), so a deeper class scores
  // higher and a walk-on or leftover can only add, never pull the score down.
  function classScore(list) {
    var stars = (list || []).map(function (p) { return Number(p.stars) || 0; }).sort(function (a, b) { return b - a; });
    var sum = 0;
    stars.forEach(function (s, i) { sum += s * Math.pow(.88, i); });
    return Math.round(sum * 10);
  }

  // ---- Transfer portal: two weeks before the offer rounds ------------------
  // entrants: [{pos, stars, bars, pots, dev, st, name, from (school uid),
  // age, ref (the player's id on his roster), prefs (optional)}]. They join the pool as kind
  // 'T'; their old school can't bid. Same hours, same interest, a shared
  // spot count with the high school class.
  function portalOpen(pool, input) {
    var o = opts(input.options), r = rng(hash(pool.seed + ':portal:' + pool.year));
    var schools = input.schools, userUid = pool.user.uid;
    var ranked = schools.filter(function (s) { return Number(s.uid) !== userUid; }).sort(function (a, b) { return a.prestige - b.prestige; });
    var me = schools.filter(function (s) { return Number(s.uid) === userUid; })[0];
    var myRank = me ? ranked.filter(function (s) { return s.prestige < me.prestige; }).length / Math.max(1, ranked.length) : 0;
    var next = pool.prospects.reduce(function (a, p) { return Math.max(a, p.id); }, 0) + 1;
    pool.prospects = pool.prospects.filter(function (p) { return p.kind !== 'T'; });
    // A transfer is measured against college players (input.league: [{stars,
    // bars}] of the division's rosters) when the caller has them: a starter
    // at an average school is an average college player, not a top high
    // schooler, so his suitors are schools at his level.
    var level = input.league && input.league.length > 20 ? levelsOf(input.league.map(quality)) : levels(pool.prospects);
    (input.entrants || []).forEach(function (e) {
      var p = {id: next++, kind: 'T', from: Number(e.from), age: Number(e.age) || 19, ref: String(e.ref || ''), pos: e.pos, stars: e.stars,
        bars: e.bars.slice(), pots: e.pots.slice(), dev: e.dev || 0, st: e.st || '', prefs: e.prefs || [PREFS[roll(r, 0, 5)], 'playing'],
        name: e.name || '', status: 0, to: -1, user: 0, suitors: [], visit: 0, board: 0, scout: Number(e.from) === userUid ? 2 : 1};
      if (e.gem) p.gem = e.gem;
      if (p.prefs[0] === p.prefs[1]) p.prefs[0] = 'prestige';
      var q = level(quality(p));
      var info = {};
      p.suitors = suitorsFor(p, q, ranked, o, r, p.from, info);
      if (me && p.from !== userUid) p.user = radar(me, myRank, p, q, o, r, info.lift);
      pool.prospects.push(p);
    });
    pool.stage = 'portal0';
    return pool.prospects.filter(function (p) { return p.kind === 'T'; }).length;
  }
  function finalSchool(p, userUid, room, o) {
    var floor = o.recruitingOffers ? revisedFinalFloor(o) : o.signAt;
    var best = standings(p, userUid, room).find(function (s) {
      return room(s[0]) && (!o.recruitingOffers || s[0] !== userUid) && s[1] >= floor;
    });
    return best ? best[0] : null;
  }

  // Revised portal targets wait for the mixed offer list to be processed.
  // Remaining players choose a CPU school with room or return to their roster.
  // from: only that school's players. Returns how many left their school.
  function settleTransfers(pool, o, room, commits, report, from) {
    var remaining = pool.prospects.filter(function (p) { return p.kind === 'T' && p.status === 0 && (from == null || p.from === from); });
    var left = 0;
    if (o.recruitingOffers) remaining.sort(function (a, b) { return b.stars - a.stars || b.id - a.id; });
    remaining.forEach(function (p) {
      var school = finalSchool(p, pool.user.uid, room, o);
      if (school == null) {
        p.status = 3; p.to = p.from;
        if (report) report.returned.push(p.id);
      } else {
        p.status = 1; p.to = school; commits[school] = (commits[school] || 0) + 1;
        if (school !== p.from) left++;
        if (report) report.commits.push({id: p.id, to: school});
      }
    });
    return left;
  }

  function portalWeek(pool, input, n) {
    var o = splitOptions(opts(input.options), input), schools = byUid(input.schools), userUid = pool.user.uid;
    var report = {portal: n, bids: [], visits: [], commits: [], flips: [], spent: 0, returned: []};
    pool.stage = 'portal' + n;
    noteRace(pool);
    var before = o.pull ? snapshot(pool, 'T') : null;
    if (input.auto) autoPlan(pool, input, 'T');
    var used = applyUser(pool, schools, o, available(pool, Number(input.budget) || 0, o), report, 'T');
    report.spent = used.spent;
    staffPlan(pool, input, 'T', o, schools, (Number(input.split && input.split.budget) || 0) * o.portalShare, report);
    var commits = commitsBy(pool);
    function room(uid) { var s = schools[uid]; return !!s && (commits[uid] || 0) < s.open; }
    cpuEffort(pool, schools, o, function (sc) { return (Number(sc.budget) || 0) * o.portalShare; }, room, 'T');
    if (before) compete(pool, before, o);
    if (o.recruitingOffers) {
      markReady(pool, schools, o, 'T', o.portalAt);
    } else {
      decideCommits(pool, schools, o, n === 1 ? o.portalAt : o.round2At, n === 1 ? o.portalLead : o.round2Lead, report, 'T');
    }
    if (n === 2) {
      if (!o.recruitingOffers) {
        commits = commitsBy(pool);
        settleTransfers(pool, o, room, commits, report);
      }
      pool.stage = o.recruitingOffers ? 'offerday' : 'round0';
    }
    noteTrend(pool, 'P' + n);
    // Week 1 bids carry into week 2 for transfers still in play.
    if (n === 1 && !input.auto) carryPlan(pool, Number(input.budget) || 0, o); else pool.user.alloc = {};
    remember(pool, report);
    return report;
  }

  // Start with open jobs, then one backup, then the best extra player at
  // each position. A signing or a READY target already on the board fills
  // a projected job before auto recruiting chases the next one.
  function rankAutoTargets(pool, school, candidates, includeReady) {
    var needs = Object.assign({}, school.needs), depth = Object.assign({}, school.depthNeeds);
    function cover(pos) {
      if (needs[pos] > 0) needs[pos]--;
      if (depth[pos] > 0) depth[pos]--;
    }
    pool.prospects.forEach(function (p) {
      if (((p.status === 1 || p.status === 2) && p.to === school.uid) ||
          (includeReady && p.status === 0 && p.ready)) cover(p.pos);
    });
    var starters = [], backups = [], extras = [], extraPositions = new Set();
    candidates.forEach(function (p) {
      if (needs[p.pos] > 0) {
        starters.push({player: p, weight: 3});
        cover(p.pos);
      } else if (p.pos !== 'K' && p.pos !== 'P') {
        if (depth[p.pos] > 0) {
          backups.push({player: p, weight: 2});
          cover(p.pos);
        } else if (!extraPositions.has(p.pos)) {
          extraPositions.add(p.pos);
          extras.push({player: p, weight: 1});
        }
      }
    });
    return starters.concat(backups, extras);
  }
  function autoOfferIds(pool, school, candidates) {
    return school ? rankAutoTargets(pool, school, candidates, false).map(function (t) { return t.player.id; }) : [];
  }

  // ---- Auto recruiting ---------------------------------------------------
  // Plays your board the way a CPU school plays its own: prospects in your
  // level window (no reaching), starters before depth; within a position
  // favor stars and interest, as many as you have open spots times two,
  // hours weighted toward starting jobs, and the best targets invited to visit. It spends
  // only autoEffort of your hours, so a coach who leaves it on keeps pace
  // with schools like his, a little behind. Fills only what you left empty:
  // hours you set this week, or visits you picked, are kept as they are.
  // Runs inside week / offerRound / portalWeek when input.auto is set.
  function autoPlan(pool, input, kind) {
    var o = splitOptions(opts(input.options), input), schools = byUid(input.schools), userUid = pool.user.uid, me = schools[userUid];
    if (!me) return {alloc: 0, visits: 0};
    var reach = reachOf(pool, schools, o), commits = commitsBy(pool);
    var left = Math.max(0, me.open - (commits[userUid] || 0));
    var list = pool.prospects.filter(function (p) {
      if (p.status >= 2 || (o.recruitingOffers && p.ready) || !isKind(p, kind) || p.from === userUid || isOut(p, userUid) || reach(p) < .95) return false;
      if (p.status === 1 && p.to === userUid) return false;
      if (!yoursToRecruit(o, p)) return false;
      // Committed elsewhere: only worth chasing when a flip is in sight.
      return p.status === 0 || p.user + o.flipLead >= interestOf(p, p.to, userUid) + 5;
    }).map(function (p) {
      return {p: p, v: p.stars + p.user / 50};
    }).sort(function (a, b) { return b.v - a.v || a.p.id - b.p.id; });
    var ranked = left ? rankAutoTargets(pool, me, list.map(function (t) { return t.p; }), o.recruitingOffers)
      .slice(0, Math.max(2, left * 2)) : [];
    var targets = ranked.map(function (t) { return t.player; });
    var out = {alloc: 0, visits: 0};
    targets.forEach(function (p) { p.board = 1; });
    pool.user.alloc = pool.user.alloc || {};
    if (!Object.keys(pool.user.alloc).length && targets.length) {
      var hours = Math.floor(available(pool, Number(input.budget) || 0, o) * o.autoEffort);
      var weight = ranked.reduce(function (n, t) { return n + t.weight; }, 0);
      ranked.forEach(function (t) {
        var bid = Math.ceil(hours * t.weight / weight);
        hours -= bid; weight -= t.weight;
        if (bid > 0) { pool.user.alloc[t.player.id] = bid; out.alloc++; }
      });
    }
    if (pool.stage === 'season' && o.book) {
      // Book each target you could invite on your next free home game.
      var now = Number(input.week) || pool.week + 1, homes = homeWeeks(me);
      targets.forEach(function (p) {
        if (userWeek(pool, p.id) >= 0) return;
        for (var i = 0; i < homes.length; i++) {
          if (homes[i] < now) continue;
          var why = book(pool, p, homes[i], now, o, homes);
          if (!why) { out.visits++; return; }
          if (why !== 'TAKEN' && why !== 'FULL' && why !== 'WEEK') return;
        }
      });
    } else if (pool.stage === 'season' && !(pool.user.visits || []).length) {
      pool.user.visits = targets.filter(function (p) { return !p.visit && visitsTaken(p) < o.visitCap; }).slice(0, o.visitsPerWeek)
        .map(function (p) { return p.id; });
      out.visits = pool.user.visits.length;
    }
    return out;
  }

  // ---- A coordinator's head coach (input.split) ---------------------------
  // As a coordinator you recruit your side of the ball (split.user: hours,
  // visits, offers) and your head coach recruits the rest (split.staff) with
  // his own hours (split.budget a season), the way auto recruiting plays a
  // board: open starting jobs first, prospects in reach, autoEffort of his
  // hours. He adds interest for your school and never touches your board,
  // your hours or your visits. Prospects he works carry p.staff for the week.
  function splitOptions(o, input) {
    if (input && input.split && input.split.user) o.userPos = input.split.user;
    return o;
  }
  function yoursToRecruit(o, p) { return !o.userPos || o.userPos.indexOf(p.pos) >= 0; }
  function staffTargets(pool, schools, o, kind, staff) {
    var userUid = pool.user.uid, me = schools[userUid], reach = reachOf(pool, schools, o), commits = commitsBy(pool);
    var left = me ? Math.max(0, me.open - (commits[userUid] || 0)) : 0;
    if (!left) return [];
    var list = pool.prospects.filter(function (p) {
      if (staff.indexOf(p.pos) < 0 || p.status >= 2 || (o.recruitingOffers && p.ready) || !isKind(p, kind) || p.from === userUid || isOut(p, userUid) || reach(p) < .95) return false;
      if (p.status === 1 && p.to === userUid) return false;
      return p.status === 0 || p.user + o.flipLead >= interestOf(p, p.to, userUid) + 5;
    }).sort(function (a, b) { return (b.stars + b.user / 50) - (a.stars + a.user / 50) || a.id - b.id; });
    return rankAutoTargets(pool, me, list, o.recruitingOffers).slice(0, Math.max(2, left));
  }
  function staffPlan(pool, input, kind, o, schools, hours, report) {
    var S = input.split;
    pool.prospects.forEach(function (p) { if (p.staff) delete p.staff; });
    if (!S || !S.staff || !(hours > 0)) return 0;
    var me = schools[pool.user.uid], reach = reachOf(pool, schools, o), ranked = staffTargets(pool, schools, o, kind, S.staff);
    var left = Math.floor(hours * o.autoEffort), weight = ranked.reduce(function (n, t) { return n + t.weight; }, 0);
    ranked.forEach(function (t) {
      var bid = Math.ceil(left * t.weight / weight);
      left -= bid; weight -= t.weight;
      if (bid <= 0) return;
      t.player.staff = 1;
      addInterest(t.player, pool.user.uid, pool.user.uid, bidFor(o, me, t.player, bid, reach), o);
      if (report) (report.staff = report.staff || []).push({id: t.player.id, hours: bid});
    });
    return ranked.length;
  }
  // Offer Day: your offers (your side only), then your head coach's.
  function staffOffers(pool, o, input, schools) {
    var plan = input.plan || {}, ids = (Array.isArray(plan.ids) ? plan.ids : []).filter(function (id) {
      var p = pool.prospects.filter(function (x) { return x.id === id; })[0];
      return p && yoursToRecruit(o, p);
    });
    var S = input.split;
    if (!S || !S.staff) return {ids: ids};
    var me = schools[pool.user.uid], floor = revisedFinalFloor(o);
    var cands = pool.prospects.filter(function (p) {
      return p.status === 0 && p.kind !== 'T' && S.staff.indexOf(p.pos) >= 0 && p.from !== pool.user.uid && (p.ready || p.user >= floor);
    }).sort(function (a, b) { return b.user - a.user || a.id - b.id; });
    return {ids: ids.concat(autoOfferIds(pool, me, cands))};
  }

  // ---- Save format: compact text, no quotes, ';', '#' or '=' (INI-safe) ----
  function encode(pool) {
    var head = ['v' + pool.v, pool.year, pool.seed, pool.week, pool.stage, pool.user.uid, Math.round(pool.user.spent), Math.round(pool.user.bank), pool.weekly ? 1 : 0].join(',');
    var alloc = Object.keys(pool.user.alloc || {}).map(function (id) { return id + ':' + pool.user.alloc[id]; }).join(' ');
    var visits = (pool.user.visits || []).map(function (id) { var w = pool.user.visitWk && pool.user.visitWk[id]; return w ? id + ':' + w : id; }).join(' ');
    var rows = pool.prospects.map(function (p) {
      var row = [p.id, POS.indexOf(p.pos), p.stars].concat(p.bars, p.pots, [p.dev, STATE_CODES.indexOf(p.st),
        PREFS.indexOf(p.prefs[0]), PREFS.indexOf(p.prefs[1]), String(p.name).replace(/[,|;#="]/g, ''), p.status, p.to, Math.round(p.user * 10), p.visit, p.board ? 1 : 0,
        p.suitors.map(function (s) { return s[0] + ':' + Math.round(s[1] * 10); }).join(' '),
        p.kind === 'T' ? 'T' : '', p.kind === 'T' ? p.from : '', p.kind === 'T' ? p.age : '', p.kind === 'T' ? String(p.ref).replace(/[,|;#=" ]/g, '') : '', (p.cpuVisit || []).join(' '), p.scout || 0,
        (p.trend || []).map(function (t) { return t.join(':'); }).join(' '),
        (p.was || []).map(function (w) { return w[0] + ':' + Math.round(w[1] * 10); }).join(' '),
        (p.booked || []).map(function (b) { return b.join(':'); }).join(' '),
        p.ready || '', p.leadWeeks || '', p.offerResult || '',
        (p.out || []).map(function (x) { return x.join(':'); }).join(' '), p.cut ? p.cut + ':' + p.cutWk : '',
        p.gem || '']);
      while (row.length > 22 && row[row.length - 1] === '') row.pop(); // empty tail fields read back as missing
      return row.join(',');
    });
    // Last report: one extra part starting 'W' (older builds skip any part
    // shorter than a prospect row).
    var L = pool.last, last = L ? ['W', String(L.w).replace(/[,|;#=" ]/g, ''),
      L.commits.map(function (c) { return c.join(':'); }).join(' '),
      L.flips.map(function (f) { return f.join(':'); }).join(' '),
      L.visits.map(function (v) { return v.join(':'); }).join(' '),
      (L.cuts || []).map(function (v) { return v.join(':'); }).join(' ')].join(',') : '';
    return [head, alloc, visits].concat(rows, last ? [last] : []).join('|');
  }
  function decode(text) {
    if (!text || typeof text !== 'string') return null;
    var parts = text.split('|'), head = parts[0].split(',');
    if (head[0] !== 'v' + VERSION) return null;
    var pool = {v: VERSION, year: +head[1], seed: +head[2], week: +head[3], stage: head[4],
      user: {uid: +head[5], spent: +head[6], bank: +head[7], alloc: {}, visits: []}, weekly: +head[8] || 0, prospects: [], log: []};
    (parts[1] || '').split(' ').forEach(function (a) { if (a) { var kv = a.split(':'); pool.user.alloc[kv[0]] = +kv[1]; } });
    pool.user.visitWk = {};
    (parts[2] || '').split(' ').forEach(function (v) {
      if (!v) return;
      var kv = v.split(':');
      pool.user.visits.push(+kv[0]);
      if (kv[1]) pool.user.visitWk[+kv[0]] = +kv[1];
    });
    for (var i = 3; i < parts.length; i++) {
      var f = parts[i].split(',');
      if (f[0] === 'W' && f.length >= 5) {
        var nums = function (t) { return (t || '').split(' ').filter(Boolean).map(function (x) { return x.split(':').map(Number); }); };
        pool.last = {w: /^\d+$/.test(f[1]) ? +f[1] : f[1], commits: nums(f[2]), flips: nums(f[3]), visits: nums(f[4]), cuts: nums(f[5])};
        continue;
      }
      if (f.length < 22) continue;
      pool.prospects.push({id: +f[0], pos: POS[+f[1]], stars: +f[2], bars: [+f[3], +f[4], +f[5], +f[6]], pots: [+f[7], +f[8], +f[9], +f[10]],
        dev: +f[11], st: STATE_CODES[+f[12]] || '', prefs: [PREFS[+f[13]], PREFS[+f[14]]], name: /^\d+$/.test(f[15]) ? +f[15] : f[15], status: +f[16], to: +f[17],
        user: +f[18] / 10, visit: +f[19], board: +f[20],
        suitors: (f[21] || '').split(' ').filter(Boolean).map(function (s) { var kv = s.split(':'); return [+kv[0], +kv[1] / 10]; })});
      var q = pool.prospects[pool.prospects.length - 1];
      if (f[22] === 'T') { q.kind = 'T'; q.from = +f[23]; q.age = +f[24]; q.ref = f[25] || ''; }
      if (f[26]) q.cpuVisit = f[26].split(' ').filter(Boolean).map(Number);
      if (+f[27]) q.scout = +f[27];
      if (f[28]) q.trend = f[28].split(' ').filter(Boolean).map(function (t) { var k = t.split(':'); return [k[0], +k[1], +k[2]]; });
      if (f[29]) q.was = f[29].split(' ').filter(Boolean).map(function (w) { var k = w.split(':'); return [+k[0], +k[1] / 10]; });
      if (f[30]) q.booked = f[30].split(' ').filter(Boolean).map(function (b) { var k = b.split(':'); return [+k[0], +k[1]]; });
      if (+f[31]) q.ready = +f[31];
      if (+f[32]) q.leadWeeks = +f[32];
      if (f[33]) q.offerResult = f[33];
      if (f[34]) q.out = f[34].split(' ').filter(Boolean).map(function (x) { var k = x.split(':'); return [+k[0], +k[1]]; });
      if (f[35]) { var cw = f[35].split(':'); q.cut = +cw[0]; q.cutWk = +cw[1]; }
      if (/^(rare|elite|generational)$/.test(f[36]) ||
          q.pos === 'QB' && /^(rare|elite|generational):(laser|escape)$/.test(f[36]) ||
          q.pos === 'WR' && /^(rare|elite|generational):hands$/.test(f[36]) ||
          q.pos === 'TE' && /^(rare|elite|generational):block$/.test(f[36])) q.gem = f[36];
    }
    return pool;
  }

  // What you know of his potential: null (not scouted), a [lo, hi] range per
  // bar after you spend hours on him, exact after a visit.
  function scouted(p, coordinatorReport) {
    var lvl = p.scout || 0;
    if (coordinatorReport || lvl >= 2) return p.pots.map(function (v) { return [v, v]; });
    if (lvl < 1) return null;
    var r = rng(hash('scout:' + p.id + ':' + p.name));
    return p.pots.map(function (v, i) {
      var lo = Math.max(p.bars[i], v - roll(r, 0, 2)), hi = Math.min(10, lo + 2);
      if (hi < v) hi = v;
      return [lo, hi];
    });
  }
  var api = {VERSION: VERSION, POS: POS, PREFS: PREFS, PREF_LABEL: PREF_LABEL, STATES: STATES, DEFAULTS: DEFAULTS, RACE: RACE,
    autoOfferIds: autoOfferIds,
    generate: generate, week: week, offerRound: offerRound, signingDay: signingDay, portalOpen: portalOpen, portalWeek: portalWeek, encode: encode, decode: decode,
    endSeason: endSeason, race: race, fit: fit, factors: factors, interestOf: interestOf, available: available, fitPlan: fitPlan, weeklyHours: weeklyHours, commitsBy: commitsBy,
    hash: hash, rng: rng, options: opts, yoursToRecruit: yoursToRecruit, staffPlan: staffPlan, reachOf: reachOf, scouted: scouted, autoPlan: autoPlan, preview: preview, visitsTaken: visitsTaken, visitsPlanned: visitsPlanned, canBook: canBook, book: book, bookedBy: bookedBy, userWeek: userWeek, inTop: inTop,
    revisedFinalFloor: revisedFinalFloor, openLeader: openLeader, syncCuts: syncCuts, snapshot: snapshot, isOut: isOut, cutLists: cutLists, CUTS: CUTS, compete: compete, MOODS: MOODS, mood: mood, reachWord: reachWord, classScore: classScore, placeOf: placeOf};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.RBC27RecruitCore = api;
})(typeof window !== 'undefined' ? window : null);
