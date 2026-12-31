<p align="center">
  <img src="public/icon-192.png" width="96" height="96" alt="">
</p>

<h1 align="center">Bite 今天吃什麼</h1>

<p align="center">
  <b>One place to eat, near you, open now.</b><br>
  <a href="https://jaypengx.com/bite/"><b>jaypengx.com/bite</b></a>
</p>

<p align="center">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-no_framework-3178C6?logo=typescript&logoColor=fff"> <img alt="Vite" src="https://img.shields.io/badge/Vite-build-646CFF?logo=vite&logoColor=fff"> <img alt="Cloudflare" src="https://img.shields.io/badge/Cloudflare-static-F38020?logo=cloudflare&logoColor=fff"> <img alt="Tests" src="https://img.shields.io/badge/Tests-node_--test-339933?logo=nodedotjs&logoColor=fff"> <a href="https://github.com/JayPengX/Bite/actions/workflows/check.yml"><img alt="check" src="https://github.com/JayPengX/Bite/actions/workflows/check.yml/badge.svg"></a>
</p>

When you don't know what to eat, Bite picks one place near you in Taiwan that is open now. Not that one? Say why, and the next pick changes to fit. More than 160,000 shops, no account, no ads.

<p align="center">
  <img src="docs/screenshots/bite-1.webp" width="30%" alt="The start: use my location, or search a station, school, mall or address">
  <img src="docs/screenshots/bite-2.webp" width="30%" alt="One pick: how far, what people spend, its hours, and the reasons to turn it down">
  <img src="docs/screenshots/bite-3.webp" width="30%" alt="Choosing together: each person crosses out what they don't want">
</p>

## Features

- **One answer, not a list, and nothing to choose first:** Bite goes by the hour, how near a place is, what you ate lately and what you tend to say yes to, and each turn differs from the ones before.
- **Turn it down with a reason:** 太遠, 太貴, 不想吃這種, 最近吃過. You find out what you want by saying what you don't.
- **Close, but not this one?** 想吃同一種 looks for the same food elsewhere.
- **沒開？** At a shut door, one tap gives the nearest open place, from that door.
- **一起選:** pass the phone round. Each person crosses out what they don't want, and Bite picks from what is left.
- **It learns:** kinds you say yes to come up a little more. Only on your phone.
- **A real photo** of the shop on its card, by itself.
- **Delivery, straight there:** only the apps a shop is on are shown, and each opens at that shop's own page. When several there share its name, it is a search.
- **Start from anywhere:** a station, a school, a mall or an address, found as [Orbit Transit](https://github.com/JayPengX/Orbit-Transit) finds it. The last five are there again next time.
- **Easy to go back:** 上一家, a swipe to the right or the phone's own back brings back the shop before, and takes back what turning it down had noted.
- **Your spot stays on your phone:** the phone asks only for squares about 5 km across.

It doesn't know menus or dish prices: 看菜單 opens the shop on Google Maps, where they are. Someone who already knows what they want is better off there too.

## Tech stack

| Layer | What |
| --- | --- |
| App | TypeScript, HTML and CSS built with Vite; no framework, no runtime dependencies |
| Data | Shop facts from Google Maps, packed into one small file per 5 km square; stations and districts from Overture Maps |
| Search | On the phone for stations, districts and night markets; Orbit-Core's `/bite/search` for the rest (Google Places) |
| Photos | [Orbit-Core](https://github.com/JayPengX/Orbit-Core)'s `/bite/photo` (Cloudflare Workers, Google Places) |
| Hosting | Cloudflare (static files), at jaypengx.com |
| Tests | `node --test` with no network, and `tools/flow.cjs`, which walks the whole app in a browser |

## How it works

```
Google Maps ── scrape/refresh.ts, once a week ─► data/places.ndjson.gz
                                                     ▼
                                   scrape/tiles.ts, a file per 5 km square
                                                     ▼
phone: the squares near you ─► src/core/round.ts ─► one shop ─► why not? ─► the next
```

- **Only shops that are surely there:** with opening hours, ten reviews or more, and not marked closed. One that Google doesn't show two weeks running goes.
- **No menu of kinds to ask from:** food doesn't sort into a few boxes, and a shop's kind is read from its name and reviews, which is sometimes wrong. A kind only makes a pick more or less likely, unless you rule it out.
- **Variety by food, not only by kind:** 牛肉麵 at a noodle shop and at a Taiwanese kitchen count as the same. Fifty noodle shops don't get fifty chances to four curry houses' four.
- **A drawing never stands for a shop:** the drawn dishes are kinds of food, on the start table and in 一起選. A shop's card shows only its own facts: what its reviews keep naming, its stars, its hours, what people spend.
- **The exact spot never leaves memory:** not in a request, an address, storage or a log. A shop just chosen is kept on the phone for three hours, for 沒開.
- **A search tells Google the words typed,** through Orbit's server, and never where you are. It has 1,500 a month, a share of Google's free amounts; past that, or offline, the phone's own list still answers. The places looked up are kept on the phone and cleared with 全部清掉.
- **A photo only of a shop you stop at,** and only when it is surely that shop's: one flicked past costs none. Google gives 1,000 a month free, so the server stops at 900; it is told the shop, never where you are, and keeps nothing.
- **A delivery page only when it is surely that shop's:** both publish a list of their shops' pages for robots, with names and no places. Brand and branch must agree, and only one page and one shop may fit; the words for food and shop, which each list writes its own way, don't count. A name several share is a search. Closed accounts are skipped. No other page of theirs is read.
- **From Google, only facts are kept:** never a review's words, a reviewer, a photo or a phone number. The reader says who it is and stops when refused.

## Project structure

```
data/
├── places.ndjson.gz     every shop: name, place, hours, stars, spend per person, what it sells, delivery pages
│                        (after the first weekly look, the newest is the `shops` release)
└── spots.json           stations, districts and night markets to start from
scrape/
├── refresh.ts           asks Google Maps about every shop again
├── google.ts, place.ts  what is read from an answer; which shops count and what each sells
├── orders.ts            finds the delivery pages
└── tiles.ts             the files the app downloads, by area
src/
├── core/round.ts        what fits, and which one is next
├── photo.ts, store.ts   a shop's photo; what the phone remembers
├── main.ts, ui/         the screens
└── ui/dishes.ts         the round table and a drawn dish for each kind of food
tests/, tools/flow.cjs   the tests, and the walk through the app
```

## Getting started

Requirements: Node.js 22.18 or newer.

```bash
git clone https://github.com/JayPengX/Bite.git
cd Bite
npm ci
node scrape/tiles.ts    # data/ → public/data/, what the app downloads
npm run dev
```

```bash
npm test                # no network
npm run check           # types
npm run build
npm run preview         # serve the build, then in another terminal:
node tools/flow.cjs     # the whole app in a browser (needs Playwright)
```

## Deploying

Orbit-Core's `bite-site.yml` tests, builds and publishes `main` at jaypengx.com/bite every Tuesday, and by hand.

The shops are looked at again early that same morning (`.github/workflows/refresh.yml`) and kept as the `shops` release. The repository variable `REFRESH` set to `off` stops that.

## You run a restaurant?

Something wrong, or don't want to be here? Write to [hello@jaypengx.com](mailto:hello@jaypengx.com) with the shop and branch, and it will be fixed or removed.

## Credits

The Uber Eats and foodpanda marks, their owners', from [Simple Icons](https://simpleicons.org/). Shops from Google Maps. Stations and districts from [Overture Maps Foundation](https://overturemaps.org/), with [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL).
