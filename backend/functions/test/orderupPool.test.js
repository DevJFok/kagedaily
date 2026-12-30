const test = require('node:test');
const assert = require('node:assert');
const POOL = require('../data/pool.json');
const { slug, keyOf, expand, seedTopics, topicKeys } = require('../lib/orderupPool');
const { validTopic, topicsForDate, nearestClash, historyEntry } = require('../lib/orderupService');

const topics = seedTopics().map((t, i) => ({ ...t, seq: i + 1 }));
const byId = (id) => topics.find((t) => t.id === id);
const addDays = (date, n) => new Date(Date.parse(date + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

test('every topic builds from the pool and every pool key matches its name', () => {
  topics.forEach((t) => assert.ok(validTopic(t), t.id));
  Object.entries(POOL).forEach(([key, e]) => assert.equal(key, keyOf(e.kind, e.name)));
});

test('the same thing written two ways is one item', () => {
  assert.equal(slug('Lake Baikal'), slug('Baikal'));
  assert.equal(slug('Frozen II'), slug('Frozen 2'));
});

test('a topic can be a filter over the pool', () => {
  const pool = Object.fromEntries([['Istanbul', 'Europe', 15], ['Paris', 'Europe', 11], ['Cairo', 'Africa', 22], ['Rome', 'Europe', 4]]
    .map(([name, continent, value]) => [keyOf('city', name), { kind: 'city', name, attrs: { continent }, values: { urban_population: { value, display: `${value}M` } } }]));
  const t = expand({ id: 'x', title: 'Europe', kind: 'city', measure: 'urban_population', query: { where: { continent: 'Europe' }, top: 2 } }, pool);
  assert.deepEqual(t.items.map((i) => i.name), ['Istanbul', 'Paris']);
});

test('automatic days keep a theme from repeating an item, and a figure from showing twice close together', () => {
  const history = [];
  for (let n = 0; n < 120; n++) {
    const date = addDays('2027-02-01', n);
    const [t] = topicsForDate(topics, date, null, history);
    assert.equal(nearestClash(t, date, history), Infinity, `${date} ${t.id}`);
    history.push(historyEntry(date, [t]));
  }
});

test('the same theme rests its items for 30 days', () => {
  const history = [historyEntry('2027-01-01', [byId('country-population')])];
  assert.equal(nearestClash(byId('country-population'), '2027-01-30', history), 29);
  assert.equal(nearestClash(byId('country-population'), '2027-01-31', history), Infinity);
});

test('another theme may use the same things the next day, unless it shows the same figure', () => {
  const history = [historyEntry('2027-01-01', [byId('country-population')])];
  assert.equal(nearestClash(byId('country-area'), '2027-01-02', history), Infinity);
  const films = [historyEntry('2027-01-01', [byId('highest-grossing-films')])];
  assert.equal(nearestClash(byId('animated-films'), '2027-01-03', films), 2);
  assert.equal(nearestClash(byId('animated-films'), '2027-01-04', films), Infinity);
});

test('a topic made in the admin page is matched by its item names', () => {
  assert.ok(topicKeys('made-in-admin', ['Germany'])[0].startsWith('*:'));
});

test('an admin pick still wins over the rule', () => {
  const history = [historyEntry('2027-01-01', [byId('country-population')])];
  assert.equal(topicsForDate(topics, '2027-01-02', ['country-area'], history)[0].id, 'country-area');
});

test('every topic gets a turn within a year', () => {
  const history = [];
  const ran = new Set();
  for (let n = 0; n < 365; n++) {
    const date = addDays('2027-02-01', n);
    const [t] = topicsForDate(topics, date, null, history.slice(-400));
    ran.add(t.id);
    history.push(historyEntry(date, [t]));
  }
  assert.deepEqual(topics.filter((t) => !ran.has(t.id)).map((t) => t.id), []);
});
