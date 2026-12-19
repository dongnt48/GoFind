import { z } from 'zod';

const text = z.string().refine((value) => !value.includes('\0'));
const requiredText = text.refine((value) => value.trim().length > 0);
const latitude = z.number().min(-90).max(90);
const longitude = z.number().min(-180).max(180);
const timestamp = z.iso.datetime({ offset: true });

const placeSchema = z.object({
  id: requiredText,
  name: requiredText,
  aliases: z.array(requiredText),
  lat: latitude,
  lng: longitude,
});

const listingSchema = z.object({
  id: requiredText,
  title: requiredText,
  area: requiredText,
  address_hint: text,
  lat: latitude,
  lng: longitude,
  price_vnd: z.number().int().positive(),
  price_updated_at: z.iso.date(),
  bedrooms: z.number().int().min(0).max(2147483647),
  size_m2: z.number().min(0.01).max(99999999.99),
  pet_policy: z.enum(['none', 'cat_ok', 'dog_ok', 'all_ok', 'unknown']),
  description: text,
  contact: z.object({
    owner_id: requiredText,
    name: requiredText,
    phone: requiredText,
  }),
  viewing_slots: z.array(timestamp),
  posted_at: timestamp,
  status: requiredText,
});

const datasetSchema = z
  .object({
    places: z.array(placeSchema),
    listings: z.array(listingSchema),
  })
  .superRefine((dataset, context) => {
    for (const collection of ['places', 'listings'] as const) {
      const ids = new Set<string>();
      dataset[collection].forEach((record, index) => {
        if (ids.has(record.id)) {
          context.addIssue({
            code: 'custom',
            path: [collection, index, 'id'],
            message: 'ID bị trùng trong file.',
          });
        }
        ids.add(record.id);
      });
    }
  });

function formatPath(path: PropertyKey[]) {
  return (
    path.reduce<string>((result, part) => {
      return typeof part === 'number'
        ? result + '[' + part + ']'
        : result
          ? result + '.' + String(part)
          : String(part);
    }, '') || '$'
  );
}

function formatIssue(issue: z.core.$ZodIssue) {
  const path = formatPath(issue.path);
  // Return only schema paths and fixed messages. Zod's default message can contain input values.
  if (issue.code === 'invalid_type') return { path, message: 'Thiếu trường hoặc sai kiểu dữ liệu.' };
  if (issue.code === 'invalid_value')
    return { path, message: 'Giá trị không thuộc danh sách cho phép.' };
  if (issue.code === 'invalid_format')
    return { path, message: 'Định dạng ngày hoặc thời gian không hợp lệ.' };
  if (issue.code === 'too_big' || issue.code === 'too_small')
    return { path, message: 'Giá trị nằm ngoài phạm vi cho phép.' };
  return {
    path,
    message:
      issue.code === 'custom' && issue.message === 'ID bị trùng trong file.'
        ? 'ID bị trùng trong file.'
        : 'Giá trị không hợp lệ.',
  };
}

export function parseDataset(body: unknown) {
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body.replace(/^\uFEFF/, ''));
    } catch {
      return {
        valid: false as const,
        errorCount: 1,
        errors: [{ path: '$', message: 'File không có cú pháp JSON hợp lệ.' }],
      };
    }
  }
  const result = datasetSchema.safeParse(body);
  if (result.success) {
    return { valid: true as const, dataset: result.data };
  }
  return {
    valid: false as const,
    errorCount: result.error.issues.length,
    errors: result.error.issues.slice(0, 100).map(formatIssue),
  };
}

export function validateDataset(body: unknown) {
  const result = parseDataset(body);
  if (!result.valid) return result;
  return {
    valid: true as const,
    counts: { places: result.dataset.places.length, listings: result.dataset.listings.length },
  };
}
