// Firestore adapters for intake and decisions. Uses the function's own identity.
const admin = require('firebase-admin');
const { parseCategoriesField, normalizeCategories } = require('./categories');

if (!admin.apps.length) admin.initializeApp();

function db() {
  return admin.firestore();
}

function createIntakeStore() {
  const firestore = db();
  return {
    async getCap(key, date) {
      const snap = await firestore.doc(`intake_caps/${key}_${date}`).get();
      return snap.exists ? Number(snap.data().count || 0) : 0;
    },
    async addCap(key, date, n) {
      await firestore.doc(`intake_caps/${key}_${date}`).set(
        { count: admin.firestore.FieldValue.increment(n), updated_at: new Date() },
        { merge: true }
      );
    },
    async knownWithCategories(word, cats) {
      const snap = await firestore.doc(`kagedaily_words/${word}`).get();
      if (!snap.exists) return false;
      const have = parseCategoriesField(snap.data().categories);
      return parseCategoriesField(cats).every((c) => have.includes(c));
    },
    async isBanned(word) {
      return (await firestore.doc(`kagedaily_banned/${word}`).get()).exists;
    },
    async hasPendingReview(word, cats) {
      const snap = await firestore.collection('kagedaily_reviews')
        .where('word', '==', word).where('categories', '==', cats).limit(1).get();
      return !snap.empty;
    },
    // One document per day: { words: { "<game>|<word>": times } }.
    async tallyRefused(date, refused) {
      const words = {};
      for (const r of refused) words[`${r.game}|${r.word}`] = (words[`${r.game}|${r.word}`] || 0) + 1;
      for (const key of Object.keys(words)) words[key] = admin.firestore.FieldValue.increment(words[key]);
      await firestore.doc(`kagedaily_refused/${date}`).set({ words, date }, { merge: true });
    },
    // The most refused words over the last `days` days.
    async topRefused(days, limit) {
      const snap = await firestore.collection('kagedaily_refused').orderBy('date', 'desc').limit(days).get();
      const total = {};
      snap.docs.forEach((d) => Object.entries(d.data().words || {}).forEach(([k, n]) => { total[k] = (total[k] || 0) + Number(n || 0); }));
      const rows = Object.entries(total).map(([k, count]) => ({ game: k.split('|')[0], word: k.split('|')[1], count }))
        .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word));
      return { days: snap.size, total: rows.reduce((s, r) => s + r.count, 0), words: rows.slice(0, limit) };
    },
    async writeReviews(rows) {
      const batch = firestore.batch();
      rows.forEach((r) => {
        const ref = firestore.collection('kagedaily_reviews').doc();
        batch.set(ref, { ...r, category_to_add: '', plural: '', singular: '' });
      });
      await batch.commit();
    },
  };
}

function createDecisionStore() {
  const firestore = db();
  return {
    async getReview(id) {
      const snap = await firestore.doc(`kagedaily_reviews/${id}`).get();
      return snap.exists ? snap.data() : null;
    },
    async loadTree() {
      const snap = await firestore.collection('kagedaily_categories').get();
      return snap.docs.map((d) => d.data().path || ['', '', '']);
    },
    async getWords(forms) {
      const out = {};
      await Promise.all(forms.map(async (w) => {
        const snap = await firestore.doc(`kagedaily_words/${w}`).get();
        if (snap.exists) {
          out[w] = {
            categories: normalizeCategories(snap.data().categories),
            type: snap.data().type || 'dictionary',
          };
        }
      }));
      return out;
    },
    async getBanned(word) {
      return (await firestore.doc(`kagedaily_banned/${word}`).get()).exists;
    },
    async setWord(word, data) {
      await firestore.doc(`kagedaily_words/${word}`).set(
        { word, categories: normalizeCategories(data.categories), type: data.type, approved_at: new Date() },
        { merge: true }
      );
    },
    async setBanned(word) {
      await firestore.doc(`kagedaily_banned/${word}`).set({ word, banned_at: new Date() }, { merge: true });
    },
    async clearBanned(word) {
      await firestore.doc(`kagedaily_banned/${word}`).delete();
    },
    async deleteWord(word) {
      await firestore.doc(`kagedaily_words/${word}`).delete();
    },
    async updateReview(id, data) {
      await firestore.doc(`kagedaily_reviews/${id}`).set(data, { merge: true });
    },
  };
}

module.exports = { createIntakeStore, createDecisionStore };
