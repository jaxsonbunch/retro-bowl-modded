/*
 * RBC27 career feed: plain rules (no GameMaker calls) for the weekly
 * stakes and THE FEED. career-hub.js reads the game and hands this file
 * plain values; tests/career-feed.test.cjs runs it in node.
 *
 * Stakes (shown on the hub's THIS WEEK panel):
 *   goal(ctx, rnd)        -> {id, label, n}: the coach's one ask for the week
 *   goalMet(goal, line)   -> true / false after the game
 *   draftLabel(round)     -> 'RD 2' / 'UNDRAFTED'
 *
 * The feed (career-feed page):
 *   week(w, rnd)          -> posts for the week that just ended, newest first
 *   trending(w, s)        -> four hashtags
 *   grade(rating)         -> 'A-' etc. from the native game rating (0-10+)
 *   followers(clout)      -> '48.2K'
 *   add(s, posts, w)      -> keeps the feed in the career state (newest first)
 *
 * A post is {k: 'news' | 'social' | 'nation', who: 'HEADLINE', c: colour key, t: text}.
 * Colour keys (the page maps them): gold, blue, green, red, grey.
 * Text uses $vars like career-events.js (name, last, school, opp, coach,
 * score, yds, td, rival, gf...).
 */
(function (root) {
  'use strict';

  function num(v, d) { v = Number(v); return Number.isFinite(v) ? v : d; }
  function pick(list, rnd) { return list[Math.floor((rnd || Math.random)() * list.length) % list.length]; }
  function fill(text, v) { return String(text).replace(/\$([A-Za-z]+)/g, function (all, k) { return v && v[k] != null ? String(v[k]) : all; }); }
  function tag(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }

  var MAX_FEED = 40;

  // ---- Stakes --------------------------------------------------------------
  // The coach asks for one thing a week. Rivalry week is always "beat them";
  // a big underdog is asked to keep it close; a freshman's first starts are
  // about not giving the ball away; a favorite is asked to put up numbers.
  // Yardage targets follow your own average, so the ask grows with you.
  function round25(v) { return Math.max(150, Math.round(v / 25) * 25); }
  function goal(ctx, rnd) {
    rnd = rnd || Math.random;
    var c = ctx || {}, gap = num(c.gap, 0), games = num(c.games, 0), pos = c.pos || 'QB';
    var avgYds = games ? num(c.yds, 0) / games : 0, avgTd = games ? num(c.td, 0) / games : 0;
    var yds = round25(Math.max(200, avgYds * 1.15)), td = Math.max(2, Math.min(4, Math.round(avgTd + 0.6)));
    var all = {
      win: {id: 'win', label: 'GET THE WIN'},
      rival: {id: 'rival', label: 'BEAT ' + String(c.opp || 'THEM').toUpperCase()},
      close: {id: 'close', label: 'KEEP IT WITHIN 10', n: 10},
      noto: {id: 'noto', label: 'NO TURNOVERS'},
      comp: {id: 'comp', label: '65% COMPLETIONS', n: 0.65},
      yds: {id: 'yds', label: yds + (pos === 'QB' ? ' PASS YARDS' : pos === 'RB' ? ' TOTAL YARDS' : ' REC YARDS'), n: yds},
      td: {id: 'td', label: td + ' TOUCHDOWNS', n: td}
    };
    if (c.rival) return all.rival;
    if (gap <= -1.5) return all.close;
    if (num(c.year, 1) === 1 && games < 3) return all.noto;
    var pool = gap >= 1.5 ? ['yds', 'td', 'comp'] : ['noto', 'comp', 'yds', 'td', 'win'];
    // Only a quarterback throws; only ball handlers can be asked for yards.
    var skill = pos === 'QB' || pos === 'RB' || pos === 'WR' || pos === 'TE';
    pool = pool.filter(function (id) { return id !== c.last && (pos === 'QB' || id !== 'comp') && (skill || (id !== 'yds' && id !== 'td' && id !== 'noto')); });
    if (!pool.length) pool = ['win'];
    return all[pick(pool, rnd)];
  }
  // A back is judged on everything from scrimmage, not just his catches.
  function headline(line) {
    if (!line || line.position !== 'RB') return line;
    return Object.assign({}, line, {yds: num(line.yds, 0) + num(line.rushYds, 0), td: num(line.td, 0) + num(line.rushTd, 0)});
  }
  // line = {yds, td, int, comp, att, win, us, them}
  function goalMet(g, line) {
    if (!g || !line) return false;
    var l = headline(line);
    switch (g.id) {
      case 'win': case 'rival': return !!l.win;
      case 'close': return num(l.us, 0) - num(l.them, 0) >= -num(g.n, 10);
      case 'noto': return num(l.int, 0) === 0 && (l.position === 'QB' || !l.position || num(l.fumbles, 0) === 0);
      case 'comp': return num(l.att, 0) >= 10 && num(l.comp, 0) / num(l.att, 1) >= num(g.n, 0.65);
      case 'yds': return num(l.yds, 0) >= num(g.n, 250);
      case 'td': return num(l.td, 0) >= num(g.n, 3);
    }
    return false;
  }
  function draftLabel(round) { round = num(round, 0); return round >= 1 && round <= 7 ? 'RD ' + round : 'UNDRAFTED'; }
  // Draft rounds: lower is better; 0 = undrafted (worst).
  function draftMove(now, before) {
    var a = num(now, 0) || 8, b = num(before, 0) || 8;
    if (before == null || a === b) return 0;
    return a < b ? 1 : -1;
  }

  // ---- Little numbers ---------------------------------------------------------
  function grade(r) {
    r = num(r, 0);
    var g = [[9, 'A+'], [8, 'A'], [7, 'A-'], [6, 'B+'], [5, 'B'], [4, 'C+'], [3, 'C'], [2, 'D'], [-99, 'F']];
    for (var i = 0; i < g.length; i++) if (r >= g[i][0]) return g[i][1];
    return 'F';
  }
  function followers(clout) {
    var n = Math.round(400 + Math.pow(Math.max(0, num(clout, 0)), 1.9) * 28);
    return n >= 1000000 ? (n / 1000000).toFixed(1) + 'M' : n >= 1000 ? (n / 1000).toFixed(1) + 'K' : String(n);
  }

  // ---- The writers' room ---------------------------------------------------------
  // Handles are made from the school names, so every program gets its own
  // student section, rival fans and beat writer.
  var T = {
    winBig: ['$SCHOOL ROLLS $OPP $score. $LAST: $yds YDS, $td TD. "THE KID IS DIFFERENT," SAYS COACH $COACH.',
      '$LAST CARVES UP $OPP IN A $score ROUT. THE $SCHOOL SIDELINE STARTED DANCING IN THE THIRD QUARTER.'],
    win: ['$SCHOOL BEATS $OPP $score. $LAST WAS "FINE," PER COACH $COACH, WHICH IS HIGH PRAISE FROM COACH $COACH.',
      '$SCHOOL HOLDS OFF $OPP, $score. $LAST: $yds YARDS, $td TD.'],
    loss: ['$OPP TOPS $SCHOOL $score. $LAST: $yds YDS, $td TD. COACH $COACH: "WE\'LL WATCH THE TAPE. ALL OF IT."',
      '$SCHOOL FALLS TO $OPP, $score. THE BUS RIDE HOME WAS DESCRIBED AS "QUIET, EXCEPT FOR THE KICKER."'],
    lossBad: ['$OPP BURIES $SCHOOL $score. $LAST THREW $int PICKS AND NOW HAS A PUBLIC RELATIONS PROBLEM.',
      'UGLY ONE: $OPP $score OVER $SCHOOL. SOMEONE BOOED THE BAND. THE BAND DID NOTHING WRONG.'],
    benchedWin: ['$SCHOOL BEATS $OPP $score WITH $LAST ON THE BENCH. HE CLAPPED ENTHUSIASTICALLY. TOO ENTHUSIASTICALLY.'],
    benchedLoss: ['$SCHOOL LOSES TO $OPP $score. FANS CHANT "$LAST" IN THE FOURTH. COACH $COACH DOES NOT LOOK UP.'],
    studentsGood: ['WHOEVER BROUGHT THE CARDBOARD $LAST HEAD TO CLASS: RESPECT', 'NAMING MY FIRSTBORN $LAST. NOT UP FOR DEBATE.',
      '$LAST WALKED PAST ME AT THE DINING HALL AND I FORGOT HOW TO HOLD A TRAY', 'THE LIBRARY WAS EMPTY TODAY. EVERYONE WAS WATCHING $LAST HIGHLIGHTS.'],
    studentsBad: ['CAN WE TRADE $LAST FOR A KICKER AND A PIZZA VOUCHER', 'I PAID $1,400 FOR A PARKING PASS TO WATCH THAT',
      'NOT SAYING $LAST IS BAD BUT MY ROOMMATE\'S DOG HAS BETTER POCKET PRESENCE'],
    oppWin: ['WE\'LL GET YOU NEXT YEAR. ALSO WE WILL NOT, $LAST IS HIM', 'GG. PLEASE TRANSFER TO A DIFFERENT CONFERENCE.'],
    oppLoss: ['$LAST? NEVER HEARD OF HIM. (WE WILL NEVER STOP TALKING ABOUT THIS)', 'TELL $LAST WE SAID THANKS FOR THE INTERCEPTIONS'],
    rivalWin: ['RIVALRY WEEK BELONGS TO $SCHOOL. $LAST IS NOW LEGALLY ALLOWED TO NEVER PAY FOR A MEAL IN TOWN.'],
    rivalLoss: ['$OPP WINS THE RIVALRY. $LAST WILL HEAR ABOUT THIS AT EVERY GAS STATION FOR A YEAR.'],
    goalMet: ['COACH $COACH WANTED $goal. $LAST DELIVERED. COACH $COACH WAS SEEN ALMOST SMILING.',
      '$goal: CHECK. THE COACHES\' TRUST IN $LAST IS UP.'],
    goalMissed: ['COACH $COACH ASKED FOR $goal. IT DID NOT HAPPEN. THE FILM SESSION IS EXPECTED TO RUN LONG.',
      'THE ASK WAS $goal. THE COACHES ARE "DISAPPOINTED BUT NOT SURPRISED," WHICH IS WORSE.'],
    draftUp: ['$LAST UP TO A $draft GRADE. ONE SCOUT: "THE ARM TALENT IS REAL."', 'SCOUTS LIKE WHAT THEY SAW. $LAST CLIMBS TO $draft.'],
    draftDown: ['$LAST SLIDES TO $draft. ONE EXEC: "WE NEED TO SEE MORE." ANOTHER: "WE NEED TO SEE LESS OF THAT."',
      'DRAFT STOCK DOWN: $LAST NOW PROJECTS $draft.'],
    draftNone: ['NO DRAFT GRADE YET FOR $LAST. SCOUTS LIST HIM AS "ONE TO WATCH". THEY WATCH A LOT OF PEOPLE.'],
    campus: ['DINING HALL RENAMES THE TACO LASAGNA "THE $LAST". IT IS STILL BAD.', 'A CAMPUS SQUIRREL HAS BEEN NAMED $LAST. IT IS FASTER THAN HIM.',
      'THE MARCHING BAND IS WORKING ON A $LAST SONG. IT RHYMES "QUARTERBACK" WITH "SNACK". IT IS A HIT.',
      'STUDENT PAPER RANKS $LAST THE 4TH MOST FAMOUS PERSON ON CAMPUS, BEHIND THE DEAN, THE MASCOT AND A GUY WHO ROLLERBLADES.'],
    date: ['SPOTTED: $LAST AND $gf SPLITTING NACHOS. SOURCES CALL IT "SERIOUS". SOURCES ARE THE NACHO GUY.'],
    bye: ['BYE WEEK. $LAST USED IT TO "REST AND STUDY FILM." HIS ROOMMATE SAYS IT WAS MOSTLY THE FIRST ONE.']
  };

  // w = {name, last, school, opp, coach, rival, played, benched, line {yds, td, int, rating, win, us, them},
  //      goal {label, met}, draft {now, before}, nation [{k, t, s, sub}], dating, gf}
  function week(w, rnd) {
    rnd = rnd || Math.random;
    var out = [], l = w.line || {}, v = {
      LAST: String(w.last || 'YOU').toUpperCase(), SCHOOL: String(w.school || '').toUpperCase(), OPP: String(w.opp || '').toUpperCase(),
      COACH: String(w.coach || 'THE COACH').toUpperCase(), score: Math.max(num(l.us, 0), num(l.them, 0)) + '-' + Math.min(num(l.us, 0), num(l.them, 0)),
      yds: num(headline(l).yds, 0), td: num(headline(l).td, 0), int: num(l.int, 0), goal: w.goal ? String(w.goal.label) : '', gf: String(w.gf || '').toUpperCase(),
      draft: draftLabel(w.draft && w.draft.now)
    };
    function post(k, who, c, list) { out.push({k: k, who: who, c: c, t: fill(pick(list, rnd), v)}); }
    var students = '@' + tag(w.school).slice(0, 16) + '_STUDENTS', oppFans = '@' + tag(w.opp).slice(0, 16) + '_NATION';
    if (!w.played) {
      post('news', 'CAMPUS', 'grey', T.bye);
    } else if (w.benched) {
      post('news', 'HEADLINE', 'gold', l.win ? T.benchedWin : T.benchedLoss);
    } else {
      var r = num(l.rating, 0), margin = num(l.us, 0) - num(l.them, 0);
      post('news', 'HEADLINE', 'gold', l.win ? (r >= 7 && margin >= 14 ? T.winBig : T.win) : (num(l.int, 0) >= 3 || margin <= -21 ? T.lossBad : T.loss));
      if (w.rival) post('news', 'RIVALRY', 'red', l.win ? T.rivalWin : T.rivalLoss);
      post('social', students, 'blue', r >= 5 || l.win ? T.studentsGood : T.studentsBad);
      post('social', oppFans, 'red', l.win ? T.oppWin : T.oppLoss);
      if (w.goal) post('news', 'FILM ROOM', w.goal.met ? 'green' : 'red', w.goal.met ? T.goalMet : T.goalMissed);
    }
    var d = w.draft || {}, move = draftMove(d.now, d.before);
    if (move > 0) post('news', 'DRAFT BOARD', 'green', T.draftUp);
    else if (move < 0) post('news', 'DRAFT BOARD', 'red', T.draftDown);
    else if (d.before == null && !num(d.now, 0)) post('news', 'DRAFT BOARD', 'grey', T.draftNone);
    if (w.dating && w.gf && rnd() < 0.3) post('social', '@CAMPUSGOSSIP', 'blue', T.date);
    else if (rnd() < 0.5) post('news', 'CAMPUS', 'grey', T.campus);
    (w.nation || []).slice(0, 4).forEach(function (n) {
      if (!n || !n.t) return;
      out.push({k: 'nation', who: String(n.k || 'NATION'), c: n.k === 'UPSET' ? 'red' : n.k === 'POLL' || n.k === 'CHAMPIONS' ? 'gold' : 'grey',
        t: String(n.t + (n.s ? ', ' + n.s : '') + '.' + (n.sub ? ' ' + n.sub : '')).toUpperCase()});
    });
    return out;
  }

  // Your own stories first, then the nation.
  function add(s, posts, w) {
    if (!s || !Array.isArray(posts) || !posts.length) return 0;
    var stamp = {y: num(w && w.year, 0), wk: num(w && w.week, 0)};
    var rows = posts.map(function (p) { return {y: stamp.y, wk: stamp.wk, k: p.k, who: p.who, c: p.c, t: p.t}; });
    s.feed = rows.concat(Array.isArray(s.feed) ? s.feed : []).slice(0, MAX_FEED);
    s.feedNew = Math.min(MAX_FEED, num(s.feedNew, 0) + rows.length);
    return rows.length;
  }
  // One career line that also lands in the feed (radio, depth chart, NIL...).
  function note(s, text, w) {
    if (!s || !text) return 0;
    var t = String(text), radio = /^BIG TONY:/i.test(t);
    return add(s, [{k: radio ? 'social' : 'news', who: radio ? '@BIGTONYRADIO' : 'NEWS', c: radio ? 'blue' : 'grey',
      t: (radio ? t.replace(/^BIG TONY:\s*/i, '') : t).toUpperCase()}], w);
  }

  function trending(w, s) {
    var out = [], last = tag(w && w.last), avg = s && s.season && s.season.g ? s.season.rating / s.season.g : 0;
    if (avg >= 7.5 && last) out.push({t: '#' + last + 'FORHEISMAN', c: 'gold'});
    if (w && w.next) out.push({t: '#BEAT' + tag(w.next).slice(0, 12), c: 'white'});
    if (w && w.school) out.push({t: '#' + tag(w.school).slice(0, 14), c: 'white'});
    if (last && avg < 4 && s && s.season && s.season.g >= 2) out.push({t: '#BENCH' + last, c: 'grey'});
    if (s && s.romance && s.romance.status === 'dating' && s.romance.name) out.push({t: '#WHOIS' + tag(s.romance.name), c: 'grey'});
    out.push({t: '#TACOLASAGNA', c: 'grey'});
    return out.slice(0, 4);
  }

  var api = {goal: goal, goalMet: goalMet, draftLabel: draftLabel, draftMove: draftMove, grade: grade, followers: followers,
    week: week, add: add, note: note, trending: trending, fill: fill, MAX_FEED: MAX_FEED, TEXT: T};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root && !root.RBC27CareerFeed) root.RBC27CareerFeed = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
