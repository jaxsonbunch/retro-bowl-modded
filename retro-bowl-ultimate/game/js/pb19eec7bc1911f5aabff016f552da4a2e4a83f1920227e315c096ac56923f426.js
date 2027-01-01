/* RBC27: division-specific Top 25 labels on the dynasty schedule timeline,
 * plus native team logos behind the uniforms and a conference mark in the
 * generic conference-game label slot. Named rivalries keep their titles.
 *
 * UI-only GameMaker hooks. No schedule edits, extra ranking recalculations,
 * new canvases, DOM overlays, or per-frame network requests.
 */
(function (root) {
  "use strict";
  if (!root || root.__rbc27ScheduleRankingsAndLogos) return;
  root.__rbc27ScheduleRankingsAndLogos = true;
  // Warm the native crowd loader's OWN promise cache at startup. The stock
  // crowd code previously fetched lookup.csv and one crowd PNG only AFTER
  // the match room opened; sharing its caches avoids that extra wait.
  if (!root.__rbc27NativeCrowdWarmed &&
      typeof root.rb_crowd_load_lookup === "function" &&
      typeof root.rb_crowd_image === "function") {
    root.__rbc27NativeCrowdWarmed = true;
    try {
      root.rb_crowd_load_lookup().catch(function () {});
      for (var crowdLevel = 1; crowdLevel <= 8; crowdLevel++)
        root.rb_crowd_image(crowdLevel).catch(function () {});
    } catch (error) {
      console.warn("[RBC27 Crowd] Native asset warmup unavailable", error);
    }
  }


  var objects = root.JSON_game && root.JSON_game.GMObjects;
  if (!Array.isArray(objects)) return;

  function objectNamed(name) {
    return objects.find(function (obj) { return obj && obj.pName === name; });
  }
  function manager(inst, other) {
    try {
      var g = root.global || {};
      var ref = g.gmlg_m != null ? g.gmlg_m : root.YYASSET_REF(0x00000062);
      return root.yyInst(inst, other, ref);
    } catch (_) { return null; }
  }
  function field(map, key) {
    try { return root.ds_map_find_value(map, key); }
    catch (_) { return undefined; }
  }
  function uidFromRank(inst, other, item) {
    try {
      var team = root.yyInst(inst, other, item);
      return Number(team && team.gmluid);
    } catch (_) { return NaN; }
  }

  // The native ranking arrays are independently sorted for FBS (1),
  // FCS (2) and D2 (3), with index zero representing #1.
  // Never call s_subdivision_get_team_ranking during rendering: it
  // recalculates the whole subdivision even when nothing has changed.
  var rankingCache = null;
  function ranksForPlayerDivision(inst, other, master) {
    if (!master || !master.gmlmyteam || !Array.isArray(master.gmlsubdiv_data))
      return null;
    var tier;
    try {
      tier = Number(root.gml_Script_s_get_subdivision(inst, other, master.gmlmyteam));
    } catch (_) { return null; }
    if (tier !== 1 && tier !== 2 && tier !== 3) return null;
    var subdivision;
    try {
      subdivision = root.yyInst(inst, other, master.gmlsubdiv_data[tier]);
    } catch (_) { return null; }
    var list = subdivision && subdivision.gmlrankings;
    if (!Array.isArray(list) || !list.length) return null;
    var first = uidFromRank(inst, other, list[0]);
    var last = uidFromRank(inst, other, list[Math.min(24, list.length - 1)]);
    var stamp = [tier, master.gmlyear, master.gmlweek,
      subdivision.gmlrankings_week, subdivision.gmlrankings_week_done,
      list.length, first, last].join(":");
    if (rankingCache && rankingCache.master === master &&
        rankingCache.list === list && rankingCache.stamp === stamp)
      return rankingCache.map;
    var map = new Map();
    for (var i = 0; i < Math.min(25, list.length); i++) {
      var uid = uidFromRank(inst, other, list[i]);
      if (Number.isInteger(uid) && uid >= 0) map.set(uid, i + 1);
    }
    rankingCache = { master: master, list: list, stamp: stamp, map: map };
    return map;
  }

  var timeline = objectNamed("obj_matchline");
  if (timeline && typeof timeline.DrawGUI === "function") {
    var originalTimeline = timeline.DrawGUI;
    timeline.DrawGUI = function (inst, other) {
      var master = manager(inst, other), ranks = null;
      try {
        if (root.gml_Script_s_is_co_mode(inst, other))
          ranks = ranksForPlayerDivision(inst, other, master);
      } catch (_) {}
      if (!ranks || !ranks.size ||
          typeof root.gml_Script_draw_hd_text !== "function" ||
          typeof root.gml_Script_draw_hd_text_color !== "function")
        return originalTimeline.apply(this, arguments);

      var plainText = root.gml_Script_draw_hd_text;
      var shadowText = root.gml_Script_draw_hd_text_color;
      var weeks = new Map();
      function opponentRank(week) {
        if (weeks.has(week)) return weeks.get(week);
        var result = 0;
        try {
          var fix = root.gml_Script_s_get_human_fixture_by_week(inst, other, week);
          if (fix && fix !== -4) {
            var away = Number(field(fix, "away_team"));
            var home = Number(field(fix, "home_team"));
            var me = Number(master.gmlmyteam_id);
            var opponent = away === me ? home : home === me ? away : -1;
            result = ranks.get(opponent) || 0;
          }
        } catch (_) {}
        weeks.set(week, result);
        return result;
      }
      function labelAt(x, y, value) {
        if (typeof value !== "string" || !value.trim()) return value;
        var lineY = Number(inst.y) - 8;
        if (Math.abs(Number(y) - lineY) > 0.7) return value;
        var gap = Number(inst.gmlgap);
        if (!(gap > 0)) return value;
        var index = Math.round((Number(x) - Number(inst.x)) / gap);
        var week = index + 1;
        if (week < 1 || week > Number(inst.gmlline_nodes) ||
            Math.abs(Number(x) - (Number(inst.x) + index * gap)) > 1.2)
          return value;
        var rank = opponentRank(week);
        if (rank < 1 || rank > 25 || /#\d+\s/.test(value)) return value;
        // Put the ranking immediately beside the school, after AT/VS.
        var prefix = /^(\s*(?:at|vs\.?|versus)\s+)(.*)$/i.exec(value);
        return prefix ? prefix[1] + "#" + rank + " " + prefix[2] :
          "#" + rank + " " + value;
      }
      root.gml_Script_draw_hd_text = function () {
        arguments[4] = labelAt(arguments[2], arguments[3], arguments[4]);
        return plainText.apply(this, arguments);
      };
      root.gml_Script_draw_hd_text_color = function () {
        // Native opponent shadow is offset -1,+1 from the white label.
        arguments[4] = labelAt(Number(arguments[2]) + 1,
          Number(arguments[3]) - 1, arguments[4]);
        return shadowText.apply(this, arguments);
      };
      try { return originalTimeline.apply(this, arguments); }
      finally {
        root.gml_Script_draw_hd_text = plainText;
        root.gml_Script_draw_hd_text_color = shadowText;
      }
    };
  }

  // Named rivalries use the native prematch matchup label, not schedule logic.
  // One startup request; an unavailable database leaves stock labels intact.
  var rivalryNames = new Map();
  function rivalryKey(a, b) {
    if (a == null || b == null || a === "" || b === "") return null;
    a = Number(a); b = Number(b);
    if (!Number.isInteger(a) || !Number.isInteger(b) ||
        a < 0 || b < 0 || a === b) return null;
    return a < b ? a + ":" + b : b + ":" + a;
  }
  function parseRivalries(text) {
    var names = new Map();
    var lines = String(text).replace(/^\uFEFF/, "").split(/\r?\n/);
    var header = lines.shift().split("\t").map(function (s) {
      return s.trim().toLowerCase();
    });
    if (header[0] !== "uid1" || header[1] !== "uid2" ||
        (header[2] !== "rivarlyname" && header[2] !== "rivalryname"))
      throw new Error("Unexpected rivalry database header");
    lines.forEach(function (line) {
      var row = line.split("\t");
      if (row.length !== 3) return;
      var key = rivalryKey(row[0].trim(), row[1].trim());
      var name = row[2].trim();
      if (key && name && !names.has(key)) names.set(key, name.toUpperCase());
    });
    return names;
  }
  // build-beta injects the canonical database before fingerprinting assets.
  // Local/non-beta builds still use the same file via fetch.
  var bundledRivalryText = "UID1\tUID2\tRivarlyName\n32\t33\tO'Rourke-McFadden Trophy\n32\t99\tHoly War\n33\t35\tBowden Bowl\n33\t39\tTextile Bowl\n33\t148\tPalmetto Bowl\n34\t40\tVictory Bell\n35\t38\tFlorida Cup\n35\t43\tJefferson-Eppes Trophy\n35\t141\tSunshine Showdown\n36\t44\tTechmo Bowl\n36\t142\tClean, Old-Fashioned Hate\n36\t151\tGold Cowbell\n37\t38\tSchnellenberger Trophy\n37\t46\tKeg of Nails\n37\t143\tGovernor's Cup\n38\t141\tSeminole War Canoe\n39\t47\tVictory Barrel\n40\t43\tSouth's Oldest Rivalry\n40\t148\tBattle of the Carolinas\n41\t66\tBackyard Brawl\n41\t77\tKeystone Classic\n41\t225\tCity Game\n42\t66\tBen Schwartzwalder Trophy\n43\t44\tCommonwealth Cup\n44\t66\tBlack Diamond Trophy\n46\t109\tBattle for the Bell\n48\t89\tBayou Bucket\n49\t90\tBlack and Blue Bowl\n49\t91\tBattle for the Bones\n49\t147\tMid-South Rivalry\n49\t153\tPaint Bucket Bowl\n50\t51\tGansz Trophy\n50\t70\tCrab Bowl Classic\n50\t96\tArmy-Navy Game\n50\t99\tRip Miller Trophy\n50\t114\tCommander-in-Chief's Trophy\n51\t63\tBattle for the Iron Skillet\n51\t87\tSafeway Bowl\n51\t89\tMayor's Cup\n52\t56\tWar on I-4\n53\t197\tMayor's Cup\n54\t90\tBattle for the Bell\n54\t144\tBattle for the Rag\n57\t63\tBluebonnet Battle\n57\t150\tBattle of the Brazos\n58\t60\tFarmageddon\n58\t69\tCy-Hawk Game\n58\t146\tTelephone Trophy\n59\t60\tSunflower Showdown\n59\t146\tBorder War\n61\t62\tBedlam Series\n61\t64\tRed River Rivalry\n61\t146\tTiger-Sooner Peace Pipe\n63\t65\tBattle for the Saddle\n64\t65\tChancellor's Spurs\n64\t150\tLone Star Showdown\n66\t85\tFriends of Coal Bowl\n67\t75\tLand of Lincoln Trophy\n67\t76\tIllibuck\n67\t78\tPurdue Cannon\n67\t146\tArch Rivalry\n68\t72\tOld Brass Spittoon\n68\t78\tOld Oaken Bucket\n68\t143\tBourbon Barrel\n69\t73\tFloyd of Rosedale\n69\t74\tHeroes Game\n69\t80\tHeartland Trophy\n71\t72\tPaul Bunyan Trophy\n71\t73\tLittle Brown Jug\n71\t75\tGeorge Jewett Trophy\n71\t76\tThe Game\n72\t77\tBattle for the Land Grant\n72\t99\tMegaphone Trophy\n73\t74\t$5 Bits of Broken Chair Trophy\n73\t77\tGovernor's Victory Bell\n73\t80\tPaul Bunyan's Axe\n74\t80\tFreedom Trophy\n74\t146\tVictory Bell\n78\t99\tShillelagh Trophy\n82\t83\tShula Bowl\n84\t90\tRivalry in Dixie\n85\t111\tBattle for the Bell\n85\t152\tThe Old Mountain Feud\n86\t94\t100 Miles of Hate\n86\t161\tBattle for the Palladium\n86\t237\tHarvey Trophy\n88\t162\tRoyal Rivalry\n92\t98\tBattle of I-10\n93\t160\tI-35 Rivalry\n94\t165\tBattle of the Bluegrass\n94\t234\tBattle for the Red Belt\n95\t162\tBattle of the Blue Ridge\n96\t114\tCommander-in-Chief's Trophy\n97\t124\tOld Wagon Wheel\n97\t135\tHoly War\n98\t120\tRio Grande Rivalry\n99\t132\tLegends Trophy\n99\t134\tJeweled Shillelagh\n100\t101\tSouthwick Jug\n101\t192\tBill Knight Trophy\n102\t108\tWagon Wheel\n102\t223\tSteel Tire\n103\t110\tBronze Stalk Trophy\n103\t214\tBlue Key Victory Bell\n104\t108\tAnniversary Award\n104\t112\tBattle of I-75\n106\t107\tBattle for the Michigan MAC\n106\t113\tVictory Cannon\n107\t113\tBattle for the Michigan MAC\n109\t111\tBattle of the Bricks\n114\t116\tRam-Falcon Trophy\n114\t118\tKuter Trophy\n115\t117\tMilk Can\n115\t171\tGem State Rivalry\n115\t172\tGem State Rivalry\n116\t125\tBorder War\n116\t129\tRocky Mountain Showdown\n117\t118\tGolden Screwdriver\n117\t121\tBattle for the Oil Can\n117\t122\tBattle for the Valley\n118\t122\tDick Tomey Legacy Game\n118\t125\tPaniolo Trophy\n119\t123\tBattle for Nevada\n120\t126\tKit Carson Rifle\n122\t132\tBill Walsh Legacy Game\n124\t125\tBridger's Battle\n124\t135\tBattle of the Brothers\n125\t217\tBattle of the Basins\n126\t127\tDuel in the Desert\n128\t132\tBig Game\n129\t135\tRumble in the Rockies\n130\t131\tCivil War\n130\t136\tCascade Clash\n131\t137\tNo Name Trophy\n133\t134\tVictory Bell\n136\t137\tApple Cup\n137\t171\tBattle of the Palouse\n138\t140\tIron Bowl\n138\t145\tBattle for Highway 82\n138\t149\tThird Saturday in October\n139\t144\tBattle for the Golden Boot\n139\t146\tBattle Line Rivalry\n139\t150\tSouthwest Classic\n140\t142\tDeep South's Oldest Rivalry\n140\t144\tTiger Bowl\n141\t142\tWorld's Largest Outdoor Cocktail Party\n143\t149\tBattle for the Barrel\n144\t147\tMagnolia Bowl\n145\t147\tEgg Bowl\n152\t155\tDeeper than Hate\n152\t263\tBattle for the Old Mountain Jug\n155\t156\tGeorgia Grown Bowl\n157\t158\tBattle on the Bayou\n157\t268\tSabine Shoe\n157\t269\tCajun Crown\n157\t272\tCypress Mug\n159\t161\tBattle for the Belt\n160\t270\tBattle for the Paddle\n161\t166\tBattle for the Ol' School Bell\n163\t236\tSgt. York Trophy\n163\t237\tSgt. York Trophy\n163\t238\tSgt. York Trophy\n164\t269\tRed Beans and Rice Bowl\n164\t416\tGovernor's Trophy\n165\t251\tOld Hawg Rifle\n169\t179\tBattle for the Golden Horseshoe\n170\t171\tGovernor's Cup\n170\t173\tGovernor's Cup\n170\t177\tDam Cup\n171\t172\tPotato State Trophy\n171\t173\tLittle Brown Stein\n173\t174\tBrawl of the Wild\n175\t288\tGrand Canyon Rivalry\n178\t179\tCauseway Classic\n180\t288\tBeehive Bowl\n185\t211\tAggie-Eagle Classic\n187\t195\tEmpire Clash\n188\t197\tBattle of the Blue\n188\t207\tRoute 1 Rivalry\n190\t208\tThe Real HU\n190\t210\tBattle of the Bay\n191\t192\tBattle for the Brice-Cowell Musket\n191\t193\tRon Rogerson Memorial Trophy\n192\t202\tGranite Bowl\n193\t199\tGovernor's Cup\n194\t198\tCapital Cup\n196\t209\tBattle for Greater Baltimore\n200\t201\tEmpire State Bowl\n200\t241\tLiberty Cup\n201\t204\tTrustees' Cup\n202\t205\tGovernor's Cup\n203\t206\tThe Game\n208\t209\tBattle of the Beltway\n213\t232\tMid-America Classic\n216\t217\tNickel Trophy\n216\t219\tSitting Bull Trophy\n217\t220\tDakota Marker\n219\t220\tSouth Dakota Showdown Series\n224\t228\tConstitution State Rivalry\n224\t326\tGovernor's Trophy\n234\t238\tMare's Trophy\n236\t237\tSgt. York Trophy\n236\t238\tSgt. York Trophy\n236\t277\tAtlanta Football Classic\n236\t278\tSouthern Heritage Classic\n237\t238\tSgt. York Trophy\n241\t243\tRam-Crusader Cup\n244\t245\tThe Rivalry\n246\t256\tHoosier Helmet Trophy\n246\t383\tTop Dog Trophy\n252\t355\tBronze Derby\n257\t259\tRail Rivalry\n258\t264\tBig Dog Trophy\n258\t265\tMilitary Classic of the South\n259\t263\tBlue Ridge Border Battle\n268\t269\tBattle of the Border\n270\t271\tNSU Challenge\n270\t272\tRiver Bell Classic\n271\t289\tChief Caddo\n273\t433\tChennault Cup\n274\t275\tMagic City Classic\n275\t371\tTurkey Day Classic\n276\t277\tFlorida Classic\n278\t280\tSoul Bowl\n278\t284\tBoomBox Classic\n282\t283\tState Fair Classic\n282\t284\tBayou Classic\n283\t285\tLabor Day Classic\n287\t289\tBattle of the Piney Woods\n293\t332\tBattle of the Niagara Cup\n294\t373\tBattle for the Peach Basket\n295\t326\tElm City Rivalry\n303\t305\tCommemorative Classic\n312\t314\tBattle for the Bit\n315\t338\tBlack & Blue Presidents' Panhandle Challenge\n328\t333\tCoal Bowl\n329\t340\tMilk Jug\n338\t339\tGreat Valley Trophy\n353\t355\tBishop's Trophy\n359\t365\tFountain City Classic\n360\t361\tTaylor Street Showdown\n363\t365\tTextile Trophy\n363\t369\tBattle of the AUC\n369\t371\tMorehouse-Tuskegee Classic\n376\t377\tAnchor-Bone Classic\n377\t381\tBattle of the Valleys\n377\t382\tWooden Shoes Trophy\n378\t379\tMiner's Cup\n381\t397\tAxe Bowl\n389\t445\tOld Hickory Stick Game\n392\t394\tTraveling Trophy\n393\t400\tBattle of 224\n402\t412\t26th Street Tussle\n403\t409\tBattle Axe\n406\t409\tBattle for the Paddle\n406\t410\tBattle of the Big Lake\n413\t415\tBattle for the Sledge\n417\t425\tBattle of the Timberlands\n418\t424\tGreat American Classic\n419\t423\tTraveling Trophy\n420\t423\tBattle of the Ravine\n423\t427\tPaul Sharp Trophy\n430\t435\tWagon Wheel\n430\t436\tChile Bowl\n439\t458\tPresident's Cup\n440\t447\tTurnpike Tussle\n442\t446\tMiner's Bowl\n445\t446\tFall Classic\n448\t454\tClash for the Pass\n448\t457\tColorado Classic\n449\t456\tBlack Hills Brawl\n450\t456\tEagle-Rock Trophy\n451\t452\tBattle for the Nyikos Cup\n"; // RBC27_RIVALRY_DATA
  function installRivalryData(text) {
    var parsed = parseRivalries(text);
    if (!parsed.size) throw new Error("Empty rivalry database");
    rivalryNames = parsed;
    console.info("[RBC27 rivalries] Loaded " + parsed.size + " named matchups");
  }
  if (bundledRivalryText !== null) {
    try { installRivalryData(bundledRivalryText); }
    catch (error) { console.warn("[RBC27 rivalries] Bundled data invalid", error); }
  }
  if (!rivalryNames.size && typeof root.fetch === "function") {
    root.fetch("./html5game/v2/Rivalries_CO.txt", { cache: "no-store", credentials: "same-origin" })
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.text();
      }).then(function (text) {
        installRivalryData(text);
      }).catch(function (error) {
        console.warn("[RBC27 rivalries] Keeping native matchup labels", error);
      });
  }
  function nameForTeams(away, home) {
    return rivalryNames.get(rivalryKey(field(away, "uid"), field(home, "uid"))) || "";
  }
  // The native prematch Create event obtains gmlstr_type from this function.
  // Hook that exact call as well as the drawing path, including console previews.
  var nativeFixType = root.gml_Script_s_get_fix_type_string_by_values;
  if (typeof nativeFixType === "function") {
    var namedFixType = function (inst, other, away, home) {
      var name = nameForTeams(away, home);
      return name || nativeFixType.apply(this, arguments);
    };
    root.gml_Script_s_get_fix_type_string_by_values = namedFixType;
    if (Array.isArray(root.JSON_game.Scripts)) {
      root.JSON_game.Scripts.forEach(function (script, index, scripts) {
        if (script === nativeFixType) scripts[index] = namedFixType;
      });
    }
  }
  // Read-only console diagnostic for testing deployments and UID pairs.
  root.RBC27Rivalries = {
    count: function () { return rivalryNames.size; },
    name: function (a, b) { return rivalryNames.get(rivalryKey(a,b)) || ""; }
  };
  function conferenceMark(inst) {
    if (inst.gmlstr_type !== "CONFERENCE GAME" || inst.rbScene ||
        root.RBC27HighSchools?.active() || !root.draw_sprite_ext) return null;
    var uid = Number(field(inst.gmlteam0, "conference"));
    if (!(uid > 0) || uid !== Number(field(inst.gmlteam1, "conference"))) return null;
    return root.RBC27TeamCards?.conferenceLogoForUid?.(uid);
  }
  var prematch = objectNamed("obj_prematch");
  if (prematch && typeof prematch.DrawGUI === "function") {
    var originalPrematch = prematch.DrawGUI;
    prematch.DrawGUI = function (inst, other) {
      if (!inst || inst.gmlteam0 == null || inst.gmlteam1 == null)
        return originalPrematch.apply(this, arguments);
      var name = nameForTeams(inst.gmlteam0, inst.gmlteam1);
      if (!name) {
        // Leave the original text in place until the shared sprite is ready.
        var mark = conferenceMark(inst);
        if (!mark) return originalPrematch.apply(this, arguments);
        var label = inst.gmlstr_type;
        try {
          inst.gmlstr_type = "";
          var result = originalPrematch.apply(this, arguments);
          // The ball frame ends at y=143. Keep the mark in the clear space
          // between the uniforms without covering either school name.
          var scale = 48 / Math.max(mark.width, mark.height);
          root.draw_sprite_ext(inst, mark.sprite, 0,
            Math.round((root.display_get_gui_width() - mark.width * scale) / 2),
            146, scale, scale, 0, 0xFFFFFF, 1);
          return result;
        } finally {
          inst.gmlstr_type = label;
        }
      }

      // Native renderer centers gmlstr_type at (50%, 58%).
      // Swap only this instance's label during drawing. Recheck after loading
      // so even an already-open prematch updates when the database arrives.
      var stockLabel = inst.gmlstr_type;
      var nativeText = root.gml_Script_draw_hd_text;
      var fitText = typeof nativeText === "function" &&
        typeof root.gml_Script_string_hd_width === "function" &&
        typeof root.draw_text_transformed === "function" &&
        typeof root.display_get_gui_width === "function" &&
        typeof root.display_get_gui_height === "function";
      inst.gmlstr_type = name;
      if (fitText) {
        root.gml_Script_draw_hd_text = function (owner, ctx, x, y, value) {
          if (owner === inst && value === name &&
              Math.abs(Number(x) - root.display_get_gui_width() * 0.5) < 0.8 &&
              Math.abs(Number(y) - root.display_get_gui_height() * 0.58) < 0.8) {
            // Keep long names between the team graphics.
            var limit = root.display_get_gui_width() * 0.30;
            var width = Number(root.gml_Script_string_hd_width(owner, ctx, value));
            if (width > limit && limit > 0) {
              var hd = root.global && root.global.gmlhd_fonts;
              var baseScale = (typeof root.yyGetBool === "function" ?
                root.yyGetBool(hd) : !!hd) ? 0.25 : 1;
              var scale = baseScale * limit / width;
              return root.draw_text_transformed(x, y, value, scale, scale, 0);
            }
          }
          return nativeText.apply(this, arguments);
        };
      }
      try { return originalPrematch.apply(this, arguments); }
      finally {
        inst.gmlstr_type = stockLabel;
        if (fitText) root.gml_Script_draw_hd_text = nativeText;
      }
    };
  }

  // The prematch room owns exactly two native uniform instances.
  // Start BOTH team logos as soon as its instances are created/stepped,
  // instead of waiting for their first DrawGUI event and loading sequentially.
  // The shared team-card sprite cache handles duplicate requests.
  var uniforms = objectNamed("obj_uniform");
  function warmPrematchLogos(inst,other) {
    var master = manager(inst,other);
    var cards = root.RBC27TeamCards;
    if (!master || !Array.isArray(master.gmlteam)) return;
    var ids = [];
    for (var side = 0; side < 2; side++) {
      var team = master.gmlteam[side];
      var uid = Number(field(team,"uid"));
      if (team && Number.isInteger(uid) && uid >= 0) {
        ids[side] = uid;
        if (cards && typeof cards.logoForUid === "function")
          cards.logoForUid(uid);
      }
    }
    // The uniform room is the earliest reliable place we know both
    // participants. Start fetching their 2048px atlases *now*, sharing the
    // field-switcher's cache so no duplicate textures are decoded later.
    if (inst?.rbFranchiseSide == null && ids.length === 2 && Number.isInteger(ids[0]) &&
        Number.isInteger(ids[1]) &&
        typeof root.RBC27PreloadMatchArt === "function") {
      // The pregame fixture has the precise neutral/CFP/bowl venue metadata.
      // Reuse it so bowl artwork starts loading before the kickoff scene.
      var ctx = master.rbCrowdMatchContext;
      var venue = ctx && Number(ctx.homeUid) === ids[1] &&
        Number(ctx.awayUid) === ids[0] ? ctx : null;
      root.RBC27PreloadMatchArt(ids[0], ids[1], venue);
    }
  }
  if (uniforms) ["Create","Step"].forEach(function(event){
    if (typeof uniforms[event] !== "function") return;
    var nativeEvent = uniforms[event];
    uniforms[event] = function(inst,other){
      warmPrematchLogos(inst,other);
      var result = nativeEvent.apply(this,arguments);
      // Create can populate team instances after our pre-hook runs.
      warmPrematchLogos(inst,other);
      return result;
    };
  });
  if (uniforms && typeof uniforms.DrawGUI === "function") {
    var originalUniform = uniforms.DrawGUI;
    var warned = false;
    uniforms.DrawGUI = function (inst, other) {
      // Request both assets before either sprite is drawn in the prematch room.
      warmPrematchLogos(inst,other);
      try {
        var side = inst?.rbFranchiseSide ?? (Number(inst && inst.id) === 100393 ? 0 :
          Number(inst && inst.id) === 100394 ? 1 :
          // The exhibition setup screen's two uniforms get the same logos.
          Number(inst && inst.id) === 100786 ? 0 :
          Number(inst && inst.id) === 100787 ? 1 : -1);
        if (side >= 0 && typeof root.display_get_gui_width === "function" &&
            typeof root.draw_sprite_ext === "function") {
          var master = manager(inst, other);
          var team = master && Array.isArray(master.gmlteam) ?
            master.gmlteam[side] : null;
          var uid = Number(field(team, "uid"));
          var cards = root.RBC27TeamCards;
          var logo = team && Number.isInteger(uid) && cards &&
            typeof cards.logoForUid === "function" ? cards.logoForUid(uid) : null;
          if (logo && logo.width > 0 && logo.height > 0) {
            var w = Number(root.display_get_gui_width()) || 853;
            var h = Number(root.display_get_gui_height()) || 480;
            var limitW = Math.min(w * 0.27, 232);
            var limitH = Math.min(h * 0.33, 154);
            var scale = Math.min(limitW / logo.width, limitH / logo.height);
            var drawW = logo.width * scale;
            var x = (side === 0 ? 0.14 : 0.86) * w - drawW / 2;
            x = Math.max(5, Math.min(w - drawW - 5, x));
            var y = h * 0.024;
            root.draw_sprite_ext(inst, logo.sprite, 0,
              x, y, scale, scale, 0, 0xFFFFFF, 1);
          }
        }
      } catch (error) {
        if (!warned) {
          warned = true;
          console.warn("[RBC27 uniform logos] Native logo drawing unavailable", error);
        }
      }
      return originalUniform.apply(this, arguments);
    };
  }
  console.info("[RBC27 UI] Division Top 25 timeline and prematch logos installed");
})(typeof window !== "undefined" ? window : null);



// RBC27: home-team crowd selection on the native pre-match screen.
// Existing crowd sprite recoloring, attendance and assets are reused.
(function(root) {
  "use strict";
  if (root.RBC27CrowdThemes) return;
  var labels={default:"DEFAULT CROWD",colorout:"COLOROUT",greenout:"GREEN OUT",whiteout:"WHITEOUT",blackout:"BLACKOUT",stripeout:"STRIPEOUT",checkers:"CHECKERS"};
  var themes=new Map(), selection=null;
  var bundledCrowdText = "UID\tTeam\tTheme\tPrimary\tSecondary\tSource\n32\tBoston College\tcolorout\t98002E\t98002E\tUniversal RBC27 option (lookup.csv primary)\n33\tClemson\tcolorout\tF56600\tF56600\tExisting RBC27 crowd traditions\n34\tDuke\tcolorout\t012169\t012169\tUniversal RBC27 option (lookup.csv primary)\n35\tFlorida State\tcolorout\t782F40\t782F40\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n36\tGeorgia Tech\tcolorout\tB3A369\tB3A369\tUniversal RBC27 option (lookup.csv primary)\n36\tGeorgia Tech\twhiteout\tFFFFFF\tFFFFFF\thttps://www.ajc.com/sports/college/red-black-white-outs/HmaDrSdZ2ChQ8YB2WeKr5I/\n37\tLouisville\tcolorout\tAD0000\tAD0000\tUniversal RBC27 option (lookup.csv primary)\n37\tLouisville\tblackout\t000000\t000000\tExisting RBC27 crowd traditions\n38\tMiami\tcolorout\t005030\t005030\tUniversal RBC27 option (lookup.csv primary)\n39\tNC State\tcolorout\tCC0000\tCC0000\tUniversal RBC27 option (lookup.csv primary)\n40\tNorth Carolina\tcolorout\t4B9CD3\t4B9CD3\tUniversal RBC27 option (lookup.csv primary)\n41\tPitt\tcolorout\t003594\t003594\tUniversal RBC27 option (lookup.csv primary)\n42\tSyracuse\tcolorout\tD44500\tD44500\tUniversal RBC27 option (lookup.csv primary)\n43\tVirginia\tcolorout\t232D4B\t232D4B\tUniversal RBC27 option (lookup.csv primary)\n44\tVirginia Tech\tcolorout\t630031\t630031\tUniversal RBC27 option (lookup.csv primary)\n45\tWake Forest\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n46\tCincinnati\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n47\tEast Carolina\tcolorout\t592A8A\t592A8A\tUniversal RBC27 option (lookup.csv primary)\n47\tEast Carolina\tstripeout\t592A8A\tFDC82F\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n48\tHouston\tcolorout\tC8102E\tC8102E\tUniversal RBC27 option (lookup.csv primary)\n49\tMemphis\tcolorout\t003087\t003087\tUniversal RBC27 option (lookup.csv primary)\n50\tNavy\tcolorout\t00205B\t00205B\tUniversal RBC27 option (lookup.csv primary)\n51\tSMU\tcolorout\tC60C30\tC60C30\tUniversal RBC27 option (lookup.csv primary)\n51\tSMU\twhiteout\tFFFFFF\tFFFFFF\thttps://smumustangs.com/news/2026/8/19/smu-announces-2026-football-promotional-schedule\n51\tSMU\tstripeout\tCC0035\t0033A0\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n52\tSouth Florida\tcolorout\t006747\t006747\tUniversal RBC27 option (lookup.csv primary)\n52\tSouth Florida\tblackout\t000000\t000000\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n53\tTemple\tcolorout\t9E1B32\t9E1B32\tUniversal RBC27 option (lookup.csv primary)\n54\tTulane\tcolorout\t008E97\t008E97\tUniversal RBC27 option (lookup.csv primary)\n55\tTulsa\tcolorout\t007AC1\t007AC1\tUniversal RBC27 option (lookup.csv primary)\n56\tUCF\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n57\tBaylor\tcolorout\t154733\t154733\tUniversal RBC27 option (lookup.csv primary)\n58\tIowa State\tcolorout\tC8102E\tC8102E\tUniversal RBC27 option (lookup.csv primary)\n59\tKansas\tcolorout\t0051BA\t0051BA\tUniversal RBC27 option (lookup.csv primary)\n60\tKansas State\tcolorout\t512888\t512888\tUniversal RBC27 option (lookup.csv primary)\n61\tOklahoma\tcolorout\t841617\t841617\tUniversal RBC27 option (lookup.csv primary)\n62\tOklahoma State\tcolorout\tFF7300\tFF7300\tUniversal RBC27 option (lookup.csv primary)\n63\tTCU\tcolorout\t4D1979\t4D1979\tUniversal RBC27 option (lookup.csv primary)\n63\tTCU\tblackout\t000000\t000000\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n64\tTexas\tcolorout\tBF5700\tBF5700\tUniversal RBC27 option (lookup.csv primary)\n65\tTexas Tech\tcolorout\tC8102E\tC8102E\tUniversal RBC27 option (lookup.csv primary)\n65\tTexas Tech\tstripeout\tCC0000\tFFFFFF\thttps://www.kcbd.com/2023/08/17/stripe-out-called-texas-tech-home-opener-against-oregon/\n66\tWest Virginia\tcolorout\tEAAA00\tEAAA00\tUniversal RBC27 option (lookup.csv primary)\n66\tWest Virginia\tblackout\t000000\t000000\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n66\tWest Virginia\tstripeout\t002855\tEAAA00\tExisting RBC27 crowd traditions\n67\tIllinois\tcolorout\tE84A27\tE84A27\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n68\tIndiana\tcolorout\t990000\t990000\tUniversal RBC27 option (lookup.csv primary)\n69\tIowa\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n69\tIowa\tstripeout\tFFCD00\t000000\tExisting RBC27 crowd traditions\n70\tMaryland\tcolorout\tE03A3E\tE03A3E\tUniversal RBC27 option (lookup.csv primary)\n71\tMichigan\tcolorout\t00274C\t00274C\thttps://www.maizenbrew.com/football/116252/michigan-football-2026-schedule-maize-out-oklahoma-sooners\n71\tMichigan\tstripeout\tFFCB05\t00274C\thttps://www.maizenbrew.com/football/116252/michigan-football-2026-schedule-maize-out-oklahoma-sooners\n72\tMichigan St\tcolorout\t18453B\t18453B\tUniversal RBC27 option (lookup.csv primary)\n73\tMinnesota\tcolorout\t7A0019\t7A0019\thttps://gophersports.com/news/2024/4/3/football-game-themes-for-2024-season-announced\n73\tMinnesota\tstripeout\t7A0019\tFFCC33\thttps://gophersports.com/news/2024/4/3/football-game-themes-for-2024-season-announced\n74\tNebraska\tcolorout\tD00000\tD00000\tUniversal RBC27 option (lookup.csv primary)\n75\tNorthwestern\tcolorout\t4E2A84\t4E2A84\tUniversal RBC27 option (lookup.csv primary)\n76\tOhio State\tcolorout\tBB0000\tBB0000\tUniversal RBC27 option (lookup.csv primary)\n76\tOhio State\tblackout\t000000\t000000\tExisting RBC27 crowd traditions\n77\tPenn State\tcolorout\t041E42\t041E42\tUniversal RBC27 option (lookup.csv primary)\n77\tPenn State\twhiteout\tFFFFFF\tFFFFFF\tExisting RBC27 crowd traditions\n77\tPenn State\tstripeout\t041E42\tFFFFFF\tExisting RBC27 crowd traditions\n78\tPurdue\tcolorout\tC28E0E\tC28E0E\tUniversal RBC27 option (lookup.csv primary)\n79\tRutgers\tcolorout\tCC0033\tCC0033\tUniversal RBC27 option (lookup.csv primary)\n79\tRutgers\tblackout\t000000\t000000\thttps://scarletknights.com/news/2025/6/24/don-t-miss-a-moment-football-announced-2025-themes-promotions\n80\tWisconsin\tcolorout\tC5050C\tC5050C\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n81\tCharlotte\tcolorout\t154734\t154734\tUniversal RBC27 option (lookup.csv primary)\n82\tFIU\tcolorout\t081E3F\t081E3F\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n82\tFIU\twhiteout\tFFFFFF\tFFFFFF\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n83\tFlorida Atlantic\tcolorout\t002855\t002855\tUniversal RBC27 option (lookup.csv primary)\n84\tLouisiana Tech\tcolorout\t0046AD\t0046AD\tUniversal RBC27 option (lookup.csv primary)\n85\tMarshall\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n85\tMarshall\twhiteout\tFFFFFF\tFFFFFF\tExisting RBC27 crowd traditions\n86\tMiddle Tennessee\tcolorout\t005DAA\t005DAA\tUniversal RBC27 option (lookup.csv primary)\n86\tMiddle Tennessee\twhiteout\tFFFFFF\tFFFFFF\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n87\tNorth Texas\tcolorout\t00853E\t00853E\tUniversal RBC27 option (lookup.csv primary)\n87\tNorth Texas\tblackout\t000000\t000000\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n87\tNorth Texas\tstripeout\t00853E\tFFFFFF\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n88\tOld Dominion\tcolorout\t041E42\t041E42\tUniversal RBC27 option (lookup.csv primary)\n89\tRice\tcolorout\t00205B\t00205B\tUniversal RBC27 option (lookup.csv primary)\n90\tSouthern Miss\tcolorout\tFFC72C\tFFC72C\tUniversal RBC27 option (lookup.csv primary)\n90\tSouthern Miss\tblackout\t000000\t000000\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n91\tUAB\tcolorout\t006A4D\t006A4D\tUniversal RBC27 option (lookup.csv primary)\n92\tUTEP\tcolorout\t041E42\t041E42\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n92\tUTEP\tblackout\t000000\t000000\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n93\tUTSA\tcolorout\t0C2340\t0C2340\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n93\tUTSA\tblackout\t000000\t000000\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n94\tWestern Kentucky\tcolorout\tD50032\tD50032\tUniversal RBC27 option (lookup.csv primary)\n95\tLiberty\tcolorout\tA6192E\tA6192E\tUniversal RBC27 option (lookup.csv primary)\n96\tArmy\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n97\tBYU\tcolorout\t002E5D\t002E5D\tUniversal RBC27 option (lookup.csv primary)\n98\tNew Mexico State\tcolorout\t862633\t862633\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n98\tNew Mexico State\twhiteout\tFFFFFF\tFFFFFF\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n98\tNew Mexico State\tblackout\t000000\t000000\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n99\tNotre Dame\tcolorout\t0C2340\t0C2340\tUniversal RBC27 option (lookup.csv primary)\n99\tNotre Dame\tgreenout\t00843D\t00843D\tNotre Dame green jersey color (RBC27)\n100\tUConn\tcolorout\t041E42\t041E42\tUniversal RBC27 option (lookup.csv primary)\n101\tUMass\tcolorout\t881C1C\t881C1C\tUniversal RBC27 option (lookup.csv primary)\n102\tAkron\tcolorout\t041E42\t041E42\tUniversal RBC27 option (lookup.csv primary)\n103\tBall State\tcolorout\tBA0C2F\tBA0C2F\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n103\tBall State\twhiteout\tFFFFFF\tFFFFFF\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n103\tBall State\tblackout\t000000\t000000\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n104\tBowling Green\tcolorout\tFE5000\tFE5000\tUniversal RBC27 option (lookup.csv primary)\n105\tBuffalo\tcolorout\t005BBB\t005BBB\tUniversal RBC27 option (lookup.csv primary)\n106\tCentral Michigan\tcolorout\t6A0032\t6A0032\tUniversal RBC27 option (lookup.csv primary)\n107\tEastern Michigan\tcolorout\t006633\t006633\tUniversal RBC27 option (lookup.csv primary)\n107\tEastern Michigan\tblackout\t000000\t000000\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n108\tKent State\tcolorout\tFDC82F\tFDC82F\tUniversal RBC27 option (lookup.csv primary)\n109\tMiami (OH)\tcolorout\tBA0C2F\tBA0C2F\tUniversal RBC27 option (lookup.csv primary)\n109\tMiami (OH)\tblackout\t000000\t000000\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n110\tNorthern Illinois\tcolorout\tC8102E\tC8102E\tUniversal RBC27 option (lookup.csv primary)\n111\tOhio\tcolorout\t006A4D\t006A4D\tUniversal RBC27 option (lookup.csv primary)\n112\tToledo\tcolorout\t15397F\t15397F\tUniversal RBC27 option (lookup.csv primary)\n113\tWestern Michigan\tcolorout\t5A3825\t5A3825\tUniversal RBC27 option (lookup.csv primary)\n114\tAir Force\tcolorout\t0033A0\t0033A0\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n114\tAir Force\twhiteout\tFFFFFF\tFFFFFF\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n114\tAir Force\tblackout\t000000\t000000\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n115\tBoise State\tcolorout\t0033A0\t0033A0\tUniversal RBC27 option (lookup.csv primary)\n115\tBoise State\tstripeout\tD64309\t0033A0\tExisting RBC27 crowd traditions\n116\tColorado State\tcolorout\t2A6833\t2A6833\tUniversal RBC27 option (lookup.csv primary)\n117\tFresno State\tcolorout\tD50032\tD50032\tUniversal RBC27 option (lookup.csv primary)\n118\tHawaii\tcolorout\t024731\t024731\tUniversal RBC27 option (lookup.csv primary)\n118\tHawaii\twhiteout\tFFFFFF\tFFFFFF\thttps://hawaiiathletics.com/sports/2026/8/19/2026-football-game-themes.aspx\n118\tHawaii\tblackout\t000000\t000000\thttps://hawaiiathletics.com/sports/2026/8/19/2026-football-game-themes.aspx\n119\tNevada\tcolorout\t003366\t003366\tUniversal RBC27 option (lookup.csv primary)\n120\tNew Mexico\tcolorout\tD50032\tD50032\tUniversal RBC27 option (lookup.csv primary)\n121\tSan Diego State\tcolorout\tA6192E\tA6192E\tUniversal RBC27 option (lookup.csv primary)\n122\tSan Jose State\tcolorout\t0055A2\t0055A2\tUniversal RBC27 option (lookup.csv primary)\n122\tSan Jose State\tblackout\t000000\t000000\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n123\tUNLV\tcolorout\tBA0C2F\tBA0C2F\tUniversal RBC27 option (lookup.csv primary)\n124\tUtah State\tcolorout\t041E42\t041E42\tUniversal RBC27 option (lookup.csv primary)\n124\tUtah State\tblackout\t000000\t000000\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n125\tWyoming\tcolorout\tFFC72C\tFFC72C\tUniversal RBC27 option (lookup.csv primary)\n125\tWyoming\tblackout\t000000\t000000\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n126\tArizona\tcolorout\tCC0033\tCC0033\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n126\tArizona\twhiteout\tFFFFFF\tFFFFFF\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n126\tArizona\tstripeout\tAB0520\t0C234B\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n127\tArizona State\tcolorout\t8C1D40\t8C1D40\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n127\tArizona State\tblackout\t000000\t000000\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n127\tArizona State\tstripeout\t8C1D40\tFFC627\thttps://thesundevils.com/sun-devil-stadium-stripe-out\n128\tCalifornia\tcolorout\t003262\t003262\tUniversal RBC27 option (lookup.csv primary)\n129\tColorado\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n129\tColorado\twhiteout\tFFFFFF\tFFFFFF\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n129\tColorado\tstripeout\t000000\tCFB87C\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n130\tOregon\tcolorout\t154733\t154733\tExisting RBC27 crowd traditions\n130\tOregon\tstripeout\tFEE123\t154733\tExisting RBC27 crowd traditions\n131\tOregon State\tcolorout\tDC4405\tDC4405\tUniversal RBC27 option (lookup.csv primary)\n132\tStanford\tcolorout\t8C1515\t8C1515\tUniversal RBC27 option (lookup.csv primary)\n133\tUCLA\tcolorout\t2774AE\t2774AE\tUniversal RBC27 option (lookup.csv primary)\n134\tUSC\tcolorout\t9D2235\t9D2235\tUniversal RBC27 option (lookup.csv primary)\n135\tUtah\tcolorout\tCC0000\tCC0000\tUniversal RBC27 option (lookup.csv primary)\n135\tUtah\twhiteout\tFFFFFF\tFFFFFF\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n135\tUtah\tstripeout\tCC0000\t000000\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n136\tWashington\tcolorout\t4B2E83\t4B2E83\tUniversal RBC27 option (lookup.csv primary)\n137\tWashington State\tcolorout\t981E32\t981E32\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n138\tAlabama\tcolorout\t9E1B32\t9E1B32\tExisting RBC27 crowd traditions\n139\tArkansas\tcolorout\t9D2235\t9D2235\tUniversal RBC27 option (lookup.csv primary)\n140\tAuburn\tcolorout\t0C2340\t0C2340\tUniversal RBC27 option (lookup.csv primary)\n140\tAuburn\tstripeout\tE87722\t0C2340\tExisting RBC27 crowd traditions\n141\tFlorida\tcolorout\t0021A5\t0021A5\tUniversal RBC27 option (lookup.csv primary)\n142\tGeorgia\tcolorout\tBA0C2F\tBA0C2F\tUniversal RBC27 option (lookup.csv primary)\n142\tGeorgia\tblackout\t000000\t000000\thttps://www.ajc.com/sports/college/red-black-white-outs/HmaDrSdZ2ChQ8YB2WeKr5I/\n142\tGeorgia\tstripeout\tBA0C2F\t000000\tExisting RBC27 crowd traditions\n143\tKentucky\tcolorout\t0033A0\t0033A0\thttps://www.aseaofblue.com/175025/2026-kentucky-football-promotional-schedule\n143\tKentucky\twhiteout\tFFFFFF\tFFFFFF\thttps://www.aseaofblue.com/175025/2026-kentucky-football-promotional-schedule\n143\tKentucky\tblackout\t000000\t000000\thttps://www.aseaofblue.com/175025/2026-kentucky-football-promotional-schedule\n143\tKentucky\tstripeout\t0033A0\tFFFFFF\thttps://www.aseaofblue.com/175025/2026-kentucky-football-promotional-schedule\n144\tLSU\tcolorout\tFDD023\tFDD023\tUniversal RBC27 option (lookup.csv primary)\n145\tMississippi State\tcolorout\t660000\t660000\tUniversal RBC27 option (lookup.csv primary)\n145\tMississippi State\tblackout\t000000\t000000\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n146\tMissouri\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n147\tOle Miss\tcolorout\tCE1126\tCE1126\tUniversal RBC27 option (lookup.csv primary)\n147\tOle Miss\twhiteout\tFFFFFF\tFFFFFF\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n147\tOle Miss\tstripeout\tCE1126\t14213D\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n148\tSouth Carolina\tcolorout\t73000A\t73000A\tUniversal RBC27 option (lookup.csv primary)\n148\tSouth Carolina\tblackout\t000000\t000000\tExisting RBC27 crowd traditions\n149\tTennessee\tcolorout\tFF8200\tFF8200\tExisting RBC27 crowd traditions\n149\tTennessee\tblackout\t000000\t000000\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n149\tTennessee\tcheckers\tFF8200\tFFFFFF\tExisting RBC27 crowd traditions\n150\tTexas A&M\tcolorout\t500000\t500000\tUniversal RBC27 option (lookup.csv primary)\n150\tTexas A&M\twhiteout\tFFFFFF\tFFFFFF\tExisting RBC27 crowd traditions\n151\tVanderbilt\tcolorout\t000000\t000000\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n152\tApp State\tcolorout\tFFCC00\tFFCC00\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n153\tArkansas State\tcolorout\tCC092F\tCC092F\tUniversal RBC27 option (lookup.csv primary)\n153\tArkansas State\tblackout\t000000\t000000\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n154\tCoastal Carolina\tcolorout\t007C92\t007C92\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n154\tCoastal Carolina\twhiteout\tFFFFFF\tFFFFFF\thttps://goccusports.com/news/2026/9/9/football-know-before-you-go-2026-home-opener-vs-fordham\n154\tCoastal Carolina\tblackout\t000000\t000000\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n155\tGeorgia Southern\tcolorout\t041E42\t041E42\tUniversal RBC27 option (lookup.csv primary)\n156\tGeorgia State\tcolorout\t0033A0\t0033A0\tUniversal RBC27 option (lookup.csv primary)\n157\tLouisiana\tcolorout\tD50032\tD50032\tUniversal RBC27 option (lookup.csv primary)\n158\tUL Monroe\tcolorout\t862633\t862633\tUniversal RBC27 option (lookup.csv primary)\n159\tSouth Alabama\tcolorout\t041E42\t041E42\tUniversal RBC27 option (lookup.csv primary)\n160\tTexas State\tcolorout\t501214\t501214\tUniversal RBC27 option (lookup.csv primary)\n161\tTroy\tcolorout\t841617\t841617\tUniversal RBC27 option (lookup.csv primary)\n162\tJames Madison\tcolorout\t450084\t450084\tExisting RBC27 crowd traditions\n162\tJames Madison\twhiteout\tFFFFFF\tFFFFFF\thttps://www.whsv.com/content/misc/JMU-Fans-Can-Expect-National-Championship-Additions-443058713.html\n162\tJames Madison\tblackout\t000000\t000000\thttps://www.whsv.com/content/misc/JMU-Fans-Can-Expect-National-Championship-Additions-443058713.html\n163\tAustin Peay\tcolorout\tC41E3A\tC41E3A\tUniversal RBC27 option (lookup.csv primary)\n164\tCentral Arkansas\tcolorout\t4F2D7F\t4F2D7F\tUniversal RBC27 option (lookup.csv primary)\n165\tEastern Kentucky\tcolorout\t660819\t660819\tUniversal RBC27 option (lookup.csv primary)\n166\tJacksonville State\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n167\tKennesaw State\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n168\tNorth Alabama\tcolorout\t46166B\t46166B\tUniversal RBC27 option (lookup.csv primary)\n169\tCal Poly\tcolorout\t1E4D2B\t1E4D2B\tUniversal RBC27 option (lookup.csv primary)\n170\tEastern Washington\tcolorout\tA10022\tA10022\tUniversal RBC27 option (lookup.csv primary)\n171\tIdaho\tcolorout\tB3995D\tB3995D\tUniversal RBC27 option (lookup.csv primary)\n172\tIdaho State\tcolorout\tFF671F\tFF671F\tUniversal RBC27 option (lookup.csv primary)\n173\tMontana\tcolorout\t660033\t660033\thttps://kgrzmissoula.com/griz-football-themes-2025/\n173\tMontana\tblackout\t000000\t000000\thttps://gogriz.com/news/2024/9/1/football-griz-buckle-down-to-beat-missouri-state\n173\tMontana\tstripeout\t5E001D\tA7A8AA\thttps://kgrzmissoula.com/griz-football-themes-2025/\n174\tMontana State\tcolorout\t00205B\t00205B\tExisting RBC27 crowd traditions\n175\tNorthern Arizona\tcolorout\t003466\t003466\tUniversal RBC27 option (lookup.csv primary)\n176\tNorthern Colorado\tcolorout\t013C65\t013C65\tUniversal RBC27 option (lookup.csv primary)\n177\tPortland State\tcolorout\t154734\t154734\tUniversal RBC27 option (lookup.csv primary)\n178\tSacramento State\tcolorout\t043927\t043927\tUniversal RBC27 option (lookup.csv primary)\n179\tUC Davis\tcolorout\t002855\t002855\tUniversal RBC27 option (lookup.csv primary)\n180\tWeber State\tcolorout\t4B2682\t4B2682\tUniversal RBC27 option (lookup.csv primary)\n181\tBryant\tcolorout\t231F20\t231F20\tUniversal RBC27 option (lookup.csv primary)\n182\tCampbell\tcolorout\tFF8931\tFF8931\tUniversal RBC27 option (lookup.csv primary)\n183\tCharleston Southern\tcolorout\t2E3192\t2E3192\tUniversal RBC27 option (lookup.csv primary)\n184\tGardner-Webb\tcolorout\tC12535\tC12535\tUniversal RBC27 option (lookup.csv primary)\n185\tNorth Carolina A&T\tcolorout\tF3B237\tF3B237\tUniversal RBC27 option (lookup.csv primary)\n186\tRobert Morris\tcolorout\t00214D\t00214D\tUniversal RBC27 option (lookup.csv primary)\n187\tAlbany\tcolorout\t3D2777\t3D2777\tUniversal RBC27 option (lookup.csv primary)\n188\tDelaware\tcolorout\t00539F\t00539F\tUniversal RBC27 option (lookup.csv primary)\n189\tElon\tcolorout\t73000A\t73000A\tUniversal RBC27 option (lookup.csv primary)\n190\tHampton\tcolorout\t0067AC\t0067AC\tUniversal RBC27 option (lookup.csv primary)\n191\tMaine\tcolorout\t127DBE\t127DBE\tUniversal RBC27 option (lookup.csv primary)\n192\tNew Hampshire\tcolorout\t004990\t004990\tUniversal RBC27 option (lookup.csv primary)\n193\tRhode Island\tcolorout\t3691C6\t3691C6\tUniversal RBC27 option (lookup.csv primary)\n194\tRichmond\tcolorout\t9E0712\t9E0712\tUniversal RBC27 option (lookup.csv primary)\n195\tStony Brook\tcolorout\t990000\t990000\tUniversal RBC27 option (lookup.csv primary)\n196\tTowson\tcolorout\tFFC229\tFFC229\tUniversal RBC27 option (lookup.csv primary)\n197\tVillanova\tcolorout\t00205B\t00205B\tUniversal RBC27 option (lookup.csv primary)\n198\tWilliam & Mary\tcolorout\t115740\t115740\tUniversal RBC27 option (lookup.csv primary)\n199\tBrown\tcolorout\t4E3629\t4E3629\tUniversal RBC27 option (lookup.csv primary)\n200\tColumbia\tcolorout\t003865\t003865\tUniversal RBC27 option (lookup.csv primary)\n201\tCornell\tcolorout\tB31B1B\tB31B1B\tUniversal RBC27 option (lookup.csv primary)\n202\tDartmouth\tcolorout\t046A38\t046A38\tUniversal RBC27 option (lookup.csv primary)\n203\tHarvard\tcolorout\tA51C30\tA51C30\tUniversal RBC27 option (lookup.csv primary)\n204\tPenn\tcolorout\t011F5B\t011F5B\tUniversal RBC27 option (lookup.csv primary)\n205\tPrinceton\tcolorout\tFF671F\tFF671F\tUniversal RBC27 option (lookup.csv primary)\n206\tYale\tcolorout\t00356B\t00356B\tUniversal RBC27 option (lookup.csv primary)\n207\tDelaware St\tcolorout\tFF3630\tFF3630\tUniversal RBC27 option (lookup.csv primary)\n208\tHoward\tcolorout\t9E0B0E\t9E0B0E\tUniversal RBC27 option (lookup.csv primary)\n209\tMorgan St\tcolorout\t014786\t014786\tUniversal RBC27 option (lookup.csv primary)\n210\tNorfolk St\tcolorout\t046546\t046546\tUniversal RBC27 option (lookup.csv primary)\n211\tNC Central\tcolorout\t880023\t880023\tUniversal RBC27 option (lookup.csv primary)\n212\tSouth Carolina State\tcolorout\t7D1315\t7D1315\tUniversal RBC27 option (lookup.csv primary)\n212\tSouth Carolina State\twhiteout\tFFFFFF\tFFFFFF\thttps://www.scsuathletics.com/news/2026/7/10/sc-state-announces-2026-football-game-day-themes-and-fan-colors.aspx\n213\tIllinois St\tcolorout\tCE1126\tCE1126\tUniversal RBC27 option (lookup.csv primary)\n214\tIndiana St\tcolorout\t00669A\t00669A\tUniversal RBC27 option (lookup.csv primary)\n215\tMissouri State\tcolorout\t5E0009\t5E0009\tUniversal RBC27 option (lookup.csv primary)\n216\tNorth Dakota\tcolorout\t00A26B\t00A26B\tUniversal RBC27 option (lookup.csv primary)\n217\tNorth Dakota State\tcolorout\t0A5640\t0A5640\tExisting RBC27 crowd traditions\n217\tNorth Dakota State\tstripeout\tFFC72A\t0A5640\thttps://gobison.com/news/2026/8/26/football-north-dakota-state-kicks-off-fbs-era-saturday-hosting-jacksonville-state\n218\tNorthern Iowa\tcolorout\t473282\t473282\tUniversal RBC27 option (lookup.csv primary)\n219\tSouth Dakota\tcolorout\tAD0000\tAD0000\tUniversal RBC27 option (lookup.csv primary)\n220\tSouth Dakota State\tcolorout\t005DAB\t005DAB\tUniversal RBC27 option (lookup.csv primary)\n221\tSouthern Illinois\tcolorout\t85283D\t85283D\thttps://siusalukis.com/news/2026/8/4/saluki-football-announces-2026-game-day-themes\n221\tSouthern Illinois\twhiteout\tFFFFFF\tFFFFFF\thttps://siusalukis.com/news/2026/8/4/saluki-football-announces-2026-game-day-themes\n222\tWestern Illinois\tcolorout\t4E1E8A\t4E1E8A\tUniversal RBC27 option (lookup.csv primary)\n223\tYoungstown State\tcolorout\tE51936\tE51936\tUniversal RBC27 option (lookup.csv primary)\n224\tCentral Connecticut\tcolorout\t1B49A2\t1B49A2\tUniversal RBC27 option (lookup.csv primary)\n225\tDuquesne\tcolorout\t002D62\t002D62\tUniversal RBC27 option (lookup.csv primary)\n226\tLIU\tcolorout\t69B3E7\t69B3E7\tUniversal RBC27 option (lookup.csv primary)\n227\tMerrimack\tcolorout\t003767\t003767\tUniversal RBC27 option (lookup.csv primary)\n228\tSacred Heart\tcolorout\tA40012\tA40012\tUniversal RBC27 option (lookup.csv primary)\n229\tSaint Francis\tcolorout\tBD1F25\tBD1F25\tUniversal RBC27 option (lookup.csv primary)\n230\tStonehill\tcolorout\t2F2975\t2F2975\tUniversal RBC27 option (lookup.csv primary)\n231\tWagner\tcolorout\t00483A\t00483A\tUniversal RBC27 option (lookup.csv primary)\n232\tEastern Illinois\tcolorout\t0675D0\t0675D0\tUniversal RBC27 option (lookup.csv primary)\n233\tLindenwood\tcolorout\t101820\t101820\tUniversal RBC27 option (lookup.csv primary)\n234\tMurray State\tcolorout\t002148\t002148\tUniversal RBC27 option (lookup.csv primary)\n235\tSoutheast Missouri State\tcolorout\tCC0000\tCC0000\tUniversal RBC27 option (lookup.csv primary)\n236\tTennessee State\tcolorout\t383C84\t383C84\tUniversal RBC27 option (lookup.csv primary)\n237\tTennessee Tech\tcolorout\t5A4099\t5A4099\tUniversal RBC27 option (lookup.csv primary)\n238\tUT Martin\tcolorout\tFF6700\tFF6700\tUniversal RBC27 option (lookup.csv primary)\n239\tBucknell\tcolorout\t000060\t000060\tUniversal RBC27 option (lookup.csv primary)\n240\tColgate\tcolorout\t8B011D\t8B011D\tUniversal RBC27 option (lookup.csv primary)\n241\tFordham\tcolorout\t830032\t830032\tUniversal RBC27 option (lookup.csv primary)\n242\tGeorgetown\tcolorout\t110E42\t110E42\tUniversal RBC27 option (lookup.csv primary)\n243\tHoly Cross\tcolorout\t602D89\t602D89\tUniversal RBC27 option (lookup.csv primary)\n244\tLafayette\tcolorout\t790000\t790000\tUniversal RBC27 option (lookup.csv primary)\n245\tLehigh\tcolorout\t6C2B2A\t6C2B2A\tUniversal RBC27 option (lookup.csv primary)\n246\tButler\tcolorout\t0D1361\t0D1361\tUniversal RBC27 option (lookup.csv primary)\n247\tDavidson\tcolorout\tE51937\tE51937\tUniversal RBC27 option (lookup.csv primary)\n248\tDayton\tcolorout\t004B8D\t004B8D\tUniversal RBC27 option (lookup.csv primary)\n249\tDrake\tcolorout\t004477\t004477\tUniversal RBC27 option (lookup.csv primary)\n250\tMarist\tcolorout\tE53730\tE53730\tUniversal RBC27 option (lookup.csv primary)\n251\tMorehead State\tcolorout\t094FA3\t094FA3\tUniversal RBC27 option (lookup.csv primary)\n252\tPresbyterian\tcolorout\t194896\t194896\tUniversal RBC27 option (lookup.csv primary)\n253\tSt. Thomas\tcolorout\t512773\t512773\tUniversal RBC27 option (lookup.csv primary)\n254\tSan Diego\tcolorout\t2F99D4\t2F99D4\tUniversal RBC27 option (lookup.csv primary)\n255\tStetson\tcolorout\t18581C\t18581C\tUniversal RBC27 option (lookup.csv primary)\n256\tValparaiso\tcolorout\t794500\t794500\tUniversal RBC27 option (lookup.csv primary)\n257\tChattanooga\tcolorout\t00386B\t00386B\tUniversal RBC27 option (lookup.csv primary)\n258\tThe Citadel\tcolorout\t002B5C\t002B5C\tUniversal RBC27 option (lookup.csv primary)\n259\tEast Tennessee State\tcolorout\t002D61\t002D61\tUniversal RBC27 option (lookup.csv primary)\n260\tFurman\tcolorout\t4A2184\t4A2184\tUniversal RBC27 option (lookup.csv primary)\n261\tMercer\tcolorout\tFF7F29\tFF7F29\tUniversal RBC27 option (lookup.csv primary)\n262\tSamford\tcolorout\t005485\t005485\tUniversal RBC27 option (lookup.csv primary)\n263\tWestern Carolina\tcolorout\t492F91\t492F91\tUniversal RBC27 option (lookup.csv primary)\n263\tWestern Carolina\twhiteout\tFFFFFF\tFFFFFF\thttps://catamountsports.com/news/2026/7/16/football-trio-of-color-themes-drones-highlight-2026-promo-schedule.aspx\n264\tWofford\tcolorout\t533B23\t533B23\tUniversal RBC27 option (lookup.csv primary)\n265\tVMI\tcolorout\tE52D37\tE52D37\tUniversal RBC27 option (lookup.csv primary)\n266\tHouston Christian\tcolorout\t273A80\t273A80\tUniversal RBC27 option (lookup.csv primary)\n267\tIncarnate Word\tcolorout\tCB333B\tCB333B\tUniversal RBC27 option (lookup.csv primary)\n268\tLamar\tcolorout\tED1B2E\tED1B2E\tUniversal RBC27 option (lookup.csv primary)\n269\tMcNeese\tcolorout\t00529C\t00529C\tUniversal RBC27 option (lookup.csv primary)\n270\tNicholls\tcolorout\tC41230\tC41230\tUniversal RBC27 option (lookup.csv primary)\n271\tNorthwestern State\tcolorout\t492F91\t492F91\tUniversal RBC27 option (lookup.csv primary)\n272\tSoutheastern Louisiana\tcolorout\t007550\t007550\tUniversal RBC27 option (lookup.csv primary)\n273\tEast Texas A&M\tcolorout\t003865\t003865\tUniversal RBC27 option (lookup.csv primary)\n274\tAlabama A&M\tcolorout\t660000\t660000\tUniversal RBC27 option (lookup.csv primary)\n275\tAlabama State\tcolorout\tE9A900\tE9A900\tUniversal RBC27 option (lookup.csv primary)\n276\tBethune-Cookman\tcolorout\t7B1831\t7B1831\tUniversal RBC27 option (lookup.csv primary)\n277\tFlorida A&M\tcolorout\tEE7624\tEE7624\tUniversal RBC27 option (lookup.csv primary)\n278\tJackson State\tcolorout\t123297\t123297\tUniversal RBC27 option (lookup.csv primary)\n279\tMississippi Valley State\tcolorout\t005328\t005328\tUniversal RBC27 option (lookup.csv primary)\n280\tAlcorn State\tcolorout\t4B0058\t4B0058\tUniversal RBC27 option (lookup.csv primary)\n281\tArkansas-Pine Bluff\tcolorout\tE0AA0F\tE0AA0F\tUniversal RBC27 option (lookup.csv primary)\n282\tGrambling\tcolorout\tEE8601\tEE8601\tUniversal RBC27 option (lookup.csv primary)\n283\tPrairie View A&M\tcolorout\t5A185C\t5A185C\tUniversal RBC27 option (lookup.csv primary)\n284\tSouthern\tcolorout\t004B97\t004B97\tUniversal RBC27 option (lookup.csv primary)\n285\tTexas Southern\tcolorout\t6A0403\t6A0403\tUniversal RBC27 option (lookup.csv primary)\n286\tAbilene Christian\tcolorout\t4F2170\t4F2170\tUniversal RBC27 option (lookup.csv primary)\n287\tSam Houston\tcolorout\tE35205\tE35205\thttps://www.ea.com/games/ea-sports-college-football/college-football-27/news/cfb-27-title-update-august-6-2026\n288\tSouthern Utah\tcolorout\tC41425\tC41425\tUniversal RBC27 option (lookup.csv primary)\n289\tStephen F. Austin\tcolorout\t393996\t393996\tUniversal RBC27 option (lookup.csv primary)\n290\tTarleton State\tcolorout\t472783\t472783\tUniversal RBC27 option (lookup.csv primary)\n291\tUtah Tech\tcolorout\tBA1C21\tBA1C21\tUniversal RBC27 option (lookup.csv primary)\n292\tMonmouth\tcolorout\t051844\t051844\tUniversal RBC27 option (lookup.csv primary)\n293\tMercyhurst\tcolorout\t07594D\t07594D\tUniversal RBC27 option (lookup.csv primary)\n294\tWest Georgia\tcolorout\t0065A6\t0065A6\tUniversal RBC27 option (lookup.csv primary)\n295\tNew Haven\tcolorout\t041E42\t041E42\tUniversal RBC27 option (lookup.csv primary)\n296\tUT Rio Grande Valley\tcolorout\tFFA300\tFFA300\tUniversal RBC27 option (lookup.csv primary)\n297\tChicago\tcolorout\t006666\t006666\tUniversal RBC27 option (lookup.csv primary)\n298\tWest Florida\tcolorout\t007DC3\t007DC3\tUniversal RBC27 option (lookup.csv primary)\n299\tBluefield State\tcolorout\t13294B\t13294B\tUniversal RBC27 option (lookup.csv primary)\n300\tBowie State\tcolorout\t010101\t010101\tUniversal RBC27 option (lookup.csv primary)\n301\tElizabeth City State\tcolorout\t0039A6\t0039A6\tUniversal RBC27 option (lookup.csv primary)\n302\tFayetteville State\tcolorout\t1468B2\t1468B2\tUniversal RBC27 option (lookup.csv primary)\n303\tJohnson C. Smith\tcolorout\t051C2C\t051C2C\tUniversal RBC27 option (lookup.csv primary)\n304\tLincoln (PA)\tcolorout\t001674\t001674\tUniversal RBC27 option (lookup.csv primary)\n305\tLivingstone\tcolorout\t8DB9CA\t8DB9CA\tUniversal RBC27 option (lookup.csv primary)\n306\tShaw\tcolorout\t862633\t862633\tUniversal RBC27 option (lookup.csv primary)\n307\tVirginia State\tcolorout\tE35205\tE35205\tUniversal RBC27 option (lookup.csv primary)\n308\tVirginia Union\tcolorout\t9B2743\t9B2743\tUniversal RBC27 option (lookup.csv primary)\n309\tWinston-Salem State\tcolorout\tC8102E\tC8102E\tUniversal RBC27 option (lookup.csv primary)\n310\tCharleston (WV)\tcolorout\t992244\t992244\tUniversal RBC27 option (lookup.csv primary)\n311\tConcord\tcolorout\t74033B\t74033B\tUniversal RBC27 option (lookup.csv primary)\n312\tFairmont State\tcolorout\t6F313C\t6F313C\tUniversal RBC27 option (lookup.csv primary)\n313\tFrostburg State\tcolorout\tBA0C2F\tBA0C2F\tUniversal RBC27 option (lookup.csv primary)\n314\tGlenville State\tcolorout\t0051BA\t0051BA\tUniversal RBC27 option (lookup.csv primary)\n315\tWest Liberty\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n316\tWest Virginia State\tcolorout\tCFAB2B\tCFAB2B\tUniversal RBC27 option (lookup.csv primary)\n317\tWest Virginia Wesleyan\tcolorout\tFF4C00\tFF4C00\tUniversal RBC27 option (lookup.csv primary)\n318\tWheeling\tcolorout\tE71636\tE71636\tUniversal RBC27 option (lookup.csv primary)\n319\tAmerican International\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n320\tAssumption\tcolorout\t004B87\t004B87\tUniversal RBC27 option (lookup.csv primary)\n321\tBentley\tcolorout\t1B5FAA\t1B5FAA\tUniversal RBC27 option (lookup.csv primary)\n322\tFranklin Pierce\tcolorout\tA91938\tA91938\tUniversal RBC27 option (lookup.csv primary)\n323\tPace\tcolorout\t002D72\t002D72\tUniversal RBC27 option (lookup.csv primary)\n324\tPost\tcolorout\t632D4F\t632D4F\tUniversal RBC27 option (lookup.csv primary)\n325\tSaint Anselm\tcolorout\t002B5C\t002B5C\tUniversal RBC27 option (lookup.csv primary)\n326\tSouthern Connecticut\tcolorout\t001489\t001489\tUniversal RBC27 option (lookup.csv primary)\n327\tBloomsburg\tcolorout\t860037\t860037\tUniversal RBC27 option (lookup.csv primary)\n328\tCalifornia (PA)\tcolorout\tDA291C\tDA291C\tUniversal RBC27 option (lookup.csv primary)\n329\tClarion\tcolorout\t003366\t003366\tUniversal RBC27 option (lookup.csv primary)\n330\tEast Stroudsburg\tcolorout\tDB0436\tDB0436\tUniversal RBC27 option (lookup.csv primary)\n331\tEdinboro\tcolorout\tBA1418\tBA1418\tUniversal RBC27 option (lookup.csv primary)\n332\tGannon\tcolorout\tB20838\tB20838\tUniversal RBC27 option (lookup.csv primary)\n333\tIUP\tcolorout\tAB2941\tAB2941\tUniversal RBC27 option (lookup.csv primary)\n334\tKutztown\tcolorout\t6F1A31\t6F1A31\tUniversal RBC27 option (lookup.csv primary)\n335\tLock Haven\tcolorout\t8F001E\t8F001E\tUniversal RBC27 option (lookup.csv primary)\n336\tMillersville\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n337\tSeton Hill\tcolorout\tCF1141\tCF1141\tUniversal RBC27 option (lookup.csv primary)\n338\tShepherd\tcolorout\t081F3F\t081F3F\tUniversal RBC27 option (lookup.csv primary)\n339\tShippensburg\tcolorout\tEE3A43\tEE3A43\tUniversal RBC27 option (lookup.csv primary)\n340\tSlippery Rock\tcolorout\t016F54\t016F54\tUniversal RBC27 option (lookup.csv primary)\n340\tSlippery Rock\twhiteout\tFFFFFF\tFFFFFF\thttps://rockathletics.com/news/2023/9/13/football-no-13-rock-welcomes-millersville-for-white-out-saturday.aspx\n341\tWest Chester\tcolorout\t621B7B\t621B7B\tUniversal RBC27 option (lookup.csv primary)\n342\tBarton\tcolorout\t003082\t003082\tUniversal RBC27 option (lookup.csv primary)\n343\tChowan\tcolorout\t002C5F\t002C5F\tUniversal RBC27 option (lookup.csv primary)\n344\tErskine\tcolorout\t782F40\t782F40\tUniversal RBC27 option (lookup.csv primary)\n345\tFerrum\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n346\tNorth Greenville\tcolorout\tD60036\tD60036\tUniversal RBC27 option (lookup.csv primary)\n347\tShorter\tcolorout\t2F63B7\t2F63B7\tUniversal RBC27 option (lookup.csv primary)\n348\tUNC Pembroke\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n349\tAnderson (SC)\tcolorout\t010101\t010101\tUniversal RBC27 option (lookup.csv primary)\n350\tCarson-Newman\tcolorout\tF4731C\tF4731C\tUniversal RBC27 option (lookup.csv primary)\n351\tCatawba\tcolorout\t002969\t002969\tUniversal RBC27 option (lookup.csv primary)\n352\tEmory & Henry\tcolorout\t002D72\t002D72\tUniversal RBC27 option (lookup.csv primary)\n353\tLenoir-Rhyne\tcolorout\t810027\t810027\tUniversal RBC27 option (lookup.csv primary)\n354\tMars Hill\tcolorout\t222861\t222861\tUniversal RBC27 option (lookup.csv primary)\n355\tNewberry\tcolorout\tCE0E2D\tCE0E2D\tUniversal RBC27 option (lookup.csv primary)\n356\tTusculum\tcolorout\tF25424\tF25424\tUniversal RBC27 option (lookup.csv primary)\n357\tUVA Wise\tcolorout\tCC0033\tCC0033\tUniversal RBC27 option (lookup.csv primary)\n358\tWingate\tcolorout\t0A0F2D\t0A0F2D\tUniversal RBC27 option (lookup.csv primary)\n359\tAlbany State\tcolorout\t0039A6\t0039A6\tUniversal RBC27 option (lookup.csv primary)\n360\tAllen\tcolorout\t025399\t025399\tUniversal RBC27 option (lookup.csv primary)\n361\tBenedict\tcolorout\t800080\t800080\tUniversal RBC27 option (lookup.csv primary)\n362\tCentral State\tcolorout\t46132D\t46132D\tUniversal RBC27 option (lookup.csv primary)\n363\tClark Atlanta\tcolorout\tE91D25\tE91D25\tUniversal RBC27 option (lookup.csv primary)\n364\tEdward Waters\tcolorout\t782A81\t782A81\tUniversal RBC27 option (lookup.csv primary)\n365\tFort Valley State\tcolorout\t205097\t205097\tUniversal RBC27 option (lookup.csv primary)\n366\tKentucky State\tcolorout\t056839\t056839\tUniversal RBC27 option (lookup.csv primary)\n367\tLane\tcolorout\tC51F33\tC51F33\tUniversal RBC27 option (lookup.csv primary)\n368\tMiles\tcolorout\t4D2165\t4D2165\tUniversal RBC27 option (lookup.csv primary)\n369\tMorehouse\tcolorout\t8B2433\t8B2433\tUniversal RBC27 option (lookup.csv primary)\n370\tSavannah State\tcolorout\t002395\t002395\tUniversal RBC27 option (lookup.csv primary)\n371\tTuskegee\tcolorout\tA32035\tA32035\tUniversal RBC27 option (lookup.csv primary)\n372\tDelta State\tcolorout\t00753E\t00753E\tUniversal RBC27 option (lookup.csv primary)\n373\tValdosta State\tcolorout\tDA1A32\tDA1A32\tUniversal RBC27 option (lookup.csv primary)\n374\tWest Alabama\tcolorout\tA6192E\tA6192E\tUniversal RBC27 option (lookup.csv primary)\n375\tDavenport\tcolorout\tD5160C\tD5160C\tUniversal RBC27 option (lookup.csv primary)\n376\tFerris State\tcolorout\tBA0C2F\tBA0C2F\tUniversal RBC27 option (lookup.csv primary)\n377\tGrand Valley State\tcolorout\t0033A0\t0033A0\tUniversal RBC27 option (lookup.csv primary)\n377\tGrand Valley State\tblackout\t000000\t000000\thttps://gvsulakers.com/news/2018/8/28/gvsu-football-opens-48th-season-of-football-thursday-aug-30-at-7-pm-with-a-blackout.aspx\n378\tMichigan Tech\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n379\tNorthern Michigan\tcolorout\t095339\t095339\tUniversal RBC27 option (lookup.csv primary)\n380\tRoosevelt\tcolorout\t008852\t008852\tUniversal RBC27 option (lookup.csv primary)\n381\tSaginaw Valley State\tcolorout\tAC162A\tAC162A\tUniversal RBC27 option (lookup.csv primary)\n382\tWayne State (MI)\tcolorout\t008168\t008168\tUniversal RBC27 option (lookup.csv primary)\n383\tIndianapolis\tcolorout\tAB0033\tAB0033\tUniversal RBC27 option (lookup.csv primary)\n383\tIndianapolis\tblackout\t000000\t000000\thttps://reflector.uindy.edu/2014/10/29/uindy-prepares-for-television-spotlight/\n384\tLincoln (MO)\tcolorout\t182744\t182744\tUniversal RBC27 option (lookup.csv primary)\n385\tMcKendree\tcolorout\t592C82\t592C82\tUniversal RBC27 option (lookup.csv primary)\n386\tMissouri S&T\tcolorout\t124734\t124734\tUniversal RBC27 option (lookup.csv primary)\n387\tQuincy\tcolorout\t512C1E\t512C1E\tUniversal RBC27 option (lookup.csv primary)\n388\tSouthwest Baptist\tcolorout\t4A217E\t4A217E\tUniversal RBC27 option (lookup.csv primary)\n389\tTruman State\tcolorout\t510C76\t510C76\tUniversal RBC27 option (lookup.csv primary)\n390\tUpper Iowa\tcolorout\t90C7E7\t90C7E7\tUniversal RBC27 option (lookup.csv primary)\n391\tWilliam Jewell\tcolorout\tE4002B\tE4002B\tUniversal RBC27 option (lookup.csv primary)\n392\tAshland\tcolorout\t5C0F8C\t5C0F8C\tUniversal RBC27 option (lookup.csv primary)\n393\tFindlay\tcolorout\t101820\t101820\tUniversal RBC27 option (lookup.csv primary)\n394\tHillsdale\tcolorout\t003A70\t003A70\tUniversal RBC27 option (lookup.csv primary)\n395\tKentucky Wesleyan\tcolorout\t392082\t392082\tUniversal RBC27 option (lookup.csv primary)\n396\tLake Erie\tcolorout\t124734\t124734\tUniversal RBC27 option (lookup.csv primary)\n397\tNorthwood\tcolorout\t041E42\t041E42\tUniversal RBC27 option (lookup.csv primary)\n398\tOhio Dominican\tcolorout\t101820\t101820\tUniversal RBC27 option (lookup.csv primary)\n399\tThomas More\tcolorout\t003594\t003594\tUniversal RBC27 option (lookup.csv primary)\n400\tTiffin\tcolorout\t154734\t154734\tUniversal RBC27 option (lookup.csv primary)\n401\tWalsh\tcolorout\t6D0020\t6D0020\tUniversal RBC27 option (lookup.csv primary)\n402\tAugustana (SD)\tcolorout\t0E1B3B\t0E1B3B\tUniversal RBC27 option (lookup.csv primary)\n403\tBemidji State\tcolorout\t004D43\t004D43\tUniversal RBC27 option (lookup.csv primary)\n404\tConcordia-St. Paul\tcolorout\t0A3154\t0A3154\tUniversal RBC27 option (lookup.csv primary)\n405\tJamestown\tcolorout\tE86725\tE86725\tUniversal RBC27 option (lookup.csv primary)\n406\tMary\tcolorout\t082E6D\t082E6D\tUniversal RBC27 option (lookup.csv primary)\n407\tMinnesota Duluth\tcolorout\t8E0A26\t8E0A26\tUniversal RBC27 option (lookup.csv primary)\n408\tMinnesota State\tcolorout\t480059\t480059\tUniversal RBC27 option (lookup.csv primary)\n409\tMinnesota State Moorhead\tcolorout\tCE142C\tCE142C\tUniversal RBC27 option (lookup.csv primary)\n410\tMinot State\tcolorout\t2A684B\t2A684B\tUniversal RBC27 option (lookup.csv primary)\n411\tNorthern State\tcolorout\t990033\t990033\tUniversal RBC27 option (lookup.csv primary)\n412\tSioux Falls\tcolorout\t492F91\t492F91\tUniversal RBC27 option (lookup.csv primary)\n413\tSouthwest Minnesota State\tcolorout\t381507\t381507\tUniversal RBC27 option (lookup.csv primary)\n414\tWayne State (NE)\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n415\tWinona State\tcolorout\t4B08A1\t4B08A1\tUniversal RBC27 option (lookup.csv primary)\n416\tArkansas Tech\tcolorout\t115740\t115740\tUniversal RBC27 option (lookup.csv primary)\n417\tArkansas-Monticello\tcolorout\t2B7051\t2B7051\tUniversal RBC27 option (lookup.csv primary)\n418\tEast Central\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n419\tHarding\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n420\tHenderson State\tcolorout\tA32136\tA32136\tUniversal RBC27 option (lookup.csv primary)\n421\tNorthwestern Oklahoma State\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n422\tOklahoma Baptist\tcolorout\t007A33\t007A33\tUniversal RBC27 option (lookup.csv primary)\n423\tOuachita Baptist\tcolorout\t4D008C\t4D008C\tUniversal RBC27 option (lookup.csv primary)\n424\tSoutheastern Oklahoma State\tcolorout\t1A428A\t1A428A\tUniversal RBC27 option (lookup.csv primary)\n425\tSouthern Arkansas\tcolorout\t0047BB\t0047BB\tUniversal RBC27 option (lookup.csv primary)\n426\tSouthern Nazarene\tcolorout\t802629\t802629\tUniversal RBC27 option (lookup.csv primary)\n427\tSouthwestern Oklahoma State\tcolorout\t003A70\t003A70\tUniversal RBC27 option (lookup.csv primary)\n428\tAngelo State\tcolorout\t245397\t245397\tUniversal RBC27 option (lookup.csv primary)\n429\tCentral Washington\tcolorout\tA30F32\tA30F32\tUniversal RBC27 option (lookup.csv primary)\n430\tEastern New Mexico\tcolorout\t166936\t166936\tUniversal RBC27 option (lookup.csv primary)\n431\tMidwestern State\tcolorout\t872434\t872434\tUniversal RBC27 option (lookup.csv primary)\n432\tSul Ross State\tcolorout\tE4002B\tE4002B\tUniversal RBC27 option (lookup.csv primary)\n433\tTexas A&M-Kingsville\tcolorout\t005DAA\t005DAA\tUniversal RBC27 option (lookup.csv primary)\n434\tUT Permian Basin\tcolorout\tE35205\tE35205\tUniversal RBC27 option (lookup.csv primary)\n435\tWest Texas A&M\tcolorout\t581818\t581818\tUniversal RBC27 option (lookup.csv primary)\n436\tWestern New Mexico\tcolorout\t42196F\t42196F\tUniversal RBC27 option (lookup.csv primary)\n437\tWestern Oregon\tcolorout\tE31837\tE31837\tUniversal RBC27 option (lookup.csv primary)\n438\tCentral Missouri\tcolorout\tCF202E\tCF202E\tUniversal RBC27 option (lookup.csv primary)\n439\tCentral Oklahoma\tcolorout\t002D62\t002D62\tUniversal RBC27 option (lookup.csv primary)\n440\tEmporia State\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n441\tFort Hays State\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n442\tMissouri Southern\tcolorout\t00693E\t00693E\tUniversal RBC27 option (lookup.csv primary)\n443\tMissouri Western\tcolorout\t000000\t000000\tUniversal RBC27 option (lookup.csv primary)\n444\tNebraska-Kearney\tcolorout\t002F6C\t002F6C\tUniversal RBC27 option (lookup.csv primary)\n445\tNorthwest Missouri State\tcolorout\t006A4E\t006A4E\tUniversal RBC27 option (lookup.csv primary)\n445\tNorthwest Missouri State\tblackout\t000000\t000000\thttps://bearcatsports.com/news/2019/9/24/football-family-weekend-clash-set-between-northwest-uco.aspx\n446\tPittsburg State\tcolorout\tCC0C2F\tCC0C2F\tUniversal RBC27 option (lookup.csv primary)\n447\tWashburn\tcolorout\t003A70\t003A70\tUniversal RBC27 option (lookup.csv primary)\n448\tAdams State\tcolorout\t00452A\t00452A\tUniversal RBC27 option (lookup.csv primary)\n449\tBlack Hills State\tcolorout\t006233\t006233\tUniversal RBC27 option (lookup.csv primary)\n450\tChadron State\tcolorout\t660033\t660033\tUniversal RBC27 option (lookup.csv primary)\n451\tColorado Mesa\tcolorout\t5D0022\t5D0022\tUniversal RBC27 option (lookup.csv primary)\n452\tColorado Mines\tcolorout\t243F65\t243F65\tUniversal RBC27 option (lookup.csv primary)\n453\tCSU Pueblo\tcolorout\t00205B\t00205B\tUniversal RBC27 option (lookup.csv primary)\n454\tFort Lewis\tcolorout\t004B8D\t004B8D\tUniversal RBC27 option (lookup.csv primary)\n455\tNew Mexico Highlands\tcolorout\t502D7F\t502D7F\tUniversal RBC27 option (lookup.csv primary)\n456\tSouth Dakota Mines\tcolorout\t071D49\t071D49\tUniversal RBC27 option (lookup.csv primary)\n457\tWestern Colorado\tcolorout\tA71930\tA71930\tUniversal RBC27 option (lookup.csv primary)\n458\tNortheastern State\tcolorout\t276444\t276444\tUniversal RBC27 option (lookup.csv primary)\n"; // RBC27_CROWD_DATA
  function parse(text) {
    var result=new Map(), lines=text.replace(/^\uFEFF/,"").split(/\r?\n/);
    if (lines.shift()!=="UID\tTeam\tTheme\tPrimary\tSecondary\tSource") throw Error("Invalid crowd theme header");
    lines.forEach(function(line) {
      var row=line.split("\t"), id=Number(row[0]), kind=row[2];
      if (!/^\d+$/.test(row[0]) || !Object.prototype.hasOwnProperty.call(labels,kind) || kind==="default" ||
          !/^[a-f0-9]{6}$/i.test(row[3]) || !/^[a-f0-9]{6}$/i.test(row[4])) return;
      var list=result.get(id)||[];
      if (!list.some(function(t){return t.kind===kind;})) list.push({kind:kind,mode:kind==="stripeout"?"stripe":kind==="checkers"?"checker":"solid",primary:parseInt(row[3],16),secondary:parseInt(row[4],16)});
      result.set(id,list);
    });
    return result;
  }
  function load(text){themes=parse(text);}
  if (bundledCrowdText!==null) load(bundledCrowdText);
  else if (typeof root.fetch==="function") root.fetch("./html5game/v2/CrowdThemes_CO.txt").then(function(r){if(!r.ok)throw Error("HTTP "+r.status);return r.text();}).then(load).catch(function(e){console.warn("[RBC27 Crowd] Using default crowd",e);});
  function options(uid){return [{kind:"default"}].concat(themes.get(Number(uid))||[]);}
  function uid(team){try{return Number(root.ds_map_find_value(team,"uid"));}catch(e){return NaN;}}
  function sync(button){
    if(!button||!selection)return;
    button.gmltext=labels[selection.kind]||labels.default;
  }
  function choose(button){
    if(!selection||!button||button.rbCrowdState!==selection)return;
    var list=options(selection.home), index=list.findIndex(function(t){return t.kind===selection.kind;});
    selection.kind=list[(index+1)%list.length].kind;
    sync(button);
  }
  function existingButtons(){
    var all=root.GetWithArray(root.YYASSET_REF(0x00000023))||[];
    return Array.from(all).filter(function(b){return b&&b.rbCrowdThemeButton;});
  }
  function installButton(inst,other,master,quick){
    var home=uid(inst.gmlteam1),away=uid(inst.gmlteam0),week=Number(master.gmlweek);
    var year=Number(master.gmlyear)||0;
    var buttons=existingButtons(),button=buttons.shift();
    // Uniform/ball changes destroy and recreate obj_prematch in the same room.
    // The native room buttons survive that refresh; our selector must too.
    buttons.forEach(function(duplicate){root.instance_destroy(duplicate);});
    var previous=button&&button.rbCrowdState;
    var same=previous&&previous.home===home&&previous.away===away&&
      previous.week===week&&previous.year===year;
    selection=same?previous:{home:home,away:away,week:week,year:year,kind:"default"};
    if(!button){
      var ref=root.instance_create_layer(quick.x-104,quick.y,quick.layer,root.YYASSET_REF(0x00000023));
      button=root.yyInst(inst,other,ref);
    }
    if(!button)return;
    button.rbCrowdThemeButton=true;
    button.rbCrowdState=selection;
    button.x=quick.x-104;
    button.y=quick.y;
    button.sprite_index=quick.sprite_index;
    button.image_xscale=quick.image_xscale;
    button.image_yscale=quick.image_yscale;
    button.visible=true;
    button.gmlactive=true;
    button.gmlcontinue_icon=-4;
    button.gmlgoto_room=-1;
    button.gmlcolour=quick.gmlcolour;
    button.gmlgp_mapped_button=-1;
    button.gmlgp_mapped_hidden=-1;
    // Read the current state rather than a closure over an obsolete controller.
    button.gmlonClickAction=function(){choose(button);};
    button.gmlclicked=false;
    button.rbCrowdPointerDown=false;
    button.rbCrowdPadDown=false;
    sync(button);
  }
  var objects=root.JSON_game&&root.JSON_game.GMObjects;
  var prematch=objects&&objects.find(function(o){return o&&o.pName==="obj_prematch";});
  var nativeTheme=root.rb_crowd_theme;
  if(typeof nativeTheme==="function"){
    root.rb_crowd_theme=function(context,home,away,homeColors,awayColors,jersey,roll){
      var current=selection, homeId=uid(home), awayId=uid(away);
      var chosen=current&&current.home===homeId&&current.away===awayId&&(!context||Number(context.week)===current.week)
        ? options(homeId).find(function(t){return t.kind===current.kind;}):null;
      if(chosen&&chosen.kind!=="default") return {mode:chosen.mode,primary:chosen.primary,secondary:chosen.secondary};
      // Preserve neutral-site split only in modes that bypass this selector.
      if(!chosen&&typeof root.rb_crowd_neutral_split_theme==="function"){
        var neutral=root.rb_crowd_neutral_split_theme(context,home,away,homeColors,awayColors);
        if(neutral)return neutral;
      }
      return {mode:"standard",primary:homeColors[0],secondary:homeColors[1]};
    };
  }
  if(prematch&&typeof prematch.CreateEvent==="function"){
    var nativeCreate=prematch.CreateEvent;
    prematch.CreateEvent=function(inst,other){
      var result=nativeCreate.apply(this,arguments);
      try{
        if(!inst||inst.gmlteam0==null||inst.gmlteam1==null||!root.gml_Script_s_is_co_mode(inst,other))return result;
        var master=root.yyInst(inst,other,root.YYASSET_REF(0x00000062));
        var quick=root.yyInst(inst,other,100400);
        if(!master||!quick||!quick.visible)return result;
        installButton(inst,other,master,quick);
      }catch(e){console.warn("[RBC27 Crowd] Selector unavailable",e);}
      return result;
    };
  }
  var nativeButton=objects&&objects.find(function(o){return o&&o.pName==="obj_button";});
  if(nativeButton&&typeof nativeButton.StepNormalEvent==="function"){
    var nativeStep=nativeButton.StepNormalEvent;
    nativeButton.StepNormalEvent=function(inst,other){
      if(!inst||!inst.rbCrowdThemeButton)return nativeStep.apply(this,arguments);
      if(inst.rbCrowdState!==selection||!inst.visible||!inst.gmlactive){
        inst.rbCrowdPointerDown=inst.rbCrowdPadDown=inst.gmlclicked=false;
        return;
      }
      // Use edge events and a per-button latch, not the generic menu's
      // shared clicked/release history. One completed press = one cycle.
      var hit=root.rb_menu_button_hit(inst,root.device_mouse_x_to_gui(0),root.device_mouse_y_to_gui(0));
      var pressed=!!root.mouse_check_button_pressed(1),held=!!root.mouse_check_button(1),
        released=!!root.mouse_check_button_released(1);
      if(pressed)inst.rbCrowdPointerDown=hit;
      var pointerCycle=!!(released&&hit&&inst.rbCrowdPointerDown);
      if(released||(!held&&!pressed))inst.rbCrowdPointerDown=false;
      var padCycle=false, padHeld=false;
      if(root.yyGetBool(root.global.gmlgamepad)){
        var gp=root.yyInst(inst,other,root.global.gmlgp);
        if(gp&&Number(gp.gmlui_selected)===Number(inst.id)){
          var key=root.global.gmlgp_select;
          var padPressed=!!root.gamepad_button_check_pressed(gp.gmlslot,key);
          padHeld=!!root.gamepad_button_check(gp.gmlslot,key);
          var padReleased=!!root.gamepad_button_check_released(gp.gmlslot,key);
          if(padPressed)inst.rbCrowdPadDown=true;
          padCycle=!!(padReleased&&inst.rbCrowdPadDown);
          if(padReleased||(!padHeld&&!padPressed))inst.rbCrowdPadDown=false;
        }else inst.rbCrowdPadDown=false;
      }else inst.rbCrowdPadDown=false;
      if(pointerCycle||padCycle){
        choose(inst);
        var master=root.yyInst(inst,other,root.YYASSET_REF(0x00000062));
        if(master&&root.yyGetBool(root.ds_map_find_value(master.gmlmap_options,"op_soundfx")))
          root.audio_play_sound(root.YYASSET_REF(0x02000006),1,false);
      }
      inst.gmlhover=hit;
      inst.gmlclicked=!!((held&&hit&&inst.rbCrowdPointerDown)||(padHeld&&inst.rbCrowdPadDown));
      inst.image_index=inst.gmlclicked?1:0;
      sync(inst);
    };
  }
  if(nativeButton&&typeof nativeButton.DrawGUI==="function"){
    var draw=nativeButton.DrawGUI;
    nativeButton.DrawGUI=function(inst,other){
      if(!inst||!inst.rbCrowdThemeButton)return draw.apply(this,arguments);
      sync(inst);
      var original=root.gml_Script_draw_hd_text;
      if(typeof original!=="function")return draw.apply(this,arguments);
      root.gml_Script_draw_hd_text=function(owner,ctx,x,y,value){
        if(owner===inst&&typeof root.gml_Script_string_hd_width==="function"&&
            typeof root.gml_Script_string_hd_height==="function"&&
            typeof root.gml_Script_draw_hd_text_transformed==="function"&&
            typeof root.draw_get_valign==="function"&&typeof root.draw_set_valign==="function"){
          var width=Number(root.gml_Script_string_hd_width(owner,ctx,value)),
            height=Number(root.gml_Script_string_hd_height(owner,ctx,value)),
            limitW=Number(inst.sprite_width)-10,limitH=Number(inst.sprite_height)-6;
          if(width>0&&height>0&&limitW>0&&limitH>0){
            var scale=Math.min(1,limitW/width,limitH/height);
            var oldAlign=root.draw_get_valign();
            // Center actual text metrics within the face, retaining the native
            // pressed-button offset and never touching the hitbox or cycling.
            root.draw_set_valign(1);
            try{
              return root.gml_Script_draw_hd_text_transformed(owner,ctx,x,y+1,value,scale,scale,0);
            }finally{root.draw_set_valign(oldAlign);}
          }
        }
        return original.apply(this,arguments);
      };
      try{return draw.apply(this,arguments);}finally{root.gml_Script_draw_hd_text=original;}
    };
  }
  root.RBC27CrowdThemes={options:function(id){return options(id).map(function(t){return t.kind;});},selected:function(){return selection?selection.kind:"default";},count:function(){return themes.size;}};
})(typeof window!=="undefined"?window:globalThis);


// RBC27: home-driven crowd density, using the existing native crowd assets.
(function installCrowdAttendance(root) {
  if (typeof root.rb_crowd_attendance!=="function") return;
  var original=root.rb_crowd_attendance;
  root.rb_crowd_attendance=function(_inst,_other,master,home,away) {
    try {
      if (!home || !root.ds_exists(home,1)) return 4;
      var info=root.rb_college_team_info(_inst,_other,home);
      var opp=away&&root.ds_exists(away,1)?root.rb_college_team_info(_inst,_other,away):null;
      var field=root.ds_map_find_value, limit=root.rb_crowd_limit;
      var name=root.rb_nil_norm(field(home,"name"));
      var type=root.rb_crowd_game_type(root.rb_crowd_get_fixture(_inst,_other,master,home,away));
      var rankHome=root.rb_crowd_rank(home),rankAway=root.rb_crowd_rank(away);
      var ranked=!!(rankHome||rankAway),bothRanked=!!(rankHome&&rankAway);
      if (type==="cfp"||type==="conference_title") return 8;
      var fbs=info.tier===1,fcs=info.tier===2,major=fbs&&info.major,sec=fbs&&info.sec;
      var lowerFbs=fbs&&!major&&[8,9,13,15].indexOf(info.conf)>=0;
      var min=sec?5:major?4:fbs?2:(info.mvfc||info.bigSky)?3:2;
      var max=major?8:fbs?7:fcs?6:5;
      if (fcs&&(info.mvfc||info.bigSky)) max=7;
      if (type==="fcs_title") {min=5;max=8;}
      else if (type==="fcs_playoff") {min=4;max=7;}
      else if (type==="bowl") {min=4;max=ranked?8:7;}
      else if (name==="nebraska"&&fbs) return 8;
      else if (major&&(name==="ucla"||name==="miami"||name==="miami fl"||name==="miami florida")) {min=3;max=7;}
      function prestigeOf(team) {
        if (!team||!root.ds_exists(team,1)) return 60;
        var value=Number(field(team,"rb_nil_prestige"));
        if (!Number.isFinite(value)||value<=0) {
          var off=Number(field(team,"offense")),def=Number(field(team,"defense"));
          value=Number.isFinite(off)&&Number.isFinite(def)?limit(60+(off+def-10)*2,20,100):60;
        }
        return limit(value,20,100);
      }
      function recordOf(team) {
        if (!team||!root.ds_exists(team,1)) return null;
        var w=Number(field(team,"wins")),l=Number(field(team,"losses"));
        return Number.isFinite(w)&&Number.isFinite(l)&&w+l>=4?w/(w+l):null;
      }
      var prestige=prestigeOf(home),awayPrestige=prestigeOf(away);
      var winPct=recordOf(home),awayWinPct=recordOf(away);
      var fans=root.rb_crowd_fan_rating(master,home);
      var score=min+(max-min)*limit((prestige-25)/65,0,1)+0.45;
      if (fans<55) score-=limit((55-fans)/35,0,2)*0.75;
      else if (fans>80) score+=limit((fans-80)/20,0,1)*0.65;
      if (winPct!==null) score+=(winPct-0.5)*1.3;
      var history=root.rb_crowd_history_entries(home);
      if (history.length) {
        var weighted=0,weightTotal=0;
        history.forEach(function(entry,i) {
          var games=entry.wins+entry.losses;
          if (games>=4) {var weight=i+1;weighted+=entry.wins/games*weight;weightTotal+=weight;}
        });
        if (weightTotal) score+=(weighted/weightTotal-0.5)*1.4;
      }
      // Home support matters more than visitor quality; never cap mismatches.
      if (type==="regular"&&opp) {
        if ((fbs&&opp.tier>1)||(fcs&&opp.tier>2)||(major&&opp.tier===1&&!opp.major)) score-=0.45;
        else if (opp.tier<info.tier||(!major&&opp.tier===1&&opp.major)) score+=0.75;
        else if (awayPrestige>=75) score+=0.45;
      }
      if (ranked) score+=bothRanked?1.35:0.8;
      var opponentId=away?Number(field(away,"uid"))||0:0;
      var homeId=Number(field(home,"uid"))||0;
      var gameWeek=Number(master.gmlweek)||0,season=Number(master.gmlyear)||1;
      var seed=Math.abs(Math.sin(homeId*12.9898+opponentId*78.233+gameWeek*37.719+season*3.117))*43758.5453;
      var roll=seed-Math.floor(seed);
      score+=(roll-0.5)*0.65;
      // Sparse crowds are rare and require two weak, unranked programs.
      var poorHome=winPct!==null?winPct<=0.25:prestige<=35;
      var poorAway=awayWinPct!==null?awayWinPct<=0.25:awayPrestige<=35;
      var lowInterest=type==="regular"&&!ranked&&opp&&poorHome&&poorAway&&
        ((lowerFbs&&opp.tier===1&&!opp.major&&[8,9,13,15].indexOf(opp.conf)>=0)||
         (!fbs&&opp.tier===info.tier))&&prestige<=55&&awayPrestige<=55;
      if (lowInterest&&roll<0.18) return 1;
      return limit(Math.round(score),min,max);
    } catch(error) {
      console.warn("[RBC27 Crowd] Attendance override unavailable",error);
      return original.apply(this,arguments);
    }
  };
})(typeof window!=="undefined"?window:globalThis);

// RBC27: deterministic, display-only projected score margins for dynasty matchups.
(function installMatchForecast(root) {
  "use strict";
  if (root.RBC27MatchForecast) return;
  var objects=root.JSON_game&&root.JSON_game.GMObjects;
  var prematch=objects&&objects.find(function(o){return o&&o.pName==="obj_prematch";});
  if (!prematch||typeof prematch.DrawGUI!=="function") return;
  var cache=new WeakMap();
  function clamp(n,a,b){return Math.max(a,Math.min(b,n));}
  function field(t,k){try{return root.ds_map_find_value(t,k);}catch(_){return undefined;}}
  function number(t,k,fallback){var v=field(t,k);return v==null||v===""||!Number.isFinite(Number(v))?fallback:Number(v);}
  function valid(t){return t!=null&&t!==-4&&t!==-1&&number(t,"uid",-1)>=0;}
  function profile(inst,other,t) {
    var info=root.rb_college_team_info(inst,other,t);
    var tier=Number(info.tier), conf=Number(info.conf);
    if (tier<1||tier>3) return null;
    // Conference priors follow the game's current division/conference table.
    // Raw 1-10 team strengths avoid double-counting matchup adjustments or difficulty.
    var league=tier===1?0:tier===2?-17:-32;
    if(tier===1) {
      if(info.sec) league+=10;
      else if(conf===5||conf===16) league+=9;
      else if(info.major) league+=7;
      else if(conf===3||conf===12) league+=2;
      else if(conf===8||conf===15||conf===6) league-=1.5;
    } else if(tier===2) {
      if(info.mvfc||info.bigSky) league+=3.5;
      else if(conf===31||conf===35||conf===37) league+=1;
      else if(conf===25||conf===27||conf===30) league-=2;
    } else {
      if([47,48,51,53,54].indexOf(conf)>=0) league+=2;
      else if([40,42,46,56].indexOf(conf)>=0) league-=1.5;
    }
    var off=clamp(number(t,"offense",5),1,10);
    var def=clamp(number(t,"defense",5),1,10);
    var stars=3.0*(0.55*(off-5.5)+0.45*(def-5.5));
    var w=Math.max(0,number(t,"wins",0)), l=Math.max(0,number(t,"losses",0));
    var ties=Math.max(0,number(t,"ties",0)), n=w+l+ties;
    // Four neutral prior games keep September records from swamping team quality.
    var record=13*(w-l)/(n+4);
    return {uid:number(t,"uid",-1),tier:tier,conf:conf,league:league,stars:stars,
      prior:league+stars,record:record,n:n};
  }
  function scheduleAdjustments(inst,other,master,a,h,week) {
    var out=[{games:0,sos:0,form:0},{games:0,sos:0,form:0}];
    if(root.global&&(root.global.gmlexhibition||root.global.rbCollegeExhibition))return out;
    if(!(week>1)||!master||master.gmlschedule==null||master.gmlteamlist==null)return out;
    try {
      var byUid=new Map([[a.uid,a],[h.uid,h]]);
      for(var i=0,n=root.ds_list_size(master.gmlteamlist);i<n;i++){
        var t=root.ds_list_find_value(master.gmlteamlist,i);
        if(!valid(t))continue;
        var p=profile(inst,other,t);
        if(p&&!byUid.has(p.uid))byUid.set(p.uid,p);
      }
      for(var j=0,m=root.ds_list_size(master.gmlschedule);j<m;j++){
        var f=root.ds_list_find_value(master.gmlschedule,j);
        var fw=number(f,"week",-1), as=number(f,"away_score",-1), hs=number(f,"home_score",-1);
        if(fw<1||fw>=week||as<0||hs<0)continue;
        var aid=number(f,"away_team",-1),hid=number(f,"home_team",-1);
        [a,h].forEach(function(p,side){
          if(p.uid!==aid&&p.uid!==hid)return;
          var away=p.uid===aid,opp=byUid.get(away?hid:aid);
          if(!opp||opp.uid===p.uid)return;
          var s=out[side], typical=p.tier===1?3:p.tier===2?-17:-32;
          // Schedule strength uses opponent talent, conference and current record.
          s.sos+=clamp(opp.prior+opp.record*0.55-typical,-24,24);
          // Recent scoring residual is clipped so one blowout cannot dominate.
          var neutral=false;
          if(typeof root.rb_crowd_fixture_is_neutral==="function") {
            try{neutral=!!root.rb_crowd_fixture_is_neutral(inst,other,f);}catch(_){}
          }
          var expected=p.prior-opp.prior+(neutral?0:away?-3:3);
          var observed=away?as-hs:hs-as;
          s.form+=clamp(observed-expected,-24,24);
          s.games++;
        });
      }
    }catch(_){return [{games:0,sos:0,form:0},{games:0,sos:0,form:0}];}
    return out;
  }
  function power(p,s){
    return p.prior+p.record+clamp(0.32*s.sos/(s.games+3),-6,6)+
      clamp(0.20*s.form/(s.games+4),-4.5,4.5);
  }
  function projection(inst,other,master,away,home) {
    if(!valid(away)||!valid(home))return null;
    var a=profile(inst,other,away),h=profile(inst,other,home);
    if(!a||!h||a.uid===h.uid)return null;
    var week=Number(master.gmlweek)||1, neutral=false;
    if(typeof root.rb_crowd_match_context==="function"){
      try{var ctx=root.rb_crowd_match_context(inst,other,master,home,away);neutral=!!(ctx&&ctx.neutral);}catch(_){}
    }
    var names=[String(field(away,"name")||"").toLowerCase().trim(),String(field(home,"name")||"").toLowerCase().trim()];
    if((names.indexOf("florida")>=0&&names.indexOf("georgia")>=0)||
       (names.indexOf("texas")>=0&&names.indexOf("oklahoma")>=0))neutral=true;
    var s=scheduleAdjustments(inst,other,master,a,h,week);
    var ap=power(a,s[0]),hp=power(h,s[1]),hfa=neutral?0:3;
    var raw=clamp(hp-ap+hfa,-70,70);
    var margin=Math.sign(raw)*Math.round(Math.abs(raw)*2)/2;
    return {away:margin===0?0:margin,home:margin===0?0:-margin,
      awayPower:ap,homePower:hp,homeAdvantage:hfa,awayScheduleGames:s[0].games,homeScheduleGames:s[1].games};
  }
  function format(n){return n===0?"EVEN":(n>0?"+":"-")+Math.abs(n).toFixed(1);}
  var nativeDraw=prematch.DrawGUI;
  var warned=false;
  prematch.DrawGUI=function(inst,other){
    var records=inst&&inst.gmlrecord, old0,old1,changed=false;
    if(root.global&&(root.global.gmlexhibition||root.global.rbCollegeExhibition)&&Array.isArray(records)){
      old0=records[0];old1=records[1];records[0]="";records[1]="";
      try{return nativeDraw.apply(this,arguments);}finally{records[0]=old0;records[1]=old1;}
    }
    try{
      if(Array.isArray(records)&&typeof records[0]==="string"&&typeof records[1]==="string"&&
          root.gml_Script_s_is_co_mode(inst,other)&&valid(inst.gmlteam0)&&valid(inst.gmlteam1)){
        var master=root.yyInst(inst,other,root.YYASSET_REF(0x00000062));
        if(master){
          var a=inst.gmlteam0,h=inst.gmlteam1;
          var stamp=[master.gmlyear,master.gmlweek,master.gmlschedule,records[0],records[1],
            number(a,"uid",-1),number(h,"uid",-1),number(a,"offense",5),number(a,"defense",5),
            number(h,"offense",5),number(h,"defense",5),number(a,"conference",-1),number(h,"conference",-1)].join("|");
          var saved=cache.get(inst);
          if(!saved||saved.master!==master||saved.stamp!==stamp){
            saved={master:master,stamp:stamp,result:projection(inst,other,master,a,h)};
            cache.set(inst,saved);
          }
          if(saved.result){
            old0=records[0];old1=records[1];changed=true;
            records[0]=old0+"   "+format(saved.result.away);
            records[1]=old1+"   "+format(saved.result.home);
          }
        }
      }
    }catch(e){
      if(!warned){warned=true;console.warn("[RBC27 forecast] Keeping native record labels",e);}
    }
    try{return nativeDraw.apply(this,arguments);}
    finally{if(changed){records[0]=old0;records[1]=old1;}}
  };
  // Read-only diagnostic for developer testing. No effect on game simulation.
  root.RBC27MatchForecast={preview:projection,format:format};
})(typeof window!=="undefined"?window:globalThis);
