// Pictures in and out: the gallery, the wallpaper and sharing in the Android app, files on the website.
import { note } from './dom.js';
import { tr } from './language.js';

const app = globalThis.FarbenrauschApp; // only there inside the Android app
export const inApp = !!app;

const fileName = () => {
  const now = new Date(), two = v => String(v).padStart(2, '0');
  return `Farbenrausch-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}.png`;
};

const asText = blob => new Promise((done, fail) => {
  const reader = new FileReader();
  reader.onload = () => done(reader.result.slice(reader.result.indexOf(',') + 1));
  reader.onerror = () => fail(reader.error);
  reader.readAsDataURL(blob);
});

const failed = () => note(tr('Das hat leider nicht geklappt.', 'Sorry, that did not work.'));

/** A picture that was just taken, and what can be done with it. */
export class Shot {
  constructor(blob) {
    this.blob = blob;
    this.name = fileName();
    this.url = URL.createObjectURL(blob);
  }

  release() { URL.revokeObjectURL(this.url); }

  // The Android app answers through farbenrausch.saved() and wallpaperSet(), as it may have to ask for permission first.
  async #text() { return this.text ??= await asText(this.blob); }

  async save() {
    if (app) return app.save(await this.#text(), this.name);
    const link = document.createElement('a');
    link.href = this.url;
    link.download = this.name;
    link.click();
    note(tr('Bild heruntergeladen', 'Picture downloaded'));
  }

  get canShare() { return !!app || !!navigator.canShare?.({ files: [this.#file()] }); }

  #file() { return new File([this.blob], this.name, { type: 'image/png' }); }

  async share() {
    if (app) return app.share(await this.#text(), this.name);
    await navigator.share({ files: [this.#file()] }).catch(() => { /* The user changed their mind. */ });
  }

  /** Only in the Android app: a website may not touch the wallpaper. */
  async wallpaper(home, lock) { app.wallpaper(await this.#text(), home, lock); }
}

/** Hands a scene to the moving wallpaper. Android then shows a preview, where the user decides. */
export function setLive({ config, photo }) { app.live(JSON.stringify(config), photo || ''); }

/** Asks for a picture of the user. The Android app answers through farbenrausch.picked(). */
export function pickPicture(onpick) {
  if (app) return app.pick();
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
  input.addEventListener('change', () => { if (input.files[0]) onpick(input.files[0]); });
  input.click();
}

/** On pages for painting, strokes may begin at the very rim of the screen. */
export const wholeScreen = on => app?.wholeScreen?.(on);

// Called by the Android app.
export const saved = ok => (ok ? note(tr('Bild in der Galerie gespeichert', 'Picture saved to your gallery')) : failed());
export const liveSet = ok => (ok ? note(tr('Der bewegte Hintergrund ist gewechselt', 'Your moving wallpaper has changed'))
  : note(tr('Dieses Gerät kennt keine bewegten Hintergründe', 'This device has no moving wallpapers')));
export const wallpaperSet = ok => (ok ? note(tr('Der neue Hintergrund ist gesetzt', 'Your new wallpaper is set')) : failed());
