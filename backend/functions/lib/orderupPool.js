// The item pool: every thing that can be ranked is stored once, with its facts, and a topic points at items.
//   data/pool.json     { "city:istanbul": { kind, name, attrs?, values: { urban_population: { value, display, icon? } } } }
//   data/orderup-topics.json   each topic has a kind, a measure and either `items` (pool keys, or { key, name }
//                              where the topic words the name differently) or `query` ({ where, top }).
// Other games can read the same pool. The 30-day rule compares the keys of topics, wherever they came from.
const POOL = require('../data/pool.json');
const DEFS = require('../data/orderup-topics.json').topics;

// The same thing written two ways ("Lake Baikal" and "Baikal", "Frozen II" and "Frozen 2") gets one key.
function slug(name) {
  return String(name).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/^(the|lake) /, '').replace(/ (lake|city)$/, '').replace(/ ii$/, ' 2')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
const keyOf = (kind, name) => `${kind}:${slug(name)}`;

function expand(def, pool = POOL) {
  const { kind, measure, theme, items, query, ...topic } = def;
  const made = (key, name) => {
    const entry = pool[key];
    const value = entry && entry.values[measure];
    if (!value) throw new Error(`${def.id}: no ${measure} for ${key}`);
    return { ...(value.id ? { id: value.id } : {}), name: name || entry.name, value: value.value, display: value.display, ...(value.icon ? { icon: value.icon } : {}) };
  };
  if (!query) return { ...topic, items: items.map((i) => (typeof i === 'string' ? made(i) : made(i.key, i.name))) };
  const where = Object.entries(query.where || {});
  const keys = Object.keys(pool).filter((key) => pool[key].kind === kind && pool[key].values[measure]
    && where.every(([attr, want]) => [].concat((pool[key].attrs || {})[attr]).includes(want)));
  keys.sort((a, b) => pool[b].values[measure].value - pool[a].values[measure].value);
  return { ...topic, items: keys.slice(0, query.top).map((key) => made(key)) };
}

const seedTopics = () => DEFS.map((def) => expand(def));

const KINDS = Object.fromEntries(DEFS.map((d) => [d.id, d.kind]));

// A topic's theme. Topics are their own theme unless the seed gives near-copies the same `theme`.
const THEMES = Object.fromEntries(DEFS.map((d) => [d.id, d.theme || d.id]));
const themeOf = (id) => THEMES[id] || id;

// The pool keys of a topic as played or stored. A topic made in the admin page has no kind, so its names are
// matched against every kind (cautious: it can only space topics further apart).
function topicKeys(id, names) {
  const kind = KINDS[id];
  return names.map((n) => (kind ? keyOf(kind, n) : `*:${slug(n)}`));
}

module.exports = { slug, keyOf, expand, seedTopics, topicKeys, themeOf };
