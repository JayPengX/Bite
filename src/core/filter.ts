// Which dishes are fair to offer: near enough, within the budget by a price
// recent enough to trust, open as far as anyone says, and without what the
// person would rather not eat.
import { metres, type LatLng } from './geo.ts';
import { openAt, servedAt, taiwan, type Clock, type Open } from './hours.ts';
import { TAG, type TagName } from './tags.ts';
import type { ChainMenu, Dish, Shop } from './types.ts';

export type Mode = 'any' | 'in' | 'out' | 'del';
export interface Want {
  /** Most to pay, NT$; null is no limit. */
  budget: number | null;
  radius: number;
  mode: Mode;
  avoid: TagName[];
  /** Also places known to be closed right now. */
  closed: boolean;
  /** Only dishes with a price of their own. */
  priced: boolean;
}
export const START: Want = { budget: null, radius: 1000, mode: 'any', avoid: [], closed: false, priced: false };

/** After this many days a price is old: said so, and never good for a budget. */
export const OLD_AFTER = 90;

/** A photographed menu hangs on the wall longer than a web page stays the same. */
export const SEEN_OLD_AFTER = 400;

export interface Offer {
  key: string;
  dish: Dish;
  shop: Shop;
  chain?: ChainMenu;
  away: number;
  open: Open;
  /** The day the price was read or checked. */
  on: string;
  old: boolean;
  url: string;
  /** Who the price is from. */
  from: 'shop' | 'chain' | 'listing' | 'map';
}

const age = (on: string, today: string) => (Date.parse(today) - Date.parse(on)) / 86_400_000;

export function avoids(tags: number, avoid: TagName[]): boolean {
  if (avoid.some(a => tags & TAG[a])) return true;
  // Avoiding a meat, a dish that doesn't say what is in it is no safe bet.
  return !!(tags & TAG.unsaid) && avoid.some(a => ['beef', 'pork', 'chicken', 'lamb', 'duck', 'seafood'].includes(a));
}

export function modeFits(m: Shop['m'], mode: Mode): boolean {
  if (mode === 'any') return true;
  // Delivery must be said; for the other two only a plain no rules it out.
  return mode === 'del' ? m?.del === 1 : m?.[mode] !== 0;
}

export interface Pool { offers: Offer[]; at: LatLng; clock: Clock }

/** Every meal within `reach`, with nothing else filtered: made once per place. */
export function gather(shops: Shop[], chains: Map<string, ChainMenu>, sites: Map<string, string>, at: LatLng, reach: number, clock = taiwan()): Pool {
  const offers: Offer[] = [];
  const nearest = new Map<string, { shop: Shop; away: number }>();
  const add = (shop: Shop, away: number, menu: (Dish & { on?: string; u?: string })[], chain?: ChainMenu) => {
    const open: Open = shop.x && clock.date <= shop.x ? { state: 'closed' } : openAt(shop.h, clock);
    for (const dish of menu) {
      const on = dish.on ?? shop.on;
      offers.push({
        key: `${chain ? chain.id : shop.id}|${dish.n}`, dish, shop, chain, away, on,
        open: dish.w === undefined ? open : servedAt(open, shop.w?.[dish.w], clock),
        old: age(on, clock.date) > (dish.v !== undefined && dish.p ? SEEN_OLD_AFTER : OLD_AFTER),
        url: chain ? (dish.u ?? chain.url) : `${sites.get(shop.src) ?? ''}${shop.u ?? ''}`,
        from: chain ? (chain.kind === 'official' ? 'chain' : 'listing') : dish.v !== undefined ? 'map' : 'shop'
      });
    }
  };
  for (const shop of shops) {
    const away = metres(at, shop.at);
    if (away > reach) continue;
    if (!shop.chain) add(shop, away, shop.menu ?? []);
    // One chain, one say: its nearest branch.
    else if (away < (nearest.get(shop.chain)?.away ?? Infinity)) nearest.set(shop.chain, { shop, away });
  }
  for (const [id, { shop, away }] of nearest) {
    const chain = chains.get(id);
    if (chain) add(shop, away, chain.menu, chain);
  }
  return { offers, at, clock };
}

export function fits(o: Offer, w: Want): boolean {
  return (
    o.away <= w.radius &&
    // No price of its own: the top of the guess must fit, or else all that people spend there.
    (w.budget === null || (!o.old && (o.dish.p || (o.dish.g?.[1] ?? (o.shop.e ? Infinity : o.shop.r?.[1]) ?? Infinity)) <= w.budget)) &&
    (!w.priced || o.dish.p > 0) &&
    // Closing in minutes is closed: nobody gets there in time.
    (w.closed || (o.open.state !== 'closed' && !(o.open.state === 'open' && o.open.left < 20))) &&
    modeFits(o.shop.m, w.mode) &&
    !avoids(o.dish.t, w.avoid)
  );
}

export interface Loosen { change: Partial<Want>; label: string; count: number }
/** With nothing left: the one change that brings most back, least asked first. */
export function loosen(pool: Pool, w: Want, radii: number[], budgets: number[]): Loosen[] {
  const count = (c: Partial<Want>) => pool.offers.filter(o => fits(o, { ...w, ...c })).length;
  const out: Loosen[] = [];
  const add = (change: Partial<Want>, label: string) => {
    const n = count(change);
    if (n) out.push({ change, label, count: n });
  };
  const wider = radii.find(r => r > w.radius && count({ radius: r }));
  if (wider) add({ radius: wider }, `找到 ${wider >= 1000 ? `${wider / 1000} 公里` : `${wider} 公尺`}內`);
  if (w.budget !== null) {
    const more = budgets.find(b => b > w.budget! && count({ budget: b }));
    add({ budget: more ?? null }, more ? `預算到 $${more}` : '不限預算');
  }
  if (w.priced) add({ priced: false }, '也看估計價格的');
  if (!w.closed) add({ closed: true }, '也看現在休息的店');
  if (w.mode !== 'any') add({ mode: 'any' }, '內用、外帶都可以');
  if (w.avoid.length) add({ avoid: [] }, '先不管不想吃的');
  return out;
}
