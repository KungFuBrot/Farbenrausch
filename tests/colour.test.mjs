import assert from 'node:assert/strict';
import { test } from 'node:test';
import { distance, flow, fromHex, harmonies, mixPaint, nameOf, readable, rollPalette, toHex, toLch, fromLch } from '../web/js/colour.js';

const hue = hex => toLch(fromHex(hex))[2];
const lightness = hex => toLch(fromHex(hex))[0];

test('colours survive the way there and back', () => {
  for (const hex of ['#000000', '#ffffff', '#1fe0a0', '#b4142c', '#2438c4', '#ffe81a']) {
    assert.equal(toHex(fromHex(hex)), hex);
    assert.ok(distance(toHex(fromLch(toLch(fromHex(hex)))), hex) < .006, hex);
  }
});

test('paint mixes like paint, not like light', () => {
  const green = hue(mixPaint([{ hex: '#ffe81a', amount: 1 }, { hex: '#1593dc', amount: 1 }]));
  assert.ok(green > 120 && green < 175, 'yellow and blue give green, not ' + green);
  const orange = hue(mixPaint([{ hex: '#ffe81a', amount: 1 }, { hex: '#f23a22', amount: 1 }]));
  assert.ok(orange > 30 && orange < 90, 'yellow and red give orange, not ' + orange);
  const pink = mixPaint([{ hex: '#fbfaf5', amount: 5 }, { hex: '#f23a22', amount: 1 }]);
  assert.ok(lightness(pink) > lightness('#f23a22') + .08, 'white makes lighter');
});

test('every colour gets a name, and colours of the list get their own', () => {
  assert.ok(['Smaragd', 'Emerald'].includes(nameOf('#159a5f')));
  for (let i = 0; i < 200; i++) assert.ok(nameOf('#' + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')));
});

test('harmonies and rolled palettes are real colours', () => {
  for (const hex of [...harmonies('#1fe0a0'), ...harmonies('#000000'), ...rollPalette(), ...rollPalette()]) assert.match(hex, /^#[0-9a-f]{6}$/);
  assert.equal(new Set(rollPalette()).size, 5);
});

test('flows start and end where they should, also with a single colour', () => {
  const strip = flow(['#ff0000', '#0000ff'], 9);
  assert.equal(toHex(strip[0]), '#ff0000');
  assert.equal(toHex(strip[8]), '#0000ff');
  assert.equal(toHex(flow(['#ff0000', '#0000ff'], 9, true)[8]), '#ff0000');
  assert.equal(toHex(flow(['#1fe0a0'], 4)[3]), '#1fe0a0');
});

test('text can be read on light and dark colours', () => {
  assert.equal(readable('#ffe81a'), '#14121a');
  assert.equal(readable('#211858'), '#ffffff');
});
