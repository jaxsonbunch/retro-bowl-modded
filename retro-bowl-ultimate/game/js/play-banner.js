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

  // What one box shows. `who` is the player behind a touchdown, pick or sack:
  // the box then wears his team's colour and shows his face and numbers.
  function describe(msg, c, who) {
    const team = root.RBCScorebug?.sides?.()?.[who ? who.side : Number(c.gmlpossession)];
    const col = Number(msg.gmlcol), source = who?.face || team?.logo;
    return {text: String(msg.gmltext), sub: String(msg.gmlsub_text || ''), detail: who?.detail || '',
      // The game's own colour code for the call: yellow is good news, red bad.
      gold: col === 65535, fill: col === 255 && !who ? '#8c1c24' : hex(team?.color),
      face: !!who?.face, img: source?.width ? source : null};
  }

  // img is a canvas from this game, or a picture sent by the online host.
  function build(d) {
    const el = doc.createElement('div');
    el.id = 'rbc-play-banner';
    const plate = el.appendChild(doc.createElement('div'));
    plate.className = 'plate';
    plate.style.setProperty('--ink', d.gold ? GOLD : WHITE);
    plate.style.setProperty('--fill', d.fill);
    if (d.img) {
      const canvas = doc.createElement('canvas');
      const draw = source => {
        canvas.width = source.width; canvas.height = source.height;
        canvas.getContext('2d').drawImage(source, 0, 0);
      };
      if (typeof d.img === 'string') {
        const picture = new root.Image();
        picture.onload = () => draw(picture);
        picture.src = d.img;
        canvas.width = canvas.height = 1;
      } else draw(d.img);
      if (d.face) canvas.style.height = '2.4em';
      plate.appendChild(canvas);
    }
    const words = plate.appendChild(doc.createElement('div'));
    words.className = 'words';
    words.appendChild(doc.createElement('b')).textContent = d.text;
    for (const line of [d.detail, d.sub]) {
      if (line) words.appendChild(doc.createElement('small')).textContent = line;
    }
    doc.body.appendChild(el);
    return el;
  }

  // Across the game picture, above the play, and never wider than it.
  function place(el, view) {
    if (!view?.width) return;
    let size = Math.max(16, Math.round(Math.min(view.height * .06, view.width * .05)));
    Object.assign(el.style, {left: view.left + 'px', width: view.width + 'px',
      top: Math.round(view.top + view.height * .16) + 'px', fontSize: size + 'px'});
    el.style.setProperty('--p', Math.max(2, Math.round(view.width / 480)) + 'px');
    const plate = el.firstChild;
    while (size > 14 && plate.offsetWidth > view.width - 8) el.style.fontSize = --size + 'px';
  }

  // Online, the friend only receives the host's game picture, which has no
  // page elements in it. The host sends what the box says; the friend draws it.
  let share = null, shared = null, remote = null, spent = null;
  function tell(key, d) {
    if (!share || key === shared) return;
    shared = key;
    let img = null;
    // A team logo is a picture and a face is a canvas: both go as a PNG.
    if (d?.img) try {
      const copy = doc.createElement('canvas');
      copy.width = d.img.width; copy.height = d.img.height;
      copy.getContext('2d').drawImage(d.img, 0, 0);
      img = copy.toDataURL('image/png');
    } catch (error) { img = null; }
    share(d ? Object.assign({}, d, {img}) : null);
  }
  function receive(d) {
    const word = (v, n) => String(v || '').slice(0, n);
    return d && {text: word(d.text, 60), sub: word(d.sub, 80), detail: word(d.detail, 80), gold: d.gold === true,
      fill: hex(d.fill), face: d.face === true,
      img: typeof d.img === 'string' && d.img.startsWith('data:image/png;base64,') && d.img.length < 200000 ? d.img : null};
  }

  function show(key, d, view) {
    if (shown?.key !== key) {
      hide();
      shown = {key, el: build(d)};
    }
    place(shown.el, view);
  }

  function watch() {
    if (remote) {
      const view = root.RBURemote?.videoBox(remote.video);
      return view ? show(remote.key, remote.d, view) : hide();
    }
    const c = root.RBC27?.controller?.();
    const on = c && typeof root.GetWithArray === 'function' &&
      root.room_get_name(root.g_pBuiltIn.get_current_room()) === 'rm_match';
    const messages = on ? (root.GetWithArray(root.YYASSET_REF(0x71)) || []).filter(m => m?.gmltext) : [];
    messages.forEach(m => { m.visible = false; });
    let who = on ? root.RBC27TouchdownCard?.info?.() || null : null;
    let msg = messages[messages.length - 1];
    // One box per play. The game's "TOUCHDOWN!!!" and the player card are the
    // same news, so they share one title and one box from start to finish.
    if (who) {
      const same = !msg || who.kind === 'TOUCHDOWN' ||
        (who.kind === 'SACK' ? /SACK/i : /INTERCEPT|PICK/i).test(String(msg.gmltext));
      const play = who.kind + who.detail;
      if (!same) spent = play;
      if (same && spent !== play) {
        msg = {id: 'play', gmltext: who.kind + '!', gmlsub_text: '',
          gmlcol: who.kind === 'TOUCHDOWN' ? 65535 : 16777215};
      } else who = null; // a later call has replaced it: do not bring it back
    } else if (msg && /^TOUCHDOWN/i.test(String(msg.gmltext))) {
      msg = {id: 'play', gmltext: 'TOUCHDOWN!', gmlsub_text: msg.gmlsub_text, gmlcol: msg.gmlcol};
    }
    if (!msg || Number(c.gmlstate) === 10) { tell('', null); return hide(); } // 10: paused
    const d = describe(msg, c, who);
    const key = `${msg.id}|${d.text}|${d.sub}|${d.detail}|${d.face}`;
    show(key, d, doc.getElementById('canvas')?.getBoundingClientRect());
    tell(key, d);
  }

  // Hidden the moment the game makes a message, so its plain text never gets
  // a frame on screen before the banner takes over.
  const create = root.instance_create_layer;
  if (typeof create === 'function') {
    root.instance_create_layer = function () {
      const made = create.apply(this, arguments);
      try {
        if (root.yyGetInt32(arguments[3]) === 0x71 &&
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
  let sent = 0;
  root.RBC27PlayBanner = {active: () => !!shown, text: () => shown?.key || null,
    // Host: send(box or null) is called whenever the box changes.
    share(send) { share = send; shared = null; },
    // Friend: draw the host's box over the video.
    remote(d, video) {
      const box = receive(d);
      remote = box && video ? {d: box, video, key: 'remote' + ++sent} : null;
      if (!remote) hide();
    }};
})(typeof window !== 'undefined' ? window : null);
