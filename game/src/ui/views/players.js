import { playerBrowser } from "./player-browser.js";

export const playersView = (ctx) =>
  playerBrowser(
    ctx,
    [
      { id: "roster", label: "ROSTER" },
      { id: "freeAgents", label: "FREE AGENTS" },
    ],
    "No players in this list.",
  );
