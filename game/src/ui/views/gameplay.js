import { DIFFICULTIES, LIMITS } from "../../config.js";
import { readFranchise, writeFranchise } from "../../save/save-model.js";
import { button, checkbox, chooser, frame, line, slider } from "../components.js";
import { h } from "../dom.js";
import { loadCareer } from "./career.js";

const SECTIONS = [
  {
    title: "OFFENSE",
    cheats: [
      ["fieldGoalAimbot", "FIELD GOAL AIMBOT"],
      ["infiniteQBThrowRange", "INFINITE QB THROW RANGE"],
      ["autoStiffArm", "AUTO STIFF ARM"],
      ["noInterceptions", "OPPONENTS CAN'T INTERCEPT"],
    ],
    extra: (ctx) => [
      h("span", { class: "hint" }, "BALL CARRIER SPEED"),
      slider({ value: ctx.engine.speed(), min: LIMITS.speed.min, max: LIMITS.speed.max, step: 0.1, format: (v) => `${v.toFixed(1)}X`, onInput: ctx.engine.setSpeed }),
    ],
  },
  {
    title: "YOUR TEAM",
    cheats: [
      ["infiniteStamina", "INFINITE STAMINA"],
      ["noFumbles", "NO FUMBLES"],
      ["noInjuries", "NO INJURIES"],
      ["noTackles", "CAN'T BE TACKLED"],
    ],
  },
  {
    title: "CLOCK",
    cheats: [
      ["freezeClock", "FREEZE CLOCK"],
      ["unlimitedDowns", "UNLIMITED DOWNS"],
    ],
  },
];

export function gameplayView(ctx) {
  const { engine } = ctx;
  const root = h("div");

  for (const section of SECTIONS) {
    const toggles = section.cheats.map(([id, label]) => checkbox(label, engine.isEnabled(id), (on) => engine.setEnabled(id, on)));
    root.append(frame(section.title, toggles, section.extra?.(ctx)));
  }

  const inGame = (run, message) => () => {
    if (!engine.isInMatch()) return ctx.toast("You have to be in a game for that", { error: true });
    ctx.closeMenu();
    if (run()) ctx.toast(message);
  };

  root.append(
    frame(
      "SCORING",
      h("p", { class: "hint" }, "Both only work during a game."),
      button("GIVE TOUCHDOWN", inGame(engine.actions.giveTouchdown, "Touchdown"), { wide: true }),
      button("WIN GAME", inGame(engine.actions.winGame, "Game won"), { wide: true }),
    ),
  );

  root.append(difficultyFrame(ctx));
  return root;
}

function difficultyFrame(ctx) {
  const career = loadCareer(ctx);
  if (!career.save) return frame("DIFFICULTY", h("p", { class: "hint" }, career.message));
  const options = DIFFICULTIES.map((label, value) => ({ label: label.toUpperCase(), value }));
  const picker = chooser(options, readFranchise(career.save).difficulty);
  return frame(
    "DIFFICULTY",
    line("OPPONENTS", picker.element),
    h("p", { class: "hint" }, "Saving reloads the game."),
    button("SAVE DIFFICULTY", () => ctx.editSave((save) => writeFranchise(save, { difficulty: picker.get() })), { wide: true }),
  );
}
