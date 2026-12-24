/* RBC27 NFL coach decisions in Coach Mode.
 * Requires the NFL league in dynasty/pro-league.js.
 *
 * As an NFL head coach, after a week you coached there is a chance of one
 * decision before your next game: holdouts, a contract-year receiver, a
 * QB controversy, the owner wanting your coordinator demoted, a media
 * guarantee, the trade deadline... (deck and rules:
 * dynasty/pro-dilemmas-core.js). It opens in the native Franchise menu with the player's roster card, and
 * the answer goes in AROUND THE LEAGUE under YOUR TEAM.
 *
 * College decisions are untouched: they run in the native college match
 * flow. NFL coordinators get player cards for their own unit.
 *
 * When: rolled on 'proLeague.advanced'. The Franchise hub asks for
 * 'proLeague.decision' after results and upgrades, and on reopening.
 * Saved inside the NFL league state (rbDilemma). Online: off.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27ProDilemmas) return;
  var R = root.RBC27, ID = 'coachMode', OWNER = 'proDilemmas';
  var D = root.RBC27ProDilemmasCore;
  if (!D) return;

  function on() { try { return !!(R.on(ID) && R.on('proLeague') && root.RBC27ProLeague) && !R.online(); } catch (_) { return false; } }
  function L() { return root.RBC27ProLeague; }
  function lib() { return root.RBC27FranchiseCore; }
  function clubFor(s) {
    var club = L().coaching();
    return club >= 0 && s && s.user === club ? club : -1;
  }
  function book(s) {
    var d = s.rbDilemma;
    if (!d || typeof d !== 'object' || d.year !== s.year || (d.club != null && d.club !== s.user))
      d = s.rbDilemma = {year: s.year, checked: 0};
    d.club = s.user;
    ['ids', 'fam', 'count', 'lines'].forEach(function (k) {
      if (!d[k] || typeof d[k] !== 'object' || Array.isArray(d[k])) d[k] = {};
    });
    if (!Array.isArray(d.log)) d.log = [];
    if (!Array.isArray(d.bets)) d.bets = [];
    return d;
  }
  function credits() { var m = R.master(); return m ? Math.max(0, Math.round(Number(m.gmlcoach_credit) || 0)) : 0; }
  function news(s, text, tag) {
    var weeks = s.rbNews && s.rbNews.weeks, wk = weeks && weeks[weeks.length - 1];
    if (wk && Array.isArray(wk.items)) wk.items.unshift({k: tag || 'DECISION', t: text, s: ''});
  }
  function answered(d, week) {
    return Array.isArray(d.log) && d.log.some(function (e) { return Array.isArray(e) && e[0] === week; });
  }
  function queue(d, x, card, sub) {
    d.checked = d.ids[card.id] = d.fam[card.fam] = x.week;
    d.count[card.id] = (d.count[card.id] || 0) + 1;
    if (sub.p) d.lastPlayer = sub.p.id;
    if (card.pool) d.lines[card.id] = (Array.isArray(d.lines[card.id]) ? d.lines[card.id] : []).concat(sub.v);
    d.pending = {id: card.id, club: x.club, role: x.role, week: x.week, v: sub.v, pid: sub.p ? sub.p.id : null};
    if (sub.qb) { d.pending.qb = sub.qb.id; d.pending.backup = sub.b.id; }
  }

  // After a week: bets that are now decided, then maybe a card.
  function week(s) {
    var club = clubFor(s);
    if (club < 0 || s.phase !== 'season') return;
    var d = book(s);
    D.settle(s, club, d.bets).forEach(function (r) {
      d.bets.splice(d.bets.indexOf(r.bet), 1);
      // There is only one media guarantee per season. A repeated pending
      // entry in an older save cannot award a second result.
      if (d.settled) return;
      d.settled = r.bet.week;
      if (s.office) s.office.fans = Math.max(0, Math.min(100, s.office.fans + r.fans));
      var c = s.rbCoaches && s.rbCoaches[club];
      if (c && c.you) c.rep = (Number(c.rep) || 0) + r.rep;
      news(s, r.won ? 'You guaranteed the win and delivered. The city is all in.' : 'You promised a win and fell short. The owner is unhappy.', r.won ? 'YOUR GUY' : 'OWNER');
    });
    var played = s.week - 1;
    if (played <= d.checked || answered(d, played)) return;
    d.checked = played;
    if (d.pending && decision(s)) return;
    d.pending = null;
    var x = D.context(s, club, lib(), L().role()), o = D.pick(x, d);
    if (!o) return;
    queue(d, x, o.card, o.sub);
  }
  R.modifiers('proLeague.advanced').add(OWNER, function (v, c) {
    if (on() && c && c.state) { try { week(c.state); } catch (e) { console.warn('[NFL decisions] Week failed', e); } }
    return v;
  });
  function waiting(s) {
    if (!on() || !s || s.phase !== 'season' || !s.office) return null;
    var d = s.rbDilemma, club = clubFor(s), pending = d && d.pending;
    if (!pending || club < 0 || d.year !== s.year || (d.club != null && d.club !== club) ||
        (pending.club != null && pending.club !== club) || (pending.role != null && pending.role !== L().role()) ||
        pending.week !== s.week - 1 || answered(d, pending.week)) return null;
    var card = D.DECK.find(function (c) { return c.id === pending.id; });
    var x = D.context(s, club, lib(), L().role());
    if (!card || !D.live(x) || (!x.next && card.id !== 'bye')) return null;
    var sub = D.restore(card, x, pending);
    return sub ? {x: x, card: card, sub: sub, text: card.text(x, sub), rows: D.effects(card, x, sub)} : null;
  }
  // One state change for the roster, both views of the coach's credits,
  // the decision log and news. On a synchronous save failure restore the
  // touched records and keep the decision playable.
  function commit(s, choice, i, m) {
    var x = choice.x, card = choice.card, sub = choice.sub, club = x.club, cc = credits();
    var before = JSON.parse(JSON.stringify({team: s.teams[club], office: s.office, d: s.rbDilemma}));
    var weeks = s.rbNews && s.rbNews.weeks, wk = weeks && weeks[weeks.length - 1];
    var items = wk && Array.isArray(wk.items) && wk.items.slice(), market = s.market.slice();
    var rep = x.coach && x.coach.rep;
    try {
      var d = book(s);
      d.pending = null;
      d.log = d.log.concat([[x.week, card.id, i]]).slice(-20);
      var out = card.act(x, sub, i);
      s.office.credits = m.gmlcoach_credit = cc + (out && out.cc || 0);
      news(s, choice.text.title + ': ' + D.labels(card, sub)[i] + (sub.p ? ' (' + sub.p.name + ')' : '') + '.');
      root.gml_Script_s_savegame(m, m);
      return true;
    } catch (e) {
      s.office = before.office; m.gmlcoach_credit = cc;
      s.rbDilemma = before.d; s.teams[club] = before.team; s.market = market;
      if (x.coach) x.coach.rep = rep;
      if (items) wk.items = items;
      console.warn('[NFL decisions] Save failed', e);
      return false;
    }
  }
  function decision(s) {
    var choice = waiting(s);
    if (!choice) return null;
    var pending = s.rbDilemma.pending, card = choice.card, sub = choice.sub, costs = card.cost || [0, 0];
    var quote = JSON.stringify([choice.text, choice.rows, sub.deal]);
    return {
      title: choice.text.title,
      message: choice.text.msg,
      player: sub.qb || sub.p,
      backup: sub.b,
      staff: card.id === 'bustup' ? (['QB', 'RB', 'WR', 'TE', 'OL'].indexOf(sub.p.pos) >= 0 ? 0 : 1) : sub.staff,
      teamMorale: choice.rows.some(function (side) { return side.some(function (r) { return r[0] === 'MORALE'; }); }),
      credits: credits(),
      choices: D.labels(card, sub),
      effects: choice.rows.map(function (rows) { return rows.map(D.rowText); }),
      // The same effects as the college decisions' EFFECT boxes draw them
      // (coach credits, morale, fans as icons; dilemmas.js); null = text.
      boxes: boxes(choice.rows),
      costs: costs,
      answer: function (i) {
        var m = R.master();
        if (!m || (i !== 0 && i !== 1) || !on() || L().state() !== s || !s.rbDilemma ||
            s.rbDilemma.pending !== pending || costs[i] > credits()) return false;
        // Re-read the depth chart, contract quote and eligibility at tap time.
        var live = waiting(s);
        if (!live || quote !== JSON.stringify([live.text, live.rows, live.sub.deal])) return false;
        return commit(s, live, i, m);
      }
    };
  }

  R.modifiers('proLeague.decision').add(OWNER, function (value, ctx) {
    return value || (ctx && decision(ctx.state));
  });

  // NFL effect rows ([unit, amount]) in the college decisions' icon form:
  // CC, MORALE and FANS take the native icons, the rest stay words.
  var ICON = {CC: 'spr_credit', MORALE: 'spr_attitude', FANS: 'spr_fans'};
  function boxes(sides) {
    var K = root.RBC27CoachDecisions;
    if (!K || !K.effectRows) return null;
    // The EFFECT box has room for two rows; a longer list stays words.
    if (!Array.isArray(sides) || sides.some(function (rows) {
      return rows.length > 2 || rows.some(function (r) { return !ICON[r[0]] && D.rowText(r).length > 12; });
    })) return null;
    try {
      return sides.map(function (rows) {
        return K.effectRows(rows.map(function (r) {
          if (ICON[r[0]] && typeof r[1] === 'number' && r[1] !== 0) return [ICON[r[0]], r[1]];
          return D.rowText(r);
        }));
      });
    } catch (_) { return null; }
  }
  function show() { return !!(root.RBC27Franchise && root.RBC27Franchise.showDecision()); }
  root.RBC27ProDilemmas = {
    show: show, boxes: boxes,
    force: function (id) {
      if (!on()) return false;
      var s = L().state(), club = clubFor(s);
      if (club < 0 || s.phase !== 'season') return false;
      var x = D.context(s, club, lib(), L().role());
      var card = D.DECK.find(function (c) { return c.id === id; });
      var sub = card && D.eligible(card, x);
      if (!sub || !D.live(x) || (!x.next && id !== 'bye')) return false;
      var d = book(s);
      if (answered(d, x.week) || waiting(s)) return false;
      if (sub.list) sub.p = sub.list[0];
      sub.v = 0;
      queue(d, x, card, sub);
      return show();
    }
  };
})(typeof window !== 'undefined' ? window : null);
