import { signOutputDefaults, type SignOutput } from '@nolli/core';
import { describe, expect, it } from 'vitest';
import {
  countLine,
  duplicateReport,
  faceSizePx,
  filterByType,
  groupState,
  initialSelection,
  nameFaces,
  NO_TYPE,
  planFiles,
  pngTooLarge,
  selectedFaces,
  signState,
  signTypes,
  toggleFace,
  toggleGroup,
  toggleSign,
  type SignFormat,
} from './signFaces';

const sign = (id: string, patch: Partial<SignOutput> = {}): SignOutput => ({
  ...signOutputDefaults(id),
  name: id,
  ...patch,
});
const signs = [
  sign('a', { code: 'A1', type: 'Directory', isDoubleSided: true }),
  sign('b', { code: 'B2', type: 'Totem' }),
  sign('c', { code: 'C3' }),
];

describe('selection', () => {
  it('starts with every face, or the named signs', () => {
    expect(initialSelection(signs).size).toBe(4);
    expect([...initialSelection(signs, ['b'])]).toEqual(['b:front']);
    expect(initialSelection(signs, ['gone']).size).toBe(4);
  });
  it('toggles faces, signs and the whole list with a mixed state', () => {
    let sel = initialSelection(signs);
    sel = toggleFace(sel, 'a', 'back');
    expect(signState(signs[0]!, sel)).toBe('some');
    expect(groupState(signs, sel)).toBe('some');
    sel = toggleSign(sel, signs[0]!);
    expect(signState(signs[0]!, sel)).toBe('all');
    sel = toggleGroup(sel, signs);
    expect(sel.size).toBe(0);
    sel = toggleGroup(sel, signs);
    expect(sel.size).toBe(4);
  });
  it('counts faces and signs', () => {
    expect(countLine(selectedFaces(signs, initialSelection(signs)))).toBe('4 faces from 3 signs');
    expect(countLine(selectedFaces(signs, initialSelection(signs, ['b'])))).toBe('1 face from 1 sign');
    expect(countLine([])).toBe('No faces selected');
  });
});

describe('types', () => {
  it('lists and filters types', () => {
    expect(signTypes(signs)).toEqual(['Directory', 'Totem']);
    expect(filterByType(signs, 'Totem').map((s) => s.id)).toEqual(['b']);
    expect(filterByType(signs, NO_TYPE).map((s) => s.id)).toEqual(['c']);
    expect(filterByType(signs, '')).toHaveLength(3);
  });
});

describe('file names', () => {
  const faces = selectedFaces(signs, initialSelection(signs));
  it('drops the side for single-sided signs', () => {
    expect(nameFaces('{code}_{name}_{side}', faces).map((f) => f.name)).toEqual([
      'A1_a_front',
      'A1_a_back',
      'B2_b',
      'C3_c',
    ]);
  });
  it('numbers faces that would share a name', () => {
    const named = nameFaces('{type}', faces);
    expect(duplicateReport(named).count).toBeGreaterThan(0);
    expect(new Set(named.map((f) => f.name.toLowerCase())).size).toBe(named.length);
  });
  it('plans files by face then format, with one combined PDF', () => {
    const named = nameFaces('{code}_{side}', faces);
    const formats = new Set<SignFormat>(['pdf', 'svg']);
    expect(planFiles(named, formats, 'per-face').map((f) => f.fileName)).toContain('A1_front.pdf');
    const combined = planFiles(named, formats, 'combined').map((f) => f.fileName);
    expect(combined.filter((n) => n.endsWith('.pdf'))).toEqual(['Sign faces.pdf']);
    expect(combined.filter((n) => n.endsWith('.svg'))).toHaveLength(4);
    const one = planFiles(named.slice(2, 3), new Set<SignFormat>(['pdf']), 'combined');
    expect(one.map((f) => f.fileName)).toEqual(['B2.pdf']);
  });
});

describe('png size', () => {
  it('is mm / 25.4 x dpi', () => {
    expect(faceSizePx({ widthMM: 400, heightMM: 200, dpi: 300 })).toEqual({ width: 4724, height: 2362 });
    expect(pngTooLarge({ widthMM: 400, heightMM: 400, dpi: 300 })).toBe(false);
    expect(pngTooLarge({ widthMM: 2000, heightMM: 2000, dpi: 1200 })).toBe(true);
  });
});
