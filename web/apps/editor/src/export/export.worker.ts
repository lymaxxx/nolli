/// <reference lib="webworker" />
import {
  computeLabelLayout,
  exportIllustratorScript,
  exportPdf,
  exportSVG,
  FontRegistry,
  LoadedFont,
  TextMeasurer,
  type ProjectSnapshot,
  type SvgExportOptions,
} from '@nolli/core';
import { loadFallbackFonts } from '../map/fonts';

export interface ExportRequest {
  project: ProjectSnapshot;
  fonts: { family: string; style: string; data: ArrayBuffer }[];
  options: SvgExportOptions;
  format: 'svg' | 'pdf' | 'illustrator';
}
/** `ready` is sent once the worker is listening; a module worker can drop messages posted earlier. */
export type ExportReply =
  | { ready: true }
  | { extension: string; mimeType: string; data: string | Uint8Array; notes: string[] }
  | { error: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;

/** One export per worker: lay the labels out with the project's fonts and write the SVG. */
scope.onmessage = (event: MessageEvent<ExportRequest>) => {
  const { project, fonts, options, format } = event.data;
  void (async () => {
    try {
      const registry = new FontRegistry(await loadFallbackFonts());
      for (const file of fonts) {
        try {
          registry.add(file.family, file.style, new LoadedFont(file.data));
        } catch {
          // A file that is not a usable font is ignored; the family falls back.
        }
      }
      const measurer = new TextMeasurer(registry);
      const layout = computeLabelLayout(project.layers, project.baseZoom, 1, measurer);
      if (format === 'pdf') {
        const result = exportPdf(project, layout, options);
        const notes: string[] = [];
        if (result.liveTextFallback) notes.push('Names are outlines in the PDF.');
        if (result.skippedIcons > 0) notes.push(`${result.skippedIcons} icons are not in the PDF yet.`);
        scope.postMessage({ extension: 'pdf', mimeType: 'application/pdf', data: result.data, notes } satisfies ExportReply);
      } else if (format === 'illustrator') {
        const result = exportIllustratorScript(project, layout, { ...options, measurer });
        const notes: string[] = [];
        if (result.liveTextFallback) notes.push('Names are outlines in the script.');
        if (result.iconFiles.length > 0) notes.push(`${result.iconFiles.length} icons are not included yet.`);
        scope.postMessage({ extension: 'jsx', mimeType: 'application/javascript', data: result.script, notes } satisfies ExportReply);
      } else {
        const svg = exportSVG(project, layout, measurer, options);
        scope.postMessage({ extension: 'svg', mimeType: 'image/svg+xml', data: svg, notes: [] } satisfies ExportReply);
      }
    } catch (error) {
      scope.postMessage({ error: error instanceof Error ? error.message : String(error) } satisfies ExportReply);
    }
  })();
};

scope.postMessage({ ready: true } satisfies ExportReply);
