/*
 * RBC27 exhibition sides: the one owner of "which team is the human, which
 * is the CPU" in an exhibition.
 *
 * The native exhibition setup lets each team be a person or the CPU
 * (master.playerteamindex: 0 = away is human, 1 = home is human, -1 = both).
 * The match controller then sets human_team = max(playerteamindex, 0), so in
 * a two-player game human_team is 0 for the whole match. The compiled game
 * copes (its checks add "or playerteamindex == -1"), but every RBC27 rule
 * that asks "is this the human's ball?" compares possession with human_team.
 * With human_team stuck at 0 the HOME team was the CPU for the whole game:
 * its players took the CPU tables (WR/TE 10% slower, difficulty team buff on
 * speed, stamina, skill and blocking, CPU kick returners) while the away
 * team got the human ones (OL boost, trucking, smart pursuit against it).
 * That is the "away team is always faster" exhibition bug report.
 *
 * Two-player games now work like Head to Head (online/head2head-gameplay.js
 * does the same thing for its matches): the team with the ball is the human
 * side, so both teams get the same rules when they have the ball and when
 * they defend. Online keeps its own copy because the host also syncs it to
 * the guest; this file stays out of online matches.
 *
 * Also here (moved from pause.js): RBDefense.opponent in exhibitions. The
 * compiled helper rejects every exhibition; in a one-human exhibition the
 * other team is the CPU, and in a two-player one nobody is.
 *
 * CPU Sim (shipped, offline only) runs the normal live CPU offense on both
 * possessions. Owns automatic kickoff/quarter breaks, the side at college
 * overtime setup and cleanup on match exit. No saved settings are changed.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || !root.RBDefense || root.RBC27ExhibitionSides) return;
  var RBC27 = root.RBC27, OWNER = 'gameplay/exhibition-sides';
  var ID = 'exhibitionCpuSim', match = null;
  var supported = typeof root.gml_Script_btn_click_Exhibition_Play === 'function' &&
    typeof root.gml_Script_exhibition_handle_exit_match === 'function' &&
    typeof root.gml_Script_s_college_overtime_setup_new_possesion === 'function' &&
    typeof root.gml_Script_s_set_up_button_kickoff === 'function';
  var timing = {cpuSimSnapTicks: 48, cpuSimBreakTicks: 100};
  RBC27.feature({id: ID, area: 'gameplay', name: 'Exhibition CPU Sim', default: true, online: 'off',
    tuning: timing});
  RBC27.knobs('CPU brain', [
    {key: 'cpuSimSnapTicks', label: 'CPU Sim pre-snap frames', base: timing.cpuSimSnapTicks, fixed: true},
    {key: 'cpuSimBreakTicks', label: 'CPU Sim quarter break frames', base: timing.cpuSimBreakTicks, fixed: true}
  ]);

  function exhibition() { return !!(root.global && root.global.gmlexhibition); }
  function humanIndex() {
    var m = RBC27.master();
    return m ? Number(m.gmlplayerteamindex) : NaN;
  }
  function localTwoPlayer() { return RBC27.bothHuman() && !RBC27.online(); }

  function watching() {
    return !!match && exhibition() && !RBC27.online() && match.snapshot === root.global.rbCollegeExhibitionSnapshot;
  }
  function available() {
    var m = RBC27.master();
    return !!(supported && m && exhibition() && root.global.rbCollegeExhibition && RBC27.on(ID) &&
      !root.gml_Script_s_is_multicon(m, m));
  }
  function finish() {
    if (watching()) match.master.gmlplayerteamindex = match.previous;
    match = null;
  }
  function start(self, other) {
    if (!available() || watching()) return;
    var m = RBC27.master();
    match = {master: m, previous: m.gmlplayerteamindex, snapshot: root.global.rbCollegeExhibitionSnapshot};
    // Never use the two-human sentinel or an invalid roster index.
    m.gmlplayerteamindex = 0;
    try {
      root.gml_Script_btn_click_Exhibition_Play(self, other);
    } catch (error) {
      finish();
      throw error;
    }
  }
  if (supported) RBC27.hook('exhibition_handle_exit_match', OWNER, function (native) {
    return function () {
      if (watching()) finish();
      return native.apply(this, arguments);
    };
  });

  // Native "human" denotes the defending side on a live CPU snap. Its
  // timeout counters are relative to that role, not the home/away slots.
  function cpuPossession(c) {
    var side = Number(c.gmlpossession);
    if (side !== 0 && side !== 1) return;
    if (Number(c.gmlhuman_team) === side) {
      var left = c.gmltimeouts;
      c.gmltimeouts = c.gmltimeouts_p2;
      c.gmltimeouts_p2 = left;
    }
    c.gmlhuman_team = match.master.gmlplayerteamindex = 1 - side;
  }
  RBC27.modifiers('commentary.before').add(OWNER, function (_, ctx) {
    if (watching()) cpuPossession(ctx.cont);
  });
  if (supported) RBC27.hook('s_college_overtime_setup_new_possesion', OWNER, function (native) {
    return function (c) {
      if (watching()) cpuPossession(c);
      return native.apply(this, arguments);
    };
  });
  // Replace Kick Off / Receive / Continue with a timed break. The ordinary
  // commentary script still handles kicks, halftime, OT and final scores.
  if (supported) RBC27.hook('s_set_up_button_kickoff', OWNER, function (native) {
    return function (c) {
      if (!RBC27.modifiers('gameplay.kickoffPrompt').apply(true, {cont:c})) {
        c.gmlbtn_kickoff = -1;
        c.gmlcomm_proceed = true;
        return;
      }
      if (!watching()) return native.apply(this, arguments);
      c.gmlbtn_kickoff = -1;
      match.breakTicks = RBC27.value(ID, 'cpuSimBreakTicks');
    };
  });
  RBC27.modifiers('gameplay.phase').add(OWNER, function (_, ctx) {
    if (!watching()) return;
    if (ctx.key === 'offense' || ctx.key === 'defense') return true;
    if (ctx.key === 'punt_return') return false;
  });
  RBC27.modifiers('gameplay.simKickoff').add(OWNER, function () {
    // Simulate only the kick return, not the drive or its two-point tries.
    if (watching()) return true;
  });
  RBC27.modifiers('gameplay.simPossession').add(OWNER, function (_, ctx) {
    // On a defensive touchdown phases.js assigns the return team the try
    // before the next step. Send that choice to the CPU, too.
    var c = ctx.cont;
    if (watching() && Number(c.gmldown) === 6 && Number(c.gmlpossession) === Number(c.gmlhuman_team)) return true;
  });
  ['control.localPlayer', 'control.defenseCalls', 'control.audible', 'control.stopClock'].forEach(function (name) {
    RBC27.modifiers(name).add(OWNER, function () { if (watching()) return false; });
  });
  RBC27.modifiers('defense.selectionPlayers').add(OWNER, function () {
    if (watching()) return [];
  });
  function autoPlay(c) {
    var d = root.RBDefense;
    if (Number(c.gmlstate) === 1 && match.breakTicks > 0) {
      if (c.gmlcomm_proceed || --match.breakTicks === 0) {
        match.breakTicks = 0;
        c.gmlcomm_proceed = true;
      }
    }
    if (Number(c.gmlstate) !== 2 || !d.liveSnap || !d.waitingForSelection || !d.playing(c)) return;
    var ball = d.ball();
    if (!ball) return;
    if (match.ball !== ball) {
      match.ball = ball;
      match.snapTicks = RBC27.value(ID, 'cpuSimSnapTicks');
    }
    if (--match.snapTicks > 0) return;
    d.selected = d.padPreview = null;
    d.waitingForSelection = false;
    d.startOffense(ball, c);
  }

  // Follow the offense in two-player games and the defense in CPU Sim.
  // The native step itself can change possession.
  function followPossession(c) {
    if (!c) return;
    if (watching()) return cpuPossession(c);
    if (!localTwoPlayer()) return;
    var side = Number(c.gmlpossession);
    if (side === 0 || side === 1) c.gmlhuman_team = side;
  }
  // Read-only match observers see the settled possession in all modes.
  var stepped = RBC27.modifiers('match.step');
  // Only the dead-ball countdown is adjustable. The engine still runs its
  // own alarm to resolve the play, start a replay or open the try prompt.
  var deadBallDelay = RBC27.modifiers('match.deadBallDelay');
  RBC27.hook('s_obj_controller_step', OWNER, function (previous) {
    return function (inst, other) {
      followPossession(inst);
      if (watching()) autoPlay(inst);
      var result = previous.apply(this, arguments);
      followPossession(inst);
      stepped.apply(undefined, inst);
      if (Number(inst.gmlstate) === 2 && inst.alarm?.[0] > 0 && !RBC27.online()) {
        var ticks = deadBallDelay.apply(inst.alarm[0], inst);
        if (ticks !== inst.alarm[0] && Number.isInteger(ticks) && ticks > 0) inst.alarm[0] = ticks;
      }
      return result;
    };
  });

  var oldOpponent = root.RBDefense.opponent;
  if (typeof oldOpponent === 'function') {
    root.RBDefense.opponent = function (cont) {
      if (!exhibition()) return oldOpponent.apply(this, arguments);
      var human = humanIndex();
      if (!this.enabled || !cont || (human !== 0 && human !== 1)) return false;
      var possession = Number(cont.gmlpossession);
      return (possession === 0 || possession === 1) && (watching() || possession !== human);
    };
  }

  root.RBC27ExhibitionSides = {localTwoPlayer: localTwoPlayer, followPossession: followPossession,
    cpuSimAvailable: available, startCpuSim: start, watching: watching};
})(typeof window !== 'undefined' ? window : this);
