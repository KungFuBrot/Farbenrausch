// Small helpers for building the page: elements, icons, blobs of colour, notes and sheets.
import { readable } from './colour.js';
import { tr } from './language.js';

/** h('button.round', { onclick }, 'text', child) */
export function h(tag, props = {}, ...children) {
  const [name, ...classes] = tag.split('.');
  const node = document.createElement(name || 'div');
  if (classes.length) node.className = classes.join(' ');
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'style') for (const [k, v] of Object.entries(value)) node.style.setProperty(k, v);
    else if (key in node && !key.startsWith('aria')) node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat().filter(child => child !== null && child !== undefined && child !== false));
  return node;
}

const LINES = {
  smoke: 'M5 20c4 0 4-3.2 7-3.2S16 20 19.500 19M8.500 13.500c-3-1-3.400-4.700-.4-5.900.5-3.400 5.600-4.100 7-1 3.300-.5 4.900 3.600 2.300 5.600-1.500 1.200-3.400.8-4.300-.4',
  mix: 'M12 3.500c-5 0-9 3.700-9 8.300 0 4.300 3.600 8.700 8.300 8.700 2.200 0 2.300-1.700 1.500-2.900-.9-1.400 0-3 1.700-3h2.700c2.200 0 3.800-1.500 3.800-3.700 0-4.200-4-7.400-9-7.400ZM7.600 12.200h.01M9.600 8.200h.01M14.200 7.600h.01',
  works: 'M4 4.500h7v9H4zM13.500 4.500H20v5h-6.500zM13.500 12H20v7.500h-6.500zM4 16h7v3.500H4z',
  paint: 'M20 4c-5 1.500-9 5-11 8.600l2.700 2.600C15.500 13 18.800 9 20 4ZM8.300 13.600c-2.600.2-2.500 2.700-3.300 4-.4.700-1 1.100-1.700 1.400 2.900 1.500 7.300.7 7.600-2.800',
  stir: 'M3 8.500c3-3 6 3 9 0s6 3 9 0M3 15.500c3-3 6 3 9 0s6 3 9 0',
  whirl: 'M12.300 12a1.600 1.600 0 1 0-1.900 1.600c2.600.6 4.800-1.400 4.700-4C15 6.700 12.300 5 9.600 5.500 6 6.200 4 9.600 4.700 13.200c.8 4 4.700 6.400 8.700 5.600 4-.8 6.600-4.300 6.500-8.300',
  blow: 'M12 9V3.500M12 20.500V15M15 12h5.500M3.500 12H9M14.300 9.700l3.700-3.700M6 18l3.700-3.700M14.300 14.300 18 18M6 6l3.700 3.700',
  wipe: 'M9 19.500h11M4.700 13.800l8.600-8.600a1.700 1.700 0 0 1 2.400 0l3.600 3.600a1.700 1.700 0 0 1 0 2.400L11 19.500H8.200l-3.500-3.300a1.700 1.700 0 0 1 0-2.400ZM9.300 9.300l6 6',
  night: 'M20 14.200A8.300 8.300 0 0 1 9.800 4 8.300 8.300 0 1 0 20 14.200Z',
  paper: 'M6 3.500h8l4.500 4.500v12.500H6zM13.800 3.700V8.300h4.600',
  clear: 'M4.500 6.500h15M9.500 6.300V4h5v2.300M6.500 6.500l.9 13.500h9.200l.9-13.500M10.200 10v6.500M13.800 10v6.500',
  pause: 'M8.500 5v14M15.500 5v14',
  play: 'M7.500 4.700v14.600L19 12z',
  tune: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.800v4.400M9 14.800v4.400',
  save: 'M12 4v11M7.300 10.500 12 15.200l4.700-4.700M4.500 19.500h15',
  share: 'M12 15V4M7.500 8 12 3.500 16.500 8M5 12.500v7h14v-7',
  palette: 'M4 8.500a4.500 4.500 0 1 0 9 0 4.500 4.500 0 1 0-9 0M11 15.500a4.500 4.500 0 1 0 9 0 4.500 4.500 0 1 0-9 0',
  again: 'M19.500 11A7.700 7.700 0 0 0 5.600 7.600L4 9.500M4 4.500v5h5M4.500 13a7.700 7.700 0 0 0 13.900 3.400l1.600-1.900M20 19.500v-5h-5',
  back: 'M14.500 5 8 12l6.500 7',
  close: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  dice: 'M5 5h14v14H5zM9 9h.01M15 15h.01M12 12h.01M15 9h.01M9 15h.01',
  pen: 'M4.500 19.500l.8-3.700L16 5.100a1.600 1.600 0 0 1 2.200 0l.7.7a1.600 1.600 0 0 1 0 2.200L8.200 18.700z',
  picture: 'M4 5h16v14H4zM4 16l4.500-4.500 3.500 3.500 3-3 5 5M15.500 9h.01',
  scatter: 'M4 5h8v6H4zM4 14h5v5H4zM15 5.500h.01M19 8h.01M16 11h.01M13 14.500h.01M18.500 14h.01M15.500 18h.01M20 19h.01',
  fill: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  phone: 'M7 3h10v18H7zM11 18h2',
  dab: 'M12 3.500c3.500 4.500 6 7.300 6 10.500a6 6 0 0 1-12 0c0-3.200 2.500-6 6-10.500Z',
};

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', LINES[name]);
  svg.append(path);
  return svg;
}

export const button = (name, label, onclick, extra = '') =>
  h('button.round' + extra, { type: 'button', title: label, 'aria-label': label, onclick }, icon(name));

/** A dab of colour; no two neighbours have quite the same shape. */
export function dab(hex, index, props = {}, tag = 'button') {
  return h(tag + '.dab.shape' + (index % 6), {
    ...(tag === 'button' ? { type: 'button' } : {}), ...props, style: { '--dab': hex, '--on': readable(hex), ...props.style },
  });
}

/** One of several, as a row of buttons. */
export function choice(options, value, onpick, label) {
  const row = h('div.choice', { role: 'group', 'aria-label': label });
  const paint = now => [...row.children].forEach((b, i) => b.setAttribute('aria-pressed', String(options[i].value === now)));
  row.append(...options.map(option => h('button', {
    type: 'button', title: option.title, 'aria-label': option.title,
    onclick: () => { paint(option.value); onpick(option.value); },
  }, option.icon ? icon(option.icon) : null, option.text ?? null)));
  paint(value);
  row.select = paint;
  return row;
}

export function slider(label, value, oninput, { min = 0, max = 1, step = .01, ends } = {}) {
  const input = h('input', { type: 'range', min, max, step, 'aria-label': label });
  input.value = value;
  const fill = () => input.style.setProperty('--part', (input.value - min) / (max - min));
  input.addEventListener('input', () => { fill(); oninput(Number(input.value)); });
  fill();
  const row = h('label.slider', {}, h('span', {}, label), input, ends ? h('small', {}, h('i', {}, ends[0]), h('i', {}, ends[1])) : null);
  row.set = v => { input.value = v; fill(); };
  row.input = input;
  return row;
}

let noteTimer;
export function note(text, action = null) {
  document.querySelector('.note')?.remove();
  clearTimeout(noteTimer);
  const node = h('div.note', { role: 'status' }, h('span', {}, text),
    action ? h('button', { type: 'button', onclick: () => { node.remove(); action.run(); } }, action.label) : null);
  document.getElementById('ui').append(node);
  noteTimer = setTimeout(() => node.remove(), action ? 6000 : 3200);
}

let open = null;
export function closeSheet() {
  if (!open) return false;
  const { node, onclose, before } = open;
  open = null;
  node.classList.add('leaving');
  setTimeout(() => node.remove(), 220);
  before?.focus?.({ preventScroll: true });
  onclose?.();
  return true;
}

export function sheet(title, content, onclose) {
  closeSheet();
  const panel = h('section.sheet', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabIndex: -1 },
    h('header', {}, h('h2', {}, title), button('close', tr('Schließen', 'Close'), closeSheet)), h('div.body', {}, content));
  const node = h('div.veil', { onclick: event => { if (event.target === node) closeSheet(); } }, panel);
  open = { node, onclose, before: document.activeElement };
  document.getElementById('ui').append(node);
  panel.focus({ preventScroll: true });
  return panel;
}

addEventListener('keydown', event => { if (event.key === 'Escape') closeSheet(); });
