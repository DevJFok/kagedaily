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
  sha256Hex,
  writePublishedSnapshot,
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

test('writePublishedSnapshot writes a hashed gzip file and a tiny pointer', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'words-pub-'));
  const out = path.join(dir, 'dict', 'words.json');
  const payload = buildWordPayload(
    [{ word: 'oak', categories: ['tree', '3 letters'], plural: 'oaks', singular: null }],
    [{ word: 'nope' }]
  );
  const first = writePublishedSnapshot(out, payload);
  const json = fs.readFileSync(out);
  assert.strictEqual(first.hash, sha256Hex(json));
  assert.strictEqual(first.pointer.hash, first.hash);
  assert.strictEqual(first.pointer.words, 1);
  assert.strictEqual(first.pointer.bans, 1);
  assert.strictEqual(first.pointer.bytes, first.gzipBytes);
  assert.strictEqual(first.pointer.file, '/dict/words.' + first.hash + '.json.gz');
  const pointer = JSON.parse(fs.readFileSync(first.pointerPath, 'utf8'));
  assert.deepStrictEqual(pointer, first.pointer);
  assert.ok(first.pointerBytes < 400);
  const unzipped = zlib.gunzipSync(fs.readFileSync(first.gzipPath));
  assert.deepStrictEqual(JSON.parse(unzipped.toString('utf8')), payload);
  fs.writeFileSync(path.join(dir, 'dict', 'words.' + 'a'.repeat(64) + '.json.gz'), 'old');
  const second = writePublishedSnapshot(out, payload);
  assert.strictEqual(second.hash, first.hash);
  assert.ok(!fs.existsSync(path.join(dir, 'dict', 'words.' + 'a'.repeat(64) + '.json.gz')));
  assert.ok(fs.existsSync(second.gzipPath));
});
