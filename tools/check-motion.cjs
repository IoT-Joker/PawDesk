// Deterministic synthetic events. No desktop or hardware access is required.
'use strict';
const assert = require('node:assert/strict');
global.window = global;
require('../web/layers.js');
require('../web/tracks.js');
require('../web/motion.js');
const prefs = {scale:1, mirrorMode:false, showKeyBubbles:true};
const board = {caps:PawLayers.keys['board-us'], lang:'us'};
const sim = new PawMotion.Desk(0);
const frame = (t, keys=[], extra={}) => sim.feed({
  capLights:keys, cursor:{x:360,y:160}, buttons:[], pulses:[], ...extra
},prefs,board,t);
const close = (got,expected,tol=.01) => assert.ok(Math.abs(got-expected)<=tol, got+' vs '+expected);
let elapsed = -10;
function until(t) {
  while(elapsed<t)sim.tick(elapsed+=10,.01,prefs,board);
  return sim.p;
}
frame(0);
until(30);
frame(40,[43]);
until(70);
frame(80);
const tap=until(120);
close(tap.paws[1].x,340.18);
close(tap.paws[1].y,345.28);
close(tap.head.y,2.455);
assert.ok(tap.paws[0].y<310);
assert.equal(sim.taps.size,1);
until(170);
assert.equal(sim.taps.size,0);
assert.ok(until(590).ready>.99);
assert.ok(until(920).ready<.25);
frame(930,[51,43]);
const pair=until(1160);
close(pair.paws[0].x,210.8,.05);
close(pair.paws[1].x,342.58,.05);
frame(1170,[43],{systemPrivacy:true});
const masked=until(1170);
assert.equal(sim.down.size+sim.taps.size+sim.bubbles.length,0);
assert.deepEqual(masked.paws.map(h=>h.y),[322,323]);
frame(1180);
until(1200);
frame(1210,[],{cursor:{x:550,y:20}});
const held=until(1340);
close(held.paws[0].x,held.mouse.x);
close(held.paws[0].y,held.mouse.y-5);
assert.ok(until(1900).grip>.99);
assert.ok(until(2200).grip<.01);
assert.equal(until(26400).sleep,true);
frame(26410,[43]);assert.equal(until(26410).sleep,false);
for(const [key,track] of Object.entries(PawTracks.rigs)) {
  const [from,to]=key.split('-');
  for(let ms=0;ms<1870;ms+=7){
    const {p}=PawMotion.transfer(from,to,ms);
    assert.ok(p.paws.every(q=>Number.isFinite(q.x)&&Number.isFinite(q.y)));
  }
  assert.equal(PawMotion.transfer(from,to,1870),null);
}
for(const scale of [.4,.75,1,1.4]){
  assert.deepEqual(PawMotion.swapPose(-8,scale),PawMotion.swapPose(0,scale),'first frame predates artwork readiness');
  const duel=PawMotion.swapPose(3120,scale);
  close(duel.resident[0]-duel.visitor[0],229);
  for(const ms of [480,1550,3120,6000,7190,7450,8120,9540]){
    const pose=PawMotion.swapPose(ms,scale);
    assert.deepEqual(PawMotion.swapPose(ms,scale),pose,'repeatable frame '+ms+' at '+scale);
  }
  assert.equal(PawMotion.swapPose(7220,scale).resident,null);
  close(PawMotion.swapPose(9510,scale).visitor[0],231);
  assert.equal(PawMotion.swapPose(9880,scale),null);
}
for(const style of ['classic','snow','arcade']){
  const pad=new PawMotion.Pad();
  for(let i=0;i<120;i++)pad.update({connected:true,a:true},style,.016,i*16,false);
  assert.ok(pad.p.paws.every(q=>Number.isFinite(q.x)&&Number.isFinite(q.y)));
}
const mixer=new PawMotion.Mixer();
for(let i=0;i<32;i++){
  const beat={playing:true,beat:true,bpm:120,bass:.54,energy:.83,mid:.3,high:.6};
  mixer.beat(beat);
  for(let j=0;j<30;j++)mixer.update(beat,1/60,false);
  assert.ok(mixer.p.paws.every(q=>Number.isFinite(q.x)&&Number.isFinite(q.y)));
}
console.log('OK: taps, chords, privacy, grip, wake, 6 transitions, 4 scales, 3 pads and DJ');
