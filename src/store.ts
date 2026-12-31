// What stays on the phone: the filters, the shops eaten at, turned down for good
// or found shut, which kinds get a yes, and the places looked up. Never where the person is.
import { RADII, START, type Want } from './core/round.ts';
import { GROUPS, type Group, type Shop, type Spot } from './core/types.ts';

export interface Ate { id: string; n: string; g: Group; on: string }
export interface Off { n: string; on: string; why: 'never' | 'shut' }
export interface Book {
  want: Want;
  ate: Ate[];
  off: Record<string, Off>;
  /** Yes and no to each kind, from -5 to 5. */
  taste: Partial<Record<Group, number>>;
  /** The shop just chosen, for when they get there and it is shut. */
  going?: { shop: Shop; at: number };
  /** The last places looked up, newest first. */
  been: Spot[];
}

const KEY = 'bite.v2';
/** Eaten there this recently, or found shut: not offered. */
export const AGAIN = 14, SHUT = 30, GOING = 3 * 3_600_000;

const BEEN = 5;
export function visited(b: Book, p: Spot) {
  b.been = [p, ...b.been.filter(x => x.n !== p.n || x.a !== p.a)].slice(0, BEEN);
}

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
    taste: pairs<number>(j?.taste, (v, k) => k in GROUPS && typeof v === 'number' && Math.abs(v) <= 5),
    been: (Array.isArray(j?.been) ? j.been : []).filter((p: any) => typeof p?.n === 'string' && typeof p.a === 'string' && typeof p.k === 'string' && Array.isArray(p.at) && p.at.length === 2 && p.at.every(Number.isFinite)).slice(0, BEEN),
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
/** Kinds eaten today or yesterday. */
export const lately = (b: Book, today: string) => new Set(b.ate.filter(a => days(a.on, today) < 2).map(a => a.g));
export function likes(b: Book, g: Group, by: 1 | -1) {
  b.taste[g] = Math.max(-5, Math.min(5, (b.taste[g] ?? 0) + by));
}
