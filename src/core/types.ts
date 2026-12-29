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
}
export interface ChainMenu {
  id: string;
  name: string;
  kind: 'official' | 'listing';
  via: string;
  url: string;
  menu: (Dish & { on: string; u?: string })[];
}
export interface Tile { shops: Shop[] }
export interface Spot { n: string; a: string; at: [number, number]; k: string }

export const TILE = 0.05;
export const tileOf = ([lat, lng]: [number, number]) => `${Math.floor(lat / TILE + 1e-9)}_${Math.floor(lng / TILE + 1e-9)}`;
