// node scrape/orders.ts: which shops are on Uber Eats and foodpanda, and at what address
// → each shop's `o` in data/places.ndjson.gz. Both publish a list of all their shops' pages for robots to read (the
// sitemaps their robots.txt names); nothing else of theirs is read. The lists hold names and
// no places, so a page is a shop's only when its brand and its branch both agree, or its name
// and the town, and there is one such page and one such shop in all of Taiwan: first letter by
// letter, then by what is its own in the name once the words for food and shop are off, since
// each list writes those its own way. A wrong shop's page is worse than none, and an app whose
// list has no such name isn't offered.
// LISTS=<file> reads both lists from a file, [[uber…], [panda…]], to try a change without asking.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { gunzipSync } from 'node:zlib';
import { pinyin } from 'pinyin-pro';
import { metres } from '../src/core/geo.ts';
import type { Spot } from '../src/core/types.ts';
import { AGENT } from './http.ts';
import { readPlaces, writePlaces } from './place.ts';

export type App = 'uber' | 'panda';
/** The name is there, but which of its shops this is can't be told: a search finds it. */
export const MAYBE = '?';

type At = [number, number];

/** Pages nobody can order from: closed accounts, copies, and foodpanda's couriers for shops that sell elsewhere. */
const GONE = /(?:^|-)lost|lost$|duplicate|do-not-activ|pandago|billable/;
// The big chains put store numbers, English and side menus round a branch's name, and Google calls a branch 餐廳.
const DRESS: [App, RegExp, string][] = [
  ['uber', /^麥當勞-(.+?)-mcdonalds.*$/, '麥當勞-$1店'],
  ['uber', /^肯德基kfc.*?-([^-]+店)$/, '肯德基-$1'],
  ['uber', /^burger-king-?漢堡王-?/, '漢堡王-'],
  ['uber', /^(?:pizza-hut-?)?必勝客.*?(?:專賣店)?-?([^-]+店)$/, '必勝客-$1'],
  ['uber', /^dominos-pizza-達美樂-/, '達美樂-'],
  ['panda', /^mai-dang-lao-(?:s?\d+-?)?/, 'mai-dang-lao-'],
  ['panda', /^ken-de-ji-kfc.*?(?:chu-fang|han-bao-dian|zhuan-mai-dian)-/, 'ken-de-ji-'],
  ['panda', /^burger-king-?han-bao-wang-/, 'han-bao-wang-'],
  ['panda', /^(?:pizza-hut-?)?bi-sheng-ke-(?:.*?zhuan-mai-dian-|pasta-hut.*?mian-)?/, 'bi-sheng-ke-']
];
const undress = (app: App, n: string) => { for (const [a, w, to] of DRESS) if (a === app && w.test(n)) return n.replace(w, to); return n; };
/** The part of a page's address that is its name. */
const written = (app: App, path: string): string => {
  const [a, b] = path.split('/');
  return undress(app, app === 'uber' ? decodeURIComponent(a) : b.replace(new RegExp(`-${a}$`), '').replace(/-new$/, ''));
};
/** The same for the name on Google. */
const sign = (n: string) => n
  .replace(/^(麥當勞|肯德基)\s*(?:KFC|McDonald'?s)?[\s\-_]*(\S+?)餐廳.*$/i, '$1-$2店')
  .replace(/^(?:PIZZA\s*HUT\s*)?必勝客[\s\-_]*/i, '必勝客-').replace(/^漢堡王\s*Burger\s*King\s*/i, '漢堡王 ').replace(/^達美樂披薩/, '達美樂 ');
const flat = (s: string) => s.normalize('NFKC').toLowerCase().replace(/臺/g, '台').replace(/[^\p{L}\p{N}]/gu, '').replace(/(?:門市|分店|店)$/, '');
/** foodpanda writes a name by its sound, without tones. */
const sound = (s: string) => pinyin(flat(s), { toneType: 'none', type: 'array' }).join('').replace(/ü/g, 'u').replace(/[^a-z0-9]/g, '');

/** A page's name in one word. */
function joined(app: App, path: string): string {
  const n = written(app, path);
  return app === 'uber' ? flat(n) : n.replace(/[^a-z0-9]/g, '').replace(/(?:men-?shi|fendian|dian)$/, '');
}

// A name that only says what is sold belongs to hundreds of shops.
const COMMON = /早午餐|早餐|牛肉麵|麵店|麵館|麵線|麵食|小吃店?|小吃部|便當|飯館|餐廳|火鍋|水餃|鍋貼|鹹酥雞|鹽酥雞|雞排|滷味|自助餐|快餐|熱炒|炒飯|雞肉飯|滷肉飯|魯肉飯|控肉飯|爌肉飯|豆漿|素食|美食|料理|專賣|傳統|古早味|手工|台灣|老店|無名|[麵飯粥羹湯店館屋坊]/g;
const own = (s: string) => flat(s).replace(COMMON, '').length;

/** First, letter by letter: the same name, or the same brand and branch. */
function exactly(shops: { id: string; n: string; at: [number, number] }[], pages: string[], app: App, spots: Spot[] = []): Map<string, string> {
  const say = app === 'uber' ? flat : sound, long = app === 'uber' ? 1 : 2.6;
  const list = pages.map(p => ({ p, n: joined(app, p) })).filter(x => x.n).sort((a, b) => (a.n < b.n ? -1 : a.n > b.n ? 1 : 0));
  const from = (s: string) => { let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >> 1; if (list[m].n < s) lo = m + 1; else hi = m; } return lo; };
  const starting = (s: string) => { const out = []; for (let i = from(s); i < list.length && list[i].n.startsWith(s); i++) out.push(list[i]); return out; };
  // 中和區 and 中和站 are both 中和 on a sign.
  const towns = spots.map(s => ({ at: s.at, w: say(s.n.replace(/(?:觀光夜市|夜市|車站|站|[區鄉鎮市])$/, '')) })).filter(t => t.w.length >= 2 * long);
  const named = new Map<string, number>();
  for (const s of shops) { const n = say(s.n); named.set(n, (named.get(n) ?? 0) + 1); }
  // The name before what the owner adds to it: 示範小館 (炒飯、熱炒) → 示範小館.
  const head = (n: string) => n.normalize('NFKC').split(/[(【「|/,、]|\s+[-–—]\s*|\s+(?=\S*(?:專賣|料理|美食|外送))/)[0].trim();
  const place = new RegExp([...new Set(spots.map(s => flat(s.n).replace(/(?:觀光夜市|夜市|車站|站|[區鄉鎮市])$/, '')).filter(w => w.length > 1))].join('|') || '(?!)');
  const heads = new Map<string, number>();
  for (const s of shops) { const n = say(head(s.n)); heads.set(n, (heads.get(n) ?? 0) + 1); }
  const got = new Map<string, string>(), claims = new Map<string, number>();
  for (const s of shops) {
    // Kana and hangul have no sound here: what is left of such a name could be anyone's.
    if (app === 'panda' && /[^\p{Script=Han}a-z0-9]/u.test(flat(s.n))) continue;
    const n = say(s.n), { brand, branch } = parts(s.n);
    let fit: { p: string }[] = [];
    // By sound 何記 is 和記 too: there a short name is not enough.
    const known = own(s.n) >= (app === 'uber' ? 2 : 3);
    if (known && flat(s.n).length >= 4) fit = starting(n).filter(x => x.n === n);
    if (fit.length && named.get(n)! > 1) { got.set(s.id, MAYBE); continue; }
    const h = say(head(s.n));
    // 示範雞排(示山) is the one in 示山: without the town it may be another.
    if (!fit.length && !branch && h !== n && !place.test(flat(s.n).slice(flat(head(s.n)).length)) && own(head(s.n)) >= 3 && heads.get(h) === 1) fit = starting(h).filter(x => x.n === h);
    const b = say(branch);
    if (!fit.length && b.length >= 2 * long)
      for (const lead of new Set([brand, brand.replace(/[^\p{Script=Han}]/gu, ''), brand.replace(/\p{Script=Han}/gu, '')].map(say)))
        if (!fit.length && lead.length >= 3 * long) fit = starting(lead).filter(x => x.n.length >= lead.length + b.length && x.n.endsWith(b));
    if (!fit.length && !branch && known && flat(s.n).length >= 3) {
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

const plain = (s: string) => s.normalize('NFKC').toLowerCase().replace(/臺/g, '台').replace(/[姊]/g, '姐').replace(/[喱]/g, '哩').replace(/緻/g, '制').replace(/[^\p{L}\p{N}]/gu, '');
const shut = /(?:門市|分店|店)$/;
/** One spelling for the sounds a character with two readings may be given. */
const SAME: Record<string, string> = { chong: 'zhong', zhang: 'chang', hang: 'xing', yue: 'le', dou: 'du', dai: 'da', lv: 'lu', nv: 'nu', lyu: 'lu', nyu: 'nu' };
const same = (x: string) => SAME[x] ?? x;

// Words that only say what is sold, or that it is a shop: they come and go between one list and another.
const FOOD = ['早午餐', '早餐', '牛肉麵', '麵線', '便當', '火鍋', '水餃', '鍋貼', '鹹酥雞', '鹹水雞', '鹽酥雞', '鹽水雞', '雞排', '滷味', '熱炒', '炒飯', '炒麵', '雞肉飯', '滷肉飯', '魯肉飯', '控肉飯', '爌肉飯', '豆漿', '素食', '蔬食', '燒肉', '燒烤', '串燒', '拉麵', '壽司', '定食', '丼飯', '咖哩', '義大利麵', '義式', '牛排', '漢堡', '炸雞', '披薩', '涮涮鍋', '鍋物', '小火鍋', '鍋燒', '鐵板燒', '鵝肉', '海鮮', '日式', '韓式', '泰式', '越南', '港式', '燒臘', '美式', '台式', '蛋餅', '飯糰', '臭豆腐', '麻辣鴨血', '鴨血', '魷魚羹', '肉羹', '肉圓', '排骨酥', '排骨', '涼麵', '意麵', '刀削麵', '蔥油餅', '蔥抓餅', '東山鴨頭', '鴨頭', '米糕', '飯包', '米粉', '河粉', '酸辣粉', '湯包', '小籠包', '包子', '饅頭', '虱目魚', '魚湯', '關東煮', '章魚燒', '地瓜球', '碳烤', '炭烤', '牛肉', '羊肉', '鴨肉', '雞湯', '生魚片', '鱔魚', '香雞排', '餃子', '烏龍麵', '冬粉', '刈包', '吐司', '麵食', '麵', '飯', '粥', '羹', '湯'];
const SHOP = ['專賣店', '專門店', '專賣', '專門', '小吃店', '小吃部', '小吃', '麵店', '麵館', '飯館', '餐廳', '餐館', '餐飲', '食堂', '自助餐', '快餐', '料理', '美食館', '美食', '傳統', '古早味', '手工', '手作', '台灣', '創意', '概念', '旗艦', '館', '屋', '坊', '店'];

// Everything below works on a name as a list: its characters for Uber Eats, its syllables for foodpanda.
const list = (app: App, s: string): string[] => {
  const t = (app === 'uber' ? plain(s).replace(/鹽(?=[水酥])/g, '鹹') : plain(s)).match(/[a-z0-9]+|[^a-z0-9]/g) ?? [];
  return app === 'uber' ? t : t.map(x => (/\p{Script=Han}/u.test(x) ? x : ` ${x} `)).join('').split(' ').filter(Boolean).flatMap(x => (/^[a-z0-9]/.test(x) ? [x] : pinyin(x, { toneType: 'none', type: 'array' }).map(y => same(y.replace(/ü/g, 'v')))));
};
const key = (t: string[]) => ` ${t.join(' ')} `;

/** A page's name, as the lists of either write it. */
export function pageName(app: App, path: string): string[] {
  const n = written(app, path);
  return app === 'uber' ? list(app, n.replace(/(?<=店)(?:s|n\d+)$|-s\d{3}$/g, '')) : n.split(/[^a-z0-9]+/).filter(Boolean).map(same);
}

/** Its brand and its branch, as the sign has them: 摩斯漢堡 (MOS) 新生店 → 摩斯漢堡, 新生店. */
export function parts(n: string): { brand: string; branch: string } {
  const all = n.normalize('NFKC').split(/[\s\-_–—‧·•・|/,，、()[\]【】（）「」]+/).filter(x => plain(x));
  const last = all.at(-1) ?? '';
  if (all.length > 1 && shut.test(last) && !/專[賣門]店$|^[總本老]店$|餐飲店$|小吃店$|早餐店$|[麵飯]店$/.test(last)) return { brand: all[0], branch: last };
  return { brand: n, branch: '' };
}
/** The name before what the owner adds to it: 示範小館 (炒飯、熱炒) → 示範小館. */
const head = (n: string) => n.normalize('NFKC').split(/[(【「|/,、.•]|\s+[-–—]\s*|\s+/)[0].trim();

interface Named { core: string; food: Set<string>; full: string }

/** Then by what is its own in the name, and where that page's branch is. */
function closely(shops: { id: string; n: string; at: At }[], pages: string[], app: App, spots: Spot[], got: Map<string, string>): void {
  const long = app === 'uber' ? 3 : 4;
  const foods = FOOD.map(w => [key(list(app, w)), w] as const), kinds = SHOP.map(w => key(list(app, w))).filter(k => app === 'uber' || k.trim().includes(' '));
  // The 店 of 新店 and the 館 of 公館 are the town's own. By sound a 屋 is a 五 too: there no single one is dropped.
  const kept = ['新店', '公館', '館前', '頭屋', '新屋'].map(w => key(list(app, w)));
  // What is left of a name without those words, and which foods it says.
  const seen = new Map<string, Named>();
  const strip = (t: string[]): Named => {
    const full = key(t), was = seen.get(full);
    if (was) return was;
    let core = full;
    const food = new Set<string>();
    for (const [k, w] of foods) if (core.includes(k)) { food.add(w); core = core.split(k).join('  '); }
    for (const k of kept) if (core.includes(k)) core = core.split(k).join(` ${k.trim().replace(' ', '~')} `);
    for (const k of kinds) if (core.includes(k)) core = core.split(k).join('  ');
    core = core.replace(/~/g, ' ');
    const out = { core: key(core.split(/\s+/).filter(Boolean)), food, full };
    seen.set(full, out);
    return out;
  };
  const size = (core: string) => core.split(' ').reduce((n, x) => n + (/^[a-z0-9]{4,}$/.test(x) && app === 'uber' ? 2 : x && !(app === 'panda' && /^(?:guan|dian|fang|wu)$/.test(x)) ? 1 : 0), 0);

  const word = new RegExp([...new Set(spots.map(t => plain(t.n).replace(/(?:觀光夜市|夜市|車站|站|[區鄉鎮市])$/, '')).filter(w => w.length > 1))].join('|') || '(?!)');
  // Where a branch's name is: every shop that has it on its sign says so.
  const places = new Map<string, At[]>();
  const put = (t: string[], at: At) => { if (t.length > 1) { const k = key(t); (places.get(k) ?? places.set(k, []).get(k)!).push(at); } };
  const parsed = shops.map(s => ({ s, ...parts(s.n) }));
  const brands = new Map<string, number>();
  for (const { brand, branch } of parsed) if (branch) brands.set(plain(brand), (brands.get(plain(brand)) ?? 0) + 1);
  // 示範漢堡新生店 in one word: the brand is known from its other shops.
  for (const p of parsed) if (!p.branch && shut.test(p.s.n)) {
    const n = plain(p.s.n);
    for (let i = n.length - 3; i >= 3; i--) if ((brands.get(n.slice(0, i)) ?? 0) > 1 && !/^(?:專|小吃|早餐|麵店|總店|本店)/.test(n.slice(i))) { p.brand = n.slice(0, i); p.branch = n.slice(i); break; }
  }
  // 示範鍋物(示山): a town behind the name is a branch too.
  for (const p of parsed) if (!p.branch) { const h = head(p.s.n), rest = p.s.n.normalize('NFKC').slice(h.length); if (word.test(plain(rest)) && plain(rest).length < 9) { p.brand = h; p.branch = rest; } }
  for (const { s, branch } of parsed) if (branch) { const t = list(app, plain(branch).replace(shut, '')); put(t, s.at); if (t.length > 2) { put(t.slice(-2), s.at); put(t.slice(0, 2), s.at); } if (t.length > 3) put(t.slice(-3), s.at); }
  for (const t of spots) put(list(app, t.n.replace(/(?:觀光夜市|夜市|車站|站|[區鄉鎮市])$/, '')), t.at);
  const towns = new Map<string, At[]>();
  for (const t of spots) if (t.k === 'district') for (const w of [t.n.replace(/[區鄉鎮市]$/, ''), t.a.replace(/[縣市]$/, '')]) if (w.length > 1) { const k = key(list(app, w)); (towns.get(k) ?? towns.set(k, []).get(k)!).push(t.at); }
  const cities = new Set(spots.map(t => key(list(app, t.a.replace(/[縣市]$/, '')))));
  /** A branch without its town: 中壢示中 → 中壢, 示中. */
  const bare = (k: string) => { const t = k.trim().split(' '), town = key(t.slice(0, 2)); return t.length > 3 && towns.has(town) ? { town, rest: key(t.slice(2)) } : { town: '', rest: k }; };
  /** 桃園示中 is 中壢示中; 新莊示中 is not 板橋示中. */
  const alike = (a: string, b: string) => { const x = bare(a), y = bare(b); return x.rest === y.rest && x.rest.trim().includes(' ') && (x.town === y.town || !x.town || !y.town || cities.has(x.town) || cities.has(y.town)); };
  // 東區紅(麵線) has one character of its own.
  const only = (core: string) => (places.get(core)?.length ?? 0) > 1 || [2, 3].some(n => { const t = core.trim().split(' '), k = key(t.slice(0, n)); return (towns.has(k) || (places.get(k)?.length ?? 0) > 3) && size(core) - n < long - 1; });
  /** 1: what is left of a page's name is a place near the shop; -1: one far from it; 0: neither can be said. */
  const place = (rest: string, at: At): number => {
    const t = rest.split(' ').filter(Boolean);
    let near = 0;
    for (let i = 0; i < t.length; i++) for (let n = 2; n < 5 && i + n <= t.length; n++) {
      const k = key(t.slice(i, i + n)), town = towns.get(k), spot = places.get(k);
      if (town && !town.some(p => metres(p, at) < 30_000)) return -1;
      if (!spot) continue;
      // 中正 is in every town: only a name of few places says where.
      const at5 = new Set(spot.map(p => `${Math.round(p[0] * 10)}_${Math.round(p[1] * 10)}`)).size;
      if (at5 > 4) continue;
      if (spot.length > 1 && spot.some(p => metres(p, at) < 2500)) near = 1;
      else if (!near && n > 2 && i + n === t.length && !spot.some(p => metres(p, at) < 15_000)) near = -1;
    }
    return near;
  };

  const ends = (x: string) => x === '店' || x === 'dian';
  const named = pages.map(p => { const t = pageName(app, p), isBranch = ends(t.at(-1) ?? ''); return { p, isBranch, ...strip(isBranch ? t.slice(0, -1) : t) }; }).filter(x => x.core.length > 2);
  const lead = (core: string) => core.split(' ').slice(1, 3).join(' ');
  const by = new Map<string, typeof named>(), whole = new Map<string, typeof named>();
  for (const x of named) { const k = lead(x.core); (by.get(k) ?? by.set(k, []).get(k)!).push(x); (whole.get(x.full) ?? whole.set(x.full, []).get(x.full)!).push(x); }
  const mine = parsed.map(({ s, brand, branch }) => {
    const t = (x: string) => list(app, plain(x).replace(/店$/, ''));
    const all = strip(t(s.n)), cores = [strip(t(branch ? brand : s.n)), ...(branch ? [] : [strip(t(head(s.n)))])];
    const han = brand.replace(/[^\p{Script=Han}\s]/gu, '');
    if (plain(han) !== plain(brand) && plain(han).length > 2) cores.push(strip(t(branch ? han : head(han.trim()))));
    return { s, all, branch: branch ? strip(t(branch.replace(shut, ''))).full : '', cores: cores.filter((c, i) => size(c.core) >= (branch ? 2 : long) && !only(c.core) && cores.findIndex(d => d.core === c.core) === i) };
  });
  const count = new Map<string, At[]>(), full = new Map<string, number>();
  for (const m of mine) { full.set(m.all.full, (full.get(m.all.full) ?? 0) + 1); for (const c of m.cores) (count.get(c.core) ?? count.set(c.core, []).get(c.core)!).push(m.s.at); }

  const claims = new Map<string, string[]>();
  const taken = new Set(got.values());
  const give = (id: string, p: string) => { got.set(id, p); if (p !== MAYBE) claims.set(p, [...(claims.get(p) ?? []), id]); };
  for (const { s, all, branch, cores } of mine) {
    if (got.has(s.id)) continue;
    // Kana and hangul have no sound here: what is left of such a name could be anyone's.
    if (app === 'panda' && /[^\p{Script=Han}a-z0-9]/u.test(plain(s.n))) continue;
    // The very same name.
    const same = whole.get(all.full) ?? [];
    if (same.length && app === 'uber' && size(all.core) < 2 && plain(s.n).length > 2) { give(s.id, MAYBE); continue; }
    if (same.length && plain(s.n).replace(/店$/, '').length > 3 && size(all.core) >= (app === 'uber' ? 2 : 3)) { give(s.id, same.length === 1 && full.get(all.full) === 1 ? same[0].p : MAYBE); continue; }
    let sure: string[] = [], perhaps: string[] = [];
    for (const c of cores) {
      const fit = (by.get(lead(c.core)) ?? []).filter(x => x.core.startsWith(c.core) && (!x.food.size || !c.food.size || [...x.food].some(f => c.food.has(f)) || size(c.core) > long));
      if (!fit.length) continue;
      const twins = count.get(c.core)!, lone = twins.length === 1;
      for (const x of fit) {
        if (taken.has(x.p)) continue;
        const rest = key(x.core.slice(c.core.length - 1).split(' ').filter(Boolean)), left = rest.trim();
        const eats = !x.food.size || !all.food.size || [...x.food].some(f => all.food.has(f));
        // The branch, read off the whole name: 早餐 in 早餐街 is no food there.
        const agrees = !!branch && (x.full.endsWith(branch) || (size(branch) > 3 && x.full.includes(branch)) || (left.split(' ').length > 1 && branch.endsWith(rest)) || alike(branch, rest));
        const where = left ? place(rest, s.at) : 0;
        // 示家 and a dish is a name many have: the dish and the whole branch must be the same.
        if (size(c.core) < long - (agrees && size(branch) > 2 ? 1 : 0) && !(agrees && where >= 0 && (size(branch) > 2 || where > 0) && [...x.food].some(f => all.food.has(f)))) continue;
        if (agrees && where >= 0) sure.push(x.p);
        else if (where > 0 && !(branch && x.isBranch && !branch.includes(rest)) && twins.filter(p => metres(p, s.at) < 4000).length === 1) sure.push(x.p);
        else if (!eats || where < 0 || (branch && left)) continue;
        else if (lone && fit.length === 1 && !left && !branch && (size(c.core) > long || [...x.food].some(f => all.food.has(f)) || x.food.size === all.food.size)) sure.push(x.p);
        // A branch nobody else names: of those that could be placed, half were another town's.
        else if (where > 0 || (!left && twins.length < 4) || (lone && x.isBranch && c === cores[0])) perhaps.push(x.p);
      }
      if (sure.length) break;
    }
    sure = [...new Set(sure)];
    if (sure.length === 1) give(s.id, sure[0]);
    else if (sure.length || perhaps.length) give(s.id, MAYBE);
  }
  for (const ids of claims.values()) if (ids.length > 1) for (const id of ids) got.set(id, MAYBE);
}

/** Each shop's page, or MAYBE; none when its name isn't there. */
export function matched(shops: { id: string; n: string; at: At }[], pages: string[], app: App, spots: Spot[] = []): Map<string, string> {
  const at = new Map<string, string>();
  for (const p of pages) if (!GONE.test(app === 'uber' ? decodeURIComponent(p.split('/')[0]) : p)) {
    // A chain's side menus are the same kitchen: one page will do.
    const n = written(app, p), k = undress(app, n) !== n || DRESS.some(([a, , to]) => a === app && n.startsWith(to.split('-$')[0])) ? n : p;
    if (!at.has(k)) at.set(k, p);
  }
  const ours = shops.map(s => ({ ...s, n: sign(s.n) })), live = [...at.values()];
  const got = exactly(ours, live, app, spots);
  closely(ours, live, app, spots, got);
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

export const LISTS: Record<App, () => Promise<string[]>> = {
  // robots.txt names a fifth of its shop lists; the index it names has them all. Half of
  // Taiwan's pages are written with /tw-en/ only.
  async uber() {
    const out = new Map<string, string>(), index = every(await read('https://www.ubereats.com/robots.txt'), /^Sitemap: (https:\/\/www\.ubereats\.com\/sitemap-index-\S+)/gm);
    const files = (await Promise.all(index.map(read))).flatMap(x => every(x, /<loc>(https:\/\/www\.ubereats\.com\/sitemap-store-[^<]+)</g));
    const lane = async () => { for (let f; (f = files.pop()); ) for (const p of every(await read(f), /\/tw(?:-en)?\/store\/([^/<]+\/[\w-]{22})</g)) out.set(p.split('/')[1], p); };
    await Promise.all([lane(), lane(), lane(), lane()]);
    return [...out.values()].sort();
  },
  async panda() {
    const at = 'https://www.foodpanda.com.tw/adventure-map/adventure-map-index-restaurant.xml', out = new Set<string>();
    for (const f of every(await read(at), /<loc>(https:\/\/www\.foodpanda\.com\.tw\/[^<]+\.xml)</g)) for (const p of every(await read(f), /foodpanda\.com\.tw\/restaurant\/([a-z0-9]{4}\/[\w-]+)</g)) out.add(p);
    return [...out];
  }
};

const spotsNow = (): Spot[] => JSON.parse(readFileSync('data/spots.json', 'utf8'));
/** Each app on a processor of its own: half the wait. */
const aside = (app: App, pages: string[]) => new Promise<Map<string, string>>((ok, no) => new Worker(new URL(import.meta.url), { workerData: { orders: app, pages } }).once('message', ok).once('error', no));

if (!isMainThread && workerData?.orders) parentPort!.postMessage(matched(readPlaces(), workerData.pages, workerData.orders, spotsNow()));
else if (isMainThread && import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const shops = readPlaces(), [uber, panda] = process.env.LISTS ? JSON.parse(readFileSync(process.env.LISTS, 'utf8')) as string[][] : await Promise.all([LISTS.uber(), LISTS.panda()]);
  console.log(`${uber.length} pages on Uber Eats, ${panda.length} on foodpanda`);
  // Half a list would take links away from shops that have them.
  if (uber.length < 250_000 || panda.length < 40_000) throw new Error('a list is not whole: the links stay as they were');
  const [u, p] = await Promise.all([aside('uber', uber), aside('panda', panda)]);
  // `<name>/<number>` there and `<number>/<name>` here, MAYBE, or '' when it isn't there.
  writePlaces(shops.map(({ o, ...s }) => (u.has(s.id) || p.has(s.id) ? { ...s, o: [u.has(s.id) ? decodeURIComponent(u.get(s.id)!) : '', p.get(s.id) ?? ''] } : s)));
  const sure = (m: Map<string, string>) => [...m.values()].filter(x => x !== MAYBE).length;
  console.log(`${sure(u)} shops on Uber Eats and ${u.size - sure(u)} that may be, ${sure(p)} and ${p.size - sure(p)} on foodpanda, ${shops.filter(s => u.has(s.id) || p.has(s.id)).length} on either`);
}
