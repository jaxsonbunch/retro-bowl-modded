import { APP } from "../config.js";
import { fail, ok } from "../core/validation.js";
import { GAME_KEY_PATTERN } from "./game-storage.js";
import { parseSave } from "./save-model.js";

const MAX_IMPORT_CHARACTERS = 20_000_000;
const SAVE_KEY_PATTERN = /savedata\.ini$/;

/**
 * Export files keep the original `{ "localStorage": { ... } }` shape, so files
 * from earlier versions of the menu still import and new ones still load there.
 */
export function buildExport(snapshot) {
  return JSON.stringify({
    app: APP.name,
    formatVersion: 2,
    exportedAt: new Date().toISOString(),
    localStorage: snapshot,
  });
}

/**
 * Turns a user-supplied file into a snapshot of game data.
 * Accepts a JSON export (old or new) or a bare save file.
 */
export function parseImport(text) {
  if (typeof text !== "string" || !text.trim()) return fail("That file is empty");
  if (text.length > MAX_IMPORT_CHARACTERS) return fail("That file is too large to be a Retro Bowl save");

  const parsedJson = tryParseJson(text);
  if (parsedJson !== undefined) return snapshotFromJson(parsedJson);
  return bareSave(text);
}

function tryParseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function snapshotFromJson(json) {
  const stored = json?.localStorage;
  if (!stored || typeof stored !== "object") return fail("This JSON file does not contain Retro Bowl data");

  const snapshot = {};
  for (const [key, value] of Object.entries(stored)) {
    if (GAME_KEY_PATTERN.test(key) && typeof value === "string") snapshot[key] = value;
  }

  const saveKeys = Object.keys(snapshot).filter((key) => SAVE_KEY_PATTERN.test(key));
  if (!saveKeys.length) return fail("This file has no Retro Bowl career in it");
  for (const key of saveKeys) {
    const check = parseSave(snapshot[key]);
    if (!check.ok) return fail(`The career in this file is damaged: ${check.error}`);
  }
  return ok({ kind: "snapshot", snapshot });
}

function bareSave(text) {
  const check = parseSave(text);
  return check.ok ? ok({ kind: "bareSave", saveText: text }) : fail(`This is not a usable save: ${check.error}`);
}

export function exportFileName(rawName) {
  const cleaned = String(rawName ?? "")
    .replace(/\\/g, "/")
    .split("/")
    .pop()
    .replace(/(\.[A-Za-z0-9]+)+$/, "")
    .replace(/[^\w\s.-]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return `${cleaned || "retrobowl-save"}.json`;
}
