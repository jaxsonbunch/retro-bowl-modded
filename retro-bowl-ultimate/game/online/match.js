/* Online head-to-head. The host's game is the only one running: the host is P1,
   the friend is P2. Whoever has the ball plays offense with the game's own
   touch controls, and the other steers one defender live. */
(function (root) {
  "use strict";
  const UI = root.RBC27UI;
  let link = null, hosting = false, role = "menu", pad = null, frame = 0, sent = 0;
  const stick = { x: 0, y: 0 };           // the defense, whoever it is
  let wantSwitch = false, defender = null;
  const defenders = new Set();

  const canvas = () => document.getElementById("canvas") || document.querySelector("canvas");
  const controller = () => root.RBC27.controller();
  const twoHumans = () => Number(root.RBC27.master()?.gmlplayerteamindex) === -1;
  const inMatch = () => !!(root.global.gmlexhibition && twoHumans() && controller()?.gmlpossession !== undefined &&
    root.instance_exists(controller().id));

  // The pause menu belongs to the host, whoever has the ball.
  const paused = () => {
    const m = root.RBC27.master();
    try { return !!(m && root.gml_Script_s_is_paused_or_just_unpaused(m, m)); } catch (_) { return false; }
  };

  // ---- On-screen defense controls -------------------------------------------
  const CSS = ".rbo-pad{position:fixed;z-index:2147483000;touch-action:none;user-select:none;-webkit-user-select:none;" +
    "border:3px solid #fff;box-sizing:border-box;background:rgba(15,12,30,.55);color:#fff;" +
    "font-family:var(--rbo-font,monospace);text-transform:uppercase}" +
    ".rbo-stick{left:4vw;bottom:24vh;width:26vh;height:26vh;border-radius:50%}" +
    ".rbo-knob{position:absolute;left:32%;top:32%;width:36%;height:36%;border-radius:50%;background:#fff;pointer-events:none}" +
    ".rbo-switch{right:4vw;bottom:28vh;width:18vh;height:18vh;border-radius:50%;font-size:2.6vh;display:flex;align-items:center;justify-content:center}" +
    ".rbo-hint{right:1vw;top:1vh;padding:6px 10px;font-size:1.9vh;pointer-events:none;white-space:nowrap}" +
    ".rbo-paused .rbo-stick,.rbo-paused .rbo-switch,.rbo-paused .rbo-hint{display:none}" +
    ".rbo-pause{left:1vw;top:42vh;padding:1.6vh 2.4vh;font-size:2.6vh}" +
    ".rbo-pad.rbo-screen{display:flex;left:0;top:0;right:0;bottom:0;border:0;z-index:2147483005;background:#05326e;--rbc-ui-fill:#05326e}" +
    ".rbo-quit{left:1vw;top:33vh;padding:1.6vh 2.4vh;font-size:2.6vh}" +
    ".rbo-note{left:50%;top:1vh;transform:translateX(-50%);padding:6px 12px;font-size:2.6vh;pointer-events:none;white-space:nowrap}";
  function el(cls, html) {
    const d = document.createElement("div");
    d.className = "rbo-pad " + cls;
    d.innerHTML = html || "";
    // Touches on the controls must never reach the game underneath.
    for (const t of ["pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend", "click"])
      d.addEventListener(t, (e) => { e.stopPropagation(); if (e.cancelable) e.preventDefault(); });
    // Same lettering as the game's own buttons.
    const text = document.querySelector(".rbc-ui-btn b") || document.querySelector(".rbc-ui-btn");
    if (text) d.style.setProperty("--rbo-font", getComputedStyle(text).fontFamily);
    document.body.appendChild(d);
    return d;
  }
  // A finger gets a joystick. A computer uses the keyboard.
  const finger = () => !!root.matchMedia?.("(pointer: coarse)").matches;
  const MOVES = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0],
    KeyD: [1, 0], ArrowRight: [1, 0] };
  function keys(onStick, onSwitch) {
    const held = new Set();
    const hint = el("rbo-hint", "WASD MOVE - CLICK PICK - SPACE SWITCH");
    const key = (e) => {
      const down = e.type === "keydown";
      if (e.code !== "Space" && !MOVES[e.code]) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      if (e.code === "Space") return void (down && !e.repeat && onSwitch());
      held[down ? "add" : "delete"](e.code);
      let x = 0, y = 0;
      for (const code of held) { x += MOVES[code][0]; y += MOVES[code][1]; }
      const m = Math.hypot(x, y) || 1;
      onStick(x / m, y / m);
    };
    const drop = () => { held.clear(); onStick(0, 0); };
    root.addEventListener("keydown", key, true);
    root.addEventListener("keyup", key, true);
    root.addEventListener("blur", drop);
    return { remove() {
      root.removeEventListener("keydown", key, true);
      root.removeEventListener("keyup", key, true);
      root.removeEventListener("blur", drop);
      hint.remove();
      onStick(0, 0);
    } };
  }
  function controls(onStick, onSwitch) {
    if (!finger()) return keys(onStick, onSwitch);
    const base = el("rbo-stick", '<div class="rbo-knob"></div>'), button = el("rbo-switch", "SWITCH");
    const knob = base.firstChild;
    let id = null;
    const move = (e) => {
      if (e.pointerId !== id) return;
      const box = base.getBoundingClientRect(), r = box.width / 2;
      let x = (e.clientX - box.left - r) / r, y = (e.clientY - box.top - r) / r;
      const m = Math.hypot(x, y);
      if (m > 1) { x /= m; y /= m; }
      knob.style.transform = "translate(" + x * 90 + "%," + y * 90 + "%)";
      onStick(x, y);
    };
    const up = (e) => { if (e.pointerId !== id) return; id = null; knob.style.transform = ""; onStick(0, 0); };
    base.addEventListener("pointerdown", (e) => { id = e.pointerId; base.setPointerCapture?.(id); move(e); });
    base.addEventListener("pointermove", move);
    base.addEventListener("pointerup", up);
    base.addEventListener("pointercancel", up);
    button.addEventListener("pointerdown", onSwitch);
    return { remove() { base.remove(); button.remove(); onStick(0, 0); } };
  }
  let note = null;
  function say(words) {
    if (!words) { note?.remove(); note = null; return; }
    if (!note) note = el("rbo-note");
    if (note.textContent !== words) note.textContent = words;
  }

  // ---- Play art: only the side with the ball may see it ----------------------
  const DOT = 0x01000051;             // the throw arc's sprite
  let art = [], shown_art = [], artAt = 0, artSent = "[]", layer = null;
  // Positions are kept as parts of the picture, so both screens can use them.
  function spot(x, y) {
    const cam = root.camera_get_active();
    return [+((x - root.camera_get_view_x(cam)) / root.camera_get_view_width(cam)).toFixed(4),
      +((y - root.camera_get_view_y(cam)) / root.camera_get_view_height(cam)).toFixed(4)];
  }
  const wide = (v) => +(v / root.camera_get_view_width(root.camera_get_active())).toFixed(4);
  const secret = () => !!(link && hosting && inMatch());
  // The one screen both see never gets the routes or the arc. They are noted
  // here instead and drawn only for whoever has the ball.
  // Notes are ["l",x1,y1,x2,y2,width,colour,alpha], ["d",x,y,radius,colour,alpha]
  // and ["a",x,y,size,colour,alpha,angle] for an arrowhead.
  function hookArt() {
    const route = root.gml_Script_s_draw_my_route, sprite = root.draw_sprite_ext;
    root.gml_Script_s_draw_my_route = function (...args) {
      if (!secret()) return route.apply(this, args);
      const real = [root.draw_set_colour, root.draw_set_alpha, root.draw_line_width, root.draw_circle, root.draw_sprite_ext];
      let colour = 0, alpha = 1;
      root.draw_set_colour = (c) => { colour = Number(c); real[0](c); };
      root.draw_set_alpha = (v) => { alpha = +Number(v).toFixed(2); real[1](v); };
      root.draw_line_width = (x1, y1, x2, y2, w) => art.push(["l", ...spot(x1, y1), ...spot(x2, y2), wide(w), colour, alpha]);
      root.draw_circle = (x, y, r) => art.push(["d", ...spot(x, y), wide(r), colour, alpha]);
      root.draw_sprite_ext = (inst, image, index, x, y, sx, sy, angle, c, v) =>
        art.push(["a", ...spot(x, y), wide(12), Number(c), +Number(v).toFixed(2), Math.round(angle)]);
      try { return route.apply(this, args); }
      finally {
        [root.draw_set_colour, root.draw_set_alpha, root.draw_line_width, root.draw_circle, root.draw_sprite_ext] = real;
      }
    };
    let dot = null;
    root.draw_sprite_ext = function (inst, image, index, x, y) {
      if (link && hosting && String(image) === (dot ??= String(root.YYASSET_REF(DOT))) && secret())
        return void art.push(["d", ...spot(x, y), wide(2), 16777215, 1]);
      return sprite.apply(this, arguments);
    };
  }
  // The game stores colours as blue, green, red.
  const css = (c) => "rgb(" + (c & 255) + "," + ((c >> 8) & 255) + "," + ((c >> 16) & 255) + ")";
  function drawArt(items, box) {
    if (!items.length || !box) { layer?.remove(); layer = null; return; }
    if (!layer) {
      layer = document.createElement("canvas");
      layer.id = "rbo-art";
      layer.style.cssText = "position:fixed;z-index:2147482000;pointer-events:none";
      document.body.appendChild(layer);
    }
    const w = Math.round(box.width), h = Math.round(box.height);
    if (layer.width !== w || layer.height !== h) { layer.width = w; layer.height = h; }
    Object.assign(layer.style, { left: box.left + "px", top: box.top + "px", width: w + "px", height: h + "px" });
    const ctx = layer.getContext("2d");
    ctx.clearRect(0, 0, w, h);
    for (const [kind, ...n] of items) {
      ctx.beginPath();
      if (kind === "l") {
        ctx.globalAlpha = n[6]; ctx.strokeStyle = css(n[5]); ctx.lineWidth = n[4] * w;
        ctx.moveTo(n[0] * w, n[1] * h); ctx.lineTo(n[2] * w, n[3] * h); ctx.stroke();
      } else {
        const x = n[0] * w, y = n[1] * h, r = n[2] * w;
        ctx.globalAlpha = n[4]; ctx.fillStyle = css(n[3]);
        if (kind === "d") ctx.arc(x, y, r, 0, Math.PI * 2);
        else {
          const t = -n[5] * Math.PI / 180;
          for (const turn of [0, 2.4, -2.4]) ctx.lineTo(x + Math.cos(t + turn) * r, y + Math.sin(t + turn) * r);
        }
        ctx.fill();
      }
    }
  }
  const POPUP = 0x0000004f;            // the backing of the game's message boxes
  // Once per screen refresh: show it here, or send it to the friend.
  function flushArt() {
    if (art.length) { shown_art = art; art = []; artAt = Date.now(); }
    else if (Date.now() - artAt > 100) shown_art = [];
    const boxed = secret() && root.instance_number(root.YYASSET_REF(POPUP)) > 0;
    const now = secret() && !paused() && !boxed ? shown_art : [];
    drawArt(role === "offense" ? now : [], canvas().getBoundingClientRect());
    const theirs = JSON.stringify(role === "defense" ? now : []);
    if (theirs !== artSent && link) { artSent = theirs; link.send({ type: "art", d: role === "defense" ? now : [] }); }
  }
  function clearArt() { art = []; shown_art = []; artSent = "[]"; drawArt([]); }
  // Where the picture sits inside the friend's video element.
  function videoBox(video) {
    if (!video.videoWidth) return null;
    const box = video.getBoundingClientRect();
    const k = Math.min(box.width / video.videoWidth, box.height / video.videoHeight);
    const w = video.videoWidth * k, h = video.videoHeight * k;
    return { left: box.left + (box.width - w) / 2, top: box.top + (box.height - h) / 2, width: w, height: h };
  }

  // ---- The defender the second player steers (host side) --------------------
  function ballAt() {
    return root.RBDefense.ball() || { x: 0, y: 0 };
  }
  function pick(next) {
    const ball = ballAt();
    const list = [...defenders].filter((p) => root.instance_exists(p.id) && !p.gmloffense && !p.gmldead)
      .sort((a, b) => Math.hypot(a.x - ball.x, a.y - ball.y) - Math.hypot(b.x - ball.x, b.y - ball.y));
    if (!list.length) return null;
    return next ? list[(list.indexOf(defender) + 1) % list.length] : list[0];
  }
  // Before the snap nobody is being steered, so switch right away.
  function swap() {
    if (defender) defender = pick(true) || defender;
    else wantSwitch = true;
  }
  // Tap or click a defender to take him over. x and y are parts of the picture.
  // The camera is only the game's own while it is drawing, so it is noted there.
  let view = null;
  function choose(x, y) {
    if (!view) return;
    const px = view.x + x * view.w;
    const py = view.y + y * view.h;
    let best = null, reach = 60;
    for (const p of defenders) {
      if (!root.instance_exists(p.id) || p.gmloffense || p.gmldead) continue;
      const d = Math.hypot(p.x - px, p.y - py);
      if (d < reach) { reach = d; best = p; }
    }
    if (best) defender = best;
  }
  function steer(p) {
    if (!link || !hosting || !inMatch() || p.gmloffense) return;
    defenders.add(p);
    if (!defender || !root.instance_exists(defender.id) || defender.gmloffense || defender.gmldead) defender = pick();
    if (wantSwitch) { wantSwitch = false; defender = pick(true); }
    if (p !== defender || (p.gmltackling && p.gmltackling !== -4)) return;   // blocked players stay blocked
    const force = Math.min(1, Math.hypot(stick.x, stick.y));
    if (force < 0.2) return;
    p.gmljdir = root.point_direction(0, 0, stick.x, stick.y);
    p.gmljforce = force;
  }
  let installed = false;
  function install() {
    if (installed) return;
    installed = true;
    hookArt();
    const D = root.RBDefense, steerOwn = D.steer, draw = D.drawIndicators;
    D.steer = function (p) { steerOwn.call(this, p); steer(p); };
    D.drawIndicators = function () {
      draw.call(this);
      const cam = root.camera_get_active();
      view = { x: root.camera_get_view_x(cam), y: root.camera_get_view_y(cam),
        w: root.camera_get_view_width(cam), h: root.camera_get_view_height(cam) };
      if (link && hosting && inMatch() && defender && root.instance_exists(defender.id))
        root.draw_sprite_ext(defender, root.YYASSET_REF(0x01000050), 0, defender.x, defender.y, 3.05, 3.05, 0,
          root.make_color_rgb(255, 64, 64), 0.6);
    };
    // While the friend has the ball, nothing the host does may reach the game:
    // the game reads presses, moves and releases, so all of them stop here.
    // A press picks the defender instead.
    const guard = (e) => {
      if (!link || !hosting || !e.isTrusted || e.target !== canvas()) return;
      const box = canvas().getBoundingClientRect(), p = e.touches?.[0] || e.changedTouches?.[0] || e;
      const fx = (p.clientX - box.left) / box.width, fy = (p.clientY - box.top) / box.height;
      const block = () => { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); };
      // On the team screen, CPU SIM would hand a friend's match to the computer.
      if (root.global.gmlexhibition && !controller() && fx > 0.19 && fx < 0.375 && fy > 0.855 && fy < 0.98) {
        block();
        return say("CPU SIM IS OFF ONLINE");
      }
      if (role !== "defense" || stopped() || Number(controller()?.gmlcomm_stage) === 31) return;
      block();
      if (e.type === "pointerdown") choose(fx, fy);
    };
    for (const kind of ["pointer", "mouse", "touch"])
      for (const part of kind === "touch" ? ["start", "move", "end"] : ["down", "move", "up", "over"])
        root.addEventListener(kind + part, guard, { capture: true, passive: false });
    root.addEventListener("keydown", (e) => {
      if (link && hosting && e.isTrusted && role === "defense" && !stopped() && e.code !== "Space" && !MOVES[e.code])
        e.stopImmediatePropagation();
    }, true);
  }

  // ---- Pause screen (both sides) ----------------------------------------------
  // Drawn over everything with the game's own buttons. choices: [[label, act]].
  let screen = null;
  function panel(title, lines, choices, onPick) {
    const key = title === null ? "" : JSON.stringify([title, lines.length, choices]);
    // Only the words change as the clock runs, so a button is never swapped
    // out from under a finger.
    if (screen && screen.dataset.key === key)
      return void screen.querySelectorAll("p").forEach((p, i) => { if (i && p.textContent !== lines[i - 1]) p.textContent = lines[i - 1]; });
    screen?.remove();
    screen = null;
    if (title === null) return;
    const line = (y, body, size) => '<p style="position:absolute;margin:0;text-align:center;' + UI.at(0, y, 480) +
      ";font-size:" + UI.gp(size) + '">' + body + "</p>";
    const width = 140, gap = 14, left = 240 - (choices.length * width + (choices.length - 1) * gap) / 2;
    screen = el("rbo-screen rbc-ui-screen", '<div class="rbc-ui-stage">' + line(58, title, 14) +
      lines.map((t, i) => line(108 + i * 22, t, 8)).join("") +
      choices.map(([label, act], i) => UI.button("<b>" + label + "</b>", { attrs: { "data-act": act,
        style: "position:absolute;font-size:" + UI.gp(8) + ";" + UI.at(left + i * (width + gap), 184, width, 34) } })).join("") + "</div>");
    screen.dataset.key = key;
    screen.addEventListener("pointerup", (e) => { const a = e.target.closest("[data-act]")?.dataset.act; if (a) onPick(a); });
  }
  // hold is {mine, left}; counts are pauses left for this player and the other.
  function holdScreen(hold, mine, theirs, onPick) {
    if (!hold) return panel(null);
    const counts = "PAUSES LEFT: " + mine + " - OPPONENT: " + theirs;
    if (hold.left > 0) return panel(hold.mine ? "GAME PAUSED" : "OPPONENT PAUSED", [hold.left + " SECONDS LEFT", counts],
      hold.mine ? [["RESUME", "resume"], ["QUIT", "quit"]] : [["QUIT", "quit"]], onPick);
    if (hold.mine) return panel("YOUR PAUSE IS UP", ["YOUR OPPONENT CAN NOW END THE GAME."],
      [["RESUME", "resume"], ["QUIT", "quit"]], onPick);
    panel("PAUSE TIME IS UP", ["KEEP PLAYING, OR END THE GAME AS A WIN."],
      [["KEEP PLAYING", "resume"], ["TAKE THE WIN", "claim"], ["QUIT", "quit"]], onPick);
  }

  // ---- Match rules (host side): limited pauses, no stalling -----------------
  const PAUSES = 5, PAUSE_MS = 30000, WARN_MS = 45000, FORFEIT_MS = 60000;
  let pauses = [PAUSES, PAUSES], hold = null, activeAt = 0, shown = "", held = "";
  const touched = (side) => { if (role === side) activeAt = Date.now(); };
  const own = (e) => { if (e.isTrusted && link && hosting) touched("offense"); };
  const stopped = () => Number(controller()?.gmlstate) === 10;
  // The game's own pause, without its menu when we are the ones pausing.
  function toggle() {
    const c = controller();
    try { root.gml_Script_s_pause_toggle(c, c, false); } catch (_) {}
  }
  // The line at the top of both screens. Each side reads it its own way.
  function status(mine, theirs) {
    say(mine);
    if (theirs !== shown) { shown = theirs; link?.send({ type: "note", text: theirs }); }
  }
  // Ends the match with a winner: 1 is the host, 2 the friend.
  function end(winner, why) {
    const other = link;
    link = null;
    const result = (won) => (won ? "YOU WIN" : "YOU LOSE") + " - " + why;
    other.send({ type: "over", text: result(winner === 2) });
    // A moment for the message to arrive before the line is cut.
    setTimeout(() => {
      other.close();
      root.RBUMatch.stop();
      flash(result(winner === 1));
      setTimeout(() => location.reload(), 4000);
    }, 500);
    panel(null);
  }
  function flash(words) {
    const css = document.createElement("style");
    css.id = "rbo-match-css"; css.textContent = CSS;
    document.head.appendChild(css);
    say(words);
  }
  // What either player asked for on the pause screen or pause button.
  function ask(player, a) {
    if (!link || role === "menu") return;
    if (a === "quit") return end(3 - player, player === 1 ? "HOST QUIT" : "FRIEND QUIT");
    if (a === "pause") {
      if (hold || stopped() || pauses[player - 1] < 1) return;
      toggle();
      if (!stopped()) return;        // the game cannot pause at this moment
      pauses[player - 1]--;
      hold = { by: player, until: Date.now() + PAUSE_MS };
    } else if (hold && a === "resume") {
      if (player !== hold.by && Date.now() < hold.until) return;
      hold = null;
      if (stopped()) toggle();
      activeAt = Date.now();
    } else if (hold && a === "claim") {
      if (player !== hold.by && Date.now() >= hold.until) end(player, "PAUSE TIME RAN OUT");
    }
  }
  function sendHold() {
    const left = hold && Math.max(0, Math.ceil((hold.until - Date.now()) / 1000));
    holdScreen(hold && { mine: hold.by === 1, left }, pauses[0], pauses[1], (a) => ask(1, a));
    const msg = { type: "hold", hold: hold && { mine: hold.by === 2, left }, mine: pauses[1], theirs: pauses[0] };
    const text = JSON.stringify(msg);
    if (text !== held) { held = text; link?.send(msg); }
  }
  function rules() {
    if (role === "menu" || Number(controller().gmlcomm_stage) === 31) {
      pauses = [PAUSES, PAUSES]; hold = null; activeAt = Date.now(); panel(null); return status("", "");
    }
    const now = Date.now();
    // The host used the game's own pause button.
    if (stopped() && !hold) {
      if (pauses[0] > 0) { pauses[0]--; hold = { by: 1, until: now + PAUSE_MS }; }
      else toggle();
    } else if (!stopped() && hold) hold = null;
    sendHold();
    if (hold) { activeAt = now; return status("", ""); }
    const idle = now - activeAt, left = Math.ceil((FORFEIT_MS - idle) / 1000);
    if (idle >= FORFEIT_MS) return end(role === "offense" ? 2 : 1, "IDLE TOO LONG");
    const mine = role === "offense" ? "YOUR BALL" : "DEFENSE", theirs = role === "offense" ? "DEFENSE" : "YOUR BALL";
    if (idle < WARN_MS) return status(mine, theirs);
    const slow = "PLAY OR FORFEIT - " + left, wait = "OPPONENT IDLE - " + left;
    status(role === "offense" ? slow : wait, role === "offense" ? wait : slow);
  }

  // The host can always get out. Two taps, so a stray touch does not throw a
  // game away.
  let quit = null;
  function quitButton(show) {
    if (!show) { quit?.remove(); quit = null; return; }
    if (quit) return;
    const button = quit = el("rbo-quit", "QUIT");
    let armed = 0;
    button.addEventListener("pointerdown", () => {
      if (Date.now() - armed > 3000) {
        armed = Date.now();
        button.textContent = "SURE?";
        setTimeout(() => { button.textContent = "QUIT"; }, 3000);
        return;
      }
      end(2, "HOST QUIT");
    });
  }

  // The friend's own pause button.
  let pauseKey = null;
  function pauseButton(count, press) {
    if (count === null) { pauseKey?.remove(); pauseKey = null; return; }
    if (!pauseKey) {
      pauseKey = el("rbo-pause", "");
      pauseKey.addEventListener("pointerdown", press || (() => link?.send({ type: "act", a: "pause" })));
    }
    pauseKey.textContent = "PAUSE " + count;
  }

  // ---- Who is doing what (host side) ----------------------------------------
  function hostRole() {
    if (!inMatch()) return "menu";
    return Number(controller().gmlpossession) === 1 ? "defense" : "offense";   // the host's own job
  }
  function tick() {
    frame = requestAnimationFrame(tick);
    if (!link) return;   // forfeited or quit, waiting to leave
    // Picking teams: both sides are people, so Exhibition starts that way.
    const m = root.RBC27.master();
    if (m && root.global.gmlexhibition && !controller() && !twoHumans()) {
      m.gmlplayerteamindex = -1;
      try { root.gml_Script_s_update_exhibition_controllers(m, m); } catch (_) {}
    }
    // Out of the way of the pause menu.
    document.documentElement.classList.toggle("rbo-paused", paused());
    const now = hostRole();
    if (now !== role) {
      role = now;
      pad?.remove();
      pad = null;
      stick.x = stick.y = 0;
      defender = null;
      defenders.clear();
      // The host's stick is defense, so it does not count against the ball carrier.
      if (role === "defense") pad = controls((x, y) => { stick.x = x; stick.y = y; }, swap);
      activeAt = Date.now();
      shown = "";
      sent = 0;
    }
    // Repeated now and then, in case the friend's screen was not ready.
    if (--sent < 0) { link.send({ type: "role", role: role === "menu" ? "menu" : role === "offense" ? "defense" : "offense" }); sent = 60; shown = null; held = ""; }
    quitButton(role !== "menu");
    // On defense the game's pause button is out of reach with everything else.
    pauseButton(role === "defense" && !stopped() ? pauses[0] : null, () => ask(1, "pause"));
    rules();
    if (link) flushArt();
  }

  // Everything the host hears, as one sound track for the friend.
  function sound() {
    const speakers = root.RBUSpeakers, mixer = new AudioContext(), out = mixer.createMediaStreamDestination();
    const taps = new Map(), seen = new Set();
    speakers.mix = (node) => {
      if (seen.has(node)) return;
      seen.add(node);
      let tap = taps.get(node.context);
      if (!tap) {
        tap = node.context.createMediaStreamDestination();
        taps.set(node.context, tap);
        mixer.createMediaStreamSource(tap.stream).connect(out);
      }
      speakers.connect.call(node, tap);
    };
    speakers.nodes.forEach(speakers.mix);
    mixer.resume().catch(() => {});
    return { track: out.stream.getAudioTracks()[0], stop() { speakers.mix = null; mixer.close().catch(() => {}); } };
  }

  // The friend sees one picture: the field with the scorebug drawn over it.
  function picture() {
    const source = canvas(), feed = document.createElement("video"), out = document.createElement("canvas");
    feed.muted = true; feed.playsInline = true;
    feed.srcObject = source.captureStream(60);
    feed.play().catch(() => {});
    const ctx = out.getContext("2d");
    let timer = 0, last = 0, done = false;
    const draw = () => {
      const view = source.getBoundingClientRect(), k = Math.min(1, 960 / (view.width || 960));
      const w = Math.round(view.width * k / 2) * 2, h = Math.round(view.height * k / 2) * 2;
      if (!w || !h) return;
      if (out.width !== w || out.height !== h) { out.width = w; out.height = h; }
      if (feed.readyState >= 2) ctx.drawImage(feed, 0, 0, w, h);
      for (const bug of document.querySelectorAll("canvas#rbc-scorebug")) {
        const r = bug.getBoundingClientRect(), css = getComputedStyle(bug);
        if (r.width && css.display !== "none" && css.visibility !== "hidden" && css.opacity !== "0")
          ctx.drawImage(bug, (r.x - view.x) * k, (r.y - view.y) * k, r.width * k, r.height * k);
      }
      last = performance.now();
    };
    draw();
    const next = () => { if (done) return; draw(); feed.requestVideoFrameCallback(next); };
    feed.requestVideoFrameCallback?.(next);
    // A timer too, not animation frames, so the friend keeps a picture if the host switches apps briefly.
    timer = setInterval(() => { if (performance.now() - last > 40) draw(); }, 1000 / 30);
    const stream = out.captureStream(60), audio = sound();
    stream.addTrack(audio.track);
    stream.stopDrawing = () => { done = true; clearInterval(timer); feed.srcObject = null; audio.stop(); };
    return stream;
  }

  root.RBUMatch = {
    picture,
    host(newLink) {
      this.stop();
      link = newLink;
      hosting = true;
      install();
      pauses = [PAUSES, PAUSES];
      hold = null;
      held = "";
      activeAt = Date.now();
      for (const t of ["pointerdown", "pointerup"]) root.addEventListener(t, own, true);
      const css = document.createElement("style");
      css.id = "rbo-match-css"; css.textContent = CSS;
      document.head.appendChild(css);
      link.onmessage = (msg) => {
        if (msg?.type === "pad") {
          if (role !== "offense") return;
          stick.x = Math.max(-1, Math.min(1, Number(msg.x) || 0));
          stick.y = Math.max(-1, Math.min(1, Number(msg.y) || 0));
        } else if (msg?.type === "switch") {
          if (role === "offense") swap();
        } else if (msg?.type === "pick") {
          if (role === "offense") choose(Number(msg.x), Number(msg.y));
        } else if (msg?.type === "act") {
          if (["pause", "resume", "claim", "quit"].includes(msg.a)) ask(2, msg.a);
        } else if (role === "defense" && !paused()) {
          touched("defense");
          root.RBURemote.play(canvas(), msg);   // their ball, their touches
        }
      };
      tick();
    },
    guest(newLink, video) {
      this.stop();
      link = newLink;
      hosting = false;
      const css = document.createElement("style");
      css.id = "rbo-match-css"; css.textContent = CSS;
      document.head.appendChild(css);
      const off = root.RBURemote.send(video, link);
      // On defense, a press picks which defender to control.
      const aim = (e) => {
        const box = videoBox(video);
        if (role === "defense" && box)
          link?.send({ type: "pick", x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height });
      };
      video.addEventListener("pointerdown", aim);
      this.unsend = () => { off(); video.removeEventListener("pointerdown", aim); };
      let count = 5;
      const pick = (a) => {
        // Quitting is leaving: the host sees the line drop and takes the win.
        if (a === "quit") return document.querySelector('#rbo [data-act="home"]')?.click();
        link?.send({ type: "act", a });
      };
      link.onmessage = (msg) => {
        if (msg?.type === "hold") {
          count = Number(msg.mine) || 0;
          if (role !== "menu") pauseButton(count);
          return holdScreen(msg.hold, count, Number(msg.theirs) || 0, pick);
        }
        if (msg?.type === "art") return drawArt(Array.isArray(msg.d) ? msg.d : [], videoBox(video));
        if (msg?.type === "note") return say(String(msg.text).slice(0, 60));
        if (msg?.type === "over") {
          const words = String(msg.text).slice(0, 60);
          panel(null); pauseButton(null);
          return void setTimeout(() => { flash(words); setTimeout(() => say(""), 8000); }, 800);
        }
        if (msg?.type !== "role" || msg.role === role) return;
        role = msg.role;
        pauseButton(role === "menu" ? null : count);
        pad?.remove();
        pad = null;
        if (role === "defense") {
          let last = 0;
          pad = controls((x, y) => {
            const now = Date.now();
            if ((x || y) && now - last < 33) return;
            last = now;
            link?.send({ type: "pad", x, y });
          }, () => link?.send({ type: "switch" }));
        }
      };
    },
    stop() {
      // Mid-game the two-player match carries on, so say who is in charge now.
      const left = !!(link && hosting && role !== "menu");
      for (const t of ["pointerdown", "pointerup"]) root.removeEventListener(t, own, true);
      shown = "";
      clearArt();
      cancelAnimationFrame(frame);
      document.documentElement.classList.remove("rbo-paused");
      this.unsend?.();
      this.unsend = null;
      quitButton(false);
      pauseButton(null);
      panel(null);
      hold = null;
      const old = pad;
      pad = null;
      link = null;
      old?.remove();
      say("");
      document.getElementById("rbo-match-css")?.remove();
      role = "menu";
      stick.x = stick.y = 0;
      defender = null;
      defenders.clear();
      if (left) {
        const css = document.createElement("style");
        css.id = "rbo-match-css"; css.textContent = CSS;
        document.head.appendChild(css);
        say("OPPONENT LEFT - YOU WIN");
        setTimeout(() => location.reload(), 4000);
      }
    },
  };
})(window);
