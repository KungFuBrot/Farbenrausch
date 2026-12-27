// Ink garden: flowers of ink grow on wet paper and slowly run.
import { Fluid } from '../fluid.js';
import { Looks } from '../looks.js';
import { fromHex, swallow, toLch, fromLch } from '../colour.js';
import { activeColours } from '../store.js';
import { between, pick } from './common.js';

const curve = (a, m, b, t) => [0, 1].map(i => (1 - t) ** 2 * a[i] + 2 * t * (1 - t) * m[i] + t * t * b[i]);

export class Garden {
  constructor(stage) {
    this.stage = stage;
    this.fluid = new Fluid(stage.kit);
    this.looks = new Looks(stage.kit);
    this.recolour();
  }

  enter() { this.shuffle(); }

  leave() {
    this.fluid.release();
    this.looks.release();
  }

  resize() {
    const { canvas, level } = this.stage;
    this.fluid.fit(canvas.width, canvas.height, level);
  }

  recolour() { this.colours = activeColours().map(fromHex); }

  shuffle() {
    this.flowers = [];
    this.wait = .3;
    this.planted = 0;
    this.spots = [];
    if (this.fluid.dye) this.fluid.clear();
  }

  tap(at) { this.plant(at); }

  plant(at = null) {
    const { aspect } = this.fluid;
    if (!at) {
      // The place farthest from the flowers already there, out of a few tries.
      let best = -1;
      for (let i = 0; i < 14; i++) {
        const spot = [aspect * between(.12, .88), between(.36, .86)];
        const free = Math.min(9, ...this.spots.map(s => Math.hypot(s[0] - spot[0], s[1] - spot[1])));
        if (free > best) { best = free; at = spot; }
      }
    }
    this.spots.push(at);
    if (this.spots.length > 6) this.spots.shift();
    const lightness = c => toLch(c)[0];
    const isGreen = c => { const [, k, h] = toLch(c); return k > .05 && h > 105 && h < 190; };
    // Green is for the leaves, as long as there are other colours to bloom in.
    const blooms = this.colours.filter(c => !isGreen(c)), petals = blooms.length ? blooms : this.colours;
    const lively = [...petals].sort((a, b) => toLch(b)[1] - toLch(a)[1]);
    const petal = this.planted++ % 2 ? pick(petals) : pick(lively.slice(0, 3));
    const others = petals.filter(c => c !== petal);
    const heart = others.length ? pick(others) : petal;
    // Stems and leaves: the greenest colour of the palette, or its darkest one moved towards green.
    const green = this.colours.find(isGreen);
    const dark = [...this.colours].sort((a, b) => lightness(a) - lightness(b))[0];
    const stem = green ? fromLch([Math.min(lightness(green), .5), .09, toLch(green)[2]]) : fromLch([Math.min(.42, lightness(dark) + .08), .055, 150]);
    const size = between(.075, .125) * Math.min(1, aspect * 1.35);
    this.flowers.push({
      at, size, petal, heart, stem, t: 0, turn: between(0, 6.28),
      root: [at[0] + between(-.12, .12) * aspect, -.03], lean: between(-.09, .09),
      petals: pick([5, 5, 6, 7, 8]), kind: pick(['round', 'round', 'pointed', 'bell']),
      leaves: [between(.3, .42), between(.5, .68)].map((s, i) => ({ s, side: i % 2 ? 1 : -1, long: size * between(.8, 1.15) })),
      grow: Math.max(.5, at[1] * 1.9),
    });
  }

  /** A bit of a brush stroke, or a dot if a and b are the same. */
  pour(a, b, rgb, amount, radius) {
    this.fluid.pour(a, b, swallow(rgb).map(v => v * amount), radius, { rough: .42, glaze: true });
  }

  grow(flower, dt) {
    const { at, root, size } = flower, { fluid } = this;
    const from = flower.t;
    flower.t += dt;
    const middle = [(at[0] + root[0]) / 2 + flower.lean, at[1] * .55];
    if (from < flower.grow) {
      const s0 = from / flower.grow, s1 = Math.min(1, flower.t / flower.grow);
      const a = curve(root, middle, at, s0), b = curve(root, middle, at, s1);
      this.pour(a, b, flower.stem, .85, .0046 - .0014 * s1);
    }
    for (const leaf of flower.leaves) {
      const t = (flower.t - leaf.s * flower.grow - .15) / .9, t0 = t - dt / .9;
      if (t <= 0 || t0 >= 1) continue;
      const base = curve(root, middle, at, leaf.s);
      const tip = s => [base[0] + leaf.side * leaf.long * s, base[1] + leaf.long * (.75 * s - .55 * s * s)];
      const s = Math.min(1, t), wide = Math.sin(Math.PI * Math.min(.995, s ** .8 * .97 + .03));
      this.pour(tip(Math.max(0, t0)), tip(s), flower.stem, .95 - .3 * s, .0015 + .0155 * wide * leaf.long / .1);
    }
    const bloom = flower.t - flower.grow - .1;
    if (bloom < 0) return true;
    const rings = [
      { start: 0, time: 1.5, reach: 1, count: flower.petals, colour: flower.petal, wide: 1, strong: .74 },
      { start: .9, time: 1.1, reach: .55, count: flower.petals, colour: flower.heart, wide: .5, strong: .8, half: true },
    ];
    for (const ring of rings) {
      const t = (bloom - ring.start) / ring.time, t0 = t - dt / ring.time;
      if (t <= 0 || t0 >= 1) continue;
      const s0 = Math.max(0, t0), s = Math.min(1, t);
      for (let i = 0; i < ring.count; i++) {
        let angle = flower.turn + (i + (ring.half ? .5 : 0)) / ring.count * 2 * Math.PI;
        let reach = size * ring.reach * (1 + .14 * Math.sin(i * 7.3 + flower.turn));
        if (flower.kind === 'bell') { angle = Math.PI / 2 + (i / (ring.count - 1) - .5) * 2.7; reach *= .95 + .3 * Math.abs(i / (ring.count - 1) - .5); }
        const bend = flower.kind === 'pointed' ? .5 : .18;
        const place = q => {
          const g = angle + bend * q * q, r = reach * (.12 + .88 * q);
          return [at[0] + Math.cos(g) * r, at[1] + Math.sin(g) * r * .94];
        };
        // Petals swell towards the end when round and taper off when pointed.
        const body = flower.kind === 'pointed' ? Math.sin(Math.PI * (.1 + .89 * s ** .9))
          : s < .62 ? .22 + .78 * Math.sin(Math.PI / 2 * s / .62) : Math.sqrt(Math.max(0, 1 - ((s - .62) / .385) ** 2));
        const wide = size * ring.wide * body * (1.85 / ring.count + .05);
        const a = place(s0), b = place(s);
        this.pour(a, b, ring.colour, ring.strong * (1.35 - .6 * s) * (1 + .22 * Math.sin(i * 4.1 + flower.turn * 3)), wide);
        fluid.push(a, b, [Math.cos(angle) * reach * .2, Math.sin(angle) * reach * .2], wide, 1 - Math.exp(-dt * 2.5));
      }
    }
    // Pollen at last.
    if (bloom > 1.9 && from - flower.grow - .1 <= 1.9) {
      const dot = fromLch([.34, .07, toLch(flower.heart)[2]]);
      for (let i = 0; i < 15; i++) {
        const g = i * 2.39996, r = size * .052 * Math.sqrt(i + .5), p = [at[0] + Math.cos(g) * r, at[1] + Math.sin(g) * r];
        this.pour(p, p, dot, 1.3, .0032);
      }
    }
    return bloom < 3;
  }

  frame(dt, time, fingers) {
    this.wait -= dt;
    if (this.wait <= 0) {
      this.plant();
      this.wait = this.planted < 6 ? 1.5 : 8;
    }
    this.flowers = this.flowers.filter(flower => this.grow(flower, dt));
    for (const finger of fingers) {
      const pace = Math.hypot(...finger.speed);
      if (pace > .05) this.fluid.push(finger.from, finger.at, finger.speed.map(v => v * Math.min(1, 1.6 / pace)), .055, 1 - Math.exp(-dt * 12));
    }
    this.fluid.step(dt, { swirl: 3, calm: 1.7, fade: .024, less: .001 });
    this.draw();
  }

  draw() { this.looks.show(this.fluid, 'paper'); }
}
