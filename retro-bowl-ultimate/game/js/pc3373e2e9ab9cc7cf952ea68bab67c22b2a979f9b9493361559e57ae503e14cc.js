/* The modern management deck for the mixed coach decision rotation.
 * dynasty/dilemmas.js owns the rotation (when a card shows, families and
 * cooldowns, follow-ups, saving); this file only registers cards with
 * RBC27CoachDecisions.add, so it changes nothing unless Coach Decisions and
 * Mixed Coach Decisions are both on.
 *
 * The stock cards are mostly "discipline a player or lose a coin". These are
 * the rest of the job: players who might leave through the portal, the
 * depth chart, NIL and the collective, the AD's expectations, other schools
 * calling, the press, and the team's energy across a season. Every card is
 * tied to something in the save (a player, last week's game, the seat, the
 * schedule) and only shows when that something is true.
 *
 * Portal pressure (K.unrest) is the lasting consequence most cards use: it
 * changes how likely a player is to enter the transfer portal after the
 * season, and its reason is what the portal screens show (portal-wants.js
 * WHY). Pressure from all cards on one player is capped at -.4..+.6.
 *
 * Each answer's numbers go in its EFFECT box (dilemmas.js effectRows: up
 * to two rows, e.g. [['spr_credit', -2], ['spr_attitude', 8]] or
 * [['AD', 2]]), and `on` puts the player's card or the team MORALE box
 * above it, like the native press interview. The message says what is
 * happening and what each answer means in words, with no numbers, and
 * fits the native 244-pixel box with names up to 12 letters (dilemmas.js
 * last()); tests/decision-cards.test.cjs checks every card. */
(function (root) {
  'use strict';
  var D = root && root.RBC27CoachDecisions;
  if (!D || !root.RBC27) return;
  var RBC27 = root.RBC27, K = D.kit, add = D.add, OWNER = 'dynasty/decision-cards';
  var POS = {1: 'QB', 2: 'RB', 3: 'TE', 4: 'WR', 5: 'OL', 6: 'DL', 7: 'LB', 8: 'DB', 9: 'S', 10: 'K'};
  var SKILL_AND_DEFENSE = [2, 3, 4, 6, 7, 8, 9];

  var STARTERS = {RB: 1, TE: 1, WR: 3, DL: 4, OLB: 2, MLB: 1, DB: 2, S: 2};
  function depthRole(p) {
    var role = String(K.get(p, 'rb_depth_pos') || '').toUpperCase();
    return role === 'CB' ? 'DB' : role || ({7: 'OLB'}[K.num(p, 'position')] || pos(p));
  }
  function pos(p) { return POS[K.num(p, 'position')] || 'player'; }
  function stars(p) { return K.num(p, 'starrating'); }
  function age(p) { return K.num(p, 'age'); }
  function each(ctx, f) { ctx.players.forEach(f); }
  function played(ctx) { return ctx.previous && ctx.previous.played; }
  function lost(ctx) { return played(ctx) && !ctx.previous.win && !ctx.previous.tie; }
  // Your players at one position in depth order (the roster list order),
  // healthy and not held out.
  function depth(ctx, position) {
    return ctx.players.filter(function (p) { return K.num(p, 'position') === position && K.available(ctx.master, p); });
  }
  function readyPlayers(ctx, test) {
    return ctx.players.filter(function (p) { return K.ready(ctx.master, p) && K.ref(p) && (!test || test(p)); });
  }
  function hours(ctx) { var pool = K.pool(ctx.master); return pool && pool.user ? Number(pool.user.bank) || 0 : -1; }
  function between(ctx, from, to) { return ctx.week >= from && ctx.week <= to; }

  // ---- Transfer portal and the roster ------------------------------------

  // Another school is working on one of your young starters. The portal
  // watch list (THIS WEEK) is checked first: the player you can already see
  // wavering is the one the rumor is about.
  add({id: 'tampering', family: 'portal',
    weight: function (s) { return s.phase === 'late' ? 2 : 1.3; },
    build: function (ctx) {
      var m = ctx.master;
      if (ctx.week < 4 || K.credits(m) < 2 || K.roll(m, 'tampering') >= .45) return null;
      var watch = K.portalWatch(m).map(function (w) { return w.ref; });
      var p = readyPlayers(ctx, function (p) { return age(p) <= 21 && stars(p) >= 3; }).sort(function (a, b) {
        return (watch.indexOf(K.ref(b)) >= 0) - (watch.indexOf(K.ref(a)) >= 0) || stars(b) - stars(a);
      })[0];
      if (!p) return null;
      return K.card('tampering', 'TAMPERING RUMORS', ['MEET WITH HIM', 'REPORT IT'],
        [[['spr_credit', -2], ['spr_attitude', 8]], [['AD', 2], ['spr_attitude', -5]]],
        'Word is a rival program has been talking to ' + K.last(p) + ' through a former teammate.\n\n' +
        'Meet with him and he is less likely to leave. Report it and he feels watched.', {person: p, on: [p, p]});
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master, p = d.person;
      if (left && K.spend(m, 2)) {
        K.morale(p, 8);
        K.unrest(m, p, -.15);
        K.news(m, 'You sat down with ' + K.last(p) + '. He says he is staying.');
      } else if (!left) {
        K.morale(p, -5);
        K.unrest(m, p, .15, 'tampered');
        K.news(m, 'The AD is looking into the tampering. AD trust ' + K.signed(K.trust(m, 'tampering', 2)) +
          '.\n' + K.last(p) + ' is not happy he was named.');
      }
    }
  });

  // A young backup is outplaying the starter in practice. Early season,
  // when depth charts are still settling.
  add({id: 'depthBattle', family: 'portal',
    weight: function (s) { return s.phase === 'early' ? 1.8 : 1; },
    build: function (ctx) {
      var m = ctx.master;
      if (!between(ctx, 2, 8) || K.roll(m, 'depthBattle') >= .6) return null;
      for (var i = 0; i < SKILL_AND_DEFENSE.length; i++) {
        var list = depth(ctx, SKILL_AND_DEFENSE[i]);
        var roles = [...new Set(list.map(depthRole))];
        for (var j = 0; j < roles.length; j++) {
          var label = roles[j], places = (root.rb_year1_counts || STARTERS)[label] || 0;
          var group = list.filter(function (p) { return depthRole(p) === label; });
          var a = group[places - 1], b = group[places];
          if (!a || !b || !K.ref(a) || !K.ref(b) || age(b) > 21 || stars(b) < stars(a) - .5) continue;
          return K.card('depthBattle', 'DEPTH CHART BATTLE', ['KEEP STARTER', 'START HIM'],
            [[['spr_attitude', 3]], [['spr_attitude', 8]]],
            K.last(b) + ' is outplaying ' + K.last(a) + ', your starting ' + pos(a) + '.\n\n' +
            'Keep the starter and ' + K.last(b) + ' wants a bigger role. Start ' + K.last(b) + ' and ' + K.last(a) + ' is upset.',
            {starter: a, challenger: b, on: [a, b]});
        }
      }
      return null;
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master, a = d.starter, b = d.challenger;
      if (left) {
        K.morale(a, 3);
        K.morale(b, -6);
        K.unrest(m, b, .1, 'role');
        K.news(m, K.last(a) + ' keeps the starting job. ' + K.last(b) + ' wants more.');
      } else if (K.swapDepth(m, a, b)) {
        K.morale(b, 8);
        K.morale(a, -8);
        K.unrest(m, a, .14, 'depth');
        K.news(m, K.last(b) + ' is your new starter. ' + K.last(a) + ' lost his spot.');
      }
    }
  });

  // A big game raises a young player's NIL value and agents notice. The
  // collective's money is recruiting hours here, the one budget the game has.
  function bigGame(p) {
    var position = K.num(p, 'position');
    if (position === 1) return K.num(p, 'stat_yards') >= 280 || K.num(p, 'stat_touchdowns') >= 3;
    if (position === 2) return K.num(p, 'stat_rush_yards') >= 120;
    if (position === 3 || position === 4) return K.num(p, 'stat_yards') >= 110;
    if (position >= 6 && position <= 9) return K.num(p, 'stat_sacks') >= 2 || K.num(p, 'stat_int') >= 2 || K.num(p, 'stat_tackles') >= 12;
    return false;
  }
  add({id: 'nilJump', family: 'portal', weight: function () { return 1.5; },
    build: function (ctx) {
      if (!played(ctx) || hours(ctx) < 10) return null;
      var p = readyPlayers(ctx, function (p) { return age(p) <= 21 && bigGame(p); })[0];
      if (!p) return null;
      return K.card('nilJump', 'HIS NIL VALUE JUMPED', ['COLLECTIVE PAYS', 'HOLD THE LINE'],
        [[['HRS', -10], ['spr_attitude', 6]], [['spr_attitude', -3]]],
        'After his big game, ' + K.last(p) + "'s NIL value jumped. Agents are calling.\n\n" +
        'If the collective pays from your recruiting money, he settles in. If not, he may test the portal.', {person: p, on: [p, p]});
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master, p = d.person;
      if (left) {
        K.hours(m, -10);
        K.morale(p, 6);
        K.unrest(m, p, -.15);
        K.news(m, 'The collective took care of ' + K.last(p) + '.');
      } else {
        K.morale(p, -3);
        K.unrest(m, p, .15, 'nil');
        K.news(m, K.last(p) + "'s camp is unhappy with his NIL deal.");
      }
    }
  });

  // A talented backup who has barely played.
  add({id: 'buried', family: 'portal',
    build: function (ctx) {
      var m = ctx.master;
      if (!between(ctx, 4, 11) || K.roll(m, 'buried') >= .5) return null;
      var p = ctx.players.find(function (p) {
        return K.ref(p) && [2, 3, 4, 7, 8, 9].includes(K.num(p, 'position')) && !K.get(p, 'kr') && K.get(p, 'backup') && K.available(m, p) && age(p) >= 19 && age(p) <= 21 &&
          stars(p) >= 3 && K.num(p, 'attitude') <= 72;
      });
      if (!p) return null;
      return K.card('buried', 'BURIED ON THE BENCH', ['MAKE RETURNER', 'BE HONEST'],
        [[['spr_attitude', 6]], [['spr_xp', 15], ['spr_attitude', -4]]],
        K.last(p) + ' has barely played and asked why he is not starting.\n\n' +
        'Name him kick returner and he is less likely to leave. Be honest and he works harder, but he may leave.', {person: p, on: [p, p]});
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master, p = d.person;
      if (left) {
        K.roster(m).forEach(function (q) { K.set(q, 'kr', q === p); });
        K.morale(p, 6);
        K.unrest(m, p, -.1);
      } else {
        K.xp(p, 15);
        K.morale(p, -4);
        K.unrest(m, p, .12, 'time');
      }
      K.news(m, left ? K.last(p) + ' is your kick returner.' : 'You told ' + K.last(p) + ' where he stands.');
    }
  });

  // The starting QB had a bad game in a loss and fans want the backup.
  // Same family as THE BACKUP QB WANTS IN, so the two never land together.
  add({id: 'qbStruggles', family: 'qb', weight: function () { return 1.5; },
    build: function (ctx) {
      if (!lost(ctx)) return null;
      var qbs = depth(ctx, 1), a = qbs[0], b = qbs[1], picks = a ? K.num(a, 'stat_int') : 0;
      if (!a || !b || !K.ref(a) || !K.ref(b)) return null;
      var bad = picks >= 2 || (K.num(a, 'stat_attempts') >= 8 && K.num(a, 'stat_yards') < 150);
      if (!bad) return null;
      return K.card('qbStruggles', 'FANS WANT THE BACKUP', ['STICK WITH HIM', 'OPEN THE JOB'],
        [[['spr_attitude', 6]], [['spr_xp', 10], ['spr_attitude', 8]]],
        K.last(a) + (picks >= 2 ? ' threw ' + picks + ' picks' : ' struggled') + ' in the loss, and fans want ' + K.last(b) + '.\n\n' +
        'Back your starter and the backup is let down. Open the job and the starter may lose faith in you.',
        {starter: a, backup: b, on: [a, b]});
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master;
      if (left) {
        K.morale(d.starter, 6);
        K.morale(d.backup, -4);
        K.unrest(m, d.backup, .06, 'qbRole');
        K.news(m, 'You backed ' + K.last(d.starter) + ' in front of the press.');
      } else {
        K.xp(d.starter, 10);
        K.xp(d.backup, 10);
        K.morale(d.backup, 8);
        K.morale(d.starter, -8);
        K.unrest(m, d.starter, .12, 'trust');
        K.news(m, 'The QB job is open. ' + K.last(d.starter) + ' did not take it well.');
      }
    }
  });

  // Late in the season the portal watch list (THIS WEEK) is the agenda:
  // exit meetings with the two most likely to leave, or let them decide.
  add({id: 'exitMeetings', family: 'portal', weight: function (s) { return s.phase === 'late' ? 2.2 : 0; },
    build: function (ctx) {
      var m = ctx.master;
      var two = K.portalWatch(m).map(function (w) { return K.find(m, w.ref); }).filter(Boolean).slice(0, 2);
      if (!two.length || K.credits(m) < 2) return null;
      var names = two.map(K.last).join(' and ');
      return K.card('exitMeetings', 'PORTAL SEASON IS CLOSE', ['MEET WITH THEM', 'LET THEM DECIDE'],
        [[['spr_credit', -2], ['spr_attitude', 6]], [['spr_xp', 8]]],
        'The portal opens after the season. ' + names + ' ' + (two.length > 1 ? 'are' : 'is') + ' the most likely to leave.\n\n' +
        'Exit meetings make ' + (two.length > 1 ? 'them' : 'him') + ' less likely to go. Or let them decide and keep the rest of the team focused.',
        {players: two, on: [two.length === 1 ? two[0] : null, null]});
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master;
      if (left && K.spend(m, 2)) {
        d.players.forEach(function (p) { K.morale(p, 6); K.unrest(m, p, -.12); });
        K.news(m, 'You held exit meetings before the portal opens.');
      } else if (!left) {
        each(ctx, function (p) { if (d.players.indexOf(p) < 0) K.xp(p, 8); });
      }
    }
  });

  // A top young player at a smaller program wonders about a bigger stage.
  add({id: 'biggerStage', family: 'portal',
    build: function (ctx) {
      var m = ctx.master, t = m.gmlmyteam, prestige = t && t !== -4 ? K.num(t, 'rb_nil_prestige') : 0;
      if (ctx.week < 5 || !prestige || prestige >= 60 || ctx.sit.pct >= .6 || K.credits(m) < 2) return null;
      var p = readyPlayers(ctx, function (p) { return age(p) <= 21 && stars(p) >= 4; })
        .sort(function (a, b) { return stars(b) - stars(a); })[0];
      if (!p) return null;
      return K.card('biggerStage', 'A BIGGER STAGE?', ['SELL THE PLAN', 'LET HIM LOOK'],
        [[['spr_credit', -2], ['spr_attitude', 8]], [['spr_attitude', 4]]],
        K.last(p) + ' is wondering if he belongs at a bigger program.\n\n' +
        'Sell him on your plan and he is less likely to leave. Let him look and he respects it, but he may transfer.', {person: p, on: [p, p]});
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master, p = d.person;
      if (left && K.spend(m, 2)) {
        K.morale(p, 8);
        K.unrest(m, p, -.15);
      } else if (!left) {
        K.morale(p, 4);
        K.unrest(m, p, .15, 'stage');
      }
    }
  });

  // A homesick freshman.
  add({id: 'homesick', family: 'portal',
    build: function (ctx) {
      var m = ctx.master;
      if (!between(ctx, 3, 9) || K.credits(m) < 1) return null;
      var p = ctx.players.find(function (p) { return K.ref(p) && age(p) <= 18 && K.num(p, 'attitude') <= 66 && K.num(p, 'condition') > 0; });
      if (!p) return null;
      return K.card('homesick', 'A HOMESICK FRESHMAN', ['CALL HOME', 'GIVE HIM SPACE'],
        [[['spr_credit', -1], ['spr_attitude', 10]], ['MAY LEAVE']],
        K.last(p) + ' is homesick and talks about a school closer to home.\n\n' +
        'Call his family and he is less likely to leave. Give him space and he may enter the portal.', {person: p, on: [p, p]});
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master, p = d.person;
      if (left && K.spend(m, 1)) {
        K.morale(p, 10);
        K.unrest(m, p, -.15);
        K.news(m, 'You called ' + K.last(p) + "'s family. He is settling in.");
      } else if (!left) {
        K.unrest(m, p, .12, 'home');
      }
    }
  });

  // A walk-on (recruiting marks rb_walk_on) who has
  // played his way into the rotation.
  add({id: 'walkOn', family: 'portal',
    build: function (ctx) {
      var m = ctx.master;
      if (ctx.week < 4 || K.credits(m) < 3) return null;
      var p = ctx.players.find(function (p) {
        return K.ref(p) && K.get(p, 'rb_walk_on') && K.available(m, p) && K.num(p, 'season_games') >= 2;
      });
      if (!p) return null;
      return K.card('walkOn', 'THE WALK-ON EARNED IT', ['SCHOLARSHIP', 'NOT YET'],
        [[['spr_credit', -3], ['spr_attitude', 15]], [['spr_attitude', -5]]],
        K.last(p) + ', a walk-on, has earned a scholarship. The locker room agrees.\n\n' +
        'Make him wait and he may look for a school that will pay.', {person: p, on: [p, p]});
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master, p = d.person;
      if (left && K.spend(m, 3)) {
        K.set(p, 'rb_walk_on', 0);
        each(ctx, function (q) { K.morale(q, q === p ? 15 : 2); });
        K.unrest(m, p, -.2);
        K.news(m, K.last(p) + ' is on scholarship. The team celebrated with him.');
      } else if (!left) {
        K.morale(p, -5);
        K.unrest(m, p, .1, 'role');
      }
    }
  });

  // ---- Money: the collective, facilities and the budget ----------------------

  // The collective can keep one wavering player or fund recruiting.
  add({id: 'collective', family: 'money', weight: function (s) { return s.phase === 'late' ? 1.8 : 1.2; },
    build: function (ctx) {
      var m = ctx.master;
      if (ctx.week < 5 || hours(ctx) < 0) return null;
      var top = K.portalWatch(m).filter(function (w) { return w.chance >= .2; })[0], p = top && K.find(m, top.ref);
      if (!p) return null;
      return K.card('collective', 'THE COLLECTIVE IS SHORT', ['KEEP HIM', 'RECRUITING'],
        [[['spr_attitude', 6]], [['HRS', 12]]],
        'The collective can cover one thing. ' + K.last(p) + ' is on your portal watch.\n\n' +
        'Keep him and he is much less likely to leave. Fund recruiting and he may look for a better deal.', {person: p, on: [p, null]});
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master, p = d.person;
      if (left) {
        K.morale(p, 6);
        K.unrest(m, p, -.2);
        K.news(m, 'The collective put its money into keeping ' + K.last(p) + '.');
      } else {
        K.hours(m, 12);
        K.unrest(m, p, .1, 'nil');
        K.news(m, 'The collective funded recruiting. ' + K.last(p) + ' noticed.');
      }
    }
  });

  add({id: 'facility', family: 'money',
    build: function (ctx) {
      if (!played(ctx) || !ctx.previous.win || !(ctx.sit.winStreak >= 3 || ctx.previous.ranked)) return null;
      return K.card('facility', 'FACILITY UPGRADE', ['WEIGHT ROOM', 'PLAYER LOUNGE'],
        [[['spr_xp', 10]], [['spr_attitude', 5]]],
        'After the win, the school approved an upgrade. A weight room improves skills. A lounge boosts morale.', {on: [null, 'team']});
    },
    apply: function (ctx, K, d, left) {
      each(ctx, function (p) { if (left) K.xp(p, 10); else K.morale(p, 5); });
      K.news(ctx.master, 'The new ' + (left ? 'weight room' : 'player lounge') + ' is open.');
    }
  });

  // Losing costs money: the AD trims the budget, and you choose where.
  add({id: 'budgetCut', family: 'money', weight: function (s) { return 1 + s.heat; },
    build: function (ctx) {
      var s = ctx.sit;
      if (s.games < 4 || !(s.loseStreak >= 2 || s.pct < .4) || hours(ctx) < 12) return null;
      return K.card('budgetCut', 'BUDGET CUTS', ['CUT TRAVEL', 'CUT RECRUITING'],
        [[['spr_nrg', -4]], [['HRS', -12]]],
        'The AD is cutting the football budget after the losses. Something has to go.\n\n' +
        'Cut travel and the team rides a long bus. Cut recruiting and you lose hours this week.');
    },
    apply: function (ctx, K, d, left) {
      if (left) each(ctx, function (p) { K.condition(p, -4); });
      else K.hours(ctx.master, -12);
      K.news(ctx.master, 'Budget cuts: ' + (left ? 'the team rides the bus.' : 'recruiting hours were cut.'));
    }
  });

  // Your best young player has a paid NIL appearance during practice.
  add({id: 'nilShoot', family: 'money',
    build: function (ctx) {
      var m = ctx.master;
      if (ctx.week < 3 || K.roll(m, 'nilShoot') >= .35) return null;
      var p = readyPlayers(ctx, function (p) { return age(p) <= 21 && stars(p) >= 4; })
        .sort(function (a, b) { return stars(b) - stars(a); })[0];
      if (!p) return null;
      return K.card('nilShoot', 'AN NIL SHOOT', ['LET HIM GO', 'PRACTICE FIRST'],
        [[['spr_attitude', 8]], [['spr_xp', 10], ['spr_attitude', -6]]],
        K.last(p) + ' has a paid NIL shoot during Thursday practice. He wants the money.', {person: p, on: [p, p]});
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master, p = d.person;
      if (left) {
        K.morale(p, 8);
        K.unrest(m, p, -.05);
      } else {
        K.xp(p, 10);
        K.morale(p, -6);
        K.unrest(m, p, .08, 'nil');
      }
    }
  });

  // ---- The AD and your job ----------------------------------------------

  add({id: 'guarantee', family: 'job', repeat: 3, weight: function () { return 2; },
    build: function (ctx) {
      if (!ctx.sit.rivalry) return null;
      return K.card('guarantee', 'GUARANTEE A WIN?', ['GUARANTEE IT', 'STAY QUIET'],
        [[['spr_fans', 4], ['AD', '+3/-5']], [['spr_xp', 8]]],
        'Reporters want you to guarantee a win against your rival this week.\n\n' +
        'Guarantee it and the AD holds you to it: trust if you win, a hit if you lose.');
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master;
      if (left) {
        K.fans(m, 4);
        K.bet(m, 'guarantee-' + ctx.week, ctx.week, 3, -5, 'You guaranteed the rivalry win.');
        K.news(m, 'You guaranteed a win. The AD will remember.');
      } else each(ctx, function (p) { K.xp(p, 8); });
    }
  });

  // On a hot seat, the AD points at one game.
  add({id: 'mustWin', family: 'job', repeat: 4, weight: function (s) { return 1 + 2 * s.heat; },
    build: function (ctx) {
      if (ctx.sit.heat < .5 || ctx.sit.rivalry || !between(ctx, 4, ctx.lastWeek)) return null;
      return K.card('mustWin', 'THIS ONE MATTERS', ['PROMISE A WIN', 'ASK FOR TIME'],
        [[['AD', '+4/-6']], [['AD', -2], ['spr_attitude', 3]]],
        'The AD says this game matters for your future here.\n\n' +
        'Promise a win and the AD holds you to it. Ask for time and the team plays looser.', {on: [null, 'team']});
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master;
      if (left) {
        K.bet(m, 'mustWin-' + ctx.week, ctx.week, 4, -6, 'You promised the AD a win.');
      } else {
        each(ctx, function (p) { K.morale(p, 3); });
        K.news(m, 'You asked the AD for time. AD trust ' + K.signed(K.trust(m, 'mustWin-time', -2)) + '.');
      }
    }
  });

  // A bigger school on the hot seat wants to talk while you're winning. A
  // job call (dilemmas.js kit.takeCalls / kit.pledge), the same answer as
  // the COACHING RUMORS card, so only one of the two shows a season.
  add({id: 'interview', family: 'job', weight: function (s) { return 1 + Math.min(2, s.winStreak / 2); },
    build: function (ctx) {
      var s = ctx.sit, job = K.jobCall(ctx.master);
      if (ctx.week < 6 || !(s.winStreak >= 3 || s.ranked) || !job) return null;
      return K.card('interview', 'A BIGGER JOB CALLS', ['TAKE THE CALL', 'SHUT IT DOWN'],
        [[['AD', -2], ['spr_attitude', -4]], [['AD', 2], ['spr_attitude', 3]]],
        'A bigger school wants to talk: ' + job.name + '.\n\n' +
        'Take the call for an extra job application, but recruits will hear. Shut it down and you are expected to stay.',
        {job: job, on: ['team', 'team']});
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master;
      if (left) {
        if (!K.takeCalls(m, d.job)) return;
        each(ctx, function (p) { K.morale(p, -4); });
      } else {
        if (!K.pledge(m, d.job)) return;
        ctx.data.loyal = true;
        each(ctx, function (p) { K.morale(p, 3); });
        K.news(m, 'You said you are staying. AD trust ' + K.signed(K.trust(m, 'interview', 2)) + '.');
      }
    }
  });

  // A winning season brings an extension offer. There is no contract
  // length in the job system, so signing is AD trust and fewer calls from
  // other schools; waiting keeps you on the market.
  add({id: 'extension', family: 'job',
    build: function (ctx) {
      var s = ctx.sit, J = root.RBC27JobSecurity;
      if (!J || !J.seat || s.games < 5 || s.pct < .65 || s.heat >= .35) return null;
      return K.card('extension', 'AN EXTENSION OFFER', ['SIGN IT', 'WAIT'],
        [[['AD', 3], ['spr_attitude', 3]], [['AD', -1]]],
        'The AD offers you a contract extension.\n\n' +
        'Sign it and fewer schools come calling. Wait and you keep your options open.', {on: ['team', null]});
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master;
      if (left) {
        ctx.data.signed = true;
        each(ctx, function (p) { K.morale(p, 3); });
        K.news(m, 'You signed the extension. AD trust ' + K.signed(K.trust(m, 'extension', 3)) + '.');
      } else {
        ctx.data.waiting = true;
        K.news(m, 'You held off on the extension. AD trust ' + K.signed(K.trust(m, 'extension', -1)) + '.');
      }
    }
  });
  // How the answers above change this season's offers at every school.
  // Taking the call is a job call (dilemmas.js): a 4th application and
  // better odds at the school that called, not here.
  var OFFER = {waiting: .05, loyal: -.05, signed: -.1};
  RBC27.modifiers('coachJobs.offerChance').add(OWNER, function (value, ctx) {
    if (!(value > 0)) return;
    var change = 0;
    [K.data(ctx.master, 'interview'), K.data(ctx.master, 'extension')].forEach(function (data) {
      if (data) Object.keys(OFFER).forEach(function (k) { if (data[k]) change += OFFER[k]; });
    });
    if (change) return Math.max(0, Math.min(1, value + change));
  });

  // ---- The press, the fans and morale ------------------------------------

  add({id: 'press', family: 'media', weight: function (s) { return s.loseStreak >= 2 ? 1.8 : 1.2; },
    build: function (ctx) {
      if (!lost(ctx)) return null;
      return K.card('press', 'AFTER THE LOSS', ['TAKE THE BLAME', 'CALL THEM OUT'],
        [[['spr_attitude', 4], ['AD', -1]], [['spr_xp', 10], ['spr_attitude', -3]]],
        'Reporters ask what went wrong in the loss.', {on: ['team', 'team']});
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master;
      if (left) {
        each(ctx, function (p) { K.morale(p, 4); });
        K.trust(m, 'press-blame', -1);
      } else each(ctx, function (p) { K.xp(p, 10); K.morale(p, -3); });
    }
  });

  add({id: 'ranked', family: 'media', weight: function () { return 1.5; },
    build: function (ctx) {
      if (!ctx.sit.ranked) return null;
      return K.card('ranked', 'YOU ARE RANKED', ['STAY HUMBLE', 'ENJOY IT'],
        [[['spr_xp', 10]], [['spr_fans', 5], ['spr_attitude', 4]]],
        'Your team is ranked #' + ctx.sit.rank + '. The campus is buzzing.', {on: [null, 'team']});
    },
    apply: function (ctx, K, d, left) {
      if (left) each(ctx, function (p) { K.xp(p, 10); });
      else {
        K.fans(ctx.master, 5);
        each(ctx, function (p) { K.morale(p, 4); });
      }
    }
  });

  // An unhappy player complains in public. Shares the discipline family
  // with the stock-style MISSED TEAM MEETING card.
  add({id: 'post', family: 'discipline',
    build: function (ctx) {
      var m = ctx.master;
      if (ctx.week < 3 || K.roll(m, 'post') >= .35) return null;
      var p = readyPlayers(ctx, function (p) { return K.num(p, 'position') !== 1 && K.num(p, 'attitude') <= 68; })[0];
      if (!p) return null;
      return K.card('post', 'A POST GOES VIRAL', ['SIT HIM', 'TALK IT OUT'],
        [[['spr_attitude', -6], ['AD', 1]], [['spr_attitude', 3], ['spr_fans', -3]]],
        K.last(p) + ' posted a complaint about his role. It is all over the internet.\n\n' +
        'Sit him and he misses this game.', {person: p, on: [p, p]});
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master, p = d.person;
      if (left) {
        K.sit(m, p, 'SUSPENDED');
        K.morale(p, -6);
        K.unrest(m, p, .06, 'role');
        K.trust(m, 'post', 1);
        K.news(m, K.last(p) + ' sits this week for the post.');
      } else {
        K.morale(p, 3);
        K.fans(m, -3);
      }
    }
  });

  // A night game this week (gameday/night-games.js decides, with the same
  // roll the prematch screen shows).
  add({id: 'primeTime', family: 'media', weight: function () { return 1.5; },
    build: function (ctx) {
      var N = root.RBC27Night, f = ctx.fixture, m = ctx.master, team = root.gml_Script_s_get_team_by_id;
      if (!N || !N.upcoming || !f || typeof team !== 'function') return null;
      var away = team(m, m, K.get(f, 'away_team')), home = team(m, m, K.get(f, 'home_team'));
      if (!away || away === -4 || !home || home === -4 || N.upcoming(m, away, home) !== 'night') return null;
      return K.card('primeTime', 'UNDER THE LIGHTS', ['EMBRACE IT', 'TUNE IT OUT'],
        [[['spr_fans', 5], ['spr_nrg', -4]], [['spr_xp', 8]]],
        'You play under the lights this week. Embrace the spotlight, or keep the week normal.');
    },
    apply: function (ctx, K, d, left) {
      if (left) {
        K.fans(ctx.master, 5);
        each(ctx, function (p) { K.condition(p, -4); });
      } else each(ctx, function (p) { K.xp(p, 8); });
    }
  });

  add({id: 'homecoming', family: 'event',
    build: function (ctx) {
      var m = ctx.master;
      if (!ctx.sit.home || ctx.sit.rivalry || !between(ctx, 4, ctx.lastWeek - 2) || K.roll(m, 'homecoming') >= .4) return null;
      return K.card('homecoming', 'HOMECOMING WEEK', ['GO ALL OUT', 'KEEP IT NORMAL'],
        [[['spr_fans', 6], ['spr_attitude', 2]], [['spr_xp', 8]]],
        'It is homecoming week. Alumni and boosters are in town.', {on: ['team', null]});
    },
    apply: function (ctx, K, d, left) {
      if (left) {
        K.fans(ctx.master, 6);
        each(ctx, function (p) { K.morale(p, 2); });
      } else each(ctx, function (p) { K.xp(p, 8); });
    }
  });

  // ---- Energy across a season --------------------------------------------

  add({id: 'fullPads', family: 'energy',
    build: function (ctx) {
      if (!lost(ctx)) return null;
      return K.card('fullPads', 'A HARD WEEK?', ['FULL PADS', 'WALKTHROUGHS'],
        [[['spr_xp', 14], ['spr_nrg', -8]], [['spr_nrg', 8]]],
        'After the loss, your staff wants a hard week of practice.');
    },
    apply: function (ctx, K, d, left) {
      each(ctx, function (p) { if (left) { K.xp(p, 14); K.condition(p, -8); } else K.condition(p, 8); });
    }
  });

  add({id: 'flu', family: 'energy', repeat: 5, weight: function (s) { return s.phase === 'early' ? .6 : 1; },
    build: function (ctx) {
      var m = ctx.master;
      if (ctx.week < 3 || K.roll(m, 'flu') >= .25) return null;
      var sick = readyPlayers(ctx, function (p) { return K.num(p, 'position') !== 1; })
        .sort(function (a, b) { return K.roll(m, 'flu' + K.ref(a)) - K.roll(m, 'flu' + K.ref(b)); }).slice(0, 2);
      if (sick.length < 2) return null;
      return K.card('flu', 'A FLU IS GOING AROUND', ['SIT THEM', 'PLAY THEM'],
        [['BOTH SIT'], [['spr_nrg', -15]]],
        'A flu is going around. ' + K.last(sick[0]) + ' and ' + K.last(sick[1]) + ' are sick.\n\n' +
        'Sit them and they miss this game, or play them tired.', {players: sick});
    },
    apply: function (ctx, K, d, left) {
      d.players.forEach(function (p) {
        if (left) K.sit(ctx.master, p, 'SICK');
        else K.condition(p, -15);
      });
    }
  });

  // A second away game in a row.
  add({id: 'roadTrip', family: 'energy',
    build: function (ctx) {
      var m = ctx.master, f = ctx.fixture;
      if (!f || ctx.sit.home || K.get(f, 'neutral_site') || !played(ctx) || ctx.previous.home !== false || K.credits(m) < 2) return null;
      return K.card('roadTrip', 'ANOTHER ROAD TRIP', ['FLY EARLY', 'NORMAL TRIP'],
        [[['spr_credit', -2], ['spr_nrg', 6]], [['spr_nrg', -4]]],
        'Your second road trip in a row. The team is tired.');
    },
    apply: function (ctx, K, d, left) {
      var paid = left && K.spend(ctx.master, 2);
      each(ctx, function (p) { K.condition(p, paid ? 6 : left ? 0 : -4); });
    }
  });

  // ---- One-offs ----------------------------------------------------------

  // Grades: a tutor now, or a chance he misses next week's game.
  add({id: 'academics', family: 'event',
    build: function (ctx) {
      var m = ctx.master;
      if (!between(ctx, 3, ctx.lastWeek - 1) || K.credits(m) < 2 || K.roll(m, 'academics') >= .3) return null;
      var p = readyPlayers(ctx, function (p) { return age(p) <= 21; })[0];
      if (!p) return null;
      return K.card('academics', 'BEHIND IN CLASS', ['GET A TUTOR', 'TRUST HIM'],
        [[['spr_credit', -2]], ['MAY SIT']],
        K.last(p) + ' is behind in class and could be ruled ineligible.\n\n' +
        'Get him a tutor, or trust him. If you trust him, there is a chance he misses next week\'s game.', {person: p, on: [p, p]});
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master, p = d.person;
      if (left && K.spend(m, 2)) K.news(m, K.last(p) + "'s grades are back on track.");
      else if (!left && K.roll(m, 'grades') < .5) {
        K.sit(m, p, 'ACADEMICS', ctx.week + 1);
        K.news(m, K.last(p) + ' was ruled ineligible for next week.');
      } else if (!left) {
        K.morale(p, 4);
        K.news(m, K.last(p) + ' passed his exams. He appreciated the trust.');
      }
    }
  });

  // Another school wants one of your coordinators as its head coach. The
  // contract field is the real consequence: a deal at 1 year ends after the
  // season (and can bring the COORDINATOR INTERVIEW card).
  add({id: 'poach', family: 'staff',
    build: function (ctx) {
      var m = ctx.master, get = root.gml_Script_s_get_staff;
      if (ctx.week < 6 || typeof get !== 'function' || !m.gmlstafflist || K.credits(m) < 4 || K.roll(m, 'poach') >= .25) return null;
      var role = [102, 101].find(function (r) {
        var c = get(m, m, r);
        return c && c !== -4 && root.ds_exists(c, 1) && K.num(c, 'contract') >= 2;
      });
      if (!role) return null;
      var coach = get(m, m, role);
      return K.card('poach', 'YOUR ' + (role === 102 ? 'OC' : 'DC') + ' IS WANTED', ['MATCH IT', 'WISH HIM LUCK'],
        [[['spr_credit', -4]], ['LEAVES']],
        'A school wants to hire your ' + (role === 102 ? 'OC' : 'DC') + ', ' + K.last(coach) + ', as its head coach.\n\n' +
        'Match it to add a year to his contract. Otherwise he leaves after the season.',
        {person: coach, on: [coach, null]});
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master, c = d.person;
      if (left && K.spend(m, 4)) {
        K.set(c, 'contract', K.num(c, 'contract') + 1);
        K.news(m, K.last(c) + ' is staying. His contract grew by a year.');
      } else if (!left) {
        K.set(c, 'contract', 1);
        K.news(m, K.last(c) + ' will leave after the season.');
        // With coordinator jobs on, he takes a real opening in the carousel.
        if (root.RBC27Coaches && root.RBC27Coaches.coordinatorLeaves) root.RBC27Coaches.coordinatorLeaves(m, c);
      }
    }
  });

  add({id: 'fight', family: 'discipline',
    build: function (ctx) {
      var m = ctx.master;
      if (ctx.week < 3 || K.roll(m, 'fight') >= .2) return null;
      var two = readyPlayers(ctx, function (p) { return K.num(p, 'position') !== 1 && K.num(p, 'attitude') <= 70; }).slice(0, 2);
      if (two.length < 2) return null;
      return K.card('fight', 'A FIGHT AT PRACTICE', ['SIT BOTH', 'TEAM MEETING'],
        [[['AD', 2], 'BOTH SIT'], [['spr_attitude', -2]]],
        K.last(two[0]) + ' and ' + K.last(two[1]) + ' got into a fight at practice.\n\n' +
        'Sit both for this game and the team sees you mean it. A team meeting may leave both looking around.',
        {players: two, on: [null, 'team']});
    },
    apply: function (ctx, K, d, left) {
      var m = ctx.master;
      if (left) {
        d.players.forEach(function (p) { K.sit(m, p, 'SUSPENDED'); K.morale(p, -4); });
        K.trust(m, 'fight', 2);
      } else {
        each(ctx, function (p) { K.morale(p, -2); });
        d.players.forEach(function (p) { K.unrest(m, p, .06, 'morale'); });
      }
    }
  });
})(typeof window !== 'undefined' ? window : null);
