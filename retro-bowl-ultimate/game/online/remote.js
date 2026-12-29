// All touches use coordinates inside the actual picture, excluding black bars.
(function (root) {
  "use strict";
  function videoBox(video) {
    if (!video.videoWidth || !video.videoHeight) return null;
    const box = video.getBoundingClientRect();
    const k = Math.min(box.width / video.videoWidth, box.height / video.videoHeight);
    if (!k) return null;
    const width = video.videoWidth * k, height = video.videoHeight * k;
    return { left: box.left + (box.width - width) / 2, top: box.top + (box.height - height) / 2, width, height };
  }
  const clamp = (v) => Math.max(0, Math.min(1, v));

  // One finger owns a throw. A second finger, the defense, and letterbox taps
  // cannot move or release it. Always send the last position reliably.
  function send(video, link, state) {
    let id = null, gesture = 0, sequence = 0, last;
    const emit = (type, x, y) => {
      last = { x, y };
      link.send({ type, x, y, gesture, seq: ++sequence, turn: state().turn }, type === "pointermove");
    };
    function reset() {
      if (id !== null) emit("pointercancel", last.x, last.y);
      id = null;
    }
    function listen(e) {
      const { role, turn } = state();
      const box = videoBox(video);
      if (!box) return reset();
      const x = (e.clientX - box.left) / box.width, y = (e.clientY - box.top) / box.height;
      if (e.type === "pointerdown") {
        if (id !== null || e.button !== 0 || x < 0 || x > 1 || y < 0 || y > 1) return;
        if (role === "defense") return link.send({ type: "pick", x, y, turn });
        if (role !== "offense") return;
        id = e.pointerId;
        gesture++;
        video.setPointerCapture?.(id);
      }
      if (id !== e.pointerId) return;
      e.preventDefault();
      if (e.type === "lostpointercapture" || e.type === "pointercancel") return reset();
      emit(e.type, clamp(x), clamp(y));
      if (e.type === "pointerup") id = null;
    }
    const events = ["pointerdown", "pointermove", "pointerup", "pointercancel", "lostpointercapture"];
    for (const t of events) video.addEventListener(t, listen);
    root.addEventListener("blur", reset);
    return { reset, remove() {
      reset();
      root.removeEventListener("blur", reset);
      for (const t of events) video.removeEventListener(t, listen);
    } };
  }

  // GameMaker samples the button once per step. Even when the network delivers
  // an entire tap/throw at once, let the game see down, aim and up separately.
  function receiver(canvas) {
    let down = null, position = null, pending = [], seq = 0, sampled = true;
    function dispatch(type, point) {
      const box = canvas.getBoundingClientRect();
      const init = { bubbles: true, cancelable: true, button: 0,
        buttons: type === "pointerup" || type === "pointercancel" ? 0 : 1,
        clientX: box.left + point.x * box.width, clientY: box.top + point.y * box.height };
      canvas.dispatchEvent(new PointerEvent(type, { ...init, pointerId: 1, pointerType: "mouse", isPrimary: true }));
      const mouse = type === "pointerdown" ? "mousedown" : type === "pointermove" ? "mousemove" : "mouseup";
      canvas.dispatchEvent(new MouseEvent(mouse, init));
    }
    function pump() {
      if (!sampled || !pending.length) return;
      const point = pending.shift();
      dispatch(point.type, point);
      position = point.type === "pointerup" ? null : point;
      sampled = false;
    }
    function step() { sampled = true; pump(); }
    function reset() {
      if (position) dispatch("pointercancel", position);
      position = down = null;
      pending = [];
      seq = 0;
      sampled = true;
    }
    function play(msg) {
      if (!Number.isFinite(msg.x) || !Number.isFinite(msg.y) || !Number.isSafeInteger(msg.gesture) ||
          !Number.isSafeInteger(msg.seq) || msg.seq <= seq) return false;
      const point = { type: msg.type, x: clamp(msg.x), y: clamp(msg.y) };
      if (msg.type === "pointerdown") {
        if (down !== null || pending.length > 6) return false;
        down = msg.gesture;
      } else {
        if (down !== msg.gesture) return false;
        if (msg.type === "pointercancel") { reset(); return true; }
        if (msg.type !== "pointermove" && msg.type !== "pointerup") return false;
        // Keep only the newest unsampled movement. A lost final movement
        // is recovered from the reliable release packet.
        if (pending.at(-1)?.type === "pointermove") pending.pop();
        if (msg.type === "pointerup") {
          const prev = pending.at(-1) || position;
          if (prev && (prev.x !== point.x || prev.y !== point.y))
            pending.push({ ...point, type: "pointermove" });
          down = null;
        }
      }
      seq = msg.seq;
      pending.push(point);
      pump();
      return true;
    }
    return { play, step, reset };
  }
  root.RBURemote = { send, receiver, videoBox };
})(window);
