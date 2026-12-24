(function () {
  "use strict";

  var OFFICIAL_URL = "https://rbmod.tech/retro-bowl-ultimate/";
  var OFFICIAL_HOSTS = ["rbmod.tech", "www.rbmod.tech", "localhost", "127.0.0.1"];
  var SHOW_MS = 7000;
  var FADE_MS = 600;
  var ICON_URL = new URL("taz-network.png", document.currentScript && document.currentScript.src || location.href).href;

  function topHostname() {
    if (window.top === window) return location.hostname;
    var ancestor = (location.ancestorOrigins && location.ancestorOrigins[0]) || document.referrer;
    try {
      return new URL(ancestor).hostname;
    } catch (e) {
      return "";
    }
  }

  function onOfficialSite() {
    return OFFICIAL_HOSTS.indexOf(location.hostname) !== -1 && OFFICIAL_HOSTS.indexOf(topHostname()) !== -1;
  }

  if (onOfficialSite()) return;

  var CSS =
    "#rbu-host-notice{position:fixed;top:max(8px,env(safe-area-inset-top));left:max(8px,env(safe-area-inset-left));" +
    "z-index:2147483647;display:flex;align-items:center;gap:10px;box-sizing:border-box;" +
    "width:min(330px,calc(100vw - 16px));padding:10px 10px 10px 12px;color:#fff;background:#3b2850;" +
    "border:3px solid #fff;box-shadow:-3px 3px #5c5c5c;transition:opacity .6s ease;" +
    "font:normal 10px/1.7 RBCOperator8,PixelOperator8Bold,monospace;letter-spacing:.06em}" +
    "#rbu-host-notice.fading{opacity:0;pointer-events:none}" +
    "#rbu-host-notice img{flex:none;width:28px;height:28px;image-rendering:pixelated}" +
    "#rbu-host-notice .t{flex:1;min-width:0}" +
    "#rbu-host-notice p{margin:0 0 2px}" +
    "#rbu-host-notice a{color:#b59b5f;text-decoration:none;overflow-wrap:anywhere}" +
    "#rbu-host-notice button{flex:none;width:28px;height:28px;padding:0;color:#fff;background:#3b2850;" +
    "border:3px solid #fff;box-shadow:-2px 2px #5c5c5c;font:inherit;line-height:1;cursor:pointer}" +
    "#rbu-host-notice button:active{background:#fff;color:#3b2850}";

  function showNotice() {
    var style = document.createElement("style");
    style.textContent = CSS;
    document.head.appendChild(style);

    var notice = document.createElement("aside");
    notice.id = "rbu-host-notice";
    notice.setAttribute("role", "status");

    var icon = document.createElement("img");
    icon.src = ICON_URL;
    icon.alt = "";
    var text = document.createElement("div");
    text.className = "t";
    var line = document.createElement("p");
    line.textContent = "UNOFFICIAL SITE. PLAY THE OFFICIAL ONE:";
    var link = document.createElement("a");
    link.href = OFFICIAL_URL;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "RBMOD.TECH";
    text.appendChild(line);
    text.appendChild(link);
    var close = document.createElement("button");
    close.type = "button";
    close.setAttribute("aria-label", "Close");
    close.textContent = "X";
    close.addEventListener("click", function () {
      notice.remove();
    });
    notice.appendChild(icon);
    notice.appendChild(text);
    notice.appendChild(close);
    document.body.appendChild(notice);

    var timer;
    function startTimer() {
      timer = setTimeout(function () {
        notice.classList.add("fading");
        setTimeout(function () {
          notice.remove();
        }, FADE_MS);
      }, SHOW_MS);
    }
    notice.addEventListener("pointerenter", function () {
      clearTimeout(timer);
    });
    notice.addEventListener("pointerleave", startTimer);
    startTimer();
  }

  if (document.body) showNotice();
  else document.addEventListener("DOMContentLoaded", showNotice);
})();
