'use strict';
const assert=require('node:assert/strict');
require('../web/guandan.js');
globalThis.PawCards={};
require('../web/guandan-art.js');
const base=PawGuanView.layout({scale:1});
for(let i=40;i<=140;i++){
 const scale=i/100,a=PawGuanView.layout({scale});
 const factor=Math.max(1,scale);
 assert(a.x>=0&&a.y>=0&&a.x+a.width<=564*factor&&a.y+a.height<=480*factor);
 assert(Math.abs(a.width/base.width-scale)<1e-6);
 assert(Math.abs(a.pet*a.s/(base.pet*base.s)-scale)<1e-6);
 a.regions.forEach((r,n)=>{
   assert(Math.abs(r.width/base.regions[n].width-scale)<1e-6);
   const p=a.local(r.x+r.width/2,r.y+r.height/2);
   const b=base.regions[n],q=base.local(b.x+b.width/2,b.y+b.height/2);
   assert(Math.hypot(p.x-q.x,p.y-q.y)<1e-6)
 })
}
const {Round,Table,choices,classify,beats,rank,wild}=globalThis.PawGuan;
const C=(r,s=0,k=0)=>(r===14?0:r-1)+13*s+54*k;
const pack=(r,n)=>Array.from({length:n},(_,i)=>C(r,i%4,i>>2));
const kind=(cards,s)=>assert.equal(classify(cards,2)?.kind,s,JSON.stringify(cards));
const red=C(2,1);
assert(wild(red,2)&&wild(red+54,2)&&!wild(C(2),2));
kind([red],'单张');kind([red,red+54],'对子');kind([red,C(9),C(9,3)],'三张');
kind([52,106],'对子');kind([52,53,106,107],'四大天王');
assert(!classify([red,52],2));assert(!classify([1,1],2));assert(!classify([52,53],2));
kind([...pack(9,3),52,106],'三带二');
kind([C(14),C(2,3),C(3),C(4),C(5)],'顺子');
kind([C(10),C(11),C(12),C(13),C(14)],'同花顺');
kind([...pack(14,2),...pack(2,2),...pack(3,2)],'三连对');
kind([...pack(4,3),...pack(5,3)],'钢板');
assert(!classify([C(12),C(13),C(14),C(2),C(3)],2));
const flush=classify([C(7),C(8),C(10),C(11),red],2);
assert.equal(flush.kind,'同花顺');
assert(beats(flush,classify(pack(4,5),2)));
assert(beats(classify(pack(3,6),2),flush));
assert(beats(classify([52,53,106,107],2),classify([...pack(4,8),red,red+54],2)));
assert(beats(classify([C(2)],2),classify([C(14)],2)));
assert(beats(classify([C(14)],14),classify([C(13)],14)));
assert.equal(rank(53),17);assert.equal(rank(106),16);
assert(!beats(classify([C(7)],2),classify(pack(3,2),2)));
let seed=10082;
function random(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
const t=new Table(false,random);
assert.equal(t.state.hand.length,27);assert.deepEqual(t.state.left,[27,27,27,27]);
assert(!('hands' in t.state));assert(!t.round.play(null));
assert(!t.round.play([t.state.hand[0],t.state.hand[0]]));
t.startCard(0);t.dragCard(3);t.endDrag();assert.equal(t.selected.size,4);
t.run('clear');t.run('hint');assert(t.valid());
for(const i of [1,2,3]){
 const before=JSON.stringify(t.state),sel=[...t.selected];
 t.run('guard-'+i);assert.equal(t.guard.seat,i);t.step(400);
 assert.equal(JSON.stringify(t.state),before);assert.deepEqual([...t.selected],sel);t.step(1000);assert(!t.guard)
}
t.run('guard-3');t.run('guard-1');assert.equal(t.guard.seat,1);
t.run('help');assert(!t.guard);t.run('back');assert(t.valid());
t.run('guard-2');t.run('play');assert(!t.guard);assert.equal(t.state.turn,1);
t.run('guard-1');t.step(700);assert.equal(t.state.moves,1);t.step(300);assert(!t.guard);
t.run('help');t.step(4000);assert.equal(t.state.moves,1);t.run('back');t.step(1800);assert.equal(t.state.moves,2);
let turns=0,passes=0,pickups=0;
for(let i=0;i<48;i++){
 const level=2+i%13;
 const r=new Round(random,level,i%4);const seen=new Set();
 while(!r.view().result){
  const v=r.view();
  assert(v.moves<340);assert(v.left[v.turn]>0);
  if(v.turn===0){
    const moves=choices(v.hand,v.desk,level);
    const pick=moves[0];
    if(pick)assert(beats(classify(pick.cards,level,v.desk),v.desk));
    assert(r.play(pick?.cards??null))
  }else assert(r.reply(i%3));
  const a=r.view();turns++;
  if(a.last.pass){passes++;assert(v.desk)}
  else for(const id of a.last.cards){assert(!seen.has(id));seen.add(id)}
  if(a.last.pickup)pickups++;
  assert.equal(a.left.reduce((x,y)=>x+y,0)+seen.size,108);
  assert.equal(a.moves,v.moves+1)
 }
 const {finish,result}=r.view();assert.equal(finish.length,4);assert.equal(new Set(finish).size,4);
 assert.equal(result.team,finish[0]%2);assert.equal(result.up,4-finish.indexOf((finish[0]+2)%4));
}
assert(pickups>0);
console.log({games:48,turns,passes,pickups,guards:3});

// Reconstruct each initial deal from the shuffle without exposing hands to the UI.
function tradeCheck(difficulty){
 const recipients=new Set(),donors=new Set();
 for(let i=0;i<12;i++){
  let seed=213+i,j=107;
  const pack=Array.from({length:108},(_,i)=>i);
  const rng=()=>{
   const u=(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
   if(j>0){const k=Math.floor(u*(j+1));[pack[j],pack[k]]=[pack[k],pack[j]];j--}
   return u
  };
  const g=new Round(rng,i+2),unplayed=new Set(pack);
  while(!g.result){
   const pre=g.view();
   if(!pre.turn)assert(g.play(choices(pre.hand,pre.desk,g.level)[0]?.cards??null));
   else assert(g.reply(difficulty));
   const post=g.view(),{seat,cards,pass}=post.last;
   assert.equal(seat,pre.turn);
   assert.deepEqual(post.left,pre.left.map((n,k)=>k===seat?n-cards.length:n));
   if(seat)assert.deepEqual(post.hand,pre.hand);
   if(!pass)assert(beats(classify(cards,g.level,pre.desk),pre.desk));
   for(const c of cards){
    const origin=Math.floor(pack.indexOf(c)/27);
    assert(unplayed.delete(c));assert.equal(seat===0,origin===0);
    if(origin!==seat){donors.add(origin);recipients.add(seat)}
   }
  }
 }
 if(difficulty!==2){assert.equal(recipients.size,0);return}
 assert.deepEqual([...donors].sort(),[1,2,3]);
 assert.deepEqual([...recipients].sort(),[1,2,3])
}
for(const difficulty of [0,1,2])tradeCheck(difficulty);
console.log('36 deals: trades only on hard, three cats involved, player hand protected, legal replies, no duplicate cards');

// A pass updates the turn indicator, without throwing the previous cards again.
const animation=new Table(false,random);
let passCount=0;
while(!animation.over){
 const before=animation.played;
 if(animation.ready){
   if(animation.state.desk)animation.run('pass');
   else{animation.run('hint');animation.run('play')}
 }else animation.step(1200);
 if(animation.state.last.pass){assert.equal(animation.played,before);passCount++}
}
assert(passCount>0);
