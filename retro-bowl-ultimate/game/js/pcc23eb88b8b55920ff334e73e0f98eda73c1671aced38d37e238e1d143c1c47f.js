/*
 * RBC27 career life: the plain rules of a college QB's life off the field.
 * No game access here (node tests and the season sim load this file as is);
 * career-week.js reads the game, calls these and writes the results back.
 *
 * Life stats, next to the engine's own meters (coach, team, fans, condition):
 *   focus    0-100  how locked in you are. Below 60 every throw you make has
 *                   a little extra misthrow chance (crMisthrowPerFocus per
 *                   point, career-matchday.js). Drifts back to crFocusBase.
 *   gpa      0-4    grades. Checked at midterms (week 6) and finals (week 12):
 *                   under crGradeSuspend you sit the next game (suspended:
 *                   the engine sims it, the native benched path).
 *   clout    0-100  how famous you are. Good games and big moments raise it,
 *                   it fades slowly. NIL offers follow clout.
 *   money    $      NIL earnings banked.
 *   romance  {status single|dating, name, harmony 0-100}. Dating at high
 *                   harmony steadies focus; drama costs focus and condition.
 *   hurt     0+     weeks you have been playing through an injury: extra
 *                   misthrows and a bigger injury chance until it heals.
 *   suspended 0+    games you must sit.
 *   deals    NIL deals: {brand, pay (per week), weeks left, energy (per week)}
 *   flags    {name: week index} memory for events that come back later
 *
 * Effects (from event choices) are a plain object; the life stats change
 * here and the native ones come back as `native` for the bridge to apply:
 *   coach, team, fans, energy, xp   native meters (deltas)
 *   focus, gpa, clout, money, harmony, hurt, suspend   life stats (deltas)
 *   romance: 'start' | 'end', flag: 'name', unflag: 'name', deal: {...}
 */
(function (root) {
  'use strict';

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function num(v, d) { v = Number(v); return Number.isFinite(v) ? v : d; }
  function round1(v) { return Math.round(v * 10) / 10; }
  function round2(v) { return Math.round(v * 100) / 100; }

  function normalize(s, k) {
    s.v = 1;
    s.focus = clamp(num(s.focus, k.crFocusBase), 0, 100);
    s.gpa = clamp(num(s.gpa, k.crGradeStart), 0, 4);
    s.clout = clamp(num(s.clout, 5), 0, 100);
    s.money = Math.max(0, Math.round(num(s.money, 0)));
    s.hurt = Math.max(0, num(s.hurt, 0));
    s.suspended = Math.max(0, num(s.suspended, 0));
    s.romance = s.romance && typeof s.romance === 'object' ? s.romance : {status: 'single', name: '', harmony: 50};
    s.romance.harmony = clamp(num(s.romance.harmony, 50), 0, 100);
    s.deals = Array.isArray(s.deals) ? s.deals : [];
    s.flags = s.flags && typeof s.flags === 'object' ? s.flags : {};
    s.seen = s.seen && typeof s.seen === 'object' ? s.seen : {};
    s.seasons = Array.isArray(s.seasons) ? s.seasons : [];
    s.season = s.season && typeof s.season === 'object' ? s.season : newSeason(0);
    s.schools = Array.isArray(s.schools) ? s.schools : [];
    s.transfers = Math.max(0, num(s.transfers, 0));
    s.feed = Array.isArray(s.feed) ? s.feed : [];
    return s;
  }
  function newSeason(year) { return {year:year,g:0,w:0,yds:0,td:0,int:0,rush:0,rec:0,targets:0,tackles:0,sacks:0,fumbles:0,returnYds:0,returnTd:0,rating:0,benched:0}; }
  // A running week number across years (flags remember "when").
  function weekIndex(ctx) { return num(ctx.year, 1) * 100 + num(ctx.week, 0); }

  // ---- Effects -----------------------------------------------------------
  function apply(s, k, fx, ctx) {
    var out = {native: {}, notes: []};
    if (!fx) return out;
    ['coach', 'team', 'fans', 'energy', 'xp'].forEach(function (key) {
      if (fx[key]) out.native[key] = (out.native[key] || 0) + num(fx[key], 0);
    });
    if (fx.focus) s.focus = clamp(s.focus + fx.focus, 0, 100);
    if (fx.gpa) s.gpa = clamp(round2(s.gpa + fx.gpa * (fx.gpa < 0 ? k.crClassCost / 0.25 : 1)), 0, 4);
    if (fx.clout) s.clout = clamp(s.clout + fx.clout, 0, 100);
    if (fx.money) s.money = Math.max(0, s.money + Math.round(fx.money * (fx.money > 0 ? k.crNilPayScale : 1)));
    if (fx.harmony && s.romance.status === 'dating') s.romance.harmony = clamp(s.romance.harmony + fx.harmony, 0, 100);
    if (fx.hurt) s.hurt = Math.max(0, s.hurt + fx.hurt);
    if (fx.suspend) s.suspended = Math.max(0, s.suspended + fx.suspend);
    if (fx.romance === 'start' && s.romance.status !== 'dating') {
      s.romance = {status: 'dating', name: (ctx && ctx.name) || s.romance.name || 'Jordan', harmony: 60, since: weekIndex(ctx || {})};
    } else if (fx.romance === 'end' && s.romance.status === 'dating') {
      s.romance = {status: 'single', name: '', harmony: 50, ex: s.romance.name};
      s.focus = clamp(s.focus - 10, 0, 100);
    }
    if (fx.flag) s.flags[fx.flag] = weekIndex(ctx || {});
    if (fx.unflag) delete s.flags[fx.unflag];
    if (fx.deal && typeof fx.deal === 'object') s.deals.push({brand: fx.deal.brand, pay: Math.round(fx.deal.pay * k.crNilPayScale), weeks: fx.deal.weeks, energy: fx.deal.energy});
    return out;
  }
  // The engine's coach meter drives benching (under 15 = benched). Life
  // events alone never push it under crCoachFloor: only your play can.
  function coachAfter(current, delta, k) {
    var next = current + delta;
    if (delta < 0 && next < k.crCoachFloor) next = Math.min(current, k.crCoachFloor);
    return clamp(Math.round(next), 0, 100);
  }

  // ---- The week ------------------------------------------------------------
  // Runs once per week rollover. ctx: {year, week, lastRegular, played,
  // condition}. Returns {native: {energy}, news: [{key, vars}]}.
  var GRADE_WEEKS = [6, 12];
  function week(s, k, ctx) {
    var out = {native: {energy: 0}, news: []};
    // NIL: pay day, promo appearances, deals running out.
    var keep = [];
    s.deals.forEach(function (d) {
      s.money += d.pay;
      out.native.energy -= num(d.energy, k.crNilEnergy);
      d.weeks -= 1;
      if (d.weeks > 0) keep.push(d); else out.news.push({key: 'nilEnds', vars: {brand: d.brand}});
    });
    s.deals = keep;
    // Focus drifts home. A steady relationship lifts the resting level a bit,
    // a rocky one drags it down.
    var home = k.crFocusBase;
    if (s.romance.status === 'dating') home += (s.romance.harmony - 50) / 5;
    if (s.deals.length > 2) home -= 5 * (s.deals.length - 2); // too many obligations
    s.focus = clamp(round1(s.focus + (home - s.focus) * k.crFocusDrift), 0, 100);
    // Grades drift toward a B unless something pushes them.
    s.gpa = clamp(round2(s.gpa + (3 - s.gpa) * k.crGradeDrift * (s.gpa < 3 ? 0.5 : 1)), 0, 4);
    // The phone uses events and choices for harmony. Retain the original
    // weekly rule only for saves that still use the older life menu.
    if (!s.journey?.social && s.romance.status === 'dating') s.romance.harmony = clamp(s.romance.harmony - 2, 0, 100);
    if (s.romance.status === 'dating' && s.romance.harmony <= 10) {
      out.news.push({key: 'breakup', vars: {name: s.romance.name}});
      apply(s, k, {romance: 'end'}, ctx);
    }
    // Clout fades between big moments.
    s.clout = clamp(round1(s.clout - 0.5), 0, 100);
    // Injuries heal; suspensions are served when a game is played without you.
    if (s.hurt > 0) s.hurt = Math.max(0, s.hurt - 1);
    if (s.suspended > 0 && ctx.played) s.suspended -= 1;
    // Grade checks.
    if (GRADE_WEEKS.indexOf(num(ctx.week, 0)) >= 0) {
      if (s.gpa < k.crGradeSuspend) { s.suspended += 1; out.news.push({key: 'suspended', vars: {gpa: s.gpa.toFixed(1)}}); }
      else out.news.push({key: s.gpa >= 3.5 ? 'deansList' : 'gradesOk', vars: {gpa: s.gpa.toFixed(1)}});
    }
    return out;
  }

  // After a game you played. g: {rating, win, yds, td, int, rush, rival}.
  function game(s, k, g) {
    var season = s.season;
    season.g += 1; if (g.win) season.w += 1;
    var pos = g.position || s.position || 'QB', rushYds = num(g.rushYds, num(g.rush, 0)), rushTd = num(g.rushTd, 0);
    // A running back's headline yards and TDs are from scrimmage: carries
    // plus catches. A quarterback's stay passing.
    var back = pos === 'RB';
    season.yds += num(g.yds, 0) + (back ? rushYds : 0); season.td += num(g.td, 0) + (back ? rushTd : 0);
    season.int += num(g.int, 0); season.rush += rushYds;
    season.rushYds = num(season.rushYds, 0) + rushYds; season.rushTd = num(season.rushTd, 0) + rushTd;
    season.carries = num(season.carries, 0) + num(g.carries, 0);
    if (back) season.recYds = num(season.recYds, 0) + num(g.yds, 0);
    ['rec','targets','yac','tackles','sacks','fumbles','returnYds','returnTd','pbu','tdAllowed','comp','att'].forEach(function(k){season[k]=num(season[k],0)+num(g[k],0);});
    season.compPct=season.att?100*season.comp/season.att:0;
    season.position=g.position||s.position||'QB';
    season.rating += num(g.rating, 0);
    // Clout: a good game is news, a great one goes viral. Wins count double
    // in rivalry week.
    var gain = clamp(num(g.rating, 0) - 3, -4, 10) * (g.rival ? 1.5 : 1) + (g.win ? 1 : -1);
    s.clout = clamp(round1(s.clout + gain), 0, 100);
    // Bad games rattle you, good ones settle you.
    s.focus = clamp(round1(s.focus + clamp(num(g.rating, 0) - 4, -8, 6)), 0, 100);
    if (s.romance.status === 'dating') s.romance.harmony = clamp(s.romance.harmony + (g.win ? 2 : -1), 0, 100);
    return gain;
  }
  function benchedWeek(s) { s.season.benched += 1; }

  // ---- On the field ----------------------------------------------------------
  function misthrowChance(s, k) {
    var c = Math.max(0, 60 - s.focus) * k.crMisthrowPerFocus;
    if (s.hurt > 0) c += 0.04;
    return clamp(c, 0, 0.35);
  }
  function injuryChance(s, k, condition) {
    var tired = 1 - clamp(num(condition, 100), 0, 100) / 100;
    var c = k.crInjuryBase + k.crInjuryTired * tired;
    if (s.hurt > 0) c *= k.crInjuryPlayThrough;
    return clamp(c, 0, 0.5);
  }

  // ---- NIL -------------------------------------------------------------------
  // An offer is a deal sized by clout and your school's stage. brands: the
  // writers' list in career-events.js ({name, tier 1-3, pitch}).
  function nilOffer(s, k, brands, rnd) {
    rnd = rnd || Math.random;
    if (s.clout < k.crNilOfferClout * 0.6) return null;
    var tier = s.clout >= 80 ? 3 : s.clout >= 55 ? 2 : 1;
    var pool = brands.filter(function (b) { return b.tier <= tier && !s.deals.some(function (d) { return d.brand === b.name; }); });
    if (!pool.length) return null;
    var b = pool[Math.floor(rnd() * pool.length)];
    var base = [0, 150, 600, 2500][b.tier];
    var pay = Math.round(base * (0.6 + s.clout / 100) * (0.8 + rnd() * 0.4) / 10) * 10;
    return {brand: b.name, pitch: b.pitch, tier: b.tier, pay: pay, weeks: 3 + Math.floor(rnd() * 4), energy: k.crNilEnergy + 2 * (b.tier - 1)};
  }

  // ---- Life page actions (one a week) ----------------------------------------------
  // id: 'date' (date night, or ask someone out when single) | 'study'.
  // Returns {native, text} or null if this week's life action is used. key = year:week.
  function lifeAct(s, k, id, key, ctx, rnd) {
    rnd = rnd || Math.random;
    if (s.lifeAct && s.lifeAct.key === key) return null;
    var out = {native: {}, text: ''};
    if (id === 'study') {
      s.gpa = clamp(s.gpa + k.crStudyGpa, 0, 4);
      out.native.energy = -k.crStudyEnergy;
      out.text = 'Library night. GPA +' + k.crStudyGpa.toFixed(2) + '.';
    } else if (id === 'date') {
      out.native.energy = -k.crDateEnergy;
      if (s.romance.status === 'dating') {
        s.romance.harmony = clamp(s.romance.harmony + k.crDateHarmony, 0, 100);
        s.focus = clamp(s.focus + 2, 0, 100);
        out.text = 'Date night with ' + s.romance.name + '. Things are good.';
      } else if (rnd() < k.crAskOutChance + s.clout / 400) {
        apply(s, k, {romance: 'start'}, ctx);
        out.text = 'You asked ' + s.romance.name + ' out. They said yes.';
      } else {
        s.focus = clamp(s.focus - 3, 0, 100);
        out.text = 'You asked someone out. They "have a lot going on right now."';
      }
    } else return null;
    s.lifeAct = {key: key, id: id};
    return out;
  }
  function lifeActUsed(s, key) { return !!(s.lifeAct && s.lifeAct.key === key); }

  // ---- Events -----------------------------------------------------------------
  // when: {year:[lo,hi], week:[lo,hi], single, dating, minClout, maxClout,
  // maxGpa, minGpa, minFocus, maxFocus, hurt, flag, noFlag, minCoach, maxCoach,
  // deals, noDeals, once, chance}
  function eligible(ev, s, ctx, k) {
    var w = ev.when || {};
    var in2 = function (r, v) { return !r || (v >= r[0] && v <= r[1]); };
    if (!in2(w.year, ctx.year) || !in2(w.week, ctx.week)) return false;
    if (w.single && s.romance.status === 'dating') return false;
    if (w.dating && s.romance.status !== 'dating') return false;
    if (w.minClout != null && s.clout < w.minClout) return false;
    if (w.maxClout != null && s.clout > w.maxClout) return false;
    if (w.maxGpa != null && s.gpa > w.maxGpa) return false;
    if (w.minGpa != null && s.gpa < w.minGpa) return false;
    if (w.minFocus != null && s.focus < w.minFocus) return false;
    if (w.maxFocus != null && s.focus > w.maxFocus) return false;
    if (w.minCoach != null && num(ctx.coach, 50) < w.minCoach) return false;
    if (w.maxCoach != null && num(ctx.coach, 50) > w.maxCoach) return false;
    if (w.hurt && !(s.hurt > 0)) return false;
    if (w.flag && s.flags[w.flag] == null) return false;
    if (w.noFlag && s.flags[w.noFlag] != null) return false;
    if (w.deals && !s.deals.length) return false;
    if (w.noDeals && s.deals.length) return false;
    if (w.rival && !ctx.rival) return false;
    if (w.starter && !ctx.starter) return false;
    if (w.romanceWeek && ctx.year === 1 && ctx.week < k.crRomanceWeek) return false;
    var seen = s.seen[ev.id];
    if (w.once && seen) return false;
    // Don't repeat an event within 4 weeks.
    if (seen && weekIndex(ctx) - seen < 4 + (ev.cooldown || 0)) return false;
    return true;
  }
  function pick(events, s, ctx, k, rnd) {
    rnd = rnd || Math.random;
    var pool = events.filter(function (ev) { return eligible(ev, s, ctx, k) && (ev.when && ev.when.chance != null ? rnd() < ev.when.chance : true); });
    var total = pool.reduce(function (t, ev) { return t + (ev.weight || 1); }, 0);
    if (!total) return null;
    var r = rnd() * total;
    for (var i = 0; i < pool.length; i++) { r -= pool[i].weight || 1; if (r <= 0) return pool[i]; }
    return pool[pool.length - 1];
  }
  function seen(s, ev, ctx) { s.seen[ev.id] = weekIndex(ctx); }

  // ---- Season end ----------------------------------------------------------------
  function closeSeason(s, ctx) {
    var season = s.season;
    season.year = num(ctx.year, season.year);
    season.school = ctx.school;
    if (season.g || season.benched) s.seasons.push(season);
    s.season = newSeason(num(ctx.year, 0) + 1);
    return season;
  }
  // Pro draft projection, 1-7 or 0 = undrafted. ctx: {skills (avg 1-10),
  // teamStars 0-5}. Career body of work: average game rating, touchdowns,
  // and clout (the "buzz" scouts can't ignore).
  function draftRound(s, ctx) {
    var games = 0, rating = 0, td = 0;
    s.seasons.concat([s.season]).forEach(function (x) { games += x.g; rating += x.rating; td += x.td; });
    // A few games say little: the average leans toward an ordinary game (5)
    // until there are enough of them, so one big day isn't a first-round grade.
    var avg = games ? (rating + 5 * 4) / (games + 4) : 0;
    var score = num(ctx.skills, 3) * 1.2 + avg * 0.9 + Math.min(td, 120) / 20 + s.clout / 25 + num(ctx.teamStars, 2) * 0.4;
    // score ~ 6 (career backup) .. 22+ (generational)
    if (score >= 20) return 1;
    if (score >= 17.5) return 2;
    if (score >= 15.5) return 3;
    if (score >= 14) return 4;
    if (score >= 12.5) return 5;
    if (score >= 11) return 6;
    if (score >= 9.5) return 7;
    return 0;
  }
  // Transfer portal: open after a season when the coach has soured on you,
  // you were benched a lot, or you've outgrown the school.
  function portalReason(s, k, ctx) {
    if (s.transfers >= k.crTransferMax || num(ctx.eligibility, 0) <= 1) return null;
    if (ctx.force) return 'newcoach';
    if (num(ctx.coach, 50) <= k.crTransferTrust) return 'coach';
    var last = s.seasons[s.seasons.length - 1];
    if (last && last.benched >= 4) return 'benched';
    if (last && last.g >= 8 && last.rating / last.g >= 9 && num(ctx.teamStars, 3) < 2.5) return 'outgrown';
    return 'open';
  }

  var api = {normalize: normalize, apply: apply, coachAfter: coachAfter, week: week, game: game, benchedWeek: benchedWeek,
    misthrowChance: misthrowChance, injuryChance: injuryChance, nilOffer: nilOffer, lifeAct: lifeAct, lifeActUsed: lifeActUsed, eligible: eligible, pick: pick,
    seen: seen, closeSeason: closeSeason, draftRound: draftRound, portalReason: portalReason, weekIndex: weekIndex,
    GRADE_WEEKS: GRADE_WEEKS};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root && !root.RBC27CareerLife) root.RBC27CareerLife = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null));
