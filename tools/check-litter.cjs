'use strict';
const assert=require('node:assert/strict');
require('../web/litter.js');
for(const scale of [.4,.65,1,1.4]){
  const view=new PawLitter(),s=.84*scale;
  view.sync(0,true,s);
  assert.equal(view.piles.length,0);
  view.sync(2,true,s);
  const [a,b]=view.piles;
  assert.equal(view.hit(a.cx,a.cy),a.id);
  assert.equal(view.hit(b.cx,b.cy),b.id);
  assert.equal(view.hit(230,340),-1);
  assert(view.down(a.cx,a.cy));
  assert.equal(view.up(b.cx,b.cy),-1,'release off target cancels');
  assert(!view.down(230,340),'pet dragging still available');
  assert(view.down(a.cx,a.cy));
  assert.equal(view.up(a.cx,a.cy),a.id);
  view.sync(1,true,s,a.id);
  assert.equal(view.hit(a.cx,a.cy),-1);
  assert.equal(view.hit(b.cx,b.cy),b.id);
  view.sync(9999,true,s);
  const group=view.piles;
  assert(group.length<=5);
  assert.equal(group.reduce((n,item)=>n+item.quantity,0),9999);
  for(const p of group){
    assert(p.x>230&&p.y>0&&p.x+p.width<564&&p.y+p.height<405-85*s);
    assert.equal(view.hit(p.cx,p.cy),p.id);
    assert(view.down(p.cx,p.cy));view.cancel();
    assert.equal(view.up(p.cx,p.cy),-1);
  }
  view.sync(9999,false,s);
  assert.equal(view.piles.length,0);
  assert.equal(view.hit(a.cx,a.cy),-1);
  view.sync(9999,true,s);
  assert.equal(view.piles.reduce((n,item)=>n+item.quantity,0),9999);
}
console.log('Litter: 4 scales, hit testing, cancellation, individual removal, hidden and stacked counts passed');
