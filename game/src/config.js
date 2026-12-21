export const APP = Object.freeze({
  name: "Jaxson Bunch's Mod Menu",
  version: "2.0.0",
  discordUrl: "https://discord.gg/yh7SQ77Snf",
  repositoryUrl: "https://github.com/jaxsonbunch/retro-bowl-modded",
  officialUrl: "https://jaxsonbunch.github.io/retro-bowl-modded/",
  officialHosts: ["jaxsonbunch.github.io", "localhost", "127.0.0.1"],
  popunderUrl: "https://abscloud.org/1/eed79544ca49b7460d64097abd7647ad",
  sponsoredUrl: "https://araplhn.org/4/174195627d93002068219373557f8362",
  versionUrl: "https://jaxsonbunch.github.io/retro-bowl-modded/game/version.json",
  starterSavePath: "saves/starter.json",
  tickerMessage: "Mod made by Jaxson Bunch and available on GitHub :)",
});

/** localStorage keys. The game's own keys come first; the rest belong to the mod menu. */
export const STORAGE_KEYS = Object.freeze({
  gameSaves: ["RetroBowl.0.savedata.ini", "RetroBowlModded.0.savedata.ini"],
  gameOptions: ["RetroBowl.0.optiondata.dat", "RetroBowlModded.0.optiondata.dat"],
  gameplayMods: "jax_gameplay_mods",
  starterPrompted: "jax_starter_prompted",
  settings: "jax_menu_settings",
});

export const VAULT = Object.freeze({
  databaseName: "jaxson-mod-menu",
  maxBackups: 12,
  maxNameLength: 32,
});

/** Position codes used by `position` in player records, verified against the in-game roster screen. */
export const POSITIONS = Object.freeze([
  { code: 1, abbr: "QB", name: "Quarterback", side: "offense" },
  { code: 2, abbr: "RB", name: "Running Back", side: "offense" },
  { code: 3, abbr: "TE", name: "Tight End", side: "offense" },
  { code: 4, abbr: "WR", name: "Wide Receiver", side: "offense" },
  { code: 5, abbr: "OL", name: "Offensive Lineman", side: "offense" },
  { code: 6, abbr: "DL", name: "Defensive Lineman", side: "defense" },
  { code: 7, abbr: "LB", name: "Linebacker", side: "defense" },
  { code: 8, abbr: "DB", name: "Defensive Back", side: "defense" },
  { code: 10, abbr: "K", name: "Kicker", side: "special" },
]);

export const ATTRIBUTES = Object.freeze([
  { key: "speed", maxKey: "max_speed", label: "Speed", hint: "How fast the player runs." },
  { key: "strength", maxKey: "max_strength", label: "Strength", hint: "Hitting power and stiff arms. For QBs and kickers: throw and kick range." },
  { key: "skill", maxKey: "max_skill", label: "Skill", hint: "Catching, passing accuracy and blocking, depending on position." },
  { key: "stamina", maxKey: "max_stamina", label: "Stamina", hint: "How long the player holds top speed." },
]);

export const LIMITS = Object.freeze({
  attribute: { min: 1, max: 10 },
  age: { min: 18, max: 40 },
  morale: { min: 0, max: 100 },
  experienceLevel: { min: 1, max: 10 },
  injuryWeeks: { min: 0, max: 20 },
  playerName: 12,
  teamName: 13,
  teamAbbreviation: 3,
  credits: { min: 0, max: 999999 },
  salaryCap: { min: 0, max: 999999999 },
  fans: { min: 0, max: 100 },
  facility: { min: 0, max: 10 },
  draftPicks: { min: 0, max: 9 },
  speed: { min: 1, max: 3 },
});

export const FACILITIES = Object.freeze([
  { id: "stadium", label: "Stadium", keys: ["facility_stadium", "facility_upgraded_stadium"] },
  { id: "training", label: "Training", keys: ["facility_training", "facility_upgraded_training"] },
  { id: "rehab", label: "Rehab", keys: ["facility_rehab", "facility_upgraded_rehab"] },
]);

export const DRAFT_PICK_KEYS = Object.freeze(["draft_picks_0", "draft_picks_1", "draft_picks_2"]);

/** Labels come straight from the game's own language file (ui_Difficulty0..4). */
export const DIFFICULTIES = Object.freeze(["Dynamic", "Easy", "Medium", "Hard", "Extreme"]);

export const TEAM_COLOR_SLOTS = Object.freeze([
  { key: "colhelmet", label: "Helmet" },
  { key: "colshirt", label: "Jersey" },
  { key: "colpants", label: "Pants" },
  { key: "coltertiary", label: "Trim" },
]);
