/*
 * CFP broadcast. Owns the mirrored artwork and FBS playoff eligibility.
 * Uses scorebug.js for live game data, logos, fonts and score animation.
 * Online: both players use the host's broadcast choice.
 */
(function (root) {
  'use strict';
  if (!root?.RBC27 || root.RBC27CFP) return;
  const R = root.RBC27;
  R.feature({id:'cfpScorebug', area:'ui', name:'CFP scorebug', default:true, online:'both'});

  // Keep the original layer coordinates. The bottom rule occupies rows 68–70.
  const HALF = 771, WIDTH = HALF * 2, HEIGHT = 113, VISIBLE_HEIGHT = 71;
  const FADE_MS = 240;
  const files = {
    backing:'backing', colors:'colors', overlay:'Overlay', second:'Second_Overlay',
    indicatorColor:'indicatorcolor', indicatorOverlay:'indicatoroverlay',
    lining:'lining', indicator:'indicator', timeout:'timeouts'
  };
  const art = {};
  const halves = [null, null];
  function isPlayoff(controller, manager, mapGet) {
    if (!manager || manager.rbHS || R.online() || root.global?.gmlexhibition ||
        root.global?.rbCollegeExhibition || !root.rb_crowd_match_context) return false;
    const teams = controller?.gmlteam;
    if (!teams || teams.length < 2) return false;
    for (const team of [teams[0], teams[1]]) {
      const conf = Number(mapGet(team, 'conference'));
      if (!(conf > 0 && root.RBC27Conferences?.level(conf, mapGet(team, 'uid')) >= 2)) return false;
    }
    // The native resolver validates the week and both teams, and uses the
    // actual fixture instead of the stadium or the broadcast's bowl name.
    const match = root.rb_crowd_match_context(controller, controller, manager, teams[1], teams[0]);
    const id = Number(match?.cid), round = match?.cat;
    if (!Number.isInteger(id)) return false;
    if (id >= 3100 && id <= 3107) return round === 'r1';
    if (id >= 3110 && id <= 3117) return round === 'r1' || round === 'r2';
    // New Year's bowls rotate between rounds. In the four-team format
    // four of those same IDs are ordinary access bowls (category b).
    if (id < 1000 || id > 3006 || id % 1000 > 6) return false;
    return id % 1000 === 0 ? round === 'f' : round === 'qf' || round === 'sf';
  }

  // Shape the fades once, in the original half's coordinates. The opposite
  // half uses the same masks after mirroring.
  function ramp(x, start, end) {
    const t = Math.max(0, Math.min(1, (x - start) / (end - start)));
    return t * t * (3 - 2 * t);
  }

  function prepare(key, img, imageToCanvas) {
    if (key === 'colors') return imageToCanvas(img);
    if (!['overlay', 'lining', 'indicator', 'indicatorColor'].includes(key)) return img;
    const canvas = imageToCanvas(img);
    const ctx = canvas.getContext('2d');
    const frame = ctx.getImageData(0, 0, HALF, HEIGHT);
    const d = frame.data;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i+3]) continue;
      const x = (i / 4) % HALF;
      if (key === 'overlay') {
        // Darken the bright end of the multiply gradient. Keep the black
        // score wells and the transparent outside edge intact.
        const v = d[i] / 255;
        d[i] = d[i+1] = d[i+2] = 255 * v * (1 - 0.19 * v);
      } else if (key === 'lining') {
        // Follow the slanted gap between the reflection and the narrow trim.
        const y = Math.floor(i / 4 / HALF);
        if (y < 68 && x < 388 + (y - 26) / 4) d[i+3] *= 0.26;
      } else {
        // Fade the outer rail and dissolve the inner end into the clock
        // panel. Keep the arrow itself at full strength.
        d[i+3] *= ramp(x, 35, 490) * (1 - ramp(x, 676, HALF - 1));
      }
    }
    ctx.putImageData(frame, 0, 0);
    return canvas;
  }

  async function load(loadImage, imageToCanvas) {
    await Promise.all(Object.entries(files).map(async ([key, file]) => {
      const img = await loadImage('html5game/cfp/' + file + '.png');
      if (img.naturalWidth !== HALF || img.naturalHeight !== HEIGHT)
        throw new Error('Unexpected CFP half dimensions for ' + file);
      art[key] = prepare(key, img, imageToCanvas);
    }));
    // The black multiply imprint disappears on black jerseys. Keep the
    // exact same silhouette for a low-opacity highlight on dark kits.
    art.highlight = imageToCanvas(art.second);
    const ctx = art.highlight.getContext('2d');
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, HALF, HEIGHT);
  }

  function tint(primary, jersey, makeCanvas) {
    const frame = art.colors.getContext('2d').getImageData(0, 0, HALF, HEIGHT);
    const d = frame.data;
    // Pink #E500FF and red #FF0000 differ by a full blue channel.
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i+3]) continue;
      const pink = d[i+2] / 255;
      // Matte the pink wing against black before multiply. A translucent
      // destination would let the grayscale overlay wash out the team color.
      const wing = (i / 4) % HALF < 392;
      const shade = wing ? 1 - (1 - d[i+3] / 255) ** 2 : 1;
      for (let c = 0; c < 3; c++) d[i+c] = (jersey[c] + (primary[c] - jersey[c]) * pink) * shade;
      if (wing) d[i+3] = 255;
    }
    const canvas = makeCanvas(HALF, HEIGHT);
    canvas.getContext('2d').putImageData(frame, 0, 0);
    return canvas;
  }

  function possessionLayer(color, makeCanvas) {
    const mask = makeCanvas(HALF, VISIBLE_HEIGHT);
    const fill = mask.getContext('2d');
    // Multiply on opaque color before masking so white overlay pixels
    // cannot spill into the backing along the translucent edges.
    fill.fillStyle = color;
    fill.fillRect(0, 0, HALF, VISIBLE_HEIGHT);
    fill.globalCompositeOperation = 'multiply';
    fill.globalAlpha = 0.55;
    fill.drawImage(art.indicatorOverlay, 0, 0);
    fill.globalAlpha = 1;
    fill.globalCompositeOperation = 'destination-in';
    fill.drawImage(art.indicatorColor, 0, 0);
    const layer = makeCanvas(HALF, VISIBLE_HEIGHT);
    const ctx = layer.getContext('2d');
    ctx.globalAlpha = 0.68;
    ctx.drawImage(mask, 0, 0);
    ctx.globalAlpha = 1;
    ctx.drawImage(art.indicator, 0, 0);
    return layer;
  }

  function layers(side, team, makeCanvas, rgb) {
    const key = [team.color, team.jersey].join('/');
    if (halves[side]?.key === key) return halves[side];
    const canvas = makeCanvas(HALF, VISIBLE_HEIGHT);
    const ctx = canvas.getContext('2d');
    const primary = rgb(team.color);
    const jersey = rgb(team.jersey) || primary;
    ctx.drawImage(art.backing, 0, 0);
    // The backing stops at row 24 before the main strip starts on row 26.
    // Continue its last shaded row only up to the raised center panel.
    ctx.drawImage(art.backing, 0, 24, 653, 1, 0, 25, 653, 1);
    ctx.drawImage(tint(primary, jersey, makeCanvas), 0, 0);
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(art.overlay, 0, 0);
    const dark = 0.2126 * jersey[0] + 0.7152 * jersey[1] + 0.0722 * jersey[2] < 110;
    ctx.globalCompositeOperation = dark ? 'screen' : 'multiply';
    ctx.globalAlpha = dark ? 0.028 : 0.06;
    ctx.drawImage(dark ? art.highlight : art.second, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(art.lining, 0, 0);
    // The indicator fill does not overlap the crest texture or bottom rule.
    // Cache it with the arrow so a turnover needs only two opacity changes.
    halves[side] = {key, canvas, indicator:possessionLayer(team.color, makeCanvas)};
    return halves[side];
  }

  function homeOpacity(state, now) {
    const target = state.current.downPossession;
    const fade = state.cfp.fade;
    if (!fade) {
      state.cfp.fade = {from:target, to:target, start:now, last:now, active:false};
      return target;
    }
    if (!fade.active && fade.to === target) return target;
    // Timer paints use performance.now(), while a queued animation frame
    // can carry an earlier timestamp. Never run a transition backwards.
    now = Math.max(fade.last, now);
    fade.last = now;
    const amount = ramp(now, fade.start, fade.start + FADE_MS);
    const value = fade.from + (fade.to - fade.from) * amount;
    if (target !== fade.to) {
      // A second turnover can reverse the fade before it has finished.
      state.cfp.fade = {from:value, to:target, start:now, last:now, active:true};
    } else if (amount === 1) fade.active = false;
    return value;
  }

  function teamLabel(ctx, side, team, rank, record, font) {
    const parts = [
      [rank == null ? '' : String(rank), 29],
      [team.name.toUpperCase(), 40],
      [record.split(' ')[0], 29]
    ].filter(([s]) => s);
    const gap = 8;
    let width = gap * (parts.length - 1);
    for (const part of parts) {
      ctx.font = font(part[1], 'RBCBounce');
      const m = ctx.measureText(part[0]);
      part.push(m.width, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
      width += m.width;
    }
    // Keep short labels near the crest. Long ones grow toward the sideline.
    const scale = Math.min(1, 328 / width);
    const center = Math.min(260, 356 - width * scale / 2);
    ctx.save();
    ctx.translate(side ? WIDTH - center : center, 47);
    ctx.scale(scale, 1);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff';
    ctx.shadowColor = '#000';
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 1;
    let x = -width / 2;
    for (const [label, size, w, y] of parts) {
      ctx.font = font(size, 'RBCBounce');
      ctx.fillText(label, x, y);
      x += w + gap;
    }
    ctx.restore();
  }

  function draw(state, now, {makeCanvas, rgb, font, drawText, drawLogo, drawScore}) {
    const {ctx, current:g} = state;
    const scale = state.element.width / WIDTH;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, WIDTH, VISIBLE_HEIGHT);
    const home = homeOpacity(state, now);
    for (let side = 0; side < 2; side++) {
      const team = side ? g.home : g.away;
      ctx.save();
      if (side) { ctx.translate(WIDTH, 0); ctx.scale(-1, 1); }
      const half = layers(side, team, makeCanvas, rgb);
      ctx.drawImage(half.canvas, 0, 0);
      ctx.globalAlpha = side ? home : 1 - home;
      if (ctx.globalAlpha > 0) ctx.drawImage(half.indicator, 0, 0);
      // Source rows 29–36 move to 33–40, 43–50 and 53–60, centered at y=47.
      for (let i = 0; i < 3; i++) {
        ctx.globalAlpha = i < g.cfpTimeouts[side] ? 1 : 0.24;
        ctx.drawImage(art.timeout, 536, 28, 25, 10, 536, 32 + i * 10, 25, 10);
      }
      ctx.restore();
      const range = (a, b) => side ? [WIDTH - b, WIDTH - a] : [a, b];
      drawLogo(state.logos[side], range(423, 491), 26, 68, 0, 2);
      teamLabel(ctx, side, team, state.ranks[side], g.records[side], font);
      // The tip of the arrow is centered at x=598.5 in the source half.
      drawScore(range(560, 637), side ? g.homeScore : g.awayScore, state.scoreRolls[side], now,
        {centerInk:true, centerY:48, color:'#fff', fontSize:72, maxHeight:39, clipTop:29, windowHeight:39});
    }
    ctx.save();
    ctx.shadowColor = '#000';
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 1;
    drawText(g.down.toUpperCase(), [666, WIDTH - 666], 19, '#fff', 'RBCBounce', 41, {maxHeight:29});
    drawText([g.quarterText.toUpperCase(), g.clock].filter(Boolean).join('  '),
      [665, WIDTH - 665], 52, '#fff', 'RBCBounce', 41, {maxHeight:30});
    ctx.restore();
  }

  // Rasterize type and crests at 2x before fitting the full strip to the screen.
  root.RBC27CFP = {isPlayoff, load, draw, size:[WIDTH * 2, VISIBLE_HEIGHT * 2]};
})(typeof window !== 'undefined' ? window : null);
