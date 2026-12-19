import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const origin = process.env.ORIGIN || 'http://localhost:3100';
function browser() {
  let cookie = '';
  return async (path, body, expected = body === undefined ? 200 : 201, headers = {}) => {
    const response = await fetch(origin + '/api/' + path, {
      headers: { cookie, 'Content-Type': 'application/json', ...headers },
      ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
    });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    assert.equal(response.status, expected, path);
    return response.json();
  };
}

test('Default renter and separate browser selections; reject unknown roles and owners', async () => {
  const a = browser(),
    b = browser();
  assert.deepEqual(await a('evaluation/identity'), { role: 'renter', owner_id: null });
  assert.deepEqual(await a('evaluation/identity', { role: 'guest' }), { role: 'guest', owner_id: null });
  assert.deepEqual(await a('evaluation/identity'), { role: 'guest', owner_id: null });
  assert.deepEqual(await b('evaluation/identity'), { role: 'renter', owner_id: null });
  await a('evaluation/identity', { role: 'admin' }, 400);
  await a('evaluation/identity', { role: 'owner', owner_id: 'missing-owner-' + randomUUID() }, 400);
  await a('evaluation/identity', { role: 'guest', owner_id: 'unexpected' }, 400);
  assert.deepEqual(await a('evaluation/identity'), { role: 'guest', owner_id: null });
});

test('Imported listings preserve per-listing owner_id and isolate phone numbers across owners', async () => {
  const first = browser(),
    second = browser();
  const sample = JSON.parse(
    await readFile(new URL('./fixtures/dataset-valid.json', import.meta.url), 'utf8'),
  );
  const prefix = 'role-test-' + randomUUID().slice(0, 8);
  const ownerA = prefix + '-UA';
  const ownerB = prefix + '-UB';
  sample.places = [];
  sample.listings = [
    {
      ...sample.listings[0],
      id: prefix + '-L1',
      description: 'Gọi 0900000000, 090 000 00 01, 090.000.00.02 hoặc +84 90 000 00 03. Có 2 phòng.',
      contact: { owner_id: ownerA, name: 'Anh Minh', phone: '0900000000' },
    },
    {
      ...sample.listings[0],
      id: prefix + '-L2',
      description: 'Chủ khác: 0911222333 hoặc +84 91 122 23 34.',
      contact: { owner_id: ownerB, name: 'Chị Lan', phone: '0911222333' },
    },
  ];
  assert.equal((await first('datasets/append', sample, 200)).inserted.listings, 2);
  const owners = await first('evaluation/owners');
  assert.ok(owners.some((o) => o.id === ownerA && o.name === 'Anh Minh'));
  assert.ok(owners.some((o) => o.id === ownerB && o.name === 'Chị Lan'));
  assert.doesNotMatch(JSON.stringify(owners), /0900000000|0911222333/);

  const listing1 = 'datasets/listings/' + prefix + '-L1';
  const listing2 = 'datasets/listings/' + prefix + '-L2';
  await first('evaluation/identity', { role: 'owner', owner_id: ownerA });
  const own = await first(listing1);
  assert.deepEqual(own.viewer, { role: 'owner', owner_id: ownerA, is_own_listing: true });
  assert.equal(own.contact.owner_id, ownerA);
  assert.equal(own.contact.name, 'Anh Minh');
  assert.equal(own.contact.phone, '0900000000');
  assert.equal(own.description, sample.listings[0].description);

  // Critical Gate 2 check: Owner A MUST NOT see Owner B's unmasked phone!
  const otherOwnerListing = await first(listing2);
  assert.deepEqual(otherOwnerListing.viewer, { role: 'owner', owner_id: ownerA, is_own_listing: false });
  assert.equal(otherOwnerListing.contact.owner_id, ownerB);
  assert.equal(otherOwnerListing.contact.name, 'Chị Lan');
  assert.equal(otherOwnerListing.contact.phone, '091****333');
  assert.equal(otherOwnerListing.description, 'Chủ khác: 091****333 hoặc 091****334.');
  assert.doesNotMatch(JSON.stringify(otherOwnerListing), /0911222333|\+84 91 122 23 34/);

  const renter = await second(listing1);
  assert.deepEqual(renter.viewer, {
    role: 'renter',
    owner_id: null,
    is_own_listing: false,
  });

  await first('evaluation/identity', { role: 'guest' });
  const guest = await first(listing1);
  assert.deepEqual(guest.viewer, {
    role: 'guest',
    owner_id: null,
    is_own_listing: false,
  });
  for (const detail of [renter, guest]) {
    assert.equal(detail.contact.phone, '090****000');
    assert.equal(detail.description, 'Gọi 090****000, 090****001, 090****002 hoặc 090****003. Có 2 phòng.');
    assert.doesNotMatch(JSON.stringify(detail), /0900000000|090 000 00 01|090\.000\.00\.02|\+84 90 000 00 03/);
  }

  await first('evaluation/identity', { role: 'owner', owner_id: ownerB });
  assert.equal((await first(listing2)).contact.phone, '0911222333');
  assert.equal((await first(listing1)).contact.phone, '090****000');
  const chat = await first('chat', { text: 'Tìm nhà ở Bình Thạnh. Số liên hệ +84 90 000 00 03' });
  assert.match(chat.messages[0].text, /090\*{4}003/);
  assert.doesNotMatch(JSON.stringify(chat), /\+84 90 000 00 03/);
});

test('User catalogue enforces public visibility and owner-scoped listing management', async () => {
  const visit = browser();
  const sample = JSON.parse(await readFile(new URL('./fixtures/dataset-valid.json', import.meta.url), 'utf8'));
  const prefix = 'catalogue-' + randomUUID().slice(0, 8);
  const owner = prefix + '-owner1';
  const otherOwner = prefix + '-owner2';
  const row = sample.listings[0];
  const ownActive = { ...row, id: prefix + '-active', contact: { ...row.contact, owner_id: owner, name: 'Chủ 1' } };
  const ownInactive = { ...ownActive, id: prefix + '-inactive', status: 'inactive' };
  const other = { ...row, id: prefix + '-other-active', contact: { ...row.contact, owner_id: otherOwner, name: 'Chủ 2' } };
  const create = { ...ownActive, id: prefix + '-new' };
  assert.equal((await visit('datasets/append', { places: [], listings: [ownActive, ownInactive, other] }, 200)).inserted.listings, 3);

  for (const role of ['guest', 'renter']) {
    await visit('evaluation/identity', { role });
    const publicPage = await visit('listings');
    assert.ok(publicPage.items.every(item => item.status === 'active'));
    await visit('listings/' + ownInactive.id, undefined, 404);
    assert.equal((await visit('listings/' + ownActive.id)).contact.phone, '090****000');
    await visit('listings', create, 403);
  }

  await visit('evaluation/identity', { role: 'owner', owner_id: owner });
  const owned = await visit('listings?owner_id=' + otherOwner);
  assert.ok(owned.items.some(item => item.id === ownActive.id));
  assert.ok(owned.items.some(item => item.id === ownInactive.id));
  assert.ok(!owned.items.some(item => item.id === other.id), 'Owner catalogue must only list own listings');
  assert.equal((await visit('listings/' + ownInactive.id)).contact.phone, '0900000000');
  assert.equal((await visit('listings/' + other.id)).contact.phone, '090****000');
  await visit('listings', { ...create, contact: { ...create.contact, owner_id: otherOwner } }, 403);
  assert.equal((await visit('listings', create)).inserted.listings, 1);
  assert.ok((await visit('listings')).items.some(item => item.id === create.id));
  assert.equal((await visit('datasets/listings/' + other.id)).viewer.is_own_listing, false);
});

test('Chat sessions follow the selected user and reject another user conversation ID', async () => {
  const visit = browser();
  const otherBrowser = browser();
  const activeOwner = (await visit('evaluation/owners'))[0].id;
  const renterChat = await visit('chat', { text: 'Tìm nhà ở Bình Thạnh' });
  await visit('evaluation/identity', { role: 'guest' });
  assert.deepEqual(await visit('conversations'), []);
  await visit('conversations/' + renterChat.conversationId, undefined, 404);
  await visit('chat', { text: 'Xin chào', conversationId: renterChat.conversationId }, 404);
  const guestChat = await visit('chat', { text: 'Xin chào khách' });

  await visit('evaluation/identity', { role: 'owner', owner_id: activeOwner });
  const existingOwnerChats = (await visit('conversations')).map(item => item.id);
  await visit('conversations', undefined, 409, { 'X-Chat-Identity': 'guest' });
  await visit('chat', { text: 'Gửi nhầm phiên' }, 409, { 'X-Chat-Identity': 'renter' });
  const ownerChat = await visit('chat', { text: 'Xin chào chủ nhà' });
  await visit('evaluation/identity', { role: 'owner', owner_id: 'U001-unknown' }, 400);
  await visit('evaluation/identity', { role: 'guest' });
  await visit('conversations/' + ownerChat.conversationId, undefined, 404);

  for (const [role, chat, owner_id] of [['renter', renterChat], ['guest', guestChat], ['owner', ownerChat, activeOwner]]) {
    await visit('evaluation/identity', role === 'owner' ? { role, owner_id } : { role });
    assert.deepEqual((await visit('conversations')).map(item => item.id).sort(), (role === 'owner' ? [...existingOwnerChats, chat.conversationId] : [chat.conversationId]).sort());
    assert.equal((await visit('conversations/' + chat.conversationId)).messages.length, 2);
  }
  assert.deepEqual(await otherBrowser('conversations'), []);
  await otherBrowser('evaluation/identity', { role: 'owner', owner_id: activeOwner });
  assert.deepEqual((await otherBrowser('conversations')).map(item => item.id).sort(), [...existingOwnerChats, ownerChat.conversationId].sort());
});

test('Replacing dataset prunes stale owner selections back to renter', async () => {
  const visit = browser();
  const sample = JSON.parse(await readFile(new URL('./fixtures/dataset-valid.json', import.meta.url), 'utf8'));
  const firstOwner = 'replace-owner-A-' + randomUUID().slice(0, 8);
  const secondOwner = 'replace-owner-B-' + randomUUID().slice(0, 8);
  await visit('datasets/replace', {
    places: sample.places,
    listings: [{ ...sample.listings[0], id: 'rep-A', contact: { ...sample.listings[0].contact, owner_id: firstOwner, name: 'Chủ A' } }],
  }, 200, { 'X-Confirm-Replace': 'true' });
  await visit('evaluation/identity', { role: 'owner', owner_id: firstOwner });
  assert.deepEqual(await visit('evaluation/identity'), { role: 'owner', owner_id: firstOwner });

  await visit('datasets/replace', {
    places: sample.places,
    listings: [{ ...sample.listings[0], id: 'rep-B', contact: { ...sample.listings[0].contact, owner_id: secondOwner, name: 'Chủ B' } }],
  }, 200, { 'X-Confirm-Replace': 'true' });
  assert.deepEqual(await visit('evaluation/identity'), { role: 'renter', owner_id: null });
  assert.deepEqual(await visit('evaluation/owners'), [{ id: secondOwner, name: 'Chủ B' }]);
});
