import { APP, STORAGE_KEYS } from "./config.js";
import { createGameplayEngine } from "./game/gameplay-engine.js";
import { FN } from "./game/symbols.js";
import { createGameStorage } from "./save/game-storage.js";
import { createSaveManager } from "./save/save-manager.js";
import { parseImport } from "./save/transfer.js";
import { createIndexedDbVault } from "./save/vault.js";
import { loadCopyAds } from "./ui/copy-ads.js";
import { showUnofficialHostNotice } from "./ui/host-notice.js";
import { createMenu } from "./ui/menu.js";

const HOOK_RETRY_MS = 250;

window.addEventListener("load", () => {
  window.PokiSDK = null;
  window.PokiSDK_OK = false;
  startGame();
});

function startGame() {
  if (typeof GameMaker_Init !== "function") return setTimeout(startGame, 40);
  GameMaker_Init();
  startMenu();
}

function startMenu() {
  const engine = createGameplayEngine();
  const gameStorage = createGameStorage();
  const manager = createSaveManager({ gameStorage, vault: createIndexedDbVault() });

  const menu = createMenu({ engine, gameStorage, manager, offerStarterSave });
  showUnofficialHostNotice(document.getElementById("jax-root"));
  loadCopyAds();
  keepGameHooked(engine);

  window.addEventListener("keydown", (event) => {
    const typing = ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName);
    if (event.key === "/" && !typing) {
      event.preventDefault();
      menu.cycle();
    }
  });

  async function offerStarterSave() {
    localStorage.setItem(STORAGE_KEYS.starterPrompted, "1");
    const wanted = await menu.dialogs.confirm({ message: "Load a modded starter save with max credits, salary cap, facilities, fans, and a full roster?" });
    if (!wanted) return;
    try {
      const response = await fetch(APP.starterSavePath);
      const parsed = parseImport(await response.text());
      if (!parsed.ok) throw new Error(parsed.error);
      const loaded = await manager.loadImported(parsed.value.snapshot);
      if (!loaded.ok) throw new Error(loaded.error);
      menu.reloadSoon("Starter save loaded. Reloading");
    } catch (error) {
      menu.toast(`Could not load the starter save: ${error.message}`, { error: true });
    }
  }

  if (!localStorage.getItem(STORAGE_KEYS.starterPrompted) && !gameStorage.readSave()) offerStarterSave();
}

/** The game defines its scripts as it boots, so keep wrapping until they all exist. */
function keepGameHooked(engine) {
  let tickerSet = false;
  setInterval(() => {
    engine.installHooks();
    if (!tickerSet && typeof window[FN.tickerMessage] === "function") {
      engine.installTicker(APP.tickerMessage);
      tickerSet = true;
    }
  }, HOOK_RETRY_MS);
}
