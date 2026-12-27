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
