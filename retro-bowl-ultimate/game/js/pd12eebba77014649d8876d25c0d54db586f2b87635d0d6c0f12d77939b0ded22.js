/* RBC27 morale for 24-man college rosters. Permanent (the debug off-switch
 * 'moraleRoles' was retired, Dec 2026); the debug readout still shows what
 * the native rule would have given.
 *
 * Native rule (s_match_rating_effect_on_morale): after every PLAYED game
 * each active player's attitude moves by lerp(-5, +2, matchRating / 10),
 * so a player needs a match rating of about 7.1 just to break even. The
 * rating only counts that player's own box score (catches, yards, tackles,
 * completions while on the field for linemen). Team morale is the plain
 * average of every roster player's attitude plus the staff.
 *
 * Retro Bowl rosters held 10-12 players, so each one got a big share of
 * the team's stats. RBC27 plays 24 starters: the same catches and tackles
 * are split across 3 WRs, 5 OL, 4 DL, 3 LBs and 4 DBs, and the punter has
 * no stat the formula reads at all. Most players finish below 7.1 every
 * week even when the team wins, so team morale slides about 2 points a
 * game. Quick Sim never runs the rule, so only played games drain morale.
 *
 * With this on (college mode only):
 *  - each role's rating is scaled back up to the share a native player
 *    would have had (WR/TE x1.3, LB/DB/S x1.6, DL x2.2), the punter is
 *    neutral, and linemen are rated on completions and half the sacks
 *    (native charges every sack in full to each of the five OL);
 *  - a win adds +1.5 to every active player and a loss costs 0.5, so a
 *    .500 team holds steady and a winning team slowly climbs;
 *  - one game moves a player by at most -4..+4;
 *  - a backup who did not play loses 2 instead of 5;
 *  - an unhappy player (attitude 15 or lower) only drags down his own side
 *    of the ball after a loss, not all 24 starters;
 *  - the coach's postmatch press interview grades its player on the same
 *    role scale (RBC27.modifiers('postmatch.rating')), so "poor play"
 *    questions follow a poor game, not an ordinary one split 24 ways.
 *
 * RBC27Debug_morale() returns the last game's breakdown (native and new
 * change for every player) either way.
 */
(function (root) {
  'use strict';
  if (!root || root.__rbc27MoraleRoles) return;
  root.__rbc27MoraleRoles = true;

  function master() {
    try { return root.GetWithArray(root.YYASSET_REF(0x62))[0] || null; } catch (_) { return null; }
  }
  function get(p, k) { try { return root.ds_map_find_value(p, k); } catch (_) { return undefined; } }
  function num(p, k) { var v = Number(get(p, k)); return Number.isFinite(v) ? v : 0; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function lerpAmt(r) { return -5 + 7 * (r / 10); }
  function collegeOn(m) {
    try { return !!(m && root.gml_Script_s_is_co_mode(m, m) && !m.gmlqb_mode && !(root.global && root.global.gmlexhibition)); }
    catch (_) { return false; }
  }

  var NATIVE_ROLE = {1: 'QB', 2: 'RB', 3: 'TE', 4: 'WR', 5: 'OL', 6: 'DL', 7: 'LB', 8: 'DB', 9: 'S', 10: 'K'};
  function role(p) {
    var pos = num(p, 'position'), tag = String(get(p, 'rb_depth_pos') || '');
    if (pos === 10) return tag === 'P' ? 'P' : 'K';
    if (pos === 4) return 'WR';
    if (tag === 'OLB' || tag === 'MLB' || pos === 7) return 'LB';
    return NATIVE_ROLE[pos] || tag || 'DB';
  }
  var SCALE = {QB: 1, RB: 1, K: 1, WR: 1.3, TE: 1.3, DL: 2.2, LB: 1.6, DB: 1.6, S: 1.6};
  var NEUTRAL = 50 / 7; // the rating where lerp(-5, 2, r/10) is 0

  function lengthMult(m) {
    var l = Number(m && m.gmlop_matchlength);
    return l === -1 ? 1.33 : l === 1 ? 0.66 : l === 3 ? 2 / 5 : 1;
  }
  function roleRating(m, p, nativeRating) {
    var r = role(p);
    if (r === 'P') return NEUTRAL;
    if (r === 'OL') return (0.4 * num(p, 'stat_complete') - 0.5 * num(p, 'stat_sacks')) * lengthMult(m);
    return nativeRating * (SCALE[r] || 1);
  }

  var lastResult = 0, report = null;
  function resultBonus() { return lastResult > 0 ? 1.5 : lastResult < 0 ? -0.5 : 0; }
  // Full time (s_end_match, owned by gameplay/match-end.js): remember the
  // result for the morale update that follows.
  if (root.RBC27 && root.RBC27.matchEnd) {
    root.RBC27.matchEnd.listen('dynasty/morale-roles', {
      before: function (ctx) { lastResult = Number(ctx.outcome) || 0; }
    });
  }

  var originalMatchEffect = root.gml_Script_s_match_rating_effect_on_morale;
  if (typeof originalMatchEffect === 'function') {
    root.gml_Script_s_match_rating_effect_on_morale = function (inst, other) {
      var m = master();
      if (!collegeOn(m) || !m.gmlroster || !root.ds_exists(m.gmlroster, 2))
        return originalMatchEffect.apply(this, arguments);
      var rows = [], roster = m.gmlroster;
      var before = root.gml_Script_s_get_morale(m, m);
      for (var i = 0; i < root.ds_list_size(roster); i++) {
        var p = root.ds_list_find_value(roster, i);
        if (!p || !root.ds_exists(p, 1)) continue;
        var att = num(p, 'attitude'), backup = !!get(p, 'backup');
        var playing = !backup && num(p, 'condition') > 0 && !root.gml_Script_s_player_benched(m, m, p);
        if (!backup && !playing) continue;
        var rating = playing ? Number(root.gml_Script_s_get_match_rating(m, m, p)) || 0 : 0;
        var nativeAmt = backup ? -5 : lerpAmt(rating);
        var newAmt = backup ? -2 : clamp(lerpAmt(roleRating(m, p, rating)) + resultBonus(), -4, 4);
        if (root.RBC27) newAmt = root.RBC27.modifiers('morale.gameChange').apply(newAmt,
          {master:m, player:p, playing:playing, result:lastResult});
        rows.push({name: String(get(p, 'lname') || ''), role: role(p), attitude: att,
          rating: Math.round(rating * 10) / 10, native: Math.round(nativeAmt * 10) / 10,
          roles: Math.round(newAmt * 10) / 10});
        root.ds_map_set(p, 'attitude', clamp(att + newAmt, 1, 100));
      }
      var avg = function (k) { return rows.length ? rows.reduce(function (a, r) { return a + r[k]; }, 0) / rows.length : 0; };
      report = {toggle: true, result: lastResult, players: rows.length,
        nativeAvg: Math.round(avg('native') * 100) / 100, rolesAvg: Math.round(avg('roles') * 100) / 100,
        moraleBefore: before, moraleAfter: root.gml_Script_s_get_morale(m, m), rows: rows};
    };
  }

  function positiveCoach(m, side) {
    var staff = root.gml_Script_s_get_staff(m, m, side);
    return staff && staff !== -4 && root.ds_exists(staff, 1) && num(staff, 'trait') === 8 ? staff : null;
  }
  var RBC27 = root.RBC27, OWNER = 'dynasty/morale-roles';
  if (RBC27 && RBC27.hook) {
    RBC27.hook('s_training_regime_effect_on_morale', OWNER, function (native) {
      return function () {
        var m = master();
        if (!collegeOn(m) || m.rbHS || RBC27.online() || !root.ds_exists(m.gmlroster, 2))
          return native.apply(this, arguments);
        var protectOffense = Number(m.gmltraining_reg_of) === 3 && positiveCoach(m, 102);
        var protectDefense = Number(m.gmltraining_reg_df) === 3 && positiveCoach(m, 101);
        if (!protectOffense && !protectDefense) return native.apply(this, arguments);
        var roster = m.gmlroster, protectedPlayers = [];
        for (var i = 0; i < root.ds_list_size(roster); i++) {
          var p = root.ds_list_find_value(roster, i);
          if (!p || !root.ds_exists(p, 1)) continue;
          var condition = num(p, 'condition');
          var protect = root.gml_Script_s_is_offensive_player(m, m, p) ? protectOffense : protectDefense;
          if (protect && condition > 0 && condition <= 40)
            protectedPlayers.push({player: p, morale: num(p, 'attitude')});
        }
        var result = native.apply(this, arguments);
        protectedPlayers.forEach(function (entry) {
          if (num(entry.player, 'attitude') < entry.morale)
            root.ds_map_set(entry.player, 'attitude', entry.morale);
        });
        return result;
      };
    });
    // The old trait skips the entire injury-morale roll, including gains.
    // Run the usual roll for both sides now that Positive protects tired players.
    RBC27.hook('s_injury_effect_on_attitude', OWNER, function (native) {
      return function () {
        var m = master();
        if (!collegeOn(m) || m.rbHS || RBC27.online()) return native.apply(this, arguments);
        var staff = [102, 101].map(function (side) { return positiveCoach(m, side); }).filter(Boolean);
        var traits = staff.map(function (coach) { return get(coach, 'trait'); });
        try {
          staff.forEach(function (coach) { root.ds_map_set(coach, 'trait', 0); });
          return native.apply(this, arguments);
        } finally {
          staff.forEach(function (coach, i) { root.ds_map_set(coach, 'trait', traits[i]); });
        }
      };
    });
  }

  // Native: if ANY player has attitude <= 15 after a loss or bye week,
  // every teammate above 30 loses 0-3 (the loop stops after the first one
  // it finds). Twice the roster means a far better chance that one exists.
  var originalToxic = root.gml_Script_s_toxic_effect_on_morale;
  if (typeof originalToxic === 'function') {
    root.gml_Script_s_toxic_effect_on_morale = function (inst, other) {
      var m = master();
      if (!collegeOn(m) || !m.gmlroster || !root.ds_exists(m.gmlroster, 2))
        return originalToxic.apply(this, arguments);
      var roster = m.gmlroster, toxic = null;
      for (var i = 0; i < root.ds_list_size(roster) && !toxic; i++) {
        var p = root.ds_list_find_value(roster, i);
        if (p && root.ds_exists(p, 1) && num(p, 'attitude') <= 15) toxic = p;
      }
      if (!toxic) return;
      var offense = !!root.gml_Script_s_is_offensive_player(m, m, toxic);
      var coach = root.gml_Script_s_get_staff(m, m, offense ? 102 : 101);
      if (coach && Number(get(coach, 'trait')) === 4) return; // negotiator
      for (var j = 0; j < root.ds_list_size(roster); j++) {
        var q = root.ds_list_find_value(roster, j);
        if (!q || !root.ds_exists(q, 1) || q === toxic) continue;
        if (!!root.gml_Script_s_is_offensive_player(m, m, q) !== offense) continue;
        if (num(q, 'attitude') > 30) root.ds_map_set(q, 'attitude', num(q, 'attitude') - Math.floor(Math.random() * 4));
      }
    };
  }

  // The coach's postmatch press interview picks a random starter and asks
  // about "poor play" when his native rating is under 4 (praise over 7).
  // On 24-man rosters most starters sit under 4 in an ordinary game (every
  // OL with a sack or two, most WRs), so nearly every other game ended with
  // a criticise-or-defend card. Rate the interview by role, the same scale
  // the morale change above uses. Owner: dynasty/dilemmas.js.
  if (root.RBC27 && root.RBC27.modifiers) {
    root.RBC27.modifiers('postmatch.rating').add('dynasty/morale-roles', function (rating, ctx) {
      var m = ctx && ctx.master, p = ctx && ctx.player;
      if (!collegeOn(m) || !p || !root.ds_exists(p, 1)) return;
      var r = roleRating(m, p, Number(rating) || 0);
      return Number.isFinite(r) ? clamp(Math.round(r), 1, 10) : undefined;
    });
  }

  root.RBC27Debug_morale = function () { return report; };
})(typeof window !== 'undefined' ? window : null);
