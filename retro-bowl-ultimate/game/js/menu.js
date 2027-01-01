/* Main menu: the logo panel and a grid of folders. Each one presses the game's own hidden button. */
(function () {
  const UI = window.RBC27UI;
  /* name, game button, caption, full layout [x, y, w, h] */
  const rows = [
    ["CONTINUE", "#rbh-backups", "", [22, 218, 124, 28]],
    ["COACH MODE", "#rbh-play-dynasty", "HIGH SCHOOL, COLLEGE OR NFL", [164, 52, 147, 112]],
    ["MY CAREER", "#rbh-play-career", "HIGH SCHOOL TO THE PROS", [319, 52, 147, 112]],
    ["EXHIBITION", "#rbh-play-exhibition", "", [164, 172, 95, 40]],
    ["HOW TO PLAY", '#rbh-howto', "", [164, 220, 95, 34]],
    ["SETTINGS", '[data-act="options"]', "", [267, 220, 96, 34]],
    ["CREDITS", "#rbh-credits-tile", "", [371, 220, 95, 34]]
  ];
  const place = (box) => UI.at(box[0], box[1], box[2], box[3]);
  /* The desktop app already is the app, and so is a home screen icon. */
  const inApp = /Electron|RBUApp/.test(navigator.userAgent) || navigator.standalone === true ||
    window.matchMedia?.("(display-mode: standalone)").matches;

  /* GET THE APP: downloads come from the repo's "apps" release. */
  const RELEASE = "https://github.com/jaxsonbunch/retro-bowl-modded/releases/download/apps/Retro-Bowl-Ultimate-";
  const text = (y, body, cls, x, w) => '<p class="rbm-t ' + (cls || "") + '" style="' + UI.at(x, y, w || 204) + '">' + body + "</p>";
  const btn = (label, box, attrs) => UI.button("<b>" + label + "</b>", { cls: "rbm-small", attrs: Object.assign({ style: place(box) }, attrs) });
  const file = (label, name, box) => '<a class="rbc-ui-btn rbm-small" href="' + RELEASE + name + (name === "Android" ? ".apk" : ".zip") +
    '" target="_blank" rel="noopener" data-app="got-' + (name.startsWith("Mac") ? "mac" : name.toLowerCase()) + '" style="' + place(box) +
    '"><b>' + label + "</b></a>";
  const devices = {
    list: () => file("ANDROID", "Android", [256, 70, 96, 34]) + file("WINDOWS", "Windows", [360, 70, 96, 34]) +
      btn("MAC", [256, 112, 96, 34], { "data-app": "mac" }) + file("LINUX", "Linux", [360, 112, 96, 34]) +
      text(160, "THE SAME GAME AS THE SITE.<br>THE APPS PLAY OFFLINE AND<br>UPDATE THEMSELVES.", "", 254) +
      text(196, "NEED HELP? ASK IN OUR DISCORD", "rbm-gold", 254),
    mac: () => text(74, "WHICH MAC?", "rbm-gold", 254) + file("APPLE CHIP", "Mac-Apple-Silicon", [256, 90, 96, 34]) +
      file("INTEL CHIP", "Mac-Intel", [360, 90, 96, 34]) +
      text(136, "APPLE MENU > ABOUT THIS MAC<br>SHOWS WHICH ONE YOU HAVE", "", 254) +
      btn("OTHER DEVICES", [294, 178, 124, 30], { "data-app": "list" }),
    "got-android": () => got("OPEN THE FILE AND ALLOW YOUR<br>BROWSER TO INSTALL IT.<br><br>THE FIRST OPEN DOWNLOADS THE<br>GAME (ABOUT 110 MB). AFTER<br>THAT IT PLAYS OFFLINE."),
    "got-windows": () => got("UNZIP THE FILE, THEN OPEN<br>RETRO BOWL ULTIMATE.<br><br>IF WINDOWS WARNS YOU, PRESS<br>MORE INFO, THEN RUN ANYWAY."),
    "got-mac": () => got("UNZIP THE FILE, THEN OPEN<br>RETRO BOWL ULTIMATE.<br><br>IF THE MAC BLOCKS IT: SYSTEM<br>SETTINGS > PRIVACY AND SECURITY ><br>OPEN ANYWAY."),
    "got-linux": () => got("UNZIP THE FILE, THEN RUN<br>THE RETRO BOWL ULTIMATE FILE<br>INSIDE THE FOLDER.")
  };
  const got = (how) => text(74, "DOWNLOAD STARTED", "rbm-gold", 254) + text(94, how, "rbm-steps", 254) +
    btn("OTHER DEVICES", [294, 178, 124, 30], { "data-app": "list" });
  function appScreen(view) {
    const frame = (x, title) => '<div class="rbc-ui-frame" style="' + UI.at(x, 52, 220, 164) + '"><div class="rbc-ui-ft"><span>' + title + "</span></div></div>";
    return "<h1 style=\"" + UI.at(0, 10, 480) + "\">GET THE APP</h1>" + frame(14, "IPHONE AND IPAD") + frame(246, "OTHER DEVICES") +
      text(70, "ADD TO HOME SCREEN", "rbm-gold", 22) +
      text(90, "1. OPEN RBMOD.TECH/<br>RETRO-BOWL-ULTIMATE IN SAFARI<br><br>2. TAP SHARE<br><br>3. ADD TO HOME SCREEN<br><br>4. PLAY FROM THE NEW ICON", "rbm-steps", 22) +
      text(188, "FULL SCREEN, ALWAYS UP TO DATE", "", 22) +
      devices[view]() +
      btn("BACK", [14, 226, 70, 28], { "data-app": "close" }) + btn("PLAY IN BROWSER", [336, 226, 130, 28], { "data-app": "close" });
  }

  function mount() {
    const home = document.getElementById("rbc-home");
    if (!home) return requestAnimationFrame(mount);
    const menu = document.createElement("div");
    menu.id = "rbm";
    menu.innerHTML = '<h1 style="' + UI.at(0, 10, 480) + '">RETRO BOWL ULTIMATE <span class="rbm-beta">BETA</span></h1><p style="' + UI.at(0, 31, 480) + '">BY JAXSON BUNCH</p>' +
      '<div class="rbc-ui-frame" style="' + UI.at(14, 52, 140, 202) + '"><div class="rbc-ui-ft"><span>TAZ NETWORK</span></div></div>' +
      '<img id="rbm-logo" src="icons/menu-logo.png" alt="" style="' + UI.at(24, 72, 120, 120) + '">' +
      '<p class="rbm-note" style="' + UI.at(14, 191, 140) + '">ORIGINAL MOD<br>BY TFM</p>' +
      UI.button("<b>REALIGNMENT</b>", { cls: "rbm-small", attrs: { "data-realign": "open", style: place([24, 220, 120, 26]) } }) +
      (inApp ? "" : UI.button("<b>GET THE APP</b>", { cls: "rbm-small", attrs: { "data-app": "open", style: place([371, 172, 95, 40]) } })) +
      rows.map(([name, , caption, box], i) => UI.button("<b>" + name + "</b>" + (caption ? "<small>" + caption + "</small>" : ""),
        { cls: box[3] > 60 ? "rbm-big" : "rbm-small", attrs: { "data-row": String(i), style: place(box) } })).join("");
    home.querySelector(".rbc-ui-stage").appendChild(menu);
    const app = document.createElement("div");
    app.id = "rbm-app";
    menu.appendChild(app);
    /* A newer tap replaces one still waiting for the engine, so nothing fires later
       from a screen the player has already left. Capture: this runs for every button. */
    menu.addEventListener("click", (e) => { if (e.target.closest(".rbc-ui-btn")) forget(); }, true);
    menu.addEventListener("click", (e) => {
      const a = e.target.closest("[data-app]");
      if (a) {
        e.stopPropagation();
        const to = a.dataset.app;
        /* Let a download link be followed before the screen changes under it. */
        setTimeout(() => {
          menu.classList.toggle("rbm-app-open", to !== "close");
          app.innerHTML = to === "close" ? "" : appScreen(to === "open" ? "list" : to);
        });
        return;
      }
      if (e.target.closest("[data-realign]")) {
        e.stopPropagation();
        window.RBC27RealignmentEditor?.open();
        return;
      }
      const b = e.target.closest("[data-row]");
      if (!b) return;
      e.stopPropagation();
      press(b.dataset.row);
    });
    /* These need the engine. The game's own buttons stay disabled until it is up
       and would swallow the click, so remember it and run it when ready. */
    const needsEngine = [0, 1, 2, 3, 5];
    const ready = () => !!window.RBC27Home?.state?.ready;
    let waiting = null;
    function forget() {
      waiting = null;
      menu.querySelectorAll(".rbm-wait").forEach((b) => b.classList.remove("rbm-wait"));
    }
    function press(row) {
      if (needsEngine.includes(Number(row)) && !ready()) {
        waiting = row;
        menu.querySelector('[data-row="' + row + '"]').classList.add("rbm-wait");
        return;
      }
      home.querySelector(rows[row][1])?.click();
    }
    const gold = "var(--rbu-gold,#b59b5f)";
    const css = document.createElement("style");
    css.textContent = "#rbc-home #rbh-toast{z-index:9;top:" + UI.gp(50) + "!important;bottom:auto!important}#rbm{position:absolute;inset:0}" +
      "#rbm h1,#rbm p,#rbm .rbc-ui-btn,#rbm .rbc-ui-frame,#rbm-logo{position:absolute;box-sizing:border-box}" +
      "#rbc-home:not(.rbh-show-slots) .rbc-ui-stage>:not(#rbm):not(#rbh-toast){display:none!important}" +
      "#rbc-home.rbh-show-slots #rbm{pointer-events:none}#rbc-home.rbh-show-slots #rbm>:not(h1){display:none}" +
      /* the save screen wears the same header as this menu */
      "#rbc-home.rbh-show-slots :is(.rbh-band,.rbh-title){display:none}" +
      /* save cards start level with the menu panels, clear of the subtitle */
      "#rbc-home.rbh-show-slots #rbh-slots{transform:translateY(" + UI.gp(6) + ")}" +
      "#rbc-home #rbh-heading{left:0!important;top:" + UI.gp(31) + "!important;width:100%;text-align:center;color:" + gold + ";font-size:" + UI.gp(7) + "}" +
      "#rbm-logo{object-fit:contain;image-rendering:pixelated}" +
      "#rbm h1 .rbm-beta{color:#ffd54a}" +
      "#rbm h1,#rbm p{margin:0;text-align:center;font-weight:400}#rbm h1{font-size:" + UI.gp(17) + "}#rbm p{color:" + gold + ";font-size:" + UI.gp(7) + "}" +
      "#rbm p.rbm-note{line-height:1.6}" +
      "#rbm .rbc-ui-btn{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:" + UI.gp(4) + ";padding:0;font-size:" + UI.gp(9) + "}" +
      "#rbm .rbm-wait{opacity:.6;cursor:progress}#rbm .rbm-wait b::after{content:' ...'}" +
      "#rbm .rbc-ui-btn b{font-weight:400}#rbm .rbc-ui-btn small{color:" + gold + ";font-size:" + UI.gp(5.5) + "}" +
      "#rbm.rbm-app-open>:not(#rbm-app){display:none!important}#rbm-app{position:absolute;inset:0;pointer-events:none}#rbm-app>*{pointer-events:auto}" +
      "#rbm a.rbc-ui-btn{text-decoration:none;color:inherit}" +
      "#rbm p.rbm-t{font-size:" + UI.gp(6) + ";line-height:1.6;color:inherit}#rbm p.rbm-gold{color:" + gold + ";font-size:" + UI.gp(7) + "}" +
      "#rbm .rbm-big{gap:" + UI.gp(9) + ";font-size:" + UI.gp(13) + "}#rbm .rbm-small{white-space:nowrap;font-size:" + UI.gp(7.5) + "}";
    document.head.appendChild(css);
    const btns = menu.querySelectorAll("[data-row]");
    let shown;
    (function sync() {
      if (waiting !== null && !menu.offsetParent) forget(); /* the menu was left */
      if (waiting !== null && ready()) {
        const row = waiting;
        forget();
        press(row);
      }
      let saved = false;
      try { const S = window.RBC27Saves; saved = ["dynasty", "career"].some((m) => S.list(m).some((r) => !r.empty)); } catch (_) {}
      if (saved !== shown) {
        shown = saved;
        btns[0].style.display = saved ? "" : "none";
      }
      setTimeout(sync, waiting === null ? 500 : 100);
    })();
  }
  mount();
})();
