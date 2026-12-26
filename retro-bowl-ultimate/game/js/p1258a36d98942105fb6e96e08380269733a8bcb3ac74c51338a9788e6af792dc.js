/*
 * RBC27 career offers: who wants you, on the native job offers screen.
 *
 * The college build's coaching job offers screen (room 51, mode 2: schools
 * grouped by conference, tap one, "Join X?") is reused for every offer a
 * player gets: scholarship offers after the high school game and transfer
 * portal offers after a season. Its title comes from the ui_JobOffers string,
 * so each kind of offer sets that string before the room opens. A player is
 * not a coach, so no coaching job offers reach a career save.
 *
 * Owns (RBC27.hook): s_team_interested (which schools are on the screen),
 * s_rm_choose_team_co_init (hide Reject / Back, show the intro message),
 * btn_response_confirm_new_team (what committing does).
 *
 * Other career files open it with
 *   RBC27CareerOffers.open({title, confirm, offers: [uid...], intro, commit: fn(uid)})
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || !root.RBC27Career || root.RBC27CareerOffers) return;
  var RBC27 = root.RBC27, C = root.RBC27Career, OWNER = 'career/career-offers';
  var ROOM_OFFERS = 0x03000033;
  var open = null; // the offer round on screen: {title, offers, intro, commit, shown}

  function setString(key, text) {
    try {
      var g = root.global, m = C.master();
      if (!g || g.gmlg_m == null || !m) return;
      root.struct_set_from_hash(root.yyInst(m, m, g.gmlg_m).gmllangdata, root.variable_get_hash(key), text);
    } catch (e) { C.warn('string ' + key, e); }
  }

  function show(round) {
    var m = C.master();
    if (!m || !round || !round.offers || !round.offers.length) return false;
    open = {title: round.title || 'Offers', confirm: round.confirm || 'Commit to $teamname?', offers: round.offers.slice(),
      intro: round.intro || '', commit: round.commit, shown: false};
    setString('ui_JobOffers', open.title);
    setString('msg_ChooseNewTeam', open.confirm);
    // Same call the native job offers make (s_end_college_draft_late): mode 2.
    root.gml_Script_s_goto_room(m, m, root.YYASSET_REF(ROOM_OFFERS), root.__yy_gml_object_create(m,
      (m.gml___struct___94 = root.__yy_method(m, root.gml_Script____struct___94_s_end_college_draft_late_gml_GlobalScript_s_college_draft)), 2));
    return true;
  }

  RBC27.hook('s_team_interested', OWNER, function (native) {
    return function () {
      if (open) return open.offers.indexOf(Number(C.get(arguments[2], 'uid'))) >= 0;
      // A player gets no coaching offers. active() is only the QB career; every
      // other position is a signed player, and taking a job ended his career.
      if (C.active() || C.signedPlayer(C.master())) return false;
      return native.apply(this, arguments);
    };
  });

  RBC27.hook('s_rm_choose_team_co_init', OWNER, function (native) {
    return function (inst) {
      var r = native.apply(this, arguments);
      try {
        if (open) {
          // Nothing to reject or go back to: you pick one of your offers.
          [inst.gmlbtn_reject, inst.gmlbtn_back].forEach(function (b) {
            try { var o = root.yyInst(inst, inst, b); if (o) { o.visible = false; o.x = -1000; o.y = -1000; } } catch (_) {}
          });
          if (!open.shown && open.intro) {
            open.shown = true;
            root.gml_Script_s_create_message(inst, inst, '', open.intro, '', root.gml_Script_s_str(inst, inst, 'ui_Continue'), '',
              kgml_Script_s_msg_clear, root.global.gmlc_background, 1);
          }
        }
      } catch (e) { C.warn('offers room', e); }
      return r;
    };
  });

  RBC27.hook('btn_response_confirm_new_team', OWNER, function (native) {
    return function () {
      var m = C.master();
      if (open && m && C.exists(m.gmlnewteam)) {
        var uid = Number(C.get(m.gmlnewteam, 'uid')), round = open;
        m.gmlnewteam = -4;
        open = null;
        try { root.gml_Script_s_msg_clear(m, m); } catch (_) {}
        try { round.commit(uid); } catch (e) { C.warn('commit', e); }
        return;
      }
      return native.apply(this, arguments);
    };
  });

  // How big a program is, on the same 0-5 star scale as a prospect: its
  // level (D2, FCS, G5, Power) sets the band and its strength inside that
  // level sets the spot in the band. Raw team ratings aren't tiered across
  // levels (a strong D2 roster rates above most FCS ones), so levels first.
  var BANDS = [[0.5, 1.6], [1.2, 2.6], [2.2, 3.8], [3.2, 5]];
  function programStars(m) {
    var byLevel = [[], [], [], []], out = {};
    var level = function (t) {
      try { return root.RBC27Conferences.level(Number(C.get(t, 'conference')), Number(C.get(t, 'uid'))); } catch (_) { return 1; }
    };
    for (var i = 0; i < root.ds_list_size(m.gmlteamlist); i++) {
      var t = root.ds_list_find_value(m.gmlteamlist, i), uid = Number(C.get(t, 'uid'));
      if (uid < Number(m.gmlmin_team_id) || uid > Number(m.gmlmax_team_id)) continue;
      var strength = 0;
      try {
        strength = Number(root.gml_Script_s_get_team_offense_with_reputation_boost(m, m, t)) +
          Number(root.gml_Script_s_get_team_defense_with_reputation_boost(m, m, t));
      } catch (_) {}
      var l = Math.max(0, Math.min(3, Number(level(t)) || 0));
      byLevel[l].push({uid: uid, strength: strength});
    }
    byLevel.forEach(function (list, l) {
      list.sort(function (a, b) { return a.strength - b.strength; });
      list.forEach(function (r, i) {
        var pct = list.length > 1 ? i / (list.length - 1) : 0.5;
        out[r.uid] = BANDS[l][0] + (BANDS[l][1] - BANDS[l][0]) * pct;
      });
    });
    return out;
  }

  root.RBC27CareerOffers = {
    owner: OWNER, open: show, programStars: programStars,
    current: function () { return open; },
    cancel: function () { open = null; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
