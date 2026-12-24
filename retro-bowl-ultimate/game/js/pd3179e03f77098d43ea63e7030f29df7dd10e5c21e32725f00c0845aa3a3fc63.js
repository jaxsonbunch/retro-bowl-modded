/*
 * RBC27 replays: the one owner of WHEN an instant replay plays after a snap.
 *
 * The native REPLAYS option (Options page) cycles op_replays:
 *   0 OFF      never replay; the play resolves straight away
 *   1 DYNAMIC  replay only big plays (the game sets global.replay_do)
 *   2 ALWAYS   replay every play (the shipped default)
 *
 * Two hand edits in RetroBowl.js made the game replay every play no matter
 * what the button said (left in place, see the project rules):
 *   - s_startup writes op_replays = 2 right after loading the saved options,
 *     so the player's choice was thrown away on every launch;
 *   - s_start_replay switches on a hard-coded 2 instead of op_replays.
 * This file puts the player's choice back in both places. The default stays
 * ALWAYS, so a player who never touches the button sees no change.
 *
 * Head to Head skips replays altogether (online/head2head-gameplay.js wraps
 * s_start_replay outside this file and never reaches it), so this only
 * affects offline play.
 *
 * Load BEFORE kickoff.js, punt.js and phases.js: their s_start_replay wrappers must sit outside this
 * one, so they see the same thing the native OFF / DYNAMIC switch produced.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27Replays) return;
  var RBC27 = root.RBC27, OWNER = 'gameplay/replays';
  var ALWAYS = 2;

  function options(master) {
    return master && master.gmlmap_options;
  }
  function read(master) {
    var map = options(master);
    if (map === undefined || map === null || typeof root.ds_map_find_value !== 'function') return ALWAYS;
    var v = Number(root.ds_map_find_value(map, 'op_replays'));
    return v === 0 || v === 1 || v === 2 ? v : ALWAYS;
  }
  // The player's setting (0 / 1 / 2).
  function mode() { return read(RBC27.master()); }

  // ---- Keep the saved choice through launch --------------------------------
  // s_load_options runs inside s_startup, just before the hand edit that
  // forces ALWAYS. Remember what the save file said, then put it back once
  // s_startup is done. A fresh install (no options file) keeps the default.
  // Both scripts are owned by platform/startup.js; this file uses its lists.
  var loaded = null;
  RBC27.modifiers('startup.before').add(OWNER, function () { loaded = null; });
  RBC27.modifiers('options.loaded').add(OWNER, function (_, inst) { loaded = read(inst); });
  RBC27.modifiers('startup.after').add(OWNER, function (_, inst) {
    var map = options(inst);
    if (loaded !== null && loaded !== read(inst) && map !== undefined && map !== null) {
      root.ds_map_set(map, 'op_replays', loaded);
      // Something during startup may already have written the forced
      // value to disk; write the real choice back so the next launch
      // reads it too.
      try { if (typeof root.gml_Script_s_save_options === 'function') root.gml_Script_s_save_options(inst, inst); } catch (_) {}
    }
    loaded = null;
  });

  // Native samples every fourth tick and plays only the last 80 snapshots.
  // Keep the normal sampling rate and playback timing in Performance Mode,
  // but reuse the oldest frame once that visible window is full.
  // Leave online simulation/relay and the full-quality ring untouched.
  var PERF_WINDOW = 80;
  RBC27.hook('s_record_frame', OWNER, function (native) {
    return function (ob, other) {
      if (RBC27.online() || !ob || ob.gmlmy_replay == null || ob.gmlmy_replay === -1)
        return native.apply(this, arguments);
      var list = ob.gmlmy_replay;
      if (mode() === 0) {
        if (root.ds_list_size(list) > 0) root.ds_list_clear(list);
        ob.rbReplayHead = 0;
        return;
      }
      // Choose once per object; changing Perf Mode mid-snap cannot mix
      // the native 300-slot ring with the chronological compact window.
      if (ob.rbReplayCompact == null) ob.rbReplayCompact =
        !!(root.RBC27PerfMode && root.RBC27PerfMode.on()) &&
        root.ds_list_size(list) <= PERF_WINDOW && !ob.rbReplayHead;
      if (!ob.rbReplayCompact || root.ds_list_size(list) < PERF_WINDOW)
        return native.apply(this, arguments);
      var frame = root.ds_list_find_value(list, 0);
      if (!Array.isArray(frame) || frame.length < 9) frame = new Array(9);
      frame[0]=ob.x; frame[1]=ob.y; frame[2]=ob.gmlheight;
      frame[3]=ob.sprite_index; frame[4]=ob.image_index; frame[5]=ob.image_xscale;
      frame[6]=ob.depth; frame[7]=ob.gmlhidden; frame[8]=ob.gmlrotation;
      root.ds_list_delete(list, 0);
      root.ds_list_add(list, frame);
      ob.rbReplayHead = 0;
    };
  });

  // ---- Honour the setting after a snap -------------------------------------
  // Native s_start_replay ends with switch (op_replays): 0 calls
  // s_end_replay, 1 calls it unless replay_do, 2 lets the replay run. The
  // hand edit pinned that switch to 2. Native has already done everything
  // else by the time it returns (guards, no-recording and practice exits all
  // end the replay themselves), so if a replay is still running, apply the
  // real switch here, at the same moment native did.
  RBC27.hook('s_start_replay', OWNER, function (native) {
    return function (inst, other) {
      var result = native.apply(this, arguments);
      if (RBC27.online()) return result;
      var cont = RBC27.controller();
      if (!cont || Number(cont.gmlstate) !== 3) return result; // replay already over
      var m = mode();
      if (m === 0 || (m === 1 && !(root.global && root.global.gmlreplay_do)))
        root.gml_Script_s_end_replay(inst, other);
      return result;
    };
  });

  root.RBC27Replays = {mode: mode};
})(typeof window !== 'undefined' ? window : globalThis);
