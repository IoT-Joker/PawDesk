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

const { images, keys, game } = window.PawLayers;
const { cats } = window.PawArt;
const labels = require('../src/menu-labels.json').zh.breeds;
assert.equal(cats.length, 15);
assert.deepEqual(Object.fromEntries(cats.map(cat => [cat.id, cat.name])), labels);
for (const { id } of cats) {
  for (const pose of ['body', 'tail', 'face', 'blink', 'leftlook', 'rightlook', 'down', 'left', 'right',
    ...Array.from({ length: 7 }, (_, n) => 'pose' + n)]) {
    assert.ok(images[id + '-' + pose], id + '-' + pose);
  }
}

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
