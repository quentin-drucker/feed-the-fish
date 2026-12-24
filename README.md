# Feed the Fish

**[Step inside](https://quentin-drucker.github.io/feed-the-fish/)** or **[watch the trailer with sound](https://quentin-drucker.github.io/feed-the-fish/trailer.mp4)** (1 minute)

[![Trailer preview: fish up close, feeding, rooms and tanks](docs/clip-trailer.webp)](https://quentin-drucker.github.io/feed-the-fish/trailer.mp4)

A realistic aquarium that lives in your browser. Walk around the tank, get close enough to count the scales, and drop in some food. Then change nearly everything. It is a toy: there is nothing to win, and nothing goes wrong if you leave it running. Built with three.js.

Everything on this page was filmed in the app itself, and every sound in the trailer is one the app makes.

## Feed them

Press **Feed**, then click or drag over the water. Flakes float, soften and sink, and any fish that notices races over to eat.

<img src="docs/clip-feeding.webp" alt="Tangs and clownfish rushing to the surface for flakes" width="100%">

## Get close

| | |
|---|---|
| <img src="docs/clip-enter.webp" alt="Water drains away from the title as the visitor steps into a library" width="400"> | <img src="docs/clip-follow.webp" alt="The camera following an angelfish through the plants" width="400"> |
| **Step inside** as the water drops | **Double-click a fish** to follow it |
| <img src="docs/clip-tap.webp" alt="A school of cardinal tetras scattering" width="400"> | <img src="docs/shot-betta.webp" alt="A crimson betta with its fins spread" width="400"> |
| **Tap the glass** to scatter them | **Or just watch** them drift |

## Change anything while you watch

<img src="docs/clip-menu.webp" alt="Changing the water tint, then adding angelfish and switching them to the koi variety" width="100%">

| | |
|---|---|
| ![The same tank in a library, a cabin, a loft and a waiting room](docs/clip-rooms.webp) | ![Afternoon turning to night in the loft](docs/clip-hours.webp) |
| **Four rooms**, each with its own sounds | **Any hour**, from midday to night |
| ![Panorama, cube, bow-front, cylinder and hexagon tanks](docs/clip-glass.webp) | ![A planted river, a reef, a stone garden and a shipwreck](docs/clip-scapes.webp) |
| **Five tank shapes**, with their size, frame and cabinet | **Five layouts**, from a planted river to a shipwreck |

There are also controls for light, bubbles, drifting specks, the camera and a five-part sound mix. Your tank is remembered for next time, **Copy link to this tank** shares it, and **Reset** puts everything back.

## Ten species, 28 varieties

![Neon tetra, angelfish, discus, goldfish, corydoras, betta, clownfish, yellow tang, blue tang and royal gramma](docs/species.webp)

| | |
|---|---|
| ![A pigeon blood discus beside a rock](docs/shot-discus.webp) | ![Yellow tangs, blue tangs and clownfish feeding](docs/shot-tangs.webp) |

Set how many of each you want, then their variety, size, hue, vividness and brightness.

## Start from a ready-made scene

![Evening study: a planted tank in a lamplit library](docs/hero.webp)

| | |
|---|---|
| ![A reef tank in a log cabin](docs/cabin.webp) | ![A stone garden with discus in a brick loft](docs/loft.webp) |
| **Snowed in** | **Above the bay** |
| ![Goldfish around a sunken ship in a waiting room](docs/waiting-room.webp) | ![A cylinder reef glowing in a dark library](docs/after-midnight.webp) |
| **Now serving 47** | **After midnight** |

The large one is **Evening study**, where everyone starts. **Surprise me** makes up a new one.

It works on small screens too:

<img src="docs/phone.webp" alt="The Fish panel on a phone-sized screen" width="260">

## Controls

| Do this | To |
|---|---|
| Drag, scroll or pinch | Look around and move closer |
| Click the glass | Tap it and scatter the fish nearby |
| Double-click a fish | Follow it (Esc to stop) |
| F | Drop a pinch of food |
| H, P, M | Hide the controls, take a photo, turn sound on or off |

## Run it

```
npm install
npm run dev
```

`npm test` checks fish behavior, tank sizes, sounds and saved settings. `npm run build` writes a static site to `dist`. It needs a browser with WebGL 2 and is happiest with a dedicated graphics card.

## How it works

- **Fish** (`tools/fishgen.py`, `tools/species.py`): ten species are generated from anatomical outlines, with scales, fin rays, gills and eyes, and rigged with a spine of eleven joints, jaw, gill covers and paired fins. `src/school.js` decides where they go, with no rendering in it. `src/fish.js` turns that into a wave down the spine, rowing pectorals and a snapping jaw.
- **Water** (`src/materials.js`, `src/pipeline.js`): every underwater vertex is moved to where Snell's law makes it appear, once for each glass face that you can see. That keeps edges sharp and gives the doubled view at a tank's corner. Caustics are refracted from the moving surface and also drive the light shafts.
- **Rooms** (`tools/build_rooms.py`): modeled and path traced in Blender. Daylight, lamps and tank glow are baked as separate layers, so all three can be changed live.
- **Sound** (`src/synth.js`, `src/audio.js`): no recordings. Every bubble rings at the pitch and for the time its size dictates, glass and wood ring at their own resonances, and each room has its own echo. Move away from the tank and it gets quieter and duller.
- **Resolution** drops by itself when the frame rate falls, and recovers later.

## Rebuilding the assets

The finished files are in `public`. To remake them you need Blender 5.3 and Python with numpy and Pillow:

```
python tools/fetch.py
bash tools/fish.sh
bash tools/rooms.sh 4096 220
python tools/lightmaps.py
node tools/optimize.mjs
```

`tools/build_props.py` (run in Blender) makes the props and `tools/thumbs.mjs` the picker images.

## Credits

Furniture, rocks, plants, surface textures and skies are from [Poly Haven](https://polyhaven.com) (CC0). The typeface is [Commissioner](https://github.com/kosbarts/Commissioner) by Kostas Bartsokas (OFL). The AgX tone curve is by Troy Sobotka, using Benjamin Wrensch's fit. Fish, corals, grasses, books and wall prints were made for this project.
