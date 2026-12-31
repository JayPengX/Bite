// From what Google says of a place to what Bite says of it: whether it is worth
// sending anyone to, what it mainly is, and what people order there.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { inTaiwan } from '../src/core/geo.ts';
import { hoursIn, hoursOut, type Group, type Shop } from '../src/core/types.ts';
import type { Entry } from './google.ts';

/** A shop, the day it was last seen open for business, and how many weeks running it was not found. */
export interface Place extends Shop { on: string; miss?: number }

/** Fewer reviews than this, and nobody can say it is still there. */
export const REVIEWS = 10;

/** The name on the door, without what owners add for the search. */
export function cleanName(s: string): string {
  let n = s.normalize('NFKC').replace(/[\p{Extended_Pictographic}\p{Cf}\uFE0F]/gu, '').replace(/[~〜]/g, '-')
    // No phone number, no account, no person: only the shop.
    .replace(/[(\[]?\s*(?:市話|電話|專線|手機|tel)?[:\s.]*\(?0\d{1,3}\)?[-\s]?\d{3,4}[-\s]?\d{3,4}\s*[)\]]?/gi, ' ').replace(/[(\[]?\s*(?:(?:市話|電話|tel|統一編號|統編)[:\s]*\d{5,}|\d{7,})\s*[)\]]?|@\s*:?\s*\d+/gi, ' ').replace(/[(\[]?\s*(?:官方)?\s*(?:line|賴)\s*(?:id)?\s*[:@].*$|@[\w.]{4,}.*$|(?:負責人|聯絡人)[:\s]?\p{Script=Han}{2,4}.*$/giu, ' ')
    .replace(/[(\[【〔「][^)\]】〕」]*(?:休|訂位|預約|預訂|外送|外帶|外燴|加賴|line|電話|遷|搬|原|旁|對面|請|歡迎|營業|推薦|必吃|必比登|美食|停車|包場|\/|、)[^)\]】〕」]*(?:[)\]】〕」]|$)/gi, ' ')
    .replace(/^[\d/\-\s]+(?:店休|公休|休息)/, '').replace(/(?<=\S{2})\s*(?:[|∣│丨].*|-?\s*(?:休假|公休|店休|清明|春節|過年|元旦|連假|國定|週[一二三四五六日].{0,3}休).*)$/u, '').replace(/\s+/g, ' ').replace(/^[\s\-_/|·・,.、:*]+|[\s\-_/|·・,、:*(\[【]+$/g, '').trim();
  // 早午餐店/早餐/蛋餅/麵: the menu is not the name.
  n = /^([^/]{4,})\/[^/]*\//.exec(n)?.[1].trim() ?? n;
  if ([...n].length <= 24) return n;
  // Still long: up to the last break that leaves a name.
  const cut = n.slice(0, 24).replace(/(?<=.{4})[\s\-(/、,.][^\s\-(/、,.]*$/u, '');
  return cut.trim();
}

const RICE_WORD = /飯(?!糰|店|館)|便當|丼|餐盒/, NOODLE_WORD = /麵(?!包|線糊|粉|糊|茶)|米粉|冬粉|粄條|板條|河粉|米線|烏[龍冬](?!茶)/;
const BREAKFAST_WORD = /早餐|早午餐|早點|brunch|漢堡(?!排)|(?<!城)堡(?!仔|壘)|三明治|三文治|[吐土]司|貝果|帕尼尼|蛋餅|飯糰|燒餅|蘿蔔糕|饅頭|鐵板麵/i;

// In this order: 蔬食火鍋 is first of all 素食, 越南河粉 is 泰越南洋 before it is 麵食.
const IS: [Group, RegExp][] = [
  ['veg', /素食|蔬食|純素|素菜|vegan/i],
  ['hotpot', /火鍋|鍋物|涮|麻辣鍋|石頭鍋|臭臭鍋|小火鍋|羊肉爐|薑母鴨|壽喜|[個一]人鍋|鍋$/],
  ['korean', /韓式|韓國|韓食|韓料|豆腐鍋/],
  ['southeast', /泰式|泰國|越南|越式|越泰|印尼|河粉|南洋|東南亞|馬來|新加坡|打拋|印度|緬甸|雲南|滇/],
  ['grill', /燒肉|燒烤|烤肉|串燒|碳烤|炭烤|串烤|BBQ|烤雞串/i],
  ['japanese', /日式|日本|壽司|鮨|丼|居酒屋|拉麵|定食|生魚|大阪燒|御好燒|蕎麥|天婦羅|烏冬|鰻/],
  ['breakfast', /早餐|早午餐|早點|brunch|豆漿|美而美|美芝城|麥味登|弘爺|拉亞|[吐土]司|蛋餅|飯糰|三明治|三文治|貝果|燒餅|饅頭/i],
  ['western', /義式|義大利|意大利|意麵餐|披薩|比薩|薄餅|pizza|牛排|排餐|扒房|西餐|美式|法式|法國|墨西哥|漢堡|burger|pasta|bistro|鐵板燒|速食|快餐店|麥當勞|肯德基/i],
  ['fried', /雞排|鹹酥|鹽酥|炸雞|炸物/],
  ['dumpling', /餃|餛飩|抄手|湯包|小籠|鍋貼|水煎包|包子|包點/],
  ['noodle', /麵(?!包|茶)|米粉|冬粉|粄條|米線/],
  ['rice', /飯(?!店|館)|便當|餐盒|自助餐|燒臘|粥/],
  ['taiwan', /熱炒|快炒|現炒|小炒|台菜|臺菜|合菜|海鮮|海產|客家|川菜|四川|粵菜|港式|酒樓|家常菜|鵝肉|甕仔雞|土雞/],
  ['snack', /小吃|滷味|臭豆腐|蚵仔|肉圓|碗粿|米糕|黑白切|甜不辣|關東煮|潤餅|羹|割包|刈包|豬血|章魚燒|捲餅|蔥油餅|蔥抓餅|肉粽|鴨血|四神|牛肉湯|牛雜|羊肉/]
];
const first = (s: string) => IS.find(([, w]) => w.test(s))?.[0];
export function groupOf(name: string, kinds: string[], said: [string, number][]): Group {
  const kind = kinds.slice(0, 2).map(first).find(Boolean);
  const named = first(name);
  if (named) return named;
  if (kind) return kind;
  const by = new Map<Group, number>();
  for (const [w, v] of said) { const g = first(w); if (g) by.set(g, (by.get(g) ?? 0) + v); }
  const top = [...by].sort((a, b) => b[1] - a[1])[0];
  return top && top[1] >= 3 ? top[0] : /台灣|臺灣|中菜/.test(kinds.join()) ? 'taiwan' : 'other';
}

const FOOD = /(?:飯|麵|麵線|米粉|冬粉|粄條|河粉|粥|鍋|湯|羹|餃|餛飩|抄手|湯包|小籠包|刈包|割包|水煎包|肉包|堡|排|雞|鴨|鵝|雞腿|排骨|雞塊|捲|餅|糕|肉圓|壽司|丼|咖哩|披薩|比薩|吐司|三明治|便當|滷味|豆腐|肉|大腸|沙拉|定食|關東煮|甜不辣|串燒|生魚片|蚵仔煎|飯糰|焗烤|肉粽|泡菜鍋|爐)$/;
const NOT_FOOD = /^(?:[白米醋]飯|豬肉|牛肉|羊肉|雞肉|鴨肉|白肉|赤肉|雞胸肉|雞腿肉|肉|麵|飯|湯|鍋|雞|鴨|羹|餃|粥|餅|堡|甜湯|清湯|紅豆湯|綠豆湯|泡麵|細麵|粗麵|油麵|王子麵|吃飯|早餐|蛋糕|年糕|豬血糕|油豆腐|餐飯|晚飯|午飯|手捲|血湯|安排|微波爐|電鍋|搭配.*|.*小吃.*)$/;
/** What its reviews name most, three at most: 滷肉飯 goes when 招牌滷肉飯 is there. */
export function foodsOf(said: [string, number][]): string[] {
  const out: string[] = [];
  for (const [w] of said.filter(([w, v]) => v >= 2 && w.length > 1 && w.length < 8 && /^\p{Script=Han}+$/u.test(w) && FOOD.test(w) && !NOT_FOOD.test(w)).sort((a, b) => b[1] - a[1]))
    if (out.length < 3 && !out.some(x => x.includes(w) || w.includes(x))) out.push(w);
  return out;
}

/** What most say a person spends; when they split evenly, all of it. */
export function perPerson(spent: Record<string, number>): [number, number] | undefined {
  const all = Object.entries(spent).map(([k, n]) => ({ lo: +k.split('-')[0], hi: +k.split('-')[1], n })).filter(x => x.hi > x.lo && x.hi <= 5000);
  if (!all.length) return undefined;
  const top = Math.max(...all.map(x => x.n)), of = all.filter(x => x.n === top);
  return [Math.min(...of.map(x => x.lo)), Math.max(...of.map(x => x.hi))];
}

const MEAL = /餐|食|麵|飯|鍋|小吃|料理|菜館|燒烤|烤肉|便當|熟食|早點|漢堡|披薩|壽司|牛排|海鮮|素|熱狗|三明治|三文治|炸雞|攤|酒家|酒樓|扒房|居酒屋|餃子/;
const NOT_MEAL = /甜品|冰品|飲料|雪糕|糕餅|餅店|咖啡|茶|酒吧(?!扒房)|酒館|珍珠|曲奇|班戟|冬甩|麵包|商店|用品|食品|食材|禮盒|旅遊|婚禮|宴會|市場|夜市|美食廣場|到會|精品|超級|便利|住宿|酒店|旅館|露營|公園|學校|教室|批發|製造|農/;
const NOT_NAME = /ktv|麻糬|釣蝦|冰果|冰品|紅豆餅|車輪餅|飲料|手搖|豆花|剉冰|冰店|蛋糕|烘焙|麵包|甜點|超市|便利商店|7-?eleven|全家便利|全聯|星巴克|starbucks|50嵐|製麵(?:廠|所)|食品行|露營|宴會|外燴|辦桌|搬遷|搬到|搬至|移到|移至|結束營業|歇業|停業|(?<!阿)月子|三溫暖|汗蒸|禮賓室|貴賓室|員工餐廳|^\S{1,4}團膳|中央廚房|無對外|宅配(?:晚餐|工廠)|(?:晚餐|冷凍)宅配|網購|冷凍(?:生鮮|食品|調理)|只\S{0,3}售冷凍|(?:製麵|食品|生產)工廠|食材(?:專賣|料?批發)|素食食材|免洗餐具|網咖|撞球|^(?:\S{0,4}夜市|\S{0,3}黃昏市場)$|^\S*(?:食品|企業|實業|國際|科技|顧問|事業|股份)有限公司$/i;
// 燒仙草 and 刨冰 are no lunch, unless the name or its reviews have a meal in them.
const SWEET = /仙草|刨冰|雪花冰|冰菓|甜品|芋圓|甜湯/, SAVOURY = /餐|食|麵|飯|鍋|小吃|料理|菜|燒烤|串燒|烤肉|便當|早點|漢堡|披薩|壽司|排|海鮮|素|[雞鴨鵝豬牛羊]|肉|粥|羹|餃|米|粿|粽|豆腐|客家|滷|炸|捲|餅|關東煮/;
export const onlySweets = (name: string, foods: string[]) => SWEET.test(name) && !SAVOURY.test(name) && !foods.length;
/** Its own notice in the name counts as closed, except a day off. 月子餐 is brought to mothers at home; a lounge, a staff canteen or a caterer's kitchen is no place to walk into for lunch, and a night market is not one shop. */
export function servesMeals(name: string, kinds: string[], said: [string, number][]): boolean {
  if (NOT_NAME.test(name) || !kinds.length || !kinds.some(k => MEAL.test(k) && !NOT_MEAL.test(k))) return false;
  // Mainly a café, a bar or a sweet shop: only when people go there to eat a meal.
  return !NOT_MEAL.test(kinds[0]) || said.reduce((n, [w, v]) => n + (RICE_WORD.test(w) || NOODLE_WORD.test(w) ? v : 0), 0) >= 5 || BREAKFAST_WORD.test(name);
}

/** The shop as Bite keeps it, or null when it is not one to send anyone to. */
export function placeFrom(e: Entry, on: string, was?: Place): Place | null {
  if (e.closed || e.reviews < REVIEWS || !e.hours.length || !inTaiwan(e.at)) return null;
  const n = cleanName(e.name);
  // A list of places leaves out what the reviews say: then what they said before still stands.
  if (!/\p{L}/u.test(n) || !(was && !e.said.length) && !servesMeals(e.name, e.kinds, e.said)) return null;
  const r = perPerson(e.spent) ?? was?.r, keep = was && !e.said.length, k = keep ? was.k : foodsOf(e.said);
  if (onlySweets(n, k)) return null;
  return { id: e.id, n, at: e.at, on, h: e.hours, ...(r ? { r } : {}), ...(e.stars ? { v: [e.stars, e.reviews] as [number, number] } : was?.v ? { v: was.v } : {}), ...(was?.o ? { o: was.o } : {}), g: keep ? was.g : groupOf(n, e.kinds, e.said), k };
}

/** The whole list. The copy in git is where the first weekly look starts; after it the `shops` release has the newest. */
export const FILE = 'data/places.ndjson.gz';
export const readPlaces = (): Place[] => gunzipSync(readFileSync(FILE)).toString('utf8').split('\n').filter(Boolean).map(l => { const p = JSON.parse(l); return { ...p, h: hoursOut(p.h) }; });
export function writePlaces(all: Iterable<Place>) {
  const list = [...all].sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1]);
  writeFileSync(FILE, gzipSync(list.map(p => JSON.stringify({ ...p, h: hoursIn(p.h) })).join('\n') + '\n', { level: 9 }));
}
