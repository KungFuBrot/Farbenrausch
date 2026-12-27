// What the works share: a palette as a strip of light, dark to bright.
import { byLightness, flow, fromHex, toLab, fromLab } from '../colour.js';
import { activeColours } from '../store.js';

export function strips(kit) {
  const colours = activeColours();
  const sorted = byLightness(colours);
  return {
    colours: colours.map(fromHex),
    sorted: sorted.map(fromHex),
    flow: kit.strip(flow(colours, 128)),
    ramp: kit.strip(flow(sorted, 128)),
    loop: kit.strip(flow(colours, 192, true)),
  };
}

export function dropStrips(kit, s) { if (s) kit.drop(s.flow, s.ramp, s.loop); }

/** The same colour at another lightness and strength, as linear RGB. */
export function shade(rgb, lightness, strength = 1) {
  const [, a, b] = toLab(rgb);
  return fromLab([lightness, a * strength, b * strength]).map(v => Math.max(0, v));
}

export const pick = list => list[Math.floor(Math.random() * list.length)];
export const between = (a, b) => a + (b - a) * Math.random();
