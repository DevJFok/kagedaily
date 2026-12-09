const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validateIncrement, incrementWord, readPopularity, dayDocId,
} = require('../lib/staircasePopularity');

function memoryStore() {
  const docs = new Map();
  return {
    docs,
    doc(path) {
      return {
        path,
        async get() {
          const data = docs.get(path);
          return { exists: !!data, data: () => (data ? { ...data } : undefined), id: path.split('/').pop() };
        },
      };
    },
    async runTransaction(fn) {
      const tx = {
        async get(ref) { return ref.get(); },
        set(ref, data) { docs.set(ref.path, { ...(docs.get(ref.path) || {}), ...data }); },
      };
      return fn(tx);
    },
    async list(prefix) {
      const out = [];
      const base = prefix.endsWith('/') ? prefix : prefix + '/';
      for (const [path, data] of docs) {
        if (!path.startsWith(base)) continue;
        const rest = path.slice(base.length);
        if (rest.includes('/')) continue;
        out.push({ id: rest, data });
      }
      return out;
    },
  };
}

test('validateIncrement rejects bad input', () => {
  assert.equal(validateIncrement({ date: 'bad', category: 'color', word: 'red', deviceKey: 'd1' }).ok, false);
  assert.equal(validateIncrement({ date: '2026-12-08', category: 'color', word: 'RED!', deviceKey: 'd1' }).ok, false);
  assert.equal(validateIncrement({ date: '2026-12-08', category: 'color', word: 'red', deviceKey: '' }).ok, false);
});

test('dayDocId is slash-free', () => {
  assert.equal(dayDocId('2026-12-08', 'movie title'), '2026-12-08__movie_title');
});

test('incrementWord counts once per device and aggregates across devices', async () => {
  const store = memoryStore();
  const now = new Date('2026-12-08T12:00:00Z');
  const a = await incrementWord(store, {
    date: '2026-12-08', category: 'color', word: 'red', deviceKey: 'devA', now,
  });
  assert.equal(a.status, 200);
  assert.equal(a.body.count, 1);
  assert.equal(a.body.added, 1);

  const dup = await incrementWord(store, {
    date: '2026-12-08', category: 'color', word: 'red', deviceKey: 'devA', now,
  });
  assert.equal(dup.body.duplicate, true);
  assert.equal(dup.body.count, 1);

  const b = await incrementWord(store, {
    date: '2026-12-08', category: 'color', word: 'red', deviceKey: 'devB', now,
  });
  assert.equal(b.body.count, 2);
  assert.equal(b.body.added, 1);

  const read = await readPopularity(store, { date: '2026-12-08', category: 'color' });
  assert.equal(read.body.counts.red, 2);
});
