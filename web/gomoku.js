'use strict';
// Freestyle five-in-a-row. The UI and the optional search worker share the same rules.
(()=>{
 const SIZE=15,N=SIZE*SIZE,center=112;
 const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
 const dirs=[1,SIZE,SIZE+1,SIZE-1];
 const inside=(i)=>Number.isInteger(i)&&i>=0&&i<N;
 // Up to four steps from each empty intersection affect its next-move threats.
 const paths=Array.from({length:N},(_,i)=>dirs.map(d=>{
   const offsets=[];
   for(let k=-4;k<=4;k++){
     if(!k)continue;
     const j=i+k*d;
     offsets.push(inside(j)&&Math.abs(i%SIZE-j%SIZE)<=Math.abs(k)?j:-1)
   }
   return offsets
 }));
 function winningLine(board,i){
   const side=board[i];
   for(const d of dirs){
     const line=[i];
     for(const sign of [-1,1]){
       let last=i;
       for(let j=i+d*sign;inside(j)&&board[j]===side&&Math.abs(j%SIZE-last%SIZE)<=1;j+=d*sign){
         if(sign<0)line.unshift(j);else line.push(j);
         last=j
       }
     }
     if(line.length>=5)return line
   }
   return []
 }
 class Round{
   constructor(level=1){
     this.level=level===0||level===2?level:1;
     this.board=new Uint8Array(N);this.history=[];
     this.turn=this.level===2?2:1;
     this.winner=0;this.line=[]
   }
   play(index){
     if(this.winner||!inside(index)||this.board[index])return false;
     this.history.push(index);this.board[index]=this.turn;
     this.line=winningLine(this.board,index);
     if(this.line.length)this.winner=this.turn;
     else if(this.history.length===N)this.winner=-1;
     else this.turn=3-this.turn;
     return true
   }
   undo(){
     let k=this.history.length-1;
     while(k>=0&&this.board[this.history[k]]!==1)k--;
     if(k<0)return false;
     while(this.history.length>k)this.board[this.history.pop()]=0;
     this.winner=0;this.line=[];this.turn=1;
     return true
   }
 }

 // Ternary shape table: empty / our stone / blocker including off-board.
 // Five windows pass through the centre. Count distinct winning points, not
 // windows: a broken four with a single hole often appears in multiple windows.
 function wins(us,other){
   let exits=0;
   for(let m=31;m<=496;m<<=1){
     if(m&other)continue;
     const gap=m&~us;
     if(gap&&!(gap&(gap-1)))exits|=gap
   }
   return exits
 }
 function shape(code){
   let us=16,other=0;
   for(let k=0;k<9;k++){
     if(k===4)continue;
     const t=code%3;code=Math.floor(code/3);
     if(t===1)us|=1<<k;
     if(t===2)other|=1<<k
   }
   let useful=false;
   for(let m=31;m<=496;m<<=1){
     if((us&m)===m)return 7;
     if(!(m&other)&&(us&m)!==16)useful=true
   }
   if(!useful)return 0;
   const four=wins(us,other);
   if(four)return four&(four-1)?6:5;
   let best=1;
   for(let empty=511&~(us|other);empty;empty&=empty-1){
     const a=empty&-empty,three=wins(us|a,other);
     if(three&(three-1))return 4;
     if(three)best=3;
     if(best===1){
       for(let rest=empty^a;rest;rest&=rest-1){
         const two=wins(us|a|(rest&-rest),other);
         if(two&(two-1)){best=2;break}
       }
     }
   }
   return best
 }
 const patterns=Uint8Array.from({length:6561},(_,code)=>shape(code));
 const FIVE=200000,FORK=64000,FOUR_THREE=42000,DOUBLE=24000,RUSH=9400,OPEN=3000;
 const values=[0,10,115,330,OPEN,RUSH,FORK,FIVE];
 function combined(k){
   let total=0,fours=0,threes=0;
   for(let d=0;d<4;d++,k>>=3){
     const n=k&7;
     if(n===7)return FIVE;
     total+=values[n];
     if(n===5)fours++;
     if(n===4)threes++
   }
   if(total>=FORK||fours>=2)return FORK;
   if(fours&&threes)return FOUR_THREE+total-RUSH-OPEN;
   if(threes>=2)return DOUBLE+total-2*OPEN;
   return total
 }
 const scores=Int32Array.from({length:4096},(_,k)=>combined(k));
 const links=Array.from({length:N},()=>[]);
 const base=new Uint16Array(4*N);
 paths.forEach((list,i)=>list.forEach((ray,d)=>ray.forEach((j,k)=>{
   if(j<0)base[4*i+d]+=2*3**k;
   else links[j].push([i,d,3**k])
 })));
 const centre=Int16Array.from({length:N},(_,i)=>14-Math.abs(i%SIZE-7)-Math.abs(Math.floor(i/SIZE)-7));
 // Two independent portions of a 52-bit position key, exact as a JS number.
 let seed=43;
 const hash=Uint32Array.from({length:N*4},()=>{
   seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed&0x3ffffff
 });
 class Position{
   constructor(board){
     this.board=new Uint8Array(N);this.used=0;this.lo=0;this.hi=0;
     this.lines=[null,base.slice(),base.slice()];
     this.points=[null,new Int32Array(N),new Int32Array(N)];
     for(let i=0;i<N;i++)if(board[i])this.place(i,board[i])
   }
   place(i,side){
     const stone=side||this.board[i],sign=side?1:-1;
     this.board[i]=side;this.used+=sign;
     const h=4*i+2*(stone-1);
     this.lo^=hash[h];this.hi^=hash[h+1];
     const a=this.lines[stone],b=this.lines[3-stone];
     const own=this.points[stone],their=this.points[3-stone];
     for(const [j,d,power] of links[i]){
       const t=4*j+d,delta=sign*power;
       a[t]+=delta;b[t]+=2*delta;
       if(!this.board[j]){
         own[j]=this.score(a,4*j);their[j]=this.score(b,4*j)
       }
     }
     if(!side){
       own[i]=this.score(a,4*i);their[i]=this.score(b,4*i)
     }
   }
   score(a,k){
     return scores[patterns[a[k]]|(patterns[a[k+1]]<<3)|(patterns[a[k+2]]<<6)|(patterns[a[k+3]]<<9)]
   }
   key(){return this.hi*67108864+this.lo}
 }
 const WIN=10000000,now=()=>globalThis.performance?.now()??Date.now();
 const timeout=Symbol('timeout');
 const makesFour=n=>(n>=RUSH&&n<DOUBLE)||n>=FOUR_THREE;
 function search(pos,end){
   const tt=new Map(),killer=[];
   const {board,points}=pos;
   let nodes=0;
   function check(){
     if((++nodes&31)===0&&now()>=end)throw timeout
   }
   function withStone(i,side,fn){
     pos.place(i,side);
     try{return fn()}finally{pos.place(i,0)}
   }
   // Only a move that makes four is considered here. If the opponent can
   // win now, or has two winning holes, this line cannot force a victory.
   function force(side,left){
     check();
     const a=points[side],b=points[3-side];
     let block=-1,canWin=-1,fork=-1,count=0,double=-1,counter=false;
     const threats=[];
     for(let i=0;i<N;i++){
       if(board[i])continue;
       if(a[i]===FIVE)canWin=i;
       if(b[i]===FIVE){block=i;count++}
       if(a[i]===FORK)fork=i;
       else if(makesFour(a[i]))threats.push(i);
       else if(a[i]>=DOUBLE)double=i;
       if(makesFour(b[i]))counter=true
     }
     if(canWin>=0)return canWin;
     if(count>1)return -1;
     if(fork>=0&&block<0)return fork;
     // Two independent open threes cannot both be blocked by one stone.
     // Only certify the fork when the defender has no forcing counterattack.
     if(double>=0&&!counter)return double;
     if(block>=0){
       if(a[block]===FORK)return block;
       if(!makesFour(a[block]))return -1;
       threats.length=0;threats.push(block)
     }
     if(left<=0)return -1;
     threats.sort((i,j)=>a[j]-a[i]||b[j]-b[i]);
     for(const i of threats){
       const found=withStone(i,side,()=>{
         let reply=-1;
         for(let j=0;j<N;j++){
           if(board[j])continue;
           if(b[j]===FIVE)return false;
           if(a[j]===FIVE)reply=j
         }
         return reply>=0&&withStone(reply,3-side,()=>force(side,left-1)>=0)
       });
       if(found)return i
     }
     return -1
   }
   function moves(side,preferred=-1,ply=0,leaf=false){
     const a=points[side],b=points[3-side],options=[];
     let winning=-1,block=-1,count=0,attack=0,defence=0,total=0;
     for(let i=0;i<N;i++){
       if(board[i])continue;
       const u=a[i],v=b[i];
       if(u===FIVE)winning=i;
       if(v===FIVE){block=i;count++}
       attack=Math.max(attack,u);defence=Math.max(defence,v);
       total+=Math.min(3200,u)-Math.min(3200,v);
       if(u+v>0)options.push(i)
     }
     if(winning>=0)return {list:[winning],mate:1};
     if(block>=0)return {list:[block],mate:count>1?-1:0,forced:true};
     if(attack===FORK)return {list:[options.find(i=>a[i]===FORK)],mate:1};
     const estimate=Math.round(.19*total+1.08*attack-.91*defence);
     if(leaf&&defence<FORK&&attack<FOUR_THREE)return {attack,defence,estimate};
     if(!options.length)for(let i=0;i<N;i++)if(!board[i])options.push(i);
     const priority=i=>Math.max(a[i]*1.06,b[i])+.43*Math.min(a[i],b[i])+centre[i]+(i===killer[ply]?240:0);
     options.sort((i,j)=>priority(j)-priority(i)||i-j);
     if(preferred>=0&&options.includes(preferred)){
       options.splice(options.indexOf(preferred),1);options.unshift(preferred)
     }
     return {list:options,attack,defence,estimate}
   }
   function negamax(side,depth,alpha,beta,ply,extensions){
     check();
     if(pos.used===N)return 0;
     const key=pos.key(),old=tt.get(key),start=alpha;
     if(old&&old.depth>=depth&&old.extensions>=extensions){
       if(old.bound===0||old.bound===1&&old.score>=beta||old.bound===-1&&old.score<=alpha)return old.score
     }
     const g=moves(side,old?.move,ply,depth<=0);
     if(g.mate)return g.mate*(WIN-ply);
     if(depth<=0){
       if(!extensions||(!g.forced&&g.defence<FORK&&g.attack<FOUR_THREE))return g.estimate||0;
       extensions--;depth=1
     }
     let best=-Infinity,move=-1;
     const width=Math.min(g.list.length,ply===1?12:ply<4?9:6);
     for(let j=0;j<width;j++){
       const i=g.list[j];
       const score=withStone(i,side,()=>-negamax(3-side,depth-1,-beta,-alpha,ply+1,extensions));
       if(score>best){best=score;move=i}
       if(best>alpha)alpha=best;
       if(alpha>=beta){killer[ply]=i;break}
     }
     if(tt.size<50000)tt.set(key,{depth,extensions,move,score:best,bound:best<=start?-1:best>=beta?1:0});
     return best
   }
   return {force,moves,negamax,withStone}
 }
 function choose(board,level=1,options={}){
   const start=now(),side=options.player===1?1:2,random=options.random||Math.random;
   const budget=clamp(options.ms??[0,72,980][level]??72,0,1300),end=start+budget;
   if(!board||board.length!==N)return -1;
   let used=0;
   for(let i=0;i<N;i++)if(board[i]){
     if((board[i]!==1&&board[i]!==2)||winningLine(board,i).length)return -1;
     used++
   }
   if(!used)return center;
   if(used===N)return -1;
   const pos=new Position(board),engine=search(pos,end),root=engine.moves(side);
   const b=pos.points[3-side],list=root.list;
   let best=list[0];
   if(root.mate||root.forced||list.length===1)return best;
   if(level===0){
     const limit=Math.min(6,list.length);
     return list[Math.floor(random()*random()*limit)]
   }
   if(root.defence>=FORK&&root.attack<RUSH)best=list.find(i=>b[i]===FORK);
   if(used===1||!budget)return best;
   const width=level===2?20:9;
   list.length=Math.min(list.length,width);
   try{
     if(level===2){
       const vcf=search(pos,start+budget*.24);
       try{
         for(let k=1;k<=8;k++){
           const m=vcf.force(side,k);
           if(m>=0)return m
         }
         // A quiet-looking defence may break the opponent's entire sequence.
         // Discard a move only when the opponent can demonstrate a forced win.
         const defenceDepth=7,kill=vcf.force(3-side,defenceDepth);
         if(kill>=0){
           if(!list.includes(kill))list.push(kill);
           const replies=[];
           for(const i of list){
             if(vcf.withStone(i,side,()=>vcf.force(3-side,defenceDepth)<0))replies.push(i)
           }
           if(replies.length){
             list.splice(0,list.length,...replies);best=list[0];
             if(list.length===1)return best
           }
         }
       }catch(e){if(e!==timeout)throw e}
     }
     for(let depth=1;depth<=(level===2?8:3);depth++){
       let score=-Infinity,move=best;
       const ranks=new Map();
       for(const i of list){
         if(now()>=end)throw timeout;
         const s=engine.withStone(i,side,()=>-engine.negamax(3-side,depth-1,-Infinity,-score,1,level===2?5:2));
         ranks.set(i,s);
         if(s>score){score=s;move=i}
         if(score>=WIN-3)break
       }
       if(score>-WIN+100)best=move;
       if(Math.abs(score)>=WIN-100)break;
       list.sort((i,j)=>ranks.get(j)-ranks.get(i))
     }
   }catch(e){if(e!==timeout)throw e}
   return best
 }
 globalThis.PawGomoku={SIZE,Round,choose}
})();
