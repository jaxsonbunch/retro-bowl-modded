const NETWORK_HOST = "https://bauval.org";
const PROBE_TIMEOUT_MS = 4000;
const RENDER_TIMEOUT_MS = 20000;
const RENDERED_MESSAGE = "slot-rendered";
const SCRIPT_LOADED_MESSAGE = "script-loaded";
const SCRIPT_FAILED_MESSAGE = "script-failed";

const BANNERS = {
  "728x90": { key: "98dfc117097fed81db61e52c48baf2c5", width: 728, height: 90 },
  "468x60": { key: "ef2a8b4c97b35e2b2246f28db13ab65d", width: 468, height: 60 },
  "320x50": { key: "9a67bd95837ce0c43d4af0491dfc06e9", width: 320, height: 50 },
  "300x250": { key: "a00c8d49277c4303f9af03281e285f54", width: 300, height: 250 },
  "160x600": { key: "d1fcf783a8720913d668c9113d184742", width: 160, height: 600 },
};

const NATIVE_KEY = "1e2c85dae656c48f7bf70781ab717828";

const FAILURE_REASONS = {
  "script-failed": "the network refused or blocked the ad script (403, blocked by the browser or an extension)",
  "script-loaded": "the ad script loaded but the network served no ad (unit not active or approved for this domain, or no fill)",
  timeout: "the ad script never finished loading",
};

/**
 * A slot is only on the page while its ad is loading or showing, and it is always visible and in normal layout,
 * because ad networks refuse to serve into units that are hidden or off screen. It leaves the page again if
 * its ad fails. The CSS shows a group of slots only while one of them is loading or live.
 */
function setState(slot, state) {
  if (state) slot.dataset.state = state;
  else delete slot.dataset.state;
}

async function networkIsReachable() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    await fetch(`${NETWORK_HOST}/22/${BANNERS["728x90"].key}`, { mode: "no-cors", cache: "no-store", signal: controller.signal });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Resolves with how the banner ended: "rendered", "script-failed", "script-loaded" (loaded but drew nothing) or "timeout". */
function whenFrameRenders(frame) {
  return new Promise((resolve) => {
    let scriptState = "timeout";
    const finish = (outcome) => {
      removeEventListener("message", onMessage);
      clearTimeout(timer);
      resolve(outcome);
    };
    const onMessage = (event) => {
      if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
      if (event.data === RENDERED_MESSAGE) finish("rendered");
      else if (event.data === SCRIPT_FAILED_MESSAGE) finish("script-failed");
      else if (event.data === SCRIPT_LOADED_MESSAGE) scriptState = "script-loaded";
    };
    const timer = setTimeout(() => finish(scriptState), RENDER_TIMEOUT_MS);
    addEventListener("message", onMessage);
  });
}

async function mountBanner(slot) {
  const banner = BANNERS[slot.dataset.size];
  const frame = document.createElement("iframe");
  frame.width = banner.width;
  frame.height = banner.height;
  frame.title = "Advertisement";
  frame.scrolling = "no";
  frame.src = new URL(`ad-frame.html?key=${banner.key}&w=${banner.width}&h=${banner.height}`, import.meta.url).href;
  setState(slot, "loading");
  slot.append(frame);

  const outcome = await whenFrameRenders(frame);
  if (outcome === "rendered") return setState(slot, "live");
  frame.remove();
  setState(slot, null);
  console.warn(`[ads] the ${slot.dataset.size} banner did not render: ${FAILURE_REASONS[outcome]}`);
}

function mountNative(slot) {
  const container = slot.querySelector("[id^='container-']");
  if (!container) return;
  setState(slot, "loading");
  const script = document.createElement("script");
  script.async = true;
  script.dataset.cfasync = "false";
  script.src = `${NETWORK_HOST}/21/${NATIVE_KEY}`;

  const drawn = () => container.childElementCount > 0 && container.offsetHeight > 0;
  const observer = new MutationObserver(() => {
    if (drawn()) {
      observer.disconnect();
      clearTimeout(giveUp);
      setState(slot, "live");
    }
  });
  observer.observe(container, { childList: true, subtree: true, attributes: true });
  let loaded = false;
  const giveUp = setTimeout(() => {
    observer.disconnect();
    if (slot.dataset.state === "live") return;
    setState(slot, null);
    console.warn(`[ads] the native ad did not render: ${loaded ? FAILURE_REASONS["script-loaded"] : FAILURE_REASONS.timeout}`);
  }, RENDER_TIMEOUT_MS);
  script.addEventListener("load", () => (loaded = true));
  script.addEventListener("error", () => {
    clearTimeout(giveUp);
    observer.disconnect();
    setState(slot, null);
    console.warn(`[ads] the native ad did not render: ${FAILURE_REASONS["script-failed"]}`);
  });
  document.head.append(script);
}

function viewportQuery(slot) {
  const { minWidth, maxWidth } = slot.dataset;
  const conditions = [];
  if (minWidth) conditions.push(`(min-width: ${minWidth}px)`);
  if (maxWidth) conditions.push(`(max-width: ${maxWidth}px)`);
  return window.matchMedia(conditions.join(" and ") || "all");
}

function mountWhenVisible(slot) {
  let mounted = false;
  const query = viewportQuery(slot);
  const mount = () => {
    if (mounted || !query.matches) return;
    mounted = true;
    if (slot.dataset.native !== undefined) mountNative(slot);
    else mountBanner(slot);
  };
  mount();
  query.addEventListener("change", mount);
}

let started = false;

export async function startAds() {
  if (started) return;
  started = true;
  const slots = document.querySelectorAll("[data-size], [data-native]");
  if (!slots.length) return;
  if (!(await networkIsReachable())) {
    console.warn("[ads] the ad network could not be reached (blocked by an extension or the browser, or offline), so no ads were requested");
    return;
  }
  slots.forEach(mountWhenVisible);
}
