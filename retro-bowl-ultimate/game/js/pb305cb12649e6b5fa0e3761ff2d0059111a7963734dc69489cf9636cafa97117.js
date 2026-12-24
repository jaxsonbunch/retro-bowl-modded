/* RBC27 people register rules: plain code, no game objects.
 *
 * One record per player or coach who crosses between college and the NFL
 * (or who was yours), so the same person keeps one history in both halves
 * of a dynasty save. The register only says who someone is and where they
 * have been; ratings and rosters stay in each engine.
 *
 *   create()                      an empty register {v, people, refs}
 *   id(kind, ref)                 a person id: 'p:' college player,
 *                                 'nfl:' NFL-born player, 'cc:' college
 *                                 coach, 'nc:' NFL coach. A person keeps
 *                                 the first id they ever had.
 *   add(reg, id, info)            make (or update) a person: name, born,
 *                                 pos or role, mine
 *   move(reg, id, stop, year)     close the open stop (to = year) and open
 *                                 a new one: {level: 'hs'|'college'|'nfl',
 *                                 team, ref, role?, round?, mine?}
 *   end(reg, id, year, why)       close the open stop; why 'retired' sets
 *                                 retired, anything else leaves them out
 *                                 of work (released, fired)
 *   find(reg, level, ref)         the person an engine's own id belongs to
 *   honor(reg, id, year, what)    an award or title
 *   history(reg, id)              a copy of the stops, oldest first
 *   prune(reg, year, o)           drop people nobody needs any more
 *   formerPros(reg, uid, skip)    people who played college ball at school
 *                                 uid and reached the NFL, except those whose
 *                                 NFL id is in skip
 *   syncPlayers(reg, nfl, year)   bring the NFL players who came from
 *                                 college up to date from the NFL league
 *                                 state (pro-league.js): drafted, moved
 *                                 club, released, retired
 *   formerPlayer(reg, year, role, rnd)  a retired player who could start
 *                                 coaching as OC or DC, or null
 *   syncCoaches(reg, nfl, year)   the same for college head coaches the NFL
 *                                 hired (pid on the NFL coach record) and
 *                                 coordinators who came from the register
 *                                 (a person id on the coordinator)
 *   parse(text) / stringify(reg)  the save field (URI-encoded JSON); parse
 *                                 gives create() for an empty value and null
 *                                 for a broken or newer one
 *
 * Tests: tests/people-core.test.cjs.
 */
(function (root) {
  'use strict';
  var VERSION = 1;
  var DEFAULTS = {
    retiredKeep: 10,  // seasons a retired person stays on file
    unsignedKeep: 2   // seasons a released, unsigned player stays on file
  };
  var KINDS = {college: 'p', nfl: 'nfl', collegeCoach: 'cc', nflCoach: 'nc'};
  var LEVELS = ['hs', 'college', 'nfl'];
  function num(v, d) { v = Number(v); return Number.isFinite(v) ? v : d; }
  function opt(o, k) { return o && Number.isFinite(Number(o[k])) ? Number(o[k]) : DEFAULTS[k]; }
  function create() { return {v: VERSION, people: {}, refs: {}}; }
  function id(kind, ref) {
    var k = KINDS[kind];
    if (!k || ref == null || ref === '') return null;
    return k + ':' + String(ref);
  }
  function refKey(level, ref) { return level + ':' + String(ref); }
  function get(reg, pid) {
    return reg && reg.people && Object.prototype.hasOwnProperty.call(reg.people, pid) ? reg.people[pid] : null;
  }
  function open(p) {
    var last = p && p.stops[p.stops.length - 1];
    return last && last.to == null ? last : null;
  }
  function add(reg, pid, info) {
    if (!reg || !pid) return null;
    info = info || {};
    var p = get(reg, pid);
    if (!p) {
      p = reg.people[pid] = {id: pid, name: '', born: null, pos: '', stops: [], honors: [], retired: null, out: null};
    }
    if (info.name) p.name = String(info.name);
    if (info.born != null && Number.isFinite(Number(info.born))) p.born = Number(info.born);
    if (info.pos) p.pos = String(info.pos);
    if (info.role) p.role = String(info.role);
    if (info.mine) p.mine = true;
    return p;
  }
  function move(reg, pid, stop, year) {
    var p = get(reg, pid);
    if (!p || !stop || LEVELS.indexOf(stop.level) < 0) return null;
    year = year == null ? null : num(year, 0);
    var cur = open(p);
    // The same team again (a save reloaded, a hook heard twice): no new stop.
    if (cur && cur.level === stop.level && String(cur.team) === String(stop.team) &&
        String(cur.ref) === String(stop.ref)) return cur;
    if (cur) cur.to = year == null ? cur.from : Math.max(num(cur.from, year), year);
    var s = {level: stop.level, team: stop.team == null ? null : stop.team, from: year, to: null,
      ref: stop.ref == null ? null : stop.ref};
    ['role', 'round', 'pick'].forEach(function (k) { if (stop[k] != null) s[k] = stop[k]; });
    if (stop.mine) { s.mine = true; p.mine = true; }
    p.stops.push(s);
    p.retired = null; p.out = null;
    if (s.ref != null) reg.refs[refKey(s.level, s.ref)] = pid;
    return s;
  }
  function end(reg, pid, year, why) {
    var p = get(reg, pid), cur = open(p);
    if (!p) return null;
    year = num(year, 0);
    if (cur) cur.to = Math.max(num(cur.from, year), year);
    if (why === 'retired') p.retired = year;
    else p.out = year;
    return p;
  }
  function find(reg, level, ref) {
    if (!reg || ref == null) return null;
    var pid = reg.refs[refKey(level, ref)];
    return pid ? get(reg, pid) : null;
  }
  function honor(reg, pid, year, what) {
    var p = get(reg, pid);
    if (!p || !what) return null;
    year = num(year, 0);
    var dup = p.honors.some(function (h) { return h.year === year && h.what === what; });
    if (!dup) p.honors.push({year: year, what: String(what)});
    return p;
  }
  function history(reg, pid) {
    var p = get(reg, pid);
    return p ? p.stops.map(function (s) { return Object.assign({}, s); }) : [];
  }
  // Keep your own people and anyone with an honor. Drop the rest once they
  // have been retired for retiredKeep seasons, or out of work (released,
  // unsigned) for unsignedKeep seasons.
  function prune(reg, year, o) {
    if (!reg) return 0;
    year = num(year, 0);
    var dropped = 0;
    Object.keys(reg.people).forEach(function (pid) {
      var p = reg.people[pid];
      if (p.mine || p.honors.length) return;
      var gone = p.retired != null && year - p.retired >= opt(o, 'retiredKeep') ||
        p.retired == null && p.out != null && year - p.out >= opt(o, 'unsignedKeep');
      if (!gone) return;
      delete reg.people[pid];
      dropped++;
    });
    Object.keys(reg.refs).forEach(function (k) { if (!reg.people[reg.refs[k]]) delete reg.refs[k]; });
    return dropped;
  }
  // The NFL league state (franchise-core.js shape, as pro-league.js keeps
  // it): teams[club] = players, market = released and unsigned players.
  // A player is followed when he came from this dynasty's college draft
  // (college.ref and college.year set by pro-league.js recordDraft).
  // year = the college year now. Returns how many records changed.
  function syncPlayers(reg, nfl, year) {
    if (!reg || !nfl || !Array.isArray(nfl.teams)) return 0;
    year = num(year, 0);
    var changed = 0, seen = {};
    function follow(p, club) {
      var c = p && p.college;
      if (!c || c.ref == null || c.ref === '' || String(c.ref) === '-4' || c.year == null) return;
      var pid = id('college', c.ref);
      if (seen[pid]) return;
      seen[pid] = true;
      var person = get(reg, pid), before = person ? JSON.stringify(person) : '';
      var mine = !!(c.mine || c.coached);
      person = add(reg, pid, {name: p.name, pos: p.pos, mine: mine,
        born: person && person.born != null ? person.born : p.age != null ? year - num(p.age, 22) : null});
      if (!person.stops.length) {
        move(reg, pid, {level: 'college', team: num(c.uid, -1), ref: c.ref, mine: mine}, null);
      }
      var round = /^R(\d+)/.exec(String(c.drafted || ''));
      if (Number.isInteger(c.draftClub) && c.draftClub >= 0 && c.draftClub < 32 &&
          !person.stops.some(function (s) { return s.level === 'nfl'; })) {
        var first = {level: 'nfl', team: c.draftClub, ref: p.id};
        if (round) first.round = Number(round[1]);
        move(reg, pid, first, num(c.year, year));
      }
      if (p.retired) {
        var cur = open(person);
        if (cur && cur.level === 'nfl') end(reg, pid, year, 'retired');
        else if (person.retired == null) person.retired = year;
      } else if (club >= 0) {
        var at = open(person);
        // The college stop closes at the draft year.
        if (at && at.level === 'college') at.to = num(c.year, year);
        var stop = {level: 'nfl', team: club, ref: p.id};
        if (!person.stops.some(function (s) { return s.level === 'nfl'; }) && round) stop.round = Number(round[1]);
        move(reg, pid, stop, person.stops.some(function (s) { return s.level === 'nfl'; }) ? year : num(c.year, year));
      } else if (open(person) && open(person).level === 'nfl') {
        end(reg, pid, year, 'released');
      }
      if (JSON.stringify(person) !== before) changed++;
    }
    nfl.teams.forEach(function (team, club) { (team || []).forEach(function (p) { follow(p, club); }); });
    (nfl.market || []).forEach(function (p) { follow(p, -1); });
    // Someone the league no longer holds at all has left football.
    Object.keys(reg.people).forEach(function (pid) {
      var p = reg.people[pid], cur = open(p);
      if (seen[pid] || !cur || cur.level !== 'nfl' || cur.role || pid.indexOf('p:') !== 0) return;
      end(reg, pid, year, 'retired');
      changed++;
    });
    return changed;
  }
  // NFL head coaches (pro-league-core.js: rbCoaches, fired ones in
  // rbCoachPool) carry pid, the college coach's person id in
  // dynasty-coaches.js, when the NFL hired them from a school (uid). NFL
  // coordinators (pro-staff-core.js: rbStaff rows, rbStaffPool) carry pid,
  // a register person id, when they were hired out of the register (a
  // retired player). Returns how many records changed.
  function syncCoaches(reg, nfl, year) {
    if (!reg || !nfl) return 0;
    year = num(year, 0);
    var changed = 0, seen = {};
    function track(pid, info, stop, active, why) {
      var person = get(reg, pid), before = person ? JSON.stringify(person) : '';
      person = add(reg, pid, info);
      seen[pid] = true;
      if (active) move(reg, pid, stop, year);
      else {
        var cur = open(person);
        if (cur && cur.level === 'nfl') end(reg, pid, year, why === 'retired' ? 'retired' : 'fired');
      }
      if (JSON.stringify(person) !== before) changed++;
    }
    function head(c, active) {
      // A former player who rose from coordinator (pro-staff.js sets person).
      if (c && typeof c.person === 'string' && get(reg, c.person)) {
        track(c.person, {role: 'HC'}, {level: 'nfl', team: c.club, ref: 'hc' + c.id, role: 'HC'}, active, c.why);
        return;
      }
      if (!c || !(num(c.pid, 0) > 0)) return;
      var pid = id('collegeCoach', c.pid);
      var fresh = !get(reg, pid);
      add(reg, pid, {name: c.n, role: 'HC', born: c.age != null ? year - num(c.age, 50) : null});
      if (fresh) move(reg, pid, {level: 'college', team: num(c.uid, -1), ref: c.pid, role: 'HC'}, null);
      track(pid, {name: c.n}, {level: 'nfl', team: c.club, ref: 'hc' + c.id, role: 'HC'}, active, c.why);
    }
    function coordinator(c, active) {
      if (!c || typeof c.pid !== 'string' || !get(reg, c.pid)) return;
      track(c.pid, {role: c.role}, {level: 'nfl', team: c.club, ref: 'st' + c.id, role: c.role}, active, c.why);
    }
    (nfl.rbCoaches || []).forEach(function (c) { head(c, !!c && c.club >= 0); });
    (nfl.rbCoachPool || []).forEach(function (c) { head(c, false); });
    (nfl.rbStaff || []).forEach(function (row) {
      if (row) ['OC', 'DC'].forEach(function (r) { coordinator(row[r], !!row[r] && row[r].club >= 0); });
    });
    (nfl.rbStaffPool || []).forEach(function (c) { coordinator(c, false); });
    // A coach the league no longer holds at all has retired.
    Object.keys(reg.people).forEach(function (pid) {
      var p = reg.people[pid], cur = open(p);
      if (seen[pid] || !cur || cur.level !== 'nfl' || !cur.role) return;
      end(reg, pid, year, 'retired');
      changed++;
    });
    return changed;
  }
  // Retired players who could coach one side of the ball: retired 1 to 8
  // seasons ago, 30 to 55 years old (when known), not coaching yet. Your
  // former players and honored players are three times as likely.
  var SIDE = {OC: ['QB', 'RB', 'WR', 'TE', 'OL'], DC: ['DL', 'OLB', 'MLB', 'DB', 'S']};
  function formerPlayer(reg, year, role, rnd) {
    if (!reg || !SIDE[role]) return null;
    year = num(year, 0);
    rnd = typeof rnd === 'function' ? rnd : Math.random;
    var pool = [], total = 0;
    Object.keys(reg.people).sort().forEach(function (pid) {
      var p = reg.people[pid], age = p.born != null ? year - p.born : null;
      if (p.retired == null || year - p.retired < 1 || year - p.retired > 8 || open(p) || p.picked === year) return;
      if (SIDE[role].indexOf(p.pos) < 0 || p.stops.some(function (s) { return !!s.role; })) return;
      if (age != null && (age < 30 || age > 55)) return;
      var w = p.mine || p.honors.length ? 3 : 1;
      pool.push([p, w]); total += w;
    });
    if (!pool.length) return null;
    var r = rnd() * total, pick = pool[pool.length - 1][0];
    for (var i = 0; i < pool.length; i++) { r -= pool[i][1]; if (r < 0) { pick = pool[i][0]; break; } }
    pick.picked = year;
    return {pid: pick.id, n: pick.name, age: pick.born != null ? year - pick.born : 36, pos: pick.pos};
  }
  function formerPros(reg, uid, skip) {
    var out = [];
    if (!reg) return out;
    Object.keys(reg.people).sort().forEach(function (pid) {
      var p = reg.people[pid];
      var col = p.stops.filter(function (s) { return s.level === 'college' && !s.role && Number(s.team) === Number(uid); })[0];
      var pro = p.stops.filter(function (s) { return s.level === 'nfl' && !s.role; });
      if (!col || !pro.length) return;
      if (skip && pro.some(function (s) { return skip[s.ref]; })) return;
      out.push({person: p, college: col, firstNfl: pro[0], now: open(p)});
    });
    return out;
  }
  function valid(reg) {
    return !!reg && reg.v === VERSION && reg.people && typeof reg.people === 'object' && !Array.isArray(reg.people) &&
      reg.refs && typeof reg.refs === 'object' && !Array.isArray(reg.refs);
  }
  // An empty save value is an empty register. A broken or newer one is
  // null: the caller keeps the original text and runs with no register, so
  // a newer version is never overwritten.
  function parse(text) {
    if (!text) return create();
    try {
      var reg = JSON.parse(decodeURIComponent(String(text)));
      if (!valid(reg)) return null;
      // Keep malformed or newer registers untouched rather than letting a
      // bad history stop later players updating on every sync.
      return Object.keys(reg.people).every(function (pid) {
        var p = reg.people[pid];
        return p && p.id === pid && Array.isArray(p.honors) && Array.isArray(p.stops) &&
          p.stops.every(function (s) { return s && LEVELS.indexOf(s.level) >= 0; });
      }) ? reg : null;
    } catch (_) { return null; }
  }
  function stringify(reg) { return valid(reg) ? encodeURIComponent(JSON.stringify(reg)) : ''; }

  var api = {VERSION: VERSION, DEFAULTS: DEFAULTS, create: create, id: id, add: add, move: move, end: end,
    find: find, formerPros: formerPros, honor: honor, history: history, prune: prune, syncPlayers: syncPlayers, syncCoaches: syncCoaches, formerPlayer: formerPlayer, parse: parse, stringify: stringify, get: get};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (root) root.RBC27PeopleCore = api;
})(typeof window === 'undefined' ? null : window);
