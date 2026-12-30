// One dish, by weighted chance. A restaurant is drawn first and then one of its
// dishes, so a shop with forty dishes is no likelier than one with four.
import type { Clock } from './hours.ts';
import type { Offer } from './filter.ts';
import type { Style } from './types.ts';

export interface Seen {
  /** Dishes already shown since the place or the filters changed. */
  keys: Set<string>;
  shops: string[];
  styles: Style[];
  /** Dishes chosen in the last week, by name. */
  eaten?: Set<string>;
}
export const fresh = (eaten?: Set<string>): Seen => ({ keys: new Set(), shops: [], styles: [], eaten });

export const plain = (n: string) => n.replace(/[(（].*?[)）]|\s|套餐$/g, '');

const morning = (c: Clock) => c.min >= 5 * 60 && c.min < 10 * 60 + 30;
const breakfastTime = (c: Clock) => c.min >= 5 * 60 && c.min < 14 * 60;

/** How well a style suits the hour. */
export function timely(s: Style, c: Clock): number {
  if (s === 'breakfast') return morning(c) ? 2.5 : breakfastTime(c) ? 0.8 : 0.15;
  if (morning(c)) return s === 'burger' || s === 'light' ? 1.5 : s === 'hotpot' ? 0.1 : 0.6;
  return 1;
}

/** Prices most meals cost weigh the same; a feast is offered now and then. */
export const comfort = (p: number) => (p < 60 ? 0.6 : p <= 280 ? 1 : p <= 450 ? 0.6 : p <= 800 ? 0.3 : 0.12);

/** A dish with its price comes first; then one its guests name; a kind of food last. */
const SAID = (v: number) => (v > 0 || v === -2 ? 0.35 : v === 0 ? 0.25 : 0.02);
export const trust = (o: Offer) => (o.from === 'shop' ? 1 : o.from === 'chain' ? 0.6 : o.from === 'map' ? (o.dish.p ? (o.dish.v === -3 ? 0.8 : 0.55) : SAID(o.dish.v ?? -1)) : 0.45) * (o.old ? 0.4 : 1) * (o.open.state === 'unknown' ? 0.8 : 1);

export function pick(offers: Offer[], seen: Seen, clock: Clock, radius: number, random: () => number = Math.random): Offer | null {
  const names = new Set([...seen.keys].map(k => plain(k.slice(k.indexOf('|') + 1))));
  const left = offers.filter(o => !seen.keys.has(o.key) && !names.has(plain(o.dish.n)));
  const list = left.length ? left : offers.filter(o => !seen.keys.has(o.key));
  if (!list.length) return null;
  const by = new Map<string, Offer[]>();
  for (const o of list) by.set(o.shop.id, [...(by.get(o.shop.id) ?? []), o]);
  const dish = (o: Offer) =>
    (o.dish.p ? comfort(o.dish.p) : o.dish.g ? comfort((o.dish.g[0] + o.dish.g[1]) / 2) : o.shop.r ? comfort((o.shop.r[0] + o.shop.r[1]) / 2) : 0.8) *
    // What more people talk about is the likelier order there.
    (o.dish.v && !o.dish.p ? Math.sqrt(Math.max(1, Math.min(o.dish.v, 25))) / 3 : 1) *
    timely(o.dish.s, clock) *
    (o.dish.s === 'set' ? 0.5 : 1) *
    0.35 ** seen.styles.slice(-3).filter(s => s === o.dish.s).length *
    (seen.eaten?.has(plain(o.dish.n)) ? 0.15 : 1);
  const shops = [...by.values()].map(os => {
    const o = os[0];
    const best = Math.max(...os.map(dish));
    const times = seen.shops.filter(s => s === o.shop.id).length;
    return { os, w: trust(o) * Math.exp(-o.away / radius) * best * 0.08 ** times };
  });
  const draw = <T>(xs: T[], w: (x: T) => number): T => {
    let r = random() * xs.reduce((n, x) => n + w(x), 0);
    for (const x of xs) if ((r -= w(x)) < 0) return x;
    return xs[xs.length - 1];
  };
  return draw(draw(shops, s => s.w).os, dish);
}

export function show(o: Offer, seen: Seen) {
  seen.keys.add(o.key);
  seen.shops.push(o.shop.id);
  seen.styles.push(o.dish.s);
}
