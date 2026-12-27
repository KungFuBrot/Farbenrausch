// Starlings: a flock of many thousand birds in the evening sky. A finger is the hawk they flee from.
import { NOISE, SCREEN } from '../gl.js';
import { dropStrips, shade, strips } from './common.js';

const FLY = NOISE + `
in vec3 place, speed; out vec3 newPlace, newSpeed;
uniform float time, dt, aspect; uniform vec3 hawks[3];
uint mixup(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; return x ^ (x >> 16); }
float some(uint n) { return float(mixup(n) & 0xffffffu) / 16777215.; }
vec3 lead(float t) {
  float wide = max(.0, aspect * .5 - .16);
  return vec3(wide * (.75 * sin(t * .31) + .35 * sin(t * .53 + 1.)), .615 + .13 * sin(t * .43) + .06 * sin(t * .71 + 2.), .3 * sin(t * .37 + 1.));
}
void main() {
  uint id = uint(gl_VertexID);
  float u = some(id * 3u) * 2. - 1., g = some(id * 3u + 1u) * 6.28318, r = pow(some(id * 3u + 2u), .45);
  vec3 own = vec3(sqrt(1. - u * u) * vec2(cos(g), sin(g)), u) * r;
  // The flock is a long veil that turns, folds and lets waves of density run through it.
  float t = time - own.x * .9;
  float yaw = t * .33 + .9 * sin(t * .21), roll = .7 * sin(t * .27) + .4 * sin(t * .61 + 1.);
  float size = min(1., aspect * 1.25);
  vec3 axes = vec3(.36 + .07 * sin(t * .5), .12 + .06 * sin(t * .41 + 2.), .24) * size;
  own *= 1. + .26 * sin(own.x * 5. - time * 2.1) * sin(own.z * 3. + time * .8);
  vec3 p = own * axes;
  p.y += size * (.10 * sin(own.x * 2.6 + t * .9) + .07 * sin(own.z * 3.7 - t * .7));
  p.x += size * .07 * sin(own.y * 3. + t * 1.1);
  p.xz = mat2(cos(yaw), sin(yaw), -sin(yaw), cos(yaw)) * p.xz;
  p.xy = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * p.xy;
  vec3 goal = lead(t) + p;
  vec3 pull = (goal - place) * 9. - speed * 3.4;
  // Every bird has a will of its own.
  vec2 n = place.xy * 7. + place.z * 3.;
  pull += .9 * vec3(noise(n + time * .5) - .5, noise(n + 9. - time * .4) - .5, noise(n + 21. + time * .3) - .5);
  pull += .5 * (vec3(some(id * 7u + 5u), some(id * 7u + 6u), some(id * 7u + 7u)) - .5);
  for (int i = 0; i < 3; i++) if (hawks[i].z > 0.) {
    vec2 d = place.xy - hawks[i].xy;
    float l = length(d) + 1e-3;
    pull += vec3(d / l + vec2(-d.y, d.x) / l * .5, .6 * sign(own.z)) * 15. * exp(-l * l / .022) * hawks[i].z;
  }
  newSpeed = speed + pull * dt;
  newSpeed *= min(1., 1.7 / (length(newSpeed) + 1e-4));
  newPlace = place + newSpeed * dt;
}`;

const NOTHING = `out vec4 o; void main() { o = vec4(0); }`;

const BIRD = `
in vec3 place, speed; uniform float aspect, scale; out float near;
void main() {
  gl_Position = vec4(place.x * 2. / aspect, place.y * 2. - 1., 0, 1);
  near = clamp(.5 + place.z * .9, 0., 1.);
  gl_PointSize = scale * mix(1.35, 3.1, near);
}`;

const FEATHER = `
in float near; out vec4 o; uniform vec3 dark, haze;
void main() {
  float d = length(gl_PointCoord - .5);
  o = vec4(mix(haze, dark, .35 + .65 * near), smoothstep(.5, .3, d) * mix(.5, .92, near));
}`;

const SKY = NOISE + SCREEN + `
in vec2 uv; out vec4 o;
uniform sampler2D ramp; uniform float aspect, time; uniform vec3 low, mid, high, top, land;
float hills(float x, float k) { return fbm(vec2(x * (1.1 + k) + k * 17., k * 3.)); }
// Reeds in the wind: lines that bend, some with a plume.
float reeds(vec2 p, float cells, float tall, float seed) {
  float s = 0.;
  for (int k = -1; k <= 1; k++) {
    float i = floor(p.x * cells) + float(k), r = hash(vec2(i, seed)), r2 = hash(vec2(i, seed + 5.));
    float h = tall * (.35 + .65 * r) * smoothstep(.2, .75, noise(vec2(i / cells * 3.1, seed)) + .22);
    float y = p.y / max(h, 1e-3);
    if (y > 1.12) continue;
    float bend = (.022 * (r2 - .5) + .010 * sin(time * (1.1 + r) + i * .8) + .012) * y * y * tall * 9.;
    float d = abs(p.x - (i + .2 + .6 * r2) / cells - bend);
    s = max(s, smoothstep(.0016, .0006, d * (1. + .3 * y)) * step(y, 1.));
    if (r > .55) s = max(s, smoothstep(1., .55, length(vec2(d / .0040, (y - .93) / .13))));
  }
  return s;
}
void main() {
  vec2 q = vec2(uv.x * aspect, uv.y);
  float y = (uv.y - .13) / .87;
  // Three soft steps from the glowing rim up into the evening.
  vec3 c = mix(low, mid, smoothstep(.0, .36, y));
  c = mix(c, high, smoothstep(.26, .68, y));
  c = mix(c, top, smoothstep(.62, 1.08, y));
  vec2 sun = vec2(aspect * .66, .185);
  float d = length((q - sun) * vec2(1., 1.25));
  c += low * .55 * exp(-d * 5.2) + vec3(1., .93, .78) * (.5 * exp(-d * 17.) + .9 * smoothstep(.041, .037, length(q - sun)));
  // Long thin clouds that catch the light from below.
  if (y > .05) {
  float cloud = fbm(vec2(q.x * 1.5 + time * .006, uv.y * 9. + .5 * fbm(q * 2.)));
  float veil = smoothstep(.50, .78, cloud) * smoothstep(.06, .3, y) * smoothstep(1.05, .5, y);
  c = mix(c, mix(low, vec3(1., .95, .9), .22), veil * .5);
  c = mix(c, high * .6, smoothstep(.56, .85, fbm(vec2(q.x * 1.2 - time * .004 + 4., uv.y * 7.))) * smoothstep(.2, .6, y) * .35);
  }
  if (uv.y < .27) {
  float far = .155 + .075 * hills(q.x, .3), near = .085 + .085 * hills(q.x + 3., .9);
  c = mix(c, mix(land, low, .38), smoothstep(.0015, -.0015, uv.y - far));
  c = mix(c, mix(land, low, .12), smoothstep(.0015, -.0015, uv.y - near));
  float mist = exp(-abs(uv.y - near - .005) * 60.) * .25;
  c = mix(c, low, mist * step(near, uv.y) * step(uv.y, far + .03));
  float grass = max(reeds(q + vec2(.3, .01), 46., .15, 2.), max(reeds(q + vec2(0., .012), 31., .215, 8.), step(uv.y, .018 + .012 * noise(vec2(q.x * 40., 1.)))));
  c = mix(c, land * .45, grass);
  }
  o = vec4(dither(toScreen(c), gl_FragCoord.xy), 1);
}`;

export class Starlings {
  constructor(stage) {
    this.stage = stage;
    const { kit } = stage, { gl } = kit;
    this.run = { fly: kit.program(NOTHING, FLY, ['newPlace', 'newSpeed']), bird: kit.program(FEATHER, BIRD), sky: kit.program(SKY) };
    this.count = matchMedia('(pointer: coarse)').matches ? 26000 : 42000;
    const start = new Float32Array(this.count * 6);
    for (let i = 0; i < this.count; i++) {
      start.set([stage.aspect * Math.random(), .5 + .3 * Math.random(), Math.random() - .5, 0, 0, 0], i * 6);
    }
    this.flock = [0, 1].map(() => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, start, gl.DYNAMIC_COPY);
      const reader = program => {
        const array = gl.createVertexArray();
        gl.bindVertexArray(array);
        for (const [name, at] of [['place', 0], ['speed', 12]]) {
          const slot = gl.getAttribLocation(program.id, name);
          if (slot < 0) continue;
          gl.enableVertexAttribArray(slot);
          gl.vertexAttribPointer(slot, 3, gl.FLOAT, false, 24, at);
        }
        return array;
      };
      return { buffer, fly: reader(this.run.fly), draw: reader(this.run.bird) };
    });
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.feedback = gl.createTransformFeedback();
    this.shift = Math.random() * 60;
    this.hawks = [];
    this.recolour();
    for (let i = 0; i < 90; i++) this.fly(1 / 30, i / 30, []);
  }

  leave() {
    const { kit } = this.stage, { gl } = kit;
    for (const side of this.flock) {
      gl.deleteBuffer(side.buffer);
      gl.deleteVertexArray(side.fly);
      gl.deleteVertexArray(side.draw);
    }
    gl.deleteTransformFeedback(this.feedback);
    dropStrips(kit, this.strips);
  }

  recolour() {
    const { kit } = this.stage;
    dropStrips(kit, this.strips);
    this.strips = strips(kit);
    const { sorted } = this.strips, at = t => sorted[Math.round(t * (sorted.length - 1))];
    this.sky = {
      low: shade(at(1), .86, .85), mid: shade(at(.75), .74, .8), high: shade(at(.5), .58, .72), top: shade(at(.12), .40, .8),
      land: shade(at(0), .17, .5),
    };
  }

  shuffle() { this.shift += 17 + Math.random() * 30; }

  tap(at) { this.hawks.push([at[0], at[1], 1.3]); }

  fly(dt, time, fingers) {
    const { kit, aspect } = this.stage, { gl } = kit;
    this.hawks = this.hawks.map(h => [h[0], h[1], h[2] - dt * 1.6]).filter(h => h[2] > 0);
    const hawks = new Float32Array(9);
    [...fingers.map(f => [f.at[0], f.at[1], 1]), ...this.hawks].slice(0, 3)
      .forEach((h, i) => hawks.set([h[0] - aspect / 2, h[1], h[2]], i * 3));
    const [from, to] = this.flock;
    kit.set(this.run.fly, { time: time + this.shift, dt, aspect, hawks });
    gl.bindVertexArray(from.fly);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, this.feedback);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, to.buffer);
    gl.enable(gl.RASTERIZER_DISCARD);
    gl.beginTransformFeedback(gl.POINTS);
    gl.drawArrays(gl.POINTS, 0, this.count);
    gl.endTransformFeedback();
    gl.disable(gl.RASTERIZER_DISCARD);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
    this.flock.reverse();
  }

  frame(dt, time, fingers) {
    this.fly(dt, time, fingers);
    this.time = time;
    this.draw();
  }

  draw() {
    const { kit, canvas, aspect } = this.stage, { gl } = kit;
    kit.pass(this.run.sky, { ...this.sky, ramp: this.strips.ramp, aspect, time: this.time });
    kit.set(this.run.bird, { aspect, scale: canvas.height / 1000, dark: this.sky.land.map(v => v * .4), haze: this.sky.top.map(v => v * .5) });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.flock[0].draw);
    gl.drawArrays(gl.POINTS, 0, this.count);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
}
