// Colour mathematics: conversions, mixing like real paint, harmonies and names.
import { tr } from './language.js';

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;

const toLinear = v => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
const toGamma = v => (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055);

/** '#ff8800' → linear RGB, each 0..1 */
export function fromHex(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => toLinear(v / 255));
}

export function toHex(rgb) {
  return '#' + rgb.map(v => Math.round(clamp(toGamma(clamp(v))) * 255).toString(16).padStart(2, '0')).join('');
}

// OKLab by Björn Ottosson (https://bottosson.github.io/posts/oklab/): equal steps look equally big.
export function toLab([r, g, b]) {
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
  const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
  const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [
    .2104542553 * l + .793617785 * m - .0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + .4505937099 * s,
    .0259040371 * l + .7827717662 * m - .808675766 * s,
  ];
}

export function fromLab([L, a, b]) {
  const l = (L + .3963377774 * a + .2158037573 * b) ** 3;
  const m = (L - .1055613458 * a - .0638541728 * b) ** 3;
  const s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + .2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s,
    -.0041960863 * l - .7034186147 * m + 1.707614701 * s,
  ];
}

/** Lightness 0..1, colourfulness 0..0.37, hue in degrees */
export function toLch(rgb) {
  const [L, a, b] = toLab(rgb);
  return [L, Math.hypot(a, b), (Math.atan2(b, a) * 180 / Math.PI + 360) % 360];
}

/** Colours a screen cannot show lose colourfulness, not hue. */
export function fromLch([L, C, h]) {
  const angle = h * Math.PI / 180;
  const at = c => fromLab([L, c * Math.cos(angle), c * Math.sin(angle)]);
  const fits = rgb => rgb.every(v => v > -.0005 && v < 1.0005);
  let rgb = at(C);
  if (!fits(rgb)) {
    let low = 0, high = C;
    for (let i = 0; i < 18; i++) {
      const middle = (low + high) / 2;
      if (fits(at(middle))) low = middle; else high = middle;
    }
    rgb = at(low);
  }
  return rgb.map(v => clamp(v));
}

export function distance(hexA, hexB) {
  const a = toLab(fromHex(hexA)), b = toLab(fromHex(hexB));
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

// Paint after Kubelka and Munk: what mixes evenly is not the light a colour throws back, but its
// absorption divided by its scattering. That is why blue and yellow give green and not grey.
export const absorption = rgb => rgb.map(v => { const r = clamp(v, .012, .985); return (1 - r) ** 2 / (2 * r); });
export const reflection = ks => ks.map(v => 1 + v - Math.sqrt(v * v + 2 * v));

/** Mixes paints; `parts` is a list of { hex, amount }. */
export function mixPaint(parts) {
  const sum = [0, 0, 0];
  let total = 0;
  for (const { hex, amount } of parts) {
    absorption(fromHex(hex)).forEach((v, i) => { sum[i] += v * amount; });
    total += amount;
  }
  return toHex(reflection(sum.map(v => v / total)));
}

/** How much light of each channel a glaze of this colour swallows, for ink on paper. */
export const swallow = rgb => rgb.map(v => -Math.log(clamp(v, .015, .995)));

/** Light of this colour. Dark colours are lifted, or they could not be seen as glowing smoke. */
export function glow(rgb) {
  const top = Math.max(...rgb, .004);
  const lift = (.95 / top) ** .72;
  return rgb.map(v => v * lift);
}

/** `count` colours in an even flow through all of `hexes`; `loop` returns to the first one. */
export function flow(hexes, count, loop = false) {
  const labs = hexes.map(hex => toLab(fromHex(hex)));
  if (loop) labs.push(labs[0]);
  return Array.from({ length: count }, (_, i) => {
    const at = count > 1 ? i / (count - 1) * (labs.length - 1) : 0;
    const k = Math.min(Math.floor(at), labs.length - 2), t = at - k;
    if (labs.length === 1) return fromLab(labs[0]);
    return fromLab(labs[k].map((v, j) => lerp(v, labs[k + 1][j], t))).map(v => Math.max(0, v));
  });
}

export const byLightness = hexes => [...hexes].sort((a, b) => toLab(fromHex(a))[0] - toLab(fromHex(b))[0]);

/** Colours that go well with `hex`: neighbours, opposite and thirds. */
export function harmonies(hex) {
  const [L, C, h] = toLch(fromHex(hex));
  const c = Math.max(C, .05);
  return [
    [L, c, h - 32], [L, c, h + 32],
    [clamp(L + .22, .2, .94), c * .7, h + 8],
    [clamp(L - .2, .16, .9), c * .85, h - 8],
    [L, c, h + 120], [L, c, h + 180], [L, c, h + 240],
  ].map(([l, k, t]) => toHex(fromLch([l, k, (t + 360) % 360])));
}

/** A new palette of five colours that belong together. */
export function rollPalette(random = Math.random) {
  const start = random() * 360;
  const plan = [
    [0, 28, 56, 84, 180], [0, 20, 40, 180, 200], [0, 120, 135, 240, 255], [0, -30, -60, -90, 150], [0, 60, 90, 210, 240],
  ][Math.floor(random() * 5)];
  const steps = [.3, .47, .62, .76, .9];
  const turned = random() < .5;
  return plan.map((turn, i) => {
    const L = steps[i] + (random() - .5) * .08;
    const C = .1 + random() * .12;
    return toHex(fromLch([L, C, (start + (turned ? -turn : turn) + 720) % 360]));
  });
}

/** Black or white, whichever can be read better on `hex`. */
export const readable = hex => (toLab(fromHex(hex))[0] > .66 ? '#14121a' : '#ffffff');

const NAMES = [
  ['#ffffff', 'Reinweiß', 'Pure white'], ['#f6efdd', 'Eierschale', 'Eggshell'], ['#e8dcc0', 'Leinen', 'Linen'],
  ['#d3d6da', 'Nebelgrau', 'Mist grey'], ['#9a9fa8', 'Kieselgrau', 'Pebble grey'], ['#5c626e', 'Schiefer', 'Slate'],
  ['#2c2f38', 'Graphit', 'Graphite'], ['#0c0c10', 'Tiefschwarz', 'Jet black'], ['#fff3a0', 'Vanille', 'Vanilla'],
  ['#ffe63b', 'Zitrone', 'Lemon'], ['#f7c815', 'Sonnenblume', 'Sunflower'], ['#eaa60e', 'Safran', 'Saffron'],
  ['#c98b1b', 'Honig', 'Honey'], ['#9b6a1c', 'Bernstein', 'Amber'], ['#ffb87a', 'Pfirsich', 'Peach'],
  ['#ff9a2e', 'Mandarine', 'Tangerine'], ['#f26f1b', 'Kürbis', 'Pumpkin'], ['#c65a1e', 'Rost', 'Rust'],
  ['#8a4a24', 'Zimt', 'Cinnamon'], ['#5c3219', 'Kastanie', 'Chestnut'], ['#331c12', 'Kaffee', 'Coffee'],
  ['#b99a78', 'Sand', 'Sand'], ['#ff7d66', 'Koralle', 'Coral'], ['#f0452c', 'Zinnober', 'Vermilion'],
  ['#cf2030', 'Kirsche', 'Cherry'], ['#99152c', 'Karmin', 'Carmine'], ['#5f0f22', 'Bordeaux', 'Burgundy'],
  ['#ffd0d6', 'Rosenblatt', 'Rose petal'], ['#ff8fae', 'Pfingstrose', 'Peony'], ['#ee4d86', 'Himbeere', 'Raspberry'],
  ['#d1207a', 'Magenta', 'Magenta'], ['#8d1a5e', 'Rote Bete', 'Beetroot'], ['#f0a8e4', 'Orchidee', 'Orchid'],
  ['#c55bd2', 'Fuchsia', 'Fuchsia'], ['#8c35b5', 'Krokus', 'Crocus'], ['#541d73', 'Aubergine', 'Aubergine'],
  ['#cdbdf5', 'Flieder', 'Lilac'], ['#957be0', 'Lavendel', 'Lavender'], ['#6440c8', 'Iris', 'Iris'],
  ['#3a238a', 'Indigo', 'Indigo'], ['#1b1247', 'Mitternacht', 'Midnight'], ['#b9cdf8', 'Eisblau', 'Ice blue'],
  ['#6d9bf0', 'Kornblume', 'Cornflower'], ['#2f63dc', 'Kobalt', 'Cobalt'], ['#1a3ba6', 'Ultramarin', 'Ultramarine'],
  ['#12275a', 'Nachtblau', 'Night blue'], ['#a5dcf5', 'Himmelblau', 'Sky blue'], ['#3fb2e6', 'Bergsee', 'Mountain lake'],
  ['#1580b8', 'Ozean', 'Ocean'], ['#0f4c70', 'Tiefsee', 'Deep sea'], ['#a6eee6', 'Gletscher', 'Glacier'],
  ['#35cbc4', 'Türkis', 'Turquoise'], ['#128b8c', 'Petrol', 'Teal'], ['#0c4a4e', 'Tannensee', 'Fir lake'],
  ['#b5f3cd', 'Minze', 'Mint'], ['#4bd392', 'Jade', 'Jade'], ['#159a5f', 'Smaragd', 'Emerald'],
  ['#0f5a3c', 'Flaschengrün', 'Bottle green'], ['#0c2f22', 'Waldnacht', 'Forest night'], ['#d9f08c', 'Limette', 'Lime'],
  ['#a5d63a', 'Frühlingsgrün', 'Spring green'], ['#6da42c', 'Apfel', 'Apple'], ['#46721f', 'Moos', 'Moss'],
  ['#2b4417', 'Efeu', 'Ivy'], ['#a9b07a', 'Salbei', 'Sage'], ['#77763a', 'Olive', 'Olive'], ['#48481f', 'Flechte', 'Lichen'],
  ['#8e7a86', 'Malve', 'Mauve'], ['#7b5a5c', 'Altrosa', 'Dusky pink'], ['#4a5a4e', 'Eukalyptus', 'Eucalyptus'],
].map(([hex, de, en]) => ({ lab: toLab(fromHex(hex)), de, en }));

export function nameOf(hex) {
  const lab = toLab(fromHex(hex));
  let best = NAMES[0], least = Infinity;
  for (const entry of NAMES) {
    const d = Math.hypot((lab[0] - entry.lab[0]) * .8, lab[1] - entry.lab[1], lab[2] - entry.lab[2]);
    if (d < least) { least = d; best = entry; }
  }
  return tr(best.de, best.en);
}
