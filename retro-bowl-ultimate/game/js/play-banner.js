/*
 * The match's calls (TOUCHDOWN, INCOMPLETE, SACKED and the rest) as a
 * broadcast banner in the mod's own style, in place of the game's plain text.
 * It only reads the game's message and hides its drawing: the message still
 * lives and dies on the game's own timer, and nothing here takes a tap.
 */
(function (root) {
  'use strict';
  const doc = root?.document;
  if (!doc || root.RBC27PlayBanner) return;
  const GOLD = '#ffd54a', RED = '#ff4b4b', WHITE = '#ffffff';
  let shown = null;

  const style = doc.createElement('style');
  style.textContent = `
#rbc-play-banner{position:fixed;z-index:2147483646;pointer-events:none;display:flex;align-items:center;justify-content:center;
  animation:rbc-band .28s cubic-bezier(.2,.9,.3,1) both}
#rbc-play-banner .plate{display:flex;align-items:center;gap:.28em;padding:.16em .55em .2em;white-space:nowrap;
  border-top:.07em solid var(--edge);border-bottom:.07em solid var(--edge);box-shadow:0 .12em .3em rgba(0,0,0,.45);
  clip-path:polygon(.3em 0,100% 0,calc(100% - .3em) 100%,0 100%);
  background:linear-gradient(90deg,var(--team) 0%,#12141c 45%,#080910 70%,var(--team) 100%)}
#rbc-play-banner .words{display:flex;flex-direction:column;align-items:center;line-height:1.05;
  animation:rbc-words .34s .08s cubic-bezier(.2,.9,.3,1.25) both}
#rbc-play-banner b{font:1em RBCBounce,sans-serif;color:var(--ink);text-shadow:.06em .06em 0 rgba(0,0,0,.7)}
#rbc-play-banner small{font:.38em RBCBounce,sans-serif;color:#fff;margin-top:.25em;letter-spacing:.08em}
#rbc-play-banner canvas{height:1.15em;width:auto;image-rendering:pixelated}
#rbc-play-banner.out{animation:rbc-out .18s ease-in forwards}
@keyframes rbc-band{from{opacity:0;transform:scaleX(.2)}to{opacity:1;transform:scaleX(1)}}
@keyframes rbc-words{from{opacity:0;transform:scale(1.7)}to{opacity:1;transform:scale(1)}}
@keyframes rbc-out{to{opacity:0;transform:translateX(12%)}}`;
  doc.head.appendChild(style);

  const hex = value => (/^#?[0-9a-f]{6}$/i.test(String(value || '')) ? '#' + String(value).replace('#', '') : '#26315c');

  function hide() {
    if (!shown) return;
    const el = shown.el;
    shown = null;
    el.removeAttribute('id');
    el.className = 'out';
    el.style.cssText += ';animation:rbc-out .18s ease-in forwards';
    root.setTimeout(() => el.remove(), 200);
  }

  function build(text, sub, col, c) {
    const bug = root.RBCScorebug, team = bug?.sides?.()?.[Number(c.gmlpossession)];
    const el = doc.createElement('div');
    el.id = 'rbc-play-banner';
    const plate = el.appendChild(doc.createElement('div'));
    plate.className = 'plate';
    // The game's own colour code for the call: yellow is good news, red bad.
    const ink = col === 65535 ? GOLD : col === 255 ? RED : WHITE;
    plate.style.setProperty('--ink', ink);
    plate.style.setProperty('--edge', col === 255 ? RED : GOLD);
    plate.style.setProperty('--team', col === 255 ? '#5c1118' : hex(team?.color));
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
    logo();
    doc.body.appendChild(el);
    return el;
  }

  // Across the game picture, above the play, and never wider than it.
  function place(el) {
    const view = doc.getElementById('canvas')?.getBoundingClientRect();
    if (!view?.width) return;
    let size = Math.max(22, Math.round(Math.min(view.height * .105, view.width * .075)));
    Object.assign(el.style, {left: view.left + 'px', width: view.width + 'px',
      top: Math.round(view.top + view.height * .13) + 'px', fontSize: size + 'px'});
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
