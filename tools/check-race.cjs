'use strict';
const assert=require('node:assert/strict');
assert.equal(require('../src/menu-labels.json').zh.race,'跑得快');
require('../web/race.js');
require('../web/table.js');
const {classify,beats,choices,choose,Round}=PawRace;
const ids=s=>{
 const seen={};
 return Array.from(s,v=>13*((seen[v]=(seen[v]||0)+1)-1)+'A23456789TJQK'.indexOf(v))
};
const type=s=>classify(ids(s))?.kind;
for(const [s,k] of Object.entries({3:'单张',22:'对子',333:'三张',3334:'三带一',33344:'三带二',
 34567:'顺子',TJQKA:'顺子',3344:'连对',333444:'飞机',3334445566:'飞机带牌',4444:'炸弹',
 'JQKA2':undefined,3456:undefined,3345:undefined,4466:undefined,333555:undefined})){
 assert.equal(type(s),k,s)
}
assert(!classify([4,4]));
assert(beats(classify(ids('2')),classify(ids('A'))));
assert(!beats(classify(ids('456789')),classify(ids('34567'))));
assert(beats(classify(ids('3333')),classify(ids('2'))));
assert(!beats(classify(ids('3333')),classify(ids('4444'))));
assert(choices(ids('45678'),classify(ids('34567'))).length===1);
assert.equal(choose(ids('34567889'),null,14,0).kind,'单张');
assert.equal(choose(ids('34567889'),null,14,1).kind,'顺子');
assert.equal(choose(ids('49K'),classify(ids('3')),1,2).high,classify(ids('K')).high);
let seed=447;
const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const game=new Round(rng);
assert.equal(game.view().hand.length,16);
assert.equal(game.view().left,16);
assert(!Object.hasOwn(game.view(),'bot'));
assert(!game.play([]));assert(!game.play([52]));assert(!game.play(null));
for(let level=0;level<3;level++)for(let i=0;i<45;i++){
 const g=new Round(rng);
 let n=0;
 const played=new Set();
 while(g.view().winner===null){
  assert(++n<=64);
  const a=g.view();
  if(!a.turn){
   const moves=choices(a.hand,a.desk);
   assert(g.play(moves.length?moves[Math.floor(moves.length*rng())].cards:null));
  }else assert(g.reply(level));
  const b=g.view();
  if(b.desk){
   assert(beats(b.desk,a.desk));
   for(const card of b.desk.cards){
    assert(!played.has(card));assert(card>=0&&card<52);played.add(card)
   }
  }else assert(a.desk);
  assert.equal(b.hand.length+b.left+played.size,32);
  assert(b.hand.every(c=>!played.has(c)))
 }
 const end=g.view();assert.equal(end.winner===0?end.hand.length:end.left,0);
 assert(!g.reply(2));assert(!g.play([2]));
}
console.log('135 games, valid moves, no double plays, private opponent hand');

{
const {layout,Table}=PawTable;
for(let i=4;i<=14;i++)for(const mirror of [true,false]){
 const a=layout(i/10,mirror);
 const factor=Math.max(1,i/10);
 assert(Math.abs(a.s-i/10)<1e-6);
 assert(a.x>=0&&a.x+a.width<=564*factor&&a.y+a.height<=480*factor);
 assert(Math.abs(a.x+a.width/2-(230*factor+(mirror?-1:1)*i/10*.84))<.01);
 assert(a.y>405*factor-222*.84*i/10,'table does not cover the face');
 assert(!a.local(1,2));assert(!a.local(a.x+1,a.y+1));
 const {x,y}=a.local(a.x+a.width/2,a.y+a.height/2);
 assert(Math.abs(x-204)<.01&&Math.abs(y-75)<.01)
}
let seed=8;
const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
for(const reduced of [false,true]){
 const r=new Table(reduced,random);
 r.run('level-2');assert.equal(r.level,2);
 r.startCard(0);r.dragCard(3);assert.equal(r.selected.size,4);
 r.dragCard(1);assert.equal(r.selected.size,2);
 r.endDrag();r.run('clear');r.run('hint');assert(r.valid());
 r.run('play');r.run('play');assert.equal(r.state.moves,1);
 r.run('help');r.step(2200);assert.equal(r.state.moves,1);
 r.run('back');r.step(1280);assert.equal(r.state.moves,2);
 r.run('reset');r.step(1500);assert.equal(r.state.moves,0);
 for(let level=0;level<3;level++){
   r.run('level-'+level);
   for(let j=0;j<40&&r.state.winner===null;j++){
     if(r.moves.length){r.run('hint');r.run('play')}else r.run('pass');
     r.step(1500)
   }
   assert.notEqual(r.state.winner,null);
   r.run('reset');assert.equal(r.state.hand.length,16)
 }
}
}
console.log('Desktop table: 22 layouts, 6 matches, drag, pause and reduced motion passed');
