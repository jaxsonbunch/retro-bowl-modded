"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const u = require("./updater");

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rbu-"));
  const bundled = path.join(root, "game");
  fs.mkdirSync(bundled);
  fs.writeFileSync(path.join(bundled, "index.html"), "old");
  return { bundled, dir: path.join(root, "update") };
}
// A stand-in for GitHub serving the given files.
function github(files, broken) {
  return async url => {
    let body;
    if (url.endsWith("/commits/main")) body = JSON.stringify({ sha: "c".repeat(40) });
    else if (url.includes("/git/trees/")) body = JSON.stringify({ tree: Object.entries(files).map(
      ([name, text]) => ({ type: "blob", path: u.ROOT + name, sha: u.blobId(Buffer.from(text)) })) });
    else {
      const name = decodeURIComponent(url.split(u.ROOT)[1]);
      if (name === broken) return { ok: false, status: 500 };
      body = files[name];
    }
    return { ok: true, arrayBuffer: async () => Buffer.from(body) };
  };
}
const read = ({ bundled, dir }, file) => fs.readFileSync(u.resolve(bundled, dir, u.readIndex(dir), file), "utf8");

test("nothing to do when the app is current", async () => {
  const s = setup();
  assert.strictEqual(await u.update(s.bundled, s.dir, github({ "index.html": "old" })), 0);
  assert.strictEqual(read(s, "index.html"), "old");
});
test("changed and new files are used after an update", async () => {
  const s = setup();
  assert.strictEqual(await u.update(s.bundled, s.dir, github({ "index.html": "new", "a b.js": "x" })), 2);
  assert.strictEqual(read(s, "index.html"), "new");
  assert.strictEqual(read(s, "a b.js"), "x");
});
test("a failed download keeps the old game", async () => {
  const s = setup();
  await assert.rejects(u.update(s.bundled, s.dir, github({ "index.html": "new", "b.js": "y" }, "b.js")));
  assert.strictEqual(read(s, "index.html"), "old");
});
test("no network keeps the old game", async () => {
  const s = setup();
  await assert.rejects(u.update(s.bundled, s.dir, async () => { throw new Error("offline"); }));
  assert.strictEqual(read(s, "index.html"), "old");
});
test("a partial download left under its final name is fetched again", async () => {
  const s = setup();
  // An interrupted write left truncated bytes wearing the right blob id.
  fs.mkdirSync(path.join(s.dir, "files"), { recursive: true });
  fs.writeFileSync(path.join(s.dir, "files", u.blobId(Buffer.from("new"))), "ne");
  assert.strictEqual(await u.update(s.bundled, s.dir, github({ "index.html": "new" })), 1);
  assert.strictEqual(read(s, "index.html"), "new");
});
test("files fetched by an earlier failed update still count as changed", async () => {
  const s = setup();
  await assert.rejects(u.update(s.bundled, s.dir, github({ "index.html": "new", "b.js": "y" }, "b.js")));
  // The retry only downloads b.js, but both files change the game, so the
  // restart dialog in main.js must still be offered.
  assert.strictEqual(await u.update(s.bundled, s.dir, github({ "index.html": "new", "b.js": "y" })), 2);
  assert.strictEqual(read(s, "index.html"), "new");
  assert.strictEqual(read(s, "b.js"), "y");
});
test("a damaged index reads as empty instead of crashing or escaping", async () => {
  const s = setup();
  fs.mkdirSync(s.dir, { recursive: true });
  for (const raw of ["null", "[]", "\"x\"", "{\"index.html\":\"../../etc/passwd\"}"]) {
    fs.writeFileSync(path.join(s.dir, "index.json"), raw);
    assert.deepStrictEqual(u.readIndex(s.dir), {});
    assert.strictEqual(read(s, "index.html"), "old");
  }
  assert.strictEqual(await u.update(s.bundled, s.dir, github({ "index.html": "new" })), 1);
  assert.strictEqual(read(s, "index.html"), "new");
});
test("identical files download once but both count as changed", async () => {
  const s = setup();
  let downloads = 0;
  const fetcher = github({ "index.html": "same", "copy.js": "same" });
  const counting = async url => {
    if (!url.endsWith("/commits/main") && !url.includes("/git/trees/")) downloads++;
    return fetcher(url);
  };
  assert.strictEqual(await u.update(s.bundled, s.dir, counting), 2);
  assert.strictEqual(downloads, 1);
  assert.strictEqual(read(s, "copy.js"), "same");
});
