import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_STATE, createStore, encodeHash, decodeHash, toggle } from '../js/state.js';

const valid = { channels: new Set(['xing', 'indeed', 'tg_link']), nodes: new Set(['scout', 'gmail']), jobs: new Set(['j1', 'j12']) };

test('hash round trip', () => {
  const s = { filters: { range: '24h', channels: ['xing', 'indeed'], bands: ['hi', 'mid'], statuses: ['applied'], problems: true }, sel: { kind: 'job', id: 'j12' } };
  assert.deepEqual(decodeHash(encodeHash(s), valid), s);
  const n = { ...s, sel: { kind: 'node', id: 'scout' } };
  assert.deepEqual(decodeHash(encodeHash(n), valid), n);
});
test('defaults encode to nothing and decode from nothing', () => {
  assert.equal(encodeHash(DEFAULT_STATE), '');
  assert.deepEqual(decodeHash('', valid), DEFAULT_STATE);
  assert.deepEqual(decodeHash(undefined, valid), DEFAULT_STATE);
});
test('garbage in the hash falls back to defaults', () => {
  const got = decodeHash('#r=99y&c=xing,bogus&b=zz&s=nope&n=ghost&j=nope&%%%', valid);
  assert.deepEqual(got, { ...DEFAULT_STATE, filters: { ...DEFAULT_STATE.filters, channels: ['xing'] } });
});
test('store notifies once per set and keeps one selection', () => {
  const store = createStore(DEFAULT_STATE);
  let calls = 0;
  const off = store.subscribe(() => calls++);
  store.set({ sel: { kind: 'node', id: 'scout' } });
  store.set({ sel: { kind: 'job', id: 'j1' } });
  assert.equal(calls, 2);
  assert.deepEqual(store.get().sel, { kind: 'job', id: 'j1' });
  store.set({ filters: { problems: true } });
  assert.equal(store.get().filters.range, '7d');
  assert.equal(store.get().filters.problems, true);
  assert.deepEqual(store.get().sel, { kind: 'job', id: 'j1' });
  off(); store.set({ sel: null });
  assert.equal(calls, 3);
});
test('toggle', () => {
  assert.deepEqual(toggle(['a'], 'b'), ['a', 'b']);
  assert.deepEqual(toggle(['a', 'b'], 'a'), ['b']);
});
