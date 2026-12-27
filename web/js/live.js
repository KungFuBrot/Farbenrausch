// Farbenrausch as a moving wallpaper: one scene without any controls. The Android app shows this page behind the
// home screen (address #/live) and answers live/config.json with what describe() put together.
import { fromHex, toLch } from './colour.js';
import { Smoke } from './smoke.js';
import { activeColours, lend, state } from './store.js';
import { WORKS } from './works/index.js';

const SETTINGS = ['medium', 'symmetry', 'brush', 'swirl', 'stay', 'fill'];
const BRIGHT = ['garden', 'marble'];
const isHex = value => /^#[0-9a-f]{6}$/.test(value);
const FALLBACK = { scene: 'polar', colours: ['#1fe0a0', '#22b3cf', '#5a5be0', '#b14fdb', '#eef27a'] };

/** Three typical colours of a picture and how bright it is. */
function lookAt(source) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 8, height: 8 });
  const pen = canvas.getContext('2d');
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(source, 0, 0, 8, 8);
  const { data } = pen.getImageData(0, 0, 8, 8), hexes = [];
  for (let i = 0; i < data.length; i += 4) hexes.push('#' + [0, 1, 2].map(k => data[i + k].toString(16).padStart(2, '0')).join(''));
  const light = hexes.reduce((sum, hex) => sum + toLch(fromHex(hex))[0], 0) / hexes.length;
  return { hexes, light };
}

/** The most colourful one first: Android tints its own buttons after them. */
const theme = hexes => [...new Set(hexes)].sort((a, b) => toLch(fromHex(b))[1] - toLch(fromHex(a))[1]).slice(0, 3);

/** What the wallpaper has to know to look like the page that is open now. */
export function describe(app) {
  const { route, smoke } = app;
  const config = { scene: route.id || 'smoke', colours: activeColours(), photo: false };
  config.theme = theme(config.colours);
  config.light = BRIGHT.includes(config.scene);
  if (config.scene !== 'smoke') return { config, photo: null };
  config.settings = Object.fromEntries(SETTINGS.map(key => [key, state[key]]));
  config.settings.medium = smoke.medium;
  config.light = smoke.medium !== 'night';
  if (state.colour) config.colours = [state.colour];
  const { source } = smoke.picture;
  if (!source) return { config, photo: null };
  const { hexes, light } = lookAt(source);
  Object.assign(config, { photo: true, theme: theme(hexes), light: light > .7 });
  return { config, photo: source.toDataURL('image/webp', .9).split(',')[1] };
}

async function ask() {
  try {
    const answer = await fetch('live/config.json');
    const config = await answer.json();
    const colours = (config.colours || []).filter(isHex);
    if (colours.length && (config.scene === 'smoke' || WORKS.some(work => work.id === config.scene))) return { ...config, colours };
  } catch (error) { console.info('No settings for the wallpaper, showing the northern lights.', error); }
  return FALLBACK;
}

export async function runLive(stage) {
  document.body.className = 'live';
  const config = await ask();
  lend(config.colours);
  for (const key of SETTINGS) if (config.settings && key in config.settings) state[key] = config.settings[key];
  state.colour = null;
  state.tilt = false;
  // Nothing may fill up behind the icons, however long it runs.
  state.stay = Math.min(state.stay, .72);
  // 30 pictures a second and a coarser flow are enough behind icons, and save the battery.
  stage.pace = 1000 / 30 - 3;
  stage.level = 2;

  let quiet = 99, clock = 0, since = 0;
  let scene, each = () => {}, woken = () => {};
  if (config.scene === 'smoke') {
    scene = new Smoke(stage);
    stage.show(scene);
    if (config.photo) {
      try {
        await scene.show(await (await fetch('live/photo')).blob());
      } catch (error) { console.error('The photo of the wallpaper cannot be shown.', error); }
    }
    if (scene.picture.there) {
      // Touching dissolves the picture, and once left alone it comes back.
      scene.tool = 'stir';
      // Touches of the home screen are short, so they have to do more.
      scene.grip = 34;
      each = dt => { if (quiet > 3.5 && quiet < 8.5) scene.picture.heal(scene.fluid, dt); };
      // Smoke and ink stand still when nobody touches them: then nothing needs to be calculated.
      stage.resting = () => quiet > 14 && scene.medium !== 'water';
      woken = () => scene.picture.mend();
    } else {
      each = () => { if (quiet > 2.5 && !scene.auto) scene.startAuto(Infinity, .55); };
    }
  } else {
    scene = new (WORKS.find(work => work.id === config.scene).make)(stage);
    if (config.scene === 'silk') each = dt => { if ((clock += dt) > 50) { clock = 0; scene.shuffle(); } };
    if (config.scene === 'coral') each = dt => { if ((clock += dt) > 7) { clock = 0; scene.graze(); } };
    // A new sheet when the phone is looked at again, but not each time within a minute.
    if (config.scene === 'marble') woken = () => { if (performance.now() - since > 60000) { since = performance.now(); scene.shuffle(); } };
  }
  stage.each = (dt, fingers) => {
    quiet = fingers.length ? 0 : quiet + dt;
    each(dt);
  };
  since = performance.now();
  stage.show(scene);
  return { scene, config, woken: () => woken() };
}
