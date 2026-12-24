/* RBC27 trucking: a power move for YOUR ball carrier.
 *
 * Control: the forward swipe (keyboard: the key toward the goal; gamepad:
 * the dive button, A on web, or a right-stick flick toward the goal) is
 * still a dive, unless a defender is right in front of
 * the carrier. Then it is a truck: the back lowers his shoulder for
 * WINDOW_MS. The first defender he meets in that window decides it:
 *  - win:  the defender is knocked down (native anim 4, pushed aside) and the
 *          back keeps running at KEEP of his speed;
 *  - lose: the back is wrapped up and goes down;
 *  - whiff (nobody met in the window): he stumbles and loses a step.
 * Only head-on hits count. A tackler from the side or behind, or a second
 * defender close to the hit, means the truck fails (a normal tackle).
 * One truck per carry, two for a back with strength 8+.
 *
 * Win chance = BASE by difficulty + 0.05 x (back strength - tackler
 * strength), clamped 10-85%. Strength is the 1-10 roster attribute (team
 * rating when a player has no roster entry).
 *
 * Offline only. Shipped; its debug switch was retired Dec 7.
 */
(function (root) {
  'use strict';
  if (!root || root.__rbc27Trucking) return;
  root.__rbc27Trucking = true;

  var BASE = [0.55, 0.65, 0.55, 0.40, 0.30]; // index = difficulty 1-4
  var WINDOW_MS = 330;
  var KEEP = 0.6;          // speed kept after a successful truck
  var FRONT_PX = 30;       // "right in front": how far ahead a defender may be
  var HEAD_ON_Y = 14;      // and how far to the side
  var CONTACT_PX = 15;     // a defender this close counts as the hit
  var CROWD_PX = 24;       // a second free defender this close to the back spoils it
  var stats = {chanceSum: 0, started: 0, wins: 0, losses: 0, whiffs: 0, fails: 0, failBehind: 0, failSide: 0, failCrowd: 0, dives: 0};

  function overrides() {
    var o = root.__rbOverrides;            // headless measurement only
    return o && typeof o === 'object' ? o : null;
  }
  function on() {
    var o = overrides();
    if (o && typeof o.trucking === 'boolean') return o.trucking;
    return true;
  }
  function online() { return root.RBC27.online(); }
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
  function winChance(carrier, tackler, cont) {
    var o = overrides(), base = (o && o.truckBase) || BASE;
    var c = Number(base[level(cont)]) + 0.05 * (strength(carrier, cont) - strength(tackler, cont));
    return Math.max(0.10, Math.min(0.85, c));
  }
  // Your carrier, on a live scrimmage play.
  function humanCarrier(p, cont, b) {
    if (!p || !p.gmloffense || p.gmldead || !cont || !b) return false;
    if (Number(cont.gmlstate) !== 2 || Number(cont.gmlkicking) !== 0) return false;
    if (Number(cont.gmlpossession) !== Number(cont.gmlhuman_team)) return false;
    if (Number(b.gmlstate) !== 5 || b.gmlis_dead || b.gmlholder != p.id) return false;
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
      if (on() && !online() && p && p.gmloffense) {
        var cont = controller(), b = ball();
        if (humanCarrier(p, cont, b)) {
          var dir = attackDir(p, cont), key = carryKey(p, cont);
          if (p.rbTruckKey !== key) { p.rbTruckKey = key; p.rbTrucksUsed = 0; p.rbTruckUntil = 0; p.rbTruckPadHold = false; }
          var held = padDiveHeld();
          if (!held) p.rbTruckPadHold = false;
          if (held && p.rbTruckPadHold) return; // same press that started the truck
          if (p.rbTrucksUsed < trucksAllowed(p, cont) && !(p.rbTruckUntil > now()) &&
              frontDefender(p, dir)) {
            p.rbTrucksUsed++;
            p.rbTruckUntil = now() + WINDOW_MS;
            p.rbTruckDir = dir;
            p.rbTruckPadHold = held;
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
  function resolve(p, cont, b) {
    if (!(p.rbTruckUntil > 0)) return;
    if (!humanCarrier(p, cont, b)) { p.rbTruckUntil = 0; return; }
    var dir = p.rbTruckDir || attackDir(p, cont);
    var engaged = p.gmltackling && p.gmltackling !== -4 ? root.GetWithArray(p.gmltackling)[0] : null;
    var hit = engaged && !engaged.gmloffense ? engaged : null;
    if (!hit) {
      var near = null, nd = 1e9;
      defenders().forEach(function (d) {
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
        stats.whiffs++;
      }
      return;
    }
    p.rbTruckUntil = 0;
    var ahead = (Number(hit.x) - Number(p.x)) * dir;
    var side = Math.abs(Number(hit.y) - Number(p.y));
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
    var chance = winChance(p, hit, cont);
    stats.chanceSum += chance;
    if (Math.random() < chance) {
      if (engaged) { p.gmltackling = -4; try { root.gml_Script_s_set_anim(p, hit, 2); } catch (_) {} }
      p.gmltacklecount = 0;
      knockDown(hit, p, dir);
      p.hspeed = Number(p.hspeed) * KEEP;
      p.vspeed = Number(p.vspeed) * KEEP;
      fieldText(p, 'TRUCKED!');
      try { root.gml_Script_s_sound_tackle(p, p); root.gml_Script_s_sound_audience_catch(p, p); } catch (_) {}
      stats.wins++;
    } else {
      wrapUp(p, hit);
      try { root.gml_Script_s_sound_tackle(p, p); } catch (_) {}
      stats.losses++;
    }
  }
  function installStep() {
    var defense = root.RBDefense;
    if (!defense || typeof defense.applyCarrierCutBraking !== 'function' ||
        defense.applyCarrierCutBraking.rbTrucking) return false;
    var step = defense.applyCarrierCutBraking;
    var wrapped = function (p, cont, b) {
      if (p && p.rbTruckPadHold && !padDiveHeld()) p.rbTruckPadHold = false;
      if (p && p.rbTruckUntil > 0) {
        try { resolve(p, cont, b); } catch (_) { p.rbTruckUntil = 0; }
      }
      return step.apply(this, arguments);
    };
    wrapped.rbTrucking = true;
    defense.applyCarrierCutBraking = wrapped;
    return true;
  }

  installSwipe();
  if (!installStep()) {
    var tries = 0, timer = root.setInterval(function () {
      if (installStep() || ++tries > 100) root.clearInterval(timer);
    }, 100);
  }
  root.RBC27Trucking = {on: on, stats: stats, base: BASE};
})(typeof window !== 'undefined' ? window : null);
