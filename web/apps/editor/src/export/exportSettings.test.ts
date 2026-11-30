import { describe, expect, it } from 'vitest';
import { describeArtboard, DPI_RANGE, MM_RANGE, parseField } from './exportSettings';

describe('parseField', () => {
  it('rounds and clamps typed values', () => {
    expect(parseField('400.4', 1, MM_RANGE)).toBe(400);
    expect(parseField('2', 1, MM_RANGE)).toBe(MM_RANGE.min);
    expect(parseField('99999', 1, DPI_RANGE)).toBe(DPI_RANGE.max);
  });
  it('keeps the old value for empty or non-numeric text', () => {
    expect(parseField('', 300, DPI_RANGE)).toBe(300);
    expect(parseField('abc', 300, DPI_RANGE)).toBe(300);
  });
});

describe('describeArtboard', () => {
  it('writes the pixel line the sheet shows', () => {
    expect(describeArtboard(400, 400, 300)).toEqual({ line: '4,724 × 4,724 px at 300 DPI', large: false });
  });
  it('flags very large files', () => {
    expect(describeArtboard(2000, 400, 300).large).toBe(true);
  });
});
