# Somewhere (某處)

**Turn any part of Taiwan into a miniature 3D model.**

Circle a street, a mountain or your old neighborhood on the map. Your browser builds the terrain, buildings, trees, roads and water into a model you can turn around, light and photograph.
It is free, and you don't need to sign up.

### [▶ Pick a place](https://somewhere.itsmigu.com/)

The interface is in Chinese. It works best on a computer.

**English** · [繁體中文](README.zh-TW.md) · [Full guide](docs/GUIDE.md) (in Chinese) · [Report a problem](https://github.com/ianlkl11234s/taiwan-diorama/issues)

[![A miniature model of the hill town of Jiufen](docs/images/jiufen.jpg)](https://somewhere.itsmigu.com/web/viewer.html?pack=jiufen&style=clay)

## Try one that is ready

| [Xinyi, Taipei](https://somewhere.itsmigu.com/web/viewer.html?pack=xiangshan-xinyi&style=moss) | [Tamsui River mouth](https://somewhere.itsmigu.com/web/viewer.html?pack=tamsui-estuary&style=blueprint) | [Jiufen](https://somewhere.itsmigu.com/web/viewer.html?pack=jiufen&style=clay) | [Sun Moon Lake](https://somewhere.itsmigu.com/web/viewer.html?pack=sun-moon-lake&style=jade) |
|---|---|---|---|
| ![Model of Xinyi District](data/packs/xiangshan-xinyi/thumb.png) | ![Model of the Tamsui River mouth](data/packs/tamsui-estuary/thumb.png) | ![Model of Jiufen](data/packs/jiufen/thumb.png) | ![Model of Sun Moon Lake](data/packs/sun-moon-lake/thumb.png) |

## Make your own

1. **Find a place.** Search by name, enter coordinates, or let the site pick one for you.
2. **Draw the area.** Use a square, a circle or your own outline, from 0.8 to 3 km across.
3. **Choose a look.** Set the style, time of day, weather and camera.
4. **Save it.** Keep it in your browser, copy a share link, or export a file.

| Export | Use it for |
|---|---|
| PNG | Posters and sharing |
| STL | 3D printing. Check thin walls and gaps before you print |
| GLB | Editing in Blender and similar tools |

You can model Taiwan's main island, Penghu, Kinmen, Matsu, Xiaoliuqiu, Green Island and Orchid Island.

## Before you use it

- **This is a model, not a survey.** Many building heights are estimates. Select a building to see where its height came from.
- **Moving things are for show.** Trains, planes, cars and people don't follow real schedules or counts.
- **Weather is for show too.** Snow and festive lights are imagined.
- **Something missing may still exist.** The map data has gaps.
- **Non-commercial use only.** Some building heights come from a source that does not allow commercial use, so models from this site can't be used commercially.

Don't use it for navigation, hiking, engineering or measurement.

## Where the data comes from

| Data | Main sources |
|---|---|
| Terrain and seabed | Ministry of the Interior 20 m terrain model, GEBCO |
| Buildings | Overture Maps, Taichung City, GlobalBuildingAtlas (CC BY-NC 4.0) |
| Roads, water, rail, places | OpenStreetMap, Taiwan government open data |
| Trees and land cover | Meta and WRI canopy height, Forestry and Nature Conservation Agency, ESA WorldCover |

For the full list and each license, see [data sources](data/SOURCE.md) (in Chinese).

## How it works

- **There is no server that builds models.** A background thread in your browser does the work. It reads only the parts of the map files that fall inside your area, so nothing has to be prepared for each place. See [`worker.js`](web/gen/worker.js) and [`sources.js`](web/gen/sources.js).
- **Suspicious heights are checked against the neighbors.** Some sources place a tall tower in the middle of a fish farm. If a low-confidence building is far taller than those within 200 meters, and fields or ponds surround it, the site offers a lower, simulated height. The original value is kept. See [`height-review.js`](web/gen/height-review.js).
- **Soft shadows are worked out ahead of time.** Another background thread looks in eight directions from each point to see how much sky is blocked, so the page doesn't freeze while you drag a slider. See [`ao-worker.js`](web/ao-worker.js).
- **3D prints are closed solids.** The export adds side walls and a base, turns the model upright and scales it to 150 mm wide. See [`exporter.js`](web/exporter.js).

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.12 or later. The map data loads from our public storage.

```bash
git clone --depth 1 https://github.com/ianlkl11234s/taiwan-diorama.git
cd taiwan-diorama
npm ci
npm run dev
```

Then open <http://localhost:4385/web/>. For every feature, the folder structure and deployment, see the [full guide](docs/GUIDE.md) (in Chinese).

## License

The code uses the [MIT License](LICENSE). **The MIT License does not cover the map data or the models made from it.** See the limits above.

---

A personal project by Migu. Say hello on [Threads](https://www.threads.com/@ianlkl1314).
