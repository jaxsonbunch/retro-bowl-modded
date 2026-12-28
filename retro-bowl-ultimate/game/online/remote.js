// Remote play over an RBUNet link. One device runs the game; the other sees it
// and sends its touches back, so the two can never fall out of step.
(function (root) {
  "use strict";
  const TYPES = ["pointerdown", "pointermove", "pointerup", "pointercancel"];
  const MOUSE = { pointerdown: "mousedown", pointermove: "mousemove", pointerup: "mouseup", pointercancel: "mouseup" };

  // Guest: report touches on the video as fractions of the picture, 0 to 1.
  function send(video, link) {
    let down = false;
    const listen = (e) => {
      if (e.type === "pointerdown") { down = true; video.setPointerCapture?.(e.pointerId); }
      if (!down) return;
      if (e.type === "pointerup" || e.type === "pointercancel") down = false;
      const box = video.getBoundingClientRect();
      // The video is letterboxed inside its element.
      const scale = Math.min(box.width / video.videoWidth, box.height / video.videoHeight);
      const w = video.videoWidth * scale, h = video.videoHeight * scale;
      const x = (e.clientX - box.left - (box.width - w) / 2) / w;
      const y = (e.clientY - box.top - (box.height - h) / 2) / h;
      link.send({ type: e.type, x, y });
      e.preventDefault();
    };
    video.style.touchAction = "none";
    for (const t of TYPES) video.addEventListener(t, listen);
    return () => { for (const t of TYPES) video.removeEventListener(t, listen); };
  }

  // Host: play the guest's touch on the game canvas.
  function play(canvas, msg) {
    if (!TYPES.includes(msg?.type) || !Number.isFinite(msg.x) || !Number.isFinite(msg.y)) return;
    const box = canvas.getBoundingClientRect();
    const at = (v, size) => Math.max(0, Math.min(1, v)) * size;
    const init = { bubbles: true, cancelable: true, button: 0, buttons: /up|cancel/.test(msg.type) ? 0 : 1,
      clientX: box.left + at(msg.x, box.width), clientY: box.top + at(msg.y, box.height) };
    canvas.dispatchEvent(new PointerEvent(msg.type, { ...init, pointerId: 1, pointerType: "mouse", isPrimary: true }));
    canvas.dispatchEvent(new MouseEvent(MOUSE[msg.type], init));
  }
  root.RBURemote = { send, play };
})(window);
