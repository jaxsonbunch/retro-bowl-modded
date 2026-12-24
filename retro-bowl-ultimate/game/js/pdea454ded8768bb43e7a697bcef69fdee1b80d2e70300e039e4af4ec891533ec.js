/* RBC27 dynasty: CPU head coaches and a yearly coaching carousel.
 *
 *   cpuCoaches (on)   Every CPU school gets a hidden head coach quality
 *                     (average 0, most between -1.5 and +1.5). A good coach
 *                     pulls a bit more on the recruiting board, develops
 *                     players a bit faster and adds a small game-day edge.
 *                     After each season, coaches who badly underperform get
 *                     fired, some long-time coaches retire, and openings go
 *                     to coaches who have been winning above their roster at
 *                     smaller schools. The news feed reports the notable hires.
 *
 * Quality is never shown. Schools only see results against roster strength,
 * so a hire can be a miss. Load after dynasty-balance.js.
 *
 *   namedCoaches  Every CPU head coach is a
 *                     person with a name, age, record, national titles and
 *                     a school history, who keeps them when the carousel
 *                     moves him. Fired and retired coaches stay on file for
 *                     10 years. The carousel's rules and the quality numbers
 *                     are unchanged: this only puts faces on the same moves.
 *                     RBC27Coaches.person(t) / .people(m) read them.
 *
 *   realCoaches (debug toggle, on; needs namedCoaches on)  The named
 *                     coaches a dynasty starts with are the real ones: each
 *                     school's 2026 head coach with his age, years at the
 *                     school, career record and national titles, and his
 *                     offensive and defensive coordinators (data file
 *                     dynasty/real-coaches-data.js, rebuilt by
 *                     tools/real-coaches.cjs). Your own starting OC and DC
 *                     are your school's real ones, and a new job brings that
 *                     school's staff. Vacant jobs and schools without data
 *                     get generated names. Every later move is the carousel's.
 *                     RBC27Coaches.staff(t) reads a CPU school's coordinators.
 *
 *   realCoachRatings (debug toggle, on by default; needs realCoaches on)
 *                     Those real head coaches are rated by their real
 *                     records (win share, wins above their game roster,
 *                     national titles) instead of a random draw, from the
 *                     first season on, and start with a reputation from
 *                     their record at their school. Ratings stay hidden and
 *                     keep the random draw's spread. See rate().
 *
 *   coachExits (debug toggle, on by default; needs namedCoaches on)  Coaches
 *                     retire by age instead of by years at one school
 *                     (EXIT.retire), winning coaches at bigger programs
 *                     sometimes leave for the NFL (EXIT.nfl), and a school
 *                     that can't land a hot coach sometimes rehires a coach
 *                     who was fired from a job at least as big (EXIT.rehire).
 *                     Firing rules are unchanged.
 *
 *   coordinatorJobs (debug toggle, on by default; needs namedCoaches on)
 *                     Your OC or DC who leaves after a poach or interview
 *                     card takes a real head coaching opening, sized to his
 *                     rating. CPU openings are often filled from coaching
 *                     staffs: a school whose coach moved up may promote his
 *                     coordinator, and others hire a coordinator from a
 *                     bigger winning program. Each such coach keeps his
 *                     mentor in `tree` (a person id, or 'you').
 *
 * Modifiers read here: coaches.nflHires (a simulated NFL league picks which
 * college coaches leave for the NFL, and may lend() coordinators off
 * college staffs; see nflHires), coaches.outsideHire (an opening goes to a
 * coach from outside college, e.g. an NFL coordinator), coaches.userTeam (false: a CPU coach runs your school,
 * so it joins the carousel), coaches.userLeft ('open' | 'stay' | 'clear' for
 * a school you left this season) and coaches.claimOpening (a truthy {text}
 * fills one opening before any hire). dynasty/coordinator-start.js uses all
 * three.
 */
(function (root) {
  'use strict';
  if (!root || root.__rbc27DynastyCoaches) return;
  root.__rbc27DynastyCoaches = true;

  // Per 1.0 of quality: board pull (prestige term is 0-.6), extra growth
  // (1 = normal), sim strength points (offense + defense scale, 2-20).
  var COACH = {pull: .035, dev: .075, edge: .3, fireBelow: -.12, retireAfter: 10};
  var CURVE = .4; // expected win share per strength point over the division median

  function on() { return true; } // permanent (debug off-switch retired)
  function get(t, k) { return root.ds_map_find_value(t, k); }
  function set(t, k, v) { root.ds_map_set(t, k, v); }
  function num(t, k, d) { var v = Number(get(t, k)); return Number.isFinite(v) ? v : d; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function gauss() { var u = 1 - Math.random(), v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function exists(t) { return !!(t && t !== -4 && root.ds_exists(t, 1)); }
  function name(t) { return String(get(t, 'name') || 'A school'); }
  function prestige(t) { return num(t, 'rb_nil_prestige', 50); }
  function division(m, t) { try { return Number(root.gml_Script_s_get_subdivision(m, m, t)) || 0; } catch (_) { return 0; } }

  function quality(t) {
    if (!root.ds_map_exists(t, 'rb_coach_q') && ratingsOn()) {
      var m = master();
      if (m && m.gmlteamlist) seedRatings(m, Number(m.gmlyear) || 1);
    }
    return clamp(num(t, 'rb_coach_q', 0), -2.5, 2.5);
  }
  function ensure(t, year) {
    if (root.ds_map_exists(t, 'rb_coach_q')) return;
    set(t, 'rb_coach_q', clamp(gauss(), -2.5, 2.5));
    set(t, 'rb_coach_rep', 0);
    since(t, year);
  }
  // The year the coach started. Coaches the dynasty began with get a made-up
  // start (0-6 years back) the first time anyone asks: the carousel at the
  // first season's end, or the hot seat list during it. Only the start is
  // set early; quality stays unset until the carousel, so asking never
  // changes a game.
  function since(t, year) {
    if (!root.ds_map_exists(t, 'rb_coach_since')) {
      var r = realAt(master(), t, year);
      set(t, 'rb_coach_since', r && r.hc ? year - Math.max(0, REAL.season - r.first) : year - Math.floor(Math.random() * 7));
    }
    return num(t, 'rb_coach_since', year);
  }
  // ---- Named coaches ----------
  // Kept in the save as one JSON string on the league's first team map (key
  // rb_coach_people), the way awards.js keeps rb_awards. Each school points
  // at its coach with rb_coach_id. Game effects still read rb_coach_q on the
  // school.
  //   person = {id, n: name, age, uid: school (0 = out of work), since,
  //             w, l, nat: national titles, hist: [[year, uid, w, l]],
  //             why: 'fired' | 'retired' and out: year, once out of work}
  var R27 = root.RBC27, PEOPLE = 'rb_coach_people', KEEP_OUT = 10;
  if (R27 && R27.feature) R27.feature({id: 'namedCoaches', area: 'dynasty', name: 'Named CPU coaches', default: true, online: 'off'});
  function namedOn() { try { return !!(R27 && R27.on && R27.on('namedCoaches')); } catch (_) { return false; } }
  // ---- Real coaches (debug toggle 'realCoaches', on; needs namedCoaches) --
  // The people file remembers the year it started (start) and which schools
  // already took their real coach (real), so real data only seeds the season
  // the named coaches begin, and never twice. Saves whose people file predates
  // this have no start and keep their generated coaches.
  var REAL = root.RBC27RealCoachesData && root.RBC27RealCoachesData.teams ? root.RBC27RealCoachesData : null;
  if (R27 && R27.knobs) R27.knobs('New features (test)', [{key: 'realCoaches', label: 'Named coaches are the real 2026 head coaches and coordinators', toggle: true, on: true}]);
  if (R27 && R27.feature) R27.feature({id: 'realCoaches', area: 'dynasty', name: 'Real coaches', default: true, online: 'off'});
  function realOn() { try { return !!REAL && namedOn() && !!R27.on('realCoaches'); } catch (_) { return false; } }
  function realData(t) { return REAL && exists(t) ? REAL.teams[Number(get(t, 'uid'))] || null : null; }
  // School t's real entry while the named coaches are in their first season.
  function realAt(m, t, year) {
    if (!realOn() || !m || !m.gmlteamlist || m.rbHS) return null;
    var p = loadPeople(m);
    return p.start === year ? realData(t) : null;
  }
  // [name, age] from a data pair; no birth year = a made-up age around mean.
  function realOne(x, mean) {
    var born = Number(x && x[1]) || 0;
    return [String(x[0]), born ? REAL.season - born : Math.round(clamp(mean + gauss() * 5, 30, 66))];
  }
  // ---- Real coach ratings (debug toggle 'realCoachRatings', on by default;
  // needs realCoaches) -----------------------------------------------------
  // The real head coaches a dynasty starts with get their hidden quality from
  // their real records instead of a random draw. Within each division:
  //   win   = win share over his longer record (career or at this school),
  //           shrunk RATE.shrink games toward the division's average real
  //           coach, so a coach with no record counts as average;
  //   over  = win share at THIS school above what coaches with his game
  //           roster win in real life (a games-weighted straight-line fit of
  //           real school records on roster strength across the division),
  //           shrunk the same way toward 0. A record from other schools says
  //           nothing about those rosters, so it only counts in win.
  //   score = RATE.win * z(win) + RATE.over * z(over) + RATE.title per
  //           national title;
  //   q     = z(score) mixed with RATE.noise of a random draw, so ratings keep
  //           the random draw's size (mean 0, sd 1) and only who sits where
  //           changes; clamped -2.5..2.5.
  // Reputation (what the firing rule reads) starts at half his over, within
  // +-RATE.rep, so a coach losing at his school starts nearer the hot seat
  // but nobody starts past the firing line. Seeded once, for every CPU school
  // at the same time, the first time any quality is read in the start year;
  // schools without a real head coach get the usual random draw then too.
  var RATE = {shrink: 24, win: .5, over: .5, title: .3, noise: .35, rep: .1};
  if (R27 && R27.knobs) R27.knobs('New features (test)', [{key: 'realCoachRatings', label: 'Real coaches are rated by their real records (needs real coaches)', toggle: true, on: true}]);
  if (R27 && R27.feature) R27.feature({id: 'realCoachRatings', area: 'dynasty', name: 'Real coach ratings', default: true, online: 'off'});
  function ratingsOn() { try { return !!R27.on('realCoachRatings') && realOn(); } catch (_) { return false; } }
  // Mean and spread of key k over list xs.
  function spread(xs, k) {
    var mean = xs.reduce(function (a, x) { return a + x[k]; }, 0) / xs.length;
    var v = xs.reduce(function (a, x) { return a + (x[k] - mean) * (x[k] - mean); }, 0) / xs.length;
    return {mean: mean, sd: Math.sqrt(v) || 1};
  }
  // Plain math, no game state. xs = [{d: division, s: roster strength,
  // r: real entry or null}]; sets x.q and x.rep on each x with a real head
  // coach. noise() gives a standard normal draw.
  function rate(xs, noise) {
    var byDiv = {};
    xs.forEach(function (x) { if (x.r && x.r.hc) (byDiv[x.d] = byDiv[x.d] || []).push(x); });
    Object.keys(byDiv).forEach(function (d) {
      var real = byDiv[d];
      real.forEach(function (x) {
        var r = x.r, w = Number(r.w) || 0, l = Number(r.l) || 0;
        x.sw = Number(r.sw) || 0; x.sg = x.sw + (Number(r.sl) || 0);
        if (x.sg > w + l) { w = x.sw; l = x.sg - x.sw; }
        x.g = w + l; x.wins = w;
      });
      // Real win share by roster strength: games-weighted line through the
      // school records (flat at the average when there are too few).
      var G = 0, W = 0, ms = 0, mp = 0, cov = 0, vs = 0;
      real.forEach(function (x) { G += x.g; W += x.wins; if (x.sg) { ms += x.s * x.sg; mp += x.sw; } });
      var sg = real.reduce(function (a, x) { return a + x.sg; }, 0), avg = G ? W / G : .5;
      ms = sg ? ms / sg : 0; mp = sg ? mp / sg : avg;
      real.forEach(function (x) { if (x.sg) { cov += x.sg * (x.s - ms) * (x.sw / x.sg - mp); vs += x.sg * (x.s - ms) * (x.s - ms); } });
      var slope = vs && real.length >= 8 ? cov / vs : 0;
      real.forEach(function (x) {
        var exp = clamp(mp + slope * (x.s - ms), .05, .95);
        x.win = (x.wins + RATE.shrink * avg) / (x.g + RATE.shrink);
        x.over = (x.sw + RATE.shrink * exp) / (x.sg + RATE.shrink) - exp;
        x.rep = clamp(x.over / 2, -RATE.rep, RATE.rep);
      });
      var win = spread(real, 'win'), over = spread(real, 'over');
      real.forEach(function (x) {
        x.score = RATE.win * (x.win - win.mean) / win.sd + RATE.over * (x.over - over.mean) / over.sd + RATE.title * (Number(x.r.nat) || 0);
      });
      var sc = spread(real, 'score'), keep = Math.sqrt(1 - RATE.noise * RATE.noise);
      real.forEach(function (x) { x.q = clamp(keep * (x.score - sc.mean) / sc.sd + RATE.noise * noise(), -2.5, 2.5); });
    });
    return xs;
  }
  // Seeds every CPU school's quality the first time any is read in the
  // start year (holder flag rb_coach_rated = that year, kept in the save).
  function seedRatings(m, year) {
    var h = holder(m);
    if (!h || num(h, 'rb_coach_rated', 0) === year || loadPeople(m).start !== year || m.rbHS) return;
    set(h, 'rb_coach_rated', year);
    var xs = [];
    for (var i = 0; i < root.ds_list_size(m.gmlteamlist); i++) {
      var t = root.ds_list_find_value(m.gmlteamlist, i), d = exists(t) ? division(m, t) : 0;
      if (d < 1 || yours(m, t)) continue;
      xs.push({t: t, d: d, s: strength(t), r: realData(t)});
    }
    rate(xs, gauss).forEach(function (x) {
      if (root.ds_map_exists(x.t, 'rb_coach_q')) return;
      if (x.q == null) { ensure(x.t, year); return; }
      set(x.t, 'rb_coach_q', x.q);
      set(x.t, 'rb_coach_rep', x.rep);
      since(x.t, year);
    });
  }
  // A CPU school's coordinators, kept in the people file as
  // P.st[uid] = {OC: [name, age], DC: [name, age]}; the real ones the first
  // season, generated after that. Ages ride along with the yearly birthday.
  function staffAt(P, m, t, year) {
    var uid = Number(get(t, 'uid')), st = (P.st = P.st || {})[uid];
    if (!st) {
      var r = P.start === year ? realData(t) : null;
      st = P.st[uid] = {};
      ['OC', 'DC'].forEach(function (role) {
        var list = r && r[role.toLowerCase()];
        st[role] = list && list.length ? realOne(list[0], 44) : [randomName(m), Math.round(clamp(42 + gauss() * 6, 30, 64))];
      });
    }
    return st;
  }
  // A coordinator leaves school t (promoted or hired away); a new one with a
  // generated name takes his place. Returns [name, age] of the one leaving.
  function takeCoordinator(P, m, t, role, year) {
    var st = staffAt(P, m, t, year), out = st[role];
    st[role] = [randomName(m), Math.round(clamp(38 + gauss() * 5, 28, 58))];
    return out;
  }
  // ---- Coach exits (debug toggle 'coachExits', on by default) -------------
  // retire: [from age, chance each offseason], highest age first.
  // nfl: a coach this good (rep), this big a school (prestige), in his
  //   second year or later and under maxAge, leaves at this chance.
  // rehire: chance a job with no hot coach takes a fired coach (age up to
  //   maxAge, out of work up to years) whose old school was at most `down`
  //   prestige below it.
  var EXIT = {retire: [[70, .5], [65, .25], [60, .1], [55, .04]],
    nfl: {rep: .15, prestige: 65, maxAge: 60, chance: .06},
    rehire: {chance: .25, maxAge: 63, years: 6, down: 5}};
  if (R27 && R27.knobs) R27.knobs('New features (test)', [{key: 'coachExits', label: 'CPU coaches retire by age, leave for the NFL, get rehired', toggle: true, on: true}]);
  if (R27 && R27.feature) R27.feature({id: 'coachExits', area: 'dynasty', name: 'CPU coach exits', default: true, online: 'off'});
  function exitsOn() { try { return namedOn() && !!R27.on('coachExits'); } catch (_) { return false; } }
  // ---- Coordinator jobs (debug toggle 'coordinatorJobs', on by default) ---
  // yours: your departing coordinator's best job is the biggest opening up
  //   to cap + per * rating (native rating 1-10).
  // promote: chance a school whose coach moved up promotes his coordinator.
  // staff: chance another opening hires a coordinator from a program at
  //   least `bigger` prestige above it with reputation `rep` or better.
  var COORD = {yours: {cap: 35, per: 6}, promote: .35, staff: {chance: .45, bigger: 10, rep: .05}};
  if (R27 && R27.knobs) R27.knobs('New features (test)', [{key: 'coordinatorJobs', label: 'Coordinators get head coaching jobs (yours and CPU)', toggle: true, on: true}]);
  if (R27 && R27.feature) R27.feature({id: 'coordinatorJobs', area: 'dynasty', name: 'Coordinator head coaching jobs', default: true, online: 'off'});
  function jobsOn() { try { return namedOn() && !!R27.on('coordinatorJobs'); } catch (_) { return false; } }
  // Called by the poach and interview cards when you let a coordinator go.
  // He is remembered until this season's carousel gives him a job.
  function coordinatorLeaves(m, coach) {
    m = m || master();
    if (!jobsOn() || !m || !m.gmlteamlist || !exists(coach)) return false;
    var P = loadPeople(m);
    P.bound = {n: (String(get(coach, 'fname') || '').trim() + ' ' + String(get(coach, 'lname') || '').trim()).trim() || randomName(m),
      role: Number(get(coach, 'position')) === 101 ? 'DC' : 'OC', rating: clamp(num(coach, 'rating', 5), 1, 10), year: Number(m.gmlyear) || 1};
    savePeople(m, P);
    return true;
  }
  function retireOdds(age) {
    for (var i = 0; i < EXIT.retire.length; i++) if (age >= EXIT.retire[i][0]) return EXIT.retire[i][1];
    return 0;
  }
  var cache = {raw: null, p: null};
  function holder(m) {
    var t = m && m.gmlteamlist && root.ds_list_size(m.gmlteamlist) ? root.ds_list_find_value(m.gmlteamlist, 0) : null;
    return exists(t) ? t : null;
  }
  function loadPeople(m) {
    var h = holder(m), raw = h ? get(h, PEOPLE) : null, p = null;
    if (typeof raw === 'string' && raw && raw === cache.raw && cache.p) return cache.p;
    if (typeof raw === 'string' && raw) { try { p = JSON.parse(raw); } catch (_) {} }
    if (!p || p.v !== 1 || !p.c) p = {v: 1, next: 1, c: {}, start: Number(m && m.gmlyear) || 1};
    cache = {raw: raw, p: p};
    return p;
  }
  function savePeople(m, p) {
    var h = holder(m);
    if (!h) return;
    var raw = JSON.stringify(p);
    set(h, PEOPLE, raw); cache = {raw: raw, p: p};
  }
  var SPARE = ['Mike Pruitt', 'Dan Holloway', 'Rick Barnes', 'Tom Keller', 'Joe Whitfield', 'Ray Dunn'];
  // Native first-name lists: true = Names_F1.txt (men's names, what the game
  // uses for players and coaches), false = Names_F0.txt (women's names).
  function randomName(m) {
    try {
      var f = String(root.gml_Script_s_get_random_first_name(m, m, true) || ''), l = String(root.gml_Script_s_get_random_last_name(m, m) || '');
      if (f && l) return f + ' ' + l;
    } catch (_) {}
    return SPARE[Math.floor(Math.random() * SPARE.length)];
  }
  function newPerson(p, m, uid, year, age) {
    var id = p.next++;
    p.c[id] = {id: id, n: randomName(m), age: age, uid: uid, since: year, w: 0, l: 0, nat: 0, hist: []};
    return p.c[id];
  }
  // The person coaching school t, made up the first time anyone asks. A coach
  // the dynasty began with is about 44 when he started there, plus his years.
  function personAt(p, m, t, year) {
    var uid = Number(get(t, 'uid')), id = num(t, 'rb_coach_id', 0), c = id ? p.c[id] : null;
    if (c && c.uid === uid) return c;
    var start = since(t, year), r = !(p.real || {})[uid] && p.start === year && realOn() && !m.rbHS ? realData(t) : null;
    if (r && r.hc) {
      var who = realOne(r.hc, 44 + Math.max(0, year - start));
      c = newPerson(p, m, uid, start, who[1]);
      c.n = who[0]; c.w = Number(r.w) || 0; c.l = Number(r.l) || 0; c.nat = Number(r.nat) || 0;
      (p.real = p.real || {})[uid] = 1;
      set(t, 'rb_coach_id', c.id);
      return c;
    }
    c = newPerson(p, m, uid, start, Math.round(clamp(44 + gauss() * 5, 34, 60)) + Math.max(0, year - start));
    set(t, 'rb_coach_id', c.id);
    return c;
  }
  function copy(c) { return c ? JSON.parse(JSON.stringify(c)) : null; }
  // Is school t coached by you right now (no CPU person there)?
  function yours(m, t) {
    var coached = root.RBC27 && root.RBC27.modifiers ? root.RBC27.modifiers('coaches.userTeam').apply(true, {master: m}) : true;
    return coached && Number(get(t, 'uid')) === Number(m.gmlmyteam_id);
  }
  function personOf(t) {
    var m = master();
    if (!namedOn() || !m || !m.gmlteamlist || !exists(t) || yours(m, t) || division(m, t) < 1) return null;
    var p = loadPeople(m), had = p.next, c = personAt(p, m, t, Number(m.gmlyear) || 1);
    if (p.next !== had) savePeople(m, p);
    return copy(c);
  }
  // A CPU school's coordinators: {OC: {n, age}, DC: {n, age}}, or null.
  function staffOf(t) {
    var m = master();
    if (!realOn() || !m || !m.gmlteamlist || !exists(t) || yours(m, t) || division(m, t) < 1) return null;
    var p = loadPeople(m), had = JSON.stringify(p.st && p.st[Number(get(t, 'uid'))] || null);
    var st = staffAt(p, m, t, Number(m.gmlyear) || 1);
    if (JSON.stringify(st) !== had) savePeople(m, p);
    return {OC: {n: st.OC[0], age: st.OC[1]}, DC: {n: st.DC[0], age: st.DC[1]}};
  }
  function peopleOf(m) {
    if (!namedOn() || !m || !m.gmlteamlist) return [];
    var p = loadPeople(m);
    return Object.keys(p.c).map(function (k) { return copy(p.c[k]); });
  }

  function curve(diff) { return 1 / (1 + Math.exp(-CURVE * diff)); }
  // Expected win share from roster strength against the division median,
  // and the reputation that season would leave (the carousel's own rule).
  function judge(list) {
    var byDiv = {};
    list.forEach(function (x) { (byDiv[x.d] = byDiv[x.d] || []).push(x); });
    Object.keys(byDiv).forEach(function (d) {
      var s = byDiv[d].map(function (x) { return x.s; }).sort(function (a, b) { return a - b; });
      var med = s[Math.floor(s.length / 2)];
      byDiv[d].forEach(function (x) {
        x.exp = curve(x.s - med);
        x.over = x.pct - x.exp;
        x.rep = .6 * num(x.t, 'rb_coach_rep', 0) + .4 * x.over;
      });
    });
    return list;
  }
  // Chance the carousel fires this coach (same rule as below, no dice).
  function fireOdds(x) {
    var a = x.tenure >= 3 && (x.rep < COACH.fireBelow || x.pct < .3) ? .6 : 0;
    var b = x.tenure >= 2 && x.pct < .2 ? .5 : 0;
    return 1 - (1 - a) * (1 - b);
  }
  // keep (optional) picks the players to count, e.g. only those who return.
  function strength(t, keep) {
    var r = typeof root.rb_dynasty_from_team === 'function' ? root.rb_dynasty_from_team(t) : null;
    if (Array.isArray(r) && r.length && typeof root.rb_dynasty_strength === 'function') {
      if (keep) r = r.filter(keep);
      return root.rb_dynasty_strength(r, 'offense') + root.rb_dynasty_strength(r, 'defense');
    }
    return num(t, 'offense', 5) + num(t, 'defense', 5);
  }

  // What any school (yours included) is expected to win, by the same curve
  // the carousel judges with. roster = its roster strength against the
  // division median. program = the same for the roster a school of its
  // prestige usually has (a straight-line fit of strength on prestige across
  // the division), so a program is also judged by what it should be.
  // Used by job-security.js for your own job. opts.keep, if given, counts
  // only the players it keeps at every school (job previews leave out the
  // seniors who graduate before the new coach's first season).
  function expect(m, team, opts) {
    var keep = opts && typeof opts.keep === 'function' ? opts.keep : null;
    if (!m || !m.gmlteamlist || !exists(team)) return null;
    var d = division(m, team);
    if (d < 1) return null;
    var xs = [], mine = null;
    for (var i = 0; i < root.ds_list_size(m.gmlteamlist); i++) {
      var t = root.ds_list_find_value(m.gmlteamlist, i);
      if (!exists(t) || division(m, t) !== d) continue;
      var x = {s: strength(t, keep), p: prestige(t)};
      xs.push(x);
      if (t === team) mine = x;
    }
    if (!mine || xs.length < 4) return null;
    var s = xs.map(function (x) { return x.s; }).sort(function (a, b) { return a - b; });
    var med = s[Math.floor(s.length / 2)], mp = 0, ms = 0, cov = 0, vp = 0;
    xs.forEach(function (x) { mp += x.p / xs.length; ms += x.s / xs.length; });
    xs.forEach(function (x) { cov += (x.p - mp) * (x.s - ms); vp += (x.p - mp) * (x.p - mp); });
    var usual = ms + (vp ? cov / vp : 0) * (mine.p - mp);
    return {roster: curve(mine.s - med), program: curve(usual - med), strength: mine.s, usual: usual, median: med};
  }
  // Every school's expected win share in one pass (expect()'s roster number,
  // without its program fit): {uid: share}. For season-end readers that need
  // the whole league at once, like Coach of the Year in awards.js.
  function expectAll(m) {
    var out = {};
    if (!m || !m.gmlteamlist) return out;
    var byDiv = {};
    for (var i = 0; i < root.ds_list_size(m.gmlteamlist); i++) {
      var t = root.ds_list_find_value(m.gmlteamlist, i);
      if (!exists(t)) continue;
      var d = division(m, t);
      if (d < 1) continue;
      (byDiv[d] = byDiv[d] || []).push({uid: Number(get(t, 'uid')), s: strength(t)});
    }
    Object.keys(byDiv).forEach(function (d) {
      var xs = byDiv[d];
      if (xs.length < 4) return;
      var s = xs.map(function (x) { return x.s; }).sort(function (a, b) { return a - b; });
      var med = s[Math.floor(s.length / 2)];
      xs.forEach(function (x) { out[x.uid] = curve(x.s - med); });
    });
    return out;
  }
  // An opening for a coach who was fired with nowhere to go: the CPU school
  // at or below maxLevel (coach-ladder levels) whose coach is judged worst,
  // fired now with the carousel honouring it at rollover. Returns the team.
  function forceOpening(m, maxLevel) {
    var year = Number(m.gmlyear) || 1, ladder = root.RBC27CoachLadder, pick = null;
    if (!ladder) return null;
    assess(m, year, liveStats, false).forEach(function (x) {
      if (ladder.level(x.t) > maxLevel || num(x.t, 'rb_coach_open', 0) === year) return;
      var score = ladder.level(x.t) * 10 - x.rep;
      if (!pick || score > pick.score) pick = {t: x.t, score: score};
    });
    if (!pick) return null;
    set(pick.t, 'rb_coach_open', year); set(pick.t, 'rb_coach_open_why', 'fired');
    return pick.t;
  }

  // Hooks read by dynasty-balance.js.
  root.RBC27Coaches = {
    config: COACH,
    pull: function (t) { return on() && exists(t) ? COACH.pull * quality(t) : 0; },
    devMult: function (t) { return on() && exists(t) ? Math.max(.5, 1 + COACH.dev * quality(t)) : 1; },
    edge: function (t) {
      var m = master();
      if (!on() || !exists(t) || (m && Number(get(t, 'uid')) === Number(m.gmlmyteam_id))) return 0;
      return COACH.edge * quality(t);
    },
    carousel: carousel,
    carouselReport: function (m) { return namedOn() && m && !m.rbHS ? loadPeople(m).carousel : null; },
    openings: function (m) { return openings(m || master()); },
    seats: seats,
    person: personOf,
    people: peopleOf,
    staff: staffOf,
    realOn: realOn,
    namedOn: namedOn,
    // Hidden quality, -2.5..2.5 (0 until set). cpu-brain.js reads it.
    quality: function (t) { return exists(t) ? quality(t) : 0; },
    rate: rate,
    expect: expect,
    expectAll: expectAll,
    coordinatorLeaves: coordinatorLeaves,
    forceOpening: forceOpening,
    log: []
  };
  // Hot seat during the season: every CPU coach's chance of being fired if
  // the season ended today, judged by the carousel's rule on this season's
  // record so far. records = {uid: {w, l}}. Heat (0-1) also rises as the
  // reputation nears the firing line, so the list fills in before anyone is
  // past it. Read-only apart from the start year (see since()).
  function seats(m, records) {
    if (!on() || !m || !m.gmlteamlist) return [];
    var year = Number(m.gmlyear) || 1, list = [];
    for (var i = 0; i < root.ds_list_size(m.gmlteamlist); i++) {
      var t = root.ds_list_find_value(m.gmlteamlist, i);
      if (!exists(t) || Number(get(t, 'uid')) === Number(m.gmlmyteam_id) || division(m, t) < 1) continue;
      var r = records && records[Number(get(t, 'uid'))], g = r ? r.w + r.l : 0;
      if (g < 2) continue;
      list.push({t: t, uid: Number(get(t, 'uid')), s: strength(t), pct: r.w / g, d: division(m, t), w: r.w, l: r.l});
    }
    var out = judge(list).map(function (x) {
      x.tenure = year - since(x.t, year) + 1;
      var odds = fireOdds(x);
      var near = x.tenure >= 3 ? clamp((COACH.fireBelow + .1 - x.rep) / .2, 0, .5) : 0;
      // How far past the line: a winless coach is hotter than a 3-7 one.
      var depth = clamp((COACH.fireBelow - x.rep) / .3 + (x.pct < .3 ? (.3 - x.pct) / .3 : 0), 0, 1);
      return {uid: x.uid, odds: odds, heat: Math.max(odds * (.7 + .3 * depth), near), tenure: x.tenure, w: x.w, l: x.l,
        expW: x.exp * (x.w + x.l), rep: x.rep};
    });
    // Your own seat, judged by job-security.js (when it is on).
    var mine = root.RBC27JobSecurity && root.RBC27JobSecurity.seat ? root.RBC27JobSecurity.seat(m, records) : null;
    if (mine) out.push(mine);
    return out;
  }
  function master() {
    try { return root.GetWithArray(root.YYASSET_REF(0x00000062))[0]; } catch (_) { return null; }
  }

  // Every CPU school with a season behind it: roster strength, win share,
  // reputation (results against roster strength) and tenure. stats(t) gives
  // {wins, games}; the carousel reads last season's saved record, the coach
  // jobs screen (coach-jobs.js) reads the live one before the season rolls.
  function assess(m, year, stats, store) {
    var teams = [];
    // Your school is skipped while you coach it. A career plays as a QB, so
    // career/career-coach.js answers false and your school joins the carousel.
    var coached = root.RBC27 ? root.RBC27.modifiers('coaches.userTeam').apply(true, {master: m}) : true;
    for (var i = 0; i < root.ds_list_size(m.gmlteamlist); i++) {
      var t = root.ds_list_find_value(m.gmlteamlist, i);
      if (!exists(t) || (coached && Number(get(t, 'uid')) === Number(m.gmlmyteam_id)) || division(m, t) < 1) continue;
      if (num(t, 'rb_coach_year', 0) === year) continue;
      quality(t); // real ratings seed every school at once (when on)
      ensure(t, year);
      var st = stats(t);
      if (!st || st.games < 2) continue;
      var x = {t: t, s: strength(t), pct: st.wins / st.games, d: division(m, t)};
      teams.push(x);
    }
    // Expected record from roster strength against the division median.
    judge(teams).forEach(function (x) {
      if (store) set(x.t, 'rb_coach_rep', x.rep);
      x.tenure = year - num(x.t, 'rb_coach_since', year) + 1;
    });
    return teams;
  }
  // Firings and retirements. rand() is Math.random in the carousel and a
  // per-school seeded number when the openings are decided early.
  // With coach exits on, age (the coach's, from the named list) decides
  // retirement, and a winner at a big program may leave for the NFL.
  // nfl: null, or the schools (uid -> true) whose coaches a simulated NFL
  // league hired this offseason (see nflHires); they replace the random
  // EXIT.nfl roll.
  function decide(x, rand, age, nfl) {
    var fire = (x.tenure >= 3 && (x.rep < COACH.fireBelow || x.pct < .3) && rand() < .6) ||
      (x.tenure >= 2 && x.pct < .2 && rand() < .5);
    if (fire) return 'fired';
    if (nfl && nfl[Number(get(x.t, 'uid'))]) return 'nfl';
    if (age == null) return x.tenure >= COACH.retireAfter && rand() < .12 ? 'retired' : '';
    if (rand() < retireOdds(age)) return 'retired';
    if (nfl) return '';
    var N = EXIT.nfl;
    return x.tenure >= 2 && x.rep >= N.rep && prestige(x.t) >= N.prestige && age < N.maxAge && rand() < N.chance ? 'nfl' : '';
  }
  // The deciding coach's age when coach exits are on, else null.
  function ageOf(P, m, x, year) { return P ? personAt(P, m, x.t, year).age : null; }
  // A simulated NFL (dynasty/pro-league.js, modifier 'coaches.nflHires')
  // can hire college head coaches. It gets every coach who meets EXIT.nfl
  // (good, at a big school, under maxAge) and answers with the uids of the
  // schools it took a coach from, or null when no NFL league runs (the
  // random EXIT.nfl roll stays). The league remembers its answer per
  // season, so the early openings and the carousel agree.
  function nflHires(P, m, teams, year) {
    if (!root.RBC27 || !root.RBC27.modifiers) return null;
    var N = EXIT.nfl, list = [];
    if (P) teams.forEach(function (x) {
      var c = personAt(P, m, x.t, year);
      if (x.tenure >= 2 && x.rep >= N.rep && prestige(x.t) >= N.prestige && c.age < N.maxAge)
        list.push({key: Number(get(x.t, 'uid')), uid: Number(get(x.t, 'uid')), pid: c.id, n: c.n, age: c.age,
          rep: x.rep, prestige: prestige(x.t), tenure: x.tenure, school: name(x.t)});
    });
    // lend(role) lets the NFL hire a coordinator off a winning big
    // program's staff ({n, age, from} or null; NFL coordinators,
    // dynasty/pro-staff.js). The school gets a new one.
    var lend = function (role) {
      if (!P || !realOn() && !jobsOn()) return null;
      var pool = teams.filter(function (x) { return prestige(x.t) >= 60 && x.rep > 0; });
      if (!pool.length) return null;
      var x = pool[Math.floor(Math.random() * pool.length)], c = takeCoordinator(P, m, x.t, role, year);
      P.dirty = true;
      return {n: c[0], age: c[1], from: name(x.t), uid: Number(get(x.t, 'uid'))};
    };
    var out = root.RBC27.modifiers('coaches.nflHires').apply(null, {master: m, year: year, candidates: list, lend: lend});
    if (!Array.isArray(out)) return null;
    var set = {};
    out.forEach(function (uid) { set[Number(uid)] = true; });
    return set;
  }
  function seeded(m, year, uid) {
    var a = (Number(m.gmlschedule_seed) || 1) ^ Math.imul(year, 2654435761) ^ Math.imul(uid + 1, 40503);
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function liveStats(t) {
    var w = num(t, 'wins', 0), l = num(t, 'losses', 0), d = num(t, 'ties', 0);
    return {wins: w + d / 2, games: w + l + d};
  }
  // Openings decided before the job step (coach jobs screen): the same
  // firing and retirement rules, on this season's live record, stamped on
  // each school (rb_coach_open = year, rb_coach_open_why) so the carousel
  // honours exactly these openings when the season rolls over.
  function openings(m) {
    var year = Number(m.gmlyear) || 1, out = [];
    var me = root.gml_Script_s_get_team_by_id(m, m, m.gmlmyteam_id);
    if (exists(me) && num(me, 'rb_jobs_year', 0) === year) {
      for (var i = 0; i < root.ds_list_size(m.gmlteamlist); i++) {
        var t = root.ds_list_find_value(m.gmlteamlist, i);
        if (exists(t) && num(t, 'rb_coach_open', 0) === year) out.push({t: t, why: String(get(t, 'rb_coach_open_why') || 'fired')});
      }
      return out;
    }
    var P = exitsOn() ? loadPeople(m) : null, had = P && P.next;
    var live = assess(m, year, liveStats, false), nfl = nflHires(P, m, live, year);
    live.forEach(function (x) {
      var why = decide(x, seeded(m, year, Number(get(x.t, 'uid')) || 0), ageOf(P, m, x, year), nfl);
      if (!why) return;
      set(x.t, 'rb_coach_open', year); set(x.t, 'rb_coach_open_why', why);
      out.push({t: x.t, why: why});
    });
    if (P && (P.next !== had || P.dirty)) { delete P.dirty; savePeople(m, P); }
    if (exists(me)) set(me, 'rb_jobs_year', year);
    return out;
  }

  // The best rehire for job: a coach fired from a school at most EXIT.rehire
  // .down prestige smaller, young enough and not out of work too long. Never
  // back to the school that fired him. Biggest old job first.
  function rehire(P, job, year) {
    var R = EXIT.rehire, uid = Number(get(job.t, 'uid')), best = null;
    Object.keys(P.c).forEach(function (k) {
      var c = P.c[k];
      if (c.uid || c.why !== 'fired' || c.age > R.maxAge || year - c.out > R.years || c.left === uid) return;
      if ((Number(c.pr) || 0) < prestige(job.t) - R.down) return;
      if (!best || c.pr > best.pr) best = c;
    });
    return best;
  }
  // An opening another rule fills from outside college, or null.
  function outsideHire(m, job, year) {
    if (!root.RBC27 || !root.RBC27.modifiers) return null;
    var x = root.RBC27.modifiers('coaches.outsideHire').apply(null, {master: m, t: job.t, prestige: prestige(job.t), year: year, why: job.why});
    return x && x.n ? x : null;
  }
  // A program that can lend a coordinator: COORD.staff.bigger prestige above
  // the job, winning above its roster, its own coach staying. Higher rep is
  // likelier, with some luck so one program doesn't supply every hire.
  function staffDonor(teams, job, open, moved) {
    var S = COORD.staff, best = null, top = -1e9;
    teams.forEach(function (c) {
      if (c === job || moved.has(c) || open.indexOf(c) >= 0 || c.rep < S.rep || prestige(c.t) < prestige(job.t) + S.bigger) return;
      var sc = c.rep + gauss() * .1;
      if (sc > top) { top = sc; best = c; }
    });
    return best;
  }
  function schoolName(m, uid) {
    for (var i = 0; uid && i < root.ds_list_size(m.gmlteamlist); i++) {
      var t = root.ds_list_find_value(m.gmlteamlist, i);
      if (exists(t) && Number(get(t, 'uid')) === uid) return name(t);
    }
    return '';
  }

  function carousel(m) {
    var year = Number(m.gmlyear) || 1;
    var teams = assess(m, year, function (t) {
      return num(t, 'rb_recruit_prev_year', 0) === year ?
        {wins: num(t, 'rb_recruit_prev_wins', 0), games: num(t, 'rb_recruit_prev_games', 0)} : null;
    }, true);
    // Openings: decided early by the coach jobs screen this season (plus the
    // school you just left), or rolled here.
    var early = teams.some(function (x) { return num(x.t, 'rb_coach_open', 0) === year || num(x.t, 'rb_user_left_year', 0) === year; });
    var open = [], P = namedOn() ? loadPeople(m) : null, X = P && exitsOn(), R = P && realOn();
    // A school you left normally opens. Another rule can say a CPU head coach
    // was there all along (you were his coordinator): 'stay' keeps him and
    // judges him as usual, 'clear' opens the job and sends him out too.
    var leftMode = {};
    teams.forEach(function (x) {
      if (num(x.t, 'rb_user_left_year', 0) !== year) return;
      var fired = num(x.t, 'rb_user_fired_year', 0) === year;
      leftMode[name(x.t)] = root.RBC27 ? root.RBC27.modifiers('coaches.userLeft').apply('open', {master: m, t: x.t, year: year, fired: fired}) : 'open';
    });
    function userLeft(x) { var k = leftMode[name(x.t)]; return k === 'open' || k === 'clear' ? k : ''; }
    var nfl = early ? null : nflHires(X ? P : null, m, teams.filter(function (x) { return !userLeft(x); }), year);
    teams.forEach(function (x) {
      if (userLeft(x)) {
        x.why = num(x.t, 'rb_user_fired_year', 0) === year ? 'fired' : 'left'; open.push(x); return;
      }
      var why = early ? (num(x.t, 'rb_coach_open', 0) === year ? String(get(x.t, 'rb_coach_open_why') || 'fired') : '') :
        decide(x, Math.random, X ? ageOf(P, m, x, year) : null, nfl);
      if (why) { x.why = why; open.push(x); }
    });
    // Named coaches: put this season on each coach's record, then send the
    // fired and retired ones out of work. Your old school had no CPU coach.
    var people = {};
    if (P) {
      teams.forEach(function (x) {
        if (userLeft(x) === 'open') return;
        var c = x.person = personAt(P, m, x.t, year);
        if (num(x.t, 'rb_recruit_prev_year', 0) !== year) return;
        var w = num(x.t, 'rb_recruit_prev_wins', 0), l = Math.max(0, num(x.t, 'rb_recruit_prev_games', 0) - w);
        c.w += w; c.l += l; c.nat += num(x.t, 'rb_recruit_prev_title', 0) ? 1 : 0;
        c.hist.push([year, c.uid, w, l]);
      });
      open.forEach(function (o) {
        if (!o.person) return;
        o.person.uid = 0; o.person.why = o.why === 'retired' || o.why === 'nfl' ? o.why : 'fired'; o.person.out = year;
        o.person.q = quality(o.t); o.person.pr = prestige(o.t); o.person.left = Number(get(o.t, 'uid'));
        people[name(o.t)] = o.person.n;
        set(o.t, 'rb_coach_id', 0);
      });
    }
    // Fill openings, best programs first. A hot coach at a smaller school
    // moves up and leaves an opening behind.
    var moved = new Set(), filled = new Set(), news = [], back, donor, ext, J = P && jobsOn(), yoursOut = null;
    function school(t, role) {
      return {level: 'college', id: Number(get(t, 'uid')), name: name(t), role: role};
    }
    function report(t, coach, text, from, note, priority) {
      news.push({p: priority ?? prestige(t), text: text,
        move: {name: coach, from: from, to: school(t, 'HC'), note: note}});
    }
    // Your coordinator takes the biggest opening his rating reaches (the
    // smallest one if none), before the CPU schools pick.
    var B = J && P.bound;
    if (B && B.year === year && open.length) {
      var cap = COORD.yours.cap + COORD.yours.per * B.rating, mine = null;
      open.slice().sort(function (a, b) { return prestige(b.t) - prestige(a.t); }).forEach(function (o) {
        if (!mine && prestige(o.t) <= cap) mine = o;
      });
      if (!mine) mine = open.reduce(function (a, b) { return prestige(a.t) <= prestige(b.t) ? a : b; });
      var me = root.gml_Script_s_get_team_by_id ? root.gml_Script_s_get_team_by_id(m, m, m.gmlmyteam_id) : null, mySchool = exists(me) ? name(me) : 'your school';
      var ex = newPerson(P, m, Number(get(mine.t, 'uid')), year + 1, Math.round(clamp(43 + gauss() * 4, 34, 56)));
      ex.n = B.n; ex.tree = 'you'; ex.role = B.role;
      set(mine.t, 'rb_coach_q', clamp((B.rating - 5) / 2.5 + gauss() * .4, -2.5, 2.5));
      set(mine.t, 'rb_coach_rep', 0); set(mine.t, 'rb_coach_id', ex.id); set(mine.t, 'rb_coach_since', year + 1);
      filled.add(mine);
      yoursOut = {school: name(mine.t), n: ex.n, role: B.role};
      report(mine.t, ex.n, name(mine.t) + ' hires ' + ex.n + ', ' + mySchool + "'s " + B.role + ', as head coach.',
        exists(me) ? school(me, B.role) : null, 'YOUR FORMER ' + B.role, 1000);
    }
    if (B && B.year <= year) delete P.bound;
    for (;;) {
      var job = null;
      open.forEach(function (o) { if (!filled.has(o) && (!job || prestige(o.t) > prestige(job.t))) job = o; });
      if (!job) break;
      filled.add(job);
      // Another rule can fill the job itself (coordinator-start.js promotes
      // you when your head coach goes): it returns {text} for the news.
      var claim = root.RBC27 ? root.RBC27.modifiers('coaches.claimOpening').apply(false, {master: m, t: job.t, year: year, why: job.why}) : false;
      if (claim) {
        set(job.t, 'rb_coach_rep', 0); set(job.t, 'rb_coach_id', 0); set(job.t, 'rb_coach_since', year + 1);
        if (claim.text) report(job.t, claim.n, claim.text, school(job.t, claim.role), 'YOUR PROMOTION', 1001);
        continue;
      }
      var best = null, bestScore = -1e9;
      teams.forEach(function (c) {
        if (c === job || moved.has(c) || open.indexOf(c) >= 0 || c.tenure < 2 || c.rep < .08) return;
        if (prestige(c.t) > prestige(job.t) - 8 || (!m.rbHS && (c.d < job.d || c.d > job.d + 1))) return;
        var sc = c.rep + gauss() * .05;
        if (sc > bestScore) { bestScore = sc; best = c; }
      });
      if (best && Math.random() < .7) {
        set(job.t, 'rb_coach_q', quality(best.t));
        set(job.t, 'rb_coach_rep', best.rep);
        moved.add(best); best.why = 'left'; open.push(best);
        if (P && best.person) {
          best.person.uid = Number(get(job.t, 'uid')); best.person.since = year + 1;
          set(job.t, 'rb_coach_id', best.person.id); set(best.t, 'rb_coach_id', 0);
          report(job.t, best.person.n, name(job.t) + ' hires ' + best.person.n + ' from ' + name(best.t) + '.', school(best.t, 'HC'));
        } else news.push({p: prestige(job.t), text: name(job.t) + ' hires ' + name(best.t) + "'s head coach."});
      } else if (X && (back = rehire(P, job, year)) && Math.random() < EXIT.rehire.chance) {
        // A fired coach gets another chance, with the same coaching ability.
        set(job.t, 'rb_coach_q', clamp(Number(back.q) || 0, -2.5, 2.5));
        set(job.t, 'rb_coach_rep', 0);
        var fromName = schoolName(m, back.left);
        back.uid = Number(get(job.t, 'uid')); back.since = year + 1;
        delete back.why; delete back.out;
        set(job.t, 'rb_coach_id', back.id);
        report(job.t, back.n, name(job.t) + ' hires ' + back.n + (fromName ? ', formerly of ' + fromName : '') + '.',
          fromName ? {level: 'college', id: back.left, name: fromName, role: 'HC'} : null);
      } else if (J && job.why === 'left' && job.person && Math.random() < COORD.promote) {
        // The coach moved up; his coordinator gets the job. Coaches from the
        // same tree resemble their mentor a little.
        var up = newPerson(P, m, Number(get(job.t, 'uid')), year + 1, Math.round(clamp(40 + gauss() * 4, 32, 52)));
        up.tree = job.person.id; up.role = Math.random() < .5 ? 'OC' : 'DC';
        if (R) { var mine2 = takeCoordinator(P, m, job.t, up.role, year); up.n = mine2[0]; up.age = mine2[1]; }
        set(job.t, 'rb_coach_q', clamp(quality(job.t) * .4 + gauss() * .8, -2.5, 2.5));
        set(job.t, 'rb_coach_rep', 0); set(job.t, 'rb_coach_id', up.id);
        if (!m.rbHS || prestige(job.t) >= 60)
          report(job.t, up.n, name(job.t) + ' promotes ' + up.role + ' ' + up.n + ' to head coach.', school(job.t, up.role));
      } else if (J && (donor = staffDonor(teams, job, open, moved)) && Math.random() < COORD.staff.chance) {
        // A coordinator from a bigger winning program.
        var dc = newPerson(P, m, Number(get(job.t, 'uid')), year + 1, Math.round(clamp(41 + gauss() * 4, 32, 54)));
        dc.tree = donor.person ? donor.person.id : 0; dc.role = Math.random() < .5 ? 'OC' : 'DC';
        if (R) { var lent = takeCoordinator(P, m, donor.t, dc.role, year); dc.n = lent[0]; dc.age = lent[1]; }
        set(job.t, 'rb_coach_q', clamp(gauss() * .9 + .25, -2.5, 2.5));
        set(job.t, 'rb_coach_rep', 0); set(job.t, 'rb_coach_id', dc.id);
        if (!m.rbHS || prestige(job.t) >= 60)
          report(job.t, dc.n, name(job.t) + ' hires ' + dc.n + ', ' + dc.role + ' at ' + name(donor.t) + '.', school(donor.t, dc.role));
      } else if (J && (ext = outsideHire(m, job, year))) {
        // A coach from outside college ('coaches.outsideHire': an NFL
        // coordinator, dynasty/pro-staff.js): {n, age, role, from}.
        var oh = newPerson(P, m, Number(get(job.t, 'uid')), year + 1, Math.round(clamp(Number(ext.age) || 45, 30, 66)));
        oh.n = String(ext.n || oh.n); oh.role = ext.role || ''; oh.from = ext.from || '';
        set(job.t, 'rb_coach_q', clamp(gauss() * .9 + .3, -2.5, 2.5));
        set(job.t, 'rb_coach_rep', 0); set(job.t, 'rb_coach_id', oh.id);
        report(job.t, oh.n, name(job.t) + ' hires ' + oh.n + (ext.from ? ', ' + ext.from + ',' : '') + ' as head coach.',
          ext.fromTeam || null, null, prestige(job.t) + 1);
      } else {
        set(job.t, 'rb_coach_q', clamp(gauss(), -2.5, 2.5));
        set(job.t, 'rb_coach_rep', 0);
        var hire = P ? newPerson(P, m, Number(get(job.t, 'uid')), year + 1, Math.round(clamp(41 + gauss() * 5, 32, 58))) : null;
        if (hire) set(job.t, 'rb_coach_id', hire.id);
        if (hire && (!m.rbHS || prestige(job.t) >= 70)) report(job.t, hire.n, name(job.t) + ' names ' + hire.n + ' head coach.');
        else if (prestige(job.t) >= 70) news.push({p: prestige(job.t), text: name(job.t) + ' names a new head coach.'});
      }
      set(job.t, 'rb_coach_since', year + 1);
    }
    teams.forEach(function (x) { set(x.t, 'rb_coach_year', year); });
    news.sort(function (a, b) { return b.p - a.p; });
    var gone = function (why) {
      return open.filter(function (o) { return o.why === why; })
        .sort(function (a, b) { return prestige(b.t) - prestige(a.t); }).map(function (o) { return name(o.t); });
    };
    var entry = {year: year, openings: open.length, hires: news.map(function (n) { return n.text; }),
      fired: gone('fired'), retired: gone('retired'), nfl: gone('nfl'), people: people, yours: yoursOut};
    // A year older for everyone on file; coaches out of work for 10 years leave it.
    if (P) {
      if (!m.rbHS) P.carousel = {year: year, moves: news.map(function (n) { return n.move; }).filter(Boolean)};
      Object.keys(P.c).forEach(function (k) {
        var c = P.c[k];
        if (!c.uid && c.out && c.out < year - KEEP_OUT) delete P.c[k]; else c.age++;
      });
      Object.keys(P.st || {}).forEach(function (u) { var st = P.st[u]; ['OC', 'DC'].forEach(function (r) { if (st[r]) st[r][1]++; }); });
      savePeople(m, P);
    }
    root.RBC27Coaches.log.push(entry); if (root.RBC27Coaches.log.length > 30) root.RBC27Coaches.log.shift();
    var headlines = news.slice(0, 2).map(function (n) { return n.text; });
    if (root.RBC27) headlines = root.RBC27.modifiers('coaches.carouselSummary').apply(headlines, {master: m, year: year});
    if (headlines.length) {
      try {
        root.gml_Script_s_add_news(m, m, 'COACHING CAROUSEL\n\n' + headlines.join('\n\n') +
          (news.length > 2 ? '\n\nMore college moves in League > NEWS.' : ''));
      } catch (_) {}
    }
    return entry;
  }

  // Your staff for a new dynasty (career/career-start.js 'setup.started',
  // once the school is set; the native list is made before you pick it) or
  // a new job (s_create_new_stafflist, owned here): the native coordinators keep their ratings and traits but take
  // the names and ages of the school's own OC and DC (the real ones in the
  // first season, else whoever the carousel left there). Coach mode only.
  function nameStaff(m) {
    if (!realOn() || !m || !m.gmlco_mode || m.gmlqb_mode || m.rbHS || !m.gmlstafflist) return;
    var t = root.gml_Script_s_get_team_by_id ? root.gml_Script_s_get_team_by_id(m, m, m.gmlmyteam_id) : null;
    if (!exists(t) || division(m, t) < 1) return;
    var P = loadPeople(m), st = staffAt(P, m, t, Number(m.gmlyear) || 1);
    savePeople(m, P);
    [[102, 'OC'], [101, 'DC']].forEach(function (x) {
      var s = root.gml_Script_s_get_staff(m, m, x[0]), who = st[x[1]];
      if (!exists(s) || !who) return;
      var parts = String(who[0]).split(' '), age = clamp(Number(who[1]) || 45, 28, 75);
      set(s, 'fname', parts.shift()); set(s, 'lname', parts.join(' ') || ' ');
      set(s, 'age', age);
      if (num(s, 'trait', 0) === 1 && age < 55) set(s, 'trait', 0); // native: that trait needs 55+
      // Face column 8 is drawn with a woman's first name; pick another face.
      for (var i = 0; i < 12 && num(s, 'face_x', 0) === 8; i++) {
        try { root.gml_Script_s_choose_face(m, m, s, m.gmlface_grid_C); } catch (_) { break; }
      }
    });
  }
  var startedList = R27 && R27.modifiers ? R27.modifiers('setup.started') : null;
  if (startedList && startedList.add) startedList.add('realCoachStaff', function (_, ctx) {
    try { nameStaff(ctx && ctx.master); } catch (e) { console.warn('[RBC27 coaches] staff names failed', e); }
  });
  if (R27 && R27.hook && typeof root.gml_Script_s_create_new_stafflist === 'function') {
    R27.hook('s_create_new_stafflist', 'dynasty/dynasty-coaches', function (native) {
      return function () {
        var result = native.apply(this, arguments);
        try { nameStaff(master()); } catch (e) { console.warn('[RBC27 coaches] staff names failed', e); }
        return result;
      };
    });
  }

  // Runs once per season, right after the season's prestige update.
  var previousPrestige = root.rb_nil_update_prestige_after_season;
  if (typeof previousPrestige === 'function') {
    root.rb_nil_update_prestige_after_season = function (m) {
      var result = previousPrestige.apply(this, arguments);
      if (on() && m && m.gmlco_mode && m.gmlteamlist) {
        try { carousel(m); } catch (e) { console.warn('[RBC27 coaches] carousel failed', e); }
      }
      return result;
    };
  }
})(typeof window !== 'undefined' ? window : null);
