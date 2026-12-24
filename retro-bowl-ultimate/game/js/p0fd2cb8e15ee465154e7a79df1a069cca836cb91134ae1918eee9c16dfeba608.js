/* RBC27 NFL trades (Coach mode): plain rules, no game globals.
 * dynasty/pro-trades.js ties them to the
 * Franchise screens; tests/pro-trades-core.test.cjs.
 *
 * A deal is between your club (s.user) and one CPU club:
 *   {club, give: [your player ids], get: [their player ids],
 *    givePicks: [pick], getPicks: [pick]}
 * A pick is {year, round, club}: the draft held after season `year`, and
 * the club whose slot it is (it keeps that club's place in the order
 * wherever it goes). In season you can trade this year's and next year's
 * picks; on draft day, this draft's picks still to be made and next year's.
 * Who holds a traded pick is saved in the league (s.rbPickTrades, one row
 * {year, round, club, owner} per traded pick); franchise-core.js drafts
 * from it. Trades are logged in s.rbTrades (newest last, RULES.keep rows).
 *
 * Worth (value): rating counts more the higher it goes, young players a
 * little more, old ones less, and a cheap contract adds what it saves
 * against the market price for up to three years.
 * A pick is worth a rookie of the rating that slot usually gets, less for
 * not knowing who it will be, and less again a year out. In season a
 * pick's slot is guessed from the club's record after three games (worst
 * picks first; the middle of the round before that).
 * Extra assets you offer count at RULES.depth. The CPU prices every asset
 * it gives up in full so splitting a package cannot manufacture value.
 *
 * A CPU club says yes (verdict) when what it gets is worth at least what it
 * gives times RULES.margin plus RULES.edge (picks for picks: RULES.pickMargin
 * plus RULES.pickEdge). It values a player who would
 * start for it more (RULES.need), and a starter it gives away more too.
 * Both clubs must fit the cap and roster limit after the deal. An empty
 * starting slot gets the same $1M replacement as franchise-core fill(),
 * never a surprise free agent signing or a free agent you can resell.
 *
 *   T = RBC27ProTradesCore.bind(C)   C = RBC27FranchiseCore
 *   T.value(s, p) / T.pickValue(s, pick)
 *   T.picks(s, club)                 picks the club holds that can be traded
 *   T.owner(s, pick)                 who holds a pick now
 *   T.check(s, deal)                 throws an Error with a reason if not allowed
 *   T.verdict(s, deal)               {accepts, gets, gives, short, mood, fills}
 *   T.apply(s, deal)                 checks, asks the CPU, then makes the trade
 *   T.offer(s, pid, club, rng)       a deal a CPU club would send you for player pid
 *   T.offers(s, block, rng)          this week's CPU offers (at most RULES.offersPerWeek)
 *   T.cpuWeek(s)                     run CPU deals once for the current week
 *   T.onClock(s)                     your pick on the clock on draft day, else null
 *   T.draftDeals(s)                  {down: [deal], up: [deal]} when you are on the clock
 */
(function (root) {
  'use strict';

  var RULES = {
    deadline: 9, maxPlayers: 3, maxPicks: 3, margin: 1.08, edge: 3, pickMargin: 1.03, pickEdge: 1, need: 1.15, depth: 0.6,
    pickDiscount: 0.75, futureDiscount: 0.85, contractYears: 3, contractWeight: 0.6,
    elite: 90, veteranFloor: 0.75, qbWeight: 1.25, valueFloor: 0.4,
    cpuAttempts: [0, 0, 1, 1, 1, 1, 1, 2, 2, 3], cpuEarlyChance: .45,
    keep: 30, offersPerWeek: 1, offerChance: 20, blockChance: 60, offerTries: 6, declineWeeks: 2, betterOffer: .05, wanted: 75, downReach: 40,
    // Rating a draft slot usually gets (overall pick 0-223), from the board
    // franchise-core.js builds; between rows the rating is interpolated.
    board: [[0, 90], [16, 84], [32, 82], [64, 78], [96, 75], [128, 73], [160, 71], [192, 69], [223, 65]]
  };
  var CLUBS = 32;

  function bind(C) {
    if (!C) throw Error('Franchise rules missing');
    var rounds = C.rounds;

    function check(ok, why) { if (!ok) throw Error(why); }
    function num(v, d) { v = Number(v); return Number.isFinite(v) ? v : d; }
    function find(roster, id) { for (var i = 0; i < roster.length; i++) if (roster[i].id === id) return roster[i]; return null; }

    function worth(ovr) { return Math.pow(Math.max(0, ovr - 55) / 10, 2.2) * 10; }
    function ageFactor(age) { return age <= 25 ? 1.1 : age <= 28 ? 1 : age <= 30 ? 0.85 : age <= 32 ? 0.65 : 0.45; }
    function value(s, p) {
      if (!p || p.retired) return 0;
      var years = Math.min(RULES.contractYears, Math.max(0, num(p.years, 0)));
      var salary = C.veteranSalary && p.pos ? C.veteranSalary(s, p, years || 1) : C.cost(p.ovr);
      var save = (salary - num(p.salary, 0)) * years * RULES.contractWeight;
      var age = ageFactor(num(p.age, 27)), base = worth(p.ovr);
      // A top QB or aging star is still an expensive starter to replace.
      if (p.ovr >= RULES.elite) age = Math.max(age, RULES.veteranFloor);
      if (p.pos === 'QB') base *= RULES.qbWeight;
      return Math.max(base * RULES.valueFloor, base * age + save);
    }

    // ---- picks ------------------------------------------------------------
    // The drafts a pick can come from right now.
    function years(s) {
      if (s.phase === 'season' || s.phase === 'renew' || s.phase === 'draft') return [s.year, s.year + 1];
      return [];
    }
    function rows(s) { return Array.isArray(s.rbPickTrades) ? s.rbPickTrades : []; }
    function same(a, b) { return a && b && a.year === b.year && a.round === b.round && a.club === b.club; }
    function owner(s, pick) {
      var t = rows(s).filter(function (r) { return same(r, pick); })[0];
      return t && Number.isInteger(t.owner) && t.owner >= 0 && t.owner < CLUBS ? t.owner : pick.club;
    }
    // Overall pick index of this draft (draft day only), else -1.
    function overall(s, pick) {
      if (s.phase !== 'draft' || pick.year !== s.year || !Array.isArray(s.order)) return -1;
      var at = s.order.indexOf(pick.club);
      return at < 0 ? -1 : (pick.round - 1) * CLUBS + at;
    }
    // Where in the round a pick should land: the real slot on draft day,
    // the club's place in the standings this season (worst = 0), the
    // middle a year out.
    function slot(s, pick) {
      var i = overall(s, pick);
      if (i >= 0) return i % CLUBS;
      if (pick.year !== s.year) return 15.5;
      var t = C.table(s), me = t[pick.club];
      // Too early to tell: the middle of the round.
      if (!me || me.w + me.l + me.t < 3) return 15.5;
      var score = function (r) { return (r.w - r.l) * 100 + r.diff; };
      return t.filter(function (r) { return score(r) < score(me); }).length +
        (t.filter(function (r) { return score(r) === score(me); }).length - 1) / 2;
    }
    function boardOvr(i) {
      var b = RULES.board;
      if (i <= b[0][0]) return b[0][1];
      for (var k = 1; k < b.length; k++) if (i <= b[k][0]) {
        var a = b[k - 1], c = b[k];
        return a[1] + (c[1] - a[1]) * (i - a[0]) / (c[0] - a[0]);
      }
      return b[b.length - 1][1];
    }
    function pickValue(s, pick) {
      var i = (pick.round - 1) * CLUBS + slot(s, pick);
      var v = value(s, {ovr: Math.round(boardOvr(i)), age: 22, salary: C.pickSalary ? C.pickSalary(s, Math.floor(i)) : 1, years: 4}) * RULES.pickDiscount;
      return pick.year > s.year ? v * RULES.futureDiscount : v;
    }
    function picks(s, club) {
      var out = [];
      years(s).forEach(function (year) {
        for (var round = 1; round <= rounds; round++) for (var c = 0; c < CLUBS; c++) {
          var p = {year: year, round: round, club: c};
          if (owner(s, p) !== club) continue;
          var i = overall(s, p);
          if (s.phase === 'draft' && year === s.year && (i < 0 || i < s.pick)) continue;
          out.push(p);
        }
      });
      return out;
    }

    // ---- a deal -----------------------------------------------------------
    function ids(list) { return Array.isArray(list) ? list : []; }
    function plist(list) {
      return ids(list).map(function (p) { return {year: num(p && p.year, -1), round: num(p && p.round, -1), club: num(p && p.club, -1)}; });
    }
    function norm(deal) {
      return {club: num(deal && deal.club, -1), give: ids(deal && deal.give).slice(), get: ids(deal && deal.get).slice(),
        givePicks: plist(deal && deal.givePicks), getPicks: plist(deal && deal.getPicks)};
    }
    function unique(list, key) {
      var seen = Object.create(null);
      return list.every(function (x) { var k = key(x); if (seen[k]) return false; seen[k] = 1; return true; });
    }
    function pickKey(p) { return p.year + ':' + p.round + ':' + p.club; }
    // The two rosters after the deal (copies; nothing changes).
    function after(s, d, actor) {
      var mine = s.teams[actor], theirs = s.teams[d.club];
      var out = d.give.map(function (id) { return find(mine, id); }), inn = d.get.map(function (id) { return find(theirs, id); });
      return {out: out, inn: inn,
        mine: mine.filter(function (p) { return out.indexOf(p) < 0; }).concat(inn),
        theirs: theirs.filter(function (p) { return inn.indexOf(p) < 0; }).concat(out)};
    }
    // The preview and the actual transaction use the same cap rule. A
    // missing starter costs $1M. Draft room depends on the new pick owners.
    function room(s, club, roster, trades) {
      roster = roster || s.teams[club];
      return C.room ? C.room(s, club, roster, trades) :
        C.ceiling(s, club) - C.payroll(roster) - C.needs(roster).length;
    }
    function preview(s, club, roster, trades) {
      var fills = C.needs(roster).map(function (pos) { return {pos: pos}; });
      return {fills: fills, count: roster.length + (s.phase === 'season' ? fills.length : 0),
        before: room(s, club), room: room(s, club, roster, trades)};
    }
    function canAfford(view) {
      // A migrated team above the cap can only reduce its deficit.
      return view.room >= 0 || view.room > view.before;
    }
    function checkDeal(s, deal, actor = s?.user) {
      var d = norm(deal);
      check(s && Array.isArray(s.teams) && Number.isInteger(actor) && actor >= 0 && actor < CLUBS, 'No team to trade for');
      if (actor === s.user) check(!s.rbYou || s.rbYou.club === s.user && !s.rbYou.role, 'Head coach only');
      check(Number.isInteger(d.club) && d.club >= 0 && d.club < CLUBS && d.club !== actor, 'Pick a team to trade with');
      var draft = s.phase === 'draft';
      check(s.phase === 'season' && s.week >= 1 && s.week <= RULES.deadline || draft, 'Trade deadline passed');
      if (draft) {
        check(actor === s.user && onClock(s), 'Wait for your draft pick');
        check(!d.give.length && !d.get.length, 'Only picks move on draft day');
      }
      check(d.give.length + d.givePicks.length > 0 && d.get.length + d.getPicks.length > 0, 'Both sides need something');
      check(d.give.length <= RULES.maxPlayers && d.get.length <= RULES.maxPlayers, 'Up to ' + RULES.maxPlayers + ' players a side');
      check(d.givePicks.length <= RULES.maxPicks && d.getPicks.length <= RULES.maxPicks, 'Up to ' + RULES.maxPicks + ' picks a side');
      check(unique(d.give.concat(d.get), String) && unique(d.givePicks.concat(d.getPicks), pickKey), 'Each piece once');
      var a = after(s, d, actor);
      var players = d.give.concat(d.get);
      check(a.out.concat(a.inn).every(function (p) {
        return p && !p.retired && p.years > 0 && Number.isSafeInteger(p.id) && p.salary >= 1;
      }), 'Player unavailable');
      if (players.length) {
        check(!(actor === s.user ? a.out : a.out.concat(a.inn)).some(function (p) { return p.rbSignedWeek === s.year * 100 + s.week; }), 'Wait a week to trade a new signing');
        var owners = new Set(players);
        s.teams.concat([s.market || []]).forEach(function (roster) {
          roster.forEach(function (p) {
            if (players.indexOf(p.id) >= 0) check(owners.delete(p.id), 'Duplicate player in league');
          });
        });
        check(!ids(s.rbTrades).some(function (t) {
          return t && t.year === s.year && t.week === s.week && t.phase === 'season' &&
            ids(t.give).concat(ids(t.get)).some(function (p) { return p && players.indexOf(p.id) >= 0; });
        }), 'Player already traded this week');
      }
      var bid = s.rbMarketOffer;
      if (bid && bid.club === actor) {
        check(d.give.indexOf(bid.replacement) < 0, 'Withdraw your free agent bid first');
        if (bid.replacement == null)
          check(a.mine.length + C.needs(a.mine).length < C.limit, 'Reserve a spot for your bid');
      }
      var ok = picks(s, actor).map(pickKey), theirs = picks(s, d.club).map(pickKey);
      check(d.givePicks.every(function (p) { return ok.indexOf(pickKey(p)) >= 0; }), 'You do not hold that pick');
      check(d.getPicks.every(function (p) { return theirs.indexOf(pickKey(p)) >= 0; }), 'They do not hold that pick');
      var projected = {rbPickTrades: rows(s)};
      d.givePicks.forEach(function (p) { hold(projected, p, d.club); });
      d.getPicks.forEach(function (p) { hold(projected, p, actor); });
      var mine = preview(s, actor, a.mine, projected.rbPickTrades);
      var other = preview(s, d.club, a.theirs, projected.rbPickTrades);
      check(a.mine.length + mine.fills.length <= C.limit, 'Your roster would be over ' + C.limit);
      check(a.theirs.length + other.fills.length <= C.limit, 'Their roster would be over ' + C.limit);
      check(canAfford(mine), 'Over the salary cap by $' + (-mine.room) + 'M');
      check(canAfford(other), 'Other team over the cap by $' + (-other.room) + 'M');
      return {actor: actor, d: d, a: a, mine: mine, theirs: other, trades: projected.rbPickTrades};
    }

    // A club discounts extra pieces coming in but prices every outgoing asset.
    function total(list) {
      return list.slice().sort(function (x, y) { return y - x; }).reduce(function (v, x, i) { return v + x * (i ? RULES.depth : 1); }, 0);
    }
    function starts(roster, p) { return C.starters(roster).indexOf(p) >= 0; }
    function verdict(s, deal) { return evaluate(s, checkDeal(s, deal)); }
    function evaluate(s, c) {
      var d = c.d, a = c.a, theirs = s.teams[d.club];
      var gets = a.out.map(function (p) { return value(s, p) * (starts(a.theirs, p) ? RULES.need : 1); })
        .concat(d.givePicks.map(function (p) { return pickValue(s, p); }));
      var gives = a.inn.map(function (p) { return value(s, p) * (starts(theirs, p) ? RULES.need : 1); })
        .concat(d.getPicks.map(function (p) { return pickValue(s, p); }));
      // Picks for picks are like for like: a smaller margin.
      var picksOnly = !a.out.length && !a.inn.length;
      var g = total(gets), cost = gives.reduce(function (sum, value) { return sum + value; }, 0), short;
      var need = cost * (picksOnly ? RULES.pickMargin : RULES.margin) + (picksOnly ? RULES.pickEdge : RULES.edge);
      short = Math.max(0, need - g);
      return {accepts: g >= need, gets: Math.round(g), gives: Math.round(cost), short: Math.round(short),
        mood: g >= need ? 'YES' : short <= need * 0.15 ? 'CLOSE' : 'NO',
        mine: c.mine, theirs: c.theirs, fills: s.phase === 'season' ? c.mine.fills : []};
    }
    function hold(s, pick, club) {
      var list = s.rbPickTrades = rows(s).filter(function (r) { return !same(r, pick); });
      if (club !== pick.club) list.push({year: pick.year, round: pick.round, club: pick.club, owner: club});
    }
    function apply(s, deal) {
      var c = checkDeal(s, deal), v = evaluate(s, c);
      check(v.accepts, 'Trade declined');
      commit(s, c);
      return v;
    }
    function commit(s, c) {
      var d = c.d, a = c.a, actor = c.actor;
      // CPU draft picks can change the entire league and even roll the
      // calendar. Stage them, too. On ordinary deals retain player identity.
      var draft = s.phase === 'draft';
      var next = draft ? JSON.parse(JSON.stringify(s)) : Object.assign({}, s, {teams: s.teams.slice()});
      next.rbPickTrades = c.trades;
      if (!draft) {
        next.teams[actor] = a.mine;
        next.teams[d.club] = a.theirs;
        C.fill(next, a.mine);
        C.fill(next, a.theirs);
        check(a.mine.length === c.mine.count && a.theirs.length === c.theirs.count &&
          room(next, actor) === c.mine.room && room(next, d.club) === c.theirs.room, 'Lineup cost changed');
      }
      if (!draft && actor === s.user) {
        function stillHere(id) { return !!find(a.mine, id); }
        next.rbTradeBlock = ids(s.rbTradeBlock).filter(stillHere);
        if (s.rbDepthChart && s.rbDepthChart.club === s.user) {
          next.rbDepthChart = Object.assign({}, s.rbDepthChart, {ids: ids(s.rbDepthChart.ids).filter(stillHere)});
        }
        if (s.rbTradeOffer) next.rbTradeOffer = Object.assign({}, s.rbTradeOffer, {deal: null});
      }
      var log = next.rbTrades = ids(s.rbTrades).slice();
      log.push({year: s.year, week: s.week, phase: s.phase, user: actor, club: d.club,
        give: a.out.map(function (p) { return {id: p.id, name: p.name, pos: p.pos}; }),
        get: a.inn.map(function (p) { return {id: p.id, name: p.name, pos: p.pos}; }),
        givePicks: d.givePicks, getPicks: d.getPicks});
      if (log.length > RULES.keep) log.splice(0, log.length - RULES.keep);
      // Your pick on the clock went away: the CPU clubs pick until you are up.
      if (draft && C.continueDraft) C.continueDraft(next);
      if (draft) Object.keys(s).forEach(function (key) { if (!(key in next)) delete s[key]; });
      Object.assign(s, next);
      return log[log.length - 1];
    }

    // ---- CPU offers -------------------------------------------------------
    function recentDeclines(s) {
      return ids(s.rbTradeDeclines).filter(function (r) {
        return r && r.year === s.year && r.user === s.user &&
          r.week <= s.week && r.week + RULES.declineWeeks >= s.week;
      });
    }
    function offerValue(s, deal) {
      return total(deal.get.map(function (id) { return value(s, find(s.teams[deal.club], id)); })
        .concat(deal.getPicks.map(function (pk) { return pickValue(s, pk); })));
    }
    function offerTerms(deal) {
      return JSON.stringify([deal.get.slice().sort(), deal.getPicks.map(pickKey).sort()]);
    }
    function decline(s, deal) {
      var player = deal.give[0];
      s.rbTradeDeclines = recentDeclines(s).filter(function (r) {
        return r.club !== deal.club || r.player !== player;
      }).concat([{year: s.year, week: s.week, user: s.user, club: deal.club, player: player,
        terms: offerTerms(deal), value: offerValue(s, deal)}]);
    }
    // What a CPU team would send for one of your players: the smallest
    // package of its picks (and, if that is not enough, a player at the same
    // position) that it still says yes to and that is worth most to you.
    function offer(s, pid, club) {
      if (s.phase !== 'season' || s.week > RULES.deadline || club === s.user) return null;
      var p = find(s.teams[s.user], pid);
      if (!p || p.retired) return null;
      var mine = picks(s, club).sort(function (x, y) { return pickValue(s, y) - pickValue(s, x); });
      var swaps = [[]].concat(s.teams[club].filter(function (q) { return q.pos === p.pos && !q.retired && q.ovr < p.ovr; })
        .sort(function (x, y) { return y.ovr - x.ovr; }).slice(0, 2).map(function (q) { return [q.id]; }));
      var declined = recentDeclines(s).find(function (r) { return r.club === club && r.player === pid; });
      var best = null;
      swaps.forEach(function (get) {
        // Add their picks, most valuable first, while the club still says yes.
        var deal = {club: club, give: [pid], get: get, givePicks: [], getPicks: []};
        // An empty return isn't a trade yet. Let the first pick seed a
        // picks-only offer, even when this club has no player to swap.
        if (get.length && !ok(deal)) return;
        mine.forEach(function (pk) {
          if (deal.getPicks.length >= 2) return;
          var next = {club: club, give: [pid], get: get, givePicks: [], getPicks: deal.getPicks.concat([pk])};
          if (ok(next)) deal = next;
        });
        if (!deal.get.length && !deal.getPicks.length) return;
        var w = offerValue(s, deal);
        if (declined && (offerTerms(deal) === declined.terms ||
            w - declined.value < Math.max(1, declined.value * RULES.betterOffer))) return;
        if (!best || w > best.w) best = {deal: deal, w: w};
      });
      return best ? best.deal : null;
      function ok(deal) { try { return verdict(s, deal).accepts; } catch (_) { return false; } }

    }
    // This week's offers: one at most. A week brings one RULES.offerChance
    // percent of the time, RULES.blockChance when you have players on your
    // trade block (ids), and then it is for a block player, or else one of
    // your RULES.wanted+ players. The club is one that would start him.
    function offers(s, block, rng) {
      rng = rng || Math.random;
      if (s.phase !== 'season' || s.week > RULES.deadline || s.user < 0) return [];
      var mine = s.teams[s.user].filter(function (p) { return !p.retired; });
      block = ids(block).filter(function (id) { return !!find(mine, id); });
      if (rng() * 100 >= (block.length ? RULES.blockChance : RULES.offerChance)) return [];
      var pool = block.length ? block.map(function (id) { return find(mine, id); })
        : mine.filter(function (p) { return p.ovr >= RULES.wanted; });
      var out = [];
      for (var t = 0; t < RULES.offerTries && pool.length && out.length < RULES.offersPerWeek; t++) {
        var p = pool.splice(Math.floor(rng() * pool.length), 1)[0], clubs = [];
        for (var c = 0; c < CLUBS; c++) {
          if (c === s.user) continue;
          var st = C.starters(s.teams[c]).filter(function (q) { return q.pos === p.pos; });
          if (st.some(function (q) { return q.ovr < p.ovr; })) clubs.push(c);
        }
        while (clubs.length && out.length < RULES.offersPerWeek) {
          var deal = offer(s, p.id, clubs.splice(Math.floor(rng() * clubs.length), 1)[0]);
          if (deal) out.push(deal);
        }
      }
      return out;
    }

    // Buyers pay for an immediate lineup upgrade. Sellers move reserves or
    // turn an expiring starter into a pick when they are falling out of contention.
    function cpuWeek(s) {
      var attempts = RULES.cpuAttempts[s.week] || 0;
      var week = s.year * 100 + s.week;
      if (s.rbSim !== 'shared' || s.phase !== 'season' || s.week > RULES.deadline ||
          !attempts || s.rbCpuTradeWeek === week) return [];
      s.rbCpuTradeWeek = week;
      var state = (s.seed ^ Math.imul(week, 2654435761)) >>> 0;
      function rng() {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
      }
      var table = C.table(s), clubs = table.map(function (_, id) { return id; })
        .filter(function (id) { return id !== s.user && id !== s.rbYou?.club; });
      var used = new Set(), moved = new Set(), deals = [];
      ids(s.rbTrades).forEach(function (t) {
        if (t.year !== s.year || t.phase !== 'season') return;
        ids(t.give).concat(ids(t.get)).forEach(function (p) { moved.add(p.id); });
      });
      function record(id) {
        var t = table[id], games = t.w + t.l + t.t;
        return games ? (t.w + t.t / 2) / games : .5;
      }
      for (var n = 0; n < attempts; n++) {
        if (s.week < 7 && rng() >= RULES.cpuEarlyChance) continue;
        var sellers = clubs.filter(function (id) { return !used.has(id); })
          .map(function (id) { return {id: id, score: rng() - record(id)}; })
          .sort(function (a, b) { return b.score - a.score; });
        for (var seller of sellers) {
          var deal = findCpuDeal(seller.id);
          if (!deal) continue;
          deals.push(commit(s, deal));
          used.add(seller.id);
          used.add(deal.d.club);
          moved.add(deal.a.out[0].id);
          break;
        }
      }
      return deals;

      function findCpuDeal(seller) {
        var roster = s.teams[seller], lineup = C.starters(roster);
        var available = roster.filter(function (p) {
          if (p.retired || p.years < 1 || p.ovr < 70 || moved.has(p.id)) return false;
          if (!lineup.includes(p)) return true;
          if (s.week < 3 || record(seller) > .4 || p.years !== 1) return false;
          // A rebuilding club can use a replacement for a veteran rental.
          // Keep premium starters unless a real backup can take their spot.
          return (p.age >= 27 && p.ovr <= 84 && !['QB', 'K', 'P'].includes(p.pos)) ||
            roster.some(function (q) { return q.pos === p.pos && !q.retired && !lineup.includes(q) && q.ovr >= p.ovr - 8; });
        }).map(function (p) { return {p: p, score: rng() + (lineup.includes(p) ? .2 : 0)}; })
          .sort(function (a, b) { return b.score - a.score; }).slice(0, 4);
        for (var item of available) {
          var p = item.p, worth = value(s, p);
          var buyers = clubs.filter(function (id) {
            return id !== seller && !used.has(id) && s.teams[id].length < C.limit && record(id) >= .4;
          }).map(function (id) {
            var weakest = Math.min(...C.starters(s.teams[id]).filter(function (q) { return q.pos === p.pos; })
              .map(function (q) { return q.ovr; }));
            return {id: id, score: p.ovr - weakest + record(id) * 3 + rng()};
          }).filter(function (b) { return b.score >= 5; })
            .sort(function (a, b) { return b.score - a.score; }).slice(0, 5);
          for (var buyer of buyers) {
            var choices = picks(s, buyer.id).filter(function (pick) { return pick.round >= 3; })
              .map(function (pick) { return {pick: pick, worth: pickValue(s, pick)}; })
              .filter(function (q) { return q.worth >= worth * .75 && q.worth <= worth * 1.1; })
              .sort(function (a, b) { return a.worth - b.worth; });
            for (var choice of choices) {
              try {
                return checkDeal(s, {club: buyer.id, give: [p.id], getPicks: [choice.pick]}, seller);
              } catch (_) { /* A roster or payroll limit rules out this package. */ }
            }
          }
        }
        return null;
      }
    }

    // ---- draft day --------------------------------------------------------
    function onClock(s) {
      if (s.phase !== 'draft' || !Array.isArray(s.order) || !Number.isInteger(s.pick) || s.pick < 0 || s.pick >= rounds * CLUBS) return null;
      var club = s.order[s.pick % CLUBS], p = {year: s.year, round: 1 + Math.floor(s.pick / CLUBS), club: club};
      return owner(s, p) === s.user ? p : null;
    }
    function accepts(s, deal) { try { return verdict(s, deal).accepts; } catch (_) { return false; } }
    // Trade down: a club picking later (within RULES.downReach picks) takes
    // your pick and gives its own plus its most valuable other pick that it
    // still says yes to. Trade up: nobody picks before the clock, so up
    // moves your next pick this draft earlier: it (plus your cheapest pick
    // that gets a yes, if needed) for a club's pick between now and then.
    function draftDeals(s) {
      var now = onClock(s), out = {down: [], up: []};
      if (!now) return out;
      var at = s.pick, held = picks(s, s.user).filter(function (p) { return !same(p, now); });
      var seen = {};
      for (var i = at + 1; i < Math.min(at + RULES.downReach, rounds * CLUBS) && out.down.length < 2; i++) {
        var club = s.order[i % CLUBS], theirs = {year: s.year, round: 1 + Math.floor(i / CLUBS), club: club}, holder = owner(s, theirs);
        if (holder === s.user || seen[holder]) continue;
        seen[holder] = 1;
        var extra = picks(s, holder).filter(function (p) { return !same(p, theirs); })
          .sort(function (x, y) { return pickValue(s, y) - pickValue(s, x); });
        for (var k = 0; k < extra.length; k++) {
          var deal = {club: holder, give: [], get: [], givePicks: [now], getPicks: [theirs, extra[k]]};
          if (accepts(s, deal)) { out.down.push(deal); break; }
        }
      }
      // Up: your next pick this draft plus one more of yours for a pick
      // between now and then.
      var next = held.filter(function (p) { return p.year === s.year; })
        .sort(function (x, y) { return overall(s, x) - overall(s, y); })[0];
      if (next) {
        var stop = overall(s, next), more = held.filter(function (p) { return !same(p, next); })
          .sort(function (x, y) { return pickValue(s, x) - pickValue(s, y); });
        seen = {};
        for (var j = at + 1; j < stop && out.up.length < 2; j++) {
          var c2 = s.order[j % CLUBS], want = {year: s.year, round: 1 + Math.floor(j / CLUBS), club: c2}, h2 = owner(s, want);
          if (h2 === s.user || seen[h2]) continue;
          seen[h2] = 1;
          // Give the cheapest extra pick that gets a yes.
          for (var m = -1; m < more.length; m++) {
            var d2 = m < 0 ? {club: h2, give: [], get: [], givePicks: [next], getPicks: [want]}
              : {club: h2, give: [], get: [], givePicks: [next, more[m]], getPicks: [want]};
            if (accepts(s, d2)) { out.up.push(d2); break; }
          }
        }
      }
      return out;
    }

    return {RULES: RULES, room: room, value: value, pickValue: pickValue, picks: picks, owner: owner, overall: overall,
      check: function (s, deal) { checkDeal(s, deal); return true; }, verdict: verdict, apply: apply,
      offer: offer, offers: offers, decline: decline, cpuWeek: cpuWeek, onClock: onClock, draftDeals: draftDeals};
  }

  var api = {RULES: RULES, bind: bind};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (root) root.RBC27ProTradesCore = api;
})(typeof window === 'undefined' ? null : window);
