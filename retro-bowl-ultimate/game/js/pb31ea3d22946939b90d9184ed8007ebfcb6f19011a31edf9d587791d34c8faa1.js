/* RBC27 save fields: the one owner of extra values stored in a dynasty save
 * file (the compiled game's savedata INI). Files that keep something per
 * save register it here instead of wrapping the game's INI functions:
 *
 *   RBC27.saveFields.add('playoffs', {
 *     save: function (io) { io.real('rb_playoff_size', 24); },
 *     load: function (io) { size = io.real('rb_playoff_size', 12); }
 *   });
 *   io.real(key, value|default), io.string(key, value|default): section
 *   'savegame', the same INI the game is writing or reading at that moment.
 *
 *   RBC27.saveFields.filter('op_difficulty', fn)   adjust what loading a
 *   native key returns: fn(value, io) -> new value (Realism keeps its level
 *   next to op_difficulty this way). Only while a save loads.
 *
 *   loaded: function () {...}   optional: the whole save has finished loading
 *   (every list is built), for repairs that need more than one value.
 *
 *   fresh: function () {...}   optional, next to save/load: a brand-new
 *   save is starting (s_create_new_save, which this file owns). Runs before
 *   the game builds the new league, so values set here are what the new
 *   save's first write stores.
 *
 *   RBC27.saveFields.writeNow(fn)   write a value into the current save file
 *   right away, outside a game save: fn(io) with the same io as save(). For
 *   a setting changed in a menu, so it does not wait for the next autosave.
 *   Does nothing when no save file exists yet (the first save writes it).
 *
 * When: s_savegame writes the native 'year' key -> every save(); s_loadgame
 * reads 'year' -> every load(). The title screen's slot list reads 'year'
 * too (s_get_string_save_details), so loads only count inside s_loadgame,
 * which this file wraps for that reason.
 * Saves made before a field existed load its default.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27.saveFields) return;
  var RBC27 = root.RBC27, OWNER = 'dynasty/save-fields';
  var SECTION = 'savegame', TRIGGER = 'year';
  var fields = [], filters = Object.create(null), loading = 0;
  var writeReal = root.ini_write_real, readReal = root.ini_read_real;
  var writeString = root.ini_write_string, readString = root.ini_read_string;

  function add(id, def) {
    if (typeof id !== 'string' || !def) return false;
    var entry = {id: id, save: def.save, load: def.load, loaded: def.loaded, fresh: def.fresh};
    for (var i = 0; i < fields.length; i++) if (fields[i].id === id) { fields[i] = entry; return true; }
    fields.push(entry);
    return true;
  }
  function filter(key, fn) {
    if (typeof fn === 'function') (filters[key] || (filters[key] = [])).push(fn);
  }
  var saveIO = {
    real: function (key, value) { writeReal(SECTION, key, Number(value) || 0); },
    string: function (key, value) { writeString(SECTION, key, value == null ? '' : String(value)); }
  };
  var loadIO = {
    real: function (key, fallback) { return readReal(SECTION, key, fallback); },
    string: function (key, fallback) { return readString(SECTION, key, fallback); }
  };
  function run(kind) {
    fields.forEach(function (f) {
      if (typeof f[kind] !== 'function') return;
      try { f[kind](kind === 'save' ? saveIO : kind === 'load' ? loadIO : undefined); }
      catch (e) { console.warn('[RBC27 save fields] ' + f.id + ' ' + kind + ' failed', e); }
    });
  }

  if (typeof writeReal === 'function') {
    root.ini_write_real = function (section, key) {
      var result = writeReal.apply(this, arguments);
      if (section === SECTION && key === TRIGGER) run('save');
      return result;
    };
  }
  if (typeof readReal === 'function') {
    root.ini_read_real = function (section, key) {
      var value = readReal.apply(this, arguments);
      if (!loading || section !== SECTION) return value;
      if (key === TRIGGER) run('load');
      (filters[key] || []).forEach(function (fn) {
        try { var v = fn(value, loadIO); if (v !== undefined) value = v; }
        catch (e) { console.warn('[RBC27 save fields] filter ' + key + ' failed', e); }
      });
      return value;
    };
  }
  RBC27.hook('s_loadgame', OWNER, function (previous) {
    return function () {
      loading++;
      var result;
      try { result = previous.apply(this, arguments); } finally { loading--; }
      if (!loading) run('loaded');
      return result;
    };
  });

  RBC27.hook('s_create_new_save', OWNER, function (native) {
    return function () {
      run('fresh');
      return native.apply(this, arguments);
    };
  });

  function writeNow(fn) {
    var name = null;
    try { name = root.gml_Script_s_get_savename(null, null); } catch (_) {}
    if (typeof name !== 'string' || !name || typeof fn !== 'function') return false;
    try { if (typeof root.file_exists === 'function' && !root.file_exists(name)) return false; } catch (_) { return false; }
    var opened = false;
    try {
      root.ini_open(name);
      opened = true;
      if (Number(readReal(SECTION, TRIGGER, -1)) < 0) return false;   // not a dynasty save
      fn(saveIO);
      return true;
    } catch (e) {
      console.warn('[RBC27 save fields] writeNow failed', e);
      return false;
    } finally {
      if (opened) try { root.ini_close(); } catch (_) {}
    }
  }

  RBC27.saveFields = {
    add: add,
    writeNow: writeNow,
    filter: filter,
    loading: function () { return loading > 0; },
    ids: function () { return fields.map(function (f) { return f.id; }); }
  };
})(typeof window !== 'undefined' ? window : this);
