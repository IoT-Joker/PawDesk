// Stage units are shared by the artwork, contact points, hit regions and cursor.
(() => {
  const cats=[["black","黑猫","#e2e9dc"],["wangcai","白猫","#dbe5ee"],["siamese","暹罗猫","#e5ebe7"],["tuxedo","奶牛猫","#e6dbd2"],["huangzongzi","黄粽子","#e6e9d5"],["golden","金渐层","#eee3d4"],["silver","银渐层","#e0e6eb"],["ragdoll","布偶猫","#d8e6e2"],["lioncat","狮子猫","#dedce9"],["calico","三花猫","#f5e2cd"],["lihua","狸花猫","#dce7da"],["bengal","豹猫","#eedace"],["amshort","美短虎斑","#dadfe7"],["bluewhite","蓝白猫","#e1e6ed"],["blue","蓝猫","#e4dfed"]].map(([id,name,paper])=>({id,name,paper}));
  const {images}=PawLayers;
  const loaded=new Map();
  function load(key){
    const desc=images[key];
    if(!desc)return Promise.resolve();
    if(!loaded.has(key)){
      const image=new Image();
      image.src='layers/'+desc.src+'.png';
      const ready=image.decode().catch(()=>{loaded.delete(key);throw new Error('缺少图层 '+key)});
      loaded.set(key,{image,ready});
    }
    return loaded.get(key).ready;
  }
  const prepare=keys=>Promise.all(keys.map(load));
  function prepareCat(id){
    return prepare(['face','blink','down','leftlook','rightlook','body','tail','chest','left','right'].map(name=>id+'-'+name))
  }
  function sprite(c,key){
    const img=loaded.get(key)?.image;
    if(!img){if(images[key])load(key);return false}
    if(!img.naturalWidth)return false;
    c.drawImage(img,...images[key].rect);return true
  }
  function face(c,id,pose='face',dx=0,dy=0){
    const key=id+'-'+pose;
    if(!sprite(c,key))return;
    for(const [x,y,w,h,rotation,shine] of images[key].eyes||[]){
      c.save();c.translate(x,y);c.rotate(rotation);
      c.beginPath();c.ellipse(0,0,16,14.4,0,0,2*Math.PI);c.clip();
      c.fillStyle='#151518';c.beginPath();c.ellipse(dx,dy,w,h,0,0,2*Math.PI);c.fill();
      if(shine){c.fillStyle='#faf9f4';c.beginPath();c.arc(dx-1.8,dy-5.8,1.5,0,2*Math.PI);c.fill()}
      c.restore();
    }
  }
  async function portrait(canvas,cat){
    canvas.dataset.cat=cat.id;
    await load(cat.id+'-face');
    if(canvas.dataset.cat!==cat.id)return;
    const c=canvas.getContext('2d');c.resetTransform();c.clearRect(0,0,canvas.width,canvas.height);
    const factor=Math.min(canvas.width/152,canvas.height/129);
    c.translate(canvas.width/2,canvas.height*.5);c.scale(factor,factor);c.translate(-231,-123);face(c,cat.id)
  }
  // Keep the foot pad at its real size. Only the middle of the leg changes length.
  function limb(c,id,side,x,y,shoulderY,lean){
    const key=id+(side?'-right':'-left');
    const image=loaded.get(key)?.image;
    if(!image?.naturalWidth)return;
    const [sx,sy,w,h]=images[key].rect;
    const shoulderX=side?265:200;
    const armX=shoulderX+lean;
    const len=Math.hypot(x-armX,y-shoulderY);
    const end=23,dy=323-end-sy,splitY=Math.round(dy/h*image.height);
    const left=sx-shoulderX;
    c.save();c.translate(armX,shoulderY);c.rotate(Math.atan2(armX-x,y-shoulderY));
    c.drawImage(image,0,0,image.width,splitY,left,sy-211,w,len-end+211-sy+.48);
    c.drawImage(image,0,splitY,image.width,image.height-splitY,left,len-end,w,h-dy);
    c.restore()
  }
  window.PawArt={cats,prepare,prepareCat,sprite,face,portrait,limb};
})();
