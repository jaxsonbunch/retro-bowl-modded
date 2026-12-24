/* Offline recruit gem traits. The roster stores the rarity and optional
 * specialization. Gameplay owners apply the traits through their modifiers. */
(function (root) {
  'use strict';
  var R = root.RBC27, ID = 'recruitGems', KEY = 'rb_recruit_gem';
  var tiers = [
    {id: 'rare', name: 'RARE GEM', level: 0, bonus: 1, cap: 10, roll: 'gemRareRate'},
    {id: 'elite', name: 'ELITE GEM', level: 1, bonus: 1, cap: 11, roll: 'gemEliteRate'},
    {id: 'generational', name: 'GENERATIONAL GEM', level: 2, bonus: 2, cap: 12, roll: 'gemGenerationalRate'}
  ];
  var traits = {
    QB: {id: 'arm', attribute: 'strength', label: 'ARM STRENGTH'},
    RB: {id: 'stiff', label: 'STIFF ARM'},
    WR: {id: 'speed', attribute: 'speed', label: 'SPEEDSTER', overCap: true},
    TE: {id: 'reach', label: 'CATCH WINDOW'},
    OL: {id: 'hold', label: 'IRON WALL'},
    DL: {id: 'shed', label: 'BLOCK SHED'},
    OLB: {id: 'edge', label: 'SET THE EDGE'},
    MLB: {id: 'finish', label: 'SURE TACKLE'},
    DB: {id: 'break', label: 'BALL HAWK'},
    S: {id: 'angle', label: 'LAST LINE'},
    K: {id: 'sweep', label: 'SLOW SWEEP'},
    P: {id: 'pin', label: 'PINPOINT'}
  };
  var qbTraits = {laser:{id:'laser', label:'LASER'}, escape:{id:'escape', label:'ESCAPE ARTIST'}};
  var alternatives = {
    WR: {id: 'hands', label: 'SURE HANDS'},
    TE: {id: 'block', label: 'LEAD BLOCKER'}
  };
  var pixels = ['..#####..','.#hyyyG#.','#hhyyyGG#','#yyyGGGo#','.#yGGoo#.','..#Goo#..','...#o#...','....#....'];
  var cssColours = {'#': '#171115', h: '#fff5ac', y: '#ffe052', G: '#e4a32c', o: '#aa6817'};
  var colours = {};
  Object.keys(cssColours).forEach(function (pixel) {
    var rgb = parseInt(cssColours[pixel].slice(1), 16);
    colours[pixel] = ((rgb & 255) << 16) | (rgb & 0xff00) | (rgb >> 16);
  });
  var sprite = '<svg width="100%" height="100%" viewBox="0 0 9 8" shape-rendering="crispEdges" aria-hidden="true">' +
    pixels.map(function (row, y) {
      return row.split('').map(function (pixel, x) {
        return cssColours[pixel] ? '<rect x="' + x + '" y="' + y + '" width="1" height="1" fill="' + cssColours[pixel] + '"/>' : '';
      }).join('');
    }).join('') + '</svg>';

  var tuning = {gemRareRate: .026, gemEliteRate: .008, gemGenerationalRate: .002, gemDroughtYears: 8,
    laserPace: [.05, .09, .14], escapeBurst: [.10, .17, .24],
    escapeDistance: [44, 60, 80], escapeSteps: [34, 38, 42], escapePerDrive: [1, 1, 1],
    simEdge: [.18, .29, .43], simQbWeight: 1.35, simSpecialistWeight: .7, simTeamCap: 1.0,
    releaseBurst: [.035, .07, .11], catchReach: [1, 2, 3], handsPerDrive: [0, 1, 2],
    stiffPerDrive: [0, 1, 4], stiffPerCarry: [1, 1, 2], rareTrigger: .4, blockHold: [.07, .12, .19],
    shedStrength: [.06, .11, .17], tackleFinish: [.04, .07, .12], pursuitAngle: [.12, .22, .35],
    breakReach: [1, 1.5, 2.5], sweepSpeed: [.8, .68, .58], cpuKickYards: [2, 3, 4], onsideBonus: [3, 5, 8],
    puntDepth: [15, 12, 10], puntRange: [3, 6, 10]};
  R.knobs('New features (test)', [{key: ID, label: 'Recruit Gems', toggle: true, on: true}]);
  R.knobs('Recruiting + portal', [
    {key: 'gemRareRate', label: 'Rare gem chance', base: tuning.gemRareRate, min: 0, max: .1, step: .001},
    {key: 'gemEliteRate', label: 'Elite gem chance', base: tuning.gemEliteRate, min: 0, max: .1, step: .001},
    {key: 'gemGenerationalRate', label: 'Generational gem chance', base: tuning.gemGenerationalRate, min: 0, max: .1, step: .001}
  ]);
  R.feature({id: ID, area: 'dynasty', name: 'Recruit Gems', default: true, online: 'off', tuning: tuning});
  function collegeDynasty(m) {
    return !!(m && m.gmlco_mode && !m.gmlqb_mode && !m.rbHS && !(root.global && root.global.gmlexhibition));
  }
  function active(m) {
    return collegeDynasty(m) && R.on(ID);
  }
  function pick(pos, stars, roll, variantRoll) {
    if (!traits[pos]) return '';
    var edge = 0;
    for (var i = tiers.length - 1; i >= 0; i--) {
      var tier = tiers[i];
      if (stars < i + 2) continue;
      edge += R.value(ID, tier.roll);
      if (roll < edge) {
        if (pos === 'QB') return tier.id + (variantRoll < .5 ? ':escape' : ':laser');
        return tier.id + (alternatives[pos] && variantRoll < .35 ? ':' + alternatives[pos].id : '');
      }
    }
    return '';
  }
  // Stagger the safety net by save seed. A class that naturally rolls
  // a Generational gem keeps its ordinary outcome. Pick among the eligible
  // players most interested in this school without changing any interest.
  function seedClass(pool, hash) {
    var interval = R.value(ID, 'gemDroughtYears');
    if (!R.value(ID, 'gemGenerationalRate') || (pool.year + hash(pool.seed + ':gem-window')) % interval ||
        pool.prospects.some(function (p) { return /^generational(?::|$)/.test(p.gem); })) return;
    var eligible = pool.prospects.filter(function (p) { return p.stars >= 4 && traits[p.pos]; });
    if (!eligible.length) return;
    var best = eligible.reduce(function (interest,p) { return Math.max(interest,p.user); },0);
    var candidates = eligible.filter(function (p) { return p.user >= best - 3; });
    var chosen = candidates[hash(pool.seed + ':' + pool.year + ':gem-lead') % candidates.length];
    var variant = hash(pool.seed + ':' + chosen.id + ':' + pool.year + ':gem-trait') / 4294967296;
    chosen.gem = pick(chosen.pos, chosen.stars, 0, variant);
  }
  function info(pos, id) {
    var parts = String(id || '').split(':');
    var tier = tiers.find(function (entry) { return entry.id === parts[0]; });
    if (!tier || !traits[pos]) return null;
    var alt = pos === 'QB' ? qbTraits[parts[1]] : alternatives[pos];
    if (parts[1] && (!alt || alt.id !== parts[1])) return null;
    return {tier: tier, trait: parts[1] ? alt : traits[pos]};
  }
  function effective(value, gem, attribute) {
    if (!gem || gem.trait.attribute !== attribute || !(value > 0)) return value;
    // The native receiver's acceleration consumes the uncapped reading.
    // Blocking, defense and special teams still use calibrated 10-point inputs.
    var cap = gem.trait.overCap ? gem.tier.cap : 10;
    return value >= cap ? value : Math.min(cap, value + gem.tier.bonus);
  }
  function get(map, field) { return root.ds_map_find_value(map, field); }
  // Debug assignments belong to this runtime and this roster only. Do
  // not write rb_recruit_gem or grant gems to the recruiting pool.
  var testAssignments = new Map(), testMaster, testRoster, testTeam;
  var nativeRoles = {1:'QB', 2:'RB', 3:'TE', 4:'WR', 5:'OL', 6:'DL', 7:'OLB', 8:'DB', 9:'S', 10:'K'};
  function testRole(map) {
    return get(map,'rb_depth_pos') || nativeRoles[Number(get(map,'position'))];
  }
  function clearTests() {
    testAssignments.forEach(function (_, map) { drives.delete(map); });
    testAssignments.clear();
    testMaster = testRoster = testTeam = null;
  }
  if (R.saveFields) R.saveFields.add('recruitGemTestSession', {fresh:clearTests, load:clearTests});
  function testAllowed(m) {
    if (!collegeDynasty(m) || R.online() || !root.RBC27Knobs || !root.RBC27Knobs.debug) return false;
    if (testMaster !== m || testRoster !== m.gmlroster || testTeam !== m.gmlmyteam_id) {
      clearTests();
      testMaster = m; testRoster = m.gmlroster; testTeam = m.gmlmyteam_id;
    }
    return !!testRoster && testRoster !== -4;
  }
  function playerKey(map) {
    return [get(map,'rb_dynasty_id'), get(map,'fname'), get(map,'lname'), testRole(map)].join('|');
  }
  function testAssignment(map) {
    var entry = testAssignments.get(map);
    return entry && entry.key === playerKey(map) ? entry.id : '';
  }
  function rosterChoices() {
    var m = R.master();
    if (!testAllowed(m) || !root.ds_exists(testRoster, 2)) return [];
    var players = [];
    for (var i = 0; i < root.ds_list_size(testRoster); i++) {
      var map = root.ds_list_find_value(testRoster, i);
      if (!map || map === -4 || !root.ds_exists(map, 1) || !traits[testRole(map)]) continue;
      var role = testRole(map), name = [get(map,'fname'),get(map,'lname')].filter(Boolean).join(' ');
      var variants = role === 'QB' ? [qbTraits.laser, qbTraits.escape] :
        alternatives[role] ? [traits[role], alternatives[role]] : [traits[role]];
      players.push({slot:i, key:playerKey(map), name:role + ' · ' + (name || 'Player ' + (i+1)), assigned:testAssignment(map),
        options:variants.map(function (trait) {
          return {id:trait === traits[role] ? '' : trait.id, name:trait.label};
        })});
    }
    return players;
  }
  function setTestGem(slot, id, key) {
    var player = rosterChoices().find(function (p) { return p.slot === slot && p.key === key; });
    if (!player) return false;
    var map = root.ds_list_find_value(testRoster, slot);
    if (!id) {
      if (!testAssignments.delete(map)) return false;
      drives.delete(map);
      return true;
    }
    var pieces = id.split(':');
    if (pieces.length > 2 || !info(testRole(map), id) ||
        !player.options.some(function (option) { return option.id === (pieces[1] || ''); })) return false;
    testAssignments.set(map, {id:id,key:playerKey(map)});
    drives.delete(map);
    return true;
  }
  function hasLiveGems() {
    var m = R.master();
    return active(m) || testAssignments.size > 0 && testAllowed(m);
  }
  function fromMap(map) {
    if (!map || map === -4) return null;
    var m = R.master();
    var testId = testAssignments.has(map) && testAllowed(m) && testAssignment(map);
    if (testId) return info(testRole(map), testId);
    var id = active(m) && get(map, KEY);
    return id ? info(get(map, 'rb_depth_pos'), id) : null;
  }
  function label(gem) { return gem.tier.name + ' · ' + gem.trait.label; }
  function drawProfile(inst, other, map) {
    var gem = fromMap(map);
    if (!gem) return;
    pixels.forEach(function (row, y) {
      row.split('').forEach(function (pixel, x) {
        if (!colours[pixel]) return;
        root.draw_set_color(colours[pixel]);
        root.draw_point(40 + x, 127 + y);
      });
    });
    var attribute = gem.trait.attribute;
    var current = attribute && effective(Number(get(map, attribute)), gem, attribute);
    var maximum = attribute && effective(Number(get(map, 'max_' + attribute)), gem, attribute);
    var stats = current > 0 && maximum > 0 ? ' ' + current + '/' + (current > 10 ? 10 : maximum) : '';
    var tier = gem.tier.id === 'generational' ? 'GEN' : gem.tier.id.toUpperCase();
    var trait = gem.trait.label.replace('ARM STRENGTH', 'ARM');
    root.draw_set_color(0x64d6ff);
    root.draw_set_halign(0);
    root.draw_set_valign(1);
    root.gml_Script_draw_hd_text(inst, other, 52, 131, tier + ' ' + trait + stats);
  }

  // Keep the native getter for menus and level-ups. Match setup and physics
  // get the effective rating, including the two points above the usual cap.
  R.hook('s_get_attribute', ID, function (native) {
    return function (inst, other, map, attribute) {
      var base = native.apply(this, arguments);
      if (!map || map === -4 || !(base > 0) || !R.controller() || !hasLiveGems()) return base;
      var gem = fromMap(map);
      return R.modifiers('ratings.matchAttribute').apply(effective(base, gem, attribute),
        {inst:inst, map:map, attribute:attribute});
    };
  });
  function amount(gem, key) { return R.value(ID, key)[gem.tier.level]; }
  function matching(p, id, match) {
    if (!p || !match || !hasLiveGems()) return null;
    var gem = fromMap(p.gmlpmap);
    return gem && gem.trait.id === id ? gem : null;
  }
  function playerTeam(p, match) {
    var offense = Number(match.gmlpossession);
    return (p.gmloffense ? offense : 1 - offense) === Number(match.gmlhuman_team);
  }
  var matchSeen, drives = new Map();
  function drive(p, match) {
    if (matchSeen !== match) { matchSeen = match; drives.clear(); }
    var id = p.gmlpmap, number = Number(match.gmldrives) || 0;
    var state = drives.get(id);
    if (!state || state.number !== number) {
      state = {number: number, used: {}, shown: {}};
      drives.set(id, state);
    }
    return state;
  }
  function show(p, match, gem, kicking) {
    var human = kicking ? Number(match.gmlpossession) === Number(match.gmlhuman_team) : playerTeam(p, match);
    if ((!human && gem.trait.id !== 'laser' && gem.trait.id !== 'escape') || !Number.isFinite(p.x) || !Number.isFinite(p.y) ||
        typeof root.gml_Script_s_fieldtxt !== 'function' || typeof root.GetWithArray !== 'function') return;
    var shown = drive(p, match).shown, word = gem.trait.label;
    if (shown[word]) return;
    root.gml_Script_s_fieldtxt(p, p, word);
    var list = root.GetWithArray(root.YYASSET_REF(0x72)) || [];
    var caption = Object.keys(list).map(function (key) { return list[key]; }).find(function (item) {
      return item && (item.gmlimg == null || item.gmlimg === -4 || !item.gmlimg) && item.gmltxt === word;
    });
    if (caption) { caption.gmlcolour = 0x55c9ff; shown[word] = true; }
  }
  function available(p, match, gem, key, ball) {
    var d = drive(p, match), limit = Math.max(1, amount(gem, key));
    if ((d.used[key] || 0) >= limit) return false;
    if (gem.tier.level === 0) {
      var serial = ball ? (ball.rbRbc27TipSequence || ball.gmlthrow_time || ball.gmldropped_time || 0) :
        String(match.gmlplaystart_time) + ':' + match.gmldown + ':' + match.gmlscrimmage;
      var attempt = key + 'Attempt', roll = key + 'Roll';
      if (d[attempt] !== serial || d[roll] === undefined) {
        d[attempt] = serial;
        d[roll] = root.random(1) < R.value(ID, 'rareTrigger');
      }
      return d[roll];
    }
    return true;
  }
  function used(p, match, key, gem) {
    var counts = drive(p, match).used;
    counts[key] = (counts[key] || 0) + 1;
    show(p, match, gem);
  }
  R.modifiers('ratings.attributeCap').add(ID, function (cap, ctx) {
    if (ctx.key !== 'speed' || !ctx.player.gmloffense || Number(ctx.player.gmlposition) !== 4) return;
    var gem = matching(ctx.player, 'speed', ctx.cont);
    if (gem) return Math.max(cap, gem.tier.cap);
  });
  R.modifiers('ratings.releaseBurst').add(ID, function (scale, ctx) {
    var p = ctx.player, c = ctx.cont, b = ctx.ball;
    var gem = matching(p, 'speed', c);
    if (!gem || !p.gmloffense || p.rbOffenseLeadBlock || !b || b.gmlholder == p.id ||
        (Number(b.gmlstate) !== 2 && Number(b.gmlstate) !== 3) ||
        Math.abs(p.x - Number(c.gmlx_scrim)) > 140) return;
    p.rbGemRouteBurst = true;
    return scale + amount(gem, 'releaseBurst');
  });
  R.modifiers('catch.reach').add(ID, function (reach, ctx) {
    var p = ctx.player, gem = matching(p, p.gmloffense ? 'reach' : 'break', ctx.cont);
    if (!gem) return;
    return reach + amount(gem, p.gmloffense ? 'catchReach' : 'breakReach');
  });
  R.modifiers('catch.canSaveBobble').add(ID, function (_, ctx) {
    var p = ctx.player, gem = matching(p, 'hands', ctx.cont);
    if (gem && p.gmloffense && available(p, ctx.cont, gem, 'handsPerDrive', ctx.ball)) return true;
  });
  R.modifiers('catch.completed').add(ID, function (_, ctx) {
    var p = ctx.player, c = ctx.cont;
    if (ctx.savedBobble) {
      var hands = matching(p, 'hands', c);
      if (hands) used(p, c, 'handsPerDrive', hands);
    } else if (ctx.extendedReach) {
      var reach = matching(p, p.gmloffense ? 'reach' : 'break', c);
      if (reach) show(p, c, reach);
    } else if (p.rbGemRouteBurst && p.gmloffense) {
      var speed = matching(p, 'speed', c);
      if (speed) show(p, c, speed);
    }
  });
  R.modifiers('ratings.matchSetup').add(ID, function (_, ctx) {
    var p = ctx.player, match = ctx.cont;
    p.rbGemRouteBurst = false;
    p.rbGemStiffCharges = 0;
    var gem = matching(p, 'stiff', match);
    if (!gem || !p.gmloffense || Number(p.gmlposition) !== 2 ||
        !available(p, match, gem, 'stiffPerDrive')) return;
    var attempts = Number(p.gmlstiff_arm) || 0;
    var remaining = Math.max(1, amount(gem, 'stiffPerDrive')) - (drive(p, match).used.stiffPerDrive || 0);
    var extra = Math.min(remaining, amount(gem, 'stiffPerCarry'));
    if (gem.tier.level < 2)
      extra = Math.min(extra, Math.max(0, (Number(match.gmldifficulty) < 0 ? 1 : 2) - attempts));
    p.rbGemStiffCharges = extra;
    p.gmlstiff_arm = attempts + extra;
  });
  R.modifiers('tackle.canStiffArmDive').add(ID, function (_, ctx) {
    var p = ctx.player, gem = matching(p, 'stiff', ctx.cont);
    if (gem && gem.tier.level === 2 && p.rbGemStiffCharges > 0 && Number(p.gmlstiff_arm) > 0) return true;
  });
  R.modifiers('tackle.stiffArm').add(ID, function (_, ctx) {
    var p = ctx.player, gem = matching(p, 'stiff', ctx.cont);
    // Native charges are spent first. An unused gem charge stays available next snap.
    if (gem && (ctx.dive || p.rbGemStiffCharges > Number(p.gmlstiff_arm))) {
      p.rbGemStiffCharges--;
      used(p, ctx.cont, 'stiffPerDrive', gem);
    }
  });
  R.modifiers('blocking.resistance').add(ID, function (value, ctx) {
    var gem = matching(ctx.player, 'hold', ctx.cont);
    if (gem) return value * (1 + amount(gem, 'blockHold'));
  });
  R.modifiers('tackle.strength').add(ID, function (strength, ctx) {
    var p = ctx.attacker, target = ctx.target, b = ctx.ball, c = ctx.cont;
    if (!p || !target || !b || !c || !!p.gmloffense === !!target.gmloffense) return;
    var carrier = b.gmlholder == target.id, role = p.gmloffense ? 'block' : carrier ? 'finish' : 'shed';
    if (p.gmloffense && (!c.gmlrunning_play || b.gmlholder == p.id)) return;
    var gem = matching(p, role, c);
    if (!gem) return;
    if (role === 'shed' && Number(target.gmlposition) !== 5 && Number(target.gmlposition) !== 3) return;
    return strength * (1 + amount(gem, role === 'block' ? 'blockHold' :
      role === 'shed' ? 'shedStrength' : 'tackleFinish'));
  });
  R.modifiers('tackle.result').add(ID, function (_, ctx) {
    var p = ctx.player, c = ctx.cont;
    if (ctx.blocked) {
      var blocker = matching(p, p.gmloffense && Number(p.gmlposition) === 5 ? 'hold' :
        p.gmloffense ? 'block' : 'shed', c);
      if (blocker) show(p, c, blocker);
    } else if (ctx.tackled) {
      var gem = matching(p, 'finish', c) || matching(p, 'edge', c) || matching(p, 'angle', c);
      if (gem) show(p, c, gem);
    }
  });
  R.modifiers('run.interceptShare').add(ID, function (share, ctx) {
    var gem = matching(ctx.player, 'edge', ctx.cont) || matching(ctx.player, 'angle', ctx.cont);
    if (gem && ctx.run) return share + amount(gem, 'pursuitAngle');
  });
  R.modifiers('kick.sweep').add(ID, function (scale, ctx) {
    var gem = matching(ctx.kicker, 'sweep', ctx.cont);
    if (gem) { show(ctx.kicker, ctx.cont, gem); return scale * amount(gem, 'sweepSpeed'); }
  });
  function cpuKicker(c) {
    var roster = c.gmlteam_roster && c.gmlteam_roster[Number(c.gmlpossession)];
    if (!roster || roster === -4 || !root.ds_exists(roster, 2)) return;
    for (var i = 0; i < root.ds_list_size(roster); i++) {
      var map = root.ds_list_find_value(roster, i);
      if (!map || map === -4 || Number(get(map,'condition')) < 0 || get(map,'backup') || get(map,'rb_reserve')) continue;
      if (get(map,'rb_depth_pos') !== 'K' && !(Number(get(map,'position')) === 10 && !get(map,'rb_depth_pos'))) continue;
      return map; // The first healthy starting kicker takes the attempt.
    }
  }
  R.modifiers('kick.cpuDifficultyDistance').add(ID, function (distance, ctx) {
    if (!active(R.master())) return;
    var gem = fromMap(cpuKicker(ctx.cont));
    if (gem && gem.trait.id === 'sweep') return Number(distance) - amount(gem, 'cpuKickYards');
  });
  R.modifiers('kick.onsideChance').add(ID, function (chance, ctx) {
    var gem = fromMap(ctx.kicker || cpuKicker(ctx.cont));
    if (gem && gem.trait.id === 'sweep') return Math.min(100, chance + amount(gem, 'onsideBonus'));
  });
  R.modifiers('punt.landing').add(ID, function (_, ctx) {
    var gem = fromMap(ctx.punter);
    if (!gem || gem.trait.id !== 'pin' || ctx.line >= 49) return;
    var range = ctx.range + amount(gem, 'puntRange');
    if (ctx.simulated && gem.tier.level === 2) range = Math.max(55, range);
    // Scrimmage is relative to the kicking team. +35 is the opponent 15.
    return Math.min(ctx.line + range, Math.max(ctx.line + 1, 50 - amount(gem, 'puntDepth')));
  });
  R.modifiers('punt.placed').add(ID, function (_, ctx) {
    var gem = matching(ctx.player, 'pin', ctx.cont);
    if (gem) show(ctx.player, ctx.cont, gem, true);
  });

  R.modifiers('pass.flightPace').add(ID, function (pace, ctx) {
    var gem = matching(ctx.qb, 'laser', ctx.cont);
    if (gem) return pace + amount(gem, 'laserPace');
  });
  R.modifiers('pass.flightPaced').add(ID, function (_, ctx) {
    var gem = matching(ctx.qb, 'laser', ctx.cont);
    if (gem) show(ctx.qb, ctx.cont, gem);
  });
  R.modifiers('ratings.scrambleBurst').add(ID, function (_, ctx) {
    var p = ctx.player, c = ctx.cont, gem = matching(p, 'escape', c);
    if (!gem || !p.gmloffense || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    var counts = drive(p, c).used;
    if ((counts.escapePerDrive || 0) >= amount(gem, 'escapePerDrive')) return;
    used(p, c, 'escapePerDrive', gem);
    var direction = Number(c.gmldrivedir) === -1 ? -1 : 1;
    var depth = Math.min(160, Math.max(0, (Number(c.gmlx_scrim) - p.x) * direction || 0));
    return {factor:1 + amount(gem, 'escapeBurst'), distance:amount(gem, 'escapeDistance') + depth,
      maxSteps:amount(gem, 'escapeSteps') + Math.ceil(depth / 2.5)};
  });

  var SIM_SLOTS = {QB:1, RB:1, WR:3, TE:1, OL:5, DL:4, OLB:2, MLB:1, DB:2, S:2, K:1, P:1};
  function simBonus(master, depth) {
    if (!active(master) || !Array.isArray(depth)) return 0;
    var slots = Object.assign({}, SIM_SLOTS), sum = 0;
    depth.forEach(function (p) {
      if (!p || p.status !== 'active' || !slots[p.role]) return;
      slots[p.role]--;
      var gem = info(p.role, p.gem);
      if (!gem) return;
      var weight = p.role === 'QB' ? R.value(ID, 'simQbWeight') :
        p.role === 'K' || p.role === 'P' ? R.value(ID, 'simSpecialistWeight') : 1;
      sum += amount(gem, 'simEdge') * weight;
    });
    return Math.min(sum, R.value(ID, 'simTeamCap'));
  }
  function simTrait(master, pos, id) {
    var gem = active(master) && id && info(pos, id);
    return gem ? {id:gem.trait.id, level:gem.tier.level} : null;
  }

  root.RBC27RecruitGems = {active: active, pick: pick, info: info, effective: effective,
    label: label, sprite: sprite, drawProfile: drawProfile, seedClass:seedClass, simBonus:simBonus, simTrait:simTrait,
    hasLiveGems:hasLiveGems, debugRoster:rosterChoices, setTestGem:setTestGem, clearTestGems:clearTests};
})(window);
