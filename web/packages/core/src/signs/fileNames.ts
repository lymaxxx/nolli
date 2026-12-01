import type { SignOutput } from '../model/project';

/*
 * File names for sign exports. They are a pure function of the sign, the
 * template and the position in the list, so exporting again writes the same
 * names: the files are overwritten, and files linked into InDesign or
 * Illustrator update in place.
 */

export type SignFileSide = 'front' | 'back' | '';

export interface SignFileNameOptions {
  /** Written for `{side}`. Pass `''` for a single-sided sign to drop it with its separator. */
  side: SignFileSide;
  /** Zero-based position in the export. `{n}` is `index + 1`. */
  index: number;
  /** Total files, for the width of `{n}`. Defaults to `index + 1`. */
  count?: number;
  /** Custom field values. Defaults to the sign's own `fields`. */
  fields?: Readonly<Record<string, string>>;
}

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** Makes text safe as one file name on Windows, macOS and Linux. Unicode letters are kept. */
export function sanitizeFileName(text: string): string {
  const cleaned = text
    .replace(/\p{Cc}/gu, ' ')
    .replace(/[/\\:*?"<>|]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '');
  return RESERVED.test(cleaned.split('.')[0]!) ? `${cleaned}_` : cleaned;
}

interface Part {
  literal: boolean;
  text: string;
}

const isSeparator = (ch: string | undefined) => ch === '_' || ch === '-';

/**
 * Expands a template. Tokens: `{code}` `{name}` `{type}` `{side}` `{n}` and
 * `{<custom field name>}`. Token values are sanitised; a token that comes out
 * empty also drops one `_` or `-` beside it, so `{code}_{name}` gives `North`
 * and not `_North` for a sign with no code. An empty result becomes `sign-{n}`.
 */
export function expandSignFileName(
  template: string,
  sign: Pick<SignOutput, 'name' | 'code' | 'type' | 'fields'>,
  options: SignFileNameOptions,
): string {
  const count = Math.max(options.count ?? options.index + 1, options.index + 1);
  const n = String(options.index + 1).padStart(String(count).length, '0');
  const fields = options.fields ?? sign.fields ?? {};
  const builtin: Record<string, string> = {
    code: sign.code ?? '',
    name: sign.name,
    type: sign.type ?? '',
    side: options.side,
    n,
  };
  const valueOf = (token: string): string => {
    if (Object.hasOwn(builtin, token)) return builtin[token]!;
    return Object.hasOwn(fields, token) ? fields[token]! : '';
  };

  const parts: Part[] = [];
  let last = 0;
  for (const match of template.matchAll(/\{([^{}]*)\}/g)) {
    if (match.index > last) parts.push({ literal: true, text: template.slice(last, match.index) });
    parts.push({ literal: false, text: sanitizeFileName(valueOf(match[1]!)) });
    last = match.index + match[0].length;
  }
  if (last < template.length) parts.push({ literal: true, text: template.slice(last) });

  parts.forEach((part, i) => {
    if (part.literal || part.text !== '') return;
    const before = parts[i - 1];
    const after = parts[i + 1];
    if (before?.literal && isSeparator(before.text.at(-1))) before.text = before.text.slice(0, -1);
    else if (after?.literal && isSeparator(after.text[0])) after.text = after.text.slice(1);
  });

  const name = sanitizeFileName(parts.map((p) => p.text).join(''));
  return name === '' ? `sign-${n}` : name;
}

/**
 * Makes names distinct, keeping the first of each and numbering later ones
 * ` (2)`, ` (3)`. Names are compared without regard to case, as macOS and
 * Windows file systems do. The result depends only on the list, in order.
 */
export function uniqueFileNames(names: readonly string[]): string[] {
  const taken = new Set<string>();
  const seen = new Map<string, number>();
  return names.map((name) => {
    const key = name.toLowerCase();
    let candidate = name;
    let k = seen.get(key) ?? 1;
    while (taken.has(candidate.toLowerCase())) {
      k += 1;
      candidate = `${name} (${k})`;
    }
    seen.set(key, k);
    taken.add(candidate.toLowerCase());
    return candidate;
  });
}
