// node scrape/said.ts: what Google Maps says of each place → data/places.ndjson.gz
//
// These places have no menu online. What they serve is taken from, best first:
// a photo of the menu (scrape/photos.py), a price a review quotes, a dish its
// reviews keep naming or a photo is captioned with, a dish on its own sign
// (吳媽媽羊肉麵), or the kind of kitchen it is (拉麵店). Each says which it was;
// only the first two come with a price, and with the month it was seen.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { board, taiwanese, type Word } from './board.ts';
import { readDish, tidy, type Style } from './dish.ts';
import { allDay, shutDown, type Shop as Read } from './shop.ts';
import { servesMeals } from './sources/gmaps.ts';
import { OFF } from './sources/index.ts';
import type { Hours } from '../src/core/types.ts';

/** `v`: how many reviews name it; 0 on the sign, -1 the kind of kitchen, -2 a
 *  photo's caption, -3 a photographed menu, -4 a price in a review. */
export interface Named { n: string; s: Style; v: number; p?: number; f?: 1; on?: string }
export interface Place { c: string; n: string; at: [number, number]; on: string; h?: Hours[]; r?: [number, number]; d: Named[] }

// Meals a menu would call a side, but a stall is known for.
const KNOWN: [Style, string][] = [
  ['snack', '小籠包 湯包 小籠湯包 灌湯包 臭豆腐 麻辣臭豆腐 蔥油餅 蔥抓餅 蛋蔥餅 蚵仔煎 蝦仁煎 肉圓 彰化肉圓 清蒸肉圓 鹹酥雞 鹽酥雞 鹹水雞 滷味 東山鴨頭 關東煮 黑輪 水煎包 生煎包 煎包 碗粿 筒仔米糕 肉粽 粽子 潤餅 春捲 刈包 割包 韭菜盒 韭菜盒子 餡餅 牛肉餡餅 胡椒餅 肉包 菜包 包子 饅頭 章魚燒 棺材板 大腸包小腸 芋粿 菜頭粿 蘿蔔糕 車輪餅 蚵嗲 豬血糕 燒賣 阿給 甜不辣 香腸 烤玉米 地瓜球'],
  ['fried', '炸雞 雞排 香雞排 韓式炸雞 炸雞腿 炸物 串炸 炸雞排'],
  ['soup', '餛飩 餛飩湯 牛肉湯 羊肉湯 虱目魚湯 鮮魚湯 魚湯 當歸鴨 藥燉排骨 四神湯 豬血湯 牛雜湯 羊雜湯 肉羹 肉羹湯 魷魚羹 花枝羹 土魠魚羹 虱目魚羹 香菇肉羹 鴨肉羹 生炒花枝 排骨酥湯 排骨酥 紅油抄手 水餃 鍋貼 煎餃 蒸餃 酸辣湯餃 麻油雞 雞湯'],
  ['rice', '鵝肉 鴨肉 燒臘 烤鴨 燒鴨 燒鵝 白斬雞 桶仔雞 甕仔雞 甕窯雞 土雞 羊肉 豬腳 海南雞 油雞 肉粥 虱目魚粥 海鮮粥 鹹粥 廣東粥 清粥小菜 虱目魚 飯糰 便當 自助餐 椒麻雞 打拋豬 綠咖哩 宮保雞丁 三杯雞 客家小炒 韓式拌飯 石鍋拌飯 銅盤烤肉 羊肉炒飯 白粥 油飯 米糕 飯湯 米粉湯'],
  ['noodle', '麵線 大腸麵線 蚵仔麵線 蚵仔麵線糊 米粉湯 炒米粉 切仔麵 切阿麵 擔仔麵 陽春麵 涼麵 米苔目 粄條 板條 炒粄條 粿仔條 鍋燒麵 鍋燒意麵 炸醬麵 麻醬麵 乾麵 湯麵 意麵 米線 河粉 冬粉 雞絲麵 羊肉麵 鴨肉麵 鵝肉麵 泡麵 炒泡麵 刀削麵 拉麵 烏龍麵 蕎麥麵 炒烏龍麵 細麵 粗麵 拌麵 炒麵 牛肉麵 麵疙瘩 麵食 豆菜麵 螺螄粉 酸辣粉 韓式冷麵 冷麵'],
  ['hotpot', '火鍋 小火鍋 涮涮鍋 麻辣鍋 臭臭鍋 石頭火鍋 石頭鍋 羊肉爐 薑母鴨 鴛鴦鍋 酸菜白肉鍋 酸菜魚 壽喜燒 汕頭火鍋 沙茶火鍋 牛肉火鍋 溫體牛火鍋 豆腐鍋 豆腐煲 牛奶鍋 泡菜鍋 部隊鍋 燒酒雞 冬粉鴨 鍋物'],
  ['japanese', '壽司 生魚片 丼飯 牛丼 豬排飯 炸豬排 鰻魚飯 燒肉 日式燒肉 串燒 大阪燒 天丼 親子丼 海鮮丼 握壽司 迴轉壽司 天婦羅 咖哩飯 咖哩 蛋包飯 定食 唐揚雞 無菜單料理 懷石料理 燒鳥 手卷'],
  ['western', '牛排 鐵板燒 義大利麵 燉飯 披薩 比薩 焗烤 千層麵 豬排 漢堡排 炸魚薯條 早午餐 歐姆蛋 肋排 豬肋排 牛小排 烤雞 印度烤餅 烤餅 塔可 沙威瑪 德國豬腳'],
  ['burger', '漢堡 三明治 潛艇堡 熱壓三明治 貝果 熱狗堡 熱狗 牛肉堡 米漢堡 炭烤三明治'],
  ['breakfast', '蛋餅 燒餅 燒餅油條 飯糰 吐司 鐵板麵 豆漿 早餐 厚片 總匯三明治 粉漿蛋餅 炒蛋'],
  ['light', '沙拉 水煮餐 健康餐盒 蔬食 素食 素食自助餐']
];
const STYLE_OF = new Map(KNOWN.flatMap(([s, list]) => list.split(' ').map(n => [n, s] as [string, Style])));
// A word that fits a hundred different plates, or that people say of any place.
const VAGUE = /^(?:豆漿|早餐|素食|蔬食|麵食|海鮮|香腸|細麵|粗麵|泡麵|雞湯|沙朗|戰斧|菲力|肋眼|牛小排|羊肉|炸物|手卷|生魚片|烤餅|熱狗|饅頭|沙拉|炒蛋|麵糊|餐盒|鍋物|冬粉|白粥|虱目魚|甜不辣|地瓜球|春捲|燒賣|車輪餅|蘿蔔糕|厚片|鴨肉|土雞|香辣麵|咖哩|豬腳|吐司)$/;

/** A word from reviews, if it is the name of a meal. */
export function mealWord(w: string): Style | null {
  const n = tidy(w);
  if (n.length > 9 || VAGUE.test(n) || !/^\p{Script=Han}+$/u.test(n)) return null;
  const known = STYLE_OF.get(n);
  if (known) return known;
  const r = readDish(n, '主餐', 120);
  return r.kind === 'main' && r.style !== 'set' && r.name === n && n.length >= 3 ? r.style! : null;
}

const SIGN = [...STYLE_OF.keys()].filter(n => !/^(?:炒蛋|麵食|細麵|粗麵|沙拉|鍋物|豆漿|早餐|素食|蔬食|早午餐|包子|饅頭|厚片|雞湯|熱狗|烤餅|香腸|冬粉|生魚片)$/.test(n))
  .concat('滷肉飯 魯肉飯 肉燥飯 爌肉飯 控肉飯 焢肉飯 雞肉飯 火雞肉飯 豬腳飯 排骨飯 雞腿飯 鴨肉飯 鵝肉飯 燒肉飯 炒飯 蚵仔粥 牛肉飯 雞絲飯 叉燒飯 海南雞飯 煲仔飯 飯捲 牛肉捲餅 番茄牛肉麵 紅燒牛肉麵 清燉牛肉麵 豬腳麵線 猪腳 排骨麵 餛飩麵 雞肉飯 麻油麵線 當歸麵線 羊肉羹 蒸餃 韓式料理 牛雜'.split(' '))
  .sort((a, b) => b.length - a.length);
/** The dishes a shop's own name says it makes. */
export function onSign(name: string): Named[] {
  let left = tidy(name).replace(/魯肉飯/g, '滷肉飯').replace(/(?:沒有|不|未|無)(?:賣|供應|提供)[^)）】]*/g, '');
  const out: Named[] = [];
  for (const n of SIGN) {
    const at = left.indexOf(n);
    if (at < 0) continue;
    left = left.replaceAll(n, '　');
    const s = STYLE_OF.get(n) ?? readDish(n, '主餐', 120).style;
    if (s && n !== '韓式料理') out.push({ n, s, v: 0 });
  }
  if (!out.length) for (const [re, n, s] of [[/鍋燒/, '鍋燒麵', 'noodle'], [/[碳炭]烤|串烤/, '燒烤', 'japanese'], [/麵(?:館|店|攤|食館|屋)|拌麵|麵$/, '麵', 'noodle'], [/熱炒|快炒/, '熱炒', 'rice'], [/素食|蔬食/, '素食', 'light']] as [RegExp, string, Style][])
    if (re.test(left)) { out.push({ n, s, v: 0 }); break; }
  return out.slice(0, 4);
}

// The kinds that already say what comes to the table.
const KIND: [RegExp, string, Style][] = [
  [/麵疙瘩/, '麵疙瘩', 'noodle'], [/拉麵/, '拉麵', 'noodle'], [/蕎麥麵/, '蕎麥麵', 'noodle'], [/烏[龍冬]麵/, '烏龍麵', 'noodle'], [/冷麵/, '冷麵', 'noodle'],
  [/涮涮鍋/, '涮涮鍋', 'hotpot'], [/壽喜燒/, '壽喜燒', 'hotpot'], [/火鍋/, '火鍋', 'hotpot'], [/鐵板燒/, '鐵板燒', 'western'], [/燒肉|燒烤|烤肉/, '燒肉', 'japanese'],
  [/丼/, '丼飯', 'japanese'], [/天婦羅/, '天婦羅', 'japanese'], [/炸豬排/, '炸豬排', 'japanese'], [/鰻魚/, '鰻魚飯', 'japanese'], [/咖哩/, '咖哩飯', 'japanese'], [/壽司/, '壽司', 'japanese'], [/定食/, '定食', 'japanese'], [/大阪燒|御好燒/, '大阪燒', 'japanese'],
  [/餃子/, '餃子', 'soup'], [/關東煮/, '關東煮', 'snack'], [/粥/, '粥', 'rice'], [/飯盒|便當/, '便當', 'rice'], [/雞肉料理/, '雞肉料理', 'rice'],
  [/薄餅(?:餐廳|外)|披薩|比薩/, '披薩', 'western'], [/扒房|牛排/, '牛排', 'western'], [/炸雞/, '炸雞', 'fried'], [/炸物/, '炸物', 'fried'], [/漢堡/, '漢堡', 'burger'], [/三明治|三文治/, '三明治', 'burger'], [/熱狗/, '熱狗堡', 'burger'],
  [/麵店|麵食店/, '麵', 'noodle'], [/包點/, '包子', 'snack'], [/早餐/, '早餐', 'breakfast'], [/早午餐/, '早午餐', 'western'], [/自助餐/, '自助餐', 'rice'],
  [/海鮮|魚料理/, '海鮮料理', 'rice'], [/素食|純素|蔬食/, '素食', 'light'], [/沙[律拉]/, '沙拉', 'light'], [/日本|日式/, '日本料理', 'japanese'], [/韓國|韓式/, '韓國料理', 'rice'], [/泰國|泰式/, '泰國料理', 'rice'], [/越南/, '越南料理', 'noodle'],
  [/印度/, '印度料理', 'rice'], [/印尼/, '印尼料理', 'rice'], [/馬來西亞|新加坡/, '南洋料理', 'rice'], [/客家/, '客家菜', 'rice'], [/粵菜|港式|茶餐廳/, '港式料理', 'rice'], [/川菜|四川/, '川菜', 'rice'], [/意大利|義大利/, '義大利料理', 'western'], [/墨西哥/, '墨西哥料理', 'western'], [/美式/, '美式餐點', 'western'], [/法國/, '法國料理', 'western'], [/西餐/, '西餐', 'western'],
  [/熱炒|台菜|臺菜|台灣餐廳|臺灣餐廳/, '台灣料理', 'rice'], [/小吃/, '台灣小吃', 'snack'], [/快餐|速食/, '快餐', 'rice'], [/中菜/, '中式料理', 'rice'], [/熟食/, '熟食小吃', 'snack']
];
export const fromKind = (kinds: string[]): Named[] => {
  for (const k of kinds.slice(0, 2)) for (const [re, n, s] of KIND) if (re.test(k)) return [{ n, s, v: -1 }];
  return [];
};

/** Prices older than this say little about today's. */
const FRESH_MONTHS = 24;
const months = (on: string, today: string) => (+today.slice(0, 4) - +on.slice(0, 4)) * 12 + +today.slice(5, 7) - +on.slice(5, 7);
const LEAD = /^.*(?:點了?|吃了?|喝|[一兩二三]?[碗份盤個客]|的|是|買|叫了?|還有|以及|另外|單點|推薦|選擇?了?|來|這道|只要|才|賣|價格|價位|元|塊|和|跟|與|及|、)(?=\p{Script=Han}{3})/u;
export function paidFor(paid: [string, number, string][], today: string): Named[] {
  const by = new Map<string, Named | null>();
  for (const [raw, p, on] of paid) {
    if (!on || months(on, today) > FRESH_MONTHS || p < 25 || p > 1500) continue;
    const r = readDish(taiwanese(raw).replace(LEAD, ''), '主餐', Math.max(p, 45));
    if (r.kind !== 'main' || r.style === 'set' || r.name.length < 3 || r.name.length > 9 || VAGUE.test(r.name) || /每|共|加|元|塊|價|吃|點|只|才|要|有|是|了|人|都|我|從|由|漲|降|年|一樣|評論|限定|外送|[一二兩三四五六]組|小時|分鐘/.test(r.name)) continue;
    const was = by.get(r.name);
    if (was === undefined || (was && on > was.on!)) by.set(r.name, { n: r.name, s: r.style!, v: -4, p, on });
    else if (was && was.on === on && was.p !== p) by.set(r.name, null);
  }
  return [...by.values()].filter(x => x !== null);
}
/** A caption that is just a dish: 帶骨紅燒牛肉麵, not 牛肉麵與小菜 nor 招牌與門口. */
export function plated(plates: string[], shop: string): Named[] {
  const out = new Map<string, Named>();
  for (const c of plates) {
    const all = taiwanese(tidy(c)), rest = all.replace(shop, '');
    const n = rest.length >= 4 ? rest : all;
    if (n.length < 3 || n.length > 9 || !/^\p{Script=Han}+$/u.test(n) || /[與和及佐配附淋搭跟]|店|招牌|門口|用餐|料理|環境|製作|現場|美味|好吃|套餐|外觀|餐點|菜色|近照|特寫|排隊|攤|櫃|各式|多種|我|的/.test(n)) continue;
    const s = STYLE_OF.get(n) ?? (() => { const r = readDish(n, '主餐', 120); return r.kind === 'main' && r.name === n ? r.style : undefined; })();
    if (s && !VAGUE.test(n) && !out.has(n)) out.set(n, { n, s, v: -2 });
  }
  return [...out.values()].slice(0, 5);
}

export function mealsOf(name: string, seen: NonNullable<Read['seen']>, menu: Named[] = [], today = '9999-12'): Named[] {
  const sign = onSign(name);
  const said = seen.said.flatMap(([w, v]) => { const s = v >= 2 ? mealWord(w) : null; return s ? [{ n: tidy(w), s, v }] : []; });
  // One dish once, by its best evidence; 炒麵 goes when 海鮮炒麵 is there too.
  const known = [...menu, ...paidFor(seen.paid ?? [], today)];
  const more = [...said, ...plated(seen.plates ?? [], name).filter(x => !said.some(y => y.n === x.n))];
  // With a proper menu in hand, a bare word (炒飯) adds nothing to 蝦仁炒飯.
  const out = [...known, ...more.filter(x => !known.some(y => y.n.includes(x.n))), ...sign.filter(x => ![...known, ...more].some(y => y.n.includes(x.n)))];
  const kept = out.filter((x, i) => out.findIndex(y => y.n === x.n) === i).slice(0, Math.max(8, Math.min(known.length + 3, 30)));
  return kept.length ? kept : fromKind(seen.kinds);
}

/** What most say a person spends; when they split evenly, all of it. */
export function perPerson(spent: Record<string, number>): [number, number] | undefined {
  const all = Object.entries(spent).map(([k, n]) => ({ lo: +k.split('-')[0], hi: +k.split('-')[1], n })).filter(x => x.hi > x.lo && x.hi <= 5000);
  if (!all.length) return undefined;
  const top = Math.max(...all.map(x => x.n)), of = all.filter(x => x.n === top);
  return [Math.min(...of.map(x => x.lo)), Math.max(...of.map(x => x.hi))];
}

export function placeFrom(r: Read, menu: Named[] = []): Place | null {
  const s = r.seen, name = tidy(r.name ?? '').replace(/\s*[(（【\[|｜][^)）】\]]*(?:店休|公休|休息|訂位|預約|請|外送|加賴|line)[^)）】\]]*[)）】\]]?/gi, '').slice(0, 30).trim();
  if (r.gone || !s || !r.spot || !name || shutDown(r.name ?? '') || /暫停營業|已搬遷|已結束|露營/.test(r.name ?? '')) return null;
  const d = mealsOf(name, s, menu, r.at);
  // A bar or a cake shop counts only when its guests name a meal.
  if (!servesMeals(s.kinds) && !(/咖啡|酒吧|酒館|甜品|餅店|茶|冰/.test(s.kinds.join()) && d.some(x => x.v >= 3 || x.p))) return null;
  const h = (r.hours ?? []).filter(x => x.days.length);
  const spend = perPerson(s.spent);
  return { c: BigInt(s.fid.split(':')[1]).toString(36), n: name, at: r.spot, on: r.at, ...(h.length && !(h.every(allDay) && h.length > 1) ? { h } : {}), ...(spend ? { r: spend } : {}), d };
}

export const FILE = 'data/places.ndjson.gz';
export const readPlaces = (): Place[] =>
  existsSync(FILE) && !OFF.has('gmaps') ? gunzipSync(readFileSync(FILE)).toString('utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];

function main() {
  const by = new Map(readPlaces().map(p => [p.c, p]));
  const lines = existsSync('.cache/gmaps.jsonl') ? readFileSync('.cache/gmaps.jsonl', 'utf8').split('\n').filter(Boolean) : [];
  // Photos of one menu, front and back; a dish at two prices is the newer photo's.
  const menus = new Map<string, Named[]>();
  if (existsSync('.cache/photos.jsonl'))
    for (const l of readFileSync('.cache/photos.jsonl', 'utf8').split('\n').filter(Boolean)) {
      const r = JSON.parse(l) as { fid: string; on: string; words?: Word[] };
      if (!r.words?.length || !r.on || months(r.on, new Date().toISOString()) > FRESH_MONTHS) continue;
      const was = menus.get(r.fid) ?? [];
      const now = board(r.words).map(b => ({ ...b, v: -3, on: r.on }));
      menus.set(r.fid, [...was, ...now].sort((a, b) => (a.on! < b.on! ? 1 : -1)));
    }
  let read = 0;
  for (const l of lines) {
    const r = JSON.parse(l) as Read;
    if (!r.seen) continue;
    read++;
    const p = OFF.has(`gmaps:${r.id}`) ? null : placeFrom(r, menus.get(r.seen.fid));
    if (p) by.set(p.c, p);
    else by.delete(BigInt(r.seen.fid.split(':')[1]).toString(36));
  }
  const all = [...by.values()].sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1]);
  writeFileSync(FILE, gzipSync(all.map(p => JSON.stringify(p)).join('\n') + '\n', { level: 9 }));
  const n = (f: (p: Place) => boolean) => all.filter(f).length;
  console.log(`${lines.length} asked, ${read} on Google, ${all.length} places to eat: ${n(p => p.d.some(x => x.v === -3))} with a menu photo's prices, ${n(p => p.d.some(x => x.v === -4))} with a review's (${all.reduce((k, p) => k + p.d.filter(x => x.p).length, 0)} priced dishes), ${n(p => p.d.some(x => x.v > 0))} with a dish from reviews, ${n(p => p.d.some(x => x.v === 0) && !p.d.some(x => x.v > 0))} from the sign, ${n(p => p.d[0]?.v === -1)} by kind, ${n(p => !p.d.length)} with none; ${n(p => !!p.r)} with a spend, ${n(p => !!p.h)} with hours`);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
