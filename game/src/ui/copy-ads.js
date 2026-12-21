import { APP } from "../config.js";
import { onOfficialSite } from "../core/context.js";

const LAST_OPENED_KEY = "jax_ad_opened_at";
const COOLDOWN_MS = 10 * 60 * 1000;

/**
 * The official site pays for itself with the ads on its landing page. Copies of the game on other sites
 * don't have that page, so they load the pop-under script and open one sponsored link on a click, at most
 * once every ten minutes. To run without it, delete this file and its
 * call in main.js.
 */
export function loadCopyAds() {
  if (onOfficialSite()) return;
  const script = document.createElement("script");
  script.async = true;
  script.src = APP.popunderUrl;
  document.head.append(script);
  addEventListener("click", openSmartlink, true);
}

function openSmartlink() {
  try {
    const last = Number(localStorage.getItem(LAST_OPENED_KEY)) || 0;
    if (Date.now() - last < COOLDOWN_MS) return;
    localStorage.setItem(LAST_OPENED_KEY, String(Date.now()));
  } catch {}
  window.open(APP.sponsoredUrl, "_blank", "noopener");
}
