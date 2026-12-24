/* Coach job ladder (dynasty). Coaches move up one level at a time
 * (D2 -> FCS -> Group of 5 -> Power conference/Notre Dame), with a breakout
 * path from G5 to Power, and the coach rating changes at season end follow
 * the ladder rules below. Permanent (the debug off-switch was retired,
 * Dec 2026). Off in pro QB mode and with the engine's own debug flag.
 *
 * Console: RBC27Debug_careerLadder(), RBC27Debug_ladderSeasonEnd(...).
 */
(function (root) {
  'use strict';
  if (!root || root.__rbc27CoachLadder) return;
  root.__rbc27CoachLadder = true;

  function list(asset) {
    try { return root.GetWithArray(root.YYASSET_REF(asset)) || []; } catch (_) { return []; }
  }

  // ---- Job ladder. Native hiring: a team offers you its job when
  // your coach rating >= its offense + defense (1-10 each), 1 in 4 pass at
  // random, and there are no offers after season one. The rating starts at
  // 1, gains +4/+3/+2 for a top-3 conference seed (plus playoff results)
  // and is halved for finishing outside the top 4. Divisions never matter.
  // With this on (the default):
  //  - offers only come from your level or one above
  //    (D2 -> FCS -> Group of 5 FBS -> Power conference/Notre Dame);
  //  - FBS jobs need +2 rating and Power jobs +4 over the team's rating;
  //  - a winning record adds +1 (7-5 pace) or +2 (9-3 pace) at season end;
  //  - finishing outside the top 4 costs 2 points instead of half.
  function careerMaster() { try { return list(0x62)[0] || null; } catch (_) { return null; } }
  function teamField(t, key) { try { return root.ds_map_find_value(t, key); } catch (_) { return undefined; } }
  // Levels come from mod/dynasty/conferences.js (the one conference owner).
  function ladderLevel(t) {
    if(teamField(t,'rb_hs_source'))return 0;
    return root.RBC27Conferences.level(teamField(t, 'conference'), teamField(t, 'uid'));
  }
  function ladderBar(t) { var l = ladderLevel(t); return l === 3 ? 4 : l === 2 ? 2 : 0; }
  var RATING_CAP = 20, BREAKOUT_BAR = 2;
  function teamStrength(t) {
    try {
      var m = careerMaster();
      return Number(root.gml_Script_s_get_team_offense_with_reputation_boost(m, m, t)) +
        Number(root.gml_Script_s_get_team_defense_with_reputation_boost(m, m, t));
    } catch (_) { return 0; }
  }
  // Breakout: a G5 coach who finishes first in the conference with 10+ wins
  // (Napier at Louisiana, Sumrall at Tulane, Cignetti at James Madison) has
  // the Power bar cut from +4 to +2 in the offseason that follows. Stored on
  // the team so it survives a save and reload.
  function ladderBreakout(m) {
    var mine = m.gmlmyteam, year = Number(mine != null ? teamField(mine, 'rb_breakout_year') : NaN);
    return ladderLevel(mine) === 2 && (Number(m.gmlyear) === year || Number(m.gmlyear) === year + 1);
  }
  function ladderActive(m) { return !!(m && !m.gmlqb_mode && !(root.global && root.global.gmldebug)); }
  // The rating a job asks for: the team's rating (offense + defense with
  // reputation, 2-20) plus its ladder bar, capped at the rating cap. Shared
  // with the coach jobs screen (coach-jobs.js) so both use one rule.
  function jobBar(m, team) {
    var bar = ladderBar(team);
    if (bar && ladderLevel(team) === 3 && ladderBreakout(m)) bar = BREAKOUT_BAR;
    if (bar) bar = Math.max(0, Math.min(bar, RATING_CAP - teamStrength(team)));
    return bar;
  }
  root.RBC27CoachLadder = {
    level: ladderLevel,
    // The level you are hired from: your school's, one lower while you are a
    // coordinator (the 'coachLadder.userLevel' modifier, coordinator-start.js).
    userLevel: userLevel,
    requirement: function (team) { var m = careerMaster(); return teamStrength(team) + jobBar(m, team); },
    reachable: function (team) { var m = careerMaster(); return !(m && m.gmlmyteam != null && ladderLevel(team) > userLevel(m) + 1); },
    RATING_CAP: RATING_CAP,
    // Your conference finish (1-4, 0 = outside the top 4): this season's
    // final seed once the regular season is done, else the live standings.
    seed: function (m) {
      m = m || careerMaster();
      var mine = m && m.gmlmyteam;
      if (mine != null && Number(teamField(mine, 'rb_rating_year')) === Number(m.gmlyear)) {
        var s = Number(teamField(mine, 'rb_season_seed'));
        if (Number.isFinite(s)) return s;
      }
      try { return mySeed(m); } catch (_) { return 0; }
    }
  };
  var originalInterested = root.gml_Script_s_team_interested;
  if (typeof originalInterested === 'function') {
    root.gml_Script_s_team_interested = function (inst, other, team) {
      var m = careerMaster();
      if (!ladderActive(m) || !team) return originalInterested.apply(this, arguments);
      if (m.gmlmyteam != null && ladderLevel(team) > userLevel(m) + 1) return false;
      // Reuse every native rule (year, own team, favourite team, the 1-in-4
      // pass) by asking with the rating lowered by this job's extra bar.
      // The bar never pushes the requirement past the rating cap (20), or the
      // best-rated programs could never hire anyone. A breakout season at a
      // G5 school lowers the Power bar for that offseason.
      var bar = jobBar(m, team);
      var rating = m.gmlcoach_rating;
      m.gmlcoach_rating = Number(rating) - bar;
      try { return originalInterested.apply(this, arguments); } finally { m.gmlcoach_rating = rating; }
    };
    if (root.RBC27 && root.RBC27.layer) root.RBC27.layer('s_team_interested', 'dynasty/coach-ladder', originalInterested);
  }
  function userLevel(m) {
    var level = ladderLevel(m.gmlmyteam);
    if (!root.RBC27 || !root.RBC27.modifiers) return level;
    var v = Number(root.RBC27.modifiers('coachLadder.userLevel').apply(level, {master: m}));
    return Number.isFinite(v) ? Math.max(0, Math.min(3, v)) : level;
  }
  function ladderSeasonEnd(before, after, seeded, wins, losses) {
    var rating = seeded ? after : Math.max(1, before - 2);
    var games = wins + losses, pct = games ? wins / games : 0;
    if (games >= 6) rating += pct >= 0.75 ? 2 : pct >= 0.58 ? 1 : 0;
    return Math.max(1, Math.min(20, Math.round(rating)));
  }
  // Season-end coach rating. Native only updates it inside s_end_match, which
  // runs when a game is actually played. Two common cases never get there:
  //  - a bye in the last regular week (about a quarter of teams), and
  //  - a Quick Sim, which goes straight from the pregame screen to the
  //    schedule and results without the match room.
  // So the season-end update now also runs when the schedule processes the
  // last regular week, once per season (rb_rating_year on your team), using
  // the same native rules. Native college postseason games also give no
  // credit (its playoff bonuses are written for the pro bracket), so with the
  // ladder on each postseason win adds +2, credited once per fixture.
  function coachDynasty(m) {
    try { return !!(m && !m.gmlqb_mode && root.gml_Script_s_is_co_mode(m, m) && !(root.global && root.global.gmlexhibition)); }
    catch (_) { return false; }
  }
  function mySeed(m) {
    for (var seed = 1; seed <= 4; seed++)
      if (Number(root.gml_Script_s_get_team_id_by_seed(m, m, m.gmlmyconference, seed)) === Number(m.gmlmyteam_id)) return seed;
    return 0;
  }
  function nativeSeasonEnd(rating, seed) {
    return seed === 1 ? rating + 4 : seed === 2 ? rating + 3 : seed === 3 ? rating + 2 : seed === 4 ? rating : Math.round(rating * 0.5);
  }
  function finishSeasonRating(m, before, source) {
    var mine = m.gmlmyteam, seed = mySeed(m), nativeAfter = Number(m.gmlcoach_rating);
    var wins = Number(teamField(mine, 'wins')) || 0, losses = Number(teamField(mine, 'losses')) || 0;
    if (ladderActive(m)) {
      if (seed === 1 && ladderLevel(mine) === 2 && wins >= 10) root.ds_map_set(mine, 'rb_breakout_year', Number(m.gmlyear));
      m.gmlcoach_rating = ladderSeasonEnd(before, nativeAfter, seed > 0, wins, losses);
    }
    // A coordinator is rated on his unit, not the team's finish
    // (dynasty/coordinator-start.js).
    if (root.RBC27 && root.RBC27.modifiers)
      m.gmlcoach_rating = root.RBC27.modifiers('coachLadder.seasonRating').apply(Number(m.gmlcoach_rating),
        {master: m, before: before, native: nativeAfter, seed: seed, wins: wins, losses: losses});
    root.ds_map_set(mine, 'rb_rating_year', Number(m.gmlyear));
    root.ds_map_set(mine, 'rb_season_seed', seed); // conference finish, read by job-security.js
    ladderLog.push({year: m.gmlyear, source: source, before: before, native: nativeAfter, seed: seed, now: m.gmlcoach_rating});
  }
  // Full time (s_end_match, owned by gameplay/match-end.js): note the rating
  // before the native update, then apply the season-end rules after it.
  if (root.RBC27 && root.RBC27.matchEnd) {
    root.RBC27.matchEnd.listen('dynasty/coach-ladder', {
      before: function () {
        var m = careerMaster();
        try {
          if (coachDynasty(m) && Number(m.gmlweek) === Number(m.gmllast_week_regular) &&
              Number(teamField(m.gmlmyteam, 'rb_rating_year')) !== Number(m.gmlyear))
            return {m: m, before: Number(m.gmlcoach_rating)};
        } catch (_) {}
        return null;
      },
      after: function (ctx, watch) {
        if (!watch) return;
        try { finishSeasonRating(watch.m, watch.before, 'played game'); }
        catch (e) { try { console.warn('[RBC27 ladder]', e); } catch (_) {} }
      }
    });
  }
  var originalDoSchedule = root.gml_Script_s_do_schedule;
  if (typeof originalDoSchedule === 'function') {
    root.gml_Script_s_do_schedule = function () {
      var result = originalDoSchedule.apply(this, arguments);
      try {
        var m = careerMaster();
        if (coachDynasty(m)) {
          var week = Number(m.gmlweek), year = Number(m.gmlyear);
          // Seeds are final once the last regular week has been processed.
          if (week === Number(m.gmllast_week_regular) && Number(teamField(m.gmlmyteam, 'rb_rating_year')) !== year) {
            var before = Number(m.gmlcoach_rating);
            m.gmlcoach_rating = Math.max(1, Math.min(20, nativeSeasonEnd(before, mySeed(m))));
            finishSeasonRating(m, before, 'schedule (quick sim or bye)');
          }
          if (week >= Number(m.gmlfirst_week_postseason) && ladderActive(m)) {
            var fix = root.gml_Script_s_get_human_fixture_by_week(m, m, week);
            if (fix && fix !== -4 && root.ds_map_find_value(fix, 'human_win') === 'win' &&
                Number(root.ds_map_find_value(fix, 'rb_rating_credit')) !== 1) {
              root.ds_map_set(fix, 'rb_rating_credit', 1);
              m.gmlcoach_rating = Math.min(20, Number(m.gmlcoach_rating) + 2);
              ladderLog.push({year: year, source: 'postseason win', week: week, now: m.gmlcoach_rating});
            }
          }
        }
      } catch (e) { try { console.warn('[RBC27 ladder]', e); } catch (_) {} }
      return result;
    };
  }
  var ladderLog = [];
  root.RBC27Debug_careerLadder = function () {
    var m = careerMaster(), out = {on: true, rating: m && m.gmlcoach_rating, log: ladderLog, offers: {D2: 0, FCS: 0, G5: 0, Power: 0}};
    try {
      var names = ['D2', 'FCS', 'G5', 'Power'], tl = m.gmlteamlist;
      for (var i = 0; i < root.ds_list_size(tl); i++) {
        var t = root.ds_list_find_value(tl, i);
        if (root.gml_Script_s_team_interested(m, m, t)) out.offers[names[ladderLevel(t)]]++;
      }
      out.myLevel = names[ladderLevel(m.gmlmyteam)]; out.breakout = ladderBreakout(m);
    } catch (e) { out.error = String(e); }
    return out;
  };
  root.RBC27Debug_ladderSeasonEnd = ladderSeasonEnd;
})(typeof window !== 'undefined' ? window : globalThis);
