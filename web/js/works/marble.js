// Marbled paper: drops of paint on water, combed with fine tools. Every drop is an outline of points, and
// each tool moves the points with a formula after Aubrey Jaffer's "Mathematical Marbling", which keeps areas.
import { byLightness, fromHex, toHex, toLab, fromLab } from '../colour.js';
import { activeColours } from '../store.js';
import { between, pick } from './common.js';

const FINE = .0065, MOST_POINTS = 90000;

export class Marble {
  constructor(stage) {
    this.stage = stage;
    this.canvas = document.getElementById('sheet');
    this.pen = this.canvas.getContext('2d');
    this.drops = [];
    this.jobs = [];
    this.pattern = -1;
    this.steady = true;
    this.recolour();
  }

  enter() {
    this.canvas.hidden = false;
    this.resize();
    this.shuffle();
  }

  leave() {
    this.canvas.hidden = true;
    this.canvas.width = this.canvas.height = 1;
    this.drops = [];
  }

  resize() {
    const { stage, canvas } = this;
    const ratio = Math.min(devicePixelRatio || 1, 3, Math.sqrt(4.5e6 / (stage.width * stage.height)));
    canvas.width = Math.round(stage.width * ratio);
    canvas.height = Math.round(stage.height * ratio);
    this.grain = null;
    this.dirty = true;
  }

  recolour() {
    const before = this.colours;
    const sorted = byLightness(activeColours());
    this.colours = activeColours();
    // The water shows as paper in a breath of the brightest colour.
    const [L, a, b] = toLab(fromHex(sorted.at(-1)));
    this.bath = toHex(fromLab([Math.max(.93, L), a * .3, b * .3]));
    if (before) for (const drop of this.drops) drop.colour = drop.index < 0 ? this.bath : this.colours[drop.index % this.colours.length];
    this.dirty = true;
  }

  // ---- the tools ----

  /** Paint flows in at `c`: everything else moves outwards and keeps its area. */
  swell(c, area) {
    this.move((x, y, out) => {
      const dx = x - c[0], dy = y - c[1], s = Math.sqrt(1 + area / Math.max(dx * dx + dy * dy, 1e-9));
      out[0] = c[0] + dx * s;
      out[1] = c[1] + dy * s;
    });
  }

  /** A stylus moves through the water by `v`; nothing is compressed on the way. */
  draw_(at, v, width) {
    const length = Math.hypot(v[0], v[1]);
    if (length < 1e-6) return;
    const steps = Math.min(24, Math.ceil(length / (width * .4)));
    const ux = v[0] / length, uy = v[1] / length, part = length / steps;
    for (let i = 0; i < steps; i++) {
      const cx = at[0] + v[0] * (i + .5) / steps, cy = at[1] + v[1] * (i + .5) / steps;
      this.move((x, y, out) => {
        const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy) + 1e-6;
        if (r > width * 9) { out[0] = x; out[1] = y; return; }
        const along = dx * ux + dy * uy, across = -dx * uy + dy * ux;
        const e = part * Math.exp(-r / width);
        const p = e * (1 - across * across / (r * width)), q = e * along * across / (r * width);
        out[0] = x + p * ux - q * uy;
        out[1] = y + p * uy + q * ux;
      });
    }
  }

  /** Many parallel tines at once. With `zigzag` neighbours go in opposite directions. */
  comb(direction, spacing, way, sharp, shift = 0, zigzag = false) {
    const [ux, uy] = direction;
    this.move((x, y, out) => {
      const across = (-x * uy + y * ux + shift) / spacing, line = Math.round(across);
      const d = Math.abs(across - line) * spacing;
      const s = way * Math.exp(-d / sharp) * (zigzag && line & 1 ? -1 : 1);
      out[0] = x + ux * s;
      out[1] = y + uy * s;
    });
  }

  whirl(c, angle, width) {
    this.move((x, y, out) => {
      const dx = x - c[0], dy = y - c[1], r = Math.hypot(dx, dy);
      const g = angle * Math.exp(-r / width), cos = Math.cos(g), sin = Math.sin(g);
      out[0] = c[0] + dx * cos - dy * sin;
      out[1] = c[1] + dx * sin + dy * cos;
    });
  }

  move(formula) {
    const out = [0, 0];
    for (const { points } of this.drops) {
      for (let i = 0; i < points.length; i += 2) {
        formula(points[i], points[i + 1], out);
        points[i] = out[0];
        points[i + 1] = out[1];
      }
    }
    this.dirty = true;
  }

  /** Stretched outlines get new points, crowded ones lose some; drops that floated far away are let go. */
  tidy() {
    const total = this.drops.reduce((sum, drop) => sum + drop.points.length / 2, 0);
    const fine = FINE * Math.max(1, total / MOST_POINTS * 1.6), { aspect } = this.stage;
    this.drops = this.drops.filter(drop => {
      const { points } = drop, next = [];
      let near = false;
      for (let i = 0; i < points.length; i += 2) {
        const x = points[i], y = points[i + 1];
        const j = (i + 2) % points.length, dx = points[j] - x, dy = points[j + 1] - y;
        if (x > -.35 && x < aspect + .35 && y > -.35 && y < 1.35) near = true;
        const far = Math.hypot(dx, dy);
        const n = next.length;
        if (n > 24 && Math.hypot(x - next[n - 2], y - next[n - 1]) < fine * .16) continue;
        next.push(x, y);
        const parts = Math.min(6, Math.ceil(far / fine));
        for (let k = 1; k < parts; k++) next.push(x + dx * k / parts, y + dy * k / parts);
      }
      drop.points = next;
      return near;
    });
  }

  // ---- drops ----

  /** A drop that grows until it has reached `radius`. */
  drip(at, radius, index = this.turn++) {
    const start = .004, points = [];
    this.swell(at, start * start);
    for (let i = 0; i < 48; i++) points.push(at[0] + start * Math.cos(i / 48 * 2 * Math.PI), at[1] + start * Math.sin(i / 48 * 2 * Math.PI));
    const drop = { points, index, colour: index < 0 ? this.bath : this.colours[index % this.colours.length] };
    this.drops.push(drop);
    this.jobs.push({ kind: 'swell', at, left: radius * radius, rate: radius * radius / .22 });
    return drop;
  }

  shuffle() {
    this.drops = [];
    this.jobs = [];
    this.turn = Math.floor(Math.random() * 5);
    this.pattern = (this.pattern + 1) % 4;
    this.plan = [];
    const { aspect } = this.stage;
    const drop = (time, at, radius, index) => this.plan.push({ time, run: () => this.drip(at, radius, index) });
    const job = (time, values) => this.plan.push({ time, run: () => this.jobs.push(values) });
    const spread = (count, pace, low, high) => {
      const places = [];
      for (let i = 0; i < count; i++) {
        let best = null, free = -1;
        for (let k = 0; k < 10; k++) {
          const p = [between(-.04, aspect + .04), between(-.02, 1.02)];
          const f = Math.min(9, ...places.map(q => Math.hypot(p[0] - q[0], p[1] - q[1])));
          if (f > free) { free = f; best = p; }
        }
        places.push(best);
        drop(i * pace, best, between(low, high));
      }
      return count * pace + .4;
    };
    const area = Math.sqrt(aspect);
    if (this.pattern === 0) {
      // Bouquet: combed waves, then whirls.
      let t = spread(34, .07, .07 * area, .12 * area);
      job(t, { kind: 'comb', direction: [0, 1], spacing: .13, way: .34, sharp: .035, zigzag: true, time: 1.4 });
      job(t += 1.5, { kind: 'comb', direction: [1, 0], spacing: .062, way: .11, sharp: .016, time: 1.2 });
      for (let i = 0; i < 4; i++) {
        const at = [aspect * (.28 + .44 * (i % 2)), .2 + i * .2];
        job(t + 1.3 + i * .35, { kind: 'whirl', at, angle: (i % 2 ? -1 : 1) * 3.4, width: .062, time: 1.5 });
      }
    } else if (this.pattern === 1) {
      // Rings within rings, drawn into hearts.
      const centres = [[.5, .52], [.12, .86], [.9, .16]];
      let t = 0;
      for (let ring = 0; ring < 13; ring++) {
        centres.forEach((c, k) => drop(t + k * .05, [aspect * c[0], c[1]], (k ? .066 : .088) * area, ring % 2 ? ring >> 1 : -1));
        t += .19;
      }
      t += .4;
      for (let i = 0; i < 8; i++) {
        const g = i / 8 * 2 * Math.PI, inward = i % 2 === 0, r = .4 * Math.min(1, aspect * 1.25), c = [aspect * .5, .52];
        const rim = [c[0] + Math.cos(g) * r, c[1] + Math.sin(g) * r], near = [c[0] + Math.cos(g) * r * .1, c[1] + Math.sin(g) * r * .1];
        job(t + i * .24, { kind: 'draw', from: inward ? rim : near, to: inward ? near : rim, width: .016, time: .6 });
      }
    } else if (this.pattern === 2) {
      // Peacock: fine comb there and back.
      let t = spread(40, .06, .06 * area, .11 * area);
      job(t, { kind: 'comb', direction: [0, 1], spacing: .1, way: .42, sharp: .03, time: 1.3 });
      job(t += 1.35, { kind: 'comb', direction: [0, -1], spacing: .1, shift: .05, way: .42, sharp: .03, time: 1.3 });
      job(t += 1.4, { kind: 'comb', direction: [1, 0], spacing: .034, way: .075, sharp: .009, time: 1.4 });
    } else {
      // Stones: large drops, small ones between them and a slow current.
      const t = spread(26, .1, .08 * area, .14 * area);
      for (let i = 0; i < 46; i++) drop(t + i * .05, [between(0, aspect), between(0, 1)], between(.012, .034) * area, i % 3 ? undefined : -1);
      job(t + 2.6, { kind: 'whirl', at: [aspect * .35, .62], angle: 1.5, width: .3, time: 2.6 });
      job(t + 3.4, { kind: 'whirl', at: [aspect * .75, .25], angle: -1.4, width: .26, time: 2.6 });
    }
    this.plan.sort((a, b) => a.time - b.time);
    this.clock = 0;
  }

  tap(at) { this.drip(at, between(.03, .055) * Math.sqrt(this.stage.aspect)); }

  work(job, dt) {
    if (job.kind === 'swell') {
      const area = Math.min(job.left, job.rate * dt);
      this.swell(job.at, area);
      job.left -= area;
      return job.left > 1e-9;
    }
    const before = job.done ?? 0;
    const ease = t => t * t * (3 - 2 * t);
    job.done = Math.min(1, before + dt / job.time);
    const part = ease(job.done) - ease(before);
    if (job.kind === 'comb') this.comb(job.direction, job.spacing, job.way * part, job.sharp, job.shift, job.zigzag);
    if (job.kind === 'whirl') this.whirl(job.at, job.angle * part, job.width);
    if (job.kind === 'draw') {
      const way = [job.to[0] - job.from[0], job.to[1] - job.from[1]], s = ease(before);
      this.draw_([job.from[0] + way[0] * s, job.from[1] + way[1] * s], way.map(v => v * part), job.width);
    }
    return job.done < 1;
  }

  frame(dt, time, fingers) {
    this.clock += dt;
    while (this.plan.length && this.plan[0].time <= this.clock) this.plan.shift().run();
    this.jobs = this.jobs.filter(job => this.work(job, dt));
    for (const finger of fingers) {
      if (finger.moved) {
        const way = [finger.at[0] - finger.from[0], finger.at[1] - finger.from[1]];
        this.draw_(finger.from, way, .024);
      } else if (finger.time > 260) {
        // A resting finger lets one drop grow and grow.
        if (!finger.drop) finger.drop = this.drip(finger.at, .02);
        this.swell(finger.at, dt * .012);
      }
    }
    if (this.dirty) {
      this.tidy();
      this.draw();
      this.dirty = false;
    }
  }

  draw() {
    const { pen, canvas } = this, h = canvas.height;
    pen.fillStyle = this.bath;
    pen.fillRect(0, 0, canvas.width, h);
    for (const { points, colour } of this.drops) {
      pen.beginPath();
      // Curves through the middles of the edges, so that no corners show.
      const n = points.length;
      pen.moveTo((points[n - 2] + points[0]) / 2 * h, (1 - (points[n - 1] + points[1]) / 2) * h);
      for (let i = 0; i < n; i += 2) {
        const j = (i + 2) % n;
        pen.quadraticCurveTo(points[i] * h, (1 - points[i + 1]) * h, (points[i] + points[j]) / 2 * h, (1 - (points[i + 1] + points[j + 1]) / 2) * h);
      }
      pen.closePath();
      pen.fillStyle = colour;
      pen.fill();
    }
    pen.globalCompositeOperation = 'multiply';
    pen.fillStyle = this.grain ??= this.paper();
    pen.fillRect(0, 0, canvas.width, h);
    pen.globalCompositeOperation = 'source-over';
  }

  /** Fibres of handmade paper as a tile. */
  paper() {
    const size = 320, tile = Object.assign(document.createElement('canvas'), { width: size, height: size });
    const pen = tile.getContext('2d'), image = pen.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const v = 246 + Math.random() * 9;
      image.data.set([v, v, v - 1, 255], i * 4);
    }
    pen.putImageData(image, 0, 0);
    pen.lineCap = 'round';
    for (let i = 0; i < 150; i++) {
      const x = Math.random() * size, y = Math.random() * size, g = Math.random() * 6.28, l = between(5, 16);
      pen.strokeStyle = pick(['rgba(120,105,85,.10)', 'rgba(255,255,255,.22)']);
      pen.lineWidth = between(.4, 1);
      pen.beginPath();
      pen.moveTo(x, y);
      pen.quadraticCurveTo(x + Math.cos(g) * l * .6, y + Math.sin(g) * l * .6 + between(-3, 3), x + Math.cos(g) * l, y + Math.sin(g) * l);
      pen.stroke();
    }
    return this.pen.createPattern(tile, 'repeat');
  }
}
