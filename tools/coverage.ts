// node tools/coverage.ts [spots] [seed]: how much of Taiwan's eating Bite knows.
// Searches Google Maps at random spots across Taiwan, as a person would, and
// counts how many of the places it shows are in the files the app downloads.
import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { httpFor } from '../scrape/http.ts';
import { inTaiwan } from '../src/core/geo.ts';
import { ask, gmaps, sameName, servesMeals } from '../scrape/sources/gmaps.ts';

const count = Number(process.argv[2] || 300);
let seed = Number(process.argv[3] || 1);
const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const json = (f: string) => JSON.parse(readFileSync(f, 'utf8'));
const WORDS = ['餐廳', '小吃', '早餐', '便當', '麵', '火鍋', '吃的'];

const map: [string, number, number][] = json('.cache/food.json');
const known = new Map(gunzipSync(readFileSync('data/places.ndjson.gz')).toString('utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)).map(p => [p.c, p.d.length > 0]));
const cell = (a: number, b: number) => `${Math.round(a * 400)}_${Math.round(b * 400)}`;
const shops = new Map<string, [string, number, number][]>();
for (const f of readdirSync('public/data/t')) for (const s of json(`public/data/t/${f}`).shops) shops.set(cell(s.at[0], s.at[1]), [...(shops.get(cell(s.at[0], s.at[1])) ?? []), [s.n, ...s.at] as [string, number, number]]);

// The county of the nearest place to start from.
const spots: { a: string; at: [number, number] }[] = json('public/data/spots.json');
const county = (a: number, b: number) => spots.reduce((x, s) => { const d = Math.hypot(s.at[0] - a, (s.at[1] - b) * 0.91); return d < x.d ? { d, a: s.a.slice(0, 3) } : x; }, { d: 9, a: '?' }).a;

const seen = new Map<string, { in: string; name: string; reviews: number; how: 'menu' | 'dish' | 'name' | null }>();
const h = httpFor({ hosts: gmaps.hosts, gapMs: 50, lanes: 8 });
let asked = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  while (asked < count) {
    asked++;
    const [, a, b] = map[Math.floor(random() * map.length)];
    const at: [number, number] = [a + (random() - 0.5) * 0.008, b + (random() - 0.5) * 0.008];
    for (const o of (await ask(h, WORDS[Math.floor(random() * WORDS.length)], at, 2500)) ?? []) {
      const kinds = (o[13] ?? []).filter((x: unknown) => typeof x === 'string'), lat = o[9]?.[2], lng = o[9]?.[3];
      if (!servesMeals(kinds) || !inTaiwan([lat, lng]) || seen.has(o[10])) continue;
      const own = [-1, 0, 1].some(i => [-1, 0, 1].some(j => (shops.get(cell(lat + i / 400, lng + j / 400)) ?? []).some(s => sameName(s[0], o[11]))));
      const dish = known.get(BigInt(o[10].split(':')[1]).toString(36));
      seen.set(o[10], { in: county(lat, lng), name: o[11], reviews: o[4]?.[8] ?? 0, how: own ? 'menu' : dish ? 'dish' : dish === false ? 'name' : null });
    }
  }
}));
const all = [...seen.values()], n = (how: string | null) => all.filter(x => x.how === how).length;
const pc = (k: number) => `${((100 * k) / all.length).toFixed(1)}%`;
console.log(`${count} searches, ${all.length} places to eat shown: ${pc(all.length - n(null))} in Bite (${pc(n('menu'))} with a full menu, ${pc(n('dish'))} with a dish, ${pc(n('name'))} by name only), ${pc(n(null))} missing`);
const by = new Map<string, typeof all>();
for (const x of all) by.set(x.in, [...(by.get(x.in) ?? []), x]);
for (const [c, l] of [...by].sort((a, b) => b[1].length - a[1].length)) console.log(`${c} ${((100 * l.filter(x => x.how).length) / l.length).toFixed(1)}% of ${l.length}`);
console.log('missing, some:', all.filter(x => !x.how).slice(0, 25).map(x => `${x.name} (${x.reviews})`).join(' · '));
