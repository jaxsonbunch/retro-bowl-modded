/*
 * RBC27 blocking: the one place that decides how strong an offensive
 * lineman's block is.
 *
 *   RBC27Blocking.updateLineBlocker(p, cont, ball)
 *       sets an OL's strength and tackle limit for this play: x1.20 on a
 *       run, x0.80 on a pass (from his base values, never compounding).
 *       Called by tackling.js before every native tackle check, and by the
 *       'offense.aim' modifier below every AI tick.
 *   'offense.aim' modifier 'lineBlockForce'
 *       scales the lineman's push (gmljforce) by the same factor.
 *   'tackle.strength' modifier 'lineMatchup' (runFits, on; debug off-switch)
 *       on runs, an OL vs DL/LB block is x(1 + 0.06 per point of power
 *       edge, capped at 30%) for whichever side is stronger, both teams.
 *
 * Where the linemen GO (anchor during the dropback, pick up the nearest
 * rusher, lead blocks) is offense AI steering, owned by offense-rework.js
 * through s_aim_AI_offense. How hard a block hits in a contact check is
 * tackling.js (RBDefense.tackleStrengthBonus).
 *
 * Moved here unchanged (Dec 2026 cleanup) from gameplay-balance-2026.js.
 *
 * YOUR O-LINE (shipped, offline only; debug switch retired Dec 7)
 * Blocking is a shoving match: each frame two engaged players push each
 * other 0.025 px per point of strength and add their strength to the
 * other's "tackle count"; a blocker goes down when his count passes his
 * strength x tackle limit. gameplay-ratings.js cuts every OL to 27.5%
 * strength and 50% tackle limit, and the run/pass factor above takes
 * passes down another x0.8. So an average lineman lost every shove and
 * went down in ~0.5 s in pass protection on Medium (~0.25 s on Heisman),
 * his rating barely showed, and the native AI stood still once his first
 * block ended. For the human team's linemen only (the CPU line, and so
 * the pass rush you face on defense, is unchanged):
 *   - strength and tackle limit x LINE_BOOST by difficulty, plus a pass-pro
 *     extra, spread by the line's ratings (1-rated x0.8 of the boost,
 *     5 x1, 10 x1.2);
 *   - 'tackle.strength' modifier 'linePancake': only part of the extra
 *     strength counts toward knocking a defender down, so blocks mostly
 *     hold and drive (far less in pass protection);
 *   - 'offense.aim' modifier 'lineReengage': on runs, a lineman whose block
 *     has ended picks up the nearest free defender in front of the carrier.
 * Measured headless (straight-ahead handoffs, no jukes; yards per carry /
 * median; one session per number, sessions vary by ~1.5 ypc):
 *   before  Easy 6.3/3.2  Medium 7.2/1.5  Hard 6.5/3.3  Heisman 3.0/0.9
 *   after   Easy 10.1/5.0 Medium 7.5/4.1  Hard ~6/2-3   Heisman 3.6/0.7
 * Medium by line rating: 2-rated 4.4/0.8, 9-rated 8.0/5.6. A QB who holds
 * the ball is sacked after (median) Medium 2.9 -> 3.7 s, Hard 2.2 ->
 * 2.55 s, Heisman 1.9 -> 2.1 s.
 *
 * Online: host only. Offline O-line boost stays off; a separate pass-only
 * pickup/engagement boost counters a manually controlled QB rush.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27Blocking || !root.RBDefense) return;
  var RBC27 = root.RBC27, defense = root.RBDefense;

  // Your line, per difficulty 1-4 (Easy, Medium, Hard, Heisman); index 0
  // unused. A block lasts about strength x limit, so both get the boost.
  // The response is steep (a lineman either wins the shove or loses it),
  // so small changes here move yards per carry a lot.
  var LINE_BOOST = {
    run:         [1, 1.0, 1.2, 1.38, 1.35],
    pass:        [1, 1.4, 1.83, 2.14, 2.03],   // pass protection
    pancake:     [1, 0.6, 0.55, 0.5, 0.5],     // share of extra strength
    passPancake: [1, 0.2, 0.2, 0.2, 0.2]       // that knocks defenders down
  };
  var RATING_SPREAD = 0.05;   // per rating point from 5
  var REENGAGE_RANGE = 70;    // px from the lineman

  // Fixed online tuning; never uses a player's local debug settings.
  var H2H_RUSH = {h2hRushBlock: 1.60, h2hRushPancake: 0.20,
    h2hRushPickup: 1.10, h2hRushRange: 100, h2hRushContact: 20};
  RBC27.knobs('Online', Object.keys(H2H_RUSH).map(function (key) {
    return {key: key, label: key, base: H2H_RUSH[key], online: H2H_RUSH[key], fixed: true};
  }));
  function h2hKnob(key) {
    return root.RBC27Knobs ? root.RBC27Knobs.knob(key) : H2H_RUSH[key];
  }

  function overrides() {
    var o = root.__rbOverrides;            // headless measurement only
    return o && typeof o === 'object' && o.ol ? o.ol : null;
  }
  function lineOn() {
    if (RBC27.online()) return false;
    var o = overrides();
    if (o && typeof o.on === 'boolean') return o.on;
    return true;
  }
  function level(cont) {
    var d = root.RBC27Difficulty;
    return d ? d.table(cont) : 2;
  }
  function boostTable(name, cont) {
    var o = overrides(), t = (o && o[name]) || LINE_BOOST[name];
    return Number(t[level(cont)]) || 1;
  }
  function humanLineman(p, c) {
    if (!p || !p.gmloffense || Number(p.gmlposition) !== 5 || !c) return false;
    if (Number(c.gmlkicking) !== 0) return false;
    var ratings = root.RBGameplayRatings;
    if (ratings && typeof ratings.playerIsCPU === 'function') return !ratings.playerIsCPU(p, c);
    return Number(c.gmlpossession) === Number(c.gmlhuman_team);
  }
  // 0.8 (all 1s) .. 1 (all 5s) .. 1.2 (10s, 8.1 after the soft cap).
  function ratingFactor(p) {
    if (p.rbOLRatingMap === p.gmlpmap && Number.isFinite(p.rbOLRatingFactor))
      return p.rbOLRatingFactor;
    var r = 5, ratings = root.RBGameplayRatings;
    try {
      if (ratings && p.gmlpmap != null && p.gmlpmap !== -4 && p.gmlpmap !== 0) {
        var s = Number(root.gml_Script_s_get_attribute(p, p, p.gmlpmap, 'strength'));
        var k = Number(root.gml_Script_s_get_attribute(p, p, p.gmlpmap, 'skill'));
        if (Number.isFinite(s) && Number.isFinite(k))
          r = (ratings.gameplayRating(s) + ratings.gameplayRating(k)) / 2;
      }
    } catch (_) {}
    p.rbOLRatingMap = p.gmlpmap;
    p.rbOLRatingFactor = 1 + RATING_SPREAD * (r - 5);
    return p.rbOLRatingFactor;
  }
  // This lineman's strength/limit boost for this play (1 = none).
  function lineBoost(p, c, run) {
    if (!lineOn() || !humanLineman(p, c)) return 1;
    return 1 + (boostTable(run ? 'run' : 'pass', c) - 1) * ratingFactor(p);
  }

  function clamp(x, low, high) {
    return Math.max(low, Math.min(high, Number(x) || 0));
  }
  function controller() { return RBC27.controller(); }
  function ball() {
    // gmlmaster_ball is usually an instance HANDLE, not the ball instance.
    var handle = root.global && root.global.gmlmaster_ball;
    if (handle && typeof handle === 'object' &&
        handle.gmlstate !== undefined) return handle;
    try {
      var found = root.GetWithArray(handle);
      if (found && found[0] && found[0].gmlstate !== undefined)
        return found[0];
    } catch (_) {}
    try { return defense.ball ? defense.ball() : null; } catch (_) { return null; }
  }
  function runPlay(c, b) {
    return !!(c && (c.gmlrunning_play || b && Number(b.gmlstate) === 19));
  }

  // During every native tackle/contact check, OL gets the play-specific
  // run/pass multiplier on contact strength AND resistance, not just one.
  function updateLineBlocker(p,c,b) {
    if (!p || !p.gmloffense || Number(p.gmlposition)!==5) return 1;
    if (!Number.isFinite(Number(p.rbOLBaseStrength))) {
      p.rbOLBaseStrength=Number(p.gmlstrength) || 0;
      p.rbOLBaseTackleLimit=Number(p.gmlmy_tackle_limit) || 0;
    }
    // Reduce pass protection more than run blocking to restore DL pressure.
    var run=runPlay(c,b);
    var factor=run?1.20:0.80;
    var boost=lineBoost(p,c,run);
    var rush = !run && onlineRush(c,b);
    var h2hBoost = rush && (engagedWith(p,rush.player) ||
      (!hasTarget(p) && p.rbH2HBlitzTarget === rush.player &&
        Math.hypot(p.x-rush.player.x,p.y-rush.player.y) <= 34)) ?
      1 + (h2hKnob('h2hRushBlock') - 1) * ratingFactor(p) : 1;
    p.rbOLH2HBoost=h2hBoost;
    boost *= h2hBoost;
    p.rbOLBlockMultiplier=factor;
    p.rbOLLineBoost=boost;
    p.rbOLLineRun=run;
    p.gmlstrength=p.rbOLBaseStrength*factor*boost;
    p.gmlmy_tackle_limit=RBC27.modifiers('blocking.resistance').apply(p.rbOLBaseTackleLimit*factor*boost,
      {player:p, cont:c, ball:b, run:run});
    return factor;
  }

  // Knockdown pressure is strength x bonus: hand back only part of your
  // line's extra strength there, so blocks mostly hold and drive.
  RBC27.modifiers('tackle.strength').add('linePancake', function (value, ctx) {
    var p = ctx.attacker, s = Number(p && p.rbOLLineBoost);
    if (!(s > 1) || !p.gmloffense || Number(p.gmlposition) !== 5 ||
        !ctx.target || ctx.target.gmloffense || !lineOn()) return value;
    var keep = boostTable(p.rbOLLineRun ? 'pancake' : 'passPancake', ctx.cont || controller());
    return value * (1 + (s - 1) * keep) / s;
  });

  // Line matchups on runs (runFits, the run-game toggle owned by
  // defense-rework.js; shipped off while being tested). Both teams: when
  // an offensive lineman and a defensive lineman or linebacker shove each
  // other on a run, the better player (strength + skill, as the match
  // rates them) pushes harder: x(1 + LINE_MATCH per rating point of gap),
  // capped at LINE_MATCH_CAP either way. Equal players: no change. A
  // 5-star tackle drives a 2-star end; a 5-star end sheds a 2-star guard.
  var LINE_MATCH = 0.06, LINE_MATCH_CAP = 0.3;
  function matchupFactor(mine, theirs) {
    var r = root.RBGameplayRatings;
    if (!r || typeof r.power !== 'function') return 1;
    var gap = Number(r.power(mine)) - Number(r.power(theirs));
    if (!Number.isFinite(gap)) return 1;
    return 1 + Math.max(-LINE_MATCH_CAP, Math.min(LINE_MATCH_CAP, LINE_MATCH * gap));
  }
  function frontPlayer(q) {
    var pos = Number(q && q.gmlposition);
    return !!q && !q.gmloffense && (pos === 6 || pos === 7);
  }
  RBC27.modifiers('tackle.strength').add('lineMatchup', function (value, ctx) {
    var a = ctx.attacker, t = ctx.target, c = ctx.cont || controller(), b = ctx.ball || ball();
    if (!a || !t || !c || !c.gmlrunning_play || !RBC27.on('runFits')) return value;
    if (b && b.gmlholder != null && (b.gmlholder == a.id || b.gmlholder == t.id)) return value;
    var olA = a.gmloffense && Number(a.gmlposition) === 5;
    var olT = t.gmloffense && Number(t.gmlposition) === 5;
    if (olA && frontPlayer(t)) return value * matchupFactor(a, t);
    if (olT && frontPlayer(a)) return value * matchupFactor(a, t);
    return value;
  });

  // On runs, one of your linemen with no block keeps working: the nearest
  // free defender still in front of the ball carrier (the native AI stands
  // still once his first block ends). Runs before lineBlockForce, so his
  // push gets the same run factor as any other block.
  function resolve(id) {
    if (id && typeof id === 'object') return id;
    try { return id != null && id !== -4 ? root.GetWithArray(id)[0] : null; } catch (_) { return null; }
  }
  function busy(q) {
    var a = Number(q.gmlanim);
    return a === 4 || a === 8 || a === 10;
  }
  // The H2H bridge scopes RBDefense.selected to each defender's step.
  // Use the authoritative selection instead so the OL sees the same player.
  function onlineRush(c,b) {
    if (!RBC27.onlineHost() || !c || !b || Number(c.gmlkicking)!==0 ||
        c.rbLivePunt || c.gmlrunning_play || b.gmlis_dead || Number(b.gmlstate)!==2) return null;
    var h = root.RBC27H2HGameplay, d = h && h.currentPassDefender, q = resolve(b.gmlholder);
    if (!d || d.gmldead || d.gmloffense || !q || q.gmldead || !q.gmloffense ||
        Number(q.gmlposition)!==1) return null;
    return {player:d, qb:q};
  }
  function hasTarget(p) {
    return !!(p && p.gmltackling != null && p.gmltackling !== -4 && p.gmltackling !== 0);
  }
  function engagedWith(p,d) {
    return !!(p && d && Math.hypot(p.x-d.x,p.y-d.y) <= 48 &&
      ((hasTarget(p) && resolve(p.gmltackling)===d) ||
       (hasTarget(d) && resolve(d.gmltackling)===p)));
  }
  function linePlayers() {
    try { return root.GetWithArray(root.YYASSET_REF(RBC27.ASSET.OFFENSE)) || []; }
    catch (_) { return []; }
  }
  function onlinePassRusher(p) {
    var rush=onlineRush(controller(),ball());
    return !!(rush && rush.player===p);
  }
  function onlineRushEngaged(d) {
    var rush=onlineRush(controller(),ball());
    if (!rush || rush.player!==d) return false;
    var list=linePlayers();
    for(var i=0;i<list.length;i++) {
      var p=list[i];
      if (!p || p.gmldead || !p.gmloffense || Number(p.gmlposition)!==5) continue;
      if (engagedWith(p,d) || (!busy(p) && !hasTarget(p) &&
          p.rbH2HBlitzTarget===d && Math.hypot(p.x-d.x,p.y-d.y)<=h2hKnob('h2hRushContact')))
        return true;
    }
    return false;
  }
  // Only one free lineman picks up the manual rusher. Do not abandon an
  // existing block, pull the whole line to a DB in coverage, or chase a
  // defender that has already beaten the line. Native contact resolves blocks.
  function pickupBlocker(rush,c) {
    var d=rush.player,q=rush.qb, dir=Number(c.gmldrivedir)<0?-1:1;
    var dx=q.x-d.x,dy=q.y-d.y, dist=Math.hypot(dx,dy);
    if (!(dist>0 && dist<=180) || Math.abs(dy)>105 ||
        (d.x-q.x)*dir < -12 || busy(d) || hasTarget(d)) return null;
    var vx=Number(d.hspeed)||0,vy=Number(d.vspeed)||0;
    if (Math.hypot(vx,vy)<0.15 && Number(d.gmljforce)>0.15) {
      var angle=Number(d.gmljdir)*Math.PI/180;
      vx=Math.cos(angle);vy=-Math.sin(angle);
    }
    if (!(vx*dx+vy*dy>0.10*dist)) return null;
    var list=linePlayers(),best=null,score=Infinity;
    for(var i=0;i<list.length;i++) {
      var p=list[i];
      if (!p || p.gmldead || !p.gmloffense || Number(p.gmlposition)!==5) continue;
      if (engagedWith(p,d)) return null; // already picked up
      if (busy(p) || hasTarget(p) || (p.x-d.x)*dir>16) continue;
      var lateral=Math.abs(p.y-d.y), range=Math.hypot(p.x-d.x,p.y-d.y);
      if (lateral>70 || range>h2hKnob('h2hRushRange')) continue;
      var v=range+lateral*0.35;
      if(v<score){best=p;score=v;}
    }
    return best;
  }
  RBC27.modifiers('offense.aim').add('onlineRushPickup',function(result,ctx) {
    var p=ctx.player;
    if (!p || !p.gmloffense || Number(p.gmlposition)!==5 || !RBC27.onlineHost()) return result;
    p.rbH2HBlitzTarget=null;
    var c=controller(),rush=onlineRush(c,ball());
    if (!rush || pickupBlocker(rush,c)!==p) return result;
    var d=rush.player,q=rush.qb, dx=q.x-d.x,dy=q.y-d.y,len=Math.hypot(dx,dy)||1;
    p.rbH2HBlitzTarget=d;
    p.gmljdir=root.point_direction(p.x,p.y,d.x+dx/len*12,d.y+dy/len*12);
    p.gmljforce=h2hKnob('h2hRushPickup');
    return result;
  });
  // Additional block strength mostly holds the rusher, rather than
  // turning it into a pancake every snap.
  RBC27.modifiers('tackle.strength').add('onlineRushPancake',function(value,ctx) {
    var p=ctx.attacker,s=Number(p && p.rbOLH2HBoost),rush=onlineRush(ctx.cont||controller(),ctx.ball||ball());
    if (!(s>1) || !rush || ctx.target!==rush.player || !p.gmloffense ||
        Number(p.gmlposition)!==5) return value;
    return value*(1+(s-1)*h2hKnob('h2hRushPancake'))/s;
  });
  RBC27.modifiers('offense.aim').add('lineReengage', function (result, ctx) {
    var p = ctx.player, c = controller(), b = ball();
    if (!p || p.gmldead || !c || !b || !c.gmlrunning_play || !lineOn() || !humanLineman(p, c)) return result;
    var st = Number(b.gmlstate);
    if ((st !== 19 && st !== 5) || (p.gmltackling && p.gmltackling !== -4) || busy(p)) return result;
    if (Number(p.gmljforce) > 0.05) return result;     // native AI has a target
    var carrier = resolve(b.gmlholder);
    if (!carrier || !carrier.gmloffense) return result;
    var dir = Number(c.gmldrivedir) < 0 ? -1 : 1, best = null, score = Infinity, list = [];
    try { list = root.GetWithArray(root.YYASSET_REF(RBC27.ASSET.DEFENSE)) || []; } catch (_) {}
    for (var i = 0; i < list.length; i++) {
      var d = list[i];
      if (!d || d.gmldead || busy(d) || (d.gmltackling && d.gmltackling !== -4)) continue;
      if ((Number(d.x) - Number(carrier.x)) * dir < -8) continue;   // already beaten
      var dist = Math.hypot(Number(d.x) - Number(p.x), Number(d.y) - Number(p.y));
      if (dist > REENGAGE_RANGE) continue;
      var v = dist + 0.5 * Math.hypot(Number(d.x) - Number(carrier.x), Number(d.y) - Number(carrier.y));
      if (v < score) { score = v; best = d; }
    }
    if (!best) return result;
    // Step into his path: just on the ball carrier's side of him.
    var cx = Number(carrier.x) - Number(best.x), cy = Number(carrier.y) - Number(best.y);
    var len = Math.hypot(cx, cy) || 1;
    p.gmljdir = root.point_direction(p.x, p.y, Number(best.x) + cx / len * 4, Number(best.y) + cy / len * 4);
    p.gmljforce = 1;
    return result;
  });

  RBC27.modifiers('offense.aim').add('lineBlockForce', function (result, ctx) {
    var p = ctx.player;
    if (p && p.gmloffense && Number(p.gmlposition)===5) {
      var multiplier=updateLineBlocker(p,controller(),ball());
      var force=Number(p.gmljforce);
      if (Number.isFinite(force)) {
        // Some AI ticks preserve last tick's jforce. Rescale its raw
        // value, rather than compounding this bonus every frame.
        var raw=force===Number(p.rbOLLastScaledForce) &&
          Number.isFinite(Number(p.rbOLLastRawForce)) ?
          Number(p.rbOLLastRawForce) : force;
        p.rbOLLastRawForce=raw;
        p.gmljforce=clamp(raw*multiplier,0,1.5);
        p.rbOLLastScaledForce=p.gmljforce;
      }
    }
    return result;
  });

  root.RBC27Blocking = {updateLineBlocker: updateLineBlocker, lineBoost: LINE_BOOST, lineOn: lineOn,
    onlinePassRusher: onlinePassRusher, onlineRushEngaged: onlineRushEngaged};
})(typeof window !== 'undefined' ? window : globalThis);
