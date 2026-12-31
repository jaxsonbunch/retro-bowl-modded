/*
 * RBC27 overtime rules. College's simulated shootout attempts count as
 * possessions; pro matches use a timed modified sudden-death period.
 *
 * Owns: s_college_overtime_start, s_college_overtime_handle_play_end,
 * s_both_teams_had_possession. Uses commentary.before and
 * message.choiceHandled for dead-ball transitions and walk-off touchdowns.
 * Online: only the NFL H2H host runs timed overtime. The guest displays
 * the host's clock. College H2H retains its native shootout logic.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27Overtime) return;
  var R = root.RBC27, OWNER = 'gameplay/overtime-possession-fix';

  function runsProRules() {
    return !R.online() || !!(root.RBC27H2HGameplay?.nflVenue && R.onlineHost());
  }
  function mode(c) {
    if (!runsProRules()) return null;
    return root.RBC27FranchiseMatch?.overtimeMode(c) || null;
  }
  function state(c) {
    return c && Number(c.gmlquarter) >= 5 && runsProRules() && !c.gmlcollege_overtime && c.rbNflOvertime;
  }
  function points(c, team) { return Number(c.gmlteam_score[team]); }
  function leader(c) {
    var diff = points(c, 0) - points(c, 1);
    return diff > 0 ? 0 : diff < 0 ? 1 : -1;
  }
  function clock(c) { return Number(c.gmlminutes) * 60 + Number(c.gmlseconds); }
  function resetClock(c, o) {
    c.gmlminutes = o.minutes;
    c.gmlseconds = 0;
    c.gmltime_subtract = 0;
    c.gmlskip_half = false;
  }
  function begin(c, playoff) {
    var length = Number(R.master()?.gmlop_matchlength);
    var minutes = Number.isFinite(length) ? Math.max(1, 2 + length) : Math.max(1, Number(c.gmlminutes) || 2);
    var kicking = Math.random() < 0.5 ? 0 : 1;
    c.rbNflOvertime = {playoff: playoff, minutes: minutes, period: 1,
      receiving: 1 - kicking, drive: null, ended: [false, false],
      initial: [points(c, 0), points(c, 1)]};
    c.gmlcollege_overtime = false;
    c.gmlhad_ot_possession = [0, 0];
    c.gmlpossession = kicking;
    c.gmlcomm_stage = 1;
    c.gmldrives = 0;
    c.gmlot_count = 1;
    resetClock(c, c.rbNflOvertime);
    if (playoff) root.gml_Script_s_set_timeouts?.(c, c, 3);
  }
  function bothStarted(c, o) {
    // Native only asks at completed scoring/turnover events. Its regular
    // season shortcut (always true) is not valid under the current NFL rule.
    return (o.ended[0] || o.drive === 0) && (o.ended[1] || o.drive === 1);
  }
  function bothEnded(o) { return o.ended[0] && o.ended[1]; }
  function changed(c, o) { return points(c, 0) !== o.initial[0] || points(c, 1) !== o.initial[1]; }
  function closeDrive(o, team) {
    if (team === 0 || team === 1) o.ended[team] = true;
    o.drive = null;
  }
  function walkoffTouchdown(c, o) {
    var scorer = Number(c.gmlpossession), ahead = leader(c);
    if (ahead !== scorer) return false;
    var offense = o.drive === null ? o.receiving : o.drive;
    // A defensive score itself is a possession and ends the game when
    // it puts the scoring team ahead, including on the opening drive.
    return scorer !== offense || o.ended[1 - scorer];
  }
  function stageFinal(c) { c.gmlcomm_stage = 17; }
  function finalNow(c, other) {
    var winner = leader(c);
    var outcome = winner < 0 ? 0 : winner === Number(c.gmlhuman_team) ? 1 : -1;
    root.gml_Script_s_end_match(c, other, outcome);
  }
  // Called only from the commentary owner, before the next simulated or
  // live play. Stage 2 is the possession announcement; stage 1 follows
  // a completed score/try and precedes the next kickoff.
  function beforeCommentary(c, other) {
    var o = state(c);
    if (!o) return false;
    var stage = Number(c.gmlcomm_stage), team = Number(c.gmlpossession);
    if (stage === 2 && (team === 0 || team === 1)) {
      if (o.drive !== null && o.drive !== team) closeDrive(o, o.drive);
      // A live kickoff skips the receiving team's announcement, so their
      // drive is only seen when the ball comes back the other way.
      else if (o.drive === null && team === 1 - o.receiving) closeDrive(o, o.receiving);
      if (bothEnded(o) && leader(c) !== -1) { stageFinal(c); return false; }
      if (clock(c) > 0) o.drive = team;
    } else if (stage === 1 && (team === 0 || team === 1)) {
      if (o.drive !== null || changed(c, o)) {
        var offense = o.drive === null ? o.receiving : o.drive;
        var defensiveScore = leader(c) === 1 - offense && !o.ended[offense];
        // A first-drive safety or defensive return TD is immediately
        // decisive. Following a completed response, any lead is decisive.
        closeDrive(o, offense);
        if (defensiveScore || (bothEnded(o) && leader(c) !== -1)) {
          stageFinal(c); return false;
        }
      }
      o.receiving = 1 - team;
      o.initial = [points(c, 0), points(c, 1)];
    } else if (stage === 10 && walkoffTouchdown(c, o)) {
      stageFinal(c);
    } else if (stage === 13 && Number(c.gmlquarter) === 6) {
      // Clock expired after a dead ball. Regular-season (and standalone
      // exhibition) OT is capped at one quarter even if a drive is pending.
      if (!o.playoff || (bothEnded(o) && leader(c) !== -1)) {
        finalNow(c, other);
        return true;
      }
      // The postseason carries the same drive, field position, down and
      // score into another timed period. Never restart the possession.
      o.period++;
      c.gmlquarter = 5;
      c.gmlot_count = o.period;
      resetClock(c, o);
      if (o.period % 2 === 1) root.gml_Script_s_set_timeouts?.(c, other, 3);
      c.gmlcomm_stage = c.gmlcomm_next_stage;
      root.gml_Script_s_update_commentary(c, other);
      return true;
    }
    return false;
  }

  R.hook('s_college_overtime_start', OWNER, function (native) {
    return function (c, other) {
      var kind = mode(c);
      if (kind) { begin(c, kind === 'playoff'); return; }
      delete c.rbNflOvertime;
      c.gmlhad_ot_possession = [0, 0];
      return native.apply(this, arguments);
    };
  });
  R.hook('s_college_overtime_handle_play_end', OWNER, function (native) {
    return function (c, other) {
      if (c && c.gmlcollege_overtime) {
        var team = Number(c.gmlcollege_overtime_possession);
        if (team !== 0 && team !== 1) team = Number(c.gmlpossession);
        if (team === 0 || team === 1) {
          if (!Array.isArray(c.gmlhad_ot_possession)) c.gmlhad_ot_possession = [0, 0];
          c.gmlhad_ot_possession[team] = 1;
        }
      }
      return native.apply(this, arguments);
    };
  });
  R.hook('s_both_teams_had_possession', OWNER, function (native) {
    return function (c, other) {
      var o = state(c);
      return o ? bothStarted(c, o) : native.apply(this, arguments);
    };
  });
  R.modifiers('commentary.before').add(OWNER, function (handled, ctx) {
    return handled || beforeCommentary(ctx.cont, ctx.other);
  });
  R.modifiers('message.choiceHandled').add(OWNER, function (handled, ctx) {
    if (handled) return true;
    var c = R.controller(), o = state(c);
    // Live user and defensive-return TDs can open the native conversion
    // choice before commentary. Skip ONLY that choice when the TD wins.
    if (!o || !walkoffTouchdown(c, o) ||
        ctx.message !== root.gml_Script_s_str(c, ctx.other, 'matchmsg_PATor2')) return false;
    stageFinal(c);
    c.gmlstate = 1;
    c.gmlcomm_proceed = true;
    return true;
  });
  root.RBC27Overtime = {begin: begin, beforeCommentary: beforeCommentary, state: state};
})(typeof window !== 'undefined' ? window : null);
