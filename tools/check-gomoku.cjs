'use strict';
const assert=require('node:assert/strict');
require('../web/gomoku.js');
const {SIZE,Round,choose}=PawGomoku;
assert.equal(SIZE,15);
const at=(x,y)=>y*SIZE+x;
const center=at(7,7);
const rng=seed=>()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
function play(g,...points){for(const p of points)assert(g.play(p),'failed to play '+p)}
for(const level of [0,1,2]){
 const g=new Round(level);
 assert(g.board instanceof Uint8Array&&g.board.length===225);
 assert.equal(g.turn,level===2?2:1);
 assert.equal(g.winner,0);assert.deepEqual(g.line,[]);
 for(const p of [-1,225,9.5,'12',null,undefined])assert.equal(g.play(p),false);
 assert(!g.undo());
 if(level===2){play(g,center);assert(!g.undo())}
 const start=g.board.slice(),n=g.history.length;
 play(g,0);assert.equal(g.board[0],1);assert(!g.play(0));
 assert(g.undo());assert.equal(g.turn,1);assert.deepEqual(g.board,start);
 play(g,1,2);assert(g.undo());assert.deepEqual(g.board,start);
 assert.equal(g.history.length,n);assert.equal(g.turn,1)
}
for(const line of [
 [10,11,12,13,14],[164,179,194,209,224],[0,16,32,48,64],[14,28,42,56,70],
 [219,220,221,222,223,224]
]){
 const g=new Round();
 const filler=[105,107,109,111,113];
 const seq=line.length===6?[219,220,222,223,224,221]:line;
 for(let i=0;i<seq.length;i++){
   assert.equal(g.winner,0);play(g,seq[i]);if(i<seq.length-1)play(g,filler[i])
 }
 assert.equal(g.winner,1);assert.deepEqual([...g.line].sort((a,b)=>a-b),line);
 assert(!g.play(89));assert(g.undo());assert.equal(g.winner,0);assert.deepEqual(g.line,[]);
 assert.equal(g.turn,1);assert.equal(g.history.length,(seq.length-1)*2)
}
{
 const g=new Round();
 play(g,12,70,13,72,14,74,15,76,16);assert.equal(g.winner,0);
 const b=g.board.slice();assert.equal(choose(b,2,{player:1,ms:60})>=0,true);assert.deepEqual(g.board,b)
}
{
 const g=new Round();
 play(g,0,75,2,76,4,77,6,78,8,79);assert.equal(g.winner,2);
 assert.equal(choose(g.board,2),-1);assert(g.undo());assert.equal(g.turn,1);assert(!g.board[8]&&!g.board[79])
}
{
 // Every line has a two-colour run of at most two.
 const g=new Round(),a=[],b=[];
 for(let i=0;i<225;i++)((i%15+2*Math.floor(i/15))%4<2?a:b).push(i);
 for(let k=0;k<225;k++)play(g,(k%2?b:a).pop());
 assert.equal(g.winner,-1);assert.equal(choose(g.board,1),-1);
 assert(g.undo());assert.equal(g.winner,0)
}
function pos(us,them){
 const b=new Uint8Array(225);
 for(const [color,stones] of [[2,us],[1,them]])for(const i of stones){assert(!b[i]);b[i]=color}
 return b
}
// Replay a lost match. Both candidate blocks appear equivalent in a short
// search, but 173 allows white to begin a forced sequence at 117.
const defenceGame=new Round(2);
play(defenceGame,
 112,80,98,84,113,83,82,114,97,127,99,96,100,101,85,115,71,57,129,81,
 55,52,39,87,66,40,50,34,72,73,59,126,111,110,125,78,94,139,68,7,
 67,65,69,70,79,48,64,124,93,49,63,17,33,138,152,62,47,95,76,6,
 20,61,137,8,9,107,169,54,155,153,22,4,5,141,21,19,15,31,53,37,
 142,145,168,167,170,184,185,140,171,172,25,11,157,143,156,159,215,200,
 86,175,191,160,130,181,195,190,205,131,158,154,199,213,24,23,58,44);
assert.equal(choose(defenceGame.board,2),117,'defend the longer forcing line');
const elapsed=[];
function expect(b,allowed,player=2,level=2,ms=120){
 const before=b.slice(),t=performance.now();
 const m=choose(b,level,{player,ms,random:rng(4)});
 elapsed.push(performance.now()-t);
 assert(allowed.includes(m),'unexpected '+m+', wanted '+allowed);
 assert.deepEqual(b,before);assert.equal(b[m],0)
}
expect(pos([],[]),[center]);
for(const level of [0,1,2]){
 expect(pos([0,1,3,4],[75,76,77,78]),[2],2,level);
 expect(pos([12,45],[0,16,48,64]),[32],2,level);
 expect(pos([14,28,56,70],[0,3,8]),[42],1,level)
}
// Force a win by creating two distinct endpoints or two crossing fours.
expect(pos([109,110,111],[0,2,4]),[108,112]);
expect(pos([109,110,111,67,82,97],[108,52]),[center]);
expect(pos([108,52],[109,110,111,67,82,97]),[center,113,127]);
// The centre is the only common defence against a fork in two threes.
const cross=[111,113,97,127];
expect(pos(cross,[0,6,14]),[center]);
expect(pos([0,6,14],cross),[center]);
expect(pos([109,110,112],[95,97,99]),[111]);
// The only forcing four creates a perpendicular open three. On the next
// turn the defender can only stop one of two winning continuations.
const trap=[109,110,111,97,127],defence=[108,90,1,81];
expect(pos(trap,defence),[center]);
expect(pos(defence,trap),[center]);
expect(pos([...trap,center],[...defence,113]),[82,142]);
assert.equal(choose(pos([],[]),2,{ms:0}),center);
const timing=performance.now();
expect(pos([112,96,128],[113,111,98]),[80,144],2,2,1);
assert(performance.now()-timing<150,'honour the short budget');
console.log('Gomoku: turn order, undo, overline, draw, priority wins, broken fours, forks. Longest forced case '+Math.round(Math.max(...elapsed))+' ms');

// Repeatable, untimed ordering check. The first two levels get no search
// budget here; this keeps the regression suite independent of machine speed.
const rnd=rng(845);
for(const level of [0,1,2]){
 const g=new Round(level);
 while(!g.winner){
   const side=g.turn;
   const m=choose(g.board,side===1?0:level,{player:side,random:rnd,ms:0});
   assert(g.play(m),'AI must always return a free cell');
   assert(g.history.length<=225)
 }
 if(g.winner>0)assert(g.line.every(i=>g.board[i]===g.winner));
 console.log('Level',level,'finished after',g.history.length,'plies, winner',g.winner)
}
