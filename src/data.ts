// The area files, and nothing else, come from the network. An area is about
// 5 km across: its name is the closest Bite's own site ever gets to where you are.
import { metres, tilesAround, type LatLng } from './core/geo.ts';
import type { ChainMenu, Shop, Spot, Tile } from './core/types.ts';

export interface Index {
  built: string;
  map: string;
  shops: number;
  dishes: number;
  sources: { id: string; name: string; site: string; shops: number }[];
  tiles: string[];
  near: string[];
}
export class Offline extends Error {}

const memory = new Map<string, Promise<any>>();
function ask<T>(path: string): Promise<T> {
  let p = memory.get(path);
  if (!p) {
    p = fetch(`./data/${path}`, { signal: AbortSignal.timeout(20_000) })
      .then(r => {
        if (!r.ok) throw new Error(`${path} ${r.status}`);
        return r.json();
      })
      .catch(e => {
        memory.delete(path);
        throw new Offline(String(e));
      });
    memory.set(path, p);
  }
  return p;
}

export const index = () => ask<Index>('index.json');
export const spots = () => ask<Spot[]>('spots.json');
export const chains = () => ask<ChainMenu[]>('chains.json');

export async function shopsAround(at: LatLng, radius: number): Promise<Shop[]> {
  const have = new Set((await index()).tiles);
  const got = await Promise.all(tilesAround(at, radius).filter(t => have.has(t)).map(t => ask<Tile>(`t/${t}.json`)));
  return got.flatMap(t => t.shops);
}

export interface Neighbour { name: string; at: LatLng; away: number }
/** Restaurants whose menus Bite doesn't have. */
export async function others(at: LatLng, radius: number, max = 12): Promise<Neighbour[]> {
  const have = new Set((await index()).near);
  const got = await Promise.all(tilesAround(at, radius).filter(t => have.has(t)).map(t => ask<[string, number, number][]>(`n/${t}.json`)));
  return got.flat().map(([name, lat, lng]) => ({ name, at: [lat, lng] as LatLng, away: metres(at, [lat, lng]) }))
    .filter(n => n.away <= radius).sort((a, b) => a.away - b.away).slice(0, max);
}
