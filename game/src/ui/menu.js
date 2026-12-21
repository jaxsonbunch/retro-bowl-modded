import { APP } from "../config.js";
import { fail } from "../core/validation.js";
import { setPaused } from "../game/bridge.js";
import { parseSave } from "../save/save-model.js";
import { button, createDialogs, createToaster } from "./components.js";
import { h } from "./dom.js";
import { draftView } from "./views/draft.js";
import { creditsView } from "./views/credits.js";
import { franchiseView } from "./views/franchise.js";
import { gameplayView } from "./views/gameplay.js";
import { playersView } from "./views/players.js";
import { savesView } from "./views/saves.js";
import { settingsView } from "./views/settings.js";
import { teamsView } from "./views/teams.js";

const VIEWS = [
  ["GAMEPLAY", gameplayView],
  ["PLAYERS", playersView],
  ["TEAMS", teamsView],
  ["DRAFT", draftView],
  ["FRANCHISE", franchiseView],
  ["SAVES", savesView],
  ["SETTINGS", settingsView],
  ["CREDITS", creditsView],
];

const RELOAD_DELAY_MS = 600;
const SWALLOWED_EVENTS = ["keydown", "keyup", "keypress", "mousedown", "click"];

/** Builds the menu and returns the controls main.js needs to wire up the "/" shortcut. */
export function createMenu({ engine, gameStorage, manager, offerStarterSave }) {
  const openButton = button("MOD MENU", () => open(), { className: "" });
  openButton.id = "jax-open";
  const dimmer = h("div", { id: "jax-dimmer" });
  const content = h("div", { class: "content" });
  const nav = h("nav", { class: "nav" });
  const panel = h("div", { id: "jax-panel", class: "pix lift" }, h("div", { class: "head" }, h("span", null, APP.name), button("X", () => close(), { square: true })), h("div", { class: "main" }, nav, content));
  const dialogLayer = h("div", { class: "dialog-layer" });
  const toastElement = h("div", { class: "pix lift toast" });
  const root = h("div", { id: "jax-root" }, openButton, dimmer, panel, dialogLayer, toastElement);

  const dialogs = createDialogs(dialogLayer);
  const toast = createToaster(toastElement);
  let activeTab = 0;
  let mode = "closed";

  function reloadSoon(message) {
    toast(message);
    setTimeout(() => location.reload(), RELOAD_DELAY_MS);
  }

  /** Runs `mutate` on a copy of the save, backs up the career, writes it, then reloads so the game picks it up. */
  async function editSave(mutate) {
    const text = gameStorage.readSave();
    if (!text) return toast("No career found. Start one in the game first.", { error: true });
    const parsed = parseSave(text);
    if (!parsed.ok) return toast(parsed.error, { error: true });
    const working = parsed.value.clone();
    let result;
    try {
      result = mutate(working);
    } catch (error) {
      result = fail(`This record cannot be edited safely: ${error.message}`);
    }
    if (!result.ok) return toast(result.error, { error: true });
    await manager.createBackup("Before edit");
    gameStorage.writeSave(working.toString());
    reloadSoon("Saved. Reloading");
  }

  const ctx = { engine, gameStorage, manager, dialogs, toast, editSave, reloadSoon, offerStarterSave, closeMenu: () => close(), refresh: () => show(activeTab) };

  function show(index) {
    activeTab = index;
    nav.querySelectorAll(".btn").forEach((tab, i) => tab.classList.toggle("on", i === index));
    content.replaceChildren(VIEWS[index][1](ctx));
    content.scrollTop = 0;
  }

  VIEWS.forEach(([label], index) => nav.append(button(label, () => show(index))));

  function open() {
    mode = "open";
    show(activeTab);
    panel.classList.add("open");
    dimmer.classList.add("visible");
    openButton.classList.add("hidden");
    setPaused(true);
  }

  function close(nextMode = "closed") {
    mode = nextMode;
    panel.classList.remove("open");
    dimmer.classList.remove("visible");
    dialogs.hide();
    openButton.classList.toggle("hidden", nextMode === "hidden");
    setPaused(false);
    document.getElementById("canvas")?.focus();
  }

  /** "/" cycles: button hidden, menu open, button shown. */
  function cycle() {
    if (mode === "closed") close("hidden");
    else if (mode === "hidden") open();
    else close("closed");
  }

  for (const type of SWALLOWED_EVENTS) root.addEventListener(type, (event) => event.stopPropagation());
  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && mode === "open") close();
  });

  document.body.append(root);
  return { cycle, dialogs, toast, reloadSoon };
}
