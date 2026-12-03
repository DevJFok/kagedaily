// Gives one account the admin claim used by the staging review page.
// Run from backend/functions with Application Default Credentials. The account must have signed in once.
// Usage: node scripts/grant-admin.js someone@example.com
const admin = require('firebase-admin');

const PROJECT_ID = 'swift-implement-516522-s8';

async function main() {
  const email = process.argv[2];
  if (!email) throw new Error('usage: node scripts/grant-admin.js <email>');
  admin.initializeApp({ projectId: PROJECT_ID });
  const user = await admin.auth().getUserByEmail(email);
  await admin.auth().setCustomUserClaims(user.uid, { ...(user.customClaims || {}), admin: true });
  console.log(JSON.stringify({ project: PROJECT_ID, granted: email }));
}

main().catch((e) => { console.error(e.message || e); process.exit(1); });
