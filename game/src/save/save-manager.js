import { VAULT } from "../config.js";
import { fail, ok, validateName } from "../core/validation.js";
import { describeSave } from "./save-model.js";

/**
 * Slots are named saves the player keeps on purpose. Backups are automatic
 * safety copies taken before anything overwrites the current career; only the
 * newest VAULT.maxBackups are kept.
 */
export function createSaveManager({ gameStorage, vault, now = () => Date.now(), makeId = () => crypto.randomUUID() }) {
  const summarize = (snapshot) => {
    for (const [key, text] of Object.entries(snapshot)) {
      const summary = key.endsWith("savedata.ini") ? describeSave(text) : null;
      if (summary) return summary;
    }
    return null;
  };

  async function store(kind, name, snapshot, automatic = false) {
    const record = { id: makeId(), kind, name, createdAt: now(), automatic, snapshot, summary: summarize(snapshot) };
    await vault.put(record);
    return record;
  }

  async function list(kind) {
    const records = await vault.getAll();
    return records.filter((record) => record.kind === kind).sort((a, b) => b.createdAt - a.createdAt);
  }

  async function pruneBackups() {
    const backups = await list("backup");
    await Promise.all(backups.slice(VAULT.maxBackups).map((backup) => vault.delete(backup.id)));
  }

  async function createBackup(reason) {
    const snapshot = gameStorage.snapshot();
    if (!Object.keys(snapshot).length) return null;
    const backup = await store("backup", reason, snapshot, true);
    await pruneBackups();
    return backup;
  }

  /** Replaces the live career with `snapshot`, backing up the current one first. */
  async function load(snapshot, reason) {
    await createBackup(reason);
    gameStorage.replaceAll(snapshot);
  }

  const validName = (raw) => validateName(raw, { maxLength: VAULT.maxNameLength, label: "Save name" });

  return {
    listSlots: () => list("slot"),
    listBackups: () => list("backup"),
    createBackup,

    async saveToSlot(rawName) {
      const name = validName(rawName);
      if (!name.ok) return name;
      const snapshot = gameStorage.snapshot();
      if (!Object.keys(snapshot).length) return fail("There is no career to save yet. Start one in the game first.");
      return ok(await store("slot", name.value, snapshot));
    },

    /** Stores an already-validated snapshot (for example from an imported file) as a new slot. */
    async addSlot(rawName, snapshot) {
      const name = validName(rawName);
      return name.ok ? ok(await store("slot", name.value, snapshot)) : name;
    },

    async overwriteSlot(id) {
      const slot = await vault.get(id);
      if (!slot) return fail("That save no longer exists");
      const snapshot = gameStorage.snapshot();
      if (!Object.keys(snapshot).length) return fail("There is no career to save yet");
      await vault.put({ ...slot, createdAt: now(), snapshot, summary: summarize(snapshot) });
      return ok(true);
    },

    async duplicate(id) {
      const record = await vault.get(id);
      if (!record) return fail("That save no longer exists");
      const name = validName(`${record.name} copy`.slice(0, VAULT.maxNameLength));
      return ok(await store("slot", name.value, record.snapshot));
    },

    async rename(id, rawName) {
      const name = validName(rawName);
      const record = await vault.get(id);
      if (!name.ok) return name;
      if (!record) return fail("That save no longer exists");
      await vault.put({ ...record, name: name.value });
      return ok(true);
    },

    async remove(id) {
      await vault.delete(id);
    },

    /** Loads a slot or backup into the game. Returns the backup made of what it replaced. */
    async restore(id) {
      const record = await vault.get(id);
      if (!record) return fail("That save no longer exists");
      await load(record.snapshot, `Before loading "${record.name}"`);
      return ok(record);
    },

    /** Loads imported game data into the game, after backing up the current career. */
    async loadImported(snapshot) {
      try {
        await load(snapshot, "Before import");
      } catch (error) {
        return fail(`Could not write the imported save: ${error.message}`);
      }
      return ok(true);
    },
  };
}
