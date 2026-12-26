'use strict';
// Keep automatic surprises and on-demand previews on separate shuffle cycles.
(()=>{
 const toys={yarn:['毛线球','拖住毛线球，甩出去'],laser:['激光笔','在猫咪周围移动鼠标'],box:['纸箱诱惑','轻点纸箱，看看谁在里面']};
 class Breaks{
   constructor(random=Math.random){
     this.random=random;this.bag=[];this.last=null;this.usedAt=-Infinity;
     this.cooldown=0;this.wait=9000+random()*6000
   }
   due(now,lastInput){
     const idle=now-lastInput;
     return lastInput>this.usedAt&&now>=this.cooldown&&idle>=this.wait&&idle<17000
   }
   pick(now){
     if(!this.bag.length)this.bag=[...PawLoaf.kinds];
     const candidates=this.bag.filter(k=>k!==this.last);
     const key=candidates[Math.floor(this.random()*candidates.length)];
     this.bag.splice(this.bag.indexOf(key),1);
     this.last=key;this.usedAt=now;this.cooldown=now+45000+this.random()*45000;
     this.wait=9000+this.random()*6000;
     return key
   }
 }
 function bar(onSelect){
   const el=document.querySelector('#toys'),tip=document.createElement('span');
   const buttons=[];
   for(const [key,[label]] of [...Object.entries(toys),['close',['收起玩具']]]){
     const b=document.createElement('button');
     b.type='button';b.setAttribute('aria-label',label);b.title=label;b.dataset.toy=key;
     b.append(PawUI.icon(key));
     b.onclick=()=>onSelect(key==='close'?null:key);
     el.append(b);buttons.push(b)
   }
   el.insertBefore(tip,buttons.at(-1));
   el.oncontextmenu=e=>e.preventDefault();
   return {
     show(kind){
       el.hidden=!kind;
       if(!kind)return;
       tip.textContent=toys[kind][1];
       for(const b of buttons)b.setAttribute('aria-pressed',b.dataset.toy===kind)
     },
     bounds(cx,y,zoom){
       el.style.left=cx+'px';el.style.top=y+'px';
       el.style.transform='translateX(-50%) scale('+Math.max(.78,Math.min(1.13,zoom))+')';
       const {x:left,y:top,width,height}=el.getBoundingClientRect();
       return {kind:'toy',x:left,y:top,width,height}
     }
   }
 }
 window.PawPlay={toys,Breaks,bar}
})();
