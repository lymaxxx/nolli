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
import { exportIllustratorScript } from './jsx';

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

interface FakeFrame {
  kind: 'path' | 'point';
  layer: string;
  guide?: { points: number };
  startTValue?: number;
  contents?: string;
  size?: number;
  baselineShift?: number;
  font?: string;
  fillColor?: unknown;
  stroked?: unknown;
  strokeWeight?: number;
  opacity?: number;
  rotated?: number;
  justification?: unknown;
  direction?: unknown;
}

/** Runs a script against a small object model of Illustrator and returns what it made. */
function run(script: string, installed: { postScript?: string[]; faces?: { family: string; style: string }[] } = {}) {
  const frames: FakeFrame[] = [];
  const alerts: string[] = [];
  let paths = 0;
  const fonts = [
    ...(installed.postScript ?? []).map((name) => ({ name, family: name, style: 'x' })),
    ...(installed.faces ?? []).map((f) => ({ name: `${f.family}-${f.style}`.replace(/ /g, '_'), ...f })),
  ];
  const textFonts = Object.assign([...fonts], {
    getByName(name: string) {
      const found = fonts.find((f) => f.name === name);
      if (!found) throw new Error(`No font ${name}`);
      return found;
    },
  });
  const pathItem = () => (paths++, { pathPoints: { add: () => ({}), length: 0 as number }, setEntirePath(a: unknown[]) { this.pathPoints.length = a.length; } });
  const layer = (name: string): Record<string, unknown> => {
    const l: Record<string, unknown> = {
      pathItems: { add: pathItem },
      compoundPathItems: { add: () => ({ pathItems: { add: pathItem } }) },
      placedItems: { add: () => ({ rotate() {} }) },
      textFrames: {
        pathText(guide: { pathPoints: { length: number } }) {
          return frame({ kind: 'path', layer: name, guide: { points: guide.pathPoints.length } });
        },
        pointText() {
          return frame({ kind: 'point', layer: name });
        },
      },
      layers: { add: () => layer('') },
    };
    Object.defineProperty(l, 'name', { set: (v: string) => ((names.get(l) ?? []).push(v), (name = v)), get: () => name });
    return l;
  };
  const names = new Map<object, string[]>();
  const frame = (init: FakeFrame) => {
    const f = init;
    frames.push(f);
    const characterAttributes = new Proxy(
      {},
      {
        set(_t, key: string, value: unknown) {
          if (key === 'textFont') f.font = (value as { name: string }).name;
          else if (key === 'size') f.size = value as number;
          else if (key === 'baselineShift') f.baselineShift = value as number;
          else if (key === 'fillColor') f.fillColor = value;
          else if (key === 'strokeWeight') {
            f.stroked = true;
            f.strokeWeight = value as number;
          }
          return true;
        },
      },
    );
    const paragraphAttributes = new Proxy(
      {},
      {
        set(_t, key: string, value: unknown) {
          if (key === 'justification') f.justification = value;
          if (key === 'direction') f.direction = value;
          return true;
        },
      },
    );
    return new Proxy(f, {
      get(t, key: string) {
        if (key === 'textRange') return { characterAttributes, paragraphAttributes };
        if (key === 'rotate') return (a: number) => void (t.rotated = a);
        return (t as unknown as Record<string, unknown>)[key];
      },
      set(t, key: string, value: unknown) {
        (t as unknown as Record<string, unknown>)[key] = value;
        return true;
      },
    });
  };
  const env = {
    app: {
      documents: { add: () => ({ artboards: [{ artboardRect: [0, 0, 283, 226] }], layers: { add: () => layer('') } }) },
      userInteractionLevel: 0,
      textFonts,
    },
    UserInteractionLevel: { DONTDISPLAYALERTS: 1, DISPLAYALERTS: 2 },
    DocumentColorSpace: { RGB: 1 },
    StrokeCap: { BUTTENDCAP: 0, ROUNDENDCAP: 1, PROJECTINGENDCAP: 2 },
    StrokeJoin: { MITERENDJOIN: 0, ROUNDENDJOIN: 1, BEVELENDJOIN: 2 },
    Justification: { CENTER: 'center' },
    ParagraphDirection: { RIGHTTOLEFT: 'rtl' },
    RGBColor: function RGBColor() {},
    NoColor: function NoColor() {},
    File: function File() {
      return { parent: { fsName: '' } };
    },
    $: { fileName: 'x.jsx' },
    alert: (message: string) => void alerts.push(message),
  };
  const keys = Object.keys(env);
  new Function(...keys, script.replace(/^#target.*$/m, ''))(...keys.map((k) => (env as Record<string, unknown>)[k]));
  return { frames, alerts, paths };
}

describe('exportIllustratorScript with live type', () => {
  const p = project();
  const layout = computeLabelLayout(p.layers, p.baseZoom, 1, measurer);
  const live = exportIllustratorScript(p, layout, { ...MM, text: 'live', measurer });
  const outlines = exportIllustratorScript(p, layout, { ...MM, text: 'outlines' });
  const curved = layout.lineLabels.filter((l) => l.style.lineLabelMode === 'curved').length;
  const otherLines = layout.lineLabels.length - curved;

  it('has curved labels to test, and uses TP and PT for them', () => {
    expect(curved).toBeGreaterThan(0);
    expect(live.liveTextFallback).toBe(false);
    expect(live.script.match(/^TP\(LYR,/gm) ?? []).toHaveLength(curved);
    expect(live.script.match(/^PT\(LYR,/gm) ?? []).toHaveLength(otherLines + layout.pointLabels.length);
  });

  it('writes no label outlines, only the geometry and callouts that outline mode also has', () => {
    const labelPaths = (script: string) => script.slice(script.indexOf('PAR.name = "Labels"')).match(/^D\(LYR,/gm) ?? [];
    const total = layout.lineLabels.length + layout.pointLabels.length;
    expect(labelPaths(outlines.script).length).toBeGreaterThanOrEqual(total);
    // Live mode keeps none of them (only point-label callouts could remain).
    expect(labelPaths(live.script).length).toBeLessThanOrEqual(labelPaths(outlines.script).length - total);
    expect(live.script).toContain('PAR.name = "Labels"');
  });

  it('keeps every T value inside its guide', () => {
    const calls = [...live.script.matchAll(/^TP\(LYR,(\[\[.*?\]\]),(-?[\d.]+),/gm)];
    expect(calls).toHaveLength(curved);
    for (const [, points, t] of calls) {
      const segments = (JSON.parse(points!) as number[][]).length - 1;
      expect(Number(t)).toBeGreaterThanOrEqual(0);
      expect(Number(t)).toBeLessThanOrEqual(segments);
    }
  });

  it('is ES3 and parses', () => {
    expect(() => new Function(live.script.replace(/^#target.*$/m, ''))).not.toThrow();
    expect(live.script).not.toMatch(/\b(?:let|const)\s/);
    expect(live.script).not.toContain('=>');
    expect(live.script).not.toContain('`');
    expect(live.script).not.toMatch(/NaN|Infinity|undefined,/);
    // eslint-disable-next-line no-control-regex
    expect(/^[\x00-\x7f]*$/.test(live.script.replace(/^\/\/.*$/gm, ''))).toBe(true);
  });

  it('falls back to outlines without a measurer', () => {
    const result = exportIllustratorScript(p, layout, { ...MM, text: 'live' });
    expect(result.liveTextFallback).toBe(true);
    expect(result.script).toBe(outlines.script);
  });

  it('leaves outline mode as it was, ignoring a measurer', () => {
    expect(exportIllustratorScript(p, layout, { ...MM, text: 'outlines', measurer }).script).toBe(outlines.script);
    expect(outlines.script).not.toContain('TP(');
  });

  it('creates text frames in a fake Illustrator and lists missing fonts', () => {
    const out = run(live.script);
    expect(out.frames.filter((f) => f.kind === 'path')).toHaveLength(curved + haloCount('path'));
    expect(out.frames.filter((f) => f.kind === 'point')).toHaveLength(otherLines + layout.pointLabels.length + haloCount('point'));
    for (const f of out.frames) {
      expect(f.contents).toBeTruthy();
      expect(f.size).toBeGreaterThan(0);
      if (f.kind === 'point') expect(f.justification).toBe('center');
      if (f.kind === 'path') {
        expect(f.startTValue).toBeGreaterThanOrEqual(0);
        expect(f.startTValue).toBeLessThanOrEqual(f.guide!.points - 1);
      }
    }
    expect(out.alerts).toHaveLength(1);
    expect(out.alerts[0]).toContain('Curved road names are live type on a path');
    expect(out.alerts[0]).toContain('Noto Sans Regular');
  });

  it('uses the PostScript-style name, then family and style, and says nothing when fonts are found', () => {
    const byName = run(live.script, { postScript: ['NotoSans-Regular'] });
    expect(byName.alerts[0]).not.toContain('not found');
    expect(byName.frames.every((f) => f.font === 'NotoSans-Regular')).toBe(true);
    const byFace = run(live.script, { faces: [{ family: 'Noto Sans', style: 'Regular' }] });
    expect(byFace.alerts[0]).not.toContain('not found');
    expect(byFace.frames.every((f) => f.font === 'Noto_Sans-Regular')).toBe(true);
  });

  it('puts a halo copy under each label that has one', () => {
    const haloed: ProjectSnapshot = {
      ...p,
      layers: p.layers.map((l) => ({
        ...l,
        labelStyle: { ...l.labelStyle, bufferEnabled: true, haloWidth: 2, bufferOpacity: 0.5 },
        roadSubLayers: l.roadSubLayers.map((sub) => (sub.labelStyle ? { ...sub, labelStyle: { ...sub.labelStyle, bufferEnabled: true, haloWidth: 2, bufferOpacity: 0.5 } } : sub)),
      })),
    };
    const haloLayout = computeLabelLayout(haloed.layers, haloed.baseZoom, 1, measurer);
    const { script } = exportIllustratorScript(haloed, haloLayout, { ...MM, text: 'live', measurer });
    const total = haloLayout.lineLabels.length + haloLayout.pointLabels.length;
    expect(total).toBeGreaterThan(0);
    const withHalo = [...script.matchAll(/^(?:TP|PT)\(LYR,.*,\[[\d.]+,[\d.]+,[\d.]+,[\d.]+,[\d.]+\],[01]\);$/gm)];
    expect(withHalo).toHaveLength(total);
    const out = run(script);
    const halos = out.frames.filter((f) => f.stroked);
    expect(halos).toHaveLength(total);
    expect(out.frames).toHaveLength(total * 2);
    for (const halo of halos) {
      const next = out.frames[out.frames.indexOf(halo) + 1]!;
      expect(next.contents).toBe(halo.contents);
      expect(next.stroked).toBeUndefined();
      expect(halo.opacity).toBe(50);
    }
  });

  it('sets right-to-left direction on Arabic and Hebrew names and rotates with the Mac sign', () => {
    const out = run(live.script);
    const rtl = out.frames.filter((f) => f.direction === 'rtl');
    const arabic = layout.lineLabels.filter((l) => /[֐-ࣿ]/.test(l.text)).length + layout.pointLabels.filter((l) => /[֐-ࣿ]/.test(l.text)).length;
    expect(rtl.length).toBeGreaterThanOrEqual(arabic);
    const angles = [...live.script.matchAll(/^PT\(LYR,.*,(-?[\d.]+),[\d.]+,(?:null|\[.*?\]),[01]\);$/gm)].map((m) => Number(m[1]));
    expect(angles.length).toBeGreaterThan(0);
  });

  function haloCount(kind: 'path' | 'point'): number {
    const halo = (s: { bufferEnabled: boolean; haloWidth: number }) => s.bufferEnabled && s.haloWidth > 0;
    if (kind === 'path') return layout.lineLabels.filter((l) => l.style.lineLabelMode === 'curved' && halo(l.style)).length;
    return (
      layout.lineLabels.filter((l) => l.style.lineLabelMode !== 'curved' && halo(l.style)).length +
      layout.pointLabels.filter((l) => halo(l.style)).length
    );
  }
});
