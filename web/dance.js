'use strict';
// Half-beat keys: head lead, lift, tilt, left and right wrist offsets,
// pad rotation toward the viewer. Offsets are measured from each shoulder.
(() => {
 const pi=Math.PI,tau=2*pi,beat=.5,duration=8,wrap=(v,m)=>(v%m+m)%m;
 const clamp=x=>Math.max(0,Math.min(1,x)),mix=(a,b,x)=>a+(b-a)*x;
 const smooth=x=>(x=clamp(x),x*x*(3-2*x));
 const keys=[
 // Mirrored disco reaches.
 [-22,-7,-10, 70,-90,  0, 84, 1,0],
 [ -2,11,  2, 83,  0, 62, 21,.5,.1],
 [ 22,-7, 10,  0, 84, 70,-90, 0,1],
 [  1,12, -2, 65, 20, 92, -7,.2,.5],
 [-28,-9,-13, 74,-83, -7, 72, 1,0],
 [ -6, 7, -2, 86,-15, 70, 19,.6,.3],
 [ 25,-9, 13, -7, 72, 74,-83, 0,1],
 [  3,10,  3, 26, 53, 64, 21, 0,.3],
 // Two side steps with the paws crossing the chest.
 [-29, 1,-13,103,-32,-66, 30, 1,0],
 [-12,11, -5, 65, 16,-19, 55,.6,0],
 [ 29, 1, 13,-66, 30,103,-32, 0,1],
 [ 12,11,  5,-19, 55, 65, 16, 0,.6],
 // Soft clap, open, clap, gather.
 [  0, 2,  0,-21, 16,-21, 16, 0,0],
 [  0,-6,  0, 73,-38, 73,-38, 1,1],
 [  0, 1, -3,-21, 16,-21, 16, 0,0],
 [  0,15,  0, 42, 48, 42, 48,.1,.1],
 // Hop, and two beckoning paws.
 [  0,-6,  0, 76,-87, 76,-87, 1,1],
 [  0,14,  0, 80, 11, 80, 11,.4,.4],
 [-24,-5,-14, 53,-57, 54,-85, 1,1],
 [-14, 6, -7, 71, -5, 72,-51,.7,1],
 [ 24,-5, 14, 54,-85, 53,-57, 1,1],
 [ 14, 6,  7, 72,-51, 71, -5, 1,.7],
 [  0,-8,  0, 57,-86, 57,-86, 1,1],
 [  0,11, -1,  3, 56,  3, 56, 0,0],
 // Reach the opposite diagonal, then one last hop.
 [ 25,-6, 12, 73,-89, 51, 72, 1,0],
 [  5, 9,  1, 85,  6, 85,  6,.6,.6],
 [-25,-6,-12, 51, 72, 73,-89, 0,1],
 [ -4,16, -1, 21, 57, 21, 57,.1,.1],
 [  0,-4,  0, 83,-80, 83,-80, 1,1],
 [  0,12,  1, 67, 22, 67, 22,.6,.6],
 [ -7,-1,  6,  9, 85,  9, 85, 0,0],
 [ -5, 9,  2, 72, 18,  4, 66,.5,0],
 ];
 // Non-overshooting cubic Hermite splines keep the lifts relaxed and the
 // claps from passing through one another at the point of contact.
 function sample(b,col){
   const x=wrap(b*2,keys.length), k=Math.floor(x), t=x-k;
   const get=i=>keys[wrap(k+i,keys.length)][col];
   const p=get(-1),a=get(0),z=get(1),n=get(2);
   const slope=(a,b)=>a*b>0?2*a*b/(a+b):0;
   return mix(a,z,t*t*(3-2*t))+t*(1-t)*((1-t)*slope(a-p,z-a)-t*slope(z-a,n-z));
 }
 const box=(b,start,end,edge=.09)=>smooth((b-start)/edge)*smooth((end-b)/edge);
 function jump(b){
   return [8,14].reduce((j,t)=>j+Math.max(0,1-((b-t)/.36)**2)*(t===8?29:34),0);
 }
 function disc(c,x,y,rx,ry,col,rot=0){
   c.fillStyle=col;c.beginPath();c.ellipse(x,y,rx,ry,rot,0,tau);c.fill();
 }
 function stroke(c,x,y,x2,y2,color,width){
   c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.stroke();
 }

 // Keep each cat's own gradients, stripes, outline, whiskers and eye color.
 // Only the two closed eyelids change on a happy jump.
 function coat(book,id){
   const arms=['left','right'].map(side=>{
     const ops=book.items[id+'-'+side].map(n=>book.ops[n]);
     const style=key=>ops.find(r=>r[0]===key)[1];
     return {fill:style('=fillStyle'),edge:style('=strokeStyle')};
   });
   const name=id+'-blink',ops=book.items[name].map(n=>book.ops[n]);
   for(let i=1;i<ops.length;i++){
     const [op,x,y,u,v]=ops[i];
     if(op!=='quadraticCurveTo'||x!==0||y!==7.5||u!==13||v!==1)continue;
     ops[i-1]=['moveTo',-11,2];
     ops[i]=['quadraticCurveTo',0,-14,11,2];
     if(ops[i+2]?.[0]==='=lineWidth')ops[i+2]=['=lineWidth',3.25];
   }
   return {arms,happy:{ops,items:{[name]:ops.map((_,i)=>i)}}}
 }
 async function prepare(id){
   const {arms,happy}=coat(await PawVectors.load('cats'),id);
   const name=id+'-blink';
   const smile=await PawVectors.layer(name,PawLayers.images[name],happy);
   return {id,arms,smile}
 }
 function brush(c,spec,side,sx,sy,x,y){
   if(!Array.isArray(spec))return spec;
   if(spec[0]==='linear')return PawVectors.color(c,['linear',[sx,sy,x,y],...spec.slice(2)]);
   // Align the native upright stripe pattern with this moving foreleg.
   const tile=PawVectors.color(c,spec),dx=x-sx,dy=y-sy;
   const m=new DOMMatrix().translate(sx,sy).rotate(Math.atan2(-dx,dy)*180/pi)
     .scale(1,Math.max(.3,Math.hypot(dx,dy)/112)).translate(side===-1?-200:-265,-211);
   tile.setTransform(m.multiply(new DOMMatrix(spec.slice(3))));
   return tile
 }
 function wrist(side,b,sx,sy,amount){
    // Travel below the shoulder when opening and closing a clap. Passing
    // through the joint would flip the mittens and stripes for a frame.
    const arc=10*box(b,5.69,6,.13)+32*(box(b,6,6.39,.14)+box(b,6.61,7,.14));
    const j=side===-1?3:5;
    const ax=mix(14,sample(b,j)+9*box(b,11.12,11.5,.16),amount);
    const ay=mix(50,sample(b,j+1)+arc,amount);
    const ff=smooth(sample(b,side===-1?7:8));
    return {side,sx,sy,ax,ay,x:sx+ax*side,y:sy+ay,ff}
 }
 // A continuous, tapered limb through the shoulder, elbow and wrist.
 function paw(c,b,{side,sx,sy,ax,ay,x,y,ff},{fill,edge}){
    const l=Math.max(1,Math.hypot(ax,ay));
    // Keep the elbow projection inside the reach, even for strongly foreshortened
    // poses. The normal flips continuously as a paw sweeps past the chest.
    const bend=(17+40*clamp((113-l)/68))*Math.tanh((ax-ay)*2.2/l);
    const push=.5+.23*smooth(ay/65)*smooth((108-l)/30);
    const cx=sx+side*(ax*push-ay/l*bend),cy=sy+ay*push+ax/l*bend;
    let one=[],two=[];
    for(let i=0;i<=19;i++){
       const t=i/19,u=1-t,px=u*u*sx+2*t*u*cx+t*t*x,py=u*u*sy+2*t*u*cy+t*t*y;
       const dx=u*(cx-sx)+t*(x-cx),dy=u*(cy-sy)+t*(y-cy),d=Math.hypot(dx,dy)||1;
       const radius=14.8-4.5*t+2.8*ff*smooth((t-.68)/.32);
       one.push([px-dy/d*radius,py+dx/d*radius]);two.push([px+dy/d*radius,py-dx/d*radius]);
    }
    const arm=new Path2D();
    arm.moveTo(...one[0]);one.slice(1).forEach(p=>arm.lineTo(...p));
    const u=one[19];let theta=Math.atan2(u[1]-y,u[0]-x);
    arm.arc(x,y,10.3+2.8*ff,theta,theta-pi,true);
    two.reverse().forEach(p=>arm.lineTo(...p));
    const start=two[19];theta=Math.atan2(start[1]-sy,start[0]-sx);
    arm.arc(sx,sy,14.8,theta,theta-pi,true);arm.closePath();
    const border=fill==='#19171b'
       ?['linear',[],0,'#f7eee200',.29,'#f7eee217',.77,'#f4ebdfc4',1,'#f5eddf']:edge;
    c.lineWidth=3.2;c.strokeStyle=brush(c,border,side,sx,sy,x,y);c.stroke(arm);
    c.fillStyle=brush(c,fill,side,sx,sy,x,y);c.fill(arm);
    if(ff>.02){
       c.save();c.translate(x,y);c.rotate(side*(.18+.32*Math.sin(b*pi+.2)));
       c.scale(.8+.2*ff,ff);c.globalAlpha*=ff;
       const pink='#ffad9f';
       disc(c,0,2.3,5.6,4.2,pink);disc(c,0,.5,3.8,3.8,pink);
       for(let i=-1;i<=1;i++)disc(c,i*5.9,-6+Math.abs(i)*1.9,2.15,2.7,pink,i*.44);
       c.restore()
    }
 }
 function star(c,x,y,r,ink){
   c.save();c.translate(x,y);c.scale(r*.84,r);c.fillStyle=ink;c.beginPath();
   c.moveTo(0,-1);
   for(let i=0;i<4;i++){c.quadraticCurveTo(.12,-.11,1,0);c.rotate(pi*.5)}
   c.fill();c.restore()
 }
 function note(c,x,y,s,rot,color,pair){
   c.save();c.translate(x,y);c.rotate(rot);c.scale(s,s);
   const dot=(a,b)=>disc(c,a,b,5.9,4.1,color,-.34);
   dot(-3,8);stroke(c,1.35,7,1.35,-10,color,3.2);
   if(pair){
      stroke(c,1.3,-10,16,-13,color,4.7);stroke(c,16,-13,16,3,color,3.1);dot(11.7,4.8);
   }else{
      c.lineWidth=3.7;c.strokeStyle=color;c.beginPath();c.moveTo(1.35,-10);c.bezierCurveTo(3,-5,11,-6,9,1);c.stroke()
   }
   c.restore()
 }
 function accents(c,b){
   for(const [t,side,y,pair,color] of [[-.35,-1,146,0,'#eb8753'],[.72,1,116,1,'#339e99'],[2.15,-1,121,1,'#4aabaa'],[3.12,1,151,0,'#eb8753'],[4.18,-1,170,0,'#e89455'],[5.18,1,163,1,'#56a4aa'],[7.78,-1,165,1,'#479f9c'],[8,1,138,0,'#ec8957'],[9.67,1,133,1,'#ef945a'],[10.15,-1,167,0,'#43a6a2'],[11.75,-1,104,1,'#e98c60'],[12.77,1,135,0,'#42a6a0'],[13.95,-1,154,0,'#43a6a2'],[14.15,1,158,1,'#ed8952']]){
       const a=wrap(b-t,16)/1.94;if(a>=1)continue;
       const x=231+side*(155+20*a+7*Math.sin(pi*a)),h=y-68*a;
       const s=box(a,0,1,.23);
       note(c,x,h,.94*s,side*(.2+.22*Math.sin(a*tau)),color,pair);
       star(c,x-20*side,h-17,4.5*s,'#e3a02d')
   }
 }
 function rays(c,b,x,y,side){
   for(const a of [-.56,0,.56]){
     const d=a+(side<0?-2.24:-.91);
     const r=17+b*16,L=(a===0?13:8)*Math.sin(b*pi);
     stroke(c,x+Math.cos(d)*r,y+Math.sin(d)*r,x+Math.cos(d)*(r+L),y+Math.sin(d)*(r+L),'#e79b31',2.9*Math.sin(pi*b)+.02);
   }
 }
 function pose(seconds,reduced=false){
   const b=wrap(seconds/beat,16),wave=Math.sin(pi*b);
   const amount=reduced ? .32 : 1;
   const sway=sample(b-.035,0)*amount, bob=sample(b-.045,1)*amount;
   const roll=sample(b-.095,2)*pi/180*amount;
   const bounce=box(b,7.38,7.84,.2)+box(b,8.29,8.74,.2)+box(b,13.38,13.84,.2)+box(b,14.29,14.74,.2);
   const bx=sample(b+.027,0)*1.18*amount,by=sample(b+.018,1)*1.34*amount;
   const gazeX=sample(b+.12,0)*.17,gazeY=-2.3+3*Math.sin((b-.1)*pi);
   const blink=box(b,1.42,1.68,.055)+box(b,3.62,3.85,.055)+box(b,6.88,7.14,.06)+box(b,10.34,10.57,.07)+box(b,15.31,15.55,.06);
   const joy=Math.max(box(b,7.74,8.28,.09),box(b,13.74,14.36,.09));
   const p={
     body:{x:bx,y:by},head:{x:sway,y:bob},gaze:{x:gazeX,y:gazeY},breath:0,turn:0,
     tail:amount*(19*Math.sin(pi*b-.9)+6*Math.cos(pi*b/2)+3*wave),
     tip:-10*amount*Math.sin(b*pi*2-.4)
   };
   const row=211+.493*by;
   const paws=[wrist(-1,b,200+.493*bx,row+roll*24,amount),wrist(1,b,264+.493*bx,row-roll*24,amount)];
   const ears=[4*Math.sin(tau*b-.78)+sway*.1,3.6*Math.sin(tau*b-.05)+sway*.1];
   return {...p,b,roll,row,paws,blink,joy,ears:ears.map(v=>v*amount),decor:!reduced,
     jump:reduced?0:jump(b),bounce:reduced?0:bounce}
 }
 function draw(c,skin,p){
   const {id,arms,smile}=skin,{b,bounce,roll,row,paws:[L,R],blink,joy,ears,decor}=p;
   c.save();c.lineCap='round';c.lineJoin='round';
   if(decor)accents(c,b);
   c.save();c.translate(231,330-p.jump);c.scale(1+.024*bounce,1-.042*bounce);c.translate(-231,-330);
   PawArt.rear(c,id,p);
   PawArt.torso(c,id+'-chest',p);
   paw(c,b,L,arms[0]);paw(c,b,R,arms[1]);
   c.save();c.translate(231+p.head.x,126+p.head.y);c.rotate(roll);c.translate(-231,-126);
   if(id==='black')disc(c,231,96,8,6.35,'#19171b');
   if(joy>.47)PawArt.face(c,id,'blink',0,0,ears,0,smile);
   else PawArt.face(c,id,blink>.55?'blink':'face',p.gaze.x,p.gaze.y,ears,blink);
   if(joy>.01){
     c.globalAlpha*=.72*joy;
     for(const x of [194,268])disc(c,x,143,6.6,3.1,'#ee938e');
   }
   c.restore();
   if(decor) {
     for(const t of [0,1,2,3,4,5,8,9,10,11,12,13,14]){
        const a=wrap(b-t+.14,16)/.44;
        if(a>=1)continue;
        if([0,2,4,8,9,11,12,14].includes(t))rays(c,a,L.x,L.y,-1);
        if([1,3,5,8,10,11,13,14].includes(t))rays(c,a,R.x,R.y,1);
     }
     for(const t of [6,7]){
        const k=wrap(b-t+.02,16)/.43;
        if(k<1){
           const f=Math.sin(k*pi),d=22+k*18;
           for(const s of [-1,1])star(c,232+d*s,row+1,8*f,'#ffca57');
           star(c,232,row+35+k*16,6*f,'#efaa4c')
        }
     }
   }
   c.restore();
   if(decor){
      for(const t of [8.35,14.35]){
         const k=wrap(b-t,16)/.42;
         if(k<1)for(const s of [-1,1]){
           const v=231+s*(67+k*23);
           disc(c,v,323-11*k,6*Math.sin(k*pi),2*Math.sin(k*pi),'#e7a449',s*-.6);
           disc(c,v-6*s,323-22*k,3*Math.sin(k*pi),1.8*Math.sin(k*pi),'#e7a449',s*-.98)
         }
      }
   }
   c.restore()
 }
 window.PawDance={prepare,coat,pose,draw,duration}
})();
