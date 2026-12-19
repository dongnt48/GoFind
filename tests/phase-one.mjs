// Run through Nginx so these requests exercise the same gateway as the UI.
import test from 'node:test';
import assert from 'node:assert/strict';

const origin = process.env.ORIGIN || 'http://127.0.0.1:3100';
function visitor() {
  let cookie = '';
  return async (path, payload, expected = payload ? 201 : 200) => {
    const response = await fetch(origin + '/api/' + path, {
      headers: { cookie, 'Content-Type': 'application/json' },
      ...(payload && { method: 'POST', body: JSON.stringify(payload) }),
      signal: AbortSignal.timeout(12000),
    });
    assert.equal(response.status, expected, path);
    cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return response.json();
  };
}

test('Browser identity, two turns, redaction, reload and cross-user access', async () => {
  const first = visitor(),
    second = visitor();
  assert.deepEqual(await first('conversations'), []);
  const start = await first('chat', {
    text: 'Tìm căn ở Phú Nhuận. Liên hệ +84 90 123 4567 hoặc 090.123.4567 và test@example.invalid',
  });
  assert.equal(start.mode, 'mock');
  assert.equal(start.turn, 1);
  assert.match(start.messages[1].text, /Phú Nhuận/);
  assert.equal(start.messages[0].text.match(/090\*{4}567/g)?.length, 2);
  const conversationId = start.conversationId;
  const next = await first('chat', { conversationId, text: 'Dưới 9 triệu' });
  assert.equal(next.turn, 2);
  assert.match(next.messages[1].text, /Phú Nhuận/);
  assert.match(next.messages[1].text, /9 triệu/);
  const path = 'conversations/' + conversationId;
  const state = await first(path);
  assert.deepEqual(
    state.messages.map((x) => [x.turn, x.sender]),
    [
      [1, 'user'],
      [1, 'assistant'],
      [2, 'user'],
      [2, 'assistant'],
    ],
  );
  assert.doesNotMatch(JSON.stringify(state), /090[. ]?123[. ]?4567|\+84 90 123 4567|example\.invalid/);
  assert.equal((await first('conversations'))[0].turns, 2);
  assert.deepEqual(await second('conversations'), []);
  await second(path, undefined, 404);
  await second('chat', { conversationId, text: 'xin chào' }, 404);
  const fresh = await first('chat', { text: 'Xin chào' });
  assert.notEqual(fresh.conversationId, conversationId);
  assert.equal(fresh.turn, 1);
  assert.equal((await first(path)).messages.length, 4);
});

test('Invalid inputs are rejected and do not create a conversation', async () => {
  const post = visitor();
  await post('chat', { text: '   ' }, 400);
  await post('chat', { text: 'a'.repeat(2001) }, 400);
  await post('chat', { text: 'abc', userId: 'test' }, 400);
  await post('chat', { text: 'abc', conversationId: 'invalid' }, 400);
  assert.deepEqual(await post('conversations'), []);
});
