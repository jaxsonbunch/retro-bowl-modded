/* RBC27 spectator renderer. Owns the native field/crowd pass, shared neutral splits,
 * and the NFL venue overrides for native attendance and fan colors.
 * The attendance band also sets the ceiling for Stadium Pulse. occupancy()
 * reports the rendered fraction, including full student sections, for audio.
 * Shipped: follows the GAME DAY Dynamic Crowd setting (default on). Online: off.
 * Static crowd is the setting-off/loading/error fallback.
 * Regular spectators dress for match weather; service sections are always full.
 * Pro Franchise and Pro Exhibition use near-sellout visual attendance.
 * Neutral crowds cheer by team allegiance, with a small mix of opposing fans in bowls.
 * Source geometry: regular cells 7x13 on 8x14 pitch; service 7x14 on 8x15 pitch, two 75px bands.
 * One atlas per match, camera culling, visual-only seeded RNG; no per-spectator engine instances.
 */
(function dynamicCrowd(root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27DynamicCrowd) return;
  var R = root.RBC27, ID = 'dynamicCrowd', OWNER = 'gameday/dynamic-crowd';
  R.feature({id: ID, area: 'gameday', name: 'Dynamic Crowd', setting: 'dynamicCrowd', default: true, released: true, online: 'off'});
  // Geometry measured against Stands.png and the four actual sprite sheets.
  var WIDTH = 1301, HEIGHT = 31, SCALE_X = 2600 / WIDTH, SCALE_Y = 66 / HEIGHT;
  var SECTIONS = [[1,161],[171,355],[365,549],[559,743],[753,937],[947,1131],[1141,1300]];
  // Stands.png has five benches; each foot anchor is just above its front lip.
  // Bottom to top, in source sprite pixels (exclusive bottom of the fan frame).
  var ROW_FEET = [29, 23, 17, 11, 5], ROWS = ROW_FEET.length, SEAT_STEP = 8, FRAME_WIDTH = 7;
  var SECTION_STEP = 76, REGULAR_STEP = 14, SERVICE_STEP = 15;
  var PATH = 'html5game/crowd/Dynamic%20Crowd/';
  var FILES = ['Stands','Female_Regular','Male_Regular','Female_Service','Male_Service'];
  var SIZES = [[1301,31],[225,71],[149,141],[301,151],[301,151]];
  var BIG_GAIN = 15, OPEN_GAIN = 5, PIXELS_PER_YARD = 20, BOWL_MIX = 0.08;
  var ASSET_WAIT = 15000, REACTION_SCAN = 100;
  var game = null, assetPromise = null;

  // Career practices run full exhibition snaps on the school's own field.
  // Select the native training hall (spr_fieldfans_co, frame 1) only for
  // spectator setup and the field draw. This skips both crowd renderers,
  // cheerleaders and band without putting gameplay into tutorial mode.
  function trainingHall() {
    return !!root.RBC27CareerStart?.practice?.() && !R.online();
  }
  function withVenue(native) {
    return function () {
      var m = trainingHall() && R.master();
      if (!m) return native.apply(this,arguments);
      var practice = m.gmlgamepractice, qb = m.gmlqb_mode;
      try {
        m.gmlgamepractice = 1;
        m.gmlqb_mode = 0;
        return native.apply(this,arguments);
      } finally {
        m.gmlgamepractice = practice;
        m.gmlqb_mode = qb;
      }
    };
  }
  R.hook('window.rb_crowd_prepare_match',OWNER,withVenue);
  R.hook('s_obj_controller_draw_begin',OWNER,withVenue);

  // Keep the visual RNG completely separate from the gameplay RNG.
  function rng(seed) {
    var s = seed >>> 0 || 0x982d24a1;
    return function () {
      s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
      return (s >>> 0) / 4294967296;
    };
  }
  function shuffle(a, random) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(random() * (i + 1)), v = a[i]; a[i] = a[j]; a[j] = v;
    }
    return a;
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function seats() {
    var out = [];
    for (var row = ROWS - 1; row >= 0; row--) {
      SECTIONS.forEach(function (range, section) {
        for (var x = range[0] + 1; x + FRAME_WIDTH - 1 <= range[1]; x += SEAT_STEP)
          out.push({x: x, row: row, feet: ROW_FEET[row], section: section});
      });
    }
    return out;
  }
  // The legacy attendance model already includes prestige, fan interest,
  // records, history, matchup strength and postseason. Refine its eight
  // bands into fractional occupancy, with a separate cap for smaller leagues.
  function capacity(o) {
    // Pro clubs are staged through the same scratch-team path as high schools,
    // but their stands should never use the school attendance cap. Leave the
    // visual fill slightly below the top native attendance band.
    if (o.pro) return 0.975 + clamp(Number(o.jitter) || 0, -0.5, 0.5) * 0.03;
    var tier = o.highSchool ? -1 : o.tier;
    var level = clamp(Number(o.level) || (tier >= 2 ? 4 : 2), 1, 8);
    var strength = level / 8, bothRanked = o.homeRank > 0 && o.awayRank > 0;
    var elite = bothRanked && o.homeRank <= 15 && o.awayRank <= 15;
    var title = o.type === 'cfp' || o.type === 'conference_title';
    var small = tier === -1 ? [0.08,0.36] : tier === 0 ? [0.10,0.45] :
      tier === 1 ? [0.14,0.64] : tier === 2 ? [0.18,0.76] : [0.24,0.96];
    var lo = small[0], hi = small[1];
    var fill = lo + (hi - lo) * (level - 1) / 7;
    if (tier === 2 && (bothRanked || title)) fill = Math.max(fill, 0.78 + 0.12 * strength);
    if (tier >= 2 && (elite || (title && (tier === 3 || bothRanked)))) return 1;
    if (tier === 3 && !title) {
      var played = Number(o.wins) + Number(o.losses);
      if (played >= 4 && o.wins / played < 0.4) fill = Math.min(fill, 0.65);
      if (Number.isFinite(o.fans) && o.fans < 45) fill = Math.min(fill, 0.55);
    }
    return clamp(fill + (Number(o.jitter) || 0) * 0.035, lo, tier < 2 ? hi : 0.97);
  }
  function nameKey(n) { return String(n || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function academy(n) {
    n = nameKey(n);
    if (/^(army|army west point|west point|army black knights)$/.test(n)) return 0;
    if (/^(navy|navy midshipmen)$/.test(n)) return 1;
    if (/^(air force|air force falcons)$/.test(n)) return 2;
    if (/^(texas a m|texas a m aggies|texas am)$/.test(n)) return 3;
    return -1;
  }
  // Shared by the static crowd, dynamic crowd and Stadium Pulse, even when
  // dynamic spectators are disabled. Keep ordinary home games on native themes.
  function neutralSplit(context, home, away, homeColors, awayColors) {
    if (!home || !away) return null;
    var h = number(home,'uid'), a = number(away,'uid');
    var pair = [h,a].sort(function (x,y) { return x-y; }).join(':');
    var special = {
      '141:142': {141:0x0033A0,142:0xBA0C2F},
      '61:64': {61:0x841617,64:0xBF5700},
      '50:96': {50:0x00205B,96:0x000000}
    }[pair];
    var venue = null;
    try { if (typeof root.RBC27ExhibitionVenue === 'function') venue = root.RBC27ExhibitionVenue(); } catch (_) {}
    if (special) return {mode:'split',left:special[a],right:special[h],strict:true};
    if (!(context && (context.neutral || Number(context.cid) === 8000)) && !(venue && venue.neutral)) return null;
    return {mode:'split',left:awayColors && awayColors[0] != null ? awayColors[0] : 0xff00ff,
      right:homeColors && homeColors[0] != null ? homeColors[0] : 0x8080ff};
  }
  R.hook('window.rb_crowd_neutral_split_theme',OWNER,function (native) {
    return function (context,home,away,homeColors,awayColors) {
      return neutralSplit(context,home,away,homeColors,awayColors) || native.apply(this,arguments);
    };
  });
  function serviceSection(home, away, seat, split) {
    // Concentrate cadets in contiguous student sections. The Army-Navy
    // rivalry has its own uniforms, split into both schools' student blocks.
    if ((home === 0 && away === 1) || (home === 1 && away === 0)) {
      if (seat.section === 1 || seat.section === 2) return away === 0 ? 4 : 5;
      if (seat.section === 4 || seat.section === 5) return home === 0 ? 4 : 5;
      return -1;
    }
    if (split) {
      if (away >= 0 && (seat.section === 1 || (away !== 3 && seat.section === 2))) return away;
      if (home >= 0 && (seat.section === 5 || (home !== 3 && seat.section === 4))) return home;
      return -1;
    }
    if (home === 3) return seat.section === 3 ? home : -1;
    if (home >= 0) return seat.section === 2 || seat.section === 3 ? home : -1;
    return -1;
  }
  function seatColor(theme, seat, random) {
    var section = seat.section;
    if (theme.mode === 'split') return seat.homeFan ? theme.right : theme.left;
    if (theme.mode === 'solid') return theme.primary;
    if (theme.mode === 'stripe') return Math.floor(section / 2) % 2 ? theme.secondary : theme.primary;
    if (theme.mode === 'checker') return section % 2 ? theme.secondary : theme.primary;
    if (theme.mode === 'black_jersey') return random() < 0.85 ? theme.primary : theme.secondary;
    return random() < 0.72 ? theme.primary : theme.secondary;
  }
  function balanced(n, count, random) {
    var a = [];
    for (var i = 0; i < n; i++) a.push(i % count);
    return shuffle(a, random);
  }
  // One clothing draw per regular fan, using existing atlas sections:
  // male 0 shirt / 1 sweater; female 0 tank top / 1 shirt / 2 sweater.
  // Choose once at kickoff (a rain-intensity change does not change clothes).
  function clothingFor(male, weather, roll) {
    if (weather === 'snow') return male ? 1 : 2;
    if (weather === 'rain') return roll < 0.70 ? (male ? 1 : 2) : (male ? 0 : 1);
    if (male) return roll < 0.20 ? 1 : 0;
    return roll < 0.35 ? 0 : roll < 0.85 ? 1 : 2;
  }
  function clothingWeather() {
    try {
      var w = root.RBC27Weather;
      if (w && typeof w.type === 'function') {
        var t = w.type();
        if (t === 'rain' || t === 'snow') return t;
      }
    } catch (_) {}
    return 'clear';
  }
  function population(o, random) {
    var pool = shuffle(seats(), random), service = [], regularPool = [];
    var split = o.theme.mode === 'split' ||
      ((o.homeAcademy === 0 && o.awayAcademy === 1) || (o.homeAcademy === 1 && o.awayAcademy === 0));
    pool.forEach(function (f) {
      f.service = serviceSection(o.homeAcademy, o.awayAcademy, f, split);
      f.homeFan = !split || f.x >= WIDTH / 2;
      (f.service >= 0 ? service : regularPool).push(f);
    });
    // Reserve every cadet seat first. Regular attendance still controls the
    // fraction of ordinary seats filled, even in an otherwise empty stadium.
    var regular = regularPool.slice(0, Math.round(regularPool.length * clamp(o.fill, 0, 1)));
    var selected = service.concat(regular);
    if (split && !o.theme.strict && o.bowlMix) {
      // The pool is already shuffled; flip a small, exact share on each half
      // without disturbing the cadet sections or using more random draws.
      var halves = [regular.filter(function (f) { return !f.homeFan; }),
        regular.filter(function (f) { return f.homeFan; })];
      halves.forEach(function (half) {
        var n = Math.round(half.length * BOWL_MIX);
        for (var i = 0; i < n; i++) half[i].homeFan = !half[i].homeFan;
      });
    }
    var tones = balanced(service.length, 9, random), regularTones = balanced(regular.length, 9, random);
    var male = Math.round(service.length * 0.8);
    // The selected seats are already shuffled: assign an exact regular-crowd split.
    var regularMale = Math.round(regular.length * 0.65);
    service.forEach(function (f, i) { f.male = i < male; f.tone = tones[i]; });
    regular.forEach(function (f, i) {
      f.male = i < regularMale; f.tone = regularTones[i];
      f.clothing = clothingFor(f.male, o.weather, random());
      f.longHair = f.male && random() < 0.30;
      f.color = seatColor(o.theme, f, random) >>> 0;
    });
    selected.forEach(function (f) {
      f.cheerer = random() < 0.82;
      f.lookEvery = 120 + Math.floor(random() * 430);
      f.nextLook = Math.floor(random() * f.lookEvery);
      f.cheerLag = Math.floor(random() * 400);
      f.cycle = 520 + Math.floor(random() * 650);
      f.phase = Math.floor(random() * f.cycle);
      f.idleEvery = 2200 + Math.floor(random() * 4800);
      f.idlePhase = Math.floor(random() * f.idleEvery);
      f.idleLook = random() < 0.5 ? -1 : 1;
      f.tracks = random() < 0.92;
      f.pose = 0;
    });
    // Back-to-front painter's order. Only adjacent occupied slots can talk.
    selected.sort(function (a,b) { return b.row - a.row || a.x - b.x; });
    for (var i = 0; i + 1 < selected.length; i++) {
      var a = selected[i], b = selected[i+1];
      if (a.row === b.row && a.section === b.section && b.x - a.x === SEAT_STEP && random() < 0.23) {
        var pair = {period: 4200 + Math.floor(random() * 6500), phase: Math.floor(random() * 4000)};
        a.chat = pair; a.chatLook = 1; b.chat = pair; b.chatLook = -1; i++;
      }
    }
    return selected;
  }
  // Direction is screen-relative. Service sheets (both sexes and bands)
  // use row 2 for screen-right and row 3 for screen-left, like Female_Regular.
  // Male_Regular has those rows reversed. Male row 8 is long hair, arms up.
  function frame(f, direction, up) {
    var service = f.service >= 0, section = service ? f.service : f.clothing;
    var band = service && section >= 4 ? 75 : 0;
    var col = service ? section % 4 : section;
    var row;
    if (service) row = up ? 3 : direction > 0 ? 1 : direction < 0 ? 2 : 0;
    else if (f.male) row = up ? (f.longHair ? 7 : 6) :
      (f.longHair ? 3 : 0) + (direction < 0 ? 1 : direction > 0 ? 2 : 0);
    else row = up ? 3 : direction > 0 ? 1 : direction < 0 ? 2 : 0;
    return {x: 1 + SECTION_STEP * col + f.tone * 8,
      y: 1 + band + row * (service ? SERVICE_STEP : REGULAR_STEP),
      w: FRAME_WIDTH, h: service ? 14 : 13};
  }

  function setMode(s, mode, side) {
    if (s.mode !== mode || s.cheerSide !== side) {
      s.mode = mode; s.modeSince = s.clock; s.cheerSide = side;
    }
  }
  // Side 0 = away, side 1 = home. Ordinary home crowds remain home-only.
  function canCheer(s, side) { return side === 1 || (side === 0 && s.split); }
  // Read-only play state machine: track the original offensive side even if
  // possession changes after a turnover or score. Score deltas are authoritative.
  function reaction(s, e) {
    var prev = s.lastState;
    if (e.state === 0 || s.playPos == null ||
        (e.live && !s.wasLive && prev !== 0 && prev !== 1 && prev !== 2)) {
      s.playPos = e.pos; s.passSeen = false; s.excitedSide = null; s.pickUntil = 0;
    }
    if (e.state === 3 && !e.kicking) s.passSeen = true;
    var offense = s.playPos, defense = 1 - offense;
    var carrier = e.holderOffense === false ? defense : offense;
    var pick = (e.state === 5 && e.holderOffense === false && s.passSeen) ||
      e.state === 9 || e.state === 21;
    if (pick) s.excitedSide = defense;
    if (e.live && e.state === 5 && e.holderOffense === true &&
        (e.gain >= BIG_GAIN || e.openRun)) s.excitedSide = offense;
    var hs = e.homeScore > (s.homeScore == null ? e.homeScore : s.homeScore);
    var as = e.awayScore > (s.awayScore == null ? e.awayScore : s.awayScore);
    var scoredSide = hs !== as ? (hs ? 1 : 0) : null;
    if (scoredSide != null) {
      s.scoreSide = scoredSide; s.scoreUntil = s.clock + 1100;
      setMode(s, canCheer(s,scoredSide) ? 'cheer' : 'idle', scoredSide);
    } else if (e.state === 6 && e.holderOffense != null && canCheer(s,carrier)) {
      setMode(s,'cheer',carrier);
    } else if (e.kicking === 1 && e.pos === offense &&
        (e.state <= 3 && e.state >= 0 || e.state === 14) && canCheer(s,offense)) {
      setMode(s,'fieldgoal',offense);
    } else if (e.live) {
      setMode(s,s.excitedSide === carrier && canCheer(s,carrier) ? 'cheer' : 'track',carrier);
    } else if (pick && prev !== e.state && canCheer(s,defense)) {
      s.pickUntil = s.clock + 700; setMode(s,'cheer',defense);
    } else if ((e.state === 9 || e.state === 21) && s.clock < (s.pickUntil || 0) && canCheer(s,defense)) {
      setMode(s,'cheer',defense);
    } else if (!e.kicking && e.state !== 0 && s.clock < (s.scoreUntil || 0) && canCheer(s,s.scoreSide)) {
      setMode(s,'cheer',s.scoreSide);
    } else { setMode(s,'idle',null); if (e.state !== 6) s.excitedSide = null; }
    s.wasLive = e.live; s.lastState = e.state; s.homeScore = e.homeScore; s.awayScore = e.awayScore;
  }
  function pose(f, s, ballX) {
    if (s.mode === 'idle') {
      if (f.chat && (s.clock + f.chat.phase) % f.chat.period < 1100) return f.chatLook;
      return (s.clock + f.idlePhase) % f.idleEvery < 650 ? f.idleLook : 0;
    }
    if (s.clock >= f.nextLook) {
      f.nextLook = s.clock + f.lookEvery;
      var delta = ballX - (f.x + 3.5) * SCALE_X;
      f.pose = !f.tracks || !Number.isFinite(delta) || Math.abs(delta) < 45 ? 0 : delta < 0 ? -1 : 1;
    }
    return f.pose;
  }
  function arms(f, s) {
    var side = s.cheerSide == null ? 1 : s.cheerSide;
    if ((f.homeFan ? 1 : 0) !== side || !f.cheerer || s.clock - s.modeSince < f.cheerLag) return false;
    return s.mode === 'fieldgoal' || (s.mode === 'cheer' && (s.clock + f.phase) % f.cycle < f.cycle * 0.66);
  }

  function loadAssets() {
    if (!assetPromise) assetPromise = Promise.all(FILES.map(function (file, i) {
      return new Promise(function (ok, bad) {
        var img = new root.Image();
        img.onload = function () {
          if (img.naturalWidth !== SIZES[i][0] || img.naturalHeight !== SIZES[i][1])
            bad(new Error('Unexpected dynamic crowd atlas size: ' + file));
          else ok(img);
        };
        img.onerror = function () { bad(new Error('Dynamic crowd asset unavailable: ' + file)); };
        img.src = PATH + file + '.png';
      });
    }));
    return assetPromise;
  }
  function canvas(w,h) {
    var c = root.document.createElement('canvas'); c.width = w; c.height = h; return c;
  }
  function recolor(img, color) {
    var c = canvas(img.naturalWidth, img.naturalHeight), ctx = c.getContext('2d', {willReadFrequently:true});
    ctx.imageSmoothingEnabled = false; ctx.drawImage(img, 0, 0);
    var data = ctx.getImageData(0,0,c.width,c.height), d = data.data;
    for (var i = 0; i < d.length; i += 4) {
      if (d[i+3] !== 255) continue;
      var rgb = d[i] * 65536 + d[i+1] * 256 + d[i+2];
      if (rgb !== 0xff00ff && rgb !== 0x800080) continue;
      var shade = rgb === 0x800080 ? 0.67 : 1;
      d[i] = Math.round(((color >>> 16) & 255) * shade);
      d[i+1] = Math.round(((color >>> 8) & 255) * shade);
      d[i+2] = Math.round((color & 255) * shade);
    }
    ctx.putImageData(data,0,0); return c;
  }
  function release(s) {
    if (!s) return;
    s.cancelled = true;
    [s.stands,s.atlas].forEach(function (id) {
      if (Number.isFinite(id) && id >= 0) try { root.sprite_delete(id); } catch (_) {}
    });
    s.stands = s.atlas = -1;
  }
  function makeAtlas(s, images) {
    var colors = Array.from(new Set(s.fans.filter(function (f) { return f.service < 0; })
      .map(function (f) { return f.color; })));
    // Two regular sheets per color; both service sheets use their real
    // uniform colors. A single shared GPU texture avoids per-fan textures.
    var w = 602, h = 151 + colors.length * 141;
    var c = canvas(w,h), ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = false;
    ctx.drawImage(images[3],0,0); ctx.drawImage(images[4],301,0);
    var offsets = Object.create(null);
    colors.forEach(function (color, i) {
      var y = 151 + i * 141;
      var female = recolor(images[1],color), male = recolor(images[2],color);
      ctx.drawImage(female,0,y); ctx.drawImage(male,225,y);
      female.width = female.height = male.width = male.height = 1;
      offsets[color] = y;
    });
    s.fans.forEach(function (f) {
      f.ax = f.service >= 0 ? (f.male ? 301 : 0) : (f.male ? 225 : 0);
      f.ay = f.service >= 0 ? 0 : offsets[f.color];
      // Cache frame rectangles; no frame allocations during rendering.
      f.frames = [frame(f,-1,false),frame(f,0,false),frame(f,1,false),frame(f,0,true)];
    });
    var stand = canvas(WIDTH,HEIGHT); stand.getContext('2d').drawImage(images[0],0,0);
    s.stands = root.sprite_add(stand.toDataURL('image/png'),1,false,false,0,0);
    s.atlas = root.sprite_add(c.toDataURL('image/png'),1,false,false,0,0);
    s.atlasHeight = h;
    stand.width = stand.height = c.width = c.height = 1;
    if (!(s.stands >= 0 && s.atlas >= 0)) throw new Error('Dynamic crowd texture creation failed');
  }
  function get(map,key) { try { return root.ds_map_find_value(map,key); } catch (_) { return undefined; } }
  function number(map,key) { return Number(get(map,key)); }
  function rgb(value,fallback) {
    var v = typeof value === 'number' ? value : parseInt(String(value || '').replace(/^#|^0x/i,''),16);
    return Number.isFinite(v) && v >= 0 && v <= 0xffffff ? v : fallback;
  }
  // The native attendance band drives both fallback stands and Stadium
  // Pulse. The college tier calculation caps synthetic teams below the
  // meter threshold even at a sellout. Use the actual scheduled venue.
  function proVenue(home,away) {
    return !R.online() && root.RBC27FranchiseMatch?.field(number(away,'uid'),number(home,'uid'));
  }
  function proTheme(venue,home,away) {
    var lookup = root.RBC27FranchiseMatch.teamInfo;
    var h = lookup?.(number(home,'uid')), a = lookup?.(number(away,'uid'));
    if(!h || !a) return null;
    return venue.neutral ?
      {mode:'split',left:rgb(a.primary,0xff00ff),right:rgb(h.primary,0x8080ff)} :
      {mode:'standard',primary:rgb(h.primary,0x8080ff),secondary:rgb(h.secondary,0xffffff)};
  }
  R.hook('window.rb_crowd_attendance',OWNER,function(native){
    return function(inst,other,m,home,away){
      return proVenue(home,away) ? 8 : native.apply(this,arguments);
    };
  });
  // The fallback renderer takes its colors from a college-only CSV. Avoid
  // name-based college promotions (e.g. Tennessee) in both NFL renderers.
  R.hook('window.rb_crowd_theme',OWNER,function(native){
    return function(context,home,away){
      var venue=proVenue(home,away);
      return (venue && proTheme(venue,home,away)) || native.apply(this,arguments);
    };
  });
  function teamColors(team) {
    var uid = number(team,'uid'), hs;
    try { hs = root.RBC27HighSchools && root.RBC27HighSchools.fieldTeam(uid); } catch (_) {}
    if (hs) return [rgb(hs.primary,0x8080ff),rgb(hs.secondary,0xffffff)];
    var existing = root.rb_crowd_palette && root.rb_crowd_palette[uid];
    if (existing) return existing;
    var primary = root.rb_hud_lookup_primary_rgb && root.rb_hud_lookup_primary_rgb[uid];
    return [rgb(primary,0x8080ff),0xffffff];
  }
  function describe(c,m,random) {
    var home = c.gmlteam[1], away = c.gmlteam[0], uid = number(home,'uid'), conf = number(home,'conference');
    var high = uid >= 1000000 || conf < 0;
    var pro = proVenue(home,away);
    var tier = root.RBC27Conferences ? root.RBC27Conferences.level(conf,uid) : conf >= 40 ? 0 : conf >= 20 ? 1 : 2;
    var context = null, type = 'regular', homeRank = 0, awayRank = 0, fans = 60;
    if (!high) {
      try { context = root.rb_crowd_match_context(c,c,m,home,away); type = root.rb_crowd_game_type(context.fixture); } catch (_) {}
      try { homeRank = root.rb_crowd_rank(home); awayRank = root.rb_crowd_rank(away); fans = root.rb_crowd_fan_rating(m,home); } catch (_) {}
    }
    var fill = capacity({tier:tier,highSchool:high,pro:pro,level:c.rbCrowdLevel,type:type,
      homeRank:homeRank,awayRank:awayRank,wins:number(home,'wins'),losses:number(home,'losses'),fans:fans,jitter:random()-0.5});
    var homeColors = teamColors(home), awayColors = teamColors(away);
    var theme = (pro && proTheme(pro,home,away)) || {mode:'standard',primary:homeColors[0],secondary:homeColors[1]};
    if (!high && !pro) try {
      theme = root.rb_crowd_theme(context,home,away,homeColors,awayColors,root.rb_crowd_jersey_rgb(m),random());
    } catch (_) {}
    if (!high && !pro) theme = neutralSplit(context,home,away,homeColors,awayColors) || theme;
    var venue = null;
    try { if (typeof root.RBC27ExhibitionVenue === 'function') venue = root.RBC27ExhibitionVenue(); } catch (_) {}
    var cid = context && Number(context.cid);
    var bowlMix = theme.mode === 'split' && !theme.strict &&
      (type === 'bowl' || type === 'cfp' || type === 'fcs_title' ||
       (cid >= 1000 && cid <= 4001) || (cid >= 5000 && cid < 6000) ||
       (venue && /^bowl:(?:[123][0-9]{3}|400[01]|5[0-9]{3})$/.test(String(venue.uid))));
    return {fill:fill,theme:theme,bowlMix:!!bowlMix,weather:clothingWeather(),
      homeAcademy:academy(get(home,'name')),awayAcademy:academy(get(away,'name'))};
  }
  function start(c,m) {
    release(game);
    var s = game = {c:c,request:c.rbCrowdRequest,stands:-1,atlas:-1,
      started:Date.now(),last:Date.now(),clock:0,mode:'idle',modeSince:0,ballX:NaN,
      fans:[],rows:[],playPos:null,lastState:-1,wasLive:false,
      awayScore:Number((c.gmlteam_score || [0,0])[0]) || 0,homeScore:Number((c.gmlteam_score || [0,0])[1]) || 0};
    var seed = Math.imul(number(c.gmlteam[1],'uid') || 1, 73856093) ^
      Math.imul(number(c.gmlteam[0],'uid') || 1, 19349663) ^
      Math.imul(Number(m.gmlyear) || 1, 83492791) ^ (Number(c.rbCrowdRequest) || 1);
    var random = rng(seed);
    var palette = typeof root.rb_crowd_load_lookup === 'function' ? root.rb_crowd_load_lookup() : Promise.resolve();
    Promise.all([loadAssets(),palette]).then(function (results) {
      if (game !== s || s.cancelled || !R.on(ID)) return;
      var o = describe(c,m,random); s.fill = o.fill; s.weather = o.weather;
      s.split = o.theme.mode === 'split';
      s.fans = population(o,random);
      for (var row = ROWS - 1; row >= 0; row--)
        s.rows.push(s.fans.filter(function (f) { return f.row === row; }));
      makeAtlas(s,results[0]);
    }).catch(function (e) {
      if (game !== s || s.cancelled) return;
      release(s); s.failed = true;
      console.warn('[RBC27 Dynamic Crowd] Static crowd retained:',e);
    });
    return s;
  }
  function getBall() {
    try { return root.GetWithArray(root.global.gmlmaster_ball)[0] || null; } catch (_) { return null; }
  }
  function getHolder(b) {
    try { return root.GetWithArray(b.gmlholder)[0] || null; } catch (_) { return null; }
  }
  function runnerOpen(c,holder,dir,gain) {
    if (gain < OPEN_GAIN || Number(holder.gmlposition) !== 2) return false;
    try {
      var list = root.GetWithArray(root.YYASSET_REF(R.ASSET.DEFENSE));
      for (var i = 0; i < list.length; i++) {
        var d = list[i]; if (!d) continue;
        var dx = (Number(d.x) - Number(holder.x)) * dir, dy = Math.abs(Number(d.y) - Number(holder.y));
        if (Math.abs(dx) < 70 && dy < 65 || dx >= 0 && dx < 145 && dy < 85) return false;
      }
      return true;
    } catch (_) { return false; }
  }
  function sample(s,c) {
    var now = Date.now(), elapsed = clamp(now - s.last,0,100); s.last = now;
    if (Number(c.gmlstate) === 10) return;
    s.clock += elapsed;
    var b = getBall(), state = b ? Number(b.gmlstate) : -1, pos = Number(c.gmlpossession);
    var holder = b && (state === 5 || state === 6) ? getHolder(b) : null;
    var holderOffense = holder && holder.gmloffense != null ? !!holder.gmloffense : null;
    s.ballX = holder && Number.isFinite(Number(holder.x)) ? Number(holder.x) : b ? Number(b.x) : NaN;
    var live = Number(c.gmlstate) === 2 && b && !b.gmlis_dead &&
      (state === 1 || state === 2 || state === 3 || state === 5 || state === 18 || state === 19);
    var gain = -1, openRun = false;
    if (live && state === 5 && holder && holderOffense && (pos === 1 || s.split)) {
      var dir = 0;
      try { dir = Number(root.RBDefense.attackDirection(c,holder)); } catch (_) {}
      if ((dir === 1 || dir === -1) && Number.isFinite(Number(c.gmlx_scrim))) {
        gain = (Number(holder.x) - Number(c.gmlx_scrim)) * dir / PIXELS_PER_YARD;
        if (s.clock >= (s.nextRunScan || 0)) {
          s.openRun = runnerOpen(c,holder,dir,gain); s.nextRunScan = s.clock + REACTION_SCAN;
        }
        openRun = !!s.openRun;
      }
    } else { s.openRun = false; s.nextRunScan = 0; }
    reaction(s,{state:state,live:!!live,pos:pos,holderOffense:holderOffense,gain:gain,
      openRun:openRun,kicking:Number(c.gmlkicking) || 0,
      awayScore:Number((c.gmlteam_score || [0,0])[0]) || 0,homeScore:Number((c.gmlteam_score || [0,0])[1]) || 0});
  }
  function visibleRange() {
    try {
      var cam = root.g_pBuiltIn.view_camera[0], x = root.camera_get_view_x(cam), w = root.camera_get_view_width(cam);
      if (Number.isFinite(x) && w > 0) return [(x - 20) / SCALE_X,(x + w + 20) / SCALE_X];
    } catch (_) {}
    return [0,WIDTH];
  }
  function draw(s,c) {
    if (s.failed || s.cancelled) return false;
    if (!(s.stands >= 0 && s.atlas >= 0 &&
        root.sprite_exists(s.stands) && root.sprite_exists(s.atlas) &&
        root.sprite_get_width(s.stands) === WIDTH && root.sprite_get_width(s.atlas) === 602 &&
        root.sprite_get_height(s.atlas) === s.atlasHeight)) {
      if (Date.now() - s.started > ASSET_WAIT) { release(s); s.failed = true; }
      return false;
    }
    sample(s,c);
    root.draw_sprite_ext(c,s.stands,0,0,0,SCALE_X,SCALE_Y,0,0xffffff,1);
    var range = visibleRange();
    for (var row = 0; row < s.rows.length; row++) {
      var list = s.rows[row];
      // Binary search into each sorted row; do not walk off-camera people.
      var lo = 0, hi = list.length;
      while (lo < hi) { var mid = (lo + hi) >>> 1; if (list[mid].x + FRAME_WIDTH < range[0]) lo = mid + 1; else hi = mid; }
      for (var i = lo; i < list.length && list[i].x <= range[1]; i++) {
        var f = list[i], dir = pose(f,s,s.ballX), up = arms(f,s);
        var a = f.frames[up ? 3 : dir + 1], top = f.feet - a.h, clip = Math.max(0,-top);
        if (clip >= a.h) continue;
        root.draw_sprite_part_ext(c,s.atlas,0,f.ax+a.x,f.ay+a.y+clip,a.w,a.h-clip,
          f.x*SCALE_X,Math.max(0,top)*SCALE_Y,SCALE_X,SCALE_Y,0xffffff,1);
      }
    }
    return true;
  }
  // Drop match-only textures and the controller before dynasty full-time
  // processing allocates the results/save data. Also cancel any pending atlas
  // build; the existing async identity check prevents it from resurrecting.
  if (R.matchEnd) R.matchEnd.listen(OWNER, {before:function () {
    if (game) { release(game); game = null; }
  }});
  R.hook('window.rb_crowd_draw',OWNER,function (native) {
    return function (c) {
      // A final frame may still be drawn before the results room takes over.
      // Do not recreate the just-released match atlas on that frame.
      if (R.matchEnd && R.matchEnd.over(c)) {
        if (game) { release(game); game = null; }
        return native.apply(this,arguments);
      }
      if (!R.on(ID)) { if (game) { release(game); game = null; } return native.apply(this,arguments); }
      try {
        var m = R.master();
        if (!c || !m || m.gmlgamepractice || !c.gmlteam || !c.gmlteam[1] || !c.gmlteam[0])
          return native.apply(this,arguments);
        if (!game || game.c !== c || game.request !== c.rbCrowdRequest) start(c,m);
        if (draw(game,c)) return true;
      } catch (e) {
        if (game && !game.failed) { release(game); game.failed = true; console.warn('[RBC27 Dynamic Crowd] Static crowd retained:',e); }
      }
      return native.apply(this,arguments);
    };
  });
  // The scheduled fill only applies to regular seats. Count the fans we
  // actually placed once the visual atlas is ready, including cadets.
  var seatCount;
  function occupancy(c) {
    if (trainingHall()) return 0;
    if (!game || game.c !== c || game.request !== c.rbCrowdRequest || game.failed ||
        game.cancelled || !game.fans.length || !R.on(ID)) return null;
    if (!seatCount) seatCount = seats().length;
    return game.fans.length / seatCount;
  }
  root.RBC27DynamicCrowd = {occupancy:occupancy,capacity:capacity,describe:describe,seats:seats,population:population,frame:frame,
    reaction:reaction,arms:arms,pose:pose,rng:rng,academy:academy,serviceSection:serviceSection,neutralSplit:neutralSplit,
    clothingFor:clothingFor,clothingWeather:clothingWeather,
    debug:function () { return game ? {fill:game.fill,fans:game.fans.length,weather:game.weather,mode:game.mode,failed:!!game.failed} : null; }};
})(typeof window !== 'undefined' ? window : null);
