import type { ProjectSnapshot, SignOutput } from '../model/project';
import { fromScreen, projectionOf, type CameraPose, type Projection } from '../projection/projection';

/*
 * How a sign frames the map. Ported from `SignArtworkView` and `SignExporter`
 * in the macOS app.
 *
 * A sign shows a fixed geographic extent whatever size it is drawn at: the face
 * is `widthMM` wide, and one inch of it shows 96 base-zoom artwork pixels
 * (`SIGN_DESIGN_PPI`), times the project's `signArtworkScale`. Print dpi only
 * raises the pixel count of an export, never the extent.
 *
 * Rotation is the camera's heading-up rotation, the same convention as the
 * editor camera and the Mac `MapProjection`: the compass heading (degrees
 * clockwise from north) that points up on the face. A sign facing east
 * (rotation 90) draws east at the top.
 */

/** Base-zoom artwork pixels per physical inch of sign, at artwork scale 1. */
export const SIGN_DESIGN_PPI = 96;

export type SignSide = 'front' | 'back';

export interface SignFrame extends CameraPose {
  /** Size of the face in output pixels. */
  widthPx: number;
  heightPx: number;
  /** The sign's extra label font-size multiplier (the label layout must be computed with it). */
  labelScale: number;
  /** The sign's extra icon size multiplier. */
  iconScale: number;
}

export type FrameSign = Pick<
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
export type FrameProject = Pick<ProjectSnapshot, 'baseZoom' | 'signArtworkScale'>;

/** Heading shown at the top of the given face. */
export function signRotation(sign: Pick<SignOutput, 'rotation' | 'backRotation'>, side: SignSide): number {
  return side === 'back' ? sign.backRotation : sign.rotation;
}

function artworkScale(project: FrameProject): number {
  return project.signArtworkScale > 0 ? project.signArtworkScale : 1;
}

/** The frame for a face drawn `widthPx` wide, with the height following the sign's aspect ratio. */
function frameAtWidth(project: FrameProject, sign: FrameSign, side: SignSide, widthPx: number): SignFrame {
  const nativeWidthPx = (sign.widthMM / 25.4) * SIGN_DESIGN_PPI;
  const displayScale = nativeWidthPx > 0 ? widthPx / nativeWidthPx : 1;
  const heightPx = sign.widthMM > 0 ? (widthPx * sign.heightMM) / sign.widthMM : widthPx;
  return {
    centerLat: sign.lat + sign.centerOffsetLat,
    centerLon: sign.lon + sign.centerOffsetLon,
    zoom: project.baseZoom + Math.log2(artworkScale(project) * displayScale),
    rotation: signRotation(sign, side),
    widthPx,
    heightPx,
    labelScale: sign.labelScale,
    iconScale: sign.iconScale,
  };
}

/** The frame for an export at `dpi` (the sign's own dpi by default): `widthMM / 25.4 * dpi` pixels wide. */
export function signFrame(
  project: FrameProject,
  sign: FrameSign,
  side: SignSide,
  dpi: number = sign.dpi,
): SignFrame {
  return frameAtWidth(project, sign, side, (sign.widthMM / 25.4) * dpi);
}

/** The frame for a preview `previewWidthPx` wide. It covers the same extent as `signFrame` at any size. */
export function signPreviewFrame(
  project: FrameProject,
  sign: FrameSign,
  side: SignSide,
  previewWidthPx: number,
): SignFrame {
  return frameAtWidth(project, sign, side, previewWidthPx);
}

/** The frame as a projection onto its own pixel rectangle. */
export function signProjection(frame: SignFrame): Projection {
  return projectionOf(frame, { width: frame.widthPx, height: frame.heightPx });
}

/**
 * The four corners of the face on the map, clockwise from its top-left as seen
 * on the face. For a rotated sign the quadrilateral is rotated on the map.
 */
export function signGeoBounds(
  project: FrameProject,
  sign: FrameSign,
  side: SignSide,
): Array<{ lat: number; lon: number }> {
  const frame = signFrame(project, sign, side);
  const projection = signProjection(frame);
  const { widthPx: w, heightPx: h } = frame;
  return [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ].map(([x, y]) => fromScreen(projection, x!, y!));
}

/**
 * The new view-centre offset (degrees from the sign's lat/lon, shared by both
 * faces) after dragging the content of a preview `previewWidthPx` wide by
 * `dxPx`, `dyPx` screen pixels, so the map follows the pointer. Pass the
 * sign as it was when the drag began, not as it is now.
 */
export function offsetFromDrag(
  project: FrameProject,
  sign: FrameSign,
  side: SignSide,
  dxPx: number,
  dyPx: number,
  previewWidthPx: number,
): { centerOffsetLat: number; centerOffsetLon: number } {
  const frame = signPreviewFrame(project, sign, side, previewWidthPx);
  const projection = signProjection(frame);
  const moved = fromScreen(projection, frame.widthPx / 2 - dxPx, frame.heightPx / 2 - dyPx);
  return { centerOffsetLat: moved.lat - sign.lat, centerOffsetLon: moved.lon - sign.lon };
}
