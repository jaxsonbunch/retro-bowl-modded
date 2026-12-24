/* RBC27 coordinator traits (OC/DC "perks") that no other file owns.
 * Owns: s_count_trait_fanfavorite.
 * Other trait rules stay with their owners: Negotiator in morale-roles.js
 * (toxic morale), the hire effects (Experience, Talent Spotter, Motivator)
 * and Physio/Likeable in the native scripts.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27StaffTraits) return;
  var RBC27 = root.RBC27, OWNER = 'dynasty/staff-traits';
  root.RBC27StaffTraits = true;

  function countTrait(m, trait) {
    var list = m.gmlstafflist, n = 0;
    if (!list || !root.ds_exists(list, 2)) return 0;
    for (var i = 0; i < root.ds_list_size(list); i++) {
      var s = root.ds_list_find_value(list, i);
      if (s && s !== -4 && root.ds_exists(s, 1) && Number(root.ds_map_find_value(s, 'trait')) === trait) n++;
    }
    return n;
  }

  // Native returns 0 unless QB career mode, so a Fan Favorite coordinator
  // never raised fans in a dynasty but still cost 10 fans when replaced.
  // Count them in coach mode too; career keeps the native answer.
  RBC27.hook('s_count_trait_fanfavorite', OWNER, function (previous) {
    return function (inst, other) {
      var m = RBC27.master();
      if (!m || m.gmlqb_mode || RBC27.online()) return previous.apply(this, arguments);
      return countTrait(m, 5);
    };
  });

  // The native staff pool holds four candidates per side. Add a single
  // paid hire option via the same native staff generator and hire list.
  RBC27.modifiers('staff.coachDevelopmentSearch').add(OWNER, function (handled, ctx) {
    var m = ctx.master, side = ctx.side;
    if (handled || (side !== 101 && side !== 102) || !m.gmlhirelist || !root.ds_exists(m.gmlhirelist, 2)) return;
    var state = RBC27.modifiers('staff.coachDevelopmentAllowance').apply(null, ctx);
    if (!state) return;
    var searches = state.staffSearchBySide || (state.staffSearchBySide = state.staffSide ?
      {[state.staffSide]:state.staffSearches || 0} : {});
    var otherSide = side === 101 ? 102 : 101;
    if ((searches[side] || 0) >= Math.min(2, ctx.limit) || ctx.limit < 5 && searches[otherSide]) return;
    var coach = root.gml_Script_s_get_staff(m, m, side);
    var coachExists = coach && coach !== -4 && root.ds_exists(coach, 1);
    if (Number(m.gmlweek) !== 1 && coachExists && Number(root.ds_map_find_value(coach, 'contract')) > 1) return;
    var old = -1;
    for (var i = 0; i < root.ds_list_size(m.gmlhirelist); i++) {
      var entry = root.ds_list_find_value(m.gmlhirelist, i);
      if (entry && entry !== -4 && root.ds_exists(entry, 1) && root.ds_map_find_value(entry, 'rb_coach_search') &&
          Number(root.ds_map_find_value(entry, 'position')) === side) {
        old = i; break;
      }
    }
    var rating = coachExists ? Number(root.ds_map_find_value(coach, 'rating')) || 2 : 2;
    var bonus = Number(ctx.bonus) || 0;
    var candidate = root.gml_Script_s_create_staff(m, m, side, Math.max(2, Math.min(8, rating + 1 + bonus)));
    if (!candidate || candidate === -4 || !root.ds_exists(candidate, 1)) return;
    root.ds_map_set(candidate, 'rb_coach_search', state.key);
    if (ctx.trait === 8 || ctx.trait === 9) root.ds_map_set(candidate, 'trait', ctx.trait);
    if (old >= 0) {
      root.ds_map_destroy(root.ds_list_find_value(m.gmlhirelist, old));
      root.ds_list_set(m.gmlhirelist, old, candidate);
    } else root.ds_list_add(m.gmlhirelist, candidate);
    if (typeof root.gml_Script_s_sort_hirelist === 'function')
      m.gmlhirelist = root.gml_Script_s_sort_hirelist(m, m, m.gmlhirelist);
    searches[side] = (searches[side] || 0) + 1;
    return true;
  });

  var nativeCost = root.gml_Script_s_get_coach_cost;
  function renewalDiscount(m, candidate) {
    if (!m || !candidate || !root.ds_list_find_index || !m.gmlstafflist ||
        root.ds_list_find_index(m.gmlstafflist, candidate) < 0) return 0;
    return RBC27.modifiers('staff.renewalDiscount').apply(0, {master:m, coach:candidate});
  }
  if (typeof nativeCost === 'function') {
    RBC27.hook('s_get_coach_cost', OWNER, function (native) {
      return function (inst, other, candidate) {
        var raw = native.apply(this, arguments), m = RBC27.master();
        var discount = renewalDiscount(m, candidate);
        if (!discount) return raw;
        return Math.max(1, Math.round(Number(raw) / 2) - discount) * 2;
      };
    });
    RBC27.hook('btn_response_hirestaff', OWNER, function (native) {
      return function () {
        var m = RBC27.master(), candidate = m && m.gmlstaff_hire;
        var discount = renewalDiscount(m, candidate);
        if (!discount || Math.round(Number(nativeCost(m, m, candidate)) / 2) <= 1)
          return native.apply(this, arguments);
        var before = Number(root.ds_map_find_value(candidate, 'contract'));
        var result = native.apply(this, arguments);
        if (Number(root.ds_map_find_value(candidate, 'contract')) > before)
          RBC27.modifiers('staff.renewalPaid').apply(null, {master:m, coach:candidate});
        return result;
      };
    });
  }
})(typeof window !== 'undefined' ? window : null);
