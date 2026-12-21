(function () {
  var drawn = "body > :not(script)";
  var tell = function () {
    parent.postMessage("slot-rendered", location.origin);
  };
  if (document.querySelector(drawn)) return tell();
  new MutationObserver(function (_, observer) {
    if (document.querySelector(drawn)) {
      observer.disconnect();
      tell();
    }
  }).observe(document, { childList: true, subtree: true });
})();
