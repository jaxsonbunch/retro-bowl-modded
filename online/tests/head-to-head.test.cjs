// Run with node --test online/tests/*.test.cjs. No game engine or network needed.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");

class InputEvent {
  constructor(type, fields) { Object.assign(this, { type }, fields); }
}
const browser = { window: {}, PointerEvent: InputEvent, MouseEvent: InputEvent };
for (const file of ["teams", "remote", "match"]) {
  const path = join(__dirname, "../../retro-bowl-ultimate/game/online", file + ".js");
  runInNewContext(readFileSync(path, "utf8"), browser, { filename: file });
}
const { RBUTeams, RBURemote, RBUMatch } = browser.window;

// Keep two independent reliable queues. Delivering an entire round trip in
// one call would hide races between a vote and the other player's changes.
function room() {
  const teams = { 32: {}, 33: {}, 457: {}, 900000: { pro: true }, 900001: { pro: true } };
  const queues = [[], []], starts = [[], []];
  const players = [0, 1].map((i) => RBUTeams.lineup(teams, i,
    (msg) => queues[i].push(msg), () => {}, (picks) => starts[i].push(Array.from(picks))));
  function deliver(i) { players[1 - i].receive(queues[i].shift()); }
  function flush() {
    for (let i = 0; queues[0].length || queues[1].length; i++) {
      assert.ok(i < 50);
      for (const side of [0, 1]) if (queues[side].length) deliver(side);
    }
  }
  return { host: players[0], guest: players[1], flush, deliver, starts };
}

test("each player owns one team and a single ready vote never starts a game", () => {
  const { host, guest, flush, starts } = room();
  guest.select(457);
  host.select(33);
  flush();
  assert.deepEqual(Array.from(host.picks), [33, 457]);
  assert.deepEqual(Array.from(guest.picks), [33, 457]);
  host.toggle();
  host.select(32);
  flush();
  assert.deepEqual(starts, [[], []]);
  assert.equal(guest.picks[0], 33);
  guest.toggle();
  flush();
  assert.deepEqual(starts, [[[33, 457]], [[33, 457]]]);
  guest.toggle();
  host.select(32);
  flush();
  assert.equal(starts[0].length, 1);
});

test("unknown IDs, duplicates and NFL vs college cannot lock a lineup", () => {
  const { host, guest, flush, starts } = room();
  host.receive({ type: "team", uid: 42 });
  host.receive({ type: "team", uid: "32" });
  assert.equal(host.picks[1], null);
  host.select(900000);
  for (const pick of [32, 900000]) {
    guest.select(pick);
    flush();
    assert.ok(host.problem());
    host.toggle();
    guest.toggle();
    flush();
    assert.deepEqual(starts, [[], []]);
  }
  guest.select(900001);
  flush();
  assert.equal(host.problem(), "");
  host.toggle();
  guest.toggle();
  flush();
  assert.deepEqual(starts, [[[900000, 900001]], [[900000, 900001]]]);
});

test("changing away and back invalidates a vote still in transit", () => {
  const { host, guest, flush, starts } = room();
  host.select(32); guest.select(33); flush();
  guest.toggle();
  host.select(457); host.select(32); host.toggle();
  flush();
  assert.deepEqual(starts, [[], []]);
  assert.deepEqual(Array.from(host.ready), [true, false]);
  assert.deepEqual(Array.from(guest.ready), [true, false]);
  guest.toggle(); flush();
  assert.equal(starts[1].length, 1);
});

test("unready crossing the last vote cancels kickoff on both sides", () => {
  for (const first of ["guest", "host"]) {
    const game = room();
    const { host, guest, flush, starts } = game;
    host.select(32); guest.select(33); flush();
    game[first].toggle(); flush();
    host.toggle(); guest.toggle(); flush();
    assert.deepEqual(starts, [[], []]);
    game[first].toggle(); flush();
    assert.deepEqual(starts, [[[32, 33]], [[32, 33]]]);
  }
});

test("a confirmation from a previous ready cycle cannot start only the host", () => {
  const { host, guest, flush, deliver, starts } = room();
  host.select(32); guest.select(33); flush();
  host.toggle(); host.toggle(); // Ready and Unready are both in transit.
  guest.toggle();
  deliver(0); // The guest confirms the first ready cycle.
  deliver(0);
  guest.toggle();
  deliver(1); // The guest's first vote arrives.
  host.toggle();
  deliver(1); // The old confirmation arrives before the guest's Unready.
  flush();
  assert.deepEqual(starts, [[], []]);
  assert.deepEqual(Array.from(host.ready), [true, false]);
  assert.deepEqual(Array.from(guest.ready), [true, false]);
  guest.toggle(); flush();
  assert.deepEqual(starts, [[[32, 33]], [[32, 33]]]);
});

test("defense stays locked on the line, in the aim dead zone, while paused and on dead balls", () => {
  const live = (state, ball, dead = false) => !!RBUMatch.liveBall({ gmlstate: state }, { gmlstate: ball, gmlis_dead: dead });
  for (const b of [0, 1, 4, 7, undefined]) assert.equal(live(2, b), false);
  for (const gmlkicking of [1, 2, 3]) {
    const c = { gmlstate: 2, gmlkicking };
    assert.equal(RBUMatch.liveBall(c, { gmlstate: 2 }), false);
    assert.equal(RBUMatch.liveBall(c, { gmlstate: 3 }), true);
  }
  for (const b of [2, 3, 5, 19]) {
    assert.equal(live(2, b), true);
    assert.equal(live(10, b), false);
    assert.equal(live(2, b, true), false);
  }
});

function controller() {
  const events = [];
  const canvas = {
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 600, height: 300 }),
    dispatchEvent(e) { if (e.type.startsWith("pointer")) events.push([e.type, e.clientX, e.clientY]); },
  };
  const input = RBURemote.receiver(canvas);
  const send = (type, seq, x, gesture = 1) => input.play({ type: "pointer" + type, seq, gesture, x, y: 0.5 });
  return { input, events, send };
}

test("a batched throw spans game steps and recovers a lost final move", () => {
  const { input, events, send } = controller();
  send("down", 1, .5); send("move", 2, .4); send("up", 4, .25);
  assert.equal(send("move", 3, .3), false);
  assert.deepEqual(events, [["pointerdown", 310, 170]]);
  input.step();
  assert.deepEqual(events.at(-1), ["pointermove", 160, 170]);
  input.step();
  assert.deepEqual(events.at(-1), ["pointerup", 160, 170]);
  assert.equal(events.length, 3);
});

test("short taps survive a frame and possession changes release device zero", () => {
  const { input, events, send } = controller();
  send("down", 1, .5); send("up", 2, .5);
  assert.equal(events.length, 1);
  input.step();
  assert.equal(events.at(-1)[0], "pointerup");
  input.step();
  send("down", 3, .5); send("move", 4, .3);
  input.reset(); input.step();
  assert.equal(events.at(-1)[0], "pointercancel");
  assert.equal(send("move", 5, .2), false);
  assert.equal(send("down", 1, NaN, 2), false);
  assert.equal(send("down", 1, .6, 2), true);
  assert.equal(events.at(-1)[0], "pointerdown");
});

test("video coordinates exclude letterbox bars and wait for a decoded size", () => {
  const video = { videoWidth: 0, videoHeight: 0, getBoundingClientRect: () => ({ left: 0, top: 0, width: 844, height: 390 }) };
  assert.equal(RBURemote.videoBox(video), null);
  Object.assign(video, { videoWidth: 960, videoHeight: 540 });
  const box = RBURemote.videoBox(video);
  assert.ok(Math.abs(box.width - 390 * 16 / 9) < .01);
  assert.equal(box.left + box.width / 2, 422);
});

test("an out-of-order drag cannot release another gesture", () => {
  const { input, events, send } = controller();
  assert.equal(send("move", 4, .4), false);
  assert.equal(send("down", 2, .5), true);
  assert.equal(send("down", 3, .3, 2), false);
  assert.equal(send("up", 5, .25, 2), false);
  assert.equal(send("move", 4, .3), true);
  assert.equal(send("move", 3, .2), false);
  assert.equal(send("cancel", 6, .3), true);
  input.step();
  assert.deepEqual(events.map(([kind]) => kind), ["pointerdown", "pointercancel"]);
  assert.equal(send("up", 7, .2), false);
  assert.equal(send("down", 8, .3, 3), true);
});

test("defensive taps only pick a player and a second finger cannot interrupt a throw", () => {
  const { window } = browser;
  const listeners = new Map(), sent = [];
  const events = {
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type) { listeners.delete(type); },
  };
  Object.assign(window, events);
  const video = {
    ...events, videoWidth: 100, videoHeight: 50,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 150 }),
  };
  const state = { role: "defense", turn: 1 };
  const sender = RBURemote.send(video, { send: (msg, motion) => sent.push({ ...msg, motion }) }, () => state);
  const touch = (type, pointerId, clientY) => listeners.get("pointer" + type)({
    type: "pointer" + type, pointerId, button: 0, clientX: 100, clientY, preventDefault() {},
  });
  touch("down", 1, 10); // black bar
  touch("down", 1, 75);
  touch("move", 1, 70);
  touch("up", 1, 75);
  assert.deepEqual(sent.map((m) => m.type), ["pick"]);
  Object.assign(state, { role: "offense", turn: 2 });
  touch("down", 2, 75);
  touch("move", 2, 65);
  touch("down", 3, 25);
  touch("up", 3, 25);
  touch("up", 2, 175);
  assert.deepEqual(sent.slice(1).map((m) => [m.type, m.turn, m.y, m.motion]), [
    ["pointerdown", 2, .5, false], ["pointermove", 2, .4, true], ["pointerup", 2, 1, false],
  ]);
  touch("down", 4, 75);
  listeners.get("blur")();
  assert.equal(sent.at(-1).type, "pointercancel");
  sender.remove();
  assert.equal(listeners.size, 0);
});

test("a failed catalog load can retry and the picker includes every college division", async () => {
  let ok = false;
  browser.fetch = async (path) => ({
    ok, text: async () => readFileSync(join(__dirname, "../../retro-bowl-ultimate/game", path), "utf8"),
  });
  browser.window.RBC27FranchiseMatch = {
    exhibitionTeams: () => [{ uid: 900000, name: "Buffalo" }, { uid: 900026, name: "Green Bay" }],
    onlineVenue: (uid) => ({ home: { conference: uid === 900000 ? "AFC" : "NFC" } }),
  };
  await assert.rejects(RBUTeams.load(), /Teams unavailable/);
  ok = true;
  const { college, pro } = await RBUTeams.load();
  const tiers = Object.values(college.teams).map((t) => college.confs[t.conference].tier);
  assert.deepEqual([...new Set(tiers)].sort(), [1, 2, 3]);
  assert.equal(pro.teams[900000].conference, 1);
  assert.equal(pro.teams[900026].conference, 2);
});

test("only the host sets the quarter length, and changing it clears ready votes", () => {
  const { host, guest, flush, starts } = room();
  host.select(33); guest.select(457); flush();
  guest.toggle(); flush();
  host.nextLength(); flush();
  assert.equal(guest.settings.minutes, 3);
  assert.deepEqual(Array.from(host.ready), [false, false]);
  assert.deepEqual(Array.from(guest.ready), [false, false]);
  guest.nextLength(); guest.receive({ type: "nothing" }); flush();
  assert.equal(host.settings.minutes, 3);
  host.receive({ type: "length", minutes: 5 });
  assert.equal(host.settings.minutes, 3);
  host.toggle(); guest.toggle(); flush();
  assert.equal(starts[0].length, 1);
  assert.equal(starts[1].length, 1);
});

test("a ready vote for the old quarter length cannot start the game", () => {
  const { host, guest, flush, starts, deliver } = room();
  host.select(33); guest.select(457); flush();
  host.toggle(); flush();
  guest.toggle();      // the guest readies up for 1 minute...
  host.toggle();       // ...as the host backs out
  host.nextLength();   // and changes the length
  flush();
  assert.deepEqual(starts, [[], []]);
});
