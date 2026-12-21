import { FACILITIES, LIMITS } from "../../config.js";
import { readFranchise, writeFranchise } from "../../save/save-model.js";
import { button, checkbox, frame, line, stepper } from "../components.js";
import { h } from "../dom.js";
import { loadCareer, notice } from "./career.js";

export function franchiseView(ctx) {
  const career = loadCareer(ctx);
  if (!career.save) return notice(career.message);
  const current = readFranchise(career.save);

  const credits = stepper(current.credits, { step: 1000, min: 0, max: LIMITS.credits.max, wide: true });
  const cap = stepper(current.salaryCap, { step: 1000000, min: 0, max: LIMITS.salaryCap.max, wide: true });
  const fans = stepper(current.fans, { step: 5, min: LIMITS.fans.min, max: LIMITS.fans.max });
  const picks = stepper(current.draftPicks, { min: LIMITS.draftPicks.min, max: LIMITS.draftPicks.max });
  const facilities = FACILITIES.map((facility) => ({
    facility,
    control: stepper(current.facilities[facility.id], { min: LIMITS.facility.min, max: LIMITS.facility.max }),
  }));

  const collect = () => ({
    credits: credits.get(),
    salaryCap: cap.get(),
    fans: fans.get(),
    draftPicks: picks.get(),
    facilities: Object.fromEntries(facilities.map((f) => [f.facility.id, f.control.get()])),
  });

  const maxEverything = () => {
    credits.set(LIMITS.credits.max);
    cap.set(LIMITS.salaryCap.max);
    fans.set(LIMITS.fans.max);
    picks.set(LIMITS.draftPicks.max);
    for (const f of facilities) f.control.set(LIMITS.facility.max);
  };

  return h(
    "div",
    null,
    frame("MONEY", line("CREDITS", credits.element), line("SALARY CAP", cap.element)),
    frame(
      "TEAM",
      line("FANS", fans.element),
      line("DRAFT PICKS", picks.element),
      button("MAX TEAM MORALE", () => (ctx.engine.actions.maxTeamMorale() ? ctx.toast("Team morale maxed") : ctx.toast("The game is not ready yet", { error: true })), { wide: true }),
    ),
    frame("ROSTER", checkbox("NO ROSTER LIMIT", ctx.engine.isEnabled("noRosterLimit"), (on) => ctx.engine.setEnabled("noRosterLimit", on)), h("span", { class: "hint" }, "Lets you sign players past the 100 player cap. Takes effect right away.")),
    frame("FACILITIES", facilities.map((f) => line(f.facility.label.toUpperCase(), f.control.element))),
    h("p", { class: "hint" }, "Saving reloads the game."),
    h("div", { class: "bar" }, button("MAX ALL", maxEverything), button("SAVE", () => ctx.editSave((save) => writeFranchise(save, collect())))),
  );
}
