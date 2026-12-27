import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as store from '../web/js/store.js';

test('ready-made palettes stay as they are: adding makes a copy', () => {
  const before = store.PALETTES[0].colours.length;
  assert.equal(store.addColour('#123456'), null);
  assert.equal(store.PALETTES[0].colours.length, before);
  assert.ok(store.isOwn(store.activePalette()));
  assert.ok(store.activePalette().colours.includes('#123456'));
  assert.equal(store.addColour('#123456'), 'there');
});

test('a palette is full at some point, and can be emptied', () => {
  store.addPalette([]);
  for (let i = 0; i < store.MOST; i++) assert.equal(store.addColour('#00000' + i), null);
  assert.equal(store.addColour('#ffffff'), 'full');
  for (const hex of [...store.activePalette().colours]) store.removeColour(hex);
  assert.equal(store.activePalette().colours.length, 0);
  assert.ok(store.activeColours().length > 0, 'smoke still has something to paint with');
});

test('a work has colours of its own', () => {
  const mine = store.activePalette().id;
  store.enterWork({ id: 'garden', palette: 'peony' });
  assert.equal(store.activePalette().id, 'peony');
  store.choosePalette('neon');
  assert.equal(store.activePalette().id, 'neon');
  store.enterWork(null);
  assert.equal(store.activePalette().id, mine);
});

test('names are unique, and a deleted palette falls back to a ready-made one', () => {
  const a = store.addPalette(['#111111']), b = store.addPalette(['#222222']);
  assert.notEqual(a.name, b.name);
  store.removePalette(b.id);
  assert.equal(store.activePalette().id, store.PALETTES[0].id);
});
