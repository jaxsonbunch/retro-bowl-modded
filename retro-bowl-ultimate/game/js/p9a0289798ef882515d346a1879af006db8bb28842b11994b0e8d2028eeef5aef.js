/* RBC27 Coach mode: one new-game path for
 * coaching in college OR the NFL, as head coach, OC or DC. The side you
 * pick is your game; the other side runs behind it (dynasty/pro-league.js).
 *
 * Step 1, the start flow:
 *   - An empty dynasty slot gets NEW COACH MODE (menus/home-screen.js asks
 *     RBC27CoachMode.enabled() and calls choose(slot, go)). The COACH MODE
 *     page picks the side and the role, then the slot opens as a new
 *     college dynasty (go()).
 *   - The setup screen (name, face, difficulty) stays. On the NFL side its
 *     STARTING column is your NFL club ('setup.startingLabel' and
 *     'setup.startingPick', career/career-start.js), picked from the 32
 *     clubs (RBC27ProLeague.pickClub). The college school in that save is
 *     only where you are parked.
 *   - The start pick ("HOW DO YOU START?", dynasty/coordinator-start.js) is
 *     answered for you ('coordinatorStart.preset'): college HC / OC / DC,
 *     or NFL HEAD COACH with your club (pro-league.js starts you there).
 *   - Everything after that is the existing dynasty or NFL flow.
 * NFL OC / DC (step 3): the club keeps its head coach and you join its
 * staff (dynasty/pro-staff.js).
 *
 * Step 2, the side owner:
 *   - side() / nflClub(): the one answer to "college or NFL?" (asks
 *     RBC27ProLeague.coaching()); the rb_coach_side save field lets the
 *     slot card (menus/home-screen.js) and home hero show your NFL club
 *     instead of the parked school.
 *   - 'proLeague.hubSlot': the Franchise hub's first button becomes
 *     DRAFT BOARD (the coming college class, pro-league.js).
 *
 * Ultimate adopts existing college dynasties in place. The same save and
 * role carry on, with rb_coach_mode added on its next native write.
 *
 * Adds to 'message.text' (menus/messages.js): the setup screen's welcome.
 * Owns: the COACH MODE page, the pending pick (sessionStorage, like HS
 * Dynasty, so it survives the slot reload) and the rb_coach_mode save field.
 * Online: off (dynasty only).
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27CoachMode) return;
  var R = root.RBC27, ID = 'coachMode', KEY = 'rb_coach_mode', PENDING = 'rbc27-coach-mode-setup', SIDE_KEY = 'rb_coach_side';
  R.feature({id: ID, area: 'dynasty', name: 'Coach mode', default: true, online: 'off'});

  var SIDES = {college: 'COLLEGE', nfl: 'NFL'};
  var ROLES = {'': 'HEAD COACH', OC: 'OC', DC: 'DC'};
  var NOTES = {
    college: {'': 'RUN THE WHOLE PROGRAM.|THE AD JUDGES YOU.', OC: 'PLAY OFFENSE ONLY.|EARN THE TOP JOB.', DC: 'PLAY DEFENSE ONLY.|EARN THE TOP JOB.'},
    nfl: {'': 'RUN THE WHOLE TEAM.|THE OWNER JUDGES YOU.', OC: 'PLAY OFFENSE ONLY.|TOP-5 UNIT: HC OFFERS.', DC: 'PLAY DEFENSE ONLY.|TOP-5 UNIT: HC OFFERS.'}
  };
  var saved = null; // this dynasty's {side, role}, from its save

  function on() { try { return !!R.on(ID) && !R.online(); } catch (_) { return false; } }
  function proOn() { try { return !!(R.on('proLeague') && root.RBC27ProLeague); } catch (_) { return false; } }
  function rolesOn() { try { return !!(R.on('coordinatorStart') && R.on('namedCoaches')); } catch (_) { return false; } }
  function enabled() { return on() && rolesOn(); }

  // ---- the pick waiting for its new dynasty --------------------------------
  function activeSlot() { try { return root.RBC27Saves.active(); } catch (_) { return null; } }
  function pending() {
    if (!on()) return null;
    try {
      var p = JSON.parse(root.sessionStorage.getItem(PENDING) || 'null');
      return p && p.slot === activeSlot() ? p : null;
    } catch (_) { return null; }
  }
  function keep(p) { try { if (p) root.sessionStorage.setItem(PENDING, JSON.stringify(p)); else root.sessionStorage.removeItem(PENDING); } catch (_) {} }
  function nflSetup() { var p = pending(); return p && p.side === 'nfl' ? p : null; }

  // ---- the side owner ------------------------------------------------------------
  // Which side you coach right now. Ask this, not the NFL league: 'nfl'
  // while you run an NFL club (pro-league.js), else 'college'. It follows
  // you across sides (fired in the NFL -> 'college'), so it answers for any
  // dynasty, Coach mode or not.
  function nflClub() {
    var L = root.RBC27ProLeague, club = -1;
    try { club = L && L.coaching ? L.coaching() : -1; } catch (_) {}
    return club >= 0 ? club : null;
  }
  function side() { return nflClub() != null ? 'nfl' : 'college'; }

  R.saveFields.add(ID, {
    fresh: function () { saved = null; },
    save: function (io) {
      if (saved) io.string(KEY, JSON.stringify(saved));
      // The slot card reads this without loading the save (menus/save-slots.js).
      var club = nflClub();
      var L = root.RBC27ProLeague, s = L && L.state && L.state();
      // A coach back in college writes 'college': the INI keeps a key that
      // isn't written again, and the card read the old NFL club.
      if (club != null) io.string(SIDE_KEY, 'nfl:' + club + ':' + (s && s.phase === 'season' ? s.week : 0));
      else if (saved || s) io.string(SIDE_KEY, 'college');
    },
    load: function (io) {
      saved = null;
      try {
        var v = JSON.parse(io.string(KEY, '') || 'null');
        if (v && SIDES[v.side]) saved = {side: v.side, role: ROLES[v.role] ? v.role : ''};
      } catch (_) {}
      if (!saved && root.RBC27Ultimate?.enabled('modes') && on() &&
          !io.real('qb_mode', 0) && !io.real('rb_hs_version', 0)) {
        var role = root.RBC27CoordinatorStart?.state().role;
        saved = {side: 'college', role: ROLES[role] ? role : ''};
      }
    }
  });

  // ---- setup screen: the NFL side's STARTING column is your club -------------
  function clubName(club) {
    var F = root.RBC27Franchise, c = F && F.club ? F.club(club) : null;
    return c ? String(c.name).toUpperCase() : 'PICK A TEAM';
  }
  R.modifiers('setup.startingLabel').add(ID, function (label) {
    var p = nflSetup();
    return p ? clubName(p.club) : label;
  });
  R.modifiers('setup.startingPick').add(ID, function (taken, ctx) {
    var p = nflSetup(), L = root.RBC27ProLeague;
    if (taken || !p || !L || !L.pickClub) return taken;
    var btn = ctx && ctx.inst;
    L.pickClub(function (club) {
      if (club == null) return;
      p.club = club; keep(p);
      try { var col = btn && root.yyInst(btn, btn, btn.gmlcol); if (col) col.gmltext = clubName(club); } catch (_) {}
    });
    return true;
  });

  // The welcome message on the setup screen.
  R.modifiers('message.text').add(ID, function (text) {
    var p = pending();
    if (!p || !/Welcome to Retro Bowl( College| Ultimate)?!/i.test(String(text))) return text;
    if (p.side === 'nfl' && p.role) return 'Welcome to Coach mode!\n\nYou are about to start your first season as the ' + (p.role === 'OC' ? 'offensive' : 'defensive') +
      ' coordinator of an NFL team. Pick your team under STARTING and where you graduated under ALUMNI.\n\nRank near the top and head coaching jobs call. Rank near the bottom and you are out.';
    if (p.side === 'nfl') return 'Welcome to Coach mode!\n\nYou are about to start your first season as head coach of an NFL team. Pick your team under STARTING and where you graduated under ALUMNI.\n\n' +
      'College football keeps playing behind you: its best players are your draft. Win, or the owner finds someone who will.';
    var job = p.role === 'OC' ? 'offensive coordinator' : p.role === 'DC' ? 'defensive coordinator' : 'head coach';
    return 'Welcome to Coach mode!\n\nYou are about to start your first season as the ' + job + ' of a college football team. Pick where you graduated under ALUMNI.\n\n' +
      'The NFL keeps playing behind you: your best players get drafted, and its jobs open up for coaches who win.';
  });

  // A slot that is already the one in play opens without a reload, so its
  // welcome message is already up: reword it in place.
  function rewordWelcome() {
    if (!pending()) return;
    try {
      var all = root.GetWithArray(-3) || [];
      for (var k in all) {
        var inst = Object.prototype.hasOwnProperty.call(all, k) && all[k];
        if (!inst) continue;
        for (var f in inst) {
          if (typeof inst[f] === 'string' && /^Welcome to Retro Bowl( College| Ultimate)?!/.test(inst[f])) inst[f] = R.modifiers('message.text').apply(inst[f], {inst: inst});
        }
        if (inst.gmltext === 'New Career') inst.gmltext = 'Coach Mode';
        // The FAVORITE column (s_str_u('ui_Favorite')) is where you graduated.
        if (typeof inst.gmltitle === 'string' && /^favorite(\s+college)?$/i.test(inst.gmltitle.trim())) inst.gmltitle = 'ALUMNI';
      }
    } catch (_) {}
  }

  // The setup screen's title (the room is built after a slot reload).
  R.modifiers('setup.panel').add(ID, function (v) { if (pending()) rewordWelcome(); return v; });

  // ---- the start pick is already made ------------------------------------------
  R.modifiers('coordinatorStart.preset').add(ID, function (preset, ctx) {
    var p = pending();
    if (preset || !p) return preset;
    keep(null);
    saved = {side: p.side, role: p.role};
    if (p.side === 'nfl') return {id: 'NFL', club: p.club, role: p.role};
    return {id: p.role};
  });

  // A signed player already has a college. Use the ordinary full college
  // role without opening a second team or coordinator picker.
  R.modifiers('setup.started').add(ID, function (_, ctx) {
    if (ctx.playerCareer && on()) saved = {side: 'college', role: ''};
  });

  // ---- the NFL hub's first button: DRAFT BOARD ---------------------------------
  // College's first hub button is RECRUITING; the NFL's is the coming draft
  // class (RBC27ProLeague.board). Free agency stays in Front Office.
  R.modifiers('proLeague.hubSlot').add(ID, function (slot) {
    var L = root.RBC27ProLeague;
    if (slot || !on() || !L || !L.board) return slot;
    return {label: 'DRAFT BOARD', go: function () { L.board(); }};
  });

  // ---- the COACH MODE page ------------------------------------------------------
  var page = null, pick = null;
  function screenColour() {
    var c = Number(root.global && root.global.gmlc_background);
    if (!Number.isFinite(c) || c < 0) return '#0b3069';
    return 'rgb(' + (c & 255) + ',' + ((c >> 8) & 255) + ',' + ((c >> 16) & 255) + ')';
  }
  function available(side, role) {
    if (side === 'nfl') return proOn() && (role === '' || !!root.RBC27ProStaff);
    return true;
  }
  function render() {
    var UI = root.RBC27UI, at = UI.at, gp = UI.gp, esc = UI.esc;
    var h = '<div class="rbc-ui-stage">' + UI.header('COACH MODE');
    var btn = function (label, act, value, x, y, w, hh, cls) {
      return UI.button(label, {cls: cls, attrs: {'data-cm': act, 'data-v': value, style: at(x, y, w, hh)}});
    };
    var state = function (ok, picked) { return !ok ? 'rbc-ui-off' : picked ? 'rbc-ui-sel' : ''; };
    h += '<div class="rbc-ui-frame" style="' + at(16, 44, 216, 120) + '"><div class="rbc-ui-ft"><span>SIDE</span></div></div>';
    h += btn('COLLEGE', 'side', 'college', 30, 60, 188, 30, state(true, pick.side === 'college'));
    h += btn('NFL', 'side', 'nfl', 30, 94, 188, 30, state(proOn(), pick.side === 'nfl'));
    var sideNote = !proOn() ? 'TURN ON THE NFL LEAGUE (DEBUG)|TO COACH IN THE NFL.' :
      pick.side === 'nfl' ? 'DRAFT, FREE AGENCY, CAP.|NO COLLEGE HUB.' : 'RECRUITING, PORTAL, NIL.|THE NFL DRAFTS YOUR PLAYERS.';
    h += lines(sideNote, 30, 130, 188);
    h += '<div class="rbc-ui-frame" style="' + at(248, 44, 216, 120) + '"><div class="rbc-ui-ft"><span>ROLE</span></div></div>';
    h += btn('HEAD COACH', 'role', '', 262, 60, 188, 30, state(available(pick.side, ''), pick.role === ''));
    h += btn('OC', 'role', 'OC', 262, 94, 92, 30, state(available(pick.side, 'OC'), pick.role === 'OC'));
    h += btn('DC', 'role', 'DC', 358, 94, 92, 30, state(available(pick.side, 'DC'), pick.role === 'DC'));
    var note = (NOTES[pick.side] || {})[pick.role] || 'NFL OC AND DC ARE COMING.|PICK HEAD COACH FOR NOW.';
    h += lines(note, 262, 130, 188);
    h += '<div class="rbc-ui-frame" style="' + at(16, 174, 448, 46) + '"></div>';
    h += lines(pick.side === 'nfl' ? 'COLLEGE KEEPS PLAYING BEHIND YOU AND FEEDS YOUR DRAFT.|JOBS ON BOTH SIDES OPEN UP EVERY OFFSEASON.' :
      'THE NFL KEEPS PLAYING BEHIND YOU AND DRAFTS YOUR PLAYERS.|JOBS ON BOTH SIDES OPEN UP EVERY OFFSEASON.', 28, 184, 424, true);
    h += UI.icon('back', {attrs: {'data-cm': 'back', style: at(5, 230, 32, 31)}});
    h += btn(pick.side === 'nfl' ? 'PICK A TEAM' : 'PICK A SCHOOL', 'go', '', 358, 232, 108, 30, available(pick.side, pick.role) ? '' : 'rbc-ui-off');
    page.innerHTML = h + '</div>';
    function lines(text, x, y, w, first) {
      return text.split('|').map(function (t, i) {
        return '<div class="' + (first && i === 0 ? '' : 'rbc-ui-dim') + '" style="' + at(x, y + i * 12, w) + ';text-align:center;font-size:' + gp(7) + '">' + esc(t) + '</div>';
      }).join('');
    }
  }
  function close() { if (page) page.style.display = 'none'; }
  // slot: the empty dynasty slot; go(): opens it as a new dynasty.
  function choose(slot, go) {
    var UI = root.RBC27UI;
    if (!enabled() || !UI || !root.document) return false;
    pick = {slot: slot, side: 'college', role: '', club: Math.floor(Math.random() * 32), go: go};
    if (!page) {
      page = root.document.createElement('div'); page.className = 'rbc-ui-screen'; page.id = 'rbc-coach-mode';
      page.style.zIndex = 99994;
      root.document.body.appendChild(page);
      page.addEventListener('click', function (e) {
        var b = e.target.closest('[data-cm]');
        if (!b || !pick || b.classList.contains('rbc-ui-off')) return;
        var act = b.getAttribute('data-cm'), v = b.getAttribute('data-v') || '';
        if (act === 'back') { pick = null; return close(); }
        if (act === 'side') { pick.side = v; if (!available(v, pick.role)) pick.role = ''; }
        if (act === 'role') pick.role = v;
        if (act === 'go') {
          var p = pick, next = p.go;
          pick = null; close();
          keep({slot: p.slot, side: p.side, role: p.role, club: p.club});
          next();
          return rewordWelcome();
        }
        render();
      });
    }
    page.style.setProperty('--rbc-ui-fill', screenColour());
    render();
    page.style.display = 'flex';
    return true;
  }

  root.RBC27CoachMode = {
    enabled: enabled,
    choose: choose,
    side: side,           // 'college' | 'nfl': where you coach now
    nflClub: nflClub,     // your NFL club id (0-31) or null
    // How this dynasty started in Coach mode ({side, role: ''|'OC'|'DC'}),
    // or null for a dynasty not started here.
    saved: function () { return saved ? {side: saved.side, role: saved.role} : null; }
  };
})(typeof window !== 'undefined' ? window : null);
