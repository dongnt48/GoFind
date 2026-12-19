import { z } from 'zod';
import { redact } from '../../privacy';

const safeArea = z.string().trim().min(1).max(120).refine((area) => redact(area) === area.normalize('NFKC'));
export const values = {
  areas: z.array(safeArea).min(1).max(10),
  budget: z.strictObject({ value: z.number().int().positive(), inclusive: z.boolean() }),
  bedrooms: z.number().int().min(0).max(100),
  pet: z.enum(['cat', 'dog', 'both', 'any', 'none']),
};
export type Field = keyof typeof values;
export type CriteriaValues = { [K in Field]: z.infer<(typeof values)[K]> };
export const fields = Object.keys(values) as Field[];
const status = z.enum(['confirmed', 'inferred', 'missing', 'stale']);
const source = z.enum(['chat', 'inference', 'manual', 'clarification']);

function criterion<T extends z.ZodType>(value: T) {
  return z.strictObject({ value: value.nullable(), status, source: source.nullable(), confirmed_at: z.iso.datetime().nullable(), updated_at: z.iso.datetime().nullable() });
}

export const criteriaSchema = z.strictObject({
  areas: criterion(values.areas),
  budget: criterion(values.budget),
  bedrooms: criterion(values.bedrooms),
  pet: criterion(values.pet),
});
export type Criteria = z.infer<typeof criteriaSchema>;
export type Brief = { criteria: Criteria; version: number; last_search_at: string | null };

export const missing = { value: null, status: 'missing', source: null, confirmed_at: null, updated_at: null } as const;

export function readBrief(row: { criteria: unknown; version: number; lastSearchAt: Date | null } | null, now: Date): Brief {
  const criteria = criteriaSchema.parse({ areas: missing, budget: missing, bedrooms: missing, pet: missing, ...(row?.criteria as object) });
  for (const field of fields) {
    const entry = criteria[field];
    if (entry.updated_at && now.getTime() - Date.parse(entry.updated_at) >= 30 * 86_400_000 && entry.status !== 'missing') {
      entry.status = 'stale';
    }
  }
  return { criteria, version: row?.version ?? 0, last_search_at: row?.lastSearchAt?.toISOString() ?? null };
}

export function setCriterion<K extends Field>(
  criteria: Criteria,
  field: K,
  value: CriteriaValues[K] | null,
  origin: z.infer<typeof source>,
  now: Date,
) {
  const previous = criteria[field];
  if (origin === 'inference' && previous.status !== 'missing' && previous.status !== 'inferred') return;
  if (value === null) {
    Object.assign(previous, missing);
    return;
  }
  const timestamp = now.toISOString();
  Object.assign(previous, {
    value,
    status: origin === 'inference' ? 'inferred' : 'confirmed',
    source: origin,
    updated_at: timestamp,
    confirmed_at: origin === 'inference' ? null : timestamp,
  });
}

export function sameValue(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}
