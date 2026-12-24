/*
 * RBC27 career: the QB depth chart. The one owner of "who starts at
 * quarterback" in a career: your score against every other QB on the roster,
 * how games and weekly work move it, and when you lose the job.
 *
 * Plain rules (no GameMaker calls): career-week.js feeds it at kickoff and
 * after games, career-qbroom.js draws it, tests/career-battle.test.cjs checks
 * it. Numbers are career knobs (career-core.js SHIPPED, cr* keys).
 *
 * Scores are on one scale: 10 points per skill-bar point (bars 1-10, the
 * average of skill / speed / strength / stamina).
 *   rival  = 10 x his bars
 *   you    = 10 x your bars + form + playbook / 10 + (coach meter - 50) / 5
 * form (-20..20) follows your recent games; playbook (0-100) grows with film
 * work. A rival who leads you by more than crBattleMargin at kickoff takes
 * the start: you are benched (the native benched game runs simmed).
 */
(function (root) {
  'use strict';

  function num(v, d) { v = Number(v); return Number.isFinite(v) ? v : d; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function round1(v) { return Math.round(v * 10) / 10; }

  var ACTIONS = {
    film: {label: 'EXTRA FILM'},
    practice: {label: 'PRACTICE'},
    drill: {label: 'POSITION DRILL'},
    scrimmage: {label: 'SCRIMMAGE'}
  };
  // One short read for each supported position. The player gets one
  // graded attempt, shared with the existing weekly film/practice budget.
  var DRILLS = {
    QB: ['The defense sends both inside linebackers.', 'Hit the quick outlet', 'Wait for the deep route', 'Roll into the rush'],
    RB: ['The end sets a hard outside edge.', 'Cut inside the block', 'Bounce out to the sideline', 'Turn your back to the line'],
    OL: ['A rusher twists inside your tackle.', 'Pass the stunt off', 'Chase the end across the line', 'Release downfield'],
    DL: ['The tackle oversets to the outside.', 'Counter inside', 'Run wider', 'Stop at the line'],
    K: ['The wind blows hard to your left.', 'Aim right of center', 'Aim toward the left upright', 'Kick straight ahead'],
    WR: ['Your defender is in tight man coverage.', 'Change pace at the break', 'Show the break early', 'Drift into the sideline'],
    TE: ['You release into a gap in zone coverage.', 'Settle in the open window', 'Keep running into the safety', 'Turn back toward the rush'],
    LB: ['The guard pulls and the back follows.', 'Fill the gap inside the pull', 'Drop into deep coverage', 'Chase the motion receiver'],
    DB: ['You have deep help and the receiver breaks inside.', 'Stay on the receiver’s hip', 'Abandon him for the flat', 'Turn away from his break'],
    S: ['Two receivers go deep on your side.', 'Stay between the deep routes', 'Jump the first short route', 'Rush the quarterback']
  };
  function drill(position, key) {
    var card = DRILLS[position] || DRILLS.QB;
    var offset = Array.from(String(key)).reduce(function (n, ch) { return n * 7 + ch.charCodeAt(0); }, 0) % 3;
    return {prompt: card[0], options: [0, 1, 2].map(function (i) { return card[1 + (i + offset) % 3]; }),
      correct: (3 - offset) % 3};
  }

  function normalize(s, k) {
    s.form = clamp(num(s.form, 0), -20, 20);
    s.playbook = clamp(num(s.playbook, k.crPlaybookStart), 0, 100);
    s.depth = s.depth && typeof s.depth === 'object' ? s.depth : null;
    s.action = s.action && typeof s.action === 'object' ? s.action : null;
    return s;
  }

  function myScore(s, bars, coach) {
    return round1(10 * num(bars, 1) + num(s.form, 0) + num(s.playbook, 0) / 10 + (num(coach, 50) - 50) / 5);
  }
  function rivalScore(bars) { return round1(10 * num(bars, 1)); }

  // rivals: [{id, name, bars}] -> the room, best rival first, and whether you start.
  function room(s, k, me, rivals) {
    var mine = myScore(s, me.bars, me.coach);
    var list = (rivals || []).map(function (r) { return {id: r.id, name: r.name, bars: r.bars, score: rivalScore(r.bars), year: r.year}; });
    list.sort(function (a, b) { return b.score - a.score; });
    var best = list[0] || null;
    var gap = best ? round1(best.score - mine) : -99;
    return {me: mine, rivals: list, best: best, gap: gap, benched: !!best && gap > k.crBattleMargin,
      warning: !!best && gap > k.crBattleMargin - 4 && gap <= k.crBattleMargin};
  }

  var starters = {QB: 1, RB: 1, WR: 3, TE: 1, OL: 5, DL: 4, LB: 3, DB: 2, S: 2, K: 1};
  // Signed Coach Mode compares everyone on the same 100 point scale.
  // Teammate confidence influences the staff's willingness to give you reps.
  // The separate legacy QB mode keeps its own scale in room() above.
  var weights = {ability:45, performance:15, practice:15, coordinator:10, coach:5, playbook:5, scheme:5};
  function score(values) {
    return round1(Object.keys(weights).reduce(function(sum,key) {
      return sum + weights[key]*clamp(num(values[key],50),0,100)/100;
    },0));
  }
  function competition(s,k,me,rivals) {
    var training = s.journey?.practice || {}, trust = me.trust || {};
    var record = training.history || [], recent = record.slice(-3);
    var work = recent.length ? recent.reduce(function(total,r){return total+r.score;},0)/recent.length : 50;
    var staff = num(trust.coord,50)*.8 + num(trust.team,50)*.2;
    var parts = {ability:me.overall, performance:50+num(s.form,0)*2.5,
      practice:Math.round(work), coordinator:Math.round(staff), coach:num(trust.coach,me.coach),
      playbook:s.playbook, scheme:num(s.journey?.offer?.fit,60)};
    var mine = score(parts);
    var list = rivals.map(function(r){
      var ability = clamp(Math.round(num(r.bars,1)*10),1,99), age = clamp(num(r.year,18)-18,0,4);
      return Object.assign({},r,{overall:ability,score:score({ability:ability,performance:num(r.rating,5)*10,
        practice:50+age*3, coordinator:50+age*4, coach:50+age*4, playbook:40+age*12, scheme:60})});
    }).sort(function(a,b){return b.score-a.score;});
    var cutoff = list[(starters[s.position]||1)-1] || null;
    var gap = cutoff ? round1(cutoff.score-mine) : -99;
    return {me:mine, parts:parts, rivals:list, best:cutoff, gap:gap, benched:gap>k.crBattleMargin,
      warning:!!cutoff && Math.abs(gap)<=k.crBattleMargin+4};
  }
  function rotation(s, k, depth, key, available, condition) {
    var slots = starters[s.position] || 1;
    var fatigue = Math.max(0, k.crRepFreshness - num(condition, 100)) * k.crRepFatigue;
    var score = depth.me - fatigue;
    var rank = 1 + depth.rivals.filter(function (q) { return q.score > score + k.crBattleMargin; }).length;
    var history = s.journey?.practice, battle = history?.battle;
    if (depth.parts && battle?.key === key && depth.best) {
      rank = battle.won ? Math.min(rank,slots) : Math.max(rank,slots+1);
    }
    var starter = available && rank <= slots;
    var practice = s.action?.key === key && ['drill','scrimmage'].includes(s.action.id);
    var reps = starter || !available || rank > slots + 1 ? 0 :
      practice && s.action.correct ? k.crPracticeGameReps : k.crBackupGameReps;
    var reason = '';
    if (depth.parts && available && !starter) {
      var promised = s.journey?.offer?.pledge === 'IMMEDIATE ROTATION' && !s.journey.offer.reviewed;
      var earned = practice && s.action.correct;
      reps = 0;
      if (rank === slots+1 && (earned || promised)) {
        reps = earned ? k.crPracticeGameReps : k.crBackupGameReps;
        reason = earned ? 'PRACTICE PACKAGE' : 'SIGNING PROMISE';
      }
    }
    return {rank: rank, slots: slots, starter: starter, available: available, reps: reps, fatigue: round1(fatigue), reason:reason};
  }
  function takeSnap(plan, played, quarter, margin, k) {
    return plan.available && (plan.starter || played < plan.reps ||
      (quarter >= 4 && Math.abs(margin) >= k.crReserveMargin));
  }

  // After a game you played: form leans toward this game (native rating 0-10).
  function afterGame(s, k, rating) {
    s.form = clamp(round1(num(s.form, 0) * k.crFormKeep + (num(rating, 5) - 5) * k.crFormPerRating), -20, 20);
    return s.form;
  }
  // A week went by: playbook study from team meetings, form fades a little.
  function week(s, k) {
    s.playbook = clamp(num(s.playbook, 0) + k.crPlaybookWeekly, 0, 100);
    s.form = clamp(round1(num(s.form, 0) * 0.9), -20, 20);
  }

  // One extra thing a week. Returns the native energy change, or null if
  // this week's action is already used. key = year:week.
  function act(s, k, id, key) {
    if (id !== 'film' && id !== 'practice') return null;
    if (s.action && s.action.key === key) return null;
    s.action = {key: key, id: id};
    if (id === 'film') { s.playbook = clamp(num(s.playbook, 0) + k.crFilmPlaybook, 0, 100); return {energy: -k.crFilmEnergy}; }
    s.form = clamp(num(s.form, 0) + k.crPracticeForm, -20, 20);
    return {energy: -k.crPracticeEnergy};
  }
  function actionUsed(s, key) { return !!(s.action && s.action.key === key); }
  function gradeDrill(s, k, key, choice) {
    if (actionUsed(s, key) || !Number.isInteger(choice) || choice < 0 || choice > 2) return null;
    var card = drill(s.position, key), correct = choice === card.correct;
    var form = num(s.form, 0);
    s.form = clamp(form + (correct ? 2 : 1) * k.crPracticeForm, -20, 20);
    s.action = {key: key, id: 'drill', correct: correct, gain: round1(s.form - form), answer: card.options[card.correct]};
    return {energy: -k.crPracticeEnergy};
  }

  function practiceGoal(position, key) {
    var alternate = Number(String(key).split(':').pop()) % 2 === 0;
    switch (position) {
      case 'K': return {label:'MAKE A FIELD GOAL OR PAT',stat:'kicks',target:1};
      case 'OL': return {label:'MAKE 2 BLOCKS',stat:'blocks',target:2};
      case 'RB': return {label:'RUSH FOR 15 YARDS',stat:'rushYds',target:15};
      case 'DL': return {label:'MAKE A TACKLE OR SACK',stat:'stops',target:1};
      case 'WR': return alternate ? {label:'GAIN 20 RECEIVING YARDS',stat:'yds',target:20} :
        {label:'CATCH 2 PASSES',stat:'rec',target:2};
      case 'TE': return alternate ? {label:'GAIN 15 RECEIVING YARDS',stat:'yds',target:15} :
        {label:'CATCH 2 PASSES',stat:'rec',target:2};
      case 'LB': return {label:'MAKE 2 TACKLES',stat:'tackles',target:2};
      case 'DB':
      case 'S': return alternate ? {label:'MAKE 2 TACKLES',stat:'tackles',target:2} :
        {label:'BREAK UP OR INTERCEPT A PASS',stat:'coverage',target:1};
      default: return alternate ? {label:'COMPLETE 3 PASSES',stat:'comp',target:3} :
        {label:'THROW OR RUN FOR A TOUCHDOWN',stat:'scores',target:1};
    }
  }
  function practiceProgress(goal, line) {
    if (!line) return 0;
    if (goal.stat === 'kicks') return num(line.fg,0) + num(line.xp,0);
    if (goal.stat === 'stops') return num(line.sacks,0) + num(line.tackles,0);
    if (goal.stat === 'scores') return num(line.td,0) + num(line.rushTd,0);
    if (goal.stat === 'coverage') return num(line.pbu,0) + num(line.int,0);
    return num(line[goal.stat],0);
  }
  // Use the same end condition for formation setup, the game clock and
  // the post-session award. Camp and spring are timed evaluations.
  function practiceComplete(session, line) {
    if (!session || !session.snaps || session.kickPending) return false;
    if (session.snaps >= session.cap) return true;
    if (session.event === 'camp' || session.event === 'spring' || !session.goal) return false;
    return practiceProgress(session.goal, line) >= session.goal.target;
  }
  function finishPractice(s, k, key, goal, line) {
    if (actionUsed(s,key)) return null;
    var progress = practiceProgress(goal,line), correct = progress >= goal.target, form = num(s.form,0);
    s.form = clamp(form + (correct ? 2 : 1) * k.crPracticeForm,-20,20);
    s.action = {key:key,id:'scrimmage',correct:correct,progress:progress,target:goal.target,gain:round1(s.form-form)};
    return {energy:-k.crPracticeEnergy,coach:correct ? 2 : 0};
  }

  var api = {normalize: normalize, myScore: myScore, rivalScore: rivalScore, room: room,
    starters:starters,weights:weights,score:score,competition:competition,practiceComplete:practiceComplete,
    rotation: rotation, takeSnap: takeSnap, afterGame: afterGame, week: week, act: act, actionUsed: actionUsed, drill: drill, gradeDrill: gradeDrill, practiceGoal: practiceGoal, practiceProgress: practiceProgress, finishPractice: finishPractice, ACTIONS: ACTIONS};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.RBC27CareerBattle = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null));
