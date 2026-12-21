import { buildExport, exportFileName, parseImport } from "../../save/transfer.js";
import { describeSave } from "../../save/save-model.js";
import { button, frame, line } from "../components.js";
import { h } from "../dom.js";
import { notice } from "./career.js";

const formatDate = (time) => new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function summaryText(summary) {
  if (!summary) return "UNREADABLE SAVE";
  return `${summary.teamName} ${summary.year} WK ${summary.week} | ${summary.players} PLAYERS`;
}

export function savesView(ctx) {
  const root = h("div");

  async function render() {
    root.replaceChildren(currentFrame(), importExportFrame());
    const [slots, backups] = await Promise.all([ctx.manager.listSlots(), ctx.manager.listBackups()]);
    root.append(listFrame("SAVE SLOTS", slots, "No slots yet. Save your career to one above.", slotRow), listFrame("BACKUPS", backups, "No backups yet. One is made automatically before every edit, load and import.", backupRow));
  }

  function currentFrame() {
    const text = ctx.gameStorage.readSave();
    const summary = text ? describeSave(text) : null;
    return frame(
      "CURRENT CAREER",
      summary
        ? [line("TEAM", summary.teamName), line("SEASON", `${summary.year} WEEK ${summary.week}`), line("CREDITS", String(summary.credits)), line("PLAYERS", String(summary.players)), line("SIZE", `${summary.sizeKb} KB`)]
        : notice(text ? "This save could not be read." : "No career found. Start one in the game first."),
      text && button("SAVE TO A SLOT", saveToSlot, { wide: true }),
    );
  }

  function importExportFrame() {
    const picker = h("input", { type: "file", accept: ".json,.ini,.save,application/json,text/plain", hidden: true, onchange: () => importFile(picker) });
    return frame("IMPORT AND EXPORT", h("div", { class: "actions" }, button("EXPORT", exportCareer), button("IMPORT", () => picker.click())), picker);
  }

  function listFrame(title, records, emptyText, makeRow) {
    return frame(title, records.length ? records.map(makeRow) : notice(emptyText));
  }

  const entry = (record, ...buttons) =>
    h("div", { class: "pix gray", style: "margin:0 0 8rem; padding:8rem" }, h("div", null, record.name), h("div", { class: "muted" }, summaryText(record.summary)), h("div", { class: "muted" }, formatDate(record.createdAt)), h("div", { class: "actions", style: "margin:6rem 0 0" }, buttons));

  const slotRow = (record) =>
    entry(
      record,
      button("LOAD", () => load(record), { small: true }),
      button("UPDATE", () => update(record), { small: true }),
      button("COPY", () => run(() => ctx.manager.duplicate(record.id), "Copied"), { small: true }),
      button("RENAME", () => rename(record), { small: true }),
      button("DELETE", () => remove(record), { small: true }),
    );

  const backupRow = (record) => entry(record, button("RESTORE", () => load(record), { small: true }), button("DELETE", () => remove(record), { small: true }));

  async function run(action, doneMessage) {
    const result = await action();
    if (result && result.ok === false) return ctx.toast(result.error, { error: true });
    ctx.toast(doneMessage);
    render();
  }

  async function saveToSlot() {
    const name = await ctx.dialogs.prompt({ message: "Name this save", confirmLabel: "SAVE" });
    if (name !== null) run(() => ctx.manager.saveToSlot(name), "Saved to a slot");
  }

  async function update(record) {
    if (await ctx.dialogs.confirm({ message: `Replace "${record.name}" with your current career?` })) run(() => ctx.manager.overwriteSlot(record.id), "Slot updated");
  }

  async function rename(record) {
    const name = await ctx.dialogs.prompt({ message: "New name", value: record.name, confirmLabel: "RENAME" });
    if (name !== null) run(() => ctx.manager.rename(record.id, name), "Renamed");
  }

  async function remove(record) {
    if (await ctx.dialogs.confirm({ message: `Delete "${record.name}"? This cannot be undone.`, confirmLabel: "DELETE", cancelLabel: "KEEP" })) run(() => ctx.manager.remove(record.id), "Deleted");
  }

  async function load(record) {
    const message = `Load "${record.name}"? Your current career is backed up first.`;
    if (!(await ctx.dialogs.confirm({ message }))) return;
    const result = await ctx.manager.restore(record.id);
    if (!result.ok) return ctx.toast(result.error, { error: true });
    ctx.reloadSoon("Loaded. Reloading");
  }

  async function exportCareer() {
    const snapshot = ctx.gameStorage.snapshot();
    if (!Object.keys(snapshot).length) return ctx.toast("There is no career to export yet", { error: true });
    const name = await ctx.dialogs.prompt({ message: "Name your file", value: "retrobowl-save", confirmLabel: "EXPORT", maxLength: 64 });
    if (name === null) return;
    const link = h("a", { href: URL.createObjectURL(new Blob([buildExport(snapshot)], { type: "application/json" })), download: exportFileName(name) });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    ctx.toast("Exported");
  }

  async function importFile(picker) {
    const [file] = picker.files;
    picker.value = "";
    if (!file) return;
    const parsed = parseImport(await file.text());
    if (!parsed.ok) return ctx.toast(parsed.error, { error: true });
    if (!(await ctx.dialogs.confirm({ message: "Import this career? Your current one is backed up first." }))) return;
    const { kind, snapshot, saveText } = parsed.value;
    const result = await ctx.manager.loadImported(kind === "snapshot" ? snapshot : { [ctx.gameStorage.activeSaveKey()]: saveText });
    if (!result.ok) return ctx.toast(result.error, { error: true });
    ctx.reloadSoon("Imported. Reloading");
  }

  render();
  return root;
}
