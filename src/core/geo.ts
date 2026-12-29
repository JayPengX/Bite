import { TILE, tileOf } from './types.ts';

export type LatLng = [number, number];

/** Straight-line metres; good to a metre or two at these distances. */
export function metres(a: LatLng, b: LatLng): number {
  const x = (a[1] - b[1]) * 111_320 * Math.cos(((a[0] + b[0]) / 2) * (Math.PI / 180));
  return Math.hypot((a[0] - b[0]) * 110_574, x);
}

/** The areas a circle touches: all that is ever asked for, never the point. */
export function tilesAround(at: LatLng, radius: number): string[] {
  const dLat = radius / 110_574, dLng = radius / (111_320 * Math.cos(at[0] * (Math.PI / 180)));
  const out: string[] = [];
  const row = (v: number) => Math.floor(v / TILE + 1e-9);
  for (let i = row(at[0] - dLat); i <= row(at[0] + dLat); i++)
    for (let j = row(at[1] - dLng); j <= row(at[1] + dLng); j++) out.push(tileOf([(i + 0.5) * TILE, (j + 0.5) * TILE]));
  return out;
}

export const inTaiwan = ([lat, lng]: LatLng) => lat > 21.7 && lat < 26.5 && lng > 118 && lng < 122.3;

export const far = (m: number) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} 公尺` : `${(m / 1000).toFixed(1)} 公里`);
