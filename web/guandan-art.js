'use strict';
// Four seats on the existing transparent canvas. The two side cats have
// separate profile drawings, and the far seat uses the user's own coat.
(()=>{
 const {layer,tools,back,colors,suitPaths}=PawCards;
 const {rank,suit,label,names,wild,Table}=PawGuan;
 const W=760,H=624,cream='#fff8df',gold='#ffda88',ink='#46302b',deep='#103c40';
 const feltPath='M145 302Q157 269 196 269H564Q603 269 615 302L745 538Q772 600 709 601H51Q-12 600 15 538Z';
 const inset='M159 308Q169 283 199 283H561Q591 283 601 308L730 543Q749 586 705 586H55Q11 586 30 543Z';
 function layout(p,width=564*Math.max(1,p.scale),height=480*Math.max(1,p.scale)){
   const s=.723*Math.min(p.scale,(width-8)/(W*.723),(height-4)/(H*.723));
   const x=(width-W*s)/2,y=height-4-H*s,pet=1.125;
   const rect=(kind,x0,y0,w,h)=>({kind,x:x+x0*s,y:y+y0*s,width:w*s,height:h*s});
   const regions=[rect('ellipse',380-68*pet,272-232*pet,136*pet,136*pet),
     rect('control',380-70*pet,272-147*pet,140*pet,148*pet),
     rect('hand',380-102*pet,272-90*pet,204*pet,95*pet),rect('felt',10,269,740,349)];
   for(const dir of [1,-1]){
     const mid=dir===1?0:760;
     const box=(kind,cx,cy,w,h)=>rect(kind,mid+cx*dir-w/2,cy-h/2,w,h);
     regions.push(box('ellipse',94,211,151,167),box('ellipse',84,325,143,190),box('hand',149,290,100,117))
   }
   return {x,y,width:s*W,height:s*H,s,pet,regions,local(cx,cy){return{x:(cx-x)/s,y:(cy-y)/s}}}
 }
 function felt(){
   const c=layer(W,H),{path,grad,oval,box,fish,star}=tools(c);
   c.save();c.translate(0,14);
   path(feltPath,grad(550,618,'#ae633c','#8c4e38','#55322e'),'#42282a',4);c.restore();
   path(feltPath,grad(272,601,'#ffd992','#b87441','#e6ac65','#ffe5a5'),'#673c30',3);
   path(inset,grad(283,595,'#124c4c','#1b7463','#126050','#0b4543'),'#855332',3);
   c.save();c.clip(new Path2D(inset));
   for(let i=0;i<1900;i++){
     oval((i*173.79)%760,282+((i*i*59.527)%316),.92,.62,i%3?'#fffbba13':'#113c401a')
   }
   c.setLineDash([3,6]);c.lineWidth=1.5;c.strokeStyle='#ffe09b69';
   c.translate(380,434);c.scale(.978,.958);c.translate(-380,-434);c.stroke(new Path2D(inset));c.restore();
   for(const x of [39,161,599,721])oval(x,596,2.4,2.2,'#875036');
   for(const dir of [-1,1]){
     c.save();c.translate(380,0);c.scale(dir,1);
     path('M122 405H213M118 410H198',null,'#f6d68a52',1.5);
     star(221,405,6,'#ffdc8e96');fish(255,489,.68,'#fff5c22b',-.1,deep);
     c.restore()
   }
   box(337,600,86,11,5,'#432c29');box(340,600,80,8,4,'#c88945');
   fish(380,604,.37,cream,0,'#b37739');
   return c.canvas
 }
 function create(c,prefs,random){
   const model=new Table(prefs.reducedMotion,random);
   const {text,box,path,oval,paint,stamp,grad,fish,star}=tools(c);
   const base=felt(),pattern=back(),teal=back('#367f86'),targets=new Map(),surface=new Path2D(feltPath);
   let geo,hover='',pressed='',last=null;
   const resize=p=>{geo=layout(p,innerWidth,innerHeight);model.reduced=p.reducedMotion;last=null};
   resize(prefs);
   function target(key,x,y,w,h,enabled=true){
     targets.set(key,{x,y,w,h,enabled});return hover===key&&enabled
   }
   function guard(seat){
     const g=model.guard;
     if(g?.seat!==seat)return 0;
     return model.reduced?1:Math.min(1,g.age/105,(950-g.age)/235)
   }
   function blink(seat){
     const phase=(model.time+seat*917)%4140;
     return !model.reduced&&phase<122
   }
   function reach(seat){
     return !model.reduced&&model.state.last?.seat===seat&&!model.state.last.pass?Math.sin(model.progress*Math.PI):0
   }
   function cards(n,side){
     const count=Math.min(n,side?7:10);
     for(let i=0;i<count;i++){
       const t=count<2?0:i*2/(count-1)-1;
       stamp(t*Math.min(side?36:60,8*(count-1)),(side?9:14)*t*t,side?.77:.82,t*.49,()=>{
          box(-31,-40,62,82,7,'#582f277a');c.drawImage(side?pattern:teal,-30,-40,60,80)
       })
     }
   }
   function angryMark(x,y,k){
     stamp(x,y,k,-.18,()=>{
       for(let i=0;i<4;i++){
         c.rotate(Math.PI/2);
         path('M3 -13Q2 -3 13 -3',null,cream,7);
         path('M3 -13Q2 -3 13 -3',null,'#ed4939',4.1)
       }
     })
   }
   function scold(seat,k){
     if(!k)return;
     const x=seat===2?460+60*geo.pet:seat===3?127:633;
     const y=seat===2?272-175*geo.pet:92;
     const line=['','喵！不许看','自己选牌！','爪子拿开！'][seat];
     stamp(x,y-(1-k)*8,.92+.08*k,0,()=>{
       c.globalAlpha=k;
       const tip=seat===2?-63:seat===3?-27:27;
       box(-70,-23,140,46,22,'#472e2b');
       box(-68,-23,136,43,21,'#fff4d8','#a15a40',2.4);
       path('M'+(tip-8)+' 17l-3 16 20 -16','#fff4d8');
       text(line,0,0,20,'#973d2b',800)
     })
   }
   function partner(id){
     const k=guard(2),z=geo.pet,thrust=reach(2);
     const n=model.state.left[2],bob=model.reduced?0:1.5*Math.sin(model.time/395);
     const headY=5*k+bob,fanY=252-k*17+bob,span=Math.min(66,13+7*Math.max(0,n-1));
     c.save();c.translate(380,272);c.scale(z,z);c.translate(-231,-293);
     const p={head:{x:0,y:headY},body:{x:0,y:0},pitch:0,yaw:0,turn:0,closed:blink(2)&&!k?1:0,
       ready:0,grip:0,fold:0,gaze:{x:0,y:k?0:2},tail:0,tip:0,breath:0,ears:[9*k,-9*k],
       paws:[{x:231-span+10*k,y:fanY+26},{x:231+span-10*k-thrust*21,y:fanY+26+thrust*29}]};
     // The felt hides the legs and the tail stays behind the far edge.
     c.save();c.beginPath();c.rect(101,20,250,274);c.clip();
     PawArt.torso(c,id+'-body',p);
     c.save();c.translate(231,fanY);c.scale(1-.16*k,1);cards(n,false);c.restore();
     PawArt.front(c,id,p);c.restore();
     if(k){
       c.save();c.translate(231,headY);
       for(const dir of [1,-1]){
         c.save();c.scale(dir,1);
         path('M10 117Q22 115 37 105',null,'#432c32',4.6*k);c.restore()
       }
       path('M-7 151Q0 142 7 151',null,'#804337',2.7*k);
       angryMark(51,87,k);c.restore()
     }
     c.restore();
     if(n)target('guard-2',380,272+(fanY-288)*z,184*z,73*z)
   }
   // Profile anatomy is drawn facing the middle. Draw the back paw first,
   // then the fan, then the near foreleg; the two cats have different coats.
   function sideCat(seat){
     const left=seat===3,k=guard(seat),n=model.state.left[seat];
     const coat=left?'#efa04e':'#8395ac',shade=left?'#cb6b30':'#51667e';
     const edge=left?'#92512f':'#354660',light=left?'#ffdd98':'#aabbcb',milk='#fff5e2';
     const focus=model.state.turn===seat&&!model.over&&!model.help;
     const breathe=model.reduced?0:Math.sin(model.time/470+seat*2.4)*2;
     const paw=reach(seat),shake=model.reduced?0:k*Math.sin(model.guard?.age*.059||0)*2;
     c.save();if(!left){c.translate(W,0);c.scale(-1,1)}
     // Swept tail, hindquarters and tucked back foot.
     c.save();c.translate(72,378);
     c.rotate(breathe*.013+k*.1);
     path('M10 6Q-10 -3 -30 -65Q-40 -88 -54 -73Q-67 -55 -50 -16Q-22 44 36 31L51 10Z',coat,edge,2.5);
     path('M-55 -41Q-46 -49 -29 -50M-46 -16Q-37 -24 -21 -26',null,shade,7);
     path('M-58 -55Q-61 -91 -40 -76L-34 -65Q-47 -66 -58 -55',milk);c.restore();
     path('M114 241C147 262 149 320 145 370Q147 423 69 409C24 403 25 357 47 330Q52 273 83 243Z',coat,edge,2.8);
     path('M112 244Q146 262 143 317L134 358Q95 341 93 300Z',milk);
     path('M47 330Q68 318 86 335M54 301Q65 292 76 302M62 279L84 276',null,shade,7);
     path('M43 375Q38 336 67 337Q109 338 102 382L126 384Q142 407 100 410Q45 418 43 375',coat,edge,2.2);
     path('M98 393Q105 383 123 387Q134 389 132 401L107 408Z',milk);
     path('M119 281Q163 269 178 306Q170 332 142 303',milk,edge,2.4);
     // Two ears at different depths and a projecting muzzle give a true side silhouette.
     c.save();c.translate(0,breathe+5*k-(focus?3:0));c.translate(shake,0);
     path('M109 180L127 133Q130 127 134 135Q148 155 140 197',coat,edge,2.4);
     path('M119 171L130 141L137 177','#f49b8a');
     path('M38 205Q40 163 87 158Q134 149 155 198L162 217Q180 230 151 247Q116 274 68 256L44 263L48 252Q18 242 38 205Z',
       grad(157,270,light,coat,coat),edge,2.6);
     if(!left)path('M135 178Q136 203 117 217Q104 228 82 243Q89 260 121 259Q157 254 165 235L157 210Z',milk);
     else{
       path('M91 160Q102 160 106 185Q97 185 91 160M112 163Q125 165 123 181Z',shade);
       path('M55 221Q77 221 80 227Q66 232 55 221M53 233L77 238Q67 244 53 233',shade)
     }
     c.save();c.translate(68,182);c.rotate(-.52*k);
     path('M-21 23Q-39 -18 -26 -54Q-23 -62 -15 -54L26 -14',coat,edge,2.6);
     path('M-17 7Q-27 -11 -20 -44L11 -15Q-7 -9 -17 7','#f59488');
     path('M-14 -4L-19 -23L-10 -13L-10 -24L1 -13',milk);c.restore();
     path('M100 242Q118 216 150 216Q178 219 164 237Q141 264 106 254Z',milk);
     const close=blink(seat)&&!k;
     if(close)path('M102 207Q113 214 128 204',null,'#3c3536',3);
     else{
       oval(117,207,15,16-k*3,left?'#67b5a1':'#f2b942');oval(121-4*k,207,6.1,11-k*3,'#222936');
       oval(123-4*k,202,2.3,2.3,'#fff');
       if(k)path('M100 188Q113 196 132 199',null,'#3b2a30',4.5*k)
     }
     oval(99,225,9,4.5,'#ef877d8c',-.12);
     path('M156 221Q161 216 169 220L163 226Q158 227 156 221','#d86f6e');
     if(k)path('M143 239Q150 226 158 236L155 241Z','#a44246','#75373a',1.4);
     else path('M146 236Q153 239 158 231',null,'#764233',1.9);
     path('M135 232L91 229M133 236L93 242M135 240L105 251',null,'#6249429e',1.6);
     if(k)angryMark(76,177,k);
     c.restore();
     const x=149-15*k+shake,y=290-11*k+breathe;
     c.save();c.translate(x,y);c.rotate(1.08+.13*k);c.scale(1-.15*k,1);cards(n,true);c.restore();
     const wrist=x-10+38*paw,wy=y+21+14*paw;
     c.save();c.translate(wrist,wy);
     path('M-61 -6Q-50 -26 -29 -6L-3 -13Q15 -15 15 2Q16 19 -21 23Q-60 35 -61 -6',coat,edge,2.3);
     path('M-18 -8Q4 -20 12 -5Q21 11 -13 18Q-10 8 -18 -8',milk);
     path('M-41 -8L-36 9M-32 -5L-28 6',null,shade,4);c.restore();
     if(n)target('guard-'+seat,left?x:W-x,y,86,109);
     c.restore()
   }
   function button(key,txt,x,y,w,on=false,enabled=true,h=36){
     const hot=target(key,x,y,w,h,enabled),down=enabled&&pressed===key;
     const bg=!enabled?'#275955':on?hot?'#ffe6ac':gold:hot?'#377d70':'#144b49';
     box(x-w/2,y-h/2+3,w,h,12,'#082e33a6');const yy=y+(down?2:0);
     box(x-w/2,yy-h/2,w,h,12,bg,on&&enabled?'#ffe9b1':'#83b49a99',1.4);
     text(txt,x,yy,18,!enabled?'#b6cac1':on?ink:cream)
   }
   function face(card,x,y,w,h,exposed=w,up=false){
     const r=rank(card),s=suit(card),v=label(r),isWild=wild(card,model.state.level);
     const col=r>15?r===17?'#d43843':'#233e55':colors[s],ox=x+(exposed-w)/2;
     box(x-w/2,y-h/2+3,w,h,6,'#073537a1');
     box(x-w/2,y-h/2,w,h,6,up?'#ffe493':isWild?'#ffe1da':'#fffdf5',up?'#ee8a2e':isWild?'#de6152':'#9f937f',up?2.3:1.2);
     const f=Math.min(1,h/61,exposed/21);
     text(v,ox,y-.22*h,(v==='10'?17:r>15?18:23)*f,col,800,'center',r>15?'':'Arial');
     if(r>15)text('王',ox,y+.14*h,17*f,col,800);
     else stamp(ox,y+h*.14,.83*f,0,()=>paint(suitPaths[s],col));
     if(h>65&&(isWild||r===model.state.level)){
       box(ox-9,y+21,18,16,4,isWild?'#cc3e49':deep);text(isWild?'配':'级',ox,y+29,13,cream)
     }
   }
   function strip(cards,x,y){
     const step=Math.min(41,195/Math.max(1,cards.length-1));
     cards.forEach((id,i)=>face(id,x+(i-(cards.length-1)/2)*step,y,40,56,i===cards.length-1?40:Math.min(40,step)))
   }
   function top(){
     const v=model.state;
     box(199,293,105,34,12,deep);
     text('打 '+label(v.level),227,310,17,cream);
     stamp(260,310,.72,0,()=>paint(suitPaths[1],'#ff877f'));text(label(v.level),282,310,19,gold);
     for(const [key,x] of [['help',474],['reset',509],['close',544]]){
       const hot=target(key,x,310,34,36);
       oval(x,310,15.4,15.4,hot?key==='close'?'#b44f4c':'#397968':deep);
       stamp(x,310,1,0,()=>{
         if(key==='help')text('?',0,0,21,cream);
         else if(key==='reset')path('M-7 -1A7 7 0 1 1-6 4M-7 -7V-1H-1',null,cream,2.4);
         else path('M-5 -5L5 5M5 -5L-5 5',null,cream,2.5)
       })
     }
   }
   function badge(i,x,y){
     const v=model.state,active=v.turn===i&&!v.result;
     const status=v.left[i]?v.left[i]+' 张':['头游','二游','三游','末游'][v.finish.indexOf(i)];
     box(x-56,y-17,112,34,16,active?gold:i===2?'#245f68':'#113f40',active?cream:i===2?'#7dc5c2':'#ddbd7b',1.4);
     text(names[i],x-24,y,17,active?ink:i===2?'#b9fff5':'#ffe4ae');
     text(status,x+24,y,17,active?ink:cream)
   }
   function middle(){
     const v=model.state,z=model.progress;
     badge(2,380,310);badge(3,182,368);badge(1,578,368);
     if(v.desk){
       const p=(1-z)**3;
       const from=[[380,532],[611,290],[380,233],[149,290]][v.owner];
       strip(v.desk.cards,380+(from[0]-380)*p,366+(from[1]-366)*p)
     }else{
       fish(306,364,1,gold,-.18,deep);text(v.moves?(v.last.pickup?names[v.turn]+'接风':'重新领出'):'掼 蛋',392,366,v.moves?21:26,cream,800);
       star(453,355,7,gold);star(464,370,4,gold)
     }
     const waiting=v.turn?names[v.turn]+'思考中':v.desk?'轮到你了':'你先出牌';
     const action=v.last?.pass&&!v.last.pickup&&v.desk?names[v.last.seat]+' 不出':v.desk?names[v.owner]+' · '+v.desk.kind:'';
     const info=model.selected.size?model.move()?.kind||'换一组牌':model.ready&&!model.moves.length?'要不起':waiting;
     text((action?action+'    /    ':'')+info,380,409,17,gold);
     const y=456;
     ['简单','普通','困难'].forEach((s,i)=>button('level-'+i,s,123+60*i,y,56,model.difficulty===i,true,34));
     button('hint','提示',329,y,73,false,model.ready&&!!model.moves.length);
     button('clear','重选',411,y,73,false,model.ready&&!!model.selected.size);
     button('pass',model.ready&&!model.moves.length?'要不起':'不出',501,y,86,false,model.ready&&!!v.desk);
     button('play','出牌',610,y,112,true,model.valid());
     const n=v.hand.length,w=44,step=Math.min(46,577/Math.max(1,n-1)),first=380-((n-1)*step+w)/2;
     v.hand.forEach((card,i)=>{
       const x=first+i*step,key='card-'+i,up=model.selected.has(card),width=i===n-1?w:Math.min(step,w);
       const y=536-(up?14:hover===key&&model.ready?6:0);
       face(card,x+w/2,y,w,80,width,up);target(key,x+width/2,y,width,80,model.ready)
     });
     if(!n)text('你已出完，等队友收尾',380,534,22,cream)
   }
   function panel(){
     const v=model.state;
     if(model.help){
       text('掼蛋  ·  第 '+model.deal+' 局',380,316,23,gold);
       ['对面是队友，左右是对手。两副牌，每家 27 张。','单张、对子、三张、三带二、五张顺子、三连对、钢板。','红桃级牌可配非王牌。四王最大，同花顺压五炸、输六炸。','可主动不出，队友出完无人接时由你领出。','点选或横划选牌，重复点提示可换一组牌。','按名次升级，试玩暂不进贡。点猫咪手里的牌试试。'].forEach((s,i)=>text(s,380,353+32*i,17,cream,500));
       button('back','继续打牌',380,550,162,true)
     }else{
       const win=v.result.team===0,grade=model.levels[v.result.team],done=grade===14&&v.level===14;
       text(win?'我方获胜！':'对方获胜',380,337,32,gold,800);
       text(v.finish.map((s,i)=>['头游','二游','三游','末游'][i]+' '+names[s]).join('   '),380,395,18,cream);
       text(done?'打过 A，整场结束':'升 '+v.result.up+' 级，下一局打 '+label(Math.min(14,grade+v.result.up)),380,450,23,gold);
       button('next',done?'再来一场':'下一局',294,531,148,true);button('close','收起牌桌',466,531,148)
     }
   }
   function draw(id,p,now,d){
     model.step(last===null?0:Math.max(0,Math.min(150,now-last)));last=now;
     targets.clear();c.save();c.lineJoin=c.lineCap='round';
     c.setTransform(d*geo.s,0,0,d*geo.s,d*geo.x,d*geo.y);
     partner(id);sideCat(3);sideCat(1);
     c.drawImage(base,0,0,W,H);
     if(model.help||model.over&&model.progress===1)panel();else{top();middle()}
     if(model.guard)scold(model.guard.seat,guard(model.guard.seat));
     c.restore()
   }
   function locate(x,y){
     const p=geo.local(x,y);
     for(const [key,b] of targets){
       if(key.startsWith('guard-')&&(model.help||model.over))continue;
       if(Math.abs(p.x-b.x)<=b.w/2&&Math.abs(p.y-b.y)<=b.h/2)return b.enabled?key:''
     }
     c.save();c.resetTransform();
     const inside=c.isPointInPath(surface,p.x,p.y);
     c.restore();return inside?'':null
   }
   function down(x,y){
     const key=locate(x,y);if(key===null)return false;
     pressed=key;
     if(key.startsWith('card-'))model.startCard(Number(key.slice(5)));
     return true
   }
   function move(x,y){
     const key=locate(x,y);
     if(model.drag){
       let nearest=Infinity,index=model.drag.start;
       for(const [name,t] of targets)if(name.startsWith('card-')){
         const dist=Math.abs(x-geo.x-t.x*geo.s);
         if(dist<nearest){nearest=dist;index=Number(name.slice(5))}
       }
       model.dragCard(index)
     }
     hover=key||'';return !!hover
   }
   function cancel(){hover=pressed='';model.endDrag()}
   function up(x,y){
     const key=locate(x,y),ok=key&&pressed===key&&!model.drag;cancel();
     if(!ok)return;
     if(key==='close')return 'close';
     model.run(key)
   }
   return {model,draw,resize,move,down,up,cancel,locate,targets,get area(){return geo}}
 }
 globalThis.PawGuanView={create,layout,W,H}
})();
