# Farbenrausch 🎨💨

**Paint with smoke, water and ink, let your own pictures dissolve in them, mix colours like real paint, and play with six living works of art.** A website and an Android app, in **German and English**.

### ➜ [Open in the browser](https://kungfubrot.github.io/Farbenrausch/) or [install the Android app](#install)

<img src="docs/smoke.jpg" alt="Two strokes of coloured smoke, turned into a whirl by two fingers" width="200"> <img src="docs/dissolve.jpg" alt="A picture of northern lights that dissolves into smoke" width="200"> <img src="docs/mix.jpg" alt="Wet paint on a plate: yellow and blue smeared into green" width="200"> <img src="docs/works.jpg" alt="The gallery of works" width="200">

## Install

1. On the phone, download [Farbenrausch-1.1.0.apk](https://github.com/KungFuBrot/Farbenrausch/releases/download/v1.1.0/Farbenrausch-1.1.0.apk) (Android 8 or newer).
2. Open the file. Android asks once whether your browser may install apps: allow it.
3. If Play Protect warns about an unknown developer, choose **More details → Install anyway**. The app is not in the Play Store, so Google does not know it.

## What it does

- **Smoke, water, ink:** fingers leave colour that swirls and runs into each other, as glowing smoke in the night, in rippling water or on paper. Turn two fingers for a whirl, spread them to blow it apart.
- **Your own pictures:** load a photo and swipe across it. It dissolves in exactly its colours.
- **Mixing:** put paint on a plate and smear it. Yellow and blue give green, as they do with real paint. Fine-tune the result, find colours that go with it and build palettes for everything else in the app.
- **Works:** an ink garden, northern lights, marbled paper, a veil of millions of points, a coral reef and a flock of starlings. All of them react to touch and take on your colours.
- **Keep it:** save and share every picture. In the Android app also as wallpaper, still or **moving**: the works, smoke, water or your own photo, which dissolves when touched and comes back.

## Good to know

- **Everything stays on your device.** No account, no tracking, no ads, and the Android app cannot even use the internet.
- It needs WebGL 2, which every current browser has. On slower devices it calculates more coarsely by itself.

## Run it yourself

```sh
python -m http.server 8000 --directory web   # the website, nothing to build
bash android/build.sh                        # the Android app, needs a JDK and the Android SDK
```

What it is meant to be: [docs/SPEC.md](docs/SPEC.md). How it works, tests and releases: [docs/technical.md](docs/technical.md)
