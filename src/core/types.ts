/** What a shop mainly is: the word on its slip, and what 「不想吃這種」 rules out. */
export const GROUPS = {
  rice: '飯類', noodle: '麵食', breakfast: '早餐・早午餐', hotpot: '火鍋', grill: '燒烤', dumpling: '水餃湯包', japanese: '日式', korean: '韓式', southeast: '泰越南洋',
  western: '西式', fried: '炸物', veg: '素食', taiwan: '台菜熱炒', snack: '小吃', other: '餐廳'
} as const;
export type Group = keyof typeof GROUPS;

export interface Hours { days: number[]; start: string; end: string }
/** Hours as they are kept: `12345 11:00-14:00,67 11:00-02:00`. */
export const hoursIn = (h: Hours[]) => h.map(x => `${x.days.join('')} ${x.start}-${x.end}`).join();
export const hoursOut = (s: string): Hours[] => s.split(',').map(x => { const [days, start, end] = x.split(/[ -]/); return { days: [...days].map(Number), start, end }; });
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
  /** Its own pages on Uber Eats (name/number) and foodpanda (number/name); '?': the name is there, more than once; '' or none: not there. */
  o?: [uber: string, panda: string];
  g: Group;
  /** Foods its reviews keep naming. */
  k: string[];
}
/** An area's shops, packed: hours, spends, kinds and foods are in tables, and each shop points at them. */
export interface Tile {
  /** Its corner, in hundred-thousandths of a degree. */
  at: [number, number];
  h: string[];
  g: Group[];
  r: [number, number][];
  k: string[];
  /** Name, how far north and east of the corner, number, hours, spend (-1: nobody said), kind, then its foods. */
  p: [string, number, number, string, number, number, number, ...number[]][];
  /** Stars and reviews, in the same order as the shops; 0: not known. */
  v?: ([number, number] | 0)[];
  /** Delivery pages, by the shop's place in `p`. */
  o?: Record<number, [string, string]>;
}
/** Just after a publish a server may still give the files of the page before: in another shape, it did not load. */
export function unpack(t: Tile): Shop[] {
  if (!t.at || !t.g?.every(g => g in GROUPS)) throw new Error('an area file of another shape');
  const hours = t.h.map(hoursOut);
  return t.p.map(([n, lat, lng, id, h, r, g, ...k], i) => ({ id, n, at: [(t.at[0] + lat) / 1e5, (t.at[1] + lng) / 1e5], h: hours[h], ...(r >= 0 ? { r: t.r[r] } : {}), ...(t.v?.[i] ? { v: t.v[i] as [number, number] } : {}), ...(t.o?.[i] ? { o: t.o[i] } : {}), g: t.g[g], k: k.map(i => t.k[i]) }));
}
export interface Spot { n: string; a: string; at: [number, number]; k: string }

export const TILE = 0.05;
export const tileOf = ([lat, lng]: [number, number]) => `${Math.floor(lat / TILE + 1e-9)}_${Math.floor(lng / TILE + 1e-9)}`;
