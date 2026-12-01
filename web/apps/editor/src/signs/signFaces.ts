import {
  expandSignFileName,
  uniqueFileNames,
  type LayerSnapshot,
  type SignOutput,
  type SignSide,
} from '@nolli/core';

/*
 * The pure parts of signs export: which faces exist, which are ticked, and what
 * the files are called. No DOM, so the worker and the tests can use it.
 */

export type SignFormat = 'pdf' | 'svg' | 'png' | 'jsx';
export type PdfMode = 'combined' | 'per-face';

export interface Face {
  sign: SignOutput;
  side: SignSide;
}

/** The sides a sign has: both when it is double-sided, else the front. */
export function sidesOf(sign: Pick<SignOutput, 'isDoubleSided'>): SignSide[] {
  return sign.isDoubleSided ? ['front', 'back'] : ['front'];
}

export function faceKey(signId: string, side: SignSide): string {
  return `${signId}:${side}`;
}

/** Every face of the given signs, in sign order, front before back. */
export function allFaces(signs: readonly SignOutput[]): Face[] {
  return signs.flatMap((sign) => sidesOf(sign).map((side) => ({ sign, side })));
}

/** The ticked faces, in sign order. Keys of faces that no longer exist are ignored. */
export function selectedFaces(signs: readonly SignOutput[], selection: ReadonlySet<string>): Face[] {
  return allFaces(signs).filter((face) => selection.has(faceKey(face.sign.id, face.side)));
}

/** The starting selection: every face of the named signs, or of all signs if none are named. */
export function initialSelection(signs: readonly SignOutput[], signIds?: readonly string[]): Set<string> {
  const wanted = signIds && signIds.length > 0 ? new Set(signIds) : null;
  const chosen = signs.filter((sign) => !wanted || wanted.has(sign.id));
  // Named signs that are all gone: fall back to everything rather than an empty list.
  return new Set(allFaces(chosen.length > 0 ? chosen : signs).map((face) => faceKey(face.sign.id, face.side)));
}

export type CheckState = 'all' | 'some' | 'none';

function stateOf(keys: readonly string[], selection: ReadonlySet<string>): CheckState {
  const count = keys.filter((key) => selection.has(key)).length;
  return count === 0 ? 'none' : count === keys.length ? 'all' : 'some';
}

export function signState(sign: SignOutput, selection: ReadonlySet<string>): CheckState {
  return stateOf(sidesOf(sign).map((side) => faceKey(sign.id, side)), selection);
}

export function groupState(signs: readonly SignOutput[], selection: ReadonlySet<string>): CheckState {
  return stateOf(allFaces(signs).map((face) => faceKey(face.sign.id, face.side)), selection);
}

export function toggleFace(selection: ReadonlySet<string>, signId: string, side: SignSide): Set<string> {
  const next = new Set(selection);
  const key = faceKey(signId, side);
  if (!next.delete(key)) next.add(key);
  return next;
}

/** A sign's checkbox: ticks every face unless they are all ticked already. */
export function toggleSign(selection: ReadonlySet<string>, sign: SignOutput): Set<string> {
  const next = new Set(selection);
  const keys = sidesOf(sign).map((side) => faceKey(sign.id, side));
  if (keys.every((key) => next.has(key))) keys.forEach((key) => next.delete(key));
  else keys.forEach((key) => next.add(key));
  return next;
}

/** The "Select all" checkbox, over the signs that are listed (a type filter narrows them). */
export function toggleGroup(selection: ReadonlySet<string>, signs: readonly SignOutput[]): Set<string> {
  const next = new Set(selection);
  const keys = allFaces(signs).map((face) => faceKey(face.sign.id, face.side));
  if (keys.every((key) => next.has(key))) keys.forEach((key) => next.delete(key));
  else keys.forEach((key) => next.add(key));
  return next;
}

/** "7 faces from 4 signs", or "No faces selected". */
export function countLine(faces: readonly Face[]): string {
  if (faces.length === 0) return 'No faces selected';
  const signs = new Set(faces.map((face) => face.sign.id)).size;
  return `${faces.length} ${faces.length === 1 ? 'face' : 'faces'} from ${signs} ${signs === 1 ? 'sign' : 'signs'}`;
}

/** The distinct, non-empty sign types, sorted. */
export function signTypes(signs: readonly SignOutput[]): string[] {
  return [...new Set(signs.map((sign) => sign.type.trim()).filter((type) => type !== ''))].sort((a, b) =>
    a.localeCompare(b),
  );
}

/** Marks "signs with no type" in the type filter. */
export const NO_TYPE = '\u0000none';

/** Signs of one type; `''` means all types, and `NO_TYPE` the signs that have none. */
export function filterByType(signs: readonly SignOutput[], type: string): SignOutput[] {
  if (type === '') return [...signs];
  return signs.filter((sign) => (type === NO_TYPE ? sign.type.trim() === '' : sign.type.trim() === type));
}

export interface NamedFace extends Face {
  /** The name the template gives, before duplicates are numbered. */
  raw: string;
  /** The name that is written (no extension). */
  name: string;
}

/** File names (without extension) for the faces, in order: expanded, then made distinct. */
export function nameFaces(template: string, faces: readonly Face[]): NamedFace[] {
  const count = faces.length;
  const raw = faces.map(({ sign, side }, index) =>
    expandSignFileName(template, sign, { side: sign.isDoubleSided ? side : '', index, count }),
  );
  const names = uniqueFileNames(raw);
  return faces.map((face, index) => ({ ...face, raw: raw[index]!, name: names[index]! }));
}

/** How many faces had to be numbered to keep names apart, and an example pair. */
export function duplicateReport(named: readonly NamedFace[]): {
  count: number;
  example?: { raw: string; name: string };
} {
  const changed = named.filter((face) => face.raw !== face.name);
  return { count: changed.length, example: changed[0] && { raw: changed[0].raw, name: changed[0].name } };
}

export interface PlannedFile {
  /** Full file name with extension. */
  fileName: string;
  format: SignFormat;
  /** The faces in it: one, or all of them for the combined PDF. */
  faces: NamedFace[];
}

export const COMBINED_PDF_NAME = 'Sign faces';

/** The files an export writes, in order: by face, then by format; the combined PDF last. */
export function planFiles(
  named: readonly NamedFace[],
  formats: ReadonlySet<SignFormat>,
  pdfMode: PdfMode,
): PlannedFile[] {
  const order: SignFormat[] = ['pdf', 'svg', 'png', 'jsx'];
  // One face makes a one-page PDF named like the face, not "Sign faces".
  const combined = pdfMode === 'combined' && named.length > 1;
  const files: PlannedFile[] = [];
  for (const face of named) {
    for (const format of order) {
      if (!formats.has(format)) continue;
      if (format === 'pdf' && combined) continue;
      files.push({ fileName: `${face.name}.${format}`, format, faces: [face] });
    }
  }
  if (formats.has('pdf') && combined) {
    files.push({ fileName: `${COMBINED_PDF_NAME}.pdf`, format: 'pdf', faces: [...named] });
  }
  return files;
}

/** The project's layers with every symbol scaled by a sign's icon multiplier. */
export function signLayers(layers: readonly LayerSnapshot[], iconScale: number): LayerSnapshot[] {
  if (iconScale === 1) return [...layers];
  return layers.map((layer) => ({
    ...layer,
    symbolStyle: {
      ...layer.symbolStyle,
      width: layer.symbolStyle.width * iconScale,
      height: layer.symbolStyle.height * iconScale,
    },
  }));
}

/** Pixel size of a face at its dpi. */
export function faceSizePx(sign: Pick<SignOutput, 'widthMM' | 'heightMM' | 'dpi'>): {
  width: number;
  height: number;
} {
  return {
    width: Math.round((sign.widthMM / 25.4) * sign.dpi),
    height: Math.round((sign.heightMM / 25.4) * sign.dpi),
  };
}

/** Browsers refuse canvases past about this many pixels in total. */
export const MAX_CANVAS_PIXELS = 200_000_000;
export const MAX_CANVAS_SIDE = 32_767;

export function pngTooLarge(sign: Pick<SignOutput, 'widthMM' | 'heightMM' | 'dpi'>): boolean {
  const { width, height } = faceSizePx(sign);
  return width * height > MAX_CANVAS_PIXELS || Math.max(width, height) > MAX_CANVAS_SIDE;
}

/** Text for inserting a token into the template. Braces in a field name would break it, so they are dropped. */
export function tokenText(token: string): string {
  return `{${token.replace(/[{}]/g, '')}}`;
}

export function formatSize(sign: Pick<SignOutput, 'widthMM' | 'heightMM'>): string {
  const n = (v: number) => String(Math.round(v * 10) / 10);
  return `${n(sign.widthMM)} × ${n(sign.heightMM)} mm`;
}

export function faceLabel(side: SignSide): string {
  return side === 'front' ? 'Front' : 'Back';
}
