/// <reference lib="webworker" />
import {
  computeLabelLayout,
  exportSignFace,
  exportSignsPdf,
  FontRegistry,
  LoadedFont,
  TextMeasurer,
  type MapLabelLayout,
  type ProjectSnapshot,
  type SignFace,
  type SignSide,
} from '@nolli/core';
import { loadFallbackFonts } from '../map/fonts';
import { signLayers } from './signFaces';

export interface SignExportStep {
  fileName: string;
  format: 'pdf' | 'svg' | 'jsx';
  faces: { signId: string; side: SignSide }[];
}

export interface SignExportRequest {
  project: ProjectSnapshot;
  fonts: { family: string; style: string; data: ArrayBuffer }[];
  steps: SignExportStep[];
  /** `live` writes Illustrator scripts and SVGs with editable text; default `outlines`. */
  text?: 'outlines' | 'live';
}

/** `ready` is sent once the worker is listening; a module worker can drop messages posted earlier. */
export type SignExportReply =
  | { ready: true }
  | { file: { fileName: string; data: string | Uint8Array; mimeType: string }; step: number }
  | { note: string }
  | { finished: true }
  | { error: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;

function bytesOfBase64(text: string): Uint8Array {
  const raw = atob(text);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

const MIME = { pdf: 'application/pdf', svg: 'image/svg+xml', jsx: 'text/javascript' } as const;

scope.onmessage = (event: MessageEvent<SignExportRequest>) => {
  const { project, fonts, steps, text } = event.data;
  void (async () => {
    try {
      const registry = new FontRegistry(await loadFallbackFonts());
      for (const file of fonts) {
        try {
          registry.add(file.family, file.style, new LoadedFont(file.data));
        } catch {
          // Not a usable font file: the family falls back, as on the map.
        }
      }
      const measurer = new TextMeasurer(registry);
      const layouts = new Map<string, MapLabelLayout>();
      const layoutFor = (labelScale: number, iconScale: number): MapLabelLayout => {
        const key = `${labelScale}|${iconScale}`;
        let layout = layouts.get(key);
        if (!layout) {
          layout = computeLabelLayout(signLayers(project.layers, iconScale), project.baseZoom, labelScale, measurer);
          layouts.set(key, layout);
        }
        return layout;
      };
      const baseLayout = layoutFor(1, 1);
      const signs = new Map((project.signOutputs ?? []).map((sign) => [sign.id, sign]));
      const resolve = (faces: SignExportStep['faces']): SignFace[] =>
        faces.map(({ signId, side }) => {
          const sign = signs.get(signId);
          if (!sign) throw new Error('A sign in the export no longer exists.');
          return { sign, side };
        });
      const icons = new Map<string, string>();
      let iconConflict = false;

      for (const [index, step] of steps.entries()) {
        const faces = resolve(step.faces);
        const reply = (data: string | Uint8Array, fileName = step.fileName) =>
          scope.postMessage({ file: { fileName, data, mimeType: MIME[step.format] }, step: index } satisfies SignExportReply);
        if (step.format === 'pdf' && faces.length > 1) {
          reply(exportSignsPdf(project, baseLayout, measurer, faces, { layoutFor, title: 'Sign faces' }).data);
          continue;
        }
        const { sign, side } = faces[0]!;
        const result = exportSignFace(project, baseLayout, measurer, sign, side, step.format, { layoutFor, text });
        if (result.iconFiles) {
          for (const icon of result.iconFiles) {
            const earlier = icons.get(icon.name);
            if (earlier === undefined) {
              icons.set(icon.name, icon.base64);
              scope.postMessage({
                file: { fileName: icon.name, data: bytesOfBase64(icon.base64), mimeType: 'image/svg+xml' },
                step: index,
              } satisfies SignExportReply);
            } else if (earlier !== icon.base64) {
              iconConflict = true;
            }
          }
        }
        reply(result.data);
      }
      if (iconConflict) {
        scope.postMessage({
          note: 'Some Illustrator scripts share icon file names with different icons, so those icons may be wrong. Export those signs one at a time.',
        } satisfies SignExportReply);
      }
      scope.postMessage({ finished: true } satisfies SignExportReply);
    } catch (error) {
      scope.postMessage({ error: error instanceof Error ? error.message : String(error) } satisfies SignExportReply);
    }
  })();
};

scope.postMessage({ ready: true } satisfies SignExportReply);
