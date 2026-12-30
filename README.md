# Bite

今天吃什麼？ When you don't know, Bite picks one place near you in Taiwan that is
open now. Not that one? Say why, and the next pick changes to fit.

- **One answer, not a list.** 隨便, 飯, 麵, or 早餐・早午餐 in the morning.
- **Turn it down with a reason.** 太遠, 太貴, 不想吃這種, 最近吃過. You find out
  what you want by saying what you don't.
- **沒開？** At a shut door, one tap gives the nearest open place, from that door.
- **一起選.** Pass the phone round: each person crosses out what they don't want,
  and Bite picks from what is left.
- **It learns.** Kinds you say yes to come up a little more. Only on your phone.
- **Your spot stays on your phone.** No account, no ads.
- **看照片.** One tap, one real photo of that shop.

It doesn't know menus or dish prices: 看菜單 opens the shop on Google Maps, where
they are. Someone who already knows what they want is better off there too.

## Run it

Node 22.18 or newer.

```sh
npm ci
node scrape/tiles.ts    # data/ → public/data/, what the app downloads
npm run dev
```

`npm test` (no network), `npm run check` (types), `npm run build`. With a build
being served (`npm run preview`), `node tools/flow.cjs` walks the whole app in a browser.

## How it fits together

| Where | What |
| --- | --- |
| `data/places.ndjson.gz` | every shop: name, place, hours, stars, spend per person, what it sells |
| `data/spots.json` | stations, districts and night markets to start from |
| `scrape/refresh.ts` | asks Google Maps about every shop again |
| `scrape/google.ts` | what is read from an answer, and nothing more |
| `scrape/place.ts` | which shops count, what each sells and mainly is |
| `scrape/tiles.ts` | the files the app downloads, by area |
| `src/core/round.ts` | what fits, and which one is next |
| `src/photo.ts` | a shop's photo, asked of Orbit-Core's `/bite/photo` |
| `src/store.ts` | what the phone remembers |
| `src/main.ts`, `src/ui/` | the screens |
| `src/ui/dishes.ts` | the round table and a drawn dish for each kind of food |

## Rules

- **Only shops that are surely there:** with opening hours, ten reviews or more,
  and not marked closed. One that Google doesn't show two weeks running goes.
- **A drawing never stands for a shop.** The drawn dishes are kinds of food: on the
  start table and in 一起選. A shop's card shows only its own facts: what its
  reviews keep naming, its stars, its hours, what people spend.
- **Say only what is known.** The three types were checked against 6,000 shops
  whose menus are known: about nine in ten picks sell what was asked for, and
  most shops that sell it are found. Hotpot, Western, Japanese and single dishes
  did far worse, so nobody can ask for them, only rule them out.
- **The exact spot never leaves memory:** not in a request, an address, storage or a
  log. The phone asks for squares of about 5 km. A shop just chosen is kept on
  the phone for three hours, for 沒開.
- **A photo only on a tap,** and only when it is surely that shop's. Google gives 1,000
  a month free, so Orbit-Core's server stops at 900; it is told the shop, never where
  you are, and keeps nothing.
- **From Google, only facts are kept:** never a review's words, a reviewer, a photo or a
  phone number. The reader says who it is and stops when refused.

## Every week

`.github/workflows/refresh.yml` runs early every Tuesday in Taiwan and keeps the
result as the `shops` release; Orbit-Core's `bite-site.yml` then publishes it at
jaypengx.com/bite. The repository variable `REFRESH` set to `off` stops it.

## You run a restaurant?

Something wrong, or don't want to be here?
[Open an issue](https://github.com/JayPengX/Bite/issues/new) with the shop and
branch, and it will be fixed or removed.

## Credits

Shops from Google Maps. Stations and districts from
[Overture Maps Foundation](https://overturemaps.org/), with
[© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL).
