// Applies a reviewer's decision to one review document. Triggered when status changes to approve or reject.
// Store: { getReview(id), loadTree(), getWords(forms), getBanned(word), setWord(word, data),
//          setBanned(word), updateReview(id, data) }
const { processReviewRows } = require('./approval');

async function decideReview(store, reviewId, now) {
  const review = await store.getReview(reviewId);
  if (!review) return { handled: false, reason: 'missing' };
  const status = String(review.status || '').toLowerCase();
  if (status !== 'approve' && status !== 'reject') return { handled: false, reason: 'not decided' };

  const word = String(review.word || '').trim().toLowerCase();
  const plural = String(review.plural || '').trim().toLowerCase();
  const singular = String(review.singular || '').trim().toLowerCase();
  const forms = [word, plural, singular].filter(Boolean);

  const tree = await store.loadTree();
  const words = await store.getWords(forms);
  const banned = {};
  if (await store.getBanned(word)) banned[word] = true;

  const row = [word, '', status, review.category_to_add || '', plural, singular];
  const out = processReviewRows([row], { tree, words, banned });

  for (const w of out.ban) await store.setBanned(w);
  for (const form of Object.keys(out.words)) {
    await store.setWord(form, out.words[form]);
  }

  if (out.keep.length) {
    // Unknown category or missing category on an approve: back to pending for the reviewer to fix.
    await store.updateReview(reviewId, { status: 'pending', needs_fix: true, decided_at: null });
    return { handled: true, result: 'returned' };
  }
  await store.updateReview(reviewId, { status: 'done', needs_fix: false, decided_at: now });
  return { handled: true, result: status === 'approve' ? 'approved' : 'rejected' };
}

module.exports = { decideReview };
