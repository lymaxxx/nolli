/// <reference lib="webworker" />
import {
  computeLabelLayout,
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
}
/** `ready` is sent once the worker is listening; a module worker can drop messages posted earlier. */
export type ExportReply = { ready: true } | { svg: string } | { error: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;

/** One export per worker: lay the labels out with the project's fonts and write the SVG. */
scope.onmessage = (event: MessageEvent<ExportRequest>) => {
  const { project, fonts, options } = event.data;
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
      scope.postMessage({ svg: exportSVG(project, layout, measurer, options) } satisfies ExportReply);
    } catch (error) {
      scope.postMessage({ error: error instanceof Error ? error.message : String(error) } satisfies ExportReply);
    }
  })();
};

scope.postMessage({ ready: true } satisfies ExportReply);
