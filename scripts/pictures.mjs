// Takes the pictures of the works for the gallery, and draws the icons from img/icon.svg.
//   node scripts/pictures.mjs            everything
//   node scripts/pictures.mjs garden     only these works (separated by commas), or icons
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { openBrowser, sleep } from './browser.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
// Seconds until each work looks its best.
const WHEN = { garden: 12, polar: 1, marble: 8, silk: 6, coral: 9, starlings: 5 };
const wanted = process.argv[2]?.split(',') ?? [...Object.keys(WHEN), 'icons'];
const page = await openBrowser({ width: 480, height: 640, ratio: 1 });
try {
  await mkdir(root + 'web/img/works', { recursive: true });
  for (const id of wanted.filter(w => WHEN[w])) {
    await page.open('works/' + id);
    const url = await page.run(`(async () => {
      const { stage, scene } = farbenrausch.app;
      for (let i = 0; i < ${WHEN[id]} * 60; i++) {
        stage.advance(1 / 60);
        if (i % 8 === 7) { stage.kit.gl.finish(); await new Promise(r => setTimeout(r)); }
      }
      if (!scene.canvas) scene.draw();
      return (scene.canvas || stage.canvas).toDataURL('image/webp', .82);
    })()`);
    await writeFile(`${root}web/img/works/${id}.webp`, Buffer.from(url.split(',')[1], 'base64'));
  }
  if (wanted.includes('icons')) {
    await page.open();
    // `zoom` leaves room at the rim where phones cut icons into shapes; `ground` false keeps it transparent.
    const draw = (size, { zoom = 1, corner = true, ground = true } = {}) => page.run(`(async () => {
      let svg = await (await fetch('img/icon.svg')).text();
      if (!${corner}) svg = svg.replace('rx="116"', '');
      if (!${ground}) svg = svg.replace(/<rect[^>]*>/, '');
      svg = svg.replace('scale(1.02)', 'scale(' + 1.02 * ${zoom} + ')').replace('<svg ', '<svg width="${size}" height="${size}" ');
      const image = new Image();
      image.src = 'data:image/svg+xml,' + encodeURIComponent(svg);
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: ${size}, height: ${size} });
      canvas.getContext('2d').drawImage(image, 0, 0, ${size}, ${size});
      return canvas.toDataURL('image/png').split(',')[1];
    })()`);
    const keep = async (file, data) => { await mkdir(root + file.replace(/[^/]+$/, ''), { recursive: true }); await writeFile(root + file, Buffer.from(await data, 'base64')); };
    await keep('web/img/icon-192.png', draw(192));
    await keep('web/img/icon-512.png', draw(512));
    await keep('web/img/icon-maskable.png', draw(512, { zoom: .86, corner: false }));
    for (const [density, size] of [['mdpi', 108], ['hdpi', 162], ['xhdpi', 216], ['xxhdpi', 324], ['xxxhdpi', 432]]) {
      await keep(`android/res/mipmap-${density}/icon_front.png`, draw(size, { zoom: .85, ground: false }));
    }
  }
} finally {
  const problems = page.problems.filter(text => !/icon|404/.test(text));
  if (problems.length) { console.log(problems.join('\n').slice(0, 1500)); process.exitCode = 1; }
  await page.close();
}
