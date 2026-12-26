'use strict';
// Settings preview uses the same poses, coats and contact points as the pet.
// There is no animation frame loop while the preview is static or off screen.
(()=>{
 const {prepare,sprite,rear,front}=PawArt;
 function create(canvas,tiles){
   let last='',revision=0,frame,paint,playing=false,visible=true;
   function tick(t){
     frame=0;
     if(!paint||!visible||document.hidden)return;
     paint(t/1000);
     if(playing)frame=requestAnimationFrame(tick)
   }
   function wake(){
     if(frame)cancelAnimationFrame(frame);
     if(visible&&!document.hidden)frame=requestAnimationFrame(tick)
   }
   document.addEventListener('visibilitychange',wake);
   new IntersectionObserver(([item])=>{visible=item.isIntersecting;wake()}).observe(canvas);
   async function show(p){
     const id=p.breed,mode=p.workMode,style=p.gamepadStyle,active=p.dancing&&!p.paused;
     const lang=p.keyboardLayout==='auto'?'us':p.keyboardLayout;
     const board='board-'+lang+(p.showNumpad?'-pad':'');
     const key=board+(!p.showKeyLabels?'-plain':p.mirrorMode?'-mirror':'');
     const keyboard=PawLayers.images[key]?key:'board-gb'+(p.showNumpad?'-pad':'')+'-plain';
     const hash=[id,mode,style,active,p.reducedMotion,keyboard,p.mirrorMode,JSON.stringify(p.outfits?.[id])].join();
     if(hash===last)return;
     const seq=++revision;last=hash;
     const pad='pad-'+style;
     const [skin]=await Promise.all([active&&PawDance.prepare(id),prepare([keyboard,'mouse-idle',pad,'dj',
       ...['body','left','right','tail','face','blink','chest'].map(k=>id+'-'+k)])]);
     if(seq!==revision)return;
     function gear(c,type){
       if(type==='desk'){sprite(c,keyboard);sprite(c,'mouse-idle')}
       else sprite(c,type==='dj'?'dj':pad)
     }
     for(const [type,cv] of Object.entries(tiles)){
       const c=cv.getContext('2d');
       c.resetTransform();c.clearRect(0,0,cv.width,cv.height);
       const [x,y,w,h]=type==='desk'?[64,322,394,80]:PawLayers.images[type==='game'?pad:'dj'].rect;
       const scale=Math.min(cv.width/w,cv.height/h);
       c.translate(cv.width/2,cv.height/2);
       c.scale(scale*(p.mirrorMode?-1:1),scale);c.translate(-x-w/2,-y-h/2);
       gear(c,type)
     }
     const idle={body:{x:0,y:0},head:{x:0,y:0},gaze:{x:-2,y:2},turn:0,pitch:0,yaw:0,
       closed:0,ears:[0,0],tail:0,tip:0,breath:0,ready:0,grip:0,paws:[{x:197,y:322},{x:264,y:322}]};
     if(mode==='game'){
       const g=PawLayers.game[style];idle.paws=[g.catRightGrip,g.catLeftGrip]
     }
     const c=canvas.getContext('2d'),start=performance.now()/1000;
     playing=active;
     paint=time=>{
       c.resetTransform();c.clearRect(0,0,canvas.width,canvas.height);
       c.save();c.translate(canvas.width/2,canvas.height);
       const s=mode==='desk'?1.15:1.02;
       c.scale(s*(p.mirrorMode?-1:1),s);c.translate(-231,mode==='desk'?-403:-472);
       c.fillStyle='#49367629';c.beginPath();c.ellipse(231,330,82,9,0,0,7);c.fill();
       if(active)PawDance.draw(c,skin,PawDance.pose(Math.max(0,time-start),p.reducedMotion));
       else rear(c,id,idle);
       gear(c,mode);
       if(!active)front(c,id,idle);
       c.restore()
     };
     paint(start);wake()
   }
   return show
 }
 window.PawShowcase={create}
})();
