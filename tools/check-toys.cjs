'use strict';
// Exercise real simulation and draw calls without a WebView or a desktop.
const assert=require('node:assert/strict');
global.window=global;
global.Path2D=class{constructor(d){assert(!/NaN|Infinity/.test(d))}};
global.PawTracks={};
require('../web/motion.js');
require('../web/toys.js');
const seed=PawMotion.base(),original=JSON.stringify(seed);
const point=(x,y)=>({x,y}),center=r=>({x:r.x+r.width/2,y:r.y+r.height/2});
let level=0,front=0;
const numbers=(...args)=>args.forEach(v=>{if(typeof v==='number')assert(Number.isFinite(v))});
const gradient=()=>({addColorStop:numbers});
const c=new Proxy({save(){level++},restore(){assert(--level>=0)},createLinearGradient:gradient,createRadialGradient:gradient},
  {get:(o,k)=>k in o?o[k]:numbers});
global.PawArt={rear(){},torso(){},sprite(){},front(ctx,id,p){
  front++;
  assert(!JSON.stringify(p).includes('null'));
  assert(p.paws.length===2&&p.gaze&&p.body&&p.head);
}};
function frame(t,dt=1/60,cursor=null,less=false){
  t.step(dt,seed,cursor,less);
  const before=front;
  t.draw(c,'calico');
  assert.equal(level,0);
  assert(front>before);
  assert.equal(JSON.stringify(seed),original);
}
const ball=PawToys.create('yarn'),location=()=>center(ball.regions()[0]);
frame(ball);
const a=location();
assert(!ball.down(230,135));
assert(ball.move(a.x,a.y)&&ball.down(a.x,a.y));
ball.move(145,230);frame(ball);
assert(Math.abs(location().x-145)<1&&Math.abs(location().y-230)<1);
ball.up(165,230);
for(let i=0;i<150;i++){
  frame(ball,1/30);
  const {x,y}=location();
  assert(x>=70&&x<=390&&y>=93&&y<=390);
}
const b=location();
assert(ball.down(b.x,b.y));ball.move(-5000,5000);ball.cancel();
const oldX=location().x;
ball.move(300,200);assert.equal(location().x,oldX);
const laser=PawToys.create('laser');
for(let i=0;i<100;i++)frame(laser,1/60,point(126,330));
assert(laser.pose.gaze.x<0&&!laser.down(126,330)&&!laser.move(126,330));
assert.deepEqual(laser.regions(),[]);
for(let i=0;i<100;i++)frame(laser,1/60,point(345,330));
assert(laser.pose.gaze.x>0);
const box=PawToys.create('box');
assert(!box.down(30,80));
let low=0,high=1e9;
for(let i=0;i<360;i++){
  if(i===5||i===215){
    assert(box.down(230,330));box.up(230,330);
  }
  frame(box,1/60,point(230,330));low=Math.max(low,box.offset.y);high=Math.min(high,box.offset.y)
}
assert(low-high>100,'The cat hides and emerges');
for(const t of [box,laser,ball])for(const less of [true,false]){
  t.cancel();
  for(const dt of [0,.15,.25,.001,1/60])frame(t,dt,point(-10000,-10000),less)
}
console.log('Toys: yarn capture, toss and cancel, laser gaze and click-through, cardboard peek, reduced motion, balanced canvas, unchanged desk pose');
