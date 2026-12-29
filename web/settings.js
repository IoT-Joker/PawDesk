'use strict';
(async()=>{
 const {core:{invoke},event:{listen},window:{getCurrentWindow}}=window.__TAURI__;
 const {cats,portrait}=PawArt;
 const $=id=>document.getElementById(id);
 const create=(tag,attr={},...children)=>{
   const e=document.createElement(tag);
   for(const [key,value] of Object.entries(attr)) {
     if(key.startsWith('on'))e.addEventListener(key.slice(2),value);
     else if(key==='className')e.className=value;
     else e.setAttribute(key,value);
   }
   e.append(...children);return e
 };
 let toastTimer;
 function note(msg){
    const map={'cat-name-duplicate':'名字已被其他猫咪使用','cat-name-invalid':'这个名字里有不可用的字符','cat-name-long':'名字最多 16 个字符','cat-name-empty':'请输入名字'};
    $('toast').textContent=map[msg]||String(msg).slice(0,210);$('toast').hidden=false;
    clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").hidden=true,3100)
 }
 const act=fn=>async()=>{try{await fn()}catch(e){note(e)}};
 const btn=(label,action,cls='',attr={})=>create('button',{type:'button',className:cls,onclick:act(action),...attr},label);
 const row=(label,hint,...tools)=>create('div',{className:'row'},create('div',{className:'desc'},create('div',{className:'label'},label),...(hint?[create('p',{},hint)]:[])),create('div',{className:'control'},...tools));
 const title=label=>create('h2',{},label);
 const group=(...items)=>create('div',{className:'actions'},...items);
 const tip=text=>create('div',{className:'note'},text);
 const {icon}=PawUI;
 $('github').prepend(icon('source'));$('github').append(icon('link'));
 $('close').append(icon('close'));$('mini').append(icon('mini'));
 $('mini').onclick=act(()=>getCurrentWindow().minimize());
 const sections={general:'我的桌宠',cats:'猫咪图鉴',closet:'猫咪衣柜',input:'键鼠互动',desktop:'桌面行为',timer:'轮换计划',update:'版本与更新'};
 const pages={};
 let current='general',only=false;
 const init=await invoke('get_settings_state');
 let p=init.settings;
 function goto(id){
    if(!sections[id]||!Object.hasOwn(pages,id))id='general';
    current=id;document.querySelector('h1').textContent=sections[id];
    for(const [page,e] of Object.entries(pages)){
       e.hidden=page!==id;
       if(page===id)$('nav-'+page).setAttribute('aria-current','page');
       else $('nav-'+page).removeAttribute('aria-current')
    }
    $('pages').scrollTop=0;
    if(id==='closet')refreshCloset()
 }
 for(const [id,label] of Object.entries(sections)){
    const nav=btn(label,()=>goto(id),'',{id:'nav-'+id});nav.prepend(icon(id));
    document.querySelector('nav').append(nav);
    pages[id]=create('div',{id});$('pages').append(pages[id])
 }
 const save=async patch=>{try{p=await invoke('update_settings',{patch});refresh()}catch(e){refresh();throw e}};
 const switchBtn=(id,name,click)=>btn('',click,'switch',{id,role:'switch','aria-label':name,'aria-checked':'false'});
 const toggle=(id,label,hint='')=>row(label,hint,switchBtn(id,label,()=>save({[id]:!p[id]})));
 const select=(id,label,items,hint='')=>{
   const s=create('select',{id,'aria-label':label},...Object.entries(items).map(([value,name])=>create('option',{value},name)));
   s.onchange=act(()=>save({[id]:s.value}));return row(label,hint,s)
 };
 const range=(id,label,min,max,unit=1)=>{
   const s=create('input',{type:'range',min,max,id,'aria-label':label});
   const value=create('output',{id:id+'-value',for:id});
   s.oninput=()=>{value.textContent=s.value+'%';s.style.setProperty('--progress',100*(s.value-min)/(max-min)+'%')};s.onchange=act(()=>save({[id]:Number(s.value)/unit}));
   return row(label,'',s,value)
 };
 const label=cat=>p.breedNames[cat.id]||cat.name;
 const art=(w,h)=>create('canvas',{width:w,height:h,'aria-hidden':true});
 const hero=art(550,480),tiles={};
 const modes=create('div',{id:'mode'});
 for(const [mode,text] of PawUI.modes){
    const b=btn(text,()=>save({workMode:mode}),'mode',{'data-mode':mode});
    tiles[mode]=art(234,96);b.prepend(tiles[mode]);b.append(icon('check'));modes.append(b)
 }
 const showPreview=PawShowcase.create(hero,tiles);
 const changeCat=btn('换只猫咪',()=>goto('cats'),'change');changeCat.prepend(icon('swap'));
 const dance=btn('跳舞',()=>save({dancing:!p.dancing}),'dance',{id:'dancing','aria-pressed':false});
 dance.prepend(icon('dance'));
 const info=create('div',{className:'intro'},create('p',{id:'subtitle'}),create('h3',{id:'name'}),group(changeCat,dance));
 pages.general.append(create('div',{className:'habitat'},info,hero),
   title('互动模式'),modes,create('p',{id:'mode-hint'}),
   select('gamepadStyle','手柄外观',{classic:'蓝莓紫',snow:'香草白',arcade:'复古街机'}),
   title('常用设置'),create('div',{className:'common'},
     range('scale','桌宠大小',40,140,100),toggle('alwaysOnTop','保持置顶'),
     toggle('paused','暂停互动','暂停跳舞、键鼠、手柄和音乐响应。'),
     toggle('privacyMode','隐私模式','隐藏键位和气泡，只显示匿名轻拍。')));
 const filter=create('input',{type:'text',id:'filter',placeholder:'搜索猫咪名字','aria-label':'搜索猫咪'});
 const rename=create('input',{type:'text',maxlength:16,id:'alias',placeholder:'给猫咪起个名字','aria-label':'给当前猫咪改名'});
 const saveName=()=>save({breedNames:{[p.breed]:rename.value.trim()}});
 rename.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)act(saveName)()};
 pages.cats.append(group(filter,btn('只看收藏',()=>{only=!only;gallery()},'',{id:'onlyFav'}),btn('猫咪衣柜',()=>goto('closet'))),
   create('div',{id:'cards'}),group(rename,btn('保存名字',saveName,'primary'),btn('恢复原名',()=>save({breedNames:{[p.breed]:''}}),'ghost')),
   toggle('handoverAnimation','切换时播放双猫交接动画'),toggle('handoverSound','换猫时播放猫叫','只在双猫交接动画中播放。'));
 $('onlyFav').prepend(icon('star'));filter.oninput=()=>gallery();
 function gallery(){
    const box=$('cards'),query=filter.value.trim().toLowerCase();
    $('onlyFav').setAttribute('aria-pressed',only);box.replaceChildren();
    const fav=p.favoriteBreeds;
    const rank=c=>fav.includes(c.id)?fav.indexOf(c.id):99;
    for(const cat of cats.slice().sort((a,b)=>rank(a)-rank(b))){
       const name=label(cat),starred=fav.includes(cat.id);
       if((only&&!starred)||!(name+cat.name).toLowerCase().includes(query))continue;
       const image=art(160,128);portrait(image,cat);
       const pick=btn(image,()=>save({breed:cat.id}),'pick',{'data-pick':cat.id,'aria-pressed':p.breed===cat.id,title:name});
       pick.style.setProperty('--paper',cat.paper);pick.append(create('span',{},name));
       const star=btn(icon('star'),()=>save({favoriteBreeds:starred?fav.filter(x=>x!==cat.id):[cat.id,...fav]}),'star',
         {'data-star':cat.id,'aria-label':(starred?'取消收藏':'收藏')+name,'aria-pressed':starred});
       box.append(create('div',{className:'cat'},pick,star))
    }
    if(!box.children.length){const empty=tip(only?'还没有收藏。点击猫咪头像旁的星星即可收藏。':'没有找到这只猫，试试其他名字。');empty.style.gridColumn='1/-1';box.append(empty)}
 }
 // A fitting changes this preview only. Save a complete look for just the cat
 // being styled, even if the rotation timer switches cats during the request.
 const wardrobe=PawCloset.slots,slots=Object.keys(wardrobe);
 const fitting=art(560,580);fitting.id='closet-preview';
 const modelName=create('h3',{}),status=create('span',{'aria-live':'polite'});
 const rack=create('div',{className:'rack'}),items=[];
 const applyLook=btn('保存搭配',()=>wear(draft),'primary',{id:'closet-save'});
 const clearLook=btn('全部脱下',()=>wear({}),'ghost',{id:'closet-clear'});
 const fittingRoom=create('div',{className:'fitting'},create('div',{className:'fitting-caption'},modelName,status),
   fitting,group(applyLook,clearLook));
 pages.closet.append(create('div',{className:'wardrobe'},fittingRoom,rack),
   create('p',{className:'closet-hint'},'点选配饰试穿，再点一次摘下。每只猫单独保存搭配。',btn('去图鉴换猫',()=>goto('cats'),'ghost')));
 let modelId,draft,original,savingLook=false,paintId=0;
 const sameLook=(a,b)=>slots.every(key=>a[key]===b[key]);
 for(const [slot,{label:category,items:collection}] of Object.entries(wardrobe)){
    const grid=create('div',{className:'wear-grid',role:'group','aria-label':category});
    rack.append(title(category),grid);
    for(const [item,name] of Object.entries(collection)){
       const sample=art(180,108);PawCloset.swatch(sample,slot,item);
       const tile=btn(sample,()=>{
          if(draft[slot]===item)delete draft[slot];else draft[slot]=item;
          refreshCloset()
       },'accessory',{'data-wear':item,'aria-pressed':false});
       tile.append(name,icon('check'));grid.append(tile);items.push({slot,item,tile})
    }
 }
 async function wear(outfit){
    if(savingLook||modelId!==p.breed)return;
    const id=modelId;
    savingLook=true;refreshCloset();
    try{
       if(!sameLook(original,outfit))await save({outfits:{[id]:outfit}});
       if(id===modelId)draft={...outfit}
    }finally{savingLook=false;refreshCloset()}
 }
 async function paintLook(id,revision){
    await PawArt.prepare(['body','left','right','tail','face','chest'].map(k=>id+'-'+k));
    if(revision!==paintId)return;
    const c=fitting.getContext('2d'),pose={body:{x:0,y:0},head:{x:0,y:0},gaze:{x:0,y:0},turn:0,pitch:0,yaw:0,
       closed:0,ears:[0,0],tail:0,tip:0,breath:0,ready:0,grip:0,paws:[{x:198,y:322},{x:264,y:322}]};
    c.resetTransform();c.clearRect(0,0,fitting.width,fitting.height);
    c.translate(280,290);c.scale(p.mirrorMode?-1.78:1.78,1.78);c.translate(-231,-195);
    c.beginPath();c.ellipse(238,331,90,9,0,0,Math.PI*2);c.fillStyle='#58468930';c.fill();
    PawArt.rear(c,id,pose);PawArt.front(c,id,pose,draft)
 }
 function refreshCloset(){
    const saved=p.outfits?.[p.breed]||{};
    if(modelId!==p.breed||!sameLook(saved,original)){
       modelId=p.breed;original=saved;draft={...saved}
    }
    const dirty=!sameLook(draft,saved);
    modelName.textContent=label(cats.find(cat=>cat.id===modelId));modelName.title=modelName.textContent;
    status.textContent=savingLook?'保存中':dirty?'试穿中':'当前搭配';
    for(const {slot,item,tile} of items){
       tile.setAttribute('aria-pressed',draft[slot]===item);
       tile.disabled=savingLook
    }
    for(const slot of slots)fitting.dataset[slot]=draft[slot]||'';
    applyLook.disabled=savingLook||!dirty;
    clearLook.disabled=savingLook||(!dirty&&!Object.keys(saved).length);
    paintLook(modelId,++paintId).catch(e=>{if(window.__pawTest)window.__pawTest.fail(e);else note('试穿预览不可用')})
 }
 pages.input.append(title('键盘反馈'),toggle('followKeycaps','全局键位跟随','在其他窗口输入时，猫爪移到对应位置。关闭后只显示轻拍。'),
    toggle('showKeyBubbles','显示按键气泡','关闭气泡后，爪子的位置仍会显示按键。'),toggle('showKeyLabels','显示键帽文字'),
    toggle('showNumpad','数字小键盘'),select('keyboardLayout','键盘布局',{auto:'跟随系统',us:'美式 QWERTY',gb:'英式 QWERTY',es:'西班牙语',ja:'日语',fr:'法式 AZERTY',de:'德式 QWERTZ',ru:'俄语',uk:'乌克兰语',ko:'韩语'}),
    toggle('mirrorMode','左右镜像'),toggle('loafing','随机摸鱼','空闲时猫咪偶尔会自己玩，继续打字就会停下。'),toggle('reducedMotion','减少动画'),
    title('按键音效'),toggle('keyboardSound','键盘音效'),select('keyboardTone','键盘音色',{'mx-blue':'青轴','mx-clear':'白轴',mahjong:'麻将'}),range('keyboardVolume','键盘音量',0,100),
    toggle('mouseSound','鼠标音效'),select('mouseTone','鼠标音色',{crisp:'清脆',g502:'G502'}),range('mouseVolume','鼠标音量',0,100),
    tip('按键只用于当前画面，不记录输入历史。系统标记的密码框会隐藏键位。部分网页或自绘输入框可能没有标记，输入敏感信息前请开启隐私模式。'));
 const login=switchBtn('login','登录时启动',async()=>{const r=await invoke('set_autostart',{enabled:$('login').getAttribute('aria-checked')!=='true'});login.setAttribute('aria-checked',r.enabled)});
 const visibility=switchBtn('visible','显示猫咪',async()=>{const hidden=await invoke('pet_hidden');await invoke('set_pet_hidden',{hidden:!hidden});visibility.setAttribute('aria-checked',hidden)});
 pages.desktop.append(row('显示猫咪','隐藏时可以从任务栏托盘找回。',visibility),row('登录时启动','只对当前 Windows 账号生效。',login),
   toggle('litterEnabled','猫咪便便','每运行 3～5 小时随机增加一坨，点击铲掉。关闭后暂停计时，隐藏已有便便。'),
   toggle('clickThrough','鼠标穿透','开启后通过任务栏托盘操作。'),toggle('hoverFade','鼠标悬停时淡化'),range('hoverOpacity','悬停不透明度',1,90),
   select('streamBackground','直播背景',{transparent:'透明',green:'绿幕'}),
   row('恢复位置','回到主屏幕右下角并关闭鼠标穿透。',btn('找回猫咪',async()=>{await save({clickThrough:false,streamBackground:'transparent'});await invoke('reset_position');visibility.setAttribute('aria-checked','true')})),
   title('全屏应用'),toggle('hideInFullscreen','指定应用全屏时隐藏','同一安装目录里的播放器子程序也可能触发。'),
   group(btn('添加运行中的应用',listApps),btn('浏览 EXE…',()=>invoke('pick_fullscreen_app'))),
   create('div',{id:'targets',className:'chips'}),create('div',{id:'apps',className:'chips'}));
 async function listApps(){
   const host=$('apps');
   if(host.childElementCount){host.replaceChildren();return}
   const items=await invoke('list_running_apps');
   const shown=items.filter(i=>!p.fullscreenTargets.some(t=>t.id===i.id));
   if(!shown.length){note('当前没有可添加的程序');return}
   for(const a of shown)host.append(btn('+ '+a.appName,async()=>{
     const item={name:a.appName,id:a.id};if(a.dir)item.dir=a.dir;
     await save({fullscreenTargets:[...p.fullscreenTargets,item]});host.replaceChildren()
   }))
 }
 const interval=create('input',{type:'number',id:'autoSwapMinutes','aria-label':'分钟',min:1,max:1440});
 interval.onchange=act(()=>{if(interval.valueAsNumber>=1&&interval.valueAsNumber<=1440&&interval.validity.valid)return save({autoSwapMinutes:interval.valueAsNumber});interval.value=p.autoSwapMinutes;note('请输入 1 到 1440 之间的整数')});
 const at=create('input',{type:'time',id:'at','aria-label':'换猫时间'});
 pages.timer.append(title('自动换猫'),toggle('autoSwap','定时轮换'),toggle('autoSwapFavoritesOnly','仅在收藏中轮换','没有收藏时会使用所有猫咪。'),
   row('轮换间隔','没有指定时间时，按这个间隔换猫。',interval,create('span',{},'分钟')),
   title('指定时间'),row('每天换猫','添加时间后按本机时钟轮换，间隔设置暂停生效。',at,btn('添加',async()=>{
    if(!at.value||p.autoSwapTimes.includes(at.value)){note('请选择一个新时间');return}
    await save({autoSwap:true,autoSwapTimes:[...p.autoSwapTimes,at.value]});at.value=''
   },'primary')),create('div',{className:'chips',id:'times'}),tip('收藏的猫咪会优先显示在图鉴和托盘菜单中。暂停互动或隐藏时不会触发定时轮换。'));
 const updateActions=group();
 const progress=create('progress',{max:100,value:0});
 const currentLabel=create('h3',{}),message=create('p',{});
 pages.update.append(create('div',{id:'updateBox'},create('img',{src:'badge.svg',alt:''}),create('div',{className:'space'},currentLabel,message,progress,updateActions)),
    title('更新方式'),toggle('autoUpdate','自动更新','启动时检查更新，运行中每 30 分钟检查一次。新版下载校验后，可在猫咪头顶选择立即更新。点「否」仅收起提示，键鼠连续空闲满 5 分钟仍会自动更新。'),
    title('关于 PawDesk'),create('p',{},'猫爪桌面 · Windows x64 · 猫咪与音效素材来自 Chingyim 的 Clack Clack'),create('p',{id:'updateSources'},'优先从 GitHub 检查更新。清单使用 Ed25519 验签，程序文件核对大小与 SHA-256。'),
    group(btn('查看 GitHub 仓库',()=>invoke('open_link'))),
    tip('更新不会安装系统服务，也不会上传按键、声音或你的偏好。若网络不可用，现有版本可继续运行。'));
 const refreshUpdate=(version,u)=>{
   currentLabel.textContent='PawDesk  '+version;
   progress.hidden=u?.state!=='downloading';updateActions.replaceChildren();
   $('nav-update').classList.toggle('update-dot',u?.state==='ready');
   if(u?.state==='ready'){
      message.textContent='v'+u.version+' 已校验。'+(p.autoUpdate&&!u.manualOnly?'键鼠空闲满 5 分钟后，桌宠会自动重启更新。':'点击下方按钮重启更新。')+(u.notes?'\n'+u.notes:'');
      updateActions.append(btn('立即重启更新',()=>invoke('restart_for_update'),'primary'));
   }else if(u?.state==='checking'||u?.state==='downloading'){
      const source=u.source||'GitHub';
      progress.value=u.percent||0;message.textContent=progress.hidden?'正在查询 '+source+'…':'正在从 '+source+' 下载 v'+u.version+' · '+u.percent+'%';
      updateActions.append(btn('取消',()=>invoke('cancel_update')));
   }else{
      message.textContent=u?.state==='error'?u.message:u?.state==='current'?'已是最新版本。':'检查并准备可用的新版本，保留现有设置。';
      updateActions.append(btn('检查更新',()=>invoke('check_update'),'primary',{'data-check':'true'}));
   }
 };
 let software=await invoke('update_status');
 const fallback=[software.gitee&&'Gitee',software.nas&&'绿联 NAS'].filter(Boolean);
 if(fallback.length)$('updateSources').textContent='优先使用 GitHub，访问失败时依次尝试'+fallback.join('、')+'。每个来源都验证签名、文件大小和 SHA-256。';
 $('version').textContent=software.preview?'PawDesk · 本地试玩':'PawDesk   v'+software.current;
 if(software.preview){
    login.disabled=$('autoUpdate').disabled=true;
    login.closest('.row').querySelector('p').textContent='试玩版不修改登录启动项。';
    $('autoUpdate').closest('.row').querySelector('p').textContent='试玩版独立保存设置，自动更新已停用。';
    $('updateSources').textContent='本地试玩版不会下载或覆盖正式版。'
 }
 function refresh(){
    PawCloset.set(p.outfits);
    if(current==='closet')refreshCloset();
    const cat=cats.find(c=>c.id===p.breed)||cats[0];
    $('name').textContent=label(cat);$('name').title=label(cat);
    document.body.classList.toggle('reduce',p.reducedMotion);
    showPreview(p).catch(e=>{if(window.__pawTest)window.__pawTest.fail(e);else note('预览暂时不可用')});
    $('subtitle').textContent=p.paused?'互动已暂停':p.privacyMode?'隐私模式已开启':p.dancing?'正在跳舞':'正在陪伴';
    dance.setAttribute('aria-pressed',p.dancing);dance.lastChild.textContent=p.dancing?'停止跳舞':'跳舞';
    for(const b of modes.children)b.setAttribute('aria-pressed',b.dataset.mode===p.workMode);
    $('mode-hint').textContent=({desk:p.followKeycaps?'已启用键位跟随，可在「键鼠互动」中调整。':'猫爪默认匿名轻拍。前往「键鼠互动」开启全局键位跟随。',game:'连接 XInput 手柄，猫爪将跟随摇杆和按键。',dj:'只在此模式下分析系统播放音量，不访问麦克风，不保存音频。'})[p.workMode];
    $('gamepadStyle').closest('.row').hidden=p.workMode!=='game';
    for(const [id,val] of Object.entries(p)){
       const e=$(id);if(!e)continue;
       if(e.getAttribute('role')==='switch')e.setAttribute('aria-checked',val);
       else if(e.type==='range'){e.value=Math.round(val*(id==='scale'?100:1));e.oninput()}
       else if(e.tagName==='SELECT'||e.type==='number')e.value=val;
    }
    for(const family of ['keyboard','mouse'])for(const part of ['Tone','Volume']){
       $(family+part).closest('.row').hidden=!p[family+'Sound']
    }
    $('hoverOpacity').closest('.row').hidden=!p.hoverFade;
    if(document.activeElement!==rename)rename.value=p.breedNames[cat.id]||'';
    rename.placeholder=cat.name+' 的新名字';
    const focus=document.activeElement,selector=focus?.dataset.pick?'data-pick':focus?.dataset.star?'data-star':null;
    gallery();
    if(selector)document.querySelector('['+selector+'="'+focus.getAttribute(selector)+'"]')?.focus({preventScroll:true});
    $('times').replaceChildren(...p.autoSwapTimes.map(s=>btn(s+'  ×',()=>save({autoSwapTimes:p.autoSwapTimes.filter(t=>t!==s)}))));
    $('targets').replaceChildren(...p.fullscreenTargets.map(a=>btn(a.name+'  ×',()=>save({fullscreenTargets:p.fullscreenTargets.filter(t=>t.id!==a.id)}))));
    refreshUpdate(software.current,software.update);
    if(software.preview){
       currentLabel.textContent='PawDesk · 本地试玩';
       message.textContent='基于 v'+software.current+'，仅供本机体验。';
       const check=updateActions.querySelector('button');if(check)check.disabled=true
    }
 }
 const visibilityState=async()=>{
    visibility.setAttribute('aria-checked',!await invoke('pet_hidden'));
    try{login.setAttribute('aria-checked',(await invoke('autostart_enabled')).enabled)}catch(e){note(e)}
 };
 $('github').onclick=act(()=>invoke('open_link'));
 $('close').onclick=act(()=>getCurrentWindow().close());
 window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.isComposing)getCurrentWindow().close()});
 window.addEventListener('focus',visibilityState);
 await Promise.all([
    listen('update-status',e=>{software.update=e.payload;refreshUpdate(software.current,software.update)}),
    listen('pet-settings',e=>{p=e.payload;refresh()}),
    listen('settings-navigate',e=>goto(e.payload))
 ]);
 await visibilityState();refresh();goto(location.hash.slice(1));
 document.body.dataset.pageReady='true'
})().catch(e=>{console.error(e);if(window.__pawTest)window.__pawTest.fail(e);else {document.getElementById('toast').hidden=false;document.getElementById('toast').textContent=String(e)}});
