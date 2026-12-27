// The first page: what fingers do to smoke in the night, ink on paper and colour in water, and to a picture in it.
import { Fluid } from './fluid.js';
import { Looks } from './looks.js';
import { fromHex, glow, lerp, swallow } from './colour.js';
import { Picture } from './picture.js';
import { activeColours, state } from './store.js';

// How lively, how quickly at rest, how strongly rising and how colourful each of them is.
const MEDIA = {
  night: { wet: 1, calm: .22, rise: .1, ink: 1 },
  water: { wet: .6, calm: .42, rise: 0, ink: .8 },
  paper: { wet: .55, calm: .75, rise: .055, ink: .55 },
};

export class Smoke {
  constructor(stage) {
    this.stage = stage;
    this.kit = stage.kit;
    this.fluid = new Fluid(this.kit);
    this.looks = new Looks(this.kit);
    this.tool = 'paint';
    this.grip = 11; // how quickly a finger loosens a picture
    this.paused = false;
    this.auto = null;
    this.next = 0;
    this.above = [0, 1];
    this.side = 1;
    this.medium = MEDIA[state.medium] ? state.medium : 'night';
    this.picture = new Picture(this.kit);
    this.pair = null;
    this.time = 0;
  }

  resize() {
    const { canvas, level } = this.stage;
    this.fluid.fit(canvas.width, canvas.height, level);
    if (this.medium === 'water') this.looks.water.fit(this.fluid.aspect);
    this.picture.fit(canvas.width, canvas.height, state.fill);
  }

  leave() { this.pair = null; }

  clear() {
    this.fluid.clear();
    if (this.medium === 'water') this.looks.water.calm();
  }

  /** Lays a picture into the medium. It dissolves where it is touched. */
  async show(file) {
    await this.picture.load(file);
    this.stopAuto();
    this.clear();
    this.resize();
  }

  dissolve() {
    const { aspect } = this.fluid;
    this.picture.dissolve(this.last ?? [Math.random() < .5 ? 0 : aspect, Math.random() < .5 ? .1 : .9]);
  }

  /** Smoke and ink store colour in different ways, so changing the medium starts anew. */
  setMedium(medium) {
    if (medium === this.medium) return;
    this.medium = medium;
    this.resize();
    this.clear();
    this.picture.mend();
  }

  down(finger) {
    finger.colour = this.next++;
    finger.travel = 0;
    finger.side = this.side = -this.side;
    this.stopAuto();
    if (this.medium === 'water') this.copies(place => this.looks.water.touch(place(finger.at), place(finger.at), .022, .30));
  }

  up() { this.pair = null; }

  /** The colour of a stroke. With "all colours" it wanders on through the palette while painting. */
  ink(number, travel) {
    const colours = activeColours();
    if (state.colour) return fromHex(state.colour);
    const at = number + travel * 1.4, k = Math.floor(at), t = at - k;
    const a = fromHex(colours[k % colours.length]), b = fromHex(colours[(k + 1) % colours.length]);
    const s = t < .6 ? 0 : (t - .6) / .4;
    return a.map((v, i) => lerp(v, b[i], s));
  }

  pour(a, b, rgb, amount, radius, time) {
    const ink = (this.medium === 'night' ? glow(rgb) : swallow(rgb)).map(v => v * amount * MEDIA[this.medium].ink);
    this.fluid.pour(a, b, ink, radius, { rough: .75, time });
  }

  /** Every movement once for each part of the mirror. */
  copies(run) {
    const n = state.symmetry, centre = [this.fluid.aspect / 2, .5];
    if (n === 2) {
      run(p => p, v => v, 1);
      run(p => [2 * centre[0] - p[0], p[1]], v => [-v[0], v[1]], -1);
      return;
    }
    for (let i = 0; i < n; i++) {
      const c = Math.cos(i / n * 2 * Math.PI), s = Math.sin(i / n * 2 * Math.PI);
      const turn = v => [v[0] * c - v[1] * s, v[0] * s + v[1] * c];
      run(p => {
        const q = turn([p[0] - centre[0], p[1] - centre[1]]);
        return [q[0] + centre[0], q[1] + centre[1]];
      }, turn, 1);
    }
  }

  stroke(dt, time, finger, radius) {
    const { fluid, tool } = this;
    const pace = Math.hypot(...finger.speed);
    const top = 3.2, speed = pace > top ? finger.speed.map(v => v * top / pace) : finger.speed;
    finger.travel += Math.hypot(finger.at[0] - finger.from[0], finger.at[1] - finger.from[1]);
    const resting = pace < .05;
    const wave = this.medium === 'water' && !resting ? Math.min(.16, .05 + pace * .06) : 0;
    this.last = finger.at;
    this.copies((place, turn, hand) => {
      const a = place(finger.from), b = place(finger.at), v = turn(speed);
      if (wave) this.looks.water.touch(a, b, .014 + radius * .35, wave);
      if (this.picture.there) this.picture.rub(fluid, a, b, radius * (tool === 'paint' ? 1.1 : 1.7), 1 - Math.exp(-dt * this.grip), this.medium, time, tool === 'wipe');
      if (tool === 'paint') {
        const amount = dt * (3.2 + 19 * Math.min(pace, top));
        this.pour(a, b, this.ink(finger.colour, finger.travel + (resting ? finger.time / 9000 : 0)), amount, radius, time);
        if (resting) {
          // A resting finger is a source: smoke rises from it and wavers like that of a candle.
          const sway = Math.sin(time * 2.1 + finger.colour) * .12;
          const rise = turn([this.above[0] * .42 + sway * this.above[1], this.above[1] * .42 - sway * this.above[0]]);
          fluid.push(b, b, rise, radius * 1.1, 1 - Math.exp(-dt * 7));
        } else fluid.push(a, b, v.map(x => x * .72), radius * 1.3, 1 - Math.exp(-dt * 24)); // slower than the finger, so that a trail stays behind
      } else if (tool === 'stir') {
        if (!resting) fluid.push(a, b, v.map(x => x * 1.15), radius * 1.7, 1 - Math.exp(-dt * 32));
      } else if (tool === 'whirl') {
        fluid.spin(b, hand * finger.side * 1.5, radius * 2.9, 1 - Math.exp(-dt * 5));
        if (!resting) fluid.push(a, b, v, radius * 2, 1 - Math.exp(-dt * 6));
      } else if (tool === 'blow') {
        if (resting || pace < .2) fluid.spring(b, radius * 1.5, 26);
        else fluid.push(a, b, v.map(x => x * 1.9), radius * 2.6, 1 - Math.exp(-dt * 20));
      } else if (tool === 'wipe') {
        fluid.wipe(a, b, radius * 1.5, 1 - Math.exp(-dt * 24));
      }
    });
  }

  /** Two fingers: turning them makes a whirl between them, spreading blows apart, pinching draws in. */
  twoFingers(dt, [one, two]) {
    const dx = two.at[0] - one.at[0], dy = two.at[1] - one.at[1];
    const now = { ids: one.id + ':' + two.id, angle: Math.atan2(dy, dx), far: Math.max(.04, Math.hypot(dx, dy)) };
    const before = this.pair;
    this.pair = now;
    if (!before || before.ids !== now.ids) return;
    const middle = [(one.at[0] + two.at[0]) / 2, (one.at[1] + two.at[1]) / 2];
    let turn = now.angle - before.angle;
    turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
    const spin = Math.max(-9, Math.min(9, turn / dt)), spread = Math.max(-6, Math.min(6, Math.log(now.far / before.far) / dt));
    this.copies((place, _, hand) => {
      const at = place(middle);
      if (Math.abs(spin) > .35) this.fluid.spin(at, hand * spin * now.far * .5, now.far * .5, 1 - Math.exp(-dt * 14));
      if (Math.abs(spread) > .3) this.fluid.spring(at, Math.max(.06, now.far * .42), spread * 5);
    });
  }

  /** Paints by itself until a finger comes: three brushes that wander in loops, slower with a smaller `pace`. */
  startAuto(seconds = Infinity, pace = 1) {
    this.auto = { pace, left: seconds, time: Math.random() * 40, brushes: [0, 1, 2].map(i => ({ colour: this.next + i, last: null, travel: 0 })) };
    this.next += 3;
  }

  stopAuto() { this.auto = null; }

  autoStep(dt, time, radius) {
    const { auto, fluid } = this;
    auto.left -= dt;
    if (auto.left <= 0) return this.stopAuto();
    auto.time += dt;
    const t = auto.time * .95 * auto.pace, half = fluid.aspect / 2;
    auto.brushes.forEach((brush, i) => {
      const s = t + i * 2.1;
      // Breathing in and out: a brush lifts now and then, so that the picture keeps some air.
      const weight = Math.max(0, Math.sin(s * .8 + i * 1.7)) ** .7;
      const at = [
        half + half * (.62 * Math.sin(s * 1.13 + i) + .26 * Math.sin(s * 2.31 + i * 2.6)),
        .56 + .25 * Math.sin(s * .87 + i * 2.4) + .10 * Math.sin(s * 2.7 + i),
      ];
      if (brush.last && weight > .02) {
        const v = [(at[0] - brush.last[0]) / dt, (at[1] - brush.last[1]) / dt];
        const from = brush.last, pace = Math.hypot(...v);
        brush.travel += pace * dt * .6;
        this.copies((place, turn) => {
          this.pour(place(from), place(at), this.ink(brush.colour, brush.travel), dt * 13 * pace * weight, radius * (.45 + .5 * weight), time);
          fluid.push(place(from), place(at), turn(v).map(x => x * .55), radius * 1.3, 1 - Math.exp(-dt * 18 * weight));
        });
      }
      brush.last = at;
    });
  }

  frame(dt, time, fingers) {
    this.time = time;
    const radius = .014 + .062 * state.brush ** 1.4;
    if (this.auto && !this.paused) this.autoStep(dt, time, radius);
    // A held picture stays as it is; touching it lets it flow on.
    if (this.paused && fingers.length) this.onWake?.();
    for (const finger of fingers) this.stroke(dt, time, finger, radius);
    if (fingers.length === 2) this.twoFingers(dt, fingers); else this.pair = null;
    if (!this.paused) {
      const { wet, calm, rise } = MEDIA[this.medium];
      this.picture.step(this.fluid, dt, this.medium, time);
      if (this.medium === 'water') this.looks.water.step(dt);
      this.fluid.step(dt, {
        swirl: (1 + 30 * state.swirl ** 2) * wet,
        calm: calm + (1 - state.swirl) * .35,
        fade: state.stay > .985 ? 0 : .9 * (1 - state.stay) ** 2.2 + .004,
        less: state.stay > .985 ? 0 : .004,
        lift: this.above.map(v => v * (state.tilt ? 1.5 * wet : rise)),
      });
    }
    this.draw();
  }

  draw() { this.looks.show(this.fluid, this.medium, this.picture, this.time); }
}
