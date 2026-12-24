/*
 * RBC27 College announcers: play shuffled broadcast commentary on
 * the engine's unlocked Web Audio context. Owns no GameMaker scripts.
 * Used only by gameday/college-announcers (collegeAnnouncers, offline).
 * No requests, timers or new audio contexts at startup.
 */
(function (root) {
  'use strict';
  if (!root || root.RBC27CollegeVoice) return;

  // Keep the shuffle bags across matches, never the bank bytes or sources.
  const bags = new Map(), last = new Map(), recent = new Map();
  function pick(key, choices, cooldown) {
    let bag = bags.get(key);
    if (!bag?.length) {
      bag = choices.slice();
      for (let i = bag.length - 1; i > 0; --i) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      const end = bag.length - 1;
      if (end > 0 && bag[end] === last.get(key)) [bag[0], bag[end]] = [bag[end], bag[0]];
      bags.set(key, bag);
    }
    const now = Date.now();
    while (bag.length) {
      const id = bag.pop();
      if (cooldown && now - recent.get(id) < 8000) continue;
      last.set(key, id);
      if (cooldown) recent.set(id, now);
      return id;
    }
  }

  function open(stillHere, phrases = {}) {
    const localApp = root.RBC27App || root.location?.origin === 'http://127.0.0.1:27327';
    const base = (localApp ? 'https://rbc27.pages.dev/' : '') + 'html5game/CollegeAudio/';
    const ctx = root.g_WebAudioContext;
    const cache = new Map(), loading = new Map(), timers = new Set();
    const abort = new AbortController();
    let bytes = 0, catalog, epoch = 0, closed = false, warned = false;
    const booth = {};
    let prepared = null;
    const active = () => !closed && stillHere();

    function warn(err) {
      if (!closed && !warned && err?.name !== 'AbortError') {
        warned = true;
        console.warn('[College announcers] Audio unavailable', err);
      }
    }
    async function get(path, headers) {
      const res = await root.fetch(base + path, {signal: abort.signal, headers});
      if (!res.ok) throw Error('Audio request failed: ' + res.status);
      return res;
    }
    const ready = get('catalog.json').then(r => r.json()).then(data => {
      if (closed || !data.groups || !data.samples) return false;
      // A play-by-play group can select a subset of existing bank takes.
      for (const [key, ids] of Object.entries(phrases))
        data.groups[key] = ids.filter(id => data.samples[id]);
      catalog = data;
      return true;
    }).catch(err => { warn(err); return false; });

    function remember(bank, data) {
      if (closed || cache.has(bank)) return;
      // Production chunks are <= 220 KiB. Allow a single original bank
      // during local development when the server ignores byte ranges.
      while (cache.size && bytes + data.byteLength > 8 * 1024 * 1024) {
        const oldest = cache.keys().next().value;
        bytes -= cache.get(oldest).byteLength;
        cache.delete(oldest);
      }
      bytes += data.byteLength;
      cache.set(bank, data);
    }
    async function fetchBytes(bank, start, end, chunk) {
      const res = await get(bank + '.bank', chunk ? undefined : {Range: 'bytes=' + start + '-' + (end - 1)});
      const data = await res.arrayBuffer();
      if (res.status === 206) {
        const range = res.headers.get('Content-Range');
        if (data.byteLength !== end - start || (range && !range.startsWith('bytes ' + start + '-' + (end - 1) + '/')))
          throw Error('Wrong audio range');
        return {data, offset: start};
      }
      if (res.status !== 200 || end > data.byteLength) throw Error('Truncated audio bank');
      remember(bank, data);
      return {data, offset: 0};
    }
    async function decode(id) {
      const {bank, offset, length} = catalog.samples[id];
      if (!/^[a-z0-9-]+$/i.test(bank) || !Number.isSafeInteger(offset) || offset < 0 ||
          !Number.isSafeInteger(length) || length <= 0) throw Error('Bad audio sample');
      let data = cache.get(bank), start = offset;
      if (!data) {
        const chunk = /^c[0-9a-f]{20}$/.test(bank);
        const key = chunk ? bank : id;
        let task = loading.get(key);
        if (!task) {
          task = fetchBytes(bank, offset, offset + length, chunk).finally(() => loading.delete(key));
          loading.set(key, task);
        }
        const result = await task;
        data = result.data;
        start -= result.offset;
      }
      if (closed || start < 0 || start + length > data.byteLength) throw Error('Bad sample bounds');
      // decodeAudioData consumes its buffer. Never detach a cached bank.
      const clip = data.slice(start, start + length);
      return new Promise((resolve, reject) => ctx.decodeAudioData(clip, resolve, reject));
    }
    function available(key) { return !!catalog?.groups[key]?.length; }
    // Keep at most one anticipated touchdown clip. Decoding it is silent.
    // Only an actual scoring event can send it to the speakers.
    function prepare(key) {
      if (closed || !available(key) || prepared?.key === key) return;
      const id = pick(key, catalog.groups[key], false);
      const entry = prepared = {key, id};
      entry.buffer = decode(id).catch(err => {
        if (prepared === entry) prepared = null;
        warn(err);
        return null;
      });
    }
    function stop() {
      const job = booth.job;
      booth.job = null;
      if (job) {
        clearTimeout(job.timeout);
        for (const source of job.sources) {
          source.onended = null;
          try { source.stop(); } catch (_) {}
          source.disconnect();
        }
      }
      if (booth.gain) booth.gain.disconnect();
      booth.gain = null;
    }
    function say(keys, rank = 1) {
      if (!active() || !keys.length || !keys.every(available)) return false;
      if (booth.job && rank < 4 && (rank <= booth.job.rank || rank < 2)) return false;
      const take = keys.length === 1 && prepared?.key === keys[0] ? prepared : null;
      if (take) prepared = null;
      const ids = take ? [take.id] : keys.map((k, i) => pick(k, catalog.groups[k], !i && rank < 3));
      if (ids.some(id => !catalog.samples[id])) return false;
      stop();
      const job = booth.job = {rank, sources: []};
      // Drop a late network response rather than call a different play.
      job.timeout = setTimeout(() => { if (booth.job === job) stop(); }, rank >= 3 ? 3500 : 1800);
      Promise.all(take ? [take.buffer] : ids.map(decode)).then(buffers => {
        if (booth.job !== job) return;
        if (!buffers[0] || !active() || ctx.state === 'suspended') return stop();
        clearTimeout(job.timeout);
        const gain = booth.gain = ctx.createGain();
        gain.gain.value = rank === 0 ? 0.35 : 0.47;
        gain.connect(root.RBC27TouchdownCelebration?.output?.(ctx) || ctx.destination);
        // Resolve every part before scheduling any of them. A failed
        // school or number must never produce a partial score or matchup.
        let at = ctx.currentTime;
        buffers.forEach((buffer, i) => {
          const src = ctx.createBufferSource();
          job.sources.push(src);
          src.buffer = buffer;
          src.connect(gain);
          if (i === buffers.length - 1) src.onended = () => {
            if (booth.job === job) stop();
          };
          src.start(at);
          at += buffer.duration;
        });
      }).catch(err => { if (booth.job === job) stop(); warn(err); });
      return true;
    }
    function later(delay, fn) {
      const stamp = epoch;
      const timer = setTimeout(() => {
        timers.delete(timer);
        if (stamp === epoch && active()) fn();
      }, delay);
      timers.add(timer);
    }
    function after(delay, fn) {
      const current = booth.job;
      function check() {
        if (!booth.job) fn();
        else if (booth.job === current) later(140, check);
      }
      later(delay, check);
    }
    function clear() {
      epoch++;
      for (const t of timers) clearTimeout(t);
      timers.clear();
      prepared = null;
      stop();
    }
    function close() {
      closed = true;
      clear();
      abort.abort();
      cache.clear();
    }
    return {
      ready, clear, close, available, later, after, say, prepare, busy: () => !!booth.job,
      speaking: () => !!booth.gain
    };
  }
  root.RBC27CollegeVoice = {open};
})(typeof window !== 'undefined' ? window : null);
