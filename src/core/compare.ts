// The shop's price beside its delivery-app price. Only ever the same branch's
// own two prices for the same dish: never a chain's announced price against one
// branch, never two sizes, never a guess at fees.
import type { Offer } from './filter.ts';

export interface Compared { store: number; delivery: number; diff: number; percent: number }

export function compare(o: Offer): Compared | null {
  const { p, d, f } = o.dish;
  if (o.from !== 'shop' || o.old || f || !d || !(p > 0)) return null;
  // More than double is two different things under one name.
  if (d > p * 2 || d < p / 2) return null;
  return { store: p, delivery: d, diff: d - p, percent: Math.round(((d - p) / p) * 100) };
}
