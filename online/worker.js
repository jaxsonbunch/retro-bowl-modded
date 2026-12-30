// Retro Bowl Ultimate online play: room codes and TURN keys.
// Runs on Cloudflare Workers. The game itself talks player to player; this only
// introduces the two players and hands out a TURN relay for strict networks.
import { DurableObject } from "cloudflare:workers";

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const CORS = { "Access-Control-Allow-Origin": "*" };
const STUN = [{ urls: "stun:stun.cloudflare.com:3478" }];
const ROOM_MS = 3 * 60 * 60 * 1000;
const json = (body, status = 200) => Response.json(body, { status, headers: CORS });

let usage = { at: 0, gb: 0 };

// TURN data sent since the 1st of the month, in GB. Checked every 5 minutes.
async function usedGB(env) {
  if (Date.now() - usage.at < 5 * 60 * 1000) return usage.gb;
  const day = new Date().toISOString().slice(0, 10);
  const query = `query($account:String!,$from:Date!,$to:Date!){viewer{accounts(filter:{accountTag:$account}){
    callsTurnUsageAdaptiveGroups(filter:{date_geq:$from,date_leq:$to},limit:1000){sum{egressBytes}}}}}`;
  const response = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { Authorization: "Bearer " + env.ANALYTICS_TOKEN.trim(), "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { account: env.ACCOUNT_ID.trim(), from: day.slice(0, 8) + "01", to: day } }),
  });
  const body = await response.json();
  if (!response.ok || body.errors?.length)
    throw new Error("usage check: " + (body.errors?.[0]?.message || response.status));
  const rows = body.data.viewer.accounts[0].callsTurnUsageAdaptiveGroups;
  usage = { at: Date.now(), gb: rows.reduce((n, r) => n + r.sum.egressBytes, 0) / 1e9 };
  return usage.gb;
}

// The relay is only handed out while usage is known to be under the cap. If it
// cannot be checked, players get a direct connection only, so there is no bill.
async function relay(env) {
  const missing = ["TURN_KEY_ID", "TURN_KEY_TOKEN", "ANALYTICS_TOKEN", "ACCOUNT_ID"].filter((k) => !env[k]);
  if (missing.length) return { iceServers: STUN, problem: "missing secrets: " + missing.join(", ") };
  try {
    if (await usedGB(env) >= Number(env.CAP_GB || 800)) return { iceServers: STUN, problem: "monthly cap reached" };
    const response = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID.trim()}/credentials/generate-ice-servers`, {
        method: "POST",
        headers: { Authorization: "Bearer " + env.TURN_KEY_TOKEN.trim(), "Content-Type": "application/json" },
        body: JSON.stringify({ ttl: 2 * 60 * 60 }),
      });
    if (!response.ok) return { iceServers: STUN, problem: "TURN key refused: " + response.status };
    return { iceServers: (await response.json()).iceServers };
  } catch (e) {
    console.warn(e.message);
    return { iceServers: STUN, problem: e.message };
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/room") {
      for (let tries = 0; tries < 8; tries++) {
        const code = Array.from(crypto.getRandomValues(new Uint8Array(4)), (n) => LETTERS[n % LETTERS.length]).join("");
        if (await env.ROOMS.get(env.ROOMS.idFromName(code)).open()) return json({ code });
      }
      return json({ error: "Try again" }, 503);
    }
    // Quick match: join whoever is waiting, or open a room and wait.
    if (request.method === "POST" && url.pathname === "/match") {
      for (let tries = 0; tries < 8; tries++) {
        const fresh = Array.from(crypto.getRandomValues(new Uint8Array(4)), (n) => LETTERS[n % LETTERS.length]).join("");
        if (!(await env.ROOMS.get(env.ROOMS.idFromName(fresh)).open())) continue;
        return json(await env.ROOMS.get(env.ROOMS.idFromName("quick-match")).match(fresh));
      }
      return json({ error: "Try again" }, 503);
    }
    const room = url.pathname.match(/^\/room\/([A-Z]{4})$/);
    if (room && request.headers.get("Upgrade") === "websocket")
      return env.ROOMS.get(env.ROOMS.idFromName(room[1])).fetch(request);
    // The game times an upload to here to see which player has the faster line.
    if (request.method === "POST" && url.pathname === "/speed") {
      if (Number(request.headers.get("Content-Length")) > 300000) return json({ error: "Too large" }, 413);
      await request.arrayBuffer();
      return json({ ok: true });
    }
    // Who has the online screen open, and how long Quick Match has been taking.
    if (request.method === "POST" && url.pathname === "/presence") {
      const id = url.searchParams.get("id") || "";
      if (!/^[a-z0-9]{8,24}$/.test(id)) return json({ error: "Bad id" }, 400);
      return json(await env.ROOMS.get(env.ROOMS.idFromName("quick-match")).presence(id));
    }
    if (url.pathname === "/ice") return json({ iceServers: (await relay(env)).iceServers });
    // Says what is wrong with the setup, never the keys themselves.
    if (url.pathname === "/status") {
      const { problem } = await relay(env);
      return json({ relay: !problem, problem: problem || null, quickMatch: true, speed: true });
    }
    return json({ error: "Not found" }, 404);
  },
};

// One room: two players passing connection details to each other.
export class Room extends DurableObject {
  async open() {
    if (await this.ctx.storage.get("open")) return false;
    await this.ctx.storage.put("open", true);
    await this.ctx.storage.put("made", Date.now());
    await this.ctx.storage.setAlarm(Date.now() + ROOM_MS);
    return true;
  }
  // Still looking for an opponent. A new room gets a few seconds to connect.
  async waiting() {
    if (!(await this.ctx.storage.get("open")) || (await this.ctx.storage.get("started"))) return false;
    return this.ctx.getWebSockets().length === 1 || Date.now() - (await this.ctx.storage.get("made")) < 10000;
  }
  // Only the one "quick-match" room runs this. One caller at a time, so two
  // players arriving together cannot both be told to wait.
  match(fresh) {
    return this.ctx.blockConcurrencyWhile(async () => {
      const code = await this.ctx.storage.get("next");
      if (code && (await this.env.ROOMS.get(this.env.ROOMS.idFromName(code)).waiting())) {
        const since = await this.ctx.storage.get("since");
        if (since) {
          const waits = (await this.ctx.storage.get("waits")) || [];
          await this.ctx.storage.put("waits", [...waits, Date.now() - since].slice(-10));
        }
        await this.ctx.storage.delete(["next", "since"]);
        return { code, host: false };
      }
      await this.ctx.storage.put("next", fresh);
      await this.ctx.storage.put("since", Date.now());
      return { code: fresh, host: true };
    });
  }
  // Also only the "quick-match" room. Kept in memory: every open game checks
  // in every 15 seconds, so a restart is filled back in almost at once.
  async presence(id) {
    const now = Date.now(), seen = (this.seen ||= new Map());
    seen.delete(id);
    seen.set(id, now);
    // Oldest first, so the stale ones are all at the front.
    for (const [key, at] of seen) {
      if (now - at < 40000 && seen.size <= 5000) break;
      seen.delete(key);
    }
    const waits = (await this.ctx.storage.get("waits")) || [];
    return { online: seen.size, wait: waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length / 1000) : null };
  }
  async fetch() {
    const players = this.ctx.getWebSockets();
    const [client, server] = Object.values(new WebSocketPair());
    const refuse = !(await this.ctx.storage.get("open")) ? "No game with that code"
      : players.length >= 2 || (await this.ctx.storage.get("started")) ? "That game is full" : "";
    if (refuse) {
      server.accept();
      server.send(JSON.stringify({ type: "error", error: refuse }));
      server.close(4000, refuse);
    } else {
      this.ctx.acceptWebSocket(server);
      if (players.length === 1) await this.ctx.storage.put("started", true);
      if (players.length === 1) for (const p of [players[0], server]) p.send(JSON.stringify({ type: "paired" }));
    }
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage(from, data) {
    if (typeof data !== "string" || data.length > 20000) return from.close(1009, "Too large");
    for (const p of this.ctx.getWebSockets()) if (p !== from) p.send(data);
  }
  async webSocketClose(from) {
    // A cancelled lobby is no longer joinable, even during the grace period
    // for Quick Match to open its first socket. Keep started rooms reserved.
    const others = this.ctx.getWebSockets().filter((p) => p !== from);
    if (!others.length && !(await this.ctx.storage.get("started")))
      await this.ctx.storage.delete("open");
    for (const p of others) p.send(JSON.stringify({ type: "left" }));
  }
  async alarm() {
    for (const p of this.ctx.getWebSockets()) p.close(1000, "Room expired");
    await this.ctx.storage.deleteAll();
  }
}
