/* With no internet there is nobody to play, so every Online button greys out. */
(function (root) {
  'use strict';
  const doc = root.document, page = doc.documentElement;
  const style = doc.createElement('style');
  style.textContent = 'html.rbu-offline :is([data-online],[data-tab="online"]){opacity:.4;filter:grayscale(1);pointer-events:none}';
  doc.head.appendChild(style);
  const check = () => page.classList.toggle('rbu-offline', root.navigator.onLine === false);
  root.addEventListener('online', check);
  root.addEventListener('offline', check);
  check();
})(window);
