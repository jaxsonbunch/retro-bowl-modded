// Player-to-player link for online games. RBUNet.host(server) or
// RBUNet.join(server, code) gives a link with send(), onmessage and onclose.
(function (root) {
  "use strict";
  async function call(server, path, method) {
    const response = await fetch(server + path, { method: method || "GET" });
    if (!response.ok) throw new Error("Online play is unavailable");
    return response.json();
  }
  async function connect(server, code, hosting, stream) {
    const { iceServers } = await call(server, "/ice");
    const socket = new WebSocket(server.replace(/^http/, "ws") + "/room/" + code);
    const peer = new RTCPeerConnection({ iceServers });
    const link = { code, onmessage: null, onclose: null, stream: null };
    const early = [];
    let channel, done, fail, closed = false, chain = Promise.resolve();
    const ready = new Promise((resolve, reject) => { done = resolve; fail = reject; });
    const signal = (msg) => { if (socket.readyState === 1) socket.send(JSON.stringify(msg)); };
    function end(reason) {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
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
    let timer = hosting ? 0 : setTimeout(() => end("Could not connect"), 20000);
    function use(c) {
      channel = c;
      channel.onopen = () => { clearTimeout(timer); socket.close(); done(link); };
      channel.onmessage = (e) => { if (link.onmessage) link.onmessage(JSON.parse(e.data)); };
      channel.onclose = () => end("Your opponent left");
    }
    peer.onicecandidate = (e) => { if (e.candidate) signal({ type: "ice", candidate: e.candidate }); };
    peer.onconnectionstatechange = () => { if (peer.connectionState === "failed") end("Connection lost"); };
    // The host's game picture and sound, for the guest to watch.
    if (hosting && stream) for (const track of stream.getTracks()) {
      if (track.kind === "video") track.contentHint = "motion";
      const sender = peer.addTrack(track, stream);
      if (track.kind !== "video") continue;
      // Current beats sharp: give up detail before frames.
      try {
        const params = sender.getParameters();
        params.degradationPreference = "maintain-framerate";
        sender.setParameters(params).catch(() => {});
      } catch (_) {}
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
        if (!hosting) return;
        use(peer.createDataChannel("game", { ordered: true }));
        await peer.setLocalDescription(await peer.createOffer());
        return signal({ type: "sdp", sdp: peer.localDescription });
      }
      if (msg.type === "ice") {
        if (peer.remoteDescription) return peer.addIceCandidate(msg.candidate);
        return void early.push(msg.candidate);
      }
      if (msg.type === "sdp") {
        await peer.setRemoteDescription(msg.sdp);
        for (const c of early.splice(0)) await peer.addIceCandidate(c);
        if (!hosting) {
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
      return Object.assign(await connect(server, code, host, host ? picture() : undefined), { hosting: host });
    },
    async up(server) {
      try { return await call(server, "/status"); } catch (_) { return null; }
    },
    async host(server, stream) {
      const { code } = await call(server, "/room", "POST");
      return connect(server, code, true, stream);
    },
    join(server, code) {
      code = String(code).trim().toUpperCase();
      if (!/^[A-Z]{4}$/.test(code)) return Promise.reject(new Error("Codes are 4 letters"));
      return connect(server, code, false);
    },
  };
})(window);
