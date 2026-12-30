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
import { STYLE_OF } from './known.ts';
import { allDay, shutDown, type Shop as Read } from './shop.ts';
import { servesMeals } from './sources/gmaps.ts';
import { OFF } from './sources/index.ts';
import { inTaiwan } from '../src/core/geo.ts';
import type { Hours } from '../src/core/types.ts';

/** `v`: how many reviews name it; 0 on the sign, -1 the kind of kitchen, -2 a
 *  photo's caption, -3 a photographed menu, -4 a price in a review. */
export interface Named { n: string; s: Style; v: number; p?: number; f?: 1; on?: string }
export interface Place { c: string; n: string; at: [number, number]; on: string; h?: Hours[]; r?: [number, number]; d: Named[] }

// A word that fits a hundred different plates, or that people say of any place.
const VAGUE = /^(?:豆漿|早餐|素食|蔬食|麵食|海鮮|香腸|細麵|粗麵|泡麵|雞湯|沙朗|戰斧|菲力|肋眼|牛小排|羊肉|炸物|手卷|生魚片|烤餅|熱狗|饅頭|沙拉|炒蛋|麵糊|餐盒|鍋物|冬粉|白粥|虱目魚|甜不辣|地瓜球|春捲|燒賣|車輪餅|蘿蔔糕|厚片|鴨肉|土雞|香辣麵|咖哩|豬腳|吐司)$/;

/** The dish alone: no bowl size, no 'one bowl of', one spelling. */
export const plainly = (n: string) => n
  .replace(/^(?:號餐|推薦?|new|hot|[★☆●◎※])\s*(?=\p{Script=Han}{3})/iu, '')
  .replace(/^(?:一?[碗份盤個]|一[客盒]|[大小中]碗的?|外帶|內用|現[點煮炒做烤]|手工製作|經典傳統|傳統經典)(?=\p{Script=Han}{3})/u, '')
  .replace(/\s*[(（][大中小碗]?[)）]$|(?<=\p{Script=Han}{3})(?:[大中小]碗|[一1]?[碗份]|\s*附湯|一律|套餐|[大小]的)$|\s[大中小]$/u, '')
  .replace(/^裝(?=\p{Script=Han}{3})|(?<=\p{Script=Han}{4})盤$/u, '').replace(/魯肉(?=飯|便當)/, '滷肉').replace(/肉臊/, '肉燥').trim();
/** Words around a dish, not in its name. */
const TALK = /區|紙[碗盒]|牆|門市|看板|手持|實拍|預約|評論|贈送|盛裝|灑上|拼貼|彩繪|兩[盤碗份]|雙盤|一律|正常|味道|[一兩二三]?[個]便當|早餐店|餐廳|門麵|一碗|白飯|外送|外帶|盒裝|指南|內[餡陷]|販售|木桶|熱騰騰|原本|想說|當時|還[敢賣]|今天|自帶|這樣|大推|雖|但|為|買|塊$|刀$|條子$|食用|方式|排餐$|飯友|團圓飯|便當盒|麵糊|飯欄|^(?:定食|王子麵|科學麵|招牌[飯麵]|綜合[飯麵]|米飯|飯類|麵類|大碗麵|小碗麵|西餐|煎飯|飯麵|炒飯麵)$/;

/** A word from reviews, if it is the name of a meal. */
export function mealWord(w: string): Style | null {
  const n = tidy(w);
  if (n.length > 9 || VAGUE.test(n) || TALK.test(n) || !/^\p{Script=Han}+$/u.test(n)) return null;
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
  let left = tidy(name).replace(/魯肉飯/g, '滷肉飯').replace(/鷄/g, '雞').replace(/[塩盐]/g, '鹽').replace(/飯包/g, '便當').replace(/餃子館/g, '水餃館').replace(/(?:沒有|不|未|無)(?:賣|供應|提供)[^)）】]*/g, '');
  const out: Named[] = [];
  for (const n of SIGN) {
    const at = left.indexOf(n);
    if (at < 0) continue;
    left = left.replaceAll(n, '　');
    const s = STYLE_OF.get(n) ?? readDish(n, '主餐', 120).style;
    if (s && n !== '韓式料理') out.push({ n, s, v: 0 });
  }
  if (!out.length) for (const [re, n, s] of [[/鍋燒/, '鍋燒麵', 'noodle'], [/[碳炭]烤|串烤/, '燒烤', 'japanese'], [/麵(?:館|店|攤|食館|屋)|拌麵|麵$/, '麵', 'noodle'], [/熱炒|快炒/, '熱炒', 'rice'], [/素食|蔬食/, '素食', 'light'], [/麻辣/, '麻辣鍋', 'hotpot'], [/涮涮/, '涮涮鍋', 'hotpot'], [/[鍋火]鍋|鍋物|個人鍋|鍋$/, '火鍋', 'hotpot'], [/羹/, '羹', 'soup'], [/烤魚/, '烤魚', 'rice'], [/麵[舖鋪坊莊王]|製麵/, '麵', 'noodle'], [/居酒屋|串/, '居酒屋料理', 'japanese'], [/海產|海鮮/, '海鮮料理', 'rice'], [/越南|越式|台越/, '越南料理', 'noodle'], [/泰式|泰食|泰國/, '泰國料理', 'rice'], [/川菜|四川/, '川菜', 'rice'], [/台菜|臺菜|合菜/, '台菜', 'rice'], [/義式|歐風|歐陸/, '義大利料理', 'western'], [/韓式|韓國/, '韓國料理', 'rice'], [/客家/, '客家菜', 'rice'], [/港式|茶餐廳/, '港式料理', 'rice'], [/飯麵/, '麵', 'noodle'], [/早餐|早點|晨食/, '早餐', 'breakfast'], [/早午餐|brunch/i, '早午餐', 'western'], [/簡餐|快餐/, '簡餐', 'rice'], [/小吃/, '台灣小吃', 'snack'], [/海鮮|漁港/, '海鮮料理', 'rice'], [/餐盒|餐包/, '便當', 'rice']] as [RegExp, string, Style][])
    if (re.test(left)) { out.push({ n, s, v: /^(?:鍋燒麵|麻辣鍋|涮涮鍋|火鍋|烤魚|燒烤)$/.test(n) ? 0 : -1 }); break; }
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
const LEAD = /^(?:[顆粒碗份個](?=\p{Script=Han}{2})|.*(?:點了?|吃了?|喝|[一兩二三]?[碗份盤個客]|的|是|買|叫了?|還有|以及|另外|單點|推薦|選擇?了?|來|這道|只要|才|賣|價格|價位|元|塊|和(?![風牛])|跟|與|及|、)(?=\p{Script=Han}{3}))/u;
// 檸檬雞排已漲到 95, 刀削麵一碗也只要 90: the words between a dish and its price.
const TAIL = /(?:[已也就都還竟居然現在目前只才僅要賣漲到價格位是為大約]+|[一1](?:碗|份|盤|個|客|盒)|[單每]?[點碗份盤]價?|售價|定價|單價|原價|內用|外帶)+$/u;
export function paidFor(paid: [string, number, string][], today: string): Named[] {
  const by = new Map<string, Named | null>();
  for (const [raw, p, on] of paid) {
    if (!on || months(on, today) > FRESH_MONTHS || p < 25 || p > 1500) continue;
    // Not a dish's own price: an extra, a discount, or two of them together.
    if (/加[購點價]|再加|升級|折扣|優惠|特價|花費|總共|一共|合計|[兩二三四五六七八九十2-9][個碗份盤客顆片]/.test(raw)) continue;
    const r = readDish(taiwanese(raw).replace(TAIL, '').replace(/[大中小](?:碗|份)?的?$/, '').replace(LEAD, '').replace(/^(?:內用|外帶|[一1][碗份盤個客]|菜單上?|和(?=[蛋麵飯]))/, ''), '主餐', Math.max(p, 45));
    if (r.kind !== 'main' || r.style === 'set' || r.name.length < 3 || r.name.length > 9 || VAGUE.test(r.name) || /每|共|加|元|塊|價|吃|點|只|才|要|有|是|了|人|都|我|從|由|漲|降|年|一樣|評論|限定|外送|[一二兩三四五六]組|小時|分鐘|這|那|不|最|跟|少|小小|型|[一兩二三四五六]?[個盒袋包](?!子|種)|路邊|今|現場|店|年前|前|後|第|次|以為|普通|便宜|貴|大概|左右|平日|假日|晚|中午|早上|自己|朋友|小孩|老闆|份量|內容|菜色|主菜|配菜|隨便|然|卻|但|而|因|所以|如|若|可|會|能|想|看|去|來|沒|無(?!骨|刺)|超|很|太|真|好|大清|共|雖|寫|菜單|說|收銀|餐$|套餐/.test(r.name)) continue;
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
    if (n.length < 3 || n.length > 9 || !/^\p{Script=Han}+$/u.test(n) || /[與和及佐配附淋搭跟]|店|招牌|門口|用餐|料理|環境|製作|現場|美味|好吃|套餐|外觀|餐點|菜色|近照|特寫|排隊|攤|櫃|各式|多種|我|的/.test(n) || TALK.test(n)) continue;
    const s = STYLE_OF.get(n) ?? (() => { const r = readDish(n, '主餐', 120); return r.kind === 'main' && r.name === n ? r.style : undefined; })();
    if (s && !VAGUE.test(n) && !out.has(n)) out.set(n, { n, s, v: -2 });
  }
  return [...out.values()].slice(0, 5);
}

export function mealsOf(name: string, seen: NonNullable<Read['seen']>, menu: Named[] = [], today = '9999-12'): Named[] {
  // 自助餐 on a sign is a kind of place too, not a dish.
  const sign = onSign(name).map(x => (/^(?:自助餐|素食自助餐|炸物)$/.test(x.n) ? { ...x, v: -1 } : x));
  const said = seen.said.flatMap(([w, v]) => { const s = v >= 2 ? mealWord(w) : null; return s ? [{ n: tidy(w), s, v }] : []; });
  // One dish once, by its best evidence; 炒麵 goes when 海鮮炒麵 is there too.
  const known = [...menu, ...paidFor(seen.paid ?? [], today)];
  const more = [...said, ...plated(seen.plates ?? [], name).filter(x => !said.some(y => y.n === x.n))];
  // With a proper menu in hand, a bare word (炒飯) adds nothing to 蝦仁炒飯.
  const out = [...known, ...more.filter(x => !known.some(y => y.n.includes(x.n))), ...sign.filter(x => ![...known, ...more].some(y => y.n.includes(x.n)))];
  const tidyOut = out.flatMap(x => { const n = plainly(x.n); return (n.length > 1 || x.v === -1) && !(x.v !== 0 && TALK.test(n)) ? [{ ...x, n }] : []; });
  const kept = tidyOut.filter((x, i) => tidyOut.findIndex(y => y.n === x.n) === i).slice(0, Math.max(8, Math.min(known.length + 3, 30)));
  // A kind of food says nothing once a dish is known.
  const dishes = kept.filter(x => x.v !== -1);
  return dishes.length ? dishes : kept.length ? kept : fromKind(seen.kinds);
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
  if (r.gone || !s || !r.spot || !inTaiwan(r.spot) || !/\p{L}/u.test(name) || shutDown(r.name ?? '') || /暫停營業|已搬遷|已結束|露營/.test(r.name ?? '')) return null;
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

/** A menu photo not read this round still says what it said last time; one read again speaks for itself. */
export const lastPhoto = (was: Place | undefined, today: string, again?: Set<string>): Named[] =>
  (was?.d ?? []).filter(x => x.v === -3 && x.on && !again?.has(x.on) && months(x.on, today) <= FRESH_MONTHS);

function main() {
  const by = new Map(readPlaces().map(p => [p.c, p]));
  const lines = existsSync('.cache/gmaps.jsonl') ? readFileSync('.cache/gmaps.jsonl', 'utf8').split('\n').filter(Boolean) : [];
  // Photos of one menu, front and back; a dish at two prices is the newer photo's.
  const menus = new Map<string, Named[]>(), tried = new Map<string, Set<string>>();
  if (existsSync('.cache/photos.jsonl'))
    for (const l of readFileSync('.cache/photos.jsonl', 'utf8').split('\n').filter(Boolean)) {
      const r = JSON.parse(l) as { fid: string; on: string; words?: Word[] };
      tried.set(r.fid, (tried.get(r.fid) ?? new Set()).add(r.on));
      if (!r.words?.length || !r.on || months(r.on, new Date().toISOString()) > FRESH_MONTHS) continue;
      const was = menus.get(r.fid) ?? [];
      const now = board(r.words).map(b => ({ ...b, v: -3, on: r.on }));
      menus.set(r.fid, [...was, ...now].sort((a, b) => (a.on! < b.on! ? 1 : -1)));
    }
  // Photos that said nothing: scrape/photos.py goes on to that place's next one.
  if (tried.size) writeFileSync('.cache/again.json', JSON.stringify([...tried.keys()].filter(f => !menus.get(f)?.length)));
  let read = 0;
  for (const l of lines) {
    const r = JSON.parse(l) as Read;
    if (!r.seen) continue;
    read++;
    const c = BigInt(r.seen.fid.split(':')[1]).toString(36);
    const p = OFF.has(`gmaps:${r.id}`) ? null : placeFrom(r, menus.get(r.seen.fid)?.length ? menus.get(r.seen.fid) : lastPhoto(by.get(c), r.at, tried.get(r.seen.fid)));
    if (p) by.set(c, p);
    else by.delete(c);
  }
  const all = [...by.values()].sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1]);
  writeFileSync(FILE, gzipSync(all.map(p => JSON.stringify(p)).join('\n') + '\n', { level: 9 }));
  const n = (f: (p: Place) => boolean) => all.filter(f).length;
  console.log(`${lines.length} asked, ${read} on Google, ${all.length} places to eat: ${n(p => p.d.some(x => x.v === -3))} with a menu photo's prices, ${n(p => p.d.some(x => x.v === -4))} with a review's (${all.reduce((k, p) => k + p.d.filter(x => x.p).length, 0)} priced dishes), ${n(p => p.d.some(x => x.v > 0))} with a dish from reviews, ${n(p => p.d.some(x => x.v === 0) && !p.d.some(x => x.v > 0))} from the sign, ${n(p => p.d[0]?.v === -1)} by kind, ${n(p => !p.d.length)} with none; ${n(p => !!p.r)} with a spend, ${n(p => !!p.h)} with hours`);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
