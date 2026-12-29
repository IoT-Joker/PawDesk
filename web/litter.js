'use strict';
// Coordinates on the unmirrored pet stage. Keep the piles on the viewer's
// right even when the user swaps the mouse and keyboard hands.
globalThis.PawLitter=(()=>{
 // Non-overlapping patches on the pet's right. Back row has extra room to
 // scatter sideways. Coordinates are in the pet's unscaled 564 × 480 frame.
 const patches=[[375,265,421,317],[421,265,467,317],[467,265,513,317],
                [383,213,447,265],[447,213,511,265]];
 const TAU=Math.PI*2;
 // A layer is its vertical gradient span and silhouette. Draw bottom to top.
 const forms=[
   [ // classic coil
     [-3,15,'M-12 -2 C-21 0 -23 10 -15 13 C-9 16 9 16 15 13 C23 9 20 0 12 -2Z'],
     [-10,6,'M-8 -9 C-16 -8 -19 1 -11 4 C-6 6 7 6 12 3 C18 -1 14 -9 6 -9Z'],
     [-18,-3,'M-3 -17 C2 -19 11 -12 9 -7 C8 -2 -8 -2 -9 -6 C-11 -11 0 -10 -3 -17Z']
   ],
   [ // low folded curl
     [-5,15,'M-9 -4 C-23 -2 -23 11 -14 14 Q-5 17 12 14 C22 12 22 3 13 0 C7 -3 -1 -2 -9 -4Z'],
     [-14,6,'M11 -13 C9 -7 19 -6 14 1 C10 7 -12 8 -15 1 C-18 -6 -8 -9 -2 -9 Q5 -9 8 -14 Q11 -17 11 -13Z']
   ],
   [ // tilted spiral
     [-2,16,'M-14 1 C-23 3 -20 15 -11 15 Q3 17 14 12 C23 8 18 -2 11 -2Z'],
     [-10,8,'M-8 -6 C-21 -3 -16 9 -8 7 Q4 6 14 1 C21 -4 12 -12 3 -9Z'],
     [-17,-4,'M-9 -16 C-2 -11 6 -19 10 -11 C13 -5 1 -4 -6 -4 Q-14 -4 -12 -15 Q-12 -18 -9 -16Z']
   ],
   [ // stubby mound with a small separate nugget
     [-9,15,'M-16 -2 Q-23 6 -16 12 C-11 17 4 16 8 11 C15 5 10 -6 0 -7 Q-10 -11 -16 -2Z'],
     [-15,3,'M-9 -14 C-5 -10 6 -12 6 -4 C6 4 -12 5 -15 -1 C-18 -7 -7 -8 -9 -14Z'],
     [3,15,'M9 9 Q9 4 14 4 C22 3 22 14 16 15 Q7 16 9 9Z']
   ],
   [ // tall, tightly wound tip
     [3,15,'M-10 4 C-22 6 -18 15 -9 15 L8 15 C19 15 21 5 11 3Z'],
     [-3,9,'M-8 -2 C-17 -1 -17 8 -8 8 Q3 10 12 7 C19 2 12 -4 6 -3Z'],
     [-10,1,'M-9 -8 C-16 -5 -13 0 -6 1 L7 0 C15 -1 10 -10 4 -10Z'],
     [-18,-6,'M3 -18 Q-1 -14 -5 -14 C-13 -10 -7 -5 1 -6 C8 -6 10 -12 3 -18Z']
   ]
 ];
 const glints=[
   [[-14,5],[-9,-2],[0,-11]], [[-15,6],[-10,-2],[5,-7]],
   [[-14,8],[-10,0],[-6,-10]], [[-15,5],[-10,-4],[13,8]],
   [[-12,9],[-10,3],[-8,-4],[-3,-11]]
 ];
 function oval(c,x,y,a,b,color,tilt=0){
    c.fillStyle=color;c.beginPath();c.ellipse(x,y,a,b,tilt,0,TAU);c.fill()
 }
 function sparkle(c,x,y,r){
   c.save();c.translate(x,y);c.scale(r,r);
   c.beginPath();c.moveTo(0,-1.25);
   c.quadraticCurveTo(.13,-.14,1,0);c.quadraticCurveTo(.13,.14,0,1.25);
   c.quadraticCurveTo(-.13,.14,-1,0);c.quadraticCurveTo(-.13,-.14,0,-1.25);
   c.closePath();c.strokeStyle='#e9910d';c.lineWidth=.4;c.lineJoin='round';c.stroke();
   c.fillStyle='#fffbd0';c.fill();c.restore()
 }
 function swirl(c,p,now,reduced){
   c.save();
   c.scale(p.w,p.h);
   if(p.golden){
      // Reuse the existing pet clock. There is no glitter timer while idle.
      const wave=reduced?0:Math.sin(now*.003+p.id*2);
      const halo=c.createRadialGradient(0,0,7,0,0,31);
      halo.addColorStop(0,'#ffd43d8c');halo.addColorStop(1,'#ffd63300');
      oval(c,0,0,31,31,halo);
      sparkle(c,-17,-11,4.6+wave);
      sparkle(c,15,-17,3.2-wave);
      sparkle(c,22,1,2.3+.6*wave)
   }
   oval(c,1,15,20,3.5,'#46241b38');
   oval(c,0,14,16,2.5,'#44231f44');
   c.translate(0,13);c.rotate(p.angle);c.translate(0,-13);
   if(p.flip)c.scale(-1,1);
   c.lineCap=c.lineJoin='round';c.lineWidth=1.65;c.strokeStyle=p.golden?'#944b08':'#542e20';
   for(const layer of forms[p.shape]){
      const [top,bottom,path]=layer;
      const color=c.createLinearGradient(-3,top,1,bottom);
      if(p.golden){
         color.addColorStop(0,'#fff7a7');color.addColorStop(.24,'#ffcf22');
         color.addColorStop(.45,'#fff285');color.addColorStop(.62,'#ffbf08');
         color.addColorStop(.87,'#dc7500');color.addColorStop(1,'#ffa817')
      }else{
         color.addColorStop(0,top<-8?'#f2ad67':'#d88d4e');
         color.addColorStop(.64,top<-8?'#b36a38':'#9e562e');color.addColorStop(1,'#66331e')
      }
      c.fillStyle=color;
      const outline=layer[3]??=new Path2D(path);
      c.fill(outline);c.stroke(outline)
   }
   for(const [x,y] of glints[p.shape])oval(c,x,y,1.35,2.2,p.golden?'#ffffe1':'#ffdfaad1',.6);
   c.restore()
 }
 function place(seed,id,s,quantity){
   // Identical saved seeds reproduce exactly the same pose after resize or restart.
   let state=seed;
   const random=()=>{
      state=(state+0x9e3779b9)>>>0;
      let x=Math.imul(state^(state>>>16),0x21f0aaad);
      x=Math.imul(x^(x>>>15),0x735a2d97);
      return ((x^(x>>>15))>>>0)/4294967296
   };
   const shape=seed%forms.length;
   const w=(shape===4 ? .77 : .81)+random()*.19;
   const h=[.86,.76,.81,.78,.93][shape]+random()*.14;
   const [left,top,right,bottom]=patches[id];
   const width=44*w,height=39*h;
   const x=230+(left-230+1+random()*(right-left-width-2))*s;
   const y=405+(top-405+1+random()*(bottom-top-height-2))*s;
   return {id,shape,w,h,angle:(random()-.5)*.25,flip:random()<.5,quantity,
     cx:x+width*s/2,cy:y+height*s/2,kind:'ellipse',x,y,width:width*s,height:height*s}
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
      this.count=0;this.piles=[];this.seeds=[];this.golden=[];this.fx=null;this.cancel()
   }
   sync(count,visible,s,seeds=this.seeds,removed=-1,golden=this.golden){
      if(this.count===count&&this.visible===visible&&this.s===s&&this.seeds===seeds&&this.golden===golden)return;
      const old=this.piles.find(p=>p.id===removed);
      if(old&&seeds[removed]!==this.seeds[removed])this.fx={...old,start:performance.now()};
      this.count=count;this.visible=visible;this.s=s;this.seeds=seeds;this.golden=golden;this.cancel();
      this.piles=[];
      if(!visible){this.fx=null;return}
      // Retain the actual slot IDs. The pet sends them back when the user scoops.
      seeds.forEach((seed,id)=>{
         if(!seed)return;
         const quantity=id===3?1+Math.max(0,count-patches.length):1;
         const pile=place(seed,id,s,quantity);
         pile.golden=!!golden[id];
         this.piles.push(pile)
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
         swirl(c,p,now,reduced);
         if(p.quantity>1){
            const n='×'+p.quantity;
            c.font='bold 14px "Segoe UI",sans-serif';c.textAlign='center';c.textBaseline='middle';
            const width=c.measureText(n).width+12;
            c.beginPath();c.roundRect(-width/2,-32,width,20,10);
            c.fillStyle='#fff4ce';c.strokeStyle='#693622';c.lineWidth=1.6;c.fill();c.stroke();
            c.fillStyle='#693622';c.fillText(n,0,-22)
         }
         if(this.hover===p.id||this.pressed===p.id){
            if(p.id===2||p.id===4)c.scale(-1,1);
            shovel(c)
         }
         c.restore()
      }
      if(this.fx){
         const t=Math.max(0,(now-this.fx.start)/350);
         if(reduced||t>=1)this.fx=null;
         else{
            c.translate(this.fx.cx,this.fx.cy);c.scale(s,s);c.globalAlpha*=1-t;
            const stars=this.fx.golden?10:6;
            for(let i=0;i<stars;i++){
               const a=i*TAU/stars,r=8+t*(this.fx.golden?32:20);
               if(this.fx.golden){sparkle(c,Math.cos(a)*r,Math.sin(a)*r-t*20,i%2?6:3.5);continue}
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
