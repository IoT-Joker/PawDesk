// This view rides in the transparent pet window. Its lettering stays upright
// when the user mirrors the pet. All pointer targets use the same layout.
'use strict';
(()=>{
 const W=390,H=328,left=15,top=48,gw=360,gh=222,half=W/2;
 const {Round,levels}=PawMines;
 const clamp=(t,a=0,b=1)=>Math.max(a,Math.min(b,t));
 const mix=(a,b,t)=>a+(b-a)*t;
 function layout(zoom,w,h){
    const s=Math.min(zoom,w/564,h/480);
    const cx=clamp(230+(w-564)/2,half*s+4,w-half*s-4);
    const x=cx-half*s,y=h-(H+7)*s;
    const rect=(kind,l,t,width,height)=>({kind,x:x+s*l,y:y+s*t,width:width*s,height:height*s});
    return {x,y,s,width:W*s,height:H*s,cx,petTop:y-136*s,
      regions:[rect('ellipse',half-55,-131,110,108),rect('ellipse',half-61,-49,122,69),
        rect('board',0,0,W,H)],
      local(a,b){return {x:(a-x)/s,y:(b-y)/s}}
    }
 }
 function create(c,prefs,random=Math.random){
    let area,hover='',downKey='',last=null,fx=null,focus=0,chase=0;
    const targets=new Map();
    const model={
      round:new Round(0,random),elapsed:0,help:false,mark:false,reduced:false,mirror:false,
      delay(){
        if(this.help)return 250;
        if(!this.reduced&&(fx||Math.abs(focus-chase)>.02))return 0;
        return this.reduced?250:88
      }
    };
    function add(key,x,y,w,h,enabled=true){targets.set(key,{x,y,w,h,enabled})}
    function controls(){
      targets.clear();
      const r=model.round;
      add('close',361,24,32,34);
      if(model.help){add('back',195,246,146,38);return}
      add('help',289,24,30,34);
      add('reset',325,24,32,34);
      levels.forEach((_,i)=>add('level-'+i,46+58*i,296,58,37));
      if(!r.over){
        add('mark',218,296,42,37);
        add('hint',312,296,127,37,r.hints>0)
      }else add('retry',286,296,176,37);
      const w=gw/r.cols,h=gh/r.rows;
      r.cells.forEach((v,i)=>add('cell-'+i,left+w*(i%r.cols+.5),top+h*(Math.floor(i/r.cols)+.5),w,h,!r.over))
    }
    function cancel(){hover=downKey='';chase=0}
    function resize(p){
       area=layout(p.scale,innerWidth,innerHeight);cancel();last=null;
       model.mirror=!!p.mirrorMode;model.reduced=!!p.reducedMotion
    }
    resize(prefs);controls();
    function reset(level){
       model.round=new Round(level,random);
       model.elapsed=0;model.mark=false;model.help=false;
       fx=null;focus=0;last=null;cancel();controls()
    }
    function locate(x,y){
      const a=area.local(x,y);
      if(a.x<0||a.x>=W||a.y<0||a.y>=H)return '';
      if(!model.help&&a.x>=left&&a.x<left+gw&&a.y>=top&&a.y<top+gh){
        const m=model.round;
        return 'cell-'+(Math.floor((a.y-top)*m.rows/gh)*m.cols+Math.floor((a.x-left)*m.cols/gw))
      }
      for(const [key,t] of targets){
        if(key.startsWith('cell-'))break;
        if(Math.abs(t.x-a.x)<=t.w/2&&Math.abs(t.y-a.y)<=t.h/2)return key
      }
      return 'panel'
    }
    function move(x,y){
      hover=locate(x,y);
      const t=targets.get(hover);
      chase=t?clamp((t.x-half)/170,-1,1):0;
      return !!t?.enabled
    }
    function down(x,y){
      move(x,y);downKey=hover;
      return !!downKey
    }
    function action(kind,index){
      const r=model.round;
      const result=r[kind](index);
      if(result.index<0)return;
      const target=targets.get('cell-'+(r.status==='lost'?r.exploded:result.index));
      fx={...result,kind,target,age:0,duration:r.over?1800:kind==='hint'?1350:470};
      if(r.over){model.mark=false;controls()}
    }
    function context(x,y){
      const key=locate(x,y);
      if(!key)return false;
      if(!downKey&&key.startsWith('cell-'))action('flag',Number(key.slice(5)));
      return true
    }
    function up(x,y){
      const key=locate(x,y),same=key===downKey;downKey='';
      if(!same||!targets.get(key)?.enabled)return;
      if(key==='close')return 'close';
      if(key==='help'||key==='back'){
        model.help=!model.help;last=null;cancel();controls();return
      }
      if(key==='reset'||key==='retry')return reset(model.round.level);
      if(key.startsWith('level-')){
        const l=Number(key.slice(6));if(l!==model.round.level)reset(l);
        return
      }
      if(key==='mark'){model.mark=!model.mark;return}
      if(key==='hint'){action('hint');return}
      if(key.startsWith('cell-'))action(model.mark?'flag':'reveal',Number(key.slice(5)))
    }
    function draw(id,pose,now,d){
      const dt=last===null?0:Math.max(0,now-last);
      last=now;
      if(!model.help){
        if(model.round.status==='playing')model.elapsed=Math.min(5999999,model.elapsed+dt);
        if(fx&&(fx.age+=dt)>fx.duration)fx=null
      }
      const aim=fx&&fx.age<430?(fx.target.x-half)/167:chase;
      focus=model.reduced?aim:mix(focus,aim,1-Math.exp(-dt/70));
      c.save();
      c.setTransform(area.s*d,0,0,area.s*d,area.x*d,area.y*d);
      c.lineCap=c.lineJoin='round';
      paint(c,id,pose,model,targets,hover,downKey,focus,fx);
      c.restore()
    }
    return {model,targets,resize,move,down,up,context,locate,cancel,draw,get area(){return area}}
 }
 globalThis.PawMineView={create,layout};
 // All the wood, grass, paw prints, flags and prickly dust balls below are
 // drawn at the board's logical size. No bitmap or font downloads.
 const ink='#513326',cream='#fff4d4',leaf='#236853',red='#cb463e';
 const tau=2*Math.PI;
 function art(c){
   const {grad,path,box,oval,text,stamp,paw,spark,heart}=PawBoard.art(c);
   function flag(x,y,s,angle=0){
     stamp(x,y,s,angle,()=>{
       oval(0,10,9,2.7,'#26543b5c');
       path('M-8 10Q-7 6 -3 6H1Q5 6 6 10Z','#684135','#442f2b',1.4);
       path('M-2 7V-12',null,'#48322e',3);
       path('M-1 -11Q6 -12 13 -6C10 -5 8 -1 -1 0Z','#ff6252','#8f3031',1.45);
       path('M0 -10L8 -8',null,'#ffb08c',1.3);
       oval(-2,-12,2.2,2.2,'#ffd669',0,'#793f2b',1);
       oval(3,-6,1.9,1.9,cream)
     })
   }
   function mine(x,y,s,upset=false){
     stamp(x,y,s,0,()=>{
       for(let j=0;j<8;j++){
         c.rotate(tau/8);
         path('M-2 -7L0 -12L2 -7Z','#3d3143','#342535',1.6)
       }
       oval(0,0,9.1,9,grad(-9,9,'#79628a','#493c59','#29202c'),0,'#332633',1.5);
       oval(-3,-5,3,1.2,'#fff3f774',-.39);
       for(const side of [-1,1]){
         if(upset)stamp(3.5*side,0,.75,0,()=>path('M-2 -2L2 2 M-2 2L2 -2',null,'#fff0af',2));
         else oval(3.6*side,.1,1.65,2.3,'#fff4ba')
       }
       if(!upset)path('M-1 3Q0 4 1 3',null,cream,1)
     })
   }
   function flowers(sign){
     c.save();c.translate(sign>0?0:W,0);c.scale(sign,1);
     for(const [x,y,a,h,col] of [[26,5,-1.03,23,'#42895a'],[34,4,-.33,23,'#87bd5c'],
       [45,5,.45,21,'#a3cc5e'],[55,6,-.4,16,'#5fa449'],[68,6,.66,25,'#77ac4c'],
       [83,6,-.21,16,'#9fc75a'],[102,7,-.85,27,'#47884d'],[103,6,-.14,32,'#78ab4d'],
       [114,8,.55,26,'#93bf4d'],[131,8,-.07,18,'#518940']]){
       stamp(x,y,h/25,a,()=>{
         path('M0 0Q-15 -13 -3 -25Q9 -25 0 0Z',col,'#376741',1.8);
         path('M0 -2L-2 -18',null,'#e2ef8769',1.5)
       })
     }
     for(const [x,y,k] of (sign>0?[[40,-13,1.1],[91,-8,.7],[114,-16,.92]]:[[26,-9,.73],[67,-15,1],[108,-8,.7]])){
       stamp(x,y,k,.45,()=>{
         for(let j=0;j<6;j++){oval(0,-5,3.5,5,'#fff9dc',0,'#7c622e82',.75);c.rotate(tau/6)}
         oval(0,0,4,4,'#ffc743',0,'#be7626',1)
       })
     }
     if(sign<0){
       stamp(49,-6,.92,.14,()=>{
         box(-6,-11,12,20,5,'#fff3cc',ink,1.7);
         path('M-16 -11C-15 -32 15 -32 16 -11Q15 -6 0 -6Q-16 -6 -16 -11Z','#f5684f','#713627',2.1);
         oval(7,-15,3.4,3.2,'#fff3cf');oval(-5,-20,4,3,'#fff8d8',-.37);oval(-12,-13,1.6,2,'#fff5cd')
       })
     }
     c.restore()
   }
   function frame(){
     flowers(1);flowers(-1);
     box(4,5,382,323,22,'#623f2f33');
     box(1,1,388,324,21,grad(1,325,'#ffce83','#e19b5c','#bf6a3d'),ink,2.6);
     box(2,1,386,318,20,grad(0,312,'#ffe7a7','#efb563','#ffd184','#efad61'),'#995029',1.4);
     box(5,3,380,312,17,null,'#fff1bf',2);
     for(const s of [0,1]){
       for(let j=0;j<7;j++){
         const x=s?381:8;
         stamp(x,59+j*31,1,0,()=>path('M0 0Q-4 8 0 23',null,'#9e59172a',1.25))
       }
     }
     box(left-4,top-5,gw+8,gh+10,12,'#754a31','#ffe8aa',1.6);
     box(left-1.5,top-2,gw+3,gh+4,9,'#3c744d')
   }
   function flowerTile(i,w,h){
     const code=(i*37+23)%103;
     if(code<30){
       path('M-4 2L-6 -2L-2 0L0 -5L2 0L6 -2L4 2Q0 4 -4 2Z','#36784e48');
       path('M-3 3Q0 4 4 3',null,'#f5ffada6',.85)
     }else if(code>96){
       for(let j=0;j<5;j++){
         oval(0,-2.7,1.7,2.5,'#fffccdce');c.rotate(tau/5)
       }
       oval(0,0,1.8,1.8,'#ffc746')
     }else if(code%3===0){
       oval(-w*.2,-h*.16,1.4,1.15,'#f2ffab93');
       oval(-w*.11,-h*.24,.95,.8,'#f2ffab7d')
     }
   }
   const digits=['','#2260b0','#137144','#c84031','#6746a8','#992e5e','#237589','#452c34','#82643d'];
   function tile(m,i,t,hover,pressed,fx){
     const v=m.cells[i],{x,y,w,h}=t,row=Math.floor(i/m.cols),col=i%m.cols;
     const light=(col+row)%2===0,r=Math.min(6,w*.15),unit=Math.min(w,h)/34;
     const hot=hover&&!m.over,exploded=m.exploded===i;
     const mineHere=m.over&&v.mine;
     const flagged=v.flag||m.status==='won'&&v.mine;
     const wrong=m.status==='lost'&&v.flag&&!v.mine;
     const reveal=v.open||(mineHere&&!flagged)||wrong;
     c.save();c.translate(x,y);
     if(reveal){
       const fill=exploded?'#ff9b79':mineHere?'#e7c28f':wrong?'#ffc6a1':light?'#fff0c9':'#f8e5b9';
       box(-w/2,-h/2,w,h,0,fill,'#cfb887',.9);
       if(v.n&&v.open){
         let k=1;
         if(fx&&fx.age<370&&fx.changed.includes(i))k+=.19*Math.sin(Math.PI*clamp(fx.age/370));
         text(v.n,0,.25,Math.round(22*unit*k),digits[v.n],800)
       }else if(mineHere)mine(0,0,unit,exploded);
       if(wrong){
         flag(0,0,.94*unit);
         path('M-8 8L8 -8 M-8 -8L8 8',null,'#fff4d9',5);path('M-8 8L8 -8 M-8 -8L8 8',null,red,3)
       }
     }else{
       const u=-w/2+1,v=-h/2+.8;
       const press=pressed?2:0;
       box(u,v,w-2,h-1.6,r,light?'#589b4c':'#408751');
       box(u,v+press,w-2,h-4.2-press,r,hot?'#daed7b':light?'#a9d96d':'#88ca64');
       path('M'+(u+3)+' '+(v+3+press)+'q.7 -1.5 3 -1.5h'+(w-13),null,hot?'#fff9ae':'#ebffa460',1.8);
       if(flagged)flag(0,-1+press,unit*1.09,-.09);
       else stamp(0,press,unit,0,()=>flowerTile(i,w,h))
     }
     if(hot)box(-w/2+1.2,-h/2+1.2,w-2.4,h-2.4,r,null,'#fff8cb',2.25);
     c.restore()
   }
   return {grad,path,box,oval,text,stamp,paw,spark,heart,flag,mine,frame,tile}
 }
 function paint(c,id,p,model,targets,hover,pressed,focus,fx){
   const {grad,path,box,oval,text,stamp,paw,spark,heart,flag,mine,frame,tile}=art(c);
   const r=model.round,won=r.status==='won',lost=r.status==='lost',ready=r.status==='ready';
   const motion=!model.reduced&&!model.help;
   const age=fx?fx.age:Infinity;
   const hint=fx?.kind==='hint'&&!r.over;
   const tap=motion?Math.sin(Math.PI*clamp(age/(hint?635:355))):0;
   const hop=!motion?0:won?Math.abs(Math.sin(Math.PI*clamp(age/980)*2))*11:
     lost?9*Math.sin(Math.PI*clamp(age/470)):0;
   const sign=model.mirror?-1:1;
   const side=(fx?.target.x<half?-1:1)*sign;
   const lean=focus*sign;
   const reach=hint?tap:0;
   const pointX=hint?clamp(fx.target.x,half-98,half+98):half;
   const pointY=hint?Math.min(69,fx.target.y):0;
   const paws=[-1,1].map(s=>{
     const active=s===side&&!r.over;
     const x=231+s*58,y=219+(active?tap*5:0)+(won?hop*.4:0);
     return active&&hint?{x:mix(x,231+sign*(pointX-half)/.84,reach),
       y:mix(y,(183+pointY)/.84,reach)}:{x,y}
   });
   const surprised=lost&&age<1300;
   const q={...p,body:{x:lean*6,y:0},
      head:{x:lean*10,y:hint?tap*8:surprised?-4:0},
      gaze:{x:lean*6.8,y:won?-3:surprised?0:hover?5:2},
      yaw:lean*.39,turn:lean*2,pitch:0,ready:0,grip:0,
      ears:p.ears.map((a,i)=>surprised?(i?1:-1)*12:a+tap*(i?5:-5)),
      closed:won&&hop>4?1:surprised?0:p.closed,paws};
   const actor=paintLayer=>{
     c.save();c.translate(half,-183-hop);c.scale(.84*sign,.84);c.translate(-231,0);
     paintLayer(c,id,q);c.restore()
   };
   actor(PawArt.rear);actor(PawArt.front);
   frame();
   function arm(i){actor((ctx,cat,pose)=>PawArt.limb(ctx,cat,i,pose))}
   if(!hint||side!==-1)arm(0);
   if(!hint||side!==1)arm(1);
   if(surprised){
     stamp(half-68*sign,-87-hop,1,-.19*sign,()=>{
       path('M-4 -12L-2 1H2L5 -12Z','#ff8059',cream,2);
       oval(0,7,3,3,'#ff8059',0,cream,1.5)
     })
   }
   if(won){
     for(const dir of [-1,1]){
       heart(half+dir*75,-89-hop,1.05,-dir*.22);
       spark(half+dir*95,-65-hop,.75,'#ffd976',dir*.27)
     }
   }
   if(motion&&won&&age<1600){
     for(let i=0;i<34;i++){
       const f=clamp((age-(i%6)*40)/1350),s=i%2?1:-1;
       const x=half+s*(100+((i*47)%87-41)*f),y=-18-4*f*(1-f)*(52+i%7*11);
       stamp(x,y,Math.sin(f*Math.PI),i+f*8,()=>box(-2,-4,5,9,1,['#ffe466','#f47c75','#90d8ac','#ff9d54'][i%4],cream,.8))
     }
   }

   // Compact feedback lives beside the cat so the uncovered board stays visible.
   function talk(msg,sub,icon){
      const x=model.mirror?7:W-127;
      const dir=model.mirror?1:-1;
      const y=-104;
      box(x+1,y+3,120,52,15,'#412b2733');
      box(x,y,120,52,15,'#fffaf0',ink,1.8);
      stamp(x+60+dir*59,y+32,1,dir>0?0:Math.PI,()=>{
         path('M-1 -5L9 1Q10 3 0 6','#fffaf0',ink,1.8);
         path('M-1 -5L-1 6',null,'#fffaf0',3.3)
      });
      if(icon){
         for(const b of [0,1]){
           const mx=x+22,my=y+16+b*20;
           box(mx-5.5,my-7,11,14,5.5,'#fff3de',ink,1.3);
           box(mx+(b?.5:-4.4),my-5.6,4.1,5.2,2,b?'#ed6950':leaf);
           path('M'+(mx-5)+' '+my+'h10',null,ink,1)
         }
      }
      text(msg,x+(icon?72:60),y+16,13.8,ink);
      text(sub,x+(icon?72:60),y+36,13,icon?ink:leaf,600)
   }
   if(!model.help){
     if(ready&&!model.mark)talk('左键翻格','右键插旗',true);
     else if(won)talk('全部找到了！','击个掌吧');
     else if(lost)talk('哎呀，踩雷啦','再试一次吧');
     else if(hint)talk('这里安全！','我来帮你开');
     else if(model.mark)talk('插旗模式','再点红旗退出')
   }

   // Counters and window controls.
   box(13,11,130,28,10,'#ffe2a9');
   box(13,10,130,28,10,'#583828','#8d522e',1.1);
   mine(29,24,.76);
   const duo=n=>String(n).padStart(2,'0');
   text(duo(won?0:r.mines-r.flags),52,24,15.5,'#fff4dc',800);
   path('M70 16V32',null,'#9d7752',1.5);
   oval(84,24,6,6,null,0,'#ffdc88',1.65);
   path('M84 20V24L87 25 M82 15H86',null,'#ffdc88',1.65);
   const seconds=Math.floor(model.elapsed/1000);
   text(duo(Math.floor(seconds/60))+':'+duo(seconds%60),115,24,14,'#ffebbb',700);
   text(won?'扫雷成功':lost?'踩到雷啦':'猫爪扫雷',198,27,18.5,'#ffedbd',800);
   text(won?'扫雷成功':lost?'踩到雷啦':'猫爪扫雷',198,25.7,18.5,won?leaf:lost?'#aa3126':ink,800);
   function key(name,fill,edge,content){
      const t=targets.get(name),press=name===pressed&&name===hover;
      c.save();c.translate(t.x,t.y+(press?1.5:0));
      oval(0,1.8,13.4,13.4,edge);
      oval(0,0,13.4,13.4,hover===name?'#fff9e5':fill,0,edge,1.2);
      content();c.restore()
   }
   if(!model.help){
     key('help','#ffe9ab','#a06439',()=>text('?',0,0,17,ink,800));
     key('reset','#ffedbe','#a06439',()=>{
       path('M-6 0A6.5 6.5 0 1 0 -3 -6L-6 -3M-6 -8V-3H-1',null,ink,2)
     })
   }
   key('close','#ee785c','#9d4930',()=>path('M-4 -4L4 4M4 -4L-4 4',null,hover==='close'?red:cream,2.3));
   function button(key,label,fill,border,fg,icon){
     const t=targets.get(key);
     const w=t.w-3,h=t.h-5;
     c.save();c.translate(t.x,t.y+(pressed===key?2:0));
     box(-w/2,2-h/2,w,h,10,border);
     box(-w/2,-h/2,w,h,10,fill,border,1.4);
     if(hover===key&&t.enabled)box(2-w/2,2-h/2,w-4,h-4,8,'#ffffff20','#fff9cb',1.3);
     if(icon)icon();
     if(label)text(label,0,0,15,fg);
     c.restore()
   }
   if(model.help){
     box(14,46,362,269,12,'#fff3cf','#754431',1.5);
     text('玩法说明',195,72,20,leaf);
     const rows=['左键翻开草地，数字指周围八格的雷数。','右键插旗或拔旗。也能点下方红旗切换。','旗数对上后，点数字可翻开周围的格子。','小心插错旗！每局能请猫咪帮忙两次。','翻开所有安全格就赢了。'];
     rows.forEach((line,i)=>text(line,35,103+24*i,14.5,ink,600,'left'));
     button('back','返回棋盘','#398469','#215444',cream);
     text('查看说明时暂停计时',195,291,13,'#835635',500);
     return
   }
   c.save();
   c.beginPath();c.roundRect(left-.5,top-.5,gw+1,gh+1,8);c.clip();
   for(let i=0;i<r.cells.length;i++){
     const name='cell-'+i;
     tile(r,i,targets.get(name),name===hover,name===pressed,model.reduced?null:fx)
   }
   if(hint){
     const {x,y,w,h}=fx.target;
     const a=motion?clamp((1350-age)/360):1;
     c.save();c.globalAlpha*=a;
     // When the cat cannot reach, let a trail of prints finish the move.
     if(motion){
       const distance=Math.hypot(x-pointX,y-pointY);
       const count=Math.min(5,Math.ceil(distance/35));
       for(let i=1;i<=count;i++){
         const t=i/count,k=clamp((age-225-t*235)/445);
         if(!k||k===1)continue;
         const mx=mix(pointX,x,t),my=mix(pointY,y,t);
         stamp(mx,my,Math.sin(k*Math.PI)*.92,i%2?.22:-.22,()=>{
           oval(0,0,12.3,12.3,'#fff7d8',0,'#dd8236',1.5);
           paw(0,0,.79,'#cf643e')
         })
       }
     }
     box(x-w/2+1,y-h/2+1,w-2,h-2,5,null,'#fb8c22',3.4);
     spark(x-w*.39,y-h*.39,.78,'#ffb529');
     c.restore()
   }
   c.restore();
   if(hint)arm(side===1?1:0);
   // Difficulty stays put after a round, while the tools become a replay button.
   box(14,278,178,37,12,'#b87241','#a06231',1.1);
   levels.forEach((l,i)=>{
     const name='level-'+i,t=targets.get(name),on=i===r.level;
     if(on)box(t.x-27,281,54,31,9,grad(281,312,'#fff5d0','#ffe9af'),'#ffdfa1');
     else if(name===hover)box(t.x-27,281,54,31,9,'#d99053');
     text(l.name,t.x,297,14.5,on?'#57311e':'#fff9df',700)
   });
   if(r.over)button('retry','再来一局',won?'#368266':'#cd5642',won?'#1d584c':'#91392b',cream);
   else{
     button('mark','',model.mark?'#ffad83':'#fff2cc',model.mark?'#a53429':'#af713c',ink,()=>flag(-1,0,.86,-.12));
     button('hint','',r.hints?'#347960':'#967958',r.hints?'#194e3f':'#715138',cream,()=>{
        paw(-43,0,.78,'#ffe5a3',-.25);text('猫爪提示',-1,.5,14.3,'#fff8d6');
        oval(43,0,10,10,'#fff0bf');text(r.hints,43,0,14,leaf,800)
     })
   }
 }
})();
