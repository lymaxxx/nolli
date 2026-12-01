import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildLineLabel,
  buildPointLabel,
  compileScene,
  computeLabelLayout,
  cssColor,
  FontRegistry,
  latLonAt,
  LoadedFont,
  projectionOf,
  TextMeasurer,
  worldPoint,
  type LabelGeometry,
  type LayerKind,
  type LayerSnapshot,
  type ProjectSnapshot,
} from '@nolli/core';
import type { FontEntry } from '../fontStore';
import { Icon } from '../style/Icon';
import { drawLabels } from './drawLabels';
import { drawScene } from './drawScene';
import { loadFallbackFonts } from './fonts';
import { surfaceMetrics } from './surface';

export const PREVIEW_WIDTH = 260;
export const PREVIEW_HEIGHT = 180;

const POINT_KINDS: ReadonlySet<LayerKind> = new Set([
  'landmarks',
  'transport',
  'dining',
  'accommodation',
  'healthcare',
  'shopping',
  'education',
]);

/** Where the sample sits. Only the artwork-pixel offsets below matter. */
const CENTER = { lat: 54.66, lon: -2.75 };

/** Preferred road classes for the sample street, first one a sub-layer carries wins. */
const ROAD_PREFERENCE = ['residential', 'tertiary', 'secondary', 'primary', 'unclassified', 'living_street'];

/** A [lon, lat] coordinate for an offset in artwork pixels from the sample centre, at `zoom`. */
function coordinateAt(zoom: number, dx: number, dy: number): number[] {
  const centre = worldPoint(CENTER.lat, CENTER.lon, zoom);
  const { lat, lon } = latLonAt({ x: centre.x + dx, y: centre.y + dy }, zoom);
  return [lon, lat];
}

function emptyLike(layer: LayerSnapshot): LayerSnapshot {
  return {
    ...layer,
    lineFeatures: [],
    polygonFeatures: [],
    pointFeatures: [],
    labelOffsets: new Map(),
    labelAlongOffsets: new Map(),
    labelPins: new Map(),
    symbolOffsets: new Map(),
    originalLineGeometry: new Map(),
    originalPolygonGeometry: new Map(),
    originalPointGeometry: new Map(),
  };
}

function roadClassFor(layer: LayerSnapshot): string {
  const available = new Set(layer.roadSubLayers.filter((sub) => sub.isVisible).flatMap((sub) => sub.roadTypes));
  return ROAD_PREFERENCE.find((type) => available.has(type)) ?? [...available][0] ?? 'residential';
}

/**
 * The built-in sample: one building, one named street, one point with its name,
 * each carried by the project's own layer of that kind so it takes that layer's
 * styles. Layers the project lacks are simply left out. Project order is kept
 * because it is the label priority.
 */
export function buildSampleLayers(project: ProjectSnapshot): LayerSnapshot[] {
  const zoom = project.baseZoom;
  const at = (dx: number, dy: number) => coordinateAt(zoom, dx, dy);
  const out: LayerSnapshot[] = [];
  let usedPoint = false;
  for (const layer of project.layers) {
    if (layer.kind === 'background') {
      out.push(emptyLike(layer));
    } else if (layer.kind === 'buildings') {
      const sample = emptyLike(layer);
      sample.polygonFeatures = [
        { id: 1, tags: { building: 'yes' }, rings: [[at(18, -78), at(96, -78), at(96, -22), at(18, -22), at(18, -78)]] },
      ];
      out.push(sample);
    } else if (layer.kind === 'roads') {
      const sample = emptyLike(layer);
      sample.lineFeatures = [
        {
          id: 2,
          tags: { highway: roadClassFor(layer), name: 'High Street' },
          coordinates: [at(-130, 46), at(-40, 40), at(50, 48), at(130, 42)],
        },
      ];
      out.push(sample);
    } else if (POINT_KINDS.has(layer.kind) && !usedPoint) {
      usedPoint = true;
      const sample = emptyLike(layer);
      sample.pointFeatures = [{ id: 3, tags: { name: 'Museum' }, coordinate: at(-78, -44) }];
      out.push(sample);
    }
  }
  return out;
}

let fallback: ReturnType<typeof loadFallbackFonts> | null = null;

export async function registryFor(fonts: readonly FontEntry[]): Promise<FontRegistry> {
  fallback ??= loadFallbackFonts();
  const registry = new FontRegistry(await fallback);
  for (const file of fonts) {
    try {
      registry.add(file.family, file.style, new LoadedFont(file.data));
    } catch {
      // Not a usable font file: the family falls back, as on the map.
    }
  }
  return registry;
}

/**
 * Draws the sample onto `canvas` the way the map draws it at `viewZoom`: line
 * widths, text and the marker are 1:1 at base zoom and scale by 2^(view - base)
 * from there, so changing the base zoom or the view changes the sample. Glyph
 * outlines only.
 */
export async function drawSample(
  canvas: HTMLCanvasElement,
  project: ProjectSnapshot,
  fonts: readonly FontEntry[],
  viewZoom: number,
  isCurrent: () => boolean,
): Promise<void> {
  const registry = await registryFor(fonts);
  if (!isCurrent()) return;
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const layers = buildSampleLayers(project);
  const zoom = project.baseZoom;
  const scene = compileScene(layers, zoom);
  const layout = computeLabelLayout(layers, zoom, 1, new TextMeasurer(registry));
  const labels: LabelGeometry[] = [];
  const seen = new Map<string, number>();
  for (const placed of layout.lineLabels) {
    const key = `${placed.layerId}|${placed.featureId}`;
    const index = seen.get(key) ?? 0;
    seen.set(key, index + 1);
    labels.push(buildLineLabel(placed, index, placed.centerDist, scene.origin));
  }
  for (const placed of layout.pointLabels) labels.push(buildPointLabel(placed, scene.origin));

  canvas.width = Math.round(PREVIEW_WIDTH * dpr);
  canvas.height = Math.round(PREVIEW_HEIGHT * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const background = layers.find((layer) => layer.kind === 'background' && layer.isVisible);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = background
    ? cssColor(background.areaStyle.fillColor, background.areaStyle.fillOpacity)
    : '#f4f3ef';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const viewport = { width: PREVIEW_WIDTH, height: PREVIEW_HEIGHT };
  // No overscan: the camera is unrotated and centred on the sample.
  const metrics = surfaceMetrics(viewport, dpr, 0);
  const projection = projectionOf(
    { centerLat: CENTER.lat, centerLon: CENTER.lon, zoom: viewZoom, rotation: 0 },
    viewport,
  );
  drawScene(ctx, scene, projection, metrics);
  drawLabels(ctx, labels, scene, projection, metrics);
}

export function SamplePreview({
  project,
  fonts,
  viewZoom,
  onClose,
}: {
  project: ProjectSnapshot;
  fonts: readonly FontEntry[];
  /** The map's current zoom; the sample is drawn at the scale the map shows. */
  viewZoom: number;
  onClose: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState<string>();
  const layers = project.layers;
  const baseZoom = project.baseZoom;
  const zoomForDrawing = Math.round(viewZoom * 100) / 100;
  const scale = 2 ** (zoomForDrawing - baseZoom);
  // Only what the sample reads: a change to anything else does not redraw it.
  const source = useMemo(() => ({ layers, baseZoom }) as ProjectSnapshot, [layers, baseZoom]);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let current = true;
    drawSample(canvas, source, fonts, zoomForDrawing, () => current).then(
      () => current && setError(undefined),
      (cause: unknown) => {
        if (current) setError(cause instanceof Error ? cause.message : String(cause));
      },
    );
    return () => {
      current = false;
    };
  }, [source, fonts, zoomForDrawing]);

  return (
    <section className="sample-preview" role="region" aria-label="1:1 style preview">
      <header className="sample-preview-head">
        <span>
          1:1 preview · zoom {baseZoom.toFixed(1)}{Math.abs(scale - 1) < 0.005 ? '' : ` · shown ${scale.toFixed(1)}× larger`}
        </span>
        <button
          ref={closeRef}
          type="button"
          className="toolbar-icon-btn"
          aria-label="Close preview"
          title="Close (Esc)"
          onClick={onClose}
        >
          <Icon name="x" size={12} />
        </button>
      </header>
      <canvas
        ref={canvasRef}
        className="sample-preview-canvas"
        style={{ width: PREVIEW_WIDTH, height: PREVIEW_HEIGHT }}
        role="img"
        aria-label="Sample building, street and point drawn at the map's current scale"
      />
      {error && <p className="sample-preview-error" role="alert">{error}</p>}
    </section>
  );
}
