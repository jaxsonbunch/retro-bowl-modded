/*
 * RBC27 college band. The celebration observer controls when a song starts
 * and ends. The War Chant and Mo Bamba each use one Web Audio clock
 * for music and voices, separate fades and real-time Stadium Pulse levels.
 * School songs travel. Mo Bamba belongs to the home stadium in offline college games.
 * Paths below are exact MP3 stems keyed by Teams_CO UID, never team index.
 */
(function (root) {
  'use strict';
  if (!root || root.RBC27FightSongs) return;
  /* Recordings that ship with the game. */
  const tracks = {
    141: ["Florida Orange_and_Blue_8Bit"],
    148: ["South Carolina - 8-Bit"],
    149: ["Tennessee - Down the Field - 8-Bit", "Tennessee - Rocky Top - 8-Bit"]
  };

  // A pair of distant stands, with different returns at each ear. A short
  // diffuse tail fills the gaps between the reflections. Build once at the
  // output rate, without advancing game or song-selection randomness.
  const responses = new WeakMap();
  function stadium(ctx) {
    if (responses.has(ctx)) return responses.get(ctx);
    const rate = ctx.sampleRate, room = ctx.createBuffer(2, Math.ceil(rate * 1.85), rate);
    let seed = 0x524243;
    for (let side = 0; side < 2; side++) {
      const data = room.getChannelData(side);
      const times = side ? [66, 103, 143, 221, 323] : [51, 89, 167, 204, 351];
      const scale = 0.46 * Math.sqrt(3 / (rate * 0.16));
      for (let i = Math.floor(0.07 * rate); i < data.length; i++) {
        const t = i / rate - 0.07;
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        data[i] = (seed / 2147483648 - 1) * scale * Math.min(1, t / 0.035) * Math.exp(-t / 0.32);
      }
      times.forEach((ms, i) => { data[Math.round(ms * rate / 1000)] += [0.26, 0.21, -0.17, 0.14, 0.09][i]; });
    }
    responses.set(ctx, room);
    return room;
  }

  // A few arrangements start with a solo pickup far below the ensemble.
  // Look ahead through the opening bars so its level eases back down before
  // the full band arrives. The song's tempo and starting beat stay intact.
  function introLevels(buffer) {
    const step = Math.round(buffer.sampleRate / 8), data = buffer.getChannelData(0);
    const gains = [];
    for (let i = 0; i + step <= data.length && gains.length < 48; i += step) {
      let energy = 0;
      for (let j = i; j < i + step; j++) energy += data[j] * data[j];
      gains.push(Math.max(1, Math.min(5, 0.155 / Math.sqrt(energy / step))));
    }
    return gains.map((v, i) => Math.min(gains[i - 1] ?? v, v, gains[i + 1] ?? 1));
  }

  function prepareEcho(ctx) {
    if (!ctx.createConvolver || !ctx.createBiquadFilter || !ctx.createStereoPanner ||
        !ctx.createDelay || !ctx.createOscillator || !ctx.createDynamicsCompressor) return null;
    const echo = ctx.createConvolver();
    echo.normalize = false;
    echo.buffer = stadium(ctx);
    return echo;
  }

  // Keep the attack in the centre, add two independently moving sections
  // on the sides, then throw a darker echo back from the stands. Everything
  // feeds the same final fader, including the reverb tail.
  function arrange(ctx, source, fader, echo, time, boosts) {
    if (!echo) { source.connect(fader); return; }
    // Level the combined band gently before the shared stadium limiter.
    const band = ctx.createDynamicsCompressor();
    band.threshold.value = -15;
    band.ratio.value = 3.5;
    band.knee.value = 8;
    band.attack.value = 0.006;
    band.release.value = 0.19;
    band.connect(fader);
    const input = ctx.createGain(), body = ctx.createBiquadFilter();
    input.gain.setValueAtTime(boosts[0] || 1, time);
    for (let i = 1; i < boosts.length; i++) {
      if (boosts[i] !== 1 || boosts[i - 1] !== 1 || boosts[i + 1] > 1)
        input.gain.linearRampToValueAtTime(boosts[i], time + i / 8);
    }
    body.type = 'lowshelf';
    body.frequency.value = 360;
    body.gain.value = 3.5;
    source.connect(input);
    input.connect(body);
    body.connect(band);
    const sections = ctx.createBiquadFilter();
    sections.type = 'lowpass';
    sections.frequency.value = 4600;
    sections.Q.value = 0.5;
    body.connect(sections);
    const oscillators = [];
    for (const side of [-1, 1]) {
      const delay = ctx.createDelay(0.05), width = ctx.createStereoPanner();
      const sway = ctx.createOscillator(), depth = ctx.createGain(), level = ctx.createGain();
      delay.delayTime.value = side < 0 ? 0.017 : 0.029;
      width.pan.value = side * 0.84;
      level.gain.value = 0.26;
      sway.frequency.value = side < 0 ? 0.61 : 0.83;
      depth.gain.value = 0.0014;
      sway.connect(depth);
      depth.connect(delay.delayTime);
      sections.connect(delay);
      delay.connect(width);
      width.connect(level);
      level.connect(band);
      sway.start(time);
      oscillators.push(sway);
    }
    const cut = ctx.createBiquadFilter();
    cut.type = 'highpass';
    cut.frequency.value = 190;
    sections.connect(cut);
    cut.connect(echo);
    echo.connect(band);
    return () => {
      for (const osc of oscillators) { osc.stop(); osc.disconnect(); }
      echo.disconnect();
      band.disconnect();
    };
  }

  // Indices into each school's recordings. The first song on disk isn't
  // necessarily the scoring song. A missing cue means the band sits out.
  // Entry is the home pregame sequence, pat and fg require made kicks.
  const programs = {
    35:  {td: 0, entry: [1], stop: 1, turnover: 1}, // FSU War Chant
    37:  {td: 1, entry: [0]},                       // Louisville
    38:  {td: 0, pat: 1, entry: [1]},               // Miami
    41:  {td: 1, first: 1, stop: 0, pat: 0, fg: 0, entry: [2]}, // Pitt scoring pair split at the kick
    59:  {td: 1, pat: 1, fg: 1, entry: [0]},       // Kansas, available part of the scoring medley
    62:  {td: 1, pat: 0},                            // Oklahoma State
    67:  {td: 1, first: 1, pat: 0, fg: 0, entry: [0]}, // Illinois
    69:  {td: 1, fg: 0, entry: [0]},                // Iowa
    70:  {td: 0, pat: 1, fg: 1},                   // Maryland
    74:  {td: 0, pat: 1},                          // Nebraska
    76:  {td: 1, pat: 1, fg: 1, entry: [0]},       // Ohio State
    85:  {td: 0, entry: [1]},                       // Marshall, older arrangement for entry
    110: {td: 1, entry: [0]},                       // NIU primary fight song
    128: {td: 1, pat: 1, fg: 1, entry: [0, 2]},    // Cal pregame order
    135: {td: 2, first: 1, big: 1, entry: [0]},    // Utah, U-Pep as a short stand tune
    136: {td: 0, pat: 2, entry: [1]},              // Washington, alternate Bow for entry
    142: {td: 0, pat: 1, fg: 1, turnover: 2, first: 1, entry: [0]},      // Georgia, alternate Glory on takeaways
    149: {td: 0, pat: 1, fg: 1, big: 1, entry: [1]}            // Tennessee
  };

  // FBS fight songs, numbered per school: the first plays on a touchdown and
  // entrance, the second (when there is one) on the kick after it.
  const fbs = {
    32: ["boston-college1"],
    33: ["clemson1"],
    34: ["duke1"],
    35: ["florida-state1"],
    36: ["georgia-tech1"],
    37: ["louisville1"],
    38: ["miami1"],
    39: ["nc-state1"],
    40: ["north-carolina1", "north-carolina2"],
    41: ["pitt1"],
    42: ["syracuse1"],
    43: ["virginia1"],
    44: ["virginia-tech1"],
    45: ["wake-forest1"],
    46: ["cincinnati1"],
    47: ["east-carolina1"],
    48: ["houston1"],
    49: ["memphis1"],
    50: ["navy1"],
    51: ["smu1"],
    52: ["south-florida1"],
    53: ["temple1"],
    54: ["tulane1"],
    55: ["tulsa1"],
    56: ["ucf1"],
    57: ["baylor1"],
    58: ["iowa-state1"],
    59: ["kansas1"],
    60: ["kansas-state1"],
    61: ["oklahoma1"],
    62: ["oklahoma-state1"],
    63: ["tcu1"],
    64: ["texas1"],
    65: ["texas-tech1"],
    66: ["west-virginia1"],
    67: ["illinois1"],
    68: ["indiana1"],
    69: ["iowa1", "iowa2"],
    70: ["maryland1"],
    71: ["michigan1"],
    72: ["michigan-state1"],
    73: ["minnesota1"],
    74: ["nebraska1"],
    75: ["northwestern1"],
    76: ["ohio-state1"],
    77: ["penn-state1"],
    78: ["purdue1"],
    79: ["rutgers1"],
    80: ["wisconsin1"],
    81: ["charlotte1"],
    82: ["fiu1"],
    83: ["florida-atlantic1"],
    84: ["louisiana-tech1"],
    85: ["marshall1"],
    86: ["middle-tennessee1"],
    87: ["north-texas1"],
    88: ["old-dominion1"],
    89: ["rice1"],
    90: ["southern-miss1"],
    91: ["uab1"],
    92: ["utep1"],
    93: ["utsa1"],
    94: ["western-kentucky1"],
    95: ["liberty1"],
    96: ["army1"],
    97: ["byu1"],
    98: ["new-mexico-state1"],
    99: ["notre-dame1"],
    100: ["uconn1"],
    101: ["umass1"],
    102: ["akron1"],
    103: ["ball-state1"],
    104: ["bowling-green1"],
    105: ["buffalo1"],
    106: ["central-michigan1"],
    107: ["eastern-michigan1"],
    108: ["kent-state1"],
    109: ["miami-oh1"],
    110: ["northern-illinois1"],
    111: ["ohio1"],
    112: ["toledo1"],
    113: ["western-michigan1"],
    114: ["air-force1"],
    115: ["boise-state1"],
    116: ["colorado-state1"],
    117: ["fresno-state1"],
    118: ["hawaii1"],
    119: ["nevada1"],
    120: ["new-mexico1", "new-mexico2"],
    121: ["san-diego-state1"],
    122: ["san-jose-state1"],
    123: ["unlv1"],
    124: ["utah-state1"],
    125: ["wyoming1"],
    126: ["arizona1"],
    127: ["arizona-state1"],
    128: ["california1"],
    129: ["colorado1"],
    130: ["oregon1"],
    131: ["oregon-state1"],
    132: ["stanford1"],
    133: ["ucla1"],
    134: ["usc1"],
    135: ["utah1"],
    136: ["washington1"],
    137: ["washington-state1"],
    138: ["alabama1", "alabama2"],
    139: ["arkansas1"],
    140: ["auburn1", "auburn2"],
    142: ["georgia1", "georgia2"],
    143: ["kentucky1"],
    144: ["lsu1", "lsu2", "lsu3", "lsu4"],
    145: ["mississippi-state1", "mississippi-state2"],
    146: ["missouri1"],
    147: ["ole-miss1"],
    150: ["texas-am1", "texas-am2"],
    151: ["vanderbilt1"],
    152: ["app-state1"],
    153: ["arkansas-state1"],
    154: ["coastal-carolina1"],
    155: ["georgia-southern1"],
    156: ["georgia-state1"],
    157: ["louisiana1", "louisiana2"],
    158: ["ul-monroe1"],
    159: ["south-alabama1"],
    160: ["texas-state1"],
    161: ["troy1"],
    162: ["james-madison1"],
    166: ["jacksonville-state1"],
    167: ["kennesaw-state1"],
    178: ["sacramento-state1"],
    188: ["delaware1"],
    215: ["missouri-state1"],
    217: ["north-dakota-state1"],
    287: ["sam-houston1"]
  };
  for (const uid in fbs) {
    tracks[uid] = fbs[uid];
    programs[uid] = fbs[uid].length > 1 ? {td: 0, pat: 1, fg: 0, entry: [0]} : {td: 0, entry: [0]};
  }

  function open(c, random, output, active, homeField) {
    const ctx = root.g_WebAudioContext;
    if (root.RBC27Settings?.get?.('fightSongs') === false) return null;
    if (!ctx || !root.fetch || root.RBC27FranchiseMatch?.active() ||
        root.RBC27HighSchools?.active() || root.global?.rbCareerHS?.stage === 'game') return null;
    const local = root.RBC27App || root.location?.origin === 'http://127.0.0.1:27327';
    const base = (local ? 'https://rbc27.pages.dev/' : '') + 'html5game/sound/Fight%20Music/';
    const uids = [0, 1].map(side => Number(root.ds_map_find_value(c.gmlteam[side], 'uid')));
    const teams = uids.map(uid => {
      const program = programs[uid] || {td: 0};
      const takes = tracks[uid]?.map((name, i) => ({name, full: i === program.td}));
      return takes && {uid, program, takes};
    });
    // A venue can have a PA system even if neither school has a recorded fight song.
    const venue = root.RBC27ExhibitionVenue?.();
    const stadiumUid = Number(venue?.uid ?? uids[1]);
    const pennState = stadiumUid === 77;
    const allowPA = false; // stadium chant recordings do not ship
    if (!teams.some(Boolean) && !allowPA) return null;
    const fsu = teams.find(team => team?.uid === 35);
    const chant = null;
    // The longest tracks run over two minutes. Decode at 24 kHz to keep
    // mobile memory bounded without changing pitch, tempo or stereo width.
    let decoder = ctx;
    if (root.OfflineAudioContext) {
      try { decoder = new root.OfflineAudioContext(2, 1, 24000); } catch (_) {}
    }
    // Construct the convolution engine ahead of the score. Do not run
    // the FFT setup or scan the opening bars on the goal-line frame.
    let nextEcho = teams.some(Boolean) ? prepareEcho(ctx) : null;
    let voice = null, request = null, closed = false;
    const voices = new Set();
    function load(take) {
      if (closed || !take || take.ready) return;
      const controller = take.controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 18000);
      const url = base + encodeURIComponent(take.name) + '.mp3' + (take.version || '');
      take.ready = (async () => {
        const response = await root.fetch(url, {signal: controller.signal});
        if (!response.ok || closed) return null;
        const bytes = await response.arrayBuffer();
        if (closed) return null;
        return new Promise((ok, fail) => decoder.decodeAudioData(bytes, ok, fail));
      })().catch(() => null).then(buffer => {
        clearTimeout(timeout);
        if (closed) return null;
        take.controller = null;
        if (!buffer) take.ready = null;
        else if (buffer.getChannelData) {
          // Only the scoring song loops. Keep just the usable opening of
          // stand tunes, even when the supplied recording is minutes long.
          if (!take.full && buffer.duration > 10 && decoder.createBuffer) {
            const clip = decoder.createBuffer(buffer.numberOfChannels, 10 * buffer.sampleRate, buffer.sampleRate);
            for (let i = 0; i < buffer.numberOfChannels; i++)
              clip.getChannelData(i).set(buffer.getChannelData(i).subarray(0, clip.length));
            buffer = clip;
          }
          take.boosts = introLevels(buffer);
        }
        return buffer;
      });
    }
    chant?.prepare();
    for (const team of teams) {
      if (!team) continue;
      const {takes, program} = team;
      const td = takes[program.td];
      load(td);
      // Prepare short, unpredictable on-field calls after the scoring song.
      td.ready.then(() => {
        if (team.uid !== 35)
          for (const key of ['stop', 'turnover', 'big', 'first', 'fg']) load(takes[program[key]]);
      });
    }

    function stopBrass() {
      // Keep normal music as the fallback until a custom song really starts.
      if (voice && typeof root.gml_Script_s_stop_brass_loop_finalize === 'function')
        root.gml_Script_s_stop_brass_loop_finalize(c, c);
    }
    function fade(seconds) {
      chant?.stop(seconds);
      request = null;
      const v = voice;
      if (!v) return;
      voice = null;
      const t = ctx.currentTime, level = v.gain.gain;
      const from = level.value;
      level.cancelScheduledValues(t);
      level.setValueAtTime(from, t);
      level.linearRampToValueAtTime(0, t + seconds);
      v.source.stop(t + seconds + 0.01);
    }

    // One active song and a separate fader for the singing section. FSU
    // has an eight-beat drum call at 110 BPM. Mo Bamba has a sixteen-beat
    // pickup at 146 BPM. Both stems use the same offset, even on late loads.
    function stadiumChants() {
      const war = fsu && {band: fsu.takes[1], crowd: {name: 'Florida State - War Chant - Crowd', full: true},
        input: 0.32, prefix: 'fsuChant'};
      if (war) { war.band.full = true; war.band.version = '?v=110bpm'; }
      const mo = {band: {name: 'Mo_Bamba_Deep_Chant', full: true}, crowd: {name: 'Mo_Bamba_Crowd', full: true},
        input: 0.53, prefix: 'moBamba'};
      const hook = 16 * 60 / 146;
      const value = key => root.RBC27.value('touchdownCelebration', key);
      let current = null, nextCall = 0, nextPA = 0, calls = 0;
      function prepare(song = war) {
        if (song) { load(song.band); load(song.crowd); }
      }
      function pulse(side) {
        return side === 1 && homeField() && root.RBC27.on('stadiumPulse') ?
          Math.max(0, Math.min(1, Number(root.RBC27Pulse?.level()) || 0)) : 0;
      }
      function level(call, singing) {
        const booth = root.RBC27CollegeAnnouncers?.speaking?.() ? 0.56 : 1;
        const energy = pulse(call.side);
        const support = !homeField() ? 0.82 : call.side === 1 ? 1 : 0.54;
        const volume = value(call.song.prefix + (singing ? 'Crowd' : 'Band'));
        return support * booth * volume * (singing ? 0.76 + 1.12 * energy : 0.87 + 0.72 * energy);
      }
      // Pulse drives a second gain stage. It can never undo a scheduled fade.
      function update() {
        const call = current, t = ctx.currentTime;
        if (!call || t < call.next) return;
        call.next = t + 0.1;
        for (const v of call.parts) {
          const to = level(call, v.singing);
          if (Math.abs(to - v.level) < 0.005) continue;
          v.level = to;
          v.trim.gain.setTargetAtTime(to, t, 0.09);
        }
      }
      function release(v, start, end) {
        if (end >= v.end) return;
        v.end = end;
        const g = v.gain.gain, from = g.value;
        g.cancelScheduledValues(ctx.currentTime);
        g.setValueAtTime(from, start);
        g.linearRampToValueAtTime(0, end);
        v.source.stop(end + 0.01);
      }
      function stop(seconds) {
        const call = current;
        current = null;
        if (call) for (const v of call.parts) release(v, ctx.currentTime, ctx.currentTime + seconds);
      }
      function part(call, buffer, singing) {
        if (!buffer || current !== call || !active() || ctx.state !== 'running') return;
        // A slow download joins at the matching sample, never at beat one.
        const t = Math.max(call.at, ctx.currentTime + 0.015);
        const offset = call.offset + (t - call.at);
        const end = Math.min(singing ? call.crowdEnd : call.bandEnd, t + buffer.duration - offset);
        if (t + 0.2 >= end) return;
        const source = ctx.createBufferSource(), gain = ctx.createGain(), trim = ctx.createGain();
        source.buffer = buffer;
        const v = {source, gain, trim, singing, level: level(call, singing), end: Infinity};
        // Match each recording to the voices before the usual stereo
        // sections, compressor and reflections.
        const clean = arrange(ctx, source, gain, nextEcho || prepareEcho(ctx), t, [singing ? 1 : call.song.input]);
        nextEcho = null;
        gain.connect(trim);
        trim.gain.setValueAtTime(v.level, t);
        trim.connect(output);
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(1, t + (singing ? 0.12 : 0.035));
        source.onended = () => {
          voices.delete(v);
          call.parts.delete(v);
          clean?.();
          source.disconnect(); gain.disconnect(); trim.disconnect();
          if (current === call && !call.parts.size) current = null;
          if (!closed && !nextEcho) nextEcho = prepareEcho(ctx);
        };
        call.parts.add(v);
        voices.add(v);
        source.start(t, offset);
        const fadeAt = Math.max(t + 0.15, end - (singing ? 1.8 : 0.95));
        gain.gain.setValueAtTime(1, fadeAt);
        gain.gain.linearRampToValueAtTime(0, end);
        v.end = end;
        source.stop(end + 0.01);
      }
      function play(side, event, song = war) {
        const now = ctx.currentTime;
        if (!song || closed || current || !active() || ctx.state !== 'running') return;
        if (event === 'defense' && (now < nextCall || request?.event === 'td')) return;
        fade(0.09);
        prepare(song);
        const {band, crowd} = song;
        // Alternate the drum pickup, the drop and the final drum roll.
        const offset = song === mo ? [0.75, 1, 3][calls % 3] * hook : event === 'entry' ? 0 : 8 * 60 / 110;
        const call = current = {song, side, parts: new Set(), next: now, offset};
        band.ready.then(buffer => {
          if (current !== call) return;
          if (!buffer || !active() || ctx.state !== 'running' || ctx.currentTime - now > (event === 'entry' ? 4 : 1.5)) {
            current = null;
            return;
          }
          call.at = ctx.currentTime + 0.035;
          call.bandEnd = call.at + buffer.duration - call.offset;
          if (song === mo) {
            if (offset < 3 * hook) call.bandEnd = Math.min(call.bandEnd, call.at + 3 * hook - offset);
            nextPA = call.at + value(pennState ? 'moBambaPennStateCooldown' : 'moBambaCooldown');
            calls++;
          }
          call.crowdEnd = call.bandEnd + (song === mo ? 0.75 * hook : 5.2);
          nextCall = call.at + 6;
          part(call, buffer, false);
          crowd.ready?.then(vocals => part(call, vocals, true));
        });
      }
      function lineup(side, down) {
        if (!(down >= 1 && down <= 4) || current) return;
        if (uids[side] === 35) {
          const chance = value('fsuChantEarlyDown') + 0.25 * pulse(side);
          if (down >= 3 || random() < chance) play(side, 'defense');
          return;
        }
        if (!allowPA || side !== 1 || !homeField() || ctx.currentTime < nextPA) return;
        // At Penn State prefetch on the first defensive series. Other
        // stadiums only fetch these files if the song is actually selected.
        if (pennState && !calls && down < 3) prepare(mo);
        if (down < 3 || request?.event === 'td') return;
        const chance = value(pennState ? 'moBambaPennStateChance' : 'moBambaChance') +
          0.12 * pulse(side) + (down === 4 ? 0.08 : 0);
        if ((pennState && !calls) || random() < chance) play(side, 'defense', mo);
      }
      function snap(side, down) {
        const call = current;
        if (!call || call.fading) return;
        const energy = pulse(side);
        if (side === call.side && random() < value(call.song.prefix + 'Carry') + 0.23 * energy + (down >= 3 ? 0.12 : 0)) return;
        if (!call.at) return stop(0);
        call.fading = true;
        const t = ctx.currentTime;
        // Even on a fast snap give the opening drum fill time to land.
        const drop = call.song === mo && side === call.side ? call.at + Math.max(0, hook - call.offset) + 1.4 : t;
        call.bandEnd = Math.min(call.bandEnd, Math.max(t + 0.7, drop));
        call.crowdEnd = Math.min(call.crowdEnd, call.bandEnd + 2.6 + 1.6 * energy);
        for (const v of call.parts) {
          if (v.singing) release(v, Math.max(t, call.crowdEnd - 1.65), call.crowdEnd);
          else release(v, Math.max(t, call.bandEnd - 0.7), call.bandEnd);
        }
      }
      function close() {
        current = null;
        for (const take of [war?.crowd, mo.band, mo.crowd]) {
          if (!take) continue;
          take.controller?.abort();
          take.ready = null;
        }
      }
      return {prepare, play, lineup, snap, update, stop, close};
    }

    function start(token, index) {
      const take = token.sequence[index];
      const requested = ctx.currentTime;
      take.ready.then(buffer => {
        if (!buffer || closed || request !== token || !active() || ctx.state !== 'running') return;
        const {event, volume, home} = token;
        if (event !== 'td' && ctx.currentTime - requested > (event === 'entry' ? 4 : 1.5)) return;
        const source = ctx.createBufferSource(), gain = ctx.createGain();
        source.buffer = buffer;
        source.loop = event === 'td';
        const t = ctx.currentTime;
        const release = arrange(ctx, source, gain, nextEcho || prepareEcho(ctx), t, take.boosts);
        nextEcho = null;
        gain.connect(output);
        const v = {source, gain};
        source.onended = () => {
          if (voice === v) voice = null;
          voices.delete(v);
          release?.();
          source.disconnect();
          gain.disconnect();
          if (!closed && !nextEcho) nextEcho = prepareEcho(ctx);
          if (!closed && request === token && token.sequence[index + 1]) start(token, index + 1);
        };
        // The shared cannon/band bus rounds off coincident peaks.
        gain.gain.setValueAtTime(volume * (home ? 0.9 : 1), t);
        gain.gain.linearRampToValueAtTime(volume, t + 0.08);
        source.start(t);
        if (!source.loop) {
          const length = event === 'entry' ? 3 : event === 'pat' || event === 'fg' ? 9 : 4;
          const end = t + Math.min(length, buffer.duration || length);
          gain.gain.setValueAtTime(volume, Math.max(t + 0.08, end - 0.4));
          gain.gain.linearRampToValueAtTime(0, end);
          source.stop(end + 0.01);
        }
        voice = v;
        voices.add(v);
        if (event === 'td' || event === 'pat' || event === 'fg') stopBrass();
      }).catch(() => {});
    }
    function cue(side, event, volume, fallback, home = false) {
      const team = teams[side], part = team?.program[event] ?? team?.program[fallback];
      if (closed || part == null) return;
      if (chant && team.uid === 35 && event !== 'td') return chant.play(side, event);
      fade(0.08);
      const sequence = [part].flat().map(i => team.takes[i]);
      request = {event, volume, home, sequence};
      sequence.forEach(load);
      start(request, 0);
      if (event === 'td') load(team.takes[team.program.pat]);
    }
    function play(side, volume, home) {
      cue(side, 'td', volume, null, home);
    }
    function quiet() {
      if (request && request.event !== 'td') fade(0.12);
    }
    function close() {
      closed = true;
      chant?.close();
      request = voice = null;
      for (const team of teams) for (const take of team?.takes || []) {
        take.controller?.abort();
        take.ready = null;
      }
      for (const v of voices) v.source.stop();
    }
    return {play, cue, quiet, fade, stopBrass, close, chant};
  }

  // The crowd uses the same stadium reflections, with its own wet level and fader.
  root.RBC27FightSongs = {open, tracks, stadium};
})(typeof window !== 'undefined' ? window : null);
