/* RBC27 portal wants: who enters the transfer portal, and why.
 *
 * Every player has one thing he wants (seeded by his id, so it never
 * changes): the ball, the offense that suits him, playing time, a winner,
 * a bigger stage, or nothing (he's loyal). At season end, how far the season
 * fell short of that want, plus losing, a new head coach and (your players)
 * low morale, makes his unrest. Unrest sets his chance to enter the portal.
 * At most `teamMax` players leave one school (`userMax` yours), so a roster
 * never empties, and starters can leave as well as backups.
 *
 * Where a transfer goes is still the recruiting engine's call
 * (recruit-core.js portalOpen / portalWeek): his want becomes his first
 * preference there, so a player buried at a big program looks for playing
 * time at his level (often a smaller school), and a star at a small school
 * looks for a bigger stage.
 *
 * Plain code (no GameMaker, no DOM, no Math.random): tests in
 * tests/portal-wants.test.cjs, and tools can run it in Node.
 *
 *   PortalWants.want(ref, pos)          'ball' | 'scheme' | 'time' | 'win' | 'stage' | 'loyal'
 *   PortalWants.league(players)         national baselines from every player's season:
 *                                       {touches: {POS: median per game}, pass: median team pass share}
 *   PortalWants.unrest(player, team, base, o) -> {score 0-1, why}
 *   PortalWants.combine(want, unmet, {pct, newCoach, attitude}) -> {score, want, why}
 *       player {ref, pos, stars, games, touches, redshirt, attitude (0-100, yours only, or null)}
 *       team   {games, pct (win share), pass (pass share of plays, or null), median (roster median stars),
 *               prestige, newCoach}
 *   PortalWants.chance(score, o)        his chance to enter this offseason
 *   PortalWants.entrants(list, o, roll) list = [{player, team, user, score, why}] for every
 *                                       eligible player; roll(key) -> 0-1. Picks who enters,
 *                                       at most teamMax per school (userMax yours).
 *   PortalWants.WHY / WHY_SHORT         words for the screens
 */
(function (root) {
  'use strict';

  var DEFAULTS = {
    base: 0.05,      // chance for a perfectly happy player (a fresh start)
    spread: 1.1,     // extra chance at full unrest (scaled by unrest squared)
    teamMax: 3,      // most players one CPU school loses a year
    userMax: 3,      // most of yours
    minStars: 2      // one-star players don't get offers, so they don't leave
  };
  function opts(o) {
    var out = {};
    Object.keys(DEFAULTS).forEach(function (k) { out[k] = o && o[k] != null && isFinite(o[k]) ? Number(o[k]) : DEFAULTS[k]; });
    return out;
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function hash(text) {
    var h = 2166136261;
    text = String(text);
    for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function unit(key) { var x = hash(key); x ^= x >>> 15; x = Math.imul(x, 2246822519); x ^= x >>> 13; return (x >>> 0) / 4294967296; }

  var SKILL = {QB: 1, RB: 1, WR: 1, TE: 1};
  // What players at a position tend to want (shares add to 1).
  var WANTS = {
    skill: [['ball', .30], ['scheme', .22], ['win', .10], ['stage', .14], ['time', .08], ['loyal', .16]],
    other: [['time', .38], ['win', .18], ['stage', .18], ['loyal', .26]]
  };
  function want(ref, pos) {
    var list = SKILL[pos] ? WANTS.skill : WANTS.other, u = unit('rbc27-want:' + ref);
    for (var i = 0; i < list.length; i++) { u -= list[i][1]; if (u < 0) return list[i][0]; }
    return 'loyal';
  }

  function median(v) {
    if (!v.length) return null;
    var s = v.slice().sort(function (a, b) { return a - b; }), n = s.length >> 1;
    return s.length % 2 ? s[n] : (s[n - 1] + s[n]) / 2;
  }
  // players: [{pos, games, touches}], teams: [{pass}] -> baselines.
  function league(players, teams) {
    var by = {};
    (players || []).forEach(function (p) {
      if (!SKILL[p.pos] || !(p.games >= 4)) return;
      (by[p.pos] = by[p.pos] || []).push(p.touches / p.games);
    });
    var touches = {};
    Object.keys(by).forEach(function (k) { touches[k] = median(by[k]); });
    var pass = median((teams || []).map(function (t) { return t.pass; }).filter(function (v) { return v != null && isFinite(v); }));
    return {touches: touches, pass: pass == null ? 0.5 : pass};
  }

  // How far the season fell short of what he wants, 0-1.
  function unmet(w, player, team, base) {
    var games = Math.max(1, Number(team.games) || 0);
    var played = player.redshirt ? 0.8 : clamp((Number(player.games) || 0) / games, 0, 1);
    var lean = team.pass == null ? 0 : team.pass - base.pass;
    var buried = (Number(team.median) || 0) - (Number(player.stars) || 0) >= 1;
    switch (w) {
      case 'ball': {
        var per = played > 0 && player.games > 0 ? (Number(player.touches) || 0) / player.games : 0;
        var norm = base.touches && base.touches[player.pos];
        if (!norm) return 0;
        return clamp((0.85 - per / norm) / 0.6, 0, 1);
      }
      case 'scheme':
        if (player.pos === 'RB') return clamp(lean / 0.08, 0, 1);       // a back on a passing team
        return clamp(-lean / 0.08, 0, 1);                                 // a receiver or QB on a running team
      case 'time':
        return clamp((0.8 - played) / 0.5, 0, 1) * 0.7 + (buried ? 0.5 : 0);
      case 'win':
        return clamp((0.5 - (Number(team.pct) || 0)) / 0.35, 0, 1);
      case 'stage':
        return clamp(((Number(player.stars) || 0) * 20 + 5 - (Number(team.prestige) || 50)) / 30, 0, 1);
      default:
        return 0;
    }
  }
  var WHY = {ball: 'WANTED THE BALL MORE', scheme: 'WANTED A DIFFERENT OFFENSE', time: 'WANTED PLAYING TIME', win: 'WANTED TO WIN',
    stage: 'WANTED A BIGGER STAGE', coach: 'LEFT AFTER THE COACHING CHANGE', morale: 'UNHAPPY IN THE LOCKER ROOM',
    promise: 'COACH MISSED HIS CARRIES PROMISE', targetPromise: 'COACH MISSED HIS TARGETS PROMISE',
    qbRole: 'WANTS A CHANCE TO START AT QB', loyal: 'WANTED A FRESH START',
    // Reasons a coach decision card can leave behind (dynasty/dilemmas.js
    // records them through the portalUnrest modifier), so the portal screen
    // names the week that started it rather than a generic want.
    tampered: 'ANOTHER SCHOOL GOT IN HIS EAR', depth: 'LOST HIS SPOT ON THE DEPTH CHART', nil: 'WANTED A BIGGER NIL DEAL',
    trust: 'LOST TRUST IN THE COACH', role: 'WANTED A BIGGER ROLE', home: 'WANTED TO BE CLOSER TO HOME'};
  var WHY_SHORT = {ball: 'BALL', scheme: 'OFFENSE', time: 'TIME', win: 'WINNING', stage: 'STAGE', coach: 'COACH', morale: 'MORALE',
    promise: 'MISSED PROMISE', targetPromise: 'MISSED PROMISE', qbRole: 'WANTS TO START', loyal: 'FRESH START',
    tampered: 'TAMPERING', depth: 'LOST HIS SPOT', nil: 'NIL', trust: 'TRUST', role: 'ROLE', home: 'HOME'};
  // His scheme want, in the words that fit his position.
  function whyText(why, pos) {
    if (why === 'scheme') return pos === 'RB' ? 'WANTED A RUNNING OFFENSE' : 'WANTED A PASSING OFFENSE';
    if (why === 'ball') return pos === 'QB' ? 'WANTED MORE THROWS' : pos === 'RB' ? 'WANTED MORE CARRIES' : 'WANTED MORE TARGETS';
    return WHY[why] || '';
  }

  // His unrest from what his want missed by (u, from unmet) and the rest of
  // his situation: ctx {pct, newCoach, attitude (yours only, or null)}.
  function combine(w, u, ctx) {
    ctx = ctx || {};
    var parts = [[w, 0.62 * clamp(Number(u) || 0, 0, 1)]];
    if (ctx.newCoach) parts.push(['coach', 0.3]);
    var pct = ctx.pct == null ? 0.5 : Number(ctx.pct);
    if (w !== 'win' && pct < 0.3) parts.push(['win', 0.1 * (0.3 - pct) / 0.3]);
    var att = ctx.attitude;
    if (att != null && isFinite(att)) {
      if (att < 60) parts.push(['morale', 0.4 * (60 - att) / 60]);
      else if (att >= 85) parts.push(['loyal', -0.12]);
    }
    if (w === 'loyal') parts.push(['loyal', -0.1]);
    var score = clamp(parts.reduce(function (a, x) { return a + x[1]; }, 0), 0, 1);
    var top = parts.filter(function (x) { return x[1] > 0; }).sort(function (a, b) { return b[1] - a[1]; })[0];
    return {score: Math.round(score * 1000) / 1000, want: w, why: top ? top[0] : w};
  }
  function unrest(player, team, base, o) {
    var w = want(player.ref, player.pos);
    return combine(w, unmet(w, player, team, base || {touches: {}, pass: 0.5}), {pct: team.pct, newCoach: team.newCoach, attitude: player.attitude});
  }
  function chance(score, o) {
    o = opts(o);
    return clamp(o.base + o.spread * score * score, 0, 0.95);
  }
  // list: [{key, uid, user, score, stars}]; roll(key) -> 0-1 (seeded per save
  // and season by the caller). Unhappiest first within a school, so the cap
  // keeps the ones who wanted out most.
  function entrants(list, o, roll, adjustChance) {
    o = opts(o);
    var byTeam = {}, out = [];
    (list || []).forEach(function (x) {
      if ((Number(x.stars) || 0) < o.minStars) return;
      var risk = chance(x.score, o);
      if (adjustChance) risk = adjustChance(risk, x);
      if (roll(x.key) >= risk) return;
      (byTeam[x.uid] = byTeam[x.uid] || []).push(x);
    });
    Object.keys(byTeam).forEach(function (uid) {
      var l = byTeam[uid].sort(function (a, b) { return b.score - a.score || (a.key < b.key ? -1 : 1); });
      out = out.concat(l.slice(0, l[0].user ? o.userMax : o.teamMax));
    });
    return out;
  }
  // His want as a recruiting preference (recruit-core PREFS): where he looks.
  var PREF = {ball: 'playing', scheme: 'playing', time: 'playing', win: 'winning', stage: 'prestige', coach: 'stability', morale: 'atmosphere',
    promise: 'playing', targetPromise: 'playing', qbRole: 'playing', loyal: 'playing',
    // Tampering and NIL chase the bigger program; lost trust looks for a
    // steady staff; a lost spot or a small role looks for snaps; a homesick
    // freshman looks close to home.
    tampered: 'prestige', depth: 'playing', nil: 'prestige', trust: 'stability', role: 'playing', home: 'home'};

  // The same reason in 13 letters or fewer, for the narrow frames (THIS WEEK
  // warning, the PORTAL frame).
  function watchText(why, pos) {
    if (why === 'ball') return pos === 'QB' ? 'WANTS THROWS' : pos === 'RB' ? 'WANTS CARRIES' : 'WANTS TARGETS';
    if (why === 'scheme') return pos === 'RB' ? 'WANTS TO RUN' : 'WANTS TO PASS';
    if (why === 'promise' || why === 'targetPromise') return 'PROMISE MISSED';
    if (why === 'qbRole') return 'WANTS TO START';
    return {time: 'PLAYING TIME', win: 'WANTS TO WIN', stage: 'BIGGER STAGE', coach: 'NEW COACH', morale: 'LOW MORALE', loyal: 'RESTLESS',
      tampered: 'TAMPERING', depth: 'LOST HIS SPOT', nil: 'WANTS NIL', trust: 'LOST TRUST', role: 'WANTS A ROLE', home: 'HOMESICK'}[why] || '';
  }
  var api = {DEFAULTS: DEFAULTS, options: opts, want: want, league: league, unmet: unmet, unrest: unrest, combine: combine, chance: chance,
    entrants: entrants, watchText: watchText, WHY: WHY, WHY_SHORT: WHY_SHORT, whyText: whyText, PREF: PREF, hash: hash, unit: unit};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.RBC27PortalWants = api;
})(typeof window !== 'undefined' ? window : null);
