// node scrape/tiles.ts: data/menus.ndjson.gz + the map → public/data/
//   index.json   what there is, how fresh, which sources
//   spots.json   places to start from (searched on the phone)
//   chains.json  the chains' nationwide menus, once
//   t/…json      restaurants with menus, an area about 5 km across
//   n/…json      the other restaurants there, asked for only when no dish fits
import { OFF } from './sources/index.ts';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { chainDish, type Chain } from './chains.ts';
import { readMenus } from './build.ts';
import { neat } from './dish.ts';
import { known as pricesOf, Prices, Spends } from './guess.ts';
import { readPlaces, type Place } from './said.ts';
import { sameName } from './sources/gmaps.ts';
import { SOURCES } from './sources/index.ts';
import { inTaiwan } from '../src/core/geo.ts';
import { tagsOf } from '../src/core/tags.ts';
import { tileOf, type ChainMenu, type Shop, type Spot } from '../src/core/types.ts';

const OUT = 'public/data';
const json = (f: string) => JSON.parse(readFileSync(f, 'utf8'));
const key = (s: string) => s.normalize('NFKC').replace(/台/g, '臺').toLowerCase().replace(/[(（[【].*?[)）\]】]/g, '').replace(/[^\p{L}\p{N}]/gu, '');
const metres = (a: [number, number], b: [number, number]) =>
  Math.hypot((a[0] - b[0]) * 110_600, (a[1] - b[1]) * 111_300 * Math.cos((a[0] * Math.PI) / 180));

const today = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
const shops: Shop[] = readMenus().filter(s => inTaiwan(s.at)).map(({ held, ...s }) => ({ ...s, menu: s.menu!.map(d => ({ ...d, n: neat(d.n) })) }));

// Two platforms, one restaurant: the newer reading, then the longer menu.
const cell = (at: [number, number]) => `${Math.round(at[0] * 400)}_${Math.round(at[1] * 400)}`;
const around = (at: [number, number]) => [-1, 0, 1].flatMap(i => [-1, 0, 1].map(j => `${Math.round(at[0] * 400) + i}_${Math.round(at[1] * 400) + j}`));
const grid = new Map<string, Shop[]>();
const close = (at: [number, number], r: number) => around(at).flatMap(c => grid.get(c) ?? []).filter(s => metres(s.at, at) <= r);
const kept: Shop[] = [];
let twice = 0;
for (const s of shops.sort((a, b) => (a.on === b.on ? b.menu!.length - a.menu!.length : a.on < b.on ? 1 : -1))) {
  const k = key(s.n);
  if (close(s.at, 150).some(o => { const q = key(o.n); return q === k || (Math.min(q.length, k.length) >= 4 && (q.startsWith(k) || k.startsWith(q))); })) { twice++; continue; }
  grid.set(cell(s.at), [...(grid.get(cell(s.at)) ?? []), s]);
  kept.push(s);
}

// Google knows which branches are still there and when they open; the open map
// alone lists a good many that closed. Without a full read, the map will do.
const seen = readPlaces(), whole = seen.length > 100_000, branchOf = new Set<string>();
const chains: ChainMenu[] = [];
const branches: Record<string, [string, number, number][]> = existsSync('.cache/branches.json') ? json('.cache/branches.json') : {};
for (const c of (existsSync('data/chains.json') ? json('data/chains.json') : []) as Chain[]) {
  const said = new Set<string>();
  const menu = c.menu.flatMap(l => {
    const d = chainDish(c.id, l);
    if (d.kind !== 'main' || said.has(d.name)) return [];
    said.add(d.name);
    return [{ n: d.name, p: l.price, s: d.style ?? 'set', t: tagsOf(d.name, l.area), on: l.at, ...(l.from ? { f: 1 as const } : {}), ...(l.url ? { u: l.url } : {}) }];
  });
  if (menu.length < 3 || OFF.has(c.id)) continue;
  chains.push({ id: c.id, name: c.name, kind: c.kind, via: c.via, url: c.url, menu });
  const rule = new RegExp(c.match);
  const mapped = whole ? seen.filter(p => rule.test(key(p.n))).map(p => ({ n: p.n, at: p.at, h: p.h, c: p.c })) : (branches[c.id] ?? []).map(([n, a, b]) => ({ n, at: [a, b] as [number, number], h: undefined, c: '' }));
  for (const { n, at: [lat, lng], h, c: cid } of mapped) {
    branchOf.add(cid);
    // A branch with its own ordering page is read from there.
    if (close([lat, lng], 200).some(s => rule.test(key(s.n)))) continue;
    kept.push({ id: `chain:${c.id}:${lat},${lng}`, n: n.includes(c.name) || /\p{Script=Han}{2}/u.test(n) ? n.replace(/^(?:スシロー|Louisa Coffee|Louisa|Pizza Hut|KFC|MOS Burger)\s*(?=\p{Script=Han}{3})/iu, '') : c.name, at: [lat, lng], on: today, src: 'chain', chain: c.id, ...(h ? { h } : {}) });
  }
}

// The places with no menu, except those already here under some spelling.
const mine = new Map<string, Shop[]>();
for (const s of kept) mine.set(cell(s.at), [...(mine.get(cell(s.at)) ?? []), s]);
// What an ordering page leaves out, Google's entry for the same door says.
for (const p of seen) if (p.h) for (const s of around(p.at).flatMap(c => mine.get(c) ?? [])) if (!s.h?.length && metres(s.at, p.at) <= 150 && sameName(s.n, p.n)) s.h = p.h;
const places = seen.filter(p => !branchOf.has(p.c) && !around(p.at).flatMap(c => mine.get(c) ?? []).some(s => metres(s.at, p.at) <= 150 && (sameName(s.n, p.n) || (s.chain && metres(s.at, p.at) < 60 && key(p.n).includes(key(chains.find(c => c.id === s.chain)!.name))))));
const served = places.filter(p => p.d.length);
const prices = new Prices(pricesOf(seen)), spends = new Spends(seen);
let guessed = 0;

rmSync(OUT, { recursive: true, force: true });
for (const d of ['t', 'n']) mkdirSync(`${OUT}/${d}`, { recursive: true });
const tiles = new Map<string, Shop[]>();
for (const s of kept) tiles.set(tileOf(s.at), [...(tiles.get(tileOf(s.at)) ?? []), s]);
const packed = new Map<string, Place[]>();
for (const p of served) packed.set(tileOf(p.at), [...(packed.get(tileOf(p.at)) ?? []), p]);
function pack(list: Place[]) {
  const table = <T>() => { const at = new Map<string, number>(), all: T[] = []; return { all, of: (x: T) => { const k = JSON.stringify(x); if (!at.has(k)) at.set(k, all.push(x) - 1); return at.get(k)!; } }; };
  const d = table<[string, Place['d'][0]['s'], number]>(), h = table<NonNullable<Place['h']>>(), on = table<string>(), g = table<[number, number]>();
  const spendOf = (x: Place): [number, number, 1] | 0 => { const y = spends.spend(x); return y ? [...y, 1] : 0; };
  const guess = (x: Place, d: Place['d'][0]) => { const y = prices.guess(d.n, x.c, x.at, x.r, d.v === -1 ? d.s : undefined); return y ? -2 - g.of([y.lo, y.hi]) : -1; };
  const p = list.map(x => [x.n, x.at[0], x.at[1], x.c, on.of(x.on), x.h ? h.of(x.h) : -1, x.r ?? spendOf(x), ...x.d.flatMap(y => [d.of([neat(y.n), y.s, tagsOf(y.n)]), y.v, y.p ? (y.f ? -y.p : y.p) : 0, y.p ? (y.on ? on.of(y.on) : -1) : guess(x, y)])]);
  for (const x of p) if (x.slice(7).some((v, i, a) => i % 4 === 3 && (v as number) < -1 && a[i - 1] === 0) && !x.slice(7).some((v, i) => i % 4 === 2 && v !== 0)) guessed++;
  return { d: d.all, h: h.all, on: on.all, g: g.all, p };
}
let big = 0;
for (const k of new Set([...tiles.keys(), ...packed.keys()])) {
  const list = tiles.get(k) ?? [];
  const body = JSON.stringify({ shops: list, ...(packed.has(k) ? pack(packed.get(k)!) : {}) });
  big = Math.max(big, body.length);
  writeFileSync(`${OUT}/t/${k}.json`, body);
}

const known = new Map<string, Shop[]>();
for (const s of kept) known.set(cell(s.at), [...(known.get(cell(s.at)) ?? []), s]);
const near = new Map<string, [string, number, number][]>();
// Once Google has been read all through, a place it doesn't know has most likely closed.
const others = places.length > 60_000 ? places.filter(p => !p.d.length).map(p => [p.n, ...p.at] as [string, number, number]) : (json('.cache/food.json') as [string, number, number][]);
for (const f of others) {
  const at: [number, number] = [f[1], f[2]], k = key(f[0]);
  if (around(at).flatMap(c => known.get(c) ?? []).some(s => metres(s.at, at) < 200 && key(s.n).slice(0, 4) === k.slice(0, 4))) continue;
  near.set(tileOf(at), [...(near.get(tileOf(at)) ?? []), f]);
}
for (const [k, list] of near) writeFileSync(`${OUT}/n/${k}.json`, JSON.stringify(list));

const spots: Spot[] = (json('.cache/spots.json') as [string, string, number, number, string][]).map(([n, a, lat, lng, k]) => ({ n, a, at: [lat, lng] as [number, number], k })).filter(s => inTaiwan(s.at));
writeFileSync(`${OUT}/spots.json`, JSON.stringify(spots));
writeFileSync(`${OUT}/chains.json`, JSON.stringify(chains));
const dishes = kept.reduce((n, s) => n + (s.menu?.length ?? 0), 0);
writeFileSync(`${OUT}/index.json`, JSON.stringify({
  built: today,
  map: readFileSync('.cache/overture.txt', 'utf8').trim(),
  shops: kept.length + served.length,
  priced: kept.length,
  dishes,
  sources: SOURCES.map(s => ({ id: s.id, name: s.name, site: `https://${s.hosts[0]}`, shops: s.id === 'gmaps' ? served.length : kept.filter(k => k.src === s.id).length })),
  tiles: [...new Set([...tiles.keys(), ...packed.keys()])].sort(),
  near: [...near.keys()].sort()
}));
console.log(`${served.length} places from Google (${places.length - served.length} with no dish), ${kept.length} restaurants (${twice} listed twice), ${dishes} dishes, ${chains.length} chains, ${guessed} places with only a guessed price, ${tiles.size} areas, largest ${(big / 1024).toFixed(0)} KB; ${near.size} areas of others`);
