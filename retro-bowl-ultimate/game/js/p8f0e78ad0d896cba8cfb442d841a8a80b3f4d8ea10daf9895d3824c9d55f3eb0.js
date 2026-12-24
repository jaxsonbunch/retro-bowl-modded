/* RBC27 stadium crowd mixer: the layered big-moment crowd for Stadium Pulse.
 *
 * The game ships three crowd clips (a roar, a groan and the idle bed), which
 * on their own sound like one sample looping. This builds a stadium out of
 * layers on the game's own Web Audio context:
 *  - roar:    a steady wall of voices built from the loudest second of the
 *             native roar clip, cut into ~80 short overlapping grains at
 *             different pitches and positions (looping the clip itself
 *             sounds like "AHHH... ahhh... AHHH" because it swells and dies),
 *             with the native idle crowd pitched up underneath
 *  - rumble:  low brown noise, the "felt" part of a loud stadium
 *  - stomps:  stomp-stomp-clap from thousands of people, pre-rendered once
 *             with every voice a little early or late, and the tempo
 *             creeping up the longer the visitors stand at the line
 *  - whistles and screams: scattered on top, more of them when it is louder
 *
 * stadium-pulse.js drives it every frame through RBC27CrowdMix.drive({level,
 * build}). After the snap it holds the noise for a moment and fades out
 * (hold()), and swell() brings it back for a stop or a sack. If nothing has
 * driven it for 0.3 s (pause, quit, end of match, a menu) it fades out and
 * stops every source, so nothing can keep looping outside a match.
 */
(function (root) {
  'use strict';
  if (!root || root.RBC27CrowdMix) return;

  // The game's own crowd clips, from the same folder the engine loads its
  // sounds from (g_GameMakerHTML5Dir, "html5game/" by default). Not relative
  // to this script: the packed build runs every script from a blob: URL,
  // which cannot be a base for a relative path.
  function clipURL(name) {
    var dir = typeof root.g_GameMakerHTML5Dir === 'string' && root.g_GameMakerHTML5Dir ? root.g_GameMakerHTML5Dir : 'html5game/';
    if (dir.charAt(dir.length - 1) !== '/') dir += '/';
    return dir + name;
  }
  var HOLD_MS = 2000;       // noise held after the snap
  var RELEASE_S = 3;        // then fades over this long
  var STALE_MS = 300;       // no drive() for this long: fade out and stop

  var ctx = null, out = null, buffers = {}, loading = false, ready = false;
  var layers = null;        // live sources while the crowd is up
  var lastDrive = 0, level = 0, build = 0, holdUntil = 0, releaseFrom = 0, releaseLevel = 0;
  var swellUntil = 0, swellLevel = 0;
  var nextHit = 0, beat = 0, nextWhistle = 0, timer = null;

  function lowPower() {   // PERFORMANCE setting (html5game/mod/platform/perf-mode.js)
    var p = root.RBC27PerfMode;
    return !!(p && p.on());
  }
  function context() {
    if (ctx) return ctx;
    var c = root.g_WebAudioContext;
    if (!c || typeof c.createGain !== 'function') return null;
    ctx = c;
    out = ctx.createGain();
    out.gain.value = 0;
    // A gentle limiter so the layers on top of the game's own sounds never clip.
    var lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -10; lim.knee.value = 6; lim.ratio.value = 8;
    lim.attack.value = 0.005; lim.release.value = 0.2;
    out.connect(lim);
    lim.connect(ctx.destination);
    return ctx;
  }

  // ---- one-time setup: load the roar, render noise, stomps, claps and whistles
  function noise(seconds, brown) {
    var n = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(1, n, ctx.sampleRate);
    var d = buf.getChannelData(0), last = 0;
    for (var i = 0; i < n; i++) {
      var w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    // Crossfade the ends so the loop has no click.
    var f = Math.floor(ctx.sampleRate * 0.05);
    for (var j = 0; j < f; j++) { var t = j / f; d[n - f + j] = d[n - f + j] * (1 - t) + d[j] * t; }
    return buf;
  }
  // A crowd hit: many voices, each a few ms off, rendered once offline.
  function renderHit(kind) {
    var rate = ctx.sampleRate, len = 0.5;
    var Off = root.OfflineAudioContext || root.webkitOfflineAudioContext;
    if (!Off) return Promise.resolve(null);
    var off = new Off(2, Math.floor(rate * len), rate);
    var src = noise.call(null, 0.5, false);
    var voices = kind === 'clap' ? 40 : 28;
    for (var v = 0; v < voices; v++) {
      var t0 = 0.03 + Math.abs(gauss()) * (kind === 'clap' ? 0.022 : 0.03);
      var s = off.createBufferSource();
      s.buffer = src;
      var f = off.createBiquadFilter(), g = off.createGain(), p = off.createStereoPanner ? off.createStereoPanner() : null;
      if (kind === 'clap') { f.type = 'bandpass'; f.frequency.value = 900 + Math.random() * 1600; f.Q.value = 1.2; }
      else { f.type = 'lowpass'; f.frequency.value = 160 + Math.random() * 140; f.Q.value = 0.7; }
      var peak = kind === 'clap' ? 0.09 : 0.32, decay = kind === 'clap' ? 0.05 : 0.14;
      g.gain.setValueAtTime(0, 0);
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(peak * (0.6 + Math.random() * 0.4), t0 + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
      s.connect(f); f.connect(g);
      if (p) { p.pan.value = Math.random() * 1.6 - 0.8; g.connect(p); p.connect(off.destination); } else g.connect(off.destination);
      s.start(0, Math.random() * 0.3);
      if (kind === 'stomp' && v % 4 === 0) {   // the thump of the stands themselves
        var o = off.createOscillator(), og = off.createGain();
        o.frequency.setValueAtTime(70, t0);
        o.frequency.exponentialRampToValueAtTime(38, t0 + 0.12);
        og.gain.setValueAtTime(0, t0);
        og.gain.linearRampToValueAtTime(0.18, t0 + 0.005);
        og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
        o.connect(og); og.connect(off.destination);
        o.start(t0); o.stop(t0 + 0.25);
      }
    }
    return off.startRendering();
  }
  // A whistle or a high scream, rendered once per variant.
  function renderWhistle(i) {
    var rate = ctx.sampleRate, len = 1.1;
    var Off = root.OfflineAudioContext || root.webkitOfflineAudioContext;
    if (!Off) return Promise.resolve(null);
    var off = new Off(1, Math.floor(rate * len), rate);
    var g = off.createGain();
    g.connect(off.destination);
    if (i < 2) {                       // fingers-in-the-mouth whistle, rising then held
      var o = off.createOscillator(), lfo = off.createOscillator(), lg = off.createGain();
      var base = 2300 + i * 450;
      o.type = 'sine';
      o.frequency.setValueAtTime(base * 0.8, 0);
      o.frequency.exponentialRampToValueAtTime(base, 0.12);
      o.frequency.setValueAtTime(base, 0.55);
      o.frequency.exponentialRampToValueAtTime(base * (i ? 0.7 : 1.08), 0.85);
      lfo.frequency.value = 6.5; lg.gain.value = 35;
      lfo.connect(lg); lg.connect(o.frequency);
      g.gain.setValueAtTime(0, 0);
      g.gain.linearRampToValueAtTime(0.11, 0.06);
      g.gain.setValueAtTime(0.11, 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, 0.9);
      o.connect(g); o.start(0); lfo.start(0); o.stop(1); lfo.stop(1);
    } else {                           // a distant "whooo": filtered noise with a formant sweep
      var s = off.createBufferSource(), f = off.createBiquadFilter();
      s.buffer = noise(1.1, false);
      f.type = 'bandpass'; f.Q.value = 9;
      f.frequency.setValueAtTime(700, 0);
      f.frequency.linearRampToValueAtTime(1100, 0.35);
      f.frequency.linearRampToValueAtTime(800, 1.0);
      g.gain.setValueAtTime(0, 0);
      g.gain.linearRampToValueAtTime(0.5, 0.15);
      g.gain.exponentialRampToValueAtTime(0.0001, 1.05);
      s.connect(f); f.connect(g); s.start(0);
    }
    return off.startRendering();
  }
  // The roar loop: grains of the clip's loud part, overlap-added in a circle
  // so the 8 s loop has no seam.
  function renderRoar() {
    var Off = root.OfflineAudioContext || root.webkitOfflineAudioContext;
    var fg = buffers.fg, idle = buffers.idle;
    if (!Off || !fg) return Promise.resolve(null);
    var rate = ctx.sampleRate, LOOP = 8, GRAIN = 0.7, HOP = 0.1;
    var off = new Off(2, Math.floor(rate * (LOOP + GRAIN)), rate);
    var win = new Float32Array(64);
    for (var w = 0; w < 64; w++) win[w] = Math.sin(Math.PI * w / 63);
    for (var t = 0; t < LOOP; t += HOP * (0.8 + Math.random() * 0.4)) {
      var src = off.createBufferSource(), g = off.createGain();
      src.buffer = fg;
      src.playbackRate.value = 0.9 + Math.random() * 0.16;
      g.gain.setValueAtTime(0, 0);
      g.gain.setValueCurveAtTime(win.map(function (x) { return x * 0.28; }), t, GRAIN);
      src.connect(g);
      if (off.createStereoPanner) { var p = off.createStereoPanner(); p.pan.value = Math.random() * 1.2 - 0.6; g.connect(p); p.connect(off.destination); }
      else g.connect(off.destination);
      src.start(t, 0.2 + Math.random() * 1.3, GRAIN + 0.05);
    }
    return off.startRendering().then(function (r) {
      // Fold the tail onto the start: a seamless loop of exactly LOOP seconds.
      var n = Math.floor(rate * LOOP), out = ctx.createBuffer(2, n, rate);
      var f = Math.floor(rate * 0.4), st = 0, id = null;
      if (idle && idle.length > n + f) { st = f + Math.floor(Math.random() * (idle.length - n - f)); }
      for (var ch = 0; ch < 2; ch++) {
        var a = r.getChannelData(ch), o = out.getChannelData(ch);
        o.set(a.subarray(0, n));
        for (var i = n; i < a.length; i++) o[i - n] += a[i];
        // The everyday crowd underneath, its seam crossfaded so the end of
        // the loop runs into the start.
        if (idle && idle.length > n + f) {
          id = idle.getChannelData(Math.min(ch, idle.numberOfChannels - 1));
          for (var j = 0; j < n; j++) {
            var v = id[st + j];
            if (j >= n - f) { var k = (j - (n - f)) / f; v = v * (1 - k) + id[st + j - n] * k; }
            o[j] += 0.55 * v;
          }
        }
      }
      return out;
    });
  }
  function gauss() { return (Math.random() + Math.random() + Math.random() - 1.5) / 1.5; }
  function load() {
    if (loading || !context()) return;
    loading = true;
    buffers.rumble = noise(4, true);
    var CLIPS = {fg: clipURL('snd_audience_fg.ogg'), idle: clipURL('snd_audience_idle.ogg')};
    var jobs = Object.keys(CLIPS).map(function (k) {
      return fetch(CLIPS[k]).then(function (r) { return r.arrayBuffer(); }).then(function (a) {
        return new Promise(function (ok, bad) { ctx.decodeAudioData(a, ok, bad); });
      }).then(function (b) { buffers[k] = b; });
    });
    jobs = [Promise.all(jobs).then(renderRoar).then(function (b) { buffers.roar = b; })];
    jobs.push(renderHit('stomp').then(function (b) { buffers.stomp = b; }));
    jobs.push(renderHit('clap').then(function (b) { buffers.clap = b; }));
    [0, 1, 2].forEach(function (i) { jobs.push(renderWhistle(i).then(function (b) { (buffers.whistle = buffers.whistle || [])[i] = b; })); });
    Promise.all(jobs).then(function () { ready = true; }, function () { ready = !!buffers.roar; });
  }

  // ---- live layers
  function loop(buf, rate, offset, dest) {
    var s = ctx.createBufferSource();
    s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
    s.connect(dest);
    s.start(ctx.currentTime, offset || 0);
    return s;
  }
  function start() {
    if (layers || !ready) return;
    var roarG = ctx.createGain(), rumbleG = ctx.createGain(), rumbleF = ctx.createBiquadFilter(), hitG = ctx.createGain();
    roarG.gain.value = 0; rumbleG.gain.value = 0; hitG.gain.value = 0;
    rumbleF.type = 'lowpass'; rumbleF.frequency.value = 140;
    roarG.connect(out); rumbleF.connect(rumbleG); rumbleG.connect(out); hitG.connect(out);
    layers = {roarG: roarG, rumbleG: rumbleG, rumbleF: rumbleF, hitG: hitG, hits: new Set(), sources: [
      loop(buffers.roar, 1, Math.random() * buffers.roar.duration, roarG),
      loop(buffers.rumble, 1, Math.random() * 3, rumbleF)
    ]};
    nextHit = ctx.currentTime + 0.1; beat = 0; nextWhistle = ctx.currentTime + 0.6;
  }
  function stop() {
    if (!layers) return;
    var l = layers;
    layers = null;
    l.sources.forEach(function (s) { try { s.stop(); } catch (_) {} try { s.disconnect(); } catch (_) {} });
    l.hits.forEach(function (hit) { hit.cancel(); });
    [l.roarG, l.rumbleF, l.rumbleG, l.hitG].forEach(function (g) { try { g.disconnect(); } catch (_) {} });
  }
  function oneShot(buf, gain, rate, pan) {
    if (!buf || !layers) return;
    var s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = buf; s.playbackRate.value = rate || 1; g.gain.value = gain;
    var l = layers, p = null, done = false;
    s.connect(g);
    if (pan && ctx.createStereoPanner) { p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(l.hitG); }
    else g.connect(l.hitG);
    function cleanup() {
      if (done) return;
      done = true;
      s.onended = null;
      l.hits.delete(hit);
      [s, g, p].forEach(function (node) { if (node) try { node.disconnect(); } catch (_) {} });
    }
    var hit = {s: s, at: function (t) { try { s.start(t); } catch (_) { cleanup(); } },
      cancel: function () { try { s.stop(); } catch (_) {} cleanup(); }};
    l.hits.add(hit);
    s.onended = cleanup;
    return hit;
  }

  // What the crowd should be doing right now, 0-1.
  function currentLevel(now) {
    var v = level;
    if (now < holdUntil) v = Math.max(v, releaseLevel);
    else if (releaseFrom && now < releaseFrom + RELEASE_S * 1000)
      v = Math.max(v, releaseLevel * Math.pow(1 - (now - releaseFrom) / (RELEASE_S * 1000), 1.6));
    if (now < swellUntil) v = Math.max(v, swellLevel * Math.min(1, (swellUntil - now) / 1200));
    return v;
  }
  function soundOn() {
    try {
      var m = root.GetWithArray(root.YYASSET_REF(0x62))[0];
      return !!(m && root.ds_map_find_value(m.gmlmap_options, 'op_soundfx'));
    } catch (_) { return false; }
  }
  var targets = new WeakMap();
  // Quantize tiny changes and replace old automation rather than growing an
  // AudioParam event list at 20Hz for the duration of a match.
  function target(param, value, time, decay) {
    value = Math.round(value * 100) / 100;
    if (targets.get(param) === value) return;
    targets.set(param, value);
    var current = param.value;
    // Remove historical as well as future events, then seed the current gain.
    param.cancelScheduledValues(0);
    param.setValueAtTime(current, time);
    param.setTargetAtTime(value, time, decay);
  }
  function sleep() { if (timer !== null) { clearInterval(timer); timer = null; } }
  function update() {
    if (!ctx) return;
    var now = Date.now();
    var stale = now - lastDrive > STALE_MS;
    var v = stale || !soundOn() ? 0 : currentLevel(now);
    if (v > 0.02 && !layers) start();
    if (!layers) { if (stale && v <= 0.005) sleep(); return; }
    var t = ctx.currentTime;
    // Mix: roar leads, the rumble is felt more than heard, stomps come in
    // as the crowd builds, whistles once it is properly loud.
    target(out.gain, v > 0 ? 1 : 0, t, stale ? 0.08 : 0.15);
    target(layers.roarG.gain, 0.95 * v, t, 0.25);
    target(layers.rumbleG.gain, 0.9 * Math.min(1, v * 1.2), t, 0.4);
    var stomping = level > 0.05 && build > 0;   // only while the visitors are lined up
    target(layers.hitG.gain, stomping ? 0.75 * v : 0, t, stomping ? 0.3 : 0.5);
    if (stomping) schedule(t, v);
    if (v > 0.45 && t >= nextWhistle && buffers.whistle) {
      var low = lowPower();
      var w = buffers.whistle[Math.floor(Math.random() * buffers.whistle.length)];
      var h = oneShot(w, (0.5 + Math.random() * 0.5) * v, 0.92 + Math.random() * 0.16, Math.random() * 1.4 - 0.7);
      if (h) h.at(t + Math.random() * 0.05);
      nextWhistle = t + (low ? 2.4 : 1.1) / v + Math.random() * 1.2;
    }
    if (v <= 0.005 && (stale || now > releaseFrom + RELEASE_S * 1000 + 300)) { stop(); if (stale) sleep(); }
  }
  // Stomp, stomp, clap, rest. The tempo creeps from about 84 to 120 beats a
  // minute over the ~8 s the visitors stand at the line.
  var PATTERN = ['stomp', 'stomp', 'clap', null];
  function schedule(t, v) {
    var bpm = 84 + 36 * Math.min(1, build);
    var step = 60 / bpm / 2;
    if (nextHit < t) nextHit = t + 0.02;
    while (nextHit < t + 0.15) {
      var kind = PATTERN[beat % PATTERN.length];
      if (kind && buffers[kind]) {
        var h = oneShot(buffers[kind], kind === 'clap' ? 0.9 : 1, 0.95 + Math.random() * 0.1, 0);
        if (h) h.at(nextHit);
      }
      beat++;
      nextHit += step;
    }
  }

  function wake() {
    if (!timer) timer = setInterval(update, 50);
  }

  root.RBC27CrowdMix = {
    // Call every frame while a pressure snap is building. level 0-1 is how
    // loud, build 0-1 is how long the visitors have been at the line.
    drive: function (o) {
      if (!context()) return;
      load();
      wake();
      lastDrive = Date.now();
      level = Math.max(0, Math.min(1, Number(o && o.level) || 0));
      build = Math.max(0, Math.min(1, Number(o && o.build) || 0));
    },
    // The ball is snapped: keep the noise up for a moment, then let it go.
    hold: function () {
      var now = Date.now();
      releaseLevel = Math.max(level, currentLevel(now));
      holdUntil = now + HOLD_MS;
      releaseFrom = holdUntil;
      level = 0; build = 0;
    },
    // A stop or a sack: the place comes back up for a couple of seconds.
    swell: function (k) {
      var now = Date.now();
      swellLevel = Math.max(0, Math.min(1, k));
      swellUntil = now + 2600;
      lastDrive = now;
      if (context()) { load(); wake(); }
    },
    // Stop at once (quit, pause, end of match).
    cut: function () { level = 0; build = 0; holdUntil = 0; releaseFrom = 0; swellUntil = 0; lastDrive = 0; update(); },
    buffers: buffers,   // for the debug overlay / tests
    debug: function () { var n = Date.now(); return {ready: ready, live: !!layers, activeHits: layers ? layers.hits.size : 0, level: level, build: build, now: currentLevel(n), holdLeft: holdUntil - n}; }
  };
})(typeof window !== 'undefined' ? window : this);
