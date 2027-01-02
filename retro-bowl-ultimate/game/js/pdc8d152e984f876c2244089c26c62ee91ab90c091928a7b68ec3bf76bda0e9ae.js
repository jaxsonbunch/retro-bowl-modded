/*
 * RBC27 player settings and the third Options page (GAME DAY).
 *
 * Options pages after this file:
 *   1 OPTIONS   the stock game's settings, laid out by the room as before
 *               (which buttons show depends on platform and controller),
 *               plus CREDITS and MAIN MENU (one tap back to the
 *               home screen). WEATHER moves to page 3.
 *   2 GAMEPLAY  who plays what (punt return, punt, defense, user offense)
 *               and passing style (html5game/mod/gameplay/phases.js), plus
 *               AUTO RECRUIT while the recruiting revamp is on (made here;
 *               dynasty/recruiting/recruit-bridge.js reads it), and DRAG
 *               TO RUN (drag to steer the ball carrier; gameplay/offense-touch.js),
 *               and PLAYOFF (dynasty playoff size; dynasty/playoff-format.js,
 *               behind its debug toggle for now).
 *   3 GAME DAY  how a match looks and sounds: WEATHER (dynamic, classic,
 *               off), LIGHTING, STADIUM PULSE, TEAM COLORS, SCOREBUG,
 *               SCOREBUG SIZE, PERFORMANCE and DYNAMIC CROWD.
 *
 * Owns btn_click_OptionsMatchLength, btn_click_OptionsMatchLength_Exh
 * and s_update_options_exh. Career shares the same cycle. Online games
 * take their quarter length from the host's confirmed lobby settings.
 *
 * Why page 1 keeps its layout: its buttons are placed by the compiled room and
 * shown or hidden per platform (Scanlines on phones, controller buttons when
 * a pad is connected). Moving them around would have to be re-checked on
 * every device. The two mod pages are ours, so the regrouping happens there.
 *
 * Why WEATHER moves: dynamic weather only works on top of the native weather
 * switch (no native weather, no rain to make dynamic). Two buttons for one
 * thing would let a player see "DYNAMIC WEATHER ON" with weather off, so the
 * native button becomes one three-way switch on the GAME DAY page.
 *
 * Saving: the new settings live in the game's options map (the same place as
 * op_weather and the rb_phase_* toggles) and are written with
 * s_save_options, so they persist like every other option. A copy is kept in
 * localStorage only so a setting can be read before the options map exists.
 * A setting that was never saved is ON, except AUTO RECRUIT and DRAG TO RUN. (rb_set_realism is the old GAMEPLAY
 * page switch; REALISM is now in the Difficulty picker, and difficulty.js
 * reads this key once, for saves made before that.)
 *
 * Per save: AUTO RECRUIT and TEAM COLORS belong to the dynasty you are
 * playing, so they are also kept in the save file (dynasty/save-fields.js,
 * same key names in the save's own section). Loading a save takes its value;
 * a save made before this, or a new dynasty, uses the device value. A change
 * goes into the loaded save at once and becomes the device value too, so the
 * next new dynasty starts with your latest choice.
 *
 * Three-way settings (SCOREBUG SIZE: SMALL / MEDIUM / LARGE) are stored the
 * same way as a number, 0..2, and read with RBC27Settings.level(name). A
 * player who never touched one gets the middle choice, which is the size
 * the game always had.
 *
 * RBC27Settings.on(name, debugKey) is what the feature files call. The
 * player setting decides; a debugKey lets the debug panel also turn a
 * feature off while it is tested. The shipped game-day features (weather,
 * lighting and its noon/light extras, Pulse, team colors, dynamic crowd) follow the player
 * setting only; their debug switches were retired (Dec 2026).
 */
(function (root) {
  "use strict";
  if (!root || root.RBC27Settings) return;

  var MASTER = 0x62;
  var STORE = "rbc27-settings";
  function playerCareer() { return !!root.RBC27Career?.signedPlayer?.(master()); }
  var franchiseOptions = null; // Scoped to entry from a franchise hub.
  // name -> options map key, and the value a player who never touched it gets.
  var KEYS = {
    announcers: "rb_set_announcers",
    weather: "rb_set_dyn_weather",
    lighting: "rb_set_lighting",
    pulse: "rb_set_pulse",
    teamColors: "rb_set_team_colors",
    realism: "rb_set_realism",
    autoRecruit: "rb_set_auto_recruit",
    touchStick: "rb_set_touch_stick",
    dynamicCrowd: "rb_set_dynamic_crowd",
    commentary: "rb_set_commentary",
    fightSongs: "rb_set_fight_songs"
  };
  // realism: legacy, read only (see the header). autoRecruit starts off so
  // recruiting stays yours until you hand it over.
  var DEFAULTS = {announcers: true, weather: true, lighting: true, pulse: true, teamColors: true, realism: false, autoRecruit: false, touchStick: false, dynamicCrowd: true, commentary: true, fightSongs: true};
  // Settings that follow the save file (see the header).
  var PER_SAVE = ["autoRecruit", "teamColors"];

  function master() {
    try { return root.GetWithArray(root.YYASSET_REF(MASTER))[0] || null; } catch (_) { return null; }
  }
  function optionsMap() {
    var m = master(), map = m && m.gmlmap_options;
    return map === undefined || map === null || map === -1 ? null : map;
  }
  // The clock and save files store minutes minus two. Skip four minutes.
  var MATCH_LENGTHS = Object.freeze([-1, 0, 1, 3]);
  function nextMatchLength(value) {
    return MATCH_LENGTHS[(MATCH_LENGTHS.indexOf(Number(value)) + 1) % MATCH_LENGTHS.length];
  }
  if (root.RBC27?.hook) {
    root.RBC27.hook("btn_click_OptionsMatchLength", "menus/settings", function () {
      return function (button) {
        var m = master();
        if (!m || root.RBC27.online()) return;
        m.gmlop_matchlength = nextMatchLength(m.gmlop_matchlength);
        root.gml_Script_s_update_options(m, button);
      };
    });
    root.RBC27.hook("btn_click_OptionsMatchLength_Exh", "menus/settings", function () {
      return function (button) {
        var m = master(), map = optionsMap();
        if (map == null || root.RBC27.online()) return;
        var current = root.ds_map_find_value(map, "exh_op_matchlength");
        root.ds_map_set(map, "exh_op_matchlength", nextMatchLength(current));
        root.gml_Script_s_update_options_exh(m, button);
      };
    });
    root.RBC27.hook("s_update_options_exh", "menus/settings", function (native) {
      return function () {
        var result = native.apply(this, arguments);
        var map = optionsMap(), button = inst(100809);
        if (button && map != null && Number(root.ds_map_find_value(map, "exh_op_matchlength")) === 3)
          button.gmltext = "5 Mins";
        return result;
      };
    });
  }
  function stored() {
    try { return JSON.parse(root.localStorage.getItem(STORE) || "{}") || {}; } catch (_) { return {}; }
  }
  function perSave(name) { return PER_SAVE.indexOf(name) !== -1; }
  // Values read from the loaded save (master.rbSaveSettings); missing = use the device value.
  function saveValue(name) {
    var m = master(), v = m && m.rbSaveSettings && m.rbSaveSettings[name];
    return typeof v === "boolean" ? v : null;
  }
  function get(name) {
    var key = KEYS[name];
    if (!key) return false;
    if (name === "teamColors") {
      if (franchiseOptions) return franchiseOptions.teamColors;
      var proColors = root.RBC27Franchise?.menuColors?.();
      if (typeof proColors === "boolean") return proColors;
    }
    if (perSave(name) && saveValue(name) !== null) return saveValue(name);
    return deviceGet(name);
  }
  function deviceGet(name) {
    var key = KEYS[name];
    var map = optionsMap();
    try {
      if (map != null && root.ds_map_exists(map, key)) return Number(root.ds_map_find_value(map, key)) !== 0;
    } catch (_) {}
    var s = stored();
    return typeof s[name] === "boolean" ? s[name] : DEFAULTS[name];
  }
  function set(name, value, other) {
    var key = KEYS[name];
    if (!key) return;
    // A franchise has a separate verified save, not the native college INI.
    if (franchiseOptions && perSave(name)) {
      if (name === "teamColors") franchiseOptions.teamColors = !!value;
      return;
    }
    if (perSave(name)) {
      var sm = master();
      if (sm) (sm.rbSaveSettings || (sm.rbSaveSettings = {}))[name] = !!value;
      if (RBC27Save()) RBC27Save().writeNow(function (io) { io.real(key, value ? 1 : 0); });
    }
    var s = stored();
    s[name] = !!value;
    try { root.localStorage.setItem(STORE, JSON.stringify(s)); } catch (_) {}
    var m = master(), map = optionsMap();
    if (map == null) return;
    try {
      root.ds_map_set(map, key, value ? 1 : 0);
      if (typeof root.gml_Script_s_save_options === "function") root.gml_Script_s_save_options(m, other || m);
    } catch (err) { console.warn("[RBC27 Settings] save failed", name, err); }
  }
  // Multi-choice settings: name -> options map key, choice labels, default.
  // scorebugSize: html5game/scorebug.js scales the broadcast scorebug by it.
  var LEVELS = {
    scorebugSize: {key: "rb_set_scorebug_size", labels: ["SMALL", "MEDIUM", "LARGE"], def: 1}
  };
  function level(name) {
    var spec = LEVELS[name];
    if (!spec) return 0;
    var v = null, map = optionsMap();
    try { if (map != null && root.ds_map_exists(map, spec.key)) v = Number(root.ds_map_find_value(map, spec.key)); } catch (_) {}
    if (v === null || !isFinite(v)) { var s = stored(); v = typeof s[name] === "number" ? s[name] : spec.def; }
    v = Math.round(v);
    return v >= 0 && v < spec.labels.length ? v : spec.def;
  }
  function setLevel(name, value, other) {
    var spec = LEVELS[name];
    if (!spec) return;
    value = ((Math.round(value) % spec.labels.length) + spec.labels.length) % spec.labels.length;
    var s = stored();
    s[name] = value;
    try { root.localStorage.setItem(STORE, JSON.stringify(s)); } catch (_) {}
    var m = master(), map = optionsMap();
    if (map == null) return;
    try {
      root.ds_map_set(map, spec.key, value);
      if (typeof root.gml_Script_s_save_options === "function") root.gml_Script_s_save_options(m, other || m);
    } catch (err) { console.warn("[RBC27 Settings] save failed", name, err); }
  }
  function levelLabel(name) { var spec = LEVELS[name]; return spec ? spec.labels[level(name)] : ""; }

  function debugAllows(debugKey) {
    var d = root.RBC27Debug;
    if (!debugKey || !d || !d.tuning || typeof d.tuning[debugKey] !== "boolean") return true;
    return d.tuning[debugKey];
  }
  function on(name, debugKey) { return get(name) && debugAllows(debugKey); }

  // Open the actual native Options room. Temporarily lend it the slot's
  // match settings and restore the exhibition host's values on departure.
  function restoreFranchise(ctx) {
    var d = root.RBC27Difficulty;
    if (d.realismOn() !== ctx.previous.realism) d.toggleRealism();
    d.set(ctx.previous.difficulty);
    ctx.master.gmlop_matchlength = ctx.previous.matchLength;
    ctx.master.gmlco_mode = ctx.previous.coMode;
    if (ctx.exitButton && ctx.exitButton.gmlonClickAction === ctx.back)
      ctx.exitButton.gmlonClickAction = ctx.exitAction;
    if (ctx.scoreButton && ctx.scoreButton.gmlonClickAction === ctx.cycleScorebug)
      ctx.scoreButton.gmlonClickAction = ctx.scoreAction;
  }
  function openFranchise(state, done) {
    var m = master(), d = root.RBC27Difficulty;
    var index = root.JSON_game?.GMRooms?.findIndex(function (room) { return room?.pName === "rm_options"; });
    if (franchiseOptions || !m || !d || !Number.isInteger(index) || index < 0 || root.RBC27?.online())
      throw Error("Options unavailable");
    var ctx = {master: m, done: done, teamColors: state.teamColors !== false,
      scorebug: state.scorebug === "original" ? "original" : "rbc27",
      previous: {difficulty: d.setting(), realism: d.realismOn(), matchLength: m.gmlop_matchlength, coMode: m.gmlco_mode},
      back: function () { leaveFranchise(false); },
      cycleScorebug: function () { ctx.scorebug = ctx.scorebug === "original" ? "rbc27" : "original"; }};
    franchiseOptions = ctx;
    try {
      m.gmlco_mode = 1; // The native three-page options controller requires this.
      if (d.realismOn() !== !!state.realism) d.toggleRealism();
      d.set(state.difficulty);
      m.gmlop_matchlength = state.matchLength ?? 0;
      root.room_goto(root.YYASSET_REF(0x03000000 + index));
    } catch (err) {
      franchiseOptions = null;
      restoreFranchise(ctx);
      throw err;
    }
  }
  function leaveFranchise(toMenu) {
    var ctx = franchiseOptions, d = root.RBC27Difficulty;
    if (!ctx) return;
    var values = {difficulty: d.setting(), realism: d.realismOn(),
      matchLength: Number(ctx.master.gmlop_matchlength), teamColors: ctx.teamColors, scorebug: ctx.scorebug};
    // Save only device-wide options here; the franchise controller commits
    // the slot-specific values using its verified save path.
    try { root.gml_Script_s_save_options?.(ctx.master, ctx.master); }
    catch (err) { console.warn("[RBC27 Settings] save failed", err); }
    franchiseOptions = null;
    restoreFranchise(ctx);
    ctx.done(values, toMenu);
  }
  root.RBC27Settings = {get: get, set: set, on: on, level: level, setLevel: setLevel,
    matchLengths: MATCH_LENGTHS, nextMatchLength: nextMatchLength,
    openFranchise: openFranchise, franchiseOpen: function () { return !!franchiseOptions; }};

  // Per-save values ride along with every game save and are read back when a
  // save loads (dynasty/save-fields.js runs these at the right moment).
  function RBC27Save() { return root.RBC27 && root.RBC27.saveFields; }
  if (RBC27Save()) RBC27Save().add("settings", {
    save: function (io) {
      PER_SAVE.forEach(function (name) { io.real(KEYS[name], get(name) ? 1 : 0); });
    },
    load: function (io) {
      var m = master(), vals = {};
      PER_SAVE.forEach(function (name) {
        var v = Number(io.real(KEYS[name], -1));
        if (v === 0 || v === 1) vals[name] = v === 1;
      });
      if (m) m.rbSaveSettings = vals;
    }
  });

  // ------------------------------------------------------------ page 3
  var BUTTON_OBJ = 40;   // stock options button (same as the room's own)
  var LABEL_OBJ = 73;    // stock options label
  var MENU_OBJ = 0x14;   // stock text button, same as CREDITS (credits.js)
  var INFO_OBJ = 53;     // stock (i) button, same as the one under DIFFICULTY
  var TITLE_ID = 100290; // lives as long as the room does
  var WEATHER_BTN = 100295, WEATHER_LABEL = 100313;
  var KICK_BTN = 100316, KICK_LABEL = 100315;
  var SCORE_BTN = 100305, SCORE_LABEL = 100314;
  var DIFF_BTN = 100303; // Difficulty (page 1; phases.js borrows it as DEFENSE on page 2)
  var VERSION_ID = 100294, VERSION_X = 434;
  var MENU_LOWEST_Y = 176; // below this it would run into the scrolling credits
  var PAGE = 2;          // rb_options_page is 0-based
  // Room pixels (480 x 270). Label sits right-aligned just left of its button,
  // the same as the native rows.
  var LEFT_X = 150, RIGHT_X = 372, ROW_Y = [56, 96, 136, 176], DAY_Y = [48, 80, 112, 144, 176];

  function inst(id) {
    try { return root.yyInst(null, null, id) || null; } catch (_) { return null; }
  }
  function place(btn, label, x, y, text, name) {
    if (btn) { btn.x = x; btn.y = y; btn.visible = true; btn.gmlactive = true; if (text != null) btn.gmltext = text; }
    if (label) {
      label.x = x - 2; label.y = y + 16; label.visible = true;
      label.gmldraw_box = false; label.gmlhalign = 2;
      if (name != null) label.gmltext = name;
    }
  }
  function hide(o) {
    if (!o) return;
    o.visible = false;
    if (o.gmlactive !== undefined) o.gmlactive = false;
    o.gmlclicked = false;
  }
  function make(holder, slot, obj) {
    if (holder[slot]) return holder[slot];
    var id = root.instance_create_layer(0, 0, "Instances", root.YYASSET_REF(obj));
    var o = root.yyInst(holder, null, id);
    if (o && obj === LABEL_OBJ) { o.gmldraw_box = false; o.gmlhalign = 2; o.gmltext = ""; }
    if (o && obj === INFO_OBJ) o.gmlflash = false;
    holder[slot] = o;
    return o;
  }

  // Same spots as the room's DIFFICULTY row: label raised half a line,
  // (i) under its right end. Tapping it opens the native message box with
  // the LanguageUS.txt text named by msg.
  function infoUnder(label, info, x, y, msg) {
    if (!label || !info) return;
    label.y = y + 8;
    // The stock label wraps at its sprite width; widen it so the name
    // stays on one line above the (i), like DIFFICULTY.
    label.image_xscale = 2;
    info.x = x - 20; info.y = y + 16; info.visible = true; info.gmlactive = true;
    info.gmlinfo_msg = msg;
  }

  // Weather: op_weather is the native switch, the dynamic setting rides on it.
  function weatherState() {
    var map = optionsMap();
    var native = true;
    try { if (map != null) native = !!root.yyGetBool(root.ds_map_find_value(map, "op_weather")); } catch (_) {}
    if (!native) return 0;
    return get("weather") ? 2 : 1;
  }
  function cycleWeather(_inst, other) {
    var m = master(), map = optionsMap();
    if (!m || map == null) return;
    var state = weatherState(); // DYNAMIC -> CLASSIC -> OFF -> DYNAMIC
    if (Number(root.ds_map_find_value(map, "fullversion")) !== 1) {
      // Native trial lock: let the stock handler show its message.
      try { root.gml_Script_btn_click_OptionsWeather(_inst, other); } catch (_) {}
      return;
    }
    if (state === 2) set("weather", false, other);
    else if (state === 1) { root.ds_map_set(map, "op_weather", 0); }
    else { root.ds_map_set(map, "op_weather", 1); set("weather", true, other); }
    try { root.gml_Script_s_update_options(m, other || m); } catch (_) {}
    try { root.gml_Script_s_save_options(m, other || m); } catch (_) {}
  }

  function toggle(name) {
    return function (_inst, other) {
      set(name, !get(name), other);
      if (name === "teamColors" && root.RBC27TeamMenus && typeof root.RBC27TeamMenus.apply === "function")
        try { root.RBC27TeamMenus.apply(); } catch (_) {}
    };
  }
  // html5game/mod/menus/home-screen.js wraps rb_options_placeholder: called from a button
  // captioned MAIN MENU it shows the home screen.
  function openHome(_inst, other) {
    if (typeof root.rb_options_placeholder === "function") root.rb_options_placeholder({gmltext: "MAIN MENU"}, other);
  }
  // PERFORMANCE: fewer pixels and lighter effects (html5game/mod/platform/perf-mode.js).
  function perfToggle() {
    var p = root.RBC27PerfMode;
    if (p) p.set(!p.on());
  }

  function cycleLevel(name) {
    return function (_inst, other) { setLevel(name, level(name) + 1, other); };
  }
  // The size only applies to the broadcast scorebugs (RetroBowl.js
  // rb_scorebug_style() 1 = "RBU"). SIMPLE is the native full-width bar.
  function broadcastScorebug() {
    if (franchiseOptions) return franchiseOptions.scorebug === "rbc27";
    try { return typeof root.rb_scorebug_style !== "function" || root.rb_scorebug_style() !== 0; } catch (_) { return true; }
  }

  function toggleRealism(_inst, other) {
    var d = root.RBC27Difficulty, m = master();
    if (!d || !m) return;
    d.toggleRealism();
    try { root.gml_Script_s_update_options(m, other || m); } catch (_) {}
    // Saved with the save file next to op_difficulty, like the Difficulty
    // button (no save here either).
  }

  var ROWS = [
    {slot: "Lighting", name: "LIGHTING", value: function () { return get("lighting") ? "ON" : "OFF"; }, click: toggle("lighting"), x: LEFT_X, y: DAY_Y[1]},
    {slot: "Pulse", name: "STADIUM\nPULSE", value: function () { return get("pulse") ? "ON" : "OFF"; }, click: toggle("pulse"), x: LEFT_X, y: DAY_Y[2]},
    {slot: "Colors", name: "TEAM\nCOLORS", value: function () { return get("teamColors") ? "ON" : "OFF"; }, click: toggle("teamColors"), x: LEFT_X, y: DAY_Y[3]},
    // GAMEPLAY page, under PASSING: hand your recruiting board to the CPU.
    {slot: "AutoRecruit", name: "AUTO\nRECRUIT", value: function () { return get("autoRecruit") ? "ON" : "OFF"; }, click: toggle("autoRecruit"),
      x: RIGHT_X, y: ROW_Y[2], page: 1, when: function () { return !franchiseOptions && !playerCareer() && !!(root.RBC27 && root.RBC27.on && root.RBC27.on("recruiting")); }},
    // GAMEPLAY page, under DEFENSE: drag to steer your ball carrier
    // (html5game/mod/gameplay/offense-touch.js). Players asked what it did,
    // so it gets the native (i) button; the text is in LanguageUS.txt.
    {slot: "TouchStick", name: "DRAG TO RUN", value: function () { return get("touchStick") ? "ON" : "OFF"; }, click: toggle("touchStick"),
      x: LEFT_X, y: ROW_Y[2], page: 1, info: "info_Options_DragToRun"},
    // GAMEPLAY page, under AUTO RECRUIT: dynasty playoff size, saved with
    // the save file (html5game/mod/dynasty/playoff-format.js).
    {slot: "Playoff", name: function () { return root.RBC27Playoffs.name(); }, value: function () { return root.RBC27Playoffs.label(); },
      click: function () { root.RBC27Playoffs.cycle(); }, x: RIGHT_X, y: ROW_Y[3], page: 1,
      when: function () { return !franchiseOptions && !playerCareer() && !!(root.RBC27Playoffs && root.RBC27Playoffs.on()); }},
    // GAME DAY page, under SCOREBUG: how big the broadcast scorebug draws.
    {slot: "ScoreSize", name: "SCOREBUG\nSIZE", value: function () { return levelLabel("scorebugSize"); }, click: cycleLevel("scorebugSize"),
      x: RIGHT_X, y: DAY_Y[1], when: broadcastScorebug},
    {slot: "Perf", name: "SPEED\nMODE", value: function () { var p = root.RBC27PerfMode; return p && p.on() ? "ON" : "OFF"; },
      click: perfToggle, x: 85, y: 48, page: 0, when: function () { return !!root.RBC27PerfMode; }},
    {slot: "DynamicCrowd", name: "DYNAMIC\nCROWD", value: function () { return get("dynamicCrowd") ? "ON" : "OFF"; },
      click: toggle("dynamicCrowd"), x: RIGHT_X, y: DAY_Y[2]},
    {slot: "Commentary", name: "COMMENTARY", value: function () { return get("commentary") ? "ON" : "OFF"; },
      click: toggle("commentary"), x: RIGHT_X, y: DAY_Y[3]},
    {slot: "FightSongs", name: "FIGHT SONGS", value: function () { return get("fightSongs") ? "ON" : "OFF"; },
      click: toggle("fightSongs"), x: LEFT_X, y: DAY_Y[4]}
  ];
  var WEATHER_TEXT = ["OFF", "CLASSIC", "DYNAMIC"];

  var page1Slots = null;
  function update() {
    if (!root.rb_options_ready) return;
    var title = inst(TITLE_ID);
    if (!title) return;
    var page = root.rb_options_page;
    // The stock label switch stops at 3 Mins. Page 2 reuses this button for USER OFFENSE.
    if (page === 0 && Number(master()?.gmlop_matchlength) === 3) {
      var quarters = inst(100301);
      if (quarters) quarters.gmltext = "5 Mins";
    }
    hide(inst(100291)); // native New Career action
    hide(inst(100306)); // native Reset Game label
    if (franchiseOptions || playerCareer()) {
      // Native college team editor and college uniform-color switch.
      [100302, 100311, 100317, 100318].forEach(function (id) { hide(inst(id)); });
    }
    if (franchiseOptions) {
      var exit = inst(100292);
      if (exit && franchiseOptions.exitButton !== exit) {
        franchiseOptions.exitButton = exit;
        franchiseOptions.exitAction = exit.gmlonClickAction;
        exit.gmlonClickAction = franchiseOptions.back;
      }
    }
    var holder = title.rbSettings || (title.rbSettings = {});
    var wBtn = inst(WEATHER_BTN), wLabel = inst(WEATHER_LABEL);
    var kBtn = inst(KICK_BTN), kLabel = inst(KICK_LABEL);

    // Page 1 keeps the room's layout; Kickoff Returns slides up into the
    // slot Weather leaves, so the column has no hole.
    if (!page1Slots && wBtn && kBtn && kLabel && wLabel)
      page1Slots = {kb: [kBtn.x, kBtn.y], kl: [kLabel.x, kLabel.y], wb: [wBtn.x, wBtn.y], wl: [wLabel.x, wLabel.y]};
    if (page1Slots && kBtn && kLabel) {
      var up = page === 0;
      kBtn.x = up ? page1Slots.wb[0] : page1Slots.kb[0]; kBtn.y = up ? page1Slots.wb[1] : page1Slots.kb[1];
      kLabel.x = up ? page1Slots.wl[0] : page1Slots.kl[0]; kLabel.y = up ? page1Slots.wl[1] : page1Slots.kl[1];
    }

    // The version number was drawn under the next-page arrow; keep it just
    // left of the arrow instead.
    var version = inst(VERSION_ID);
    if (version) version.x = VERSION_X;

    // MAIN MENU goes straight under CREDITS, the same width. On phones the
    // Scanlines button pushes CREDITS down a row, and there is no room under
    // it before the scrolling credits, so it goes in the free slot to the right.
    // It is a new button made like CREDITS: the room's own MAIN MENU button
    // (102982) did not answer taps on touch screens once moved.
    var credits = title.rbCreditsButton, menuOn = page === 0 && !!credits;
    var menu = holder.Menu || (menuOn ? make(holder, "Menu", MENU_OBJ) : null);
    if (menu && menuOn) {
      menu.gmltext = "MAIN MENU";
      menu.gmlonClickAction = franchiseOptions ? function () { leaveFranchise(true); } : openHome;
      menu.image_xscale = credits.image_xscale;
      menu.image_yscale = credits.image_yscale;
      if (credits.y + 40 <= MENU_LOWEST_Y) { menu.x = credits.x; menu.y = credits.y + 40; }
      else { menu.x = page1Slots ? page1Slots.kb[0] : 392; menu.y = credits.y; }
      menu.visible = true; menu.gmlactive = true;
    } else hide(menu);

    var show = page === PAGE;
    if (show) {
      place(wBtn, wLabel, LEFT_X, DAY_Y[0], WEATHER_TEXT[weatherState()], "WEATHER");
      if (wBtn) wBtn.gmlonClickAction = cycleWeather;
      var score = inst(SCORE_BTN);
      var scoreText = broadcastScorebug() ? "RBU" : franchiseOptions ? "ORIGINAL" : "SIMPLE";
      place(score, inst(SCORE_LABEL), RIGHT_X, DAY_Y[0], scoreText, "SCOREBUG");
      if (franchiseOptions && score) {
        if (franchiseOptions.scoreButton !== score) {
          franchiseOptions.scoreButton = score;
          franchiseOptions.scoreAction = score.gmlonClickAction;
        }
        score.gmlonClickAction = franchiseOptions.cycleScorebug;
      }
    } else {
      hide(wBtn); hide(wLabel);
    }
    // UPDATES (the changelog): page 1, right of CREDITS, under Kickoff Returns. Where MAIN
    // MENU has taken that spot (phones), it goes one row up.
    var notesOn = page === 0 && !!(root.RBC27Notes && credits && menu && page1Slots);
    var notes = holder.Notes || (notesOn ? make(holder, "Notes", MENU_OBJ) : null);
    if (notes && notesOn) {
      notes.gmltext = "UPDATES";
      notes.gmlonClickAction = function () { root.RBC27Notes.open(); };
      notes.image_xscale = credits.image_xscale;
      notes.image_yscale = credits.image_yscale;
      notes.x = page1Slots.wb[0];
      notes.y = menu.y === credits.y ? credits.y - 40 : credits.y;
      notes.visible = true; notes.gmlactive = true;
    } else hide(notes);

    // REALISM switch: page 1, right of Difficulty, above Kickoff Returns
    // (Keegan, Dec 5). The setting and its save live in gameplay/difficulty.js.
    var diff = root.RBC27Difficulty, dBtn = inst(DIFF_BTN);
    var realismOn = page === 0 && !!(diff && dBtn && kBtn && page1Slots);
    var rb = holder.Realism || (realismOn ? make(holder, "Realism", BUTTON_OBJ) : null);
    var rl = holder.RealismLabel || (realismOn ? make(holder, "RealismLabel", LABEL_OBJ) : null);
    // Players kept asking what it changes, so it gets the native (i) too
    // (text: info_Options_Realism in LanguageUS.txt).
    var ri = holder.RealismInfo || (realismOn ? make(holder, "RealismInfo", INFO_OBJ) : null);
    if (realismOn) {
      if (rb) rb.gmlonClickAction = toggleRealism;
      place(rb, rl, kBtn.x, dBtn.y, diff.realismLabel(), "REALISM");
      infoUnder(rl, ri, kBtn.x, dBtn.y, "info_Options_Realism");
    } else { hide(rb); hide(rl); hide(ri); }

    ROWS.forEach(function (row) {
      var on = page === (row.page === undefined ? PAGE : row.page) && (!row.when || row.when());
      var b = holder[row.slot] || (on ? make(holder, row.slot, BUTTON_OBJ) : null);
      var l = holder[row.slot + "Label"] || (on ? make(holder, row.slot + "Label", LABEL_OBJ) : null);
      var i = row.info ? holder[row.slot + "Info"] || (on ? make(holder, row.slot + "Info", INFO_OBJ) : null) : null;
      if (!on) { hide(b); hide(l); hide(i); return; }
      if (b) b.gmlonClickAction = row.click;
      place(b, l, row.x, row.y, row.value(), typeof row.name === "function" ? row.name() : row.name);
      infoUnder(l, i, row.x, row.y, row.info);
    });
  }

  // The runner caches obj_options' Step handler, so swap it in JSON_game too
  // (same approach as phases.js and credits.js). This file loads
  // after both, so it runs last each step and has the final say on layout.
  var oldStep = root.gml_Object_obj_options_Step_0;
  if (typeof oldStep === "function") {
    root.gml_Object_obj_options_Step_0 = function () {
      var result = oldStep.apply(this, arguments);
      try { update(); } catch (err) { console.warn("[RBC27 Settings]", err); }
      return result;
    };
    if (root.JSON_game && Array.isArray(root.JSON_game.GMObjects))
      root.JSON_game.GMObjects.forEach(function (o) {
        if (o && o.pName === "obj_options") o.StepNormalEvent = root.gml_Object_obj_options_Step_0;
      });
  }
  var oldApply = root.rb_options_apply_page;
  if (typeof oldApply === "function")
    root.rb_options_apply_page = function () {
      var result = oldApply.apply(this, arguments);
      try { update(); } catch (err) { console.warn("[RBC27 Settings]", err); }
      return result;
    };
})(typeof window !== "undefined" ? window : this);
