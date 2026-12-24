/* RBC27 2026 balance: common difficulty rules and live-play attribute layers.
 * Adjusts only active gameplay and pregame display, never roster generation.
 */
(function (root) {
  'use strict';
  if (!root || root.__rbc27Balance2026 || !root.RBDefense ||
      !root.RBGameplayRatings) return;
  root.__rbc27Balance2026 = true;
  var defense = root.RBDefense, ratings = root.RBGameplayRatings;
  var replacements = [];
  function replace(name, make) {
    var previous = root[name];
    if (typeof previous !== 'function') return;
    var next = make(previous);
    root[name] = next;
    replacements.push([previous, next]);
  }
  function clamp(x, low, high) {
    return Math.max(low, Math.min(high, Number(x) || 0));
  }
  function master() {
    try {
      var a = root.GetWithArray(root.YYASSET_REF(0x00000062));
      return a && a[0];
    } catch (_) { return null; }
  }
  function controller() {
    try {
      var a = root.GetWithArray(root.YYASSET_REF(0x00000069));
      return a && a[0];
    } catch (_) { return null; }
  }
  function ball() {
    // gmlmaster_ball is usually an instance HANDLE, not the ball instance.
    // Resolve it before examining gmlstate, otherwise the live catch modifiers
    // silently skip every pass on builds that expose numeric GameMaker IDs.
    var handle = root.global && root.global.gmlmaster_ball;
    if (handle && typeof handle === 'object' &&
        handle.gmlstate !== undefined) return handle;
    try {
      var found = root.GetWithArray(handle);
      if (found && found[0] && found[0].gmlstate !== undefined)
        return found[0];
    } catch (_) {}
    try { return defense.ball ? defense.ball() : null; } catch (_) { return null; }
  }
  function playerIsCPU(p, c) { return ratings.playerIsCPU(p, c || controller()); }
  // The Difficulty button (html5game/mod/gameplay/difficulty.js).
  function difficulty() {
    return root.RBC27Difficulty ? root.RBC27Difficulty.setting() : 2;
  }
  // What this game actually plays at: with Realism on, the matchup level
  // (rounded), else the button. The Heisman-only rules below use this so a
  // Heisman button doesn't hand a weak CPU team 10/10 under Realism.
  function playLevel(c) {
    var d = root.RBC27Difficulty;
    return d ? d.level(c || controller()) : difficulty();
  }
  function realismOn(c) {
    var d = root.RBC27Difficulty, e = d ? d.realism(c || controller()) : null;
    return e !== null && e !== undefined;
  }
  function runPlay(c, b) {
    return !!(c && (c.gmlrunning_play || b && Number(b.gmlstate) === 19));
  }
  function noNativeDifficulty() {
    // The old CPU scaling added independent speed, skill and resistance
    // boosts on top of per-player attributes. The ratings module owns these
    // once now; native match controllers retain their existing save values.
    // difficultyLevel itself is owned by html5game/mod/gameplay/difficulty.js.
    defense.difficultyFactors = function () {
      return {level:playLevel(arguments[0]), acceleration:1, speed:1,
        strength:1, breakTackle:1};
    };
    defense.cpuSkillOffset = function () { return 0; };
    defense.scaledCpuSkill = function (value, c) {
      // Realism: the real rating plus the matchup boost, same as
      // gameplay-ratings attribute(); never Heisman's flat 10.
      if (realismOn(c)) return clamp(value + root.RBC27Realism.boost(c || controller()), 1, 10);
      return difficulty()===4 ? 10 : clamp(value,1,10);
    };
    defense.applyOffenseBalance = function () {};
    defense.applyDefenderBalance = function () {};
    defense.capCpuDefenderVelocity = function () {};
  }
  noNativeDifficulty();

  // Defensive line speed is reduced in gameplay-ratings at spawn. Keep
  // pursuit assists from bypassing the current 60%-of-baseline ceiling.
  // This applies to either team; other defensive positions remain unchanged.
  function capDefensiveLineVelocity(p) {
    if (!p || p.gmloffense || Number(p.gmlposition) !== 6) return;
    var cap = Number(p.rbOffenseSpeedCap);
    if (!Number.isFinite(cap) || cap <= 0) return;
    var vx = Number(p.hspeed) || 0, vy = Number(p.vspeed) || 0;
    var speed = Math.hypot(vx, vy);
    if (speed > cap) {
      p.hspeed = vx * cap / speed;
      p.vspeed = vy * cap / speed;
    }
  }
  // Keep legacy CPU movement boosts disabled, but retain this DL-only cap
  // wherever the native game calls the defender velocity hook.
  defense.capCpuDefenderVelocity = function (p) {
    capDefensiveLineVelocity(p);
  };
  // Same cap after defense-rework.js pursuit, through its owner modifier
  // instead of wrapping RBDefenseRework.applyPursuitVelocity.
  if (root.RBC27) {
    root.RBC27.modifiers('run.pursuit').add('dlSpeedCap', function (value, ctx) {
      if (ctx && ctx.player) capDefensiveLineVelocity(ctx.player);
      return value;
    });
  }

  // The Difficulty picker (Options and new-dynasty screens) and its label
  // are owned by html5game/mod/gameplay/difficulty.js.
  // The previous interconference and FBS-FCS fixed +/- star offsets
  // were applied by the match-card converter before player skills loaded.
  // Divisional mismatches are handled on live stats instead.
  replace('rb_college_match_offset', function () {
    return function () { return 0; };
  });
  replace('rb_college_match_rating', function () {
    return function (inst,other,base) { return clamp(base,1,10); };
  });
  // Keep the FCS career profile on its actual roster rating instead of the
  // legacy 0.5-1.5-star cap when playing FBS. Extreme preview stays 5 stars.
  ['offense','defense'].forEach(function (side) {
    replace('gml_Script_s_get_team_'+side, function (previous) {
      return function (inst, other, team, extra) {
        var m=master(), c=controller();
        if (!team) return previous.apply(this,arguments);
        // Two-player games have no CPU opponent (core.js bothHuman).
        if (m && difficulty()===4 && !realismOn(c) && Array.isArray(m.gmlteam) &&
            !root.RBC27.bothHuman()) {
          // Only the actual current opponent, never unrelated league teams,
          // receives the pregame Extreme five-star display.
          var userSide=Number(m.gmlplayerteamindex)===1?1:0;
          var opponent=m.gmlteam[1-userSide];
          if (opponent && (team===opponent ||
              typeof root.ds_map_find_value==='function' &&
              Number(root.ds_map_find_value(team,'uid'))===
              Number(root.ds_map_find_value(opponent,'uid')))) return 10;
        }
        var tier=0;
        try { tier=Number(root.gml_Script_s_get_subdivision(inst,other,team)); }
        catch (_) {}
        // The stored map value is only refreshed from the roster for CPU
        // schools (rb_dynasty_sync_rosters). For the user's own FCS school it
        // is a stale number that the native offseason nudges by -2..+2 each
        // year, so read the user's school from its roster like FBS and D2.
        var userSchool=m && typeof root.ds_map_find_value==='function' &&
          Number(root.ds_map_find_value(team,'uid'))===Number(m.gmlmyteam_id);
        if (tier===2 && !userSchool && typeof root.ds_map_find_value==='function') {
          var raw=Number(root.ds_map_find_value(team,side));
          if (Number.isFinite(raw) && raw>0) return clamp(raw,1,10);
        }
        return previous.apply(this,arguments);
      };
    });
  });

  // CPU pass target accuracy (x0.92) moved to html5game/mod/gameplay/passing.js,
  // the one owner of RBDefense.passAccuracyTarget.
  // Pass release accuracy (skill x0.92, misthrow, lob penalty) moved to
  // html5game/mod/gameplay/passing.js, the one owner of s_throw_ball.

  // Catch balancing (reach by side, two-deflection budget) moved to
  // html5game/mod/gameplay/catching.js, the one owner of catching.

  // OL block strength (updateLineBlocker) and push moved to
  // html5game/mod/gameplay/blocking.js.
  // Tackle credit (s_check_tackling) moved to html5game/mod/gameplay/tackling.js.
  // OL/LB contact multipliers moved to html5game/mod/gameplay/tackling.js,
  // the one owner of RBDefense.tackleStrengthBonus.
  // RB break-tackle charge generation is distinct from tackle-resistance.
  // Existing once-per-spawn CPU stiff-arm randomization remains capped.
  if (typeof defense.limitCpuStiffArms==='function') {
    var originalStiffArms=defense.limitCpuStiffArms;
    defense.limitCpuStiffArms=function(p,role,rating) {
      var result=originalStiffArms.apply(this,arguments);
      if (role==='runner' && p && Number(p.gmlstiff_arm)===0 &&
          Math.random()<0.016) p.gmlstiff_arm=1;
      return result;
    };
  }

  // Only the opponent receives Extreme's runtime 10/10 plus a +28%
  // difficulty multiplier (Hard now +25%). Show the opponent as five stars in the
  // actual pregame uniform-selection comparison without rewriting team maps.
  var objs=root.JSON_game && root.JSON_game.GMObjects;
  if (Array.isArray(objs)) {
    var prematch=objs.find(function (o) { return o&&o.pName==='obj_prematch'; });
    if (prematch && typeof prematch.DrawGUI==='function') {
      var draw=prematch.DrawGUI;
      prematch.DrawGUI=function (inst,other) {
        var m=master();
        if (!inst || !m || difficulty()!==4 || realismOn() || root.RBC27.bothHuman() ||
            !Array.isArray(inst.gmloffense) ||
            !Array.isArray(inst.gmldefense))
          return draw.apply(this,arguments);
        var user=Number(m.gmlplayerteamindex);
        var otherSide=user===0?1:0;
        var oldOff=inst.gmloffense[otherSide],oldDef=inst.gmldefense[otherSide];
        inst.gmloffense[otherSide]=10;
        inst.gmldefense[otherSide]=10;
        try { return draw.apply(this,arguments); }
        finally {
          inst.gmloffense[otherSide]=oldOff;
          inst.gmldefense[otherSide]=oldDef;
        }
      };
    }
  }
  // GameMaker dispatches many compiled native functions through numeric
  // script slots; map them to the same wrappers used by direct calls.
  var scripts=root.JSON_game && root.JSON_game.Scripts;
  if (Array.isArray(scripts)) {
    replacements.forEach(function (pair) {
      for(var i=0;i<scripts.length;i++)
        if(scripts[i]===pair[0]) scripts[i]=pair[1];
    });
    var skillSetter=root.gml_Script_s_set_skills_and_skin;
    if (typeof skillSetter==='function') {
      for(var i=0;i<scripts.length;i++) {
        var f=scripts[i];
        if(f && f!==skillSetter && f.name==='gml_Script_s_set_skills_and_skin')
          scripts[i]=skillSetter;
      }
    }
  }
  root.RBC27GameplayBalance = {
    mode:difficulty,
    // (difficultyMultiplier removed: nothing read it. The live multiplier is
    // gameplay-ratings teamBuff, which already follows Realism.)
    divisionMultiplier:ratings.interdivisionMultiplier
  };
  console.info('[RBC27] Uniform difficulty and gameplay balance 2026 active.');
})(typeof window!=='undefined'?window:null);
