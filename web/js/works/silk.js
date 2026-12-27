// Star silk: a strange attractor after Clifford Pickover, drawn with a few hundred thousand points per picture.
import { NOISE, SCREEN } from '../gl.js';
import { glow } from '../colour.js';
import { dropStrips, strips } from './common.js';

const POINT = `
uniform vec4 form; uniform float seed, yaw, pitch, roll, zoom, aspect, size; uniform vec2 centre;
out float tint;
uint mixup(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; return x ^ (x >> 16); }
void main() {
  uint h = mixup(uint(gl_VertexID) + uint(seed) * 1000003u), g = mixup(h + 77u);
  vec2 p = vec2(float(h >> 8), float(g >> 8)) / 8388608. - 1.;
  vec2 q = p, r = p;
  for (int i = 0; i < 18; i++) {
    r = q; q = p;
    p = vec2(sin(form.x * p.y) + form.z * cos(form.x * p.x), sin(form.y * p.x) + form.w * cos(form.y * p.y));
  }
  // The place before gives the depth, so that the veil can turn in space.
  vec3 s = vec3(p, q.x * .8);
  s.xz = mat2(cos(yaw), sin(yaw), -sin(yaw), cos(yaw)) * s.xz;
  s.yz = mat2(cos(pitch), sin(pitch), -sin(pitch), cos(pitch)) * s.yz;
  float far = 1. / (1. + s.z * .16);
  vec2 t = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * s.xy * far;
  gl_Position = vec4(((t - centre) * zoom + vec2(0, .03)) * vec2(1. / aspect, 1.), 0, 1);
  gl_PointSize = size;
  tint = fract(.5 + .15 * length(p - r) + .11 * q.y);
}`;

const SPARK = `
in float tint; out vec4 o; uniform sampler2D loop;
void main() { o = vec4(texture(loop, vec2(tint, .5)).rgb, 1); }`;

const FADE = `out vec4 o; uniform float part; void main() { o = vec4(0, 0, 0, part); }`;

const SHOW = NOISE + SCREEN + `
in vec2 uv; out vec4 o; uniform sampler2D sum; uniform float aspect, gain; uniform vec3 deep;
void main() {
  vec4 c = texture(sum, uv);
  float a = c.a * gain;
  float v = log(1. + a * 7.) / log(1. + 7. * 26.);
  vec3 col = c.rgb / max(c.a, 1e-3);
  // Where many colours lie on top of each other they tend towards white: bring them back.
  col = max(vec3(0), mix(vec3(dot(col, vec3(.3, .5, .2))), col, 1.4));
  vec3 lit = col * pow(v, 1.65) * 1.5;
  lit = mix(lit, vec3(max(lit.r, max(lit.g, lit.b))) * 1.05, .34 * smoothstep(.7, 1.15, v));
  float top = max(lit.r, max(lit.g, lit.b));
  lit *= (1. - exp(-1.5 * top)) / max(top, 1e-4);
  vec2 q = (uv - .5) * vec2(aspect, 1);
  lit += deep * exp(-2.4 * dot(q, q)) * .5;
  // Dust of faint stars far behind.
  vec2 g = q * 130.; vec2 i = floor(g);
  float s = hash(i);
  if (s > .988) lit += vec3(.55, .58, .7) * smoothstep(.16, .0, length(fract(g) - .5 - .3 * (vec2(hash(i + 3.), hash(i + 5.)) - .5))) * (s - .988) * 60. * exp(-a * 3.);
  o = vec4(dither(toScreen(lit), gl_FragCoord.xy), 1);
}`;

export const FORMS = [
  [-1.4, 1.6, 1, .7], [1.7, 1.7, .6, 1.2], [-1.7, 1.3, -.1, -1.2], [-1.8, -2, -.5, -.9],
  [1.5, -1.8, 1.6, .9], [-1.7, 1.8, -1.9, -.4], [1.1, -1.32, -1.03, 1.54], [-1.24, -1.25, -1.81, -1.9],
];

export class Silk {
  constructor(stage) {
    this.stage = stage;
    const { kit } = stage;
    this.run = { point: kit.program(SPARK, POINT), fade: kit.program(FADE), show: kit.program(SHOW) };
    this.at = 7;
    this.form = [...FORMS[7]];
    this.goal = [...FORMS[7]];
    this.turn = [.4, .1];
    this.drag = [0, 0];
    this.count = 0;
    this.recolour();
  }

  leave() {
    const { kit } = this.stage;
    kit.drop(this.sum);
    dropStrips(kit, this.strips);
    this.sum = this.strips = null;
  }

  resize() {
    const { kit, canvas } = this.stage;
    if (this.sum?.w === canvas.width && this.sum?.h === canvas.height) return;
    kit.drop(this.sum);
    this.sum = kit.target(canvas.width, canvas.height, 'rgba16f');
    this.fresh = 1;
  }

  recolour() {
    const { kit } = this.stage;
    dropStrips(kit, this.strips);
    this.strips = strips(kit);
    kit.drop(this.strips.loop);
    const { colours } = this.strips;
    // Glowing colours in a closed ring.
    const ring = [];
    for (let i = 0; i < 192; i++) {
      const at = i / 192 * colours.length, k = Math.floor(at), t = at - k, s = t * t * (3 - 2 * t);
      const a = glow(colours[k]), b = glow(colours[(k + 1) % colours.length]);
      ring.push(a.map((v, j) => v + (b[j] - v) * s));
    }
    this.strips.loop = kit.strip(ring);
    this.fresh = 1;
  }

  shuffle() {
    this.at = (this.at + 1 + Math.floor(Math.random() * (FORMS.length - 1))) % FORMS.length;
    this.goal = [...FORMS[this.at]];
  }

  tap() { this.shuffle(); }

  /** Follows a few hundred points itself to know where the veil lies: [left, right, bottom, top]. */
  extent(yaw, pitch, roll) {
    const [a, b, c, d] = this.form, box = [9, -9, 9, -9];
    let x = .1, y = .1, before = 0;
    for (let i = 0; i < 420; i++) {
      const nx = Math.sin(a * y) + c * Math.cos(a * x), ny = Math.sin(b * x) + d * Math.cos(b * y);
      before = x; x = nx; y = ny;
      if (i < 16) continue;
      const z = before * .8;
      const sx = x * Math.cos(yaw) - z * Math.sin(yaw), z1 = x * Math.sin(yaw) + z * Math.cos(yaw);
      const sy = y * Math.cos(pitch) - z1 * Math.sin(pitch), z2 = y * Math.sin(pitch) + z1 * Math.cos(pitch);
      const far = 1 / (1 + z2 * .16);
      const u = (sx * Math.cos(roll) - sy * Math.sin(roll)) * far, v = (sx * Math.sin(roll) + sy * Math.cos(roll)) * far;
      box[0] = Math.min(box[0], u); box[1] = Math.max(box[1], u); box[2] = Math.min(box[2], v); box[3] = Math.max(box[3], v);
    }
    return box;
  }

  /** Keeps the veil in the middle and as large as the screen allows, upright on upright screens. */
  frameIt(dt, yaw, pitch) {
    const { aspect } = this.stage;
    const fit = ([l, r, b, t]) => Math.min(.92 * aspect / Math.max(.2, (r - l) / 2), .80 / Math.max(.2, (t - b) / 2));
    const other = this.wish ? 0 : Math.PI / 2;
    if (fit(this.extent(yaw, pitch, other)) > 1.3 * fit(this.extent(yaw, pitch, this.wish ?? 0))) this.wish = other;
    this.wish ??= 0;
    const first = this.zoom === undefined, ease = rate => (first ? 1 : 1 - Math.exp(-dt * rate));
    this.roll = first ? this.wish : this.roll + (this.wish - this.roll) * ease(1.5);
    const box = this.extent(yaw, pitch, this.roll);
    this.zoom = first ? fit(box) : this.zoom + (fit(box) - this.zoom) * ease(fit(box) < this.zoom ? 7 : 2.5);
    const middle = [(box[0] + box[1]) / 2, (box[2] + box[3]) / 2];
    this.centre = first ? middle : this.centre.map((v, i) => v + (middle[i] - v) * ease(4));
  }

  frame(dt, time, fingers) {
    const { kit, canvas, aspect } = this.stage, { gl } = kit;
    let moving = 0;
    for (const finger of fingers) {
      const dx = finger.at[0] - finger.from[0], dy = finger.at[1] - finger.from[1];
      // One finger bends the form, two turn it in space.
      if (fingers.length > 1) { this.turn[0] += dx * 2; this.turn[1] -= dy * 1.4; }
      else {
        this.goal[0] += dx * .5;
        this.goal[1] += dy * .5;
        this.goal = this.goal.map((v, i) => (i < 2 ? Math.max(-2.4, Math.min(2.4, v)) : v));
      }
    }
    this.form = this.form.map((v, i) => {
      const breath = .05 * Math.sin(time * (.13 + .037 * i) + i * 1.9);
      const step = (this.goal[i] + breath - v) * (1 - Math.exp(-dt * 2.2));
      moving += Math.abs(step) / dt;
      return v + step;
    });
    this.turn[0] += dt * .05;
    // While it changes, old points must go quickly; at rest they add up to a fine picture.
    const memory = this.fresh ? 1 : 1 - Math.exp(-dt * (2.1 + Math.min(12, moving * 9)));
    this.fresh = 0;
    kit.pass(this.run.fade, { part: memory }, this.sum, { blend: 'erase' });
    const amount = this.stage.level > 1 ? 160000 : 300000;
    const yaw = this.turn[0], pitch = .25 * Math.sin(time * .11) + this.turn[1];
    this.frameIt(dt, yaw, pitch);
    kit.set(this.run.point, {
      form: this.form, seed: ++this.count % 4000, yaw, pitch, roll: this.roll,
      zoom: this.zoom, aspect, size: Math.max(1, canvas.height / 1500), centre: this.centre, loop: this.strips.loop,
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sum.fbo);
    gl.viewport(0, 0, this.sum.w, this.sum.h);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindVertexArray(kit.empty);
    gl.drawArrays(gl.POINTS, 0, amount);
    gl.disable(gl.BLEND);
    // Brightness must not depend on how many points there are, nor on how long they are kept.
    const kept = amount / Math.max(memory, .02);
    this.gain = this.gain ? this.gain + (this.sum.w * this.sum.h / kept * 1.2 - this.gain) * Math.min(1, dt * 5) : this.sum.w * this.sum.h / kept * 1.2;
    this.draw();
  }

  draw() {
    const { kit, aspect } = this.stage;
    const deep = this.strips.sorted[0].map(v => Math.min(.05, v * .16));
    kit.pass(this.run.show, { sum: this.sum, aspect, gain: this.gain, deep });
  }
}
