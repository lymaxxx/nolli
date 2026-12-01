import { describe, expect, it } from 'vitest';
import { describeAreaSize } from './areaSize';

describe('describeAreaSize', () => {
  it('uses kilometres for a town and metres for a few streets', () => {
    expect(describeAreaSize({ minLat: 54.6444, minLon: -2.7847, maxLat: 54.6816, maxLon: -2.7121 })).toBe('About 4.7 × 4.1 km');
    expect(describeAreaSize({ minLat: 54.66, minLon: -2.755, maxLat: 54.665, maxLon: -2.75 })).toBe('About 320 × 550 m');
  });

  it('shrinks east-west distances with latitude', () => {
    const box = { minLat: 0, minLon: 0, maxLat: 0.1, maxLon: 0.1 };
    const north = { ...box, minLat: 60, maxLat: 60.1 };
    expect(describeAreaSize(box)).toBe('About 11 × 11 km');
    expect(describeAreaSize(north)).toBe('About 5.6 × 11 km');
  });
});
