'use strict';
// Only the public position crosses the worker boundary.
importScripts('gomoku.js');
self.onmessage=({data:{board,level,ticket}})=>{
  const index=PawGomoku.choose(board,level);
  self.postMessage({ticket,index})
};
