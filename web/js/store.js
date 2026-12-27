// Everything the app remembers: palettes, chosen colour and settings. It stays on the device.
import { rollPalette } from './colour.js';
import { tr } from './language.js';

const KEY = 'farbenrausch.state';

export const PALETTES = [
  { id: 'aurora', de: 'Nordlicht', en: 'Northern lights', colours: ['#1fe0a0', '#22b3cf', '#5a5be0', '#b14fdb', '#eef27a'] },
  { id: 'embers', de: 'Glut', en: 'Embers', colours: ['#ffd062', '#ff8a2a', '#f0432b', '#b8164a', '#4d1a4f'] },
  { id: 'peony', de: 'Pfingstrose', en: 'Peony', colours: ['#ffd3d8', '#ff7f9f', '#e2305f', '#8f1d56', '#4f8a5a'] },
  { id: 'reef', de: 'Riff', en: 'Reef', colours: ['#0d437c', '#0f86ab', '#25c9bd', '#b2f2d8', '#ff7a62'] },
  { id: 'storm', de: 'Gewitter über Raps', en: 'Storm over rapeseed', colours: ['#f8d51e', '#93b13c', '#43668c', '#2b3163', '#d3dbe4'] },
  { id: 'saffron', de: 'Safran und Indigo', en: 'Saffron and indigo', colours: ['#f7ad16', '#ea6d1a', '#bd3350', '#4531a3', '#211858'] },
  { id: 'neon', de: 'Neonregen', en: 'Neon rain', colours: ['#ff2d7e', '#7a2bff', '#1fb8ff', '#19f5c0', '#ffe14d'] },
  { id: 'moss', de: 'Moosgarten', en: 'Moss garden', colours: ['#e2e8a4', '#9ab84a', '#4f823c', '#1f513e', '#c4723c'] },
  { id: 'candy', de: 'Zuckerwatte', en: 'Candyfloss', colours: ['#ff9ecf', '#b9a5ff', '#8fd8ff', '#fff0a0', '#ffb196'] },
  { id: 'brush', de: 'Tusche und Siegel', en: 'Ink and seal', colours: ['#181a24', '#3d4660', '#7d8aa6', '#cfd4de', '#d23c28'] },
];

const DEFAULTS = {
  own: [],
  palette: 'aurora',
  colour: null, // null: all colours of the palette in turn
  medium: 'night',
  symmetry: 1,
  brush: .4,
  swirl: .5,
  stay: .7,
  tilt: false,
  fill: false, // own pictures fill the screen instead of being shown whole
  works: {}, // palettes chosen for single works
};

const listeners = new Set();
const isHex = value => /^#[0-9a-f]{6}$/.test(value);

function load() {
  let kept = {};
  try { kept = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* Nothing or something broken: start fresh. */ }
  const state = { ...DEFAULTS, ...kept };
  if (typeof state.works !== 'object' || !state.works) state.works = {};
  state.own = (Array.isArray(state.own) ? state.own : [])
    .filter(p => p && typeof p.id === 'string' && typeof p.name === 'string' && Array.isArray(p.colours) && p.colours.every(isHex));
  if (!isHex(state.colour)) state.colour = null;
  return state;
}

export const state = load();

export function change(values) {
  Object.assign(state, values);
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* Full or refused: works for this visit. */ }
  for (const listener of listeners) listener(values);
}

export function onChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const allPalettes = () => [...state.own, ...PALETTES];

// Each work starts in the colours it was made for; choosing others there changes only that work.
let work = null;
export function enterWork(next) { work = next; }

const activeId = () => (work ? state.works[work.id] || work.palette : state.palette);
export const activePalette = () => allPalettes().find(p => p.id === activeId()) || PALETTES[0];
export function choosePalette(id) {
  if (work) change({ works: { ...state.works, [work.id]: id } });
  else change({ palette: id, colour: null });
}

export const paletteName = palette => palette.name || tr(palette.de, palette.en);
export const isOwn = palette => state.own.some(p => p.id === palette.id);

// The wallpaper brings its colours along.
let lent = null;
export function lend(colours) { lent = colours; }

/** An empty palette is allowed while mixing, but smoke and works need something to paint with. */
export const activeColours = () => {
  if (lent) return lent;
  const { colours } = activePalette();
  return colours.length ? colours : PALETTES[0].colours;
};

function freshName(base) {
  const taken = new Set(allPalettes().map(paletteName));
  let name = base;
  for (let i = 2; taken.has(name); i++) name = `${base} ${i}`;
  return name;
}

export function addPalette(colours = [], name = tr('Meine Palette', 'My palette')) {
  const palette = { id: 'own-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: freshName(name), colours };
  change({ own: [palette, ...state.own] });
  choosePalette(palette.id);
  return palette;
}

export const rollNewPalette = () => addPalette(rollPalette(), tr('Glücksgriff', 'Lucky dip'));

export const MOST = 8;

/** Ready-made palettes are never changed: adding to one makes a copy. Returns why nothing was added, or null. */
export function addColour(hex) {
  const palette = activePalette();
  if (palette.colours.includes(hex)) return 'there';
  if (palette.colours.length >= MOST) return 'full';
  if (!isOwn(palette)) addPalette([...palette.colours, hex], paletteName(palette));
  else change({ own: state.own.map(p => (p.id === palette.id ? { ...p, colours: [...p.colours, hex] } : p)) });
  return null;
}

export function removeColour(hex) {
  const palette = activePalette();
  const colours = palette.colours.filter(c => c !== hex);
  if (!isOwn(palette)) addPalette(colours, paletteName(palette));
  else change({ own: state.own.map(p => (p.id === palette.id ? { ...p, colours } : p)), colour: state.colour === hex ? null : state.colour });
}

export const renamePalette = (id, name) => change({ own: state.own.map(p => (p.id === id ? { ...p, name } : p)) });

export function removePalette(id) {
  change({ own: state.own.filter(p => p.id !== id), palette: state.palette === id ? PALETTES[0].id : state.palette, colour: null });
}
