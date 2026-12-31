// Finding a place to start from: the stations, districts and markets the phone knows, then
// what Google knows (find.ts), in one list. Ranked and folded as Orbit Transit's search is.
import { metres, type LatLng } from './geo.ts';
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

/** A place from Google; without `at` it is asked for when chosen. `big`: a mall, a school, a sight. */
export interface Found { id?: string; n: string; a: string; at?: LatLng; k: string }

const CITY = /^臺?(?:臺北|新北|桃園|臺中|臺南|高雄|基隆|新竹|苗栗|彰化|南投|雲林|嘉義|屏東|宜蘭|花蓮|臺東|澎湖|金門|連江)[市縣]?/;
const PART = /(?:停車[場格]|出入?口|\d+號?門|門口|倉庫|廁所|站牌|月台|服務[台臺]|售票處|atm)$/i;
/** The place asked for, then its parts and the shops in it: 駁二藝術特區 before its C5倉庫. */
function tier(f: Found, typed: string): number {
  const bare = (s: string) => { const n = fold(s); return n.replace(CITY, '') || n; };
  // 台大 is 國立臺灣大學, and no letter of it.
  const core = bare(typed), n = bare(f.n), uni = /^(\p{Script=Han})大$/u.exec(core), at = uni && new RegExp(`${uni[1]}.大學$`, 'u').test(n) ? 0 : n.indexOf(core), branch = /^\S+\s+\S{1,6}店$/.test(f.n.trim());
  const part = (!branch && at === 0 && /\S\s+.*\p{Script=Han}/u.test(f.n.trim())) || /[(（]/.test(f.n) || PART.test(f.n.trim());
  const shop = at > 0 && (/[a-z]{2,}/.test(n.slice(0, at)) || /[-－–]/.test(f.n));
  // A mall by that name comes before the shops that borrow it.
  if (f.k === 'big' && !part && at >= 0) return uni && !n.endsWith('大學') ? 0.5 : 0;
  return 0.5 + (part ? 3 : 0) + (shop ? 1 : 0) + (at === 0 ? 0 : at > 0 ? 1 : 2);
}
const station = (s: string) => fold(s).replace(/^(?:臺鐵|臺灣高鐵|高鐵|捷運)/, '').replace(/(?:火車站|車站|捷運站|高鐵站|站)$/, '');
const near = (a: Found, b: Found, m: number) => !!a.at && !!b.at && metres(a.at, b.at) < m;
function same(a: Found, b: Found): boolean {
  if (a.id && a.id === b.id) return true;
  const x = fold(a.n).replace(/[()（）\-]/g, ''), y = fold(b.n).replace(/[()（）\-]/g, '');
  // One without a position: the same name in the same town.
  if (x === y) return near(a, b, 300) || ((!a.at || !b.at) && (fold(b.a).startsWith(fold(a.a)) || fold(a.a).startsWith(fold(b.a))));
  if (/^(?:rail|metro)$/.test(a.k) && station(a.n) === station(b.n)) return near(a, b, 450);
  return Math.min(x.length, y.length) >= 3 && (x.includes(y) || y.includes(x)) && near(a, b, 150);
}
/** One list: what the phone knows by that name, Google's, then what the phone knows that only has it somewhere. */
export function merged(known: Spot[], google: Found[], typed: string, max = 8): Found[] {
  const q = fold(typed), mine = search(known, typed), sure = mine.filter(s => fold(s.n).startsWith(q) || station(s.n) === station(typed));
  const theirs = google.map((f, i) => ({ f, i, t: tier(f, typed) })).sort((a, b) => a.t - b.t || a.i - b.i).map(x => x.f);
  const out: Found[] = [];
  for (const f of [...sure.slice(0, 4), ...theirs, ...mine.filter(s => !sure.includes(s)), ...sure.slice(4)]) if (!out.some(o => same(o, f))) out.push(f);
  return out.slice(0, max);
}
