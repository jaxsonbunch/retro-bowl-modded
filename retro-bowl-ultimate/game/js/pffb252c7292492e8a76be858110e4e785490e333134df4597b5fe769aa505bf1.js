/* RBC27 Exhibition: enable native pause in exhibitions, Franchise and on touch
 * devices. Leave college, high school and online H2H intact.
 * Owns pause quit button creation through RBC27.hook; modes can opt out
 * through the pause.quitAllowed modifier. Loaded before GameMaker_Init.
 * Split out of html5game/v2/special-teams-ai.js (Dec 2026 cleanup); code unchanged.
 * Plug-in point: RBC27.modifiers('pause.buttons') runs after the pause panel
 * is built, so other files can add a button on its layer.
 */
(function(root) {
  'use strict';
  if (!root || root.__rbc27ExhibitionControls || !root.RBDefense) return;
  root.__rbc27ExhibitionControls = true;
  function exhibition() {
    return !!(root.global && root.global.gmlexhibition);
  }
  // RBDefense.opponent in exhibitions (who is the CPU) moved to
  // html5game/mod/gameplay/exhibition-sides.js, the owner of exhibition sides.
  // The browser flag blocks native pause altogether. Bypass just this
  // restriction for exhibition, scheduled NFL games, and touch devices (which have no P key
  // to pause with), while preserving native gameplay/modal guards. Online
  // H2H keeps its own synchronized pause overlay instead.
  function touchDevice() {
    var nav = root.navigator;
    return !!nav && (Number(nav.maxTouchPoints) > 0 || 'ontouchstart' in root);
  }
  function onlineMatch() {
    return root.RBC27.online();
  }
  var oldPauseAvailable = root.gml_Script_s_pause_is_available;
  if (typeof oldPauseAvailable === 'function') {
    root.gml_Script_s_pause_is_available = function(inst, other) {
      if ((!exhibition() && !touchDevice() && !root.RBC27FranchiseMatch?.active?.()) || onlineMatch() ||
          !root.global.gmlbrowser)
        return oldPauseAvailable.apply(this, arguments);
      var browser = root.global.gmlbrowser;
      try {
        root.global.gmlbrowser = false;
        return oldPauseAvailable.apply(this, arguments);
      } finally {
        root.global.gmlbrowser = browser;
      }
    };
  }
  // Block creation, not just drawing: controller navigation cannot select
  // a hidden quit option, and exhibition's native pause logic stays intact.
  var quitAllowed = root.RBC27.modifiers('pause.quitAllowed');
  root.RBC27.hook('s_pause_options_add_quit','gameplay/pause',function(native){
    return function(inst,other){
      if(!quitAllowed.apply(true,{inst:inst,other:other}))return;
      return native.apply(this,arguments);
    };
  });
  // ---- Pause UI on phones.
  // The native pause button is a 12px sprite with a 16x16 GUI-pixel hit box
  // (about 23pt on an iPhone, well under the 44pt touch minimum), so taps
  // often miss it. Accept presses within a larger box around it as well.
  var PAUSE_TOUCH_RADIUS = 22;
  var oldPauseBtnStep = root.gml_Script_s_pause_btn_step;
  if (typeof oldPauseBtnStep === 'function') {
    root.gml_Script_s_pause_btn_step = function(inst, other) {
      var cont = controller(), before = cont && Number(cont.gmlstate);
      var result = oldPauseBtnStep.apply(this, arguments);
      try {
        syncScorebugForPause();
        var after = cont && Number(cont.gmlstate);
        if (!inst || !inst.gmlis_available || before !== after || !touchDevice() ||
            (root.global && root.global.gmlgamepad) ||
            typeof root.mouse_check_button_pressed !== 'function' ||
            !root.mouse_check_button_pressed(1)) return result;
        var mx = Number(root.device_mouse_x_to_gui(0)), my = Number(root.device_mouse_y_to_gui(0));
        var small = Number(inst.sprite_width) / 2 + 2;
        var dx = Math.abs(mx - Number(inst.x)), dy = Math.abs(my - Number(inst.y));
        // Inside the native box the native step already handled it.
        if (dx <= small && dy <= small) return result;
        if (dx <= PAUSE_TOUCH_RADIUS && dy <= PAUSE_TOUCH_RADIUS)
          root.gml_Script_s_pause_toggle(inst, other);
      } catch (_) {}
      return result;
    };
  }
  function controller() {
    try { return root.GetWithArray(root.YYASSET_REF(0x00000069))[0] || null; }
    catch (_) { return null; }
  }
  // The HTML scorebug sits over the bottom of the canvas and covered the
  // last pause option. Hide it while the game is paused.
  function syncScorebugForPause() {
    var bug = root.document && root.document.getElementById('rbc-scorebug');
    var cont = controller();
    if (!bug) return;
    var hide = !!cont && Number(cont.gmlstate) === 10;
    var want = hide ? 'hidden' : '';
    if (bug.style.visibility !== want) bug.style.visibility = want;
  }
  // The pause panel is laid out for a 360px-tall GUI: title at y=46, five
  // option rows 40px apart from y=60, and a panel from y=30 down to y=266.
  // Wide phones get a GUI only ~270px tall, so the last row sat on the
  // bottom edge (and off screen once safe areas or a resize applied).
  // Compress the rows to fit the actual GUI height.
  var oldPauseOptionsInit = root.gml_Script_s_pause_options_init;
  if (typeof oldPauseOptionsInit === 'function') {
    root.gml_Script_s_pause_options_init = function(inst, other) {
      var result = oldPauseOptionsInit.apply(this, arguments);
      try { fitPauseOptions(); } catch (_) {}
      // Other files add their own buttons to the pause panel here
      // (RBC27.modifiers('pause.buttons').add(id, fn(_, {inst, other, layer}))).
      try {
        var pb = root.GetWithArray(root.YYASSET_REF(0x00000019))[0];
        if (pb && pb.gmllayer_id != null && root.RBC27 && root.RBC27.modifiers)
          root.RBC27.modifiers('pause.buttons').apply(undefined, {inst: inst, other: other, layer: pb.gmllayer_id});
      } catch (e) { console.warn('[RBC27 pause] extra buttons failed', e); }
      return result;
    };
  }
  // GUI pixels at the bottom of the canvas that the player cannot see or
  // reach: the part below the visible viewport (Safari toolbars) plus the
  // home-indicator safe area.
  var safeProbe = null;
  function hiddenBottomGui(guiH) {
    var doc = root.document, canvas = doc && doc.getElementById('canvas');
    if (!canvas) return 0;
    var rect = canvas.getBoundingClientRect();
    if (!(rect.height > 0)) return 0;
    var visible = root.visualViewport ? root.visualViewport.height : root.innerHeight;
    var hidden = Math.max(0, rect.bottom - visible);
    if (!safeProbe) {
      safeProbe = doc.createElement('div');
      safeProbe.style.cssText = 'position:fixed;left:0;bottom:0;width:0;visibility:hidden;' +
        'pointer-events:none;height:env(safe-area-inset-bottom,0px)';
      doc.body.appendChild(safeProbe);
    }
    hidden += safeProbe.getBoundingClientRect().height || 0;
    return hidden * guiH / rect.height;
  }
  function fitPauseOptions() {
    var guiH = Number(root.display_get_gui_height());
    var pb = root.GetWithArray(root.YYASSET_REF(0x00000019))[0];
    if (!pb || !Number.isFinite(guiH)) return;
    var layer = pb.gmllayer_id, top = 30, nativeBottom = 266;
    var margin = 8 + hiddenBottomGui(guiH);
    var room = guiH - margin - top, k = Math.min(1, room / (nativeBottom - top));
    if (!(k < 1) || layer == null) return;
    [0x49, 0x14, 0x1d].forEach(function(id) {
      root.GetWithArray(root.YYASSET_REF(id)).forEach(function(o) {
        if (!o || o.layer !== layer) return;
        if (id === 0x1d) { o.image_yscale = Number(o.image_yscale) * k; return; }
        var y = Number(o.y);
        // The exhibition Quit button and the title stay at the top.
        if (y <= 46) return;
        o.y = top + (y - top) * k;
      });
    });
  }
  console.info('[RBC27 exhibition] native pause/quit and single-human defense enabled');
})(typeof window !== 'undefined' ? window : null);
