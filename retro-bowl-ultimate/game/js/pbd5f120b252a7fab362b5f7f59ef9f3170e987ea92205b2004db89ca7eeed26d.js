/* RBC27 playoff formats: the plain rules behind the dynasty playoff size
 * (4, 8, 12 or 24 teams). No game calls, so tests/playoff-core.test.cjs can
 * run it in Node. dynasty/playoff-format.js applies it to the game.
 *
 * Who gets in (field):
 *   4   the old College Football Playoff (2014-2023): the top 4 in the
 *       rankings, no automatic bids. Seeds 5-12 go to the four other
 *       New Year's bowls (the old "access bowls"), with a spot held for the
 *       best team from the Group of 6 conferences.
 *   8   the four Power conference champions and the best Group of 6 team,
 *       plus 3 at-large teams.
 *   12  the 2026 format (kept in the compiled game, s_cfp12_get_seed): the
 *       four Power champions, the best Group of 6 team, Notre Dame if top
 *       12, then at-large. Not decided here.
 *   24  the format announced for 2027: the four Power champions and the
 *       best Group of 6 team, plus 19 at-large.
 * Every format is straight-seeded by ranking (2025 rule): an automatic bid
 * gets you in, not a better seed.
 *
 * Where the games are (bracket wiring). Campus games have no city, so the
 * engine plays them at the home team's stadium; bowls are neutral.
 *   4   semifinals at two New Year's bowls (1 v 4, 2 v 3), final.
 *   8   quarterfinals at the four New Year's quarterfinal bowls
 *       (1 v 8, 2 v 7, 3 v 6, 4 v 5), then semifinals and final.
 *   12  first round on campus (seeds 5-8 host 12-9), quarterfinal bowls
 *       against seeds 1-4, semifinals, final.
 *   24  first round on campus (seeds 9-16 host 24-17), second round on
 *       campus (seeds 1-8 host the winners), then the same quarterfinal
 *       bowls, semifinals and final as 12.
 * Semifinals always pair the 1/8 side with the 4/5 side and 2/7 with 3/6.
 * (The compiled data paired 1 with 3 in one of the three bowl rotations.)
 */
var RBC27PlayoffCore = (function () {
  'use strict';
  var SIZES = [4, 8, 12, 24];
  var DEFAULT = 12;
  // Conference title games of the Power 4 (Competitions_CO.txt) and the
  // conference ids their teams can have (active id first, old copies after).
  var POWER_TITLES = [[6001, 14, 2], [6002, 16, 5], [6003, 4], [6008, 17, 11]];
  // Group of 6 conference ids (with legacy MAC / Mountain West ids), as in
  // the compiled 12-team rule.
  var GROUP_OF_6 = [3, 6, 8, 9, 10, 12, 13, 15];
  // Competition ids. First round: 3100-3103 in the data, 3104-3107 added for
  // 24 teams. Second round (24 only): 3110-3117, hosted by seeds 1-8.
  var FIRST_ROUND = [3100, 3101, 3102, 3103, 3104, 3105, 3106, 3107];
  var SECOND_ROUND = [3110, 3111, 3112, 3113, 3114, 3115, 3116, 3117];

  function size(n) { n = Number(n); return SIZES.indexOf(n) >= 0 ? n : DEFAULT; }
  function next(n) { return SIZES[(SIZES.indexOf(size(n)) + 1) % SIZES.length]; }

  // rankings: [{uid, cnf, name}] best first. champs: Power champion uids
  // (a missing one is replaced by that conference's best ranked team by the
  // caller). Returns {seeds: [uid, ...] (size long, seed 1 first),
  // bowls: [uid, ...] (4 teams only: seeds 5-12 for the other bowls)}.
  function field(n, rankings, champs) {
    n = size(n);
    var order = new Map();
    rankings.forEach(function (t, i) { order.set(Number(t.uid), i); });
    function bestG6(skip) {
      for (var i = 0; i < rankings.length; i++) {
        var u = Number(rankings[i].uid);
        if (GROUP_OF_6.indexOf(Number(rankings[i].cnf)) >= 0 && !(skip && skip.has(u))) return u;
      }
      return -1;
    }
    function fill(protectedIds, count, skip) {
      var picked = new Set();
      protectedIds.forEach(function (u) { if (order.has(u) && !(skip && skip.has(u)) && picked.size < count) picked.add(u); });
      for (var i = 0; i < rankings.length && picked.size < count; i++) {
        var u = Number(rankings[i].uid);
        if (!(skip && skip.has(u))) picked.add(u);
      }
      return Array.from(picked).sort(function (a, b) { return order.get(a) - order.get(b); });
    }
    if (n === 4) {
      var seeds = fill([], 4);
      var taken = new Set(seeds);
      var g6 = bestG6(taken);
      return {seeds: seeds, bowls: fill(g6 >= 0 ? [g6] : [], 8, taken)};
    }
    var auto = (champs || []).map(Number).filter(function (u) { return u >= 0; });
    var g = bestG6();
    if (g >= 0) auto.push(g);
    return {seeds: fill(auto, n), bowls: []};
  }

  // The teams a seed tag (tm:majpool_c:N) stands for, in seed order:
  // playoff seeds first, then (4 teams) the access-bowl teams.
  function seedList(f) { return f.seeds.concat(f.bowls); }

  // Bracket wiring. native: {cid: {src1, src2, cat, active}} as loaded from
  // Competitions_CO.txt for every bowl 1000-3999 and round game 3100-3117.
  // Returns {cid: {src1, src2, cat, active}} for the given size: the
  // quarterfinal bowls are found by their seed tag (tm:majpool_c:1-4), the
  // semifinal bowls by cat 'sf'.
  function wiring(n, native) {
    n = size(n);
    var out = {};
    function set(cid, v) { out[cid] = Object.assign({}, native[cid] || {}, v); }
    function seed(s) { return 'tm:majpool_c:' + s; }
    function win(cid) { return 'tm:c_win:' + cid; }
    // Rounds on campus.
    var r1Host = {}; // host seed -> first round cid
    FIRST_ROUND.forEach(function (cid, i) {
      var host, on = false;
      if (n === 12 && i < 4) { host = 8 - i; on = true; } // 3100 = 12 at 5 ... 3103 = 9 at 8
      if (n === 24) { host = 9 + i; on = true; }          // 3100 = 24 at 9 ... 3107 = 17 at 16
      if (!on) { set(cid, {active: 0}); return; }
      r1Host[host] = cid;
      set(cid, {active: 1, src1: seed((n === 12 ? 17 : 33) - host), src2: seed(host)});
    });
    var r2Host = {}; // seed 1-8 -> second round cid
    SECOND_ROUND.forEach(function (cid, i) {
      if (n !== 24) { set(cid, {active: 0}); return; }
      var host = i + 1;
      r2Host[host] = cid;
      set(cid, {active: 1, src1: win(r1Host[17 - host]), src2: seed(host)});
    });
    // New Year's bowls.
    var qfBySeed = {}, sfs = [];
    Object.keys(native).forEach(function (k) {
      var cid = Number(k), c = native[k];
      if (cid < 1000 || cid >= 4000 || FIRST_ROUND.indexOf(cid) >= 0 || SECOND_ROUND.indexOf(cid) >= 0) return;
      if (c.cat === 'qf') {
        var m = /majpool_c:(\d+)/.exec(String(c.src2) + ' ' + String(c.src1));
        if (m) qfBySeed[cid] = Number(m[1]);
      } else if (c.cat === 'sf') sfs.push(cid);
    });
    // Which quarterfinal bowl feeds which semifinal (same bowl rotation year).
    var qfOf = {}; // seed -> qf cid, per rotation (the cid's thousands)
    Object.keys(qfBySeed).forEach(function (cid) {
      var rot = Math.floor(cid / 1000);
      (qfOf[rot] || (qfOf[rot] = {}))[qfBySeed[cid]] = Number(cid);
    });
    Object.keys(qfBySeed).forEach(function (k) {
      var cid = Number(k), s = qfBySeed[k];
      if (n === 4) set(cid, {src1: seed(13 - s), src2: seed(4 + s), cat: 'b'}); // 12 v 5 ... 9 v 8
      else if (n === 8) set(cid, {src1: seed(9 - s), src2: seed(s), cat: 'qf'});
      else if (n === 12) set(cid, {src1: win(r1Host[9 - s]), src2: seed(s), cat: 'qf'});
      else set(cid, {src1: win(r2Host[9 - s]), src2: win(r2Host[s]), cat: 'qf'});
    });
    sfs.forEach(function (cid) {
      var rot = Math.floor(cid / 1000), q = qfOf[rot] || {};
      var srcs = String(native[cid].src1) + ' ' + String(native[cid].src2);
      // The semifinal that had seed 1's bowl keeps it: 1/8 v 4/5 there,
      // 2/7 v 3/6 in the other one.
      var top = q[1] && srcs.indexOf('c_win:' + q[1]) >= 0;
      var pair = top ? [4, 1] : [3, 2];
      if (n === 4) set(cid, {src1: seed(pair[0]), src2: seed(pair[1])});
      else set(cid, {src1: win(q[pair[0]]), src2: win(q[pair[1]])});
    });
    return out;
  }

  // Short text for the Options button and the debug panel.
  function label(n) { return size(n) + ' TEAMS'; }

  return {SIZES: SIZES.slice(), DEFAULT: DEFAULT, POWER_TITLES: POWER_TITLES, GROUP_OF_6: GROUP_OF_6.slice(),
    FIRST_ROUND: FIRST_ROUND.slice(), SECOND_ROUND: SECOND_ROUND.slice(),
    size: size, next: next, field: field, seedList: seedList, wiring: wiring, label: label};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = RBC27PlayoffCore;
if (typeof window !== 'undefined') window.RBC27PlayoffCore = RBC27PlayoffCore;
