import { Polyline, type Point } from '../geo/polyline';
import type { PlacedLineLabel, PlacedPointLabel } from '../layout/labels';
import type { LabelStyle } from '../model/styles';
import { baselineShift } from '../render/labelGeometry';
import type { TextMeasurer, TextMetrics } from '../text/metrics';

/*
 * Live-label geometry shared by the SVG and Illustrator exporters, after
 * `lineLabelJS` / `pointLabelJS` in macos/Nolli/Services/SVGExporter.swift:
 * where editable text goes on the artboard, with no output syntax in it.
 */

interface LiveLabelCommon {
  text: string;
  style: LabelStyle;
  /** Font size on the artboard, in pixels. */
  fontSize: number;
  /** Metrics of the text at `fontSize`. */
  metrics: TextMetrics;
  /** Hebrew, Arabic and related scripts, which read right to left. */
  rtl: boolean;
}

/** Type on a path: a polyline in artboard pixels that reads left to right (upright). */
export interface LiveLabelOnPath extends LiveLabelCommon {
  kind: 'path';
  /** The road's screen polyline, reversed when needed so the text is upright. */
  line: Polyline;
  points: readonly Point[];
  /** Arc distance of the label centre along `line`. */
  center: number;
  /** Arc distance where the text starts (centre minus half the width; may be negative). */
  startDistance: number;
  /** Half the text width. */
  halfWidth: number;
  /** Perpendicular offset of the baseline from the road, positive towards the top of the text. */
  baselineShift: number;
}

/** Centred text at a point, rotated clockwise on screen by `angleDeg`. */
export interface LiveLabelAtPoint extends LiveLabelCommon {
  kind: 'point';
  /** A road label (anchor on the road centre line, offset by `baselineShift`) or a place label (anchor at the baseline). */
  source: 'line' | 'point';
  x: number;
  y: number;
  angleDeg: number;
  baselineShift: number;
}

export type LiveLabel = LiveLabelOnPath | LiveLabelAtPoint;

export interface LiveLabelContext {
  measurer: TextMeasurer;
  /** Artboard pixels per artwork pixel. */
  scale: number;
  toScreenPoint: (world: Point) => Point;
}

const RTL = /[֐-ࣿ]/;

function common(text: string, style: LabelStyle, ctx: LiveLabelContext): LiveLabelCommon {
  const fontSize = style.fontSize * ctx.scale;
  return {
    text,
    style,
    fontSize,
    metrics: ctx.measurer.measure(text, { ...style, fontSize }),
    rtl: RTL.test(text),
  };
}

/** Where a placed road label's live text goes, or `null` when its road is degenerate. */
export function liveLineLabel(label: PlacedLineLabel, ctx: LiveLabelContext): LiveLabel | null {
  const style = label.style;
  let line = Polyline.tryCreate(label.line.points.map(ctx.toScreenPoint));
  if (!line || !(line.length > 1) || !(label.line.length > 0)) return null;

  let center = line.length * (label.centerDist / label.line.length);
  const base = common(label.text, style, ctx);
  const halfWidth = base.metrics.width / 2;
  const chord = line.chordAngle(center - halfWidth, center + halfWidth);
  if (Math.cos(chord) < 0) {
    line = line.reversed();
    center = line.length - center;
  }
  const shift = baselineShift({ ...style, distanceFromLine: style.distanceFromLine * ctx.scale }, base.metrics);

  if (style.lineLabelMode === 'curved') {
    return { ...base, kind: 'path', line, points: line.points, center, startDistance: center - halfWidth, halfWidth, baselineShift: shift };
  }
  const p = line.pointAt(center);
  const angleDeg = style.lineLabelMode === 'parallel' ? (line.chordAngle(center - halfWidth, center + halfWidth) * 180) / Math.PI : 0;
  return { ...base, kind: 'point', source: 'line', x: p.x, y: p.y, angleDeg, baselineShift: shift };
}

/** Where a placed place label's live text goes: centred on its anchor, baseline set from the font metrics. */
export function livePointLabel(label: PlacedPointLabel, ctx: LiveLabelContext): LiveLabelAtPoint {
  const base = common(label.text, label.style, ctx);
  const p = ctx.toScreenPoint(label.anchor);
  const y = p.y + (base.metrics.ascent - base.metrics.descent) / 2;
  return { ...base, kind: 'point', source: 'point', x: p.x, y, angleDeg: 0, baselineShift: 0 };
}

/**
 * Illustrator path text is parameterised per segment: the T value is the
 * segment index plus the fraction along it (after `tValue` in the Mac exporter).
 */
export function pathTextT(line: Polyline, distance: number): number {
  const cum = line.cumulative;
  if (cum.length < 2) return 0;
  const d = Math.max(0, Math.min(distance, line.length));
  let i = 1;
  while (i < cum.length && cum[i]! < d) i += 1;
  if (i >= cum.length) return cum.length - 1;
  const segment = cum[i]! - cum[i - 1]!;
  const fraction = segment > 0 ? (d - cum[i - 1]!) / segment : 0;
  return i - 1 + fraction;
}
