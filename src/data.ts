// The area files, and nothing else, come from the network. An area is about
// 5 km across: its name is the closest Bite's own site ever gets to where you are.
import { tilesAround, type LatLng } from './core/geo.ts';
import { unpack, type Shop, type Spot, type Tile } from './core/types.ts';

export interface Index { built: string; shops: number; tiles: string[] }

const memory = new Map<string, Promise<any>>();
function ask<T>(path: string, read: (x: any) => T = x => x): Promise<T> {
  let p = memory.get(path);
  if (!p) {
    p = fetch(`./data/${path}`, { signal: AbortSignal.timeout(20_000) }).then(async r => {
      if (!r.ok) throw new Error(`${path} ${r.status}`);
      return read(await r.json());
    });
    p.catch(() => memory.delete(path));
    memory.set(path, p);
  }
  return p;
}

export const index = () => ask<Index>('index.json');
export const spots = () => ask<Spot[]>('spots.json');
export async function shopsAround(at: LatLng, radius: number): Promise<Shop[]> {
  const have = new Set((await index()).tiles);
  return (await Promise.all(tilesAround(at, radius).filter(t => have.has(t)).map(t => ask(`t/${t}.json`, x => unpack(x as Tile))))).flat();
}
