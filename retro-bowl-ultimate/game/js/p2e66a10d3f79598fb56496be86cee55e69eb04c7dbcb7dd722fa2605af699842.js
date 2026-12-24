/*
 * RBC27 startup: the one owner of the game's launch scripts, s_startup and
 * s_load_options (loading the saved Options inside s_startup).
 *
 * Other files act at launch through modifier lists instead of wrapping
 * either script (RBC27.modifiers, html5game/mod/core.js). Each callback gets
 * (undefined, inst) with inst = the game master, and runs in the order the
 * files registered:
 *   'startup.before'   s_startup is about to run
 *   'options.loaded'   s_load_options has just read the saved options
 *   'startup.after'    s_startup is done (also when it threw)
 *
 * Users today: gameplay/replays.js (keeps the saved REPLAYS choice through
 * a RetroBowl.js hand edit that forces ALWAYS at launch) and
 * career/career-core.js (turns qb_mode back on in a career save).
 *
 * Load before gameplay/replays.js.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27Startup) return;
  var RBC27 = root.RBC27, OWNER = 'platform/startup';
  var before = RBC27.modifiers('startup.before');
  var loaded = RBC27.modifiers('options.loaded');
  var after = RBC27.modifiers('startup.after');

  RBC27.hook('s_load_options', OWNER, function (native) {
    return function (inst) {
      var result = native.apply(this, arguments);
      loaded.apply(undefined, inst);
      return result;
    };
  });
  RBC27.hook('s_startup', OWNER, function (native) {
    return function (inst) {
      before.apply(undefined, inst);
      try {
        return native.apply(this, arguments);
      } finally {
        after.apply(undefined, inst);
      }
    };
  });

  root.RBC27Startup = {lists: ['startup.before', 'options.loaded', 'startup.after']};
})(typeof window !== 'undefined' ? window : null);
