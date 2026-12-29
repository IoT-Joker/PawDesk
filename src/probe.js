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
        if(tab==='more'&&(!q('[data-action=closet]')||q('[data-action=loafing],[data-action=loaf]')))throw Error('Unexpected play options');
        q('[data-open="home"]').click()
     }
     const dance=q('[data-action="dance"]');
     if(!dance||content.scrollHeight>content.clientHeight+1)
        throw Error('Popup dance toggle or layout');
     const checked=dance.getAttribute('aria-checked');
     const games=dance.nextElementSibling,side=q('#games');
     if(games?.dataset.open!=='games'||games.textContent.trim()!=='游戏'||!side?.hidden)throw Error('Games menu');
     if([...document.querySelectorAll('footer button')].map(e=>e.dataset.action).join()!=='prefs,restart,hide,exit')
       throw Error('Popup footer');
     const slider=q('[data-action="top"] + .size input');
     if(!slider||slider.min!=='40'||slider.max!=='140')throw Error('Missing size slider');
     if(window.__checkGuandan){
       const initial=slider.value;
       for(const pct of ['71','140',initial]){
         slider.value=pct;slider.dispatchEvent(new Event('input'));await wait(55);
         if(q('.size output').textContent!==pct+'%')throw Error('Size label');
         slider.dispatchEvent(new Event('change'));
         await until(()=>slider.dataset.saved===pct);
         const s=await window.__TAURI__.core.invoke('get_state');
         if(s.settings.scale!==Number(pct)/100||!slider.isConnected)throw Error('Slider save or focus');
       }
     }
     const collapsed=innerWidth;
     games.click();await until(()=>!side.hidden&&innerWidth>collapsed);
     await wait(180);
     const a=side.getBoundingClientRect(),b=content.getBoundingClientRect();
     if(a.left<b.right-1||a.right>innerWidth+1||a.bottom>innerHeight||content.scrollWidth>content.clientWidth+1)
       throw Error('Clipped flyout '+JSON.stringify([a,b]));
     const race=side.querySelector('button'),guan=race.nextElementSibling;
     if(race?.dataset.action!=='race'||race.textContent.trim()!=='跑得快'||guan?.dataset.action!=='guandan'||guan.textContent.trim()!=='掼蛋')
       throw Error('Game labels or order');
     if(!q('[data-action=closet]')||q('[data-action=loafing],[data-action=loaf]')||
        [...side.querySelectorAll('button')].map(el=>el.dataset.action).join()!=='race,guandan,mines,gomoku,yarn,laser,box')
       throw Error('Missing wardrobe or toys');
     const layout={width:innerWidth,collapsed,footer:document.querySelector('footer').textContent,scale:slider.value};
     if(window.__checkGomoku){
       const entry=side.querySelector('[data-action=gomoku]');
       if(entry.textContent.trim()!=='五子棋'||entry.scrollWidth>entry.clientWidth+1)throw Error('Gomoku label');
       await report('gomoku',{...layout,label:entry.textContent.trim()});entry.click();return
     }
     if(window.__checkMines){
       const entry=side.querySelector('[data-action=mines]');
       if(entry.textContent.trim()!=='猫爪扫雷'||entry.scrollWidth>entry.clientWidth+1)throw Error('Minefield label');
       await report('mines',{...layout,label:entry.textContent.trim()});entry.click();return
     }
     if(window.__checkGuandan){
       await report('guandan',{...layout,placed:true,label:guan.textContent.trim()});guan.click();return
     }
     if(window.__checkRace){
       await report('race',{...layout,placed:true,label:race.textContent.trim()});race.click();return
     }
     window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
     await until(()=>side.hidden&&innerWidth===collapsed);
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
     for(const target of ['general','input','desktop','timer','update','cats','closet']){
        q('#nav-'+target).click();await wait(65);
        if(q('#'+target).hidden || q('#pages').scrollWidth>q('#pages').clientWidth+1)throw Error('Page overflow '+target)
     }
     const fitting=q('#closet-preview'),save=q('#closet-save'),clear=q('#closet-clear');
     const settings=async()=>(await window.__TAURI__.core.invoke('get_settings_state')).settings;
     for(const id of ['beret','round','bow'])q('[data-wear="'+id+'"]').click();
     await wait(250);
     if(fitting.dataset.head!=='beret'||fitting.dataset.neck!=='bow'||fitting.dataset.eyes!=='round'||Object.keys((await settings()).outfits).length)
       throw Error('Invalid fitting or unsaved changes persisted');
     await report('outfit',{...fitting.dataset},fitting.toDataURL().split(',')[1]);
     save.click();await until(()=>save.disabled&&!clear.disabled);
     const saved=await settings(),look=saved.outfits[saved.breed];
     if(look?.head!=='beret'||look.eyes!=='round'||look.neck!=='bow')throw Error('Outfit not saved');
     clear.click();await until(()=>!fitting.dataset.head&&clear.disabled);
     if((await settings()).outfits[saved.breed])throw Error('Outfit not removed');
     q('#nav-desktop').click();
     const litter=q('#desktop #litterEnabled');
     if(litter?.getAttribute('aria-checked')!=='true')throw Error('Missing litter switch');
     for(const enabled of [false,true]){
       litter.click();await until(()=>litter.getAttribute('aria-checked')===String(enabled));
       if((await settings()).litterEnabled!==enabled)throw Error('Litter setting not saved')
     }
     q('#nav-input').click();
     const idle=q('#input #loafing');
     if(idle?.getAttribute('aria-checked')!=='true')throw Error('Missing automatic idle setting');
     for(const enabled of [false,true]){
       idle.click();await until(()=>idle.getAttribute('aria-checked')===String(enabled));
       if((await settings()).loafing!==enabled)throw Error('Idle setting not saved')
     }
     q('#nav-cats').click();
     const key=q('#followKeycaps');key.click();await until(()=>key.getAttribute('aria-checked')==='false');key.click();
     await until(()=>key.getAttribute('aria-checked')==='true');
     q('[data-star="wangcai"]').click();
     await until(()=>q('[data-star="wangcai"]').getAttribute('aria-pressed')==='true');
     q('[data-pick="wangcai"]').click();
     await until(()=>q('[data-pick="wangcai"]').getAttribute('aria-pressed')==='true');
     if(!q('[data-check]')||q('#autoUpdate').getAttribute('aria-checked')!=='false')throw Error('Expected isolated update control');
     await report('panel',{count,pages:7,wardrobe:true,idleToggle:true,toggle:true,starred:true,selected:'wangcai',checkButton:true});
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
   const prompt=document.querySelector('#upgrade');
   await until(()=>!prompt.hidden&&prompt.textContent.includes('9.9.9'));
   const bounds=prompt.getBoundingClientRect();
   if(bounds.left<0||bounds.top<0||bounds.right>innerWidth||bounds.bottom>innerHeight)throw Error('Prompt clipped');
   let dismiss=false;
   await window.__TAURI__.event.listen('probe-dismiss',()=>{dismiss=true});
   await report('prompt',{bounds:bounds.toJSON(),message:prompt.innerText});
   await until(()=>dismiss);
   prompt.querySelector('button:last-child').click();
   await until(()=>prompt.hidden);
   const status=await window.__TAURI__.core.invoke('update_status');
   if(!status.update.dismissed||status.update.state!=='ready')throw Error('Lost pending update');
   await report('dismissed',status.update);
   await wait(25500);
   if(!test.breaks.last)throw Error('Idle surprise never played');
   await report('automatic',{kind:test.breaks.last,startedMs:test.breaks.usedAt});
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
   let {area,targets,model}=test.table;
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
   await shot('race-closed',p=>p.mode==='desk'&&!p.dancing,50);
   await until(()=>test.table?.kind==='guandan');
   ({area,targets,model}=test.table);
   if(model.state.left.some(n=>n!==27)||model.state.hand.length!==27)throw Error('Four seats');
   await shot('guandan',()=>model.ready,160);
   const normal=area.width;
   for(const [scale,name] of [[.4,'small-table'],[1.4,'large-table'],[1,'normal-table']]){
     await until(()=>Math.abs(test.table.area.width/normal-scale)<.005&&(scale!==1||innerWidth===frame.width));
     await shot(name,()=>true,120);
     area=test.table.area;
     if(area.x<0||area.y<0||area.x+area.width>innerWidth+.01||area.y+area.height>innerHeight+.01)throw Error('Clipped table');
     for(const key of ['guard-1','guard-2','guard-3','card-0']){
       const t=targets.get(key);
       if(test.table.locate(area.x+area.s*t.x,area.y+area.s*t.y)!==key)throw Error('Scaled target '+key)
     }
     await report(name.replace('table','measured'),{width:area.width,height:area.height})
   }
   const originalHand=model.state.hand.join();
   for(const level of [0,1,2]){
     await tap('level-'+level);
     if(model.difficulty!==level||model.state.hand.join()!==originalHand)throw Error('Guandan difficulty changed the deal')
   }
   await tap('card-0','card-3');
   if(model.selected.size!==4)throw Error('Guandan sweep');
   for(const [id,tag] of [[3,'left'],[2,'partner'],[1,'right']]){
     await tap('guard-'+id);
     await shot('guard-'+tag,()=>model.guard?.seat===id,150);
     if(model.state.moves||model.selected.size!==4)throw Error('Guard consumed play');
     await until(()=>!model.guard)
   }
   await tap('help');await tap('back');await tap('clear');await tap('hint');
   if(!model.valid())throw Error('Invalid guandan hint');
   await tap('play');await shot('guandan-play',()=>model.state.moves===1,360);
   const remaining=model.state.hand.join();
   await until(()=>model.state.moves>=4);
   if(model.state.hand.join()!==remaining||model.state.turn!==0)throw Error('Hard replies changed player hand or turn');
   await shot('guandan-hard',()=>model.ready&&model.progress===1,100);
   await tap('close');await until(()=>!test.table);
   await shot('guandan-closed',p=>p.mode==='desk'&&!p.dancing,50);
   // Startup exercised the real idle delay. Shorten only the timers for
   // three more idle periods, using the same scheduler and input gate.
   const seen=new Set();test.breaks.bag=[];
   for(const phase of ['first','second','third']){
     test.breaks.cooldown=0;test.breaks.wait=750;
     await until(()=>test.pose.loaf);
     const k=test.pose.loaf;seen.add(k);
     await shot('loaf-'+phase,p=>p.loaf===k,({phone:2880,fish:2200,key:2300})[k]);
     await until(()=>test.pose.press.includes(43)&&!test.pose.loaf);
     await report('caught-'+phase,{k})
   }
   if(seen.size!==3)throw Error('Repeated automatic idle animation');
   await until(()=>test.toy?.kind==='yarn');
   const bar=document.querySelector('#toys');
   const send=(type,x,y)=>canvas.dispatchEvent(new PointerEvent('pointer'+type,{
     pointerId:17,button:0,bubbles:true,clientX:230+(x-230)*.84*test.pose.zoom,clientY:405+(y-405)*.84*test.pose.zoom
   }));
   const choose=key=>bar.querySelector('[data-toy='+key+']').click();
   for(const [zoom,name] of [[1,'yarn'],[.4,'yarn-small'],[1.4,'yarn-large'],[1,'yarn-return']]){
     await until(()=>test.pose.zoom===zoom);
     const bounds=bar.getBoundingClientRect();
     if(!bounds.width||bounds.left<0||bounds.top<0||bounds.right>innerWidth||bounds.bottom>innerHeight)
       throw Error('Toy controls clipped at '+zoom);
     const r=test.toy.regions()[0];
     send('down',r.x+r.width/2,r.y+r.height/2);send('move',132,253);
     await shot(name,p=>p.toy==='yarn'&&Math.hypot(p.ball.x-132,p.ball.y-253)<4,110);
     send('move',155,274);send('up',168,285);
     await until(()=>Math.abs(test.pose.ball.x-132)>20)
   }
   choose('laser');await shot('laser',p=>p.toy==='laser',940);
   choose('box');await until(()=>test.pose.toy==='box');
   send('down',230,330);send('up',230,330);
   await shot('box',p=>p.toy==='box',980);
   choose('close');await shot('play-closed',p=>!p.toy&&p.mode==='desk'&&bar.hidden,120);
   await until(()=>test.table?.kind==='mines');
   ({area,targets,model}=test.table);
   const flagCell=i=>{
     const t=targets.get('cell-'+i);
     const menu=new MouseEvent('contextmenu',{button:2,bubbles:true,cancelable:true,
        clientX:area.x+t.x*area.s,clientY:area.y+t.y*area.s});
     canvas.dispatchEvent(menu);
     if(!menu.defaultPrevented)throw Error('Native menu on minefield')
   };
   const field=model.round;
   await shot('mines-start',()=>field.status==='ready',200);
   await tap('cell-22');
   if(!field.cells[22].open||field.cells[22].n!==0)throw Error('Unsafe first click');
   const bombs=field.cells.map((v,i)=>v.mine?i:-1).filter(i=>i>=0);
   flagCell(bombs[0]);flagCell(bombs[1]);flagCell(bombs[0]);
   if(field.flags!==1||!field.cells[bombs[1]].flag)throw Error('Flag handling');
   await shot('mines-play',()=>field.status==='playing',390);
   await tap('hint');
   await shot('mines-paw',()=>field.hints===1,350);
   await tap('help');await shot('mines-help',()=>model.help,55);await tap('back');
   for(const [s,phase] of [[.4,'small'],[1.4,'large'],[1,'normal']]){
     await until(()=>test.pose.zoom===s&&(s!==1||innerWidth===frame.width));
     await wait(135);area=test.table.area;
     if(area.x<0||area.y<0||area.x+area.width>innerWidth+1||area.y+area.height>innerHeight+1||field!==model.round)
        throw Error('Resizing lost minefield or clipped it');
     flagCell(bombs[1]);if(field.flags!==0)throw Error('Scaled removal');
     flagCell(bombs[1]);await shot('mines-'+phase,()=>field.flags===1,100)
   }
   await tap('cell-'+bombs[0]);await shot('mines-lost',()=>field.status==='lost',400);
   await tap('retry');await tap('level-2');await tap('cell-55');
   const hard=model.round;
   if(hard.level!==2||hard.mines!==21)throw Error('Difficulty did not switch');
   await shot('mines-hard',()=>hard.status==='playing',360);
   for(let i=0;i<hard.cells.length;i++){
     if(!hard.cells[i].open&&!hard.cells[i].mine){
       const t=targets.get('cell-'+i);
       for(const name of ['pointerdown','pointerup'])canvas.dispatchEvent(new PointerEvent(name,{
         button:0,bubbles:true,pointerId:10,clientX:area.x+t.x*area.s,clientY:area.y+t.y*area.s
       }))
     }
   }
   await shot('mines-won',()=>hard.status==='won',335);
   await tap('close');await shot('mines-closed',p=>!test.table&&p.mode==='desk'&&!p.dancing,200);
   await until(()=>test.table?.kind==='gomoku');
   ({area,targets,model}=test.table);
   await shot('gomoku-start',()=>model.round.turn===1,65);
   await tap('stone-112');
   await shot('gomoku-reply',()=>model.round.history.length===2,280);
   if(model.engine!=='worker')throw Error('Expected an independent search worker');
   await tap('undo');
   if(model.round.history.length||model.round.turn!==1)throw Error('Gomoku undo');
   await tap('level-0');await tap('stone-111');await tap('reset');await wait(640);
   if(model.round.history.length)throw Error('Late response after reset');
   await tap('level-2');
   await shot('gomoku-hard',()=>model.round.history.length===1&&model.round.board[112]===2,670);
   for(const choices of [[96],[97,111,81],[98,110,82,127,143]]){
      const next=choices.find(i=>!model.round.board[i]);
      await tap('stone-'+next);
      await until(()=>model.round.turn===1||model.round.winner);
   }
   const position=model.round.history.join();
   if(model.engine!=='worker'||model.round.history.length!==7)throw Error('Gomoku response');
   await report('engine',{engine:model.engine,history:model.round.history});
   await shot('gomoku-game',()=>true,540);
   for(const [s,phase] of [[.4,'small'],[1.4,'large'],[1,'normal']]){
     await until(()=>test.pose.zoom===s&&(s!==1||innerWidth===frame.width));
     await wait(135);area=test.table.area;
     if(area.x<0||area.petTop<0||area.x+area.width>innerWidth+1||area.y+area.height>innerHeight+1||
        position!==model.round.history.join())throw Error('Gomoku resize failed');
     await shot('gomoku-'+phase,()=>true,50)
   }
   await tap('help');await tap('back');
   await tap('undo');if(model.round.history.length!==5)throw Error('Gomoku hard undo');
   await tap('close');await shot('gomoku-closed',p=>!test.table&&p.mode==='desk',200)
   await shot('litter-two',()=>test.litter?.piles.length===2);
   const poke=(name,b)=>canvas.dispatchEvent(new PointerEvent(name,{button:0,pointerId:94,clientX:b.cx,clientY:b.cy,bubbles:true}));
   const one=test.litter.piles.find(p=>!p.golden),two=test.litter.piles.find(p=>p.golden);
   if(!one||!two)throw Error('Missing single rare preview pile');
   if(one.shape===two.shape||one.id===two.id)throw Error('Duplicate litter appearance');
   poke('pointerdown',one);poke('pointerup',two);await wait(150);
   if(test.litter.piles.length!==2)throw Error('Scoop release outside pile');
   poke('pointerdown',one);poke('pointerup',one);
   await shot('litter-one',()=>test.litter.piles.length===1,440);
   const kept=test.litter.piles[0];
   if(!kept.golden)throw Error('Rare pile changed when scooping its neighbor');
   if(['id','shape','cx','cy','w','h','angle','flip'].some(k=>kept[k]!==two[k]))throw Error('Untouched pile moved');
   poke('pointerdown',two);poke('pointerup',two);
   await shot('litter-clean',()=>!test.litter.piles.length,440)
 })().catch(fail)})
})();
