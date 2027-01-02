/* RBC27 touch stick for YOUR ball carrier: run any direction, like a
 * controller's left stick and like the touch defense controls.
 *
 * Owner of how a touch (or mouse) player steers the ball carrier on offense,
 * offline and online. Player setting: DRAG TO RUN on the GAMEPLAY options
 * page (menus/settings.js, key rb_set_touch_stick, off until switched on).
 * Head to Head turns it on for both players, whatever the setting says.
 *
 * Why: on a controller the left stick points the carrier anywhere (native
 * s_get_destination, ball states 5/9). On touch the engine resets the
 * carrier's heading to straight downfield every frame (obj_player Step:
 * jdir = 0/180 by facing) and only reads released swipes
 * (s_update_manual_gestures): up/down juke, forward dive (or truck), back
 * stutter step. So touch players can't cut, cut back or head for the
 * sideline.
 *
 * Control (same model as defense-touch.js):
 *  - Drag: he runs the way you drag, from the first few pixels, at full
 *    speed. Invisible floating stick: the centre trails the finger at
 *    FLOAT_RADIUS, so a cut back is a short drag the other way.
 *  - Lift: he keeps running the last way you pointed. A new carry starts on
 *    today's straight auto-run until you drag.
 *  - Quick flick (lifted within FLICK_MS): the native move still fires
 *    (juke / dive or truck / stutter) and his heading is left as it was.
 *  - Double tap: dive (a truck when a defender is right in front,
 *    trucking.js), the same as defense's double-tap dive.
 *  - Lifting after a longer drag fires no move (the native release swipe is
 *    swallowed).
 *
 * Online (Head to Head), each player's own setting decides how THEIR touch
 * works (feature online 'both'):
 *  - Host on offense: the host's own finger, read here as offline.
 *  - Guest on offense: the guest's device runs the same stick on its own
 *    pointer (guestPointer, called by online/head2head-gameplay.js) and sends
 *    the result: 'runner-steer' (heading), 'runner-flick' only for quick
 *    flicks, 'runner-dive' for a double tap. The host applies them to the
 *    guest's carrier here (remoteSteer / remoteDive). The rules stay in this
 *    file; the online file only carries the messages.
 *
 * Offline the pointer is read the way RBDefense does (GameMaker mouse +
 * screenPointer: GUI position in room-sized pixels, so the moving camera
 * can't bend a drag). Not with a gamepad.
 *
 * Returns and IJKL (on; debug switch runControls kept as an off-switch; offline only):
 *  - Kick and punt returns: once YOUR returner has the ball, a live return
 *    is the same carry as a scrimmage run (ball held, state 2, kicking 0,
 *    your possession) except that down stays 99, so s_is_kickoff(.., true)
 *    still says kickoff, and a punt has cont.rbLivePunt. With the toggle on
 *    those two no longer stop the steering, so DRAG TO RUN works on returns.
 *    Before the catch (kicking 3, ball in the air) nothing changes.
 *  - IJKL: hold to point the carrier that way (two keys = diagonal), on any
 *    carry including returns. Let go and the native auto-run takes over
 *    again. Works without the DRAG TO RUN setting and alongside the native
 *    arrows/WASD (juke, dive, stutter; punt.js steers punt returns with
 *    them). J also jumps on defense (defense-touch.js). On offense the
 *    same keys can start and steer a player-controlled route.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.__rbc27OffenseTouch) return;
  root.__rbc27OffenseTouch = true;

  var OWNER = 'gameplay/offense-touch';
  var SHIPPED = {steerMax: 1};
  root.RBC27.knobs('Your offense', [
    {key: 'steerMax', label: 'Drag to run: speed (1 = same as a controller stick)', min: 0.5, max: 1, step: 0.05, base: SHIPPED.steerMax, plain: true, fixed: true}
  ]);
  root.RBC27.feature({id: 'touchStick', area: 'gameplay', name: 'Drag to run (touch steering for the ball carrier)',
    online: 'both', setting: 'touchStick', tuning: SHIPPED});
  root.RBC27.knobs('Your offense', [
    {key: 'runControls', label: 'Drag to run on kick/punt returns + IJKL keys', toggle: true, on: true, fixed: true}
  ]);
  root.RBC27.feature({id: 'runControls', area: 'gameplay', name: 'Drag to run on returns + IJKL steering',
    default: true, online: 'off'});
  var KEY = {I: 73, J: 74, K: 75, L: 76};

  // Room-sized screen pixels, as on defense.
  var DEAD = 6;           // defense's swipeMinPixels
  var FLOAT_RADIUS = 36;  // defense's floating stick
  var FLICK_MS = 160;     // lifted sooner than this: a native swipe
  var TAP_PX = 12;        // moved less than this: a tap
  var DOUBLE_TAP_MS = 320;
  var SWALLOW_MS = 120;

  var stats = {keySteers: 0, steers: 0, flicks: 0, swallowed: 0, dives: 0, remoteSteers: 0, remoteDives: 0};

  function value(k) { var v = Number(root.RBC27.value('touchStick', k)); return Number.isFinite(v) ? v : SHIPPED[k]; }
  function now() {
    try { return root.g_pBuiltIn.get_current_time(); } catch (_) { return Date.now(); }
  }

  // ---- The stick: one finger in, a heading and moves out. Used for the
  // local finger (offline and online host) and on the online guest's device.
  // feed(down, x, y, t) returns null, or on the lift {kind: 'tap' | 'dive' |
  // 'flick' | 'drag'}. heading: degrees, 'stop', or null (straight run).
  function makeStick() {
    var s = {press: null, heading: null, lastTapUp: 0};
    s.newCarry = function () {
      s.heading = null;
      if (s.press) s.press.carry = false; // a finger already down doesn't steer the new carrier
    };
    s.feed = function (isDown, x, y, t) {
      if (isDown && !s.press)
        s.press = {t0: t, ax: x, ay: y, sx: x, sy: y, moved: 0, heading: s.heading, steered: false, carry: true};
      var p = s.press;
      if (!p) return null;
      if (isDown) {
        p.moved = Math.max(p.moved, Math.hypot(x - p.sx, y - p.sy));
        var dx = x - p.ax, dy = y - p.ay, d = Math.hypot(dx, dy);
        if (d > FLOAT_RADIUS) { p.ax = x - dx / d * FLOAT_RADIUS; p.ay = y - dy / d * FLOAT_RADIUS; }
        if (d >= DEAD && p.carry) {
          if (!p.steered) stats.steers++;
          p.steered = true;
          s.heading = root.point_direction(0, 0, dx, dy); // screen y is down, as in the room
        }
        return null;
      }
      s.press = null;
      if (!p.carry) return null;
      var quick = t - p.t0 < FLICK_MS;
      if (p.moved < TAP_PX && quick) {
        if (t - s.lastTapUp < DOUBLE_TAP_MS) { s.lastTapUp = 0; stats.dives++; return {kind: 'dive'}; }
        s.lastTapUp = t;
        return {kind: 'tap'};
      }
      if (quick) {
        s.heading = p.heading; // a flick is a move, not a new direction
        stats.flicks++;
        return {kind: 'flick', dx: x - p.sx, dy: y - p.sy};
      }
      return {kind: 'drag'};
    };
    return s;
  }

  function ball() {
    try { var id = root.global && root.global.gmlmaster_ball; return id != null && id !== -4 ? root.GetWithArray(id)[0] : null; }
    catch (_) { return null; }
  }
  function gamepad() { try { return !!(root.global && root.global.gmlgamepad); } catch (_) { return false; } }
  // DRAG TO RUN is a setting, but a career RB, WR or TE already moves by
  // dragging before the catch, so his carry always steers that way too. With
  // the native swipes, letting go of a forward drag made him dive.
  function enabled(p, c) {
    // A defender with an interception was just being dragged around: that
    // keeps working, or he can only run straight.
    return !gamepad() && (headToHead() || root.RBC27.on('touchStick') || !!(p && !p.gmloffense) || !!(p && c && receiver(p, c)));
  }
  function onlineHost() { return root.RBC27.onlineHost(); }
  // Head to Head: whoever is on offense always has the man with the ball.
  function headToHead() { return !!(root.RBC27Online && root.RBC27Online.busy); }
  function pointer() {
    var mx = root.g_pBuiltIn.get_mouse_x(), my = root.g_pBuiltIn.get_mouse_y();
    var d = root.RBDefense;
    return d && typeof d.screenPointer === 'function' ? d.screenPointer(mx, my) : {x: mx, y: my};
  }
  function down() { try { return !!root.mouse_check_button(1); } catch (_) { return false; } }

  // Whose finger steers this carrier, on a live scrimmage play: 'local' (you
  // offline, or the host online), 'remote' (the online guest), or null.
  function allowed(p,c){return root.RBC27.modifiers('control.localPlayer').apply(true,{player:p,cont:c});}
  function receiver(p,c){return root.RBC27.modifiers('control.receiver').apply(false,{player:p,cont:c});}
  function steerer(p) {
    var cont = root.RBC27.controller(), b = ball();
    if (!p || p.gmldead || !cont || !b || !allowed(p,cont)) return null;
    // Offense, or (offline) a defender returning a takeaway. The defense's
    // own test says whether a person is playing that side (coach mode,
    // exhibition and career alike).
    var takeaway = !p.gmloffense;
    if (takeaway && (root.RBC27.online() || Number(b.gmlstate) !== 9 ||
        !root.RBDefense || root.RBDefense.returner(cont) !== p)) return null;
    var returns = root.RBC27.on('runControls');
    if (Number(cont.gmlstate) !== 2 || Number(cont.gmlkicking) !== 0 || (cont.rbLivePunt && !returns)) return null;
    var s = Number(b.gmlstate);
    if ((s !== 5 && s !== 9) || b.gmlis_dead || b.gmlholder != p.id) return null;
    if (!returns) try { if (root.gml_Script_s_is_kickoff(p, p, true)) return null; } catch (_) {}
    var poss = Number(cont.gmlpossession);
    if (root.RBC27.online()) {
      if (!onlineHost()) return null;        // the host runs the match
      return poss === 1 ? 'local' : 'remote'; // native slot 1 is the host
    }
    return takeaway || poss === Number(cont.gmlhuman_team) ? 'local' : null;
  }
  function carryKey(p) {
    return (Number(root.RBC27.controller().rbDefensePlanSerial) || 0) + ':' + p.id;
  }

  // ---- Local finger (offline, or the online host's own carrier).
  var local = makeStick(), localKey = null, swallowUntil = 0;
  function readLocal(p) {
    var key = carryKey(p);
    if (key !== localKey) {
      localKey = key; local.newCarry();
      // A career receiver's finger is often still down from running his
      // route: let it keep steering after the catch or handoff.
      if (receiver(p, root.RBC27.controller())) {
        if (down() && receiverStick.press && receiverStick.press.steered) local.heading = receiverStick.heading;
        local.press = null;
      }
    }
    var q = pointer(), t = now();
    var ev = local.feed(down(), q.x, q.y, t);
    if (!ev) return;
    if (ev.kind === 'dive') { try { root.gml_Script_s_do_dive(p, p); } catch (_) {} }
    else if (ev.kind === 'flick') swallowUntil = 0;   // this swipe is meant
    else if (ev.kind === 'drag') swallowUntil = t + SWALLOW_MS;
  }

  // ---- The online guest's carrier, as the guest's device reports it.
  var remote = {heading: null, holder: null, key: null, dive: false};
  function remoteFor(p) {
    var key = carryKey(p);
    if (remote.key !== key) { remote.key = key; remote.heading = null; remote.dive = false; }
    return remote.holder === p.id ? remote : null;
  }

  root.RBC27.hook('s_check_human_control', OWNER, function (native) {
    return function (p) {
      var c=root.RBC27.controller(),b=ball();
      if(c&&b&&b.gmlholder==p.id&&!allowed(p,c)){
        root.global.gmlflickVelX=0;root.global.gmlflickVelY=0;return;
      }
      var who = steerer(p);
      if (who === 'local' && enabled(p, c)) {
        try { readLocal(p); } catch (_) { local.press = null; }
        var g = root.global;
        if (swallowUntil && now() < swallowUntil && (g.gmlflickVelX || g.gmlflickVelY)) {
          g.gmlflickVelX = 0; g.gmlflickVelY = 0;
          swallowUntil = 0;
          stats.swallowed++;
        }
      } else if (who === 'remote') {
        var r = remoteFor(p);
        if (r && r.dive) { r.dive = false; stats.remoteDives++; try { root.gml_Script_s_do_dive(p, p); } catch (_) {} }
      }
      var out = native.apply(this, arguments);
      if (who === 'local' && !p.gmloffense) steerReturn(p, c);
      return out;
    };
  });

  // The man with an interception: IJKL, the keys or stick that were moving him
  // on defense, or a drag. With none held the native return AI runs him.
  function steerReturn(p, c) {
    var heading = keyHeading();
    if (heading == null) {
      try {
        if (gamepad()) {
          var gp = root.GetWithArray(root.global.gmlgp)[0];
          var x = Number(gp.gmlaxisl_h) || 0, y = Number(gp.gmlaxisl_v) || 0;
          if (Math.hypot(x, y) > 0.22) heading = root.point_direction(0, 0, x, y);
        } else {
          // Up and down bend his run; forward and back stay dive and stutter.
          var held = root.keyboard_check;
          var dy = (held(40) || held(83) ? 1 : 0) - (held(38) || held(87) ? 1 : 0);
          var facing = Number(p.gmlfacing);
          if (dy && (facing === 1 || facing === -1)) heading = root.point_direction(0, 0, facing, dy);
        }
      } catch (_) {}
    }
    if (heading == null && enabled(p, c) && carryKey(p) === localKey) heading = local.heading;
    apply(p, heading);
  }

  // After the native destination (straight downfield on touch), point him
  // where you steered.
  function apply(p, heading) {
    if (heading == null) return;
    if (heading === 'stop') { p.gmljforce = 0; return; }
    p.gmljdir = heading;
    p.gmljforce = Math.max(0, Math.min(1, value('steerMax')));
    try { if (p.gmlmy_route != null && root.path_exists(p.gmlmy_route)) root.path_delete(p.gmlmy_route); } catch (_) {}
  }
  // Career receivers steer in a fixed screen space for the entire drag.
  // RBDefense.screenPointer scales by the *current* camera view width. A
  // pass changes that zoom, moving the floating stick's apparent pointer
  // even when the user's finger has not moved (often reversing the route).
  // Keep the normal 960-wide room-pixel sensitivity, independent of zoom.
  function receiverPointer(){
    try{
      var w=Number(root.display_get_gui_width());
      var x=Number(root.device_mouse_x_to_gui(0)),y=Number(root.device_mouse_y_to_gui(0));
      if(w>0&&Number.isFinite(w)&&Number.isFinite(x)&&Number.isFinite(y))
        return {x:x*960/w,y:y*960/w};
    }catch(_){}
    return null;
  }
  var receiverStick=makeStick(),receiverKey=null;
  function carrying(p,b){
    var s=Number(b.gmlstate);
    return (s===5||s===9)&&!b.gmlis_dead&&b.gmlholder==p.id;
  }
  function steerRoute(p,c,b){
    if(!receiver(p,c)||carrying(p,b)||!p.gmloffense||p.gmldead||Number(c.gmlstate)!==2||Number(c.gmlkicking)!==0||c.rbLivePunt||![2,3,5,9,13,19].includes(Number(b.gmlstate)))return false;
    var key=carryKey(p);
    if(receiverKey!==key){receiverKey=key;receiverStick=makeStick();}
    var keys=keyHeading(),held=down();
    if(keys!=null){p.gmljdir=keys;p.gmljforce=1;return true;}
    if(!held&&gamepad()){
      receiverStick.press=null;
      var gp=root.GetWithArray(root.global.gmlgp)[0];
      if(gp){var x=Number(gp.gmlaxisl_h)||0,y=Number(gp.gmlaxisl_v)||0;
        if(Math.hypot(x,y)>.2){p.gmljdir=root.point_direction(0,0,x,y);p.gmljforce=Math.min(1,Math.hypot(x,y));}
        else p.gmljforce=0;return true;}
    }
    var q=receiverPointer();
    if(q)receiverStick.feed(held,q.x,q.y,now());
    else if(!held)receiverStick.press=null;
    if(held&&receiverStick.press&&receiverStick.press.steered&&Number.isFinite(receiverStick.heading)){
      p.gmljdir=receiverStick.heading;p.gmljforce=1;
    }else p.gmljforce=0;
    return true;
  }
  // IJKL held: a heading, or null when none (or opposite keys only) is held.
  function keyHeading(pressed) {
    var check = pressed ? root.keyboard_check_pressed : root.keyboard_check;
    if (!root.RBC27.on('runControls') || typeof check !== 'function') return null;
    var dx = 0, dy = 0;
    try {
      if (check(KEY.J)) dx--;
      if (check(KEY.L)) dx++;
      if (check(KEY.I)) dy--;
      if (check(KEY.K)) dy++;
    } catch (_) { return null; }
    if (!dx && !dy) return null;
    if (!pressed) stats.keySteers++;
    return root.point_direction(0, 0, dx, dy);
  }
  root.RBC27.modifiers('control.receiverSnap').add(OWNER,function(pressed){
    return pressed || keyHeading(true)!=null;
  });
  root.RBC27.hook('s_get_destination', OWNER, function (native) {
    return function (p) {
      var c=root.RBC27.controller(),b=ball(),g=root.global;
      // Do not run native route-following/received AI at all for the career
      // player. The defense stick is applied later in the native player step.
      if(c&&b&&root.RBC27.modifiers('control.manualMovement').apply(false,{player:p,cont:c})){
        if(!steerRoute(p,c,b))p.gmljforce=0;
        return;
      }
      // Native destination has a controller-stick shortcut for ANY carrier.
      // Give an uncontrolled teammate the ordinary received-ball AI instead.
      var deny=c&&b&&b.gmlholder==p.id&&!allowed(p,c)&&g&&g.gmlgamepad;
      var pad=deny?g.gmlgamepad:null,result;
      if(deny)g.gmlgamepad=false;
      try{result=native.apply(this,arguments);}finally{if(deny)g.gmlgamepad=pad;}
      if(c&&b&&steerRoute(p,c,b))return result;
      if(c&&b)root.RBC27.modifiers('control.cpuReceiverOffense').apply(null,{player:p,cont:c,ball:b});
      var who = steerer(p);
      if (who === 'local') {
        var keys = keyHeading();
        if (keys != null) apply(p, keys);
        else if (enabled(p, c) && carryKey(p) === localKey) apply(p, local.heading);
      } else if (who === 'remote') { var r = remoteFor(p); if (r) apply(p, r.heading); }
      return result;
    };
  });

  // ---- Guest device (online). head2head-gameplay.js calls guestPointer from
  // its pointer handler while the guest's runner has the ball, with the
  // play id and the screen position scaled to room-sized pixels. Returns the
  // messages to send ({action: 'runner-steer', heading},
  // {action: 'runner-flick', dx, dy}, {action: 'runner-dive'}), or null when
  // the guest's DRAG TO RUN setting is off (the online file then keeps native swipes).
  var guest = makeStick(), guestPlay = null, guestSent = null, guestSentAt = 0;
  function guestPointer(type, x, y, play) {
    if (!root.RBC27.on('touchStick')) return null;
    if (play !== guestPlay) { guestPlay = play; guest.newCarry(); guestSent = null; }
    if (type === 'pointermove' && !guest.press) return [];
    if (type === 'pointerdown') guest.press = null; // a lift we never saw
    var t = Date.now(), isDown = type === 'pointerdown' || type === 'pointermove';
    var ev = guest.feed(isDown, x, y, t), out = [];
    if (ev && ev.kind === 'dive') out.push({action: 'runner-dive'});
    if (ev && ev.kind === 'flick' && Math.hypot(ev.dx, ev.dy) > 20) out.push({action: 'runner-flick', dx: ev.dx, dy: ev.dy});
    var h = guest.heading;
    // Send a new heading when it turns 4 degrees or more (or at most every
    // 250ms for smaller turns), and always on the lift.
    var small = typeof h === 'number' && typeof guestSent === 'number' &&
      Math.abs(((h - guestSent + 540) % 360) - 180) < 4 && t - guestSentAt < 250;
    if ((h !== guestSent && !small) || (ev && h != null)) {
      out.unshift({action: 'runner-steer', heading: h});
      guestSent = h; guestSentAt = t;
    }
    return out;
  }
  // Host side: what the guest's device sent, for the carrier holding the ball.
  function remoteSteer(heading, holder) {
    if (heading !== null && heading !== 'stop' && !Number.isFinite(Number(heading))) return;
    remote.holder = holder;
    remote.heading = heading === null || heading === 'stop' ? heading : ((Number(heading) % 360) + 360) % 360;
    stats.remoteSteers++;
  }
  function remoteDive(holder) { remote.holder = holder; remote.dive = true; }

  root.RBC27OffenseTouch = {
    on: enabled, stats: stats, guestPointer: guestPointer, remoteSteer: remoteSteer, remoteDive: remoteDive,
    state: function () { return {heading: local.heading, pressed: !!local.press, remote: remote.heading}; }
  };
})(typeof window !== 'undefined' ? window : null);
