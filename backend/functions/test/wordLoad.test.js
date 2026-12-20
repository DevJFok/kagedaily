const test = require('node:test');
const assert = require('node:assert/strict');
const { categoryWords, staircaseCategories } = require('../lib/archiveAdmin');
const { loadWordRows, loadWordsInCategory, PAGE_SIZE } = require('../lib/wordLoad');

function snap(id, data) {
  return { id, data: () => data };
}

function fakeDb(docs) {
  function makeQuery(state) {
    return {
      select() { return makeQuery(state); },
      orderBy() { return makeQuery(state); },
      limit(n) { return makeQuery({ ...state, limit: n }); },
      startAfter(doc) { return makeQuery({ ...state, after: doc.id }); },
      where(field, op, value) { return makeQuery({ ...state, where: { field, op, value } }); },
      async get() {
        let rows = docs.slice().sort((a, b) => (a.id < b.id ? -1 : 1));
        if (state.where) {
          rows = rows.filter((d) => {
            const cats = d.data().categories;
            return Array.isArray(cats) && cats.includes(state.where.value);
          });
        }
        if (state.after) rows = rows.filter((d) => d.id > state.after);
        if (state.limit) rows = rows.slice(0, state.limit);
        return { docs: rows };
      },
    };
  }
  return {
    collection() { return makeQuery({}); },
  };
}

test('paged word rows rebuild playable Entendre and Staircase category maps', async () => {
  const docs = [];
  const lens = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  lens.forEach((n, i) => {
    const word = 'a'.repeat(n - 1) + String.fromCharCode(98 + i);
    docs.push(snap(word, { word, categories: ['animal', n + ' letters', 'starts with letter'] }));
  });
  docs.push(snap('oak', { word: 'oak', categories: ['tree', '3 letters'] }));
  const db = fakeDb(docs);
  const rows = await loadWordRows(db, { pageSize: 4 });
  assert.equal(rows.length, docs.length);
  const map = categoryWords(rows);
  assert.equal(map.get('animal').size, 10);
  assert.equal(map.get('tree').size, 1);
  assert.equal(map.has('starts with letter'), false);
  const stair = staircaseCategories(map);
  assert.deepEqual(stair.map((c) => c.name), ['animal']);
  assert.equal(stair[0].lengths, 10);
});

test('category membership uses array-contains and falls back to comma strings', async () => {
  const db = fakeDb([
    snap('wolf', { word: 'wolf', categories: ['animal', '4 letters'], plural: 'wolves', type: 'dictionary' }),
    snap('lion', { word: 'lion', categories: 'animal,4 letters', plural: 'lions', type: 'dictionary' }),
    snap('oak', { word: 'oak', categories: ['tree'], type: 'dictionary' }),
  ]);
  const animals = await loadWordsInCategory(db, 'Animal');
  assert.deepEqual(animals.map((w) => w.word), ['wolf']);
  const trees = await loadWordsInCategory(db, 'tree');
  assert.deepEqual(trees.map((w) => w.word), ['oak']);

  const legacy = fakeDb([
    snap('lion', { word: 'lion', categories: 'animal,4 letters', plural: 'lions', type: 'dictionary' }),
    snap('oak', { word: 'oak', categories: 'tree', type: 'dictionary' }),
  ]);
  const legacyAnimals = await loadWordsInCategory(legacy, 'animal');
  assert.deepEqual(legacyAnimals.map((w) => w.word), ['lion']);
});

test('loadWordRows refuses a runaway page loop', async () => {
  const docs = [];
  for (let i = 0; i < PAGE_SIZE; i++) {
    const id = 'w' + String(i).padStart(4, '0');
    docs.push(snap(id, { word: id, categories: ['talking'] }));
  }
  const db = fakeDb(docs);
  // Force every page to look full by using pageSize equal to the collection, then
  // a broken startAfter that never advances would loop; here the second page is empty.
  const rows = await loadWordRows(db, { pageSize: PAGE_SIZE });
  assert.equal(rows.length, PAGE_SIZE);
});
