// Synthetic animation clock: no desktop, screen, or real devices.
'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const frames = new Map(), timers = new Map();
let id = 0;
const window = {};
const context = vm.createContext({
  window,
  requestAnimationFrame(fn) { frames.set(++id, fn); return id; },
  cancelAnimationFrame(handle) { frames.delete(handle); },
  setTimeout(fn, delay) { timers.set(++id, {fn,delay}); return id; },
  clearTimeout(handle) { timers.delete(handle); }
});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../web/clock.js'), 'utf8'), context);
const {FrameClock,interval} = window.PawClock;
const pose = {p:{active:false,sleep:false,grip:0,time:12},blink:14,lastAction:0};
assert.equal(interval(pose,12000,false,false),57);
pose.p.time = 13.96;
assert.equal(interval(pose,13960,false,false),24);
pose.p.sleep = true;
assert.equal(interval(pose,27000,false,false),115);
assert.equal(interval(pose,27000,false,true),2000);
assert.equal(interval(pose,27000,true,false),0);
pose.p.active = true;
assert.equal(interval(pose,27000,false,false),0);

let draws = 0, delay = 115;
const clock = new FrameClock(() => { draws++; return delay; });
const paint = () => {
  assert.equal(frames.size,1);
  const [key,callback] = [...frames][0];
  frames.delete(key);
  callback(draws * 17);
};
clock.request();
assert.equal(frames.size,0);
clock.start();
paint();
assert.equal(timers.size,1);
assert.equal(frames.size,0);
const [key,timer] = [...timers][0];
timers.delete(key);
timer.fn();
paint();
assert.equal(timers.size,1);
clock.request(); // First key wakes immediately.
clock.request(); // A second key shares the same frame.
assert.equal(timers.size,0);
delay = 0;
paint();
assert.equal(frames.size,1);
clock.stop();
assert.equal(frames.size,0);
clock.start();
delay = 2000;
paint();
clock.stop();
assert.equal(frames.size + timers.size,0);
console.log('OK: idle, blink, sleep, reduced motion, interrupt, coalescing, hide/show');
