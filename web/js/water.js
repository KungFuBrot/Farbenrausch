// Water: waves on the surface, light nets on the ground, and colours that drift in between.
// The height of the water follows the wave equation on a small grid.
import { NOISE, SCREEN } from './gl.js';
import { PICTURE } from './picture.js';

const WAVE = `
in vec2 uv; out vec4 o;
uniform sampler2D now; uniform vec2 px;
void main() {
  vec2 c = texture(now, uv).xy;
  float l = texture(now, uv - vec2(px.x, 0)).x, r = texture(now, uv + vec2(px.x, 0)).x;
  float b = texture(now, uv - vec2(0, px.y)).x, t = texture(now, uv + vec2(0, px.y)).x;
  float d = .25 * (l + r + b + t) - c.x;
  // A little toughness, or the grid itself would show as a fine weave.
  float tough = .25 * (texture(now, uv - vec2(px.x, 0)).y + texture(now, uv + vec2(px.x, 0)).y + texture(now, uv - vec2(0, px.y)).y + texture(now, uv + vec2(0, px.y)).y) - c.y;
  float speed = (c.y + d * .92 + tough * .16) * .9905;
  o = vec4((c.x + speed) * .9985, speed, 0, 1);
}`;

const TOUCH = `
in vec2 uv; out vec4 o;
uniform vec2 a, b; uniform float radius, strength, aspect;
void main() {
  vec2 p = vec2(uv.x * aspect, uv.y), pa = p - a, ba = b - a;
  float d = length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-9), 0., 1.)) / radius;
  o = vec4(0, -strength * (1. - 1.1 * d * d) * exp(-d * d * 1.6), 0, 0);
}`;

// Everything soft is calculated coarsely: light on the ground, the swell in two directions, and depth.
const NET = NOISE + `
in vec2 uv; out vec4 o;
uniform float aspect, time;
// Nets of light, as the waves throw them on the ground of a basin: the borders between wandering cells.
float net(vec2 p) {
  p += .55 * vec2(noise(p * .9 + time * .16), noise(p * .9 + 31. - time * .14));
  vec2 i = floor(p), f = fract(p);
  float near = 9., next = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), c = i + g;
    vec2 at = g + .5 + .42 * sin(time * (.5 + .4 * hash(c + 4.)) + 6.283 * vec2(hash(c), hash(c + 17.))) - f;
    float d = length(at);
    if (d < near) { next = near; near = d; } else next = min(next, d);
  }
  return exp(-(next - near) * 8.5);
}
void main() {
  vec2 q = uv * vec2(aspect, 1.);
  o = vec4(.50 * net(q * 8.5) + .16 * noise(q * 3. - time * .1), noise(q * 5. + time * .30) - .5, noise(q * 5. + 40. - time * .27) - .5, noise(q * 1.6) - .5);
}`;

const SHOW = SCREEN + PICTURE + `
in vec2 uv; out vec4 o;
uniform sampler2D dye, wave, net; uniform vec2 cell; uniform float aspect;
float high(vec2 p) { return texture(wave, p).x; }
void main() {
  vec2 e = cell * 1.2;
  float h = high(uv), l = high(uv - vec2(e.x, 0)), r = high(uv + vec2(e.x, 0)), b = high(uv - vec2(0, e.y)), t = high(uv + vec2(0, e.y));
  vec4 soft = texture(net, uv);
  // A gentle swell is always there.
  vec2 slope = vec2(r - l, t - b) + soft.gb * .035;
  // Looking through a slanted surface shows the ground a little beside where it is.
  vec2 at = clamp(uv + slope * .085 / vec2(aspect, 1.), 0., 1.);
  // A hill of water gathers the light below it like a lens.
  float lens = clamp((4. * h - l - r - b - t) * 1.6, -.35, .9);
  float light = .84 + texture(net, at).r + lens;
  vec3 ground = mix(vec3(.21, .60, .70), vec3(.47, .80, .81), smoothstep(-.1, 1.1, uv.y + .3 * soft.a));
  vec4 still = picture(at);
  // The picture lies in the same light, only a little calmer, so that it can still be recognised.
  vec3 below = mix(ground * light, still.rgb * mix(1., light, .45), still.a);
  vec3 k = texture(dye, at).rgb;
  // A cloud of colour throws a soft shadow on the ground.
  vec3 dim = texture(dye, at + vec2(.014 / aspect, .020)).rgb;
  below *= 1. - .20 * (1. - exp(-max(dim.r, max(dim.g, dim.b)))) * (1. - .7 * still.a);
  float top = max(k.r, max(k.g, k.b));
  float most = hasPhoto > .5 ? 6. : 3.4;
  k *= most * (1. - exp(-top / most)) / max(top, 1e-4);
  vec3 c = below * exp(-k);
  vec3 n = normalize(vec3(-slope * 2.4, 1.));
  float shine = pow(max(0., dot(n, normalize(vec3(-.30, .46, 1.)))), 140.) * smoothstep(.03, .2, length(slope));
  c += vec3(1., .99, .95) * shine * .5 + vec3(.75, .92, 1.) * .12 * clamp(slope.y * 2. - slope.x, 0., 1.);
  o = vec4(dither(toScreen(c), gl_FragCoord.xy), 1);
}`;

export class Water {
  constructor(kit) {
    this.kit = kit;
    this.run = { wave: kit.program(WAVE), touch: kit.program(TOUCH), net: kit.program(NET), show: kit.program(SHOW) };
    this.owed = 0;
    this.rain = 1;
  }

  fit(aspect) {
    if (this.now && Math.abs(aspect - this.aspect) < .004) return;
    this.aspect = aspect;
    const short = 220;
    this.kit.drop(this.now, this.net);
    this.net = this.kit.target(aspect < 1 ? 300 : 300 * aspect, aspect < 1 ? 300 / aspect : 300);
    this.now = this.kit.pair(aspect < 1 ? short : short * aspect, aspect < 1 ? short / aspect : short, 'rg16f');
  }

  calm() {
    if (!this.now) return;
    this.kit.clear(this.now.read);
    this.kit.clear(this.now.write);
  }

  /** Presses the surface down along the way from a to b. */
  touch(a, b, radius, strength) {
    const reach = radius * 2.4, { aspect } = this;
    this.kit.pass(this.run.touch, { a, b, radius, strength, aspect }, this.now.read, {
      blend: 'add', box: [(Math.min(a[0], b[0]) - reach) / aspect, Math.min(a[1], b[1]) - reach, (Math.max(a[0], b[0]) + reach) / aspect, Math.max(a[1], b[1]) + reach],
    });
  }

  step(dt) {
    const { kit, now, aspect } = this;
    // A drop now and then keeps the surface alive.
    this.rain -= dt;
    if (this.rain < 0) {
      const at = [Math.random() * aspect, Math.random()];
      this.touch(at, at, .012 + .012 * Math.random(), .10);
      this.rain = 1.2 + 2.6 * Math.random();
    }
    // Waves run equally fast on every screen.
    this.owed = Math.min(3, this.owed + dt * 90);
    for (; this.owed >= 1; this.owed--) {
      kit.pass(this.run.wave, { now: now.read, px: [1 / now.read.w, 1 / now.read.h] }, now.write);
      now.swap();
    }
  }

  show(fluid, picture, time) {
    const dye = fluid.dye.read, wave = this.now.read;
    this.kit.pass(this.run.net, { aspect: fluid.aspect, time }, this.net);
    this.kit.pass(this.run.show, {
      dye, wave, net: this.net, cell: [1 / wave.w, 1 / wave.h], aspect: fluid.aspect, ...picture.values(),
    });
  }
}
