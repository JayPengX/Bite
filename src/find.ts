// Places the phone doesn't know (a school, a mall, an address), from Google through Orbit's
// server, as Orbit Transit finds them. It is told the words typed, and never where you are.
import type { Found } from './core/search.ts';
import type { LatLng } from './core/geo.ts';

/** Google counts a search and the place chosen from it as one. */
let session = '';
const once = () => (session ||= crypto.randomUUID().replace(/-/g, ''));

async function ask(body: object): Promise<any> {
  const r = await fetch('/api/bite/search', { method: 'POST', body: JSON.stringify({ ...body, s: once() }), signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(`search ${r.status}`);
  return r.json();
}
/** Words still being spelled in ㄅㄆㄇ are not a name yet. */
export const askable = (typed: string) => [...typed.trim()].length >= 2 && !/[\u3100-\u312f\u31a0-\u31bf]/.test(typed);
export const places = async (typed: string): Promise<Found[]> => (await ask({ q: typed.trim().slice(0, 60) })).items;
export async function whereIs(p: Found): Promise<LatLng> {
  const at = p.at ?? (await ask({ id: p.id })).at;
  session = '';
  return at;
}
