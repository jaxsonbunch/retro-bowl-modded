/* Offseason report shown inside the existing news queue. The college coach
 * ledger and NFL offseason logs supply the moves. Continue uses the queue's
 * existing acknowledgement, whether the coach is in college or the NFL.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27CoachCarouselScreen) return;
  var TITLE = 'COACHING CAROUSEL', PAGE_SIZE = 3;
  var FILTERS = [['ALL', 'all'], ['COLLEGE', 'college'], ['NFL', 'nfl']];

  function render(shell, title, body) {
    if (![title, body].some(function (value) {
      return /^COACHING CAROUSEL(?:[\s#]|$)/i.test(String(value || '').trim());
    }) || root.RBC27.online()) return false;
    var m = root.RBC27.master();
    if (!m || m.rbHS) return false;
    var report = root.RBC27Coaches?.carouselReport(m);
    var year = report?.year || Number(m.gmlyear);
    var college = Array.isArray(report?.moves) ? report.moves : [];
    var nfl = root.RBC27ProLeague?.carouselMoves(year) || [];
    var moves = college.concat(nfl).filter(function (move) { return move?.name && move.to?.name; });
    if (!moves.length) return false;

    // Put the coach's own moves and then college/NFL moves first on All.
    function rank(move) {
      if ((move.note || '').indexOf('YOUR ') === 0) return 2;
      return move.from?.level && move.from.level !== move.to.level ? 1 : 0;
    }
    moves.sort(function (a, b) { return rank(b) - rank(a); });
    var UI = root.RBC27UI, at = UI.at, gp = UI.gp, esc = UI.esc;
    var filter = 'all', page = 0;
    shell.style.setProperty('--rbc-ui-fill', '#0b3069');
    shell.setAttribute('aria-label', TITLE);
    shell.innerHTML = '<div class="rbc-ui-stage"></div>';
    var stage = shell.firstElementChild;

    function button(label, action, x, y, w, h, cls) {
      return UI.button(label, {cls: cls, attrs: {style: at(x, y, w, h), 'data-carousel': action}});
    }
    function arrow(dir, x, disabled) {
      var attrs = {style: at(x, 232, 32, 31), 'data-carousel': dir};
      if (disabled) attrs.disabled = 'disabled';
      return UI.icon(dir, {label: dir === 'back' ? 'Previous page' : 'Next page',
        cls: disabled ? 'rbc-ui-off' : '', attrs: attrs});
    }
    function text(value, x, y, w, size, align, gold) {
      return '<div class="' + (gold ? 'rbc-ui-gold' : '') + '" title="' + esc(value) + '" style="' +
        at(x, y, w, size + 2) + ';font-size:' + gp(size) + ';text-align:' + align +
        ';white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(String(value).toUpperCase()) + '</div>';
    }
    function team(t, x, y) {
      var label = t?.name || 'NEW HIRE', role = t?.role || '';
      var logo = UI.teamLogo(t?.level, t?.id, at(x, y, 30, 30) + ';object-fit:contain;image-rendering:pixelated');
      return logo + text(label, x + 36, y + 5, 75, label.length > 11 ? 7 : 8, 'left') +
        text(role, x + 36, y + 18, 75, 8, 'left');
    }
    function draw() {
      var list = filter === 'all' ? moves : moves.filter(function (move) {
        return move.to.level === filter || move.from?.level === filter;
      });
      var pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
      var h = UI.header(TITLE, {badges: false, right: 'YEAR ' + esc(year || '')});
      FILTERS.forEach(function (tab, i) {
        h += button(tab[0], tab[1], [106, 194, 298][i], 37, i === 1 ? 92 : 76, 23,
          filter === tab[1] ? 'rbc-ui-sel' : '');
      });
      h += '<div class="rbc-ui-frame" style="' + at(46, 75, 388, 144) +
        '"><div class="rbc-ui-ft"><span>OFFSEASON MOVES</span></div></div>';
      if (!list.length) h += text('NO ' + filter.toUpperCase() + ' MOVES', 100, 140, 280, 10, 'center');
      list.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).forEach(function (move, i) {
        var y = 85 + i * 46, name = String(move.name);
        if (i) h += '<div style="' + at(54, y - 7, 372, 1) + ';background:#6580a6"></div>';
        h += team(move.from, 57, y) + text(name, 167, y, 146, name.length > 16 ? 9 : 12, 'center') +
          '<div aria-hidden="true" style="' + at(234, y + 15, 12, 9) + '">' +
          '<svg width="100%" height="100%" viewBox="0 0 12 9"><path fill="white" d="M0 3h7V0l5 4.5L7 9V6H0z"/></svg></div>' +
          (move.note ? text(move.note, 165, y + 28, 150, 8, 'center', true) : '') + team(move.to, 317, y);
      });
      h += arrow('back', 8, page === 0) + arrow('next', 440, page + 1 === pages) +
        text((page + 1) + ' / ' + pages, 176, 243, 128, 8, 'center') +
        UI.button('CONTINUE', {attrs: {style: at(326, 232, 102, 31), 'data-news-continue': 'true'}});
      stage.innerHTML = h;
      UI.loadTeamLogos(stage);
    }
    stage.addEventListener('click', function (event) {
      var tab = event.target.closest('[data-carousel]');
      if (!tab || tab.disabled) return;
      var action = tab.dataset.carousel;
      if (action === 'back') page--;
      else if (action === 'next') page++;
      else { filter = action; page = 0; }
      draw();
      if (event.detail === 0) {
        (stage.querySelector('[data-carousel="' + action + '"]:not(:disabled)') ||
          stage.querySelector('[data-news-continue]'))?.focus();
      }
    });
    draw();
    return true;
  }

  root.RBC27CoachCarouselScreen = {render: render};
})(typeof window !== 'undefined' ? window : null);
