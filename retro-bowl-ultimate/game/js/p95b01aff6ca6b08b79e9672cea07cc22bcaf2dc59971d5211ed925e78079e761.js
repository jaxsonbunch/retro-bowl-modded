/*
 * RBC27 stadium roofs for the 2026 season. Team UIDs match Teams_CO.txt
 * and franchise-match.js. A retractable roof is always closed in game.
 * Used once at weather creation, before the engine chooses its field frame.
 * Online uses the shared venue. No settings, save data or network fetches.
 */
(function (root) {
  'use strict';
  if (!root || root.RBC27StadiumRoofs) return;

  const stadiums = [
    {name: 'JMA Wireless Dome', roof: 'fixed', teams: [42]},              // Syracuse
    {name: 'Alamodome', roof: 'fixed', teams: [93]},                     // UTSA
    {name: 'Allegiant Stadium', roof: 'fixed', teams: [123, 900007]},    // UNLV, Raiders
    {name: 'P1FCU Kibbie Dome', roof: 'fixed', teams: [171]},            // Idaho
    {name: 'ICCU Dome', roof: 'fixed', teams: [172]},                    // Idaho State
    {name: 'Walkup Skydome', roof: 'fixed', teams: [175]},               // Northern Arizona
    {name: 'Alerus Center', roof: 'fixed', teams: [216]},                 // North Dakota
    {name: 'Fargodome', roof: 'fixed', teams: [217]},                     // North Dakota State
    {name: 'UNI-Dome', roof: 'fixed', teams: [218]},                     // Northern Iowa
    {name: 'DakotaDome', roof: 'fixed', teams: [219]},                   // South Dakota
    {name: 'Superior Dome', roof: 'fixed', teams: [379]},                // Northern Michigan
    {name: 'SoFi Stadium', roof: 'canopy', teams: [900006, 900021]},      // Chargers, Rams
    {name: 'Reliant Stadium', roof: 'retractable', teams: [900012]},      // Texans
    {name: 'Lucas Oil Stadium', roof: 'retractable', teams: [900013]},    // Colts
    {name: 'AT&T Stadium', roof: 'retractable', teams: [900016]},         // Cowboys
    {name: 'State Farm Stadium', roof: 'retractable', teams: [900020]},   // Cardinals
    {name: 'Ford Field', roof: 'fixed', teams: [900025]},                // Lions
    {name: 'U.S. Bank Stadium', roof: 'fixed', teams: [900027]},          // Vikings
    {name: 'Mercedes-Benz Stadium', roof: 'retractable', teams: [900028]}, // Falcons
    {name: 'Caesars Superdome', roof: 'fixed', teams: [900030]}           // Saints
  ];
  const byTeam = new Map();
  for (const stadium of stadiums) {
    Object.freeze(stadium.teams);
    Object.freeze(stadium);
    for (const uid of stadium.teams) byTeam.set(uid, stadium);
  }
  function lookup(uid) { return byTeam.get(Number(uid)) || null; }

  function forMatch(c) {
    if (!c || !c.gmlteam) return null;
    const away = Number(root.ds_map_find_value(c.gmlteam[0], 'uid'));
    const home = Number(root.ds_map_find_value(c.gmlteam[1], 'uid'));
    // H2H follows the host's venue even if a local save is still loaded.
    if (root.RBC27.online()) {
      const venue = root.RBC27ExhibitionVenue?.();
      return lookup(venue ? venue.uid : home);
    }
    // A temporary field session can close a roof without changing the
    // stadium registry or any online venue.
    const roof = root.RBC27.modifiers?.('stadium.roof').apply(null, {controller:c,away,home});
    if (roof) return roof;
    // Both pro modes expose their actual fixture via the field adapter.
    const pro = root.RBC27FranchiseMatch?.field(away, home);
    if (pro) return pro.neutral ? null : lookup(pro.home.uid);
    if (root.RBC27HighSchools?.active()) return null;

    const picked = root.RBC27ExhibitionVenue?.();
    if (picked) return lookup(picked.uid);
    if (root.global.gmlexhibition) return lookup(home);
    // A scheduled neutral fixture has no campus host. A seeded conference
    // championship may use the higher seed's stadium even as the away team.
    const host = root.RBC27ScheduledStadiumUid;
    return lookup(host ? host(away, home) : home);
  }

  root.RBC27StadiumRoofs = {stadiums: Object.freeze(stadiums), lookup, forMatch};
})(typeof window !== 'undefined' ? window : null);
