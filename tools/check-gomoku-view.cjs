'use strict';
const assert=require('node:assert/strict');
global.window=global;
require('../web/gomoku.js');
require('../web/gomoku-art.js');
for(const s of [.4,.5,.7,1,1.15,1.4]){
  for(const mirrorMode of [true,false]){
    global.innerWidth=564*Math.max(1,s);global.innerHeight=480*Math.max(1,s);
    const pref={scale:s,mirrorMode,reducedMotion:false};
    const board=PawGomokuView.create(null,pref);
    const {model,area}=board;
    assert(area.petTop>=0&&area.x>=0&&area.x+area.width<=innerWidth);
    assert(area.y+area.height<=innerHeight);
    const at=k=>{
      const t=board.targets.get(k);
      return [board.area.x+t.x*board.area.s,board.area.y+t.y*board.area.s]
    };
    const press=k=>{const a=at(k);assert(board.down(...a));return board.up(...a)};
    for(let i=0;i<225;i++)assert.equal(board.locate(...at('stone-'+i)),'stone-'+i);
    assert.equal(board.down(0,0),false);
    assert.equal(board.down(...at('stone-1')),true);board.up(...at('stone-2'));
    assert.equal(model.round.history.length,0);
    press('stone-112');assert.equal(model.round.board[112],1);
    press('stone-0');assert.equal(model.round.board[0],0,'cannot play twice');
    press('undo');assert.equal(model.round.history.length,0);
    press('level-2');assert.equal(model.round.turn,2);
    press('stone-70');assert.equal(model.round.history.length,0);
    press('level-0');press('stone-121');
    const saved=model.round;
    board.resize({...pref,mirrorMode:!mirrorMode});
    assert.equal(model.round,saved);assert.equal(model.round.board[121],1);
    press('help');assert(model.help);press('back');assert(!model.help);
    press('reset');assert.equal(model.round.history.length,0);
    assert.equal(press('close'),'close');board.dispose()
  }
}
console.log('Gomoku: 2700 intersections, turn lock, undo, reset, levels, help, resizing and closing passed');
