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
  /** RICE, NOODLE or BREAKFAST; 0 is 隨便. */
  type: number;
  no: Set<Group>;
  /** Nearer than this, in metres; cheaper than this, per person. */
  within?: number;
  under?: number;
}
export const calm = (): Mood => ({ type: 0, no: new Set() });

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

export function fits(o: Offer, w: Want, m: Mood): boolean {
  const { r } = o.shop;
  return (
    o.away <= Math.min(w.radius, m.within ?? Infinity) &&
    (w.budget === null || (!!r && r[1] <= w.budget)) &&
    (m.under === undefined || (!!r && r[1] < m.under)) &&
    (!m.type || !!(o.shop.t & m.type)) &&
    !m.no.has(o.shop.g)
  );
}

/** One chain, one say: 八方雲集 中山店 and 八方雲集-台北店 are the same answer. */
export const brand = (n: string) => { const s = n.split(/[\s\-–—(【|/·・]/)[0]; return s.replace(/(?<=.{4}).{2}店$/, '') || n; };

export interface Seen { ids: Set<string>; brands: Set<string>; groups: Group[] }
export const fresh = (): Seen => ({ ids: new Set(), brands: new Set(), groups: [] });
export function show(o: Offer, s: Seen) {
  s.ids.add(o.shop.id);
  s.brands.add(brand(o.shop.n));
  s.groups.push(o.shop.g);
}

/** One of them by chance: nearer, not the kind just shown, and what this person tends to say yes to. */
export function pick(list: Offer[], seen: Seen, taste: Partial<Record<Group, number>>, radius: number, random: () => number = Math.random): Offer | null {
  const left = list.filter(o => !seen.ids.has(o.shop.id));
  const other = left.filter(o => !seen.brands.has(brand(o.shop.n)));
  const from = other.length ? other : left;
  const weight = (o: Offer) =>
    Math.exp(-o.away / radius) *
    0.35 ** seen.groups.slice(-3).filter(g => g === o.shop.g).length *
    // A bite between meals is not one.
    (o.shop.g === 'snack' || o.shop.g === 'fried' ? 0.6 : o.shop.g === 'other' ? 0.5 : 1) *
    1.2 ** (taste[o.shop.g] ?? 0);
  let r = random() * from.reduce((n, o) => n + weight(o), 0);
  for (const o of from) if ((r -= weight(o)) < 0) return o;
  return from.at(-1) ?? null;
}

/** At a door that turned out shut: the nearest one that will do. */
export const nearest = (list: Offer[], not: Shop): Offer | null =>
  list.filter(o => o.shop.id !== not.id && brand(o.shop.n) !== brand(not.n)).sort((a, b) => a.away - b.away)[0] ?? null;
