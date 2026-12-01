import { describe, expect, it } from 'vitest';
import { signOutputDefaults, type SignOutput } from '../model/project';
import { fromScreen, toScreen } from '../projection/projection';
import {
  offsetFromDrag,
  signFrame,
  signGeoBounds,
  signPreviewFrame,
  signProjection,
} from './framing';

const project = { baseZoom: 15, signArtworkScale: 1.5 };

function sign(over: Partial<SignOutput> = {}): SignOutput {
  return {
    ...signOutputDefaults('00000000-0000-4000-8000-000000000001'),
    lat: 54.6655,
    lon: -2.75,
    widthMM: 300,
    heightMM: 200,
    dpi: 300,
    ...over,
  };
}

/** Ground metres per pixel are not needed: compare extents through the corner coordinates. */
function extent(s: SignOutput, frame: ReturnType<typeof signFrame>) {
  const projection = signProjection(frame);
  const a = fromScreen(projection, 0, 0);
  const b = fromScreen(projection, frame.widthPx, frame.heightPx);
  return [a.lat, a.lon, b.lat, b.lon, s.lat];
}

describe('signFrame', () => {
  it('sizes the face from millimetres and dpi', () => {
    const frame = signFrame(project, sign(), 'front');
    expect(frame.widthPx).toBeCloseTo((300 / 25.4) * 300, 9);
    expect(frame.heightPx).toBeCloseTo((200 / 25.4) * 300, 9);
    expect(signFrame(project, sign(), 'front', 96).widthPx).toBeCloseTo((300 / 25.4) * 96, 9);
  });

  it('centres on the sign plus its offset and carries the multipliers', () => {
    const s = sign({ centerOffsetLat: 0.001, centerOffsetLon: -0.002, labelScale: 1.25, iconScale: 0.75 });
    const frame = signFrame(project, s, 'front');
    expect(frame.centerLat).toBeCloseTo(54.6665, 12);
    expect(frame.centerLon).toBeCloseTo(-2.752, 12);
    expect(frame.labelScale).toBe(1.25);
    expect(frame.iconScale).toBe(0.75);
  });

  it('is at the base zoom plus the artwork scale where the face shows 96 pixels per inch', () => {
    const frame = signFrame(project, sign(), 'front', 96);
    expect(frame.zoom).toBeCloseTo(15 + Math.log2(1.5), 12);
    // At 300 dpi the zoom rises by log2(300 / 96).
    expect(signFrame(project, sign(), 'front').zoom).toBeCloseTo(15 + Math.log2((1.5 * 300) / 96), 12);
  });

  it('covers the same geographic extent at every output size', () => {
    const s = sign({ rotation: 30 });
    const reference = extent(s, signFrame(project, s, 'front', 96));
    for (const frame of [
      signFrame(project, s, 'front', 600),
      signFrame(project, s, 'front', 72),
      signPreviewFrame(project, s, 'front', 123),
      signPreviewFrame(project, s, 'front', 1024),
    ]) {
      extent(s, frame).forEach((value, i) => expect(value).toBeCloseTo(reference[i]!, 9));
      expect(frame.heightPx / frame.widthPx).toBeCloseTo(200 / 300, 12);
    }
  });

  it('uses the facing as the heads-up rotation, and backRotation for the back', () => {
    const s = sign({ rotation: 40, backRotation: 220 });
    expect(signFrame(project, s, 'front').rotation).toBe(40);
    expect(signFrame(project, s, 'back').rotation).toBe(220);

    // Facing east puts east at the top of the face: a point due east of the centre is above it.
    const east = sign({ rotation: 90 });
    const frame = signFrame(project, east, 'front', 96);
    const p = toScreen(signProjection(frame), east.lat, east.lon + 0.0005);
    expect(p.x).toBeCloseTo(frame.widthPx / 2, 6);
    expect(p.y).toBeLessThan(frame.heightPx / 2);
    // Facing north puts north at the top.
    const north = sign({ rotation: 0 });
    const n = toScreen(signProjection(signFrame(project, north, 'front', 96)), north.lat + 0.0005, north.lon);
    expect(n.y).toBeLessThan(signFrame(project, north, 'front', 96).heightPx / 2);
  });

  it('treats a non-positive artwork scale as 1', () => {
    expect(signFrame({ baseZoom: 15, signArtworkScale: 0 }, sign(), 'front', 96).zoom).toBeCloseTo(15, 12);
  });
});

describe('signGeoBounds', () => {
  it('returns the four corners, which for an unrotated sign form a box around the centre', () => {
    const s = sign();
    const corners = signGeoBounds(project, s, 'front');
    expect(corners).toHaveLength(4);
    expect(corners[0]!.lat).toBeGreaterThan(s.lat);
    expect(corners[0]!.lon).toBeLessThan(s.lon);
    expect(corners[2]!.lat).toBeLessThan(s.lat);
    expect(corners[2]!.lon).toBeGreaterThan(s.lon);
    expect(corners[1]!.lat).toBeCloseTo(corners[0]!.lat, 12);
    expect(corners[3]!.lon).toBeCloseTo(corners[0]!.lon, 12);
  });

  it('rotates the box on the map with the sign, and the corners map back to the face corners', () => {
    const s = sign({ rotation: 90 });
    const corners = signGeoBounds(project, s, 'front');
    // Facing east, the face's top edge runs north to south along the map's east side.
    expect(corners[0]!.lon).toBeGreaterThan(s.lon);
    expect(corners[1]!.lon).toBeGreaterThan(s.lon);
    expect(corners[0]!.lat).toBeGreaterThan(corners[1]!.lat - 1e-12);
    const frame = signFrame(project, s, 'front');
    const p = toScreen(signProjection(frame), corners[2]!.lat, corners[2]!.lon);
    expect(p.x).toBeCloseTo(frame.widthPx, 4);
    expect(p.y).toBeCloseTo(frame.heightPx, 4);
  });
});

describe('offsetFromDrag', () => {
  it('moves the content with the pointer: the point under the pointer stays under it', () => {
    for (const rotation of [0, 40, 180]) {
      const s = sign({ rotation, backRotation: rotation + 25 });
      for (const side of ['front', 'back'] as const) {
        const width = 480;
        const before = signPreviewFrame(project, s, side, width);
        const start = { x: 200, y: 100 };
        const geo = fromScreen(signProjection(before), start.x, start.y);
        const [dx, dy] = [37, -22];
        const offset = offsetFromDrag(project, s, side, dx, dy, width);
        const after = signPreviewFrame(project, { ...s, ...offset }, side, width);
        const p = toScreen(signProjection(after), geo.lat, geo.lon);
        expect(p.x).toBeCloseTo(start.x + dx, 5);
        expect(p.y).toBeCloseTo(start.y + dy, 5);
      }
    }
  });

  it('gives no change for no drag, and the same result for any preview size when scaled', () => {
    const s = sign({ rotation: 15, centerOffsetLat: 0.0003 });
    const none = offsetFromDrag(project, s, 'front', 0, 0, 300);
    expect(none.centerOffsetLat).toBeCloseTo(0.0003, 12);
    expect(none.centerOffsetLon).toBeCloseTo(0, 12);
    const a = offsetFromDrag(project, s, 'front', 10, 20, 300);
    const b = offsetFromDrag(project, s, 'front', 20, 40, 600);
    expect(a.centerOffsetLat).toBeCloseTo(b.centerOffsetLat, 10);
    expect(a.centerOffsetLon).toBeCloseTo(b.centerOffsetLon, 10);
  });

  it('after a drag, the frame centre is where the drag put it', () => {
    const s = sign();
    const offset = offsetFromDrag(project, s, 'front', 50, 0, 400);
    // Dragging the map right moves the view centre west.
    expect(offset.centerOffsetLon).toBeLessThan(0);
    expect(offset.centerOffsetLat).toBeCloseTo(0, 12);
    const frame = signFrame(project, { ...s, ...offset }, 'front');
    expect(frame.centerLon).toBeCloseTo(s.lon + offset.centerOffsetLon, 12);
  });
});
