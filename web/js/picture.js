// A picture of the user that dissolves into smoke, water or ink. It lies still at first. `solid` tells for each
// place how much of it is still there; what goes missing is poured into the flow in exactly the picture's colours.
import { NOISE } from './gl.js';

/** For the looks: the part of the picture that is still there, premultiplied by nothing, with its cover in `a`. */
export const PICTURE = `
uniform sampler2D photo, solid; uniform float hasPhoto;
vec4 picture(vec2 p) {
  if (hasPhoto < .5) return vec4(0);
  vec4 c = texture(photo, p);
  return vec4(c.rgb, c.a * texture(solid, p).r);
}`;

// What makes the rims ragged; it is the same as long as a picture dissolves, so it is calculated once.
const RAGGED = NOISE + `
in vec2 uv; out vec4 o; uniform float aspect, seed;
void main() {
  vec2 p = vec2(uv.x * aspect, uv.y);
  o = vec4((fbm(p * 26. + seed) - .5) * .9, (fbm(p * 5. + seed) - .5) * .55 + (fbm(p * 38. + seed) - .5) * .16, 0, 1);
}`;

const LOOSEN = `
in vec2 uv; out vec4 o;
uniform sampler2D solid, ragged; uniform vec2 a, b, from; uniform float radius, strength, aspect, clock, heal;
void main() {
  vec2 p = vec2(uv.x * aspect, uv.y);
  float m = texture(solid, uv).r;
  vec2 rough = texture(ragged, uv).rg;
  if (strength > 0.) {
    vec2 pa = p - a, ba = b - a;
    float d = length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-9), 0., 1.)) / radius;
    m -= strength * smoothstep(1.35, .35, d + rough.r);
  }
  // By itself it dissolves in a ragged front that starts where the picture was touched last.
  if (clock > 0.) {
    float when = length(p - from) + rough.g;
    m = min(m, clamp((when - clock) / .13 + 1., 0., 1.));
  }
  if (heal > 0.) m += heal * (1. + 1.6 * rough.g);
  o = vec4(clamp(m, 0., 1.), 0, 0, 1);
}`;

const RELEASE = `
in vec2 uv; out vec4 o;
uniform sampler2D photo, solid, next; uniform int medium;
void main() {
  vec4 c = texture(photo, uv);
  float gone = max(0., texture(solid, uv).r - texture(next, uv).r) * c.a;
  // Each look bends brightness in its own way. This is the way back, so that the colours stay the same.
  vec3 ink;
  if (medium == 0) {
    float top = clamp(max(c.r, max(c.g, c.b)), .002, .93);
    ink = c.rgb * (-log(1. - top) / 1.25) / top * 1.12;
  } else {
    vec3 ground = medium == 1 ? vec3(.90, .88, .835) : vec3(.36, .72, .77);
    ink = max(vec3(0), -log(clamp(c.rgb, .012, 1.) / ground));
    float top = min(max(ink.r, max(ink.g, ink.b)), 5.2);
    ink *= -6. * log(1. - top / 6.) / max(top, 1e-4);
  }
  o = vec4(ink * gone, gone);
}`;

const STIR = NOISE + `
in vec2 uv; out vec4 o;
uniform sampler2D photo, solid, next; uniform float aspect, time, lift;
void main() {
  float gone = max(0., texture(solid, uv).r - texture(next, uv).r) * texture(photo, uv).a;
  vec2 p = vec2(uv.x * aspect, uv.y);
  float e = .02;
  // Little whirls without sources: the slope of a noise, turned by a quarter.
  vec2 g = vec2(fbm(p * 4.5 + time * .3 + vec2(e, 0)) - fbm(p * 4.5 + time * .3 - vec2(e, 0)), fbm(p * 4.5 + time * .3 + vec2(0, e)) - fbm(p * 4.5 + time * .3 - vec2(0, e))) / e;
  o = vec4(vec2(g.y, -g.x) * .16 + vec2(0, lift), 0, min(.5, gone * 5.));
}`;

const MEDIA = { night: 0, paper: 1, water: 2 };
const LONGEST = 2048;

export class Picture {
  constructor(kit) {
    this.kit = kit;
    this.run = { ragged: kit.program(RAGGED), loosen: kit.program(LOOSEN), release: kit.program(RELEASE), stir: kit.program(STIR) };
    this.none = kit.target(1, 1, 'rgba8');
    this.source = null;
    this.clock = 0;
    this.fill = false;
  }

  get there() { return !!this.source; }

  values() {
    return { hasPhoto: this.there ? 1 : 0, photo: this.photo || this.none, solid: this.solid?.read || this.none };
  }

  /** Takes an image file and keeps it no larger than needed. Throws if it is none. */
  async load(file) {
    // An image element turns photos upright by itself, in every browser.
    const url = URL.createObjectURL(file), image = new Image();
    image.src = url;
    try { await image.decode(); } finally { URL.revokeObjectURL(url); }
    const scale = Math.min(1, LONGEST / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const pen = canvas.getContext('2d');
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    this.source = canvas;
    this.size = null;
  }

  /** Lays the picture on the screen: whole with a rim, or filling everything. */
  fit(width, height, fill = this.fill) {
    if (!this.source) return;
    const key = width + 'x' + height + fill;
    if (this.size === key) return;
    const first = !this.size;
    this.size = key;
    this.fill = fill;
    const { kit, source } = this, { gl } = kit;
    const page = document.createElement('canvas');
    page.width = width;
    page.height = height;
    const scale = (fill ? Math.max : Math.min)(width / source.width, height / source.height);
    const w = source.width * scale, h = source.height * scale, pen = page.getContext('2d');
    pen.imageSmoothingQuality = 'high';
    // On upright screens the controls below take room, so a smaller picture sits a little higher.
    pen.drawImage(source, (width - w) / 2, (height - h) * (fill || height < width ? .5 : .42), w, h);
    if (!this.photo) {
      this.photo = kit.target(1, 1, 'rgba8');
    }
    gl.bindTexture(gl.TEXTURE_2D, this.photo.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    // This format turns screen colours into light by itself when they are looked up.
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, page);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (first || !this.solid) this.mend();
  }

  /** The picture is whole again. */
  mend() {
    if (!this.source) return;
    const aspect = this.kit.canvas.width / this.kit.canvas.height;
    if (!this.solid || Math.abs(this.solid.aspect - aspect) > .004) {
      this.kit.drop(this.solid, this.ragged);
      const short = 420;
      this.solid = this.kit.pair(aspect < 1 ? short : short * aspect, aspect < 1 ? short / aspect : short, 'r16f');
      this.solid.aspect = aspect;
      this.ragged = this.kit.target(this.solid.read.w, this.solid.read.h, 'rg16f');
    }
    this.kit.clear(this.solid.read, 1);
    this.clock = 0;
    this.kit.pass(this.run.ragged, { aspect, seed: Math.random() * 60 }, this.ragged);
  }

  remove() {
    this.source = this.size = null;
    this.kit.drop(this.photo, this.solid, this.ragged);
    this.photo = this.solid = this.ragged = null;
    this.clock = 0;
  }

  /** Lets go of everything, beginning at `from`. */
  dissolve(from) {
    this.from = from;
    this.clock = .001;
  }

  /** Loosens the picture along the way from a to b. `lose` takes it away without a trace. */
  rub(fluid, a, b, radius, strength, medium, time, lose = false) {
    if (!this.there) return;
    this.#loosen(fluid, { a, b, radius, strength, clock: 0, from: [0, 0] }, medium, time, lose);
  }

  /** Slowly comes back where it is missing. */
  heal(fluid, dt) {
    if (this.there) this.#loosen(fluid, { a: [0, 0], b: [0, 0], radius: 1, strength: 0, clock: 0, from: [0, 0], heal: dt * .45 }, 'night', 0, true);
  }

  step(fluid, dt, medium, time) {
    if (!this.there || !this.clock) return;
    this.clock += dt * .26;
    this.#loosen(fluid, { a: [0, 0], b: [0, 0], radius: 1, strength: 0, clock: this.clock, from: this.from }, medium, time);
    // Beyond the farthest corner and the raggedness of the front nothing is left.
    if (this.clock > Math.hypot(fluid.aspect, 1) + .6) this.clock = 0;
  }

  #loosen(fluid, values, medium, time, lose = false) {
    const { kit, run, solid, photo } = this, { aspect } = fluid;
    kit.pass(run.loosen, { solid: solid.read, ragged: this.ragged, aspect, heal: 0, ...values }, solid.write);
    if (!lose) {
      const pair = { photo, solid: solid.read, next: solid.write };
      kit.pass(run.release, { ...pair, medium: MEDIA[medium] }, fluid.dye.read, { blend: 'add' });
      kit.pass(run.stir, { ...pair, aspect, time, lift: medium === 'night' ? .16 : 0 }, fluid.vel.read, { blend: 'mix' });
    }
    solid.swap();
  }
}
