const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const {
  wordsFromDocs,
  bansFromDocs,
  snapshotCounts,
  assertSnapshot,
  writeSnapshot,
} = require('../lib/wordSnapshot');
const { buildWordPayload } = require('../lib/wordPayload');

test('REST word docs become the same payload shape as the live API', () => {
  const words = wordsFromDocs([
    {
      id: 'acacia',
      fields: {
        word: { stringValue: 'acacia' },
        categories: { arrayValue: { values: [{ stringValue: 'plants' }, { stringValue: '6 letters' }] } },
        plural: { stringValue: 'acacias' },
      },
    },
  ]);
  const bans = bansFromDocs([{ id: 'asd', fields: { word: { stringValue: 'asd' } } }]);
  const payload = buildWordPayload(words, bans);
  assert.deepStrictEqual(payload.wordRows[1], [['6 letters', 'plants'], 'acacia', 'approved', 'acacias', '']);
  assert.deepStrictEqual(payload.blockRows, [['word'], ['asd']]);
  assert.deepStrictEqual(snapshotCounts(payload), { words: 1, bans: 1 });
});

test('assertSnapshot refuses a short or malformed dump', () => {
  assert.throws(() => assertSnapshot({ wordRows: [['category']], blockRows: [['word']] }, { minWords: 2 }), /below 2/);
  assert.throws(() => assertSnapshot({ wordRows: [] }, { minWords: 1 }), /missing wordRows/);
  const payload = buildWordPayload([{ word: 'oak', categories: ['tree'] }], []);
  assert.deepStrictEqual(assertSnapshot(payload, { minWords: 1 }), { words: 1, bans: 0 });
});

test('writeSnapshot writes compact JSON the games can parse', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'words-snap-'));
  const out = path.join(dir, 'dict', 'words.json');
  const payload = buildWordPayload(
    [{ word: 'oak', categories: ['tree', '3 letters'], plural: 'oaks', singular: null }],
    [{ word: 'nope' }]
  );
  const written = writeSnapshot(out, payload);
  const parsed = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.deepStrictEqual(parsed, payload);
  assert.ok(written.bytes > 0);
  assert.ok(written.gzipBytes > 0);
  assert.strictEqual(written.gzipPath, '');
  const withGz = writeSnapshot(out, payload, { gzipFile: true });
  const unzipped = zlib.gunzipSync(fs.readFileSync(withGz.gzipPath));
  assert.deepStrictEqual(JSON.parse(unzipped.toString('utf8')), payload);
});
