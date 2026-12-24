/* Main menu: one list of folders. Each row presses the game's own hidden button. */
(function () {
  const root = document.getElementById("rbc-home") , UI = window.RBC27UI;
  const rows = [["CONTINUE", '#rbh-backups'], ["COACH MODE", '#rbh-play-dynasty'], ["MY CAREER", '#rbh-play-career'], ["EXHIBITION", '#rbh-play-exhibition'], ["HOW TO PLAY", '#rbh-howto'],
    ["SETTINGS", '[data-act="options"]'], ["CREDITS", '#rbh-credits-tile']];
  function mount() {
    const home = document.getElementById("rbc-home");
    if (!home) return requestAnimationFrame(mount);
    const menu = document.createElement("div");
    menu.id = "rbm";
    menu.innerHTML = '<h1 style="' + UI.at(0, 14, 480) + '">RETRO BOWL ULTIMATE</h1><p style="' + UI.at(0, 36, 480) + '">BY JAXSON BUNCH</p>' +
      rows.map(([name], i) => UI.button(name, { attrs: { "data-row": String(i), style: UI.at(130, 54 + i * 26, 220, 21) } })).join("");
    home.querySelector(".rbc-ui-stage").appendChild(menu);
    menu.addEventListener("click", (e) => {
      const b = e.target.closest("[data-row]");
      if (!b) return;
      e.stopPropagation();
      home.querySelector(rows[b.dataset.row][1])?.click();
    });
    const css = document.createElement("style");
    css.textContent = "#rbc-home #rbh-toast{z-index:9;top:" + UI.gp(50) + "!important;bottom:auto!important}#rbm{position:absolute;inset:0}#rbm h1,#rbm p,#rbm .rbc-ui-btn{position:absolute}" +
      "#rbc-home:not(.rbh-show-slots) .rbc-ui-stage>:not(#rbm):not(#rbh-toast){display:none!important}" +
      "#rbc-home.rbh-show-slots #rbm{display:none}" +
      "#rbm h1,#rbm p{margin:0;text-align:center;font-weight:400}#rbm h1{font-size:" + UI.gp(16) + "}#rbm p{color:var(--rbu-gold,#b59b5f);font-size:" + UI.gp(7) + "}" +
      "#rbm .rbc-ui-btn{text-align:left;justify-content:flex-start;padding-left:" + UI.gp(10) + ";font-size:" + UI.gp(9) + "}";
    document.head.appendChild(css);
    const btns = menu.querySelectorAll("[data-row]");
    let shown;
    (function sync() {
      document.querySelectorAll("button").forEach((b) => { if (b.textContent.trim() === "DISCORD") b.style.display = "none"; });
      let saved = false;
      try { const S = window.RBC27Saves; saved = ["dynasty", "career"].some((m) => S.list(m).some((r) => !r.empty)); } catch (_) {}
      if (saved !== shown) {
        shown = saved;
        btns[0].style.display = saved ? "" : "none";
        /* close the gap when Continue is hidden */
        btns.forEach((b, i) => { b.style.top = UI.gp(saved ? 54 + i * 26 : 67 + (i - 1) * 26); });
      }
      setTimeout(sync, 500);
    })();
  }
  mount();
})();
