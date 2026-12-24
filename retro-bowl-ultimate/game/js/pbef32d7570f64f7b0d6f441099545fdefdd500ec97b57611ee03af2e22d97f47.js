/* RBC27 weather: weather in every season, about 2 weather games a year, and
 * rain you can actually see.
 *
 * The native weather object (obj_weather) was never broken, but three things
 * hid it:
 *  1. Its Create event skips year 1 entirely (and bowl weeks). Most players
 *     are in their first season, so they never saw any.
 *  2. After year 1 the odds come from each home team's rainfall/snowfall in
 *     Teams_CO.txt (rain: irandom(200) < rainfall, so rainfall 37 = 18%).
 *     While the native roll runs we scale rainfall and snowfall by 1.1 and
 *     give rainfall a floor of 30, so the league averages about 2.5 rain
 *     games in a 12-game season (plus late-season snow up north), and even
 *     the desert schools (rainfall 4-10) see a wet game or two a year. Wet
 *     schools still get the most; domes get none.
 *  3. Rain was hard to see: one small drop per frame across the whole room.
 *     We keep the original drop art and size (TFM prefers it; drawing them
 *     at 2x made them as big as players) and spawn more of them, at one of
 *     three levels (drizzle, rain, pouring) that can change each quarter.
 *     Heavier rain means a wetter tint and a few more dropped passes.
 *     Players are drawn after the tint, so they stay at full colour. Snow
 *     is native.
 *
 * Bowl and playoff weeks keep the native "always clear" rule. Exhibition keeps
 * its own weather option outdoors. Indoors there is no weather object, even
 * for exhibition or debug overrides. Online head2head-gameplay.js forces
 * clear weather there.
 *
 * Player setting WEATHER: DYNAMIC (Options page 3, on by default).
 * Debug choice `weatherForce` sets the weather for every game (clear, rain or
 * snow) so it can be tested without waiting for the roll. Forcing also turns
 * on the visible-rain drawing. Never applied online or in practice.
 */
(function (root) {
  'use strict';
  // Debug-panel knobs this file reads (values: html5game/mod/tuning.js).
  if (root && root.RBC27) {
    root.RBC27.knobs('Test tools', [
      {key: 'weatherForce', label: 'Force weather (from the next game)', min: 0, max: 3, step: 1, base: 0, names: ['by chance', 'clear', 'rain', 'snow']}
    ]);
  }
  if (!root || root.__rbc27Weather) return;
  root.__rbc27Weather = true;

  var WEATHER_SCALE = 1.1;   // league average ~2.5 rain games per season
  var RAIN_FLOOR = 30;       // ~15% per game even at the driest schools
  // Rain comes in three levels. Each game starts at a random one; at the end
  // of each quarter it may move one step up or down (more likely after
  // halftime). Rate = drops spawned per step (native 1).
  var LEVELS = ['drizzle', 'rain', 'pouring'];
  var RAIN_RATES = [2, 4, 7], RAIN_RATES_LOW = [1, 2, 4];   // Perf Mode
  var CHANGE_CHANCE_FIRST_HALF = 0.35, CHANGE_CHANCE_SECOND_HALF = 0.6;
  var LEVEL_TINT = [0.11, 0.16, 0.22];                     // wet look per level
  // Extra chance a pass is dropped, rolled once per catch, both teams, on
  // top of the native weather penalty (any weather raises the native
  // "too low to catch" line by 5%).
  var LEVEL_DROP = [0.01, 0.03, 0.06];
  var WET_TINT = 0x5a4632;   // BGR for GameMaker: a slate blue-grey
  var WET_ALPHA = 0.16;

  // Dynamic weather follows the WEATHER: DYNAMIC setting on Options page 3
  // (settings.js); the debug switch can still turn it off.
  function flag() {
    var s = root.RBC27Settings;
    return !!(s && s.on('weather'));
  }
  // 0 = roll as usual, 1 = clear, 2 = rain, 3 = snow.
  function forced() {
    var d = root.RBC27Debug, v = d && d.tuning ? Number(d.tuning.weatherForce) : 0;
    return v >= 1 && v <= 3 ? v : 0;
  }
  function online() { return root.RBC27.online(); }
  function on() { return flag() || forced() > 0; }
  function lowPower() {   // PERFORMANCE setting (html5game/mod/platform/perf-mode.js)
    var p = root.RBC27PerfMode;
    return !!(p && p.on());
  }
  function master() {
    try { return root.GetWithArray(root.YYASSET_REF(0x62))[0] || null; } catch (_) { return null; }
  }
  function weather() {
    try { return root.GetWithArray(root.YYASSET_REF(0x76))[0] || null; } catch (_) { return null; }
  }

  // Swap a native function on window and in the runtime's cached tables.
  function swap(name, make) {
    var original = root[name];
    if (typeof original !== 'function') return false;
    var replacement = make(original);
    root[name] = replacement;
    var game = root.JSON_game;
    if (game && Array.isArray(game.Scripts))
      for (var i = 0; i < game.Scripts.length; i++)
        if (game.Scripts[i] === original) game.Scripts[i] = replacement;
    if (game && Array.isArray(game.GMObjects))
      game.GMObjects.forEach(function (o) {
        if (!o) return;
        for (var k in o)
          if (Object.prototype.hasOwnProperty.call(o, k) && o[k] === original) o[k] = replacement;
      });
    return true;
  }

  // Object events: wrap whatever the object holds right now. The online
  // module also wraps obj_weather's events (it may run before or after this
  // file), so matching on the original native function is not enough.
  function patchEvent(objName, event, make) {
    var game = root.JSON_game, obj = null;
    if (game && Array.isArray(game.GMObjects))
      for (var i = 0; i < game.GMObjects.length; i++)
        if (game.GMObjects[i] && game.GMObjects[i].pName === objName) { obj = game.GMObjects[i]; break; }
    if (!obj || typeof obj[event] !== 'function') return false;
    obj[event] = make(obj[event]);
    return true;
  }

  // ---- 1 + 2: year 1 and the per-game odds.
  // The native Create reads master.year only for its "no weather" check, and
  // the home team's rainfall/snowfall only for the roll, so both are changed
  // just for the duration of that one synchronous call and put back after.
  patchEvent('obj_weather', 'CreateEvent', function (original) {
    var roll = function (inst, other) {
      var m = master();
      if (!flag() || !m || root.global.gmlexhibition || m.gmlgamepractice) return original.apply(this, arguments);
      var home = null, saved = null, year = m.gmlyear;
      try {
        var cont = root.GetWithArray(root.YYASSET_REF(0x69))[0];
        home = cont && cont.gmlteam && cont.gmlteam[1];
        if (home && root.ds_exists(home, 1)) {
          saved = {rain: root.ds_map_find_value(home, 'rainfall'), snow: root.ds_map_find_value(home, 'snowfall')};
          var r = Number(saved.rain), s = Number(saved.snow);
          if (Number.isFinite(r)) root.ds_map_set(home, 'rainfall', Math.max(RAIN_FLOOR, r * WEATHER_SCALE));
          if (Number.isFinite(s)) root.ds_map_set(home, 'snowfall', s * WEATHER_SCALE);
        }
      } catch (_) { saved = null; }
      if (Number(year) === 1) m.gmlyear = 2;
      try {
        return original.apply(this, arguments);
      } finally {
        m.gmlyear = year;
        if (saved) {
          root.ds_map_set(home, 'rainfall', saved.rain);
          root.ds_map_set(home, 'snowfall', saved.snow);
        }
      }
    };
    // The debug force runs after the roll (and after exhibition's own
    // option), so it wins over both. Snow has no wind, as in the native code.
    return function (inst) {
      var c = controller(), gameMaster = master();
      if (c && root.RBC27StadiumRoofs && !(gameMaster && gameMaster.gmlgamepractice)) {
        c.rbIndoor = !!root.RBC27StadiumRoofs.forMatch(c);
        if (c.rbIndoor) {
          // Match native closed roofs. Removing the weather object also
          // prevents later wind changes and weather penalties on catches.
          if (c.gmlfield_type <= 4) c.gmlfield_type = 4;
          inst.gmltype = inst.gmlwind = inst.gmlwind_force = inst.gmlrain_rate = 0;
          root.instance_destroy(inst);
          return;
        }
        // An outdoor stadium pick can replace a dome team's native roof.
        if (c.gmlfield_type === 3 || c.gmlfield_type === 4) c.gmlfield_type = 0;
      }
      var result = roll.apply(this, arguments);
      var f = forced();
      if (f && !online() && !(gameMaster && gameMaster.gmlgamepractice)) {
        inst.gmltype = f - 1;
        if (inst.gmltype === 2) inst.gmlwind = 0;
        console.info('[Weather] Forced ' + ['clear', 'rain', 'snow'][f - 1]);
      }
      return result;
    };
  });

  // ---- 3: visible rain.
  function controller() {
    try { return root.GetWithArray(root.YYASSET_REF(0x69))[0] || null; } catch (_) { return null; }
  }
  function setLevel(inst, level) {
    inst.rbRainLevel = level;
    inst.gmlrain_rate = (lowPower() ? RAIN_RATES_LOW : RAIN_RATES)[level];
  }
  function rainLevel() {
    var w = weather();
    return w && on() && Number(w.gmltype) === 1 && w.rbRainLevel != null ? w.rbRainLevel : -1;
  }
  patchEvent('obj_weather', 'StepNormalEvent', function (original) {
    return function (inst) {
      if (on() && Number(inst.gmltype) === 1) {
        var c = controller(), q = c ? Number(c.gmlquarter) || 1 : 1;
        if (inst.rbRainLevel == null) {
          setLevel(inst, Math.floor(Math.random() * 3));
          inst.rbRainQuarter = q;
          console.info('[Weather] Rain starts as ' + LEVELS[inst.rbRainLevel]);
        } else if (q > inst.rbRainQuarter) {
          // New quarter (or overtime): maybe one step heavier or lighter.
          inst.rbRainQuarter = q;
          var chance = q >= 3 ? CHANGE_CHANCE_SECOND_HALF : CHANGE_CHANCE_FIRST_HALF;
          if (Math.random() < chance) {
            var lvl = inst.rbRainLevel, step = lvl === 0 ? 1 : lvl === 2 ? -1 : (Math.random() < 0.5 ? -1 : 1);
            setLevel(inst, lvl + step);
            console.info('[Weather] Quarter ' + q + ': ' + LEVELS[inst.rbRainLevel]);
          }
        }
      }
      if (rainStep(inst)) return;
      return original.apply(this, arguments);
    };
  });

  // ---- slippery ball: one extra drop roll per catch, by rain level
  function wrapScript(name, make) {
    var original = root[name];
    if (typeof original !== 'function') return;
    var replacement = make(original);
    root[name] = replacement;
    var game = root.JSON_game;
    if (game && Array.isArray(game.Scripts))
      for (var i = 0; i < game.Scripts.length; i++) if (game.Scripts[i] === original) game.Scripts[i] = replacement;
  }
  // Once per pass: passing.js (html5game/mod/gameplay) counts throws.
  function throwId() { return root.RBC27Passing ? root.RBC27Passing.throwCount() : 0; }
  // Catching is owned by html5game/mod/gameplay/catching.js; the wet ball is
  // one of its 'catch.tipped' modifiers (runs after the native bobble check).
  if (root.RBC27) root.RBC27.modifiers('catch.tipped').add('wetBall', function (tipped, ctx) {
      var inst = ctx.inst, other = ctx.other;
      try {
        var lvl = rainLevel(), b = root.GetWithArray(root.global.gmlmaster_ball)[0];
        // A pass in the air reaching a receiver, once per throw.
        if (!tipped && lvl >= 0 && inst && inst.gmloffense && b && Number(b.gmlstate) === 3 && b.rbRainRoll !== throwId()) {
          b.rbRainRoll = throwId();
          if (Math.random() < LEVEL_DROP[lvl]) {
            root.gml_Script_slog(inst, other, '>>> Tipped: wet ball');
            root.gml_Script_s_sound_bounce(inst, other);
            root.gml_Script_s_drop_ball(inst, other, false);
            return true;
          }
        }
      } catch (_) {}
      return tipped;
  });

  // ---- rain without ~800 objects, same picture.
  // Natively every raindrop is its own game object (obj_raindrop): created
  // by obj_weather each step, stepped, moved, animated and drawn by the
  // engine, then destroyed after its splash. Pouring rain keeps ~840 of them
  // alive and creates 7 a step, and the engine's per-object bookkeeping is
  // most of the cost of rain (measured in the harness). Here obj_weather
  // keeps the drops in a plain list and draws them itself, on the same
  // Weather layer at the same depth, with the native rules copied exactly:
  // same spawn count per step and spawn spots across the room, same random
  // speed and landing row, same far/near drop frame, same 5 copies per drop
  // (250 and 500 room px to each side, at the positions the native step
  // stored), same splash sprite and animation speed. Drop records are
  // reused instead of thrown away. Only the draw pass trims offscreen
  // copies and, on sustained slow frames, the outer pair. Snow stays native.
  var view = {l: -Infinity, r: Infinity, t: -Infinity, b: Infinity};
  // The furthest pixel from either sprite origin is 9 room px (spr_rain
  // is 2x8 at 0,7 and spr_splash is 13x12 at 6,9). Allow for rounding.
  var CULL_MARGIN = 12;
  var RAIN = null;        // sprites and splash animation speed, read once
  var spare = [];         // reused drop records
  function rainInfo() {
    if (RAIN) return RAIN;
    var drop = 25, splash = root.YYASSET_REF(0x0100001b);
    var game = root.JSON_game;
    if (game && Array.isArray(game.GMObjects))
      game.GMObjects.forEach(function (o) { if (o && o.pName === 'obj_raindrop' && o.spriteIndex >= 0) drop = o.spriteIndex; });
    // Native splash: image_speed 4 on a sprite whose own speed is in frames
    // per second (type 0) or frames per game frame (type 1).
    var spd = Number(root.sprite_get_speed(splash)), type = Number(root.sprite_get_speed_type(splash));
    var fps = Number(root.game_get_speed(0)) || 60;
    RAIN = {drop: drop, splash: splash, frames: Number(root.sprite_get_number(splash)),
      inc: 4 * (type === 1 ? spd : spd / fps)};
    return RAIN;
  }
  function updateView() {
    view.l = view.t = -Infinity;
    view.r = view.b = Infinity;
    try {
      var cam = root.g_pBuiltIn.view_camera[0];
      var x = Number(root.camera_get_view_x(cam)), w = Number(root.camera_get_view_width(cam));
      if (Number.isFinite(x) && Number.isFinite(w) && w > 0) {
        view.l = x - CULL_MARGIN; view.r = x + w + CULL_MARGIN;
      }
      var y = Number(root.camera_get_view_y(cam)), h = Number(root.camera_get_view_height(cam));
      if (Number.isFinite(y) && Number.isFinite(h) && h > 0) {
        view.t = y - CULL_MARGIN; view.b = y + h + CULL_MARGIN;
      }
    } catch (_) {}
  }
  // One game step of rain, in the native order: obj_weather spawns, each
  // drop runs its Step (land or store its copy rows), then the engine moves
  // it by vspeed and advances the splash animation.
  function stepRain(w, spawn) {
    var R = rainInfo(), list = w.rbDrops || (w.rbDrops = []), i, d;
    if (spawn) {
      var n = root.yyGetInt32(w.gmlrain_rate), rs = w.gmlrain_speed, rw = root.g_pBuiltIn.room_width;
      for (i = 0; i < n; i++) {
        d = spare.pop() || {};
        // obj_raindrop Create, as compiled (hspeed always ends at 0).
        d.x = root.irandom(rw); d.y = 0;
        var sp = root.random_range(0.1, 1);
        d.v = root.yyftime(rs, sp + 0.5);
        d.g = 66 + 468 * sp;
        d.im = root.yyfgreater(d.g, 150) ? 2 : 1;
        d.y2 = d.y - 25; d.y3 = d.y + 50;
        d.s = false; d.i = 0;
        list.push(d);
      }
    }
    var keep = 0;
    for (i = 0; i < list.length; i++) {
      d = list[i];
      if (!d.s) {
        if (root.yyfgreater(d.y, d.g)) { d.s = true; d.v = 0; d.i = 0; }
        else { d.y2 = d.y - 25; d.y3 = d.y + 50; }
      } else if (root.yyfgreater(d.i, R.frames - 1)) { spare.push(d); continue; }
      if (d.s) d.i += R.inc; else d.y += d.v;
      list[keep++] = d;
    }
    list.length = keep;
  }
  function drawRain(w) {
    var list = w.rbDrops;
    if (!list || !list.length) return;
    var R = rainInfo(), l = view.l, r = view.r, t = view.t, b = view.b;
    // Keep simulating every drop, including its splash, so toggling this
    // during play never changes the game RNG or the weather's catch rules.
    var reduced = root.RBC27PerfMode?.reducedEffects?.();
    for (var i = 0; i < list.length; i++) {
      var d = list[i], spr = d.s ? R.splash : R.drop, img = d.s ? d.i : d.im, x = d.x;
      if (x > l && x < r && d.y > t && d.y < b) root.draw_sprite(w, spr, img, x, d.y);
      if (d.y2 > t && d.y2 < b) {
        if (x - 250 > l && x - 250 < r) root.draw_sprite(w, spr, img, x - 250, d.y2);
        if (x + 250 > l && x + 250 < r) root.draw_sprite(w, spr, img, x + 250, d.y2);
      }
      if (!reduced && d.y3 > t && d.y3 < b) {
        if (x - 500 > l && x - 500 < r) root.draw_sprite(w, spr, img, x - 500, d.y3);
        if (x + 500 > l && x + 500 < r) root.draw_sprite(w, spr, img, x + 500, d.y3);
      }
    }
  }
  // Called from obj_weather's step (below, with the rain levels).
  function rainStep(inst) {
    var rain = Number(inst.gmltype) === 1;
    if (rain || (inst.rbDrops && inst.rbDrops.length)) { try { stepRain(inst, rain); } catch (e) { inst.rbDrops = []; } }
    return rain;   // true: the native step would only spawn obj_raindrop, so skip it
  }
  (function addWeatherDraw() {
    var game = root.JSON_game, obj = null;
    if (game && Array.isArray(game.GMObjects))
      for (var i = 0; i < game.GMObjects.length; i++)
        if (game.GMObjects[i] && game.GMObjects[i].pName === 'obj_weather') { obj = game.GMObjects[i]; break; }
    if (!obj) return;
    var prior = typeof obj.DrawEvent === 'function' ? obj.DrawEvent : null;
    obj.DrawEvent = function (inst) {
      if (prior) prior.apply(this, arguments);
      try { drawRain(inst); } catch (_) {}
    };
  })();

  // Wet look: one translucent rectangle over the field, crowd and sidelines,
  // drawn at the end of the controller's draw-begin pass, before any player.
  function drawWetTint() {
    var w = weather();
    if (!w || Number(w.gmltype) !== 1) return;
    var alpha = root.draw_get_alpha();
    root.draw_set_alpha(LEVEL_TINT[Math.max(0, rainLevel())] || WET_ALPHA);
    root.draw_rectangle_colour(0, 0, 2600, 600, WET_TINT, WET_TINT, WET_TINT, WET_TINT, false);
    root.draw_set_alpha(alpha);
  }
  var fieldDraw = root.gml_Script_s_obj_controller_draw_begin;
  if (swap('gml_Script_s_obj_controller_draw_begin', function (original) {
    return function () {
      var result = original.apply(this, arguments);
      updateView();   // camera for this frame's raindrop draws
      if (on()) { try { drawWetTint(); } catch (_) {} }
      return result;
    };
  })) root.RBC27?.layer?.('s_obj_controller_draw_begin', 'gameday/weather', fieldDraw);

  root.RBC27Weather = {scale: WEATHER_SCALE, enabled: on, forced: forced,
    // The actual native weather, independent of whether dynamic rain is enabled.
    type: function () { var w = weather(), t = w ? Number(w.gmltype) : 0;
      return t === 2 ? 'snow' : t === 1 ? 'rain' : 'clear'; },
    level: function () { var l = rainLevel(); return l >= 0 ? LEVELS[l] : null; },
    setLevel: function (n) { var w = weather(); if (w && Number(w.gmltype) === 1) setLevel(w, Math.max(0, Math.min(2, n | 0))); }};
})(typeof window !== 'undefined' ? window : this);
