// Rebuild the embedded device layers with: node tools/draw-gear.cjs
// All caps, sticks and buttons are anchored to the same rig as the pet.
'use strict';
const fs=require('node:fs'),path=require('node:path');
if(!global.window)global.window={};
require('../web/layers.js');
const {images,keys,game}=window.PawLayers;
const book={ops:[],items:{}},index=new Map();
const ink='#312d51',deep='#23203c',grape='#7160c7',lilac='#b5acfa',cream='#fff9ea';
const orange='#ff9259',pink='#ffbdb0',mint='#80dfc5',lemon='#ffe28f';
let layer;
function op(...row){
  const code=JSON.stringify(row,(_,v)=>typeof v==='number'?Math.round(v*100)/100:v);
  if(!index.has(code)){index.set(code,book.ops.length);book.ops.push(JSON.parse(code))}
  layer.push(index.get(code))
}
function finish(shape,fill,edge,width){
  if(fill){op('=fillStyle',fill);op('fill',...shape)}
  if(edge){op('=strokeStyle',edge);op('=lineWidth',width);op('stroke',...shape)}
}
function svg(d,fill,edge,width=1.6){finish([['svg',d]],fill,edge,width)}
function oval(x,y,a,b,fill,edge,width=1.6,angle=0){
  op('beginPath');op('ellipse',x,y,a,b,angle,0,2*Math.PI);finish([],fill,edge,width)
}
function box(x,y,w,h,r,fill,edge,width=1.6){
  r=Math.min(r,w/2,h/2);
  const u=x+w,v=y+h;
  finish([['path',['moveTo',x+r,y],['arcTo',u,y,u,v,r],['arcTo',u,v,x,v,r],
    ['arcTo',x,v,x,y,r],['arcTo',x,y,u,y,r],['closePath']]],fill,edge,width)
}
function shift(x,y,fn){
  op('save');op('translate',x,y);fn();op('restore')
}
const grad=(y,h,a,b)=>['linear',[0,y,0,y+h],0,a,1,b];
function paw(x,y,s,col){
  shift(x,y,()=>{
    op('scale',s,s);
    svg('M-6 2C-2-5 2-5 6 2Q10 9 0 7Q-10 9-6 2',col);
    for(const i of [-1.5,-.5,.5,1.5])oval(i*5,-7+Math.abs(i)*2.4,1.94,2.95,col,null,0,i*.37)
  })
}
function keyLabel(text,x,y,w,h,mirror){
  op('save');op('translate',x,y);op('scale',mirror?-1:1,.84);
  op('=font','bold '+(h<4?3.1:text.length>2?4.8:5.9)+'px "Segoe UI", "Microsoft YaHei UI", sans-serif');
  op('fillText',text,0,.18,w-1.5);op('restore')
}
function board(name){
  const plain=name.endsWith('-plain'),mirror=name.endsWith('-mirror'),pad=name.includes('-pad');
  const slots=keys[name.replace(/-(plain|mirror)$/,'')];
  const [x,,w]=images[name].rect,l=Math.round(x)+2,r=Math.floor(x+w)-2,k=pad?17:14;
  const shell='M'+(l+k+5)+' 333.6H'+(r-k-5)+'Q'+(r-k)+' 333.6 '+(r-k+2)+' 339L'+(r-1)+' 375Q'+(r+1)+' 383 '+(r-9)+' 383H'+(l+9)+'Q'+(l-1)+' 383 '+(l+1)+' 375L'+(l+k-2)+' 339Q'+(l+k)+' 333.6 '+(l+k+5)+' 333.6Z';
  shift(0,7,()=>svg(shell,ink,deep,2.6));
  shift(0,4.2,()=>svg(shell,grape,ink,1.2));
  svg(shell,grad(334,45,'#655b9b','#8d82c9'),ink,2.5);
  box(l+18,380,w-42,1.8,.9,'#d4caff');
  box((l+r)/2-15,384,30,4,2,deep);
  for(let i=-1;i<=1;i++)oval((l+r)/2+6*i,386,1.7,1.1,[mint,cream,orange][i+1]);
  for(let i=0;i<3;i++)box(r-41+i*5,384,2.6,2.8,1,lilac);
  op('=textAlign','center');op('=textBaseline','middle');
  const sorted=slots.map((v,i)=>v&&[...v,i]).filter(Boolean).sort((a,b)=>a[1]-b[1]);
  for(const [cx,cy,cw,ch,text,i] of sorted){
    const bright=[0,27,54,70].includes(i);
    const accent=i>=74&&i<=77||i===28||i===41||i===55||i===66;
    const mod=i<14||i>=67&&i<74||i>77&&cy>368;
    const fill=bright?orange:accent?mint:mod?'#ddd8ff':cream;
    const rim=bright?'#c95042':accent?'#47a994':mod?'#a89de0':'#d3bfd2';
    const a=cx-cw*.5,b=cy-ch*.5,depth=ch<4?.6:1.48;
    box(a,b+depth,cw,ch,1.65,rim,ink,.68);
    box(a,b,cw,ch-.28,1.64,fill);
    box(a+1.5,b+.23,cw-3,.62,.31,'#ffffff99');
    if(!plain&&text){
      op('=fillStyle',ink);
      keyLabel(text,cx,cy,cw,ch,mirror)
    }
  }
}
function mouse(id){
  const active=key=>id==='mouse-Mouse'+key;
  shift(95,348,()=>{
    op('rotate',.34);
    const body='M-15 4Q-15-18 0-18Q15-18 15 4Q15 17 0 17Q-15 17-15 4Z';
    shift(0,3,()=>svg(body,grape,ink,2));
    svg(body,grad(-17,34,cream,'#e1dafe'),ink,2);
    for(const [side,key] of [[1,'Left'],[-1,'Right']]){
      op('save');op('scale',side,1);
      svg('M.6 1V15.8Q14 15.8 13.8 4V1Z',active(key)?orange:'#fffbee');
      op('restore')
    }
    svg('M-14 1H14M0 1V16',null,ink,1.2);
    box(-3,-1,6,10,3,active('Middle')?mint:orange,ink,1.2);
    for(const y of [1,3,5])box(-1.6,y,3.2,.75,.3,'#ffffffad');
    for(const [i,key] of ['Forward','Back'].entries())box(13,-7+i*5,3,4,1.5,active(key)?orange:lilac,ink,.92);
    paw(0,-8.8,.54,grape)
  })
}
function button(x,y,r,fill,symbol=''){
  oval(x,y+2,r+.6,r*.84,deep,deep,1.3);
  oval(x,y,r,r*.84,fill,ink,1.4);
  oval(x-r*.32,y-r*.47,r*.32,r*.12,'#ffffffba',null,0,-.21);
  if(symbol)shift(x,y,()=>{
    op('scale',r/8,r/8);
    if(symbol==='B')oval(0,.4,2.9,2.7,null,ink,1.6);
    else svg({A:'M-3 2.8L0-2.4 3 2.8Z',X:'M-2.4-2L2.4 2.8M2.4-2L-2.4 2.8',Y:'M-2.5-2H2.5V2.8H-2.5Z'}[symbol],null,ink,1.45)
  })
}
function stick({x,y},fill){
  oval(x,y+3,18,14,deep,ink,2);oval(x,y,15,12,fill,ink,1.6);
  oval(x,y-2,12,9.6,ink,'#ffffff88',1.2);oval(x,y-2,8.7,7,'#534d7c',deep,1);
  svg('M'+(x-7)+' '+(y-4)+'q6-7 14 0',null,'#ffffff88',1.2)
}
function pad(style){
  const p=game[style],snow=style==='snow';
  const surface=snow?cream:'#6359a4',panel=snow?'#d4ccfa':'#484174';
  const shape='M100 332Q111 296 140 306L184 325Q231 313 278 325L322 306Q351 296 362 332L386 422Q394 458 364 451Q351 449 312 410Q231 422 150 410Q111 449 98 451Q68 458 76 422Z';
  shift(0,10,()=>svg(shape,deep,ink,3.3));
  shift(0,6,()=>svg(shape,snow?'#b2a3eb':grape,ink,2));
  svg(shape,grad(305,140,snow?'#fffef8':'#9282dc',surface),ink,3.5);
  svg('M92 374L105 332Q115 303 141 311L183 330Q231 318 279 330L321 311Q347 303 357 332L370 374',null,'#ffffff80',3);
  for(const flip of [-1,1])shift(231,0,()=>{
    op('scale',flip,1);
    svg('M96 316Q131 294 140 348L154 425Q156 451 135 440L95 402Q67 371 96 316Z',panel);
    for(let i=0;i<3;i++)for(let j=0;j<3;j++)oval(123+6*i+2*j,403+6*j,1.55,1.35,snow?'#857db6':lilac);
    svg('M69 318L85 311Q90 305 95 308L73 323Z',orange,ink,1.4)
  });
  for(const side of ['l','r']){
    const {x,y}=p[side+'b'];
    box(x-18,y+5,36,13,5,snow?grape:deep,ink,1.8);
    box(x-20,y-5,40,11,5,orange,ink,1.8);
    stick(p[side+'Stick'],snow?lilac:mint)
  }
  const d=p.dpad;
  shift(d.x,d.y,()=>{
    if(!snow)op('scale',.71,.78);
    const plus='M-6-15H6V-6H17V6H6V15H-6V6H-17V-6H-6Z';
    shift(0,2,()=>svg(plus,ink,ink,2));
    svg(plus,snow?grape:cream,ink,2);
    oval(0,0,3.5,3,snow?lilac:'#d4cdee')
  });
  for(const [i,s] of [...'ABXY'].entries()){
    const a=p['btn'+s];button(a.x,a.y,7.8,[mint,orange,pink,lemon][i],s)
  }
  for(const k of ['view','menu','share']){
    const {x,y}=p[k];box(x-7,y-3.6,14,7.2,3.6,snow?lilac:deep,ink,1);
    box(x-3,y-1,6,2,1,snow?ink:cream)
  }
  const {x,y}=p.guide;oval(x,y,15,13,orange,ink,2.2);paw(x,y,.97,ink);
  for(let i=0;i<5;i++)box(213+i*8,400,5,3,2,i===2?orange:snow?grape:lilac)
}
function arcade(){
  const p=game.arcade;
  const shell='M68 317H394Q402 317 405 325L432 433Q434 447 420 447H42Q28 447 30 433L57 325Q60 317 68 317Z';
  shift(0,16,()=>svg(shell,ink,deep,3.5));
  shift(0,10,()=>svg(shell,grape,ink,2));
  svg(shell,grad(320,120,'#fff9ea','#eadffd'),ink,3);
  svg('M63 329L38 429M398 329L423 429',null,'#ffffffcc',3);
  for(const y of [454,458])box(89,y,284,1.7,1,lilac);
  box(202,408,61,25,11,ink);paw(232,421,1.15,orange);
  for(const k of ['view','menu','lStick','rStick','guide','share','dpadUp']){
    const {x,y}=p[k];button(x,y,7.5,k==='guide'?orange:lilac)
  }
  for(const [i,s] of ['lt','rt','btnB','btnA','lb','rb','btnY','btnX'].entries()){
    const {x,y}=p[s];button(x,y,11,[mint,lemon,pink,orange][i%4],s[3])
  }
  oval(306,375,47,24,grape,ink,2);oval(306,374,32,15,lilac,ink,2);
  oval(306,372,17,10,deep);
  box(300,342,12,32,5,cream,ink,2.6);
  oval(306,340,22,20,'#ec6b43',ink,2.8);oval(307,336,18,16,orange);
  oval(299,331,6,3.6,cream,null,0,-.52);
  for(let i=0;i<5;i++)box(280+11*i,415,7,5,2,grape)
}
function deck(lit){
  const shell='M67 322H395Q406 322 410 334L438 424Q441 438 425 438H37Q21 438 24 424L52 334Q56 322 67 322Z';
  shift(0,15,()=>svg(shell,deep,ink,3));
  shift(0,10,()=>svg(shell,grape,ink,2.8));
  svg(shell,grad(322,114,'#9185d9','#584f90'),ink,3);
  svg('M49 361L57 335Q60 327 70 327H392Q402 327 405 335L413 361',null,'#d8d0ff',2.5);
  for(const [i,x] of [120,340].entries()){
    const accent=i?orange:mint;
    oval(x,391,65,38,ink,deep,2);
    oval(x,387,64,37,lit?accent:lilac,ink,2);
    oval(x,386,58,33,deep,ink,1.5);
    for(let r=24;r<57;r+=6)oval(x,386,r,r*.55,null,'#59517c',1.1);
    oval(x,386,21,12,accent);paw(x,386,.88,ink);
    for(const s of [-1,1])shift(x,386,()=>{
      op('scale',s,s);svg('M-39-19L-21-9L-31 2L-56 2Q-55-10-39-19','#ffffff27')
    });
    for(let k=0;k<8;k++){
      const a=231+178*((i ? .394 : -.716)+(k%4)*.104),b=336+(k<4?0:10);
      box(a-8,b,16,7,2,lit?[mint,orange,lemon,pink][(k+i)%4]:k%4===0?accent:cream,ink,1.2)
    }
    for(let j=0;j<3;j++)box(x-23+17*j,442,12,5,2,j===1?accent:lilac);
    for(let j=0;j<3;j++)button(i?409+j*2:53-j*2,374+j*16,5.8,j===1?accent:cream)
  }
  box(193,332,76,95,11,ink,deep,1.8);
  for(const [i,x] of [205,257].entries()){
    for(let j=0;j<3;j++)button(x,345+j*21,6,i?orange:mint)
  }
  box(218,340,26,43,5,deep);
  for(let j=0;j<7;j++)for(const x of [222,233])box(x,346+j*4.6,7,3,1,lit?(j<2?orange:mint):'#554e7c');
  box(203,408,56,5,2,deep);box(226,402,11,16,3,cream,ink,1);
  for(const x of [217,230,243])box(x,389,7,6,2,lilac);
  paw(231,445,.82,cream)
}
for(const [name,meta] of Object.entries(images)){
  if(!meta.src.startsWith('gear/'))continue;
  layer=book.items[name]=[];
  if(name.startsWith('board-'))board(name);
  else if(name.startsWith('mouse-'))mouse(name);
  else if(name==='pad-arcade')arcade();
  else if(name.startsWith('pad-'))pad(name.slice(4));
  else if(name==='dj'||name==='dj-lit')deck(name==='dj-lit');
  else throw new Error('Unknown device '+name)
}
module.exports=book;
if(require.main===module)fs.writeFileSync(path.join(__dirname,'../web/vectors/gear.json'),JSON.stringify(book)+'\n');
