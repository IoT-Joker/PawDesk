'use strict';
// Card faces, backs and drawing helpers for the desktop table.
(()=>{
 const pi=Math.PI,ink='#203b43',cream='#fff8e3';
 const layer=(w,h,d=2)=>{
    const cv=document.createElement('canvas');cv.width=w*d;cv.height=h*d;
    const g=cv.getContext('2d');g.scale(d,d);g.lineJoin=g.lineCap='round';return g
 };
 const colors=['#233d51','#e34e4c','#233d51','#e34e4c'];
 const values=['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
 const suitPaths=[
   'M0 -10C-3 -6 -10 -2 -10 3C-10 9 -3 10 -1 5L-3 10H3L1 5C3 10 10 9 10 3C10 -2 3 -6 0 -10Z',
   'M0 10C-2 7 -11 1 -10 -5C-9 -11 -3 -11 0 -6C3 -11 9 -11 10 -5C11 1 2 7 0 10Z',
   'M-3 -1A5.3 5.3 0 1 1 3 -1C13 -4 12 11 3 7L1 5L3 10H-3L-1 5L-3 7C-12 11 -13 -4 -3 -1Z',
   'M0 -11L8 0 0 11 -8 0Z'
 ].map(x=>new Path2D(x));
 function tools(c){
   function paint(p,color,edge,width=1){
     if(color){c.fillStyle=color;c.fill(p)}
     if(edge){c.strokeStyle=edge;c.lineWidth=width;c.stroke(p)}
   }
   const path=(d,...args)=>paint(new Path2D(d),...args);
   const box=(x,y,w,h,r,...args)=>{const p=new Path2D();p.roundRect(x,y,w,h,r);paint(p,...args)};
   const oval=(x,y,w,h,col,angle=0)=>{const p=new Path2D();p.ellipse(x,y,w,h,angle,0,2*pi);paint(p,col)};
   const grad=(a,b,...colors)=>{const g=c.createLinearGradient(0,a,0,b);colors.forEach((x,i)=>g.addColorStop(i/(colors.length-1),x));return g};
   function text(s,x,y,size,col,weight=700,align='center',font=''){
     c.fillStyle=col;c.font=weight+' '+size+'px '+(font||'"Segoe UI","Microsoft YaHei UI",sans-serif');
     c.textAlign=align;c.textBaseline='middle';c.fillText(String(s),x,y)
   }
   function stamp(x,y,size,rotation,fn){
     c.save();c.translate(x,y);c.scale(size,size);c.rotate(rotation);fn();c.restore()
   }
   function fish(x,y,r,col,angle=0,eye=ink){
     stamp(x,y,r,angle,()=>{
        path('M-11 -2Q-16 -7 -20 -7Q-17 0 -20 7Q-16 7 -11 2C0 14 13 5 15 0C13 -5 0 -14 -11 -2Z',col);
        if(eye){oval(7,-1,1.45,1.45,eye);path('M1 -5Q-2 0 1 5',null,eye,1.3)}
     })
   }
   function star(x,y,r,col){
     stamp(x,y,r,0,()=>path('M0 -1Q.1 -.1 .82 0Q.1 .1 0 1Q-.1 .1 -.82 0Q-.1 -.1 0 -1Z',col))
   }
   return {paint,path,box,oval,grad,text,stamp,fish,star}
 }
 function back(){
    const c=layer(60,80),{box,oval,fish,path,star}=tools(c);
    const col='#db6450';
    box(0,0,60,80,8,cream);box(3,3,54,74,6,col);box(7,7,46,66,4,null,'#fffbd68c',1);
    for(let i=0;i<4;i++)path('M11 '+(17+i*15)+'q5 5 10 0t10 0t10 0t8 0',null,'#fff2bd4d',1.5);
    oval(30,40,18,18,col);oval(30,40,16,16,'#fff7dc');
    fish(31,40,.67,col,-.3,cream);star(14,14,3,cream);star(46,66,3,cream);
    return c.canvas
 }
 globalThis.PawCards={tools,layer,back,colors,values,suitPaths};
})();
