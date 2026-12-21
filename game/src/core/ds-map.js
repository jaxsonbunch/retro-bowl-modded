/**
 * Codec for GameMaker `ds_map_write` blobs, as stored (hex-encoded) inside
 * Retro Bowl saves for every player, team and staff record.
 *
 * Layout (all integers little-endian):
 *   magic    93 01 00 00
 *   count    u32
 *   entries  count × (key value), where each of key and value is
 *              type u32 (0 = f64 number, 1 = string)
 *              number: f64            string: length u32 + bytes
 *
 * Strings are handled as latin1 so decoding and re-encoding is byte-exact.
 */

const MAGIC = [0x93, 0x01, 0x00, 0x00];
const TYPE_NUMBER = 0;
const TYPE_STRING = 1;

export class DsMapError extends Error {}

export class DsMap {
  /** @param {Array<[string, number|string]>} entries */
  constructor(entries) {
    this.entries = entries;
  }

  static fromHex(hex) {
    return new DsMap(decodeEntries(hexToBytes(hex)));
  }

  has(key) {
    return this.entries.some(([k]) => k === key);
  }

  get(key, fallback) {
    const entry = this.entries.find(([k]) => k === key);
    return entry ? entry[1] : fallback;
  }

  /** Updates a key in place, keeping its original type, or appends it. */
  set(key, value) {
    const entry = this.entries.find(([k]) => k === key);
    if (!entry) {
      this.entries.push([key, value]);
      return;
    }
    if (typeof entry[1] !== typeof value) {
      throw new DsMapError(`"${key}" holds a ${typeof entry[1]}, not a ${typeof value}`);
    }
    entry[1] = value;
  }

  toHex() {
    return bytesToHex(encodeEntries(this.entries));
  }
}

function hexToBytes(hex) {
  if (typeof hex !== "string" || hex.length % 2 !== 0 || /[^0-9a-f]/i.test(hex)) {
    throw new DsMapError("Record is not valid hex");
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  return bytes;
}

function bytesToHex(bytes) {
  let out = "";
  for (const byte of bytes) out += byte.toString(16).padStart(2, "0").toUpperCase();
  return out;
}

function decodeEntries(bytes) {
  if (bytes.length < 8 || MAGIC.some((byte, i) => bytes[i] !== byte)) {
    throw new DsMapError("Record is not a GameMaker map");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(4, true);
  const entries = [];
  let offset = 8;

  const readValue = () => {
    const type = view.getUint32(offset, true);
    offset += 4;
    if (type === TYPE_NUMBER) {
      const number = view.getFloat64(offset, true);
      offset += 8;
      return number;
    }
    if (type === TYPE_STRING) {
      const length = view.getUint32(offset, true);
      offset += 4;
      const text = String.fromCharCode(...bytes.subarray(offset, offset + length));
      offset += length;
      return text;
    }
    throw new DsMapError(`Unknown value type ${type}`);
  };

  try {
    for (let i = 0; i < count; i++) entries.push([readValue(), readValue()]);
  } catch (error) {
    if (error instanceof DsMapError) throw error;
    throw new DsMapError("Record is truncated");
  }
  if (offset !== bytes.length) throw new DsMapError("Record has trailing data");
  return entries;
}

function encodeEntries(entries) {
  const chunks = [];
  const pushU32 = (n) => chunks.push(Uint8Array.of(n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255));
  const pushValue = (value) => {
    if (typeof value === "number") {
      pushU32(TYPE_NUMBER);
      const buffer = new Uint8Array(8);
      new DataView(buffer.buffer).setFloat64(0, value, true);
      chunks.push(buffer);
      return;
    }
    pushU32(TYPE_STRING);
    pushU32(value.length);
    chunks.push(Uint8Array.from(value, (char) => char.charCodeAt(0) & 255));
  };

  chunks.push(Uint8Array.from(MAGIC));
  pushU32(entries.length);
  for (const [key, value] of entries) {
    pushValue(key);
    pushValue(value);
  }

  const bytes = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let position = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, position);
    position += chunk.length;
  }
  return bytes;
}
