import test from 'node:test';
import assert from 'node:assert/strict';
import { schedule } from './schedule.mjs';

test('shows all teams in fixture order with unanswered invitations', () => {
  assert.deepEqual(schedule('Alle', {}).map(e => e.status), ['Offen', 'Offen', 'Offen']);
});

test('answers stay with the event when switching team', () => {
  const replies = { a: 'Dabei', b: 'Abwesend' };
  assert.deepEqual(schedule('F2', replies).map(e => e.status), ['Dabei', 'Offen']);
  assert.equal(schedule('E1', replies)[0].status, 'Abwesend');
  assert.equal(schedule('Alle', { ...replies, a: 'Offen' })[0].status, 'Offen');
  assert.deepEqual(schedule('unknown', replies), []);
});
