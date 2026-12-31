const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

test('a browser without 3D graphics gets a message before any round can start', () => {
  const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
  const boot = app.slice(app.indexOf('function boot()'));
  assert.ok(boot.indexOf('if (!has3D())') < boot.indexOf('bind();'));
  assert.match(app, /This game needs 3D graphics/);
});
