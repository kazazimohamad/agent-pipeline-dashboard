import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esc, fmtAge, fmtDuration, fmtMoney, fmtClock } from '../js/util.js';

test('esc turns markup into text', () => {
  assert.equal(esc('<b>R&D</b> "x"'), '&lt;b&gt;R&amp;D&lt;/b&gt; &quot;x&quot;');
  assert.equal(esc(null), '');
  assert.equal(esc(5), '5');
});
test('fmtAge', () => {
  assert.equal(fmtAge(14 * 60e3), '14 min'); assert.equal(fmtAge(2 * 3600e3), '2 h');
  assert.equal(fmtAge(3 * 86400e3), '3 d'); assert.equal(fmtAge(20e3), 'now');
});
test('fmtDuration', () => {
  assert.equal(fmtDuration(812), '812 ms'); assert.equal(fmtDuration(3800), '3.8 s');
  assert.equal(fmtDuration(125000), '2 min 5 s');
});
test('fmtMoney and fmtClock', () => {
  assert.equal(fmtMoney(0.04), '$0.04'); assert.equal(fmtMoney(12.5), '$12.50');
  assert.equal(fmtClock('2026-12-21T10:12:41+01:00'), '10:12:41');
});
