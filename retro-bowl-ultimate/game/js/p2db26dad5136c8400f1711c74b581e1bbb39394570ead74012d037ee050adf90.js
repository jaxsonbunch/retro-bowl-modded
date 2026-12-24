/* Coach career ranks, achievements and Office UI. Gameplay, recruiting, XP,
 * staff hiring and AD reviews apply their own modifiers in their owners.
 * Seams for the other side of the game (Coach mode's NFL,
 * dynasty/pro-development.js): 'coachDevelopment.text' (the page's words
 * for a path) and 'coachDevelopment.unlocked' (a path unlocked by NFL
 * results), 'coachDevelopment.purchased' (sync the NFL wallet and owner
 * review). Nobody answering = the college page. */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27CoachDevelopment) return;
  var R = root.RBC27, ID = 'coachDevelopment', KEY = 'rb_coach_development';
  var tuning = {rank1: 12, rank2: 22, rank3: 24, rank4: 32, rank5: 44,
    hoursShare: .10, visit: 4, visitPriority: 6, visitAll: 4, xpFirst: 0.10, xpSecond: 0.15, offseasonXp: 30,
    morale: 1, moraleAdvanced: 2, moraleWin: 1, meetings: 2, retention: 0.08, retentionAdvanced: 0.14, readFrames: 2,
    coverReach: 1, runBlock: .08, passBlock: .08, finish: .06, staffBonus: 1, poachCut: .5, renewal: 3,
    security: 3, jobOdds: .05, interestGain: .05, recruitPrestige: 5};
  R.knobs('New features (test)', [{key: ID, label: 'Coach Development: rank up your dynasty coach in the Office', toggle: true, on: true}]);
  R.feature({id: ID, area: 'dynasty', name: 'Coach Development', default: true, online: 'off', tuning: tuning});
  var paths = [
    {id: 'recruiter', name: 'Recruiter', start: true, unlock: 'Sign 3 players at positions of need.', ranks: [
      ['More Time', 'Get 10% more freshman recruiting hours each season.'],
      ['Need-Based Visits', 'Visits for a starter vacancy gain 4 extra base interest.'],
      ['Priority Prospect', 'Add 6 base interest to one chosen prospect’s visit.'],
      ['Extra Invitation', 'Book one extra visitor for every home game.'],
      ['Recruiting Pull', 'Every home visit gains 4 extra base interest.']]},
    {id: 'developer', name: 'Developer', start: true, unlock: 'Raise 3 of your signees to level 3.', ranks: [
      ['Focus Players', 'Choose two young players for +10% match XP when they play.'],
      ['Faster Growth', 'Raise the XP bonus to +15%.'],
      ['Offseason Plan', 'In Week 1, award 30 XP to one returning player.'],
      ['Breakthrough', 'Your Week 1 trainee can gain one potential point if young and played four games last year.'],
      ['Build Depth', 'Choose a second trainee for 15 XP and a chance at the same potential point.']]},
    {id: 'culture', name: 'Culture Builder', start: true, unlock: 'Keep 3 players who were at risk of leaving.', ranks: [
      ['Steady the Team', 'Players who played lose 1 less morale after a loss and gain 1 more after a win.'],
      ['Team Meetings', 'Lift the morale of struggling players before two games per season.'],
      ['Earned Trust', 'Players playing enough snaps are less likely to leave over their role.'],
      ['Bounce Back', 'Players who played lose up to 2 less morale after a loss.'],
      ['Keep the Core', 'A fulfilled role earns a larger reduction in transfer risk.']]},
    {id: 'tactician', name: 'Tactician', start: true, unlock: 'Win 3 games against ranked opponents.', ranks: [
      ['Read the Run', 'Linebackers react to handoffs two frames sooner.'],
      ['Blanket Coverage', 'Your cornerbacks reach passes from a little farther away.'],
      ['Hold the Line', 'Your offensive line holds run blocks 8% longer.'],
      ['Clean Pocket', 'Your offensive line holds pass blocks 8% longer.'],
      ['Finish the Play', 'Linebackers apply 6% more contact pressure to the ball carrier.']]},
    {id: 'program', name: 'Program Builder', unlock: 'Win a conference title.', ranks: [
      ['Wider Search', 'Add a coordinator candidate, and refresh it once each season.'],
      ['Trait Search', 'Search for a Scout or Positive coordinator in the extra slot.'],
      ['Top Candidates', 'Searched candidates are rated one point higher.'],
      ['Keep Your Staff', 'Rivals are half as likely to interview your coordinators. Each renewal costs up to 3 CC less.'],
      ['Build Your Staff', 'Search for an extra candidate on both sides of the ball.']]},
    {id: 'champion', name: 'Championship Pedigree', unlock: 'Win a national title.', ranks: [
      ['AD Confidence', 'At any school, absorb up to 3 points of review loss after a down year.'],
      ['Proven Winner', 'Add 5 points to your chance on every head coaching application.'],
      ['National Recognition', 'Your recruiting hours earn 5% more interest.'],
      ['Established Legacy', 'A first-year rebuild lowers its win, postseason and conference goals one step.'],
      ['Legendary Coach', 'Recruits see your school as 5 prestige higher. Applications gain another 5 points.']]}
  ];
  var liveRanks = {recruiter: 5, developer: 5, culture: 5, tactician: 5, program: 5, champion: 5};
  var state, awaitingSetup = false;
  function reset() {
    state = {prior: null, starter: '', ranks: {}, progress: {signings: 0, developed: [], retained: [], ranked: 0},
      conference: false, titles: {}, season: {}};
  }
  reset();
  function write(io) { io.string(KEY, JSON.stringify(state)); }
  R.saveFields.add(ID, {
    fresh: function () { dismiss(); reset(); awaitingSetup = true; }, save: write, load: function (io) {
      dismiss(); reset(); awaitingSetup = false;
      try {
        var saved = JSON.parse(io.string(KEY, '') || '{}');
        if (saved && typeof saved === 'object') {
          var progress = state.progress;
          Object.assign(state, saved);
          state.progress = Object.assign(progress, saved.progress);
          ['developed', 'retained'].forEach(function (key) {
            if (!Array.isArray(state.progress[key])) state.progress[key] = [];
          });
          ['titles', 'season', 'ranks'].forEach(function (key) {
            if (!state[key] || typeof state[key] !== 'object' || Array.isArray(state[key])) state[key] = {};
          });
          if (!Array.isArray(state.season.focus)) state.season.focus = [];
          state.season.meetings = Number(state.season.meetings) || 0;
          if (state.starter && !paths.some(function (p) { return p.start && p.id === state.starter; })) state.starter = '';
        }
      }
      catch (_) { reset(); }
    }
  });
  function active(m) { return !!(m && m.gmlco_mode && !m.gmlqb_mode && !m.rbHS &&
    !(root.global && root.global.gmlexhibition) && R.on(ID) && !R.online() &&
    !(root.RBC27FranchiseMatch?.active?.() && !root.RBC27FranchiseMatch.coachMode?.())); }
  function rank(m, id) { return active(m) ? Math.min(5, Math.max(0, Math.floor(Number(state.ranks[id]) || 0))) : 0; }
  // A parked school still runs its college calendar behind the NFL. It
  // cannot spend your abilities or earn your college achievements.
  function college(m) { return active(m) && root.RBC27CoachMode?.side?.() !== 'nfl'; }
  function collegeRank(m, id) { return college(m) ? rank(m, id) : 0; }
  function coordinator(m) { return root.RBC27CoordinatorStart && root.RBC27CoordinatorStart.role(m); }
  function canTrain(m, player) {
    var c = root.RBC27CoordinatorStart;
    return !c || !c.canTrain || c.canTrain(m, player);
  }
  function year(m) { return Number(m.gmlyear) || 1; }
  function team(m) { return String(m.gmlmyteam_id); }
  function log(m) {
    var key = year(m) + ':' + team(m);
    if (state.season.key !== key) {
      state.prior = state.season;
      state.season = {key: key, focus: [], meetings: 0, lastMeeting: -1};
    }
    return state.season;
  }
  function get(p, k) { return root.ds_map_find_value(p, k); }
  function set(p, k, v) { root.ds_map_set(p, k, v); }
  function ref(p) { return String(get(p, 'rb_dynasty_id') || ''); }
  function value(key) { return R.value(ID, key); }
  function save() {
    // A complete save keeps native credits and the purchase together.
    var m = R.master();
    if (typeof root.gml_Script_s_savegame === 'function') root.gml_Script_s_savegame(m, m);
  }
  // 'coachDevelopment.unlocked': another side of the game (Coach mode's
  // NFL, dynasty/pro-development.js) may unlock a path with its own
  // results. Nobody answering = college progress only.
  function unlocked(id) {
    if (state.ranks[id]) return true;
    var p = state.progress;
    return {recruiter: p.signings >= 3, developer: p.developed.length >= 3,
      culture: p.retained.length >= 3, tactician: p.ranked >= 3,
      program: state.conference, champion: Object.keys(state.titles).length > 0}[id] ||
      !!R.modifiers('coachDevelopment.unlocked').apply(false, {id: id});
  }
  // 'coachDevelopment.text': the page's words for a path ({name, unlock,
  // ranks: [[name, line] x5]}, any of them) where your ranks mean something
  // else (Coach mode's NFL side). The path, its id and prices stay the same.
  function text(p) {
    var t = R.modifiers('coachDevelopment.text').apply(null, {path: p.id, setup: !!setup});
    if (!t) return p;
    // other: the college-only buttons (focus players, meetings, searches) hide.
    return {id: p.id, start: p.start, other: true, name: t.name || p.name, unlock: t.unlock || p.unlock,
      ranks: Array.isArray(t.ranks) && t.ranks.length === 5 ? t.ranks : p.ranks};
  }
  function grantStarter(m, id) {
    if (!active(m) || state.starter || !paths.some(function (p) { return p.id === id && p.start; })) return false;
    state.starter = id; state.ranks[id] = Math.max(2, rank(m, id)); awaitingSetup = false;
    return true;
  }
  function choose(m, id) {
    if (!grantStarter(m, id)) return false;
    save(); return true;
  }
  function price(n) { return value('rank' + n); }
  function purchaseBlock(m, id, next) {
    if (!active(m) || !state.starter) return 'CHOOSE A STARTER PATH';
    if (!Object.prototype.hasOwnProperty.call(liveRanks, id) || !Number.isInteger(next) || next < 1) return 'PATH LOCKED';
    if (!unlocked(id)) return 'PATH LOCKED';
    if (next !== rank(m, id) + 1) return next <= rank(m, id) ? 'OWNED' : 'BUY THE PREVIOUS RANK';
    if (id === 'program' && college(m) && coordinator(m)) return 'HEAD COACH ONLY';
    if (next > liveRanks[id]) return 'FUTURE RANK';
    return Number(m.gmlcoach_credit) >= price(next) ? '' : 'NEED ' + price(next) + ' CC';
  }
  function buy(m, id, next) {
    if (purchaseBlock(m, id, next)) return false;
    m.gmlcoach_credit -= price(next);
    state.ranks[id] = next;
    R.modifiers('coachDevelopment.purchased').apply(null, {master: m, id: id, rank: next});
    save(); return true;
  }
  function roster(m) {
    var out = [];
    if (!m.gmlroster || !root.ds_exists(m.gmlroster, 2)) return out;
    for (var i = 0; i < root.ds_list_size(m.gmlroster); i++) {
      var p = root.ds_list_find_value(m.gmlroster, i);
      if (p && p !== -4 && root.ds_exists(p, 1)) out.push(p);
    }
    return out;
  }
  function name(p) {
    return String(get(p, 'fname') || '').slice(0, 1) + '. ' + String(get(p, 'lname') || 'PLAYER');
  }
  function focusChoices(m) {
    return roster(m).filter(function (p) {
      var age = Number(get(p, 'age'));
      return canTrain(m, p) && ref(p) && age >= 18 && age <= 19;
    }).map(function (p) { return {id: ref(p), name: name(p)}; });
  }
  function toggleFocus(m, id) {
    if (!rank(m, 'developer') || !focusChoices(m).some(function (p) { return p.id === id; })) return false;
    var list = log(m).focus, i = list.indexOf(id);
    if (i >= 0) {
      if (Number(m.gmlweek) !== 1) return false;
      list.splice(i, 1);
    }
    else if (list.length < 2) list.push(id);
    else return false;
    save(); return true;
  }
  function offseasonChoices(m) {
    return roster(m).filter(function (p) {
      return canTrain(m, p) && ref(p) && (Number(get(p, 'signed_year')) || 0) < year(m) && Number(get(p, 'condition')) > 0;
    }).map(function (p) {
      var bar = rank(m, 'developer') >= 4 && breakthrough(m, p);
      return {id:ref(p), name:name(p) + (bar ? ' +' + bar.slice(0,3).toUpperCase() + ' CAP' : '')};
    });
  }
  function breakthrough(m, p) {
    log(m);
    if (Number(get(p, 'age')) > 21 || !state.prior ||
        state.prior.key !== (year(m) - 1) + ':' + team(m) ||
        !(state.prior.playedFour || []).includes(ref(p))) return '';
    var bars = ['strength', 'speed', 'skill', 'stamina'];
    var best = '';
    bars.forEach(function (bar) {
      var cap = Number(get(p, 'max_' + bar));
      if (cap > 0 && cap < 10 && (!best || cap > Number(get(p, 'max_' + best)))) best = bar;
    });
    return best;
  }
  function offseasonFocus(m, id) {
    var r = rank(m, 'developer'), s = log(m), used = s.offseason || [];
    if (r < 3 || Number(m.gmlweek) !== 1 || used.length >= (r === 5 ? 2 : 1) || used.indexOf(id) >= 0 ||
        !offseasonChoices(m).some(function (p) { return p.id === id; })) return false;
    var p = roster(m).find(function (p) { return ref(p) === id; });
    var points = value('offseasonXp') * (used.length ? 0.5 : 1);
    if (!R.modifiers('development.offseasonXp').apply(false,{master: m, player: p, xp: points})) return false;
    var cap = r >= 4 && breakthrough(m, p);
    if (cap) set(p, 'max_' + cap, Number(get(p, 'max_' + cap)) + 1);
    used.push(id); s.offseason = used;
    save(); return true;
  }
  function meeting(m) {
    if (rank(m, 'culture') < 2 || !root.RBC27Recruiting) return false;
    var s = log(m), week = Number(m.gmlweek);
    if (s.meetings >= value('meetings') || s.lastMeeting === week || week < 1 ||
        week > Number(m.gmllast_week_regular)) return false;
    var game = root.RBC27Recruiting.gameOf(m, week);
    if (!game || !game.scheduled || game.played) return false;
    var players = roster(m).filter(function (p) { return canTrain(m, p) && Number(get(p, 'attitude')) < 65 && Number(get(p, 'condition')) > 0; });
    if (!players.length) return false;
    players.forEach(function (p) { set(p, 'attitude', Math.min(65, Number(get(p, 'attitude')) + 5)); });
    s.meetings++; s.lastMeeting = week;
    save(); return true;
  }
  function recruitChoices(m) {
    var bridge = root.RBC27Recruiting, pool = bridge && bridge.pool();
    if (!pool || pool.stage !== 'season' || pool.user.uid !== Number(m.gmlmyteam_id)) return [];
    var needs = bridge.needs(m);
    return pool.prospects.filter(function (p) {
      return p.kind !== 'T' && p.board && p.status === 0 && !p.visit &&
        !root.RBC27RecruitCore.isOut(p, pool.user.uid) && needs.some(function (n) { return n.pos === p.pos && n.start > 0; });
    });
  }
  function prioritize(m, id) {
    var r = rank(m, 'recruiter'), s = log(m);
    if (r < 3 || !recruitChoices(m).some(function (p) { return p.id === id; })) return false;
    if (s.priority) return false;
    s.priority = id; save(); return true;
  }
  R.modifiers('recruiting.seasonBudget').add(ID, function (base, ctx) {
    if (collegeRank(ctx.master, 'recruiter') && ctx.seasonWeeks > 0) return Math.round(base * (1 + value('hoursShare')));
  });
  R.modifiers('recruiting.coachVisit').add(ID, function (base, ctx) {
    var r = collegeRank(ctx.master, 'recruiter');
    if (r < 2 || ctx.prospect.kind === 'T') return;
    var priority = r >= 3 && log(ctx.master).priority === ctx.prospect.id;
    return base + (ctx.need ? value('visit') : 0) + (priority ? value('visitPriority') : 0) +
      (r >= 5 ? value('visitAll') : 0);
  });
  R.modifiers('recruiting.visitLimit').add(ID, function (limit, ctx) {
    if (collegeRank(ctx.master, 'recruiter') >= 4) return limit + 1;
  });
  R.modifiers('recruiting.coachSigned').add(ID, function (_, ctx) {
    if (college(ctx.master)) state.progress.signings += ctx.filled;
  });
  R.modifiers('development.matchXp').add(ID, function (xp, ctx) {
    var r = collegeRank(ctx.master, 'developer'), key = ref(ctx.player);
    if (r && ctx.played && canTrain(ctx.master, ctx.player) && log(ctx.master).focus.indexOf(key) >= 0)
      return xp + Math.round(xp * value(r === 1 ? 'xpFirst' : 'xpSecond'));
  });
  function userSide(c, offense) {
    return c && (Number(c.gmlpossession) === Number(c.gmlhuman_team)) === offense && !R.bothHuman();
  }
  R.modifiers('run.readDelay').add(ID, function (delay, ctx) {
    if (rank(R.master(), 'tactician') && ctx.kind === 'rb' && !ctx.carrier.gmlqb_rushing &&
        Number(ctx.player.gmlposition) === 7 && userSide(ctx.cont, false))
      return Math.max(1, delay - value('readFrames'));
  });
  // Cornerbacks only: catching.js reads defensive reach for position 8.
  R.modifiers('catch.reach').add(ID, function (reach, ctx) {
    var p = ctx.player;
    if (rank(R.master(), 'tactician') >= 2 && p && !p.gmloffense && Number(p.gmlposition) === 8 &&
        userSide(ctx.cont, false))
      return reach + value('coverReach');
  });
  R.modifiers('blocking.resistance').add(ID, function (resistance, ctx) {
    var r = rank(R.master(), 'tactician');
    if (!userSide(ctx.cont, true)) return;
    if (ctx.run ? r >= 3 : r >= 4) return resistance * (1 + value(ctx.run ? 'runBlock' : 'passBlock'));
  });
  R.modifiers('tackle.strength').add(ID, function (strength, ctx) {
    var p = ctx.attacker, target = ctx.target;
    if (rank(R.master(), 'tactician') >= 5 && p && !p.gmloffense && Number(p.gmlposition) === 7 &&
        target && target.gmloffense && ctx.ball && ctx.ball.gmlholder == target.id && userSide(ctx.cont, false))
      return strength * (1 + value('finish'));
  });
  R.modifiers('morale.gameChange').add(ID, function (change, ctx) {
    var r = collegeRank(ctx.master, 'culture');
    if (r && ctx.playing && ctx.result < 0 && change < 0)
      return Math.min(0, change + value(r >= 4 ? 'moraleAdvanced' : 'morale'));
    if (r && ctx.playing && ctx.result > 0) return change + value('moraleWin');
  });
  R.modifiers('recruiting.portalChance').add(ID, function (chance, ctx) {
    var r = collegeRank(ctx.master, 'culture'), candidate = ctx.candidate;
    if (r >= 3 && candidate.user && candidate.fulfilledRole)
      return Math.max(0, chance - value(r >= 5 ? 'retentionAdvanced' : 'retention'));
  });
  R.modifiers('recruiting.portalResult').add(ID, function (_, ctx) {
    if (!college(ctx.master)) return;
    ctx.retained.forEach(function (key) {
      if (state.progress.retained.length < 3 && state.progress.retained.indexOf(key) < 0) state.progress.retained.push(key);
    });
  });
  R.modifiers('jobSecurity.seasonResult').add(ID, function (_, ctx) {
    if (!college(ctx.master)) return;
    if (ctx.conf >= 4) state.conference = true;
    if (ctx.post >= 7) state.titles[team(ctx.master)] = year(ctx.master);
  });
  R.modifiers('jobSecurity.missedSeasonCushion').add(ID, function (base, ctx) {
    var r = collegeRank(ctx.master, 'champion');
    if (r) return value('security');
  });
  R.modifiers('jobSecurity.rebuildPlan').add(ID, function (plan, ctx) {
    var r = collegeRank(ctx.master, 'champion');
    if (r < 4 || plan.why !== 'rebuild' || ctx.tenure !== 1) return;
    var goals = plan.goals.map(function (goal) { return Object.assign({}, goal); });
    var wins = goals.find(function (g) { return g.id === 'wins'; });
    var post = goals.find(function (g) { return g.id === 'post'; });
    var conf = goals.find(function (g) { return g.id === 'conf'; });
    var exp = plan.exp;
    if (wins && wins.n > 2) { wins.n--; exp = Math.max(0, exp - 1 / ctx.games); }
    if (post) post.n = ctx.level <= 1 && post.n === 3 ? 0 : post.n - 1;
    if (conf) conf.n = conf.n === 2 ? 0 : conf.n - 1;
    return Object.assign({}, plan, {exp:exp, post:post ? post.n : 0, conf:conf ? conf.n : 0,
      goals:goals.filter(function (g) { return (g.id !== 'post' && g.id !== 'conf') || g.n > 0; })});
  });
  R.modifiers('coachJobs.offerChance').add(ID, function (chance, ctx) {
    var r = rank(ctx.master, 'champion');
    if (r >= 2 && chance > 0) return Math.min(1, chance + value('jobOdds') * (r >= 5 ? 2 : 1));
  });
  // Recruiting math only: the school's real prestige is untouched.
  R.modifiers('recruiting.userInterestGain').add(ID, function (scale, ctx) {
    if (collegeRank(ctx.master, 'champion') >= 3) return scale * (1 + value('interestGain'));
  });
  R.modifiers('recruiting.userPrestige').add(ID, function (prestige, ctx) {
    if (collegeRank(ctx.master, 'champion') >= 5) return prestige + value('recruitPrestige');
  });
  R.week.listen(ID, {before: function (ctx) {
    var m = ctx.master;
    if (!college(m)) return;
    var game = root.RBC27Recruiting && root.RBC27Recruiting.gameOf(m, ctx.week);
    if (game && game.played && game.win && game.ranked) {
      var season = log(m), wins = season.rankedWins || (season.rankedWins = []);
      if (wins.indexOf(ctx.week) < 0) { wins.push(ctx.week); state.progress.ranked++; }
    }
    roster(m).forEach(function (p) {
      var id = ref(p), list = state.progress.developed;
      if (id && rank(m, 'developer') && Number(get(p, 'season_games')) >= 4) {
        var season = log(m), played = season.playedFour || (season.playedFour = []);
        if (!played.includes(id)) played.push(id);
      }
      if (list.length < 3 && id && Number(get(p, 'rb_pool_id')) > 0 && Number(get(p, 'xp_level')) >= 3 && list.indexOf(id) < 0) list.push(id);
    });
  }});

  var page, selected = 0, selectedRank = 1, detail = '', offset = 0, feedback = '';
  var setup = null, searchTrait = 9;
  // Pause after the coach details have been confirmed. The native Continue
  // script still creates the team and makes the first save.
  // career/career-start.js owns the Continue button; this holds it.
  R.modifiers('setup.holdContinue').add(ID, function (held, ctx) {
    var m = ctx && ctx.master;
    if (held || !active(m) || state.starter || !awaitingSetup) return held;
    setup = {master: m, resume: ctx.resume};
    selected = 0; selectedRank = 1; detail = ''; feedback = '';
    show(m);
    return true;
  });
  function dismiss() {
    setup = null;
    if (page) page.style.display = 'none';
  }
  function open() {
    var m = R.master();
    if (!active(m)) return false;
    // Existing saves can use honors the dynasty already recorded.
    if (college(m) && m.gmlhistory && root.ds_exists(m.gmlhistory, 2)) {
      for (var i = 0; i < root.ds_list_size(m.gmlhistory); i++) {
        var row = root.ds_list_find_value(m.gmlhistory, i);
        if (!row || row === -4 || !root.ds_exists(row, 1)) continue;
        if (Number(get(row, 'conf_champ_win')) > 0) state.conference = true;
        if (get(row, 'subdivision_champ') === 'win' && Number(get(row, 'uid')) >= 0)
          state.titles[String(get(row, 'uid'))] = Number(get(row, 'year')) || 1;
      }
    }
    selected = Math.max(0, paths.findIndex(function (p) { return p.id === state.starter; }));
    selectedRank = Math.min(5, rank(m, paths[selected].id) + 1);
    detail = ''; feedback = '';
    setup = null;
    show(m); return true;
  }
  function screenColour() {
    var c = Number(root.global && root.global.gmlc_background);
    if (!Number.isFinite(c) || c < 0) return '#0b3069';
    // GameMaker stores the least significant byte as red.
    return 'rgb(' + (c & 255) + ',' + ((c >> 8) & 255) + ',' + ((c >> 16) & 255) + ')';
  }
  function installStyle() {
    var style = root.document.createElement('style');
    style.textContent = [
      '#rbc-coach-development .rbc-cd-row{display:flex;align-items:center;justify-content:space-between;',
      'gap:calc(var(--rbc-gp)*4);color:#fff;font:inherit;font-size:calc(var(--rbc-gp)*7);text-align:left;',
      'padding:0 calc(var(--rbc-gp)*6);white-space:nowrap}',
      '#rbc-coach-development .rbc-cd-row[data-cd=path]{display:block;padding:0 calc(var(--rbc-gp)*6);text-align:left}',
      '#rbc-coach-development .rbc-cd-path-title,#rbc-coach-development .rbc-cd-path-meta{display:block}',
      '#rbc-coach-development .rbc-cd-path-meta{font-size:calc(var(--rbc-gp)*5);margin-top:calc(var(--rbc-gp)*3)}',
      '#rbc-coach-development .rbc-cd-row[data-cd=rank]{font-size:calc(var(--rbc-gp)*6.5)}',
      '#rbc-coach-development .rbc-cd-row[data-cd=rank]>span+span{font-size:calc(var(--rbc-gp)*6)}',
      '#rbc-coach-development .rbc-cd-progress{position:absolute;right:calc(var(--rbc-gp)*6);bottom:calc(var(--rbc-gp)*5);',
      'width:calc(var(--rbc-gp)*27);height:calc(var(--rbc-gp)*6);--rbc-ui-barfill:#f5d56c}',
      '#rbc-coach-development .rbc-cd-rule{background:#fff}'
    ].join('');
    root.document.head.appendChild(style);
  }
  function show(m) {
    if (!page) {
      installStyle();
      page = root.document.createElement('div'); page.className = 'rbc-ui-screen'; page.id = 'rbc-coach-development';
      page.style.zIndex = 99992;
      root.document.body.appendChild(page);
      page.addEventListener('click', click);
    }
    page.style.setProperty('--rbc-ui-fill', screenColour());
    page.style.display = 'flex'; draw(m);
  }
  function draw(m) {
    var UI = root.RBC27UI, at = UI.at, gp = UI.gp, esc = UI.esc, shown = paths.map(text), path = shown[selected], owned = rank(m, path.id);
    function button(label, action, arg, x, y, w, h, cls, disabled) {
      var attrs = {'data-cd': action, 'data-v': arg, style: at(x,y,w,h)};
      if (disabled) attrs.disabled = 'disabled';
      return UI.button('<span style="font-size:' + gp(label.length >= 21 ? 5.5 : 7) + '">' + esc(label) + '</span>',
        {cls: cls || '', attrs: attrs});
    }
    function line(x,y,w,label,cls,size) {
      return '<div class="' + (cls || '') + '" style="' + at(x,y,w) + ';line-height:1.5;font-size:' + gp(size || 7) + '">' + esc(label) + '</div>';
    }
    function frame(x,y,w,h,title) {
      return '<div class="rbc-ui-frame" style="' + at(x,y,w,h) + '"><div class="rbc-ui-ft"><span>' + esc(title) + '</span></div></div>';
    }
    var credits = Number(m.gmlcoach_credit) || 0;
    var choosing = !state.starter;
    var pathOpen = unlocked(path.id);
    var h = '<div class="rbc-ui-stage">' + UI.header(setup ? 'CHOOSE YOUR ARCHETYPE' : 'COACH DEVELOPMENT',
      {badges:false, coin:setup ? null : credits, right:setup ? null : 'YEAR ' + year(m)});
    h += frame(14,42,152,174,'ARCHETYPES') + frame(176,42,290,174,path.name.toUpperCase());

    // Archetypes and ranks are both pickers: kit buttons, grey face when selected.
    function row(markup, action, arg, x, y, w, height, current, label) {
      var attrs = {'data-cd':action, 'data-v':arg, 'aria-pressed':String(current), 'aria-label':label, style:at(x,y,w,height)};
      return UI.button(markup,{cls:'rbc-cd-row' + (current ? ' rbc-ui-sel' : ''),attrs:attrs});
    }
    shown.forEach(function (p,i) {
      if (setup && !p.start) return;
      var count = rank(m,p.id);
      var available = unlocked(p.id);
      var free = choosing && p.start;
      var status = free ? 'RANKS I-II FREE' : count ? 'RANK ' + count + ' OF 5' : available ? 'UNLOCKED' : 'LOCKED';
      var color = free ? 'rbc-ui-gold' : count || available ? 'rbc-ui-good' : 'rbc-ui-dim';
      var name = p.id === 'champion' ? 'CHAMP. PEDIGREE' : p.name.toUpperCase();
      var title = '<span class="rbc-cd-path-title">' + esc(name) + '</span>';
      var info = '<span class="rbc-cd-path-meta ' + color + '">' + status + '</span>';
      var progress = '<span class="rbc-ui-bar rbc-cd-progress" aria-hidden="true"><i style="width:' + count * 20 + '%"></i></span>';
      h += row(title + info + (count ? progress : ''),'path',i,20,49+i*27,140,24,i===selected,p.name + ', ' + status);
    });
    if (detail === 'focus' || detail === 'priority' || detail === 'offseason') {
      var choices = detail === 'focus' ? focusChoices(m) : detail === 'offseason' ? offseasonChoices(m) : recruitChoices(m);
      h += line(186,54,268,feedback || (detail === 'focus' ? 'CHOOSE TWO FOR THIS SEASON' : detail === 'offseason' ? 'SELECT A RETURNING PLAYER IN WEEK 1' : 'CHOOSE A RECRUIT ON YOUR BOARD'),'rbc-ui-gold',6);
      choices.slice(offset,offset+5).forEach(function (p,i) {
        var marked = detail === 'focus' ? log(m).focus.indexOf(p.id)>=0 : detail === 'offseason' ? (log(m).offseason || []).indexOf(p.id)>=0 : log(m).priority===p.id;
        h += button(String(p.name).toUpperCase().slice(0,27)+(marked?' *':''),'pick',p.id,
          186,72+i*22,269,20,marked?'rbc-ui-pick':'');
      });
      if (!choices.length) h += line(186,82,268,'NO ELIGIBLE PLAYERS','rbc-ui-dim');
      h += button('BACK','detail','',186,187,84,21);
      if (offset) h += button('PREV','list',-5,282,187,75,21);
      if (choices.length>offset+5) h += button('NEXT','list',5,374,187,81,21);
    } else {
      var numerals = ['I','II','III','IV','V'];
      path.ranks.forEach(function (entry, i) {
        var n = i + 1;
        var status = n <= owned ? 'OWNED' : choosing && path.start && n <= 2 ? 'FREE' :
          n > liveRanks[path.id] ? 'PREVIEW' : !pathOpen && !(choosing && path.start) ? 'LOCKED' : price(n) + ' CC';
        var color = n <= owned ? 'rbc-ui-good' : status === 'FREE' || (pathOpen && n === owned+1 && n <= liveRanks[path.id]) ? 'rbc-ui-gold' : 'rbc-ui-dim';
        h += row('<span>' + numerals[i] + ' ' + esc(entry[0].toUpperCase()) + '</span><span class="' + color + '">' + status + '</span>',
          'rank',n,186,50+i*21,269,18,n===selectedRank,entry[0] + ', Rank ' + numerals[i] + ', ' + status);
      });
      h += '<div class="rbc-cd-rule" style="' + at(186,162,269,1) + '"></div>';
      h += line(186,169,269,path.ranks[selectedRank-1][1], '',6);
      // One bottom line: what just happened, else what the path needs.
      if (feedback) h += line(186,198,269,feedback,'rbc-ui-gold',6);
      else if (!pathOpen && (!choosing || !path.start)) h += line(186,198,269,path.unlock,'rbc-ui-gold',6);
      else if (choosing && path.start) h += line(186,198,269,'THIS ARCHETYPE STARTS WITH RANKS I AND II','rbc-ui-gold',6);
      else if (selectedRank > liveRanks[path.id]) h += line(186,198,269,'PLANNED FOR A LATER PLAYTEST','rbc-ui-dim',6);
    }
    var action, label, disabled=false;
    var block = purchaseBlock(m,path.id,selectedRank);
    if (detail === 'confirm') {
      h += line(61,236,180,'SPEND '+price(selectedRank)+' CC?','rbc-ui-gold');
      h += button('CANCEL','detail','',248,227,82,30);
      action='buy'; label='CONFIRM';
    } else if (!state.starter) { action='choose'; label=path.start?'CHOOSE STARTER':'PATH LOCKED'; disabled=!path.start; }
    else { action='confirm'; label=block === 'NEED ' + price(selectedRank) + ' CC' ? (price(selectedRank) - credits) + ' CC SHORT' : block || 'UPGRADE '+price(selectedRank)+' CC'; disabled=!!block || !!detail; }
    h += UI.icon('back',{label:'Back',attrs:{'data-cd':'close',style:at(15,228,33,30)}});
    if (!detail && owned && !path.other) {
      if (path.id==='developer') {
        h += button('FOCUS PLAYERS','detail','focus',62,228,114,30);
        if (owned>=3) h += button('OFFSEASON XP','detail','offseason',183,228,107,30);
      }
      if (path.id==='culture' && owned>=2) h += button('TEAM MEETING','meeting','',62,228,108,30);
      if (path.id==='recruiter' && owned>=3) h += button('PRIORITY','detail','priority',62,228,108,30);
      if (path.id==='program' && !coordinator(m)) {
        h += button('SEARCH OC','staff',102,60,228,90,30);
        h += button('SEARCH DC','staff',101,156,228,78,30);
        if (owned>=2) h += button(searchTrait===9?'SCOUT':'POSITIVE','trait','',239,228,82,30);
      }
    }
    h += button(label,action,'',336,228,132,30,disabled?'rbc-ui-off':'rbc-ui-pick',disabled);
    page.innerHTML = h + '</div>';
  }
  function click(e) {
    var b = e.target.closest('[data-cd]'), m = R.master();
    if (!page || page.style.display !== 'flex' || !b || b.disabled) return;
    var v = b.getAttribute('data-v'), action = b.getAttribute('data-cd'), path = paths[selected];
    feedback = '';
    if (action === 'close') { dismiss(); return; }
    if (!active(m) || (setup && setup.master !== m)) { dismiss(); return; }
    if (action === 'path') {
      selected=Number(v); selectedRank=Math.min(5,rank(m,paths[selected].id)+1); detail='';
    } else if (action === 'rank') { selectedRank=Number(v); detail=''; }
    else if (action === 'choose') {
      if (setup) {
        if (!grantStarter(m,path.id)) return;
        var resume = setup.resume;
        dismiss();
        resume();
        return;
      }
      choose(m,path.id);
      selectedRank = Math.min(5,rank(m,path.id)+1);
    }
    else if (action === 'confirm') detail='confirm';
    else if (action === 'buy') { buy(m,path.id,selectedRank); detail=''; }
    else if (action === 'detail') { detail=v; offset=0; }
    else if (action === 'list') offset=Math.max(0,offset+Number(v));
    else if (action === 'meeting') feedback=meeting(m)?'TEAM MORALE IMPROVED':'NO TEAM MEETING AVAILABLE';
    else if (action === 'trait') searchTrait = searchTrait===9 ? 8 : 9;
    else if (action === 'staff') {
      if (!college(m) || coordinator(m)) return;
      var pr = rank(m,'program');
      var ok = R.modifiers('staff.coachDevelopmentSearch').apply(false,{master:m,side:Number(v),
        limit:pr >= 5 ? 5 : Math.max(2,pr),trait:pr>=2?searchTrait:0,bonus:pr>=3?value('staffBonus'):0});
      if (ok) save();
      feedback=ok?'CANDIDATE ADDED TO STAFF HIRES':'NO EXTRA SEARCH AVAILABLE';
    } else if (action === 'pick') {
      var ok = detail==='focus'?toggleFocus(m,v):detail==='offseason'?offseasonFocus(m,v):prioritize(m,Number(v));
      feedback=ok?'SELECTION SAVED':'SELECTION UNAVAILABLE';
    }
    draw(m);
  }
  // The 33 px native sprite has a 94 px slot between Yearbook and Staff Hires.
  // DEVELOPMENT is 89 px wide in the native small font.
  R.officeButtons.add(ID,{text:'Coach\nDevelopment',x:279,y:234,xscale:2.85,
    when:function () { var m=R.master(); return active(m)&&!(Number(m.gmlintro)>0); },click:open});
  // Staff-traits owns the candidate list. Keep the allowance with this save.
  R.modifiers('staff.coachDevelopmentAllowance').add(ID, function (_, ctx) {
    if (collegeRank(ctx.master,'program') && !coordinator(ctx.master)) return log(ctx.master);
  });
  R.modifiers('staff.renewalDiscount').add(ID, function (_, ctx) {
    if (collegeRank(ctx.master, 'program') >= 4) return value('renewal');
  });
  R.modifiers('dilemmas.coordinatorInterviewChance').add(ID, function (chance, ctx) {
    if (collegeRank(ctx.master, 'program') >= 4) return chance * value('poachCut');
  });
  root.RBC27CoachDevelopment = {open:open, rank:rank, choose:choose, buy:buy, purchaseBlock:purchaseBlock};
})(typeof window !== 'undefined' ? window : null);
