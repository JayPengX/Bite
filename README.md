# Bite

今天吃什麼？ Bite answers with one real dish from a restaurant near you in
Taiwan: its name, its price, where it is, and where the price came from.
Don't like it? 換一道.

- **Real dishes.** From restaurants' own ordering pages, chains' own sites, and,
  for places with no menu online, what Google Maps shows: photographed menus and
  the dishes and prices its reviews name. Each says where it came from and when.
  Where nobody has given a price, Bite shows an estimate from the same dish near by,
  always marked 估計.
- **Your spot stays on your phone.** There is no server. The phone downloads
  the menu files for the 5 km squares around you and does the rest itself.
- **No account**, no ads, nothing to set up. It installs as an app and keeps
  your filters on the phone.
- **Two prices when both are known.** Where a shop lists its own delivery-app
  price beside its shop price, Bite shows the difference.

## Run it

Node 22 or newer, and Python 3.11 or newer for the maps.

```sh
npm ci
pip install -r scrape/requirements.txt
python scrape/overture.py && python scrape/places.py   # the map (~200 MB, once a month)
node scrape/tiles.ts                                   # data/ → public/data/
npm run dev
```

`npm test` (no network), `npm run check` (types), `npm run build`.

With a build being served (`npm run build && npm run preview`):
`node tools/flow.cjs` walks the app at twelve landmarks and watches every
request; `node tools/audit.cjs 100` opens the real page behind 100 random dishes;
`node tools/coverage.ts` searches Google at random spots and counts, county by county,
how much of it Bite has (it needs the crawl's `.cache/`).

## How it fits together

| Where | What |
| --- | --- |
| `scrape/crawl.ts <source>` | reads every shop of one source into `.cache/` |
| `scrape/sources/` | one small reader per platform, each with an off switch in `index.ts` |
| `scrape/sweep.ts` | every place to eat on Google Maps, block by block, for `crawl.ts gmaps` to read |
| `scrape/chains.ts` | the chains' prices → `data/chains.json` |
| `scrape/overture.py`, `places.py`, `links.py` | the open map: places to start from, chains' branches, other restaurants |
| `scrape/geocode.py` | a shop's address → a point |
| `scrape/dish.ts` | what a menu line is: a meal, a side, a drink, goods |
| `scrape/photos.py`, `board.ts` | the words on photographed menus, and which price goes with which dish |
| `scrape/said.ts` | places without a menu → `data/places.ndjson.gz` |
| `scrape/build.ts` | menus → `data/menus.ndjson.gz`, over the last good copy; snack prices → `data/snacks.ndjson.gz` |
| `scrape/guess.ts` | a price range where none is known; run alone, it tests itself on real prices |
| `scrape/tiles.ts` | the files the app downloads → `public/data/` (not in git) |
| `src/core/` | filtering, picking, comparing, hours, search; no screen, no network |
| `src/main.ts`, `src/ui/` | the screens |

[`docs/SOURCES.md`](docs/SOURCES.md) lists every source tried and what it gave.
[`docs/BRIEF.md`](docs/BRIEF.md) holds what Bite is for and its rules.

## The weekly round

`.github/workflows/menus.yml` reads everything again and keeps the result as
the `menus` release. It runs every Tuesday morning, or by hand; the
repository variable `MENUS` set to `off` stops it. A menu that shrinks by half or jumps in
price is held until the next round says the same.

`.github/workflows/deploy.yml` publishes to Cloudflare Pages, by hand only.

## You run a restaurant?

Wrong price, or don't want to be here?
[Open an issue](https://github.com/JayPengX/Bite/issues/new) with the shop and
branch, and it will be fixed or removed.

## Credits

Places, house numbers and districts: [Overture Maps Foundation](https://overturemaps.org/)
(CDLA Permissive 2.0 and others). Stations and districts include
[© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL).
Names and prices belong to the restaurants that publish them.
