/*
 * RBC27 HOW TO PLAY page: the controls (offense, defense) and the dynasty
 * systems, on framed pages flipped with the edge triangles.
 *
 * Open it with RBC27HowTo.open(topic?) (topic: 'offense' | 'defense' |
 * 'dynasty'). The home screen's bottom bar has a HOW TO PLAY button; the
 * home redesign's EXTRAS tile calls the same function.
 *
 * Layout (ui-kit.js stage, like the credits page): one titled frame per
 * page, plain rows inside it (gold action on the left, how on the right),
 * topic tabs in the bottom row, and a button on the right that cycles the
 * input you play with (TOUCH / KEYBOARD / CONTROLLER), like an Options
 * switch. It starts on the input this device is using.
 *
 * Why the text is written here and not read from the feature files: the
 * rules live in their owner files (offense-touch.js, defense-*.js,
 * recruit-core.js, coach-jobs.js ...), but their numbers are tuning, not
 * player-facing words. A page only shows when its feature is on
 * (RBC27.on), so the help never describes a screen the player can't reach;
 * recruiting falls back to the native Admissions text when the revamp is
 * off. When a control changes in its owner file, change its line here.
 *
 * No game hooks. Safe online (it is a menu page).
 */
(function () {
  "use strict";
  if (window.RBC27HowTo) return;

  const UI = window.RBC27UI;
  if (!UI) return;
  const at = UI.at, gp = UI.gp, esc = UI.esc;

  const INPUTS = ["touch", "keys", "pad"];
  const INPUT_NAME = { touch: "TOUCH", keys: "KEYBOARD", pad: "CONTROLLER" };
  const TOPICS = [["offense", "OFFENSE"], ["defense", "DEFENSE"], ["dynasty", "DYNASTY"]];

  // ---------------------------------------------------------- state reads
  function featureOn(id) {
    try { return !!(window.RBC27 && window.RBC27.on(id)); } catch (_) { return false; }
  }
  function setting(name) {
    try { return !!(window.RBC27Settings && window.RBC27Settings.get(name)); } catch (_) { return false; }
  }
  function guessInput() {
    try { if (window.global && window.global.gmlgamepad) return "pad"; } catch (_) {}
    try { if (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) return "touch"; } catch (_) {}
    return "keys";
  }

  // ---------------------------------------------------------- pages
  // A page: {topic, title, rows: [[action, how], ...], note?}. rows/note may
  // be functions of the input. A row whose action is "" is a full-width line.
  const OFFENSE = [
    {
      topic: "offense", title: "PASSING",
      rows: (i) => i === "pad" ? [
        ["SNAP", "Press A."],
        ["HAND OFF", "Press B at the snap."],
        ["AIM", "Hold A and point the left stick. The arc shows where the ball goes."],
        ["THROW", "Let go of A."],
      ] : [
        ["SNAP", i === "touch" ? "Touch the field." : "Click the field."],
        ["AIM", (i === "touch" ? "Keep holding and drag back." : "Hold the mouse button and drag back.") + " The arc shows where the ball goes."],
        ["THROW", "Let go. A longer drag throws deeper."],
        ...(i === "keys" ? [["PASS TYPE", "Press SPACE while aiming to cycle throw types."]] : []),
        ["QB RUN", "Slide back to where you started and let go: your QB keeps it."],
        ["HAND OFF", (i === "touch" ? "Start your touch" : "Click") + " on your running back."],
      ],
      note: "Lead your receiver, away from the closest defender.",
    },
    {
      topic: "offense", title: "RUNNING",
      rows: (i) => {
        if (i === "pad") return [
          ["STEER", "Left stick: run any way you push."],
          ["JUKE", "Flick the right stick up or down, or press BACK."],
          ["DIVE", "Flick the right stick toward the goal, or press A."],
          ["STUTTER", "Flick the right stick back."],
        ];
        if (i === "keys") return [
          ["", "Your runner goes forward on his own."],
        ].concat(featureOn("runControls") ? [
          ["STEER", "Hold I J K L to run that way."],
        ] : []).concat([
          ["JUKE", "W or S (or the up and down arrows)."],
          ["DIVE", "The key that points at the goal (A/D or left/right)."],
          ["STUTTER", "The key that points away from the goal."],
        ]);
        const drag = setting("touchStick");
        return (drag ? [
          ["STEER", "Drag any way: he runs the way you drag, and keeps going when you lift."],
        ] : [
          ["", "Your runner goes forward on his own. Quick flicks make moves:"],
        ]).concat([
          ["JUKE", "Quick flick up or down."],
          ["DIVE", drag ? "Quick flick toward the goal, or double tap." : "Quick flick toward the goal."],
          ["STUTTER", "Quick flick back."],
        ]);
      },
      note: (i) => i === "touch"
        ? (setting("touchStick") ? (featureOn("runControls") ? "DRAG TO RUN is ON, kick and punt returns too." : "DRAG TO RUN is ON (OPTIONS > GAMEPLAY).") : "Want to steer? Turn on DRAG TO RUN in OPTIONS > GAMEPLAY.")
        : i === "keys" && featureOn("runControls") ? "I J K L steer kick and punt returns too." : "Jukes in a row get weaker. Save them for a close defender.",
    },
    {
      topic: "offense", title: "POWER MOVES",
      rows: (i) => [
        ["HOW", "With a defender right in front of you, " + (i === "pad" ? "press A or flick the right stick toward the goal."
          : i === "keys" ? "press the key that points at the goal." : "flick toward the goal.")],
        ["TRUCK", "He is on his feet: time it just before contact, squared up, at full speed."],
        ["HURDLE", "He dives at you: time it just before he reaches you and jump him."],
        ["LIMIT", "Once a carry. Twice for a back with 8+ strength."],
        ["MISS", "Bad timing gets you tackled. Hit nobody and you stumble."],
      ],
      note: "No luck involved. It is all timing.",
    },
  ];

  const DEFENSE = [
    {
      topic: "defense", title: "BEFORE THE SNAP",
      rows: (i) => [
        ["PICK", i === "pad" ? "Push the stick to move between defenders, then press A."
          : (i === "touch" ? "Tap" : "Click") + " a circled defender. The play starts when you pick him."],
        ["CALL", (i === "touch" ? "Tap" : i === "pad" ? "Tap or click" : "Click") + " the CALL button to choose your coverage (next page)."],
        ["DISGUISE", "In the SHOW column next to the coverages, pick the look to show. The QB reads the look; your players lose a step getting to their real spots."],
      ],
      note: "Online, the CALL buttons close when the offense snaps.",
    },
    {
      topic: "defense", title: "COVERAGES",
      rows: () => [
        ["COVER 0", "Man to man, nobody deep, extra rushers. Big risk, big reward."],
        ["COVER 1", "Man to man with one safety deep."],
        ["COVER 2", "Two safeties split the deep field. Soft in the middle."],
        ["COVER 3", "Three deep zones. Gives up short passes, not long ones."],
        ["PREVENT", "Everyone deep. For the end of a half when they need a big play."],
      ],
    },
    {
      topic: "defense", title: "AFTER THE SNAP",
      rows: (i) => {
        if (i === "pad") return [
          ["RUN", "Left stick."],
          ["SWITCH", "A: take the next defender."],
          ["DIVE", "X: dive at the ball carrier. A miss leaves you on the ground."],
          ["JUMP", "B: jump for the ball while it is in the air."],
        ];
        if (i === "keys") return [
          ["RUN", "WASD or the arrow keys."],
          ["JUMP", "SPACE or J while the ball is in the air."],
          ["DIVE", "Double click: dive at the ball carrier. A miss leaves you on the ground."],
          ["SWITCH", "Click SWITCH (bottom left) for the defender closest to the ball."],
        ];
        return [
          ["RUN", "Drag anywhere. He runs the way you drag."],
          ["DIVE", "Double tap: dive at the ball carrier. A miss leaves you on the ground."],
          ["JUMP", "Double tap while the ball is in the air."],
          ["SWITCH", "Tap SWITCH (bottom left) for the defender closest to the ball. Tap again for the next one."],
        ];
      },
      note: (i) => i === "touch" ? "SWITCH works with a second finger while you keep running." : "",
    },
  ];

  const DYNASTY = [
    {
      topic: "dynasty", title: "RECRUITING", when: () => featureOn("recruiting"),
      rows: () => [
        ["BOARD", "ADD from RECOMMENDED or ALL to MY BOARD."],
        ["HOURS", "Spend hours weekly. THIS WEEK lists commits."],
        ["VISITS", "From week 5, host one at a home game."],
        ["WANTS", "Match what he wants: prestige, home..."],
        ["COMMITS", "From week 6, he picks a school that leads."],
        ["SIGNING", "After the season: two offer rounds, then Signing Day."],
      ],
      note: "One shared pool. AUTO RECRUIT does the weekly work.",
    },
    {
      topic: "dynasty", title: "ADMISSIONS", when: () => !featureOn("recruiting"),
      rows: () => [
        ["", "Your new class signs in Freshman Admissions, after the season."],
        ["HOURS", "Spend your recruiting hours on the prospects you want. Better facilities give more hours."],
        ["STARS", "Stars show how good a prospect is now; he grows while he is on your roster."],
        ["ROSTER", "Every school has 24 spots. Seniors leave, so plan for who is graduating."],
      ],
    },
    {
      topic: "dynasty", title: "TRANSFER PORTAL", when: () => featureOn("recruiting") && featureOn("transferPortal"),
      rows: () => [
        ["", "For two weeks before the offer rounds, players from other schools enter the portal."],
        ["OFFERS", "Recruit them with the same hours and offers as high schoolers."],
        ["READY", "Portal players have already played college football: they can help right away."],
        ["LEAVING", "A couple of your own backups may enter too."],
      ],
    },
    {
      topic: "dynasty", title: "COACH JOBS", when: () => featureOn("coachJobs"),
      rows: () => [
        ["", "At the end of the season you see the real coaching openings."],
        ["APPLY", "Apply to up to 3. Each says STRONG FIT, IN THE RUNNING or LONG SHOT."],
        ["ANSWERS", "You hear back before the other schools fill their jobs."],
        ["CHOOSE", "Take an offer, or stay where you are."],
      ],
    },
    {
      topic: "dynasty", title: "JOB SECURITY", when: () => featureOn("coachSecurity"),
      rows: () => [
        ["MANDATE", "Your AD's call: REBUILD up to TITLE OR BUST."],
        ["GOALS", "Wins, your rival, conference, postseason."],
        ["GRACE", "Build a school up: grace, then a higher bar."],
        ["SECURITY", "Rises when you beat expectations and goals."],
        ["HOT SEAT", "From week 5 a struggling coach can land on the HOT SEAT list in NEWS."],
        ["FIRED", "From year 3, too low at season end and you're out. Some school will still hire you."],
      ],
    },
    {
      topic: "dynasty", title: "REALISM",
      rows: () => [
        ["", "REALISM is the ON/OFF switch next to Difficulty on OPTIONS page 1."],
        ["MATCHUP", "The rating gap decides how hard the CPU plays. A better team plays you tougher; a weaker one is easier."],
        ["PROGRAMS", "In a dynasty, prestige counts too, and once you're ranked every team gets up for you."],
        ["COACHES", "CPU coaches play to their roster, learn your habits and manage the clock."],
        ["BASELINE", "Your Difficulty still sets how hard an even game is."],
      ],
      note: "Offline only. Head to Head games are never changed.",
    },
  ];

  const ALL = OFFENSE.concat(DEFENSE, DYNASTY);

  // ---------------------------------------------------------- styles
  const css = document.createElement("style");
  css.textContent = [
    "#rbc-howto{--rbc-ui-fill:var(--rbu-fill,#0b3069);z-index:99991;text-transform:uppercase}",
    "#rbc-howto .ht-rows{display:grid;grid-template-columns:" + gp(78) + " 1fr;column-gap:" + gp(10) + ";row-gap:" + gp(6) + ";line-height:" + gp(12) + ";align-content:start}",
    "#rbc-howto .ht-act{color:var(--rbu-gold,#e8c86a);white-space:nowrap}",
    "#rbc-howto .ht-wide{grid-column:1/-1}",
    "#rbc-howto .ht-note{color:#969aa2;line-height:" + gp(12) + ";text-align:center;display:flex;align-items:flex-end;justify-content:center}",
  ].join("");

  const root = document.createElement("div");
  root.id = "rbc-howto";
  root.className = "rbc-ui-screen";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "How to play");

  let pages = [], page = 0, input = "touch", visible = false;

  const val = (v) => (typeof v === "function" ? v(input) : v);
  function topicPages(t) { return pages.filter((p) => p.topic === t); }

  function render() {
    const p = pages[page];
    const inTopic = topicPages(p.topic), n = inTopic.indexOf(p) + 1;
    const rows = val(p.rows).map(([a, how]) => a
      ? '<div class="ht-act">' + esc(a) + "</div><div>" + esc(how) + "</div>"
      : '<div class="ht-wide">' + esc(how) + "</div>").join("");
    const note = val(p.note) || "";
    const controls = p.topic !== "dynasty";
    const tabs = TOPICS.map(([id, name], k) =>
      UI.button(name, { cls: id === p.topic ? "rbc-ui-sel" : "", attrs: { "data-act": "topic", "data-topic": id, style: at(108 + k * 92, 232, 84, 30) } })).join("");
    root.innerHTML =
      '<div class="rbc-ui-stage">' + UI.header("HOW TO PLAY") +
        '<div class="rbc-ui-frame" style="' + at(14, 44, 452, 178) + '"><div class="rbc-ui-ft"><span>' +
          esc(p.title) + (controls ? " &middot; " + INPUT_NAME[input] : "") + " (" + n + "/" + inTopic.length + ")</span></div></div>" +
        '<div class="ht-rows" style="' + at(28, 58, 424, note ? 136 : 156) + '">' + rows + "</div>" +
        (note ? '<div class="ht-note" style="' + at(28, 190, 424, 26) + '">' + esc(note) + "</div>" : "") +
        '<button type="button" class="rbc-ui-tri rbc-ui-l" data-act="prev" aria-label="Previous page" style="' + at(0, 122) + '"' + (page > 0 ? "" : " disabled") + "></button>" +
        '<button type="button" class="rbc-ui-tri rbc-ui-r" data-act="next" aria-label="Next page" style="' + at(466, 122) + '"' + (page < pages.length - 1 ? "" : " disabled") + "></button>" +
        UI.icon("back", { label: "Back", attrs: { "data-act": "back", style: at(5, 230, 32, 31) } }) +
        tabs +
        (controls ? UI.button(INPUT_NAME[input], { attrs: { "data-act": "input", "aria-label": "Controls: " + INPUT_NAME[input], style: at(380, 232, 96, 30) } }) : "") +
      "</div>";
  }

  function open(topic) {
    if (!css.isConnected) document.head.appendChild(css);
    if (!root.isConnected) document.body.appendChild(root);
    pages = ALL.filter((p) => !p.when || p.when());
    if (!visible) input = guessInput();
    const first = pages.findIndex((p) => p.topic === topic);
    page = first >= 0 ? first : 0;
    render();
    visible = true;
    root.style.display = "flex";
    const back = root.querySelector('[data-act="back"]');
    if (back) back.focus({ preventScroll: true });
  }
  function close() {
    visible = false;
    root.style.display = "none";
  }
  function flip(d) {
    const next = page + d;
    if (next < 0 || next >= pages.length) return;
    page = next;
    render();
  }

  root.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("[data-act]");
    if (!b) return;
    const act = b.dataset.act;
    if (act === "prev") flip(-1);
    else if (act === "next") flip(1);
    else if (act === "topic") { page = Math.max(0, pages.findIndex((p) => p.topic === b.dataset.topic)); render(); }
    else if (act === "input") { input = INPUTS[(INPUTS.indexOf(input) + 1) % INPUTS.length]; render(); }
    else close();
  });

  // While the page is up, keys belong to it, not the game underneath.
  for (const type of ["keydown", "keyup", "keypress"]) {
    window.addEventListener(type, (e) => {
      if (!visible) return;
      e.stopImmediatePropagation();
      if (type !== "keydown") return;
      if (e.key === "Escape" || e.key === "Backspace") { e.preventDefault(); close(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); flip(-1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); flip(1); }
    }, true);
  }

  window.RBC27HowTo = { open, close, get visible() { return visible; }, pages: () => ALL.slice() };
})();
