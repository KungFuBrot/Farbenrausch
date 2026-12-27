// The canvas behind everything: fingers, the clock and the scene that is being shown.
import { Kit } from './gl.js';
import { WORST } from './fluid.js';

const TAP_TIME = 260, TAP_WAY = 12;

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.kit = new Kit(canvas);
    this.scene = null;
    this.fingers = new Map();
    this.inset = [0, 0, 0, 0];
    this.time = 0;
    this.level = 1;
    this.slow = { sum: 0, frames: 0 };
    this.onTouch = null;
    this.pace = 0; // least milliseconds between two pictures, 0: as many as the screen shows
    this.each = null; // called before every picture
    this.resting = null; // tells that nothing moves and no new picture is needed
    this.#listen();
    this.layout();
    canvas.addEventListener('webglcontextlost', e => e.preventDefault());
    // After the system took the graphics memory away, a fresh start is the honest way back.
    canvas.addEventListener('webglcontextrestored', () => location.reload());
    addEventListener('resize', () => this.layout());
    document.addEventListener('visibilitychange', () => { this.last = 0; });
    requestAnimationFrame(now => this.#tick(now));
  }

  /** Space around the canvas in CSS pixels: top, right, bottom, left. */
  layout(inset = this.inset) {
    this.inset = inset;
    const [top, right, bottom, left] = inset;
    const w = Math.max(80, innerWidth - left - right), h = Math.max(80, innerHeight - top - bottom);
    Object.assign(this.canvas.style, { top: top + 'px', left: left + 'px', width: w + 'px', height: h + 'px' });
    // Smoke is soft: more than about two million points cost time and show nothing new.
    const ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(2.3e6 / (w * h)));
    const cw = Math.round(w * ratio), ch = Math.round(h * ratio);
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
    }
    this.width = w;
    this.height = h;
    this.aspect = w / h;
    this.scene?.resize?.();
  }

  show(scene, inset = [0, 0, 0, 0]) {
    if (this.scene === scene) return this.layout(inset);
    this.scene?.leave?.();
    this.fingers.clear();
    this.scene = null;
    this.layout(inset);
    this.scene = scene;
    this.begun = false;
    this.last = 0;
    this.slow = { sum: 0, frames: 0 };
    scene?.enter?.();
    scene?.resize?.();
  }

  #place(event) {
    return [(event.clientX - this.inset[3]) / this.height, 1 - (event.clientY - this.inset[0]) / this.height];
  }

  #listen() {
    const { canvas } = this;
    canvas.addEventListener('pointerdown', event => {
      if (event.button > 0) return;
      try { canvas.setPointerCapture(event.pointerId); } catch { /* A made-up event in a test has no pointer. */ }
      const at = this.#place(event);
      const finger = {
        id: event.pointerId, at, from: at, start: at, speed: [0, 0], since: performance.now(), way: 0, moved: false, fresh: true,
      };
      this.fingers.set(event.pointerId, finger);
      this.onTouch?.(true);
      this.scene?.down?.(finger);
    });
    canvas.addEventListener('pointermove', event => {
      const finger = this.fingers.get(event.pointerId);
      if (!finger) return;
      const at = this.#place(event);
      finger.way += Math.hypot(at[0] - finger.at[0], at[1] - finger.at[1]) * this.height;
      if (finger.way > TAP_WAY) finger.moved = true;
      finger.at = at;
    });
    const up = event => {
      const finger = this.fingers.get(event.pointerId);
      if (!finger) return;
      this.fingers.delete(event.pointerId);
      const tap = event.type === 'pointerup' && !finger.moved && performance.now() - finger.since < TAP_TIME;
      this.scene?.up?.(finger, tap);
      if (tap) this.scene?.tap?.(finger.at);
      if (!this.fingers.size) this.onTouch?.(false);
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, up);
    canvas.addEventListener('contextmenu', event => event.preventDefault());
  }

  #tick(now) {
    requestAnimationFrame(next => this.#tick(next));
    if (!this.scene || document.hidden) return;
    if (this.pace && this.last && now - this.last < this.pace) return;
    if (this.resting?.() && !this.fingers.size) return;
    const passed = this.last ? (now - this.last) / 1000 : 1 / 60;
    this.last = now;
    this.advance(Math.min(Math.max(passed, 1 / 240), 1 / 30));
    this.#watch(passed);
  }

  /** One picture; tests call it directly to run faster than the clock. */
  advance(dt) {
    this.begun = true;
    this.time += dt;
    for (const finger of this.fingers.values()) {
      const jump = [finger.at[0] - finger.from[0], finger.at[1] - finger.from[1]];
      // A little inertia, so that the speed does not flicker with uneven touch reports.
      finger.speed = finger.speed.map((v, i) => v * .35 + jump[i] / dt * .65);
      finger.time = performance.now() - finger.since;
    }
    this.each?.(dt, [...this.fingers.values()]);
    this.scene.frame(dt, this.time, [...this.fingers.values()]);
    for (const finger of this.fingers.values()) {
      finger.from = finger.at;
      finger.fresh = false;
    }
  }

  /** Too slow for a while: calculate a little coarser. Goes only one way, so that nothing swings to and fro. */
  #watch(passed) {
    if (passed > .25 || this.scene.steady) return;
    this.slow.sum += passed;
    if (++this.slow.frames < 80) return;
    const average = this.slow.sum / this.slow.frames;
    this.slow = { sum: 0, frames: 0 };
    if (average > (this.pace ? .045 : .0235) && this.level < WORST) {
      this.level++;
      this.scene.resize?.();
    }
  }

  /** The current picture as a PNG, as fine as the screen can show it, so that it also makes a good wallpaper. */
  picture() {
    const { scene, canvas } = this;
    // A quick finger may ask before anything has been drawn.
    if (!this.begun) this.advance(1 / 60);
    const take = source => new Promise(done => source.toBlob(done, 'image/png'));
    if (scene.canvas) return take(scene.canvas);
    const { width, height } = canvas;
    const ratio = Math.max(width / this.width, Math.min(devicePixelRatio || 1, 3.5, Math.sqrt(9e6 / (this.width * this.height))));
    canvas.width = Math.round(this.width * ratio);
    canvas.height = Math.round(this.height * ratio);
    scene.draw();
    const shot = take(canvas);
    canvas.width = width;
    canvas.height = height;
    scene.draw();
    return shot;
  }
}
