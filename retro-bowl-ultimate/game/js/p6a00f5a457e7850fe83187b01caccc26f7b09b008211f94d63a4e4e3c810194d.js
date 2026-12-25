/*
 * RBC27 HTML UI kit: the game's own button look for every HTML screen.
 *
 * The compiled game draws its buttons from the spr_button_* sprites
 * (spr_button_90, _74, _104, ...). Every size is the same drawing, measured
 * in game pixels (the room is 480 x 270):
 *   - a 2px white border,
 *   - corners stepped in two 1px stairs (row 0 is inset 2px, row 1 inset 1px),
 *     with one extra white pixel on the inside of each corner,
 *   - a fill tinted to the screen colour (the sprite is grey, blended at draw
 *     time; on the navy menus it comes out #05326e),
 *   - a grey (#606060) shadow down the left and along the bottom, 2px each
 *     (exact shape in SHADOW_REST below).
 * Frame 1 of the sprite is the pressed look: the face moves 2px down and 2px
 * left, onto its shadow, and the shadow is gone.
 *
 * This file is the one owner of that look. HTML screens add a class and keep
 * only their own size, spacing and colour choices:
 *   .rbc-ui-btn    a button (pressable)
 *   .rbc-ui-panel  a card or list box that is not pressed (same face, no press)
 *   .rbc-ui-on     selected / highlighted: white face, navy text
 *   .rbc-ui-ghost  locked or empty: dashed border, no fill, no shadow
 *   .rbc-ui-fields on a screen's root: its <select> and text <input> get the
 *                  same face (fields keep the browser's dropdown arrow)
 * Where the game puts that look (Dec 2026 survey of the base screens): ONLY
 * on things you can press. Information sits in frames (same white line, no
 * shadow, title in the top line), lists are plain text rows inside one
 * frame, and pickers are grids of buttons (Exhibition > CHANGE TEAM) or a
 * button that cycles its value (Options). Classes for that:
 *   .rbc-ui-screen  a full-screen page in the screen colour (--rbc-ui-fill)
 *   .rbc-ui-stage   the 480 x 270 game-pixel box inside it, fitted like the
 *                   canvas; children use RBC27UI.at(x, y, w, h) for position
 *   .rbc-ui-frame   an info frame (no shadow); its title goes in a child
 *                   .rbc-ui-ft (centred in the top line) or .rbc-ui-ft.rbc-ui-cols
 *                   (column labels placed along the line, each a <span>)
 *   .rbc-ui-row     one plain list row (15.5 game px, like League lists)
 *   .rbc-ui-sel     selected tab: grey face (League CONFERENCE, Yearbook)
 *   .rbc-ui-pick    picked choice: gold face (team picker FBS / SEC)
 *   .rbc-ui-off     disabled: near-black face (League PAGE UP), grey text
 *   .rbc-ui-tile    a team tile: set --rbc-ui-fill to the school colour
 *   .rbc-ui-card    a player card (position colour top, grey body)
 *   .rbc-ui-bar     a bar: black track, child <i style="width:N%"> = fill
 *   .rbc-ui-tri     paging triangle at the screen edge (.rbc-ui-l / .rbc-ui-r)
 *   .rbc-ui-dim / .rbc-ui-gold / .rbc-ui-good / .rbc-ui-bad   text colours
 * Helpers: RBC27UI.header(title, {coin, right}) = the title row (title
 * centered, coin pill left, pill right); RBC27UI.icon(name)
 * = the square icon buttons (back, home, next, close, options);
 * RBC27UI.stars(n, cls) = star rating; RBC27UI.at(x, y, w, h) = style.
 * Colours are inherited CSS variables, so a screen sets them once on its root
 * (or per element): --rbc-ui-fill (face; set it to the screen background, as
 * the game does), --rbc-ui-line (border), --rbc-ui-shadow, --rbc-ui-ink (text)
 * and --rbc-ui-on-ink (text on a selected, white face).
 *
 * How it is built, on the element itself (no wrapper, no pseudo-element, so
 * it also works on <select>/<input> and on scrolling boxes): the white frame
 * and inner corner pixels are background layers (one rasterizer, so they
 * line up), the drop shadow is a box-shadow, and one clip-path polygon
 * that traces the outline of the face AND its shadow together. The polygon
 * cuts both the face's corners and the shadow's corners into stairs. Because clip-path
 * would also cut off an outline, focus shows as a gold border instead.
 * Why not a real CSS border: browsers round border widths down to whole
 * pixels (2.9px becomes 2px on a phone), which made the frame thinner and
 * sharper than the canvas buttons. A background layer keeps the exact width.
 *
 * --rbc-gp is one game pixel in CSS pixels: the same scale the canvas is
 * fitted at (min of width/480 and height/270), rounded to whole device
 * pixels, so HTML buttons have the same frame and shadow thickness as the
 * native buttons drawn on the canvas.
 *
 * Click sound: the game's buttons play snd_click when released (every
 * obj_button*, checkbox and list Step does it, only when Options > SOUND FX
 * is on). HTML screens are plain DOM, so they never ran that code and were
 * silent. This file owns the sound for all of them: one listener on window,
 * in the capture phase (so a screen's stopPropagation can't swallow it),
 * plays the same sound for a real (isTrusted) click on anything pressable
 * (CLICKABLE below). Disabled buttons, .rbc-ui-off, [data-rbc-silent] and
 * the debug overlay stay quiet. RBC27UI.click() plays it from code.
 *
 * Load order: a plain (not deferred) script in <head>, so the style exists
 * before any screen is built. Native controller input hooks install after
 * parsing; they are inert when no HTML screen owns input.
 */
(function () {
  "use strict";
  if (window.RBC27UI) return;

  var STYLE_ID = "rbc27-ui-kit";
  // Outline of the face (0..W x 0..H) plus its shadow (shifted -2,+2), in
  // game pixels; W/H are the element's border box. Clockwise from the face's
  // top-left stairs. Pressed buttons have no shadow, so they use FACE only.
  function pt(x, y) {
    function v(n, edge) {
      if (!edge && !n) return "0";
      var base = edge ? "100%" : "0px";
      return n ? "calc(" + base + " + var(--rbc-gp)*" + n + ")" : base;
    }
    return v(x[1], x[0]) + " " + v(y[1], y[0]);
  }
  var L = function (n) { return [false, n]; }, R = function (n) { return [true, n]; };
  var FACE_TOP = [
    pt(L(2), L(0)), pt(R(-2), L(0)), pt(R(-2), L(1)), pt(R(-1), L(1)), pt(R(-1), L(2)), pt(R(0), L(2)),
    pt(R(0), R(-2)), pt(R(-1), R(-2)), pt(R(-1), R(-1)), pt(R(-2), R(-1)), pt(R(-2), R(0)),
  ];
  var FACE_REST = [
    pt(L(2), R(0)), pt(L(2), R(-1)), pt(L(1), R(-1)), pt(L(1), R(-2)), pt(L(0), R(-2)),
    pt(L(0), L(2)), pt(L(1), L(2)), pt(L(1), L(1)), pt(L(2), L(1)),
  ];
  // The shadow is a box-shadow (the box moved 2px left and 2px down); this
  // polygon then carves it to the sprite's exact shape: it starts 4px below
  // the top with a 1px step, runs 2px wide down the left and 2px deep along
  // the bottom, and ends with 1px steps at both bottom corners. The polygon
  // runs a pixel clear of the shadow's long edges so it never trims them.
  var SHADOW_REST = [
    pt(R(-2), R(1)), pt(R(-3), R(1)), pt(R(-3), R(3)),
    pt(L(0), R(3)), pt(L(0), R(1)), pt(L(-1), R(1)), pt(L(-1), R(0)), pt(L(-3), R(0)),
    pt(L(-3), L(5)), pt(L(-1), L(5)), pt(L(-1), L(4)), pt(L(0), L(4)),
    pt(L(0), L(2)), pt(L(1), L(2)), pt(L(1), L(1)), pt(L(2), L(1)),
  ];
  var WITH_SHADOW = "polygon(" + FACE_TOP.concat(SHADOW_REST).join(",") + ")";
  var FACE = "polygon(" + FACE_TOP.concat(FACE_REST).join(",") + ")";

  var g = "var(--rbc-gp)";
  var g2 = "calc(var(--rbc-gp)*2)";
  var g3 = "calc(var(--rbc-gp)*3)";
  function sq(c) { return "linear-gradient(" + c + "," + c + ") "; }
  var LINE = "var(--rbc-ui-line,#fff)";
  var SHADOW = "calc(var(--rbc-gp)*-2) " + g2 + " 0 var(--rbc-ui-shadow,#606060)";
  // Frame = four 2px bars along the edges plus a 3x3 white square in each
  // corner (2px frame + the 1px inner corner pixel); clip-path steps the
  // outside. Background sizes keep fractional widths (CSS border widths,
  // and border-image widths, get rounded down to whole pixels).
  // The face's bottom-left notch sits on the shadow: in game it shows one
  // shadow pixel and two darker #2f2f2f pixels. It is inside the element's
  // box, where a box-shadow never paints, so it is a background tile, drawn
  // only while the shadow is.
  // One 2x2 tile anchored bottom-left (the same anchor as the corner square,
  // so they line up): quadrants clockwise from top-right = frame white,
  // dark, shadow, dark.
  var NOTCH = ["conic-gradient(" + LINE + " 0 25%,var(--rbc-ui-shadow-dark,#2f2f2f) 0 50%," +
    "var(--rbc-ui-shadow,#606060) 0 75%,var(--rbc-ui-shadow-dark,#2f2f2f) 0) left bottom / " + g2 + " " + g2 + " no-repeat"];
  function face(fill, shadowed) {
    var c = " / " + g3 + " " + g3 + " no-repeat";
    return (shadowed ? NOTCH : []).concat([
      sq(LINE) + "left top / 100% " + g2 + " no-repeat", sq(LINE) + "left bottom / 100% " + g2 + " no-repeat",
      sq(LINE) + "left top / " + g2 + " 100% no-repeat", sq(LINE) + "right top / " + g2 + " 100% no-repeat",
      sq(LINE) + "left top" + c, sq(LINE) + "right top" + c, sq(LINE) + "left bottom" + c, sq(LINE) + "right bottom" + c,
      fill,
    ]).join(",");
  }
  // Info frame: the same 2px line as a button, corners stepped once (row 0
  // inset 2px, row 1 inset 1px, no inner pixel), no fill and no shadow.
  // Background layers again, so the width is exact and nothing is clipped
  // (the frame title sits across the top line).
  var FRAME = [
    sq(LINE) + "left " + g2 + " top 0 / calc(100% - " + g2 + " * 2) " + g + " no-repeat",
    sq(LINE) + "left " + g + " top " + g + " / calc(100% - " + g2 + ") " + g + " no-repeat",
    sq(LINE) + "left " + g2 + " bottom 0 / calc(100% - " + g2 + " * 2) " + g + " no-repeat",
    sq(LINE) + "left " + g + " bottom " + g + " / calc(100% - " + g2 + ") " + g + " no-repeat",
    sq(LINE) + "left 0 top " + g2 + " / " + g + " calc(100% - " + g2 + " * 2) no-repeat",
    sq(LINE) + "left " + g + " top " + g + " / " + g + " calc(100% - " + g2 + ") no-repeat",
    sq(LINE) + "right 0 top " + g2 + " / " + g + " calc(100% - " + g2 + " * 2) no-repeat",
    sq(LINE) + "right " + g + " top " + g + " / " + g + " calc(100% - " + g2 + ") no-repeat",
  ].join(",");
  var FIELDS = ".rbc-ui-fields select,.rbc-ui-fields input:not([type=checkbox]):not([type=radio]):not([type=range])";
  var K = ".rbc-ui-btn,.rbc-ui-panel," + FIELDS;

  var CSS = [
    "@font-face{font-family:RBCOperator8;src:url('beta/PixelOperator8-Bold.woff2') format('woff2');font-display:swap}",
    ":root{--rbc-gp:max(1.25px,min(100vw / 480,100vh / 270))}",
    "@supports (height:100dvh){:root{--rbc-gp:max(1.25px,min(100vw / 480,100dvh / 270))}}",
    K + "{box-sizing:border-box;border:0;border-radius:0;outline:none;",
    "color:var(--rbc-ui-ink,#fff);background:" + face("var(--rbc-ui-fill,var(--rbu-fill,#05326e))", true) + ";",
    "background-origin:border-box;background-clip:border-box;box-shadow:" + SHADOW + ";clip-path:" + WITH_SHADOW + "}",
    ".rbc-ui-btn{appearance:none;-webkit-appearance:none;font:inherit;cursor:pointer;margin:0;",
    "touch-action:manipulation;-webkit-tap-highlight-color:transparent}",
    // Pressed = sprite frame 1: onto the shadow, shadow gone.
    ".rbc-ui-btn:active:not(:disabled):not(.rbc-ui-ghost){transform:translate(calc(var(--rbc-gp)*-2)," + g2 + ");background:" + face("var(--rbc-ui-fill,var(--rbu-fill,#05326e))", false) + ";box-shadow:none;clip-path:" + FACE + "}",
    // Focus: a gold ring just inside the white frame.
    ".rbc-ui-btn:focus-visible{--rbc-ui-line:#ffd84a}",
    ".rbc-ui-screen [data-rbc-pad-focus]{--rbc-ui-line:#ffd84a;outline:calc(var(--rbc-gp)*2) solid #ffd84a;outline-offset:calc(var(--rbc-gp)*-3)}",
    ".rbc-ui-screen [data-rbc-pad-focus]:not(.rbc-ui-btn){box-shadow:inset 0 0 0 calc(var(--rbc-gp)*2) #ffd84a}",
    ".rbc-ui-btn:disabled{cursor:default;opacity:.5}",
    ".rbc-ui-fields input{-webkit-appearance:none;appearance:none}",
    ".rbc-ui-fields select:focus,.rbc-ui-fields input:focus{--rbc-ui-line:#ffd84a}",
    ".rbc-ui-btn.rbc-ui-on,.rbc-ui-panel.rbc-ui-on{color:var(--rbc-ui-on-ink,var(--rbu-fill,#05326e));background:" + face("var(--rbc-ui-line,#fff)", true) + "}",
    ".rbc-ui-btn.rbc-ui-ghost,.rbc-ui-panel.rbc-ui-ghost{border:" + g2 + " dashed var(--rbc-ui-line,#fff);background:transparent;box-shadow:none;clip-path:" + FACE + "}",
    // Panels are information, not buttons: no drop shadow (the game only
    // shadows what you can press).
    ".rbc-ui-panel{box-shadow:none;clip-path:" + FACE + ";background:" + face("var(--rbc-ui-fill,var(--rbu-fill,#05326e))", false) + "}",
    // ---- Native screen grammar (see the comment at the top) ----
    ".rbc-ui-screen{position:fixed;inset:0;display:none;align-items:center;justify-content:center;overflow:hidden;" +
      "background:var(--rbc-ui-fill,var(--rbu-fill,#0b3069));color:#fff;font-family:RBCOperator8,monospace;font-size:calc(var(--rbc-gp)*8);line-height:1;" +
      "-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}",
    ".rbc-ui-screen *{box-sizing:border-box}",
    ".rbc-ui-stage{position:relative;flex:none;width:calc(var(--rbc-gp)*480);height:calc(var(--rbc-gp)*270)}",
    ".rbc-ui-stage>*{position:absolute}",
    ".rbc-ui-stage .rbc-ui-btn{display:flex;align-items:center;justify-content:center;text-align:center;padding:0;font-size:calc(var(--rbc-gp)*8);line-height:calc(var(--rbc-gp)*10);letter-spacing:calc(var(--rbc-gp)*.5)}",
    // Centered title with optional corner pills.
    ".rbc-ui-head{left:0;right:0;top:calc(var(--rbc-gp)*5);height:calc(var(--rbc-gp)*22);display:flex;align-items:center;justify-content:center}",
    ".rbc-ui-head h1{margin:0;font-weight:normal;font-size:calc(var(--rbc-gp)*16);letter-spacing:calc(var(--rbc-gp)*1);white-space:nowrap}",
    ".rbc-ui-pill{top:calc(var(--rbc-gp)*8);height:calc(var(--rbc-gp)*16);min-width:calc(var(--rbc-gp)*48);padding:0 calc(var(--rbc-gp)*6);display:flex;align-items:center;justify-content:center;gap:calc(var(--rbc-gp)*3);white-space:nowrap}",
    ".rbc-ui-pill img{width:calc(var(--rbc-gp)*9);height:calc(var(--rbc-gp)*9);image-rendering:pixelated}",
    // Frame: 2px line, corners stepped (row 0 inset 2, row 1 inset 1), no fill, no shadow.
    ".rbc-ui-frame{background:" + FRAME + "}",
    ".rbc-ui-ft{position:absolute;left:0;right:0;top:calc(var(--rbc-gp)*-3);display:flex;justify-content:center;pointer-events:none;white-space:nowrap}",
    ".rbc-ui-ft>span{background:var(--rbc-ui-fill,var(--rbu-fill,#0b3069));padding:0 calc(var(--rbc-gp)*3)}",
    ".rbc-ui-ft.rbc-ui-cols{display:block}.rbc-ui-ft.rbc-ui-cols>span{position:absolute;padding:0 calc(var(--rbc-gp)*2)}",
    ".rbc-ui-row{display:flex;align-items:center;height:calc(var(--rbc-gp)*15.5);white-space:nowrap}",
    ".rbc-ui-row>*{flex:none;overflow:hidden;text-overflow:clip}",
    ".rbc-ui-row.rbc-ui-tap{cursor:pointer}",
    // Button states: grey = selected tab, gold = picked, near-black = disabled.
    ".rbc-ui-btn.rbc-ui-sel{--rbc-ui-fill:#969aa2}",
    ".rbc-ui-btn.rbc-ui-pick{--rbc-ui-fill:#b59e65}",
    ".rbc-ui-btn.rbc-ui-off,.rbc-ui-btn.rbc-ui-off:disabled{--rbc-ui-fill:#1f1f1f;color:#8a8a8a;opacity:1;cursor:default}",
    ".rbc-ui-btn.rbc-ui-off:active{transform:none}",
    ".rbc-ui-dim{color:#969aa2}.rbc-ui-gold{color:var(--rbu-gold,#e8c86a)}.rbc-ui-good{color:#7fe08a}.rbc-ui-bad{color:#ff6a6a}",
    // Dim text is the selected face's own grey: darken it on a selected button.
    ".rbc-ui-sel .rbc-ui-dim{color:#3c3f44}",
    // Team tile (Exhibition team picker): school colour face, name, O/D stars.
    ".rbc-ui-tile{flex-direction:column;gap:calc(var(--rbc-gp)*2);line-height:1.1!important;text-shadow:calc(var(--rbc-gp)*.5) calc(var(--rbc-gp)*.5) 0 rgba(0,0,0,.6)}",
    ".rbc-ui-tile.rbc-ui-mark{--rbc-ui-line:#e8c86a}",
    ".rbc-ui-stars{display:inline-flex;white-space:nowrap;letter-spacing:0;color:#ffe14a;font-size:calc(var(--rbc-gp)*9);line-height:1}",
    ".rbc-ui-stars b{display:inline-block;width:.8em;text-align:center;font-weight:normal}.rbc-ui-stars b.h{opacity:.4}",
    ".rbc-ui-stars.o{color:#5cc8ff}.rbc-ui-stars.d{color:#ff5050}",
    ".rbc-ui-tile .rbc-ui-stars{text-shadow:1px 0 #000,-1px 0 #000,0 1px #000,0 -1px #000}",
    // Player card (Admissions / Roster): position colour top, grey body.
    ".rbc-ui-card{background:#555;box-shadow:0 0 0 var(--rbc-gp) #fff,calc(var(--rbc-gp)*-2) calc(var(--rbc-gp)*2) 0 var(--rbc-gp) #606060;text-align:center;cursor:pointer;overflow:hidden}",
    ".rbc-ui-card:active{transform:translate(calc(var(--rbc-gp)*-2),calc(var(--rbc-gp)*2));box-shadow:0 0 0 var(--rbc-gp) #fff}",
    ".rbc-ui-card>.top{position:relative;height:calc(var(--rbc-gp)*38);background:repeating-linear-gradient(135deg,var(--pos,#5cc8ff) 0 calc(var(--rbc-gp)*6),var(--pos2,#57bcf0) 0 calc(var(--rbc-gp)*12))}",
    ".rbc-ui-card>.top>b{position:absolute;left:calc(var(--rbc-gp)*3);top:calc(var(--rbc-gp)*3);font-weight:normal;font-size:calc(var(--rbc-gp)*8)}",
    ".rbc-ui-card>.top em{position:absolute;right:calc(var(--rbc-gp)*3);top:calc(var(--rbc-gp)*3);font-style:normal}",
    ".rbc-ui-card>.top .big{position:absolute;left:0;right:0;bottom:calc(var(--rbc-gp)*4);font-size:calc(var(--rbc-gp)*16)}",
    ".rbc-ui-card>.top .rbc-ui-stars{position:absolute;left:0;right:0;bottom:calc(var(--rbc-gp)*3)}.rbc-ui-card>.ln{white-space:nowrap}",
    ".rbc-ui-card>.nm{margin-top:calc(var(--rbc-gp)*4)}.rbc-ui-card>.st{margin-top:calc(var(--rbc-gp)*3)}.rbc-ui-card>.ln{margin-top:calc(var(--rbc-gp)*4)}",
    // Bar: black track, grey (or set) fill.
    ".rbc-ui-bar{background:#000;border:var(--rbc-gp) solid #000}.rbc-ui-bar>i{display:block;height:100%;background:var(--rbc-ui-barfill,#969aa2)}",
    // Paging triangles.
    ".rbc-ui-tri{width:calc(var(--rbc-gp)*14);height:calc(var(--rbc-gp)*24);border:0;padding:0;background:transparent;cursor:pointer;-webkit-tap-highlight-color:transparent}",
    ".rbc-ui-tri::after{content:'';position:absolute;top:calc(var(--rbc-gp)*3);border-top:calc(var(--rbc-gp)*9) solid transparent;border-bottom:calc(var(--rbc-gp)*9) solid transparent}",
    ".rbc-ui-tri.rbc-ui-r::after{left:calc(var(--rbc-gp)*3);border-left:calc(var(--rbc-gp)*8) solid #fff}",
    ".rbc-ui-tri.rbc-ui-l::after{right:calc(var(--rbc-gp)*3);border-right:calc(var(--rbc-gp)*8) solid #fff}",
    ".rbc-ui-tri:disabled{visibility:hidden}",
    // Game sprites (see sprites() below): once they are cut from the game's
    // texture pages the root gets separate readiness classes for each sprite group.
    ".rbc-spr-star .rbc-ui-stars b:not(.h),.rbc-spr-half .rbc-ui-stars b.h{color:transparent;width:1em;height:1em;margin-right:-.112em;position:relative;top:-.15em;background:var(--rbc-spr-star) 0 0/100% 100% no-repeat;image-rendering:pixelated;text-shadow:none}",
    ".rbc-spr-half .rbc-ui-stars b.h{opacity:1;background-image:var(--rbc-spr-half)}",
    ".rbc-spr-star .rbc-ui-stars.o b:not(.h){background-image:var(--rbc-spr-star-o)}.rbc-spr-half .rbc-ui-stars.o b.h{background-image:var(--rbc-spr-half-o)}",
    ".rbc-spr-star .rbc-ui-stars.d b:not(.h){background-image:var(--rbc-spr-star-d)}.rbc-spr-half .rbc-ui-stars.d b.h{background-image:var(--rbc-spr-half-d)}",
    ".rbc-ui-arr{font-style:normal}",
    ".rbc-spr-arrow .rbc-ui-arr{display:inline-block;color:transparent;overflow:hidden;width:calc(var(--rbc-gp)*11);height:calc(var(--rbc-gp)*6);vertical-align:calc(var(--rbc-gp)*.5);background:var(--rbc-spr-up-good) 0 0/100% 100% no-repeat;image-rendering:pixelated}",
    ".rbc-spr-arrow .rbc-ui-arr.dn{background-image:var(--rbc-spr-dn-bad)}",
    ".rbc-spr-page .rbc-ui-tri::after{border:0;width:calc(var(--rbc-gp)*8);height:calc(var(--rbc-gp)*15);top:calc(var(--rbc-gp)*4.5);background:var(--rbc-spr-tri-r) 0 0/100% 100% no-repeat;image-rendering:pixelated}",
    ".rbc-spr-page .rbc-ui-tri.rbc-ui-l::after{background-image:var(--rbc-spr-tri-l)}",
    ".rbc-ui-icon svg{width:calc(var(--rbc-gp)*17);height:calc(var(--rbc-gp)*18);fill:currentColor;shape-rendering:crispEdges}",
  ].join("");

  function install(doc) {
    doc = doc || document;
    if (doc.getElementById(STYLE_ID)) return;
    var s = doc.createElement("style");
    s.id = STYLE_ID;
    s.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(s);
  }

  function esc(v) {
    return String(v).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  // Markup helper for new screens: RBC27UI.button("OFFER", {cls: "big", attrs: {"data-act": "offer"}}).
  // label is HTML (callers escape their own text with RBC27UI.esc).
  function button(label, opts) {
    opts = opts || {};
    var attrs = opts.attrs || {};
    var a = "";
    Object.keys(attrs).forEach(function (k) { a += " " + k + '="' + esc(attrs[k]) + '"'; });
    return '<button type="button" class="rbc-ui-btn' + (opts.cls ? " " + opts.cls : "") + '"' + a + ">" + label + "</button>";
  }


  // ---- Helpers for native-style screens ----
  var COIN = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAkAAAAJCAYAAADgkQYQAAAAmklEQVR42mWPsQ3CQBAEZ99vIYEFohbI6YBSiKmLDnCMu3GAsP1L8LYfiU1ug9nbO7FqZ2IF0wQBSB/wIAABsDna7xtwKhmuSDUwSLCxff8DFkkRMvQw2pvqYBujxoRt9kRHSHMm4bHP1j1O0LWARCgVRrH5qckzBIjLDU4Ffz2LT9NEgEH5i6yuLcD5EoC0LAVUG88969pRAF94IDtUSJwS/QAAAABJRU5ErkJggg==";
  function gp(n) { return "calc(var(--rbc-gp)*" + n + ")"; }
  // Position in game pixels (the stage is 480 x 270).
  function at(x, y, w, h) {
    return "left:" + gp(x) + ";top:" + gp(y) + (w != null ? ";width:" + gp(w) : "") + (h != null ? ";height:" + gp(h) : "");
  }
  // Title row. o.coin = number for the coin pill (left), o.right = text for
  // the right pill.
  function header(title, o) {
    o = o || {};
    var h = '<div class="rbc-ui-head"><h1>' + title + "</h1></div>";
    if (o.coin != null) h += '<div class="rbc-ui-panel rbc-ui-pill" style="left:' + gp(8) + '">' + esc(o.coin) + ' <img src="' + COIN + '" alt=""></div>';
    if (o.right != null) h += '<div class="rbc-ui-panel rbc-ui-pill" style="right:' + gp(8) + '">' + o.right + "</div>";
    return h;
  }
  // Glyphs traced from the game's icon buttons (game pixels).
  var ICONS = {
    back: [16, 15, "M6 0h2v1h-2zM5 1h3v1h-3zM4 2h4v1h-4zM3 3h5v1h-5zM2 4h6v1h-6zM1 5h15v1h-15zM0 6h16v3h-16zM1 9h15v1h-15zM2 10h6v1h-6zM3 11h5v1h-5zM4 12h4v1h-4zM5 13h3v1h-3zM6 14h2v1h-2z"],
    next: [16, 15, "M8 0h2v1h-2zM8 1h3v1h-3zM8 2h4v1h-4zM8 3h5v1h-5zM8 4h6v1h-6zM0 5h15v1h-15zM0 6h16v3h-16zM0 9h15v1h-15zM8 10h6v1h-6zM8 11h5v1h-5zM8 12h4v1h-4zM8 13h3v1h-3zM8 14h2v1h-2z"],
    home: [17, 18, "M7 0h3v1h-3zM6 1h5v1h-5zM5 2h7v1h-7zM4 3h9v1h-9zM3 4h11v1h-11zM2 5h13v1h-13zM1 6h15v1h-15zM0 7h17v5h-17zM0 12h6v6h-6zM11 12h6v6h-6z"],
    close: [15, 15, "M0 0h3v1h-3zM12 0h3v1h-3zM0 1h4v1h-4zM11 1h4v1h-4zM0 2h5v1h-5zM10 2h5v1h-5zM1 3h5v1h-5zM9 3h5v1h-5zM2 4h5v1h-5zM8 4h5v1h-5zM3 5h9v1h-9zM4 6h7v1h-7zM5 7h5v1h-5zM4 8h7v1h-7zM3 9h9v1h-9zM2 10h5v1h-5zM8 10h5v1h-5zM1 11h5v1h-5zM9 11h5v1h-5zM0 12h5v1h-5zM10 12h5v1h-5zM0 13h4v1h-4zM11 13h4v1h-4zM0 14h3v1h-3zM12 14h3v1h-3z"],
    options: [17, 17, "M9 0h4v1h-4zM8 1h5v1h-5zM7 2h6v1h-6zM7 3h3v3h-3zM14 4h3v3h-3zM7 6h4v1h-4zM6 7h11v1h-11zM5 8h11v1h-11zM4 9h11v1h-11zM3 10h7v1h-7zM2 11h7v1h-7zM1 12h7v1h-7zM0 13h7v1h-7zM0 14h6v1h-6zM1 15h4v1h-4zM2 16h2v1h-2z"]
  };
  // A square icon button (32 x 31 game px, like the game's), placed with
  // at(); attrs as in button().
  function icon(name, opts) {
    opts = opts || {};
    var g = ICONS[name] || ICONS.back;
    var svg = '<svg viewBox="0 0 ' + g[0] + " " + g[1] + '" style="width:' + gp(g[0]) + ";height:" + gp(g[1]) + '" aria-hidden="true"><path d="' + g[2] + '"/></svg>';
    return button(svg, {cls: "rbc-ui-icon" + (opts.cls ? " " + opts.cls : ""), attrs: Object.assign({"aria-label": opts.label || name, style: opts.style || ""}, opts.attrs || {})});
  }
  // Star rating: n may end in .5; cls 'o' (blue, offense) or 'd' (red, defense).
  function stars(n, cls) {
    n = Number(n) || 0;
    var s = "", f = Math.floor(n);
    for (var i = 0; i < f; i++) s += "<b>★</b>";
    if (n - f >= 0.5) s += '<b class="h">★</b>';
    return '<span class="rbc-ui-stars' + (cls ? " " + cls : "") + '">' + s + "</span>";
  }

  // Up / down mark (▲ green, ▼ red): the game's triangle sprite once loaded.
  function arrow(up) {
    return up ? '<i class="rbc-ui-arr up rbc-ui-good">&#9650;</i>' : '<i class="rbc-ui-arr dn rbc-ui-bad">&#9660;</i>';
  }

  // ---- Game sprites ---------------------------------------------------------
  // Stars, the up/down mark and the paging triangles come from the game's own
  // sprites: cut from its texture pages (JSON_game.Sprites / TPageEntries,
  // already loaded by RetroBowl.js), tinted the way the game blends them
  // (multiply, so a white sprite takes the colour), outlined in black like the
  // game's card stars, and handed to CSS as data URLs. Nothing is copied into
  // the repo.
  var TINT = {gold: [255, 255, 0], o: [92, 200, 255], d: [255, 80, 80], good: [127, 224, 138], bad: [255, 106, 106], white: [255, 255, 255]};
  function frameOf(name, frame) {
    var J = window.JSON_game;
    if (!J || !J.Sprites || !J.TPageEntries) return null;
    for (var i = 0; i < J.Sprites.length; i++) {
      var sp = J.Sprites[i];
      if (sp && sp.pName === name) return J.TPageEntries[sp.TPEntryIndex[frame || 0]] || null;
    }
    return null;
  }
  // e = a TPage entry; crop = [x, y, w, h] inside the sprite frame (optional);
  // turn = rotate a quarter turn (1 = clockwise, -1 = anticlockwise);
  // pad = black outline width (0 = none).
  function cut(pages, e, o) {
    var w = e.ow, h = e.oh, src = document.createElement("canvas");
    src.width = w; src.height = h;
    var g = src.getContext("2d");
    g.drawImage(pages[e.tp], e.x, e.y, e.w, e.h, e.XOffset, e.YOffset, e.w, e.h);
    var c = o.crop || [0, 0, w, h], turn = o.turn || 0, pad = o.pad || 0;
    var cw = turn ? c[3] : c[2], ch = turn ? c[2] : c[3];
    var out = document.createElement("canvas");
    out.width = cw + pad * 2; out.height = ch + pad * 2;
    var d = out.getContext("2d"), t = TINT[o.tint] || TINT.white;
    var px = g.getImageData(c[0], c[1], c[2], c[3]).data, img = d.createImageData(out.width, out.height);
    var put = function (x, y, r, gg, b, a) { var k = (y * out.width + x) * 4; img.data[k] = r; img.data[k + 1] = gg; img.data[k + 2] = b; img.data[k + 3] = a; };
    var on = [];
    for (var y = 0; y < c[3]; y++) for (var x = 0; x < c[2]; x++) {
      var k = (y * c[2] + x) * 4;
      if (px[k + 3] < 128) continue;
      var X = turn === 1 ? c[3] - 1 - y : turn === -1 ? y : x, Y = turn === 1 ? x : turn === -1 ? c[2] - 1 - x : y;
      on.push([X + pad, Y + pad, px[k] * t[0] / 255, px[k + 1] * t[1] / 255, px[k + 2] * t[2] / 255]);
    }
    if (pad) on.forEach(function (p) {
      for (var dy = -pad; dy <= pad; dy++) for (var dx = -pad; dx <= pad; dx++) put(p[0] + dx, p[1] + dy, 0, 0, 0, 255);
    });
    on.forEach(function (p) { put(p[0], p[1], p[2], p[3], p[4], 255); });
    d.putImageData(img, 0, 0);
    return 'url("' + out.toDataURL() + '")';
  }
  var spritesTried = false;
  function sprites() {
    if (spritesTried) return;
    var J = window.JSON_game, star = frameOf("spr_star"), half = frameOf("spr_star_rating", 1), tri = frameOf("spr_arrowR3"),
      triR = frameOf("spr_arrowR2"), triL = frameOf("spr_arrowL2");
    if (!J || !J.Textures || !star) return;
    spritesTried = true;
    // Where the game loaded its texture pages from. The live build runs the
    // game scripts from blob: URLs, so a script's src is no base for them:
    // use the address the game actually fetched, else html5game/ beside the page.
    var pageUrl = function (name) {
      var hit = (window.performance && performance.getEntriesByType ? performance.getEntriesByType("resource") : [])
        .filter(function (r) { return String(r.name).split("?")[0].slice(-name.length - 1) === "/" + name; })[0];
      return hit ? hit.name : new URL("html5game/" + name, document.baseURI).href;
    };
    var root = document.documentElement, pages = {};
    function set(name, frame, options) {
      root.style.setProperty("--rbc-spr-" + name, cut(pages, frame, options));
    }
    function ratings(name, frame, crop) {
      ["gold", "o", "d"].forEach(function (color) {
        var suffix = color === "gold" ? "" : "-" + color;
        set(name + suffix, frame, {tint: color, pad: 1, crop: crop});
      });
    }
    var jobs = [
      {name: "star", frames: [star], draw: function () { ratings("star", star); }},
      {name: "half", frames: [half], draw: function () { ratings("half", half, [0, 0, 7, 7]); }},
      {name: "arrow", frames: [tri], draw: function () {
        set("up-good", tri, {tint: "good", turn: -1, crop: [0, 1, 6, 11]});
        set("dn-bad", tri, {tint: "bad", turn: 1, crop: [0, 1, 6, 11]});
      }},
      {name: "page", frames: [triR, triL], draw: function () {
        set("tri-r", triR, {});
        set("tri-l", triL, {});
      }}
    ].filter(function (job) { return job.frames.every(Boolean); });
    var ready = 0;
    var need = new Set(jobs.flatMap(function (job) {
      return job.frames.map(function (frame) { return frame.tp; });
    }));
    need.forEach(function (tp) {
      var im = new Image();
      im.onload = function () {
        pages[tp] = im;
        jobs = jobs.filter(function (job) {
          if (!job.frames.every(function (frame) { return pages[frame.tp]; })) return true;
          try {
            job.draw();
            root.classList.add("rbc-spr-" + job.name);
            if (++ready === 4) root.classList.add("rbc-spr");
          } catch (err) { console.warn("[RBC27 ui-kit] game sprites unavailable", job.name, err); }
          return false;
        });
      };
      im.onerror = function () { console.warn("[RBC27 ui-kit] texture page did not load", tp); };
      im.src = pageUrl(J.Textures[tp]);
    });
  }
  (function waitForGame(n) {
    sprites();
    if (!spritesTried && n < 600) setTimeout(function () { waitForGame(n + 1); }, 500);
  })(0);

  // Snap one game pixel to whole device pixels, so frame, stairs and shadow
  // land on the screen's pixel grid (crisp, no blurred seams). The CSS value
  // above is the fallback until this runs.
  function snap() {
    var w = window.innerWidth, h = window.innerHeight;
    if (window.visualViewport) { w = window.visualViewport.width || w; h = window.visualViewport.height || h; }
    var dpr = window.devicePixelRatio || 1;
    var fit = Math.min(w / 480, h / 270);
    // Round DOWN: rounding up made the 480 x 270 stage bigger than the window
    // (a 1280 x 720 desktop window got 3 px per game px = 1440 x 810), which
    // cut off both sides of the home screen. If rounding down would shrink it
    // by more than a tenth (low-DPI desktops), use the exact fit instead.
    var exact = fit * dpr, dev = Math.max(1, Math.floor(exact));
    if (exact >= 1 && (exact - dev) / exact > 0.1) dev = exact;
    document.documentElement.style.setProperty("--rbc-gp", dev / dpr + "px");
  }

  // ---- Click sound (see the header) ----
  var SND_CLICK = 0x02000006; // snd_click, the sound obj_button plays
  var CLICKABLE = "button, a[href], select, label, [role=button], .rbc-ui-btn, .rbc-ui-tri, " +
    "[data-act], [data-tab], [data-rc], [data-pick], [data-nc], [data-jb], [data-ts], [data-device]";
  var SILENT = "[disabled], [aria-disabled=true], .rbc-ui-off, [data-rbc-silent], #rbc27-debug";
  var lastClick = 0;
  function click() {
    // One click per press: a <label> fires a second click on its input.
    var now = Date.now();
    if (now - lastClick < 60) return;
    try {
      var core = window.RBC27, m = core && core.master && core.master();
      if (!m || !window.ds_map_find_value || !window.audio_play_sound) return;
      if (!window.ds_map_find_value(m.gmlmap_options, "op_soundfx")) return;
      lastClick = now;
      window.audio_play_sound(window.YYASSET_REF(SND_CLICK), 1, false);
    } catch (_) { /* sound is never worth breaking a menu */ }
  }
  window.addEventListener("click", function (e) {
    if (!e.isTrusted || !e.target || !e.target.closest) return;
    var el = e.target.closest(CLICKABLE);
    if (!el || el.closest(SILENT)) return;
    click();
  }, true);

  // The HTML navigator reads browser pads directly; GameMaker reads the same
  // pads through its native functions. Give the foreground HTML screen
  // exclusive ownership, then swallow the closing press AND its release.
  // Do not change gamepad detection, device slots, or the actual match input.
  function makeControllerGate(win, doc, clock) {
    var dirty = true, overlay = false, scanAt = -Infinity;
    var draining = false, neutralSince = null, sampledAt = -Infinity;
    var screenSelector = ".rbc-ui-screen";
    function invalidate() { dirty = true; }
    function isScreenTree(node) {
      return node && node.nodeType === 1 &&
        (node.matches(screenSelector) || node.querySelector(screenSelector));
    }
    if (win.MutationObserver && doc.documentElement) {
      new win.MutationObserver(function (records) {
        for (var i = 0; i < records.length; i++) {
          var r = records[i];
          if (r.type === "attributes" ? isScreenTree(r.target) :
              Array.from(r.addedNodes).some(isScreenTree) ||
              Array.from(r.removedNodes).some(isScreenTree)) {
            invalidate(); break;
          }
        }
      }).observe(doc.documentElement, {subtree:true, childList:true, attributes:true,
        attributeFilter:["style","class","hidden","aria-hidden","inert"]});
    }
    function visibleScreen() {
      return Array.from(doc.querySelectorAll(screenSelector)).some(function (el) {
        if (el.hidden || el.style.display === "none") return false;
        var style = win.getComputedStyle(el);
        // Keep ownership during fade-out until the screen is actually hidden.
        return style.display !== "none" && style.visibility !== "hidden" &&
          style.visibility !== "collapse" && el.getClientRects().length > 0;
      });
    }
    function held() {
      try {
        return Array.from(win.navigator.getGamepads() || []).some(function (pad) {
          return pad && pad.connected &&
            (Array.from(pad.buttons || []).some(function (b) { return b.pressed || b.value > .2; }) ||
             Array.from(pad.axes || []).some(function (v) { return Math.abs(v) > .35; }));
        });
      } catch (_) { return false; }
    }
    function owns() {
      var now = clock();
      if (dirty || now - scanAt >= 100) {
        overlay = visibleScreen(); dirty = false; scanAt = now;
      }
      if (overlay) {
        draining = true; neutralSince = null; sampledAt = -Infinity;
        return true;
      }
      if (!draining) return false;
      if (now - sampledAt >= 12) {
        sampledAt = now;
        if (held()) neutralSince = null;
        else if (neutralSince === null) neutralSince = now;
        // GameMaker reports release on a later engine frame. A neutral
        // window prevents the closing A/B press from reaching its menu.
        if (neutralSince !== null && now - neutralSince >= 100) draining = false;
      }
      return draining;
    }
    return {owns: owns, invalidate: invalidate};
  }
  var controllerGate = makeControllerGate(window, document, Date.now);
  function installNativeControllerGate() {
    var core = window.RBC27;
    if (!core || typeof core.hook !== "function") return;
    ["gamepad_button_check","gamepad_button_check_pressed","gamepad_button_check_released",
      "gamepad_button_value","gamepad_axis_value"].forEach(function (name) {
      core.hook("window." + name, "menus/ui-kit", function (native) {
        return function () {
          return controllerGate.owns() ? 0 : native.apply(this, arguments);
        };
      });
    });
  }
  function installNativeTitle() {
    // The engine uses the same flag for college shields and pro stars.
    // Suppress the college decoration only during this object's title draw.
    var title = window.JSON_game?.GMObjects?.find(function (object) {
      return object?.pName === "obj_roomtitle";
    });
    var native = title?.DrawGUI;
    if (typeof native !== "function" || typeof window.gml_Script_s_is_co_mode !== "function") return;
    title.DrawGUI = function (inst, other) {
      if (!inst.gmlshow_stars || !window.yyGetBool(window.gml_Script_s_is_co_mode(inst, other)))
        return native.apply(this, arguments);
      var show = inst.gmlshow_stars;
      inst.gmlshow_stars = false;
      try { return native.apply(this, arguments); }
      finally { inst.gmlshow_stars = show; }
    };
  }
  function installNativeMenus() {
    installNativeTitle();
    installNativeControllerGate();
  }
  // ui-kit loads in head, before the engine and core exist. Install after
  // parsing the scripts, before the first normal game frame.
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", installNativeMenus, {once:true});
  else installNativeMenus();

  function installControllerNavigation(win, doc, clickSound) {
    // Shared HTML menu owner: delegated actions are controls, not just buttons.
    // Future custom controls may opt in with data-rbc-action.
    if(!win.navigator||typeof win.navigator.getGamepads!=="function")return;
    var selector="button,a[href],input:not([type=hidden]),select,textarea,[role=button],[onclick],"+
      "[data-rbc-action],[data-act],[data-tab],[data-rc],[data-jb],[data-nc],[data-ts],[data-pick],"+
      "[data-device],[data-mode],[data-online],[data-soon],[data-kind],[data-slot-act],[data-slot-page],"+
      "[data-go],[data-back],[data-div],[data-conf],[data-team]";
    var disabled="[disabled],[aria-disabled=true],.rbc-ui-off,[inert],[hidden],[aria-hidden=true],[data-jb=none]";
    var screen=null,selected=null,selectedKey="",held="",repeatAt=0,padIndex=null;
    var confirmHeld=false,backHeld=false,prevHeld=false,nextHeld=false;
    function front(){
      // Small debug readouts may obscure the centre, so sample the stage.
      var w=win.innerWidth,h=win.innerHeight,pages=[];
      [[.5,.5],[.75,.5],[.5,.75],[.25,.75],[.75,.25]].forEach(function(p){
        var el=doc.elementFromPoint(w*p[0],h*p[1]),page=el&&el.closest(".rbc-ui-screen");
        if(page&&!pages.includes(page))pages.push(page);
      });
      return pages.sort(function(a,b){
        if(a.contains(b))return 1;if(b.contains(a))return -1;
        return (Number(win.getComputedStyle(b).zIndex)||0)-(Number(win.getComputedStyle(a).zIndex)||0);
      })[0]||null;
    }
    function bounds(r){return {left:r.left,top:r.top,right:r.right,bottom:r.bottom};}
    function intersect(a,b,x,y){return {left:x?Math.max(a.left,b.left):a.left,right:x?Math.min(a.right,b.right):a.right,top:y?Math.max(a.top,b.top):a.top,bottom:y?Math.min(a.bottom,b.bottom):a.bottom};}
    function area(r){return r.right-r.left>1&&r.bottom-r.top>1;}
    function hits(r,accept){
      if(!area(r))return false;
      return [[.5,.5],[.2,.5],[.8,.5],[.5,.2],[.5,.8]].some(function(p){
        var hit=doc.elementFromPoint(r.left+(r.right-r.left)*p[0],r.top+(r.bottom-r.top)*p[1]);
        return hit&&accept(hit);
      });
    }
    function reachable(el,page,allowScroll){
      if(el.closest(disabled)||typeof el.click!=="function"||win.getComputedStyle(el).visibility!=="visible")return false;
      var r=bounds(el.getBoundingClientRect());if(!area(r))return false;
      var viewport={left:0,top:0,right:win.innerWidth,bottom:win.innerHeight};
      var clipped=intersect(r,viewport,true,true),scroll=null;
      for(var p=el.parentElement;p&&p!==page;p=p.parentElement){
        var s=win.getComputedStyle(p),b=bounds(p.getBoundingClientRect());
        if(s.display==="none"||s.visibility==="hidden")return false;
        var ox=/^(auto|scroll|hidden|clip)$/.test(s.overflowX),oy=/^(auto|scroll|hidden|clip)$/.test(s.overflowY);
        if(!scroll&&/^(auto|scroll)$/.test(s.overflowY)&&p.scrollHeight>p.clientHeight+1)scroll=p;
        if(ox||oy)clipped=intersect(clipped,b,ox,oy);
      }
      if(hits(clipped,function(hit){return hit.closest(selector)===el;}))return true;
      // Only real scroll lists permit selection outside the visible rectangle.
      // An obscured popup/background button must never be selected.
      if(!allowScroll||!scroll||area(clipped))return false;
      var raw=bounds(scroll.getBoundingClientRect()),box=intersect(raw,viewport,true,true);
      if(r.right<=raw.left||r.left>=raw.right)return false;
      if(r.bottom-raw.top+scroll.scrollTop<=0||r.top-raw.top+scroll.scrollTop>=scroll.scrollHeight)return false;
      return hits(box,function(hit){return scroll.contains(hit);});
    }
    function candidates(page){return Array.from(page.querySelectorAll(selector)).filter(function(el){return reachable(el,page,true);});}
    function key(el){
      if(el.id)return "#"+el.id;
      var attrs=Array.from(el.attributes||[]).filter(function(a){return a.name.indexOf("data-")===0&&a.name!=="data-rbc-pad-focus";}).map(function(a){return a.name+"="+a.value;}).sort();
      return el.tagName+"|"+(attrs.length?attrs.join("|"):(el.getAttribute("aria-label")||el.getAttribute("name")||el.textContent||"").trim());
    }
    function select(el,scroll){
      if(selected&&selected!==el)selected.removeAttribute("data-rbc-pad-focus");
      var changed=selected!==el;selected=el;selectedKey=el?key(el):"";
      if(el){el.setAttribute("data-rbc-pad-focus","");
        if(changed&&scroll&&typeof el.scrollIntoView==="function"&&!reachable(el,screen,false))
          el.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});
      }
    }
    function restore(items){
      if(items.includes(selected))return;
      var journey=screen&&screen.id==="rbc-journey";
      var replacement=journey?items.find(function(el){return el.hasAttribute("data-rbc-pad-focus");}):
        selectedKey&&items.find(function(el){return key(el)===selectedKey;});
      select(replacement||null,true);
    }
    function move(items,direction){
      if(!items.includes(selected)){select(items[0]||null,true);return;}
      // Bumpers traverse document order, including targets outside the current
      // scroll viewport and controls whose centers overlap.
      if(direction==="prev"||direction==="next"){
        var i=items.indexOf(selected)+(direction==="prev"?-1:1);
        select(items[(i+items.length)%items.length],true);return;
      }
      var a=selected.getBoundingClientRect(),x=a.left+a.width/2,y=a.top+a.height/2;
      var horizontal=direction==="left"||direction==="right",sign=direction==="left"||direction==="up"?-1:1;
      var best=null,score=Infinity;
      items.forEach(function(el){
        if(el===selected)return;
        var b=el.getBoundingClientRect(),dx=b.left+b.width/2-x,dy=b.top+b.height/2-y;
        var forward=sign*(horizontal?dx:dy),across=Math.abs(horizontal?dy:dx);
        if(forward<=1)return;
        var value=forward+across*2.5+across*across/forward;
        if(value<score){best=el;score=value;}
      });
      if(best)select(best,true);
    }
    function backButton(items){
      return items.find(function(el){
        var act=el.getAttribute("data-act")||el.getAttribute("data-rc")||el.getAttribute("data-jb")||el.getAttribute("data-nc")||el.getAttribute("data-ts")||"";
        var label=(el.getAttribute("aria-label")||el.textContent||"").trim();
        return el.hasAttribute("data-back")||/^(back|cback|close|backSettings|cancelCommit|no)$/.test(act)||/^(back(?: to .+)?|close|cancel|done)$/i.test(label);
      });
    }
    function activate(el){
      if(!el||front()!==screen||!reachable(el,screen,false))return;
      controllerGate.invalidate(); controllerGate.owns();
      clickSound();
      var tag=el.tagName,type=el.type;
      if(tag==="SELECT"){
        var options=Array.from(el.options),n=options.length;
        for(var i=1;i<=n;i++){
          var j=(el.selectedIndex+i+n)%n;
          if(!options[j].disabled&&!(options[j].parentElement.tagName==="OPTGROUP"&&options[j].parentElement.disabled)){
            el.selectedIndex=j;el.dispatchEvent(new win.Event("change",{bubbles:true}));break;
          }
        }
      }else if(tag==="TEXTAREA"||(tag==="INPUT"&&!/^(checkbox|radio|button|submit|reset|file|range)$/.test(type))){
        el.focus();el.click();
      }else el.click();
      controllerGate.invalidate();
    }
    function tick(){
      var page=null,pad=null;
      try{
        var pads=Array.from(win.navigator.getGamepads()||[]);
        var usable=function(p){return p&&p.connected&&(p.mapping==="standard"||(!p.mapping&&p.buttons.length>=16));};
        pad=pads.find(function(p){return usable(p)&&p.index===padIndex;})||pads.find(usable);
        if(!doc.hidden&&pad)page=front();
        if(page!==screen){select(null);screen=page;}
        if(!pad){held="";confirmHeld=backHeld=prevHeld=nextHeld=false;padIndex=null;return;}
        var pressed=function(n){var b=pad.buttons[n];return !!(b&&(b.pressed||b.value>.6));};
        var x=pad.axes[0]||0,y=pad.axes[1]||0;
        var direction=pressed(12)?"up":pressed(13)?"down":pressed(14)?"left":pressed(15)?"right":
          Math.max(Math.abs(x),Math.abs(y))<.6?"":Math.abs(x)>Math.abs(y)?(x<0?"left":"right"):(y<0?"up":"down");
        var confirm=pressed(0),back=pressed(1),prev=pressed(4),next=pressed(5),now=Date.now();
        var newPad=padIndex!==pad.index;padIndex=pad.index;
        var navigate=direction&&(direction!==held||now>=repeatAt),choose=confirm&&!confirmHeld,cancel=back&&!backHeld;
        var stepPrev=prev&&!prevHeld,stepNext=next&&!nextHeld;
        if(page&&!newPad&&(navigate||choose||cancel||stepPrev||stepNext)){
          var items=candidates(page);restore(items);
          if(stepPrev||stepNext)move(items,stepPrev?"prev":"next");
          else if(navigate){move(items,direction);repeatAt=now+(direction===held?125:350);}
          if(choose){if(!selected)select(items[0]||null,true);activate(selected);}
          else if(cancel)activate(backButton(items));
          // Restore the same action after the screen rebuilds its markup.
          if(front()===page&&(choose||cancel))restore(candidates(page));
        }
        held=direction;confirmHeld=confirm;backHeld=back;prevHeld=prev;nextHeld=next;
      }catch(_){
        // Restricted Gamepad API / transient markup cannot break other inputs.
      }finally{win.setTimeout(tick,page?32:125);}
    }
    doc.addEventListener("pointerdown",function(){select(null);},true);
    tick();
  }

  installControllerNavigation(window, document, click);
  install(document);
  snap();
  window.addEventListener("resize", snap);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", snap);
  function teamLogo(level, id, style) {
    if (id == null || !Number.isInteger(Number(id)) || Number(id) < 0 || !['college', 'nfl'].includes(level)) return '';
    return '<img hidden alt="" data-ui-logo="' + level + '" data-ui-team="' + Number(id) + '"' +
      (style ? ' style="' + esc(style) + '"' : '') + '>';
  }
  // No NFL logo art ships with the game: show the club code on its colours,
  // as the save slots do.
  function clubBadge(id) {
    var club = window.RBC27Franchise?.club(id);
    if (!club?.code) return null;
    var canvas = document.createElement('canvas'), g = canvas.getContext('2d');
    canvas.width = canvas.height = 48;
    g.fillStyle = '#' + club.primary; g.fillRect(0, 8, 48, 32);
    g.fillStyle = '#' + club.secondary; g.fillRect(0, 36, 48, 4);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '12px RBCOperator8, PixelOperator8Bold, monospace';
    g.fillText(club.code, 24, 23, 44);
    return canvas.toDataURL();
  }
  function loadTeamLogos(container) {
    container.querySelectorAll('[data-ui-logo]').forEach(function (img) {
      var id = Number(img.dataset.uiTeam);
      var url = img.dataset.uiLogo === 'nfl' ? window.RBC27FranchiseMatch?.logoUrlReady(900000 + id) :
        window.RBC27Home?.collegeLogo(id);
      Promise.resolve(url).then(function (art) {
        var src = art || (img.dataset.uiLogo === 'nfl' && clubBadge(id));
        if (!src || !container.contains(img)) return;
        img.addEventListener('error', function () { img.hidden = true; }, {once: true});
        img.src = src;
        img.hidden = false;
      }).catch(function () {});
    });
  }
  window.RBC27UI = { install: install, button: button, esc: esc, css: CSS, at: at, gp: gp, header: header, icon: icon, stars: stars, arrow: arrow, click: click,
    teamLogo: teamLogo, loadTeamLogos: loadTeamLogos, COIN: COIN };
})();
