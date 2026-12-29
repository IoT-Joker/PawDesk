'use strict';
// Coordinates on the unmirrored pet stage. Keep the piles on the viewer's
// right even when the user swaps the mouse and keyboard hands.
globalThis.PawLitter=(()=>{
 const places=[[391,296],[440,298],[487,293],[414,256],[462,253]];
 const TAU=Math.PI*2;
 function oval(c,x,y,a,b,color,tilt=0){
    c.fillStyle=color;c.beginPath();c.ellipse(x,y,a,b,tilt,0,TAU);c.fill()
 }
 function swirl(c,id){
   oval(c,1,14.5,20,3.7,'#46241b38');
   oval(c,0,14,16,2.5,'#44231f44');
   c.lineCap=c.lineJoin='round';
   function tier(y,h,light,dark,path){
      const color=c.createLinearGradient(-4,y,1,y+h);
      color.addColorStop(0,light);color.addColorStop(.65,dark);color.addColorStop(1,'#66331e');
      c.fillStyle=color;c.strokeStyle='#502b1f';c.lineWidth=1.7;
      c.beginPath();path();c.closePath();c.fill();c.stroke()
   }
   c.save();if(id%2)c.scale(-1,1);
   tier(-3,18,'#d48b49','#99522c',()=>{
     c.moveTo(-12,-2);c.bezierCurveTo(-21,0,-23,10,-15,13);
     c.bezierCurveTo(-9,16,9,16,15,13);c.bezierCurveTo(23,9,20,0,12,-2)
   });
   tier(-10,16,'#e5a15d','#a95d31',()=>{
     c.moveTo(-8,-9);c.bezierCurveTo(-16,-8,-19,1,-11,4);
     c.bezierCurveTo(-6,6,7,6,12,3);c.bezierCurveTo(18,-1,14,-9,6,-9)
   });
   tier(-18,15,'#f7b56f','#b46633',()=>{
     c.moveTo(-3,-17);c.bezierCurveTo(2,-19,11,-12,9,-7);
     c.bezierCurveTo(8,-2,-8,-2,-9,-6);c.bezierCurveTo(-11,-11,0,-10,-3,-17)
   });
   oval(c,-14,5,1.5,2.7,'#ffe6aaad',.4);
   oval(c,-9,-2,1.5,2.3,'#ffe1a6c9',.66);
   oval(c,0,-11,1.2,2,'#fff1c4b8',.55);
   c.restore()
 }
 function shovel(c){
   c.save();c.translate(12,-22);c.rotate(.54);c.lineWidth=1.8;
   c.strokeStyle='#3d3434';c.fillStyle='#8ddac4';
   c.beginPath();c.roundRect(-2,-6,4,15,2);c.fill();c.stroke();
   c.beginPath();c.roundRect(-5,-12,10,8,3);c.fill();c.stroke();
   c.fillStyle='#284848';c.fillRect(-3,-10,6,2.7);
   c.beginPath();c.moveTo(-7,5);c.lineTo(7,5);c.lineTo(7,10);
   c.quadraticCurveTo(7,16,0,19);c.quadraticCurveTo(-7,16,-7,10);c.closePath();
   c.fillStyle='#e3f0f4';c.fill();c.stroke();c.fillStyle='#a0b6c0';
   for(const x of [-3,0,3])c.fillRect(x-.7,8,1.4,5);
   c.restore()
 }
 return class PawLitter {
   constructor(){
      this.count=0;this.piles=[];this.slots=[];this.fx=null;this.cancel()
   }
   sync(count,visible,s,removed=-1){
      if(this.count===count&&this.visible===visible&&this.s===s)return;
      if(count<this.count){
         const old=this.piles.find(p=>p.id===removed);
         if(old)this.fx={...old,start:performance.now()};
         this.slots=this.slots.filter(id=>id!==removed)
      }
      this.count=count;this.visible=visible;this.s=s;this.cancel();
      const size=Math.min(places.length,count);
      this.slots.length=Math.min(this.slots.length,size);
      for(let id=0;this.slots.length<size;id++)if(!this.slots.includes(id))this.slots.push(id);
      if(!visible){this.fx=null;this.piles=[];return}
      this.piles=this.slots.map((id,i)=>{
         const [x,y]=places[id],cx=230+(x-230)*s,cy=405+(y-405)*s;
         const width=46*s,height=40*s;
         return {id,cx,cy,kind:'ellipse',x:cx-width/2,y:cy-height/2,width,height,
            quantity:i===size-1?count-size+1:1}
      })
   }
   hit(x,y){
      return this.piles.find(p=>((x-p.cx)/p.width)**2+((y-p.cy)/p.height)**2<=.25)?.id??-1
   }
   down(x,y){
      this.pressed=this.hit(x,y);return this.pressed>=0
   }
   up(x,y){
      const id=this.pressed;this.cancel();
      return this.hit(x,y)===id?id:-1
   }
   cancel(){this.hover=this.pressed=-1}
   draw(c,now,reduced){
      if(!this.piles.length&&!this.fx)return;
      const s=this.s;
      c.save();
      for(const p of this.piles){
         c.save();c.translate(p.cx,p.cy);c.scale(s,s);
         if(this.pressed===p.id&&!reduced)c.scale(.91,.91);
         swirl(c,p.id);
         if(p.quantity>1){
            const n='×'+p.quantity;
            c.font='bold 14px "Segoe UI",sans-serif';c.textAlign='center';c.textBaseline='middle';
            const width=c.measureText(n).width+12;
            c.beginPath();c.roundRect(-width/2,-32,width,20,10);
            c.fillStyle='#fff4ce';c.strokeStyle='#693622';c.lineWidth=1.6;c.fill();c.stroke();
            c.fillStyle='#693622';c.fillText(n,0,-22)
         }
         if(this.hover===p.id||this.pressed===p.id)shovel(c);
         c.restore()
      }
      if(this.fx){
         const t=Math.max(0,(now-this.fx.start)/350);
         if(reduced||t>=1)this.fx=null;
         else{
            c.translate(this.fx.cx,this.fx.cy);c.scale(s,s);c.globalAlpha*=1-t;
            for(let i=0;i<6;i++){
               const a=i*TAU/6,r=8+t*20;
               c.save();c.translate(Math.cos(a)*r,Math.sin(a)*r-t*13);c.rotate(t);
               c.beginPath();c.moveTo(0,-6);c.lineTo(1.5,-1.5);c.lineTo(5,0);c.lineTo(1.5,1.5);
               c.lineTo(0,6);c.lineTo(-1.5,1.5);c.lineTo(-5,0);c.lineTo(-1.5,-1.5);c.closePath();
               c.fillStyle=i%2?'#fff6bc':'#ffcf52';c.fill();c.restore()
            }
         }
      }
      c.restore()
   }
 }
})();
