// node scrape/orders.ts: which shops are on Uber Eats and foodpanda, and at what address
// → data/orders.json. Both publish a list of all their shops' pages for robots to read (the
// sitemaps their robots.txt names); nothing else of theirs is read. The lists hold names and
// no places, so a page is a shop's only when its brand and its branch both agree, or its name
// and the town, and there is one such page and one such shop in all of Taiwan. A wrong shop's
// page is worse than none, and an app whose list has no such name isn't offered.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { pinyin } from 'pinyin-pro';
import { metres } from '../src/core/geo.ts';
import type { Spot } from '../src/core/types.ts';
import { AGENT } from './http.ts';
import { readPlaces } from './place.ts';

export type App = 'uber' | 'panda';
/** The name is there, but which of its shops this is can't be told: a search finds it. */
export const MAYBE = '?';
/** What follows the site's own address: `<name>/<number>` and `<number>/<name>`; MAYBE; '' when it isn't there. */
export type Orders = Record<string, [uber: string, panda: string]>;

const plain = (s: string) => s.normalize('NFKC').toLowerCase().replace(/臺/g, '台').replace(/[^\p{L}\p{N}]/gu, '').replace(/(?:門市|分店|店)$/, '');
/** foodpanda writes a name by its sound, without tones. */
const sound = (s: string) => pinyin(plain(s), { toneType: 'none', type: 'array' }).join('').replace(/ü/g, 'u').replace(/[^a-z0-9]/g, '');

/** A page's name, as the lists of either write it. */
export function pageName(app: App, path: string): string {
  const [a, b] = path.split('/');
  if (app === 'uber') return plain(decodeURIComponent(a));
  return b.replace(new RegExp(`-${a}$`), '').replace(/-?pandago(?:-?_?[a-z])?$|-new$/g, '').replace(/[^a-z0-9]/g, '').replace(/(?:men-?shi|fendian|dian)$/, '');
}

// A name that only says what is sold belongs to hundreds of shops.
const COMMON = /早午餐|早餐|牛肉麵|麵店|麵館|麵線|麵食|小吃店?|小吃部|便當|飯館|餐廳|火鍋|水餃|鍋貼|鹹酥雞|鹽酥雞|雞排|滷味|自助餐|快餐|熱炒|炒飯|雞肉飯|滷肉飯|魯肉飯|控肉飯|爌肉飯|豆漿|素食|美食|料理|專賣|傳統|古早味|手工|台灣|老店|無名|[麵飯粥羹湯店館屋坊]/g;
const own = (s: string) => plain(s).replace(COMMON, '').length;

/** Its brand and its branch, as the sign has them: 摩斯漢堡 (MOS) 新生店 → 摩斯漢堡, 新生. */
export function parts(n: string): { brand: string; branch: string } {
  const all = n.normalize('NFKC').split(/[\s\-_–—‧·•・|/,，、()[\]【】（）「」]+/).filter(x => plain(x));
  const last = all.at(-1) ?? '';
  if (all.length > 1 && /店$|門市$/.test(last) && !/專[賣門]店$|^[總本老]店$|餐飲店$|小吃店$|早餐店$/.test(last)) return { brand: all[0], branch: last };
  return { brand: n, branch: '' };
}

/** Each shop's page, or MAYBE; none when its name isn't there. */
export function matched(shops: { id: string; n: string; at: [number, number] }[], pages: string[], app: App, spots: Spot[] = []): Map<string, string> {
  const say = app === 'uber' ? plain : sound, long = app === 'uber' ? 1 : 2.6;
  const list = pages.map(p => ({ p, n: pageName(app, p) })).filter(x => x.n).sort((a, b) => (a.n < b.n ? -1 : a.n > b.n ? 1 : 0));
  const from = (s: string) => { let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >> 1; if (list[m].n < s) lo = m + 1; else hi = m; } return lo; };
  const starting = (s: string) => { const out = []; for (let i = from(s); i < list.length && list[i].n.startsWith(s); i++) out.push(list[i]); return out; };
  // 中和區 and 中和站 are both 中和 on a sign.
  const towns = spots.map(s => ({ at: s.at, w: say(s.n.replace(/(?:觀光夜市|夜市|車站|站|[區鄉鎮市])$/, '')) })).filter(t => t.w.length >= 2 * long);
  const named = new Map<string, number>();
  for (const s of shops) { const n = say(s.n); named.set(n, (named.get(n) ?? 0) + 1); }
  // The name before what the owner adds to it: 示範小館 (炒飯、熱炒) → 示範小館.
  const head = (n: string) => n.normalize('NFKC').split(/[(【「|/,、]|\s+[-–—]\s*|\s+(?=\S*(?:專賣|料理|美食|外送))/)[0].trim();
  const place = new RegExp([...new Set(spots.map(s => plain(s.n).replace(/(?:觀光夜市|夜市|車站|站|[區鄉鎮市])$/, '')).filter(w => w.length > 1))].join('|') || '(?!)');
  const heads = new Map<string, number>();
  for (const s of shops) { const n = say(head(s.n)); heads.set(n, (heads.get(n) ?? 0) + 1); }
  const got = new Map<string, string>(), claims = new Map<string, number>();
  for (const s of shops) {
    // Kana and hangul have no sound here: what is left of such a name could be anyone's.
    if (app === 'panda' && /[^\p{Script=Han}a-z0-9]/u.test(plain(s.n))) continue;
    const n = say(s.n), { brand, branch } = parts(s.n);
    let fit: { p: string }[] = [];
    // By sound 何記 is 和記 too: there a short name is not enough.
    const known = own(s.n) >= (app === 'uber' ? 2 : 3);
    if (known && plain(s.n).length >= 4) fit = starting(n).filter(x => x.n === n);
    if (fit.length && named.get(n)! > 1) { got.set(s.id, MAYBE); continue; }
    const h = say(head(s.n));
    // 示範雞排(示山) is the one in 示山: without the town it may be another.
    if (!fit.length && !branch && h !== n && !place.test(plain(s.n).slice(plain(head(s.n)).length)) && own(head(s.n)) >= 3 && heads.get(h) === 1) fit = starting(h).filter(x => x.n === h);
    const b = say(branch);
    if (!fit.length && b.length >= 2 * long)
      for (const lead of new Set([brand, brand.replace(/[^\p{Script=Han}]/gu, ''), brand.replace(/\p{Script=Han}/gu, '')].map(say)))
        if (!fit.length && lead.length >= 3 * long) fit = starting(lead).filter(x => x.n.length >= lead.length + b.length && x.n.endsWith(b));
    if (!fit.length && !branch && known && plain(s.n).length >= 3) {
      const more = starting(n).map(x => ({ p: x.p, rest: x.n.slice(n.length) })).filter(x => x.rest.length >= 2 * long);
      if (more.length) { const near = towns.filter(t => metres(t.at, s.at) < 4000); fit = more.filter(x => near.some(t => x.rest.startsWith(t.w))); }
    }
    if (fit.length > 1) got.set(s.id, MAYBE);
    if (fit.length !== 1) continue;
    got.set(s.id, fit[0].p);
    claims.set(fit[0].p, (claims.get(fit[0].p) ?? 0) + 1);
  }
  for (const [id, p] of got) if ((claims.get(p) ?? 0) > 1) got.set(id, MAYBE);
  return got;
}

async function read(url: string): Promise<string> {
  const r = await fetch(url, { headers: { 'user-agent': AGENT }, signal: AbortSignal.timeout(90_000) });
  if (!r.ok) throw new Error(`${r.status} from ${url}`);
  const b = Buffer.from(await r.arrayBuffer());
  await new Promise(f => setTimeout(f, 300));
  return (b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b).toString('utf8');
}
const every = (s: string, w: RegExp) => [...s.matchAll(w)].map(m => m[1]);

const LISTS: Record<App, () => Promise<string[]>> = {
  async uber() {
    const out = new Set<string>();
    for (const f of every(await read('https://www.ubereats.com/robots.txt'), /^Sitemap: (https:\/\/www\.ubereats\.com\/sitemap-store-\S+)/gm)) for (const p of every(await read(f), /\/tw\/store\/([^/<]+\/[\w-]{22})</g)) out.add(p);
    return [...out];
  },
  async panda() {
    const at = 'https://www.foodpanda.com.tw/adventure-map/adventure-map-index-restaurant.xml', out = new Set<string>();
    for (const f of every(await read(at), /<loc>(https:\/\/www\.foodpanda\.com\.tw\/[^<]+\.xml)</g)) for (const p of every(await read(f), /foodpanda\.com\.tw\/restaurant\/([a-z0-9]{4}\/[\w-]+)</g)) out.add(p);
    return [...out];
  }
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const shops = readPlaces(), [uber, panda] = await Promise.all([LISTS.uber(), LISTS.panda()]);
  console.log(`${uber.length} pages on Uber Eats, ${panda.length} on foodpanda`);
  // Half a list would take links away from shops that have them.
  if (uber.length < 40_000 || panda.length < 40_000) throw new Error('a list is not whole: the links stay as they were');
  const spots: Spot[] = JSON.parse(readFileSync('data/spots.json', 'utf8'));
  const u = matched(shops, uber, 'uber', spots), p = matched(shops, panda, 'panda', spots), out: Orders = {};
  for (const { id } of shops) if (u.has(id) || p.has(id)) out[id] = [u.has(id) ? decodeURIComponent(u.get(id)!) : '', p.get(id) ?? ''];
  writeFileSync('data/orders.json', JSON.stringify(out).replace(/\],/g, '],\n') + '\n');
  const sure = (m: Map<string, string>) => [...m.values()].filter(x => x !== MAYBE).length;
  console.log(`${sure(u)} shops on Uber Eats and ${u.size - sure(u)} that may be, ${sure(p)} and ${p.size - sure(p)} on foodpanda, ${Object.keys(out).length} on either`);
}
