/* RBC27 dynasty: who can get a postseason spot (bowls, FCS/D2 playoffs).
 *
 * A school that played no games this season never gets a spot. The native
 * pools take conference winners and the best-ranked teams, so a school with
 * no schedule could still be picked: an inactive school sits 0-0 at the top
 * of its conference, and the school an NFL head coach is parked on
 * (dynasty/pro-league.js) is one of those.
 *
 * Owns: s_competition_pool_add_team (a winner who never played isn't
 * added) and s_competition_pool_fill_from_rankings (it is passed over, so
 * the next ranked team gets the spot).
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27PostseasonPool) return;
  var RBC27 = root.RBC27, OWNER = 'dynasty/postseason-pool';

  function num(v) { v = Number(v); return Number.isFinite(v) ? v : 0; }
  // td = the native team data struct (gmlteam = the school's map).
  function neverPlayed(td) {
    try {
      var t = td && td.gmlteam;
      if (t == null || !root.ds_exists(t, 1)) return false;
      var get = function (k) { return num(root.ds_map_find_value(t, k)); };
      return get('wins') + get('losses') + get('ties') === 0;
    } catch (_) { return false; }
  }

  RBC27.hook('s_competition_pool_add_team', OWNER, function (native) {
    return function (inst, other, pool, td) {
      if (neverPlayed(td)) { td.gmlseeded = true; return; }
      return native.apply(this, arguments);
    };
  });
  RBC27.hook('s_competition_pool_fill_from_rankings', OWNER, function (native) {
    return function (inst, other, pool) {
      try {
        (pool && pool.gmlrankings || []).forEach(function (td) { if (neverPlayed(td)) td.gmlseeded = true; });
      } catch (_) {}
      return native.apply(this, arguments);
    };
  });

  root.RBC27PostseasonPool = {neverPlayed: neverPlayed};
})(typeof window !== 'undefined' ? window : null);
