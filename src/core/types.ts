import type { Style } from '../../scrape/dish.ts';
export type { Style };

/** A dish as the area files hold it: name, price, style, tags, then what is special about it. */
export interface Dish {
  n: string;
  p: number;
  s: Style;
  t: number;
  /** The price is where it starts from (sizes, choices). */
  f?: 1;
  /** The same dish's price on the shop's own delivery-app list. */
  d?: number;
  /** From a map, not a menu; `p` is 0 when no price is known.
   *
   *  How many reviews name it; 0 on the shop's sign, -1 its kind of kitchen, -2 a
   *  photo's caption. -3 a photographed menu and -4 a review's own words have a price. */
  v?: number;
  /** No price known: what it most likely costs, from the same dish at shops near by
   *  (scrape/guess.ts). A guess, always shown as one, never as `p`. */
  g?: [number, number];
  /** The month its price was seen, when that is not the day the place was read. */
  on?: string;
  /** Served only at some of the shop's hours: which of its `w`. */
  w?: number;
}
export interface Hours { days: number[]; start: string; end: string }
export interface Shop {
  id: string;
  n: string;
  a?: string;
  at: [number, number];
  /** The date its menu was read. */
  on: string;
  /** Which source: an ordering platform's id, or 'chain'. */
  src: string;
  /** Path after the source's own site. */
  u?: string;
  chain?: string;
  h?: Hours[];
  /** Serving times that parts of the menu keep to. */
  w?: Hours[][];
  /** Away until the end of this day. */
  x?: string;
  /** Eat in, take away, delivery: 1 yes, 0 no, missing = the source doesn't say. */
  m?: { in?: 0 | 1; out?: 0 | 1; del?: 0 | 1 };
  menu?: Dish[];
  /** What visitors say one person spends, from and to. */
  r?: [number, number];
  /** Nobody said here: `r` is what they say at the same kind of shop near by. */
  e?: 1;
}
export interface ChainMenu {
  id: string;
  name: string;
  kind: 'official' | 'listing';
  via: string;
  url: string;
  menu: (Dish & { on: string; u?: string })[];
}
/** Places without a menu, packed: there are ten of them to every one with. */
export interface Tile {
  shops: Shop[];
  /** Dishes: name, style, tags. */
  d?: [string, Style, number][];
  h?: Hours[][];
  on?: string[];
  /** Guessed prices, from and to. */
  g?: [number, number][];
  /** Name, where, Google's number, day read, hours (-1: none), spend or 0, then dish, evidence, price
   *  (0: none, negative: from that much) and in turn its month, or with no price -2 less its guess. */
  p?: [string, number, number, string, number, number, [number, number, 1?] | 0, ...number[]][];
}
export interface Spot { n: string; a: string; at: [number, number]; k: string }

export const TILE = 0.05;
export const tileOf = ([lat, lng]: [number, number]) => `${Math.floor(lat / TILE + 1e-9)}_${Math.floor(lng / TILE + 1e-9)}`;
