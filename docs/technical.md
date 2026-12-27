# How Farbenrausch works

One program for both: plain JavaScript modules and WebGL 2 in `web/`, no build step, no libraries. The Android app is a thin shell (`android/`, three Java classes) that shows the same files and adds what a page cannot do: gallery, wallpaper, sharing.

| File in `web/js` | What it does |
| --- | --- |
| `stage.js` | canvas, fingers, clock, coarser calculation on slow devices |
| `fluid.js` | the flow, used by smoke, ink, paint and the ink garden |
| `looks.js`, `water.js` | show it as smoke in the night, ink on paper or colour in water |
| `picture.js` | pictures of the user that dissolve |
| `smoke.js`, `mix.js` | the first two pages |
| `works/` | one file for each work; `index.js` lists them |
| `colour.js` | conversions, mixing, harmonies, names |
| `store.js` | palettes and settings, kept in `localStorage` |
| `live.js` | the moving wallpaper: one scene without controls |
| `pages.js`, `dom.js`, `main.js` | controls, helpers, routes |

## The flow

Stable Fluids after Jos Stam: speeds on a coarse grid (176 cells on the short side), colour on a fine one (720). Each step whirls are strengthened, the pressure is found, then colour and speeds travel along.

- Colour is looked up with a Catmull-Rom filter. A plain lookup blurs the fine threads within a second.
- Colour gets thinner where the flow spreads and thicker where it gathers. Without this, smoke multiplied to 1.5 times its amount within 1.5 s of stirring; now it stays within 2 %.
- Blowing apart and drawing in are sources in the pressure step, as a push alone would be cancelled out by it.

## Mixing paint

After Kubelka and Munk with three channels: what adds up is absorption divided by scattering, not light. Each point of the plate stores that times the amount of paint, and the amount. Rubbing blends neighbours but keeps the thickness.

Ink on paper swallows light (Beer and Lambert), so layers get darker. Smoke in the night adds light.

## Water

Its surface is a wave equation on a grid of 220 cells. The slope of the waves bends the view of the ground, their curvature gathers light, and the nets of light are the borders between wandering cells.

## Pictures that dissolve

The picture lies on top as it is. A mask tells how much of it is left at each place. What the mask loses is poured into the flow, converted so that the colour on the screen stays the same, and gets a push. The mask shrinks under the finger or, by itself, in a ragged front.

Pictures are kept no larger than 2048 points and only in memory. In the Android app the system's picture chooser is used, so no permission is needed.

## Keeping pictures

A picture is drawn once more as large as the screen really is, so that it fits as wallpaper. The app needs the harmless permission `SET_WALLPAPER` for that, which Android grants without asking.

## Moving wallpaper

Android gives a wallpaper only a bare surface. `LiveWallpaper.java` turns it into a display of its own (`VirtualDisplay`) and shows a window with the page on it (`Presentation`), at the address `#/live`. The page asks for `live/config.json` and `live/photo`, which the app has written before.

- It runs only while it can be seen, with 30 pictures a second and a coarser flow. Smoke and ink with a photo stand still when nobody touches them.
- If Farbenrausch is not the wallpaper yet, Android shows its preview, where the user sets it. Otherwise the scene changes at once, because Android does not start the same wallpaper anew.
- The colours are handed to Android, which tints its buttons after them.

## The works

| Work | Technique |
| --- | --- |
| Ink garden | strokes painted into the flow on wet paper |
| Polar night | curtains of noise; mountains are drawn once, their snow takes on the light |
| Marbled paper | outlines moved by formulas after Aubrey Jaffer's *Mathematical Marbling*, which keep areas |
| Star silk | strange attractor after Clifford Pickover, 300,000 points per picture |
| Coral reef | reaction and diffusion after Gray and Scott |
| Starlings | 42,000 birds (26,000 on phones) in a transform feedback buffer |

## Speed

Measured on 27 December 2026 with an Intel UHD 620 at 824 × 1784: all scenes between 1 and 16 ms for a picture. If pictures take longer than 23 ms for a while, the grids get coarser in up to two steps. Not measured on a phone yet.

## Tests

- `node --test tests/*.test.mjs`: colours, palettes, marbling, files. Needs nothing but Node 22.
- `node scripts/check.mjs`: clicks through the whole app in a Chrome without a window, also as if it ran inside the Android app. Run it alone: two programs on the same graphics card disturb each other.
- `node scripts/pictures.mjs`: takes the gallery pictures anew and draws the icons.

## Android

- No Gradle: `android/build.sh` calls the tools of the Android SDK (platform 35, build tools 35.0.0).
- Permissions: `SET_WALLPAPER`, and on Android 8 and 9 writing to the gallery.
- Files are answered from the app under a made-up address. There is no `INTERNET` permission.
- The service worker and manifest are left out.

## Making a release

1. Raise `VERSION` in `web/js/pages.js` and the links in the README, run both tests.
2. `bash android/build.sh` signs with the key in `~/keys/farbenrausch` if there is one, otherwise with the debug key. Only publish the first kind.
3. Look for private folders in the file, then upload it to a GitHub release. The website publishes itself with every push to `main`.
