# Feed the Fish

A realistic aquarium that lives in your browser. Step into a room, walk around the tank, get close enough to count the scales, and drop in some food to watch the fish race for it. Then change nearly everything: the fish, the glass, the water, the light and the room around it.

It is a toy, not a game. There is nothing to win, and nothing goes wrong if you just leave it running. Built with three.js.

**[Step inside: quentin-drucker.github.io/feed-the-fish](https://quentin-drucker.github.io/feed-the-fish/)**

![A planted aquarium with angelfish and neon tetras in a lamplit library](docs/hero.webp)

## What it is like

You arrive as the page fills with water, then step inside. The camera drifts slowly until you take over. Fish school, hover, rest and turn away from each other, plants sway, and light ripples across the sand. With sound on you hear the air stones, water lapping, flakes landing and fish snapping them up. Each room adds its own: a tall clock in the library, a fire and wind in the cabin, the city below the loft, the air vent in the waiting room.

| | |
|---|---|
| ![The entrance screen, half filled with water](docs/entrance.webp) | ![Two clownfish beside coral, with a fireplace glowing behind the tank](docs/clownfish.webp) |
| **Step inside**, with or without sound | **Double-click a fish** to follow it around the tank |

### Feed them

Press **Feed**, then click or drag over the tank. Flakes float, soften and sink. Fish that notice them dart over, open their mouths and eat. Click the glass without feeding and the fish nearby scatter.

![Tangs, clownfish and grammas crowding the surface to eat](docs/feeding.webp)

## What you can change

**Ten species in 28 varieties.** Choose how many of each, then their variety, size, hue, vividness and brightness, and how lively the whole tank is.

![Neon tetra, angelfish, discus, goldfish, corydoras, betta, clownfish, yellow tang, blue tang and royal gramma](docs/species.webp)

| | |
|---|---|
| ![The Fish panel](docs/panel-fish.webp) | ![The Tank panel](docs/panel-tank.webp) |
| **Fish:** numbers, varieties, colors, temperament | **Tank:** five shapes, size, six frames, seven cabinets, hanging lamp |
| ![The Scape panel](docs/panel-scape.webp) | ![The Room panel](docs/panel-room.webp) |
| **Scape:** five layouts, five substrates, planting, leaf and coral colors, endless rearranging | **Room:** four rooms, time of day, lamp brightness and color |

There is also **Water** (tint, depth of color, haze, ripple), **Light** (brightness, white balance or colored light, shafts, ripples on the sand), **Bubbles** (columns, flow, size, drifting specks) **Sound** (overall volume, plus water, bubbles, food and fish, and the room separately) and **Camera** (blur, exposure, grain, set views).

### Four rooms, five ready-made scenes

| | |
|---|---|
| ![A reef tank in a log cabin](docs/cabin.webp) | ![A stone garden with discus in a brick loft](docs/loft.webp) |
| **Snowed in** | **Above the bay** |
| ![Goldfish around a sunken ship in a waiting room](docs/waiting-room.webp) | ![A cylinder reef glowing in a dark library](docs/after-midnight.webp) |
| **Now serving 47** | **After midnight** |

The fifth, **Evening study**, is the one at the top. **Surprise me** makes up a new one. **Copy link to this tank** puts your whole aquarium into an address you can share, and your own tank is remembered for next time. **Reset** on the bottom bar puts every setting back to default, and can be undone.

<img src="docs/phone.webp" alt="The Fish panel on a phone-sized screen" width="260">

The controls rearrange themselves for small screens.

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
