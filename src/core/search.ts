// Finding a place to start from, on the phone: what is typed goes nowhere.
import type { Spot } from './types.ts';

export const fold = (s: string) => s.normalize('NFKC').replace(/台/g, '臺').replace(/[\s·．.]/g, '').toLowerCase();
const RANK: Record<string, number> = { rail: 0, metro: 1, place: 1, market: 2, district: 1, campus: 3 };

export function search(spots: Spot[], typed: string, max = 8): Spot[] {
  const q = fold(typed), stem = q.replace(/(?:車站|捷運站|站)$/, '');
  if (!q) return [];
  const hits: [number, Spot][] = [];
  for (const s of spots) {
    const n = fold(s.n), whole = fold(s.a) + n;
    const at = n === q || whole === q || n === `${stem}站` ? 0 : n.startsWith(q) || (stem && n.startsWith(stem)) ? 2 : n.includes(q) || (stem && n.includes(stem)) ? 4 : whole.includes(q) ? 6 : -1;
    if (at >= 0) hits.push([at + (RANK[s.k] ?? 3) * 0.4 + n.length * 0.02, s]);
  }
  return hits.sort((a, b) => a[0] - b[0]).slice(0, max).map(h => h[1]);
}
