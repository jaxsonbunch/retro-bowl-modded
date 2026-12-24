/*
 * RBC27 home touchdown sound. Owns only the Web Audio effect used by
 * the offline celebration. No hooks, downloads or shared gameplay RNG.
 */
(function (root) {
  'use strict';
  if (!root || root.RBC27TouchdownAudio) return;

  function render(ctx, random) {
    const rate = 24000, length = 3 * rate;
    const buffer = ctx.createBuffer(2, length, rate);
    const left = buffer.getChannelData(0), right = buffer.getChannelData(1);

    // A pressure pulse followed by three bands of turbulent air. The
    // crack dies first, leaving the bass to roll around the stadium.
    function burst(at, size, power, pan) {
      const start = Math.floor(at * rate);
      const n = Math.min(length - start, Math.floor(size * rate * 0.84));
      const dt = 1 / (size * rate);
      const top = Math.exp(-dt / 0.022), mid = Math.exp(-dt / 0.078);
      const low = Math.exp(-dt / 0.141), pulse = Math.exp(-dt / 0.0018);
      let crack = power, air = power, rumble = power, front = power;
      let a = 0, b = 0, c = 0, d = 0;
      for (let i = 0; i < n; i++) {
        const white = 2 * random() - 1;
        a += 0.22 * (white - a);
        b += 0.065 * (a - b);
        c += 0.022 * (b - c);
        d += 0.012 * (c - d);
        const x = (front * (1 - i * dt / 0.0018) + crack * 0.44 * (white - a) +
          air * (1.13 * a + 1.42 * b) + rumble * (7.1 * c - 9.65 * d)) * Math.min(1, i / 5);
        left[start + i] += x * (1 - pan);
        right[start + i] += x * (1 + pan);
        front *= pulse; crack *= top; air *= mid; rumble *= low;
      }
    }

    burst(0, 0.9 + random() * 0.22, 1, 0);
    const count = 2 + Math.floor(random() * 3);
    let at = 0.24 + random() * 0.18;
    for (let j = 0; j < count; j++) {
      const pan = (random() - 0.5) * 0.64;
      burst(at, 0.38 + random() * 0.34, 0.44 + random() * 0.23, pan);
      // Irregular clusters of short, widely scattered sparks.
      const sparks = 22 + Math.floor(random() * 18);
      for (let k = 0; k < sparks; k++) {
        const spread = random();
        burst(at + 0.055 + spread * spread * 0.58, 0.027 + random() * 0.066,
          (0.05 + 0.21 * random()) * (1 - spread * 0.74), pan * 0.5 + random() - 0.5);
      }
      at += 0.17 + random() * 0.19;
    }

    // Staggered reflections from the stands lose treble on each pass.
    for (const channel of [left, right]) {
      const near = Math.floor(rate * (0.048 + random() * 0.034));
      const end = Math.floor(rate * (0.129 + random() * 0.057));
      const far = Math.floor(rate * (0.243 + random() * 0.069));
      let reflected = 0;
      for (let i = 0; i < length; i++) {
        const echo = (i >= near ? 0.37 * channel[i - near] : 0) +
          (i >= end ? 0.34 * channel[i - end] : 0) - (i >= far ? 0.32 * channel[i - far] : 0);
        reflected += 0.32 * (echo - reflected);
        const x = channel[i] + reflected;
        channel[i] = 0.65 * x / (1 + Math.abs(x)) * Math.min(1, (length - i) / 2400);
      }
    }
    return buffer;
  }

  // Prepare a single take between plays so scoring costs just a source
  // and a gain node. Do not retain the audio context across matches.
  const prepared = new WeakMap();
  function prepare(ctx, random) {
    if (!prepared.has(ctx)) prepared.set(ctx, render(ctx, random));
  }

  // Sum the band, cannon, crowd and booth before rounding off coincident
  // peaks. Reuse one memoryless curve per context, with no gain pumping.
  const buses = new WeakMap();
  function mix(ctx) {
    if (!ctx.createWaveShaper) return ctx.destination;
    if (buses.has(ctx)) return buses.get(ctx);
    // WaveShaper clamps outside [-1,1]. Map twice that range to the
    // curve so a hot transient still gets a gradual knee.
    const input = ctx.createGain(), limit = ctx.createWaveShaper();
    input.gain.value = 0.5;
    const curve = new Float32Array(1025);
    for (let i = 0; i < curve.length; i++) {
      const x = i / 256 - 2, a = Math.abs(x);
      curve[i] = a <= 0.58 ? x : Math.sign(x) * (0.58 + 0.30 * Math.tanh((a - 0.58) / 0.30));
    }
    limit.curve = curve;
    input.connect(limit);
    limit.connect(ctx.destination);
    buses.set(ctx, input);
    return input;
  }

  function play(ctx, random, gain = 1, output = ctx.destination) {
    const buffer = prepared.get(ctx) || render(ctx, random);
    prepared.delete(ctx);
    const source = ctx.createBufferSource(), volume = ctx.createGain();
    source.buffer = buffer;
    volume.gain.value = gain;
    source.connect(volume);
    volume.connect(output);
    let stopped = false;
    source.onended = () => {
      stopped = true;
      source.disconnect();
      volume.disconnect();
    };
    source.start();
    return function stop() {
      if (stopped) return;
      stopped = true;
      const t = ctx.currentTime;
      volume.gain.setValueAtTime(gain, t);
      volume.gain.linearRampToValueAtTime(0, t + 0.035);
      source.stop(t + 0.04);
    };
  }
  root.RBC27TouchdownAudio = {prepare, play, mix};
})(typeof window !== 'undefined' ? window : null);
