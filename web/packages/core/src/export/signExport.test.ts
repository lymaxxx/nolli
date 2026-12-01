import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { computeLabelLayout } from '../layout/labels';
import { signOutputDefaults, type ProjectSnapshot, type SignOutput } from '../model/project';
import { loadProject } from '../project/project';
import { notoSans, notoSansArabic } from '../testing/fonts';
import { TextMeasurer } from '../text/metrics';
import { FontRegistry } from '../text/registry';
import { exportSignFace, exportSignsPdf } from './signExport';

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), '../layout/fixtures');
const font = notoSans();
const registry = new FontRegistry({ regular: [font, notoSansArabic()], bold: [font, notoSansArabic()] });
registry.add('Noto Sans', 'Regular', font);
const measurer = new TextMeasurer(registry);

// No export area: signs frame the map by themselves.
const project: ProjectSnapshot = {
  ...loadProject(readFileSync(path.join(fixtures, 'macos-noto-project.json'), 'utf8')),
  boundingBox: undefined,
  artboardBackgroundEnabled: false,
  signArtworkScale: 1,
};
const layout = computeLabelLayout(project.layers, project.baseZoom, 1, measurer);

function sign(over: Partial<SignOutput> = {}): SignOutput {
  return {
    ...signOutputDefaults('00000000-0000-4000-8000-000000000001'),
    name: 'Gate',
    lat: 54.6655,
    lon: -2.75,
    widthMM: 150,
    heightMM: 100,
    dpi: 96,
    ...over,
  };
}

const text = (data: string | Uint8Array): string =>
  typeof data === 'string' ? data : Array.from(data, (b) => String.fromCharCode(b)).join('');

describe('exportSignFace svg', () => {
  it('is the face size in pixels at the sign dpi, on white, with outlined names', () => {
    const s = sign({ dpi: 200 });
    const out = exportSignFace(project, layout, measurer, s, 'front', 'svg');
    const svg = text(out.data);
    const width = (150 / 25.4) * 200;
    const height = (100 / 25.4) * 200;
    expect(svg).toMatch(new RegExp(`<svg [^>]*width="${width.toFixed(2)}"`));
    expect(svg).toContain('fill="#FFFFFF"');
    expect(svg).not.toContain('<text');
    expect(svg).toContain('<title>');
    expect(out.frame.widthPx).toBeCloseTo(width, 9);
    expect(out.frame.heightPx).toBeCloseTo(height, 9);
    expect(out.extension).toBe('svg');
    expect(svg).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('keeps the same artwork at any dpi: only the pixel size changes', () => {
    const a = text(exportSignFace(project, layout, measurer, sign(), 'front', 'svg', { dpi: 96 }).data);
    const b = text(exportSignFace(project, layout, measurer, sign(), 'front', 'svg', { dpi: 192 }).data);
    const count = (svg: string) => (svg.match(/<path /g) ?? []).length;
    expect(count(a)).toBe(count(b));
    expect(a).not.toBe(b);
  });

  it('turns the map with the facing and uses backRotation for the back', () => {
    const s = sign({ rotation: 0, backRotation: 180 });
    const front = text(exportSignFace(project, layout, measurer, s, 'front', 'svg').data);
    const back = text(exportSignFace(project, layout, measurer, s, 'back', 'svg').data);
    const east = text(exportSignFace(project, layout, measurer, { ...s, rotation: 90 }, 'front', 'svg').data);
    expect(back).not.toBe(front);
    expect(east).not.toBe(front);
    expect(text(exportSignFace(project, layout, measurer, { ...s, rotation: 180 }, 'front', 'svg').data)).toBe(back);
  });

  it('applies the label and icon multipliers with their own layout', () => {
    const base = text(exportSignFace(project, layout, measurer, sign(), 'front', 'svg').data);
    const big = text(exportSignFace(project, layout, measurer, sign({ labelScale: 2 }), 'front', 'svg').data);
    expect(big).not.toBe(base);
    const asked: Array<[number, number]> = [];
    exportSignFace(project, layout, measurer, sign({ labelScale: 1.5, iconScale: 0.5 }), 'front', 'svg', {
      layoutFor: (l, i) => {
        asked.push([l, i]);
        return layout;
      },
    });
    expect(asked).toEqual([[1.5, 0.5]]);
  });

  it('is deterministic', () => {
    const a = exportSignFace(project, layout, measurer, sign(), 'front', 'svg').data;
    expect(exportSignFace(project, layout, measurer, sign(), 'front', 'svg').data).toBe(a);
  });
});

describe('exportSignFace pdf and jsx', () => {
  it('writes a one-page PDF at the face size in points', () => {
    const out = exportSignFace(project, layout, measurer, sign(), 'front', 'pdf');
    const pdf = text(out.data);
    const box = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdf)!;
    expect(Number(box[1])).toBeCloseTo((150 / 25.4) * 72, 2);
    expect(Number(box[2])).toBeCloseTo((100 / 25.4) * 72, 2);
    expect(pdf).toContain('/Count 1');
    expect(out.mimeType).toBe('application/pdf');
  });

  it('writes an Illustrator script for the face', () => {
    const out = exportSignFace(project, layout, measurer, sign(), 'front', 'jsx');
    expect(out.extension).toBe('jsx');
    expect(text(out.data)).toContain('app.documents.add(DocumentColorSpace.RGB, 425.20');
  });
});

describe('exportSignsPdf', () => {
  const a = sign({ name: 'A' });
  const b = sign({ name: 'B', widthMM: 200, heightMM: 300, rotation: 45, labelScale: 1.5 });
  const faces = [
    { sign: a, side: 'front' as const },
    { sign: b, side: 'front' as const },
    { sign: b, side: 'back' as const },
  ];
  const result = exportSignsPdf(project, layout, measurer, faces, { title: 'Signs' });
  const pdf = text(result.data);

  it('has one page per face, each with its own MediaBox in points', () => {
    expect(pdf).toContain('/Count 3');
    expect(result.pages).toHaveLength(3);
    const boxes = [...pdf.matchAll(/\/Type \/Page \/Parent 2 0 R \/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)];
    expect(boxes).toHaveLength(3);
    const expected = [
      [150, 100],
      [200, 300],
      [200, 300],
    ];
    boxes.forEach((box, i) => {
      expect(Number(box[1])).toBeCloseTo((expected[i]![0]! / 25.4) * 72, 2);
      expect(Number(box[2])).toBeCloseTo((expected[i]![1]! / 25.4) * 72, 2);
      expect(result.pages[i]!.widthPt).toBeCloseTo((expected[i]![0]! / 25.4) * 72, 9);
    });
    expect(pdf).toContain('/Title (Signs)');
    expect(pdf).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('has a valid cross-reference table and page tree', () => {
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true);
    const startxref = Number(/startxref\n(\d+)\n%%EOF/.exec(pdf)![1]);
    expect(pdf.slice(startxref, startxref + 4)).toBe('xref');
    const entries = [...pdf.slice(startxref).matchAll(/^(\d{10}) (\d{5}) ([nf]) $/gm)];
    const size = Number(/trailer\n<< \/Size (\d+)/.exec(pdf)![1]);
    expect(entries).toHaveLength(size);
    entries.slice(1).forEach((entry, i) => {
      const offset = Number(entry[1]);
      expect(pdf.slice(offset, offset + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`);
    });
    expect(pdf).toContain('/Kids [3 0 R 5 0 R 7 0 R]');
    expect(pdf).toContain('/Info 9 0 R');
    // Every content stream declares its length correctly.
    for (const m of pdf.matchAll(/\/Length (\d+) >>\nstream\n/g)) {
      const start = m.index + m[0].length;
      expect(pdf.slice(start + Number(m[1]), start + Number(m[1]) + 9)).toBe('endstream');
    }
  });

  it('needs at least one face', () => {
    expect(() => exportSignsPdf(project, layout, measurer, [])).toThrow(/at least one/);
  });
});
