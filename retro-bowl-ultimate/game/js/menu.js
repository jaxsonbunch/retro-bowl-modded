/* Main menu: the logo panel and a grid of folders. Each one presses the game's own hidden button. */
(function () {
  const UI = window.RBC27UI;
  /* name, game button, caption, full layout [x, y, w, h] */
  const rows = [
    ["CONTINUE", "#rbh-backups", "YOUR SAVES", [164, 172, 147, 40]],
    ["COACH MODE", "#rbh-play-dynasty", "HIGH SCHOOL, COLLEGE OR NFL", [164, 52, 147, 112]],
    ["MY CAREER", "#rbh-play-career", "HIGH SCHOOL TO THE PROS", [319, 52, 147, 112]],
    ["EXHIBITION", "#rbh-play-exhibition", "PICK TWO TEAMS AND PLAY", [319, 172, 147, 40]],
    ["HOW TO PLAY", '#rbh-howto', "", [164, 220, 95, 34]],
    ["SETTINGS", '[data-act="options"]', "", [267, 220, 96, 34]],
    ["CREDITS", "#rbh-credits-tile", "", [371, 220, 95, 34]]
  ];
  const place = (box) => UI.at(box[0], box[1], box[2], box[3]);
  function mount() {
    const home = document.getElementById("rbc-home");
    if (!home) return requestAnimationFrame(mount);
    const menu = document.createElement("div");
    menu.id = "rbm";
    menu.innerHTML = '<h1 style="' + UI.at(0, 10, 480) + '">RETRO BOWL ULTIMATE</h1><p style="' + UI.at(0, 31, 480) + '">BY JAXSON BUNCH</p>' +
      '<div class="rbc-ui-frame" style="' + UI.at(14, 52, 140, 202) + '"><div class="rbc-ui-ft"><span>TAZ NETWORK</span></div></div>' +
      '<img id="rbm-logo" src="icons/menu-logo.png" alt="" style="' + UI.at(24, 72, 120, 120) + '">' +
      '<p class="rbm-note" style="' + UI.at(14, 214, 140) + '">ORIGINAL MOD<br>BY TFM</p>' +
      rows.map(([name, , caption, box], i) => UI.button("<b>" + name + "</b>" + (caption ? "<small>" + caption + "</small>" : ""),
        { cls: box[3] > 60 ? "rbm-big" : box[3] < 36 ? "rbm-small" : "", attrs: { "data-row": String(i), style: place(box) } })).join("");
    home.querySelector(".rbc-ui-stage").appendChild(menu);
    menu.addEventListener("click", (e) => {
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
      "#rbm h1,#rbm p{margin:0;text-align:center;font-weight:400}#rbm h1{font-size:" + UI.gp(17) + "}#rbm p{color:" + gold + ";font-size:" + UI.gp(7) + "}" +
      "#rbm p.rbm-note{line-height:1.6}" +
      "#rbm .rbc-ui-btn{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:" + UI.gp(4) + ";padding:0;font-size:" + UI.gp(9) + "}" +
      "#rbm .rbm-wait{opacity:.6;cursor:progress}#rbm .rbm-wait b::after{content:' ...'}" +
      "#rbm .rbc-ui-btn b{font-weight:400}#rbm .rbc-ui-btn small{color:" + gold + ";font-size:" + UI.gp(5.5) + "}" +
      "#rbm .rbm-big{gap:" + UI.gp(9) + ";font-size:" + UI.gp(13) + "}#rbm .rbm-small{white-space:nowrap;font-size:" + UI.gp(7.5) + "}";
    document.head.appendChild(css);
    const btns = menu.querySelectorAll("[data-row]");
    let shown;
    (function sync() {
      if (waiting !== null && ready()) {
        const row = waiting;
        waiting = null;
        menu.querySelector(".rbm-wait")?.classList.remove("rbm-wait");
        press(row);
      }
      let saved = false;
      try { const S = window.RBC27Saves; saved = ["dynasty", "career"].some((m) => S.list(m).some((r) => !r.empty)); } catch (_) {}
      if (saved !== shown) {
        shown = saved;
        btns[0].style.display = saved ? "" : "none";
        /* Exhibition takes the whole row while there is nothing to continue */
        btns[3].style.left = UI.gp(saved ? 319 : 164);
        btns[3].style.width = UI.gp(saved ? 147 : 302);
      }
      setTimeout(sync, waiting === null ? 500 : 100);
    })();
  }
  mount();
})();
