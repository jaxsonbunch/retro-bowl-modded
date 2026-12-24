/* RBC27 conferences: the one owner of "which conferences are which".
 * Every dynasty file asks here instead of keeping its own list of ids.
 *
 * Ids are the uid column of html5game/v2/Conferences_CO.txt. The SEC, Big
 * Ten and ACC each have an old, inactive copy (11, 5, 2) next to the active
 * one (17, 16, 14); both count as Power so older saves and data agree.
 *
 *   RBC27Conferences.isPower(uid)     Power conference (SEC, Big Ten, ACC, Big 12)
 *   RBC27Conferences.isPowerTeam(uid, teamUid)   Power conference or Notre Dame
 *   RBC27Conferences.level(uid, teamUid)
 *        3 Power / Notre Dame, 2 other FBS (G5 + independents), 1 FCS, 0 D2
 *   RBC27Conferences.POWER            the active Power ids, for schedule rules
 *
 * Plain code with no game calls, so the schedule generator can use it in
 * Node tests too.
 */
var RBC27Conferences = (function () {
  'use strict';
  var POWER = [4, 14, 16, 17];          // Big 12, ACC, Big Ten, SEC (active)
  var POWER_LEGACY = [2, 5, 11];        // inactive ACC, Big Ten, SEC copies
  var NOTRE_DAME = 99;
  var FBS_MAX = 20, FCS_MAX = 40;       // uid < 20 FBS, 20-39 FCS, 40+ D2
  function isPower(uid) {
    uid = Number(uid);
    return POWER.indexOf(uid) >= 0 || POWER_LEGACY.indexOf(uid) >= 0;
  }
  function isPowerTeam(uid, teamUid) { return isPower(uid) || Number(teamUid) === NOTRE_DAME; }
  function level(uid, teamUid) {
    if (isPowerTeam(uid, teamUid)) return 3;
    uid = Number(uid);
    if (uid < FBS_MAX) return 2;
    if (uid < FCS_MAX) return 1;
    return 0;
  }
  return {POWER: POWER.slice(), POWER_LEGACY: POWER_LEGACY.slice(), NOTRE_DAME: NOTRE_DAME,
    isPower: isPower, isPowerTeam: isPowerTeam, level: level};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = RBC27Conferences;
if (typeof window !== 'undefined') window.RBC27Conferences = RBC27Conferences;
