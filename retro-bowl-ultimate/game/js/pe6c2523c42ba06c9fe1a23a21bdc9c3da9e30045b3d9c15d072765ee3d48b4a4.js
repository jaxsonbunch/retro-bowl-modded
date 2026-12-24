/* RBC27 helmet overlays v0.5 - sideline support + mask tolerance
 * Load directly after html5game/RetroBowl.js and before GameMaker_Init().
 * Optional mapping: html5game/helmet/helmet.csv, header UID,h,a,1,...,10.
 * RGB(255,0,0) -> the selected uniform's helmet color.
 * RGB(0,255,0) -> the selected uniform's logo color.
 * Other colors and transparency are preserved, and pixels stay sharp.
 * RetroBowl.js is intentionally left untouched.
 */
(function () {
  'use strict';

  var BASE = 'html5game/helmet/';
  var mappings = new Map();
  var originals = new Map(); // file -> {state, canvas} (or loading/failed)
  var colored = new Map();   // file|helmet|logo -> {id, lastUse} (hot draw lookups do not reinsert)
  var MAX_COLORED_SPRITES = 48; // bound GameMaker-generated sprites over long dynasties
  var cacheClock = 0, cacheHits = 0, cacheMisses = 0, cacheEvictions = 0;
  var releasedTextureRefs = 0, spriteCreateErrors = 0;
  var MAX_TRACKED_FRAMES = 800, MAX_NEIGHBOR_FRAMES = 480;
  var warned = new Set();
  var ready = false;
  var headFrameCache = new Map(); // sprite/frame -> original GameMaker head pixels
  var neighborFrameCache = new Map(); // sprite/frame -> nearest tracked frame position
  var trackingFailures = 0;
  var trackingHits = 0;
  var trackingFallbacks = 0;
  // One live player keeps the same jersey/helmet side throughout a matchup.
  // Cache just the side/file mapping; verify team and uniform references on
  // each draw so substitutions, changed kits and subsequent games stay valid.
  var uniformMappingRevision = 0;
  var playerUniformLookup = new WeakMap();
  var uniformLookupHits = 0, uniformLookupMisses = 0;

  var options = {
    // Measured in raw player-sprite pixels, BEFORE image_xscale/yscale.
    // Manual fine-tuning AFTER the frame-aware locator, in unscaled pixels.
    x: 0,
    y: 0,
    // If the head sprite cannot be read (e.g. cross-origin atlas), use the
    // known one-pixel forward/down correction relative to the old overlay.
    fallbackX: 1,
    fallbackY: 1,
    // Preview menu only; change these independently of gameplay offsets.
    previewX: 1,
    previewY: 1,
    trackFrames: true,
    // All player poses are enabled by default, including diving, falling,
    // contact/blocking, getting up, sliding and celebrations. Optional
    // user-supplied RegExp can selectively disable particular sprite names.
    skip: null,
    // If a pose frame temporarily contains no visible red helmet pixels,
    // anchor to the nearest frame of that exact same player sprite.
    trackNeighborFrames: true,
    spriteOffsets: Object.create(null) // optional sprite-specific fine tuning
  };

  function logOnce(key, message) {
    if (!warned.has(key)) {
      warned.add(key);
      console.warn('[RBC27 Helmet] ' + message);
    }
  }

  function parseCSV(text) {
    // Simple standards-aware CSV parser (handles quoted fields and CRLF).
    var rows = [], row = [], current = '', quoted = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (quoted) {
        if (ch === '"' && text[i + 1] === '"') { current += '"'; i++; }
        else if (ch === '"') quoted = false;
        else current += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ',') { row.push(current.trim()); current = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(current.trim());
        if (row.some(Boolean)) rows.push(row);
        row = []; current = '';
      } else current += ch;
    }
    row.push(current.trim());
    if (row.some(Boolean)) rows.push(row);
    return rows;
  }

  function isSafePng(filename) {
    return /^[a-z0-9_.-]+\.png$/i.test(filename) && filename.indexOf('..') < 0;
  }

  function installMappings(csv) {
    var rows = parseCSV(csv);
    var header = rows.shift();
    if (!header || header[0].replace(/^\uFEFF/, '').toLowerCase() !== 'uid') {
      throw new Error('Expected UID as first column of helmet.csv');
    }
    var result = new Map();
    for (var i = 0; i < rows.length; i++) {
      var uid = Number(rows[i][0]);
      if (!Number.isInteger(uid) || uid < 0) continue;
      var slots = Object.create(null);
      for (var k = 1; k < header.length; k++) {
        var key = String(header[k]).trim().toLowerCase();
        var file = String(rows[i][k] || '').trim();
        if (/^(?:h|a|10|[1-9])$/.test(key) && isSafePng(file)) slots[key] = file;
        else if (file) logOnce('invalid:' + file, 'Ignoring invalid mapping ' + file);
      }
      result.set(uid, slots);
    }
    mappings = result;
    uniformMappingRevision++;
    playerUniformLookup = new WeakMap();
    ready = true;
    // Masks are independent of teams and uniforms; load each unique file once.
    mappings.forEach(function (slots) {
      Object.keys(slots).forEach(function (slot) { loadOriginal(slots[slot]); });
    });
    console.info('[RBC27 Helmet] Loaded mappings for ' + mappings.size + ' teams.');
  }

  function loadOriginal(file) {
    if (!isSafePng(file) || originals.has(file)) return;
    var record = {state: 'loading', canvas: null};
    originals.set(file, record);
    var image = new Image();
    image.onload = function () {
      try {
        var canvas = document.createElement('canvas');
        if (image.width !== 7 || image.height !== 7) {
          logOnce('size:' + file, file + ' is ' + image.width + 'x' + image.height +
            ', expected 7x7. It will use its actual dimensions.');
        }
        canvas.width = image.width;
        canvas.height = image.height;
        var ctx = canvas.getContext('2d', {willReadFrequently: true});
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(image, 0, 0);
        // Validate that the image can be read by the CPU recolor pass.
        ctx.getImageData(0, 0, 1, 1);
        var rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        var minX = canvas.width, minY = canvas.height, maxX = -1, maxY = -1;
        for (var pix = 0; pix < rgba.length; pix += 4) {
          if (!rgba[pix + 3]) continue;
          var px = (pix / 4) % canvas.width;
          var py = Math.floor((pix / 4) / canvas.width);
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
        }
        record.bounds = maxX >= 0 ? {minX:minX, maxX:maxX, minY:minY, maxY:maxY} : null;
        record.canvas = canvas;
        record.state = 'ready';
      } catch (err) {
        record.state = 'failed';
        logOnce('read:' + file, 'Cannot read ' + file + ': ' + err.message);
      }
    };
    image.onerror = function () {
      record.state = 'failed';
      logOnce('missing:' + file, 'PNG could not load: ' + BASE + file);
    };
    image.src = BASE + file;
  }

  // WeakMap keeps conversion fast without retaining obsolete color arrays.
  // Compare all channels so an edited uniform is never served stale colors.
  var hexCache = new WeakMap();
  function uncachedToHex(rgb) {
    if (!rgb || rgb.length < 3) return null;
    var parts = [rgb[2], rgb[1], rgb[0]];
    return parts.map(function (c) {
      c = Number(c);
      if (!Number.isFinite(c)) c = 0;
      return Math.max(0, Math.min(255, Math.round(c * 256))).toString(16).padStart(2, '0');
    }).join('').toUpperCase();
  }
  function toHex(rgb) {
    if (!rgb || rgb.length < 3) return null;
    if (typeof rgb !== 'object' && typeof rgb !== 'function') return uncachedToHex(rgb);
    var prior = hexCache.get(rgb);
    if (prior && prior[0] === rgb[0] && prior[1] === rgb[1] &&
        prior[2] === rgb[2]) return prior[3];
    var value = uncachedToHex(rgb);
    hexCache.set(rgb, [rgb[0], rgb[1], rgb[2], value]);
    return value;
  }

  // GameMaker sprite_delete() frees the WebGL resource but leaves its Image
  // inside _F4. Over long sessions every sprite_add would otherwise retain a
  // new data-URL image even after the LRU evicts its sprite.
  function releaseGeneratedSprite(id) {
    var owned = [];
    try {
      if (typeof _D5 !== 'undefined' && _D5 && typeof _D5._E5 === 'function' &&
          typeof _F4 !== 'undefined' && Array.isArray(_F4)) {
        var sprite = _D5._E5(id);
        if (sprite && Array.isArray(sprite._C4)) {
          for (var k = 0; k < sprite._C4.length; k++) {
            var frame = sprite._C4[k];
            if (frame && Number.isInteger(frame.tp) && frame.tp >= 0 &&
                _F4[frame.tp] === frame.texture) {
              owned.push({index: frame.tp, image: frame.texture});
            }
          }
        }
      }
    } catch (_) { owned = []; }
    var removed = false;
    try {
      if (typeof sprite_delete === 'function' &&
          typeof sprite_exists === 'function' && sprite_exists(id)) {
        sprite_delete(id); // let GameMaker release its own GPU texture first
        removed = true;
      }
    } catch (error) {
      logOnce('sprite-cleanup', 'Could not release generated sprite: ' + error.message);
    }
    if (removed && typeof _F4 !== 'undefined') {
      for (var n = 0; n < owned.length; n++) {
        var item = owned[n];
        // Only clear the exact texture that belongs to our deleted sprite.
        if (_F4[item.index] === item.image) {
          _F4[item.index] = null;
          releasedTextureRefs++;
        }
      }
    }
  }

  function pruneColoredSprites() {
    // This scan happens only when adding a *new* color variant, never in a
    // player Draw event on a cached color. Eliminates LRU delete/set churn
    // for every helmet rendered on every frame.
    while (colored.size > MAX_COLORED_SPRITES) {
      var oldestKey = null, oldestUse = Infinity;
      colored.forEach(function (entry, key) {
        if (entry.lastUse < oldestUse) {
          oldestUse = entry.lastUse;
          oldestKey = key;
        }
      });
      if (oldestKey === null) break;
      var oldest = colored.get(oldestKey);
      colored.delete(oldestKey);
      cacheEvictions++;
      releaseGeneratedSprite(oldest.id);
    }
  }

  function makeSprite(file, helmetHex, logoHex) {
    var key = [file, helmetHex, logoHex].join('|');
    var existing = colored.get(key);
    if (existing) {
      existing.lastUse = ++cacheClock;
      cacheHits++;
      return existing.id;
    }
    var original = originals.get(file);
    if (!original || original.state !== 'ready') return -1;
    if (typeof sprite_add !== 'function') return -1;
    cacheMisses++;

    var src = original.canvas;
    var canvas = document.createElement('canvas');
    canvas.width = src.width;
    canvas.height = src.height;
    var ctx = canvas.getContext('2d', {willReadFrequently: true});
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, 0, 0);
    var data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    var pixels = data.data;
    var helmet = [0, 2, 4].map(function (i) { return parseInt(helmetHex.slice(i, i + 2), 16); });
    var logo = [0, 2, 4].map(function (i) { return parseInt(logoHex.slice(i, i + 2), 16); });
    for (var i = 0; i < pixels.length; i += 4) {
      if (!pixels[i + 3]) continue;
      var r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
      var target = null;
      // Allow near-pure guide colors in case an individual mask was saved
      // with slight color drift or antialiasing.
      if (r >= 240 && g <= 25 && b <= 25) target = helmet;
      else if (g >= 240 && r <= 25 && b <= 25) target = logo;
      if (target) {
        pixels[i] = target[0]; pixels[i + 1] = target[1]; pixels[i + 2] = target[2];
      }
    }
    ctx.putImageData(data, 0, 0);
    // Use the actual opaque-bounds center when available so asymmetric
    // helmet art lines up better than a hardcoded canvas midpoint.
    var originX = original.bounds ? Math.round((original.bounds.minX + original.bounds.maxX) / 2) :
      Math.floor(canvas.width / 2);
    var newId = sprite_add(canvas.toDataURL('image/png'), 1, false, false,
      originX, 0);
    if (!Number.isFinite(newId) || newId < 0) {
      spriteCreateErrors++;
      return -1;
    }
    colored.set(key, {id: newId, lastUse: ++cacheClock});
    pruneColoredSprites();
    return newId;
  }

  // YYASSET_REF allocates a new GameMaker reference object on every call.
  // Cache the immutable refs (not the instances) so Exhibition's continuous
  // player drawing does not create thousands of short-lived objects per second.
  var masterRef = null, gameRef = null;
  function getMaster(inst, other) {
    try {
      if (masterRef === null) masterRef = YYASSET_REF(0x00000062);
      return yyInst(inst, other, masterRef);
    } catch (err) { return null; }
  }

  function getGame(inst, other) {
    try {
      if (gameRef === null) gameRef = YYASSET_REF(0x00000069);
      return yyInst(inst, other, gameRef);
    } catch (err) { return null; }
  }

  function teamId(master, side) {
    try {
      var team = master.gmlteam[side];
      return Number(ds_map_find_value(team, 'uid'));
    } catch (err) { return -1; }
  }

  function selectedSlot(master, side) {
    var selected = Number(side === 0 ? master.gmlforce_uniform_sel1 : master.gmlforce_uniform_sel2);
    if (!Number.isFinite(selected)) selected = 0;
    // RBC27: 0=usual, 1=opposite, 2..11=Alt1..Alt10.
    var kit = selected >= 2 ? selected : (side === 0 ? (selected === 0 ? 1 : 0) : selected);
    return kit === 0 ? 'h' : kit === 1 ? 'a' : String(kit - 1);
  }


  function safeTla(value) {
    return value == null ? '' : String(value).trim().toUpperCase();
  }

  function colorsMatch(a, b) {
    if (!a || !b || a.length < 3 || b.length < 3) return false;
    for (var i = 0; i < 3; i++) {
      if (Math.abs(Number(a[i]) - Number(b[i])) > 0.01) return false;
    }
    return true;
  }

  function fileForSide(master, side) {
    if (side < 0) return '';
    var slots = mappings.get(teamId(master, side));
    if (!slots) return '';
    return slots[selectedSlot(master, side)] || '';
  }

  function inferSide(inst, master, game) {
    var side = -1;
    if (game && game.gmlteam_roster && inst.gmlplayer_roster != null) {
      if (inst.gmlplayer_roster === game.gmlteam_roster[0]) side = 0;
      else if (inst.gmlplayer_roster === game.gmlteam_roster[1]) side = 1;
    }
    if (side < 0) {
      var tla = safeTla(inst.gmltla || inst.gmlteam_tla || inst.gmlteam || inst.gmlabbr);
      if (tla) {
        for (var s = 0; s < 2; s++) {
          try {
            if (safeTla(ds_map_find_value(master.gmlteam[s], 'tla')) === tla) {
              side = s;
              break;
            }
          } catch (err) { /* ignore */ }
        }
      }
    }
    if (side < 0) {
      if (colorsMatch(inst.gmlhelmet, master.gmlcol_helmet_away) && colorsMatch(inst.gmllogo, master.gmlcol_logo_away)) side = 0;
      else if (colorsMatch(inst.gmlhelmet, master.gmlcol_helmet_home) && colorsMatch(inst.gmllogo, master.gmlcol_logo_home)) side = 1;
    }
    if (side < 0) {
      if (colorsMatch(inst.gmlhelmet, master.gmlcol_helmet_away)) side = 0;
      else if (colorsMatch(inst.gmlhelmet, master.gmlcol_helmet_home)) side = 1;
    }
    return side;
  }

  function resolveOverlay(inst, other) {
    if (!ready || !inst || !inst.gmlhelmet || !inst.gmllogo) return null;
    var master = getMaster(inst, other);
    if (!master || !master.gmlteam) return null;
    var game = getGame(inst, other);
    var team0 = master.gmlteam[0], team1 = master.gmlteam[1];
    var kit0 = master.gmlforce_uniform_sel1, kit1 = master.gmlforce_uniform_sel2;
    var cached = playerUniformLookup.get(inst);
    if (!cached || cached.master !== master || cached.game !== game ||
        cached.team0 !== team0 || cached.team1 !== team1 ||
        cached.roster !== inst.gmlplayer_roster ||
        cached.kit0 !== kit0 || cached.kit1 !== kit1 ||
        cached.revision !== uniformMappingRevision) {
      var side = inferSide(inst, master, game);
      if (side < 0) return null;
      var file = fileForSide(master, side);
      if (!file) return null;
      cached = {master:master,game:game,team0:team0,team1:team1,
        roster:inst.gmlplayer_roster,kit0:kit0,kit1:kit1,
        revision:uniformMappingRevision,side:side,file:file,
        helmetColor:'',logoColor:''};
      playerUniformLookup.set(inst, cached);
      uniformLookupMisses++;
    } else {
      uniformLookupHits++;
    }
    var helmetColor = toHex(inst.gmlhelmet), logoColor = toHex(inst.gmllogo);
    if (!helmetColor || !logoColor) return null;
    cached.helmetColor = helmetColor;
    cached.logoColor = logoColor;
    return cached;
  }

  /**
   * Determine where the ORIGINAL player helmet is in the CURRENT animation
   * frame. GameMaker's player sprites are indexed-color masks: saturated red
   * (255,0,0) represents the shell and dark red (128,0,0) the logo. Sampling
   * these source pixels is more accurate than a fixed sprite-origin offset.
   *
   * A frame is inspected at most once, NOT once per player or redraw. The
   * source GameMaker texture may be atlas-cropped, so XOffset/YOffset matter.
   */
  function locateOriginalHelmet(sprite, imageIndex) {
    if (!options.trackFrames || typeof _D5 === 'undefined' || !_D5 ||
        typeof _D5._E5 !== 'function') return null;
    var gmSprite;
    try { gmSprite = _D5._E5(sprite); } catch (_err) { return null; }
    if (!gmSprite || !gmSprite._C4 || !gmSprite._C4.length) return null;
    var count = Math.min(Math.max(1, Number(gmSprite._E6) || gmSprite._C4.length), gmSprite._C4.length);
    var frame = Math.floor(Number(imageIndex) || 0);
    frame = ((frame % count) + count) % count;
    var spriteName = String(sprite_get_name(sprite) || sprite);

    function inspectFrame(index) {
      var key = spriteName + ':' + index;
      if (headFrameCache.has(key)) return headFrameCache.get(key);
      var entry = gmSprite._C4[index];
      var texture = entry && entry.texture;
      if (!entry || !texture || !texture.width || !texture.height ||
          texture.complete === false) return null; // Try again after loading.
      var w = Math.round(Number(entry.w) || 0);
      var h = Math.round(Number(entry.h) || 0);
      if (w < 1 || h < 1 || w > 256 || h > 256) return null;

      try {
        var canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        var ctx = canvas.getContext('2d', {willReadFrequently: true});
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(texture, Number(entry.x) || 0, Number(entry.y) || 0,
          w, h, 0, 0, w, h);
        var rgba = ctx.getImageData(0, 0, w, h).data;
        var red = {minX: w, minY: h, maxX: -1, maxY: -1, count: 0};
        var dark = {minX: w, minY: h, maxX: -1, maxY: -1, count: 0};
        for (var k = 0; k < rgba.length; k += 4) {
          if (rgba[k + 3] < 200 || rgba[k + 1] > 12 || rgba[k + 2] > 12) continue;
          // Original GameMaker player palettes use (255,0,0) for the shell
          // and (128,0,0) for its logo. Some action frames expose only a
          // sliver of one or the other; both are valid helmet landmarks.
          var channel = rgba[k];
          var bounds = channel >= 240 ? red :
            (channel >= 118 && channel <= 138 ? dark : null);
          if (!bounds) continue;
          var x = (k / 4) % w;
          var y = Math.floor(k / (w * 4));
          if (x < bounds.minX) bounds.minX = x;
          if (x > bounds.maxX) bounds.maxX = x;
          if (y < bounds.minY) bounds.minY = y;
          if (y > bounds.maxY) bounds.maxY = y;
          bounds.count++;
        }
        // Prefer the bright-red shell whenever it is visible. Only add the
        // dark-red logo when the shell is nearly hidden (e.g. a contact pose).
        var found = null;
        if (red.count >= 2 || (red.count === 1 && dark.count >= 1)) {
          found = red;
          if (red.count === 1 && dark.count >= 1) {
            found = {
              minX: Math.min(red.minX, dark.minX),
              minY: Math.min(red.minY, dark.minY),
              maxX: Math.max(red.maxX, dark.maxX),
              maxY: Math.max(red.maxY, dark.maxY)
            };
          }
        } else if (dark.count >= 2) {
          found = dark;
        }
        var point = found ? {
          minX: found.minX + (Number(entry.XOffset) || 0),
          maxX: found.maxX + (Number(entry.XOffset) || 0),
          minY: found.minY + (Number(entry.YOffset) || 0),
          maxY: found.maxY + (Number(entry.YOffset) || 0)
        } : null;
        headFrameCache.set(key, point);
        if (headFrameCache.size > MAX_TRACKED_FRAMES)
          headFrameCache.delete(headFrameCache.keys().next().value);
        if (!point) trackingFailures++;
        return point;
      } catch (err) {
        // A tainted/cross-origin atlas cannot be inspected; preserve the
        // existing gameplay fallback without breaking a player's draw event.
        logOnce('atlas-read', 'Cannot inspect original player atlas; using fallback: ' + err.message);
        return null;
      }
    }

    var detected = inspectFrame(frame);
    if (detected) return detected;
    if (!options.trackNeighborFrames || count < 2) return null;
    var neighborKey = spriteName + ':' + frame;
    if (neighborFrameCache.has(neighborKey)) return neighborFrameCache.get(neighborKey);

    // A few action frames hide the shell under an arm or another player.
    // Borrow only from the nearest frame OF THE SAME ANIMATION, never from
    // a running/standing sprite with a different origin or dimensions.
    for (var distance = 1; distance < count; distance++) {
      var earlier = frame - distance;
      if (earlier >= 0) {
        var prior = inspectFrame(earlier);
        if (prior) {
          neighborFrameCache.set(neighborKey, prior);
          if (neighborFrameCache.size > MAX_NEIGHBOR_FRAMES)
            neighborFrameCache.delete(neighborFrameCache.keys().next().value);
          return prior;
        }
      }
      var later = frame + distance;
      if (later < count) {
        var next = inspectFrame(later);
        if (next) {
          neighborFrameCache.set(neighborKey, next);
          if (neighborFrameCache.size > MAX_NEIGHBOR_FRAMES)
            neighborFrameCache.delete(neighborFrameCache.keys().next().value);
          return next;
        }
      }
    }
    return null;
  }

  function trackedPosition(inst, sprite, file) {
    var xscale = Number(inst.image_xscale) || 1;
    var yscale = Number(inst.image_yscale) || 1;
    var originX = Number(sprite_get_xoffset(sprite)) || 0;
    var originY = Number(sprite_get_yoffset(sprite)) || 0;
    var source = originals.get(file);
    var helmetMask = source && source.bounds;
    var detected = helmetMask && locateOriginalHelmet(sprite, inst.image_index);
    var manual = options.spriteOffsets[sprite_get_name(sprite)] || null;
    var dx = Number(options.x) || 0;
    var dy = Number(options.y) || 0;
    if (manual) {
      dx += Number(manual.x) || 0;
      dy += Number(manual.y) || 0;
    }

    if (detected) {
      trackingHits++;
      // Each colored overlay's actual opaque center may differ; align its
      // shell/stripe to the red pixels from THIS exact GameMaker frame.
      var maskCX = (helmetMask.minX + helmetMask.maxX) / 2;
      var srcCX = (detected.minX + detected.maxX) / 2;
      var overlayLeft = Math.round(srcCX - maskCX);
      var overlayTop = detected.minY - helmetMask.minY;
      var overlayCX = overlayLeft + Math.floor(source.canvas.width / 2);
      return {
        x: Number(inst.x) + (overlayCX - originX + dx) * xscale,
        y: Number(inst.y) - (Number(inst.gmlz) || 0) +
          (overlayTop - originY + dy) * yscale,
        sx: xscale, sy: yscale
      };
    }

    trackingFallbacks++;
    return {
      x: Number(inst.x) + (dx + (Number(options.fallbackX) || 0)) * xscale,
      y: Number(inst.y) - (Number(inst.gmlz) || 0) - originY * yscale +
        (dy + (Number(options.fallbackY) || 0)) * yscale,
      sx: xscale, sy: yscale
    };
  }

  function drawMask(inst, file, sprite, x, y, xscale, yscale, helmetColor, logoColor) {
    var id = makeSprite(file, helmetColor, logoColor);
    if (id < 0 || !sprite_exists(id) || sprite_get_width(id) < 1) return;
    // The calling draw event has already done shader_reset().
    draw_sprite_ext(inst, id, 0, x, y, xscale, yscale, 0, 16777215, 1);
  }

  function drawPlayer(inst, other) {
    var overlay = resolveOverlay(inst, other);
    if (!overlay) return;

    var sprite = inst.sprite_index;
    if (sprite == null || sprite_get_width(sprite) < 1) return;
    var name = sprite_get_name(sprite);
    if (options.skip && typeof options.skip.test === 'function' && options.skip.test(name)) return;
    var pos = trackedPosition(inst, sprite, overlay.file);
    drawMask(inst, overlay.file, sprite, pos.x, pos.y, pos.sx, pos.sy,
      overlay.helmetColor, overlay.logoColor);
  }

  function drawUniform(inst, other) {
    if (!ready || !inst || !inst.gmlhelmet || !inst.gmllogo) return;
    var master = getMaster(inst, other);
    if (!master || !master.gmlteam) return;
    var side = -1;
    for (var s = 0; s < 2; s++) {
      try {
        if (String(ds_map_find_value(master.gmlteam[s], 'tla')) === String(inst.gmltla)) {
          side = s; break;
        }
      } catch (err) { /* Ignore unavailable team information. */ }
    }
    if (side < 0) return;
    var slots = mappings.get(teamId(master, side));
    if (!slots) return;
    var file = slots[selectedSlot(master, side)];
    if (!file) return;
    var helmetColor = toHex(inst.gmlhelmet), logoColor = toHex(inst.gmllogo);
    if (!helmetColor || !logoColor) return;
    // Original uniform DrawGUI uses spr_player_edit_co (0x01000134), centered
    // on inst.x/inst.y and scaled by inst.gmlscale.
    var previewSprite = YYASSET_REF(0x01000134);
    var scale = Math.abs(Number(inst.gmlscale) || 2);
    var sx = inst.gmlfacing_right ? scale : -scale;
    var sy = scale;
    // Preview offsets are in source-player pixels, not canvas CSS pixels.
    // +X is forward in either facing direction; +Y is down.
    // Unlike gameplay, the uniform menu does not use trackedPosition().
    var x = Number(inst.x) + (Number(options.previewX) || 0) * sx;
    var y = Number(inst.y) - sprite_get_yoffset(previewSprite) * sy +
      (Number(options.previewY) || 0) * sy;
    drawMask(inst, file, previewSprite, x, y, sx, sy, helmetColor, logoColor);
  }

  function wrapDraw(objectName, prop, after) {
    var obj = JSON_game.GMObjects.find(function (o) { return o.pName === objectName; });
    if (!obj || typeof obj[prop] !== 'function') {
      logOnce('hook:' + objectName, 'Unable to wrap ' + objectName + '.' + prop);
      return false;
    }
    if (obj[prop].rbHelmetWrapped) return true;
    var original = obj[prop];
    var wrapped = function () {
      var result = original.apply(this, arguments);
      try { after(arguments[0], arguments[1]); }
      catch (err) { logOnce('draw', 'Overlay draw failed: ' + err.message); }
      return result;
    };
    wrapped.rbHelmetWrapped = true;
    obj[prop] = wrapped;
    return true;
  }

  function install() {
    if (!window.JSON_game || !Array.isArray(JSON_game.GMObjects)) {
      logOnce('game', 'JSON_game.GMObjects is not loaded. Put this script AFTER RetroBowl.js.');
      return;
    }
    wrapDraw('obj_player', 'DrawEvent', drawPlayer);
    wrapDraw('obj_uniform', 'DrawGUI', drawUniform);
    fetch(BASE + 'helmet.csv', {cache: 'no-store'})
      .then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.text();
      })
      .then(installMappings)
      .catch(function (err) { logOnce('csv', 'Could not load helmet.csv: ' + err.message); });
  }

  window.RBC27Helmet = {
    version: '0.6',
    options: options,
    install: install,
    status: function () { return {ready: ready, teamCount: mappings.size, images: originals.size,
      colored: colored.size, trackedFrames: headFrameCache.size, trackingHits: trackingHits,
      trackingFallbacks: trackingFallbacks, trackingFailures: trackingFailures,
      cacheHits: cacheHits, cacheMisses: cacheMisses, evictions: cacheEvictions,
      releasedTextureRefs: releasedTextureRefs, spriteCreateErrors: spriteCreateErrors,
      neighborFrames: neighborFrameCache.size,
      uniformLookupHits: uniformLookupHits, uniformLookupMisses: uniformLookupMisses}; },
    lookup: function (uid, slot) { return (mappings.get(Number(uid)) || {})[String(slot)] || ''; },
    // Useful for debugging before/after changing helmet.csv on disk.
    reload: function () {
      ready = false;
      fetch(BASE + 'helmet.csv', {cache:'no-store'}).then(function (r) { if (!r.ok) throw Error(r.status); return r.text(); }).then(installMappings);
    }
  };
  install();
})();
