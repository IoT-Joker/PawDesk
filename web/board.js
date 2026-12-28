'use strict';
// Shared drawing primitives for the two desktop boards.
globalThis.PawBoard={
  art(c){
   const tau=2*Math.PI;
   function grad(a,b,...colors){
     const g=c.createLinearGradient(0,a,0,b);
     colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g
   }
   function shape(p,fill,stroke,line=1){
     if(fill){c.fillStyle=fill;c.fill(p)}
     if(stroke){c.lineWidth=line;c.strokeStyle=stroke;c.stroke(p)}
   }
   function path(s,...args){shape(new Path2D(s),...args)}
   function box(x,y,w,h,r,...args){
     const p=new Path2D();p.roundRect(x,y,w,h,r);shape(p,...args)
   }
   function oval(x,y,w,h,col,rot=0,stroke,line){
     const p=new Path2D();p.ellipse(x,y,w,h,rot,0,tau);shape(p,col,stroke,line)
   }
   function text(s,x,y,size,col,weight=700,align='center'){
     c.fillStyle=col;c.textAlign=align;c.textBaseline='middle';
     c.font=weight+' '+size+'px "Segoe UI","Microsoft YaHei UI",sans-serif';c.fillText(s,x,y)
   }
   function stamp(x,y,s,angle,draw){
     c.save();c.translate(x,y);c.rotate(angle);c.scale(s,s);draw();c.restore()
   }
   function paw(x,y,s,fill,angle=0){
     stamp(x,y,s,angle,()=>{
       path('M-8 5Q-9 3 -5 0Q0 -6 5 0Q11 5 7 8C4 10 2 7 0 8C-3 7 -7 11 -8 5Z',fill);
       for(const i of [-1,1]){
         oval(i*3.6,-6,2.8,3.8,fill,.18*i);
         oval(i*9,-2,2.35,3.15,fill,.45*i)
       }
     })
   }
   function spark(x,y,s,col,angle=0){
     stamp(x,y,s,angle,()=>path('M0 -10 Q1 -1 8 0 Q1 1 0 10 Q-1 1 -8 0 Q-1 -1 0 -10Z',col))
   }
   function heart(x,y,s,angle){
     stamp(x,y,s,angle,()=>{path('M0 -4 C5 -15 20 -4 0 10 C-20 -4 -5 -15 0 -4Z','#fa6973','#fff5cc',1.5);
       oval(-4,-4,1.7,1,'#ffe3d1',-.7)})
   }
   return {grad,shape,path,box,oval,text,stamp,paw,spark,heart}
  }
};
