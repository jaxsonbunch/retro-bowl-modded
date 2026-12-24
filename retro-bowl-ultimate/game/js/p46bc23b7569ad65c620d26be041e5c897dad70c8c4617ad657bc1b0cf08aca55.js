/*
 * RBC27 fixture rewards: what your team earns from a postseason game it
 * Quick Sims (bowl and title Coaching Credits, the bowl win in your history,
 * the players' CV lines).
 *
 * A game you PLAY pays these in the compiled s_end_match (notification,
 * history record, reward, then the trophy screen). A Quick Sim never runs
 * s_end_match (RetroBowl.js rb_dynasty_quick_sim goes straight to the
 * schedule), so before this file a Quick-Simmed Rose Bowl or national title
 * paid nothing: only the normal post-game coins (1-3, plus 10 in title week)
 * landed, which is why a "5 credit" bowl seemed to pay 3 and a "35 credit"
 * title seemed to pay 10.
 *
 * Fix: when the week's results are in (RBC27.week, before the rollover), if
 * your game this week was Quick Simmed (pregame Quick Sim or the debug
 * season sim), run the same three native scripts s_end_match runs, once.
 * Played games are left alone: they already paid. The trophy screen is not
 * shown for a Quick Sim; the reward news shows on the hub as usual.
 *
 * Title credits: conference title games and Army-Navy carry an "rc"
 * reward for the old scholarship fund. College saves no longer
 * use that fund, so the win paid nothing. The native reward script now pays
 * the same number as Coaching Credits, like the bowls ("cc" rewards). Always
 * on (Keegan, Dec 15: no debug switch). This file owns
 * s_handle_fixture_reward.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || !root.RBC27.week || root.RBC27FixtureRewards) return;
  var RBC27 = root.RBC27, OWNER = 'dynasty/fixture-rewards', DONE = 'rb_fixture_rewards_done';
  // The fixture "difficulty" a Quick Sim writes (played games write the
  // difficulty name instead).
  var QUICK = {'Quick Sim': 1, 'Debug Quick Sim': 1};

  function has(fix, key) { return !!root.ds_map_exists(fix, key); }
  function get(fix, key) { return root.ds_map_find_value(fix, key); }

  function live(id) { return !!(id && id !== -4 && root.ds_exists(id, 1)); }

  // Two maps describe your game, as in s_end_match: your fixture list entry
  // (result, how it was decided) and the season schedule entry (what the
  // game is worth). Returns what it ran, for tests and the console.
  function settle(m) {
    if (!m || !m.gmlco_mode) return null;
    var week = m.gmlweek;
    var mine = root.gml_Script_s_get_human_fixture_by_week(m, m, week);
    var fix = root.gml_Script_s_get_player_schedule_fixture_by_week(m, m, week);
    if (!live(mine) || !live(fix)) return null;
    var result = get(mine, 'human_win');
    if (result !== 'win' && result !== 'loss' && result !== 'tie') return null;
    if (!QUICK[get(mine, 'difficulty')] || Number(get(mine, DONE)) === 1) return null;
    root.ds_map_set(mine, DONE, 1);
    var ran = [];
    if (has(fix, 'notify')) { root.gml_Script_s_handle_fixture_notification(m, m, fix, result); ran.push('notify'); }
    if (has(fix, 'history_rec')) { root.gml_Script_s_handle_fixture_history_record(m, m, fix, result); ran.push('history'); }
    if (has(fix, 'reward')) { root.gml_Script_s_handle_fixture_reward(m, m, fix, result); ran.push('reward'); }
    return ran;
  }

  function titleOn(m) {
    return !!(m && m.gmlco_mode && !m.rbHS && !m.gmlqb_mode && !(RBC27.online && RBC27.online()));
  }
  // An "rcN" win pays N Coaching Credits through the native
  // "cc" branch (its news line and the credit), then the map gets its
  // reward back so the schedule is unchanged.
  if (RBC27.hook) RBC27.hook('s_handle_fixture_reward', OWNER, function (native) {
    return function (inst, other, fix, result) {
      var m = RBC27.master ? RBC27.master() : inst;
      if (result !== 'win' || !titleOn(m) || !live(fix)) return native.apply(this, arguments);
      var reward = String(get(fix, 'reward') || '');
      if (reward.slice(0, 2) !== 'rc') return native.apply(this, arguments);
      var credits = Math.round(Number(reward.slice(2)));
      if (!Number.isFinite(credits) || credits <= 0) return undefined;
      root.ds_map_set(fix, 'reward', 'cc' + credits);
      try { return native.apply(this, arguments); }
      finally { root.ds_map_set(fix, 'reward', reward); }
    };
  });

  RBC27.week.listen(OWNER, {before: function (ctx) {
    try { settle(ctx.master); }
    catch (e) { console.warn('[RBC27 fixture rewards] skipped', e); }
  }});

  root.RBC27FixtureRewards = {settle: settle};
})(typeof window !== 'undefined' ? window : this);
