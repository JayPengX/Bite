// What every ordering platform's reader gives back: one real restaurant, where
// it says it is, when it says it opens, and its own menu and prices.
import type { httpFor } from './http.ts';

export interface Hours { days: number[]; start: string; end: string }
export interface Line { name: string; price: number; type?: string }
export interface Shop {
  id: string;
  at: string;
  url: string;
  gone?: true;
  name?: string;
  address?: string;
  /** Where the platform itself pins the shop, when it does. */
  spot?: [number, number];
  takeout?: boolean;
  dineIn?: boolean;
  delivery?: boolean;
  hours?: Hours[];
  /** Away until the end of this day, by its own notice. */
  until?: string;
  /** `h`: when this part of the menu is served, where the platform says. */
  menu?: { name: string; items: Line[]; h?: Hours[] }[];
  /** No menu, but what a map's visitors say: how often each word, each spend per person. */
  seen?: {
    fid: string; kinds: string[]; reviews: number; said: [string, number][]; spent: Record<string, number>;
    /** What photos are captioned; a dish and the price a review gives it, and when; photos of the menu, and when. */
    plates?: string[]; paid?: [string, number, string][]; menus?: [string, string][];
  };
  /** Other places the same answer named: ones our map may lack. */
  near?: { fid: string; name: string; at: [number, number]; kinds: string[] }[];
}
/** A notice that the shop has closed for good; a break with dates is not one,
 *  nor the end of a day (結束營業三十分鐘前, 每週一歇業). */
export const shutDown = (notice: string) =>
  /(?<!(?:每|週|周|星期|禮拜|[當今本隔]日|當天|今天|前一[天日]|晚上|\d點|:\d\d).{0,4})(?:歇業|停業|結束營業|終止營業|不再營業)(?!\s*(?:前|後|時間|時段|[一二兩三四五六七\d]+\s*[天日]|.{0,3}分鐘))/.test(notice ?? '');
/** 00:00–23:59 is what a platform fills in until a shop sets its hours. */
export const allDay = (h: Hours) => h.start === '00:00' && /^(?:23:5\d|24:00|00:00)$/.test(h.end);
export type Http = ReturnType<typeof httpFor>;
export interface Source {
  id: string;
  name: string;
  hosts: string[];
  gapMs: number;
  /** Requests at once, where one at a time would take days. */
  lanes?: number;
  /** Shops this source has; `linked` are the platform's own links on the map's places. */
  list(h: Http, linked: string[]): Promise<string[]>;
  read(h: Http, id: string, today: string): Promise<Shop | null>;
}

export const parsed = (s: string): any => {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};
export const spotOf = (lat: unknown, lng: unknown): [number, number] | undefined => {
  const a = Number(lat), b = Number(lng);
  return a > 21 && a < 27 && b > 117 && b < 123 ? [+a.toFixed(5), +b.toFixed(5)] : undefined;
};
const DAYS = '一二三四五六日';
/** 週一 ~ 週四 → [1,2,3,4] */
export const daysIn = (s: string) => {
  const at = [...s.matchAll(/[週周]([一二三四五六日])/g)].map(m => DAYS.indexOf(m[1]) + 1);
  if (!/[~～\-－]/.test(s) || at.length !== 2 || at[0] > at[1]) return at;
  return Array.from({ length: at[1] - at[0] + 1 }, (_, i) => at[0] + i);
};
