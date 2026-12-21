import { DsMap, DsMapError } from "../core/ds-map.js";
import { SaveFile, SaveFileError } from "../core/save-file.js";
import { ok, fail, parseIntegerInRange, validateName, parseColor } from "../core/validation.js";
import {
  ATTRIBUTES,
  DIFFICULTIES,
  DRAFT_PICK_KEYS,
  FACILITIES,
  LIMITS,
  POSITIONS,
  TEAM_COLOR_SLOTS,
} from "../config.js";

/**
 * Player lists in a save: your roster, the free agents you can sign, and the
 * draft class. The draft class only exists in a save that has reached the
 * offseason, and its record layout could not be checked against a real one.
 */
export const PLAYER_POOLS = Object.freeze({
  roster: { countKey: "roster", recordPrefix: "roster_" },
  freeAgents: { countKey: "storelist", recordPrefix: "storelist_" },
  draft: { countKey: "draftlist", recordPrefix: "draftlist_" },
});

const REQUIRED_POOLS = ["roster", "freeAgents"];

const TEAM_RECORD_PREFIX = "teamlist_";

// ---------------------------------------------------------------- validation

/** Parses and sanity-checks save text. Every record we edit must decode, or the save is rejected. */
export function parseSave(text) {
  let save;
  try {
    save = SaveFile.parse(text);
    if (!save.has("myteam_id") || !save.has("coach_credit")) {
      return fail("This file is missing career data (team or coaching credits)");
    }
    for (const pool of REQUIRED_POOLS) listPlayers(save, pool);
    listTeams(save);
  } catch (error) {
    if (error instanceof SaveFileError || error instanceof DsMapError) return fail(error.message);
    throw error;
  }
  return ok(save);
}

export function describeSave(text) {
  const parsed = parseSave(text);
  if (!parsed.ok) return null;
  const save = parsed.value;
  const myTeam = readTeam(save, save.getNumber("myteam_id"));
  return {
    teamName: myTeam ? myTeam.name : "Unknown team",
    year: save.getNumber("year"),
    week: save.getNumber("week"),
    credits: save.getNumber("coach_credit"),
    players: activePlayerCount(save, "roster"),
    sizeKb: Math.round(text.length / 1024),
  };
}

// ----------------------------------------------------------------- franchise

export function readFranchise(save) {
  return {
    credits: save.getNumber("coach_credit"),
    salaryCap: save.getNumber("salary_cap"),
    fans: save.getNumber("fans"),
    facilities: Object.fromEntries(FACILITIES.map((f) => [f.id, save.getNumber(f.keys[0])])),
    draftPicks: save.getNumber(DRAFT_PICK_KEYS[0]),
    difficulty: save.getNumber("op_difficulty"),
    rosterSize: activePlayerCount(save, "roster"),
    rosterRecords: countRecords(save, "roster"),
  };
}

/** Applies the supplied franchise fields. Nothing is written unless every field is valid. */
export function writeFranchise(save, edit) {
  const checks = [];
  const field = (name, run) => {
    if (edit[name] !== undefined) checks.push(run(edit[name]));
  };
  field("credits", (v) => numberField("coach_credit", v, LIMITS.credits, "Coaching credits"));
  field("salaryCap", (v) => numberField("salary_cap", v, LIMITS.salaryCap, "Salary cap"));
  field("fans", (v) => numberField("fans", v, LIMITS.fans, "Fans"));
  field("draftPicks", (v) => numbersField(DRAFT_PICK_KEYS, v, LIMITS.draftPicks, "Draft picks"));
  field("difficulty", (v) => numberField("op_difficulty", v, { min: 0, max: DIFFICULTIES.length - 1 }, "Difficulty"));
  field("rosterSize", (v) => numberField("roster", v, { min: 0, max: countRecords(save, "roster") }, "Roster size"));
  for (const facility of FACILITIES) {
    const value = edit.facilities?.[facility.id];
    if (value !== undefined) checks.push(numbersField(facility.keys, value, LIMITS.facility, `${facility.label} level`));
  }
  return commit(save, checks);
}

function numberField(key, raw, range, label) {
  return numbersField([key], raw, range, label);
}

function numbersField(keys, raw, range, label) {
  const parsed = parseIntegerInRange(raw, range.min, range.max, label);
  return parsed.ok ? ok(keys.map((key) => [key, parsed.value])) : parsed;
}

function commit(save, checks) {
  const failed = checks.find((check) => !check.ok);
  if (failed) return failed;
  for (const check of checks) for (const [key, value] of check.value) save.set(key, value);
  return ok(true);
}

// ------------------------------------------------------------------- players

export function countRecords(save, pool) {
  const { recordPrefix } = PLAYER_POOLS[pool];
  let count = 0;
  while (save.has(`${recordPrefix}${count}`)) count++;
  return count;
}

export function activePlayerCount(save, pool) {
  return Math.min(save.getNumber(PLAYER_POOLS[pool].countKey), countRecords(save, pool));
}

export function listPlayers(save, pool) {
  return Array.from({ length: activePlayerCount(save, pool) }, (_, index) => readPlayer(save, pool, index));
}

export function readPlayer(save, pool, index) {
  const map = loadRecord(save, PLAYER_POOLS[pool].recordPrefix, index);
  const attributes = Object.fromEntries(
    ATTRIBUTES.map((a) => [a.key, { value: map.get(a.key, 1), max: map.get(a.maxKey, 1) }]),
  );
  return {
    pool,
    index,
    firstName: map.get("fname", ""),
    lastName: map.get("lname", ""),
    position: map.get("position", 0),
    age: map.get("age", 0),
    attributes,
    morale: map.get("attitude", 0),
    experienceLevel: map.get("xp_level", 1),
    injuryWeeks: map.get("injury_week", 0),
  };
}

/** Validates the whole edit, then writes only the fields that changed. */
export function writePlayer(save, pool, index, edit) {
  const prefix = PLAYER_POOLS[pool].recordPrefix;
  const map = loadRecord(save, prefix, index);
  const updates = validatePlayerEdit(edit);
  if (!updates.ok) return updates;
  for (const [key, value] of updates.value) map.set(key, value);
  save.set(`${prefix}${index}`, map.toHex());
  return ok(true);
}

function validatePlayerEdit(edit) {
  const updates = [];
  const take = (result, ...keys) => {
    if (!result.ok) return result;
    updates.push(...keys.map((key) => [key, result.value]));
    return null;
  };

  const first = validateName(edit.firstName, { maxLength: LIMITS.playerName, label: "First name" });
  const last = validateName(edit.lastName, { maxLength: LIMITS.playerName, label: "Last name" });
  const position = POSITIONS.some((p) => p.code === edit.position) ? ok(edit.position) : fail("Unknown position");
  const age = parseIntegerInRange(edit.age, LIMITS.age.min, LIMITS.age.max, "Age");
  const morale = parseIntegerInRange(edit.morale, LIMITS.morale.min, LIMITS.morale.max, "Morale");
  const level = parseIntegerInRange(edit.experienceLevel, LIMITS.experienceLevel.min, LIMITS.experienceLevel.max, "Experience level");
  const injury = parseIntegerInRange(edit.injuryWeeks, LIMITS.injuryWeeks.min, LIMITS.injuryWeeks.max, "Injury weeks");

  const problem =
    take(first, "fname") || take(last, "lname") || take(position, "position") || take(age, "age") ||
    take(morale, "attitude") || take(level, "xp_level") || take(injury, "injury_week");
  if (problem) return problem;

  for (const attribute of ATTRIBUTES) {
    const pair = edit.attributes?.[attribute.key] ?? {};
    const value = parseIntegerInRange(pair.value, LIMITS.attribute.min, LIMITS.attribute.max, attribute.label);
    const max = parseIntegerInRange(pair.max, LIMITS.attribute.min, LIMITS.attribute.max, `${attribute.label} potential`);
    if (!value.ok) return value;
    if (!max.ok) return max;
    updates.push([attribute.key, value.value], [attribute.maxKey, Math.max(value.value, max.value)]);
  }
  return ok(updates);
}

// --------------------------------------------------------------------- teams

export function listTeams(save) {
  const count = save.getNumber("teamlist");
  return Array.from({ length: count }, (_, index) => readTeam(save, index));
}

export function readTeam(save, index) {
  if (!save.has(`${TEAM_RECORD_PREFIX}${index}`)) return null;
  const map = loadRecord(save, TEAM_RECORD_PREFIX, index);
  return {
    index,
    isYours: index === save.getNumber("myteam_id"),
    name: map.get("name", ""),
    abbreviation: map.get("tla", ""),
    conference: map.get("conference", 0),
    division: map.get("division", 0),
    colors: Object.fromEntries(TEAM_COLOR_SLOTS.map((slot) => [slot.key, map.get(slot.key, "$000000")])),
  };
}

export function writeTeam(save, index, edit) {
  const map = loadRecord(save, TEAM_RECORD_PREFIX, index);
  const name = validateName(edit.name, { maxLength: LIMITS.teamName, label: "Team name" });
  if (!name.ok) return name;
  const abbreviation = validateAbbreviation(edit.abbreviation);
  if (!abbreviation.ok) return abbreviation;

  const colors = [];
  for (const slot of TEAM_COLOR_SLOTS) {
    const color = parseColor(edit.colors?.[slot.key]);
    if (!color.ok) return fail(`${slot.label} color: ${color.error}`);
    colors.push([slot.key, color.value]);
  }

  map.set("name", name.value);
  map.set("tla", abbreviation.value);
  for (const [key, value] of colors) map.set(key, value);
  save.set(`${TEAM_RECORD_PREFIX}${index}`, map.toHex());
  return ok(true);
}

function validateAbbreviation(raw) {
  const text = String(raw).trim().toUpperCase();
  if (!/^[A-Z0-9.]{1,3}$/.test(text)) {
    return fail(`Abbreviation must be 1 to ${LIMITS.teamAbbreviation} letters, numbers or dots`);
  }
  return ok(text);
}

// ------------------------------------------------------------------- helpers

function loadRecord(save, prefix, index) {
  const hex = save.get(`${prefix}${index}`);
  if (hex === undefined) throw new SaveFileError(`Record ${prefix}${index} does not exist`);
  return DsMap.fromHex(hex);
}
