'use strict';
const assert=require('node:assert/strict');
global.window=global;
require('../web/mines.js');
require('../web/mines-art.js');
const {create}=PawMineView;
for(const zoom of [.4,.55,.8,1,1.2,1.4]){
  for(const mirrorMode of [false,true]){
    const prefs={scale:zoom,mirrorMode,reducedMotion:true};
    global.innerWidth=564*Math.max(1,zoom);global.innerHeight=480*Math.max(1,zoom);
    const board=create(null,prefs,()=>.42);
    const {area}=board;
    assert(area.x>=0&&area.y>0&&area.x+area.width<=innerWidth&&area.y+area.height<=innerHeight);
    const point=k=>{
      const t=board.targets.get(k);assert(t,k);
      return [board.area.x+t.x*board.area.s,board.area.y+t.y*board.area.s]
    };
    const tap=k=>{const a=point(k);assert(board.down(...a));return board.up(...a)};
    assert(!board.context(0,0));
    assert(!board.down(0,0));
    for(let level=0;level<3;level++){
      tap('level-'+level);
      const m=board.model.round;
      assert.equal(m.level,level);
      for(let i=0;i<m.cells.length;i++){
        const q=point('cell-'+i);assert(board.context(...q));
        assert.equal(m.flags,1);assert(m.cells[i].flag);
        assert(board.context(...q));assert.equal(m.flags,0)
      }
      assert(board.down(...point('cell-0')));board.up(...point('cell-1'));
      assert.equal(m.status,'ready');
      tap('cell-0');
      assert(m.cells[0].open&&m.cells[0].n===0);
      assert(board.context(...point('cell-0')));assert.equal(m.flags,0);
      const closed=m.cells.findIndex(v=>!v.open&&!v.mine);
      if(closed>=0){
        const before=m.opened;tap('hint');
        assert.equal(m.hints,1);assert(m.opened>before)
      }
      board.resize({...prefs,mirrorMode:!mirrorMode});
      assert.equal(board.model.round,m);
      tap('reset');assert.equal(board.model.round.status,'ready');
      tap('help');assert(board.model.help);tap('back');assert(!board.model.help);
      tap('cell-2');const round=board.model.round;
      tap('cell-'+round.cells.findIndex(v=>v.mine));assert.equal(round.status,'lost');
      tap('retry');assert.equal(board.model.round.status,'ready')
    }
    assert.equal(tap('close'),'close')
  }
}
console.log('Minefield: 36 layouts with mirrored and standard pets, tile hit tests, flags, hints, reset and exit passed');
