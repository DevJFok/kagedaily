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

// Edit an existing word's membership / forms. Does not create a new primary word.
// body: { word, addCategories?, removeCategories?, plural?, singular?, type? }
// - addCategories: known names; ancestors expanded then merged
// - removeCategories: exact names removed (ancestors not auto-removed)
// - plural/singular: when provided (including empty string), update primary fields; non-empty
//   forms are also ensured as sibling docs with the resulting category set
function prepareWordEdit(body, { tree, existingWords }) {
  const { word, plural: pluralIn, singular: singularIn } = parseWordForms(body);
  if (!word || !/^[a-z]+$/.test(word)) {
    return { ok: false, error: 'word must be letters only' };
  }

  const existing = existingWords || {};
  const current = existing[word];
  if (!current) return { ok: false, error: 'word not in database: ' + word };

  const addRequested = parseCategoriesField(body.addCategories != null ? body.addCategories : body.add_categories);
  const removeRequested = parseCategoriesField(
    body.removeCategories != null ? body.removeCategories : body.remove_categories
  );

  const validCats = knownCategories(tree || []);
  const unknownAdd = addRequested.filter((c) => !validCats[c]);
  if (unknownAdd.length) {
    return { ok: false, error: 'unknown category: ' + unknownAdd.join(', ') };
  }
  // Removals may name playable tags not in the tree (e.g. "9 letters"); allow any non-empty id.

  const ancestors = buildAncestors(tree || []);
  let cats = normalizeCategories(current.categories);
  if (addRequested.length) {
    cats = mergeCategories(cats, expandCategories(addRequested, ancestors));
  }
  if (removeRequested.length) {
    const drop = new Set(removeRequested);
    cats = cats.filter((c) => !drop.has(c));
  }

  const hasPluralField = Object.prototype.hasOwnProperty.call(body || {}, 'plural');
  const hasSingularField = Object.prototype.hasOwnProperty.call(body || {}, 'singular');
  const plural = hasPluralField ? pluralIn : norm(current.plural || '');
  const singular = hasSingularField ? singularIn : norm(current.singular || '');
  if (plural && !/^[a-z]+$/.test(plural)) return { ok: false, error: 'plural must be letters only' };
  if (singular && !/^[a-z]+$/.test(singular)) return { ok: false, error: 'singular must be letters only' };

  const type = norm(body.type) || current.type || typeOf(cats);
  const writes = [];

  writes.push({
    word,
    categories: cats,
    type,
    created: false,
    ...(hasPluralField || plural ? { plural: plural || null } : {}),
    ...(hasSingularField || singular ? { singular: singular || null } : {}),
  });

  // Keep linked plural/singular docs aligned with the primary membership when those forms are set.
  const forms = [...new Set([plural, singular].filter(Boolean))];
  forms.forEach((form) => {
    if (form === word) return;
    if (existing[form]) {
      writes.push({
        word: form,
        categories: normalizeCategories(cats),
        type: existing[form].type || type,
        created: false,
      });
    } else if (hasPluralField || hasSingularField) {
      writes.push({
        word: form,
        categories: normalizeCategories(cats),
        type,
        created: true,
      });
    }
  });

  return {
    ok: true,
    value: {
      word,
      plural: plural || '',
      singular: singular || '',
      categories: cats,
      type,
      writes,
      created: writes.some((w) => w.created),
      merged: true,
      removed: removeRequested,
      added: addRequested,
    },
  };
}

module.exports = { prepareManualWord, prepareWordEdit, parseWordForms };
