import { STORAGE_KEYS } from "../config.js";

/** Keys the game itself writes: one save file and one options file per career slot. */
export const GAME_KEY_PATTERN = /^RetroBowl(Modded)?\.\d+\.(savedata\.ini|optiondata\.dat)$/;

const MIN_SAVE_LENGTH = 50;

/** Reads and writes the career data the game keeps in localStorage. */
export function createGameStorage(storage = window.localStorage) {
  const allKeys = () => Array.from({ length: storage.length }, (_, i) => storage.key(i));
  const gameKeys = () => allKeys().filter((key) => GAME_KEY_PATTERN.test(key));

  /** The save key in use: the first known key holding a real save, else any key that looks like one. */
  function activeSaveKey() {
    const known = STORAGE_KEYS.gameSaves.find((key) => (storage.getItem(key) ?? "").length > MIN_SAVE_LENGTH);
    if (known) return known;
    const guessed = allKeys().find((key) => /savedata/i.test(key) && (storage.getItem(key) ?? "").includes("coach_credit"));
    return guessed ?? STORAGE_KEYS.gameSaves[0];
  }

  return {
    activeSaveKey,

    readSave() {
      return storage.getItem(activeSaveKey()) || null;
    },

    writeSave(text) {
      storage.setItem(activeSaveKey(), text);
    },

    /** Every game key and value, ready to be stored or exported. */
    snapshot() {
      return Object.fromEntries(gameKeys().map((key) => [key, storage.getItem(key)]));
    },

    /** Replaces all game data with the snapshot, restoring the previous data if writing fails. */
    replaceAll(snapshot) {
      const previous = this.snapshot();
      try {
        writeAll(snapshot);
      } catch (error) {
        writeAll(previous);
        throw error;
      }
    },
  };

  function writeAll(snapshot) {
    for (const key of gameKeys()) storage.removeItem(key);
    for (const [key, value] of Object.entries(snapshot)) {
      if (GAME_KEY_PATTERN.test(key)) storage.setItem(key, value);
    }
  }
}
