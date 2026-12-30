// The words of a photographed menu, back into dishes with prices. A price
// belongs to the dish on its own line, straight along that line's slant with
// nothing else between. Whatever is unsure is left out: a dish without a price
// still counts, a wrong price doesn't.
import { readDish, tidy, type Style } from './dish.ts';
import { STYLE_OF } from './known.ts';

export type Word = [corners: number[], text: string, sure: number];
export interface Priced { n: string; p: number; s: Style; f?: 1 }

// The reader writes some characters the mainland way.
const S = '饼猪鸡鸭鹅鱼虾面饭汤锅卤炖烧丝酱葱萝卜红鲜贝咸干麦汉热冻凉绿黄龙凤蚝肠脑杂烩馄饨饺馅馒头盖浇浆油条绵乌冬骨双综总汇经济图块个双时价格单点内带外卖厅馆两种类选择盘罗宋东坡坛泡椒麻辣鳕鲑鲔鳗鲷鱿鲍蛎蛤参药当归补养壮韩泰越';
const T = '餅豬雞鴨鵝魚蝦麵飯湯鍋滷燉燒絲醬蔥蘿蔔紅鮮貝鹹乾麥漢熱凍涼綠黃龍鳳蠔腸腦雜燴餛飩餃餡饅頭蓋澆漿油條綿烏冬骨雙綜總匯經濟圖塊個雙時價格單點內帶外賣廳館兩種類選擇盤羅宋東坡罈泡椒麻辣鱈鮭鮪鰻鯛魷鮑蠣蛤參藥當歸補養壯韓泰越';
const TW = new Map([...S].map((c, i) => [c, [...T][i]]));
export const taiwanese = (s: string) => [...s].map(c => TW.get(c) ?? c).join('')
  // Look-alikes that no dish is called.
  .replace(/[睛晴清]魚/g, '鯖魚').replace(/陽州/g, '揚州').replace(/叛條/g, '粄條').replace(/肉[焕煥]/g, '肉焿').replace(/鷄/g, '雞').replace(/咖[喱哩裡理]/g, '咖哩').replace(/什[绵綿]/g, '什錦').replace(/起[土士]/g, '起士').replace(/^袍紅/, '紅');

// Two characters that are a dish by themselves; 冬粉, 豬排 or 羊肉 is as often what goes in one.
const WHOLE = new Set('炒飯 燴飯 燉飯 炒麵 乾麵 湯麵 涼麵 拌麵 蛋餅 水餃 煎餃 蒸餃 鍋貼 餛飩 肉包 肉羹 雞排 肉粽 割包 刈包 鹹粥'.split(' '));
const PART = /^(?:冬粉|泡麵|豬排|[牛羊豬雞鴨鵝燒烤]肉)$/;
const PRICE = /^[·.\s]*(?:NT\s?\$?|\$|＄|S(?=\d{2,3}$))?\s?(\d{2,4})\s?(?:元|\$|圓|\/[份碗盤客個])?[.\s]*$/i;
const TAIL = /^(.*?\p{Script=Han}[)）]?)[\s.·…:：\-—_~]*(?:NT\s?\$?|\$|＄)?\s?(\d{2,3})\s?(?:元|\$)?$/u;
const fair = (p: number) => p >= 20 && p <= 1500 && (p % 5 === 0 || p % 10 === 9 || p % 10 === 8);

interface Box { x0: number; x1: number; y: number; h: number; k: number; t: string; sure: number; price?: number }
const boxOf = ([c, t, sure]: Word): Box => {
  const h = (Math.hypot(c[6] - c[0], c[7] - c[1]) + Math.hypot(c[4] - c[2], c[5] - c[3])) / 2;
  const x0 = (c[0] + c[6]) / 2, x1 = (c[2] + c[4]) / 2, y0 = (c[1] + c[7]) / 2, y1 = (c[3] + c[5]) / 2;
  const text = tidy(t), m = PRICE.exec(text);
  return { x0, x1, y: (y0 + y1) / 2, h, k: x1 - x0 > h * 1.5 ? (y1 - y0) / (x1 - x0) : NaN, t: text, sure, ...(m ? { price: +m[1] } : {}) };
};

export function pairs(words: Word[]): [string, number[]][] {
  const boxes = words.map(boxOf).filter(b => b.h > 6 && b.x1 > b.x0);
  const slants = boxes.map(b => b.k).filter(k => !Number.isNaN(k)).sort((a, b) => a - b);
  const slant = slants[slants.length >> 1] ?? 0;
  // Turned on its side or worse: lines can't be told apart.
  if (Math.abs(slant) > 0.6) return [];
  const out: [string, number[]][] = [];
  const mid = (b: Box) => (b.x0 + b.x1) / 2;
  for (const b of boxes) {
    if (b.price !== undefined || b.sure < 0.92 || b.h > (b.x1 - b.x0) * 1.5 || !/\p{Script=Han}{2}/u.test(b.t)) continue;
    const own = TAIL.exec(b.t);
    if (own) {
      if (b.sure >= 0.93 && !/[-+*/xX×]\s*\d+$/.test(b.t)) out.push([own[1], [+own[2]]]);
      continue;
    }
    const k = Number.isNaN(b.k) ? slant : (b.k + slant) / 2;
    const row = boxes
      .filter(o => o !== b && o.x0 > b.x1 - b.h * 0.6 && Math.abs(o.y - (b.y + k * (mid(o) - mid(b)))) < Math.min(o.h, b.h) * 0.5 && o.h > b.h * 0.4 && o.h < b.h * 2.2)
      .sort((p, q) => p.x0 - q.x0);
    const got: number[] = [];
    let from = b.x1, sure = true;
    for (const o of row) {
      if (o.price === undefined || got.length === 3) break;
      if (o.x0 - from > b.h * (got.length ? 6 : 16)) break;
      if (o.sure < 0.95) sure = false;
      got.push(o.price);
      from = o.x1;
    }
    if (got.length && sure) out.push([b.t, got]);
  }
  return out;
}

interface Spot { x: number; y: number; w: number; price: number; sure: number }
/** The prices on a board, a row read as one (80 80 90) cut into its own. */
const spots = (words: Word[]): Spot[] => words.flatMap(([c, t, sure]) => {
  const text = tidy(t), one = PRICE.exec(text);
  const many = one ? [one[1]] : /^(?:\$?\d{2,3}[\s.]+)+\$?\d{2,3}$/.test(text) ? text.match(/\d{2,3}/g)! : [];
  const l = [(c[0] + c[6]) / 2, (c[1] + c[7]) / 2], e = [(c[2] + c[4]) / 2, (c[3] + c[5]) / 2];
  return many.map((p, i) => { const f = (i + 0.5) / many.length; return { x: l[0] + (e[0] - l[0]) * f, y: l[1] + (e[1] - l[1]) * f, w: (e[0] - l[0]) / many.length, price: +p, sure }; });
});

/** A board written downwards: the price stands under its dish, on along the column's own lean. */
export function columns(words: Word[]): [string, number[]][] {
  const names = words.flatMap(([c, t, sure]) => {
    const top = [(c[0] + c[2]) / 2, (c[1] + c[3]) / 2], end = [(c[4] + c[6]) / 2, (c[5] + c[7]) / 2];
    const w = (Math.hypot(c[2] - c[0], c[3] - c[1]) + Math.hypot(c[4] - c[6], c[5] - c[7])) / 2, h = end[1] - top[1];
    return h > w * 1.5 && w > 6 && /\p{Script=Han}{2}/u.test(t) ? [{ t: tidy(t), sure, top, end, w, k: (end[0] - top[0]) / h }] : [];
  });
  if (names.length < 3) return [];
  const prices = spots(words), taken = new Map<Spot, number>(), out: [string, Spot[]][] = [];
  for (const n of names) {
    const got: Spot[] = [];
    let from = n.end[1];
    for (const p of prices.filter(p => p.y > n.end[1] - n.w * 0.3 && Math.abs(n.end[0] + n.k * (p.y - n.end[1]) - p.x) < n.w * 0.4).sort((a, b) => a.y - b.y)) {
      if (p.y - from > n.w * (got.length ? 1.6 : 3) || got.length === 3) break;
      got.push(p);
      from = p.y;
    }
    // Another dish between the two has the better claim.
    if (!got.length || names.some(o => o !== n && o.top[1] > n.end[1] - n.w * 0.5 && o.top[1] < got[0].y && Math.abs(o.top[0] - n.end[0]) < n.w * 0.7)) continue;
    for (const p of got) taken.set(p, (taken.get(p) ?? 0) + 1);
    if (n.sure >= 0.92 && got.every(p => p.sure >= 0.95)) out.push([n.t, got]);
  }
  return out.filter(([, got]) => got.every(p => taken.get(p) === 1)).map(([t, got]) => [t, got.map(p => p.price)]);
}

export function board(words: Word[], read = (w: Word[]) => [...pairs(w), ...columns(w)]): Priced[] {
  const by = new Map<string, Priced | null>();
  for (const [raw, prices] of read(words)) {
    // Sizes go up from left to right; anything else is not a row of sizes.
    if (!prices.every(fair) || prices.some((p, i) => i && (p <= prices[i - 1] || p > prices[0] * 3))) continue;
    const text = taiwanese(raw).replace(/^[^\p{L}\p{N}(（]+|[^\p{L}\p{N})）]+$/gu, '').replace(/^\d{1,2}(?=\p{Script=Han})/u, '');
    const r = readDish(text, '主餐', Math.max(prices[0], 45));
    // A stall's own dish (肉圓, 小籠包) is a side on nobody's menu but a big one's.
    const known = (r.kind === 'side' && !PART.test(r.name)) || WHOLE.has(r.name) ? STYLE_OF.get(r.name) : undefined;
    if ((r.kind !== 'main' && !known) || r.name.length < (known ? 2 : 3) || !/^[\p{Script=Han}\p{L}()（）/&+ ]+$/u.test(r.name) || /^(?:套餐|加|選|任選|每|限|共|第)/.test(r.name)) continue;
    const was = by.get(r.name);
    // The same words twice at two prices: neither can be trusted.
    if (was !== undefined && (was === null || was.p !== prices[0])) { by.set(r.name, null); continue; }
    by.set(r.name, { n: r.name, p: prices[0], s: known ?? r.style!, ...(prices.length > 1 ? { f: 1 as const } : {}) });
  }
  return [...by.values()].filter(x => x !== null);
}
