'use strict';
// 48-card short game. Cards use suit * 13 + rank (0 = Ace of spades).
(()=>{
 const rank=c=>(c+11)%13;
 const sort=cards=>cards.slice().sort((a,b)=>rank(a)-rank(b)||a-b);
 const name=c=>'黑桃 红桃 梅花 方块'.split(' ')[Math.floor(c/13)]+['A',2,3,4,5,6,7,8,9,10,'J','Q','K'][c%13];
 function groups(cards){
   const g=Array.from({length:13},()=>[]);
   for(const c of cards)g[rank(c)].push(c);
   return g
 }
 function classify(cards){
   const n=cards.length;
   if(!n||new Set(cards).size!==n||cards.some(c=>!Number.isInteger(c)||c<0||c>51))return null;
   const g=groups(cards),keys=g.map((a,i)=>i).filter(i=>g[i].length);
   const make=(kind,high=keys.at(-1))=>({kind,high,cards:sort(cards)});
   if(keys.length===1)return make(['','单张','对子','三张','炸弹'][n]);
   const run=keys.at(-1)<12&&keys.at(-1)-keys[0]+1===keys.length;
   if(run&&n>=5&&n===keys.length)return make('顺子');
   if(run&&keys.every(k=>g[k].length===2))return make('连对');
   const trips=keys.filter(k=>g[k].length===3);
   if(trips.length===1&&(n===4||n===5))return make(n===4?'三带一':'三带二',trips[0]);
   // Wings may be any spare cards outside the consecutive triple ranks.
   for(const width of [3,5]){
     const count=n/width;
     if(count<2||!Number.isInteger(count))continue;
     for(const high of trips.slice().reverse()){
       if(high<12&&trips.filter(k=>k<=high&&k>high-count).length===count)
          return make(width===3?'飞机':'飞机带牌',high)
     }
   }
   return null
 }
 function beats(move,desk){
   if(!move)return false;
   if(!desk)return true;
   if(move.kind!==desk.kind)return move.kind==='炸弹';
   return move.cards.length===desk.cards.length&&move.high>desk.high
 }
 // Generate one representative per main rank/length. Prefer loose cards as wings.
 // Manual plays are checked independently so a player can choose other kickers.
 function choices(hand,desk=null){
   const g=groups(sort(hand)),moves=[];
   function add(cards){
     if(desk&&cards.length!==desk.cards.length&&cards.length!==4)return;
     const play=classify(cards);
     if(beats(play,desk))moves.push(play)
   }
   function wings(a,b,core){
     const rest=g.filter((v,k)=>v.length&&(k<a||k>b)).sort((x,y)=>x.length-y.length).flat();
     const n=2*(b-a+1);
     if(a===b&&rest.length)add(core.concat(rest[0]));
     if(rest.length>=n)add(core.concat(rest.slice(0,n)))
   }
   for(let i=0;i<13;i++){
     for(let k=1;k<=g[i].length;k++){
       const core=g[i].slice(0,k);
       add(core);
       if(k===3)wings(i,i,core);
       if(k===4)continue;
       for(let j=i+1;j<12&&g[j].length>=k;j++){
         core.push(...g[j].slice(0,k));
         if(k===1&&core.length<5)continue;
         add(core);
         if(k===3)wings(i,j,core)
       }
     }
   }
   return moves
 }
 const without=(hand,move)=>hand.filter(c=>!move.cards.includes(c));
 const order=(a,b)=>Number(a.kind==='炸弹')-Number(b.kind==='炸弹')||
     b.cards.length-a.cards.length||a.high-b.high;
 // The only information about the opponent available here is their card count.
 function choose(hand,desk,remaining,level){
   const moves=choices(hand,desk).sort(order);
   if(!moves.length)return null;
   if(level===0)return moves.sort((a,b)=>a.cards.length-b.cards.length||a.high-b.high)[0];
   const out=moves.find(m=>m.cards.length===hand.length);
   if(out||level===1)return out||moves[0];
   // Two-ply hand planning. Reward useful follow-ups, protect intact groups
   // and block a rival who is down to one card.
   const g=groups(hand);
   function score(m){
     const rest=without(hand,m),next=choices(rest);
     const best=next.reduce((n,p)=>Math.max(n,p.cards.length),0);
     const split=groups(rest).reduce((n,a,k)=>n+(a.length&&a.length<g[k].length?[0,0,3,5,13][g[k].length]:0),0);
     const last=remaining===1&&m.kind==='单张';
     return (best===rest.length?24:0)+best*2+m.cards.length*3-split
       -(m.kind==='炸弹'&&remaining>2?12:0)+(last?m.high*4-50:-m.high*.3)
   }
   return moves.map(m=>[m,score(m)]).sort((a,b)=>b[1]-a[1])[0][0]
 }
 class Round{
   #bot;
   constructor(rng=Math.random){
     const deck=Array.from({length:52},(_,i)=>i).filter(c=>c!==39&&(c%13!==1||c===1));
     for(let i=deck.length-1;i>0;i--){
       const j=Math.floor(rng()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]]
     }
     this.hand=sort(deck.slice(0,16));this.#bot=deck.slice(16,32);
     this.turn=0;this.winner=null;this.desk=null;this.moves=0
   }
   view(){
     return {hand:this.hand.slice(),left:this.#bot.length,turn:this.turn,winner:this.winner,desk:this.desk,moves:this.moves}
   }
   #apply(move){
     if(move){
       if(this.turn)this.#bot=without(this.#bot,move);
       else this.hand=without(this.hand,move);
       if(!this.#bot.length||!this.hand.length)this.winner=this.turn
     }
     this.desk=move;this.turn=1-this.turn;this.moves++;return true
   }
   play(cards){
     if(this.turn||this.winner!==null)return false;
     if(cards===null)return !!this.desk&&!choices(this.hand,this.desk).length&&this.#apply(null);
     const m=classify(cards);
     return cards.every(c=>this.hand.includes(c))&&beats(m,this.desk)&&this.#apply(m)
   }
   reply(level){
     if(!this.turn||this.winner!==null)return false;
     return this.#apply(choose(this.#bot,this.desk,this.hand.length,level))
   }
 }
 globalThis.PawRace={Round,choices,choose,classify,beats,order,name}
})();
