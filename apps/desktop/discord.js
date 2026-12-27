// Discord "Playing" status over the local Discord client. Does nothing when
// Discord is closed or no application id is set.
"use strict";
const net = require("net");
const path = require("path");

function pipes() {
  if (process.platform === "win32") return [...Array(10).keys()].map(i => "\\\\?\\pipe\\discord-ipc-" + i);
  const base = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || "/tmp";
  return [...Array(10).keys()].map(i => path.join(base, "discord-ipc-" + i));
}
function frame(op, body) {
  const data = Buffer.from(JSON.stringify(body));
  const head = Buffer.alloc(8);
  head.writeInt32LE(op, 0);
  head.writeInt32LE(data.length, 4);
  return Buffer.concat([head, data]);
}
function start(clientId, list = pipes()) {
  if (!clientId) return;
  const since = Math.floor(Date.now() / 1000);
  const attempt = i => {
    if (i >= list.length) return;
    const socket = net.createConnection(list[i]);
    let ready = false;
    socket.on("error", () => { if (!ready) attempt(i + 1); });
    socket.on("connect", () => socket.write(frame(0, { v: 1, client_id: clientId })));
    socket.on("data", () => {
      if (ready) return;
      ready = true;
      socket.write(frame(1, { cmd: "SET_ACTIVITY", nonce: "1", args: { pid: process.pid, activity: {
        details: "Playing Retro Bowl Ultimate",
        timestamps: { start: since },
        buttons: [
          { label: "Play", url: "https://rbmod.tech/retro-bowl-ultimate/" },
          { label: "Discord", url: "https://discord.gg/yh7SQ77Snf" }
        ]
      } } }));
    });
  };
  attempt(0);
}

module.exports = { start, frame };
