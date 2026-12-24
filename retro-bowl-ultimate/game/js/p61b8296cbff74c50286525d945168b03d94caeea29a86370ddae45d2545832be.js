/* RBC27 NFL draft tracker (Coach mode; needs the NFL league,
 * dynasty/pro-league.js).
 *
 * The draft's CPU picks are made at once (franchise-core.js auto()), so an
 * NFL head coach used to see only his own pick screen. Now the picks made
 * since you last looked play out on a DRAFT page, one at a time: pick
 * number, club, position, player and college (your former players in gold).
 * Then the page says you are on the clock (round and pick) and MAKE YOUR
 * PICK opens the draft board (RBC27Franchise.showDraft); SKIP TO MY PICK
 * goes there at once. After the last pick: THE DRAFT IS COMPLETE (SKIP TO
 * THE END shows the rest at once).
 *
 * Rules (plain, tested): RBC27ProDraft.pending(state, C) -> what to show.
 * Uses: 'proLeague.saved' (every change on the Franchise screens, asked by
 * pro-league.js). Saved inside the NFL league state (rbDraftSeen: the draft
 * year and how many of its picks you have seen), so a reload never replays
 * them. Coordinators don't draft: their GM's picks go straight through.
 * Online: off (dynasty only).
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27ProDraft) return;
  var R = root.RBC27, ID = 'coachMode', OWNER = 'dynasty/pro-draft', TICK = 140, CLUBS = 32;

  function on() { try { return !!(R.on(ID) && R.on('proLeague') && root.RBC27ProLeague) && !R.online(); } catch (_) { return false; } }
  function L() { return root.RBC27ProLeague; }

  // ---- what to show ---------------------------------------------------------
  // The draft being made (phase 'draft') or the one that just ended (phase
  // 'season', a draft you were following). rows = the picks you haven't
  // seen; onClock = {round, n} when the next pick is yours.
  function pending(s, C) {
    if (!s || !Array.isArray(s.picks)) return null;
    var drafting = s.phase === 'draft', year = drafting ? s.year : s.year - 1, seen = s.rbDraftSeen;
    var following = seen && seen.year === year;
    if (!drafting && !(s.phase === 'season' && following)) return null;
    var from = following ? Math.max(0, Number(seen.n) || 0) : 0;
    var byId = {};
    (s.teams || []).forEach(function (team, club) { (team || []).forEach(function (p) { byId[p.id] = {p: p, club: club}; }); });
    (s.market || []).forEach(function (p) { if (!byId[p.id]) byId[p.id] = {p: p, club: -1}; });
    var rows = s.picks.slice(from).map(function (k) {
      var hit = byId[k[2]], p = hit && hit.p;
      if (!p) return null;
      return {n: k[0] + 1, round: Math.floor(k[0] / CLUBS) + 1, club: k[1], name: p.name, pos: p.pos, ovr: p.ovr,
        school: p.college && p.college.school || '', alum: !!(p.college && p.college.mine), you: k[1] === s.user};
    }).filter(Boolean);
    var round = drafting && C && C.draftRound ? C.draftRound(s) : 0;
    return {year: year, seen: s.picks.length, rows: rows,
      onClock: round ? {round: round, n: s.pick + 1, inRound: s.pick % CLUBS + 1} : null,
      done: !drafting};
  }

  // ---- the page --------------------------------------------------------------
  var page = null, css = null, run = null;
  function esc(v) { return root.RBC27UI.esc(String(v == null ? '' : v)); }
  function short(n) { var p = String(n || '').split(' '); return p.length > 1 ? p[0].charAt(0) + '. ' + p.slice(1).join(' ') : String(n || ''); }
  function install() {
    if (page) return;
    var gp = root.RBC27UI.gp;
    css = root.document.createElement('style');
    css.textContent = [
      '#rbc-nfl-draft{z-index:99993;text-transform:uppercase}',
      '#rbc-nfl-draft .dt-list{overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;scrollbar-width:none}',
      '#rbc-nfl-draft .dt-list::-webkit-scrollbar{display:none}',
      '#rbc-nfl-draft .dt-c{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '#rbc-nfl-draft .dt-in{animation:dtIn .18s ease-out}',
      '@keyframes dtIn{from{opacity:0;transform:translateY(' + gp(4) + ')}to{opacity:1;transform:none}}'
    ].join('');
    root.document.head.appendChild(css);
    page = root.document.createElement('div');
    page.id = 'rbc-nfl-draft';
    page.className = 'rbc-ui-screen';
    page.addEventListener('click', function (e) {
      var b = e.target.closest('[data-dt]');
      if (!b || !run) return;
      var act = b.getAttribute('data-dt'), clock = !!run.info.onClock;
      if (act === 'skip' && !clock) { run.shown = run.info.rows.length; return draw(); }
      close();
      if (clock) toBoard();
    });
    root.document.body.appendChild(page);
  }
  function fill() {
    var c = Number(root.global && root.global.gmlc_background);
    return Number.isFinite(c) && c >= 0 ? 'rgb(' + (c & 255) + ',' + ((c >> 8) & 255) + ',' + ((c >> 16) & 255) + ')' : '#0b3069';
  }
  function row(r, fresh) {
    var UI = root.RBC27UI, gp = UI.gp, gold = r.you || r.alum ? ' rbc-ui-gold' : '';
    return '<div class="rbc-ui-row' + (fresh ? ' dt-in' : '') + '" style="height:' + gp(15.5) + '">' +
      '<span style="width:' + gp(30) + '">' + esc('#' + r.n) + '</span>' +
      '<span class="dt-c" style="width:' + gp(34) + '">' + esc(L().code(r.club)) + '</span>' +
      '<span class="dt-c" style="width:' + gp(28) + '">' + esc(r.pos) + '</span>' +
      '<span class="dt-c' + gold + '" style="width:' + gp(150) + '">' + esc(r.you ? 'YOUR PICK: ' + short(r.name) : short(r.name)) + '</span>' +
      '<span class="dt-c rbc-ui-dim" style="flex:1">' + esc(r.school || 'NO COLLEGE') + '</span></div>';
  }
  function draw(fresh) {
    var UI = root.RBC27UI, at = UI.at, gp = UI.gp, i = run.info, shown = i.rows.slice(0, run.shown);
    var round = shown.length ? shown[shown.length - 1].round : i.onClock ? i.onClock.round : 1;
    var h = '<div class="rbc-ui-stage">' + UI.header('NFL DRAFT', {right: esc('ROUND ' + round)});
    h += '<div class="rbc-ui-frame" style="' + at(14, 44, 452, 160) + '"><div class="rbc-ui-ft rbc-ui-cols">' +
      '<span style="left:' + gp(8) + '">PICK</span><span style="left:' + gp(38) + '">TEAM</span><span style="left:' + gp(72) + '">POS</span>' +
      '<span style="left:' + gp(100) + '">PLAYER</span><span style="left:' + gp(250) + '">COLLEGE</span></div></div>';
    h += '<div class="dt-list" style="' + at(22, 54, 436, 146) + '">' +
      shown.map(function (r, k) { return row(r, fresh && k === shown.length - 1); }).join('') + '</div>';
    var finished = run.shown >= i.rows.length;
    var line = !finished ? (i.rows.length - run.shown) + ' PICKS TO GO' :
      i.onClock ? "YOU'RE ON THE CLOCK \u00b7 ROUND " + i.onClock.round + ', PICK ' + i.onClock.inRound + ' (' + i.onClock.n + ' OVERALL)' :
      i.done ? 'THE DRAFT IS COMPLETE' : '';
    h += '<div class="' + (finished && i.onClock ? 'rbc-ui-gold' : 'rbc-ui-dim') + '" style="' + at(14, 210, 452) + ';text-align:center;font-size:' + gp(8) + '">' + esc(line) + '</div>';
    h += finished ? UI.button(i.onClock ? 'MAKE YOUR PICK' : 'CONTINUE', {attrs: {'data-dt': 'close', style: at(330, 232, 136, 30)}}) :
      UI.button(i.done ? 'SKIP TO THE END' : 'SKIP TO MY PICK', {attrs: {'data-dt': 'skip', style: at(330, 232, 136, 30)}});
    page.innerHTML = h + '</div>';
    var list = page.querySelector('.dt-list');
    if (list) list.scrollTop = list.scrollHeight;
  }
  function tick() {
    if (!run || run.shown >= run.info.rows.length) return;
    run.shown++;
    draw(true);
    run.timer = setTimeout(tick, TICK);
  }
  function show(info) {
    if (!root.document || !root.RBC27UI) return false;
    install();
    if (run && run.timer) clearTimeout(run.timer);
    run = {info: info, shown: 0, timer: null};
    page.style.setProperty('--rbc-ui-fill', fill());
    page.style.display = 'flex';
    draw();
    run.timer = setTimeout(tick, TICK);
    return true;
  }
  // Your pick: the draft board, not the hub. The Franchise screens land on
  // the hub after each change, so wait for that if it is still saving.
  function toBoard(tries) {
    var F = root.RBC27Franchise;
    if (!F || !F.showDraft || F.showDraft()) return;
    if ((tries || 0) < 10) setTimeout(function () { toBoard((tries || 0) + 1); }, 100);
  }
  function close() {
    if (run && run.timer) clearTimeout(run.timer);
    run = null;
    if (page) page.style.display = 'none';
  }

  // ---- when ------------------------------------------------------------------
  R.modifiers('proLeague.saved').add(OWNER, function (v, ctx) {
    var s = ctx && ctx.state;
    if (!on() || !s || L().coaching() !== s.user || L().role()) return v;
    var info = pending(s, root.RBC27FranchiseCore);
    if (!info) return v;
    s.rbDraftSeen = {year: info.year, n: info.seen};
    if (info.rows.length) show(info);
    return v;
  });

  root.RBC27ProDraft = {pending: pending, show: show, close: close, toBoard: toBoard,
    get visible() { return !!(page && page.style.display === 'flex'); }};
})(typeof window !== 'undefined' ? window : null);
