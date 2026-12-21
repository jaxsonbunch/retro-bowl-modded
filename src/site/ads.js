const NETWORK_HOST = "https://bauval.org";
const PROBE_TIMEOUT_MS = 4000;
const RENDER_TIMEOUT_MS = 8000;
const HIDDEN_RECHECK_MS = [1500, 5000];
const RENDERED_MESSAGE = "slot-rendered";

const BANNERS = {
  "728x90": { key: "f69afe368deb8ad34614f803326a9e6f", width: 728, height: 90 },
  "468x60": { key: "4f46937c45231cfce8f34cd5a24a1a2a", width: 468, height: 60 },
  "320x50": { key: "d9def80cc7bb9652535430b95e35c8fa", width: 320, height: 50 },
  "300x250": { key: "cafb0fecc86ab63b3f6dcffdbda06eaf", width: 300, height: 250 },
  "160x600": { key: "c9859258c8f79d12ca07de40f9fe0162", width: 160, height: 600 },
};

const NATIVE_KEY = "1b03f8d08c279d1e40d503a0d6b88606";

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

function bannerDocument({ key, width, height }) {
  const options = `{'key':'${key}','format':'iframe','height':${height},'width':${width},'params':{}}`;
  const reportWhenRendered = `(function(){var drawn="body > :not(script)";var tell=function(){parent.postMessage("${RENDERED_MESSAGE}","*")};if(document.querySelector(drawn))return tell();new MutationObserver(function(_,o){if(document.querySelector(drawn)){o.disconnect();tell()}}).observe(document,{childList:true,subtree:true})})()`;
  return `<!doctype html><body style="margin:0"><script>atOptions=${options};</script><script data-cfasync="false" src="${NETWORK_HOST}/22/${key}"></script><script>${reportWhenRendered}</script>`;
}

/** Slots stay hidden until their ad has rendered, and are hidden again if a blocker hides them afterwards. */
function reveal(slot) {
  slot.classList.add("is-live");
  for (const delay of HIDDEN_RECHECK_MS) {
    setTimeout(() => {
      if (slot.classList.contains("is-live") && slot.offsetHeight === 0) slot.classList.remove("is-live");
    }, delay);
  }
}

function whenFrameRenders(frame) {
  return new Promise((resolve) => {
    const finish = (rendered) => {
      removeEventListener("message", onMessage);
      clearTimeout(timer);
      resolve(rendered);
    };
    const onMessage = (event) => {
      if (event.source === frame.contentWindow && event.data === RENDERED_MESSAGE) finish(true);
    };
    const timer = setTimeout(() => finish(false), RENDER_TIMEOUT_MS);
    addEventListener("message", onMessage);
  });
}

async function mountBanner(slot) {
  const banner = BANNERS[slot.dataset.size];
  const frame = document.createElement("iframe");
  frame.width = banner.width;
  frame.height = banner.height;
  frame.title = "Support the project";
  frame.scrolling = "no";
  frame.setAttribute("sandbox", "allow-scripts allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation");
  frame.srcdoc = bannerDocument(banner);
  slot.append(frame);

  if (await whenFrameRenders(frame)) reveal(slot);
  else frame.remove();
}

function mountNative(slot) {
  const container = slot.querySelector("[id^='container-']");
  const script = document.createElement("script");
  script.async = true;
  script.dataset.cfasync = "false";
  script.src = `${NETWORK_HOST}/21/${NATIVE_KEY}`;

  const observer = new MutationObserver(() => {
    if (!container.childElementCount) return;
    observer.disconnect();
    reveal(slot);
  });
  observer.observe(container, { childList: true });
  setTimeout(() => observer.disconnect(), RENDER_TIMEOUT_MS);
  document.head.append(script);
}

function viewportQuery(slot) {
  const { minWidth, maxWidth } = slot.dataset;
  const conditions = [];
  if (minWidth) conditions.push(`(min-width: ${minWidth}px)`);
  if (maxWidth) conditions.push(`(max-width: ${maxWidth}px)`);
  return window.matchMedia(conditions.join(" and ") || "all");
}

const watchedGroups = new WeakSet();

function watchGroup(slot) {
  const group = slot.closest("[data-group]");
  if (!group || watchedGroups.has(group)) return;
  watchedGroups.add(group);
  const update = () => group.classList.toggle("has-ads", Boolean(group.querySelector(".slot.is-live")));
  new MutationObserver(update).observe(group, { attributes: true, subtree: true, attributeFilter: ["class"] });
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
  watchGroup(slot);
  mount();
  query.addEventListener("change", mount);
}

export async function startAds() {
  const slots = document.querySelectorAll("[data-size], [data-native]");
  if (!slots.length || !(await networkIsReachable())) return;
  slots.forEach(mountWhenVisible);
}
