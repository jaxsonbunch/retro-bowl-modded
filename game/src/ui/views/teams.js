import { LIMITS, TEAM_COLOR_SLOTS } from "../../config.js";
import { colorToCss } from "../../core/validation.js";
import { listTeams, readTeam, writeTeam } from "../../save/save-model.js";
import { button, frame, line, textField } from "../components.js";
import { h } from "../dom.js";
import { loadCareer, notice } from "./career.js";

export function teamsView(ctx) {
  const root = h("div");
  const state = { index: null };

  function render() {
    root.replaceChildren();
    const career = loadCareer(ctx);
    if (!career.save) return root.append(notice(career.message));
    const teams = listTeams(career.save).filter(Boolean);
    if (!teams.length) return root.append(notice("This save has no teams."));
    if (state.index !== null) return root.append(editor(career.save, state.index));

    root.append(
      h(
        "div",
        { class: "rows" },
        teams.map((team) =>
          button([h("span", null, `${team.abbreviation} ${team.name}`), h("span", null, team.isYours ? "YOU" : "")], () => {
            state.index = team.index;
            render();
          }, { className: `gray${team.isYours ? " mine" : ""}` }),
        ),
      ),
    );
  }

  function editor(save, index) {
    const team = readTeam(save, index);
    const name = textField(team.name, { maxLength: LIMITS.teamName, wide: true });
    const abbreviation = textField(team.abbreviation, { maxLength: LIMITS.teamAbbreviation });
    const colors = TEAM_COLOR_SLOTS.map((slot) => colorControl(slot, team.colors[slot.key]));

    const collect = () => ({
      name: name.get(),
      abbreviation: abbreviation.get(),
      colors: Object.fromEntries(colors.map((c) => [c.slot.key, c.get()])),
    });

    return h(
      "div",
      null,
      frame("TEAM", line("NAME", name.element), line("ABBR", abbreviation.element)),
      frame("COLORS", colors.map((c) => line(c.slot.label.toUpperCase(), c.element))),
      h("p", { class: "hint" }, "Saving reloads the game."),
      h("div", { class: "bar" }, button("BACK", () => ((state.index = null), render())), button("SAVE", () => ctx.editSave((target) => writeTeam(target, index, collect())))),
    );
  }

  render();
  return root;
}

function colorControl(slot, gameColor) {
  const field = textField(gameColor.replace("$", ""), { maxLength: 7, wide: true });
  const picker = h("input", { type: "color", value: colorToCss(gameColor), hidden: true });
  const swatch = h("button", { type: "button", class: "swatch", style: `background:${colorToCss(gameColor)}`, onclick: () => picker.click() });

  const paint = (css) => (swatch.style.background = css);
  picker.addEventListener("input", () => {
    field.input.value = picker.value.slice(1);
    paint(picker.value);
  });
  field.input.addEventListener("input", () => {
    if (/^#?[0-9a-f]{6}$/i.test(field.get().trim())) paint(`#${field.get().trim().replace("#", "")}`);
  });

  return { slot, element: h("div", { class: "stepper" }, swatch, field.element, picker), get: () => field.get() };
}
