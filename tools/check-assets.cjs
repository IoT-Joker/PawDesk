// Run with Node.js. The renderer itself only uses the embedded WebView.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
global.window = {};
require('../web/layers.js');
global.PawLayers = window.PawLayers;
require('../web/art.js');
require('../web/tracks.js');
global.PawTracks = window.PawTracks;
require('../web/motion.js');
const { frames, rigs, stand, hands } = PawTracks;

const { images, keys, game } = window.PawLayers;
const { cats } = window.PawArt;
const labels = require('../src/menu-labels.json').zh.breeds;
assert.equal(cats.length, 15);
assert.deepEqual(Object.fromEntries(cats.map(cat => [cat.id, cat.name])), labels);
const vectors = name => JSON.parse(fs.readFileSync(path.join(root, 'web', 'vectors', name + '.json'), 'utf8'));
const shared = vectors('shared');
const paws = vectors('paws');
const coats = vectors('cats');
const gear = vectors('gear');
// Never ship stale device artwork after a cap, layout or controller edit.
const generated = require('./draw-gear.cjs');
assert.deepEqual(Object.keys(generated.items).sort(),
  Object.keys(images).filter(name => images[name].src.startsWith('gear/')).sort());
assert.ok(JSON.stringify(gear) === JSON.stringify(generated), 'Run node tools/draw-gear.cjs');
function checkPose(ids, book, common = null) {
  assert.ok(ids.length);
  let depth = 0;
  for (const i of ids) {
    // A coat uses negative indices only in the two-actor library.
    const op = common && i < 0 ? book.ops[-1 - i] : (common || book.ops)[i];
    assert.ok(Number.isInteger(i) && op && typeof op[0] === 'string');
    if (op[0] === 'save') depth++;
    if (op[0] === 'restore') assert.ok(--depth >= 0);
  }
  assert.equal(depth, 0);
}

for (const [role, times] of Object.entries(frames.times)) {
  assert.ok(times.every((t, i) => !i || t > times[i - 1]), role);
  times.forEach((t, i) => assert.equal(window.PawMotion.poseIndex(times, t), i));
}
for (const { id } of cats) {
  for (const pose of ['body', 'tail', 'face', 'blink', 'leftlook', 'rightlook', 'down', 'left', 'right']) {
    assert.ok(images[id + '-' + pose], id + '-' + pose);
  }
  assert.equal(paws.items[id].length, 48);
  for (const shape of paws.items[id]) checkPose(shape, paws);
  const book = vectors('actors/' + id);
  for (const [role, times] of Object.entries(frames.times)) {
    assert.equal(book[role].length, times.length);
    for (const frame of book[role]) checkPose(frame, book, shared);
  }
}
assert.equal(stand.length, 989);
assert.equal(Object.keys(rigs).length, 6);
for (const track of Object.values(rigs)) {
  assert.equal(track.length, 187);
  assert.ok(track.every(row => row.length >= 24 && row.every(Number.isFinite)));
}
for (const mapping of Object.values(hands)) assert.match(mapping, /^[01]{102}$/);

for (const [name, layer] of Object.entries(images)) {
  assert.ok(/^[a-z0-9-]+\/[a-z0-9-]+$/i.test(layer.src), name);
  const book = layer.src.startsWith('gear/') ? gear : coats;
  checkPose(book.items[name], book);
  const [, , w, h] = layer.rect;
  assert.ok(w > 0 && h > 0 && layer.rect.every(Number.isFinite), name);
}

for (const layout of ['us', 'gb', 'es', 'fr', 'de', 'ja', 'ko', 'ru', 'uk']) {
  for (const suffix of ['', '-pad']) {
    const name = 'board-' + layout + suffix;
    assert.ok(images[name] && images[name + '-mirror'], name);
    assert.ok(keys[name].slice(0, 78).filter(Boolean).length === 78, name);
    for (const cap of keys[name].filter(Boolean)) {
      assert.ok(cap.slice(0, 4).every(Number.isFinite), name);
    }
  }
}
for (const [slot, label] of [[43, 'A'], [51, 'L'], [70, '空格'], [77, '→']]) {
  assert.equal(keys['board-us'][slot][4], label);
}
for (const style of ['classic', 'snow', 'arcade']) {
  assert.ok(images['pad-' + style] && game[style].rStick && game[style].lStick, style);
}
for (const file of ['handover', 'crisp', 'g502', 'mx-clear', 'mx-blue', 'mahjong']) {
  const bytes = fs.readFileSync(path.join(root, 'web', 'sound', file + '.wav'));
  assert.equal(bytes.toString('ascii', 8, 12), 'WAVE', file);
}
console.log('OK', {
  cats: cats.length,
  layers: Object.keys(images).length,
  layouts: Object.keys(keys).length,
  curledPaws: cats.length * 48,
  handoverPoses: cats.length * (frames.times.resident.length + frames.times.visitor.length)
});
