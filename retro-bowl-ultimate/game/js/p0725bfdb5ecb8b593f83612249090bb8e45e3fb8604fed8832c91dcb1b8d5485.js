/* RBC27 NFL SEASON WRAP-UP page (Coach mode; needs the NFL league,
 * dynasty/pro-league.js).
 *
 * After an NFL season, the Franchise hub used to show the coach's held NFL
 * news one pop-up at a time: the awards, the season review, then each
 * offseason item. Now, once the awards or the season review are waiting,
 * it is one page with one CONTINUE: your season (record, how it ended, who
 * won the Super Bowl, the owner's verdict), the awards, and the rest of the
 * news in a list.
 *
 * Rules (plain, tested): RBC27ProSeasonWrap.summary(state, items).
 * pro-league.js hands the held news over (show({state, items}, done)) and
 * clears it when CONTINUE is pressed. Without this file the pop-ups stay.
 * Online: off (dynasty only).
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27ProSeasonWrap) return;
  var R = root.RBC27, ID = 'coachMode';
  var ROUNDS = ['THE WILD CARD ROUND', 'THE DIVISIONAL ROUND', 'THE CONFERENCE TITLE GAME', 'THE SUPER BOWL'];
  var TITLED = /^(NFL AWARDS|NFL SEASON REVIEW)\s*/;

  function on() { try { return !!(R.on(ID) && R.on('proLeague') && root.RBC27ProLeague) && !R.online(); } catch (_) { return false; } }
  function L() { return root.RBC27ProLeague; }
  function winner(g) { return g.h > g.a ? g.home : g.away; }

  // ---- the rules ---------------------------------------------------------------
  // How your season ended, from the league's playoff weeks (19-22).
  function finish(s, club) {
    var post = Array.isArray(s.weeks) ? s.weeks.slice(18, 22) : [], last = null;
    post.forEach(function (games, i) {
      (games || []).forEach(function (g) {
        if ((g.home === club || g.away === club) && g.h != null && g.a != null) last = {round: i, won: winner(g) === club};
      });
    });
    if (!last) return 'MISSED THE PLAYOFFS';
    if (last.round === 3 && last.won) return 'SUPER BOWL CHAMPIONS';
    return last.won ? 'WON IN ' + ROUNDS[last.round] : 'LOST IN ' + ROUNDS[last.round];
  }
  function body(text) { var m = TITLED.exec(text); return m ? text.slice(m[0].length) : text; }
  function summary(s, items) {
    items = (items || []).map(String);
    var club = s && s.user, rec = null, champ = null;
    try {
      var r = root.RBC27FranchiseCore.table(s)[club];
      rec = r.w + '-' + r.l + (r.t ? '-' + r.t : '');
    } catch (_) {}
    var h = s && Array.isArray(s.history) ? s.history.slice(-1)[0] : null;
    if (h && h.year === s.year) champ = h.champ;
    var awards = items.filter(function (t) { return t.indexOf('NFL AWARDS') === 0; })[0];
    var review = items.filter(function (t) { return t.indexOf('NFL SEASON REVIEW') === 0; })[0];
    return {record: rec, finish: s ? finish(s, club) : '', champ: champ,
      review: review ? body(review).split(/\n+/).filter(Boolean) : [],
      awards: awards ? body(awards).split(/\n+/).filter(Boolean) : [],
      news: items.filter(function (t) { return t !== awards && t !== review; })};
  }

  // ---- the page ------------------------------------------------------------------
  var page = null, css = null, onDone = null;
  function esc(v) { return root.RBC27UI.esc(String(v == null ? '' : v)); }
  function install() {
    if (page) return;
    css = root.document.createElement('style');
    css.textContent = [
      '#rbc-nfl-wrap{z-index:99991;text-transform:uppercase}',
      '#rbc-nfl-wrap .sw-list{overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;scrollbar-width:none}',
      '#rbc-nfl-wrap .sw-list::-webkit-scrollbar{display:none}',
      '#rbc-nfl-wrap .sw-l{line-height:1.45;margin-bottom:.35em}'
    ].join('');
    root.document.head.appendChild(css);
    page = root.document.createElement('div');
    page.id = 'rbc-nfl-wrap';
    page.className = 'rbc-ui-screen';
    page.addEventListener('click', function (e) { if (e.target.closest('[data-sw]')) close(); });
    root.document.body.appendChild(page);
  }
  function fill() {
    var c = Number(root.global && root.global.gmlc_background);
    return Number.isFinite(c) && c >= 0 ? 'rgb(' + (c & 255) + ',' + ((c >> 8) & 255) + ',' + ((c >> 16) & 255) + ')' : '#0b3069';
  }
  function frame(x, y, w, h, title) {
    return '<div class="rbc-ui-frame" style="' + root.RBC27UI.at(x, y, w, h) + '"><div class="rbc-ui-ft"><span>' + title + '</span></div></div>';
  }
  function lines(x, y, w, h, list, cls) {
    var gp = root.RBC27UI.gp;
    return '<div class="sw-list" style="' + root.RBC27UI.at(x, y, w, h) + ';font-size:' + gp(7) + '">' + list.map(function (t) {
      return '<div class="sw-l ' + (cls || '') + '">' + esc(t) + '</div>';
    }).join('') + '</div>';
  }
  // o = {state, items}; done() once CONTINUE is pressed. False if not shown.
  function show(o, done) {
    if (!on() || !root.document || !root.RBC27UI || !o || !o.state) return false;
    install();
    var UI = root.RBC27UI, at = UI.at, gp = UI.gp, s = o.state, w = summary(s, o.items), you = s.user;
    var champ = w.champ != null ? (w.champ === you ? 'YOU WON THE SUPER BOWL' : 'SUPER BOWL: THE ' + String(L().team(w.champ)).toUpperCase()) : '';
    var h = '<div class="rbc-ui-stage">' + UI.header('SEASON WRAP-UP', {right: esc('Y' + s.year)});
    h += frame(14, 44, 222, 104, 'YOUR SEASON');
    h += '<div style="' + at(20, 56, 210) + ';text-align:center;font-size:' + gp(12) + '">' + esc(w.record || '') + '</div>';
    h += '<div class="' + (w.finish === 'SUPER BOWL CHAMPIONS' ? 'rbc-ui-gold' : '') + '" style="' + at(20, 74, 210) + ';text-align:center;font-size:' + gp(7) + '">' + esc(w.finish) + '</div>';
    h += lines(22, 88, 206, 56, w.review.length ? w.review : [champ], 'rbc-ui-dim');
    h += frame(244, 44, 222, 104, 'NFL AWARDS');
    h += lines(252, 54, 206, 90, w.awards.length ? w.awards.concat(w.review.length && champ ? [champ] : []) : [champ || 'NO AWARDS YET']);
    h += frame(14, 154, 452, 72, 'AROUND THE LEAGUE');
    h += lines(22, 164, 436, 58, w.news.length ? w.news : ['NOTHING ELSE TO REPORT.'], 'rbc-ui-dim');
    h += UI.button('CONTINUE', {attrs: {'data-sw': 'close', style: at(330, 232, 136, 30)}});
    page.innerHTML = h + '</div>';
    page.style.setProperty('--rbc-ui-fill', fill());
    page.style.display = 'flex';
    onDone = done;
    return true;
  }
  function close() {
    if (page) page.style.display = 'none';
    var d = onDone;
    onDone = null;
    if (typeof d === 'function') try { d(); } catch (e) { console.warn('[NFL wrap-up] Continue failed', e); }
  }

  root.RBC27ProSeasonWrap = {summary: summary, finish: finish, show: show, close: close, TITLED: TITLED,
    get visible() { return !!(page && page.style.display === 'flex'); }};
})(typeof window !== 'undefined' ? window : null);
