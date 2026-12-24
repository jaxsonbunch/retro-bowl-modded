/*
 * RBC27 play caller: call your own play before the snap on offense.
 *
 * A CALL button sits in the bottom-left corner while your offense lines up
 * (where the coverage call sits on defense). It reads CALL AUTO. Tap it for
 * a row: AUTO, SHORT, MEDIUM, LONG, RUN. Picking one redraws the formation
 * and routes at once and closes the row.
 *   AUTO    today's call, picked by down and distance (the default).
 *   SHORT / MEDIUM / LONG
 *           a pass concept from that depth group only (quick, intermediate,
 *           deep). offense-rework.js already groups its concepts that way.
 *           Near the goal line LONG is an end-zone shot (a mid-depth
 *           concept with a corner, fade, post, seam or go route).
 *   RUN     a run set (I-Form, Pistol Sniffer, Ace, Pistol H-Back), the QB
 *           skips his dropback, receivers show a hitch (the quick option
 *           throw) and stalk-block once you hand off, the lead blocker leads.
 * One pick per snap: once you leave AUTO the call is locked until the snap.
 * The native Change Play button (an audible) still re-rolls a new play
 * inside the locked call. Every new play starts on AUTO again.
 * Nothing stops you running on a pass call or throwing on a run call; the
 * call only decides how your players block and who runs a route.
 * The CPU defense never sees the call.
 *
 * Owns: nothing. Uses: 'offense.call' (offense-rework.js reads the call when
 * it plans the play), RBC27DefenseControls (frame tick, corner layout,
 * native button object). Re-plans through s_set_up_play like Change Play,
 * without spending an audible.
 * Online: off for now (the button is not shown in Head to Head).
 * Debug toggle: playCaller (shipped off while being tested).
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27PlayCall) return;
  var RBC27 = root.RBC27, DC = root.RBC27DefenseControls;
  if (!DC || !DC.lib) return;
  var lib = DC.lib, gml = lib.gml, list = lib.list;

  RBC27.knobs('New features (test)', [
    {key: 'playCaller', label: 'Play caller: CALL button on offense (AUTO / SHORT / MEDIUM / LONG / RUN), one pick per snap', toggle: true, on: false}
  ]);
  RBC27.feature({id: 'playCaller', area: 'gameplay', name: 'Play caller (offense)', default: false, online: 'off'});

  var CALLS = ['auto', 'short', 'medium', 'long', 'run'];
  var LABELS = {auto: 'AUTO', short: 'SHORT', medium: 'MEDIUM', long: 'LONG', run: 'RUN'};
  // One line under each call in the open rail: what the call is for.
  // The game's button font fits about 7 letters across a rail button.
  var HINTS = {short: 'QUICK', medium: 'STICKS', long: 'DEEP', run: 'HANDOFF'};
  var RAIL_H = 28, AUTO_H = 20, RAIL_GAP = 2, RAIL_DROP = 4;
  var COLOUR_ON = 0x00D7FF;   // gold, BGR (same as the coverage picker)
  var COLOUR_LOCKED = 0x808080;

  // The call for the play being set up. Keyed by the drive state, so a new
  // down/spot (a new play) starts on AUTO again; the snap also clears it
  // (sync), so a replayed down after a penalty starts fresh too. The clock
  // is left out of the key: it can run before the snap.
  var state = {key: '', call: 'auto', locked: false};
  function playKey(cont) {
    return [cont.gmlpossession, cont.gmldown, cont.gmlscrimmage, cont.gmlyards,
      cont.gmlteam_score && cont.gmlteam_score.join ? cont.gmlteam_score.join('-') : ''].join('|');
  }
  function current(cont) {
    if (!cont) return 'auto';
    if (state.key !== playKey(cont)) { state.key = playKey(cont); state.call = 'auto'; state.locked = false; }
    return state.call;
  }
  RBC27.modifiers('offense.call').add('playCaller', function (call, ctx) {
    var cont = ctx && ctx.cont;
    if (!RBC27.on('playCaller') || !yourOffense(cont)) return call;
    var mine = current(cont);
    return mine === 'auto' ? call : mine;
  });

  function yourOffense(cont) {
    if (!cont || RBC27.online()) return false;
    if (!RBC27.modifiers('control.audible').apply(true, {cont:cont})) return false;
    var down = Number(cont.gmldown);
    return Number(cont.gmlpossession) === Number(cont.gmlhuman_team) &&
      Number(cont.gmlkicking || 0) === 0 && ((down >= 1 && down <= 4) || down === 6);
  }
  function preSnap(cont) {
    var b = lib.currentBall();
    return !!(b && !b.gmlis_dead && [0, 1].indexOf(Number(b.gmlstate)) >= 0 &&
      Number(cont.gmlstate) === 2 && !cont.gmlrunning_play);
  }
  function canCall(cont) {
    return RBC27.on('playCaller') && yourOffense(cont) && preSnap(cont) &&
      !(root.RBC27 && RBC27.bothHuman && RBC27.bothHuman());
  }
  // Pick a call: lock it and redraw the play (formation + routes) through
  // the same path as Change Play, without spending an audible.
  function pick(cont, call) {
    if (!canCall(cont) || state.locked || CALLS.indexOf(call) < 0) return false;
    current(cont);
    state.call = call;
    state.locked = call !== 'auto';
    if (call === 'auto') return true;
    try { root.gml_Script_s_set_up_play(cont, cont, true); } catch (e) { console.warn('[RBC27 play call]', e); }
    state.key = playKey(cont);
    return true;
  }

  // ---- Native buttons (obj_button_9s, like the coverage picker).
  var native = null, open = false;
  function destroy() {
    if (!native) return;
    try { if (gml('layer_exists') && root.layer_exists(native.layer)) root.layer_destroy(native.layer); } catch (_) {}
    native = null;
  }
  function makeButton(layer, x, y, w, h, text, onClick) {
    var id = root.instance_create_layer(x, y, layer, root.YYASSET_REF(lib.OBJ_BUTTON));
    if (id && typeof id === 'object' && 'value' in id) id = id.value;
    var b = root.GetWithArray(id)[0];
    if (!b) return null;
    b.image_xscale = w / Number(b.sprite_width || w);
    b.image_yscale = h / Number(b.sprite_height || h);
    b.gmltext = text;
    b.gmlonClickAction = function () {
      var cont = list(lib.ASSET_CONTROLLER)[0];
      if (canCall(cont)) onClick(cont);
    };
    return b;
  }
  function build(cont) {
    var guiW = Number(root.display_get_gui_width());
    if (!(guiW > 0) || !gml('instance_create_layer') || !gml('layer_create')) return;
    var layer = root.layer_create(-950, 'RBC27PlayCall'), h = 30, gap = 4;
    var y = lib.cornerY(h), x0 = lib.cornerX();
    native = {layer: layer, open: open, buttons: [], rects: []};
    function add(x, w, call, text, onClick) {
      var b = makeButton(layer, x, y, w, h, text, onClick);
      if (!b) return;
      native.buttons.push({inst: b, call: call});
      native.rects.push([x - 3, y - 3, x + w + 3, y + h + 3]);
    }
    if (!open) {
      add(x0, 100, null, '', function () { if (!state.locked) open = true; });
      return;
    }
    // Open: the calls stack up the left sideline from the corner, so the
    // formation and routes stay in view. AUTO (one line) on top, then each
    // call with a word on what it is for; RUN sits nearest the thumb. The
    // rail ends just below the corner button (still clear of the broadcast
    // scorebugs) and starts below Change Play.
    var w = 78, rows = CALLS.map(function (call) { return call === 'auto' ? AUTO_H : RAIL_H; });
    var by = y + h + RAIL_DROP - rows.reduce(function (t, r) { return t + r; }, 0) - (rows.length - 1) * RAIL_GAP;
    CALLS.forEach(function (call, i) {
      var text = call === 'auto' ? LABELS[call] : LABELS[call] + '\r\n' + HINTS[call];
      var b = makeButton(layer, x0, by, w, rows[i], text, function (c) { pick(c, call); open = false; });
      if (b) {
        native.buttons.push({inst: b, call: call});
        native.rects.push([x0 - 3, by - 3, x0 + w + 3, by + rows[i] + 3]);
      }
      by += rows[i] + RAIL_GAP;
    });
  }
  function sync(cont) {
    if (yourOffense(cont) && !preSnap(cont)) state.key = '';
    var want = canCall(cont);
    if (!want) open = false;
    if (state.locked) open = false;
    if (native && (!want || !gml('layer_exists') || !root.layer_exists(native.layer) || native.open !== open)) destroy();
    if (!want) return;
    if (!native) { build(cont); if (!native) return; }
    var call = current(cont);
    native.buttons.forEach(function (e) {
      var b = e.inst;
      if (e.call === null) {
        b.gmltext = state.locked ? LABELS[call] + '\r\nLOCKED' : 'CALL\r\n' + LABELS[call];
        b.gmlcolour = state.locked ? COLOUR_LOCKED : root.global.gmlc_background;
      } else b.gmlcolour = e.call === call ? COLOUR_ON : root.global.gmlc_background;
    });
  }
  function pointerOnButtons() {
    if (!native || !gml('device_mouse_x_to_gui')) return false;
    var x = Number(root.device_mouse_x_to_gui(0)), y = Number(root.device_mouse_y_to_gui(0));
    return native.rects.some(function (r) { return x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]; });
  }
  DC.onFrame(function (cont) { try { sync(cont); } catch (_) {} });

  root.RBC27PlayCall = {
    calls: CALLS.slice(),
    current: function () { return current(list(lib.ASSET_CONTROLLER)[0]); },
    locked: function () { return state.locked; },
    pick: function (call) { return pick(list(lib.ASSET_CONTROLLER)[0], call); },
    canCall: function () { return canCall(list(lib.ASSET_CONTROLLER)[0]); },
    pointerOnButtons: pointerOnButtons
  };
})(typeof window !== 'undefined' ? window : null);
