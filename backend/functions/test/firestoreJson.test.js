const test = require('node:test');
const assert = require('node:assert');
const { encode, decode } = require('../lib/firestoreJson');

class Timestamp {
  constructor(seconds, nanoseconds) { this.seconds = seconds; this.nanoseconds = nanoseconds; }
  toDate() { return new Date(this.seconds * 1000); }
}

test('timestamps survive the file round trip', () => {
  const doc = { word: 'peru', categories: ['country'], approved_at: new Timestamp(100, 5), plural: null };
  const back = decode(JSON.parse(JSON.stringify(encode(doc))), Timestamp);
  assert.ok(back.approved_at instanceof Timestamp);
  assert.deepStrictEqual(back, doc);
});

test('unknown value types stop the run', () => {
  class Ref {}
  assert.throws(() => encode({ r: new Ref() }), /unsupported/);
});
