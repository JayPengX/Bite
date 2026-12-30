/** What a shop mainly is: the word on its slip, and what 「不想吃這種」 rules out. */
export const GROUPS = {
  rice: '飯類', noodle: '麵食', breakfast: '早餐・早午餐', hotpot: '火鍋', grill: '燒烤', dumpling: '水餃湯包', japanese: '日式', korean: '韓式', southeast: '泰越南洋',
  western: '西式', fried: '炸物', veg: '素食', taiwan: '台菜熱炒', snack: '小吃', other: '餐廳'
} as const;
export type Group = keyof typeof GROUPS;

/** What a person can ask for. Only the ones reviews and signs tell apart well; bits, as a shop may sell several. */
export const RICE = 1, NOODLE = 2, BREAKFAST = 4;

export interface Hours { days: number[]; start: string; end: string }
export interface Shop {
  /** Google's own number for the place, in base 36. */
  id: string;
  n: string;
  at: [number, number];
  h: Hours[];
  /** What visitors say one person spends, from and to. */
  r?: [number, number];
  /** Its stars on Google, and from how many reviews. */
  v?: [number, number];
  /** RICE, NOODLE, BREAKFAST. */
  t: number;
  g: Group;
  /** Foods its reviews keep naming. */
  k: string[];
}
/** An area's shops, packed: hours, spends and foods are in tables, and each shop points at them. */
export interface Tile {
  h: Hours[][];
  r: [number, number][];
  k: string[];
  /** Name, where, number, hours, spend (-1: nobody said), types, group, then its foods. */
  p: [string, number, number, string, number, number, number, Group, ...number[]][];
  /** Stars and reviews, in the same order as the shops; 0: not known. */
  v?: ([number, number] | 0)[];
}
export function unpack(t: Tile): Shop[] {
  return t.p.map(([n, lat, lng, id, h, r, types, g, ...k], i) => ({ id, n, at: [lat, lng], h: t.h[h], ...(r >= 0 ? { r: t.r[r] } : {}), ...(t.v?.[i] ? { v: t.v[i] as [number, number] } : {}), t: types, g, k: k.map(i => t.k[i]) }));
}
export interface Spot { n: string; a: string; at: [number, number]; k: string }

export const TILE = 0.05;
export const tileOf = ([lat, lng]: [number, number]) => `${Math.floor(lat / TILE + 1e-9)}_${Math.floor(lng / TILE + 1e-9)}`;
