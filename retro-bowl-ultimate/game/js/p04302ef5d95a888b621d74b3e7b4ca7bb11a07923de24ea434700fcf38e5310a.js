
/*
 * Retro Bowl College - CW + ABC + ESPN + FOX + CBS + NBC + TNT + USA + FloSports + SWAC TV scorebugs (live game state, records, animations)
 * Put this file at /html5game/scorebug.js and load it after RetroBowl.js.
 *
 * Required assets for CW at /html5game/cw/
 *   overlay.png   (or Overlay.png / cw_overlay.png)
 *   colors.png    (or Colors.png / cw_colors.png)
 *   backing.png   (or Backing.png / cw_backing.png)
 *
 * ABC assets at /html5game/abc/: backing.png, colors.png, overlay.png, awayarrow.png, homearrow.png
 * The college and NFL canvas renderers share team logos and pixel fonts.
 * NFL H2H uses the confirmed network and pro logo cache on both peers.
 * College FOX assets at /html5game/fox/: backing.png, colors.png, overlay.png, awaytimeout.png, hometimeout.png
 * CBS assets at /html5game/cbs/: backing.png, colors.png, overlay.png, cbs.png
 * College NBC draws the glass and lower strip on canvas.
 * Other required assets remain the same:
 *   /html5game/PixelPurl.ttf
 *   /html5game/ByteBounce.ttf
 *   /html5game/v2/lookup.csv
 *   /html5game/logos/
 */
(() => {
  'use strict';
  const SCOREBUG_BUILD = 'rbu-college-nbc-20261222';
  if (window.RBCScorebug?.destroy) window.RBCScorebug.destroy();
  // A stale scorebug.js instance (or a second loader) can otherwise leave
  // the previous canvas visible even when force('espn') selects ESPN.
  document.querySelectorAll('canvas#rbc-scorebug').forEach(canvas => canvas.remove());

  const ROOT = 'html5game/';
  // CFP uses the live FBS bracket offline and the host's choice in H2H.
  const cfp = window.RBC27CFP;
  const tnt = window.RBC27TNT;
  const usa = window.RBC27USA;
  const fcs = window.RBC27FCSBroadcasts;
  function fcsStyle(style) { return style==='flosports' || style==='swactv'; }
  const CW_ROOT = ROOT + 'cw/';
  const ABC_ROOT = ROOT + 'abc/';
  const ESPN_ROOT = ROOT + 'espn/';
  const FOX_ROOT = ROOT + 'fox/';
  const CBS_ROOT = ROOT + 'cbs/';
  const W = 640;
  const H = 56; // CW logical height.
  const CW_W = 640;
  const CW_H = 56;
  const CW_DISPLAY_SCALE = 1.5;
  const RENDER_W = Math.round(CW_W * CW_DISPLAY_SCALE);
  const RENDER_H = Math.round(CW_H * CW_DISPLAY_SCALE);

  const ABC_W = 640;
  const ABC_H = 77;
  const ABC_SCALE = RENDER_H / ABC_H; // same displayed height as CW, proportional width
  const ABC_RENDER_W = Math.round(ABC_W * ABC_SCALE);

  const ESPN_W = 638;
  const ESPN_H = 72;
  const ESPN_SCALE = RENDER_H / ESPN_H; // same displayed height as CW, proportional width
  const ESPN_RENDER_W = Math.round(ESPN_W * ESPN_SCALE);

  // Keep the original NFL ESPN display footprint with a denser backing store.
  const NFL_W = 1078, NFL_H = 115;
  const NFL_SCALE = RENDER_H / NFL_H;
  const NFL_RENDER_W = Math.round(NFL_W * NFL_SCALE);

  const NFL_HD_SCALE=2;
  const NFL_NBC_W=792, NFL_NBC_H=108;
  const TNF_W=960, TNF_H=100;
  const NETFLIX_W=600, NETFLIX_H=72;
  const NFL_FOX_W=576, NFL_FOX_H=126;
  const NFL_FOX_SCORES=[190,386];
  // Logical height of the score panel, excluding NBC's dial and ticker,
  // the curved Prime rim and the flared outer tips of the Netflix wings.
  const NFL_PANEL_HEIGHT = {nflnbc:55, nfltnf:84, nflnetflix:60};

  // FOX's 528x115 PNGs have a 68px-tall colored main strip. The bottom
  // 47px contain the separate quarter/clock/down panel. The angled logos,
  // nicknames and rankings can extend outside the 528px main strip.
  const FOX_W = 528;
  const FOX_H = 115;
  const FOX_MAIN_H = 68;
  const FOX_CANVAS_W = 840;  // room for logos and labels outside the scorebug
  const FOX_CANVAS_H = 195;  // room above the colored strip for rotated logos
  const FOX_X = Math.round((FOX_CANVAS_W - FOX_W) / 2);
  // The shortened FOX backing now ends at source y=98 instead of y=114.
  // Shift the complete FOX artwork down 16px within its existing canvas,
  // keeping the footer flush with the bottom of the gameplay viewport.
  const FOX_BACKING_TRIM = 16;
  const FOX_Y = FOX_CANVAS_H - FOX_H + FOX_BACKING_TRIM;
  const FOX_SCALE = RENDER_H / FOX_MAIN_H; // 68px colored strip -> 84px like CW
  const FOX_RENDER_W = Math.round(FOX_CANVAS_W * FOX_SCALE);
  const FOX_RENDER_H = Math.round(FOX_CANVAS_H * FOX_SCALE);
  const FOX_MAIN_RENDER_W = Math.round(FOX_W * FOX_SCALE);

  // Match CW's 84px displayed height without distorting CBS's 395x50 art.
  const CBS_W = 395;
  const CBS_H = 50;
  const CBS_SCALE = RENDER_H / CBS_H;
  const CBS_RENDER_W = Math.round(CBS_W * CBS_SCALE);

  // Reserve the lower strip even while hidden so the 84px bar stays put.
  const NBC_W=716, NBC_H=66, NBC_SCALE=RENDER_H/NBC_H;
  const NBC_RENDER_W=Math.round(NBC_W*NBC_SCALE);
  const NBC_TICKER_W=310, NBC_TICKER_H=22, NBC_TICKER_Y=64;
  const NBC_CANVAS_H=Math.ceil((NBC_TICKER_Y+NBC_TICKER_H)*NBC_SCALE);
  const NBC_TICKER_UP_MS = 190;
  const NBC_TICKER_DOWN_MS = 145;
  const NBC_TICKER_SWITCH_MS = 55;


  const CW_LOGO_EDGES = [76, 565]; // White backing starts at x=76; last logo starts x=565.

  const TOUCH_MOBILE = /Android|iPhone|iPad|iPod|Mobile|; wv\\b/i.test(
    typeof navigator !== 'undefined' ? navigator.userAgent || '' : '');
  // Gameplay draws its own frame; scorebug animation is entirely time-based.
  // On phones 30 overlay redraws/sec are enough for the rolling text/ticker
  // without competing with GameMaker's 60/sec render for the same CPU/GPU.
  const SCOREBUG_ANIMATION_MS = TOUCH_MOBILE ? 1000 / 30 : 0;
  const UPDATE_MS = TOUCH_MOBILE ? 160 : 100;
  // GameMaker renders WebGL separately from this Canvas 2D overlay on all platforms.
  // Skip repaints when displayed data has not changed, including Windows wrappers.
  const SKIP_UNCHANGED_FRAMES = true; // Desktop wrappers benefit from skipping unchanged 2D frames too.
  const SCORE_STEP_MS = 145; // CW only: leave its existing roll speed untouched.
  const ABC_SCORE_STEP_MS = SCORE_STEP_MS; // Restore the original 145 ms per point.

  const LAYOUT = {
    awayLogo: [0, 76],
    // Names are centered over the white sections (between logos and scores).
    awayName: [80, 200],
    // Scores stay clear of the central CW panel, with room for two digits.
    awayScore: [196, 274],
    centerQuarter: [268, 326],
    centerClock: [322, 378],
    homeScore: [366, 444],
    homeRank: [438, 476],
    homeName: [438, 562],
    homeLogo: [563, 640],
    awayPoss: [88, 200, 33, 50],
    homePoss: [440, 552, 33, 50],
    // Three small side-by-side timeout bars directly below each name.
    awayTO: [94, 190, 25, 30],
    homeTO: [444, 540, 25, 30],
  };

  const ABC_LAYOUT = {
    awayLogo: [7, 68], homeLogo: [573, 636],
    awayTitle: [10, 193], homeTitle: [450, 633],
    // Exactly 10 original-art pixels inward from v2: away +10, home -10.
    // Away center: 207 -> 217; home center: 433 -> 423.
    awayScore: [178, 256], homeScore: [384, 462],
    awayRecord: [76, 147], homeRecord: [495, 567],
    awayTimeouts: [154, 173], homeTimeouts: [466, 485],
    center: [269, 374]
  };

  const ESPN_LAYOUT = {
    awayLogo: [8, 76], homeLogo: [562, 630],
    awayTitle: [10, 162], homeTitle: [476, 628],
    awayRecord: [80, 126], homeRecord: [512, 558],
    // The scores and timeouts share their centers; shift both 6 source px inward.
    awayScore: [152, 216], homeScore: [422, 486],
    awayTimeouts: [152, 216], homeTimeouts: [422, 486],
    centerTop: [252, 386],
    centerMid: [262, 378],
    centerBottom: [266, 376],
    logo: [286, 352]
  };

  const NFL_LAYOUT = {
    awayLogo:[22,216], homeLogo:[862,1056],
    awayScore:[267,395], homeScore:[683,811]
  };

  // All numbers below are SOURCE PNG coordinates; the FOX scale applies
  // uniformly to every piece of the artwork. Adjust here to fine-tune FOX.
  const FOX_LAYOUT = {
    awayName: [FOX_X + 83, FOX_X + 211],
    homeName: [FOX_X + 317, FOX_X + 445],
    awayRecord: [FOX_X + 92, FOX_X + 209],
    homeRecord: [FOX_X + 319, FOX_X + 436],
    // Scores are ABOVE the arrows at x=216..253 / 275..310 of the PNG.
    awayScore: [FOX_X + 207, FOX_X + 255],
    homeScore: [FOX_X + 273, FOX_X + 321],
    awayTimeouts: [FOX_X + 125, FOX_X + 198],
    homeTimeouts: [FOX_X + 330, FOX_X + 403],
    footerQuarter: [FOX_X + 122, FOX_X + 201],
    footerClock: [FOX_X + 205, FOX_X + 298],
    footerDown: [FOX_X + 307, FOX_X + 414],
    awayLogo: {x: FOX_X - 18, y: FOX_Y + 30, angle: -18},
    homeLogo: {x: FOX_X + FOX_W + 18, y: FOX_Y + 40, angle: 18}
  };

  // CBS source artwork coordinates. Keep all layout changes here.
  const CBS_LAYOUT = {
    awayName: [5, 85], homeName: [310, 390],
    awayScore: [76, 115], homeScore: [272, 311],
    awayLogo: [1, 48], homeLogo: [347, 394],
    awayRecord: [28, 62], homeRecord: [333, 363],
    awayTimeouts: [65, 125], homeTimeouts: [267, 327],
    down: [141, 254], quarter: [141, 192], clock: [204, 254]
  };

  const TYPE = {
    name: 26,
    rank: 17,
    score: 76,
    quarter: 20,
    clock: 20,
    down: 21,
  };

  const state = {
    stopped: false,
    lastFrameKey: null,
    timer: null,
    root: null,
    element: null,
    ctx: null,
    rows: new Map(),
    logos: [null, null],
    ranks: [null, null],
    fontsReady: false,
    matchup: '',
    current: null,
    scoreMatchup: '',
    previousScores: [null, null],
    scoreRolls: [null, null],
    animationFrame: null,
    lastAnimationPaint: -Infinity,
    debug: false,
    forcedScorebug: '',
    fixtureRecords: null,
    masterTeams: null,
    masterTeamsSource: null,
    recordDiagnostics: [null, null],
    cw: {
      loaded: false,
      backing: null,
      colorsTemplate: null,
      overlayMultiply: null,
      overlayNormal: null,
      tinted: null,
      tintKey: '',
      lastAssetNames: {}
    },
    abc: {
      loaded: false,
      backing: null, colorsTemplate: null, overlayMultiply: null,
      awayArrow: null, homeArrow: null,
      tinted: null, tintKey: '', lastAssetNames: {}
    },
    espn: {
      loaded: false,
      backing: null, colorsTemplate: null, overlayMultiply: null,
      awayArrow: null, homeArrow: null,
      awayColorTemplate: null, homeColorTemplate: null,
      awayOverlay: null, homeOverlay: null,
      logo: null,
      tinted: null, tintKey: '',
      awayTinted: null, awayTintKey: '',
      homeTinted: null, homeTintKey: '',
      visualPossession: null, fadeFrom: 0, fadeTo: 0, fadeStart: 0, fadeMs: 180,
      lastAssetNames: {}, loadError: '', fadeActive: false
    },
    cfp: {loaded:false, loadError:'', fade:null},
    possessionStrip: null, // Only the animated down-and-distance strip needs state.
    nflespn: {loaded:true,loadError:'',logo:null,surface:null},
    fox: {
      loaded: false,
      loadError: '',
      backing: null,
      colorsTemplate: null,
      overlayMultiply: null,
      awayDecor: null,
      homeDecor: null,
      tinted: null,
      tintKey: '',
      lastAssetNames: {},
      labelCache: new Map()
    },
    cbs: {
      loaded: false, loadError: '',
      backing: null, colorsTemplate: null, overlayMultiply: null, logo: null,
      tinted: null, tintKey: '', lastAssetNames: {}, recoloredCounts: [0,0,0]
    },
    nbc: null
  };

  function log(...args) { if (state.debug) console.log('[Scorebug]', ...args); }
  function warn(...args) { console.warn('[Scorebug]', ...args); }
  function str(value) { return String(value == null ? '' : value).trim(); }
  function numeric(value, fallback = NaN) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }
  function rgb(hex) {
    const match = /^#?([0-9a-f]{6})$/i.exec(str(hex));
    if (!match) return null;
    const n = parseInt(match[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function hex(channels) {
    return '#' + channels.map(v => Math.max(0, Math.min(255, Math.round(v)))
      .toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  function gameColor(value) {
    const text = str(value);
    if (!text) return null;
    if (text.startsWith('#')) return rgb(text);
    const match = /^\$?([0-9a-f]{6})$/i.exec(text);
    if (match) {
      const n = parseInt(match[1], 16);
      return [n & 255, (n >> 8) & 255, (n >> 16) & 255];
    }
    if (/^0x[0-9a-f]{1,6}$/i.test(text) || /^\d+$/.test(text)) {
      const n = Number(text);
      if (Number.isInteger(n) && n >= 0 && n <= 0xFFFFFF)
        return [n & 255, (n >> 8) & 255, (n >> 16) & 255];
    }
    return null;
  }
  function lookupColor(text) { return rgb(str(text)); }

  function splitDelimited(line, delimiter) {
    const cells = [];
    let value = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (quoted && line[i + 1] === '"') { value += '"'; i++; }
        else quoted = !quoted;
      } else if (char === delimiter && !quoted) {
        cells.push(value); value = '';
      } else value += char;
    }
    cells.push(value);
    return cells;
  }

  function mapGet(map, key) {
    try {
      if (typeof ds_map_find_value === 'function') {
        const value = ds_map_find_value(map, key);
        if (value !== undefined && value !== null) return value;
      }
      if (map instanceof Map) return map.get(key);
      if (map && Object.prototype.hasOwnProperty.call(map, key)) return map[key];
    } catch (err) { log('map read issue:', key, err); }
    return undefined;
  }

  function instance(id) {
    if (typeof GetWithArray !== 'function' || typeof YYASSET_REF !== 'function') return null;
    try {
      const group = GetWithArray(YYASSET_REF(id));
      if (!group) return null;
      if (Array.isArray(group)) return group.find(x => x && typeof x === 'object') || null;
      return Object.values(group).find(x => x && typeof x === 'object') || null;
    } catch (err) {
      log('GameMaker instance lookup issue:', err);
      return null;
    }
  }

  function proTeam(uid) {
    return window.RBC27FranchiseMatch?.teamInfo?.(uid) || null;
  }
  function proMatch(controller) {
    const teams=controller?.gmlteam;
    return Array.isArray(teams) && teams.length>=2 &&
      !!proTeam(mapGet(teams[0],'uid')) && !!proTeam(mapGet(teams[1],'uid'));
  }
  /* Exhibition has no schedule, so the matchup picks the network the way the
     real packages lean: the road team's conference (FOX NFC, CBS AFC), with
     some games in prime time. Kept for the whole game. */
  const exhibitionNetworks = new Map();
  function exhibitionNetwork(away, home) {
    const key = away.uid + '@' + home.uid;
    if (!exhibitionNetworks.has(key)) {
      const primetime = ['nflnbc', 'nflespn', 'nfltnf', 'nflnetflix'];
      const roll = Math.floor(Math.random() * 16);
      exhibitionNetworks.clear();
      exhibitionNetworks.set(key, primetime[roll] || (away.uid - 900000 >= 16 ? 'nflfox' : 'cbs') /* clubs 16 and up are NFC */);
    }
    return exhibitionNetworks.get(key);
  }
  function proScorebug(controller) {
    if (!proMatch(controller)) return '';
    const [away, home] = controller.gmlteam.map((team) => proTeam(mapGet(team, 'uid')));
    return window.RBC27FranchiseMatch?.scorebug?.() || exhibitionNetwork(away, home);
  }
  function possessionStripStyle(style) { return style==='nbc' || style==='nflespn' || style==='nflfox' || style==='nflnbc' || style==='usa'; }
  function hdNFL(style) { return style==='nflespn' || style==='nflnbc' || style==='nfltnf' || style==='nflnetflix'; }
  function offlineNFL(style) { return style==='nflfox' || hdNFL(style); }
  function nflPreviewSelected() {
    if (window.RBC27.online()) return '';
    const preview=window.RBC27FranchiseMatch?.debugScorebug?.();
    if (offlineNFL(preview) || preview === 'cbs') return preview;
    return offlineNFL(state.forcedScorebug) ? state.forcedScorebug : '';
  }
  function highSchoolTeam(uid) {
    if (window.RBC27.online() || proTeam(uid)) return null;
    return window.RBC27HighSchools?.fieldTeam(uid) || null;
  }
  function highSchoolMatch(controller) {
    const teams=controller?.gmlteam;
    return Array.isArray(teams) && teams.length>=2 &&
      !!highSchoolTeam(mapGet(teams[0],'uid')) && !!highSchoolTeam(mapGet(teams[1],'uid'));
  }
  // Resolve the current match's style without writing the device's saved
  // SIMPLE/RBC27 option. Debug previews still take priority offline.
  function modeNativeStyle(controller) {
    if (!controller) return null;
    if (nflPreviewSelected()) return 1;
    const pro=proScorebug(controller);
    if (pro) return pro==='rb'?0:1;
    if (highSchoolMatch(controller)) return 1;
    return null;
  }
  const nativeScorebugStyle=window.rb_scorebug_style;
  // The broadcast scorebugs need their art folders. Until those are found,
  // draw the game's own scorebar so a match never runs without a score.
  let broadcastArt = true, artFolders = true;
  window.fetch?.(CW_ROOT + 'backing.png', {method: 'HEAD'})
    .then(response => { artFolders = response.ok; }, () => { artFolders = false; });

  function highSchoolNativeStyle() {
    if (!broadcastArt) return 0;
    const style=modeNativeStyle(instance(0x00000069));
    return style===null?nativeScorebugStyle.apply(this,arguments):style;
  }
  if (typeof nativeScorebugStyle==='function') window.rb_scorebug_style=highSchoolNativeStyle;

  function simpleModeSelected() {
    if (!broadcastArt) return true;
    const style=modeNativeStyle(instance(0x00000069));
    if (style!==null) return style===0;
    // H2H always uses the same full broadcast scorebug as the host.
    if(window.RBC27.online())return state.forcedScorebug==='rb';
    const manager = instance(0x00000062);
    if (manager && manager.gmlmap_options !== undefined && manager.gmlmap_options !== null && manager.gmlmap_options !== -1) {
      const option = mapGet(manager.gmlmap_options, 'op_scorebug');
      if (option !== undefined && option !== null) return numeric(option, 1) === 0;
    }
    return false;
  }

  function pickCanvas() {
    const candidates = [...document.querySelectorAll('canvas')];
    return candidates.find(c => c.id === 'canvas') ||
      candidates.find(c => c.width > 400 && c.height > 200) || candidates[0] || null;
  }

  function makeCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  function imageToCanvas(img) {
    const canvas = makeCanvas(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    return canvas;
  }

  function imageToSizedCanvas(img, width, height) {
    const canvas = makeCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, width, height);
    return canvas;
  }

  async function loadLookup() {
    try {
      const res = await fetch(ROOT + 'v2/lookup.csv', { cache: 'no-cache' });
      if (!res.ok) throw Error('HTTP ' + res.status);
      const lines = (await res.text()).replace(/^\uFEFF/, '').split(/\r?\n/).filter(x => x.trim());
      if (!lines.length) return;
      const header = lines.shift();
      const delimiter = header.includes('\t') ? '\t' : ',';
      const cols = splitDelimited(header, delimiter).map(x => x.trim().toLowerCase());
      if (!cols.includes('uid')) throw Error('lookup.csv must contain a uid column');
      state.rows.clear();
      for (const line of lines) {
        const cells = splitDelimited(line, delimiter);
        const row = {};
        cols.forEach((key, i) => { row[key] = str(cells[i]); });
        if (row.uid) state.rows.set(row.uid, row);
      }
      log('Loaded', state.rows.size, 'team rows.');
      state.matchup = '';
      tick();
    } catch (err) { warn('Cannot read lookup.csv:', err); }
  }

  // School networks and weak Wi-Fi drop or stall the odd request. Without a
  // time limit one stuck image kept the TV scorebug hidden for the whole game.
  function loadImage(url, attempt = 0) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      let timer = 0;
      const failed = () => {
        clearTimeout(timer);
        img.onload = img.onerror = null;
        if (attempt >= 2) return reject(new Error('Image load failed: ' + url));
        setTimeout(() => loadImage(url, attempt + 1).then(resolve, reject), 600);
      };
      timer = setTimeout(failed, 8000);
      img.onload = () => { clearTimeout(timer); resolve(img); };
      img.onerror = failed;
      img.src = attempt ? url + (url.includes('?') ? '&' : '?') + 'retry=' + attempt : url;
    });
  }

  async function loadImageCandidates(candidates, roleLabel) {
    for (const file of candidates) {
      try {
        const img = await loadImage(file);
        return { img, file };
      } catch (_) {}
    }
    throw new Error('Missing ' + roleLabel + ' asset. Tried: ' + candidates.join(', '));
  }

  function splitOverlayCanvases(img, coloredMask) {
    const base = imageToCanvas(img);
    const ctx = base.getContext('2d', { willReadFrequently: true });
    const image = ctx.getImageData(0, 0, base.width, base.height);
    const src = image.data;
    // overlay.png has white, opaque pixels even outside the NEW rounded logo
    // panels. Under multiply those pixels still become white because the
    // destination is transparent. Clip both ends to the *actual alpha* of
    // colors.png, leaving the central backing/CW logo completely untouched.
    const coloredCtx = coloredMask.getContext('2d', { willReadFrequently: true });
    const coloredAlpha = coloredCtx.getImageData(0, 0, coloredMask.width, coloredMask.height).data;
    const mult = makeCanvas(base.width, base.height);
    const multCtx = mult.getContext('2d', { willReadFrequently: true });
    const normal = makeCanvas(base.width, base.height);
    const normalCtx = normal.getContext('2d', { willReadFrequently: true });
    const multImg = multCtx.createImageData(base.width, base.height);
    const normalImg = normalCtx.createImageData(base.width, base.height);
    for (let i = 0; i < src.length; i += 4) {
      const pixelX = (i / 4) % base.width;
      const isLogoPanel = pixelX < CW_LOGO_EDGES[0] || pixelX >= CW_LOGO_EDGES[1];
      // Keep every clipped / transparent pixel transparent across all layers.
      // Never use a rectangle crop: the mask also contains rounded corners.
      if (isLogoPanel && !coloredAlpha[i + 3]) continue;
      const r = src[i], g = src[i+1], b = src[i+2], a = src[i+3];
      if (!a) continue;
      const isOrange = r > 180 && g > 40 && b < 90 && g < 170;
      const target = isOrange ? normalImg.data : multImg.data;
      target[i] = r; target[i+1] = g; target[i+2] = b; target[i+3] = a;
    }
    multCtx.putImageData(multImg, 0, 0);
    normalCtx.putImageData(normalImg, 0, 0);
    return { multiply: mult, normal };
  }

  async function loadFonts() {
    if (!window.FontFace) return;
    try {
      const fontSpecs = [
        ['RBCPixelPurl', 'PixelPurl.ttf'],
        ['RBCBounce', 'ByteBounce.ttf'],
        ['RBCRasterForge', 'RasterForge.ttf'],
        ['RBCSelika', 'CsSelikaPixelRegularDemo-xRAmq.otf']
      ];
      const results = await Promise.allSettled(fontSpecs.map(async ([family, filename]) => {
        let face = new FontFace(family, `url("${ROOT}${filename}")`);
        try { return await face.load(); }
        catch (_) { face = new FontFace(family, 'url("beta/PixelOperator8-Bold.woff2")'); }
        return face.load();
      }));
      results.forEach((result, i) => {
        if (result.status === 'fulfilled') document.fonts.add(result.value);
        else warn('Failed loading', fontSpecs[i][1]);
      });
      state.fontsReady = true;
      state.fox.labelCache.clear();
      draw();
    } catch (err) { warn('Font load problem:', err); }
  }

  async function loadCWAssets() {
    try {
      const overlay = await loadImageCandidates([
        CW_ROOT + 'overlay.png?v=cw5', CW_ROOT + 'Overlay.png?v=cw5', CW_ROOT + 'cw_overlay.png?v=cw5', CW_ROOT + 'CW_overlay.png?v=cw5'
      ], 'cw overlay');
      const colors = await loadImageCandidates([
        CW_ROOT + 'colors.png?v=cw5', CW_ROOT + 'Colors.png?v=cw5', CW_ROOT + 'cw_colors.png?v=cw5', CW_ROOT + 'CW_colors.png?v=cw5', CW_ROOT + 'color.png?v=cw5'
      ], 'cw colors');
      const backing = await loadImageCandidates([
        CW_ROOT + 'backing.png', CW_ROOT + 'Backing.png', CW_ROOT + 'cw_backing.png', CW_ROOT + 'CW_backing.png', CW_ROOT + 'background.png'
      ], 'cw backing');

      state.cw.backing = imageToCanvas(backing.img);
      state.cw.colorsTemplate = imageToCanvas(colors.img);
      const split = splitOverlayCanvases(overlay.img, state.cw.colorsTemplate);
      state.cw.overlayMultiply = split.multiply;
      state.cw.overlayNormal = split.normal;
      state.cw.loaded = true;
      state.cw.lastAssetNames = { overlay: overlay.file, colors: colors.file, backing: backing.file };
      log('CW assets loaded:', state.cw.lastAssetNames);
      draw();
    } catch (err) {
      warn('CW asset load problem:', err);
    }
  }

  // ABC has its own 640x77 art stack. Mask side shading by the actual
  // color layer's alpha so rounded corners remain transparent. The center
  // shading still applies above the dark backing. Arrows are drawn last.
  function maskABCOverlay(img, colorsCanvas) {
    const overlayCanvas = imageToCanvas(img);
    const ctx = overlayCanvas.getContext('2d', { willReadFrequently: true });
    const image = ctx.getImageData(0, 0, overlayCanvas.width, overlayCanvas.height);
    const colorData = colorsCanvas.getContext('2d', { willReadFrequently: true })
      .getImageData(0, 0, colorsCanvas.width, colorsCanvas.height).data;
    for (let y = 0; y < ABC_H; y++) {
      for (let x = 0; x < ESPN_W; x++) {
        const i = (y * ESPN_W + x) * 4;
        if ((x < 260 || x >= 380) && colorData[i + 3] === 0) {
          image.data[i + 3] = 0;
        }
      }
    }
    ctx.putImageData(image, 0, 0);
    return overlayCanvas;
  }

  async function loadABCAssets() {
    try {
      const files = await Promise.all([
        loadImageCandidates([ABC_ROOT + 'backing.png', ABC_ROOT + 'Backing.png'], 'ABC backing'),
        loadImageCandidates([ABC_ROOT + 'colors.png', ABC_ROOT + 'Colors.png'], 'ABC colors'),
        loadImageCandidates([ABC_ROOT + 'overlay.png', ABC_ROOT + 'Overlay.png'], 'ABC overlay'),
        loadImageCandidates([ABC_ROOT + 'awayarrow.png', ABC_ROOT + 'AwayArrow.png'], 'ABC awayarrow'),
        loadImageCandidates([ABC_ROOT + 'homearrow.png', ABC_ROOT + 'HomeArrow.png'], 'ABC homearrow')
      ]);
      for (const f of files) {
        if (f.img.naturalWidth !== ABC_W || f.img.naturalHeight !== ABC_H) {
          throw Error(`${f.file} must be ${ABC_W}x${ABC_H}; got ${f.img.naturalWidth}x${f.img.naturalHeight}`);
        }
      }
      const abc = state.abc;
      abc.backing = imageToCanvas(files[0].img);
      abc.colorsTemplate = imageToCanvas(files[1].img);
      abc.overlayMultiply = maskABCOverlay(files[2].img, abc.colorsTemplate);
      abc.awayArrow = imageToCanvas(files[3].img);
      abc.homeArrow = imageToCanvas(files[4].img);
      abc.loaded = true;
      abc.lastAssetNames = {
        backing: files[0].file, colors: files[1].file,
        overlay: files[2].file, awayArrow: files[3].file, homeArrow: files[4].file
      };
      log('ABC assets loaded:', abc.lastAssetNames);
      tick();
    } catch (err) { warn('ABC asset load problem:', err); }
  }



  function maskESPNOverlay(img, colorsCanvas) {
    const overlayCanvas = imageToSizedCanvas(img, ESPN_W, ESPN_H);
    const ctx = overlayCanvas.getContext('2d', { willReadFrequently: true });
    const image = ctx.getImageData(0, 0, ESPN_W, ESPN_H);
    const colorData = colorsCanvas.getContext('2d', { willReadFrequently: true })
.getImageData(0, 0, ESPN_W, ESPN_H).data;
    for (let y = 0; y < ESPN_H; y++) {
      for (let x = 0; x < ESPN_W; x++) {
        const i = (y * ESPN_W + x) * 4;
        if ((x < 250 || x >= 390) && colorData[i + 3] === 0) image.data[i + 3] = 0;
      }
    }
    ctx.putImageData(image, 0, 0);
    return overlayCanvas;
  }

  function tintSingleTemplate(templateCanvas, teamHex, expect) {
    if (!templateCanvas) return null;
    const image = templateCanvas.getContext('2d', { willReadFrequently: true })
.getImageData(0, 0, ESPN_W, ESPN_H);
    const team = rgb(teamHex) || [255,255,255];
    const data = image.data;
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      const matches = !expect || (data[i] === expect[0] && data[i+1] === expect[1] && data[i+2] === expect[2]);
      if (matches) {
        data[i] = team[0]; data[i+1] = team[1]; data[i+2] = team[2];
      }
    }
    const out = makeCanvas(ESPN_W, ESPN_H);
    out.getContext('2d').putImageData(image, 0, 0);
    return out;
  }

  async function loadESPNAssets() {
    try {
      const files = await Promise.all([
        loadImageCandidates([ESPN_ROOT + 'backing.png', ESPN_ROOT + 'Backing.png'], 'ESPN backing'),
        loadImageCandidates([ESPN_ROOT + 'colors.png', ESPN_ROOT + 'color.png', ESPN_ROOT + 'Colors.png', ESPN_ROOT + 'Color.png'], 'ESPN colors'),
        loadImageCandidates([ESPN_ROOT + 'overlay.png', ESPN_ROOT + 'Overlay.png'], 'ESPN overlay'),
        loadImageCandidates([ESPN_ROOT + 'awayarrow.png', ESPN_ROOT + 'AwayArrow.png'], 'ESPN awayarrow'),
        loadImageCandidates([ESPN_ROOT + 'homearrow.png', ESPN_ROOT + 'HomeArrow.png'], 'ESPN homearrow'),
        loadImageCandidates([ESPN_ROOT + 'awaycolor.png', ESPN_ROOT + 'AwayColor.png'], 'ESPN awaycolor'),
        loadImageCandidates([ESPN_ROOT + 'homecolor.png', ESPN_ROOT + 'HomeColor.png'], 'ESPN homecolor'),
        loadImageCandidates([ESPN_ROOT + 'awayoverlay.png', ESPN_ROOT + 'AwayOverlay.png'], 'ESPN awayoverlay'),
        loadImageCandidates([ESPN_ROOT + 'homeoverlay.png', ESPN_ROOT + 'HomeOverlay.png'], 'ESPN homeoverlay'),
        loadImageCandidates([ESPN_ROOT + 'espn.png', ESPN_ROOT + 'ESPN.png'], 'ESPN logo')
      ]);
      const espn = state.espn;
      espn.backing = imageToSizedCanvas(files[0].img, ESPN_W, ESPN_H);
      espn.colorsTemplate = imageToSizedCanvas(files[1].img, ESPN_W, ESPN_H);
      espn.overlayMultiply = maskESPNOverlay(files[2].img, espn.colorsTemplate);
      espn.awayArrow = imageToSizedCanvas(files[3].img, ESPN_W, ESPN_H);
      espn.homeArrow = imageToSizedCanvas(files[4].img, ESPN_W, ESPN_H);
      espn.awayColorTemplate = imageToSizedCanvas(files[5].img, ESPN_W, ESPN_H);
      espn.homeColorTemplate = imageToSizedCanvas(files[6].img, ESPN_W, ESPN_H);
      espn.awayOverlay = imageToSizedCanvas(files[7].img, ESPN_W, ESPN_H);
      espn.homeOverlay = imageToSizedCanvas(files[8].img, ESPN_W, ESPN_H);
      espn.logo = imageToSizedCanvas(files[9].img, ESPN_W, ESPN_H);
      espn.loaded = true;
      espn.loadError = '';
      espn.lastAssetNames = {
        backing: files[0].file, colors: files[1].file, overlay: files[2].file,
        awayArrow: files[3].file, homeArrow: files[4].file,
        awayColor: files[5].file, homeColor: files[6].file,
        awayOverlay: files[7].file, homeOverlay: files[8].file,
        logo: files[9].file
      };
      log('ESPN assets loaded:', espn.lastAssetNames);
      tick();
    } catch (err) {
      state.espn.loaded = false;
      state.espn.loadError = String(err);
      warn('ESPN asset load problem:', err);
    }
  }



  async function loadNFLESPNAssets() {
    // The college mark includes the entire transparent scorebar. Crop once.
    // Keep drawing with the pixel-font fallback if the image is unavailable.
    try {
      state.nflespn.logo=nflCrest(await loadImage(ESPN_ROOT+'espn.png'));
      if (!state.stopped && state.current?.scorebug==='nflespn') draw();
    } catch(error) {
      state.nflespn.loadError=String(error);
    }
  }

  async function loadFOXAssets() {
    try {
      const files = await Promise.all([
        loadImageCandidates([FOX_ROOT + 'backing.png', FOX_ROOT + 'Backing.png'], 'FOX backing'),
        loadImageCandidates([FOX_ROOT + 'colors.png', FOX_ROOT + 'Colors.png'], 'FOX colors'),
        loadImageCandidates([FOX_ROOT + 'overlay.png', FOX_ROOT + 'Overlay.png'], 'FOX overlay'),
        loadImageCandidates([FOX_ROOT + 'awayarrow.png', FOX_ROOT + 'AwayArrow.png', FOX_ROOT + 'awaytimeout.png'], 'FOX away arrow'),
        loadImageCandidates([FOX_ROOT + 'homearrow.png', FOX_ROOT + 'HomeArrow.png', FOX_ROOT + 'hometimeout.png'], 'FOX home arrow')
      ]);
      const fox = state.fox;
      fox.backing = imageToCanvas(files[0].img);
      fox.colorsTemplate = imageToCanvas(files[1].img);
      fox.overlayMultiply = imageToCanvas(files[2].img);
      fox.awayDecor = imageToCanvas(files[3].img);
      fox.homeDecor = imageToCanvas(files[4].img);
      fox.loaded = true;
      fox.lastAssetNames = { backing: files[0].file, colors: files[1].file, overlay: files[2].file, awayDecor: files[3].file, homeDecor: files[4].file };
      log('FOX assets loaded:', fox.lastAssetNames);
      tick();
    } catch (err) { state.fox.loadError = String(err); warn('FOX asset load problem:', err); }
  }

  function tintFOXColors(awayHex, homeHex) {
    const layout = state.fox;
    if (!layout.colorsTemplate) return null;
    const key = awayHex + '/' + homeHex;
    if (layout.tintKey === key && layout.tinted) return layout.tinted;
    const image = layout.colorsTemplate.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, FOX_W, FOX_H);
    const away = rgb(awayHex) || [208,0,255];
    const home = rgb(homeHex) || [51,202,78];
    const data = image.data;
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      if (data[i] === 234 && data[i+1] === 81 && data[i+2] === 214) { data[i]=away[0]; data[i+1]=away[1]; data[i+2]=away[2]; }
      else if (data[i] === 50 && data[i+1] === 201 && data[i+2] === 78) { data[i]=home[0]; data[i+1]=home[1]; data[i+2]=home[2]; }
    }
    const out = makeCanvas(FOX_W, FOX_H);
    out.getContext('2d').putImageData(image,0,0);
    layout.tinted = out;
    layout.tintKey = key;
    return out;
  }

  // CBS's overlay shades both colored sides and the center backing. Its
  // transparent corners are defined by colors.png on the sides, and backing.png
  // in the center; white multiply pixels should not create opaque corners.
  function maskCBSOverlay(img, colorMask, backing) {
    const result = imageToCanvas(img);
    const ctx = result.getContext('2d', {willReadFrequently: true});
    const image = ctx.getImageData(0, 0, CBS_W, CBS_H);
    const colors = colorMask.getContext('2d', {willReadFrequently: true})
      .getImageData(0, 0, CBS_W, CBS_H).data;
    const center = backing.getContext('2d', {willReadFrequently: true})
      .getImageData(0, 0, CBS_W, CBS_H).data;
    for (let y = 0; y < CBS_H; y++) for (let x = 0; x < CBS_W; x++) {
      const i = (y * CBS_W + x) * 4;
      // Only the backing reaches the center of the footer below the red mask.
      const mask = (x < 136 || x >= 259) ? colors : center;
      if (!mask[i + 3]) image.data[i + 3] = 0;
    }
    ctx.putImageData(image, 0, 0);
    return result;
  }

  async function loadCBSAssets() {
    try {
      const files = await Promise.all([
        loadImageCandidates([CBS_ROOT + 'backing.png', CBS_ROOT + 'Backing.png'], 'CBS backing'),
        loadImageCandidates([CBS_ROOT + 'colors.png', CBS_ROOT + 'Colors.png'], 'CBS colors'),
        loadImageCandidates([CBS_ROOT + 'overlay.png', CBS_ROOT + 'Overlay.png'], 'CBS overlay'),
        loadImageCandidates([CBS_ROOT + 'cbs.png', CBS_ROOT + 'CBS.png'], 'CBS logo')
      ]);
      for (const f of files) {
        if (f.img.naturalWidth !== CBS_W || f.img.naturalHeight !== CBS_H) {
          throw Error(`${f.file} must be ${CBS_W}x${CBS_H}, got ${f.img.naturalWidth}x${f.img.naturalHeight}`);
        }
      }
      const cbs = state.cbs;
      cbs.backing = imageToCanvas(files[0].img);
      cbs.colorsTemplate = imageToCanvas(files[1].img);
      cbs.overlayMultiply = maskCBSOverlay(files[2].img, cbs.colorsTemplate, cbs.backing);
      cbs.logo = imageToCanvas(files[3].img);
      cbs.lastAssetNames = { backing: files[0].file, colors: files[1].file,
        overlay: files[2].file, logo: files[3].file };
      cbs.loadError = '';
      cbs.loaded = true;
      log('CBS assets loaded', cbs.lastAssetNames);
      tick();
    } catch(err) {
      state.cbs.loaded = false;
      state.cbs.loadError = String(err);
      warn('CBS asset load problem', err);
    }
  }

  function tintCBSColors(awayHex, homeHex, possession) {
    const cbs = state.cbs;
    const key = `${awayHex}/${homeHex}/${possession}`;
    if (cbs.tinted && cbs.tintKey === key) return cbs.tinted;
    const image = cbs.colorsTemplate.getContext('2d', {willReadFrequently: true})
      .getImageData(0, 0, CBS_W, CBS_H);
    const away = rgb(awayHex) || [178,9,55];
    const home = rgb(homeHex) || [4,36,76];
    const possessed = possession === 1 ? home : away;
    const data = image.data;
    let awayCount = 0, homeCount = 0, possCount = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i+3]) continue;
      const r = data[i], g = data[i+1], b = data[i+2];
      let newColor = null;
      if (r === 234 && g === 81 && b === 214) { newColor = away; awayCount++; }
      else if (r === 50 && g === 201 && b === 78) { newColor = home; homeCount++; }
      else if (r === 255 && g === 8 && b === 0) { newColor = possessed; possCount++; }
      if (newColor) {
        data[i] = newColor[0]; data[i+1] = newColor[1]; data[i+2] = newColor[2];
      }
    }
    const canvas = makeCanvas(CBS_W, CBS_H);
    canvas.getContext('2d').putImageData(image, 0, 0);
    cbs.tintKey = key;
    cbs.tinted = canvas;
    cbs.recoloredCounts = [awayCount, homeCount, possCount];
    return canvas;
  }


  // Rankings can be returned for both subdivisions. In mixed FBS/FCS
  // matchups, only the FBS team's ranking should appear on broadcast bugs.
  // Use conference IDs rather than the 'division' field: that field denotes
  // divisions within a conference (often 0 for *both* FBS and FCS teams).
  function isFCSTeam(team) {
    const conference = numeric(mapGet(team, 'conference'));
    return Number.isInteger(conference) && conference >= 20 && conference <= 38;
  }

  function isD2Team(team) {
    const conference = numeric(mapGet(team, 'conference'), -1);
    const uid = numeric(mapGet(team, 'uid'), -1);
    return (conference >= 40 && conference <= 56) ||
      (uid >= 299 && uid <= 458);
  }

  function rankFor(team, controller, slot) {
    const tag = str(controller.gmlteam_conf_tag?.[slot]);
    const tagged = /^#(\d+)/.exec(tag);
    if (tagged) return Number(tagged[1]);
    const uid = numeric(mapGet(team, 'uid'));
    if (!Number.isFinite(uid)) return null;
    try {
      if (typeof gml_Script_s_subdivision_get_team_ranking === 'function') {
        // Read a school's own subdivision rankings, not the first
        // matching position in a different subdivision.
        for (const division of [isD2Team(team) ? 3 : isFCSTeam(team) ? 2 : 1]) {
          const pos = numeric(gml_Script_s_subdivision_get_team_ranking(controller, controller, division, uid));
          if (pos >= 0 && pos < 25) return pos + 1;
        }
      }
    } catch (err) { log('Rank fetch issue:', err); }
    return null;
  }

  function teamInfo(team, fallbackName) {
    const uid = str(mapGet(team, 'uid'));
    const pro=proTeam(uid);
    if (pro) return {uid,name:pro.name,code:pro.code,secondary:pro.secondary,color:hex(rgb(pro.primary)||[38,57,81]),
      colorSource:'pro club',teamtext:pro.name,logo:'',record:{},pro:pro.assetStem};
    const hs=highSchoolTeam(uid);
    if (hs) {
      const primary=window.RBC27HighSchoolFields?.palette(hs).primary ||
        lookupColor(hs.primary) && hex(lookupColor(hs.primary)) || '#0B3069';
      return {uid,name:hs.name || fallbackName,color:primary,colorSource:'high-school database',
        teamtext:hs.mascot || '',logo:'',record:{},highSchool:hs};
    }
    const record = state.rows.get(uid) || {};
    const name = str(mapGet(team, 'name')) || record.name || fallbackName;
    const overrides = [
      ['color', record.color],
      ['primary_color', record.primary_color],
      ['main_color', record.main_color],
      ['colour', record.colour]
    ];
    const selected = overrides.find(([, value]) => lookupColor(value));
    const explicitColor = selected ? lookupColor(selected[1]) : null;
    const shirt = gameColor(mapGet(team, 'colshirt'));
    const helmet = gameColor(mapGet(team, 'colhelmet'));
    const pants = gameColor(mapGet(team, 'colpants'));
    const nearWhite = channels => channels && Math.min(...channels) >= 205 &&
      (Math.max(...channels) - Math.min(...channels)) <= 45;
    const primary = explicitColor ||
      (shirt && !nearWhite(shirt) ? shirt : null) ||
      (helmet && !nearWhite(helmet) ? helmet : null) ||
      (pants && !nearWhite(pants) ? pants : null) ||
      shirt || helmet || pants || [38, 57, 81];
    return { uid, name, color: hex(primary),
      colorSource: selected ? `lookup.csv:${selected[0]}` : 'game fallback',
      teamtext: record.teamtext || record.team_text || record.nickname || record.mascot || '',
      logo: record.logo || record.logo_file || '', record };
  }

  function logoCandidates(info) {
    // All 427 current lookup.csv teams have canonical logo filenames.
    // Do not guess UID.png, slug.png, or row.file: the latter is a FIELD
    // atlas, and probing those names caused spurious 404s on every kickoff.
    const filename = str(info.logo).replace(/\\/g, '/')
      .replace(/^\/?(?:html5game\/)?logos\//i, '');
    return /^(?:d2\/)?[a-z0-9][a-z0-9._ &'()-]*\.(?:png|webp)$/i.test(filename) &&
      !filename.includes('..') ? [filename] : [];
  }
  const matchLogoCache = new Map();
  function loadTeamLogo(filename) {
    let pending = matchLogoCache.get(filename);
    if (!pending) {
      const path = ROOT + 'logos/' + filename.split('/').map(encodeURIComponent).join('/');
      pending = loadImage(path).then(async img => {
        if (typeof img.decode === 'function') await img.decode().catch(() => {});
        return img;
      }).catch(error => { matchLogoCache.delete(filename); throw error; });
      matchLogoCache.set(filename, pending);
      // Small cache for the two currently active teams and a few transitions.
      if (matchLogoCache.size > 12)
        matchLogoCache.delete(matchLogoCache.keys().next().value);
    }
    return pending;
  }

  // Use the same conference mapping as the selection cards, including rebrands.
  // Don't show the previous home league during a change or a slow image load.
  let badge=null;
  function leagueLogo(id) {
    if (badge && id===badge.id) return badge.image;
    const entry=badge={id,image:null};
    const cards=window.RBC27TeamCards;
    if (id>0 && cards) {
      Promise.resolve(cards.conferenceReady).then(async ()=>{
        if (badge!==entry) return;
        const path=cards.conferenceLogoPath?.(id);
        if (!path) return;
        const image=await loadTeamLogo(path);
        if (badge!==entry) return;
        entry.image=image;
        if (!state.stopped && state.current?.homeConference===id) draw();
      }).catch(()=>{}); // Keep the CFB label if the conference has no usable mark.
    }
    return null;
  }

  async function fetchLogo(info, slot, key) {
    if (info.pro) {
      try {
        const image=await window.RBC27FranchiseArt.logo(info.pro);
        if (state.matchup!==key || state.stopped) return;
        state.logos[slot]=image;
        state.lastFrameKey=null;
        draw();
      } catch(error) {warn('NFL logo unavailable:',info.name,error);}
      return;
    }
    if (info.highSchool) {
      const art=window.RBC27HighSchoolFields;
      if (!art) return;
      try {
        await art.ready();
        if (state.matchup !== key || state.stopped) return;
        const logo=art.scorebugLogo(info.highSchool);
        if (logo) {state.logos[slot]=logo;state.lastFrameKey=null;draw();}
      } catch(error) {warn('High-school logo unavailable:',info.name,error);}
      return;
    }
    const candidates = logoCandidates(info);
    for (const filename of candidates) {
      try {
        const img = await loadTeamLogo(filename);
        if (state.matchup !== key || state.stopped) return;
        state.logos[slot] = img;
        draw();
        return;
      } catch (_) {}
    }
    if (state.matchup === key) log('No logo for', info.name, '(tried', candidates, ')');
  }

  function font(size, family) { return `${Math.round(size)}px "${family}", sans-serif`; }

  function drawText(text, bounds, y, color, family, size, options = {}) {
    if (!text) return;
    const ctx = state.ctx;
    let x = (bounds[0] + bounds[1]) / 2 + (options.xOffset || 0);
    const maxWidth = (bounds[1] - bounds[0] - (options.pad || 4));
    const maxHeight = options.maxHeight || (H - 4);
    ctx.save();
    ctx.fillStyle = color;
    ctx.textAlign = options.align || 'center';
    ctx.textBaseline = 'alphabetic';
    let measurement;
    let min = options.minSize || 10;
    for (; size > min; --size) {
      ctx.font = font(size, family);
      measurement = ctx.measureText(text);
      const glyphHeight = (measurement.actualBoundingBoxAscent || size * 0.72) +
        (measurement.actualBoundingBoxDescent || size * 0.2);
      if (measurement.width <= maxWidth && glyphHeight <= maxHeight) break;
    }
    measurement ||= ctx.measureText(text);
    // The score font includes a trailing gap. Align the visible digits
    // with the possession arrow, even while rolling between digit counts.
    if (options.centerInk) {
      const offset = (measurement.actualBoundingBoxLeft - measurement.actualBoundingBoxRight) / 2;
      if (Number.isFinite(offset)) x += offset;
    }
    const ascent = measurement.actualBoundingBoxAscent || size * 0.72;
    const descent = measurement.actualBoundingBoxDescent || size * 0.2;
    const baseY = y + (ascent - descent) / 2 + (options.yOffset || 0);
    if (options.fitWidth) {ctx.font=font(size,family);ctx.fillText(text,x,baseY,maxWidth);}
    else ctx.fillText(text, x, baseY);
    ctx.restore();
  }

  function drawLogo(img, range, y0 = 0, y1 = H, padX = 8, padY = 4) {
    const naturalW=img?.naturalWidth || img?.width;
    const naturalH=img?.naturalHeight || img?.height;
    if (!naturalW || !naturalH) return;
    const ctx = state.ctx;
    const maxW = Math.max(1, range[1] - range[0] - padX);
    const maxH = Math.max(1, y1 - y0 - padY);
    const scale = Math.min(maxW / naturalW, maxH / naturalH);
    const w = naturalW * scale;
    const h = naturalH * scale;
    // CFP scales its entire strip continuously to the viewport. Other
    // broadcasts keep the original nearest-neighbor pixel treatment.
    ctx.imageSmoothingEnabled = state.current?.scorebug === 'cfp';
    ctx.drawImage(img, Math.round((range[0] + range[1] - w) / 2),
      Math.round(y0 + (y1 - y0 - h) / 2), Math.round(w), Math.round(h));
  }

  function titleCaseOrdinal(text) {
    return str(text).replace(/\b(\d+)(ST|ND|RD|TH)\b/g, (_, num, suf) => num + suf.toLowerCase());
  }

  function downDistance(c) {
    const down = numeric(c.gmldown);
    if (down < 1 || down > 4 || numeric(c.gmlkicking, 0) !== 0) return '';
    const live = numeric(c.gmlstate);
    if (live !== 2 && !(live === 10 && numeric(c.gmlstate_previous) === 2)) return '';
    const suffix = ['1st','2nd','3rd','4th'][down-1];
    const yards = numeric(c.gmlyards, 10);
    const location = numeric(c.gmlx_yards, -1);
    const distance = (location > 0 && (location < 300 || location > 2300)) ? 'Goal' :
      (yards < 1 ? 'Inches' : String(Math.round(yards)));
    return suffix + ' & ' + distance;
  }

  // Some saves return blank/0-0 results for the controller's team maps even
  // though completed fixtures exist in the season schedule. Use live team
  // records first; fall back to completed games in the manager's season schedule.
  // This reads the game database, NOT the static Teams_CO.txt/lookup.csv files.
  function recordValues(team) {
    return {
      wins: Math.max(0, Math.floor(numeric(mapGet(team, 'wins'), 0))),
      losses: Math.max(0, Math.floor(numeric(mapGet(team, 'losses'), 0))),
      confWins: Math.max(0, Math.floor(numeric(mapGet(team, 'wins_cnf'), 0))),
      confLosses: Math.max(0, Math.floor(numeric(mapGet(team, 'losses_cnf'), 0)))
    };
  }

  function hasSeasonResults(record) {
    return record && record.wins + record.losses > 0;
  }

  function formatRecordNumbers(record, showZeroRecord = false) {
    if (!hasSeasonResults(record) && !showZeroRecord) return '';
    const overall = `${record.wins}-${record.losses}`;
    return record.confWins + record.confLosses > 0
      ? `${overall} (${record.confWins}-${record.confLosses})` : overall;
  }

  function safeListSize(list) {
    if (typeof ds_list_size !== 'function' || typeof ds_list_find_value !== 'function') return 0;
    try {
      const n = numeric(ds_list_size(list), 0);
      return n > 0 && n < 50000 ? Math.floor(n) : 0;
    } catch (_) { return 0; }
  }

  function safeListItem(list, index) {
    try { return ds_list_find_value(list, index); }
    catch (_) { return null; }
  }

  // The season fixture references use team LIST INDICES, not necessarily UIDs.
  // Resolve them through manager.gmlteamlist to avoid relying on uid==index.
  // Rebuild only on a new matchup, never each 100 ms overlay update.
  function buildFixtureRecords(manager) {
    const records = new Map();
    const byIndex = [];
    const byUid = new Map();
    if (!manager) return records;
    const teams = manager.gmlteamlist;
    const teamCount = safeListSize(teams);
    for (let i = 0; i < teamCount; i++) {
      const teamMap = safeListItem(teams, i);
      const uid = numeric(mapGet(teamMap, 'uid'));
      if (!Number.isFinite(uid)) continue;
      byIndex[i] = { uid: String(uid), conference: numeric(mapGet(teamMap, 'conference'), -1) };
      byUid.set(uid, byIndex[i]);
    }
    const fixtures = manager.gmlschedule;
    const fixtureCount = safeListSize(fixtures);
    let played = 0;
    for (let i = 0; i < fixtureCount; i++) {
      const fixture = safeListItem(fixtures, i);
      const aIndex = numeric(mapGet(fixture, 'away_team'), -1);
      const hIndex = numeric(mapGet(fixture, 'home_team'), -1);
      // GameMaker's competition schedule stores UIDs (s_get_team_by_id
      // resolves by UID). Retain index fallback for legacy schedules.
      const a = byUid.get(aIndex) || byIndex[aIndex];
      const h = byUid.get(hIndex) || byIndex[hIndex];
      if (!a || !h || a.uid === h.uid) continue;
      const aScore = numeric(mapGet(fixture, 'away_score'));
      const hScore = numeric(mapGet(fixture, 'home_score'));
      // A result exists only when BOTH scores are nonnegative. A -1 means
      // the matchup has not been played; avoid counting future games.
      if (!Number.isFinite(aScore) || !Number.isFinite(hScore) || aScore < 0 || hScore < 0) continue;
      played++;
      const aRec = records.get(a.uid) || { wins: 0, losses: 0, confWins: 0, confLosses: 0 };
      const hRec = records.get(h.uid) || { wins: 0, losses: 0, confWins: 0, confLosses: 0 };
      const sameConf = a.conference >= 0 && a.conference === h.conference;
      if (aScore > hScore) {
        aRec.wins++; hRec.losses++;
        if (sameConf) { aRec.confWins++; hRec.confLosses++; }
      } else if (hScore > aScore) {
        hRec.wins++; aRec.losses++;
        if (sameConf) { hRec.confWins++; aRec.confLosses++; }
      }
      // A tied fixture does not count as a win or loss.
      records.set(a.uid, aRec);
      records.set(h.uid, hRec);
    }
    log('Fixture record fallback scanned', fixtureCount, 'fixtures,', played, 'played');
    return records;
  }

  function formatTeamRecord(team, manager, slot) {
    const uid = str(mapGet(team, 'uid'));
    const d2 = isD2Team(team);
    let record = recordValues(team);
    let source = 'controller team';
    // If controller map has lost its season totals, try the master team list
    // before deriving them from completed results.
    if (!hasSeasonResults(record) && manager) {
      if (!state.masterTeams || state.masterTeamsSource !== manager.gmlteamlist) {
        state.masterTeams = new Map();
        state.masterTeamsSource = manager.gmlteamlist;
        const count = safeListSize(manager.gmlteamlist);
        for (let i = 0; i < count; i++) {
          const row = safeListItem(manager.gmlteamlist, i);
          const id = str(mapGet(row, 'uid'));
          if (id) state.masterTeams.set(id, row);
        }
      }
      const masterTeam = state.masterTeams.get(uid);
      if (masterTeam) {
        const candidate = recordValues(masterTeam);
        if (hasSeasonResults(candidate)) { record = candidate; source = 'master team'; }
      }
    }
    // Recover season results if absent, OR just conference results if the
    // controller carries an overall record but has zero conference totals.
    // No guessing: we only count fixtures with completed nonnegative scores.
    if (manager && (!hasSeasonResults(record) || record.confWins + record.confLosses === 0)) {
      if (!state.fixtureRecords) state.fixtureRecords = buildFixtureRecords(manager);
      const candidate = state.fixtureRecords.get(uid);
      if (candidate) {
        if (!hasSeasonResults(record) && hasSeasonResults(candidate)) {
          record = { ...candidate };
          source = 'completed fixtures';
        } else if (hasSeasonResults(record) && candidate.confWins + candidate.confLosses > 0 &&
                   record.confWins + record.confLosses === 0) {
          record = { ...record, confWins: candidate.confWins, confLosses: candidate.confLosses };
          source += ' + completed conference fixtures';
        }
      }
    }
    state.recordDiagnostics[slot] = {
      uid, source, data: record, display: formatRecordNumbers(record, d2),
      raw: { wins: mapGet(team, 'wins'), losses: mapGet(team, 'losses'),
        wins_cnf: mapGet(team, 'wins_cnf'), losses_cnf: mapGet(team, 'losses_cnf') }
    };
    return formatRecordNumbers(record, d2);
  }

  function getHumanTimeouts(c) {
    // In dynasty, the engine stores the HUMAN team's remaining timeouts in
    // gmltimeouts, regardless of whether that team is away or home. The _p2
    // value is the other team / exhibition player 2, not necessarily human.
    const direct = numeric(c.gmltimeouts);
    if (Number.isFinite(direct)) return Math.max(0, Math.min(3, Math.floor(direct)));
    try {
      if (typeof gml_Script_s_count_timeouts === 'function') {
        const total = numeric(gml_Script_s_count_timeouts(c, c));
        if (Number.isFinite(total)) return Math.max(0, Math.min(3, Math.floor(total)));
      }
    } catch (err) { log('timeout read failed', err); }
    return 0;
  }


  function cpuTimeouts(c) {
    const shown=window.RBC27Timeouts?.shown?.(c);
    return shown==null?null:Math.max(0,Math.min(3,Math.floor(numeric(shown,0))));
  }
  function onlineTimeouts(c) {
    // Exhibition H/H stores away/home in separate native controller fields.
    // Do not change dynasty/exhibition scorebug timeout behavior.
    if(!window.RBC27.online())return null;
    return [c.gmltimeouts,c.gmltimeouts_p2].map(value=>
      Math.max(0,Math.min(3,Math.floor(numeric(value,0)))));
  }
  function drawVisibleTimeouts(renderer) {
    const current=state.current;
    if(current?.onlineTimeouts) {
      renderer(0,current.onlineTimeouts[0]);
      renderer(1,current.onlineTimeouts[1]);
    } else if(current) {
      renderer(current.humanTeam,current.humanTimeouts);
      // The CPU's own timeouts (gameplay/timeouts.js), one-player games.
      if(current.cpuTimeouts!=null) renderer(1-current.humanTeam,current.cpuTimeouts);
    }
  }
  // Trust the match controller before the page-level variable: the latter can
  // hold a network chosen for an earlier matchup after a save/load transition.
  // All-SEC matchups are deterministically ABC, regardless of whether an older
  // cached RetroBowl.js left an outdated network in either location.
  // Mixed-conference games must NOT be forced to ABC: they still use the
  // broadcast selector's normal 50/50 cross-conference selection.
  function isSecBroadcastTeam(team) {
    if (!team) return false;
    const conference = numeric(mapGet(team, 'conference'));
    return conference === 11 || conference === 17;
  }
  function isAllSecMatch(controller) {
    const teams = controller?.gmlteam;
    return Array.isArray(teams) && teams.length >= 2 &&
      isSecBroadcastTeam(teams[0]) && isSecBroadcastTeam(teams[1]);
  }
  function selectedScorebug(controller, manager = instance(0x00000062)) {
    if (!artFolders) return proScorebug(controller) ? 'nflnbc' : 'nbc';
    const forced = str(state.forcedScorebug).toLowerCase();
    const nfl=window.RBC27H2HGameplay?.nflScorebug;
    if (nfl) return nfl;
    if (window.RBC27.online() && forced && !offlineNFL(forced)) return forced;
    const nflPreview=nflPreviewSelected();
    if (nflPreview) return nflPreview;
    const pro=proScorebug(controller);
    if (pro) return pro;
    if (highSchoolMatch(controller)) return 'cbs';
    // Playoff branding takes priority even if a network was already assigned.
    if (!state.cfp.loadError && cfp?.isPlayoff(controller, manager, mapGet)) return 'cfp';
    if (forced && forced !== 'cfp' && !offlineNFL(forced)) return forced;
    const controllerNetwork = str(controller?.gmlscorebug).toLowerCase();
    if (isAllSecMatch(controller)) {
      if (controllerNetwork && controllerNetwork !== 'abc') {
        const key = String(controller?.id ?? '') + ':' +
          String(mapGet(controller.gmlteam[0], 'uid')) + '@' +
          String(mapGet(controller.gmlteam[1], 'uid'));
        if (state.secOverrideNotified !== key) {
          state.secOverrideNotified = key;
          warn('SEC-vs-SEC should be ABC, but RetroBowl.js reported',
            controllerNetwork + '. Rendering ABC; check browser caching of RetroBowl.js.');
        }
      }
      return 'abc';
    }
    const network = controllerNetwork || str(window.scorebug || window.RBCBroadcast?.scorebug || 'espn').toLowerCase();
    return network === 'cfp' ? 'espn' : network;
  }

  function selectedJersey(manager, side, team, fallback, units) {
    // Read the selected match uniform, including alternates. The native
    // shader stores BGR divided by 256, Franchise stages BGR divided by 255.
    const kit = side ? manager.gmlcol_shirt_home : manager.gmlcol_shirt_away;
    if (kit && [0, 1, 2].every(i => Number.isFinite(kit[i]))) {
      return hex([kit[2], kit[1], kit[0]].map(channel => channel * units));
    }
    const shirt = mapGet(team, 'colshirt');
    // Franchise stages its team-map fallback as a literal $RRGGBB.
    if (units===255 && /^\$[a-f0-9]{6}$/i.test(shirt)) return '#'+shirt.slice(1).toUpperCase();
    const jersey = gameColor(typeof shirt === 'number' ? '0x' + shirt.toString(16) : shirt);
    return jersey ? hex(jersey) : fallback;
  }

  function gameSnapshot(c, manager) {
    const teams = c.gmlteam;
    if (!Array.isArray(teams) || !teams[0] || !teams[1]) return null;
    const away = teamInfo(teams[0], 'Away');
    const home = teamInfo(teams[1], 'Home');
    // Player names replace only online scorebug labels; never rename teams
    // or change logos, colors, possession, records or offline gameplay.
    const onlineNames=window.RBC27H2HGameplay?.scorebugNames;
    const onlineRecords=window.RBC27H2HGameplay?.scorebugRecords;
    const exhibition=!!(window.global?.gmlexhibition||window.global?.rbCollegeExhibition||Array.isArray(onlineNames));
    if(Array.isArray(onlineNames)){
      if(onlineNames[0])away.name=String(onlineNames[0]);
      if(onlineNames[1])home.name=String(onlineNames[1]);
    }
    const highSchool=!!(away.highSchool && home.highSchool);
    const pro=!!(away.pro && home.pro);
    const matchId = `${away.uid}@${home.uid}:${c.id ?? ''}:${highSchool?'high-school':exhibition?'exhibition':'dynasty'}`;
    if (matchId !== state.matchup) {
      state.matchup = matchId;
      state.cfp.fade = null;
      state.fixtureRecords = null;
      state.masterTeams = null;
      state.masterTeamsSource = null;
      state.recordDiagnostics = [null, null];
      state.possessionStrip=null;
      state.logos = [null, null];
      state.ranks = exhibition ? [null,null] : [rankFor(teams[0], c, 0), rankFor(teams[1], c, 1)];
      // Numeric college rankings should not be prefixed to usernames.
      if(Array.isArray(onlineNames)){
        if(onlineNames[0])state.ranks[0]=null;
        if(onlineNames[1])state.ranks[1]=null;
      }
      // Preserve normal rankings in same-subdivision games. When exactly
      // one side is FCS, hide that side's rank across every custom network.
      const awayFCS = isFCSTeam(teams[0]);
      const homeFCS = isFCSTeam(teams[1]);
      if (awayFCS !== homeFCS) {
        if (awayFCS) state.ranks[0] = null;
        if (homeFCS) state.ranks[1] = null;
      }
      // Lookup must complete before teamInfo has the canonical logo filename.
      // Its completion resets matchup and retries with the verified row.
      if (highSchool || pro || state.rows.size) {
        void fetchLogo(away, 0, matchId);
        void fetchLogo(home, 1, matchId);
      }
      log('Match:', away.name, '@', home.name, 'ranks:', state.ranks);
    }
    const scorebug=selectedScorebug(c, manager);
    if (hdNFL(scorebug) || scorebug==='tnt') {
      [away,home].forEach((info,i)=>{
        info.code ||= str(mapGet(teams[i],'tla')).toUpperCase().slice(0,3);
      });
    }
    const scores = c.gmlteam_score;
    const quarter = numeric(c.gmlquarter, 1);
    const overtime = Boolean(c.gmlcollege_overtime) || quarter > 4;
    const timedOvertime = pro && !!c.rbNflOvertime;
    const otRound = numeric(timedOvertime ? c.rbNflOvertime.period : c.gmlcollege_overtime_round, 1);
    const quarterText = overtime ? (otRound > 1 ? `${otRound}OT` : 'OT') :
      (['1st','2nd','3rd','4th'][Math.max(0, Math.min(quarter-1, 3))] || '1st');
    const mins = Math.max(0, Math.floor(numeric(c.gmlminutes, 0)));
    const secs = Math.max(0, Math.min(59, Math.floor(numeric(c.gmlseconds, 0))));
    const humanTeam = Math.max(0, Math.min(1, Math.floor(numeric(c.gmlhuman_team, 0))));
    const poss = Math.max(0, Math.min(1, Math.floor(numeric(c.gmlpossession, 0))));
    const humanTimeouts = getHumanTimeouts(c);
    const cpuRemaining = cpuTimeouts(c);
    if (scorebug==='cfp' || scorebug==='nfltnf') {
      const units=scorebug==='nfltnf' && pro && !exhibition ? 255 : 256;
      away.jersey = selectedJersey(manager, 0, teams[0], away.color, units);
      home.jersey = selectedJersey(manager, 1, teams[1], home.color, units);
    }
    const onlineRemaining=onlineTimeouts(c);
    let sideTimeouts=onlineRemaining;
    if (!sideTimeouts && (scorebug==='cfp' || scorebug==='nbc' || scorebug==='tnt' || scorebug==='usa' || fcsStyle(scorebug) || hdNFL(scorebug))) {
      const second = cpuRemaining ?? Math.max(0, Math.min(3, Math.floor(numeric(c.gmltimeouts_p2, 0))));
      sideTimeouts = humanTeam && !window.RBC27.bothHuman()
        ? [second, humanTimeouts] : [humanTimeouts, second];
    }
    const records=Array.isArray(onlineRecords)?onlineRecords:exhibition?['','']:
      [formatTeamRecord(teams[0],manager,0),formatTeamRecord(teams[1],manager,1)];
    if (hdNFL(scorebug) && pro && !exhibition) {
      teams.slice(0,2).forEach((team,i)=>{
        const ties=numeric(mapGet(team,'ties'),0);
        if (ties) records[i]=(records[i]||'0-0')+'-'+ties;
      });
    }
    return {
      away, home, highSchool, onlineNames:Array.isArray(onlineNames),
      awayScore: Math.max(0, Math.floor(numeric(scores?.[0], 0))),
      homeScore: Math.max(0, Math.floor(numeric(scores?.[1], 0))),
      quarterText: titleCaseOrdinal(quarterText),
      clock: overtime && !timedOvertime ? '' : `${mins}:${String(secs).padStart(2, '0')}`,
      down: titleCaseOrdinal(downDistance(c)),
      downPossession: poss,
      // Per-side season record, hidden until the team has played a game.
      records,
      humanTeam,
      humanTimeouts, cpuTimeouts: cpuRemaining, cfpTimeouts:scorebug==='cfp'?sideTimeouts:undefined,
      nflTimeouts:hdNFL(scorebug)?sideTimeouts:undefined,
      nbcTimeouts:scorebug==='nbc'?sideTimeouts:undefined,
      usaTimeouts:scorebug==='usa'?sideTimeouts:undefined,
      usaConference:scorebug==='usa'?window.RBC27TeamCards?.conferenceCode?.(mapGet(teams[1],'conference')):undefined,
      tntTimeouts:scorebug==='tnt'?sideTimeouts:undefined,
      fcsTimeouts:fcsStyle(scorebug)?sideTimeouts:undefined,
      fcsConference:scorebug==='flosports'?window.RBC27TeamCards?.conferenceCode?.(mapGet(teams[1],'conference')):undefined,
      homeConference:scorebug==='tnt' || scorebug==='flosports'?numeric(mapGet(teams[1],'conference'),-1):undefined,
      onlineTimeouts: onlineRemaining,
      scorebug
    };
  }

  function cancelRollFrame() {
    if (state.animationFrame !== null) {
      cancelAnimationFrame(state.animationFrame);
      state.animationFrame = null;
    }
  }

  function resetScoreAnimations() {
    cancelRollFrame();
    state.cfp.fade = null;
    state.possessionStrip=null;
    state.scoreMatchup = '';
    state.lastAnimationPaint = -Infinity;
    state.previousScores = [null, null];
    state.scoreRolls = [null, null];
  }

  function trackScoreChanges(snapshot, now) {
    const values = [snapshot.awayScore, snapshot.homeScore];
    if (state.scoreMatchup !== state.matchup) {
      cancelRollFrame();
      state.scoreMatchup = state.matchup;
      state.previousScores = values;
      state.scoreRolls = [null, null];
      return;
    }
    values.forEach((score, slot) => {
      const previous = state.previousScores[slot];
      if (previous === score) return;
      state.previousScores[slot] = score;
      if (previous === null || score < previous) {
        state.scoreRolls[slot] = null;
        return;
      }
      const roll = state.scoreRolls[slot];
      if (roll) roll.target = score;
      else state.scoreRolls[slot] = { startScore: previous, target: score, start: now, position: previous };
    });
  }

  function advanceScoreRolls(now, stepMs = SCORE_STEP_MS) {
    state.scoreRolls.forEach((roll, slot) => {
      if (!roll) return;
      // Drive every point from the same continuous time base. No pauses,
      // no easing restarts, and arriving extra points extend the target.
      roll.position = Math.min(roll.target,
        roll.startScore + Math.max(0, now - roll.start) / stepMs);
      if (roll.position >= roll.target) state.scoreRolls[slot] = null;
    });
  }

  function drawScore(bounds, score, roll, now, settings = {}) {
    const centerY = settings.centerY ?? 27;
    const color = settings.color || '#000000';
    const typeSize = settings.fontSize || TYPE.score;
    const maxHeight = settings.maxHeight || 63;
    const windowHeight = settings.windowHeight || H;
    const clipTop = settings.clipTop ?? 0;
    const textOptions = {maxHeight, centerInk:settings.centerInk};
    if (!roll) {
      drawText(String(score), bounds, centerY, color, 'RBCBounce', typeSize, textOptions);
      return;
    }
    const lower = Math.floor(roll.position);
    const fractional = roll.position - lower;
    const shift = windowHeight * fractional;
    const ctx = state.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.rect(bounds[0], clipTop, bounds[1] - bounds[0], windowHeight);
    ctx.clip();
    drawText(String(lower), bounds, centerY - shift, color, 'RBCBounce', typeSize, textOptions);
    if (lower < roll.target) {
      drawText(String(lower + 1), bounds, centerY + windowHeight - shift, color, 'RBCBounce', typeSize, textOptions);
    }
    ctx.restore();
  }

  function tintCWColors(awayHex, homeHex) {
    const layout = state.cw;
    if (!layout.colorsTemplate) return null;
    const key = awayHex + '/' + homeHex;
    if (layout.tintKey === key && layout.tinted) return layout.tinted;
    const sourceCtx = layout.colorsTemplate.getContext('2d', { willReadFrequently: true });
    const image = sourceCtx.getImageData(0, 0, layout.colorsTemplate.width, layout.colorsTemplate.height);
    const data = image.data;
    const away = rgb(awayHex) || [178, 9, 55];
    const home = rgb(homeHex) || [4, 36, 76];
    let recoloredAway = 0;
    let recoloredHome = 0;
    // The revised colors.png uses solid #EA51D6 and #32C94E.
    // Match exact template colors, NEVER flood-fill rectangular boundaries:
    // the new clipped corners have zero alpha and must stay transparent.
    // This also prevents recoloring art, text, shading, or accidental pixels.
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3];
      if (alpha === 0) continue;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (r === 234 && g === 81 && b === 214) {
        data[i] = away[0]; data[i + 1] = away[1]; data[i + 2] = away[2];
        recoloredAway++;
      } else if (r === 50 && g === 201 && b === 78) {
        data[i] = home[0]; data[i + 1] = home[1]; data[i + 2] = home[2];
        recoloredHome++;
      }
      // Alpha is intentionally unmodified for every pixel, including corners.
    }
    const tinted = makeCanvas(layout.colorsTemplate.width, layout.colorsTemplate.height);
    tinted.getContext('2d').putImageData(image, 0, 0);
    layout.tinted = tinted;
    layout.tintKey = key;
    log('CW color-mask pixel counts:', { away: recoloredAway, home: recoloredHome });
    if (!recoloredAway || !recoloredHome) {
      warn('CW colors.png did not contain both expected template colors (#EA51D6 / #32C94E).');
    }
    return tinted;
  }

  function drawTimeouts(teamIndex, count, color) {
    // Three *horizontal* mini-bars, not three full-width stacked stripes.
    // Only the user's side receives markers. Active bars use the team's
    // lookup.csv scorebug color, while spent timeouts are faint gray slots.
    const zone = teamIndex === 0 ? LAYOUT.awayTO : LAYOUT.homeTO;
    const ctx = state.ctx;
    const [x0, x1, y0, y1] = zone;
    const slots = 3;
    const gap = 4;
    const barW = (x1 - x0 - (slots - 1) * gap) / slots;
    const remaining = Math.max(0, Math.min(slots, Math.floor(numeric(count, 0))));
    ctx.save();
    for (let i = 0; i < slots; i++) {
      ctx.globalAlpha = i < remaining ? 1 : 0.22;
      ctx.fillStyle = i < remaining ? color : '#808080';
      ctx.fillRect(Math.round(x0 + i * (barW + gap)), y0,
        Math.floor(barW), y1 - y0);
    }
    ctx.restore();
  }

  function drawDownPossession(text, possessionIndex) {
    if (!text) return;
    const box = possessionIndex === 0 ? LAYOUT.awayPoss : LAYOUT.homePoss;
    drawText(text, [box[0], box[1]], 40, '#FFFFFF', 'RBCPixelPurl', TYPE.down,
      { maxHeight: 15, minSize: 12, yOffset: 1 });
  }

  function drawCW(now = performance.now()) {
    if (!state.cw.loaded || !state.current) return;
    advanceScoreRolls(now);
    const ctx = state.ctx;
    // The actual canvas is RENDER_W x RENDER_H. Keep authoring coordinates
    // at 640x56; a context transform scales vector glyphs BEFORE rasterization.
    ctx.setTransform(CW_DISPLAY_SCALE, 0, 0, CW_DISPLAY_SCALE, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(state.cw.backing, 0, 0);
    const tinted = tintCWColors(state.current.away.color, state.current.home.color);
    if (tinted) ctx.drawImage(tinted, 0, 0);
    if (state.cw.overlayMultiply) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(state.cw.overlayMultiply, 0, 0);
      ctx.restore();
    }
    if (state.cw.overlayNormal) ctx.drawImage(state.cw.overlayNormal, 0, 0);

    drawLogo(state.logos[0], LAYOUT.awayLogo, 0, H);
    drawLogo(state.logos[1], LAYOUT.homeLogo, 0, H);

    const awayTitle = state.ranks[0] != null ? `#${state.ranks[0]} ${state.current.away.name}` : state.current.away.name;
    drawText(awayTitle, LAYOUT.awayName, 12, '#000000', 'RBCPixelPurl', TYPE.name,
      { fitWidth:!!state.current.onlineNames, maxHeight: 18, minSize: 12, yOffset: 1, pad: 6 });
    const homeTitle = state.ranks[1] != null ? `#${state.ranks[1]} ${state.current.home.name}` : state.current.home.name;
    drawText(homeTitle, LAYOUT.homeName, 12, '#000000', 'RBCPixelPurl', TYPE.name,
      { fitWidth:!!state.current.onlineNames, maxHeight: 18, minSize: 12, yOffset: 1, pad: 6 });

    drawScore(LAYOUT.awayScore, state.current.awayScore, state.scoreRolls[0], now);
    drawScore(LAYOUT.homeScore, state.current.homeScore, state.scoreRolls[1], now);

    drawText(state.current.quarterText, LAYOUT.centerQuarter, 41, '#FFFFFF', 'RBCPixelPurl', TYPE.quarter,
      { maxHeight: 18, minSize: 14 });
    drawText(state.current.clock, LAYOUT.centerClock, 41, '#FFFFFF', 'RBCPixelPurl', TYPE.clock,
      { maxHeight: 18, minSize: 14 });

    drawDownPossession(state.current.down, state.current.downPossession);
    // The opposite side shows that team's record only during a live down.
    // Use the exact same rectangle, centering, font, and fitting as down & distance.
    if (state.current.down) {
      const defendingSide = 1 - state.current.downPossession;
      drawDownPossession(state.current.records[defendingSide], defendingSide);
    }

    drawVisibleTimeouts((side,count)=>drawTimeouts(side,count,
      side===0?state.current.away.color:state.current.home.color));
  }

  function tintABCColors(awayHex, homeHex) {
    const layout = state.abc;
    if (!layout.colorsTemplate) return null;
    const key = awayHex + '/' + homeHex;
    if (layout.tintKey === key && layout.tinted) return layout.tinted;
    const image = layout.colorsTemplate.getContext('2d', { willReadFrequently: true })
      .getImageData(0, 0, W, ABC_H);
    const away = rgb(awayHex) || [178, 9, 55];
    const home = rgb(homeHex) || [4, 36, 76];
    const data = image.data;
    let awayCount = 0, homeCount = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      if (data[i] === 208 && data[i + 1] === 0 && data[i + 2] === 255) {
        data[i] = away[0]; data[i+1] = away[1]; data[i+2] = away[2];
        awayCount++;
      } else if (data[i] === 51 && data[i + 1] === 202 && data[i + 2] === 78) {
        data[i] = home[0]; data[i+1] = home[1]; data[i+2] = home[2];
        homeCount++;
      }
    }
    const tinted = makeCanvas(W, ABC_H);
    tinted.getContext('2d').putImageData(image, 0, 0);
    layout.tinted = tinted;
    layout.tintKey = key;
    if (!awayCount || !homeCount) warn('ABC colors.png is missing the expected pink/green placeholders.');
    log('ABC recolored pixels:', awayCount, homeCount);
    return tinted;
  }

  // ABC's scoreboard slot stays fixed, while the number *contents* roll
  // upward at a continuous speed. The outgoing and incoming scores have
  // separate vertical positions AND non-overlapping clipping regions. This
  // avoids the old alpha/wipe bug where both digits covered each other.
  // This animation remains at the original 145ms/point, not v3's 90ms.
  function drawABCScore(bounds, score, roll) {
    const centerY = 37;
    const fontSize = 70;
    const clipTop = 17;
    const clipBottom = 75;
    const clipHeight = clipBottom - clipTop;
    const ctx = state.ctx;
    const x = (bounds[0] + bounds[1]) / 2;
    const width = bounds[1] - bounds[0];

    ctx.save();
    ctx.beginPath();
    ctx.rect(bounds[0], clipTop, width, clipHeight);
    ctx.clip();

    // Keep a stable font size during every increment (including 9 -> 10).
    const labels = roll ? [roll.startScore, roll.target] : [score];
    let size = fontSize;
    for (; size > 24; size--) {
      ctx.font = font(size, 'RBCBounce');
      if (labels.every(value => ctx.measureText(String(value)).width <= width - 4)) break;
    }
    ctx.font = font(size, 'RBCBounce');
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (!roll) {
      ctx.fillText(String(score), x, centerY);
    } else {
      const outgoing = Math.floor(roll.position);
      const fraction = Math.max(0, Math.min(1, roll.position - outgoing));
      const next = Math.min(roll.target, outgoing + 1);
      const travel = clipHeight;
      const outgoingY = centerY - fraction * travel;
      const incomingY = centerY + (1 - fraction) * travel;

      // Split the fixed score window at a moving seam. The outgoing digit
      // gets only the top portion and the incoming digit gets only the
      // bottom portion, so they can never overlap even at large font sizes.
      const seam = Math.max(clipTop, Math.min(clipBottom,
        centerY + (0.5 - fraction) * travel));
      ctx.save();
      ctx.beginPath();
      ctx.rect(bounds[0], clipTop, width, Math.max(0, seam - clipTop));
      ctx.clip();
      ctx.fillText(String(outgoing), x, outgoingY);
      ctx.restore();

      if (outgoing < roll.target) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(bounds[0], seam, width, Math.max(0, clipBottom - seam));
        ctx.clip();
        ctx.fillText(String(next), x, incomingY);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // The same live record formatter as CW, but ABC has room for two lines.
  // 12-2 (8-1) -> separate overall and conference lines; 0-0 -> no text.
  function drawABCRecord(value, bounds) {
    if (!value) return;
    const match = /^([0-9]+-[0-9]+)(?:\s+\(([0-9]+-[0-9]+)\))?$/.exec(value);
    const overall = match ? match[1] : value;
    const conference = match ? match[2] : '';
    // Larger record text with less space between its two lines.
    drawText(overall, bounds, 40, '#FFFFFF', 'RBCPixelPurl', 21,
      { maxHeight: 20, minSize: 12 });
    if (conference) {
      drawText(`(${conference})`, bounds, 54, '#FFFFFF', 'RBCPixelPurl', 20,
        { maxHeight: 19, minSize: 12 });
    }
  }

  // ABC: three short WHITE indicators on the human team's side only.
  function drawABCTimeouts(team, remaining) {
    const xRange = team === 0 ? ABC_LAYOUT.awayTimeouts : ABC_LAYOUT.homeTimeouts;
    const count = Math.max(0, Math.min(3, Math.floor(numeric(remaining, 0))));
    const ctx = state.ctx;
    ctx.save();
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < count ? '#FFFFFF' : 'rgba(255,255,255,0.22)';
      ctx.fillRect(xRange[0], 39 + i * 9, xRange[1] - xRange[0], 4);
    }
    ctx.restore();
  }

  function drawABC(now = performance.now()) {
    if (!state.abc.loaded || !state.current) return;
    advanceScoreRolls(now, ABC_SCORE_STEP_MS);
    const ctx = state.ctx;
    // Render ABC at CW's exact displayed height, preserving aspect ratio.
    ctx.setTransform(ABC_SCALE, 0, 0, ABC_SCALE, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, ABC_W, ABC_H);
    // Bottom to top: backing, recolored panels, shading, foreground, possession arrow.
    ctx.drawImage(state.abc.backing, 0, 0);
    const tinted = tintABCColors(state.current.away.color, state.current.home.color);
    if (tinted) ctx.drawImage(tinted, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(state.abc.overlayMultiply, 0, 0);
    ctx.restore();

    const a = state.current.away;
    const h = state.current.home;
    drawLogo(state.logos[0], ABC_LAYOUT.awayLogo, 29, 72);
    drawLogo(state.logos[1], ABC_LAYOUT.homeLogo, 29, 72);
    const awayTitle = state.ranks[0] != null ? `#${state.ranks[0]} ${a.name}` : a.name;
    const homeTitle = state.ranks[1] != null ? `#${state.ranks[1]} ${h.name}` : h.name;
    drawText(awayTitle, ABC_LAYOUT.awayTitle, 15, '#FFFFFF', 'RBCPixelPurl', 21,
      { fitWidth:!!state.current.onlineNames, maxHeight: 19, minSize: 12, pad: 8, align: 'left', xOffset: -87 });
    drawText(homeTitle, ABC_LAYOUT.homeTitle, 15, '#FFFFFF', 'RBCPixelPurl', 21,
      { fitWidth:!!state.current.onlineNames, maxHeight: 19, minSize: 12, pad: 8, align: 'right', xOffset: 86 });
    drawABCRecord(state.current.records[0], ABC_LAYOUT.awayRecord);
    drawABCRecord(state.current.records[1], ABC_LAYOUT.homeRecord);
    drawABCScore(ABC_LAYOUT.awayScore, state.current.awayScore, state.scoreRolls[0]);
    drawABCScore(ABC_LAYOUT.homeScore, state.current.homeScore, state.scoreRolls[1]);
    drawText(state.current.down, ABC_LAYOUT.center, 14, '#FFFFFF', 'RBCPixelPurl', 19,
      { maxHeight: 18, minSize: 12 });
    drawText(state.current.clock, ABC_LAYOUT.center, 37, '#FFFFFF', 'RBCPixelPurl', 21,
      { maxHeight: 22, minSize: 14 });
    drawText(state.current.quarterText, ABC_LAYOUT.center, 56, '#FFFFFF', 'RBCPixelPurl', 20,
      { maxHeight: 20, minSize: 13 });
    drawVisibleTimeouts(drawABCTimeouts);

    // White possession outline MUST be drawn after shading and other art.
    if (state.current.downPossession === 0) ctx.drawImage(state.abc.awayArrow, 0, 0);
    else ctx.drawImage(state.abc.homeArrow, 0, 0);
  }


  function tintESPNColors(awayHex, homeHex) {
    const layout = state.espn;
    if (!layout.colorsTemplate) return null;
    const key = awayHex + '/' + homeHex;
    if (layout.tintKey === key && layout.tinted) return layout.tinted;
    const image = layout.colorsTemplate.getContext('2d', { willReadFrequently: true })
.getImageData(0, 0, ESPN_W, ESPN_H);
    const away = rgb(awayHex) || [178, 9, 55];
    const home = rgb(homeHex) || [4, 36, 76];
    const data = image.data;
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      if (data[i] === 234 && data[i + 1] === 81 && data[i + 2] === 214) {
        data[i] = away[0]; data[i+1] = away[1]; data[i+2] = away[2];
      } else if (data[i] === 50 && data[i + 1] === 201 && data[i + 2] === 78) {
        data[i] = home[0]; data[i+1] = home[1]; data[i+2] = home[2];
      }
    }
    const tinted = makeCanvas(ESPN_W, ESPN_H);
    tinted.getContext('2d').putImageData(image, 0, 0);
    layout.tinted = tinted;
    layout.tintKey = key;
    return tinted;
  }

  function tintESPNPossessionColor(teamIndex, teamHex) {
    const layout = state.espn;
    const keyName = teamIndex === 0 ? 'awayTintKey' : 'homeTintKey';
    const canvasName = teamIndex === 0 ? 'awayTinted' : 'homeTinted';
    const src = teamIndex === 0 ? layout.awayColorTemplate : layout.homeColorTemplate;
    const key = teamHex + ':' + teamIndex;
    if (layout[keyName] === key && layout[canvasName]) return layout[canvasName];
    const expect = teamIndex === 0 ? [234,81,214] : [50,201,78];
    layout[canvasName] = tintSingleTemplate(src, teamHex, expect);
    layout[keyName] = key;
    return layout[canvasName];
  }

  // A linear-opacity crossfade that continues smoothly if possession changes
  // again during the transition. Draw frames until the 180 ms fade completes.
  function getESPNPossessionFade(now) {
    const e = state.espn;
    const target = state.current?.downPossession === 1 ? 1 : 0;
    if (e.visualPossession == null) {
      e.visualPossession = target;
      e.currentAwayOpacity = target === 0 ? 1 : 0;
      e.fromAwayOpacity = e.currentAwayOpacity;
      e.toAwayOpacity = e.currentAwayOpacity;
      e.fadeStart = now;
    } else {
      const progress = Math.max(0, Math.min(1, (now - e.fadeStart) / e.fadeMs));
      const ease = progress * progress * (3 - 2 * progress);
      e.currentAwayOpacity = e.fromAwayOpacity + (e.toAwayOpacity - e.fromAwayOpacity) * ease;
      if (e.visualPossession !== target) {
        e.visualPossession = target;
        e.fromAwayOpacity = e.currentAwayOpacity;
        e.toAwayOpacity = target === 0 ? 1 : 0;
        e.fadeStart = now;
      }
    }
    const progress = Math.max(0, Math.min(1, (now - e.fadeStart) / e.fadeMs));
    const eased = progress * progress * (3 - 2 * progress);
    e.currentAwayOpacity = e.fromAwayOpacity + (e.toAwayOpacity - e.fromAwayOpacity) * eased;
    e.fadeActive = progress < 1 && Math.abs(e.fromAwayOpacity - e.toAwayOpacity) > 0.001;
    return [e.currentAwayOpacity, 1 - e.currentAwayOpacity];
  }

  function drawESPNScore(bounds, score, roll) {
    const centerY = 42;
    const fontSize = 74;
    const clipTop = 21;
    const clipBottom = 64;
    const clipHeight = clipBottom - clipTop;
    const ctx = state.ctx;
    const x = (bounds[0] + bounds[1]) / 2;
    const width = bounds[1] - bounds[0];
    ctx.save();
    ctx.beginPath();
    ctx.rect(bounds[0], clipTop, width, clipHeight);
    ctx.clip();
    const labels = roll ? [roll.startScore, roll.target] : [score];
    let size = fontSize;
    for (; size > 24; size--) {
      ctx.font = font(size, 'RBCBounce');
      if (labels.every(value => ctx.measureText(String(value)).width <= width - 2)) break;
    }
    ctx.font = font(size, 'RBCBounce');
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (!roll) {
      ctx.fillText(String(score), x, centerY);
    } else {
      const outgoing = Math.floor(roll.position);
      const fraction = Math.max(0, Math.min(1, roll.position - outgoing));
      const next = Math.min(roll.target, outgoing + 1);
      const travel = clipHeight;
      ctx.fillText(String(outgoing), x, centerY - fraction * travel);
      if (outgoing < roll.target) ctx.fillText(String(next), x, centerY + (1 - fraction) * travel);
    }
    ctx.restore();
  }

  function drawESPNRecord(value, bounds, align = 'center') {
    if (!value) return;
    const match = /^([0-9]+-[0-9]+)(?:\s+\(([0-9]+-[0-9]+)\))?$/.exec(value);
    const overall = match ? match[1] : value;
    const conference = match ? match[2] : '';
    drawText(overall, bounds, 40, '#FFFFFF', 'RBCPixelPurl', 18,
      { maxHeight: 17, minSize: 10, align });
    if (conference) drawText(`(${conference})`, bounds, 53, '#FFFFFF', 'RBCPixelPurl', 16,
      { maxHeight: 15, minSize: 10, align });
  }

  function drawESPNTimeouts(team, remaining) {
    const xRange = team === 0 ? ESPN_LAYOUT.awayTimeouts : ESPN_LAYOUT.homeTimeouts;
    const count = Math.max(0, Math.min(3, Math.floor(numeric(remaining, 0))));
    const ctx = state.ctx;
    const center = (xRange[0] + xRange[1]) / 2;
    const barW = 12, barH = 4, gap = 4;
    const totalW = barW * 3 + gap * 2;
    const startX = Math.round(center - totalW / 2);
    const y = 59;
    ctx.save();
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < count ? '#FFFFFF' : 'rgba(255,255,255,0.22)';
      ctx.fillRect(startX + i * (barW + gap), y, barW, barH);
    }
    ctx.restore();
  }

  function drawESPN(now = performance.now()) {
    if (!state.espn.loaded || !state.current) { state.element.style.display = 'none'; return; }
    advanceScoreRolls(now, SCORE_STEP_MS);
    const ctx = state.ctx;
    ctx.setTransform(ESPN_SCALE, 0, 0, ESPN_SCALE, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, ESPN_W, ESPN_H);
    ctx.drawImage(state.espn.backing, 0, 0);

    const fade = getESPNPossessionFade(now);
    const awayPossColor = tintESPNPossessionColor(0, state.current.away.color);
    const homePossColor = tintESPNPossessionColor(1, state.current.home.color);
    if (awayPossColor && fade[0] > 0.001) {
      ctx.save(); ctx.globalAlpha = fade[0]; ctx.drawImage(awayPossColor, 0, 0); ctx.restore();
      if (state.espn.awayOverlay) { ctx.save(); ctx.globalAlpha = fade[0]; ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(state.espn.awayOverlay, 0, 0); ctx.restore(); }
    }
    if (homePossColor && fade[1] > 0.001) {
      ctx.save(); ctx.globalAlpha = fade[1]; ctx.drawImage(homePossColor, 0, 0); ctx.restore();
      if (state.espn.homeOverlay) { ctx.save(); ctx.globalAlpha = fade[1]; ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(state.espn.homeOverlay, 0, 0); ctx.restore(); }
    }

    const tinted = tintESPNColors(state.current.away.color, state.current.home.color);
    if (tinted) ctx.drawImage(tinted, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(state.espn.overlayMultiply, 0, 0);
    ctx.restore();

    drawLogo(state.logos[0], ESPN_LAYOUT.awayLogo, 29, 68);
    drawLogo(state.logos[1], ESPN_LAYOUT.homeLogo, 29, 68);

    const awayTitle = state.ranks[0] != null ? `#${state.ranks[0]} ${state.current.away.name}` : state.current.away.name;
    const homeTitle = state.ranks[1] != null ? `#${state.ranks[1]} ${state.current.home.name}` : state.current.home.name;
    drawText(awayTitle, ESPN_LAYOUT.awayTitle, 16, '#FFFFFF', 'RBCPixelPurl', 19,
      { fitWidth:!!state.current.onlineNames, maxHeight: 15, minSize: 10, align: 'left', xOffset: -72 });
    drawText(homeTitle, ESPN_LAYOUT.homeTitle, 16, '#FFFFFF', 'RBCPixelPurl', 19,
      { fitWidth:!!state.current.onlineNames, maxHeight: 15, minSize: 10, align: 'right', xOffset: 73 });
    drawESPNRecord(state.current.records[0], ESPN_LAYOUT.awayRecord, 'center');
    drawESPNRecord(state.current.records[1], ESPN_LAYOUT.homeRecord, 'center');
    drawESPNScore(ESPN_LAYOUT.awayScore, state.current.awayScore, state.scoreRolls[0]);
    drawESPNScore(ESPN_LAYOUT.homeScore, state.current.homeScore, state.scoreRolls[1]);

    if (state.current.down) {
      drawText(state.current.down, ESPN_LAYOUT.centerTop, 16, '#FFFFFF', 'RBCPixelPurl', 18,
        { maxHeight: 15, minSize: 11 });
    } else if (state.espn.logo) {
      ctx.drawImage(state.espn.logo, 0, 0);
    }
    drawText(state.current.clock, ESPN_LAYOUT.centerMid, 41, '#FFFFFF', 'RBCPixelPurl', 21,
      { maxHeight: 18, minSize: 12 });
    drawText(state.current.quarterText, ESPN_LAYOUT.centerBottom, 59, '#F4D91B', 'RBCPixelPurl', 20,
      { maxHeight: 16, minSize: 11 });
    drawVisibleTimeouts(drawESPNTimeouts);

    if (state.current.downPossession === 0) ctx.drawImage(state.espn.awayArrow, 0, 0);
    else ctx.drawImage(state.espn.homeArrow, 0, 0);
  }



  // The team's alternate color keeps dark logos visible on the charcoal bar.
  function nflESPNAccent(team) {
    const primary=rgb(team.color);
    const secondary=rgb(team.secondary);
    return secondary && Math.max(...primary)<80 && Math.min(...secondary)<225
      ? secondary : primary;
  }

  function nflESPNPlate(ctx) {
    ctx.beginPath();
    ctx.moveTo(391,9);
    ctx.quadraticCurveTo(411,10,411,26);
    ctx.lineTo(411,34);
    ctx.quadraticCurveTo(411,48,426,48);
    ctx.lineTo(652,48);
    ctx.quadraticCurveTo(667,48,667,34);
    ctx.lineTo(667,26);
    ctx.quadraticCurveTo(667,10,687,9);
    // Leave the top open so the trim follows the notch without a crossbar.
  }

  function nflESPNPanel(color) {
    const canvas=makeCanvas(300,44), c=canvas.getContext('2d');
    const tone=Math.min(1.16,125/Math.max(1,.299*color[0]+.587*color[1]+.114*color[2]));
    c.translate(-389,-7);
    nflESPNPlate(c);
    const fill=c.createLinearGradient(409,0,669,0);
    for(const [stop,factor] of [[0,1.23],[.12,1],[.5,.63],[.88,1],[1,1.23]])
      fill.addColorStop(stop,hex(color.map(v=>v*tone*factor)));
    c.fillStyle=fill;
    c.fill();
    nflDither(canvas,1);
    return canvas;
  }

  // Bake the lighting into a fixed pixel grid. Only the small center mask
  // changes during a fade, so neither scores nor the logos need a blur pass.
  function nflESPNBacking(game) {
    const layout=state.nflespn;
    const colors=[nflESPNAccent(game.away),nflESPNAccent(game.home)];
    const key=colors.join('/');
    if (layout.surface?.key===key) return layout.surface;
    const canvas=makeCanvas(NFL_W,NFL_H), c=canvas.getContext('2d');
    const shade=c.createLinearGradient(0,0,0,NFL_H);
    shade.addColorStop(0,'#08090b');
    shade.addColorStop(.22,'#1a1b1c');
    shade.addColorStop(1,'#242527');
    c.fillStyle=shade;
    c.fillRect(0,0,NFL_W,NFL_H);
    for(const [side,color] of colors.entries()) {
      c.save();
      if(side){c.translate(NFL_W,0);c.scale(-1,1);}
      const wing=c.createLinearGradient(0,0,245,0);
      wing.addColorStop(0,hex(color.map(v=>v*1.16+5)));
      wing.addColorStop(.48,hex(color.map(v=>v*.84)));
      wing.addColorStop(1,hex(color)+'00');
      c.fillStyle=wing;
      c.fillRect(0,0,245,NFL_H);
      const bevel=c.createRadialGradient(0,NFL_H+12,0,0,NFL_H+12,130);
      bevel.addColorStop(0,'#05060974');
      bevel.addColorStop(1,'#05060900');
      c.fillStyle=bevel;
      c.fillRect(0,0,130,NFL_H);
      const rim=c.createLinearGradient(0,0,0,28);
      rim.addColorStop(0,hex(color.map(v=>v*1.55+28)));
      rim.addColorStop(.25,hex(color)+'70');
      rim.addColorStop(1,hex(color)+'00');
      c.fillStyle=rim;
      c.fillRect(0,0,408,28);
      const [left,right]=NFL_LAYOUT.awayScore;
      const x=(left+right)/2;
      const glow=c.createRadialGradient(x,52,8,x,52,69);
      glow.addColorStop(0,'#ffffff46');
      glow.addColorStop(.55,'#ffffff18');
      glow.addColorStop(1,'#ffffff00');
      c.fillStyle=glow;
      c.fillRect(x-70,0,140,NFL_H);
      for(let j=-1;j<=1;j++){
        const middle=x+j*30;
        const light=c.createRadialGradient(middle,97,1,middle,97,17);
        light.addColorStop(0,'#ffffff4d');
        light.addColorStop(1,'#ffffff00');
        c.fillStyle=light;
        c.fillRect(middle-17,80,34,34);
      }
      c.restore();
    }
    // A fine team-tinted lip above a dark lower edge. The inner trim
    // stays on the backing so it never changes brightness with the fade.
    const lip=c.createLinearGradient(0,0,NFL_W,0);
    const highlight=rgb=>hex(rgb.map(v=>v*1.25+48));
    for(const [stop,ink] of [[0,highlight(colors[0])],[.29,hex(colors[0])],[.42,'#808184'],
      [.58,'#808184'],[.71,hex(colors[1])],[1,highlight(colors[1])]])
      lip.addColorStop(stop,ink);
    c.fillStyle=lip;
    c.fillRect(0,0,NFL_W,3);
    c.fillRect(0,3,3,NFL_H-3);
    c.fillRect(NFL_W-3,3,3,NFL_H-3);
    c.fillStyle='#07080a';
    c.fillRect(0,NFL_H-5,NFL_W,5);
    c.fillStyle='#ffffff66';
    c.fillRect(0,NFL_H-2,NFL_W,2);
    const inset=c.createLinearGradient(0,0,NFL_W,0);
    for(const [stop,ink] of [[0,'#10111300'],[.2,'#10111366'],[.37,'#101113'],
      [.63,'#101113'],[.8,'#10111366'],[1,'#10111300']]) inset.addColorStop(stop,ink);
    c.fillStyle=inset;
    c.fillRect(3,3,NFL_W-6,6);
    nflESPNPlate(c);
    c.lineWidth=8;
    c.strokeStyle='#0b0c0e';
    c.stroke();
    c.lineWidth=5;
    c.strokeStyle='#585a5d';
    c.stroke();
    // Clock capsule and its recessed bezel.
    for(const [r,ink] of [[28,'#505154'],[26,'#09090b'],[21,'#f7f7f6']]){
      c.beginPath();
      c.arc(441,80,r,Math.PI/2,Math.PI*1.5);
      c.arc(637,80,r,-Math.PI/2,Math.PI/2);
      c.closePath();
      c.fillStyle=ink;
      c.fill();
    }
    nflDither(canvas,1);
    const marker=makeCanvas(104,26), m=marker.getContext('2d');
    m.fillStyle='#18191b';
    m.fillRect(0,0,104,26);
    m.translate(52,0);
    m.scale(2.6,1);
    const halo=m.createRadialGradient(0,3,1,0,3,20);
    halo.addColorStop(0,'#ffffff');
    halo.addColorStop(.4,'#9c9c9c');
    halo.addColorStop(1,'#18191b');
    m.fillStyle=halo;
    m.fillRect(-20,0,40,26);
    nflDither(marker,1);
    return layout.surface={key,canvas,marker,panels:colors.map(nflESPNPanel),
      neutral:nflESPNPanel([18,19,21]),mask:makeCanvas(300,44)};
  }

  // Keep the last down on screen while its color drains. A reversal can
  // resume from the current position, and a new offense enters via gray.
  function nflESPNTransition(game,now) {
    const desired=game.down?game.downPossession:null;
    const t=state.possessionStrip ??= {style:'nflespn',side:null,open:0,at:now,active:false};
    const elapsed=Math.max(0,now-t.at);
    t.at=now;
    if(t.active) t.open=Math.min(1,Math.max(0,t.open+elapsed*t.rate));
    if(t.open===0) t.side=desired;
    const show=desired!==null && t.side===desired;
    if(show) t.text=game.down;
    t.rate=show?1/360:-1/320;
    t.active=show?t.open<1:t.open>0;
    return t;
  }

  function drawNFLESPNPanel(surface,game,now) {
    const {ctx}=state, t=nflESPNTransition(game,now);
    const p=t.open*t.open*(3-2*t.open);
    ctx.drawImage(surface.neutral,389,7);
    if(p>0){
      const panel=surface.panels[t.side];
      if(p===1) ctx.drawImage(panel,389,7);
      else {
        // Opaque below the soft edge, clear above. Moving the edge down
        // reveals gray from the top. Moving it up restores color from below.
        const c=surface.mask.getContext('2d');
        const top=44-74*p;
        const fade=c.createLinearGradient(0,top,0,top+30);
        fade.addColorStop(0,'#0000');
        fade.addColorStop(1,'#000');
        c.clearRect(0,0,300,44);
        c.drawImage(panel,0,0);
        c.save();
        c.globalCompositeOperation='destination-in';
        c.fillStyle=fade;
        c.fillRect(0,0,300,44);
        c.restore();
        ctx.drawImage(surface.mask,389,7);
      }
    }
    ctx.save();
    if(p<.55){
      ctx.globalAlpha=1-p/.55;
      if(state.nflespn.logo) drawLogo(state.nflespn.logo,[487,591],17,40,0,0);
      else nflLabel('ESPN',539,28,120,36);
    }
    if(p>.45){
      ctx.globalAlpha=Math.min(1,(p-.45)/.55);
      nflLabel(t.text,539,28,226,43,1.1);
    }
    ctx.restore();
  }

  function drawNFLESPN(now=performance.now()) {
    const {current:game,ctx}=state;
    const surface=nflESPNBacking(game);
    advanceScoreRolls(now);
    const scale=NFL_SCALE*NFL_HD_SCALE;
    ctx.setTransform(scale,0,0,scale,0,0);
    ctx.imageSmoothingEnabled=false;
    ctx.clearRect(0,0,NFL_W,NFL_H);
    ctx.drawImage(surface.canvas,0,0);
    ctx.save();
    ctx.beginPath();
    ctx.rect(4,7,NFL_W-8,NFL_H-12);
    ctx.clip();
    for(const [i,bounds] of [NFL_LAYOUT.awayLogo,NFL_LAYOUT.homeLogo].entries()){
      const team=i?game.home:game.away;
      if(state.logos[i]) drawLogo(nflCrest(state.logos[i]),bounds,-9,133,0,0);
      else nflLabel(team.code||team.name,(bounds[0]+bounds[1])/2,57,192,36);
    }
    ctx.restore();
    const settings={centerY:53,color:'#fff',fontSize:130,maxHeight:68,
      windowHeight:64,clipTop:21,centerInk:true};
    for(const [i,bounds] of [NFL_LAYOUT.awayScore,NFL_LAYOUT.homeScore].entries()){
      const x=(bounds[0]+bounds[1])/2;
      if(i===game.downPossession){
        ctx.save();
        ctx.globalCompositeOperation='lighten';
        ctx.drawImage(surface.marker,x-52,3);
        ctx.restore();
        ctx.fillStyle='#fff';
        for(let j=0;j<5;j++) ctx.fillRect(x-21+j*4,4+j*2,42-j*8,2);
      }
      drawScore(bounds,i?game.homeScore:game.awayScore,state.scoreRolls[i],now,settings);
      for(let j=0;j<3;j++){
        ctx.fillStyle=j<game.nflTimeouts[i]?'#fff':'#ffffff38';
        for(let y=0;y<4;y++) ctx.fillRect(x-39+j*30-y,94+y*2,21,2);
      }
    }
    drawNFLESPNPanel(surface,game,now);
    // The native game supplies a game clock only. Use the full capsule.
    if(game.clock){
      nflLabel(game.quarterText.toUpperCase(),470,80,67,33,1,'#171719');
      nflLabel(game.clock,575,80,132,50,1.05,'#131315');
    } else nflLabel(game.quarterText,539,80,200,40,1,'#171719');
  }

  function visibleBounds(scratch) {
    const c=scratch.getContext('2d');
    const pixels = c.getImageData(0, 0, scratch.width, scratch.height).data;
    let minX = scratch.width, minY = scratch.height, maxX = -1, maxY = -1;
    for (let y = 0; y < scratch.height; y++) {
      for (let x = 0; x < scratch.width; x++) {
        if (pixels[(y * scratch.width + x) * 4 + 3] === 0) continue;
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      }
    }
    if (maxX < 0) return null;
    return {minX,minY,maxX,maxY};
  }

  // Fit the visible crest, not the square padding around wide logos like BUF.
  const nflCrests=new WeakMap();
  function nflCrest(img) {
    if (!nflCrests.has(img)) {
      const bounds=visibleBounds(imageToCanvas(img));
      if (!bounds) return img;
      const {minX,minY,maxX,maxY}=bounds;
      const w=maxX-minX+1,h=maxY-minY+1;
      const crest=makeCanvas(w,h);
      crest.getContext('2d').drawImage(img,minX,minY,w,h,0,0,w,h);
      nflCrests.set(img,crest);
    }
    return nflCrests.get(img);
  }

  // USA and the NFL strips follow college NBC's possession timing. Update a new down
  // in place, keeping the old team's text only while its strip retracts.
  function possessionStrip(now) {
    const curr=state.current;
    const t=state.possessionStrip ??= {style:curr.scorebug,phase:'hidden',side:null};
    const desired=curr.down ? curr.downPossession : null;
    updatePossessionTicker(t,now,desired);
    if (t.side===desired) t.text=curr.down;
    if (t.side===null || t.offset>=NBC_TICKER_H) return;
    return {side:t.side,text:t.text,open:1-t.offset/NBC_TICKER_H};
  }

  function drawNFLFOXTicker(now) {
    const {ctx,current:curr}=state;
    const t=possessionStrip(now);
    if (!t) return;
    const x=t.side===0?54:342, w=180, h=28;
    const y=3+Math.round(h*(1-t.open));
    const color=t.side===0?curr.away.color:curr.home.color;
    const [r,g,b]=rgb(color);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x,3,w,h);
    ctx.clip();
    ctx.fillStyle=color;
    ctx.fillRect(x,y,w,h);
    const ink=0.299*r+0.587*g+0.114*b>150?'#101010':'#FFFFFF';
    drawText(t.text,[x,x+w],y+h/2+1,ink,'RBCPixelPurl',31,{maxHeight:23,pad:12,fitWidth:true});
    ctx.restore();
  }

  // Share the wing outline with the logo mask. Mirror only the path,
  // keeping the home logo and lettering in their original orientation.
  function nflNBCWing(ctx,side) {
    const x=value=>side?NFL_NBC_W-value:value;
    ctx.beginPath();
    ctx.moveTo(x(1),80);
    ctx.bezierCurveTo(x(11),45,x(40),25,x(82),25);
    ctx.lineTo(NFL_NBC_W/2,25);
    ctx.lineTo(NFL_NBC_W/2,80);
    ctx.closePath();
  }

  // Quantize lightness with a 4x4 Bayer matrix once per cached surface.
  // Use the same adjustment on all channels to avoid colored speckles.
  function nflDither(canvas,scale) {
    const ctx=canvas.getContext('2d'), {width,height}=canvas;
    const pixels=ctx.getImageData(0,0,width,height), data=pixels.data;
    const bayer=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
    const step=18;
    for (let y=0;y<height;y++) {
      const row=(Math.floor(y/scale)%4)*4;
      for (let x=0,i=y*width*4;x<width;x++,i+=4) {
        if (data[i+3]!==255) continue;
        const light=(data[i]*3+data[i+1]*6+data[i+2])/10;
        const threshold=(bayer[row+Math.floor(x/scale)%4]+.5)/16;
        const delta=Math.floor(light/step+threshold)*step-light;
        data[i]+=delta;
        data[i+1]+=delta;
        data[i+2]+=delta;
      }
    }
    ctx.save();
    ctx.setTransform(1,0,0,1,0,0);
    ctx.putImageData(pixels,0,0);
    ctx.restore();
  }

  function nflNBCTray(color) {
    const canvas=makeCanvas(395,23),ctx=canvas.getContext('2d');
    const fill=ctx.createLinearGradient(0,0,0,23);
    fill.addColorStop(0,'#040b1ecc');
    fill.addColorStop(.76,'#05192e66');
    fill.addColorStop(1,'#8adfff33');
    ctx.fillStyle=color;
    ctx.fillRect(0,0,395,23);
    ctx.fillStyle=fill;
    ctx.fillRect(0,0,395,23);
    nflDither(canvas,1);
    return canvas;
  }

  // The tray and fixed panels use the same logical pixel grid at every size.
  let nflNBCGlass;
  function nflNBCBacking(away,home) {
    const key=away+'/'+home;
    if (nflNBCGlass?.key===key) return nflNBCGlass;
    const canvas=makeCanvas(NFL_NBC_W*NFL_HD_SCALE,NFL_NBC_H*NFL_HD_SCALE);
    const ctx=canvas.getContext('2d');
    ctx.scale(NFL_HD_SCALE,NFL_HD_SCALE);
    const center=NFL_NBC_W/2;
    function gradient(coords,stops) {
      const fill=ctx.createLinearGradient(...coords);
      for (const [offset,color] of stops) fill.addColorStop(offset,color);
      return fill;
    }
    for (const [side,color] of [away,home].entries()) {
      ctx.save();
      nflNBCWing(ctx,side);
      ctx.save();
      ctx.clip();
      if (side) {ctx.translate(NFL_NBC_W,0);ctx.scale(-1,1);}
      ctx.fillStyle=color;
      ctx.fillRect(0,25,center,55);
      // Darken toward the dial and leave a pool of light behind the crest.
      ctx.fillStyle=gradient([0,0,359,0],[[0,'#06142b40'],[.2,'#adeaff12'],
        [.56,'#10162718'],[.83,'#0d162a55'],[1,'#09101cce']]);
      ctx.fillRect(0,25,center,55);
      ctx.fillStyle=gradient([0,25,0,80],[[0,'#e5faff70'],[.07,'#cbefff44'],
        [.38,'#bed9ff1d'],[.46,'#c3dfff15'],[.49,'#00091c13'],
        [.85,'#01223528'],[.97,'#a1eaff0f'],[1,'#c5e6ff55']]);
      ctx.fillRect(0,25,center,55);
      ctx.fillStyle='#020d2638';
      ctx.fillRect(218,25,2,55);
      ctx.fillStyle='#edffff42';
      ctx.fillRect(217,25,1,55);
      ctx.globalAlpha=.24;
      ctx.fillRect(212,25,1,55);
      ctx.restore();
      ctx.strokeStyle='#d4ecff99';
      ctx.lineWidth=1.4;
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.ellipse(center,54,56,52,0,0,2*Math.PI);
    ctx.save();
    ctx.shadowColor='#02071955';
    ctx.shadowBlur=2*NFL_HD_SCALE;
    ctx.shadowOffsetY=NFL_HD_SCALE;
    ctx.fillStyle=gradient([0,2,0,106],[[0,'#373c4a'],[.41,'#1b202c'],[.6,'#161b26'],[1,'#272935']]);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle='#c3cdddcc';
    ctx.lineWidth=1.7;
    ctx.stroke();
    nflDither(canvas,NFL_HD_SCALE);
    // Six white feathers above the game clock.
    ctx.fillStyle='#f1f2fa';
    for (const sign of [-1,1]) {
      ctx.save();
      ctx.translate(center,32);
      ctx.scale(sign,1);
      for (const [x,y,a,b] of [[5,-17,1,2],[14,-13,3,5],[20,-5,7,10]]) {
        ctx.beginPath();
        ctx.moveTo(a,0);
        ctx.lineTo(x-4,y-1);
        ctx.arc(x,y,4.4,Math.PI+.25,Math.PI*2.5);
        ctx.lineTo(b,0);
        ctx.fill();
      }
      ctx.restore();
    }
    nflNBCGlass={key,canvas,trays:[nflNBCTray(away),nflNBCTray(home)]};
    return nflNBCGlass;
  }

  // Build the point from two-pixel steps so both directions have crisp edges.
  function nflPixelArrow(ctx,tip,y,dir,steps) {
    ctx.beginPath();
    for (let i=0;i<steps;i++) {
      const x=tip-dir*2*i-(dir>0?2:0);
      ctx.rect(x,y-1-2*i,2,2+4*i);
    }
    ctx.fill();
  }

  function drawNFLNBCStrip(now,trays) {
    const t=possessionStrip(now);
    if (!t || !t.open) return;
    const {ctx}=state;
    const x=t.side?396:1, y=57+Math.round(23*t.open), w=395;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x,80,w,23);
    ctx.clip();
    ctx.drawImage(trays[t.side],x,y);
    ctx.fillStyle='#dcf7ff88';
    ctx.fillRect(x,y+21,w,1);
    const middle=t.side?616:176;
    ctx.fillStyle='#c7e6ff66';
    for (const dir of [-1,1]) {
      for (const gap of [116,129]) nflPixelArrow(ctx,middle+dir*gap,y+11,dir,3);
    }
    nflLabel(t.text,middle,y+11,208,28,1.35);
    ctx.restore();
  }

  // Widen the pixel type without increasing its height or squeezing out
  // the records. Measure the visible ink (PixelPurl often has zero descent).
  function nflLabel(text,x,y,width,size,stretch=1,ink='#f7fbff') {
    if (!text) return;
    const {ctx}=state;
    ctx.save();
    ctx.font=font(size,'RBCPixelPurl');
    ctx.textBaseline='alphabetic';
    ctx.textAlign='center';
    ctx.fillStyle=ink;
    const m=ctx.measureText(text);
    ctx.translate(x,y);
    ctx.scale(Math.min(stretch,width/Math.max(1,m.width)),1);
    ctx.fillText(text,(m.actualBoundingBoxLeft-m.actualBoundingBoxRight)/2,
      Math.round((m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2));
    ctx.restore();
    return Math.min(width,m.width*stretch);
  }

  function drawNFLNBC(now) {
    const {ctx,current:g}=state;
    advanceScoreRolls(now);
    ctx.setTransform(NFL_HD_SCALE,0,0,NFL_HD_SCALE,0,0);
    ctx.clearRect(0,0,NFL_NBC_W,NFL_NBC_H);
    const glass=nflNBCBacking(g.away.color,g.home.color);
    drawNFLNBCStrip(now,glass.trays);
    ctx.drawImage(glass.canvas,0,0,NFL_NBC_W,NFL_NBC_H);
    ctx.save();
    ctx.shadowColor='#00091966';
    ctx.shadowBlur=0;
    ctx.shadowOffsetY=1; // one backing pixel, half a display pixel
    for (let side=0;side<2;side++) {
      const team=side?g.home:g.away, logo=state.logos[side];
      const nameX=side?624:168, scoreX=side?514:276;
      if (logo) {
        ctx.save();
        ctx.shadowColor='transparent';
        nflNBCWing(ctx,side);
        ctx.clip();
        drawLogo(nflCrest(logo),side?[675,762]:[20,112],34,76,0,0);
        ctx.restore();
      }
      const record=g.records[side];
      nflLabel(team.code,nameX,record?43:52,90,42,1.5);
      nflLabel(record,nameX,65,88,26,1.42);
      drawScore([scoreX-46,scoreX+46],side?g.homeScore:g.awayScore,state.scoreRolls[side],now,
        {centerY:49,color:'#f7fbff',fontSize:96,maxHeight:46,clipTop:26,windowHeight:47,centerInk:true});
      for (let i=0;i<3;i++) {
        ctx.fillStyle=i<g.nflTimeouts[side]?'#f9ffff':'#9ba8c347';
        ctx.fillRect(scoreX-41+i*29,73,24,3);
      }
    }
    const dir=g.downPossession?1:-1;
    ctx.fillStyle='white';
    nflPixelArrow(ctx,396+dir*74,53,dir,4);
    nflLabel(g.clock,396,52,100,41,1.45);
    nflLabel(g.quarterText.toUpperCase(),396,80,76,26,1.18);
    ctx.restore();
  }

  // Prime Thursday Night Football. Mirror the panels, never the crests.
  function tnfOutline(ctx) {
    ctx.beginPath();
    ctx.moveTo(1,4);
    ctx.quadraticCurveTo(480,-2,959,4);
    ctx.quadraticCurveTo(938,61,886,94);
    ctx.quadraticCurveTo(480,102,66,94);
    ctx.quadraticCurveTo(19,61,1,4);
    ctx.closePath();
  }

  function tnfWing(ctx,side) {
    const x=v=>side?TNF_W-v:v;
    ctx.beginPath();
    ctx.moveTo(x(0),0);
    ctx.lineTo(x(166),0);
    ctx.quadraticCurveTo(x(176),48,x(202),100);
    ctx.lineTo(x(0),100);
    ctx.closePath();
  }

  let tnfCache;
  function tnfBacking(away,home) {
    const key=[away.jersey,away.color,home.color,home.jersey].join('/');
    if (tnfCache?.key===key) return tnfCache.canvas;
    const canvas=makeCanvas(TNF_W*NFL_HD_SCALE,TNF_H*NFL_HD_SCALE);
    const ctx=canvas.getContext('2d');
    ctx.scale(NFL_HD_SCALE,NFL_HD_SCALE);
    function gradient(coords,stops) {
      const ramp=ctx.createLinearGradient(...coords);
      for (const [at,color] of stops) ramp.addColorStop(at,color);
      return ramp;
    }
    ctx.save();
    tnfOutline(ctx);
    ctx.clip();
    // The lower clock rail and the TNF block are one dark panel.
    ctx.fillStyle=gradient([0,0,0,98],[[0,'#151421'],[.2,'#353543'],[.48,'#12121e'],
      [.56,'#080916'],[.65,'#242534'],[.91,'#11121d'],[1,'#050613']]);
    ctx.fillRect(0,0,TNF_W,TNF_H);
    for (const [side,team] of [away,home].entries()) {
      ctx.save();
      if (side) {ctx.translate(TNF_W,0);ctx.scale(-1,1);}
      ctx.beginPath();
      ctx.moveTo(0,0);
      ctx.lineTo(306,0);
      ctx.quadraticCurveTo(317,50,343,100);
      ctx.lineTo(0,100);
      ctx.closePath();
      ctx.clip();
      // Primary color remains visible behind the score even in alternate kits.
      ctx.fillStyle=team.color;
      ctx.fillRect(0,0,344,100);
      ctx.fillStyle=gradient([180,52,334,19],[[0,'#03041694'],[.23,'#02072628'],
        [.55,'#ffffff08'],[.82,'#01041d64'],[1,'#02041acf']]);
      ctx.fillRect(0,0,344,100);
      tnfWing(ctx,0);
      ctx.clip();
      ctx.fillStyle=team.jersey;
      ctx.fillRect(0,0,204,100);
      ctx.fillStyle=gradient([151,53,192,38],[[0,'#080c2000'],[.7,'#080c2030'],[1,'#080c2077']]);
      ctx.fillRect(0,0,204,100);
      ctx.restore();
    }
    // A narrow top reflection, slight step at mid-height and shaded base.
    ctx.fillStyle=gradient([0,1,0,98],[[0,'#ffffff74'],[.07,'#f4fbff28'],[.22,'#bccbff0a'],
      [.47,'#dbe6ff09'],[.5,'#10133114'],[.86,'#04072508'],[.95,'#06091e39'],[1,'#03051dee']]);
    ctx.fillRect(0,0,TNF_W,TNF_H);
    ctx.beginPath();
    ctx.moveTo(394,0);
    ctx.lineTo(647,0);
    ctx.quadraticCurveTo(642,25,630,56);
    ctx.lineTo(414,56);
    ctx.quadraticCurveTo(401,26,394,0);
    ctx.closePath();
    ctx.fillStyle=gradient([0,0,0,56],[[0,'#85889b'],[.33,'#fcfcff'],[.68,'#eff2fc'],[1,'#ced3e2']]);
    ctx.fill();
    ctx.restore();
    tnfOutline(ctx);
    ctx.lineWidth=1.5;
    ctx.strokeStyle='#bfc4d0';
    ctx.stroke();
    nflDither(canvas,NFL_HD_SCALE);
    tnfCache={key,canvas};
    return canvas;
  }

  // A single-color mark (such as the Jets on white) can disappear on its panel.
  // Add a hard one-pixel keyline only when the background matches most of the ink.
  const nflContrastCrests=new WeakMap();
  function nflContrastCrest(logo,background) {
    const cached=nflContrastCrests.get(logo);
    if (cached?.background===background) return cached.image;
    const crest=nflCrest(logo), {width,height}=crest;
    const pixels=crest.getContext('2d').getImageData(0,0,width,height).data;
    const [r,g,b]=rgb(background);
    let ink=0,matching=0,image=crest;
    for (let i=0;i<pixels.length;i+=4) {
      if (!pixels[i+3]) continue;
      ink++;
      if (Math.abs(pixels[i]-r)+Math.abs(pixels[i+1]-g)+Math.abs(pixels[i+2]-b)<60) matching++;
    }
    if (matching>ink*.8) {
      image=makeCanvas(width+2,height+2);
      const ctx=image.getContext('2d');
      for (const [x,y] of [[0,1],[2,1],[1,0],[1,2]]) ctx.drawImage(crest,x,y);
      ctx.globalCompositeOperation='source-in';
      ctx.fillStyle=r*.3+g*.6+b*.1>150?'#0b1732':'#ffffff';
      ctx.fillRect(0,0,width+2,height+2);
      ctx.globalCompositeOperation='source-over';
      ctx.drawImage(crest,1,1);
    }
    nflContrastCrests.set(logo,{background,image});
    return image;
  }

  function drawTNFEnd(team,side,record) {
    const {ctx}=state,logo=state.logos[side];
    ctx.save();
    tnfOutline(ctx);
    ctx.clip();
    tnfWing(ctx,side);
    ctx.clip();
    if (logo) {
      // Overscan wide marks into the slanted seam and curved outer edge.
      const x=side?TNF_W-114:104;
      drawLogo(nflContrastCrest(logo,team.jersey),[x-89,x+89],-2,102,0,0);
    } else {
      const [r,g,b]=rgb(team.jersey);
      nflLabel(team.code,side?848:112,45,102,56,1.3,
        r*.3+g*.6+b*.1>150?'#101e41':'#ffffff');
    }
    ctx.restore();
    if (!record) return;
    // The record tab is tucked into the base of the outer panel.
    ctx.save();
    tnfOutline(ctx);
    ctx.clip();
    tnfWing(ctx,side);
    ctx.clip();
    if (side) {ctx.translate(TNF_W,0);ctx.scale(-1,1);}
    ctx.beginPath();
    ctx.moveTo(145,68);
    ctx.lineTo(205,68);
    ctx.lineTo(205,92);
    ctx.lineTo(136,92);
    ctx.closePath();
    ctx.fillStyle='#e0e4ef';
    ctx.fill();
    ctx.restore();
    nflLabel(record,side?792:168,80,47,28,1.2,'#112343');
  }

  function drawPrimeTNF(now) {
    const {ctx,current:g}=state;
    advanceScoreRolls(now);
    ctx.setTransform(NFL_HD_SCALE,0,0,NFL_HD_SCALE,0,0);
    ctx.clearRect(0,0,TNF_W,TNF_H);
    ctx.drawImage(tnfBacking(g.away,g.home),0,0,TNF_W,TNF_H);
    ctx.save();
    for (const [side,team] of [g.away,g.home].entries()) {
      drawTNFEnd(team,side,g.records[side]);
      const x=side?711:249;
      ctx.save();
      ctx.shadowColor='#00051366';
      ctx.shadowOffsetY=1;
      // Keep the score height constant when wide digits or a third digit roll in.
      const points=side?g.homeScore:g.awayScore, squeeze=points>=100 ? .52 : .76;
      ctx.translate(x,0);
      ctx.scale(squeeze,1);
      const half=54/squeeze;
      drawScore([-half,half],points,state.scoreRolls[side],now,
        {centerY:48,color:'#f9fbff',fontSize:148,maxHeight:61,clipTop:11,windowHeight:75,centerInk:true});
      ctx.restore();
      if (side===g.downPossession) {
        ctx.fillStyle='#fcfeff';
        ctx.fillRect(x-33,5,66,4);
      }
      // Three diagonal timeout marks follow the inside edge of each score.
      ctx.save();
      if (side) {ctx.translate(TNF_W,0);ctx.scale(-1,1);}
      for (let i=0;i<3;i++) {
        const x0=[304,313,324][i],y=5+i*29,dx=8+i*2;
        ctx.fillStyle=i<g.nflTimeouts[side]?'#f9fbff':'#ffffff40';
        ctx.beginPath();
        ctx.moveTo(x0,y);
        ctx.lineTo(x0+5,y);
        ctx.lineTo(x0+5+dx,y+24);
        ctx.lineTo(x0+dx,y+24);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.save();
    ctx.translate(363,31);
    ctx.transform(1,0,-.16,1,0,0);
    nflLabel('TNF',0,0,67,44,1.25);
    ctx.restore();
    const offense=g.downPossession?g.home:g.away;
    nflLabel(g.down || offense.code,522,30,207,51,1.06,'#11264c');
    nflLabel(g.quarterText,380,75,61,38,1.08);
    nflLabel(g.clock,480,75,127,51,1.12);
    // The engine has no play clock. Identify the offense in that space.
    if (g.down) nflLabel(offense.code,576,75,60,34,1.08,'#c8cfe0');
    ctx.restore();
  }

  // Netflix NFL. The two lower edges slope toward the inset clock.
  // Reuse the same outline to crop each oversized crest to its rounded end.
  function netflixWing(ctx,side) {
    const x=v=>side?NETFLIX_W-v:v;
    ctx.beginPath();
    ctx.moveTo(x(216),1);
    ctx.lineTo(x(9),1);
    ctx.quadraticCurveTo(x(1),1,x(1),9);
    ctx.lineTo(x(1),62);
    ctx.quadraticCurveTo(x(1),71,x(10),70);
    ctx.lineTo(x(216),58);
    ctx.closePath();
  }

  let netflixCache;
  function netflixBacking(away,home) {
    const key=away+'/'+home;
    if (netflixCache?.key===key) return netflixCache.canvas;
    const canvas=makeCanvas(NETFLIX_W*NFL_HD_SCALE,NETFLIX_H*NFL_HD_SCALE);
    const ctx=canvas.getContext('2d');
    ctx.scale(NFL_HD_SCALE,NFL_HD_SCALE);
    const gloss=ctx.createLinearGradient(0,1,0,69);
    for (const [at,tint] of [[0,'#ffffff45'],[.17,'#f2f5ff29'],[.35,'#03091848'],
      [.43,'#02040f92'],[.59,'#03051a65'],[.84,'#090d2315'],[1,'#08132b43']]) {
      gloss.addColorStop(at,tint);
    }
    for (const [side,color] of [away,home].entries()) {
      netflixWing(ctx,side);
      ctx.fillStyle=color;
      ctx.fill();
      ctx.fillStyle=gloss;
      ctx.fill();
      ctx.strokeStyle='#dae1ec9c';
      ctx.lineWidth=1.25;
      ctx.stroke();
    }
    const center=ctx.createLinearGradient(0,1,0,68);
    center.addColorStop(0,'#0e161f');
    center.addColorStop(.55,'#1a2231');
    center.addColorStop(1,'#2b3247');
    ctx.beginPath();
    ctx.moveTo(216,1);
    ctx.lineTo(384,1);
    ctx.lineTo(384,68);
    ctx.quadraticCurveTo(300,59,216,68);
    ctx.closePath();
    ctx.fillStyle=center;
    ctx.fill();
    ctx.fillStyle='#97a2b2';
    ctx.fillRect(216,.5,168,1);
    nflDither(canvas,NFL_HD_SCALE);
    netflixCache={key,canvas};
    return canvas;
  }

  function drawNetflixNFL(now) {
    const {ctx,current:g}=state;
    advanceScoreRolls(now);
    ctx.setTransform(NFL_HD_SCALE,0,0,NFL_HD_SCALE,0,0);
    ctx.clearRect(0,0,NETFLIX_W,NETFLIX_H);
    ctx.drawImage(netflixBacking(g.away.color,g.home.color),0,0,NETFLIX_W,NETFLIX_H);
    for (const [side,team] of [g.away,g.home].entries()) {
      const logo=state.logos[side];
      const crestX=side?545:55,scoreX=side?441:159;
      ctx.save();
      netflixWing(ctx,side);
      ctx.clip();
      ctx.beginPath();
      ctx.rect(side?492:1,1,107,69);
      ctx.clip();
      if (logo) drawLogo(nflContrastCrest(logo,team.color),[crestX-60,crestX+60],-5,75,0,0);
      else nflLabel(team.code,crestX,34,92,42,1.2);
      ctx.restore();

      const points=side?g.homeScore:g.awayScore;
      ctx.save();
      ctx.translate(scoreX,0);
      ctx.scale(points>=100 ? .55 : .78,1);
      ctx.shadowColor='#02051555';
      ctx.shadowOffsetY=1;
      drawScore([-65,65],points,state.scoreRolls[side],now,
        {centerY:29,color:'#ffffff',fontSize:84,maxHeight:35,clipTop:6,windowHeight:44,centerInk:true});
      ctx.restore();

      // Follow the lower rim and spend timeouts from the inside out.
      ctx.save();
      if (side) {ctx.translate(NETFLIX_W,0);ctx.scale(-1,1);}
      ctx.transform(1,-12/206,0,1,117,55.5);
      for (let i=0;i<3;i++) {
        ctx.fillStyle=i<g.nflTimeouts[side]?'#ffffff':'#ffffff40';
        ctx.fillRect(i*28,0,25,2.5);
      }
      ctx.restore();
    }
    const dir=g.downPossession?1:-1;
    ctx.fillStyle='#ffffff';
    nflPixelArrow(ctx,300+dir*100,29,dir,4);
    const offense=g.downPossession?g.home:g.away;
    nflLabel((g.down || offense.code).toUpperCase(),300,16,150,26,1.08);
    nflLabel(g.quarterText.toUpperCase(),240,45,39,21,1.05,'#c7ccd7');
    nflLabel(g.clock,300,44,82,35,1.1);
    if (g.down) nflLabel(offense.code,360,45,39,21,1.05,'#c7ccd7');
  }

  function drawNFLFOX(now) {
    const {ctx,current:curr}=state;
    advanceScoreRolls(now);
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,NFL_FOX_W,NFL_FOX_H);
    // A solid bar behind the whole bug, with each club's colour under its
    // crest, so scores and clock never read as loose text on the grass.
    ctx.fillStyle='rgba(9,13,26,0.86)';
    ctx.fillRect(8,42,560,78);
    for (let i=0;i<2;i++) {
      const team=i?curr.home:curr.away, x=i?418:8;
      ctx.fillStyle=team.color;
      ctx.fillRect(x,42,150,78);
      ctx.fillStyle='rgba(0,0,0,0.28)';
      ctx.fillRect(x,82,150,38);
    }
    ctx.fillStyle='rgba(255,255,255,0.75)';
    ctx.fillRect(8,42,560,3);
    ctx.fillStyle='rgba(0,0,0,0.55)';
    ctx.fillRect(8,117,560,3);
    ctx.fillStyle='rgba(0,0,0,0.5)';
    ctx.fillRect(242,49,92,49);
    const center=[242,334];
    if (curr.clock) drawText(curr.clock,center,62,'#FFFFFF','RBCPixelPurl',45,{maxHeight:27,fitWidth:true});
    drawText(curr.quarterText,center,curr.clock?88:74,'#FFFFFF','RBCPixelPurl',curr.clock?30:38,
      {maxHeight:curr.clock?20:30,fitWidth:true});

    // The scores and timeout pips float directly over the field.
    ctx.save();
    ctx.shadowColor='rgba(0,0,0,0.8)';
    ctx.shadowOffsetY=2;
    ctx.shadowBlur=3;
    const scoreStyle={centerY:0,color:'#FFFFFF',fontSize:86,maxHeight:36,windowHeight:40,clipTop:-20};
    for (let i=0;i<2;i++) {
      const logo=i===0?[20,140]:[436,556];
      if (state.logos[i]) drawLogo(nflCrest(state.logos[i]),logo,35,119,0,0);
      else drawText(i===0?curr.away.name:curr.home.name,logo,76,'#FFFFFF','RBCPixelPurl',26,{fitWidth:true});
      const x=NFL_FOX_SCORES[i];
      ctx.save();
      ctx.translate(0,74);
      ctx.scale(1,1.4);
      drawScore([x-46,x+46],i===0?curr.awayScore:curr.homeScore,state.scoreRolls[i],now,scoreStyle);
      ctx.restore();
    }
    drawVisibleTimeouts((side,count)=>{
      for (let i=0;i<3;i++) {
        ctx.fillStyle=i<count?'#FFFFFF':'rgba(255,255,255,0.24)';
        ctx.fillRect(NFL_FOX_SCORES[side]-33+i*23,107,20,9);
      }
    });
    ctx.restore();
    drawNFLFOXTicker(now);
  }

  // Render each FOX nickname just once, then trim it to its TRUE visible
  // alpha bounds. Font metrics alone underestimate the overhang of angled
  // script letters and their stroke, which previously caused clipping.
  function foxNicknameSprite(nickname, color, angle) {
    const name = String(nickname || '').toUpperCase();
    if (!name) return null;
    const cache = state.fox.labelCache;
    const key = [name, color, angle, state.fontsReady].join('|');
    if (cache.has(key)) return cache.get(key);

    const scratch = makeCanvas(240, 150);
    const c = scratch.getContext('2d', { willReadFrequently: true });
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    // Smaller than the old 29px default and limited to 108px before rotation.
    let size = 22;
    const maxNameWidth = 108;
    let measured = 0;
    for (; size > 8; --size) {
      c.font = font(size, 'RBCSelika');
      measured = c.measureText(name).width;
      if (measured <= maxNameWidth - 8) break;
    }
    c.font = font(size, 'RBCSelika');
    measured = c.measureText(name).width;
    // Very long nicknames may need further *uniform* reduction below 8px.
    const scale = Math.min(1, (maxNameWidth - 8) / Math.max(measured, 1));
    c.translate(scratch.width / 2, scratch.height / 2);
    c.rotate(angle * Math.PI / 180);
    c.scale(scale, scale);
    c.lineWidth = 4 / scale;
    c.strokeStyle = color || '#000000';
    c.fillStyle = '#FFFFFF';
    c.strokeText(name, 0, 0);
    c.fillText(name, 0, 0);

    const bounds=visibleBounds(scratch);
    if (!bounds) return null;
    let {minX,minY,maxX,maxY}=bounds;
    // Small transparent gutter preserves the colored outline.
    const pad = 2;
    minX = Math.max(0, minX - pad);
    minY = Math.max(0, minY - pad);
    maxX = Math.min(scratch.width - 1, maxX + pad);
    maxY = Math.min(scratch.height - 1, maxY + pad);
    const width = maxX - minX + 1;
    const height = maxY - minY + 1;
    const sprite = makeCanvas(width, height);
    sprite.getContext('2d').drawImage(scratch, minX, minY, width, height, 0, 0, width, height);
    const data = {
      sprite, width, height, fontSize: size,
      // Real alpha center relative to the requested text anchor.
      offsetX: (minX + maxX) / 2 - scratch.width / 2,
      offsetY: (minY + maxY) / 2 - scratch.height / 2
    };
    if (cache.size >= 64) cache.clear();
    cache.set(key, data);
    return data;
  }

  // Reuse the expensive alpha silhouette across scorebug clock ticks and
  // scoring animations. Weak image keys allow old matchup art to be collected.
  const foxSilhouetteCache = new WeakMap();
  // FOX-specific composition: logos/mascot labels/rankings form ONE rotated
  // group per side. Draw ranks after the logo in black with white outlines,
  // never next to the team's name in the main colored panel.
  function drawFOXLogoGroup(img, nickname, rank, color, layout) {
    if (!img || !(img.naturalWidth || img.width)) return;
    const ctx = state.ctx;
    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    const ratio = Math.min(108 / naturalW, 98 / naturalH);
    const logoW = Math.max(1, Math.round(naturalW * ratio));
    const logoH = Math.max(1, Math.round(naturalH * ratio));

    // A white alpha silhouette shifted in eight directions creates a crisp
    // outline without altering the original team logo artwork. The image
    // may be drawn every animation frame: rasterize it only on a cache miss.
    const key = logoW + 'x' + logoH;
    let variants = foxSilhouetteCache.get(img);
    if (!variants) {
      variants = new Map();
      foxSilhouetteCache.set(img, variants);
    }
    let silhouette = variants.get(key);
    if (!silhouette) {
      silhouette = makeCanvas(logoW, logoH);
      const silhouetteCtx = silhouette.getContext('2d');
      silhouetteCtx.imageSmoothingEnabled = false;
      silhouetteCtx.drawImage(img, 0, 0, logoW, logoH);
      silhouetteCtx.globalCompositeOperation = 'source-in';
      silhouetteCtx.fillStyle = '#FFFFFF';
      silhouetteCtx.fillRect(0, 0, logoW, logoH);
      variants.set(key, silhouette);
      if (variants.size > 4) variants.delete(variants.keys().next().value);
    }

    ctx.save();
    ctx.translate(layout.x, layout.y);
    ctx.rotate(layout.angle * Math.PI / 180);
    ctx.imageSmoothingEnabled = false;
    const lx = -logoW / 2;
    const ly = -logoH / 2;
    for (let dx = -3; dx <= 3; dx++) {
      for (let dy = -3; dy <= 3; dy++) {
        if (dx * dx + dy * dy <= 10) ctx.drawImage(silhouette, lx + dx, ly + dy);
      }
    }
    ctx.drawImage(img, lx, ly, logoW, logoH);

    // Rank numbers use ByteBounce, while mascot nicknames keep Selika.
    // Move the black/white-outlined rank into contact with the logo's upper
    // left outline, so it appears attached instead of floating beside it.
    // The whole group is already rotated by 18 degrees.
    if (rank != null) {
      ctx.font = font(28, 'RBCBounce');
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.fillStyle = '#000000';
      const text = '#' + rank;
      const x = lx + 5;
      const y = ly + 8;
      ctx.strokeText(text, x, y);
      ctx.fillText(text, x, y);
    }

    // Draw the nickname as a separate, tightly cropped, already-rotated
    // sprite. This ensures its *actual* lettering/outline cannot bleed below
    // the game canvas when the scorebug touches the bottom of the screen.
    const name = String(nickname || '').toUpperCase();
    ctx.restore(); // End the logo/ranking rotation. The caption is pre-rotated.
    const label = foxNicknameSprite(name, color, layout.angle);
    if (label) {
      const angle = layout.angle * Math.PI / 180;
      const localBelowLogo = logoH / 2 + 1;
      const anchorX = layout.x - Math.sin(angle) * localBelowLogo;
      const anchorY = layout.y + Math.cos(angle) * localBelowLogo;
      const originalX = anchorX + label.offsetX - label.width / 2;
      const originalY = anchorY + label.offsetY - label.height / 2;
      // The entire actual alpha-bounded sprite is guaranteed to stay inside
      // these limits. Reserve 22 source px (~27 display px) at the bottom.
      const safeLeft = 12, safeRight = FOX_CANVAS_W - 12;
      const safeTop = 8, safeBottom = FOX_CANVAS_H - 22;
      const x = Math.max(safeLeft,
        Math.min(safeRight - label.width, originalX));
      const y = Math.max(safeTop,
        Math.min(safeBottom - label.height, originalY));
      ctx.drawImage(label.sprite, Math.round(x), Math.round(y));
    }
  }

  // Both yellow squiggle arrows are original full-size 528x115 textures.
  // Only draw the arrow for the team currently possessing the ball; keep
  // its exact PNG coordinates without changing its placement or scaling.
  function drawFOXArrows() {
    const ctx = state.ctx;
    if (state.current.downPossession === 0) {
      if (state.fox.awayDecor) ctx.drawImage(state.fox.awayDecor, FOX_X, FOX_Y);
    } else if (state.current.downPossession === 1) {
      if (state.fox.homeDecor) ctx.drawImage(state.fox.homeDecor, FOX_X, FOX_Y);
    }
  }

  function drawFOXTimeouts(team, remaining) {
    const bounds = team === 0 ? FOX_LAYOUT.awayTimeouts : FOX_LAYOUT.homeTimeouts;
    const count = Math.max(0, Math.min(3, Math.floor(numeric(remaining, 0))));
    const ctx = state.ctx;
    const barW = 16, barH = 4, gap = 4;
    const groupWidth = barW * 3 + gap * 2;
    const startX = Math.round((bounds[0] + bounds[1] - groupWidth) / 2);
    const y = FOX_Y + 52; // underneath team-name / record, not the arrows
    ctx.save();
    for (let i = 0; i < 3; i++) {
      // Available timeouts are solid white; spent slots are dim white.
      // Only the user-controlled team's side shows indicators.
      ctx.fillStyle = i < count ? '#FFFFFF' : 'rgba(255,255,255,0.40)';
      ctx.fillRect(startX + i * (barW + gap), y, barW, barH);
    }
    ctx.restore();
  }

  // FOX uses one shared font size for both teams, chosen against a two-digit
  // reference. Thus 0, 7, 10 and 98 never cause an individual score to shrink.
  // If the game reaches triple figures, BOTH sides scale down together.
  function foxSharedScoreSize(snapshot, rolls) {
    const ctx = state.ctx;
    const width = Math.min(
      FOX_LAYOUT.awayScore[1] - FOX_LAYOUT.awayScore[0],
      FOX_LAYOUT.homeScore[1] - FOX_LAYOUT.homeScore[0]
    ) - 3;
    const amounts = [snapshot.awayScore, snapshot.homeScore];
    for (const roll of rolls) {
      if (roll) amounts.push(roll.startScore, roll.target);
    }
    const maxDigits = Math.max(2, ...amounts.map(n => String(Math.max(0, Math.floor(n))).length));
    // The widest numerals are measured, not estimated from character count.
    const reference = '8'.repeat(maxDigits);
    let size = 47;
    while (size > 15) {
      ctx.font = font(size, 'RBCRasterForge');
      if (ctx.measureText(reference).width <= width) break;
      --size;
    }
    return size;
  }

  // Each score sits inside a FIXED clip window. Old digits travel upward out
  // of that window as the next point slides in from below; there are no gaps,
  // no resetting of the animation baseline, and no per-point easing/pause.
  function drawFOXScore(bounds, score, roll, fontSize) {
    const ctx = state.ctx;
    const x = (bounds[0] + bounds[1]) / 2;
    const centerY = FOX_Y + 35;
    const top = FOX_Y + 8;
    const bottom = FOX_Y + 62;
    const travel = bottom - top;
    ctx.save();
    ctx.beginPath();
    ctx.rect(bounds[0], top, bounds[1] - bounds[0], travel);
    ctx.clip();
    ctx.font = font(fontSize, 'RBCRasterForge');
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (!roll) {
      ctx.fillText(String(score), x, centerY);
    } else {
      const previous = Math.floor(roll.position);
      const fraction = Math.max(0, Math.min(1, roll.position - previous));
      ctx.fillText(String(previous), x, centerY - travel * fraction);
      if (previous < roll.target) {
        ctx.fillText(String(previous + 1), x, centerY + travel * (1 - fraction));
      }
    }
    ctx.restore();
  }

  function drawFOX(now = performance.now()) {
    if (!state.fox.loaded || !state.current) return;
    advanceScoreRolls(now, SCORE_STEP_MS);
    const ctx = state.ctx;
    ctx.setTransform(FOX_SCALE, 0, 0, FOX_SCALE, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, FOX_CANVAS_W, FOX_CANVAS_H);

    const tinted = tintFOXColors(state.current.away.color, state.current.home.color);
    if (tinted) ctx.drawImage(tinted, FOX_X, FOX_Y);
    ctx.drawImage(state.fox.backing, FOX_X, FOX_Y);
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(state.fox.overlayMultiply, FOX_X, FOX_Y);
    ctx.restore();

    // Place the original arrow textures where they were designed in the PNG.
    drawFOXArrows();

    const a = state.current.away, h = state.current.home;
    drawText(a.name, FOX_LAYOUT.awayName, FOX_Y + 25, '#FFFFFF', 'RBCRasterForge', 22,
      { fitWidth:!!state.current.onlineNames, maxHeight: 20, minSize: 12, pad: 5 });
    drawText(h.name, FOX_LAYOUT.homeName, FOX_Y + 25, '#FFFFFF', 'RBCRasterForge', 22,
      { fitWidth:!!state.current.onlineNames, maxHeight: 20, minSize: 12, pad: 5 });

    // The record display already hides 0-0 teams and conference 0-0.
    if (state.current.records[0]) {
      drawText(state.current.records[0], FOX_LAYOUT.awayRecord, FOX_Y + 44,
        '#FFFFFF', 'RBCRasterForge', 14, { maxHeight: 13, minSize: 9 });
    }
    if (state.current.records[1]) {
      drawText(state.current.records[1], FOX_LAYOUT.homeRecord, FOX_Y + 44,
        '#FFFFFF', 'RBCRasterForge', 14, { maxHeight: 13, minSize: 9 });
    }

    // Shared point size: neither the home nor away score shrinks at 10.
    // Roll positions come from the existing 145 ms/point game animation.
    const foxScoreSize = foxSharedScoreSize(state.current, state.scoreRolls);
    drawFOXScore(FOX_LAYOUT.awayScore, state.current.awayScore, state.scoreRolls[0], foxScoreSize);
    drawFOXScore(FOX_LAYOUT.homeScore, state.current.homeScore, state.scoreRolls[1], foxScoreSize);

    drawVisibleTimeouts(drawFOXTimeouts);

    // New compact FOX backing: footer spans y=71..98 in source coordinates.
    // Keep all three labels centered vertically within its 27px interior.
    // Sizes are FOX-only; CW/ABC/ESPN are unchanged.
    const foxFooterY = FOX_Y + 83;
    drawText(state.current.quarterText, FOX_LAYOUT.footerQuarter, foxFooterY,
      '#FFFFFF', 'RBCPixelPurl', 19, { maxHeight: 19, minSize: 13, pad: 2 });
    drawText(state.current.clock, FOX_LAYOUT.footerClock, foxFooterY,
      '#FFFFFF', 'RBCPixelPurl', 20, { maxHeight: 19, minSize: 13, pad: 2 });
    drawText(state.current.down || '', FOX_LAYOUT.footerDown, foxFooterY,
      '#FFFFFF', 'RBCPixelPurl', 19, { maxHeight: 19, minSize: 12, pad: 2 });

    // Outward logo clusters render AFTER all the scorebug UI so they remain
    // above the bar and the special text remains above each logo.
    drawFOXLogoGroup(state.logos[0], a.teamtext || a.name, state.ranks[0], a.color, FOX_LAYOUT.awayLogo);
    drawFOXLogoGroup(state.logos[1], h.teamtext || h.name, state.ranks[1], h.color, FOX_LAYOUT.homeLogo);
  }


  // Keep scores centered in stationary 40px windows. The old number rolls out
  // above as the incoming score rolls in from below, one point at a time.
  function drawCBSScore(bounds, score, roll, fontSize) {
    const ctx = state.ctx;
    const centerX = (bounds[0] + bounds[1]) / 2;
    const centerY = 25;
    const top = 2, bottom = 44;
    const travel = bottom - top;
    ctx.save();
    ctx.beginPath();
    ctx.rect(bounds[0], top, bounds[1] - bounds[0], travel);
    ctx.clip();
    ctx.font = font(fontSize, 'RBCBounce');
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (!roll) ctx.fillText(String(score), centerX, centerY);
    else {
      const previous = Math.floor(roll.position);
      const t = Math.max(0, Math.min(1, roll.position - previous));
      ctx.fillText(String(previous), centerX, centerY - t * travel);
      if (previous < roll.target)
        ctx.fillText(String(previous + 1), centerX, centerY + (1-t) * travel);
    }
    ctx.restore();
  }

  function cbsSharedScoreSize() {
    const bounds = [CBS_LAYOUT.awayScore, CBS_LAYOUT.homeScore];
    const availableWidth = Math.min(...bounds.map(b => b[1] - b[0])) - 3;
    const numbers = [state.current.awayScore, state.current.homeScore];
    for (const r of state.scoreRolls) if (r) numbers.push(r.startScore, r.target);
    const digitCount = Math.max(2, ...numbers.map(n => String(n).length));
    const sample = '8'.repeat(digitCount);
    const ctx = state.ctx;
    let size = 42;
    while (size > 15) {
      ctx.font = font(size, 'RBCBounce');
      if (ctx.measureText(sample).width <= availableWidth) break;
      size--;
    }
    return size;
  }

  function drawCBSRecord(record, bounds, rightSide) {
    if (!record) return;
    // CBS uses only the season line in its compact team panel.
    const season = record.split(' ')[0];
    drawText(season, bounds, 42, '#FFFFFF', 'RBCPixelPurl', 11,
      { minSize: 8, maxHeight: 10, pad: 1, align: 'center' });
  }

  function drawCBSTimeouts(team, remaining) {
    const bounds = team === 0 ? CBS_LAYOUT.awayTimeouts : CBS_LAYOUT.homeTimeouts;
    const count = Math.max(0, Math.min(3, Math.floor(numeric(remaining, 0))));
    const ctx = state.ctx;
    const width = 13, gap = 4;
    const start = Math.round((bounds[0] + bounds[1] - (width*3 + gap*2))/2);
    ctx.save();
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < count ? '#FFFFFF' : 'rgba(255,255,255,0.32)';
      ctx.fillRect(start + i * (width + gap), 42, width, 3);
    }
    ctx.restore();
  }

  function drawCBS(now = performance.now()) {
    if (!state.cbs.loaded || !state.current) return;
    advanceScoreRolls(now, SCORE_STEP_MS);
    const ctx = state.ctx;
    ctx.setTransform(CBS_SCALE, 0, 0, CBS_SCALE, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, CBS_W, CBS_H);

    const curr = state.current;
    const tinted = tintCBSColors(curr.away.color, curr.home.color, curr.downPossession);
    ctx.drawImage(state.cbs.backing, 0, 0);
    if (tinted) ctx.drawImage(tinted, 0, 0);
    if (!curr.highSchool) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(state.cbs.overlayMultiply, 0, 0);
      ctx.restore();
    }

    const awayTitle = state.ranks[0] != null ? `#${state.ranks[0]} ${curr.away.name}` : curr.away.name;
    const homeTitle = state.ranks[1] != null ? `#${state.ranks[1]} ${curr.home.name}` : curr.home.name;
    if (curr.highSchool) {
      drawText(awayTitle, CBS_LAYOUT.awayName, 9, '#FFFFFF', 'RBCPixelPurl', 14,
        {minSize:7,maxHeight:13,pad:1,align:'left',xOffset:-39,fitWidth:true});
      drawText(homeTitle, CBS_LAYOUT.homeName, 9, '#FFFFFF', 'RBCPixelPurl', 14,
        {minSize:7,maxHeight:13,pad:1,align:'right',xOffset:38,fitWidth:true});
    } else {
      drawText(awayTitle, CBS_LAYOUT.awayName, 9, '#FFFFFF', 'RBCPixelPurl', 14,
        { fitWidth:!!(curr.onlineNames || curr.away.pro),minSize:9, maxHeight:13, pad:1, align:'left', xOffset:-39});
      drawText(homeTitle, CBS_LAYOUT.homeName, 9, '#FFFFFF', 'RBCPixelPurl', 14,
        { fitWidth:!!(curr.onlineNames || curr.home.pro),minSize:9, maxHeight:13, pad:1, align:'right', xOffset:38});
    }
    // Give each team logo about 20% more height and a little more width,
    // while keeping it inside its outer team-colored section.
    if(curr.highSchool){
      // Slightly enlarge the solid secondary-color initials in the outer panels.
      drawLogo(state.logos[0], CBS_LAYOUT.awayLogo, 17, 49, 2, 2);
      drawLogo(state.logos[1], CBS_LAYOUT.homeLogo, 17, 49, 2, 2);
    }else{
      drawLogo(state.logos[0], CBS_LAYOUT.awayLogo, 19, 49);
      drawLogo(state.logos[1], CBS_LAYOUT.homeLogo, 19, 49);
    }
    drawCBSRecord(curr.records[0], CBS_LAYOUT.awayRecord, false);
    drawCBSRecord(curr.records[1], CBS_LAYOUT.homeRecord, true);

    const scoreSize = cbsSharedScoreSize();
    drawCBSScore(CBS_LAYOUT.awayScore, curr.awayScore, state.scoreRolls[0], scoreSize);
    drawCBSScore(CBS_LAYOUT.homeScore, curr.homeScore, state.scoreRolls[1], scoreSize);
    drawVisibleTimeouts(drawCBSTimeouts);

    if (curr.down) {
      drawText(curr.down, CBS_LAYOUT.down, 13, '#FFFFFF', 'RBCPixelPurl', 16,
        {minSize:11, maxHeight:17, pad:4});
    } else if (!curr.highSchool && state.cbs.logo) {
      // cbs.png is an artwork-sized asset positioned to cover the center
      // down-and-distance area during kickoffs, PATs and other dead-ball states.
      ctx.drawImage(state.cbs.logo, 0, 0);
    }
    drawText(curr.quarterText, CBS_LAYOUT.quarter, 36, '#FFFFFF', 'RBCPixelPurl', 15,
      {minSize:11, maxHeight:15, pad:2});
    drawText(curr.clock, CBS_LAYOUT.clock, 36, '#FFFFFF', 'RBCPixelPurl', 15,
      {minSize:11, maxHeight:15, pad:2});
  }


  // Retract before appearing on the new possession side.
  // No down-and-distance (PAT/kickoff) leaves it fully hidden.
  function updatePossessionTicker(t, now, desired) {
    const smooth=x=>x*x*(3-2*x);
    if (t.phase==='hidden') {
      if (desired!==null) {t.phase='rising';t.side=desired;t.start=now;}
    } else if (t.phase==='shown' && desired!==t.side) {
      t.phase='lowering';t.start=now;
    } else if (t.phase==='rising' && desired!==t.side) {
      // Start retracting from its *current* partial height, avoiding a jump.
      const progress=Math.min(1,Math.max(0,(now-t.start)/NBC_TICKER_UP_MS));
      t.phase='lowering';
      t.start=now-(1-smooth(progress))*NBC_TICKER_DOWN_MS;
    }
    if (t.phase==='rising') {
      const p=Math.min(1,Math.max(0,(now-t.start)/NBC_TICKER_UP_MS));
      t.offset=NBC_TICKER_H*(1-smooth(p));
      if (p===1) {t.offset=0;t.phase='shown';}
    } else if (t.phase==='lowering') {
      const p=Math.min(1,Math.max(0,(now-t.start)/NBC_TICKER_DOWN_MS));
      t.offset=NBC_TICKER_H*smooth(p);
      if (p===1) {
        t.offset=NBC_TICKER_H;
        t.phase='pause';t.start=now;
      }
    } else if (t.phase==='pause') {
      t.offset=NBC_TICKER_H;
      if (now-t.start >= NBC_TICKER_SWITCH_MS) {
        t.side=desired;
        if (desired===null) {t.phase='hidden';t.side=null;}
        else {t.phase='rising';t.start=now;}
      }
    } else {
      t.offset=t.phase==='shown'?0:NBC_TICKER_H;
    }
    t.active=t.phase!=='hidden' && t.phase!=='shown';
    return t;
  }

  // College NBC. Bake the tinted glass, chrome and peacock once per matchup.
  function collegeNBCBacking(colors) {
    const key=colors.join('/');
    if (state.nbc?.key===key) return state.nbc.canvas;
    const canvas=makeCanvas(NBC_W*2,NBC_H*2), c=canvas.getContext('2d');
    c.scale(2,2);
    function gradient(coords,stops) {
      const g=c.createLinearGradient(...coords);
      for(const [at,color] of stops) g.addColorStop(at,color);
      return g;
    }
    for(const [side,color] of colors.entries()) {
      c.save();
      if(side){c.translate(NBC_W,0);c.scale(-1,1);}
      // Rounded outside corner and a stepped lower lip for the timeouts.
      c.beginPath();
      c.moveTo(0,6);
      c.quadraticCurveTo(0,0,6,0);
      c.lineTo(311,0);
      c.lineTo(311,65);
      c.lineTo(129,65);
      c.bezierCurveTo(112,65,112,60,98,60);
      c.lineTo(14,60);
      c.quadraticCurveTo(0,60,0,46);
      c.closePath();
      c.clip();
      c.fillStyle='#070b0c';
      c.fillRect(0,0,311,66);
      const base=rgb(color);
      const level=Math.min(.8,120/Math.max(...base,1));
      const tint=(strength,lift)=>hex(base.map(v=>v*level*strength+lift));
      c.fillStyle=gradient([0,1,0,57],[[0,tint(.42,13)],[.08,tint(.88,20)],
        [.27,tint(.83,12)],[.31,tint(.62,4)],[.64,tint(.46,3)],[1,tint(.69,8)]]);
      c.fillRect(0,1,310,56);
      // Sloping reflections run toward the score, leaving the name legible.
      c.fillStyle=gradient([57,0,80,64],[[0,'#ffffff00'],[.39,'#ffffff00'],
        [.40,'#ffffff0c'],[.47,'#ffffff00'],[.53,'#02050824'],[.56,'#ffffff0c'],
        [.65,'#ffffff00'],[1,'#00000012']]);
      c.fillRect(0,2,231,54);
      c.fillStyle=gradient([0,0,310,0],[[0,'#00000048'],[.26,'#00000008'],
        [.7,'#00000011'],[.75,'#00000039'],[.83,'#00000009'],[1,'#00000040']]);
      c.fillRect(0,0,310,57);
      c.fillStyle=gradient([0,0,0,56],[[0,'#ffffff00'],[.2,'#ffffff62'],[.75,'#ffffff65'],[1,'#ffffff00']]);
      c.fillRect(230,1,2,55);
      c.fillStyle=gradient([0,0,309,0],[[0,'#ffffff15'],[.48,'#ffffff78'],[1,'#ffffff22']]);
      c.fillRect(1,2,309,1);
      c.fillRect(1,56,309,1);
      c.fillStyle='#ffffff26';
      c.fillRect(96,58,214,1);
      c.restore();
    }
    // A recessed clock between a silver cap and a dark quarter panel.
    c.fillStyle='#030708';
    c.fillRect(310,0,96,66);
    c.fillStyle=gradient([0,0,0,65],[[0,'#151a1a'],[.07,'#454c4c'],
      [.26,'#283031'],[.29,'#131a1b'],[.39,'#060c0d'],[.43,'#3c4445'],
      [.65,'#131b1c'],[.70,'#05090a'],[.76,'#343e40'],[1,'#101617']]);
    c.fillRect(312,1,92,64);
    c.fillStyle=gradient([312,0,404,0],[[0,'#020708a8'],[.32,'#02070800'],
      [.5,'#d0ecee0e'],[.68,'#02070800'],[1,'#020708a8']]);
    c.fillRect(312,1,92,64);
    nflDither(canvas,2);
    c.fillStyle='#f3f8f9';
    for(const sign of [-1,1]){
      c.save();
      c.translate(358,22);
      c.scale(sign,1);
      for(const [x,y,a,b] of [[3.6,-15,0.6,1.2],[10,-12,2.4,4.1],[14,-5,5.8,14]]){
        c.beginPath();
        c.moveTo(a,0);
        c.lineTo(x-3,y-1);
        c.arc(x,y,3.25,Math.PI+.25,Math.PI*2.5);
        c.lineTo(b,0);
        c.fill();
      }
      c.restore();
    }
    state.nbc={key,canvas};
    return canvas;
  }

  function drawNBCTicker(now) {
    const t=possessionStrip(now);
    if(!t?.open) return;
    const {ctx,current:g}=state;
    const x=t.side?NBC_W-NBC_TICKER_W:0;
    const y=NBC_TICKER_Y-Math.round((1-t.open)*NBC_TICKER_H);
    ctx.save();
    ctx.beginPath();
    // Underlap the tapered wing to avoid a gap below the logo.
    ctx.rect(x,55,NBC_TICKER_W,NBC_TICKER_H+NBC_TICKER_Y-55);
    ctx.clip();
    ctx.fillStyle='#030708ef';
    ctx.fillRect(x,y-9,NBC_TICKER_W,NBC_TICKER_H+9);
    const mid=x+NBC_TICKER_W/2, dir=t.side?1:-1;
    const width=nflLabel(t.text,mid,y+12,245,26,1.28);
    const color=rgb(t.side?g.home.color:g.away.color);
    const boost=Math.max(1,170/Math.max(1,...color));
    ctx.fillStyle=hex(color.map(v=>v*boost+25));
    nflPixelArrow(ctx,mid+dir*(Math.ceil(width/2)+15),y+12,dir,4);
    ctx.restore();
  }

  function drawNBC(now=performance.now()) {
    const {current:g,ctx}=state;
    advanceScoreRolls(now);
    const scale=NBC_SCALE*2;
    ctx.setTransform(scale,0,0,scale,0,0);
    ctx.imageSmoothingEnabled=false;
    ctx.clearRect(0,0,NBC_W,NBC_TICKER_Y+NBC_TICKER_H);
    drawNBCTicker(now);
    const teams=[g.away,g.home];
    ctx.drawImage(collegeNBCBacking(teams.map(collegePanelColor)),0,0,NBC_W,NBC_H);
    for(const [side,team] of teams.entries()) {
      const logo=state.logos[side];
      if(logo) drawLogo(nflCrest(logo),side?[656,713]:[3,60],2,55,0,0);
      const scoreX=side?444:272;
      const edge=side?496:220;
      const rank=state.ranks[side];
      const record=g.records[side];
      const name=g.onlineNames?team.name:team.name.toUpperCase();
      // Keep the rank smaller, and align the records to the inside edges.
      const y=record?22:29;
      const rankSlot=rank==null?0:rank<10?16:25;
      const size=name.length>15?22:26;
      ctx.font=font(size,'RBCPixelPurl');
      const width=Math.min(154-rankSlot,ctx.measureText(name).width*1.28);
      const left=side?edge+rankSlot:edge-width;
      if(rank!=null) nflLabel(String(rank),left-rankSlot/2-2,y,rankSlot-4,22,1.18);
      nflLabel(name,left+width/2,y,width,size,1.28);
      if(record) {
        ctx.font=font(21,'RBCPixelPurl');
        const w=Math.min(134,ctx.measureText(record).width*1.45);
        nflLabel(record,edge+(side?16+w/2:-w/2),41,w,21,1.45);
      }
      ctx.save();
      ctx.translate(scoreX,28);
      ctx.scale(1,1.18);
      drawScore([-37,37],side?g.homeScore:g.awayScore,state.scoreRolls[side],now,
        {centerY:0,color:'#fff',fontSize:72,maxHeight:38,clipTop:-20,windowHeight:40,centerInk:true});
      ctx.restore();
      for(let i=0;i<3;i++){
        ctx.fillStyle=i<g.nbcTimeouts[side]?'#f6ffff':'#ffffff35';
        ctx.fillRect(scoreX-34+24*i,60,20,3);
      }
    }
    nflLabel(g.clock,358,34,84,22,1.15);
    nflLabel(g.quarterText.toUpperCase(),358,54,84,13,1.05);
  }


  function animationActive() {
    return state.scoreRolls.some(Boolean) ||
      (state.current.scorebug === 'cfp' && state.cfp.fade?.active) ||
      (state.current.scorebug === 'espn' && state.espn.fadeActive) ||
      (possessionStripStyle(state.current.scorebug) && state.possessionStrip?.active);
  }

  function requestRollFrame() {
    if (state.animationFrame !== null || state.stopped || !state.current || !animationActive()) return;
    state.animationFrame = requestAnimationFrame(now => {
      state.animationFrame = null;
      if (state.stopped || !state.current) return;
      if (!SCOREBUG_ANIMATION_MS || !Number.isFinite(state.lastAnimationPaint) ||
          now - state.lastAnimationPaint >= SCOREBUG_ANIMATION_MS - 1) {
        draw(now);
        state.lastAnimationPaint = now;
      }
      requestRollFrame();
    });
  }

  // Bright uniforms and gold-first palettes need a darker field behind white type.
  function collegePanelColor(team) {
    const light=([r,g,b])=>.299*r+.587*g+.114*b;
    const secondary=rgb(team.record?.color2);
    if (light(rgb(team.color))>155 && secondary && light(secondary)<128)
      return '#'+team.record.color2.replace(/^#/,'');
    return team.color;
  }

  function draw(now = performance.now()) {
    if (!state.element || !state.ctx || !state.current) return;
    const selected = str(state.current.scorebug).toLowerCase();
    if (selected === 'cfp') {
      if (!state.cfp.loaded) return;
      advanceScoreRolls(now);
      cfp.draw(state, now, {makeCanvas, rgb, font, drawText, drawLogo, drawScore});
    } else if (selected === 'tnt' || selected === 'usa' || fcsStyle(selected)) {
      advanceScoreRolls(now);
      const colors=[state.current.away,state.current.home].map(collegePanelColor);
      const conferenceLogo=state.current.homeConference>0?leagueLogo(state.current.homeConference):null;
      const tools={makeCanvas,colors,drawScore,dither:nflDither,label:nflLabel,font,
        drawLogo,conferenceLogo,crest:nflCrest,arrow:nflPixelArrow};
      if (selected==='usa') usa.draw(state,now,tools,possessionStrip(now));
      else if (selected==='tnt') tnt.draw(state,now,tools);
      else fcs.draw(state,now,tools);
    } else if (selected === 'cw') drawCW(now);
    else if (selected === 'abc') drawABC(now);
    else if (selected === 'espn') drawESPN(now);
    else if (selected === 'nflespn') drawNFLESPN(now);
    else if (selected === 'nflfox') drawNFLFOX(now);
    else if (selected === 'nflnbc') drawNFLNBC(now);
    else if (selected === 'nfltnf') drawPrimeTNF(now);
    else if (selected === 'nflnetflix') drawNetflixNFL(now);
    else if (selected === 'fox') drawFOX(now);
    else if (selected === 'cbs') drawCBS(now);
    else if (selected === 'nbc') drawNBC(now);
    else state.element.style.display = 'none';
  }

  function getVisibleSize() {
    const selected = str(state.current?.scorebug).toLowerCase();
    if (selected === 'cfp') return cfp.size;
    if (selected === 'tnt') return tnt.size;
    if (selected === 'usa') return usa.size;
    if (fcsStyle(selected)) return fcs.sizes[selected];
    if (selected === 'abc') return [ABC_RENDER_W, RENDER_H];
    if (selected === 'espn') return [ESPN_RENDER_W, RENDER_H];
    if (selected === 'nflespn') return [NFL_RENDER_W, RENDER_H];
    if (selected === 'nflnbc') return [NFL_NBC_W,NFL_NBC_H];
    if (selected === 'nfltnf') return [TNF_W,TNF_H];
    if (selected === 'nflnetflix') return [NETFLIX_W,NETFLIX_H];
    if (selected === 'nflfox') return [NFL_FOX_W, NFL_FOX_H];
    if (selected === 'fox') return [FOX_RENDER_W, FOX_RENDER_H];
    if (selected === 'cbs') return [CBS_RENDER_W, RENDER_H];
    if (selected === 'nbc') return [NBC_RENDER_W, NBC_CANVAS_H];
    return [RENDER_W, RENDER_H];
  }

  // SCOREBUG SIZE on the GAME DAY options page (mod/menus/settings.js):
  // 0 SMALL, 1 MEDIUM, 2 LARGE (the full fitted size). It
  // multiplies the fitted size below, so each device keeps its own fit and
  // the three choices stay in the same proportion everywhere.
  const SIZE_FACTORS = [0.65, 0.8, 1];
  function sizeFactor() {
    try {
      const level = window.RBC27Settings?.level?.('scorebugSize');
      return SIZE_FACTORS[level] ?? 1;
    } catch (err) { return 1; }
  }

  function syncPosition(gameCanvas) {
    const rect = gameCanvas.getBoundingClientRect();
    if (!rect.width || !rect.height) { state.element.style.display = 'none'; return; }
    state.element.style.display = 'block';
    const [nativeWidth, nativeHeight] = getVisibleSize();
    // Let the browser downsample the higher-resolution backing store.
    // Keep position, mobile caps and the size setting in logical pixels.
    const isTNT=state.current.scorebug==='tnt';
    const isFCS=fcsStyle(state.current.scorebug);
    const density=isFCS?fcs.density:isTNT?tnt.density:state.current.scorebug==='usa'?usa.density:
      state.current.scorebug==='nbc'?2:hdNFL(state.current.scorebug)?NFL_HD_SCALE:1;
    state.element.style.imageRendering = state.current.scorebug === 'cfp' || density>1 ? 'auto' : 'pixelated';
    if (state.element.width !== nativeWidth*density || state.element.height !== nativeHeight*density) {
      state.element.width = nativeWidth*density;
      state.element.height = nativeHeight*density;
      state.ctx = state.element.getContext('2d', { alpha: true });
      state.ctx.imageSmoothingEnabled = false;
    }
    // Mobile WebView: fit the scorebug to the *visible game*, not the canvas
    // backing-store pixels (which can be extremely large on high-DPI phones).
    const hasCoarsePointer = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    const touchMobile = hasCoarsePointer || (navigator.maxTouchPoints > 0 &&
      /Android|iPhone|iPad|iPod|Mobile|; wv\b/i.test(navigator.userAgent || ''));
    const viewport = window.visualViewport;
    const viewportWidth = viewport && viewport.width > 0 ? viewport.width : window.innerWidth;
    const viewportHeight = viewport && viewport.height > 0 ? viewport.height : window.innerHeight;
    if (state.current.scorebug === 'cfp') {
      const full = viewportWidth || rect.width;
      const width = full * Math.min(1, sizeFactor());
      const height = width * nativeHeight / nativeWidth;
      Object.assign(state.element.style, {
        left: (viewport?.offsetLeft || 0) + (full - width) / 2 + 'px', width: width + 'px', height: height + 'px',
        top: ((viewport?.offsetTop || 0) + (viewportHeight || rect.bottom) - height) + 'px'
      });
      return;
    }
    const usableWidth = Math.min(rect.width, viewportWidth || rect.width);
    const usableHeight = Math.min(rect.height, viewportHeight || rect.height);
    // Fit the new NFL panels to the same 84px bar as ESPN. On phones
    // use ESPN's fit for all three so a wider panel doesn't shrink the type.
    const panelHeight = NFL_PANEL_HEIGHT[state.current.scorebug];
    const panelScale = panelHeight ? RENDER_H / panelHeight : 1;
    const fitWidth = panelHeight ? NFL_RENDER_W : nativeWidth;
    let scale = Math.min(panelScale, rect.width / nativeWidth);
    if (isTNT || isFCS) {
      // Wide college strips need room for both school names.
      scale=Math.min(1, usableWidth*.76/nativeWidth, usableHeight*.12/nativeHeight);
    } else if (touchMobile) {
      scale = Math.min(scale, panelScale * Math.min(usableWidth * 0.38 / fitWidth,
        usableHeight * 0.13 / RENDER_H));
    }
    // Never wider than what is on screen, so LARGE cannot run off the edges.
    scale = Math.min(scale * sizeFactor(), usableWidth / nativeWidth);
    scale = Math.max(0.01, scale);
    const bugWidth = nativeWidth * scale;
    const bugHeight = nativeHeight * scale;
    const el = state.element.style;
    const visibleLeft = touchMobile ? Math.max(rect.left, 0) : rect.left;
    const visibleRight = touchMobile ? Math.min(rect.right, viewportWidth || rect.right) : rect.right;
    const centerX = visibleRight > visibleLeft ? (visibleLeft + visibleRight) / 2 : rect.left + rect.width / 2;
    if (str(state.current?.scorebug).toLowerCase() === 'fox') {
      // The logo wings are outside the centered main FOX bar.
      el.left = Math.round(centerX - bugWidth / 2) + 'px';
    } else {
      el.left = Math.round(centerX - bugWidth / 2) + 'px';
    }
    const visibleBottom = touchMobile ? Math.min(rect.bottom, viewportHeight || rect.bottom) : rect.bottom;
    el.top = Math.round(visibleBottom - bugHeight) + 'px';
    el.width = bugWidth.toFixed(2) + 'px';
    el.height = bugHeight.toFixed(2) + 'px';
  }

  function tick() {
    if (state.stopped || !state.element) return;
    // SIMPLE lets the game's native Draw GUI function render the black scorebar.
    if (simpleModeSelected()) {
      state.element.style.display = 'none';
      state.current = null;
      resetScoreAnimations();
      return;
    }
    const gameCanvas = pickCanvas();
    const controller = instance(0x00000069);
    const manager = instance(0x00000062);
    // Career borrows an exhibition for practice, so the native flag stays off.
    const careerPractice = !window.RBC27.online() && window.RBC27CareerStart?.practice?.();
    if (!controller || !manager || manager.gmlgamepractice || careerPractice || !gameCanvas) {
      state.element.style.display = 'none';
      state.current = null;
      state.matchup = '';
      state.fixtureRecords = null;
      resetScoreAnimations();
      return;
    }
    state.current = gameSnapshot(controller, manager);
    if (!state.current) {
      state.element.style.display = 'none';
      resetScoreAnimations();
      return;
    }
    const selectedStyle = str(state.current.scorebug).toLowerCase();
    if (selectedStyle !== 'cfp') state.cfp.fade = null;
    if (!possessionStripStyle(selectedStyle) || state.possessionStrip?.style!==selectedStyle) state.possessionStrip=null;
    if (!fcsStyle(selectedStyle) && !['cw', 'abc', 'espn', 'fox', 'cbs', 'nbc', 'nflespn', 'nflfox', 'nflnbc', 'nfltnf', 'nflnetflix', 'cfp', 'tnt', 'usa'].includes(selectedStyle)) {
      state.element.style.display = 'none';
      trackScoreChanges(state.current, performance.now());
      return;
    }
    // No art downloads during menu navigation or dynasty Continue.
    // In online mode the match bridge explicitly preloads this art; hide the
    // scoreboard until the entire native game has passed its two-peer ready
    // handshake, rather than painting over the full-screen loading overlay.
    startAssetsFor(selectedStyle);
    trackScoreChanges(state.current, performance.now());
    if(window.RBC27H2HGameplay?.suppressScorebug){
      state.element.style.display = 'none';
      return;
    }
    // Avoid showing a blank or stale renderer before its art finishes loading.
    if ((selectedStyle === 'cfp' && !state.cfp.loaded) ||
        (selectedStyle === 'cw' && !state.cw.loaded) ||
        (selectedStyle === 'abc' && !state.abc.loaded) ||
        (selectedStyle === 'espn' && !state.espn.loaded) ||
        (selectedStyle === 'nflespn' && !state.nflespn.loaded) ||
        (selectedStyle === 'fox' && !state.fox.loaded) ||
        (selectedStyle === 'cbs' && !state.cbs.loaded)) {
      state.element.style.display = 'none';
      return;
    }
    const wasVisible = state.element.style.display === 'block';
    syncPosition(gameCanvas);
    if (SKIP_UNCHANGED_FRAMES) {
      // The displayed clock changes once per second. Avoid rebuilding 2D layers
      // 10 times per second on desktop as well as Android.
      // Keep every score-roll/possession/ticker animation at its normal speed.
      const animating = animationActive();
      const frameKey = JSON.stringify([
        state.matchup, state.current, state.ranks,
        state.logos.map(img => img ? img.src : ''),
        state.fontsReady,
        state.cw.loaded, state.abc.loaded, state.espn.loaded, state.nflespn.loaded,
        state.fox.loaded, state.cbs.loaded,
        state.element.width, state.element.height,
        state.element.style.width, state.element.style.height
      ]);
      if (wasVisible && !animating && frameKey === state.lastFrameKey) {
        requestRollFrame();
        return;
      }
      state.lastFrameKey = frameKey;
    }
    draw();
    requestRollFrame();
  }

  const overlay = document.createElement('canvas');
  overlay.width = RENDER_W;
  overlay.height = RENDER_H;
  overlay.id = 'rbc-scorebug';
  Object.assign(overlay.style, {
    position: 'fixed', left: '0px', top: '0px', width: '0px', height: '0px',
    zIndex: '2147483646', pointerEvents: 'none', display: 'none',
    userSelect: 'none', imageRendering: 'pixelated'
  });
  const attach = () => { if (!overlay.isConnected) (document.body || document.documentElement).appendChild(overlay); };
  attach();
  state.element = overlay;
  state.ctx = overlay.getContext('2d', { alpha: true });
  state.ctx.imageSmoothingEnabled = false;

  // The hub and Continue/load screens must not decode all six broadcasts
  // up front. Defer fonts/lookup and each art stack until a live game actually
  // selects that broadcast. One-time guards prevent duplicate requests.
  let scorebugCoreStarted = false;
  let scorebugLookupPromise = null;
  let lookupTried = 0;
  let scorebugFontsPromise = null;
  const scorebugStylePromises = new Map();
  function startAssetsFor(style) {
    if (!scorebugCoreStarted) {
      scorebugCoreStarted = true;
      lookupTried = performance.now();
      scorebugLookupPromise = loadLookup();
      scorebugFontsPromise = loadFonts();
    }
    // A team table that failed to download gets another go, not never.
    if (!state.rows.size && performance.now() - lookupTried > 5000) {
      lookupTried = performance.now();
      scorebugLookupPromise = loadLookup();
    }
    if (scorebugStylePromises.has(style)) return;
    const loaders = {
      cfp: async () => {
        try {
          await cfp.load(loadImage, imageToCanvas);
          state.cfp.loaded = true;
          state.cfp.loadError = '';
        } catch (err) {
          state.cfp.loadError = String(err);
          warn('CFP artwork unavailable:', err);
          // H2H's preparation loop retries failed downloads with backoff.
          if (window.RBC27.online()) throw err;
        }
        tick();
      },
      cw: loadCWAssets, abc: loadABCAssets, espn: loadESPNAssets,
      fox: loadFOXAssets, cbs: loadCBSAssets, nflespn: loadNFLESPNAssets
    };
    if (!Object.prototype.hasOwnProperty.call(loaders, style)) return;
    const pending = Promise.resolve().then(() => loaders[style]()).then(() => {
      if (!state[style]?.loaded)
        throw new Error(style.toUpperCase() + ' scorebug assets unavailable: ' +
          (state[style]?.loadError || 'missing required artwork'));
    });
    // Normal offline gameplay starts this without awaiting a promise.
    // A failed asset can be retried by online startup without reloading
    // or rebuilding the other successful broadcast graphics.
    scorebugStylePromises.set(style, pending);
    pending.catch(() => {
      if(scorebugStylePromises.get(style)===pending)
        scorebugStylePromises.delete(style);
    });
  }
  async function prepareOnlineMatch(style, awayUid, homeUid) {
    const selected = str(style).toLowerCase();
    const nfl=window.RBC27H2HGameplay?.nflVenue;
    const supported=nfl ? selected===window.RBC27H2HGameplay.nflScorebug &&
        nfl.away.uid===Number(awayUid) && nfl.home.uid===Number(homeUid) :
        ['rb','cw','abc','espn','fox','cbs','nbc','cfp','tnt','usa','flosports','swactv'].includes(selected);
    if (!supported)
      throw new Error('Unsupported online scorebug: ' + selected);
    if(selected==='rb')return {network:'rb',teams:[awayUid,homeUid].map(String),logos:false};
    startAssetsFor(selected);
    await Promise.all([scorebugLookupPromise, scorebugFontsPromise,
      scorebugStylePromises.get(selected)]);
    if (!nfl && !state.rows.size) {
      // Transient lookup failure must not be cached for an entire match.
      scorebugLookupPromise = loadLookup();
      await scorebugLookupPromise;
    }
    const ids = [awayUid,homeUid].map(String);
    const logos = await Promise.all(ids.map(async (uid,side) => {
      if (nfl) return window.RBC27FranchiseArt.logo(side ? nfl.home.name : nfl.away.name);
      const row = state.rows.get(uid);
      if (!row) throw new Error('Missing team data for online UID ' + uid);
      const filenames = logoCandidates({logo:row.logo});
      if (filenames.length !== 1)
        throw new Error('Missing canonical logo for ' + (row.name || uid));
      return loadTeamLogo(filenames[0]);
    }));
    if (logos.some(img => !(img.naturalWidth || img.width)))
      throw new Error('Online scoreboard team logo has no decoded pixels');
    return {network:selected,teams:ids,logos:true};
  }
  // Fetch the TV artwork (well under 1 MB) once the menu is up, so it is
  // already there at kickoff and does not compete with the game's own start.
  const warmUp = setInterval(() => {
    if (document.getElementById('rbu-boot')) return;
    clearInterval(warmUp);
    ['espn', 'abc', 'fox', 'cbs', 'cw', 'nflespn'].forEach((style, i) =>
      setTimeout(() => startAssetsFor(style), 2500 + i * 700));
  }, 1000);
  state.timer = setInterval(tick, UPDATE_MS);
  window.addEventListener('resize', tick);
  window.addEventListener('scroll', tick, { passive: true });

  function setForcedScorebug(value) {
    const next=value == null ? '' : str(value).toLowerCase();
    if ((next === 'cfp' && !window.RBC27.online()) ||
        (offlineNFL(next) && window.RBC27.online() && next!==window.RBC27H2HGameplay?.nflScorebug))
      return state.forcedScorebug || '(live game selection)';
    state.forcedScorebug = next;
    tick();
    if (state.forcedScorebug === 'espn' && !state.espn.loaded) {
      console.warn('[Scorebug] ESPN selected, but artwork not loaded:', state.espn.loadError || 'still loading');
    }
    if (state.forcedScorebug === 'cbs' && !state.cbs.loaded) {
      console.warn('[Scorebug] CBS selected, but artwork not loaded:', state.cbs.loadError || 'still loading');
    }
    return state.forcedScorebug || '(live game selection)';
  }

  window.RBCScorebug = {
    build: SCOREBUG_BUILD,
    // For the stat tab that slides out of the bug: the two sides as shown,
    // where the bug is on screen, and the bug's own fonts.
    sides() { return state.current && [state.current.away, state.current.home]
      .map((team, i) => ({color: team.color, logo: state.logos[i], name: team.name})); },
    box() { return state.element?.style.display === 'block' ? state.element.getBoundingClientRect() : null; },
    get style() { return state.current?.scorebug || ''; },
    font,
    get debug() { return state.debug; },
    set debug(value) { state.debug = !!value; },
    get active() { return !!state.current; },
    get matchup() { return state.matchup; },
    get forced() { return state.forcedScorebug || ''; },
    force(value) { return setForcedScorebug(value); },
    forceScorebug(value) { return setForcedScorebug(value); },
    clearForce() { return setForcedScorebug(''); },
    prepareOnlineMatch,
    inspect() {
      return {
        build: SCOREBUG_BUILD,
        canvasSize: [overlay.width, overlay.height],
        displaySize: [overlay.style.width, overlay.style.height],
        scorebugStyle: simpleModeSelected() ? 'simple' : 'rbc27',
        abcLayout: { sourceHeight: ABC_H, visibleHeight: RENDER_H, bufferWidth: ABC_RENDER_W, bufferHeight: RENDER_H,
          scoreCenters: [ABC_LAYOUT.awayScore, ABC_LAYOUT.homeScore].map(([l, r]) => (l + r) / 2),
          rollMillisecondsPerPoint: ABC_SCORE_STEP_MS },
        cwCornerMask: 'matches colors.png alpha',
        game: state.current,
        recordDiagnostics: state.recordDiagnostics,
        fixtureRecordEntries: state.fixtureRecords?.size ?? null,
        ranks: [...state.ranks],
        logoLoaded: state.logos.map(Boolean),
        rows: state.rows.size,
        cwLoaded: state.cw.loaded,
        cwAssets: state.cw.lastAssetNames,
        abcLoaded: state.abc.loaded,
        abcAssets: state.abc.lastAssetNames,
        espnLoaded: state.espn.loaded,
        espnAssets: state.espn.lastAssetNames,
        espnLoadError: state.espn.loadError,
        nflEspnLoaded: state.nflespn.loaded,
        nflEspnLoadError: state.nflespn.loadError,
        nflLayout: {sourceSize:[NFL_W,NFL_H],displaySize:[NFL_RENDER_W,RENDER_H]},
        foxLoaded: state.fox.loaded,
        foxAssets: state.fox.lastAssetNames,
        foxLoadError: state.fox.loadError,
        cbsLoaded: state.cbs.loaded,
        cbsAssets: state.cbs.lastAssetNames,
        cbsLoadError: state.cbs.loadError,
        nbcLoaded:true, nbcAssets:{}, nbcLoadError:'',
        nbcLayout: {sourceSize:[NBC_W,NBC_H], displaySize:[NBC_RENDER_W,RENDER_H],
          tickerCanvasHeight:NBC_CANVAS_H, tickerAboveMain:0,
          tickerTopSourceY:NBC_TICKER_Y, tickerScale:NBC_SCALE, awayTickerInset:0,
          tickerSourceSize:[NBC_TICKER_W,NBC_TICKER_H],
          ticker:state.possessionStrip?.style==='nbc'?{...state.possessionStrip}:{phase:'hidden'}},
        cbsLayout: {sourceSize:[CBS_W,CBS_H], displaySize:[CBS_RENDER_W,RENDER_H],
          recoloredCounts: state.cbs.recoloredCounts,
          centers:[(CBS_LAYOUT.awayScore[0]+CBS_LAYOUT.awayScore[1])/2,
            (CBS_LAYOUT.homeScore[0]+CBS_LAYOUT.homeScore[1])/2]},
        foxLayout: { mainSourceSize: [FOX_W, FOX_MAIN_H], mainDisplaySize: [FOX_MAIN_RENDER_W, RENDER_H],
          fullCanvasSize: [FOX_RENDER_W, FOX_RENDER_H], arrowsAtOriginalCoordinates: true,
          awayScoreCenter: (FOX_LAYOUT.awayScore[0] + FOX_LAYOUT.awayScore[1]) / 2 - FOX_X,
          homeScoreCenter: (FOX_LAYOUT.homeScore[0] + FOX_LAYOUT.homeScore[1]) / 2 - FOX_X },
        selectedRenderer: state.current?.scorebug || null,
        visible: state.element?.style.display === 'block',
        scorebugCanvasCount: document.querySelectorAll('canvas#rbc-scorebug').length,
        humanTeam: state.current?.humanTeam,
        humanTimeouts: state.current?.humanTimeouts,
        forcedScorebug: state.forcedScorebug,
        autoScorebug: selectedScorebug(instance(0x00000069)),
        allSecMatch: isAllSecMatch(instance(0x00000069)),
        matchupConferences: (() => {
          const controller = instance(0x00000069);
          return controller?.gmlteam?.map(team => ({
            uid: mapGet(team, 'uid'),
            name: mapGet(team, 'name'),
            conference: mapGet(team, 'conference')
          })) || [];
        })(),
        controllerScorebug: str(instance(0x00000069)?.gmlscorebug || ''),
        windowScorebug: str(window.scorebug || ''),
        broadcastSelector: window.RBCBroadcast || null,
        liveScorebug: str(instance(0x00000069)?.gmlscorebug || window.scorebug || ''),
        scoreRolls: state.scoreRolls.map(r => r && ({
          from: Math.floor(r.position),
          to: Math.min(r.target, Math.floor(r.position) + 1),
          target: r.target,
          position: r.position,
          remaining: r.target - r.position
        }))
      };
    },
    refresh() {
      state.fixtureRecords = null;
      state.matchup = '';
      state.cw.tintKey = '';
      state.abc.tintKey = '';
      state.espn.tintKey = '';
      state.nflespn.surface = null;
      state.espn.awayTintKey = '';
      state.espn.homeTintKey = '';
      state.espn.visualPossession = null;
      state.espn.fadeActive = false;
      state.fox.tintKey = '';
      state.fox.labelCache.clear();
      state.cbs.tintKey = '';
      state.nbc=null;
      resetScoreAnimations();
      tick();
    },
    destroy() {
      state.stopped = true;
      if(window.rb_scorebug_style===highSchoolNativeStyle)window.rb_scorebug_style=nativeScorebugStyle;
      cancelRollFrame();
      clearInterval(state.timer);
      window.removeEventListener('resize', tick);
      window.removeEventListener('scroll', tick);
      overlay.remove();
      if (window.RBCScorebug === this) delete window.RBCScorebug;
    }
  };

  window.forceScorebug = value => window.RBCScorebug?.force(value);
  console.info('[Scorebug]', SCOREBUG_BUILD, 'loaded (CW/ABC/ESPN/FOX/CBS/NBC/TNT/USA/FloSports/SWAC TV/NFL ESPN/NFL FOX/NFL NBC/Prime TNF/NFL Netflix)');
})();
