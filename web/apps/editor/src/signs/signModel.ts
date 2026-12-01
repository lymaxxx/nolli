import { signOutputDefaults, type ProjectSnapshot, type SignOutput } from '@nolli/core';

/**
 * A sign as the Signs phase reads it. `code`, `type` and `fields` (and the project's `signFields`)
 * are new in the core model; until that lands they are read defensively and written as extra
 * keys, which the loose schema keeps.
 */
export type SignRecord = SignOutput & {
  code?: string;
  type?: string;
  fields?: Record<string, string>;
};

export type SignProject = ProjectSnapshot & {
  signFields?: string[];
  signFileNameTemplate?: string;
};

export function signsOf(project: ProjectSnapshot): SignRecord[] {
  return (project.signOutputs ?? []) as SignRecord[];
}

export function signFieldsOf(project: ProjectSnapshot): string[] {
  return (project as SignProject).signFields ?? [];
}

export function normalizeDegrees(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

/** "Facing 40° · 400×400 mm · 2-sided". */
export function summarizeSign(sign: SignOutput): string {
  const parts = [
    `Facing ${Math.round(normalizeDegrees(sign.rotation))}°`,
    `${formatMM(sign.widthMM)}×${formatMM(sign.heightMM)} mm`,
  ];
  if (sign.isDoubleSided) parts.push('2-sided');
  return parts.join(' · ');
}

function formatMM(value: number): string {
  return String(Number(value.toFixed(1)));
}

/** "Sign N" where N is one more than the number of signs, skipping names already taken. */
export function nextSignName(signs: readonly { name: string }[]): string {
  const taken = new Set(signs.map((sign) => sign.name));
  let n = signs.length + 1;
  while (taken.has(`Sign ${n}`)) n += 1;
  return `Sign ${n}`;
}

/** Every distinct, non-empty type already used, sorted, for the type field's suggestions. */
export function usedTypes(signs: readonly SignRecord[]): string[] {
  return [...new Set(signs.map((sign) => (sign.type ?? '').trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  );
}

export function filterSigns(signs: readonly SignRecord[], query: string): SignRecord[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...signs];
  return signs.filter((sign) =>
    [sign.name, sign.code ?? '', sign.type ?? ''].some((text) => text.toLowerCase().includes(needle)),
  );
}

/** A sign's back face looks the other way unless told otherwise. */
export function defaultBackFacing(rotation: number): number {
  return Math.round(normalizeDegrees(rotation + 180));
}

export function createSign(
  project: ProjectSnapshot,
  id: string,
  at: { lat: number; lon: number },
  facing: number,
): SignRecord {
  const sign = signOutputDefaults(id);
  return {
    ...sign,
    name: nextSignName(signsOf(project)),
    lat: at.lat,
    lon: at.lon,
    rotation: Math.round(normalizeDegrees(facing)),
    backRotation: defaultBackFacing(facing),
    widthMM: project.settings.defaultWidthMM,
    heightMM: project.settings.defaultHeightMM,
    dpi: project.settings.defaultDPI,
  };
}

/** Copy a sign a little to the side, named "<name> copy". */
export function duplicateSign(sign: SignRecord, id: string, offset: { lat: number; lon: number }): SignRecord {
  return {
    ...sign,
    id,
    name: `${sign.name} copy`,
    lat: sign.lat + offset.lat,
    lon: sign.lon + offset.lon,
    fields: sign.fields ? { ...sign.fields } : undefined,
  };
}

/** Renames a custom field in the project's list and moves its values in every sign. */
export function renameSignField(project: ProjectSnapshot, from: string, to: string): ProjectSnapshot {
  const name = to.trim();
  const fields = signFieldsOf(project);
  if (!name || name === from || !fields.includes(from) || fields.includes(name)) return project;
  const signs = signsOf(project).map((sign) => {
    if (!sign.fields || !(from in sign.fields)) return sign;
    const next: Record<string, string> = {};
    for (const [key, value] of Object.entries(sign.fields)) next[key === from ? name : key] = value;
    return { ...sign, fields: next };
  });
  return {
    ...project,
    signFields: fields.map((field) => (field === from ? name : field)),
    signOutputs: signs,
  } as ProjectSnapshot;
}

export function addSignField(project: ProjectSnapshot, name: string): ProjectSnapshot {
  const trimmed = name.trim();
  const fields = signFieldsOf(project);
  if (!trimmed || fields.includes(trimmed)) return project;
  return { ...project, signFields: [...fields, trimmed] } as ProjectSnapshot;
}

/** Removes a field name. Sign values are kept, so undo and re-adding lose nothing. */
export function removeSignField(project: ProjectSnapshot, name: string): ProjectSnapshot {
  return { ...project, signFields: signFieldsOf(project).filter((field) => field !== name) } as ProjectSnapshot;
}

export function updateSign(
  project: ProjectSnapshot,
  id: string,
  patch: Partial<SignRecord> | ((sign: SignRecord) => SignRecord),
): ProjectSnapshot {
  return {
    ...project,
    signOutputs: signsOf(project).map((sign) =>
      sign.id === id ? (typeof patch === 'function' ? patch(sign) : { ...sign, ...patch }) : sign,
    ),
  };
}

/** Compass heading, in degrees [0,360), of a screen offset from a point, under a map rotation. */
export function headingFromOffset(dx: number, dy: number, mapRotation: number): number {
  return normalizeDegrees((Math.atan2(dx, -dy) * 180) / Math.PI + mapRotation);
}

/** Screen offset of a needle of `length` for a compass heading under a map rotation. */
export function needleOffset(heading: number, mapRotation: number, length: number): { x: number; y: number } {
  const a = ((heading - mapRotation) * Math.PI) / 180;
  return { x: Math.sin(a) * length, y: -Math.cos(a) * length };
}

export function snapDegrees(degrees: number, shift: boolean): number {
  const step = shift ? 15 : 1;
  return normalizeDegrees(Math.round(degrees / step) * step);
}
