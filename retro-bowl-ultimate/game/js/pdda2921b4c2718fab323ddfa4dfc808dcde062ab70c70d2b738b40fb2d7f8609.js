/* RBC27 Coach Development on the NFL side (Coach mode): plain rules, no
 * game globals. dynasty/pro-development.js ties them to the NFL league
 * (dynasty/pro-league.js) and to your archetype ranks
 * (dynasty/coach-development.js); tests/pro-development-core.test.cjs.
 *
 * Your archetype and the ranks you bought go with you to either side
 * (Keegan: keep ranks across sides). In the NFL each path does the NFL
 * version of its job (PATHS below is the text the archetype page shows):
 *   Recruiter       your draft picks arrive better than their board grade
 *   Developer       your young players grow each offseason
 *   Culture Builder morale and fans, and starters who stay instead of retiring
 *   Tactician       the same on-field edges in the NFL games you play
 *                   (coach-development.js owns those; nothing here)
 *   Program Builder Front Office credits, staff and facilities
 *   Pedigree        owner patience and earlier NFL calls
 *
 * NFL results also pay Coaching Credits (the currency ranks are bought
 * with), as college games do: RULES.pay.
 *
 *   pay(s, club, week)                 -> credits for your club's game in that week
 *   draftBoosts(s, club, ranks)        -> [{id, n}] OVR added to this draft's picks
 *   offseason(s, club, ranks, starters, rookies) -> {grow: [{id, n}], stay: [id], staff: [i], facility: i}
 *   weekOffice(game, club, ranks, o)   -> {morale, fans, credits} added after your game
 *   edge(ranks)                        -> {rep, firstSafe, wins, share} owner patience
 *   progress(s, club, week, p, starters, rookies) -> unlock progress after a week (mutates p)
 *   unlocked(p)                        -> {recruiter: bool, ...}
 */
(function (root) {
  'use strict';

  var RULES = {
    pay: {loss: 1, win: 3, playoffWin: 5, title: 35, division: 10},
    draft: {base: 1, need: 2, needBelow: 75, first: 2, late: 2, lateFrom: 4, all: 1},
    grow: {focus: 2, focusAge: 24, focusFirst: 1, plan: 1, planAge: 27, rookie: 1, depth: 1, depthAge: 25, max: 99},
    culture: {loss: 1, lossAdvanced: 2, win: 1, fans: 2, stay: 1, stayAdvanced: 2},
    program: {winCredit: 1, roadCredit: 1},
    edge: {rep: .05, wins: 1, share: .05},
    unlock: {starters: 3, young: 3, youngAge: 25, youngOvr: 80, bounce: 3, beatWinning: 3}
  };
  var ID = {recruiter: 1, developer: 1, culture: 1, tactician: 1, program: 1, champion: 1};

  // The archetype page's NFL text: rank names and lines, and how the paths
  // that are not starters unlock on this side.
  var PATHS = {
    recruiter: {name: 'Talent Evaluator', unlock: 'Start 3 of your own draft picks as rookies.', ranks: [
      ['Sharp Eye', 'Draft picks gain 1 rating point. Bonuses stop at player potential.'],
      ['Fill the Need', 'Picks gain 2 rating points if nobody at that position is rated 75+.'],
      ['Priority Prospect', 'Your first pick of every draft gains 2 rating points.'],
      ['Late-Round Finds', 'Picks in rounds 4-7 gain 2 rating points.'],
      ['Draft Room Pull', 'Every pick gains another rating point.']]},
    developer: {unlock: 'Have 3 players 25 or younger rated 80+.', ranks: [
      ['Focus Players', 'Your two best players 24 or younger gain 1 rating point up to potential.'],
      ['Faster Growth', 'Your two focus players gain 2 rating points instead.'],
      ['Offseason Plan', 'Your best other player 27 or younger also gains 1 rating point.'],
      ['Breakthrough', 'Last draft\u2019s rookies who started gain 1 rating point.'],
      ['Build Depth', 'Every reserve 25 or younger gains 1 rating point.']]},
    culture: {unlock: 'Win 3 games right after a loss.', ranks: [
      ['Steady the Team', 'Team morale drops 1 less after a loss and gains 1 more after a win.'],
      ['Packed House', 'Fans gain 2 more after a home win (75% fans earn a Front Office credit a game).'],
      ['Earned Trust', 'Your best starter who would retire plays one more season.'],
      ['Bounce Back', 'Team morale drops up to 2 less after a loss.'],
      ['Keep the Core', 'Two starters who would retire play one more season.']]},
    tactician: {unlock: 'Win 3 games against teams with winning records.', ranks: null},
    program: {unlock: 'Win a division or conference title.', ranks: [
      ['Winning Bonus', 'Earn 1 extra Coaching Credit after every win.'],
      ['Promote Within', 'Each offseason your lower-rated staff coach gains a level.'],
      ['Road Warriors', 'Earn another Coaching Credit for a road win.'],
      ['Keep Building', 'Each offseason your lowest facility gains a level.'],
      ['Build Your Staff', 'Each offseason both staff coaches gain a level.']]},
    champion: {unlock: 'Win a Super Bowl or a national title.', ranks: [
      ['Owner Confidence', 'As head coach, get a better owner review each season.'],
      ['Proven Winner', 'College job odds rise 5 points. NFL teams can call a college HC at .650.'],
      ['Big Name', 'As head coach, lower new owner win targets by one, down to four.'],
      ['Established Legacy', 'As head coach, keep your job after your first season with a team.'],
      ['Legendary Coach', 'Another owner and college job bonus. NFL calls for college HCs at .600.']]}
  };

  function num(v, d) { v = Number(v); return Number.isFinite(v) ? v : d; }
  function gain(p, points) {
    var ceiling = Number.isFinite(p.nflPotential) ? Math.min(RULES.grow.max, p.nflPotential) : RULES.grow.max;
    return Math.max(0, Math.min(points, ceiling - p.ovr));
  }
  function r(ranks, id) { return ranks && ID[id] ? Math.max(0, Math.min(5, num(ranks[id], 0))) : 0; }
  function winner(g) { return g.h > g.a ? g.home : g.a > g.h ? g.away : -1; }
  function gameOf(s, club, week) {
    var games = s.weeks && s.weeks[week - 1];
    if (!games) return null;
    for (var i = 0; i < games.length; i++) if (games[i].home === club || games[i].away === club) return games[i];
    return null;
  }
  // Regular-season records before `week` (week 1 = no games yet).
  function records(s, week) {
    var out = [], i;
    for (i = 0; i < 32; i++) out.push({w: 0, l: 0});
    (s.weeks || []).slice(0, Math.min(18, week - 1)).forEach(function (games) {
      (games || []).forEach(function (g) {
        if (g.h == null || g.a == null || g.h === g.a) return;
        var w = winner(g), l = w === g.home ? g.away : g.home;
        out[w].w++; out[l].l++;
      });
    });
    return out;
  }

  // Coaching Credits for your club's game in `week` (played or simmed).
  // seeds: s.seeds once week 18 is done (division winners are seeds 1-4 of
  // each conference), paid once with week 18.
  function pay(s, club, week) {
    var P = RULES.pay, g = gameOf(s, club, week), n = 0;
    if (g && g.h != null && g.a != null) {
      var won = winner(g) === club;
      if (week <= 18) n += won ? P.win : P.loss;
      else if (won) n += week === 22 ? P.title : P.playoffWin;
    }
    if (week === 18 && s.seeds) {
      Object.keys(s.seeds).forEach(function (k) {
        var list = s.seeds[k];
        if (Array.isArray(list) && list.slice(0, 4).indexOf(club) >= 0) n += P.division;
      });
    }
    return n;
  }

  // This draft's picks by your club (s.picks [pick, club, id]) and what
  // each gains. roster = your club's players now (the rookies included).
  function draftBoosts(s, club, ranks) {
    var k = r(ranks, 'recruiter'), D = RULES.draft;
    if (!k) return [];
    var roster = (s.teams && s.teams[club]) || [];
    var mine = (s.picks || []).filter(function (p) { return p[1] === club; });
    var ids = mine.map(function (p) { return p[2]; });
    var first = mine.length ? Math.min.apply(null, mine.map(function (p) { return p[0]; })) : -1;
    return mine.map(function (p) {
      var pl = roster.filter(function (x) { return x.id === p[2]; })[0];
      if (!pl) return null;
      var n = D.base, round = Math.floor(p[0] / 32) + 1;
      if (k >= 2) {
        var best = 0;
        roster.forEach(function (x) { if (x.pos === pl.pos && ids.indexOf(x.id) < 0 && !x.retired) best = Math.max(best, x.ovr); });
        if (best < D.needBelow) n += D.need;
      }
      if (k >= 3 && p[0] === first) n += D.first;
      if (k >= 4 && round >= D.lateFrom) n += D.late;
      if (k >= 5) n += D.all;
      n = gain(pl, n);
      return n > 0 ? {id: pl.id, n: n} : null;
    }).filter(Boolean);
  }

  // The offseason (phase 'renew', right after the Super Bowl: ages and the
  // core's own growth are done). starters(roster) = the club's 24 starters
  // (franchise-core starters()). rookies = ids from the draft before.
  function offseason(s, club, ranks, starters, rookies) {
    var G = RULES.grow, C = RULES.culture, out = {grow: [], stay: [], staff: [], facility: -1};
    var roster = ((s.teams && s.teams[club]) || []).filter(function (p) { return p; });
    var live = roster.filter(function (p) { return !p.retired; });
    var start = starters ? starters(live) : [];
    var add = {};
    function give(p, n) { if (p && n > 0) add[p.id] = (add[p.id] || 0) + n; }
    var dev = r(ranks, 'developer');
    if (dev) {
      var young = live.filter(function (p) { return p.age <= G.focusAge; }).sort(function (a, b) { return b.ovr - a.ovr || a.id - b.id; });
      var focus = young.slice(0, 2);
      focus.forEach(function (p) { give(p, dev >= 2 ? G.focus : G.focusFirst); });
      if (dev >= 3) {
        var plan = live.filter(function (p) { return p.age <= G.planAge && focus.indexOf(p) < 0; })
          .sort(function (a, b) { return b.ovr - a.ovr || a.id - b.id; })[0];
        give(plan, G.plan);
      }
      if (dev >= 4) live.forEach(function (p) {
        // Games are recorded only on the players in the gameday lineup.
        var played = p.seasonStats ? p.seasonStats.games > 0 : start.indexOf(p) >= 0;
        if ((rookies || []).indexOf(p.id) >= 0 && played) give(p, G.rookie);
      });
      if (dev >= 5) live.forEach(function (p) { if (p.age <= G.depthAge && start.indexOf(p) < 0) give(p, G.depth); });
    }
    Object.keys(add).forEach(function (id) {
      var p = live.filter(function (x) { return String(x.id) === id; })[0];
      var n = gain(p, add[id]);
      if (n > 0) out.grow.push({id: p.id, n: n});
    });
    var cul = r(ranks, 'culture');
    if (cul >= 3) {
      // Who would leave: retiring players the lineup would start
      // (starters counted with them still on the roster).
      var withAll = starters ? starters(roster) : [];
      var leaving = withAll.filter(function (p) { return p.retired && !p.rbStayed; }).sort(function (a, b) { return b.ovr - a.ovr || a.id - b.id; });
      out.stay = leaving.slice(0, cul >= 5 ? C.stayAdvanced : C.stay).map(function (p) { return p.id; });
    }
    var pro = r(ranks, 'program'), o = s.office;
    if (pro >= 2 && o && Array.isArray(o.staff)) {
      if (pro >= 5) out.staff = [0, 1];
      else out.staff = [o.staff[0].level <= o.staff[1].level ? 0 : 1];
      out.staff = out.staff.filter(function (i) { return o.staff[i].level < 10; });
    }
    if (pro >= 4 && o && Array.isArray(o.facilities)) {
      var low = 0;
      o.facilities.forEach(function (v, i) { if (v < o.facilities[low]) low = i; });
      if (o.facilities[low] < 10) out.facility = low;
    }
    return out;
  }

  // After your own game: Culture and Program Builder on the Front Office
  // numbers (the core already moved them: morale +4/-4, fans +6/-5, a credit).
  function weekOffice(g, club, ranks) {
    var C = RULES.culture, out = {morale: 0, fans: 0, credits: 0};
    if (!g || g.h == null || g.a == null) return out;
    var w = winner(g), cul = r(ranks, 'culture'), pro = r(ranks, 'program');
    if (w === club) {
      if (cul) out.morale += C.win;
      if (cul >= 2 && g.home === club) out.fans += C.fans;
      if (pro) out.credits += RULES.program.winCredit;
      if (pro >= 3 && g.away === club && !g.neutral) out.credits += RULES.program.roadCredit;
    } else if (w >= 0 && cul) out.morale += cul >= 4 ? C.lossAdvanced : C.loss;
    return out;
  }

  // Championship Pedigree: the owner's patience (pro-league-core seat()
  // reads c.edge; pro-owner.js lowers the wins goal) and NFL calls.
  function edge(ranks) {
    var k = r(ranks, 'champion'), E = RULES.edge;
    return {rep: (k >= 1 ? E.rep : 0) + (k >= 5 ? E.rep : 0), share: (k >= 2 ? E.share : 0) + (k >= 5 ? E.share : 0),
      wins: k >= 3 ? E.wins : 0, firstSafe: k >= 4};
  }

  // Unlock progress, after `week` was played. p is saved with the league.
  function progress(s, club, week, p, starters, rookies) {
    p = p || {};
    var U = RULES.unlock, g = gameOf(s, club, week);
    if (g && g.h != null && g.a != null && week <= 22) {
      var won = winner(g) === club;
      if (won && p.lastLost) p.bounce = (p.bounce || 0) + 1;
      if (won && week <= 18) {
        var rec = records(s, week)[g.home === club ? g.away : g.home];
        if (rec.w > rec.l) p.beatWinning = (p.beatWinning || 0) + 1;
      }
      p.lastLost = !won && winner(g) >= 0;
      if (week === 22 && won) p.sb = true;
    }
    if (week === 18 && s.seeds) Object.keys(s.seeds).forEach(function (k) {
      if ((s.seeds[k] || []).slice(0, 4).indexOf(club) >= 0) p.division = true;
    });
    var roster = (s.teams && s.teams[club]) || [];
    if (g && g.h != null && g.a != null && starters && rookies && rookies.length && (p.starters || 0) < U.starters) {
      // A midseason promotion counts. Never count the same rookie twice.
      if (!Array.isArray(p.started)) p.started = [];
      starters(roster).forEach(function (x) {
        if (p.started.length < U.starters && rookies.indexOf(x.id) >= 0 && p.started.indexOf(x.id) < 0) p.started.push(x.id);
      });
      p.starters = Math.max(p.starters || 0, p.started.length);
    }
    var young = roster.filter(function (x) { return !x.retired && x.age <= U.youngAge && x.ovr >= U.youngOvr; }).length;
    p.young = Math.max(p.young || 0, young);
    return p;
  }
  function unlocked(p) {
    var U = RULES.unlock;
    p = p || {};
    return {recruiter: (p.starters || 0) >= U.starters, developer: (p.young || 0) >= U.young,
      culture: (p.bounce || 0) >= U.bounce, tactician: (p.beatWinning || 0) >= U.beatWinning,
      program: !!p.division, champion: !!p.sb};
  }

  var api = {RULES: RULES, PATHS: PATHS, pay: pay, draftBoosts: draftBoosts, offseason: offseason, weekOffice: weekOffice,
    edge: edge, progress: progress, unlocked: unlocked, records: records};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (root) root.RBC27ProDevelopmentCore = api;
})(typeof window === 'undefined' ? null : window);
