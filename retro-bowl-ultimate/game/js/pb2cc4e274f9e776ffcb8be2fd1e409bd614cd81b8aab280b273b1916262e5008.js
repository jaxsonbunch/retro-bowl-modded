/*
 * RBC27 past champions: every conference's champion (and each division's
 * national champion) kept year by year in the dynasty save, with a League
 * screen page to look back through them.
 *
 * The game only remembers your own titles (yearbook rows). This file writes
 * down every conference's champion once its season is decided:
 *   - a conference with a title game: the winner of that game;
 *   - a conference without one: the top of its standings (conference win
 *     percentage, then overall, then poll points), the same team the
 *     CONFERENCE tab lists first;
 *   - national: the winner of each division's final (FBS, FCS, D2).
 * It checks after every week from the end of the regular season on, so the
 * entry is in before the year rolls over. Old saves start with your own
 * conference titles back-filled from the yearbook.
 *
 * Page: League > CHAMPS (title row, left). Conference view flips through
 * conferences (yours first); NATIONAL lists the national champions of a
 * division. Your school's rows are grey, as in the game's own lists.
 *
 * Real history (debug toggle realHistory, on by default): below the dynasty's
 * own seasons, under a REAL HISTORY line, the page lists the real champions
 * before the dynasty began: FBS national champions back to 1869, FCS from
 * 1978, D2 from 1973, and every FBS conference back to its first season
 * (data file dynasty/real-history-data.js, rebuilt by tools/real-history.cjs).
 * It is read-only data, so it needs nothing in the save and old saves show
 * it too. Seasons at or after the dynasty's first year are left out. The line
 * under the conference name counts titles, real and dynasty, to name the
 * leader. Not shown in High School Dynasty.
 *
 * Three parts, kept apart:
 *   RBC27PastChampions.decide(teams, fixtures)  plain logic (Node test:
 *        tests/past-champions.test.cjs); .realRows / .leader for history
 *   read() / record()   game data in, entries out (save field rb_past_champs)
 *   open()              the HTML page (ui-kit.js stage grammar)
 *
 * Owns: nothing. Uses: RBC27.week (after), RBC27.saveFields, RBC27.leagueButtons.
 * Online: off (dynasty). Debug toggles: pastChampions (shipped on),
 * realHistory (on by default).
 */
(function (root) {
  'use strict';

  // ---- Plain logic ------------------------------------------------------------
  // teams:    [{uid, conf, w, l, cw, cl, pts}]
  // fixtures: [{cid, mid, away, home, as, hs}]   (as/hs -1 = not played)
  // confs:    [{uid, title}]  title = true when the conference has a title game
  // Returns {confUid: {w: champUid, opp, ws, os} | null (not decided yet)}.
  var TITLE_GAME = function (cid) { return cid >= 6000 && cid < 8000; };
  var FINALS = {1000: 1, 2000: 1, 3000: 1, 4000: 2, 4100: 3};
  function nationalTier(f) {
    if (f.schoolTier) return f.schoolTier;
    var tier = FINALS[Number(f.cid)];
    // Each rotating FBS final is its own one-game competition. Native
    // templates leave MID empty on those games, unlike the FCS/D2 brackets.
    return tier === 1 || String(f.mid) === '1.01' || f.cat === 'f' ? tier : undefined;
  }
  function historyTier(subdivision, result) {
    return String(result).toLowerCase() === 'win' ? {FBS: 1, FCS: 2, D2: 3}[String(subdivision).toUpperCase()] : undefined;
  }
  function pct(w, l) { return w + l > 0 ? w / (w + l) : 0; }
  function standingsTop(list) {
    var best = null;
    list.forEach(function (t) {
      if (!best) { best = t; return; }
      var a = pct(t.cw, t.cl), b = pct(best.cw, best.cl);
      if (a !== b) { if (a > b) best = t; return; }
      a = pct(t.w, t.l); b = pct(best.w, best.l);
      if (a !== b) { if (a > b) best = t; return; }
      if ((t.pts || 0) > (best.pts || 0)) best = t;
    });
    return best;
  }
  function decide(teams, fixtures, confs, regularDone) {
    var byConf = {}, confOf = {};
    teams.forEach(function (t) { (byConf[t.conf] = byConf[t.conf] || []).push(t); confOf[t.uid] = t.conf; });
    var out = {};
    confs.forEach(function (c) {
      var games = fixtures.filter(function (f) {
        return TITLE_GAME(Number(f.cid)) && confOf[f.away] === c.uid && confOf[f.home] === c.uid;
      });
      if (games.length) {
        var g = games[games.length - 1];
        if (!(g.as >= 0 && g.hs >= 0) || g.as === g.hs) { out[c.uid] = null; return; }
        var awayWon = g.as > g.hs;
        out[c.uid] = {w: awayWon ? g.away : g.home, opp: awayWon ? g.home : g.away,
          ws: awayWon ? g.as : g.hs, os: awayWon ? g.hs : g.as};
        return;
      }
      // A conference that plays a title game but hasn't scheduled it yet.
      if (c.title || !regularDone || !byConf[c.uid]) { out[c.uid] = null; return; }
      var top = standingsTop(byConf[c.uid]);
      out[c.uid] = top ? {w: top.uid, opp: -1, ws: -1, os: -1} : null;
    });
    // National finals: the deciding game (mid 1.01) of each division's playoff.
    fixtures.forEach(function (f) {
      var tier = nationalTier(f);
      if (!tier || !(f.away >= 0 && f.home >= 0 && f.as >= 0 && f.hs >= 0) || f.as === f.hs) return;
      var awayWon = f.as > f.hs;
      out[-tier] = {w: awayWon ? f.away : f.home, opp: awayWon ? f.home : f.away,
        ws: awayWon ? f.as : f.hs, os: awayWon ? f.hs : f.as};
    });
    return out;
  }
  // Real seasons before the dynasty: list = data rows [season, champ, rec,
  // ws, os, opp] (newest first), first = the dynasty's first season. Returns
  // rows with shared = true when a season has more than one champion and
  // top = false on all but a season's first row.
  function realRows(list, first) {
    var out = [], count = {};
    (list || []).forEach(function (r) { if (r[0] < first) count[r[0]] = (count[r[0]] || 0) + 1; });
    (list || []).forEach(function (r) {
      if (!(r[0] < first)) return;
      out.push({season: r[0], champ: r[1], rec: r[2] || '', ws: r.length > 3 ? r[3] : -1, os: r.length > 3 ? r[4] : -1,
        opp: r.length > 5 ? r[5] : null, shared: count[r[0]] > 1, top: !out.length || out[out.length - 1].season !== r[0]});
    });
    return out;
  }
  // The school with the most titles in a list of champions (uids or names,
  // a shared title counts for each), and its count. Ties go to the school
  // that won one most recently (lists are newest first).
  function leader(champs) {
    var n = {}, best = null;
    champs.forEach(function (c) { n[c] = (n[c] || 0) + 1; });
    champs.forEach(function (c) { if (best === null || n[c] > n[best]) best = c; });
    return best === null ? null : {champ: best, titles: n[best]};
  }
  // Entries are compact arrays: [year, conf (negative = national tier), champ,
  // wins, losses, opponent (-1 none), champ score, opponent score].
  function encode(list) { return encodeURIComponent(JSON.stringify(list)); }
  function decode(text) {
    try { var v = JSON.parse(decodeURIComponent(String(text || ''))); return Array.isArray(v) ? v.filter(Array.isArray) : []; }
    catch (_) { return []; }
  }
  var api = {decide: decide, encode: encode, decode: decode, standingsTop: standingsTop, historyTier: historyTier,
    realRows: realRows, leader: leader};
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  if (!root || root.RBC27PastChampions) return;
  root.RBC27PastChampions = api;
  if (!root.RBC27 || !root.RBC27UI) return;
  var RBC27 = root.RBC27, UI = root.RBC27UI, at = UI.at, gp = UI.gp, esc = UI.esc;
  var OWNER = 'dynasty/past-champions', FIELD = 'rb_past_champs';

  RBC27.knobs('Dynasty: new screens (test)', [
    {key: 'pastChampions', label: 'League > CHAMPS: past conference + national champions', toggle: true, on: true, fixed: true}
  ]);
  RBC27.knobs('New features (test)', [
    {key: 'realHistory', label: 'League > CHAMPS: real champions before the dynasty (national since 1869, FBS conferences)', toggle: true, on: true}
  ]);
  RBC27.feature({id: 'pastChampions', area: 'dynasty', name: 'Past champions', default: true, online: 'off'});
  RBC27.feature({id: 'realHistory', area: 'dynasty', name: 'Real champions history', default: true, online: 'off'});
  function on() { return RBC27.on('pastChampions'); }
  function realOn(m) { return !!root.RBC27RealHistoryData && !(m && m.rbHS) && RBC27.on('realHistory'); }
  // Real rows for a conference uid (key >= 0) or national tier (-1 FBS..).
  function realFor(m, key, first) {
    if (!realOn(m)) return [];
    var D = root.RBC27RealHistoryData;
    return realRows(key >= 0 ? D.conf[key] : D.nat[-key], first);
  }

  // ---- Game data ------------------------------------------------------------------
  function exists(map) { return !!(map && map !== -4 && root.ds_exists(map, 1)); }
  function get(map, key) { try { return root.ds_map_find_value(map, key); } catch (_) { return undefined; } }
  function num(v, d) { v = Number(v); return isFinite(v) ? v : d; }
  function college(m) { try { return !!(m && m.gmlco_mode && root.gml_Script_s_is_co_mode(m, m)); } catch (_) { return false; } }

  var entries = [];   // this save's list (loaded / saved with the dynasty)
  var backfilled = false;

  function confList(m) {
    var out = [];
    (m.gmlconferences || []).forEach(function (c) {
      var o = root.yyInst(m, m, c);
      if (!o || !(Number(o.gmltier) > 0) || Number(o.gmlactive) === 0) return;
      var name = String(o.gmlname || '');
      if (/independents/i.test(name)) return;
      out.push({uid: Number(o.gmluid), name: name, tla: String(o.gmltla || ''), tier: Number(o.gmltier),
        title: String(o.gmlcompletion || '') === 'champ'});
    });
    return out;
  }
  function schoolTitles(m){
    return m.rbHS?RBC27.schoolPlayoffs(m.rbHS).titles.map(t=>[t.uid-10000,t.name]):[];
  }
  function read(m) {
    var teams = [], fixtures = [], i, schoolKeys=new Set(schoolTitles(m).map(t=>t[0]+10000));
    for (i = 0; i < root.ds_list_size(m.gmlteamlist); i++) {
      var t = root.ds_list_find_value(m.gmlteamlist, i);
      if (!exists(t) || Number(get(t, 'active')) === 0) continue;
      teams.push({uid: num(get(t, 'uid'), -1), conf: num(get(t, 'conference'), -1), w: num(get(t, 'wins'), 0), l: num(get(t, 'losses'), 0),
        cw: num(get(t, 'wins_cnf'), 0), cl: num(get(t, 'losses_cnf'), 0), pts: num(get(t, 'ranking_points_season'), 0)});
    }
    for (i = 0; i < root.ds_list_size(m.gmlschedule); i++) {
      var f = root.ds_list_find_value(m.gmlschedule, i);
      if (!exists(f)) continue;
      var cid = num(get(f, 'cid'), -1);
      var cat = get(f, 'cat');
      var schoolFinal=m.rbHS && schoolKeys.has(cid) && cat==='f';
      if (!(TITLE_GAME(cid) || FINALS[cid] || schoolFinal)) continue;
      fixtures.push({cid: cid, cat: cat, schoolTier:schoolFinal?cid-10000:0, mid: get(f, 'mid'), away: num(get(f, 'away_team'), -1), home: num(get(f, 'home_team'), -1),
        as: num(get(f, 'away_score'), -1), hs: num(get(f, 'home_score'), -1), week: num(get(f, 'week'), 0)});
    }
    fixtures.sort(function (a, b) { return a.week - b.week; });
    return {teams: teams, fixtures: fixtures};
  }
  function has(year, conf) {
    for (var i = 0; i < entries.length; i++) if (entries[i][0] === year && entries[i][1] === conf) return true;
    return false;
  }
  function record(m, nationalOnly) {
    if (!college(m) || !(num(m.gmlweek, 0) > num(m.gmllast_week_regular, 99))) return 0;
    var year = num(m.gmlyear, 1), confs = confList(m), d = read(m), added = 0;
    var won = decide(d.teams, d.fixtures, confs, true), recs = {};
    d.teams.forEach(function (t) { recs[t.uid] = t; });
    Object.keys(won).forEach(function (k) {
      var c = Number(k), r = won[k];
      if (!r || (nationalOnly && c >= 0) || has(year, c)) return;
      var t = recs[r.w] || {w: 0, l: 0};
      entries.push([year, c, r.w, t.w, t.l, r.opp, r.ws, r.os]);
      added++;
    });
    return added;
  }
  // Old saves: your own conference titles from the yearbook.
  function backfill(m) {
    if (backfilled || !college(m) || !m.gmlhistory) return;
    backfilled = true;
    var confs = confList(m);
    try {
      for (var i = 0; i < root.ds_list_size(m.gmlhistory); i++) {
        var h = root.ds_list_find_value(m.gmlhistory, i);
        if (!exists(h)) continue;
        var y = num(get(h, 'year'), 0), uid = num(get(h, 'uid'), -1);
        var tier = !m.rbHS && historyTier(get(h, 'subdivision'), get(h, 'subdivision_champ'));
        if (tier && y > 0 && uid >= 0 && !has(y, -tier))
          entries.push([y, -tier, uid, num(get(h, 'wins'), 0), num(get(h, 'losses'), 0), -1, -1, -1]);
        var cid = num(get(h, 'conf_champ_win'), -1);
        if (cid === -1) continue;
        var name = '';
        try { var comp = root.gml_Script_s_get_competition(m, m, cid); name = comp && comp !== -4 ? String(root.yyInst(m, m, comp).gmlname || '') : ''; } catch (_) {}
        var conf = -999;
        confs.forEach(function (c) { if (name && name.toLowerCase().indexOf(c.name.toLowerCase()) === 0) conf = c.uid; });
        if (conf === -999 || has(y, conf)) continue;
        entries.push([y, conf, num(get(h, 'uid'), -1), num(get(h, 'wins'), 0), num(get(h, 'losses'), 0), -1, -1, -1]);
      }
    } catch (e) { console.warn('[RBC27 past champions] back-fill failed', e); }
  }

  RBC27.week.listen(OWNER, {
    before: function (ctx) {
      if (on()) record(ctx.master, true); // the final may disappear at season rollover
    },
    after: function (ctx) {
      if (!on()) return;
      try { backfill(ctx.master); record(ctx.master); } catch (e) { console.warn('[RBC27 past champions] record failed', e); }
    }
  });
  RBC27.saveFields.add(OWNER, {
    save: function (io) {
      try { if (on()) record(RBC27.master(), true); } catch (e) { console.warn('[RBC27 past champions] save capture failed', e); }
      io.string(FIELD, entries.length ? encode(entries) : '');
    },
    load: function (io) { entries = decode(io.string(FIELD, '')); backfilled = false; }
  });

  // ---- The page -------------------------------------------------------------------------
  var logos = null;
  function loadLogos() {
    if (logos) return Promise.resolve(logos);
    var map = {};
    return Promise.all(['html5game/v2/lookup.csv', 'html5game/v2/d2/lookup.csv'].map(function (src) {
      return fetch(src, {credentials: 'same-origin'}).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
        var lines = t.replace(/\r/g, '').split('\n'), head = (lines.shift() || '').split('\t').map(function (s) { return s.toLowerCase(); });
        var iu = head.indexOf('uid'), il = head.indexOf('logo');
        if (iu < 0 || il < 0) return;
        lines.forEach(function (line) {
          var p = line.split('\t'), uid = Number(p[iu]);
          if (Number.isInteger(uid) && p[il] && !map[uid]) map[uid] = 'html5game/logos/' + p[il].split('/').map(encodeURIComponent).join('/');
        });
      }).catch(function () {});
    })).then(function () { logos = map; return map; });
  }
  var css = document.createElement('style');
  css.textContent = '#rbc-champs{z-index:99991}' +
    '#rbc-champs .pc-name{text-align:center;font-size:' + gp(12) + ';white-space:nowrap;overflow:hidden}' +
    '#rbc-champs .pc-sub{text-align:center;font-size:' + gp(8) + ';white-space:nowrap;overflow:hidden;opacity:.6}' +
    '#rbc-champs .pc-real{justify-content:center;opacity:.6;font-size:' + gp(8) + '}' +
    '#rbc-champs .pc-list{overflow-y:auto;overflow-x:hidden;scrollbar-width:none}' +
    '#rbc-champs .pc-list::-webkit-scrollbar{display:none}' +
    '#rbc-champs .pc-logo{width:' + gp(16) + ';height:' + gp(12) + ';object-fit:contain;image-rendering:pixelated;margin-right:' + gp(4) + '}';
  var page = null, view = 'conf', confIdx = 0, tierIdx = 0, state = null;
  var TIERS = [[-1, 'FBS'], [-2, 'FCS'], [-3, 'D2']];

  function screenColour() {
    var c = Number(root.global && root.global.gmlc_background);
    if (!Number.isFinite(c) || c < 0) return '#0b3069';
    var hex = function (v) { return ('0' + (v & 255).toString(16)).slice(-2); };
    return '#' + hex(c) + hex(c >> 8) + hex(c >> 16); // GameMaker colours are BGR
  }
  function teamInfo(m, uid) {
    if (typeof uid === 'string') return {name: uid, tla: uid}; // a real champion that isn't in the game
    try {
      var t = root.gml_Script_s_get_team_by_id(m, m, uid);
      if (exists(t)) return {name: String(get(t, 'name') || ''), tla: String(get(t, 'tla') || '')};
    } catch (_) {}
    return {name: 'SCHOOL ' + uid, tla: '?'};
  }
  function rows(conf) {
    return entries.filter(function (e) { return e[1] === conf; }).sort(function (a, b) { return b[0] - a[0]; });
  }
  function draw() {
    var m = RBC27.master();
    if (!m || !state) return;
    var me = num(m.gmlmyteam_id, -1), start = num(m.gmlstart_year, 2025);   // shown year = start_year + year (s_co_get_year)
    var key, label;
    if (view === 'conf') {
      var c = state.confs[confIdx] || {uid: -999, name: 'NO CONFERENCES'};
      key = c.uid; label = (m.rbHS?m.rbHS.classes[c.tier-1].name+' ':'')+c.name.toUpperCase();
    } else {
      key = state.tiers[tierIdx][0]; label = state.tiers[tierIdx][1] + (m.rbHS?' STATE CHAMPIONS':' NATIONAL CHAMPIONS');
    }
    var h = '<div class="rbc-ui-stage">' + UI.header('PAST CHAMPIONS');
    h += '<button type="button" class="rbc-ui-tri rbc-ui-l" data-pc="prev" aria-label="Previous" style="' + at(40, 34) + '"></button>';
    var real = realFor(m, key, start + 1);
    h += '<div class="pc-name" style="' + at(60, real.length ? 35 : 39, 360) + '">' + esc(label) + '</div>';
    h += '<button type="button" class="rbc-ui-tri rbc-ui-r" data-pc="next" aria-label="Next" style="' + at(426, 34) + '"></button>';
    h += '<div class="rbc-ui-frame" style="' + at(14, 66, 452, 158) + '"><div class="rbc-ui-ft rbc-ui-cols">' +
      '<span style="left:' + gp(8) + '">YEAR</span><span style="left:' + gp(52) + '">CHAMPION</span>' +
      '<span style="left:' + gp(238) + '">REC</span><span style="left:' + gp(290) + '">TITLE GAME</span></div></div>';
    var list = rows(key).map(function (e) {
      var t = teamInfo(m, e[2]), opp = e[5] >= 0 ? teamInfo(m, e[5]) : null, mine = e[2] === me;
      var logo = !m.rbHS && logos && logos[e[2]];
      var game = opp ? e[6] + '-' + e[7] + ' VS ' + opp.tla.toUpperCase() : (e[1] >= 0 ? 'STANDINGS' : '');
      return '<div class="rbc-ui-row' + (mine ? ' rbc-ui-dim' : '') + '">' +
        '<span style="width:' + gp(44) + '">' + (start + e[0]) + '</span>' +
        '<span style="width:' + gp(186) + ';display:flex;align-items:center">' + (logo ? '<img class="pc-logo" alt="" src="' + esc(logo) + '">' : '<i class="pc-logo"></i>') +
          esc(t.name.toUpperCase()) + '</span>' +
        '<span style="width:' + gp(52) + '">' + e[3] + '-' + e[4] + '</span>' +
        '<span style="width:' + gp(150) + '">' + esc(game) + '</span></div>';
    });
    if (real.length) {
      list.push('<div class="rbc-ui-row pc-real">- REAL HISTORY -</div>');
      real.forEach(function (r) {
        var t = teamInfo(m, r.champ), mine = r.champ === me, logo = typeof r.champ === 'number' && logos && logos[r.champ];
        var game = r.opp !== null && r.ws >= 0 ? r.ws + '-' + r.os + ' VS ' + teamInfo(m, r.opp).tla.toUpperCase() : r.shared ? 'SHARED' : '';
        list.push('<div class="rbc-ui-row' + (mine ? ' rbc-ui-dim' : '') + '">' +
          '<span style="width:' + gp(44) + '">' + (r.top ? r.season : '') + '</span>' +
          '<span style="width:' + gp(186) + ';display:flex;align-items:center">' + (logo ? '<img class="pc-logo" alt="" src="' + esc(logo) + '">' : '<i class="pc-logo"></i>') +
            esc(t.name.toUpperCase()) + '</span>' +
          '<span style="width:' + gp(52) + '">' + esc(r.rec || '-') + '</span>' +
          '<span style="width:' + gp(150) + '">' + esc(game) + '</span></div>');
      });
      // Under the name: how far back the list goes and who has won it most.
      var top = leader(rows(key).map(function (e) { return e[2]; }).concat(real.map(function (r) { return r.champ; })));
      if (top) h += '<div class="pc-sub" style="' + at(60, 50, 360) + '">' + esc('SINCE ' + real[real.length - 1].season + ' - MOST TITLES: ' +
        teamInfo(m, top.champ).name.toUpperCase() + ' ' + top.titles) + '</div>';
    }
    if (!list.length) list.push('<div class="rbc-ui-row rbc-ui-dim">NO CHAMPION RECORDED YET. SEASONS ARE ADDED AS THEY END.</div>');
    h += '<div class="pc-list" style="' + at(22, 76, 438, 144) + '">' + list.join('') + '</div>';
    h += UI.icon('back', {label: 'Back', attrs: {'data-pc': 'back', style: at(5, 230, 32, 31)}});
    h += UI.button(m.rbHS?'REGION':'CONFERENCE', {cls: view === 'conf' ? 'rbc-ui-sel' : '', attrs: {'data-pc': 'conf', style: at(150, 232, 104, 30)}});
    h += UI.button(m.rbHS?'STATE':'NATIONAL', {cls: view === 'nat' ? 'rbc-ui-sel' : '', attrs: {'data-pc': 'nat', style: at(262, 232, 96, 30)}});
    page.innerHTML = h + '</div>';
  }
  function open() {
    var m = RBC27.master();
    if (!m || !college(m)) return;
    try { backfill(m); record(m); } catch (_) {}
    var confs = confList(m), mine = num(get(m.gmlmyteam, 'conference'), -1);
    // Your conference first, then the rest by division and name.
    confs.sort(function (a, b) { return (b.uid === mine) - (a.uid === mine) || a.tier - b.tier || a.name.localeCompare(b.name); });
    state = {confs: confs, tiers:m.rbHS?schoolTitles(m).map(t=>[-t[0],t[1].replace(/ (?:State Championship|State Bowl|Championship)$/,'')]):TIERS};
    confIdx = 0; view = 'conf';
    var myTier = 1;
    try { myTier = num(root.gml_Script_s_get_subdivision(m, m, m.gmlmyteam), 1); } catch (_) {}
    tierIdx = Math.max(0, Math.min(state.tiers.length-1, myTier - 1));
    if (!page) {
      document.head.appendChild(css);
      page = document.createElement('div');
      page.id = 'rbc-champs';
      page.className = 'rbc-ui-screen';
      page.addEventListener('click', function (e) {
        var b = e.target.closest('[data-pc]');
        if (!b) return;
        var a = b.getAttribute('data-pc'), n = view === 'conf' ? state.confs.length : state.tiers.length;
        if (a === 'back') { page.style.display = 'none'; return; }
        if (a === 'conf' || a === 'nat') view = a;
        if (a === 'prev' || a === 'next') {
          var d = a === 'prev' ? -1 : 1;
          if (view === 'conf') confIdx = (confIdx + d + n) % Math.max(1, n);
          else tierIdx = (tierIdx + d + n) % n;
        }
        draw();
      });
      document.body.appendChild(page);
    }
    page.style.setProperty('--rbc-ui-fill', screenColour());
    draw();
    page.style.display = 'flex';
    loadLogos().then(function () { if (page.style.display === 'flex') draw(); });
  }

  RBC27.leagueButtons.add(OWNER, {
    text: 'CHAMPS', x: 6, y: 1, xscale: 2.3, yscale: .8,
    when: function () { return on() && college(RBC27.master()); },
    click: function () { open(); }
  });

  api.open = open;
  api.entries = function () { return entries.slice(); };
  api.record = function () { return record(RBC27.master()); };
})(typeof window !== 'undefined' ? window : null);
