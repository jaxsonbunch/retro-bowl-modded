/*
 * RBC27 dynamic crowd audio. Owns Web Audio playback for crowd-reactions.js
 * and suppresses GameMaker audio_play_sound during Career field sessions.
 * The 77 stereo clips are streamed outside the native app index.
 */
(function (root) {
  'use strict';
  if (!root || root.RBC27CrowdAudio) return;
  // Career borrows an exhibition, so gmlgamepractice is false. Stop any
  // menu music at the handoff, then reject new native voices (including
  // whistles and tackles) until the scratch game is gone. -1 is the
  // engine's no-voice result. Never change the saved sound or master gain.
  if (root.RBC27 && root.window === root && typeof root.audio_play_sound === 'function') {
    root.RBC27.modifiers('career.practiceStart').add('gameday/crowd-audio', () => root.audio_stop_all?.());
    root.RBC27.hook('window.audio_play_sound', 'gameday/crowd-audio', native => function () {
      if (root.RBC27CareerStart?.practice?.()) return -1;
      return native.apply(this, arguments);
    });
  }
  const idle = 0x02000014, native = [idle, 0x02000001, 0x02000002];
  // Each new take is a different performance at a matched recording level.
  // The original tiered takes provide a second section and network fallback.
  const takes = {cheer_steady: ['terrace', 5], cheer_claps: ['stands', 5],
    pop_snap: ['flash', 4], pop_wave: ['rush', 4], pop_double: ['eruption', 4], groan: ['letdown', 10]};
  const key = (type, n) => type + '_' + String(n).padStart(2, '0');
  // Gain calibration relative to the -18 LUFS beds and -15 LUFS pops.
  const beds = [0, 0.32, 0.48, 0.69, 0.94, 1.22];
  const hits = [0, 0.32, 0.44, 0.62, 0.82, 1];
  const maxBytes = 20 * 1024 * 1024;
  function open(active, random, mix = {}) {
    const ctx = root.g_WebAudioContext;
    const local = root.RBC27App || root.location?.origin === 'http://127.0.0.1:27327';
    const base = (local ? 'https://rbc27.pages.dev/' : '') + 'html5game/CollegeAudio/crowd/';
    const cache = new Map(), pending = new Map(), failed = new Map(), voices = new Set();
    let closed = false, bytes = 0, saved = null, target = null, bed = null, reaction = null;
    let ticket = 0, warmed = false, far = null, room = null, nextChange = 0, hold = 0;
    const bags = new Map();
    let lastAnswer = null;
    // Decode at 24 kHz where available. Two long stereo loops plus a full
    // reaction queue fit in the existing cache on a phone.
    let decoder = ctx;
    if (root.OfflineAudioContext) {
      try { decoder = new root.OfflineAudioContext(2, 1, 24000); } catch (_) {}
    }
    const valid = () => !closed && active() && ctx.state !== 'suspended';

    // Preserve native script timing and RNG. Silence just the three audience
    // assets, including any new voices the game starts while we're playing.
    function replace() {
      if (saved) return;
      saved = native.map(id => {
        const asset = root.YYASSET_REF(id), gain = root.audio_sound_get_gain(asset);
        return {asset, gain: Number.isFinite(gain) ? gain : 1};
      });
      root.RBC27Pulse.replaceCrowd(true);
      for (const entry of saved) root.audio_sound_gain(entry.asset, 0, 0);
    }
    function restore(ended) {
      if (!saved) return;
      // A paused or half-finished native cheer must not come back on unmute.
      saved.forEach(({asset, gain}, i) => {
        if (i || ended) root.audio_stop_sound(asset);
        root.audio_sound_gain(asset, !i && ended ? 1 : gain, 0);
      });
      root.RBC27Pulse.replaceCrowd(false);
      saved = null;
    }

    async function load(id) {
      if (closed || failed.get(id) > Date.now()) return null;
      if (cache.has(id)) {
        const hit = cache.get(id);
        cache.delete(id); cache.set(id, hit);
        return hit.buffer;
      }
      if (pending.has(id)) return pending.get(id).task;
      const abort = new AbortController();
      const timeout = setTimeout(() => abort.abort(), 6000);
      const task = (async () => {
        const res = await root.fetch(base + id + '.mp3', {signal: abort.signal});
        if (!res.ok || closed) throw Error('Crowd unavailable');
        const data = await res.arrayBuffer();
        if (closed) return null;
        const buffer = await new Promise((ok, fail) => decoder.decodeAudioData(data, ok, fail));
        if (closed) return null;
        const size = buffer.length * buffer.numberOfChannels * 4;
        while (bytes + size > maxBytes && cache.size) {
          const oldest = cache.keys().next().value;
          bytes -= cache.get(oldest).size;
          cache.delete(oldest);
        }
        cache.set(id, {buffer, size}); bytes += size;
        failed.delete(id);
        return buffer;
      })().catch(() => {
        failed.set(id, Date.now() + 15000);
        return null;
      }).finally(() => { clearTimeout(timeout); pending.delete(id); });
      pending.set(id, {abort, task});
      return task;
    }
    // Keep one upcoming reaction per family ready without spending the draw.
    function draw(type, peek = false) {
      const [prefix, count] = takes[type];
      let bag = bags.get(type);
      if (!bag) {
        bag = {ids: [], last: null};
        bags.set(type, bag);
      }
      const ids = bag.ids;
      if (!ids.length) {
        for (let i = 1; i <= count; i++) ids.push(key(prefix, i));
        for (let i = count - 1; i > 0; i--) {
          const j = Math.floor(random() * (i + 1));
          [ids[i], ids[j]] = [ids[j], ids[i]];
        }
        if (ids[count - 1] === bag.last) [ids[0], ids[count - 1]] = [ids[count - 1], ids[0]];
      }
      if (peek) return ids[ids.length - 1];
      bag.last = ids.pop();
      return bag.last;
    }

    // The band and the crowd hear the same bowl. Keep the direct attack,
    // give the lower voices weight and leave room for the broadcast.
    function stadium() {
      const output = root.RBC27TouchdownAudio?.mix?.(ctx) ||
        root.RBC27TouchdownCelebration?.output?.(ctx) || ctx.destination;
      const master = ctx.createGain();
      master.gain.value = 1;
      master.connect(output);
      const bus = {gain: master, input: master, volume: 1};
      if (!ctx.createBiquadFilter) return bus;
      const body = ctx.createBiquadFilter(), presence = ctx.createBiquadFilter();
      body.type = 'lowshelf';
      body.frequency.value = 320;
      body.gain.value = 2.4;
      presence.type = 'peaking';
      presence.frequency.value = 1950;
      presence.Q.value = 0.85;
      presence.gain.value = -2;
      bus.input = body;
      body.connect(presence);
      presence.connect(master);
      if (ctx.createConvolver && root.RBC27FightSongs?.stadium) {
        const shade = ctx.createBiquadFilter(), wet = ctx.createGain();
        const echo = bus.echo = ctx.createConvolver();
        echo.normalize = false;
        echo.buffer = root.RBC27FightSongs.stadium(ctx);
        shade.type = 'lowpass';
        shade.frequency.value = 3600;
        shade.Q.value = 0.5;
        wet.gain.value = mix.echo ?? 0;
        presence.connect(shade);
        shade.connect(echo);
        echo.connect(wet);
        wet.connect(master);
      }
      return bus;
    }
    function ramp(v, to, seconds) {
      if (!v || v.volume === to) return;
      v.volume = to;
      const t = ctx.currentTime, param = v.gain.gain, from = param.value;
      param.cancelScheduledValues(0);
      param.setValueAtTime(from, t);
      param.linearRampToValueAtTime(to, t + seconds);
    }
    // An independent crossfade keeps level changes from cutting a fade short.
    function blend(v, up, seconds) {
      const t = ctx.currentTime, param = v.envelope.gain;
      const from = up ? 0 : param.value;
      param.cancelScheduledValues(0);
      param.setValueAtTime(from, t);
      param.linearRampToValueAtTime(0.707 * (up ? 1 : from), t + seconds / 2);
      param.linearRampToValueAtTime(up ? 1 : 0, t + seconds);
    }
    function fade(v, seconds) {
      if (!v || !voices.has(v)) return;
      blend(v, false, seconds);
      try { v.source.stop(ctx.currentTime + seconds); } catch (_) {}
    }
    function start(buffer, id, volume, period, delay = 0) {
      const source = ctx.createBufferSource(), gain = ctx.createGain(), envelope = ctx.createGain();
      const v = {source, gain, envelope, id, volume};
      source.buffer = buffer;
      source.playbackRate.value = period ? 0.975 + random() * 0.05 : 0.96 + random() * 0.08;
      // Skip the half second of circular padding at both encoder edges.
      if (period) {
        source.loop = true;
        source.loopStart = 0.5;
        source.loopEnd = 0.5 + period;
      }
      gain.gain.value = volume;
      source.connect(gain);
      gain.connect(envelope);
      envelope.connect(room.input);
      source.onended = () => {
        voices.delete(v); source.disconnect(); gain.disconnect(); envelope.disconnect();
        if (reaction === v) reaction = null;
        if (far === v) far = null;
      };
      source.start(ctx.currentTime + delay, period ? 0.5 + random() * period : 0);
      voices.add(v);
      blend(v, true, period ? (bed ? 1.1 : 0.58) : 0.014);
      return v;
    }

    function drive(type, level, volume, speech = 1) {
      if (!valid()) return;
      const now = ctx.currentTime;
      if (!room) room = stadium();
      ramp(room, speech, speech < 1 ? 0.09 : 0.38);
      if (bed) ramp(bed, volume * beds[level] / bed.reference, 0.29);
      // Pitch and loudness alone never stand in for a fresh performance.
      // Keep playing the current bed during downloads and brief energy spikes.
      if (target) { target.level = level; target.volume = volume; return; }
      if (now < hold || (bed?.type === type && now < nextChange)) return;
      const next = target = {level, volume};
      let id = draw(type), period = 16, reference = 1;
      load(id).then(async buffer => {
        if (closed || target !== next) return;
        if (!buffer || buffer.duration < 16.5) {
          // Older app caches and weak connections may only have the original set.
          id = key(type, next.level);
          reference = beds[next.level];
          period = type === 'cheer_claps' ? 15 : 16;
          buffer = await load(id);
        }
        if (closed || target !== next) return;
        if (!buffer || !valid() || buffer.duration < period + 0.5) {
          target = null;
          hold = ctx.currentTime + 2;
          return;
        }
        const old = bed;
        bed = start(buffer, id, next.volume * beds[next.level] / reference, period);
        bed.type = type;
        bed.reference = reference;
        replace();
        fade(old, 1.1);
        hold = ctx.currentTime + 4;
        nextChange = ctx.currentTime + 10 + random() * 4;
        target = null;
        if (!warmed) {
          warmed = true;
          for (const family of ['pop_snap','pop_wave','pop_double','groan']) load(draw(family, true));
        }
      }).catch(() => { if (!closed && target === next) { silence(); restore(false); } });
    }
    function hit(type, level, volume, power = 0) {
      if (!saved || !valid() || !room) return;
      const varied = !!takes[type], request = ++ticket, now = Date.now();
      let id = varied ? draw(type) : key(type, level);
      const current = () => ticket === request && valid() && Date.now() - now <= 850;
      load(id).then(async buffer => {
        if (!current()) return;
        let scale = varied ? hits[level] : 1;
        if (varied) load(draw(type, true));
        if (!buffer && varied) {
          id = key(type, level);
          scale = 1;
          buffer = await load(id);
        }
        if (!buffer || !current()) return;
        fade(reaction, 0.24);
        fade(far, 0.24);
        reaction = start(buffer, id, volume * scale, 0);
        if (!mix.far || power < 0.78 || !type.startsWith('pop_')) return;
        // The opposite stands answer a breakaway, takeaway or score a little
        // later. A superseding play, pause or late fetch cancels this reply.
        const sections = ['pop_wave', 'pop_snap', 'pop_double']
          .filter(family => family !== type && family !== lastAnswer);
        lastAnswer = sections[Math.floor(random() * sections.length)];
        const answer = key(lastAnswer, level);
        const delay = 0.26 + random() * 0.49;
        const at = ctx.currentTime + delay;
        const extra = await load(answer);
        if (extra && current() && ctx.currentTime < at + 0.12)
          far = start(extra, answer, volume * mix.far * power, 0, Math.max(0, at - ctx.currentTime));
      }).catch(() => {});
    }
    function silence() {
      ticket++;
      target = bed = reaction = far = null;
      hold = nextChange = 0;
      for (const v of voices) fade(v, 0.045);
      // A paused match cannot leak the convolver tail into menus or a resume.
      room?.echo?.disconnect();
      room = null;
    }
    function close(ended) {
      closed = true;
      silence();
      for (const job of pending.values()) job.abort.abort();
      cache.clear();
      restore(ended);
    }
    return {drive, hit, silence, close, playing: () => !!saved};
  }
  root.RBC27CrowdAudio = {open};
})(typeof window !== 'undefined' ? window : null);
