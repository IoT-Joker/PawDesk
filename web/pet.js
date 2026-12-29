'use strict';
(async()=>{
 const {core:{invoke},event:{listen}}=window.__TAURI__;
 const {prepare,prepareCat,sprite,rear,front}=PawArt;
 const {images,keys,game}=PawLayers;
 const {Desk,Pad,Mixer,handover,transfer,swapPose,mix}=PawMotion;
 const cv=document.querySelector('#pet'),c=cv.getContext('2d');
 const clamp=(v,a=-1,b=1)=>Math.max(a,Math.min(b,v));
 const initial=await invoke('get_state');
 let prefs=initial.settings,frame=initial.input,hidden=initial.hidden,pad={},levels={};
 PawCloset.set(prefs.outfits);
 let cat=prefs.breed,swap=null,last=0,beat=0,hover=false,demo=false,drag=null;
 const desk=new Desk(performance.now());
 const litter=new PawLitter();
 let scoopPointer=null,lastScoop=-Infinity;
 let skin=null,dancePose=null,danceTime=0,resumeAt=0;
 async function prepareDance(coatReady){
    skin=dancePose=null;
    if(!prefs.dancing){danceTime=0;return}
    try{
       const [next]=await Promise.all([PawDance.prepare(cat),coatReady]);
       if(prefs.dancing&&next.id===cat){skin=next;wake()}
    }catch(error){
       if(window.__pawTest)window.__pawTest.fail(error);
       invoke('diag_note',{note:'dance artwork unavailable'})
    }
 }
 let controller=new Pad(),music=new Mixer(),transition=null;
 let table=null,tablePointer=null,requested=null;
 const breaks=new PawPlay.Breaks(),toys=PawPlay.bar(selectToy);
 let toy=null,toyPointer=null,loaf=null;
 const localPoint=({x,y})=>({x:230+(x-230)/(sign()*scale()),y:405+(y-405)/scale()});
 function releaseToy(){
    const pointer=toyPointer;toyPointer=null;
    if(pointer!==null&&cv.hasPointerCapture(pointer))cv.releasePointerCapture(pointer);
    toy?.cancel();cv.style.cursor=''
 }
 function endPlay(){
    if(!toy&&!loaf)return;
    releaseToy();toy=loaf=null;toys.show(null);
    drag=null;hover=false;desk.lastAction=performance.now();reset();fit()
 }
 function selectToy(kind){
    if(!kind){endPlay();return}
    if(!Object.hasOwn(PawPlay.toys,kind))return;
    closeTable();releaseToy();endDemo();reset();rest(false);
    drag=swap=transition=loaf=dancePose=null;hover=false;
    toy=PawToys.create(kind);toy.kind=kind;toys.show(kind);
    desk.lastAction=performance.now();fit()
 }
 const tableScripts=new Map();
 function loadTableScript(file){
    if(!tableScripts.has(file))tableScripts.set(file,new Promise((resolve,reject)=>{
       const el=document.createElement('script');
       el.async=false;el.src=file+'.js';el.onload=resolve;
       el.onerror=()=>{tableScripts.delete(file);el.remove();reject(Error(file))};
       document.head.append(el)
    }));
    return tableScripts.get(file)
 }
 function cancelTablePointer(){
    table?.cancel();tablePointer=null;cv.style.cursor=''
 }
 function closeTable(){
    requested=null;
    if(!table)return;
    cancelTablePointer();table.dispose?.();table=null;hover=false;reset();desk.lastAction=performance.now();fit()
 }
 async function startTable(kind){
    endPlay();
    if(table?.kind===kind){closeTable();return}
    const token=requested={};
    try{
       // Load only the chosen game's logic and artwork.
       const group=kind==='guandan';
       const files=kind==='mines'||kind==='gomoku'?['board',kind,kind+'-art']:
          group?['cards','guandan','guandan-art']:['cards','race','table','table-art'];
       await Promise.all(files.map(loadTableScript));
       if(requested!==token)return;
       const view=kind==='mines'?PawMineView:kind==='gomoku'?PawGomokuView:group?PawGuanView:PawTableView;
       const next=view.create(c,prefs);
       next.kind=kind;
       cancelTablePointer();table?.dispose?.();endDemo();reset();rest(false);
       table=next;drag=swap=transition=dancePose=null;pad={};levels={};
       desk.lastAction=performance.now();fit()
    }catch(error){
       if(requested!==token)return;
       if(window.__pawTest)window.__pawTest.fail(error);
       invoke('diag_note',{note:'game unavailable'})
    }finally{
       if(requested===token)requested=null
    }
 }
 let nextRegions=0,first=true;
 const localKeys=new Set(),sounds=new Map();
 const clock=new PawClock.FrameClock(draw);
 let resting=false,interactiveUntil=0;
 function wake(){
    if(hidden)return;
    interactiveUntil=performance.now()+240;
    clock.request()
 }
 function rest(value){
    if(resting===value)return;
    resting=value;
    if(value){PawArt.trim(cat,gearKeys());PawBubbles.trim()}
    invoke('set_idle_memory',{resting:value}).catch(()=>{})
 }
 const blocked=()=>hidden||prefs.paused||prefs.privacyMode||frame.systemPrivacy||frame.privacy||frame.paused;
 const scale=()=>table?.kind==='race'?table.area.s*.84:prefs.scale*.84,sign=()=>prefs.mirrorMode?-1:1;
 // Leave room above the ears at the largest desktop zoom.
 const danceScale=()=>Math.min(1,(400/scale()-75)/315);
 const dx=()=>table?.area.dx||0,dy=()=>table?.area.dy||0;
 const px=x=>230+dx()+sign()*(x-230)*scale(),py=y=>405+dy()+(y-405)*scale();
 function board(){
    const lang=prefs.keyboardLayout==='auto'?frame.inputLayout:prefs.keyboardLayout;
    let id='board-'+lang+(prefs.showNumpad?'-pad':'');
    if(!keys[id])id='board-us'+(prefs.showNumpad?'-pad':'');
    let name=id+(prefs.showKeyLabels?(prefs.mirrorMode?'-mirror':''):'-plain');
    if(!images[name])name='board-gb'+(prefs.showNumpad?'-pad':'')+'-plain';
    return {name,caps:keys[id],lang:keys['board-'+lang]?lang:'us'}
 }
 const gear=()=>prefs.workMode==='desk'?board().name:prefs.workMode==='dj'?'dj':'pad-'+prefs.gamepadStyle;
 const mouseKeys=Object.keys(images).filter(id=>id.startsWith('mouse-'));
 const gearKeys=()=>prefs.workMode==='desk'?[gear(),...mouseKeys]:prefs.workMode==='dj'?['dj','dj-lit']:[gear()];
 const bubble=document.getElementById('upgrade'),[yes,no]=bubble.querySelectorAll('button');
 let update=null,answering=false,updateEvents=0;
 function placeBubble(){
    if(bubble.hidden)return [];
    const group=table?.kind==='guandan'?table.area:null;
    const cx=table?.area.cx??(group?group.x+group.width/2:px(231));
    const top=table?.area.petTop??(group?group.y+(272-232*group.pet)*group.s:py(65)-(dancePose?38:0));
    const side=top<bubble.offsetHeight+18;
    bubble.classList.toggle('side',side);
    const x=side?cx+Math.min(98,80*(group?group.pet*group.s:scale())+12):cx-93;
    bubble.style.left=clamp(x,7,innerWidth-193)+'px';
    bubble.style.top=Math.max(7,side?top:top-bubble.offsetHeight-11)+'px';
    const {x:left,y,width,height}=bubble.getBoundingClientRect();
    return [{kind:'update',x:left,y,width,height}]
 }
 function showUpdate(status){
    update=status;
    bubble.hidden=status?.state!=='ready'||!!status.dismissed||!status.version;
    if(!bubble.hidden){
       bubble.querySelector('span').textContent='立即更新到 v'+status.version+' 吗？';
       bubble.querySelector('small').textContent=prefs.autoUpdate&&!status.manualOnly?'选否后，空闲 5 分钟仍会更新':'选否可稍后在设置中更新'
    }
    regions()
 }
 async function answer(install){
    if(answering||bubble.hidden)return;
    answering=true;
    const version=update.version;
    try{
       await invoke(install?'restart_for_update':'dismiss_update',{version});
       if(update?.version===version){bubble.hidden=true;regions()}
    }catch{
       bubble.querySelector('small').textContent='操作失败，请在设置中重试'
    }finally{answering=false}
 }
 yes.onclick=()=>answer(true);no.onclick=()=>answer(false);
 bubble.oncontextmenu=e=>e.preventDefault();
 function syncLitter({count=litter.count,seeds=litter.seeds,golden=litter.golden,spot}={}){
    const visible=prefs.litterEnabled&&!table&&!toy&&!hidden;
    if(!visible&&litter.visible)cancelScoop();
    litter.sync(count,visible,prefs.scale*.84,seeds,spot,golden)
 }
 function regions(){
    syncLitter();
    if(table?.area.regions){
       invoke('set_hit_regions',{regions:[...table.area.regions,...placeBubble()]});return
    }
    const s=scale();
    const area=(kind,x,y,w,h)=>({kind,x:px(sign()<0?x+w:x),y:py(y),width:s*w,height:s*h});
    if(toy){
       const o=toy.offset,h=toy.pose.head;
       const list=toy.regions().map(r=>area('toy',r.x,r.y,r.width,r.height));
       const top=72+o.y+h.y;
       const height=toy.kind==='box'?Math.min(122,265-top):122;
       if(height>0)list.push(area('ellipse',169+o.x+h.x,top,124,height));
       if(toy.kind!=='box'){
          list.push(area('ellipse',159+o.x,165+o.y,143,177),area('ellipse',279+o.x,250+o.y,99,44));
          for(const p of toy.pose.paws)list.push(area('ellipse',o.x+p.x-18,o.y+p.y-18,36,36))
       }
       list.push(toys.bounds(px(230),py(412),prefs.scale),...placeBubble());
       invoke('set_hit_regions',{regions:list});return
    }
    const {x,y}=desk.p.mouse,{x:dx,y:dy}=(dancePose||desk.p).head;
    const body=(kind,x,y,w,h)=>{
       if(!dancePose)return area(kind,x,y,w,h);
       const size=danceScale(),a=size*(1+.024*dancePose.bounce),b=size*(1-.042*dancePose.bounce);
       return area(kind,231+(x-231)*a,330+(y-330)*b-dancePose.jump*size,w*a,h*b)
    };
    const list=[body('ellipse',169+dx,72+dy,124,122),body('control',186+dx,101+dy,89,140),
       body('ellipse',159,165,143,177),body('control',181,218,101,100),
       body('ellipse',279,250,99,44)];
    if(table){
       const {x,y,width,height}=table.area;
       list.push(area('ellipse',145,219,172,93),{kind:'table',x,y,width,height})
    }else list.push(area('control',...images[gear()].rect));
    if(dancePose)for(const h of dancePose.paws)list.push(body('ellipse',h.x-18,h.y-18,36,36));
    if(!table&&prefs.workMode==='desk')list.push(area('ellipse',x-21,y-15,42,42));
    if(swap)list.push(area('control',19,90,425,235));
    invoke('set_hit_regions',{regions:[...list,...litter.piles,...placeBubble()]})
 }
 let stageScale=1,adjusting=false;
 async function resizeStage(){
    if(adjusting)return;
    adjusting=true;
    try{
       for(;;){
          const desired=table?Math.max(1,prefs.scale):1;
          if(desired===stageScale)break;
          await invoke('set_table_scale',{scale:desired});
          stageScale=desired
       }
    }catch(e){window.__pawTest?.fail(e)}
    finally{adjusting=false}
 }
 function fit(){
    resizeStage();
    const d=window.devicePixelRatio||1;
    cv.width=Math.round(innerWidth*d);cv.height=Math.round(innerHeight*d);
    table?.resize(prefs);
    document.body.style.background=!table&&!toy&&prefs.streamBackground==='green'?'#00ff00':'transparent';
    regions();wake()
 }
 function click(type){
    if(!prefs[type+'Sound']||hidden||prefs.paused||prefs.privacyMode||window.__pawTest)return;
    if(type!=='handover'&&blocked())return;
    const tone=type==='handover'?'handover':prefs[type+'Tone'];
    if(!sounds.has(tone))sounds.set(tone,new Audio('sound/'+tone+'.wav'));
    const a=sounds.get(tone);a.volume=(prefs[type+'Volume']??45)/100;a.currentTime=0;a.play().catch(()=>{})
 }
 function reset(){
    desk.reset();controller.bubbles.length=0;localKeys.clear();
    for(const sound of sounds.values())sound.pause();
    frame={...frame,capLights:[],typingActive:false,buttons:[],pulses:[]}
 }
 function input(data){
    const prior=frame;
    frame=data;
    if(hidden)return;
    if(toy){
       if(data.cursor?.x!==prior.cursor?.x||data.cursor?.y!==prior.cursor?.y)wake();
       return
    }
    if(loaf){
       const activity=data.buttons?.length||data.pulses?.length||
         Math.hypot(data.cursor?.x-prior.cursor?.x,data.cursor?.y-prior.cursor?.y)>2;
       if(data.typingActive||data.capLights?.length||activity)loaf.interrupt()
    }
    if(table||hidden||prefs.workMode!=='desk')return;
    const next=demo?[...localKeys]:prefs.followKeycaps?data.capLights||[]:[];
    if(window.__pawTest&&resting&&next.length)window.__pawTest.wakeAt=performance.now();
    if(demo||data.pulses?.length||next.length||desk.down.size||data.buttons?.length||desk.buttons.length||
       data.cursor?.x!==prior.cursor?.x||data.cursor?.y!==prior.cursor?.y||
       ['typingActive','capsLock','systemPrivacy','inputLayout','privacy','paused'].some(key=>data[key]!==prior[key]))wake();
    if((data.typingActive&&!desk.anon)||next.some(key=>!desk.down.has(key)))click('keyboard');
    if(data.pulses?.some(p=>p.code.startsWith('Mouse')))click('mouse');
    if(prefs.dancing&&!blocked()&&data.pulses?.length)resumeAt=performance.now()+350;
    desk.feed({...data,capLights:next,typingActive:data.typingActive&&!demo},prefs,board(),performance.now());
 }
 function choose(p){
    const switchMode=prefs.workMode!==p.workMode;
    PawCloset.set(p.outfits);
    if(switchMode||prefs.dancing!==p.dancing||prefs.paused!==p.paused||cat!==p.breed||
       (loaf&&prefs.loafing!==p.loafing))endPlay();
    else if(toy&&(prefs.scale!==p.scale||prefs.mirrorMode!==p.mirrorMode))releaseToy();
    if(switchMode||prefs.dancing!==p.dancing)closeTable();
    const changeDance=prefs.dancing!==p.dancing||p.breed!==cat;
    if(['paused','privacyMode','followKeycaps','workMode','showNumpad','keyboardLayout','showKeyBubbles'].some(k=>prefs[k]!==p[k])){
       reset();pad={};levels={};if(demo)endDemo()
    }
    const animate=!table&&!hidden&&!p.paused&&!p.reducedMotion;
    if(switchMode){
       transition=animate?{from:prefs.workMode,to:p.workMode,start:performance.now()}:null;
       swap=null;controller=new Pad();music=new Mixer()
    }
    if(!animate)transition=null;
    if(!animate||!p.handoverAnimation)swap=null;
    if(!p.handoverSound||!swap||cat!==p.breed)sounds.get('handover')?.pause();
    for(const key of ['keyboard','mouse'])if(!p[key+'Sound'])sounds.get(prefs[key+'Tone'])?.pause();
    const changedUpdate=prefs.autoUpdate!==p.autoUpdate;
    prefs=p;
    if(changedUpdate&&update)showUpdate(update);
    let coatReady;
    if(cat!==p.breed){
       const old=cat;cat=p.breed;
       transition=null;
       const film=animate&&p.handoverAnimation?handover(old,cat):null;
       swap=film;
       coatReady=prepareCat(cat);
       Promise.all([coatReady,film?.ready]).then(()=>{
         if(film&&swap===film)film.start=performance.now();
         wake()
       }).catch(error=>{
         if(swap===film)swap=null;
         if(window.__pawTest)window.__pawTest.fail(error);
         invoke('diag_note',{note:'coat or handover artwork unavailable'})
       })
    }
    if(changeDance)prepareDance(coatReady);
    prepare(gearKeys()).then(wake);fit()
 }
 function dot(x,y,r,col){
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=col;c.fill()
 }
 function shadow(x,y,w,h,alpha){
    c.save();c.translate(x,y);c.scale(w,h);
    const fill=c.createRadialGradient(0,0,0,0,0,1);
    fill.addColorStop(0,'rgba(25,23,27,'+alpha+')');fill.addColorStop(1,'#19171b00');
    dot(0,0,1,fill);c.restore()
 }
 function label(str,x,y){
    c.save();c.translate(x,y);c.scale(sign(),1);
    c.font='600 14px "Segoe UI","Microsoft YaHei UI",sans-serif';c.textAlign='center';c.textBaseline='middle';
    const w=Math.max(28,c.measureText(str).width+18);
    for(const [fill,offset] of [['#595459',3],['#fffdf6',0]]){
       c.fillStyle=fill;c.beginPath();c.roundRect(-w/2,offset,w,25,8);c.fill()
    }
    c.strokeStyle='#b0aaab';c.lineWidth=1.5;c.stroke();c.fillStyle='#302d32';c.fillText(str,0,12);c.restore()
 }
 function bubbles(items,now){
    if(!prefs.showKeyBubbles||blocked()){items.length=0;return}
    PawBubbles.draw(c,items,now,cat,scale(),prefs.mirrorMode,prefs.reducedMotion,innerWidth)
 }
 function keyboard(now){
    const data=board(),m=desk.p.mouse;
    sprite(c,data.name);
    const mouseKey=now<desk.scroll?'MouseMiddle':desk.buttons[0]||'idle';
    c.save();c.translate(m.x-96,m.y-344);
    if(!sprite(c,'mouse-'+mouseKey))sprite(c,'mouse-idle');c.restore();
    for(const slot of new Set([...desk.taps.keys(),...desk.down.keys()])){
       const cap=data.caps[slot];if(!cap)continue;
       const [x,y,w,h]=cap;
       c.fillStyle='#ff764bce';c.beginPath();c.roundRect(x-w*.49,y-h*.48,w*.98,h+1,1.8);c.fill();
       c.lineWidth=.9;c.strokeStyle='#fff1b7';c.stroke()
    }
    return data
 }
 function gamepad(){
    const style=prefs.gamepadStyle;
    c.save();c.translate(231,382);c.rotate(controller.swivel*.012);c.translate(-231,-382);
    sprite(c,'pad-'+style);
    for(const key of controller.buttons){
       const action={a:'btnA',b:'btnB',x:'btnX',y:'btnY',up:'dpadUp',down:'dpadDown',left:'dpadLeft',right:'dpadRight',ls:'lStick',rs:'rStick'}[key]||key;
       const pos=game[style][action];if(pos){
          dot(pos.x,pos.y,10,'#ffad5cc9');c.strokeStyle='#fff5bd';c.lineWidth=1.8;c.stroke()
       }
    }
    for(const side of ['r','l']){
       const x=pad[side+'x']||0,y=pad[side+'y']||0;
       if(!x&&!y)continue;
       const p=game[style][side+'Stick'];
       c.beginPath();c.ellipse(p.x-8*x,p.y-8*y,16,10,0,0,Math.PI*2);c.strokeStyle='#72c5e6';c.lineWidth=2;c.stroke()
    }
    c.restore()
 }
 function deck(){
    sprite(c,'dj');
    if(!levels.playing)return;
    c.save();c.globalAlpha*=clamp(music.energy+.4*music.pulse,0,1);sprite(c,'dj-lit');
    c.restore();
    for(const [i,x] of [120,340].entries()){
       const a=music.spin*(i?-.92:1);
       dot(x+40*Math.cos(a),386+21*Math.sin(a),3,'#fff7bd');
       c.fillStyle=i?'#fee191':'#60fabb';
       c.fillRect(219+14*i,376,9,-31*clamp(levels[i?'vuRight':'vuLeft']||music.energy,0,1))
    }
    c.fillStyle='#231f3f';c.fillRect(201,400,60,20);
    c.fillStyle='#a298e5';c.fillRect(205,409,52,2);
    c.fillStyle='#ffb379';c.fillRect(225+18*music.fader,402,12,16);
    for(const k of music.pads){
       const x=231+178*((k>7 ? .394 :-.716)+(k%4)*.104);
       c.fillStyle=k>7?'#ffb67a':'#bedeff';c.fillRect(x-8,336+(k%8<4?0:10),16,7)
    }
 }
 function prop(mode,now,transform){
    c.save();
    if(transform){
       const [x,y,a,alpha=1]=transform;
       const u=mode==='desk'?256:231,v=mode==='desk'?368:mode==='dj'?380:382;
       c.translate(u+x,v+y);c.rotate(a);c.translate(-u,-v);c.globalAlpha*=alpha
    }
    if(mode==='game')gamepad();else if(mode==='dj')deck();else keyboard(now);
    c.restore()
 }
 function switchGear(now,s){
    const from=transition.from;
    c.save();c.beginPath();
    const min=Math.max(-52,230-226/scale()),max=Math.min(518,230+328/scale());
    c.rect(min,-480,max-min,1440);c.clip();
    if(s.old)prop(from,now,s.old);
    if(s.next)prop(transition.to,now,s.next);
    const a=s.particles;
    for(let i=0;i<a.length;i+=4){
       c.save();c.translate(a[i],a[i+1]);c.rotate(a[i+2]);c.globalAlpha*=a[i+3];
       c.fillStyle=from==='desk'?(i===4?'#f4b545':'#f4ede0'):['#c892ff','#8cd4ff','#f7c2d0'][i/4];
       c.strokeStyle='#554849';c.lineWidth=1.4;
       c.beginPath();c.roundRect(-7,-5,14,10,3);c.fill();c.stroke();c.restore()
    }
    c.restore()
 }
 function exchange(now,p){
    if(!swap)return {p,id:cat};
    if(swap.start===null)return {p,id:swap.from};
    const elapsed=now-swap.start,action=swapPose(elapsed,prefs.scale);
    if(window.__pawTest&&window.__pawTest.firstSwapMs===undefined)window.__pawTest.firstSwapMs=elapsed;
    if(!action){swap=null;regions();return {p,id:cat}}
    if(!swap.cued&&elapsed>=2420){swap.cued=true;if(elapsed<5420)click('handover')}
    const {resident:a,visitor:b,left,right}=action;
    c.save();c.beginPath();c.rect(left,-480,right-left,1440);c.clip();
    if(a)shadow(a[0],a[1],75,6,.23);shadow(b[0],b[1],75,6,.23);
    if(elapsed>1550&&a)swap.draw(c,'resident',elapsed,a[0],a[1]);
    if(elapsed<9500)swap.draw(c,'visitor',elapsed,b[0],b[1]);
    c.restore();
    if(elapsed>1550&&elapsed<9500)return null;
    const [, ,look,w]=a||b;
    if(w>=1)return {p,id:a?swap.from:cat};
    const stand=PawMotion.base();
    stand.yaw=mix(look,p.yaw,w);stand.pitch=p.pitch*w;
    stand.gaze.x=mix(look*9,p.gaze.x,w);stand.gaze.y=p.gaze.y*w;
    for(const k of ['turn','breath','tail','tip','closed','ready','grip'])stand[k]=p[k]*w;
    for(const axis of ['x','y']){
       for(const k of ['body','head'])stand[k][axis]=p[k][axis]*w;
       stand.paws.forEach((h,i)=>h[axis]=mix(h[axis],p.paws[i][axis],w))
    }
    return {p:stand,id:a?swap.from:cat}
 }
 function overlay(p,now){
    if(swap||transition)return;
    if(demo)label('键盘演示 · Esc 结束',230,26);
    if(prefs.workMode==='desk'){
      if(p.caps&&!blocked()){
         const head=dancePose?.head||p.head;
         c.save();c.translate(231+head.x,Math.max(50+head.y-(dancePose?.jump||0),423-405/scale()));
         c.globalAlpha*=p.caps;c.fillStyle='#edaf40';c.shadowColor='#ffc35c';c.shadowBlur=5;
         c.beginPath();c.moveTo(0,-13);
         for(const [x,y] of [[14,2],[6,2],[6,13],[-6,13],[-6,2],[-14,2]])c.lineTo(x,y);
         c.closePath();c.fill();c.restore()
      }
      if(p.sleep&&!dancePose)for(const i of [0,1]){
         const t=prefs.reducedMotion?0:p.time;
         c.save();c.translate(283+12*i,134-16*i+Math.sin(t+i)*3);c.scale(sign(),1);
         c.fillStyle=prefs.streamBackground==='green'?'#e0b56b':'#6d9475';
         c.globalAlpha*=.5+.2*Math.sin(t*1.5);c.font='600 '+(15-i*5)+'px Georgia';c.fillText('z',0,0);c.restore()
      }
      bubbles(desk.bubbles,now)
    }else if(prefs.workMode==='game')bubbles(controller.bubbles,now);
    else if(!prefs.reducedMotion)for(const {n,t} of music.notes){
       c.save();c.translate(235+(n%2?1:-1)*(93+24*t),287-t*132);
       c.rotate(.25*Math.sin(t*6));c.scale(sign(),1);c.globalAlpha*=clamp(1.2-t,0,1);
       c.fillStyle=['#9b82ff','#f08ec0','#78c8ff','#ffbe6b','#6df0c2'][n%5];
       c.font='bold 24px "Segoe UI Symbol"';c.fillText(['♪','♫','✦'][n%3],0,0);c.restore()
    }
 }
 function draw(now){
    if(hidden)return;
    const mode=prefs.workMode,fast=!!(now<interactiveUntil||desk.p.active||desk.down.size||desk.bubbles.length||desk.anon||
      desk.mouseUntil>now||desk.taps.size||swap||transition||levels.playing||pad.connected||demo);
    if(!first&&now-last<13)return 0;
    // Don't apply a long sleep interval to a key that just arrived.
    const dt=first?1/60:Math.min(now<interactiveUntil ? .035 : .15,(now-last)/1000);
    first=false;last=now;
    const dancing=!toy&&!loaf&&!table&&skin&&prefs.dancing&&!prefs.paused&&!swap&&!transition&&!demo;
    if(dancing||table||toy)desk.lastAction=now;
    let p=desk.tick(now,dt,prefs,board());
    if(!toy&&!loaf&&!table&&!requested&&!swap&&!transition&&!demo&&!drag&&!hover&&mode==='desk'&&
       prefs.loafing&&!prefs.dancing&&!prefs.reducedMotion&&!blocked()&&breaks.due(now,desk.lastAction)){
       loaf=PawLoaf.create(breaks.pick(now));
    }
    if(loaf){
       loaf.step(dt,p);
       if(loaf.done)loaf=null
    }
    if(toy){
       const pt=!frame.systemPrivacy&&frame.cursor&&frame.cursor.x!==-10000?localPoint(frame.cursor):null;
       toy.step(dt,p,pt,prefs.reducedMotion)
    }
    if(!table&&!toy&&!loaf&&mode!=='desk'){
       const idle=p;
       p=mode==='game'?controller.update(pad,prefs.gamepadStyle,dt,now,prefs.reducedMotion):music.update(levels,dt,prefs.reducedMotion);
       for(const key of ['time','tail','tip','breath','closed','ears'])p[key]=idle[key]
    }
    const effect=transition&&transfer(transition.from,transition.to,Math.max(0,now-transition.start));
    if(effect)p=effect.p;else transition=null;
    // Real keystrokes and clicks take priority. Movement alone leaves the dance playing.
    if(dancing&&mode==='desk'&&(desk.down.size||desk.taps.size||desk.anon||desk.buttons.length||desk.scroll>now))
       resumeAt=now+260;
    const wasDancing=!!dancePose;
    dancePose=null;
    if(dancing&&(mode!=='desk'||now>=resumeAt)){
       dancePose=PawDance.pose(danceTime,prefs.reducedMotion);
       danceTime=(danceTime+dt)%PawDance.duration
    }
    const d=cv.width/innerWidth;
    c.resetTransform();c.clearRect(0,0,cv.width,cv.height);
    c.setTransform(d,0,0,d,0,0);
    litter.draw(c,now,prefs.reducedMotion);
    c.translate(230+dx(),405+dy());c.scale(sign()*scale(),scale());c.translate(-230,-405);
    c.globalAlpha=!toy&&!table&&prefs.hoverFade&&hover&&!drag?prefs.hoverOpacity/100:1;
    if(!table&&!toy&&!swap)shadow(229,330,75-(dancePose?.jump||0)*.6,6,.23);
    if(!table&&!toy&&mode==='desk'&&!effect){
       shadow(257,382,140,7,.1);shadow(desk.p.mouse.x-4,desk.p.mouse.y+20,19,4.3,.2)
    }
    if(toy){
       toy.draw(c,cat)
    }else if(loaf){
       loaf.draw(c,cat,()=>keyboard(now))
    }else if(table){
       table.draw(cat,p,now,d)
    }else if(dancePose){
       const size=danceScale();
       c.save();c.translate(231,330);c.scale(size,size);c.translate(-231,-330);
       PawDance.draw(c,skin,dancePose);c.restore();
       prop(mode,now)
    }else{
       const seated=exchange(now,p);
       if(seated)rear(c,seated.id,seated.p);
       if(effect)switchGear(now,effect);else prop(mode,now);
       if(seated)front(c,seated.id,seated.p)
    }
    if(!table&&!toy&&(!loaf||mode==='desk'))overlay(p,now);
    if(wasDancing!==!!dancePose||now>nextRegions&&(toy||dancePose||p.active||swap||effect||p.grip>.01||Math.abs(p.head.y)>1)){
       nextRegions=now+(toy?30:110);regions()
    }
    if(!beat||now-beat>4500){beat=now;invoke('renderer_heartbeat')}
    const delay=table?table.model.delay():toy||loaf?(prefs.reducedMotion?42:0):PawClock.interval(desk,now,fast||!!dancePose||!!litter.fx,prefs.reducedMotion);
    rest(delay>0&&desk.p.sleep&&now-desk.lastAction>26200);
    const test=window.__pawTest;
    if(test){
       test.table=table;test.toy=toy;test.breaks=breaks;test.litter=litter;
       test.paints=(test.paints||0)+1;
       if(test.wakeAt!==undefined&&test.wakeMs===undefined&&desk.down.size)test.wakeMs=performance.now()-test.wakeAt;
       test.pose={resting,delay,press:[...desk.down.keys()],mode,cat,blocked:frame.systemPrivacy,
       toy:toy?.kind,ball:toy?.ball&&{x:toy.ball.x,y:toy.ball.y},zoom:prefs.scale,
       loaf:loaf?.kind,outfit:prefs.outfits?.[cat],
       dancing:!!dancePose,jump:dancePose?.jump||0,paused:prefs.paused,reduced:prefs.reducedMotion,
       scroll:desk.scroll>now,side:desk.buttons.includes('MouseBack'),anon:desk.anon,pad:!!pad.a,audio:!!levels.playing,
       swapping:!!swap,swapTime:swap?.start?now-swap.start:0,moving:!!effect,switchTime:transition?now-transition.start:0}
    }
    return delay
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
 function cancelScoop(){
   if(scoopPointer!==null||litter.hover>=0)cv.style.cursor='';
   scoopPointer=null;litter.cancel()
 }
 cv.onpointerdown=e=>{
   if(e.button!==0||tablePointer!==null||toyPointer!==null||scoopPointer!==null)return;
   if(litter.down(e.clientX,e.clientY)){
      e.preventDefault();scoopPointer=e.pointerId;drag=null;
      if(e.isTrusted)cv.setPointerCapture(e.pointerId);
      wake();return
   }
   if(toy){
      const p=localPoint(e);
      if(toy.down(p.x,p.y)){
         e.preventDefault();toyPointer=e.pointerId;drag=null;
         if(e.isTrusted)cv.setPointerCapture(e.pointerId);
         wake();return
      }
   }
   if(table?.down(e.clientX,e.clientY)){
      e.preventDefault();tablePointer=e.pointerId;
      if(e.isTrusted)cv.setPointerCapture(e.pointerId);
      wake();return
   }
   drag=[e.screenX,e.screenY]
 };
 cv.onpointermove=e=>{
   if(!drag&&litter.piles.length){
      const over=litter.hit(e.clientX,e.clientY);
      if(litter.hover!==over){
         litter.hover=over;cv.style.cursor=over>=0?'pointer':'';wake()
      }
      if(over>=0||scoopPointer!==null){hover=false;return}
   }
   if(toy&&!drag&&(toyPointer===null||toyPointer===e.pointerId)){
      const p=localPoint(e);
      cv.style.cursor=toy.move(p.x,p.y)?(toyPointer===null?'grab':'grabbing'):'';
      wake();return
   }
   if(table&&!drag&&(tablePointer===null||tablePointer===e.pointerId)){
      const over=table.move(e.clientX,e.clientY);cv.style.cursor=over?'pointer':'';wake();return
   }
   if(!hover&&prefs.hoverFade)wake();
   hover=true;
   if(drag&&e.buttons===1&&Math.hypot(e.screenX-drag[0],e.screenY-drag[1])>4){
      drag=null;invoke('begin_drag')
   }
 };
 cv.onpointerleave=()=>{
   hover=false;
   if(litter.hover>=0){litter.hover=-1;cv.style.cursor='';wake()}
   if(table&&tablePointer===null)cancelTablePointer();if(table||prefs.hoverFade)wake()
 };
 cv.onpointerup=e=>{
   drag=null;
   if(scoopPointer===e.pointerId){
      const spot=litter.up(e.clientX,e.clientY);
      lastScoop=performance.now();scoopPointer=null;cv.style.cursor='';wake();
      if(spot>=0)invoke('litter_action',{spot}).catch(error=>{
         if(window.__pawTest)window.__pawTest.fail(error);
         invoke('diag_note',{note:'litter save failed'})
      });
      return
   }
   if(toy&&toyPointer===e.pointerId){
      const p=localPoint(e);toyPointer=null;toy.up(p.x,p.y);cv.style.cursor='';wake();return
   }
   if(table&&tablePointer===e.pointerId){
      tablePointer=null;
      if(table.up(e.clientX,e.clientY)==='close')closeTable();
      wake()
   }
 };
 cv.onpointercancel=cv.onlostpointercapture=()=>{drag=null;cancelScoop();cancelTablePointer();if(toyPointer!==null)releaseToy()};
 cv.ondblclick=()=>{if(!table&&!toy&&performance.now()-lastScoop>600)invoke('open_settings')};
 cv.oncontextmenu=e=>{
   e.preventDefault();
   if(table?.context?.(e.clientX,e.clientY)){wake();return}
   invoke('show_pet_menu')
 };
 window.addEventListener('blur',()=>{drag=null;cancelScoop();cancelTablePointer();releaseToy();endDemo()});
 window.addEventListener('resize',fit);
 await Promise.all([
   listen('litter-count',({payload})=>{
      syncLitter(payload);regions();wake()
   }),
   listen('update-status',e=>{updateEvents++;showUpdate(e.payload)}),
   listen('pet-input',e=>input(e.payload)),
   listen('gamepad-frame',e=>{if(!table&&!prefs.paused){pad=e.payload;wake()}}),
   listen('dj-audio',e=>{if(!table&&!prefs.paused){levels=e.payload;if(levels.playing)wake();if(levels.beat&&levels.playing)music.beat(levels)}}),
   listen('pet-settings',e=>choose(e.payload)),
   listen('quick-scale',({payload:s})=>{
      if(!(s>=.4&&s<=1.4)||prefs.scale===s)return;
      prefs={...prefs,scale:s};resizeStage();table?.resize(prefs);regions();wake()
   }),
   listen('pet-dpi-changed',()=>{if(table&&prefs.scale>1)stageScale=0;fit()}),
   listen('pet-action',({payload:a})=>{
      if(Object.hasOwn(PawPlay.toys,a)){if(toy?.kind===a)endPlay();else selectToy(a);return}
      if(a==='race'||a==='guandan'||a==='mines'||a==='gomoku'){startTable(a);return}
      if(a==='end-table'||a==='keyboard-demo'){endPlay();closeTable()}
      if(a==='hide'||a==='show'){
         releaseToy();loaf=null;
         hidden=a==='hide';swap=null;transition=null;reset();pad={};levels={};endDemo();
         cancelTablePointer();table?.resize(prefs);regions();
         rest(hidden);
         if(hidden)clock.stop();else{first=true;clock.start();wake()}
      }
      if(a==='keyboard-demo'){demo=true;window.focus();reset();wake()}
   })
 ]);
 invoke('update_status').then(({update})=>{if(!updateEvents&&update)showUpdate(update)});
 await Promise.all([prepareCat(cat),prepare(gearKeys()),prepareDance()]);
 await invoke('litter_action',{spot:null});
 fit();if(!hidden)clock.start();else rest(true);
})().catch(e=>{console.error(e);window.__TAURI__.core.invoke('diag_note',{note:'render failed'});if(window.__pawTest)window.__pawTest.fail(e)});
