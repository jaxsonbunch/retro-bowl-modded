/* RBC27 NFL trades (Coach mode, requires the
 * NFL league, dynasty/pro-league.js, with you as an NFL head coach).
 *
 * Owns: the trade center. The Front Office opens it without a player.
 * TRADE on a player profile starts with him selected. Both paths support
 * the saved trade block, picks, team selection, previews and confirmation.
 * Rules: dynasty/pro-trades-core.js. Saves go through the Franchise screens
 * (the done() that pro-league.js passes in), so everything stays inside
 * rb_nfl_state. Shared people (people.js) follow a traded player on their
 * next sync; this file asks for one right after a trade.
 *
 * CPU offers: after each NFL week up to the deadline a club may send one
 * offer (mostly for players on your block). It shows as a TRADE OFFER card
 * with ACCEPT / DECLINE on the Franchise hub, after any coach decision,
 * and only for that week (s.rbTradeOffer). An accepted trade goes in the
 * league news. CPU clubs can trade with each other in either league's
 * coaching career. Those deals only appear in the league news.
 *
 * Draft day: TRADE PICK beside PASS PICK on your draft board (while you
 * are on the clock) lists up to two trade-down and two trade-up deals that
 * CPU clubs would take. REVIEW shows the terms before you confirm.
 *
 * Uses: 'proLeague.trade' (pro-league.js asks when TRADE is pressed;
 * answer true when this screen opened), 'proLeague.advanced' (each NFL
 * week: roll the offer), 'proLeague.decision' (the offer card),
 * 'proLeague.draftButton' (TRADE PICK on the draft board).
 * Online: off (dynasty feature).
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27ProTrades) return;
  var R = root.RBC27, ID = 'proTrades', TC = root.RBC27ProTradesCore;
  if (!TC) return;

  R.feature({id: ID, area: 'dynasty', name: 'NFL Coach Mode: trades', default: true, online: 'off'});

  var ROWS = 4, CLUBS = 32;
  function on() { try { return !!(R.on(ID) && R.on('proLeague') && root.RBC27ProLeague) && !R.online(); } catch (_) { return false; } }
  function L() { return root.RBC27ProLeague; }
  var bound = null;
  function T() { return bound || (root.RBC27FranchiseCore ? (bound = TC.bind(root.RBC27FranchiseCore)) : null); }
  function code(club) { return (L() && L().code(club)) || ('#' + club); }
  function team(club) { return (L() && L().team(club)) || code(club); }
  function last(p) { return p.last || String(p.name || '').split(' ').slice(-1)[0]; }
  function block(s) { return Array.isArray(s.rbTradeBlock) ? s.rbTradeBlock : []; }

  // ---- Trade center --------------------------------------------------------
  // All subpages share a single draft deal. Returning from the team picker,
  // block or confirmation leaves the page and selection on each side intact.
  var page = null, v = null;
  function install() {
    if (page) return;
    var css = document.createElement('style'), gp = root.RBC27UI.gp;
    css.textContent = [
      '#rbc-trade{z-index:99991;--rbc-gp:min(100vw / 480,100vh / 270)}',
      '@supports(height:100dvh){#rbc-trade{--rbc-gp:min(100vw / 480,100dvh / 270)}}',
      '#rbc-trade .tr-n{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '#rbc-trade .tr-s{display:flex;align-items:center;justify-content:center;text-align:center;line-height:' + gp(11) + '}',
      '#rbc-trade .tr-r{background:none;appearance:none;border:none;color:inherit;font:inherit;margin:0;padding:0 ' + gp(4) + ';text-align:left;touch-action:manipulation}',
      '#rbc-trade .tr-r:nth-child(even){background:#0002}',
      '#rbc-trade .tr-r.tr-on{color:#ffe577;background:#0006}',
      '#rbc-trade .tr-mark{width:' + gp(14) + ';font-size:' + gp(11) + '}',
      '#rbc-trade .tr-info{flex:1;min-width:0;display:flex;align-items:center;justify-content:space-between}',
      '#rbc-trade .tr-sub{color:#d4e6fa;margin-top:' + gp(3) + '}',
      '#rbc-trade .rbc-ui-stars{padding-right:' + gp(2) + '}',
      '#rbc-trade .tr-tab{letter-spacing:0;font-size:' + gp(7) + '}',
      '#rbc-trade .tr-logo{width:' + gp(20) + ';height:' + gp(20) + ';object-fit:contain;image-rendering:pixelated}',
      '#rbc-trade .tr-team{display:flex;align-items:center;gap:' + gp(4) + '}',
      '#rbc-trade .tr-team span{margin-left:auto}',
      '#rbc-trade .tr-r:active{background:#0008}'
    ].join('');
    document.head.appendChild(css);
    page = document.createElement('div');
    page.id = 'rbc-trade';
    page.className = 'rbc-ui-screen';
    document.body.appendChild(page);
    page.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-act]');
      if (b && !b.disabled) act(b.getAttribute('data-act'));
    });
  }
  function close() { if (page) page.style.display = 'none'; v = null; }
  function open(s, p, done) {
    if (!T() || !root.RBC27UI || typeof document === 'undefined') return false;
    install();
    var club = (s.user + 1) % CLUBS;
    v = {s: s, done: done, club: club, tab: {give: 'players', get: 'players'}, at: {give: 0, get: 0, block: 0},
      deal: {club: club, give: p ? [p.id] : [], get: [], givePicks: [], getPicks: []}, view: 'build', msg: ''};
    if (p) {
      var i = rows('give', 'players').findIndex(function (r) { return r.on; });
      v.at.give = Math.max(0, Math.floor(i / ROWS));
      v.at.block = Math.max(0, Math.floor(i / 7));
    }
    page.style.setProperty('--rbc-ui-fill', 'var(--rbu-fill,#0b3069)');
    draw();
    page.style.display = 'flex';
    return true;
  }
  function draftName(s, pk) { return 'Y' + pk.year + ' ROUND ' + pk.round + ' (' + code(pk.club) + ')'; }
  function same(a, b) { return a.year === b.year && a.round === b.round && a.club === b.club; }
  function count(side) { return v.deal[side].length + v.deal[side + 'Picks'].length; }
  function rows(side, tab) {
    var s = v.s, club = side === 'give' ? s.user : v.club, list = [];
    if (tab !== 'picks') {
      var starting = root.RBC27FranchiseCore.lineup(s, club);
      s.teams[club].filter(function (p) { return !p.retired && p.years > 0; })
        .sort(function (a, b) { return b.ovr - a.ovr || a.id - b.id; }).forEach(function (p) {
          var listed = club === s.user && block(s).indexOf(p.id) >= 0;
          list.push({key: side + ':pl:' + p.id, p: p, on: v.deal[side].indexOf(p.id) >= 0, listed: listed,
            name: p.pos + ' ' + p.name.toUpperCase(), info: 'AGE ' + p.age + '  $' + p.salary + 'M / ' + p.years + 'Y',
            status: listed ? 'ON BLOCK' : starting.indexOf(p) >= 0 ? 'STARTER' : 'BENCH'});
        });
    }
    if (tab !== 'players') T().picks(s, club).forEach(function (pk) {
      list.push({key: side + ':pk:' + pk.year + ':' + pk.round + ':' + pk.club,
        on: v.deal[side + 'Picks'].some(function (p) { return same(p, pk); }),
        name: draftName(s, pk), info: pk.year === s.year ? 'THIS DRAFT' : 'NEXT DRAFT'});
    });
    return tab === 'deal' ? list.filter(function (r) { return r.on; }) : list;
  }

  function esc(t) { return root.RBC27UI.esc(t); }
  function at(x, y, w, h) { return root.RBC27UI.at(x, y, w, h); }
  function button(label, action, x, y, w, h, cls, style) {
    var attrs = {'data-act': action, style: at(x, y, w, h) + (style || '')};
    if (cls && cls.includes('rbc-ui-off')) attrs.disabled = 'disabled';
    return root.RBC27UI.button(label, {cls: cls || '', attrs: attrs});
  }
  function back() { return root.RBC27UI.icon('back', {label: 'Back', attrs: {'data-act': 'back', style: at(6, 232, 32, 31)}}); }
  function text(t, x, y, w, h, cls) {
    return '<div class="tr-s ' + (cls || '') + '" style="' + at(x, y, w, h) + '">' + esc(t) + '</div>';
  }
  function frame(title, x, y, w, h) {
    return '<div class="rbc-ui-frame" style="' + at(x, y, w, h) + '"><div class="rbc-ui-ft"><span>' + esc(title) + '</span></div></div>';
  }
  function logo(id) { return '<img class="tr-logo" data-club="' + id + '" alt="" hidden>'; }
  function pager(side, x, y, n) {
    var i = v.at[side], h = '';
    if (n <= 1) return h;
    [-1, 1].forEach(function (dir) {
      h += '<button type="button" class="rbc-ui-tri rbc-ui-' + (dir < 0 ? 'l' : 'r') +
        '" aria-label="' + (dir < 0 ? 'Previous' : 'Next') + ' page" data-act="page:' + side + ':' + dir +
        '" style="' + at(x + (dir < 0 ? 0 : 43), y, 22, 24) + '"' + (i + dir < 0 || i + dir >= n ? ' disabled' : '') + '></button>';
    });
    return h + text((i + 1) + '/' + n, x + 21, y, 23, 24);
  }
  function asset(r, x, y, blockMode) {
    var choice = blockMode ? r.listed : r.on, C = root.RBC27FranchiseCore, UI = root.RBC27UI;
    var rating = r.p ? (UI.stars ? UI.stars(C.rating(r.p) / 2) : esc(C.starText(r.p.ovr))) : '';
    var action = blockMode ? 'list:' + r.p.id : r.key;
    var content = '<span class="tr-n">' + esc(r.name) + '</span>' + rating;
    var info = esc(r.info);
    if (blockMode) {
      content = '<span class="tr-n">' + esc(r.name) + '</span>' + rating + '<span>' + info + '</span>';
      info = choice ? 'ON BLOCK' : 'ADD';
    }
    return '<button type="button" class="rbc-ui-row rbc-ui-tap tr-r' + (choice ? ' tr-on' : '') +
      '" aria-pressed="' + choice + '" data-act="' + action + '" style="' + at(x, y, blockMode ? 454 : 218, blockMode ? 23 : 27) + '">' +
      '<span class="tr-mark">' + (choice ? '-' : '+') + '</span><span class="tr-info"' +
      (blockMode ? '' : ' style="display:block"') + '><span class="tr-info">' + content + '</span>' +
      '<span class="tr-info' + (blockMode ? '' : ' tr-sub') + '"' + (blockMode ? ' style="flex:none;width:22%;justify-content:end"' : '') + '>' +
      info + (blockMode ? '' : '<span>' + esc(r.status || '') + '</span>') + '</span></span></button>';
  }
  function sidePane(side, x, result) {
    var giving = side === 'give', club = giving ? v.s.user : v.club, name = team(club).toUpperCase();
    var list = rows(side, v.tab[side]), n = Math.ceil(list.length / ROWS);
    v.at[side] = Math.max(0, Math.min(n - 1, v.at[side]));
    var from = v.at[side] * ROWS;
    var room = result ? result.room : T().room(v.s, club);
    var cap = (result ? 'AFTER $' : 'ROOM $') + room + 'M';
    var h = giving ? '<div class="tr-team" style="' + at(x + 4, 30, 220, 24) + '">' + logo(club) + esc(name) +
      '<span>' + cap + '</span></div>' :
      button(logo(club) + esc(name) + ' +', 'teams', x, 30, 142, 24, 'tr-team') + text(cap, x + 143, 30, 86, 24);
    h += frame(giving ? 'YOU SEND' : 'YOU RECEIVE', x, 65, 228, 120);
    list.slice(from, from + ROWS).forEach(function (r, i) { h += asset(r, x + 5, 72 + i * 27); });
    if (!list.length) h += text(v.tab[side] === 'deal' ? 'ADD PLAYERS OR PICKS' : 'NO ASSETS AVAILABLE', x, 110, 228, 30);
    var tabs = [['players', 'PLAYERS', 59], ['picks', 'PICKS', 44], ['deal', 'DEAL ' + count(side), 50]];
    tabs.forEach(function (tab) {
      h += button(tab[1], 'tab:' + side + ':' + tab[0], x, 193, tab[2], 24,
        'tr-tab' + (v.tab[side] === tab[0] ? ' rbc-ui-sel' : ''));
      x += tab[2] + 4;
    });
    return h + pager(side, x, 193, n);
  }
  function answer() {
    if (!count('give') || !count('get')) return {text: 'PICK WHAT YOU GIVE AND WHAT YOU WANT.'};
    var r;
    try { r = T().verdict(v.s, v.deal); }
    catch (e) { return {cls: 'rbc-ui-bad', text: String(e.message || e).toUpperCase()}; }
    if (r.accepts) return {result: r, ok: true, cls: 'rbc-ui-good', text: code(v.club) + ' SAY YES. REVIEW THE DEAL.'};
    return {result: r, cls: r.mood === 'CLOSE' ? 'rbc-ui-gold' : 'rbc-ui-bad',
      text: r.mood === 'CLOSE' ? 'CLOSE. ADD A LITTLE MORE.' : code(v.club) + ' SAY NO. OFFER MORE VALUE.'};
  }
  function build() {
    var a = answer(), h = root.RBC27UI.header('TRADE CENTER', {badges: false, right: 'DEADLINE WK ' + T().RULES.deadline});
    h += text('YEAR ' + v.s.year + '  WK ' + v.s.week, 6, 4, 110, 22);
    h += sidePane('give', 8, a.result && a.result.mine) + sidePane('get', 244, a.result && a.result.theirs);
    h += back() + button('TRADE BLOCK', 'block', 45, 232, 100, 31);
    h += text(v.msg || a.text, 151, 227, 217, 38, v.msg ? 'rbc-ui-gold' : a.cls);
    return h + button('REVIEW', 'propose', 375, 232, 97, 31, a.ok ? '' : 'rbc-ui-off');
  }
  function teamPicker() {
    var h = root.RBC27UI.header('TRADE PARTNER', {badges: false});
    for (var i = 0; i < CLUBS; i++) {
      var club = root.RBC27Franchise && root.RBC27Franchise.club(i);
      var style = club && i !== v.s.user ? ';--rbc-ui-fill:#' + club.primary : '';
      h += button(logo(i) + esc(code(i)), 'choose:' + i, 11 + 58 * (i % 8), 34 + 48 * Math.floor(i / 8), 52, 42,
        'rbc-ui-tile' + (i === v.s.user ? ' rbc-ui-off' : i === v.club ? ' rbc-ui-mark' : ''), style);
    }
    return h + back() + text('CHANGE TEAMS TO CLEAR THEIR SIDE ONLY.', 48, 232, 420, 31);
  }
  function blockPage() {
    var list = rows('give', 'players'), from = v.at.block * 7;
    var h = root.RBC27UI.header('TRADE BLOCK', {badges: false});
    h += text('LIST PLAYERS TO INVITE OFFERS FROM OTHER TEAMS.', 5, 27, 470, 20);
    h += frame('YOUR TEAM', 8, 54, 464, 173);
    list.slice(from, from + 7).forEach(function (r, i) { h += asset(r, 13, 61 + i * 23, true); });
    return h + back() + text(v.msg || 'TAP A LISTED PLAYER TO REMOVE HIM.', 46, 232, 345, 31, 'rbc-ui-gold') +
      pager('block', 401, 235, Math.ceil(list.length / 7));
  }
  function reviewPanel(club, list, side, x) {
    var h = frame((x === 8 ? 'YOU SEND' : 'YOU RECEIVE') + ' / ' + code(club), x, 44, 228, 173);
    var gap = Math.min(30, 96 / list.length);
    list.forEach(function (r, i) {
      var y = 100 + (i - (list.length - 1) / 2) * gap;
      if (list.length <= 3) {
        h += text(r.name, x + 4, y - 11, 220, 12, 'rbc-ui-gold');
        h += text(r.info, x + 4, y + 1, 220, 12);
      } else h += '<div class="tr-n" style="' + at(x + 8, y - 4, 212) + '">' + esc(r.name) + '</div>';
    });
    h += text('CAP ROOM $' + side.before + 'M TO $' + side.room + 'M', x, 152, 228, 15, 'rbc-ui-gold');
    h += text('ROSTER ' + v.s.teams[club].length + ' TO ' + side.count + ' / ' + root.RBC27FranchiseCore.limit, x, 169, 228, 15);
    if (side.fills.length && !v.draft) {
      h += text('$1M FILL EACH  ' + side.fills.map(function (f) { return f.pos; }).join(' '), x + 5, 185, 218, 27, 'rbc-ui-gold');
    }
    return h;
  }
  function review() {
    var d = v.pending, r;
    try { r = T().verdict(v.s, d); }
    catch (e) { return back() + text(e.message.toUpperCase(), 30, 88, 420, 80); }
    var h = root.RBC27UI.header('REVIEW TRADE', {badges: false});
    function assets(side) {
      return v.draft ? d[side + 'Picks'].map(function (pk) {
        return {name: draftName(v.s, pk), info: pk.year === v.s.year ? 'PICK #' + (T().overall(v.s, pk) + 1) : 'NEXT DRAFT'};
      }) : rows(side, 'deal');
    }
    h += reviewPanel(v.s.user, assets('give'), r.mine, 8) + reviewPanel(d.club, assets('get'), r.theirs, 244);
    return h + back() + text(v.msg || (v.busy ? 'SAVING...' : 'CONFIRM TO COMPLETE THIS TRADE.'), 43, 228, 299, 37, 'rbc-ui-gold') +
      button('CONFIRM', 'confirm', 349, 232, 123, 31, r.accepts && !v.busy ? '' : 'rbc-ui-off');
  }
  function draw() {
    var content;
    if (v.pending) content = review();
    else if (v.draft) return drawDraft();
    else if (v.s.phase !== 'season' || v.s.week > T().RULES.deadline) {
      content = root.RBC27UI.header('TRADE CENTER') + back() + frame('DEADLINE WK ' + T().RULES.deadline, 46, 76, 388, 108) +
        text('PLAYER TRADES ARE CLOSED. ON DRAFT DAY USE TRADE PICK WHEN YOU ARE ON THE CLOCK.', 70, 85, 340, 90);
    } else if (v.view === 'teams') content = teamPicker();
    else if (v.view === 'block') content = blockPage();
    else content = build();
    page.innerHTML = '<div class="rbc-ui-stage">' + content + '</div>';
    var match = root.RBC27FranchiseMatch;
    if (match && match.logoUrlReady) page.querySelectorAll('[data-club]').forEach(function (img) {
      match.logoUrlReady(900000 + Number(img.dataset.club)).then(function (url) {
        if (url && img.isConnected) { img.src = url; img.hidden = false; }
      });
    });
  }
  function toggle(list, x, max, what) {
    var i = list.indexOf(x);
    if (i >= 0) { list.splice(i, 1); return; }
    if (list.length >= max) { v.msg = 'UP TO ' + max + ' ' + what + ' A SIDE.'; return; }
    list.push(x);
  }
  function act(a) {
    if (!v || v.busy) return;
    v.msg = '';
    if (!on() || !head(v.s) || L().state() !== v.s) return close();
    if (a === 'back') {
      if (v.pending) v.pending = null;
      else if (v.draft || v.view === 'build') return close();
      else v.view = 'build';
      return draw();
    }
    var p = a.split(':'), d = v.deal;
    if (v.pending) {
      if (a === 'confirm') return confirmDeal();
      return;
    }
    if (v.draft) {
      if (p[0] === 'deal') {
        v.pending = v.deals[p[1]][Number(p[2])];
        v.kind = p[1];
        draw();
      }
      return;
    }
    if (v.s.phase !== 'season' || v.s.week > T().RULES.deadline) return;
    if (a === 'teams' || a === 'block') v.view = a;
    else if (p[0] === 'choose') {
      var club = Number(p[1]);
      if (club === v.s.user || !v.s.teams[club]) return;
      if (club !== v.club) {
        v.club = d.club = club;
        d.get = []; d.getPicks = [];
        v.at.get = 0; v.tab.get = 'players';
      }
      v.view = 'build';
    } else if (p[0] === 'tab') { v.tab[p[1]] = p[2]; v.at[p[1]] = 0; }
    else if (p[0] === 'page') v.at[p[1]] = Math.max(0, v.at[p[1]] + Number(p[2]));
    else if (p[1] === 'pl') toggle(d[p[0]], Number(p[2]), T().RULES.maxPlayers, 'PLAYERS');
    else if (p[1] === 'pk') {
      var pk = {year: Number(p[2]), round: Number(p[3]), club: Number(p[4])}, list = d[p[0] + 'Picks'];
      var held = list.find(function (x) { return same(x, pk); });
      toggle(list, held || pk, T().RULES.maxPicks, 'PICKS');
    } else if (p[0] === 'list') return setBlock(Number(p[1]));
    else if (a === 'propose' && answer().ok) v.pending = JSON.parse(JSON.stringify(d));
    draw();
  }
  function failed(view, e) {
    if (v !== view) return;
    v.busy = false;
    v.msg = String(e && e.message || 'COULD NOT SAVE. TRY AGAIN.').toUpperCase();
    draw();
  }
  function setBlock(id) {
    var player = v.s.teams[v.s.user].find(function (q) { return q.id === id && !q.retired; });
    if (!player) return;
    var view = v, add = !block(v.s).includes(id);
    v.busy = true;
    try {
      Promise.resolve(v.done(function (n) {
        if (!head(n) || n.phase !== 'season' || n.week > T().RULES.deadline ||
            !n.teams[n.user].some(function (q) { return q.id === id && !q.retired; })) throw Error('Player unavailable');
        n.rbTradeBlock = block(n).filter(function (x) {
          return x !== id && n.teams[n.user].some(function (q) { return q.id === x && !q.retired; });
        });
        if (add) n.rbTradeBlock.push(id);
      }, (add ? 'Listed ' : 'Removed ') + player.name, true)).then(function (saved) {
        if (v !== view) return;
        if (saved !== true) return failed(view);
        v.s = L().state();
        v.busy = false;
        v.msg = last(player).toUpperCase() + (add ? ' IS ON THE BLOCK.' : ' IS OFF THE BLOCK.');
        draw();
      }, function (e) { failed(view, e); });
    } catch (e) { failed(view, e); }
  }
  function syncPeople() {
    try { if (root.RBC27People && root.RBC27People.sync) root.RBC27People.sync(); }
    catch (e) { console.warn('[NFL trades] People sync failed', e); }
  }
  function confirmDeal() {
    var view = v, d = v.pending, msg = (v.draft ? 'Traded ' + v.kind : 'Traded') + ' with the ' + team(d.club);
    v.busy = true;
    draw();
    try {
      Promise.resolve(v.done(function (n) {
        if (!head(n) || n.year !== view.s.year || n.week !== view.s.week || n.phase !== view.s.phase ||
            n.pick !== view.s.pick) throw Error('Trade expired');
        applyTrade(n, d);
      }, msg)).then(function (saved) {
        if (saved !== true) return failed(view);
        if (v === view) close();
        syncPeople();
      }, function (e) { failed(view, e); });
    } catch (e) { failed(view, e); }
  }

  // ---- CPU offers ---------------------------------------------------------
  function credits() { var m = R.master(); return m ? Number(m.gmlcoach_credit) || 0 : 0; }
  function applyTrade(s, d) {
    T().apply(s, d);
    tradeNews(s, s.rbTrades[s.rbTrades.length - 1]);
  }
  function tradeNews(s, trade, playedWeek) {
    function summary(players, picks) {
      return players.map(last).concat(picks.map(function (pk) { return 'Y' + pk.year + ' R' + pk.round; })).join(', ');
    }
    var year = trade.year;
    var incoming = summary(trade.give, trade.givePicks), outgoing = summary(trade.get, trade.getPicks);
    var story = code(trade.club) + ' acquire ' + incoming;
    var detail = code(trade.user) + ' receive ' + outgoing;
    var news = s.rbNews || {}, weeks = Array.isArray(news.weeks) ? news.weeks.slice() : [];
    var week = playedWeek ?? (trade.phase === 'season' ? trade.week : 99);
    var index = weeks.findIndex(function (x) { return x.year === year && x.week === week; });
    if (index < 0) {
      index = weeks.length;
      weeks.push({year: year, week: week, label: week === 99 ? 'OFFSEASON' : 'WK ' + week, items: [], hot: []});
    }
    var wk = weeks[index];
    weeks[index] = Object.assign({}, wk, {items: [{k: 'TRADE', t: story, s: '', sub: detail,
      teams: [trade.club, trade.user]}].concat(Array.isArray(wk.items) ? wk.items : [])});
    weeks.sort(function (a, b) { return a.year - b.year || a.week - b.week; });
    s.rbNews = Object.assign({}, news, {weeks: weeks, done: news.done || {}});
  }
  function head(s) { return s && s.user >= 0 && L() && L().coaching() === s.user && !(L().role && L().role()); }
  function rollOffer(s, rng) {
    if (!head(s) || s.phase !== 'season') return null;
    var played = s.week - 1, o = s.rbTradeOffer;
    if (o && o.checked === played && o.year === s.year) return o.deal ? o : null;
    var deal = s.week <= T().RULES.deadline ? T().offers(s, block(s), rng)[0] || null : null;
    s.rbTradeOffer = {year: s.year, week: s.week, checked: played, deal: deal};
    return deal ? s.rbTradeOffer : null;
  }
  function pieces(s, d) {
    var theirs = s.teams[d.club] || [];
    return d.get.map(function (id) {
      var p = theirs.filter(function (q) { return q.id === id; })[0];
      return p ? playerAsset(p) : null;
    }).filter(Boolean).concat(d.getPicks.map(function (pk) {
      var next = pk.year > s.year;
      var code = L().code(pk.club);
      return {name: 'ROUND ' + pk.round + ' PICK',
        detail: (next ? 'NEXT YEAR' : 'THIS YEAR') + (pk.club === d.club ? '' : ' / ' + code)};
    }));
  }
  function playerAsset(p) {
    return {name: p.name, detail: p.pos + '  $' + p.salary + 'M/' + p.years + 'Y  ' + root.RBC27FranchiseCore.starText(p.ovr)};
  }
  function offerCard(s) {
    var o = s.rbTradeOffer, d = o && o.deal;
    if (!on() || !d || o.year !== s.year || o.week !== s.week || s.phase !== 'season' || !head(s)) return null;
    // Only show offers that can be represented in full on the card. Old or
    // malformed saves must never cause a hidden asset to be transferred.
    if (!Array.isArray(d.give) || d.give.length !== 1 || !Array.isArray(d.givePicks) || d.givePicks.length ||
        !Array.isArray(d.get) || !Array.isArray(d.getPicks) || d.get.length + d.getPicks.length > 3) return null;
    var p = s.teams[s.user].find(function (q) { return q.id === d.give[0]; }), quote;
    try { quote = T().verdict(s, d); } catch (_) { return null; }
    if (!p || !quote.accepts) return null;
    var got = pieces(s, d), terms = JSON.stringify(d), limit = root.RBC27FranchiseCore.limit;
    return {
      title: 'TRADE OFFER',
      message: 'AFTER TRADE   ' + code(s.user) + ' $' + quote.mine.room + 'M ' + quote.mine.count + '/' + limit +
        '   ' + code(d.club) + ' $' + quote.theirs.room + 'M ' + quote.theirs.count + '/' + limit,
      trade: {send: [playerAsset(p)], receive: got},
      player: p,
      credits: credits(),
      choices: ['ACCEPT', 'DECLINE'],
      costs: [0, 0],
      answer: function (i) {
        if (!on() || !head(s) || s.rbTradeOffer !== o || L().state() !== s || JSON.stringify(o.deal) !== terms ||
            o.year !== s.year || o.week !== s.week || s.phase !== 'season' || (i !== 0 && i !== 1)) return false;
        // Unlike a proposal (saved on a copy by Franchise), this decision
        // owns a live league object. All changed containers are copy-on-write.
        var prior = Object.assign({}, s), m = R.master(), restore;
        if (!m) return false;
        try {
          restore = i === 0 && root.RBC27People?.checkpoint?.();
          if (i === 0) applyTrade(s, d);
          else T().decline(s, d);
          s.rbTradeOffer = {year: o.year, week: o.week, checked: o.checked, deal: null};
          if (i === 0) syncPeople();
          if (root.gml_Script_s_savegame(m, m) === false) throw Error('Save failed');
        } catch (e) {
          Object.keys(s).forEach(function (key) { if (!(key in prior)) delete s[key]; });
          Object.assign(s, prior);
          if (restore) restore();
          else if (i === 0) syncPeople();
          return false;
        }
        return true;
      }
    };
  }
  R.modifiers('proLeague.advanced').add(ID, function (v, c) {
    if (!on() || !c?.state) return v;
    try {
      var deals = T().cpuWeek(c.state);
      deals.forEach(function (trade) { tradeNews(c.state, trade, trade.week - 1); });
      if (deals.length) root.RBC27People?.sync?.();
      rollOffer(c.state);
    } catch (e) { console.warn('[NFL trades] Week failed', e); }
    return v;
  });
  // After any coach decision (pro-dilemmas.js answers first).
  R.modifiers('proLeague.decision').add(ID, function (value, ctx) {
    if (value || !ctx || !ctx.state) return value;
    try { return offerCard(ctx.state) || value; } catch (e) { console.warn('[NFL trades] Offer card failed', e); return value; }
  });

  // ---- draft day ----------------------------------------------------------
  // TRADE PICK on the draft board when you are on the clock: up to two
  // clubs that would trade down with you and two that would move your next
  // pick up (rules: T.draftDeals). REVIEW opens the confirmation; the CPU clubs pick
  // until you are on the clock again.
  function slotText(s, pk) {
    var i = T().overall(s, pk);
    return i >= 0 ? 'R' + pk.round + ' #' + (i + 1) : 'Y' + pk.year + ' R' + pk.round + ' ' + code(pk.club);
  }
  function dealText(s, d) {
    var give = d.givePicks.map(function (pk) { return slotText(s, pk); }).join(' + ');
    var get = d.getPicks.map(function (pk) { return slotText(s, pk); }).join(' + ');
    return code(d.club) + ': ' + give + ' FOR ' + get;
  }
  function openDraft(s, done) {
    if (!T() || !root.RBC27UI || typeof document === 'undefined') return false;
    install();
    v = {draft: true, s: s, done: done, deals: T().draftDeals(s), msg: ''};
    page.style.setProperty('--rbc-ui-fill', 'var(--rbu-fill,#0b3069)');
    drawDraft();
    page.style.display = 'flex';
    return true;
  }
  function drawDraft() {
    var UI = root.RBC27UI, at = UI.at, esc = UI.esc, s = v.s, now = T().onClock(s);
    var h = '<div class="rbc-ui-stage">' + UI.header('DRAFT DAY TRADES', {badges: false});
    [['down', 40, 'TRADE DOWN: LATER PICK PLUS AN EXTRA'], ['up', 132, 'TRADE UP: YOUR NEXT PICK SOONER']].forEach(function (c) {
      var list = v.deals[c[0]] || [];
      h += '<div class="rbc-ui-frame" style="' + at(8, c[1], 464, 84) + '"><div class="rbc-ui-ft"><span>' + c[2] + '</span></div></div>';
      if (!list.length) h += '<div class="tr-n rbc-ui-dim" style="' + at(18, c[1] + 12, 440) + '">NO TEAM WANTS THIS ONE RIGHT NOW.</div>';
      list.forEach(function (d, i) {
        var y = c[1] + 10 + i * 34;
        h += '<div class="tr-n" style="' + at(18, y + 8, 330) + '">' + esc(dealText(s, d)) + '</div>';
        h += UI.button('REVIEW', {attrs: {'data-act': 'deal:' + c[0] + ':' + i, style: at(356, y, 104, 28)}});
      });
    });
    h += UI.icon('back', {label: 'Back', attrs: {'data-act': 'back', style: at(5, 232, 32, 31)}});
    if (now) h += text('ON THE CLOCK ' + slotText(s, now), 44, 232, 420, 30, 'rbc-ui-gold');
    page.innerHTML = h + '</div>';
  }
  R.modifiers('proLeague.draftButton').add(ID, function (b, ctx) {
    if (b || !on() || !ctx || !ctx.state || typeof ctx.done !== 'function' || !head(ctx.state) || !T().onClock(ctx.state)) return b;
    var s = ctx.state, done = ctx.done;
    return {label: 'TRADE PICK', go: function () { openDraft(s, done); }};
  });

  // TRADE on your roster: this screen, when you are the head coach.
  R.modifiers('proLeague.trade').add(ID, function (handled, ctx) {
    if (handled || !on() || !ctx || !ctx.state || !head(ctx.state) || typeof ctx.done !== 'function') return handled;
    try { return open(ctx.state, ctx.player, ctx.done); } catch (e) { console.warn('[NFL trades] Open failed', e); return handled; }
  });

  root.RBC27ProTrades = {open: function () { return !!(v); }, close: close, on: on,
    picks: function (s, club) {
      return T().picks(s, club == null ? s.user : club);
    },
    // Testing: roll this week's offer now (rng optional) and show it.
    offer: function (rng) {
      var s = L() && L().state();
      if (!on() || !s) return false;
      delete s.rbTradeOffer;
      var o = rollOffer(s, rng || function () { return 0; });
      return !!(o && root.RBC27Franchise && root.RBC27Franchise.showDecision && root.RBC27Franchise.showDecision());
    }};
})(typeof window !== 'undefined' ? window : null);
