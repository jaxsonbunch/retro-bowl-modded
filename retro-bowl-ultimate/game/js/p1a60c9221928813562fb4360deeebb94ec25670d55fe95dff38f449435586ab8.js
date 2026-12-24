/* RBC27 job security: what your school expects of you as head coach, and
 * getting fired when you keep falling short (debug toggle 'coachSecurity'
 * until it ships).
 *
 * How you are judged: what your roster should win against this season's
 * schedule, game by game, on the carousel's curve (dynasty-coaches.js
 * RBC27Coaches.expect). Your bar never drops below what a program of your
 * prestige usually wins, less a rebuild allowance in your first two years.
 *
 *   Mandate     the AD's word for the season: REBUILD, BUILD, COMPETE,
 *               CONTEND, ELITE, DYNASTY or TITLE OR BUST.
 *   Goals       set after your first game (admissions are done by then):
 *               - win N+ games;
 *               - beat your rival, when you play them (worth more the less
 *                 likely it is; losing to a rival you should beat hurts most);
 *               - a conference finish, from where you rank in it;
 *               - a postseason goal on one ladder: bowl, bowl win, playoff,
 *                 playoff win, semifinal, title game, national title.
 *               The program's standing sets the floor. Your own results
 *               raise it (momentum: last three seasons, newest first), with
 *               grace while you lift a school above its standard: the bar
 *               catches up by your third season above it. A miss lowers the
 *               bar again, never under the floor. A new coach with a thin
 *               roster at a big program gets a REBUILD year or two.
 *   Security    0-100, 60 when you take a job. At season end it moves by
 *               your win share against expectations and the goals met;
 *               going further than asked pays extra, falling two steps
 *               short of the postseason goal costs extra; losses hurt less
 *               on easy difficulties and in year one. Gains count half once
 *               SECURE (70+), a cushion above 70 fades a little each year,
 *               and a second bad season in a row costs more. Coach
 *               decisions can move it: AD trust in season
 *               (applyDecisionTrust), the AD's word after the review
 *               (applyOffseasonTrust) and a start lower than 60 at your
 *               next school (carryToNextJob), all from dilemmas.js.
 *   Hot seat    from week 5 you can appear on League > NEWS > HOT SEAT, and
 *               the athletic director warns you (twice at most a season).
 *   Fired       at season end, from year 3 (year 2 if you win under 20%),
 *               when security falls below the line. Never the season you
 *               win the title or the one after. The coach jobs screen
 *               (coach-jobs.js) opens with no STAY, and some school at or
 *               below your level always offers (Keegan, Dec 5).
 *
 * Who owns what:
 *   the judging curve   dynasty-coaches.js (RBC27Coaches.expect / seats)
 *   conference finish   coach-ladder.js (RBC27CoachLadder.seed)
 *   levels, playoff     conferences.js (RBC27Conferences.level), playoff-format.js
 *                       (RBC27Playoffs.built: bracket size)
 *   patience            gameplay/difficulty.js (the Difficulty button, Realism)
 *   the job move        coach-jobs.js (reads RBC27JobSecurity.fired)
 *   this file           goals, the security meter, warnings, the verdict
 *                       and the JOB SECURITY page (Athletics Office)
 *
 * Plain logic (top half) runs in Node tests (tests/job-security.test.cjs).
 * Saved as JSON on the league's first team map (key rb_job_security), so it
 * follows you between schools. Offline only.
 */
(function (root) {
  'use strict';

  // ---- Plain logic ---------------------------------------------------------
  var SHIPPED = {secStart: 60, secSwing: 40, secGoal: 4, secPost: 10, secRival: 10, secFireBelow: 10, secFiredRating: 3};
  // How much a bad season costs, by the Difficulty button (Freshman ..
  // Heisman). Realism makes schools a little less patient again.
  var PATIENCE = [0.5, 0.75, 1, 1.25], REALISM = 1.15, YEAR_ONE = 0.5;
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  // Rebuild allowance: a new coach is judged on the roster he inherited, and
  // the program's own bar comes in over his first two years.
  function allowance(tenure) { return tenure <= 1 ? 0.10 : tenure === 2 ? 0.05 : 0.02; }
  // e = {roster, program} win shares from RBC27Coaches.expect.
  function expected(e, tenure) {
    if (!e) return 0.5;
    return clamp(Math.max(e.roster, e.program - allowance(tenure)), 0.05, 0.95);
  }

  // The postseason ladder: how far a season went. One number per season,
  // so goals, history and "how far above the bar" all use the same scale.
  //   0 nothing  1 bowl game  2 bowl win  3 playoff  4 playoff win
  //   5 semifinal  6 title game  7 national champion
  // FCS and D2 have no bowls, so their ladder starts at the playoff.
  var POST = ['', 'GO TO A BOWL GAME', 'WIN A BOWL GAME', 'MAKE THE PLAYOFF', 'WIN A PLAYOFF GAME',
    'REACH THE SEMIFINALS', 'PLAY FOR THE NATIONAL TITLE', 'WIN THE NATIONAL TITLE'];
  var POST_SHORT = ['', 'GO BOWLING', 'WIN A BOWL GAME', 'MAKE THE PLAYOFF', 'WIN A PLAYOFF GAME',
    'REACH THE SEMIS', 'PLAY FOR THE TITLE', 'WIN IT ALL'];
  // The conference ladder: 2 top 4, 3 top 2 (the title game), 4 champion.
  var CONF = ['', '', 'FINISH TOP 4 IN THE CONFERENCE', 'FINISH TOP 2 IN THE CONFERENCE', 'WIN THE CONFERENCE'];
  var CONF_SHORT = ['', '', 'TOP 4 IN CONFERENCE', 'TOP 2 IN CONFERENCE', 'WIN THE CONFERENCE'];

  // What a program of this standing expects from the postseason, from its
  // expected win share (e: the mean win chance over this season's schedule,
  // so a Power school's tougher games lower its bar). level: 3 Power /
  // Notre Dame, 2 other FBS, 1 FCS, 0 D2 (RBC27Conferences.level). Each
  // step starts where CPU teams of that standing reach it about half the
  // time or more (three in-game seasons and the job sim, Dec 10). Playoff steps ask more
  // with a small bracket and less with a big one. Semifinals and beyond, and
  // a Group of 5 playoff win, only come from your own results (momentum).
  var NEVER = 9;
  function ladderFor(level) {
    if (level >= 3) return [0.42, 0.60, 0.74, 0.82, 0.88];
    if (level === 2) return [0.50, 0.74, 0.88, NEVER, NEVER];
    if (level === 1) return [NEVER, NEVER, 0.74, 0.82, 0.92];
    return [NEVER, NEVER, 0.76, 0.86, 0.95];
  }
  var BRACKET = {4: 0.10, 8: 0.05, 12: 0, 24: -0.05};
  function postTier(e, level, size) {
    var T = ladderFor(level), shift = level >= 2 ? (BRACKET[size] || 0) : 0, tier = 0;
    for (var i = 0; i < T.length; i++) if (e >= T[i] + (i >= 2 ? shift : 0)) tier = i + 1;
    return tier;
  }
  // The most a school can be asked for, however well you have done there.
  function postCap(level) { return level === 2 ? 5 : 7; }
  // The conference goal comes from where your bar ranks among the
  // conference's rosters: the clear favourite must win it, a top-two team
  // must reach the title game, a top-four team must finish top four.
  function confTier(rank, margin) {
    if (!(rank >= 1)) return 0;
    return rank === 1 && margin >= 0.05 ? 4 : rank <= 2 ? 3 : rank <= 4 ? 2 : 0;
  }

  // Momentum: what you have shown the school lately (newest season counts
  // most). h = this school's past seasons, oldest first: {post, conf, std}.
  function recent(h, key) {
    var w = [0.5, 0.3, 0.2], sum = 0, wt = 0;
    for (var i = 0; i < 3 && i < h.length; i++) { var x = h[h.length - 1 - i]; sum += w[i] * (x[key] || 0); wt += w[i]; }
    return wt ? Math.floor(sum / wt + 0.3) : 0;
  }
  // Grace: seasons you have finished above the program's own standard. The
  // first time you lift a school the bar barely moves; by the third such
  // season it expects you to keep doing it.
  function grace(h) {
    var above = h.filter(function (x) { return (x.post || 0) > (x.std || 0); }).length;
    return clamp(3 - above, 0, 2);
  }

  // The season's plan. o = {e, roster, program, level, size, tenure,
  //   games, hasConf, confRank, confMargin, rival: {name, p} | null,
  //   hist: [...] (this school)}
  // p = your chance to beat the rival. Returns the mandate, the targets
  // and the goals the athletic director posts.
  function plan(o) {
    var h = o.hist || [], level = o.level == null ? 3 : o.level, size = o.size || 12;
    var std = postTier(o.program == null ? o.e : o.program, level, size);
    // A new coach with a roster well short of the program's standard is in
    // a rebuild: judged halfway between that roster and the usual bar, with
    // past seasons left out.
    var rebuild = o.tenure <= 2 && o.roster != null && o.program != null && o.roster <= o.program - 0.08;
    var exp = rebuild ? Math.round((o.roster + o.e) * 500) / 1000 : o.e;
    var post = postTier(exp, level, size), conf = o.hasConf ? confTier(o.confRank, o.confMargin) : 0, why = rebuild ? 'rebuild' : '';
    var last = h.length ? h[h.length - 1] : null;
    if (!rebuild && h.length) {
      var g = grace(h), shown = recent(h, 'post');
      // The AD knows your roster too: momentum asks at most two steps above it.
      var roof = Math.min(postCap(level), Math.max(std, postTier(o.roster == null ? o.e : o.roster, level, size) + 2));
      post = Math.max(post, Math.min(roof, shown - g));
      if (o.hasConf) conf = Math.max(conf, Math.min(4, recent(h, 'conf') - (g ? 1 : 0)));
      if (g && shown > post && shown > std) why = 'grace';
      // Raised: you met last year's goal and the bar went up. A bar that
      // rises after a miss comes from the roster, and says so.
      else if (last && last.pt != null && post > last.pt) why = (last.post || 0) >= last.pt ? 'raised' : 'roster';
      else if (last && last.pt != null && post < last.pt && (last.post || 0) < last.pt) why = 'lowered';
    }
    // FCS and D2 have no bowls: below the playoff there is no postseason goal.
    if (level <= 1 && post < 3) post = 0;
    var dynasty = h.filter(function (x) { return (x.post || 0) >= 5; }).length >= 2;
    var mandate = rebuild ? 'REBUILD' : post >= 7 ? 'TITLE OR BUST' : post >= 5 && dynasty ? 'DYNASTY' :
      post >= 5 ? 'ELITE' : post >= 3 ? 'CONTEND' : post >= 1 || conf >= 3 ? 'COMPETE' : 'BUILD';
    var k = o.k || SHIPPED, out = [{id: 'wins', n: Math.max(2, Math.round(exp * (o.games || 12)) - 1), hit: k.secGoal, miss: k.secGoal}];
    // Beating the rival: worth more the less likely it is, and losing to a
    // rival you should beat hurts the most.
    if (o.rival) {
      var p = clamp(o.rival.p == null ? 0.5 : o.rival.p, 0.05, 0.95), r = k.secRival;
      out.push({id: 'rival', name: o.rival.name, hit: Math.round(r * 0.25 + r * (1 - p)), miss: Math.round(r * 0.25 + r * p)});
    }
    if (conf >= 2) out.push({id: 'conf', n: conf, hit: conf >= 4 ? k.secGoal + 3 : k.secGoal + 1, miss: conf >= 4 ? k.secGoal + 3 : k.secGoal + 1});
    if (post >= 1) out.push({id: 'post', n: post, hit: k.secPost, miss: Math.round(k.secPost * 0.7)});
    return {mandate: mandate, exp: exp, post: post, conf: conf, std: std, why: why, goals: out};
  }
  // short = the Job Security page row (~40 characters with its status).
  function goalText(g, short) {
    if (g.id === 'wins') return 'WIN ' + g.n + '+ GAMES';
    if (g.id === 'rival') return 'BEAT ' + String(g.name || 'YOUR RIVAL').toUpperCase();
    if (g.id === 'post') return (short ? POST_SHORT : POST)[clamp(g.n, 1, 7)];
    return (short ? CONF_SHORT : CONF)[clamp(g.n, 2, 4)];
  }
  // s = {wins, rivalWon, post, conf}: post / conf on the ladders above.
  function met(g, s) {
    if (g.id === 'wins') return s.wins >= g.n;
    if (g.id === 'rival') return !!s.rivalWon;
    if (g.id === 'post') return (s.post || 0) >= g.n;
    return (s.conf || 0) >= g.n;
  }
  function patience(difficulty, realism) {
    return PATIENCE[clamp(Math.round(Number(difficulty) || 2), 1, 4) - 1] * (realism ? REALISM : 1);
  }
  // Season end. o = {sec, exp, wins, games, goals, post, target, conf,
  //   rivalWon, tenure, patience, champLast, lastDelta (last season here)}
  function review(o, k) {
    k = k || SHIPPED;
    var pct = o.games ? o.wins / o.games : 0, over = pct - o.exp;
    var hits = (o.goals || []).map(function (g) { return met(g, o); });
    var raw = k.secSwing * over + (o.goals || []).reduce(function (a, g, i) {
      var hit = g.hit == null ? k.secGoal : g.hit, miss = g.miss == null ? k.secGoal : g.miss;
      return a + (hits[i] ? hit : -miss);
    }, 0);
    // Going further than asked is a bonus; falling two or more steps short
    // of the postseason goal hurts on top of missing it.
    var t = o.target || 0, p = o.post || 0;
    if (p > t) raw += Math.min(8, 3 * (p - t));
    else if (t >= 2 && p <= t - 2) raw -= Math.min(6, 3 * (t - 1 - p));
    // Evaluate the season before security banking, decay and the 0–100 cap.
    var performance = raw;
    // Security is hard to bank: gains count half once you are SECURE, so a
    // great run leaves room for a few bad seasons, not a decade of them.
    if (raw > 0 && o.sec >= 70) raw *= 0.5;
    if (raw < 0) raw *= o.patience * (o.tenure <= 1 ? YEAR_ONE : 1);
    // One season, however bad, costs at most 30 (by patience): a secure
    // coach survives one disaster and is gone after about three.
    raw = Math.max(raw, -30 * o.patience);
    // Back-to-back bad seasons compound: the second one costs a quarter more.
    if (raw < 0 && o.lastDelta < 0) raw *= 1.25;
    else if (raw < 0 && o.cushion > 0) raw = Math.min(0, raw + o.cushion);
    // "What have you done lately": a cushion above 70 fades by a sixth a
    // year, so even a legend needs to keep winning to stay untouchable.
    var start = o.sec > 70 ? 70 + (o.sec - 70) * 0.85 : o.sec;
    var sec = clamp(Math.round(start + raw), 0, 100);
    var fired = (o.tenure >= 3 && sec < k.secFireBelow) || (o.tenure === 2 && pct < 0.2 && sec < k.secFireBelow + 25);
    // Nobody fires the coach who just won it all, or won it the year before.
    if (p >= 7 || o.champLast) fired = false;
    return {sec: sec, delta: sec - o.sec, met: hits, fired: fired, pct: pct, over: over, performance: performance};
  }
  function reviewTone(r) {
    if ((r.pct === 1 && r.met.every(Boolean)) || r.performance >= 15) return 'What a season. The board is thrilled.';
    if (r.performance >= 0 && r.met.every(Boolean)) return 'Good work. We are heading the right way.';
    if (r.performance > 0) return 'Good work. We are heading the right way.';
    return r.performance > -15 ? 'Not good enough. We expect more next year.' : 'This was a failure, and the board knows it.';
  }
  // Mid-season: where security would land if the season ended at this win
  // share, with the goals already decided (o.decided points) counted.
  function project(o, k) {
    k = k || SHIPPED;
    if (!o.games) return o.sec;
    var raw = k.secSwing * (o.wins / o.games - o.exp) + (o.decided || 0);
    if (raw < 0) raw *= o.patience * (o.tenure <= 1 ? YEAR_ONE : 1);
    return clamp(Math.round(o.sec + raw), 0, 100);
  }
  function status(sec) {
    return sec >= 70 ? 'SECURE' : sec >= 45 ? 'STABLE' : sec >= 25 ? 'UNDER PRESSURE' : 'HOT SEAT';
  }
  // What the athletic director says with the goals, by mandate.
  var MANDATE_LINE = {
    'REBUILD': 'This is a rebuild, and everyone knows it. Show us progress.',
    'BUILD': 'Nobody expects miracles yet. Build something.',
    'COMPETE': 'We expect a winning team and a postseason trip.',
    'CONTEND': 'This program expects to contend.',
    'ELITE': 'This is one of the best jobs in the country. Act like it.',
    'DYNASTY': 'You have built a machine. Keep it running.',
    'TITLE OR BUST': 'Anything short of a national title is a disappointment.'
  };
  var WHY_LINE = {
    grace: 'The board loves what you have built. Keep it going and you have our patience.',
    raised: 'After last season, the bar is higher.',
    roster: 'Your roster is built for more than last season showed.',
    lowered: 'After last season, we have adjusted what we expect. Prove us wrong.',
    rebuild: ''
  };
  var api = {SHIPPED: SHIPPED, allowance: allowance, expected: expected, postTier: postTier, confTier: confTier,
    plan: plan, goalText: goalText, met: met, patience: patience, review: review, reviewTone: reviewTone, project: project,
    status: status, recent: recent, grace: grace, MANDATE_LINE: MANDATE_LINE, WHY_LINE: WHY_LINE};
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  if (!root || root.RBC27JobSecurity || !root.RBC27) return;
  root.RBC27JobSecurity = api;
  var RBC27 = root.RBC27, KEY = 'rb_job_security';

  RBC27.knobs('Coach jobs + security', [
    {key: 'coachSecurity', label: 'Job security: season goals, hot seat, and you can be fired', toggle: true, on: true, fixed: true},
    {key: 'secStart', label: 'Job security: where it starts at a new job', min: 20, max: 100, step: 5, base: SHIPPED.secStart},
    {key: 'secSwing', label: 'Job security: points per 100% of win share over or under expectations', min: 20, max: 200, step: 10, base: SHIPPED.secSwing},
    {key: 'secGoal', label: 'Job security: points per wins goal met or missed (conference goal +1, title +3)', min: 0, max: 20, step: 1, base: SHIPPED.secGoal, fixed: true},
    {key: 'secPost', label: 'Job security: points for the postseason goal met or missed', min: 0, max: 30, step: 1, base: SHIPPED.secPost, fixed: true},
    {key: 'secRival', label: 'Job security: rival game scale (a coin-flip rivalry = about this x0.75 either way)', min: 0, max: 30, step: 1, base: SHIPPED.secRival, fixed: true},
    {key: 'secFireBelow', label: 'Job security: fired below this at season end (year 3+)', min: 0, max: 50, step: 5, base: SHIPPED.secFireBelow},
    {key: 'secFiredRating', label: 'Job security: coach rating lost when fired', min: 0, max: 8, step: 1, base: SHIPPED.secFiredRating, fixed: true}
  ]);
  RBC27.feature({id: 'coachSecurity', area: 'dynasty', name: 'Job security', default: true, online: 'off', tuning: SHIPPED});
  function knobs() {
    var out = {};
    Object.keys(SHIPPED).forEach(function (key) { var v = RBC27.value('coachSecurity', key); out[key] = v == null ? SHIPPED[key] : v; });
    return out;
  }

  // ---- Reading the game ----------------------------------------------------
  function exists(t) { return !!(t && t !== -4 && root.ds_exists(t, 1)); }
  function get(t, k) { return root.ds_map_find_value(t, k); }
  function num(v, d) { v = Number(v); return Number.isFinite(v) ? v : d; }
  function coachDynasty(m) {
    try { return !!(m && m.gmlco_mode && !m.gmlqb_mode && !RBC27.modifiers?.('coaches.playerCareer')?.apply(false, m) && m.gmlteamlist && m.gmlschedule && !(root.global && root.global.gmlexhibition)); }
    catch (_) { return false; }
  }
  function active(m) { return RBC27.on('coachSecurity') && coachDynasty(m); }
  function team(m, uid) { try { var t = root.gml_Script_s_get_team_by_id(m, m, uid); return exists(t) ? t : null; } catch (_) { return null; } }
  function myTeam(m) { return team(m, m.gmlmyteam_id); }
  function record(t) {
    var w = num(get(t, 'wins'), 0), l = num(get(t, 'losses'), 0), d = num(get(t, 'ties'), 0);
    return {wins: w + d / 2, w: w, l: l, games: w + l + d};
  }
  // A school's games this season: {f, week, cid, cat, mid, opp, played, won}.
  function teamGames(m, me) {
    var out = [];
    for (var i = 0; i < root.ds_list_size(m.gmlschedule); i++) {
      var f = root.ds_list_find_value(m.gmlschedule, i);
      if (!exists(f)) continue;
      var a = num(get(f, 'away_team'), -2), h = num(get(f, 'home_team'), -2);
      if (a !== me && h !== me) continue;
      var mine = num(get(f, a === me ? 'away_score' : 'home_score'), -1), theirs = num(get(f, a === me ? 'home_score' : 'away_score'), -1);
      out.push({f: f, week: num(get(f, 'week'), 99), cid: num(get(f, 'cid'), 0), cat: String(get(f, 'cat') || '').toLowerCase(),
        mid: String(get(f, 'mid') || ''), opp: a === me ? h : a, played: mine >= 0 && theirs >= 0, won: mine > theirs});
    }
    return out;
  }
  function myGames(m) { return teamGames(m, num(m.gmlmyteam_id, -1)); }
  function seasonGames(m, uid) {
    var last = num(m.gmllast_week_regular, 99);
    return teamGames(m, uid).filter(function (g) { return g.week <= last; });
  }
  function regularGames(m) {
    return seasonGames(m, num(m.gmlmyteam_id, -1)).length || 12;
  }
  // How far the season went, on the postseason ladder (see POST) and the
  // conference ladder (see CONF). Playoff games: the CFP (cat r1/qf/sf/f
  // below competition 4000; with a 4-team field the other New Year's bowls
  // are cat 'b'), the FCS bracket (4000) and the D2 bracket (4100-4104).
  // FCS/D2 rounds count down to the final in the mid ("1.01" = final).
  function postseason(m) {
    var last = num(m.gmllast_week_regular, 99), post = 0, cc = 0;
    myGames(m).forEach(function (g) {
      if (g.week <= last || !g.played) return;
      if(m.rbHS){
        post=Math.max(post,g.cat==='f'?(g.won?7:6):g.week===13?5:g.won?4:3);
        return;
      }
      var fbs = g.cid >= 1000 && g.cid < 4000 && /^(r1|qf|sf|f)$/.test(g.cat);
      var lower = g.cid === 4000 || (g.cid >= 4100 && g.cid <= 4104);
      var round = parseInt(g.mid, 10);
      if (g.cat === 'cc' || (g.cid >= 6000 && g.cid <= 7103)) { cc = Math.max(cc, g.won ? 4 : 3); return; }
      if (fbs || lower) {
        var final = fbs ? g.cat === 'f' : (g.cid === 4000 || g.cid === 4100) && round === 1;
        var semi = fbs ? g.cat === 'sf' : (g.cid === 4000 || g.cid === 4100) && round === 2;
        post = Math.max(post, final ? (g.won ? 7 : 6) : semi ? 5 : g.won ? 4 : 3);
      } else if (g.cat === 'b' || g.cid === 4001 || (g.cid >= 5000 && g.cid < 6000)) post = Math.max(post, g.won ? 2 : 1);
    });
    // No title game played: the standings decide (seed 1 = champion).
    var sd = seed(m), conf = cc || (sd === 1 ? 4 : sd === 2 ? 3 : sd >= 3 && sd <= 4 ? 2 : 0);
    return {post: post, conf: conf, seed: sd};
  }
  function seed(m) { try { return root.RBC27CoachLadder ? num(root.RBC27CoachLadder.seed(m), 0) : 0; } catch (_) { return 0; } }
  function hasConference(m, conference) {
    try { return num(root.gml_Script_s_get_team_id_by_seed(m, m, conference, 1), -1) >= 0; } catch (_) { return false; }
  }
  function level(t) {
    if(t && get(t,'rb_hs_source'))return 0;
    var C = root.RBC27Conferences;
    return C && t ? C.level(get(t, 'conference'), get(t, 'uid')) : 3;
  }
  function division(m, t) { try { return Number(root.gml_Script_s_get_subdivision(m, m, t)) || 0; } catch (_) { return 0; } }
  // Your rival (the team's own 'rival' column) when you play them in the
  // regular season, with your chance to win from the two rosters.
  function rivalGame(m) {
    return scheduledRival(m, myTeam(m), seasonGames(m, num(m.gmlmyteam_id, -1)));
  }
  function scheduledRival(m, me, games) {
    var uid = me ? num(get(me, 'rival'), -1) : -1;
    if (uid < 0 || uid === num(get(me, 'uid'), -1)) return null;
    var g = games.find(function (x) { return x.opp === uid; });
    var t = team(m, uid);
    return g && t ? {uid: uid, t: t, g: g, name: String(get(t, 'name') || '')} : null;
  }
  function logit(p) { p = clamp(p, 0.02, 0.98); return Math.log(p / (1 - p)); }
  function rivalOdds(m, me, rv, expect) {
    if (division(m, me) !== division(m, rv)) return level(me) > level(rv) ? 0.85 : 0.15;
    var a = expect(me), b = expect(rv);
    return a && b ? 1 / (1 + Math.exp(-(logit(a.roster) - logit(b.roster)))) : 0.5;
  }
  function chance(a, b) { return 1 / (1 + Math.exp(-(logit(a) - logit(b)))); }
  // What your roster (and the roster a program like yours usually has)
  // should win against this season's regular-season schedule: the mean
  // win chance, game by game, on the carousel's curve (RBC27Coaches.expect).
  // Games against another division count as .9 / .1. In-game CPU seasons
  // land on this share within a few points (Dec 10), where the old bar
  // (against the division's median team) asked Power schools for about two
  // wins more than their schedules give. div = the median-team shares.
  function seasonExpect(m, me, games, expect) {
    var mine = expect(me);
    if (!mine) return null;
    var d = division(m, me), r = 0, p = 0, n = 0;
    games.forEach(function (g) {
      var o = team(m, g.opp);
      if (!o) return;
      var x = division(m, o) === d ? expect(o) : null;
      var other = d < division(m, o) ? 0.9 : 0.1;
      r += x ? chance(mine.roster, x.roster) : other;
      p += x ? chance(mine.program, x.roster) : other;
      n++;
    });
    return n ? {roster: r / n, program: p / n, div: mine} : {roster: mine.roster, program: mine.program, div: mine};
  }
  // Where your bar ranks among your conference's rosters.
  function confRank(m, me, e, expect) {
    var conf = get(me, 'conference'), others = [];
    for (var i = 0; i < root.ds_list_size(m.gmlteamlist); i++) {
      var t = root.ds_list_find_value(m.gmlteamlist, i);
      if (!exists(t) || t === me || get(t, 'conference') !== conf) continue;
      var x = expect(t);
      if (x) others.push(x.roster);
    }
    others.sort(function (a, b) { return b - a; });
    var rank = 1 + others.filter(function (v) { return v > e; }).length;
    return {rank: rank, margin: rank === 1 ? e - (others[0] || 0) : 0};
  }
  function playoffSize() { try { return root.RBC27Playoffs ? root.RBC27Playoffs.built() : 12; } catch (_) { return 12; } }
  // The job step (college draft stage 99) once the season is played out.
  // Stage 99 stays set into the next season's admissions, after the
  // records reset, so the week matters too.
  function seasonOver(m) {
    return num(m.gmlcollege_draft_stage, 0) === 99 && num(m.gmlweek, 0) > num(m.gmllast_week_regular, 99);
  }
  function patienceNow() {
    var D = root.RBC27Difficulty;
    return patience(D ? D.setting() : 2, !!(D && D.realismOn && D.realismOn()));
  }
  function news(m, text) { try { root.gml_Script_s_add_news(m, m, text); } catch (_) {} }

  // ---- Save ----------------------------------------------------------------
  function holder(m) {
    var t = m && m.gmlteamlist && root.ds_list_size(m.gmlteamlist) ? root.ds_list_find_value(m.gmlteamlist, 0) : null;
    return exists(t) ? t : null;
  }
  function load(m) {
    var t = holder(m), raw = t ? get(t, KEY) : null, s = null;
    if (typeof raw === 'string' && raw) { try { s = JSON.parse(raw); } catch (_) {} }
    return s && s.v === 1 ? s : null;
  }
  function save(m, s) { var t = holder(m); if (t) root.ds_map_set(t, KEY, JSON.stringify(s)); }
  // Your state at the school you coach now; a new school starts fresh
  // (history stays). A move at season end counts from next season.
  function state(m) {
    var s = load(m), uid = num(m.gmlmyteam_id, -1), year = num(m.gmlyear, 1), me = myTeam(m);
    if (!s) s = {v: 1, hist: []};
    if (s.uid !== uid) {
      s.uid = uid;
      s.school = me ? String(get(me, 'name') || '') : '';
      s.since = seasonOver(m) ? year + 1 : year;
      // A pledge broken at the last school (carryToNextJob) follows you here.
      var carry = s.carry && year - s.carry.year <= 1 ? s.carry.delta : 0;
      s.sec = clamp(knobs().secStart + carry, 0, 100);
      delete s.carry;
      s.goalYear = 0; s.goals = []; s.exp = 0.5; s.warned = 0; s.warnYear = 0; s.reviewed = 0; s.fired = 0; s.plan = null; s.rivalSaid = 0;
      save(m, s);
    }
    return s;
  }
  function tenure(m, s) { return Math.max(1, num(m.gmlyear, 1) - s.since + 1); }
  function trust(m, id, delta, gameResult) {
    if (!active(m) || !Number.isFinite(delta)) return 0;
    var s = state(m), y = num(m.gmlyear, 1);
    if (s.reviewed === y) return 0;
    if (!s.decisionTrust || s.decisionTrust.year !== y || s.decisionTrust.team !== s.uid)
      s.decisionTrust = {year: y, team: s.uid, changes: {}, total: 0};
    var t = s.decisionTrust;
    if (Object.prototype.hasOwnProperty.call(t.changes, id)) return 0;
    // A game promise should pay out even after ordinary decisions reach
    // their seasonal cap. Both still share the same job-security meter.
    var change = gameResult ? delta : clamp(delta, -6 - t.total, 6 - t.total);
    var applied = clamp(change, -s.sec, 100 - s.sec);
    if (gameResult) t.gameTotal = (t.gameTotal || 0) + applied;
    else t.total += applied;
    t.changes[id] = applied;
    s.sec += applied;
    save(m, s);
    return applied;
  }
  // After the season review, before next season at the same school: a change
  // the AD makes once the job step is over (dilemmas.js: you took calls from
  // other schools and stayed). Once per id a season; never once fired.
  function offseasonTrust(m, id, delta) {
    if (!active(m) || !Number.isFinite(delta)) return 0;
    var s = state(m), y = num(m.gmlyear, 1);
    if (s.reviewed !== y || s.fired === y) return 0;
    if (!s.offseason || s.offseason.year !== y) s.offseason = {year: y, changes: {}};
    if (Object.prototype.hasOwnProperty.call(s.offseason.changes, id)) return 0;
    var applied = clamp(Math.round(delta), -s.sec, 100 - s.sec);
    s.offseason.changes[id] = applied;
    s.sec += applied;
    save(m, s);
    return applied;
  }
  // A change to where security starts at your next school (dilemmas.js: you
  // pledged to stay, then left). The next new job uses it once.
  function carryToNextJob(m, id, delta) {
    if (!active(m) || !Number.isFinite(delta)) return 0;
    var s = state(m);
    s.carry = {year: num(m.gmlyear, 1), id: id, delta: Math.round(delta)};
    save(m, s);
    return s.carry.delta;
  }
  // Past seasons at this school with a postseason result (older saves'
  // seasons have none and are left out).
  function schoolHist(s) { return s.hist.filter(function (x) { return x.uid === s.uid && x.post != null; }); }
  function schoolPlan(m, me, games, conference, t, hist, cache, opts) {
    var C = root.RBC27Coaches;
    function expect(teamMap) {
      if (!cache.has(teamMap)) cache.set(teamMap, C && C.expect ? C.expect(m, teamMap, opts) : null);
      return cache.get(teamMap);
    }
    var ex = me ? seasonExpect(m, me, games, expect) : null, e = expected(ex, t);
    var rv = scheduledRival(m, me, games);
    var cr = ex ? confRank(m, me, expected(ex.div, t), expect) : {rank: 0, margin: 0};
    var p = plan({e: e, roster: ex ? ex.roster : null, program: ex ? ex.program : null, level: level(me), size: playoffSize(),
      tenure: t, games: games.length || 12, hasConf: hasConference(m, conference), confRank: cr.rank, confMargin: cr.margin,
      rival: rv ? {name: rv.name, p: rivalOdds(m, me, rv.t, expect)} : null, hist: hist, k: knobs()});
    if (ex && RBC27.modifiers) p = RBC27.modifiers('jobSecurity.rebuildPlan').apply(p,
      {master:m, tenure:t, games:games.length || 12, level:level(me)});
    return {plan: p, rival: rv, available: !!ex};
  }
  // The new coach starts in year one. Preview the opening against its last
  // schedule and the players who return (seniors graduate before year one, at
  // every school), without reading or changing your own review.
  function returning(p) {
    var E = root.RBC27CollegeEligibility, last = E && Number(E.lastAge) || 22;
    return !!p && !(Number(p.age) >= last);
  }
  function preview(m, me, cache) {
    if (!active(m) || m.rbHS || !exists(me)) return null;
    var games = seasonGames(m, num(get(me, 'uid'), -1));
    var result = schoolPlan(m, me, games, get(me, 'conference'), 1, [], cache || new Map(), {keep: returning});
    if (!result.available) return null;
    var p = result.plan;
    return {mandate: p.mandate, rebuild: p.why === 'rebuild', schedule: !!games.length,
      goals: p.goals.filter(function (g) { return games.length || g.id !== 'wins'; })
        .map(function (g) { return goalText(g, true); })};
  }
  // Goals are set once a season, after the first game.
  function lockGoals(m, s) {
    var year = num(m.gmlyear, 1);
    if (s.goalYear === year) return false;
    var games = seasonGames(m, num(m.gmlmyteam_id, -1));
    var result = schoolPlan(m, myTeam(m), games, m.gmlmyconference, tenure(m, s), schoolHist(s), new Map());
    var p = result.plan, rv = result.rival;
    s.exp = p.exp;
    s.games = games.length || 12;
    s.goals = p.goals;
    s.plan = {mandate: p.mandate, why: p.why, post: p.post, conf: p.conf, std: p.std};
    s.rival = rv ? rv.uid : -1;
    s.goalYear = year; s.warned = 0; s.warnYear = year;
    return true;
  }
  function expLine(s) {
    var g = s.games || 12, w = Math.round(s.exp * g);
    return w + '-' + (g - w);
  }
  // Points already decided this season (the rival game), for projections.
  function decided(m, s) {
    var rv = rivalGame(m), g = s.goals.filter(function (x) { return x.id === 'rival'; })[0];
    if (!rv || !g || !rv.g.played) return 0;
    return rv.g.won ? g.hit : -g.miss;
  }

  // ---- Season ----------------------------------------------------------------
  // Hub posts at the week rollover: the goals after the first game, the
  // AD's word after the rivalry game, warnings from week 5 when the season
  // is heading below the line.
  function goalsPost(s) {
    var why = WHY_LINE[s.plan.why] ? WHY_LINE[s.plan.why] + '\n\n' : '';
    return 'ATHLETIC DIRECTOR\n\n' + s.plan.mandate + '. ' + MANDATE_LINE[s.plan.mandate] + '\n\n' + why + 'This season:\n' +
      s.goals.map(function (g) { return '- ' + goalText(g); }).join('\n') + '\n\nJob security: ' + status(s.sec) + '.';
  }
  function rivalPost(m, s) {
    var rv = rivalGame(m), g = s.goals.filter(function (x) { return x.id === 'rival'; })[0];
    if (!rv || !g || !rv.g.played || s.rivalSaid === num(m.gmlyear, 1)) return null;
    s.rivalSaid = num(m.gmlyear, 1);
    var n = rv.name, big = g.hit > g.miss; // big = you were the underdog
    if (rv.g.won) return 'ATHLETIC DIRECTOR\n\n' + (big ? 'You beat ' + n + '. Nobody gave us a chance. This town will not forget it.' :
      'Beat ' + n + '. That is what this job is about. Enjoy it.');
    return 'ATHLETIC DIRECTOR\n\n' + (big ? 'We lost to ' + n + '. They had the better roster, but our fans do not care about rosters.' :
      'We lost to ' + n + '. That is not acceptable here, and everyone in this building heard about it.');
  }
  RBC27.week.listen('coachSecurity', {
    before: function (ctx) {
      var m = ctx.master;
      if (!active(m) || !(ctx.week >= 1)) return null;
      var post = false;
      try { post = !!root.gml_Script_s_is_co_postseason(m, m, ctx.week); } catch (_) {}
      if (post) return null;
      var s = state(m), out = [];
      // A coordinator answers to his head coach, not the AD: goals still lock
      // for the season review, but nothing is posted
      // (dynasty/coordinator-start.js answers 'jobSecurity.quiet').
      if (RBC27.modifiers('jobSecurity.quiet').apply(false, {master: m})) { lockGoals(m, s); save(m, s); return null; }
      if (lockGoals(m, s)) out.push(goalsPost(s));
      else {
        var said = rivalPost(m, s);
        if (said) out.push(said);
        if (ctx.week >= 5 && s.warned < 2) {
          var me = myTeam(m), r = me ? record(me) : null, k = knobs(), t = tenure(m, s);
          if (r && r.games >= 4) {
            var proj = project({sec: s.sec, exp: s.exp, wins: r.wins, games: r.games, tenure: t, patience: patienceNow(), decided: decided(m, s)}, k);
            var line = r.w + '-' + r.l;
            if (t >= 3 && proj < k.secFireBelow) {
              s.warned = 2;
              out.push('ATHLETIC DIRECTOR\n\nWe are ' + line + '. This is your final warning: unless this turns around, we will make a change after the season.');
            } else if (s.warned < 1 && t >= 2 && proj < k.secFireBelow + 20) {
              s.warned = 1;
              out.push('ATHLETIC DIRECTOR\n\nWe are ' + line + ' with a roster built for better. I need to see improvement, and soon.');
            }
          }
        }
      }
      save(m, s);
      return out.length ? out : null;
    },
    after: function (ctx, posts) {
      // The rollover clears the hub's news, so posts go in after it.
      if (posts) posts.forEach(function (p) { news(ctx.master, p); });
    }
  });

  // Season end, called by coach-jobs.js at the job step (after the
  // postseason, before the season rolls). Once per season.
  function reviewSeason(m) {
    if (!active(m)) return null;
    var s = state(m), year = num(m.gmlyear, 1);
    if (s.reviewed === year) return s.last || null;
    if (!seasonOver(m)) return null;
    if (s.goalYear !== year || !s.plan) { s.goalYear = 0; lockGoals(m, s); }
    var me = myTeam(m), r = me ? record(me) : {wins: 0, w: 0, l: 0, games: 0}, k = knobs(), t = tenure(m, s);
    var ach = postseason(m), rv = rivalGame(m), prev = schoolHist(s).slice(-1)[0];
    var cushion = RBC27.modifiers('jobSecurity.missedSeasonCushion').apply(0, {master: m});
    RBC27.modifiers('jobSecurity.seasonResult').apply(null, {master: m, conf: ach.conf, post: ach.post});
    var res = review({sec: s.sec, exp: s.exp, wins: r.wins, games: r.games, goals: s.goals, post: ach.post, target: s.plan.post, cushion: cushion,
      conf: ach.conf, rivalWon: !!(rv && rv.g.played && rv.g.won), tenure: t, patience: patienceNow(), champLast: !!(prev && prev.post >= 7), lastDelta: prev ? prev.delta : 0}, k);
    // A coordinator is judged on his unit (dynasty/coordinator-start.js):
    // the handler returns the review with its own sec, delta, fired and text.
    res = RBC27.modifiers('jobSecurity.review').apply(res, {master: m, before: s.sec, tenure: t, knobs: k, wins: r.w, losses: r.l});
    s.last = {year: year, w: r.w, l: r.l, exp: expLine(s), before: s.sec, sec: res.sec, delta: res.delta, mandate: s.plan.mandate,
      goals: s.goals.map(function (g, i) { return {t: goalText(g), s: goalText(g, true), met: res.met[i]}; }), fired: res.fired, tenure: t};
    s.hist.push({y: year, uid: s.uid, school: s.school, w: r.w, l: r.l, exp: s.last.exp, sec: res.sec, delta: res.delta,
      met: res.met.filter(Boolean).length, of: res.met.length, fired: res.fired,
      post: ach.post, conf: ach.conf, std: s.plan.std, pt: s.plan.post, mandate: s.plan.mandate});
    if (s.hist.length > 30) s.hist.shift();
    s.sec = res.sec; s.reviewed = year;
    if (res.fired) {
      s.fired = year;
      if (me) root.ds_map_set(me, 'rb_user_fired_year', year);
      m.gmlcoach_rating = Math.max(1, num(m.gmlcoach_rating, 1) - k.secFiredRating);
    } else {
      var hit = s.last.goals.filter(function (g) { return g.met; }), miss = s.last.goals.filter(function (g) { return !g.met; });
      var tone = reviewTone(res);
      if (res.text) news(m, res.text);
      else news(m, 'SEASON REVIEW\n\n' + r.w + '-' + r.l + '. ' + tone + '\n\n' +
        (hit.length ? 'Met: ' + hit.map(function (g) { return g.s; }).join(', ') + '.\n' : '') +
        (miss.length ? 'Missed: ' + miss.map(function (g) { return g.s; }).join(', ') + '.\n' : '') +
        '\nJob security: ' + status(res.sec) + (res.delta > 0 ? ', and rising.' : res.delta < 0 ? ', and falling.' : '.'));
    }
    save(m, s);
    return s.last;
  }
  function fired(m) {
    if (!active(m)) return false;
    var s = load(m);
    return !!(s && s.fired === num(m.gmlyear, 1) && s.uid === num(m.gmlmyteam_id, -1));
  }
  // Your row on the news HOT SEAT list (shape of RBC27Coaches.seats rows).
  function seat(m) {
    if (!active(m) || RBC27.modifiers('jobSecurity.quiet').apply(false, {master: m})) return null;
    var s = load(m), me = myTeam(m);
    if (!s || !me || s.uid !== num(m.gmlmyteam_id, -1) || s.goalYear !== num(m.gmlyear, 1)) return null;
    var r = record(me), k = knobs(), t = tenure(m, s);
    if (r.games < 2) return null;
    var proj = project({sec: s.sec, exp: s.exp, wins: r.wins, games: r.games, tenure: t, patience: patienceNow(), decided: decided(m, s)}, k);
    var heat = clamp((40 - proj) / 40, 0, 1);
    var odds = t >= 3 && proj < k.secFireBelow ? 0.8 : t >= 2 && proj < k.secFireBelow + 15 ? 0.5 : 0.2;
    return {uid: s.uid, odds: odds, heat: heat, tenure: t, w: r.w, l: r.l, expW: s.exp * r.games, rep: 0, mine: true};
  }
  var ORD = ['', '1ST', '2ND', '3RD', '4TH'];
  // Everything the JOB SECURITY page shows.
  // RBC27.modifiers('jobSecurity.view') (view, {master}) rewords the page:
  // dynasty/coordinator-start.js adds role, judge, unit, unitStat and rule
  // for a coordinator, whose head coach judges his unit. Coach mode's NFL
  // (dynasty/pro-owner.js) also sets boss (who judges you: OWNER, in place
  // of AD), unset (the line before goals are set) and more ({label, go}:
  // one button bottom right).
  function view(m) { return RBC27.modifiers('jobSecurity.view').apply(baseView(m), {master: m}); }
  function baseView(m) {
    var s = state(m), year = num(m.gmlyear, 1), me = myTeam(m), r = me ? record(me) : null, k = knobs();
    var t = tenure(m, s), set = s.goalYear === year && !!s.plan, done = s.reviewed === year;
    var live = set && !done && r ? project({sec: s.sec, exp: s.exp, wins: r.wins, games: r.games, tenure: t, patience: patienceNow(), decided: decided(m, s)}, k) : null;
    var games = s.games || regularGames(m), last = num(m.gmllast_week_regular, 99), inPost = num(m.gmlweek, 0) > last;
    var ach = set && !done ? postseason(m) : null, rv = set && !done ? rivalGame(m) : null;
    var pending = inPost && myGames(m).some(function (g) { return g.week > last && !g.played; });
    var rows = set ? (done && s.last ? s.last.goals.map(function (g) { return {t: g.s || g.t, tag: g.met ? 'MET' : 'MISSED', cls: g.met ? 'good' : 'bad'}; }) :
      s.goals.map(function (g) {
        var text = goalText(g, true);
        if (g.id === 'wins') {
          var regular = r ? r.games : 0, left = Math.max(0, games - regular);
          if (r && r.wins >= g.n) return {t: text, tag: 'MET', cls: 'good'};
          if (r && r.wins + left < g.n && !inPost) return {t: text, tag: 'MISSED', cls: 'bad'};
          if (!r || !r.games) return {t: text, tag: 'TO PLAY', cls: ''};
          var pace = r.wins / r.games * games;
          return {t: text, tag: pace >= g.n - 0.25 ? 'ON PACE' : 'BEHIND', cls: pace >= g.n - 0.25 ? '' : 'bad'};
        }
        if (g.id === 'rival') {
          if (!rv) return {t: text, tag: '-', cls: ''};
          return rv.g.played ? {t: text, tag: rv.g.won ? 'MET' : 'MISSED', cls: rv.g.won ? 'good' : 'bad'} : {t: text, tag: 'WEEK ' + rv.g.week, cls: ''};
        }
        if (g.id === 'post') {
          if (ach && ach.post >= g.n) return {t: text, tag: 'MET', cls: 'good'};
          if (inPost && !pending) return {t: text, tag: 'MISSED', cls: 'bad'};
          return {t: text, tag: inPost ? 'TO PLAY' : 'POSTSEASON', cls: 'dim'};
        }
        if (ach && inPost && ach.conf >= g.n) return {t: text, tag: 'MET', cls: 'good'};
        var sd = ach ? ach.seed : 0;
        return {t: text, tag: sd ? 'NOW ' + ORD[sd] : 'OUTSIDE TOP 4', cls: sd && sd <= [0, 0, 4, 2, 1][g.n] ? '' : 'bad'};
      })) : [];
    return {school: s.school, year: t, sec: s.sec, status: status(s.sec), live: live, set: set, exp: set ? expLine(s) : null,
      mandate: set && s.plan ? s.plan.mandate : '', record: r ? r.w + '-' + r.l : '', goals: rows, hist: s.hist.slice().reverse(),
      fireBelow: k.secFireBelow, last: done ? s.last : null,
      decisionTrust: s.decisionTrust && s.decisionTrust.year === year && s.decisionTrust.team === s.uid ?
        s.decisionTrust.total + (s.decisionTrust.gameTotal || 0) : null};
  }

  // ---- Page ------------------------------------------------------------------
  // The game's layout (menus/ui-kit.js stage): the meter in a titled frame
  // with a native bar, this season and past seasons as plain rows in frames.
  // The back arrow is the only thing you can press.
  var UI = root.RBC27UI, at = UI.at, gp = UI.gp, esc = function (v) { return UI.esc(String(v == null ? '' : v)); };
  var css = document.createElement('style');
  css.textContent = [
    '#rbc-job{z-index:99991}',
    '#rbc-job .js-r{white-space:nowrap;overflow:hidden}',
    '#rbc-job .js-s{font-size:' + gp(7) + '}',
    // THIS SEASON: lines wrap onto a second line instead of being cut.
    // One line keeps the 15.5 pitch of the other frames.
    '#rbc-job .js-flow{display:flex;flex-direction:column;overflow:hidden}',
    '#rbc-job .js-i{display:flex;align-items:flex-start;gap:' + gp(6) + ';line-height:' + gp(9.5) + ';margin-bottom:' + gp(6) + '}',
    '#rbc-job .js-l{flex:1;min-width:0;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}',
    '#rbc-job .js-t{flex:none;white-space:nowrap;text-align:right}'
  ].join('');
  var page = null, more = null;
  function screenColour() {
    var c = Number(root.global && root.global.gmlc_background);
    if (!Number.isFinite(c) || c < 0) return null;
    var hex = function (v) { return ('0' + (v & 255).toString(16)).slice(-2); };
    return '#' + hex(c) + hex(c >> 8) + hex(c >> 16); // GameMaker colours are BGR
  }
  function frame(x, y, w, h, title) {
    return '<div class="rbc-ui-frame" style="' + at(x, y, w, h) + '">' + (title ? '<div class="rbc-ui-ft"><span>' + title + '</span></div>' : '') + '</div>';
  }
  // One plain row: left text, right text (right-aligned), 15.5 game px pitch.
  function row(x, y, w, left, right, rcls) {
    return '<div class="js-r" style="' + at(x, y, w) + '">' + left + '</div>' +
      (right != null ? '<div class="js-r ' + (rcls || '') + '" style="' + at(x, y, w) + ';text-align:right">' + right + '</div>' : '');
  }
  // A line that may wrap to two, with an optional tag on the right.
  function item(left, right, rcls) {
    return '<div class="js-i"><span class="js-l">' + left + '</span>' +
      (right != null ? '<span class="js-t ' + (rcls || '') + '">' + right + '</span>' : '') + '</div>';
  }
  var CLS = {good: 'rbc-ui-good', bad: 'rbc-ui-bad', dim: 'rbc-ui-dim', '': ''};
  function draw(v) {
    var cls = v.sec >= 45 ? 'rbc-ui-good' : v.sec >= 25 ? 'rbc-ui-gold' : 'rbc-ui-bad';
    var fill = v.sec >= 45 ? '#7fe08a' : v.sec >= 25 ? '#e8c86a' : '#ff6a4a';
    // Which way the season is pushing it: an arrow, not the number.
    var d = v.live != null ? v.live - v.sec : v.last ? v.last.delta : 0;
    var live = d > 0 ? UI.arrow(true) + ' <span class="rbc-ui-good">RISING</span>' : d < 0 ? UI.arrow(false) + ' <span class="rbc-ui-bad">FALLING</span>' : '';
    var h = '<div class="rbc-ui-stage">' + UI.header('JOB SECURITY');
    // Meter.
    h += frame(14, 44, 452, 44, esc((v.school || '').toUpperCase()) + ' &middot; YEAR ' + esc(v.year) + ' AS ' + esc(v.role || 'HEAD COACH'));
    var boss = esc(v.boss || 'AD');
    var trustTag = v.decisionTrust == null ? '' : boss + ' TRUST ' + (v.decisionTrust >= 0 ? '+' : '') + v.decisionTrust;
    h += row(24, 54, 432, '<span class="' + cls + '">' + esc(v.status) + '</span>', (trustTag ? esc(trustTag) + '  ' : '') + live);
    h += '<div class="rbc-ui-bar" style="' + at(24, 66, 432, 13) + ';--rbc-ui-barfill:' + fill + '"><i style="width:' + Math.max(0, Math.min(100, v.sec)) + '%"></i></div>';
    // This season.
    h += frame(14, 106, 270, 116, 'THIS SEASON');
    var lines = [];
    if (v.role) {
      lines.push(item('RECORD ' + esc(v.record || '0-0')));
      lines.push(item('<span class="rbc-ui-gold">' + esc(v.judge) + '</span>'));
      lines.push(item(esc(v.unit)));
      if (v.unitStat) lines.push(item('<span class="rbc-ui-dim">' + esc(v.unitStat) + '</span>'));
      lines.push(item('<span class="rbc-ui-dim">' + esc(v.rule) + '</span>'));
    } else if (!v.set) lines.push(item('<span class="rbc-ui-dim">' + esc(v.unset || 'GOALS ARRIVE AFTER YOUR FIRST GAME.') + '</span>'));
    else {
      lines.push(item('RECORD ' + esc(v.record || '0-0'), '<span class="rbc-ui-dim">' + boss + ' EXPECTS ' + esc(v.exp) + '</span>'));
      lines.push(item('<span class="rbc-ui-dim">' + boss + ' GOALS</span> <span class="rbc-ui-gold">' + esc(v.mandate) + '</span>'));
      v.goals.slice(0, 4).forEach(function (g) {
        lines.push(item(esc(String(g.t).toUpperCase()), esc(g.tag), CLS[g.cls] || ''));
      });
    }
    h += '<div class="js-flow" style="' + at(24, 116, 254, 102) + '">' + lines.join('') + '</div>';
    // Past seasons, newest first.
    h += frame(296, 106, 170, 116, 'PAST SEASONS');
    if (!v.hist.length) h += row(306, 116, 154, '<span class="rbc-ui-dim">NOTHING YET.</span>');
    v.hist.slice(0, 6).forEach(function (x, i) {
      var tag = x.fired ? 'FIRED' : x.delta ? UI.arrow(x.delta > 0) : '-';
      var goals = x.of ? ' &nbsp;<span class="rbc-ui-dim">' + esc(x.met + '/' + x.of) + '</span>' : '';
      h += row(306, 116 + i * 15.5, 154, 'Y' + esc(x.y) + ' &nbsp;' + esc(x.w + '-' + x.l) + goals, tag, x.fired ? 'rbc-ui-bad' : '');
    });
    h += UI.icon('back', {label: 'Back', attrs: {'data-act': 'back', style: at(5, 230, 32, 31)}});
    // One optional button bottom right (v.more = {label, go}; Coach mode's
    // NFL side opens Coach Development from here).
    more = v.more && typeof v.more.go === 'function' ? v.more : null;
    if (more) h += UI.button(esc(more.label), {attrs: {'data-act': 'more', style: at(316, 230, 150, 31)}});
    page.innerHTML = h + '</div>';
  }
  function open() {
    var m = RBC27.master();
    if (!active(m)) return false;
    if (!page) {
      document.head.appendChild(css);
      page = document.createElement('div');
      page.id = 'rbc-job';
      page.className = 'rbc-ui-screen';
      document.body.appendChild(page);
      page.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('[data-act]');
        if (b && b.getAttribute('data-act') === 'back') close();
        else if (b && b.getAttribute('data-act') === 'more' && more) more.go();
      });
    }
    var bg = screenColour();
    page.style.setProperty('--rbc-ui-fill', bg || '#0b3069');
    draw(view(m));
    page.style.display = 'flex';
    return true;
  }
  function close() { if (page) page.style.display = 'none'; }

  // Athletics Office button, left of Yearbook.
  RBC27.officeButtons.add('jobSecurity', {
    text: 'Job\nSecurity', x: 90, y: 234, xscale: 2.8,
    when: function () { var m = RBC27.master(); return active(m) && !(num(m.gmlintro, 0) > 0); },
    click: function () { open(); }
  });

  api.season = reviewSeason;
  api.applyDecisionTrust = trust;
  api.applyOffseasonTrust = offseasonTrust;
  api.carryToNextJob = carryToNextJob;
  api.preview = preview;
  api.fired = fired;
  api.seat = seat;
  api.view = function () { return view(RBC27.master()); };
  api.open = open;
  api.close = close;
  api.active = function () { return active(RBC27.master()); };
  Object.defineProperty(api, 'visible', {get: function () { return !!(page && page.style.display === 'flex'); }});
})(typeof window !== 'undefined' ? window : null);
