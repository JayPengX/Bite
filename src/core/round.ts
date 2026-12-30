// Which shops are fair to offer, and which one to offer next.
import { metres, type LatLng } from './geo.ts';
import { openAt, taiwan, type Open } from './hours.ts';
import type { Group, Shop } from './types.ts';

/** Kept from visit to visit. */
export interface Want { budget: number | null; radius: number }
export const START: Want = { budget: null, radius: 1000 };
export const RADII = [500, 1000, 2000, 4000];

/** What this one meal has turned into so far: gone when the person moves on. */
export interface Mood {
  no: Set<Group>;
  /** 想吃這種: only shops like this one. */
  like?: Shop;
  /** Nearer than this, in metres; cheaper than this, per person. */
  within?: number;
  under?: number;
}
export const calm = (): Mood => ({ no: new Set() });

export interface Offer { shop: Shop; away: number; open: Open }

/** Nobody gets a seat and a meal in the last minutes. */
export const LAST = 30;

/** Every shop within `reach` that is open now. */
export function openShops(shops: Shop[], at: LatLng, reach: number, clock = taiwan()): Offer[] {
  return shops.flatMap(shop => {
    const away = metres(at, shop.at);
    if (away > reach) return [];
    const open = openAt(shop.h, clock);
    return open.state === 'open' && open.left >= LAST ? [{ shop, away, open }] : [];
  });
}

// Beside every kind of meal: two shops with 豆腐 are not alike for it.
const SIDE = /^(?:便當|排骨|烤肉|雞腿|雞塊|大腸|滷味|鹹豬肉|[炸油]?豆腐|甜不辣|蘿蔔糕|薯餅|可樂餅|春捲|沙拉|雞湯|酸辣湯|味[噌增]湯|蛋花湯|四神湯|(?:玉米)?濃湯)$/;
/** A food both are known for: 牛肉麵 and 紅燒牛肉麵 are one. */
export const shares = (a: Shop, b: Shop) => a.k.some(x => !SIDE.test(x) && b.k.some(y => !SIDE.test(y) && (x.includes(y) || y.includes(x))));
/** The same kind of place, or the same food at another kind; never meat for 素食. */
export const alike = (a: Shop, b: Shop) => (a.g === b.g && a.g !== 'other') || (a.g !== 'veg' && b.g !== 'veg' && shares(a, b));

export function fits(o: Offer, w: Want, m: Mood): boolean {
  const { r } = o.shop;
  return (
    o.away <= Math.min(w.radius, m.within ?? Infinity) &&
    (w.budget === null || (!!r && r[1] <= w.budget)) &&
    (m.under === undefined || (!!r && r[1] < m.under)) &&
    (!m.like || alike(o.shop, m.like)) &&
    !m.no.has(o.shop.g)
  );
}

/** One chain, one say: 八方雲集 中山店 and 八方雲集-台北店 are the same answer. */
export const brand = (n: string) => { const s = n.split(/[\s\-–—(【|/·・]/)[0]; return s.replace(/(?<=.{4}).{2}店$/, '') || n; };

export interface Seen { ids: Set<string>; brands: Set<string>; shops: Shop[] }
export const fresh = (): Seen => ({ ids: new Set(), brands: new Set(), shops: [] });
export function show(o: Offer, s: Seen) {
  s.ids.add(o.shop.id);
  s.brands.add(brand(o.shop.n));
  s.shops.push(o.shop);
}

// What people here eat when: until this minute of the day, how well a kind suits it. 1 when not named.
const HOURS: [until: number, suits: Partial<Record<Group, number>>][] = [
  [240, { breakfast: 0.5, western: 0.5 }],
  [630, { breakfast: 5, dumpling: 1.2, western: 0.3, fried: 0.1, grill: 0.1, hotpot: 0.1, korean: 0.2, japanese: 0.3 }],
  [840, { breakfast: 0.3, snack: 0.6, fried: 0.15, grill: 0.5, hotpot: 0.7 }],
  [1020, { breakfast: 0.5, fried: 0.7, hotpot: 0.5, grill: 0.4 }],
  [1260, { breakfast: 0.1, snack: 0.7, fried: 0.3 }],
  [1440, { breakfast: 0.4 }]
];
export const suits = (g: Group, min: number) => HOURS.find(([until]) => min < until)![1][g] ?? 1;

export interface Person { taste: Partial<Record<Group, number>>; lately: Set<Group> }

/** One of them by chance. No one is shut out; what suits the hour and the person comes up more, and a turn differs from the ones before. */
export function pick(list: Offer[], seen: Seen, who: Person, m: Mood, radius: number, min: number, random: () => number = Math.random): Offer | null {
  const left = list.filter(o => !seen.ids.has(o.shop.id));
  const other = left.filter(o => !seen.brands.has(brand(o.shop.n)));
  const from = other.length ? other : left;
  const many = new Map<Group, number>();
  for (const o of from) many.set(o.shop.g, (many.get(o.shop.g) ?? 0) + 1);
  const last = seen.shops.slice(-4);
  const weight = ({ shop: s, away }: Offer) =>
    Math.exp(-away / radius) *
    // Fifty noodle shops and four curry houses are not fifty chances to four.
    (m.like ? 1 : many.get(s.g)! ** -0.5) *
    suits(s.g, min) *
    (s.g === 'other' ? 0.5 : 1) *
    1.2 ** (who.taste[s.g] ?? 0) *
    (s.v ? 2 ** (s.v[0] - 4) : 1) *
    // Asked for more like one: the same food, best at the same kind of place. Else something new each time.
    (m.like ? (shares(s, m.like) ? 4 : 1) * (s.g === m.like.g ? 2 : 1) : (who.lately.has(s.g) ? 0.5 : 1) * last.reduce((n, x) => n * (x.g === s.g ? 0.35 : 1) * (shares(x, s) ? 0.35 : 1), 1));
  const w = from.map(weight);
  let r = random() * w.reduce((n, x) => n + x, 0);
  for (const [i, o] of from.entries()) if ((r -= w[i]) < 0) return o;
  return from.at(-1) ?? null;
}

/** At a door that turned out shut: the nearest one that makes a meal at this hour, else the nearest. */
export function nearest(list: Offer[], not: Shop, min: number): Offer | null {
  const by = list.filter(o => o.shop.id !== not.id && brand(o.shop.n) !== brand(not.n)).sort((a, b) => a.away - b.away);
  return by.find(o => suits(o.shop.g, min) >= 0.5) ?? by[0] ?? null;
}
