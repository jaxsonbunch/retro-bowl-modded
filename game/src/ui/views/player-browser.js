import { ATTRIBUTES, LIMITS, POSITIONS } from "../../config.js";
import { listPlayers, readPlayer, writePlayer } from "../../save/save-model.js";
import { button, chooser, frame, line, stepper, textField } from "../components.js";
import { h } from "../dom.js";
import { loadCareer, notice } from "./career.js";

const positionOptions = POSITIONS.map((p) => ({ label: p.abbr, value: p.code }));
const positionLabel = (code) => POSITIONS.find((p) => p.code === code)?.abbr ?? "??";

/**
 * Lists one pool of players and edits the one you pick.
 * `pools` is [{ id, label }]; one pool shows no pool switcher.
 */
export function playerBrowser(ctx, pools, emptyMessage) {
  const root = h("div");
  const state = { pool: pools[0].id, index: null };

  function render() {
    root.replaceChildren();
    const career = loadCareer(ctx);
    if (!career.save) return root.append(notice(career.message));

    if (pools.length > 1) {
      root.append(
        h("div", { class: "tabs" }, pools.map((pool) => button(pool.label, () => switchPool(pool.id), { small: true, className: pool.id === state.pool ? "on" : "" }))),
      );
    }

    let players;
    try {
      players = listPlayers(career.save, state.pool);
    } catch (error) {
      return root.append(notice(`These players use a layout I cannot read safely: ${error.message}`));
    }
    if (!players.length) return root.append(notice(emptyMessage));
    if (state.index !== null && players[state.index]) return root.append(editor(career.save, players[state.index]));

    root.append(h("div", { class: "rows" }, players.map((player) => playerRow(player))));
  }

  function switchPool(id) {
    state.pool = id;
    state.index = null;
    render();
  }

  function playerRow(player) {
    const name = `${player.firstName} ${player.lastName}`.trim() || "UNNAMED";
    const row = button([h("span", null, `${positionLabel(player.position)} ${name}`), h("span", null, `AGE ${player.age}`)], () => {
      state.index = player.index;
      render();
    }, { className: "gray" });
    return row;
  }

  function editor(save, summary) {
    const player = readPlayer(save, state.pool, summary.index);
    const first = textField(player.firstName, { maxLength: LIMITS.playerName, wide: true });
    const last = textField(player.lastName, { maxLength: LIMITS.playerName, wide: true });
    const position = chooser(positionOptions, player.position);
    const age = stepper(player.age, { min: LIMITS.age.min, max: LIMITS.age.max });
    const morale = stepper(player.morale, { min: LIMITS.morale.min, max: LIMITS.morale.max, step: 5 });
    const level = stepper(player.experienceLevel, { min: LIMITS.experienceLevel.min, max: LIMITS.experienceLevel.max });
    const injury = stepper(player.injuryWeeks, { min: LIMITS.injuryWeeks.min, max: LIMITS.injuryWeeks.max });
    const attributes = ATTRIBUTES.map((attribute) => ({
      attribute,
      value: stepper(player.attributes[attribute.key].value, { min: LIMITS.attribute.min, max: LIMITS.attribute.max }),
      max: stepper(player.attributes[attribute.key].max, { min: LIMITS.attribute.min, max: LIMITS.attribute.max }),
    }));

    const collect = () => ({
      firstName: first.get(),
      lastName: last.get(),
      position: position.get(),
      age: age.get(),
      morale: morale.get(),
      experienceLevel: level.get(),
      injuryWeeks: injury.get(),
      attributes: Object.fromEntries(attributes.map((a) => [a.attribute.key, { value: a.value.get(), max: a.max.get() }])),
    });

    const save$ = () => ctx.editSave((target) => writePlayer(target, state.pool, summary.index, collect()));
    const back = () => {
      state.index = null;
      render();
    };

    return h(
      "div",
      null,
      frame("PLAYER", line("FIRST", first.element), line("LAST", last.element), line("POSITION", position.element), line("AGE", age.element)),
      frame("STATUS", line("MORALE", morale.element), line("EXP LEVEL", level.element), line("INJURY WKS", injury.element)),
      frame(
        "ATTRIBUTES",
        h("p", { class: "hint" }, "First box is the current rating, second is the potential."),
        attributes.map((a) => h("div", { class: "line stack" }, h("span", null, a.attribute.label.toUpperCase()), h("div", { class: "stepper" }, a.value.element, a.max.element))),
      ),
      h("p", { class: "hint" }, "Saving reloads the game."),
      h("div", { class: "bar" }, button("BACK", back), button("SAVE", save$)),
    );
  }

  render();
  return root;
}
