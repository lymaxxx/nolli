import { exportPixelSize } from '@nolli/core';

/** Pixels beyond which a single SVG gets slow to open in most editors. */
export const LARGE_PIXELS = 12000;

export const MM_RANGE = { min: 10, max: 5000 } as const;
export const DPI_RANGE = { min: 36, max: 1200 } as const;

/** Reads a typed field. Anything that is not a number falls back, and the result is kept in range. */
export function parseField(text: string, fallback: number, range: { min: number; max: number }): number {
  const value = Number(text.trim());
  if (text.trim() === '' || !Number.isFinite(value)) return fallback;
  return Math.min(range.max, Math.max(range.min, Math.round(value)));
}

/** "4,724 × 4,724 px at 300 DPI" and whether the file is big enough to warn about. */
export function describeArtboard(widthMM: number, heightMM: number, dpi: number): { line: string; large: boolean } {
  const pixels = exportPixelSize({ widthMM, heightMM, dpi });
  const format = (n: number) => Math.round(n).toLocaleString('en-US');
  return {
    line: `${format(pixels.width)} × ${format(pixels.height)} px at ${dpi} DPI`,
    large: Math.max(pixels.width, pixels.height) > LARGE_PIXELS,
  };
}
