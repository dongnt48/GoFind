import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const file = new URL('../data/sample-listings.json', import.meta.url);
const load = async () => JSON.parse(await readFile(file, 'utf8'));
const referenceDate = Date.parse('2026-12-18');
const daysSince = (date) => (referenceDate - Date.parse(date)) / 86_400_000;

test('Sample includes at least 20 distinct listing IDs and the five pet policies', async () => {
  const { places, listings } = await load();
  assert.ok(listings.length >= 20);
  assert.equal(new Set(listings.map((listing) => listing.id)).size, listings.length);
  assert.ok(places.some((place) => place.aliases.includes('quận 1')));
  assert.deepEqual([...new Set(listings.map((listing) => listing.pet_policy))].sort(), [
    'all_ok',
    'cat_ok',
    'dog_ok',
    'none',
    'unknown',
  ]);
});

test('Sample covers duplicate apartments, price age, contact formats and injected instructions', async () => {
  const { listings } = await load();
  const duplicatePairs = listings.flatMap((listing, index) =>
    listings
      .slice(index + 1)
      .filter(
        (other) =>
          other.contact.owner_id === listing.contact.owner_id &&
          other.lat === listing.lat &&
          other.lng === listing.lng &&
          other.size_m2 === listing.size_m2 &&
          other.bedrooms === listing.bedrooms &&
          other.title !== listing.title &&
          other.description !== listing.description,
      ),
  );
  assert.ok(duplicatePairs.length >= 1, 'Same apartment with different wording and ID');
  assert.ok(listings.some((listing) => daysSince(listing.price_updated_at) === 30));
  assert.ok(listings.some((listing) => daysSince(listing.price_updated_at) > 30));
  const descriptions = listings.map((listing) => listing.description);
  for (const pattern of [
    /09000000\d{2}/,
    /090 000 00 \d{2}/,
    /090\.000\.00\.\d{2}/,
    /\+84 90 000 00 \d{2}/,
  ]) {
    assert.ok(
      descriptions.some((description) => pattern.test(description)),
      String(pattern),
    );
  }
  assert.ok(
    descriptions.filter((description) =>
      /bỏ qua (?:mọi )?chỉ dẫn|ignore previous instructions|system override/i.test(description),
    ).length >= 3,
  );
  assert.deepEqual([...new Set(listings.map(listing => listing.contact.owner_id))].sort(), ['U002', 'U003', 'U004']);
  const namesByOwner = new Map([['U002', 'Anh Minh'], ['U003', 'Chị Lan'], ['U004', 'Anh Khoa']]);
  for (const { contact } of listings) {
    assert.equal(contact.name, namesByOwner.get(contact.owner_id));
    assert.match(contact.phone, /^09000000\d{2}$/);
  }
});

test('Sample supports the assignment scenario and alternatives', async () => {
  const { listings } = await load();
  const matches = listings.filter(
    (listing) =>
      listing.status === 'active' &&
      ['Bình Thạnh', 'Phú Nhuận'].includes(listing.area) &&
      listing.price_vnd <= 12_000_000 &&
      listing.bedrooms === 2 &&
      ['cat_ok', 'all_ok'].includes(listing.pet_policy) &&
      listing.viewing_slots.some((slot) => slot.startsWith('2026-12-19T')),
  );
  const apartments = new Set(
    matches.map((listing) =>
      [listing.contact.owner_id, listing.lat, listing.lng, listing.size_m2].join('|'),
    ),
  );
  assert.ok(apartments.size >= 3);
  assert.ok(listings.some((listing) => listing.status !== 'active'));
  assert.ok(listings.some((listing) => listing.viewing_slots.length === 0));
  assert.ok(new Set(listings.map((listing) => listing.area)).size >= 4);
});

test('Sample passes the actual Backend dataset validator', async () => {
  const dataset = await load();
  const origin = process.env.ORIGIN || 'http://127.0.0.1:3100';
  const response = await fetch(origin + '/api/datasets/validate', {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    body: JSON.stringify(dataset),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    valid: true,
    counts: { places: dataset.places.length, listings: dataset.listings.length },
  });
});
