'use strict';
// Short, interruptible desk interludes. All coordinates are in the resident
// cat's stage, before the pet's mirror and zoom transforms.
(()=>{
 const kinds=['key','phone','fish'];
 const duration={key:5.5,phone:7,fish:6};
 const mix=(a,b,t)=>a+(b-a)*t;
 const ramp=(t,a,b)=>{
   const u=Math.max(0,Math.min(1,(t-a)/(b-a)));return u*u*(3-2*u)
 };
 const hold=(t,a,b,c,d)=>ramp(t,a,b)*(1-ramp(t,c,d));
 const pulse=(t,at,width)=>hold(t,at-width,at,at,at+width);
 const ink='#342941',cream='#fffae9',gold='#ffbe53';
 const paths=new Map();
 function paint(c,fill,line,width){
   if(fill){c.fillStyle=fill;c.fill()}
   if(line){c.strokeStyle=line;c.lineWidth=width;c.stroke()}
 }
 function shape(c,d,fill,line,width=2){
   if(!paths.has(d))paths.set(d,new Path2D(d));
   const path=paths.get(d);
   if(fill){c.fillStyle=fill;c.fill(path)}
   if(line){c.strokeStyle=line;c.lineWidth=width;c.stroke(path)}
 }
 function oval(c,x,y,rx,ry,fill,line,width=1.6){
   c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);paint(c,fill,line,width)
 }
 function rect(c,x,y,w,h,r,fill,line,width=2){
   c.beginPath();c.roundRect(x,y,w,h,r);paint(c,fill,line,width)
 }
 function spark(c,x,y,s){
   if(s<=0)return;
   c.save();c.translate(x,y);c.scale(s,s);
   shape(c,'M0 -10Q1 -1 8 0Q1 1 0 10Q-1 1 -8 0Q-1 -1 0 -10',gold,cream,1.4);
   c.restore()
 }
 function heart(c,x,y,s){
   if(s<=0)return;
   c.save();c.translate(x,y);c.scale(s,s);
   shape(c,'M0 10C-22 -5 -6 -16 0 -7C6 -16 22 -5 0 10Z','#fa5971',cream,1.8);
   oval(c,-5,-4,1.8,2.1,'#ffd0cc');c.restore()
 }
 function print(c,x,y,s,fill){
   c.save();c.translate(x,y);c.scale(s,s);
   shape(c,'M-8 6Q0 -10 8 6C10 15 3 10 0 10S-10 15 -8 6Z',fill);
   for(const dir of [-1,1]){
     oval(c,dir*10,0,3,4,fill);oval(c,dir*4,-6,3.2,4.2,fill)
   }
   c.restore()
 }

 // The same physical key is available on every supported keyboard. Find
 // its legend by geometry so neither the user's layout nor typing is guessed.
 function keycap(c,data,v){
   const cap=data?.caps?.find(k=>k&&Math.abs(k[0]-276)<2&&Math.abs(k[1]-350)<1);
   const [x,y,w,h,legend]=cap||[276,350,15,6,''];
   const lift=v.lift;
   if(lift<=0)return;
   const mirrored=c.getTransform().a<0;
   c.save();
   c.translate(mix(x,v.x,lift),mix(y,v.y,lift));
   c.rotate(v.angle);
   c.scale(mix(w/41,1,lift),mix(h/32,1,lift));
   rect(c,-20,-13,40,33,6,'#aa98d9',ink,2.3);
   rect(c,-19,-16,38,30,6,'#fffaf0',ink,2);
   rect(c,-15,-13,30,23,5,'#fff','#eee2f5',1.5);
   if(!legend||data?.name?.endsWith('-plain'))print(c,0,-2,.82,'#8366c1');
   else{
     if(mirrored)c.scale(-1,1);
     c.fillStyle='#55477d';c.font='bold 20px "Segoe UI",sans-serif';
     c.textAlign='center';c.textBaseline='middle';c.fillText(legend,0,-1,26)
   }
   c.restore();
   spark(c,v.x+28,v.y-17,lift*pulse(v.t,1.97,.36));
   spark(c,v.x-29,v.y-5,lift*pulse(v.t,3.08,.42))
 }
 function keyPose(t,q,v){
   const reach=hold(t,.87,1.22,4.79,5.23);
   const lift=hold(t,1.28,1.93,4.2,4.71);
   const toss=hold(t,2.37,2.76,2.76,3.15);
   const wiggle=Math.sin(8*t);
   v.lift=lift;v.x=248+5*wiggle;v.y=252-51*toss+3*Math.cos(6*t);
   v.angle=lift*(.16*wiggle+Math.PI*2*ramp(t,2.37,3.15));
   const cup=hold(t,1.35,2.06,4.07,4.55);
   const catchIt=pulse(t,3.18,.19);
   q.paws[1].x=mix(250,276+lift*4,reach);
   q.paws[1].y=mix(323,346+lift*(-86-15*toss+10*catchIt),reach);
   q.paws[0].x=mix(209,218,cup);
   q.paws[0].y=mix(322,259-15*toss+10*catchIt,cup);
   q.head.x+=reach*(13-lift*6);
   q.head.y+=reach*(18-lift*(8+9*toss));
   q.body.x+=reach*(17-9*lift);q.body.y+=13*reach*(1-lift);
   q.gaze.x+=reach*(4-2*lift);q.gaze.y+=reach*(5-4*toss);
   q.closed=Math.max(q.closed,catchIt);
   q.ears[0]-=toss*8;q.ears[1]+=toss*8
 }

 // Four little illustrated cards slide under the phone's fixed glass.
 const swipes=[2.42,3.5,4.62];
 function page(c,i){
   const fill=['#ffc487','#65cfbf','#d8bbff','#ffc6ce'][i];
   rect(c,-21,-33,42,66,6,fill);
   oval(c,0,-3,18,18,'#ffffff66');
   if(i===0){
     shape(c,'M-14 -3Q-17 -7 -13 -18L-6 -13Q0 -15 6 -13L13 -18Q17 -7 14 -3C18 16 -18 16 -14 -3Z',cream,ink,1.5);
     oval(c,-6,-3,2,3,ink);oval(c,6,-3,2,3,ink);
     shape(c,'M-4 2Q-1 5 0 2Q2 5 4 2',null,ink,1.4)
   }else if(i===1){
     c.save();c.translate(-14,-3);c.scale(.34,.34);fish(c);c.restore()
   }else if(i===2)print(c,0,-4,1.1,'#714caa');
   else heart(c,0,-5,1.25);
   rect(c,-16,19,i%2?18:27,3,1.5,ink);
   rect(c,-16,25,i%2?25:20,2,1,'#ffffffdd')
 }
 function phone(c,v){
   if(!v.lift)return;
   c.save();c.translate(v.x,v.y);c.rotate(v.angle);c.scale(v.lift,v.lift);
   rect(c,-28,-44,58,95,10,'#8968d6',ink,2.5);
   rect(c,-29,-46,56,94,10,'#443761',ink,2);
   rect(c,-25,-42,48,86,7,'#211f38');
   rect(c,-8,-39,15,2.3,1.2,'#9384b6');oval(c,12,-38,1.2,1.2,'#8fe9f4');
   c.save();c.beginPath();c.roundRect(-21,-33,42,66,6);c.clip();
   for(let i=0;i<4;i++){
     const y=(i-v.scroll)*70;if(Math.abs(y)>=66)continue;
     c.save();c.translate(0,y);page(c,i);c.restore()
   }
   c.restore();
   rect(c,-9,38,18,2.6,1.3,'#eae6ff');
   shape(c,'M-26 -20L-26 -34Q-26 -43 -17 -43L2 -43',null,'#ede7ff',1.4);
   c.restore();
   for(const at of swipes){
     const u=(v.t-at-.12)/.92;
     if(u>0&&u<1)heart(c,v.x-50-22*u,v.y-33-65*u,v.lift*Math.sin(Math.PI*u)**.6)
   }
 }
 function phonePose(t,q,v){
   const lift=hold(t,.96,1.59,5.99,6.46);
   let scroll=0,swipe=0,nod=0;
   for(const at of swipes){
     scroll+=ramp(t,at,at+.34);
     swipe+=pulse(t,at+.15,.32);
     nod+=pulse(t,at+.43,.23)
   }
   v.lift=lift;v.scroll=scroll;v.x=218+2*Math.sin(t*4);
   v.y=mix(316,247+2*Math.cos(t*3),lift);
   v.angle=-.12+.035*Math.sin(4*t)+.06*swipe;
   q.paws[0].x=mix(209,v.x-32,lift);q.paws[0].y=mix(322,v.y+14,lift);
   q.paws[1].x=mix(250,v.x+38-8*swipe,lift);q.paws[1].y=mix(323,v.y+20-34*swipe,lift);
   q.head.x-=lift*(7+3*swipe);q.head.y+=lift*(11+6*nod);
   q.body.x-=lift*5;q.body.y+=lift*(6+3*nod);
   q.gaze.x-=lift*(2+2*swipe);q.gaze.y+=lift*(5-5*swipe);
   q.yaw-=.22*lift;q.ears[1]+=8*nod;q.tip+=8*swipe
 }

 function fish(c){
   shape(c,'M52 0Q64 -15 76 -13L72 0L76 14Q62 15 52 0Z','#f1833b','#713d32');
   shape(c,'M64 -2L70 -6M64 2L70 6',null,'#b74f2b',1.6);
   shape(c,'M18 -12Q28 -26 40 -14L37 -7Z','#ee7734','#713d32');
   shape(c,'M0 0C3 -16 34 -24 60 0C38 23 5 17 0 0Z',gold,'#713d32',2.4);
   shape(c,'M4 3Q23 20 55 1Q23 11 4 3Z',cream);
   shape(c,'M26 -10Q31 -4 25 1M37 -8Q42 -3 37 1M24 5Q27 10 37 6',null,'#d4672b',2.5);
   oval(c,12,-3,4,4,cream);oval(c,12,-3,2.4,2.4,ink);
   shape(c,'M17 -10Q25 -2 17 8',null,'#c4582b',1.8)
 }
 const bites=[2.12,2.97,3.83];
 function snack(c,v){
   const {t,x,y,lift,angle}=v;
   if(lift>0){
     c.save();c.translate(x,y);c.rotate(angle);c.scale(lift,lift);
     const cut=v.bitten-2;
     c.beginPath();c.moveTo(cut,-26);c.lineTo(80,-26);c.lineTo(80,26);c.lineTo(cut,26);
     c.quadraticCurveTo(cut+4,12,cut,7);c.quadraticCurveTo(cut+5,0,cut,-7);
     c.quadraticCurveTo(cut+4,-12,cut,-26);c.clip();fish(c);c.restore()
   }
   for(const at of bites){
     const u=(t-at)/.64;
     if(u>0&&u<1)for(let i=0;i<5;i++){
       const dir=i%2?-1:1;
       oval(c,244+dir*(10+u*(32+7*i)),169+u*(116*u-26-i*6),
         2.5*(1-u),3.6*(1-u),i%2?gold:'#f78b4d','#834425',1-u)
     }
   }
   const satisfied=hold(t,4,4.32,4.63,5.24);
   heart(c,307,123-13*satisfied,satisfied*1.18);
   spark(c,330,97,satisfied*.66)
 }
 function fishPose(t,q,v){
   const lift=hold(t,.89,1.54,3.86,4.12);
   let nibble=0,chew=0,bitten=0;
   for(const at of bites){
     nibble+=pulse(t,at,.33);chew+=pulse(t,at+.12,.18);
     bitten+=16*ramp(t,at,at+.12)
   }
   v.lift=lift;v.angle=.9+.09*Math.sin(t*7);v.bitten=bitten;
   const snoutX=230+13*lift,snoutY=165+8*lift+6*chew;
   v.x=mix(303,snoutX+26*(1-nibble)-bitten*Math.cos(v.angle),lift);
   v.y=mix(321,snoutY+33*(1-nibble)-bitten*Math.sin(v.angle),lift);
   q.paws[1].x=mix(250,v.x+70*Math.cos(v.angle),lift);
   q.paws[1].y=mix(323,Math.max(236,v.y+76*Math.sin(v.angle)),lift);
   q.paws[0].y-=lift*27;q.paws[0].x+=lift*6;
   q.head.x+=lift*13;q.head.y+=lift*(8+6*chew);
   q.body.x+=lift*10;q.body.y+=lift*(5+4*chew);
   q.closed=Math.max(q.closed,nibble,chew,hold(t,4.04,4.24,4.82,5.14));
   q.gaze.x+=lift*4;q.gaze.y+=lift*5;
   q.ears[0]-=8*chew;q.ears[1]+=8*chew;q.tail+=7*nibble
 }

 const acts={
   key:{pose:keyPose,prop:(c,v,board)=>keycap(c,board,v)},
   phone:{pose:phonePose,prop:phone},
   fish:{pose:fishPose,prop:snack}
 };
 function compose(p,kind,t){
   const glance=hold(t,.06,.24,.41,.54)-hold(t,.47,.62,.83,1.06);
   const v={t};
   const q={...p,paws:p.paws.map(({x,y})=>({x,y})),head:{x:6*glance,y:1.5*Math.abs(glance)},
     body:{x:4*glance,y:1},gaze:{x:6*glance,y:0},ears:[4*glance,4*glance],
     turn:glance*3,yaw:.46*glance,pitch:0,closed:0,grip:0,ready:0,fold:0};
   acts[kind].pose(t,q,v);
   const blend=hold(t,0,.16,duration[kind]-.4,duration[kind]);
   for(const k of ['turn','yaw','pitch','closed','grip','ready'])q[k]=mix(p[k],q[k],blend);
   for(const k of ['head','body','gaze'])for(const a of ['x','y'])q[k][a]=mix(p[k][a],q[k][a],blend);
   q.ears=q.ears.map((ear,i)=>mix(p.ears[i],ear,blend));
   return {q,v}
 }
 function caught(c,q,u){
   c.save();
   c.translate(q.head.x+308+11*u,q.head.y+100-22*u);
   c.scale(1-u*u,1-u*u);
   shape(c,'M0 0L6 -20L14 -16Z M8 7L28 -2L30 6Z','#ff9843',cream,1.8);
   c.restore()
 }
 function create(kind){
   if(!kinds.includes(kind))throw Error('Unknown interlude');
   let t=0,panic=null,p,frame;
   return {kind,
     get done(){return panic===null?t>=duration[kind]:panic>=.3},
     interrupt(){if(!this.done&&panic===null)panic=0},
     step(dt,pose){
       p=pose;
       if(panic!==null){panic=Math.min(.3,panic+dt);return}
       t=Math.min(duration[kind],t+dt);frame=compose(p,kind,t)
     },
     draw(c,id,keyboard){
       if(!p)return;
       // Never hold a typing or mouse paw hostage to the exit animation.
       const u=panic===null?0:panic/.3;
       const surprised=panic!==null&&!this.done;
       const jolt=surprised?pulse(u,.33,.65):0;
       const q=this.done?p:surprised?{...p,ears:[-10*jolt,10*jolt],
         closed:0,head:{x:p.head.x,y:p.head.y-4*jolt}}:frame.q;
       c.save();c.lineJoin=c.lineCap='round';
       PawArt.rear(c,id,q);
       const board=keyboard();
       if(!surprised&&frame?.v.lift&&kind==='key'){
         // The socket sits beneath the paw even when twisting the cap out.
         rect(c,269,346,14,7,1.6,'#453c63');rect(c,274,348,4,4,.8,'#c5b8ec')
       }
       PawArt.front(c,id,q);
       if(!this.done&&frame){
         c.save();
         if(surprised){
           const drop=ramp(u,0,.6);
           c.globalAlpha*=1-drop;c.translate(60*drop,80*drop)
         }
         acts[kind].prop(c,frame.v,board);
         c.restore()
       }
       if(surprised)caught(c,q,u);
       c.restore()
     }
   }
 }
 window.PawLoaf={kinds,create}
})();
