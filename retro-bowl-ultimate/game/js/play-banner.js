/*
 * The match's calls (TOUCHDOWN, INCOMPLETE, SACKED and the rest) in a
 * box like the game's own messages, in place of the game's plain text.
 * It only reads the game's message and hides its drawing: the message still
 * lives and dies on the game's own timer, and nothing here takes a tap.
 */
(function (root) {
  'use strict';
  const doc = root?.document;
  if (!doc || root.RBC27PlayBanner) return;
  const GOLD = '#ffd54a', WHITE = '#ffffff';
  let shown = null;

  const style = doc.createElement('style');
  // Drawn like the game's own message boxes: one flat colour, a one-pixel
  // darker edge, notched corners and the pixel font. --p is one game pixel.
  style.textContent = `
#rbc-play-banner{position:fixed;z-index:2147483646;pointer-events:none;display:flex;justify-content:center}
#rbc-play-banner .plate{display:flex;align-items:center;gap:calc(var(--p)*5);padding:calc(var(--p)*4) calc(var(--p)*8);white-space:nowrap;
  background:var(--fill);border:var(--p) solid rgba(0,0,0,.35);
  clip-path:polygon(0 var(--p),var(--p) var(--p),var(--p) 0,calc(100% - var(--p)) 0,calc(100% - var(--p)) var(--p),100% var(--p),
    100% calc(100% - var(--p)),calc(100% - var(--p)) calc(100% - var(--p)),calc(100% - var(--p)) 100%,var(--p) 100%,var(--p) calc(100% - var(--p)),0 calc(100% - var(--p)))}
#rbc-play-banner .words{display:flex;flex-direction:column;align-items:center;gap:calc(var(--p)*2);line-height:1}
#rbc-play-banner b{font:1em RBCOperator8,monospace;color:var(--ink)}
#rbc-play-banner small{font:.55em RBCOperator8,monospace;color:#fff}
#rbc-play-banner canvas{height:1.4em;width:auto;image-rendering:pixelated}`;
  doc.head.appendChild(style);

  const hex = value => (/^#?[0-9a-f]{6}$/i.test(String(value || '')) ? '#' + String(value).replace('#', '') : '#26315c');

  function hide() {
    if (!shown) return;
    shown.el.remove();
    shown = null;
  }

  function build(text, sub, col, c) {
    const bug = root.RBCScorebug, team = bug?.sides?.()?.[Number(c.gmlpossession)];
    const el = doc.createElement('div');
    el.id = 'rbc-play-banner';
    const plate = el.appendChild(doc.createElement('div'));
    plate.className = 'plate';
    // The game's own colour code for the call: yellow is good news, red bad.
    plate.style.setProperty('--ink', col === 65535 ? GOLD : WHITE);
    plate.style.setProperty('--fill', col === 255 ? '#8c1c24' : hex(team?.color));
    const logo = () => {
      const source = team?.logo;
      if (!source?.width) return;
      const canvas = doc.createElement('canvas');
      canvas.width = source.width; canvas.height = source.height;
      canvas.getContext('2d').drawImage(source, 0, 0);
      plate.appendChild(canvas);
    };
    logo();
    const words = plate.appendChild(doc.createElement('div'));
    words.className = 'words';
    words.appendChild(doc.createElement('b')).textContent = text;
    if (sub) words.appendChild(doc.createElement('small')).textContent = sub;
    doc.body.appendChild(el);
    return el;
  }

  // Across the game picture, above the play, and never wider than it.
  function place(el) {
    const view = doc.getElementById('canvas')?.getBoundingClientRect();
    if (!view?.width) return;
    let size = Math.max(16, Math.round(Math.min(view.height * .06, view.width * .05)));
    Object.assign(el.style, {left: view.left + 'px', width: view.width + 'px',
      top: Math.round(view.top + view.height * .16) + 'px', fontSize: size + 'px'});
    el.style.setProperty('--p', Math.max(2, Math.round(view.width / 480)) + 'px');
    const plate = el.firstChild;
    while (size > 14 && plate.offsetWidth > view.width - 8) el.style.fontSize = --size + 'px';
  }

  function watch() {
    const c = root.RBC27?.controller?.();
    // Online the other player only receives the game picture, so the game's
    // own text stays for both.
    const on = c && !root.RBC27Online?.busy && typeof root.GetWithArray === 'function' &&
      root.room_get_name(root.g_pBuiltIn.get_current_room()) === 'rm_match';
    const messages = on ? (root.GetWithArray(root.YYASSET_REF(0x71)) || []).filter(m => m?.gmltext) : [];
    const msg = messages[messages.length - 1];
    messages.forEach(m => { m.visible = false; });
    if (!msg || Number(c.gmlstate) === 10) return hide(); // 10: paused
    const text = String(msg.gmltext), sub = String(msg.gmlsub_text || '');
    const key = `${msg.id}|${text}|${sub}`;
    if (shown?.key !== key) {
      hide();
      shown = {key, el: build(text, sub, Number(msg.gmlcol), c)};
    }
    place(shown.el);
  }

  // Hidden the moment the game makes a message, so its plain text never gets
  // a frame on screen before the banner takes over.
  const create = root.instance_create_layer;
  if (typeof create === 'function') {
    root.instance_create_layer = function () {
      const made = create.apply(this, arguments);
      try {
        if (!root.RBC27Online?.busy && root.yyGetInt32(arguments[3]) === 0x71 &&
            root.room_get_name(root.g_pBuiltIn.get_current_room()) === 'rm_match')
          (root.GetWithArray(made) || []).forEach(message => { message.visible = false; });
      } catch (error) { console.warn('play banner', error); }
      return made;
    };
  }

  const loop = () => {
    try { watch(); } catch (error) { hide(); console.warn('play banner', error); }
    root.requestAnimationFrame(loop);
  };
  root.requestAnimationFrame(loop);
  root.RBC27PlayBanner = {active: () => !!shown, text: () => shown?.key || null};
})(typeof window !== 'undefined' ? window : null);
