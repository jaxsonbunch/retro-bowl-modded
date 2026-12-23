export const ok = (value) => ({ ok: true, value });
export const fail = (error) => ({ ok: false, error });

export function parseIntegerInRange(raw, min, max, label = "Value") {
  const text = String(raw).trim();
  if (!/^-?\d+$/.test(text)) return fail(`${label} must be a whole number`);
  const number = Number(text);
  if (number < min || number > max) return fail(`${label} must be between ${min} and ${max}`);
  return ok(number);
}

export function clamp(number, min, max) {
  return Math.min(max, Math.max(min, number));
}

export function validateName(raw, { maxLength, label = "Name" }) {
  const text = String(raw).trim().replace(/\s+/g, " ");
  if (!text) return fail(`${label} cannot be empty`);
  if (text.length > maxLength) return fail(`${label} can be at most ${maxLength} characters`);
  if (!/^[\x20-\x7e]+$/.test(text) || /["\\]/.test(text)) {
    return fail(`${label} can only use letters, numbers and basic punctuation`);
  }
  return ok(text);
}

export function parseColor(raw) {
  const match = /^[#$]?([0-9a-f]{6})$/i.exec(String(raw).trim());
  return match ? ok(`$${match[1].toLowerCase()}`) : fail("Color must be 6 hex digits, like 2c68ff");
}

export function colorToCss(gameColor) {
  return /^\$[0-9a-f]{6}$/i.test(gameColor) ? `#${gameColor.slice(1)}` : "#000000";
}
