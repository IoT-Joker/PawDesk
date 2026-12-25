'use strict';
// The table is a prop on the pet's canvas, in place of the keyboard and mouse.
(()=>{
 const {tools,layer,back,colors,values,suitPaths}=PawCards;
 const {W,H,layout,Table}=PawTable;
 const ivory='#fff9e6',gold='#ffd283',ink='#452d2b',jade='#133e43';
 function felt(){
   const g=layer(W,H,3),{path,grad,oval}=tools(g);
   path('M17 14Q19 2 32 2H376Q389 2 391 14L407 129Q409 149 390 149H18Q0 149 1 129Z',
     grad(128,150,'#b47944','#7d4938','#54352b'),'#402931',2);
   path('M17 12Q19 1 32 1H376Q389 1 391 12L406 125Q408 141 390 141H18Q1 141 2 125Z',
     grad(0,140,'#ffe3aa','#dea363','#f9ce89'),'#674132',2);
   path('M23 15Q24 7 35 7H373Q383 7 385 15L399 123Q401 134 388 134H20Q8 134 9 123Z',
     grad(7,134,'#185854','#1f7062','#10474b'),'#8e5538',2);
   path('M27 16Q28 11 36 11H372Q379 11 381 17L395 122Q396 130 386 130H22Q12 130 13 122Z',
     null,'#e5de9870',1);
   for(const x of [15,66,342,393])oval(x,138,1.6,1.5,'#875333');
   for(let i=0;i<207;i++)oval(26+((i*79)%356),11+((i*i*83)%114),.7,.6,'#fffce022');
   return g.canvas
 }
 function create(c,prefs,random){
   const model=new Table(prefs.reducedMotion,random);
   const {text,box,path,oval,paint,stamp,fish,star}=tools(c);
   const base=felt(),pattern=back();
   const targets=new Map();
   let geo,zoom,hover='',pressed='',last=null;
   const resize=p=>{zoom=p.scale;geo=layout(zoom,p.mirrorMode,innerWidth,innerHeight);zoom=geo.s;model.reduced=p.reducedMotion;last=null};
   resize(prefs);
   function target(key,x,y,w,h,enabled=true){
     targets.set(key,{x,y,w,h,enabled});
     return hover===key&&enabled
   }
   function button(key,label,x,y,w,on=false,enabled=true){
     const hot=target(key,x,y,w,27,enabled);
     const fill=!enabled?'#38685f':on?hot?'#ffe8a9':gold:hot?'#4d8f80':'#20564f';
     const fg=!enabled?'#b6cec1':on?ink:ivory;
     box(x-w/2,y-12,w,26,9,on?'#9d5d37':'#0e3f42');
     box(x-w/2,y-13,w,25,9,fill,on?'#ffe0a4':'#6da28b',.9);
     text(label,x,y,14,fg)
   }
   function controls(){
     for(const [key,x] of [['help',305],['reset',336],['close',367]]){
       const hot=target(key,x,27,29,29);
       oval(x,27,12.8,12.8,hot?key==='close'?'#b14340':'#38806e':'#113d43');
       stamp(x,27,1,0,()=>{
         if(key==='help')text('?',0,-.3,17,ivory);
         else if(key==='reset')path('M-6 -1A6 6 0 1 1-5 4M-6 -6V-1H-1',null,ivory,1.9);
         else path('M-4.5 -4.5L4.5 4.5M4.5 -4.5L-4.5 4.5',null,ivory,2.1)
       })
     }
   }
   function face(card,x,y,w=30,h=40,exposed=w,up=false){
     const suit=Math.floor(card/13),value=values[card%13],col=colors[suit];
     const ox=x+(exposed-w)/2;
     box(x-w/2,y-h/2+2,w,h,4,'#072e36a8');
     box(x-w/2,y-h/2,w,h,4,up?'#ffefbd':'#fffdf3',up?'#f9a72d':'#827e73',up?2:1);
     text(value,ox,y-h*.21,value==='10'?15:18,col,800,'center','Arial');
     stamp(ox,y+h*.21,.61,0,()=>paint(suitPaths[suit],col))
   }
   // The desk rig draws the same body, head, whiskers and tail as it does at
   // the keyboard. Only the two wrist targets follow the fan and the deal.
   function opponent(id,pose){
     const {state:g,time,reduced,progress}=model;
     const n=g.left;
     const span=Math.min(55,Math.max(0,n-1)*6);
     const tilt=Math.min(.47,Math.max(0,n-1)*.065);
     const bob=Math.min(0,106+(geo.y-geo.dy-405)/(.84*zoom))+(reduced?0:1.5*Math.sin(time*.0028));
     const moving=!g.turn&&g.desk?progress:0;
     const reach=reduced?0:Math.sin(moving*Math.PI);
     const p={...pose,pitch:g.turn?.19:0,ready:0,grip:0,gaze:{x:0,y:2},
       paws:[-1,1].map(dir=>({x:231+dir*(span+14)-(dir>0?reach*28:0),
         y:284+bob+(dir>0?reach*41:0)}))};
     PawArt.rear(c,id,p);
     for(let i=0;i<n;i++){
       const a=n===1?0:i*2/(n-1)-1;
       stamp(231+span*a,257+bob+14*a*a,.79,tilt*a,()=>{
         box(-30,-39,61,82,7,'#331e28ab');c.drawImage(pattern,-30,-40,60,80)
       })
     }
     PawArt.front(c,id,p)
   }
   function strip(cards,x,y,width,h=40){
     if(!cards.length)return;
     // Keep the point values legible even for a sixteen-card play.
     if(cards.length>8){
       const n=Math.ceil(cards.length/2);
       cards.forEach((id,i)=>{
         const count=i<n?n:cards.length-n;
         const cx=x+(i%n-(count-1)/2)*21,cy=y+(i<n?-11:11);
         box(cx-10,cy-10,20,20,3,ivory);
         text(values[id%13],cx,cy,id%13===9?13:15,colors[Math.floor(id/13)],800,'center','Arial')
       });
       return
     }
     const w=Math.round(h*.74),step=Math.min(w+2,(width-w)/Math.max(1,cards.length-1));
     cards.forEach((id,i)=>face(id,x+(i-(cards.length-1)/2)*step,y,w,h,i===cards.length-1?w:Math.min(step,w)))
   }
   function race(){
     const {state:g,progress:z,ready,selected,moves}=model;
     text('猫咪 '+g.left+' 张',65,24,14,ivory);
     text('手牌 '+g.hand.length+' 张',65,43,13,'#c8ecda');
     const pass=ready&&!moves.length,valid=model.valid();
     const info=g.turn?'猫咪出牌':pass?'要不起':valid?PawRace.classify([...selected]).kind:selected.size?'重新选牌':'轮到你了';
     text(info,337,48,13,pass?gold:ivory);
     if(g.desk){
       const k=1-(1-z)**3;
       const y=33+(g.turn?78:-72)*(1-k);
       if(!g.turn&&z<.29){
         stamp(200,y,1-z/.29,0,()=>c.drawImage(pattern,-15,-21,30,42))
       }else strip(g.desk.cards,200,y,172,40)
     }else{
       fish(147,34,.62,gold,-.14,jade);
       text(g.moves?(g.turn?'猫咪继续出':'你继续出牌'):'你先出牌',216,34,16,ivory)
     }
     ['简单','普通','困难'].forEach((label,i)=>{
       const key='level-'+i,x=48+44*i;
       const hot=target(key,x,73,44,28);
       box(x-21,60,42,26,8,model.level===i?gold:hot?'#459478':'#123f42');
       text(label,x,73,14,model.level===i?ink:ivory)
     });
     button('hint','提示',193,73,54,false,ready&&!pass);
     button('clear','重选',255,73,54,false,ready&&!!selected.size);
     button(pass?'pass':'play',pass?'要不起':'出牌',337,73,90,true,pass||valid);
     const n=g.hand.length,step=Math.min(35,338/Math.max(1,n-1)),first=204-((n-1)*step+34)/2;
     g.hand.forEach((card,i)=>{
       const x=first+i*step,up=selected.has(card),key='card-'+i;
       const y=114-(up?7:hover===key&&ready?4:0),w=i===n-1?34:Math.min(step,34);
       face(card,x+17,y,34,40,w,up);
       target(key,x+w/2,y,w,41,ready)
     })
   }
   function panel(){
     const {state:g,help}=model;
     if(help){
       text('跑得快 · 16 张',204,27,16,gold);
       const lines=['点选或横划手牌，同牌型同张数，大的管小的。','有牌必压，四张炸弹。顺子五张起，连对两对起。','可出三带一、三带二、飞机。先出完手牌就赢。'];
       lines.forEach((s,i)=>text(s,204,49+i*19,13,ivory,500));
       button('back','继续打牌',204,115,108,true)
     }else{
       text(['你赢啦！','猫咪赢啦！','这局平手'][g.winner],204,40,22,gold);
       text('你剩 '+g.hand.length+' 张    猫咪剩 '+g.left+' 张',204,71,15,ivory);
       button('reset','再来一局',140,109,106,true);button('close','收起牌桌',268,109,106)
     }
   }
   function draw(id,p,now,d){
     model.step(last===null?0:Math.max(0,Math.min(150,now-last)));last=now;
     c.save();c.lineJoin=c.lineCap='round';opponent(id,p);
     const {s,x,y}=geo;c.setTransform(d*s,0,0,d*s,d*x,d*y);
     c.drawImage(base,0,0,W,H);targets.clear();
     if(model.help||model.over&&model.progress===1)panel();
     else{controls();race()}
     c.restore()
   }
   function locate(x,y){
     const p=geo.local(x,y);
     if(!p)return null;
     for(const [key,b] of targets){
       if(Math.abs(p.x-b.x)<=b.w/2&&Math.abs(p.y-b.y)<=b.h/2)return b.enabled?key:''
     }
     return ''
   }
   function down(x,y){
     const key=locate(x,y);
     if(key===null)return false;
     pressed=key;
     if(key.startsWith('card-'))model.startCard(Number(key.slice(5)));
     return true
   }
   function move(x,y){
     const key=locate(x,y);
     if(model.drag){
       let closest=Infinity,index=model.drag.index;
       for(const [name,b] of targets){
         const distance=Math.abs(x-geo.x-b.x*geo.s);
         if(name.startsWith('card-')&&distance<closest){
           closest=distance;index=Number(name.slice(5))
         }
       }
       model.dragCard(index)
     }
     hover=key||'';return !!hover
   }
   function cancel(){pressed=hover='';model.endDrag()}
   function up(x,y){
     const key=locate(x,y),activate=pressed&&key===pressed&&!model.drag;
     cancel();if(!activate)return;
     if(key==='close')return 'close';
     model.run(key)
   }
   return {model,draw,resize,move,down,up,cancel,locate,targets,get area(){return geo}}
 }
 globalThis.PawTableView={create}
})();
