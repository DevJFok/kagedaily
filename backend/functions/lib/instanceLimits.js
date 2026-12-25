// Cloud Run reserves CPU for every function's maxInstances, and a rolling update briefly holds the old and new
// revision together. The staging project's regional CPU quota is small, so staging caps each function at a
// fifth of the production value (never below 1). Production keeps the numbers written in index.js.
const STAGING_PROJECT = 'swift-implement-516522-s8';
const PROD_PROJECT = 'kagedaily';

function projectId(env) {
  if (env.GCLOUD_PROJECT) return env.GCLOUD_PROJECT;
  if (env.GCP_PROJECT) return env.GCP_PROJECT;
  try { return JSON.parse(env.FIREBASE_CONFIG || '{}').projectId || ''; } catch (e) { return ''; }
}

function maxInstancesFor(n, env = process.env) {
  return projectId(env) === STAGING_PROJECT ? Math.max(1, Math.ceil(n / 5)) : n;
}

module.exports = { maxInstancesFor, projectId, STAGING_PROJECT, PROD_PROJECT };
