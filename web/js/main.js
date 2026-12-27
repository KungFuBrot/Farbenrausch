// Puts everything together: pages, routes, colours of the interface and the Android app around it.
import { fromHex, readable, toHex, toLch, fromLch } from './colour.js';
import { closeSheet, h, icon, note } from './dom.js';
import { currentLanguage, tr } from './language.js';
import { runLive } from './live.js';
import { Mixer } from './mix.js';
import { keepSheet, mixPage, smokePage, workPage, worksPage } from './pages.js';
import { Shot, inApp, liveSet, saved, wallpaperSet, wholeScreen } from './save.js';
import { Smoke } from './smoke.js';
import { Stage } from './stage.js';
import { activeColours, change, enterWork, onChange, state } from './store.js';
import { WORKS } from './works/index.js';

const ui = document.getElementById('ui');
const app = {
  route: { page: 'smoke', id: null }, stage: null, smoke: null, mixer: null, mixed: null, page: null, scene: null,
};

app.accent = hex => {
  // The interface wears the colour in hand, lightened where it would drown in the dark.
  const [L, C, H] = toLch(fromHex(hex));
  const seen = toHex(fromLch([Math.max(L, .62), C, H]));
  document.documentElement.style.setProperty('--accent', seen);
  document.documentElement.style.setProperty('--on-accent', readable(seen));
};

app.save = async () => {
  const blob = await app.stage.picture();
  if (blob) keepSheet(new Shot(blob), app);
};

/** Takes a picture of the user, as a file or as an address inside the app. */
app.load = async from => {
  if (!from) return;
  try {
    const file = typeof from === 'string' ? await (await fetch(from)).blob() : from;
    if (app.route.page !== 'smoke') location.hash = '#/smoke';
    await app.smoke.show(file);
    // Stirring brings no colour of its own: the picture gives all of it.
    app.smoke.tool = 'stir';
    app.smoke.paused = false;
    if (app.route.page === 'smoke') app.page.pictured();
    note(tr('Wisch über das Bild, dann löst es sich auf', 'Swipe across the picture and it dissolves'));
  } catch (error) {
    console.info(error);
    note(tr('Dieses Bild lässt sich nicht öffnen', 'This picture cannot be opened'));
  }
};

app.go = (page, id = null) => {
  const hash = '#/' + page + (id ? '/' + id : '');
  if (location.hash === hash) follow(); else location.hash = hash;
};

/** Leaves room for the panel on the mixing page. */
app.fit = () => {
  if (app.route.page !== 'mix') return app.stage.layout([0, 0, 0, 0]);
  const panel = app.page.querySelector('.panel').getBoundingClientRect();
  const wide = innerWidth > innerHeight;
  app.stage.layout(wide ? [0, innerWidth - panel.left, 0, document.querySelector('nav').getBoundingClientRect().right] : [0, 0, innerHeight - panel.top - 24, 0]);
};

app.restart = () => { document.documentElement.lang = currentLanguage(); follow(); };

app.tilt = async (on, box) => {
  if (on && typeof DeviceOrientationEvent.requestPermission === 'function') {
    const answer = await DeviceOrientationEvent.requestPermission().catch(() => 'denied');
    if (answer !== 'granted') { box.checked = false; return; }
  }
  change({ tilt: on });
  lean();
};

function lean() {
  removeEventListener('deviceorientation', onLean);
  app.smoke.above = [0, 1];
  if (state.tilt) addEventListener('deviceorientation', onLean);
}

/** Where "up" points on the screen, from the angles of the device. */
function onLean({ beta, gamma }) {
  if (beta === null || gamma === null) return;
  const b = beta * Math.PI / 180, g = gamma * Math.PI / 180;
  const x = -Math.cos(b) * Math.sin(g), y = Math.sin(b);
  const turn = -(screen.orientation?.angle || 0) * Math.PI / 180;
  app.smoke.above = [x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn)];
}

const PAGES = () => [['smoke', 'smoke', tr('Rauch', 'Smoke')], ['mix', 'mix', tr('Mischen', 'Mix')], ['works', 'works', tr('Werke', 'Works')]];

function follow() {
  closeSheet();
  const [, page = 'smoke', id = null] = location.hash.split('/');
  const work = page === 'works' && WORKS.find(w => w.id === id);
  app.route = { page: ['mix', 'works'].includes(page) ? page : 'smoke', id: work ? id : null };
  enterWork(work || null);
  document.body.className = 'on-' + (work ? 'work' : app.route.page);
  wholeScreen(!!work || app.route.page === 'smoke');
  const nav = work ? null : h('nav.chrome', { 'aria-label': tr('Bereiche', 'Sections') }, PAGES().map(([to, sign, text]) =>
    h('button', { type: 'button', 'aria-current': to === app.route.page ? 'page' : null, onclick: () => app.go(to) }, icon(sign), h('span', {}, text))));

  const { stage } = app;
  if (work) {
    app.scene = new work.make(stage);
    app.page = workPage(app, work, app.scene);
    ui.replaceChildren(app.page);
    stage.show(app.scene);
  } else if (app.route.page === 'works') {
    app.scene = null;
    app.page = worksPage(app);
    ui.replaceChildren(app.page, nav);
    stage.show(null);
  } else if (app.route.page === 'mix') {
    app.mixer ??= new Mixer(stage);
    app.scene = app.mixer;
    app.page = mixPage(app);
    ui.replaceChildren(app.page, nav);
    stage.show(null);
    app.fit();
    stage.show(app.mixer, stage.inset);
  } else {
    app.scene = app.smoke;
    app.page = smokePage(app);
    ui.replaceChildren(app.page, nav);
    stage.show(app.smoke);
    app.accent(state.colour || activeColours()[0]);
  }
}

function start() {
  document.documentElement.lang = currentLanguage();
  try {
    app.stage = new Stage(document.getElementById('stage'));
  } catch (error) {
    console.error(error);
    ui.replaceChildren(h('div.sorry', {}, h('h1', {}, 'Farbenrausch'), h('p', {}, tr(
      'Dieses Gerät oder dieser Browser kann die Bilder nicht berechnen (WebGL 2 fehlt). Versuche es mit einem aktuellen Chrome, Edge, Firefox oder Safari.',
      'This device or browser cannot calculate the pictures (WebGL 2 is missing). Try a current Chrome, Edge, Firefox or Safari.'))));
    return;
  }
  const { stage } = app;
  if (location.hash === '#/live') {
    ui.replaceChildren();
    runLive(stage).then(running => Object.assign(globalThis.farbenrausch, { live: running, woken: running.woken }));
    return;
  }
  app.smoke = new Smoke(stage);
  let back;
  stage.onTouch = touching => {
    clearTimeout(back);
    // Controls step aside while painting and come back a moment later.
    if (app.route.page === 'mix') return;
    if (touching) back = setTimeout(() => document.body.classList.add('painting'), 180);
    else back = setTimeout(() => document.body.classList.remove('painting'), 650);
  };
  onChange(values => {
    if ('colour' in values || 'palette' in values || 'own' in values || 'works' in values) {
      app.page?.refresh?.();
      app.scene?.recolour?.();
      if (app.route.page === 'smoke') app.accent(state.colour || activeColours()[0]);
    }
  });
  addEventListener('hashchange', follow);
  addEventListener('resize', () => { if (app.route.page === 'mix') app.fit(); });
  addEventListener('keydown', event => {
    if (event.target.matches?.('input, button') || app.route.page !== 'smoke') return;
    if (event.key === ' ') { app.page.querySelector('.top .group button:nth-child(2)').click(); event.preventDefault(); }
    if ('12345'.includes(event.key)) app.page.querySelectorAll('.tools button')[event.key - 1].click();
  });
  follow();
  if (state.tilt && typeof DeviceOrientationEvent !== 'undefined' && !DeviceOrientationEvent.requestPermission) lean();
  if (app.route.page === 'smoke' && !matchMedia('(prefers-reduced-motion: reduce)').matches) app.smoke.startAuto(9);
  if (app.route.page === 'smoke') note(tr('Male mit den Fingern, auch mit mehreren zugleich', 'Paint with your fingers, several at once if you like'));
  if (!inApp && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
}

// What the Android app may call.
globalThis.farbenrausch = {
  app,
  saved,
  wallpaperSet,
  liveSet,
  picked: app.load,
  /** The back button: true if there was something to go back from. */
  back() {
    if (closeSheet()) return true;
    if (app.route.id) { app.go('works'); return true; }
    if (app.route.page !== 'smoke') { app.go('smoke'); return true; }
    return false;
  },
};

start();
