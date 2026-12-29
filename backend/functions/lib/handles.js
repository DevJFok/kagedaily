// Chosen leaderboard names are one per player, ignoring upper and lower case. handles/{name} records who has it.

// The computer players' names (assets/bots.js) are kept for them. A test keeps these lists matching.
const BOT_FIRST = ['Amber', 'Brisk', 'Copper', 'Dusty', 'Ember', 'Fable', 'Gentle', 'Hazel', 'Indigo', 'Jolly', 'Lunar', 'Maple',
  'Nimble', 'Ocean', 'Pepper', 'Quiet', 'Rusty', 'Silver', 'Tidal', 'Velvet', 'Wander', 'Zesty'];
const BOT_LAST = ['Otter', 'Falcon', 'Badger', 'Heron', 'Lynx', 'Marten', 'Puffin', 'Fox', 'Ibis', 'Koala', 'Newt', 'Owl',
  'Panda', 'Raven', 'Seal', 'Toad', 'Wren', 'Yak', 'Gecko', 'Moth'];
const BOT_NAMES = new Set();
BOT_FIRST.forEach((a) => BOT_LAST.forEach((b) => BOT_NAMES.add((a + b).toLowerCase())));

const claimPath = (handle) => `handles/${String(handle).toLowerCase()}`;

// Saves the name for this player unless someone else has it. Returns { taken } or { taken: false, entry },
// where entry is today's board row with the new name (null if they have not played today).
async function claim(db, { uid, handle, now, profilePath, entryPath, todayRows }) {
  const lower = handle.toLowerCase();
  if (BOT_NAMES.has(lower)) return { taken: true };
  if ((todayRows || []).some((r) => r.uid !== uid && String(r.name || '').toLowerCase() === lower)) return { taken: true };
  // Names saved before claims existed live only on profiles.
  for (const [field, value] of [['handle_lower', lower], ['handle', handle]]) {
    const found = await db.collection('profiles').where(field, '==', value).limit(2).get();
    if (found.docs.some((d) => d.id !== uid)) return { taken: true };
  }
  return db.runTransaction(async (tx) => {
    const claimRef = db.doc(claimPath(handle));
    const profileRef = db.doc(profilePath);
    const entryRef = db.doc(entryPath);
    const held = await tx.get(claimRef);
    if (held.exists && held.data().uid !== uid) return { taken: true };
    const profile = await tx.get(profileRef);
    const old = profile.exists ? String(profile.data().handle || '') : '';
    const oldRef = old && old.toLowerCase() !== lower ? db.doc(claimPath(old)) : null;
    const oldClaim = oldRef ? await tx.get(oldRef) : null;
    const entry = await tx.get(entryRef);
    // The old name is free again.
    if (oldClaim && oldClaim.exists && oldClaim.data().uid === uid) tx.delete(oldRef);
    tx.set(claimRef, { uid, updated_at: now });
    tx.set(profileRef, { handle, handle_lower: lower, updated_at: now }, { merge: true });
    if (!entry.exists) return { taken: false, entry: null };
    tx.set(entryRef, { name: handle, updated_at: now }, { merge: true });
    return { taken: false, entry: { ...entry.data(), name: handle, uid } };
  });
}

module.exports = { claim, claimPath, BOT_NAMES, BOT_FIRST, BOT_LAST };
