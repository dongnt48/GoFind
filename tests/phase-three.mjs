// Use an isolated Compose project. This suite replaces the catalogue.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import test from 'node:test';

const origin = process.env.ORIGIN;
if (!origin) throw new Error('Set ORIGIN to an isolated test instance.');
const project = process.env.PHASE3_COMPOSE_PROJECT;
const baseline = '2026-12-18T09:00:00+07:00';
const later = '2026-12-21T09:00:00+07:00';
const fixture = await load('phase-three.json');
const addition = await load('phase-three-new.json');
const fullQuery = 'Tìm căn ở Bình Thạnh, tối đa 12 triệu, 2PN, nuôi mèo';

async function load(name) {
  return JSON.parse(await readFile(new URL('./fixtures/' + name, import.meta.url), 'utf8'));
}

function browser() {
  let cookie = '';
  return async (path, body, expected = body === undefined ? 200 : 201, headers = {}) => {
    const response = await fetch(origin + '/api/' + path, {
      headers: { cookie, 'Content-Type': 'application/json', ...headers },
      ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
    });
    cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    const json = await response.json();
    assert.equal(response.status, expected, `${path}: ${JSON.stringify(json)}`);
    return json;
  };
}

const clock = (visit, now = baseline) => visit('evaluation/clock', { now });
const brief = (visit) => visit('search-brief');
const replace = (visit) => visit('datasets/replace', fixture, 200, { 'X-Confirm-Replace': 'true' });

async function chat(visit, text, previous, id, status = 201) {
  const payload = { text, ...(previous && { conversationId: previous.conversationId }) };
  if (id) Object.assign(payload, { choiceId: id, choiceTurn: previous.turn });
  const result = await visit('chat', payload, status);
  if (status !== 201) return result;
  const message = result.messages[1];
  return { ...result, text: message.text, question: message.chatDetails?.question, selected: message.chatDetails?.selected_listing,
    assumptions: message.chatDetails?.assumptions, result: message.searchResult };
}

async function fresh() {
  const visit = browser();
  await clock(visit);
  return visit;
}

test('Phase 3', async (t) => {
  const admin = await fresh();
  assert.equal((await replace(admin)).inserted.listings, 2);

  await t.test('DEV-08.01 persists the brief by user and role', async () => {
    const visit = await fresh();
    const first = await chat(visit, fullQuery);
    const before = await brief(visit);
    assert.equal(first.question, undefined);
    assert.deepEqual(before.criteria.areas, {
      value: ['Bình Thạnh'], status: 'confirmed', source: 'chat',
      confirmed_at: '2026-12-18T02:00:00.000Z', updated_at: '2026-12-18T02:00:00.000Z',
    });
    assert.equal((await brief(await fresh())).criteria.budget.status, 'missing');
    await visit('evaluation/identity', { role: 'guest' });
    assert.equal((await brief(visit)).criteria.budget.status, 'missing');
    await visit('conversations/' + first.conversationId, undefined, 404);
    await visit('evaluation/identity', { role: 'renter' });
    assert.deepEqual(await brief(visit), before);
    if (project) {
      await promisify(execFile)('docker', ['compose', '-p', project, 'restart', 'backend']);
      for (let attempt = 0; attempt < 30; attempt++) {
        if (await fetch(origin + '/api/health').then(r => r.ok, () => false)) break;
        await delay(500);
      }
      await clock(visit);
      assert.deepEqual(await brief(visit), before);
    }
  });

  await t.test('DEV-08.02 controls missing, inferred, confirmed and stale', async () => {
    const visit = await fresh();
    assert.equal((await brief(visit)).criteria.budget.status, 'missing');
    const first = await chat(visit, 'Tìm căn ở Bình Thạnh, tầm 12 triệu, 2PN');
    const inferred = (await brief(visit)).criteria.budget;
    assert.equal(inferred.status, 'inferred');
    assert.equal(inferred.source, 'inference');
    assert.equal(inferred.confirmed_at, null);
    const second = await chat(visit, 'Tầm 12 triệu', first);
    assert.deepEqual((await brief(visit)).criteria.budget, inferred);
    assert.match(second.question.text, /xác nhận ngân sách/);
    await chat(visit, 'Xác nhận ngân sách', second, 'accept');
    assert.equal((await brief(visit)).criteria.budget.status, 'confirmed');
    await clock(visit, '2027-01-17T09:00:00+07:00');
    assert.equal((await brief(visit)).criteria.budget.status, 'stale');
    const stale = await chat(visit, 'Tìm nhà');
    assert.equal(stale.result.criteria.budget, null);
    await chat(visit, fullQuery);
    assert.equal((await brief(visit)).criteria.budget.status, 'confirmed');
  });

  await t.test('DEV-08.03 edits and clears individual fields and rejects old versions', async () => {
    const visit = await fresh();
    await chat(visit, fullQuery);
    const before = await brief(visit);
    const edited = await visit('search-brief', { field: 'budget', value: { value: 13_000_000, inclusive: false }, version: before.version }, 200);
    await visit('search-brief', { field: 'pet', value: null, version: before.version }, 409);
    await visit('search-brief', { field: 'areas', value: ['0901234567'], version: edited.version }, 400);
    await visit('search-brief', { field: 'pet', value: null, version: edited.version }, 200);
    const after = await brief(visit);
    assert.deepEqual(after.criteria.areas, before.criteria.areas);
    assert.deepEqual(after.criteria.bedrooms, before.criteria.bedrooms);
    assert.equal(after.criteria.budget.source, 'manual');
    assert.equal(after.criteria.budget.value.value, 13_000_000);
    assert.equal(after.criteria.pet.status, 'missing');
  });

  await t.test('DEV-09.01 resolves ordinal by display order and verifies availability after replacement', async () => {
    const visit = await fresh();
    const first = await chat(visit, fullQuery);
    assert.deepEqual(first.result.listings.map(({ id }) => id), ['P3-A', 'P3-B']);
    const second = await chat(visit, 'Căn thứ 2 đi', first);
    assert.equal(second.selected.id, 'P3-B');
    const same = await chat(visit, 'Căn đó', second);
    assert.equal(same.selected.id, 'P3-B');
    const missing = await chat(visit, 'Chọn căn P3-UNKNOWN', same);
    assert.equal(missing.selected, undefined);
    const chosen = await chat(visit, 'P3-A', missing);
    assert.equal(chosen.selected.id, 'P3-A');
    const oldBrief = await brief(visit);
    await replace(admin);
    const after = await chat(visit, 'Căn đó', chosen);
    assert.equal(after.question.kind, 'reference');
    assert.equal(after.selected, undefined);
    const saved = await brief(visit);
    assert.deepEqual(saved.criteria, oldBrief.criteria);
    assert.equal(saved.last_search_at, null);
  });

  await t.test('DEV-09.02 gives each new conversation its own references and question', async () => {
    const visit = await fresh();
    const first = await chat(visit, fullQuery);
    const selected = await chat(visit, 'Căn thứ 2', first);
    const before = await brief(visit);
    const next = await chat(visit, 'Căn đó');
    assert.notEqual(next.conversationId, first.conversationId);
    assert.equal(next.question.kind, 'reference');
    assert.deepEqual(next.question.choices, []);
    assert.deepEqual(await brief(visit), before);
    const old = await chat(visit, 'Căn đó', selected);
    assert.equal(old.selected.id, 'P3-B');
  });

  await t.test('DEV-09.03 limits new listings by remembered criteria, posted date and duplication', async () => {
    const visit = await fresh();
    await chat(visit, fullQuery);
    const original = fixture.listings[0];
    const copy = { ...original, id: 'P3-DUP', posted_at: addition.listings[0].posted_at, price_updated_at: '2026-12-20' };
    const future = { ...addition.listings[0], id: 'P3-FUTURE', address_hint: 'Căn F64', posted_at: '2026-12-22T08:00:00+07:00' };
    await admin('datasets/append', { ...addition, listings: [...addition.listings, copy, future] }, 200);
    await clock(visit, later);
    const recent = await chat(visit, 'Có căn nào mới không?');
    assert.deepEqual(recent.result.listings.map(({ id }) => id), ['P3-C']);
    assert.equal(recent.question, undefined);
    assert.match(recent.text, /1 căn mới/);
    const again = await chat(visit, 'Có căn nào mới không?');
    assert.equal(again.result.total, 0);
    assert.match(again.text, /Chưa có căn mới phù hợp/);
    const noHistory = await chat(await fresh(), 'Có căn nào mới không?');
    assert.match(noHistory.assumptions.join(' '), /Chưa có mốc/);
    await replace(admin);
  });

  await t.test('DEV-10.01 identifies missing criteria and listing references', async () => {
    const visit = await fresh();
    assert.match((await chat(visit, 'Tìm nhà')).question.text, /khu vực/);
    const booking = await chat(visit, 'Đặt lịch');
    const reference = await chat(visit, 'Căn đó');
    assert.match(booking.question.text, /đặt lịch xem căn nào/);
    assert.match(reference.question.text, /đang nhắc tới căn nào/);
    assert.match(booking.text, /chưa thực hiện đặt lịch/);
  });

  await t.test('DEV-10.02 distinguishes a vague amount from an unclear request to contact', async () => {
    const visit = await fresh();
    for (const text of ['Hơn chục triệu', 'Tầm 12–15 triệu']) {
      const response = await chat(visit, text);
      assert.equal(response.question.kind, 'ambiguous_value');
      assert.equal((await brief(visit)).criteria.budget.status, 'missing');
    }
    const search = await chat(visit, fullQuery);
    const selected = await chat(visit, 'Căn thứ 2', search);
    const contact = await chat(visit, 'Liên hệ giúp', selected);
    assert.equal(contact.question.kind, 'ambiguous_intent');
    assert.deepEqual(contact.question.choices.map(({ id }) => id), ['draft', 'view']);
    const draft = await chat(visit, 'Soạn tin nháp', contact, 'draft');
    assert.match(draft.text, /Tin nhắn nháp.*P3-B/);
    const send = await chat(visit, 'Gửi tin', draft);
    assert.match(send.text, /chưa thực hiện đặt lịch hoặc gửi tin/);
  });

  await t.test('DEV-10.03 keeps the old budget until a user resolves the conflict', async () => {
    const visit = await fresh();
    const search = await chat(visit, fullQuery);
    const conflict = await chat(visit, 'Tìm căn tối đa 15 triệu', search);
    assert.equal(conflict.question.kind, 'conflict');
    assert.match(conflict.question.text, /12 triệu.*15 triệu/);
    assert.equal(conflict.result.criteria.budget.value, 12_000_000);
    assert.equal((await brief(visit)).criteria.budget.value.value, 12_000_000);
    await chat(visit, 'Giữ tiêu chí cũ', conflict, 'keep');
    assert.equal((await brief(visit)).criteria.budget.value.value, 12_000_000);
    await chat(visit, 'Đổi sang tiêu chí mới', conflict, 'accept', 409);
    const second = await chat(visit, 'Tìm căn tối đa 15 triệu');
    const accepted = await chat(visit, 'Đổi sang tiêu chí mới', second, 'accept');
    assert.equal(accepted.result.criteria.budget.value, 15_000_000);
    assert.equal((await brief(visit)).criteria.budget.source, 'clarification');
  });

  await t.test('DEV-10.04 returns one question with real options and preserves the chosen date', async () => {
    const visit = await fresh();
    const start = await chat(visit, 'Tìm nhà');
    assert.deepEqual(start.question.choices.map(({ label }) => label), ['Bình Thạnh']);
    const area = await chat(visit, 'Bình Thạnh', start, start.question.choices[0].id);
    assert.match(area.question.text, /chi tối đa/);
    assert.deepEqual(area.question.choices.map(({ label }) => label), ['10 triệu', '11 triệu']);
    const budget = await chat(visit, '11 triệu', area, 'budget:11000000');
    assert.equal(budget.question.choices[0].id, 'bedrooms:2');
    const complete = await chat(visit, '2 phòng ngủ', budget, 'bedrooms:2');
    assert.equal(complete.question, undefined);
    const hours = await chat(visit, 'Xem căn thứ 2 vào thứ 7 này', complete);
    assert.deepEqual(hours.question.choices.map(({ label }) => label), ['09:00', '14:00']);
    assert.match(hours.question.text, /19\/12\/2026/);
    const checked = await chat(visit, '09:00', hours, hours.question.choices[0].id);
    assert.match(checked.text, /09:00 ngày 19\/12\/2026 còn trống/);
    assert.match(checked.text, /chưa thực hiện đặt lịch/);
    const reopened = await visit('conversations/' + complete.conversationId);
    assert.deepEqual(reopened.messages.at(-3).chatDetails.question, hours.question);
  });

  await t.test('DEV-10.05 explains assumptions, applies edits and waits on risky actions', async () => {
    const visit = await fresh();
    const tentative = await chat(visit, 'Tìm căn ở Bình Thạnh, tầm 12 triệu, 2PN');
    assert.match(tentative.assumptions[0], /Tạm dùng.*12 triệu.*Search Brief/);
    const before = await brief(visit);
    await visit('search-brief', { version: before.version, field: 'budget', value: { value: 10_000_000, inclusive: true } }, 200);
    await chat(visit, 'Xác nhận ngân sách', tentative, 'accept', 409);
    const updated = await chat(visit, 'Tìm nhà', tentative);
    assert.deepEqual(updated.result.listings.map(({ id }) => id), ['P3-A']);
    const viewing = await chat(visit, 'Đặt lịch xem căn đó', updated);
    assert.match(viewing.question.text, /ngày nào/);
    assert.match(viewing.text, /chưa thực hiện đặt lịch/);
  });

  await t.test('DEV-10.07 end to end across sessions, new listings and budget conflict', async () => {
    const visit = await fresh();
    const first = await chat(visit, fullQuery);
    const second = await chat(visit, 'Căn thứ 2 đi', first);
    assert.equal(second.selected.id, 'P3-B');
    const before = await brief(visit);
    await admin('datasets/append', addition, 200);
    await clock(visit, later);
    const next = await chat(visit, 'Có căn nào mới không?');
    assert.notEqual(next.conversationId, first.conversationId);
    assert.deepEqual(next.result.listings.map(({ id }) => id), ['P3-C']);
    const conflict = await chat(visit, 'Tìm nhà tối đa 15 triệu', next);
    assert.equal(conflict.question.kind, 'conflict');
    assert.deepEqual((await brief(visit)).criteria, before.criteria);
  });
});
