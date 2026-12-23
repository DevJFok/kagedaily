const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puzzles = require('./puzzles.js');
const daily = require('./daily.js');

test('presidents-v1 is daily pack with Trump → Obama → Roosevelt', () => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'puzzles.json'), 'utf8'));
  puzzles.setStore(data);
  const pack = puzzles.getPackById('presidents-v1');
  assert.ok(pack);
  assert.equal(pack.theme.name, 'President');
  assert.deepEqual(pack.subjects.map((s) => s.id), [
    'donald-trump',
    'barack-obama',
    'theodore-roosevelt',
  ]);
  const resolved = daily.resolveDaily(puzzles, '2026-12-10');
  assert.equal(resolved.pack.id, 'presidents-v1');
  assert.equal(resolved.missing, false);
});

test('all eighteen president pack images exist', () => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'puzzles.json'), 'utf8'));
  puzzles.setStore(data);
  const pack = puzzles.getPackById('presidents-v1');
  pack.subjects.forEach((subject) => {
    subject.images.forEach((img) => {
      const file = path.join(__dirname, img.src);
      assert.ok(fs.existsSync(file), file);
      assert.ok(img.variance, 'missing variance on ' + img.src);
    });
  });
});

test('shared golf card is person-neutral labeled Golf course', () => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'puzzles.json'), 'utf8'));
  puzzles.setStore(data);
  const pack = puzzles.getPackById('presidents-v1');
  const golf = pack.subjects[0].images[0];
  assert.equal(golf.variance, 'golf');
  assert.equal(golf.label, 'Golf course');
  assert.doesNotMatch(golf.label, /Trump National/i);
});

test('seed catalog covers 18 president variances plus dated milestones', () => {
  const catalog = JSON.parse(fs.readFileSync(
    path.join(__dirname, '..', 'seed', 'gallery-image-catalog.json'),
    'utf8'
  ));
  const presidents = catalog.filter((e) => e.set === 'presidents-v1');
  const milestones = catalog.filter((e) => e.set === 'milestones-v1');
  assert.equal(presidents.length, 18);
  assert.equal(milestones.length, 10);
  assert.ok(catalog.length >= 28);
  const golf = catalog.find((e) => e.variance === 'golf');
  assert.ok(golf);
  assert.equal(golf.label, 'Golf course');
  assert.ok(golf.id.trump && golf.id.obama);
  assert.match(golf.sourceUrl, /Fairway_\(golf\)/);
  assert.doesNotMatch(golf.sourceUrl, /Trump_National/);
  catalog.forEach((e) => {
    assert.ok(e.storagePath, e.variance);
    assert.ok(e.date, 'missing date on ' + e.variance);
    assert.match(String(e.date), /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(['day', 'month', 'year', 'circa'].includes(e.datePrecision), e.variance);
    assert.ok(fs.existsSync(path.join(__dirname, '..', e.localPath)), e.localPath);
  });
});

test('presidents-v1 supplies pack and subject fun facts for end popup', () => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'puzzles.json'), 'utf8'));
  puzzles.setStore(data);
  const pack = puzzles.getPackById('presidents-v1');
  assert.ok(pack.funFact && pack.funFact.length > 40);
  assert.match(pack.funFact, /Trump/i);
  assert.match(pack.funFact, /Obama/i);
  assert.match(pack.funFact, /Roosevelt|teddy bear/i);
  pack.subjects.forEach((s) => {
    assert.ok(s.funFact && s.funFact.length > 10, s.id + ' funFact');
  });
});

test('obama and roosevelt judgment A orders are niche → popular', () => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'puzzles.json'), 'utf8'));
  puzzles.setStore(data);
  const pack = puzzles.getPackById('presidents-v1');
  const obama = pack.subjects[1].images.map((i) => path.basename(i.src));
  const tr = pack.subjects[2].images.map((i) => path.basename(i.src));
  assert.deepEqual(obama, [
    'obama-uchicago-law.jpg',
    'obama-harvard-law.jpg',
    'obama-basketball.jpg',
    'obama-chicago.jpg',
    'obama-nobel.jpg',
    'obama-campaign.jpg',
  ]);
  assert.deepEqual(tr, [
    'roosevelt-panama.jpg',
    'roosevelt-nps.jpg',
    'roosevelt-rough-riders.jpg',
    'roosevelt-bull-moose.jpg',
    'roosevelt-pince-nez.jpg',
    'roosevelt-teddy-bear.jpg',
  ]);
});
