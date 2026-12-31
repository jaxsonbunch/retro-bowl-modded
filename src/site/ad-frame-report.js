(function () {
  var box = document.querySelector("[id^='container-']");
  if (box) {
    // The native banner sizes itself, so the page is told how tall it is.
    var last = 0;
    var measure = function () {
      var height = box.offsetHeight;
      if (!box.childElementCount || !height || height === last) return;
      last = height;
      parent.postMessage({ slotHeight: height }, "*");
      parent.postMessage("slot-rendered", "*");
    };
    new MutationObserver(measure).observe(box, { childList: true, subtree: true, attributes: true });
    new ResizeObserver(measure).observe(box);
    return measure();
  }
  var drawn = "body > :not(script)";
  var tell = function () {
    parent.postMessage("slot-rendered", "*");
  };
  if (document.querySelector(drawn)) return tell();
  new MutationObserver(function (_, observer) {
    if (document.querySelector(drawn)) {
      observer.disconnect();
      tell();
    }
  }).observe(document, { childList: true, subtree: true });
})();
