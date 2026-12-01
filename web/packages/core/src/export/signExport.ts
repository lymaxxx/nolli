import { computeLabelLayout, type MapLabelLayout } from '../layout/labels';
import type { LayerSnapshot } from '../model/layers';
import type { ProjectSnapshot, SignOutput } from '../model/project';
import { signFrame, type SignFrame, type SignSide } from '../signs/framing';
import type { TextMeasurer } from '../text/metrics';
import { exportIllustratorScript, type IllustratorIconFile } from './jsx';
import { exportPdf, exportPdfPages, type PdfPagesResult } from './pdf';
import { exportSVG } from './svg';

/*
 * Sign exports: the existing SVG, PDF and Illustrator writers, with the sign's
 * frame as the artboard. The face is white, names are outlines, and the sign's
 * label and icon multipliers apply on top of the project's `signArtworkScale`
 * (which, as on the Mac, scales everything through the zoom).
 *
 * Label layout depends on the label scale (bigger text collides sooner), so a
 * sign with a scale other than 1 gets its own layout, computed here from the
 * project's layers. The `layout` argument is the layout at scale 1, which signs
 * with default multipliers reuse. Pass `layoutFor` to supply layouts yourself
 * (for example from a cache). It must return the layout for the project's layers
 * at `computeLabelLayout(layers, baseZoom, labelScale, measurer)`, with icons
 * sized by `iconScale`.
 */

export type SignExportFormat = 'svg' | 'pdf' | 'jsx';

export interface SignExportOptions {
  /** `outlines` (default) or `live`. Illustrator scripts write live type on a path; PDF exports always outline. */
  text?: 'outlines' | 'live';
  /** Pixel density of an SVG export. Defaults to the sign's dpi. PDF and Illustrator use points. */
  dpi?: number;
  /** Supplies the label layout for a pair of multipliers, in place of computing it. */
  layoutFor?: (labelScale: number, iconScale: number) => MapLabelLayout;
}

export interface SignFace {
  sign: SignOutput;
  side: SignSide;
}

export interface SignFaceExport {
  format: SignExportFormat;
  /** SVG and Illustrator script are text; PDF is bytes. */
  data: string | Uint8Array;
  extension: string;
  mimeType: string;
  /** Artboard size. */
  widthMM: number;
  heightMM: number;
  /** The frame that was drawn (at the dpi of the export, 72 for PDF and Illustrator). */
  frame: SignFrame;
  /** Illustrator exports only: icon files to write beside the script. */
  iconFiles?: IllustratorIconFile[];
}

const WHITE = { r: 1, g: 1, b: 1, a: 1 };

/** The project with the sign's icon multiplier applied to every layer's symbol size, on a white artboard. */
function signProject(project: ProjectSnapshot, iconScale: number): ProjectSnapshot {
  const scaled =
    iconScale === 1
      ? project.layers
      : project.layers.map(
          (layer): LayerSnapshot => ({
            ...layer,
            symbolStyle: {
              ...layer.symbolStyle,
              width: layer.symbolStyle.width * iconScale,
              height: layer.symbolStyle.height * iconScale,
            },
          }),
        );
  return { ...project, layers: scaled, artboardBackgroundEnabled: true, artboardBackground: WHITE };
}

interface Prepared {
  project: ProjectSnapshot;
  layout: MapLabelLayout;
}

function preparer(project: ProjectSnapshot, layout: MapLabelLayout, measurer: TextMeasurer, options: SignExportOptions) {
  const cache = new Map<string, Prepared>();
  return (sign: SignOutput): Prepared => {
    const key = `${sign.labelScale}|${sign.iconScale}`;
    let prepared = cache.get(key);
    if (!prepared) {
      const scaled = signProject(project, sign.iconScale);
      const plain = sign.labelScale === 1 && sign.iconScale === 1;
      prepared = {
        project: scaled,
        layout: options.layoutFor
          ? options.layoutFor(sign.labelScale, sign.iconScale)
          : plain
            ? layout
            : computeLabelLayout(scaled.layers, project.baseZoom, sign.labelScale, measurer),
      };
      cache.set(key, prepared);
    }
    return prepared;
  };
}

const MIME = { svg: 'image/svg+xml', pdf: 'application/pdf', jsx: 'text/javascript' } as const;

/** Exports one face of a sign. `layout` is the project's label layout at scale 1. */
export function exportSignFace(
  project: ProjectSnapshot,
  layout: MapLabelLayout,
  measurer: TextMeasurer,
  sign: SignOutput,
  side: SignSide,
  format: SignExportFormat,
  options: SignExportOptions = {},
): SignFaceExport {
  const prepared = preparer(project, layout, measurer, options)(sign);
  const base = { format, extension: format, mimeType: MIME[format], widthMM: sign.widthMM, heightMM: sign.heightMM };

  if (format === 'svg') {
    const dpi = options.dpi ?? sign.dpi;
    const frame = signFrame(project, sign, side, dpi);
    const data = exportSVG(prepared.project, prepared.layout, measurer, {
      widthMM: sign.widthMM,
      heightMM: sign.heightMM,
      dpi,
      text: options.text ?? 'outlines',
      view: frame,
    });
    return { ...base, data, frame };
  }

  // PDF and Illustrator work in points: one artwork pixel is one point at 72 dpi.
  const frame = signFrame(project, sign, side, 72);
  const common = { widthMM: sign.widthMM, heightMM: sign.heightMM, text: 'outlines' as const, view: frame };
  if (format === 'pdf') {
    const result = exportPdf(prepared.project, prepared.layout, { ...common, title: sign.name });
    return { ...base, data: result.data, frame };
  }
  const result = exportIllustratorScript(prepared.project, prepared.layout, { ...common, text: options.text ?? 'outlines', measurer });
  return { ...base, data: result.script, frame, iconFiles: result.iconFiles };
}

/** One PDF with a page per face, each page the size of its sign. */
export function exportSignsPdf(
  project: ProjectSnapshot,
  layout: MapLabelLayout,
  measurer: TextMeasurer,
  faces: readonly SignFace[],
  options: SignExportOptions & { title?: string } = {},
): PdfPagesResult {
  const prepare = preparer(project, layout, measurer, options);
  return exportPdfPages(
    faces.map(({ sign, side }) => {
      const prepared = prepare(sign);
      return {
        project: prepared.project,
        layout: prepared.layout,
        widthMM: sign.widthMM,
        heightMM: sign.heightMM,
        view: signFrame(project, sign, side, 72),
      };
    }),
    { title: options.title },
  );
}
