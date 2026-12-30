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

// Lowest and highest latitude, then longitude. Xiamen is 5 km from 金門 and
// Fuzhou's coast 10 km from 馬祖: one box round them all takes in both.
const ISLANDS: [number, number, number, number][] = [
  [21.7, 25.7, 119.99, 122.3], // 臺灣, 小琉球, 綠島, 蘭嶼
  [23.1, 23.9, 119.25, 119.99], // 澎湖
  [24.37, 24.535, 118.205, 118.51], // 金門, 小金門
  [24.96, 25.01, 119.43, 119.48], // 烏坵
  [26.12, 26.29, 119.89, 120.03], // 南竿, 北竿
  [25.93, 26.02, 119.9, 120.0], // 莒光
  [26.33, 26.4, 120.45, 120.53] // 東引
];
export const inTaiwan = ([lat, lng]: LatLng) => ISLANDS.some(([a, b, c, d]) => lat > a && lat < b && lng > c && lng < d);

export const far = (m: number) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} 公尺` : `${(m / 1000).toFixed(1)} 公里`);
