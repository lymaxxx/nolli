import { createEmptyProject } from '@nolli/core';
import { describe, expect, it } from 'vitest';
import {
  addSignField,
  createSign,
  filterSigns,
  headingFromOffset,
  needleOffset,
  nextSignName,
  removeSignField,
  renameSignField,
  signsOf,
  snapDegrees,
  summarizeSign,
  usedTypes,
  type SignRecord,
} from './signModel';

const base = createSign(createEmptyProject(), '00000000-0000-4000-8000-000000000001', { lat: 1, lon: 2 }, 40);

describe('signModel', () => {
  it('summarises a sign', () => {
    expect(summarizeSign(base)).toBe('Facing 40° · 400×400 mm');
    expect(summarizeSign({ ...base, rotation: -10, isDoubleSided: true, widthMM: 600.04 })).toBe(
      'Facing 350° · 600×400 mm · 2-sided',
    );
  });

  it('names the next sign without clashing', () => {
    expect(nextSignName([])).toBe('Sign 1');
    expect(nextSignName([{ name: 'Sign 2' }, { name: 'North' }])).toBe('Sign 3');
    expect(nextSignName([{ name: 'Sign 3' }, { name: 'Sign 1' }])).toBe('Sign 4');
  });

  it('creates a sign from project defaults, facing and back facing', () => {
    expect(base.rotation).toBe(40);
    expect(base.backRotation).toBe(220);
    expect(base.name).toBe('Sign 1');
  });

  it('filters by name, code and type, and lists used types', () => {
    const signs: SignRecord[] = [
      { ...base, name: 'North', code: 'A1', type: 'Directory' },
      { ...base, id: 'b', name: 'Gate', code: 'B2', type: 'Totem' },
      { ...base, id: 'c', name: 'Gate 2', type: 'Totem' },
    ];
    expect(filterSigns(signs, 'a1').map((s) => s.name)).toEqual(['North']);
    expect(filterSigns(signs, 'totem')).toHaveLength(2);
    expect(filterSigns(signs, '  ')).toHaveLength(3);
    expect(usedTypes(signs)).toEqual(['Directory', 'Totem']);
  });

  it('adds, renames and removes custom fields, moving values', () => {
    let project = addSignField(
      { ...createEmptyProject(), signOutputs: [{ ...base, fields: { Room: '4', Level: '2' } } as SignRecord] },
      'Room',
    );
    expect(addSignField(project, 'Room')).toBe(project);
    project = renameSignField(project, 'Room', 'Space');
    expect((project as { signFields?: string[] }).signFields).toEqual(['Space']);
    expect(signsOf(project)[0]?.fields).toEqual({ Space: '4', Level: '2' });
    expect(renameSignField(project, 'Space', ' ')).toBe(project);
    project = removeSignField(project, 'Space');
    expect((project as { signFields?: string[] }).signFields).toEqual([]);
    expect(signsOf(project)[0]?.fields?.Space).toBe('4');
  });

  it('turns offsets into headings and back, under map rotation', () => {
    expect(Math.round(headingFromOffset(0, -10, 0))).toBe(0);
    expect(Math.round(headingFromOffset(10, 0, 0))).toBe(90);
    expect(Math.round(headingFromOffset(0, -10, 40))).toBe(40);
    const o = needleOffset(40, 40, 20);
    expect(Math.round(o.x)).toBe(0);
    expect(Math.round(o.y)).toBe(-20);
  });

  it('snaps degrees', () => {
    expect(snapDegrees(44.6, false)).toBe(45);
    expect(snapDegrees(52, true)).toBe(45);
    expect(snapDegrees(-3, false)).toBe(357);
  });
});
