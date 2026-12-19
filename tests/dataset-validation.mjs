import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const origin = process.env.ORIGIN || 'http://127.0.0.1:3100';
const sample = JSON.parse(
  await readFile(new URL('./fixtures/dataset-valid.json', import.meta.url), 'utf8'),
);

async function validate(raw) {
  const response = await fetch(origin + '/api/datasets/validate', {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    body: typeof raw === 'string' ? raw : JSON.stringify(raw),
  });
  assert.equal(response.status, 200);
  return response.json();
}

test('Accept the assignment schema and all five pet_policy values', async () => {
  const fixture = structuredClone(sample);
  fixture.listings = ['none', 'cat_ok', 'dog_ok', 'all_ok', 'unknown'].map((pet_policy, index) => ({
    ...sample.listings[0],
    id: 'L-test-' + index,
    pet_policy,
  }));
  // These listings intentionally share all the other fields. They may be duplicates of one apartment.
  assert.deepEqual(await validate(fixture), { valid: true, counts: { places: 1, listings: 5 } });
  assert.deepEqual(await validate('\uFEFF' + JSON.stringify(sample)), {
    valid: true,
    counts: { places: 1, listings: 1 },
  });
  assert.deepEqual(await validate({ places: [], listings: [] }), {
    valid: true,
    counts: { places: 0, listings: 0 },
  });
});

test('Identify each invalid field without echoing sensitive input', async () => {
  const fixture = structuredClone(sample);
  fixture.places[0].aliases = 'trung tâm';
  fixture.places[0].lng = 181;
  fixture.listings[0].lat = -91;
  fixture.listings[0].price_vnd = -1;
  fixture.listings[0].bedrooms = 1.5;
  fixture.listings[0].size_m2 = 0;
  fixture.listings[0].price_updated_at = '2026-02-30';
  fixture.listings[0].pet_policy = '0900000000';
  delete fixture.listings[0].contact.owner_id;
  fixture.listings[0].viewing_slots = ['2026-02-30T09:00:00+07:00'];
  const result = await validate(fixture);
  assert.equal(result.valid, false);
  const paths = result.errors.map((issue) => issue.path);
  for (const path of [
    'places[0].aliases',
    'places[0].lng',
    'listings[0].lat',
    'listings[0].price_vnd',
    'listings[0].bedrooms',
    'listings[0].size_m2',
    'listings[0].price_updated_at',
    'listings[0].pet_policy',
    'listings[0].contact.owner_id',
    'listings[0].viewing_slots[0]',
  ])
    assert.ok(paths.includes(path), path);
  assert.doesNotMatch(JSON.stringify(result), /0900000000/);
});

test('Reject malformed JSON, missing arrays and wrong root types', async () => {
  for (const invalid of ['{"contact":"0900000000"', {}, [], null]) {
    const result = await validate(invalid);
    assert.equal(result.valid, false);
    assert.ok(result.errors.length);
    assert.doesNotMatch(JSON.stringify(result), /0900000000/);
  }
});

test('Report duplicate IDs within a file, allow empty viewing slots', async () => {
  const fixture = structuredClone(sample);
  fixture.places.push(fixture.places[0]);
  fixture.listings.push(fixture.listings[0]);
  const result = await validate(fixture);
  assert.equal(result.valid, false);
  assert.deepEqual(
    result.errors.map((issue) => issue.path),
    ['places[1].id', 'listings[1].id'],
  );
  const noSlots = structuredClone(sample);
  noSlots.listings[0].viewing_slots = [];
  assert.equal((await validate(noSlots)).valid, true);
});
