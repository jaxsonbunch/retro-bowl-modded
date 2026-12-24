/*
 * College TV rights. Owns the network pick at native match setup.
 * scorebug.js displays that pick. Online matches use the host's setting.
 */
(function (root) {
  'use strict';
  const R = root?.RBC27;
  if (!R) return;
  R.feature({id:'collegeBroadcasts',area:'gameday',name:'College broadcasts',default:true,online:'off'});

  // 2026 regular-season package sizes, grouped by the available scorebugs.
  // Big 12 estimates include streaming in the ESPN family. Pac-12 counts
  // include CBSSN under CBS. SWAC excludes the championship and bowl.
  const big12 = [['espn',60],['fox',35],['tnt',13]];
  const pac12 = [['usa',22],['cbs',15],['cw',13]];
  const swac = [['swactv',49],['espn',12]];
  // NE10, SAC, Gulf South, GLIAC, Great Midwest, Lone Star.
  const floD2 = new Set([42,45,47,48,50,53]);

  function pick(packages) {
    let roll = Math.random() * packages.reduce((sum, pair) => sum + pair[1], 0);
    for (const [network, count] of packages) {
      roll -= count;
      if (roll < 0) return network;
    }
    return packages[packages.length - 1][0];
  }

  function eventNetwork(manager, away, home, category) {
    if (!manager || root.global?.gmlexhibition || root.global?.rbCollegeExhibition) return;
    const teams = manager.gmlteam;
    const match = teams && root.rb_crowd_match_context
      ? root.rb_crowd_match_context(manager,manager,manager,teams[1],teams[0])
      : manager.rbCrowdMatchContext;
    // The uniform setup caches the actual fixture. A previous week's
    // classification must never carry over into another matchup.
    if (!match || match.homeUid !== home.uid || match.awayUid !== away.uid ||
        Number(match.week) !== Number(manager.gmlweek)) return;
    const cid = Number(match.cid), cat = match.cat;
    if (cat === 'cc' || (cid >= 6000 && cid <= 7000)) {
      if (category === 'pac12') return 'cbs';
      if (category === 'big12') return 'abc';
      if (home.conference === 33) return 'espn';
    }
    if (cid === 4001) return 'abc'; // Celebration Bowl
    if (cid === 4000 || cat === 'po') return 'espn';
    if (['r1','r2','qf','sf','f'].includes(cat)) {
      // Every FBS playoff round uses the tournament artwork.
      return root.RBC27CFP?.isPlayoff(manager, manager, root.ds_map_find_value) ? 'cfp' : 'espn';
    }
    if (cat === 'b' || (cid >= 5000 && cid <= 5045)) return 'espn';
  }

  // rb_broadcast_start_match stores this result on the controller once.
  // Same-conference and crossover games both use only the home rights.
  R.hook('window.rb_broadcast_choose','gameday/college-broadcasts',base => function (away, home) {
    if (R.online() || home.uid >= 10000 || away.uid >= 10000) return base.call(this,away,home);
    const category = root.rb_broadcast_category(home,true);
    const event = eventNetwork(R.master(),away,home,category);
    if (event) return event;
    if (category === 'ndHome') return 'nbc';
    if (category === 'big12') return pick(big12);
    if (category === 'pac12') return pick(pac12);
    if (home.conference === 33) return pick(swac);
    if (category === 'caa' || floD2.has(home.conference)) return 'flosports';
    if (home.conference >= 40 && home.conference <= 56) return 'espn';
    return root.rb_broadcast_roll(category);
  });
})(typeof window !== 'undefined' ? window : null);
