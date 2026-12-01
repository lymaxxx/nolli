import { describe, expect, it } from 'vitest';
import {
  applyColorScheme,
  captureColorScheme,
  cmykToRgb,
  colorToHex,
  describeSchemeKey,
  duplicateScheme,
  hexToColor,
  hsbToRgb,
  paletteSample,
  renameScheme,
  rgbToCmyk,
  rgbToHsb,
  sameColor,
  schemeMatchesProject,
  setSchemeColor,
  updateSchemeFromProject,
} from './color';
import { loadProject } from '../project/project';
import { readFileSync } from 'node:fs';

const currentJSON = readFileSync(
  new URL('../project/fixtures/macos-v7.json', import.meta.url),
  'utf8',
);

describe('colour conversions', () => {
  it('formats and parses 6-digit and 3-digit hex strings', () => {
    const red = hexToColor('#ff3300', 0.8);
    expect(red).not.toBeNull();
    expect(colorToHex(red!)).toBe('FF3300');
    expect(red!.a).toBeCloseTo(0.8, 5);

    const short = hexToColor('0aF');
    expect(short).not.toBeNull();
    expect(colorToHex(short!)).toBe('00AAFF');
    expect(hexToColor('not-a-hex')).toBeNull();
  });

  it('round-trips RGB through HSB and CMYK', () => {
    const original = { r: 0.25, g: 0.55, b: 0.85, a: 0.9 };
    const hsb = rgbToHsb(original);
    const fromHsb = hsbToRgb(hsb.h, hsb.s, hsb.b, original.a);
    expect(sameColor(original, fromHsb)).toBe(true);

    const cmyk = rgbToCmyk(original);
    const fromCmyk = cmykToRgb(cmyk.c, cmyk.m, cmyk.y, cmyk.k, original.a);
    expect(sameColor(original, fromCmyk)).toBe(true);

    expect(rgbToCmyk({ r: 0, g: 0, b: 0, a: 1 })).toEqual({ c: 0, m: 0, y: 0, k: 1 });
  });

  it('captures and re-applies a whole-map colour scheme', () => {
    const project = loadProject(currentJSON);
    const captured = captureColorScheme(project, 'Warm test', '00000000-0000-4000-8000-000000000099');
    expect(captured.name).toBe('Warm test');
    expect(paletteSample(captured).length).toBeGreaterThan(0);

    const modified = {
      ...project,
      artboardBackground: { r: 0, g: 0, b: 0, a: 1 },
      layers: project.layers.map((layer) => ({
        ...layer,
        roadStyle: { ...layer.roadStyle, color: { r: 1, g: 0, b: 0, a: 1 } },
      })),
    };
    const restored = applyColorScheme(modified, captured);
    expect(restored.layers[0]!.roadStyle.color).toEqual(project.layers[0]!.roadStyle.color);
    expect(restored.artboardBackground).toEqual(project.artboardBackground);
  });
});

describe('colour scheme management', () => {
  const ID_A = '00000000-0000-4000-8000-00000000000a';
  const ID_B = '00000000-0000-4000-8000-00000000000b';
  const red = { r: 1, g: 0, b: 0, a: 1 };

  function withScheme() {
    const project = loadProject(currentJSON);
    const scheme = captureColorScheme(project, 'Day', ID_A);
    return { project: { ...project, colorSchemes: [scheme] }, scheme };
  }

  it('matches only while every colour equals the map, with float tolerance', () => {
    const { project, scheme } = withScheme();
    expect(schemeMatchesProject(project, scheme)).toBe(true);
    const nudged = {
      ...scheme,
      colors: { ...scheme.colors, 'frame|background': { r: 0.9731, g: 0.961, b: 0.941, a: 1 } },
    };
    expect(schemeMatchesProject({ ...project, artboardBackground: { r: 0.973, g: 0.961, b: 0.941, a: 1 } }, nudged)).toBe(true);
    const changed = { ...project, artboardBackground: red };
    expect(schemeMatchesProject(changed, scheme)).toBe(false);
    expect(schemeMatchesProject(project, { ...scheme, colors: {} })).toBe(false);
  });

  it('updates a scheme from the map without changing id or name', () => {
    const { project, scheme } = withScheme();
    const changed = { ...project, artboardBackground: red };
    const updated = updateSchemeFromProject(changed, ID_A);
    expect(updated.colorSchemes![0]!.id).toBe(ID_A);
    expect(updated.colorSchemes![0]!.name).toBe('Day');
    expect(updated.colorSchemes![0]!.colors['frame|background']).toEqual(red);
    expect(schemeMatchesProject(updated, updated.colorSchemes![0]!)).toBe(true);
    expect(scheme.colors['frame|background']).not.toEqual(red);
    expect(updateSchemeFromProject(changed, 'missing')).toBe(changed);
  });

  it('renames, ignoring blank names', () => {
    const { project } = withScheme();
    expect(renameScheme(project, ID_A, '  Night ').colorSchemes![0]!.name).toBe('Night');
    expect(renameScheme(project, ID_A, '   ')).toBe(project);
  });

  it('duplicates after the original as "<name> copy" with its own colour table', () => {
    const { project } = withScheme();
    const next = duplicateScheme(project, ID_A, ID_B);
    expect(next.colorSchemes!.map((s) => [s.id, s.name])).toEqual([
      [ID_A, 'Day'],
      [ID_B, 'Day copy'],
    ]);
    const edited = setSchemeColor(next, ID_B, 'frame|background', red);
    expect(edited.colorSchemes![0]!.colors['frame|background']).not.toEqual(red);
    expect(edited.colorSchemes![1]!.colors['frame|background']).toEqual(red);
  });

  it('sets one scheme colour and leaves the map alone', () => {
    const { project } = withScheme();
    const next = setSchemeColor(project, ID_A, 'frame|background', red);
    expect(next.artboardBackground).toEqual(project.artboardBackground);
    expect(next.colorSchemes![0]!.colors['frame|background']).toEqual(red);
    expect(schemeMatchesProject(next, next.colorSchemes![0]!)).toBe(false);
  });

  it('describes keys with layer names and falls back to the raw key', () => {
    const { project, scheme } = withScheme();
    expect(describeSchemeKey(project, 'frame|background')).toEqual({ group: 'Map', label: 'Background' });
    const layer = project.layers[0]!;
    expect(describeSchemeKey(project, `${layer.kind}|${layer.name}|area.fill`)).toEqual({
      group: layer.name,
      label: 'Fill',
    });
    expect(describeSchemeKey(project, `${layer.kind}|${layer.name}|label.halo`).label).toBe('Halo');
    expect(describeSchemeKey(project, 'weird')).toEqual({ group: 'weird', label: 'weird' });
    const sub = Object.keys(scheme.colors).find((k) => k.includes('|sub:'));
    if (sub) expect(describeSchemeKey(project, sub).label).toMatch(/ · /);
  });
});
