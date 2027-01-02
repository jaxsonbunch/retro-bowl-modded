// Player-to-player link for online games. Only the two browsers see gameplay.
(function (root) {
  "use strict";
  const VERSION = 5; // Both sides must agree on teams, quarter length and ready votes.
  async function call(server, path, method, signal) {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    if (signal?.aborted) cancel();
    signal?.addEventListener("abort", cancel);
    const timer = setTimeout(cancel, 12000);
    try {
      const response = await fetch(server + path, { method, signal: controller.signal });
      if (!response.ok) throw Error();
      return await response.json();
    } catch (_) {
      throw Error("Online play is unavailable");
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
    }
  }

  // How fast this side can upload, in Mbit/s. The faster one should run the
  // game, because that side sends the picture. 0 if it cannot be measured.
  async function uploadSpeed(server) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 5000);
    try {
      const body = new Uint8Array(200000), from = performance.now();
      const response = await fetch(server + "/speed", { method: "POST", body, signal: stop.signal });
      return response.ok ? body.length * 8 / 1000 / (performance.now() - from) : 0;
    } catch (_) { return 0; }
    finally { clearTimeout(timer); }
  }

  async function connect(server, mode, code, picture, cancel) {
    // Get the relay configuration before reserving a room. A slow or
    // cancelled request must not leave a Quick Match opponent waiting.
    const { iceServers } = await call(server, "/ice", "GET", cancel);
    let creator = false;
    if (mode !== "join") {
      const room = await call(server, mode === "host" ? "/room" : "/match", "POST", cancel);
      code = room.code;
      creator = mode === "host" || room.host;
    }
    if (cancel?.aborted) throw Error("Cancelled");
    const peer = new RTCPeerConnection({ iceServers });
    const socket = new WebSocket(server.replace(/^http/, "ws") + "/room/" + code);
    const link = { code, creator, hosting: false, onmessage: null, onclose: null, stream: null };
    const speed = uploadSpeed(server);
    const early = [];
    let channel, motion, done, fail, closed = false, chain = Promise.resolve(), lost;
    const ready = new Promise((resolve, reject) => { done = resolve; fail = reject; });
    const signal = (msg) => { if (socket.readyState === 1) socket.send(JSON.stringify(msg)); };
    // The round trip to the other player, in ms, for timing moves fairly.
    const ping = setInterval(async () => {
      try {
        for (const s of (await peer.getStats()).values())
          if (s.type === "candidate-pair" && s.nominated && s.currentRoundTripTime >= 0)
            link.rtt = s.currentRoundTripTime * 1000;
      } catch (_) {}
    }, 2000);
    function end(reason) {
      if (closed) return;
      closed = true;
      clearInterval(ping);
      clearTimeout(timer);
      clearTimeout(lost);
      root.removeEventListener("pagehide", leave);
      cancel?.removeEventListener("abort", leave);
      socket.close();
      peer.close();
      fail(new Error(reason));
      link.onclose?.(reason);
    }
    const leave = () => end("You left");
    root.addEventListener("pagehide", leave);
    cancel?.addEventListener("abort", leave, { once: true });
    // Don't wait forever for a failed socket. Once the room is open its
    // creator can wait for the other player without a negotiation timeout.
    const timeout = () => setTimeout(() => end("Could not connect"), 20000);
    let timer = timeout();
    socket.onopen = () => { if (creator) clearTimeout(timer); };

    function read(e) {
      if (closed || typeof e.data !== "string" || e.data.length > 65536) return;
      let msg;
      try { msg = JSON.parse(e.data); } catch (_) { return; }
      if (typeof msg?.type === "string") link.onmessage?.(msg);
    }
    function use(c) {
      // Stale stick and drag coordinates should never hold up a release or
      // a pause. Each movement is replaceable and carries a sequence number.
      if (c.label === "motion") {
        motion = c;
        c.onmessage = read;
        return;
      }
      if (c.label !== "game" || channel) return c.close();
      channel = c;
      c.onopen = () => { clearTimeout(timer); socket.close(); done(link); };
      c.onmessage = read;
      c.onclose = () => end("Your opponent left");
    }
    peer.onicecandidate = (e) => { if (e.candidate) signal({ type: "ice", candidate: e.candidate }); };
    peer.onconnectionstatechange = () => {
      clearTimeout(lost);
      if (peer.connectionState === "failed") end("Connection lost");
      if (peer.connectionState === "disconnected") lost = setTimeout(() => end("Connection lost"), 12000);
    };
    async function send(stream) {
      for (const track of stream.getTracks()) {
        if (track.kind === "video") track.contentHint = "motion";
        // Let WebRTC play video without waiting for the audio jitter buffer.
        // Recombine the tracks on the receiving player's video element.
        const sender = peer.addTrack(track, new MediaStream([track]));
        try {
          const params = sender.getParameters();
          if (!params.encodings?.length) params.encodings = [{}];
          if (track.kind === "video") {
            params.degradationPreference = "maintain-framerate";
            Object.assign(params.encodings[0], { maxBitrate: 1200000, maxFramerate: 45 });
          } else params.encodings[0].maxBitrate = 32000;
          await sender.setParameters(params);
        } catch (_) {} // Older browsers choose their own encoding settings.
      }
    }
    async function takeOver() {
      link.hosting = true;
      use(peer.createDataChannel("game", { ordered: true }));
      use(peer.createDataChannel("motion", { ordered: false, maxRetransmits: 0 }));
      await send(picture());
      await peer.setLocalDescription(await peer.createOffer());
      signal({ type: "sdp", sdp: peer.localDescription });
    }
    const incoming = new MediaStream();
    peer.ontrack = (e) => {
      try { e.receiver.jitterBufferTarget = 0; e.receiver.playoutDelayHint = 0; } catch (_) {}
      incoming.addTrack(e.track);
      link.stream = incoming;
    };
    peer.ondatachannel = (e) => use(e.channel);
    let decided = false;
    async function handle(msg) {
      if (closed) return;
      if (msg.type === "error") return end(msg.error);
      if (msg.type === "left") return peer.remoteDescription ? undefined : end("Your opponent left");
      if (msg.type === "paired") {
        clearTimeout(timer);
        timer = timeout();
        link.onpaired?.();
        return void speed.then((mine) => signal({ type: "speed", mbps: mine, version: VERSION, name: root.RBUName?.mine() || "" }));
      }
      if (msg.type === "speed") {
        if (decided) return;
        if (msg.version !== VERSION) return end("Both players must update the game");
        decided = true;
        link.theirName = msg.name;
        const mine = await speed, theirs = Number(msg.mbps) || 0;
        if (closed) return;
        const faster = mine && theirs && mine > theirs * 1.25, slower = mine && theirs && theirs > mine * 1.25;
        if (faster || (creator && !slower)) await takeOver();
        return;
      }
      if (msg.type === "ice") {
        if (peer.remoteDescription) return peer.addIceCandidate(msg.candidate);
        return void early.push(msg.candidate);
      }
      if (msg.type === "sdp") {
        await peer.setRemoteDescription(msg.sdp);
        for (const c of early.splice(0)) await peer.addIceCandidate(c);
        if (msg.sdp.type === "offer") {
          await peer.setLocalDescription(await peer.createAnswer());
          signal({ type: "sdp", sdp: peer.localDescription });
        }
      }
    }
    socket.onmessage = (e) => { chain = chain.then(() => handle(JSON.parse(e.data))).catch(() => end("Could not connect")); };
    socket.onclose = () => { chain.then(() => { if (!channel) end("Could not connect"); }); };
    link.send = (value, replaceable = false) => {
      const c = replaceable && motion?.readyState === "open" ? motion : channel;
      if (closed || c?.readyState !== "open" || (replaceable && c.bufferedAmount > 16384)) return;
      try { c.send(JSON.stringify(value)); } catch (_) { end("Connection lost"); }
    };
    link.close = leave;
    link.ready = ready;
    return link;
  }
  root.RBUNet = {
    quick(server, picture, signal) {
      return connect(server, "quick", null, picture, signal);
    },
    async up(server, signal) {
      try { return await call(server, "/status", "GET", signal); } catch (_) { return null; }
    },
    host(server, picture, signal) {
      return connect(server, "host", null, picture, signal);
    },
    join(server, code, picture, signal) {
      code = String(code).trim().toUpperCase();
      if (!/^[A-Z]{4}$/.test(code)) return Promise.reject(new Error("Codes are 4 letters"));
      return connect(server, "join", code, picture, signal);
    },
  };
})(window);
