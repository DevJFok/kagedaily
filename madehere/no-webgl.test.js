const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const no3d = require('./no3d.js');

test('a browser without 3D graphics gets the help screen before any round can start', () => {
  const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
  const boot = app.slice(app.indexOf('function boot()'));
  assert.ok(boot.indexOf('if (!has3D())') < boot.indexOf('bind();'));
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  assert.ok(html.indexOf('src="no3d.js"') > 0 && html.indexOf('src="no3d.js"') < html.indexOf('src="app.js'));
});

test('each visitor is shown the steps for their own device first', () => {
  const ua = {
    ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1',
    android: 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36',
    chrome: 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/130.0 Safari/537.36',
    edge: 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/130.0 Safari/537.36 Edg/130.0',
    firefox: 'Mozilla/5.0 (Windows NT 10.0; rv:130.0) Gecko/20100101 Firefox/130.0',
    safari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
  };
  for (const [id, value] of Object.entries(ua)) assert.equal(no3d.detect(value, 0), id);
  assert.equal(no3d.detect(ua.safari, 5), 'ios');
  assert.equal(no3d.detect('something else', 0), '');
  assert.deepEqual(no3d.GUIDES.map((g) => g.id).sort(), Object.keys(ua).sort());
});
