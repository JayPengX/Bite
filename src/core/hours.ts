// Is it open? Always by Taiwan's clock, wherever the phone thinks it is.
import type { Hours } from './types.ts';

export interface Clock { day: number; min: number; date: string }
export function taiwan(now = new Date()): Clock {
  const t = new Date(now.getTime() + 8 * 3_600_000);
  return { day: t.getUTCDay() || 7, min: t.getUTCHours() * 60 + t.getUTCMinutes(), date: t.toISOString().slice(0, 10) };
}
const mins = (s: string) => +s.slice(0, 2) * 60 + +s.slice(3, 5);

export type Open = { state: 'open'; until: string; left: number } | { state: 'closed'; next?: string } | { state: 'unknown' };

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

/** The hours of one day, 1 to 7, in minutes from its midnight: last night's end first. */
export function dayOf(hours: Hours[], day: number): [number, number][] {
  const out: [number, number][] = [];
  for (const h of hours) {
    const s = mins(h.start), e = /^(?:00:00|23:59)$/.test(h.end) ? 1440 : mins(h.end);
    if (h.days.includes(day)) out.push([s, e > s ? e : 1440]);
    if (e <= s && h.days.includes(((day + 5) % 7) + 1)) out.push([0, e]);
  }
  out.sort((a, b) => a[0] - b[0]);
  return out.reduce<[number, number][]>((l, x) => { const p = l.at(-1); if (p && x[0] <= p[1]) p[1] = Math.max(p[1], x[1]); else l.push([...x]); return l; }, []);
}
/** 11:00–14:00、17:00–02:00, as the door says it, or 公休. */
export function dayWords(hours: Hours[], day: number): string {
  const of = hours.filter(h => h.days.includes(day)).sort((a, b) => mins(a.start) - mins(b.start));
  return of.some(h => h.start === '00:00' && /^(?:00:00|23:59)$/.test(h.end)) ? '24 小時' : of.map(h => `${h.start}–${h.end === '23:59' ? '24:00' : h.end}`).join('、') || '公休';
}
