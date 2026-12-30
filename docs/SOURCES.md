# Where the menus come from

What was tried in December 2026 and what it gave. Bite could go ahead if at
least 10 sources gave usable prices, and 8 of 12 public landmarks had 8 meals
from 4 restaurants within 1.5 km. **Both passed.**

## Landmarks

`node scrape/measure.ts` counts this, within 1.5 km, from the files the
app downloads.

<!-- measure -->
| Landmark | With a full menu | Their meals | Of them chains | Others with a dish known |
| --- | --- | --- | --- | --- |
| 臺北站（臺北市中正區） | 223 | 3,133 | 16 | 3,363 |
| 公館站（臺北市中正區） | 99 | 1,604 | 8 | 1,148 |
| 板橋站（新北市板橋區） | 184 | 3,275 | 18 | 2,822 |
| 桃園站（桃園市桃園區） | 74 | 1,372 | 12 | 1,416 |
| 新竹站（新竹市東區） | 119 | 1,985 | 12 | 1,813 |
| 市政府站（臺中市西屯區） | 162 | 2,333 | 15 | 1,884 |
| 臺中站（臺中市東區） | 70 | 987 | 8 | 1,903 |
| 彰化站（彰化縣彰化市） | 34 | 589 | 10 | 1,466 |
| 嘉義站（嘉義市） | 69 | 1,199 | 14 | 1,801 |
| 臺南站（臺南市東區） | 111 | 1,551 | 14 | 2,029 |
| 美麗島站（高雄市新興區） | 139 | 2,025 | 15 | 2,283 |
| 花蓮站（花蓮縣花蓮市） | 35 | 597 | 4 | 693 |

12 of 12 have enough; 12 without counting chains
<!-- /measure -->

## Google Maps: everywhere without a menu online

Ordering pages reach about 1 place to eat in 20. The rest are read from Google
Maps (`www.google.com`). `scrape/sweep.ts` searches Taiwan block by block with 24
food words, up to 200 places an answer, and cuts a crowded block in four. Then
`crawl.ts gmaps` reads each place found, and each on the map below. Google's `robots.txt` asks automated readers
to stay out of these pages; Bite reads them by its owner's decision, under its
own name (`BiteMenuBot`), and stops at the first refusal. Two routes refused on 30
December 2026 (403) and are not used: the full list of a place's reviews, and the
full list of its photos.

What a place serves is taken from, best first:

| From | Price | Shown as |
| --- | --- | --- |
| a photo of its menu, read by [RapidOCR](https://github.com/RapidAI/RapidOCR) | the dish's own | the month the photo was posted |
| a review that writes 牛肉炒飯 $80 | the dish's own | the month of the review |
| the dishes its reviews name most, or its photos are captioned with | none; what reviewers say a person spends | how many reviews |
| its sign (吳媽媽羊肉麵) | the same | that it is on the sign |
| the kind of kitchen (拉麵店) | the same | that it is only the kind |

Prices more than 24 months old are not used. Kept: the dish, the price, the month
and the counts. Never kept: a review's words, who wrote it, a photo, or a phone number.
Cafés, bars and cake shops are left out unless their guests name a meal. Chains'
branches and their hours come from here too, so a branch that closed is not offered.
A place on the map that Google no longer knows (about 1 in 4) has most likely closed
and is left out.

### Where no price is known

Most places have none anywhere Bite can read. `scrape/guess.ts` then works out a
range from real prices: the same dish at the 40 nearest shops that have one (or the
plain dish in its name, or for a place known only by its kind, dishes of that kind),
moved by what people say they spend there. A range whose top is over three times its
bottom is dropped. Where that gives nothing, what most people spend at the same kind
of shop near by is shown instead.

The app writes 估計 before both and says what they are from. They never count as a
price: 只看有真實價格的菜 leaves them out, and a borrowed spend never passes a budget.

| Of 229,474 places with something to eat | |
| --- | --- |
| a real price | 15.7% (from 9% in 屏東縣 to 22% in 臺北市) |
| an estimate for the dish | 59.2% |
| what visitors say one person spends | 14.8% |
| the same, borrowed from shops near by | 7.8% |
| nothing | 2.5% |

## Ordering platforms, shop by shop

Each shop's own prices, read from the same data its ordering page shows.

| Source | Shops listed | What it gives |
| --- | --- | --- |
| iCHEF 線上點餐 (`shop.ichefpos.com`) | 16,698 | menu, prices, address, hours, when each part of the menu is served, takeaway or delivery. No location: the address is placed on the map |
| iDing 愛點餐 (`iding.tw`) | 1,108 | mostly breakfast shops; menu, prices, location, hours. The page hides the menu outside opening hours. A shop with a morning and an evening menu is asked at each part of its day |
| 肚肚 (`store.dudooeat.com`) | 305 | menu, prices by size, location, hours. No public list: shops are found from the map's links |
| QuickClick 快一點 (`order.quickclick.cc`) | 20 | menu, prices, location. Found from the map's links |

About half of the shops listed have no meal menu (drinks, bakeries, goods),
have closed, or are abroad, and are left out.

**Delivery prices.** Uber Eats and foodpanda refuse automated reading. A few
shops list their own delivery-app price in a section of their page (外送平台區),
and only those are compared. For example, in December 2026 一品活蝦 新竹店 listed
胡椒蝦(大) at $698, and $880 for delivery apps.

## Chains, one national price

| Source | Chains |
| --- | --- |
| The chain's own site | 三商巧福, 路易莎咖啡, 壽司郎, 漢堡王 |
| 好食物 (third party: official prices with the day each was checked) | 八方雲集, 肯德基, 摩斯漢堡, 丹丹漢堡, 頂呱呱, 必勝客, 品田牧場, 涓豆腐, 瓦城泰國料理, 王品牛排, 西堤牛排, 陶板屋, 石二鍋, 聚北海道鍋物, 麥味登, 築間幸福鍋物, 夏慕尼 |

A third party is used only where the chain's own site has no prices or refuses,
and the app says so. 麥當勞, 達美樂 and 拿坡里 have fewer than three single meals
there and are left out.

## Refused, so left out

| Site | What it did |
| --- | --- |
| Uber Eats | sent the reader to a bot check |
| foodpanda, 麥當勞, 達美樂, 八方雲集 | 403 |
| 摩斯漢堡 | a proof-of-work challenge |
| iMenu | its menus come only through a server that wants the app's own key, and its page tells automated readers to stay out. About 45 shops |

## No use

- **No prices on the site:** 拉亞, 麥味登, 美芝城, Q Burger, 頂呱呱, 悟饕, 吉野家, 爭鮮, CoCo壱番屋.
- **Did not answer:** すき家, 0800224466.com (拿坡里), fmsc.com.tw, Ocard ordering.
- **Mostly drinks:** nidin.
- **Not needed:** onelife.tw, another third-party price list.

## The map

Overture Maps, read once a month from its public bucket: restaurants, chain
branches, 10.2 million house numbers, stations and districts. It was used in place
of a plain OpenStreetMap extract because it holds far more of Taiwan's
restaurants. It has no house numbers for 宜蘭縣, 南投縣 and 嘉義市; shops there are
placed by a map entry with the same door or name, or by at least three businesses
beside them on the same street. Tried on 8,222 shops whose door is known, that last way
is within 27 m for half of them, within 119 m for 90%, and over 500 m off for 1%.

## Checks

Done on 30 December 2026.

- **Estimates.** `node scrape/guess.ts` hides real prices and guesses them: the range
  held 80% of 2,617 hidden prices, with its middle 17% off or less for half of them.
  From the kind of food alone, 76% of 623. A borrowed spend was the same range for 74%.

- **Coverage.** `node tools/coverage.ts 600`: Google Maps, searched at 600 random
  spots, showed 10,443 places to eat; Bite had 98.6% of them (4.4% with a full
  menu, 92.3% with a dish or a kind of food, 2.0% by name only). Every county was
  at 94% or more. The spots are drawn near places on the open map, so an area with
  none on it is not tested. Since then, about 16,000 places across the water in
  廈門, 泉州 and 福州 were taken out; 127 of the 10,443 were counted under 金門縣.
- **Dishes on menus.** `node tools/audit.cjs 100`, twice: 195 of 199 random dishes were on
  their live page at that price. The other four were hidden there: behind a tab,
  inside a choice of meat, or by a shop whose online menu was off that day.
- **Photographed menus.** Ten menus compared by eye: 107 of 107 prices right, 3 names
  with a misread character, 1 with a badge stuck to it (since fixed).
- **Boards written downwards.** The price under each dish: of 2,029 with an estimate to
  hold them against, 80% were inside it, as were 81% of the prices read beside a dish.
- **Prices in reviews.** 70 read by eye: about 67 were a dish at its price. The rest
  were phrases; the commonest are now filtered.
- **The app.** `node tools/flow.cjs`: ten dishes in a row at 12 landmarks, no request
  after the first load, and the exact spot in no request and nowhere in storage.

## Turning one off

Add its id to `OFF` in `scrape/sources/index.ts`: a platform (`iding`), a chain
(`kfc`), or one restaurant (`ichef:` and the id in its page's address). It
leaves the app at the next build.
