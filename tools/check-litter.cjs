'use strict';
const assert=require('node:assert/strict');
require('../web/litter.js');

const pair=[0,0x52b50a3b,0,0,0x1efcc54a];
const many=[211,302,593,434,785];
{
  const view=new PawLitter(),flags=[false,false,false,false,true];
  view.sync(2,true,.84,pair,-1,flags);
  assert.deepEqual(view.piles.map(p=>p.golden),[false,true]);
  view.sync(2,false,.84);
  view.sync(2,true,1.176);
  const gold=view.piles[1];
  assert(gold.golden);
  assert.equal(view.hit(gold.cx,gold.cy),4);
  view.sync(1,true,1.176,[0,pair[1],0,0,0],4,[false,false,false,false,false]);
  assert(view.fx.golden);
  assert(!view.piles[0].golden);
  view.sync(7,true,.84,many,-1,[false,false,false,true,false]);
  assert(view.piles[3].golden);
  assert.equal(view.piles[3].quantity,3)
}
const cell=(p)=>[p.id,p.cx,p.cy,p.width,p.height,p.shape,p.angle,p.flip];
for(const zoom of [.4,.65,1,1.4]){
  const view=new PawLitter(),s=.84*zoom;
  view.sync(0,true,s);
  assert.equal(view.piles.length,0);
  view.sync(2,true,s,pair);
  const [a,b]=view.piles;
  assert.deepEqual([a.id,b.id],[1,4],'hit IDs must match the occupied slots, including gaps');
  assert.notEqual(a.shape,b.shape);
  assert.equal(view.hit(a.cx,a.cy),a.id);
  assert.equal(view.hit(b.cx,b.cy),b.id);
  assert.equal(view.hit(230,340),-1);
  assert(view.down(a.cx,a.cy));
  assert.equal(view.up(b.cx,b.cy),-1,'release off target cancels');
  assert(!view.down(230,340),'pet dragging still available');
  assert(view.down(a.cx,a.cy));
  assert.equal(view.up(a.cx,a.cy),a.id);
  const rest=[0,0,0,0,pair[4]];
  view.sync(1,true,s,rest,a.id);
  assert.equal(view.hit(a.cx,a.cy),-1);
  assert.equal(view.hit(b.cx,b.cy),b.id);
  assert.deepEqual(cell(view.piles[0]),cell(b));
  const fresh=new PawLitter();
  fresh.sync(1,true,s,rest);
  assert.deepEqual(cell(fresh.piles[0]),cell(b),'reopen keeps the original placement');
  view.sync(9999,true,s,many);
  const group=view.piles;
  assert.equal(group.length,5);
  assert.equal(new Set(group.map(p=>p.shape)).size,5);
  assert.equal(group.reduce((n,item)=>n+item.quantity,0),9999);
  for(const p of group){
    assert.equal(view.hit(p.cx,p.cy),p.id);
    assert(view.down(p.cx,p.cy));view.cancel();
    assert.equal(view.up(p.cx,p.cy),-1);
  }
  view.sync(9999,false,s);
  assert.equal(view.piles.length,0);
  assert.equal(view.hit(a.cx,a.cy),-1);
  view.sync(9999,true,s*.95);
  view.sync(9999,true,s);
  assert.deepEqual(view.piles,group,'hide and zoom do not reroll anything');
  const replaced=many.slice();replaced[1]+=5;
  view.sync(9999,true,s,replaced,1);
  assert.notDeepEqual(cell(view.piles[1]),cell(group[1]));
  assert.notEqual(view.piles[1].cx,group[1].cx);
  assert.notEqual(view.piles[1].cy,group[1].cy);
  for(const i of [0,2,3,4])assert.deepEqual(cell(view.piles[i]),cell(group[i]));
}

// Exercise every shape in every slot. Collision and hit boxes share coordinates.
const view=new PawLitter();
let seed=13579;
for(let k=0;k<1000;k++){
  const s=.84*[.4,.65,1,1.4][k%4];
  const seeds=many.map((_,i)=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return 5+Math.floor(seed/6)*5+(k+i)%5
  });
  view.sync(5,true,s,seeds);
  for(const p of view.piles){
    assert(p.x>=230+144*s&&p.y>0&&p.x+p.width<564&&p.y+p.height<405-85*s);
    assert.equal(view.hit(p.cx,p.cy),p.id);
    for(const q of view.piles){
      if(p.id!==q.id)assert(Math.abs(p.cx-q.cx)>=(p.width+q.width)/2||
        Math.abs(p.cy-q.cy)>=(p.height+q.height)/2,'no overlapping targets');
    }
  }
}
console.log('Litter: 1,000 layouts, 5 silhouettes, 4 scales, individual scoops and persistent slots passed');
