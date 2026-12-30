/* RBC27 save slots + import/export.
 *
 * Saves: every dynasty is ONE text file (an INI) that RBSaveStorage keeps in
 * IndexedDB (RBC27_DynastySaves / game_files). The native game had five slot
 * files (savedata.ini, savedata2..5.ini). RBC27 pinned everything to slot 1,
 * and dozens of native and mod paths read global.g_savename1 directly.
 *
 * So instead of rewiring all of those, this file swaps the NAMES: right after
 * s_set_up_globals assigns the five filenames, g_savename1 is pointed at the
 * active slot's file. Everything that thinks it is using "slot 1" then reads
 * and writes the active slot. The active slot lives in localStorage and a
 * switch reloads the page, because the game loads the whole dynasty into
 * live ds_maps at boot and several mods cache per-season state.
 *
 * Export wraps one slot's INI in a small JSON envelope (gzip when the browser
 * has CompressionStream) as a .rbc file and hands it to the share sheet on
 * phones or a download elsewhere. Import checks the file, writes it into a slot through
 * RBSaveStorage (same verified write path as the game), then reloads if that
 * slot is the one in play.
 *
 * The home screen (html5game/mod/menus/home-screen.js) shows the slot picker.
 * Ultimate uses the original dynasty slots for Coach Mode. Standalone
 * Franchise files and the separate preview bank are retired in Ultimate.
 */
(function (root) {
  'use strict';
  if (!root || root.RBC27Saves) return;

  // Ten files: slots 1-5 are dynasties (the native game's five files), slots
  // 6-10 (savedata6..10.ini) are careers, so each mode has its own five.
  // RBSaveStorage's filename pattern (top of RetroBowl.js) accepts all ten.
  var SLOTS = 10, CAREER_FIRST = 6;
  var KEY = 'rbc27-save-slot';
  var PREVIEW_KEY = 'rbc27-ultimate-save-slot';
  var FORMAT = 'rbc27-save', BACKUP = 'rbc27-backup';
  var PRO = /^\uFEFF?\[savegame\]\r?\n[ \t]*rb_pro_version[ \t]*=/i;
  var bootSlot;

  function enabled() { return true; } // shipped; debug switch retired Dec 7
  function ultimate() { return !!root.RBC27Ultimate?.enabled('modes'); }
  function valid(slot) { return Number.isInteger(slot) && slot >= 1 && slot <= SLOTS; }
  function label(slot) { return (slot - 1) % 5 + 1; }
  function fileFor(slot) { return slot === 1 ? 'savedata.ini' : 'savedata' + slot + '.ini'; }
  function slotKey() { return ultimate() ? PREVIEW_KEY : KEY; }
  function active() {
    if (bootSlot != null) return bootSlot;
    var preferred;
    try {
      preferred = Number(root.localStorage.getItem(slotKey()));
    } catch (_) {}
    return valid(preferred) ? preferred : 1;
  }
  // Preserve the dedicated player slots and older player saves in shared slots.
  // The high-school season can exist before the engine writes its first INI.
  function reservedForPlayer(slot) {
    if (root.RBC27Career?.unlocked?.()) return false;
    if (slot >= CAREER_FIRST) return true;
    var info = summarize(read(slot));
    return info ? !!info.career : !!root.RBC27Career?.hsSaved?.(fileFor(slot));
  }
  function coachSlot(preferred, legacy, retiredSlots) {
    var usable = function (slot) { return valid(slot) && !retiredSlots.has(slot); };
    if (usable(preferred)) return preferred;
    if (usable(legacy)) return legacy;
    // A retired Franchise cannot be continued. Prefer an existing coach
    // save before falling back to an empty slot.
    for (var slot = 1; slot < CAREER_FIRST; slot++) {
      var info = usable(slot) && summarize(read(slot));
      if (info && !info.career) return slot;
    }
    for (var slot = 1; slot < CAREER_FIRST; slot++) {
      if (!read(slot)) return slot;
    }
    return 1;
  }

  // Point "slot 1" at the active slot's file. The file that slot would have
  // used gets savedata.ini, so no two names ever share a file.
  var originalGlobals = root.gml_Script_s_set_up_globals;
  if (typeof originalGlobals === 'function') {
    var wrapped = function () {
      var result = originalGlobals.apply(this, arguments);
      var slot = active(), C=root.RBC27Career;
      // Resolve a blocked college save before the native loader touches it.
      if (reservedForPlayer(slot) || (C && !C.fullAllowed() && C.isCollegeSave(fileFor(slot)))) {
        var safe=safeDynastySlot();
        markCollegeExit();
        if (!safe) {
          // Never give the native loader a player file, even with all five
          // shared slots occupied. Use the same scratch host as exhibition.
          root.global.gmlg_savename1 = 'rb_pro_host.tmp';
          return result;
        }
        bootSlot = slot = safe;
        try { root.localStorage.setItem(slotKey(), String(safe)); } catch (_) {}
      }
      if (slot !== 1) {
        var g = root.global;
        g.gmlg_savename1 = fileFor(slot);
        g['gmlg_savename' + slot] = fileFor(1);
        console.info('[Save slots] Playing slot ' + slot + ' (' + fileFor(slot) + ')');
      }
      // A franchise occupies the real file, but its 32-team state cannot go
      // through the college loader. Boot the ordinary empty exhibition host.
      if (isPro(slot)) root.global.gmlg_savename1 = 'rb_pro_host.tmp';
      return result;
    };
    root.gml_Script_s_set_up_globals = wrapped;
    var game = root.JSON_game;
    if (game && Array.isArray(game.Scripts))
      for (var i = 0; i < game.Scripts.length; i++)
        if (game.Scripts[i] === originalGlobals) game.Scripts[i] = wrapped;
  }

  // ---- reading a slot without loading it
  function iniValue(text, key) {
    var m = new RegExp('(?:^|\\n)\\s*' + key + '\\s*=\\s*"?([^"\\r\\n]*)', 'i').exec(text);
    return m ? m[1] : null;
  }
  // A My Career player in the NFL: the college fields in the save stop moving,
  // so the slot card reads his club, season and week from the league state.
  function proCareer(text) {
    var m = /(?:^|\n)\s*rb_nfl_state\s*=\s*([^\r\n]*)/.exec(text);
    if (!m) return null;
    try {
      var s = JSON.parse(m[1].trim().replace(/^'(.*)'$/, '$1')), entry = s.rbPlayerCareer;
      if (!entry) return null;
      var club = -1;
      (s.teams || []).forEach(function (roster, i) {
        if (roster.some(function (p) { return p.rbCareerProspect === entry.ref; })) club = i;
      });
      return {club: club, year: Math.max(1, s.year - (entry.rookieYear || s.year) + 1),
        week: s.phase === 'season' ? s.week : 0};
    } catch (_) { return null; }
  }
  function summarize(text) {
    if (!text || !/\[savegame\]/i.test(text)) return null;
    var num = function (k) { var v = Number(iniValue(text, k)); return Number.isFinite(v) ? v : null; };
    if (PRO.test(text)) return {franchise:true,teamId:num('myteam_id'),year:num('year'),
      week:num('week'),roster:num('roster'),phase:iniValue(text,'rb_pro_phase'),chars:text.length};
    return {
      year: num('year'), week: num('week'), teamId: num('myteam_id'),
      startYear: num('start_year'), roster: num('roster'),
      career: num('qb_mode') === 1 || !!iniValue(text, 'rb_player_career'), chars: text.length,
      school: num('rb_hs_version') === 1 ? iniValue(text, 'rb_hs_school') || 'High School' : null,
      schoolPrimary: iniValue(text, 'rb_hs_primary'),
      schoolSecondary: iniValue(text, 'rb_hs_secondary'),
      // Coach mode / NFL league (dynasty/coach-mode.js): 'nfl:<club>' while
      // the coach is in the NFL, and whether Coach mode started the save.
      coachSide: iniValue(text, 'rb_coach_side'),
      coachMode: /(?:^|\n)\s*rb_coach_mode\s*=/.test(text),
      proCareer: iniValue(text, 'rb_player_career') ? proCareer(text) : null
    };
  }
  function storage() { return root.RBSaveStorage; }
  // The release preview is reversible. Keep old bytes available to the
  // legacy menu, but present those slots as empty to the Ultimate engine.
  // Only standalone Franchise INIs match PRO; rb_nfl_state lives inside
  // a normal dynasty INI and must survive, including a coach's NFL job.
  var nativeStorage = storage();
  if (nativeStorage?.boot) {
    var nativeBoot = nativeStorage.boot, bootPromise;
    nativeStorage.boot = function() {
      if (!ultimate()) return nativeBoot.apply(this, arguments);
      if (bootPromise) return bootPromise;
      bootPromise = nativeBoot.apply(this, arguments).then(function(ok) {
        var readNative = nativeStorage.read, hasNative = nativeStorage.has;
        var retired = function(name) { return PRO.test(readNative(name) || ''); };
        var retiredSlots = new Set();
        for (var slot = 1; slot <= SLOTS; slot++) {
          if (retired(fileFor(slot))) retiredSlots.add(slot);
        }
        nativeStorage.has = function(name) { return hasNative(name) && !retired(name); };
        nativeStorage.read = function(name) { return retired(name) ? null : readNative(name); };
        var preferred, legacy;
        try {
          preferred = Number(root.localStorage.getItem(PREVIEW_KEY));
          legacy = Number(root.localStorage.getItem(KEY));
        } catch (_) {}
        var resume;
        try { resume = root.sessionStorage.getItem('rbc27-open-dynasty'); } catch (_) {}
        // A Coach Mode slot selection may deliberately reuse a retired file.
        bootSlot = resume === 'coach' && valid(preferred) ? preferred : coachSlot(preferred, legacy, retiredSlots);
        var previous = preferred || legacy;
        try {
          if (resume === 'franchise' || (resume !== 'coach' && previous &&
              (previous !== bootSlot || retiredSlots.has(previous)))) {
            root.sessionStorage.removeItem('rbc27-open-dynasty');
            root.sessionStorage.removeItem('rbc27-loading-career');
          }
        } catch (_) {}
        return ok;
      });
      return bootPromise;
    };
  }
  function read(slot) {
    var s = storage();
    return s && s.has(fileFor(slot)) ? s.read(fileFor(slot)) : null;
  }
  function isPro(slot) { return PRO.test(read(slot) || ''); }
  function decodePro(text) {
    if (!PRO.test(text) || iniValue(text,'rb_pro_version') !== '1') throw Error('Invalid franchise file');
    var state = JSON.parse(decodeURIComponent(iniValue(text,'rb_pro_state')));
    return root.RBC27FranchiseCore.validate(state);
  }
  function franchise(slot) {
    if (ultimate() || !valid(slot) || slot >= CAREER_FIRST) throw Error('Invalid franchise slot');
    var text = read(slot);
    return {state:text == null ? null : decodePro(text),
      revision:storage().revision(fileFor(slot))};
  }
  async function saveFranchise(slot, revision, state) {
    if (!root.RBC27Franchise?.enabled() || slot !== active() || !valid(slot) ||
        ultimate() || slot >= CAREER_FIRST) throw Error('Franchise unavailable');
    var s=storage(), name=fileFor(slot);
    if (!s || revision!==s.revision(name) || (s.has(name) && !isPro(slot)))
      throw Error('Slot changed. Reopen your save.');
    root.RBC27FranchiseCore.validate(state);
    var text=['[savegame]','rb_pro_version=1','year='+state.year,'week='+state.week,
      'myteam_id='+state.user,'roster='+state.teams[state.user].length,'rb_pro_phase='+state.phase,
      'rb_pro_state='+encodeURIComponent(JSON.stringify(state)),''].join('\n');
    if (!s.write(name,text)) throw Error(s.error(name)||'Save failed');
    root.global.gmlg_savename1='rb_pro_host.tmp';
    var next=s.revision(name);
    if (!await s.confirmed(name,next) || s.revision(name)!==next) throw Error('Save could not be verified');
    return next;
  }
  // list() = all physical slots; list('dynasty') = slots 1-5;
  // list('career') = slots 6-10, plus any career started in a dynasty slot
  // before careers had their own (kept so nobody loses one). label = the
  // number shown on screen (1-5 in each list).
  function list(kind) {
    var out = [];
    if (kind === 'franchise') return [];
    var last = kind === 'dynasty' ? CAREER_FIRST - 1 : SLOTS;
    var current = active();
    for (var slot = 1; slot <= last; slot++) {
      var info = summarize(read(slot));
      var row = Object.assign({slot: slot, file: fileFor(slot), active: slot === current, empty: !info,
        careerSlot: slot >= CAREER_FIRST, label:label(slot)}, info || {});
      if (kind === 'dynasty' && (row.career || (row.empty && reservedForPlayer(slot)))) continue;
      if (kind === 'career' && !row.careerSlot && !row.career) continue;
      out.push(row);
    }
    if (kind === 'career') out.sort(function (a, b) { return (a.careerSlot ? 0 : 1) - (b.careerSlot ? 0 : 1) || a.slot - b.slot; });
    return out;
  }

  function safeDynastySlot(){
    var s=storage();if(!s)return 0;
    var rows=list('dynasty');
    var safe=rows.find(function(r){return !r.empty&&!r.career&&!r.franchise;})||rows.find(function(r){return r.empty&&!s.has(r.file);});
    return safe?safe.slot:0;
  }
  function markCollegeExit(){
    try{root.sessionStorage.removeItem('rbc27-open-dynasty');root.sessionStorage.removeItem('rbc27-loading-career');root.sessionStorage.setItem('rbc27-college-locked','1');}catch(_){}
  }
  function select(slot,career,returnToMenu,newPro) {
    if (!valid(slot)) return false;
    if (reservedForPlayer(slot) || (career && !root.RBC27Career?.unlocked?.())) return 'locked';
    var pro = !!newPro || isPro(slot);
    if (pro && (ultimate() || slot >= CAREER_FIRST || career || !root.RBC27Franchise?.enabled() ||
        (newPro && read(slot)!=null))) return 'locked';
    var C=root.RBC27Career;
    if(C&&!C.fullAllowed()&&C.isCollegeSave(fileFor(slot)))return 'locked';
    var s = storage();
    // Never leave while the current slot still has a write in flight.
    if (s && s.unsavedWrites()) return 'busy';
    try { root.localStorage.setItem(slotKey(), String(slot)); } catch (_) { return false; }
    // After the reload the home screen goes straight into the dynasty.
    try {
      if(returnToMenu)markCollegeExit();
      else{
        root.sessionStorage.setItem('rbc27-open-dynasty', newPro ? 'franchise' : ultimate() && !career ? 'coach' : '1');
        if(career)root.sessionStorage.setItem('rbc27-loading-career','1');
        else root.sessionStorage.removeItem('rbc27-loading-career');
      }
    } catch (_) {}
    root.location.reload();
    return true;
  }

  function remove(slot) {
    var s = storage();
    if (!s || !valid(slot) || slot === active()) return false; // never delete the save in play
    s.deleteFile(fileFor(slot));
    s.deleteFile('backup_' + fileFor(slot));
    return true;
  }

  // The save in play is still held by the game, so erasing it restarts the
  // page. Resolves false (and changes nothing) while a write is in flight.
  async function removeActive(slot) {
    var s = storage();
    if (!s || slot !== active() || s.unsavedWrites()) return false;
    s.deleteFile(fileFor(slot));
    s.deleteFile('backup_' + fileFor(slot));
    for (var i = 0; i < 50 && s.unsavedWrites(); i++) await new Promise(function (done) { setTimeout(done, 100); });
    root.location.reload();
    return true;
  }

  // ---- export / import
  async function gzip(text) {
    if (typeof CompressionStream !== 'function') return null;
    var stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
    return await new Response(stream).blob();
  }
  async function gunzip(blob) {
    var stream = blob.stream().pipeThrough(new DecompressionStream('gzip'));
    return await new Response(stream).text();
  }
  function fileName(info) {
    var parts = ['rbc', info.teamName || ('slot' + info.slot), 'Y' + (info.year || 1), 'W' + (info.week || 0)];
    // .rbc, not .rbc27, so the format can outlive this edition. Imports take
    // any extension: the contents are checked, not the name.
    return parts.join('-').replace(/[^A-Za-z0-9_-]+/g, '') + '.rbc';
  }
  async function exportSlot(slot, teamName) {
    var text = read(slot);
    var info = summarize(text);
    if (!info) return {ok: false, reason: 'That slot is empty.'};
    var envelope = JSON.stringify({
      format: FORMAT, version: 1, exported: new Date().toISOString(),
      build: (root.RBC27BuildInfo && root.RBC27BuildInfo.commit) || null,
      slot: slot, year: info.year, week: info.week, teamId: info.teamId, team: teamName || null,
      ini: text, hs: highSchool(slot)
    });
    return download(envelope, fileName({slot: label(slot), year: info.year, week: info.week, teamName: teamName}));
  }
  // A high-school career lives in localStorage beside its save file.
  function highSchool(slot) { return root.RBC27Career?.hsSaved?.(fileFor(slot)) || null; }
  async function download(envelope, name) {
    var blob = await gzip(envelope);
    var type = blob ? 'application/gzip' : 'application/json';
    blob = blob || new Blob([envelope], {type: type});
    var file = new File([blob], name, {type: type});
    // The Android app saves through the phone's own file picker.
    if (root.RBUApp) {
      var data = await new Promise(function (done) {
        var reader = new FileReader();
        reader.onload = function () { done(String(reader.result).split(',')[1] || ''); };
        reader.readAsDataURL(blob);
      });
      root.RBUApp.save(name, data);
      return {ok: true, name: name};
    }
    // Home-screen apps on iPhone can't save a download; the share sheet can
    // (Save to Files, AirDrop, Messages).
    if (navigator.canShare && navigator.canShare({files: [file]})) {
      try { await navigator.share({files: [file], title: name}); return {ok: true, shared: true, name: name}; }
      catch (e) { if (e && e.name === 'AbortError') return {ok: false, reason: 'Cancelled.'}; }
    }
    var url = URL.createObjectURL(file);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    return {ok: true, name: name};
  }

  async function exportAll() {
    var saves = [];
    for (var slot = 1; slot <= SLOTS; slot++) {
      var ini = read(slot), hs = highSchool(slot);
      if (summarize(ini) || hs) saves.push({slot: slot, ini: summarize(ini) ? ini : null, hs: hs});
    }
    if (!saves.length) return {ok: false, reason: 'There are no saves yet.'};
    var envelope = JSON.stringify({format: BACKUP, version: 1, exported: new Date().toISOString(), saves: saves});
    return download(envelope, 'rbu-all-saves-' + new Date().toISOString().slice(0, 10) + '.rbc');
  }
  async function readText(file) {
    var head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
    return head[0] === 0x1f && head[1] === 0x8b ? gunzip(file) : file.text();
  }
  function isEmpty(slot) { return read(slot) == null && !highSchool(slot); }
  async function store(slot, ini, hs) {
    var s = storage(), name = fileFor(slot);
    if (ini) {
      if (!s.write(name, ini)) return s.error(name) || 'The save could not be written.';
      if (!await s.confirmed(name, s.revision(name))) return s.error(name) || 'The save could not be verified.';
    }
    if (hs && hs.h) root.RBC27Career?.hsKeep?.(hs.h, hs.st, name);
    return null;
  }
  // Restores a backup of every slot. Saves already here are never replaced:
  // each goes to its own slot if free, else another free slot of its kind.
  async function restore(saves) {
    var added = 0, skipped = 0;
    for (var i = 0; i < saves.length; i++) {
      var entry = saves[i] || {}, info = summarize(entry.ini);
      if (!valid(entry.slot) || info?.franchise || (!info && !entry.hs)) { skipped++; continue; }
      var first = entry.slot >= CAREER_FIRST ? CAREER_FIRST : 1;
      var options = [entry.slot, first, first + 1, first + 2, first + 3, first + 4];
      var same = options.some(function (slot) {
        return entry.ini ? read(slot) === entry.ini : JSON.stringify(highSchool(slot)?.h) === JSON.stringify(entry.hs.h);
      });
      var target = !same && options.find(isEmpty);
      if (!target || await store(target, entry.ini, entry.hs)) { skipped++; continue; }
      added++;
    }
    if (!added) return {ok: false, reason: 'Nothing new to restore.'};
    setTimeout(function () { root.location.reload(); }, 900);
    return {ok: true, restored: added, skipped: skipped, reloading: true};
  }

  async function parseImport(file) {
    var text = await readText(file);
    var ini = text, hs = null;
    if (/^\s*\{/.test(text)) {
      var data = JSON.parse(text);
      if (data.format === BACKUP && Array.isArray(data.saves)) return {saves: data.saves};
      hs = data.hs || null;
      if (data.format !== FORMAT || typeof data.ini !== 'string')
        throw new Error(root.RBC27Ultimate?.enabled('brand') ? 'Not an RB Ultimate save file.' : 'Not an RBC27 save file.');
      ini = data.ini;
    }
    var info = summarize(ini);
    if (!info) throw new Error('This file has no dynasty in it.');
    if (info.franchise) {
      if (ultimate()) throw new Error('Standalone Franchise saves are retired in Ultimate.');
      decodePro(ini);
    }
    else if (!(info.roster > 0)) throw new Error('This save has an empty roster, so it was not imported.');
    return {ini: ini, info: info, hs: hs};
  }
  async function importInto(slot, file) {
    var s = storage();
    if (!s || !valid(slot)) return {ok: false, reason: 'Saves are not ready.'};
    if (reservedForPlayer(slot)) return {ok:false,reason:'This slot is unavailable.'};
    var parsed;
    try { parsed = await parseImport(file); } catch (e) { return {ok: false, reason: e.message || String(e)}; }
    if (parsed.saves) return restore(parsed.saves);
    var C=root.RBC27Career;
    if (parsed.info.franchise && (slot>=CAREER_FIRST || !root.RBC27Franchise?.enabled()))
      return {ok:false,reason:'Import Franchise saves into an empty dynasty slot while offline.'};
    if ((isPro(slot) || parsed.info.franchise) && read(slot)!=null)
      return {ok:false,reason:'Choose an empty slot to protect the existing save.'};
    if(parsed.info.career&&(!C||!C.fullAllowed()))return {ok:false,reason:'This save type is unavailable. Your backup was not changed.'};
    var failed = await store(slot, parsed.ini, parsed.hs);
    if (failed) return {ok: false, reason: failed};
    // The slot in play is held in memory by the game; reload so it can't be
    // saved over with the old dynasty.
    if (slot === active()) setTimeout(function () { root.location.reload(); }, 300);
    return {ok: true, info: parsed.info, reloading: slot === active()};
  }

  root.RBC27Saves = {
    franchise:franchise, saveFranchise:saveFranchise, isPro:isPro,
    SLOTS:SLOTS, CAREER_FIRST: CAREER_FIRST, label:label,
    enabled: enabled, active: active, list: list, select: select, safeDynastySlot:safeDynastySlot,
    remove: remove, removeActive: removeActive, exportSlot: exportSlot, exportAll: exportAll, importInto: importInto, summarize: summarize
  };
})(typeof window !== 'undefined' ? window : this);
