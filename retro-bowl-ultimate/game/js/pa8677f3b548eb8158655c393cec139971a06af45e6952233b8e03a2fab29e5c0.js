/*
 * RBC27 sim rest of game: a SIM REST button on the pause panel of a dynasty
 * game, for when you want the result without playing it out.
 *
 * What it does: the score so far stays, and the time that is left is
 * quick-simmed with the same generator as the pregame QUICK SIM button
 * (rb_quick_simulate, team strengths from offense + defense). Quarters that
 * have not started get the simmed points of that quarter; the quarter in
 * progress gets its simmed points with a chance equal to the share of it
 * still to play. A tie at the end goes to overtime, won in proportion to
 * the two teams' strengths (7 points, sometimes 3). The quarter scores are
 * filled in and the match ends through the normal full-time path
 * (s_end_match), so standings, polls, the yearbook and your players' stats
 * all count as usual. The simulated part also gets player stats: a box
 * score for the points scored in it, sized to the time that was left, is
 * added to your players' match stats before the game ends (written by
 * dynasty/roster-overhaul.js RBC27QuickSimStats.rest, made up by
 * dynasty/box-score.js rest()). So simming the last quarter of a blowout
 * costs your players about a quarter's worth of stats, not all of them.
 *
 * The button sits where an exhibition has QUIT (top-left of the pause
 * panel) and asks first with the game's own message box.
 *
 * Owns: nothing. Uses: RBC27.modifiers('pause.buttons') (gameplay/pause.js).
 * Online: off (never in Head to Head; the match belongs to both players).
 * Not in exhibitions (they have QUIT) or career mode (you play your snaps).
 * Debug toggle: simRest (shipped off while being tested).
 */
(function (root) {
  'use strict';
  // ---- plain logic first, so a Node test can load just this part --------------
  var plainOnly = !root || !root.RBC27;
  var RBC27 = root && root.RBC27;
  if (!plainOnly && root.RBC27SimRest) return;
  if (!plainOnly) RBC27.knobs('Dynasty: sims, prestige, coaches', [
    {key: 'simRest', label: 'Pause menu: SIM REST of the game (dynasty)', toggle: true, on: true, fixed: true}
  ]);
  if (!plainOnly) RBC27.feature({id: 'simRest', area: 'gameplay', name: 'Sim rest of game', default: true, online: 'off'});

  // ---- plain logic (no game calls) --------------------------------------------
  // sim: {away, home, awayQuarters[4], homeQuarters[4]} from rb_quick_simulate
  // now: {quarter (1-4, 5+ = overtime), left (seconds left in it), length
  //       (seconds per quarter), score [away, home], quarters [[...], [...]]
  //       (points per finished quarter)}
  // strength: [away, home] ratings for the overtime coin
  // rnd: () => [0,1)
  function finish(sim, now, strength, rnd) {
    var q = Math.max(1, Math.round(now.quarter)), f = now.length > 0 ? Math.max(0, Math.min(1, now.left / now.length)) : 0;
    var score = [Number(now.score[0]) || 0, Number(now.score[1]) || 0];
    var per = [sim.awayQuarters || [], sim.homeQuarters || []];
    var quarters = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]];
    for (var s = 0; s < 2; s++) {
      var before = 0;
      for (var k = 0; k < Math.min(q - 1, 4); k++) {
        quarters[s][k] = Number(now.quarters && now.quarters[s] && now.quarters[s][k]) || 0;
        before += quarters[s][k];
      }
      if (q <= 4) {
        // Points already scored in the quarter being played.
        quarters[s][q - 1] = score[s] - before;
        var cur = Number(per[s][q - 1]) || 0;
        if (cur > 0 && rnd() < f) { quarters[s][q - 1] += cur; score[s] += cur; }
        for (var r = q; r < 4; r++) { var p = Number(per[s][r]) || 0; quarters[s][r] = p; score[s] += p; }
      } else {
        quarters[s][4] = score[s] - before;
      }
    }
    var overtime = false;
    if (score[0] === score[1]) {
      overtime = true;
      var a = Math.max(0.1, Number(strength[0]) || 1), h = Math.max(0.1, Number(strength[1]) || 1);
      var w = rnd() < a / (a + h) ? 0 : 1, pts = rnd() < 0.7 ? 7 : 3;
      score[w] += pts; quarters[w][4] += pts;
    }
    return {score: score, quarters: quarters, overtime: overtime};
  }
  // How much of the game was left at the sim point (0..1), counting
  // regulation only; an overtime that the sim adds counts as a short extra
  // possession or two.
  function restShare(now, overtime) {
    var q = Math.max(1, Math.round(now.quarter)), len = Number(now.length) || 0;
    var left = len > 0 ? Math.max(0, Math.min(1, now.left / len)) : 0;
    var share = q <= 4 ? ((4 - q) + left) / 4 : 0;
    return Math.min(1, share + (overtime ? 0.05 : 0));
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = {finish: finish, restShare: restShare};
  if (plainOnly) return;

  // ---- the game ------------------------------------------------------------------------
  function field(map, key) { try { return root.ds_map_find_value(map, key); } catch (_) { return undefined; } }
  function allowed() {
    var g = root.global || {}, m = RBC27.master(), c = RBC27.controller();
    if (!RBC27.on('simRest') || RBC27.online() || g.gmlexhibition || g.rbCollegeExhibition || !m || !c) return false;
    try { if (!root.gml_Script_s_is_co_mode(m, m) || m.gmlqb_mode) return false; } catch (_) { return false; }
    return root.room_get_name(root.g_pBuiltIn.get_current_room()) === 'rm_match';
  }
  function rating(m, team) {
    return RBC27.clamp((Number(root.gml_Script_s_get_team_offense(m, m, team)) + Number(root.gml_Script_s_get_team_defense(m, m, team))) / 4, 0.5, 5);
  }
  function simulate() {
    var m = RBC27.master(), c = RBC27.controller();
    // Kept so a failed finish can put the game back exactly as it was.
    var before = [c.gmlteam_score[0], c.gmlteam_score[1], c.gmlquarter, c.gmlcomm_stage, m.gmlqtr_scores0, m.gmlqtr_scores1];
    var away = m.gmlteam[0], home = m.gmlteam[1];
    var ar = rating(m, away), hr = rating(m, home);
    var homeId = Number(field(home, 'uid')), me = Number(m.gmlmyteam_id);
    var pro = root.RBC27FranchiseMatch?.active?.();
    var sim = root.rb_quick_simulate(ar, hr, {
      userSide: me === homeId ? 1 : 0,
      homeTier: pro ? 1 : Number(root.rb_nil_conference(m, home).level),
      awayTier: pro ? 1 : Number(root.rb_nil_conference(m, away).level),
      awayTeam: away, homeTeam: home,
      neutral: !!(m.rbCrowdMatchContext && m.rbCrowdMatchContext.neutral)
    });
    var done = [Array.isArray(m.gmlqtr_scores0) ? m.gmlqtr_scores0.slice() : [], Array.isArray(m.gmlqtr_scores1) ? m.gmlqtr_scores1.slice() : []];
    var now = {
      quarter: Number(c.gmlquarter) || 1,
      left: (Number(c.gmlminutes) || 0) * 60 + (Number(c.gmlseconds) || 0),
      length: (2 + (Number(m.gmlop_matchlength) || 0)) * 60,
      score: [Number(c.gmlteam_score[0]) || 0, Number(c.gmlteam_score[1]) || 0],
      quarters: done
    };
    var out = finish(sim, now, [ar, hr], Math.random);
    // Player stats for the simulated part, added before s_end_match
    // folds the match stats into season and career totals.
    try {
      var lead = function (s) {
        return ((now.score[s] - now.score[1 - s]) + (out.score[s] - out.score[1 - s])) / 2;
      };
      var stats = root.RBC27QuickSimStats;
      // Franchise settles both active rosters from their live player maps.
      // College records the CPU through its separate season pipeline.
      var sides = pro ? [0, 1] : [Number(c.gmlhuman_team) ? 1 : 0];
      if (stats && stats.rest) sides.forEach(function (side) {
        stats.rest(m, {
          roster: c.gmlteam_roster[side], proSide: pro ? side : undefined,
          awayId: Number(field(away, 'uid')), homeId: homeId,
          added: [out.score[0] - now.score[0], out.score[1] - now.score[1]],
          share: restShare(now, out.overtime),
          margins: [lead(0), lead(1)]
        });
      });
    } catch (e) { console.warn('[RBC27 sim rest] stats for the simulated part failed', e); }
    c.gmlteam_score[0] = out.score[0];
    c.gmlteam_score[1] = out.score[1];
    if (out.overtime && Number(c.gmlquarter) <= 4) c.gmlquarter = 5;
    m.gmlqtr_scores0 = root.__yy_gml_array_create(out.quarters[0]);
    m.gmlqtr_scores1 = root.__yy_gml_array_create(out.quarters[1]);
    var human = Number(c.gmlhuman_team) ? 1 : 0, mine = out.score[human], theirs = out.score[1 - human];
    try {
      root.gml_Script_s_end_match(c, c, mine > theirs ? 1 : mine < theirs ? -1 : 0);
    } catch (e) {
      // Without this the simmed points stayed on a game that never ended, and
      // each new try stacked more on top.
      c.gmlteam_score[0] = before[0]; c.gmlteam_score[1] = before[1];
      c.gmlquarter = before[2]; c.gmlcomm_stage = before[3];
      m.gmlqtr_scores0 = before[4]; m.gmlqtr_scores1 = before[5];
      c.rbSimRestFailed = true;
      console.warn('[RBC27 sim rest] the game could not be finished', e);
      tell(c, 'Sim rest could not finish this game, so play it out. Please screenshot this: ' +
        String(e && e.message || e).slice(0, 90));
    }
  }
  function tell(inst, text) {
    var close = function (i, o) { try { root.gml_Script_s_msg_clear(i, o); } catch (_) {} };
    try {
      root.gml_Script_s_create_message(inst, inst, 'SIM REST FAILED', text,
        root.gml_Script_s_str(inst, inst, 'ui_Cancel'), 'OK', close, close,
        root.global.gmlc_background, 1, undefined, 3);
    } catch (_) {}
  }

  function confirm(inst, other) {
    if (!allowed()) return;
    try { root.gml_Script_s_pause_options_dismiss(inst, inst); } catch (_) {}
    root.gml_Script_s_create_message(inst, inst, 'SIM REST OF GAME?',
      'The score so far stays. The time left is quick simmed and the game ends.',
      root.gml_Script_s_str(inst, inst, 'ui_Cancel'), 'SIM',
      function (i, o) { try { root.gml_Script_s_msg_clear(i, o); } catch (_) {} try { root.gml_Script_s_pause_options_init(i, o); } catch (_) {} },
      function (i, o) {
        try { root.gml_Script_s_msg_clear(i, o); } catch (_) {}
        try { simulate(); } catch (e) { console.warn('[RBC27 sim rest] failed', e); }
      },
      root.global.gmlc_background, 1, undefined, 3);
  }

  RBC27.modifiers('pause.buttons').add('gameplay/sim-rest', function (_, ctx) {
    if (!allowed() || RBC27.controller().rbSimRestFailed) return;
    // Same place and size as the exhibition QUIT button.
    var tall = Number(root.display_get_gui_width()) < 480;
    var w = tall ? 45 : 90, x = tall ? 4 : 10;
    var id = root.instance_create_layer(x, 30, ctx.layer, root.YYASSET_REF(0x00000014));
    var b = root.yyInst(ctx.inst, ctx.other, id);
    if (!b) return;
    b.image_xscale = w / Number(b.sprite_width || 1);
    b.gmltext = tall ? 'SIM' : 'SIM REST';
    b.gmlgp_allowed = 3;
    b.gmlonClickAction = function () { confirm(b, b); };
  });

  root.RBC27SimRest = {finish: finish, simulate: function () { if (allowed()) simulate(); }};
})(typeof window !== 'undefined' ? window : null);
