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
  try { return JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8")); }
  catch (e) { return {}; }
}
// Where a game file currently comes from: a downloaded copy, else the bundled one.
function resolve(bundled, dir, index, file) {
  if (index[file]) {
    const saved = path.join(dir, "files", index[file]);
    if (fs.existsSync(saved)) return saved;
  }
  return path.join(bundled, file);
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
  const wanted = [];
  for (const entry of tree.tree) {
    if (entry.type !== "blob" || !entry.path.startsWith(ROOT)) continue;
    const file = entry.path.slice(ROOT.length);
    if (file.split("/").includes("..")) continue;
    let same = false;
    try { same = blobId(fs.readFileSync(path.join(bundled, file))) === entry.sha; } catch (e) {}
    if (same) continue;
    next[file] = entry.sha;
    if (!fs.existsSync(path.join(dir, "files", entry.sha))) wanted.push({ file, sha: entry.sha });
  }
  if (!Object.keys(next).length && !Object.keys(index).length) return 0;
  fs.mkdirSync(path.join(dir, "files"), { recursive: true });
  for (const { file, sha } of wanted) {
    const url = "https://raw.githubusercontent.com/" + REPO + "/" + head + "/" + ROOT +
      file.split("/").map(encodeURIComponent).join("/");
    const data = await get(fetcher, url);
    if (blobId(data) !== sha) throw new Error("damaged download: " + file);
    fs.writeFileSync(path.join(dir, "files", sha), data);
  }
  const temp = path.join(dir, "index.json.new");
  fs.writeFileSync(temp, JSON.stringify(next));
  fs.renameSync(temp, path.join(dir, "index.json"));
  return wanted.length;
}

module.exports = { blobId, readIndex, resolve, update, ROOT };
