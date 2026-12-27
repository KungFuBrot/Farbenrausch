// Polar night: northern lights over a still lake. Fingers bend the curtains, a tap sends a shooting star.
import { NOISE, SCREEN } from '../gl.js';
import { glow } from '../colour.js';
import { dropStrips, shade, strips } from './common.js';

const BENDS = 24;

const LIGHTS = NOISE + `
in vec2 uv; out vec4 o;
uniform sampler2D veil; uniform float aspect, time, seed, bends[${BENDS}];
float bend(float x) {
  float at = clamp(x / aspect, 0., 1.) * float(${BENDS - 1}); int i = int(at);
  return mix(bends[i], bends[min(i + 1, ${BENDS - 1})], smoothstep(0., 1., fract(at)));
}
void main() {
  // The picture holds the sky only, from the shore upwards.
  vec2 p = vec2(uv.x * aspect, uv.y);
  vec3 sum = vec3(0);
  float push = bend(p.x);
  for (int i = 0; i < 4; i++) {
    float k = float(i), depth = 1. - k * .17;
    // Rays seem to meet far above.
    float x = (p.x - aspect * .5) / (1. + .32 * p.y) + aspect * .5;
    x += .10 * sin(p.y * 2.6 + time * .13 + k * 1.7) * depth;
    float s = x * (1.5 + .35 * k) + seed + k * 13.;
    float base = .17 + .125 * k + .10 * sin(s * 1.3 + time * .10) + .17 * (noise(vec2(s * 1.1, time * .055 + k)) - .5) + push * depth;
    // Folds: the curtain runs back and forth and shines brighter where it turns.
    float fold = noise(vec2(s * 2.4 - time * .06, time * .045 + k * 3.));
    float h = p.y - base - .035 * sin(fold * 12.);
    float rays = .30 + .85 * pow(noise(vec2(s * 15. + fold * 5., time * .22 + k * 9.)), 1.6) + .55 * pow(noise(vec2(s * 46. + fold * 9., time * .5)), 2.);
    float tall = .10 + .30 * noise(vec2(s * 1.9 + time * .04, k * 5.));
    float shine = smoothstep(-.018, .012, h) * exp(-max(h, 0.) / tall) * rays;
    shine += .20 * exp(-abs(h) * 9.) * rays;
    float here = smoothstep(.22, .72, noise(vec2(s * .8 + time * .03, k * 7. + time * .018)));
    vec3 tint = texture(veil, vec2(clamp(.04 + .62 * max(h, 0.) / tall * .42 + .09 * k + .12 * (fold - .5), 0., 1.), .5)).rgb;
    sum += tint * shine * here * depth;
  }
  o = vec4(sum, 1);
}`;

const SHORE = `
const float SHORE = .245;`;

// Mountains and firs stand still, so they are drawn once. Their snow takes on the colour of the lights:
// the picture is land.rgb + shine * lights, with land.a telling how much of the sky is covered.
const LAND = NOISE + SHORE + `
in vec2 uv; out vec4 o;
uniform float aspect, seed; uniform int shine; uniform vec3 night, rim;
float ridge(float x, float k) {
  float s = 0., a = .5; vec2 p = vec2(x, k * 7.7);
  for (int i = 0; i < 6; i++) { s += a * (1. - abs(2. * noise(p) - 1.)); p = p * 2.07 + 1.7; a *= .48; }
  return s;
}
// Folds of rock and snow, as a height.
float crags(vec2 p) {
  float s = 0., a = .5;
  for (int i = 0; i < 6; i++) { s += a * (1. - abs(2. * noise(p) - 1.)); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 1.7; a *= .52; }
  return s;
}
// Firs along the shore: a row of jagged triangles.
float firs(vec2 p, float cells, float tall, float k) {
  float s = 0.;
  for (int j = -1; j <= 1; j++) {
    float i = floor(p.x * cells) + float(j), r = hash(vec2(i, k));
    float h = tall * (.35 + .65 * r) * smoothstep(.30, .62, noise(vec2(i / cells * 2.7 + k, k)));
    float y = p.y / max(h, 1e-4), x = abs(p.x - (i + .25 + .5 * hash(vec2(i, k + 2.))) / cells);
    float saw = .72 + .28 * fract(-y * (6. + 3. * r));
    s = max(s, step(0., 1. - y) * smoothstep(.0012, -.0004, x - (1. - y) * h * .23 * saw));
  }
  return s;
}
void main() {
  vec2 p = vec2(uv.x * aspect, SHORE + uv.y * .5);
  vec4 c = vec4(0); float s = 0.;
  for (int k = 0; k < 2; k++) {
    float f = float(k), x = p.x * (1.15 + .75 * f) + seed + f * 5.;
    float top = SHORE + (k == 0 ? .42 : .20) * pow(ridge(x, f + 1.), 2.2) - .012;
    float depth = top - p.y, here = smoothstep(-.0006, .0006, depth);
    if (here <= 0.) continue;
    vec2 g = vec2(x * 8.5, depth * 15. + x * 3.);
    float light = (crags(g) - crags(g + vec2(-.16, -.20))) * 2.6;
    // Snow lies on the slopes that face the light and thins out towards the valley.
    float snow = smoothstep(-.22, .20, light + .20 - depth * (1.3 + 2.4 * f)) * (.92 - .30 * f);
    float lit = clamp(.66 + .75 * light, .3, 1.35);
    vec3 rock = mix(night, rim, .30 - .12 * f) * .55, ice = mix(rim, vec3(dot(rim, vec3(.4))), .35) * 1.15 * lit;
    float haze = smoothstep(.12, .0, p.y - SHORE) * (.50 - .28 * f);
    vec3 col = mix(mix(rock, ice, snow), rim * .7, haze);
    c = mix(c, vec4(col, 1), here);
    s = mix(s, mix(.36 * lit * snow, .12, haze), here);
  }
  float wood = max(firs(p - vec2(0, SHORE - .004), 62., .062, 3.), firs(p - vec2(.01, SHORE - .006), 39., .092, 11.));
  c = mix(c, vec4(night * .16, 1), wood);
  o = shine == 1 ? vec4(s * (1. - wood), 0, 0, 1) : c;
}`;

const SCENE = NOISE + SCREEN + SHORE + `
in vec2 uv; out vec4 o;
uniform sampler2D lights, land, shine; uniform float aspect, time; uniform vec3 night, rim; uniform vec4 falling[3];
vec3 sky(vec2 p) {
  float y = (p.y - SHORE) / (1. - SHORE);
  vec3 c = mix(rim, night, smoothstep(-.05, .62, y));
  vec3 a = texture(lights, vec2(p.x / aspect, clamp(y, 0., 1.))).rgb;
  for (int l = 0; l < 2; l++) {
    vec2 g = p * (l == 0 ? 74. : 128.) + 40. * float(l), i = floor(g);
    float s = hash(i);
    if (s > .955) {
      vec2 at = fract(g) - .5 - .6 * (vec2(hash(i + 3.), hash(i + 5.)) - .5);
      float big = (s - .955) / .045;
      c += mix(vec3(.75, .85, 1.), vec3(1., .88, .72), hash(i + 8.)) * smoothstep(.16 + .10 * big, 0., length(at)) * (.25 + .95 * big * big)
         * (.72 + .28 * sin(time * (1. + 3. * hash(i + 2.)) + s * 900.)) * smoothstep(.04, .26, y) * exp(-1.3 * max(a.r, max(a.g, a.b)));
    }
  }
  for (int i = 0; i < 3; i++) if (falling[i].w > 0.) {
    vec2 way = normalize(vec2(falling[i].z, -.42)), head = falling[i].xy + way * (1. - falling[i].w) * .62;
    vec2 d = p - head; float along = dot(d, -way), off = abs(dot(d, vec2(-way.y, way.x)));
    float fade = sin(3.1416 * falling[i].w);
    c += vec3(1., .97, .9) * fade * (step(0., along) * exp(-along * 11.) * smoothstep(.0028, 0., off) * 1.5 + 2.2 * smoothstep(.0055, 0., length(d)));
  }
  return c + a;
}
vec3 world(vec2 p) {
  vec3 c = sky(p);
  float y = (p.y - SHORE) / .5;
  if (y < 1.) {
    vec2 at = vec2(p.x / aspect, max(y, .002));
    vec4 l = texture(land, at);
    vec3 air = vec3(0);
    for (int i = 0; i < 5; i++) air += texture(lights, vec2(mix(at.x, .1 + .2 * float(i), .7), .34)).rgb * .2;
    c = c * (1. - l.a) + l.rgb + air * texture(shine, at).r;
  }
  return c;
}
void main() {
  vec2 p = vec2(uv.x * aspect, uv.y);
  vec3 c;
  if (p.y > SHORE) c = world(p);
  else {
    // The lake: the world upside down, broken by small waves that grow towards us.
    float far = (SHORE - p.y) / SHORE;
    float wave = (noise(vec2(p.x * 9., p.y * 190. / (1. + 3. * far) + time * .55)) - .5) * .8 + (noise(vec2(p.x * 26., p.y * 420. / (1. + 3. * far) - time * .8)) - .5) * .4;
    vec2 m = vec2(p.x + wave * .012 * (.3 + far), SHORE + (SHORE - p.y) * 1.55 + wave * .034 * (.15 + far));
    c = world(vec2(clamp(m.x, 0., aspect), m.y)) * mix(.80, .46, far) + night * .10;
    // Frozen rim.
    c = mix(c, mix(rim, vec3(dot(rim, vec3(.5))), .5), .22 * smoothstep(.012, 0., SHORE - p.y - .004 * noise(vec2(p.x * 30., 1.))));
  }
  float top = max(c.r, max(c.g, c.b));
  c *= (1. - exp(-1.25 * top)) / max(top, 1e-4);
  o = vec4(dither(toScreen(c), gl_FragCoord.xy), 1);
}`;

export class Polar {
  constructor(stage) {
    this.stage = stage;
    const { kit } = stage;
    this.run = { lights: kit.program(LIGHTS), land: kit.program(LAND), scene: kit.program(SCENE) };
    this.bends = new Float32Array(BENDS);
    this.speeds = new Float32Array(BENDS);
    this.falling = [];
    this.seed = 4.2;
    this.quiet = 6;
    this.recolour();
  }

  leave() {
    const { kit } = this.stage;
    kit.drop(this.lights, this.land, this.shine);
    dropStrips(kit, this.strips);
    this.lights = this.strips = null;
  }

  resize() {
    const { kit, canvas, level } = this.stage;
    const part = [.6, .5, .4, .3][level], w = Math.round(canvas.width * part), h = Math.round(canvas.height * part * .75);
    if (this.lights?.w === w && this.lights?.h === h) return;
    kit.drop(this.lights, this.land, this.shine);
    this.lights = kit.target(w, h, 'rgba16f');
    this.land = kit.target(canvas.width, canvas.height / 2, 'rgba16f');
    this.shine = kit.target(canvas.width, canvas.height / 2, 'r16f');
    this.stale = true;
  }

  recolour() {
    const { kit } = this.stage;
    dropStrips(kit, this.strips);
    this.strips = strips(kit);
    const { colours, sorted } = this.strips;
    this.veil = colours.map(glow);
    kit.drop(this.strips.flow);
    const out = [];
    for (let i = 0; i < 128; i++) {
      const at = i / 127 * (colours.length - 1), k = Math.min(colours.length - 2, Math.floor(at)), t = at - k;
      out.push(colours.length < 2 ? this.veil[0] : this.veil[k].map((v, j) => v + (this.veil[k + 1][j] - v) * t));
    }
    this.strips.flow = kit.strip(out);
    this.night = shade(sorted[0], .13, .35);
    this.rim = shade(sorted[Math.min(1, sorted.length - 1)], .33, .42);
    this.stale = true;
  }

  shuffle() {
    this.seed = Math.random() * 90;
    this.stale = true;
  }

  tap(at) { this.star([at[0], Math.max(.5, at[1])]); }

  star(at) {
    this.falling.unshift([at[0], at[1], at[0] > this.stage.aspect / 2 ? -1 : 1, 1]);
    this.falling.length = Math.min(3, this.falling.length);
  }

  frame(dt, time, fingers) {
    const { aspect } = this.stage;
    for (const finger of fingers) {
      const at = finger.at[0] / aspect * (BENDS - 1);
      for (let i = 0; i < BENDS; i++) {
        const near = Math.exp(-(((i - at) / 3) ** 2));
        this.speeds[i] += near * ((finger.at[1] - finger.from[1]) * 9 - this.speeds[i] * dt * 4);
      }
    }
    for (let i = 0; i < BENDS; i++) {
      const left = this.bends[Math.max(0, i - 1)], right = this.bends[Math.min(BENDS - 1, i + 1)];
      this.speeds[i] += dt * (-1.1 * this.bends[i] + 14 * (left + right - 2 * this.bends[i]) - 1.1 * this.speeds[i]);
    }
    for (let i = 0; i < BENDS; i++) this.bends[i] = Math.max(-.4, Math.min(.5, this.bends[i] + this.speeds[i] * dt));
    this.falling = this.falling.map(f => [f[0], f[1], f[2], f[3] - dt * 1.15]).filter(f => f[3] > 0);
    this.quiet -= dt;
    if (this.quiet < 0) {
      this.star([aspect * (.15 + .7 * Math.random()), .72 + .25 * Math.random()]);
      this.quiet = 9 + 14 * Math.random();
    }
    this.time = time;
    this.draw();
  }

  draw() {
    const { kit, aspect } = this.stage, { run, lights, time, seed } = this;
    if (this.stale) {
      const values = { aspect, seed, night: this.night, rim: this.rim };
      kit.pass(run.land, { ...values, shine: 0 }, this.land);
      kit.pass(run.land, { ...values, shine: 1 }, this.shine);
      this.stale = false;
    }
    kit.pass(run.lights, { veil: this.strips.flow, aspect, time, seed, bends: this.bends }, lights);
    const falling = new Float32Array(12);
    this.falling.forEach((f, i) => falling.set(f, i * 4));
    kit.pass(run.scene, { lights, land: this.land, shine: this.shine, aspect, time, night: this.night, rim: this.rim, falling });
  }
}
