'use strict';
const assert=require('node:assert/strict');
global.window=global;
require('../web/loaf.js');
require('../web/play.js');

// Time is monotonic in milliseconds. Long absences belong to sleep, not play.
for(const random of [0,.5,.99999]){
  const scheduler=new PawPlay.Breaks(()=>random);
  const wait=9000+random*6000;
  assert(!scheduler.due(wait-1,0));assert(scheduler.due(wait,0));
  assert(!scheduler.due(wait,wait-100));assert(!scheduler.due(17000,0));
  scheduler.pick(wait);
  assert(!scheduler.due(wait+50,0));
  const next=wait+45000+random*45000;
  assert(!scheduler.due(next-1,next-16000));
  assert(scheduler.due(next,next-16000));
  assert(!scheduler.due(next,next-17000));
}
// Interleave clicks and idle picks. Each independent bag exhausts all acts.
const auto=new PawPlay.Breaks(()=>.5),manual=new PawPlay.Breaks(()=>.5);
const expected=new Set(PawLoaf.kinds);
let previous,now=0;
for(let round=0;round<12;round++){
  const seen=new Set();
  for(let i=0;i<expected.size;i++){
    now+=100000;
    const automatic=auto.pick(now);
    const kind=manual.pick(now+100);
    assert.notEqual(kind,previous);
    seen.add(kind);previous=kind;
    assert.equal(kind,automatic)
  }
  assert.deepEqual(seen,expected)
}
console.log('Play: idle window, cooldown, independent shuffled rounds, no consecutive repeat');
