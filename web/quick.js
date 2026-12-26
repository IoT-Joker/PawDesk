'use strict';
(async()=>{
 const {core:{invoke},window:{getCurrentWindow},event:{listen}}=window.__TAURI__;
 const {icon,modes}=PawUI;
 const root=document.querySelector('main'),win=getCurrentWindow();
 const side=document.querySelector('#games');
 let {settings:p,hidden}=await invoke('get_state');
 let tab='home',closing=false,expanded=false,resizing=Promise.resolve(),saving=Promise.resolve(),syncSize;
 const make=(tag,cls,...content)=>{
   const el=document.createElement(tag);el.className=cls;el.append(...content);return el
 };
 const title=cat=>p.breedNames[cat.id]||cat.name;
 function portrait(cat){
   const canvas=make('canvas','');canvas.width=132;canvas.height=108;
   canvas.setAttribute('aria-hidden','true');PawArt.portrait(canvas,cat);return canvas
 }
 function choose(id){
   if(closing)return;
   closing=true;
   saving.then(()=>invoke('quick_action',{id})).catch(()=>win.close())
 }
 function button(cls,label,...content){
   const el=make('button',cls,...content);
   el.type='button';el.setAttribute('aria-label',label);el.title=label;return el
 }
 function action(key,id,label,cls='option'){
   const el=button(cls,label,icon(id),label);
   el.dataset.action=key;el.onclick=()=>choose(key);return el
 }
 function link(el,to){
   el.dataset.open=to;el.onclick=()=>{tab=to;render();root.querySelector('button')?.focus({preventScroll:true})};
   return el
 }
 function toggle(key,id,label,checked){
   const el=action(key,id,label);el.setAttribute('role','switch');el.setAttribute('aria-checked',!!checked);
   el.append(make('span','lever'));return el
 }
 function positionGames(){
   if(side.hidden)return;
   const anchor=root.querySelector('[data-open=games]').getBoundingClientRect();
   side.style.top=Math.max(8,Math.min(anchor.top-9,innerHeight-side.offsetHeight-10))+'px'
 }
 function showGames(open,focus=false){
   if(open===expanded)return;
   expanded=open;
   const trigger=root.querySelector('[data-open=games]');
   trigger.setAttribute('aria-expanded',String(open));
   if(!open){side.hidden=true;if(focus)trigger.focus({preventScroll:true})}
   // Serialize resize requests so repeated clicks cannot leave an invisible
   // strip to the right of the menu after the list has been dismissed.
   resizing=resizing.then(async()=>{
     if(closing)return;
     await invoke('quick_games',{expanded:open});
     if(!open||!expanded||closing)return;
     side.hidden=false;positionGames();
     if(focus)side.querySelector('button').focus({preventScroll:true})
   }).catch(()=>choose('native'))
 }
 for(const [id,label] of [['race','跑得快'],['guandan','掼蛋'],['yarn','毛线球'],['laser','激光笔'],['box','纸箱诱惑'],['loaf','摸鱼一下']]){
   if(id==='yarn')side.append(make('hr',''));
   const el=action(id,id,label);el.setAttribute('role','menuitem');side.append(el)
 }
 root.addEventListener('scroll',positionGames);
 addEventListener('resize',positionGames);
 function slider(){
   const field=make('input',''),out=make('output','');
   field.type='range';field.min='40';field.max='140';field.step='1';
   field.setAttribute('aria-label','桌宠大小');
   const row=make('label','option size',icon('size'),'大小',field,out);
   const paint=()=>{
     out.value=field.value+'%';field.setAttribute('aria-valuetext',out.value);
     field.style.setProperty('--progress',(field.value-40)+'%')
   };
   const saved=()=>{
     field.value=Math.round(p.scale*100);field.dataset.saved=field.value;paint()
   };
   syncSize=()=>{if(document.activeElement!==field)saved()};
   saved();
   let frame;
   field.oninput=()=>{
     paint();cancelAnimationFrame(frame);
     frame=requestAnimationFrame(()=>invoke('quick_scale',{percent:Number(field.value)}).catch(saved))
   };
   field.onchange=()=>{
     cancelAnimationFrame(frame);
     const percent=Number(field.value);
     saving=saving.then(async()=>{
       const next=await invoke('update_settings',{patch:{scale:percent/100}});
       field.dataset.saved=String(Math.round(next.scale*100))
     }).catch(()=>{
       saved();out.value='未保存';return invoke('quick_scale',{percent:Number(field.value)}).catch(()=>{})
     })
   };
   return row
 }
 function home(){
   const cat=PawArt.cats.find(c=>c.id===p.breed);
   const info=make('div','info',make('strong','',title(cat)),make('small','','切换猫咪'));
   const head=button('head','切换猫咪',portrait(cat),info,icon('right'));
   const closet=action('closet','closet','猫咪衣柜','next closet');
   closet.replaceChildren(icon('closet'));
   root.append(make('header','',link(head,'swap'),closet,action('next','next','下一只','next')));
   const group=make('div','modes');
   for(const [key,text,id] of modes){
     const el=action(key,id,text,'mode');el.setAttribute('aria-pressed',p.workMode===key);
     group.append(el)
   }
   const games=button('option','游戏',icon('games'),'游戏',icon('right'));
   games.dataset.open='games';games.setAttribute('aria-controls','games');
   games.setAttribute('aria-haspopup','menu');games.setAttribute('aria-expanded','false');
   games.onclick=e=>showGames(!expanded,e.detail===0);
   root.append(group,
     toggle('dance','dance','跳舞',p.dancing),games,toggle('rest','pause','暂停互动',p.paused),
     toggle('top','top','保持置顶',p.alwaysOnTop),slider(),
     link(button('option','更多操作',icon('more'),'更多操作',icon('right')),'more'),
     make('footer','',action('prefs','prefs','设置'),action('restart','restart','重启'),
       action('hide',hidden?'show':'hide',hidden?'显示':'隐藏'),action('exit','exit','退出')))
 }
 function more(){
   root.append(action('closet','closet','猫咪衣柜'),toggle('loafing','loaf','随机摸鱼',p.loafing),
     toggle('privacy','privacy','隐私模式',p.privacyMode),
     toggle('through','through','鼠标穿透',p.clickThrough),
     toggle('mirror','mirror','左右镜像',p.mirrorMode),
     toggle('bubbles','bubbles','按键气泡',p.showKeyBubbles),
     action('demo','input','试试键盘'),action('reset','reset','找回猫咪'))
 }
 function swap(){
   const grid=make('div','grid');
   const rank=cat=>p.favoriteBreeds.includes(cat.id)?p.favoriteBreeds.indexOf(cat.id):99;
   for(const cat of PawArt.cats.slice().sort((a,b)=>rank(a)-rank(b))){
     const name=title(cat);
     const el=button('cat',name,portrait(cat),make('span','',name));
     el.dataset.cat=cat.id;el.setAttribute('aria-pressed',cat.id===p.breed);
     if(rank(cat)<99)el.append(icon('star'));
     el.onclick=()=>choose('swap-'+cat.id);grid.append(el)
   }
   root.append(grid,action('cats','cats','管理猫咪','manage'))
 }
 function render(){
   PawCloset.set(p.outfits);
   showGames(false);
   root.replaceChildren();root.dataset.tab=tab;
   document.body.classList.toggle('reduce',p.reducedMotion);
   if(tab==='home')home();
   else{
     root.append(link(button('back','返回',icon('back'),tab==='swap'?'我的猫咪':'更多操作'),'home'));
     if(tab==='swap')swap();else more()
   }
   root.scrollTop=0
 }
 const dismiss=()=>{if(!closing){closing=true;saving.then(()=>win.close())}};
 addEventListener('keydown',e=>{
   if(expanded&&(e.key==='Escape'||e.key==='ArrowLeft')){
     e.preventDefault();showGames(false,true);return
   }
   if(e.key==='Escape'){
     e.preventDefault();
     if(tab==='home')dismiss();else root.querySelector('.back').click();
     return
   }
   if(document.activeElement?.type==='range')return;
   if(e.key==='ArrowRight'&&document.activeElement?.dataset.open==='games'){
     e.preventDefault();showGames(true,true);return
   }
   if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
   const buttons=[...(expanded?side:root).querySelectorAll('button,input')];
   if(!buttons.length)return;
   const index=buttons.indexOf(document.activeElement);
   const step=tab==='swap'&&index>0&&index<=15?5:1;
   const offset={ArrowUp:-step,ArrowDown:step,ArrowLeft:-1,ArrowRight:1}[e.key];
   const next=e.key==='Home'?0:e.key==='End'?buttons.length-1:index<0?0:(index+offset+buttons.length)%buttons.length;
   e.preventDefault();buttons[next].focus()
 });
 addEventListener('contextmenu',e=>e.preventDefault());
 document.body.onpointerdown=e=>{
   if(side.contains(e.target))return;
   if(!root.contains(e.target)){dismiss();return}
   if(!e.target.closest('[data-open=games]'))showGames(false)
 };
 await listen('pet-settings',e=>{
   const onlySize=JSON.stringify({...p,scale:e.payload.scale})===JSON.stringify(e.payload);
   p=e.payload;
   if(onlySize){if(tab==='home')syncSize();return}
   render()
 });
 render();
 if(!window.__pawTest)addEventListener('blur',dismiss);
 await invoke('quick_ready');
 document.body.dataset.ready='true';
})().catch(e=>{if(window.__pawTest)window.__pawTest.fail(e);else window.__TAURI__.core.invoke('quick_action',{id:'native'})});
