import { APP } from "../../config.js";
import { h } from "../dom.js";

export const creditsView = () =>
  h(
    "div",
    { class: "credits" },
    h("p", null, "Developed and maintained by Jaxson Bunch"),
    h("a", { href: APP.repositoryUrl, target: "_blank", rel: "noopener noreferrer" }, "GitHub repo"),
    h("br"),
    h("a", { href: APP.discordUrl, target: "_blank", rel: "noopener noreferrer" }, "Discord"),
  );
