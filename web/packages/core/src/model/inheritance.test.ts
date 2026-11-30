import { describe, expect, it } from 'vitest';
import {
  applyTextStyleToLabel,
  captureTextStyleFromLabel,
  changedStyleKeys,
  createLayer,
  hasManualEdits,
  hasUserOverride,
  materializeRoadSubLayers,
  mergeInheritedStyle,
  moveRoadSubLayer,
  resetManualEdits,
  resetRoadLabelOverrides,
  resetRoadLineOverrides,
  roadTypeCounts,
  updateRoadLabelStyle,
  updateRoadLineStyle,
} from './inheritance';
import { DEFAULT_LABEL_STYLE, DEFAULT_ROAD_STYLE } from './styles';

describe('per-field style inheritance', () => {
  it('finds changed keys and merges unpinned master fields', () => {
    const a = { ...DEFAULT_ROAD_STYLE, width: 2 };
    const b = { ...DEFAULT_ROAD_STYLE, width: 4, color: { r: 1, g: 0, b: 0, a: 1 } };
    const changed = changedStyleKeys(a, b);
    expect(changed).toEqual(new Set(['width', 'color']));

    const merged = mergeInheritedStyle(b, { ...a, opacity: 0.5 }, new Set(['width']));
    expect(merged.width).toBe(4);
    expect(merged.color).toEqual(a.color);
    expect(merged.opacity).toBe(0.5);
  });

  it('creates a roads layer with materialized subtypes and propagates master edits to unpinned fields', () => {
    let roads = createLayer('roads');
    expect(roads.roadSubLayers).toHaveLength(10);
    const primary = roads.roadSubLayers.find((s) => s.name === 'Primary')!;
    expect(primary.customStyle.width).toBe(3);
    expect(primary.lineOverrides).toEqual(new Set(['width']));
    expect(primary.labelOverrides).toEqual(new Set());

    // Edit master road colour -> propagates to Primary while keeping Primary's pinned width=3
    roads = updateRoadLineStyle(roads, null, { color: { r: 0.8, g: 0.1, b: 0.1, a: 1 } });
    const updatedPrimary = roads.roadSubLayers.find((s) => s.name === 'Primary')!;
    expect(updatedPrimary.customStyle.color).toEqual({ r: 0.8, g: 0.1, b: 0.1, a: 1 });
    expect(updatedPrimary.customStyle.width).toBe(3);

    // Reset Primary's width override -> inherits master width (2)
    roads = resetRoadLineOverrides(roads, primary.id, ['width']);
    const resetPrimary = roads.roadSubLayers.find((s) => s.name === 'Primary')!;
    expect(resetPrimary.lineOverrides?.has('width')).toBe(false);
    expect(resetPrimary.customStyle.width).toBe(2);
  });

  it('pins subtype label overrides and resets them individually or all at once', () => {
    let roads = createLayer('roads');
    const primaryId = roads.roadSubLayers.find((s) => s.name === 'Primary')!.id;

    roads = updateRoadLabelStyle(roads, primaryId, { fontSize: 12, tracking: 40 });
    let primary = roads.roadSubLayers.find((s) => s.id === primaryId)!;
    expect(primary.labelOverrides).toEqual(new Set(['fontSize', 'tracking']));
    expect(primary.labelStyle?.fontSize).toBe(12);

    // All roads replaces Primary's own fontSize and clears its override; tracking stays pinned
    roads = updateRoadLabelStyle(roads, null, { fontName: 'Fira Sans', fontSize: 8 });
    primary = roads.roadSubLayers.find((s) => s.id === primaryId)!;
    expect(primary.labelStyle?.fontName).toBe('Fira Sans');
    expect(primary.labelStyle?.fontSize).toBe(8);
    expect(primary.labelOverrides).toEqual(new Set(['tracking']));

    // Reset all overrides on Primary
    roads = resetRoadLabelOverrides(roads, primaryId);
    primary = roads.roadSubLayers.find((s) => s.id === primaryId)!;
    expect(primary.labelOverrides?.size).toBe(0);
    expect(primary.labelStyle?.fontSize).toBe(8);
  });

  it('migrates legacy custom subtype styles into override sets on load', () => {
    const base = createLayer('roads');
    const legacy = {
      ...base,
      roadSubLayers: [
        {
          id: '00000000-0000-4000-8000-000000000001',
          name: 'Primary',
          roadTypes: ['primary'],
          isVisible: true,
          useCustomStyle: true,
          customStyle: { ...DEFAULT_ROAD_STYLE, width: 5 },
          useCustomLabelStyle: true,
          labelStyle: { ...DEFAULT_LABEL_STYLE, enabled: true, linePosition: 'on' as const },
        },
      ],
    };
    const migrated = materializeRoadSubLayers(legacy, true);
    expect(migrated.roadSubLayers[0]!.lineOverrides).toEqual(new Set(['width']));
    expect(migrated.roadSubLayers[0]!.labelOverrides).toEqual(new Set(['linePosition']));
  });

  it('tracks and resets manual edits and captures text styles', () => {
    let layer = createLayer('landmarks');
    expect(hasManualEdits(layer)).toBe(false);
    layer = {
      ...layer,
      pointFeatures: [{ id: 1, tags: { name: 'Tower' }, coordinate: [-2.75, 54.66] }],
      labelOffsets: new Map([[1, [10, -5]]]),
      originalPointGeometry: new Map([[1, [-2.751, 54.661]]]),
    };
    expect(hasManualEdits(layer)).toBe(true);
    const reset = resetManualEdits(layer);
    expect(hasManualEdits(reset)).toBe(false);
    expect(reset.pointFeatures[0]!.coordinate).toEqual([-2.751, 54.661]);

    const preset = captureTextStyleFromLabel('Heading', { ...layer.labelStyle, fontSize: 14 });
    const applied = applyTextStyleToLabel(layer.labelStyle, preset);
    expect(applied.fontSize).toBe(14);
    expect(applied.textStyleId).toBe(preset.id);
  });
});

describe('road type list editing', () => {
  const byName = (layer: ReturnType<typeof createLayer>, name: string) =>
    layer.roadSubLayers.find((s) => s.name === name)!;

  it('All roads sets the value on every type, replacing their own values', () => {
    let roads = createLayer('roads');
    const primary = byName(roads, 'Primary');
    roads = updateRoadLineStyle(roads, [primary.id], { opacity: 0.5 });
    roads = updateRoadLineStyle(roads, null, { width: 5, opacity: 0.8 });
    for (const sub of roads.roadSubLayers) {
      expect(sub.customStyle.width).toBe(5);
      expect(sub.customStyle.opacity).toBe(0.8);
      expect(sub.lineOverrides?.has('width')).toBe(false);
      expect(sub.lineOverrides?.has('opacity')).toBe(false);
      expect(sub.defaultWidth).toBe(5);
      expect(hasUserOverride(sub)).toBe(false);
    }
    expect(roads.roadStyle.width).toBe(5);
  });

  it('All roads label edits replace each type own label value', () => {
    let roads = createLayer('roads');
    const primary = byName(roads, 'Primary');
    roads = updateRoadLabelStyle(roads, primary.id, { fontSize: 20 });
    expect(byName(roads, 'Primary').labelOverrides?.has('fontSize')).toBe(true);
    roads = updateRoadLabelStyle(roads, null, { fontSize: 11 });
    for (const sub of roads.roadSubLayers) {
      expect(sub.labelStyle?.fontSize).toBe(11);
      expect(sub.labelOverrides?.has('fontSize')).toBe(false);
    }
    expect(roads.labelStyle.fontSize).toBe(11);
  });

  it('edits and resets several types at once', () => {
    let roads = createLayer('roads');
    const ids = [byName(roads, 'Primary').id, byName(roads, 'Secondary').id];
    roads = updateRoadLineStyle(roads, ids, { width: 9 });
    roads = updateRoadLabelStyle(roads, ids, { fontSize: 30 });
    for (const sub of roads.roadSubLayers) {
      const picked = ids.includes(sub.id);
      expect(sub.customStyle.width).toBe(picked ? 9 : sub.defaultWidth);
      expect(sub.labelStyle?.fontSize === 30).toBe(picked);
      expect(hasUserOverride(sub)).toBe(picked);
    }
    roads = resetRoadLineOverrides(roads, ids, ['width']);
    roads = resetRoadLabelOverrides(roads, ids);
    for (const sub of roads.roadSubLayers.filter((s) => ids.includes(s.id))) {
      expect(sub.customStyle.width).toBe(roads.roadStyle.width);
      expect(sub.labelStyle?.fontSize).toBe(roads.labelStyle.fontSize);
      expect(sub.lineOverrides?.has('width')).toBe(false);
    }
  });

  it('moves a type in the stacking order', () => {
    const roads = createLayer('roads');
    const names = roads.roadSubLayers.map((s) => s.name);
    const moved = moveRoadSubLayer(roads, 0, 2);
    expect(moved.roadSubLayers.map((s) => s.name)).toEqual([
      names[1],
      names[2],
      names[0],
      ...names.slice(3),
    ]);
    expect(moveRoadSubLayer(roads, 1, 1)).toBe(roads);
    expect(moveRoadSubLayer(roads, 0, 99)).toBe(roads);
  });

  it('counts features per road type', () => {
    const roads = createLayer('roads');
    const line = (id: number, highway?: string) => ({
      id,
      tags: highway ? { highway } : {},
      coordinates: [],
    });
    const withFeatures = {
      ...roads,
      lineFeatures: [
        line(1, 'primary'),
        line(2, 'primary_link'),
        line(3, 'residential'),
        line(4),
        line(5, 'unknown'),
      ] as unknown as typeof roads.lineFeatures,
    };
    const counts = roadTypeCounts(withFeatures);
    expect(counts.get(byName(roads, 'Primary').id)).toBe(2);
    expect(counts.get(byName(roads, 'Residential').id)).toBe(1);
    expect(counts.get(byName(roads, 'Motorway').id)).toBe(0);
  });

  it('ignores the built-in width when judging user overrides', () => {
    const roads = createLayer('roads');
    const primary = byName(roads, 'Primary');
    expect(primary.lineOverrides?.has('width')).toBe(true);
    expect(hasUserOverride(primary)).toBe(false);
    const edited = byName(updateRoadLineStyle(roads, primary.id, { width: 7 }), 'Primary');
    expect(hasUserOverride(edited)).toBe(true);
    const colored = byName(updateRoadLineStyle(roads, primary.id, { opacity: 0.4 }), 'Primary');
    expect(hasUserOverride(colored)).toBe(true);
  });
});
