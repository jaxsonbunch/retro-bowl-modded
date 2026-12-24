// Crash reports that players copy and paste into Discord.
//
// When iOS runs out of memory it kills the page's web process and Safari
// reloads the page. No JavaScript runs at that moment, so the crash itself
// can't be caught. Instead, the page writes a small heartbeat to localStorage
// every few seconds while it is visible, and marks it "clean" whenever the
// page is hidden or closed normally. If the next launch finds a heartbeat that
// is not clean and is recent, the previous session died while on screen, and
// the heartbeat says where it was.
//
// Nothing is sent anywhere. The report is kept on the device (last 5) and the
// player can copy or share it. It holds no save data, names or identifiers.
(function () {
  "use strict";
  if (window.RBC27CrashReport) return;

  var KEY = "rbc27-crash-hb", LOG = "rbc27-crash-log", POST = "rbc27-postgame-checkpoint";
  var BEAT_MS = 2000;
  // A reload within this window of the last heartbeat counts as a crash.
  // Longer gaps are usually the app being closed from the app switcher.
  var CRASH_GAP_MS = 10 * 60 * 1000;
  var MAX_LOG = 5;

  function read(key) {
    try { return JSON.parse(window.localStorage.getItem(key) || "null"); } catch (_) { return null; }
  }
  function write(key, value) {
    try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (_) {}
  }
  function clip(value, n) { return String(value == null ? "" : value).slice(0, n); }

  function device() {
    var ua = navigator.userAgent || "";
    var touchMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
    var shortSide = Math.min(screen.width || 0, screen.height || 0);
    // A touch "Mac" is an iPhone or iPad with Request Desktop Website on.
    // Its user agent hides the iOS version, so tell them apart by screen.
    var platform = /iPhone/.test(ua) || (touchMac && shortSide && shortSide < 500) ? "iPhone" :
      /iPad/.test(ua) || touchMac ? "iPad" :
      /Android/.test(ua) ? "Android" : /Macintosh/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" :
      /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "Other";
    var m = ua.match(/OS (\d+)[_.](\d+)(?:[_.](\d+))? like Mac OS X/) || ua.match(/Android (\d+(?:\.\d+)?)/) ||
      ua.match(/Windows NT (\d+\.\d+)/) || ua.match(/Mac OS X (\d+)[_.](\d+)/);
    var os = touchMac ? "" : m ? m.slice(1).filter(Boolean).join(".") : "";
    var browser = /CriOS/.test(ua) ? "Chrome iOS" : /FxiOS/.test(ua) ? "Firefox iOS" : /EdgiOS|Edg\//.test(ua) ? "Edge" :
      /OPR\//.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung" : /; wv\)/.test(ua) ? "Android WebView" :
      /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Other";
    var standalone = navigator.standalone === true ||
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
    var w = Math.round(Math.max(screen.width || 0, screen.height || 0));
    var h = Math.round(Math.min(screen.width || 0, screen.height || 0));
    return { platform: platform, os: os, desktopMode: touchMac, engine: engineFloor(), browser: browser, standalone: !!standalone,
      screen: w + "x" + h, dpr: Math.round((window.devicePixelRatio || 1) * 100) / 100 };
  }

  // Rough WebKit/Safari version from features, for when the user agent
  // doesn't say (desktop mode) or lies.
  function engineFloor() {
    try {
      if (typeof Promise.withResolvers === "function") return "17.4+";
      if (typeof Set.prototype.union === "function") return "17+";
      if (typeof Array.prototype.toSorted === "function") return "16+";
      if (typeof structuredClone === "function") return "15.4+";
      if (typeof WeakRef === "function") return "14.5+";
      return "<14.5";
    } catch (_) { return "?"; }
  }

  // ---------------------------------------------------------------- memory
  // Safari exposes no memory API, so count the big allocations ourselves:
  // WebGL textures (GameMaker texture pages, field atlas, logos) and 2D
  // canvases. Bytes are width x height x 4, the decoded size.
  var mem = { tex: new Map(), texSeq: 0, canvases: [], stalls: 0, worstStall: 0, worstRecent: 0, recentAt: 0, frameCount: 0, frameMs: 0, fps: null };
  (function hookWebGL() {
    var protos = [window.WebGLRenderingContext, window.WebGL2RenderingContext]
      .filter(Boolean).map(function (C) { return C.prototype; });
    protos.forEach(function (P) {
      var create = P.createTexture, del = P.deleteTexture, upload = P.texImage2D;
      if (!create || !upload) return;
      P.createTexture = function () {
        var t = create.call(this);
        if (t) { t.__rbcId = ++mem.texSeq; mem.tex.set(t.__rbcId, 0); }
        return t;
      };
      P.deleteTexture = function (t) {
        if (t && t.__rbcId) mem.tex.delete(t.__rbcId);
        return del.call(this, t);
      };
      P.texImage2D = function () {
        try {
          var a = arguments, w = 0, h = 0;
          if (a.length >= 9) { w = a[3]; h = a[4]; }
          else if (a[5]) { var src = a[5]; w = src.naturalWidth || src.videoWidth || src.width || 0; h = src.naturalHeight || src.videoHeight || src.height || 0; }
          var bound = this.getParameter(this.TEXTURE_BINDING_2D);
          if (bound && bound.__rbcId && w && h) mem.tex.set(bound.__rbcId, w * h * 4);
        } catch (_) {}
        return upload.apply(this, arguments);
      };
    });
  })();
  // Web Audio: count decoded sound data (decoded audio is raw PCM, far
  // bigger than the .ogg) and name the file when a decode fails. The game
  // fetches sounds with XHR as ArrayBuffers, so remember each buffer's URL.
  mem.audio = { decodes: 0, bytes: 0, fails: 0 };
  var audioUrls = typeof WeakMap === "function" ? new WeakMap() : null;
  var notedReasons = typeof WeakSet === "function" ? new WeakSet() : null;
  (function hookAudio() {
    if (!audioUrls) return;
    var XP = window.XMLHttpRequest && XMLHttpRequest.prototype;
    if (XP && XP.open) {
      var xopen = XP.open;
      XP.open = function (method, url) {
        var xhr = this;
        try {
          xhr.addEventListener("load", function () {
            try {
              if (xhr.responseType === "arraybuffer" && xhr.response) audioUrls.set(xhr.response, String(url));
            } catch (_) {}
          });
        } catch (_) {}
        return xopen.apply(this, arguments);
      };
    }
    var seen = [];
    [window.BaseAudioContext, window.AudioContext, window.webkitAudioContext].forEach(function (C) {
      var P = C && C.prototype;
      if (!P || !Object.prototype.hasOwnProperty.call(P, "decodeAudioData") || seen.indexOf(P) >= 0) return;
      seen.push(P);
      var decode = P.decodeAudioData;
      P.decodeAudioData = function (data, ok, fail) {
        var url = "", size = 0;
        try { url = audioUrls.get(data) || ""; size = data ? data.byteLength : 0; } catch (_) {}
        var noted = false;
        function onFail(e) {
          if (noted) return;
          noted = true;
          mem.audio.fails++;
          if (e && typeof e === "object" && notedReasons) notedReasons.add(e);
          var name = url ? url.split(/[?#]/)[0].split("/").pop() : "unknown sound";
          recordError("Audio decode failed: " + clip(name, 60) + " (" + Math.round(size / 1024) + " KB): " +
            ((e && e.message) || e || "no reason"), "", 0);
        }
        function onOk(buf) {
          try { mem.audio.decodes++; mem.audio.bytes += buf.length * buf.numberOfChannels * 4; } catch (_) {}
        }
        var p = decode.call(this,
          data,
          function (buf) { onOk(buf); if (ok) return ok.apply(this, arguments); },
          function (e) { onFail(e); if (fail) return fail.apply(this, arguments); });
        if (p && typeof p.then === "function") {
          p.then(function (buf) { if (!ok) onOk(buf); }, onFail);
        }
        return p;
      };
    });
  })();
  if (typeof WeakRef === "function") {
    var createElement = Document.prototype.createElement;
    Document.prototype.createElement = function (tag) {
      var el = createElement.apply(this, arguments);
      if (typeof tag === "string" && tag.toLowerCase() === "canvas") {
        mem.canvases.push(new WeakRef(el));
        if (mem.canvases.length > 400) mem.canvases = mem.canvases.filter(function (r) { return r.deref(); });
      }
      return el;
    };
  }
  // Frame stalls: memory pressure on iOS usually shows up as long pauses
  // (purges, GC, texture eviction) just before the page is killed.
  (function watchFrames() {
    var last = 0;
    function frame(t) {
      if (last && document.visibilityState === "visible") {
        var gap = t - last;
        if (gap > 0) { mem.frameCount++; mem.frameMs += gap; }
        if (gap > 250) {
          mem.stalls++;
          mem.worstStall = Math.max(mem.worstStall, gap);
          mem.worstRecent = Math.max(mem.worstRecent, gap);
          mem.recentAt = Date.now();
        }
      }
      last = t;
      if (Date.now() - mem.recentAt > 30000) mem.worstRecent = 0;
      window.requestAnimationFrame(frame);
    }
    // Frames stop while the app is in the background or the screen is
    // locked; don't count that pause as a stall.
    document.addEventListener("visibilitychange", function () { last = 0; });
    window.addEventListener("pageshow", function () { last = 0; });
    window.requestAnimationFrame(frame);
  })();
  // A throttled display can still be simulating at full speed. Sample the
  // runner's existing counters here, without another timer or network call.
  var stepSample = null;
  function simulationRate() {
    var p = window.__RBC27Perf;
    if (!p || !Number.isFinite(p.gameFrames) || document.visibilityState !== "visible") {
      stepSample = null;
      return null;
    }
    var now = Date.now(), prior = stepSample;
    if (prior && now >= prior.at && now - prior.at < 500) return prior.rate;
    var rate = prior && now > prior.at && now - prior.at <= BEAT_MS * 3 && p.gameFrames >= prior.ticks ?
      Math.round(1000 * (p.gameFrames - prior.ticks) / (now - prior.at)) : null;
    stepSample = {at:now, ticks:p.gameFrames, rate:rate};
    return rate;
  }
  function memorySnapshot() {
    if (mem.frameMs >= 500) mem.fps = Math.round(mem.frameCount * 1000 / mem.frameMs);
    mem.frameCount = 0; mem.frameMs = 0;
    var texBytes = 0, big = 0;
    mem.tex.forEach(function (b) { texBytes += b; if (b >= 4194304) big++; });
    var cv = 0, cvBytes = 0;
    mem.canvases.forEach(function (r) {
      var el = r.deref();
      if (el) { cv++; cvBytes += (el.width || 0) * (el.height || 0) * 4; }
    });
    var game = document.getElementById("canvas");
    return {
      textures: mem.tex.size, texMB: Math.round(texBytes / 1048576), bigTextures: big,
      canvases: typeof WeakRef === "function" ? cv : null, canvasMB: typeof WeakRef === "function" ? Math.round(cvBytes / 1048576) : null,
      gameCanvas: game ? game.width + "x" + game.height : "",
      audioDecodes: mem.audio.decodes, audioMB: Math.round(mem.audio.bytes / 1048576), audioFails: mem.audio.fails,
      fps: mem.fps, gameHz: simulationRate(), stalls: mem.stalls, worstStallMs: Math.round(mem.worstStall), recentStallMs: Math.round(mem.worstRecent)
    };
  }

  // Read-only engine telemetry. The compiled export uses _r41 pools with
  // _q8 live count and _Vk backing slots. Read them, never enumerate the
  // whole heap, retain a game object, or wrap hot allocation/recording calls.
  // If a future export renames these internals, report unavailable.
  var POOLS = {maps:"_c7", lists:"_Ek", grids:"_qj", buffers:"_bO",
    surfaces:"_cs", stacks:"_Sl", queues:"_Rl", priorities:"_El"};
  var HISTORY_MS = 15000, HISTORY_MAX = 8, MATCH_MAX = 12;
  var history = [], matchHistory = [], peaks = {}, lastSampleAt = 0;
  function numeric(v) { return typeof v === "number" && Number.isFinite(v) ? v : null; }
  function poolCounts() {
    var out = {};
    Object.keys(POOLS).forEach(function (key) {
      var p = window[POOLS[key]];
      if (!p || !Array.isArray(p._Vk) || typeof p._E5 !== "function" ||
          typeof p._Gf !== "function" || numeric(p._q8) == null) return;
      out[key] = p._q8;
      out[key + "Slots"] = p._Vk.length;
    });
    return out;
  }
  // Bounded read of buffer/surface sizes, not total process or GPU memory.
  // A partial scan is explicitly labelled; no estimate is extrapolated.
  function poolBytes(key, size) {
    var p = window[POOLS[key]];
    if (!p || !Array.isArray(p._Vk) || typeof p._E5 !== "function") return null;
    var n = Math.min(p._Vk.length, 512), bytes = 0;
    for (var i = 0; i < n; i++) {
      var item = p._Vk[i];
      if (item != null) bytes += Math.max(0, numeric(size(item)) || 0);
    }
    return {kb:Math.round(bytes/1024), partial:p._Vk.length > n};
  }
  // Attribute live maps to known owning lists. Never destroy or retain
  // engine objects here. Scan on room transitions / history samples only;
  // unclassified maps are not automatically leaks or temporary allocations.
  var ownership = null, ownershipAt = 0, ownershipRoom = null;
  function mapOwnership(master, cont, total, room) {
    var now = Date.now();
    if (ownership && room === ownershipRoom && now - ownershipAt < HISTORY_MS) return ownership;
    ownershipAt = now; ownershipRoom = room;
    if (!master || numeric(total) == null || typeof window.ds_exists !== "function") return ownership = null;
    var groups = {}, seen = new Set(), lists = new Set(), budget = 16000, partial = false;
    function scan(name, id) {
      if (id == null || lists.has(id) || !window.ds_exists(id, 2)) return;
      lists.add(id);
      var size = window.ds_list_size(id), count = 0;
      for (var i = 0; i < size; i++) {
        if (budget-- <= 0) { partial = true; break; }
        var map = window.ds_list_find_value(id, i);
        if (!seen.has(map) && window.ds_exists(map, 1)) { seen.add(map); count++; }
      }
      groups[name] = (groups[name] || 0) + count;
    }
    try {
      scan("teams", master.gmlteamlist);
      scan("schedule", master.gmlschedule);
      scan("fixtures", master.gmlfixturelist);
      scan("players", master.gmlroster);
      scan("staff", master.gmlstafflist);
      scan("history", master.gmlhistory);
      scan("news", master.gmlnewslist);
      if (cont && Array.isArray(cont.gmlteam_roster))
        cont.gmlteam_roster.forEach(function (id) { scan("matchPlayers", id); });
      groups.unattributed = Math.max(0, total - seen.size);
      return ownership = {counts:groups, partial:partial};
    } catch (_) { return ownership = null; }
  }
  function engineSnapshot(room) {
    var out = {};
    try {
      out = poolCounts();
      out.bufferSize = poolBytes("buffers", function (b) { return b._iX2; });
      out.surfaceSize = poolBytes("surfaces", function (b) { return (b.__c || 0) * (b._0d || 0) * 4; });
      var R = window.RBC27, g = window.global, master = R && R.master && R.master();
      var cont = R && R.controller && R.controller();
      var career = window.RBC27Career;
      if (R && R.online && R.online()) out.mode = "H2H";
      else if (g && (g.gmlexhibition || g.rbCollegeExhibition)) out.mode = "Exhibition";
      else if (master && career && career.inCareerSave && career.inCareerSave()) out.mode = "Career";
      else if (master && master.gmlco_mode) out.mode = master.rbHS ? "HS Dynasty" : "Dynasty";
      if (master && (out.mode === "Dynasty" || out.mode === "HS Dynasty" || out.mode === "Career")) {
        out.year = numeric(master.gmlyear);
        out.week = numeric(master.gmlweek);
      }
      if (room === "rm_match" && cont) out.state = numeric(cont.gmlstate);
      out.mapOwnership = mapOwnership(master, room === "rm_match" ? cont : null, out.maps, room);
      if (room === "rm_match" && typeof window.GetWithArray === "function" &&
          typeof window.YYASSET_REF === "function" && typeof window.rb_replay_count === "function") {
        // obj_matchob and its children own the native 300-frame replay lists.
        var obs = window.GetWithArray(window.YYASSET_REF(0x0000006a));
        if (Array.isArray(obs)) {
          out.matchObjects = obs.length;
          out.replayLists = 0; out.replayFrames = 0; out.replayMax = 0;
          var cap = Math.min(obs.length, 512);
          for (var i = 0; i < cap; i++) {
            var ob = obs[i];
            if (!ob || ob.gmlmy_replay == null || ob.gmlmy_replay === -1) continue;
            var count = window.rb_replay_count(ob);
            if (numeric(count) == null || count < 0) continue;
            out.replayLists++; out.replayFrames += count;
            out.replayMax = Math.max(out.replayMax, count);
          }
          if (obs.length > cap) out.replayPartial = true;
        }
      }
    } catch (_) { out.incomplete = true; }
    return out;
  }
  function rememberPeak(key, value) {
    if (numeric(value) != null && (peaks[key] == null || value > peaks[key])) peaks[key] = value;
  }
  function sampleResources(t, room, changed, heap, memory) {
    var e = engineSnapshot(room);
    Object.keys(e).forEach(function (key) {
      if (/^(maps|lists|grids|buffers|surfaces|stacks|queues|priorities)(Slots)?$/.test(key) ||
          /^(matchObjects|replayLists|replayFrames|replayMax)$/.test(key)) rememberPeak(key, e[key]);
    });
    rememberPeak("heapMB", heap);
    rememberPeak("texMB", memory.texMB);
    rememberPeak("canvasMB", memory.canvasMB);
    rememberPeak("textures", memory.textures);
    rememberPeak("canvases", memory.canvases);
    var point = {s:Math.round((t-startedAt)/1000), game:matches, room:room,
      engine:e, heapMB:heap, texMB:memory.texMB, canvasMB:memory.canvasMB,
      stalls:memory.stalls};
    if (!history.length || changed || t-lastSampleAt >= HISTORY_MS) {
      history.push(point);
      if (history.length > HISTORY_MAX) history.shift();
      lastSampleAt = t;
    }
    if (changed && /^(rm_pre_match|rm_match|rm_post_match|rm_home)$/.test(room || "")) {
      matchHistory.push(point);
      if (matchHistory.length > MATCH_MAX) matchHistory.shift();
    }
    return point;
  }

  function roomName() {
    try {
      var id = g_pBuiltIn.get_current_room();
      var name = typeof room_get_name === "function" ? room_get_name(id) : "";
      return { id: Number(id), name: clip(name || id, 40) };
    } catch (_) { return null; }
  }

  var startedAt = Date.now();
  var sid = Math.random().toString(36).slice(2, 10);
  var build = "";
  var errors = [];
  var rooms = [];          // last few distinct rooms visited this session
  var matches = 0;         // match-room entries this session
  var lastRoom = null;
  var roomSince = Date.now();
  var postgame = null;

  // Tiny local-only checkpoints, persisted synchronously before expensive
  // engine work: the normal heartbeat cannot run while that work is stuck.
  function postStep(stage, failed) {
    if (!postgame) return;
    postgame.stage = stage;
    postgame.t = Date.now();
    if (failed) postgame.failed = true;
    postgame.steps.push(stage);
    if (postgame.steps.length > 12) postgame.steps.shift();
    // Synchronous checkpoints survive termination inside a long native script.
    // Keep only numeric counts and elapsed time, never save or player data.
    try {
      var p = poolCounts();
      (postgame.resources || (postgame.resources = [])).push({
        stage:stage, ms:postgame.t-postgame.start, maps:p.maps, lists:p.lists,
        grids:p.grids, buffers:p.buffers, surfaces:p.surfaces
      });
      if (postgame.resources.length > 12) postgame.resources.shift();
    } catch (_) {}
    write(POST, postgame);
  }
  function finishPostgame() {
    if (!postgame || !postgame.pending || postgame.failed) return;
    postgame.pending = false;
    postStep("results room / save no longer pending");
  }
  function installPostgameTrace() {
    var R = window.RBC27;
    if (!R || !R.matchEnd) return;
    R.matchEnd.listen("platform/crash-report", {
      before: function () {
        var m = R.master();
        if (!m || !m.gmlco_mode || R.online() ||
            (window.global && (window.global.gmlexhibition || window.global.rbCollegeExhibition))) return;
        postgame = {sid:sid, start:Date.now(), t:Date.now(), pending:true, failed:false, steps:[]};
        postStep("final whistle / end_match");
      },
      after: function () { if (postgame && postgame.pending) postStep("end_match returned"); }
    });
    // Diagnostic layers only; preserve return values and propagate errors.
    // No save contents, player information, game rules or retry behavior change.
    [["s_update_stats","player stats"],["s_do_schedule","league schedule"],
     ["s_savegame","save serialization"]].forEach(function (entry) {
      var name = "gml_Script_" + entry[0], previous = window[name];
      if (typeof previous !== "function") return;
      var wrapper = function () {
        if (!postgame || !postgame.pending) return previous.apply(this, arguments);
        postStep(entry[1] + " started");
        // Only during the synchronous player-stat update: retain a short
        // list of missing known schema keys, never map IDs, values or names.
        // Optional fields may also appear; these are clues, not proof.
        var find = window.ds_map_find_value, missing = [], trace = entry[0] === "s_update_stats" && typeof find === "function";
        if (trace) window.ds_map_find_value = function (map, key) {
          var value = find.apply(this, arguments);
          if (value === undefined && typeof key === "string" &&
              /^(?:(?:stat|season|career)_(?:games|attempts|complete|yards|longest|touchdowns|fumbles|int|sacks|tackles|rush_(?:attempts|yards|longest|touchdowns)|return_(?:attempts|yards|longest|tds)|attempts_XP|complete_XP)|xp|xp_gain|xp_level|xp_dev|party_meter|position|condition|age|attitude|trait|hobby|fname|lname|backup|kr|injury_week|resting|suspended)$/.test(key)) {
            if (missing[missing.length-1] !== key) missing.push(key);
            if (missing.length > 12) missing.shift();
          }
          return value;
        };
        try {
          var result = previous.apply(this, arguments);
          postStep(entry[1] + " returned");
          return result;
        } catch (e) {
          if (trace && missing.length) postgame.missingStatsKeys = missing.slice();
          postStep(entry[1] + " failed", true);
          throw e;
        } finally {
          if (trace) window.ds_map_find_value = find;
        }
      };
      window[name] = wrapper;
      R.layer(entry[0], "platform/crash-report", previous);
      var scripts = window.JSON_game && window.JSON_game.Scripts;
      if (Array.isArray(scripts)) for (var i = 0; i < scripts.length; i++)
        if (scripts[i] === previous) scripts[i] = wrapper;
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", installPostgameTrace, {once:true});
  else installPostgameTrace();

  // PERFORMANCE setting (html5game/mod/platform/perf-mode.js). Stored as lowPower so
  // older reports still read the same.
  function lowPower() {
    try { return !!(window.RBC27PerfMode && window.RBC27PerfMode.on()); } catch (_) { return false; }
  }

  function beat(clean) {
    var r = roomName();
    var changed = !!(r && r.name !== lastRoom);
    if (changed) {
      lastRoom = r.name;
      rooms.push(r.name);
      roomSince = Date.now();
      if (rooms.length > 6) rooms.shift();
      if (r.name === "rm_match") matches++;
    }
    if (postgame && postgame.pending && r && r.name === "rm_post_match") {
      if (postgame.stage !== "results room / save pending" && !postgame.failed) postStep("results room / save pending");
      try {
        var master = window.RBC27 && window.RBC27.master();
        if (master && !master.rbGameResultSavePending && !master.rbDynastySaveInFlight &&
            !(window.global && window.global.rbDynastyResultAwaitingCommit) && !clean) finishPostgame();
      } catch (_) {}
    } else if (postgame && postgame.pending && r && r.name !== "rm_match" && !clean) {
      var stage = "room: " + r.name;
      if (!postgame.failed && postgame.stage !== stage) postStep(stage);
    }
    var heap = window.performance && performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
    var t = Date.now(), memory = memorySnapshot(), point = null;
    try { point = sampleResources(t, r && r.name, changed, heap, memory); } catch (_) {}
    write(KEY, {
      v: 1, sid: sid, start: startedAt, t: t, clean: !!clean,
      build: build, rooms: rooms.slice(), matches: matches,
      lowPower: lowPower(), heapMB: heap, errors: errors.slice(),
      roomSeconds: Math.round((t - roomSince) / 1000), mem: memory,
      diagnosticVersion:2, point:point, history:history, matchHistory:matchHistory, peaks:peaks
    });
  }

  function recordError(message, source, line) {
    var file = clip(source, 300).split(/[?#]/)[0].split("/").pop();
    if (/^[0-9a-f-]{36}$/i.test(file)) file = "packed";   // blob: URLs in the trial build
    var r = roomName();
    var entry = clip(message, 200) + (file ? " @ " + clip(file, 60) + ":" + (line || 0) : "") +
      " (at " + ((Date.now() - startedAt) / 60000).toFixed(1) + " min" + (r ? ", " + r.name : "") + ")";
    if (errors.length && errors[errors.length - 1].split(" (at ")[0] === entry.split(" (at ")[0]) return;
    errors.push(entry);
    if (errors.length > 4) errors.shift();
  }
  window.addEventListener("webglcontextlost", function () {
    recordError("WebGL context lost", "", 0);
    beat(false);
  }, true);
  window.addEventListener("error", function (e) {
    recordError(e.message || (e.error && e.error.message), e.filename, e.lineno);
    if (postgame && postgame.pending) postStep("JavaScript error", true);
  });
  window.addEventListener("unhandledrejection", function (e) {
    var reason = e.reason;
    if (reason && typeof reason === "object" && notedReasons && notedReasons.has(reason)) return;
    recordError("Unhandled rejection: " + (reason && reason.message || reason), "", 0);
    if (postgame && postgame.pending) postStep("Unhandled rejection", true);
  });

  // ------------------------------------------------------------ report text
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function utc(t) {
    var d = new Date(t);
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()) + " " +
      pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()) + " UTC";
  }
  function poolText(e, keys, slots) {
    if (!e) return "";
    return keys.filter(function (k) { return numeric(e[k]) != null; }).map(function (k) {
      return k + "=" + e[k] + (slots && numeric(e[k+"Slots"]) != null ? "/" + e[k+"Slots"] : "");
    }).join(" ");
  }
  function historyText(p) {
    if (!p || !p.engine) return "";
    var e = p.engine, shortRoom = String(p.room || "?").replace(/^rm_/, "");
    var a = [p.s + "s G" + p.game + " " + shortRoom];
    var counts = [["M",e.maps],["L",e.lists],["G",e.grids],["B",e.buffers],
      ["S",e.surfaces],["R",e.replayFrames],["T",p.texMB],["C",p.canvasMB],["H",p.heapMB]];
    counts.forEach(function (v) { if (numeric(v[1]) != null) a.push(v[0]+v[1]); });
    return a.join(" ");
  }
  function formatDiagnostics(r, lines) {
    if (!r.diagnosticVersion) return;
    var e = r.point && r.point.engine || {}, peak = r.peaks || {};
    var keys = Object.keys(POOLS);
    if (e.mode) lines.push("Mode: " + e.mode +
      (e.year != null ? ", year " + e.year : "") + (e.week != null ? " week " + e.week : "") +
      (e.state != null ? ", match state " + e.state : ""));
    var pools = poolText(e, keys, true);
    lines.push("Engine pools (live/slots): " + (pools || "unavailable") + (e.incomplete ? " [incomplete]" : ""));
    if (e.mapOwnership && e.mapOwnership.counts) {
      var owners = e.mapOwnership;
      lines.push("Map ownership (last sampled, unique known refs): " +
        poolText(owners.counts, Object.keys(owners.counts), false) +
        (owners.partial ? " [partial scan]" : ""));
    }
    var sizes = [["engine buffers",e.bufferSize],["surfaces RGBA estimate",e.surfaceSize]];
    sizes.forEach(function (entry) {
      if (entry[1] && numeric(entry[1].kb) != null) lines.push(entry[0] + ": " + entry[1].kb + " KB" +
        (entry[1].partial ? " (partial scan)" : ""));
    });
    if (e.replayLists != null) lines.push("Replay: " + e.matchObjects + " match objects, " +
      e.replayLists + " lists, " + e.replayFrames + " frames total, max " + e.replayMax + "/list" +
      (e.replayPartial ? " (partial)" : ""));
    var pk = poolText(peak, keys.concat(["matchObjects","replayLists","replayFrames","replayMax","texMB","canvasMB","heapMB"]), true);
    if (pk) lines.push("Session sampled peaks: " + pk);
    if (r.heapMB == null) lines.push("JS heap: unavailable; total process memory not exposed");
    var recent = Array.isArray(r.history) ? r.history.slice(-HISTORY_MAX) : [];
    var milestones = Array.isArray(r.matchHistory) ? r.matchHistory.slice(-MATCH_MAX) : [];
    if (recent.length || milestones.length) lines.push("History keys: M maps L lists G grids B buffers S surfaces R replay frames T texture MB C canvas MB H heap MB");
    if (milestones.length) lines.push("Match milestones:\n" + milestones.map(historyText).filter(Boolean).join("\n"));
    if (recent.length) lines.push("Recent samples:\n" + recent.map(historyText).filter(Boolean).join("\n"));
    if (r.postgameResources && r.postgameResources.length) {
      lines.push("Postgame pool checkpoints (elapsed ms, M/L/G/B/S): " +
        r.postgameResources.slice(-12).map(function (p) {
          return p.ms + ":" + [p.maps,p.lists,p.grids,p.buffers,p.surfaces].map(function (v) {
            return numeric(v) == null ? "?" : v;
          }).join("/");
        }).join(" "));
    }
  }
  function formatReport(r) {
    var apple = r.platform === "iPhone" || r.platform === "iPad";
    // iPads send a Mac user agent by default; iPhones only with Request Desktop Website.
    var os = r.desktopMode ? (r.platform === "iPhone" ? "iOS ? (Request Desktop Website on)" : "iPadOS ? (version hidden)") :
      apple ? "iOS " + r.os : r.os;
    if (r.engine && apple) os += ", engine " + r.engine;
    var lines = [
      "Time: " + utc(r.at) + " (reopened " + r.gapSeconds + "s later)",
      "Build: " + (r.build || "?"),
      "Device: " + [r.platform, os, r.browser, r.standalone ? "home-screen app" : "browser tab"].filter(Boolean).join(" / "),
      "Screen: " + r.screen + " @" + r.dpr + "x, Perf Mode " + (r.lowPower ? "on" : "off") +
        (r.heapMB != null ? ", JS heap " + r.heapMB + " MB" : ""),
      "Crashed after: " + r.minutes + " min, " + r.matches + " game" + (r.matches === 1 ? "" : "s"),
      "Screens: " + (r.rooms.length ? r.rooms.join(" > ") : "?") +
        (r.roomSeconds != null ? " (" + r.roomSeconds + "s on last)" : "")
    ];
    var m = r.mem;
    if (m) lines.push("Memory: " + m.textures + " textures ~" + m.texMB + " MB (" + m.bigTextures + " large)" +
      (m.canvases != null ? ", " + m.canvases + " canvases ~" + m.canvasMB + " MB" : "") +
      ", game canvas " + m.gameCanvas);
    if (m && m.audioDecodes != null) lines.push("Audio: " + m.audioDecodes + " sounds decoded, ~" + m.audioMB + " MB in total" +
      (m.audioFails ? ", " + m.audioFails + " failed" : ""));
    if (m) lines.push("Stalls: " + m.stalls + " over 0.25s, worst " + (m.worstStallMs / 1000).toFixed(1) + "s" +
      (m.recentStallMs ? ", " + (m.recentStallMs / 1000).toFixed(1) + "s in the last 30s" : ""));
    if (m && m.fps != null) lines.push("Recent display frame rate: " + m.fps + " fps");
    if (m && m.gameHz != null) lines.push("Recent game speed: " + m.gameHz + " steps/s");
    if (r.postgame) lines.push("Postgame: " + r.postgame);
    if (Array.isArray(r.missingStatsKeys) && r.missingStatsKeys.length)
      lines.push("Missing map fields near stats failure (may include optional keys): " + r.missingStatsKeys.join(", "));
    if (r.errors.length) lines.push("Errors: " + r.errors.join(" | "));
    formatDiagnostics(r, lines);
    return lines.join("\n");
  }
  function reportTitle() {
    return (window.RBC27Ultimate?.enabled("brand") ? window.RBC27Ultimate.shortTitle : "RBC27") + " crash report";
  }
  function reportText(list) {
    return reportTitle() + (list.length > 1 ? "s (" + list.length + ")" : "") + "\n" +
      list.map(formatReport).join("\n---\n");
  }

  // Check the previous session before writing the new heartbeat.
  var fresh = null;
  var prev = read(KEY);
  var priorPost = read(POST);
  // Manual reloads after a frozen match can mark the heartbeat clean.
  // Keep the incomplete full-time trace in that case as well.
  var pendingPost = prev && priorPost && priorPost.sid === prev.sid && priorPost.pending &&
    (priorPost.failed || Date.now() - Number(priorPost.start) >= 5000);
  if (prev && prev.v === 1 && (!prev.clean || pendingPost) && prev.sid) {
    var gap = Date.now() - Math.max(Number(prev.t || 0), pendingPost ? Number(priorPost.t || 0) : 0);
    if (gap >= 0 && gap < CRASH_GAP_MS) {
      var d = device();
      fresh = {
        at: Number(prev.t), build: clip(prev.build, 40),
        platform: d.platform, os: d.os, browser: d.browser, standalone: d.standalone,
        screen: d.screen, dpr: d.dpr,
        minutes: Math.round((Number(prev.t) - Number(prev.start)) / 6000) / 10,
        gapSeconds: Math.round(gap / 1000),
        rooms: (prev.rooms || []).slice(-6).map(function (x) { return clip(x, 40); }),
        matches: Number(prev.matches) || 0,
        lowPower: !!prev.lowPower, compatibility: !!prev.compatibility, heapMB: prev.heapMB == null ? null : Number(prev.heapMB),
        errors: (prev.errors || []).slice(-4).map(function (x) { return clip(x, 320); }),
        desktopMode: d.desktopMode, engine: d.engine,
        roomSeconds: Number(prev.roomSeconds) || 0, mem: prev.mem || null,
        postgame: priorPost && priorPost.sid === prev.sid ? clip((priorPost.steps || []).join(" > "), 1500) : "",
        interruptedPostgame: !!(prev.clean && pendingPost),
        missingStatsKeys:priorPost && priorPost.sid === prev.sid && Array.isArray(priorPost.missingStatsKeys) ?
          priorPost.missingStatsKeys.slice(-12).map(function(k){return clip(k,40);}) : [],
        diagnosticVersion:prev.diagnosticVersion || 0,
        point:prev.point || null, peaks:prev.peaks || {},
        history:Array.isArray(prev.history) ? prev.history.slice(-HISTORY_MAX) : [],
        matchHistory:Array.isArray(prev.matchHistory) ? prev.matchHistory.slice(-MATCH_MAX) : [],
        postgameResources:priorPost && priorPost.sid === prev.sid && Array.isArray(priorPost.resources) ?
          priorPost.resources.slice(-12) : []
      };
      write(LOG, (read(LOG) || []).concat([fresh]).slice(-MAX_LOG));
      // Turn PERFORMANCE on before the game sizes its canvas (perf-mode.js
      // decides: never again once the player turned it back off).
      try { if (!prev.clean && window.RBC27PerfMode) window.RBC27PerfMode.afterCrash(); } catch (_) {}
    }
  }

  write(POST, null);
  beat(false);
  var timer = window.setInterval(function () {
    if (document.visibilityState === "visible") beat(false);
  }, BEAT_MS);
  document.addEventListener("visibilitychange", function () {
    beat(document.visibilityState !== "visible");
  });
  // pagehide covers normal reloads, navigation and closing the tab.
  window.addEventListener("pagehide", function () { beat(true); });

  fetch("beta/build-info.json", { cache: "no-store", credentials: "omit" })
    .then(function (res) { return res.ok ? res.json() : null; })
    .then(function (info) {
      if (info) build = clip([info.edition || info.branch, String(info.commit || "").slice(0, 7)].filter(Boolean).join("@"), 40);
    }).catch(function () {});

  // ------------------------------------------------------------------ popup
  var STYLE =
    "#rbc-crash{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;" +
    "background:rgba(4,12,30,.72);font-family:RBCOperator8,monospace;color:#fff;--u:min(1dvh,.44vw);" +
    "padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}" +
    "#rbc-crash *{box-sizing:border-box}" +
    "#rbc-crash .rbc-box{width:min(92vw,calc(var(--u)*150));max-height:92dvh;display:flex;flex-direction:column;gap:calc(var(--u)*3);" +
    "--rbc-ui-fill:var(--rbu-fill,#0b3069);padding:calc(var(--u)*5)}" +
    "#rbc-crash h2{margin:0;font-size:max(15px,calc(var(--u)*6));line-height:1.1;text-shadow:calc(var(--u)*.7) calc(var(--u)*.7) #202632}" +
    "#rbc-crash p{margin:0;font-size:max(11px,calc(var(--u)*3.3));line-height:1.45;color:#aac7ed}" +
    "#rbc-crash textarea{flex:1;min-height:calc(var(--u)*22);width:100%;resize:none;font:max(10px,calc(var(--u)*2.8))/1.4 ui-monospace,Menlo,monospace;" +
    "color:#e8eefc;background:var(--rbu-band,#071f47);border:max(2px,calc(var(--u)*.5)) solid #174783;padding:calc(var(--u)*2);-webkit-user-select:text;user-select:text}" +
    "#rbc-crash .rbc-row{display:flex;gap:calc(var(--u)*3);flex-wrap:wrap}" +
    // Buttons and the box use the game's button look (html5game/mod/menus/ui-kit.js).
    "#rbc-crash .rbc-ui-btn{--rbc-ui-fill:var(--rbu-fill,#0b3069);font-size:max(12px,calc(var(--u)*3.8));padding:calc(var(--u)*2.2) calc(var(--u)*4);min-height:44px}" +
    "#rbc-crash .rbc-status{min-height:1.2em;color:var(--rbu-gold,#ffd84a);font-size:max(11px,calc(var(--u)*3.2))}" +
    "#rbc-crash p.rbc-perf{color:var(--rbu-gold,#ffd84a)}" +
    "#rbc-crash-link{appearance:none;-webkit-appearance:none;font:inherit;color:var(--rbu-gold,#ffd84a);background:none;border:0;padding:0;" +
    "cursor:pointer;text-decoration:underline;font-size:inherit}";

  function addStyle() {
    if (document.getElementById("rbc-crash-style")) return;
    var s = document.createElement("style");
    s.id = "rbc-crash-style";
    s.textContent = STYLE;
    document.head.appendChild(s);
  }

  function copyText(text, area) {
    if (navigator.clipboard && navigator.clipboard.writeText)
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(area); });
    return Promise.resolve(legacyCopy(area));
  }
  function legacyCopy(area) {
    try { area.focus(); area.select(); area.setSelectionRange(0, area.value.length); return document.execCommand("copy"); }
    catch (_) { return false; }
  }

  function open(list, isNew) {
    if (!list.length || document.getElementById("rbc-crash")) return;
    addStyle();
    var text = reportText(list);
    var el = document.createElement("div");
    el.id = "rbc-crash";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "Crash report");
    el.innerHTML =
      '<div class="rbc-ui-panel rbc-box">' +
        "<h2>" + (isNew ? (list[0].interruptedPostgame ? "POSTGAME INTERRUPTED" : "THE GAME CLOSED UNEXPECTEDLY") : "CRASH LOG") + "</h2>" +
        "<p>" + (isNew ? (list[0].interruptedPostgame ? "The previous game did not finish its postgame transition. " : "That was probably a crash. ") : "") +
          "Copy this report and paste it in the Discord to help get crashes fixed. It has no personal info or save data.</p>" +
        (isNew && window.RBC27PerfMode && window.RBC27PerfMode.autoOn ?
          '<p class="rbc-perf">PERFORMANCE mode is now on to help the game run smoother (Options &gt; GAME DAY).</p>' : "") +
        '<textarea readonly aria-label="Crash report text"></textarea>' +
        '<div class="rbc-status" role="status"></div>' +
        '<div class="rbc-row">' +
          '<button type="button" class="rbc-ui-btn rbc-ui-on" data-act="copy">COPY REPORT</button>' +
          (navigator.share ? '<button type="button" class="rbc-ui-btn" data-act="share">SHARE</button>' : "") +
          '<button type="button" class="rbc-ui-btn" data-act="close">' + (isNew ? "NOT NOW" : "CLOSE") + "</button>" +
          (isNew ? "" : '<button type="button" class="rbc-ui-btn" data-act="clear">CLEAR LOG</button>') +
        "</div>" +
      "</div>";
    var area = el.querySelector("textarea"), status = el.querySelector(".rbc-status");
    area.value = text;
    // Keep game input from firing underneath the dialog.
    ["pointerdown", "touchstart", "mousedown", "keydown"].forEach(function (type) {
      el.addEventListener(type, function (e) { e.stopPropagation(); }, { passive: true });
    });
    el.addEventListener("click", function (e) {
      var act = e.target && e.target.getAttribute && e.target.getAttribute("data-act");
      if (act === "copy") {
        copyText(text, area).then(function (ok) {
          status.textContent = ok ? "COPIED! PASTE IT IN THE DISCORD." : "SELECT THE TEXT ABOVE AND COPY IT.";
        });
      } else if (act === "share") {
        navigator.share({ title: reportTitle(), text: text }).catch(function () {});
      } else if (act === "clear") {
        write(LOG, []);
        close();
      } else if (act === "close" || e.target === el) {
        close();
      }
    });
    function close() { if (el.parentNode) el.parentNode.removeChild(el); syncLink(); }
    document.body.appendChild(el);
  }

  // A small "CRASH LOG" link on the home screen whenever crashes are stored.
  function syncLink() {
    var bar = document.querySelector("#rbc-home .rbh-bottom");
    var link = document.getElementById("rbc-crash-link");
    var count = (read(LOG) || []).length;
    if (!bar || !count) { if (link && link.parentNode) link.parentNode.removeChild(link); return; }
    addStyle();
    if (!link) {
      link = document.createElement("button");
      link.type = "button";
      link.id = "rbc-crash-link";
      link.addEventListener("click", function () { open(read(LOG) || [], false); });
      bar.insertBefore(link, bar.firstChild);
    }
    link.textContent = "CRASH LOG (" + count + ")";
  }

  // Show the popup once the game has finished starting (home screen visible
  // and no welcome dialog on top), or after 40 s at the latest.
  function homeReady() {
    var home = document.getElementById("rbc-home");
    if (!home || home.style.display === "none" || !home.isConnected) return false;
    var r = home.getBoundingClientRect();
    var top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!(top && home.contains(top));
  }
  var waited = 0;
  var poll = window.setInterval(function () {
    waited += 500;
    syncLink();
    if (!fresh) { if (waited > 60000) window.clearInterval(poll); return; }
    if (homeReady() || waited >= 40000) {
      var show = fresh;
      fresh = null;
      open([show], true);
    }
  }, 500);

  window.RBC27CrashReport = {
    status: function () { return { heartbeat: read(KEY), log: read(LOG) }; },
    text: function () { return reportText(read(LOG) || []); },
    open: function () { open(read(LOG) || [], false); },
    stop: function () { window.clearInterval(timer); beat(true); }
  };
})();
