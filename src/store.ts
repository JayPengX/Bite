// What stays on the phone: the filters and the meals chosen. Never where the
// person is, not even the place they searched for.
import { START, type Want } from './core/filter.ts';
import { plain } from './core/pick.ts';

export interface Meal { dish: string; shop: string; price: number; on: string }
export interface Saved { want: Want; meals: Meal[] }

/** Carries `Saved` between devices. Switched off: Bite works whole without it. */
export interface Sync { push(saved: Saved): void }
export const sync: Sync | null = null as Sync | null;

const KEY = 'bite.v1';
const list = <T>(x: unknown, ok: (v: any) => boolean): T[] => (Array.isArray(x) ? x.filter(ok) : []);

export function read(raw: string | null): Saved {
  let j: any = null;
  try {
    j = JSON.parse(raw ?? '');
  } catch {
    /* first visit, or storage someone else wrote */
  }
  const w = j?.want ?? {};
  return {
    want: {
      budget: typeof w.budget === 'number' && w.budget > 0 ? w.budget : null,
      radius: [500, 1000, 2000, 4000].includes(w.radius) ? w.radius : START.radius,
      mode: ['any', 'in', 'out', 'del'].includes(w.mode) ? w.mode : 'any',
      avoid: list(w.avoid, v => typeof v === 'string'),
      closed: w.closed === true,
      priced: w.priced === true
    },
    meals: list<Meal>(j?.meals, v => typeof v?.dish === 'string' && typeof v?.on === 'string').slice(0, 60)
  };
}

const store = (): Storage | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};
export const load = () => read(store()?.getItem(KEY) ?? null);
export function save(s: Saved) {
  try {
    store()?.setItem(KEY, JSON.stringify(s));
  } catch {
    /* a full or private store: this visit still works */
  }
  sync?.push(s);
}

/** Dishes eaten in the last week, to offer them less. */
export const lately = (meals: Meal[], today: string) =>
  new Set(meals.filter(m => Date.parse(today) - Date.parse(m.on) <= 7 * 86_400_000).map(m => plain(m.dish)));
