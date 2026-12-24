/* Shared offensive personnel, formation, route, and CPU-QB fixes.
 * Owns the snap spot at formation selection and s_set_position_offense_fg.
 * Pro fields are offline only. Live CPU punts share proSnapY. */
(function (root) {
  'use strict';
  if (!root || !root.RBDefense || root.__rbc27OffenseRework) return;
  root.__rbc27OffenseRework = true;

  var defense = root.RBDefense;
  var PLAYER_OFFENSE = 0x0000006c;
  var PLAYER_DEFENSE = 0x0000006d;
  var CONTROLLER = 0x00000069;
  var MASTER = 0x00000062;
  var FIELD_Y_MIN = 142;
  var FIELD_Y_MAX = 458;
  var formationNames = [
    'Spread Gun', 'Trips Shotgun', 'Ace / Singleback', 'Pistol H-Back',
    'Spread Empty', 'Gun Bunch', 'I-Form Flex (TE as FB)', 'Gun Stack',
    'Pistol Sniffer', 'Empty Double Stack'
  ];
  var routeAssets = {
    route_flat:0x05000000, route_slant:0x05000001,
    route_slant2:0x05000002, route_out1:0x05000005,
    route_out2:0x05000006, route_out3:0x05000007,
    route_curl:0x05000003, route_comeback:0x05000004,
    route_dig1:0x05000008, route_dig2:0x05000009,
    route_dig3:0x0500000a, route_post:0x0500000b,
    route_corner:0x0500000c, route_streak:0x0500000d,
    route_fb_1:0x0500000e, route_fb_2:0x0500000f,
    route_fb_3:0x05000010, route_fb_4:0x05000011,
    route_fb_flat:0x05000013, route_fb_flat2:0x05000014,
    route_hitch:0x05000017
  };

  function list(asset) {
    try {
      var value = root.GetWithArray(root.YYASSET_REF(asset));
      return Array.isArray(value) ? value : [];
    } catch (_) { return []; }
  }
  function controllers() { return list(CONTROLLER); }
  function controller(inst) {
    if (inst && Number.isFinite(Number(inst.gmldown)) &&
        Number.isFinite(Number(inst.gmlx_scrim))) return inst;
    var all = controllers();
    return all.length ? all[0] : defense.controller || null;
  }
  function clamp(value, low, high) {
    return Math.max(low, Math.min(high, Number(value) || 0));
  }
  function dirFor(cont) {
    return Number(cont && cont.gmldrivedir) === -1 ? -1 : 1;
  }
  function fieldY(value) { return clamp(value, FIELD_Y_MIN, FIELD_Y_MAX); }
  // The field sprite is drawn at world Y=66 at 2x scale. Center the ball
  // on the three-pixel mark and preserve the exact spot between the hashes.
  function proSnapY(cont) {
    var pro = root.RBC27FranchiseMatch;
    if (!pro?.matchVenue?.(cont)) return null;
    // A conversion starts at midfield width regardless of where the TD ended.
    if (Number(cont.gmldown) === 6) return 300;
    var y = Number(cont.gmly_down);
    if (!Number.isFinite(y)) return 300;
    return clamp(y, 66 + 2 * pro.hashRows[0] + 3, 66 + 2 * pro.hashRows[1] + 3);
  }
  // The native college and high school hashes are separate from the sidelines.
  function spotAtHash(value) {
    var y = Number(value);
    if (!Number.isFinite(y)) return 300;
    if (y < 242) return 242;
    if (y > 364) return 364;
    return y;
  }
  // A two-point try (down 6, not kicking) is called like any other snap
  // from the 3: same formation and pass-concept chooser, not the handful
  // of native try plays.
  function isScrimmage(cont) {
    var down = Number(cont && cont.gmldown);
    return !!cont && ((down >= 1 && down <= 4) || down === 6) &&
      Number(cont.gmlkicking || 0) === 0;
  }
  function hashSide(mid) {
    if (mid > 308) return -1; // Right hash: formation expands to screen-left.
    if (mid < 292) return 1;
    return Math.random() < 0.5 ? -1 : 1;
  }
  function chooseName(cont, compatible) {
    var need = Math.max(1, Number(cont.gmlyards) || 10);
    var down = Math.max(1, Number(cont.gmldown) || 1);
    var goal = Number(cont.gmlscrimmage) >= 42;
    var weights = [
      19, 10, 13, 9, 8, 8, 7, 9, 7, 10
    ];
    if (goal || need <= 2) {
      weights = [9, 4, 18, 12, 2, 5, 17, 4, 16, 3];
    } else if (down >= 3 && need >= 7 || need >= 12) {
      weights = [8, 16, 3, 3, 15, 12, 2, 15, 3, 13];
    } else if (need <= 4) {
      weights = [12, 6, 19, 12, 3, 7, 12, 7, 14, 4];
    }
    // Bunch has a backside TE now; all ten sets are available. Avoid
    // calling the same alignment repeatedly, even on the same down.
    var recent=Array.isArray(cont.rbRecentFormations)?cont.rbRecentFormations:[];
    var previous=recent[recent.length-1];
    weights=weights.map(function(weight,i){
      var name=formationNames[i];
      if(compatible && !compatible(name))return 0;
      if(name===previous)weight*=0.12;
      else if(recent.indexOf(name)>=0)weight*=0.55;
      return weight;
    });
    var total = weights.reduce(function (sum, value) { return sum + value; }, 0);
    var roll = Math.random() * total;
    for (var i = 0; i < weights.length; i++) {
      roll -= weights[i];
      if (roll < 0) return formationNames[i];
    }
    return formationNames[0];
  }
  // Private native path duplicates carry custom receiver routes and play art.
  // Depth is in yards from scrimmage; lateral geometry uses actual alignment.
  var customRouteNames = {
    route_curl:1, route_comeback:1, route_short_comeback:1, route_hitch:1,
    route_inout:1, route_drag:1, route_quick_slant:1, route_slant:1, route_slant2:1,
    route_sluggo:1, route_smash:1, route_mesh_low:1, route_mesh_high:1,
    route_flat:1, route_out1:1, route_out2:1, route_out3:1,
    route_dig1:1, route_dig2:1, route_dig3:1, route_streak:1, route_post:1, route_corner:1,
    route_spacing_sit:1, route_seam:1, route_deep_over:1, route_wheel:1,
    route_switch_inside:1, route_switch_outside:1, route_fade:1,
    route_angle:1, route_bender:1, route_china:1
  };
  function customRoutePoints(p,name,cont) {
    if (!customRouteNames[name]) return null;
    var sx=Number(p.x), sy=Number(p.y), dir=dirFor(cont);
    var scrim=Number(cont.gmlx_scrim)||1300;
    var inside=sy>300?-1:1, far=inside===1?FIELD_Y_MAX-22:FIELD_Y_MIN+22;
    var near=inside===1?FIELD_Y_MIN+15:FIELD_Y_MAX-15;
    var outRoom=Math.abs(sy-near), points=[[0,0]];
    // Plan-wide depth offsets separate overlapping breaks, not just identical routes.
    var plan=cont.rbOffensePlan, slot=Number(p.gmlinum);
    var lane=plan&&plan.rbRouteDepthOffsets?Number(plan.rbRouteDepthOffsets[slot])||0:0;
    function inward(amount) {return sy+inside*Math.min(amount,Math.abs(far-sy));}
    function add(depth,y) {
      var adjusted=depth+lane*Math.min(1,Math.max(0,(depth-1)/2));
      var x=clamp(scrim+Math.max(0.75,adjusted)*20*dir,115,2485);
      var localY=clamp(y,FIELD_Y_MIN+12,FIELD_Y_MAX-12);
      var point=[x-sx,(localY-sy)/inside], prev=points[points.length-1];
      if(Math.hypot(point[0]-prev[0],point[1]-prev[1])>=3)points.push(point);
    }
    // A native curl is the remaining legacy stop route. Replace its
    // geometry with an explicit inward turn back toward the quarterback.
    // Comebacks near a sideline also need a visible cut, not a retraced line.
    function comebackY(amount) {
      return outRoom>=12 ? sy-inside*Math.min(amount,outRoom) : sy+inside*amount;
    }
    switch(name) {
      case 'route_deep_over':
        add(4.5,sy); add(7,inward(52)); add(9.5,far); break;
      case 'route_wheel':
        add(1.25,sy-inside*Math.min(38,outRoom)); add(3,near); add(12,near); break;
      case 'route_switch_inside':
        add(2,sy+inside*Math.min(42,Math.abs(far-sy)));
        add(12,sy+inside*Math.min(42,Math.abs(far-sy))); break;
      case 'route_switch_outside':
        add(2,sy-inside*Math.min(42,outRoom));
        add(12,sy-inside*Math.min(42,outRoom)); break;
      case 'route_fade':
        add(2.5,sy-inside*Math.min(20,outRoom)); add(13,sy-inside*Math.min(40,outRoom)); break;
      case 'route_angle':
        add(1,sy-inside*Math.min(25,outRoom)); add(3.5,inward(48)); add(6,inward(95)); break;
      case 'route_bender':
        add(4.5,sy); add(11,inward(65)); break;
      case 'route_china':
        add(2.5,sy); add(4.5,inward(65)); add(5.5,inward(110)); break;
      case 'route_spacing_sit':
        // A moving spacing window, not a stationary sit.
        add(2.5,sy); add(3.25,inward(60)); break;
      case 'route_flat':
        add(1,sy-inside*Math.min(18,outRoom)); add(2,sy-inside*Math.min(70,outRoom)); break;
      case 'route_out1': case 'route_out2': case 'route_out3':
        var outDepth=name==='route_out1'?2.75:name==='route_out2'?4.75:7;
        add(outDepth,sy); add(outDepth,outRoom<24?inward(36):sy-inside*Math.min(65,outRoom)); break;
      case 'route_dig1': case 'route_dig2': case 'route_dig3':
        var digDepth=(name==='route_dig1'?3.75:name==='route_dig2'?5.75:8);
        add(digDepth,sy); add(digDepth,far); break;
      case 'route_streak': case 'route_seam':
        add(name==='route_seam'?12:16,sy); break;
      case 'route_post':
        add(4.5,sy); add(12,inward(110)); break;
      case 'route_corner':
        add(4,sy); add(10,outRoom<24?inward(40):sy-inside*Math.min(90,outRoom)); break;
      case 'route_curl': // Legacy alias: use a normal short dig.
        add(3.75,sy); add(3.75,far); break;
      case 'route_comeback':
        add(5,sy); add(3.5,comebackY(30)); break;
      case 'route_short_comeback':
        add(3.25,sy); add(2.25,comebackY(26)); break;
      case 'route_hitch':
        // A short hitch-and-slide: no retraced straight line or dead stop.
        add(2.75,sy); add(2.25,inward(45)); break;
      case 'route_inout':
        add(1.75,sy); add(3.25,inward(35)); add(3.75,sy-inside*Math.min(42,outRoom)); break;
      case 'route_drag':
        // One continuous shallow cross. The independent draw hook caps art.
        add(1.75,inward(32)); add(1.75,far); break;
      case 'route_quick_slant': case 'route_slant': case 'route_slant2':
        var release=name==='route_quick_slant'?0.75: name==='route_slant'?1.25:2;
        var cut=name==='route_quick_slant'?3: name==='route_slant'?4:5;
        add(release,sy); add(cut,inward(78));
        add(cut+2,far); break;
      case 'route_sluggo':
        add(0.75,sy); add(3,inward(48)); add(12,inward(48)); break;
      case 'route_smash':
        // Inside receiver's corner break in a high-low Smash combination.
        add(4,sy); add(8,outRoom<24?inward(42):sy-inside*Math.min(74,outRoom)); break;
      case 'route_mesh_low':
      case 'route_mesh_high':
        var depth=(name==='route_mesh_low'?2.5:4.25);
        add(depth,inward(26)); add(depth,far); break;
    }
    return points.length>=2?points:null;
  }

  // Four coordinated WR/TE assignments; RB remains in the native run game.
  var passConcepts = {
    stick:['route_hitch','route_out1','route_slant','route_flat'],
    bench:['route_out2','route_out1','route_out2','route_out1'],
    slants:['route_quick_slant','route_quick_slant','route_quick_slant','route_quick_slant'],
    spacing:['route_spacing_sit','route_spacing_sit','route_spacing_sit','route_flat'],
    mesh:['route_mesh_low','route_mesh_high','route_out2','route_corner'],
    quickOuts:['route_out1','route_out2','route_slant','route_drag'],
    curlFlat:['route_dig1','route_flat','route_drag','route_slant'],
    drive:['route_dig2','route_drag','route_streak','route_flat'],
    levels:['route_dig1','route_dig3','route_flat','route_drag'],
    comeback:['route_comeback','route_flat','route_slant','route_drag'],
    flood:['route_streak','route_out3','route_flat','route_drag'],
    postDig:['route_post','route_dig1','route_slant','route_flat'],
    verticals:['route_streak','route_seam','route_seam','route_streak'],
    verticalMix:['route_streak','route_post','route_corner','route_dig2'],
    shallowCross:['route_drag','route_dig2','route_streak','route_flat'],
    meshSit:['route_mesh_low','route_mesh_high','route_hitch','route_out2'],
    slantFlat:['route_quick_slant','route_flat','route_quick_slant','route_hitch'],
    smash:['route_smash','route_hitch','route_drag','route_flat'],
    scissors:['route_corner','route_post','route_out1','route_drag'],
    doubleMove:['route_sluggo','route_inout','route_drag','route_hitch'],
    snag:['route_corner','route_short_comeback','route_flat','route_quick_slant'],
    dagger:['route_seam','route_dig2','route_drag','route_hitch'],
    whip:['route_inout','route_quick_slant','route_out1','route_drag'],
    driveMesh:['route_mesh_low','route_mesh_high','route_dig1','route_flat'],
    sail:['route_streak','route_corner','route_flat','route_drag'],
    quickGame:['route_short_comeback','route_quick_slant','route_out1','route_drag'],
    quickStickOut:['route_short_comeback','route_out1','route_flat','route_quick_slant'],
    doubleSpeedOut:['route_out1','route_out1','route_quick_slant','route_flat'],
    doubleQuickSlant:['route_quick_slant','route_quick_slant','route_out1','route_drag'],
    shortSnag:['route_short_comeback','route_quick_slant','route_out2','route_flat'],
    slantReturn:['route_quick_slant','route_slant','route_inout','route_flat'],
    quickSpacing:['route_spacing_sit','route_spacing_sit','route_spacing_sit','route_out1'],
    angleSpacing:['route_short_comeback','route_angle','route_quick_slant','route_flat'],
    quickCrossOut:['route_drag','route_out1','route_out2','route_short_comeback'],
    quickCrossFlat:['route_drag','route_quick_slant','route_flat','route_dig1'],
    quickDrive:['route_drag','route_slant','route_out1','route_flat'],
    doubleFlat:['route_flat','route_flat','route_quick_slant','route_short_comeback'],
    quickBench:['route_out1','route_out2','route_quick_slant','route_flat'],
    quickDigOut:['route_dig1','route_quick_slant','route_out1','route_flat'],
    shallowWhip:['route_inout','route_drag','route_flat','route_short_comeback'],
    quickReturn:['route_inout','route_short_comeback','route_quick_slant','route_out1'],
    shortCurlCross:['route_dig1','route_short_comeback','route_drag','route_out1'],
    slantOutSwitch:['route_slant','route_slant2','route_out1','route_out2'],
    doubleShortOut:['route_out1','route_out1','route_short_comeback','route_drag'],
    quickPivot:['route_inout','route_out1','route_flat','route_quick_slant'],
    shortCrossLevels:['route_drag','route_dig1','route_short_comeback','route_flat'],
    benchCross:['route_out2','route_out3','route_drag','route_flat'],
    benchReturn:['route_out2','route_out3','route_short_comeback','route_quick_slant'],
    digFlat:['route_dig1','route_dig2','route_flat','route_short_comeback'],
    digOut:['route_dig1','route_dig2','route_out1','route_drag'],
    doubleDig:['route_dig2','route_dig2','route_quick_slant','route_flat'],
    deepLevels:['route_dig3','route_dig1','route_dig2','route_flat'],
    levelsCross:['route_dig2','route_dig1','route_drag','route_out2'],
    crossComeback:['route_comeback','route_drag','route_out1','route_flat'],
    comebackLevels:['route_comeback','route_dig2','route_short_comeback','route_flat'],
    curlDig:['route_dig2','route_dig1','route_out2','route_flat'],
    curlDrag:['route_dig1','route_dig2','route_drag','route_out2'],
    cornerFlat:['route_corner','route_out1','route_flat','route_drag'],
    cornerCurl:['route_corner','route_dig1','route_out2','route_drag'],
    cornerSlant:['route_corner','route_slant','route_out2','route_short_comeback'],
    cornerDig:['route_corner','route_dig1','route_out1','route_quick_slant'],
    doubleCorner:['route_corner','route_corner','route_out1','route_flat'],
    postFlat:['route_post','route_out2','route_flat','route_drag'],
    postCurl:['route_post','route_dig1','route_out1','route_drag'],
    postCross:['route_post','route_drag','route_dig1','route_out2'],
    postOut:['route_post','route_out3','route_quick_slant','route_flat'],
    sailCross:['route_corner','route_out3','route_drag','route_short_comeback'],
    sailReturn:['route_smash','route_inout','route_out3','route_drag'],
    splitLevels:['route_dig3','route_out3','route_short_comeback','route_drag'],
    splitOuts:['route_out3','route_out2','route_dig1','route_quick_slant'],
    returnDrive:['route_inout','route_dig1','route_drag','route_flat'],
    returnCorner:['route_inout','route_corner','route_out2','route_quick_slant'],
    doubleReturn:['route_inout','route_inout','route_dig1','route_flat'],
    crossSwitch:['route_slant2','route_drag','route_dig2','route_short_comeback'],
    slantDigSwitch:['route_slant2','route_dig2','route_out3','route_flat'],
    staggeredCross:['route_drag','route_dig3','route_out1','route_quick_slant'],
    postStreak:['route_post','route_streak','route_out2','route_flat'],
    deepOver:['route_post','route_dig3','route_drag','route_flat'],
    deepScissors:['route_post','route_corner','route_dig1','route_flat'],
    doublePost:['route_post','route_post','route_out2','route_drag'],
    verticalDig:['route_streak','route_dig3','route_out2','route_short_comeback'],
    verticalOut:['route_streak','route_out3','route_post','route_flat'],
    sluggoCross:['route_sluggo','route_dig2','route_drag','route_flat'],
    sluggoCorner:['route_sluggo','route_corner','route_out1','route_quick_slant'],
    doubleMoveDeep:['route_sluggo','route_corner','route_out2','route_flat'],
    deepComeback:['route_streak','route_comeback','route_dig2','route_drag'],
    yCross:['route_deep_over','route_streak','route_flat','route_post'],
    yankee:['route_post','route_deep_over','route_drag','route_flat'],
    hoss:['route_hitch','route_seam','route_hitch','route_seam'],
    ohio:['route_streak','route_out2','route_hitch','route_drag'],
    china:['route_china','route_corner','route_hitch','route_flat'],
    postWheel:['route_post','route_wheel','route_hitch','route_drag'],
    curlWheel:['route_dig1','route_wheel','route_slant','route_flat'],
    slantWheel:['route_quick_slant','route_wheel','route_hitch','route_drag'],
    switchVerts:['route_switch_inside','route_switch_outside','route_streak','route_seam'],
    divide:['route_streak','route_bender','route_seam','route_streak'],
    slotFade:['route_hitch','route_fade','route_quick_slant','route_flat'],
    allHitches:['route_hitch','route_hitch','route_hitch','route_hitch'],
    allCurls:['route_dig1','route_dig2','route_dig1','route_dig2'],
    follow:['route_drag','route_dig1','route_streak','route_flat'],
    texas:['route_angle','route_streak','route_out2','route_hitch'],
    seamComeback:['route_comeback','route_seam','route_quick_slant','route_flat'],
    hank:['route_dig1','route_flat','route_spacing_sit','route_drag']
  };
  // New concepts have explicit situational weights.
  var expandedConceptGroup = {
    stick:'quick', bench:'quick', slants:'quick', spacing:'quick',
    mesh:'intermediate', quickOuts:'quick', curlFlat:'quick', drive:'intermediate',
    levels:'intermediate', comeback:'intermediate', flood:'intermediate',
    postDig:'deep', verticals:'deep', shallowCross:'intermediate', meshSit:'quick',
    slantFlat:'quick', smash:'intermediate', scissors:'deep', doubleMove:'intermediate',
    snag:'intermediate', dagger:'deep', whip:'quick', driveMesh:'intermediate',
    sail:'intermediate', quickGame:'quick',
    quickStickOut:'quick',
    doubleSpeedOut:'quick',
    doubleQuickSlant:'quick',
    shortSnag:'quick',
    slantReturn:'quick',
    quickSpacing:'quick',
    angleSpacing:'quick',
    quickCrossOut:'quick',
    quickCrossFlat:'quick',
    quickDrive:'quick',
    doubleFlat:'quick',
    quickBench:'quick',
    quickDigOut:'quick',
    shallowWhip:'quick',
    quickReturn:'quick',
    shortCurlCross:'quick',
    slantOutSwitch:'quick',
    doubleShortOut:'quick',
    quickPivot:'quick',
    shortCrossLevels:'quick',
    benchCross:'intermediate',
    benchReturn:'intermediate',
    digFlat:'intermediate',
    digOut:'intermediate',
    doubleDig:'intermediate',
    deepLevels:'intermediate',
    levelsCross:'intermediate',
    crossComeback:'intermediate',
    comebackLevels:'intermediate',
    curlDig:'intermediate',
    curlDrag:'intermediate',
    cornerFlat:'intermediate',
    cornerCurl:'intermediate',
    cornerSlant:'intermediate',
    cornerDig:'intermediate',
    doubleCorner:'intermediate',
    postFlat:'intermediate',
    postCurl:'intermediate',
    postCross:'intermediate',
    postOut:'intermediate',
    sailCross:'intermediate',
    sailReturn:'intermediate',
    splitLevels:'intermediate',
    splitOuts:'intermediate',
    returnDrive:'intermediate',
    returnCorner:'intermediate',
    doubleReturn:'intermediate',
    crossSwitch:'intermediate',
    slantDigSwitch:'intermediate',
    staggeredCross:'intermediate',
    postStreak:'deep',
    deepOver:'deep',
    deepScissors:'deep',
    doublePost:'deep',
    verticalDig:'deep',
    verticalOut:'deep',
    sluggoCross:'deep',
    sluggoCorner:'deep',
    doubleMoveDeep:'deep',
    deepComeback:'deep', verticalMix:'deep',
    yCross:'intermediate', yankee:'deep', hoss:'intermediate', ohio:'intermediate',
    china:'intermediate', postWheel:'deep', curlWheel:'intermediate', slantWheel:'intermediate',
    switchVerts:'deep', divide:'deep', slotFade:'intermediate', allHitches:'quick',
    allCurls:'quick', follow:'intermediate', texas:'intermediate', seamComeback:'intermediate', hank:'quick'
  };
  // Distinct, recognizable concept families. Other entries remain custom variations.
  var authenticConcepts=['stick','bench','slants','spacing','mesh','curlFlat','drive','levels','flood','postDig','slantFlat','smash','scissors','snag','dagger','comeback','verticals','yCross','yankee','hoss','ohio','china','postWheel','curlWheel','slantWheel','switchVerts','divide','slotFade','allHitches','allCurls','follow','doublePost','texas','seamComeback','hank'];
  // The play caller (play-call.js) can pin your play to one depth group or
  // to a run through 'offense.call'. 'auto' (the default, and always for the
  // CPU) keeps the situational mix below.
  var callModifiers = root.RBC27 && root.RBC27.modifiers('offense.call');
  var CALL_MIX = {short:[1,0,0], medium:[0,1,0], long:[0,0,1]};
  var END_ZONE_ROUTE = /^route_(corner|fade|post|seam|streak|wheel)$/;
  var RUN_FORMATIONS = ['I-Form Flex (TE as FB)','Pistol Sniffer','Ace / Singleback','Pistol H-Back'];
  function offenseCall(cont) {
    if (!callModifiers) return 'auto';
    var call = String(callModifiers.apply('auto', {cont:cont}) || 'auto');
    return call === 'run' || CALL_MIX[call] ? call : 'auto';
  }
  function calledRun(cont) {
    var plan = cont && cont.rbOffensePlan;
    return !!(plan && plan.call === 'run');
  }
  function weightedConcept(cont, call) {
    var need=Math.max(1,Number(cont.gmlyards)||10);
    var down=Math.max(1,Number(cont.gmldown)||1);
    var goal=Number(cont.gmlscrimmage)>=42;
    // Pick depth first so adding more short concepts cannot skew the mix.
    var mix=goal?[58,42,0]:
      down>=3 && need<=2?[52,38,10]:
      down>=3 && need>=8?[26,48,26]:
      down===2 && need<=3?[38,43,19]:
      need<=4?[45,42,13]:
      need>=12?[30,46,24]:[40,45,15];
    if(CALL_MIX[call])mix=CALL_MIX[call].slice();
    // A called LONG near the goal line has no room for deep routes (the
    // situational mix uses none there): take an end-zone shot instead, a
    // mid-depth concept with a corner, fade, post, seam or go route.
    var endZoneShot=goal && call==='long';
    if(endZoneShot)mix=[0,1,0];
    var groups=['quick','intermediate','deep'];
    var recent=Array.isArray(cont.rbRecentPassConcepts)?cont.rbRecentPassConcepts:[];
    var previous=cont.rbOffensePlan && cont.rbOffensePlan.concept;
    var last=previous||recent[recent.length-1];
    // Reduce repeated depth groups, not just repeated exact plays.
    var priorGroup=expandedConceptGroup[last];
    if(priorGroup && priorGroup===expandedConceptGroup[recent[recent.length-2]])
      mix[groups.indexOf(priorGroup)]*=0.45;
    var keys=Object.keys(passConcepts), pools=groups.map(function(group){
      return keys.filter(function(key){
        return expandedConceptGroup[key]===group && key!==previous &&
          key!==recent[recent.length-1];
      });
    });
    if(endZoneShot){
      var shots=pools[1].filter(function(key){
        return passConcepts[key].some(function(name){return END_ZONE_ROUTE.test(name);});
      });
      if(shots.length)pools[1]=shots;
    }
    for(var i=0;i<groups.length;i++)if(!pools[i].length)mix[i]=0;
    var roll=Math.random()*mix.reduce(function(a,b){return a+b;},0);
    var selected=0;
    for(var j=0;j<mix.length;j++){
      if(mix[j]>0 && roll<mix[j]){selected=j;break;}
      roll-=mix[j];
    }
    var staples=authenticConcepts.concat(['sail','shallowCross','doubleQuickSlant','quickSpacing','quickBench']);
    var pool=pools[selected], weights=pool.map(function(key){
      var value=(staples.indexOf(key)>=0?3.5:1)*(recent.indexOf(key)>=0?0.22:1);
      // Mesh remains available without dominating the playbook.
      if(/mesh/i.test(key))value*=0.45;
      else if(passConcepts[key].some(function(name){return /route_(drag|dig[123]|deep_over|slant2?|quick_slant)$/.test(name);}))value*=1.35;
      if(key==='allHitches'||key==='allCurls')value*=0.50;
      // Optional (debug overlay): favor concepts that beat the human
      // defense's coverage tendencies in this situation.
      var bias=root.RBC27ConceptBias;
      if(typeof bias==='function'){
        var b=Number(bias(cont,key,passConcepts[key]));
        if(Number.isFinite(b)&&b>0)value*=b;
      }
      return value;
    });
    var pick=Math.random()*weights.reduce(function(a,b){return a+b;},0);
    for(var k=0;k<pool.length;k++){
      pick-=weights[k];
      if(pick<0)return pool[k];
    }
    return pool[pool.length-1]||'stick';
  }
  // Assign coordinated route roles from the actual receiver splits, not a
  // random permutation of WR numbers. All four receiving slots participate.
  function conceptLayout(cont,plan,concept,preview) {
    var template=passConcepts[concept], points=formationPoints(plan,cont);
    var slots=[9,11,plan.convertedWrSlot,plan.teSlot];
    var bySide=[-1,1].map(function(side){
      return slots.filter(function(slot){return (points[slot].y-300)*side>=0;})
        .sort(function(a,b){return Math.abs(points[b].y-300)-Math.abs(points[a].y-300);});
    });
    // A player exactly at midfield belongs to only one side.
    bySide[0]=bySide[0].filter(function(slot){return points[slot].y<300;});
    var groups=bySide.filter(function(g){return g.length>=2;});
    var routes=Object.create(null);
    function choose(g){return g[preview?0:Math.floor(Math.random()*g.length)];}
    function fill(order, names) {
      order.forEach(function(slot,i){routes[slot]=names[i];});
      return routes;
    }
    function rest(used){return slots.filter(function(slot){return used.indexOf(slot)<0;});}
    function pairGroups(){
      return groups.filter(function(g){return Math.abs(points[g[0]].y-points[g[g.length-1]].y)>=18;});
    }
    // Named concepts use explicit route relationships and choose only
    // formations that can actually display the required release geometry.
    if(concept==='verticals'||concept==='divide'||concept==='allHitches'||concept==='allCurls'){
      var ordered=slots.slice().sort(function(a,b){return points[a].y-points[b].y;});
      if(ordered.some(function(slot,i){return i>0&&points[slot].y-points[ordered[i-1]].y<18;}))return null;
      var names=template.slice();
      if(concept==='divide'&&!preview&&Math.random()<0.5)names.reverse();
      return fill(ordered,names);
    }
    if(concept==='hoss'||concept==='switchVerts'){
      var pairs=pairGroups().filter(function(g){
        var gap=Math.abs(points[g[0]].y-points[g[g.length-1]].y);
        return concept!=='switchVerts'||(gap>=22&&gap<=95);
      });
      if(!pairs.length)return null;
      var group=choose(pairs), used=[group[0],group[group.length-1]], other=rest(used);
      other.sort(function(a,b){return Math.abs(points[b].y-300)-Math.abs(points[a].y-300);});
      if(concept==='hoss' && (points[other[0]].y<300)!==(points[other[1]].y<300))return null;
      return fill(used.concat(other),template);
    }
    if(['ohio','china','postWheel','curlWheel','slantWheel','slotFade','seamComeback','comeback','postDig','drive','levels'].indexOf(concept)>=0){
      var pairs=pairGroups().filter(function(g){
        var y=points[g[g.length-1]].y;
        return !/Wheel|slotFade/.test(concept)||(y<300?y-FIELD_Y_MIN:FIELD_Y_MAX-y)>=45;
      });
      if(!pairs.length)return null;
      var group=choose(pairs), outer=group[0], inner=group[group.length-1];
      return fill([outer,inner].concat(rest([outer,inner])),template);
    }
    if(concept==='yCross'||concept==='yankee'||concept==='follow'){
      var candidates=[];
      bySide.forEach(function(g,i){
        if(!g.length||!bySide[1-i].length)return;
        g.forEach(function(cross){
          bySide[1-i].forEach(function(other){
            var gap=Math.abs(points[cross].y-points[other].y);
            if(gap>=55)candidates.push([cross,other]);
          });
        });
      });
      if(!candidates.length)return null;
      if(concept==='yCross'){
        var te=candidates.filter(function(pair){return pair[0]===plan.teSlot;});
        if(te.length)candidates=te;
      }
      var pair=choose(candidates), remaining=rest(pair);
      if(concept==='yCross'){
        // Cross from the TE side, clear the destination with a vertical
        // and use a flat from the original side when available.
        remaining.sort(function(a,b){
          return Math.abs(points[b].y-points[pair[0]].y)-Math.abs(points[a].y-points[pair[0]].y);
        });
        return fill([pair[0],remaining[0],remaining[1],pair[1]],template);
      }
      return fill(pair.concat(remaining),template);
    }
    if(concept==='texas'){
      var te=plan.teSlot;
      var restSlots=rest([te]).sort(function(a,b){return Math.abs(points[b].y-300)-Math.abs(points[a].y-300);});
      return fill([te].concat(restSlots),template);
    }
    if(concept==='hank'){
      var sorted=slots.slice().sort(function(a,b){return points[a].y-points[b].y;});
      var middle=sorted.slice(1,3).sort(function(a,b){return Math.abs(points[a].y-300)-Math.abs(points[b].y-300);})[0];
      var others=rest([middle]).sort(function(a,b){return Math.abs(points[a].y-300)-Math.abs(points[b].y-300);});
      return fill([others[1],others[2],middle,others[0]],template);
    }
    if(concept==='flood'||concept==='sail'||concept==='sailCross'){
      var triples=groups.filter(function(g){
        return g.length>=3 && Math.abs(points[g[0]].y-points[g[2]].y)>=36;
      });
      if(!triples.length)return null;
      var three=choose(triples).slice(0,3);
      var midRoute=concept==='sail'?'route_corner':'route_out3';
      return fill(three.concat(rest(three)),['route_streak',midRoute,'route_flat','route_drag']);
    }
    if(concept==='dagger'||concept==='verticalDig'){
      var pairs=pairGroups();if(!pairs.length)return null;
      var pair=choose(pairs), outside=pair[0], inside=pair[pair.length-1];
      return fill([inside,outside].concat(rest([inside,outside])),template);
    }
    if(concept==='bench'||concept==='quickBench'||concept==='benchCross'||concept==='benchReturn'){
      var pairs=pairGroups();if(!pairs.length)return null;
      var pair=choose(pairs), used=[pair[0],pair[pair.length-1]], remaining=rest(used);
      routes[used[0]]=concept==='quickBench'?'route_out2':'route_out3';
      routes[used[1]]='route_out1';
      var otherPair=remaining.every(function(slot){return bySide[0].indexOf(slot)>=0;}) ||
        remaining.every(function(slot){return bySide[1].indexOf(slot)>=0;});
      remaining.sort(function(a,b){return Math.abs(points[b].y-300)-Math.abs(points[a].y-300);});
      routes[remaining[0]]=concept==='bench'?(otherPair?'route_out3':'route_hitch'):template[2];
      routes[remaining[1]]=concept==='bench'?(otherPair?'route_out1':'route_flat'):template[3];
      return routes;
    }
    if(concept==='spacing'||concept==='quickSpacing'||concept==='angleSpacing'){
      // Spread three sit windows laterally with a fourth receiver widening
      // the coverage. Never put two spacing sits on a stacked release lane.
      var sorted=slots.slice().sort(function(a,b){return points[a].y-points[b].y;});
      var best=null,bestGap=-1;
      sorted.forEach(function(flat){
        var sit=sorted.filter(function(slot){return slot!==flat;});
        var gap=Math.min(points[sit[1]].y-points[sit[0]].y,points[sit[2]].y-points[sit[1]].y);
        var outsideRoom=points[flat].y<300?points[flat].y-FIELD_Y_MIN:FIELD_Y_MAX-points[flat].y;
        var score=gap+Math.min(outsideRoom,80)*0.15;
        if(gap>=18 && score>bestGap){bestGap=score;best=sit.concat([flat]);}
      });
      if(!best)return null;
      return fill(best,template);
    }
    if(template[0]==='route_smash'||concept==='stick'||concept==='curlFlat'||
       concept==='slantFlat'||concept==='snag'||concept==='shortSnag'||
       concept==='quickStickOut'||concept==='cornerFlat'||concept==='scissors'||concept==='deepScissors'){
      var pairs=pairGroups();if(!pairs.length)return null;
      var pair=choose(pairs), outer=pair[0], inner=pair[pair.length-1], order=[outer,inner];
      if(template[0]==='route_smash'||concept==='scissors'||concept==='snag'||concept==='cornerFlat')order=[inner,outer];
      if(concept==='deepScissors')order=[outer,inner];
      return fill(order.concat(rest(order)),template);
    }
    if(template[0]==='route_mesh_low'){
      if(!bySide[0].length||!bySide[1].length)return null;
      var upper=bySide[0][bySide[0].length-1], lower=bySide[1][bySide[1].length-1];
      if(points[lower].y-points[upper].y<55){upper=bySide[0][0];lower=bySide[1][0];}
      if(points[lower].y-points[upper].y<55)return null;
      var order=[upper,lower];if(!preview&&Math.random()<0.5)order.reverse();
      return fill(order.concat(rest(order)),template);
    }
    // Remaining variants retain their route combinations. Optimize the
    // placement for release room: outside WRs clear vertically or dig,
    // inside receivers run flats/corners, and short routes use open lanes.
    var bestScore=-Infinity,bestOrder=null;
    function score(order){
      var total=0;
      order.forEach(function(slot,i){
        var name=template[i], y=points[slot].y;
        var room=y<300?y-FIELD_Y_MIN:FIELD_Y_MAX-y;
        if(/route_(out[123]|flat|corner|smash)$/.test(name))total+=Math.min(room,90)*0.9;
        if(/route_(streak|post|dig[123]|sluggo)$/.test(name))total+=Math.abs(y-300)*0.15;
        if(/route_(drag|quick_slant|slant2?)$/.test(name))total+=Math.abs(y-300)*0.12;
        for(var j=0;j<i;j++)if(name===template[j])
          total+=Math.min(110,Math.abs(y-points[order[j]].y))*0.2;
      });
      if(!preview)total+=Math.random()*4;
      return total;
    }
    function permute(order,left){
      if(!left.length){var value=score(order);if(value>bestScore){bestScore=value;bestOrder=order;}return;}
      left.forEach(function(slot){permute(order.concat([slot]),left.filter(function(s){return s!==slot;}));});
    }
    permute([],slots);
    return fill(bestOrder,template);
  }
  // Score shared screen lanes. Ordinary perpendicular crossings are OK;
  // overlapping parallel segments and nearly identical endpoints are not.
  function routeClutter(a,b) {
    var score=0;
    for(var i=1;i<a.length;i++)for(var j=1;j<b.length;j++){
      var p=a[i-1],q=a[i],u=b[j-1],v=b[j];
      var ax=q[0]-p[0],ay=q[1]-p[1],bx=v[0]-u[0],by=v[1]-u[1];
      var al=Math.hypot(ax,ay),bl=Math.hypot(bx,by);
      if(al<1||bl<1||Math.abs((ax*bx+ay*by)/(al*bl))<0.88)continue;
      var along=function(t){return ((t[0]-p[0])*ax+(t[1]-p[1])*ay)/al;};
      var off=function(t){return ((t[0]-p[0])*ay-(t[1]-p[1])*ax)/al;};
      var overlap=Math.min(al,Math.max(along(u),along(v)))-Math.max(0,Math.min(along(u),along(v)));
      var distance=Math.min(Math.abs(off(u)),Math.abs(off(v)));
      if(overlap>0&&distance<22)score+=overlap*(1-distance/22);
    }
    var last=a[a.length-1],other=b[b.length-1];
    return score+Math.max(0,36-Math.hypot(last[0]-other[0],last[1]-other[1]))*1.6;
  }
  function separateRouteLanes(plan,cont) {
    var spots=formationPoints(plan,cont), offsets=Object.create(null);
    plan.rbRouteDepthOffsets=offsets;
    var local=Object.assign({},cont,{rbOffensePlan:plan});
    var slots=Object.keys(plan.routes).map(Number), previews={};
    function preview(slot){
      var p=Object.assign({gmlinum:slot},spots[slot]);
      var path=customRoutePoints(p,plan.routes[slot],local);
      if(!path)return [];
      var art=compactRouteArt(path,true)||path;
      var sign=p.y>300?-1:1;
      return art.map(function(pt){return [p.x+pt[0],p.y+pt[1]*sign];});
    }
    slots.forEach(function(slot){offsets[slot]=0;previews[slot]=preview(slot);});
    function total(){
      var value=0;
      slots.forEach(function(slot,i){for(var j=0;j<i;j++){
        var a=previews[slot],b=previews[slots[j]];
        if(a.length&&b.length)value+=routeClutter(a,b);
      }});
      return value;
    }
    var original=total();
    // Score the complete layout, including both directions of each pair.
    // Never accept an adjustment that makes the visible art worse.
    for(var pass=0;pass<2;pass++)slots.forEach(function(slot){
      var best=offsets[slot], bestArt=previews[slot], bestRaw=total();
      var bestCost=bestRaw+Math.abs(best)*5+Math.max(0,best)*2;
      [0,-0.75,0.75,-1.5,1.5,-2.25,2.25].forEach(function(offset){
        offsets[slot]=offset;var art=preview(slot);previews[slot]=art;
        var raw=total(), value=raw+Math.abs(offset)*5+Math.max(0,offset)*2;
        if(raw<=bestRaw+0.0001&&value+0.01<bestCost){best=offset;bestArt=art;bestCost=value;bestRaw=raw;}
      });
      offsets[slot]=best;previews[slot]=bestArt;
    });
    if(total()>original+0.001)slots.forEach(function(slot){offsets[slot]=0;});
    return offsets;
  }
  function makePlan(cont) {
    var mid = fieldY(Number(cont.gmly_scrim) || 300);
    var converted = Math.random() < 0.5 ? 8 : 10;
    var call=offenseCall(cont);
    var concept=weightedConcept(cont, call);
    var plan = {
      name:null, convertedWrSlot:converted, teSlot:converted === 8 ? 10 : 8,
      wideRB:false, // RB stays in the backfield in every personnel package.
      serial:(Number(cont.rbOffenseSerial) || 0) + 1,
      mid:mid, hashShift:mid > 300 ? -36 : mid < 300 ? 36 : 0,
      wideSide:hashSide(mid), strongSide:Math.random() < 0.5 ? -1 : 1,
      leadBlock:false, call:call
    };
    var compatible=formationNames.filter(function(name){
      return !!conceptLayout(cont,Object.assign({},plan,{name:name}),concept,true);
    });
    if(!compatible.length){concept='slants';compatible=formationNames.slice();}
    // A called run lines up in a run set (two of them have a lead blocker).
    if(call==='run'){
      var runSets=compatible.filter(function(name){return RUN_FORMATIONS.indexOf(name)>=0;});
      compatible=runSets.length?runSets:RUN_FORMATIONS.filter(function(name){return formationNames.indexOf(name)>=0;});
    }
    var name=chooseName(cont,function(name){return compatible.indexOf(name)>=0;});
    plan.name=name;
    plan.leadBlock=name==='I-Form Flex (TE as FB)'||name==='Pistol Sniffer';
    if(name==='I-Form Flex (TE as FB)')plan.strongSide=0;
    plan.concept=concept;
    plan.routes=conceptLayout(cont,plan,concept,false);
    if(!plan.routes){plan.concept='slants';plan.routes=conceptLayout(cont,plan,'slants',false);}
    if(call==='run')runRoutes(plan);
    separateRouteLanes(plan,cont);
    var formationHistory=Array.isArray(cont.rbRecentFormations)?cont.rbRecentFormations:[];
    cont.rbRecentFormations=formationHistory.concat([name]).slice(-4);
    var history=Array.isArray(cont.rbRecentPassConcepts)?cont.rbRecentPassConcepts:[];
    cont.rbRecentPassConcepts=history.concat([plan.concept]).slice(-8);
    cont.rbOffenseSerial = plan.serial;
    cont.rbOffensePlan = plan;
    return plan;
  }
  // Called run: every receiver shows a hitch (the quick option throw) and
  // turns into a stalk blocker once the ball is handed off (offenseAim).
  function runRoutes(plan) {
    [8,9,10,11].forEach(function(slot){
      if(slot===Number(plan.teSlot)&&plan.leadBlock)return;
      plan.routes[slot]='route_hitch';
    });
    plan.concept='run';
  }
  function setPoint(points, slot, x, y) {
    points[slot] = {x:Number(x), y:fieldY(y), rawY:Number(y)};
  }
  function formationPoints(plan, cont) {
    var dir = dirFor(cont), scrim = Number(cont.gmlx_scrim) || 1300;
    var mid = fieldY(Number(cont.gmly_scrim) || plan.mid || 300);
    var shift = mid > 300 ? -36 : mid < 300 ? 36 : 0;
    // Re-evaluate from the actual spot, not a plan cached before setup moved
    // the ball. World Y sidelines do not reverse with the drive direction.
    var wideSide = mid > 300 ? -1 : mid < 300 ? 1 : Number(plan.wideSide) < 0 ? -1 : 1;
    var strong = Number(plan.strongSide) || wideSide;
    var lineX = scrim - dir * 10;
    var points = Object.create(null);
    var wrs = [9, 11, Number(plan.convertedWrSlot)];
    var qDepth = 80, qbX, rbX, rbY;
    for (var i = 0; i < 5; i++)
      setPoint(points, i + 3, lineX, mid + (i - 2) * 15);

    var offsets = [145 * wideSide, 95 * wideSide, -145 * wideSide];
    for (var w = 0; w < 3; w++)
      setPoint(points, wrs[w], scrim - dir * 20, mid + offsets[w] + shift);

    switch (plan.name) {
      case 'Ace / Singleback':
        qDepth = 28; qbX = scrim - dir * qDepth;
        rbX = qbX - dir * 112; rbY = mid; // 2 yards deeper than original Ace, mirrored.
        break;
      case 'Pistol H-Back':
      case 'Pistol Sniffer':
        qDepth = 60; qbX = scrim - dir * qDepth;
        rbX = scrim - dir * 100; rbY = mid;
        break;
      case 'I-Form Flex (TE as FB)':
        qDepth = 28; qbX = scrim - dir * qDepth;
        rbX = qbX - dir * 112; rbY = mid; // 2 yards deeper than original I-Form.
        break;
      default:
        qDepth = 80; qbX = scrim - dir * qDepth;
        rbX = qbX; rbY = mid + strong * 58;
        break;
    }
    setPoint(points, 1, qbX, mid);
    setPoint(points, 2, rbX, rbY);

    var teX = lineX, teY = mid + strong * 46;
    if (plan.name === 'Spread Gun' || plan.name === 'Gun Stack')
      teY = mid - strong * 46;
    if (plan.name === 'Trips Shotgun') {
      var tripSign = wideSide;
      for (var t = 0; t < 3; t++)
        setPoint(points, wrs[t], scrim - dir * (18 + t * 7),
          mid + shift + tripSign * (78 + t * 27));
      rbY = mid - tripSign * 52;
      setPoint(points, 2, qbX, rbY);
      teY = mid - tripSign * 64;
    } else if (plan.name === 'Spread Empty') {
      // Keep the back next to the QB instead of splitting him out wide.
      setPoint(points, 2, qbX, mid - strong * 52);
      teX = scrim - dir * 34;
      teY = mid + shift + 48;
    } else if (plan.name === 'Gun Bunch') {
      var bunch = wideSide;
      var bunchYs = [78, 100, 122];
      var bunchDepths = [18, 31, 18];
      for (var b = 0; b < 3; b++)
        setPoint(points, wrs[b], scrim - dir * bunchDepths[b],
          mid + shift + bunch * bunchYs[b]);
      teX = scrim - dir * 42;
      // Backside TE prevents four receivers crowding the bunch side.
      teY = mid - bunch * 60;
    } else if (plan.name === 'I-Form Flex (TE as FB)') {
      teX = scrim - dir * 60;
      teY = mid;
    } else if (plan.name === 'Gun Stack') {
      setPoint(points, wrs[0], scrim - dir * 15, mid + shift + wideSide * 100);
      setPoint(points, wrs[1], scrim - dir * 35, mid + shift + wideSide * 100);
      setPoint(points, wrs[2], scrim - dir * 20, mid + shift - wideSide * 150);
      teY = mid + shift - wideSide * 46;
    } else if (plan.name === 'Pistol Sniffer') {
      teX = scrim - dir * 30;
      teY = mid + strong * 18;
    } else if (plan.name === 'Empty Double Stack') {
      setPoint(points, wrs[0], scrim - dir * 20, mid + shift - wideSide * 150);
      setPoint(points, wrs[1], scrim - dir * 17, mid + shift + wideSide * 120);
      setPoint(points, wrs[2], scrim - dir * 37, mid + shift + wideSide * 120);
      setPoint(points, 2, qbX, mid - wideSide * 52);
      teX = scrim - dir * 34;
      teY = mid + shift + wideSide * 54;
    }
    // Restore role-specific locations after any setPoint calls above.
    if (plan.name === 'Trips Shotgun') {
      setPoint(points, 2, qbX, rbY);
    }
    setPoint(points, Number(plan.teSlot), teX, teY);
    setPoint(points, 1, qbX, mid);
    if (plan.name !== 'Spread Empty' && plan.name !== 'Empty Double Stack')
      setPoint(points, 2, rbX, rbY);
    // Move the RB 2 yards (40px) deeper in every formation EXCEPT Ace and
    // I-Form. Apply after all special RB overrides (Trips, Empty, Pistol).
    if (plan.name !== 'Ace / Singleback' &&
        plan.name !== 'I-Form Flex (TE as FB)') {
      var rbSpot = points[2];
      if (rbSpot) setPoint(points, 2, rbSpot.x - dir * 40, rbSpot.y);
    }
    // Shift the entire receiver surface as a unit at either hash. Independent
    // clamping moved multiple routes onto the same sideline lane and placed
    // trips on the short side instead of expanding into available grass.
    var minY = Infinity, maxY = -Infinity;
    for (var wi = 0; wi < wrs.length; wi++) {
      var wp = points[wrs[wi]];
      if (!wp) continue;
      minY = Math.min(minY, wp.rawY);
      maxY = Math.max(maxY, wp.rawY);
    }
    var shiftY = 0, safeMin = FIELD_Y_MIN + 22, safeMax = FIELD_Y_MAX - 22;
    if (minY < safeMin) shiftY = safeMin - minY;
    if (maxY + shiftY > safeMax) shiftY += safeMax - (maxY + shiftY);
    for (var wj = 0; wj < wrs.length; wj++) {
      var receiverPoint = points[wrs[wj]];
      if (receiverPoint) receiverPoint.y = fieldY(receiverPoint.rawY + shiftY);
    }
    return points;
  }
  function constrainRoute(p) {
    if (!p || !p.gmlmy_route || typeof root.path_exists !== 'function' ||
        !root.path_exists(p.gmlmy_route) || typeof root.path_get_number !== 'function' ||
        typeof root.path_change_point !== 'function') return false;
    var startY = Number(p.gmlmy_route_starty);
    if (!Number.isFinite(startY)) startY = Number(p.y);
    if (!Number.isFinite(startY)) return false;
    var ySign = startY > 300 ? -1 : 1;
    var minY = FIELD_Y_MIN + 10, maxY = FIELD_Y_MAX - 10;
    try {
      var count = root.path_get_number(p.gmlmy_route);
      for (var i = 0; i < count; i++) {
        var offsetY = Number(root.path_get_point_y(p.gmlmy_route, i));
        var offsetX = Number(root.path_get_point_x(p.gmlmy_route, i));
        var speed = Number(root.path_get_point_speed(p.gmlmy_route, i));
        if (!Number.isFinite(offsetY) || !Number.isFinite(offsetX)) continue;
        var absoluteY = startY + ySign * offsetY;
        var safeY = clamp(absoluteY, minY, maxY);
        if (Math.abs(safeY - absoluteY) > 0.01)
          root.path_change_point(p.gmlmy_route, i, offsetX,
            (safeY - startY) / ySign, Number.isFinite(speed) ? speed : 100);
      }
      return true;
    } catch (_) { return false; }
  }
  function rebaseRoute(p) {
    if (!p) return;
    p.gmlmy_route_startx = Number(p.x);
    p.gmlmy_route_starty = Number(p.y);
    p.gmlmy_route_point = 0;
    constrainRoute(p);
  }
  function assignRoute(p, name, cont) {
    if (!p || !name) return;
    if(name==='route_curl')name='route_dig1';
    p.gmlmy_route_name = name;
    p.rbOffenseWaypoint = 1;
    p.rbOffenseRouteFinished = false;
    p.rbScrambleDrill = null;
    p.rbOffenseLiveRouteAt = 0;
    p.rbOffenseLiveRouteSerial = null;
    p.rbOffenseLastMotionAt = 0;
    p.rbOffenseLastMotionX = null;
    p.rbOffenseLastMotionY = null;
    p.rbOffenseCrossing = null;
    p.rbOffenseScrambleAction = null;
    var custom=cont && customRoutePoints(p,name,cont);
    var asset=routeAssets[name];
    if(custom && !Number.isFinite(asset))asset=routeAssets.route_slant;
    if (!Number.isFinite(asset) || typeof root.path_duplicate !== 'function') return;
    try {
      if (p.gmlmy_route && root.path_exists(p.gmlmy_route))
        root.path_delete(p.gmlmy_route);
      p.gmlmy_route = root.path_duplicate(root.YYASSET_REF(asset));
      if(custom && root.path_exists(p.gmlmy_route) &&
         typeof root.path_clear_points==='function' &&
         typeof root.path_add_point==='function') {
        root.path_clear_points(p.gmlmy_route);
        for(var i=0;i<custom.length;i++)
          root.path_add_point(p.gmlmy_route,custom[i][0],custom[i][1],100);
      } else if (Number(p.gmlfacing) === -1 && root.path_exists(p.gmlmy_route)) {
        root.path_mirror(p.gmlmy_route);
        root.path_shift(p.gmlmy_route,
          -root.path_get_x(p.gmlmy_route, 0), 0);
      }
      // Duplicated native receiver paths may inherit smooth interpolation.
      // Use straight segments for both native and custom WR/TE routes.
      if(typeof root.path_set_kind==='function' && root.path_exists(p.gmlmy_route))
        root.path_set_kind(p.gmlmy_route,0);
      rebaseRoute(p);
      if (defense.hideRouteAndUpdateDirection)
        defense.hideRouteAndUpdateDirection(p);
    } catch (_) { /* Keep route names usable if the runner lacks path helpers. */ }
  }
  function applyFormation(p, cont) {
    if (!p || !p.gmloffense || !cont || !isScrimmage(cont)) return false;
    var plan = cont.rbOffensePlan;
    if (!plan) plan = makePlan(cont);
    var slot = Number(p.gmlinum), points = formationPoints(plan, cont);
    var point = points[slot];
    if (!point) return false;
    p.x = clamp(point.x, 110, 2490);
    p.y = fieldY(point.y);
    // CPU and human offense must both face the controller's actual drive
    // direction on every snap, even in fixed Left/Right mode after a turnover.
    var offenseFacing = dirFor(cont);
    p.gmlfacing = offenseFacing;
    p.gmlgoalline_attack = offenseFacing === 1 ? 2300 : 300;
    p.gmlgoalline_defend = offenseFacing === 1 ? 300 : 2300;
    p.depth = -Number(p.y) * 10 + (Number(p.gmlrandyards) || 0) * 0.1;
    p.rbOffenseThirdWr = slot === Number(plan.convertedWrSlot);
    p.rbOffenseLeadBlock = slot === Number(plan.teSlot) && !!plan.leadBlock;
    p.rbOffenseFormationSerial = plan.serial;
    if (slot === 1) {
      p.gmlposition = 1;
      // Use the ORIGINAL GameMaker QB dropback route (asset 0x05000016),
      // not a custom X-coordinate teleport. The native game only attaches
      // this path on roughly half its snaps; attach it to every pass play.
      // The existing AI controls acceleration, collision, route completion,
      // and manual QB input for both offenses.
      p.rbQBDropping = false;
      if (!cont.gmlrunning_play && plan.call !== 'run' &&
          typeof root.path_duplicate === 'function') {
        try {
          if (p.gmlmy_route && typeof root.path_exists === 'function' &&
              root.path_exists(p.gmlmy_route) &&
              typeof root.path_delete === 'function')
            root.path_delete(p.gmlmy_route);
          var nativeQBPath = root.path_duplicate(root.YYASSET_REF(0x05000016));
          if (nativeQBPath && typeof root.path_exists === 'function' &&
              root.path_exists(nativeQBPath)) {
            p.gmlmy_route = nativeQBPath;
            // Match the native s_set_position_offense facing transform.
            if (Number(p.gmlfacing) === -1 &&
                typeof root.path_mirror === 'function' &&
                typeof root.path_shift === 'function' &&
                typeof root.path_get_x === 'function') {
              root.path_mirror(nativeQBPath);
              root.path_shift(nativeQBPath, -root.path_get_x(nativeQBPath, 0), 0);
            }
            rebaseRoute(p);
            console.info('[RBC27 QB] native drop route', plan.name,
              'direction', dirFor(cont), 'possession', cont.gmlpossession);
          } else {
            console.warn('[RBC27 QB] native route asset unavailable', plan.name);
          }
        } catch (err) {
          console.warn('[RBC27 QB] native route setup failed', plan.name, err);
        }
      }
    }
    else if (slot === 2) p.gmlposition = 2;
    else if (slot >= 3 && slot <= 7) p.gmlposition = 5;
    else if (slot === Number(plan.teSlot)) p.gmlposition = 3;
    else if (slot === Number(plan.convertedWrSlot) || slot === 9 || slot === 11)
      p.gmlposition = 4;
    // Keep the TE on his roster map for player ratings. The run-play lead
    // block is applied by the live movement hook, so this can remain a
    // receiving TE on play-action.
    p.gmlte_blocking = false;
    if (p.gmlposition === 5) {
      p.rbOffenseAnchorX = p.x;
      p.rbOffenseAnchorY = p.y;
    }
    if (p.gmlposition === 4 || (p.gmlposition === 3 && !p.gmlte_blocking))
      assignRoute(p, plan.routes[slot], cont);
    else if (p.gmlposition === 3 && p.rbOffenseLeadBlock &&
             !p.gmlmy_route_name)
      assignRoute(p, 'route_fb_1');
    // The native setup built the RB path before this formation moved him.
    // Rebase that path now so he does not run back to the old random spot.
    if ((slot === 1 || slot === 2) && p.gmlmy_route) rebaseRoute(p);
    if (slot === 2 && plan.wideRB) assignRoute(p, plan.routes[2] || 'route_flat');
    // Defensive formation generation can precede the last WR/TE spawn.
    // Once all five targets have been placed, rebuild its match assignments
    // and correct any defenders who were aligned against stale positions.
    if (cont.rbDefenseAssignments && slot >= 8)
      cont.rbDefenseAssignments = null;
    if (cont.rbOffenseDefenseAlignedSerial !== plan.serial &&
        root.RBDefenseRework &&
        typeof root.RBDefenseRework.alignDefender === 'function') {
      var eligible = list(PLAYER_OFFENSE).filter(function (q) {
        return q && !q.gmldead && q.gmloffense &&
          [2,3,4].indexOf(Number(q.gmlposition)) >= 0;
      });
      if (eligible.length === 5 && eligible.every(function (q) {
          return Number(q.rbOffenseFormationSerial) === plan.serial;
        })) {
        cont.rbDefenseAssignments = null;
        var formed = list(PLAYER_DEFENSE);
        if (formed.length) {
          formed.forEach(function (d) {
            if (d && !d.gmldead && !d.gmloffense)
              root.RBDefenseRework.alignDefender(d, cont);
          });
          cont.rbOffenseDefenseAlignedSerial = plan.serial;
        }
      }
    }
    return true;
  }
  function setMove(p, x, y, force) {
    if (typeof root.point_direction !== 'function') return;
    p.gmljdir = root.point_direction(p.x, p.y, x, y);
    p.gmljforce = force;
  }
  function chaseStegallPass(p,ball) {
    var map=p&&p.gmlpmap;
    if(!p||!p.gmloffense||!map||map===-4||!ball||
       typeof root.ds_exists!=='function'||
       typeof root.ds_map_find_value!=='function')return false;
    var inFlight=Number(ball.gmlstate)===3&&!ball.gmlis_dead&&
      (!ball.gmlholder||ball.gmlholder===-4);
    // Clear the previous throw's destination as soon as the ball is caught,
    // dead, or otherwise leaves its airborne state. The next pass gets a
    // completely fresh landing-point lock.
    if(!inFlight){
      if(ball.rbStegallLockedLanding)delete ball.rbStegallLockedLanding;
      return false;
    }
    try{
      if(!root.ds_exists(map,1)||
         Number(root.ds_map_find_value(map,'rb_stegall_easter_egg'))!==1)
        return false;
    }catch(_){return false;}
    var locked=ball.rbStegallLockedLanding;
    if(!locked){
      // Wait only for the first real movement sample, then freeze the
      // projected catch point for the entire flight. Never chase the moving
      // football or continually recalculate a moving target.
      var arrival=typeof defense.predictPassArrival==='function'?
        defense.predictPassArrival(ball):null;
      if(arrival&&Number.isFinite(arrival.rawX)&&Number.isFinite(arrival.y)){
        locked=ball.rbStegallLockedLanding={
          x:clamp(arrival.rawX,108,2492),
          y:fieldY(arrival.y)
        };
      }else{
        // passArrival deliberately needs a second real ball-position sample
        // before it can calculate the landing point. Do NOT consume receiver
        // steering or zero his movement during that sampling frame: doing so
        // makes James stop at the release point. Let his ordinary route AI
        // carry him forward for this one frame, then lock onto the projection.
        return false;
      }
    }
    var tx=locked.x,ty=locked.y;
    var dx=tx-Number(p.x),dy=ty-Number(p.y);
    var gap=Math.hypot(dx,dy);
    if(gap<18){
      // Kill residual momentum as well as steering. With his 10x speed,
      // zeroing only gmljforce lets him slide straight past the catch point.
      p.gmljforce=0;p.hspeed=0;p.vspeed=0;
    }else{
      setMove(p,tx,ty,1);
    }
    p.rbOffenseBallPursuit=true;
    p.rbOffenseStegallChase=true;
    return true;
  }

  // Native route AI sometimes continues straight past a dig/comeback cut
  // or stops at the final path point. Track the existing path waypoints
  // independently and steer only eligible WR/TE during a live PASS play.
  function routeWaypoint(p) {
    var path=p && p.gmlmy_route;
    if (!path || !root.path_exists || !root.path_exists(path) ||
        !root.path_get_number || !root.path_get_point_x ||
        !root.path_get_point_y) return null;
    var count=Number(root.path_get_number(path));
    if (!Number.isFinite(count) || count<2) return null;
    var index=Math.max(1,Math.floor(Number(p.rbOffenseWaypoint)||1));
    var startX=Number(p.gmlmy_route_startx);
    var startY=Number(p.gmlmy_route_starty);
    if (!Number.isFinite(startX) || !Number.isFinite(startY)) return null;
    var side=startY>300?-1:1;
    // Each path was already mirrored for leftward possessions in assignRoute.
    for(;index<count;index++){
      var rawX=startX+Number(root.path_get_point_x(path,index));
      var rawY=startY+side*Number(root.path_get_point_y(path,index));
      if(!Number.isFinite(rawX)||!Number.isFinite(rawY))return null;
      var x=clamp(rawX,115,2485), y=fieldY(rawY);
      var radius=customRouteNames[p.gmlmy_route_name]?9:17;
      if(Math.hypot(Number(p.x)-x,Number(p.y)-y)>radius) {
        p.rbOffenseWaypoint=index;
        return {x:x,y:y,finished:false};
      }
    }
    p.rbOffenseWaypoint=index;
    return {finished:index>=count};
  }
  // After the scripted route, use an actual scramble drill instead of
  // extending every WR on a go route. Outside receivers work back to the QB;
  // slots and TEs cross through space. Every movement is a short, persistent
  // destination, not a fresh forward target each AI tick.
  function scrambleDrillTarget(p,cont,phase) {
    var dir=dirFor(cont), scrim=Number(cont.gmlx_scrim)||1300;
    var x=Number(p.x), y=Number(p.y), side=y<300?-1:1;
    var depth=(x-scrim)*dir;
    var slot=Number(p.gmlinum);
    var outside=slot===9||slot===11;
    var qb=null, receivers=list(PLAYER_OFFENSE);
    for(var k=0;k<receivers.length;k++)
      if(receivers[k]&&receivers[k].gmloffense&&
         Number(receivers[k].gmlposition)===1){qb=receivers[k];break;}
    var qbY=qb?Number(qb.y):Number(cont.gmly_scrim)||300;
    var defenders=list(PLAYER_DEFENSE), closest=null, distance=Infinity;
    for(var j=0;j<defenders.length;j++){
      var d=defenders[j];
      if(!d||d.gmldead)continue;
      var gap=Math.hypot(Number(d.x)-x,Number(d.y)-y);
      if(gap<distance){distance=gap;closest=d;}
    }
    var step=phase%4, tx=x, ty=y, action='cross';
    var inside=y<300?1:-1; // Follow a crossing route toward field center.
    if(y<=FIELD_Y_MIN+38)inside=1;
    if(y>=FIELD_Y_MAX-38)inside=-1;
    if(step===0){
      var name=p.gmlmy_route_name;
      var boundary=Math.min(y-FIELD_Y_MIN,FIELD_Y_MAX-y)<52;
      if(boundary && /^(route_out[123]|route_inout|route_smash|route_flat)$/.test(name)){
        var serial=Number(p.rbOffenseFormationSerial)||0;
        var turn=((serial*37+slot*13)%10+10)%10;
        if(turn<5){
          action='boundary-in';
          tx=x+dir*8; ty=y+inside*105;
        } else {
          action='boundary-up';
          tx=x+dir*85; ty=y+inside*10;
        }
      }else if(name==='route_curl'||name==='route_comeback'||name==='route_short_comeback'||name==='route_hitch'){
        // The comeback has already broken toward the quarterback.
        // Immediately move laterally into a fresh throwing window instead
        // of settling on its final path point or doubling back again.
        action='cross';
        tx=x-dir*16;
        ty=y+inside*95;
      }else if(outside && depth>115){
        action='come-back';
        tx=x-dir*Math.min(96,Math.max(45,depth-45));
        ty=y+inside*30;
      }else{
        action='cross';
        // Shallow routes should seek lateral windows, not turn into go routes.
        tx=x;
        ty=y+inside*96;
      }
    }else if(step===1){
      action='cross';
      // Run across or away from a defender, not directly upfield.
      var cross=inside;
      if(closest && distance<96){
        var away=y>=Number(closest.y)?1:-1;
        if((away===1&&y<FIELD_Y_MAX-65) ||
           (away===-1&&y>FIELD_Y_MIN+65))cross=away;
      }
      tx=x-dir*6;
      ty=y+cross*(outside?105:120);
    }else if(step===2){
      action='work-back';
      // The QB's lateral position influences where the receiver presents.
      var qbLane=clamp(qbY-y,-65,65);
      tx=x-dir*(depth>70?72:25);
      ty=y+qbLane*0.55+inside*22;
    }else{
      action='find-space';
      // Drift into a new throwing window, then loop the scramble pattern.
      // No phase is an unrestricted straight vertical sprint.
      tx=x+dir*5;
      ty=y+inside*85;
      if(closest && distance<115){
        ty+=clamp(y-Number(closest.y),-28,28);
      }
    }
    // Present the QB with legal windows inside both sidelines. Avoid
    // running backward through the offensive line on a broken play.
    var minimum=scrim+dir*18;
    if((tx-minimum)*dir<0)tx=minimum;
    return {x:clamp(tx,115,2485),y:clamp(ty,FIELD_Y_MIN+16,FIELD_Y_MAX-16),
      action:action,phase:phase};
  }
  function extendRoute(p,cont) {
    // Go and post routes may continue vertically after finishing. Posts
    // carry inward toward midfield; every shorter route runs a scramble drill.
    var routeName=p.gmlmy_route_name;
    if (/^route_(streak|post|seam|fade|wheel|switch_inside|switch_outside|bender)$/.test(routeName)) {
      var isPost=routeName==='route_post';
      var y=Number(p.y),inside=y<300?1:-1;
      p.rbScrambleDrill=null;
      p.rbOffenseScrambleAction=isPost?'post':'go';
      return {x:clamp(Number(p.x)+dirFor(cont)*115,115,2485),
        y:fieldY(y+(isPost&&Math.abs(y-300)>24?inside*48:0))};
    }
    var now=Date.now(), serial=Number(p.rbOffenseFormationSerial)||0;
    var drill=p.rbScrambleDrill;
    if(!drill || drill.serial!==serial) {
      drill={serial:serial,phase:0,startedAt:now};
      var initial=scrambleDrillTarget(p,cont,0);
      drill.x=initial.x;drill.y=initial.y;drill.action=initial.action;
      p.rbScrambleDrill=drill;
    }
    var distance=Math.hypot(Number(p.x)-drill.x,Number(p.y)-drill.y);
    // Change objectives only after a cut is completed or the runner has
    // tried long enough. Keeps the AI from jittering between directions.
    if(distance<22 || (now-drill.startedAt>1800 && distance<90)){
      drill.phase++;
      var next=scrambleDrillTarget(p,cont,drill.phase);
      drill.x=next.x;drill.y=next.y;drill.action=next.action;
      drill.startedAt=now;
    }
    p.rbOffenseScrambleAction=drill.action;
    return {x:drill.x,y:drill.y};
  }
  function receiverSteer(p,cont,ball) {
    if(!p||!cont||!ball||cont.gmlrunning_play||
       (Number(p.gmlposition)!==3&&Number(p.gmlposition)!==4))return false;
    var state=Number(ball.gmlstate);
    if(state!==3 && ball.rbStegallLockedLanding)delete ball.rbStegallLockedLanding;
    // James's pass pursuit must run before ordinary route eligibility checks:
    // the secret WR may have no native route name (or may be in a route state
    // ordinary AI marks as blocking). Those checks previously bypassed his
    // locked target and left him following normal receiver AI until late flight.
    if(state===3 && chaseStegallPass(p,ball))return true;
    if(!p.gmlmy_route_name||p.gmlte_blocking)return false;
    if(state===3 && root.RBDefenseRework &&
       typeof root.RBDefenseRework.predictPassArrival==='function'){
      var arrival=root.RBDefenseRework.predictPassArrival(ball);
      var dir=dirFor(cont);
      var flightX=arrival && Number.isFinite(arrival.rawX)?arrival.rawX:
        arrival?Number(arrival.x):Number(ball.x);
      var flightY=arrival?Number(arrival.y):Number(ball.y);
      var endZone=dir===1?flightX>=2300:flightX<=300;
      if(endZone && !ball.gmlis_dead &&
         (!ball.gmlholder || ball.gmlholder===-4) &&
         Number.isFinite(flightX) && Number.isFinite(flightY)){
        // Do not use the defense's conservative back-line clamp or abandon
        // the catch because projected receiver momentum points elsewhere.
        // On the first flight frame use the ball itself until prediction
        // becomes available. Leave a small margin inside the legal back line.
        var catchX=clamp(flightX,108,2492), catchY=fieldY(flightY);
        var gap=Math.hypot(Number(p.x)-catchX,Number(p.y)-catchY);
        if(gap<220){
          if(gap<9){
            // Stop at the catch window instead of reversing toward a
            // clamped landmark or running through the back of the end zone.
            p.gmljforce=0;
            if(Number(p.hspeed)*dir>0 && (dir===1?p.x>=2480:p.x<=120))
              p.hspeed=0;
          }else{
            setMove(p,catchX,catchY,Math.min(0.96,gap/24));
          }
          p.rbOffenseBallPursuit=true;
          return true;
        }
      }
      if(arrival){
        var lead=Math.min(14,Math.max(0,arrival.frames));
        var px=Number(p.x)+Number(p.hspeed||0)*lead;
        var py=Number(p.y)+Number(p.vspeed||0)*lead;
        var distance=Math.hypot(px-arrival.x,py-arrival.y);
        if(distance<135 &&
           Math.hypot(Number(p.x)-arrival.x,Number(p.y)-arrival.y)<220){
          setMove(p,arrival.x,arrival.y,0.96);
          p.rbOffenseBallPursuit=true;
          return true;
        }
      }
      return false;
    }
    if(state!==2)return false;
    var serial=Number(p.rbOffenseFormationSerial)||0, now=Date.now();
    if(p.rbOffenseLiveRouteSerial!==serial ||
       !(Number(p.rbOffenseLiveRouteAt)>0)) {
      p.rbOffenseLiveRouteSerial=serial;
      p.rbOffenseLiveRouteAt=now;
      p.rbOffenseLastMotionAt=now;
      p.rbOffenseLastMotionX=Number(p.x);
      p.rbOffenseLastMotionY=Number(p.y);
      p.rbOffenseCrossing=null;
    }
    var elapsed=now-p.rbOffenseLiveRouteAt;
    var distanceMoved=Math.hypot(Number(p.x)-Number(p.rbOffenseLastMotionX),
      Number(p.y)-Number(p.rbOffenseLastMotionY));
    if(distanceMoved>9) {
      p.rbOffenseLastMotionAt=now;
      p.rbOffenseLastMotionX=Number(p.x);
      p.rbOffenseLastMotionY=Number(p.y);
    }
    var stalled=now-Number(p.rbOffenseLastMotionAt)>700;
    // Once the scripted route ends, stay in the scramble drill instead of
    // re-acquiring the final waypoint on subsequent movement callbacks.
    var route=p.rbOffenseRouteFinished?{finished:true}:routeWaypoint(p);
    // Never time out a valid, moving route. The old unconditional 3-second
    // fallback interrupted slants, digs and other long-developing cuts.
    // Recover missing paths, or a native comeback that has stopped moving.
    var recover=!route && (elapsed>4500 || (elapsed>1400 && stalled));
    var stuckRoute=route && !route.finished && stalled &&
      elapsed>(/comeback|hitch/.test(p.gmlmy_route_name)?1500:2400);
    if(!route && !recover)return false;
    var finished=!!(route && route.finished) || recover || stuckRoute;
    var target=route;
    if(finished) {
      var name=p.gmlmy_route_name;
      var crossing=/^route_(drag|mesh_low|mesh_high|quick_slant|slant2?|dig[123]|deep_over)$/.test(name);
      // Full custom routes already reach the far side. Only recover an
      // incomplete crossing if the engine lost the path or the receiver stalled.
      if(crossing) {
        var cross=p.rbOffenseCrossing;
        if(!cross || cross.serial!==serial) {
          var startY=Number(p.gmlmy_route_starty);
          if(!Number.isFinite(startY))startY=Number(p.y);
          var farY=startY<=300?FIELD_Y_MAX-22:FIELD_Y_MIN+22;
          cross={serial:serial,y:farY,x:Number(p.x),
            done:!!(route&&route.finished&&!recover&&!stuckRoute)};
          p.rbOffenseCrossing=cross;
        }
        if(!cross.done && Math.abs(Number(p.y)-cross.y)>20) {
          p.rbOffenseScrambleAction='finish-cross';
          target={x:cross.x,y:cross.y};
        } else {
          cross.done=true;
          target=extendRoute(p,cont);
        }
      } else target=extendRoute(p,cont);
    }
    p.rbOffenseRouteFinished=finished;
    setMove(p,target.x,target.y,finished?0.85:0.91);
    return true;
  }

  var originalCanRun = root.gml_Script_s_can_run;
  if (typeof originalCanRun === 'function') root.gml_Script_s_can_run = function (inst, other) {
    var cont = controller(inst), plan = cont && cont.rbOffensePlan;
    if (plan && plan.wideRB) return false;
    return originalCanRun.apply(this, arguments);
  };

  var originalChoose = root.gml_Script_s_choose_defensive_formation;
  if (typeof originalChoose === 'function') {
    root.gml_Script_s_choose_defensive_formation = function (inst, other) {
      var cont = controller(inst);
      if (isScrimmage(cont)) {
        var proY = proSnapY(cont);
        if (proY != null) cont.gmly_scrim = proY;
        else if (Number.isFinite(Number(cont.gmly_down))) cont.gmly_scrim = spotAtHash(cont.gmly_down);
        makePlan(cont);
      } else if (cont) {
        cont.rbOffensePlan = null;
      }
      return originalChoose.apply(this, arguments);
    };
  }

  // Field goals skip formation selection. The first offensive player is
  // created before both lines and the ball read the controller's spot.
  if (root.RBC27 && root.gml_Script_s_set_position_offense_fg) {
    root.RBC27.hook('s_set_position_offense_fg', 'gameplay/offense-rework', function (native) {
      return function (p, other) {
        if (Number(p.gmlinum) === 1) {
          var cont = controller();
          if (Number(cont?.gmlkicking) === 1) cont.gmly_scrim = proSnapY(cont) ?? cont.gmly_scrim;
        }
        return native.apply(this, arguments);
      };
    });
  }

  var originalPosition = root.gml_Script_s_set_position_offense;
  if (typeof originalPosition === 'function') {
    root.gml_Script_s_set_position_offense = function (p, other) {
      var result = originalPosition.apply(this, arguments);
      applyFormation(p, controller());
      return result;
    };
  }

  // Native s_update_xdead uses the player's stored min/max X for the
  // final rush spot. The track can lag several yards behind the actual
  // carrier on a backfield tackle, inflating a short loss (e.g. -1 to -7).
  // For a negative-yardage rush only, include the live carrier position as
  // another candidate for forward progress; never change completed passes,
  // interceptions, kicks, positive gains, or sacks.
  var originalUpdateXdead = root.gml_Script_s_update_xdead;
  if (typeof originalUpdateXdead === 'function') {
    root.gml_Script_s_update_xdead = function (ball, other) {
      var result = originalUpdateXdead.apply(this, arguments);
      var cont = controller();
      if (!ball || !cont || !cont.gmlrunning_play ||
          !ball.gmlholder || ball.gmlholder === -4 ||
          (Number(ball.gmlstate) !== 4 && Number(ball.gmlstate) !== 6))
        return result;
      var carrier = null;
      try {
        var matches = root.GetWithArray(ball.gmlholder);
        carrier = matches && matches[0];
      } catch (_) {}
      if (!carrier || !carrier.gmloffense ||
          Number(carrier.gmlposition) !== 2) return result;
      var dir = dirFor(cont), scrim = Number(cont.gmlx_scrim);
      var recorded = Number(ball.gmlxdead), actual = Number(carrier.x);
      if (!Number.isFinite(scrim) || !Number.isFinite(recorded) ||
          !Number.isFinite(actual)) return result;
      // Correct stale negative-yardage extrema, preserving the more advanced
      // legal forward-progress spot if the carrier was driven backward.
      if ((recorded - scrim) * dir < 0 && (actual - recorded) * dir > 12)
        ball.gmlxdead = Math.max(300, Math.min(2300,
          dir === 1 ? Math.max(recorded, actual) : Math.min(recorded, actual)));
      return result;
    };
  }

  // Slot 8 or 10 becomes WR3, leaving exactly one TE on every formation.
  var originalRosterLookup = root.gml_Script_s_get_player_by_position_from_roster;
  if (typeof originalRosterLookup === 'function') {
    root.gml_Script_s_get_player_by_position_from_roster = function (inst, other, pos, rank, roster) {
      var plan = controller() && controller().rbOffensePlan;
      if (plan && inst && inst.gmloffense &&
          Number(inst.gmlinum) === Number(plan.convertedWrSlot)) {
        pos = 4;
        rank = 3;
      } else if (plan && inst && inst.gmloffense && Number(inst.gmlinum) === Number(plan.teSlot)) {
        pos = 3;
        rank = 1;
      }
      return originalRosterLookup.call(this, inst, other, pos, rank, roster);
    };
  }

  // A downfield safety should not erase an underneath window when it is
  // clearly deeper than the receiver's projected catch point. A real defender
  // at the catch point or in the ball lane remains a full threat.
  function underSafetyRelief(read, player, defenders, qb, cont) {
    if (!read || read.dangerous || Number(read.projectedSeparation) < 43 ||
        Number(read.frontThreat) <= 0 ||
        Number(read.depth) + Number(read.projectedGain || 0) > 8.5) return read;
    var dir = defense.attackDirection(cont, qb);
    var scrim = Number(cont.gmlx_scrim);
    var depth = Number(read.depth) + Number(read.projectedGain || 0);
    var targetX = Number(player.x) + (Number(player.hspeed) || 0) * 22;
    var targetY = Number(player.y) + (Number(player.vspeed) || 0) * 20;
    for (var i = 0; i < defenders.length; i++) {
      var d = defenders[i];
      if (!d || d.gmldead) continue;
      var dDepth = (Number(d.x) - scrim) * dir / 20;
      var deepShell = Number(d.gmlposition) === 9 ||
        (Number(d.gmlposition) === 8 && dDepth >= 7.5);
      if (!deepShell || dDepth < depth + 2.25) continue;
      var dx = Number(d.x) + (Number(d.hspeed) || 0) * 12 - targetX;
      var dy = Number(d.y) + (Number(d.vspeed) || 0) * 12 - targetY;
      if (dx * dir < 42 || Math.abs(dy) > 62 || Math.hypot(dx, dy) < 43) continue;
      var relief = Math.min(0.58, Math.max(0, Number(read.frontThreat) || 0));
      if (relief <= 0) return read;
      read.frontThreat = Math.max(0, read.frontThreat - relief * 0.9);
      read.coverageRisk = Math.max(0, read.coverageRisk - relief * 44);
      read.quality += relief * 27;
      return read;
    }
    return read;
  }
  var originalReceiverRead = defense.receiverRead;
  if (typeof originalReceiverRead === 'function') {
    defense.receiverRead = function (player, defenders, qb, cont) {
      var read = originalReceiverRead.apply(this, arguments);
      return underSafetyRelief(read, player, defenders || [], qb, cont);
    };
  }

  // Play art is a compact diagram, not the gameplay path. Preserve every
  // break and scale the complete polyline to at most 12 yards (240 world
  // pixels), including lateral movement. Native and online gameplay retain
  // the original full path; only the synchronous draw callback sees the
  // compact copy. Guest snapshots can update the native path in place.
  var MAX_ROUTE_ART_LENGTH=12*20;
  function compactRouteArt(points,receiver) {
    if(receiver){
      var art=[points[0]], used=0, lateral=0;
      // Show the release and first cut; keep real angles and depths.
      for(var j=1;j<points.length;j++){
        var a=points[j-1], b=points[j], dx=b[0]-a[0], dy=b[1]-a[1];
        var len=Math.hypot(dx,dy);if(len<0.001)continue;
        var f=Math.min(1,(195-used)/len,Math.abs(dy)>0?(76-lateral)/Math.abs(dy):1);
        if(f<=0)break;
        art.push([a[0]+dx*f,a[1]+dy*f]);used+=len*f;lateral+=Math.abs(dy)*f;
        if(f<1||used>=195||lateral>=76)break;
      }
      return art.length>=2?art:null;
    }
    var length=0, prev=[0,0];
    for(var i=0;i<points.length;i++){
      var point=points[i];
      length+=Math.hypot(point[0]-prev[0],point[1]-prev[1]);
      prev=point;
    }
    if(!Number.isFinite(length)||length<=MAX_ROUTE_ART_LENGTH)return null;
    var scale=MAX_ROUTE_ART_LENGTH/length;
    return points.map(function(point){return [point[0]*scale,point[1]*scale];});
  }
  var routeArtCache=new Map(), ROUTE_ART_CACHE_LIMIT=96;
  function compactDrawPath(path,receiver) {
    if(typeof root.path_exists!=='function'||!root.path_exists(path)||
       typeof root.path_get_number!=='function'||
       typeof root.path_get_point_x!=='function'||
       typeof root.path_get_point_y!=='function'||
       typeof root.path_add!=='function'||typeof root.path_add_point!=='function'||
       typeof root.path_delete!=='function')return null;
    var count=Number(root.path_get_number(path)), points=[];
    if(!Number.isInteger(count)||count<2||count>128)return null;
    for(var i=0;i<count;i++){
      var x=Number(root.path_get_point_x(path,i)), y=Number(root.path_get_point_y(path,i));
      if(!Number.isFinite(x)||!Number.isFinite(y))return null;
      points.push([x,y]);
    }
    var compact=compactRouteArt(points,receiver);
    if(!compact)return null;
    var key=(receiver?'wr:':'native:')+JSON.stringify(points), cached=routeArtCache.get(key);
    if(cached!==undefined&&root.path_exists(cached)){
      routeArtCache.delete(key);routeArtCache.set(key,cached);
      return cached;
    }
    var art=root.path_add();
    if(!root.path_exists(art))return null;
    try{
      if(typeof root.path_set_kind==='function')root.path_set_kind(art,0);
      if(typeof root.path_set_closed==='function')root.path_set_closed(art,false);
      compact.forEach(function(point){root.path_add_point(art,point[0],point[1],100);});
    }catch(err){root.path_delete(art);return null;}
    routeArtCache.set(key,art);
    if(routeArtCache.size>ROUTE_ART_CACHE_LIMIT){
      var oldest=routeArtCache.keys().next().value;
      var oldPath=routeArtCache.get(oldest);
      routeArtCache.delete(oldest);
      if(root.path_exists(oldPath))root.path_delete(oldPath);
    }
    return art;
  }
  function compactRouteDraw(original) {
    return function(p,other){
      if(!p||!p.gmloffense||p.gmldead||
         Number(p.gmlmy_route_alpha)===0)
        return original.apply(this,arguments);
      var full=p.gmlmy_route, art=null;
      try{art=compactDrawPath(full,Number(p.gmlposition)===3||Number(p.gmlposition)===4);}catch(_){}
      if(art===null)return original.apply(this,arguments);
      p.gmlmy_route=art;
      try{return original.apply(this,arguments);}
      finally{p.gmlmy_route=full;}
    };
  }
  // H2H also wraps obj_player.DrawEventBegin to hide the native route art
  // after the snap. Register the existing event rather than drawing extra
  // arrows or altering the synced route data.
  var routeArtObjects=root.JSON_game&&root.JSON_game.GMObjects;
  if(Array.isArray(routeArtObjects))routeArtObjects.forEach(function(obj){
    if(!obj||obj.pName!=='obj_player'||typeof obj.DrawEventBegin!=='function')return;
    var original=obj.DrawEventBegin, wrapped=compactRouteDraw(original);
    obj.DrawEventBegin=wrapped;
    if(root.gml_Object_obj_player_Draw_72===original)
      root.gml_Object_obj_player_Draw_72=wrapped;
  });

  // Live draw order is updated in the native registered player Step event.

  // Use the existing deep-route wait in the main decision path. If a safe,
  // shallow target is all that has developed, keep scanning until routes get
  // another half-second to open. Pressure still releases the ball quickly.
  var originalDecisionMatrix = defense.qbDecisionMatrix;
  if (typeof originalDecisionMatrix === 'function') {
    defense.qbDecisionMatrix = function (qb, cont, elapsed, pressure) {
      var plan = originalDecisionMatrix.apply(this, arguments);
      if (plan && plan.target && pressure >= 58 && elapsed < 1120) {
        var read = this.receiverRead(plan.target,
          list(PLAYER_DEFENSE), qb, cont);
        if (this.waitForDeepRoutes(read, cont, elapsed, pressure)) {
          plan.target = null;
          plan.release = false;
          plan.hasCandidate = true;
          plan.deadline = Math.max(Number(plan.deadline) || 0, 1120);
        }
      }
      return plan;
    };
  }

  // Which CPU QB scrambles are kept (and the 40% rule) moved to
  // html5game/mod/gameplay/cpu-brain.js, the owner of CPU QB scrambles.

  // Teach the opponent QB about all four legal receiving positions: WRs can
  // be slots 8/9/10/11 after the selected TE is flexed into WR3.
  defense.eligiblePassReceiver = function (p) {
    if (!p || !p.gmloffense || p.gmldead || p.gmlte_blocking) return false;
    var pos = Number(p.gmlposition), slot = Number(p.gmlinum);
    if (pos === 2) return slot === 2;
    if (pos === 3) return (slot === 8 || slot === 10) &&
      typeof p.gmlmy_route_name === 'string' && !!p.gmlmy_route_name;
    if (pos === 4) return [8, 9, 10, 11].indexOf(slot) >= 0 &&
      typeof p.gmlmy_route_name === 'string' && !!p.gmlmy_route_name;
    return false;
  };

  // QB dropbacks now run exclusively through GameMaker's original route AI.
  // Do not modify QB positions in the destination/aim callbacks.

  // Continue running through cuts and pursue catch points when the native
  // aim callback no longer fires after the final route waypoint.
  var originalReceiverDestination = root.gml_Script_s_get_destination;
  if (typeof originalReceiverDestination === 'function') {
    root.gml_Script_s_get_destination = function (p, other) {
      var result = originalReceiverDestination.apply(this, arguments);
      if (p && p.gmloffense && !p.gmldead) {
        var b = defense.ball ? defense.ball() : root.global && root.global.gmlmaster_ball;
        var c = defense.controller || controller();
        if (b && c) receiverSteer(p, c, b);
      }
      return result;
    };
    if (root.RBC27 && root.RBC27.layer) root.RBC27.layer('s_get_destination', 'gameplay/offense-rework', originalReceiverDestination);
  }

  // Keep the five linemen at their anchors during the live dropback. They may
  // engage a nearby rusher, but never run downfield looking for work.
  // Owner of s_aim_AI_offense (offense AI steering). Other files adjust an
  // offense player's AI tick through 'offense.aim' modifiers, which run
  // after this steering on every tick (blocking.js: OL push).
  var aimModifiers = root.RBC27 && root.RBC27.modifiers('offense.aim');
  function offenseAim(originalAimOffense) {
    return function (p, other) {
      var result = originalAimOffense.apply(this, arguments);
      if (!p || !p.gmloffense || p.gmldead) return result;
      var ball = defense.ball ? defense.ball() : root.global && root.global.gmlmaster_ball;
      var cont = defense.controller || controller();
      var ballState = Number(ball && ball.gmlstate);
      if (!ball || !cont || (ballState !== 2 && ballState !== 19 && ballState !== 3)) return result;
      if (ballState === 19 && stalkBlock(p, cont)) return result;
      // After native steering, enforce each WR/TE route cut and chase the
      // predicted catch window on airborne passes. The RB is untouched.
      if (receiverSteer(p,cont,ball)) return result;
      if ((Number(p.gmlposition) === 4 || Number(p.gmlposition) === 3) &&
          p.gmlmy_route_name && !p.rbOffenseLeadBlock &&
          Number.isFinite(Number(p.gmljdir))) {
        var atUpperEdge = Number(p.y) <= FIELD_Y_MIN + 3;
        var atLowerEdge = Number(p.y) >= FIELD_Y_MAX - 3;
        var outwardY = typeof root.lengthdir_y === 'function' ?
          root.lengthdir_y(1, Number(p.gmljdir)) :
          -Math.sin(Number(p.gmljdir) * Math.PI / 180);
        if ((atUpperEdge && outwardY < 0) || (atLowerEdge && outwardY > 0)) {
          var horizontal = typeof root.lengthdir_x === 'function' ?
            root.lengthdir_x(10, Number(p.gmljdir)) :
            Math.cos(Number(p.gmljdir) * Math.PI / 180) * 10;
          p.gmljdir = root.point_direction(p.x, p.y, p.x + horizontal,
            p.y + (atUpperEdge ? 8 : -8));
        }
      }
      if (Number(p.gmlposition) === 5 && ballState === 2) {
        if (p.gmltackling && p.gmltackling !== -4) return result;
        var dir = dirFor(cont), scrim = Number(cont.gmlx_scrim) || 1300;
        var anchorX = Number.isFinite(Number(p.rbOffenseAnchorX)) ?
          Number(p.rbOffenseAnchorX) : scrim - dir * 10;
        var anchorY = Number.isFinite(Number(p.rbOffenseAnchorY)) ?
          Number(p.rbOffenseAnchorY) : Number(p.y);
        var defenders = list(PLAYER_DEFENSE), threat = null, score = Infinity;
        for (var i = 0; i < defenders.length; i++) {
          var d = defenders[i];
          if (!d || d.gmldead) continue;
          var dpos = Number(d.gmlposition);
          if (dpos !== 6 && dpos !== 7 && dpos !== 8 && dpos !== 9) continue;
          var dx = Number(d.x) - Number(p.x), dy = Number(d.y) - Number(p.y);
          var ahead = dx * dir, dist = Math.hypot(dx, dy);
          if (ahead < -25 || ahead > 130 || Math.abs(dy) > 78 || dist > 138) continue;
          var candidate = dist + Math.abs(dy) * 0.18;
          if (candidate < score) { score = candidate; threat = d; }
        }
        if (threat) {
          var tx = Number(threat.x) - dir * 14;
          tx = dir > 0 ? Math.min(tx, scrim + 10) : Math.max(tx, scrim - 10);
          setMove(p, clamp(tx, 110, 2490), fieldY(threat.y), 0.78);
        } else {
          setMove(p, clamp(anchorX, 110, 2490), fieldY(anchorY), 0.28);
        }
      } else if (Number(p.gmlposition) === 3 && p.rbOffenseLeadBlock &&
                 ballState === 19 &&
                 !(p.gmltackling && p.gmltackling !== -4)) {
        var lbs = list(PLAYER_DEFENSE), rb = null, chosen = null, best = Infinity;
        var dirRun = dirFor(cont);
        var backs = list(PLAYER_OFFENSE);
        for (var b = 0; b < backs.length; b++)
          if (Number(backs[b].gmlposition) === 2) { rb = backs[b]; break; }
        for (var j = 0; j < lbs.length; j++) {
          var lb = lbs[j];
          if (!lb || lb.gmldead || Number(lb.gmlposition) !== 7) continue;
          var aheadLb = (Number(lb.x) - Number(p.x)) * dirRun;
          var lateral = Math.abs(Number(lb.y) - Number(rb ? rb.y : p.y));
          if (aheadLb < -35 || aheadLb > 190 || lateral > 88) continue;
          var value = Math.max(0, aheadLb) + lateral * 0.7;
          if (value < best) { best = value; chosen = lb; }
        }
        if (chosen)
          setMove(p, Number(chosen.x) - dirRun * 12, fieldY(chosen.y), 0.92);
      }
      return result;
    };
  }
  // Called run, after the handoff: WRs and the TE leave their hitch and
  // block the nearest defender between them and the carrier's path, the way
  // the lead blocker takes a linebacker. A block is a body in the way; it
  // never changes anyone's speed.
  function stalkBlock(p, cont) {
    var pos = Number(p.gmlposition);
    if ((pos !== 3 && pos !== 4) || p.rbOffenseLeadBlock || !calledRun(cont)) return false;
    if (p.gmltackling && p.gmltackling !== -4) return false;
    var dir = dirFor(cont), carrier = null, backs = list(PLAYER_OFFENSE);
    for (var i = 0; i < backs.length; i++)
      if (Number(backs[i].gmlposition) === 2) { carrier = backs[i]; break; }
    var defenders = list(PLAYER_DEFENSE), chosen = null, best = Infinity;
    for (var j = 0; j < defenders.length; j++) {
      var d = defenders[j];
      if (!d || d.gmldead) continue;
      var ahead = (Number(d.x) - Number(p.x)) * dir;
      var dist = Math.hypot(Number(d.x) - Number(p.x), Number(d.y) - Number(p.y));
      if (ahead < -30 || dist > 150) continue;
      var toCarrier = carrier ? Math.abs(Number(d.y) - Number(carrier.y)) : 0;
      var value = dist + toCarrier * 0.25;
      if (value < best) { best = value; chosen = d; }
    }
    if (!chosen) return false;
    // Stand between the defender and the carrier.
    var cy = carrier ? Number(carrier.y) : Number(p.y);
    var y = Number(chosen.y) + clamp(cy - Number(chosen.y), -10, 10);
    setMove(p, clamp(Number(chosen.x) - dir * 12, 110, 2490), fieldY(y), 0.9);
    return true;
  }
  if (root.RBC27) root.RBC27.hook('s_aim_AI_offense', 'gameplay/offense-ai', function (native) {
    var steer = offenseAim(native);
    return function (p, other) {
      if(root.RBC27.modifiers('control.manualMovement').apply(false,{player:p,cont:controller()}))return;
      return aimModifiers.apply(steer.apply(this, arguments), {player: p, other: other});
    };
  });

  // Existing rollout endpoints stop behind the LOS, but momentum could carry
  // the passer over it. Apply a small braking lane before crossing the line.
  var originalRolloutSteer = defense.steerRolloutQB;
  if (typeof originalRolloutSteer === 'function') {
    defense.steerRolloutQB = function (qb, cont, ball) {
      var result = originalRolloutSteer.apply(this, arguments);
      var roll = this.qbRollout;
      if (!roll || this.passReleased || !qb || !cont || !ball ||
          Number(ball.gmlstate) !== 2 || ball.gmlholder != qb.id) return result;
      var dir = dirFor(cont), scrim = Number(cont.gmlx_scrim);
      if (!Number.isFinite(scrim)) return result;
      var advance = (Number(qb.x) - scrim) * dir;
      if (advance > -28) {
        var legalX = scrim - dir * 28;
        var endpointAdvance = (Number(roll.endX) - scrim) * dir;
        if (endpointAdvance > -28) roll.endX = legalX;
        if (advance > -12) qb.x = scrim - dir * 12;
        if ((Number(qb.hspeed) || 0) * dir > 0) qb.hspeed = 0;
        qb.gmljdir = root.point_direction(qb.x, qb.y, legalX,
          fieldY(Number(roll.endY) || qb.y));
        qb.gmljforce = 0.85;
      }
      return result;
    };
  }

  // GameMaker's numeric script dispatch table was initialized with the
  // unwrapped functions before this module loaded. Keep it synchronized.
  if (root.JSON_game && Array.isArray(root.JSON_game.Scripts)) {
    [[originalPosition, root.gml_Script_s_set_position_offense],
     [originalChoose, root.gml_Script_s_choose_defensive_formation],
     [originalReceiverDestination, root.gml_Script_s_get_destination]]
      .forEach(function (pair) {
        if (typeof pair[0] !== 'function' || typeof pair[1] !== 'function') return;
        for (var i = 0; i < root.JSON_game.Scripts.length; i++)
          if (root.JSON_game.Scripts[i] === pair[0])
            root.JSON_game.Scripts[i] = pair[1];
      });
    [[1785,"gml_Script_s_set_position_offense"],
     [1846,"gml_Script_s_get_destination"],
     [1872,"gml_Script_s_aim_AI_offense"],
     [1908,"gml_Script_s_choose_defensive_formation"]]
      .forEach(function (entry) {
        if (typeof root[entry[1]] === "function")
          root.JSON_game.Scripts[entry[0]] = root[entry[1]];
      });
  }

  root.RBOffenseRework = {
    formations:formationNames.slice(),
    fieldY:fieldY,
    spotAtHash:spotAtHash,
    proSnapY:proSnapY,
    constrainRoute:constrainRoute,
    chooseFormation:chooseName,
    makePlan:makePlan,
    offenseCall:offenseCall,
    conceptGroup:function(key){return expandedConceptGroup[key]||null;},
    calledRun:calledRun,
    runFormations:RUN_FORMATIONS.slice(),
    formationPoints:formationPoints,
    applyFormation:applyFormation,
    concepts:passConcepts,
    authenticConcepts:authenticConcepts.slice(),
    conceptLayout:conceptLayout,
    customRoutePoints:customRoutePoints,
    compactRouteArt:compactRouteArt,
    separateRouteLanes:separateRouteLanes,
    routeClutter:routeClutter,
    scrambleDrillTarget:scrambleDrillTarget,
    extendRoute:extendRoute,
    receiverSteer:receiverSteer,
    // Legacy API kept for callers; QB routes are now entirely native.
    applyUserQBDrop:function(){return false;},
    applyQBDrop:function(){return false;},
    underSafetyRelief:underSafetyRelief
  };
  console.info('[RBC27 offense] Personnel, hash-aware formations, and pass AI active.');
})(typeof window !== 'undefined' ? window : null);
