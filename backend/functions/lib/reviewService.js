// Applies a reviewer's decision to one review document. Triggered when status changes to approve or reject,
// and also called inline from adminDecide so the admin UI gets a real result (no delayed bounce).
// Store: { getReview(id), loadTree(), getWords(forms), getBanned(word), setWord(word, data),
//          setBanned(word), clearBanned(word), deleteWord(word), updateReview(id, data) }
const { processReviewRows, knownCategories } = require('./approval');
const { normalizeCategories, parseCategoriesField } = require('./categories');

function keepReason(review, tree) {
  const status = String(review.status || '').toLowerCase();
  const toAdd = String(review.category_to_add || '').trim().toLowerCase();
  if (status === 'approve' && !toAdd) return 'approve needs at least one category';
  if (status === 'approve' && toAdd) {
    const valid = knownCategories(tree);
    const unknown = toAdd.split(',').map((c) => c.trim().toLowerCase()).filter((c) => c && !valid[c]);
    if (unknown.length) return 'unknown category: ' + unknown.join(', ');
  }
  return 'needs fix';
}

async function decideReview(store, reviewId, now) {
  const review = await store.getReview(reviewId);
  if (!review) return { handled: false, reason: 'missing' };
  const status = String(review.status || '').toLowerCase();
  // Idempotent: adminDecide applies inline; the Firestore trigger may run afterward.
  if (status === 'done') return { handled: true, result: 'already_done' };
  if (status !== 'approve' && status !== 'reject') return { handled: false, reason: 'not decided' };

  const word = String(review.word || '').trim().toLowerCase();
  const plural = String(review.plural || '').trim().toLowerCase();
  const singular = String(review.singular || '').trim().toLowerCase();
  const forms = [word, plural, singular].filter(Boolean);

  const tree = await store.loadTree();
  const before = await store.getWords(forms);
  const words = {};
  for (const f of Object.keys(before)) {
    words[f] = {
      categories: normalizeCategories(before[f].categories),
      type: before[f].type || 'dictionary',
    };
  }
  const banned = {};
  if (await store.getBanned(word)) banned[word] = true;

  const row = [word, '', status, review.category_to_add || '', plural, singular];
  const out = processReviewRows([row], { tree, words, banned });

  if (out.keep.length) {
    // Unknown category or missing category on an approve: back to pending for the reviewer to fix.
    const reason = keepReason(review, tree);
    await store.updateReview(reviewId, {
      status: 'pending', needs_fix: true, decided_at: null, decision: null, undo: null,
    });
    return { handled: true, result: 'returned', reason };
  }

  for (const w of out.ban) await store.setBanned(w);

  // Only write forms this decision created or updated (not unrelated prefetches).
  const touched = new Set(out.add.map((a) => a.word));
  for (const form of forms) {
    if (before[form] && words[form]) {
      const prev = normalizeCategories(before[form].categories).join('\0');
      const next = normalizeCategories(words[form].categories).join('\0');
      if (prev !== next || before[form].type !== words[form].type) touched.add(form);
    }
  }
  for (const form of touched) {
    if (words[form]) await store.setWord(form, words[form]);
  }

  const created = out.add.map((a) => a.word);
  const restored = {};
  const types = {};
  for (const form of Object.keys(before)) {
    restored[form] = normalizeCategories(before[form].categories);
    types[form] = before[form].type || 'dictionary';
  }

  const undo = {
    word,
    banned: out.ban.includes(word),
    created,
    restored,
    types,
  };

  await store.updateReview(reviewId, {
    status: 'done',
    needs_fix: false,
    decided_at: now,
    decision: status,
    undo,
  });
  return { handled: true, result: status === 'approve' ? 'approved' : 'rejected' };
}

// Reverses a recent approve/reject so the review is pending again.
async function undoReview(store, reviewId) {
  const review = await store.getReview(reviewId);
  if (!review) return { ok: false, error: 'no such review' };
  const status = String(review.status || '').toLowerCase();
  const decision = String(review.decision || status || '').toLowerCase();

  // Decision written but not yet applied (or trigger still mid-flight): just reopen.
  if (status === 'approve' || status === 'reject') {
    await store.updateReview(reviewId, {
      status: 'pending',
      decided_at: null,
      decided_by: null,
      decision: null,
      undo: null,
      needs_fix: false,
    });
    return { ok: true };
  }

  if (status !== 'done') return { ok: false, error: 'nothing to undo' };
  const u = review.undo || {};
  const word = String(u.word || review.word || '').trim().toLowerCase();

  if (decision === 'reject' || u.banned) {
    if (word && store.clearBanned) await store.clearBanned(word);
  }

  if (decision === 'approve' || (u.created && u.created.length) || (u.restored && Object.keys(u.restored).length)) {
    for (const form of u.created || []) {
      if (store.deleteWord) await store.deleteWord(form);
    }
    // Forms that already existed: put previous categories back. Skip ones we just deleted as "created".
    const createdSet = new Set(u.created || []);
    for (const [form, cats] of Object.entries(u.restored || {})) {
      if (createdSet.has(form)) continue;
      await store.setWord(form, {
        categories: parseCategoriesField(cats),
        type: (u.types && u.types[form]) || 'dictionary',
      });
    }
  }

  await store.updateReview(reviewId, {
    status: 'pending',
    decided_at: null,
    decided_by: null,
    decision: null,
    undo: null,
    needs_fix: false,
  });
  return { ok: true };
}

module.exports = { decideReview, undoReview };
