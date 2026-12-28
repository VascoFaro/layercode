// Cross-platform ZIP archives for release packaging and tests, built on Node's zlib only:
// no `zip` or `unzip` command is needed, so the same code runs on Linux, macOS and Windows.
//
// writeZip: entries in the given order, "stored" (no compression, so the bytes do not depend on
// the zlib version or platform), a fixed timestamp (1980-01-01), no extra fields, UTF-8 names,
// regular files with mode 0644. The same entries always give the same bytes.
//
// readZip: an independent reader (it shares no code with writeZip or src/core/zip.ts) that
// checks every signature, every local header against the central directory, the sizes and the
// CRC-32 of every entry, and that the directory ends where the end record says. Stored and
// deflated entries are supported, so archives made by other tools can be read too.
import { crc32, inflateRawSync } from 'node:zlib';

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
/** MS-DOS date and time of 1980-01-01 00:00:00, the earliest a ZIP can store. */
const DOS_TIME = 0;
const DOS_DATE = (0 << 9) | (1 << 5) | 1;

/** @param {{ name: string, data: Uint8Array }[]} entries */
export function writeZip(entries) {
  const seen = new Set();
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data } of entries) {
    if (!name || name.startsWith('/') || name.includes('\\') || name.split('/').includes('..'))
      throw new Error(`Unsafe archive path: ${name}`);
    if (seen.has(name)) throw new Error(`Duplicate archive path: ${name}`);
    seen.add(name);
    const nameBytes = Buffer.from(name, 'utf8');
    const body = Buffer.from(data);
    if (body.length > 0xfffffffe || offset > 0xfffffffe) throw new Error('Archive too large');
    const crc = crc32(body) >>> 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL, 0);
    local.writeUInt16LE(10, 4); // version needed: 1.0 (stored)
    local.writeUInt16LE(0x800, 6); // UTF-8 names
    local.writeUInt16LE(0, 8); // stored
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(body.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBytes, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(CENTRAL, 0);
    central.writeUInt16LE((3 << 8) | 20, 4); // made by: Unix, ZIP 2.0
    central.writeUInt16LE(10, 6);
    central.writeUInt16LE(0x800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(body.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(0o100644 * 0x10000, 38); // regular file, rw-r--r--
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + body.length;
  }
  if (entries.length > 0xffff) throw new Error('Too many archive entries');
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(EOCD, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

/** @param {Uint8Array} bytes */
export function readZip(bytes) {
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fail = (msg) => {
    throw new Error(`invalid zip: ${msg}`);
  };
  if (buf.length < 22) fail('too short');
  // The end record is the last 22 bytes plus an optional comment (at most 65535 bytes).
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i -= 1) {
    if (buf.readUInt32LE(i) === EOCD && i + 22 + buf.readUInt16LE(i + 20) === buf.length) {
      end = i;
      break;
    }
  }
  if (end < 0) fail('no end of central directory record');
  if (buf.readUInt16LE(end + 4) !== 0 || buf.readUInt16LE(end + 6) !== 0) fail('multi-disk');
  const count = buf.readUInt16LE(end + 10);
  if (buf.readUInt16LE(end + 8) !== count) fail('entry counts differ');
  const dirSize = buf.readUInt32LE(end + 12);
  const dirStart = buf.readUInt32LE(end + 16);
  if (dirStart + dirSize !== end) fail('central directory does not end at the end record');

  const entries = [];
  const names = new Set();
  let p = dirStart;
  let localEnd = 0;
  for (let n = 0; n < count; n += 1) {
    if (p + 46 > end || buf.readUInt32LE(p) !== CENTRAL) fail(`bad central header ${n}`);
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const offset = buf.readUInt32LE(p + 42);
    const nameBytes = buf.subarray(p + 46, p + 46 + nameLen);
    const name = nameBytes.toString(flags & 0x800 ? 'utf8' : 'latin1');
    if (flags & 0x1) fail(`${name} is encrypted`);
    if (names.has(name)) fail(`duplicate entry ${name}`);
    names.add(name);
    p += 46 + nameLen + extraLen + commentLen;

    if (offset + 30 > dirStart || buf.readUInt32LE(offset) !== LOCAL)
      fail(`bad local header for ${name}`);
    const lFlags = buf.readUInt16LE(offset + 6);
    const lNameLen = buf.readUInt16LE(offset + 26);
    const lExtraLen = buf.readUInt16LE(offset + 28);
    if (!buf.subarray(offset + 30, offset + 30 + lNameLen).equals(nameBytes))
      fail(`local name differs for ${name}`);
    if (buf.readUInt16LE(offset + 8) !== method) fail(`local method differs for ${name}`);
    if (!(lFlags & 0x8)) {
      if (buf.readUInt32LE(offset + 14) !== crc) fail(`local CRC differs for ${name}`);
      if (buf.readUInt32LE(offset + 18) !== csize || buf.readUInt32LE(offset + 22) !== usize)
        fail(`local sizes differ for ${name}`);
    }
    const start = offset + 30 + lNameLen + lExtraLen;
    if (offset < localEnd) fail(`${name} overlaps the previous entry`);
    if (start + csize > dirStart) fail(`${name} overlaps the central directory`);
    localEnd = start + csize;
    const raw = buf.subarray(start, start + csize);
    let data;
    if (method === 0) data = Buffer.from(raw);
    else if (method === 8) data = inflateRawSync(raw);
    else fail(`${name} uses unsupported method ${method}`);
    if (data.length !== usize) fail(`${name} has ${data.length} bytes, expected ${usize}`);
    if (crc32(data) >>> 0 !== crc) fail(`${name} fails its CRC-32 check`);
    entries.push({ name, data });
  }
  if (p !== end) fail('central directory size does not match its entries');
  return entries;
}

/** The bytes of one entry; throws when the archive has no such entry. */
export function zipEntry(entries, name) {
  const e = entries.find((x) => x.name === name);
  if (!e) throw new Error(`no entry ${name}`);
  return e.data;
}
