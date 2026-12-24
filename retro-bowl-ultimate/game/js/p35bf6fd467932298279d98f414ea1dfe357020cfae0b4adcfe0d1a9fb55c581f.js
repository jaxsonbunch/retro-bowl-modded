/* RBC27 shared people: one record per
 * player and coach across college and the NFL, kept in the dynasty save.
 *
 * Owns: the people register (rules in people-core.js) and its save field
 * rb_people. Nothing else writes the register; other files read it through
 * RBC27People.
 *   RBC27People.find(level, ref)   the person an engine's own id belongs to
 *                                  ('college', rb_dynasty_id) or ('nfl', id)
 *   RBC27People.history(personId)  their stops, oldest first
 *   RBC27People.sync()             bring the register up to date now
 *   RBC27People.checkpoint()       undo a failed trade's history changes
 * Follows college players drafted into the NFL and college head coaches
 * the NFL hires (people-core.js syncPlayers, syncCoaches).
 * Retired players can become NFL coordinators: answers
 * 'coaches.formerPlayer' (asked by pro-staff.js when a job opens).
 * YOUR PROS keeps your former players after they leave the NFL league
 * ('proLeague.alumni').
 * Keeps itself up to date: on load, after every NFL week or phase change
 * ('proLeague.advanced') and after each college draft ('collegeDraft.after',
 * after pro-league.js has drafted the class into the NFL).
 * Old saves: the first sync fills the register from the NFL league as it
 * stands (every drafted college player still in it).
 * Off: the field is written back exactly as it was loaded (empty for a save
 * that never had it) and every call answers null.
 * Online: off (dynasty feature).
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27People) return;
  var RBC27 = root.RBC27, P = root.RBC27PeopleCore, ID = 'sharedPeople', KEY = 'rb_people';
  if (!P || !RBC27.saveFields) return;

  RBC27.feature({id: ID, area: 'dynasty', name: 'Shared people (college and NFL)', default: true, online: 'off'});

  // raw = the save value as loaded; reg = the register (null until the
  // feature is on, or when the saved value is broken or from a newer game).
  var raw = '', reg = null, generation = 0;
  function on() { return RBC27.on(ID); }
  function num(v, d) { v = Number(v); return Number.isFinite(v) ? v : d; }
  function register() {
    if (!reg && !raw) reg = P.create();
    return reg;
  }
  function sync() {
    if (!on()) return 0;
    var m = RBC27.master(), L = root.RBC27ProLeague;
    var r = register(), nfl = L && L.state && L.state();
    if (!r || !m || !nfl) return 0;
    try { var y = num(m.gmlyear, 1); return P.syncPlayers(r, nfl, y) + P.syncCoaches(r, nfl, y); }
    catch (e) { console.warn('[people] Sync failed', e); return 0; }
  }

  RBC27.saveFields.add(ID, {
    save: function (io) { io.string(KEY, reg ? P.stringify(reg) : raw); },
    load: function (io) {
      generation++;
      raw = io.string(KEY, '');
      reg = raw ? P.parse(raw) : null;
      if (raw && !reg) console.warn('[people] Saved register unreadable or newer; kept as it is');
      // The NFL league loads in its own field; sync once everything is in.
      var g = generation;
      setTimeout(function () { if (g === generation) sync(); }, 0);
    },
    fresh: function () { generation++; raw = ''; reg = null; }
  });

  // Retired players can start coaching: an open NFL coordinator job asks
  // (pro-staff.js, 'coaches.formerPlayer') and takes one at this chance
  // when anyone fits.
  var FORMER = 0.35;
  RBC27.modifiers('coaches.formerPlayer').add(ID, function (prev, ctx) {
    if (prev || !on() || !reg || !ctx) return prev;
    var rnd = typeof ctx.rnd === 'function' ? ctx.rnd : Math.random;
    var m = RBC27.master(), year = m ? num(m.gmlyear, 1) : num(ctx.year, 1);
    if (rnd() >= FORMER) return prev;
    return P.formerPlayer(reg, year, ctx.role, rnd);
  });
  RBC27.modifiers('proLeague.advanced').add(ID, function (v) { sync(); return v; });
  RBC27.modifiers('collegeDraft.after').add(ID, function (result, ctx) {
    if (!on()) return result;
    sync();
    var m = ctx && ctx.master;
    if (reg && m) P.prune(reg, num(m.gmlyear, 1));
    return result;
  });

  // YOUR PROS (pro-league.js 'proLeague.alumni'): former players of your
  // school the league no longer holds (retired, released long ago, now
  // coaching) stay on the list.
  RBC27.modifiers('proLeague.alumni').add(ID, function (list, ctx) {
    if (!on() || !reg || !ctx) return list;
    list = Array.isArray(list) ? list.slice() : [];
    var skip = {}, L = root.RBC27ProLeague;
    list.forEach(function (a) { if (a && a.p && a.p.id != null) skip[a.p.id] = true; });
    P.formerPros(reg, ctx.uid, skip).forEach(function (x) {
      var p = x.person, now = x.now, note = 'RETIRED';
      if (now && now.role) note = now.role + ' ' + String(L && L.code ? L.code(now.team) : '').toUpperCase();
      else if (p.retired == null) note = 'UNSIGNED';
      list.push({club: -1, note: note.trim(), p: {name: p.name, pos: p.pos, retired: true,
        college: {drafted: x.firstNfl.round ? 'R' + x.firstNfl.round : '', year: x.college.to}}});
    });
    return list;
  });
  root.RBC27People = {
    on: on,
    sync: sync,
    // Syncing the old rosters again would record a second trade back. Keep
    // the pre-trade register instead, scoped to the same loaded save.
    checkpoint: function () {
      if (!on()) return null;
      var g = generation, before = reg && JSON.stringify(reg);
      return function () { if (g === generation) reg = before ? JSON.parse(before) : null; };
    },
    find: function (level, ref) { return on() && reg ? P.find(reg, level, ref) : null; },
    history: function (pid) { return on() && reg ? P.history(reg, pid) : null; },
    register: function () { return on() ? reg : null; }
  };
})(typeof window !== 'undefined' ? window : null);
