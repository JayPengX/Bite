// node scrape/tiles.ts: data/ → public/data/, the files the app downloads.
//   index.json  how fresh, how many, which areas there are
//   spots.json  places to start from (searched on the phone)
//   t/…json     the shops of an area about 5 km across
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { tileOf, type Shop, type Tile } from '../src/core/types.ts';
import type { Orders } from './orders.ts';
import { readPlaces, type Place } from './place.ts';

export function pack(list: Shop[]): Tile {
  const table = <T>() => { const at = new Map<string, number>(), all: T[] = []; return { all, of: (x: T) => { const k = JSON.stringify(x); if (!at.has(k)) at.set(k, all.push(x) - 1); return at.get(k)!; } }; };
  const h = table<Shop['h']>(), r = table<[number, number]>(), k = table<string>();
  const p = list.map((s): Tile['p'][0] => [s.n, s.at[0], s.at[1], s.id, h.of(s.h), s.r ? r.of(s.r) : -1, s.g, ...s.k.map(k.of)]);
  return { h: h.all, r: r.all, k: k.all, p, ...(list.some(s => s.v) ? { v: list.map(s => s.v ?? 0) } : {}), ...(list.some(s => s.o) ? { o: Object.fromEntries(list.flatMap((s, i) => (s.o ? [[i, s.o]] : []))) } : {}) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const orders: Orders = JSON.parse(readFileSync('data/orders.json', 'utf8'));
  const OUT = 'public/data', all: Place[] = readPlaces().filter(p => !p.miss).map(p => (orders[p.id] ? { ...p, o: orders[p.id] } : p)), by = new Map<string, Shop[]>();
  if (all.length < 50_000) throw new Error(`only ${all.length} shops`);
  for (const s of all) by.set(tileOf(s.at), [...(by.get(tileOf(s.at)) ?? []), s]);
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(`${OUT}/t`, { recursive: true });
  let big = 0;
  for (const [k, list] of by) { const body = JSON.stringify(pack(list)); big = Math.max(big, body.length); writeFileSync(`${OUT}/t/${k}.json`, body); }
  copyFileSync('data/spots.json', `${OUT}/spots.json`);
  const built = all.reduce((d, p) => (p.on > d ? p.on : d), '');
  writeFileSync(`${OUT}/index.json`, JSON.stringify({ built, shops: all.length, tiles: [...by.keys()].sort() }));
  console.log(`${all.length} shops in ${by.size} areas, the largest ${(big / 1024).toFixed(0)} KB, seen as late as ${built}`);
}
