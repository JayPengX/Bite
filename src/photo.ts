// A shop's own photo, from Google through Orbit's server, which is told which shop,
// never where you are. Kept while the page is open, no longer.
import type { Shop } from './core/types.ts';

export interface Photo { src: string; by?: [name: string, page: string] }
/** Why there is none: this shop has none, this month's are used up, or it did not come. */
export type NoPhoto = 'none' | 'full' | 'failed';

const had = new Map<string, Photo | NoPhoto>();
export const photoHad = (s: Shop) => had.get(s.id);

/** Who took it, and their page on Google Maps if it is one. */
export function takenBy(header: string | null): Photo['by'] {
  try {
    const [name, page] = JSON.parse(decodeURIComponent(header!));
    return typeof name === 'string' && name ? [name, /^https:\/\/(www\.|maps\.)?google\.com\/maps\//.test(page) ? page : ''] : undefined;
  } catch { return undefined; }
}
export const whyNot = (status: number, code: unknown): NoPhoto => (status === 404 && code === 'NO_PHOTO' ? 'none' : status === 429 && code === 'CAP_REACHED' ? 'full' : 'failed');

/** This month's are used up: no more is asked till the page opens again. */
let none = false;
export const photosOut = () => none;
export async function photoOf(s: Shop): Promise<Photo | NoPhoto> {
  const was = had.get(s.id);
  if (was) return was;
  let got: Photo | NoPhoto = 'failed';
  try {
    const r = await fetch('/api/bite/photo', { method: 'POST', body: JSON.stringify({ id: s.id, n: s.n, at: s.at }), signal: AbortSignal.timeout(20_000) });
    got = r.ok ? { src: URL.createObjectURL(await r.blob()), by: takenBy(r.headers.get('X-Photo-By')) } : whyNot(r.status, (await r.json().catch(() => null))?.code);
  } catch { /* offline, or too slow */ }
  // One that did not come may the next time.
  if (got === 'full') none = true;
  if (got !== 'failed') had.set(s.id, got);
  return got;
}
