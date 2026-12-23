// Drive the pet on demand. Idle frames keep the original animation clocks,
// while input can cancel the wait and paint at the next display refresh.
'use strict';
(() => {
  function interval(desk, now, busy, reduced) {
    const p = desk.p;
    if (busy || p.active || p.grip > .01 || now - desk.lastAction < 900) return 0;
    if (p.sleep && now - desk.lastAction > 26200) return reduced ? 2000 : 115;
    const flick = (p.time + 4.3) % 7.6;
    if (!reduced && (p.time > desk.blink - .09 || flick > 7.51 || flick < .48)) return 24;
    return reduced ? 200 : 57;
  }
  class FrameClock {
    constructor(draw) {
      this.draw = draw;
      this.running = false;
      this.frame = this.timer = null;
      this.tick = now => {
        this.frame = null;
        if (!this.running) return;
        const wait = this.draw(now);
        if (!this.running || this.frame !== null) return;
        if (wait > 0) {
          this.timer = setTimeout(() => {
            this.timer = null;
            this.request();
          }, wait);
        } else this.request();
      };
    }
    request() {
      if (!this.running || this.frame !== null) return;
      if (this.timer !== null) {
        clearTimeout(this.timer);
        this.timer = null;
      }
      this.frame = requestAnimationFrame(this.tick);
    }
    start() {
      this.running = true;
      this.request();
    }
    stop() {
      this.running = false;
      if (this.frame !== null) cancelAnimationFrame(this.frame);
      if (this.timer !== null) clearTimeout(this.timer);
      this.frame = this.timer = null;
    }
  }
  window.PawClock = { FrameClock, interval };
})();
