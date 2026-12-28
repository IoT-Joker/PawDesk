// Stage units are shared by the artwork, contact points, hit regions and cursor.
(() => {
  const cats=[["black","黑猫","#e2e9dc"],["wangcai","白猫","#dbe5ee"],["siamese","暹罗猫","#e5ebe7"],["tuxedo","奶牛猫","#e6dbd2"],["huangzongzi","黄粽子","#e6e9d5"],["golden","金渐层","#eee3d4"],["silver","银渐层","#e0e6eb"],["ragdoll","布偶猫","#d8e6e2"],["lioncat","狮子猫","#dedce9"],["calico","三花猫","#f5e2cd"],["lihua","狸花猫","#dce7da"],["bengal","豹猫","#eedace"],["amshort","美短虎斑","#dadfe7"],["bluewhite","蓝白猫","#e1e6ed"],["blue","蓝猫","#e4dfed"]].map(([id,name,paper])=>({id,name,paper}));
  const {images}=PawLayers;
  const loaded=new Map();
  const recent=[];
  const bends=new Map();
  const curled=new Map();
  async function load(key){
    if(!images[key])return;
    if(!loaded.has(key)){
      const entry={};
      entry.ready=PawVectors.layer(key,images[key]).then(image=>{entry.image=image})
        .catch(error=>{loaded.delete(key);throw error});
      loaded.set(key,entry);
    }
    return loaded.get(key).ready;
  }
  const prepare=keys=>Promise.all(keys.map(load));
  function prepareCat(id){
    // A handover needs only the outgoing and incoming sets of body layers.
    const seen=recent.indexOf(id);
    if(seen!==-1)recent.splice(seen,1);
    recent.push(id);
    if(recent.length>2){
      const oldest=recent.shift(),prefix=oldest+'-';
      curled.delete(oldest);
      for(const key of loaded.keys())if(key.startsWith(prefix))loaded.delete(key);
    }
    const pieces=prepare(['face','blink','down','leftlook','rightlook','body','tail','chest','left','right'].map(name=>id+'-'+name));
    if(!curled.has(id)){
      const ready=PawVectors.load('paws').then(book=>{
        if(!recent.includes(id))return;
        // Keep the 48 poses of this coat and only the operations they use.
        const poses=book.items[id],ops=[];
        for(const pose of poses)for(const index of pose)ops[index]=book.ops[index];
        curled.set(id,{poses,ops});
      });
      return Promise.all([pieces,ready])
    }
    return pieces
  }
  function trim(id,gear){
    recent.splice(0,recent.length,id);
    for(const key of loaded.keys())if(!key.startsWith(id+'-')&&!gear.includes(key))loaded.delete(key);
    for(const key of curled.keys())if(key!==id)curled.delete(key);
    bends.clear();
    PawVectors.release()
  }
  function bentPaw(book,pose){
    if(!bends.has(pose)){
      const tile=document.createElement('canvas');
      tile.width=200;tile.height=256;
      const c=tile.getContext('2d',{willReadFrequently:true});
      c.setTransform(2,0,0,2,100,32);
      PawVectors.render(c,book,pose);
      if(bends.size>=12)bends.delete(bends.keys().next().value);
      bends.set(pose,tile)
    }
    return bends.get(pose)
  }
  function sprite(c,key){
    const img=loaded.get(key)?.image;
    if(!img){if(images[key])load(key);return false}
    if(!img.width)return false;
    c.drawImage(img,...images[key].rect);return true
  }
  function face(c,id,pose='face',dx=0,dy=0,ears=null,closed=0,expression=null,outfit){
    const key=id+'-'+pose;
    const im=expression||loaded.get(key)?.image;
    if(!im?.width)return;
    if(!ears)c.drawImage(im,...images[key].rect);
    else{
      const [x,y,w,h]=images[key].rect;
      const extent=94-y,split=im.height*extent/h;
      c.drawImage(im,0,split,im.width,im.height-split,x,94,w,h-extent);
      for(let i=0;i<2;i++){
        c.save();c.translate(x+i*w/2,94);c.transform(1,0,-ears[i]/31,1,0,0);
        c.drawImage(im,i*im.width/2,0,im.width/2,split+3*im.height/h,0,-extent,w/2,extent+3);c.restore()
      }
    }
    for(const [x,y,w,h,rotation,shine] of images[key].eyes||[]){
      c.save();c.translate(x,y);c.rotate(rotation);c.scale(1,Math.max(.18,1-closed));
      c.beginPath();c.ellipse(0,0,16,14.4,0,0,2*Math.PI);c.clip();
      c.fillStyle='#151518';c.beginPath();c.ellipse(dx,dy,w,h,0,0,2*Math.PI);c.fill();
      if(shine){c.fillStyle='#faf9f4';c.beginPath();c.arc(dx-1.8,dy-5.8,1.5,0,2*Math.PI);c.fill()}
      c.restore();
    }
    // Apply the same head transform to the accessories, including dance rolls.
    globalThis.PawCloset?.draw(c,id,images[key],outfit)
  }
  async function portrait(canvas,cat){
    canvas.dataset.cat=cat.id;
    await load(cat.id+'-face');
    if(canvas.dataset.cat!==cat.id)return;
    const c=canvas.getContext('2d');c.resetTransform();c.clearRect(0,0,canvas.width,canvas.height);
    const necklace=globalThis.PawCloset?.get(cat.id)?.neck;
    const factor=Math.min(canvas.width/152,canvas.height/(necklace?162:129));
    c.translate(canvas.width/2,canvas.height*.5);c.scale(factor,factor);c.translate(-231,necklace?-139:-123);face(c,cat.id)
  }
  // The paws and shoulders use stage coordinates. Bend the upper arm through
  // a quadratic arc; keep the paw at native size even for very short reaches.
  function limb(c,id,i,p){
    const key=id+(i?'-right':'-left'),im=loaded.get(key)?.image;
    if(!im?.width)return;
    const [sx,sy,w,h]=images[key].rect,anchor=i?265:200;
    const a=anchor+.493*p.body.x,b=211+.493*(p.body.y+p.breath);
    const {x,y}=p.paws[i],dx=x-a,dy=y-b;
    const fold=Math.max(i?p.fold||0:0,p.ready*Math.min(1,Math.max(0,(323-y)/48)));
    const pull=i?0:Math.min(1,p.grip/.85)*Math.max(0,Math.min(1,(-dx-8)/42));
    // A tightly tucked paw doubles back on itself. Select a bent silhouette
    // by reach, then align its two anchors without distorting the outline.
    const book=curled.get(id),sign=i?-1:1;
    if(book&&fold>.18&&pull<.12&&dy>26&&dy<98&&Math.abs(dx)<43){
      const col=Math.max(0,Math.min(2,Math.round((dx*sign-6)/8)));
      const row=Math.max(0,Math.min(7,Math.round((dy-38)/8)));
      const scale=Math.hypot(dx,dy)/Math.hypot(6+col*8,38+row*8);
      c.save();c.translate(a,b);
      c.rotate(Math.atan2(dy,dx)-Math.atan2(38+row*8,sign*(6+col*8)));
      c.scale(scale,scale);
      c.drawImage(bentPaw(book,book.poses[i*24+row*3+col]),-50,-16,100,128);
      c.restore();return
    }
    const radius=.26*Math.sqrt(Math.max(0,9604-(dx*dx+dy*dy)*.25))/Math.max(1,Math.hypot(dx,dy));
    const bendX=(i?1:-1)*(4+20*fold)*(1-pull)-dy*radius*pull;
    const bendY=(9+27*fold)*(1-pull)+dx*radius*pull;
    const len=Math.hypot(dx,dy);
    const n=fold>.1||pull>.1?16:8;
    const tip=Math.min(19,.38*len),last=1-tip/Math.max(len,1);
    const split=Math.round(im.height*(323-tip-sy)/h);
    let ax=a,ay=b;
    for(let k=1;k<=n+1;k++){
      const t=k>n?1:k*last/n,m=2*(1-t)*t;
      const bx=a+t*dx+m*bendX,by=b+t*dy+m*bendY;
      const offset=Math.round((k-1)*split/n),end=k<=n?Math.round(k*split/n):im.height;
      const span=Math.hypot(bx-ax,by-ay)+(k>n?sy+h-323:0);
      c.save();c.translate(ax,ay);c.rotate(Math.atan2(ax-bx,by-ay));
      c.drawImage(im,0,offset,im.width,end-offset,sx-anchor,-.6,w,span+1.1);
      c.restore();ax=bx;ay=by
    }
  }
  function torso(c,key,p){
    const img=loaded.get(key)?.image;
    if(!img?.width)return;
    if(Math.abs(p.body.x)+Math.abs(p.body.y)<.9){sprite(c,key);return}
    const [x,y,w,h]=images[key].rect;
    const offset=t=>{
      const f=Math.min(1,Math.max(0,(312-t)/186)),u=Math.max(0,Math.min(1,(211-t)/63));
      const neck=u*u*(3-2*u);
      const weight=f*(.8+.2*f)*(1-neck);
      return [p.body.x*weight+(p.head.x+1.35*p.turn)*neck,
        (p.body.y+p.breath)*weight+(p.head.y+p.breath+.65*p.gaze.y)*neck]
    };
    // Fit the spine with sheared bands. All joins are aligned to whole
    // device rows, including at fractional scales and in mirror mode.
    const m=c.getTransform(),n=Math.ceil(h/6);
    c.save();
    let [u,v]=offset(y),top=m.f+m.d*(y+v);
    for(let k=0;k<n;k++){
      const b=y+h*(k+1)/n,[du,dv]=offset(b),bottom=m.f+m.d*(b+dv);
      const pixels=bottom-top,first=Math.round(top),last=Math.round(bottom);
      if(last>first){
        const shear=(du-u)/pixels;
        c.setTransform(m.a,0,m.a*shear,1,m.e+m.a*(u-top*shear),0);
        const from=(k+(first-top)/pixels)*img.height/n;
        c.drawImage(img,0,Math.max(0,from),img.width,(last-first)*img.height/n/pixels,
                    x,first,w,last-first)
      }
      u=du;top=bottom
    }
    c.restore()
  }
  function rear(c,id,p){
    c.save();c.translate(284,288);c.rotate(p.tail*.014+p.tip*.006);c.translate(-284,-288);
    sprite(c,id+'-tail');c.restore();torso(c,id+'-body',p)
  }
  function front(c,id,p,outfit){
    limb(c,id,0,p);limb(c,id,1,p);
    torso(c,id+'-chest',p);
    const look=p.yaw<-.165?'leftlook':p.yaw>.165?'rightlook':'face';
    const pose=p.closed>.69?'blink':p.ready>.58||p.pitch>.15?'down':look;
    c.save();
    c.translate(p.head.x+1.35*p.turn,p.head.y+.65*p.gaze.y+p.breath);
    c.translate(231,126);c.rotate(p.yaw*.055);c.translate(-231,-126);
    face(c,id,pose,p.gaze.x,p.gaze.y,p.ears,p.closed,null,outfit);
    c.restore()
  }
  window.PawArt={cats,prepare,prepareCat,trim,sprite,face,portrait,rear,front,torso,limb};
})();
