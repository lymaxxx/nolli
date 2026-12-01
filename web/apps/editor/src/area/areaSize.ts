import type { BoundingBox } from '@nolli/core';

/** "About 4.7 × 4.1 km", or in metres for a small area. Replaces raw coordinates in the panel. */
export function describeAreaSize(area: BoundingBox): string {
  const midLat = ((area.minLat + area.maxLat) / 2) * (Math.PI / 180);
  const widthM = Math.abs(area.maxLon - area.minLon) * 111_320 * Math.cos(midLat);
  const heightM = Math.abs(area.maxLat - area.minLat) * 110_570;
  if (Math.max(widthM, heightM) < 1000) {
    const round = (m: number) => Math.max(10, Math.round(m / 10) * 10);
    return `About ${round(widthM)} × ${round(heightM)} m`;
  }
  const km = (m: number) => (m / 1000).toFixed(m < 10_000 ? 1 : 0);
  return `About ${km(widthM)} × ${km(heightM)} km`;
}
