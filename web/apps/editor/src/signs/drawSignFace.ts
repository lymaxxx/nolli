import {
  buildLineLabel,
  buildPointLabel,
  compileScene,
  computeLabelLayout,
  signFrame,
  signPreviewFrame,
  signProjection,
  TextMeasurer,
  type LabelGeometry,
  type LayerSnapshot,
  type ProjectSnapshot,
  type Scene,
  type SignOutput,
  type SignSide,
} from '@nolli/core';
import type { FontEntry } from '../fontStore';
import { drawLabels } from '../map/drawLabels';
import { drawScene } from '../map/drawScene';
import { surfaceMetrics } from '../map/surface';
import { registryFor } from '../map/SamplePreview';
import { faceSizePx, pngTooLarge, signLayers } from './signFaces';

/*
 * Draws one sign face onto a canvas: white, the project's vector layers and
 * placed names as glyph outlines, framed heads-up for the face. The preview and
 * the PNG export share this, so what is shown is what is written.
 */

interface Prepared {
  scene: Scene;
  labels: LabelGeometry[];
}

interface Cache {
  layers: readonly LayerSnapshot[];
  baseZoom: number;
  fonts: readonly FontEntry[];
  measurer: Promise<TextMeasurer>;
  entries: Map<string, Prepared>;
}

let cache: Cache | null = null;

/** Scene and label geometry depend only on the layers, the fonts and the sign's two multipliers; they are kept until those change. */
async function prepare(
  project: Pick<ProjectSnapshot, 'layers' | 'baseZoom'>,
  fonts: readonly FontEntry[],
  sign: Pick<SignOutput, 'labelScale' | 'iconScale'>,
): Promise<Prepared> {
  if (!cache || cache.layers !== project.layers || cache.baseZoom !== project.baseZoom || cache.fonts !== fonts) {
    cache = {
      layers: project.layers,
      baseZoom: project.baseZoom,
      fonts,
      measurer: registryFor(fonts).then((registry) => new TextMeasurer(registry)),
      entries: new Map(),
    };
  }
  const own = cache;
  const key = `${sign.labelScale}|${sign.iconScale}`;
  const hit = own.entries.get(key);
  if (hit) return hit;
  const measurer = await own.measurer;
  const layers = signLayers(project.layers, sign.iconScale);
  const scene = compileScene(layers, project.baseZoom);
  const layout = computeLabelLayout(layers, project.baseZoom, sign.labelScale, measurer);
  const labels: LabelGeometry[] = [];
  const seen = new Map<string, number>();
  for (const placed of layout.lineLabels) {
    const id = `${placed.layerId}|${placed.featureId}`;
    const index = seen.get(id) ?? 0;
    seen.set(id, index + 1);
    labels.push(buildLineLabel(placed, index, placed.centerDist, scene.origin));
  }
  for (const placed of layout.pointLabels) labels.push(buildPointLabel(placed, scene.origin));
  const prepared = { scene, labels };
  own.entries.set(key, prepared);
  return prepared;
}

type FaceSign = Pick<
  SignOutput,
  | 'lat'
  | 'lon'
  | 'rotation'
  | 'backRotation'
  | 'widthMM'
  | 'heightMM'
  | 'dpi'
  | 'labelScale'
  | 'iconScale'
  | 'centerOffsetLat'
  | 'centerOffsetLon'
>;
type FaceProject = Pick<ProjectSnapshot, 'layers' | 'baseZoom' | 'signArtworkScale'>;

/**
 * Draws a face for the screen: `cssWidth` CSS pixels wide, the height following
 * the sign's shape, at `dpr` device pixels per CSS pixel. Resolves to false if
 * `isCurrent` turned false before drawing (a newer draw replaced this one).
 */
export async function drawSignPreview(
  canvas: HTMLCanvasElement,
  project: FaceProject,
  fonts: readonly FontEntry[],
  sign: FaceSign,
  side: SignSide,
  cssWidth: number,
  dpr: number,
  isCurrent: () => boolean,
): Promise<boolean> {
  const prepared = await prepare(project, fonts, sign);
  if (!isCurrent()) return false;
  const frame = signPreviewFrame(project, sign, side, cssWidth);
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  canvas.width = Math.round(frame.widthPx * dpr);
  canvas.height = Math.round(frame.heightPx * dpr);
  paint(ctx, prepared, signProjection(frame), frame.widthPx, frame.heightPx, dpr, canvas.width, canvas.height);
  return true;
}

/** Draws a face at the sign's own dpi and returns it as a PNG. Throws a readable error if the browser cannot make a canvas that big. */
export async function renderSignPng(
  project: FaceProject,
  fonts: readonly FontEntry[],
  sign: FaceSign,
  side: SignSide,
): Promise<Blob> {
  if (pngTooLarge(sign)) {
    const { width, height } = faceSizePx(sign);
    throw new Error(
      `A ${width.toLocaleString('en-US')} × ${height.toLocaleString('en-US')} px PNG is too large for the browser. Lower the sign's dpi or use PDF or SVG.`,
    );
  }
  const prepared = await prepare(project, fonts, sign);
  const frame = signFrame(project, sign, side, sign.dpi);
  const { width, height } = faceSizePx(sign);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('The browser could not make a canvas for the PNG.');
  // The frame's own size is fractional; the canvas is whole pixels. Scale so the extent still fits exactly.
  paint(ctx, prepared, signProjection(frame), frame.widthPx, frame.heightPx, 1, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  canvas.width = 0;
  canvas.height = 0;
  if (!blob) throw new Error('The browser could not encode the PNG.');
  return blob;
}

function paint(
  ctx: CanvasRenderingContext2D,
  prepared: Prepared,
  projection: ReturnType<typeof signProjection>,
  cssWidth: number,
  cssHeight: number,
  dpr: number,
  pixelWidth: number,
  pixelHeight: number,
): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, pixelWidth, pixelHeight);
  // Device pixels per frame pixel, which differs slightly from `dpr` once the canvas is rounded to whole pixels.
  const scale = pixelWidth / cssWidth;
  const metrics = surfaceMetrics({ width: cssWidth, height: cssHeight }, scale || dpr, 0);
  drawScene(ctx, prepared.scene, projection, metrics);
  drawLabels(ctx, prepared.labels, prepared.scene, projection, metrics);
}
