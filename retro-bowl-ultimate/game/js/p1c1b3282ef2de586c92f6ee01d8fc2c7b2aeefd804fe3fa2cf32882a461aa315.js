(() => {
  window.RBC27TrialBuild=true;
  function androidWebViewTick() {
    if (!/Android/i.test(navigator.userAgent) ||
        document.getElementById("rbc27-android-tick")) return;
    // Extremely small compositor animation. This is best-effort, NOT a guarantee
    // that Android will disable power-saving or WebView throttling.
    const style = document.createElement("style");
    style.textContent = "@keyframes rbc27-tick{from{transform:translate3d(0,0,0)}to{transform:translate3d(.45px,0,0)}}" +
      "#rbc27-android-tick{position:fixed;top:0;left:0;width:1px;height:1px;" +
      "pointer-events:none;opacity:.001;background:#fff;z-index:0;" +
      "will-change:transform;animation:rbc27-tick 1s linear infinite alternate}";
    document.head.appendChild(style);
    const pixel = document.createElement("div");
    pixel.id = "rbc27-android-tick";
    pixel.setAttribute("aria-hidden", "true");
    document.documentElement.appendChild(pixel);
  }
  androidWebViewTick();
})();
