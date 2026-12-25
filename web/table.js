'use strict';
// All card positions are unmirrored. The pet keeps its own transform and rig.
(()=>{
 const W=408,H=150;
 function layout(zoom,mirror,w=564*Math.max(1,zoom),h=480*Math.max(1,zoom)){
   const s=Math.min(zoom,w/564,h/480);
   const pet=s*.84,width=W*s,height=H*s;
   const dx=230*(Math.max(1,s)-1),dy=405*(Math.max(1,s)-1);
   const x=230+dx+(mirror?-pet:pet)-width/2,y=405+dy-105*pet;
   return {x,y,width,height,s,dx,dy,kind:'table',local(cx,cy){
     const u=(cx-x)/s,v=(cy-y)/s;
     const inset=16*(1-v/H);
     if(v<0||v>H||u<inset||u>W-inset)return null;
     return {x:u,y:v}
   }}
 }
 // One local clock for each deal. Hiding the pet and reading the rules both
 // pause pending replies rather than creating background timers.
 class Table{
   constructor(reduced,random=Math.random){
     this.level=1;this.random=random;this.reduced=reduced;
     this.selected=new Set();this.reset()
   }
   reset(){
     this.help=false;this.time=0;this.played=-Infinity;this.reply=Infinity;
     this.round=new PawRace.Round(this.random);this.refresh()
   }
   refresh(){
     this.state=this.round.view();this.selected.clear();this.hint=-1;this.endDrag();
     const {turn,hand,desk,winner}=this.state;
     this.moves=turn||winner!==null?[]:PawRace.choices(hand,desk).sort(PawRace.order)
   }
   get over(){return this.state.winner!==null}
   get ready(){return !this.help&&!this.over&&!this.state.turn}
   get progress(){return this.reduced?1:Math.min(1,(this.time-this.played)/365)}
   valid(){
     return this.ready&&PawRace.beats(PawRace.classify([...this.selected]),this.state.desk)
   }
   startCard(index){
     if(!this.ready)return;
     this.drag={index,prior:new Set(this.selected),adding:!this.selected.has(this.state.hand[index])};
     this.dragCard(index)
   }
   dragCard(index){
     if(!this.drag)return;
     const {index:first,adding,prior}=this.drag;
     this.selected=new Set(prior);
     for(let i=Math.min(first,index);i<=Math.max(first,index);i++){
       const card=this.state.hand[i];
       if(adding)this.selected.add(card);else this.selected.delete(card)
     }
   }
   endDrag(){this.drag=null}
   run(key){
     if(key==='help'||key==='back'){this.endDrag();this.help=key==='help';return}
     if(key==='reset'){this.reset();return}
     if(this.help||this.over)return;
     if(key.startsWith('level-')){this.level=Number(key.at(-1));return}
     if(!this.ready)return;
     if(key==='clear')this.selected.clear();
     if(key==='hint'&&this.moves.length){
       this.hint=(this.hint+1)%this.moves.length;
       this.selected=new Set(this.moves[this.hint].cards)
     }
     if((key==='play'||key==='pass')&&this.round.play(key==='pass'?null:[...this.selected])){
       this.refresh();this.played=this.time;this.reply=this.time+(this.reduced?420:1030)
     }
   }
   step(ms){
     if(this.help)return;
     this.time+=ms;
     if(this.over)return;
     if(this.time>=this.reply){
       this.round.reply(this.level);this.refresh();this.played=this.time;this.reply=Infinity
     }
   }
   delay(){
     if(this.help)return 240;
     if(!this.reduced&&this.progress<1)return 0;
     if(!this.over&&this.state.turn)return 45;
     return this.reduced?320:80
   }
 }
 globalThis.PawTable={Table,layout,W,H}
})();
