/* RBC27 Trophy Room rules (plain code, no game calls; tests/trophy-core.test.cjs).
 *
 * The Trophy Room adds up every save's titles, awards and records. Each save
 * carries a small summary of itself (a "digest", written into the save file
 * by dynasty/trophy-room.js), and the room on this device is the set of
 * digests it has seen, one per save id. So importing three saves on a new
 * phone fills the room, and a save deleted on this device keeps its row.
 *
 *   digest = {v: 1, id, mode: 'dynasty'|'career', slot, name, diff, realism,
 *             at: {y, w},                        how far the save has got
 *             seasons: [{y, school, tla, uid, w, l, sub, rank, conf, bowl, champ, debug}],
 *             awards:  [{y, k: 'heisman'|'aa'|'fraa', n, pos, school}],
 *             records: [{tag, label, stat, who, y, school, yds}],
 *             career:  null | {round, pick, team, yds, td, g, w, transfers, done}}
 *
 *   TrophyCore.clean(d)        -> a digest with only known fields, or null
 *   TrophyCore.merge(room, d)  -> room with d kept, unless the room already
 *                                 holds that save further along (an older
 *                                 copy of a save never removes a trophy)
 *   TrophyCore.view(room)      -> {totals, items, legends, records, coaches}
 *                                 what the Trophy Room screen draws
 *   TrophyCore.encode(d) / decode(text)   the save-file string form
 */
(function (root) {
  'use strict';

  var V = 1, KINDS = {heisman: 1, aa: 1, fraa: 1};
  function n0(v) { v = Number(v); return Number.isFinite(v) ? v : 0; }
  function str(v, max) { return v == null ? '' : String(v).slice(0, max || 40); }
  function arr(v) { return Array.isArray(v) ? v : []; }

  function cleanSeason(s) {
    if (!s || !(n0(s.y) > 0)) return null;
    return {y: n0(s.y), school: str(s.school), tla: str(s.tla, 6), uid: n0(s.uid), w: n0(s.w), l: n0(s.l),
      sub: str(s.sub, 4), rank: n0(s.rank), conf: str(s.conf), bowl: str(s.bowl), champ: !!s.champ, debug: !!s.debug};
  }
  function cleanAward(a) {
    if (!a || !KINDS[a.k] || !(n0(a.y) > 0) || !a.n) return null;
    return {y: n0(a.y), k: a.k, n: str(a.n), pos: str(a.pos, 4), school: str(a.school)};
  }
  function cleanRecord(r) {
    if (!r || !r.tag || !(n0(r.stat) > 0)) return null;
    return {tag: str(r.tag), label: str(r.label, 48), stat: n0(r.stat), who: str(r.who), y: n0(r.y), school: str(r.school, 6), yds: !!r.yds};
  }
  function clean(d) {
    if (!d || typeof d !== 'object' || !d.id) return null;
    var c = d.career && typeof d.career === 'object' ? d.career : null;
    var at = d.at || {};
    return {
      v: V, id: str(d.id, 24), mode: d.mode === 'career' ? 'career' : 'dynasty', slot: n0(d.slot), name: str(d.name),
      diff: str(d.diff, 12), realism: !!d.realism, at: {y: n0(at.y), w: n0(at.w)},
      seasons: arr(d.seasons).map(cleanSeason).filter(Boolean).sort(function (a, b) { return a.y - b.y; }),
      awards: arr(d.awards).map(cleanAward).filter(Boolean),
      records: arr(d.records).map(cleanRecord).filter(Boolean),
      career: c ? {round: n0(c.round), pick: n0(c.pick), team: str(c.team), yds: n0(c.yds), td: n0(c.td), g: n0(c.g),
        w: n0(c.w), transfers: n0(c.transfers), done: !!c.done} : null
    };
  }

  function progress(d) { return n0(d.at && d.at.y) * 100 + n0(d.at && d.at.w); }
  function merge(room, d) {
    var r = room && room.v === V && room.saves && typeof room.saves === 'object' ? room : {v: V, saves: {}};
    var c = clean(d);
    if (!c) return r;
    var old = r.saves[c.id] ? clean(r.saves[c.id]) : null;
    if (old && progress(old) > progress(c)) return r;
    // A season the save marked as simmed with the debug tools stays marked,
    // even if a later digest no longer knows (its fixtures are gone).
    if (old) c.seasons.forEach(function (s) {
      var was = old.seasons.filter(function (o) { return o.y === s.y; })[0];
      if (was && was.debug) s.debug = true;
    });
    r.saves[c.id] = c;
    return r;
  }

  function encode(d) { var c = clean(d); return c ? encodeURIComponent(JSON.stringify(c)) : ''; }
  function decode(text) {
    if (typeof text !== 'string' || !text) return null;
    try { return clean(JSON.parse(decodeURIComponent(text))); } catch (_) { return null; }
  }

  // ---- What the screen draws ------------------------------------------------
  // Shelf order: national titles, Heismans, conference titles, bowls,
  // All-Americans; newest first inside each kind.
  var SHELF = {cup: 0, heis: 1, conf: 2, bowl: 3, star: 4};

  function saveLabel(d) {
    var s = d.slot >= 6 ? d.slot - 5 : d.slot;
    return (d.mode === 'career' ? 'CAREER ' : 'DYN ') + (s > 0 ? s : '?');
  }
  function view(room) {
    var saves = room && room.saves ? Object.keys(room.saves).map(function (k) { return clean(room.saves[k]); }).filter(Boolean) : [];
    var items = [], legends = [], coaches = [], best = {}, tot = {national: 0, conf: 0, bowls: 0, heisman: 0, careers: 0};
    var extra = {season: null, titles: null, fastest: null};
    function bump(tag, label, stat, who, where, yds) {
      if (!(stat > 0)) return;
      if (!best[tag] || stat > best[tag].stat) best[tag] = {tag: tag, label: label, stat: stat, who: who, where: where, yds: !!yds};
    }
    saves.forEach(function (d) {
      var label = saveLabel(d), titles = 0, w = 0, l = 0, path = [], pathUids = [], first = d.seasons.length ? d.seasons[0].y : 0;
      d.seasons.forEach(function (s) {
        w += s.w; l += s.l;
        if (s.school && path[path.length - 1] !== s.school) { path.push(s.school); pathUids.push(s.uid); }
        var base = {y: s.y, school: s.school, tla: s.tla, uid: s.uid, rec: s.w + '-' + s.l, rank: s.rank, sub: s.sub,
          save: d.id, saveLabel: label, mode: d.mode, debug: s.debug};
        if (s.champ) {
          titles++; tot.national++;
          items.push(Object.assign({kind: 'cup', title: (s.sub === 'FCS' ? 'FCS ' : '') + 'NATIONAL TITLE'}, base));
          if (extra.fastest === null || s.y - first + 1 < extra.fastest.stat)
            extra.fastest = {stat: s.y - first + 1, who: d.name, where: label};
        }
        if (s.conf) { tot.conf++; items.push(Object.assign({kind: 'conf', title: s.conf}, base)); }
        if (s.bowl) { tot.bowls++; items.push(Object.assign({kind: 'bowl', title: s.bowl}, base)); }
        if (!extra.season || s.w - s.l > extra.season.w - extra.season.l)
          extra.season = {w: s.w, l: s.l, who: s.school, where: 'Y' + s.y + ' ' + label};
      });
      if (titles && (!extra.titles || titles > extra.titles.stat)) extra.titles = {stat: titles, who: d.name, where: label};
      d.awards.forEach(function (a) {
        var row = {y: a.y, n: a.n, pos: a.pos, school: a.school, k: a.k, save: d.id, saveLabel: label, mode: d.mode};
        legends.push(row);
        if (a.k === 'heisman') {
          tot.heisman++;
          items.push({kind: 'heis', title: 'HEISMAN', y: a.y, school: a.school, n: a.n, pos: a.pos, save: d.id, saveLabel: label, mode: d.mode});
        } else if (a.k === 'aa') {
          items.push({kind: 'star', title: 'ALL-AMERICA', y: a.y, school: a.school, n: a.n, pos: a.pos, save: d.id, saveLabel: label, mode: d.mode});
        }
      });
      if (d.mode === 'career') {
        tot.careers++;
        if (d.career && d.career.done) {
          var lastSchool = d.seasons.length ? d.seasons[d.seasons.length - 1].school : '';
          legends.push({y: d.at.y, n: d.name, pos: 'QB', school: lastSchool, k: 'draft', round: d.career.round, pick: d.career.pick,
            team: d.career.team, save: d.id, saveLabel: label, mode: d.mode});
        }
        if (d.career) bump('career_pass_yds', 'PASSING YARDS (CAREER QB)', d.career.yds, d.name, label, true);
      }
      d.records.forEach(function (r) { bump(r.tag, r.label, r.stat, r.who, (r.y ? 'Y' + r.y + ' ' : '') + label, r.yds); });
      var champ = titles ? titles + ' NAT' : '';
      var conf = d.seasons.filter(function (s) { return s.conf; }).length, bowls = d.seasons.filter(function (s) { return s.bowl; }).length;
      var draft = d.career && d.career.done ? (d.career.round ? 'R' + d.career.round + ' #' + d.career.pick : 'UNDRAFTED') : '';
      coaches.push({save: d.id, saveLabel: label, mode: d.mode, name: d.name, path: path, pathUids: pathUids, years: d.seasons.length, w: w, l: l,
        titles: draft || champ || (conf ? conf + ' CONF' : bowls ? bowls + ' BOWL' + (bowls > 1 ? 'S' : '') : ''),
        at: d.at, slot: d.slot});
    });
    items.sort(function (a, b) { return SHELF[a.kind] - SHELF[b.kind] || b.y - a.y; });
    legends.sort(function (a, b) { return b.y - a.y || (a.k === 'heisman' ? -1 : b.k === 'heisman' ? 1 : 0); });
    coaches.sort(function (a, b) { return b.years - a.years || a.saveLabel.localeCompare(b.saveLabel); });
    var records = [];
    if (extra.season) records.push({tag: 'best_season', label: 'BEST SEASON', value: extra.season.w + '-' + extra.season.l, who: extra.season.who, where: extra.season.where});
    if (extra.titles) records.push({tag: 'most_titles', label: 'MOST TITLES, ONE SAVE', value: String(extra.titles.stat), who: extra.titles.who, where: extra.titles.where});
    if (extra.fastest) records.push({tag: 'fastest_title', label: 'FASTEST TO A TITLE', value: extra.fastest.stat + (extra.fastest.stat === 1 ? ' YR' : ' YRS'), who: extra.fastest.who, where: extra.fastest.where});
    Object.keys(best).sort().forEach(function (k) {
      var b = best[k];
      records.push({tag: k, label: b.label, value: String(Math.round(b.stat)).replace(/\B(?=(\d{3})+(?!\d))/g, ','), who: b.who, where: b.where});
    });
    return {totals: tot, items: items, legends: legends, records: records, coaches: coaches};
  }

  var api = {V: V, clean: clean, merge: merge, encode: encode, decode: decode, view: view, saveLabel: saveLabel};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root && !root.RBC27TrophyCore) root.RBC27TrophyCore = api;
})(typeof window !== 'undefined' ? window : null);
