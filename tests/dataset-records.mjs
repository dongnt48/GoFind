import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const origin = process.env.ORIGIN || 'http://127.0.0.1:3100';
const prefix = 'record-test-' + randomUUID();
const fixture = JSON.parse(
  await readFile(new URL('./fixtures/dataset-valid.json', import.meta.url), 'utf8'),
);

async function record(path, body, expected = 200) {
  const response = await fetch(origin + '/api/datasets/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  assert.equal(response.status, expected, path);
  return response.json();
}

test('List pages return only projected records and total counts', async () => {
  const summary = await record('summary');
  const listings = await record('listings?page=1');
  const places = await record('places?page=1');
  assert.equal(listings.total, summary.listings);
  assert.equal(places.total, summary.places);
  assert.ok(listings.items.length <= listings.pageSize);
  assert.ok(places.items.length <= places.pageSize);
  assert.doesNotMatch(JSON.stringify(listings), /contact_phone|contactPhone|0900000000/);
});

test('Create and view listing and place records without exposing phone values', async () => {
  const listing = {
    ...fixture.listings[0],
    id: prefix + '-listing',
    title: 'Tin kiểm thử 090 000 00 01',
    description: '0900000000, 090 000 00 01, 090.000.00.02, +84 90 000 00 03',
    contact: { ...fixture.listings[0].contact, owner_id: prefix + '-owner' },
  };
  const place = { ...fixture.places[0], id: prefix + '-place' };
  assert.equal((await record('places', place, 201)).valid, true);
  assert.equal((await record('listings', listing, 201)).valid, true);
  assert.equal((await record('places/' + encodeURIComponent(place.id))).name, place.name);
  const detail = await record('listings/' + encodeURIComponent(listing.id));
  assert.equal(detail.id, listing.id);
  assert.equal(detail.price_vnd, listing.price_vnd);
  assert.equal(detail.contact.phone, '090****000');
  assert.equal(detail.viewing_slots.length, 1);
  assert.doesNotMatch(
    JSON.stringify(detail),
    /0900000000|090 000 00 01|090\.000\.00\.02|\+84 90 000 00 03/,
  );
  assert.match(detail.description, /090\*{4}003/);
  const duplicate = await record('listings', { ...listing, title: 'Không ghi đè' }, 201);
  assert.equal(duplicate.valid, false);
  assert.equal((await record('listings/' + encodeURIComponent(listing.id))).title, detail.title);
  assert.equal(
    (await record('listings', { ...listing, id: prefix + '-invalid', price_vnd: -1 }, 201)).valid,
    false,
  );
  await record('listings/' + prefix + '-invalid', undefined, 404);
});
