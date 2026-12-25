// This script is injected exclusively for isolated desktop self tests.
(()=>{
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const until=async f=>{for(let n=0;n<180;n++){if(f())return;await wait(42)}throw Error("Timeout "+f+" "+JSON.stringify(test.pose))};
 const report=(phase,details,png=null)=>window.__TAURI__.core.invoke('probe_report',{phase,details,png});
 const fail=e=>report('error',{message:String(e?.stack||e).slice(0,650)}).catch(()=>{});
 const test=window.__pawTest={fail};
 addEventListener('error',e=>fail(e.error||e.message));
 addEventListener('unhandledrejection',e=>fail(e.reason));
 addEventListener('DOMContentLoaded',()=>{(async()=>{
   if(location.pathname.endsWith("quick.html")){
     const q=s=>document.querySelector(s);
     await until(()=>document.body.dataset.ready==='true');
     const content=document.querySelector('main');
     for(const tab of ['swap','more']){
        q('[data-open="'+tab+'"]').click();
        if(content.scrollWidth>content.clientWidth+1)throw Error('Popup overflow '+tab);
        if(tab==='swap'&&document.querySelectorAll('button[data-cat]').length!==15)throw Error('Popup coats');
        q('[data-open="home"]').click()
     }
     const dance=q('[data-action="dance"]');
     if(!dance||content.scrollHeight>content.clientHeight+1)
        throw Error('Popup dance toggle or layout');
     const checked=dance.getAttribute('aria-checked');
     const race=dance.nextElementSibling;
     if(race?.dataset.action!=='race'||race.textContent.trim()!=='跑得快')throw Error('Race menu label or order');
     if(window.__checkRace){
       await report('race',{placed:true,label:race.textContent.trim()});race.click();return
     }
     await report(checked==='true'?'checked':'panel',{coats:15,menu:true,checked});
     dance.click();return
   }
   if(location.pathname.endsWith("settings.html")){
     const q=s=>document.querySelector(s);
     await until(()=>document.body.dataset.pageReady);
     const count=document.querySelectorAll('[data-pick]').length;
     if(count!==15)throw Error('Missing coats');
     if(!q('#dancing')||q('#dancing').getAttribute('aria-pressed')!=='true')throw Error('Missing dance state');
     q('#nav-general').click();
     for(const value of ['false','true']){
       q('#dancing').click();
       await until(()=>q('#dancing').getAttribute('aria-pressed')===value);
     }
     for(const target of ['general','input','desktop','timer','update','cats']){
        q('#nav-'+target).click();await wait(65);
        if(q('#'+target).hidden || q('#pages').scrollWidth>q('#pages').clientWidth+1)throw Error('Page overflow '+target)
     }
     const key=q('#followKeycaps');key.click();await until(()=>key.getAttribute('aria-checked')==='false');key.click();
     await until(()=>key.getAttribute('aria-checked')==='true');
     q('[data-star="wangcai"]').click();
     await until(()=>q('[data-star="wangcai"]').getAttribute('aria-pressed')==='true');
     q('[data-pick="wangcai"]').click();
     await until(()=>q('[data-pick="wangcai"]').getAttribute('aria-pressed')==='true');
     if(!q('[data-check]')||q('#autoUpdate').getAttribute('aria-checked')!=='false')throw Error('Expected isolated update control');
     await report('panel',{count,pages:6,toggle:true,starred:true,selected:'wangcai',checkButton:true});
     return
   }
   const canvas=document.querySelector('#pet');
   const shot=async(name,condition,delay=235)=>{
       await until(()=>test.pose&&condition(test.pose));await wait(delay);
       const alpha=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
       let visible=0;for(let n=3;n<alpha.length;n+=4)if(alpha[n]>20)visible++;
       if(visible<1000||visible>canvas.width*canvas.height*.85)throw Error('Unexpected canvas coverage');
       await report(name,{visible,firstSwapMs:test.firstSwapMs,sleepFps:test.sleepFps,wakeMs:test.wakeMs,...test.pose},canvas.toDataURL().split(',')[1])
   };
   await shot('idle',p=>p.mode==='desk');
   await wait(25500);
   await until(()=>test.pose.resting);
   const at=performance.now(),frames=test.paints;
   await wait(2100);
   test.sleepFps=(test.paints-frames)*1000/(performance.now()-at);
   if(test.sleepFps<2||test.sleepFps>11)throw Error('Sleep pacing '+test.sleepFps);
   await shot('sleep',p=>p.resting&&p.delay>0,0);
   await shot('a',p=>p.press.join()==='43'&&!p.resting&&p.delay===0);
   if(!Number.isFinite(test.wakeMs))throw Error('Missing wake measurement');
   await shot('l',p=>p.press.join()==='51');
   await shot('pair',p=>p.press.join()==='43,51');
   await shot('protected',p=>p.blocked&&!p.press.length);
   await shot('mouse',p=>p.side&&p.scroll,145);
   await shot('anonymous',p=>p.anon);
   await shot('dance',p=>p.dancing&&p.cat==='black'&&!p.resting&&p.delay===0,25);
   await shot('dance-key',p=>!p.dancing&&p.press.join()==='43');
   await shot('dance-mouse',p=>!p.dancing&&p.side&&p.scroll,50);
   await shot('dance-resume',p=>p.dancing&&!p.press.length,30);
   await shot('dance-pause',p=>p.paused&&!p.dancing);
   await shot('dance-hop',p=>p.dancing&&p.jump>22,0);
   await shot('arrive',p=>!p.dancing&&p.swapTime>1050,0);
   await shot('swap',p=>p.swapTime>3150,0);
   await shot('turn',p=>p.swapTime>5740,0);
   await shot('exit',p=>p.swapTime>6420,0);
   await shot('sit',p=>p.swapTime>8970,0);
   await shot('seated',p=>!p.swapping&&p.dancing&&p.cat==='wangcai',40);
   for(const {id} of PawArt.cats)await shot('dance-'+id,p=>p.dancing&&p.cat===id,100);
   await shot('stopped',p=>!p.dancing&&!p.paused&&!p.swapping&&p.cat===PawArt.cats.at(-1).id);
   await shot('swipe',p=>p.mode==='game'&&p.switchTime>375,0);
   await shot('carry',p=>p.mode==='game'&&p.switchTime>1310,0);
   await shot('game',p=>p.mode==='game'&&p.pad&&!p.moving);
   await shot('dj',p=>p.mode==='dj'&&p.audio&&!p.moving);
   await shot('dance-dj',p=>p.dancing&&p.mode==='dj');
   await shot('dance-game',p=>p.dancing&&p.mode==='game'&&!p.moving);
   await shot('dance-reduced',p=>p.dancing&&p.reduced&&p.jump===0);
   await until(()=>test.table);
   const {area,targets,model}=test.table;
   const frame=canvas.getBoundingClientRect();
   if((await window.__TAURI__.core.invoke('get_state')).hidden)throw Error('Main pet was hidden');
   const sample=document.createElement('canvas').getContext('2d');
   for(const el of [document.documentElement,document.body,canvas]){
     const style=getComputedStyle(el);
     sample.fillStyle=style.backgroundColor;sample.fillRect(0,0,1,1);
     if(style.backgroundImage!=='none'||sample.getImageData(0,0,1,1).data[3]!==0)
       throw Error(el.tagName+' has a backdrop '+style.backgroundColor)
   }
   const context=canvas.getContext('2d');
   for(const x of [0,canvas.width-1]){
     const edge=context.getImageData(x,0,1,canvas.height).data;
     for(let i=3;i<edge.length;i+=4)if(edge[i]!==0)throw Error('Opaque outer edge')
   }
   const tap=async (key,end=key)=>{
     await until(()=>targets.get(key)?.enabled);
     const send=(name,k)=>{
       const {x,y}=targets.get(k);
       canvas.dispatchEvent(new PointerEvent(name,{bubbles:true,button:0,pointerId:9,
         clientX:area.x+x*area.s,clientY:area.y+y*area.s}))
     };
     send('pointerdown',key);if(end!==key)send('pointermove',end);send('pointerup',end);
     await wait(120)
   };
   if(model.state.hand.length!==16||model.state.left!==16)throw Error('Deal');
   for(const level of [0,1,2]){
     await tap('level-'+level);if(model.level!==level)throw Error('Level')
   }
   await tap('help');await tap('back');
   await tap('card-0','card-3');if(model.selected.size!==4)throw Error('Sweep');
   await tap('clear');await tap('hint');await shot('race-hand',()=>model.valid(),0);
   await tap('play');await until(()=>model.state.moves===2);
   await shot('race',()=>true,460)
   const after=canvas.getBoundingClientRect();
   if(frame.width!==after.width||frame.height!==after.height)throw Error('Main canvas resized');
   await tap('close');await until(()=>!test.table);
   await shot('race-closed',p=>p.mode==='desk'&&!p.dancing,50)
 })().catch(fail)})
})();
