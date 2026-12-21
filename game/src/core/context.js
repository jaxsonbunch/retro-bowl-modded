import { APP } from "../config.js";

function topHostname() {
  if (window.top === window) return location.hostname;
  const ancestor = location.ancestorOrigins?.[0] ?? document.referrer;
  try {
    return new URL(ancestor).hostname;
  } catch {
    return "";
  }
}

/** True when the game is running on the official site, or inside a page of the official site. */
export function onOfficialSite() {
  return APP.officialHosts.includes(location.hostname) && APP.officialHosts.includes(topHostname());
}
