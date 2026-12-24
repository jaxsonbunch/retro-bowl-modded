/* RBC27 team schedules: League > SCHEDULE gets a TEAMS button that opens a
 * screen to view any school's season (pick it Exhibition-style) (week, opponent,
 * home / away / neutral, rivalry name, score, record, postseason games).
 *
 * Read-only: it only reads the season's fixture list (master.gmlschedule),
 * so it changes no rule and adds nothing to the save.
 *
 * Three parts, kept apart so each can be fixed on its own:
 *   RBC27TeamSchedule.rows(fixtures, teamId, teams, names)   plain logic
 *        (no game calls; tests/team-schedule.test.cjs runs it in Node)
 *   read()            turns the game's fixture maps into plain objects
 *   open(teamId)      the HTML screen (ui-kit.js look)
 *
 * Debug toggle 'teamSchedules' (test) until it ships. Offline only.
 */
(function (root) {
  'use strict';

  // ---- Plain logic (Node-testable) ---------------------------------------
  // fixtures: [{week, away, home, as, hs, cid, rivalry, neutral, cat}]
  //   as / hs = away / home score, -1 when not played
  // teams:    {uid: {name, tla, conference}}
  // names:    {competitionUid: 'Name'} for postseason labels
  function rows(fixtures, teamId, teams, names) {
    teamId = Number(teamId);
    names = names || {};
    var me = teams[teamId] || {};
    var record = {w: 0, l: 0, t: 0, cw: 0, cl: 0, ct: 0};
    var out = [];
    (fixtures || []).forEach(function (f) {
      var away = Number(f.away), home = Number(f.home);
      if (away !== teamId && home !== teamId) return;
      var oppId = away === teamId ? home : away, opp = teams[oppId] || {};
      var post = f.cid != null && f.cid !== -4 && f.cid !== '' && String(f.cid) !== '-4';
      var site = f.neutral ? 'N' : home === teamId ? 'vs' : 'at';
      var mine = away === teamId ? Number(f.as) : Number(f.hs);
      var theirs = away === teamId ? Number(f.hs) : Number(f.as);
      var played = mine >= 0 && theirs >= 0;
      var result = '';
      if (played) {
        var r = mine > theirs ? 'W' : mine < theirs ? 'L' : 'T';
        result = r + ' ' + mine + '-' + theirs;
        var conf = !post && opp.conference != null && opp.conference === me.conference;
        if (r === 'W') { record.w++; if (conf) record.cw++; }
        else if (r === 'L') { record.l++; if (conf) record.cl++; }
        else { record.t++; if (conf) record.ct++; }
      }
      out.push({
        week: Number(f.week) || 0,
        opponentId: oppId,
        opponent: opp.name || 'TBD',
        site: site,
        result: result,
        conference: !post && opp.conference != null && opp.conference === me.conference,
        label: post ? (names[String(f.cid)] || 'Postseason') : (f.rivalry || ''),
        postseason: post
      });
    });
    out.sort(function (a, b) { return a.week - b.week; });
    return {rows: out, record: record};
  }
  function recordText(r) {
    var all = r.w + '-' + r.l + (r.t ? '-' + r.t : '');
    var conf = r.cw + '-' + r.cl + (r.ct ? '-' + r.ct : '');
    return {all: all, conf: conf};
  }

  var api = {rows: rows, recordText: recordText};
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  if (!root || root.RBC27TeamSchedule) return;
  root.RBC27TeamSchedule = api;
  if (!root.RBC27) return;
  var RBC27 = root.RBC27, OWNER = 'dynasty/team-schedule';

  RBC27.knobs('Dynasty: new screens (test)', [
    {key: 'teamSchedules', label: 'League > Schedule: TEAMS button to view any school\'s schedule', toggle: true, on: true, fixed: true}
  ]);
  RBC27.feature({id: 'teamSchedules', area: 'dynasty', name: 'Team schedule viewer', default: true, online: 'off'});

  // ---- Reading the game (the only part that touches GameMaker) -----------
  function exists(map) { return !!(map && map !== -4 && root.ds_exists(map, 1)); }
  function get(map, key) { return root.ds_map_find_value(map, key); }
  function read() {
    var m = RBC27.master();
    if (!m || !m.gmlco_mode || !m.gmlschedule || !root.ds_exists(m.gmlschedule, 2)) return null;
    var fixtures = [], teams = {}, confs = {}, names = {}, i;
    for (i = 0; i < root.ds_list_size(m.gmlschedule); i++) {
      var f = root.ds_list_find_value(m.gmlschedule, i);
      if (!exists(f)) continue;
      fixtures.push({week: get(f, 'week'), away: get(f, 'away_team'), home: get(f, 'home_team'),
        as: get(f, 'away_score'), hs: get(f, 'home_score'), cid: get(f, 'cid'),
        rivalry: get(f, 'rivalry_name') || '', neutral: get(f, 'neutral_site') || '', cat: get(f, 'cat') || ''});
    }
    (m.gmlconferences || []).forEach(function (c) {
      var o = root.yyInst(m, m, c);
      if (o) confs[Number(o.gmluid)] = {name: String(o.gmlname || ''), tla: String(o.gmltla || ''), tier: Number(o.gmltier) || 0};
    });
    for (i = 0; i < root.ds_list_size(m.gmlteamlist); i++) {
      var t = root.ds_list_find_value(m.gmlteamlist, i);
      if (!exists(t) || Number(get(t, 'active')) === 0) continue;
      var conf = Number(get(t, 'conference'));
      if (!confs[conf] || !(confs[conf].tier > 0)) continue;
      teams[Number(get(t, 'uid'))] = {name: String(get(t, 'name') || ''), tla: String(get(t, 'tla') || ''), conference: conf};
    }
    (m.gmlcompetitions || []).forEach(function (c) {
      var o = root.yyInst(m, m, c);
      if (o && o.gmlname) names[String(o.gmluid)] = String(o.gmlname);
    });
    return {fixtures: fixtures, teams: teams, confs: confs, names: names,
      me: Number(m.gmlmyteam_id), week: Number(m.gmlweek) || 0, year: Number(m.gmlyear) || 1};
  }

  // ---- Screen -------------------------------------------------------------
  // The game's League layout on the ui-kit stage: school name between the
  // flip arrows, CHANGE TEAM opens the Exhibition-style picker
  // (menus/team-picker.js), games in one frame as plain rows (two columns).
  var UI = root.RBC27UI, at = UI.at, gp = UI.gp;
  var css = document.createElement('style');
  css.textContent = '#rbc-tsched{z-index:99991}' +
    '#rbc-tsched .ts-name{text-align:center;font-size:' + gp(16) + ';white-space:nowrap;overflow:hidden}' +
    '#rbc-tsched .ts-rec{text-align:center}' +
    '#rbc-tsched .ts-col{width:' + gp(218) + '}';
  var screen = null, data = null, visible = false, current = null;
  var ROWS = 8;   // per column; two columns = a full season plus postseason
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function build() {
    if (screen) return screen;
    document.head.appendChild(css);
    screen = el('div', 'rbc-ui-screen');
    screen.id = 'rbc-tsched';
    screen.setAttribute('role', 'dialog');
    document.body.appendChild(screen);
    screen.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-ts]');
      if (!b) return;
      var act = b.getAttribute('data-ts');
      if (act === 'back') close();
      else if (act === 'mine') pick(data && data.me);
      else if (act === 'change') changeTeam();
      else if (act === 'prev' || act === 'next') flip(act === 'next' ? 1 : -1);
      else if (act.indexOf('act') === 0) {
        var a = actions[Number(act.slice(3))];
        if (a) a.click(current, data);
      }
    });
    return screen;
  }
  // Arrows flip through the schools of the same conference, A to Z.
  function conferenceMates(uid) {
    var c = (data.teams[uid] || {}).conference;
    return Object.keys(data.teams).map(Number).filter(function (u) { return data.teams[u].conference === c; })
      .sort(function (a, b) { return data.teams[a].name.localeCompare(data.teams[b].name); });
  }
  function flip(d) {
    var list = conferenceMates(current), i = list.indexOf(current);
    if (list.length > 1) show(list[(i + d + list.length) % list.length]);
  }
  function changeTeam() {
    if (!root.RBC27TeamPicker) return;
    root.RBC27TeamPicker.open({title: 'SCHEDULES', teams: data.teams, confs: data.confs, selected: current,
      fill: getComputedStyle(screen).getPropertyValue('--rbc-ui-fill'), onPick: show});
  }
  function pick(uid) {
    if (uid == null || !data.teams[uid]) return;
    show(uid);
  }
  function show(uid) {
    current = uid;
    var r = rows(data.fixtures, uid, data.teams, data.names), rec = recordText(r.record);
    var t = data.teams[uid] || {}, conf = data.confs[t.conference] || {};
    var h = '<div class="rbc-ui-stage">' + UI.header('SCHEDULES') +
      UI.button('MY TEAM', {attrs: {'data-ts': 'mine', style: at(14, 40, 72, 30)}}) +
      '<button type="button" class="rbc-ui-tri rbc-ui-l" data-ts="prev" aria-label="Previous school" style="' + at(92, 40) + '"></button>' +
      '<div class="ts-name" style="' + at(110, 40, 260) + '">' + UI.esc(String(t.name || '').toUpperCase()) + '</div>' +
      '<div class="ts-rec rbc-ui-dim" style="' + at(110, 60, 260) + '">' + rec.all + ' &middot; ' + rec.conf + ' ' + UI.esc(conf.tla || 'CNF') + '</div>' +
      '<button type="button" class="rbc-ui-tri rbc-ui-r" data-ts="next" aria-label="Next school" style="' + at(374, 40) + '"></button>' +
      UI.button('CHANGE<br>TEAM', {attrs: {'data-ts': 'change', style: at(394, 40, 72, 30)}}) +
      '<div class="rbc-ui-frame" style="' + at(14, 84, 452, 138) + '"><div class="rbc-ui-ft rbc-ui-cols">' +
        '<span style="left:' + gp(6) + '">WK</span><span style="left:' + gp(26) + '">OPPONENT</span><span style="left:' + gp(176) + '">RESULT</span>' +
        '<span style="left:' + gp(228) + '">WK</span><span style="left:' + gp(248) + '">OPPONENT</span><span style="left:' + gp(398) + '">RESULT</span></div></div>';
    var nowDone = false, cells = r.rows.map(function (g) {
      var res = g.result, cls = res.charAt(0) === 'W' ? 'rbc-ui-good' : res.charAt(0) === 'L' ? 'rbc-ui-bad' : '';
      var now = !res && !nowDone && g.week >= data.week;
      if (now) nowDone = true;
      return '<div class="rbc-ui-row">' +
        '<span style="width:' + gp(18) + '"' + (now ? ' class="rbc-ui-gold"' : '') + '>' + (g.postseason ? 'PS' : g.week) + '</span>' +
        '<span style="width:' + gp(18) + '">' + (g.site === 'N' ? 'N' : g.site) + '</span>' +
        '<span style="width:' + gp(128) + '">' + UI.esc(g.opponent.toUpperCase()) + (g.conference ? '*' : '') + '</span>' +
        '<span style="width:' + gp(54) + ';text-align:right" class="' + cls + '">' + UI.esc(res) + '</span></div>';
    });
    if (!cells.length) cells.push('<div class="rbc-ui-row rbc-ui-dim">NO GAMES SCHEDULED.</div>');
    h += '<div class="ts-col" style="' + at(22, 92) + '">' + cells.slice(0, ROWS).join('') + '</div>';
    h += '<div class="ts-col" style="' + at(244, 92) + '">' + cells.slice(ROWS, ROWS * 2).join('') + '</div>';
    h += UI.icon('back', {label: 'Back', attrs: {'data-ts': 'back', style: at(5, 230, 32, 31)}}) +
      '<div class="rbc-ui-dim" style="' + at(46, 242) + '">* CONFERENCE</div>';
    // Buttons other dynasty screens add here (addAction), e.g. planning
    // next season's non-conference games from your own schedule.
    var x = 466;
    actions.forEach(function (a, i) {
      try {
        if (a.show && !a.show(uid, data)) return;
        x -= 112;
        h += UI.button(UI.esc(a.label), {attrs: {'data-ts': 'act' + i, style: at(x, 232, 104, 30)}});
      } catch (e) { console.warn('[RBC27 team schedule] action failed', e); }
    });
    screen.innerHTML = h + '</div>';
  }
  var actions = [];
  function addAction(a) { if (a && a.label && typeof a.click === 'function') actions.push(a); }
  // The League screens are drawn in the screen colour (team colours when
  // Team Colors is on); use the same one so the page reads as part of it.
  function screenColour() {
    var c = Number(root.global && root.global.gmlc_background);
    if (!Number.isFinite(c) || c < 0) return null;
    var hex = function (v) { return ('0' + (v & 255).toString(16)).slice(-2); };
    return '#' + hex(c) + hex(c >> 8) + hex(c >> 16); // GameMaker colours are BGR
  }
  function open(uid) {
    data = read();
    if (!data) return;
    build();
    var bg = screenColour();
    screen.style.setProperty('--rbc-ui-fill', bg || '#0b3069');
    screen.style.display = 'flex';
    visible = true;
    pick(uid != null && data.teams[uid] ? uid : data.me);
  }
  function close() {
    if (screen) screen.style.display = 'none';
    visible = false;
  }

  // ---- TEAMS button on League > SCHEDULE ----------------------------------
  // The schedule view (mode 2) has REVIEW at x 30, PAGE UP at 230 and PAGE
  // DOWN at 340 on row y 190, each 3.125 wide (100 room px). TEAMS goes in
  // the gap between REVIEW and PAGE UP.
  // Registered with menus/league-buttons.js, which owns the League screen init.
  RBC27.leagueButtons.add(OWNER, {text: 'TEAMS', x: 135, y: 190, xscale: 2.8, modes: [2],
    when: function () { return RBC27.on('teamSchedules'); }, click: function () { open(); }});

  api.open = open;
  api.close = close;
  api.addAction = addAction;
  api.refresh = function () { if (visible && data) { data = read() || data; show(current); } };
  api.read = read;
  Object.defineProperty(api, 'visible', {get: function () { return visible; }});
})(typeof window !== 'undefined' ? window : null);
