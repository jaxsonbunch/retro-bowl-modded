import { h } from "./dom.js";

export function button(label, onClick, { small = false, square = false, wide = false, className = "" } = {}) {
  const classes = ["pix", "lift", "btn", small && "small", square && "square", wide && "wide", className];
  return h("button", { type: "button", class: classes.filter(Boolean).join(" "), onclick: onClick }, label);
}

export function textField(value, { maxLength = 64, numeric = false, wide = false } = {}) {
  const input = h("input", { type: "text", value: String(value), maxLength, autocomplete: "off", spellcheck: false });
  if (numeric) input.inputMode = "numeric";
  const element = h("span", { class: `pix field${numeric ? " num" : ""}${wide ? " wide" : ""}` }, input);
  return { element, input, get: () => input.value };
}

/** A number box with - and + buttons. The raw text is returned so the model can validate it. */
export function stepper(value, { step = 1, min = -Infinity, max = Infinity, wide = false } = {}) {
  const field = textField(value, { numeric: true, wide, maxLength: 12 });
  const nudge = (direction) => {
    const current = Number.parseInt(field.input.value, 10);
    const next = (Number.isFinite(current) ? current : 0) + direction * step;
    field.input.value = String(Math.min(max, Math.max(min, next)));
  };
  const element = h("div", { class: "stepper" }, button("-", () => nudge(-1), { square: true, small: true }), field.element, button("+", () => nudge(1), { square: true, small: true }));
  return { element, get: () => field.get(), set: (next) => (field.input.value = String(next)) };
}

/** Steps through a fixed list of options, like the game's own selectors. */
export function chooser(options, selected) {
  let index = Math.max(0, options.findIndex((option) => option.value === selected));
  const label = h("span", { class: "label" });
  const show = () => (label.textContent = options[index].label);
  const move = (direction) => {
    index = (index + direction + options.length) % options.length;
    show();
  };
  show();
  const element = h("div", { class: "stepper" }, button("<", () => move(-1), { square: true, small: true }), label, button(">", () => move(1), { square: true, small: true }));
  return { element, get: () => options[index].value };
}

/** A pixel slider with a value readout on the right. */
export function slider({ value, min, max, step, format, onInput }) {
  const readout = h("span", { class: "readout" }, format(value));
  const input = h("input", { type: "range", min, max, step, value, oninput: () => {
    readout.textContent = format(Number(input.value));
    onInput(Number(input.value));
  } });
  return h("div", { class: "slider" }, input, readout);
}

export function checkbox(label, checked, onChange) {
  const input = h("input", { type: "checkbox", checked, onchange: () => onChange(input.checked) });
  return h("label", { class: "check" }, input, label);
}

export function frame(title, ...children) {
  return h("section", { class: "pix frame" }, h("span", { class: "legend" }, title), children);
}

export const line = (label, control) => h("div", { class: "line" }, h("span", { class: "grow" }, label), control);

export function createDialogs(layer) {
  function show(content) {
    layer.replaceChildren(h("div", { class: "pix lift box" }, content));
    layer.classList.add("show");
  }
  const hide = () => layer.classList.remove("show");

  function confirm({ message, confirmLabel = "YES", cancelLabel = "NO" }) {
    return new Promise((resolve) => {
      const answer = (value) => () => {
        hide();
        resolve(value);
      };
      show([h("p", null, message), h("div", { class: "actions" }, button(confirmLabel, answer(true)), button(cancelLabel, answer(false)))]);
    });
  }

  function prompt({ message, value = "", confirmLabel = "OK", maxLength = 32 }) {
    return new Promise((resolve) => {
      const input = textField(value, { maxLength });
      const finish = (result) => () => {
        hide();
        resolve(result);
      };
      input.input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") finish(input.get())();
      });
      show([h("p", null, message), input.element, h("div", { class: "actions" }, button(confirmLabel, () => finish(input.get())()), button("CANCEL", finish(null)))]);
      input.input.select();
    });
  }

  return { confirm, prompt, hide };
}

export function createToaster(element) {
  let timer = null;
  return (message, { error = false } = {}) => {
    element.textContent = message;
    element.className = `pix lift toast show${error ? " error" : ""}`;
    clearTimeout(timer);
    timer = setTimeout(() => element.classList.remove("show"), error ? 4500 : 2500);
  };
}
