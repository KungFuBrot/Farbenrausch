import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const works = await read('web/js/works/index.js');

test('every work has a picture and a palette that exists', async () => {
  const palettes = await read('web/js/store.js');
  const ids = [...works.matchAll(/id: '(\w+)', make: \w+, palette: '(\w+)'/g)];
  assert.equal(ids.length, 6);
  for (const [, id, palette] of ids) {
    assert.ok((await stat(new URL(`web/img/works/${id}.webp`, root))).size > 5000, id);
    assert.ok(palettes.includes(`{ id: '${palette}'`), palette);
  }
});

test('the README names the current version', async () => {
  const version = (await read('web/js/pages.js')).match(/VERSION = '([\d.]+)'/)[1];
  const readme = await read('README.md');
  for (const [, named] of readme.matchAll(/Farbenrausch-([\d.]+)\.apk/g)) assert.equal(named, version);
});

test('nothing is loaded from elsewhere, and texts come in two languages', async () => {
  for (const folder of ['web/js/', 'web/js/works/']) {
    for (const name of await readdir(new URL(folder, root))) {
      if (!name.endsWith('.js')) continue;
      const text = await read(folder + name);
      assert.doesNotMatch(text, /(import|fetch)\s*\(?\s*['"`]https?:/, name);
      for (const [call, , ] of text.matchAll(/\btr\('[^']*'\)/g)) assert.fail(name + ' has a text in one language only: ' + call);
    }
  }
});
