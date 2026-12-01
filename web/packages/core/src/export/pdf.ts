import type { MapLabelLayout } from '../layout/labels';
import type { ProjectSnapshot } from '../model/project';
import { buildExportScene, type SceneColor, type ScenePath } from './exportScene';
import { fmt } from './pathData';
import type { SvgExportOptions } from './svg';

/*
 * PDF export. The macOS app writes the PDF through Core Graphics with real
 * glyphs; this writer is hand-made PDF 1.4 (one page, uncompressed content,
 * no dependencies) that draws the same scene as the SVG and Illustrator
 * exports. Page size is the artboard in points, labels are glyph outlines.
 */

export type PdfExportOptions = Pick<SvgExportOptions, 'widthMM' | 'heightMM' | 'text' | 'embedBBoxMeta' | 'view'> &
  Partial<Pick<SvgExportOptions, 'dpi'>> & {
    /** Document title for the PDF's info dictionary (ASCII only; other characters become `?`). */
    title?: string;
  };

export interface PdfExportResult {
  data: Uint8Array;
  /** Page size in points. */
  widthPt: number;
  heightPt: number;
  /** The caller asked for live text, but PDF labels are outlines: say "PDF uses outlined names". */
  liveTextFallback: boolean;
  /** Icons (placed SVG images) are not drawn in PDF yet. */
  skippedIcons: number;
}

const POINTS_PER_MM = 72 / 25.4;

/** A number for a content stream: at most three decimals, no exponent, no trailing zeros. */
function num(value: number): string {
  const text = fmt(value, 3);
  return text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text;
}

function rgb(c: SceneColor, op: 'rg' | 'RG'): string {
  return `${num(c.r)} ${num(c.g)} ${num(c.b)} ${op}`;
}

const CAP = { butt: 0, round: 1, square: 2 } as const;
const JOIN = { miter: 0, round: 1, bevel: 2 } as const;

function pathOperators(path: ScenePath): string {
  const lines: string[] = [];
  for (const sub of path.subpaths) {
    for (const s of sub) {
      if (s.op === 'M') lines.push(`${num(s.x)} ${num(s.y)} m`);
      else if (s.op === 'L') lines.push(`${num(s.x)} ${num(s.y)} l`);
      else if (s.op === 'C') lines.push(`${num(s.x1)} ${num(s.y1)} ${num(s.x2)} ${num(s.y2)} ${num(s.x)} ${num(s.y)} c`);
      else lines.push('h');
    }
  }
  return lines.join('\n');
}

/** Latin-1 bytes of a string whose characters are all below U+0100. */
function bytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
  return out;
}

function pdfString(text: string): string {
  const ascii = text.replace(/[^\x20-\x7e]/g, '?');
  return `(${ascii.replace(/[\\()]/g, (c) => `\\${c}`)})`;
}

interface PdfPage {
  /** Page content stream, in a top-left origin (the stream flips itself). */
  stream: string;
  widthPt: number;
  heightPt: number;
  /** Opacity pairs used by the stream, `fill/stroke`, in the order of their `GSn` names. */
  opacities: string[];
  skippedIcons: number;
}

/** Draws one scene into a page's content stream. */
function buildPage(
  project: ProjectSnapshot,
  layout: MapLabelLayout,
  options: Pick<PdfExportOptions, 'widthMM' | 'heightMM' | 'view'>,
): PdfPage {
  // The scene is built in points directly: at 72 dpi one artwork pixel is one point.
  const scene = buildExportScene(project, layout, {
    widthMM: options.widthMM,
    heightMM: options.heightMM,
    dpi: 72,
    view: options.view,
  });
  const widthPt = options.widthMM * POINTS_PER_MM;
  const heightPt = options.heightMM * POINTS_PER_MM;

  // Graphics states for the opacities in use, named by value.
  const states = new Map<string, string>();
  const stateFor = (fill: number, stroke: number): string => {
    const key = `${num(fill)}/${num(stroke)}`;
    let name = states.get(key);
    if (!name) {
      name = `GS${states.size}`;
      states.set(key, name);
    }
    return name;
  };

  let skippedIcons = 0;
  const content: string[] = [];
  // Clip to the artboard, then flip to screen orientation (PDF's origin is bottom left).
  content.push(`0 0 ${num(widthPt)} ${num(heightPt)} re W n`);
  content.push(`1 0 0 -1 0 ${num(heightPt)} cm`);
  for (const layer of scene.layers) {
    for (const drawable of layer.drawables) {
      if (drawable.kind === 'icon') {
        skippedIcons += 1;
        continue;
      }
      if (drawable.kind === 'text') continue; // the PDF scene is built without live text
      const { fill, stroke } = drawable;
      if ((!fill && !stroke) || drawable.subpaths.length === 0) continue;
      const out = ['q', `/${stateFor(fill?.opacity ?? 1, stroke?.opacity ?? 1)} gs`];
      if (fill) out.push(rgb(fill.color, 'rg'));
      if (stroke) {
        out.push(rgb(stroke.color, 'RG'));
        out.push(`${num(stroke.width)} w ${CAP[stroke.cap]} J ${JOIN[stroke.join]} j`);
      }
      out.push(pathOperators(drawable));
      const star = drawable.evenOdd ? '*' : '';
      out.push(fill && stroke ? `B${star}` : fill ? `f${star}` : 'S');
      out.push('Q');
      content.push(out.join('\n'));
    }
  }
  return { stream: content.join('\n') + '\n', widthPt, heightPt, opacities: [...states.keys()], skippedIcons };
}

/**
 * Writes pages into one document. Objects: 1 catalog, 2 page tree, then a page
 * and its content stream per page (3 and 4 for the first), then the info
 * dictionary last. A single page therefore keeps the object layout of the
 * original one-page writer.
 */
function writeDocument(pages: PdfPage[], info: string[]): Uint8Array {
  const pageObject = (i: number) => 3 + 2 * i;
  const infoObject = 3 + 2 * pages.length;
  const bodies: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${pageObject(i)} 0 R`).join(' ')}] /Count ${pages.length} >>`,
  ];
  pages.forEach((page, i) => {
    const extGState = page.opacities.map((key, n) => {
      const [fill, stroke] = key.split('/');
      return `/GS${n} << /Type /ExtGState /ca ${fill} /CA ${stroke} >>`;
    });
    bodies.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(page.widthPt)} ${num(page.heightPt)}] /Contents ${pageObject(i) + 1} 0 R /Resources << /ExtGState << ${extGState.join(' ')} >> >> >>`,
      `<< /Length ${page.stream.length} >>\nstream\n${page.stream}endstream`,
    );
  });
  bodies.push(`<< ${info.join(' ')} >>`);

  // Header with a binary comment, so transfer tools treat the file as binary.
  let file = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets: number[] = [];
  bodies.forEach((body, i) => {
    offsets.push(file.length);
    file += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = file.length;
  file += `xref\n0 ${bodies.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) file += `${String(offset).padStart(10, '0')} 00000 n \n`;
  file += `trailer\n<< /Size ${bodies.length + 1} /Root 1 0 R /Info ${infoObject} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return bytes(file);
}

function infoEntries(title: string | undefined, subject?: string): string[] {
  const info = [`/Producer ${pdfString('Nolli')}`, `/Creator ${pdfString('Nolli')}`];
  if (title) info.push(`/Title ${pdfString(title)}`);
  if (subject) info.push(`/Subject ${pdfString(subject)}`);
  return info;
}

/** Writes the project as a one-page PDF. `layout` must be the layout of the same project. */
export function exportPdf(
  project: ProjectSnapshot,
  layout: MapLabelLayout,
  options: PdfExportOptions,
): PdfExportResult {
  const page = buildPage(project, layout, options);
  const box = project.boundingBox;
  const subject =
    options.embedBBoxMeta && box ? `bbox: ${box.minLat},${box.minLon},${box.maxLat},${box.maxLon}` : undefined;
  return {
    data: writeDocument([page], infoEntries(options.title, subject)),
    widthPt: page.widthPt,
    heightPt: page.heightPt,
    liveTextFallback: options.text === 'live',
    skippedIcons: page.skippedIcons,
  };
}

/** One page of a multi-page PDF: a project (with its own layout) drawn at an artboard size and view. */
export interface PdfPageSpec {
  project: ProjectSnapshot;
  layout: MapLabelLayout;
  widthMM: number;
  heightMM: number;
  view?: PdfExportOptions['view'];
}

export interface PdfPagesResult {
  data: Uint8Array;
  /** Page sizes in points, in page order. */
  pages: Array<{ widthPt: number; heightPt: number }>;
  skippedIcons: number;
}

/** Writes one PDF with a page per spec, each page its own size. */
export function exportPdfPages(pages: readonly PdfPageSpec[], options: { title?: string } = {}): PdfPagesResult {
  if (pages.length === 0) throw new Error('A PDF needs at least one page.');
  const built = pages.map((spec) => buildPage(spec.project, spec.layout, spec));
  return {
    data: writeDocument(built, infoEntries(options.title)),
    pages: built.map((p) => ({ widthPt: p.widthPt, heightPt: p.heightPt })),
    skippedIcons: built.reduce((sum, p) => sum + p.skippedIcons, 0),
  };
}
