/*
 * RBC27 core: the one place every mod file gets its shared answers from.
 * Loaded right after the compiled game (RetroBowl.js) and before every other
 * mod script. On its own it changes nothing: files adopt it as they are
 * cleaned up (see the cleanup plan). What it offers:
 *
 *   RBC27.controller(), RBC27.master()   the match controller / game master
 *   RBC27.ASSET                          engine object ids (one spelling)
 *   RBC27.online(), RBC27.onlineGuest(), RBC27.onlineHost()
 *                          Head to Head match running? (and which side)
 *   RBC27.bothHuman()      both teams are people (two-player exhibition or
 *                          Head to Head): no side is the CPU, so no CPU
 *                          buffs, nerfs or difficulty edges belong to a team
 *   RBC27.clamp(v, lo, hi)
 *
 *   RBC27.feature({...})   register a feature (see FEATURE FIELDS below)
 *   RBC27.on(id)           is it on right now? (settings, debug, online rule)
 *   RBC27.value(id, key)   a tuning value of a feature (shipped or debug)
 *
 *   RBC27.hook(script, owner, makeWrapper)   wrap a compiled gml_Script_*,
 *       or a method of a mod object ('RBDefense.tackleStrengthBonus').
 *       Records who wraps what, in order. A script can have ONE owner
 *       (the file responsible for that rule); a second owner is an error
 *       (RBC27.hookErrors, and tools/fingerprint.cjs fails). Other files
 *       change an owned rule through its modifiers instead of wrapping it.
 *   RBC27.layer(script, id, inner)  register a wrapper another file has just put
 *       on a script in its own way (a different rule that must run at the
 *       same engine moment, e.g. kickoff.js's out-of-bounds fix inside
 *       s_start_replay). It changes nothing at runtime; it makes the wrapper
 *       visible in RBC27.hooks() so it is not a hidden second owner.
 *       `inner` is the function the new wrapper calls.
 *   RBC27.rawWraps()   wrappers on an owned script that nobody registered
 *       (tools/fingerprint.cjs fails on any). Every wrapper of a script that
 *       has an owner goes through RBC27.hook or RBC27.layer.
 *   RBC27.modifiers(name)    a list of adjustments an owner applies, e.g.
 *       RBC27.modifiers('catch').add('wetBall', fn); owner calls .apply(v, ctx).
 *   RBC27.knobs(section, [knob, ...])   declare the debug-panel knobs a
 *       feature file reads (html5game/mod/tuning.js holds the values and
 *       draws nothing; debug-overlay.js draws whatever was declared). Call it
 *       at the top of the file, before reading the values.
 *
 * FEATURE FIELDS
 *   id        unique key, e.g. 'contestedCatches'
 *   area      'gameplay' | 'dynasty' | 'career' | 'gameday' | 'ui' | 'online' | 'platform'
 *   name      what the player or the debug panel calls it
 *   default   shipped on/off (true unless it is still being tested)
 *   online    where it runs in Head to Head:
 *               'off'  offline only (most dynasty and game-day features)
 *               'host' the host runs it for both players
 *               'both' each device runs it (input feel, visuals)
 *             Shared gameplay ('host') always uses SHIPPED values online:
 *             debug overrides and player settings on either device never
 *             change the rules of a match.
 *   setting   name of a player setting (RBC27Settings) that switches it, or null
 *   debugKey  debug knob that can switch it off for testing (defaults to id)
 *   released  false = hidden until unlocked from the debug menu (career mode);
 *             releasing a feature means setting this to true, nothing else
 *   tuning    {key: shippedValue, ...} numbers the debug panel may adjust
 */
(function (root) {
  'use strict';
  if (!root || root.RBC27) return;

  var ASSET = {MASTER: 0x62, CONTROLLER: 0x69, OFFENSE: 0x6c, DEFENSE: 0x6d};

  function first(id) {
    try {
      var list = root.GetWithArray(root.YYASSET_REF(id));
      if (Array.isArray(list)) return list[0] || null;
      for (var k in list) if (Object.prototype.hasOwnProperty.call(list, k) && list[k]) return list[k];
    } catch (_) {}
    return null;
  }
  function h2h() { return root.RBC27H2HGameplay || null; }
  function online() { var h = h2h(); return !!(h && h.active); }
  function onlineGuest() { var h = h2h(); return !!(h && h.active && !h.authority); }
  function onlineHost() { var h = h2h(); return !!(h && h.active && h.authority); }
  // The native exhibition controller setting: playerteamindex 0 or 1 is the
  // one human team, -1 is human v human (online H2H uses -1 too).
  function bothHuman() {
    var m = first(ASSET.MASTER);
    return !!(m && Number(m.gmlplayerteamindex) === -1 &&
      (online() || root.global && root.global.gmlexhibition));
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  // ---- Features ---------------------------------------------------------
  var features = Object.create(null), order = [];
  var AREAS = ['gameplay', 'dynasty', 'career', 'gameday', 'ui', 'online', 'platform'];
  var ONLINE = ['off', 'host', 'both'];

  function feature(def) {
    if (!def || typeof def.id !== 'string' || !def.id) throw new Error('[RBC27] feature needs an id');
    if (features[def.id]) {
      console.error('[RBC27] feature registered twice: ' + def.id);
      return features[def.id];
    }
    var f = {
      id: def.id,
      area: AREAS.indexOf(def.area) >= 0 ? def.area : 'gameplay',
      name: def.name || def.id,
      default: def.default !== false,
      online: ONLINE.indexOf(def.online) >= 0 ? def.online : 'off',
      setting: def.setting || null,
      debugKey: def.debugKey || def.id,
      released: def.released !== false,
      tuning: def.tuning || {}
    };
    features[f.id] = f;
    order.push(f.id);
    return f;
  }
  // Debug knobs live in RBC27Tuning (filled by the debug overlay; it only
  // holds this device's overrides while debug is enabled).
  function debugValue(key) {
    var t = root.RBC27Tuning;
    return t && Object.prototype.hasOwnProperty.call(t, key) ? t[key] : undefined;
  }
  function debugUnlocked(f) {
    return debugValue(f.debugKey) === true;
  }
  function on(id) {
    var f = features[id];
    if (!f) { console.warn('[RBC27] unknown feature: ' + id); return false; }
    if (online()) {
      if (f.online === 'off') return false;
      if (f.online === 'host') return f.released && f.default;
    }
    if (!f.released) return debugUnlocked(f);
    if (f.setting && root.RBC27Settings && !root.RBC27Settings.get(f.setting)) return false;
    var d = debugValue(f.debugKey);
    if (typeof d === 'boolean') return d;
    return f.default;
  }
  function value(id, key) {
    var f = features[id];
    if (!f || !Object.prototype.hasOwnProperty.call(f.tuning, key)) return undefined;
    if (online() && f.online === 'host') return f.tuning[key];
    var d = debugValue(key);
    return typeof d === 'number' && Number.isFinite(d) ? d : f.tuning[key];
  }

  // ---- Hooks ------------------------------------------------------------
  var hooks = Object.create(null), hookErrors = [];
  function scriptIndex(name) {
    try { return root.JSON_game.ScriptNames.indexOf(name); } catch (_) { return -1; }
  }
  // 'RBDefense.tackleStrengthBonus' names a method of a mod object;
  // anything else is a compiled script ('s_check_tackling').
  function target(script) {
    var dot = script.indexOf('.'), host = root, key;
    if (dot > 0) {
      host = root[script.slice(0, dot)];
      key = script.slice(dot + 1);
    }
    var name = dot > 0 ? script : script.indexOf('gml_Script_') === 0 ? script : 'gml_Script_' + script;
    if (dot <= 0) key = name;
    return {host: host, key: key, name: name, script: dot <= 0};
  }
  // The registry entry of a script. The first time it is seen, note whether
  // something other than the compiled function already sits there (a wrap
  // nobody registered); compiled scripts carry their own name.
  function entryFor(t, current) {
    var entry = hooks[t.name];
    if (!entry) {
      entry = hooks[t.name] = {owner: null, chain: [], live: current, rawBefore: false};
      if (t.script && current && current.name !== t.name) entry.rawBefore = true;
    } else if (entry.live !== current) entry.rawBetween = true;
    return entry;
  }
  function hook(script, owner, makeWrapper) {
    var t = target(script), host = t.host, key = t.key, name = t.name;
    var previous = host ? host[key] : undefined;
    if (typeof previous !== 'function') {
      console.warn('[RBC27] hook target missing: ' + name + ' (' + owner + ')');
      return false;
    }
    var entry = entryFor(t, previous);
    if (entry.owner && entry.owner !== owner) {
      var msg = name + ' is owned by ' + entry.owner + '; ' + owner + ' must use its modifiers';
      hookErrors.push(msg);
      console.error('[RBC27] second owner: ' + msg);
      return false;
    }
    entry.owner = owner;
    var wrapped = makeWrapper(previous);
    if (typeof wrapped !== 'function') return false;
    host[key] = wrapped;
    // Keep the engine's script table pointing at the live version, where it
    // pointed at the previous one (calls made through script_execute).
    var i = scriptIndex(name);
    try { if (i >= 0 && root.JSON_game.Scripts[i] === previous) root.JSON_game.Scripts[i] = wrapped; } catch (_) {}
    entry.chain.push(owner);
    entry.live = wrapped;
    return true;
  }
  // A wrapper that `id` installed itself, just before this call. `inner` is
  // the function that wrapper calls (what was there before it), so the
  // registry can tell whether anything unregistered slipped in between.
  function layer(script, id, inner) {
    var t = target(script), current = t.host ? t.host[t.key] : undefined;
    if (typeof current !== 'function' || current === inner) {
      console.warn('[RBC27] layer ' + id + ' on ' + t.name + ': no new wrapper there');
      return false;
    }
    var entry = entryFor(t, inner);
    entry.chain.push(id + ' (layer)');
    entry.live = current;
    return true;
  }
  function rawWraps() {
    var out = [];
    Object.keys(hooks).sort().forEach(function (name) {
      var e = hooks[name], t = target(name), live = t.host ? t.host[t.key] : undefined;
      if (!e.owner) return; // only layers so far: no owner to hide from
      if (e.rawBefore) out.push(name + ': wrapped before the registry saw it');
      if (e.rawBetween) out.push(name + ': wrapped between registered wrappers');
      if (live !== e.live) out.push(name + ': wrapped after ' + (e.chain[e.chain.length - 1] || 'its owner'));
    });
    return out;
  }

  // ---- Modifiers --------------------------------------------------------
  var modifierLists = Object.create(null);
  function modifiers(name) {
    if (modifierLists[name]) return modifierLists[name];
    var list = [];
    var api = {
      add: function (id, fn) {
        if (typeof fn !== 'function') return;
        for (var i = 0; i < list.length; i++) if (list[i].id === id) { list[i].fn = fn; return; }
        list.push({id: id, fn: fn});
      },
      apply: function (value, ctx) {
        for (var i = 0; i < list.length; i++) {
          try { var v = list[i].fn(value, ctx); if (v !== undefined) value = v; }
          catch (e) { console.warn('[RBC27] modifier ' + name + '/' + list[i].id + ' failed', e); }
        }
        return value;
      },
      ids: function () { return list.map(function (m) { return m.id; }); }
    };
    return (modifierLists[name] = api);
  }

  // Knob declarations made before html5game/mod/tuning.js loads wait here;
  // tuning.js takes them over and replaces RBC27.knobs with its own.
  var knobQueue = [];
  function knobs(section, defs) { knobQueue.push({section: section, defs: defs}); }

  root.RBC27 = {
    ASSET: ASSET,
    knobs: knobs,
    knobQueue: knobQueue,
    controller: function () { return first(ASSET.CONTROLLER); },
    master: function () { return first(ASSET.MASTER); },
    first: first,
    online: online,
    onlineGuest: onlineGuest,
    onlineHost: onlineHost,
    bothHuman: bothHuman,
    clamp: clamp,
    feature: feature,
    features: function () { return order.map(function (id) { return features[id]; }); },
    on: on,
    value: value,
    hook: hook,
    layer: layer,
    rawWraps: rawWraps,
    hooks: function () {
      var out = {};
      Object.keys(hooks).sort().forEach(function (k) { out[k] = {owner: hooks[k].owner, chain: hooks[k].chain.slice()}; });
      return out;
    },
    hookErrors: hookErrors,
    modifiers: modifiers,
    modifierLists: function () {
      var out = {};
      Object.keys(modifierLists).sort().forEach(function (k) { out[k] = modifierLists[k].ids(); });
      return out;
    }
  };
})(typeof window !== 'undefined' ? window : this);
