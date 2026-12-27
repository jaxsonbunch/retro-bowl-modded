// The game draws almost everything from a few sprite sheets and never asks for
// one again if a download fails, which leaves black boxes where players should
// be. So they are fetched up front, retried, and handed to the engine as local
// copies. The game does not start without all of them.
(function () {
  "use strict";
  // A page opened straight from disk cannot fetch; it loads them the old way.
  if (location.protocol === "file:") return;
  var TRIES = 5;
  var ready = {};
  function load(n, attempt) {
    var url = "html5game/RetroBowl_texture_" + n + ".png" + (attempt ? "?retry=" + attempt : "");
    var abort = new AbortController();
    var timer = setTimeout(function () { abort.abort(); }, 45000);
    return fetch(url, { signal: abort.signal }).then(function (response) {
      if (!response.ok) throw new Error(response.status);
      return response.blob();
    }).then(function (blob) {
      // A network filter can answer with its own page instead of the image.
      return blob.slice(0, 4).arrayBuffer().then(function (head) {
        if (new Uint8Array(head)[1] !== 80) throw new Error("not an image");
        ready[n] = URL.createObjectURL(blob);
      });
    }).finally(function () { clearTimeout(timer); }).catch(function (error) {
      if (attempt + 1 >= TRIES) throw error;
      return new Promise(function (done) { setTimeout(done, 1000 * (attempt + 1)); })
        .then(function () { return load(n, attempt + 1); });
    });
  }
  var src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
  Object.defineProperty(HTMLImageElement.prototype, "src", {
    configurable: true,
    enumerable: true,
    get: src.get,
    set: function (value) {
      var page = /RetroBowl_texture_(\d)\.png/.exec(String(value));
      src.set.call(this, page && ready[page[1]] ? ready[page[1]] : value);
    }
  });
  window.RBUTextures = Promise.all([0, 1, 2, 3].map(function (n) { return load(n, 0); }))
    .catch(function (error) {
      var box = document.createElement("div");
      box.setAttribute("role", "alert");
      box.style.cssText = "position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;" +
        "align-items:center;justify-content:center;gap:5vmin;background:#3b2850;color:#fff;" +
        "font:4vmin RBUBoot,monospace;text-align:center;padding:5vmin";
      box.innerHTML = "<div>THE GAME DID NOT FINISH DOWNLOADING<br>CHECK YOUR CONNECTION</div>" +
        '<button style="font:inherit;color:#fff;background:none;border:.8vmin solid #fff;padding:2vmin 6vmin;cursor:pointer">TRY AGAIN</button>';
      box.querySelector("button").onclick = function () { location.reload(); };
      (document.body || document.documentElement).appendChild(box);
      throw error;
    });
})();
