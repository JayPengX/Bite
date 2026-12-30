// What Google Maps' own search answers, and the few facts Bite keeps of each
// place in it. Never kept: a review's words, who wrote it, a photo or a phone number.
import type { Hours } from '../src/core/types.ts';
import type { Http } from './http.ts';

export const SITE = 'https://www.google.com', HOST = 'www.google.com';
const get = (o: any, ...path: number[]): any => path.reduce((x, i) => (Array.isArray(x) ? x[i] : undefined), o);

export interface Entry {
  /** Google's number for the place, in base 36. */
  id: string;
  name: string;
  at: [number, number];
  closed: boolean;
  hours: Hours[];
  kinds: string[];
  reviews: number;
  /** Its stars, 1 to 5. */
  stars?: number;
  /** Words its reviews keep using, and in how many. Only an answer about one place has them. */
  said: [string, number][];
  /** 每人消費 as reviewers ticked it: how many said each range. */
  spent: Record<string, number>;
}

/** Every place in an answer, wherever the page put it. */
export function placesIn(o: any, out: any[] = []): any[] {
  if (!Array.isArray(o)) return out;
  if (typeof o[11] === 'string' && typeof o[10] === 'string' && o[10].includes(':0x')) out.push(o);
  else for (const v of o) placesIn(v, out);
  return out;
}

const DAY: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7 };
const clock = (t: any): string | null => {
  if (!Array.isArray(t)) return null;
  const h = t[0] ?? 0, m = t[1] ?? 0;
  return h >= 0 && h <= 24 && m >= 0 && m < 60 ? `${String(h % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}` : null;
};
export function hoursOf(week: any): Hours[] {
  if (!Array.isArray(week)) return [];
  const by = new Map<string, number[]>();
  for (const d of week) {
    // A holiday's hours are not the week's.
    const day = DAY[String(d?.[0] ?? '').slice(-1)];
    if (!day || !Array.isArray(d[3])) continue;
    for (const s of d[3]) {
      const all = /24\s*小時/.test(s?.[0] ?? '');
      const from = all ? '00:00' : clock(get(s, 1, 0)), to = all ? '23:59' : clock(get(s, 1, 1));
      if (from && to && (all || from !== to)) by.set(`${from}-${to}`, [...(by.get(`${from}-${to}`) ?? []), day]);
    }
  }
  return [...by].map(([k, days]) => ({ days: [...new Set(days)].sort(), start: k.slice(0, 5), end: k.slice(6) }));
}
function spentOf(o: any): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of get(o, 175, 9, 0, 0) ?? []) {
    const m = /"\$([\d,]+)-([\d,]+)"/.exec(JSON.stringify(r) ?? '');
    if (m) { const k = `${m[1]}-${m[2]}`.replace(/,/g, ''); out[k] = (out[k] ?? 0) + 1; }
  }
  return out;
}

/** Google's mark on a shop that has gone, for good or for now. */
const CLOSED = /歇業|停業|暫停營業|暫時關閉/;

export function entryOf(o: any): Entry | null {
  const stars = get(o, 4, 7);
  const lat = Number(get(o, 9, 2)), lng = Number(get(o, 9, 3));
  if (!lat || !lng) return null;
  return {
    id: BigInt(o[10].split(':')[1]).toString(36), name: o[11], at: [+lat.toFixed(5), +lng.toFixed(5)],
    closed: CLOSED.test(JSON.stringify([get(o, 88), get(o, 203), get(o, 34)]) ?? ''),
    hours: hoursOf(get(o, 203, 0)), kinds: (get(o, 13) ?? []).filter((x: unknown) => typeof x === 'string'), reviews: get(o, 4, 8) ?? 0,
    ...(typeof stars === 'number' && stars >= 1 && stars <= 5 ? { stars: +stars.toFixed(1) } : {}),
    said: (get(o, 153, 0) ?? []).flatMap((t: any) => (typeof t?.[1] === 'string' ? [[t[1], get(t, 3, 4) ?? 0] as [string, number]] : [])), spent: spentOf(o)
  };
}

const json = (s: string): any => { try { return JSON.parse(s); } catch { return null; } };

/** One search, and up to twenty places nearest the spot. null: no answer. */
export function searcher(h: Http) {
  // The page's own search, as it writes it: read once, then only the words and the place change.
  let form: Promise<string> | undefined;
  const template = async () => {
    const a = await h.ask(`${SITE}/maps/search/${encodeURIComponent('餐廳')}/@24.1369,120.6869,16z?hl=zh-TW`);
    const m = /\/search\?tbm=map[^"\\]+/.exec(a.body);
    return a.state === 'ok' && m ? new URL(m[0].replace(/&amp;/g, '&'), SITE).searchParams.get('pb') ?? '' : '';
  };
  return async (q: string, [lat, lng]: [number, number], span = 1500): Promise<Entry[] | null> => {
    const base = await (form ??= template());
    if (!base) return null;
    const pb = base.replace(/^!1[sz][^!]*/, `!1s${q.replace(/!/g, ' ')}`).replace(/!1d[\d.]+!2d[\d.]+!3d[\d.]+/, `!1d${span}!2d${lng}!3d${lat}`).replace(/!7i\d+/, '!7i20');
    const a = await h.ask(`${SITE}/search?${new URLSearchParams({ tbm: 'map', hl: 'zh-TW', gl: 'tw', q, pb })}`);
    const o = a.state === 'ok' ? json(a.body.slice(a.body.indexOf('\n') + 1)) : null;
    return o && placesIn(o).flatMap(x => entryOf(x) ?? []);
  };
}
