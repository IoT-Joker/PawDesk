'use strict';
(async()=>{
 const {core:{invoke},event:{listen}}=window.__TAURI__;
 const {prepare,prepareCat,sprite,face,limb}=PawArt;
 const {images,keys,game}=PawLayers;
 const cv=document.querySelector('#pet'),c=cv.getContext('2d');
 const clamp=(v,a=-1,b=1)=>Math.max(a,Math.min(b,v));
 const initial=await invoke('get_state');
 let prefs=initial.settings,frame=initial.input,hidden=initial.hidden,pad={},levels={};
 let cat=prefs.breed,swap=null,last=0,beat=0,hover=false,demo=false,drag=null;
 let wheel=0,moveUntil=0,hotUntil=0,capUntil=0,previousLayout='';
 let cursor={x:230,y:170},active=[],pulse=[],anon=false;
 const hands=[{x:209,y:322},{x:250,y:323}];
 const localKeys=new Set(),sounds=new Map();
 const blocked=()=>hidden||prefs.paused||prefs.privacyMode||frame.systemPrivacy||frame.privacy||frame.paused;
 const scale=()=>prefs.scale*.84,sign=()=>prefs.mirrorMode?-1:1;
 const px=x=>282+sign()*(x-230)*scale(),py=y=>405+(y-405)*scale();
 function board(){
    const lang=prefs.keyboardLayout==='auto'?frame.inputLayout:prefs.keyboardLayout;
    let id='board-'+lang+(prefs.showNumpad?'-pad':'');
    if(!keys[id])id='board-us'+(prefs.showNumpad?'-pad':'');
    let name=id+(prefs.showKeyLabels?(prefs.mirrorMode?'-mirror':''):'-plain');
    if(!images[name])name='board-gb'+(prefs.showNumpad?'-pad':'')+'-plain';
    return {name,caps:keys[id]}
 }
 const gear=()=>prefs.workMode==='desk'?board().name:prefs.workMode==='dj'?'dj':'pad-'+prefs.gamepadStyle;
 const pointer=()=>({x:230+(cursor.x-282)/(scale()*sign()),y:405+(cursor.y-405)/scale()});
 const mouse=()=>{const p=pointer();return {x:(prefs.showNumpad?69:88)+clamp((p.x-230)/550)*9,y:344+clamp((p.y-160)/440)*12}};
 function regions(){
    const s=scale();
    const area=(kind,x,y,w,h)=>({kind,x:px(sign()<0?x+w:x),y:py(y),width:s*w,height:s*h});
    const {x,y}=mouse();
    const list=[area('ellipse',169,72,124,122),area('control',186,101,89,140),
       area('ellipse',159,165,143,177),area('control',181,218,101,100),
       area('ellipse',279,250,99,44),area('control',...images[gear()].rect)];
    if(prefs.workMode==='desk')list.push(area('ellipse',x-21,y-15,42,42));
    if(swap)list.push(area('control',35,100,392,222));
    invoke('set_hit_regions',{regions:list})
 }
 function fit(){
    const d=window.devicePixelRatio||1;
    cv.width=Math.round(innerWidth*d);cv.height=Math.round(innerHeight*d);
    document.body.style.background=prefs.streamBackground==='green'?'#00ff00':'transparent';
    regions()
 }
 function click(type){
    if(!prefs[type+'Sound']||hidden||prefs.paused||prefs.privacyMode||window.__pawTest)return;
    if(type!=='handover'&&blocked())return;
    const tone=type==='handover'?'handover':prefs[type+'Tone'];
    if(!sounds.has(tone))sounds.set(tone,new Audio('sound/'+tone+'.wav'));
    const a=sounds.get(tone);a.volume=(prefs[type+'Volume']??45)/100;a.currentTime=0;a.play().catch(()=>{})
 }
 function reset(){
    active=[];pulse=[];hotUntil=0;wheel=0;anon=false;localKeys.clear();capUntil=0;
    for(const sound of sounds.values())sound.pause();
    frame={...frame,capLights:[],typingActive:false,buttons:[],pulses:[]}
 }
 function input(data){
    const now=performance.now();
    if(!frame.capsLock&&data.capsLock&&!blocked()&&!data.systemPrivacy)capUntil=now+850;
    frame=data;
    if(hidden)return;
    if(data.cursor&&(data.cursor.x!==cursor.x||data.cursor.y!==cursor.y)){
       if(cursor.x!==230||cursor.y!==170)moveUntil=now+480;
       cursor=data.cursor
    }
    const lightTap=!!data.typingActive&&!prefs.paused&&!data.systemPrivacy&&!demo&&prefs.workMode==='desk';
    if(lightTap&&!anon)click('keyboard');
    anon=lightTap;
    if(blocked()||prefs.workMode!=='desk'){
       active=[];pulse=[];hotUntil=0;wheel=0;localKeys.clear();return
    }
    const next=demo?[...localKeys]:prefs.followKeycaps?data.capLights||[]:[];
    if(next.length&&next.some(i=>!active.includes(i))){pulse=next;hotUntil=now+135;click('keyboard')}
    active=next;
    if(data.pulses?.some(p=>p.code.startsWith('Wheel')))wheel=now+245;
    if(data.pulses?.some(p=>p.code.startsWith('Mouse')))click('mouse')
 }
 function choose(p){
    if(['paused','privacyMode','followKeycaps','workMode','showNumpad'].some(k=>prefs[k]!==p[k])){
       reset();pad={};levels={};if(demo)endDemo()
    }
    if(prefs.workMode!==p.workMode||p.reducedMotion||!p.handoverAnimation)swap=null;
    if(!p.handoverSound||!swap||cat!==p.breed)sounds.get('handover')?.pause();
    for(const key of ['keyboard','mouse'])if(!p[key+'Sound'])sounds.get(prefs[key+'Tone'])?.pause();
    prefs=p;
    if(cat!==p.breed){
       const old=cat;cat=p.breed;
       const animate=p.handoverAnimation&&!p.reducedMotion&&!hidden;
       swap=animate?{from:old,to:cat,start:0}:null;
       const forms=animate?[old,cat].flatMap(id=>[0,1,2,3,4,5,6].map(n=>id+'-pose'+n)):[];
       Promise.all([prepareCat(cat),prepare(forms)]).then(()=>{if(swap?.to===p.breed)swap.start=performance.now()})
    }
    prepare([gear()]);fit()
 }
 function badge(text,x,y,font=14){
    c.save();c.translate(x,y);if(sign()<0)c.scale(-1,1);
    c.font='650 '+font+'px "Segoe UI","Microsoft YaHei UI",sans-serif';c.textAlign='center';c.textBaseline='middle';
    const width=Math.max(26,c.measureText(text).width+14);
    c.lineWidth=1.6;c.strokeStyle='#39373b';c.fillStyle='#fffcf7';c.beginPath();c.roundRect(-width/2,-14,width,27,8);c.fill();c.stroke();
    c.fillStyle='#39363c';c.fillText(text,0,-1);c.restore()
 }
 function dot(x,y,r,col){
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=col;c.fill()
 }
 function desk(press,now,t){
    const data=board(),tool=mouse();
    if(previousLayout!==data.name){previousLayout=data.name;regions()}
    sprite(c,data.name);
    const holds=blocked()?[]:frame.buttons||[];
    const mouseKey=now<wheel?'MouseMiddle':holds[0]||'idle';
    c.save();c.translate(tool.x-96,tool.y-344);
    if(!sprite(c,'mouse-'+mouseKey))sprite(c,'mouse-idle');c.restore();
    const goals=[{x:209,y:322},{x:250,y:323}];
    const mid=231;
    const pressed=press.map(i=>data.caps[i]).filter(Boolean).sort((a,b)=>a[0]-b[0]);
    for(const [x,y,w,h] of pressed){
       c.fillStyle=prefs.streamBackground==='green'?'#e9a838dd':'#b0d846bd';
       c.beginPath();c.roundRect(x-w*.48,y-h*.5,Math.max(4,w*.96),Math.max(3,h),1.5);c.fill()
    }
    for(const [i,key] of pressed.entries()){
       if(i>0&&i<pressed.length-1)continue;
       const side=pressed.length>1?(i===0?0:1):(key[0]<mid?0:1);
       goals[side]={x:key[0],y:key[1]-2,down:true,label:key[4]}
    }
    if(pressed.length===1){
       if(goals[0].down)goals[1].x=Math.max(250,goals[0].x+37);
       else goals[0].x=Math.min(209,goals[1].x-37)
    }
    if(anon)for(let n=0;n<2;n++)goals[n].y=337+Math.sin(t*20+n*Math.PI)*15;
    if(!anon&&!goals[0].down&&(holds.length||now<moveUntil||now<wheel))
       goals[0]={x:tool.x+4,y:tool.y+6,down:!!holds.length};
    return goals
 }
 function controller(){
    const style=prefs.gamepadStyle;
    sprite(c,'pad-'+style);
    const g=game[style];
    const goals=[{x:g.rStick.x,y:g.rStick.y-9},{x:g.lStick.x,y:g.lStick.y-9}];
    for(const [idx,side] of ['r','l'].entries()){
       goals[idx].x-=(pad[side+'x']||0)*10;
       goals[idx].y-=(pad[side+'y']||0)*8
    }
    for(const [id,key] of Object.entries({a:'btnA',b:'btnB',x:'btnX',y:'btnY',up:'dpadUp',down:'dpadDown',left:'dpadLeft',right:'dpadRight',lb:'lb',rb:'rb',lt:'lt',rt:'rt',ls:'lStick',rs:'rStick',menu:'menu',view:'view'})){
       if(!pad[id]||!g[key])continue;
       const {x,y}=g[key];dot(x,y,10,'#ffcb6b9c');
       goals[x<231?0:1]={x,y:y-6,down:true,label:id.toUpperCase()}
    }
    return goals
 }
 function deck(t){
    const strength=clamp(levels.energy||0,0,1);
    sprite(c,'dj');
    if(strength>0){
       c.save();c.globalAlpha*=clamp(strength*1.6,0,1);sprite(c,'dj-lit');c.restore();
       for(const x of [120,340])dot(x+32*Math.cos(t*3),377+13*Math.sin(t*3),3,'#86f1ef')
    }
    return [{x:151+Math.sin(4*t)*strength*40,y:333+(levels.bass||0)*54},
      {x:levels.beat?264:312,y:333+(levels.high||0)*57}]
 }
 function visitor(id,pose,x,y,dir){
    c.save();c.translate(x,y);c.scale(dir,1);c.translate(-240,-322);
    sprite(c,id+'-pose'+pose);c.restore()
 }
 function handover(now){
    if(!swap)return false;
    if(!swap.start)return false;
    const elapsed=now-swap.start;
    const a=clamp(elapsed/1200,0,1),b=clamp((elapsed-4350)/1300,0,1);
    const duel=elapsed>=1350&&elapsed<4350;
    if(duel&&!swap.cued){swap.cued=true;click('handover')}
    const jump=duel?Math.max(0,Math.sin((elapsed-1350)*.014)):0;
    const frame=duel?2+Math.floor(elapsed/155)%4:elapsed<1200?0:1;
    if(elapsed>=5800){swap=null;regions();return false}
    const first=230+111*a+335*b;
    const other=-213+333*a+110*b;
    visitor(swap.from,frame,first-12*jump,323-12*jump,b>0?1:-1);
    visitor(swap.to,duel?2+(frame%4):b>0?6:frame,other+12*jump,323-10*(1-jump),1);
    return true
 }

 function draw(now){
    requestAnimationFrame(draw);
    if(hidden)return;
    const moving=active.length||now<hotUntil||anon||swap||now<moveUntil||levels.playing||pad.connected||demo;
    if(now-last<(moving?14:38))return;
    const dt=Math.min(85,now-last);last=now;
    const t=prefs.reducedMotion?0:now/1000;
    const isGame=prefs.workMode==='game',dj=prefs.workMode==='dj';
    const press=blocked()||isGame||dj?[]:active.length?active:now<hotUntil?pulse:[];
    if(now>hotUntil)pulse=[];
    const d=cv.width/innerWidth;
    c.resetTransform();c.clearRect(0,0,cv.width,cv.height);
    c.setTransform(d,0,0,d,0,0);
    c.translate(282,405);c.scale(sign()*scale(),scale());c.translate(-230,-405);
    c.globalAlpha=prefs.hoverFade&&hover&&!drag?prefs.hoverOpacity/100:1;
    const change=handover(now);
    if(!change){
       c.save();c.translate(284,288);c.rotate(Math.sin(t*2.2)*.13);c.translate(-284,-288);
       sprite(c,cat+'-tail');c.restore();sprite(c,cat+'-body')
    }
    const goals=isGame?controller():dj?deck(t):desk(press,now,t);
    if(!change){
       for(let i=0;i<2;i++){
          const goal=goals[i],cur=hands[i];
          const a=prefs.reducedMotion||blocked()?1:1-Math.exp(-dt/(goal.down?25:58));
          cur.x+=a*(goal.x-cur.x);cur.y+=a*(goal.y-cur.y);
          limb(c,cat,i,cur.x,cur.y,211,0)
       }
       sprite(c,cat+'-chest');
       const point=pointer(),typing=!!press.length||anon||(isGame&&pad.connected);
       const x=typing?0:dj&&levels.playing?Math.sin(t*2.6)*.82:clamp((point.x-230)/520);
       const y=typing ? 1 : frame.capsLock&&!blocked() ? -1 : clamp((point.y-130)/365);
       const blink=prefs.paused||(!typing&&Math.abs(t%4.5-2.15)<.075);
       const pose=blink?'blink':typing?'down':x<-.6?'leftlook':x>.6?'rightlook':'face';
       const dip=typing?25:dj?(levels.energy||0)*21:0;
       c.save();c.translate(x*3,Math.sin(t*1.8)*2+dip);
       c.translate(231,126);c.rotate((dj?(levels.mid||0)*.23:0)+Math.sin(t*1.35)*.016);c.translate(-231,-126);
       face(c,cat,pose,x*6,y*6.5);c.restore();
       if(prefs.showKeyBubbles&&!blocked()){
          const [l,r]=goals;
          if(l.label&&r.label&&Math.abs(l.x-r.x)<50)badge(l.label+' + '+r.label,(l.x+r.x)/2,246);
          else for(const goal of goals)if(goal.label)badge(goal.label,goal.x,goal.y-91)
       }
    }
    const notice=demo?'键盘演示 · Esc 结束':prefs.paused?'暂停中':prefs.privacyMode?'隐私模式':
       isGame&&!pad.connected?'等待手柄':dj&&!levels.playing?'等待音频':capUntil>now&&!blocked()?'Caps Lock':'';
    if(notice)badge(notice,230,40);
    if(!beat||now-beat>4500){beat=now;invoke('renderer_heartbeat')}
    if(window.__pawTest)window.__pawTest.pose={press:[...press],mode:prefs.workMode,cat,blocked:frame.systemPrivacy,
       scroll:wheel>now,side:frame.buttons?.includes('MouseBack'),anon,pad:!!pad.a,audio:!!levels.playing,swapping:change}
 }
 function endDemo(){if(!demo)return;demo=false;reset();invoke('end_demo')}
 const byCode=(e)=>{
    const letters='QWERTYUIOPASDFGHJKLZXCVBNM';
    if(/^Key[A-Z]$/.test(e.code)&&letters.includes(e.code[3]))return keys['board-us'].findIndex(k=>k?.[4]===e.code[3]);
    if(/^Digit[0-9]$/.test(e.code))return keys['board-us'].findIndex(k=>k?.[4]===e.code[5]);
    return ({Space:70,Enter:54,Tab:28,Backspace:27,ArrowRight:77,ArrowLeft:74,ArrowUp:76,ArrowDown:75})[e.code]
 };
 for(const kind of ['keydown','keyup'])window.addEventListener(kind,e=>{
    if(!demo)return;
    if(e.code==='Escape'){endDemo();return}
    const index=byCode(e);if(index===undefined||index<0||e.repeat||blocked())return;
    e.preventDefault();if(kind==='keydown')localKeys.add(index);else localKeys.delete(index);
    input(frame)
 });
 cv.onpointerdown=e=>{if(e.button===0)drag=[e.screenX,e.screenY]};
 cv.onpointermove=e=>{
   hover=true;
   if(drag&&e.buttons===1&&Math.hypot(e.screenX-drag[0],e.screenY-drag[1])>4){
      drag=null;invoke('begin_drag')
   }
 };
 cv.onpointerleave=()=>{hover=false};
 cv.onpointerup=cv.onpointercancel=()=>{drag=null};
 cv.ondblclick=()=>invoke('open_settings');
 cv.oncontextmenu=e=>{e.preventDefault();invoke('show_pet_menu')};
 window.addEventListener('blur',()=>{drag=null;endDemo()});
 window.addEventListener('resize',fit);
 await Promise.all([
   listen('pet-input',e=>input(e.payload)),
   listen('gamepad-frame',e=>{if(!prefs.paused)pad=e.payload}),
   listen('dj-audio',e=>{if(!prefs.paused)levels=e.payload}),
   listen('pet-settings',e=>choose(e.payload)),
   listen('pet-dpi-changed',fit),
   listen('pet-action',({payload:a})=>{
      if(a==='hide'||a==='show'){hidden=a==='hide';reset();pad={};levels={};endDemo()}
      if(a==='keyboard-demo'){demo=true;window.focus();reset()}
   })
 ]);
 await Promise.all([prepareCat(cat),prepare([gear(),'dj','dj-lit','pad-classic',...Object.keys(images).filter(id=>id.startsWith('mouse-'))])]);
 fit();requestAnimationFrame(draw);
})().catch(e=>{console.error(e);window.__TAURI__.core.invoke('diag_note',{note:'render failed'});if(window.__pawTest)window.__pawTest.fail(e)});
