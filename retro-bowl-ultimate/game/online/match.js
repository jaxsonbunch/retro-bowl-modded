/* Online head-to-head. The host's game is the only one running: the host is P1,
   the friend is P2. Whoever has the ball plays offense with the game's own
   touch controls, and the other steers one defender live. */
(function (root) {
  "use strict";
  const UI = root.RBC27UI;
  let link = null, hosting = false, role = "menu", pad = null, frame = 0;
  let turn = 0, input = null, finish = null, match = null, lastPad = 0, lastScore = null;
  const OWNER = "online/match";
  const stick = { x: 0, y: 0 };           // the defense, whoever it is
  let wantSwitch = false, defender = null;
  const defenders = new Set();

  const canvas = () => document.getElementById("canvas");
  const controller = () => root.RBC27.controller();
  const inMatch = () => !!(root.global.gmlexhibition && root.RBC27.bothHuman() &&
    controller()?.gmlpossession !== undefined && root.instance_exists(controller().id));
  const paused = () => !!(controller() && (stopped() || Number(controller().gmlpause_state_previous) === 10));

  // ---- On-screen defense controls -------------------------------------------
  const CSS = ".rbo-pad{position:fixed;z-index:2147483000;touch-action:none;user-select:none;-webkit-user-select:none;" +
    "box-sizing:border-box;color:#fff;" +
    "font-family:var(--rbo-font,monospace);text-transform:uppercase}" +
    ".rbo-pad:where(:not(.rbc-ui-btn)){border:3px solid #fff;background:rgba(15,12,30,.55)}" +
    ".rbo-stick{left:4vw;bottom:16vh;width:26vh;height:26vh;border-radius:50%}" +
    ".rbo-knob{position:absolute;left:32%;top:32%;width:36%;height:36%;border-radius:50%;background:#fff;pointer-events:none}" +
    ".rbo-switch{right:4vw;bottom:20vh;width:18vh;height:18vh;border-radius:50%;font-size:2.6vh;display:flex;align-items:center;justify-content:center}" +
    ".rbo-hint{right:1vw;top:1vh;padding:6px 10px;font-size:1.9vh;pointer-events:none;white-space:nowrap}" +
    ".rbo-paused .rbo-stick,.rbo-paused .rbo-switch,.rbo-paused .rbo-hint{display:none}" +
    ".rbo-quit,.rbo-pause{--rbc-ui-fill:var(--rbu-fill,#392751);left:1vw;font-size:2.4vh;width:21vh;height:9vh;padding:0;display:grid;place-items:center;border:0;cursor:pointer}" +
    // Keep the native Change Play target clear, including on a letterboxed stream.
    ".rbo-pause{top:47vh}" +
    ".rbo-pad.rbo-screen{display:flex;left:0;top:0;right:0;bottom:0;border:0;z-index:2147483005;background:var(--rbu-fill,#392751);--rbc-ui-fill:var(--rbu-fill,#392751)}" +
    ".rbo-quit{top:36vh}" +
    ".rbo-pad.rbo-wait{display:flex;align-items:center;justify-content:center;text-align:center;padding:0 3vh;border-radius:2vh;background:var(--rbu-fill,#392751);font-size:3.6vh}" +
    ".rbo-note{left:50%;top:1vh;transform:translateX(-50%);padding:6px 12px;font-size:2.6vh;pointer-events:none;white-space:nowrap}";
  function el(cls, html) {
    const d = document.createElement(cls.includes("rbc-ui-btn") ? "button" : "div");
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
  // The friend's ball-carrier keys (juke, stutter, dive or truck). His game is
  // only a picture, so they are pressed again on the host, marked as his.
  const CARRY = { KeyW: 87, KeyA: 65, KeyS: 83, KeyD: 68, ArrowUp: 38, ArrowLeft: 37, ArrowDown: 40, ArrowRight: 39 };
  const guestHeld = new Set();
  function guestKey(code, down) {
    if (!Object.hasOwn(CARRY, code) || guestHeld.has(code) === down) return false;
    guestHeld[down ? "add" : "delete"](code);
    const e = new KeyboardEvent(down ? "keydown" : "keyup", { code, key: code.replace("Key", "").toLowerCase(),
      keyCode: CARRY[code], which: CARRY[code], bubbles: true, cancelable: true });
    e.rbuGuest = true;
    canvas().dispatchEvent(e);
    return true;
  }
  const dropGuestKeys = () => { for (const code of [...guestHeld]) guestKey(code, false); };
  function carryKeys(onKey) {
    const held = new Set();
    const key = (e) => {
      const down = e.type === "keydown";
      if (!Object.hasOwn(CARRY, e.code)) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      if (e.repeat || held.has(e.code) === down || (down && screen)) return;
      held[down ? "add" : "delete"](e.code);
      onKey(e.code, down);
    };
    const drop = () => { for (const code of held) onKey(code, false); held.clear(); };
    root.addEventListener("keydown", key, true);
    root.addEventListener("keyup", key, true);
    return { reset: drop, remove() {
      root.removeEventListener("keydown", key, true);
      root.removeEventListener("keyup", key, true);
    } };
  }
  function keys(onStick, onSwitch) {
    const held = new Set();
    const hint = el("rbo-hint", "WASD OR ARROWS MOVE - CLICK A DEFENDER OR SPACE TO SWITCH");
    // A computer gets the button too, so switching is not a hidden key.
    const button = el("rbo-switch", "SWITCH");
    button.addEventListener("pointerdown", onSwitch);
    const key = (e) => {
      const down = e.type === "keydown";
      if (e.rbuGuest || (e.code !== "Space" && !MOVES[e.code])) return;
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
    return { reset: drop, remove() {
      root.removeEventListener("keydown", key, true);
      root.removeEventListener("keyup", key, true);
      hint.remove();
      button.remove();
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
    const reset = () => { id = null; knob.style.transform = ""; onStick(0, 0); };
    const up = (e) => { if (e.pointerId === id) reset(); };
    base.addEventListener("pointerdown", (e) => {
      if (id !== null) return;
      id = e.pointerId;
      base.setPointerCapture?.(id);
      move(e);
    });
    base.addEventListener("pointermove", move);
    base.addEventListener("pointerup", up);
    base.addEventListener("pointercancel", up);
    base.addEventListener("lostpointercapture", up);
    button.addEventListener("pointerdown", onSwitch);
    return { reset, remove() { base.remove(); button.remove(); } };
  }
  // The other side's message box ("go for it or kick?") is in the shared
  // picture but is not this player's to answer, so it is covered.
  let cover = null, told = null, theyChoose = false;
  function waitBox(on, box) {
    if (!on || !box) { cover?.remove(); cover = null; return; }
    if (!cover) cover = el("rbo-wait");
    const words = (link?.opponent || "OPPONENT") + " IS CHOOSING...";
    if (cover.textContent !== words) cover.textContent = words;
    Object.assign(cover.style, { left: box.left + box.width * 0.2 + "px", top: box.top + box.height * 0.38 + "px",
      width: box.width * 0.6 + "px", height: box.height * 0.43 + "px" });
  }
  let note = null;
  function say(words) {
    if (link?.opponent && (words === "YOUR BALL" || words === "DEFENSE")) words += " - VS " + link.opponent;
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
    root.RBC27.layer("s_draw_my_route", OWNER, route);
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
  let artSequence = 0, sentAt = 0;
  function flushArt() {
    const time = performance.now();
    if (art.length) { shown_art = art; art = []; artAt = time; }
    else if (time - artAt > 100) shown_art = [];
    const now = secret() && !paused() && !root.instance_number(root.YYASSET_REF(POPUP)) ? shown_art : [];
    drawArt(role === "offense" ? now : [], canvas().getBoundingClientRect());
    const items = role === "defense" ? now : [];
    if (!items.length && artSent === "[]") return;
    if (items.length && time - sentAt < 32) return;
    const data = JSON.stringify(items);
    if (data === artSent && time - sentAt < 400) return;
    // The first route and the clear are reliable. A new aiming arc replaces
    // the previous frame, so loss on this channel never queues up stale arcs.
    link.send({ type: "art", turn, seq: ++artSequence, d: items }, items.length && artSent !== "[]");
    artSent = data;
    sentAt = time;
  }
  function clearArt() {
    art = []; shown_art = []; artSent = "[]"; sentAt = 0; drawArt([]);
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
  // The controller enters state 2 *before* the snap. Ball 0 is lined up
  // and 1 is still the aim dead zone. A tap can return from 1 to 0.
  function liveBall(c, b) {
    if (Number(c?.gmlstate) !== 2 || !b || b.gmlis_dead) return false;
    // On a kick, state 2 is still selecting the direction.
    if (Number(b.gmlstate) === 2) return !c.gmlkicking;
    return [3, 5, 9, 13, 19, 21].includes(Number(b.gmlstate));
  }
  function steer(p) {
    if (!link || !hosting || !match || p.gmloffense) return;
    defenders.add(p);
    // After an interception the friend's stick takes the man with the ball.
    if (root.RBDefense.returner(controller()) === p) defender = p;
    if (!defender || !root.instance_exists(defender.id) || defender.gmloffense || defender.gmldead) defender = pick();
    if (wantSwitch) { wantSwitch = false; defender = pick(true); }
    if (p !== defender || (p.gmltackling && p.gmltackling !== -4)) return;
    if (Number(p.gmlanim) === 4) return; // knocked down
    if (!liveBall(controller(), root.RBDefense.ball())) return;
    const force = Math.min(1, Math.hypot(stick.x, stick.y));
    if (force < 0.2) return;
    p.gmljdir = root.point_direction(0, 0, stick.x, stick.y);
    p.gmljforce = force;
  }

  // Never let a press outlive its possession. The engine assigns device 0 to
  // the first pointer down, so a missed release would block the next QB.
  let localPointer = null, localSeq = 0, gesture = 0;
  function release() {
    input?.reset();
    pad?.reset();
    dropGuestKeys();
    stick.x = stick.y = 0;
    localPointer = null;
  }
  function guard(e) {
    if (!link || !hosting || !e.isTrusted || e.target !== canvas()) return;
    // Use the same single-pointer sampler on both sides. Otherwise a short
    // local tap can begin and end between game steps, especially on phones.
    e.stopImmediatePropagation();
    if (e.cancelable) e.preventDefault();
    if (hold || paused() || !input || !["pointerdown", "pointermove", "pointerup", "pointercancel", "lostpointercapture"].includes(e.type)) return;
    if (e.type !== "pointerdown" && e.pointerId !== localPointer) return;
    const box = canvas().getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width, y = (e.clientY - box.top) / box.height;
    if (role === "defense") {
      if (e.type === "pointerdown") choose(x, y);
      return;
    }
    if (role !== "offense" || Number(controller()?.gmlpossession) !== 0) return;
    if (e.type === "pointerdown") {
      if (localPointer !== null || e.button !== 0) return;
      localPointer = e.pointerId;
      canvas().setPointerCapture?.(e.pointerId);
      gesture++;
    }
    const type = e.type === "lostpointercapture" ? "pointercancel" : e.type;
    if (type === "pointerup" || type === "pointercancel") localPointer = null;
    if (input.play({ type, x, y, gesture, seq: ++localSeq })) touched("offense");
  }
  let installed = false;
  function install() {
    if (installed) return;
    installed = true;
    hookArt();
    const R = root.RBC27;
    // Exhibition changes rooms in the same step as the final whistle.
    // Capture the result here, before the controller disappears, and let
    // the native post-match cleanup finish before closing the online game.
    R.matchEnd.listen(OWNER, {
      after() {
        if (match && hosting) match.final = score();
      },
    });
    R.hook("RBDefense.steer", OWNER, (native) => function (p) {
      native.call(this, p);
      steer(p);
    });
    R.hook("RBDefense.drawIndicators", OWNER, (native) => function () {
      native.call(this);
      if (!match || !defender || !root.instance_exists(defender.id)) return;
      const cam = root.camera_get_active();
      view = { x: root.camera_get_view_x(cam), y: root.camera_get_view_y(cam),
        w: root.camera_get_view_width(cam), h: root.camera_get_view_height(cam) };
      root.draw_sprite_ext(defender, root.YYASSET_REF(0x01000050), 0, defender.x, defender.y, 3.05, 3.05, 0,
        root.make_color_rgb(255, 64, 64), 0.6);
    });
    // Let the native replay boundary finish the play without a recording.
    R.modifiers("replay.record").add(OWNER, () => { if (match) return false; });
    R.modifiers("match.step").add(OWNER, (_, c) => {
      if (!match || !link) return;
      // Two-human exhibitions normally do this in exhibition-sides. Online
      // has to follow possession itself so neither side gets CPU modifiers.
      const side = Number(c.gmlpossession);
      if (side === 0 || side === 1) c.gmlhuman_team = side;
      if (role === (side === 1 ? "defense" : "offense") && !paused()) input?.step();
    });
    root.addEventListener("lostpointercapture", guard, true);
    for (const kind of ["pointer", "mouse", "touch"])
      for (const part of kind === "touch" ? ["start", "move", "end", "cancel"] : ["down", "move", "up", "over", "out", "cancel"])
        root.addEventListener(kind + part, guard, { capture: true, passive: false });
    root.addEventListener("keydown", (e) => {
      if (link && hosting && role === "defense" && !e.rbuGuest && e.code !== "Space" && !MOVES[e.code])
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
      ";font-size:" + UI.gp(size) + '">' + UI.esc(body) + "</p>";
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
    if (hold.left > 0) return panel(hold.mine ? "GAME PAUSED" : (link?.opponent || "OPPONENT") + " PAUSED", [hold.left + " SECONDS LEFT", counts],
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
  const stopped = () => Number(controller()?.gmlstate) === 10;
  // Keep all of the game's normal pause guards (dead ball, popups, kicking).
  // Its browser flag only allows the offline Exhibition pause button.
  function toggle() {
    const c = controller(), browser = root.global.gmlbrowser;
    try {
      root.global.gmlbrowser = false;
      root.gml_Script_s_pause_toggle(c, c, false);
    } finally { root.global.gmlbrowser = browser; }
  }
  // The line at the top of both screens. Each side reads it its own way.
  function status(mine, theirs) {
    if (Date.now() >= noticeUntil) say(mine);
    if (theirs !== shown) { shown = theirs; link?.send({ type: "note", text: theirs }); }
  }
  function score() {
    if (!hosting) return lastScore;
    const points = controller()?.gmlteam_score;
    return points ? [Number(points[0]), Number(points[1])] : lastScore;
  }
  function end(winner, reason, points = score()) {
    if (!link) return;
    link.send({ type: "over", winner, reason, score: points });
    finish(winner, reason, points);
  }
  // What either player asked for on the pause screen or pause button.
  function ask(player, a) {
    if (!link || role === "menu") return;
    if (a === "quit") return end(2 - player, "PLAYER " + player + " QUIT");
    if (a === "pause") {
      if (hold || stopped() || pauses[player - 1] < 1) return;
      // The defender can't freeze the other player's play.
      const defending = (player === 1) === (role === "defense");
      const live = [1, 2, 3, 5].includes(Number(root.RBDefense?.ball?.()?.gmlstate));
      if (defending && live && Number(controller()?.gmlstate) === 2) {
        if (player === 1) notice("PAUSE BETWEEN PLAYS");
        else link.send({ type: "wait" });
        return;
      }
      toggle();
      if (!stopped()) {
        if (player === 1) notice("PAUSE BETWEEN PLAYS");
        else link.send({ type: "wait" });
        return;
      }
      release();
      pauses[player - 1]--;
      hold = { by: player, until: Date.now() + PAUSE_MS };
    } else if (hold && a === "resume") {
      if (player !== hold.by && Date.now() < hold.until) return;
      if (stopped()) toggle();
      if (stopped()) return;
      hold = null;
      activeAt = Date.now();
    } else if (hold && a === "claim") {
      if (player !== hold.by && Date.now() >= hold.until) end(player - 1, "PAUSE TIME RAN OUT");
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
    // The guest has no local controller. Keep the score even if the host
    // closes the tab before it can send a final result.
    const points = controller().gmlteam_score;
    if (points && (points[0] !== lastScore?.[0] || points[1] !== lastScore?.[1])) {
      lastScore = score();
      link.send({ type: "score", points: lastScore });
    }
    const now = Date.now();
    const choosing = root.instance_number(root.YYASSET_REF(POPUP)) > 0;
    waitBox(choosing && role === "defense", canvas().getBoundingClientRect());
    if (choosing !== told) { told = choosing; link.send({ type: "choosing", on: choosing }); }
    // The host used the game's own pause button.
    if (stopped() && !hold) {
      if (pauses[0] > 0) { release(); pauses[0]--; hold = { by: 1, until: now + PAUSE_MS }; }
      else toggle();
    } else if (!stopped() && hold) hold = null;
    sendHold();
    if (hold) { activeAt = now; return status("", ""); }
    const idle = now - activeAt, left = Math.ceil((FORFEIT_MS - idle) / 1000);
    if (idle >= FORFEIT_MS) return end(role === "offense" ? 1 : 0, "IDLE TOO LONG");
    const mine = role === "offense" ? "YOUR BALL" : "DEFENSE", theirs = role === "offense" ? "DEFENSE" : "YOUR BALL";
    if (idle < WARN_MS) return status(mine, theirs);
    const slow = "PLAY OR FORFEIT - " + left, wait = "OPPONENT IDLE - " + left;
    status(role === "offense" ? slow : wait, role === "offense" ? wait : slow);
  }

  // Two taps for either player. Keep the button until the host confirms.
  let quit = null, pauseKey = null, resetQuit, noticeUntil = 0;
  function notice(words) {
    noticeUntil = Date.now() + 1500;
    say(words);
  }
  function action(a) {
    if (hosting) ask(1, a);
    else link?.send({ type: "act", a });
  }
  function buttons(count) {
    if (!quit) {
      quit = el("rbo-quit rbc-ui-btn", "QUIT");
      quit.addEventListener("pointerdown", () => {
        if (quit.textContent === "SURE?") return action("quit");
        quit.textContent = "SURE?";
        resetQuit = setTimeout(() => { if (quit) quit.textContent = "QUIT"; }, 3000);
      });
      pauseKey = el("rbo-pause rbc-ui-btn");
      pauseKey.addEventListener("pointerdown", () => action("pause"));
    }
    const label = "PAUSE " + count;
    if (pauseKey.textContent !== label) {
      pauseKey.textContent = label;
      pauseKey.disabled = count === 0;
    }
  }
  function setRole(next) {
    release();
    pad?.remove();
    pad = null;
    role = next;
    clearArt();
    defender = view = null;
    wantSwitch = false;
    defenders.clear();
    activeAt = Date.now();
    shown = held = "";
    told = null;
    waitBox(false);
    if (role === "defense") {
      if (hosting) pad = controls((x, y) => { stick.x = x; stick.y = y; }, swap);
      else {
        let moving = false;
        pad = controls((x, y) => {
          const replace = moving && !!(x || y);
          moving = !!(x || y);
          link?.send({ type: "pad", x, y, turn, seq: ++lastPad }, replace);
        }, () => link?.send({ type: "switch", turn }));
      }
    } else if (role === "offense" && !hosting) {
      pad = carryKeys((code, down) => link?.send({ type: "key", code, down, turn }));
    }
  }
  function tick() {
    if (!link) return;
    if (match?.final) {
      const [away, home] = match.final;
      return end(away === home ? null : away > home ? 0 : 1, "FINAL", match.final);
    }
    if (!inMatch()) return end(null, "MATCH INTERRUPTED");
    const next = Number(controller().gmlpossession) === 1 ? "defense" : "offense";
    if (next !== role) {
      setRole(next);
      link.send({ type: "role", turn: ++turn, role: next === "offense" ? "defense" : "offense" });
    }
    document.documentElement.classList.toggle("rbo-paused", paused());
    buttons(pauses[0]);
    rules();
    if (!link) return;
    flushArt();
    frame = requestAnimationFrame(tick);
  }

  // Combine the game's existing sound outputs into one optional audio track.
  function sound() {
    const speakers = root.RBUSpeakers;
    if (!speakers.connect || !root.AudioContext?.prototype.createMediaStreamDestination) return null;
    const mixer = new AudioContext(), out = mixer.createMediaStreamDestination();
    const taps = new Map(), seen = new Set();
    speakers.mix = (node) => {
      if (seen.has(node) || node.context.state === "closed") return;
      let tap = taps.get(node.context);
      if (!tap) {
        tap = node.context.createMediaStreamDestination();
        taps.set(node.context, tap);
        mixer.createMediaStreamSource(tap.stream).connect(out);
      }
      speakers.connect.call(node, tap);
      seen.add(node);
    };
    speakers.nodes.forEach(speakers.mix);
    mixer.resume().catch(() => {});
    return { track: out.stream.getAudioTracks()[0], stop() {
      speakers.mix = null;
      for (const node of seen) {
        try { node.disconnect(taps.get(node.context)); } catch (_) {}
      }
      for (const tap of taps.values()) tap.stream.getTracks().forEach((t) => t.stop());
      mixer.close().catch(() => {});
    } };
  }

  // Negotiate a blank track. Never stream a save, menu or the team picker.
  // Draw once per new source frame, with a timer for older mobile WebViews.
  function picture() {
    const source = canvas(), feed = document.createElement("video"), out = document.createElement("canvas");
    out.width = 960; out.height = 540;
    const ctx = out.getContext("2d", { alpha: false });
    const stream = out.captureStream(45);
    let audio, timer = 0, done = false;
    try {
      audio = sound();
      if (audio) stream.addTrack(audio.track);
    } catch (_) {} // Game audio may be unavailable on this device.
    function draw() {
      if (done || feed.readyState < 2) return;
      const view = source.getBoundingClientRect();
      if (!view.width || !view.height) return;
      const k = Math.min(1, 960 / view.width);
      const w = Math.round(view.width * k / 2) * 2, h = Math.round(view.height * k / 2) * 2;
      if (out.width !== w || out.height !== h) { out.width = w; out.height = h; }
      ctx.drawImage(feed, 0, 0, w, h);
      const bug = document.getElementById("rbc-scorebug");
      if (bug) {
        const r = bug.getBoundingClientRect(), css = getComputedStyle(bug);
        if (r.width && css.display !== "none" && css.visibility !== "hidden" && css.opacity !== "0")
          ctx.drawImage(bug, (r.x - view.x) * k, (r.y - view.y) * k, r.width * k, r.height * k);
      }
    }
    function next() { if (!done) { draw(); feed.requestVideoFrameCallback(next); } }
    stream.startDrawing = () => {
      feed.muted = true;
      feed.playsInline = true;
      feed.srcObject = source.captureStream(45);
      if (feed.requestVideoFrameCallback) feed.requestVideoFrameCallback(next);
      else timer = setInterval(draw, 1000 / 30);
      return feed.play();
    };
    stream.stopDrawing = () => {
      if (done) return;
      done = true;
      clearInterval(timer);
      feed.srcObject?.getTracks().forEach((t) => t.stop());
      feed.srcObject = null;
      stream.getTracks().forEach((t) => t.stop());
      audio?.stop();
    };
    return stream;
  }

  // Use Exhibition's scratch team list, roster and exit routine. No team's
  // save is used to build a roster and no saved options are edited.
  async function stage([away, home], signal, minutes) {
    const m = root.RBC27.master(), g = root.global, clubs = root.RBC27FranchiseMatch;
    if (!m || g.gmlexhibition || root.RBC27CareerStart?.suspendForOnline?.() === false)
      throw Error("Exhibition unavailable");
    const nflVenue = clubs.onlineVenue(away, home);
    if (nflVenue) await clubs.preloadOnline(away, home);
    if (signal.aborted) return;
    match = root.RBC27H2HGameplay = {
      active: true, authority: true, nflVenue, nflScorebug: nflVenue ? "nflespn" : null,
      localPuntKicker: true,
      // How late the friend's touches are while he has the ball (host's role
      // is then defense): the round trip plus picture encoding, capped.
      inputLag: () => link && role === "defense" ? Math.min(220, (link.rtt || 0) + 60) : 0,
    };
    root.rb_college_exh_begin(m, m);
    if (!g.rbCollegeExhibition || !g.gmlexh_fix) throw Error("Exhibition unavailable");
    m.gmlplayerteamindex = -1;
    m.gmlqb_mode = 0;
    m.gmlforce_uniform_sel1 = m.gmlforce_uniform_sel2 = 0;
    if (nflVenue) root.RBC27HighSchools.startOnlinePro();
    else {
      root.ds_map_set(g.gmlexh_fix, "away_team", away);
      root.ds_map_set(g.gmlexh_fix, "home_team", home);
    }
    const next = () => new Promise((resolve) => requestAnimationFrame(resolve));
    // The uniform room's Create event builds both native player lists.
    while (!signal.aborted && root.room_get_name(root.g_pBuiltIn.get_current_room()) !== "rm_exhibition") await next();
    if (signal.aborted) return;
    if (!root.RBC27FieldMatchReady(away, home))
      await root.RBC27EnsureOnlineMatchField(away, home, "home");
    if (signal.aborted) return;
    root.gml_Script_s_set_up_uniforms_exhibition(m, m);
    if ([away, home].some((uid, i) => Number(root.ds_map_find_value(m.gmlteam[i], "uid")) !== uid))
      throw Error("Teams unavailable");
    root.gml_Script_btn_click_Exhibition_Play(m, m);
    // The engine's quarter is 2 + op_matchlength minutes, set on the temporary master.
    m.gmlop_matchlength = minutes - 2;
    while (!signal.aborted && !inMatch()) await next();
  }

  function setup(newLink, done) {
    link = newLink;
    hosting = link.hosting;
    finish = done;
    lastScore = null;
    turn = lastPad = artSequence = noticeUntil = 0;
    pauses = [PAUSES, PAUSES];
    activeAt = Date.now();
    const css = document.createElement("style");
    css.id = "rbo-match-css"; css.textContent = CSS;
    document.head.appendChild(css);
    root.addEventListener("blur", release);
  }
  function fromGuest(msg) {
    if (msg.type === "act") {
      if (["pause", "resume", "claim", "quit"].includes(msg.a)) ask(2, msg.a);
      return;
    }
    if (msg.turn !== turn || hold || paused() || !inMatch()) return;
    if (role === "defense" && Number(controller().gmlpossession) === 1) {
      if (msg.type === "key" ? guestKey(msg.code, msg.down === true) : input.play(msg)) touched("defense");
    } else if (role === "offense" && Number(controller().gmlpossession) === 0) {
      if (msg.type === "pad" && Number.isSafeInteger(msg.seq) && msg.seq > lastPad &&
          Number.isFinite(msg.x) && Number.isFinite(msg.y)) {
        lastPad = msg.seq;
        stick.x = Math.max(-1, Math.min(1, msg.x));
        stick.y = Math.max(-1, Math.min(1, msg.y));
      } else if (msg.type === "switch") swap();
      else if (msg.type === "pick" && Number.isFinite(msg.x) && Number.isFinite(msg.y)) choose(msg.x, msg.y);
    }
  }

  root.RBUMatch = {
    picture, score, liveBall,
    async host(newLink, picks, stream, signal, live, done, minutes = 2) {
      setup(newLink, done);
      install();
      await stage(picks, signal, minutes);
      if (signal.aborted) return;
      await stream.startDrawing();
      if (signal.aborted) return;
      input = root.RBURemote.receiver(canvas());
      link.onmessage = fromGuest;
      root.RBC27PlayBanner?.share((d) => link?.send({ type: "banner", d }));
      tick();
      live();
    },
    guest(newLink, video, live, done) {
      setup(newLink, done);
      input = root.RBURemote.send(video, link, () => ({ role: screen ? "menu" : role, turn }));
      let count = PAUSES;
      function reveal() {
        if (link === newLink && role !== "menu" && video.readyState >= 2) live();
      }
      video.onplaying = reveal;
      link.onmessage = (msg) => {
        if (msg.type === "role" && ["offense", "defense"].includes(msg.role) && Number.isSafeInteger(msg.turn) && msg.turn > turn) {
          setRole(msg.role);
          turn = msg.turn;
          buttons(count);
          reveal();
          waitBox(theyChoose && role === "defense", root.RBURemote.videoBox(video));
        } else if (msg.type === "choosing") {
          theyChoose = msg.on === true;
          waitBox(theyChoose && role === "defense", root.RBURemote.videoBox(video));
        } else if (msg.type === "hold") {
          if (msg.hold && (typeof msg.hold.mine !== "boolean" || !Number.isSafeInteger(msg.hold.left))) return;
          if (msg.hold && !screen) release();
          count = Number(msg.mine) || 0;
          buttons(count);
          holdScreen(msg.hold, count, Number(msg.theirs) || 0, action);
        } else if (msg.type === "art" && msg.turn === turn && Number.isSafeInteger(msg.seq) && msg.seq > artSequence && role === "offense") {
          artSequence = msg.seq;
          if (Array.isArray(msg.d) && msg.d.every((a) => Array.isArray(a) && ["a", "d", "l"].includes(a[0]) &&
              a.length === ({ a: 7, d: 6, l: 8 })[a[0]] && a.slice(1).every(Number.isFinite) &&
              (a[0] === "l" ? a[5] : a[3]) >= 0))
            drawArt(msg.d, root.RBURemote.videoBox(video));
        } else if (msg.type === "banner") root.RBC27PlayBanner?.remote(msg.d, video);
        else if (msg.type === "score" && Array.isArray(msg.points) && msg.points.length === 2 &&
            msg.points.every(Number.isSafeInteger)) lastScore = msg.points;
        else if (msg.type === "note") say(String(msg.text).slice(0, 60));
        else if (msg.type === "wait") {
          say("PAUSE BETWEEN PLAYS");
          setTimeout(() => { if (link === newLink) say(role === "offense" ? "YOUR BALL" : "DEFENSE"); }, 1500);
        } else if (msg.type === "over") finish(msg.winner, String(msg.reason).slice(0, 40), msg.score);
      };
    },
    stop() {
      if (!link) return;
      link.onmessage = null;
      root.RBC27PlayBanner?.share(null);
      root.RBC27PlayBanner?.remote(null);
      cancelAnimationFrame(frame);
      clearTimeout(resetQuit);
      root.removeEventListener("blur", release);
      document.documentElement.classList.remove("rbo-paused");
      setRole("menu");
      input?.remove?.();
      input = null;
      quit?.remove(); pauseKey?.remove();
      quit = pauseKey = null;
      panel(null);
      say("");
      document.getElementById("rbo-match-css")?.remove();
      theyChoose = false;
      waitBox(false);
      link = finish = hold = null;
      hosting = false;
      if (match) {
        if (stopped()) toggle();
        const m = root.RBC27.master();
        if (root.global.rbCollegeExhibition) root.rb_college_exh_exit(m, m);
        root.RBC27H2HGameplay = match = null;
      }
    },
  };
})(window);
