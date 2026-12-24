# Feed the Fish

A realistic aquarium you can furnish, light and feed, in the browser. Built with three.js.

![The reef tank in the winter cabin](public/preview.jpg)

## Run it

```
npm install
npm run dev
```

`npm test` checks fish behavior and saved settings. `npm run build` writes a static site to `dist`.

## Using it

| Do this | To |
|---|---|
| Drag, scroll or pinch | Look around and move closer |
| Click the glass | Tap it and scatter the fish nearby |
| Double-click a fish | Follow it (Esc to stop) |
| Feed, or F | Drop flakes. With Feed on, click or drag over the tank to choose where |
| H, P, M | Hide the controls, take a photo, turn sound on or off |

Settings are kept in the browser. "Copy link to this tank" puts the whole aquarium in the address.

## How it works

- **Fish** (`tools/fishgen.py`, `tools/species.py`): ten species are generated from anatomical outlines, with scales, fin rays, gills and eyes, and rigged with a spine of eleven joints, jaw, gill covers and paired fins. `src/school.js` decides where they go, with no rendering in it. `src/fish.js` turns that into a wave down the spine, rowing pectorals and a snapping jaw.
- **Water** (`src/materials.js`, `src/pipeline.js`): every underwater vertex is moved to where Snell's law makes it appear, once for each glass face that you can see. That keeps edges sharp and gives the doubled view at a tank's corner. Caustics are refracted from the moving surface and also drive the light shafts.
- **Rooms** (`tools/build_rooms.py`): modeled and path traced in Blender. Daylight, lamps and tank glow are baked as separate layers, so all three can be changed live.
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
