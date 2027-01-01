/*
 * Big plays: a tab with the player's face and numbers slides up out of the
 * scorebug for touchdowns, interceptions and sacks. A scorer also does a
 * celebration made from the game's own sprites while the picture zooms in on
 * him. It only reads the match and never takes a tap, so tapping still skips.
 */
(function (root) {
  'use strict';
  if (!root?.document || root.RBC27TouchdownCard) return;
  const doc = root.document;
  const SKIN = [[93, 51, 36], [217, 160, 102], [238, 195, 154]];
  let shown = null, lastPlay = null, lastDance = null, thrownPlay = null;

  const read = (map, key) => root.ds_map_find_value(map, key);
  const num = (map, key) => Number(read(map, key)) || 0;
  const list = value => (value && value.length >= 3 ? value : null);
  // The engine keeps colours as [blue, green, red] fractions.
  const rgb = (value, fallback) => list(value) && value[2] >= 0
    ? [value[2], value[1], value[0]].map(v => Math.round(v * 255)) : fallback;
  
  /* ---------- the dances ---------- */
  // Every frame is one of the game's own sprites, so the uniform shader paints
  // it like any other player. The football is always on screen: in his hands
  // in the "ball" versions of the sheets, or the game's own loose ball.
  const CELL_W = 64, CELL_H = 48, ORIGIN_X = 32, ORIGIN_Y = 45, FRAME_MS = 125;
  
  // A step: the pose, its frame, height, quarter turns, sideways shift, facing,
  // and where the loose ball is (x from his feet, height, spin frame).
  const n = (pose, frame, {rise = 0, turn = 0, slide = 0, flip = false, ball = null} = {}) =>
    ({pose, frame, rise, turn, slide, flip, ball});
  const hold = (count, step) => Array(count).fill(step);

  // Pieces the dances are built from. The ball is part of every frame: in his
  // hands, or lying where he spiked it.
  const SPOT = [6, 0, 0];
  const spike = () => [...hold(2, n('stand_ball', 0)), ...hold(3, n('spike', 0)), n('spike', 1), ...hold(2, n('spike', 2))];
  const down = (pose, frame, extra = {}) => n(pose, frame, {...extra, ball: SPOT});
  const run = (count, move) => Array.from({length: count}, (_, i) => n('run_ball', i % 6, move(i)));
  // A turn in the air: quarter turns with the height to go with them.
  const flip = (heights, way = 1, slide = () => 0) => heights.map((rise, i) =>
    n('jump', 1, {rise, turn: way * 90 * ((i + 1) % 4), slide: slide(i)}));
  // Every dance finishes on his feet: the last frame stays up until a tap.
  const land = () => [...hold(2, n('getup_ball', 0)), ...hold(2, n('getup_ball', 1)), n('stand_ball', 0)];
  const crouch = () => [n('stand_ball', 0), ...hold(2, n('stand_ball', 1))];
  const raise = () => hold(4, n('firstdown_kneel', 1));

  const DANCES = {
    'BIG SPIKE': () => [...spike()],
    'SPIKE AND POINT': () => [...spike(), down('firstdown', 1), down('firstdown', 2), down('firstdown', 3),
      ...hold(5, down('firstdown', 4))],
    'SPIKE AND FLEX': () => [...spike(), ...[0, 1, 0, 1, 0, 1].flatMap(f => hold(2, down('celebrate', f))),
      ...hold(2, down('celebrate', 0))],
    'SPIKE AND HOP': () => [...spike(), ...[0, 1, 2].flatMap(() => [down('celebrate', 1), down('celebrate', 0, {rise: 3}),
      down('celebrate', 0, {rise: 6}), down('celebrate', 0, {rise: 3})]), down('celebrate', 0)],
    'BACKFLIP': () => [...crouch(), ...flip([7, 13, 11, 4]), ...land()],
    'DOUBLE BACKFLIP': () => [...crouch(), ...flip([7, 13, 17, 19, 19, 17, 12, 4]), ...land()],
    'FRONT FLIP': () => [...run(4, i => ({slide: -12 + i * 3})), ...flip([8, 14, 12, 4], -1), ...land()],
    'CARTWHEELS': () => [n('stand_ball', 0, {slide: -14}), ...[1, 2, 3, 0, 1, 2, 3, 0].map((q, i) =>
      n('jump', 1, {turn: q * 90, slide: -11 + i * 3, rise: q === 2 ? 3 : 1})), ...hold(2, n('stand_ball', 0, {slide: 11}))],
    'SPIN MOVE': () => [...Array.from({length: 16}, (_, i) => n('stand_ball', i % 2 ? 2 : 0, {flip: i % 4 > 1,
      rise: i % 4 === 2 ? 1 : 0})), ...raise()],
    'HIGH STEP': () => [...run(20, i => ({slide: -12 + i, rise: i % 3 === 1 ? 3 : 0})), ...raise().map(step => ({...step, slide: 8}))],
    'MOONWALK': () => [...run(18, i => ({slide: -10 + i, flip: true})), ...hold(4, n('stand_ball', 0, {slide: 8, flip: true}))],
    'THE STRUT': () => [...Array.from({length: 10}, (_, i) => n('qb_walk', i >> 1 & 1, {slide: -8 + i * 2})),
      ...Array.from({length: 10}, (_, i) => n('qb_walk', i >> 1 & 1, {slide: 10 - i * 2, flip: true})), n('stand_ball', 0, {slide: -8})],
    'HEISMAN': () => [...run(6, i => ({slide: -8 + i})), ...hold(10, n('jump', 1, {rise: -5, slide: -2})),
      n('stand_ball', 0, {slide: -2})],
    'SUPERMAN': () => [...run(5, i => ({slide: -14 + i * 3})), n('dive_ball', 0, {rise: 5, slide: -1}),
      n('dive_ball', 0, {rise: 10, slide: 2}), ...hold(3, n('dive_ball', 0, {rise: 12, slide: 4})),
      n('dive_ball', 0, {rise: 7, slide: 7}), n('dive_ball', 1, {rise: 2, slide: 9}), ...hold(2, n('dive_ball', 2, {slide: 10})),
      ...land().map(step => ({...step, slide: 10}))],
    'BELLY SLIDE': () => [n('run_ball', 1, {slide: -10}), n('run_ball', 2, {slide: -8}), n('run_ball', 4, {slide: -6}),
      n('dive_ball', 0, {rise: 3, slide: -4}), n('dive_ball', 0, {rise: 4, slide: -1}), n('dive_ball', 1, {rise: 1, slide: 2}),
      n('dive_ball', 2, {slide: 5}), n('dive_ball', 2, {slide: 7}), ...hold(3, n('dive_ball', 2, {slide: 8})),
      ...land().map(step => ({...step, slide: 8}))],
    'THE WORM': () => [n('stand_ball', 1, {slide: -10}), ...Array.from({length: 15}, (_, i) =>
      n('dive_ball', [0, 1, 2][i % 3], {slide: -9 + i, rise: [3, 1, 0][i % 3]})), ...land().map(step => ({...step, slide: 6}))],
    'HEADSPIN': () => [...crouch(), ...Array.from({length: 14}, (_, i) =>
      n('jump', 1, {turn: 180, rise: 1, flip: i % 2 === 1})), ...flip([6, 8, 6, 1]), ...land()],
    'TIMBER': () => [...hold(5, n('stand_ball', 0)), n('stand_ball', 0, {turn: 90, rise: 4}),
      ...hold(6, n('dive_ball', 2)), ...land()],
    'HYPE JUMP': () => [false, true, false].flatMap(way => [n('stand_ball', 0, {flip: way}), n('stand_ball', 1, {flip: way}),
      n('jump_catch_ball', 1, {rise: 3, flip: way}), n('jump_catch_ball', 2, {rise: 9, flip: way}),
      n('jump_catch_ball', 3, {rise: 4, flip: way})]).concat(raise()),
    'KING OF THE END ZONE': () => [...run(4, i => ({slide: -6 + i * 2})), ...hold(2, n('stand_ball', 1)),
      ...hold(6, n('firstdown_kneel', 0)), ...hold(12, n('firstdown_kneel', 1))]
  };

  // The sheet names for this player: college balls have stripes ("2" sheets),
  // and linemen-sized players have their own bulky and thin sheets.
  function sheetName(pose, look) {
    const two = look.striped;
    const base = {jump: two ? 'jump2' : 'jump', spike: two ? 'spike2' : 'spike', kick2: 'kick2'}[pose] ||
      (two ? pose.replace(/_ball$/, '_ball2') : pose);
    const sized = 'spr_' + base + look.size;
    return root.JSON_game?.Sprites.some(sprite => sprite?.pName === sized) ? sized : 'spr_' + base;
  }
  const spriteName = index => String(root.sprite_get_name?.(index) || '');
  function lookOf(holder, ball) {
    const worn = spriteName(holder.sprite_index);
    const loose = spriteName(ball?.sprite_index);
    const striped = /ball2|jump2|spike2/.test(worn);
    return {striped, size: worn.match(/_(bulky|thin)$/)?.[0] || '',
      loose: /^spr_ball\d$/.test(loose) ? loose : striped ? 'spr_ball2' : 'spr_ball1'};
  }

  // The game's own texture pages, loaded once.
  const sheets = {};
  function sheet(entry) {
    if (entry.texture?.naturalWidth) return entry.texture;
    const file = root.JSON_game.Textures?.[entry.tp];
    if (!file) return null;
    if (!sheets[file]) {
      const hit = root.performance?.getEntriesByType('resource')
        .find(r => r.name.split('?')[0].endsWith('/' + file));
      sheets[file] = new root.Image();
      sheets[file].src = hit?.name || new URL('html5game/' + file, doc.baseURI).href;
    }
    return sheets[file].complete && sheets[file].naturalWidth ? sheets[file] : null;
  }
  function native(name, frame) {
    const sprite = root.JSON_game?.Sprites.find(s => s?.pName === name);
    const frames = sprite?.TPEntryIndex || [];
    const entry = root.JSON_game?.TPageEntries[frames[frame % (frames.length || 1)]];
    const image = entry && sheet(entry);
    if (!image) return null;
    const art = doc.createElement('canvas');
    art.width = Math.max(entry.ow || sprite.width || 16, (entry.XOffset || 0) + entry.w);
    art.height = Math.max(entry.oh || sprite.height || 16, (entry.YOffset || 0) + entry.h);
    art.getContext('2d').drawImage(image, entry.x, entry.y, entry.w, entry.h, entry.XOffset || 0, entry.YOffset || 0, entry.w, entry.h);
    return {art, x: sprite.xOrigin, y: sprite.yOrigin};
  }

  // One horizontal strip per dance and look, also registered as a game sprite.
  const baked = {};
  function bake(name, look = {striped: false, size: '', loose: 'spr_ball1'}) {
    const key = [name, look.striped, look.size, look.loose].join('|');
    if (baked[key]) return baked[key];
    const steps = DANCES[name]();
    const strip = doc.createElement('canvas');
    strip.width = CELL_W * steps.length; strip.height = CELL_H;
    const g = strip.getContext('2d');
    g.imageSmoothingEnabled = false;
    for (let i = 0; i < steps.length; i++) {
      const {pose, frame, rise, turn, slide, flip, ball} = steps[i];
      const body = native(sheetName(pose, look), frame);
      const loose = ball && native(look.loose, ball[2]);
      if (!body || (ball && !loose)) return null; // still loading
      g.save();
      g.translate(i * CELL_W + ORIGIN_X + slide, ORIGIN_Y - rise);
      if (flip) g.scale(-1, 1);
      if (turn) {
        // Quarter turns about the middle of the body keep every pixel whole.
        g.translate(0, -8); g.rotate(-turn * Math.PI / 180); g.translate(0, 8);
      }
      g.drawImage(body.art, -body.x, -body.y);
      g.restore();
      if (ball) {
        g.drawImage(loose.art, i * CELL_W + ORIGIN_X + ball[0] - Math.ceil(loose.art.width / 2),
          ORIGIN_Y - ball[1] - loose.art.height + 1);
      }
    }
    const id = root.sprite_add?.(strip.toDataURL(), steps.length, false, false, ORIGIN_X, ORIGIN_Y);
    return (baked[key] = {strip, frames: steps.length, id});
  }

  /* ---------- the scorer ---------- */
  // The game's own face sprite, recoloured the way its shader does it.
  function face(canvas, scorer, redraw) {
    const game = root.JSON_game, map = scorer.map;
    if (!game || map == null) return false;
    const skin = num(map, 'skin'), row = num(map, 'face_y'), set = num(map, 'face_set');
    const line = skin === 0 ? [1, 2, 3, 4, 5, 6, 6, 7, 8][row] : row + 1;
    const name = `spr_${['dark', 'mix', 'light'][skin]}_00${line}${['', '_co', '_co_s'][set] || ''}`;
    const sprite = game.Sprites.find(s => s?.pName === name);
    const frames = sprite?.TPEntryIndex || [];
    const entry = game.TPageEntries[frames[num(map, 'face_x') % (frames.length || 1)]];
    if (!entry?.w) return false;
    let image = entry.texture?.naturalWidth ? entry.texture : null;
    if (!image) {
      const file = game.Textures?.[entry.tp];
      if (!file) return false;
      const hit = root.performance?.getEntriesByType('resource')
        .find(r => r.name.split('?')[0].endsWith('/' + file));
      image = new root.Image();
      image.onload = redraw;
      image.src = hit?.name || new URL('html5game/' + file, doc.baseURI).href;
      if (!image.complete) return true;
    }
    const w = Math.max(entry.ow || sprite.width || 32, (entry.XOffset || 0) + entry.w);
    const h = Math.max(entry.oh || sprite.height || 32, (entry.YOffset || 0) + entry.h);
    canvas.width = w; canvas.height = h;
    const g = canvas.getContext('2d');
    g.drawImage(image, entry.x, entry.y, entry.w, entry.h, entry.XOffset || 0, entry.YOffset || 0, entry.w, entry.h);
    const kit = scorer.kit, swap = {'255,0,0': kit.helmet, '158,158,158': kit.mask,
      '0,255,0': kit.shirt, '255,0,255': kit.pants, '0,0,255': kit.skin};
    const data = g.getImageData(0, 0, w, h), p = data.data;
    for (let i = 0; i < p.length; i += 4) {
      const to = p[i + 3] && swap[`${p[i]},${p[i + 1]},${p[i + 2]}`];
      if (to) { p[i] = to[0]; p[i + 1] = to[1]; p[i + 2] = to[2]; }
    }
    g.putImageData(data, 0, 0);
    return true;
  }

  const POSITION = {1: 'QB', 2: 'RB', 3: 'TE', 4: 'WR'};
  function describe(c, holder) {
    const map = holder.gmlpmap != null && holder.gmlpmap >= 0 && root.ds_map_exists?.(holder.gmlpmap, 'lname')
      ? holder.gmlpmap : null;
    const side = holder.gmloffense ? Number(c.gmlpossession) : 1 - Number(c.gmlpossession);
    const tag = String(holder.gmlpos_name || '');
    const name = map != null ? `${read(map, 'fname') || ''} ${read(map, 'lname') || ''}`.trim()
      : tag.replace(/\s*\[.*\]$/, '');
    const kit = {
      shirt: rgb(holder.gmlshirt, [40, 70, 160]), helmet: rgb(holder.gmlhelmet, [200, 200, 210]),
      pants: rgb(holder.gmlpants, [235, 235, 235]), mask: rgb(holder.gmlmask, [158, 158, 158]),
      socks: rgb(holder.gmlsocks1, [235, 235, 235]),
      skin: SKIN[map != null ? num(map, 'skin') : 1] || SKIN[1], cleats: [35, 35, 40]
    };
    kit.trim = rgb(holder.gmlstripe, kit.helmet);
    return {map, kit, name: name || 'TOUCHDOWN',
      position: map != null ? POSITION[num(map, 'position')] || '' : (tag.match(/\[(.*)\]/)?.[1] || 'DEF'),
      team: String(c.gmlteam_name?.[side] || '')};
  }

  /* ---------- the tab ---------- */
  // A tab that slides up out of the scorebug: the player's face and numbers in
  // the broadcast's own pixel font. It is tucked behind the bug, so it reads as
  // part of it.
  const FONT = {cw: 'RBCBounce', abc: 'RBCBounce', espn: 'RBCBounce', cbs: 'RBCBounce', fox: 'RBCRasterForge'};
  // Sizes are in the scorebug's own pixels, so the tab is exactly as chunky as
  // the bug under it. Play is stopped while it is up, so it is big: the face,
  // then his name over what he did.
  const TAB_H = 116, SKIRT = 8, PAD = 18, HEAD = 112, TOP = 7;

  const hex = value => {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(value || ''));
    return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) : null;
  };
  const css = c => `rgb(${c.map(Math.round).join(',')})`;
  const shade = (c, k) => c.map(v => v * k);

  // What happened, next to his name.
  function statLine(s) {
    const map = s.scorer.map;
    const stat = key => Math.round(num(map, 'stat_' + key));
    if (s.kind === 'INTERCEPTION') return 'INTERCEPTION';
    if (s.kind === 'SACK') return map != null && stat('sacks') > 1 ? `SACK  ${stat('sacks')}` : 'SACK';
    if (map == null || s.defense) return 'TOUCHDOWN';
    const yards = stat(s.thrown ? 'yards' : 'rush_yards');
    const scores = stat(s.thrown ? 'touchdowns' : 'rush_touchdowns');
    return `${yards} YDS  ${Math.max(1, scores)} TD`;
  }

  // Draws the tab `tall` pixels high (plus the part hidden behind the bug) and
  // returns how wide it came out.
  function paintTab(s, canvas, most) {
    const bug = root.RBCScorebug, team = bug.sides()?.[s.side];
    const family = FONT[bug.style] || 'RBCPixelPurl';
    const words = s.scorer.name.split(' ');
    let name = (words.length > 1 ? `${words[0][0]}. ${words.slice(1).join(' ')}` : words[0]).toUpperCase();
    const stats = statLine(s), art = s.portrait?.width ? s.portrait : team?.logo;
    let g = canvas.getContext('2d');
    const measure = (text, size) => { g.font = bug.font(size, family); return Math.ceil(g.measureText(text).width); };
    const head = art?.width ? HEAD + 16 : 0;
    const room = most - PAD * 2 - head;
    const fit = (text, size) => { while (size > 16 && measure(text, size) > room) size--; return size; };
    // A narrow spot: his last name alone, rather than small print.
    if (measure(name, 38) > room && words.length > 1) name = words.slice(1).join(' ').toUpperCase();
    const nameSize = fit(name, 54), statSize = fit(stats, 44);
    const width = Math.min(most, PAD * 2 + head +
      Math.max(measure(name, nameSize), measure(stats, statSize), 190));
    canvas.width = width; canvas.height = TAB_H + SKIRT;
    g = canvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    const color = hex(team?.color) || [40, 60, 120];
    const shape = inset => {
      g.beginPath();
      g.moveTo(inset, TAB_H + SKIRT);
      g.lineTo(inset, 10 + inset / 2); g.arcTo(inset, inset, 10 + inset, inset, 10);
      g.lineTo(width - 10 - inset, inset); g.arcTo(width - inset, inset, width - inset, 10 + inset, 10);
      g.lineTo(width - inset, TAB_H + SKIRT);
      g.closePath();
    };
    // The same team-colour-to-black fade as the bug's own panels.
    const fade = g.createLinearGradient(0, 0, width, 0);
    const dark = [8, 9, 13];
    fade.addColorStop(s.side ? 1 : 0, css(color));
    fade.addColorStop(.5, css(shade(color, .45)));
    fade.addColorStop(s.side ? 0 : 1, css(dark));
    shape(0); g.fillStyle = css(shade(color, .9).map((v, i) => Math.min(255, v + [50, 50, 50][i]))); g.fill();
    shape(4); g.fillStyle = fade; g.fill();
    // A gold lip along the top, to catch the eye.
    g.save(); shape(0); g.clip(); g.fillStyle = '#ffd54a'; g.fillRect(0, 0, width, TOP); g.restore();
    g.textBaseline = 'middle'; g.textAlign = 'left';
    let x = PAD;
    if (art?.width) {
      // Head and shoulders only.
      const scale = HEAD / art.width;
      const rows = Math.min(art.height, (TAB_H - TOP - 3) / scale);
      g.drawImage(art, 0, 0, art.width, rows, x, TAB_H - rows * scale, art.width * scale, rows * scale);
      x += head;
    }
    const line = (text, size, y, colour) => {
      g.font = bug.font(size, family);
      g.fillStyle = 'rgba(0,0,0,.65)'; g.fillText(text, x + 3, y + 3);
      g.fillStyle = colour; g.fillText(text, x, y);
    };
    line(name, nameSize, TAB_H * .36, '#ffffff');
    line(stats, statSize, TAB_H * .75, '#ffd54a');
    return width;
  }

  // Where the bug's art is, column by column, and the flat stretches of its top
  // edge. Logos and pop-ups stick up above that edge and rounded ends drop below
  // it; a tab only sits on the flat.
  function bugShape(box) {
    const live = doc.getElementById('rbc-scorebug');
    const {width, height} = live, data = live.getContext('2d').getImageData(0, 0, width, height).data;
    const top = new Array(width).fill(-1);
    for (let x = 0; x < width; x++) for (let y = 0; y < height; y++) {
      if (data[(y * width + x) * 4 + 3] >= 128) { top[x] = y; break; }
    }
    // The bar itself: the widest unbroken stretch, so stray pixels don't count.
    let x0 = 0, x1 = 0;
    for (let x = 0, from = null; x <= width; x++) {
      if (x < width && top[x] >= 0) { if (from === null) from = x; continue; }
      if (from !== null && x - from > x1 - x0) { x0 = from; x1 = x; }
      from = null;
    }
    if (x1 <= x0) return null;
    // The edge height most of the bar shares.
    const near = Math.max(2, Math.round(height * .04));
    const tops = top.slice(x0, x1);
    const count = level => tops.filter(y => Math.abs(y - level) <= near).length;
    const base = [...new Set(tops)].reduce((best, y) => count(y) > count(best) ? y : best, tops[0]);
    // Room for a tab: not where a logo or pop-up stands tall, nor where the
    // bar has curved away underneath.
    const rise = height * .07, drop = height * .2, runs = [];
    for (let x = x0, from = null; x <= x1; x++) {
      const open = x < x1 && base - top[x] <= rise && top[x] - base <= drop;
      if (open && from === null) from = x;
      if (!open && from !== null) { runs.push([from, x]); from = null; }
    }
    const sx = box.width / width, sy = box.height / height;
    return {left: box.left + x0 * sx, width: (x1 - x0) * sx, tuck: box.top + base * sy + 3,
      runs: runs.map(([a, b]) => [box.left + a * sx, box.left + b * sx])};
  }

  // The open stretch on his team's half, as far out toward its side as it goes.
  function seat(bug, side, unit) {
    const middle = bug.left + bug.width / 2, size = ([a, b]) => b - a;
    const widest = runs => runs.slice().sort((p, q) => size(q) - size(p))[0];
    const halves = bug.runs.map(([a, b]) => side ? [Math.max(a, middle), b] : [a, Math.min(b, middle)]);
    const half = widest(halves.filter(run => size(run) > 0));
    if (half && size(half) >= 230 * unit) return half;
    const any = widest(bug.runs);
    if (any && size(any) >= 230 * unit) return any;
    return side ? [middle, bug.left + bug.width] : [bug.left, middle];
  }

  // Repainted now and then, because logos, the face and the art can arrive late.
  function placeTab(s) {
    const box = root.RBCScorebug?.box?.();
    if (!box) { s.el.hidden = true; return false; }
    if (Date.now() - s.painted_at < 250) return !s.el.hidden;
    s.painted_at = Date.now();
    const bug = bugShape(box);
    if (!bug) { s.el.hidden = true; return false; }
    const live = doc.getElementById('rbc-scorebug'), canvas = s.el.firstChild;
    // Screen size of one scorebug pixel. Some bugs are drawn at two or more
    // times that density.
    const unit = bug.width / (live.width / Math.max(1, Math.round(live.width / 744)));
    const [from, to] = seat(bug, s.side, unit), gap = Math.round(4 * unit);
    // Never squeezed small by a narrow gap between logos: it may overlap them.
    const wide = paintTab(s, canvas, Math.max(500, Math.floor(Math.min(bug.width * .6, to - from - 2 * gap) / unit)));
    const width = Math.round(wide * unit), height = Math.round(TAB_H * unit);
    canvas.style.width = width + 'px';
    canvas.style.height = Math.round((TAB_H + SKIRT) * unit) + 'px';
    const left = Math.round(Math.max(bug.left, Math.min(bug.left + bug.width - width, s.side ? to - width - gap : from + gap)));
    s.el.hidden = false;
    Object.assign(s.el.style, {left: left + 'px', top: bug.tuck - height + 'px', width: width + 'px', height: height + 1 + 'px'});
    return true;
  }

  function makeTab(s) {
    const el = doc.createElement('div');
    el.id = 'rbc-touchdown-card';
    el.hidden = true;
    // Over the scorebug, so a logo never covers it; it stops at the bar's top
    // edge, which is what it slides out of.
    el.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;overflow:hidden';
    const canvas = doc.createElement('canvas');
    canvas.style.cssText = 'display:block;image-rendering:pixelated;transform:translateY(100%);transition:transform .42s cubic-bezier(.2,.85,.3,1.18)';
    el.appendChild(canvas);
    doc.body.appendChild(el);
    return el;
  }
  function raiseTab(s) {
    if (s.up || s.el.hidden) return;
    s.up = true;
    void s.el.firstChild.offsetWidth; // start the slide from below
    s.el.firstChild.style.transform = 'translateY(0)';
    // A flash as it lands, and a second one, so it is seen.
    s.el.firstChild.animate?.([{filter: 'brightness(1)'}, {filter: 'brightness(2.3)', offset: .12},
      {filter: 'brightness(1)', offset: .35}, {filter: 'brightness(1.9)', offset: .55}, {filter: 'brightness(1)'}],
      {duration: 950, delay: 340});
  }
  function dropTab(el) {
    el.removeAttribute('id');
    el.firstChild.style.transition = 'transform .22s ease-in';
    el.firstChild.style.transform = 'translateY(100%)';
    root.setTimeout(() => el.remove(), 260);
  }

  // Zoom with the game's own camera, so it stays sharp pixel art and the other
  // player sees it online too. The game keeps aiming the camera every step, so
  // while the celebration runs our aim replaces its aim.
  let lens = null, game = null;
  function hookCamera() {
    if (game || typeof root.camera_set_view_size !== 'function') return !!game;
    const size = root.camera_set_view_size, pos = root.camera_set_view_pos;
    game = {size, pos, w: 0, h: 0, x: 0, y: 0};
    root.camera_set_view_size = (camera, w, h) => {
      if (lens?.camera === camera) { game.w = w; game.h = h; return size(camera, lens.w, lens.h); }
      return size(camera, w, h);
    };
    root.camera_set_view_pos = (camera, x, y) => {
      if (lens?.camera === camera) { game.x = x; game.y = y; return pos(camera, lens.x, lens.y); }
      return pos(camera, x, y);
    };
    return true;
  }
  const mix = (from, to, t) => from + (to - from) * t;
  // Slow away and slow to a stop, both ways.
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const ZOOM = 1.5, IN_MS = 1100, OUT_MS = 550;
  function frame(x, y, w, h) {
    Object.assign(lens, {x, y, w, h});
    game.size(lens.camera, w, h);
    game.pos(lens.camera, x, y);
  }
  function zoom(s) {
    if (!(s.dancing || s.dove) || !hookCamera()) return;
    if (!lens || lens.leaving) {
      const camera = root.g_pBuiltIn?.view_camera?.[0];
      const x = root.camera_get_view_x?.(camera), y = root.camera_get_view_y?.(camera);
      const w = root.camera_get_view_width?.(camera), h = root.camera_get_view_height?.(camera);
      if (![x, y, w, h].every(Number.isFinite) || !w || !h) return;
      if (!lens) Object.assign(game, {x, y, w, h});
      lens = {camera, x, y, w, h, from: {x, y, w, h}, since: Date.now(), aim: s.holder.x, aimY: s.holder.y};
    }
    const eased = ease(Math.min(1, (Date.now() - lens.since) / IN_MS));
    const w = game.w / ZOOM, h = game.h / ZOOM;
    // Follow him with a little give, so a step or a hop doesn't shake the picture.
    lens.aim = mix(lens.aim, s.holder.x, .08); lens.aimY = mix(lens.aimY, s.holder.y, .08);
    // Never past the ends of the field, where there is nothing to show.
    const room = Number(root.g_pBuiltIn.room_width) || Infinity;
    // He sits a third of the way down, clear of the tab along the bottom.
    frame(mix(lens.from.x, Math.max(0, Math.min(room - w, lens.aim - w / 2)), eased),
      mix(lens.from.y, Math.max(0, Math.min(game.h - h + 70, lens.aimY - h * .4)), eased),
      mix(lens.from.w, w, eased), mix(lens.from.h, h, eased));
  }
  // Ease back to wherever the game is aiming by then.
  function unzoom() {
    if (!lens || lens.leaving) return;
    const out = lens, from = {x: out.x, y: out.y, w: out.w, h: out.h}, since = Date.now();
    out.leaving = true;
    const step = () => {
      if (lens !== out) return;
      const p = Math.min(1, (Date.now() - since) / OUT_MS), eased = ease(p);
      frame(mix(from.x, game.x, eased), mix(from.y, game.y, eased), mix(from.w, game.w, eased), mix(from.h, game.h, eased));
      if (p < 1 && root.room_get_name(root.g_pBuiltIn.get_current_room()) === 'rm_match') root.requestAnimationFrame(step);
      else { lens = null; game.size(out.camera, game.w, game.h); game.pos(out.camera, game.x, game.y); }
    };
    root.requestAnimationFrame(step);
  }

  function show(c, holder, ball, thrown, kind = 'TOUCHDOWN') {
    hide();
    const scorer = describe(c, holder);
    const portrait = doc.createElement('canvas');
    const s = {c, ball, holder, kind, thrown, scorer, painted_at: 0,
      defense: !holder.gmloffense,
      side: holder.gmloffense ? Number(c.gmlpossession) : 1 - Number(c.gmlpossession),
      start: Date.now(), play: c.gmlplaystart_time};
    const paint = () => { s.painted_at = 0; return face(portrait, scorer, paint); };
    s.portrait = paint() ? portrait : null;
    // Only a touchdown gets a dance: after a pick or a sack the game goes on.
    if (kind === 'TOUCHDOWN') {
      const names = Object.keys(DANCES).filter(key => key !== lastDance);
      s.dance = lastDance = names[Math.floor(Math.random() * names.length)];
      s.look = lookOf(holder, ball);
    }
    s.el = makeTab(s);
    shown = s;
    tick();
  }

  function live(s) {
    const {c} = s;
    if (root.RBC27?.controller?.() !== c ||
      root.room_get_name(root.g_pBuiltIn.get_current_room()) !== 'rm_match') return false;
    // A pick or a sack: long enough to read, and gone once the next play starts.
    if (s.kind !== 'TOUCHDOWN') return Date.now() - s.start < (c.gmlplaystart_time === s.play ? 8000 : 4500);
    return Number(c.gmlstate) === 2 && c.gmlplaystart_time === s.play &&
      Number(s.ball.gmlstate) === 6 && Date.now() - s.start < 9000;
  }

  // On the field: he stops in the end zone and dances where he stands.
  function frameNow(s, moves) {
    return s.danceStart ? Math.min(moves.frames - 1, Math.floor((Date.now() - s.danceStart) / FRAME_MS)) : 0;
  }
  // Diving or being brought down: the game's own animation finishes the score.
  const DOWNED = [4, 5, 8, 10];
  function perform(s, moves) {
    const p = s.holder;
    if (p.marked || s.dove) return;
    if (!s.dancing) {
      if (DOWNED.includes(Number(p.gmlanim))) { s.dove = true; return; }
      if (!(moves.id >= 0) || !root.sprite_exists?.(moves.id)) return;
      // Let him carry it into the end zone first.
      if (!(p.x < 250 || p.x > 2350) && Date.now() - s.start < 1200) return;
      s.dancing = true; s.danceStart = Date.now();
      s.ballSeen = s.ball.visible; s.sprite = p.sprite_index; s.image = p.image_index; s.imageSpeed = p.image_speed;
      root.gml_Script_s_set_anim?.(p, p, 0);
    }
    p.speed = 0; p.gmljforce = 0;
    p.gmlz = 0; p.gmlzvel = 0; // no hanging in the air from a hurdle or a jump
    p.sprite_index = moves.id; p.image_speed = 0; p.image_index = frameNow(s, moves);
    s.ball.visible = false; // the football is already in the dance frames
  }
  function settle(s) {
    if (!s.dancing) return;
    s.ball.visible = s.ballSeen;
    if (s.holder.marked) return;
    s.holder.sprite_index = s.sprite;
    s.holder.image_index = s.image;
    s.holder.image_speed = s.imageSpeed;
  }

  function hide() {
    if (!shown) return;
    settle(shown);
    unzoom();
    dropTab(shown.el);
    shown = null;
  }

  function tick() {
    const s = shown;
    if (!s) return;
    if (!live(s)) return hide();
    const tabbed = placeTab(s);
    if (tabbed) raiseTab(s);
    if (s.kind !== 'TOUCHDOWN') return;
    const moves = bake(s.dance, s.look);
    if (moves) { perform(s, moves); zoom(s); }
    // The tab says it already; drop the plain TOUCHDOWN banner. Online the
    // other player only gets the game picture, so it stays for them.
    if (tabbed && !root.RBC27Online?.busy) for (const msg of root.GetWithArray(root.YYASSET_REF(0x71)) || []) {
      if (msg.gmlflash && msg.gmlcol === 65535) msg.visible = false;
    }
  }

  // The defender who got there: the closest one to the passer.
  function sacker(qb) {
    let best = null, near = 80;
    for (const p of root.GetWithArray(root.YYASSET_REF(0x6d)) || []) {
      if (!p || p.gmldead || p.gmlpmap == null || p.gmlpmap === -4) continue;
      const d = Math.hypot(p.x - qb.x, p.y - qb.y);
      if (d < near) { best = p; near = d; }
    }
    return best;
  }

  function watch() {
    const R = root.RBC27, D = root.RBDefense;
    const c = R?.controller?.();
    const ball = c && D && Number(c.gmlstate) === 2 ? D.ball() : null;
    const play = c?.gmlplaystart_time, state = ball ? Number(ball.gmlstate) : -1;
    if (state === 3) thrownPlay = play; // in the air
    // One tab for each thing that happens: 6 score, 9 interception, 11 sack.
    const key = `${play}:${state}`;
    if ((state === 6 || state === 9 || state === 11) && key !== lastPlay) {
      const holder = ball.gmlholder && ball.gmlholder !== -4 && root.GetWithArray(ball.gmlholder)?.[0];
      // Not for kicks, conversions or practice.
      const kick = Number(c.gmlkicking);
      const skip = Number(c.gmldown) === 6 || c.rbCpuTwoPointLive || kick === 1 || kick === 2 ||
        R.master()?.gmlgamepractice || root.RBC27CareerStart?.practice?.();
      if (holder && !skip) {
        lastPlay = key;
        if (state === 9) show(c, holder, ball, false, 'INTERCEPTION');
        else if (state === 11) {
          const by = holder.gmloffense && sacker(holder);
          if (by) show(c, by, ball, false, 'SACK');
        } else if (!(D.liveSnap && D.playing(c) && !D.realTouchdown(c, ball))) {
          show(c, holder, ball, thrownPlay === play);
        }
      }
    }
    tick();
  }

  const loop = () => {
    try { watch(); } catch (error) { hide(); console.warn('touchdown card', error); }
    root.requestAnimationFrame(loop);
  };
  root.requestAnimationFrame(loop);
  root.RBC27TouchdownCard = {dances: Object.keys(DANCES), show, hide, bake,
    // For testing: swap the dance that is playing.
    force: name => {
      if (!shown || !DANCES[name]) return;
      shown.dance = lastDance = name; shown.danceStart = shown.dancing ? Date.now() : 0;
    },
    active: () => !!shown,
    state: () => shown && {dance: shown.dance, dancing: !!shown.dancing, look: shown.look}};
})(typeof window !== 'undefined' ? window : null);
