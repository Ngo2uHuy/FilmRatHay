import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMessage, topicForRoom } from '../public/assets/chat.js';

test('chat rejects oversized/invalid payloads and isolates rooms', () => {
  const message = { v: 1, id: '1', client: 'a', name: 'An', text: 'Xin chào 🍿', at: 1 };
  assert.equal(parseMessage(message).text, 'Xin chào 🍿');
  assert.equal(parseMessage({ ...message, text: 'x'.repeat(241) }), null);
  assert.equal(parseMessage({ ...message, v: 2 }), null);
  assert.notEqual(topicForRoom('film:1', 'example.test'), topicForRoom('film:2', 'example.test'));
  assert.notEqual(topicForRoom('film:1', 'example.test'), topicForRoom('film:1', 'other.test'));
  assert.ok(Number.isFinite(parseMessage({ ...message, at: 1e100 }).at));
});
