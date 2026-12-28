// Review approval rules, independent of storage. Ported from processReviewList and its helpers
// in apps-script/Code.gs. The caller supplies the category tree and current words, and gets back
// what to keep, ban, and add.

const { norm, parseCategoriesField, normalizeCategories } = require('./categories');


// Maps each category to its ancestors. `tree` is a list of rows: [level1, level2, level3].
function buildAncestors(tree) {
  const path = ['', '', ''];
  const map = {};
  tree.forEach((row) => {
    const levels = [norm(row[0]), norm(row[1]), norm(row[2])];
    let last = -1;
    for (let i = 0; i < 3; i++) {
      if (levels[i]) {
        path[i] = levels[i];
        for (let j = i + 1; j < 3; j++) path[j] = '';
        last = i;
      }
    }
    if (last < 0) return;
    map[path[last]] = path.slice(0, last).filter(Boolean);
  });
  return map;
}

// Known categories are every name in the tree, used to reject typos.
function knownCategories(tree) {
  const out = {};
  tree.forEach((row) => row.forEach((v) => { const c = norm(v); if (c) out[c] = true; }));
  return out;
}

// Adds each listed category plus its ancestors, sorted and de-duplicated.
function expandCategories(list, ancestors) {
  const out = {};
  list.forEach((raw) => {
    const c = norm(raw);
    if (!c) return;
    out[c] = true;
    (ancestors[c] || []).forEach((a) => { out[a] = true; });
  });
  return Object.keys(out).sort();
}

// Same order as the Sheets builder: brand, then name, then slang, else dictionary.
function typeOf(cats) {
  const order = [['brand', 'brand'], ['name', 'name'], ['slang', 'slang']];
  for (const [cat, type] of order) if (cats.includes(cat)) return type;
  return 'dictionary';
}

// Merges categories into an existing word's list, sorted and de-duplicated (string[]).
function mergeCategories(existing, cats) {
  return normalizeCategories([].concat(parseCategoriesField(existing), cats || []));
}

// Why approving this category field as it stands would be refused, or '' when it would go through.
// Worked out each time the list is read, so a flag saved before a fix does not stay on the row.
function fixReason(field, tree) {
  const all = norm(field).split(',').map(norm).filter(Boolean);
  if (!all.length) return 'add a category';
  const valid = knownCategories(tree);
  const unknown = all.filter((c) => !/^word-chain:[a-z]$/.test(c) && !valid[c]);
  return unknown.length ? 'unknown category: ' + unknown.join(', ') : '';
}

// Review row fields, in order: word, _, status, category_to_add, plural, singular.
// Returns the rows to keep in review, the words to ban, and the approved entries to write.
function processReviewRows(rows, { tree, words, banned }) {
  const validCats = knownCategories(tree);
  const ancestors = buildAncestors(tree);
  const keep = [];
  const ban = [];
  const add = []; // { word, categories, type }

  rows.forEach((r) => {
    const word = norm(r[0]);
    const status = norm(r[2]);
    const toAdd = norm(r[3]);
    // Word Chain queues a word as "word-chain:<letter>". That records where it came from and is not a
    // category: approving it adds the word to the shared dictionary.
    const picked = toAdd.split(',').map(norm).filter((c) => c && !/^word-chain:[a-z]$/.test(c));
    const unknown = picked.filter((c) => !validCats[c]);

    if (word && status === 'approve' && unknown.length) {
      keep.push(r); // typo or unknown category: stays in review for the reviewer to fix
      return;
    }
    if (word && status === 'reject') {
      // A word already in the list stays there: rejecting one category does not ban it.
      if (words[word] === undefined && !banned[word]) {
        ban.push(word);
        banned[word] = true;
      }
      return;
    }
    if (word && status === 'approve' && toAdd) {
      const cats = expandCategories(picked, ancestors);
      const forms = [word];
      if (norm(r[4])) forms.push(norm(r[4]));
      if (norm(r[5])) forms.push(norm(r[5]));
      const type = typeOf(cats);
      forms.forEach((form) => {
        if (words[form] !== undefined) {
          words[form] = { categories: mergeCategories(words[form].categories, cats), type: words[form].type };
        } else {
          const categories = normalizeCategories(cats);
          words[form] = { categories, type };
          add.push({ word: form, categories, type });
        }
      });
      return;
    }
    keep.push(r);
  });

  return { keep, ban, add, words };
}

module.exports = { processReviewRows, buildAncestors, expandCategories, typeOf, mergeCategories, knownCategories, fixReason };
