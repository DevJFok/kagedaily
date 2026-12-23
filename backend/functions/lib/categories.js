// Word-list category membership helpers.
// Canonical shape: sorted unique array of lowercase category id strings
// (same idea as Gallery multi-value membership — array when no per-key weights).
// Readers still accept legacy comma-separated strings during migration.

function norm(v) {
  return String(v == null ? '' : v).trim().toLowerCase();
}

// Accepts an array, a comma-separated string, or empty/missing values.
function parseCategoriesField(raw) {
  if (Array.isArray(raw)) return raw.map(norm).filter(Boolean);
  return String(raw || '').split(',').map(norm).filter(Boolean);
}

// Canonical storage / API value: sorted unique ids.
function normalizeCategories(raw) {
  return [...new Set(parseCategoriesField(raw))].sort();
}

function categoriesEqual(a, b) {
  return normalizeCategories(a).join('\0') === normalizeCategories(b).join('\0');
}

// Decode categories from a Firestore REST document fields map (string or arrayValue).
function fieldCategories(fields, key = 'categories') {
  const f = fields && fields[key];
  if (!f) return [];
  if (f.arrayValue && Array.isArray(f.arrayValue.values)) {
    return normalizeCategories(
      f.arrayValue.values.map((v) => (v && v.stringValue != null ? v.stringValue : ''))
    );
  }
  if (f.stringValue != null) return normalizeCategories(f.stringValue);
  return [];
}

module.exports = {
  norm,
  parseCategoriesField,
  normalizeCategories,
  categoriesEqual,
  fieldCategories,
};
