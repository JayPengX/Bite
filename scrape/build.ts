// node scrape/build.ts: what was read this round + last round's good copy
//   → data/menus.ndjson.gz, one restaurant a line, main dishes only.
//
// A new reading replaces the last only when it looks right. A shop that could
// not be read keeps its last menu for a while; one whose prices or dishes jump
// is held back once, and believed when the next round says the same.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { channelOf, readDish, tidy, type Channel } from './dish.ts';
import { STYLE_OF } from './known.ts';
import { allDay, shutDown, type Shop as Read } from './shop.ts';
import { OFF, SOURCES } from './sources/index.ts';
import { tagsOf } from '../src/core/tags.ts';
import type { Dish, Hours, Shop } from '../src/core/types.ts';

export const KEEP_DAYS = 45;
const MAX_DISHES = 40;
const NOT_A_SHOP = /測試|\btest\b|\bdemo\b|教育訓練|範例|示範|ichef|停業|歇業|已結束|暫停營業/i;
type Kept = Shop & { held?: string };

const metres = (a: [number, number], b: [number, number]) =>
  Math.hypot((a[0] - b[0]) * 110_600, (a[1] - b[1]) * 111_300 * Math.cos((a[0] * Math.PI) / 180));
export const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

const mins = (s: string) => +s.slice(0, 2) * 60 + +s.slice(3, 5);
/** Serving times that leave out a real part of the shop's own hours, or nothing. */
export function partOfDay(served: Hours[] | undefined, open: Hours[] | undefined): Hours[] | undefined {
  if (!served?.length || !open?.length) return undefined;
  const on = (hs: Hours[], day: number, t: number) => hs.some(h => {
    const s = mins(h.start), e = mins(h.end) <= s ? mins(h.end) + 1440 : mins(h.end);
    return (h.days.includes(day) && t >= s && t < e) || (h.days.includes(((day + 5) % 7) + 1) && t + 1440 >= s && t + 1440 < e);
  });
  // The kitchen stopping a little before the door closes is not worth a word.
  for (let day = 1; day <= 7; day++) {
    let missed = 0;
    for (let t = 0; t < 1440; t += 15) if (on(open, day, t) && !on(served, day, t)) missed += 15;
    if (missed > 45) return served;
  }
  return undefined;
}

/** One shop's menu down to the meals on it, each with one price it is sure of. */
export function dishesOf(menu: NonNullable<Read['menu']>, times: Hours[][] = [], open?: Hours[]): Dish[] {
  interface Seen { dish: Dish; when: Hours[] | null; prices: Partial<Record<Channel, Set<number>>>; area: string }
  const by = new Map<string, Seen>();
  for (const { name: area, items, h } of menu)
    for (const i of items) {
      if (!(i.price > 0) || i.price !== Math.round(i.price)) continue;
      const r = readDish(i.name, area, i.price, i.type);
      if (r.kind !== 'main') continue;
      const key = r.name.replace(/[\s()（）]/g, '');
      const s = by.get(key) ?? { dish: { n: r.name, p: 0, s: r.style!, t: tagsOf(r.name, area) }, when: [], prices: {}, area };
      // On two parts of the menu: served whenever either is.
      s.when = s.when && h?.length ? [...s.when, ...h] : null;
      (s.prices[channelOf(i.name, area)] ??= new Set()).add(i.price);
      by.set(key, s);
    }
  const out: (Seen & { dish: Dish })[] = [];
  for (const s of by.values()) {
    const { delivery, ...rest } = s.prices;
    const own = rest.any ?? rest.takeout ?? rest['dine-in'];
    // Only on the delivery apps' list: no price to pay at the shop is known.
    if (!own) continue;
    s.dish.p = Math.min(...own);
    if (own.size > 1) {
      // Two sizes are a price it starts from; far apart they are two dishes.
      if (Math.max(...own) > s.dish.p * 2) continue;
      s.dish.f = 1;
    } else if (delivery?.size === 1) s.dish.d = [...delivery][0];
    const when = partOfDay(s.when ?? undefined, open);
    if (when) {
      const k = JSON.stringify(when);
      let n = times.findIndex(t => JSON.stringify(t) === k);
      if (n < 0) n = times.push(when) - 1;
      s.dish.w = n;
    }
    out.push(s);
  }
  if (out.length <= MAX_DISHES) return out.map(s => s.dish);
  // Too many: some from every section, not the first section whole.
  const areas = new Map<string, Seen[]>();
  for (const s of out) areas.set(s.area, [...(areas.get(s.area) ?? []), s]);
  const picked: Dish[] = [];
  for (let i = 0; picked.length < MAX_DISHES; i++)
    for (const a of areas.values()) if (a[i] && picked.length < MAX_DISHES) picked.push(a[i].dish);
  return picked;
}

/** Does this reading look like the same shop a week on? */
export function looksRight(now: Dish[], was: Dish[]): boolean {
  if (was.length >= 6 && now.length < was.length * 0.3) return false;
  const old = new Map(was.map(d => [d.n, d.p]));
  const jumps = now.flatMap(d => (old.has(d.n) ? [d.p / old.get(d.n)!] : [])).sort((a, b) => a - b);
  if (jumps.length < 3) return true;
  const mid = jumps[jumps.length >> 1];
  return mid > 0.6 && mid < 1.7;
}

export function shopFrom(src: string, r: Read, geo: [number, number, number, string] | undefined): Shop | null {
  // A shop called _ or 0 can't be found by anyone.
  if (!/\p{L}/u.test(r.name ?? '') || /暫停營業/.test(r.name ?? '') || shutDown(r.name ?? '')) return null;
  // A notice in the name (公休, 店休, 請先來電) is this week's, not the shop's.
  const name = tidy(r.name ?? '').replace(/\s*[(（【\[][^)）】\]]*(?:店休|公休|休息|休假|請|暫停|年假)[^)）】\]]*[)）】\]]/g, '').slice(0, 40).trim();
  if (r.gone || !r.menu || !name || NOT_A_SHOP.test(name)) return null;
  const door = geo && ([geo[0], geo[1]] as [number, number]);
  // The platform's pin, unless the shop's own address says somewhere else.
  const at = door && r.spot && metres(door, r.spot) > 800 ? door : (r.spot ?? door);
  let h = (r.hours ?? []).filter(x => x.days.length && /^\d\d:\d\d$/.test(x.start) && /^\d\d:\d\d$/.test(x.end));
  if (h.length && h.every(allDay)) {
    // Never set, most likely. When its menu is served says it better, or nobody does.
    const served = r.menu.every(c => c.h?.length) ? r.menu.flatMap(c => c.h!) : [];
    h = served.some(allDay) ? [] : [...new Map(served.map(x => [JSON.stringify(x), x])).values()];
  }
  const times: Hours[][] = [];
  const menu = dishesOf(r.menu, times, h);
  // Mostly drinks, cakes or shelves of goods: one stray 飯 doesn't make it a place to eat.
  const items = r.menu.flatMap(c => c.items);
  const goods = items.filter(i => /\d{8}|公分|\bcm\b|毫升瓶/i.test(i.name)).length;
  if (!at || !menu.length || goods > items.length * 0.1 || (menu.length < 3 && menu.length < items.length * 0.15) || menu.length < items.length * 0.04) return null;
  const m: NonNullable<Shop['m']> = {};
  if (r.dineIn !== undefined) m.in = r.dineIn ? 1 : 0;
  if (r.takeout !== undefined) m.out = r.takeout ? 1 : 0;
  if (r.delivery !== undefined) m.del = r.delivery ? 1 : 0;
  return {
    id: `${src}:${r.id}`, n: name, ...(r.address ? { a: tidy(r.address).replace(/^(?:[台臺]灣)?\s*\d{3,6}\s*(?:[台臺]灣)?\s*(?=\p{Script=Han})/u, '').slice(0, 60) } : {}), at, on: r.at, src,
    u: new URL(r.url).pathname, ...(h.length ? { h } : {}), ...(times.length ? { w: times } : {}), ...(r.until ? { x: r.until } : {}), m, menu
  };
}

export function merge(read: Map<string, Shop | null>, last: Kept[], today: string) {
  const out: Kept[] = [];
  const count = { fresh: 0, kept: 0, held: 0, gone: 0, old: 0 };
  const was = new Map(last.map(s => [s.id, s]));
  for (const [id, s] of read) {
    const w = was.get(id);
    was.delete(id);
    if (!s) { count.gone++; continue; }
    if (w && !w.held && !looksRight(s.menu!, w.menu!)) {
      out.push({ ...w, held: today });
      count.held++;
    } else {
      out.push(s);
      count.fresh++;
    }
  }
  for (const w of was.values())
    if (days(w.on, today) <= KEEP_DAYS) { out.push(w); count.kept++; }
    else count.old++;
  return { shops: out, count };
}

const lines = (f: string) => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : []);
export const readMenus = (f = 'data/menus.ndjson.gz'): Kept[] =>
  existsSync(f) ? gunzipSync(readFileSync(f)).toString('utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];

/** What stalls sell (雞排, 蔥油餅) is a side on a menu, so not offered from it; its price still says what one costs. */
export type Snack = [name: string, shop: string, lat: number, lng: number, price: number];
export const readSnacks = (f = 'data/snacks.ndjson.gz'): Snack[] =>
  existsSync(f) ? gunzipSync(readFileSync(f)).toString('utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
const STALL = [...STYLE_OF].filter(([, s]) => s !== 'light').map(([n]) => n).sort((a, b) => b.length - a.length);
export function snacksOf(r: Read, id: string, at: [number, number]): Snack[] {
  const out = new Map<string, Snack>();
  for (const { name: area, items } of r.menu ?? [])
    for (const i of items) {
      if (!(i.price >= 15 && i.price <= 1500) || i.price !== Math.round(i.price) || channelOf(i.name, area) === 'delivery') continue;
      const d = readDish(i.name, area, i.price, i.type), n = d.name.replace(/[(（].*?[)）]|\s/g, '');
      if (d.kind === 'side' && n.length <= 8 && /^\p{Script=Han}+$/u.test(n) && !/[加片顆粒串支]|^[半小單]/.test(n) && STALL.some(k => n.endsWith(k)) && !out.has(n)) out.set(n, [n, id, at[0], at[1], i.price]);
    }
  return [...out.values()].slice(0, 12);
}

function main() {
  const geo = JSON.parse(readFileSync('.cache/geo.json', 'utf8'));
  // Google Maps has no menus: scrape/said.ts reads that one.
  const on = new Set(SOURCES.map(s => s.id).filter(id => id !== 'gmaps'));
  const last = readMenus().filter(s => on.has(s.src) && !OFF.has(s.id));
  const read = new Map<string, Shop | null>(), snacks: Snack[] = [];
  for (const src of on) {
    const got = lines(`.cache/${src}.jsonl`) as Read[];
    let n = 0;
    const mine = new Map<string, Shop | null>();
    for (const r of got) {
      const s = OFF.has(`${src}:${r.id}`) ? null : shopFrom(src, r, geo[`${src}:${r.id}`]);
      if (s) n++;
      const g = geo[`${src}:${r.id}`], at = s?.at ?? r.spot ?? (g && ([g[0], g[1]] as [number, number]));
      if (at && !r.gone && !OFF.has(`${src}:${r.id}`)) snacks.push(...snacksOf(r, `${src}:${r.id}`, at));
      mine.set(`${src}:${r.id}`, s);
    }
    const before = last.filter(s => s.src === src).length;
    // Shops leaving in a crowd is the source changing under us, not a closing wave.
    const gone = last.filter(s => s.src === src && mine.get(s.id) === null).length;
    if (before > 20 && gone > before * 0.3) console.log(`!! ${src}: ${gone} of ${before} shops would vanish; last round kept`);
    else for (const [k, v] of mine) read.set(k, v);
    console.log(`${src}: ${got.length} read, ${n} with meals and a place`);
  }
  const today = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
  const { shops, count } = merge(read, last, today);
  shops.sort((a, b) => (a.id < b.id ? -1 : 1));
  writeFileSync('data/menus.ndjson.gz', gzipSync(shops.map(s => JSON.stringify(s)).join('\n') + '\n', { level: 9 }));
  if (snacks.length > readSnacks().length * 0.6) writeFileSync('data/snacks.ndjson.gz', gzipSync(snacks.map(s => JSON.stringify(s)).join('\n') + '\n', { level: 9 }));
  console.log(snacks.length, 'prices of snacks');
  console.log(count, shops.length, 'restaurants,', shops.reduce((n, s) => n + s.menu!.length, 0), 'dishes,', shops.reduce((n, s) => n + s.menu!.filter(d => d.d).length, 0), 'with a delivery price');
  if (last.length > 100 && shops.length < last.length * 0.6) throw new Error('far fewer restaurants than last round');
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
