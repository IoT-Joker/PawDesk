'use strict';
// All coordinates below are local to one slot, in the same units as the cat rig.
(()=>{
 const slots={
   head:{label:'头饰',items:{beret:'莓果贝雷帽',chick:'小鸡团子',crown:'星星王冠'}},
   eyes:{label:'眼镜',items:{round:'薄荷圆镜',shades:'午夜墨镜',heart:'蜜桃爱心镜'}},
   neck:{label:'颈饰',items:{bow:'樱桃领结',bell:'招财铃铛',sailor:'水手巾'}}
 };
 let outfits={};
 const set=value=>{outfits=value||{}};
 const get=id=>outfits[id];
 const paths=new Map();
 const ink='#493047',gold='#ffcc56',cream='#fff2c2';
 function piece(c,item){
   function path(d,fill,edge=ink,line=2){
     let p=paths.get(d);if(!p){p=new Path2D(d);paths.set(d,p)}
     if(fill){c.fillStyle=fill;c.fill(p)}
     if(edge){c.lineWidth=line;c.strokeStyle=edge;c.stroke(p)}
   }
   function oval(x,y,w,h,fill,edge=null,line=2){
     c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);c.fillStyle=fill;c.fill();
     if(edge){c.lineWidth=line;c.strokeStyle=edge;c.stroke()}
   }
   function both(side){
     for(const sign of [-1,1]){c.save();c.scale(sign,1);side();c.restore()}
   }
   function star(x,y,s,color=cream){
     c.save();c.translate(x,y);c.scale(s,s);
     path('M0-7Q1-1 6 0Q1 1 0 7Q-1 1-6 0Q-1-1 0-7Z',color,null);
     c.restore()
   }
   c.lineCap=c.lineJoin='round';
   switch(item){
     case 'beret':
       c.rotate(-.105);
       oval(0,2,30,5,'#45213935');
       path('M-4-20Q-10-26-7-29L-3-29L1-20','#89324e');
       path('M-26-6Q-13-14 25-6L24 1Q4 7-24 2Z','#a8314c');
       path('M-30-2C-46-4-34-23-8-24C7-26 37-23 36-10Q36-5 29-3C13-9-9-8-30-2Z','#e94e68');
       path('M-31-4Q-3-17 25-11Q31-10 33-16Q39-9 29-4Q6-10-31-4','#bc334e',null);
       path('M-26-12Q-20-18-10-19',null,'#ffada6',3);
       c.translate(20,-8);
       for(let i=0;i<5;i++){c.rotate(2*Math.PI/5);oval(0,-4,2.6,3.7,'#fff8db','#8c503f',.6)}
       oval(0,0,3,3,gold,'#a85636',1.2);
       break;
     case 'chick':
       oval(0,2,22,4,'#532e2f35');
       path('M-19-5Q-25-21-6-25Q-5-31 1-28Q2-25 5-27Q10-30 10-23Q25-19 20-3C20 6-18 6-19-5Z','#ffdb62');
       path('M-17-3Q0 3 19-5Q16 5-13 1Z','#f4ad46',null);
       both(()=>{
         oval(8,-13,2.2,3.1,'#46253c');
         oval(13,-8,3.6,2,'#fa9164');
         path('M18-4Q28-4 25-11Q21-12 19-9','#ffe381');
       });
       oval(0,-9,5,2.5,'#ff9140','#8b4835',1.3);
       path('M-15-17Q-13-20-9-20',null,'#fff6b1',2.5);
       break;
     case 'crown':
       oval(0,2,24,4,'#532e2f35');
       path('M-21 0L-27-22L-11-14L0-28L11-14L27-22L21 0Q0 6-21 0Z',gold);
       path('M-19-3L-22-15L-11-10L0-23L-6-4Z',cream,null);
       path('M-21-6Q0-3 21-6L21 0Q0 5-21 0Z','#ffa544');
       both(()=>{oval(26,-22,3,3,gold,ink,1.6);oval(15,-3,2,2,'#ffeaa2')});
       path('M0-15L7-6L0 1L-7-6Z','#ed6281');
       path('M0-13L0-5L-5-6Z','#ffcdc2',null);
       star(0,-25,.8);
       break;
     case 'round':
       path('M-54-4L-42-4M-4-1Q0-4 4-1M42-4H54',null,'#264e56',4);
       both(()=>{
         oval(23,0,19,19,'#8bffe623','#204553',4.3);
         path('M6-7A18 18 0 0 1 40-6',null,'#82d8c9',2.5);
         path('M9-9L14-13M12-5L20-13',null,'#fff9',2.3);
         oval(43,-4,2,2,gold)
       });
       break;
     case 'shades':
       path('M-54-9Q0-14 54-9M-7-3H7',null,'#281e38',5);
       both(()=>{
         path('M5-9Q24-14 45-10C47 12 38 17 26 17Q9 16 5-9Z','#292944','#211932',3);
         path('M9-6Q25-10 43-7Q37-3 14 4Z','#635c8d',null);
         path('M13-5L17-9M16 0L25-9',null,'#aba7df',3);
         oval(43,-8,1.7,1.7,gold);
       });
       star(34,-10,.84,'#fff');
       break;
     case 'heart':
       path('M-55-7L-43-5M-5-2H5M43-5L55-7',null,'#852946',4);
       both(()=>{
         const heart='M24 17C16 12-6-3 6-15Q15-22 24-12Q33-22 43-15C55-2 32 13 24 17Z';
         path(heart,'#ff678945','#8b2949',5);
         path(heart,null,'#ff819f',2.9);
         path('M10-7Q11-14 17-12',null,'#ffe5e5',2.4)
       });
       break;
     case 'bow':
       both(()=>{
         path('M3 11Q31-10 31 4L30 22Q30 33 3 17Z','#f45873');
         path('M7 15L28 20Q31 31 7 15Z','#b62c51',null);
         path('M19 6L24 4',null,'#ffcbcc',2);
         path('M5 13L17 11',null,'#ae3047',2)
       });
       oval(0,13,8,8,gold,ink);
       star(-1,12,.84);
       break;
     case 'bell':
       path('M-40-4Q0 8 40-4L38 5Q0 19-38 5Z','#25857b');
       path('M-36 0Q0 10 36 0',null,'#6ed0b1',2);
       oval(0,9,5,5,gold,ink);
       oval(0,21,12,12,'#ffbd3e',ink);
       path('M-11 16Q0 19 11 16L12 20Q0 24-12 20Z',cream,'#b16b2d',1.3);
       oval(0,26,3,3,ink);
       path('M0 25V32',null,ink,2.1);
       oval(-4,14,3,1.7,'#fff9d6');
       break;
     case 'sailor':
       path('M-42-5Q0 8 42-5L39 8L0 24L-39 8Z','#4282cf');
       path('M-37 3L0 18L37 3',null,'#fff6db',3);
       path('M0 14Q11 15 16 32L5 28L0 20L-5 28L-16 32Q-11 15 0 14Z','#f06e54');
       oval(0,14,6,6,'#ff8a51',ink);
       break;
   }
 }
 function draw(c,id,layer,outfit=get(id)){
   if(!outfit)return;
   const [x,y,w,h]=layer.rect;
   const [left,right]=layer.eyes||[];
   function at(name,cx,cy,sx=1){
     if(!name)return;
     c.save();c.translate(cx,cy);c.scale(sx,1);piece(c,name);c.restore()
   }
   at(outfit.neck,x+w/2,y+h-2);
   at(outfit.head,x+w/2,y+27);
   if(left&&right)at(outfit.eyes,(left[0]+right[0])/2,(left[1]+right[1])/2,(right[0]-left[0])/46);
   else at(outfit.eyes,x+w/2,126)
 }
 function swatch(canvas,slot,item){
   const c=canvas.getContext('2d');
   c.save();c.translate(canvas.width/2,canvas.height/2);
   const scale=Math.min(canvas.width/(slot==='eyes'?126:95),canvas.height/(slot==='eyes'?57:48));
   c.scale(scale,scale);c.translate(0,slot==='head'?12:slot==='neck'?-14:0);
   piece(c,item);c.restore()
 }
 globalThis.PawCloset={slots,set,get,draw,swatch}
})();
