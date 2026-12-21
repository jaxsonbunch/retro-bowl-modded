import { h } from "../dom.js";
import { parseSave } from "../../save/save-model.js";

/** Loads the current career for a view, or returns the message to show instead. */
export function loadCareer(ctx) {
  const text = ctx.gameStorage.readSave();
  if (!text) return { message: "No career found. Start one in the game first, then come back here." };
  const parsed = parseSave(text);
  if (!parsed.ok) return { message: `This save cannot be edited safely: ${parsed.error}` };
  return { save: parsed.value };
}

export const notice = (message) => h("p", { class: "hint" }, message);
