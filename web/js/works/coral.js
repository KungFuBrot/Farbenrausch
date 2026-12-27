// Coral reef: two substances that feed on each other grow into reefs (reaction and diffusion after Gray and Scott).
import { NOISE, SCREEN } from '../gl.js';
import { dropStrips, shade, strips } from './common.js';

const GROW = NOISE + `
in vec2 uv; out vec4 o;
uniform sampler2D now; uniform vec2 px, diet; uniform float aspect, time;
uniform vec4 seeds[6];
void main() {
  vec4 c = texture(now, uv);
  vec2 l = -c.xy;
  l += .2 * (texture(now, uv + vec2(px.x, 0)).xy + texture(now, uv - vec2(px.x, 0)).xy + texture(now, uv + vec2(0, px.y)).xy + texture(now, uv - vec2(0, px.y)).xy);
  l += .05 * (texture(now, uv + px).xy + texture(now, uv - px).xy + texture(now, uv + vec2(px.x, -px.y)).xy + texture(now, uv + vec2(-px.x, px.y)).xy);
  vec2 q = uv * vec2(aspect, 1);
  // The water is not equally rich everywhere, so each corner of the reef grows in its own way.
  float rich = noise(q * 2.1 + time * .015) - .5;
  float feed = diet.x + rich * .011, kill = diet.y + rich * .0026;
  float eat = c.x * c.y * c.y;
  float a = c.x + l.x - eat + feed * (1. - c.x);
  float b = c.y + .5 * l.y + eat - (feed + kill) * c.y;
  float age = c.z + (b > .16 ? .0011 * (1. - c.z) : -.004 * c.z);
  for (int i = 0; i < 6; i++) if (seeds[i].z > 0.) {
    float d = length(q - seeds[i].xy) / seeds[i].z;
    if (d < 1.) { b = mix(b, seeds[i].w, .5 * (1. - d * d)); a = mix(a, .45, .4 * (1. - d * d)); age *= .9; }
  }
  o = vec4(clamp(a, 0., 1.), clamp(b, 0., 1.), clamp(age, 0., 1.), 1);
}`;

const SOFT = `
in vec2 uv; out vec4 o; uniform sampler2D now; uniform vec2 px;
void main() {
  vec4 s = texture(now, uv) * 4.;
  s += 2. * (texture(now, uv + vec2(px.x, 0)) + texture(now, uv - vec2(px.x, 0)) + texture(now, uv + vec2(0, px.y)) + texture(now, uv - vec2(0, px.y)));
  s += texture(now, uv + px) + texture(now, uv - px) + texture(now, uv + vec2(px.x, -px.y)) + texture(now, uv + vec2(-px.x, px.y));
  o = vec4(s.yz / 16., 0, 1);
}`;

const SHOW = NOISE + SCREEN + `
in vec2 uv; out vec4 o;
uniform sampler2D soft, ramp; uniform vec2 px; uniform float aspect, time; uniform vec3 deep, floor_;
// Smooth lookup with a cubic B-spline, or the coarse grid would show in the light.
vec2 see(vec2 p) {
  vec2 s = p / px - .5, i = floor(s), f = s - i, g = 1. - f;
  vec2 w0 = g * g * g / 6., w1 = (4. - 6. * f * f + 3. * f * f * f) / 6., w3 = f * f * f / 6., w2 = 1. - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3, p0 = (i - .5 + w1 / a) * px, p1 = (i + 1.5 + w3 / b) * px;
  return (texture(soft, p0).xy * a.x + texture(soft, vec2(p1.x, p0.y)).xy * b.x) * a.y
       + (texture(soft, vec2(p0.x, p1.y)).xy * a.x + texture(soft, p1).xy * b.x) * b.y;
}
float high(vec2 p) { return smoothstep(.04, .36, see(p).x); }
void main() {
  // The rim of the calculation grows straight walls: it stays outside the picture.
  vec2 at = uv * .94 + .03;
  vec2 c = see(at);
  float h = smoothstep(.04, .36, c.x);
  vec2 e = px * .9;
  vec2 slope = vec2(high(at + vec2(e.x, 0)) - high(at - vec2(e.x, 0)), high(at + vec2(0, e.y)) - high(at - vec2(0, e.y)));
  vec3 n = normalize(vec3(-slope * 1.5, .62));
  vec3 light = normalize(vec3(-.5, .72, .62));
  // How much rises around this place: hollows get less light.
  float around = 0.;
  for (int i = 0; i < 6; i++) { float g = float(i) * 1.0472; around += high(at + vec2(cos(g), sin(g)) * px * 4.2) / 6.; }
  float open = clamp(1. - .75 * max(0., around - h), 0., 1.);
  float shadow = clamp(1. - .55 * max(0., high(at + light.xy * px * 4.) - h), 0., 1.);
  vec2 q = at * vec2(aspect, 1.);
  // Colonies in different colours, with bright young tips.
  float where = .22 + .78 * clamp(.5 + 2.1 * (noise(q * 1.9 + 3.7) - .5) + .30 * (noise(q * 5.3) - .5) + .30 * (.45 - c.y), 0., 1.);
  vec3 body = texture(ramp, vec2(where * .94 + .03, .5)).rgb;
  body = mix(body * .55, body * 1.1, h);
  // Light rays that wander over the sea floor.
  float w = 0.; vec2 r = q * 7.;
  for (int i = 0; i < 3; i++) { r += vec2(sin(r.y * 1.3 + time * .5), cos(r.x * 1.2 - time * .43)); w += .33 / (.18 + abs(sin(r.x + r.y))); }
  vec3 sand = mix(deep, floor_, .42 + .3 * noise(q * 5.)) + floor_ * .05 * w;
  vec3 col = mix(sand, body, smoothstep(.12, .42, h));
  float lit = .34 + .92 * max(0., dot(n, light));
  float shine = pow(max(0., dot(n, normalize(light + vec3(0, 0, 1)))), 46.);
  col = col * lit * open * shadow + vec3(1., .98, .94) * shine * .20 * h;
  vec2 v = uv - .5;
  col *= 1. - .55 * dot(v, v);
  o = vec4(dither(toScreen(col), gl_FragCoord.xy), 1);
}`;

// Food and death rate decide what grows.
const DIETS = [[.0545, .062], [.037, .06], [.0367, .0649], [.039, .058]];

export class Coral {
  constructor(stage) {
    this.stage = stage;
    const { kit } = stage;
    this.run = { grow: kit.program(GROW), soft: kit.program(SOFT), show: kit.program(SHOW) };
    this.kind = 0;
    this.diet = [...DIETS[0]];
    this.recolour();
  }

  leave() {
    const { kit } = this.stage;
    kit.drop(this.now, this.soft);
    dropStrips(kit, this.strips);
    this.now = this.soft = this.strips = null;
  }

  resize() {
    const { kit, aspect, level } = this.stage;
    if (this.now && Math.abs(aspect - this.aspect) < .004) return;
    this.aspect = aspect;
    const short = level > 1 ? 270 : 340, [w, h] = aspect < 1 ? [short, short / aspect] : [short * aspect, short];
    kit.drop(this.now, this.soft);
    const format = kit.full32 ? 'rgba32f' : 'rgba16f';
    this.now = kit.pair(w, h, format, { smooth: false });
    this.soft = kit.target(w, h, 'rg16f');
    this.sow();
  }

  sow() {
    const { kit, aspect } = this.stage;
    kit.clear(this.now.read, 1, 0, 0, 1);
    this.seeds = [];
    for (let i = 0; i < 22; i++) {
      this.seeds.push([Math.random() * aspect, Math.random(), .012 + .03 * Math.random(), .6]);
    }
  }

  recolour() {
    const { kit } = this.stage;
    dropStrips(kit, this.strips);
    this.strips = strips(kit);
    this.deep = shade(this.strips.sorted[0], .15, .55);
    this.floor = shade(this.strips.sorted[0], .33, .8);
  }

  shuffle() {
    this.kind = (this.kind + 1) % DIETS.length;
    this.sow();
  }

  /** From the picture into the slightly larger calculation. */
  into(at) { return [at[0] * .94 + .03 * this.aspect, at[1] * .94 + .03]; }

  tap(place) {
    const at = this.into(place);
    // A ring of polyps.
    for (let i = 0; i < 6; i++) this.seeds.push([at[0] + .035 * Math.cos(i * 1.047), at[1] + .035 * Math.sin(i * 1.047), .014, .7]);
  }

  /** Eats a hole into the reef, so that there is something to grow again. */
  graze() {
    const at = [Math.random() * this.aspect, Math.random()], radius = .07 + .07 * Math.random();
    for (let i = 0; i < 48; i++) this.seeds.push([...at, radius, 0]);
  }

  frame(dt, time, fingers) {
    const { kit, level } = this.stage, { run, now, aspect } = this;
    for (const finger of fingers) if (finger.moved) this.seeds.unshift([...this.into(finger.at), .02, .75]);
    this.diet = this.diet.map((v, i) => v + (DIETS[this.kind][i] - v) * (1 - Math.exp(-dt * 1.5)));
    const px = [1 / now.read.w, 1 / now.read.h];
    // The same growth per second on slow and fast screens.
    this.owed = Math.min(level > 1 ? 14 : 24, (this.owed || 0) + dt * 960);
    for (; this.owed >= 1; this.owed--) {
      const seeds = new Float32Array(24);
      this.seeds.splice(0, 6).forEach((seed, i) => seeds.set(seed, i * 4));
      kit.pass(run.grow, { now: now.read, px, diet: this.diet, aspect, time, seeds }, now.write);
      now.swap();
    }
    this.time = time;
    this.draw();
  }

  draw() {
    const { kit } = this.stage, { run, now, soft, aspect, strips: s } = this;
    const px = [1 / soft.w, 1 / soft.h];
    kit.pass(run.soft, { now: now.read, px }, soft);
    kit.pass(run.show, { soft, ramp: s.ramp, px, aspect, time: this.time, deep: this.deep, floor_: this.floor });
  }
}
