'use strict';
// 0..53 and 54..107 are distinct packs. Seats progress player, right, partner, left.
(()=>{
 const rank=c=>c%54>=52?16+c%54-52:c%54%13===0?14:c%54%13+1;
 const suit=c=>Math.floor(c%54/13);
 const label=r=>({11:'J',12:'Q',13:'K',14:'A',16:'小',17:'大'})[r]||String(r);
 const wild=(c,level)=>rank(c)===level&&suit(c)===1;
 const power=(r,level)=>r===level?15:r;
 const names=['你','蓝白','队友','橘猫'];
 const runs=[];
 for(const [len,n,kind] of [[5,1,'顺子'],[3,2,'三连对'],[2,3,'钢板']]){
   for(let hi=len;hi<=14;hi++){
     const groups=Array.from({length:len},(_,i)=>[hi-len+1+i===1?14:hi-len+1+i,n]);
     runs.push({groups,hi,kind,len:len*n})
   }
 }
 function beats(m,desk){
   if(!m)return false;
   if(!desk)return true;
   if(m.bomb!==desk.bomb)return m.bomb>desk.bomb;
   return m.kind===desk.kind&&m.cards.length===desk.cards.length&&m.high>desk.high
 }
 const order=(a,b)=>a.bomb-b.bomb||b.cards.length-a.cards.length||a.high-b.high||a.cost-b.cost;
 // Construct one representative per target pattern. Selection uses the same
 // matcher with exact card identities, so even split pairs and both decks work.
 function generate(hand,level,desk,exact){
   const buckets=Array.from({length:18},()=>[]),jokers=[],hearts=[];
   for(const c of hand){
     if(wild(c,level))hearts.push(c);
     else {buckets[rank(c)].push(c);if(rank(c)>15)jokers.push(c)}
   }
   const out=[],size=hand.length;
   function accept(cards,kind,high,bomb=0,cost=0){
     const m={cards,kind,high,bomb,cost};
     if(beats(m,desk))out.push(m)
   }
   const possible=(kind,n)=>n<=size&&(!exact||n===size)&&(!desk||(!desk.bomb&&desk.kind===kind));
   function group(target,kind,hi,bomb=0,color=-1){
     const cards=[];let used=0,cost=0;
     for(const [r,n] of target){
       const src=buckets[r],take=color<0?src:src.filter(c=>suit(c)===color);
       const miss=Math.max(n-take.length,0);
       if(miss&&(r>14||used+miss>hearts.length))return;
       if(n===1&&target.length===1&&miss&&r!==level)return;
       if(target.length===1&&miss===n&&r!==level)return;
       if(src.length>n)cost+=src.length>=4?16:2;
       for(let i=0;i<n-miss;i++)cards.push(take[i]);
       for(let i=0;i<miss;i++)cards.push(hearts[used++]);
       cost+=miss*(r===level?1:6)
     }
     if(kind==='顺子'&&cards.filter(c=>!wild(c,level)).every((c,_,a)=>suit(c)===suit(a[0])))return;
     accept(cards,kind,hi,bomb,cost)
   }
   for(let r=2;r<=17;r++){
     if(r===15)continue;
     const count=buckets[r].length+(r<15?hearts.length:0);
     if(!count)continue;
     for(let n=1;n<=Math.min(count,10);n++){
       if(exact&&n!==size)continue;
       const kind=['','单张','对子','三张'][n]||'炸弹';
       if(n<4&&!possible(kind,n))continue;
       if(n>=4&&desk?.bomb>n)continue;
       group([[r,n]],kind,power(r,level),n>=4?n:0)
     }
     if(possible('三带二',5)&&count>=3&&r<=14){
       for(let p=2;p<=17;p++)if(p!==r&&p!==15&&buckets[p].length+(p<15?hearts.length:0)>=2){
         group([[r,3],[p,2]],'三带二',power(r,level))
       }
     }
   }
   for(const run of runs){
     if(run.len>size||exact&&run.len!==size)continue;
     if(possible(run.kind,run.len))group(run.groups,run.kind,run.hi);
     if(run.len===5&&(!desk||desk.bomb<=5.5)){
       for(let s=0;s<4;s++)group(run.groups,'同花顺',run.hi,5.5,s)
     }
   }
   if(jokers.length===4&&(!exact||size===4))accept(jokers,'四大天王',18,11);
   return out
 }
 function choices(hand,desk,level){return generate(hand,level,desk,false).sort(order)}
 function classify(cards,level,desk=null){
   if(!cards.length||cards.length>10||new Set(cards).size!==cards.length||
      !cards.every(c=>Number.isInteger(c)&&c>=0&&c<108))return null;
   const found=generate(cards,level,desk,true);
   // A suit-matched run is always a straight flush. Prefer a natural group
   // to a wildcard substitution, then the strongest valid reading.
   return found.sort((a,b)=>b.bomb-a.bomb||a.cost-b.cost||b.high-a.high)[0]||null
 }
 function choose(hand,desk,level,seat,owner,left,difficulty,rng){
   const moves=choices(hand,desk,level);
   if(!moves.length)return null;
   const go=moves.find(m=>m.cards.length===hand.length);
   if(go)return go;
   const ally=(seat+2)%4;
   const threat=Math.min(...[1,3].map(k=>left[(seat+k)%4]||99));
   if(desk&&owner===ally&&(difficulty>0||rng()<.75))return null;
   if(!difficulty)return moves[Math.floor(rng()*Math.min(3,moves.length))];
   if(desk&&moves[0].bomb&&threat>4&&hand.length>10)return null;
   function score(m){
     const block=threat<=2&&m.cards.length===threat;
     const lead=!desk&&left[ally]===m.cards.length&&left[ally]<4;
     return m.cards.length*5-m.bomb*6-m.cost*(difficulty===2?1.6:.6)
       +(block&&difficulty===2?1.8:-.45)*m.high+(lead?18:0)
   }
   return moves.reduce((a,b)=>score(a)>=score(b)?a:b)
 }
 // Hard only. The opponents can complete a play by trading up to two
 // concealed cards. The human hand and the discard pile are never in the pool.
 function hardPlay(hands,seat,desk,owner,level){
   const ally=4-seat,hand=hands[seat],partner=hands[2],other=hands[ally];
   const pool=hand.concat(partner,other),own=new Set(hand),fromPartner=new Set(partner);
   const size=hand.length,alliedLead=owner===ally;
   const danger=[hands[0].length,partner.length].some(n=>n>0&&n<=5);
   const strength=c=>wild(c,level)?20:power(rank(c),level);
   let best=null,bestScore=-Infinity,borrow=[];
   // Check natural plays as well: the pooled matcher can choose a different
   // representative of the same rank, especially if hearts can substitute.
   for(const m of choices(hand,desk,level).concat(choices(pool,desk,level))){
     const n=m.cards.length;
     if(n>size||alliedLead&&n!==size)continue;
     const needed=m.cards.filter(c=>!own.has(c));
     if(needed.length>2)continue;
     const loans=needed.filter(c=>!fromPartner.has(c)).length;
     const score=(n===size?1000:0)+n*6+(desk&&danger?1.3:.5)*m.high
       +(m.bomb?(danger||size<=8?4:-9):0)-needed.length*1.2-loans*2
       +(other.length===n&&n<=3&&!desk?12:0);
     if(score>bestScore){bestScore=score;best=m;borrow=needed}
   }
   if(!best)return null;
   const move=classify(best.cards,level,desk);
   if(!move||!borrow.length)return move;
   // One for one. Return low singles to the far seat and stronger cards to
   // the other opponent. Only commit a trade for a legal play about to be made.
   const spare=hand.filter(c=>!move.cards.includes(c)).sort((a,b)=>strength(a)-strength(b));
   for(const c of borrow){
     const source=fromPartner.has(c)?partner:other;
     const back=source===partner?spare.shift():spare.pop();
     source[source.indexOf(c)]=back;
     hand[hand.indexOf(back)]=c
   }
   return move
 }
 class Round{
   #hands;
   constructor(rng=Math.random,level=2,first=0){
     const deck=Array.from({length:108},(_,i)=>i);
     for(let i=107;i>0;i--){const j=Math.floor(rng()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]]}
     const value=c=>power(rank(c),level);
     this.#hands=Array.from({length:4},(_,i)=>deck.slice(i*27,i*27+27).sort((a,b)=>value(b)-value(a)||suit(a)-suit(b)||a-b));
     this.level=level;this.rng=rng;this.turn=first;this.desk=null;this.owner=-1;
     this.finish=[];this.passes=0;this.moves=0;this.result=null;this.last=null
   }
   counts(){return this.#hands.map(h=>h.length)}
   view(){
     return {hand:this.#hands[0].slice(),left:this.counts(),turn:this.turn,desk:this.desk,owner:this.owner,
       finish:this.finish.slice(),moves:this.moves,result:this.result,last:this.last,level:this.level}
   }
   play(cards){
     if(this.turn||this.result)return false;
     if(cards===null)return !!this.desk&&this.#apply(null);
     const m=classify(cards,this.level,this.desk);
     return !!m&&cards.every(c=>this.#hands[0].includes(c))&&this.#apply(m)
   }
   reply(difficulty){
     if(!this.turn||this.result)return false;
     if(difficulty===2&&this.turn%2){
       return this.#apply(hardPlay(this.#hands,this.turn,this.desk,this.owner,this.level))
     }
     const hand=this.#hands[this.turn];
     const choice=choose(hand,this.desk,this.level,this.turn,this.owner,this.counts(),difficulty,this.rng);
     return this.#apply(choice?classify(choice.cards,this.level,this.desk):null)
   }
   #apply(m){
     const i=this.turn,h=this.#hands;
     if(!m&&!this.desk)return false;
     this.moves++;this.last={seat:i,pass:!m,cards:m?.cards||[],kind:m?.kind};
     if(m){
       this.desk=m;this.owner=i;this.passes=0;
       h[i]=h[i].filter(c=>!m.cards.includes(c));
       if(!h[i].length)this.finish.push(i);
       if(this.finish.length===3||this.finish.length===2&&this.finish[0]%2===this.finish[1]%2){
         const a=this.finish[0];
         this.finish.push(...[0,1,2,3].filter(s=>!this.finish.includes(s)).sort((a,b)=>h[a].length-h[b].length));
         this.result={team:a%2,up:4-this.finish.indexOf((a+2)%4)};
         return true
       }
     }else if(++this.passes===h.filter((cards,s)=>s!==this.owner&&cards.length).length){
       // A player who went out leaves the next lead to their partner.
       const partner=(this.owner+2)%4;
       this.turn=h[this.owner].length?this.owner:partner;
       this.last.pickup=this.turn!==this.owner;this.desk=null;this.passes=0;this.owner=-1;
       return true
     }
     do{this.turn=(this.turn+1)%4}while(!h[this.turn].length);
     return true
   }
 }
 class Table{
   constructor(reduced=false,rng=Math.random){
     this.reduced=reduced;this.rng=rng;this.difficulty=1;this.selected=new Set();this.reset()
   }
   reset(next=false){
     const prior=this.state;
     if(!next||!prior?.result||prior.level===14&&this.levels[prior.result.team]===14){
       this.levels=[2,2];this.deal=1;this.round=new Round(this.rng)
     }else{
       const {team,up}=prior.result;this.deal++;
       this.levels[team]=Math.min(14,this.levels[team]+up);
       this.round=new Round(this.rng,this.levels[team],prior.finish[0])
     }
     this.time=0;this.played=-Infinity;this.help=false;this.guard=null;this.refresh()
   }
   refresh(){
     this.state=this.round.view();this.selected.clear();this.hint=-1;this.endDrag();this.changed();
     if(this.state.last&&!this.state.last.pass)this.played=this.time;
     const {hand,desk,level}=this.state;
     this.moves=this.ready?choices(hand,desk,level):[];
     this.reply=this.state.turn&&!this.over?this.time+(this.reduced?530:1090):Infinity
   }
   changed(){this.reading=null}
   get ready(){return !this.help&&!this.over&&this.state.turn===0}
   get over(){return !!this.state.result}
   get progress(){return this.reduced?1:Math.min(1,(this.time-this.played)/415)}
   move(){
     if(!this.reading)this.reading={value:classify([...this.selected],this.state.level,this.state.desk)};
     return this.reading.value
   }
   valid(){return this.ready&&!!this.move()}
   startCard(index){
     if(!this.ready)return;
     this.drag={start:index,prior:new Set(this.selected),add:!this.selected.has(this.state.hand[index])};
     this.dragCard(index)
   }
   dragCard(index){
     if(!this.drag)return;
     const {start,prior,add}=this.drag;this.selected=new Set(prior);
     for(let i=Math.min(index,start);i<=Math.max(index,start);i++){
       const id=this.state.hand[i];if(add)this.selected.add(id);else this.selected.delete(id)
     }
     this.changed()
   }
   endDrag(){this.drag=null}
   run(key){
     if(key==='reset'||key==='next'){this.reset(key==='next');return}
     if(key==='help'||key==='back'){this.help=key==='help';this.guard=null;this.endDrag();return}
     if(this.help||this.over)return;
     if(key.startsWith('guard-')){
       const seat=Number(key.at(-1));
       if(seat>0&&this.state.left[seat])this.guard={seat,age:0};
       return
     }
     if(key.startsWith('level-')){this.difficulty=Number(key.at(-1));return}
     if(!this.ready)return;
     if(key==='clear'){this.selected.clear();this.changed()}
     if(key==='hint'&&this.moves.length){
       this.hint=(this.hint+1)%this.moves.length;this.selected=new Set(this.moves[this.hint].cards);this.changed()
     }
     if((key==='pass'||key==='play')&&this.round.play(key==='pass'?null:[...this.selected])){
       this.guard=null;this.refresh()
     }
   }
   step(ms){
     if(this.help)return;
     if(this.guard){
       this.guard.age+=ms;
       if(this.guard.age>=950)this.guard=null;
       return
     }
     this.time+=ms;
     if(this.time>=this.reply&&!this.over&&this.round.reply(this.difficulty)){
       this.refresh()
     }
   }
   delay(){
     if(this.help)return 240;
     if(!this.reduced&&(this.guard||this.progress<1))return 0;
     return this.guard||this.state.turn&&!this.over?50:this.reduced?240:80
   }
 }
 globalThis.PawGuan={rank,suit,label,names,wild,Round,Table,choices,classify,beats}
})();
