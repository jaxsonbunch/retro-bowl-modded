// Keeps the installed game in step with the repo. The game ships inside the
// app, so it plays with no network. When GitHub is reachable, changed files are
// downloaded into the user's data folder and used from the next launch on.
"use strict";
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const REPO = "jaxsonbunch/retro-bowl-modded";
const ROOT = "retro-bowl-ultimate/game/";

// The same id git gives a file, so the repo's file list doubles as a manifest.
function blobId(data) {
  return crypto.createHash("sha1").update("blob " + data.length + "\0").update(data).digest("hex");
}
function readIndex(dir) {
  let parsed;
  try { parsed = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8")); }
  catch (e) { return {}; }
  // A damaged index (valid JSON, wrong shape) must read as empty, not crash
  // the server or point resolve() outside the update folder. Only a plain
  // object mapping a game path to a blob id is trusted.
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  const index = {};
  for (const [file, sha] of Object.entries(parsed)) {
    if (typeof sha === "string" && /^[0-9a-f]{40}$/.test(sha) &&
        file && !file.split(/[\\/]/).includes("..")) index[file] = sha;
  }
  return index;
}
// Where a game file currently comes from: a downloaded copy, else the bundled one.
function resolve(bundled, dir, index, file) {
  if (index[file]) {
    const saved = path.join(dir, "files", index[file]);
    if (fs.existsSync(saved)) return saved;
  }
  return path.join(bundled, file);
}
// A downloaded copy is only trusted when its contents hash to the id in its
// name. An interrupted write can leave a partial file under the right name,
// and an existence check alone would serve that truncated file forever.
function cached(dir, sha) {
  try { return blobId(fs.readFileSync(path.join(dir, "files", sha))) === sha; }
  catch (e) { return false; }
}
async function get(fetcher, url) {
  const response = await fetcher(url, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(response.status + " " + url);
  return Buffer.from(await response.arrayBuffer());
}
// Returns how many files changed. Nothing is switched over unless every
// download arrives intact, so a dropped connection leaves the old game working.
async function update(bundled, dir, fetcher = fetch) {
  const api = "https://api.github.com/repos/" + REPO;
  const head = JSON.parse(await get(fetcher, api + "/commits/main")).sha;
  const tree = JSON.parse(await get(fetcher, api + "/git/trees/" + head + "?recursive=1"));
  if (tree.truncated) throw new Error("file list was cut short");
  const index = readIndex(dir);
  const next = {};
  const wanted = new Map(); // by sha, so identical files download once
  for (const entry of tree.tree) {
    if (entry.type !== "blob" || !entry.path.startsWith(ROOT)) continue;
    const file = entry.path.slice(ROOT.length);
    if (file.split("/").includes("..")) continue;
    let same = false;
    try { same = blobId(fs.readFileSync(path.join(bundled, file))) === entry.sha; } catch (e) {}
    if (same) continue;
    next[file] = entry.sha;
    if (!cached(dir, entry.sha) && !wanted.has(entry.sha)) wanted.set(entry.sha, file);
  }
  if (!Object.keys(next).length && !Object.keys(index).length) return 0;
  fs.mkdirSync(path.join(dir, "files"), { recursive: true });
  for (const [sha, file] of wanted) {
    const url = "https://raw.githubusercontent.com/" + REPO + "/" + head + "/" + ROOT +
      file.split("/").map(encodeURIComponent).join("/");
    const data = await get(fetcher, url);
    if (blobId(data) !== sha) throw new Error("damaged download: " + file);
    // Land under the final name in one rename, like the Android updater, so
    // an interrupted write never leaves a partial file wearing a good name.
    const part = path.join(dir, "files", sha + ".part");
    try {
      fs.writeFileSync(part, data);
      fs.renameSync(part, path.join(dir, "files", sha));
    } finally {
      try { fs.unlinkSync(part); } catch (e) {}
    }
  }
  const temp = path.join(dir, "index.json.new");
  fs.writeFileSync(temp, JSON.stringify(next));
  fs.renameSync(temp, path.join(dir, "index.json"));
  // Count what the switch actually changed, not what this run downloaded:
  // files fetched by an earlier failed update still change the game, and
  // main.js only offers the restart when this is not zero.
  let changed = 0;
  for (const file of Object.keys(next)) if (index[file] !== next[file]) changed++;
  for (const file of Object.keys(index)) if (!(file in next)) changed++;
  return changed;
}

module.exports = { blobId, readIndex, resolve, update, ROOT };
