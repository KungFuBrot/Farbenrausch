// How the medium is shown: as glowing smoke in the night, as ink on paper or as colour in water.
import { NOISE, SCREEN } from './gl.js';
import { PICTURE } from './picture.js';
import { Water } from './water.js';

const SHRINK = `
in vec2 uv; out vec4 o; uniform sampler2D from; uniform vec2 px;
void main() {
  o = .25 * (texture(from, uv + px * vec2(-.5, -.5)) + texture(from, uv + px * vec2(.5, -.5))
           + texture(from, uv + px * vec2(-.5, .5)) + texture(from, uv + px * vec2(.5, .5)));
}`;

const GROW = `
in vec2 uv; out vec4 o; uniform sampler2D from; uniform vec2 px; uniform float part;
void main() {
  vec4 s = 4. * texture(from, uv);
  s += 2. * (texture(from, uv + vec2(px.x, 0)) + texture(from, uv - vec2(px.x, 0)) + texture(from, uv + vec2(0, px.y)) + texture(from, uv - vec2(0, px.y)));
  s += texture(from, uv + px) + texture(from, uv - px) + texture(from, uv + vec2(px.x, -px.y)) + texture(from, uv + vec2(-px.x, px.y));
  o = s / 16. * part;
}`;

const NIGHT = NOISE + SCREEN + PICTURE + `
in vec2 uv; out vec4 o;
uniform sampler2D dye, halo; uniform vec2 px; uniform float aspect;
float thick(vec2 p) { vec3 c = texture(dye, p).rgb; return max(c.r, max(c.g, c.b)); }
void main() {
  vec3 c = texture(dye, uv).rgb;
  float m = max(c.r, max(c.g, c.b));
  // Light comes from the upper left: smoke lying towards it casts a shadow, and its folds catch the light.
  vec2 light = normalize(vec2(-.55, .83));
  vec2 step1 = light / vec2(aspect, 1);
  float shade = 0.;
  shade += thick(uv + step1 * .008) * .30;
  shade += thick(uv + step1 * .020) * .26;
  shade += thick(uv + step1 * .038) * .20;
  shade += thick(uv + step1 * .062) * .14;
  shade += thick(uv + step1 * .095) * .10;
  vec2 e = px * 1.6;
  vec2 slope = vec2(thick(uv + vec2(e.x, 0)) - thick(uv - vec2(e.x, 0)), thick(uv + vec2(0, e.y)) - thick(uv - vec2(0, e.y)));
  vec3 n = normalize(vec3(-slope, .22 + .3 * m));
  float fold = dot(n, normalize(vec3(light, .75)));
  vec3 lit = c * mix(1., exp(-shade * .85), .62) * (.62 + .62 * fold);
  vec3 h = texture(halo, uv).rgb;
  lit += h * .34;
  float top = max(lit.r, max(lit.g, lit.b));
  // Bright places stay colourful instead of turning white, only the very brightest pale a little.
  lit *= (1. - exp(-1.25 * top)) / max(top, 1e-4);
  lit = mix(lit, vec3(max(lit.r, max(lit.g, lit.b))), .22 * smoothstep(1.1, 3.4, top));
  vec2 q = (uv - vec2(.5, .42)) * vec2(aspect, 1.);
  vec3 night = mix(vec3(.0105, .0088, .0200), vec3(.0028, .0024, .0062), smoothstep(0., .95, length(q)));
  // Behind the smoke: the night, or what is left of a picture, in the shadow of the smoke above it.
  vec4 still = picture(uv);
  lit += mix(night, still.rgb * mix(1., exp(-shade * .8), .5), still.a) * exp(-m * 2.);
  o = vec4(dither(toScreen(lit), gl_FragCoord.xy), 1);
}`;

const PAPER = NOISE + SCREEN + PICTURE + `
in vec2 uv; out vec4 o;
uniform sampler2D dye; uniform vec2 px; uniform float aspect, scale;
vec3 at(vec2 p) { return texture(dye, p).rgb; }
void main() {
  vec2 q = uv * vec2(aspect, 1.);
  // Fibres and little hollows, in which the pigment settles.
  float grain = fbm(q * 210.) * .6 + noise(q * vec2(90., 520.)) * .25 + noise(q * vec2(480., 110.)) * .15;
  vec2 wobble = (vec2(noise(q * 160.), noise(q * 160. + 7.)) - .5) * px * 1.6;
  vec3 k = at(uv + wobble);
  vec2 e = px * 2.4;
  vec3 around = .25 * (at(uv + vec2(e.x, 0)) + at(uv - vec2(e.x, 0)) + at(uv + vec2(0, e.y)) + at(uv - vec2(0, e.y)));
  // Pigment gathers where wet meets dry: rims get darker.
  k = max(k + (k - around) * 1.1, k * .6);
  k *= .82 + .42 * grain;
  // Very thick ink stays a colour instead of sinking into black.
  float top = max(k.r, max(k.g, k.b));
  // Only pictures may be that dark.
  float most = hasPhoto > .5 ? 6. : 3.4;
  k *= most * (1. - exp(-top / most)) / max(top, 1e-4);
  vec3 paper = vec3(.905, .885, .838) * (.955 + .075 * grain);
  vec2 v = uv - .5;
  paper *= 1. - .16 * dot(v, v);
  vec4 still = picture(uv + wobble * .5);
  paper = mix(paper, still.rgb * (.96 + .07 * grain), still.a);
  o = vec4(dither(toScreen(paper * exp(-k)), gl_FragCoord.xy), 1);
}`;

export class Looks {
  constructor(kit) {
    this.kit = kit;
    this.run = { shrink: kit.program(SHRINK), grow: kit.program(GROW), night: kit.program(NIGHT), paper: kit.program(PAPER) };
    this.halos = [];
  }

  /** Only built when somebody goes into the water. */
  get water() { return this.basin ??= new Water(this.kit); }

  #halo(dye) {
    const { kit, run } = this;
    const w = Math.round(dye.w / 4), h = Math.round(dye.h / 4);
    if (this.halos[0]?.w !== w || this.halos[0]?.h !== h) {
      kit.drop(...this.halos);
      this.halos = [0, 1, 2, 3].map(i => kit.target(w >> i, h >> i, 'rgba16f'));
    }
    let from = dye;
    for (const halo of this.halos) {
      kit.pass(run.shrink, { from, px: [1 / halo.w, 1 / halo.h] }, halo);
      from = halo;
    }
    for (let i = this.halos.length - 1; i > 0; i--) {
      const small = this.halos[i];
      kit.pass(run.grow, { from: small, px: [1 / small.w, 1 / small.h], part: .62 }, this.halos[i - 1], { blend: 'add' });
    }
    return this.halos[0];
  }

  /** `picture` is optional, see picture.js. */
  show(fluid, medium, picture = null, time = 0) {
    const dye = fluid.dye.read;
    const values = { dye, px: [1 / dye.w, 1 / dye.h], aspect: fluid.aspect, ...(picture?.values() ?? { hasPhoto: 0, photo: dye, solid: dye }) };
    if (medium === 'water') this.water.show(fluid, picture, time);
    else if (medium === 'paper') this.kit.pass(this.run.paper, values);
    else this.kit.pass(this.run.night, { ...values, halo: this.#halo(dye) });
  }

  release() {
    this.kit.drop(...this.halos, this.basin?.now, this.basin?.net);
    this.halos = [];
    this.basin = null;
  }
}
