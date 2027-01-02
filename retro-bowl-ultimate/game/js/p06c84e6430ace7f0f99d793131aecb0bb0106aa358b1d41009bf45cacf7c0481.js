/* RBC27 trucking and hurdling: skill moves for YOUR ball carrier.
 *
 * Control: the forward swipe (keyboard: the key toward the goal; gamepad:
 * the dive button, A on web, or a right-stick flick toward the goal) is
 * still a dive, unless a defender is right in front of the carrier. Then it
 * is a truck: the back drops his shoulder and the first defender he meets
 * decides it. There are no dice. The hit is scored from what you did:
 *   timing (60%):   swipe just before contact. Too late or too early is weak;
 *   angle (25%):    be squared up on him, not clipping his edge;
 *   momentum (15%): be at full speed, not coming out of a cut.
 * The score has to beat what the tackler needs, which goes up with his
 * strength and the difficulty and down with yours.
 *  - win:  he is knocked down and you keep running (faster for a clean hit);
 *  - lose: you are wrapped up, and the field says why;
 *  - whiff (nobody met): you stumble and lose half your speed.
 * Only head-on hits count. A tackler from the side or behind, or a second
 * defender close to the hit, is a normal tackle.
 * One power move (truck or hurdle) per carry, two for a back with strength 8+.
 *
 * Hurdle: the same swipe. If the man he meets has left his feet to dive,
 * there is nobody to run over, so the back jumps him. Only the timing
 * counts: swipe shortly before the dive arrives. Too early and he lands
 * into the tackler, too late and he never leaves the ground. The game's
 * random automatic hurdle is switched off for your carrier.
 */
(function (root) {
  'use strict';
  if (!root || root.__rbc27Trucking) return;
  root.__rbc27Trucking = true;

  var NEED = [0.62, 0.52, 0.62, 0.72, 0.80]; // score to beat, index = difficulty 1-4
  var WINDOW_MS = 420;     // how long the shoulder stays down
  var SWEET_FROM = 60;     // best swipe: this many ms ...
  var SWEET_TO = 170;      // ... to this many ms before contact
  var IMPACT_MS = 320;     // drive through the hit, then rise back into the run
  var RISE_MS = 130;       // the half-upright frames, on the way down and up
  var FRONT_PX = 40;       // "right in front": how far ahead a defender may be
  var HEAD_ON_Y = 14;      // and how far to the side
  var CONTACT_PX = 15;     // a defender this close counts as the hit
  var CROWD_PX = 24;       // a second free defender this close to the back spoils it
  var HURDLE_FROM = 30;    // swipe at least this long before the dive arrives
  var HURDLE_TO = [330, 360, 320, 290, 260]; // and at most this long, per difficulty
  var HURDLE_MS = 500;     // time in the air, the length of the native hurdle
  var HURDLE_Z = 10;       // how high, in field pixels
  var stats = {last: null, hurdles: 0, hurdleFails: 0, started: 0, wins: 0, losses: 0, whiffs: 0, fails: 0, failBehind: 0, failSide: 0, failCrowd: 0, dives: 0};

  function overrides() {
    var o = root.__rbOverrides;            // headless measurement only
    return o && typeof o === 'object' ? o : null;
  }
  function on() {
    var o = overrides();
    if (o && typeof o.trucking === 'boolean') return o.trucking;
    return true;
  }
  // Online, the host judges the friend's swipe. It reached the host late, so
  // that delay is given back to his timing (0 for the host and offline).
  function lag() {
    var h = root.RBC27H2HGameplay;
    return h && h.active && typeof h.inputLag === 'function' ? Number(h.inputLag()) || 0 : 0;
  }
  function list(asset) {
    try { return root.GetWithArray(root.YYASSET_REF(asset)) || []; } catch (_) { return []; }
  }
  function controller() { return list(0x69)[0] || null; }
  function ball() {
    try { var id = root.global && root.global.gmlmaster_ball; return id != null && id !== -4 ? root.GetWithArray(id)[0] : null; }
    catch (_) { return null; }
  }
  function now() {
    try { return root.g_pBuiltIn.get_current_time(); } catch (_) { return Date.now(); }
  }
  function level(cont) { return root.RBC27Difficulty.table(cont); }
  function strength(p, cont) {
    var v = NaN;
    try {
      if (p.gmlpmap != null && p.gmlpmap !== -4 && p.gmlpmap !== 0)
        v = Number(root.gml_Script_s_get_attribute(p, cont, p.gmlpmap, 'strength'));
    } catch (_) {}
    if (!Number.isFinite(v)) {
      try {
        var poss = Number(cont.gmlpossession);
        var side = p.gmloffense ? poss : 1 - poss;
        var ratings = p.gmloffense ? cont.gmlteam_offense : cont.gmlteam_defense;
        v = Number(ratings && ratings[side]);
      } catch (_) {}
    }
    return Math.max(1, Math.min(10, Number.isFinite(v) ? v : 5));
  }
  function clamp01(v) { return Math.max(0, Math.min(1, v)); }
  // The whole result of a head-on hit, from what the player did. No chance.
  function judge(ms, side, speed, carrierStrength, tacklerStrength, difficulty) {
    var timing = ms < SWEET_FROM ? ms / SWEET_FROM
      : ms <= SWEET_TO ? 1 : 1 - (ms - SWEET_TO) / (WINDOW_MS - SWEET_TO);
    var square = 1 - (side - 4) / (HEAD_ON_Y - 4);
    var momentum = (speed - 0.5) / 0.4;
    timing = clamp01(timing); square = clamp01(square); momentum = clamp01(momentum);
    var score = 0.6 * timing + 0.25 * square + 0.15 * momentum;
    var o = overrides(), base = (o && o.truckNeed) || NEED;
    var need = Number(base[difficulty]) + 0.05 * (tacklerStrength - carrierStrength);
    need = Math.max(0.35, Math.min(0.95, need));
    var why = null;
    if (score < need) {
      why = timing < 0.75 ? (ms < SWEET_FROM ? 'TOO LATE' : 'TOO EARLY')
        : square < 0.6 ? 'NOT SQUARE' : momentum < 0.6 ? 'NO MOMENTUM' : 'STUFFED';
    }
    return {win: !why, why: why, score: score, need: need, ms: ms, timing: timing,
      square: square, momentum: momentum,
      keep: 0.55 + 0.35 * clamp01((score - need) / 0.3)};
  }
  function judgeHurdle(ms, difficulty) {
    var to = Number(HURDLE_TO[difficulty]) || HURDLE_TO[2];
    var why = ms < HURDLE_FROM ? 'TOO LATE' : ms > to ? 'TOO EARLY' : null;
    return {move: 'hurdle', win: !why, why: why, ms: ms, from: HURDLE_FROM, to: to, keep: 0.9};
  }
  function speedOf(p) { return Math.hypot(Number(p.hspeed) || 0, Number(p.vspeed) || 0); }

  /* ---- animation: lowered-shoulder frames made from the run cycle, in the
     same paint-by-team colours, on their own small sheet ---- */
  var SHEET = 'RetroBowl_truck.png', CELL = 18;
  var RUN_SPRITES = ['spr_run_ball', 'spr_run_ball_thin', 'spr_run_ball_bulky',
    'spr_run_ball2', 'spr_run_ball2_thin', 'spr_run_ball2_bulky'];
  var art = {}; // run sprite index -> [low, drive, half] sprites
  function addSprites() {
    var game = root.JSON_game;
    if (!game || !game.Sprites || !game.TPageEntries || !game.Textures) return;
    var page = game.Textures.length;
    game.Textures.push(SHEET);
    if (game.TexturesBlocks) game.TexturesBlocks.push({MipsToGenerate: 0});
    (game.TextureGroupInfo || []).forEach(function (group) {
      if (group.pName === 'Default') group.TextureIDs.push(page);
    });
    RUN_SPRITES.forEach(function (name, n) {
      var from = -1;
      for (var i = 0; i < game.Sprites.length; i++)
        if (game.Sprites[i] && game.Sprites[i].pName === name) { from = i; break; }
      if (from < 0) return;
      art[from] = [0, 1, 2].map(function (pose) {
        var sprite = JSON.parse(JSON.stringify(game.Sprites[from]));
        sprite.pName = 'spr_truck' + pose + '_' + name.slice(4);
        sprite.TPEntryIndex = [0, 1, 2, 3, 4, 5].map(function (frame) {
          game.TPageEntries.push({x: frame * CELL + 1, y: (n * 3 + pose) * CELL + 1,
            w: 16, h: 16, XOffset: 0, YOffset: 0, CropWidth: 16, CropHeight: 16,
            ow: 16, oh: 16, tp: page});
          return game.TPageEntries.length - 1;
        });
        game.Sprites.push(sprite);
        return game.Sprites.length - 1;
      });
    });
  }
  function spriteNumber(v) {
    try { return root.yyGetInt32(v) & 0xffffff; } catch (_) { return Number(v) & 0xffffff; }
  }
  // Put the truck pose on (or take it off) without touching the native anim
  // state, so tackles, jukes and the whistle behave exactly as before.
  function pose(p, which) {
    var run = p.rbTruckRun;
    var mine = run && art[run.n] && art[run.n].some(function (i) {
      return spriteNumber(p.sprite_index) === i;
    });
    if (which === null) {
      if (mine) p.sprite_index = run.ref;
      p.rbTruckRun = null;
      return;
    }
    if (!mine) {
      var n = spriteNumber(p.sprite_index);
      if (!art[n]) return; // not running with the ball right now
      p.rbTruckRun = run = {n: n, ref: p.sprite_index};
    }
    p.sprite_index = root.YYASSET_REF(0x01000000 | art[run.n][which]);
  }

  // Your carrier, on a live scrimmage play.
  function humanCarrier(p, cont, b) {
    if (!p || !p.gmloffense || p.gmldead || !cont || !b) return false;
    if (Number(cont.gmlstate) !== 2 || Number(cont.gmlkicking) !== 0) return false;
    if (Number(cont.gmlpossession) !== Number(cont.gmlhuman_team)) return false;
    // Caught pass, QB keeper, or handoff.
    if ([5, 18, 19].indexOf(Number(b.gmlstate)) < 0 || b.gmlis_dead || b.gmlholder != p.id) return false;
    return true;
  }
  function attackDir(p, cont) {
    var f = Number(p.gmlfacing);
    if (f === 1 || f === -1) return f;
    return Number(cont.gmldrivedir) || 1;
  }
  function defenders() {
    return list(0x6d).filter(function (d) { return d && !d.gmldead && Number(d.gmlanim) !== 4; });
  }
  function frontDefender(p, dir) {
    var best = null, bestD = 1e9;
    defenders().forEach(function (d) {
      var ahead = (Number(d.x) - Number(p.x)) * dir, side = Math.abs(Number(d.y) - Number(p.y));
      if (ahead < -2 || ahead > FRONT_PX || side > HEAD_ON_Y) return;
      var dist = Math.hypot(ahead, side);
      if (dist < bestD) { bestD = dist; best = d; }
    });
    return best;
  }
  function carryKey(p, cont) {
    return (Number(cont.rbDefensePlanSerial) || 0) + ':' + p.id;
  }
  function trucksAllowed(p, cont) { return strength(p, cont) >= 8 ? 2 : 1; }
  // The native carrier code (s_check_human_control) checks the gamepad dive
  // button as HELD, so it calls s_do_dive on every frame the button is down.
  // A truck started by that button would turn into a dive on the next frame,
  // so the repeats are swallowed until the button is released.
  function padDiveHeld() {
    try {
      var g = root.global;
      if (!g || !g.gmlgamepad || !g.gmlgp) return false;
      return !!root.gamepad_button_check(g.gmlgp.gmlslot, g.gmlgp_select);
    } catch (_) { return false; }
  }

  function fieldText(p, text) {
    try { root.gml_Script_s_fieldtxt(p, p, text); } catch (_) {}
  }
  function knockDown(d, p, dir) {
    d.gmltackling = -4;
    try { root.gml_Script_s_set_anim(d, p, 4); } catch (_) {}
    d.hspeed = dir * 1.2;
    d.vspeed = (Number(d.y) < Number(p.y) ? -1 : 1) * 1.3;
    d.gmltackle_time = now();
  }
  function wrapUp(p, d) {
    // Same engagement the native contact check makes, with the tackle
    // already won: the next tackle check takes the back down.
    p.gmltackling = d.id; d.gmltackling = p.id;
    p.gmltackle_time = d.gmltackle_time = now();
    try { root.gml_Script_s_set_anim(p, d, 3); root.gml_Script_s_set_anim(d, p, 3); } catch (_) {}
    p.gmltacklecount = 1e6;
    p.gmlstiff_arm = 0;
  }

  // Forward swipe: dive, or truck when a defender is right in front.
  function installSwipe() {
    var dive = root.gml_Script_s_do_dive;
    if (typeof dive !== 'function' || dive.rbTrucking) return;
    var wrapped = function (p) {
      if (on() && p && p.gmloffense) {
        var cont = controller(), b = ball();
        if (humanCarrier(p, cont, b)) {
          var dir = attackDir(p, cont), key = carryKey(p, cont);
          if (p.rbTruckKey !== key) { p.rbTruckKey = key; p.rbTrucksUsed = 0; p.rbTruckUntil = 0; p.rbTruckPoseUntil = 0; p.rbTruckPadHold = false; }
          var held = padDiveHeld();
          if (!held) p.rbTruckPadHold = false;
          if (held && p.rbTruckPadHold) return; // same press that started the truck
          if (p.rbTrucksUsed < trucksAllowed(p, cont) && !(p.rbTruckUntil > now()) &&
              frontDefender(p, dir)) {
            p.rbTrucksUsed++;
            p.rbTruckUntil = now() + WINDOW_MS;
            p.rbTruckDir = dir;
            p.rbTruckPadHold = held;
            p.rbTruckStart = now();
            p.rbTruckPoseUntil = 0;
            stats.started++;
            return; // no dive animation: he keeps running, shoulder down
          }
          stats.dives++;
        }
      }
      return dive.apply(this, arguments);
    };
    wrapped.rbTrucking = true;
    root.gml_Script_s_do_dive = wrapped;
    var scripts = root.JSON_game && root.JSON_game.Scripts;
    if (Array.isArray(scripts))
      for (var i = 0; i < scripts.length; i++) if (scripts[i] === dive) scripts[i] = wrapped;
  }

  // Per-frame: resolve the hit while the window is open. RBDefense calls
  // applyCarrierCutBraking for every player each step, after drag.
  function resolve(p, cont, b, diver) {
    if (!(p.rbTruckUntil > 0)) return;
    // A juke, dive, hurdle or stiff arm takes over from the truck.
    var anim = Number(p.gmlanim);
    if (!humanCarrier(p, cont, b) || anim === 4 || anim === 5 || anim === 7 ||
        anim === 8 || anim === 9 || anim === 10) { p.rbTruckUntil = 0; return; }
    var dir = p.rbTruckDir || attackDir(p, cont);
    var engaged = p.gmltackling && p.gmltackling !== -4 ? root.GetWithArray(p.gmltackling)[0] : null;
    var hit = diver || (engaged && !engaged.gmloffense ? engaged : null);
    if (!hit) {
      var near = null, nd = 1e9;
      defenders().forEach(function (d) {
        // A man in the air is decided when his dive really lands (meetDiver).
        if (Number(d.gmlanim) === 5) return;
        var dist = Math.hypot(Number(d.x) - Number(p.x), Number(d.y) - Number(p.y));
        if (dist <= CONTACT_PX && dist < nd) { nd = dist; near = d; }
      });
      hit = near;
    }
    if (!hit) {
      if (now() > p.rbTruckUntil) {
        // Whiff: braced for a hit that never came.
        p.rbTruckUntil = 0;
        p.hspeed = Number(p.hspeed) * 0.5;
        p.rbTruckPoseUntil = now() + RISE_MS;
        stats.whiffs++;
      }
      return;
    }
    p.rbTruckUntil = 0;
    var ahead = (Number(hit.x) - Number(p.x)) * dir;
    var side = Math.abs(Number(hit.y) - Number(p.y));
    if (Number(hit.gmlanim) === 5) {
      if (ahead < 0 || side > HEAD_ON_Y) { stats.fails++; return; }
      hurdle(p, cont, hit);
      return;
    }
    // A second tackler arriving at the same time: free (not held by a
    // blocker) and as close to the back as the hit is.
    var crowded = defenders().some(function (d) {
      if (d === hit) return false;
      var held = d.gmltackling && d.gmltackling !== -4 && d.gmltackling != p.id;
      return !held && Math.hypot(Number(d.x) - Number(p.x), Number(d.y) - Number(p.y)) <= CROWD_PX;
    });
    if (ahead < 0) stats.failBehind++;
    else if (side > HEAD_ON_Y) stats.failSide++;
    else if (crowded) stats.failCrowd++;
    if (ahead < 0 || side > HEAD_ON_Y || crowded) {
      // Not head-on, or a second tackler: no truck, the play goes on as a
      // normal tackle attempt.
      stats.fails++;
      return;
    }
    var top = Number(p.rbTopSpeed) || speedOf(p) || 1;
    var result = judge(now() - p.rbTruckStart + lag(), side, speedOf(p) / top,
      strength(p, cont), strength(hit, cont), level(cont));
    stats.last = result;
    if (result.win) {
      if (engaged) { p.gmltackling = -4; try { root.gml_Script_s_set_anim(p, hit, 2); } catch (_) {} }
      p.gmltacklecount = 0;
      knockDown(hit, p, dir);
      p.hspeed = Number(p.hspeed) * result.keep;
      p.vspeed = Number(p.vspeed) * result.keep;
      p.rbTruckPoseUntil = now() + IMPACT_MS;
      fieldText(p, 'TRUCKED!');
      try { root.gml_Script_s_sound_tackle(p, p); root.gml_Script_s_sound_audience_catch(p, p); } catch (_) {}
      stats.wins++;
    } else {
      // A diver is brought home by the game's own dive tackle; no free
      // hurdle or stiff arm out of a lost truck.
      if (diver) { p.gmlstiff_arm = 0; p.gmljumps = 0; }
      else wrapUp(p, hit);
      fieldText(p, result.why);
      try { root.gml_Script_s_sound_tackle(p, p); } catch (_) {}
      stats.losses++;
    }
  }
  // Over a diving tackler. The pose and the untouchable moment are the
  // game's own hurdle; the jump arc is added on top of it.
  function hurdle(p, cont, diver) {
    var result = judgeHurdle(now() - p.rbTruckStart + lag(), level(cont));
    stats.last = result;
    if (result.win) {
      pose(p, null);
      p.gmljumps = 1; // the native hurdle spends it
      root.gml_Script_s_set_anim(p, diver, 8);
      diver.gmldead = now();
      diver.speed = Number(diver.speed) * 0.9;
      p.hspeed = Number(p.hspeed) * result.keep;
      p.vspeed = Number(p.vspeed) * result.keep;
      p.rbHurdleStart = now();
      fieldText(p, 'HURDLED!');
      try { root.gml_Script_s_sound_tackle(p, p); } catch (_) {}
      stats.hurdles++;
    } else {
      p.gmlstiff_arm = 0;
      p.gmljumps = 0;
      fieldText(p, result.why);
      stats.hurdleFails++;
    }
  }
  function lift(p) {
    var t = (now() - p.rbHurdleStart) / HURDLE_MS;
    if (Number(p.gmlanim) !== 8 || t >= 1) { p.gmlz = 0; p.rbHurdleStart = 0; return; }
    p.gmlz = Math.round(HURDLE_Z * Math.pow(Math.sin(Math.PI * Math.max(0, t)), 0.7)); // hangs at the top
  }
  // The native game rolls dice for an automatic hurdle. Yours is earned.
  function noFreeHurdle(p, cont, b) {
    if (on() && Number(p.gmlanim) !== 8 && Number(p.gmljumps) > 0 && humanCarrier(p, cont, b)) p.gmljumps = 0;
  }

  // run -> half -> low -> drive -> half -> run
  function animate(p) {
    var left = (p.rbTruckPoseUntil || 0) - now();
    if (p.rbTruckUntil > 0) pose(p, now() - p.rbTruckStart < RISE_MS / 2 ? 2 : 0);
    else if (left > 0 && Number(p.gmlanim) === 2) pose(p, left > RISE_MS ? 1 : 2);
    else if (p.rbTruckRun) pose(p, null);
  }
  function installStep() {
    var defense = root.RBDefense;
    if (!defense || typeof defense.applyCarrierCutBraking !== 'function' ||
        defense.applyCarrierCutBraking.rbTrucking) return false;
    var step = defense.applyCarrierCutBraking;
    var wrapped = function (p, cont, b) {
      if (p && p.rbTruckPadHold && !padDiveHeld()) p.rbTruckPadHold = false;
      if (p && p.gmloffense && b && b.gmlholder == p.id) noFreeHurdle(p, cont, b);
      // Top speed of this carry, for the momentum part of a truck.
      if (p && p.gmloffense && b && b.gmlholder == p.id) {
        var key = cont ? carryKey(p, cont) : '';
        if (p.rbTopKey !== key) { p.rbTopKey = key; p.rbTopSpeed = 0; }
        p.rbTopSpeed = Math.max(p.rbTopSpeed, speedOf(p));
      }
      if (p && p.rbTruckUntil > 0) {
        try { resolve(p, cont, b); } catch (_) { p.rbTruckUntil = 0; }
      }
      var out = step.apply(this, arguments);
      if (p && (p.rbTruckUntil > 0 || p.rbTruckRun)) {
        try { animate(p); } catch (_) {}
      }
      if (p && p.rbHurdleStart) lift(p);
      return out;
    };
    wrapped.rbTrucking = true;
    defense.applyCarrierCutBraking = wrapped;
    return true;
  }

  // A defender diving at a lowered shoulder is a truck hit too. The game
  // lands dive tackles from the diver's own check, so the owner of that
  // check (run-defense) asks here just before it runs.
  function meetDiver(d) {
    if (!d || d.gmloffense || Number(d.gmlanim) !== 5 || !on()) return;
    var b = ball(), p = null;
    try { p = b && b.gmlholder !== -4 ? root.GetWithArray(b.gmlholder)[0] : null; } catch (_) {}
    if (p) noFreeHurdle(p, controller(), b);
    // The game's own dive-contact test, so both agree on the moment.
    if (p && p.rbTruckUntil > 0 && Math.abs(Number(d.y) - Number(p.y)) < 10 &&
        root.place_meeting(p, p.x, p.y, d)) {
      try { resolve(p, controller(), b, d); } catch (_) { p.rbTruckUntil = 0; }
    }
  }

  addSprites();
  installSwipe();
  if (!installStep()) {
    var tries = 0, timer = root.setInterval(function () {
      if (installStep() || ++tries > 100) root.clearInterval(timer);
    }, 100);
  }
  root.RBC27Trucking = {on: on, stats: stats, need: NEED, judge: judge, judgeHurdle: judgeHurdle, art: art, meetDiver: meetDiver};
})(typeof window !== 'undefined' ? window : null);
