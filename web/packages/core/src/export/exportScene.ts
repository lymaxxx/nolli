import { apply, multiply, rotation, translation, type Affine } from '../geometry/affine';
import type { Point } from '../geo/polyline';
import type { MapLabelLayout, PlacedLineLabel, PlacedPointLabel } from '../layout/labels';
import type { LayerSnapshot } from '../model/layers';
import type { ProjectSnapshot } from '../model/project';
import type { CodableColor, LabelStyle, RoadStyle } from '../model/styles';
import { screenTransform, toScreen, toScreenWorld } from '../projection/projection';
import { buildLineLabel, buildPointLabel, type LabelGeometry } from '../render/labelGeometry';
import { featureKind } from '../render/scene';
import type { TextMeasurer } from '../text/metrics';
import { liveLineLabel, livePointLabel, type LiveLabel, type LiveLabelContext } from './liveLabels';
import { exportProjection, resolvedLineStyle, type SvgExportOptions } from './svg';

/*
 * The geometry every vector export draws, as an ordered list of plain
 * drawables in artboard pixels (y down, origin top left). PDF and Illustrator
 * walk this list, so they draw the same paths. It follows the structure and
 * order of `exportSVG`, which stays the reference. Labels are always glyph
 * outlines here; the SVG writer is the only one with live text.
 */

export type SceneSegment =
  | { op: 'M' | 'L'; x: number; y: number }
  | { op: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { op: 'Z' };

/** One contour: starts with `M`, and ends with `Z` when closed. */
export type SceneSubpath = SceneSegment[];

export interface SceneColor {
  r: number;
  g: number;
  b: number;
}

export interface ScenePaint {
  color: SceneColor;
  /** 0 to 1, colour alpha and layer opacity already multiplied. */
  opacity: number;
}

export interface SceneStroke extends ScenePaint {
  width: number;
  cap: 'butt' | 'round' | 'square';
  join: 'miter' | 'round' | 'bevel';
}

export interface ScenePath {
  kind: 'path';
  subpaths: SceneSubpath[];
  fill?: ScenePaint;
  stroke?: SceneStroke;
  /** Fill rule: even-odd when true, as the SVG exporter writes. */
  evenOdd: boolean;
  /** The label text for glyph outlines. */
  title?: string;
}

export interface SceneIcon {
  kind: 'icon';
  /** Base64 SVG data. */
  svgData: string;
  /** Centre, in artboard pixels. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Degrees, clockwise on screen. */
  rotation: number;
  opacity: number;
}

/** A label written as editable text (only when the scene is built with `liveText`). */
export interface SceneText {
  kind: 'text';
  label: LiveLabel;
  fill: ScenePaint & { color: SceneColor };
  /** The halo, when the label has one: a round-join stroke of `width` around the glyphs. */
  halo?: SceneStroke;
}

export type SceneDrawable = ScenePath | SceneIcon | SceneText;

/** A named layer. `parent` makes it a sub-layer of the "Icons" or "Labels" layer. */
export interface SceneLayer {
  name: string;
  parent?: 'Icons' | 'Labels';
  drawables: SceneDrawable[];
}

export interface ExportScene {
  width: number;
  height: number;
  /** Bottom to top: "Background" when there is one, the map layers, then the Icons and Labels sub-layers. */
  layers: SceneLayer[];
}

const KAPPA = 0.5522847498307936;

function color(c: CodableColor): SceneColor {
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  return { r: clamp(c.r), g: clamp(c.g), b: clamp(c.b) };
}

const unit = (v: number) => Math.max(0, Math.min(1, v));

function polyline(points: readonly Point[], closed: boolean): SceneSubpath {
  const out: SceneSubpath = points.map((p, i) => ({ op: i === 0 ? 'M' : 'L', x: p.x, y: p.y }) as SceneSegment);
  if (closed) out.push({ op: 'Z' });
  return out;
}

function circle(cx: number, cy: number, r: number): SceneSubpath {
  const k = r * KAPPA;
  return [
    { op: 'M', x: cx + r, y: cy },
    { op: 'C', x1: cx + r, y1: cy + k, x2: cx + k, y2: cy + r, x: cx, y: cy + r },
    { op: 'C', x1: cx - k, y1: cy + r, x2: cx - r, y2: cy + k, x: cx - r, y: cy },
    { op: 'C', x1: cx - r, y1: cy - k, x2: cx - k, y2: cy - r, x: cx, y: cy - r },
    { op: 'C', x1: cx + k, y1: cy - r, x2: cx + r, y2: cy - k, x: cx + r, y: cy },
    { op: 'Z' },
  ];
}

const COMMAND = /([MLQCZ])([^MLQCZ]*)/g;

/**
 * Parses glyph-outline path data (absolute `M L Q C Z`) through a transform
 * into contours. Quadratics become cubics, since PDF and Illustrator have
 * only cubic curves.
 */
export function outlineSubpaths(d: string, matrix: Affine): SceneSubpath[] {
  const result: SceneSubpath[] = [];
  let current: SceneSubpath = [];
  let cx = 0;
  let cy = 0;
  const flush = () => {
    if (current.length > 1) result.push(current);
    current = [];
  };
  const pt = (x: number, y: number) => apply(matrix, { x, y });
  for (const [, command, rest] of d.matchAll(COMMAND)) {
    if (command === 'Z') {
      if (current.length > 0) {
        current.push({ op: 'Z' });
        flush();
      }
      continue;
    }
    const n = rest!
      .split(/[\s,]+/)
      .filter((part) => part !== '')
      .map(Number);
    const per = command === 'C' ? 6 : command === 'Q' ? 4 : 2;
    if (n.length === 0 || n.length % per !== 0 || n.some((v) => !Number.isFinite(v))) {
      throw new Error(`Cannot read path command "${command}${rest}"`);
    }
    for (let i = 0; i < n.length; i += per) {
      if (command === 'M') {
        flush();
        const p = pt(n[i]!, n[i + 1]!);
        current.push({ op: 'M', x: p.x, y: p.y });
        cx = n[i]!;
        cy = n[i + 1]!;
      } else if (command === 'L') {
        const p = pt(n[i]!, n[i + 1]!);
        current.push({ op: 'L', x: p.x, y: p.y });
        cx = n[i]!;
        cy = n[i + 1]!;
      } else if (command === 'Q') {
        const qx = n[i]!;
        const qy = n[i + 1]!;
        const ex = n[i + 2]!;
        const ey = n[i + 3]!;
        const c1 = pt(cx + ((qx - cx) * 2) / 3, cy + ((qy - cy) * 2) / 3);
        const c2 = pt(ex + ((qx - ex) * 2) / 3, ey + ((qy - ey) * 2) / 3);
        const e = pt(ex, ey);
        current.push({ op: 'C', x1: c1.x, y1: c1.y, x2: c2.x, y2: c2.y, x: e.x, y: e.y });
        cx = ex;
        cy = ey;
      } else {
        const c1 = pt(n[i]!, n[i + 1]!);
        const c2 = pt(n[i + 2]!, n[i + 3]!);
        const e = pt(n[i + 4]!, n[i + 5]!);
        current.push({ op: 'C', x1: c1.x, y1: c1.y, x2: c2.x, y2: c2.y, x: e.x, y: e.y });
        cx = n[i + 4]!;
        cy = n[i + 5]!;
      }
    }
  }
  flush();
  return result;
}

/** Builds the drawables for a project. `layout` must be the layout of the same project. */
export function buildExportScene(
  project: ProjectSnapshot,
  layout: MapLabelLayout,
  options: Pick<SvgExportOptions, 'widthMM' | 'heightMM' | 'dpi' | 'view'> & {
    /** Writes labels as `text` drawables measured with this, instead of glyph outlines. */
    liveText?: TextMeasurer;
  },
): ExportScene {
  const { projection, scale } = exportProjection(project, options);
  const { width, height } = projection.viewport;
  const baseZoom = project.baseZoom;
  const toScreenPoint = (world: Point): Point => toScreenWorld(projection, world, baseZoom);
  const geo = (c: readonly number[]): Point => toScreen(projection, c[1]!, c[0]!);

  // ── Geometry ──────────────────────────────────────────────────────────────
  const lineDrawables = (layer: LayerSnapshot): SceneDrawable[] => {
    const out: SceneDrawable[] = [];
    const emit = (features: LayerSnapshot['lineFeatures'], style: RoadStyle) => {
      const paths: SceneSubpath[] = [];
      for (const feature of features) {
        const points = feature.coordinates.map(geo);
        if (points.length < 2) continue;
        paths.push(polyline(points, false));
      }
      const stroke = (c: CodableColor, w: number, opacity: number): ScenePath[] =>
        paths.map((p) => ({
          kind: 'path',
          subpaths: [p],
          evenOdd: false,
          stroke: { color: color(c), opacity, width: w, cap: style.lineCap, join: style.lineJoin },
        }));
      if (style.casingEnabled && style.casingWidth > 0) {
        out.push(...stroke(style.casingColor, style.casingWidth * scale, 1));
      }
      out.push(...stroke(style.color, style.width * scale, unit(style.color.a * style.opacity)));
    };

    if (layer.kind === 'roads') {
      for (const sub of [...layer.roadSubLayers].reverse()) {
        if (!sub.isVisible) continue;
        const types = new Set(sub.roadTypes);
        emit(
          layer.lineFeatures.filter((f) => {
            const highway = Object.hasOwn(f.tags, 'highway') ? f.tags['highway'] : undefined;
            return highway !== undefined && types.has(highway);
          }),
          resolvedLineStyle(layer.roadStyle, sub),
        );
      }
    } else {
      emit(layer.lineFeatures, layer.roadStyle);
    }
    return out;
  };

  const polygonDrawables = (layer: LayerSnapshot): SceneDrawable[] => {
    const style = layer.areaStyle;
    const out: SceneDrawable[] = [];
    for (const feature of layer.polygonFeatures) {
      if (!feature.rings[0] || feature.rings[0].length === 0) continue;
      const subpaths: SceneSubpath[] = [];
      for (const ring of feature.rings) {
        const points = ring.map(geo);
        if (points.length < 3) continue;
        subpaths.push(polyline(points, true));
      }
      if (subpaths.length === 0) continue;
      const path: ScenePath = {
        kind: 'path',
        subpaths,
        evenOdd: true,
        fill: { color: color(style.fillColor), opacity: unit(style.fillColor.a * style.fillOpacity) },
      };
      if (style.strokeEnabled && style.strokeWidth > 0) {
        path.stroke = {
          color: color(style.strokeColor),
          opacity: 1,
          width: style.strokeWidth * scale,
          cap: 'butt',
          join: 'miter',
        };
      }
      out.push(path);
    }
    // Unclosed ways in area layers (rivers, canals) draw as lines, as on screen.
    for (const feature of layer.lineFeatures) {
      const points = feature.coordinates.map(geo);
      if (points.length < 2) continue;
      out.push({
        kind: 'path',
        subpaths: [polyline(points, false)],
        evenOdd: false,
        stroke: {
          color: color(style.fillColor),
          opacity: unit(style.fillColor.a * style.fillOpacity),
          width: Math.max(style.strokeWidth, 2) * scale,
          cap: 'round',
          join: 'round',
        },
      });
    }
    return out;
  };

  const pointDrawables = (layer: LayerSnapshot): SceneDrawable[] => {
    const style = layer.poiStyle;
    const r = (style.size / 2) * scale;
    const out: SceneDrawable[] = [];
    for (const feature of layer.pointFeatures) {
      if (feature.coordinate.length < 2) continue;
      const p = geo(feature.coordinate);
      const subpath =
        style.shape === 'circle'
          ? circle(p.x, p.y, r)
          : style.shape === 'square'
            ? polyline(
                [
                  { x: p.x - r, y: p.y - r },
                  { x: p.x + r, y: p.y - r },
                  { x: p.x + r, y: p.y + r },
                  { x: p.x - r, y: p.y + r },
                ],
                true,
              )
            : polyline(
                [
                  { x: p.x, y: p.y - r },
                  { x: p.x + r, y: p.y },
                  { x: p.x, y: p.y + r },
                  { x: p.x - r, y: p.y },
                ],
                true,
              );
      const path: ScenePath = {
        kind: 'path',
        subpaths: [subpath],
        evenOdd: false,
        fill: { color: color(style.fillColor), opacity: 1 },
      };
      if (style.strokeWidth > 0) {
        path.stroke = {
          color: color(style.strokeColor),
          opacity: 1,
          width: style.strokeWidth * scale,
          cap: 'butt',
          join: 'miter',
        };
      }
      out.push(path);
    }
    return out;
  };

  const iconDrawables = (layer: LayerSnapshot): SceneDrawable[] => {
    const symbol = layer.symbolStyle;
    if (!symbol.enabled || !symbol.isVisible) return [];
    const data =
      symbol.inlineSVGData ?? project.iconLibrary.find((icon) => icon.id === symbol.iconId)?.svgData ?? undefined;
    if (!data) return [];
    const w = symbol.width * scale;
    const h = symbol.height * scale;
    if (!(w > 0) || !(h > 0)) return [];
    const out: SceneDrawable[] = [];
    for (const icon of layout.icons) {
      if (icon.layerId !== layer.id) continue;
      const p = toScreenPoint(icon.point);
      out.push({
        kind: 'icon',
        svgData: data,
        x: p.x,
        y: p.y,
        width: w,
        height: h,
        rotation: symbol.rotation,
        opacity: unit(symbol.opacity),
      });
    }
    return out;
  };

  // ── Labels, as glyph outlines ─────────────────────────────────────────────
  const worldToScreen: Affine = screenTransform(projection, baseZoom);
  const viewRotation = (projection.rotation * Math.PI) / 180;
  const zero: Point = { x: 0, y: 0 };

  const outlined = (geometry: LabelGeometry, text: string): SceneDrawable[] => {
    let run = geometry.forward;
    let prefix: Affine = worldToScreen;
    if (geometry.upright) {
      prefix = multiply(worldToScreen, multiply(translation(geometry.anchor.x, geometry.anchor.y), rotation(viewRotation)));
    } else if (Math.cos(geometry.chord - viewRotation) < 0) {
      run = geometry.reverse ?? geometry.forward;
    }
    const subpaths: SceneSubpath[] = [];
    for (const glyph of run.glyphs) {
      const outline = glyph.font.glyphOutline(glyph.glyphId);
      if (outline === '') continue;
      subpaths.push(...outlineSubpaths(outline, multiply(prefix, glyph.matrix)));
    }
    if (subpaths.length === 0) return [];
    const style: LabelStyle = geometry.style;
    const out: SceneDrawable[] = [];
    // PDF and Illustrator cannot paint a stroke under a fill in one object, so the halo is its own path below the text.
    if (style.bufferEnabled && style.haloWidth > 0) {
      out.push({
        kind: 'path',
        subpaths,
        evenOdd: false,
        title: text,
        stroke: {
          color: color(style.haloColor),
          opacity: unit(style.haloColor.a * style.bufferOpacity),
          width: style.haloWidth * 2 * scale,
          cap: 'round',
          join: 'round',
        },
      });
    }
    out.push({
      kind: 'path',
      subpaths,
      evenOdd: false,
      title: text,
      fill: { color: color(style.color), opacity: unit(style.color.a * style.opacity) },
    });
    return out;
  };

  const liveContext: LiveLabelContext | null = options.liveText
    ? { measurer: options.liveText, scale, toScreenPoint }
    : null;
  const liveText = (live: LiveLabel | null): SceneDrawable[] => {
    if (!live) return [];
    const style = live.style;
    const halo: SceneStroke | undefined =
      style.bufferEnabled && style.haloWidth > 0
        ? {
            color: color(style.haloColor),
            opacity: unit(style.haloColor.a * style.bufferOpacity),
            width: style.haloWidth * 2 * scale,
            cap: 'round',
            join: 'round',
          }
        : undefined;
    return [{ kind: 'text', label: live, fill: { color: color(style.color), opacity: unit(style.color.a * style.opacity) }, halo }];
  };

  const callout = (label: PlacedPointLabel): SceneDrawable[] => {
    const style = label.style;
    if (!style.calloutsEnabled) return [];
    const f = toScreenPoint(label.featurePoint);
    const p = toScreenPoint(label.anchor);
    if (!(Math.hypot(f.x - p.x, f.y - p.y) > style.calloutMinDistance * scale)) return [];
    return [
      {
        kind: 'path',
        subpaths: [polyline([f, p], false)],
        evenOdd: false,
        stroke: { color: color(style.calloutColor), opacity: 1, width: style.calloutWidth * scale, cap: 'butt', join: 'miter' },
      },
    ];
  };

  const labelLayers = (layer: LayerSnapshot): SceneLayer[] => {
    const lines = layout.lineLabels.filter((l) => l.layerId === layer.id);
    const points = layout.pointLabels.filter((l) => l.layerId === layer.id);
    // An index per street keeps repeated labels of one street distinct, as on screen.
    const streetIndex = new Map<string, number>();
    const emitLine = (l: PlacedLineLabel): SceneDrawable[] => {
      const key = `${l.layerId}|${l.featureId}`;
      const index = streetIndex.get(key) ?? 0;
      streetIndex.set(key, index + 1);
      if (liveContext) return liveText(liveLineLabel(l, liveContext));
      return outlined(buildLineLabel(l, index, l.centerDist, zero), l.text);
    };
    const emitPoint = (l: PlacedPointLabel): SceneDrawable[] => [
      ...callout(l),
      ...(liveContext ? liveText(livePointLabel(l, liveContext)) : outlined(buildPointLabel(l, zero), l.text)),
    ];

    const result: SceneLayer[] = [];
    if (layer.kind === 'roads') {
      for (const sub of layer.roadSubLayers) {
        const drawables = lines.filter((l) => l.subId === sub.id).flatMap(emitLine);
        if (drawables.length > 0) result.push({ name: `${layer.name} — ${sub.name}`, parent: 'Labels', drawables });
      }
      return result;
    }
    const drawables = [...lines.flatMap(emitLine), ...points.flatMap(emitPoint)];
    if (drawables.length > 0) result.push({ name: layer.name, parent: 'Labels', drawables });
    return result;
  };

  // ── Assemble: bottom to top, layer 0 is the top row ───────────────────────
  const visible = [...project.layers].reverse().filter((layer) => layer.isVisible);
  const layers: SceneLayer[] = [];
  if (project.artboardBackgroundEnabled && project.artboardBackground) {
    layers.push({
      name: 'Background',
      drawables: [
        {
          kind: 'path',
          subpaths: [
            polyline(
              [
                { x: 0, y: 0 },
                { x: width, y: 0 },
                { x: width, y: height },
                { x: 0, y: height },
              ],
              true,
            ),
          ],
          evenOdd: false,
          fill: { color: color(project.artboardBackground), opacity: 1 },
        },
      ],
    });
  }
  for (const layer of visible) {
    const kind = featureKind(layer.kind);
    layers.push({
      name: layer.name,
      drawables: kind === 'line' ? lineDrawables(layer) : kind === 'polygon' ? polygonDrawables(layer) : pointDrawables(layer),
    });
  }
  for (const layer of visible) {
    const drawables = iconDrawables(layer);
    if (drawables.length > 0) layers.push({ name: layer.name, parent: 'Icons', drawables });
  }
  for (const layer of visible) layers.push(...labelLayers(layer));
  return { width, height, layers };
}

/** Every path drawable in paint order, across layers. */
export function scenePaths(scene: ExportScene): ScenePath[] {
  return scene.layers.flatMap((layer) => layer.drawables.filter((d): d is ScenePath => d.kind === 'path'));
}
