// Key bubbles use a compact version of each coat. All geometry is in bubble units.
'use strict';
(() => {
  const coats={
    black:       {fur:'#19171b',edge:'#37313b',eyes:'#e5f672',ink:'#fffdf5'},
    wangcai:     {fur:'#faf8f4',edge:'#82756e',eyes:'#78c8ff',right:'#f0b84a',ear:'#f2b5be'},
    siamese:     {fur:'#eee2cf',edge:'#674f41',eyes:'#69d1ff',mask:'#544035',ear:'#91735d'},
    tuxedo:      {fur:'#19171b',edge:'#37313b',eyes:'#a8c973',bib:'#f8f6f0'},
    huangzongzi: {fur:'#d79754',edge:'#8c603d',eyes:'#bec970',stripe:'#a45927',bib:'#fff4df',ear:'#f2ba8d'},
    golden:      {fur:'#efad58',edge:'#82532f',eyes:'#82c7a0',tip:'#a56332',bib:'#ffebc0',ear:'#ecb19c'},
    silver:      {fur:'#dadddf',edge:'#535965',eyes:'#79c4ab',tip:'#838b9a',bib:'#fbfcff',ear:'#e7b4b9'},
    ragdoll:     {fur:'#faf8f4',edge:'#77685a',eyes:'#4fa6f2',mask:'#8e7967',ear:'#e6c3b7',ruff:true},
    lioncat:     {fur:'#ffffff',edge:'#78869a',eyes:'#86c9f5',right:'#e5be64',ear:'#f5b6c4',ruff:true},
    calico:      {fur:'#faf7f2',edge:'#72635c',eyes:'#e8b243',ear:'#f1baba'},
    lihua:       {fur:'#a89e8d',edge:'#514c42',eyes:'#b4c17d',stripe:'#332e25',ear:'#c59686'},
    bengal:      {fur:'#d4a46c',edge:'#633c25',eyes:'#89bc87',stripe:'#60381e',bib:'#f5deb6',ear:'#e5aa92'},
    amshort:     {fur:'#dce1e7',edge:'#555e70',eyes:'#b8c864',stripe:'#3a404a',bib:'#f3f5f8',ear:'#e3b8bc'},
    bluewhite:   {fur:'#717986',edge:'#424959',eyes:'#f5a732',bib:'#faf8f5',ear:'#a7a5ad'},
    blue:        {fur:'#545e6e',edge:'#323945',eyes:'#ffa52f',ink:'#fffdf5',ear:'#92929e'}
  };

  // Cache only the unlettered silhouettes of the current cat. Never cache input text.
  const tiles=new Map();
  let coat;
  function paint(id,r){
    const {fur,edge,eyes,right,mask,ear,tip,bib,stripe,ruff,ink}=coats[id];
    const tile=document.createElement('canvas');
    tile.width=(r+3)*6;tile.height=144;
    const c=tile.getContext('2d');
    c.setTransform(3,0,0,3,tile.width/2,72);
    c.lineJoin=c.lineCap='round';
    function fill(color,d){
      c.fillStyle=color;c.fill(new Path2D(d))
    }
    function oval(color,x,y,w,h,angle=0){
      c.beginPath();c.ellipse(x,y,w,h,angle,0,2*Math.PI);c.fillStyle=color;c.fill()
    }
    const eye=8+(r-21)*.21, point=r-5;
    // The ear tips belong to the outline so they stay distinct against a dark desktop.
    const shape=new Path2D(`M${13-r} -17 Q0 -21 ${r-13} -17
      L${point-2} -22 Q${point} -24 ${point+1} -21 L${r-2} -10
      Q${r} -6 ${r} -2 ${ruff?'l1 3 -3 1 1.6 3 -3 0':''}
      C${ruff?r-5:r} ${ruff?14:11} ${r*.56} 21 0 21
      C${-r*.56} 21 ${ruff?5-r:-r} ${ruff?14:11} ${ruff?3.4-r:-r} ${ruff?5:-2}
      ${ruff?'l3 0 -1.6 -3 3 -1 -1 -3':''}
      Q${-r} -6 ${2-r} -10 L${-point-1} -21 Q${-point} -24 ${2-point} -22 Z`);
    c.strokeStyle='#fffdf4';c.lineWidth=3.6;c.stroke(shape);
    c.fillStyle=fur;c.fill(shape);
    c.save();c.clip(shape);
    if(tip){
      const crown=c.createLinearGradient(0,-21,0,-8);
      crown.addColorStop(0,tip);crown.addColorStop(1,fur);
      c.fillStyle=crown;c.fillRect(-r,-24,2*r,16)
    }
    if(id==='siamese')oval(mask,0,-8,eye+7.5,8);
    if(bib){
      const blaze=id==='tuxedo'||id==='bluewhite';
      const high=blaze?-16:tip?-4:-1;
      fill(bib,`M0 ${high} C4 ${high+3} 3 -2 ${r-1} 1 L${r} 23 H${-r} L${1-r} 1 C-3 -2 -4 ${high+3} 0 ${high}`)
    }
    for(const dir of [-1,1]){
      c.save();c.scale(dir,1);
      if(mask||id==='calico'){
        const color=mask||(dir===1?'#292528':'#e38c3e');
        fill(color,`M${r+1} -24 H${id==='siamese'?r-11:1} Q${id==='siamese'?r-14:0} -3 ${r+2} -2 Z`);
        if(id==='ragdoll')oval(color,eye+1,-7.6,7.6,7.4);
        if(id==='calico')oval(dir===1?'#e38c3e':'#292528',r-1,9,5.5,6)
      }
      if(ear)fill(ear,`M${point} -19.6 L${point+1.6} -12.8 L${point-4} -15.8 Z`);
      if(stripe){
        fill(stripe,'M1 -20 L4.6 -20 Q4.7 -14 2 -12 Z M6 -19 L10 -19 Q10 -16 6 -13 Z');
        c.translate(r,0);
        fill(stripe,'M1 -5 Q-3 -2 -8 -2 Q-4 1 1 -1 Z M0 1 L-7 2 Q-4 5 0 4 Z');
        if(id==='bengal'){
          oval(stripe,-5.3,7,2.4,1.8,-.4);oval(stripe,-7.8,12,2,1.5)
        }else fill(stripe,'M-1 7 L-8 7 Q-6 10 -1 11 Z');
        c.translate(-r,0)
      }
      if(!stripe){
        c.strokeStyle=ink?'#ffffffa0':edge+'a6';c.lineWidth=.95;
        c.stroke(new Path2D(`M${r-7} 0 l4.6 -1 M${r-7} 2 l4.2 1`))
      }
      oval(dir>0&&right||eyes,eye,-7.1,4.95,4.65);
      oval('#1b1920',eye,-7,1.8,3.48,-.1);
      if(tip||id==='lihua'||id==='bengal'||id==='amshort')oval('#fffdf5',eye-.6*dir,-8.7,.69,.69);
      c.restore()
    }
    if(!ink)fill(id==='siamese'?'#f6dfce':'#c37272','M-1.6 -2.1 Q0 -2.7 1.6 -2.1 Q0 .6 -1.6 -2.1');
    fill(ink?'#08071040':'#4b302215',`M${-r} 3 Q0 32 ${r} 3 V22 H${-r} Z`);
    c.restore();
    c.strokeStyle=edge;c.lineWidth=1.35;c.stroke(shape);
    return tile
  }

  // Spread adjacent keys from the same input frame around their original centre.
  function chord(c,items,index,factor,left,right){
    const group=[];
    for(let i=index;i<items.length&&items[i].at===items[index].at;i++){
      const b=items[i],m=c.measureText(b.label);
      const r=21+4*Math.max(0,Math.ceil((m.width-20)/8));
      const baseline=8+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2;
      b.ball={x:(b.x-230)/factor,r,baseline};
      group.push(b.ball)
    }
    group.sort((a,b)=>a.x-b.x);
    for(let i=0;i<group.length;){
      const first=group[i];
      let end=i,last=first,w=2*first.r;
      while(end+1<group.length){
        const next=group[end+1];
        if(next.x-last.x>=last.r+next.r+5)break;
        w+=next.r*2+5;last=next;end++
      }
      let x=Math.max(left+3,Math.min(right-3-w,(first.x-first.r+last.x+last.r-w)/2));
      for(;i<=end;i++){
        const b=group[i];b.x=x+b.r;x+=2*b.r+5
      }
    }
    return index+group.length
  }

  // Place once on entry. All bubbles rise at the same speed, so an older one
  // expiring never makes its neighbours jump back over the keys.
  function place(x,y,r,left,right,others){
    const lo=left+r+3,hi=right-r-3;
    if(hi<lo)return {x:(left+right)/2,y};
    const anchor=Math.min(hi,Math.max(lo,x));
    // Check below the ears of the row above before using another row.
    while(others.length){
      const row=others.filter(b=>Math.abs(b.y-y)<47);
      if(!row.length)break;
      const slots=[anchor];
      for(const b of row){
        const gap=b.r+r+5;
        slots.push(b.x-gap,b.x+gap)
      }
      let best;
      for(const v of slots){
        if(v<lo||v>hi||row.some(b=>Math.abs(v-b.x)<b.r+r+4.5))continue;
        if(best===undefined||Math.abs(v-x)<Math.abs(best-x))best=v
      }
      if(best!==undefined)return {x:best,y}
      y=Math.min(...row.map(b=>b.y))-48
    }
    return {x:anchor,y}
  }

  function draw(c,items,now,id,scale,mirror,less,width){
    if(!items.length)return;
    if(coat!==id){tiles.clear();coat=id}
    const unit=Math.max(.64,scale),factor=unit/scale;
    const left=-(mirror?width-230:230)/unit,right=left+width/unit;
    const speed=less?0:.065/factor;
    let prepared=0;
    c.save();c.translate(230,405);c.scale(factor,factor);
    c.font='bold 16px "Segoe UI","Microsoft YaHei UI",sans-serif';
    c.textAlign='center';c.textBaseline='alphabetic';
    for(const [i,b] of items.entries()){
      const age=now-b.at;
      if(age<0||age>=b.life)continue;
      if(!b.ball||b.ball.scale!==scale||b.ball.left!==left||b.ball.right!==right||b.ball.speed!==speed){
        if(i>=prepared)prepared=chord(c,items,i,factor,left,right);
        const others=items.slice(0,i).filter(o=>o.ball&&now-o.at<o.life)
          .map(o=>({x:o.ball.x,y:o.ball.y-(now-o.at)*speed,r:o.ball.r}));
        const pos=place(b.ball.x,(b.y+24-405)/factor-22-age*speed,b.ball.r,left,right,others);
        Object.assign(b.ball,{x:pos.x,y:pos.y+age*speed,scale,left,right,speed})
      }
      const {x,y,r,baseline}=b.ball;
      if(!tiles.has(r))tiles.set(r,paint(id,r));
      c.save();c.globalAlpha*=Math.min(1,age/100)*Math.min(1,(b.life-age)*.003);
      c.translate(x,y-age*speed);
      c.drawImage(tiles.get(r),-r-3,-24,2*r+6,48);
      if(mirror)c.scale(-1,1);
      c.fillStyle=coats[id].ink||'#282129';c.fillText(b.label,0,baseline);
      c.restore()
    }
    c.restore()
  }
  window.PawBubbles={draw,trim:()=>tiles.clear()};
})();
