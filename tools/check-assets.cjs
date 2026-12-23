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
for (const { id } of cats) {
  for (const pose of ['body', 'tail', 'face', 'blink', 'leftlook', 'rightlook', 'down', 'left', 'right']) {
    assert.ok(images[id + '-' + pose], id + '-' + pose);
  }
  const sheet = fs.readFileSync(path.join(root, 'web', 'animation', id, 'curl.webp'));
  assert.equal(sheet.readUIntLE(24, 3) + 1, 1200, id);
  assert.equal(sheet.readUIntLE(27, 3) + 1, 2048, id);
  for (const [role, times] of Object.entries(frames.times)) {
    assert.ok(times.every((t, i) => !i || t > times[i - 1]), role);
    for (let i = 0; i < Math.ceil(times.length / frames.count); i++) {
      const file = path.join(root, 'web', 'animation', id, role[0] + i + '.webp');
      const bytes = fs.readFileSync(file);
      assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', file);
      assert.equal(bytes.toString('ascii', 12, 16), 'VP8X', file);
      assert.ok(bytes[20] & 16, 'missing alpha in ' + file);
      assert.equal(bytes.readUIntLE(24, 3) + 1, frames.tile * 4, file);
      assert.equal(bytes.readUIntLE(27, 3) + 1, frames.tile * 4, file);
    }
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
  const bytes = fs.readFileSync(path.join(root, 'web', 'layers', layer.src + '.png'));
  assert.equal(bytes.readUInt32BE(0), 0x89504e47, name);
  const [, , w, h] = layer.rect;
  assert.ok(w > 0 && h > 0 && layer.rect.every(Number.isFinite), name);
  assert.ok(Math.abs(bytes.readUInt32BE(16) - w * 2.5) < 1, name);
  assert.ok(Math.abs(bytes.readUInt32BE(20) - h * 2.5) < 1, name);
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
console.log('OK', { cats: cats.length, layers: Object.keys(images).length, layouts: Object.keys(keys).length });
