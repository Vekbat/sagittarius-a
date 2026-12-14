# Sagittarius A*

[![Guided Journey on Vercel](https://img.shields.io/badge/Guided_Journey-03060c?style=for-the-badge&logo=vercel&logoColor=ffc187)](https://sagittarius-a-phi.vercel.app/)
[![Stellar Atlas on Vercel](https://img.shields.io/badge/Stellar_Atlas-ffc187?style=for-the-badge&logo=vercel&logoColor=03060c)](https://sagittarius-a-phi.vercel.app/atlas)
[![CI](https://github.com/Vekbat/sagittarius-a/actions/workflows/ci.yml/badge.svg)](https://github.com/Vekbat/sagittarius-a/actions/workflows/ci.yml)

How do you weigh something you can’t see? Follow 39 stars around the dark centre of the Milky Way, trace the light that outlines its shadow, then let go and cross the horizon.

[![Sagittarius A* and the luminous arch of the far side of its simulated accretion disk](Cover.jpg)](https://sagittarius-a-phi.vercel.app/)

**[Begin the guided journey](https://sagittarius-a-phi.vercel.app/)** · [Explore the stellar atlas](https://sagittarius-a-phi.vercel.app/atlas) · [Download the offline edition](https://github.com/Vekbat/sagittarius-a/releases/download/v1.0.0/sagittarius-a-portable.html) · [26-second preview · MP4](https://github.com/Vekbat/sagittarius-a/releases/download/v1.0.0/Preview.mp4)

## Five chapters, from orbits to free fall

Choose **Begin journey** for a guided flight of about two minutes, or open any chapter below. Turn on **Sound** to hear the procedural Web Audio score respond to the flight and stellar encounters.

| Chapter | Try this |
| --- | --- |
| [01 · The S-stars](https://sagittarius-a-phi.vercel.app/?chapter=1) | Open **Weigh Sgr A\***. Use the size of S2’s ellipse and its 16-year period to infer a central mass of about 4.26 million Suns. |
| [02 · Einstein’s test](https://sagittarius-a-phi.vercel.app/?chapter=2&star=S2) | **Replay 2018** and watch the Brackett-γ absorption line shift against its 2.1661 μm rest wavelength. **Newton vs Einstein** draws a closed ellipse beside a turning rosette with precession magnified 100 times. |
| [03 · The shadow](https://sagittarius-a-phi.vercel.app/?chapter=3) | Open **Anatomy** to trace light along 3D null geodesics. Switch to the 230 GHz radio view to see what interferometer resolution hides. Vary Kerr spin from a\* = 0 to 0.94 and watch the inner edge of the disk. |
| [04 · Time dilation](https://sagittarius-a-phi.vercel.app/?chapter=4&r=1.5) | Drag from 20 to 1.05 Schwarzschild radii (Rₛ). At 1.5 Rₛ, pulses sent five seconds apart on your clock arrive about 8.66 seconds apart on Earth. |
| [05 · Free fall](https://sagittarius-a-phi.vercel.app/?chapter=5) | Cross the horizon in Painlevé–Gullstrand coordinates. Check the tidal stretch across two metres at this horizon and compare it with a 10 M☉ black hole. |

### The stellar atlas

Open the [39-star catalogue](https://sagittarius-a-phi.vercel.app/atlas) by selecting the current star’s name. Filter for hot stars or red giants, or sort by orbital period, eccentricity or closest pass. Try **Closest pass → S175 → Watch closest approach**. **Dive** takes you from the orbit to the horizon, and **Back** returns you to the stars.

Both views run in a zero-dependency WebGL 2 engine. Drag to rotate or look around in free fall, pinch or scroll to zoom, and tap a star to select it. The catalogue gives you another way to pick stars when their paths overlap. Touch controls work in portrait and landscape, dialogs support keyboard navigation, and camera motion adapts to the system reduced-motion preference.

## Controls and shortcuts

| Keys | Journey | Atlas |
| --- | --- | --- |
| ← / → | Previous / next chapter | Previous / next star |
| Shift + arrows | Rotate | Rotate |
| Space · M · C | Pause or resume · Sound · Hide or show controls | Same |
| E · R | Earth orientation · Magnify precession at stellar distances | Earth orientation · Magnify precession |
| D · B | Dive · Return to stars | D toggles dive and return |
| F · L | Release into free fall · Look back | — |
| T · H | Trails · Human eye | — |
| I · + / − | — | Star details · Zoom in / out |

### Share a view

Use **Copy link to this view** to save the selected experiment. The link restores its settings, so the simulation can run again from the start of that view.

| Live example | URL parameters |
| --- | --- |
| [S2’s 2018 pass](https://sagittarius-a-phi.vercel.app/?chapter=2&star=S2) | `chapter=1…5` selects a chapter. Add `star=S2` or another catalogue name in chapters 1 and 2. |
| [Newton vs Einstein](https://sagittarius-a-phi.vercel.app/?chapter=2&star=S2&rel=100) | `rel=100` exaggerates orbital precession. |
| [EHT 2022 radio view](https://sagittarius-a-phi.vercel.app/?chapter=3&mode=eht) | Chapter 3 accepts `mode=sim`, `mode=eht` or `mode=eye`. |
| [Kerr at a\* = 0.94](https://sagittarius-a-phi.vercel.app/?chapter=3&spin=0.94) | `spin=0…0.94` in chapter 3. For [ray anatomy](https://sagittarius-a-phi.vercel.app/?chapter=3&anatomy=1), use `anatomy=0…2` instead. |
| [Hover just above the horizon](https://sagittarius-a-phi.vercel.app/?chapter=4&r=1.05) | `r=1.05…20` sets the hover or release radius in Rₛ for chapters 4 and 5. |
| [S175 in the atlas](https://sagittarius-a-phi.vercel.app/atlas?star=S175&rel=100) | [`?view=atlas&star=S175&rel=100`](https://sagittarius-a-phi.vercel.app/?view=atlas&star=S175&rel=100) works on the home page and the portable file. Add `dive=1` to start close to the hole. |

## Scientific model and limits

**Stellar orbits.** The catalogue uses the 39 bound paths in [Gillessen et al. (2017), Table 3](https://arxiv.org/abs/1611.09144), excluding unbound S111. S2’s orbit, the central mass and the distance of 8,246.7 pc use [GRAVITY (2020)](https://arxiv.org/abs/2004.07187). The engine solves Kepler’s equation, advances the periapse and estimates light-travel delays. The 38 older fits imply central masses typically within about 1% of the adopted value.

**Spectroscopy.** [Habibi et al. (2017)](https://arxiv.org/abs/1708.06353) describe the infrared spectra of the S-stars. The moving line illustrates the velocity and relativistic shifts measured for S2 by [GRAVITY (2018)](https://arxiv.org/abs/1807.09409). The spectrum keeps the physical precession rate even when the orbit display exaggerates it.

**Light and clocks.** Near the hole, the renderer integrates light rays numerically. At large distances it uses a weak-field approximation. The rotating model uses the prograde innermost stable circular orbit from [Bardeen, Press & Teukolsky (1972)](https://doi.org/10.1086/151796). Spin is an exploratory parameter. Anatomy, hovering clocks and radial free fall use a non-rotating Schwarzschild hole. Pulse travel is shortened for clarity, and the falling clock tracks proper time.

**Radio image.** The [Event Horizon Telescope Collaboration (2022)](https://arxiv.org/abs/2311.08680) measured a ring diameter of 51.8 ± 2.3 microarcseconds. A 20 μas Gaussian beam blurs simulated emission here. This illustrates angular resolution without reconstructing telescope data. The gas, sky, ring brightness, visible-light exposure and sound are artistic interpretations.

## Run locally and verify

For offline use, download [sagittarius-a-portable.html](https://github.com/Vekbat/sagittarius-a/releases/download/v1.0.0/sagittarius-a-portable.html) and open it in a WebGL 2 browser. It includes both views, fonts, shaders and audio synthesis. External reading links need a connection.

For development, use Node.js 24 and Python 3. No package installation is needed for the site, export or numerical checks.

```sh
npm run dev
```

Edit [Journey](falling/index.html) or [Atlas](orbits/index.html) and open the corresponding [Journey source](http://127.0.0.1:4649/falling/index.html) or [Atlas source](http://127.0.0.1:4649/orbits/index.html). The local server’s [root](http://127.0.0.1:4649/) serves the generated portable file. Vercel serves the two source pages directly through [rewrites](vercel.json).

```sh
npm run pack           # regenerate index.html
npm run pack:check     # fail if the export is stale
npm run test:physics   # catalogue, orbits, rays, spin, clocks and tides
```

CI runs the last two checks on pushes and pull requests. For browser verification, install Playwright locally without adding a runtime dependency.

```sh
npm install --no-save --no-package-lock playwright
npx playwright install chromium webkit
npm run test:routes
SGR_URL=https://sagittarius-a-phi.vercel.app/ npm run test:routes
npm run test:journey
npm run test:journey -- --webkit
npm run test:journey -- --webkit --reduce
npm run test:layout
npm run test:touch
npm run test:engine
```

Browser tests default to the portable file. Set `SGR_URL` to target a hosted copy. WebKit checks simulate phone sizes and touch input. Physical iPhone Safari, sound output and device performance need separate hardware checks.

## License

[MIT](LICENSE) for the code. [Instrument Serif](fonts/instrument-serif-OFL.txt) and [Inter](fonts/inter-OFL.txt) are bundled under the SIL Open Font License 1.1.
