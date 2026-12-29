/* Online lobby: the main menu button, quick match, hosting and joining. */
(function () {
  "use strict";
  const SERVER = "https://rbu-online.tazisadev.workers.dev";
  const override = new URLSearchParams(location.search).get("server");
  // Only a local server may replace ours, so a shared link cannot redirect players.
  const server = /^http:\/\/localhost:\d+$/.test(override || "") ? override : SERVER;
  // Note what plays through the speakers, so a host can send the same sound to
  // their friend. This has to be in place before the game makes any.
  const speakers = window.RBUSpeakers = { nodes: [], mix: null };
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to instanceof AudioDestinationNode && this.context instanceof AudioContext) {
      speakers.nodes.push(this);
      speakers.mix?.(this);
    }
    return connect.call(this, to, ...rest);
  };
  speakers.connect = connect;
  const UI = window.RBC27UI;
  const load = (name) => new Promise((done, fail) => {
    const s = document.createElement("script");
    s.src = "online/" + name; s.onload = done; s.onerror = fail;
    document.head.appendChild(s);
  });
  let link = null, panel = null, picture = null;

  const text = (y, body, size) => '<p style="position:absolute;margin:0;text-align:center;' + UI.at(0, y, 480) +
    ";font-size:" + UI.gp(size || 7) + '">' + body + "</p>";
  const button = (label, x, y, w, act) =>
    UI.button("<b>" + label + "</b>", { attrs: { "data-act": act, style: "position:absolute;" + UI.at(x, y, w, 32) } });
  function show(body) {
    panel.innerHTML = text(20, "ONLINE", 13) + body;
    panel.parentNode.classList.add("rbo-open");
  }
  const menuButtons = () => button("QUICK MATCH", 130, 90, 220, "quick") + button("HOST A GAME", 130, 132, 220, "host") +
    button("JOIN BY CODE", 130, 174, 220, "join") + button("BACK", 14, 224, 70, "close");
  function home(message) {
    show(text(60, message || "PLAY A FRIEND OR FIND AN OPPONENT.") + menuButtons());
    // Say so up front if the server cannot be reached.
    RBUNet.up(server).then((status) => {
      const quickButton = panel.querySelector('[data-act="quick"]');
      // A server that has not updated yet cannot match strangers.
      if (status && !status.quickMatch) quickButton?.remove();
      if (status || link || !quickButton) return;
      show(text(90, "ONLINE IS DOWN RIGHT NOW. TRY AGAIN LATER.") +
        button("TRY AGAIN", 165, 140, 150, "home") + button("BACK", 14, 224, 70, "close"));
    });
  }
  function leave() {
    const old = link;
    link = null;
    window.RBUMatch?.stop();
    picture?.stopDrawing();
    picture = null;
    old?.close();
  }
  function fail(error) { leave(); home(String(error.message || error).toUpperCase()); }

  const connecting = () => show(text(100, "CONNECTING...") + button("CANCEL", 190, 190, 100, "home"));
  // Once the two are connected: the host runs the game, the guest watches it.
  async function play(mine) {
    mine.onclose = (why) => { if (link === mine) fail(why); };
    await mine.ready;
    if (link !== mine) return;
    if (mine.hosting) {
      RBUMatch.host(mine);
      return show(text(70, "OPPONENT IN. YOU ARE P1, THEY ARE P2.") +
        text(100, "PICK TEAMS IN EXHIBITION AND PLAY.") + button("PICK TEAMS", 165, 150, 150, "play"));
    }
    show('<video autoplay playsinline style="position:fixed;left:0;top:0;width:100vw;height:100%;object-fit:contain;background:#000"></video>' +
      UI.button("<b>LEAVE</b>", { cls: "rbm-small", attrs: { "data-act": "home", style: "position:absolute;" + UI.at(2, 88, 52, 22) } }));
    const video = panel.querySelector("video");
    video.srcObject = mine.stream;
    // Some browsers only allow sound after a touch on the page.
    video.play().catch(() => {
      video.muted = true; video.play();
      window.addEventListener("pointerdown", () => { video.muted = false; video.play().catch(() => {}); }, { once: true, capture: true });
    });
    RBUMatch.guest(mine, video);
  }
  // Only the side picked to run the game ever calls this.
  const makePicture = () => (picture = RBUMatch.picture());
  async function host() {
    connecting();
    const mine = link = await RBUNet.host(server, makePicture);
    show(text(70, "TELL YOUR FRIEND THIS CODE") + text(100, mine.code, 30) +
      text(160, "WAITING FOR THEM TO JOIN...") + button("CANCEL", 190, 190, 100, "home"));
    await play(mine);
  }
  function joinForm() {
    show(text(70, "TYPE THE 4 LETTER CODE") +
      '<input id="rbo-code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" style="position:absolute;box-sizing:border-box;' +
      "text-align:center;text-transform:uppercase;font:inherit;color:inherit;background:transparent;border:" + UI.gp(2) + " solid;font-size:" + UI.gp(20) + ";" + UI.at(170, 92, 140, 40) + '">' +
      button("JOIN", 180, 150, 120, "go") + button("BACK", 14, 224, 70, "home"));
    panel.querySelector("#rbo-code").focus();
  }
  async function join() {
    const code = panel.querySelector("#rbo-code").value;
    connecting();
    const mine = link = await RBUNet.join(server, code, makePicture);
    await play(mine);
  }
  async function quick() {
    connecting();
    const mine = link = await RBUNet.quick(server, makePicture);
    if (mine.creator) show(text(100, "LOOKING FOR AN OPPONENT...") + button("CANCEL", 190, 190, 100, "home"));
    await play(mine);
  }

  const actions = {
    quick, host, join: joinForm, go: join,
    home() { leave(); home(); },
    close() { panel.parentNode.classList.remove("rbo-open"); },
    play() { actions.close(); document.querySelector("#rbh-play-exhibition")?.click(); },
  };

  async function mount() {
    const menu = document.getElementById("rbm");
    if (!menu) return requestAnimationFrame(mount);
    await load("net.js");
    await load("remote.js");
    await load("match.js");
    panel = document.createElement("div");
    panel.id = "rbo";
    const css = document.createElement("style");
    css.textContent = "#rbo{display:none;position:absolute;inset:0}#rbm.rbo-open>#rbo{display:block}#rbm.rbo-open>:not(#rbo){display:none!important}";
    document.head.appendChild(css);
    menu.appendChild(panel);
    panel.addEventListener("click", (e) => {
      const act = e.target.closest("[data-act]")?.dataset.act;
      e.stopPropagation();
      if (act) Promise.resolve(actions[act]()).catch(fail);
    });
    // Middle of the Exhibition row. The apps have no Get the App, so there the
    // two buttons share the row.
    const app = menu.querySelector('[data-app="open"]');
    if (!app) menu.querySelector('[data-row="3"]').style.width = UI.gp(147);
    // Closed to players until it is solid. ?online=test opens it for testing.
    const open = new URLSearchParams(location.search).get("online") === "test";
    menu.insertAdjacentHTML("beforeend", UI.button(open ? "<b>ONLINE</b>" : "<b>ONLINE</b><small>COMING SOON</small>",
      { cls: "rbm-small", attrs: { "data-online": "1", style: "position:absolute;" + UI.at(app ? 267 : 319, 172, app ? 96 : 147, 40) } }));
    menu.querySelector("[data-online]").addEventListener("click", (e) => { e.stopPropagation(); if (open) home(); });
  }
  mount();
})();
