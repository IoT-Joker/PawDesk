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
 const icons={
    general:'M4 13V5h7v8zM15 5h5v4h-5zM4 17h7v3H4zM15 13h5v7h-5z',
    cats:'M3 12L4 3l5 4h6l5-4 1 9q2 9-9 9T3 12M8 12v1m8-1v1m-6 3q2 2 4 0',
    input:'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8',
    desktop:'M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM12 17v4M8 21h8',
    timer:'M12 8v5l4 2M12 3a9 9 0 1 1-6.4 2.6M2 3v5h5',
    update:'M12 17V3m0 0L7 8m5-5 5 5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
    dj:'M3 10v4M7 6v12M12 2v20m5-15v10m4-7v4',
    game:'M6 6h12q3 0 4 12q0 3-3 1l-3-3H8l-3 3q-3 2-3-1Q3 6 6 6ZM6 11h4M8 9v4m8-1h.1m2-2h.1',
 };
 const icon=id=>{
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');p.setAttribute('d',icons[id]);svg.append(p);return svg
 };
 const sections={general:'我的桌宠',cats:'猫咪图鉴',input:'键鼠互动',desktop:'桌面行为',timer:'轮换计划',update:'版本与更新'};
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
   s.oninput=()=>value.textContent=s.value+'%';s.onchange=act(()=>save({[id]:Number(s.value)/unit}));
   return row(label,'',s,value)
 };
 const label=cat=>p.breedNames[cat.id]||cat.name;
 const art=(w,h)=>create('canvas',{width:w,height:h,'aria-hidden':true});
 const hero=art(304,246);
 const modes=create('div',{id:'mode'});
 for(const [mode,text] of [['desk','键盘鼠标'],['game','手柄模式'],['dj','音乐律动']]){
    const b=btn(text,()=>save({workMode:mode}),'mode',{'data-mode':mode});
    b.prepend(icon(mode==='desk'?'input':mode));modes.append(b)
 }
 pages.general.append(create('div',{className:'habitat'},create('div',{},create('h3',{id:'name'}),create('p',{id:'subtitle'}),btn('换只猫咪  →',()=>goto('cats'))),hero),
   title('互动模式'),modes,create('p',{id:'mode-hint'}),
   title('常用设置'),range('scale','桌宠大小',40,140,100),toggle('alwaysOnTop','保持置顶'),
   toggle('paused','暂停互动','停止键鼠、手柄和音频响应。'),
   toggle('privacyMode','隐私模式','共享屏幕时隐藏具体按键和气泡，仅显示匿名轻拍。'),
   select('gamepadStyle','手柄外观',{classic:'深色手柄',snow:'浅色手柄',arcade:'街机面板'}));
 const filter=create('input',{type:'text',id:'filter',placeholder:'搜索猫咪名字','aria-label':'搜索猫咪'});
 const rename=create('input',{type:'text',maxlength:16,id:'alias',placeholder:'给猫咪起个名字','aria-label':'给当前猫咪改名'});
 const saveName=()=>save({breedNames:{[p.breed]:rename.value.trim()}});
 rename.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)act(saveName)()};
 pages.cats.append(group(filter,btn('★ 只看收藏',()=>{only=!only;gallery()},'',{id:'onlyFav'})),
   create('div',{id:'cards'}),group(rename,btn('保存名字',saveName,'primary'),btn('恢复原名',()=>save({breedNames:{[p.breed]:''}}),'ghost')),
   toggle('handoverAnimation','切换时播放双猫交接动画'),toggle('handoverSound','换猫时播放猫叫','只在双猫交接动画中播放。'));
 filter.oninput=()=>gallery();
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
       const star=btn(starred?'★':'☆',()=>save({favoriteBreeds:starred?fav.filter(x=>x!==cat.id):[cat.id,...fav]}),'star',
         {'data-star':cat.id,'aria-label':(starred?'取消收藏':'收藏')+name,'aria-pressed':starred});
       box.append(create('div',{className:'cat'},pick,star))
    }
    if(!box.children.length){const empty=tip(only?'还没有收藏。点击猫咪头像旁的星星即可收藏。':'没有找到这只猫，试试其他名字。');empty.style.gridColumn='1/-1';box.append(empty)}
 }
 pages.input.append(title('键盘反馈'),toggle('followKeycaps','全局键位跟随','在其他窗口输入时，猫爪移到对应位置。关闭后只显示轻拍。'),
    toggle('showKeyBubbles','显示按键气泡','关闭气泡后，爪子的位置仍会显示按键。'),toggle('showKeyLabels','显示键帽文字'),
    toggle('showNumpad','数字小键盘'),select('keyboardLayout','键盘布局',{auto:'跟随系统',us:'美式 QWERTY',gb:'英式 QWERTY',es:'西班牙语',ja:'日语',fr:'法式 AZERTY',de:'德式 QWERTZ',ru:'俄语',uk:'乌克兰语',ko:'韩语'}),
    toggle('mirrorMode','左右镜像'),toggle('reducedMotion','减少动画'),
    title('按键音效'),toggle('keyboardSound','键盘音效'),select('keyboardTone','键盘音色',{'mx-blue':'青轴','mx-clear':'白轴',mahjong:'麻将'}),range('keyboardVolume','键盘音量',0,100),
    toggle('mouseSound','鼠标音效'),select('mouseTone','鼠标音色',{crisp:'清脆',g502:'G502'}),range('mouseVolume','鼠标音量',0,100),
    tip('按键只用于当前画面，不记录输入历史。系统标记的密码框会隐藏键位。部分网页或自绘输入框可能没有标记，输入敏感信息前请开启隐私模式。'));
 const login=switchBtn('login','登录时启动',async()=>{const r=await invoke('set_autostart',{enabled:$('login').getAttribute('aria-checked')!=='true'});login.setAttribute('aria-checked',r.enabled)});
 const visibility=switchBtn('visible','显示猫咪',async()=>{const hidden=await invoke('pet_hidden');await invoke('set_pet_hidden',{hidden:!hidden});visibility.setAttribute('aria-checked',hidden)});
 pages.desktop.append(row('显示猫咪','隐藏时可以从任务栏托盘找回。',visibility),row('登录时启动','只对当前 Windows 账号生效。',login),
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
 pages.update.append(create('div',{id:'updateBox'},create('img',{src:'mark.png',alt:''}),create('div',{className:'space'},currentLabel,message,progress,updateActions)),
    title('更新方式'),toggle('autoUpdate','自动更新','启动时先更新再显示桌宠。运行中每 6 小时后台检查，不会强制重启。'),
    title('关于 PawDesk'),create('p',{},'猫爪桌面 · Windows x64 · 猫咪、外设及音效来自 Chingyim 的 Clack Clack'),create('p',{id:'updateSources'},'优先从 GitHub 检查更新。清单使用 Ed25519 验签，程序文件核对大小与 SHA-256。'),
    group(btn('查看 GitHub 仓库',()=>invoke('open_link'))),
    tip('更新不会安装系统服务，也不会上传按键、声音或你的偏好。若网络不可用，现有版本可继续运行。'));
 const refreshUpdate=(version,u)=>{
   currentLabel.textContent='PawDesk  '+version;
   progress.hidden=u?.state!=='downloading';updateActions.replaceChildren();
   $('nav-update').classList.toggle('update-dot',u?.state==='ready');
   if(u?.state==='ready'){
      message.textContent='v'+u.version+' 已校验。'+(p.autoUpdate?'下次启动会自动切换。':'点击按钮后切换。')+(u.notes?'\n'+u.notes:'');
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
 $('version').textContent='PawDesk   v'+software.current;
 function refresh(){
    const cat=cats.find(c=>c.id===p.breed)||cats[0];
    portrait(hero,cat);$('name').textContent=label(cat);
    $('subtitle').textContent=p.paused?'互动已暂停':p.privacyMode?'隐私模式已开启':'双击猫咪打开设置，拖动调整位置';
    document.querySelector('.habitat').style.backgroundColor=cat.paper;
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
    gallery();
    $('times').replaceChildren(...p.autoSwapTimes.map(s=>btn(s+'  ×',()=>save({autoSwapTimes:p.autoSwapTimes.filter(t=>t!==s)}))));
    $('targets').replaceChildren(...p.fullscreenTargets.map(a=>btn(a.name+'  ×',()=>save({fullscreenTargets:p.fullscreenTargets.filter(t=>t.id!==a.id)}))));
    refreshUpdate(software.current,software.update)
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
