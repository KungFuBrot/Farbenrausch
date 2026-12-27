// The controls of all pages. The pictures themselves are made by the scenes.
import { distance, fromHex, fromLch, harmonies, nameOf, toHex, toLch } from './colour.js';
import { button, choice, closeSheet, dab, h, icon, note, sheet, slider } from './dom.js';
import { currentLanguage, setLanguage, tr } from './language.js';
import { TUBES, tubeName } from './mix.js';
import { describe } from './live.js';
import { inApp, pickPicture, setLive } from './save.js';
import {
  MOST, activeColours, activePalette, addColour, addPalette, allPalettes, change, choosePalette, isOwn, paletteName,
  removeColour, removePalette, renamePalette, rollNewPalette, state,
} from './store.js';
import { WORKS } from './works/index.js';

export const VERSION = '1.1.0';

// ---- palettes, used by all pages ----

export function paletteSheet(app) {
  const list = h('div.palettes');
  const fill = () => {
    const active = activePalette();
    list.replaceChildren(...allPalettes().map(palette => {
      const own = isOwn(palette);
      const name = h('span.name', {}, paletteName(palette));
      const row = h('div.palette' + (palette.id === active.id ? '.active' : ''), {},
        h('button.take', { type: 'button', 'aria-pressed': String(palette.id === active.id), onclick: () => { choosePalette(palette.id); fill(); } },
          name, h('span.dabs', {}, palette.colours.length
            ? palette.colours.map((hex, i) => dab(hex, i, {}, 'i')) : h('em', {}, tr('noch leer', 'still empty')))),
        own ? button('pen', tr('Umbenennen', 'Rename'), () => {
          const input = h('input.name', { type: 'text', maxLength: 28, value: palette.name, 'aria-label': tr('Name der Palette', 'Name of the palette') });
          const done = () => { if (input.isConnected) { renamePalette(palette.id, input.value.trim() || palette.name); fill(); } };
          input.addEventListener('keydown', event => { if (event.key === 'Enter') done(); });
          input.addEventListener('blur', done);
          row.replaceChildren(input);
          input.focus();
          input.select();
        }) : null,
        own ? button('clear', tr('Löschen', 'Delete'), () => {
          const { name: label, colours } = palette;
          removePalette(palette.id);
          fill();
          note(tr(`„${label}“ gelöscht`, `“${label}” deleted`), { label: tr('Zurückholen', 'Undo'), run: () => { addPalette(colours, label); fill(); } });
        }) : null);
      return row;
    }));
  };
  fill();
  sheet(tr('Paletten', 'Palettes'), [
    h('div.actions', {},
      h('button.wide', { type: 'button', onclick: () => { rollNewPalette(); fill(); list.scrollTop = 0; } }, icon('dice'), tr('Palette würfeln', 'Roll a palette')),
      app.route.page === 'works' ? null : h('button.wide', {
        type: 'button', onclick: () => { addPalette([]); closeSheet(); app.go('mix'); },
      }, icon('plus'), tr('Selbst mischen', 'Mix your own'))),
    list,
  ]);
}

// ---- keeping pictures ----

/** Shows the picture as it was at the moment of the tap, and what can be done with it. */
export function keepSheet(shot, app) {
  const wide = (sign, text, onclick, extra = '') => h('button.wide' + extra, { type: 'button', onclick }, icon(sign), text);
  const actions = h('div.actions.stacked');
  const choose = (home, lock) => () => { shot.wallpaper(home, lock); closeSheet(); };
  actions.append(
    // The plate for mixing does not move, everything else does.
    ...(inApp && app.route.page !== 'mix' ? [wide('again', tr('Als bewegter Hintergrund', 'As moving wallpaper'), () => { setLive(describe(app)); closeSheet(); })] : []),
    wide('save', inApp ? tr('In der Galerie speichern', 'Save to the gallery') : tr('Herunterladen', 'Download'), () => { shot.save(); closeSheet(); }, '.main'),
    ...(inApp ? [wide('phone', tr('Als stehender Hintergrund', 'As still wallpaper'), () => actions.replaceChildren(
      h('p', {}, tr('Wo soll das Bild erscheinen?', 'Where should the picture appear?')),
      wide('phone', tr('Startbildschirm', 'Home screen'), choose(true, false)),
      wide('phone', tr('Sperrbildschirm', 'Lock screen'), choose(false, true)),
      wide('phone', tr('Beide', 'Both'), choose(true, true)),
    ))] : []),
    ...(shot.canShare ? [wide('share', tr('Teilen', 'Share'), () => shot.share())] : []),
  );
  if (!inApp && matchMedia('(pointer: coarse)').matches) {
    actions.append(h('p', {}, tr('Als Hintergrund: herunterladen und in der Galerie als Hintergrund festlegen. In der Android-App geht das mit einem Tipp, auch bewegt.',
      'As wallpaper: download it and set it in your gallery. The Android app does it with one tap, also moving.')));
  }
  sheet(tr('Dein Bild', 'Your picture'), h('div.keep', {}, h('img', { src: shot.url, alt: '' }), actions), () => shot.release());
}

// ---- smoke ----

const TOOLS = () => [
  { id: 'paint', icon: 'paint', text: tr('Malen', 'Paint'), hint: tr('Halten lässt Rauch aufsteigen', 'Hold to let smoke rise') },
  { id: 'stir', icon: 'stir', text: tr('Rühren', 'Stir'), hint: tr('Bewegt den Rauch, ohne neue Farbe', 'Moves the smoke without new colour') },
  { id: 'whirl', icon: 'whirl', text: tr('Strudel', 'Whirl'), hint: tr('Dreht sich, solange du hältst', 'Turns as long as you hold') },
  { id: 'blow', icon: 'blow', text: tr('Pusten', 'Blow'), hint: tr('Bläst den Rauch auseinander', 'Blows the smoke apart') },
  { id: 'wipe', icon: 'wipe', text: tr('Wischen', 'Wipe'), hint: tr('Nimmt Farbe weg', 'Takes colour away') },
];

export function smokePage(app) {
  const { smoke } = app;
  const colours = h('div.colours', { role: 'group', 'aria-label': tr('Farbe', 'Colour') });
  const fill = () => {
    const list = activeColours();
    colours.replaceChildren(
      h('button.dab.all', {
        type: 'button', title: tr('Alle Farben im Wechsel', 'All colours in turn'), 'aria-label': tr('Alle Farben im Wechsel', 'All colours in turn'),
        'aria-pressed': String(!state.colour), style: { '--ring': `conic-gradient(${[...list, list[0]].join(', ')})` },
        onclick: () => change({ colour: null }),
      }),
      ...list.map((hex, i) => dab(hex, i, {
        title: nameOf(hex), 'aria-label': nameOf(hex), 'aria-pressed': String(state.colour === hex),
        onclick: () => { change({ colour: hex }); if (smoke.tool !== 'paint') pickTool('paint'); },
      })),
      button('palette', tr('Paletten', 'Palettes'), () => paletteSheet(app), '.quiet'),
    );
  };
  const tools = choice(TOOLS().map(t => ({ value: t.id, icon: t.icon, text: t.text, title: t.text })), smoke.tool, id => {
    smoke.tool = id;
    note(TOOLS().find(t => t.id === id).hint);
  }, tr('Werkzeug', 'Tool'));
  tools.classList.add('tools');
  const pickTool = id => { smoke.tool = id; tools.select(id); };

  const pause = button('pause', '', () => hold(!smoke.paused));
  const hold = on => {
    smoke.paused = on;
    const label = on ? tr('Weiter fließen', 'Flow on') : tr('Bild anhalten', 'Hold the picture');
    pause.replaceChildren(icon(on ? 'play' : 'pause'));
    pause.title = label;
    pause.setAttribute('aria-label', label);
    pause.setAttribute('aria-pressed', String(on));
  };
  hold(smoke.paused);
  smoke.onWake = () => hold(false);

  // One button while there is no picture, and what can be done with it afterwards.
  const own = h('div.own');
  const pictured = () => {
    const { picture } = smoke;
    own.replaceChildren(...(picture.there ? [
      h('button.pill.main', { type: 'button', onclick: () => { hold(false); smoke.dissolve(); } }, icon('scatter'), tr('Auflösen', 'Dissolve')),
      h('div.group', {},
        button('again', tr('Bild wieder ganz machen', 'Make the picture whole again'), () => { smoke.clear(); picture.mend(); hold(false); }),
        button('fill', tr('Bild einpassen oder füllen', 'Fit the picture or fill the screen'), () => { change({ fill: !state.fill }); smoke.clear(); smoke.resize(); picture.mend(); }),
        button('close', tr('Bild herausnehmen', 'Take the picture out'), () => { picture.remove(); pictured(); })),
    ] : [
      h('button.pill', { type: 'button', onclick: () => pickPicture(app.load) }, icon('picture'), tr('Eigenes Bild', 'Your picture')),
    ]));
    tools.select(smoke.tool);
    hold(smoke.paused);
  };

  const page = h('div.page.smoke', {},
    h('div.top.chrome', {},
      h('div.left', {}, choice([
        { value: 'night', icon: 'night', title: tr('Rauch in der Nacht', 'Smoke in the night') },
        { value: 'water', icon: 'dab', title: tr('Farbe im Wasser', 'Colour in water') },
        { value: 'paper', icon: 'paper', title: tr('Tinte auf Papier', 'Ink on paper') },
      ], smoke.medium, medium => {
        change({ medium });
        smoke.setMedium(medium);
        if (!smoke.picture.there) smoke.startAuto(5);
      }, tr('Rauch, Wasser oder Papier', 'Smoke, water or paper')), own),
      h('div.group', {},
        button('clear', tr('Leeren', 'Clear'), () => { smoke.stopAuto(); smoke.picture.remove(); smoke.clear(); hold(false); pictured(); }),
        pause,
        button('tune', tr('Einstellungen', 'Settings'), () => smokeSheet(app, hold)),
        button('save', tr('Bild speichern', 'Save picture'), app.save))),
    h('div.dock.chrome', {}, colours, tools));
  fill();
  pictured();
  page.refresh = fill;
  page.pictured = pictured;
  return page;
}

function smokeSheet(app, hold) {
  const { smoke } = app;
  const tilts = 'DeviceOrientationEvent' in window && matchMedia('(pointer: coarse)').matches;
  sheet(tr('Rauch und Pinsel', 'Smoke and brush'), [
    h('div.field', {}, h('span', {}, tr('Spiegeln', 'Mirror')), choice([
      { value: 1, text: tr('Aus', 'Off') }, { value: 2, text: tr('Links und rechts', 'Left and right') },
      { value: 3, text: '3' }, { value: 5, text: '5' }, { value: 8, text: '8' },
    ], state.symmetry, symmetry => change({ symmetry }), tr('Spiegeln', 'Mirror'))),
    slider(tr('Pinsel', 'Brush'), state.brush, brush => change({ brush }), { ends: [tr('fein', 'fine'), tr('breit', 'broad')] }),
    slider(tr('Wirbel', 'Whirls'), state.swirl, swirl => change({ swirl }), { ends: [tr('ruhig', 'calm'), tr('wild', 'wild')] }),
    slider(tr('Der Rauch bleibt', 'The smoke stays'), state.stay, stay => change({ stay }), { ends: [tr('kurz', 'briefly'), tr('für immer', 'forever')] }),
    tilts ? h('label.switch', {}, h('span', {}, tr('Handy neigen lenkt den Rauch', 'Tilt the phone to steer the smoke')),
      h('input', { type: 'checkbox', checked: state.tilt, onchange: async event => app.tilt(event.target.checked, event.target) })) : null,
    h('button.wide', {
      type: 'button', onclick: () => { hold(false); smoke.startAuto(); closeSheet(); note(tr('Berühre das Bild, um selbst zu malen', 'Touch the picture to paint yourself')); },
    }, icon('smoke'), tr('Von selbst malen lassen', 'Let it paint by itself')),
  ]);
}

// ---- mixing ----

export function mixPage(app) {
  const { mixer } = app;
  let current = app.mixed ?? TUBES[1].hex;
  let marked = null;

  const modes = choice([
    { value: 'dab', icon: 'dab', text: tr('Auftragen', 'Put on') },
    { value: 'rub', icon: 'stir', text: tr('Vermischen', 'Blend') },
  ], mixer.mode, mode => { mixer.mode = mode; }, tr('Was der Finger tut', 'What the finger does'));

  const tubes = h('div.tubes', { role: 'group', 'aria-label': tr('Farbtuben', 'Tubes of paint') });
  const load = hex => {
    mixer.paint = hex;
    mixer.mode = 'dab';
    modes.select('dab');
    [...tubes.children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.hex === hex)));
  };
  tubes.append(...TUBES.map((tube, i) => {
    const node = dab(tube.hex, i, { title: tubeName(tube), 'aria-label': tubeName(tube), onclick: () => { load(tube.hex); show(tube.hex); } });
    node.dataset.hex = tube.hex;
    node.setAttribute('aria-pressed', String(mixer.paint === tube.hex));
    return node;
  }));

  const sample = h('div.sample');
  const title = h('strong'), code = h('span.code');
  const add = h('button.main', {
    type: 'button', onclick: () => {
      const why = addColour(current);
      if (why === 'there') note(tr('Diese Farbe ist schon in der Palette', 'This colour is already in the palette'));
      if (why === 'full') note(tr(`Eine Palette fasst ${MOST} Farben`, `A palette holds ${MOST} colours`), { label: tr('Neue Palette', 'New palette'), run: () => addPalette([current]) });
    },
  }, icon('plus'), tr('Zur Palette', 'To palette'));
  const useIt = tr('Damit malen', 'Paint with it');
  const use = h('button.use', { type: 'button', title: useIt, 'aria-label': useIt, onclick: () => { load(current); note(tr('Tippe auf den Teller, um diese Farbe aufzutragen', 'Tap the plate to put this colour on')); } }, icon('dab'), h('span', {}, useIt));

  let [L, C, H] = toLch(fromHex(current));
  const shape = () => show(toHex(fromLch([L, C, H])), true);
  const light = slider(tr('Helligkeit', 'Lightness'), L, v => { L = v; shape(); }, { min: .08, max: .98 });
  const strong = slider(tr('Kraft', 'Strength'), C, v => { C = v; shape(); }, { max: .32, step: .002 });
  const hue = slider(tr('Farbton', 'Hue'), H, v => { H = v; shape(); }, { max: 360, step: 1 });
  hue.classList.add('hue');
  const fits = h('div.fits', { role: 'group', 'aria-label': tr('Dazu passt', 'Goes well with it') });
  const palette = h('div.mine');

  function show(hex, shaped = false) {
    current = app.mixed = hex;
    app.accent(hex);
    sample.style.setProperty('--dab', hex);
    title.textContent = nameOf(hex);
    code.textContent = hex.toUpperCase();
    if (!shaped) {
      [L, C, H] = toLch(fromHex(hex));
      light.set(L); strong.set(C); hue.set(H);
    }
    const track = (row, make) => row.input.style.setProperty('--track', `linear-gradient(90deg, ${make.join(', ')})`);
    track(light, [.1, .3, .5, .7, .95].map(v => toHex(fromLch([v, C, H]))));
    track(strong, [0, .08, .16, .24, .32].map(v => toHex(fromLch([L, v, H]))));
    track(hue, Array.from({ length: 13 }, (_, i) => toHex(fromLch([Math.max(.45, Math.min(.85, L)), Math.max(.1, C), i * 30]))));
    fits.replaceChildren(...harmonies(hex).map((other, i) => dab(other, i + 2, { title: nameOf(other), 'aria-label': nameOf(other), onclick: () => show(other) })));
    mine();
  }

  function mine() {
    const p = activePalette();
    if (!p.colours.includes(marked)) marked = null;
    palette.replaceChildren(
      h('button.title', { type: 'button', onclick: () => paletteSheet(app) }, paletteName(p), icon('palette')),
      h('div.dabs', {}, p.colours.length ? p.colours.map((hex, i) => {
        const node = dab(hex, i, {
          title: nameOf(hex), 'aria-label': nameOf(hex), 'aria-pressed': String(marked === hex),
          onclick: () => { marked = marked === hex ? null : hex; show(hex); },
        });
        if (marked !== hex) return node;
        return h('span.marked', {}, node, h('button.off', {
          type: 'button', 'aria-label': tr('Aus der Palette nehmen', 'Take out of the palette'), title: tr('Aus der Palette nehmen', 'Take out of the palette'),
          onclick: () => { marked = null; removeColour(hex); },
        }, icon('close')));
      }) : h('em', {}, tr('Mische eine Farbe und lege sie hier ab', 'Mix a colour and put it here'))));
  }

  mixer.onColour = hex => { if (distance(hex, current) > .004) { marked = null; show(hex); } };
  show(current);

  const tabs = h('div.fine');
  const views = {
    tune: [light, strong, hue],
    fits: [h('p', {}, tr('Diese Farben passen dazu. Tippe eine an.', 'These colours go well with it. Tap one.')), fits],
  };
  const pickView = choice([{ value: 'tune', text: tr('Feinschliff', 'Fine-tune') }, { value: 'fits', text: tr('Dazu passt', 'Goes with it') }], 'tune',
    view => tabs.replaceChildren(...views[view]), tr('Farbe gestalten', 'Shape the colour'));
  tabs.append(...views.tune);

  const page = h('div.page.mix', {},
    h('div.top', {}, h('div.group.right', {},
      button('clear', tr('Teller abwaschen', 'Wash the plate'), () => mixer.clear()),
      button('save', tr('Bild speichern', 'Save picture'), app.save))),
    h('div.panel', {},
      modes, tubes,
      h('div.now', {}, sample, h('div.what', {}, title, code), use, add),
      palette,
      h('details.shape', { open: innerWidth > innerHeight }, h('summary', {}, tr('Farbe gestalten', 'Shape the colour')), pickView, tabs)));
  page.refresh = mine;
  // The plate gets whatever the panel leaves free.
  page.querySelector('details').addEventListener('toggle', () => app.fit());
  return page;
}

// ---- works ----

export function worksPage(app) {
  const language = choice([{ value: 'de', text: 'Deutsch' }, { value: 'en', text: 'English' }], currentLanguage(), next => { setLanguage(next); app.restart(); }, 'Sprache, language');
  return h('div.page.works', {},
    h('header', {}, h('h1', {}, tr('Werke zum Anfassen', 'Works to touch')),
      h('p', {}, tr('Sechs Bilder, die leben. Berühre sie, gib ihnen deine Farben und halte fest, was dir gefällt.',
        'Six pictures that are alive. Touch them, give them your colours and keep what you like.'))),
    h('div.gallery', {}, WORKS.map(work => h('button.card', { type: 'button', onclick: () => app.go('works', work.id) },
      h('img', { src: `img/works/${work.id}.webp`, alt: '', width: 480, height: 640, decoding: 'async' }),
      h('strong', {}, tr(work.de, work.en)), h('span', {}, tr(...work.about))))),
    h('footer', {}, language,
      h('p', {}, tr('Alles bleibt auf deinem Gerät: kein Konto, keine Werbung, keine Auswertung.', 'Everything stays on your device: no account, no ads, no tracking.')),
      h('p', {}, 'Farbenrausch ' + VERSION, inApp ? null : [' · ', h('a', { href: 'https://github.com/KungFuBrot/Farbenrausch', rel: 'noopener' }, 'GitHub')])));
}

export function workPage(app, work, scene) {
  const label = h('div.label.chrome', {}, h('strong', {}, tr(work.de, work.en)), h('span', {}, tr(...work.hint)));
  setTimeout(() => label.classList.add('gone'), 7000);
  return h('div.page.work', {},
    h('div.top.chrome', {},
      button('back', tr('Zurück zu den Werken', 'Back to the works'), () => app.go('works')),
      h('div.group', {},
        button('palette', tr('Farben', 'Colours'), () => paletteSheet(app)),
        button('again', tr(...work.again), () => scene.shuffle()),
        button('save', tr('Bild speichern', 'Save picture'), app.save))),
    label);
}
