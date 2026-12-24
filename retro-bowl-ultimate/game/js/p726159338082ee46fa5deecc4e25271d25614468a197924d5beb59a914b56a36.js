/* RBC27 debug overlay: the hidden panel that shows live play numbers and
 * edits the knobs in html5game/mod/tuning.js. It hosts no gameplay: the
 * defense features it used to contain are html5game/mod/gameplay/
 * defense-controls.js.
 * (Original notes follow.)
 * The defense tuning below ships on: every player gets the base values in
 * `knobs`, with or without the overlay, scaled by difficulty offline and at
 * full strength online (see ONLINE_NATIVE).
 * The overlay is off by default. Enable with ?debug=1 (remembered on this device) and
 * disable with ?debug=0. Where there is no address bar (an installed Home
 * Screen app), open Options > CREDITS and tap the name KEE WHI 7 times
 * within 4 seconds to open it (or disable while open). The panel stays hidden
 * on ordinary launches even when test features remain enabled. Shows live defender/receiver movement and tackle
 * progress, and exposes the tuning (saved on this device, overriding the
 * shipped values) so each feature can be switched off to compare.
 * Loaded after the gameplay hooks so it can wrap their final versions.
 */
(function (root) {
  'use strict';
  if (!root || !root.document || root.__rbc27DebugOverlay || !root.RBC27Knobs) return;
  root.__rbc27DebugOverlay = true;
  var K0 = root.RBC27Knobs;

  var STORE_FLAG = K0.STORE_FLAG;
  var enabled = K0.debug;

  // Debug feature state is persistent; panel visibility is not. An explicit
  // request survives exactly one reload, when enabling debug on the credits page.
  var OPEN_ONCE = 'rbc27-debug-panel-once';
  var panelWanted = enabled && !!K0.openRequested;
  try {
    var requested = root.sessionStorage.getItem(OPEN_ONCE);
    root.sessionStorage.removeItem(OPEN_ONCE);
    if (enabled && requested === '1') panelWanted = true;
  } catch (_) {}
  var reloading = false, secretTaps = [], down = null;
  function creditTarget(e) {
    if (!e.isTrusted || e.isPrimary === false || e.button !== 0 ||
        !root.RBC27Credits || !root.RBC27Credits.visible) return null;
    var t = e.target;
    var hit = t && t.closest && t.closest('#rbc-credits [data-rbc-debug-tap]');
    if (!hit || !hit.isConnected || !hit.getClientRects().length) return null;
    return hit;
  }
  function resetGesture() { secretTaps.length = 0; down = null; }
  function hidePanel() {
    panelWanted = false;
    if (panel) panel.style.display = 'none';
  }
  function showPanel() {
    panelWanted = true;
    if (panel) panel.style.display = '';
    else build();
  }
  function changeDebug(turnOn) {
    if (reloading) return;
    try {
      if (turnOn) root.localStorage.setItem(STORE_FLAG, '1');
      else root.localStorage.removeItem(STORE_FLAG);
    } catch (_) { return; }
    try {
      if (turnOn) root.sessionStorage.setItem(OPEN_ONCE, '1');
      else root.sessionStorage.removeItem(OPEN_ONCE);
    } catch (_) {}
    reloading = true;
    hidePanel();
    try {
      var toast = root.document.createElement('div');
      toast.textContent = turnOn ? 'Debug on, reloading...' : 'Debug off, reloading...';
      toast.style.cssText = 'position:fixed;z-index:2147483647;left:50%;top:40%;transform:translateX(-50%);' +
        'background:#000c;color:#fff;font:700 15px system-ui,sans-serif;padding:10px 16px;border-radius:8px;';
      root.document.body.appendChild(toast);
    } catch (_) {}
    root.setTimeout(function () { root.location.reload(); }, 700);
  }
  // Only completed, primary, genuine taps on the visible credits name count.
  // Scrolling, multi-touch, controller-generated events and hidden credits
  // cannot accumulate the gesture.
  root.addEventListener('pointerdown', function (e) {
    var hit = creditTarget(e);
    if (!hit || reloading || down) { resetGesture(); return; }
    down = { hit: hit, id: e.pointerId, x: e.clientX, y: e.clientY, time: Date.now() };
  }, true);
  root.addEventListener('pointercancel', resetGesture, true);
  root.addEventListener('pointermove', function (e) {
    if (down && e.pointerId === down.id && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) resetGesture();
  }, true);
  root.addEventListener('pointerup', function (e) {
    var tap = down;
    down = null;
    var now = Date.now();
    if (!tap || creditTarget(e) !== tap.hit || e.pointerId !== tap.id ||
        now - tap.time > 600 || Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 12 || reloading) {
      resetGesture(); return;
    }
    secretTaps.push(now);
    while (secretTaps.length && now - secretTaps[0] > 4000) secretTaps.shift();
    if (secretTaps.length < 7) return;
    resetGesture();
    if (enabled && !panelWanted) showPanel();
    else changeDebug(!enabled);
  }, true);

  // Testers reload a lot; hide the trial's Install app / Fullscreen buttons
  // and the install dialog it opens once per session.
  if (enabled) try {
    var hide = root.document.createElement('style');
    hide.textContent = '#rbc27-install-app,#rbc27-fullscreen-button,#rbc27-install-help,' +
      '#rbc27-ios-install-tip{display:none!important}';
    (root.document.head || root.document.documentElement).appendChild(hide);
  } catch (_) {}

  var ASSET_CONTROLLER = 0x69, ASSET_OFFENSE = 0x6c, ASSET_DEFENSE = 0x6d;
  var defense = root.RBDefense;
  var K = root.RBC27Knobs;
  var knobs = K.knobs, KNOB_SECTIONS = K.sections, tuning = K.tuning;
  var baseValue = K.baseValue, saveTuning = K.save;
  // Dive/jump helpers from the defense features (defense-controls.js).
  var DC = root.RBC27DefenseControls || {};
  function isDB(p) { var r = Number(p && p.gmlposition); return r === 8 || r === 9; }
  function isReceiver(p) { var r = Number(p && p.gmlposition); return r === 3 || r === 4; }

  // ---- Live sampling, once per animation frame.
  function list(asset) {
    try { return root.GetWithArray(root.YYASSET_REF(asset)) || []; } catch (_) { return []; }
  }
  function speed(p) { return Math.hypot(Number(p.hspeed) || 0, Number(p.vspeed) || 0); }
  function fmt(n, d) { return Number.isFinite(n) ? n.toFixed(d == null ? 2 : d) : '-'; }

  var play = null;
  // Other scripts read RBC27Debug.tuning for their own toggles and fall back
  // to their defaults without it, so only expose it with the overlay on.
  if (enabled) root.RBC27Debug = {plays: [], tuning: tuning, current: function () { return play; },
    dive: function () { return DC.tryDive && DC.tryDive(); }, dives: function () { return DC.dives ? DC.dives() : 0; },
    jump: function () { return DC.tryJump && DC.tryJump(); }, jumps: function () { return DC.jumps ? DC.jumps() : 0; },
    ballStats: function () { return root.RBC27Catching ? root.RBC27Catching.stats() : null; }};

  function sample() {
    var cont = list(ASSET_CONTROLLER)[0];
    var ballRef = root.global && root.global.gmlmaster_ball;
    var ball = null;
    try { ball = ballRef != null && ballRef !== -4 ? root.GetWithArray(ballRef)[0] : null; } catch (_) {}
    // Burst, coverage bar, switch and stiff arms run in defense-controls.js.
    var snap = !!(defense && defense.liveSnap && cont && Number(cont.gmlstate) === 2);
    if (!enabled) {
      // Without the overlay there is nothing to sample.
      play = null;
      return null;
    }
    if (!snap) {
      if (play && enabled) { root.RBC27Debug.plays.push(play); if (root.RBC27Debug.plays.length > 200) root.RBC27Debug.plays.shift(); }
      play = null;
      return {cont: cont, ball: ball};
    }
    var defenders = list(ASSET_DEFENSE), offense = list(ASSET_OFFENSE);
    var selected = defense.selected && !defense.selected.gmldead ? defense.selected : null;
    var carrier = null;
    if (ball && ball.gmlholder && ball.gmlholder !== -4) {
      try { carrier = root.GetWithArray(ball.gmlholder)[0] || null; } catch (_) {}
      if (carrier && !carrier.gmloffense) carrier = null;
    }
    // Focus on the ball carrier once there is one; otherwise the receiver
    // closest to your defender (the one you are most likely covering).
    var focus = carrier;
    if (!focus && selected) {
      var best = Infinity;
      offense.forEach(function (o) {
        if (!o || !isReceiver(o)) return;
        var d = Math.hypot(o.x - selected.x, o.y - selected.y);
        if (d < best) { best = d; focus = o; }
      });
    }
    if (!play) play = {start: Date.now(), userPeak: 0, focusPeak: 0, minGap: Infinity,
      wrPeak: 0, dbPeak: 0, tackleMax: 0, result: null};
    defenders.forEach(function (d) { if (d && isDB(d)) play.dbPeak = Math.max(play.dbPeak, speed(d)); });
    offense.forEach(function (o) { if (o && isReceiver(o)) play.wrPeak = Math.max(play.wrPeak, speed(o)); });
    if (selected) play.userPeak = Math.max(play.userPeak, speed(selected));
    if (focus) play.focusPeak = Math.max(play.focusPeak, speed(focus));
    if (selected && focus) play.minGap = Math.min(play.minGap, Math.hypot(focus.x - selected.x, focus.y - selected.y));
    var tackle = null;
    if (carrier) {
      var need = (Number(carrier.gmlstrength) || 0) * (Number(carrier.gmlmy_tackle_limit) || 0);
      tackle = {count: Number(carrier.gmltacklecount) || 0, need: need,
        stiff: Math.max(0, Math.floor(Number(carrier.gmlstiff_arm) || 0))};
      if (need > 0) play.tackleMax = Math.max(play.tackleMax, tackle.count / need);
    }
    return {cont: cont, ball: ball, selected: selected, focus: focus, carrier: carrier, tackle: tackle};
  }

  // ---- DOM panel. Touches on it never reach the game canvas.
  var panel, readout, tuningBox, refreshGemTesting, collapsed = false, tuningOpen = false;
  function stop(node) {
    ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchend', 'touchmove',
     'mousedown', 'mouseup', 'click'].forEach(function (type) {
      node.addEventListener(type, function (e) { e.stopPropagation(); }, {passive: true});
    });
  }
  function addGemTesting(parent, gems) {
    var doc = root.document, list = [], fingerprint;
    var box = doc.createElement('details'), title = doc.createElement('summary');
    box.style.cssText = 'margin-top:5px;border-top:1px solid #fff3;padding-top:3px;';
    title.textContent = 'Player gem testing';
    title.style.cssText = 'cursor:pointer;font-weight:700;';
    box.appendChild(title);
    function select(label, id) {
      var row = doc.createElement('label'), field = doc.createElement('select');
      row.style.cssText = 'display:block;margin-top:4px;';
      row.textContent = label;
      field.dataset.gemTest = id;
      field.style.cssText = 'display:block;width:100%;font:inherit;min-height:26px;';
      row.appendChild(field); box.appendChild(row);
      return field;
    }
    function choice(field, value, label) {
      var item = doc.createElement('option');
      item.value = value; item.textContent = label; field.appendChild(item);
    }
    var roster = select('Player', 'player');
    var trait = select('Ability', 'ability');
    var rarity = select('Rarity', 'rarity');
    [['rare','Rare'], ['elite','Elite'], ['generational','Generational']].forEach(function (pair) {
      choice(rarity, pair[0], pair[1]);
    });
    rarity.value = 'generational';
    function button(label, id, handler) {
      var b = doc.createElement('button');
      b.type = 'button'; b.textContent = label; b.dataset.gemTest = id;
      b.style.cssText = 'font:inherit;margin:4px 4px 0 0;';
      b.addEventListener('click', handler);
      box.appendChild(b);
      return b;
    }
    function selected() { return list.find(function (p) { return String(p.slot) === roster.value; }); }
    var apply = button('Apply', 'apply', function () {
      var p = selected();
      if (p) gems.setTestGem(p.slot, rarity.value + (trait.value ? ':' + trait.value : ''), p.key);
      refresh();
    });
    var restore = button('Restore player', 'restore', function () {
      var p = selected();
      if (p) gems.setTestGem(p.slot, '', p.key);
      refresh();
    });
    var clear = button('Clear all', 'clear', function () { gems.clearTestGems(); refresh(); });
    var note = doc.createElement('div');
    note.setAttribute('role', 'status');
    note.style.cssText = 'margin-top:4px;opacity:.8;';
    box.appendChild(note);
    function playerChanged() {
      var p = selected(), parts = p && p.assigned.split(':');
      var previous = trait.value;
      var options = p ? p.options : [];
      trait.textContent = '';
      options.forEach(function (opt) { choice(trait, opt.id, opt.name); });
      if (p && p.assigned) { rarity.value = parts[0]; trait.value = parts[1] || ''; }
      else if (options.some(function (opt) { return opt.id === previous; })) trait.value = previous;
      else if (options.length) trait.value = options[0].id;
      roster.disabled = trait.disabled = rarity.disabled = apply.disabled = !p;
      restore.disabled = !p || !p.assigned;
      clear.disabled = !list.some(function (player) { return player.assigned; });
      note.textContent = !p ? 'Open an offline college dynasty to pick a player.' :
        (p.assigned ? 'Test gem active. ' : '') + 'Takes effect by the next snap. Clears on reload or save change.';
    }
    function refresh() {
      if (!box.open) return;
      var next = gems.debugRoster(), signature = JSON.stringify(next);
      if (signature === fingerprint) return;
      var current = selected();
      fingerprint = signature; list = next;
      roster.textContent = '';
      list.forEach(function (p) { choice(roster, String(p.slot), p.name + (p.assigned ? ' [TEST]' : '')); });
      var same = current && list.find(function (p) { return p.key === current.key; });
      if (same || list.length) roster.value = String((same || list[0]).slot);
      playerChanged();
    }
    roster.addEventListener('change', playerChanged);
    box.addEventListener('toggle', refresh);
    parent.appendChild(box);
    return refresh;
  }
  function build() {
    if (panel || !root.document.body) return;
    panel = root.document.createElement('div');
    panel.id = 'rbc27-debug';
    panel.style.cssText = 'position:fixed;z-index:2147483640;top:calc(env(safe-area-inset-top,0px) + 4px);' +
      'left:calc(env(safe-area-inset-left,0px) + 4px);max-width:250px;background:rgba(0,0,0,.82);color:#e8f0ff;' +
      // Landscape phones are short: keep the panel on screen and let it
      // scroll. pan-y lets a vertical swipe scroll even when it starts on a
      // slider, while a sideways drag still moves the slider.
      'max-height:calc(100dvh - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px) - 8px);' +
      'box-sizing:border-box;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;touch-action:pan-y;' +
      'font:11px/1.35 ui-monospace,Menlo,monospace;padding:6px 8px;border-radius:6px;' +
      '-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;';
    var head = root.document.createElement('div');
    var debugTitle = root.RBC27Ultimate?.enabled('brand') ? root.RBC27Ultimate.shortTitle : 'RBC27';
    head.textContent = debugTitle + ' DEBUG ▾';
    head.style.cssText = 'font-weight:700;cursor:pointer;';
    head.addEventListener('click', function () {
      collapsed = !collapsed;
      head.textContent = debugTitle + (collapsed ? ' DEBUG ▸' : ' DEBUG ▾');
      tuneToggle.style.display = collapsed ? 'none' : '';
      readout.style.display = collapsed || tuningOpen ? 'none' : '';
      tuningBox.style.display = collapsed || !tuningOpen ? 'none' : '';
    });
    readout = root.document.createElement('pre');
    readout.style.cssText = 'margin:4px 0;white-space:pre;font:inherit;';
    var tuneToggle = root.document.createElement('button');
    tuneToggle.type = 'button';
    tuneToggle.textContent = 'Tuning ▸';
    tuneToggle.style.cssText = 'font:inherit;';
    tuneToggle.addEventListener('click', function () {
      tuningOpen = !tuningOpen;
      tuneToggle.textContent = tuningOpen ? 'Tuning ▾' : 'Tuning ▸';
      tuningBox.style.display = tuningOpen ? '' : 'none';
      // The live readout is hidden while tuning, to leave room for sliders.
      readout.style.display = tuningOpen ? 'none' : '';
    });
    tuningBox = root.document.createElement('div');
    tuningBox.style.display = 'none';
    var jump = root.document.createElement('button');
    jump.id = 'rbc-career-teleport';
    jump.textContent = 'Career Teleport';
    jump.style.cssText = 'width:100%;margin:5px 0;cursor:pointer';
    jump.addEventListener('click', function () {
      if (!root.RBC27Journey || root.RBC27Career.onlineBusy()) return;
      tuning.careerCoach = true;
      tuning.crDemoMode = 0;
      saveTuning();
      refreshers.forEach(function (sync) { sync(); });
      if (root.RBC27Journey.teleport()) hidePanel();
      else jump.textContent = 'Enable Career and reload';
    });
    tuningBox.appendChild(jump);
    var gems = root.RBC27RecruitGems;
    if (gems && typeof gems.debugRoster === 'function') refreshGemTesting = addGemTesting(tuningBox, gems);
    // Sections fold open and closed (remembered on this device). A dot
    // marks a knob you changed from what ships, and each section header
    // counts them, so a tester can see at a glance what differs.
    var STORE_OPEN = 'rbc27-debug-open', openSections = {};
    try { openSections = JSON.parse(root.localStorage.getItem(STORE_OPEN) || '{}') || {}; } catch (_) {}
    var byKey = {}, listed = {}, refreshers = [];
    knobs.forEach(function (k) { byKey[k.key] = k; });
    var sections = KNOB_SECTIONS.map(function (sec) {
      var ks = sec.keys.map(function (key) { listed[key] = true; return byKey[key]; }).filter(Boolean);
      return {name: sec.name, knobs: ks};
    }).filter(function (sec) { return sec.knobs.length; }); // a section whose knobs all shipped is hidden
    var other = knobs.filter(function (k) { return !listed[k.key]; });
    if (other.length) sections.push({name: 'Other', knobs: other});
    function changed(k) {
      return k.toggle ? !!tuning[k.key] !== baseValue(k) : Math.abs(Number(tuning[k.key]) - baseValue(k)) > 1e-9;
    }
    function knobRow(k, onChange) {
      var row = root.document.createElement('label');
      row.style.cssText = 'display:block;margin-top:3px;';
      var mark = root.document.createElement('span');
      mark.style.cssText = 'color:#ffd75e;';
      var text = root.document.createElement('span');
      var input = root.document.createElement('input');
      input.dataset.key = k.key;
      function showMark() { mark.textContent = changed(k) ? '\u25CF ' : ''; }
      if (k.toggle) {
        input.type = 'checkbox'; input.checked = tuning[k.key];
        input.style.cssText = 'margin:0 5px 0 0;vertical-align:middle;';
        text.textContent = k.label + (k.on ? '' : ' [TEST]');
        input.addEventListener('change', function () { tuning[k.key] = input.checked; saveTuning(); showMark(); onChange(); });
        row.style.marginTop = '7px';
        row.appendChild(input); row.appendChild(mark); row.appendChild(text);
        showMark();
        return {row: row, sync: function () { input.checked = tuning[k.key]; showMark(); }};
      }
      if(k.select && k.names){
        var select=root.document.createElement('select');
        select.dataset.key=k.key;
        select.style.cssText='display:block;width:100%;font:inherit;margin:3px 0;';
        k.names.forEach(function(name,i){
          var option=root.document.createElement('option');
          option.value=String(i);option.textContent=name;select.appendChild(option);
        });
        text.textContent=k.label;select.value=String(tuning[k.key]);
        select.addEventListener('change',function(){
          tuning[k.key]=Number(select.value);saveTuning();showMark();onChange();
        });
        row.appendChild(mark);row.appendChild(text);row.appendChild(select);showMark();
        return {row:row,sync:function(){select.value=String(tuning[k.key]);showMark();}};
      }
      input.type = 'range'; input.min = k.min; input.max = k.max; input.step = k.step;
      input.value = tuning[k.key];
      input.style.cssText = 'width:100%;margin:0;touch-action:pan-y;';
      function label() {
        var v = Number(tuning[k.key]);
        text.textContent = k.label + (k.names ? ': ' + (k.names[Math.round(v)] || v) : k.pct ? ' ' + Math.round(v * 100) + '%' :
          k.step === 1 ? ' ' + v.toFixed(0) : k.plain ? ' ' + Number(v.toFixed(2)) : ' \u00D7' + v.toFixed(2));
        showMark();
      }
      input.addEventListener('input', function () { tuning[k.key] = Number(input.value); label(); saveTuning(); onChange(); });
      label();
      row.appendChild(mark); row.appendChild(text); row.appendChild(input);
      return {row: row, sync: function () { input.value = tuning[k.key]; label(); }};
    }
    sections.forEach(function (sec) {
      var box = root.document.createElement('details');
      box.open = !!openSections[sec.name];
      box.style.cssText = 'margin-top:5px;border-top:1px solid rgba(255,255,255,.18);padding-top:3px;';
      var sum = root.document.createElement('summary');
      sum.style.cssText = 'cursor:pointer;font-weight:700;';
      function header() {
        var n = sec.knobs.filter(changed).length;
        sum.textContent = sec.name + (n ? '  \u25CF' + n : '');
      }
      box.appendChild(sum);
      sec.knobs.forEach(function (k) {
        var r = knobRow(k, header);
        refreshers.push(function () { r.sync(); header(); });
        box.appendChild(r.row);
      });
      // A section of startup switches is applied together, on a new boot.
      if (sec.knobs.every(function (k) { return k.toggle && k.reload; })) {
        var actions = root.document.createElement('div');
        actions.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;margin-top:8px';
        function action(label, click) {
          var button = root.document.createElement('button');
          button.type = 'button'; button.textContent = label; button.style.cssText = 'font:inherit;padding:4px';
          button.addEventListener('click', click); actions.appendChild(button);
        }
        function setGroup(value) {
          sec.knobs.forEach(function (k) { tuning[k.key] = value; });
          saveTuning();
          refreshers.forEach(function (sync) { sync(); });
        }
        action('All on', function () { setGroup(true); });
        action('All off', function () { setGroup(false); });
        action('Apply & reload', function () {
          if (root.RBC27?.online() || root.RBC27Online?.busy || root.RBSaveStorage?.unsavedWrites?.()) {
            hint.textContent = 'Finish online play and wait for saves before applying.';
            return;
          }
          saveTuning(); root.location.reload();
        });
        box.appendChild(actions);
        var hint = root.document.createElement('div');
        hint.textContent = 'Apply from the main menu. These switches take effect after a reload.';
        hint.style.cssText = 'opacity:.8;margin:4px 0'; box.appendChild(hint);
      }
      header();
      box.addEventListener('toggle', function () {
        openSections[sec.name] = box.open;
        try { root.localStorage.setItem(STORE_OPEN, JSON.stringify(openSections)); } catch (_) {}
      });
      tuningBox.appendChild(box);
    });
    var reset = root.document.createElement('button');
    reset.type = 'button'; reset.textContent = 'Reset all to shipped values';
    reset.style.cssText = 'margin-top:7px;font:inherit;';
    reset.addEventListener('click', function () {
      knobs.forEach(function (k) { tuning[k.key] = baseValue(k); });
      saveTuning();
      if (refreshGemTesting) { gems.clearTestGems(); refreshGemTesting(); }
      refreshers.forEach(function (f) { f(); });
    });
    tuningBox.appendChild(reset);
    var note = root.document.createElement('div');
    note.textContent = '[TEST] = off in the shipped game. \u25CF = changed from shipped.';
    note.style.cssText = 'opacity:.7;margin-top:3px;';
    tuningBox.appendChild(note);
    var hideButton = root.document.createElement('button');
    hideButton.type = 'button'; hideButton.textContent = 'Hide';
    hideButton.style.cssText = 'font:inherit;margin-left:5px;';
    hideButton.addEventListener('click', hidePanel);
    var disableButton = root.document.createElement('button');
    disableButton.type = 'button'; disableButton.textContent = 'Disable debug';
    disableButton.style.cssText = 'font:inherit;margin-left:5px;';
    disableButton.addEventListener('click', function () { changeDebug(false); });
    panel.appendChild(head); panel.appendChild(readout); panel.appendChild(tuneToggle);
    panel.appendChild(hideButton); panel.appendChild(disableButton); panel.appendChild(tuningBox);
    stop(panel);
    root.document.body.appendChild(panel);
  }

  // The readout keeps what testers still use: play state, the Realism
  // level, last game's morale and the online network numbers. The old
  // defense-testing counters (speeds, gaps, blitz reads, dives) were
  // dropped Dec 15; RBC27Debug.plays still records each play's peaks.
  function render(s) {
    var lines = [];
    var c = s.cont;
    lines.push('state ' + (c ? c.gmlstate : '-') + '  down ' + (c ? c.gmldown : '-') +
      '  snap ' + (defense && defense.liveSnap ? 'LIVE' : '-'));
    var rz = root.RBC27Realism, rl = rz && c ? rz.level(c) : null;
    if (rl !== null && rl !== undefined)
      lines.push('realism ' + fmt(rz.unitGap(c), 1) + ' +p ' + fmt(rz.prestigeGap(c), 1) + ' +t ' + fmt(rz.targetGap(c), 1) +
        ' = ' + ['Easy', 'Medium', 'Hard', 'Heisman'][Math.round(rl) - 1] + ' ' + fmt(rl, 1));
    var mr = typeof root.RBC27Debug_morale === 'function' ? root.RBC27Debug_morale() : null;
    if (mr && !(c && c.gmlstate != null && defense && defense.liveSnap))
      lines.push('last game morale ' + mr.moraleBefore + ' -> ' + mr.moraleAfter +
        (mr.toggle ? ' (by role)' : ' (native)') +
        '\neach player: native ' + fmt(mr.nativeAvg, 1) + ', role ' + fmt(mr.rolesAvg, 1));
    if (root.RBC27H2HGameplay && root.RBC27H2HGameplay.active) {
      var net = root.RBC27H2HGameplay.performance;
      if (net) {
        lines.push('H2H ' + (net.smoothing ? 'smoothing ON' : 'legacy') +
          '  ping ' + (net.pingMs == null ? '-' : Math.round(net.pingMs)) + 'ms');
        lines.push('fps ' + net.fps + '  snapshots/s ' + net.snapshotHz +
          '  jitter ' + net.jitterMs + 'ms  buffer ' + net.bufferDelayMs + 'ms');
        lines.push('snapshot age ' + (net.snapshotAgeMs == null ? '-' : net.snapshotAgeMs) +
          'ms  stalled ' + net.stalledPercent + '%  recoveries ' + net.recoveries);
        lines.push('stale ' + net.staleSnapshots + '  send drops ' + net.skippedSnapshots +
          '  render/apply ' + net.renderMs + '/' + net.applyMs + 'ms');
      }
    }
    readout.textContent = lines.join('\n');
  }

  var lastRender = 0;
  function frame(now) {
    try {
      var s = sample();
      if (!panelWanted) return;
      if (!panel) build();
      if (panel && !collapsed && now - lastRender > 150) {
        if (!tuningOpen) render(s);
        else if (refreshGemTesting) refreshGemTesting();
        lastRender = now;
      }
    } catch (_) { /* debugging must never break gameplay */ }
    finally { root.requestAnimationFrame(frame); }
  }
  if (enabled) root.requestAnimationFrame(frame);
  if (enabled && root.console) root.console.info('[RBC27 debug] mode enabled; use credits gesture to open panel');
})(typeof window !== 'undefined' ? window : null);
