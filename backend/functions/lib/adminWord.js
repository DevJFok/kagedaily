// Manual admin word writes into the shared kagedaily_words DB (Entendre + Staircase).
// Mirrors approve: expand categories through the tree, merge into existing docs, write plural/singular forms.

const {
  expandCategories, knownCategories, mergeCategories, typeOf, buildAncestors,
} = require('./approval');
const { norm, parseCategoriesField, normalizeCategories } = require('./categories');

function parseWordForms(body) {
  body = body || {};
  const word = norm(body.word);
  const plural = norm(body.plural);
  const singular = norm(body.singular);
  return { word, plural, singular };
}

// Pure validation + planned writes. existingWords: { [form]: { categories, type } }.
// tree: category path rows from kagedaily_categories (same as review approve).
function prepareManualWord(body, { tree, existingWords }) {
  const { word, plural, singular } = parseWordForms(body);
  if (!word || !/^[a-z]+$/.test(word)) {
    return { ok: false, error: 'word must be letters only' };
  }
  if (plural && !/^[a-z]+$/.test(plural)) {
    return { ok: false, error: 'plural must be letters only' };
  }
  if (singular && !/^[a-z]+$/.test(singular)) {
    return { ok: false, error: 'singular must be letters only' };
  }

  const requested = parseCategoriesField(body.categories);
  if (!requested.length) return { ok: false, error: 'pick at least one category' };

  const validCats = knownCategories(tree || []);
  const unknown = requested.filter((c) => !validCats[c]);
  if (unknown.length) {
    return { ok: false, error: 'unknown category: ' + unknown.join(', ') };
  }

  const ancestors = buildAncestors(tree || []);
  const cats = expandCategories(requested, ancestors);
  const type = norm(body.type) || typeOf(cats);
  const forms = [...new Set([word, plural, singular].filter(Boolean))];
  const existing = existingWords || {};
  const writes = [];

  forms.forEach((form) => {
    if (existing[form]) {
      writes.push({
        word: form,
        categories: mergeCategories(existing[form].categories, cats),
        type: existing[form].type || type,
        created: false,
      });
    } else {
      writes.push({
        word: form,
        categories: normalizeCategories(cats),
        type,
        created: true,
      });
    }
  });

  // Attach plural/singular metadata on the primary word doc when provided.
  const primary = writes.find((w) => w.word === word);
  if (primary) {
    if (plural) primary.plural = plural;
    if (singular) primary.singular = singular;
  }

  return {
    ok: true,
    value: {
      word,
      plural: plural || '',
      singular: singular || '',
      categories: normalizeCategories(cats),
      type,
      writes,
      created: writes.some((w) => w.created),
      merged: writes.some((w) => !w.created),
    },
  };
}

module.exports = { prepareManualWord, parseWordForms };
