// The mixing plate: thick wet paint that fingers push around and blend.
// Each point stores absorption times amount (red, green, blue) and the amount. Both simply add up when
// paints meet, see absorption() in colour.js.
import { Fluid } from './fluid.js';
import { NOISE, SCREEN } from './gl.js';
import { absorption, fromHex, reflection, toHex } from './colour.js';
import { tr } from './language.js';

// Strength balances the pigments: without it white would vanish in every mixture.
export const TUBES = [
  { de: 'Titanweiß', en: 'Titanium white', hex: '#fbfaf5', strength: 2.6 },
  { de: 'Zitronengelb', en: 'Lemon yellow', hex: '#ffe81a', strength: 1.7 },
  { de: 'Indischgelb', en: 'Indian yellow', hex: '#ffb00f', strength: 1.3 },
  { de: 'Zinnoberrot', en: 'Vermilion', hex: '#f23a22', strength: 1 },
  { de: 'Karmin', en: 'Carmine', hex: '#a8123a', strength: .8 },
  { de: 'Magenta', en: 'Magenta', hex: '#e01f8e', strength: 1 },
  { de: 'Ultramarin', en: 'Ultramarine', hex: '#2438c4', strength: .8 },
  { de: 'Coelinblau', en: 'Cerulean', hex: '#1593dc', strength: 1 },
  { de: 'Türkis', en: 'Turquoise', hex: '#0fb5a6', strength: 1 },
  { de: 'Saftgrün', en: 'Sap green', hex: '#3d8a2a', strength: .9 },
  { de: 'Gebrannte Siena', en: 'Burnt sienna', hex: '#a04a1c', strength: .8 },
  { de: 'Elfenbeinschwarz', en: 'Ivory black', hex: '#1c1a1e', strength: .5 },
];

export const tubeName = tube => tr(tube.de, tube.en);
const strengthOf = hex => TUBES.find(tube => tube.hex === hex)?.strength ?? 1;

// Fresh paint lies on top and covers what is below.
const DAB = NOISE + `
in vec2 uv; out vec4 o;
uniform sampler2D dye; uniform vec2 a, b; uniform float radius, aspect, seed; uniform vec4 paint;
void main() {
  vec2 p = vec2(uv.x * aspect, uv.y), pa = p - a, ba = b - a;
  vec2 q = pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-9), 0., 1.);
  float d = length(q) / radius + (noise(p / radius * 1.25 + seed) - .5) * .26 + (noise(p / radius * 3.1 + seed) - .5) * .08;
  float f = smoothstep(1., .9, d);
  // Thicker towards the middle, like paint pressed out of a tube.
  float body = .55 + .75 * smoothstep(1., .1, d);
  o = mix(texture(dye, uv), paint * body, f);
}`;

// Pushing around alone only draws threads. Rubbing also joins neighbours into one new colour.
const RUB = `
in vec2 uv; out vec4 o;
uniform sampler2D dye; uniform vec2 a, b, px; uniform float radius, aspect, strength;
void main() {
  vec2 p = vec2(uv.x * aspect, uv.y), pa = p - a, ba = b - a;
  float d = length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-9), 0., 1.)) / radius;
  vec4 c = texture(dye, uv);
  float f = strength * exp(-d * d);
  if (f > .004) {
    vec4 s = vec4(0); float n = 0.;
    for (int i = 0; i < 12; i++) {
      float t = float(i) * 2.39996, r = sqrt((float(i) + .5) / 12.);
      vec2 g = vec2(cos(t), sin(t)) * r * radius * .5 / vec2(aspect, 1);
      s += texture(dye, clamp(uv + g, px, 1. - px)); n += 1.;
    }
    s /= n;
    // The colours join, but the paint keeps its body, or it would be rubbed away to nothing.
    vec4 both = mix(c, s, f);
    c = both / max(both.a, 1e-4) * mix(c.a, s.a, f * .3);
  }
  o = c;
}`;

const SHOW = NOISE + SCREEN + `
in vec2 uv; out vec4 o;
uniform sampler2D dye; uniform vec2 px; uniform float aspect;
float high(vec2 p) { float a = texture(dye, p).a; return a / (1. + .45 * a); }
void main() {
  vec4 d = texture(dye, uv);
  vec3 ks = d.rgb / max(d.a, 1e-4);
  vec3 paint = 1. + ks - sqrt(ks * ks + 2. * ks);
  vec2 q = uv * vec2(aspect, 1.);
  // A glazed plate, lit from the upper left.
  vec3 plate = vec3(.70, .69, .675) * (1.04 - .10 * dot(uv - vec2(.3, .8), uv - vec2(.3, .8)));
  vec2 e = px * 1.5;
  vec2 slope = vec2(high(uv + vec2(e.x, 0)) - high(uv - vec2(e.x, 0)), high(uv + vec2(0, e.y)) - high(uv - vec2(0, e.y)));
  vec2 light = normalize(vec2(-.55, .83));
  float over = 0.;
  for (int i = 1; i <= 4; i++) over += high(uv + light * float(i) * .0035 / vec2(aspect, 1)) * .25;
  float cover = smoothstep(.02, .20, d.a);
  plate *= 1. - .38 * smoothstep(.0, .55, over) * (1. - cover);
  vec3 n = normalize(vec3(-slope * 2.6, .55));
  float lit = .80 + .36 * dot(n, normalize(vec3(light, .55)));
  float shine = pow(max(0., dot(n, normalize(vec3(light * .8, 1.05)))), 90.);
  vec3 c = mix(plate, paint * lit + shine * .16 * smoothstep(.15, .5, d.a), cover);
  o = vec4(dither(toScreen(c), gl_FragCoord.xy), 1);
}`;

export class Mixer {
  constructor(stage) {
    this.stage = stage;
    this.kit = stage.kit;
    this.fluid = new Fluid(this.kit, { open: false });
    this.run = { dab: this.kit.program(DAB), rub: this.kit.program(RUB), show: this.kit.program(SHOW) };
    this.mode = 'dab';
    this.paint = TUBES[1].hex;
    this.onColour = null;
    this.asked = 0;
    this.moving = 0;
  }

  resize() {
    const { canvas, level } = this.stage;
    const first = !this.fluid.dye;
    this.fluid.fit(canvas.width, canvas.height, Math.max(1, level));
    if (first) this.welcome();
  }

  /** A few blobs to begin with: an empty plate invites nobody. */
  welcome() {
    const { aspect } = this.fluid, r = Math.min(.1, aspect * .115);
    const at = (x, y) => [aspect * x, y];
    this.put(at(.24, .72), at(.24, .72), TUBES[1].hex, r);
    this.put(at(.50, .78), at(.50, .78), TUBES[7].hex, r * .9);
    this.put(at(.76, .70), at(.76, .70), TUBES[5].hex, r * .95);
    this.put(at(.5, .3), at(.5, .3), TUBES[0].hex, r * 1.05);
  }

  put(a, b, hex, radius) {
    const { fluid } = this, amount = strengthOf(hex);
    const paint = [...absorption(fromHex(hex)).map(v => v * amount), amount];
    const values = { dye: fluid.dye.read, a, b, radius, aspect: fluid.aspect, paint, seed: this.seed ?? 3.7 };
    this.kit.pass(this.run.dab, values, fluid.dye.write);
    fluid.dye.swap();
  }

  clear() { this.fluid.clear(); }

  down(finger) {
    this.seed = Math.random() * 50;
    finger.grown = 0;
  }

  up(finger, tap) {
    if (this.mode === 'rub' || !tap) this.ask(finger.at, true);
  }

  /** Tells `onColour` what lies at this place; nothing if there is no paint. */
  ask(at, now = false) {
    const time = performance.now();
    if (!now && time - this.asked < 90) return;
    this.asked = time;
    const { gl } = this.kit, { dye, aspect } = this.fluid;
    const x = Math.round(at[0] / aspect * dye.read.w), y = Math.round(at[1] * dye.read.h);
    if (x < 1 || y < 1 || x > dye.read.w - 2 || y > dye.read.h - 2) return;
    const data = new Float32Array(9 * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, dye.read.fbo);
    gl.readPixels(x - 1, y - 1, 3, 3, gl.RGBA, gl.FLOAT, data);
    const sum = [0, 0, 0, 0];
    data.forEach((v, i) => { sum[i % 4] += v / 9; });
    if (sum[3] < .1) return;
    this.onColour?.(toHex(reflection(sum.slice(0, 3).map(v => v / sum[3]))));
  }

  frame(dt, time, fingers) {
    const { fluid, run } = this;
    for (const finger of fingers) {
      if (this.mode === 'dab') {
        // The blob grows while the finger rests, and becomes a line when it moves.
        finger.grown = Math.min(1, finger.grown + dt * (finger.moved ? 0 : 1.6));
        const radius = Math.min(.1, fluid.aspect * .13) * (.42 + .75 * finger.grown ** .6);
        this.put(finger.from, finger.at, this.paint, radius);
        this.moving = .3;
      } else {
        const pace = Math.hypot(...finger.speed);
        const speed = pace > 2.6 ? finger.speed.map(v => v * 2.6 / pace) : finger.speed;
        const radius = Math.min(.062, fluid.aspect * .085);
        if (pace > .02) {
          fluid.push(finger.from, finger.at, speed, radius, 1 - Math.exp(-dt * 38));
          this.kit.pass(run.rub, {
            dye: fluid.dye.read, a: finger.from, b: finger.at, radius, aspect: fluid.aspect,
            px: [1 / fluid.dye.read.w, 1 / fluid.dye.read.h], strength: 1 - Math.exp(-dt * (2 + 9 * Math.min(pace, 2.6))),
          }, fluid.dye.write);
          fluid.dye.swap();
          this.moving = 1.2;
        }
        this.ask(finger.at);
      }
    }
    // Paint is thick: it comes to rest almost at once, and resting paint needs no calculation.
    if (this.moving > 0) {
      this.moving -= dt;
      fluid.step(dt, { swirl: 0, calm: fingers.length ? 5 : 9, fade: 0 });
    }
    this.draw();
  }

  draw() {
    const dye = this.fluid.dye.read;
    this.kit.pass(this.run.show, { dye, px: [1 / dye.w, 1 / dye.h], aspect: this.fluid.aspect });
  }
}
