'use strict';
// Drive the actual poses and all drawing branches without a desktop or input hook.
const assert=require('node:assert/strict');
global.window=global;
global.PawTracks={};
global.Path2D=class{constructor(d){assert(!/NaN|Infinity/.test(d))}};
require('../web/motion.js');
require('../web/loaf.js');

const idle=PawMotion.base(),original=structuredClone(idle),typing=PawMotion.base();
typing.paws[0].x=153;typing.paws[0].y=349;
let pose,phase,paints,letters,mirror;
const stack=[];
function finite(...args){
  for(const value of args)if(typeof value==='number')assert(Number.isFinite(value));
}
const c=new Proxy({
  globalAlpha:1,
  save(){stack.push(this.globalAlpha)},
  restore(){assert(stack.length);this.globalAlpha=stack.pop()},
  getTransform(){return {a:mirror?-1:1}},
  fill(){paints++},
  fillText(text){letters.push(text)}
},{get:(o,k)=>k in o?o[k]:finite});
global.PawArt={
  rear(ctx,id,p){assert.equal(phase++,0);pose=p},
  front(ctx,id,p){assert.equal(phase++,2);assert.equal(p,pose)}
};
const board={name:'test',caps:[[155,350,15,6,'A'],[276,350,15,6,'K']]};
function frame(act,dt,p=idle,layout=board){
  phase=paints=0;letters=[];
  act.step(dt,p);
  act.draw(c,'calico',()=>{assert.equal(phase++,1);return layout});
  assert.equal(phase,3);assert.equal(stack.length,0);assert.equal(c.globalAlpha,1);
  assert(!JSON.stringify(pose).includes('null'));
  assert.deepEqual(idle,original);
}
assert.throws(()=>PawLoaf.create('missing'));
assert.deepEqual(PawLoaf.kinds,['key','phone','fish']);
for(const kind of PawLoaf.kinds){
  const act=PawLoaf.create(kind);
  let count=0,prop=false,moving=false;
  while(!act.done){
    assert(++count<=8*60,'Interlude did not finish');
    frame(act,1/60);
    prop||=paints>0;
    moving||=pose.paws.some((v,i)=>Math.abs(v.y-idle.paws[i].y)>24)
  }
  assert(count>=5*60&&prop&&moving);assert.deepEqual(pose,idle);
  // Each input sample can interrupt again. It must not extend the recoil.
  for(const at of [0,2.6]){
    const caught=PawLoaf.create(kind);
    frame(caught,at);
    for(let i=0;i<7;i++){
      caught.interrupt();frame(caught,.05,typing);
      assert.deepEqual(pose.paws,typing.paws);
      if(i===0)assert(!caught.done)
    }
    assert(caught.done);assert.deepEqual(pose,typing);
  }
}
for(mirror of [false,true]){
  const key=PawLoaf.create('key');
  frame(key,2.4);assert.deepEqual(letters,['K']);
  for(const layout of [{...board,name:'test-plain'},{}]){
    frame(key,.1,idle,layout);assert.deepEqual(letters,[]);assert(paints>0)
  }
}
console.log('Loaf: keycap, phone and snack, natural return, uninterrupted typing during recoil, mirrored and plain boards');
