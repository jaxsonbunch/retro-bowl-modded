/* RBC27 NFL draft recap (Coach mode; needs the NFL league,
 * dynasty/pro-league.js).
 *
 * When the NFL draft you coach through ends, one DRAFT RECAP page: your
 * class with a grade, the first ten picks, and the steal and the reach of
 * the draft. A news item carries the grade.
 *
 * The grade: every drafted college player has a rank in the class by
 * rating (1 = best). A pick is good value when the player ranks better than
 * the slot he went at, scaled to the slot (a few spots matter early, more
 * later). The class grade averages your picks. The steal is the pick that
 * beat its slot by the most, the reach the one that fell shortest.
 *
 * Rules (plain, tested): RBC27ProDraftRecap.recap(entry, club). Reads the
 * draft log pro-league.js keeps (state.rbDrafts: {year, nflYear, picks:
 * [{n, round, club, name, pos, ovr, school, mine}]}). Uses
 * 'proLeague.advanced' (the week or phase moved; the draft has just been
 * logged). Saved inside the NFL league state (rbRecapYear), so it shows once.
 * Online: off (dynasty only).
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27ProDraftRecap) return;
  var R = root.RBC27, ID = 'coachMode', OWNER = 'dynasty/pro-draft-recap';
  var GRADES = [[1, 'A+'], [.6, 'A'], [.35, 'A-'], [.15, 'B+'], [0, 'B'], [-.15, 'B-'], [-.35, 'C+'], [-.6, 'C'], [-1, 'D']];

  function on() { try { return !!(R.on(ID) && R.on('proLeague') && root.RBC27ProLeague) && !R.online(); } catch (_) { return false; } }
  function L() { return root.RBC27ProLeague; }

  // ---- the rules ---------------------------------------------------------------
  // value: how far the player beat his slot, scaled (positive = good value).
  function recap(entry, club) {
    var picks = (entry && Array.isArray(entry.picks) ? entry.picks : []).filter(function (p) { return p && p.n > 0; });
    if (!picks.length) return null;
    var byRating = picks.slice().sort(function (a, b) { return (b.ovr || 0) - (a.ovr || 0) || a.n - b.n; });
    var rated = picks.map(function (p) {
      var rank = byRating.indexOf(p) + 1;
      return Object.assign({}, p, {rank: rank, value: (p.n - rank) / Math.max(8, p.n * .35)});
    }).sort(function (a, b) { return a.n - b.n; });
    var mine = rated.filter(function (p) { return p.club === club; });
    var avg = mine.length ? mine.reduce(function (t, p) { return t + p.value; }, 0) / mine.length : null;
    var grade = avg == null ? '' : (GRADES.find(function (g) { return avg >= g[0]; }) || ['', 'F'])[1];
    var best = function (sign) {
      return rated.reduce(function (b, p) { return !b || sign * p.value > sign * b.value ? p : b; }, null);
    };
    return {year: entry.year, nflYear: entry.nflYear, grade: grade, score: avg, yours: mine,
      top: rated.slice(0, 10), steal: best(1), reach: best(-1)};
  }

  // ---- the page ------------------------------------------------------------------
  var page = null, css = null;
  function esc(v) { return root.RBC27UI.esc(String(v == null ? '' : v)); }
  function short(n) { var p = String(n || '').split(' '); return p.length > 1 ? p[0].charAt(0) + '. ' + p.slice(1).join(' ') : String(n || ''); }
  function tag(p) { return p.value >= .5 ? 'STEAL' : p.value <= -.5 ? 'REACH' : ''; }
  function install() {
    if (page) return;
    css = root.document.createElement('style');
    css.textContent = [
      '#rbc-nfl-recap{z-index:99992;text-transform:uppercase}',
      '#rbc-nfl-recap .dr-c{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '#rbc-nfl-recap .dr-list{overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;scrollbar-width:none}',
      '#rbc-nfl-recap .dr-list::-webkit-scrollbar{display:none}'
    ].join('');
    root.document.head.appendChild(css);
    page = root.document.createElement('div');
    page.id = 'rbc-nfl-recap';
    page.className = 'rbc-ui-screen';
    page.addEventListener('click', function (e) { if (e.target.closest('[data-dr]')) close(); });
    root.document.body.appendChild(page);
  }
  function fill() {
    var c = Number(root.global && root.global.gmlc_background);
    return Number.isFinite(c) && c >= 0 ? 'rgb(' + (c & 255) + ',' + ((c >> 8) & 255) + ',' + ((c >> 16) & 255) + ')' : '#0b3069';
  }
  function frame(x, y, w, h, title) {
    return '<div class="rbc-ui-frame" style="' + root.RBC27UI.at(x, y, w, h) + '"><div class="rbc-ui-ft"><span>' + title + '</span></div></div>';
  }
  function row(cells, gold) {
    var gp = root.RBC27UI.gp;
    return '<div class="rbc-ui-row' + (gold ? ' rbc-ui-gold' : '') + '" style="height:' + gp(15.5) + '">' + cells.map(function (c) {
      return '<span class="dr-c ' + (c[2] || '') + '" style="' + (c[1] ? 'width:' + gp(c[1]) : 'flex:1') + '">' + esc(c[0]) + '</span>';
    }).join('') + '</div>';
  }
  function show(r, club) {
    if (!root.document || !root.RBC27UI || !r) return false;
    install();
    var UI = root.RBC27UI, at = UI.at, gp = UI.gp, code = function (c) { return L().code(c); };
    var h = '<div class="rbc-ui-stage">' + UI.header('DRAFT RECAP', {right: esc(code(club) + ' ' + (r.grade || '-'))});
    h += frame(14, 44, 222, 150, 'YOUR CLASS &middot; GRADE ' + esc(r.grade || '-'));
    h += '<div class="dr-list" style="' + at(20, 54, 210, 136) + '">' + (r.yours.length ? r.yours.map(function (p) {
      return row([['R' + p.round + ' #' + p.n, 46], [p.pos, 24], [short(p.name), 84], [tag(p), 0, tag(p) === 'REACH' ? 'rbc-ui-bad' : 'rbc-ui-good']], p.mine);
    }).join('') : '<div class="rbc-ui-dim" style="text-align:center;margin-top:' + gp(50) + '">NO COLLEGE PLAYERS PICKED</div>') + '</div>';
    h += frame(244, 44, 222, 150, 'FIRST TEN PICKS');
    h += '<div class="dr-list" style="' + at(250, 54, 210, 136) + '">' + r.top.map(function (p) {
      return row([['#' + p.n, 24], [code(p.club), 30], [p.pos, 24], [short(p.name), 0]], p.club === club);
    }).join('') + '</div>';
    var line = function (label, p) {
      return p ? label + ': ' + short(p.name) + ' (' + code(p.club) + ', #' + p.n + ', ' + ordinal(p.rank) + ' BEST IN CLASS)' : '';
    };
    h += '<div class="dr-c" style="' + at(14, 200, 452) + ';font-size:' + gp(7) + '">' + esc(line('STEAL', r.steal)) + '</div>';
    h += '<div class="dr-c rbc-ui-dim" style="' + at(14, 214, 452) + ';font-size:' + gp(7) + '">' + esc(line('REACH', r.reach)) + '</div>';
    h += UI.button('CONTINUE', {attrs: {'data-dr': 'close', style: at(330, 232, 136, 30)}});
    page.innerHTML = h + '</div>';
    page.style.setProperty('--rbc-ui-fill', fill());
    page.style.display = 'flex';
    return true;
  }
  function close() { if (page) page.style.display = 'none'; }
  function ordinal(n) { var s = ['TH', 'ST', 'ND', 'RD'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }

  // ---- when ----------------------------------------------------------------------
  R.modifiers('proLeague.advanced').add(OWNER, function (v, ctx) {
    var s = ctx && ctx.state;
    if (!on() || !s || ctx.source !== 'franchise' || s.phase !== 'season' || L().coaching() !== s.user) return v;
    var entry = (s.rbDrafts || []).slice(-1)[0];
    if (!entry || entry.nflYear !== s.year - 1 || s.rbRecapYear === entry.nflYear) return v;
    s.rbRecapYear = entry.nflYear;
    var r = recap(entry, s.user);
    if (!r) return v;
    show(r, s.user);
    try {
      var m = R.master(), team = L().team(s.user);
      if (m && r.grade) root.gml_Script_s_add_news(m, m, 'NFL: The ' + team + ' draft class grades ' + r.grade + '.' +
        (r.steal ? ' Steal of the draft: ' + r.steal.name + ' to the ' + L().team(r.steal.club) + ' at pick ' + r.steal.n + '.' : ''));
    } catch (_) {}
    return v;
  });

  root.RBC27ProDraftRecap = {recap: recap, show: show, close: close,
    get visible() { return !!(page && page.style.display === 'flex'); }};
})(typeof window !== 'undefined' ? window : null);
