import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { computeLabelLayout } from '../layout/labels';
import type { ProjectSnapshot } from '../model/project';
import { loadProject } from '../project/project';
import { notoSans, notoSansArabic } from '../testing/fonts';
import { TextMeasurer } from '../text/metrics';
import { FontRegistry } from '../text/registry';
import { buildExportScene, outlineSubpaths, scenePaths } from './exportScene';
import { exportIllustratorScript } from './jsx';
import { exportPdf } from './pdf';
import { exportSVG } from './svg';

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), '../layout/fixtures');
const font = notoSans();
const registry = new FontRegistry({ regular: [font, notoSansArabic()], bold: [font, notoSansArabic()] });
registry.add('Noto Sans', 'Regular', font);
const measurer = new TextMeasurer(registry);

function project(): ProjectSnapshot {
  const loaded = loadProject(readFileSync(path.join(fixtures, 'macos-noto-project.json'), 'utf8'));
  return {
    ...loaded,
    boundingBox: { minLat: 54.6625, minLon: -2.7525, maxLat: 54.6685, maxLon: -2.7475 },
    artboardBackgroundEnabled: true,
    artboardBackground: { r: 0.9, g: 0.95, b: 1, a: 1 },
  };
}

const MM = { widthMM: 100, heightMM: 80 };
const layoutOf = (p: ProjectSnapshot) => computeLabelLayout(p.layers, p.baseZoom, 1, measurer);

/** Painted shapes in the SVG: everything after `<defs>`, which holds only the shared path data. */
function svgPaintedShapes(svg: string): number {
  const body = svg.slice(svg.indexOf('</defs>'));
  const count = (re: RegExp) => (body.match(re) ?? []).length;
  const shapes = count(/<use /g) + count(/<path /g) + count(/<circle /g) + count(/<rect /g);
  // An SVG label with a halo is one element (`paint-order`); PDF and Illustrator draw halo and text as two.
  return shapes + count(/paint-order="stroke"/g);
}

function latin1(data: Uint8Array): string {
  let out = '';
  for (const b of data) out += String.fromCharCode(b);
  return out;
}

describe('buildExportScene', () => {
  it('orders layers bottom to top, with Icons and Labels sub-layers last', () => {
    const p = project();
    const scene = buildExportScene(p, layoutOf(p), { ...MM, dpi: 72 });
    expect(scene.width).toBeCloseTo((100 / 25.4) * 72, 6);
    expect(scene.layers[0]!.name).toBe('Background');
    const parents = scene.layers.map((l) => l.parent);
    expect(parents.lastIndexOf(undefined)).toBeLessThan(parents.indexOf('Labels'));
    expect(scenePaths(scene).length).toBeGreaterThan(10);
  });

  it('turns quadratic outlines into cubics through the transform', () => {
    const subs = outlineSubpaths('M0 0Q10 0 10 10L0 10Z', { a: 2, b: 0, c: 0, d: 2, e: 1, f: 1 });
    expect(subs).toHaveLength(1);
    const curve = subs[0]![1]!;
    expect(curve.op).toBe('C');
    if (curve.op === 'C') {
      expect(curve.x1).toBeCloseTo(1 + (2 * 10 * 2) / 3, 6);
      expect(curve.x).toBeCloseTo(21, 6);
    }
    expect(subs[0]![subs[0]!.length - 1]!.op).toBe('Z');
  });
});

describe('exportPdf', () => {
  const p = project();
  const layout = layoutOf(p);
  const result = exportPdf(p, layout, { ...MM, text: 'outlines' });
  const text = latin1(result.data);

  it('is a PDF 1.4 file with a correct cross-reference table', () => {
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    const startxref = Number(/startxref\n(\d+)\n%%EOF/.exec(text)![1]);
    expect(text.slice(startxref, startxref + 4)).toBe('xref');
    const entries = [...text.slice(startxref).matchAll(/^(\d{10}) (\d{5}) ([nf]) $/gm)];
    const size = Number(/trailer\n<< \/Size (\d+)/.exec(text)![1]);
    expect(entries).toHaveLength(size);
    expect(entries[0]![3]).toBe('f');
    entries.slice(1).forEach((entry, i) => {
      const offset = Number(entry[1]);
      expect(text.slice(offset, offset + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`);
    });
  });

  it('sizes the page to the artboard in points and declares the stream length', () => {
    expect(result.widthPt).toBeCloseTo(283.465, 3);
    const box = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(text)!;
    expect(Number(box[1])).toBeCloseTo((100 / 25.4) * 72, 2);
    expect(Number(box[2])).toBeCloseTo((80 / 25.4) * 72, 2);
    const length = Number(/\/Length (\d+) >>\nstream\n/.exec(text)![1]);
    const start = text.indexOf('stream\n') + 'stream\n'.length;
    expect(text.slice(start, start + length).endsWith('\n')).toBe(true);
    expect(text.slice(start + length, start + length + 9)).toBe('endstream');
    expect(text).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('draws as many shapes as the SVG, clipped to the artboard, in RGB', () => {
    const content = text.slice(text.indexOf('stream\n'));
    const painted = (content.match(/^(?:f|f\*|S|B|B\*)$/gm) ?? []).length;
    expect(painted).toBe(svgPaintedShapes(exportSVG(p, layout, measurer, { ...MM, dpi: 96, text: 'outlines' })));
    expect(content).toMatch(/^0 0 [\d.]+ [\d.]+ re W n$/m);
    // The background is 0.9 0.95 1.
    expect(content).toContain('0.9 0.95 1 rg');
    expect(content).toMatch(/^[\d.]+ w [012] J [012] j$/m);
    expect(content).toContain(' c\n');
    expect(content).toContain('/GS0 gs');
    expect(text).toMatch(/\/ExtGState << \/GS0 << \/Type \/ExtGState \/ca [\d.]+ \/CA [\d.]+ >>/);
  });

  it('reports the outline fallback when live text is asked for', () => {
    expect(result.liveTextFallback).toBe(false);
    const live = exportPdf(p, layout, { ...MM, text: 'live' });
    expect(live.liveTextFallback).toBe(true);
    expect(latin1(live.data)).toBe(text);
  });

  it('is deterministic', () => {
    expect(latin1(exportPdf(p, layout, { ...MM, text: 'outlines' }).data)).toBe(text);
  });
});

describe('exportIllustratorScript', () => {
  const p = project();
  const layout = layoutOf(p);
  const result = exportIllustratorScript(p, layout, { ...MM, text: 'outlines' });
  const script = result.script;

  it('creates the artboard in points and a layer per visible map layer', () => {
    expect(script).toContain(`app.documents.add(DocumentColorSpace.RGB, 283.46, 226.77)`);
    expect(script).toContain('LYR.name = "Background"');
    const visible = p.layers.filter((l) => l.isVisible);
    expect(visible.length).toBeGreaterThan(2);
    for (const layer of visible) {
      expect(script).toContain(`LYR = doc.layers.add(); LYR.name = "${layer.name}";`);
    }
    const hidden = { ...p, layers: p.layers.map((l, i) => (i === 0 ? { ...l, isVisible: false } : l)) };
    const without = exportIllustratorScript(hidden, layoutOf(hidden), { ...MM, text: 'outlines' }).script;
    expect(without).not.toContain(`LYR = doc.layers.add(); LYR.name = "${p.layers[0]!.name}";`);
    expect(script).toContain('PAR.name = "Labels"');
  });

  it('draws as many paths as the SVG, with curves as anchors and handles', () => {
    const calls = script.match(/^D\(LYR,/gm) ?? [];
    expect(calls.length).toBe(svgPaintedShapes(exportSVG(p, layout, measurer, { ...MM, dpi: 96, text: 'outlines' })));
    // A glyph curve has [x,y,leftX,leftY,rightX,rightY] anchors.
    expect(script).toMatch(/\[-?[\d.]+(?:,-?[\d.]+){5}\]/);
    expect(script).toContain('setEntirePath');
    expect(script).toContain('pathPoints.add()');
    expect(script).not.toMatch(/NaN|Infinity|undefined,/);
  });

  it('is valid ES3-style JavaScript that parses', () => {
    // `#target` is an ExtendScript directive and `//` comments are plain JS, so only the directive needs hiding.
    const source = script.replace(/^#target.*$/m, '');
    expect(() => new Function(source)).not.toThrow();
    expect(script).not.toMatch(/\b(?:let|const)\s/);
    expect(script).not.toContain('=>');
    expect(script).not.toContain('`');
  });

  it('runs against a fake Illustrator and builds every shape', () => {
    let paths = 0;
    const layers: string[] = [];
    const collection = () => ({
      pathItems: { add: () => (paths++, { pathPoints: { add: () => ({}) }, setEntirePath() {} }) },
      compoundPathItems: { add: () => ({ pathItems: { add: () => (paths++, { pathPoints: { add: () => ({}) }, setEntirePath() {} }) } }) },
      placedItems: { add: () => ({ rotate() {} }) },
      layers: { add: () => layer() },
    });
    const layer = (): Record<string, unknown> => {
      const l = collection() as Record<string, unknown>;
      Object.defineProperty(l, 'name', { set: (v: string) => layers.push(v), get: () => '' });
      return l;
    };
    const env = {
      app: {
        documents: { add: () => ({ artboards: [{ artboardRect: [0, 0, 283, 226] }], layers: { add: () => layer() } }) },
        userInteractionLevel: 0,
      },
      UserInteractionLevel: { DONTDISPLAYALERTS: 1, DISPLAYALERTS: 2 },
      DocumentColorSpace: { RGB: 1 },
      StrokeCap: { BUTTENDCAP: 0, ROUNDENDCAP: 1, PROJECTINGENDCAP: 2 },
      StrokeJoin: { MITERENDJOIN: 0, ROUNDENDJOIN: 1, BEVELENDJOIN: 2 },
      RGBColor: function RGBColor() {},
      File: function File() {
        return { parent: { fsName: '' } };
      },
      $: { fileName: 'x.jsx' },
      alert() {},
    };
    const names = Object.keys(env);
    const run = new Function(...names, script.replace(/^#target.*$/m, ''));
    run(...names.map((k) => (env as Record<string, unknown>)[k]));
    expect(paths).toBeGreaterThan(50);
    expect(layers).toContain('Background');
    expect(layers).toContain('Labels');
  });

  it('flags the outline fallback and escapes names', () => {
    expect(result.liveTextFallback).toBe(false);
    expect(exportIllustratorScript(p, layout, { ...MM, text: 'live' }).liveTextFallback).toBe(true);
    const risky = { ...p, layers: p.layers.map((l, i) => (i === 0 ? { ...l, name: 'Café "x"\\' } : l)) };
    const out = exportIllustratorScript(risky, layoutOf(risky), { ...MM, text: 'outlines' }).script;
    expect(out).toContain('Caf\\u00E9 \\"x\\"\\\\');
    expect(() => new Function(out.replace(/^#target.*$/m, ''))).not.toThrow();
  });
});
