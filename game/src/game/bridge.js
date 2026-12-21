import { DIALOG_OBJECTS, FN, GLOBAL_MASTER_BALL, OBJECT, PAUSE_FLAG, VAR } from "./symbols.js";

/**
 * The only module that reads or calls game globals. Every accessor tolerates
 * the game not being ready yet and returns an empty result instead of throwing.
 */

const NO_INSTANCE = -4;
const FIELD_PLAYER_SCAN_LIMIT = 140;

let fieldPlayerObjectIds = null;

export const isGameReady = () => typeof window[FN.instancesOf] === "function";

export function callGame(name, ...args) {
  if (typeof window[name] !== "function") throw new Error(`The game function ${name} is not available`);
  return window[name](...args);
}

export function instancesOf(objectId) {
  if (!isGameReady()) return [];
  try {
    return collectionToArray(window[FN.instancesOf](objectId));
  } catch {
    return [];
  }
}

function collectionToArray(collection) {
  if (!collection) return [];
  if (typeof collection.forEach === "function") {
    const items = [];
    collection.forEach((item) => items.push(item));
    return items;
  }
  return Object.keys(collection).map((key) => collection[key]);
}

export function activeController() {
  return instancesOf(OBJECT.controller)[0] ?? null;
}

export function matches() {
  return instancesOf(OBJECT.match).filter(isMatch);
}

export const activeMatch = () => matches()[0] ?? null;

const isMatch = (match) =>
  Boolean(match) && match[VAR.minutes] !== undefined && match[VAR.seconds] !== undefined && match[VAR.down] !== undefined;

/** Field players are found once by probing object ids for instances that look like players. */
function findFieldPlayerObjectIds() {
  if (fieldPlayerObjectIds?.length) return fieldPlayerObjectIds;
  const found = [];
  for (let id = 0; id < FIELD_PLAYER_SCAN_LIMIT; id++) {
    if (instancesOf(id).some(looksLikeFieldPlayer)) found.push(id);
  }
  if (found.length) fieldPlayerObjectIds = found;
  return found;
}

const looksLikeFieldPlayer = (instance) =>
  Boolean(instance) &&
  instance[VAR.position] !== undefined &&
  (instance[VAR.acceleration] !== undefined || instance[VAR.speed] !== undefined);

export function fieldPlayers() {
  return findFieldPlayerObjectIds()
    .flatMap(instancesOf)
    .filter((instance) => instance && instance[VAR.position] !== undefined);
}

export function ballCarrier() {
  const masterBallId = window.global?.[GLOBAL_MASTER_BALL];
  if (masterBallId === undefined) return null;
  const holder = instancesOf(masterBallId)
    .map((ball) => ball?.[VAR.holder])
    .find((candidate) => candidate !== undefined && candidate !== null && candidate !== NO_INSTANCE);
  if (holder === undefined) return null;
  if (typeof holder === "object" && holder[VAR.position] !== undefined) return holder;
  return fieldPlayers().find((player) => player.id === holder) ?? null;
}

export function setPaused(paused) {
  if (typeof window[PAUSE_FLAG] === "boolean") window[PAUSE_FLAG] = paused;
}

export function closeHubDialogs(controller) {
  if (typeof window[FN.closeDialog] !== "function") return;
  for (const objectId of DIALOG_OBJECTS) window[FN.closeDialog](controller, objectId);
}

/** Sets one value inside a game ds_map (the game's own attribute storage). */
export function setMapValue(map, key, value) {
  if (typeof window[FN.mapSet] === "function") window[FN.mapSet](map, key, value);
}

/** Calls `visit` with every player map held by the teams' rosters and staff lists. */
export function forEachTeamMember(visit) {
  const { listSize, listGet } = FN;
  if ([listSize, listGet, FN.mapSet].some((name) => typeof window[name] !== "function")) return;
  for (const team of instancesOf(OBJECT.controller)) {
    for (const listKey of [VAR.roster, VAR.staff]) {
      const list = team?.[listKey];
      if (list === undefined || list === null) continue;
      for (let index = 0; index < window[listSize](list); index++) {
        const member = window[listGet](list, index);
        if (member !== undefined && member !== null) visit(member);
      }
    }
  }
}
