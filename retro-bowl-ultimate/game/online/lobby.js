/* Online lobby: main menu, matchmaking, ready-up and the final score. */
(function () {
  "use strict";
  const SERVER = "https://rbu-online.tazisadev.workers.dev";
  const override = new URLSearchParams(location.search).get("server");
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  const server = local && /^http:\/\/localhost:\d+$/.test(override || "") ? override : SERVER;

  // Remember game sound outputs, never the microphone. Audio is optional.
  const speakers = window.RBUSpeakers = { nodes: new Set(), mix: null };
  if (window.AudioNode && window.AudioContext && window.AudioDestinationNode) {
    const connect = speakers.connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to instanceof AudioDestinationNode && this.context instanceof AudioContext) {
        speakers.nodes.add(this);
        speakers.mix?.(this);
      }
      return connect.call(this, to, ...rest);
    };
  }

  // Display names. Both sides clean what they type and what they are sent.
  const NAME_KEY = "rbu-online-name";
  // Blocked anywhere in a name, and blocked only as a word of their own.
  const ANYWHERE = ["FUCK", "FUK", "FVCK", "SHIT", "CUNT", "BITCH", "NIGG", "NIGA", "FAGG", "PUSSY", "WHORE", "SLUT",
    "PENIS", "VAGINA", "DILDO", "PORN", "HITLER", "NAZI", "RETARD", "ASSHOLE", "DICKHEAD", "COCKSUCK", "JIZZ"];
  const ALONE = ["ASS", "CUM", "TIT", "TITS", "DICK", "COCK", "FAG", "KKK", "KYS", "RAPE", "RAPIST", "SEX", "ANAL",
    "SPIC", "CHINK", "KIKE", "TWAT", "HOE", "HOMO"];
  const tidy = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9 _-]/g, "").replace(/ +/g, " ").trim().slice(0, 12);
  function rude(name) {
    const plain = tidy(name).replace(/[0134578]/g, (d) => ({ 0: "O", 1: "I", 3: "E", 4: "A", 5: "S", 7: "T", 8: "B" })[d]);
    const joined = plain.replace(/[^A-Z]/g, ""), squeezed = joined.replace(/(.)\1+/g, "$1");
    // Stretched spellings ("FUUUCK") only matter for words without double letters.
    return ANYWHERE.some((w) => joined.includes(w) || (!/(.)\1/.test(w) && squeezed.includes(w))) ||
      [joined, ...plain.split(/[^A-Z]+/)].some((w) => ALONE.includes(w));
  }
  let myName = "";
  try { myName = tidy(localStorage.getItem(NAME_KEY)); } catch (_) {}
  const shownName = (v) => (tidy(v) && !rude(v) ? tidy(v) : "PLAYER");
  window.RBUName = { tidy, rude, mine: () => shownName(myName) };

  // Your own head to head results, kept on this device.
  const LOG_KEY = "rbu-online-log";
  function history() {
    try {
      const rows = JSON.parse(localStorage.getItem(LOG_KEY));
      return Array.isArray(rows) ? rows.filter((r) => r && typeof r === "object") : [];
    } catch (_) { return []; }
  }
  function remember(row) {
    try { localStorage.setItem(LOG_KEY, JSON.stringify([row, ...history()].slice(0, 50))); } catch (_) {}
  }
  function tally() {
    const rows = history(), count = (r) => rows.filter((row) => row.result === r).length;
    return "RECORD  " + count("W") + " - " + count("L") + (count("T") ? " - " + count("T") : "");
  }

  const UI = window.RBC27UI;
  const { at, gp, esc } = UI;
  const text = (y, body, size = 8) => '<div style="' + at(0, y, 480) + ';font-size:' + gp(size) + '">' + esc(body) + "</div>";
  const button = (label, x, y, width, act, disabled) => UI.button(esc(label), {
    cls: disabled ? "rbc-ui-off" : "",
    attrs: { "data-act": act, style: at(x, y, width, 32), ...(disabled ? { disabled: "" } : {}) },
  });
  const back = (act) => button("BACK", 14, 224, 76, act);
  const cancel = () => button("CANCEL", 185, 196, 110, "home");
  let panel, stage, session, pickerAction, statusCheck;
  function show(title, body) {
    statusCheck?.abort();
    stage.innerHTML = UI.header(title) + body;
    panel.style.display = "flex";
  }
  // Career, Coach Mode and the auto-updater stand aside while this is true.
  // It covers the lobby and both sides of a match, not just the host's game.
  window.RBC27Online = { get busy() { return !!session; } };
  // queued is set while Quick Match is looking for someone.
  const waiting = (message, queued) => {
    show("HEAD TO HEAD", text(queued ? 80 : 113, message) + (queued ?
      '<div data-live="elapsed" style="' + at(0, 108, 480) + ';font-size:' + gp(16) + '"></div>' +
      '<div data-live="online" class="rbc-ui-gold" style="' + at(0, 144, 480) + ';font-size:' + gp(8) + '"></div>' +
      '<div data-live="wait" style="' + at(0, 164, 480) + ';font-size:' + gp(7) + '"></div>' : "") + cancel());
    if (queued) paint();
  };

  // How many people have online open right now, and how long matches take.
  const me = Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => (n % 36).toString(36)).join("");
  let live = null, asked = 0, queuedAt = 0;
  async function beat() {
    asked = Date.now();
    try {
      const response = await fetch(server + "/presence?id=" + me, { method: "POST", signal: AbortSignal.timeout?.(8000) });
      const body = response.ok ? await response.json() : null;
      live = Number.isFinite(body?.online) ? body : null;
    } catch (_) { live = null; }
    paint();
  }
  const clock = (s) => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  function paint() {
    const set = (name, value) => {
      const el = stage?.querySelector('[data-live="' + name + '"]');
      if (el && el.textContent !== value) el.textContent = value;
    };
    set("online", !live ? "" : live.online + (live.online === 1 ? " PLAYER ONLINE" : " PLAYERS ONLINE"));
    set("elapsed", queuedAt ? clock(Math.floor((Date.now() - queuedAt) / 1000)) : "");
    set("wait", !live ? "" : live.online < 2 ? "NO ONE ELSE IS ON RIGHT NOW. TRY A FRIEND CODE." :
      live.wait == null ? "EXPECTED WAIT: NOT ENOUGH MATCHES YET" :
      "EXPECTED WAIT: ABOUT " + (live.wait < 60 ? Math.max(5, Math.round(live.wait / 5) * 5) + " SEC" :
        Math.round(live.wait / 60) + " MIN"));
  }
  setInterval(() => {
    if (!session && panel?.style.display !== "flex") return;
    if (Date.now() - asked >= 15000) beat();
    else paint();
  }, 1000);

  function record(page = 0) {
    const rows = history(), pages = Math.max(1, Math.ceil(rows.length / 4));
    page = Math.min(Math.max(0, page), pages - 1);
    const line = (row, i) => '<div class="rbc-ui-frame" style="' + at(30, 62 + 38 * i, 420, 34) + '">' +
      '<div style="position:absolute;' + at(6, 10, 34) + ';font-size:' + gp(11) + '">' + esc(row.result || "-") + '</div>' +
      '<div style="position:absolute;text-align:left;' + at(46, 5, 292) + ';font-size:' + gp(7) + '">VS ' + esc(shownName(row.opponent)) +
      '</div><div style="position:absolute;text-align:left;white-space:nowrap;overflow:hidden;' + at(46, 19, 292) +
      ';font-size:' + gp(6) + '">' + esc(String(row.teams || "") + (row.note ? "  /  " + row.note : "")) + '</div>' +
      '<div style="position:absolute;' + at(342, 11, 72) + ';font-size:' + gp(9) + '">' + esc(row.score || "-") + '</div></div>';
    show("YOUR GAMES", text(42, tally()) +
      (rows.length ? rows.slice(page * 4, page * 4 + 4).map(line).join("") : text(125, "NO ONLINE GAMES PLAYED YET.")) +
      back("home") + (page ? button("NEWER", 165, 224, 100, "log-" + (page - 1)) : "") +
      (page < pages - 1 ? button("OLDER", 275, 224, 100, "log-" + (page + 1)) : ""));
  }

  function leave() {
    statusCheck?.abort();
    if (pickerAction) RBC27TeamPicker.close();
    pickerAction = null;
    const old = session;
    session = null;
    queuedAt = 0;
    if (!old) return;
    clearTimeout(old.timer);
    old.cancel.abort();
    old.link?.close();
    old.picture?.stopDrawing();
    old.video?.remove();
    RBUMatch.stop();
  }

  function home(message) {
    leave();
    if (!window.RTCPeerConnection || !HTMLCanvasElement.prototype.captureStream || !window.PointerEvent)
      return show("HEAD TO HEAD", text(105, "THIS BROWSER CANNOT PLAY ONLINE.") + back("close"));
    show("HEAD TO HEAD", text(38, message || "PLAY A FRIEND OR FIND AN OPPONENT.", 7) +
      '<div class="rbc-ui-gold" style="' + at(60, 64, 100) + ';text-align:right;font-size:' + gp(8) + '">NAME</div>' +
      '<div class="rbc-ui-fields" style="inset:0;pointer-events:none"><input type="text" id="rbo-name" aria-label="Display name" ' +
      'maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" placeholder="PLAYER" ' +
      'style="position:absolute;pointer-events:auto;text-align:center;text-transform:uppercase;font-family:inherit;font-size:' + gp(10) + ';' +
      at(170, 54, 180, 28) + '"></div>' +
      button("QUICK MATCH", 130, 94, 220, "quick") + button("HOST A GAME", 130, 134, 220, "host") +
      button("JOIN BY CODE", 130, 174, 220, "join") + back("close") + button("MY GAMES", 366, 224, 100, "log-0") +
      '<div data-live="online" class="rbc-ui-gold" style="' + at(130, 212, 220) + ';font-size:' + gp(7) + '"></div>');
    beat();
    const field = stage.querySelector("#rbo-name");
    field.value = myName;
    field.addEventListener("input", () => {
      myName = tidy(field.value);
      try { localStorage.setItem(NAME_KEY, rude(myName) ? "" : myName); } catch (_) {}
    });
    field.addEventListener("keydown", (e) => { if (e.key === "Enter") field.blur(); });
    const check = statusCheck = new AbortController();
    RBUNet.up(server, check.signal).then((status) => {
      if (check.signal.aborted) return;
      if (!status) show("HEAD TO HEAD", text(86, "ONLINE IS DOWN RIGHT NOW.") +
        button("TRY AGAIN", 165, 138, 150, "home") + back("close") + button("MY GAMES", 366, 224, 100, "log-0"));
      else if (!status.quickMatch) stage.querySelector('[data-act="quick"]')?.remove();
    });
  }

  function joinForm() {
    show("JOIN BY CODE", text(64, "ENTER THE 4 LETTER CODE") +
      '<form class="rbc-ui-fields" style="inset:0">' +
      '<input type="text" id="rbo-code" aria-label="Game code" maxlength="4" autocomplete="off" autocapitalize="characters" ' +
      'spellcheck="false" enterkeyhint="go" style="position:absolute;text-align:center;text-transform:uppercase;font-size:' +
      gp(20) + ';' + at(165, 87, 150, 42) + '">' +
      '<button type="submit" class="rbc-ui-btn" style="position:absolute;' + at(180, 153, 120, 32) + '">JOIN</button></form>' +
      '<div role="status" style="' + at(0, 198, 480) + '"></div>' + back("home"));
    const input = stage.querySelector("input");
    input.addEventListener("input", () => { input.value = input.value.toUpperCase().replace(/[^A-Z]/g, ""); });
    stage.querySelector("form").onsubmit = (e) => {
      e.preventDefault();
      if (!/^[A-Z]{4}$/.test(input.value)) {
        stage.querySelector('[role="status"]').textContent = "CODES ARE 4 LETTERS";
        return input.focus();
      }
      connect("join", input.value);
    };
    input.focus();
  }

  function failure(game, why) {
    if (session !== game || game.ended) return;
    home(String(why?.message || why || "Could not connect").toUpperCase().slice(0, 48));
  }

  function result(game, winner, reason, score) {
    if (session !== game || game.ended) return;
    game.ended = true;
    clearTimeout(game.timer);
    // Leave time for the reliable final-score message before closing the peer.
    game.timer = setTimeout(() => game.link.close(), 1500);
    game.picture?.stopDrawing();
    game.video?.remove();
    RBUMatch.stop();
    const side = game.link.hosting ? 0 : 1;
    if (game.playing) {
      const mine = Number(score?.[side]), theirs = Number(score?.[1 - side]);
      const names = [side, 1 - side].map((i) => String(game.data.teams[game.picks[i]].name).toUpperCase());
      // A dropped connection has no winner, so it stays off the win-loss count.
      remember({
        result: winner == null ? (reason === "FINAL" ? "T" : "-") : winner === side ? "W" : "L",
        opponent: game.link.opponent, teams: names.join(" VS "),
        score: Number.isFinite(mine) && Number.isFinite(theirs) ? mine + " - " + theirs : "-",
        note: reason === "FINAL" ? "" : winner == null ? "NO RESULT" : winner === side ? "THEY QUIT" : "YOU QUIT",
        at: Date.now(),
      });
    }
    const title = winner == null ? (reason === "FINAL" ? "TIE GAME" : "GAME ENDED") : winner === side ? "YOU WIN" : "YOU LOSE";
    const rows = game.picks.map((uid, i) => {
      const name = game.data.teams[uid].name.toUpperCase();
      return '<div class="rbc-ui-frame" style="' + at(55, 78 + 54 * i, 370, 44) + '">' +
        '<div style="position:absolute;text-align:left;' + at(12, 17, 290) + ';font-size:' + gp(Math.min(10, 278 / name.length)) +
        '">' + esc(name) + '</div><div style="position:absolute;' + at(300, 13, 62) + ';font-size:' + gp(16) + '">' +
        esc(score?.[i] ?? "-") + '</div></div>';
    });
    const who = reason.replace(/PLAYER ([12]) QUIT/, (_, n) => (game.names?.[n - 1] || "PLAYER") + " QUIT");
    show(title, text(46, game.link.opponent && !who.includes(" QUIT") ? who + " - VS " + game.link.opponent : who) + rows.join("") +
      button("ONLINE", 85, 207, 145, "home") + button("MAIN MENU", 250, 207, 145, "close"));
  }

  async function begin(game, picks, minutes) {
    pickerAction = null;
    game.picks = picks;
    const { link, cancel } = game;
    waiting("LOADING MATCH...");
    game.timer = setTimeout(() => failure(game, "Match could not start"), 35000);
    const live = () => {
      if (session !== game || game.ended) return;
      clearTimeout(game.timer);
      game.playing = true;
      panel.style.display = "none";
      stage.replaceChildren();
    };
    const finish = (...args) => result(game, ...args);
    try {
      if (link.hosting) {
        await RBUMatch.host(link, picks, game.picture, cancel.signal, live, finish, minutes);
      } else {
        const video = game.video = document.createElement("video");
        video.id = "rbo-video";
        video.playsInline = true;
        video.srcObject = link.stream;
        document.body.appendChild(video);
        RBUMatch.guest(link, video, live, finish);
        try { await video.play(); }
        catch (_) {
          if (cancel.signal.aborted) return;
          video.muted = true;
          await video.play();
          video.addEventListener("pointerdown", () => { video.muted = false; }, { once: true });
        }
      }
    } catch (e) {
      if (!cancel.signal.aborted) {
        console.warn("[Online] Match setup failed", e);
        failure(game, "Could not start this match");
      }
    }
  }

  async function connect(mode, code) {
    leave();
    const game = session = { cancel: new AbortController() };
    const { signal } = game.cancel;
    waiting("CONNECTING...");
    try {
      game.data = await RBUTeams.load();
      if (signal.aborted) return;
      const picture = () => (game.picture = RBUMatch.picture());
      const link = game.link = await (mode === "join" ? RBUNet.join(server, code, picture, signal) :
        RBUNet[mode](server, picture, signal));
      if (signal.aborted) return link.close();
      if (mode === "host") {
        show("HOST A GAME", text(68, "TELL YOUR FRIEND THIS CODE") +
          '<div id="rbo-room" style="' + at(0, 96, 480) + ';font-size:' + gp(32) + '">' + esc(link.code) + '</div>' +
          text(155, "WAITING FOR THEM TO JOIN...") + cancel());
      } else if (link.creator) {
        queuedAt = Date.now();
        waiting("LOOKING FOR AN OPPONENT...", true);
        beat();
      }
      link.onpaired = () => {
        queuedAt = 0;
        if (!signal.aborted) waiting("CONNECTING TO YOUR OPPONENT...");
      };
      link.onclose = (why) => {
        if (game.playing) result(game, null, why.toUpperCase(), RBUMatch.score());
        else failure(game, why);
      };
      await link.ready;
      if (signal.aborted) return;
      // Same name on both sides: P1 keeps it and P2 gets "(1)".
      const mine = RBUName.mine(), theirs = shownName(link.theirName);
      const names = game.names = link.hosting ? [mine, theirs] : [theirs, mine];
      if (names[0] === names[1]) names[1] += " (1)";
      link.opponent = names[link.hosting ? 1 : 0];
      pickerAction = RBUTeams.open(link, game.data, stage, button, (picks, minutes) => begin(game, picks, minutes), names);
    } catch (e) { failure(game, e); }
  }

  function mount() {
    const menu = document.getElementById("rbm");
    if (!menu) return requestAnimationFrame(mount);
    panel = document.createElement("div");
    panel.id = "rbo";
    panel.className = "rbc-ui-screen";
    stage = document.createElement("div");
    stage.className = "rbc-ui-stage";
    panel.appendChild(stage);
    const css = document.createElement("style");
    css.textContent = "#rbo{--rbc-ui-fill:var(--rbu-fill,#392751);z-index:2147483010;text-align:center}" +
      "#rbo-video{position:fixed;inset:0;width:100%;height:100%;object-fit:contain;background:#000;z-index:2147481000;touch-action:none}";
    document.head.appendChild(css);
    document.body.appendChild(panel);
    // GameMaker prevents the window's default key actions. Let the room
    // field handle typing, deletion and Enter through the browser instead.
    for (const type of ["keydown", "keypress", "keyup"])
      panel.addEventListener(type, (event) => event.stopPropagation());
    panel.addEventListener("click", (e) => {
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (!act) return;
      e.stopPropagation();
      if (act === "close") {
        leave();
        panel.style.display = "none";
        RBC27Home.open();
      } else if (act === "home") home();
      else if ((act === "join" || act === "quick" || act === "host") && rude(myName)) {
        myName = "";
        home("PICK A DIFFERENT NAME.");
      } else if (act === "join") joinForm();
      else if (act === "quick" || act === "host") connect(act);
      else if (/^log-\d+$/.test(act)) record(Number(act.slice(4)));
      else pickerAction?.(act);
    });
    const app = menu.querySelector('[data-app="open"]');
    if (!app) menu.querySelector('[data-row="3"]').style.width = gp(147);
    menu.insertAdjacentHTML("beforeend", UI.button("<b>ONLINE</b>",
      { cls: "rbm-small", attrs: { "data-online": "1", style: "position:absolute;" + at(app ? 267 : 319, 172, app ? 96 : 147, 40) } }));
    menu.querySelector("[data-online]").addEventListener("click", (e) => {
      e.stopPropagation();
      RBC27Home.close();
      if (!window.RBUNet || !window.RBUMatch || !window.RBURemote || !window.RBUTeams)
        return show("HEAD TO HEAD", text(100, "RELOAD THE GAME TO PLAY ONLINE.") + back("close"));
      home();
    });
  }
  mount();
})();
