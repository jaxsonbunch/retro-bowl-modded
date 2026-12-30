// Run from the repo root. See online/README.md for the optional test dependencies.
// Each page gets its own browser context, storage, input devices and WebRTC peer.
const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { join } = require("node:path");
const { chromium } = require("playwright");
const { Miniflare } = require("miniflare");
const serve = require("serve-handler");

const root = join(__dirname, "../..");
const address = "127.0.0.1";
const action = (p, name) => p.locator('#rbo [data-act="' + name + '"]');
const text = (p, label) => p.locator("#rbo").getByText(label, { exact: true }).first().waitFor();
const tick = (p, ms) => p.waitForTimeout(ms);
const phone = { width: 844, height: 390 };
const tap = (p, x, y) => p.touchscreen.tap(phone.width * x, phone.height * y);
const errors = [];

async function open(browser, url) {
  const p = await browser.newPage({ viewport: phone, hasTouch: true, isMobile: true });
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("dialog", (d) => { errors.push(d.message()); d.dismiss(); });
  await p.goto(url, { waitUntil: "domcontentloaded" });
  await p.locator("#rbu-boot").waitFor({ state: "detached", timeout: 90000 });
  await p.locator("#rbm [data-online]").tap();
  await text(p, "HEAD TO HEAD");
  await p.locator("#rbo-name").fill("taz");
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/home.png" });
  return p;
}

async function connect(a, b, quick) {
  if (quick) {
    await Promise.all([a, b].map((p) => action(p, "quick").tap()));
  } else {
    await action(a, "host").tap();
    const code = await a.locator("#rbo-room").innerText();
    assert.match(code, /^[A-Z]{4}$/);
    await action(b, "join").tap();
    const field = b.locator("#rbo-code");
    await field.pressSequentially(code.toLowerCase(), { delay: 55 });
    assert.equal(await field.inputValue(), code);
    await field.press("Enter");
  }
  await Promise.all([a, b].map((p) => action(p, "ready").waitFor()));
  if (process.env.SHOTS) await a.screenshot({ path: process.env.SHOTS + "/ready.png" });
  // The side with the faster upload can be the one that joined by code.
  return /AWAY - TAZ \(YOU\)/.test(await a.locator("#rbo").innerText()) ? [a, b] : [b, a];
}

// Both typed the same name, so P2 gets a number on both screens.
async function checkNames(a) {
  assert.match(await a.locator("#rbo").innerText(), /HOME - TAZ \(1\)/);
}

async function pick(p, team, conference, division) {
  const grid = p.locator("#rbc-tpick");
  await action(p, division ? "college" : "pro").tap();
  if (division) await grid.locator('[data-div="' + division + '"]').tap();
  await grid.locator('[data-conf="' + conference + '"]').tap();
  await grid.locator('[data-team="' + team + '"]').tap();
  await grid.waitFor({ state: "hidden" });
}

async function start(host, guest, teams) {
  await checkNames(host);
  await checkNames(guest);
  await text(host, "PRESS READY TO PLAY");
  await action(guest, "ready").tap();
  await text(guest, "WAITING FOR OPPONENT");
  assert.equal(await host.evaluate(() => !!RBC27.controller()), false);
  await action(host, "ready").tap();
  await Promise.all([host, guest].map((p) => p.locator("#rbo").waitFor({ state: "hidden", timeout: 40000 })));
  await guest.waitForFunction(() => document.querySelector("#rbo-video")?.videoWidth > 0);
  assert.deepEqual(await host.evaluate(() =>
    RBC27.controller().gmlteam.map((t) => Number(ds_map_find_value(t, "uid")))), teams);
  assert.equal(await guest.evaluate(() => !!RBC27.controller()), false);
}

// A real touch can remain down across multiple engine steps (and the snap).
async function finger(p) {
  const session = await p.context().newCDPSession(p);
  const send = (type, x, y) => session.send("Input.dispatchTouchEvent", {
    type, touchPoints: x == null ? [] : [{ x, y }],
  });
  return {
    down: (x, y) => send("touchStart", x, y),
    move: (x, y) => send("touchMove", x, y),
    async cancel() { await send("touchCancel"); await session.detach(); },
    async up() { await send("touchEnd"); await session.detach(); },
  };
}

async function state(p) {
  return p.evaluate(() => {
    const c = RBC27.controller(), b = c && RBDefense.ball();
    if (!c) return null;
    return { phase: c.gmlstate, down: c.gmldown, side: Number(c.gmlpossession), kick: c.gmlkicking,
      quarter: c.gmlquarter, ball: b?.gmlstate, dead: b?.gmlis_dead, alarm: c.alarm[0],
      popup: instance_number(YYASSET_REF(0x4f)), held: [mouse_check_button(1), device_mouse_check_button(0, 1)] };
  });
}

async function checkAudible(host, qb, defense) {
  const counts = () => host.evaluate(() => {
    const c = RBC27.controller();
    return [c.gmlaudibles, c.gmlaudibles_p2];
  });
  const before = await counts(), side = qb === host ? 0 : 1;
  assert.ok(before[side] > 0, "missing Change Play allowance for P" + (side + 1));
  // The bottom left of the native Change Play button used to overlap Quit.
  const target = await host.evaluate(() => {
    const btn = GetWithArray(YYASSET_REF(0x7a))[0];
    return [(btn.x + 8) / display_get_gui_width(), (btn.y + btn.sprite_height - 4) / display_get_gui_height()];
  });
  await tap(defense, ...target);
  await tick(host, 300);
  assert.deepEqual(await counts(), before);
  await tap(qb, ...target);
  await tick(host, 600);
  before[side]--;
  assert.deepEqual(await counts(), before);
  assert.equal(await qb.locator(".rbo-quit").innerText(), "QUIT");
  assert.equal((await state(host)).ball, 0);
}

async function checkDefense(host, qb, defense) {
  for (const player of [qb, defense]) {
    await player.locator(".rbo-pause").tap();
    const resume = player.locator('.rbo-screen [data-act="resume"]');
    await resume.waitFor({ timeout: 5000 });
    assert.equal((await state(host)).phase, 10);
    await resume.tap();
    await host.waitForFunction(() => RBC27.controller()?.gmlstate === 2);
    await tick(host, 400);
  }
  await qb.locator("#rbo-art").waitFor();
  assert.equal(await defense.locator("#rbo-art").count(), 0);
  await checkAudible(host, qb, defense);
  const positions = () => host.evaluate(() => GetWithArray(YYASSET_REF(0x6d)).map((p) => [p.x, p.y]));
  const atLine = await positions();
  assert.equal(atLine.length, 11);
  // Tapping on defense can select a player, never act as the quarterback.
  await tap(defense, .5, .5);
  assert.ok(await defense.locator(".rbo-switch").isVisible(), "defender switch button");
  const rect = await defense.locator(".rbo-stick").boundingBox();
  const pad = await finger(defense), aim = await finger(qb);
  await pad.down(rect.x + rect.width / 2, rect.y + 2);
  await tick(host, 700);
  assert.equal((await state(host)).ball, 0);
  assert.deepEqual((await state(host)).held, [0, 0]);
  assert.deepEqual(await positions(), atLine);
  // An OS interruption during the aim must release device zero so the
  // same quarterback can immediately start another gesture.
  const interrupted = await finger(qb);
  await interrupted.down(422, 195);
  await host.waitForFunction(() => RBDefense.ball()?.gmlstate === 1, null, { timeout: 3000 });
  await interrupted.cancel();
  await host.waitForFunction(() => RBDefense.ball()?.gmlstate === 0, null, { timeout: 3000 });
  assert.deepEqual((await state(host)).held, [0, 0]);
  await aim.down(422, 195);
  await host.waitForFunction(() => RBDefense.ball()?.gmlstate === 1, null, { timeout: 3000 });
  await tick(host, 350);
  assert.deepEqual(await positions(), atLine);
  await aim.move(253, 214);
  await host.waitForFunction(() => RBDefense.ball()?.gmlstate === 2 &&
    GetWithArray(YYASSET_REF(0x6d)).some((p) => p.gmljforce > .5 && Math.abs(p.gmljdir - 90) < 2),
    null, { timeout: 3000 });
  await aim.up();
  await pad.up();
  await tick(host, 250);
  assert.deepEqual((await state(host)).held, [0, 0]);
}

async function play(host, guest, full) {
  const seen = new Set(), snaps = [0, 0], quarters = new Set();
  const until = Date.now() + (full ? 900000 : 180000);
  let seeded = false, handoffs = 0;
  // The camera is active while drawing routes. Read the running back's
  // screen position so a real tap can run the ball in the four-quarter test.
  if (full) await host.evaluate(() => {
    RBC27.modifiers("route.visible").add("test/handoff", () => {
      const inst = GetWithArray(YYASSET_REF(RBC27.ASSET.OFFENSE)).find((p) => p.gmlposition === 2);
      if (!inst) return;
      const cam = camera_get_active();
      window.rbSpot = [(inst.x - camera_get_view_x(cam)) / camera_get_view_width(cam),
        (inst.y - camera_get_view_y(cam)) / camera_get_view_height(cam)];
    });
  });
  while (Date.now() < until) {
    const s = await state(host);
    if (!s) break;
    const [qb, defense] = s.side ? [guest, host] : [host, guest];
    if (!quarters.has(s.quarter)) console.log("Quarter", s.quarter, "snaps", snaps);
    quarters.add(s.quarter);
    if (s.popup || s.phase === 1 || (s.kick && !s.dead && s.ball <= 2)) {
      if (s.popup) {
        await defense.locator(".rbo-wait").waitFor({ timeout: 3000 });
        assert.equal(await qb.locator(".rbo-wait").count(), 0, "the player choosing was covered");
        if (process.env.SHOTS) {
          await qb.screenshot({ path: process.env.SHOTS + "/pop_qb.png" });
          await defense.screenshot({ path: process.env.SHOTS + "/pop_def.png" });
        }
      }
      await tap(qb, s.popup ? (s.down === 6 ? .66 : .33) : .5, .72);
      await tick(host, 450);
    } else if (s.phase === 2 && s.ball === 0 && s.down !== 99 && !s.kick && !s.dead && s.alarm <= 0) {
      await tick(host, 350);
      if (!seen.has(s.side)) {
        await checkDefense(host, qb, defense);
        seen.add(s.side);
      } else if (full && s.side === 0 && snaps[0] >= 4) {
        // P1 changes to handoffs after passing for the first drive.
        const spot = await host.evaluate(() => window.rbSpot);
        assert.ok(spot, "running back missing");
        await tap(qb, ...spot);
        await tick(host, 350);
        const next = await state(host);
        assert.ok(!next || next.ball !== 0, "missed handoff");
        handoffs++;
      } else {
        if (!full && seen.size === 2 && !seeded) {
          await host.evaluate(() => {
            const c = RBC27.controller(), m = RBC27.master();
            c.gmlteam_score[0] = 7;
            c.gmlteam_score[1] = 3;
            m.gmlqtr_scores0 = __yy_gml_array_create([0, 0, 0]);
            m.gmlqtr_scores1 = __yy_gml_array_create([0, 0, 0]);
            c.gmlquarter = 4;
            c.gmlminutes = 0;
            c.gmlseconds = 1;
          });
          seeded = true;
        }
        const aim = await finger(qb);
        await aim.down(422, 195);
        await tick(host, 100);
        await aim.move(253, 214);
        await tick(host, 160);
        await aim.up();
        await tick(host, 250);
        const next = await state(host);
        assert.ok(!next || next.ball !== 0, "missed snap by P" + (s.side + 1));
      }
      snaps[s.side]++;
    }
    await tick(host, 230);
  }
  assert.equal(seen.size, 2);
  if (full) {
    for (const n of [1, 2, 3, 4]) assert.ok(quarters.has(n));
    assert.ok(handoffs > 0);
  }
  await Promise.all([host, guest].map((p) => p.locator("#rbo").getByText(/^FINAL - VS TAZ/).waitFor()));
  const scores = await Promise.all([host, guest].map((p) => p.locator("#rbo").innerText()));
  const points = scores[0].split("\n").filter((s) => /^\d+$/.test(s)).map(Number);
  assert.equal(points.length, 2);
  if (!full) assert.deepEqual(points, [7, 3]);
  assert.notEqual(points[0], points[1]);
  const winner = points[0] > points[1] ? 0 : 1;
  assert.match(scores[winner], /^YOU WIN/);
  assert.match(scores[1 - winner], /^YOU LOSE/);
  const board = (s) => s.split("\n").filter((l, i) => i && !l.startsWith("FINAL") && !/^YOU /.test(l)).join();
  assert.equal(board(scores[0]), board(scores[1]));
  console.log("Final", points, "snaps by side", snaps, "handoffs", handoffs);
}

// A very short field goal used to be caught by its own holder, leaving
// both players stuck on the kicking screen. Use the normal two taps.
async function shortKick(host, guest) {
  const end = Date.now() + 60000;
  let s;
  while (Date.now() < end) {
    s = await state(host);
    if (!s.popup && s.phase === 2 && !s.kick && s.down === 1 && s.ball === 0) break;
    if (s.popup || s.phase === 1 || (s.kick && !s.dead && s.ball <= 2))
      await tap(s.side ? guest : host, .5, .72);
    await tick(host, 400);
  }
  assert.equal(s.down, 1);
  const qb = s.side ? guest : host;
  await host.evaluate(() => {
    const c = RBC27.controller();
    c.gmldown = 4;
    c.gmlscrimmage = 24;
    gml_Script_s_set_up_fieldgoal(c, c, 1);
  });
  await tick(host, 350);
  await host.evaluate(() => {
    const b = RBDefense.ball();
    b.gmlkickpow = 6;
    b.gmlkickflip = 0;
  });
  await tap(qb, .5, .72);
  await host.waitForFunction(() => RBDefense.ball()?.gmlstate === 2, null, { timeout: 5000 });
  await tap(qb, .5, .72);
  await host.waitForFunction(() => RBDefense.ball()?.gmlis_dead, null, { timeout: 10000 });
  assert.notEqual((await state(host)).ball, 5);
}

async function run(browser, url) {
  const [a, b] = await Promise.all([open(browser, url), open(browser, url)]);
  // Leave before pairing. The old code must expire, and the next Quick
  // Match must get a fresh room even within the ten-second join window.
  await action(a, "host").tap();
  const cancelled = await a.locator("#rbo-room").innerText();
  await tick(a, 300);
  await action(a, "home").tap();
  await action(b, "join").tap();
  await b.locator("#rbo-code").fill("A1B");
  await b.locator("#rbo [type=submit]").tap();
  await text(b, "CODES ARE 4 LETTERS");
  await b.locator("#rbo-code").fill(cancelled);
  await b.locator("#rbo [type=submit]").tap();
  await text(b, "NO GAME WITH THAT CODE");
  for (const p of [a, b]) {
    await action(p, "quick").tap();
    await text(p, "LOOKING FOR AN OPPONENT...");
    await tick(p, 300);
    await action(p, "home").tap();
    await tick(p, 300);
  }
  const [h, g] = await connect(a, b, false);
  assert.ok(await action(g, "ready").isDisabled());
  await Promise.all([pick(h, 900000, 1), pick(g, 33, 14, 1)]);
  await text(g, "BOTH PICK NFL OR BOTH PICK COLLEGE");
  await pick(g, 900000, 1);
  await text(h, "CHOOSE TWO DIFFERENT TEAMS");
  await pick(g, 900026, 2);
  await text(h, "PRESS READY TO PLAY");
  await action(h, "ready").tap();
  await text(h, "WAITING FOR OPPONENT");
  await action(h, "ready").tap();
  await text(h, "PRESS READY TO PLAY");
  await action(h, "ready").tap();
  await text(h, "WAITING FOR OPPONENT");
  await pick(g, 900009, 1);
  await text(h, "PRESS READY TO PLAY");
  await pick(g, 900026, 2);
  // The host picks the quarter length; the guest only sees it.
  assert.equal(await action(g, "length").count(), 0);
  await action(h, "length").tap();
  await text(g, "3 MINUTE QUARTERS - HOST PICKS");
  if (process.env.SHOTS) {
    await h.screenshot({ path: process.env.SHOTS + "/length-host.png" });
    await g.screenshot({ path: process.env.SHOTS + "/length-guest.png" });
  }
  await start(h, g, [900000, 900026]);
  assert.equal(await h.evaluate(() => Number(RBC27.controller().gmlminutes)), 3);
  await play(h, g, process.argv.includes("--full"));

  // Remain in the same two browser contexts for a second game.
  await Promise.all([h, g].map((p) => action(p, "home").tap()));
  const [host, guest] = await connect(h, g, true);
  await Promise.all([pick(host, 33, 14, 1), pick(guest, 457, 55, 3)]);
  await start(host, guest, [33, 457]);
  await guest.waitForFunction(() => RBUMatch.score()?.[0] === 0);
  if (process.argv.includes("--full")) await shortKick(host, guest);
  await host.close();
  await text(guest, "GAME ENDED");
  assert.match(await guest.locator("#rbo").innerText(), /CLEMSON\s+0\s+WESTERN COLORADO\s+0/);
  await action(guest, "close").tap();
  await guest.locator("#rbm [data-online]").waitFor();
  assert.equal(await guest.locator(".rbo-pad,#rbo-video,#rbo-art").count(), 0);
  assert.deepEqual(errors, []);
  console.log("Two-player browser checks passed");
}

(async () => {
  const site = createServer((req, res) => serve(req, res, { public: root }));
  const worker = new Miniflare({
    host: address, port: 0, modules: true, scriptPath: join(root, "online/worker.js"),
    modulesRoot: join(root, "online"), compatibilityDate: "2026-07-01",
    durableObjects: { ROOMS: { className: "Room", useSQLite: true } },
  });
  let browser;
  try {
    const port = (await worker.ready).port;
    await new Promise((resolve) => site.listen(0, address, resolve));
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_EXECUTABLE,
      args: ["--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
    });
    await run(browser, "http://" + address + ":" + site.address().port +
      "/retro-bowl-ultimate/game/?server=http://localhost:" + port);
  } finally {
    await browser?.close();
    site.close();
    await worker.dispose();
  }
})().catch((err) => { console.error(err); process.exitCode = 1; });
