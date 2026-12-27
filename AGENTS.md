# Working on Farbenrausch

One program for website and Android app: plain JavaScript modules and WebGL 2 in `web/`, no build step, no libraries. `android/` is a thin shell of three Java classes, built without Gradle.

## Read first, only what you need

- [docs/SPEC.md](docs/SPEC.md): what it is for, and decisions that stand
- [docs/technical.md](docs/technical.md): files, how flow, paint, water and wallpaper work, speed, releases

## Commands

| Command | Purpose |
| --- | --- |
| `python -m http.server 8000 --directory web` | Show the website |
| `node --test tests/*.test.mjs` | Colours, palettes, marbling, files |
| `node scripts/check.mjs` | Clicks through the whole app in a Chrome without a window |
| `node scripts/pictures.mjs` | New gallery pictures and icons |
| `bash android/build.sh` | Android app, needs a JDK and the Android SDK |

## Rules

- Run programs that use the graphics card one after the other. Two at once can lose their WebGL context.
- `cast` is a reserved word in GLSL.
- The Android app has no `INTERNET` permission, and it stays that way.
- Every scene has to work with touch and mouse, and has to get coarser by itself on slow devices.
- Raise `VERSION` in `web/js/pages.js` and the links in the README together.
- Texts exist in German and English.
- A push to `main` tests and publishes the website, the app needs a release by hand. Push and release only after the owner has said yes.
- Signing keys stay outside the repository. Never print or commit them. Without the same key no installed app can be updated.
- No private data in tracked files or packages: no folder paths of a computer, names, addresses or mail. Commit with a GitHub noreply address. Look for private folders in the finished APK before a release.
- Docs are English and short. When behaviour changes, update `docs/SPEC.md` in the same change.
