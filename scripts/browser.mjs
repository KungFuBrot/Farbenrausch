// Drives a Chrome without a window: phone sizes, several fingers, screenshots. Needs Node 22 or newer, no packages.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = fileURLToPath(new URL('../web/', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
const CHROME = process.env.CHROME || {
  win32: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
}[process.platform] || 'google-chrome';

export const sleep = ms => new Promise(done => setTimeout(done, ms));

export async function openBrowser({ width = 412, height = 892, ratio = 2, touch = true, language = 'de-DE' } = {}) {
  const server = createServer(async (request, response) => {
    const path = normalize(new URL(request.url, 'http://x').pathname).replace(/^[\\/]+/, '') || 'index.html';
    try {
      const data = await readFile(join(WEB, path));
      response.writeHead(200, { 'Content-Type': TYPES[extname(path)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(data);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const address = `http://127.0.0.1:${server.address().port}/`;
  const profile = await mkdtemp(join(tmpdir(), 'farbenrausch-'));
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--mute-audio',
    '--ignore-gpu-blocklist', '--enable-gpu', `--lang=${language}`, `--accept-lang=${language}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const wire = await new Promise((done, fail) => {
    let text = '';
    chrome.stderr.on('data', part => { text += part; const match = text.match(/ws:\/\/\S+/); if (match) done(match[0]); });
    chrome.on('exit', () => fail(new Error('Chrome ended: ' + text)));
  });
  const { host } = new URL(wire);
  const [tab] = (await (await fetch(`http://${host}/json`)).json()).filter(t => t.type === 'page');
  const socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise(done => { socket.onopen = done; });
  let count = 0;
  const waiting = new Map(), problems = [];
  socket.onmessage = ({ data }) => {
    const { id, result, error, method, params } = JSON.parse(data);
    if (id) { const { done, fail } = waiting.get(id); waiting.delete(id); if (error) fail(new Error(error.message)); else done(result); }
    if (method === 'Runtime.exceptionThrown') problems.push(params.exceptionDetails.exception?.description || params.exceptionDetails.text);
    if (method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(params.type)) problems.push(params.args.map(a => a.value ?? a.description).join(' '));
    if (method === 'Log.entryAdded' && ['error', 'warning'].includes(params.entry.level)) problems.push(params.entry.text + ' ' + (params.entry.url || ''));
  };
  const send = (method, params = {}) => new Promise((done, fail) => {
    waiting.set(++count, { done, fail });
    socket.send(JSON.stringify({ id: count, method, params }));
  });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  const page = {
    address, problems, send,
    async size(w, h, r = ratio, mobile = touch) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: r, mobile });
      await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: 5 });
    },
    async open(hash = '') { await send('Page.navigate', { url: address + (hash ? '?' + Math.random() + '#/' + hash : '') }); await sleep(900); },
    async run(code) {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
      return result.value;
    },
    async shot(file, format = 'png', quality) {
      const { data } = await send('Page.captureScreenshot', { format, quality });
      await writeFile(file, Buffer.from(data, 'base64'));
    },
    /** Fingers along paths: each path is a function of 0..1 that returns [x, y] in CSS pixels. */
    async fingers(paths, ms = 700) {
      const points = t => paths.map((path, id) => { const [x, y] = path(t); return { x, y, id }; });
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(0) });
      const start = Date.now();
      for (let t = 0; t < 1;) {
        t = Math.min(1, (Date.now() - start) / ms);
        await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(t) });
        await sleep(8);
      }
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    },
    async tap(x, y) {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await sleep(40);
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    },
    /** Presses the first button whose label or text contains `text`. */
    press: text => page.run(`(() => { const b = [...document.querySelectorAll('button, summary')].find(b => ((b.getAttribute('aria-label') || '') + b.textContent).includes(${JSON.stringify(text)})); if (!b) throw new Error('No button ' + ${JSON.stringify(text)}); b.click(); })()`),
    async close() {
      await send('Browser.close').catch(() => {});
      server.close();
      await sleep(400);
      await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
    },
  };
  await page.size(width, height);
  return page;
}
