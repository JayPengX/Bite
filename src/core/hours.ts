// Is it open? Always by Taiwan's clock, wherever the phone thinks it is.
import type { Hours } from './types.ts';

export interface Clock { day: number; min: number; date: string }
export function taiwan(now = new Date()): Clock {
  const t = new Date(now.getTime() + 8 * 3_600_000);
  return { day: t.getUTCDay() || 7, min: t.getUTCHours() * 60 + t.getUTCMinutes(), date: t.toISOString().slice(0, 10) };
}
const mins = (s: string) => +s.slice(0, 2) * 60 + +s.slice(3, 5);

/** `dish`: it is the dish that has the times, not the door. */
export type Open = { state: 'open'; until: string; left: number; dish?: true } | { state: 'closed'; next?: string; dish?: true } | { state: 'unknown' };

export function openAt(hours: Hours[] | undefined, c: Clock): Open {
  if (!hours?.length) return { state: 'unknown' };
  let best: { until: string; left: number } | null = null;
  let next: { at: number; s: string } | null = null;
  for (const h of hours) {
    const s = mins(h.start);
    let e = mins(h.end);
    // 18:00–02:00 runs into the next day, and 00:00–00:00 is all day.
    if (e <= s) e += 1440;
    for (const d of h.days) {
      const gap = (d - c.day + 7) % 7;
      const spans = gap === 0 ? [0] : gap === 6 ? [-1440] : [];
      for (const o of spans)
        if (c.min >= s + o && c.min < e + o && (!best || e + o - c.min > best.left)) best = { until: h.end, left: e + o - c.min };
      if (gap === 0 && s > c.min && (!next || s < next.at)) next = { at: s, s: h.start };
    }
  }
  if (best) {
    // A day cut at midnight goes on in the next day's first hours.
    if (/^(?:00:00|23:59|24:00)$/.test(best.until)) {
      const on = hours.find(h => h.start === '00:00' && h.days.includes((c.day % 7) + 1) && mins(h.end) < 720 && mins(h.end) > 0);
      if (on) return { state: 'open', until: on.end, left: best.left + mins(on.end) };
    }
    return { state: 'open', ...best };
  }
  return { state: 'closed', ...(next ? { next: next.s } : {}) };
}

/** A dish served for part of the day, in a shop that may be open for more. */
export function servedAt(shop: Open, served: Hours[] | undefined, c: Clock): Open {
  if (!served || shop.state === 'closed') return shop;
  const o = openAt(served, c);
  if (o.state === 'closed') return { ...o, dish: true };
  return o.state === 'open' && (shop.state !== 'open' || o.left < shop.left) ? { ...o, dish: true } : shop;
}
