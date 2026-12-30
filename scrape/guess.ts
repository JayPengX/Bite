// What a dish most likely costs where nobody wrote its price down: what the
// same dish costs at the nearest shops that did, moved up or down by how dear
// the shop is. Always a range, and always said to be a guess: it is never
// counted or shown as a price. `node scrape/guess.ts` hides real prices and
// says how often the range holds them.
import { pathToFileURL } from 'node:url';
import { readMenus, readSnacks } from './build.ts';
import { STYLE_OF } from './known.ts';
import type { Style } from './dish.ts';
import { readPlaces, type Place } from './said.ts';

type At = [number, number];
type Spend = [number, number] | undefined;
interface Known { shop: string; at: At; p: number; r?: Spend }
export interface Guess { lo: number; hi: number }

const metres = (a: At, b: At) => Math.hypot((a[0] - b[0]) * 110_600, (a[1] - b[1]) * 101_500);
const plain = (n: string) => n.replace(/[(（].*?[)）]|\s/g, '').replace(/鹹酥雞/, '鹽酥雞').replace(/鹹水雞/, '鹽水雞');
// The plainest dish inside a name: 帶骨紅燒牛肉麵 is priced as 牛肉麵 is.
const CORES = [...STYLE_OF.keys()].filter(n => n.length >= 2).sort((a, b) => b.length - a.length);
const cores = new Map<string, string>();
export function core(n: string): string {
  let c = cores.get(n);
  if (c === undefined) {
    c = CORES.find(k => n.endsWith(k)) ?? '';
    cores.set(n, c);
  }
  return c;
}
const at = (xs: number[], q: number) => {
  const i = (xs.length - 1) * q;
  const a = Math.floor(i);
  return xs[a] + ((xs[a + 1] ?? xs[a]) - xs[a]) * (i - a);
};
const up = (xs: number[]) => [...xs].sort((a, b) => a - b);
const median = (xs: number[]) => at(up(xs), 0.5);
/** What people say they spend, as one word. */
const purse = (r: Spend) => (r ? `${r[0]}-${r[1]}` : '?');
function push<T>(m: Map<string, T[]>, k: string, v: T) {
  const l = m.get(k);
  if (l) l.push(v);
  else m.set(k, [v]);
}

/** One shop's price for a dish, in logs, as a shop of ordinary spend would ask it. */
interface Point { shop: string; at: At; v: number }
const CELL = 0.05;
const cellOf = (p: At) => [Math.floor(p[0] / CELL), Math.floor(p[1] / CELL)] as const;
const NEAREST = 40;
/** Wider than this says too little to be worth showing. */
const WIDEST = 3;

export class Prices {
  private names = new Map<string, Map<string, Point[]>>();
  private bases = new Map<string, Map<string, Point[]>>();
  private styles = new Map<string, Map<string, Point[]>>();
  private found = new Map<string, Point[]>();
  /** How far off the usual a shop with that spend is, in logs. */
  private lift = new Map<string, number>();

  constructor(all: Priced[]) {
    const names = new Map<string, Known[]>();
    const bases = new Map<string, Known[]>();
    const styles = new Map<string, Known[]>();
    for (const { n, s, k } of all) {
      if (s) push(styles, s, k);
      const name = plain(n);
      push(names, name, k);
      if (core(name)) push(bases, core(name), k);
    }
    const off = new Map<string, number[]>();
    for (const ks of bases.values()) {
      if (ks.length < 20) continue;
      const mid = median(ks.map(k => Math.log(k.p)));
      for (const k of ks) push(off, purse(k.r), Math.log(k.p) - mid);
    }
    for (const [r, xs] of off) if (xs.length >= 40) this.lift.set(r, median(xs));
    for (const [from, to] of [[names, this.names], [bases, this.bases], [styles, this.styles]] as const)
      for (const [n, ks] of from) if (ks.length >= 12) to.set(n, this.points(ks));
  }
  private level = (r: Spend) => (this.lift.get(purse(r)) ?? 0) * 0.8;

  /** Each shop once, by where it is. */
  private points(ks: Known[]): Map<string, Point[]> {
    const by = new Map<string, Known[]>();
    for (const k of ks) push(by, k.shop, k);
    const out = new Map<string, Point[]>();
    for (const [shop, l] of by) push(out, cellOf(l[0].at).join(), { shop, at: l[0].at, v: Math.log(median(l.map(k => k.p))) - this.level(l[0].r) });
    return out;
  }

  /** The nearest shops with a price for it, looked for once a kilometre or so. */
  protected around(list: Map<string, Point[]>, key: string, spot: At): Point[] {
    const mid: At = [Math.round(spot[0] * 100) / 100, Math.round(spot[1] * 100) / 100];
    const id = `${key}|${mid[0]}|${mid[1]}`;
    const was = this.found.get(id);
    if (was) return was;
    const [a, b] = cellOf(mid);
    // A dish few shops make: all of them.
    const few = list.size < 60;
    const got: Point[] = few ? [...list.values()].flat() : [];
    let left = few ? 0 : 2;
    // Two rings more once there are enough: a ring's corners are further off than the next one's sides.
    for (let r = 0; r < 90 && left; r++) {
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r) got.push(...(list.get(`${a + i},${b + j}`) ?? []));
      if (got.length > NEAREST) left--;
    }
    const out = got.map(x => ({ x, d: metres(x.at, mid) })).sort((x, y) => x.d - y.d).slice(0, NEAREST + 1).map(({ x }) => x);
    this.found.set(id, out);
    return out;
  }

  /** `kind`: only the kind of food is known, so what a dish of that style costs will do. */
  guess(n: string, shop: string, spot: At, r?: Spend, kind?: Style): Guess | null {
    const name = plain(n);
    const c = core(name);
    for (const [list, key] of [[this.names.get(name), name], [this.bases.get(c), `~${c}`], [kind && this.styles.get(kind), `*${kind}`]] as const) {
      if (!list) continue;
      const xs = up(this.around(list, key, spot).filter(x => x.shop !== shop).slice(0, NEAREST).map(x => x.v + this.level(r)));
      if (xs.length < 12) continue;
      const lo = Math.exp(at(xs, 0.12));
      const hi = Math.exp(at(xs, 0.88));
      const step = (p: number) => (p < 200 ? 5 : p < 500 ? 10 : 50);
      const g = { lo: Math.floor(lo / step(lo)) * step(lo), hi: Math.ceil(hi / step(hi)) * step(hi) };
      if (g.lo > 0 && g.hi / g.lo <= WIDEST) return g;
    }
    return null;
  }
}

/** What one person most likely spends where nobody said: what most say at the nearest shops of that kind. */
export class Spends extends Prices {
  private said = new Map<string, Map<string, Point[]>>();
  private of = new Map<string, [number, number]>();
  constructor(places: Place[]) {
    super([]);
    for (const p of places) {
      if (!p.r || !p.d.length) continue;
      this.of.set(p.c, p.r);
      const by = this.said.get(p.d[0].s) ?? new Map<string, Point[]>();
      this.said.set(p.d[0].s, by);
      push(by, cellOf(p.at).join(), { shop: p.c, at: p.at, v: 0 });
    }
  }
  spend(p: Place): [number, number] | null {
    const list = p.d.length ? this.said.get(p.d[0].s) : undefined;
    if (!list) return null;
    const count = new Map<string, number>();
    const near = this.around(list, p.d[0].s, p.at).filter(x => x.shop !== p.c).slice(0, NEAREST);
    for (const x of near) count.set(purse(this.of.get(x.shop)), (count.get(purse(this.of.get(x.shop))) ?? 0) + 1);
    const [best, n] = [...count].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
    // Only where most of them agree.
    return near.length >= 12 && n >= near.length * 0.5 ? (best.split('-').map(Number) as [number, number]) : null;
  }
}

export interface Priced { n: string; s?: Style; k: Known }
/** Every price really seen: ordering pages, photographed menus, reviews. */
export function known(places: Place[]): Priced[] {
  const out: Priced[] = [];
  for (const [n, shop, lat, lng, p] of readSnacks()) out.push({ n, k: { shop, at: [lat, lng], p } });
  for (const s of readMenus()) for (const d of s.menu ?? []) if (d.p) out.push({ n: d.n, s: d.s, k: { shop: s.id, at: s.at, p: d.p } });
  for (const p of places) for (const d of p.d) if (d.p) out.push({ n: d.n, s: d.s, k: { shop: p.c, at: p.at, p: d.p, r: p.r } });
  return out;
}

function main() {
  const places = readPlaces();
  const all = known(places);
  const prices = new Prices(all);
  let x = Number(process.argv[2] ?? 1);
  const random = () => {
    x = (x * 48271) % 2147483647;
    return x / 2147483647;
  };
  // One dish a shop, of the shops most like the ones to be guessed for.
  const priced = places.filter(p => p.d.some(d => d.p)).map(p => ({ p, k: random() })).sort((a, b) => a.k - b.k).slice(0, 4000);
  const got = priced.map(({ p }) => {
    const ds = p.d.filter(d => d.p);
    const d = ds[Math.floor(random() * ds.length)];
    return { p, d, g: prices.guess(d.n, p.c, p.at, p.r) };
  });
  const ok = got.flatMap(t => (t.g ? [{ ...t, g: t.g }] : []));
  const inside = ok.filter(t => t.d.p! >= t.g.lo && t.d.p! <= t.g.hi).length;
  const off = up(ok.map(t => Math.abs(t.d.p! / Math.sqrt(t.g.lo * t.g.hi) - 1)));
  const wide = up(ok.map(t => t.g.hi / t.g.lo));
  console.log(`${all.length} real prices. Hidden ${got.length}: a guess for ${ok.length}; the range held ${((100 * inside) / ok.length).toFixed(1)}%`);
  console.log(`middle off by ${(100 * at(off, 0.5)).toFixed(0)}% (half), ${(100 * at(off, 0.9)).toFixed(0)}% (nine in ten); top is ${at(wide, 0.5).toFixed(2)}x the bottom (half), ${at(wide, 0.9).toFixed(2)}x (nine in ten)`);
  for (const t of ok.slice(0, 12)) console.log(`  ${t.d.n} real $${t.d.p}, guess $${t.g.lo}-${t.g.hi}, spend ${purse(t.p.r)}`);
  // Were only its kind known: does the range hold what a dish there usually costs?
  const kinds = priced.flatMap(({ p }) => {
    const ds = p.d.filter(d => d.p);
    const g = ds.length >= 3 && prices.guess('　', p.c, p.at, p.r, ds[0].s);
    return g ? [{ p: median(ds.filter(d => d.s === ds[0].s).map(d => d.p!)), g }] : [];
  });
  console.log(`by kind alone: ${kinds.length} shops, the range held ${((100 * kinds.filter(k => k.p >= k.g.lo && k.p <= k.g.hi).length) / kinds.length).toFixed(1)}%`);
  const spends = new Spends(places);
  const told = places.filter(p => p.r && p.d.length).map(p => ({ p, k: random() })).sort((a, b) => a.k - b.k).slice(0, 6000).flatMap(({ p }) => { const e = spends.spend(p); return e ? [{ r: p.r!, e }] : []; });
  console.log(`spend: said for ${told.length} of 6000 hidden; the same range for ${((100 * told.filter(t => purse(t.r) === purse(t.e)).length) / told.length).toFixed(1)}%, no higher for ${((100 * told.filter(t => t.r[1] <= t.e[1]).length) / told.length).toFixed(1)}%`);
  const none = places.filter(p => p.d.length && !p.d.some(d => d.p));
  const can = none.filter(p => p.d.some(d => prices.guess(d.n, p.c, p.at, p.r, d.v === -1 ? d.s : undefined))).length;
  const kind = none.filter(p => p.d.every(d => d.v === -1)).length;
  console.log(`${places.length} places: ${places.filter(p => p.d.some(d => d.p)).length} with a real price, ${can} more could have a guess, ${kind} of the unpriced are only a kind of food, ${places.filter(p => !p.d.length).length} nothing`);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
