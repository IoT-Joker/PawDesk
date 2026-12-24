'use strict';
const assert = require('node:assert/strict');
global.window = global;
require('../web/layers.js');
require('../web/art.js');
require('../web/dance.js');
assert.ok(global.PawDance, 'dance animation is bundled');
const {pose, coat, duration} = PawDance;
assert.equal(duration, 8);
assert.deepEqual(pose(0), pose(duration));
assert.equal(pose(0).paws[0].y < pose(0).paws[1].y, true);
assert.equal(pose(.5).paws[0].y > pose(.5).paws[1].y, true);
for (const t of [3, 3.5]) {
  const [left, right] = pose(t).paws;
  assert.ok(Math.abs(right.x-left.x-22)<.01 && Math.abs(right.y-left.y)<3, 'clap');
}
for (const t of [4, 7]) {
  assert.ok(pose(t).jump >= 29 && pose(t).joy === 1, 'smiling hop');
  assert.equal(pose(t, true).jump, 0);
}
let prev = pose(0);
for (let i=1; i<=duration*120; i++) {
  const next = pose(i/120);
  for (const side of [0,1]) {
    const a=prev.paws[side], b=next.paws[side];
    assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<14, 'continuous wrist trajectories');
    assert.ok(Math.hypot(b.ax,b.ay)>20, 'wrists stay clear of the shoulders during claps');
    assert.ok(b.ff>=0 && b.ff<=1);
  }
  prev=next;
}
const book = require('../web/vectors/cats.json');
const original=JSON.stringify(book);
assert.equal(PawArt.cats.length,15);
for (const {id} of PawArt.cats) {
  const {arms, happy} = coat(book,id);
  assert.equal(arms.length,2);
  for (const {fill,edge} of arms) {
    assert.ok(typeof fill==='string' || ['linear','pattern'].includes(fill[0]), id);
    assert.equal(edge[0],'linear');
  }
  assert.ok(PawLayers.images[id+'-blink']);
  assert.equal(happy.ops.filter(r=>r[0]==='quadraticCurveTo' && r[2]===-14).length,2,id);
}
assert.equal(JSON.stringify(book),original,'ordinary blink and paw layers are unchanged');
console.log('Dance OK: 15 coats, 30 paws, smiles, reaches, claps, hops, reduced motion and 8 s seam.');
