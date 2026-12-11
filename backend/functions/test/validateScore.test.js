const test = require('node:test');
const assert = require('node:assert/strict');
const { validateScore } = require('../lib/validateScore');

const good = { date: '2026-12-02', category_a: 'food', category_b: 'animal', score: 4200, mode: 'daily' };

test('accepts a normal daily score and forces room 00001', () => {
  const r = validateScore({ ...good, room_number: '12345' });
  assert.equal(r.ok, true);
  assert.equal(r.value.room, '00001');
  assert.equal(r.value.category_a, 'food');
});

test('rejects a non-ISO date', () => {
  assert.equal(validateScore({ ...good, date: '12/02/2026' }).ok, false);
});

test('rejects bad categories; length tags are allowed', () => {
  assert.equal(validateScore({ ...good, category_a: 'food 2' }).ok, false);
  assert.equal(validateScore({ ...good, category_b: '' }).ok, false);
  assert.equal(validateScore({ ...good, category_a: '9 letters', category_b: 'food' }).ok, true);
  assert.equal(validateScore({ ...good, category_a: '11 or more letters', category_b: 'animal' }).ok, true);
});

test('rejects scores out of range or not numeric', () => {
  assert.equal(validateScore({ ...good, score: -1 }).ok, false);
  assert.equal(validateScore({ ...good, score: 100001 }).ok, false);
  assert.equal(validateScore({ ...good, score: 'abc' }).ok, false);
});

test('rejects unknown modes', () => {
  assert.equal(validateScore({ ...good, mode: 'hack' }).ok, false);
});

test('room mode requires a 5-digit room that is not 00001', () => {
  const base = { ...good, mode: 'room' };
  assert.equal(validateScore({ ...base, room_number: '' }).ok, false);
  assert.equal(validateScore({ ...base, room_number: '00001' }).ok, false);
  assert.equal(validateScore({ ...base, room_number: '4821' }).ok, false);
  assert.equal(validateScore({ ...base, room_number: '04821' }).ok, true);
});

test('truncates uid and request_id', () => {
  const r = validateScore({ ...good, uid: 'u'.repeat(200), request_id: 'r'.repeat(100) });
  assert.equal(r.value.uid.length, 128);
  assert.equal(r.value.request_id.length, 64);
});
