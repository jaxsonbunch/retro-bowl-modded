/**
 * The game ships minified: GameMaker variable and script names are replaced
 * by short ids. These tables map the readable names to those ids, using the
 * name table at the top of html5game/RetroBowl.js. If the game build changes,
 * this is the only file that needs updating.
 */

/** Instance variables on objects. */
export const VAR = Object.freeze({
  // field player
  position: "_O01",
  acceleration: "_j51",
  speed: "_W1",
  isOffense: "_lT",
  stiffArm: "_p51",
  maxStiffArm: "_u51",
  tackleTarget: "_l31",
  stamina: "_B51",
  attributeMap: "_7j",
  isDead: "_v21",
  isDown: "_k31",
  verticalSpeed: "_Ea",
  horizontalSpeed: "_Da",
  // match
  minutes: "_r11",
  seconds: "_s11",
  down: "_t11",
  quarter: "_Wy",
  timeSubtract: "_Yc1",
  secondsRemaining: "_Tb1",
  lastSeconds: "_Vb1",
  humanTeam: "_0z",
  teamScore: "_Sb1",
  lineOfScrimmage: "_6F",
  yardsToGo: "_l61",
  possession: "_UD",
  // ball
  holder: "_X_",
  // kicking
  kickPower: "_D11",
  kickY: "_101",
  // team
  roster: "_Ln",
  staff: "_Pz",
});

/** Global GameMaker variable holding the ball object's id. */
export const GLOBAL_MASTER_BALL = "_d01";

/** Object ids passed to the instance lookup function. */
export const OBJECT = Object.freeze({
  controller: 64,
  match: 71,
});

/** Dialog objects the game opens over the hub; closed before forcing a result. */
export const DIALOG_OBJECTS = Object.freeze([46, 38, 47, 4]);

/** Scripts and built-in functions exposed as globals by the game. */
export const FN = Object.freeze({
  instancesOf: "_si", // instancesOf(objectId) -> instances
  mapSet: "_Yi", // ds_map_set(map, key, value)
  listSize: "_wi", // ds_list_size(list)
  listGet: "_zi", // ds_list_find_value(list, index)
  closeDialog: "_cr", // (controller, objectId)
  giveTouchdown: "_hB", // (controller, controller, 1)
  winGame: "_5g1", // (controller, controller)
  tickerMessage: "_Q_",
  // gameplay scripts that the cheats wrap
  dropBall: "_W31",
  injuryCheck: "_mf1",
  subtractTime: "_Ad1",
  accumulateTime: "_0c1",
  applyTime: "_Id1",
  tackle: "_f81",
  catchBall: "_j31",
  aimThrow: "_k01",
  kick: "_y11",
});

export const PAUSE_FLAG = "_cg4";
export const MIN_FN = "min";
