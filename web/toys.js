'use strict';
// All targets are in the unmirrored stage. Only the ball and carton take pointer ownership.
(()=>{
 const tau=2*Math.PI,clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t;
 const ease=v=>{const t=clamp(v);return t*t*(3-2*t)};
 const ramp=(t,a,b)=>ease((t-a)/(b-a));
 const point=(x,y)=>({x,y});
 const paths=new Map();
 function path(c,d,fill,edge,w=1){
   if(!paths.has(d))paths.set(d,new Path2D(d));
   const p=paths.get(d);
   if(fill){c.fillStyle=fill;c.fill(p)}
   if(edge){c.strokeStyle=edge;c.lineWidth=w;c.stroke(p)}
 }
 function ellipse(c,x,y,w,h,color,angle=0){
   c.fillStyle=color;c.beginPath();c.ellipse(x,y,w,h,angle,0,tau);c.fill()
 }
 function shade(c,y0,y1,...colors){
   const g=c.createLinearGradient(0,y0,0,y1);
   colors.forEach((col,i)=>g.addColorStop(i/(colors.length-1),col));return g
 }
 function twinkles(c,x,y,k,n,spread){
   if(k<=0||k>=1)return;
   for(let i=0;i<n;i++){
     const a=-Math.PI*.5+(i/(n-1)-.5)*2.8,r=spread*(.45+.62*ease(k));
     const z=Math.sin(Math.PI*k)*(i%2?.66:1);
     c.save();c.translate(x+r*Math.cos(a),y+r*Math.sin(a)+9*k*k);c.scale(z,z);c.rotate(.48*k+(i-2)*.21);
     path(c,'M0 -9Q1 -1 7 0Q1 1 0 9Q-1 1 -7 0Q-1 -1 0 -9Z',i%2?'#fff9df':'#ffdf77','#a86636',1.1);
     c.restore()
   }
 }
 // Share tracking across games. Pose fields are independent of the live keyboard rig.
 function look(t,p,q,dt,lean,bow,stretch,closed=0){
   const o=t.offset,k=t.less?.27:1;
   const smooth=(a,b,speed)=>mix(a,b,-Math.expm1(-speed*dt));
   const turn=clamp((q.x-o.x-231)/100,-1,1);
   const down=clamp((q.y-o.y-139)/155,-1,1);
   const r=t.pose;
   r.gaze.x=smooth(r.gaze.x,turn*6.7,24);
   r.gaze.y=smooth(r.gaze.y,down*5,24);
   r.body.x=smooth(r.body.x,lean*k,11);r.body.y=smooth(r.body.y,bow*k,12);
   r.head.x=smooth(r.head.x,(.78*lean+turn*10)*k,19);
   r.head.y=smooth(r.head.y,(bow+down*6+stretch)*k,19);
   r.yaw=smooth(r.yaw,.44*turn,16);r.turn=.57*r.gaze.x;
   r.pitch=smooth(r.pitch,down*.124,17);
   r.breath=p.breath||0;r.tail=p.tail||0;r.tip=p.tip||0;
   const blink=((t.time+1.4)%4.1);
   r.closed=Math.max(closed,clamp(1-Math.abs(blink-.13)/.13));
   r.ears=[turn*3-closed*6,turn*3+closed*6]
 }
 function cat(c,id,t){
   c.save();c.translate(t.offset.x,t.offset.y);
   PawArt.rear(c,id,t.pose);PawArt.front(c,id,t.pose);c.restore()
 }

 // Rotating skein. The highlights travel with each strand; the broad light remains overhead.
 function yarn(c,b,loose){
   const {x,y,spin,squash}=b;
   c.save();c.translate(x,y+29*squash);c.scale(1+squash,1-squash);
   c.beginPath();c.arc(0,0,29,0,tau);c.fillStyle='#b93858';c.fill();
   c.save();c.clip();c.rotate(spin);
   for(let band=0;band<4;band++){
     c.save();c.rotate([.4,-.84,1.55,-.6][band]);
     const n=[13,9,7,5][band];
     for(let i=0;i<n;i++){
       const yy=i*5-30+(band===3?16:0),bend=9+yy*.19;
       c.beginPath();c.moveTo(-33,yy);c.quadraticCurveTo(-2,yy+bend*2,33,yy+1);
       c.strokeStyle='#a12751';c.lineWidth=7.4;c.stroke();
       c.strokeStyle=band%2?'#f06079':'#e3486c';c.lineWidth=5.5;c.stroke();
       c.beginPath();c.moveTo(-30,yy-.7);
       c.quadraticCurveTo(-6,yy+bend*1.58,15,yy+bend*.73-.8);
       c.strokeStyle=band%2?'#ffb2a3':'#ff8f93';c.lineWidth=1.5;c.stroke()
     }
     c.restore()
   }
   c.restore();
   const glow=c.createRadialGradient(-9,-13,2,0,0,30);
   glow.addColorStop(0,'#ffe5bb66');glow.addColorStop(.56,'#ffacc000');glow.addColorStop(1,'#8d184f66');
   ellipse(c,0,0,29,29,glow);
   c.strokeStyle='#792a47';c.lineWidth=2.3;c.beginPath();c.arc(0,0,29,0,tau);c.stroke();
   ellipse(c,-14,-18,5,2,'#fff0d897',-.65);
   if(loose)ellipse(c,-20,-10,2,1.4,'#fff5db',-.62);
   c.restore()
 }
 function thread(c,b){
   const dir=Math.tanh((231-b.x)/62-b.vx*.012);
   const x=b.x,y=b.y,dx=clamp(b.x+dir*96,60,400)-b.x;
   const end=clamp(b.y+68,100,372),sag=Math.min(32,378-end);
   c.beginPath();c.moveTo(x,y+18);
   c.bezierCurveTo(x+dx*.25,y+25,x+dx*.35,end+sag,x+dx*.62,end);
   c.bezierCurveTo(x+dx*.83,end-25,x+dx*.95,end+5,x+dx*.66,end+2);
   c.bezierCurveTo(x+dx*.55,end-4,x+dx*.85,end-4,x+dx,end+sag*.75);
   c.strokeStyle='#913053';c.lineWidth=4;c.stroke();
   c.strokeStyle='#ff7993';c.lineWidth=2;c.stroke()
 }
 const floor=348;
 function ballGame(){
   const b={x:306,y:floor,vx:0,vy:0,spin:0,squash:0};
   let grab=null,releaseDelay=1.45,tilt=0;
   const over=(x,y)=>Math.hypot(x-b.x,y-b.y)<35;
   function move(x,y){
     if(!grab)return over(x,y);
     const now=performance.now();
     const seconds=clamp((now-grab.last)/1000,1/100,.08);
     const nx=clamp(x-grab.x,78,383),ny=clamp(y-grab.y,100,floor);
     const dx=nx-b.x,dy=ny-b.y;
     if(dx||dy){
       b.vx=clamp(mix(b.vx,dx/seconds,.5),-780,780);
       b.vy=clamp(mix(b.vy,dy/seconds,.5),-760,760);
       grab.last=now;grab.travel+=Math.hypot(dx,dy);
       b.spin+=dx/44;b.x=nx;b.y=ny
     }
     return true
   }
   return {
     ball:b,
     regions(){return [{x:b.x-35,y:b.y-35,width:70,height:70}]},
     down(x,y){
       if(!over(x,y)||grab)return false;
       grab={x:x-b.x,y:y-b.y,last:performance.now(),travel:0};
       b.vx=b.vy=0;this.attack=null;b.squash=this.less?0:.09;return true
     },
     move,
     up(x,y){
       if(!grab)return;
       move(x,y);
       if(grab.travel<3){
         b.vx=b.x>230?-248:248;b.vy=-315
       }else if(performance.now()-grab.last>100)b.vx=b.vy=0;
       else if(Math.abs(b.vx)>120&&b.y>=floor-1)b.vy=Math.min(b.vy,-85);
       grab=null;releaseDelay=.45
     },
     cancel(){if(grab){grab=null;b.vx=b.vy=0;releaseDelay=.6}},
     target(dt){
       const count=Math.ceil(dt*120),h=dt/Math.max(1,count);
       b.squash*=Math.exp(-dt*15);
       if(!grab)for(let i=0;i<count;i++){
         const collide=(v,loss)=>{
           if(!this.less)b.squash=Math.max(b.squash,clamp(Math.abs(v)/2800,0,.14));
           return this.less?0:-v*loss
         };
         b.vy+=h*1120;b.x+=h*b.vx;b.y+=h*b.vy;
         if(b.y<100){b.y=100;b.vy=collide(b.vy,.45)}
         if(b.x<78||b.x>383){b.x=clamp(b.x,78,383);b.vx=collide(b.vx,.61)}
         if(b.y>=floor){
           b.y=floor;b.vy=b.vy>63?collide(b.vy,.48):0;
           b.vx*=Math.exp(-h*(this.less?11:2.8))
         }
         if(Math.abs(b.vx)<1)b.vx=0;
         b.spin+=b.vx*h/29
       }
       tilt=mix(tilt,Math.sign(b.vx)*Math.min(1,Math.abs(b.vx)/180),1-Math.exp(-dt*6));
       releaseDelay-=dt;
       return b
     },
     preparing(){return !grab&&releaseDelay<=0&&b.y>305&&Math.abs(b.vx)<138&&Math.abs(b.vy)<120},
     hit(side){
       b.vx=-side*(255+65*Math.cos(this.time*3));b.vy=-125-65*(.5+.5*Math.sin(this.time*2));
       b.squash=.13;releaseDelay=1.8
     },
     draw(c,id){
       c.save();c.lineJoin=c.lineCap='round';
       const k=clamp((b.y-85)/(floor-85));
       ellipse(c,this.offset.x+230,333,76,7,'#37234226');
       ellipse(c,b.x,377,16+12*k,2+3*k,'rgba(49,28,44,'+(.06+.2*k)+')',tilt*.05);
       thread(c,b);
       if(grab||b.y<300){cat(c,id,this);yarn(c,b,true)}
       else{
         c.save();c.translate(this.offset.x,this.offset.y);
         PawArt.rear(c,id,this.pose);c.restore();yarn(c,b,false);
         c.save();c.translate(this.offset.x,this.offset.y);
         PawArt.front(c,id,this.pose);c.restore()
       }
       const hit=this.spark;
       if(hit)twinkles(c,hit.x,hit.y-9,hit.age/.4,4,48);
       c.restore()
     }
   }
 }
 function laserGame(){
   const dot=point(311,334),trail=[];
   let captured=null,away=0,light=1;
   return {
     regions(){return []},down(){return false},move(){return false},up(){},cancel(){trail.length=0;captured=null},
     target(dt,q){
       const local=q&&q.x>=45&&q.x<=415&&q.y>=70&&q.y<=399;
       away=local?0:away+dt;
       const t=this.time;
       if(local){
         dot.x=q.x;dot.y=q.y
       }else if(away>.33&&!this.less){
         const f=-Math.expm1(-dt*11);
         dot.x=mix(dot.x,230+128*Math.sin(t*1.67+.85*Math.sin(t*1.25)),f);
         dot.y=mix(dot.y,318+28*Math.cos(t*3.15),f)
       }
       if(captured&&(Math.hypot(dot.x-captured.x,dot.y-captured.y)>16||t>captured.until))captured=null;
       light=captured?0:1;
       if(!this.less&&light){
         if(!trail.length||Math.hypot(dot.x-trail[0].x,dot.y-trail[0].y)>3)trail.unshift({...dot,t});
         while(trail.length>8||trail.length&&t-trail.at(-1).t>.115)trail.pop()
       }else trail.length=0;
       return dot
     },
     preparing(){return !captured&&dot.y>198},
     hit(){captured={...dot,until:this.time+.35}},
     draw(c,id){
       c.save();c.lineCap=c.lineJoin='round';
       ellipse(c,this.offset.x+230,333,75,7,'#37234226');
       cat(c,id,this);
       if(light){
         for(const v of trail){
           const f=clamp(1-(this.time-v.t)/.12);
           ellipse(c,v.x,v.y,f*4,f*3,'rgba(255,49,79,'+f*.4+')')
         }
         const glow=c.createRadialGradient(dot.x,dot.y,1,dot.x,dot.y,22);
         glow.addColorStop(0,'#ff002cee');glow.addColorStop(.39,'#ff214682');glow.addColorStop(1,'#ff314900');
         ellipse(c,dot.x,dot.y,22,22,glow);
         const pulse=this.less?0:.7*Math.sin(this.time*11);
         ellipse(c,dot.x,dot.y,6+pulse,5+pulse,'#b30c30');
         ellipse(c,dot.x,dot.y,5+pulse,4+pulse,'#ff395c');
         ellipse(c,dot.x,dot.y,2.7,2.3,'#fff6df')
       }
       const hit=this.spark;
       if(hit)twinkles(c,hit.x,hit.y,hit.age/.42,5,34);
       c.restore()
     }
   }
 }
 // Watch, crouch, reach, make contact, then gather the paw back to the chest.
 // Commit to the target at takeoff: a quick change of direction can fool the cat.
 function hunt(dt,p,cursor){
   const q=this.target(dt,cursor),o=this.offset,r=this.pose,ball=!!this.ball;
   if(this.less){this.attack=this.spark=null}
   else if(!this.attack&&this.time>this.next&&this.preparing()){
     this.attack={t:0,x:q.x,y:q.y,side:q.x>231?1:-1}
   }
   if(this.spark&&(this.spark.age+=dt)>.42)this.spark=null;
   const a=this.attack;
   if(a){
     a.t+=dt;
     if(a.t<.24){a.x=q.x;a.y=q.y;a.side=a.x>231?1:-1}
   }
   const age=a?.t||0,side=a?.side||0;
   const coil=ramp(age,0,.16)*(1-ramp(age,.25,.37));
   const strike=ramp(age,.24,.395)*(1-ramp(age,.51,.85));
   const recoil=ramp(age,.45,.55)*(1-ramp(age,.55,.78));
   const shift=clamp((q.x-231)*.23,-31,31);
   o.x=mix(o.x,this.less?0:shift+side*(strike*12-coil*5),-Math.expm1(-dt*8));
   o.y=4*coil+8*strike;
   const dx=(q.x-231-o.x)/100;
   look(this,p,q,dt,clamp(dx*21,-26,26)+side*13*strike+9*coil*Math.sin(age*55),
     5+22*coil+12*strike,4*coil,ball?recoil*.88:0);
   r.tail+=this.less?0:coil*9*Math.sin(54*age);
   for(let i=0;i<2;i++){
     const hand=i?1:-1,watch=hand*dx>0?.92:.2;
     const wrist=r.paws[i],active=side===hand;
     const x=231+hand*32+o.x*.19+watch*dx*11;
     const y=320-watch*9*Math.max(0,-dx*hand+1)-coil*(active?46:5);
     let aimX=x,aimY=y;
     if(active){
       aimX=mix(x,a.x-o.x+side*(ball?11:0)-side*recoil*19,strike);
       aimY=mix(y,a.y-o.y-(ball?18:4),strike);
       // Never stretch a foreleg across the entire stage or fold through its shoulder.
       const sx=(i?265:200)+r.body.x*.493,sy=211+r.body.y*.493;
       const ax=aimX-sx,ay=Math.max(12,aimY-sy),len=Math.min(1,158/Math.hypot(ax,ay));
       aimX=sx+ax*len;aimY=sy+ay*len
     }
     wrist.x=aimX;wrist.y=aimY
   }
   if(a&&age>=.39&&!a.attempted){
     a.attempted=true;
     const paw=r.paws[side===1?1:0];
     if(Math.hypot(q.x-o.x-paw.x,q.y-o.y-paw.y)<(ball?48:24)){
       this.spark={x:q.x,y:q.y,age:0};this.hit(side)
     }
   }
   if(age>.85){this.attack=null;this.next=this.time+(ball?.62:.46)}
 }

 // Kraft carton, folded along the far edge. The stamp, tape, and address label
 // stay on the front, so none of the paper details float with the kitten.
 const ink='#74432f',dark='#593a33';
 function cartonBack(c,fold){
   c.save();c.translate(231,216);c.scale(1,1+fold);
   path(c,'M-90 0L-107 -36Q-108 -41 -103 -41H103Q109 -41 107 -36L90 0Z',shade(c,-41,0,'#ffdd9d','#dda05b'),ink,2.2);
   path(c,'M-99 -37H101M-90 -6H90',null,'#ffedbd',1.6);c.restore();
   path(c,'M141 215H321L353 267H109Z',shade(c,215,267,'#ac663d','#603829'),ink,2.4);
   path(c,'M143 218H318',null,'#f5bc75',2);
   for(const d of [1,-1]){
     c.save();c.translate(231,0);c.scale(d,1);
     path(c,'M90 216V269H122Z','#d28d53',ink,2);
     path(c,'M90 216L122 266V383L93 338Z','#b26a40',ink,2);
     c.translate(106,241);c.rotate(fold*.24);
     path(c,'M-16 -25L43 -14L68 36Q70 40 65 39L16 26Z',shade(c,-22,37,'#ffe3ad','#f5b866'),ink,2.3);
     path(c,'M46 -6L65 35L19 23',null,'#ffe9ab',2);
     path(c,'M-11 -20L17 22',null,'#bd7742',1.7);c.restore()
   }
 }
 function cartonFront(c,pop){
   path(c,'M109 266H353L349 381Q349 388 342 388H120Q113 388 113 381Z',shade(c,266,388,'#cb8046','#f8bc72','#eaa15d'),ink,2.6);
   path(c,'M116 371L117 381Q117 384 122 384H325M345 381L349 295',null,'#ffd391',2);
   path(c,'M208 279H251V387H208Z','#ffe8a8ab');
   path(c,'M214 279V385M245 279V385',null,'#fff6ce80',2);
   path(c,'M111 277H350L347 310L113 306Z','#85452c52');
   c.save();c.translate(231,266);c.scale(1,1+pop);
   path(c,'M-122 0H122L112 33Q111 36 107 36H-107Q-111 36 -112 33Z',shade(c,0,36,'#ffe6ab','#f6c078'),ink,2.2);
   path(c,'M-117 4H117M-105 31H106',null,'#fff0bb',1.8);
   path(c,'M-23 1H20V27L15 23L11 28L6 25L0 29L-4 25L-9 29L-15 24L-23 27Z','#fff2bda8');
   for(const d of [-1,1]){
     c.save();c.scale(d,1);
     path(c,'M63 16H89C95 16 95 24 89 24H63C57 24 57 16 63 16Z','#965729');
     path(c,'M63 25H89',null,'#ffe9ae',1.5);
     c.restore()
   }
   c.restore();
   // Cobalt fish postage mark and a paw-print shipping sticker.
   c.save();c.translate(160,344);c.rotate(-.13);
   const blue='#49556a';
   c.strokeStyle=blue;c.lineWidth=2.5;c.beginPath();c.arc(0,0,23,0,tau);c.stroke();
   path(c,'M-17 0Q-6 -15 8 -4L16 -10V10L8 4Q-6 15 -17 0Z',blue);
   ellipse(c,-9,-2,1.8,1.8,'#ffd088');
   path(c,'M-7 -14Q0 -17 5 -14M-6 14Q0 17 5 14',null,blue,2);c.restore();
   c.save();c.translate(297,344);c.rotate(.088);
   path(c,'M-30 -23H26L32 -17V22H-30Z','#fff9e3','#ae7044',1.6);
   path(c,'M-25 10H25M-22 14V17M-18 14V17M-15 14V17M-10 14V17M-6 14V17M0 14V17M3 14V17M8 14V17M13 14V17M18 14V17M21 14V17',null,blue,1.6);
   path(c,'M-10 4C-14 0 -4 -9 0 -9C4 -9 13 0 10 4C8 8 4 5 0 5C-5 5 -8 8 -10 4','#e56859');
   for(const d of [1,-1]){
     ellipse(c,d*4.3,-14,3.3,4.7,'#e56859',d*.3);
     ellipse(c,d*12,-8.4,3,4.2,'#e56859',d*.65)
   }
   c.restore()
 }
 function carton(){
   let cycle=0,press=false,sink=0,flick=0,scatter=0,aim=1,held=false;
   const over=(x,y)=>x>=108&&x<=354&&y>=220&&y<=388;
   return {
     regions(){return [{x:108,y:220,width:246,height:168}]},
     down(x,y){
       if(!over(x,y))return false;
       press=true;held=sink>106;aim=x<231?1:-1;return true
     },
     move:over,
     up(x,y){
       if(press&&over(x,y)){
         cycle=held?1.04:0;scatter=0
       }
       press=false
     },
     cancel(){press=false},
     update(dt,p,cursor){
       cycle+=dt;
       if(cycle>6.4){cycle=0;aim=-aim}
       const hide=ramp(cycle,.08,.41),peek=ramp(cycle,.65,.92),pop=ramp(cycle,1.06,1.32);
       const t=clamp(cycle-1.27,0,.48);
       const extra=34*Math.sin(t*16)*Math.exp(-t*7);
       const y=167*hide-57*peek-110*pop-extra;
       const target=press?(held?155:28):y;
       sink=mix(sink,clamp(target,0,172),-Math.expm1(-dt*(this.less?10:35)));
       const squat=clamp(sink/150);
       flick=this.less?0:Math.sin(cycle*31)*(.28*squat+.26*Math.exp(-t*7)*pop);
       scatter=this.less?0:(cycle-1.14)/.47;
       const o=this.offset;
       o.y=7+sink;
       o.x=mix(o.x,aim*21*(peek-pop)+(this.less?0:squat*3*Math.sin(cycle*22)),-Math.expm1(-dt*14));
       const q=cursor&&cursor.x>0&&cursor.x<455?cursor:point(231+80*Math.sin(this.time*1.7),175);
       look(this,p,q,dt,aim*(peek-pop)*12,press?8:0,0,clamp(squat*4-3));
       const r=this.pose;
       r.paws=[point(184+4*squat,251),point(278-4*squat,251)];
       r.ready=.32;r.fold=.44;r.ears[0]-=squat*8;r.ears[1]+=squat*8
     },
     draw(c,id){
       c.save();c.lineCap=c.lineJoin='round';
       ellipse(c,231,389,127,9,'#4b263529');
       cartonBack(c,flick);
       // Let the tail curl around the right flap even when the cat is inside.
       c.save();c.translate(292,259);c.rotate(-.78+flick*.5+(this.less?0:.15*Math.sin(this.time*3)));
       c.translate(-282,-280);PawArt.sprite(c,id+'-tail');c.restore();
       // The head and shoulders sink into the same aperture, hiding feet and seated base.
       c.save();c.beginPath();c.rect(138,34,185,232);c.clip();
       c.translate(this.offset.x,this.offset.y);PawArt.torso(c,id+'-body',this.pose);PawArt.front(c,id,this.pose);
       c.restore();
       cartonFront(c,press?-.16:flick*.56);
       twinkles(c,231,158,scatter,6,116);
       c.restore()
     }
   }
 }
 function create(kind){
   const t=kind==='yarn'?ballGame():kind==='laser'?laserGame():carton();
   const update=t.update||hunt;
   return Object.assign(t,{
     pose:PawMotion.base(),offset:point(0,0),time:0,next:.32,
     step(dt,p,cursor,reduced){
       dt=clamp(dt,0,.15);this.time+=dt;this.less=!!reduced;
       update.call(this,dt,p,cursor)
     }
   })
 }
 window.PawToys={create}
})();
