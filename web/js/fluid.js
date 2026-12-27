// A flowing medium on the graphics chip, after Jos Stam's "Stable Fluids".
// Smoke, ink and paint all use it, only with different settings and a different last pass.
//
// Places: x from 0 to `aspect`, y from 0 (bottom) to 1 (top). Speeds: screen heights per second.
import { NOISE } from './gl.js';

const CURL = `
in vec2 uv; out vec4 o;
uniform sampler2D vel; uniform vec2 px;
void main() {
  float l = texture(vel, uv - vec2(px.x, 0)).y, r = texture(vel, uv + vec2(px.x, 0)).y;
  float b = texture(vel, uv - vec2(0, px.y)).x, t = texture(vel, uv + vec2(0, px.y)).x;
  o = vec4(.5 * (r - l - t + b) / px.y, 0, 0, 1);
}`;

// Vorticity confinement gives back the small whirls that the coarse grid swallows. Density pulls along `lift`.
const FORCE = `
in vec2 uv; out vec4 o;
uniform sampler2D vel, curl, dye; uniform vec2 px, lift; uniform float dt, swirl, fade;
void main() {
  float l = abs(texture(curl, uv - vec2(px.x, 0)).x), r = abs(texture(curl, uv + vec2(px.x, 0)).x);
  float b = abs(texture(curl, uv - vec2(0, px.y)).x), t = abs(texture(curl, uv + vec2(0, px.y)).x);
  float c = texture(curl, uv).x;
  vec2 n = vec2(r - l, t - b);
  n /= length(n) + .5; // weak differences are only noise, they must not grow into frayed rims
  vec2 v = texture(vel, uv).xy;
  v += dt * swirl * px.y * c * vec2(n.y, -n.x);
  if (lift != vec2(0)) {
    vec4 d = texture(dye, uv);
    v += dt * lift * min(2., max(d.r, max(d.g, d.b)));
  }
  o = vec4(clamp(v * fade, -6., 6.), 0, 1);
}`;

const DIVERGENCE = `
in vec2 uv; out vec4 o;
uniform sampler2D vel; uniform vec2 px; uniform float aspect, open;
uniform vec4 springs[4]; // place, radius, strength: above 0 blows apart, below 0 draws in
void main() {
  vec2 c = texture(vel, uv).xy;
  float l = texture(vel, uv - vec2(px.x, 0)).x, r = texture(vel, uv + vec2(px.x, 0)).x;
  float b = texture(vel, uv - vec2(0, px.y)).y, t = texture(vel, uv + vec2(0, px.y)).y;
  if (open < .5) {
    if (uv.x < px.x) l = -c.x;
    if (uv.x > 1. - px.x) r = -c.x;
    if (uv.y < px.y) b = -c.y;
    if (uv.y > 1. - px.y) t = -c.y;
  }
  float d = .5 * (r - l + t - b);
  for (int i = 0; i < 4; i++) {
    if (springs[i].w == 0.) continue;
    vec2 q = (vec2(uv.x * aspect, uv.y) - springs[i].xy) / springs[i].z;
    d -= springs[i].w * exp(-dot(q, q)) * px.y;
  }
  o = vec4(d, 0, 0, 1);
}`;

const PRESSURE = `
in vec2 uv; out vec4 o;
uniform sampler2D prs, div; uniform vec2 px; uniform float open;
void main() {
  float c = texture(prs, uv).x;
  float l = texture(prs, uv - vec2(px.x, 0)).x, r = texture(prs, uv + vec2(px.x, 0)).x;
  float b = texture(prs, uv - vec2(0, px.y)).x, t = texture(prs, uv + vec2(0, px.y)).x;
  if (open > .5) {
    if (uv.x < px.x) l = -c;
    if (uv.x > 1. - px.x) r = -c;
    if (uv.y < px.y) b = -c;
    if (uv.y > 1. - px.y) t = -c;
  }
  o = vec4((l + r + b + t - texture(div, uv).x) * .25, 0, 0, 1);
}`;

const GRADIENT = `
in vec2 uv; out vec4 o;
uniform sampler2D prs, vel; uniform vec2 px;
void main() {
  float l = texture(prs, uv - vec2(px.x, 0)).x, r = texture(prs, uv + vec2(px.x, 0)).x;
  float b = texture(prs, uv - vec2(0, px.y)).x, t = texture(prs, uv + vec2(0, px.y)).x;
  o = vec4(texture(vel, uv).xy - .5 * vec2(r - l, t - b), 0, 1);
}`;

const MOVE_SPEED = `
in vec2 uv; out vec4 o;
uniform sampler2D vel; uniform float dt, aspect;
void main() { o = vec4(texture(vel, uv - dt * texture(vel, uv).xy / vec2(aspect, 1)).xy, 0, 1); }`;

// Colours travel with a sharp (Catmull-Rom) lookup, a plain one would blur the fine threads within a second.
const MOVE_DYE = `
in vec2 uv; out vec4 o;
uniform sampler2D vel, dye; uniform vec2 px, cell; uniform float dt, aspect, keep, open, less;
void main() {
  vec2 at = uv - dt * texture(vel, uv).xy / vec2(aspect, 1);
  vec2 s = at / px - .5, i = floor(s), f = s - i;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w12 = w1 + w2;
  vec2 p0 = (i - .5) * px, p12 = (i + .5 + w2 / w12) * px, p3 = (i + 2.5) * px;
  vec4 c = texture(dye, vec2(p12.x, p0.y)) * w12.x * w0.y
         + texture(dye, vec2(p0.x, p12.y)) * w0.x * w12.y
         + texture(dye, vec2(p12.x, p12.y)) * w12.x * w12.y
         + texture(dye, vec2(p3.x, p12.y)) * w3.x * w12.y
         + texture(dye, vec2(p12.x, p3.y)) * w12.x * w3.y;
  c /= w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  // The sharp lookup may overshoot: stay between the four neighbours.
  vec2 g = (i + .5) * px;
  vec4 a0 = texture(dye, g), a1 = texture(dye, g + vec2(px.x, 0)), a2 = texture(dye, g + vec2(0, px.y)), a3 = texture(dye, g + px);
  c = clamp(c, min(min(a0, a1), min(a2, a3)), max(max(a0, a1), max(a2, a3)));
  // Where the flow spreads, smoke gets thinner, and thicker where it gathers. Without this it would multiply.
  float spread = (texture(vel, uv + vec2(cell.x, 0)).x - texture(vel, uv - vec2(cell.x, 0)).x
                + texture(vel, uv + vec2(0, cell.y)).y - texture(vel, uv - vec2(0, cell.y)).y) / (2. * cell.y);
  c *= clamp(1. - dt * spread, .7, 1.3);
  if (open > .5) c *= step(0., at.x) * step(at.x, 1.) * step(0., at.y) * step(at.y, 1.);
  o = max(c * keep - less, 0.);
}`;

const SEGMENT = `
uniform vec2 a, b; uniform float radius, aspect;
float away(vec2 p) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-9), 0., 1.)) / radius;
}`;

const PUSH = SEGMENT + `
in vec2 uv; out vec4 o;
uniform vec2 speed; uniform float strength, turn;
void main() {
  vec2 p = vec2(uv.x * aspect, uv.y);
  float d = away(p);
  if (turn != 0.) {
    vec2 q = (p - b) / radius;
    o = vec4(turn * vec2(-q.y, q.x) * 1.65 * exp(-.5 * d * d), 0, strength * exp(-.4 * d * d));
  } else o = vec4(speed, 0, strength * exp(-d * d));
}`;

const POUR = SEGMENT + NOISE + `
in vec2 uv; out vec4 o;
uniform vec4 ink; uniform float rough, time, glaze;
void main() {
  vec2 p = vec2(uv.x * aspect, uv.y);
  float d = away(p);
  float f = glaze > .5
    // A brush full of wet colour: a clear edge, and a little more pigment along the middle.
    ? exp(-pow(d, 10.)) * (1. - .34 * d * d) * mix(1., 1.9 * fbm(p * 34.), rough)
    : exp(-d * d) * mix(1., 1.9 * fbm(p / radius * 1.3 + time * vec2(.7, -1.1)), rough);
  o = ink * f;
}`;

const WIPE = SEGMENT + `
in vec2 uv; out vec4 o;
uniform float strength;
void main() { float d = away(vec2(uv.x * aspect, uv.y)); o = vec4(0, 0, 0, strength * exp(-d * d)); }`;

const COPY = `
in vec2 uv; out vec4 o; uniform sampler2D from; void main() { o = texture(from, uv); }`;

const LEVELS = [
  { dye: 960, grid: 192, rounds: 26 },
  { dye: 720, grid: 176, rounds: 22 },
  { dye: 560, grid: 144, rounds: 18 },
  { dye: 420, grid: 120, rounds: 14 },
];

export const WORST = LEVELS.length - 1;

const SHADERS = {
  curl: CURL, force: FORCE, divergence: DIVERGENCE, pressure: PRESSURE, gradient: GRADIENT,
  moveSpeed: MOVE_SPEED, moveDye: MOVE_DYE, push: PUSH, pour: POUR, wipe: WIPE, copy: COPY,
};

export class Fluid {
  constructor(kit, { open = true, level = 1 } = {}) {
    this.kit = kit;
    this.open = open ? 1 : 0;
    this.level = level;
    this.run = Object.fromEntries(Object.entries(SHADERS).map(([name, source]) => [name, kit.program(source)]));
    this.springs = [];
    this.aspect = 0;
  }

  /** Fits the grids to the screen. What was painted stays, only stretched. */
  fit(width, height, level = this.level) {
    const aspect = width / height;
    if (Math.abs(aspect - this.aspect) < .004 && level === this.level && this.dye) return;
    this.aspect = aspect;
    this.level = level;
    const { dye, grid, rounds } = LEVELS[level];
    // Sizes count along the shorter side, but never finer than the screen itself.
    const size = short => (aspect < 1 ? [short, short / aspect] : [short * aspect, short]);
    const [dw, dh] = size(Math.min(dye, width, height));
    const [gw, gh] = size(grid);
    this.rounds = rounds;
    const old = [this.vel, this.dye, this.prs, this.curl, this.div];
    const { kit } = this;
    this.vel = kit.pair(gw, gh, 'rg16f');
    this.prs = kit.pair(gw, gh, 'r16f');
    this.curl = kit.target(gw, gh, 'r16f');
    this.div = kit.target(gw, gh, 'r16f');
    this.dye = kit.pair(dw, dh, 'rgba16f');
    if (old[1]) {
      kit.pass(this.run.copy, { from: old[0].read }, this.vel.read);
      kit.pass(this.run.copy, { from: old[1].read }, this.dye.read);
      kit.drop(...old);
    }
  }

  clear() {
    for (const pair of [this.vel, this.prs, this.dye]) {
      this.kit.clear(pair.read);
      this.kit.clear(pair.write);
    }
  }

  #box(a, b, reach) {
    return [
      (Math.min(a[0], b[0]) - reach) / this.aspect, Math.min(a[1], b[1]) - reach,
      (Math.max(a[0], b[0]) + reach) / this.aspect, Math.max(a[1], b[1]) + reach,
    ];
  }

  /** The medium takes on `speed` along the way from a to b. */
  push(a, b, speed, radius, strength = 1) {
    this.kit.pass(this.run.push, { a, b, speed, radius, strength, turn: 0, aspect: this.aspect },
      this.vel.read, { blend: 'mix', box: this.#box(a, b, radius * 2.6) });
  }

  /** A whirl around `at`; `turn` is the speed at its rim, above 0 against the clock. */
  spin(at, turn, radius, strength) {
    this.kit.pass(this.run.push, { a: at, b: at, speed: [0, 0], radius, strength, turn, aspect: this.aspect },
      this.vel.read, { blend: 'mix', box: this.#box(at, at, radius * 3.4) });
  }

  /** Blows apart (strength above 0) or draws in for the next step. */
  spring(at, radius, strength) {
    if (this.springs.length < 4) this.springs.push([at[0], at[1], radius, strength]);
  }

  /**
   * Adds colour along the way from a to b as a soft puff. With `glaze` it is a brush stroke with clear edges:
   * going over the same place again does not make it darker, so strokes may grow bit by bit.
   */
  pour(a, b, ink, radius, { rough = 0, time = 0, glaze = false } = {}) {
    this.kit.pass(this.run.pour, { a, b, ink: ink.length === 4 ? ink : [...ink, 1], radius, rough, time, glaze: glaze ? 1 : 0, aspect: this.aspect },
      this.dye.read, { blend: glaze ? 'max' : 'add', box: this.#box(a, b, radius * 2.6) });
  }

  wipe(a, b, radius, strength) {
    this.kit.pass(this.run.wipe, { a, b, radius, strength, aspect: this.aspect },
      this.dye.read, { blend: 'erase', box: this.#box(a, b, radius * 2.6) });
  }

  /** `calm` and `fade`: how fast movement and colour vanish, per second. */
  step(dt, { swirl = 12, calm = .25, fade = .2, less = 0, lift = [0, 0] } = {}) {
    const { kit, run, vel, prs, dye, curl, div, aspect, open } = this;
    const px = [1 / curl.w, 1 / curl.h];
    if (swirl > 0) kit.pass(run.curl, { vel: vel.read, px }, curl);
    kit.pass(run.force, { vel: vel.read, curl, dye: dye.read, px, lift, dt, swirl, fade: Math.exp(-calm * dt) }, vel.write);
    vel.swap();
    const springs = new Float32Array(16);
    this.springs.forEach((spring, i) => springs.set(spring, i * 4));
    this.springs.length = 0;
    kit.pass(run.divergence, { vel: vel.read, px, aspect, open, springs }, div);
    for (let i = 0; i < this.rounds; i++) {
      kit.pass(run.pressure, { prs: prs.read, div, px, open }, prs.write);
      prs.swap();
    }
    kit.pass(run.gradient, { prs: prs.read, vel: vel.read, px }, vel.write);
    vel.swap();
    kit.pass(run.moveDye, {
      vel: vel.read, dye: dye.read, cell: px, px: [1 / dye.read.w, 1 / dye.read.h], dt, aspect, open, less: less * dt, keep: Math.exp(-fade * dt),
    }, dye.write);
    dye.swap();
    // Only now, as moving the speeds disturbs the balance that was just found.
    kit.pass(run.moveSpeed, { vel: vel.read, dt, aspect }, vel.write);
    vel.swap();
  }

  release() {
    this.kit.drop(this.vel, this.dye, this.prs, this.curl, this.div);
    this.dye = null;
  }
}
