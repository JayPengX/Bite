// node scrape/measure.ts: how much Bite has at twelve public landmarks, from
// the files the app itself downloads. Enough is 8 meals from 4 restaurants
// within 1.5 km, chains counted apart.
import { existsSync, readFileSync } from 'node:fs';
import { unpack } from '../src/data.ts';
import { gather } from '../src/core/filter.ts';
import { tilesAround } from '../src/core/geo.ts';
import { taiwan } from '../src/core/hours.ts';
import type { ChainMenu, Spot } from '../src/core/types.ts';

const json = (f: string) => (existsSync(`public/data/${f}`) ? JSON.parse(readFileSync(`public/data/${f}`, 'utf8')) : { shops: [] });
const chains = new Map<string, ChainMenu>(json('chains.json').map((c: ChainMenu) => [c.id, c]));
const spots: Spot[] = json('spots.json');
const MARKS = [['臺北站', '臺北'], ['公館站', '臺北'], ['板橋站', '新北'], ['桃園站', '桃園'], ['新竹站', '新竹市'], ['市政府站', '臺中'], ['臺中站', '臺中'], ['彰化站', '彰化'], ['嘉義站', '嘉義'], ['臺南站', '臺南'], ['美麗島站', '高雄'], ['花蓮站', '花蓮']];
let good = 0, alone = 0;
console.log('| Landmark | With a full menu | Their meals | Of them chains | Others with a dish known |\n| --- | --- | --- | --- | --- |');
for (const [n, a] of MARKS) {
  const s = spots.find(x => x.n === n && x.a.startsWith(a))!;
  const tiles = tilesAround(s.at, 1500).map(t => json(`t/${t}.json`));
  const count = (l: typeof tiles[0]['shops']) => gather(l, chains, new Map(), s.at, 1500, taiwan()).offers;
  const offers = count(tiles.flatMap(t => t.shops)), more = new Set(count(tiles.flatMap(t => (t.p ? unpack(t) : []))).map((o: typeof offers[0]) => o.shop.id)).size;
  const shops = (l: typeof offers) => new Set(l.map(o => o.shop.id)).size;
  const own = offers.filter(o => !o.chain);
  if (offers.length >= 8 && shops(offers) >= 4) good++;
  if (own.length >= 8 && shops(own) >= 4) alone++;
  console.log(`| ${n}（${s.a}） | ${shops(offers)} | ${offers.length.toLocaleString('en-US')} | ${shops(offers) - shops(own)} | ${more.toLocaleString('en-US')} |`);
}
console.log(`\n${good} of ${MARKS.length} have enough; ${alone} without counting chains`);
