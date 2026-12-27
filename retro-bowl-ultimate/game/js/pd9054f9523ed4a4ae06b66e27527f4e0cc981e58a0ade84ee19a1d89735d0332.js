/* RBC27 team and conference selection — NATIVE GameMaker button rendering.
 *
 * This deliberately replaces the earlier browser <canvas> overlay.
 * It works with the stock obj_button and obj_button_9s DrawGUI events.
 * Their native sprites have THREE frames: frame 1 contains the button
 * border/shadow, frame 2 is the interior color MASK. Temporarily setting
 * gmlcolour makes the native fill mask cover the ENTIRE original blue area
 * while preserving the native white outline, pressed state and hitbox.
 *
 * Logos are GameMaker sprites drawn INSIDE that original frame, not DOM
 * artwork floating above it. Text uses the game's own small-flex font.
 * The engine's click/hover/keyboard/gamepad logic remains unmodified.
 */
(function (root) {
  "use strict";
  if (!root || root.__rbc27NativeTeamButtons) return;
  root.__rbc27NativeTeamButtons = true;

  var LOOKUP = "html5game/v2/lookup.csv";
  var LOGOS = "html5game/logos/";
  var teams = new Map(), images = new Map();
  var nav = root.navigator || {}, ua = nav.userAgent || "";
  var mobile = /Android|iPhone|iPad|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && nav.maxTouchPoints > 1);
  // Keep a full 64-team bracket plus an extra page of team cards on mobile.
  var ready = false, warnings = 0, MAX_SPRITES = mobile ? 80 : 450, MAX_WARNINGS = 6;
  var logoEvictions = 0, releasedTextureRefs = 0;
  var drawn = 0, lastDrawn = null;
  var textMetrics = new Map();
  var OUTLINE_OFFSETS = [[-0.6,0],[0.6,0],[0,-0.6],[0,0.6]];
  var WHITE = 0xFFFFFF;
  var MAX_COLOR_DISTANCE = 100;

  function warn(label, error) {
    if (warnings++ < MAX_WARNINGS)
      console.warn("[RBC27 native team buttons] " + label, error || "");
  }
  function hexColor(value, fallback) {
    var hex = String(value || "").trim().replace(/^[$#]/, "");
    return /^[0-9a-f]{6}$/i.test(hex) ? "#" + hex.toUpperCase() : fallback;
  }
  function gmlColor(color) {
    var h = color.slice(1);
    // GameMaker draw color is integer $BBGGRR.
    return parseInt(h.slice(4,6) + h.slice(2,4) + h.slice(0,2), 16);
  }
  function greyedOutColor(primary) {
    // Preserve each school's brightness but remove its hue/saturation.
    // Neutral grey keeps unavailable job offers clearly distinct from the
    // vibrant clickable team buttons while retaining readable white names.
    var rgb = primary.slice(1);
    var red = parseInt(rgb.slice(0, 2), 16);
    var green = parseInt(rgb.slice(2, 4), 16);
    var blue = parseInt(rgb.slice(4, 6), 16);
    var luminance = 0.299 * red + 0.587 * green + 0.114 * blue;
    var shade = Math.max(72, Math.min(140, Math.round(luminance)));
    return shade | (shade << 8) | (shade << 16);
  }
  function colorForOutline(primary, secondary) {
    var h = secondary.slice(1);
    var delta = Math.hypot(
      255 - parseInt(h.slice(0,2), 16),
      255 - parseInt(h.slice(2,4), 16),
      255 - parseInt(h.slice(4,6), 16)
    );
    return delta <= MAX_COLOR_DISTANCE ? primary : secondary;
  }
  // Native selectors use conference UIDs. The online picker numbers its own
  // groups, so index those by division and display name instead.
  var conferenceIds = new Map(), conferenceNames = new Map();
  function conferenceName(tier, label) {
    return tier + ":" + String(label || "").toLowerCase()
      .replace(/\s+(conference|football league)$/, "").replace(/[^a-z0-9]/g, "");
  }
  function indexConferences(db) {
    var rows = db.conferences, indexed = new Map();
    Object.keys(rows).forEach(function (key) {
      var row = rows[key], tier = ["", "FBS", "FCS", "D2", "D3"].indexOf(row.division);
      var primary = hexColor(row.primary), secondary = hexColor(row.secondary, "#FFFFFF");
      if (tier < 1 || !primary || row.logo !== key + ".png" || !/^(FBS|FCS|D2|D3)_[A-Z0-9]+$/.test(key)) return;
      var info = {
        uid: "conference:" + key, conference: true, tier: tier, logo: "conferences/" + row.logo,
        name: row.name, code: row.code, primary: primary, background: gmlColor(primary),
        disabledBackground: greyedOutColor(primary),
        outline: gmlColor(colorForOutline(primary, secondary))
      };
      indexed.set(key, info);
    });
    // Keep the button's original caption and click target when a league
    // rebrands (e.g. Big South–OVC now uses the Ohio Valley mark).
    function current(key) { return indexed.get(rows[key]?.currentKey || key); }
    Object.keys(db.byUid).forEach(function (id) {
      var info = current(db.byUid[id]);
      if (info) conferenceIds.set(Number(id), info);
    });
    indexed.forEach(function (info, key) {
      var row = rows[key];
      var labels = [row.code, row.name].concat(row.aliases || []);
      if (row.code === "SCON") labels.push("SoCon");
      labels.forEach(function (label) {
        conferenceNames.set(conferenceName(info.tier, label), current(key));
      });
    });
  }
  var conferenceReady = fetch("html5game/v2/conference-colors.json")
    .then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    }).then(indexConferences).catch(function (error) {
      warn("Conference artwork unavailable, keeping native labels", error);
    });
  function matchConference(inst, other) {
    if (!inst || !inst.visible || inst.gmlconference == null || !inst.gmltext ||
        root.RBC27HighSchoolDynasty?.live() || inst.rbHSFitLabel) return null;
    var ref = inst.gmlconference;
    var uid = typeof ref === "number" ? ref : ref.gmluid;
    if (uid == null) {
      try { uid = root.yyInst(inst, other, ref).gmluid; } catch (_) { return null; }
    }
    return conferenceIds.get(Number(uid));
  }
  function cells(line, delimiter) {
    if (delimiter === "\t") return line.split("\t");
    var items = [], value = "", quoted = false;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (c === '"') {
        if (quoted && line[i + 1] === '"') { value += '"'; i++; }
        else quoted = !quoted;
      } else if (c === "," && !quoted) { items.push(value); value = ""; }
      else value += c;
    }
    items.push(value);
    return items;
  }
  function parseLookup(input) {
    var lines = String(input).replace(/^\uFEFF/, "").split(/\r?\n/);
    var delimiter = lines[0].includes("\t") ? "\t" : ",";
    var cols = cells(lines.shift(), delimiter).map(function (s) {
      return s.trim().toLowerCase();
    });
    var index = {};
    ["uid","name","logo","color","color2"].forEach(function (key) {
      index[key] = cols.indexOf(key);
      if (index[key] < 0) throw new Error("lookup.csv missing " + key);
    });
    lines.forEach(function (line) {
      if (!line.trim()) return;
      var row = cells(line, delimiter), uid = Number(row[index.uid]);
      if (!Number.isInteger(uid) || uid < 0) return;
      var primary = hexColor(row[index.color], "#305579");
      var secondary = hexColor(row[index.color2], "#14263E");
      teams.set(uid, {
        uid: uid, name: String(row[index.name] || "").trim(),
        title: String(row[index.name] || "").trim().toUpperCase(),
        logo: String(row[index.logo] || "").trim(),
        primary: primary,
        background: gmlColor(primary),
        disabledBackground: greyedOutColor(primary),
        outline: gmlColor(colorForOutline(primary, secondary))
      });
    });
    ready = true;
    console.info("[RBC27 native team buttons] lookup.csv loaded:", teams.size);
  }
  // Startup needs only the team metadata: the native buttons and prematch
  // screen request their own visible art. Desktop warms the rest afterwards,
  // a few at a time, so the game never waits on hundreds of downloads.
  var resolveLogoPreload;
  root.RBC27LogoPreload = new Promise(function (resolve) {
    resolveLogoPreload = resolve;
  });
  function preloadAllLogos() {
    resolveLogoPreload();
    if (mobile) return;
    var paths = Array.from(new Set(Array.from(teams.values())
      .map(function (team) { return team.logo; })
      .filter(function (name) {
        return /^(?:d2\/)?[A-Za-z0-9._ &\x27()-]+\.(?:png|webp)$/i.test(name) &&
          !name.includes("..");
      })));
    var next = 0, finished = 0, active = 0;
    var limit = 3;
    if (!paths.length) return;
    function pump() {
      while (active < limit && next < paths.length) {
        var name = paths[next++];
        active++;
        (function (filename) {
          var img = new Image();
          var done = false;
          function finish() {
            if (done) return;
            done = true;
            img.onload = img.onerror = null;
            active--;
            finished++;
            if (finished === paths.length) {
              console.info("[RBC27 logos] Preloaded", finished, "logos");
            } else pump();
          }
          img.onload = function () {
            if (typeof img.decode === "function")
              img.decode().then(finish, finish);
            else finish();
          };
          img.onerror = finish;
          img.src = LOGOS + filename.split("/").map(encodeURIComponent).join("/");
        })(name);
      }
    }
    (function afterStartup() {
      if (root.document.getElementById("rbu-boot")) return void root.setTimeout(afterStartup, 1000);
      root.setTimeout(pump, 4000);
    })();
  }
  fetch(LOOKUP).then(function (response) {
    if (!response.ok) throw new Error(LOOKUP + " HTTP " + response.status);
    return response.text();
  }).then(function (data) { parseLookup(data); preloadAllLogos(); }).catch(function (error) {
    resolveLogoPreload();
    warn("lookup.csv unavailable: native buttons remain unchanged", error);
  });

  function mapField(row, key) {
    if (row == null || typeof root.ds_map_find_value !== "function") return null;
    try {
      if (typeof root.ds_exists === "function" && !root.ds_exists(row, 1))
        return null;
      return root.ds_map_find_value(row, key);
    } catch (_) { return null; }
  }
  function teamId(row) {
    var value = row && typeof row === "object"
      ? (row.uid != null ? row.uid : row.gmluid) : null;
    if (value == null) value = mapField(row, "uid");
    var n = Number(value);
    return Number.isInteger(n) ? n : -1;
  }
  function sortName(row) {
    var team = teams.get(teamId(row));
    if (team && team.name) return team.name;
    var native = row && typeof row === "object"
      ? (row.name || row.gmlname) : "";
    return String(native || mapField(row, "name") || "").trim();
  }
  // Important: do not reorder the array returned by s_get_team_list.
  // GameMaker's other team-selection handlers depend on its native order;
  // changing it here can show a school while choosing a different UID.
  // Job-offer alphabetical ordering is performed on separate display rows.

  function schoolInfo(uid){
    var hs=root.RBC27HighSchoolDynasty;
    if(!hs?.live())return null;
    var t=hs.team(Number(uid));if(!t)return null;
    var p=hexColor(t.primary,"#305579"),s=hexColor(t.secondary,"#FFFFFF");
    return {uid:t.source,name:t.name,title:String(t.name).toUpperCase(),school:t,
      primary:p,background:gmlColor(p),disabledBackground:greyedOutColor(p),outline:gmlColor(colorForOutline(p,s))};
  }
  function matchTeam(inst) {
    if (!ready || !inst || !inst.visible) return null;
    var team = root.RBC27HighSchoolDynasty?.live() ? schoolInfo(inst.gmluid) : teams.get(Number(inst.gmluid));
    if (!team || !team.name) return null;
    // Conference tabs can reuse team UIDs, so confirm the native label.
    var label = String(inst.gmltext == null ? "" : inst.gmltext)
      .replace(/[#\r\n]/g, " ").replace(/\s+/g, " ")
      .trim().toLowerCase();
    // Exhibition's rb_exh_fit_team_card_name deliberately shortens long
    // school names to "MISSISSIPPI..." / "SOUTH CAROL..." and appends a
    // newline for the native ratings row. Match those partial labels by UID
    // and prefix so they still get the SAME team-colored native button art.
    // Do not accept abbreviated names outside exhibition: conference tabs
    // can share team UIDs and must never receive school button styling.
    var fullName = team.name.toLowerCase();
    var normalMatch = !!label && label.indexOf(fullName) >= 0;
    var exhibition = !!(root.global &&
      (root.global.gmlexhibition || root.global.rbCollegeExhibition));
    var truncatedMatch = exhibition && label.endsWith("...") &&
      label.length >= 7 && fullName.startsWith(label.slice(0, -3).trimEnd());
    // D2 schools often have long names shortened by the native 100px
    // button label fitter. A verified D2 UID uniquely identifies a team,
    // even when its visible label contains only a truncated nickname.
    // Conference buttons are matched separately before this path.
    var d2Team = !team.school && team.uid >= 299 && Number.isInteger(Number(inst.gmluid));
    if (!normalMatch && !truncatedMatch && !d2Team) return null;
    var w = Number(inst.sprite_width), h = Number(inst.sprite_height);
    if (!Number.isFinite(w) || !Number.isFinite(h) ||
        w < 28 || w > 360 || h < 16 || h > 120) return null;
    return team;
  }
  // A deleted dynamic GameMaker sprite can leave its decoded Image in the
  // runner's texture table (_F4). Clear only frames still owned by that sprite,
  // after native sprite_delete has released the GPU resource.
  function releaseLogoSprite(id) {
    var owned = [];
    try {
      if (typeof _D5 !== "undefined" && _D5 &&
          typeof _D5._E5 === "function" &&
          typeof _F4 !== "undefined" && Array.isArray(_F4)) {
        var sprite = _D5._E5(id);
        if (sprite && Array.isArray(sprite._C4))
          for (var i = 0; i < sprite._C4.length; i++) {
            var frame = sprite._C4[i];
            if (frame && Number.isInteger(frame.tp) && frame.tp >= 0 &&
                _F4[frame.tp] === frame.texture)
              owned.push({index:frame.tp,image:frame.texture});
          }
      }
    } catch (_) { owned = []; }
    var removed = false;
    try {
      if (typeof root.sprite_delete === "function" &&
          (typeof root.sprite_exists !== "function" || root.sprite_exists(id))) {
        root.sprite_delete(id);
        removed = true;
      }
    } catch (error) { warn("Could not release evicted logo", error); }
    if (removed && typeof _F4 !== "undefined")
      for (var j = 0; j < owned.length; j++)
        if (_F4[owned[j].index] === owned[j].image) {
          _F4[owned[j].index] = null;
          releasedTextureRefs++;
        }
  }
  function trimLogos(limit) {
    while (images.size > limit) {
      var earliest = images.keys().next().value;
      var removed = images.get(earliest);
      images.delete(earliest);
      if (removed && removed.sprite >= 0) {
        logoEvictions++;
        releaseLogoSprite(removed.sprite);
      }
    }
  }
  // Menu and prematch sprites are no longer used once the match starts.
  // The live scoreboard owns its own images. Never retain a controller or
  // evict newly requested art on subsequent steps of the same game.
  if (mobile && root.RBC27?.modifiers) {
    var trimmedMatches = new WeakSet();
    root.RBC27.modifiers("match.step").add("dynasty/team-button-overlay", function (_, controller) {
      if (!controller || trimmedMatches.has(controller)) return;
      trimmedMatches.add(controller);
      trimLogos(0);
      textMetrics.clear();
    });
  }
  // Convert original logo assets to sprite resources managed by the native
  // GameMaker renderer. No browser/DOM canvas is layered over the game.
  function logoSprite(info) {
    // The logo directory has filenames such as Texas A&M.png and
    // Kennesaw_State_Owls_logo.svg.webp. Keep paths confined to
    // logos/, logos/d2/ or the validated conference folder.
    var url=info.pro ? root.RBC27FranchiseMatch?.logoUrl(info.uid) : info.school ? root.RBC27HighSchoolFields?.menuLogoUrl(info.school) : null;
    if((info.school || info.pro) && !url)return null;
    if (!info.school && !info.pro && (!info.logo || !/^(?:(?:d2|conferences)\/)?[A-Za-z0-9._ &\x27()-]+\.(?:png|webp)$/i.test(info.logo) || info.logo.includes(".."))) return null;
    var cacheKey=info.pro ? "pro:"+info.uid : info.school ? "hs:"+JSON.stringify([info.school.source,info.school.name,info.school.primary,info.school.secondary]) : info.logo;
    var rec = images.get(cacheKey);
    if (!rec) {
      if (typeof root.sprite_add !== "function") return null;
      // Register requested logos immediately; do not delay menu rendering with a per-frame quota.
      rec = { sprite: -1, filename: info.logo, startedAt: Date.now() };
      try {
        rec.sprite = root.sprite_add(url || LOGOS + info.logo.split("/").map(encodeURIComponent).join("/"),
          1, false, false, 0, 0);
      } catch (error) {
        warn("GameMaker could not register logo " + info.logo, error);
      }
      images.set(cacheKey, rec);
      // Bound sprite memory across conference navigation.
      trimLogos(MAX_SPRITES);
    } else {
      images.delete(cacheKey);
      images.set(cacheKey, rec);
    }
    if (rec.sprite < 0) {
      // Native registration can fail before the renderer is fully ready.
      // Retry failed registrations, not successful in-flight downloads.
      if (Date.now() - rec.startedAt > 5000) images.delete(cacheKey);
      return null;
    }
    if (typeof root.sprite_get_width !== "function" ||
        typeof root.sprite_get_height !== "function") return null;
    var width = Number(root.sprite_get_width(rec.sprite));
    var height = Number(root.sprite_get_height(rec.sprite));
    if (!(width > 0 && height > 0)) {
      // If a dynamic sprite stays unresolved after a real network failure,
      // release it and permit a fresh request on the next draw.
      if (Date.now() - rec.startedAt > 90000) {
        images.delete(cacheKey);
        releaseLogoSprite(rec.sprite);
      }
      return null;
    }
    return { sprite: rec.sprite, width: width, height: height };
  }
  function saveDrawState() {
    return {
      font: typeof root.draw_get_font === "function" ? root.draw_get_font() : null,
      color: root.draw_get_color(),
      halign: root.draw_get_halign(),
      valign: root.draw_get_valign(),
      alpha: typeof root.draw_get_alpha === "function" ? root.draw_get_alpha() : null
    };
  }
  function restoreDrawState(state) {
    if (state.font != null) root.draw_set_font(state.font);
    root.draw_set_color(state.color);
    root.draw_set_halign(state.halign);
    root.draw_set_valign(state.valign);
    if (state.alpha != null && typeof root.draw_set_alpha === "function")
      root.draw_set_alpha(state.alpha);
  }
  function drawIdentity(inst, other, team) {
    var g = root.global || {};
    var w = Number(inst.sprite_width), h = Number(inst.sprite_height);
    // Match *exactly* the position the original GameMaker button uses when
    // pressed. This also handles controller navigation, unlike pointer hooks.
    var pressed = !!(inst.gmlclicked &&
      (inst.gmlhover || g.gmlgamepad));
    var dx = pressed ? -2 : 0, dy = pressed ? 2 : 0;
    var x = Number(inst.x) + dx, y = Number(inst.y) + dy;
    // Only school tiles need space at the bottom for the star ratings.
    var isExhibition = !team.conference && !!(g.gmlexhibition || g.rbCollegeExhibition);
    var titleH = isExhibition ? Math.min(h * 0.72, h - 9) : h;
    var centerX = x + w / 2, centerY = y + titleH / 2;
    var state = saveDrawState();
    try {
      var logo = logoSprite(team);
      var badge = 0;
      if (logo && typeof root.draw_sprite_ext === "function") {
        // Sprite is bounded within native colored fill (sprite subimage 2);
        // it cannot cover the existing nine-slice white outline.
        var roomW = Math.max(12, w - 12), roomH = Math.max(8, titleH - 8);
        // Conference abbreviations often repeat the mark itself. Give each
        // its own space, with a light backing for same-color lettering.
        var logoX = centerX;
        if (team.conference) {
          badge = Math.min(w * 0.35, h);
          logoX = x + badge / 2 + 2;
          centerX += badge / 2;
          root.draw_set_color(WHITE);
          root.draw_rectangle(x + 3, y + 2, x + badge, y + h - 4, false);
        }
        var scale = Math.min((badge ? badge - 6 : roomW * 0.58) / logo.width,
          (badge ? roomH : roomH * 0.96) / logo.height);
        var drawW = logo.width * scale, drawH = logo.height * scale;
        root.draw_sprite_ext(inst, logo.sprite, 0,
          logoX - drawW / 2, centerY - drawH / 2,
          scale, scale, 0, WHITE, inst.gmlactive === false ? 0.35 : badge ? 1 : 0.70);
      }
      // Same font and HD scaling factor used by the native text renderer.
      var font = g.gmlfnt_small_flex;
      if (font != null) root.draw_set_font(font);
      root.draw_set_halign(1);
      root.draw_set_valign(1);
      // Conference captions can also contain a second line of job offers.
      var title = team.conference ? String(inst.gmltext).toUpperCase() : team.title;
      var base = g.gmlhd_fonts ? 0.25 : 1;
      // Text measurement is expensive in GameMaker/WebGL; font and name
      // are stable across frames, so measure each label just once.
      var metric = textMetrics.get(team.uid);
      if (!metric || metric.title !== title || metric.font !== font || metric.base !== base) {
        metric = {
          title: title, font: font, base: base,
          width: typeof root.string_width === "function"
            ? Number(root.string_width(title)) * base : title.length * 8,
          height: typeof root.string_height === "function"
            ? Number(root.string_height(title)) * base : 10
        };
        textMetrics.set(team.uid, metric);
      }
      var naturalW = metric.width, naturalH = metric.height;
      var fit = Math.min(1,
        (w - 12 - badge) / Math.max(1, naturalW),
        (titleH - 7) / Math.max(1, naturalH));
      // Exhibition team labels can be longer than the stock game's
      // abbreviated names. Scale the *full* lookup.csv name to fit, rather
      // than preserving the old 50% minimum that can overflow a button.
      var scaleFont = base * (isExhibition ? Math.max(0.05, fit) :
        Math.max(0.5, fit));
      var nameY = centerY;
      var opacity = inst.gmlactive === false ? 0.65 : 1;
      if (typeof root.draw_set_alpha === "function")
        root.draw_set_alpha(opacity);
      if (typeof root.draw_text_transformed !== "function") return;
      root.draw_set_color(team.outline);
      // Thin pixel outline (team color2, unless near white).
      for (var edge = 0; edge < OUTLINE_OFFSETS.length; edge++) {
        var p = OUTLINE_OFFSETS[edge];
        root.draw_text_transformed(centerX + p[0], nameY + p[1],
          title, scaleFont, scaleFont, 0);
      }
      root.draw_set_color(WHITE);
      root.draw_text_transformed(centerX, nameY,
        title, scaleFont, scaleFont, 0);
      drawn++;
      lastDrawn = {
        uid: team.uid, w: w, h: h, pressed: pressed, primary: team.primary,
        position: [x, y], logoLoaded: !!logo, mode: team.conference ? "conference" : isExhibition ? "exhibition" : "job offers"
      };
    } finally {
      restoreDrawState(state);
    }
  }

  function patchNativeDraw(objectName, event, symbol) {
    var objs = root.JSON_game && root.JSON_game.GMObjects;
    if (!Array.isArray(objs)) return;
    var obj = objs.find(function (o) { return o && o.pName === objectName; });
    if (!obj || typeof obj[event] !== "function") return;
    var original = obj[event];
    var patched = function (inst, other) {
      var info = matchConference(inst, other) || matchTeam(inst);
      if (!info) return original.apply(this, arguments);
      if (!root.draw_text_transformed || !root.draw_set_color ||
          !root.draw_get_color || !root.draw_get_halign ||
          !root.draw_get_valign) return original.apply(this, arguments);
      var oldText = inst.gmltext, oldColor = inst.gmlcolour;
      var g = root.global || {};
      var unavailableJob = !g.gmlexhibition && !g.rbCollegeExhibition &&
        (inst.gmlactive === false || inst.gmlactive === 0);
      var result;
      try {
        inst.gmlcolour = unavailableJob ? info.disabledBackground : info.background;
        // The native renderer draws the frame and sprite-2 interior tint.
        // Hide just the old label, keeping the entire native draw operation.
        inst.gmltext = "";
        result = original.apply(this, arguments);
      } finally {
        inst.gmltext = oldText;
        inst.gmlcolour = oldColor;
      }
      if (unavailableJob && typeof root.draw_sprite_ext === "function") {
        // Native *disabled* buttons draw only sprite frame 1 (the grey
        // outline/shadow), not frame 2 (the colored interior). Draw that
        // original fill mask ourselves in neutral grey at the EXACT disabled
        // frame position so the entire button interior stays greyed out.
        // Do not alter active/clickable state or the existing white border.
        try {
          var scaleX = objectName === "obj_button_9s"
            ? Number(inst.image_xscale) || 1 : 1;
          var scaleY = objectName === "obj_button_9s"
            ? Number(inst.image_yscale) || 1 : 1;
          root.draw_sprite_ext(inst, inst.sprite_index, 2,
            Number(inst.x) + 2, Number(inst.y) - 2,
            scaleX, scaleY, 0, info.disabledBackground, 1);
        } catch (error) {
          warn("Could not tint unavailable school interior", error);
        }
      }
      try { drawIdentity(inst, other, info); }
      catch (error) {
        warn("Custom native drawing failed; showing original team label", error);
        // The button is still completely native; restore a visible title.
        try {
          var old = root.draw_get_color();
          var g = root.global || {};
          if (g.gmlfnt_small_flex != null) root.draw_set_font(g.gmlfnt_small_flex);
          root.draw_set_halign(1);
          root.draw_set_color(WHITE);
          if (typeof root.gml_Script_draw_hd_text === "function") {
            root.gml_Script_draw_hd_text(inst, other,
              Number(inst.x) + Number(inst.sprite_width) / 2,
              Number(inst.y) + Number(inst.sprite_height) / 2,
              info.name.toUpperCase());
          }
          root.draw_set_color(old);
        } catch (_) {}
      }
      return result;
    };
    obj[event] = patched;
    if (typeof root[symbol] === "function") root[symbol] = patched;
  }

  patchNativeDraw("obj_button", "DrawGUI",
    "gml_Object_obj_button_Draw_64");
  patchNativeDraw("obj_button_9s", "DrawGUI",
    "gml_Object_obj_button_9s_Draw_64");
  // Difficulty names use the same native button renderers. Keep the complete
  // All-American label inside the existing frame without resizing its hitbox.
  // Width and draw scale must both use the HD-aware GameMaker helpers.
  function installDifficultyLabelFit(symbol, extended) {
    var original = root[symbol];
    if (typeof original !== "function") return;
    var fitted = function (inst, other, x, y, label, eraseOrSpacing, wrapWidth) {
      var text = String(label).toUpperCase();
      if (inst && text === "ALL-AMERICAN" &&
          String(inst.gmltext).toUpperCase() === text &&
          typeof root.gml_Script_string_hd_width === "function" &&
          typeof root.gml_Script_draw_hd_text_transformed === "function") {
        var buttonWidth = Number(inst.sprite_width);
        var center = Number(inst.x) + buttonWidth / 2;
        // Only adjust centered button labels, not records or other text.
        if (buttonWidth > 8 && Math.abs(Number(x) - center) <= 4 &&
            (extended || !eraseOrSpacing)) {
          var available = buttonWidth - 8;
          if (extended && Number(wrapWidth) > 0)
            available = Math.min(available, Number(wrapWidth));
          var width = Number(root.gml_Script_string_hd_width(inst, other, label));
          if (width > available) {
            var scale = available / width;
            return root.gml_Script_draw_hd_text_transformed(
              inst, other, x, y, label, scale, scale, 0);
          }
        }
      }
      return original.apply(this, arguments);
    };
    root[symbol] = fitted;
    root.RBC27?.layer?.(symbol, "dynasty/team-button-overlay", original);
    var scripts = root.JSON_game && root.JSON_game.Scripts;
    if (Array.isArray(scripts)) {
      var index = scripts.indexOf(original);
      if (index >= 0) scripts[index] = fitted;
    }
  }
  installDifficultyLabelFit("gml_Script_draw_hd_text", false);
  installDifficultyLabelFit("gml_Script_draw_hd_text_ext", true);

  // Native team ratings are already handled in its DrawGUIEnd event, but the
  // requested design has ratings only in Exhibition, not on Job Offers.
  var objs = root.JSON_game && root.JSON_game.GMObjects;
  if (Array.isArray(objs)) {
    var teamObj = objs.find(function (o) {
      return o && o.pName === "obj_button_team";
    });
    if (teamObj && typeof teamObj.DrawGUIEnd === "function") {
      var nativeRatings = teamObj.DrawGUIEnd;
      teamObj.DrawGUIEnd = function (inst, other) {
        var g = root.global || {};
        if (!(g.gmlexhibition || g.rbCollegeExhibition)) {
          if (matchTeam(inst)) return;
          return nativeRatings.apply(this, arguments);
        }
        // Native DrawGUIEnd reads the button fields, not team-map fields.
        var service = root.RBC27CommunityRosters;
        if ((g.rbCollegeExhibition || g.gmlexhibition) && service &&
            typeof service.updateExhibitionCard === "function")
          service.updateExhibitionCard(inst, other);
        return nativeRatings.apply(this, arguments);
      };
      if (typeof root.gml_Object_obj_button_team_Draw_75 === "function")
        root.gml_Object_obj_button_team_Draw_75 = teamObj.DrawGUIEnd;
    }
  }

  root.RBC27TeamCards = {
    conferenceReady: conferenceReady,
    conferenceCode: function (uid) {
      return conferenceIds.get(Number(uid))?.code || null;
    },
    conferenceLogoPath: function (uid) {
      return conferenceIds.get(Number(uid))?.logo || null;
    },
    conferenceCard: function (tier, code, name) {
      return conferenceNames.get(conferenceName(tier, code)) ||
        conferenceNames.get(conferenceName(tier, name)) || null;
    },
    conferenceLogoForUid: function (uid) {
      var info = conferenceIds.get(Number(uid));
      return info ? logoSprite(info) : null;
    },
    // Share the bounded native sprite cache with the D2
    // postseason bracket instead of loading a second copy of each logo.
    logoForUid: function(uid) {
      var pro=root.RBC27FranchiseMatch?.teamInfo(uid);
      if(pro)return logoSprite({pro:true,uid:pro.uid,logo:pro.assetStem+".png"});
      if(root.RBC27HighSchoolDynasty?.live()){
        var school=schoolInfo(uid);return school?logoSprite(school):null;
      }
      var info = teams.get(Number(uid));
      return ready && info ? logoSprite(info) : null;
    },
    // The same logo file as a URL for HTML screens (recruiting card), or
    // null before lookup.csv loads or for a school without a logo.
    logoUrl: function(uid) {
      if(root.RBC27FranchiseMatch?.teamInfo(uid))return root.RBC27FranchiseMatch.logoUrl(uid);
      if(root.RBC27HighSchoolDynasty?.live()){
        var school=schoolInfo(uid);return school?root.RBC27HighSchoolFields?.menuLogoUrl(school.school):null;
      }
      var info = ready ? teams.get(Number(uid)) : null;
      if (!info || !/^(?:d2\/)?[A-Za-z0-9._ &\x27()-]+\.(?:png|webp)$/i.test(info.logo || "") || info.logo.includes("..")) return null;
      return LOGOS + info.logo.split("/").map(encodeURIComponent).join("/");
    },
    inspect: function () {
      return {
        renderer: "native GameMaker DrawGUI",
        lookupLoaded: ready, teams: teams.size,
        registeredLogos: images.size, logoEvictions: logoEvictions,
        releasedTextureRefs: releasedTextureRefs, mobileBudget: mobile,
        drawn: drawn, lastButton: lastDrawn,
        browserOverlay: false
      };
    }
  };
  console.info("[RBC27 native team buttons] Native sprite-fill renderer installed.");
})(typeof window !== "undefined" ? window : null);
