import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Marble } from '../web/js/works/marble.js';

const area = points => {
  let sum = 0;
  for (let i = 0; i < points.length; i += 2) {
    const j = (i + 2) % points.length;
    sum += points[i] * points[j + 1] - points[j] * points[i + 1];
  }
  return Math.abs(sum) / 2;
};

function bath() {
  const points = [];
  for (let i = 0; i < 2000; i++) points.push(.4 + .1 * Math.cos(i / 1000 * Math.PI), .5 + .1 * Math.sin(i / 1000 * Math.PI));
  return Object.assign(Object.create(Marble.prototype), { drops: [{ points }] });
}

for (const [name, tool] of [
  ['a drop next to it', m => m.swell([.55, .5], .01)],
  ['a stylus', m => m.draw_([.2, .45], [.5, .1], .024)],
  ['a comb', m => m.comb([0, 1], .06, .2, .02, 0, true)],
  ['a whirl', m => m.whirl([.42, .52], 2, .06)],
]) {
  test(name + ' moves paint without making it more or less', () => {
    const m = bath(), before = area(m.drops[0].points);
    tool(m);
    const after = area(m.drops[0].points);
    assert.ok(Math.abs(after / before - 1) < .02, `${before} became ${after}`);
  });
}
