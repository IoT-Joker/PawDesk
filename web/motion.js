// Distances use the 564 × 480 stage. Event times are monotonic milliseconds.
'use strict';
(() => {
  const {hands,rigs,stand,frames,g} = PawTracks;
  const clamp=(x,min=0,max=1)=>Math.min(max,Math.max(min,x));
  const mix=(a,b,n)=>a+(b-a)*n;
  const smooth=(a,b,k,dt)=>mix(a,b,-Math.expm1(-k*dt));
  const ease=x=>x*x*(3-2*x);
  const point=(x=0,y=0)=>({x,y});
  const hand=(x,y)=>({x,y,vx:0,vy:0});
  const base=()=>({
    paws:[hand(209,322),hand(250,323)], body:point(), head:point(), gaze:point(),
    turn:0, yaw:0, pitch:0, closed:0, ears:[0,0], breath:0, tail:0, tip:0, ready:0,
    grip:0, caps:0, mouse:point(96,344), sleep:false, stroke:0, active:false, time:0
  });
  function approach(p,x,y,rate,dt){
    p.x=smooth(p.x,x,rate,dt);
    p.y=smooth(p.y,y,rate,dt);
  }
  function spring(p,x,y,dt,pressed,snap){
    if(snap){Object.assign(p,hand(x,y));return}
    // Short, strongly damped strike, relaxed return. Substep through low frame rates.
    const count=Math.max(1,Math.ceil(dt*120)), h=dt/count;
    const k=pressed?3600:330, damping=pressed?112:29;
    for(let i=0;i<count;i++){
      p.vx+=h*(k*(x-p.x)-damping*p.vx);
      p.vy+=h*(k*(y-p.y)-damping*p.vy);
      p.x+=p.vx*h;p.y+=p.vy*h;
    }
  }
  function overCat(p,x,y){
    const hit=(a,b,w,h)=>((x-a)/w)**2+((y-b)/h)**2<1;
    return hit(231+p.head.x,130+p.head.y,60,61)||hit(231+.5*p.body.x,244,69,91)||
      hit(327,277+p.tail,48,18)||p.paws.some(a=>hit(a.x,a.y,17,15))
  }
  class Desk{
    constructor(now=0){
      this.p=base();this.lastAction=now;this.blink=2.4;this.cycle=0;
      this.breathClock=this.tailClock=this.counter=0;
      this.reset();
    }
    reset(){
      this.down=new Map();this.taps=new Map();this.buttons=[];
      this.bubbles=[];this.scroll=0;this.scrollAt=null;
      this.pointer=null;this.prev=null;this.grasp=null;this.mouseUntil=0;
      this.target={...this.p.mouse};this.lookUntil=this.readyUntil=this.direction=0;
      this.secure=this.anon=this.lock=false;
      const {time,tail,tip,breath,mouse,closed}=this.p;
      this.p={...base(),time,tail,tip,breath,mouse,closed};
    }
    bubble(label,x,y,now,short=false){
      if(!label)return;
      this.bubbles.push({label,x,y:Math.min(305,y-35),at:now,id:++this.counter,life:short?1000:1150});
      if(this.bubbles.length>7)this.bubbles.shift();
    }
    feed(data,prefs,board,now){
      const {x,y}=data.cursor||{};
      const secure=!!(prefs.paused||data.paused||prefs.privacyMode||data.privacy||data.systemPrivacy);
      if(secure&&!this.secure){const prev=this.prev;this.reset();this.prev=prev}
      this.secure=secure;
      this.anon=!!data.typingActive&&!data.systemPrivacy&&!prefs.paused&&!data.paused;
      const correct=Number.isFinite(x)&&Number.isFinite(y)&&x!==-10000;
      if(!data.systemPrivacy&&!prefs.paused&&correct){
        const factor=prefs.scale*.84;
        const u=230+(x-230)/(factor*(prefs.mirrorMode?-1:1)),v=405+(y-405)/factor;
        if(this.pointer&&!secure){
          const dx=x-this.pointer.rawX,dy=y-this.pointer.rawY;
          if((dx||dy)&&(!overCat(this.p,u,v)||data.buttons?.length)){
            this.target.x=clamp(this.target.x-dx*.16,73,106);
            this.target.y=clamp(this.target.y-dy*.16,329,361);
            this.mouseUntil=now+700;
          }
          if(this.scrollAt&&Math.hypot(x-this.scrollAt.x,y-this.scrollAt.y)>6)this.scrollAt=null;
        }
        this.pointer={x:u,y:v,rawX:x,rawY:y};
      }else{this.pointer=null;this.mouseUntil=0}
      if(secure)return;
      if(this.lock!==!!data.capsLock){this.lock=!!data.capsLock;this.lookUntil=now+400;this.lastAction=now}
      const next=new Map();
      this.buttons=data.buttons||[];
      for(const slot of data.capLights||[]){
        const cap=board.caps[slot];
        if(!cap)continue;
        let at=this.down.get(slot);
        if(at===undefined){
          at=now;this.taps.set(slot,now);
          if(prefs.showKeyBubbles)this.bubble(cap[4],cap[0],cap[1],now)
        }
        next.set(slot,at)
      }
      this.down=next;
      if(next.size||this.buttons.length)this.lastAction=now;
      const tags={MouseLeft:'左键',MouseRight:'右键',MouseMiddle:'中键',MouseBack:'后退',MouseForward:'前进',WheelUp:'↑',WheelDown:'↓'};
      for(const pulse of data.pulses||[]){
        if(!Object.hasOwn(tags,pulse.code))continue;
        this.lastAction=now;this.mouseUntil=Math.max(this.mouseUntil,now+180);
        const wheel=pulse.code.startsWith('Wheel');
        if(wheel){
          this.scroll=now+180;
          if(this.scrollAt&&now-this.scrollAt.time<1000)continue;
          this.scrollAt={x,y,time:now}
        }else this.scrollAt=null;
        if(prefs.showKeyBubbles)this.bubble(tags[pulse.code],this.p.mouse.x,this.p.mouse.y,now,wheel)
      }
    }
    tick(now,dt,prefs,board){
      const p=this.p,less=prefs.reducedMotion,paused=prefs.paused;
      dt=clamp(dt,0,.15);p.time+=dt;
      const q=this.pointer||point(230,172),over=!!this.pointer&&overCat(p,q.x,q.y);
      const travel=this.prev?Math.hypot(q.x-this.prev.x,q.y-this.prev.y):0;
      this.prev=q;
      if(!paused&&(over||travel>.2||this.anon||this.down.size||this.buttons.length))this.lastAction=now;
      if(over&&travel>.15&&travel<110&&!paused)p.stroke=clamp(p.stroke+travel*.014);
      p.stroke=clamp(p.stroke-dt*.6);p.sleep=!paused&&now-this.lastAction>25000;
      const blinkTime=p.time-this.blink;
      const blink=clamp(Math.min(blinkTime/.09,(.29-blinkTime)/.16));
      if(blinkTime>=.29)this.blink+=[4.1,5.7,3.3][this.cycle++%3];
      p.closed=smooth(p.closed,over?0:this.secure||p.sleep?1:less?0:blink,32,dt);
      const reach=!this.secure&&!this.anon&&(this.buttons.length>0||now<this.mouseUntil);
      approach(p.mouse,this.target.x,this.target.y,less?1e5:24,dt);
      p.grip=less?Number(reach):smooth(p.grip,Number(reach),18,dt);
      const targets=[null,null];
      const assign=(slot,at,held)=>{
        const key=board.caps[slot];if(!key)return;
        const side=Number((hands[board.lang]||hands.us)[slot]);
        const prev=targets[side];
        if(!prev||((!prev.held||held)&&at>=prev.at))targets[side]={x:key[0],y:key[1]-2,at,held};
      };
      for(const [slot,at] of this.down)assign(slot,at,true);
      for(const [slot,at] of this.taps){
        if(now-at>120)this.taps.delete(slot);else assign(slot,at,false)
      }
      const hits=targets.filter(Boolean);
      if(hits.length){
        this.readyUntil=now+440;
        const avg=hits.reduce((s,target)=>s+target.x,0)/hits.length;
        this.direction=clamp((avg-235)/115,-1,1)
      }
      const ready=now<this.readyUntil||this.anon,look=now<this.lookUntil;
      p.caps=clamp(p.caps+(this.lock?1:-1)*dt/.12);
      const freeze=paused||this.secure&&!this.anon;
      if(less||freeze){
        p.ready=p.yaw=p.pitch=0;p.head=point();p.body=point()
      }else{
        p.ready=smooth(p.ready,Number(ready),ready?14:5,dt);
        const r=p.ready,h=p.grip;
        approach(p.body,.53*(p.mouse.x-230)*h*(1-.48*r)+23*this.direction*r*(1-.65*h),
          13*h+24*r-10*h*r,7.4,dt);
        approach(p.head,p.body.x,p.body.y,14,dt);
        const f=this.pointer&&!p.sleep?1-.82*r*(1-h):0;
        const tilt=(axis,origin,center,span)=>Math.tanh((q[axis]-p.head[axis]-origin)/165)*(1-.32*h)
          -(p.mouse[axis]-center)/span*.32*h;
        p.yaw=smooth(p.yaw,.44*f*tilt('x',231,89.5,16.5),8,dt);
        p.pitch=smooth(p.pitch,.23*f*tilt('y',126,345,16),8,dt)
      }
      const w=.85*p.ready*(1-p.grip);
      approach(p.gaze,look?0:mix(7*Math.tanh((q.x-230)/170),6*this.direction,w),
        look?-7:mix(5*Math.tanh((q.y-172)/170),5,w),13,dt);
      p.turn=smooth(p.turn,.7*p.gaze.x,6,dt);
      if(!ready&&p.ready<.002)this.direction=0;
      p.active=ready||reach||p.ready>.02||Math.abs(p.head.x)>.5||p.stroke>.03||travel>.2||(this.lookUntil>0&&now<this.lookUntil+800);
      this.idle(dt,less);
      if(reach&&targets[0]&&(!targets[1]||targets[0].at>targets[1].at))targets[1]=targets[0];
      for(let i=0;i<2;i++){
        const cur=p.paws[i],hit=targets[i];
        if(i===0&&reach){
          if(!this.grasp)this.grasp={...cur,seconds:0};
          const start=this.grasp;
          const t=less?1:clamp((start.seconds+=dt)/.12);
          cur.x=mix(start.x,p.mouse.x,ease(t));
          cur.y=mix(start.y,p.mouse.y-5,ease(t))-5*Math.sin(t*Math.PI)**2;
          cur.vx=cur.vy=0;continue
        }
        if(i===0)this.grasp=null;
        const k=p.ready,restX=i?250:209,restY=i?323:322;
        let x=restX+k*((i?1:5)+.25405*p.body.x);
        let y=mix(restY,258+.25405*p.body.y,k);
        if(hit){x=hit.x;y=hit.y-(less?0:16*clamp(1-(now-hit.at)/55))}
        if(this.anon){x=i?272:201;y=(i?350:348)+(less?0:3*Math.sin(p.time*14))}
        if(freeze){x=restX;y=restY}
        spring(cur,x,y,dt,!!hit,less||freeze)
      }
      this.bubbles=this.bubbles.filter(b=>now-b.at<b.life);
      return p
    }
    idle(dt,less){
      const p=this.p;
      if(less){p.ears=[0,0];p.breath=p.tail=p.tip=0;return}
      this.breathClock+=dt*(p.sleep?1.25:2);
      this.tailClock+=dt*(p.sleep ? .72 :p.active?2.35:1.45);
      p.breath=Math.sin(this.breathClock)*1.35;
      p.tail=smooth(p.tail,Math.sin(this.tailClock)*(p.sleep?2:p.active?7:5),5,dt);
      p.tip=smooth(p.tip,p.tail*1.85,3,dt);
      const phase=(p.time+4.3)%7.6;
      const flick=!p.sleep&&phase<.42?9*Math.sin(Math.PI*phase/.42)**2:0;
      const spread=p.sleep?5:3*p.stroke,turn=p.sleep?0:.65*p.gaze.x;
      p.ears[0]=smooth(p.ears[0],turn-spread-flick,12,dt);
      p.ears[1]=smooth(p.ears[1],turn+spread,12,dt)
    }
  }
  // Track rows every 10 ms: paws, torso, head, eyes, ears, folded paw, props, debris.
  function row(table,ms){
    const t=clamp(ms/10,0,table.length-1),i=Math.floor(t),a=table[i],b=table[i+1];
    // Callers adjust the returned position for the display scale. Never edit a stored keyframe.
    return !b||i===t?a.slice():a.map((x,j)=>mix(x,b[j]??x,t-i))
  }
  function transfer(from,to,ms){
    if(ms<0||ms>=1870||from===to)return null;
    const v=row(rigs[from+'-'+to],ms);
    const p=base();
    p.paws=[hand(v[0],v[1]),hand(v[2],v[3])];
    p.body=point(v[4],v[5]);p.head=point(v[6],v[7]);p.turn=v[8];
    p.gaze=point(v[9],v[10]);p.yaw=v[11];p.pitch=v[12];p.closed=v[13];
    p.ears=v.slice(14,16);p.fold=v[16];
    return {p,old:ms<680?v.slice(17,20):null,next:ms>=1050?v.slice(20,24):null,particles:v.slice(24)}
  }
  function swapPose(ms,factor=1){
    if(ms<0||ms>=9880)return null;
    const v=row(stand,ms),left=Math.max(-52,230-226/(factor*.84)),right=Math.min(518,230+328/(factor*.84));
    const shift=Math.max(0,226-225/(factor*.84));
    // Preserve the approach and exit at both large and small display scales.
    if(ms<1550)v[4]+=(left+39.047619)*(54-v[4])/233.047619;
    if(ms>=1550&&ms<7450)v[4]+=shift*clamp((v[4]-54)/61);
    if(ms>=7450)v[4]+=shift*clamp((231-v[4])/116);
    if(ms>7210&&ms<7220)v[0]=stand[721][0];
    if(ms<6000)v[0]+=shift*clamp((v[0]-231)/113);
    else if(ms<7220)v[0]+=mix(shift,right-518,clamp((v[0]-344)/310));
    return {resident:ms<7220?v.slice(0,4):null,visitor:v.slice(4,8),left,right}
  }
  // Keep at most the current and adjacent sprite sheets alive for each moving cat.
  class Actor{
    constructor(id,role){
      this.path='animation/'+id+'/'+role[0];this.times=frames.times[role];this.cache=new Map();
    }
    load(page){
      if(page*16>=this.times.length)return;
      if(!this.cache.has(page)){
        const img=new Image();
        img.src=this.path+page+'.webp';
        const ready=img.decode().catch(()=>false);
        this.cache.set(page,{img,ready})
      }
      return this.cache.get(page).ready
    }
    draw(c,ms,x,y){
      const stamps=this.times;
      let i=0;
      while(i+1<stamps.length&&ms*2>=stamps[i]+stamps[i+1])i++;
      const page=i>>4,cell=i%16;
      this.load(page);this.load(page+1);
      for(const n of this.cache.keys())if(n<page-1||n>page+1)this.cache.delete(n);
      const image=this.cache.get(page).img;
      const frame=image.complete&&image.naturalWidth?{image,cell}:this.last;
      if(!frame)return;
      this.last=frame;
      const w=frames.tile;
      c.drawImage(frame.image,frame.cell%4*w,Math.floor(frame.cell/4)*w,w,w,x-w/2/frames.d,y-(w-26)/frames.d,w/frames.d,w/frames.d)
    }
  }
  function handover(from,to){
    const a=new Actor(from,'resident'),b=new Actor(to,'visitor');
    return {from,to,a,b,ready:Promise.all([a.load(0),b.load(0),b.load(1)]),start:null,cued:false}
  }

  // XInput calibration samples include a distinct rest position for each controller.
  class Pad{
    constructor(){this.p=base();this.tilt=0;this.buttons=[];this.bubbles=[];this.swivel=0}
    update(frame,style,dt,now,less){
      const p=this.p,ref=g[style],rest=ref.rest;
      const digital=Object.keys(ref).filter(k=>k!=='rest'&&!/^[lr][xy]$/.test(k)&&Number(frame[k])>.18);
      const inputs=digital.concat(['rx','ry','lx','ly'].filter(k=>Math.abs(frame[k]||0)>.08));
      for(const id of digital)if(!this.buttons.includes(id)){
        const a=ref[id],i=Math.abs(a[0]-rest[0])+Math.abs(a[1]-rest[1])>6?0:2;
        this.bubbles.push({label:id.toUpperCase(),x:a[i],y:a[i+1]-50,at:now,life:1000,id:this.buttons.length})
      }
      this.buttons=digital;this.bubbles=this.bubbles.filter(b=>now-b.at<1000).slice(-7);
      let side=[null,null],sum=0;
      this.swivel=smooth(this.swivel,less?0:-2.6*((frame.lx||0)+(frame.rx||0))+2*(Number(!!frame.lb)-Number(!!frame.rb)),11,dt);
      for(const id of inputs){
        const a=ref[id];sum+=a[4];
        const i=Math.hypot(a[0]-rest[0],a[1]-rest[1])>Math.hypot(a[2]-rest[2],a[3]-rest[3])?0:1;
        if(!side[i])side[i]=id;
      }
      for(let i=0;i<2;i++){
        const id=side[i],at=i*2,src=ref[id]||rest;
        let x=src[at],y=src[at+1];
        if(id&&/^[lr][xy]$/.test(id)){
          const stick=PawLayers.game[style][id[0]+'Stick'];
          x=stick.x-9*(frame[id[0]+'x']||0);y=stick.y-5-8*(frame[id[0]+'y']||0)
        }
        spring(p.paws[i],x,y,dt,true,less)
      }
      const dir=inputs.length?sum/inputs.length:0;
      const bow=inputs.some(id=>ref[id][5]>27);
      p.ready=smooth(p.ready,inputs.length?1:0,inputs.length?14:5,dt);
      approach(p.body,less?0:dir,less?0:p.ready*(20+(bow?18:0)),7.4,dt);
      approach(p.head,p.body.x,p.body.y,14,dt);p.yaw=smooth(p.yaw,dir*.012,8,dt);
      p.pitch=smooth(p.pitch,p.ready*(bow ? .28:.18),8,dt);
      approach(p.gaze,dir*.325,1.5+4*p.ready+(bow?2:0),13,dt);
      p.turn=smooth(p.turn,.7*p.gaze.x,6,dt);
      return p
    }
  }
  class Mixer{
    constructor(){
      this.p=base();this.phase=this.spin=this.energy=this.beats=this.pulse=this.fader=0;
      this.routine=0;this.pads=[0,8];this.notes=[]
    }
    beat(data){
      this.beats++;this.pulse=1;
      this.pads=[(this.beats*3+Math.floor((data.mid||0)*7))%8,8+(this.beats*5+Math.floor((data.high||0)*7))%8];
      if(this.beats===1||this.beats%4===0){
        const sequence=data.energy>.62?[0,1,2,3,0,4,5,6]:[1,0,2,4,5,3,1,6];
        this.routine=sequence[Math.floor(this.beats/4)%8]
      }
      if(this.notes.length<6)this.notes.push({t:0,n:this.beats})
    }
    update(data,dt,less){
      const p=this.p,playing=!!data.playing;
      this.energy=mix(this.energy,playing?data.energy||0:0,clamp(dt*12));
      this.pulse=Math.max(0,this.pulse-5.2*dt);
      const energy=this.energy,tempo=data.bpm>0?data.bpm/60:2;
      this.phase+=dt*(playing?tempo*1.4:.25);
      if(playing&&!less)this.spin+=dt*(1.6+2.8*energy);
      const f=this.phase;
      this.fader=smooth(this.fader,Math.sin(f*1.1)*.72,7,dt);
      this.notes=this.notes.filter(n=>(n.t+=dt)<1.2);
      const lift=less?0:10*Math.sin(Math.PI*clamp((1-this.pulse)*8.5/5.2));
      let [l,r]=this.pads.map((n,i)=>[(i ? .394:-.716)+(n%4)*.104,(n%8<4 ? .118:.218),3+lift]);
      if(!playing){l=[-.46,.16,4];r=[.46,.16,4]}
      else switch(this.routine){
        case 1:r=[this.fader*.105,.12,5];break;
        case 2:l=[-.15,.344+(data.bass||0)*.065,5];r=[.02,.52+this.beats%3*.08,3+lift*.6];break;
        case 3:l=[-.58+.07*Math.sin(f*5.2),.52+.05*Math.cos(f*5.2),6];break;
        case 4:l=[-.17,.56+this.beats%2*.12,6];r=[.17,.64+(this.beats+1)%2*.12,6];break;
        case 5:l=[-.85,.14,4+lift*.5];r=[.15,.344+(data.mid||0)*.065,5];break;
        case 6:r=[.58+.07*Math.cos(f*5.2),.52+.05*Math.sin(f*5.2),6];break;
      }
      const targets=[l,r].map(([x,y,h])=>point(231+x*(166+32*y),325+107*y-h));
      targets.forEach((q,i)=>spring(p.paws[i],q.x,q.y,dt,false,less));
      const [a,b]=p.paws,dx=(Math.abs(a.x-231)>Math.abs(b.x-231)+18?mix(b.x,a.x,.68):
         Math.abs(b.x-231)>Math.abs(a.x-231)+18?mix(a.x,b.x,.68):(a.x+b.x)/2)-231;
      const bow=playing?clamp((Math.max(a.y,b.y)-356)/60):0;
      const sway=playing&&!less?(.5+.5*Math.sin(f*Math.PI))*energy:0;
      const pulse=this.pulse*energy;
      approach(p.body,playing?clamp(dx*.42,-44,44):0,bow*44+sway*4.5,9,dt);
      approach(p.head,p.body.x*.84,bow*38+pulse*6+sway*3.5,9,dt);
      p.turn=smooth(p.turn,playing?clamp(dx*.16,-18,18):0,9,dt);
      p.yaw=smooth(p.yaw,playing?clamp(dx*.0024,-.22,.22):0,9,dt);
      p.pitch=smooth(p.pitch,playing ? .04+bow*.24+pulse*.1:.02,9,dt);
      approach(p.gaze,playing?dx*.075:0,playing?3+bow*8:2,9,dt);
      return p
    }
  }
  window.PawMotion={Desk,Pad,Mixer,base,transfer,swapPose,handover,clamp,mix,overCat};
})();
