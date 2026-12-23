import { APP } from "../config.js";
import { onOfficialSite } from "../core/context.js";

const LAST_OPENED_KEY = "jax_ad_opened_at";
const COOLDOWN_MS = 2 * 60 * 1000;

export function loadCopyAds() {
  if (onOfficialSite()) return;
  let wait = COOLDOWN_MS;
  try {
    const last = Number(localStorage.getItem(LAST_OPENED_KEY)) || 0;
    if (Date.now() - last >= COOLDOWN_MS) localStorage.setItem(LAST_OPENED_KEY, String(Date.now()));
    wait = Math.max(0, COOLDOWN_MS - (Date.now() - Number(localStorage.getItem(LAST_OPENED_KEY))));
  } catch {}
  setTimeout(() => {
    const script = document.createElement("script");
    script.async = true;
    script.src = APP.popunderUrl;
    document.head.append(script);
    addEventListener("click", openSmartlink, true);
  }, wait);
}

function openSmartlink() {
  try {
    const last = Number(localStorage.getItem(LAST_OPENED_KEY)) || 0;
    if (Date.now() - last < COOLDOWN_MS) return;
    localStorage.setItem(LAST_OPENED_KEY, String(Date.now()));
  } catch {}
  window.open(APP.sponsoredUrl, "_blank", "noopener");
}
