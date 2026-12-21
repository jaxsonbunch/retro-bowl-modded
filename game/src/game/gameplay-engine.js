import { LIMITS, STORAGE_KEYS } from "../config.js";
import { clamp } from "../core/validation.js";
import {
  activeController, activeMatch, ballCarrier, callGame, closeHubDialogs, fieldPlayers, forEachTeamMember,
  isGameReady, matches, setMapValue, setPaused,
} from "./bridge.js";
import { FN, MIN_FN, VAR } from "./symbols.js";

/** Cheats that must be re-applied every frame while a match runs. */
const FRAME_CHEATS = ["freezeClock", "unlimitedDowns", "infiniteStamina", "autoStiffArm"];
const FRAME_INTERVAL_MS = 33;
const PREVIOUS_KEY = `${STORAGE_KEYS.gameplayMods}:previous`;

const STIFF_ARM_COOLDOWN_FRAMES = 8;
const STIFF_ARM_REACH_SQUARED = 900;
const MAX_STAMINA = 10;
const MAX_MORALE = 100;
const GIVEN_TOUCHDOWN_YARDS = 10;
const GIVEN_TOUCHDOWN_SCRIMMAGE = 40;
const WINNING_SCORE = 67;
const AIMBOT_KICK_POWER = 55;
const AIMBOT_KICK_DISTANCE = 300;
const MAX_THROW_DISTANCE = 100;

export const CHEAT_IDS = Object.freeze([
  "noRosterLimit",
  "fieldGoalAimbot", "infiniteQBThrowRange", "autoStiffArm", "noInterceptions", "noFumbles",
  "infiniteStamina", "noInjuries", "noTackles", "freezeClock", "unlimitedDowns",
]);

const isTrue = (flag) => flag === true || flag === 1;

/** You only ever play offense, so "your team" is whoever has the ball when it is your side's possession. */
function userHasBall() {
  const match = activeMatch();
  return match ? match[VAR.possession] === match[VAR.humanTeam] : false;
}
const isOffense = (player) => isTrue(player[VAR.isOffense]);

/**
 * Owns the cheat switches: wraps the game's scripts once, keeps the per-frame
 * cheats running only while one of them is on, and persists the switches.
 */
export function createGameplayEngine(storage = window.localStorage) {
  const enabled = loadEnabled(storage);
  let frameTimer = null;
  let frozenClock = null;
  let stiffArmCooldown = 0;
  let frameFailureReported = false;

  function persist() {
    storage.setItem(STORAGE_KEYS.gameplayMods, JSON.stringify(enabled));
  }

  function setEnabled(id, value) {
    enabled[id] = Boolean(value);
    if (id === "freezeClock") frozenClock = value ? captureClock(activeMatch()) : null;
    persist();
    syncFrameLoop();
  }

  function setSpeed(multiplier) {
    enabled.playerSpeedMult = clamp(Number(multiplier) || 1, LIMITS.speed.min, LIMITS.speed.max);
    persist();
  }

  const anyOn = () => CHEAT_IDS.some((id) => enabled[id]) || enabled.playerSpeedMult > 1;

  /** Turns everything off, remembering what was on so it can be turned back on. */
  function reset() {
    if (anyOn()) {
      try {
        storage.setItem(PREVIOUS_KEY, JSON.stringify(enabled));
      } catch {
        // Not being able to remember just means "turn on" enables everything.
      }
    }
    for (const id of CHEAT_IDS) enabled[id] = false;
    enabled.playerSpeedMult = 1;
    frozenClock = null;
    persist();
    syncFrameLoop();
  }

  /** Brings back whatever was on before "turn all off", or turns every cheat on if nothing was saved. */
  function restore() {
    let previous = null;
    try {
      previous = JSON.parse(storage.getItem(PREVIOUS_KEY) || "null");
    } catch {
      previous = null;
    }
    for (const id of CHEAT_IDS) setEnabled(id, previous ? previous[id] === true : true);
    if (previous && Number.isFinite(previous.playerSpeedMult)) setSpeed(previous.playerSpeedMult);
  }

  // ------------------------------------------------------------------ hooks

  function wrap(name, handler) {
    const original = window[name];
    if (typeof original !== "function" || original.isModHook) return;
    const hooked = function (...args) {
      return handler.call(this, original, args);
    };
    hooked.isModHook = true;
    window[name] = hooked;
  }

  function installHooks() {
    if (!isGameReady()) return;

    wrap(FN.dropBall, (original, args) => (enabled.noFumbles && userHasBall() ? undefined : original.apply(null, args)));
    wrap(FN.injuryCheck, (original, args) => (enabled.noInjuries ? 0 : original.apply(null, args)));
    wrap(FN.catchBall, (original, args) => {
      const catcher = args[0];
      return enabled.noInterceptions && catcher && !catcher[VAR.isOffense] ? 0 : original.apply(null, args);
    });

    wrap(FN.subtractTime, (original, args) => holdClockOr(() => original.apply(null, args), args[0] || activeMatch()));
    wrap(FN.accumulateTime, (original, args) => holdClockOr(() => original.apply(null, args), args[0] || activeMatch()));
    wrap(FN.applyTime, (original, args) => holdClockOr(() => original.apply(null, args), activeMatch()));

    wrap(FN.tackle, (original, args) => {
      if (enabled.noTackles && userHasBall()) return undefined;
      const tackler = args[0];
      if (enabled.autoStiffArm && userHasBall() && tackler && isOffense(tackler)) boostStiffArm(tackler);
      return original.apply(null, args);
    });

    wrap(FN.aimThrow, (original, args) => (enabled.infiniteQBThrowRange ? withUncappedMin(original, args) : original.apply(null, args)));

    wrap(FN.kick, (original, args) => {
      const kicker = args[0];
      if (enabled.fieldGoalAimbot && kicker) {
        kicker[VAR.kickPower] = AIMBOT_KICK_POWER;
        kicker[VAR.kickY] = AIMBOT_KICK_DISTANCE;
      }
      return original.apply(null, args);
    });
  }

  function holdClockOr(runOriginal, match) {
    if (!enabled.freezeClock) return runOriginal();
    holdClock(match);
    return undefined;
  }

  /** The game caps throw distance with min(distance, 100); let longer throws through. */
  function withUncappedMin(original, args) {
    const nativeMin = window[MIN_FN];
    if (typeof nativeMin !== "function") return original.apply(null, args);
    window[MIN_FN] = (first, second, ...rest) =>
      second === MAX_THROW_DISTANCE && first > MAX_THROW_DISTANCE ? first : nativeMin(first, second, ...rest);
    try {
      return original.apply(null, args);
    } finally {
      window[MIN_FN] = nativeMin;
    }
  }

  // ------------------------------------------------------------ clock cheat

  const captureClock = (match) =>
    match ? { minutes: match[VAR.minutes], seconds: match[VAR.seconds] } : null;

  function holdClock(match) {
    if (!match) return;
    frozenClock ??= captureClock(match);
    const { minutes, seconds } = frozenClock;
    const totalSeconds = minutes * 60 + seconds;
    match[VAR.minutes] = minutes;
    match[VAR.seconds] = seconds;
    if (match[VAR.timeSubtract] !== undefined) match[VAR.timeSubtract] = 0;
    if (match[VAR.secondsRemaining] !== undefined) match[VAR.secondsRemaining] = totalSeconds;
    if (match[VAR.lastSeconds] !== undefined) match[VAR.lastSeconds] = totalSeconds;
  }

  // ------------------------------------------------------------- frame loop

  function syncFrameLoop() {
    const needed = FRAME_CHEATS.some((id) => enabled[id]);
    if (needed && frameTimer === null) frameTimer = window.setInterval(runFrame, FRAME_INTERVAL_MS);
    if (!needed && frameTimer !== null) {
      window.clearInterval(frameTimer);
      frameTimer = null;
    }
  }

  function runFrame() {
    try {
      for (const match of matches()) {
        if (enabled.freezeClock) holdClock(match);
        const down = match[VAR.down];
        if (enabled.unlimitedDowns && down >= 4 && down < 6) match[VAR.down] = 1;
      }
      if (enabled.infiniteStamina) fillStamina();
      if (enabled.autoStiffArm) keepStiffArmReady();
    } catch (error) {
      reportFrameFailureOnce(error);
    }
  }

  function reportFrameFailureOnce(error) {
    if (frameFailureReported) return;
    frameFailureReported = true;
    console.error("[mod menu] a per-frame cheat failed; further failures are not logged", error);
  }

  function fillStamina() {
    if (!userHasBall()) return;
    for (const player of fieldPlayers()) {
      if (!isOffense(player)) continue;
      if (player[VAR.stamina] !== undefined) player[VAR.stamina] = MAX_STAMINA;
      if (player[VAR.attributeMap]) setMapValue(player[VAR.attributeMap], "stamina", MAX_STAMINA);
    }
  }

  function boostStiffArm(player) {
    player[VAR.stiffArm] = 2;
    if (player[VAR.maxStiffArm] !== undefined) player[VAR.maxStiffArm] = 2;
  }

  function keepStiffArmReady() {
    if (!userHasBall()) return;
    for (const player of fieldPlayers()) {
      if (!isOffense(player)) continue;
      if (player[VAR.stiffArm] !== undefined && player[VAR.stiffArm] < 2) player[VAR.stiffArm] = 2;
      if (player[VAR.maxStiffArm] !== undefined) player[VAR.maxStiffArm] = 2;
    }
    if (stiffArmCooldown > 0) {
      stiffArmCooldown -= 1;
      return;
    }
    const carrier = ballCarrier();
    if (!carrier || carrier[VAR.isOffense] === false || carrier[VAR.isOffense] === 0) return;
    boostStiffArm(carrier);
    const defender = nearestDefender(carrier);
    if (defender) shoveDefender(carrier, defender);
  }

  function nearestDefender(carrier) {
    const distance = (player) =>
      ((carrier.x || 0) - (player.x || 0)) ** 2 + ((carrier.y || 0) - (player.y || 0)) ** 2;
    return fieldPlayers()
      .filter((player) => player !== carrier && !isOffense(player) && !player[VAR.isDead] && !player[VAR.isDown])
      .filter((player) => distance(player) < STIFF_ARM_REACH_SQUARED)
      .sort((a, b) => distance(a) - distance(b))[0];
  }

  function shoveDefender(carrier, defender) {
    carrier[VAR.tackleTarget] = defender.id !== undefined ? defender.id : defender;
    if (typeof carrier.y === "number" && typeof defender.y === "number") {
      defender[VAR.verticalSpeed] = carrier.y < defender.y ? 2.2 : -2.2;
    }
    if (typeof carrier.x === "number" && typeof defender.x === "number") {
      const push = carrier.x < defender.x ? 3.5 : -3.5;
      defender.x += push;
      if (defender[VAR.horizontalSpeed] !== undefined) defender[VAR.horizontalSpeed] = push * 0.6;
    }
    stiffArmCooldown = STIFF_ARM_COOLDOWN_FRAMES;
  }

  // ---------------------------------------------------------------- actions

  /** Each action reports whether it ran; false means the game was not in a state to accept it. */
  const actions = {
    giveTouchdown() {
      const match = activeMatch();
      const controller = activeController();
      if (!match || !controller) return false;
      closeHubDialogs(controller);
      match[VAR.lineOfScrimmage] = GIVEN_TOUCHDOWN_SCRIMMAGE;
      match[VAR.yardsToGo] = GIVEN_TOUCHDOWN_YARDS;
      match[VAR.possession] = match[VAR.humanTeam];
      if (match[VAR.down] >= 6) match[VAR.down] = 1;
      setPaused(false);
      callGame(FN.giveTouchdown, controller, controller, 1);
      return true;
    },

    winGame() {
      const match = activeMatch();
      const controller = activeController();
      if (!match || !controller) return false;
      const scores = match[VAR.teamScore];
      const humanSide = match[VAR.humanTeam];
      if (scores && humanSide !== undefined) {
        scores[humanSide] = WINNING_SCORE;
        scores[humanSide ? 0 : 1] = 0;
      }
      setPaused(false);
      callGame(FN.winGame, controller, controller);
      return true;
    },

    maxTeamMorale() {
      if (!isGameReady()) return false;
      forEachTeamMember((member) => setMapValue(member, "attitude", MAX_MORALE));
      return true;
    },
  };

  /** Rotates the home-screen ticker between the vanilla message and the mod credit. */
  function installTicker(message) {
    if (typeof window[FN.tickerMessage] !== "function") return;
    window[FN.tickerMessage] = () => message;
  }

  // A few cheats, and the speed boost, are patched straight into the game bundle and read this object.
  Object.defineProperty(enabled, "userOnOffense", { enumerable: false, get: userHasBall });
  window.JaxMods = enabled;

  syncFrameLoop();

  return {
    isEnabled: (id) => enabled[id],
    setEnabled,
    speed: () => enabled.playerSpeedMult,
    setSpeed,
    reset,
    restore,
    anyOn,
    installHooks,
    installTicker,
    isInMatch: () => activeMatch() !== null,
    actions,
  };
}

function loadEnabled(storage) {
  const enabled = { ...Object.fromEntries(CHEAT_IDS.map((id) => [id, false])), playerSpeedMult: 1 };
  try {
    const saved = JSON.parse(storage.getItem(STORAGE_KEYS.gameplayMods) || "{}");
    for (const id of CHEAT_IDS) if (typeof saved[id] === "boolean") enabled[id] = saved[id];
    if (Number.isFinite(saved.playerSpeedMult)) enabled.playerSpeedMult = clamp(saved.playerSpeedMult, LIMITS.speed.min, LIMITS.speed.max);
  } catch {
    // Unreadable saved switches fall back to everything off.
  }
  return enabled;
}
