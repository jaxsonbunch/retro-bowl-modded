import { APP } from "../../config.js";
import { button, frame, line } from "../components.js";
import { h } from "../dom.js";

export function settingsView(ctx) {
  return h(
    "div",
    null,
    frame(
      "THIS MENU",
      line("VERSION", APP.version),
      h("p", { class: "hint" }, "Press / to hide the menu button, open the menu, or bring the button back."),
      h("p", { class: "hint" }, "Edits to your career reload the game so they take effect. A backup is made first."),
    ),
    frame(
      "CHEATS",
      button(ctx.engine.anyOn() ? "TURN ALL CHEATS OFF" : "TURN ALL CHEATS ON", () => {
        const turnOff = ctx.engine.anyOn();
        if (turnOff) ctx.engine.reset();
        else ctx.engine.restore();
        ctx.toast(turnOff ? "All cheats are off" : "Cheats are back on");
        ctx.refresh();
      }, { wide: true }),
    ),
    frame(
      "BACKUPS",
      button("DELETE ALL BACKUPS", async () => {
        const confirmed = await ctx.dialogs.confirm({ message: "Delete every automatic backup? Named slots are kept.", confirmLabel: "DELETE", cancelLabel: "KEEP" });
        if (!confirmed) return;
        const backups = await ctx.manager.listBackups();
        await Promise.all(backups.map((backup) => ctx.manager.remove(backup.id)));
        ctx.toast("Backups deleted");
      }, { wide: true }),
    ),
    frame("STARTER SAVE", h("p", { class: "hint" }, "Max credits, salary cap, facilities and fans, with a full roster."), button("LOAD MODDED STARTER SAVE", ctx.offerStarterSave, { wide: true })),
    button("RELOAD GAME", () => location.reload(), { wide: true }),
  );
}
