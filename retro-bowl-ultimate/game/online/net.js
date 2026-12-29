// Player-to-player link for online games. RBUNet.host(server) or
// RBUNet.join(server, code) gives a link with send(), onmessage and onclose.
(function (root) {
  "use strict";
  async function call(server, path, method) {
    const response = await fetch(server + path, { method: method || "GET" });
    if (!response.ok) throw new Error("Online play is unavailable");
    return response.json();
  }
  // How fast this side can upload, in Mbit/s. The faster one should run the
  // game, because that side sends the picture. 0 if it cannot be measured.
  async function uploadSpeed(server) {
    try {
      const body = new Uint8Array(200000);
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 5000);
      const from = performance.now();
      const response = await fetch(server + "/speed", { method: "POST", body, signal: stop.signal });
      clearTimeout(timer);
      return response.ok ? body.length * 8 / 1000 / (performance.now() - from) : 0;
    } catch (_) { return 0; }
  }
  async function connect(server, code, creator, picture) {
    const { iceServers } = await call(server, "/ice");
    const socket = new WebSocket(server.replace(/^http/, "ws") + "/room/" + code);
    const peer = new RTCPeerConnection({ iceServers });
    const link = { code, creator, hosting: false, onmessage: null, onclose: null, stream: null };
    const speed = uploadSpeed(server);
    let chosen = false, patience = 0;
    const early = [];
    let channel, done, fail, closed = false, chain = Promise.resolve();
    const ready = new Promise((resolve, reject) => { done = resolve; fail = reject; });
    const signal = (msg) => { if (socket.readyState === 1) socket.send(JSON.stringify(msg)); };
    function end(reason) {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      clearTimeout(patience);
      root.removeEventListener("pagehide", leave);
      socket.close();
      peer.close();
      fail(new Error(reason));
      if (link.onclose) link.onclose(reason);
    }
    // Closing the tab tells the opponent straight away.
    const leave = () => end("You left");
    root.addEventListener("pagehide", leave);
    // A host waits as long as the friend takes to type the code. Once both are
    // in, the connection has 20 seconds.
    let timer = creator ? 0 : setTimeout(() => end("Could not connect"), 20000);
    function use(c) {
      channel = c;
      channel.onopen = () => { clearTimeout(timer); socket.close(); done(link); };
      channel.onmessage = (e) => { if (link.onmessage) link.onmessage(JSON.parse(e.data)); };
      channel.onclose = () => end("Your opponent left");
    }
    peer.onicecandidate = (e) => { if (e.candidate) signal({ type: "ice", candidate: e.candidate }); };
    peer.onconnectionstatechange = () => { if (peer.connectionState === "failed") end("Connection lost"); };
    // The host's game picture and sound, for the guest to watch.
    async function send(stream) {
      for (const track of stream.getTracks()) {
        if (track.kind === "video") track.contentHint = "motion";
        const sender = peer.addTrack(track, stream);
        // A ceiling on what goes out, so a fast line is not filled up and a
        // slow one does not choke. Current beats sharp: give up detail first.
        try {
          const params = sender.getParameters();
          if (!params.encodings?.length) params.encodings = [{}];
          if (track.kind === "video") {
            params.degradationPreference = "maintain-framerate";
            Object.assign(params.encodings[0], { maxBitrate: 1200000, maxFramerate: 45 });
          } else params.encodings[0].maxBitrate = 32000;
          await sender.setParameters(params).catch(() => {});
        } catch (_) {}
      }
    }
    // This side runs the game: offer the other one the picture.
    async function takeOver() {
      chosen = link.hosting = true;
      clearTimeout(patience);
      use(peer.createDataChannel("game", { ordered: true }));
      if (picture) await send(picture());
      await peer.setLocalDescription(await peer.createOffer());
      signal({ type: "sdp", sdp: peer.localDescription });
    }
    peer.ontrack = (e) => {
      // Show each frame as it arrives instead of queueing some up.
      try { e.receiver.jitterBufferTarget = 0; e.receiver.playoutDelayHint = 0; } catch (_) {}
      link.stream = e.streams[0];
    };
    peer.ondatachannel = (e) => use(e.channel);
    async function handle(msg) {
      if (msg.type === "error") return end(msg.error);
      // Each side hangs up on the room once its end of the link is open, which
      // can be a moment before ours is. Only an early hang up means they quit.
      if (msg.type === "left") return peer.remoteDescription ? undefined : end("Your opponent left");
      if (msg.type === "paired") {
        clearTimeout(timer);
        timer = setTimeout(() => end("Could not connect"), 20000);
        // An opponent on an older copy never says its speed, so do not wait.
        if (creator) patience = setTimeout(() => { if (!chosen) chain = chain.then(takeOver).catch(() => end("Could not connect")); }, 7000);
        return void speed.then((mine) => signal({ type: "speed", mbps: mine }));
      }
      if (msg.type === "speed") {
        if (chosen) return;
        const mine = await speed, theirs = Number(msg.mbps) || 0;
        // Close to even, or unknown: whoever made the game keeps it.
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
          chosen = true;
          clearTimeout(patience);
          await peer.setLocalDescription(await peer.createAnswer());
          signal({ type: "sdp", sdp: peer.localDescription });
        }
      }
    }
    // One at a time: a candidate must not overtake the description before it.
    socket.onmessage = (e) => { chain = chain.then(() => handle(JSON.parse(e.data))).catch(() => end("Could not connect")); };
    socket.onclose = () => { if (!channel || channel.readyState !== "open") chain.then(() => { if (!channel) end("Could not connect"); }); };
    link.send = (value) => { if (channel && channel.readyState === "open") channel.send(JSON.stringify(value)); };
    link.close = () => end("You left");
    link.ready = ready;
    return link;
  }
  root.RBUNet = {
    // Paired with a stranger. Only the host needs a picture to send.
    async quick(server, picture) {
      const { code, host } = await call(server, "/match", "POST");
      return connect(server, code, host, picture);
    },
    async up(server) {
      try { return await call(server, "/status"); } catch (_) { return null; }
    },
    async host(server, picture) {
      const { code } = await call(server, "/room", "POST");
      return connect(server, code, true, picture);
    },
    join(server, code, picture) {
      code = String(code).trim().toUpperCase();
      if (!/^[A-Z]{4}$/.test(code)) return Promise.reject(new Error("Codes are 4 letters"));
      return connect(server, code, false, picture);
    },
  };
})(window);
