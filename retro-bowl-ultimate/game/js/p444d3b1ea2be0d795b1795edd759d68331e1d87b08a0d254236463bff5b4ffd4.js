/*
 * RBC27 Dynamic crowd reactions. Reads match.step, matchEnd, spectator
 * attendance and the live Stadium Pulse meter. Owns no gameplay scripts.
 * Offline played games only. Crowd intensity follows the play. The audio
 * owner rotates performances independently and mixes the far stands.
 * All variation uses a separate random stream from the simulation.
 */
(function (root) {
  'use strict';
  if (!root?.RBC27 || root.RBC27CrowdReactions) return;
  const R = root.RBC27, ID = 'dynamicCrowdAudio';
  const tuning = {crowdBooChance: 0.17, crowdBooCooldown: 24, crowdBedGain: 0.92,
    crowdReactionGain: 1.28, crowdPulseWeight: 0.42, crowdSpeechGain: 0.66,
    crowdEcho: 0.84, crowdFarGain: 0.52};
  R.knobs('Render', Object.keys(tuning).map(key => ({key, base: tuning[key], fixed: true})));
  R.feature({id: ID, name: 'Dynamic crowd reactions', area: 'gameday',
    default: true, online: 'off', tuning});
  const value = key => R.value(ID, key);
  const clamp = x => Math.max(0, Math.min(1, x));
  const tier = x => 1 + Math.round(clamp(x) * 4);
  const ready = s => Number(s.c.gmlstate) !== 10 && !root.document?.hidden;
  const home = (s, side) => s.split || side === 1;
  const presnap = p => p && (p.state === 0 || p.state === 18);
  let session = null;

  function venue(s) {
    const {c, m} = s;
    const stands = root.RBC27DynamicCrowd;
    if (s.request !== c.rbCrowdRequest || s.band !== c.rbCrowdLevel || s.fill == null) {
      s.request = c.rbCrowdRequest;
      s.band = c.rbCrowdLevel;
      const data = stands.describe(c, m, () => 0.5);
      s.estimate = clamp(data.fill);
      s.split = data.theme.mode === 'split' || !!root.RBC27ExhibitionVenue?.()?.neutral;
    }
    s.fill = stands.occupancy(c) ?? s.estimate;
  }

  function context(s) {
    const c = s.c, q = Number(c.gmlquarter);
    const margin = Number(c.gmlteam_score[1]) - Number(c.gmlteam_score[0]);
    const late = q > 4 || (q === 4 && Number(c.gmlminutes) * 60 + Number(c.gmlseconds) <= 120);
    s.tight = Math.abs(margin) <= 8 && q >= 3;
    s.clutch = s.tight && late;
    s.behind = margin < 0;
    s.blowout = Math.abs(margin) >= 21;
    s.pulse = !s.split && R.on('stadiumPulse') ? clamp(Number(root.RBC27Pulse.level()) || 0) : 0;
  }

  // Fill sets the floor and how hard the room can hit. Even the quietest
  // tier moves continuously with Pulse, the situation and recent plays.
  function atmosphere(s) {
    const {fill, pulse, play: p, now} = s;
    const pre = presnap(p) && !s.replay;
    const pressure = pre && (s.split || p.side === 0) &&
      (p.kick === 1 || (!p.kick && (p.down === 3 || p.down === 4)));
    if (now >= s.change) {
      s.drift = (s.random() - 0.5) * 0.105;
      s.claps = s.random() < (pressure ? 0.72 : 0.32);
      s.change = now + 7 + 8 * s.random();
    }
    const hush = clamp((s.quietUntil - now) / 2.4);
    const surge = s.lift * clamp((s.liftUntil - now) / 3.4);
    const build = pressure ? 0.09 + 0.09 * clamp((now - p.start) / 5) : 0;
    const quietSnap = pre && !s.split && p.side === 1 && !p.kick;
    const energy = clamp(0.035 + 0.38 * fill + value('crowdPulseWeight') * pulse + build +
      (s.clutch ? 0.13 : s.tight ? 0.06 : s.blowout ? -0.14 : 0) + s.drift +
      surge + s.run - (quietSnap ? 0.11 : 0) - 0.41 * hush);
    const level = tier(energy);
    // Hysteresis prevents abrupt changes near the tier boundaries.
    if (!s.level || Math.abs(energy * 4 + 1 - s.level) >= 0.65) s.level = level;
    const type = pressure || s.claps || surge > 0.23 ? 'cheer_claps' : 'cheer_steady';
    const gain = value('crowdBedGain') * (0.33 + 0.67 * Math.sqrt(fill)) *
      (0.67 + 0.38 * energy + 0.24 * pulse) * (1 - 0.5 * hush) * (quietSnap ? 0.72 : 1);
    s.audio.drive(type, s.level, Math.round(gain * 100) / 100,
      root.RBC27CollegeAnnouncers?.speaking?.() ? value('crowdSpeechGain') : 1);
  }

  const pops = ['pop_snap', 'pop_wave', 'pop_double'];
  function select(s, pool, power) {
    // Weight short pops toward routine plays and second waves toward
    // explosive ones. The mixer shuffles the takes within each family.
    const base = 0.36 * s.fill + 0.22 * s.pulse + 0.46 * power +
      (s.clutch ? 0.09 : s.tight ? 0.04 : 0) - (s.blowout ? 0.07 : 0);
    const choices = [];
    let total = 0;
    for (const type of pool) {
      const weight = type === 'pop_snap' ? 2.9 - 2.65 * power :
        type === 'pop_double' ? 0.07 + 2.75 * power * power : 1;
      for (let level = 1; level <= 5; level++) {
        const dist = Math.abs(level - (1 + 4 * clamp(base)));
        if (dist > 1.42) continue;
        const id = type + level;
        const variety = s.lastType === type ? 0.32 : s.priorType === type ? 0.68 : 1;
        const recent = s.recent.indexOf(id);
        total += weight * variety * Math.exp(-1.45 * dist * dist) *
          (recent === 0 ? 0.01 : recent > 0 ? 0.26 : 1);
        choices.push({type, level, id, total});
      }
    }
    const roll = s.random() * total;
    return choices.find(c => c.total > roll) || choices[0];
  }

  function hit(s, pool, power, priority) {
    const gap = s.now - s.lastAt;
    if ((gap < 0.85 && priority <= s.priority) || (gap < 1.9 && priority < s.priority)) return;
    const choice = select(s, pool, power);
    s.lastAt = s.now; s.priority = priority;
    s.priorType = s.lastType;
    s.lastType = choice.type;
    s.recent.unshift(choice.id);
    s.recent.length = Math.min(s.recent.length, 4);
    const gain = value('crowdReactionGain') * (0.43 + 0.57 * Math.sqrt(s.fill)) *
      (0.69 + 0.25 * power + 0.18 * s.pulse) * (0.91 + 0.15 * s.random());
    s.audio.hit(choice.type, choice.level, gain * (s.split ? 0.78 : 1), power);
    return true;
  }

  // Side is the team that succeeded. The home crowd can turn on its own
  // team after costly mistakes, particularly if frustrations are stacking up.
  function react(s, side, power, priority, failure = false) {
    const support = home(s, side);
    if (support) {
      s.frustration = Math.max(0, s.frustration - power);
      s.quietUntil = 0;
      s.lift = Math.max(s.lift * clamp((s.liftUntil - s.now) / 3.4), 0.09 + power * 0.37);
      s.liftUntil = s.now + 1.2 + 3.6 * power;
      hit(s, pops, power, priority);
    } else {
      s.liftUntil = 0;
      s.quietUntil = s.now + 1.1 + power * 3.3;
      if (failure) s.frustration = Math.min(3, s.frustration + power);
      const chance = Math.min(0.55, value('crowdBooChance') * power + 0.08 * s.frustration +
        (s.behind ? 0.08 : 0) + (s.clutch ? 0.07 : 0));
      const boo = failure && s.now >= s.nextBoo && s.random() < chance;
      if (boo && hit(s, ['boo_low','boo_surge'], power, priority)) {
        s.nextBoo = s.now + value('crowdBooCooldown') + s.random() * 13;
      } else if (!boo && (failure || power > 0.5 || s.random() < 0.45)) {
        hit(s, ['groan'], power, priority);
      }
    }
  }

  function score(s, side, n) {
    const power = n >= 6 ? 1 : n === 3 ? 0.69 : n === 2 ? 0.6 : 0.26;
    react(s, side, power, n >= 6 ? 5 : 4, n >= 6 && (s.behind || s.frustration >= 1));
  }
  function settle(s) {
    const points = s.c.gmlteam_score;
    for (let side = 0; side < 2; side++) {
      const added = Number(points[side]) - s.points[side];
      s.points[side] = Number(points[side]);
      if (added <= 0) continue;
      const early = s.crossing;
      s.crossing = null;
      if (early && early.side === side && (added === early.n || early.n === 6 && added > 6)) continue;
      score(s, side, added);
      if (s.play) s.play.done = true;
    }
  }
  function newPlay(s, b) {
    const c = s.c, down = Number(c.gmldown), kick = Number(c.gmlkicking);
    const side = Number(c.gmlpossession);
    s.run = 0;
    const p = s.play = {ball: b, start: s.now, side, down, kick, need: Number(c.gmlyards),
      dir: Number(c.gmldrivedir), returning: !!c.rbLivePunt || down === 99 || kick === 3,
      los: Number(c.gmlx_scrim), gain: 0, milestone: 0, carrier: side};
    if (!Number.isFinite(p.los)) p.los = 1300 + Number(c.gmlscrimmage) * p.dir * 20;
    return p;
  }
  function runner(s, p, b) {
    if (Number(s.c.gmlkicking) || b.gmlis_dead) return;
    const player = b.gmlholder && b.gmlholder !== -4 && root.GetWithArray(b.gmlholder)?.[0];
    if (!player) return;
    const defense = !player.gmloffense;
    const offense = p.returning ? Number(s.c.rbLivePunt?.receivingTeam ?? s.c.gmlpossession) : p.side;
    p.carrier = defense ? 1 - offense : offense;
    if (p.player !== player) {
      p.player = player;
      if (p.returning || defense) p.origin = Number(player.x);
      p.milestone = 0;
    }
    const dir = defense ? Number(b.rbInterceptionReturnDir) || -p.dir : p.dir;
    const yards = (Number(player.x) - (p.origin ?? p.los)) * dir / 20;
    if (!Number.isFinite(yards)) return;
    p.gain = yards;
    const threshold = p.returning ? 28 : defense ? 12 : 15;
    const step = yards >= threshold + 20 ? 2 : yards >= threshold ? 1 : 0;
    const free = player.gmlintheclear && yards > 7;
    if (step > p.milestone) {
      p.milestone = step;
      if (home(s, p.carrier)) react(s, p.carrier, step === 2 ? 0.86 : 0.6, step + 1);
      else {
        s.quietUntil = s.now + 2.5;
        if (step === 1) hit(s, ['gasp'], 0.54, 2);
      }
    }
    s.run = home(s, p.carrier) ? clamp((yards - 4) / 34 + (free ? 0.3 : 0)) * 0.38 : 0;
  }

  function finish(s, p, state) {
    s.run = 0;
    p.done = true;
    const b = p.ball;
    if (state === 6 || state === 14 || state === 12) {
      const holder = b.gmlholder && b.gmlholder !== -4 && root.GetWithArray(b.gmlholder)?.[0];
      const offense = p.returning ? Number(s.c.rbLivePunt?.receivingTeam ?? s.c.gmlpossession) : p.side;
      const turnover = holder ? !holder.gmloffense : p.turnover;
      const side = state === 12 || turnover ? 1 - offense : offense;
      const n = state === 12 ? 2 : state === 14 ? (p.kick === 2 ? 1 : 3) : p.down === 6 ? 2 : 6;
      s.crossing = {side, n};
      score(s, side, n);
      return;
    }
    if (state === 15) return react(s, 1 - p.side, p.kick === 2 ? 0.47 : 0.78, 4, true);
    if (p.turnover || p.returning) return;
    const gain = state === 7 ? 0 : Number.isFinite(b.gmlxdead) ? (b.gmlxdead - p.los) * p.dir / 20 : p.gain;
    const critical = p.down === 4 || p.down === 6;
    if (state === 11) return react(s, 1 - p.side, critical ? 0.91 : 0.62, 3, true);
    const converted = p.down !== 6 && state !== 7 && gain >= p.need;
    if (!converted && (p.down === 3 || critical)) return react(s, 1 - p.side, critical ? 0.84 : 0.49, 3, critical);
    if (converted && !p.milestone) return react(s, p.side, p.down >= 3 ? 0.65 : 0.36, 2);
    if (state === 7 || gain <= 0) {
      if (gain < -3 || s.random() < 0.53) react(s, 1 - p.side, gain < -3 ? 0.42 : 0.18, 1, gain < -3);
    } else if (!p.milestone && gain >= 5 && home(s, p.side) && s.random() < 0.47) {
      hit(s, ['pop_snap'], 0.22, 1);
    }
  }
  function observe(s, b) {
    const p = s.play?.ball === b ? s.play : newPlay(s, b);
    if (p.done) return;
    const state = Number(b.gmlstate);
    if (state === 6 && root.RBDefense.liveSnap && root.RBDefense.playing(s.c) &&
        !root.RBDefense.realTouchdown(s.c, b)) return;
    if (state === 5 || state === 9 || state === 10) runner(s, p, b);
    if (state === p.state) return;
    p.state = state;
    if (state === 3 && !p.kick && !p.returning && !p.loose) {
      const target = b.rbStegallLockedLanding || b.rbDefenseArrivalCache?.value;
      if (target && (target.x - p.los) * p.dir > 400 && s.random() < 0.64) hit(s, ['gasp'], 0.44, 1);
    } else if (state === 13) {
      s.run = 0; p.loose = true;
      hit(s, ['gasp'], 0.63, 2);
    } else if (state === 9 || state === 21 || state === 10) {
      if (!p.turnover) react(s, 1 - p.side, 0.92, 4, true);
      p.turnover = true;
      if (state === 21) p.done = true;
    } else if ([4,6,7,8,11,12,14,15,20].includes(state)) finish(s, p, state);
  }

  function inMatch(c) {
    return R.controller() === c && root.room_get_name(root.g_pBuiltIn.get_current_room()) === 'rm_match' &&
      !R.matchEnd.over(c);
  }
  function enabled(m) {
    return R.on(ID) && m && !m.gmlgamepractice && !root.RBC27CareerStart?.practice?.() &&
      Number(root.ds_map_find_value(m.gmlmap_options, 'op_soundfx')) > 0;
  }
  function exit(ended) {
    if (!session) return;
    const s = session;
    session = null;
    clearInterval(s.watch);
    s.audio.close(ended);
  }
  function pause(s) {
    if (!s.paused) s.audio.silence();
    s.paused = true;
  }
  function open(c, m) {
    const random = root.RBC27DynamicCrowd.rng(Date.now() ^ (Number(c.rbCrowdRequest) || 0));
    const s = {c, m, random, points: [Number(c.gmlteam_score[0]), Number(c.gmlteam_score[1])],
      now: 0, change: 0, next: 0, nextBoo: 0, frustration: 0, lift: 0, run: 0, liftUntil: 0,
      quietUntil: 0, lastAt: -10, recent: [], priority: 0};
    const roof = root.RBC27StadiumRoofs?.forMatch(c);
    s.audio = root.RBC27CrowdAudio.open(() => session === s && ready(s) && enabled(m) && inMatch(c), random,
      {echo: value('crowdEcho') * (roof && roof.roof !== 'canopy' ? 1.22 : 1), far: value('crowdFarGain')});
    session = s;
    // Quit, settings and visibility can stop the controller step entirely.
    s.watch = setInterval(() => {
      if (session !== s) return;
      if (!inMatch(c)) exit(true);
      else if (!enabled(m)) exit(false);
      else if (!ready(s)) pause(s);
    }, 180);
    return s;
  }
  function step(_, c) {
    if (session && (session.c !== c || !inMatch(c))) exit(true);
    if (!R.on(ID)) return exit(false);
    if (!c?.gmlteam_score || !c.gmlteam?.[1] || !root.g_WebAudioContext || !root.fetch) return;
    const m = R.master();
    if (!enabled(m)) return exit(false);
    if (!session && !inMatch(c)) return;
    const s = session || open(c, m);
    if (!ready(s)) return pause(s);
    s.now = root.g_WebAudioContext.currentTime;
    if (s.paused || s.now >= s.next) venue(s);
    context(s);
    const state = Number(c.gmlstate);
    s.replay = state === 3;
    if (!s.replay) {
      settle(s);
      if (state === 2) {
        const b = root.RBDefense.ball();
        if (b) observe(s, b);
      } else if (state === 1) {
        s.play = null;
        s.run = 0;
      }
    }
    if (s.paused || s.now >= s.next) {
      s.paused = false; s.next = s.now + 0.12;
      atmosphere(s);
    }
  }
  R.modifiers('match.step').add(ID, step);
  R.modifiers('career.practiceStart').add(ID, () => exit(true));
  R.matchEnd.listen(ID, {after() { exit(true); }});
  root.document?.addEventListener('visibilitychange', () => { if (session && root.document.hidden) pause(session); });
  root.addEventListener?.('pagehide', () => exit(true));
  root.RBC27CrowdReactions = {debug() {
    const s = session;
    return s && {fill: s.fill, split: s.split, pulse: s.pulse, level: s.level, live: s.audio.playing(),
      last: s.recent[0], frustration: s.frustration, paused: !!s.paused};
  }};
})(typeof window !== 'undefined' ? window : null);
