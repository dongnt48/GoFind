import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// These tests deliberately replace the entire dataset. Point them at a disposable Compose project.
const origin = process.env.ORIGIN;
if (!origin) throw new Error('Set ORIGIN to the URL of an isolated test instance.');
const sample = JSON.parse(
  await readFile(new URL('../tests/fixtures/dataset-valid.json', import.meta.url), 'utf8'),
);
const fixture = (suffix) => {
  const dataset = structuredClone(sample);
  dataset.places[0].id += suffix;
  dataset.listings[0].id += suffix;
  dataset.listings[0].contact.owner_id += suffix;
  return dataset;
};

async function request(path, { body, confirm = false, expected = 200 } = {}) {
  const response = await fetch(origin + '/api/datasets/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      ...(confirm && { 'X-Confirm-Replace': 'true' }),
    },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  assert.equal(response.status, expected, path);
  return response.json();
}

test('Replace requires explicit confirmation and removes the previous dataset', async () => {
  const before = await request('summary');
  await request('replace', { body: fixture('-unconfirmed'), expected: 400 });
  assert.deepEqual(await request('summary'), before);

  const old = fixture('-old');
  await request('replace', { body: old, confirm: true });
  const additional = fixture('-additional');
  await request('append', { body: additional });
  assert.deepEqual(await request('summary'), { places: 2, listings: 2, viewingSlots: 2 });

  const next = fixture('-next');
  const result = await request('replace', { body: next, confirm: true });
  assert.equal(result.valid, true);
  assert.deepEqual(result.removed, { places: 2, listings: 2, viewingSlots: 2 });
  assert.deepEqual(result.inserted, { places: 1, listings: 1, viewingSlots: 1 });
  assert.deepEqual(result.totals, { places: 1, listings: 1, viewingSlots: 1 });
  assert.doesNotMatch(JSON.stringify(result), /0900000000|contact_phone|description/);
  const appended = await request('append', { body: old });
  assert.deepEqual(appended.inserted, { places: 1, listings: 1, viewingSlots: 1 });
});

test('Invalid replacement preserves existing rows and valid empty arrays clear the dataset', async () => {
  const original = fixture('-preserve');
  await request('replace', { body: original, confirm: true });
  const before = await request('summary');
  const invalid = fixture('-invalid');
  invalid.listings[0].price_vnd = -1;
  for (const body of [invalid, '{invalid', {}]) {
    const result = await request('replace', { body, confirm: true });
    assert.equal(result.valid, false);
    assert.deepEqual(await request('summary'), before);
  }
  const duplicate = await request('append', { body: original });
  assert.equal(duplicate.skipped.listings, 1);
  const clear = await request('replace', { body: { places: [], listings: [] }, confirm: true });
  assert.deepEqual(clear.totals, { places: 0, listings: 0, viewingSlots: 0 });
});
