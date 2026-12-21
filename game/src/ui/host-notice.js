import { APP } from "../config.js";
import { onOfficialSite } from "../core/context.js";
import { button } from "./components.js";
import { h } from "./dom.js";

async function officialVersionDiffers() {
  try {
    const response = await fetch(APP.versionUrl, { cache: "no-store" });
    const { version } = await response.json();
    return typeof version === "string" && version !== APP.version;
  } catch {
    return false;
  }
}

const SHOW_MS = 7000;
const FADE_MS = 600;

/** Tells players on a copy of the game where the official one lives. Nothing shows on the official site. */
export function showUnofficialHostNotice(root) {
  if (onOfficialSite()) return;

  const update = h("p", { class: "notice-update" }, "A newer version is out.");
  update.hidden = true;
  const notice = h(
    "aside",
    { class: "pix lift notice" },
    h("img", { src: "assets/taz-network.png", width: 24, height: 24, alt: "" }),
    h(
      "div",
      { class: "notice-text" },
      h("p", null, "Unofficial site with ads. Play the official one:"),
      h("a", { href: APP.officialUrl, target: "_blank", rel: "noopener noreferrer" }, "jaxsonbunch.github.io"),
      update,
    ),
    button("X", () => notice.remove(), { square: true, small: true }),
  );
  root.append(notice);
  officialVersionDiffers().then((differs) => (update.hidden = !differs));

  let timer;
  const startTimer = () => {
    timer = setTimeout(() => {
      notice.classList.add("fading");
      setTimeout(() => notice.remove(), FADE_MS);
    }, SHOW_MS);
  };
  notice.addEventListener("pointerenter", () => clearTimeout(timer));
  notice.addEventListener("pointerleave", startTimer);
  startTimer();
}
