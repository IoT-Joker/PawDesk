'use strict';
// Headless geometry and registration checks. The real WebView verifies the controls.
const assert=require('node:assert/strict');
const fs=require('node:fs');
global.window=global;
global.Path2D=class {constructor(d){assert(/^M/.test(d)&&!/(?:NaN|undefined)/.test(d))}};
require('../web/layers.js');
require('../web/closet.js');
require('../web/art.js');

const slots=PawCloset.slots;
const backend=fs.readFileSync(require.resolve('../src/settings.rs'),'utf8');
const models=PawArt.cats,poses=['face','blink','down','leftlook','rightlook'];
let depth=0,fills=0,anchors=[],start=false;
function finite(...values){assert(values.every(Number.isFinite))}
const c={
 save(){depth++;start=depth===1},restore(){assert(depth>0);depth--},
 translate(x,y){finite(x,y);if(start)anchors.push([x,y]);start=false},
 scale:finite,rotate:finite,ellipse:finite,beginPath(){},stroke(){},fill(){fills++}
};
assert.deepEqual(Object.keys(slots),['head','eyes','neck']);
const names=new Set();
for(const [slot,{items}] of Object.entries(slots)){
 for(const item of Object.keys(items)){
   assert(!names.has(item));names.add(item);
   assert(backend.includes('"'+item+'"'),item+' not registered');
   fills=0;
   PawCloset.swatch({getContext:()=>c,width:180,height:108},slot,item);
   assert(fills>0&&depth===0,item+' swatch')
 }
}
assert.equal(models.length,15);
assert.equal(names.size,9);
for(const {id} of models){
 const saved={head:'beret',eyes:'round',neck:'bow'};
 PawCloset.set({[id]:saved});
 for(const pose of poses){
   const layer=PawLayers.images[id+'-'+pose];
   const [x,y,w,h]=layer.rect;
   anchors=[];PawCloset.draw(c,id,layer);assert.equal(depth,0);
   assert.equal(anchors.length,3);
   assert.deepEqual(anchors[0],[x+w/2,y+h-2]);
   assert.deepEqual(anchors[1],[x+w/2,y+27]);
   const [left,right]=layer.eyes;
   if(left&&right)assert.deepEqual(anchors[2],[(left[0]+right[0])/2,(left[1]+right[1])/2]);
   anchors=[];PawCloset.draw(c,id,layer,{});
   assert.equal(anchors.length,0,'preview overrides previously saved look');
   assert.deepEqual(PawCloset.get(id),saved)
 }
}
PawCloset.set({});
assert(!models.some(cat=>PawCloset.get(cat.id)));
console.log('Closet: 9 accessories, 15 cats, 5 face poses and isolated fitting passed');
