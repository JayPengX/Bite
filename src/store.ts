// What stays on the phone: the filters, the shops eaten at, turned down for good
// or found shut, and which kinds get a yes. Never where the person is.
import { RADII, START, type Want } from './core/round.ts';
import { GROUPS, type Group, type Shop } from './core/types.ts';

export interface Ate { id: string; n: string; g: Group; on: string }
export interface Off { n: string; on: string; why: 'never' | 'shut' }
export interface Book {
  want: Want;
  ate: Ate[];
  off: Record<string, Off>;
  /** Shops that turned out not to sell a type: its bits. */
  not: Record<string, number>;
  /** Yes and no to each kind, from -5 to 5. */
  taste: Partial<Record<Group, number>>;
  /** The shop just chosen, for when they get there and it is shut. */
  going?: { shop: Shop; type: number; at: number };
}

const KEY = 'bite.v2';
/** Eaten there this recently, or found shut: not offered. */
export const AGAIN = 14, SHUT = 30, GOING = 3 * 3_600_000;

const isDay = (v: unknown) => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v);
export function read(raw: string | null): Book {
  let j: any = null;
  try { j = JSON.parse(raw ?? ''); } catch { /* first visit, or storage someone else wrote */ }
  const pairs = <T>(o: any, ok: (v: any, k: string) => boolean): Record<string, T> => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k, v]) => ok(v, k))) as Record<string, T>;
  const w = j?.want ?? {}, s = j?.going?.shop;
  return {
    want: { budget: typeof w.budget === 'number' && w.budget > 0 ? w.budget : null, radius: RADII.includes(w.radius) ? w.radius : START.radius },
    ate: (Array.isArray(j?.ate) ? j.ate : []).filter((a: any) => typeof a?.id === 'string' && typeof a.n === 'string' && a.g in GROUPS && isDay(a.on)).slice(0, 100),
    off: pairs<Off>(j?.off, v => typeof v?.n === 'string' && isDay(v.on) && (v.why === 'never' || v.why === 'shut')),
    not: pairs<number>(j?.not, v => typeof v === 'number'),
    taste: pairs<number>(j?.taste, (v, k) => k in GROUPS && typeof v === 'number' && Math.abs(v) <= 5),
    ...(typeof s?.id === 'string' && typeof s.n === 'string' && Array.isArray(s.at) && typeof j.going.at === 'number' ? { going: j.going } : {})
  };
}

const store = (): Storage | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
export function load(): Book {
  // The first Bite, which picked dishes.
  try { store()?.removeItem('bite.v1'); } catch { /* nothing to clear */ }
  return read(store()?.getItem(KEY) ?? null);
}
export function save(b: Book) {
  try { store()?.setItem(KEY, JSON.stringify(b)); } catch { /* a full or private store: this visit still works */ }
}

const days = (on: string, today: string) => (Date.parse(today) - Date.parse(on)) / 86_400_000;
/** Shops not to offer today. */
export function hidden(b: Book, today: string): Set<string> {
  return new Set([
    ...b.ate.filter(a => days(a.on, today) < AGAIN).map(a => a.id),
    ...Object.entries(b.off).filter(([, o]) => o.why === 'never' || days(o.on, today) < SHUT).map(([id]) => id)
  ]);
}
export function likes(b: Book, g: Group, by: 1 | -1) {
  b.taste[g] = Math.max(-5, Math.min(5, (b.taste[g] ?? 0) + by));
}
/** What the person has said a shop does not sell, taken off it. */
export const corrected = (b: Book, s: Shop): Shop => (b.not[s.id] ? { ...s, t: s.t & ~b.not[s.id] } : s);
