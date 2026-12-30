/*
 * RBC27 home screen.
 *
 * An HTML overlay shown on top of the game canvas at launch, and again from
 * Options > MAIN MENU. Four tabs along the top, like a console game's menu:
 *
 *   HOME     the save in play (CONTINUE DYNASTY / CONTINUE CAREER: school,
 *            rank, record, next game) plus a tile for each other mode
 *   PLAY     every mode: DYNASTY and CAREER (franchise), EXHIBITION and
 *            MASCOT MASHUP (quick play). Ultimate combines Dynasty and
 *            Franchise into Coach Mode.
 *   ONLINE   Head 2 Head steps (window.RBC27Online.open(go)) and your online
 *            name/record (RBC27Online.summary()), plus ACCOUNT for sign-in
 *            and guest record transfers. Every H2H screen returns here.
 *   EXTRAS   HOW TO PLAY (window.RBC27HowTo, when that screen exists),
 *            TROPHY ROOM (window.RBC27TrophyScreen while the trophyRoom toggle
 *            is on, coming soon otherwise), SAVES & BACKUPS, CREDITS, DISCORD
 *
 * Modes: DYNASTY reveals the dynasty the game loaded behind the overlay,
 * The two player-mode tiles and backup tab are inert while the mode is closed.
 * EXHIBITION starts the native college exhibition (rb_college_exh_begin),
 * MASCOT MASHUP is locked until TFM's sprites are in.
 *
 * The game keeps booting underneath, exactly as before: s_startup loads the
 * active save slot and goes to rm_home (or rm_details for a brand-new
 * dynasty). The overlay only decides what the player sees first, so no save
 * or room logic changes here. HOME only READS the save (team map, schedule).
 *
 * Save slots: SLOT n > SWITCH on the HOME tile and SAVES & BACKUPS open the
 * slot picker (dynasty/coach 1-5 and career 6-10, each displayed as 1-5).
 *
 * Colours: the screen takes your school's menu colour (dynasty/team-menus.js,
 * player setting TEAM COLORS) once a save with a school is loaded; purple
 * otherwise. Buttons and frames use html5game/mod/menus/ui-kit.js.
 *
 * Off switch: add ?home=0 to the URL to skip the overlay entirely.
 */
(function () {
  "use strict";
  if (window.RBC27Home) return;
  try {
    if (new URLSearchParams(location.search).get("home") === "0") return;
  } catch (_) {}

  // GameMaker room indices (JSON_game.RoomOrder is 0..56, in file order).
  const RM_MASTER = 0, RM_DETAILS = 2, RM_HOME = 14;
  const MASTER_OBJ = 0x62; // obj_master
  const preview = window.RBC27Ultimate;
  const branded = preview?.enabled("brand"), ultimateModes = preview?.enabled("modes");
  const splitH2H = preview?.enabled("online");
  // Display only. The device clock never grants access to Career saves.
  const CAREER_COUNTDOWN_END = Date.parse("2026-12-25T15:00:00-05:00");
  const baseFill = "var(--rbu-fill,#392751)";
  const baseBand = "var(--rbu-band,#291C3A)";

  const state = {
    visible: false,
    ready: false,       // the game has left rm_master and loaded a dynasty
    bootRoom: null,     // rm_home for an existing dynasty, rm_details for a new one
    hubSeen: false,     // the dynasty has reached rm_home at least once
    away: null,         // "exhibition" | "h2h" | "options" while a mode opened from here runs
    tab: "home",        // home | play | online | extras
    teams: null,
  };

  // ---------------------------------------------------------------- styles
  // Laid out in game pixels on the ui-kit stage (480 x 270, fitted like the
  // canvas), following the game's own rules: only things you can press get
  // the shadowed button look; information sits in titled frames.
  const UI = window.RBC27UI;
  const at = UI.at, gp = UI.gp;
  const css = document.createElement("style");
  css.textContent = [
    "#rbc-home{--rbc-ui-fill:" + baseFill + ";--rbh-band:" + baseBand + ";--rbh-dim:#969aa2;z-index:99990;overscroll-behavior:contain}",
    "#rbc-home [hidden]{display:none!important}",
    "#rbc-home .rbh-band{background:var(--rbh-band)}",
    "#rbc-home .rbh-title{font-size:" + gp(16) + ";letter-spacing:" + gp(1) + ";white-space:nowrap}",
    "#rbc-home .rbh-title span{color:var(--rbu-gold,#ffd84a)}",
    "#rbc-home .rbh-compact .rbh-qb,#rbc-home .rbh-compact .rbh-art{display:none}",
    ultimateModes ? "#rbc-home .rbh-slots .rbc-ui-btn[data-slot-act=play]{letter-spacing:0;font-size:"+gp(7)+"}" : "",
    "#rbc-home .rbh-network{color:var(--rbh-dim);text-align:center;white-space:nowrap}",
    "#rbc-home .rbh-heading{color:var(--rbh-dim);white-space:nowrap}",
    "#rbc-home .rbh-big{font-size:" + gp(16) + ";letter-spacing:" + gp(1) + ";white-space:nowrap}",
    "#rbc-home .rbh-huge{font-size:" + gp(24) + ";letter-spacing:" + gp(1) + "}",
    "#rbc-home .rbh-tight .rbh-big{letter-spacing:0}",
    "#rbc-home .rbh-sub,#rbc-home .rbh-kick{color:var(--rbh-dim)}",
    "#rbc-home .rbh-sub.rbh-demo{color:var(--rbu-gold,#ffda55)}",
    "#rbc-home .rbh-tile{flex-direction:column;line-height:1!important;gap:" + gp(6) + "}",
    "#rbc-home .rbh-countdown .rbh-sub{white-space:nowrap}",
    "#rbc-home .rbh-countdown.rbh-small{gap:" + gp(3) + "}",
    "#rbc-home .rbh-countdown.rbh-small .rbh-sub{font-size:" + gp(6) + ";letter-spacing:0}",
    "#rbc-home .rbh-tile .rbh-two{line-height:1.3}",
    "#rbc-home .rbh-tile.rbc-ui-off .rbh-big,#rbc-home .rbh-tile.rbc-ui-off .rbh-sub,#rbc-home .rbh-tile.rbc-ui-off .rbh-art{color:#8a8a8a}",
    "#rbc-home .rbh-tile.rbh-loading .rbh-sub{animation:rbhBlink 1s steps(2,end) infinite}",
    "@keyframes rbhBlink{50%{opacity:.25}}",
    "#rbc-home .rbh-art{font-size:" + gp(24) + ";line-height:1}",
    "#rbc-home .rbh-logos{display:flex;gap:" + gp(2) + "}",
    "#rbc-home .rbh-logos img{width:" + gp(26) + ";height:" + gp(26) + ";object-fit:contain;image-rendering:pixelated}",
    "#rbc-home .rbh-q{display:flex;gap:" + gp(4) + "}",
    "#rbc-home .rbh-q i{display:flex;align-items:center;justify-content:center;width:" + gp(26) + ";height:" + gp(26) + ";background:#2c2c2c;color:#777;font-style:normal;font-size:" + gp(16) + "}",
    "#rbc-home .rbh-qb{display:block;width:" + gp(34) + ";height:" + gp(34) + ";padding:" + gp(3) + ";text-align:left;background:repeating-linear-gradient(135deg,#5cc8ff 0 " + gp(6) + ",#57bcf0 0 " + gp(12) + ")}",
    "#rbc-home .rbc-ui-off .rbh-qb{background:repeating-linear-gradient(135deg,#3a3a3a 0 " + gp(6) + ",#333 0 " + gp(12) + ");color:#8a8a8a}",
    "#rbc-home .rbh-face{width:" + gp(34) + ";height:" + gp(34) + ";object-fit:contain;image-rendering:pixelated}",
    "#rbc-home .rbh-new{background:#e8c86a;color:#111;padding:" + gp(2) + " " + gp(3) + ";line-height:1;pointer-events:none;z-index:2}",
    "#rbc-home .rbh-label{color:var(--rbh-dim)}",
    "#rbc-home .rbh-h2h-name{flex-direction:column;line-height:" + gp(11) + "!important}",
    "#rbc-home .rbh-h2h-name>span{max-width:100%;overflow:hidden;white-space:nowrap}",
    // The HOME tile: a button whose parts are placed inside it in game px.
    "#rbc-home .rbh-hero{display:block!important;text-align:left!important;line-height:1!important}",
    "#rbc-home .rbh-hero>*{position:absolute;white-space:nowrap}",
    "#rbc-home .rbh-hero img{object-fit:contain;image-rendering:pixelated}",
    "#rbc-home .rbh-center{text-align:center}",
    "#rbc-home .rbh-field{background:repeating-linear-gradient(90deg,transparent 0 " + gp(19) + ",rgba(255,255,255,.75) " + gp(19) + " " + gp(20) + ")," +
      "repeating-linear-gradient(90deg,#3f8f3a 0 " + gp(20) + ",#3a8435 " + gp(20) + " " + gp(40) + ")}",
    "#rbc-home .rbh-vs{text-shadow:" + gp(1) + " " + gp(1) + " 0 #000}",
    "#rbc-home .rbh-gold{color:var(--rbu-gold,#e8c86a)}",
    "#rbc-home .rbh-switch{z-index:2}",
    "#rbc-home .rbh-toast{color:var(--rbu-gold,#ffd84a);text-align:center;white-space:nowrap;z-index:3;pointer-events:none}",
    "#rbc-home .rbh-version{color:var(--rbh-dim);text-align:right;white-space:nowrap}",
    "#rbc-home .rbh-slotlogo{object-fit:contain;image-rendering:pixelated}",
    "#rbc-home .rbh-slotname{text-align:center;white-space:nowrap;overflow:hidden}",
    "#rbc-home .rbh-slottext{text-align:center;line-height:1.5}",
    // Tabs: one page shows at a time; the slot picker replaces the tabs.
    "#rbc-home .rbh-page,#rbc-home .rbh-slots,#rbc-home .rbh-tabs{position:absolute;inset:0;pointer-events:none}",
    "#rbc-home .rbh-page>*,#rbc-home .rbh-slots>*,#rbc-home .rbh-tabs>*{position:absolute;pointer-events:auto}",
    "#rbc-home .rbh-page:not(.rbh-on){display:none}",
    "#rbc-home.rbh-show-slots .rbh-page,#rbc-home.rbh-show-slots .rbh-tabs{display:none}",
    "#rbc-home:not(.rbh-show-slots) .rbh-slots,#rbc-home:not(.rbh-show-slots) .rbh-slotbar,#rbc-home:not(.rbh-show-slots) #rbh-heading{display:none}",
    "#rbc-home .rbh-slotbar{position:absolute;inset:0;pointer-events:none}#rbc-home .rbh-slotbar>*{position:absolute;pointer-events:auto}",
  ].join("");
  document.head.appendChild(css);

  // --------------------------------------------------------------- markup
  const tile = (id, attrs, x, y, w, h, inner, cls) =>
    '<button type="button" class="rbc-ui-btn rbh-tile' + (cls ? " " + cls : "") + '"' + (id ? ' id="' + id + '"' : "") + " " + attrs +
    ' style="' + at(x, y, w, h) + '">' + inner + "</button>";
  const big = (t) => '<span class="rbh-big">' + t + "</span>";
  const sub = (t, id) => '<span class="rbh-sub"' + (id ? ' id="' + id + '"' : "") + ">" + t + "</span>";
  const tag = (x, y, t) => '<div class="rbh-new" style="' + at(x, y) + '">' + t + "</div>";
  const logoSrc = (name) => "html5game/logos/" + encodeURIComponent(name) + ".png";
  const qq = '<span class="rbh-q"><i>?</i><i>?</i></span>';
  const bottom = (credits) =>
    UI.icon("options", { label: "Options", attrs: { "data-act": "options", style: at(5, 230, 32, 31) } }) +
    (credits ? UI.button("CREDITS", { attrs: { "data-act": "credits", style: at(200, 232, 80, 30) } }) : "");

  // Locked tiles have no action attribute, so neither input delegation nor
  // controller navigation treats them as a way into a save.
  function lockedCareerTile(id, x, y, w, h) {
    const small = w < 150;
    return tile(id, 'disabled aria-disabled="true"', x, y, w, h,
      (small ? "CAREER MODE" : big("CAREER MODE")) + sub("", id + "-sub"),
      "rbc-ui-off rbh-countdown" + (small ? " rbh-small" : ""));
  }
  function careerBackupTile() {
    return ""; // career mode removed
    return careerUnlocked()
      ? UI.button("CAREER", { attrs: { "data-kind": "career", style: at(244, 232, 86, 30) } })
      : lockedCareerTile("rbh-save-soon", 244, 232, 104, 30);
  }
  function playerTile(id, x, y, w, h) {
    if (!careerUnlocked()) return lockedCareerTile(id, x, y, w, h);
    const play = id === "rbh-play-career";
    const art = play || !ultimateModes ? '<span class="rbh-qb">QB</span>' : "";
    return tile(id, 'data-mode="career"', x, y, w, h,
      art + big("CAREER") + sub("", id + "-sub"), play && ultimateModes ? "rbh-compact" : "");
  }

  const homePage =
    '<div class="rbh-page" data-page="home">' +
      '<button type="button" class="rbc-ui-btn rbh-hero" id="rbh-hero" data-act="continue" style="' + at(14, 48, 226, 176) + '">' +
        '<span class="rbh-kick rbh-center" id="rbh-kick" style="' + at(0, 6, 226) + '">' + (ultimateModes ? 'COACH MODE' : 'DYNASTY') + '</span>' +
        '<img id="rbh-logo" hidden alt="" style="' + at(12, 18, 44, 42) + '">' +
        '<span class="rbh-big" id="rbh-team" style="' + at(64, 20, 156) + ';overflow:hidden">&nbsp;</span>' +
        '<span id="rbh-line1" style="' + at(64, 40) + '">&nbsp;</span>' +
        '<span class="rbh-sub" id="rbh-line2" style="' + at(64, 54) + '">LOADING...</span>' +
        '<span class="rbh-field" id="rbh-field" style="' + at(8, 70, 210, 50) + '"></span>' +
        '<img id="rbh-me" alt="" style="' + at(32, 76, 40, 38) + '" hidden>' +
        '<img id="rbh-opp" alt="" style="' + at(154, 76, 40, 38) + '" hidden>' +
        '<span class="rbh-big rbh-vs rbh-center" id="rbh-vs" style="' + at(8, 88, 210) + '">VS</span>' +
        '<span class="rbh-center" id="rbh-next" style="' + at(0, 128, 226) + '">&nbsp;</span>' +
      "</button>" +
      UI.button("SWITCH SAVE", { cls: "rbh-switch", attrs: { id: "rbh-switch", style: at(44, 190, 166, 26) } }) +
      (ultimateModes ?
        tile("rbh-home-coach", 'data-mode="coach"', 250, 48, 216, 52, big("COACH MODE") + sub("COLLEGE &middot; NFL")) +
        playerTile("rbh-career", 250, 110, 216, 52) +
        tile("rbh-exhibition", 'data-mode="exhibition"', 250, 172, 216, 52,
          big("EXHIBITION") + sub("PLAY A GAME")) :
        playerTile("rbh-career", 250, 48, 104, 84) +
        tile("rbh-exhibition", 'data-mode="exhibition"', 362, 48, 104, 84, '<span class="rbh-logos"><img src="' + logoSrc("Texas") + '" alt=""><img src="' + logoSrc("Michigan") + '" alt=""></span>' + big("PLAY") + sub("EXHIBITION")) +
        tile("rbh-online", 'data-tab="online"', 250, 140, 104, 84, '<span class="rbh-art">' + (splitH2H ? 'H2H' : '1v1') + '</span>' + big("ONLINE") + sub("HEAD 2 HEAD")) +
        tile("rbh-mascot", 'data-mode="mascot"', 362, 140, 104, 84, qq + '<span class="rbh-two">MASCOT<br>MASHUP</span>' + sub("COMING SOON"), "rbc-ui-off") +
        tag(424, 136, "NEW")) +
      bottom(true) +
    "</div>";

  const playPage =
    '<div class="rbh-page" data-page="play">' +
      '<div class="rbh-label" style="' + at(14, 48) + '">' + (ultimateModes ? "TEAM MODES" : "FRANCHISE") + "</div>" +
      (ultimateModes ?
        tile("rbh-play-dynasty", 'data-mode="coach"', 14, 58, 452, 84,
          '<img class="rbh-face" id="rbh-play-logo" hidden alt="">' + big("COACH MODE") + sub("COLLEGE &middot; NFL")) :
        tile("rbh-play-dynasty", 'data-mode="dynasty"', 14, 58, 222, 84,
          '<img class="rbh-face" id="rbh-play-logo" hidden alt="">' + big("DYNASTY") + sub("BUILD A PROGRAM")) +
        playerTile("rbh-play-career", 244, 58, 222, 84)) +
      '<div class="rbh-label" style="' + at(14, 152) + '">' + (ultimateModes ? "EXTRAS" : "QUICK PLAY") + "</div>" +
      tile("rbh-play-exhibition", 'data-mode="exhibition"', 14, 162, 222, 62, big("EXHIBITION") + sub(ultimateModes ? "ANY TWO TEAMS, ONE GAME" : "ANY TWO SCHOOLS, ONE GAME")) +
      (ultimateModes ? playerTile("rbh-play-career", 244, 162, 222, 62) :
        tile("rbh-play-mascot", 'data-mode="mascot"', 244, 162, 222, 62, big("MASCOT MASHUP") + sub("COMING SOON"), "rbc-ui-off rbh-tight") +
        tag(424, 158, "NEW")) +
      bottom(true) +
    "</div>";

  const onlinePage =
    '<div class="rbh-page" data-page="online">' +
      (splitH2H ?
        tile("rbh-nfl", 'data-online="nfl"', 14, 48, 222, 52, big("NFL H2H") + sub("QUICK MATCH")) +
        tile("rbh-quick", 'data-online="random"', 14, 108, 222, 52, big("COLLEGE H2H") + sub("QUICK MATCH")) +
        '<span id="rbh-online-count" class="rbh-network" style="' + at(40,243,156) + ';font-size:' + gp(7) + '"></span>' :
        tile("rbh-quick", 'data-online="random"', 14, 48, 222, 112, '<span class="rbh-huge">1v1</span>' + big("QUICK MATCH") + sub("FIND AN OPPONENT", "rbh-online-count"))) +
      tile("rbh-host", 'data-online="host"', 244, 48, 222, 52, big("PRIVATE GAME") + sub("HOST A GAME FOR A FRIEND")) +
      tile("rbh-join", 'data-online="join"', 244, 108, 222, 52, big("JOIN BY CODE") + sub("ENTER A FRIEND'S CODE")) +
      tile("rbh-board", 'data-online="leaderboard"', 14, 170, 222, 54, big("RECORDS") + sub("LEADERBOARD")) +
      tile("rbh-account", 'data-act="account"', 244, 170, 222, 54, big("ACCOUNT") + sub("SIGN IN / CREATE")) +
      bottom(true) +
      // Your online name and record (online/head2head.js owns both); tap to edit.
      '<button type="button" class="rbc-ui-btn rbh-h2h-name" id="rbh-h2h-name" data-online="name" style="' + at(322, 232, 144, 30) + '">' +
        '<span id="rbh-h2h-user">USERNAME</span><span class="rbh-sub" id="rbh-h2h-rec">TAP TO SET</span></button>' +
    "</div>";

  const extrasPage =
    '<div class="rbh-page" data-page="extras">' +
      tile("rbh-howto", 'data-act="howto"', 14, 48, 144, 84, '<span class="rbh-art">?</span><span class="rbh-two">HOW TO<br>PLAY</span>' + sub("CONTROLS &middot; TIPS")) +
      tile("rbh-trophy", 'data-act="trophy"', 168, 48, 144, 84, '<span class="rbh-two">TROPHY<br>ROOM</span>' + sub("COMING SOON"), "rbc-ui-off") +
      tile("rbh-backups", 'data-act="saves"', 322, 48, 144, 84, '<span class="rbh-art">&#9776;</span><span class="rbh-two">SAVES &amp;<br>BACKUPS</span>' + sub("IMPORT &middot; EXPORT")) +
      tile("rbh-credits-tile", 'data-act="credits"', 14, 140, 222, 84, '<span class="rbh-art">&#9733;</span>' + big("CREDITS") + sub(branded ? "THE RB ULTIMATE TEAM" : "THE RBC 27 TEAM")) +
      tile("rbh-discord", 'data-act="discord"', 244, 140, 222, 84, big("DISCORD") + sub("JOIN THE COMMUNITY")) +
      '<div class="rbh-version" id="rbh-version" style="' + at(240, 248, 226) + '"></div>' +
      bottom(false) +
    "</div>";

  const root = document.createElement("div");
  root.id = "rbc-home";
  root.className = "rbc-ui-screen";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", branded ? preview.title + " main menu" : "Retro Bowl College 27 main menu");

  root.innerHTML =
    '<div class="rbc-ui-stage">' +
      '<div class="rbh-band" style="' + at(0, 0, 480, 40) + '"></div>' +
      '<div class="rbh-title" style="' + at(12, 13) + (branded ? ';font-size:' + gp(13) : '') + '">' +
        (branded ? 'RB <span>ULTIMATE</span>' : 'RBC <span>27</span>') + '</div>' +
      '<div class="rbh-heading" id="rbh-heading" style="' + at(branded ? 194 : 150, 17) + '">CHOOSE A SAVE</div>' +
      '<div class="rbh-tabs">' +
        [["home", "HOME", 62], ["play", "PLAY", 58], ["online", "ONLINE", 70], ["extras", "EXTRAS", 70]].reduce((acc, t) => {
          acc.h += UI.button(t[1], { attrs: { "data-tab": t[0], style: at(acc.x, 9, t[2], 22) } });
          acc.x += t[2] + 6;
          return acc;
        }, { h: "", x: 196 }).h +
      "</div>" +
      homePage + playPage + onlinePage + extrasPage +
      '<div class="rbh-slots" id="rbh-slots"></div>' +
      '<div class="rbh-slotbar">' +
        UI.icon("back", { label: "Back", attrs: { id: "rbh-back", style: at(5, 230, 32, 31) } }) +
        // Ultimate has its own Coach Mode and My Career buttons on the main menu.
        (ultimateModes ? "" : UI.button("DYNASTY", { attrs: { "data-kind": "dynasty", style: at(150, 232, 86, 30) } })) +
        careerBackupTile() +
        // Every save in one file, for moving to another site. IMPORT on any slot restores it.
        UI.button("BACKUP ALL", { attrs: { id: "rbh-backup-all", style: at(363, 230, 103, 31) } }) +
      "</div>" +
      '<div class="rbh-toast" id="rbh-toast" role="status" style="' + at(40, 224, 400) + '"></div>' +
    "</div>";

  // Look up inside the menu (it may not be mounted yet).
  const $ = (id) => root.querySelector("#" + id);
  const mount = () => {
    if (!root.isConnected) document.body.appendChild(root);
    if (!fileInput.isConnected) root.appendChild(fileInput);
  };

  // ---------------------------------------------------------- game access
  function currentRoom() {
    try { return g_pBuiltIn.get_current_room(); } catch (_) { return -1; }
  }
  function master() {
    try {
      const list = GetWithArray(YYASSET_REF(MASTER_OBJ));
      return list && list[0] && !list[0].gmldead ? list[0] : null;
    } catch (_) { return null; }
  }
  function gotoRoom(index) {
    try { room_goto(YYASSET_REF(0x03000000 + index)); return true; } catch (e) {
      console.warn("[RBC27 Home] room_goto failed", e);
      return false;
    }
  }

  // Team names/logos come from the same lookup the online lobby reads.
  async function loadTeams() {
    if (state.teams) return state.teams;
    const map = new Map();
    for (const src of ["html5game/v2/lookup.csv", "html5game/v2/d2/lookup.csv"]) {
      try {
        const res = await fetch(src, { credentials: "same-origin" });
        if (!res.ok) continue;
        const lines = (await res.text()).replace(/\r/g, "").split("\n");
        const head = lines.shift().split("\t").map((s) => s.toLowerCase());
        const iu = head.indexOf("uid"), iname = head.indexOf("name"), ilogo = head.indexOf("logo");
        if (iu < 0 || iname < 0) continue;
        for (const line of lines) {
          const p = line.split("\t");
          const uid = Number(p[iu]);
          if (Number.isInteger(uid) && p[iname] && !map.has(uid)) map.set(uid, { name: p[iname], logo: p[ilogo] || "" });
        }
      } catch (_) {}
    }
    state.teams = map;
    return map;
  }

  // ------------------------------------------------------- HOME tile data
  // Reads the loaded save only: your team map (name, conference, poll spot)
  // and the season's fixture list. Record and next game come from the same
  // plain rows the team schedule screen uses (dynasty/team-schedule.js).
  function readSave(m) {
    try {
      const exists = (x, kind) => x != null && x !== -4 && ds_exists(x, kind);
      const get = (map, key) => ds_map_find_value(map, key);
      if (!exists(m.gmlteamlist, 2)) return null;
      const me = Number(m.gmlmyteam_id);
      const teams = {}, maps = {}, confs = {};
      (m.gmlconferences || []).forEach((c) => {
        const o = yyInst(m, m, c);
        if (o) confs[Number(o.gmluid)] = String(o.gmltla || o.gmlname || "");
      });
      for (let i = 0; i < ds_list_size(m.gmlteamlist); i++) {
        const t = ds_list_find_value(m.gmlteamlist, i);
        if (!exists(t, 1)) continue;
        const uid = Number(get(t, "uid"));
        teams[uid] = { name: String(get(t, "name") || ""), conference: Number(get(t, "conference")) };
        maps[uid] = t;
      }
      if (!maps[me]) return null;
      const fixtures = [];
      if (exists(m.gmlschedule, 2)) {
        for (let i = 0; i < ds_list_size(m.gmlschedule); i++) {
          const f = ds_list_find_value(m.gmlschedule, i);
          if (!exists(f, 1)) continue;
          fixtures.push({ week: get(f, "week"), away: get(f, "away_team"), home: get(f, "home_team"),
            as: get(f, "away_score"), hs: get(f, "home_score"), cid: get(f, "cid"),
            rivalry: get(f, "rivalry_name") || "", neutral: get(f, "neutral_site") || "" });
        }
      }
      const rank = (uid) => { try { return typeof rb_crowd_rank === "function" ? rb_crowd_rank(maps[uid]) : 0; } catch (_) { return 0; } };
      const sched = window.RBC27TeamSchedule ? window.RBC27TeamSchedule.rows(fixtures, me, teams, {}) : { rows: [], record: { w: 0, l: 0, t: 0, cw: 0, cl: 0, ct: 0 } };
      const next = sched.rows.filter((r) => !r.result)[0] || null;
      return {
        uid: me, rank: rank(me), record: sched.record, conf: confs[teams[me].conference] || "",
        next: next && { uid: next.opponentId, name: next.opponent, rank: rank(next.opponentId), site: next.site, label: next.label },
      };
    } catch (e) {
      console.warn("[RBC27 Home] Could not read the save", e);
      return null;
    }
  }

  // School colour for the whole screen (TEAM COLORS setting), purple otherwise.
  function paint(uid) {
    let c = null;
    try {
      const on = !window.RBC27Settings || window.RBC27Settings.on("teamColors");
      if (on && uid != null && window.RBC27TeamMenus) c = window.RBC27TeamMenus.colorFor(uid);
    } catch (_) {}
    const rgb = (k) => "rgb(" + c.map((v) => Math.round(v * k)).join(",") + ")";
    root.style.setProperty("--rbc-ui-fill", c ? rgb(1) : baseFill);
    root.style.setProperty("--rbh-band", c ? rgb(0.72) : baseBand);
    root.style.setProperty("--rbu-gold", c ? "initial" : "inherit");
    root.style.setProperty("--rbh-dim", c ? "rgba(255,255,255,.62)" : "#969aa2");
  }

  const logoUrl = (t) => t && t.schoolLogo ? (window.RBC27HighSchoolFields?.menuLogoUrl(t) || "") : t && t.logo ? "html5game/logos/" + t.logo.split("/").map(encodeURIComponent).join("/") : "";
  // Pro franchise saves store club IDs (0-31), not the exhibition UIDs
  // used by the shared NFL artwork loader. Keep them separate from colleges.
  const proUid = id => 900000 + Number(id);
  function proLogo(id) {
    return window.RBC27FranchiseMatch?.logoUrl(proUid(id)) || "";
  }
  function proLogoReady(id) {
    return window.RBC27FranchiseMatch?.logoUrlReady(proUid(id)) || Promise.resolve(null);
  }
  function setLogo(id, url) {
    const img = $(id);
    img.hidden = !url;
    if (url) img.src = url;
    else img.removeAttribute("src");
  }
  function setText(id, html) { const n = $(id); if (n) n.innerHTML = html; }

  // The hero for an NFL club: a Franchise slot, or an NFL coach in a dynasty.
  function proHero(refresh, slot, teamId, league, kick, line2, phase, week) {
    const pro=window.RBC27Franchise, C=window.RBC27FranchiseCore, club=pro.club(teamId);
    const showGame = (on) => { for (const id of ["rbh-field", "rbh-vs", "rbh-me", "rbh-opp"]) $(id).hidden = !on; };
    paint(null);
    setText("rbh-kick",kick);
    const name=club?.name.toUpperCase()||"FRANCHISE";
    setText("rbh-team",UI.esc(name));
    $("rbh-team").style.fontSize=gp(name.length>9?8:16);
    $("rbh-team").style.top=gp(name.length>9?24:20);
    let record=null, next=null;
    try {
      if(league){
        phase=league.phase;
        record=C.table(league)[league.user];
        next=C.game(league);
      }
    } catch(e){console.warn("[RBC27 Home] Could not read the league",e);}
    setText("rbh-line1",record?record.w+"-"+record.l+(record.t?"-"+record.t:""):"&nbsp;");
    setText("rbh-line2",line2);
    showGame(!!next);
    setText("rbh-vs","VS");
    const opponent=next?(next.home===teamId?next.away:next.home):null;
    if(next){
      const site=next.neutral||week===22?"vs":next.home===teamId?"vs":"at";
      setText("rbh-next","NEXT &middot; "+site+" "+UI.esc((pro.club(opponent)?.name||"OPPONENT").toUpperCase()));
    }else{
      setText("rbh-next",'<span class="rbh-sub">'+(phase==="season"?"NO GAME THIS WEEK":"OFFSEASON")+'</span>');
    }
    const applyProLogo=(id,clubId)=>{
      setLogo(id,clubId==null?"":proLogo(clubId));
      if(clubId!=null)proLogoReady(clubId).then(url=>{
        if(refresh===heroRefresh && window.RBC27Saves?.active()===slot && url)setLogo(id,url);
      });
    };
    applyProLogo("rbh-logo",teamId);
    applyProLogo("rbh-play-logo",teamId);
    applyProLogo("rbh-me",next?teamId:null);
    applyProLogo("rbh-opp",opponent);
  }

  let heroRefresh = 0;
  async function refreshHero() {
    if (!state.ready) return;
    const refresh = ++heroRefresh;
    const m = master();
    const fresh = state.bootRoom === RM_DETAILS && !state.hubSeen;
    const career = careerLoaded();
    const sw = $("rbh-switch");
    sw.hidden = !slotsOn();
    if (slotsOn()) sw.innerHTML = "SLOT " + slotLabel(window.RBC27Saves.active()) + " &#9656; SWITCH";
    refreshCareerSub(career ? m : null, fresh);
    const showGame = (on) => { for (const id of ["rbh-field", "rbh-vs", "rbh-me", "rbh-opp"]) $(id).hidden = !on; };
    const saves=window.RBC27Saves, pro=window.RBC27Franchise;
    if (saves?.isPro(saves.active())) {
      const slot=saves.active(), info=saves.list()[slot-1];
      let league=null;
      // Read the franchise's own saved league, never the native college maps.
      try { league=saves.franchise(slot).state; } catch(e){console.warn("[RBC27 Home] Could not read the franchise",e);}
      proHero(refresh, slot, info.teamId, league, pro.enabled()?"CONTINUE FRANCHISE":"FRANCHISE LOCKED",
        pro.enabled()?"YEAR "+info.year+" &middot; WEEK "+info.week:"OFFLINE ONLY", info.phase, info.week);
      return;
    }
    // An NFL head coach in a dynasty (dynasty/pro-league.js): the club, not
    // the school the save parks them on.
    const nfl = !fresh && !career && m ? window.RBC27CoachMode?.nflClub() : null;
    if (nfl != null && pro) {
      const league=window.RBC27ProLeague?.state(), slot=saves?.active();
      proHero(refresh, slot, nfl, league, (ultimateModes || window.RBC27CoachMode.saved()) ? "CONTINUE COACH MODE" : "CONTINUE DYNASTY",
        "YEAR "+(Number(m.gmlyear)||1)+" &middot; "+(league?.phase==="season"?"NFL WEEK "+league.week:"NFL OFFSEASON"), league?.phase, league?.week);
      return;
    }
    const mode = career ? "CAREER" : ultimateModes ? (m?.rbHS ? "HS DYNASTY" : "COACH MODE") : "DYNASTY";
    const ongoingCareer = career && saves?.list().some(row => row.active && window.RBC27Career.hsSaved?.(row.file)?.st);
    setText("rbh-kick", (fresh && !ongoingCareer ? "NEW " : "CONTINUE ") + mode);
    if (fresh || !m) {
      paint(null);
      setLogo("rbh-logo", "");
      setText("rbh-team", "WELCOME");
      $("rbh-team").style.fontSize = gp(16);
      $("rbh-team").style.top = gp(20);
      setText("rbh-line1", career ? "YOUR SENIOR YEAR" : ultimateModes ? "COLLEGE OR NFL" : "PICK A SCHOOL");
      setText("rbh-line2", career ? "OFFERS AWAIT" : ultimateModes ? "CHOOSE WHERE TO COACH" : "BUILD A PROGRAM");
      // The field strip says what tapping does instead of showing a matchup.
      showGame(false);
      $("rbh-field").hidden = false; $("rbh-vs").hidden = false;
      setText("rbh-vs", ongoingCareer ? "TAP TO RESUME" : "TAP TO START");
      setText("rbh-next", "");
      setLogo("rbh-play-logo", "");
      return;
    }
    const info = readSave(m);
    const teams = await loadTeams();
    const uid = info ? info.uid : Number(m.gmlmyteam_id);
    if(m.rbHS)await window.RBC27HighSchoolFields?.menuReady().catch(()=>{});
    if(refresh!==heroRefresh)return;
    const lookup = id => {
      if(!m.rbHS)return teams.get(id);
      const t=window.RBC27HighSchoolDynasty.team(id);
      return t ? Object.assign({schoolLogo:true},t) : null;
    };
    const t = lookup(uid);
    paint(uid);
    setLogo("rbh-logo", logoUrl(t));
    if (!career) setLogo("rbh-play-logo", logoUrl(t));
    const name = t ? t.name.toUpperCase() : "YOUR TEAM";
    setText("rbh-team", UI.esc(name));
    // Long names drop to the small font, centred on the big font's line.
    $("rbh-team").style.fontSize = gp(name.length > 9 ? 8 : 16);
    $("rbh-team").style.top = gp(name.length > 9 ? 24 : 20);
    const year = Number(m.gmlyear) || 1, week = Number(m.gmlweek) || 0;
    if (info) {
      const r = info.record, rec = r.w + "-" + r.l + (r.t ? "-" + r.t : "");
      const conf = info.conf ? ' &nbsp;<span class="rbh-sub">' + UI.esc(info.conf.toUpperCase()) + " " + r.cw + "-" + r.cl + "</span>" : "";
      setText("rbh-line1", (info.rank ? '<span class="rbh-gold">#' + info.rank + "</span> &nbsp;" : "") + rec + conf);
    } else setText("rbh-line1", "&nbsp;");
    setText("rbh-line2", career ? UI.esc($("rbh-career-sub").textContent) : "YEAR " + year + " &middot; WEEK " + week);
    const n = info && info.next;
    setText("rbh-vs", "VS");
    showGame(!!n);
    if (n) {
      setLogo("rbh-me", logoUrl(t));
      setLogo("rbh-opp", logoUrl(lookup(n.uid)));
      setText("rbh-next", "NEXT &middot; " + (n.site === "N" ? "vs" : n.site) + " " + (n.rank ? '<span class="rbh-gold">#' + n.rank + "</span> " : "") +
        UI.esc(String((lookup(n.uid) || {}).name || n.name).toUpperCase()));
    } else {
      setText("rbh-next", '<span class="rbh-sub">SEASON COMPLETE</span>');
    }
  }

  const MODE_IDS = ["rbh-hero", "rbh-exhibition", "rbh-play-dynasty", "rbh-play-exhibition", "rbh-switch", "rbh-backups"];
  if (ultimateModes) MODE_IDS.push("rbh-home-coach");
  function setReadyUI() {
    for (const id of MODE_IDS) {
      const b = $(id);
      b.disabled = !state.ready;
      b.classList.toggle("rbh-loading", !state.ready);
    }
    if (!state.ready) {
      setText("rbh-line2", "LOADING...");
      $("rbh-switch").hidden = true;
    } else {
      refreshHero();
    }
  }

  // ONLINE tab: name, record and players online from online/head2head.js.
  let onlineAsk = 0;
  function refreshOnline() {
    const h2h = window.RBC27Online;
    if (!h2h || typeof h2h.summary !== "function") return;
    const ask = ++onlineAsk;
    const s = h2h.summary();
    const paint = (info) => {
      if (ask !== onlineAsk) return;
      $("rbh-h2h-user").textContent = info.username || "SET USERNAME";
      $("rbh-h2h-rec").textContent = !info.username ? "NEEDED TO PLAY" : info.record ? "RECORD " + info.record : "TAP TO EDIT";
      if (info.online !== undefined) $("rbh-online-count").textContent = info.online || "FIND AN OPPONENT";
    };
    paint({ username: s.username });
    s.done.then(paint).catch(() => {});
  }

  function setTab(tab) {
    state.tab = tab;
    if (tab === "online" && state.visible) refreshOnline();
    for (const p of root.querySelectorAll(".rbh-page")) p.classList.toggle("rbh-on", p.dataset.page === tab);
    for (const b of root.querySelectorAll(".rbh-tabs [data-tab]")) b.classList.toggle("rbc-ui-sel", b.dataset.tab === tab);
  }

  let toastTimer = null;
  function toast(msg) {
    const n = $("rbh-toast");
    n.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { n.textContent = ""; }, 2600);
  }

  // ------------------------------------------------------------ show/hide
  let loadingCareer = false;
  try { loadingCareer = careerUnlocked() && sessionStorage.getItem("rbc27-loading-career") === "1"; } catch (_) {}
  const careerLoading = document.createElement("div");
  careerLoading.setAttribute("role","status");
  careerLoading.className="rbc-ui-screen";
  careerLoading.textContent="LOADING CAREER...";
  Object.assign(careerLoading.style,{zIndex:"100010",display:"none",fontSize:gp(14)});
  function showCareerLoading(){
    loadingCareer=true;
    if(!careerLoading.parentNode)document.body.appendChild(careerLoading);
    careerLoading.style.display="flex";root.style.display="none";
  }
  function show() {
    mount();
    if(loadingCareer){showCareerLoading();tick();return;}
    tick();
    state.visible = true;
    refreshCareerCountdown();
    root.style.display = "flex";
    setReadyUI();
    if (state.tab === "online") refreshOnline();
  }
  function hide() {
    hideSlots();
    state.visible = false;
    root.style.display = "none";
  }

  // ---------------------------------------------------------------- modes
  function openMode(mode) {
    if (mode === "career" && !careerUnlocked()) return;
    if (!ultimateModes && mode === "mascot") { toast("MASCOT MASHUP IS COMING SOON"); return; }
    if (!state.ready) return;
    if (mode === "career") return openCareer();
    if (mode === "coach") return showSlots("dynasty");
    if (mode === "dynasty") return openDynasty();
    if (mode === "exhibition") return openExhibition();
  }

  // The dynasty is already loaded underneath. If the player came back here
  // from somewhere else (options, an exhibition), send them to the hub, or to
  // the new-dynasty intro if they never finished it.
  function slotLabel(slot) { return window.RBC27Saves.label?.(slot) || slot; }
  function activeKind() {
    return careerLoaded() ? "career" : "dynasty";
  }
  function slotsOn() {
    return !!(window.RBC27Saves && window.RBC27Saves.enabled());
  }
  function careerLoaded() {
    return careerUnlocked() && window.RBC27Career.inCareerSave();
  }
  // The CAREER card's second line: the career in play (high school, or
  // school + year), else the usual blurb.
  function refreshCareerSub(m, fresh) {
    const b = $("rbh-career"), sub = b && b.querySelector(".rbh-sub");
    if (!sub || !careerUnlocked()) return;
    sub.classList.toggle("rbh-demo", careerDemo());
    if (careerDemo()) { sub.textContent = "DEMO"; return; }
    if (!m) { sub.textContent = "YOUR PLAYER"; return; }
    // The tile is narrow, so no slot number here (SLOT n > SWITCH shows it).
    let life = null, hs = null;
    try { life = window.RBC27Career.state(m); } catch (_) {}
    try { hs = window.RBC27CareerStart && window.RBC27CareerStart.highSchool(); } catch (_) {}
    if (life && life.done) sub.textContent = "CAREER OVER";
    else if (fresh || hs) sub.textContent = "HIGH SCHOOL";
    else sub.textContent = "YEAR " + (Number(m.gmlyear) || 1);
  }
  function openDynasty(fromSlots,newPro) {
    if (!fromSlots && slotsOn()) return showSlots();
    if (collegeLocked()) { lockCollege(); return; }
    const slot=window.RBC27Saves?.active();
    if(!ultimateModes && (newPro || window.RBC27Saves?.isPro(slot))){
      if(!window.RBC27Franchise?.enabled()){showSlots("dynasty");toast("FRANCHISE IS AVAILABLE OFFLINE ONLY");return;}
      try { window.RBC27Franchise.open(slot,!!newPro); }
      catch(err){show();showSlots("dynasty");toast(err.message.toUpperCase());}
      return;
    }
    const league=window.RBC27ProLeague;
    if(league?.coaching()>=0){
      try { if(league.franchise())return hide(); }
      catch(err){toast(err.message);return;}
    }
    hide();
    // High school has no college save yet; resume its setup room even if
    // an exhibition return visited the ordinary dynasty hub underneath.
    const C=window.RBC27Career, saves=window.RBC27Saves;
    const unfinished=C&&C.inCareerSave()&&saves&&saves.list().some(s=>s.active&&s.empty);
    const target = unfinished || (state.bootRoom === RM_DETAILS && !state.hubSeen) ? RM_DETAILS : RM_HOME;
    if (currentRoom() !== target) gotoRoom(target);
  }

  function collegeLocked(){return !!(window.RBC27Career&&window.RBC27Career.collegeBlocked());}
  function lockCollege(){
    loadingCareer=false;careerLoading.style.display="none";
    try{sessionStorage.removeItem("rbc27-loading-career");sessionStorage.removeItem("rbc27-open-dynasty");}catch(_){}
    mount();state.visible=true;state.away=null;root.style.display="flex";
    $("rbh-hero").disabled=true;
    setText("rbh-kick","COLLEGE CAREER LOCKED");
    setText("rbh-line2","SELECT ANOTHER SAVE");
    if(!root.classList.contains("rbh-show-slots")&&$("rbh-toast").textContent!=="COLLEGE CAREER IS NOT AVAILABLE IN THE DEMO")toast("COLLEGE CAREER IS NOT AVAILABLE IN THE DEMO");
  }

  // The core controls access to both the demo and full mode.
  // A career lives in a save slot like a dynasty (html5game/mod/career/career-core.js),
  // so CAREER opens the same slot picker, showing career saves and empty slots.
  function careerUnlocked() {
    return !!window.RBC27Career?.unlocked?.();
  }
  function careerDemo() {
    return !!(window.RBC27Career && window.RBC27Career.demo && window.RBC27Career.demo());
  }
  function openCareer() {
    if (!slotsOn()) { toast("CAREER NEEDS SAVE SLOTS (DEBUG PANEL)"); return; }
    showSlots("career");
  }
  // ------------------------------------------------------------ save slots
  // DYNASTY opens this picker when save slots are on. The dynasty in play is
  // the active slot; picking another reloads the game into it.
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  // No accept filter: iOS greys out files whose extension it doesn't know
  // (.rbc, .rbc27), so any file can be picked and importInto checks it.
  fileInput.style.display = "none";
  let importSlot = 0;
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = "";
    if (!file || !importSlot) return;
    toast("IMPORTING...");
    const r = await window.RBC27Saves.importInto(importSlot, file);
    if (!r.ok) { toast(String(r.reason || "IMPORT FAILED").toUpperCase()); return; }
    if (r.restored) { toast("RESTORED " + r.restored + " SAVE" + (r.restored > 1 ? "S" : "") + (r.skipped ? ", " + r.skipped + " SKIPPED" : "") + ". RELOADING..."); return; }
    const into = window.RBC27Saves.list()[importSlot - 1];
    toast(r.reloading ? "IMPORTED. RELOADING..." : "IMPORTED INTO SLOT " + (into && into.label || importSlot));
    renderSlots();
  });

  // Three slot frames per page, flipped with the edge triangles (five slots).
  let slotPage = 0;
  const PER_PAGE = 3;
  let slotKind = "dynasty", backups = false;
  // Each picker shows its own five slots, numbered 1-5.
  function shownSlots() {
    const slots = window.RBC27Saves.list(slotKind);
    if (slotKind === "career" && careerDemo()) return slots.filter(info => info.slot === window.RBC27Saves.CAREER_FIRST);
    return slots;
  }
  function slotCard(info, teams, x) {
    const pro=window.RBC27Franchise;
    // A dynasty whose coach is in the NFL shows the club (rb_coach_side, dynasty/coach-mode.js).
    const side = !info.empty && !info.franchise && pro ? /^nfl:(\d+)(?::(\d+))?$/.exec(info.coachSide || "") : null;
    const nfl = side ? Number(side[1]) : null;
    const career = !info.empty && pro ? info.proCareer : null;
    const careerClub = career && career.club >= 0 ? career.club : null;
    const t = info.empty ? null : careerClub != null ? pro.club(careerClub) : nfl != null ? pro.club(nfl) : info.franchise ? pro.club(info.teamId) : info.school ? {name:info.school,primary:info.schoolPrimary,secondary:info.schoolSecondary,schoolLogo:true} : teams.get(info.teamId);
    const title = "SLOT " + (info.label || info.slot) + (!info.careerSlot && slotKind === "career" ? " (OLD)" : "") + (info.active ? ' &middot; <span class="rbc-ui-gold">IN PLAY</span>' : "");
    let h = '<div class="rbc-ui-frame" style="' + at(x, 46, 148, 176) + '"><div class="rbc-ui-ft"><span>' + title + "</span></div></div>";
    const btn = (label, act, y, bx, w, hh) => UI.button(label, { attrs: { "data-slot-act": act, "data-slot": info.slot, style: at(x + bx, y, w, hh) } });
    if (info.locked) return h + '<div class="rbh-slottext rbc-ui-dim" style="' + at(x + 8, 100, 132) + '">' +
      UI.esc(info.locked.toUpperCase()) + '</div>';
    // A new career still in high school: no save file yet, but a season to go back to.
    const hs = info.empty && slotKind === "career" && window.RBC27Career && window.RBC27Career.hsSaved ? window.RBC27Career.hsSaved(info.file) : null;
    if (hs && hs.st) {
      const wk = Number(hs.st.week) || 0, weeks = hs.h && Array.isArray(hs.h.schedule) ? hs.h.schedule.length : 7;
      h += '<div class="rbh-slotname" style="' + at(x + 4, 104, 140) + ";font-size:" + gp(8) + '">' + UI.esc(String((hs.h && hs.h.fname) || "") + " " + String((hs.h && hs.h.lname) || "")).toUpperCase() + "</div>" +
        '<div class="rbh-slottext" style="' + at(x + 8, 126, 132) + '">HIGH SCHOOL<br>' + (wk >= weeks ? "SIGNING DAY" : "WEEK " + (wk + 1)) +
        '<br><span class="rbc-ui-gold">CAREER</span></div>' +
        btn("CONTINUE", "hscontinue", 168, 8, 132, 24) + btn("DELETE", "delete", 198, 8, 132, 18);
      return h;
    }
    if (info.empty && slotKind === "dynasty" && ultimateModes) {
      return h + '<div class="rbh-slotname rbc-ui-dim" style="' + at(x,63,148) + ';font-size:' + gp(16) + '">EMPTY</div>' +
        btn("NEW COACH MODE", "newcoach", 90, 5, 138, 30) +
        (window.RBC27HighSchoolDynasty?.enabled() ? btn("NEW HS DYNASTY", "newhs", 132, 5, 138, 28) : "") +
        btn("IMPORT", "import", 186, 5, 138, 24);
    }
    if (info.empty && slotKind === "dynasty" && window.RBC27HighSchoolDynasty?.enabled()) {
      if(window.RBC27CoachMode?.enabled())return h+'<div class="rbh-slotname rbc-ui-dim" style="'+at(x,58,148)+';font-size:'+gp(16)+'">EMPTY</div>'+
        btn("NEW COACH MODE","newcoach",80,5,138,24)+
        btn("NEW COLLEGE DYNASTY","play",108,5,138,24)+
        btn("NEW HS DYNASTY","newhs",136,5,138,24)+
        (pro?.enabled()?btn("NEW FRANCHISE","newpro",164,5,138,24):"")+
        btn("IMPORT","import",192,5,138,22);
      if(pro?.enabled())return h+'<div class="rbh-slotname rbc-ui-dim" style="'+at(x,63,148)+';font-size:'+gp(16)+'">EMPTY</div>'+
        btn("NEW COLLEGE DYNASTY","play",90,5,138,27)+
        btn("NEW HS DYNASTY","newhs",122,5,138,27)+
        btn("NEW FRANCHISE","newpro",154,5,138,27)+
        btn("IMPORT","import",186,5,138,24);
      return h + '<div class="rbh-slotname rbc-ui-dim" style="' + at(x, 78, 148) + ";font-size:" + gp(16) + '">EMPTY</div>' +
        btn("NEW COLLEGE DYNASTY", "play", 112, 5, 138, 30) +
        btn("NEW HS DYNASTY", "newhs", 149, 5, 138, 30) +
        btn("IMPORT", "import", 186, 5, 138, 24);
    }
    if (info.empty) {
      h += '<div class="rbh-slotname rbc-ui-dim" style="' + at(x, 90, 148) + ";font-size:" + gp(16) + '">EMPTY</div>' +
        (slotKind === "career"
          ? '<div class="rbh-slottext rbc-ui-dim" style="' + at(x + 10, 116, 128) + '">START A NEW CAREER AS A HIGH SCHOOL PLAYER</div>' +
            btn("NEW CAREER", "newcareer", 168, 8, 132, 24)
          : '<div class="rbh-slottext rbc-ui-dim" style="' + at(x + 10, 116, 128) + '">START A NEW DYNASTY OR IMPORT A SAVE</div>' +
            btn("NEW DYNASTY", "play", 168, 8, 132, 24)) + btn("IMPORT", "import", 198, 8, 132, 18);
      return h;
    }
    const name = t ? t.name.toUpperCase() : "DYNASTY";
    const clubId = careerClub != null ? careerClub : nfl != null ? nfl : info.teamId;
    const proCard = info.franchise || nfl != null || careerClub != null;
    const logo = proCard ? proLogo(clubId) : logoUrl(t);
    if(proCard && t){
      // Keep the abbreviation only as a loading/error fallback.
      h+='<div class="rbh-slotname"'+(logo?' hidden':'')+' style="'+at(x+41,64,66,29)+';line-height:'+gp(29)+';font-size:'+gp(16)+';background:#'+t.primary+';border-bottom:'+gp(3)+' solid #'+t.secondary+'">'+t.code+'</div>';
      h+='<img class="rbh-slotlogo" data-pro-logo="'+Number(clubId)+'"'+(logo?' src="'+logo+'"':' hidden')+' alt="" style="'+at(x+52,58,44,40)+'">';
    }else if(logo)h+='<img class="rbh-slotlogo" src="'+logo+'" alt="" style="'+at(x+52,58,44,40)+'">';
    h +=
      '<div class="rbh-slotname" style="' + at(x + 4, 104, 140) + ";font-size:" + gp(name.length > 9 ? 8 : 16) + '">' + UI.esc(name) + "</div>" +
      '<div class="rbh-slottext" style="' + at(x + 8, 126, 132) + '">' + (career ? "NFL YEAR " + career.year : "YEAR " + (info.year || 1)) + " &middot; " + (career ? (careerClub == null ? "FREE AGENT" : career.week ? "WEEK " + career.week : "OFFSEASON") : side ? (Number(side[2]) ? "NFL WEEK " + Number(side[2]) : "NFL OFFSEASON") : "WEEK " + (info.week || 0)) +
      (info.franchise ? '<br><span class="rbc-ui-gold">FRANCHISE'+(pro.enabled()?'':' LOCKED')+'</span>' :
        nfl != null ? '<br><span class="rbc-ui-gold">'+((ultimateModes || info.coachMode) ? 'COACH MODE &middot; NFL' : 'NFL HEAD COACH')+'</span>' : info.career ? '<br><span class="rbc-ui-gold">CAREER</span>' : info.school ? '<br><span class="rbc-ui-gold">HIGH SCHOOL</span>' :
        ultimateModes ? '<br><span class="rbc-ui-gold">COACH MODE &middot; COLLEGE</span>' : "") + "</div>" +
      // Six-letter labels need ~60 game px, so a slot never puts three buttons
      // in one row: an inactive slot's DELETE shares the top row with LOAD.
      btn(info.active ? "PLAY" : "LOAD", "play", 168, 8, 63, 24) + btn("DELETE", "delete", 168, 77, 63, 24) +
      btn("EXPORT", "export", 198, 8, 63, 18) + btn("IMPORT", "import", 198, 77, 63, 18);
    return h;
  }
  async function renderSlots() {
    const teams = await loadTeams();
    const slots = shownSlots();
    if(slots.some(s=>s.school))await window.RBC27HighSchoolFields?.menuReady().catch(()=>{});
    const pages = Math.max(1, Math.ceil(slots.length / PER_PAGE));
    slotPage = Math.min(Math.max(0, slotPage), pages - 1);
    // The slot in play may be brand new (no file yet) while its intro runs.
    let h = slots.slice(slotPage * PER_PAGE, slotPage * PER_PAGE + PER_PAGE).map((info, i) => slotCard(info, teams, (slotKind === "career" && careerDemo() ? 166 : 14 + i * 152))).join("");
    if (pages > 1) h += '<button type="button" class="rbc-ui-tri rbc-ui-l" data-slot-page="-1" aria-label="Previous slots" style="' + at(0, 122) + '"' + (slotPage > 0 ? "" : " disabled") + "></button>";
    if (pages > 1) h += '<button type="button" class="rbc-ui-tri rbc-ui-r" data-slot-page="1" aria-label="More slots" style="' + at(466, 122) + '"' + (slotPage < pages - 1 ? "" : " disabled") + "></button>";
    if (!slots.length) h = '<div class="rbc-ui-frame" style="' + at(90, 80, 300, 90) + '"><div class="rbc-ui-ft"><span>NO FREE SLOTS</span></div></div>' +
      '<div class="rbh-slottext rbc-ui-dim" style="' + at(100, 112, 280) + '">ALL SAVES ARE RESERVED</div>';
    $("rbh-slots").innerHTML = h;
    // Resolve each visible pro badge in place; do not block the slot buttons
    // on artwork I/O or update a card replaced by pagination.
    for(const img of $("rbh-slots").querySelectorAll("[data-pro-logo]")){
      proLogoReady(Number(img.dataset.proLogo)).then(url=>{
        if(!url || !img.isConnected)return;
        img.src=url;
        img.hidden=false;
        img.previousElementSibling.hidden=true;
      });
    }
  }
  function showSlots(kind, fromBackups = false) {
    if (kind === "career" && !careerUnlocked()) return;
    slotKind = kind === "career" ? "career" : "dynasty";
    backups = fromBackups;
    pendingDelete = 0;
    root.classList.add("rbh-show-slots");
    $("rbh-heading").textContent = "CHOOSE A " + (ultimateModes && slotKind === "dynasty" ? "COACH SAVE" : slotKind.toUpperCase());
    for (const b of root.querySelectorAll(".rbh-slotbar [data-kind], #rbh-save-soon")) {
      b.hidden = ultimateModes && !backups;
      b.classList.toggle("rbc-ui-sel", b.dataset.kind === slotKind);
    }
    const active = shownSlots().findIndex((info) => info.active);
    slotPage = active < 0 ? 0 : Math.floor(active / PER_PAGE);
    renderSlots();
  }
  function hideSlots() {
    root.classList.remove("rbh-show-slots");
  }
  let pendingDelete = 0;
  async function slotAction(act, slot) {
    const saves = window.RBC27Saves;
    const selected = shownSlots().find(info => info.slot === slot);
    if (!selected || selected.locked) return;
    if (!careerUnlocked() && (selected.career || selected.careerSlot || act === "newcareer" || act === "hscontinue")) return;
    // Coach mode picks a side and a role first, then opens the slot as a new dynasty.
    if (act === "newcoach") {
      const info = selected;
      if (info?.empty && slotKind === "dynasty" && window.RBC27CoachMode?.enabled()) window.RBC27CoachMode.choose(slot, () => slotAction("play", slot));
      return;
    }
    if (slotKind === "career" && careerDemo() && slot !== saves.CAREER_FIRST) return;
    if (act === "play" || act === "newcareer" || act === "newhs" || act === "newpro") {
      const C=window.RBC27Career;
      const newPro=act==="newpro";
      if(newPro && (ultimateModes || !selected.empty || selected.careerSlot || slotKind!=="dynasty"))return;
      if((newPro || selected.franchise) && !window.RBC27Franchise?.enabled()){
        toast("FRANCHISE IS AVAILABLE OFFLINE ONLY");return;
      }
      if(selected&&C&&!C.fullAllowed()&&C.isCollegeSave(selected.file)){toast("THIS SAVE IS UNAVAILABLE");return;}
      // A new career marks its empty slot first, so the boot turns on the
      // career (QB) mode; a new dynasty clears any old mark.
      const info = selected;
      const label = info && info.label || slot;
      const wasCareer = careerLoaded();
      const hs = window.RBC27HighSchoolDynasty;
      if (act === "newhs" && (!info?.empty || info.careerSlot || !hs?.enabled())) return;
      if (info?.empty && !newPro && hs) hs.begin(slot, act === "newhs");
      if (info && info.empty && !newPro && window.RBC27Career) window.RBC27Career.prepareNew(info.file, act === "newcareer");
      // Same slot, same kind of game: just go in. A new kind reloads into it.
      const sameKind = !(info && info.empty) || (act === "newcareer") === wasCareer;
      if (slot === saves.active() && sameKind) { hideSlots(); return openDynasty(true,newPro); }
      const career = act === "newcareer" || !!(info && info.career);
      const r = saves.select(slot,career,false,newPro);
      if (r === "busy") toast("STILL SAVING, TRY AGAIN IN A MOMENT");
      else if (r === "locked") toast("THIS SAVE IS UNAVAILABLE");
      else if (r && career) showCareerLoading();
      else if (r) toast("LOADING SLOT " + label + "...");
      return;
    }
    if (act === "hscontinue") {
      const info = selected;
      window.RBC27Career.prepareNew(info.file, true, true);
      if (slot === saves.active() && careerLoaded()) { hideSlots(); return openDynasty(true); }
      const r = saves.select(slot,true);
      if (r === "busy") toast("STILL SAVING, TRY AGAIN IN A MOMENT");
      else if (r === "locked") toast("THIS SAVE IS UNAVAILABLE");
      else if (r) showCareerLoading();
      return;
    }
    if (act === "import") { importSlot = slot; fileInput.click(); return; }
    if (act === "export") {
      const info = selected;
      const t = info.franchise ? window.RBC27Franchise.club(info.teamId) : (await loadTeams()).get(info.teamId);
      const r = await saves.exportSlot(slot, t && t.name);
      toast(r.ok ? (r.shared ? "SHARED " : "SAVED ") + r.name.toUpperCase() : String(r.reason || "EXPORT FAILED").toUpperCase());
      return;
    }
    if (act === "delete") {
      // Two taps: the first arms it, the second (within 3 s) deletes.
      const n = selected.label || slot;
      if (pendingDelete !== slot) { pendingDelete = slot; toast("TAP DELETE AGAIN TO ERASE SLOT " + n); setTimeout(() => { pendingDelete = 0; }, 3000); return; }
      pendingDelete = 0;
      const file = selected.file;
      if (file && window.RBC27Career && window.RBC27Career.hsSaved && window.RBC27Career.hsSaved(file)) {
        window.RBC27Career.hsKeep(null, null, file); // the high school season (no save file yet)
        toast("SLOT " + n + " ERASED"); renderSlots(); return;
      }
      if (slot === saves.active?.()) {
        if (!(await saves.removeActive(slot))) toast("STILL SAVING. TRY AGAIN");
        return;
      }
      if (await saves.remove(slot)) { toast("SLOT " + n + " ERASED"); renderSlots(); }
      else toast("COULD NOT DELETE SLOT " + n);
    }
  }

  // TROPHY ROOM opens once its toggle (dynasty/trophy-room.js) is on.
  function trophyOpen() {
    return !!(window.RBC27TrophyRoom && window.RBC27TrophyRoom.on() && window.RBC27TrophyScreen);
  }
  function refreshTrophyTile() {
    const open = trophyOpen(), b = $("rbh-trophy");
    if (!b || b.dataset.open === String(open)) return;
    b.dataset.open = String(open);
    b.classList.toggle("rbc-ui-off", !open);
    b.setAttribute("aria-disabled", open ? "false" : "true");
    const sub = b.querySelector(".rbh-sub");
    if (sub) sub.innerHTML = open ? "TITLES &middot; RECORDS" : "COMING SOON";
  }

  // Share the menu's existing tick. Recompute from the clock after sleep.
  let countdownLabels = root.querySelectorAll(".rbh-countdown .rbh-sub");
  let lastCareerSecond;
  function refreshCareerCountdown() {
    return; // countdown removed
    if (!countdownLabels.length || document.hidden) return;
    const left = Math.max(0, Math.ceil((CAREER_COUNTDOWN_END - Date.now()) / 1000));
    if (left === lastCareerSecond) return;
    lastCareerSecond = left;
    const pad = n => String(Math.floor(n)).padStart(2, "0");
    const text = pad(left / 86400) + "D " + pad(left / 3600 % 24) + "H " +
      pad(left / 60 % 60) + "M " + pad(left % 60) + "S";
    for (const label of countdownLabels) label.textContent = text;
  }

  // Both CAREER tiles (HOME and PLAY) follow the career-mode lock.
  let careerOpen = careerUnlocked();
  function refreshCareerCard() {
    const open = careerUnlocked();
    if (open !== careerOpen) {
      // A debug toggle can change while the menu is mounted. Replace the
      // action attributes as well as the artwork and countdown.
      careerOpen = open;
      $("rbh-career").outerHTML = ultimateModes ? playerTile("rbh-career", 250, 110, 216, 52) : playerTile("rbh-career", 250, 48, 104, 84);
      $("rbh-play-career").outerHTML = ultimateModes ? playerTile("rbh-play-career", 244, 162, 222, 62) : playerTile("rbh-play-career", 244, 58, 222, 84);
      const backup = root.querySelector('.rbh-slotbar [data-kind="career"], #rbh-save-soon');
      if (backup) backup.outerHTML = careerBackupTile();
      countdownLabels = root.querySelectorAll(".rbh-countdown .rbh-sub");
      lastCareerSecond = undefined;
      if (slotKind === "career" && !open) hideSlots();
      if (!open) refreshCareerCountdown();
    }
    if (!open) return;
    const demo = careerDemo();
    const text = demo ? "DEMO" : "HIGH SCHOOL TO COLLEGE";
    if ($("rbh-play-career-sub").textContent !== text) $("rbh-play-career-sub").textContent = text;
    if (!$("rbh-career-sub").textContent) refreshCareerSub(null, true);
  }

  function openExhibition() {
    if(collegeLocked()){lockCollege();return;}
    const m = master();
    if (!m || typeof gml_Script_btn_click_exhibition_start !== "function") {
      toast("EXHIBITION IS NOT READY YET");
      return;
    }
    hide();
    state.away = "exhibition";
    try {
      gml_Script_btn_click_exhibition_start(m, m);
    } catch (e) {
      console.error("[RBC27 Home] Exhibition failed to start", e);
      state.away = null;
      show();
      toast("EXHIBITION COULD NOT START");
    }
  }

  // The wrench opens the game's own Options screen; leaving it (its home
  // button goes to the hub) brings the player back to this menu instead.
  const RM_OPTIONS = 18;
  function openOptions() {
    if(collegeLocked()){lockCollege();return;}
    if (!state.ready) return;
    // A brand-new dynasty is still in its intro (rm_details); Options would
    // drop it on the hub before a school is picked.
    hide();
    state.away = "options";
    // With no career yet, the game would leave Options for a half-made school.
    state.reloadAfterOptions = state.bootRoom === RM_DETAILS && !state.hubSeen;
    if (!gotoRoom(RM_OPTIONS)) { state.away = null; show(); }
  }

  function openHeadToHead(go) {
    if(collegeLocked()){lockCollege();return;}
    if (!window.RBC27Online || typeof window.RBC27Online.open !== "function") {
      toast("HEAD 2 HEAD IS NOT AVAILABLE ON THIS BUILD");
      return;
    }
    hide();
    state.away = "h2h";
    window.RBC27Online.open(go);
  }

  // Coming back: leaving the exhibition or closing the online menu returns
  // here instead of dropping the player on the Options screen.
  function wrapExhibitionExit() {
    const original = window.rb_college_exh_exit;
    if (typeof original !== "function" || original.__rbcHome) return typeof original === "function";
    const wrapped = function () {
      const result = original.apply(this, arguments);
      if (state.away === "exhibition") { state.away = null; show(); }
      return result;
    };
    wrapped.__rbcHome = true;
    window.rb_college_exh_exit = wrapped;
    return true;
  }
  window.addEventListener("rbc27-online-closed", () => {
    if (state.away === "h2h") { state.away = null; show(); }
  });

  // Options page 3 has a MAIN MENU button (the old CAREER placeholder).
  function wrapOptionsPlaceholder() {
    const previous = window.rb_options_placeholder;
    if (typeof previous !== "function" || previous.__rbcHome) return typeof previous === "function";
    const wrapped = function (inst, other) {
      const caption = String((inst && inst.gmltext) || (other && other.gmltext) || "").replace(/[#\r\n]+/g, " ").trim();
      if (caption === "MAIN MENU") return show();
      return previous.apply(this, arguments);
    };
    wrapped.__rbcHome = true;
    window.rb_options_placeholder = wrapped;
    return true;
  }

  // A save's home screen gets MENU beside the wrench, a copy of VIEW. The
  // four wide buttons narrow so the bottom row keeps its edges and spacing.
  let homeButton = null;
  function addHomeButton() {
    const holder = master();
    if (!holder || (homeButton && window.instance_exists(homeButton.id))) return;
    const row = Object.values(window.GetWithArray(-3) || {}).filter((b) => b.visible && b.y > 200);
    const named = (name) => row.filter((b) => window.object_get_name(b.object_index) === name);
    const [wrench] = named("obj_button_sqr");
    const [view] = named("obj_button_9s");
    // Some slots hold two stacked buttons, so lay out by column, not by button.
    const wide = named("obj_button");
    const columns = [...new Set(wide.map((b) => b.x))].sort((a, b) => a - b);
    if (!wrench || !view || columns.length !== 4) return;
    const width = wide[0].sprite_width;
    const gap = view.x - (wrench.x + wrench.sprite_width);
    const wideGap = columns[1] - (columns[0] + width);
    const right = columns[3] + width;
    const id = window.instance_create_layer(view.x, view.y, "Instances", view.object_index);
    homeButton = window.yyInst(holder, null, id);
    homeButton.gmltext = "Menu";
    homeButton.gmlcolour = view.gmlcolour;
    homeButton.image_xscale = view.image_xscale;
    homeButton.image_yscale = view.image_yscale;
    homeButton.gmlonClickAction = () => show();
    view.x += view.sprite_width + gap;
    const left = view.x + view.sprite_width + wideGap;
    // CONTINUE stays widest so its label clears the arrow.
    const last = 88;
    const narrowed = (right - left - wideGap * 3 - last) / 3;
    // obj_button art is a fixed 90px, so the narrowed ones draw with VIEW's
    // stretchable frame.
    wide.forEach((b) => {
      const column = columns.indexOf(b.x);
      b.x = left + column * (narrowed + wideGap);
      b.sprite_index = view.sprite_index;
      b.image_xscale = (column < 3 ? narrowed : last) / window.sprite_get_width(view.sprite_index);
      b.gmlcustom_draw_gui = b.gmlcontinue_icon > 0 ? drawArrowButton : window.gml_Object_obj_button_9s_Draw_64;
      // The stretchable button treats \r and \n as two separate line breaks.
      b.gmltext = b.gmltext.replace("\r", "");
    });
  }
  // Centers the label and its arrow together; the stock draw centers the
  // label alone and pins the arrow to the right edge.
  function drawArrowButton(inst, other) {
    const { gmltext: label, gmlcontinue_icon: arrow } = inst;
    inst.gmltext = "";
    inst.gmlcontinue_icon = 0;
    window.gml_Object_obj_button_9s_Draw_64(inst, other);
    inst.gmltext = label;
    inst.gmlcontinue_icon = arrow;
    const pressed = inst.gmlclicked && inst.gmlhover;
    const text = label.toUpperCase(), gap = 3, arrowWidth = window.sprite_get_width(arrow);
    window.draw_set_font(window.global.gmlfnt_small_flex);
    window.draw_set_halign(1);
    const textWidth = window.string_width(text);
    const x = inst.x + inst.sprite_width / 2 - (pressed ? 2 : 0) - (gap + arrowWidth) / 2;
    const y = inst.y + inst.sprite_height / 2 + (pressed ? 2 : 0);
    window.gml_Script_draw_hd_text(inst, other, x, y, text);
    window.draw_sprite(inst, arrow, 0, x + textWidth / 2 + gap + arrowWidth / 2, y);
  }
  function watchHome() {
    if (state.ready && !state.visible && currentRoom() === RM_HOME) addHomeButton();
    window.requestAnimationFrame(watchHome);
  }
  window.requestAnimationFrame(watchHome);

  // ------------------------------------------------------------- input
  root.addEventListener("click", (e) => {
    const near = (sel) => e.target.closest && e.target.closest(sel);
    const sb = near("[data-slot-act]");
    if (sb) { slotAction(sb.dataset.slotAct, Number(sb.dataset.slot)); return; }
    if (near("#rbh-back")) { hideSlots(); return; }
    if (near("#rbh-backup-all")) {
      window.RBC27Saves.exportAll().then((r) => toast(r.ok ? (r.shared ? "SHARED " : "SAVED ") + r.name.toUpperCase() : String(r.reason).toUpperCase()));
      return;
    }
    const pg = near("[data-slot-page]");
    if (pg) { slotPage += Number(pg.dataset.slotPage); renderSlots(); return; }
    const kind = near("[data-kind]");
    if (kind) { showSlots(kind.dataset.kind, backups); return; }
    const tab = near("[data-tab]");
    if (tab) { setTab(tab.dataset.tab); return; }
    if (near("#rbh-switch")) { if (state.ready && slotsOn()) showSlots(activeKind()); return; }
    const on = near("[data-online]");
    if (on) { openHeadToHead(on.dataset.online); return; }
    const act = near("[data-act]");
    if (act) {
      const a = act.dataset.act;
      if (a === "continue") {
        if (!state.ready) return;
        if (ultimateModes && activeKind() === "dynasty" && state.bootRoom === RM_DETAILS && !state.hubSeen) {
          showSlots("dynasty");
          slotAction("newcoach", window.RBC27Saves.active());
        } else openDynasty(true);
      }
      else if (a === "account") window.RBC27UltimateAccount.open();
      else if (a === "options") openOptions();
      else if (a === "credits") { if (window.RBC27Credits) window.RBC27Credits.open(); }
      else if (a === "discord") window.RBC27Credits?.link(a);
      else if (a === "saves") {
        if (!state.ready) return;
        if (!slotsOn()) toast("SAVE SLOTS ARE OFF (DEBUG PANEL)");
        else showSlots(activeKind(), true);
      }
      else if (a === "trophy") {
        if (trophyOpen()) window.RBC27TrophyScreen.open();
        else toast("THE TROPHY ROOM IS COMING SOON");
      }
      else if (a === "howto") {
        // menus/how-to-play.js; if it failed to load, the tile says so.
        if (window.RBC27HowTo && typeof window.RBC27HowTo.open === "function") window.RBC27HowTo.open();
        else toast("HOW TO PLAY IS NOT AVAILABLE");
      }
      return;
    }
    const b = near("[data-mode]");
    if (b && !b.disabled) openMode(b.dataset.mode);
  });

  // While the menu is up, keys belong to it (arrows move through the buttons
  // on screen, Enter/Space pick), not to the game underneath.
  for (const type of ["keydown", "keyup", "keypress"]) {
    window.addEventListener(type, (e) => {
      if (!state.visible || window.RBC27UltimateAccount?.isOpen() || window.RBC27Journey?.current()) return;
      e.stopImmediatePropagation();
      if (type !== "keydown") return;
      const order = Array.from(root.querySelectorAll(".rbh-on button, .rbh-tabs button, .rbh-slots button, .rbh-slotbar button"))
        .filter((b) => !b.disabled && b.offsetParent !== null);
      const i = order.indexOf(document.activeElement);
      let next = -1;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") next = i < 0 ? 0 : Math.min(order.length - 1, i + 1);
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") next = i < 0 ? 0 : Math.max(0, i - 1);
      if (next >= 0) { e.preventDefault(); order[next].focus(); }
    }, true);
  }

  // -------------------------------------------------------------- watcher
  // Wait for s_startup to leave rm_master, then remember where it went.
  function tick() {
    wrapExhibitionExit();
    wrapOptionsPlaceholder();
    if (state.visible) refreshCareerCountdown();
    refreshCareerCard();
    refreshTrophyTile();
    const room = currentRoom();
    if (state.away === "options" && room !== RM_OPTIONS && room >= 0) {
      state.away = null;
      if (state.reloadAfterOptions) return location.reload();
      if (!state.visible) show();
    }
    if (room === RM_HOME) state.hubSeen = true;
    if (!state.ready && room > RM_MASTER && master()) {
      state.bootRoom = room;
      state.ready = true;
      if (state.visible) setReadyUI();
      if(collegeLocked()){lockCollege();return;}
      // Just switched save slots: skip the menu and go into that dynasty.
      let resume = false;
      try { resume = sessionStorage.getItem("rbc27-open-dynasty"); sessionStorage.removeItem("rbc27-open-dynasty"); } catch (_) {}
      if(loadingCareer){
        loadingCareer=false;
        try{sessionStorage.removeItem("rbc27-loading-career");}catch(_){}
        careerLoading.style.display="none";
        if (ultimateModes && !careerLoaded()) show();
        else openDynasty(true);
      }else if (resume && state.visible) openDynasty(true,resume==="franchise");
      try{if(sessionStorage.getItem("rbc27-college-locked")==="1"){sessionStorage.removeItem("rbc27-college-locked");toast("THIS SAVE IS UNAVAILABLE");}}catch(_){}
    }
  }
  setInterval(tick, 300);

  try {
    fetch("beta/build-info.json", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((info) => {
      if (info && $("rbh-version")) $("rbh-version").textContent = [branded ? preview.shortTitle : info.edition, info.commit && String(info.commit).slice(0, 7)].filter(Boolean).join(" • ").toUpperCase();
    }).catch(() => {});
  } catch (_) {}

  setTab("home");
  window.RBC27Home = { open: show, dynastySlots(kind="dynasty"){show();showSlots(kind);}, close: hide, tab: setTab, toast, lockCollege,
    collegeLogo: async (uid) => logoUrl((await loadTeams()).get(uid)),
    get state() { return Object.assign({}, state, { teams: undefined }); } };

  if (document.body) show();
  else document.addEventListener("DOMContentLoaded", show, { once: true });
})();
