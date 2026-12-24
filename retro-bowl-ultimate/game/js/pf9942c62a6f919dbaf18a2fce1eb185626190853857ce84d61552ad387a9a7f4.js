/* RBC27 Trophy Room store (toggle trophyRoom, debug only for now): every
 * save's titles, awards and records, kept on this device and carried inside
 * each save file so they move with it.
 *
 * Each save carries its own summary (a "digest", rules in trophy-core.js):
 *   rb_trophy_id  a random id made the first time the save is written
 *   rb_trophies   the digest, URI-encoded so it sits in the INI as one line
 * Both are save fields (dynasty/save-fields.js), written on every save.
 * A new save starts a new row (save field 'fresh', dynasty/save-fields.js).
 *
 * The room on this device (localStorage rbc27-trophy-room) is one digest per
 * save id. It takes a save's digest when the save is written, when it is
 * loaded, and when the room scans the ten slot files (sync(): on boot and
 * when the screen opens). So:
 *   - importing a save fills its row without loading it;
 *   - a save made before this file existed fills its row the first time it
 *     is loaded (the digest is built from what the save already holds: the
 *     yearbook, the record book, the saved award winners, the career log);
 *   - deleting a save on this device keeps its row; a new device only knows
 *     the saves imported into it.
 *
 * Read only: nothing here changes a game. Dynasty and career saves; never
 * Head to Head (no save is written there).
 *
 *   RBC27TrophyRoom.build(m)   this save's digest, from the game
 *   RBC27TrophyRoom.sync()     scan the slot files into the room
 *   RBC27TrophyRoom.room()     the stored room   .view() what the screen draws
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || !root.RBC27.saveFields || !root.RBC27TrophyCore || root.RBC27TrophyRoom) return;
  var RBC27 = root.RBC27, T = root.RBC27TrophyCore, STORE = 'rbc27-trophy-room', OWNER = 'dynasty/trophy-room';
  var F_ID = 'rb_trophy_id', F_DIGEST = 'rb_trophies';

  RBC27.knobs('Dynasty: new screens (test)', [
    {key: 'trophyRoom', label: 'Trophy Room: every save keeps its titles, awards and records (EXTRAS > TROPHY ROOM)', toggle: true, on: true, fixed: true}
  ]);
  RBC27.feature({id: 'trophyRoom', area: 'dynasty', name: 'Trophy Room', default: true, online: 'off'});
  function on() { return RBC27.on('trophyRoom'); }

  function exists(map) { return !!(map && map !== -4 && root.ds_exists(map, 1)); }
  function listOk(list) { return list !== undefined && list !== null && list >= 0 && root.ds_exists(list, 2); }
  function get(map, k) { return root.ds_map_find_value(map, k); }
  function num(v, d) { v = Number(v); return Number.isFinite(v) ? v : d; }
  function text(v) { return v === undefined || v === null || v === -4 ? '' : String(v); }
  function master() { return RBC27.master ? RBC27.master() : null; }

  // The save in play: its id and the digest it carried when it was loaded.
  var current = {id: '', carried: null};
  function newId() {
    var s = '';
    for (var i = 0; i < 12; i++) s += 'abcdefghijkmnpqrstuvwxyz23456789'.charAt(Math.floor(Math.random() * 32));
    return s;
  }

  // ---- Building this save's digest ------------------------------------------
  // "Big Ten Conference Championship Game" -> "Big Ten Championship".
  function short(name) { return name.replace(/ Conference Championship Game$/i, ' Championship').replace(/ Championship Game$/i, ' Championship').replace(/ Game$/i, ''); }
  function compName(m, cid) {
    try { var c = root.gml_Script_s_get_competition(m, m, cid); return c && c !== -4 ? short(text(root.yyInst(m, m, c).gmlname)) : ''; }
    catch (_) { return ''; }
  }
  function label(m, tag) { try { return text(root.gml_Script_s_str(m, m, tag)); } catch (_) { return tag; } }
  // Weeks of the current season your game was decided by the debug season sim.
  function debugSeason(m) {
    for (var w = 0; w <= 25; w++) {
      try {
        var f = root.gml_Script_s_get_human_fixture_by_week(m, m, w);
        if (exists(f) && get(f, 'difficulty') === 'Debug Quick Sim') return true;
      } catch (_) {}
    }
    return false;
  }
  function seasons(m) {
    var out = [], year = num(m.gmlyear, 0);
    if (!listOk(m.gmlhistory)) return out;
    for (var i = 0; i < root.ds_list_size(m.gmlhistory); i++) {
      var h = root.ds_list_find_value(m.gmlhistory, i);
      if (!exists(h)) continue;
      var y = num(get(h, 'year'), 0), confCid = num(get(h, 'conf_champ_win'), -1), bowlCid = num(get(h, 'won_bowl'), -1);
      var row = {y: y, school: text(get(h, 'name')), tla: text(get(h, 'tla')), uid: num(get(h, 'uid'), -1),
        w: num(get(h, 'wins'), 0), l: num(get(h, 'losses'), 0), sub: text(get(h, 'subdivision')), rank: num(get(h, 'subdivision_rank'), 0),
        conf: confCid !== -1 ? compName(m, confCid) || 'CONFERENCE TITLE' : '', bowl: bowlCid !== -1 ? compName(m, bowlCid) || 'BOWL' : '',
        champ: text(get(h, 'subdivision_champ')) === 'win'};
      if (y === year) {
        // This season's row fills in as it goes: take the live record.
        var t = m.gmlmyteam;
        if (exists(t) && num(get(t, 'uid'), -1) === row.uid) { row.w = num(get(t, 'wins'), row.w); row.l = num(get(t, 'losses'), row.l); }
        row.debug = debugSeason(m);
      }
      if (row.rank < 0) row.rank = 0;
      out.push(row);
    }
    return out;
  }
  function myName(m, career) {
    if (career && root.RBC27Career) {
      var p = root.RBC27Career.qb(m);
      if (exists(p)) return (text(get(p, 'fname')) + ' ' + text(get(p, 'lname'))).trim();
    }
    var f = text(m.gmlfname_coach), l = text(m.gmllname_coach);
    return ((f ? f.charAt(0) + '. ' : '') + l).trim() || 'COACH';
  }
  // Award winners from your school (dynasty) or your QB (career).
  function awards(m, rows, career, name) {
    var out = [], A = root.RBC27Awards, h = {};
    try { h = A && A.history ? A.history(m) || {} : {}; } catch (_) {}
    var schoolOf = {};
    rows.forEach(function (r) { schoolOf[r.y] = r.uid; });
    function mine(y, p) { return p && num(p.uid, -2) === schoolOf[y] && (!career || p.n === name); }
    Object.keys(h).forEach(function (k) {
      var y = num(k, 0), w = h[k] || {};
      var add = function (kind, p) { if (mine(y, p)) out.push({y: y, k: kind, n: p.n, pos: p.pos, school: p.school}); };
      add('heisman', w.heisman);
      (w.allAmerica || []).forEach(function (p) { add('aa', p); });
      (w.freshman || []).forEach(function (p) { add('fraa', p); });
    });
    return out;
  }
  // The native record book (your team's bests: long plays, game / season /
  // career stat records).
  function records(m) {
    var out = [];
    if (!listOk(m.gmlrecords)) return out;
    for (var i = 0; i < root.ds_list_size(m.gmlrecords); i++) {
      var r = root.ds_list_find_value(m.gmlrecords, i);
      if (!exists(r) || !(num(get(r, 'stat'), 0) > 0)) continue;
      var tag = text(get(r, 'tag')), who = text(get(r, 'playername'));
      if (!who || who === '0') who = text(get(r, 'qbname'));
      out.push({tag: tag, label: label(m, tag).toUpperCase(), stat: num(get(r, 'stat'), 0), who: who === '0' ? '' : who,
        y: num(get(r, 'year'), 0), school: text(get(r, 'team')), yds: text(get(r, 'stat_text')) === 'y'});
    }
    return out;
  }
  function career(m) {
    var C = root.RBC27Career, s = null;
    try { s = C ? C.state(m) : null; } catch (_) {}
    if (!s) return null;
    var c = {yds: 0, td: 0, g: 0, w: 0, transfers: num(s.transfers, 0), done: !!s.done, round: 0, pick: 0, team: ''};
    (s.seasons || []).forEach(function (x) { c.yds += num(x.yds, 0); c.td += num(x.td, 0); c.g += num(x.g, 0); c.w += num(x.w, 0); });
    if (s.done) { c.round = num(s.done.round, 0); c.pick = num(s.done.pick, 0); c.team = text(s.done.team); }
    return c;
  }
  function build(m) {
    if (!m || !m.gmlco_mode || !m.gmlteamlist) return null;
    var isCareer = !!m.gmlqb_mode || !!(root.RBC27Career && root.RBC27Career.inCareerSave && root.RBC27Career.inCareerSave());
    if (!current.id) current.id = newId();
    var rows = seasons(m), name = myName(m, isCareer), slot = 0;
    try { slot = root.RBC27Saves ? root.RBC27Saves.active() : 0; } catch (_) {}
    return T.clean({
      id: current.id, mode: isCareer ? 'career' : 'dynasty', slot: slot, name: name,
      diff: String(num(m.rbRealismBase, num(m.gmlop_difficulty, 0))), realism: m.rbRealism === true,
      at: {y: num(m.gmlyear, 0), w: num(m.gmlweek, 0)},
      seasons: rows, awards: awards(m, rows, isCareer, name), records: records(m), career: isCareer ? career(m) : null
    });
  }

  // ---- The room on this device -----------------------------------------------
  function room() {
    try { var r = JSON.parse(root.localStorage.getItem(STORE) || 'null'); if (r && r.v === T.V && r.saves) return r; } catch (_) {}
    return {v: T.V, saves: {}};
  }
  function keep(r) { try { root.localStorage.setItem(STORE, JSON.stringify(r)); return true; } catch (e) { console.warn('[RBC27 trophies] store failed', e); return false; } }
  function take(d) { if (d) keep(T.merge(room(), d)); }

  function iniValue(ini, key) {
    var m = new RegExp('(?:^|\\n)\\s*' + key + '\\s*=\\s*"?([^"\\r\\n]*)', 'i').exec(String(ini || ''));
    return m ? m[1] : '';
  }
  function sync() {
    var S = root.RBSaveStorage, r = room(), found = 0;
    if (!S) return 0;
    for (var slot = 1; slot <= 10; slot++) {
      var file = slot === 1 ? 'savedata.ini' : 'savedata' + slot + '.ini';
      var d = S.has(file) ? T.decode(iniValue(S.read(file), F_DIGEST)) : null;
      if (d) { r = T.merge(r, d); found++; }
    }
    keep(r);
    return found;
  }

  // ---- Save fields -------------------------------------------------------------
  var waiting = null;
  // Loading reads 'year' early; the yearbook and rosters come after. Build
  // the digest once the load has finished (old saves fill their row here).
  function afterLoad() {
    if (waiting) clearInterval(waiting);
    var tries = 0;
    waiting = setInterval(function () {
      var m = master();
      if (++tries > 120) { clearInterval(waiting); waiting = null; return; }
      if (RBC27.saveFields.loading() || !m || !listOk(m.gmlhistory)) return;
      clearInterval(waiting); waiting = null;
      if (!on()) return;
      try { take(build(m)); } catch (e) { console.warn('[RBC27 trophies] build after load failed', e); }
    }, 500);
  }
  RBC27.saveFields.add('trophyRoom', {
    save: function (io) {
      var d = null;
      if (on()) { try { d = build(master()); } catch (e) { console.warn('[RBC27 trophies] build failed', e); } }
      if (d) {
        io.string(F_ID, d.id);
        io.string(F_DIGEST, T.encode(d));
        take(d);
      } else if (current.id) {
        // Off (or nothing to say): keep what the save already carried.
        io.string(F_ID, current.id);
        io.string(F_DIGEST, current.carried ? T.encode(current.carried) : '');
      }
    },
    load: function (io) {
      current = {id: text(io.string(F_ID, '')), carried: T.decode(text(io.string(F_DIGEST, '')))};
      if (current.carried && current.carried.id) current.id = current.carried.id;
      if (on() && current.carried) take(current.carried);
      afterLoad();
    },
    // A new save is a new row, even if another save was loaded this session.
    fresh: function () { current = {id: '', carried: null}; }
  });

  // Boot: pick up saves imported or written since the room last looked.
  setTimeout(function () { if (on()) { try { sync(); } catch (e) { console.warn('[RBC27 trophies] sync failed', e); } } }, 4000);

  root.RBC27TrophyRoom = {
    on: on, build: build, sync: sync, room: room,
    view: function () { return T.view(room()); },
    current: function () { return {id: current.id, carried: current.carried}; }
  };
})(typeof window !== 'undefined' ? window : null);
