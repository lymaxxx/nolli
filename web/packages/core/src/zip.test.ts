import { describe, expect, it } from 'vitest';
import { createZip, crc32 } from './zip';

interface Entry {
  name: string;
  data: Uint8Array;
  crc: number;
  flags: number;
  method: number;
  offset: number;
}

/** Reads the archive back through its central directory, checking the structure on the way. */
function parseZip(zip: Uint8Array): Entry[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const count = view.getUint16(end + 10, true);
  expect(view.getUint16(end + 8, true)).toBe(count);
  const size = view.getUint32(end + 12, true);
  const start = view.getUint32(end + 16, true);
  expect(start + size).toBe(end);
  expect(view.getUint16(end + 20, true)).toBe(0);

  const entries: Entry[] = [];
  let pos = start;
  for (let i = 0; i < count; i++) {
    expect(view.getUint32(pos, true)).toBe(0x02014b50);
    const flags = view.getUint16(pos + 8, true);
    const method = view.getUint16(pos + 10, true);
    const crc = view.getUint32(pos + 16, true);
    const compressed = view.getUint32(pos + 20, true);
    const length = view.getUint32(pos + 24, true);
    const nameLength = view.getUint16(pos + 28, true);
    const extraLength = view.getUint16(pos + 30, true);
    const commentLength = view.getUint16(pos + 32, true);
    const offset = view.getUint32(pos + 42, true);
    const name = new TextDecoder().decode(zip.subarray(pos + 46, pos + 46 + nameLength));
    expect(compressed).toBe(length);

    // The local header must agree with the central one.
    expect(view.getUint32(offset, true)).toBe(0x04034b50);
    expect(view.getUint16(offset + 6, true)).toBe(flags);
    expect(view.getUint32(offset + 14, true)).toBe(crc);
    expect(view.getUint32(offset + 22, true)).toBe(length);
    const localName = view.getUint16(offset + 26, true);
    const localExtra = view.getUint16(offset + 28, true);
    const dataStart = offset + 30 + localName + localExtra;
    entries.push({ name, data: zip.subarray(dataStart, dataStart + length), crc, flags, method, offset });
    pos += 46 + nameLength + extraLength + commentLength;
  }
  expect(pos).toBe(end);
  return entries;
}

describe('crc32', () => {
  it('matches the standard check values', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });
});

describe('createZip', () => {
  const files = [
    { name: 'a.svg', data: '<svg/>' },
    { name: 'folder/Zürich 北口.pdf', data: new Uint8Array([0, 1, 2, 253, 254, 255]) },
    { name: 'empty.txt', data: '' },
  ];

  it('writes stored entries with correct names, CRCs and data', () => {
    const entries = parseZip(createZip(files));
    expect(entries.map((e) => e.name)).toEqual(['a.svg', 'folder/Zürich 北口.pdf', 'empty.txt']);
    expect(Array.from(entries[0]!.data)).toEqual(Array.from(new TextEncoder().encode('<svg/>')));
    expect(Array.from(entries[1]!.data)).toEqual([0, 1, 2, 253, 254, 255]);
    expect(entries[2]!.data).toHaveLength(0);
    for (const e of entries) {
      expect(e.crc).toBe(crc32(e.data));
      expect(e.method).toBe(0);
      expect(e.flags & 0x0800).toBe(0x0800);
    }
  });

  it('writes an empty archive and is deterministic', () => {
    expect(parseZip(createZip([]))).toEqual([]);
    expect(Array.from(createZip(files))).toEqual(Array.from(createZip(files)));
  });
});
