'use strict';
(async()=>{
 const {core:{invoke},window:{getCurrentWindow},event:{listen}}=window.__TAURI__;
 const {icon,modes}=PawUI;
 const root=document.querySelector('main'),win=getCurrentWindow();
 let {settings:p,hidden}=await invoke('get_state');
 let tab='home',closing=false;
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
   invoke('quick_action',{id}).catch(()=>win.close())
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
 function home(){
   const cat=PawArt.cats.find(c=>c.id===p.breed);
   const info=make('div','info',make('strong','',title(cat)),make('small','','切换猫咪'));
   const head=button('head','切换猫咪',portrait(cat),info,icon('right'));
   root.append(make('header','',link(head,'swap'),action('next','next','下一只','next')));
   const group=make('div','modes');
   for(const [key,text,id] of modes){
     const el=action(key,id,text,'mode');el.setAttribute('aria-pressed',p.workMode===key);
     group.append(el)
   }
   const race=action('race','race','跑得快');race.append(icon('right'));
   root.append(group,
     toggle('dance','dance','跳舞',p.dancing),race,toggle('rest','pause','暂停互动',p.paused),
     toggle('top','top','保持置顶',p.alwaysOnTop),
     link(button('option','更多操作',icon('more'),'更多操作',icon('right')),'more'),
     make('footer','',action('prefs','prefs','设置'),action('hide',hidden?'show':'hide',hidden?'显示':'隐藏'),action('exit','exit','退出')))
 }
 function more(){
   root.append(toggle('privacy','privacy','隐私模式',p.privacyMode),
     toggle('through','through','鼠标穿透',p.clickThrough),
     toggle('mirror','mirror','左右镜像',p.mirrorMode),
     toggle('bubbles','bubbles','按键气泡',p.showKeyBubbles),
     action('demo','input','试试键盘'),action('reset','reset','找回猫咪'),
     action('restart','restart','重启桌宠'))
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
   root.replaceChildren();root.dataset.tab=tab;
   document.body.classList.toggle('reduce',p.reducedMotion);
   if(tab==='home')home();
   else{
     root.append(link(button('back','返回',icon('back'),tab==='swap'?'我的猫咪':'更多操作'),'home'));
     if(tab==='swap')swap();else more()
   }
   root.scrollTop=0
 }
 const dismiss=()=>{if(!closing){closing=true;win.close()}};
 addEventListener('keydown',e=>{
   if(e.key==='Escape'){
     e.preventDefault();
     if(tab==='home')dismiss();else root.querySelector('.back').click();
     return
   }
   if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
   const buttons=[...root.querySelectorAll('button')];
   const index=buttons.indexOf(document.activeElement);
   const step=tab==='swap'&&index>0&&index<=15?5:1;
   const offset={ArrowUp:-step,ArrowDown:step,ArrowLeft:-1,ArrowRight:1}[e.key];
   const next=e.key==='Home'?0:e.key==='End'?buttons.length-1:index<0?0:(index+offset+buttons.length)%buttons.length;
   e.preventDefault();buttons[next].focus()
 });
 addEventListener('contextmenu',e=>e.preventDefault());
 document.body.onpointerdown=e=>{if(!root.contains(e.target))dismiss()};
 await listen('pet-settings',e=>{p=e.payload;render()});
 render();
 if(!window.__pawTest)addEventListener('blur',dismiss);
 await invoke('quick_ready');
 document.body.dataset.ready='true';
})().catch(e=>{if(window.__pawTest)window.__pawTest.fail(e);else window.__TAURI__.core.invoke('quick_action',{id:'native'})});
