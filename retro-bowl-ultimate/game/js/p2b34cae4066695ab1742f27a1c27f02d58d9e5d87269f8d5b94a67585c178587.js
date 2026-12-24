/* College rankings (dynasty). A loss drops a team a set number of places,
 * the way a real poll moves, instead of a fixed number of points; a record
 * floor keeps teams behind ones with clearly better records; the playoff
 * committee reorders the top 12.
 * Permanent (the debug off-switches were retired, Dec 2026).
 *
 * Console: RBC27Debug_pollLog().
 */
(function (root) {
  'use strict';
  if (!root || root.__rbc27Rankings) return;
  root.__rbc27Rankings = true;

  function list(asset) {
    try { return root.GetWithArray(root.YYASSET_REF(asset)) || []; } catch (_) { return []; }
  }
  function master() { try { return list(0x62)[0] || null; } catch (_) { return null; } }

  // A loss drops you a set number of places. Native rankings
  // are a running points total: a win adds the beaten team's offense+defense
  // and a loss often only about -5. Week by week that sorts teams by record
  // much like a real poll, but the cost of a loss is fixed in points while
  // the gaps between teams are not. Early on the top teams are a few points
  // apart, so a loss can send a top-5 team into the 40s; late in the season
  // the leaders are dozens of points clear, so #1 can lose and stay #1.
  // With this on, a loss costs places instead of points, the way voters
  // treat it. Each loss is noted when it happens; once the week's results
  // are in (when the rankings are next sorted, or the next week starts), the
  // loser is placed that many places below where it started the week, among
  // everyone else's new totals. Fewer places for losing to a top team or by
  // a touchdown or less, more for an upset or a blowout. Wins are unchanged.
  // Postseason games keep the native rule (rankings are frozen then anyway).
  // A loss to a team from a level up (FCS to FBS, D2 to FCS) costs places
  // too, but only a few: voters expect it (seen: undefeated FCS #1 Montana
  // State lost to unranked Ole Miss and fell to #13 under the native points,
  // because the FCS leaders were only a few points apart).
  var POLL_DROP = [[5, 6], [10, 7], [25, 9], [50, 11], [Infinity, 14]]; // [winner's place up to, places]
  var POLL_DROP_LOWER = 16;
  var POLL_DROP_UPPER = 2; // a loss to a team from a level up: 1 within a touchdown, 2, or 3 in a 24+ point blowout
  function teamField2(t, k) { return root.ds_map_find_value(t, k); }
  function teamTier(t) { try { var m = master(); return Number(root.gml_Script_s_get_subdivision(m, m, t)); } catch (_) { return NaN; } }
  function pollPoints(t) { return Number(teamField2(t, 'ranking_points')) || 0; }
  function pollOrder(m, tier) {
    var teams = Array.prototype.slice.call(root.gml_Script_s_get_team_list_by_tier(m, m, tier) || []);
    return teams.sort(function (x, y) { return pollPoints(y) - pollPoints(x); });
  }
  function pollPlaces(winnerPlace, tierGap, margin) {
    var places = 0;
    if (tierGap < 0) return POLL_DROP_UPPER + (margin <= 7 ? -1 : margin >= 24 ? 1 : 0);
    if (tierGap > 0) places = POLL_DROP_LOWER;
    else for (var i = 0; i < POLL_DROP.length; i++) if (winnerPlace <= POLL_DROP[i][0]) { places = POLL_DROP[i][1]; break; }
    if (margin <= 7) places -= 1; else if (margin >= 24) places += 2;
    return Math.max(2, places);
  }
  // Place every loser noted in this tier (all of them, or only those from
  // weeks before `beforeWeek`), best starting place first.
  function pollFlush(m, tier, beforeWeek) {
    var order = pollOrder(m, tier), pending = [];
    for (var i = 0; i < order.length; i++) {
      var t = order[i], wk = Number(teamField2(t, 'rb_poll_wk')) || 0;
      if ((Number(teamField2(t, 'rb_poll_drop')) || 0) > 0 && (beforeWeek == null || wk < beforeWeek)) pending.push(t);
    }
    pending.sort(function (x, y) { return Number(teamField2(x, 'rb_poll_from')) - Number(teamField2(y, 'rb_poll_from')); });
    for (var j = 0; j < pending.length; j++) {
      var l = pending[j];
      var others = pollOrder(m, tier).filter(function (t) { return t !== l; });
      var k = Math.min(others.length, Number(teamField2(l, 'rb_poll_from')) - 1 + Number(teamField2(l, 'rb_poll_drop')));
      var pts = !others.length ? pollPoints(l) : k <= 0 ? pollPoints(others[0]) + 1 :
        k >= others.length ? pollPoints(others[others.length - 1]) - 1 :
        (pollPoints(others[k - 1]) + pollPoints(others[k])) / 2;
      root.ds_map_set(l, 'ranking_points', pts);
      root.ds_map_set(l, 'ranking_points_season', pts);
      root.ds_map_set(l, 'rb_poll_drop', 0);
    }
  }
  // Places are counted from where a team stood before the week's first game,
  // not after the games already played that week reshuffled the order.
  function pollStartPlace(m, t, tier, week) {
    var key = Number(m.gmlyear) * 100 + week;
    if (Number(teamField2(t, 'rb_poll_snap')) !== key) {
      var order = pollOrder(m, tier);
      for (var i = 0; i < order.length; i++) {
        if (Number(teamField2(order[i], 'rb_poll_snap')) === key) continue;
        root.ds_map_set(order[i], 'rb_poll_snap', key);
        root.ds_map_set(order[i], 'rb_poll_start', i + 1);
      }
    }
    return Number(teamField2(t, 'rb_poll_start')) || 0;
  }
  var pollLog = [];
  var originalFixRank = root.gml_Script_s_co_update_fix_rank;
  if (typeof originalFixRank === 'function') {
    root.gml_Script_s_co_update_fix_rank = function (inst, other, fix) {
      var m = master(), game = null;
      try {
        if (m && fix != null && fix !== -4) {
          var week = Number(root.ds_map_find_value(fix, 'week'));
          var as = Number(root.ds_map_find_value(fix, 'away_score')), hs = Number(root.ds_map_find_value(fix, 'home_score'));
          if (as !== hs && week < Number(m.gmlfirst_week_postseason) + Number(m.gmlextra_weeks_endofseason)) {
            var away = root.gml_Script_s_get_team_by_id(m, m, root.ds_map_find_value(fix, 'away_team'));
            var home = root.gml_Script_s_get_team_by_id(m, m, root.ds_map_find_value(fix, 'home_team'));
            var w = as > hs ? away : home, l = as > hs ? home : away;
            var lt = teamTier(l), wt = teamTier(w);
            // A higher tier number is a lower level (wt < lt: the winner is
            // from a level up). Every regular-season loss is placed.
            if (Number.isFinite(wt) && Number.isFinite(lt)) {
              pollFlush(m, lt, week);
              if (wt !== lt) pollFlush(m, wt, week);
              var lp = pollStartPlace(m, l, lt, week), wp = wt === lt ? pollStartPlace(m, w, lt, week) : 0;
              if (lp > 0) game = {w: w, l: l, lp: lp, wp: wp, week: week,
                places: pollPlaces(wp, wt - lt, Math.abs(as - hs))};
            }
          }
        }
      } catch (e) { game = null; try { console.warn('[RBC27 poll]', e); } catch (_) {} }
      var result = originalFixRank.apply(this, arguments);
      if (game) {
        try {
          var g = game;
          root.ds_map_set(g.l, 'rb_poll_from', g.lp);
          root.ds_map_set(g.l, 'rb_poll_drop', g.places);
          root.ds_map_set(g.l, 'rb_poll_wk', g.week);
          if (pollLog.length > 3000) pollLog.shift();
          pollLog.push({week: g.week, winner: teamField2(g.w, 'name'), wp: g.wp, loser: teamField2(g.l, 'name'), lp: g.lp, places: g.places});
        } catch (e) { try { console.warn('[RBC27 poll]', e); } catch (_) {} }
      }
      return result;
    };
  }
  // Record floor. The win bank pays each win the beaten team's strength
  // (plus a bonus for SEC / Power 4 opponents) while a loss costs a set
  // number of places once. Teams that play strong schedules earn ~20
  // points a win against ~12 for everyone else, and the gaps around
  // #5-#20 are only a few points, so a win or two buys the places back:
  // seen a 6-4 Tennessee at #6 and a 5-4 Auburn at #10. Voters compare
  // records first, so after the week's losses are placed nobody may sit
  // above a team with RECORD_GAP fewer losses, and from FLOOR_STRICT
  // losses on, above any team with fewer losses. In FBS only Power 4
  // teams and Notre Dame count against a Power 4 team (an unbeaten Group
  // of 5 side doesn't push a two-loss SEC team down); in FCS and below
  // every team counts. Teams that have to move keep their order and drop
  // to just below the last team they must trail, by lowering their points
  // (as the poll does), so later wins build from there.
  var RECORD_GAP = 2, FLOOR_STRICT = 4;
  function recordFloor(m, tier) {
    if (Number(m.gmlweek) >= Number(m.gmlfirst_week_postseason) + Number(m.gmlextra_weeks_endofseason)) return;
    var order = pollOrder(m, tier), n = order.length;
    if (n < 2) return;
    var info = order.map(function (t) {
      return {t: t, l: Number(teamField2(t, 'losses')) || 0, major: !!m.rbHS || tier !== 1 || isMajorTeam(teamField2(t, 'conference'), teamField2(t, 'name'))};
    });
    var most = 0;
    for (var i = 0; i < n; i++) most = Math.max(most, info[i].l);
    // Teams still to place, counted by losses: all of them, and majors.
    var left = [], leftMajor = [];
    for (var c = 0; c <= most; c++) { left.push(0); leftMajor.push(0); }
    info.forEach(function (x) { left[x.l]++; if (x.major) leftMajor[x.l]++; });
    // Does any team still to place have to rank above x?
    function blocked(x) {
      var counts = x.major ? leftMajor : left;
      var limit = x.l >= FLOOR_STRICT ? x.l - 1 : x.l - RECORD_GAP;
      for (var k = 0; k <= limit; k++) if (counts[k] > 0) return true;
      return false;
    }
    var placed = [], waiting = info.slice(), moved = false;
    while (waiting.length) {
      var pick = 0;
      while (pick < waiting.length - 1 && blocked(waiting[pick])) pick++;
      if (pick) moved = true;
      var x = waiting.splice(pick, 1)[0];
      left[x.l]--; if (x.major) leftMajor[x.l]--;
      placed.push(x);
    }
    if (!moved) return;
    var prev = Infinity;
    for (var j = 0; j < placed.length; j++) {
      var pts = pollPoints(placed[j].t);
      if (pts >= prev) {
        pts = prev - .01;
        root.ds_map_set(placed[j].t, 'ranking_points', pts);
        root.ds_map_set(placed[j].t, 'ranking_points_season', pts);
      }
      prev = pts;
    }
  }
  var originalUpdateRankings = root.gml_Script_s_subdivision_update_rankings;
  if (typeof originalUpdateRankings === 'function') {
    root.gml_Script_s_subdivision_update_rankings = function (inst, other, tier) {
      try { var m = master(); if (m) { pollFlush(m, Number(tier)); recordFloor(m, Number(tier)); } }
      catch (e) { try { console.warn('[RBC27 poll]', e); } catch (_) {} }
      var result = originalUpdateRankings.apply(this, arguments);
      try { if (!master()?.rbHS) committeeOrder(master(), Number(tier)); }
      catch (e) { try { console.warn('[RBC27 committee]', e); } catch (_) {} }
      return result;
    };
    if (root.RBC27 && root.RBC27.layer) root.RBC27.layer('s_subdivision_update_rankings', 'dynasty/rankings', originalUpdateRankings);
  }
  // Committee rankings after the regular season (FBS): the poll's win bank
  // lets a 4-loss team that beat a run of ranked conference rivals finish
  // top 5 (seen: 8-4 Texas A&M #3, 13-0 Oregon State #7). The committee
  // order takes the season points (x0.7 outside the Power 4 and Notre Dame,
  // for schedule strength) minus COMMITTEE_LOSS per loss, which is what the
  // CFP field and seeds read. Auto-bids are unchanged.
  var COMMITTEE_LOSS = 40, COMMITTEE_G6 = .7, COMMITTEE_MAX_G5 = 2, COMMITTEE_MAX_LOSS = 4, POWER4 = {2: 1, 4: 1, 5: 1, 11: 1, 14: 1, 16: 1, 17: 1};
  // dynasty/conferences.js owns the Power list; the table is only for tests that load this file alone.
  function isMajorTeam(cnf, name) { var c = root.RBC27Conferences; return !!((c ? c.isPower(cnf) : POWER4[Number(cnf)]) || /\bnotre\s+dame\b/i.test(String(name || ''))); }
  function isMajor(t) { return isMajorTeam(t.gmlcnf_id, t.gmlname); }
  function committeeOrder(m, tier) {
    if (!m || tier !== 1) return;
    if (Number(m.gmlweek) <= Number(m.gmllast_week_regular)) return;
    var data = root.yyInst(m, m, m.gmlsubdiv_data[1]);
    var r = data && data.gmlrankings;
    if (!Array.isArray(r) || r.length < 2) return;
    var score = function (t) {
      return (Number(t.gmlrank_season) || 0) * (isMajor(t) ? 1 : COMMITTEE_G6) - COMMITTEE_LOSS * (Number(t.gmllosses) || 0);
    };
    r.sort(function (a, b) { return score(b) - score(a); });
    // At most two Group of 5 teams inside the top 12 (the top one is an
    // auto-bid). Generated schedules give them about one Power 4 game a
    // year, so several finish unbeaten against weak opposition; the
    // committee ranks the extras just outside the field.
    var g5 = 0, held = [];
    for (var j = 0; j < r.length && j < 12; j++) {
      if (isMajor(r[j])) continue;
      if (++g5 > COMMITTEE_MAX_G5) { held.push(r.splice(j, 1)[0]); j--; }
    }
    if (held.length) Array.prototype.splice.apply(r, [Math.min(12, r.length), 0].concat(held));
    // No team with COMMITTEE_MAX_LOSS+ losses ranks inside the top 12 while
    // a Power 4 team or Notre Dame with fewer losses sits outside it. A
    // 4-loss conference champion still gets its auto-bid from the seeding.
    for (var k = 0; k < r.length && k < 12; k++) {
      if ((Number(r[k].gmllosses) || 0) < COMMITTEE_MAX_LOSS) continue;
      for (var n = 12; n < r.length; n++) {
        if ((Number(r[n].gmllosses) || 0) < COMMITTEE_MAX_LOSS && isMajor(r[n])) {
          var up = r.splice(n, 1)[0], down = r.splice(k, 1, up)[0];
          r.splice(12, 0, down); break;
        }
      }
    }
    var top = r.splice(0, Math.min(12, r.length)).sort(function (a, b) { return score(b) - score(a); });
    Array.prototype.splice.apply(r, [0, 0].concat(top));
    for (var i = 0; i < r.length; i++) {
      r[i].gmlrank_pos = i + 1;
      r[i].gmlrank_s = (i + 1) + '(' + (Number(r[i].gmlrank_pos_prev) || i + 1) + ')';
    }
  }
  root.RBC27Debug_pollLog = function () { return pollLog.slice(); };
  // The poll as the Ranking screen shows it: team maps, best first. Brings
  // the rankings up to date first (the screen does the same).
  function order(m, tier) {
    if (!m || !m.gmlsubdiv_data) return [];
    try { root.gml_Script_s_subdivision_update_rankings(m, m, tier); } catch (_) {}
    var data = root.yyInst(m, m, m.gmlsubdiv_data[tier]);
    var r = data && data.gmlrankings;
    return Array.isArray(r) ? r.map(function (d) { return d && d.gmlteam; }).filter(function (t) { return t != null; }) : [];
  }
  root.RBC27Rankings = {order: order};
})(typeof window !== 'undefined' ? window : globalThis);
