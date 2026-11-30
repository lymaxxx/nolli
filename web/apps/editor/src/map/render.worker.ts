import {
  buildLineLabel,
  buildPointLabel,
  compileScene,
  computeLabelLayout,
  exportSVG,
  FontRegistry,
  labelPlacementKey,
  layerLabelFit,
  LoadedFont,
  OSM_STANDARD,
  projectionOf,
  TextMeasurer,
  toScreen,
  type BoundingBox,
  type CameraPose,
  type LabelGeometry,
  type LabelRun,
  type LabelStyle,
  type LayerLabelFit,
  type LayerSnapshot,
  type RasterXYZSource,
  type Scene,
} from '@nolli/core';
import { drawLabels } from './drawLabels';
import { drawScene } from './drawScene';
import { loadFallbackFonts } from './fonts';
import { drawTiles } from './drawTiles';
import type { MainMessage, WorkerMessage } from './messages';
import { applyBaseTransform, surfaceMetrics } from './surface';
import { TileLoader } from './tileStore';

interface WorkerScope {
  postMessage(message: WorkerMessage, transfer?: Transferable[]): void;
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<MainMessage>) => void,
  ): void;
}

const scope = self as unknown as WorkerScope;

let canvas: OffscreenCanvas | null = null;
let ctx: OffscreenCanvasRenderingContext2D | null = null;
let scene: Scene | null = null;
let labels: LabelGeometry[] = [];
let labelFits: Record<string, LayerLabelFit> = {};
let lastPlacementKey: string | null = null;
/** The scene origin the current label geometry is relative to; if it changes, the geometry must be rebuilt. */
let labelsOrigin: { x: number; y: number } | null = null;
let labelMs = 0;
let labelToken = 0;
let camera: CameraPose | null = null;
let viewport = { width: 0, height: 0 };
let dpr = 1;
let source: RasterXYZSource = OSM_STANDARD;
let showTiles = true;
let tileOpacity = 1;
let background: string | null = null;
let areaOutline: BoundingBox | null = null;
let redrawTimer: ReturnType<typeof setTimeout> | null = null;

const loader = new TileLoader(source, () => scheduleRedraw());

/** The project's area as a dashed red outline, which is how the macOS app shows it. */
function drawAreaOutline(
  context: OffscreenCanvasRenderingContext2D,
  area: BoundingBox,
  projection: ReturnType<typeof projectionOf>,
  metrics: ReturnType<typeof surfaceMetrics>,
): void {
  const corners = [
    toScreen(projection, area.maxLat, area.minLon),
    toScreen(projection, area.maxLat, area.maxLon),
    toScreen(projection, area.minLat, area.maxLon),
    toScreen(projection, area.minLat, area.minLon),
  ];
  context.save();
  applyBaseTransform(context, metrics);
  context.beginPath();
  corners.forEach((corner, i) => (i === 0 ? context.moveTo(corner.x, corner.y) : context.lineTo(corner.x, corner.y)));
  context.closePath();
  context.strokeStyle = '#d93a3a';
  context.lineWidth = 2;
  context.setLineDash([8, 6]);
  context.stroke();
  context.restore();
}

function drawNow(epoch: number | null): void {
  if (!ctx || !canvas || !camera || viewport.width <= 0 || viewport.height <= 0) return;

  const started = performance.now();
  const projection = projectionOf(camera, viewport);
  const metrics = surfaceMetrics(viewport, dpr);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#ededed';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const tiles =
    showTiles && tileOpacity > 0
      ? drawTiles(ctx, projection, source, loader, metrics, tileOpacity)
      : { tileCount: 0, missingTiles: 0 };
  if (background) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  if (scene) {
    drawScene(ctx, scene, projection, metrics);
    drawLabels(ctx, labels, scene, projection, metrics);
  }
  if (areaOutline) drawAreaOutline(ctx, areaOutline, projection, metrics);

  // The page paints this bitmap and moves its CSS transform in one task, so
  // pixels and transform always belong to the same camera.
  const bitmap = canvas.transferToImageBitmap();
  scope.postMessage({
    type: 'drawn',
    bitmap,
    camera,
    epoch,
    renderMs: performance.now() - started,
    featureCount: scene?.featureCount ?? 0,
    labelCount: labels.length,
    labelMs,
    tileCount: tiles.tileCount,
    missingTiles: tiles.missingTiles,
    labelFits,
  }, [bitmap]);
}

let fallbackFonts: ReturnType<typeof loadFallbackFonts> | null = null;
let fontFiles: { family: string; style: string; data: ArrayBuffer }[] = [];
let layers: LayerSnapshot[] = [];
let layersBaseZoom = 15;

function labelStyleFor(label: LabelGeometry, byLayer: Map<string, LayerSnapshot>): LabelStyle | null {
  const layer = byLayer.get(label.layerId);
  if (!layer) return null;
  return label.subId
    ? (layer.roadSubLayers.find((sub) => sub.id === label.subId)?.labelStyle ?? layer.labelStyle)
    : layer.labelStyle;
}

/** `label` with its glyphs scaled by `k` about its anchor, standing in for a fresh layout. */
function scaledLabel(label: LabelGeometry, style: LabelStyle, k: number): LabelGeometry {
  const { x: ax, y: ay } = label.anchor;
  const scaleRun = (run: LabelRun, about: boolean): LabelRun => ({
    glyphs: run.glyphs.map((glyph) => {
      const m = glyph.matrix;
      // Upright runs are drawn relative to the anchor, so scaling about the origin is scaling about the anchor.
      const ox = about ? 0 : ax;
      const oy = about ? 0 : ay;
      return {
        ...glyph,
        matrix: {
          a: m.a * k,
          b: m.b * k,
          c: m.c * k,
          d: m.d * k,
          e: (m.e - ox) * k + ox,
          f: (m.f - oy) * k + oy,
        },
      };
    }),
  });
  const b = label.bounds;
  return {
    ...label,
    style,
    forward: scaleRun(label.forward, label.upright),
    reverse: label.reverse ? scaleRun(label.reverse, label.upright) : undefined,
    bounds: {
      x: ax + (b.x - ax) * k,
      y: ay + (b.y - ay) * k,
      width: b.width * k,
      height: b.height * k,
    },
  };
}

/**
 * Applies the layers' current label styles to the labels already placed, so a
 * style change shows on the next frame. Paint fields are copied over, and a
 * new font size scales the existing glyphs about their anchors. That is only
 * an approximation of a fresh layout (spacing along a curve does not change),
 * and the asynchronous layout replaces it as soon as it finishes.
 */
function restyleLabels(): void {
  const byLayer = new Map<string, LayerSnapshot>();
  for (const layer of layers) byLayer.set(layer.id, layer);
  labels = labels.map((label) => {
    const style = labelStyleFor(label, byLayer);
    if (!style) return label;
    const k = label.style.fontSize > 0 ? style.fontSize / label.style.fontSize : 1;
    return k === 1 || !Number.isFinite(k) || k <= 0 ? { ...label, style } : scaledLabel(label, style, k);
  });
}

/** The registry for the project's font files, with the built-in fonts behind it. */
async function currentRegistry(): Promise<FontRegistry> {
  fallbackFonts ??= loadFallbackFonts();
  const registry = new FontRegistry(await fallbackFonts);
  for (const file of fontFiles) {
    try {
      registry.add(file.family, file.style, new LoadedFont(file.data));
    } catch {
      // A file that is not a usable font is ignored; the family falls back.
    }
  }
  return registry;
}

/**
 * The registry once it has been built, so a style change can lay labels out
 * inside the draw that shows it. Dropped whenever the font files change.
 */
let readyRegistry: FontRegistry | null = null;

/** Label layout that takes less than this runs inside the draw that shows a style change. */
const SYNC_LABEL_BUDGET_MS = 30;

function primeRegistry(): Promise<FontRegistry> {
  if (readyRegistry) return Promise.resolve(readyRegistry);
  return currentRegistry().then((registry) => {
    readyRegistry = registry;
    return registry;
  });
}

/** Places labels for the current layers and turns them into glyph geometry. */
function layoutLabels(registry: FontRegistry, sceneOrigin: { x: number; y: number }) {
  const started = performance.now();
  const layout = computeLabelLayout(layers, layersBaseZoom, 1, new TextMeasurer(registry));
  const built: LabelGeometry[] = [];
  const seen = new Map<string, number>();
  for (const placed of layout.lineLabels) {
    const streetKey = `${placed.layerId}|${placed.featureId}`;
    const index = seen.get(streetKey) ?? 0;
    seen.set(streetKey, index + 1);
    built.push(buildLineLabel(placed, index, placed.centerDist, sceneOrigin));
  }
  for (const placed of layout.pointLabels) built.push(buildPointLabel(placed, sceneOrigin));
  const fits: Record<string, LayerLabelFit> = {};
  for (const layer of layers) fits[layer.id] = layerLabelFit(layer, layout);
  return { built, fits, ms: performance.now() - started };
}

function adoptLabels(
  result: ReturnType<typeof layoutLabels>,
  placementKey: string,
  sceneOrigin: { x: number; y: number },
): void {
  labels = result.built;
  labelFits = result.fits;
  lastPlacementKey = placementKey;
  labelsOrigin = { x: sceneOrigin.x, y: sceneOrigin.y };
  labelMs = result.ms;
}

/**
 * Places labels for the current project in the background, for when the font
 * registry is not ready yet or the fonts changed.
 */
async function buildLabels(token: number, placementKey: string): Promise<void> {
  try {
    const registry = await primeRegistry();
    if (token !== labelToken || !scene) return;
    const sceneOrigin = scene.origin;
    const result = layoutLabels(registry, sceneOrigin);
    if (token !== labelToken) return;
    adoptLabels(result, placementKey, sceneOrigin);
    drawNow(null);
  } catch (error) {
    if (token !== labelToken) return;
    scope.postMessage({
      type: 'error',
      message: `Labels could not be placed: ${error instanceof Error ? error.message : String(error)}`,
    });
  }
}

/** Tile arrivals redraw at most once a frame; they never queue up. */
function scheduleRedraw(): void {
  if (redrawTimer !== null) return;
  redrawTimer = setTimeout(() => {
    redrawTimer = null;
    drawNow(null);
  }, 16);
}

scope.addEventListener('message', (event) => {
  const message = event.data;
  switch (message.type) {
    case 'surface': {
      viewport = { width: message.width, height: message.height };
      dpr = message.dpr;
      const metrics = surfaceMetrics(viewport, dpr);
      const width = Math.max(1, Math.round(metrics.cssWidth * dpr));
      const height = Math.max(1, Math.round(metrics.cssHeight * dpr));
      if (!canvas || !ctx) {
        // The worker owns its canvas; frames leave it as ImageBitmaps.
        canvas = new OffscreenCanvas(width, height);
        ctx = canvas.getContext('2d');
        if (!ctx) {
          scope.postMessage({ type: 'error', message: 'The map canvas could not be created.' });
          break;
        }
      } else if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      drawNow(null);
      break;
    }
    case 'project': {
      try {
        scene = compileScene(message.layers, message.baseZoom);
        layers = message.layers;
        layersBaseZoom = message.baseZoom;
        const nextPlacementKey = labelPlacementKey(layers, layersBaseZoom, 1);
        // Label geometry is relative to the scene origin, so reuse it only if the origin is unchanged.
        const sameOrigin =
          labelsOrigin !== null && labelsOrigin.x === scene.origin.x && labelsOrigin.y === scene.origin.y;
        if (nextPlacementKey === lastPlacementKey && sameOrigin) {
          restyleLabels();
          drawNow(null);
        } else {
          labelToken += 1;
          if (readyRegistry && labelMs < SYNC_LABEL_BUDGET_MS) {
            // Placement is cheap enough to run inside this draw, so label
            // changes land on the same frame as every other style change.
            adoptLabels(layoutLabels(readyRegistry, scene.origin), nextPlacementKey, scene.origin);
            drawNow(null);
          } else {
            // Too slow to wait for: show the existing labels restyled now and
            // swap in the real layout when it is done.
            if (sameOrigin) restyleLabels();
            drawNow(null);
            void buildLabels(labelToken, nextPlacementKey);
          }
        }
      } catch (error) {
        scene = null;
        scope.postMessage({
          type: 'error',
          message: error instanceof Error ? error.message : String(error),
        });
      }
      break;
    }
    case 'view': {
      showTiles = message.showTiles;
      tileOpacity = message.tileOpacity;
      background = message.background;
      areaOutline = message.area;
      source = message.source;
      loader.setSource(source);
      scheduleRedraw();
      break;
    }
    case 'fonts': {
      fontFiles = message.fonts;
      readyRegistry = null;
      lastPlacementKey = null;
      if (scene) {
        // Keep the old labels on screen until the new ones are ready.
        labelToken += 1;
        void buildLabels(labelToken, labelPlacementKey(layers, layersBaseZoom, 1));
      }
      break;
    }
    case 'exportSvg': {
      const { id, project: exported, options } = message;
      void (async () => {
        try {
          const registry = await currentRegistry();
          const measurer = new TextMeasurer(registry);
          const layout = computeLabelLayout(exported.layers, exported.baseZoom, 1, measurer);
          scope.postMessage({ type: 'svg', id, svg: exportSVG(exported, layout, measurer, options) });
        } catch (error) {
          scope.postMessage({
            type: 'exportError',
            id,
            message: error instanceof Error ? error.message : String(error),
          });
        }
      })();
      break;
    }
    case 'clear': {
      layers = [];
      labelToken += 1;
      labels = [];
      labelFits = {};
      lastPlacementKey = null;
      labelsOrigin = null;
      scene = null;
      camera = null;
      drawNow(null);
      break;
    }
    case 'draw': {
      camera = message.camera;
      drawNow(message.epoch);
      break;
    }
  }
});

// Tell the page the listener above exists; see `WorkerMessage`.
scope.postMessage({ type: 'ready' });
