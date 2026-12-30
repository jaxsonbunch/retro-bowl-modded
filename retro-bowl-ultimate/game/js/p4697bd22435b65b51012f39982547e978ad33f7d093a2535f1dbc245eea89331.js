/*
 * RBC27 box scores for simulated dynasty games: the ONE owner of how player
 * stats are made up for a game nobody played on the field.
 *
 * Used by:
 *   - CPU schools' weekly stats (roster-overhaul.js rb_dynasty_simulate_week)
 *   - your team's Quick Sim and simulated-offense box score
 *     (roster-overhaul.js rb27RecordQuickSimStats)
 *   - the simulated rest of a game you started (SIM REST on the pause
 *     panel, rest(); roster-overhaul.js rb27RecordSimRestStats)
 * Played games keep the stats the game recorded live.
 *
 * How a box score is built:
 *   1. The real final score is split into scoring plays (TDs, extra points,
 *      2-point tries, field goals, safeties) that add up to it exactly.
 *   2. Team totals come from that: yards, plays, completions and carries go
 *      up with points; the trailing team throws more; each school has a
 *      season-long scheme (style(): run-first to air raid); turnovers and
 *      sacks lean toward the team that lost.
 *   3. Totals are handed down the depth chart. The starting QB throws (a
 *      healthy backup steps in when the starter is out, and mops up in a
 *      blowout); catches add up to the QB's completions and yards; carries
 *      are shared by the QB and a backfield of three backs, and the share of
 *      backs a school roster does not list goes to nobody (split().unlisted),
 *      so rushing and receiving TDs plus the unlisted backs' TDs add up to
 *      the offensive TDs; the defense's tackles,
 *      sacks and interceptions mirror the other team's offense; the kicker
 *      gets the field goals and extra points.
 *
 * Both teams of a game draw from one random stream seeded by the game
 * (season, week, away, home), so the two sides always agree: your QB's
 * interceptions are the other school's interceptions, whichever side is
 * filled in first.
 *
 * Plain JavaScript, no GameMaker calls: tests/box-score.test.cjs loads it
 * directly.
 */
(function (root) {
  'use strict';
  if (!root || root.RBC27BoxScore) return;

  var KEYS = ['attempts', 'complete', 'yards', 'touchdowns', 'int', 'sacks', 'tackles',
    'fumbles', 'rush_attempts', 'rush_yards', 'rush_touchdowns', 'attempts_XP', 'complete_XP'];

  // ---- random numbers ---------------------------------------------------
  function hash(text) {
    var h = 2166136261;
    text = String(text);
    for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  // mulberry32: small, fast, and the same on every device.
  function rng(seed) {
    var a = (typeof seed === 'number' ? seed : hash(seed)) >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gameSeed(year, week, awayId, homeId) {
    return hash('rbc27-box:' + year + ':' + week + ':' + awayId + ':' + homeId);
  }
  function between(r, lo, hi) { return lo + r() * (hi - lo); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function poisson(r, mean) {
    var limit = Math.exp(-Math.max(0, mean)), k = 0, p = 1;
    do { k++; p *= r(); } while (p > limit && k < 20);
    return k - 1;
  }
  function pickWeighted(r, weights) {
    var total = 0, i;
    for (i = 0; i < weights.length; i++) total += weights[i];
    if (total <= 0) return -1;
    var x = r() * total;
    for (i = 0; i < weights.length; i++) { x -= weights[i]; if (x < 0) return i; }
    return weights.length - 1;
  }
  // Split a whole number into parts in proportion to weights; parts sum exactly.
  function share(total, weights) {
    var sum = 0, out = [], rest = [], given = 0, i;
    for (i = 0; i < weights.length; i++) sum += Math.max(0, weights[i]);
    if (!weights.length) return out;
    if (sum <= 0) { weights = weights.map(function () { return 1; }); sum = weights.length; }
    for (i = 0; i < weights.length; i++) {
      var exact = total * Math.max(0, weights[i]) / sum, whole = Math.floor(exact);
      out.push(whole); given += whole; rest.push({i: i, f: exact - whole});
    }
    rest.sort(function (a, b) { return b.f - a.f; });
    for (i = 0; given < total && i < rest.length; i++, given++) out[rest[i].i]++;
    return out;
  }
  // Hand out `count` single events (TDs, sacks, tackles) by weight.
  function scatter(r, count, weights) {
    var out = weights.map(function () { return 0; });
    for (var n = 0; n < count; n++) { var i = pickWeighted(r, weights); if (i >= 0) out[i]++; }
    return out;
  }

  // ---- 1. score -> scoring plays ---------------------------------------
  // Every way to reach the score is costed: field goals past three, 2-point
  // tries, missed kicks and safeties cost more, with a little noise so the
  // same score does not always break down the same way.
  function scoring(points, r) {
    points = Math.max(0, Math.round(Number(points) || 0));
    r = r || Math.random;
    var best = null, bestCost = Infinity;
    for (var td = 0; td <= 12; td++) {
      for (var two = 0; two <= td; two++) {
        for (var miss = 0; miss + two <= td && miss <= 2; miss++) {
          var tdPoints = 6 * td + (td - two - miss) + 2 * two;
          if (tdPoints > points) continue;
          for (var saf = 0; saf <= 2; saf++) {
            var left = points - tdPoints - 2 * saf;
            if (left < 0 || left % 3) continue;
            var fg = left / 3;
            if (fg > 8) continue;
            var cost = fg * 0.35 + Math.max(0, fg - 3) * 1.4 + two * 1.6 + miss * 2.0 + saf * 3.0 +
              r() * 1.2;
            if (cost < bestCost) {
              bestCost = cost;
              best = {td: td, xp: td - two - miss, xpMiss: miss, two: two, fg: fg, saf: saf};
            }
          }
        }
      }
    }
    // 1 point (impossible in football): treat as a scoreless day.
    if (!best) best = {td: 0, xp: 0, xpMiss: 0, two: 0, fg: 0, saf: 0};
    best.points = 6 * best.td + best.xp + 2 * best.two + 3 * best.fg + 2 * best.saf;
    return best;
  }

  // ---- 2. scoring plays -> team totals ---------------------------------
  // College averages (about 28 points, 400 yards, 62% passing, 2 sacks,
  // under one interception) sit in the middle of these curves.
  // lean: the offense's scheme this season (style()), added to its pass share.
  // part (optional, for the end of a game that was partly played):
  //   share   how much of the game is left (0..1); the plays, yards that do
  //           not come with points, sacks, turnovers and punts shrink with it
  //   margin  this offense's lead while those snaps are played (default:
  //           points - allowed); a team protecting a big lead runs more
  // Without part this is a whole game, and the numbers are the same as ever.
  function offense(points, allowed, r, lean, laserLevel, part) {
    var s = scoring(points, r);
    var share = part && part.share < 1 ? Math.max(0, Number(part.share) || 0) : 1;
    var lead = part && Number.isFinite(Number(part.margin)) ? Number(part.margin) : points - allowed;
    var margin = clamp(lead, -28, 28);
    // Efficiency reads points per whole game: 7 points in the last quarter
    // is a good day, not a bad one.
    var rate = share >= 1 ? points : Math.min(56, points / Math.max(share, 0.1));
    var yards = Math.round((170 * share + 8 * points) * between(r, 0.88, 1.12));
    var passShare = clamp(0.57 + (Number(lean) || 0) - margin * 0.004 + between(r, -0.08, 0.08), 0.3, 0.8);
    var passYards = Math.round(yards * passShare);
    var rushYards = Math.max(Math.round(5 * share), yards - passYards);
    var passTD = 0, rushTD = 0;
    for (var i = 0; i < s.td; i++) {
      if (r() < 0.32 + 0.45 * passShare) passTD++; else rushTD++;
    }
    var pct = clamp(0.52 + rate * 0.003 + between(r, -0.07, 0.07), 0.38, 0.8);
    var perCatch = clamp(10 + rate * 0.06 + between(r, -1.5, 1.5), 7, 16);
    var completions = Math.max(passTD, Math.round(passYards / perCatch));
    if (passYards > 0 && completions < 1) completions = 1;
    var attempts = Math.max(completions, Math.round(completions / pct));
    var perCarry = clamp(3.3 + rate * 0.045 + between(r, -0.6, 0.6), 2, 7.5);
    var carries = clamp(Math.round(rushYards / perCarry), Math.max(Math.round(18 * share), rushTD),
      Math.max(Math.round(55 * share), rushTD));
    var trailing = Math.max(0, -lead);
    var sacks = poisson(r, clamp(2 - lead * 0.02, 0.6, 4) * share);
    var ints = Math.min(5, poisson(r, clamp(0.7 + trailing * 0.02, 0.3, 2.5) * share));
    var fumbles = Math.min(3, poisson(r, 0.5 * share));
    var fgMiss = r() < 0.28 * share ? 1 : 0;
    var drives = Math.round(between(r, 11, 14) * share);
    var punts = clamp(drives - s.td - s.fg - fgMiss - ints - fumbles, 0, 10);
    if (laserLevel > 0) passYards = Math.round(passYards * (1 + .022 * laserLevel));
    return {points: s.points, scoring: s, yards: passYards + rushYards,
      passYards: passYards, rushYards: rushYards, attempts: attempts, completions: completions,
      passTD: passTD, rushTD: rushTD, carries: carries, sacks: sacks, ints: ints,
      fumbles: fumbles, fgMade: s.fg, fgAttempts: s.fg + fgMiss,
      xpAttempts: s.xp + s.xpMiss, xpMade: s.xp, twoPoint: s.two, punts: punts};
  }

  // A school's offensive scheme for one season: how far its pass share sits
  // from the national middle (-0.10 run-first .. +0.10 air raid). Read from
  // the school and year alone, so both teams of a game, and every week of a
  // season, agree without looking at a roster. Real offenses differ this way:
  // the top passers and the top rushers come from different schools.
  function style(year, teamId) {
    var u = rng(hash('rbc27-style:' + year + ':' + teamId))();
    return Math.round((u * 2 - 1) * 0.1 * 1000) / 1000;
  }

  // A whole game. seed: gameSeed(...) or any number/string.
  // leans (optional): {away, home} from style(); no leans = middle schemes.
  // Each side's players are split from its own stream (sideRng), so the
  // order the two teams are filled in never changes either box score.
  function game(seed, awayPoints, homePoints, leans) {
    var r = rng(seed);
    leans = leans || {};
    var away = offense(awayPoints, homePoints, r, leans.away, leans.awayLaser);
    var home = offense(homePoints, awayPoints, r, leans.home, leans.homeLaser);
    return {away: away, home: home, seed: seed};
  }
  function sideRng(seed, side) { return rng(hash(seed + ':' + side)); }

  // The rest of a game that was played up to some point and then simulated
  // (gameplay/sim-rest.js). Points are the points scored in the simulated
  // part only; share is how much of the game was left (0..1); margins are
  // each side's lead while it is played ({away, home}).
  function rest(seed, awayPoints, homePoints, share, margins, leans) {
    var r = rng(seed);
    leans = leans || {};
    margins = margins || {};
    var away = offense(awayPoints, homePoints, r, leans.away, leans.awayLaser,
      {share: share, margin: margins.away});
    var home = offense(homePoints, awayPoints, r, leans.home, leans.homeLaser,
      {share: share, margin: margins.home});
    return {away: away, home: home, seed: seed};
  }

  // ---- 3. team totals -> players ---------------------------------------
  // players: [{ref, role, stars, status}] in depth order (best first).
  //   role   QB RB WR TE OL DL OLB MLB LB DB S K P
  //   status 'active' (in the lineup), 'bench' (healthy, not starting),
  //          'out' (injured, redshirt, not dressed)
  // own: this team's offense(); opp: the other team's offense().
  // r: random stream; split both teams of a game from game(seed) streams.
  // Lead, second and third back's share of the team's carries (before the
  // QB's), at an average back; a five-star lead back gets more.
  var BACK_SHARE = [0.42, 0.22, 0.10];
  var RECEIVER_WEIGHT = {WR: [1, 0.8, 0.6, 0.25, 0.15], TE: [0.65, 0.2], RB: [0.4, 0.15]};
  var TACKLE_WEIGHT = {DL: 0.55, OLB: 0.95, LB: 1.05, MLB: 1.25, DB: 0.75, S: 0.95};
  var SACK_WEIGHT = {DL: 1.1, OLB: 0.9, LB: 0.4, MLB: 0.35, DB: 0.05, S: 0.08};
  var INT_WEIGHT = {DL: 0.03, OLB: 0.12, LB: 0.15, MLB: 0.18, DB: 1, S: 0.8};

  function blank() { var s = {}; KEYS.forEach(function (k) { s[k] = 0; }); return s; }
  function quality(p) { return clamp(Number(p.stars) || 2.5, 0.5, 5); }
  function gemScale(p, ids, perTier) {
    return p && p.gem && ids.indexOf(p.gem.id) >= 0 ? 1 + (p.gem.level + 1) * perTier : 1;
  }

  function split(players, own, opp, r) {
    r = r || Math.random;
    var lines = players.map(function () { return blank(); });
    function group(role, statuses) {
      var out = [];
      players.forEach(function (p, i) {
        if (p.role === role && statuses.indexOf(p.status) !== -1) out.push(i);
      });
      return out;
    }
    function lineup(role, count) {
      var picked = group(role, ['active']).slice(0, count);
      if (picked.length < count) picked = picked.concat(group(role, ['bench']).slice(0, count - picked.length));
      return picked;
    }

    // Passer: the starter, else a healthy backup. With no healthy QB on the
    // roster the hurt starter plays, as he would in a live game (the native
    // lineup always puts the first QB under center). If no QB can play,
    // the team still throws to its receivers with an unlisted passer.
    // Passing and receiving share the same stat fields, so giving those
    // passes to a listed RB or WR would count them as receptions.
    var qbs = lineup('QB', 2), qb = qbs[0];
    if (qb === undefined) qb = group('QB', ['out'])[0];
    var mopUp = qbs[1];
    // A great passer throws for more than the depth chart average and a fast
    // one runs more. 3.5 stars is neutral; a 5-star QB throws about 40% more.
    var legs = 0;
    if (qb !== undefined) {
      var arm = clamp(1 + (quality(players[qb]) - 3.5) * 0.26, 0.8, 1.4);
      own = Object.assign({}, own, {passYards: Math.round(own.passYards * arm),
        completions: Math.min(own.attempts, Math.round(own.completions * Math.sqrt(arm)))});
      legs = clamp((Number(players[qb].speed) || quality(players[qb]) * 2) - 5, 0, 5) / 5;
    }
    var blowout = own.points - opp.points >= 24 && mopUp !== undefined;

    // Passing: the mop-up QB throws a few in a blowout.
    if (qb !== undefined) {
      var backupShare = blowout ? between(r, 0.12, 0.25) : 0;
      var a2 = Math.round(own.attempts * backupShare), c2 = Math.min(a2, Math.round(own.completions * backupShare));
      var y2 = Math.round(own.passYards * backupShare);
      var q1 = lines[qb];
      q1.attempts += own.attempts - a2; q1.complete += own.completions - c2;
      q1.yards += own.passYards - y2; q1.touchdowns += own.passTD;
      q1.int += own.ints; q1.sacks += own.sacks;
      if (a2 > 0) {
        var q2 = lines[mopUp];
        q2.attempts += a2; q2.complete += c2; q2.yards += y2;
      }
    }

    // Receiving: catches by slot and quality, yards per catch varies.
    var catchers = [], catchWeights = [];
    ['WR', 'TE', 'RB'].forEach(function (role) {
      var limits = RECEIVER_WEIGHT[role];
      group(role, ['active']).slice(0, limits.length).forEach(function (i, n) {
        catchers.push(i); catchWeights.push(limits[n] * (0.7 + 0.12 * quality(players[i])) *
          gemScale(players[i], ['speed','hands','reach'], .09));
      });
    });
    if (catchers.length && own.completions > 0) {
      var catches = scatter(r, own.completions, catchWeights);
      var depth = catchers.map(function (i, n) {
        var deep = players[i].role === 'WR' ? 1.15 : players[i].role === 'TE' ? 0.9 : 0.6;
        return catches[n] * deep * between(r, 0.6, 1.4);
      });
      var recYards = share(own.passYards, depth);
      var recTD = scatter(r, own.passTD, catchers.map(function (i, n) {
        return catches[n] ? recYards[n] + 8 : 0;
      }));
      catchers.forEach(function (i, n) {
        // Natively a receiver's "attempts" are his receptions.
        lines[i].attempts += catches[n]; lines[i].complete += catches[n];
        lines[i].yards += recYards[n]; lines[i].touchdowns += recTD[n];
      });
    }

    // Rushing: a college backfield shares the ball. The QB keeps it on
    // scrambles and designed runs, the lead back gets about half the carries
    // (more if he is a star), and the second and third backs the rest.
    // School rosters list only the backs the game needs (usually one), so
    // the carries of backs who are not on the roster are counted for the
    // team and go to nobody ("unlisted"). Without that, a roster's only back
    // took the whole backfield's work: ~530 carries and 2,000+ yards for a
    // typical starter.
    var runners = [], carryWeights = [], UNLISTED = -1;
    if (qb !== undefined) { runners.push(qb); carryWeights.push(between(r, 0.10, 0.22) * (1 + 0.9 * legs) * gemScale(players[qb], ['escape'], .12)); }
    var backs = lineup('RB', 3);
    BACK_SHARE.forEach(function (base, n) {
      var i = backs[n];
      if (i === undefined) { runners.push(UNLISTED); carryWeights.push(base); return; }
      runners.push(i); carryWeights.push(base * (0.8 + 0.08 * quality(players[i])));
    });
    var unlisted = {carries: 0, yards: 0, td: 0};
    if (runners.length) {
      var carries = share(own.carries, carryWeights);
      var gain = runners.map(function (i, n) {
        var perCarry = i === qb ? between(r, 0.4, 1.0) * (1 + 0.9 * legs) :
          between(r, 0.8, 1.25) * (0.85 + 0.06 * (i === UNLISTED ? 2.5 : quality(players[i])));
        return carries[n] * perCarry * (i === UNLISTED ? 1 :
          gemScale(players[i], ['escape','stiff'], .09));
      });
      var rushYards = share(own.rushYards, gain);
      // Short-yardage keepers make the QB a goal-line threat.
      var rushTD = scatter(r, own.rushTD, runners.map(function (i, n) {
        return carries[n] ? carries[n] * (i === qb ? 1.2 : 1) : 0;
      }));
      runners.forEach(function (i, n) {
        var line = i === UNLISTED ? null : lines[i];
        if (!line) { unlisted.carries += carries[n]; unlisted.yards += rushYards[n]; unlisted.td += rushTD[n]; return; }
        line.rush_attempts += carries[n]; line.rush_yards += rushYards[n];
        line.rush_touchdowns += rushTD[n];
      });
      // Lost fumbles go to whoever had the ball most.
      var touches = players.map(function (p, i) { return lines[i].rush_attempts + lines[i].complete * (p.role === 'QB' ? 0 : 1) + (i === qb ? 4 : 0); });
      scatter(r, own.fumbles, touches).forEach(function (n, i) { lines[i].fumbles += n; });
    }

    // Defense mirrors the other team's offense.
    var defenders = [];
    ['DL', 'OLB', 'LB', 'MLB', 'DB', 'S'].forEach(function (role) {
      group(role, ['active']).forEach(function (i) { defenders.push(i); });
    });
    if (defenders.length) {
      var q = defenders.map(function (i) { return 0.8 + 0.1 * quality(players[i]); });
      var tackles = Math.max(0, opp.carries - opp.rushTD + opp.completions - opp.passTD + opp.sacks +
        Math.round(between(r, 2, 6)));
      scatter(r, tackles, defenders.map(function (i, n) { return TACKLE_WEIGHT[players[i].role] * q[n] * gemScale(players[i], ['edge','finish','angle'], .08); }))
        .forEach(function (n, k) { lines[defenders[k]].tackles += n; });
      scatter(r, opp.sacks, defenders.map(function (i, n) { return SACK_WEIGHT[players[i].role] * q[n] * gemScale(players[i], ['shed'], .10); }))
        .forEach(function (n, k) { lines[defenders[k]].sacks += n; });
      scatter(r, opp.ints, defenders.map(function (i, n) { return INT_WEIGHT[players[i].role] * q[n] * gemScale(players[i], ['break'], .10); }))
        .forEach(function (n, k) { lines[defenders[k]].int += n; });
      scatter(r, opp.fumbles, defenders.map(function (i, n) { return TACKLE_WEIGHT[players[i].role] * q[n]; }))
        .forEach(function (n, k) { lines[defenders[k]].fumbles += n; });
    }

    // Specialists.
    var kicker = lineup('K', 1)[0];
    if (kicker !== undefined) {
      var k = lines[kicker];
      k.attempts += own.fgAttempts; k.complete += own.fgMade;
      k.attempts_XP += own.xpAttempts; k.complete_XP += own.xpMade;
    }
    var punter = lineup('P', 1)[0];
    var punts = 0;
    if (punter !== undefined && punter !== kicker) punts = own.punts;
    return {lines: lines, kicker: kicker, punter: punter, punts: punts, passer: qb, unlisted: unlisted};
  }

  // A player "played" if he was in the lineup or put up any number.
  function played(player, line) {
    if (player.status === 'active') return true;
    for (var i = 0; i < KEYS.length; i++) if (line[KEYS[i]]) return true;
    return false;
  }

  root.RBC27BoxScore = {KEYS: KEYS, rng: rng, hash: hash, gameSeed: gameSeed, sideRng: sideRng,
    scoring: scoring, offense: offense, style: style, game: game, rest: rest, split: split, played: played};
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null));
