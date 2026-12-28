'use strict';
// A freestanding Go board, sharing the pet window and its drawing clock.
(()=>{
 const W=496,H=348,mid=172,step=21,first=25,dock=418;
 const {SIZE,Round,choose}=PawGomoku;
 const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
 const stone=i=>({x:first+step*(i%SIZE),y:first+step*Math.floor(i/SIZE)});
 function layout(zoom,w,h){
   const s=Math.min(zoom,w/564,h/480);
   const x=(w-W*s)/2,y=h-(H+6)*s;
   const rect=(kind,a,b,width,height)=>({kind,x:x+a*s,y:y+b*s,width:width*s,height:height*s});
   return {x,y,s,width:W*s,height:H*s,cx:x+mid*s,petTop:y-114*s,regions:[
     rect('ellipse',mid-50,-112,100,94),rect('ellipse',mid-56,-57,112,71),
     rect('board',0,0,W,H)
   ],local(a,b){return {x:(a-x)/s,y:(b-y)/s}}}
 }
 function create(c,prefs){
   const targets=new Map();
   let hover='',press='',area,clock=null,worker=null,token=0,thinking=null,fx=null,aim=0;
   const model={round:new Round(1),help:false,engine:'',reduced:false,mirror:false,
     delay(){
       if(model.help)return 230;
       if(fx&&!model.reduced)return 0;
       if(thinking)return 35;
       return model.reduced?200:90
     }};
   function add(key,x,y,w,h,enabled=true){targets.set(key,{x,y,w,h,enabled})}
   function controls(){
     targets.clear();
     const m=model.round;
     add('close',471,26,34,36);
     add('help',436,26,31,35);
     if(model.help){add('back',mid,275,148,42);return}
     for(let i=0;i<m.board.length;i++){
       const {x,y}=stone(i);add('stone-'+i,x,y,step,step,m.turn===1&&!m.winner&&!m.board[i])
     }
     for(let i=0;i<3;i++)add('level-'+i,dock,152+i*34,128,34);
     add('undo',dock,272,128,36,m.history.length>(m.level===2?1:0));
     add('reset',dock,314,128,39)
   }
   function cancel(){press=hover=''}
   function resize(p){
     area=layout(p.scale,innerWidth,innerHeight);
     model.reduced=!!p.reducedMotion;model.mirror=!!p.mirrorMode;
     clock=null;cancel()
   }
   function stop(){
     token++;worker?.terminate();worker=null;thinking=null
   }
   function reset(level){
     stop();cancel();clock=null;fx=null;aim=0;
     model.round=new Round(level);model.engine='';model.help=false;controls()
   }
   function play(i){
     const m=model.round,player=m.turn;
     if(!m.play(i))return;
     fx={age:0,player,i,...stone(i)};
     controls()
   }
   function request(){
     const ticket=++token,m=model.round;
     const task=thinking={age:0,index:null};
     const valid=i=>Number.isInteger(i)&&i>=0&&i<m.board.length&&m.board[i]===0;
     const fallback=()=>{
       if(ticket!==token||task.index!==null)return;
       worker?.terminate();worker=null;
       model.engine='local';
       task.index=choose(m.board.slice(),m.level,{ms:100});
       if(!valid(task.index))task.index=m.board.findIndex(v=>v===0)
     };
     try{
       worker??=new Worker('gomoku-worker.js');
       worker.onmessage=e=>{
         if(ticket!==token||e.data.ticket!==ticket||task.index!==null)return;
         if(!valid(e.data.index)){fallback();return}
         task.index=e.data.index;model.engine='worker'
       };
       worker.onerror=e=>{e.preventDefault();fallback()};
       worker.postMessage({board:m.board,level:m.level,ticket})
     }catch{fallback()}
     task.fallback=fallback
   }
   function locate(a,b){
     const {x,y}=area.local(a,b);
     if(x<0||x>=W||y<0||y>=H)return '';
     if(x<344&&!model.help){
       const i=Math.round((x-first)/step),j=Math.round((y-first)/step);
       return i>=0&&i<SIZE&&j>=0&&j<SIZE?'stone-'+(j*SIZE+i):'panel'
     }
     for(const [k,t] of targets){
       if(!k.startsWith('stone-')&&Math.abs(x-t.x)<=t.w/2&&Math.abs(y-t.y)<=t.h/2)return k
     }
     return 'panel'
   }
   function move(a,b){hover=locate(a,b);return !!targets.get(hover)?.enabled}
   function down(a,b){
     move(a,b);press=targets.get(hover)?.enabled?hover:'';
     return !!hover
   }
   function up(a,b){
     const k=locate(a,b),match=press===k;press='';
     if(!match||!targets.get(k)?.enabled)return;
     const m=model.round;
     if(k==='close')return 'close';
     if(k==='help'||k==='back'){model.help=!model.help;clock=null;cancel();controls();return}
     if(k==='reset')return reset(m.level);
     if(k==='undo'){stop();m.undo();fx=null;controls();return}
     if(k.startsWith('level-')){
       const l=Number(k.slice(6));if(l!==m.level)reset(l);
       return
     }
     if(k.startsWith('stone-')&&m.turn===1&&!m.winner)play(Number(k.slice(6)))
   }
   function draw(id,p,now,d){
     const dt=clock===null?0:Math.max(0,now-clock);
     clock=now;
     const r=model.round;
     if(!model.help){
       if(fx&&(fx.age+=dt)>(r.winner?1700:640))fx=null;
       if(!r.winner&&r.turn===2){
          if(!thinking)request();
          thinking.age+=dt;
          if(thinking.age>4200&&thinking.index===null)thinking.fallback();
          if(thinking.index!==null&&thinking.age>=(model.reduced?140:520)){
            const index=thinking.index;thinking=null;play(index)
          }
       }
     }
     const over=targets.get(hover);
     const goal=fx&&fx.age<400?(fx.x-mid)/154:over?clamp((over.x-mid)/154,-1,1):0;
     aim=model.reduced?goal:aim+(goal-aim)*(1-Math.exp(-dt/100));
     c.save();c.setTransform(d*area.s,0,0,d*area.s,d*area.x,d*area.y);
     c.lineJoin=c.lineCap='round';
     paint(c,id,p,model,targets,hover,press,aim,fx,thinking);
     c.restore()
   }
   controls();resize(prefs);
   return {model,targets,move,down,up,draw,locate,cancel,resize,dispose:stop,get area(){return area}}
 }
 globalThis.PawGomokuView={create,layout};
 const ink='#4c301f',ivory='#fff3d3',gold='#ffd681',mint='#bce5c7';
 function paint(c,id,p,model,targets,hover,press,aim,fx,thinking){
   const {grad,box,path,text,oval,paw,stamp,spark,heart}=PawBoard.art(c);
   const r=model.round,hard=r.level===2,black=hard?2:1,win=r.winner;
   const age=fx?.age??Infinity,sign=model.mirror?-1:1;
   const motion=!model.reduced&&!model.help;
   const catMove=fx?.player===2;
   const hand=motion&&catMove?Math.sin(Math.PI*clamp(age/500)):0;
   const bounce=motion&&win?Math.abs(Math.sin(Math.PI*clamp(age/850)*2))*8:0;
   const watch=aim*sign,dir=(fx?.x>mid?1:-1)*sign;
   const pose={...p,body:{x:watch*5,y:0},head:{x:watch*8,y:4*hand+(thinking&&motion?Math.sin(thinking.age*.008)*2:0)},
      ears:p.ears.map((v,i)=>v+(i?-1:1)*(hand*6+bounce*.55)),
      gaze:{x:watch*7,y:win?0:5},closed:win===2&&bounce>3?1:p.closed,
      yaw:.32*watch,pitch:0,turn:watch,grip:0,ready:0,
      paws:[-1,1].map(s=>({x:231+s*(56+(s===dir?hand*25:0)),y:220+(s===dir?hand*36:0)}))};
   function actor(f){
     c.save();c.translate(mid,-157-bounce);c.scale(.72*sign,.72);c.translate(-231,0);
     f(c,id,pose);c.restore()
   }
   function disk(x,y,dark,size=9.55){
     oval(x+.4,y+1.35,size+.3,size*.99,'#6339166e');
     const g=c.createRadialGradient(x-size*.32,y-size*.49,.1,x,y,size);
     (dark?['#6d7778','#384248','#1e232c','#11151b']:['#fff','#fffef1','#f1efdd','#c3baa6']).forEach((t,i)=>g.addColorStop(i/3,t));
     oval(x,y,size,size*.98,g,0,dark?'#161922':'#88765b',.85);
     oval(x-size*.32,y-size*.49,size*.32,size*.125,dark?'#c9d7df69':'#ffffff',-.35)
   }
   function branch(x,y,s){
     stamp(x,y,s,0,()=>{
       path('M65 7Q38 -11 22 -38M40 -13L12 -18M32 -23L37 -36',null,'#404630',2.4);
       for(const [u,v,rot,k,col] of [[22,-36,-1.12,1,'#388264'],[23,-35,-.27,.91,'#77a354'],[37,-30,.28,.97,'#51875a'],
         [25,-16,-1.28,.82,'#8eba57'],[26,-17,-1.99,.95,'#467e49'],[64,4,-1.73,1.4,'#5d9c54'],[60,1,.35,1.22,'#528350'],
         [51,-4,-.2,.9,'#93ba6d'],[38,-12,-2.27,.95,'#418661']]){
         stamp(u,v,k,rot,()=>{
           path('M0 0Q-10 -10 0 -27Q9 -13 0 0Z',col,'#30533b',1.2);
           path('M0 0Q-1 -11 0 -20',null,'#d3dc7b7f',1.1)
         })
       }
     })
   }
   function plum(x,y,s){
     stamp(x,y,s,.35,()=>{
       for(let i=0;i<5;i++){
         oval(0,-6,5,6,'#ffb7a9',0,'#974c3c',.9);c.rotate(2*Math.PI/5)
       }
       oval(0,0,4.2,4.2,'#ffdc75',0,'#bb6b2d',1)
     })
   }
   actor(PawArt.rear);actor(PawArt.front);
   branch(19,1,1.08);plum(69,-13,.85);plum(82,-6,.65);
   c.save();c.translate(W,0);c.scale(-1,1);branch(14,3,.82);plum(60,-10,.9);c.restore();
   // Maple playing surface, black lacquered tray and shell inlay.
   box(3,6,490,341,19,'#4e2c208a');
   box(1,1,494,344,19,grad(0,344,'#e6ac69','#ac6333','#91552f'),ink,2.3);
   box(2,1,492,339,18,grad(1,340,'#ffe6ab','#eabb73','#f8d698','#edad5c'),'#9c5928',1.35);
   box(5,4,486,332,15,null,'#fff1b780',2);
   box(9,8,326,326,10,grad(8,334,'#efb967','#f8cf8a','#f5c378','#eeb768'),'#965825',1.2);
   for(let j=0;j<43;j++){
     const x=16+((j*37)%310);
     path('M'+x+' 11q3 35 1 83t.5 73t2 79t-2 85',null,j%3===0?'#b4682721':'#fff1ae33',.6+j%4*.25)
   }
   // 15 by 15 intersections and five star points.
   const end=first+(SIZE-1)*step;
   c.beginPath();c.strokeStyle='#8d5327';c.lineWidth=1.08;
   for(let b=0;b<SIZE;b++){
      const a=first+b*step;
      c.moveTo(first,a);c.lineTo(end,a);c.moveTo(a,first);c.lineTo(a,end)
   }
   c.stroke();
   box(first,first,end-first,end-first,0,null,'#75421f',1.65);
   for(const i of [48,56,112,168,176]){
      const a=stone(i);oval(a.x,a.y,3.1,3.1,'#5c371e')
   }
   const marker=r.history.at(-1);
   r.history.forEach(i=>{
     const {x,y}=stone(i);
     const size=i===marker&&motion&&age<210?9.55+Math.sin(Math.PI*age/210)*1.45:9.55;
     disk(x,y,r.board[i]===black,size);
     if(i===marker){
       oval(x,y,3.1,3.1,'#e95641',0,'#fff2ca',.8)
     }
   });
   if(win>0){
     const a=stone(r.line[0]),b=stone(r.line.at(-1));
     const d='M'+a.x+' '+a.y+'L'+b.x+' '+b.y;
     path(d,null,'#fff5bb',5.2);path(d,null,'#d34430',2.8)
   }
   if(hover.startsWith('stone-')&&targets.get(hover)?.enabled){
      const {x,y}=targets.get(hover);
      c.save();c.globalAlpha=press===hover ? .8 : .47;disk(x,y,black===1);c.restore()
   }
   function arm(i){actor((ctx,cat,pose)=>PawArt.limb(ctx,cat,i,pose))}
   arm(0);arm(1);
   if(fx&&catMove&&motion&&age<540){
      const t=clamp(age/540);
      c.save();c.globalAlpha=1-t;
      oval(fx.x,fx.y,11+t*13,11+t*13,null,0,'#c23d2c',2);
      c.restore()
   }
   if(win===2){
     heart(mid-68,-72-bounce,.97,-.35);spark(mid+61,-59-bounce,.85,gold)
   }
   const msg=win===1?'你赢啦！':win===2?'喵，五颗啦！':win===-1?'我们打平啦':thinking?'让我想想…':r.history.length?'轮到你啦':hard?'我执黑先下':'你执黑先下';
   stamp(mid+114,-67,1,0,()=>{
      box(-45,-16,100,37,14,'#38231729');
      box(-45,-19,100,37,14,'#fff8e4',ink,1.7);
      path('M-44 -2L-54 5L-43 8','#fff8e4',ink,1.5);
      path('M-44 -1L-43 7',null,'#fff8e4',3);
      text(msg,5,0,14.5,ink,700)
   });
   box(344,8,145,326,12,grad(8,334,'#1d5552','#123e40','#164849'),'#6b3e26',2);
   box(348,12,137,318,9,null,'#caa46493',1.1);
   box(356,18,5,17,2,'#ffbc71');
   text('五子棋',389,27,17,ivory,800);
   for(const name of ['help','close']){
     const a=targets.get(name);
     oval(a.x,27,12,12,name===hover?'#fff0c5':name==='close'?'#b7483c':'#316c67',0,'#f2cc8b',1.1);
     const col=name===hover?ink:ivory;
     if(name==='close')path('M467 23L475 31M475 23L467 31',null,col,2.2);
     else text('?',436,27,16,col,800)
   }
   for(let j=0;j<2;j++){
     const k=j+1,y=62+j*34,on=r.turn===k&&!win;
     box(356,y-15,120,30,8,on?'#fff1ca':'#12393b');
     disk(373,y,black===k,10);
     text(j?'猫咪':'你',392,y,14.5,on?ink:ivory,700,'left');
     if(on)text('落子',452,y,12.5,'#a5452f');
     else if(win===k)text('胜',451,y,14,gold);
     else if(k===black)text('先手',452,y,12,'#c0d2b4',500)
   }
   const num=r.history.length;
   const caption=win?win===-1?'和棋':win===2?'猫咪获胜':'你赢了':'第 '+(num+1)+' 手';
   text(caption,416,125,13.5,gold);
   path('M361 125H378 M454 125H471',null,'#cbac6a99',1);
   const button=(k,label,selected,enabled=true)=>{
     const a=targets.get(k);
     if(!a)return;
     const y=a.y+(k===press?1:0),wide=k==='undo'||k==='reset',h=wide?32:29;
     const hot=hover===k&&enabled;
     const fill=!enabled?'#254e4b':selected?grad(y-16,y+16,'#ffe5a1','#eca957'):hot?'#438574':'#245b54';
     box(358,y-h/2+1,120,h,8,'#0e3031');
     box(358,y-h/2,120,h,8,fill,selected?'#ffe7a7':enabled?'#74a587':'#37685e',1.1);
     const col=selected?ink:enabled?ivory:'#95aaa0';
     if(k==='reset'){
       stamp(386,y,.86,0,()=>path('M-6 0A6 6 0 1 0 -3 -5L-7 -2 M-7 -7V-2H-2',null,col,2));
       text(label,429,y,14.5,col)
     }else if(k==='undo'){
       stamp(392,y,.88,0,()=>path('M-6 -3H1Q8 -3 7 6Q6 0 0 1H-6M-2 -7L-7 -2L-2 3',null,col,1.7));
       text(label,428,y,14.5,col)
     }else{
       const l=Number(k.slice(6));
       for(let i=0;i<3;i++){
          box(373+i*5,y+5-(i+1)*4,3.5,(i+1)*4,1,i<=l?col:selected?'#cc9153':'#477266')
       }
       text(label,414,y,14,col);
       if(selected)paw(461,y,.62,col,.18)
     }
   };
   if(!model.help){
     ['简单','普通','困难'].forEach((txt,i)=>button('level-'+i,txt,i===r.level));
     path('M362 244H473',null,'#d5b27670',1);
     button('undo','悔棋',false,targets.get('undo').enabled);
     button('reset',win?'再来一局':'重新开始',true);
   }else{
     text('对局暂停',416,182,16,ivory);
     box(15,16,316,311,12,'#fff4d5','#905127',1.6);
     disk(106,52,true,10.5);disk(238,52,false,10.5);
     text('五子棋',172,52,22,'#1c5852',800);
     ['点击交叉点落子，黑棋先行。','横、竖或斜向连成五颗或更多就赢。','简单、普通由你先手，困难由猫先手。','红点标出最新一手，悔棋退回一轮。','切换难度会开始新对局。'].forEach((l,i)=>text(l,40,99+i*29,14.6,ink,600,'left'));
     box(100,255,145,39,12,hover==='back'?'#367865':'#235650',ink,1.2);
     text('继续下棋',172,275,16,ivory)
   }
 }
})();
