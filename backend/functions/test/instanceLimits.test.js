const test = require('node:test');
const assert = require('node:assert');
const { maxInstancesFor, projectId, STAGING_PROJECT } = require('../lib/instanceLimits');

test('production and unknown projects keep the configured maxInstances', () => {
  assert.strictEqual(maxInstancesFor(10, { GCLOUD_PROJECT: 'kagedaily' }), 10);
  assert.strictEqual(maxInstancesFor(3, {}), 3);
});

test('staging caps maxInstances to a fifth, minimum 1', () => {
  const env = { GCLOUD_PROJECT: STAGING_PROJECT };
  assert.strictEqual(maxInstancesFor(10, env), 2);
  assert.strictEqual(maxInstancesFor(5, env), 1);
  assert.strictEqual(maxInstancesFor(3, env), 1);
  assert.strictEqual(maxInstancesFor(2, env), 1);
});

test('staging is detected from FIREBASE_CONFIG too', () => {
  const env = { FIREBASE_CONFIG: JSON.stringify({ projectId: STAGING_PROJECT }) };
  assert.strictEqual(maxInstancesFor(10, env), 2);
});

test('projectId prefers GCLOUD_PROJECT then GCP_PROJECT then FIREBASE_CONFIG', () => {
  assert.strictEqual(projectId({ GCLOUD_PROJECT: 'a', GCP_PROJECT: 'b' }), 'a');
  assert.strictEqual(projectId({ GCP_PROJECT: 'b' }), 'b');
  assert.strictEqual(projectId({ FIREBASE_CONFIG: JSON.stringify({ projectId: 'c' }) }), 'c');
  assert.strictEqual(projectId({}), '');
});
