// Clicks through the whole app in a Chrome without a window, also as if it ran inside the Android app.
// Needs a graphics card and the machine to itself: other programs that use the graphics card make it fail.
import assert from 'node:assert/strict';
import { openBrowser, sleep } from './browser.mjs';

const page = await openBrowser({ ratio: 1 });
const { run, press } = page;
const until = async (code, what) => {
  for (let i = 0; i < 40; i++) { if (await run(`!!(${code})`)) return; await sleep(50); }
  throw new Error('Waited in vain: ' + what);
};
const step = async (name, work) => { await work(); console.log('ok  ' + name); };

try {
  // A stand-in for the Android side.
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.calls = [];
    window.FarbenrauschApp = {
      save(data, name) { calls.push(['save', data.length, name, data.slice(0, 11)]); setTimeout(() => farbenrausch.saved(true)); },
      share(data, name) { calls.push(['share', data.length, name]); },
      wallpaper(data, home, lock) { calls.push(['wallpaper', data.length, home, lock, data]); setTimeout(() => farbenrausch.wallpaperSet(true)); },
      live(config, photo) { calls.push(['live', config, photo]); }, pick() { setTimeout(() => farbenrausch.picked('img/works/polar.webp')); }, wholeScreen(on) { calls.push(['wholeScreen', on]); },
    };` });
  await page.open();
  const smoke = `(() => { const { kit } = farbenrausch.app.stage, d = farbenrausch.app.smoke.fluid.dye.read, a = new Float32Array(d.w * d.h * 4), gl = kit.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, d.fbo); gl.readPixels(0, 0, d.w, d.h, gl.RGBA, gl.FLOAT, a); let s = 0; for (let i = 0; i < a.length; i += 4) s += a[i] + a[i + 1] + a[i + 2]; return s / a.length; })()`;

  await step('painting leaves smoke, wiping takes it away, clearing empties', async () => {
    await press('Leeren');
    await page.fingers([t => [80 + 250 * t, 300], t => [330 - 250 * t, 480]], 300);
    const painted = await run(smoke);
    assert.ok(painted > .005, 'painted ' + painted);
    await press('Wischen');
    for (let i = 0; i < 4; i++) await page.fingers([t => [60 + 290 * t, 270 + i * 25], t => [60 + 290 * t, 420 + i * 25]], 250);
    assert.ok(await run(smoke) < painted * .75, 'wiped');
    await press('Leeren');
    assert.ok(await run(smoke) < 1e-4, 'cleared');
  });

  await step('every tool works with one and with two fingers', async () => {
    for (const tool of ['Malen', 'Rühren', 'Strudel', 'Pusten']) {
      await press(tool);
      await page.fingers([t => [100 + 200 * t, 350]], 150);
      await page.fingers([t => [206 + 80 * Math.cos(t * 3), 350 + 80 * Math.sin(t * 3)], t => [206 - 80 * Math.cos(t * 3), 350 - 80 * Math.sin(t * 3)]], 200);
    }
    const v = await run(smoke);
    assert.ok(Number.isFinite(v) && v > 0, 'smoke is ' + v);
  });

  await step('holding the picture stops it, touching wakes it', async () => {
    await press('Bild anhalten');
    assert.equal(await run('farbenrausch.app.smoke.paused'), true);
    await page.fingers([t => [100 + 50 * t, 350]], 100);
    assert.equal(await run('farbenrausch.app.smoke.paused'), false);
  });

  await step('saving and sharing hand a PNG to Android', async () => {
    await press('Bild speichern');
    await until('document.querySelector(".keep img")?.naturalWidth', 'preview');
    await press('Teilen');
    await until('calls.some(c => c[0] === "share" && c[1] > 20000)', 'share');
    await press('In der Galerie speichern');
    await until('calls.some(c => c[0] === "save")', 'save');
    const [, size, name, head] = await run('calls.find(c => c[0] === "save")');
    assert.ok(size > 20000 && head === 'iVBORw0KGgo', head + ' ' + size);
    assert.match(name, /^Farbenrausch-\d{4}-\d\d-\d\d-\d{6}\.png$/);
    await until('document.querySelector(".note")?.textContent.includes("Galerie")', 'note');
  });

  await step('a wallpaper is as large as the screen and not black', async () => {
    await page.size(412, 892, 2.625);
    await page.fingers([t => [80 + 250 * t, 300 + 100 * t]], 200);
    await press('Bild speichern');
    await until('document.querySelector(".keep img")?.naturalWidth', 'preview');
    await press('Als stehender Hintergrund');
    await press('Sperrbildschirm');
    await until('calls.some(c => c[0] === "wallpaper")', 'wallpaper');
    const seen = await run(`(async () => { const [, , home, lock, data] = calls.find(c => c[0] === 'wallpaper'); const image = new Image(); image.src = 'data:image/png;base64,' + data; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 40; const pen = canvas.getContext('2d'); pen.drawImage(image, 0, 0, 40, 40);
      return { home, lock, width: image.width, height: image.height, brightest: Math.max(...pen.getImageData(0, 0, 40, 40).data.filter((_, i) => i % 4 < 3)) }; })()`);
    assert.deepEqual([seen.home, seen.lock], [false, true]);
    assert.ok(Math.abs(seen.width - 1082) < 3 && Math.abs(seen.height - 2342) < 3, seen.width + ' x ' + seen.height);
    assert.ok(seen.brightest > 90, 'brightest ' + seen.brightest);
    await page.size(412, 892, 1);
  });

  await step('a picture lies still, dissolves under the finger and by itself, in all three media, and can be mended', async () => {
    const left = `(() => { const { kit } = farbenrausch.app.stage, d = farbenrausch.app.smoke.picture.solid.read, a = new Float32Array(d.w * d.h * 4), gl = kit.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, d.fbo); gl.readPixels(0, 0, d.w, d.h, gl.RGBA, gl.FLOAT, a); let s = 0; for (let i = 0; i < a.length; i += 4) s += a[i]; return s / (d.w * d.h); })()`;
    for (const medium of ['Rauch in der Nacht', 'Farbe im Wasser', 'Tinte auf Papier']) {
      await press(medium);
      await press('Leeren');
      await press('Eigenes Bild');
      await until('farbenrausch.app.smoke.picture.solid', 'picture');
      assert.equal(await run(left), 1, medium + ': still whole');
      assert.ok(await run(smoke) < .002, medium + ': no colour is loose yet');
      await page.fingers([t => [80 + 250 * t, 400]], 250);
      const rubbed = await run(left);
      assert.ok(rubbed < .97 && rubbed > .4, medium + ': rubbed ' + rubbed);
      assert.ok(await run(smoke) > .003, medium + ': its colours flow');
      await press('Auflösen');
      await run('for (let i = 0; i < 480; i++) farbenrausch.app.smoke.picture.clock && farbenrausch.app.smoke.picture.step(farbenrausch.app.smoke.fluid, 1 / 60, farbenrausch.app.smoke.medium, i / 60)');
      assert.ok(await run(left) < .001, medium + ': all gone');
      await press('Bild wieder ganz machen');
      assert.equal(await run(left), 1);
      await press('Bild einpassen oder füllen');
    }
    await press('Bild herausnehmen');
    await run(`farbenrausch.picked('/picked/none')`);
    await until('document.querySelector(".note")?.textContent.includes("nicht öffnen")', 'a message about a broken picture');
    page.problems.splice(0, page.problems.length, ...page.problems.filter(text => !text.includes('/picked/none')));
    await press('Rauch in der Nacht');
  });

  await step('mixing yellow into blue gives green, and it goes into a palette of its own', async () => {
    await press('Mischen');
    await sleep(300);
    await press('Vermischen');
    for (let i = 0; i < 3; i++) await page.fingers([t => [100 + 115 * t, 150 - 25 * t + 26 * Math.sin(t * 28)]], 380);
    const greens = await run(`(async () => { const { toLch, fromHex } = await import('./js/colour.js'); const { mixer } = farbenrausch.app; let n = 0;
      const old = mixer.onColour; mixer.onColour = hex => { const [, c, h] = toLch(fromHex(hex)); if (c > .06 && h > 115 && h < 185) n++; };
      for (let x = .1; x < .9; x += .04) for (let y = .55; y < .95; y += .04) mixer.ask([x * mixer.fluid.aspect, y], true);
      mixer.onColour = old; return n; })()`);
    assert.ok(greens > 3, greens + ' green places');
    await press('Zur Palette');
    assert.equal(await run('JSON.parse(localStorage["farbenrausch.state"]).own.length'), 1);
  });

  await step('palettes: roll, delete, take back, and still there after a restart', async () => {
    await run('document.querySelector(".mine .title").click()');
    await press('Palette würfeln');
    assert.equal(await run('JSON.parse(localStorage["farbenrausch.state"]).own.length'), 2);
    await press('Löschen');
    assert.equal(await run('JSON.parse(localStorage["farbenrausch.state"]).own.length'), 1);
    await press('Zurückholen');
    await page.open('mix');
    assert.equal(await run('JSON.parse(localStorage["farbenrausch.state"]).own.length'), 2);
    assert.match(await run('document.querySelector(".mine .title").textContent'), /Glücksgriff/);
  });

  await step('all works open, take a finger, new colours and another form', async () => {
    for (const id of ['garden', 'polar', 'marble', 'silk', 'coral', 'starlings']) {
      await run(`location.hash = '#/works/${id}'`);
      await until(`farbenrausch.app.route.id === '${id}' && farbenrausch.app.stage.scene`, id);
      await page.tap(200, 300);
      await page.fingers([t => [100 + 200 * t, 250 + 100 * t]], 150);
      await run(`import('./js/store.js').then(m => m.choosePalette('candy'))`);
      await run('farbenrausch.app.scene.shuffle()');
      await sleep(120);
      assert.equal(await run('farbenrausch.app.stage.kit.gl.getError()'), 0, id);
      assert.ok(await run('farbenrausch.app.stage.picture().then(b => b.size)') > 3000, id);
    }
  });

  await step('the back button leads out step by step', async () => {
    assert.equal(await run('farbenrausch.back()'), true);
    await until('farbenrausch.app.route.page === "works" && !farbenrausch.app.route.id', 'works');
    assert.equal(await run('farbenrausch.back()'), true);
    await until('farbenrausch.app.route.page === "smoke"', 'smoke');
    await press('Einstellungen');
    assert.equal(await run('farbenrausch.back()'), true);
    assert.equal(await run('farbenrausch.back()'), false);
  });

  await step('English', async () => {
    await press('Werke');
    await until('document.querySelector(".works footer")', 'works');
    await press('English');
    assert.match(await run('document.querySelector("h1").textContent'), /Works to touch/);
    assert.equal(await run('document.documentElement.lang'), 'en');
  });

  await step('as moving wallpaper: every scene runs with what the app hands over, without controls', async () => {
    const handed = [];
    const hand = async () => {
      await run('calls.length = 0');
      await press('Save picture');
      await until('document.querySelector(".keep img")?.naturalWidth', 'preview');
      await press('As moving wallpaper');
      await until('calls.some(c => c[0] === "live")', 'live');
      handed.push(await run('calls.find(c => c[0] === "live")'));
    };
    for (const id of ['garden', 'polar', 'marble', 'silk', 'coral', 'starlings']) {
      await run(`location.hash = '#/works/${id}'`);
      await until(`farbenrausch.app.route.id === '${id}'`, id);
      await hand();
    }
    await run(`location.hash = '#/smoke'`);
    await until('farbenrausch.app.route.page === "smoke"', 'smoke');
    await press('Colour in water');
    await hand();
    await press('Your picture');
    await until('farbenrausch.app.smoke.picture.solid', 'picture');
    await hand();
    assert.equal(handed.length, 8);
    for (const [, text, photo] of handed) {
      const config = JSON.parse(text);
      assert.ok(config.colours.length && config.theme.length, text);
      assert.equal(!!photo, config.photo, 'photo');
      // The Android side answers these two addresses with exactly what it was handed.
      const { identifier } = await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `{ const real = window.fetch; window.fetch = async (url, more) =>
        url === 'live/config.json' ? new Response(${JSON.stringify(text)}) : url === 'live/photo' ? real('data:image/webp;base64,${photo}') : real(url, more); }` });
      await page.send('Page.setBypassCSP', { enabled: true });
      await page.open('live');
      await until('farbenrausch.live', 'live ' + config.scene);
      assert.equal(await run('farbenrausch.live.config.scene'), config.scene);
      assert.equal(await run('document.querySelectorAll("button").length'), 0, 'no controls');
      await run(`(async () => { for (let i = 0; i < 90; i++) { farbenrausch.app.stage.advance(1 / 30); if (i % 8 === 7) await new Promise(r => setTimeout(r)); } farbenrausch.woken(); })()`);
      await page.fingers([t => [100 + 200 * t, 300 + 100 * t]], 150);
      assert.equal(await run('farbenrausch.app.stage.kit.gl.getError()'), 0, config.scene);
      if (config.photo) {
        const left = `(() => { const { kit } = farbenrausch.app.stage, d = farbenrausch.live.scene.picture.solid.read, a = new Float32Array(d.w * d.h * 4), gl = kit.gl;
          gl.bindFramebuffer(gl.FRAMEBUFFER, d.fbo); gl.readPixels(0, 0, d.w, d.h, gl.RGBA, gl.FLOAT, a); let s = 0; for (let i = 0; i < a.length; i += 4) s += a[i]; return s / (d.w * d.h); })()`;
        assert.ok(await run(left) < .98, 'touching dissolves the photo');
        await run('for (let i = 0; i < 300; i++) farbenrausch.app.stage.advance(1 / 30)');
        assert.ok(await run(left) > .999, 'the photo comes back');
      }
      await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    }
  });

  assert.deepEqual(page.problems, [], 'messages in the console');
  console.log('All fine.');
} catch (error) {
  console.error('FAILED', error.message, '\n', page.problems.slice(0, 5).join('\n').slice(0, 1200));
  process.exitCode = 1;
} finally { await page.close(); }
