import { playerBrowser } from "./player-browser.js";

export const draftView = (ctx) =>
  playerBrowser(
    ctx,
    [{ id: "draft", label: "PROSPECTS" }],
    "There is no draft class in this save yet. The game builds one in the offseason, so get to the draft and come back.",
  );
