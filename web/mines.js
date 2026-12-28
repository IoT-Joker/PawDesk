'use strict';
// A round is independent of window size, drawing and animation time.
(()=>{
 const levels=[
   {name:'简单',cols:9,rows:6,mines:7},
   {name:'普通',cols:11,rows:7,mines:13},
   {name:'困难',cols:13,rows:8,mines:21}
 ];
 const none=()=>({index:-1,changed:[]});
 class Round{
   constructor(level=0,random=Math.random){
     this.level=Number.isInteger(level)&&levels[level]?level:0;
     const {cols,rows,mines}=levels[this.level];
     this.cols=cols;this.rows=rows;this.mines=mines;this.random=random;
     this.status='ready';this.opened=0;this.flags=0;this.hints=2;this.exploded=-1;
     this.cells=Array.from({length:cols*rows},()=>({mine:false,open:false,flag:false,n:0}))
   }
   get over(){return this.status==='won'||this.status==='lost'}
   valid(i){return Number.isInteger(i)&&i>=0&&i<this.cells.length}
   around(i){
     const {cols,rows}=this,x=i%cols,y=Math.floor(i/cols),near=[];
     for(let r=Math.max(y-1,0);r<=Math.min(y+1,rows-1);r++){
       for(let c=Math.max(x-1,0);c<=Math.min(x+1,cols-1);c++){
         if(r!==y||c!==x)near.push(r*cols+c)
       }
     }
     return near
   }
   // Defer placement until the first reveal. A flag is a guess and never
   // forces a cell to be mined. Sample without replacement, even on tiny boards.
   seed(first){
     const safe=new Set([first,...this.around(first)]);
     const pool=this.cells.map((_,i)=>i).filter(i=>!safe.has(i));
     for(let k=0;k<this.mines;k++){
       const slot=Math.floor(this.random()*pool.length),index=pool[slot];
       pool[slot]=pool.at(-1);pool.pop();
       this.cells[index].mine=true;
       for(const j of this.around(index))this.cells[j].n++
     }
     this.status='playing'
   }
   flag(index){
     if(this.over||!this.valid(index))return none();
     const cell=this.cells[index];
     if(cell.open||(!cell.flag&&this.flags===this.mines))return none();
     cell.flag=!cell.flag;
     this.flags+=cell.flag?1:-1;
     return {index,changed:[index]}
   }
   reveal(index){
     if(this.over||!this.valid(index)||this.cells[index].flag)return none();
     const cells=this.cells,cell=cells[index];
     if(this.status==='ready')this.seed(index);
     let targets=[index];
     if(cell.open){
       const near=this.around(index);
       if(near.filter(i=>cells[i].flag).length!==cell.n)return none();
       targets=near.filter(i=>!cells[i].flag&&!cells[i].open);
       if(!targets.length)return none()
     }
     // Chords are atomic: a wrong flag loses before a flood can report a win.
     const bomb=targets.find(i=>cells[i].mine);
     if(bomb!==undefined){
       this.exploded=bomb;this.status='lost';
       return {index,changed:[bomb]}
     }
     const changed=[];
     const open=i=>{
       const c=cells[i];
       if(c.open||c.flag)return;
       c.open=true;changed.push(i)
     };
     targets.forEach(open);
     // A zero's neighbours are safe. The change list doubles as a flood queue.
     for(let k=0;k<changed.length;k++){
       const i=changed[k];
       if(!cells[i].n)this.around(i).forEach(open)
     }
     this.opened+=changed.length;
     if(this.opened===cells.length-this.mines)this.status='won';
     return {index,changed}
   }
   hint(){
     if(this.over||!this.hints)return none();
     const frontier=[],safe=[];
     this.cells.forEach((c,i)=>{
       if(c.open||c.mine||c.flag)return;
       safe.push(i);
       if(this.around(i).some(j=>this.cells[j].open))frontier.push(i)
     });
     const choices=frontier.length?frontier:safe;
     if(!choices.length)return none();
     const move=this.reveal(choices[Math.floor(this.random()*choices.length)]);
     if(move.index!==-1)this.hints--;
     return move
   }
 }
 globalThis.PawMines={Round,levels}
})();
