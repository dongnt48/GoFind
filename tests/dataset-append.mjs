import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const origin = process.env.ORIGIN || 'http://127.0.0.1:3100';
const sample = JSON.parse(
  await readFile(new URL('./fixtures/dataset-valid.json', import.meta.url), 'utf8'),
);
const prefix = process.env.DATASET_TEST_PREFIX || 'append-test-' + randomUUID();

function fixture(suffix) {
  const copy = structuredClone(sample);
  copy.places[0].id = prefix + '-P' + suffix;
  copy.listings[0].id = prefix + '-L' + suffix;
  copy.listings[0].contact.owner_id = prefix + '-U' + suffix;
  return copy;
}

async function summary() {
  const response = await fetch(origin + '/api/datasets/summary');
  assert.equal(response.status, 200);
  return response.json();
}

async function append(dataset, expectedStatus = 200) {
  const response = await fetch(origin + '/api/datasets/append', {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    body: typeof dataset === 'string' ? dataset : JSON.stringify(dataset),
  });
  assert.equal(response.status, expectedStatus);
  return response.json();
}

test('Append keeps existing records, skips repeated IDs and adds different IDs', async () => {
  const before = await summary();
  const first = fixture('1');
  const result = await append(first);
  assert.deepEqual(result, {
    valid: true,
    inserted: { places: 1, listings: 1, viewingSlots: 1 },
    skipped: { places: 0, listings: 0 },
    totals: {
      places: before.places + 1,
      listings: before.listings + 1,
      viewingSlots: before.viewingSlots + 1,
    },
  });

  const duplicate = structuredClone(first);
  duplicate.listings[0].title = 'Không được ghi đè tiêu đề cũ';
  duplicate.listings[0].price_vnd = 1;
  duplicate.listings[0].viewing_slots.push('2026-12-19T15:00:00+07:00');
  const repeated = await append(duplicate);
  assert.deepEqual(repeated.inserted, { places: 0, listings: 0, viewingSlots: 0 });
  assert.deepEqual(repeated.skipped, { places: 1, listings: 1 });
  assert.deepEqual(repeated.totals, result.totals);

  const next = await append(fixture('2'));
  assert.deepEqual(next.inserted, { places: 1, listings: 1, viewingSlots: 1 });
  assert.deepEqual(await summary(), {
    places: before.places + 2,
    listings: before.listings + 2,
    viewingSlots: before.viewingSlots + 2,
  });
  for (const response of [result, repeated, next]) {
    assert.doesNotMatch(JSON.stringify(response), /0900000000|contact_phone|description/);
  }
});

test('Reject an invalid file before inserting any rows', async () => {
  const before = await summary();
  const valid = fixture('3');
  const invalid = structuredClone(valid);
  invalid.listings[0].price_vnd = -1;
  const result = await append(invalid);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((issue) => issue.path === 'listings[0].price_vnd'));
  assert.deepEqual(await summary(), before);
  const malformed = await append('{invalid');
  assert.equal(malformed.valid, false);
  assert.deepEqual(await summary(), before);
});

test('Concurrent imports of the same ID insert each row only once', async () => {
  const before = await summary();
  const dataset = fixture('4');
  const results = await Promise.all([append(dataset), append(dataset)]);
  assert.equal(
    results.reduce((sum, result) => sum + result.inserted.listings, 0),
    1,
  );
  assert.equal(
    results.reduce((sum, result) => sum + result.skipped.listings, 0),
    1,
  );
  assert.deepEqual(await summary(), {
    places: before.places + 1,
    listings: before.listings + 1,
    viewingSlots: before.viewingSlots + 1,
  });
});
