/*
 * RBC27 touchdown celebrations. Observe settled match steps and adjust the dead-ball delay.
 * The ball crosses before the replay and score update. Lighting stays with
 * night-games.js, touchdown-audio.js owns the fireworks and fight-songs.js the band.
 * Pass one lineup and one snap per play to the band for defensive stand tunes.
 * Offline only. The scoring band can travel, the stadium effects stay home.
 */
(function (root) {
  'use strict';
  if (!root?.RBC27 || root.RBC27TouchdownCelebration) return;
  const R = root.RBC27, ID = 'touchdownCelebration';
  const tuning = {touchdownCannonGain: 1.75, touchdownBandGain: 1.26, touchdownHoldTicks: 270,
    fsuChantBand: 0.76, fsuChantCrowd: 0.82, fsuChantEarlyDown: 0.54, fsuChantCarry: 0.21,
    moBambaBand: 0.83, moBambaCrowd: 0.77, moBambaChance: 0.12, moBambaPennStateChance: 0.62,
    moBambaCooldown: 90, moBambaPennStateCooldown: 38, moBambaCarry: 0.19};
  R.knobs('Render', Object.keys(tuning).map(key => ({key, base: tuning[key], fixed: true})));
  R.feature({id: ID, area: 'gameday', name: 'Touchdown celebrations',
    default: true, online: 'off', tuning});

  let session = null;
  function stopSound() {
    if (!session) return;
    session.band?.fade(0.035);
    session.stop?.();
    session.stop = null;
  }
  function close() {
    if (!session) return;
    clearInterval(session.watch);
    session.detach?.();
    session.band?.close();
    session.band = null;
    stopSound();
    session = null;
  }
  function soundOn(s) {
    return !root.document?.hidden && Number(s.c.gmlstate) !== 10 &&
      Number(root.ds_map_find_value(s.m.gmlmap_options, 'op_soundfx')) > 0;
  }
  function prepare(s) {
    const ctx = root.g_WebAudioContext;
    if (!ctx || !soundOn(s)) return;
    if (!s.ctx) {
      s.ctx = ctx;
      s.mix = root.RBC27TouchdownAudio.mix?.(ctx) || ctx.destination;
      s.band = root.RBC27FightSongs?.open(s.c, s.random, s.mix,
        () => session === s && R.on(ID) && soundOn(s) && R.controller() === s.c && !R.matchEnd.over(s.c),
        () => homeField(s));
    }
    root.RBC27TouchdownAudio.prepare(ctx, s.random);
  }
  function open(c, m) {
    const s = session = {c, m, points: [Number(c.gmlteam_score[0]), Number(c.gmlteam_score[1])], goal: null,
      random: root.RBC27DynamicCrowd.rng(Date.now() ^ 0x74646f77)};
    // A quick touchscreen tap can begin and end between two game ticks.
    // Latch only a fresh press on the field. Never consume the native events.
    const canvas = root.document?.getElementById?.('canvas');
    if (canvas) {
      const down = e => {
        const g = s.goal;
        if (g?.hold && g.ticks > 5 && !g.leaving && !g.posted && !g.replayed &&
            Number(c.gmlstate) === 2 && e.isPrimary && e.button === 0) g.pointer = e.pointerId;
      };
      const up = e => {
        const g = s.goal;
        if (g && g.pointer === e.pointerId) {
          g.pointer = null;
          g.skip = e.type === 'pointerup' && Number(c.gmlstate) === 2;
        }
      };
      canvas.addEventListener('pointerdown', down, true);
      canvas.addEventListener('pointerup', up, true);
      canvas.addEventListener('pointercancel', up, true);
      s.detach = () => {
        canvas.removeEventListener('pointerdown', down, true);
        canvas.removeEventListener('pointerup', up, true);
        canvas.removeEventListener('pointercancel', up, true);
      };
    }
    // Leaving the room or pausing can halt match.step entirely.
    s.watch = setInterval(() => {
      if (session !== s) return;
      if (!R.on(ID) || R.controller() !== c || R.matchEnd.over(c) ||
          root.room_get_name(root.g_pBuiltIn.get_current_room()) !== 'rm_match') close();
      else if (!soundOn(s)) stopSound();
    }, 160);
    prepare(s);
    return s;
  }

  function scoringSide(c, b) {
    // Ball state 6 also covers successful two-point tries.
    const kick = Number(c.gmlkicking), D = root.RBDefense;
    if (Number(c.gmldown) === 6 || c.rbCpuTwoPointLive || kick === 1 || kick === 2) return -1;
    if (D.liveSnap && D.playing(c) && !D.realTouchdown(c, b)) return -1;
    if (c.rbLivePunt?.receivingTeam != null) return Number(c.rbLivePunt.receivingTeam);
    // The engine writes this at the plane for offensive and defensive TDs.
    // It can be a boolean. A corrected goal-line call can leave it at -1.
    const side = Number(c.gmlscored_by);
    if (c.gmlscored_by != null && (side === 0 || side === 1)) return side;
    const runner = b.gmlholder && b.gmlholder !== -4 && root.GetWithArray(b.gmlholder)?.[0];
    if (!runner) return -1;
    return runner.gmloffense ? Number(c.gmlpossession) : 1 - Number(c.gmlpossession);
  }

  function homeField(s) {
    const {c, m} = s;
    if (s.neutral == null) s.neutral = !!root.RBC27ExhibitionVenue?.()?.neutral ||
      root.RBC27DynamicCrowd.describe(c, m, () => 0.5).theme.mode === 'split';
    return !s.neutral;
  }

  function celebrate(s, side, ball, posted) {
    const {c} = s;
    const home = side === 1 && homeField(s);
    s.play = null;
    s.goal = {side, ball, posted, home, start: c.gmlplaystart_time, ticks: 0};
    const ctx = s.ctx;
    if (!ctx || ctx.state !== 'running' || !soundOn(s)) return;
    stopSound();
    if (home) s.stop = root.RBC27TouchdownAudio.play(ctx, s.random, R.value(ID, 'touchdownCannonGain'), s.mix);
    s.band?.play(side, R.value(ID, 'touchdownBandGain'), home);
  }

  // A new formation can already be under the 1/2 point dialog. It only
  // becomes a live two-point try when the dialog closes without a kick.
  function deciding() {
    return !!root.instance_exists?.(root.YYASSET_REF(0x0000004f));
  }
  function finish(s, seconds, made = false) {
    const side = s.goal.side;
    s.goal = null;
    s.band?.fade(seconds);
    if (made) cue(s, side, 'pat');
    prepare(s);
  }
  function conversion(s, b, delta) {
    const {c, goal} = s, state = Number(c.gmlstate), stage = Number(c.gmlcomm_stage);
    const newPlay = goal.start !== c.gmlplaystart_time ||
      (b && b !== goal.ball && (Number(b.gmlstate) === 0 || Number(b.gmlstate) === 18));
    if (Number(c.gmlkicking) === 2 || (state === 1 && stage === 11)) {
      goal.kick = true;
      // An attempt ends at the make/miss, not at the snap or the kick.
      if (b && (Number(b.gmlstate) === 14 || Number(b.gmlstate) === 15)) {
        s.band?.stopBrass();
        return finish(s, 0.65, Number(b.gmlstate) === 14);
      }
      if (delta !== 1) return;
    }
    if (goal.kick || delta === 1) return finish(s, 0.65, delta === 1);
    if (c.rbCpuTwoPointLive || (state === 1 && (stage === 15 || stage === 16)))
      return finish(s, 0.15);
    if (!newPlay && !goal.posted) return;
    if (state === 1 && stage === 10) return;
    if (Number(c.gmldown) === 6 && deciding()) return;
    if (newPlay || (state === 2 && Number(c.gmldown) === 6 && b && b !== goal.ball))
      return finish(s, 0.15);
    // Simulated kicks and game-ending scores can skip the live setup.
    if (state === 1 && [1, 2, 3, 17, 22, 25].includes(stage)) finish(s, 0.55);
  }

  // Count only live dead-ball frames. The carrier drops the ball on the
  // spike, but the same ball and camera remain in the end zone until alarm 0.
  function endZone(delay, c) {
    const g = session?.goal;
    if (!g || session.c !== c || g.posted || g.replayed || !R.on(ID) ||
        !g.ball || Number(g.ball.gmlstate) !== 6 || g.ball !== root.RBDefense.ball() ||
        c.gmlplaystart_time !== g.start) return;
    g.ticks++;
    if (g.ticks === 1) {
      // Leave special-teams shortcuts and other already-resolving plays alone.
      if (delay < 199) return;
      g.hold = true;
      delay = Math.max(delay, Math.round(R.value(ID, 'touchdownHoldTicks')));
    }
    if (!g.hold) return;
    // Accept a fresh tap or confirm, never the swipe/press used to score.
    // Let go before advancing so the same press can't also choose the PAT.
    if (g.ticks > 5 && !g.leaving) {
      const slot = (root.RBDefense.gamepad?.() || root.global?.gmlgp)?.gmlslot;
      const key = root.global?.gmlgp_select ?? 32769;
      if (root.mouse_check_button_pressed?.(1)) g.tap = true;
      if (slot >= 0 && root.gamepad_button_check_pressed?.(slot, key)) g.pad = true;
      if (g.skip || (g.tap && root.mouse_check_button_released?.(1)) ||
          (g.pad && slot >= 0 && root.gamepad_button_check_released?.(slot, key))) {
        delay = Math.min(delay, 16);
        // End the native score banner with the shot on an early skip.
        // Otherwise its independent timer can run underneath the buttons.
        const messages = root.GetWithArray(root.YYASSET_REF(0x71)) || [];
        for (const msg of messages) {
          if (msg.gmlflash && msg.gmlcol === 65535 && msg.alarm?.[0] > delay)
            msg.alarm[0] = delay;
        }
      }
    }
    // Start restoring the banks before the cut, even when skipping.
    if (delay <= 16) g.leaving = true;
    return delay;
  }

  function cue(s, side, event, fallback) {
    if (!s.band || !soundOn(s)) return;
    const level = event === 'pat' || event === 'fg' ? 0.9 : 0.65;
    s.band.cue(side, event, R.value(ID, 'touchdownBandGain') * level, fallback);
  }

  // A simulated drive has commentary stage 4 instead of a snap. Use the
  // drive transition once, even when the text stays up for many frames.
  function simulatedDrive(s) {
    const {c, band} = s;
    const side = Number(c.gmlpossession), down = Number(c.gmldown);
    if (Number(c.gmlstate) !== 1 || Number(c.gmlcomm_stage) !== 4 ||
        c.gmlskip_half || Number(c.gmlkicking) || !(down >= 1 && down <= 4)) {
      s.simSide = null;
      return;
    }
    if (s.simSide === side) return;
    s.simSide = side;
    const phase = side === Number(c.gmlhuman_team) ? 'offense' : 'defense';
    if (root.RBC27Phases?.enabled(phase) === false) band.chant.lineup(1 - side, down);
  }

  // Read the spot and possession before the engine advances the chains.
  // Wait for the whistle on takeaways so a return TD always gets the floor.
  function betweenPlays(s, b) {
    const {c, band} = s;
    const state = Number(b.gmlstate);
    if (s.play?.ball !== b) {
      const down = Number(c.gmldown), kick = Number(c.gmlkicking);
      const dir = Number(c.gmldrivedir), x = Number(c.gmlx_scrim);
      s.play = {ball: b, down, dir, side: Number(c.gmlpossession), need: Number(c.gmlyards),
        los: Number.isFinite(x) ? x : 1300 + Number(c.gmlscrimmage) * dir * 20,
        kickoff: kick === 3 || down === 99, skip: !!kick || down === 99 || down === 6 ||
          !!c.rbLivePunt || !!c.rbCpuTwoPointLive};
    }
    const p = s.play;
    if (p.done || p.state === state) return;
    p.state = state;
    if (band.chant && !p.skip && !p.linedUp && !p.snapped && (state === 0 || state === 18)) {
      p.linedUp = true;
      band.chant.lineup(1 - p.side, p.down);
    }
    // Let the entrance finish over kickoff, never over the return.
    if (state === 5 || (!p.kickoff && [2, 3, 18, 19].includes(state))) band.quiet();
    // State 18 is still pre-snap. Never reroll during the pass or the catch.
    if (band.chant && !p.snapped && (state === 5 || (!p.kickoff && [1, 2, 3, 19].includes(state)))) {
      p.snapped = true;
      band.chant.snap(p.skip ? -1 : 1 - p.side, p.down);
    }
    if (p.skip) return;
    if (state === 9 || state === 10 || state === 21) p.turnover = true;
    if (![4, 7, 8, 11, 21].includes(state)) return;
    p.done = true;
    if (p.turnover) return cue(s, 1 - p.side, 'turnover');
    const gain = state === 7 ? 0 : (Number(b.gmlxdead) - p.los) * p.dir / 20;
    const first = state !== 7 && gain >= p.need;
    if (state === 11 || gain < 0 || (!first && (p.down === 3 || p.down === 4)))
      return cue(s, 1 - p.side, 'stop');
    if (gain >= 20) return cue(s, p.side, 'big', first ? 'first' : null);
    if (first) cue(s, p.side, 'first');
  }

  function step(_, c) {
    if (session && session.c !== c) close();
    if (!R.on(ID) || !c?.gmlteam_score || !c.gmlteam?.[1] || R.matchEnd.over(c)) return close();
    const m = R.master();
    if (!m || m.gmlgamepractice || root.RBC27CareerStart?.practice?.()) return close();
    const s = session || open(c, m);
    const state = Number(c.gmlstate);
    if (!soundOn(s)) stopSound();
    else {
      if (!s.ctx) prepare(s);
      s.band?.chant?.update();
    }
    if (state === 3) {
      if (s.goal) s.goal.replayed = true;
      return;
    }
    if (state === 10) return;
    const b = state === 2 ? root.RBDefense.ball() : null;
    if (!s.opened && state > 0) {
      s.opened = true;
      if (s.band && state === 1 && Number(c.gmlcomm_stage) === 0 &&
          Number(c.gmlquarter) === 1 && !s.points.some(Boolean) && homeField(s))
        cue(s, 1, 'entry');
    }
    let posted = -1, fieldGoal = -1, delta = 0;
    for (let side = 0; side < 2; side++) {
      const points = Number(c.gmlteam_score[side]), added = points - s.points[side];
      if (added === 6 || (c.gmlcollege_overtime && (added === 7 || added === 8))) posted = side;
      if (added === 3) fieldGoal = side;
      if (s.goal?.side === side) delta = added;
      s.points[side] = points;
    }
    if (s.goal) {
      if (posted === s.goal.side) s.goal.posted = true;
      conversion(s, b, delta);
      return;
    }
    // Prefer the live crossing. Score-only events cover simmed drives.
    const side = posted >= 0 ? posted : b && Number(b.gmlstate) === 6 ? scoringSide(c, b) : -1;
    if (side === 0 || side === 1) celebrate(s, side, b, posted >= 0);
    else if (fieldGoal >= 0) {
      s.band?.chant?.stop(0.12);
      cue(s, fieldGoal, 'fg');
    } else if (s.band && soundOn(s)) {
      if (s.band.chant) simulatedDrive(s);
      if (b) betweenPlays(s, b);
    }
  }

  R.modifiers('match.step').add(ID, step);
  R.modifiers('career.practiceStart').add(ID, close);
  R.modifiers('match.deadBallDelay').add(ID, endZone);
  // Save the run and spike, without replaying the extra idle time in slow motion.
  R.modifiers('replay.record').add(ID, function () {
    const g = session?.goal;
    if (g?.hold && g.ticks > 150 && !g.posted && !g.replayed && R.on(ID)) return false;
  });
  R.matchEnd.listen(ID, {after: close});
  root.document?.addEventListener('visibilitychange', () => { if (root.document.hidden) stopSound(); });
  root.addEventListener?.('pagehide', close);
  root.RBC27TouchdownCelebration = {
    // The crowd and booth may outlive the band. They share its peak
    // protection, never its volume automation or teardown.
    output(ctx) { return session?.ctx === ctx ? session.mix : ctx.destination; },
    active(c) {
      const g = session?.goal;
      return !!g?.home && session.c === c && !g.kick && !g.leaving && !g.replayed &&
        Number(c.gmlstate) !== 3 && R.on(ID) &&
        (g.start === c.gmlplaystart_time || (Number(c.gmldown) === 6 && deciding()));
    }
  };
})(typeof window !== 'undefined' ? window : null);
