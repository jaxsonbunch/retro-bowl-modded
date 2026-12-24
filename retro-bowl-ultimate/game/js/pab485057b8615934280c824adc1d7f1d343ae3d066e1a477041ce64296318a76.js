/*
 * RBC27 College announcers. Broadcast commentary for played college
 * Exhibition and Dynasty games. Uses CollegeAudio team UIDs, not map handles.
 * Owns no native scripts. Observes match.step, pass.released, catch.completed,
 * catch.breakup and matchEnd. No simulation writes or replay event synthesis.
 * Offline only. Follows Options > Announcers and the master sound switch.
 */
(function (root) {
  'use strict';
  if (!root?.RBC27 || root.RBC27CollegeAnnouncers) return;
  const R = root.RBC27, ID = 'collegeAnnouncers';
  // Distances in yards. The game measures 20 pixels per yard.
  const tuning = {announcerSpace: 5.5, announcerBreak: 12, announcerStride: 13};
  R.knobs('Render', Object.keys(tuning).map(key => ({key, base: tuning[key], fixed: true})));
  R.feature({id: ID, area: 'gameday', name: 'College announcers',
    default: true, setting: 'announcers', online: 'off', tuning});

  // The bank mixes early and late calls in call.room and extra.breakaway.
  // Split by meaning so a runner won't "find a seam" after he's gone, or
  // get both recordings of "off and running" on the same carry.
  const runCalls = {
    'live.space': ['CFB025346', 'CFB053519', 'CFB102137', 'CFB102138', 'CFB102140'],
    'live.loose': ['CFB102134'],
    'live.go': ['CFB102133'],
    'live.race': ['CFB102135', 'CFB102142', 'CFB102136'],
    'live.free': ['CFB102139']
  };

  const get = (map, field) => root.ds_map_find_value(map, field);
  const quarter = c => c.gmlcollege_overtime
    ? 4 + Math.max(1, Number(c.gmlcollege_overtime_round) || 1) : Number(c.gmlquarter);
  const clock = c => Number(c.gmlminutes) * 60 + Number(c.gmlseconds);
  const score = c => [Number(c.gmlteam_score[0]), Number(c.gmlteam_score[1])];
  const coin = () => Math.random() < 0.5;
  const late = p => p.q === 4 && p.clock <= 120;
  const mark = y => Math.min(y, 100 - y);
  const spot = (kind, y) => y > 0 && y < 100 && y !== 50
    ? 'spot.' + kind + (y < 50 ? '.own.' : '.def.') + mark(y) : null;
  function room() {
    try { return root.room_get_name(root.g_pBuiltIn.get_current_room()); }
    catch (_) { return ''; }
  }
  function college(m) {
    const g = root.global;
    if (!g || !m || m.gmlgamepractice || root.RBC27CareerStart?.practice?.() || g.rbCareerHS?.stage === 'game' ||
        root.RBC27FranchiseMatch?.active() || root.RBC27HighSchools?.active() ||
        root.RBC27CareerMatchday?.careerMatch()) return false;
    return g.gmlexhibition ? !!g.rbCollegeExhibition :
      !!(m.gmlco_mode && !m.gmlqb_mode && !m.rbHS && !g.rbCollegeExhibition);
  }
  function enabled(m) {
    return R.on(ID) && !root.document?.hidden && Number(get(m.gmlmap_options, 'op_soundfx')) > 0;
  }
  function atHome(c, m, uid) {
    if (root.global.gmlexhibition) {
      const venue = root.RBC27ExhibitionVenue?.();
      return !venue || (!venue.neutral && Number(venue.uid) === uid);
    }
    const [away, home] = c.gmlteam;
    const ctx = root.rb_crowd_match_context?.(c, c, m, home, away);
    return !!ctx && root.rb_crowd_neutral_split_theme?.(ctx, home, away, [0], [0])?.mode !== 'split';
  }
  function lineup(p, first, entering, prior, recap) {
    const {at, down: d, need, goal, q, margin} = p;
    const y = Math.round(at), dist = Math.max(1, Math.round(need));
    if (p.punt) return ['call.puntSet'];
    if (p.kick === 2) return ['call.setPAT'];
    if (p.kick === 1) return [
      margin >= -2 && margin <= 0 && q === 4 && p.clock <= 3 && 'call.winKick', 'call.setFG'];
    if (p.returning) return [];
    if (d === 6) return [q <= 2 ? 'extra.earlyTwo' : 'extra.two'];
    if (d < 1 || d > 4) return [];
    const keys = [];
    if (d === 4 && q <= 4) keys.push('extra.' + (at <= 1 && q < 4 ? 'ownOne' :
      at < 20 ? 'deepFourth' : at < 47 ? 'ownFourth' : at <= 53 ? 'midFourth' :
      dist >= 8 ? 'longFourth' : 'goFourth'));
    if (first && q === 4 && margin < 0 && margin >= -8) keys.push('extra.lateOne');
    if (first && recap && q < 5) keys.push('extra.' + recap);
    if (goal) keys.push('call.goal' + d + '.' + p.id, 'call.goal' + d);
    if (q === 4 && p.clock <= 60 && margin > 0 && margin <= 8) keys.push('call.protect.' + p.id);
    if (entering) keys.push('call.red.' + p.id, 'call.red');
    if (d === 2 && !goal && need >= 1 && y !== 50 && coin())
      keys.push('spot.second.' + (y < 50 ? 'own.' : 'def.') + dist + '.' + mark(y));
    if (d === 2 || d === 3) {
      const prefix = d === 2 ? 'extra.second' : 'extra.third';
      if (prior === 'sack') keys.push(prefix + 'Sack');
      if (prior === 'miss') {
        if (d === 3) keys.push('extra.thirdMiss');
        else if (dist === 10) keys.push('call.missedAt.' + mark(y), 'call.secondMiss');
      }
      if (prior === 'run' || prior === 'pass') {
        const play = prior === 'run' ? 'Run' : 'Pass';
        if (dist >= 4 && dist <= 7) keys.push(prefix + play);
        if (d === 3 && dist <= 3) keys.push('extra.thirdShort' + play);
      }
      if (need < 1) keys.push('call.inches.' + p.id, 'call.inches');
      if (dist <= 3 || dist >= 8) {
        const key = 'call.' + (dist <= 3 ? 'short' : 'long') + d;
        keys.push(key + '.' + p.id, key);
      }
    }
    if (d === 1 && dist === 10 && !goal) {
      if (first && y < 50) keys.push('call.drive.' + y);
      if (y !== 50 && coin()) keys.push((y < 50 ? 'call.own.' : 'call.their.') + mark(y));
      keys.push('call.cadence.' + p.id, 'call.cadence');
    }
    keys.push('call.down' + d + '.' + p.id, 'call.down' + d);
    return keys;
  }

  // The native coordinate system runs in either direction, 20 pixels/yard.
  // Only use a yard-specific take if the spot and distance actually match.
  function resultKeys(p, y, gain, left, out) {
    const {down, caught, qb} = p;
    if (p.returning) return [p.punt ? spot('punt', y) : spot(out ? 'kickOut' : 'kick', y),
      p.punt && 'extra.puntStop', 'call.returnStop'];
    if (down === 6) return ['call.twoMiss'];
    const first = left < 0 && !p.goal;
    if (!first && down === 4) return [caught ? 'extra.fourthPassStop' : 'extra.fourthRunStop', 'call.turnover'];
    const keys = [];
    if (out && !caught && gain >= 4) keys.push(spot(gain >= 40 ? 'rushHuge' : gain >= 10 ? 'rushFar' : 'rushOut', y));
    if (first) {
      if (gain >= 20 && gain < 40) keys.push('call.bigFirst');
      if (down === 3 && left <= -4) keys.push('call.bigThird');
      if (down === 4) keys.push('extra.fourthMade');
      if (gain >= 40) keys.push(spot('huge', y), caught ? 'extra.hugePass' : 'extra.hugeRun');
      if (y >= 99) keys.push('extra.firstGoal');
      if (down === 3) keys.push(spot('third', y));
      else if (coin()) keys.push(spot('first', y));
      if (qb) keys.push(gain >= 16 ? 'extra.longQB' : 'extra.firstQB');
      else if (!caught && gain >= 10) keys.push('call.firstRush');
      keys.push(!out && 'call.firstTackle.' + p.id, 'call.first');
      return keys;
    }
    if (gain < 0) return caught ? ['extra.lossCatch', 'call.loss'] : ['spot.loss.' + -gain, 'call.loss'];
    if (!gain) return [p.goal && !caught && (down === 3 ? 'extra.goalStop' : 'extra.goalStop' + down),
      down === 3 && 'extra.thirdStop', 'call.noGain'];
    if (!out && !p.goal && left >= 1) {
      if (down === 3 && left <= 10 && (left >= 5 || (left >= 2 && gain >= 4)))
        keys.push(spot(left >= 5 ? 'fourthLong' : 'fourthShort', y));
      if (down <= 2 && p.need === 10 && gain < 10 && gain + Math.round(left) === 10 && coin())
        keys.push('spot.next.' + (down + 1) + '.' + (10 - gain));
    }
    if (left < 0.6) keys.push('extra.inches');
    if (down === 3) keys.push(left <= 2 ? 'call.thirdShort' : 'extra.thirdFail');
    if (qb && gain <= 10) keys.push(gain <= 4 ? 'extra.shortQB' : 'extra.medQB');
    if (caught && gain <= 6) keys.push(gain <= 3 ? 'extra.catchSmall' : 'extra.catchMed');
    if (!caught && !qb && gain <= 9 && coin()) keys.push(gain <= 3 ? 'extra.rushSmall' : gain <= 6 ? 'extra.rushMed' : 'extra.rushGood');
    if (gain <= 5) keys.push('call.shortGain');
    else if (gain <= 10) keys.push('call.mediumGain');
    keys.push('call.tackle');
    return keys;
  }

  let session = null;
  function exit() {
    if (!session) return;
    clearInterval(session.watch);
    session.audio.close();
    session = null;
  }
  function current(s, allowPause = false) {
    if (!s || session !== s || !enabled(s.m) || (!allowPause && Number(s.c.gmlstate) === 10)) return false;
    const here = room();
    if (s.final && here === 'rm_post_match') return true;
    return here === 'rm_match' && R.controller() === s.c && college(s.m);
  }
  function begin(c, m) {
    const ids = c.gmlteam.map(t => Number(get(t, 'uid')));
    const s = {c, m, ids, points: score(c), quarter: quarter(c), timeouts: c.gmltimeouts,
      otherTimeouts: c.gmltimeouts_p2, previous: [], play: null, drive: null, final: false};
    s.audio = root.RBC27CollegeVoice.open(() => current(s), runCalls);
    session = s;
    // Quitting Exhibition can destroy the controller without a final step.
    s.watch = setInterval(() => { if (session === s && !current(s, true)) exit(); }, 180);
    const opening = s.quarter === 1 && !s.points[0] && !s.points[1] &&
      !Number(c.gmlsnaps) && !Number(c.gmldrives) && Number(c.gmldown) === 99;
    const kicking = Number(c.gmlkickoffteam);
    s.audio.ready.then(ok => {
      if (ok && opening && current(s) && !s.final && (!s.play || s.play.returning && !s.play.received) &&
          s.quarter === 1 && !s.points.some(Boolean))
        introduce(s, kicking);
    }).catch(() => {});
    return s;
  }
  // Keys in order of preference. Missing school/spot recordings fall back
  // to a whole generic call, never to a nearby school or yard line.
  function say(s, rank, ...keys) {
    return keys.some(k => k && s.audio.say(Array.isArray(k) ? k : [k], rank));
  }
  function analysis(s, ...keys) {
    s.audio.after(1250, () => say(s, 0, ...keys));
  }
  function introduce(s, kicking) {
    const {c, ids, m} = s, [away, home] = ids;
    const roll = Math.floor(Math.random() * 4);
    const weather = root.RBC27Weather?.type();
    const pair = Math.min(home, away) + '.' + Math.max(home, away);
    const conf = Number(get(c.gmlteam[1], 'conference'));
    const league = (m.gmlconferences || []).find(x => Number(x?.gmluid) === conf);
    const same = league && conf === Number(get(c.gmlteam[0], 'conference'));
    const rivalry = home !== away && ids.some((id, i) => Number(get(c.gmlteam[1-i], 'rival')) === id);
    const matchup = ['call.visit.' + away, 'call.host.' + home];
    say(s, 1, roll !== 0 && 'extra.rival.' + pair,
      roll !== 1 && (weather === 'rain' || weather === 'snow') && 'extra.' + weather + 'Intro',
      roll === 3 && rivalry && 'extra.rival',
      roll === 0 && atHome(c, m, home) && 'call.venue.' + home,
      roll === 1 && same && 'call.conference.' + (root.RBC27Night?.isNight() ? 'night.' : 'day.') + league.gmltla,
      roll === 2 && matchup, 'call.opening.' + ids[kicking], matchup, 'call.opening');
  }
  function period(s, q) {
    s.quarter = q;
    const gap = Math.abs(s.points[0] - s.points[1]), zero = !gap && !s.points[0];
    if (q === 3 || q >= 5) { s.drive = null; s.previous = []; }
    if (q === 2) say(s, 2, zero && 'extra.zeroQ1', !gap && 'call.firstTied', 'call.secondQuarter');
    if (q === 3) say(s, 2, 'call.half.' + s.ids[1 - Number(s.c.gmlkickoffteam)], 'call.half');
    if (q === 4) say(s, 2, zero && 'extra.zeroQ3', !gap && 'extra.tieQ3', gap >= 28 && 'extra.blowQ3',
      gap <= 8 && 'extra.closeQ3', 'call.fourthQuarter');
    if (q === 5) say(s, 3, 'call.ot');
    if (q === 6) say(s, 3, 'extra.doubleOT');
  }
  function setup(s, b) {
    const c = s.c, side = Number(c.gmlpossession), at = 50 + Number(c.gmlscrimmage);
    const down = Number(c.gmldown), kick = Number(c.gmlkicking), punt = !!c.rbLivePunt;
    const p = s.play = {b, side, id: s.ids[side], down, kick, punt, returning: punt || kick === 3 || down === 99,
      q: s.quarter, clock: clock(c), margin: s.points[side] - s.points[1-side], at, dir: Number(c.gmldrivedir),
      need: Math.min(Number(c.gmlyards), 100 - at), goal: at + Number(c.gmlyards) >= 100,
      kickDistance: Number(c.gmlkick_dist), audibles: Number(c.gmlaudibles), snapped: false, done: false};
    if (punt) s.previous[side] = s.drive?.valid && s.drive.plays === 3 && !s.drive.moved ? 'threeOut' : 'lastPunt';
    if (p.returning || down === 6) s.drive = null;
    if (p.returning && !punt) return p;
    const first = !s.drive || s.drive.side !== side;
    if (!kick && !p.returning && down <= 4 && first)
      s.drive = {side, start: Math.round(at), plays: 0, valid: down === 1, moved: false};
    const drive = s.drive;
    const entering = at >= 80 && !drive?.red;
    if (drive) drive.red = at >= 80;
    const recap = first && s.previous[side];
    if (drive && first) s.previous[side] = null;
    say(s, down === 6 ? 2 : 1, ...lineup(p, first, entering, drive?.prior, recap));
    return p;
  }
  function snap(s, p) {
    if (p.snapped) return;
    p.snapped = true;
    if (p.returning) return;
    s.audio.clear();
    if (p.kick || p.down === 6 || s.c.gmlrunning_play) return;
    if (p.down === 1 && p.need === 10 && !p.goal) say(s, 1, 'extra.firstTen');
    if (p.down === 2) say(s, 1, coin() ? 'call.go2' : 'call.drop');
    if (p.down === 3 && p.goal) say(s, 1, 'extra.thirdGoal');
    else if (p.down === 3 && p.need >= 6 && p.need <= 12) say(s, 1, coin() ? 'extra.thirdLong' : 'call.go3');
    if (p.down === 4) say(s, 1, late(p) && p.margin < 0 && 'extra.lateFourth', 'call.go4');
  }
  function release(s, p) {
    p.pass = true;
    const b = p.b, target = b.rbStegallLockedLanding || b.rbDefenseArrivalCache?.value;
    if (!target) return;
    const at = 50 + (target.x - 1300) * p.dir / 20;
    const depth = p.depth = at - p.at;
    const cross = (target.y - 300) * p.dir, lane = cross > 56 ? 'L' : cross < -56 ? 'R' : 'M';
    if (at >= 100) {
      say(s, 2, 'call.zonePass');
      if (p.down !== 6) s.audio.prepare('extra.endCatch');
    }
    else if (depth >= 20) say(s, 2, depth >= 25 && late(p) && p.margin < 0 && 'extra.lateDeep',
      depth >= 25 && p.lob && 'extra.lob' + lane,
      depth >= 25 && b.gmlbullet_throw && 'extra.bullet' + lane, 'call.deep');
    else if (depth > 5) say(s, 1, depth >= 12 && 'extra.mid' + lane, 'call.pass');
  }
  function catchMade(s, p, player) {
    if (p.caught || p.pick || p.loose || p.returning || p.kick) return;
    const b = p.b, y = Math.abs(Number(b.y) - 300);
    p.caught = true;
    p.catchAt = 50 + (b.x - 1300) * p.dir / 20;
    if (p.catchAt >= 100) return;
    const surname = player?.gmlpmap > 0 && String(get(player.gmlpmap, 'lname') || '').toLowerCase();
    p.position = Number(player?.gmlposition);
    say(s, 2, b.rbRbc27DeflectionCount && 'call.deflectCatch',
      p.down === 4 && p.catchAt >= p.at + p.need && 'extra.fourthCatch',
      p.catchAt > 96 && 'extra.nearGoal', p.catchAt - p.at >= 30 && 'extra.deepCatch',
      surname && coin() && 'name.' + surname, y > 140 && 'call.sideline',
      y < 60 && 'call.middle', 'call.catch');
  }
  function possession(s, p) {
    const b = p.b, holder = root.GetWithArray(b.gmlholder)?.[0];
    if (p.loose) {
      if (!p.recovery) { p.recovery = true; say(s, 4, coin() && 'extra.ownRecovery', 'call.recover'); }
    } else if (p.returning) {
      // A punt uses the held state twice, once in the punter's hands.
      if (Number(s.c.gmlkicking) === 0 && !p.received) {
        p.received = true;
        say(s, 2, p.punt ? 'call.puntReturn' : 'call.return');
      }
    } else if (s.c.gmlrunning_play || p.handoff) {
      p.qb = !!holder?.gmlqb_rushing || Number(holder?.gmlposition) === 1;
      if (p.qb) say(s, 2, 'call.scramble');
      else say(s, 2, p.at >= 97 && 'extra.goalRush', p.down === 3 && p.need <= 3 && 'extra.thirdRush', 'call.handoff');
    } else if (p.pass) catchMade(s, p, holder);
  }
  // Sample the pursuit only when the booth can speak. A missing list is
  // unknown coverage, never evidence that the runner is clear.
  function pursuit(runner, dir) {
    const opponents = runner.gmloffense ? R.ASSET.DEFENSE : R.ASSET.OFFENSE;
    let nearest = Infinity, front = -Infinity;
    for (const d of root.GetWithArray(root.YYASSET_REF(opponents)) || []) {
      if (!d || d.gmldead || Number(d.gmlanim) === 4 || !Number.isFinite(d.x) || !Number.isFinite(d.y)) continue;
      const dx = d.x - runner.x, dy = d.y - runner.y;
      nearest = Math.min(nearest, dx * dx + dy * dy);
      front = Math.max(front, dx * dir);
    }
    if (nearest === Infinity) return null;
    return {space: nearest > (20 * R.value(ID, 'announcerSpace')) ** 2, clear: front < -25};
  }

  // State 5 persists for the entire carry. Read it while the play is live,
  // including after a catch, and follow the other side on a turnover.
  function readRunner(s, p) {
    const b = p.b;
    if (b.gmlis_dead || !b.gmlholder || b.gmlholder === -4 || Number(s.c.gmlkicking) ||
        (p.returning && !p.received && !p.lost)) return;
    const player = root.GetWithArray(b.gmlholder)?.[0];
    if (!player || !Number.isFinite(player.x) || !Number.isFinite(player.y)) return;
    const anim = Number(player.gmlanim), cut = Number(player.gmlmy_sidestep);
    const trucks = root.RBC27Trucking?.stats?.wins;
    let r = p.run;
    if (!r || r.player !== player) {
      const dir = player.gmloffense ? p.dir : Number(b.rbInterceptionReturnDir) || -p.dir;
      r = p.run = {player, dir, x: player.x, y: player.y, age: 0, last: 0, calledAt: 0, trucks};
    }
    const yards = (player.x - r.x) * r.dir / 20;
    const left = 50 - (player.x - 1300) * r.dir / 20;
    const gain = 100 - left - p.at;
    const rush = player.gmloffense && !p.returning && !p.loose && !p.caught && !p.kick && p.down <= 4;
    r.age++;
    // Decode one likely call in advance. A stop short never plays it.
    if (!r.touchdown && left <= 10 && p.down !== 6 && r.age % 6 === 1) {
      const side = scoringSide(s, p), key = touchdownKey(s, side, p);
      if (key) {
        r.touchdown = {side, key};
        s.audio.prepare(key);
      }
    }
    // Remember an actual move briefly, never queue speech for a later play.
    if (trucks > r.trucks) r.move = 'extra.truck';
    else if ((anim === 9 || anim === 8) && anim !== r.anim) r.move = 'call.escape';
    else if (cut < r.cut - 0.03 && !r.move) r.move = 'call.juke';
    r.trucks = trucks;
    r.cut = cut;
    r.anim = anim;
    if (r.move && !r.until) r.until = r.age + 30;
    if (r.age > r.until) { r.move = null; r.until = 0; }
    if (r.age % 6 || player.gmldead || anim === 3 || anim === 4 || anim === 5 || anim === 19 ||
        left <= 2 || yards <= r.calledAt || r.age - r.last < 36 || s.audio.busy()) return;

    function call(...keys) {
      if (!say(s, 2, ...keys)) return false;
      r.last = r.age;
      r.calledAt = yards;
      r.left = left;
      return true;
    }
    if (r.move && !r.moved && call(r.move === 'call.juke' && r.space && 'extra.spaceJuke', r.move)) {
      r.moved = true;
      return;
    }
    if (rush && !p.goal && !p.marker && gain > p.need && gain < p.need + 8) {
      if (call(p.qb && 'extra.qbMarker', 'call.first')) p.marker = true;
      return;
    }
    if (rush && !r.lane && gain >= 0 && gain < Math.min(p.need, 6)) {
      const lane = (player.y - r.y) * r.dir;
      if (call(p.qb ? 'call.rushLine' : Math.abs(lane) <= 38 ? (coin() ? 'spot.goMiddle' : 'extra.inside') :
        left <= 6 ? 'spot.goEdge' : lane > 0 ? 'extra.outsideL' : 'extra.outsideR')) r.lane = true;
      return;
    }
    if (r.age < 45 || yards < 3 || r.chase?.length === 0) return;
    if (p.pick && !r.returnCall && yards < 20 && call('call.pickReturn')) {
      r.returnCall = true;
      return;
    }
    // Spread the remaining takes over the field, even on a 99-yard run.
    // Keep a minimum gap between calls on shorter plays.
    if (r.chase) {
      const gap = Math.max(R.value(ID, 'announcerStride'), (r.left - 10) / r.chase.length);
      if (r.age - r.last < 90 || yards - r.calledAt < gap) return;
    }
    const chase = pursuit(player, r.dir);
    if (!chase) return;
    const ahead = rush ? gain : yards;
    const clear = chase.clear && ahead >= (p.pick ? 20 : R.value(ID, 'announcerBreak'));
    if (!r.chase) {
      if (chase.space && !r.space && (!clear || left > 18) && call(p.pick && 'extra.pickBreak', 'live.space')) {
        r.space = true;
      } else if (clear) {
        const long = left >= 50;
        const name = long && !p.caught && player.gmlpmap > 0 &&
          'name.' + String(get(player.gmlpmap, 'lname') || '').toLowerCase();
        const named = name && s.audio.available(name);
        if (long && !named && call('live.go')) {
          r.chase = ['live.loose', 'live.race', 'live.free'];
        } else if (call('live.loose', 'live.go')) {
          r.chase = named ? ['live.race', name, 'live.free'] : ['live.race', 'live.free'];
        }
      }
      return;
    }
    // Recheck separation. A cutback or closing defender can end the chase.
    if (clear && chase.space) {
      // Skip a take on cooldown instead of blocking all later calls.
      call(r.chase.shift());
    }
  }
  function finish(s, p, state) {
    const b = p.b, side = p.side, d = s.drive;
    p.done = true;
    // Native TD state arrives at the goal line. The score can take the
    // entire celebration and replay to catch up. Down 6 is a try.
    if (state === 6) {
      if (p.down !== 6 && (p.returning || !p.kick)) {
        p.tdCalled = callTouchdown(s, scoringSide(s, p), p);
      }
      return;
    }
    if (state === 20) return say(s, 2, p.punt && 'call.puntBack', 'call.touchback');
    if (state === 21 || p.pick || p.lost) return;
    if (state === 14 || state === 12) return; // Verify kicks and safeties on the scoreboard.
    if (state === 15) {
      if (p.kick !== 2) { s.previous[side] = 'lastMiss'; s.drive = null; }
      say(s, 3, p.kick === 2 ? 'call.patMiss' : 'call.noGood');
      if (p.kick === 1 && p.kickDistance > 0 && p.kickDistance <= 29) analysis(s, 'extra.missChip');
      return;
    }
    if (p.down === 6) return say(s, 3, 'call.twoMiss');
    if (p.returning) {
      if (!p.received && (state === 7 || state === 8)) return say(s, 2, p.punt && 'call.puntOut');
    } else if (d) {
      d.plays++;
      d.prior = state === 7 ? 'miss' : state === 11 ? 'sack' : p.caught ? 'pass' : 'run';
    }
    const x = Number(b.gmlxdead), at = 50 + (x - 1300) * p.dir / 20;
    const y = Math.round(at), gain = Math.round(at - p.at), left = p.need - (at - p.at);
    if (p.down === 4 && (state === 7 || state === 11 || left >= 0)) {
      s.previous[side] = p.at < 50 ? 'lastOwn' : 'lastOpp';
      s.drive = null;
    }
    if (state === 7) {
      say(s, 3, p.down === 4 && 'call.fourthMiss', p.swat && p.down === 3 && 'extra.thirdSwat',
        p.swat && p.down === 1 && 'extra.firstSwat', p.depth >= 25 && 'extra.deepMiss',
        p.down === 3 && 'call.miss3', 'call.miss');
      if (p.down < 4 && (p.swat || Math.random() < 0.25)) analysis(s, p.swat ? 'extra.swat' : 'call.boothMiss');
      return;
    }
    if (state === 11) {
      say(s, 3, late(p) && Math.abs(p.margin) <= 8 && 'extra.lateSacked', 'call.sack');
      if (p.down < 4) analysis(s, at <= 1.5 && 'extra.sackOne', left >= 15 && 'extra.bigSack', 'call.boothSack');
      return;
    }
    const holder = b.gmlholder > 0 && root.GetWithArray(b.gmlholder)?.[0];
    if (Number(holder?.gmlanim) === 19 && !p.returning) return say(s, 3, 'call.kneel');
    if (!(x >= 300 && x <= 2300)) return say(s, 3, 'call.tackle');
    if (d && left < 0) d.moved = true;
    say(s, 3, ...resultKeys(p, y, gain, left, state === 8));
    if (p.returning || p.down === 4) return;
    if (p.caught && at - p.catchAt >= 20 && gain >= 30) analysis(s, 'extra.bigYac');
    else if (gain < 0) analysis(s, p.caught ? 'extra.passLoss' : 'extra.loss');
    else if (!gain) analysis(s, p.caught ? 'extra.passZero' : 'extra.stuff');
    else if (!p.caught && gain >= 41) analysis(s, 'extra.longRun');
    else if (left < 0 && coin()) analysis(s, 'extra.moved');
  }

  function observeBall(s, b) {
    const p = s.play?.b === b ? s.play : setup(s, b);
    if (p.done) return;
    const state = Number(b.gmlstate);
    // The defense owner can turn an invalid CPU crossing back into a tackle.
    const defense = root.RBDefense;
    if (state === 6 && defense.liveSnap && defense.playing(s.c) && !defense.realTouchdown(s.c, b)) return;
    if (!p.snapped && Number(s.c.gmlaudibles) < p.audibles) {
      p.audibles = Number(s.c.gmlaudibles);
      say(s, 2, 'call.check');
    }
    if (state === 2) p.lob = !!b.rbLobMode;
    if (p.prev === state) {
      // CPU passes sometimes acquire their projected catch point only
      // after release. Read the engine's existing sample without updating it.
      if (state === 3 && p.pass && p.depth == null && !p.loose && !b.gmldropped_time &&
          (b.rbStegallLockedLanding || b.rbDefenseArrivalCache?.value)) release(s, p);
      if (state === 5 || state === 9 || state === 10) readRunner(s, p);
      return;
    }
    p.prev = state;
    if (state === 0 || state === 1) return;
    snap(s, p);
    if (state === 19) p.handoff = true;
    if (state === 3 && p.punt && !p.kicked) {
      p.kicked = true;
      s.audio.clear();
      say(s, 1, 'call.puntFourth', 'call.punt');
    }
    if (state === 3 && !p.kick && !p.returning && !p.loose && !p.pass && !s.c.gmlrunning_play) release(s, p);
    if (state === 5 && (!p.kick || p.returning)) possession(s, p);
    if (state === 13 && !p.loose) {
      p.loose = true;
      p.run = null;
      say(s, 3, coin() && 'extra.strip', 'call.loose');
    }
    if ((state === 9 || state === 21 || state === 10) && !p.pick && !p.lost) {
      p.run = null;
      p.lost = state === 10;
      p.pick = !p.lost;
      s.previous[p.side] = p.pick ? 'lastPick' : 'lastFumble';
      s.drive = null;
      if (p.pick) say(s, 3, p.q >= 5 && 'extra.otPick', b.rbRbc27DeflectionCount && 'call.pickTip', 'call.interception');
      else say(s, 4, coin() && 'extra.defRecovery', 'call.recoverDefense');
    }
    if ([4, 6, 7, 8, 11, 12, 14, 15, 20, 21].includes(state)) finish(s, p, state);
  }
  function scoringSide(s, p) {
    // At kickoff the cached side is the kicking team. Possession changes
    // at the catch. On defensive returns the offense still has possession.
    const offense = p.returning ? Number(s.c.rbLivePunt?.receivingTeam ?? s.c.gmlpossession) : p.side;
    const holder = p.b.gmlholder && p.b.gmlholder !== -4 && root.GetWithArray(p.b.gmlholder)?.[0];
    const defense = holder ? !holder.gmloffense : p.pick || p.lost;
    return defense ? 1 - offense : offense;
  }
  function touchdownKey(s, side, p) {
    const pick = p?.pick && p.side !== side;
    const offense = p && !p.returning && !p.lost && !pick;
    const kind = pick ? 'call.pickSix' : !offense ? 'call.score' :
      p.caught || p.pass ? 'call.passTD' : 'call.rushTD';
    return [pick && coin() && 'extra.six', pick && kind,
      offense && p.catchAt >= 100 && 'extra.endCatch',
      offense && !p.pass && !p.caught && p.at >= 95 && 'extra.shortScore',
      offense && p.run?.chase && !p.caught && 'extra.breakScore',
      Math.random() < 0.25 && kind, 'call.score.' + s.ids[side], kind, 'call.score']
      .find(k => k && s.audio.available(k));
  }
  function callTouchdown(s, side, p) {
    const take = p?.run?.touchdown;
    return say(s, 4, take?.side === side ? take.key : touchdownKey(s, side, p));
  }
  function touchdown(s, side, p) {
    // Score-only paths (simulated possessions and some defensive returns)
    // have no live state 6. Drive recaps still require confirmed points.
    if (!p?.tdCalled) callTouchdown(s, side, p);
    if (p) { p.done = true; p.tdSettled = true; }
    const pick = p?.pick && p.side !== side;
    if (pick) analysis(s, 'extra.pickScore');
    else if (p?.returning) analysis(s, p.punt ? 'extra.puntScore' : 'extra.kickScore');
    else if (p && s.drive?.valid && s.drive.side === side) {
      const n = s.drive.plays + 1, yards = 100 - s.drive.start;
      analysis(s, s.points[0] === s.points[1] && 'extra.tieScore',
        n === 1 && 'extra.quickTD', n === 2 && 'extra.twoTD',
        'extra.drive.' + n + '.' + yards, 'extra.plays.' + Math.min(18, n), 'extra.yards.' + yards,
        p.caught ? p.position === 3 ? 'extra.teScore' : p.position === 2 ? 'extra.rbScore' : 'extra.wrScore' : 'extra.runScore');
    }
    if (p && !p.returning && !p.lost) s.previous[p.side] = pick ? 'lastSix' : 'lastTD';
    s.drive = null;
  }
  function scored(s, points) {
    const old = s.points;
    s.points = points;
    const side = points[0] > old[0] ? 0 : 1, other = 1 - side;
    const inc = points[side] - old[side];
    if (inc <= 0 || points[other] !== old[other]) return;
    const p = s.play;
    if (inc === 6 || (s.c.gmlcollege_overtime && (inc === 7 || inc === 8))) touchdown(s, side, p);
    else if (inc === 3) {
      say(s, 3, 'call.good');
      if (p?.kick === 1 && p.kickDistance >= 50) analysis(s, 'extra.longFG');
      s.previous[side] = 'lastFG';
      s.drive = null;
    } else if (inc === 1) say(s, 3, 'call.pat');
    else if (inc === 2) {
      const two = p ? p.down === 6 : Number(s.c.gmldown) === 6 || Number(s.c.gmllast_stage) === 16;
      say(s, 4, two && p && late(p) && points[side] === points[other] && 'extra.lateTie',
        two ? (!p || p.caught ? 'call.two' : 'call.twoRun') : 'call.safety');
    } else return;
    const lead = old[side] < old[other] && points[side] > points[other];
    if (lead) {
      const key = s.quarter === 4 ? (clock(s.c) <= 120 ? 'finalLead' : 'lateLead') : 'lead';
      s.audio.after(140, () => { if (s.points === points) say(s, 3, 'call.' + key); });
    }
  }
  function fullTime(s) {
    if (s.final) return;
    s.final = true;
    s.audio.clear();
    const points = score(s.c), delta = points[0] - points[1], gap = Math.abs(delta);
    const winner = delta > 0 ? 0 : 1;
    const pair = 'rival.' + s.ids[winner] + '.' + s.ids[1-winner];
    if (gap) say(s, 3, s.quarter >= 5 && 'extra.winOT', 'call.' + pair, 'spot.' + pair,
      gap >= 28 && 'call.boothBlowout', points[0] + points[1] <= 17 && 'call.boothLow',
      gap <= 7 && 'extra.winClose', Math.min(...points) >= 35 && 'extra.loseHigh', 'extra.win');
    s.audio.later(20000, exit);
  }
  function step(_, c) {
    if (!R.on(ID)) { if (session) exit(); return; }
    if (session && session.c !== c) exit();
    if (!c?.gmlteam_score || !c.gmlteam || !root.g_WebAudioContext || !root.fetch) return;
    const m = R.master();
    if (!m || !enabled(m) || !college(m) || room() !== 'rm_match') return exit();
    if (session?.final || R.matchEnd.over(c)) return;
    const state = Number(c.gmlstate);
    if (state === 10) {
      if (session && !session.paused) { session.audio.clear(); session.paused = true; }
      return;
    }
    const s = session || begin(c, m);
    s.paused = false;
    if (state === 3) return; // replay, including its repeated ball transitions
    if (Number(c.gmlteam_score[0]) !== s.points[0] || Number(c.gmlteam_score[1]) !== s.points[1])
      scored(s, score(c));
    if (quarter(c) !== s.quarter) period(s, quarter(c));
    if (c.gmltimeout_called && (c.gmltimeouts < s.timeouts || c.gmltimeouts_p2 < s.otherTimeouts)) {
      const player1 = R.bothHuman() ? 0 : Number(c.gmlhuman_team);
      const side = c.gmltimeouts < s.timeouts ? player1 : 1 - player1;
      say(s, 1, side === Number(c.gmlpossession) ? 'call.offTimeout' : 'call.defTimeout', 'call.timeout');
    }
    s.timeouts = c.gmltimeouts;
    s.otherTimeouts = c.gmltimeouts_p2;
    if (state === 2) {
      const b = root.RBDefense.ball();
      if (b) observeBall(s, b);
    } else if (state === 1) {
      // Simulated possessions have no reliable per-snap yardage.
      if (!s.play?.tdCalled || s.play.tdSettled) s.play = null;
      if (s.drive && (s.drive.side !== Number(c.gmlpossession) || Number(c.gmlcomm_stage) === 3))
        s.drive = null;
    }
  }
  R.modifiers('match.step').add(ID, step);
  R.modifiers('career.practiceStart').add(ID, exit);
  function liveBall(b) {
    return !!b && session?.play?.b === b && !session.play.done && !session.final &&
      Number(session.c.gmlstate) === 2 && current(session);
  }
  R.modifiers('pass.released').add(ID, (_, ctx) => {
    if (!session || !liveBall(ctx.ball) || Number(ctx.ball.gmlstate) !== 3) return;
    const p = session.play;
    if (!p.kick && !p.returning && !p.pass) { snap(session, p); release(session, p); }
  });
  R.modifiers('catch.completed').add(ID, (_, ctx) => {
    if (session && liveBall(ctx.ball) && ctx.player?.gmloffense) catchMade(session, session.play, ctx.player);
  });
  R.modifiers('catch.breakup').add(ID, (_, ctx) => {
    if (session && liveBall(ctx.ball)) session.play.swat = true;
  });
  R.matchEnd.listen(ID, {before() { if (session && current(session)) fullTime(session); }});
  root.document?.addEventListener('visibilitychange', () => { if (root.document.hidden) exit(); });
  root.addEventListener?.('pagehide', exit);
  root.RBC27CollegeAnnouncers = {active: () => !!session, speaking: () => !!session?.audio.speaking?.(), lineup, resultKeys};
})(typeof window !== 'undefined' ? window : null);
