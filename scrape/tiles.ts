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
import { SOURCES } from './sources/index.ts';
import { tagsOf } from '../src/core/tags.ts';
import { tileOf, type ChainMenu, type Shop, type Spot } from '../src/core/types.ts';

const OUT = 'public/data';
const json = (f: string) => JSON.parse(readFileSync(f, 'utf8'));
const key = (s: string) => s.normalize('NFKC').replace(/台/g, '臺').toLowerCase().replace(/[(（[【].*?[)）\]】]/g, '').replace(/[^\p{L}\p{N}]/gu, '');
const metres = (a: [number, number], b: [number, number]) =>
  Math.hypot((a[0] - b[0]) * 110_600, (a[1] - b[1]) * 111_300 * Math.cos((a[0] * Math.PI) / 180));

const today = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
const shops: Shop[] = readMenus().map(({ held, ...s }) => s);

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

const chains: ChainMenu[] = [];
const branches: Record<string, [string, number, number][]> = existsSync('.cache/branches.json') ? json('.cache/branches.json') : {};
for (const c of (existsSync('data/chains.json') ? json('data/chains.json') : []) as Chain[]) {
  const seen = new Set<string>();
  const menu = c.menu.flatMap(l => {
    const d = chainDish(c.id, l);
    if (d.kind !== 'main' || seen.has(d.name)) return [];
    seen.add(d.name);
    return [{ n: d.name, p: l.price, s: d.style ?? 'set', t: tagsOf(d.name, l.area), on: l.at, ...(l.from ? { f: 1 as const } : {}), ...(l.url ? { u: l.url } : {}) }];
  });
  if (menu.length < 3 || OFF.has(c.id)) continue;
  chains.push({ id: c.id, name: c.name, kind: c.kind, via: c.via, url: c.url, menu });
  const rule = new RegExp(c.match);
  for (const [n, lat, lng] of branches[c.id] ?? []) {
    // A branch with its own ordering page is read from there.
    if (close([lat, lng], 200).some(s => rule.test(key(s.n)))) continue;
    kept.push({ id: `chain:${c.id}:${lat},${lng}`, n: n.includes(c.name) || /\p{Script=Han}{2}/u.test(n) ? n.replace(/^(?:スシロー|Louisa Coffee|Louisa|Pizza Hut|KFC|MOS Burger)\s*(?=\p{Script=Han}{3})/iu, '') : c.name, at: [lat, lng], on: today, src: 'chain', chain: c.id });
  }
}

rmSync(OUT, { recursive: true, force: true });
for (const d of ['t', 'n']) mkdirSync(`${OUT}/${d}`, { recursive: true });
const tiles = new Map<string, Shop[]>();
for (const s of kept) tiles.set(tileOf(s.at), [...(tiles.get(tileOf(s.at)) ?? []), s]);
let big = 0;
for (const [k, list] of tiles) {
  const body = JSON.stringify({ shops: list });
  big = Math.max(big, body.length);
  writeFileSync(`${OUT}/t/${k}.json`, body);
}

const known = new Map<string, Shop[]>();
for (const s of kept) known.set(cell(s.at), [...(known.get(cell(s.at)) ?? []), s]);
const near = new Map<string, [string, number, number][]>();
for (const f of json('.cache/food.json') as [string, number, number][]) {
  const at: [number, number] = [f[1], f[2]], k = key(f[0]);
  if (around(at).flatMap(c => known.get(c) ?? []).some(s => metres(s.at, at) < 200 && key(s.n).slice(0, 4) === k.slice(0, 4))) continue;
  near.set(tileOf(at), [...(near.get(tileOf(at)) ?? []), f]);
}
for (const [k, list] of near) writeFileSync(`${OUT}/n/${k}.json`, JSON.stringify(list));

const spots: Spot[] = (json('.cache/spots.json') as [string, string, number, number, string][]).map(([n, a, lat, lng, k]) => ({ n, a, at: [lat, lng], k }));
writeFileSync(`${OUT}/spots.json`, JSON.stringify(spots));
writeFileSync(`${OUT}/chains.json`, JSON.stringify(chains));
const dishes = kept.reduce((n, s) => n + (s.menu?.length ?? 0), 0);
writeFileSync(`${OUT}/index.json`, JSON.stringify({
  built: today,
  map: readFileSync('.cache/overture.txt', 'utf8').trim(),
  shops: kept.length,
  dishes,
  sources: SOURCES.map(s => ({ id: s.id, name: s.name, site: `https://${s.hosts[0]}`, shops: kept.filter(k => k.src === s.id).length })),
  tiles: [...tiles.keys()].sort(),
  near: [...near.keys()].sort()
}));
console.log(`${kept.length} restaurants (${twice} listed twice), ${dishes} dishes, ${chains.length} chains, ${tiles.size} areas, largest ${(big / 1024).toFixed(0)} KB; ${near.size} areas of others`);
