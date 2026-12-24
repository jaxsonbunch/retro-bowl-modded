/* RBC27: Year 1 startup repair.
 * The procedural calendar includes Week 0. The original GameMaker bundle
 * initializes the human roster and NIL only when gmlweek === 1, so selecting
 * a school after schedule generation can skip both initializations.
 * Keep this small compatibility hook ahead of GameMaker_Init; do not edit the
 * GameMaker bundle or run any per-frame code.
 */
(function (root) {
  "use strict";
  if (!root || root.__rbc27YearOneStartupInstalled) return;
  root.__rbc27YearOneStartupInstalled = true;

  // Start fetching the 2026 roster CSV while the engine initializes. The
  // bundled reader otherwise falls back to a synchronous XMLHttpRequest on
  // the first dynasty selection, which can stall clicks on mobile networks.
  var cachedYearOneCsv = null;
  if (typeof root.fetch === "function") {
    root.fetch("html5game/v2/year1_rosters.csv", { cache: "force-cache" })
      .then(function (response) { return response.ok ? response.text() : ""; })
      .then(function (csv) {
        if (csv && /^Team[,\\t]/i.test(csv.slice(0, 20)))
          cachedYearOneCsv = csv;
      }).catch(function () { /* Native packaged-file fallback remains. */ });
  }
  if (typeof root.rb_year1_read_db === "function") {
    var originalYearOneRead = root.rb_year1_read_db;
    root.rb_year1_read_db = function () {
      if (!root.rb_year1_db_attempted && cachedYearOneCsv &&
          typeof root.rb_year1_parse_csv === "function") {
        var parsed = root.rb_year1_parse_csv(cachedYearOneCsv);
        root.rb_year1_database = parsed;
        root.rb_year1_db_attempted = true;
        cachedYearOneCsv = null;
        return parsed;
      }
      return originalYearOneRead.apply(this, arguments);
    };
  }


  // RBC27 performance: bundled TXT/CSV lookups are immutable for this page.
  // Save/editor overrides are still checked first by the GameMaker file layer.
  var bundledText = new Map(), bundledStatus = new Map();
  function bundledKey(url) {
    try {
      var parsed = new URL(url, root.document.baseURI);
      if (parsed.origin !== root.location.origin ||
          !/^\/html5game\/(?:[a-z0-9_-]+\/)*[a-z0-9_.-]+\.(?:txt|csv)$/i.test(parsed.pathname)) return null;
      return parsed.pathname;
    } catch (_) { return null; }
  }
  function keepText(key, body) {
    if (!key || typeof body !== "string" || body.length > 550000) return;
    if (bundledText.has(key)) bundledText.delete(key);
    bundledText.set(key, body);
    bundledStatus.set(key, 200);
    while (bundledText.size > 40) bundledText.delete(bundledText.keys().next().value);
  }
  // Fetch concurrently with game initialization so admissions does not have to
  // synchronously download the same name tables hundreds of times.
  if (typeof root.fetch === "function") {
    ["Names_F0.txt", "Names_F1.txt", "Names_L.txt",
     "LanguageUS_CO.txt", "EpilogueValues_CO.txt"].forEach(function (name) {
      var url = "html5game/" + name;
      root.fetch(url, { cache: "force-cache" })
        .then(function (response) { return response.ok ? response.text() : null; })
        .then(function (body) { if (body !== null) keepText(url, body); })
        .catch(function () { /* Synchronous original path remains available. */ });
    });
  }
  if (typeof root._J83 === "function") {
    var originalReadBundled = root._J83;
    root._J83 = function (url, payload) {
      var key = !payload && bundledKey(url);
      if (key && bundledText.has(key)) {
        root._IZ2 = 200;
        return bundledText.get(key);
      }
      var value = originalReadBundled.apply(this, arguments);
      if (key && root._IZ2 >= 200 && root._IZ2 < 300) keepText(key, value);
      return value;
    };
  }
  if (typeof root._F83 === "function") {
    var originalBundledExists = root._F83;
    root._F83 = function (url) {
      var key = bundledKey(url);
      if (key && (bundledText.has(key) || bundledStatus.has(key))) {
        root._IZ2 = bundledStatus.get(key) || 200;
        return root._IZ2 !== 404 && root._IZ2 !== 0;
      }
      var exists = originalBundledExists.apply(this, arguments);
      if (key && root._IZ2 !== 0) bundledStatus.set(key, root._IZ2);
      return exists;
    };
  }
  root.RBC27FileCacheStats = function () {
    return { bundledTexts: bundledText.size, knownFiles: bundledStatus.size };
  };

  // Original name generation reads the full TXT on *every* player's creation.
  // Parse each name pool once, zero-based like the native script (names[count++])
  // and picked with irandom(count - 1). A user-provided saved override always
  // bypasses this cache.
  var namePools = Object.create(null);
  function cachedRandomName(file, original, args) {
    if (typeof root._fG === "function" && root._fG(file, true))
      return original.apply(null, args);
    var pool = namePools[file];
    if (!pool) {
      var handle = root.file_text_open_read(file);
      if (handle < 0) return original.apply(null, args);
      var names = [], count = 0;
      while (!root.file_text_eof(handle)) {
        root.file_text_readln(handle);
        var value = root.file_text_read_string(handle);
        if (root.string_length(value) < 8) names[count++] = value;
      }
      root.file_text_close(handle);
      pool = { names: names, count: count };
      namePools[file] = pool;
    }
    return pool.names[root.irandom(pool.count - 1)];
  }
  if (typeof root.gml_Script_s_get_random_first_name === "function") {
    var originalFirstName = root.gml_Script_s_get_random_first_name;
    root.gml_Script_s_get_random_first_name = function (inst, other, female) {
      return cachedRandomName(root.yyGetBool(female) ? "Names_F1.txt" : "Names_F0.txt",
        originalFirstName, arguments);
    };
  }
  if (typeof root.gml_Script_s_get_random_last_name === "function") {
    var originalLastName = root.gml_Script_s_get_random_last_name;
    root.gml_Script_s_get_random_last_name = function () {
      return cachedRandomName("Names_L.txt", originalLastName, arguments);
    };
  }

  // The stock sort repeatedly scans all remaining players (quadratic). Its
  // "rating" mode is used for the 100-person admissions class. Snapshot each
  // rating once, stable-sort, and refill the same ds_list ID for other owners.
  if (typeof root.gml_Script_s_sort_players === "function") {
    var originalSortPlayers = root.gml_Script_s_sort_players;
    root.gml_Script_s_sort_players = function (inst, other, players, mode) {
      if (players === -4 || !root.yyfequal(mode, 2))
        return originalSortPlayers.apply(this, arguments);
      var size = root.ds_list_size(players);
      if (size < 2) return originalSortPlayers.apply(this, arguments);
      var values = [];
      for (var i = 0; i < size; i++) {
        var player = root.ds_list_find_value(players, i);
        values.push({ player: player, index: i,
          rating: root.gml_Script_s_get_player_rating(inst, other, player),
          position: root.ds_map_find_value(player, "position") });
      }
      values.sort(function (a, b) {
        if (a.rating !== b.rating) return b.rating - a.rating;
        if (root.yyfless(a.position, b.position)) return -1;
        if (root.yyfgreater(a.position, b.position)) return 1;
        return a.index - b.index;
      });
      root.ds_list_clear(players);
      for (var j = 0; j < values.length; j++) root.ds_list_add(players, values[j].player);
      return players;
    };
  }

  // Repair the runner's word wrapping before any menu is drawn. ALT10 is
  // wider than the exhibition button: the native backward search decrements
  // e but tests end, so an unbroken word loops forever. Its forward fallback
  // also needs an end-of-text/newline bound. Keep the runner's other layout
  // behavior, including its unwrapped path and legacy # newline handling.
  if (typeof root._ZM2 === "function" && root._ZM2.prototype) {
    root._ZM2.prototype._RE = function (_V33, _t53, _5H) {
      if (_V33 == null) return;
      if (_t53 < 0) _t53 = 10000000;
      var _u53 = " ";
      var _pE = String.fromCharCode(0x0a);
      var _v53 = String.fromCharCode(0x0d);
      var _PE = [];
      var _w53 = 0;
      if (!_v3) _V33 = _ci1(_V33, _5H);
      var _Yi = _V33.length;
      var _fs = _V33;
      var _x53 = _fs[0];
      var start = 0;
      var end = 0;
      while (start < _Yi) {
        var _he1 = 0;
        if (_t53 == 10000000) {
          while (end < _Yi && _fs[end] != _pE && _fs[end] != _v53) {
            end++;
            if (end < _Yi) _x53 = _fs[end];
            else _x53 = String.fromCharCode(0x0);
          }
          var c;
          if (end < _Yi) c = _fs[end];
          else c = String.fromCharCode(0x0);
          if (_pE == _x53 && _v53 == _fs[end]) {
            end++;
            continue;
          }
          if (_v53 == _x53 && _pE == _fs[end]) {
            end++;
            continue;
          }
          _x53 = _fs[end];
          _PE[_w53++] = _fs.substring(start, end);
        } else {
          while (end < _Yi && _he1 < _t53) {
            c = _fs[end];
            if (_fs[end] != _u53) break;
            _he1 += this._5H._K33(c.charCodeAt(0));
            end++;
          }
          while (end < _Yi && _he1 < _t53) {
            c = _fs[end];
            if (c == _pE) break;
            _he1 += this._5H._K33(c.charCodeAt(0));
            end++;
          }
          if (_he1 > _t53) {
            end--;
            _he1 -= this._5H._K33(_fs.charCodeAt(end));
          }
          if (_fs[end] == _pE) {
            _PE[_w53++] = _fs.substring(start, end);
          } else {
            if (end == start) return _PE;
            if (end != _Yi) {
              if (_fs[end] != _u53 || (_fs[end] != _u53 && _fs[end + 1] != _u53)) {
                var e = end;
                while (e > start) {
                  if (_fs[--e] == _u53) break;
                }
                if (e != start) {
                  end = e;
                } else {
                  while (end < _Yi && _fs[end] != _u53 && _fs[end] != _pE && _fs[end] != _v53) end++;
                }
              }
            }
            var _WB = end;
            if (_WB > start) {
              while (_fs[_WB - 1] == _u53 && _WB > 0) {
                _WB--;
              }
            }
            if (_WB != start) _PE[_w53++] = _fs.substring(start, _WB);
          }
        }
        start = ++end;
      }
      return _PE;
    };
  }

  // The runner's text layout runs for every visible button, label and tooltip
  // on every draw. The safe ALT10 word-wrap fix above remains authoritative;
  // cache its short, immutable results by font, width, and original string.
  // Do not cache long/dynamic text, and return a copy to callers.
  if (typeof root._ZM2 === "function" && root._ZM2.prototype &&
      typeof root._ZM2.prototype._RE === "function") {
    var wordWrap = root._ZM2.prototype._RE;
    var wrapCache = new WeakMap();
    root._ZM2.prototype._RE = function (value, width, conversion) {
      var font = this && this._5H;
      if (typeof value !== "string" || value.length > 160 ||
          !font || (typeof font !== "object" && typeof font !== "function") ||
          (conversion != null && typeof conversion === "object"))
        return wordWrap.apply(this, arguments);
      var effectiveWidth = Number(width);
      if (!Number.isFinite(effectiveWidth)) return wordWrap.apply(this, arguments);
      var byFont = wrapCache.get(font);
      if (!byFont) {
        byFont = new Map();
        wrapCache.set(font, byFont);
      }
      var key = effectiveWidth + "\u0000" + String(conversion) + "\u0000" + value;
      if (byFont.has(key)) return byFont.get(key).slice();
      var result = wordWrap.apply(this, arguments);
      if (Array.isArray(result)) {
        // Bound memory on large school/conference navigation; LRU order.
        if (byFont.size >= 320) byFont.delete(byFont.keys().next().value);
        byFont.set(key, result.slice());
      }
      return result;
    };
    if (typeof root.addEventListener === "function")
      root.addEventListener("resize", function () { wrapCache = new WeakMap(); });
  }

  // A save checks every school and previously printed hundreds of routine
  // '... Ok' messages, blocking the UI thread while the INI is being written.
  // Keep errors, matchup messages (used by the field switcher), and gameplay
  // logs intact; only drop known repetitive diagnostics.
  if (typeof root.gml_Script_slog === "function") {
    var nativeSlog = root.gml_Script_slog;
    root.gml_Script_slog = function (inst, other, message) {
      if (typeof message === "string" &&
          (message === "Verify team data..." ||
           message.endsWith("... Ok"))) return message;
      return nativeSlog.apply(this, arguments);
    };
  }
  if (typeof root.gml_Script_slogf === "function") {
    var nativeSlogf = root.gml_Script_slogf;
    root.gml_Script_slogf = function (inst, other, format) {
      if (format === "gp_1:%1 gp_2:%2 gp:%3") return;
      return nativeSlogf.apply(this, arguments);
    };
  }

  // Capture the last navigation stage BEFORE a potentially blocking native
  // call. Renderer hangs can lose DevTools output, but the small bounded
  // localStorage trace survives closing and reopening the game.
  var traceKey="RBC27_DIAGNOSTICS_V1", traceLog=[];
  try {
    var previous=root.localStorage && root.localStorage.getItem(traceKey);
    if(previous) {
      traceLog=JSON.parse(previous);
      if(!Array.isArray(traceLog)) traceLog=[];
      if(traceLog.length) console.warn("[RBC27 diagnostics] Previous menu trace",
        traceLog.slice(-16));
    }
  } catch (_) { traceLog=[]; }
  function trace(stage,details) {
    var event={at:new Date().toISOString(),stage:stage,details:details||{}};
    traceLog.push(event);
    if(traceLog.length>24) traceLog=traceLog.slice(-24);
    try {if(root.localStorage)root.localStorage.setItem(traceKey,JSON.stringify(traceLog));}
    catch (_) {}
    console.info("[RBC27 diagnostics]",stage,event.details);
  }
  root.RBC27Diagnostics={
    dump:function(){console.table(traceLog);return traceLog.slice();},
    report:function(){return JSON.stringify(traceLog,null,2);},
    clear:function(){traceLog=[];try{root.localStorage.removeItem(traceKey);}catch(_){}}
  };
  if(typeof root.addEventListener==="function") {
    root.addEventListener("error",function(event){
      trace("window.error",{message:String(event.message||"").slice(0,400),
        file:String(event.filename||"").slice(0,120),line:event.lineno||0});
    });
    root.addEventListener("unhandledrejection",function(event){
      trace("window.unhandledrejection",{
        reason:String(event.reason&&event.reason.stack||event.reason||"").slice(0,600)});
    });
  }

  function isList(value) {
    return value !== undefined && value !== null && value !== -1;
  }

  function getMaster(inst, other) {
    if (inst && isList(inst.gmlteamlist) && isList(inst.gmlroster)) return inst;
    try {
      if (typeof yyInst === "function" && typeof YYASSET_REF === "function") {
        var nativeMaster=yyInst(inst, other, YYASSET_REF(0x00000062));
        if (nativeMaster && nativeMaster!==-4 && isList(nativeMaster.gmlteamlist))
          return nativeMaster;
      }
    } catch (e) {}
    // A menu callback usually has a button as _inst, not the master.
    try {
      if (root.GetWithArray && root.YYASSET_REF) {
        var matches = root.GetWithArray(root.YYASSET_REF(0x00000062));
        if (matches && matches[0]) return matches[0];
      }
    } catch (_) {}
    return null;
  }

  // GameMaker's script_execute resolves its own frozen function table.
  // Modifying window.gml_Script_* alone does NOT update button actions that
  // were bound to a numeric kgml_Script_* ID when the bundle loaded.
  function registerScript(index,name) {
    var scripts=root.JSON_game && root.JSON_game.Scripts;
    if (Array.isArray(scripts) && typeof root[name]==="function")
      scripts[index]=root[name];
  }

  function updateCalendar(master) {
    if (!master) return;
    // Year 1 is displayed as start_year + 1. Migrate the original 2022
    // calendar, but never rewrite a future custom dynasty starting year.
    if (Number(master.gmlstart_year) === 2021)
      master.gmlstart_year = 2025;
  }

  function repairYearOne(master) {
    if (!master || !master.gmlco_mode ||
        Number(master.gmlyear) !== 1 ||
        Number(master.gmlweek) < 0 || Number(master.gmlweek) > 1 ||
        Number(master.gmlmyteam_id) < 0 ||
        !isList(master.gmlteamlist) || !isList(master.gmlroster)) return;

    var team;
    try {
      team = gml_Script_s_get_team_by_id(master, master, master.gmlmyteam_id);
      if (!team || !ds_exists(team, 1)) return;
      // The saved UID owns standings, schedule, and roster. Reconcile a
      // stale team-map pointer before restoring a Year 1 roster or saving.
      if (master.gmlmyteam && master.gmlmyteam !== -4 &&
          ds_exists(master.gmlmyteam, 1) &&
          Number(ds_map_find_value(master.gmlmyteam, "uid")) !==
            Number(master.gmlmyteam_id)) {
        master.gmlmyteam = team;
        console.warn("[RBC27 Year 1] Corrected selected team pointer for UID",
          master.gmlmyteam_id);
      }
    } catch (e) {
      console.error("[RBC27 Year 1] Cannot resolve selected team", e);
      return;
    }

    try {
      // Do not refill a budget that has already been allocated and spent.
      // Schools legitimately ineligible for NIL must keep their $0 cap.
      if (!master.rbHS && Number(master.gmlrecruitment_credits_cap) <= 0 &&
          rb_nil_budget_for_team(master, team) > 0) {
        rb_nil_begin_cycle(master);
        console.info("[RBC27 Year 1] Initialized NIL for selected team");
      }

      // AI rosters use team-level JSON, while the selected team's usable
      // roster lives in master.gmlroster. Install the matching procedural 22-man
      // Year 1 roster in native player maps once; do not touch later seasons.
      if (!ds_map_exists(team, "rb_year1_native_seeded")) {
        rb_dynasty_sync_rosters(master);
        rb_year1_seed_human(master);
        console.info("[RBC27 Year 1] Initialized selected team's native roster");
      }
    } catch (e) {
      console.error("[RBC27 Year 1] Startup initialization failed", e);
    }
  }

  function wrap(name, handler) {
    var original = root[name];
    if (typeof original !== "function") {
      console.warn("[RBC27 Year 1] Missing GameMaker hook: " + name);
      return;
    }
    root[name] = function () {
      return handler.call(this, original, arguments);
    };
    if (root.RBC27 && root.RBC27.layer) root.RBC27.layer(name, 'dynasty/dynasty-startup-fix', original); // visible to the owner check (core.js)
  }

  // The startup routine originally uses 2021 + offset as its base year.
  // Switch new RBC27 saves to 2026 without changing dynasty Year numbering.
  wrap("gml_Script_s_startup_set_master_variables", function (original, args) {
    var result = original.apply(this, args);
    updateCalendar(getMaster(args[0], args[1]) || args[0]);
    return result;
  });

  // Existing Year 1 saves made while Week 0 was active can have a random
  // native roster and an uninitialized NIL cap; repair them on load.
  wrap("gml_Script_s_loadgame", function (original, args) {
    var result = original.apply(this, args);
    var master = getMaster(args[0], args[1]);
    if (master) {
      if (master.gmlco_mode) updateCalendar(master);
      repairYearOne(master);
    }
    return result;
  });

  // The team-select flow saves the new slot BEFORE entering the game hub.
  // Run after a team is selected, BEFORE the original save writes to disk.
  wrap("gml_Script_s_savegame", function (original, args) {
    // Scheduled NFL Play also calls this checkpoint. The native first-load
    // guard runs too late to prevent the Year 1 repair replacing NFL starters.
    if (root.RBC27FranchiseMatch?.active()) return;
    var master = getMaster(args[0], args[1]);
    if (master && master.gmlco_mode) {
      updateCalendar(master);
      repairYearOne(master);
    }
    return original.apply(this, args);
  });

  // The native character generator preselects a RANDOM placeholder team.
  // It is NOT a sign that setup has ended. Track new-game navigation instead.
  function rbFreshCollegeForm(master) {
    return !!(master && master.gmlco_mode && Number(master.gmlyear) === 1 &&
      (Number(master.gmlweek) === 0 || Number(master.gmlweek) === 1) &&
      !master.rbSetupCommitted && !master.gmlfirst_load &&
      Number(master.gmlgamestarts || 0) === 0 &&
      Number(master.gmlmatchcount || 0) === 0);
  }
  function rbArmSetup(master) {
    if (!rbFreshCollegeForm(master)) return false;
    master.rbSetupActive = true;
    return true;
  }
  function rbInSetup(master) {
    return rbFreshCollegeForm(master) && master.rbSetupActive === true;
  }
  if (typeof root.gml_Script_btn_click_GenerateCharacter === "function") {
    var rbNativeGenerate = root.gml_Script_btn_click_GenerateCharacter;
    root.gml_Script_btn_click_GenerateCharacter = function(inst,other) {
      var master = getMaster(inst,other);
      if (master) {
        master.rbSetupActive = false;
        master.rbSetupCommitted = false;
        master.rbSetupTeamChoicesTouched = false;
      }
      var result = rbNativeGenerate.apply(this,arguments);
      rbArmSetup(master || getMaster(inst,other));
      return result;
    };
    registerScript(2463,"gml_Script_btn_click_GenerateCharacter");
  }
  function rbDisableHiddenFavorite(inst,other,master) {
    if (!rbInSetup(master)) return;
    try {
      var check = root.yyInst(inst,other,100037);
      if (check && typeof check === "object") check.gmlstate = false;
    } catch (_) {}
  }
  if (typeof root.gml_Script_s_college_details_init === "function") {
    var rbNativeDetailsInit = root.gml_Script_s_college_details_init;
    root.gml_Script_s_college_details_init = function(inst,other) {
      var master = getMaster(inst,other);
      rbArmSetup(master); // Also covers the browser's fresh save landing.
      var before = master && master.rbSetupTeamChoicesTouched &&
        master.gmlteam_selections;
      var result = rbNativeDetailsInit.apply(this,arguments);
      // Safety net if a native direct call bypasses patched reset dispatch.
      if (before && master.gmlteam_selections !== before)
        master.gmlteam_selections = before;
      rbDisableHiddenFavorite(inst,other,master);
      return result;
    };
    registerScript(174,"gml_Script_s_college_details_init");
  }
  if (typeof root.gml_Script_s_reset_team_selections === "function") {
    var rbNativeReset = root.gml_Script_s_reset_team_selections;
    root.gml_Script_s_reset_team_selections = function(inst,other,force) {
      var master=getMaster(inst,other);
      if (rbInSetup(master) && force !== true &&
          master.rbSetupTeamChoicesTouched && master.gmlteam_selections) return;
      if (force === true && master) master.rbSetupTeamChoicesTouched = false;
      return rbNativeReset.apply(this,arguments);
    };
    registerScript(176,"gml_Script_s_reset_team_selections");
  }
  [
    ["gml_Script_s_college_details_favorite_btn_action",189,1],
    ["gml_Script_s_college_details_starting_btn_action",190,0]
  ].forEach(function(entry) {
    var original=root[entry[0]];
    if(typeof original!=="function") return;
    root[entry[0]]=function(inst,other) {
      var master=getMaster(inst,other);
      rbArmSetup(master);
      if (root.RBC27HighSchoolDynasty?.choosing()) return root.RBC27HighSchoolDynasty.pick();
      if(rbInSetup(master) && master.gmlteam_selections)
        master.gmlteam_selections.gmlmode=entry[2];
      return original.apply(this,arguments);
    };
    if(root.RBC27&&root.RBC27.layer)root.RBC27.layer(entry[0],'dynasty/dynasty-startup-fix',original);
    registerScript(entry[1],entry[0]);
  });
  function rbPickSetupTeam(inst,other) {
    var master=getMaster(inst,other);
    if(!rbInSetup(master) || !master.gmlteam_selections) return false;
    var choices=master.gmlteam_selections, mode=Number(choices.gmlmode);
    if(mode!==0 && mode!==1) return false;
    var uid=Number(inst && inst.gmluid);
    if(!Number.isInteger(uid) || uid<0) return true;
    if(typeof root.ds_list_size!=="function" ||
        typeof root.ds_list_find_value!=="function" ||
        typeof root.ds_map_find_value!=="function") return true;
    var found=false,count=Math.max(0,Number(root.ds_list_size(master.gmlteamlist))||0);
    for(var i=0;i<count;i++){
      var team=root.ds_list_find_value(master.gmlteamlist,i);
      if(team && team!==-4 && Number(root.ds_map_find_value(team,"uid"))===uid){
        found=true;break;
      }
    }
    if(!found)return true;
    if(mode===0)choices.gmlstarting_team_id=uid;
    else choices.gmlfavorite_team_id=uid;
    master.rbSetupTeamChoicesTouched=true;
    // Native ChooseTeam changes the master favorite and active team first,
    // even when the user chose STARTING only. Do not call native here.
    root.room_goto(root.YYASSET_REF(0x03000002));
    return true;
  }
  if(typeof root.gml_Script_btn_click_ChooseTeam==="function"){
    var rbNativeChoose=root.gml_Script_btn_click_ChooseTeam;
    root.gml_Script_btn_click_ChooseTeam=function(inst,other){
      if(rbPickSetupTeam(inst,other))return;
      return rbNativeChoose.apply(this,arguments);
    };
    registerScript(691,"gml_Script_btn_click_ChooseTeam");
  }
  // Real college-team buttons dispatch through THIS intermediate numeric
  // callback. Intercept it as well so direct native references cannot bypass.
  if(typeof root.gml_Script_s_choose_team_btn_fav_team==="function"){
    var rbNativeTeamButton=root.gml_Script_s_choose_team_btn_fav_team;
    root.gml_Script_s_choose_team_btn_fav_team=function(inst,other){
      if(rbPickSetupTeam(inst,other))return;
      return rbNativeTeamButton.apply(this,arguments);
    };
    registerScript(2408,"gml_Script_s_choose_team_btn_fav_team");
  }
  if(typeof root.gml_Script_btn_click_ChooseFace==="function"){
    var rbNativeOpenPortrait=root.gml_Script_btn_click_ChooseFace;
    root.gml_Script_btn_click_ChooseFace=function(inst,other){
      rbArmSetup(getMaster(inst,other));
      return rbNativeOpenPortrait.apply(this,arguments);
    };
    registerScript(732,"gml_Script_btn_click_ChooseFace");
  }
  [
    ["gml_Script_btn_click_ChooseFaceDone",739],
    ["gml_Script_btn_click_cancel_chooseface",740]
  ].forEach(function(entry){
    var original=root[entry[0]], save=entry[1]===739;
    if(typeof original!=="function")return;
    root[entry[0]]=function(inst,other){
      var master=getMaster(inst,other);
      if(!rbInSetup(master))return original.apply(this,arguments);
      if(save){
        master.gmlmy_skin=inst.gmlskin;
        master.gmlmyface_x=inst.gmlface_x;
        master.gmlmyface_y=inst.gmlface_y;
      }
      // No native Week 1-only conditional: return to details, never to hub.
      root.room_goto(root.YYASSET_REF(0x03000002));
    };
    registerScript(entry[1],entry[0]);
  });
  if(typeof root.gml_Script_btn_click_Details_Continue==="function"){
    var rbNativeContinue=root.gml_Script_btn_click_Details_Continue;
    root.gml_Script_btn_click_Details_Continue=function(inst,other){
      var master=getMaster(inst,other),active=rbInSetup(master);
      var hs=root.RBC27HighSchoolDynasty;
      if(hs?.choosing() && !hs.commit(master))return;
      if(active)rbDisableHiddenFavorite(inst,other,master);
      var result=rbNativeContinue.apply(this,arguments);
      if(active && master && master.gmlteam_selections &&
          Number(master.gmlmyteam_id) ===
            Number(master.gmlteam_selections.gmlstarting_team_id)){
        master.rbSetupActive=false;
        master.rbSetupCommitted=true;
      }
      return result;
    };
    if(root.RBC27&&root.RBC27.layer)root.RBC27.layer("btn_click_Details_Continue",'dynasty/dynasty-startup-fix',rbNativeContinue);
    registerScript(706,"gml_Script_btn_click_Details_Continue");
  }

  // Starting a NEW dynasty calls s_update_team_buttons, NOT the job-offer
  // updater. The original blindly reads 16 teams in a conference and locks
  // up on SWAC and other conferences with fewer than 16 members.
  if (typeof root.gml_Script_s_update_team_buttons === "function") {
    var originalTeamButtons = root.gml_Script_s_update_team_buttons;
    root.gml_Script_s_update_team_buttons = function (inst, other) {
      var master = getMaster(inst, other);
      var g = root.global || {};
      if (!master || !isList(master.gmlteamlist) || !inst || !inst.gmlbtn)
        return;
      if (root.ds_exists && !root.ds_exists(master.gmlteamlist, 2))
        return;
      var source = master.gmlteamlist;
      var chosen = -1;
      if (g.gmlexhibition) {
        if (Number(g.gmlexh_choosing) === 0) {
          chosen = g.gmlexh_teamId_p0;
          if (g.gmlexh_teamset_p0 !== -1 && !g.gmlexhibition_html_1save &&
              isList(g.gmlexh_teamlist_p0)) source = g.gmlexh_teamlist_p0;
        } else if (Number(g.gmlexh_choosing) === 1) {
          chosen = g.gmlexh_teamId_p1;
          if (g.gmlexh_teamset_p1 !== -1 && !g.gmlexhibition_html_1save &&
              isList(g.gmlexh_teamlist_p1)) source = g.gmlexh_teamlist_p1;
        }
      }
      var teams = ds_list_create();
      try {
        for (var t = 0, size = ds_list_size(source); t < size; ++t) {
          var team = ds_list_find_value(source, t);
          if (team == null || team === -4 || team === -1 ||
              (root.ds_exists && !root.ds_exists(team, 1))) continue;
          if (Number(ds_map_find_value(team, "conference")) ===
              Number(inst.gmlconference)) ds_list_add(teams, team);
        }
        if(Number(inst.gmlconference)===33)
          trace("legacy.SWAC.teamButtons",{count:ds_list_size(teams)});
        // Keep the native path for full conferences.
        if (ds_list_size(teams) >= 16)
          return originalTeamButtons.apply(this, arguments);
        // Short FCS conferences are already in their source order. Avoid
        // native sorting on partially populated menu lists.
        var buttons = inst.gmlbtn;
        for (var i = 0; i < Math.min(16, buttons.length); ++i) {
          var button = yyInst(inst, other, buttons[i]);
          if (!button) continue;
          if (i >= ds_list_size(teams)) {
            button.gmltext = "";
            button.gmluid = -1;
            button.gmloffense = 0;
            button.gmldefense = 0;
            button.gmlactive = false;
            continue;
          }
          var item = ds_list_find_value(teams, i);
          var uid = Number(ds_map_find_value(item, "uid"));
          button.gmluid = uid;
          button.gmltext = String(ds_map_find_value(item, "name"));
          button.gmlactive = true;
          if (g.gmlexhibition) {
            button.gmltext = string_hash_to_newline(button.gmltext + "# ");
            button.gmloffense = gml_Script_s_get_team_offense_with_reputation_boost(inst, other, item);
            button.gmldefense = gml_Script_s_get_team_defense_with_reputation_boost(inst, other, item);
            button.gmlcolour_text = uid === Number(chosen) ? g.gmlc_primary : 16777215;
            button.gmlonClickAction = uid === Number(chosen) ?
              (typeof kgml_Script_btn_click_ChoosePlayerExhibition !== 'undefined' ? kgml_Script_btn_click_ChoosePlayerExhibition : -4) :
              (typeof kgml_Script_btn_click_ChooseTeamExhibition !== 'undefined' ? kgml_Script_btn_click_ChooseTeamExhibition : -4);
          }
        }
        // Retain native conference tabs and labels.
        var left = yyInst(inst, other, 100043);
        var right = yyInst(inst, other, 100042);
        if (left && right) {
          if (Number(inst.gmlconference) === 0) {
            left.gmlcolour = g.gmlc_primary;
            right.gmlcolour = g.gmlc_background;
          } else if (Number(inst.gmlconference) === 1) {
            left.gmlcolour = g.gmlc_background;
            right.gmlcolour = g.gmlc_primary;
          }
          left.gmltext = g.gmlexhibition ?
            (Number(g.gmlexh_choosing) === 0 ? g.gmlexh_confAFC_p0 : g.gmlexh_confAFC_p1) :
            master.gmlname_conf1;
          right.gmltext = g.gmlexhibition ?
            (Number(g.gmlexh_choosing) === 0 ? g.gmlexh_confNFC_p0 : g.gmlexh_confNFC_p1) :
            master.gmlname_conf2;
        }
      } finally {
        if (isList(teams)) ds_list_destroy(teams);
      }
    };
  }

  registerScript(1601,"gml_Script_s_update_team_buttons");
  // A conference can have fewer schools than the 16-button selection
  // grid. Work with bounded JS arrays to avoid allocating GameMaker DS maps
  // and lists on every job-offer conference change.
  if (typeof root.gml_Script_s_update_job_offer_buttons === "function") {
    root.gml_Script_s_update_job_offer_buttons = function (inst, other) {
      var master = getMaster(inst, other);
      if (!master || !inst || !inst.gmlbtn || !isList(master.gmlteamlist) ||
          (root.ds_exists && !root.ds_exists(master.gmlteamlist, 2))) return;
      var rows = [], target = Number(inst.gmlconference);
      var total = Math.min(5000, Math.max(0, Number(ds_list_size(master.gmlteamlist)) || 0));
      for (var t = 0; t < total; t++) {
        var team = ds_list_find_value(master.gmlteamlist, t);
        if (team == null || team === -4 || team === -1 ||
            (root.ds_exists && !root.ds_exists(team, 1))) continue;
        if (Number(ds_map_find_value(team,"conference")) === target)
          rows.push(team);
      }
      if(target===33) trace("legacy.SWAC.jobButtons",{count:rows.length});
      rows.sort(function (a,b) {
        return String(ds_map_find_value(a,"name") || "")
          .localeCompare(String(ds_map_find_value(b,"name") || ""));
      });
      var buttons=inst.gmlbtn;
      for (var i=0;i<Math.min(16,buttons.length);i++) {
        var button=null;
        try {button=yyInst(inst,other,buttons[i]);}catch (_) {}
        if (!button) continue;
        var row=rows[i];
        if (!row) {
          button.gmltext="";
          button.gmlactive=false;
          button.gmluid=-1;
          button.gmloffense=0;
          button.gmldefense=0;
          continue;
        }
        button.gmltext=string_hash_to_newline(
          String(ds_map_find_value(row,"name"))+"# ");
        button.gmluid=Number(ds_map_find_value(row,"uid"));
        button.gmloffense=Number(ds_map_find_value(row,"offense"))||0;
        button.gmldefense=Number(ds_map_find_value(row,"defense"))||0;
        try {button.gmlactive=!!gml_Script_s_team_interested(inst,other,row);}
        catch (_) {button.gmlactive=false;}
      }
      if (target===0 || target===1) {
        var left=null,right=null;
        try {left=yyInst(inst,other,100043);right=yyInst(inst,other,100042);}catch (_) {}
        if (left)left.gmlcolour=target===0?root.global.gmlc_primary:root.global.gmlc_background;
        if (right)right.gmlcolour=target===1?root.global.gmlc_primary:root.global.gmlc_background;
      }
    };
  }

  registerScript(1603,"gml_Script_s_update_job_offer_buttons");

  // Exhibition's uniform picker destroys/recreates its menu on EVERY click.
  // Avoid rebuilding 48+ native player maps just to preview another kit;
  // only team changes or playing a match require fresh rosters.
  if (typeof root.rb_college_exh_rosters === "function") {
    var originalExhibitionRosters = root.rb_college_exh_rosters;
    root.rb_college_exh_rosters = function (inst, other, away, home) {
      var g = root.global || {}, uidA = Number(ds_map_find_value(away, "uid")),
          uidH = Number(ds_map_find_value(home, "uid"));
      var key = uidA + ":" + uidH;
      var valid = function (value) {
        return value != null && value !== -4 && value !== -1 &&
          ds_exists(value, 2) && ds_list_size(value) > 0;
      };
      if ((g.rbCollegeExhibition || g.gmlexhibition) && !g.rbCollegeExhibitionRosterDirty &&
          g.rbCollegeExhibitionRosterKey === key &&
          valid(g.gmlexh_roster_p0) && valid(g.gmlexh_roster_p1))
        return;
      originalExhibitionRosters.apply(this, arguments);
      g.rbCollegeExhibitionRosterKey = key;
      g.rbCollegeExhibitionRosterDirty = false;
    };
  }
  if (typeof root.rb_college_exh_postmatch === "function") {
    var originalExhibitionPostmatch = root.rb_college_exh_postmatch;
    root.rb_college_exh_postmatch = function () {
      if (root.global) root.global.rbCollegeExhibitionRosterDirty = true;
      return originalExhibitionPostmatch.apply(this, arguments);
    };
  }

  // Exhibition uniform previews must NEVER destroy/recreate the prematch
  // room just to advance a kit. That stock path allocates new native roster
  // maps on every button click and can lock the tab near Alt10.
  [["Away", true, "gmlforce_uniform_sel1", "rb_uni_choices_away", 100786, 100791],
   ["Home", false, "gmlforce_uniform_sel2", "rb_uni_choices_home", 100787, 100792]
  ].forEach(function (entry) {
    var handlerName = "gml_Script_btn_click_Uniform_" + entry[0];
    var originalClick = root[handlerName];
    if (typeof originalClick !== "function") return;
    root[handlerName] = function (inst, other) {
      var g = root.global;
      var roomProbe=null;
      try {
        if(g && g.gmlrm && typeof root.yyInst==="function")
          roomProbe=root.yyInst(inst,other,g.gmlrm);
      } catch(_) {}
      var isPrematch=!!(roomProbe && roomProbe.gmlteam0 && roomProbe.gmlteam1);
      // gmlrm is a better exhibition indicator than startup flags that can
      // lag one frame when the prematch room is recreated.
      if (!g || (!(g.rbCollegeExhibition || g.gmlexhibition) && !isPrematch)) {
        trace("uniform.nativeFallback",{side:entry[0],
          exhibition:!!(g&&g.gmlexhibition),college:!!(g&&g.rbCollegeExhibition)});
        return originalClick.apply(this, arguments);
      }
      // Never fall back to room-recreation on any prematch uniform click.
      var key = entry[2];
      var choices = g[entry[3]];
      var master = getMaster(inst, other);
      var room = null;
      try { room = yyInst(inst, other, g.gmlrm); } catch (_) {}
      if (!room || !room.gmlteam0 || !room.gmlteam1) {
        // The exhibition controller is asset 0x10; resolve it if the room
        // handle has not initialized yet.
        try {
          var candidates = root.GetWithArray(root.YYASSET_REF(0x00000010));
          if (candidates && candidates[0]) room = candidates[0];
        } catch (_) {}
      }
      if (!master || !room || !room.gmlteam0 || !room.gmlteam1 ||
          !Array.isArray(choices) || !choices.length) {
        console.warn("[RBC27 exhibition] Uniform menu missing references; keeping room alive");
        return;
      }
      if (g.rbCollegeExhibitionKitUpdating) return;
      trace("exhibition.uniform.begin",{
        side:entry[0],previous:master[key],next:root.rb_uni_next(master[key],choices),
        choices:choices.length,room:!!room,source:String(entry[1]?
          room.gmlteam0_filename:room.gmlteam1_filename).slice(0,120)});
      g.rbCollegeExhibitionKitUpdating = true;
      var previous = master[key];
      try {
        var next = rb_uni_next(master[key], choices);
        var team = entry[1] ? room.gmlteam0 : room.gmlteam1;
        var source = entry[1] ? room.gmlteam0_filename : room.gmlteam1_filename;
        if (!team || team === -4 || !source) {
          console.warn("[RBC27 exhibition] Uniform team/file missing; keeping room alive");
          return;
        }
        master[key] = next;
        trace("exhibition.uniform.apply.begin",{side:entry[0],selected:next,
          kit:next>=2?next:entry[1]?(next===0?1:0):next});
        rb_uni_prematch_apply(inst, other, team, entry[4], entry[5],
          entry[1], source, true);
        trace("exhibition.uniform.apply.complete",{side:entry[0],selected:next});
        if(next>=10)armDrawProbe("uniform");
      } catch (err) {
        trace("exhibition.uniform.error",{side:entry[0],
          message:String(err&&err.stack||err).slice(0,600)});
        console.error("[RBC27 exhibition] Uniform selection failed safely", err);
        // Keep the last valid kit when the alternate preview fails.
        master[key] = previous;
      } finally {
        g.rbCollegeExhibitionKitUpdating = false;
      }
    };
  });

  registerScript(744,"gml_Script_btn_click_Uniform_Away");
  registerScript(746,"gml_Script_btn_click_Uniform_Home");

  // A literal 0 can be treated as an unset color by the renderer; make
  // black a visually identical 3/255 near-black before it reaches the
  // packed-color and per-channel paths (helmets, sleeves, socks, pants, etc).
  function isBlackHex(hex) {
    var code = String(hex == null ? "" : hex).trim()
      .replace(/^(?:\$|#|0X)/i, "").toUpperCase();
    return /^0{1,6}$/.test(code) || /^0(?:\.0+)?E\+?0+$/.test(code);
  }
  if (typeof root.gml_Script_s_hex_string_to_col === "function") {
    var originalHexToCol = root.gml_Script_s_hex_string_to_col;
    root.gml_Script_s_hex_string_to_col = function (inst, other, hex) {
      return originalHexToCol.call(this, inst, other,
        isBlackHex(hex) ? "$030303" : hex);
    };
  }
  if (typeof root.gml_Script_s_convert_uniform_colour === "function") {
    var originalUniformConvert = root.gml_Script_s_convert_uniform_colour;
    root.gml_Script_s_convert_uniform_colour = function (inst, other, colors, hex) {
      var result = originalUniformConvert.call(this, inst, other,
        colors, isBlackHex(hex) ? "$030303" : hex, arguments[4]);
      if (isBlackHex(hex) && Array.isArray(result) && result.length >= 3) {
        var nearBlack = 3 / (Number(arguments[4]) || 256);
        result[0] = nearBlack;
        result[1] = nearBlack;
        result[2] = nearBlack;
      }
      return result;
    };
  }
  registerScript(2636,"gml_Script_s_hex_string_to_col");
  registerScript(1443,"gml_Script_s_convert_uniform_colour");

  // When a click completes but the renderer freezes next frame, a click
  // try/catch cannot see it. Probe only the FIRST few relevant draw calls
  // after the action. Each begin marker is saved BEFORE entering native code,
  // so a frozen renderer leaves a useful last-known stage after restart.
  var drawProbes={};
  function armDrawProbe(kind) {
    // Separate budgets: parent button draws must not consume the team-card
    // marker before the first SWAC team card is reached.
    if(kind==="swac") {
      drawProbes["swac:button"]=1;
      drawProbes["swac:team"]=2;
      drawProbes["swac:panel"]=2;
      drawProbes["swac:step"]=12;
      drawProbes["swac:badHandle"]=3;
      swacStepSeen={};
    } else {
      drawProbes["uniform:shader"]=2;
      drawProbes["uniform:prematch"]=1;
      drawProbes["uniform:exhibition"]=1;
    }
    trace("render.probe.armed",{kind:kind});
  }
  // The SWAC click returns successfully, so the freeze occurs later in
  // GameMaker's frame/event handling. Probe the FIRST real team-button Step
  // events (which execute before DrawGUI) without changing any button logic.
  var swacStepSeen={};
  [["obj_button","gml_Object_obj_button_Step_0"],
   ["obj_button_9s","gml_Object_obj_button_9s_Step_0"]]
   .forEach(function(entry) {
    var nativeButtonStep=root[entry[1]];
    if(typeof nativeButtonStep!=="function")return;
    root[entry[1]]=function(inst,other) {
      var uid=Number(inst&&inst.gmluid);
      var probe=drawProbes["swac:step"]>0 &&
        uid>=274 && uid<=285 && !swacStepSeen[uid];
      if(probe) {
        swacStepSeen[uid]=true;
        drawProbes["swac:step"]--;
        trace("SWAC.button.step.begin",{uid:uid,kind:entry[0],
          text:String(inst.gmltext||"").slice(0,50),active:!!inst.gmlactive,
          action:inst.gmlonClickAction});
      }
      try {
        var result=nativeButtonStep.apply(this,arguments);
        if(probe)trace("SWAC.button.step.complete",{uid:uid});
        return result;
      } catch(err) {
        trace("SWAC.button.step.error",{uid:uid,kind:entry[0],
          message:String(err&&err.stack||err).slice(0,600)});
        throw err;
      }
    };
    var objs=root.JSON_game&&root.JSON_game.GMObjects;
    if(Array.isArray(objs))objs.forEach(function(obj){
      if(obj&&obj.pName===entry[0])
        obj.StepNormalEvent=root[entry[1]];
    });
  });

  // A missing native instance handle is the leading explanation for the
  // GameMaker '_Tp1(... undefined)' error. Trace its caller before the native
  // resolver gets stuck, but do not manufacture a fake instance.
  if(typeof root.yyInst==="function") {
    var nativeYYInst=root.yyInst,swacBadHandleLogs=0;
    root.yyInst=function(inst,other,handle) {
      if((handle===undefined || handle===null) &&
          drawProbes["swac:badHandle"]>0 && swacBadHandleLogs<3) {
        swacBadHandleLogs++;
        drawProbes["swac:badHandle"]--;
        trace("SWAC.instance.missing",{
          caller:String((new Error()).stack||"").slice(0,650),
          instId:inst&&inst.id});
      }
      return nativeYYInst.apply(this,arguments);
    };
  }

  function probeDraw(kind,label,original,inst,other) {
    var key=kind+":"+label,armed=drawProbes[key]>0;
    if(armed) {
      drawProbes[key]--;
      trace("render."+label+".begin",{
        text:inst&&String(inst.gmltext||"").slice(0,64),
        offense:inst&&inst.gmloffense,defense:inst&&inst.gmldefense,
        type:inst&&inst.gmlbody_type});
    }
    try {
      var result=original.apply(this,[inst,other]);
      if(armed) trace("render."+label+".complete");
      return result;
    } catch(err) {
      trace("render."+label+".error",{
        message:String(err&&err.stack||err).slice(0,600)});
      throw err;
    }
  }
  function safeShaderUniformPreview(inst) {
    if(!inst)return;
    var m=getMaster(inst,null);
    if(!m || !(Number(m.gmlforce_uniform_sel1)===11 ||
               Number(m.gmlforce_uniform_sel2)===11))return;
    // Invalid channels reach WebGL shader uniforms on the FIRST post-click
    // frame. Never send NaN/Infinity or an uninitialized array to the GPU.
    var fields=["gmlhelmet","gmlmask","gmllogo","gmlshirt","gmlsleeve",
      "gmlpants","gmlpants_b","gmlstripe","gmlsocks1","gmlsocks2",
      "gmlcleats"];
    var repaired=[];
    fields.forEach(function(key){
      var val=inst[key],good=Array.isArray(val)&&val.length>=3;
      if(good)for(var i=0;i<3;i++) {
        if(!Number.isFinite(Number(val[i]))||
            Number(val[i])<0||Number(val[i])>1.01)good=false;
      }
      if(!good) {
        inst[key]=[0.2,0.2,0.2];
        repaired.push(key);
      }
    });
    if(repaired.length)trace("exhibition.uniform.shader.repaired",{
      fields:repaired});
  }
  [
    ["obj_button","DrawGUI","gml_Object_obj_button_Draw_64","swac","button"],
    ["obj_button_9s","DrawGUI","gml_Object_obj_button_9s_Draw_64","swac","button"],
    ["obj_button_team","DrawGUIEnd","gml_Object_obj_button_team_Draw_75",
      "swac","team"],
    ["obj_uniform","DrawGUI","gml_Object_obj_uniform_Draw_64",
      "uniform","shader"],
    ["obj_prematch","DrawGUI","gml_Object_obj_prematch_Draw_64",
      "uniform","prematch"],
    ["obj_rm_exhibition","DrawGUI","gml_Object_obj_rm_exhibition_Draw_64",
      "uniform","exhibition"]
  ].forEach(function(item){
    var original=root[item[2]];
    if(typeof original!=="function")return;
    root[item[2]]=function(inst,other){
      if(item[0]==="obj_uniform")safeShaderUniformPreview(inst);
      if(item[0]==="obj_button_team" && drawProbes["swac:team"]>0 &&
         inst) {
        // Native sprite selection must never receive NaN/infinite team
        // star ratings. Clamp only SWAC's suspect first-frame cards.
        ["gmloffense","gmldefense"].forEach(function(k){
          var rating=Number(inst[k]);
          if(!Number.isFinite(rating)||rating<0||rating>10) {
            trace("SWAC.teamCard.invalidRating",{field:k,value:String(inst[k])});
            inst[k]=Number.isFinite(rating)?Math.max(0,Math.min(10,rating)):0;
          }
        });
      }
      if(drawProbes[item[3]+":"+item[4]]>0 &&
          (item[3]!=="swac" || item[4]!=="button" ||
           (Number(inst&&inst.gmluid)>=274 && Number(inst&&inst.gmluid)<=285)))
        return probeDraw.call(this,item[3],item[4],original,inst,other);
      return original.apply(this,arguments);
    };
    var objects=root.JSON_game&&root.JSON_game.GMObjects;
    if(Array.isArray(objects))objects.forEach(function(obj){
      if(obj&&obj.pName===item[0])obj[item[1]]=root[item[2]];
    });
  });

  // League-roster panels render through a script rather than a GUI object
  // event. Mark its first draw after SWAC is selected as well.
  if(typeof root.gml_Script_s_co_division_draw_gui==="function") {
    var originalDivisionDraw=root.gml_Script_s_co_division_draw_gui;
    root.gml_Script_s_co_division_draw_gui=function(inst,other) {
      if(drawProbes["swac:panel"]>0)
        return probeDraw.call(this,"swac","panel",originalDivisionDraw,
          inst,other);
      return originalDivisionDraw.apply(this,arguments);
    };
    // League panels call it through the engine's script table
    // (gmlaction_draw_gui), so point that entry at the wrapper too; otherwise
    // later owners of this script never run for the panels.
    var divisionScripts=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(divisionScripts))for(var ds=0;ds<divisionScripts.length;ds++)
      if(divisionScripts[ds]===originalDivisionDraw)divisionScripts[ds]=root.gml_Script_s_co_division_draw_gui;
    if(root.RBC27&&root.RBC27.layer)root.RBC27.layer("s_co_division_draw_gui",'dynasty/dynasty-startup-fix',originalDivisionDraw);
  }

  // Current college job-offers and league-roster screens use these DYNAMIC
  // conference callbacks, not the legacy 16-button handlers above.
  // SWAC is conference uid 33 with six teams in each of two divisions.
  function conferenceUid(value,inst,other) {
    var n=Number(value);
    if(Number.isFinite(n))return n;
    try {
      var obj=root.yyInst(inst,other,value);
      if(obj) {
        n=Number(obj.gmluid);
        if(Number.isFinite(n))return n;
        n=Number(obj.gmlconference);
        if(Number.isFinite(n))return n;
      }
    } catch (_) {}
    return -1;
  }
  // The stock team-list routine already supports any number of members
  // and builds a proper GameMaker array. Keep that native array identity:
  // returning a hand-assembled JS array here can break later menu consumers.
  // Validate and trace the returned rows instead of reimplementing it.
  if(typeof root.gml_Script_s_get_team_list==="function") {
    var originalGetTeamList=root.gml_Script_s_get_team_list;
    root.gml_Script_s_get_team_list=function(inst,other,conference,division) {
      if(conferenceUid(conference,inst,other)!==33)
        return originalGetTeamList.apply(this,arguments);
      var rows=originalGetTeamList.apply(this,arguments);
      if(!Array.isArray(rows) || rows.length>32) {
        trace("SWAC.getTeamList.invalid",{division:division,
          length:rows&&rows.length});
        return typeof root.__yy_gml_array_create==="function" ?
          root.__yy_gml_array_create([]):[];
      }
      trace("SWAC.getTeamList.complete",{division:division,
        count:rows.length,source:"native"});
      return rows;
    };
    if(root.RBC27?.layer)root.RBC27.layer('s_get_team_list','dynasty/dynasty-startup-fix',originalGetTeamList);
    registerScript(619,"gml_Script_s_get_team_list");
  }
  [
    ["gml_Script_s_choose_team_btn_conference",2402,0],
    ["gml_Script_s_choose_team_refresh_conference",2396,1],
    ["gml_Script_s_choose_team_create_team_buttons",2407,2],
    ["gml_Script_s_choose_team_conference_mode",2412,1],
    ["gml_Script_s_league_btn_conference",69,0],
    ["gml_Script_s_league_create_conference_panels",70,1],
    ["gml_Script_s_league_create_conference_division",73,3]
  ].forEach(function(hook) {
    var name=hook[0], original=root[name];
    if(typeof original!=="function")return;
    root[name]=function(inst,other) {
      var id=hook[2]===3?conferenceUid(arguments[2],inst,other):
        hook[2]===2?conferenceUid(arguments[2],inst,other):
        hook[2]===0?conferenceUid(inst&&inst.gmlconference,inst,other):
        conferenceUid(inst&&inst.gmlconference,inst,other);
      // For nested callbacks, the room often holds the selected conference.
      if(id!==33) {
        try {
          var room=root.global&&root.global.gmlrm;
          if(room && typeof root.yyInst==="function") {
            var obj=root.yyInst(inst,other,room);
            id=conferenceUid(obj&&obj.gmlconference,inst,other);
          }
        } catch (_) {}
      }
      if(name==="gml_Script_s_choose_team_btn_conference" ||
         name==="gml_Script_s_league_btn_conference")
        trace("conference.click",{handler:name,uid:id,
          raw:inst&&String(inst.gmlconference).slice(0,80)});
      if(id!==33)return original.apply(this,arguments);
      trace("SWAC."+name+".begin",{conference:id,mode:inst&&inst.gmlmode});
      try {
        var result=original.apply(this,arguments);
        trace("SWAC."+name+".complete",{conference:id});
        if(name==="gml_Script_s_choose_team_conference_mode" ||
           name==="gml_Script_s_league_btn_conference")
          armDrawProbe("swac");
        return result;
      } catch(err) {
        trace("SWAC."+name+".error",{message:String(err&&err.stack||err).slice(0,600)});
        console.error("[RBC27 SWAC] Prevented menu exception",name,err);
        return name==="gml_Script_s_choose_team_create_team_buttons"?[]:undefined;
      }
    };
    registerScript(hook[1],name);
  });
})(typeof window !== "undefined" ? window : null);



/* RBC27 prematch presentation: small muted school name above large mascot.
 * Keep all native prematch drawing (uniform controls, records, star ratings).
 * Intercept only the two name draw calls, using uid -> teamtext in lookup.csv.
 */
(function (root) {
  "use strict";
  if (!root || root.__rbc27PrematchMascotsInstalled) return;
  var objects = root.JSON_game && root.JSON_game.GMObjects;
  var prematch = Array.isArray(objects) &&
    objects.find(function (o) { return o && o.pName === "obj_prematch"; });
  if (!prematch || typeof prematch.DrawGUI !== "function" ||
      typeof prematch.CreateEvent !== "function") {
    console.warn("[RBC27 prematch] Native menu object not found.");
    return;
  }
  var namesByUid = Object.create(null);
  var lookupRequest = null;
  function loadLookup() {
    if (lookupRequest) return lookupRequest;
    lookupRequest = fetch("html5game/v2/lookup.csv").then(function (response) {
      if (!response.ok) throw new Error("lookup.csv HTTP " + response.status);
      return response.text();
    }).then(function (csv) {
      var rows = csv.replace(/^\uFEFF/, "").split(/\r?\n/);
      var delimiter = rows[0].indexOf("\t") >= 0 ? "\t" : ",";
      var header = rows.shift().split(delimiter).map(function (s) {
        return s.trim().toLowerCase();
      });
      var uidCol = header.indexOf("uid");
      var nameCol = header.indexOf("name");
      var mascotCol = header.indexOf("teamtext");
      if (uidCol < 0 || nameCol < 0 || mascotCol < 0)
        throw new Error("lookup.csv requires uid, name and teamtext");
      rows.forEach(function (row) {
        if (!row.trim()) return;
        var cells = row.split(delimiter);
        var uid = Number(cells[uidCol]);
        if (!Number.isInteger(uid)) return;
        namesByUid[uid] = {
          name: String(cells[nameCol] || "").trim(),
          mascot: String(cells[mascotCol] || "").trim()
        };
      });
    }).catch(function (error) {
      console.warn("[RBC27 prematch] Mascot names unavailable; using school names", error);
    });
    return lookupRequest;
  }
  function isCollege(inst, other) {
    if (typeof root.gml_Script_s_is_co_mode !== "function") return false;
    try { return !!root.gml_Script_s_is_co_mode(inst, other); }
    catch (_) { return false; }
  }
  function fittedText(originalText, inst, other, x, y, value, maxWidth) {
    var width = root.gml_Script_string_hd_width(inst, other, value);
    var scale = Number(width) > maxWidth ? maxWidth / width : 1;
    if (scale < 1) {
      var base = root.global.gmlhd_fonts ? 0.25 : 1;
      root.draw_text_transformed(x, y, value, base * scale, base * scale, 0);
    } else {
      originalText(inst, other, x, y, value);
    }
  }
  function drawIdentity(inst, other, side, x, y, originalName, originalText, guiWidth) {
    var team = side === 0 ? inst.gmlteam0 : inst.gmlteam1;
    var uid = Number(root.ds_map_find_value(team, "uid"));
    var info = root.RBC27HighSchoolDynasty?.team(uid) || namesByUid[uid];
    var mascot = info && info.mascot ? info.mascot : "";
    // Original label retains the game's ranking prefixes and renamed schools.
    var school = String(originalName || (info && info.name) || "");
    var maxWidth = guiWidth * 0.38;
    var oldFont = root.draw_get_font();
    var oldColor = root.draw_get_color();
    var oldH = root.draw_get_halign();
    var oldV = root.draw_get_valign();
    try {
      root.draw_set_halign(1);
      root.draw_set_valign(1);
      if (mascot) {
        root.draw_set_font(root.global.gmlfnt_small_flex);
        root.draw_set_color(0xB8B8B8);
        fittedText(originalText, inst, other, x, y - 10,
          String(school).toUpperCase(), maxWidth);
        root.draw_set_font(root.global.gmlfnt_flex);
        root.draw_set_color(0xFFFFFF);
        fittedText(originalText, inst, other, x, y + 1,
          String(mascot).toUpperCase(), maxWidth);
      } else {
        // Non-team entries and the first frame while the CSV loads.
        root.draw_set_font(root.global.gmlfnt_flex);
        root.draw_set_color(0xFFFFFF);
        fittedText(originalText, inst, other, x, y,
          String(school).toUpperCase(), maxWidth);
      }
    } finally {
      root.draw_set_font(oldFont);
      root.draw_set_color(oldColor);
      root.draw_set_halign(oldH);
      root.draw_set_valign(oldV);
    }
  }
  var nativeCreate = prematch.CreateEvent;
  prematch.CreateEvent = function (inst, other) {
    if (isCollege(inst, other)) loadLookup();
    return nativeCreate.apply(this, arguments);
  };
  var nativeDraw = prematch.DrawGUI;
  prematch.DrawGUI = function (inst, other) {
    if (!inst || !inst.gmlteam0 || !inst.gmlteam1 ||
        !Array.isArray(inst.gmlname) || !isCollege(inst, other)) {
      return nativeDraw.apply(this, arguments);
    }
    var originalText = root.gml_Script_draw_hd_text;
    if (typeof originalText !== "function") return nativeDraw.apply(this, arguments);
    var guiWidth = root.display_get_gui_width();
    var nameY = root.display_get_gui_height() * 0.65;
    // The original function draws the names at x=.24/.76 of GUI width,
    // y=.65 of GUI height. Only replace those two calls, not other text.
    root.gml_Script_draw_hd_text = function (sourceInst, sourceOther, x, y, value) {
      if (sourceInst === inst && Math.abs(Number(y) - nameY) < 0.6) {
        var side = Math.abs(Number(x) - guiWidth * 0.24) < 0.6 ? 0 :
                   Math.abs(Number(x) - guiWidth * 0.76) < 0.6 ? 1 : -1;
        if (side >= 0 &&
            String(value) === String(inst.gmlname[side]).toUpperCase()) {
          return drawIdentity(inst, other, side, x, y, value,
            originalText, guiWidth);
        }
      }
      return originalText.apply(this, arguments);
    };
    try { return nativeDraw.apply(this, arguments); }
    finally { root.gml_Script_draw_hd_text = originalText; }
  };
  root.__rbc27PrematchMascotsInstalled = true;
  console.info("[RBC27 prematch] School-and-mascot labels enabled.");
})(typeof window !== "undefined" ? window : null);


