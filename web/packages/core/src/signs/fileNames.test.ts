import { describe, expect, it } from 'vitest';
import { expandSignFileName, sanitizeFileName, uniqueFileNames } from './fileNames';

const sign = { name: 'North entrance', code: 'A12', type: 'Directory', fields: { Building: 'East wing' } };
const T = '{code}_{name}_{side}';

describe('expandSignFileName', () => {
  it('fills the builtin tokens', () => {
    expect(expandSignFileName(T, sign, { side: 'front', index: 0 })).toBe('A12_North entrance_front');
    expect(expandSignFileName('{type}-{n}', sign, { side: 'back', index: 6, count: 120 })).toBe('Directory-007');
    expect(expandSignFileName('{n}', sign, { side: 'back', index: 8 })).toBe('9');
    expect(expandSignFileName('{n}', sign, { side: 'back', index: 8, count: 10 })).toBe('09');
  });

  it('fills custom fields from the sign or from the options', () => {
    expect(expandSignFileName('{Building}_{name}', sign, { side: '', index: 0 })).toBe('East wing_North entrance');
    expect(expandSignFileName('{Building}', sign, { side: '', index: 0, fields: { Building: 'West' } })).toBe('West');
    expect(expandSignFileName('{Nope}_{name}', sign, { side: '', index: 0 })).toBe('North entrance');
  });

  it('drops the separator beside an empty token', () => {
    const bare = { ...sign, code: '' };
    expect(expandSignFileName(T, bare, { side: 'front', index: 0 })).toBe('North entrance_front');
    expect(expandSignFileName(T, sign, { side: '', index: 0 })).toBe('A12_North entrance');
    expect(expandSignFileName(T, { ...bare, type: '' }, { side: '', index: 0 })).toBe('North entrance');
    expect(expandSignFileName('{code}_{type}_{name}', { ...bare, type: '' }, { side: '', index: 0 })).toBe(
      'North entrance',
    );
    expect(expandSignFileName('{code}-{name}', bare, { side: '', index: 0 })).toBe('North entrance');
    expect(expandSignFileName('Sign {code}', bare, { side: '', index: 0 })).toBe('Sign');
  });

  it('sanitises tokens and the result for file systems and keeps Unicode letters', () => {
    const odd = { ...sign, name: ' Ent/ran\\ce: "A*B?" <1>|2  ..' };
    expect(expandSignFileName('{name}', odd, { side: '', index: 0 })).toBe('Entrance AB 12');
    expect(expandSignFileName('{name}', { ...sign, name: 'Café Zürich 北口 Вход' }, { side: '', index: 0 })).toBe(
      'Café Zürich 北口 Вход',
    );
    expect(expandSignFileName('{name}', { ...sign, name: 'a\tb\nc' }, { side: '', index: 0 })).toBe('a b c');
    expect(expandSignFileName('..{name}..', sign, { side: '', index: 0 })).toBe('North entrance');
    expect(expandSignFileName('{name}', { ...sign, name: 'con' }, { side: '', index: 0 })).toBe('con_');
    expect(sanitizeFileName('a/b\\c')).toBe('abc');
  });

  it('falls back to sign-{n} when nothing is left', () => {
    const empty = { name: '', code: '', type: '', fields: {} };
    expect(expandSignFileName(T, empty, { side: '', index: 2, count: 12 })).toBe('sign-03');
    expect(expandSignFileName('', sign, { side: '', index: 0 })).toBe('sign-1');
    expect(expandSignFileName('///', sign, { side: '', index: 0 })).toBe('sign-1');
  });

  it('is stable: the same input gives the same name', () => {
    const a = expandSignFileName(T, sign, { side: 'front', index: 3, count: 20 });
    const b = expandSignFileName(T, { ...sign }, { side: 'front', index: 3, count: 20 });
    expect(a).toBe(b);
  });
});

describe('uniqueFileNames', () => {
  it('numbers repeats, case-insensitively, and leaves distinct names alone', () => {
    expect(uniqueFileNames(['a', 'b', 'a', 'A', 'a'])).toEqual(['a', 'b', 'a (2)', 'A (3)', 'a (4)']);
    expect(uniqueFileNames(['x', 'y'])).toEqual(['x', 'y']);
  });

  it('does not collide with a name that already looks numbered', () => {
    expect(uniqueFileNames(['a (2)', 'a', 'a'])).toEqual(['a (2)', 'a', 'a (3)']);
  });

  it('is deterministic', () => {
    const list = ['s', 's', 't', 's'];
    expect(uniqueFileNames(list)).toEqual(uniqueFileNames([...list]));
  });
});
