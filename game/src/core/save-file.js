/**
 * Retro Bowl keeps a career in one INI-style string:
 *
 *   [savegame]
 *   coach_credit="999999"
 *   roster_0="9301000..."      <- hex-encoded GameMaker map, see ds-map.js
 *
 * SaveFile edits individual values and leaves every other line untouched,
 * so unrelated career data is never disturbed.
 */

const FIELD_LINE = /^([A-Za-z0-9_]+)="([^"\r\n]*)"$/;
const SECTION_HEADER = "[savegame]";

export class SaveFileError extends Error {}

export class SaveFile {
  /** @param {string[]} lines @param {string} newline */
  constructor(lines, newline) {
    this.lines = lines;
    this.newline = newline;
  }

  static parse(text) {
    if (typeof text !== "string" || !text.includes(SECTION_HEADER)) {
      throw new SaveFileError("This is not a Retro Bowl save (no [savegame] section)");
    }
    const newline = text.includes("\r\n") ? "\r\n" : "\n";
    return new SaveFile(text.split(newline), newline);
  }

  clone() {
    return new SaveFile([...this.lines], this.newline);
  }

  toString() {
    return this.lines.join(this.newline);
  }

  has(key) {
    return this.#indexOf(key) !== -1;
  }

  get(key, fallback = undefined) {
    const index = this.#indexOf(key);
    return index === -1 ? fallback : FIELD_LINE.exec(this.lines[index])[2];
  }

  getNumber(key, fallback = 0) {
    const value = Number(this.get(key));
    return Number.isFinite(value) ? value : fallback;
  }

  set(key, value) {
    const text = String(value);
    if (/["\r\n]/.test(text)) throw new SaveFileError(`Value for ${key} contains forbidden characters`);
    const line = `${key}="${text}"`;
    const index = this.#indexOf(key);
    if (index !== -1) {
      this.lines[index] = line;
      return;
    }
    const header = this.lines.indexOf(SECTION_HEADER);
    this.lines.splice(header + 1, 0, line);
  }

  #indexOf(key) {
    const prefix = `${key}="`;
    return this.lines.findIndex((line) => line.startsWith(prefix) && FIELD_LINE.test(line));
  }
}
