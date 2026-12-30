// Google Maps: the places with no menu online. Each place's own entry says what
// kind of place it is, when it opens, which dishes its reviews and photo
// captions name, the prices they quote and where the menu was photographed.
// Never kept: a review's own words, who wrote it, or a phone number.
import { existsSync, readFileSync } from 'node:fs';
import { inTaiwan } from '../../src/core/geo.ts';
import { parsed, spotOf, type Hours, type Http, type Shop, type Source } from '../shop.ts';

const SITE = 'https://www.google.com';
const get = (o: any, ...path: number[]): any => path.reduce((x, i) => (Array.isArray(x) ? x[i] : undefined), o);
export const nameKey = (s: string) => s.normalize('NFKC').replace(/台/g, '臺').toLowerCase().replace(/[(（[【].*?[)）\]】]/g, '').replace(/[^\p{L}\p{N}]/gu, '');
const metres = (a: [number, number], b: [number, number]) =>
  Math.hypot((a[0] - b[0]) * 110_600, (a[1] - b[1]) * 111_300 * Math.cos((a[0] * Math.PI) / 180));

/** Every place in an answer, wherever the page put it. */
export function placesIn(o: any, out: any[] = []): any[] {
  if (!Array.isArray(o)) return out;
  if (typeof o[11] === 'string' && typeof o[10] === 'string' && o[10].includes(':0x')) out.push(o);
  else for (const v of o) placesIn(v, out);
  return out;
}

/** The same place: the names agree, and it is where the map says. */
export function sameName(a: string, b: string): boolean {
  const x = nameKey(a), y = nameKey(b);
  if (x.length < 2 || y.length < 2) return false;
  const [s, l] = x.length < y.length ? [x, y] : [y, x];
  if (s === l) return true;
  // A short name inside a long one says little: 小吃 is in half of them.
  if (s.length >= 3 && l.includes(s)) return true;
  let n = 0;
  while (n < s.length && s[n] === l[n]) n++;
  return n >= 4 && n >= s.length * 0.6;
}

const DAY: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7 };
const clock = (t: any): string | null => {
  if (!Array.isArray(t)) return null;
  const h = t[0] ?? 0, m = t[1] ?? 0;
  return h >= 0 && h <= 24 && m >= 0 && m < 60 ? `${String(h % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}` : null;
};
export function hoursOf(week: any): Hours[] {
  if (!Array.isArray(week)) return [];
  const by = new Map<string, number[]>();
  for (const d of week) {
    // A holiday's hours are not the week's.
    const day = DAY[String(d?.[0] ?? '').slice(-1)];
    if (!day || !Array.isArray(d[3])) continue;
    for (const s of d[3]) {
      const all = /24\s*小時/.test(s?.[0] ?? '');
      const from = all ? '00:00' : clock(get(s, 1, 0)), to = all ? '23:59' : clock(get(s, 1, 1));
      if (from && to && (all || from !== to)) by.set(`${from}-${to}`, [...(by.get(`${from}-${to}`) ?? []), day]);
    }
  }
  return [...by].map(([k, days]) => ({ days: [...new Set(days)].sort(), start: k.slice(0, 5), end: k.slice(6) }));
}

/** 每人消費 as reviewers ticked it: how many said each range. */
export function spentOf(o: any): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of get(o, 175, 9, 0, 0) ?? []) {
    const m = /"\$([\d,]+)-([\d,]+)"/.exec(JSON.stringify(r) ?? '');
    if (m) out[`${m[1]}-${m[2]}`.replace(/,/g, '')] = (out[`${m[1]}-${m[2]}`.replace(/,/g, '')] ?? 0) + 1;
  }
  return out;
}

const month = (micros: unknown) => (Number(micros) > 1e15 ? new Date(Number(micros) / 1000).toISOString().slice(0, 7) : '');
const MONEY = /([\p{Script=Han}]{2,12})(?:[(（][^)）\n]{1,8}[)）])?[ :：=~\-—–.…]{0,4}(?:(?:NT\s?\$?|＄|\$)\s?(\d{2,4})(?!\d|\s?[-~–/%])|(\d{2,4})\s?(?:元|塊錢?(?!裝)|\$))/gu;
/** From the reviews on show: captions, dishes with a price, photos of the menu. */
export function shownOf(o: any): { plates: string[]; paid: [string, number, string][]; menus: [string, string][] } {
  const plates = new Set<string>(), paid = new Map<string, [string, number, string]>(), menus = new Map<string, [string, string]>();
  for (const r of get(o, 175, 9, 0, 0) ?? []) {
    const on = month(get(r, 0, 1, 3)) || month(get(r, 0, 1, 2));
    for (const m of String(get(r, 0, 2, 15, 0, 0) ?? '').matchAll(MONEY)) paid.set(`${m[1]}${m[2] ?? m[3]}`, [m[1], +(m[2] ?? m[3]), on]);
    for (const ph of get(r, 0, 2, 2) ?? []) {
      const said = get(ph, 1, 21, 3, 5, 0), url = get(ph, 1, 6, 0);
      if (typeof said !== 'string' || !said) continue;
      if (/菜單|價目|menu|價格表|點餐單/i.test(said) && typeof url === 'string') menus.set(url, [url, on]);
      else if (said.length <= 20) plates.add(said);
    }
  }
  return { plates: [...plates].slice(0, 40), paid: [...paid.values()].slice(0, 30), menus: [...menus.values()].slice(0, 6) };
}

export function placeOf(o: any, id: string, today: string): Shop {
  const closed = /永久歇業|永久停業|暫停營業|暫時關閉/.test(JSON.stringify([get(o, 88), get(o, 203), get(o, 34)]) ?? '');
  const [a, b] = String(o[10]).split(':');
  return {
    id, at: today, url: `${SITE}/maps?cid=${BigInt(b)}`, name: o[11], ...(closed ? { gone: true as const } : {}),
    ...(typeof o[18] === 'string' ? { address: o[18].replace(o[11], '').trim() } : {}),
    spot: spotOf(get(o, 9, 2), get(o, 9, 3)), hours: hoursOf(get(o, 203, 0)),
    seen: {
      fid: `${a}:${b}`, kinds: (get(o, 13) ?? []).filter((x: unknown) => typeof x === 'string'), reviews: get(o, 4, 8) ?? 0,
      said: (get(o, 153, 0) ?? []).flatMap((t: any) => (typeof t?.[1] === 'string' ? [[t[1], get(t, 3, 4) ?? 0] as [string, number]] : [])),
      spent: spentOf(o), ...shownOf(o)
    }
  };
}

// Drinks, cakes and shops: not where a meal is.
const NOT_A_MEAL = /飲料|茶飲|手搖|咖啡|cafe|café|coffee|珈琲|酒吧|\bbar\b|甜品|甜點|冰品|冰店|剉冰|豆花|蛋糕|烘焙|麵包|bakery|超市|超商|全聯|便利|7-?eleven|全家|萊爾富|水果|五十嵐|50嵐|清心福全|可不可|迷客夏|麻古|星巴克|starbucks|85度c/i;

/** Is this kind of place one that serves meals? */
export const servesMeals = (kinds: string[]) =>
  kinds.some(k => /餐|食|麵|飯|鍋|小吃|料理|菜館|燒烤|烤肉|便當|熟食|早點|速食|漢堡|披薩|壽司|拉麵|牛排|海鮮|素|熱狗|三明治|快餐|炸雞|攤/.test(k) && !/食品|食材|餐具|餐飲設備|供應商|批發|製造|雜貨|寵物|補習|教室|學校/.test(k));
export const nearby = (ps: any[], but?: any) => ps.flatMap(o => {
  const at = spotOf(get(o, 9, 2), get(o, 9, 3)), kinds = (get(o, 13) ?? []).filter((x: unknown) => typeof x === 'string');
  return o !== but && at && servesMeals(kinds) ? [{ fid: o[10] as string, name: o[11] as string, at, kinds }] : [];
});

// The page's own search, as it writes it: read once, then only the words and the place change.
let form: Promise<string> | undefined;
async function template(h: Http): Promise<string> {
  const a = await h.ask(`${SITE}/maps/search/${encodeURIComponent('餐廳')}/@24.1369,120.6869,16z?hl=zh-TW`);
  const m = /\/search\?tbm=map[^"\\]+/.exec(a.body);
  return a.state === 'ok' && m ? new URL(m[0].replace(/&amp;/g, '&'), SITE).searchParams.get('pb') ?? '' : '';
}
/** Up to `most` places by the words, nearest the spot first. */
export async function ask(h: Http, q: string, [lat, lng]: [number, number], span: number, most = 20) {
  const base = await (form ??= template(h));
  if (!base) return null;
  const pb = base.replace(/^!1[sz][^!]*/, `!1s${q.replace(/!/g, ' ')}`).replace(/!1d[\d.]+!2d[\d.]+!3d[\d.]+/, `!1d${span}!2d${lng}!3d${lat}`).replace(/!7i\d+/, `!7i${most}`);
  const a = await h.ask(`${SITE}/search?${new URLSearchParams({ tbm: 'map', hl: 'zh-TW', gl: 'tw', q, pb })}`);
  if (a.state !== 'ok') return null;
  const o = parsed(a.body.slice(a.body.indexOf('\n') + 1));
  return o && placesIn(o);
}

export const gmaps: Source = {
  id: 'gmaps',
  name: 'Google 地圖',
  hosts: ['www.google.com'],
  gapMs: 50,
  lanes: 16,
  async list() {
    const all: [string, number, number][] = existsSync('.cache/food.json') ? JSON.parse(readFileSync('.cache/food.json', 'utf8')) : [];
    // Places Google itself showed: beside others, or to scrape/sweep.ts block by block.
    const found = new Map<string, [string, number, number]>(), seen = new Set<string>(), read = new Set<string>();
    if (existsSync('.cache/gmaps.jsonl'))
      for (const l of readFileSync('.cache/gmaps.jsonl', 'utf8').split('\n').filter(Boolean)) {
        const r = JSON.parse(l) as Shop;
        read.add(r.id);
        if (r.seen) seen.add(r.seen.fid);
        for (const n of r.near ?? []) found.set(n.fid, [n.name, ...n.at]);
      }
    if (existsSync('.cache/sweep.jsonl'))
      for (const l of readFileSync('.cache/sweep.jsonl', 'utf8').split('\n').filter(Boolean))
        for (const [fid, name, a, b] of JSON.parse(l).near) found.set(fid, [name, a, b]);
    const cell = (a: number, b: number) => `${Math.round(a * 400)}_${Math.round(b * 400)}`;
    const by = new Map<string, [string, number, number][]>();
    for (const f of found.values()) by.set(cell(f[1], f[2]), [...(by.get(cell(f[1], f[2])) ?? []), f]);
    const shown = ([n, a, b]: [string, number, number]) =>
      [-1, 0, 1].some(i => [-1, 0, 1].some(j => (by.get(cell(a + i / 400, b + j / 400)) ?? []).some(s => metres([s[1], s[2]], [a, b]) < 150 && sameName(s[0], n))));
    // One place once: by Google's own entry where it has shown one.
    // A name only stands in for its kind on the map; what Google showed, it called a place to eat.
    return [...all.filter(f => !NOT_A_MEAL.test(f[0]) && (read.has(`${f[1]},${f[2]},${f[0]}`) || !shown(f))), ...[...found].filter(([fid]) => !seen.has(fid)).map(([, f]) => f)]
      .filter(f => inTaiwan([f[1], f[2]]) && !/^(?:星巴克|starbucks|50嵐|五十嵐|7-?eleven|全家便利|全聯)/i.test(f[0])).map(([n, a, b]) => `${a},${b},${n}`);
  },
  async read(h, id, today) {
    const [lat, lng, ...rest] = id.split(',');
    const at: [number, number] = [+lat, +lng], name = rest.join(',');
    const off = (o: any) => metres(at, [get(o, 9, 2) ?? 0, get(o, 9, 3) ?? 0]);
    const best = (ps: any[]) => ps.filter(o => off(o) < 150 && (o[11] === name || sameName(o[11], name) || (ps.length === 1 && off(o) < 40))).sort((x, y) => off(x) - off(y))[0];
    let ps = await ask(h, name, at, 3000);
    if (!ps) return null;
    let o = best(ps);
    const near = nearby(ps, o);
    // A name like 早餐店 finds the whole town's: look closer, then for anything at that door.
    if (!o) o = best((ps = await ask(h, name, at, 80, 60)) ?? []) ?? best((ps = await ask(h, '餐廳', at, 150, 60)) ?? []);
    if (!ps) return null;
    if (o && ps.length > 1) {
      // A list leaves out what the reviews say: ask for that one by its full name.
      const first = o;
      ps = await ask(h, `${first[11]} ${typeof first[18] === 'string' ? first[18].replace(first[11], '').trim() : ''}`.trim(), [get(first, 9, 2), get(first, 9, 3)], 500);
      if (!ps) return null;
      o = ps.find((p: any) => p[10] === first[10]) ?? first;
    }
    return { ...(o ? placeOf(o, id, today) : { id, at: today, url: SITE, gone: true as const }), ...(near.length ? { near } : {}) };
  }
};
