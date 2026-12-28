'use strict';
const assert=require('node:assert/strict');
require('../web/mines.js');
const {Round,levels}=PawMines;
const rng=seed=>()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
const none={index:-1,changed:[]};
const all=g=>g.cells.map((_,i)=>i);
const adjacent=(g,i)=>all(g).filter(j=>j!==i&&Math.abs(i%g.cols-j%g.cols)<=1&&Math.abs(Math.floor(i/g.cols)-Math.floor(j/g.cols))<=1);
function noChange(g,run){
 const before=JSON.stringify(g);
 assert.deepEqual(run(),none);assert.equal(JSON.stringify(g),before)
}
function valid(g){
 assert.equal(g.opened,g.cells.filter(c=>c.open).length);
 assert.equal(g.flags,g.cells.filter(c=>c.flag).length);
 assert(!g.cells.some(c=>c.open&&(c.mine||c.flag)));
 if(g.status==='ready')return;
 assert.equal(g.cells.filter(c=>c.mine).length,g.mines);
 for(const i of all(g)){
   const c=g.cells[i];
   if(!c.mine)assert.equal(c.n,adjacent(g,i).filter(j=>g.cells[j].mine).length);
   if(c.open&&!c.n)assert(adjacent(g,i).every(j=>g.cells[j].open||g.cells[j].flag))
 }
}
function finished(g,status){
 assert.equal(g.status,status);valid(g);
 const target=g.cells.findIndex(c=>c.mine);
 noChange(g,()=>g.flag(target));noChange(g,()=>g.reveal(target));noChange(g,()=>g.hint())
}
assert.deepEqual(levels.map(d=>[d.name,d.cols,d.rows,d.mines]),[['简单',9,6,7],['普通',11,7,13],['困难',13,8,21]]);
const blank=new Round();
assert.equal(blank.status,'ready');assert.equal(blank.level,0);assert.equal(blank.exploded,-1);
assert.equal(blank.hints,2);assert(!blank.cells.some(c=>c.mine||c.open||c.flag||c.n));valid(blank);
for(const i of [-1,54,1.1,'0',NaN,undefined,null]){
 noChange(blank,()=>blank.reveal(i));noChange(blank,()=>blank.flag(i))
}
for(let i=0;i<blank.mines;i++)assert.deepEqual(blank.flag(i),{index:i,changed:[i]});
noChange(blank,()=>blank.flag(7));noChange(blank,()=>blank.reveal(0));
assert.equal(blank.status,'ready');
assert.deepEqual(blank.flag(0),{index:0,changed:[0]});
assert.equal(blank.reveal(0).index,0);assert(blank.cells[1].flag&&!blank.cells[1].mine&&!blank.cells[1].open);
noChange(blank,()=>blank.flag(0));blank.flag(1);blank.reveal(1);valid(blank);

let boards=0;
for(const [level,d] of levels.entries()){
 for(let first=0;first<d.cols*d.rows;first++){
   const g=new Round(level,rng(938+first));
   assert.equal(g.cells.length,d.cols*d.rows);assert.equal(g.level,level);
   const move=g.reveal(first);
   assert.equal(move.index,first);assert.equal(g.cells[first].n,0);
   assert(adjacent(g,first).every(j=>g.cells[j].open));
   assert.deepEqual([...move.changed].sort((a,b)=>a-b),all(g).filter(i=>g.cells[i].open));
   valid(g);
   for(const i of all(g))if(!g.cells[i].mine&&!g.cells[i].open)g.reveal(i);
   finished(g,'won');assert.equal(g.flags,0);boards++
 }
 const g=new Round(level,rng(75));g.reveal(0);
 const bomb=g.cells.findIndex(c=>c.mine);
 const before=JSON.stringify(g.cells);
 assert.deepEqual(g.reveal(bomb),{index:bomb,changed:[bomb]});
 assert.equal(g.exploded,bomb);assert.equal(JSON.stringify(g.cells),before);
 finished(g,'lost')
}

// Look for a real boundary number where one incorrect flag would leave a mine exposed.
function example(){
 for(let seed=0;seed<100;seed++){
   const g=new Round(1,rng(seed));g.reveal(0);
   for(const i of all(g)){
     if(!g.cells[i].open||!g.cells[i].n)continue;
     const unknown=adjacent(g,i).filter(j=>!g.cells[j].open);
     const mines=unknown.filter(j=>g.cells[j].mine),safe=unknown.filter(j=>!g.cells[j].mine);
     if(mines.length&&safe.length)return {g,i,mines,safe}
   }
 }
 throw Error('No suitable board')
}
{
 const {g,i,mines,safe}=example();
 noChange(g,()=>g.reveal(i));
 for(const j of mines)g.flag(j);
 const move=g.reveal(i);
 assert.equal(move.index,i);assert(safe.every(j=>move.changed.includes(j)));
 assert.equal(g.flags,mines.length);valid(g)
}
{
 const {g,i,mines,safe}=example();
 for(const j of mines.slice(1))g.flag(j);
 g.flag(safe[0]);
 const before=JSON.stringify(g.cells);
 assert.deepEqual(g.reveal(i),{index:i,changed:[mines[0]]});
 assert.equal(g.exploded,mines[0]);assert.equal(JSON.stringify(g.cells),before);finished(g,'lost')
}
{
 const g=new Round(2,rng(123));g.flag(0);
 const first=g.hint();
 assert(first.index>0&&first.changed.includes(first.index));assert.equal(g.hints,1);
 const frontier=all(g).filter(i=>!g.cells[i].mine&&!g.cells[i].flag&&!g.cells[i].open&&adjacent(g,i).some(j=>g.cells[j].open));
 assert(frontier.length);
 const second=g.hint();assert(frontier.includes(second.index));assert(second.changed.includes(second.index));
 assert.equal(g.hints,0);noChange(g,()=>g.hint());valid(g)
}
{
 const {g,safe}=example();g.flag(safe[0]);
 for(const i of all(g))if(!g.cells[i].mine&&!g.cells[i].open&&i!==safe[0])g.reveal(i);
 assert.equal(g.status,'playing');noChange(g,()=>g.hint());assert.equal(g.hints,2);
 g.flag(safe[0]);assert.equal(g.hint().index,safe[0]);finished(g,'won')
}
console.log('Mines:',boards,'safe openings and wins, three levels, flags, chords, losses and cat hints passed');
