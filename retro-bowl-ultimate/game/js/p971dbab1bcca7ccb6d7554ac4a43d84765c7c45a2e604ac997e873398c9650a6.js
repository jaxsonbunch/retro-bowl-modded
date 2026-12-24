/* RBC27 shared game sim (plain code, no game calls; tests/sim-core.test.cjs).
 *
 * One model for a simulated game at both levels, so college and the NFL in
 * one save feel like the same football world:
 *   - the winner: a logistic on the strength gap (stars x 4 = strength
 *     points, plus home field), as college sims use (dynasty-balance.js);
 *   - the score: the loser's points from his rating, the margin from the
 *     gap (an upset is close), then the nearest legal football score made
 *     of touchdowns, field goals and the odd safety.
 * Each level has its own numbers: college games score more and talent gaps
 * are wider; NFL games are lower scoring and closer.
 *
 *   SimCore.scores(winnerStars, loserStars, level, rng) -> {win, lose}
 *       each {points, events}; stars from 0.5 up; rng() in [0, 1)
 *   SimCore.homeChance(homeStars, awayStars, level, {neutral}) -> 0-1
 *   SimCore.game(homeStars, awayStars, level, {neutral, rng})
 *       -> {home, away, homeWins}
 *   SimCore.events(target) -> {points, events} (legal scoring plays)
 *
 * Used by: dynasty/dynasty-balance.js (college Quick Sim and CPU game scores) and
 * dynasty/franchise-core.js (the NFL inside a dynasty, when the league asks
 * for it: state.rbSim === 'shared', set by dynasty/pro-league.js).
 * Online: not used (sims are dynasty only).
 */
(function (root) {
  'use strict';

  var LEVELS = {
    // The college Quick Sim's numbers (they were in dynasty-balance.js),
    // with the loser two points higher (closer to real FBS scoring) and an
    // upset's margin barely growing with the gap (an upset is a close game);
    // CPU college games use them too.
    college: {k: .4, home: 1, loserBase: 17, loserStar: 2.3, loserGap: 1.2, loserLow: -7, loserHigh: 10, loserMax: 38,
      favBase: 3, favGap: 6, favSpread: 12, upBase: 1, upGap: .4, upSpread: 10, winMax: 65},
    // NFL: a one-star edge wins about 73% of the time, home field about
    // 55%; about 22 points a team, winners near 27 and losers near 17.
    nfl: {k: .25, home: .8, loserBase: 18, loserStar: 2, loserGap: 1, loserLow: -16, loserHigh: 10, loserMax: 34,
      favBase: 2, favGap: 4, favSpread: 16, upBase: 1, upGap: .5, upSpread: 10, winMax: 52}
  };
  function num(v, d) { v = Number(v); return Number.isFinite(v) ? v : d; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function level(name) { return LEVELS[name] || LEVELS.college; }
  // No top cap: a division gap can lift a side past 5 stars (dynasty-balance.js).
  function stars(v) { return Math.max(.5, num(v, .5)); }

  // The nearest legal score to target: touchdowns (one may miss its kick or
  // go for two), field goals and at most one safety, favoring common shapes.
  function events(target) {
    target = clamp(Math.round(num(target, 0)), 0, 66);
    var best = null, bestCost = 1e9;
    for (var td = 0; td <= 9; td++) for (var fg = 0; fg <= 9; fg++) for (var saf = 0; saf <= 1; saf++) for (var extra = -1; extra <= 1; extra++) {
      if (td === 0 && extra !== 0) continue;
      var pts = 7 * td + 3 * fg + 2 * saf + extra;
      if (pts < 0 || pts > 70) continue;
      var cost = Math.abs(pts - target) * 12 + Math.max(0, fg - 3) * 1.15 + Math.abs(extra) * .85 + saf * 2.5 +
        Math.max(0, td - 6) * 1.1 + Math.max(0, (td + fg + saf) - 9) * 2;
      if (cost < bestCost) { bestCost = cost; best = {td: td, fg: fg, saf: saf, extra: extra, points: pts}; }
    }
    var list = [];
    for (var i = 0; i < best.td; i++) list.push(i === 0 ? 7 + best.extra : 7);
    for (var j = 0; j < best.fg; j++) list.push(3);
    if (best.saf) list.push(2);
    return {points: best.points, events: list};
  }

  function scores(winnerStars, loserStars, name, rng) {
    var L = level(name), r = typeof rng === 'function' ? rng : Math.random;
    var rnd = function (a, b) { return a + r() * (b - a); };
    var w = stars(winnerStars), l = stars(loserStars), diff = Math.abs(w - l);
    var margin = w >= l ? Math.round(L.favBase + diff * L.favGap + rnd(0, L.favSpread)) :
      Math.round(L.upBase + diff * L.upGap + rnd(0, L.upSpread));
    var losing = clamp(Math.round(L.loserBase + L.loserStar * (l - 2.5) - L.loserGap * diff + rnd(L.loserLow, L.loserHigh)), 0, L.loserMax);
    var win = events(clamp(losing + Math.max(1, margin), 3, L.winMax)), lose = events(losing);
    if (win.points <= lose.points) {
      win = events(Math.min(66, lose.points + Math.max(3, margin)));
      if (win.points <= lose.points) win = {points: lose.points + 3, events: lose.events.concat([3])};
    }
    return {win: win, lose: lose};
  }

  function homeChance(homeStars, awayStars, name, o) {
    var L = level(name), gap = (stars(homeStars) - stars(awayStars)) * 4 + (o && o.neutral ? 0 : L.home);
    return 1 / (1 + Math.exp(-L.k * gap));
  }

  function game(homeStars, awayStars, name, o) {
    o = o || {};
    var r = typeof o.rng === 'function' ? o.rng : Math.random;
    var homeWins = r() < homeChance(homeStars, awayStars, name, o);
    var s = scores(homeWins ? homeStars : awayStars, homeWins ? awayStars : homeStars, name, r);
    return {home: (homeWins ? s.win : s.lose).points, away: (homeWins ? s.lose : s.win).points, homeWins: homeWins};
  }

  var api = {LEVELS: LEVELS, events: events, scores: scores, homeChance: homeChance, game: game};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.RBC27SimCore = api;
})(typeof window !== 'undefined' ? window : null);
