/* RBC27 non-conference picks: from your own schedule (League > Schedule >
 * TEAMS > MY TEAM > NEXT SEASON) choose up to 2 non-conference opponents
 * for next season, home or away. Debug toggle 'nonConfPicks' (off).
 *
 * Who owns what:
 *   building the season   dynamic-schedule.js: conference games and rivalry
 *                         contracts first, then your picks (options.requests,
 *                         the same rules as any non-conference game), then
 *                         its own fill. If your picks leave the season
 *                         unbuildable it builds it without them.
 *   this file             the picks (saved on your team as
 *                         rb_nonconf_requests) and the screen
 * Offline college dynasty only.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27NonConf) return;
  var RBC27 = root.RBC27;
  var SHIPPED = {nonConfMax: 2};
  RBC27.knobs('Dynasty: new screens (test)', [
    {key: 'nonConfPicks', label: 'Schedule: pick next season\'s non-conference opponents (League > Schedule > TEAMS)', toggle: true, on: true, fixed: true},
    {key: 'nonConfMax', label: 'Schedule: non-conference games you can pick', min: 1, max: 4, step: 1, base: SHIPPED.nonConfMax, fixed: true}
  ]);
  RBC27.feature({id: 'nonConfPicks', area: 'dynasty', name: 'Non-conference schedule picks', default: true, online: 'off', tuning: SHIPPED});
  function maxPicks() { var v = RBC27.value('nonConfPicks', 'nonConfMax'); return Math.round(v == null ? SHIPPED.nonConfMax : v); }

  function exists(t) { return !!(t && t !== -4 && root.ds_exists(t, 1)); }
  function get(t, k) { return root.ds_map_find_value(t, k); }
  function coachDynasty(m) {
    try { return !!(m && m.gmlco_mode && !m.gmlqb_mode && !(root.global && root.global.gmlexhibition)); }
    catch (_) { return false; }
  }
  function active(m) { return RBC27.on('nonConfPicks') && !RBC27.online() && coachDynasty(m); }
  function myTeam(m) { try { return root.gml_Script_s_get_team_by_id(m, m, m.gmlmyteam_id); } catch (_) { return null; } }
  function saved(m) {
    var t = myTeam(m);
    try { return exists(t) ? JSON.parse(String(get(t, 'rb_nonconf_requests') || 'null')) : null; } catch (_) { return null; }
  }
  function store(m, v) { var t = myTeam(m); if (exists(t)) root.ds_map_set(t, 'rb_nonconf_requests', JSON.stringify(v)); }

  // ---- For dynamic-schedule.js --------------------------------------------
  function requests(m, season) {
    if (!active(m)) return [];
    var s = saved(m);
    if (!s || Number(s.season) !== Number(season) || !Array.isArray(s.picks)) return [];
    var me = Number(m.gmlmyteam_id);
    return s.picks.slice(0, maxPicks()).map(function (p) {
      return {team: me, opponent: Number(p.uid), home: !!p.home, name: 'Scheduled by you'};
    });
  }
  function placed(m, season, list) {
    var s = saved(m);
    if (!s || Number(s.season) !== Number(season)) return;
    s.placed = list.map(function (r) { return r.opponent; });
    store(m, s);
    var missed = s.picks.length - s.placed.length;
    if (missed > 0) console.info('[RBC27 non-conference] ' + missed + ' of your picks did not fit the season');
  }

  // ---- Screen --------------------------------------------------------------------
  // Native layout (ui-kit stage): picks as plain rows in one frame, HOME / AWAY
  // as a gold pick, opponents chosen in the Exhibition-style team picker.
  var UI = root.RBC27UI, at = UI.at, gp = UI.gp;
  var css = document.createElement('style');
  css.textContent = '#rbc-ncs{z-index:99992}#rbc-ncs .nc-help{line-height:1.5}';
  var box = null, st = null;
  function build() {
    if (box) return;
    document.head.appendChild(css);
    box = document.createElement('div');
    box.id = 'rbc-ncs';
    box.className = 'rbc-ui-screen';
    box.setAttribute('role', 'dialog');
    box.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-nc]');
      if (!b) return;
      var act = b.getAttribute('data-nc'), i = Number(b.getAttribute('data-i'));
      if (act === 'home' || act === 'away') { st.picks[i].home = act === 'home'; render(); }
      else if (act === 'remove') { st.picks.splice(i, 1); render(); }
      else if (act === 'add') addPick();
      else if (act === 'save') { store(st.m, {season: st.season, picks: st.picks}); close(); }
      else if (act === 'back') close();
    });
    document.body.appendChild(box);
  }
  // Schools you may pick: outside your conference, FBS / FCS, not picked yet.
  function choices() {
    var d = st.data, me = d.teams[d.me], out = {};
    Object.keys(d.teams).forEach(function (uid) {
      var t = d.teams[uid];
      if (Number(uid) === d.me || t.conference === me.conference || (d.confs[t.conference] || {}).tier >= 3 ||
          st.picks.some(function (p) { return p.uid === Number(uid); })) return;
      out[uid] = t;
    });
    return out;
  }
  function addPick() {
    if (!root.RBC27TeamPicker) return;
    root.RBC27TeamPicker.open({title: 'PICK AN OPPONENT', teams: choices(), confs: st.data.confs,
      fill: getComputedStyle(box).getPropertyValue('--rbc-ui-fill'),
      onPick: function (uid) { st.picks.push({uid: uid, home: true}); render(); }});
  }
  function render() {
    var d = st.data, n = maxPicks();
    var h = '<div class="rbc-ui-stage">' + UI.header('NEXT SEASON') +
      '<div class="rbc-ui-frame" style="' + at(14, 44, 452, 178) + '"><div class="rbc-ui-ft"><span>NON-CONFERENCE PICKS (' + st.picks.length + '/' + n + ')</span></div></div>';
    st.picks.forEach(function (p, i) {
      var y = 56 + i * 30;
      h += '<div style="' + at(26, y + 7, 200) + ';white-space:nowrap;overflow:hidden">' + UI.esc(String((d.teams[p.uid] || {}).name || p.uid).toUpperCase()) + '</div>' +
        UI.button('HOME', {cls: p.home ? 'rbc-ui-pick' : '', attrs: {'data-nc': 'home', 'data-i': i, style: at(236, y, 64, 22)}}) +
        UI.button('AWAY', {cls: p.home ? '' : 'rbc-ui-pick', attrs: {'data-nc': 'away', 'data-i': i, style: at(306, y, 64, 22)}}) +
        UI.button('REMOVE', {attrs: {'data-nc': 'remove', 'data-i': i, style: at(376, y, 78, 22)}});
    });
    var y2 = 56 + st.picks.length * 30;
    if (st.picks.length < n) h += UI.button('ADD OPPONENT', {attrs: {'data-nc': 'add', style: at(26, y2, 140, 22)}});
    h += '<div class="nc-help rbc-ui-dim" style="' + at(26, 150, 428) + '">SEASON ' + st.season + ' &middot; PICKS THAT DON\'T FIT ARE DROPPED.</div>' +
      UI.icon('back', {label: 'Cancel', attrs: {'data-nc': 'back', style: at(5, 230, 32, 31)}}) +
      UI.button('SAVE', {attrs: {'data-nc': 'save', style: at(366, 232, 100, 30)}}) + '</div>';
    box.innerHTML = h;
  }
  function open(uid, data) {
    var m = RBC27.master();
    if (!active(m) || !data) return;
    build();
    var s = saved(m), season = (Number(m.gmlyear) || 1) + 1;
    st = {m: m, data: data, season: season, picks: s && Number(s.season) === season ? s.picks.slice() : []};
    var host = document.getElementById('rbc-tsched');
    box.style.setProperty('--rbc-ui-fill', (host && getComputedStyle(host).getPropertyValue('--rbc-ui-fill')) || '#0b3069');
    box.style.display = 'flex';
    render();
  }
  function close() { if (box) box.style.display = 'none'; }

  if (root.RBC27TeamSchedule && root.RBC27TeamSchedule.addAction) {
    // FBS and FCS only: D2 seasons are built by d2-schedule.js from fixed series.
    root.RBC27TeamSchedule.addAction({label: 'NEXT SEASON', show: function (uid, data) {
      var t = data && data.teams[data.me];
      return active(RBC27.master()) && uid === data.me && t && data.confs[t.conference] && data.confs[t.conference].tier < 3;
    }, click: open});
  }

  root.RBC27NonConf = {requests: requests, placed: placed, open: open, close: close};
})(typeof window !== 'undefined' ? window : null);
