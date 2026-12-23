// Admin Word DB category browser helpers (pure).
// Tree rows come from kagedaily_categories; live word counts can be layered on from playable maps.

const { normalizeCategories, parseCategoriesField, norm } = require('./categories');
const { normCat } = require('./archiveAdmin');

function levelOf(doc) {
  if (doc && doc.level != null && Number.isFinite(Number(doc.level))) return Number(doc.level);
  const path = Array.isArray(doc && doc.path) ? doc.path.map(norm).filter(Boolean) : [];
  if (path.length) return path.length;
  return doc && doc.parent ? 2 : 1;
}

function parentOf(doc) {
  if (!doc) return null;
  if (doc.parent != null && String(doc.parent).trim() !== '') return norm(doc.parent);
  const path = Array.isArray(doc.path) ? doc.path.map(norm).filter(Boolean) : [];
  if (path.length >= 2) return path[path.length - 2];
  return null;
}

function pathOf(doc) {
  if (!doc) return [];
  if (Array.isArray(doc.path) && doc.path.some(Boolean)) {
    return doc.path.map((p) => (p == null ? '' : norm(p)));
  }
  const name = norm(doc.name);
  const parent = parentOf(doc);
  if (parent) return [parent, name, ''];
  return name ? [name, '', ''] : ['', '', ''];
}

// categoryDocs: Firestore-shaped { name, level, parent, path, word_count }.
// liveCounts: optional Map/object of category -> word count (overrides stored word_count).
function buildCategoryBrowser(categoryDocs, liveCounts) {
  const counts = liveCounts instanceof Map
    ? liveCounts
    : new Map(Object.entries(liveCounts || {}));
  const byName = new Map();

  for (const raw of categoryDocs || []) {
    if (!raw) continue;
    const name = norm(raw.name || raw.id);
    if (!name) continue;
    const stored = Number(raw.word_count);
    const live = counts.has(name) ? Number(counts.get(name)) : NaN;
    byName.set(name, {
      name,
      level: levelOf(raw),
      parent: parentOf(raw),
      path: pathOf({ ...raw, name }),
      words: Number.isFinite(live) ? live : (Number.isFinite(stored) ? stored : 0),
      children: [],
    });
  }

  // Attach children by parent pointer (and fall back to path).
  for (const node of byName.values()) {
    let parentName = node.parent;
    if (!parentName) {
      const filled = (node.path || []).filter(Boolean);
      if (filled.length >= 2) parentName = filled[filled.length - 2];
    }
    if (parentName && byName.has(parentName) && parentName !== node.name) {
      node.parent = parentName;
      byName.get(parentName).children.push({
        name: node.name,
        level: node.level,
        words: node.words,
      });
    }
  }

  for (const node of byName.values()) {
    node.children.sort((a, b) => (a.name < b.name ? -1 : 1));
  }

  return [...byName.values()].sort((a, b) => {
    if (a.level !== b.level) return a.level - b.level;
    return a.name < b.name ? -1 : 1;
  });
}

function categoryDetail(nodes, name) {
  const key = normCat(name);
  const node = (nodes || []).find((n) => n.name === key);
  if (!node) {
    return {
      name: key,
      level: null,
      parent: null,
      path: [],
      words: 0,
      children: [],
      known: false,
    };
  }
  return { ...node, children: node.children.slice(), known: true };
}

// Rich membership rows for the Word DB editor.
function wordMembershipRows(wordDocs) {
  const out = [];
  for (const w of wordDocs || []) {
    if (!w) continue;
    const word = norm(w.word || w.id);
    if (!word) continue;
    out.push({
      word,
      categories: normalizeCategories(w.categories),
      plural: norm(w.plural || ''),
      singular: norm(w.singular || ''),
      type: norm(w.type || 'dictionary') || 'dictionary',
    });
  }
  out.sort((a, b) => (a.word < b.word ? -1 : 1));
  return out;
}

// Prefer docs that list the category (array or legacy comma string).
function docsInCategory(wordDocs, category) {
  const key = normCat(category);
  if (!key) return [];
  return (wordDocs || []).filter((w) => parseCategoriesField(w && w.categories).map(normCat).includes(key));
}

module.exports = {
  buildCategoryBrowser,
  categoryDetail,
  wordMembershipRows,
  docsInCategory,
  levelOf,
  parentOf,
  pathOf,
};
