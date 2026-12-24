/*
 * RBC27 tuning: every knob the game reads, its shipped value, and this
 * device's debug overrides. Moved out of debug-overlay.js (Dec 2026 cleanup)
 * so the debug panel only shows and edits values; it no longer owns them.
 *
 *   root.RBC27Tuning           key -> current value (shipped, or this
 *                              device's override while debug is on)
 *   root.RBC27Knobs.knob(key)  the value a feature should use right now:
 *                              online values for ONLINE_NATIVE keys, and
 *                              your-defender boosts scaled by difficulty
 *   root.RBC27Knobs.knobs / .sections   the table the debug panel draws,
 *                              filled by each feature file's RBC27.knobs()
 *   root.RBC27Knobs.debug      debug on for this device (?debug=1 or the
 *                              7-tap credits toggle in debug-overlay.js)
 *
 * Loaded right before debug-overlay.js, where these values were created
 * before, so every feature sees RBC27Tuning at the same moment as before.
 */
(function (root) {
  'use strict';
  if (!root || root.RBC27Knobs) return;
  var defense = root.RBDefense;

  var STORE_FLAG = 'rbc27-debug';
  var STORE_TUNING = 'rbc27-debug-tuning';
  // One-time reset: every device that had debug switched on before this
  // value existed (players who found the old corner-tap toggle) loads with
  // it off once. Saved knob values are kept, so re-enabling from the credits
  // page brings a tester's setup back. Bump the value to reset everyone again.
  var STORE_RESET = 'rbc27-debug-reset';
  var RESET_VERSION = '1';
  try {
    if (root.localStorage.getItem(STORE_RESET) !== RESET_VERSION) {
      root.localStorage.removeItem(STORE_FLAG);
      root.localStorage.setItem(STORE_RESET, RESET_VERSION);
    }
  } catch (_) {}
  var query = String(root.location && root.location.search || '');
  var requestOn = /[?&]debug=1(?:&|$)/.test(query);
  var requestOff = /[?&]debug=0(?:&|$)/.test(query);
  try {
    if (requestOn && !requestOff) root.localStorage.setItem(STORE_FLAG, '1');
    if (requestOff) root.localStorage.removeItem(STORE_FLAG);
  } catch (_) {}
  // Consume the explicit URL switch so a later reload cannot undo the
  // credits toggle or reopen a panel the tester deliberately closed.
  if (requestOn || requestOff) try {
    var url = new URL(root.location.href);
    url.searchParams.delete('debug');
    root.history.replaceState(root.history.state, '', url.href);
  } catch (_) {}
  var enabled = false;
  try { enabled = root.localStorage.getItem(STORE_FLAG) === '1'; } catch (_) {}

  function onlineMatch() { return root.RBC27.online() ? root.RBC27H2HGameplay : null; }
  function controller() {
    try { var a = root.GetWithArray(root.YYASSET_REF(0x69)); return a && a[0]; } catch (_) { return undefined; }
  }
  // Difficulty level for the scaled your-defender boosts (online = 4).
  function ballSkillLevel(cont) { return root.RBC27Difficulty.defender(cont); } // online = 4

  // ---- Tuning. Each feature file declares the knobs it reads with
  // RBC27.knobs(section, [...]) (html5game/mod/core.js): `base` / `on` is
  // what ships; 1 / off is the native game. Optional per knob:
  //   online   the value used in Head to Head (see below)
  //   scaled   the native value; offline, Easy/Medium/Hard get a share of
  //            the gap between it and the knob (see MODE_SHARE below)
  //   plain    the panel shows the number itself, not as a multiplier (x)
  //   fixed    a shipped tuning number that is no longer tested: it still
  //            goes through knob() (online and difficulty-scaled values
  //            work the same) but the panel hides it and saved debug
  //            overrides are ignored
  // Multipliers apply when players spawn or when a defender is selected, so
  // changes take effect from the next snap. Toggles that ship off are tagged
  // TEST in the panel. Features that shipped and proved stable have no
  // off-switch here (retired Dec 2026; second round Dec 7; third round Dec 15).
  var knobs = [], byKey = {};
  // Panel sections, in this order; a section not listed here (a new one)
  // goes after these. Knobs show in the order their files declare them.
  // Only new features and numbers still being tuned show; everything that
  // shipped and proved stable is a fixed knob (third round Dec 15).
  var SECTION_ORDER = ['Test tools', 'New features (test)', 'CPU brain', 'Realism',
    'Recruiting + portal', 'Coach jobs + security', 'Render', 'Career (test)'];
  var KNOB_SECTIONS = SECTION_ORDER.map(function (name) { return {name: name, keys: []}; });
  function baseValue(k) { return k.toggle ? !!k.on : k.base == null ? 1 : k.base; }
  var tuning = {};
  // Saved overrides only count while the overlay is on, so turning debug
  // off always returns a device to the shipped values.
  var saved = {};
  if (enabled) try { saved = JSON.parse(root.localStorage.getItem(STORE_TUNING) || '{}') || {}; } catch (_) {}
  function addKnobs(section, defs) {
    var sec = null;
    for (var i = 0; i < KNOB_SECTIONS.length; i++) if (KNOB_SECTIONS[i].name === section) sec = KNOB_SECTIONS[i];
    if (!sec) KNOB_SECTIONS.push(sec = {name: section, keys: []});
    (defs || []).forEach(function (k) {
      if (!k || !k.key || byKey[k.key]) return; // first declaration wins
      byKey[k.key] = k;
      tuning[k.key] = baseValue(k);
      if (k.fixed) return;
      knobs.push(k); sec.keys.push(k.key);
      if (!enabled) return;
      if (k.toggle) { if (typeof saved[k.key] === 'boolean') tuning[k.key] = saved[k.key]; return; }
      var v = Number(saved[k.key]);
      if (Number.isFinite(v) && v >= k.min && v <= k.max) tuning[k.key] = v;
    });
  }
  if (root.RBC27) {
    (root.RBC27.knobQueue || []).forEach(function (q) { addKnobs(q.section, q.defs); });
    root.RBC27.knobQueue.length = 0;
    root.RBC27.knobs = addKnobs;
  }
  // Online head-to-head. The host simulates both defenses with its own
  // values, so speed, tackling, burst and ball skills are the same for both
  // players, at the full (Heisman) values: online is locked to Medium
  // internally, and both sides are human. Touch feel and the double-tap
  // dive are read by the online input relay on each player's own device
  // (html5game/mod/online/head2head-gameplay.js, via RBC27DefenseTuning), so the offline
  // touch hooks stand down. Stiff arms are CPU-only.
  // (each knob's `online` value)
  // Difficulty. Your-defender boosts are tuned on Heisman. Easy, Medium and
  // Hard get a share of each boost (the gap between the native value and
  // the slider), so lower modes do not end up easier than the native game:
  // their CPU offense is already slower (x0.75 Easy, x1 Medium, x1.25 Hard,
  // x1.28 Heisman in gameplay-ratings.js) while your defender's speed is
  // the same on every mode. On/off features (dive, coverage calls, ball
  // skills) stay on everywhere; ball skills and the blitz read have their
  // own difficulty tables below.
  var MODE_SHARE = [0, 0, 1 / 3, 2 / 3, 1]; // by difficulty 1-4
  // (each knob's `scaled` value)
  // Shipped values for the feature files (trucking, run defense, save slots,
  // stadium picker...), with this device's saved overrides while debug is on.
  root.RBC27Tuning = tuning;
  function knob(key) {
    var online = onlineMatch(), k = byKey[key];
    if (online && k && 'online' in k) return k.online;
    var v = tuning[key];
    if (!online && k && 'scaled' in k) {
      var n = k.scaled;
      v = n + (v - n) * MODE_SHARE[ballSkillLevel(controller())];
    }
    return v;
  }
  function saveTuning() {
    try { root.localStorage.setItem(STORE_TUNING, JSON.stringify(tuning)); } catch (_) {}
  }

  root.RBC27Knobs = {
    knobs: knobs, sections: KNOB_SECTIONS, tuning: tuning, baseValue: baseValue, add: addKnobs,
    knob: knob, save: saveTuning, debug: enabled, openRequested: requestOn && !requestOff, STORE_FLAG: STORE_FLAG,
    STORE_TUNING: STORE_TUNING
  };
})(typeof window !== 'undefined' ? window : null);
