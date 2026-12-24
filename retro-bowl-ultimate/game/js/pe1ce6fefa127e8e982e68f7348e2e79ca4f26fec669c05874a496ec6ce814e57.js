/* RBC27 exhibition stadium pick: play any matchup at any school's stadium.
 *
 * The exhibition setup screen gets CPU SIM and STADIUM buttons. The former
 * starts a spectator game through gameplay/exhibition-sides.js. STADIUM opens a
 * list of every school with its own field (search by name). The pick is kept
 * on this device, not in a save:
 *   - Home team: the native behaviour (P2's stadium).
 *   - A school: its normal field and endzones (a road trip).
 *   - Neutral site: a separate list of generic, bowl and rivalry field art.
 *     Each venue uses the same field composition rules as regular bowls.
 * field-switcher.js reads the pick through RBC27ExhibitionVenue(). A domed
 * venue is resolved by stadium-roofs.js before native weather rolls.
 *
 * Shipped (debug switch retired Dec 7). Shared picker for Exhibition and
 * online host lobbies; online venue comes from match settings, never local storage.
 * CFPA Title Game is opt-in via the cfpaTitleGame debug toggle (selection only).
 */
(function (root) {
  'use strict';
  if (!root || root.__rbc27Stadium) return;
  root.__rbc27Stadium = true;

  var KEY = 'rbc27-exh-venue';
  var CFPA = 'bowl:990001'; // private league venue; never a scheduled competition
  root.RBC27.knobs('New features (test)', [{key: 'cfpaTitleGame', label: 'CFPA Title Game', toggle: true, on: false}]);
  root.RBC27.feature({id: 'cfpaTitleGame', area: 'gameday', name: 'CFPA Title Game', default: false, released: false, online: 'both'});
  // Only selection is debug-gated. Online guests render the host's shared choice.
  function venueSelectable(uid) { return uid !== CFPA || !!(root.RBC27Knobs && root.RBC27Knobs.debug && root.RBC27.on('cfpaTitleGame')); }
  var teams = [], neutralSites = []; // {uid, name, logo}
  var neutralMenu = false;

  function on() { return true; } // shipped; debug switch retired Dec 7
  function load() {
    try {
      var v = JSON.parse(root.localStorage.getItem(KEY) || 'null');
      if (!v || !venueSelectable(v.uid)) return null;
      if (Number(v.uid) > 0) return {uid: Number(v.uid), neutral: !!v.neutral};
      if (/^(neutral|bowl:\d+|rivalry:\d+:\d+)$/.test(String(v.uid))) return {uid: String(v.uid), neutral: true};
      return null;
    } catch (_) { return null; }
  }
  function save(v) {
    try {
      if (v && venueSelectable(v.uid)) root.localStorage.setItem(KEY, JSON.stringify(v));
      else root.localStorage.removeItem(KEY);
    } catch (_) {}
  }
  function teamName(uid) {
    var all = teams.concat(neutralSites);
    for (var i = 0; i < all.length; i++) if (all[i].uid === uid) return all[i].name;
    return uid === 'neutral' ? 'Neutral Site' : typeof uid === 'string' ? 'Neutral Site' : 'Team ' + uid;
  }

  // Field list: lookup.csv rows with a field file.
  fetch('html5game/v2/lookup.csv?v=cfpa-title-20261212').then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
    var seen = {}, seenNeutral = {};
    t.split(/\r?\n/).slice(1).forEach(function (line) {
      var p = line.split('\t'), uid = Number(p[0]), key = p[0], file = p[2];
      if (!file || !/\.png$/i.test(file)) return;
      if (uid > 0 && !seen[uid]) {
        seen[uid] = true;
        teams.push({uid: uid, name: p[1], logo: p[4] || ''});
      } else if (/^(neutral|bowl:\d+|rivalry:\d+:\d+)$/.test(key)) {
        // Multiple years of a bowl share art. Keep one choice per named venue;
        // generic fallback playoff textures are not separate real venues.
        if (file === '_basic.png' && key !== 'neutral') return;
        var dedup = p[1].toLowerCase() + '|' + file.toLowerCase();
        if (seenNeutral[dedup]) return;
        seenNeutral[dedup] = true;
        neutralSites.push({uid: key, name: p[1], logo: ''});
      }
    });
    teams.sort(function (a, b) { return a.name.localeCompare(b.name); });
    neutralSites.sort(function (a, b) {
      return a.uid === 'neutral' ? -1 : b.uid === 'neutral' ? 1 : a.name.localeCompare(b.name);
    });
    if (overlay && overlay.style.display !== 'none') render();
    if (liveButton) liveButton.gmltext = buttonText();
  }).catch(function () {});
  function online() { return root.RBC27.online(); }
  // The venue for the game being set up or played, or null for native.
  root.RBC27ExhibitionVenue = function () {
    try {
      if (online()) return root.RBC27H2HGameplay?.venue || null;
      if (!on() || !root.global || !root.global.gmlexhibition || (root.RBC27HighSchools && root.RBC27HighSchools.active())) return null;
    } catch (_) { return null; }
    // A borrowed exhibition can supply a venue without editing the picker.
    const saved = load();
    return root.RBC27.modifiers ? root.RBC27.modifiers('exhibition.venue').apply(saved, {}) : saved;
  };

  // ---- STADIUM button on the exhibition setup screen (rm_exhibition), bottom
  // centre between the settings buttons and the play arrow, built from the
  // CHANGE TEAM button so it matches. (The options room is already full.)
  var BUTTON_ID = 109904, CPU_SIM_ID = 109906;
  function buttonText() {
    var v = load();
    if (!v) return 'Stadium\r\nHome';
    var n = teamName(v.uid);
    return 'Stadium\r\n' + (n.length > 12 ? n.slice(0, 11) + '.' : n);
  }
  var liveButton = null;
  function addButton() {
    var game = root.JSON_game, rooms = game && game.GMRooms, room = null;
    if (!Array.isArray(rooms)) return;
    for (var i = 0; i < rooms.length; i++) if (rooms[i] && rooms[i].pName === 'rm_exhibition') { room = rooms[i]; break; }
    if (!room || !Array.isArray(room.pInstances)) return;
    var source = null;
    room.pInstances.forEach(function (d) { if (d.id === 100793) source = d; });   // CHANGE TEAM (P1)
    if (!source || room.pInstances.some(function (d) { return d.id === BUTTON_ID; })) return;
    // Two physical controllers use this space for P1's Ready button.
    room.pInstances.push(Object.assign({}, source, {id: CPU_SIM_ID, x: 92, y: 232, scaleX: 2.65,
      pPreCreateCode: function (inst) {
        var sides = root.RBC27ExhibitionSides;
        inst.gmltext = 'CPU SIM';
        inst.visible = inst.gmlactive = !!(sides && sides.cpuSimAvailable());
        inst.gmlonClickAction = function (self, other) { sides.startCpuSim(self, other); };
      }}));
    var scale = 3.2;   // ~102 px wide in the 480-px room
    room.pInstances.push(Object.assign({}, source, {id: BUTTON_ID, x: Math.round(240 - 16 * scale), y: 232, scaleX: scale,
      pPreCreateCode: function (inst) {
        liveButton = inst;
        inst.gmltext = buttonText();
        inst.gmlonClickAction = function (self) { liveButton = self; if (!(root.RBC27HighSchools && root.RBC27HighSchools.active())) openPicker(); };
        if (root.RBC27HighSchools && root.RBC27HighSchools.active()) { inst.gmltext = root.RBC27HighSchools.proSelection?.() ? 'Stadium\r\nHome' : 'Stadium\r\nGeneric'; inst.gmlactive = false; }
        if (!on()) { inst.visible = false; inst.gmlactive = false; }
      }}));
    (room.layers || []).forEach(function (layer) {
      if (layer.pName === 'Instances' && Array.isArray(layer.iinstIDs)) {
        layer.iinstIDs.push(CPU_SIM_ID, BUTTON_ID);
        layer.icount = layer.iinstIDs.length;
      }
    });
  }
  try { addButton(); } catch (e) { console.warn('[Stadium] Exhibition button not added', e); }

  // ---- picker overlay (same look as the home screen: navy, white boxes, pixel font)
  var overlay = null;
  function css() {
    var s = document.createElement('style');
    s.textContent = [
      "#rbc-stadium{--rbc-ui-fill:var(--rbu-fill,#0b3069);--u:min(1dvh,.44vw);position:fixed;inset:0;z-index:2147483641;background:var(--rbu-fill,#0b3069);color:#fff;font-family:RBCOperator8,monospace;",
      "display:flex;flex-direction:column;gap:calc(var(--u)*2.5);padding:calc(var(--u)*4 + env(safe-area-inset-top)) calc(var(--u)*5 + env(safe-area-inset-right)) calc(var(--u)*3 + env(safe-area-inset-bottom)) calc(var(--u)*5 + env(safe-area-inset-left));",
      "-webkit-user-select:none;user-select:none;overflow:hidden;touch-action:pan-y;overscroll-behavior:contain}",
      "#rbc-stadium *{box-sizing:border-box}",
      "#rbc-stadium h1{margin:0;text-align:center;font-size:calc(var(--u)*8);text-shadow:calc(var(--u)*.9) calc(var(--u)*.9) #202632}",
      "#rbc-stadium .rs-bar{display:flex;flex:none;gap:calc(var(--u)*2);align-items:stretch;flex-wrap:wrap}",
      "#rbc-stadium input{flex:1;min-width:0;font:inherit;font-size:max(16px,calc(var(--u)*4));-webkit-user-select:text;user-select:text;touch-action:manipulation;--rbc-ui-fill:#0c3772;padding:calc(var(--u)*1.6) calc(var(--u)*2.5)}",
      "#rbc-stadium input::placeholder{color:#aac7ed}",
      // Buttons use the game's button look (html5game/mod/menus/ui-kit.js); .rbc-ui-on = selected.
      "#rbc-stadium button{font-size:calc(var(--u)*3.6);padding:calc(var(--u)*1.4) calc(var(--u)*2.5);min-height:44px}",
      "#rbc-stadium .rs-list{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;touch-action:pan-y;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,max(142px,calc(var(--u)*53))),1fr));grid-auto-rows:minmax(max(48px,calc(var(--u)*10)),auto);gap:calc(var(--u)*2);align-content:start;padding:calc(var(--u)*.5) calc(var(--u)*.5) calc(var(--rbc-gp)*3) calc(var(--rbc-gp)*3)}",
      "#rbc-stadium .rs-team{min-width:0;min-height:max(48px,calc(var(--u)*10));display:flex;align-items:center;gap:calc(var(--u)*2);text-align:left;font-size:calc(var(--u)*3.2);line-height:1.2;white-space:normal;padding:max(9px,calc(var(--u)*2)) max(12px,calc(var(--u)*3))}",
      "#rbc-stadium .rs-team span{min-width:0;flex:1;white-space:normal;overflow-wrap:anywhere}",
      "#rbc-stadium .rs-team img{pointer-events:none;-webkit-user-drag:none;width:calc(var(--u)*7);height:calc(var(--u)*7);object-fit:contain;image-rendering:pixelated;flex:none}",
      "#rbc-stadium .rs-hint{font-size:calc(var(--u)*2.8);color:#aac7ed;text-align:center;margin:0}"
    ].join('');
    document.head.appendChild(s);
  }
  var onlinePick = null, draft = null;
  function selection() { return onlinePick ? draft : load(); }
  function choose(v) { if (onlinePick) draft = v; else save(v); }
  function close(commit) {
    var callback = onlinePick, picked = draft;
    onlinePick = null; draft = null;
    if (overlay) overlay.style.display = 'none';
    if (liveButton) try { liveButton.gmltext = buttonText(); } catch (_) {}
    if (commit && callback) callback(picked);
  }
  function openPicker(options) {
    if (!overlay) build();
    onlinePick = options && typeof options.onPick === 'function' ? options.onPick : null;
    draft = onlinePick && options.selected && venueSelectable(options.selected.uid) ? options.selected : null;
    var v = selection();
    neutralMenu = !!(v && typeof v.uid === 'string');
    els.input.value = '';
    els.list.scrollTop = 0;
    render();
    overlay.style.display = 'flex';
  }
  var els = {};
  function build() {
    css();
    overlay = document.createElement('div');
    overlay.id = 'rbc-stadium';
    overlay.className = 'rbc-ui-fields';
    overlay.innerHTML = '<h1>STADIUM</h1>' +
      '<div class="rs-bar"><input type="search" placeholder="Search schools" autocomplete="off">' +
      '<button class="rbc-ui-btn" data-a="home">Home team</button><button class="rbc-ui-btn" data-a="schools">Schools</button>' +
      '<button class="rbc-ui-btn" data-a="neutral">Neutral site</button><button class="rbc-ui-btn" data-a="done">Done</button></div>' +
      '<p class="rs-hint"></p><div class="rs-list"></div>';
    document.body.appendChild(overlay);
    els.input = overlay.querySelector('input');
    els.list = overlay.querySelector('.rs-list');
    els.hint = overlay.querySelector('.rs-hint');
    els.input.addEventListener('input', render);
    overlay.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      var a = b.getAttribute('data-a');
      if (a === 'home') { choose(null); close(true); return; }
      if (a === 'done') { close(true); return; }
      if (a === 'schools' || a === 'neutral') {
        neutralMenu = a === 'neutral';
        els.input.value = '';
        els.list.scrollTop = 0;
        render(); return;
      }
      var key = b.getAttribute('data-uid');
      var uid = neutralMenu ? key : Number(key);
      var source = neutralMenu ? neutralSites : teams;
      if (venueSelectable(uid) && source.some(function (t) { return t.uid === uid; })) {
        choose({uid: uid, neutral: neutralMenu}); render();
      }
    });
    // Keep taps on the overlay away from the game canvas underneath.
    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'].forEach(function (t) {
      overlay.addEventListener(t, function (e) { e.stopPropagation(); }, {passive: true});
    });
    // GameMaker's window.onkeydown calls preventDefault on every key, which
    // swallows typing (the iOS keyboard included). Keys pressed in the picker
    // stop here, before they bubble up to the window.
    ['keydown', 'keyup', 'keypress'].forEach(function (t) {
      overlay.addEventListener(t, function (e) { e.stopPropagation(); });
    });
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]; }); }
  function render() {
    var v = selection(), q = els.input.value.trim().toLowerCase();
    overlay.querySelector('[data-a="home"]').classList.toggle('rbc-ui-on', !v);
    overlay.querySelector('[data-a="schools"]').classList.toggle('rbc-ui-on', !neutralMenu);
    overlay.querySelector('[data-a="neutral"]').classList.toggle('rbc-ui-on', neutralMenu);
    overlay.querySelector('h1').textContent = neutralMenu ? 'NEUTRAL SITE' : 'STADIUM';
    els.input.placeholder = neutralMenu ? 'Search venues' : 'Search schools';
    els.hint.textContent = (v ? 'Playing at ' + teamName(v.uid) + (v.neutral ? ' (neutral site).' : '.') :
      'Playing at the home team\'s stadium (P2).') + (neutralMenu ? ' Pick a neutral venue.' : ' Pick a school.');
    var html = '';
    (neutralMenu ? neutralSites : teams).forEach(function (t) {
      if (!venueSelectable(t.uid) || (q && t.name.toLowerCase().indexOf(q) < 0)) return;
      html += '<button class="rbc-ui-btn rs-team' + (v && v.uid === t.uid ? ' rbc-ui-on' : '') + '" data-uid="' + t.uid + '">' +
        (t.logo ? '<img loading="lazy" alt="" src="html5game/logos/' + encodeURIComponent(t.logo) + '">' : '') +
        '<span>' + esc(t.name) + '</span></button>';
    });
    els.list.innerHTML = html || '<p class="rs-hint">No matching ' + (neutralMenu ? 'venues' : 'schools') + '.</p>';
  }

  root.RBC27Stadium = {open: openPicker, get: load, set: save, name: teamName,
    cancelOnline: function () { if (onlinePick) close(false); }};
})(typeof window !== 'undefined' ? window : this);
