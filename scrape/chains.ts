// node scrape/chains.ts: the big chains' nationwide prices → data/chains.json
//
// A chain's own site first. Where that shows no prices or refuses, 好食物, a
// menu site that dates every price it checked on the chain's own pages; those
// are labeled as third-party. These are announced prices, never a branch's.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { readDish, type Kind, type Read, type Style } from './dish.ts';
import { httpFor } from './http.ts';

export interface ChainLine { area: string; name: string; price: number; from?: true; at: string; url?: string }
export interface Chain {
  id: string;
  name: string;
  /** The branch's name on the map, spaces and marks taken out. */
  match: string;
  kind: 'official' | 'listing';
  via: string;
  url: string;
  menu: ChainLine[];
}

// What a chain's own sections are, where the dish's name alone doesn't say:
// 雪花牛肉 at a hot-pot chain is a set with its pot, a 湯底 is only the broth.
type As = [RegExp, Kind, Style?];
const AS: Record<string, As[]> = {
  kfc: [[/雙人|桶|雙堡/, 'share'], [/套餐/, 'main', 'set'], [/炸雞/, 'side']],
  tkk: [[/雙人|家庭/, 'share'], [/套餐|呱呱包/, 'main', 'set']],
  dandan: [[/套餐/, 'main', 'set']],
  napoli: [[/./, 'share']],
  dominos: [[/./, 'share']],
  pizzahut: [[/個人比薩|燉飯|千層麵/, 'main', 'western'], [/./, 'share']],
  thaitown: [[/飯麵/, 'main', 'rice'], [/./, 'share']],
  '12hotpot': [[/湯底|副餐|外帶生鮮/, 'extra'], [/鍋物/, 'main', 'hotpot']],
  giguo: [[/湯底|加點|單點|副餐/, 'extra'], [/主餐/, 'main', 'hotpot']],
  chikan: [[/湯底|加點|單點/, 'extra'], [/套餐/, 'main', 'hotpot']],
  wangsteak: [[/雙人/, 'share'], [/個人套餐主餐/, 'main', 'western'], [/./, 'other']],
  tasty: [[/兒童/, 'other'], [/套餐主餐/, 'main', 'western']],
  tokiya: [[/兒童/, 'other'], [/套餐主餐/, 'main', 'western']],
  chamonix: [[/套餐主餐|套餐海鮮/, 'main', 'western'], [/./, 'other']],
  macmorning: [[/飲/, 'drink'], [/漢堡|滿分堡/, 'main', 'burger'], [/蛋餅|吐司/, 'main', 'breakfast']]
};
export const chainDish = (id: string, l: ChainLine): Read => {
  const d = readDish(l.name, l.area, l.price);
  d.name = d.name.replace(/\s*\((?:單人套餐主餐|海鮮套餐|牛肉套餐|豬肉套餐|雞肉套餐|羊肉套餐)\)/, ' 套餐');
  const as = AS[id]?.find(([re]) => re.test(`${l.area} ${l.name}`));
  return !as || l.price < 45 ? d : { name: d.name, kind: as[1], ...(as[2] ? { style: as[2] } : {}) };
};

const text = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
const bare = (html: string) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<!--[\s\S]*?-->/g, '');

export const readMercuries = (html: string, at: string): ChainLine[] =>
  [...bare(html).matchAll(/<h3>([^<]+)<sub class="prize">[^<\d]*(\d+)\s*元/g)].map(m => ({ area: '主餐', name: text(m[1]), price: +m[2], at }));

export const readLouisa = (html: string, at: string): ChainLine[] =>
  [...bare(html).matchAll(/<p class="mb0"[^>]*>([\s\S]*?)<\/p>\s*<div>\s*\$\s*(\d+)\s*<\/div>/g)].map(m => ({
    area: '輕食',
    // The Chinese name is the first line; a 新品 mark and the English one follow.
    name: text(m[1].split(/<span|<br/)[0]),
    price: +m[2],
    at
  }));

export const readSushiro = (html: string, at: string): ChainLine[] => {
  const out: ChainLine[] = [];
  let area = '';
  for (const m of bare(html).matchAll(/inner-content-title">([^<]+)|sushi-name">([^<]+)<\/p>\s*<p class="sushi-price">\s*([\d,]+)元/g))
    if (m[1]) area = text(m[1]);
    else out.push({ area, name: text(m[2]), price: +m[3].replace(',', ''), at });
  return out;
};

export const readBurgerKing = (html: string, at: string): ChainLine[] => {
  const out: ChainLine[] = [];
  let name = '';
  const re = /<div class="[^"]*text-center text-lg[^"]*">\s*([^<]+?)\s*<\/div>|<div[^>]*>\s*(單點|套餐)\s*<\/div>\s*<div>\s*\$(\d+)/g;
  for (const m of bare(html).matchAll(re))
    if (m[1]) name = text(m[1]);
    else if (name) out.push({ area: m[2] === '套餐' ? '套餐' : '漢堡', name: m[2] === '套餐' ? `${name}套餐` : name, price: +m[3], at });
  return out;
};

export const readListing = (html: string): ChainLine[] => {
  const t = bare(html);
  const page = t.match(/最後更新：(\d{4}-\d\d-\d\d)/)?.[1] ?? '';
  const out: ChainLine[] = [];
  for (const group of t.split('<div class="menu-group">').slice(1)) {
    const area = text(group.match(/<h3>([\s\S]*?)<\/h3>/)?.[1] ?? '');
    for (const row of group.matchAll(/<tr>\s*<td><a href="([^"]+)">([\s\S]*?)<\/a>[\s\S]*?<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<td class="num">([\s\S]*?)<\/td>/g)) {
      const price = row[4].match(/NT\$\s*([\d,]+)/);
      if (!price) continue;
      const spec = text(row[3]);
      const size = spec.match(/個人比薩\d+吋|[大中小](?=披薩|份|$)|\d+(?:吋|入|塊|隻|顆|片|條|oz)/)?.[0] ?? '';
      const dish = text(row[2]);
      out.push({
        area: /套餐/.test(spec) && !/套餐/.test(area) ? `${area} 套餐` : area,
        name: size && !dish.includes(size) ? `${dish}(${size})` : dish,
        price: +price[1].replace(',', ''),
        ...(/起/.test(spec) || /NT\$[^<]*起/.test(row[4]) ? { from: true as const } : {}),
        at: row[4].match(/(\d{4}-\d\d-\d\d)\s*查證/)?.[1] ?? page,
        url: `https://food.codecity.com.tw${row[1]}`
      });
    }
  }
  return out;
};

const OWN: { id: string; name: string; match: string; pages: string[]; read: (html: string, at: string) => ChainLine[] }[] = [
  { id: 'mercuries', name: '三商巧福', match: '三商巧福', pages: ['https://www.3375.com.tw/Menu/FoodMenu'], read: readMercuries },
  { id: 'louisa', name: '路易莎咖啡', match: '路易莎|路易.莎|louisacoffee', pages: ['https://www.louisacoffee.co/products_list/13', 'https://www.louisacoffee.co/products_list/17', 'https://www.louisacoffee.co/products_list/14'], read: readLouisa },
  { id: 'sushiro', name: '壽司郎', match: '壽司郎|sushiro', pages: ['https://www.sushiro.com.tw/Menu'], read: readSushiro },
  { id: 'burgerking', name: '漢堡王', match: '漢堡王|burgerking', pages: [1, 2, 3, 4, 5].map(n => `https://www.burgerking.com.tw/category/${n}`), read: readBurgerKing }
];
const LISTED: [string, string, string][] = [
  ['bafang', '八方雲集', '八方雲集'], ['kfc', '肯德基', '肯德基|^kfc'], ['mos-burger', '摩斯漢堡', '摩斯漢堡|^摩斯|mosburger'],
  ['mcdonalds', '麥當勞', '^麥當勞|mcdonald'], ['dandan', '丹丹漢堡', '^丹丹漢堡'], ['napoli', '拿坡里披薩', '拿坡里'],
  ['tkk', '頂呱呱', '頂呱呱|^tkk'], ['dominos', '達美樂', '達美樂|domino'], ['pizzahut', '必勝客', '必勝客|pizzahut'],
  ['pintien', '品田牧場', '品田牧場'], ['juntofu', '涓豆腐', '涓豆腐'], ['thaitown', '瓦城泰國料理', '^瓦城'],
  ['wangsteak', '王品牛排', '^王品牛排'], ['tasty', '西堤牛排', '^西堤'], ['tokiya', '陶板屋', '^陶板屋'],
  ['12hotpot', '石二鍋', '^石二鍋'], ['giguo', '聚北海道鍋物', '^聚北海道|^聚日式鍋物'], ['macmorning', '麥味登', '麥味登'],
  ['chikan', '築間幸福鍋物', '^築間幸福'], ['chamonix', '夏慕尼', '^夏慕尼']
];

async function main() {
  const today = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
  const run = async (c: (typeof OWN)[number]): Promise<Chain | null> => {
    const h = httpFor({ hosts: [new URL(c.pages[0]).hostname], gapMs: 1_000 });
    const menu: ChainLine[] = [];
    for (const p of c.pages) menu.push(...c.read((await h.ask(p)).body, today).map(l => ({ ...l, url: p })));
    console.log(c.name, menu.length, h.stopped ?? '');
    return menu.length < 5 ? null : { id: c.id, name: c.name, match: c.match, kind: 'official', via: `${c.name}官網`, url: c.pages[0], menu };
  };
  const listed = async () => {
    const h = httpFor({ hosts: ['food.codecity.com.tw'], gapMs: 1_000 });
    const out: (Chain | null)[] = [];
    for (const [id, name, match] of LISTED) {
      const url = `https://food.codecity.com.tw/b/${id}`;
      const menu = readListing((await h.ask(url)).body);
      console.log(name, menu.length, h.stopped ?? '');
      out.push(menu.length < 4 ? null : { id, name, match, kind: 'listing', via: '好食物（第三方）', url, menu });
    }
    return out;
  };
  const all = (await Promise.all([...OWN.map(run), listed()])).flat().filter(Boolean);
  
  // A chain missing this time keeps the copy it had; its prices keep their dates.
  const had: Chain[] = existsSync('data/chains.json') ? JSON.parse(readFileSync('data/chains.json', 'utf8')) : [];
  const got = new Set(all.map(c => c!.id));
  mkdirSync('data', { recursive: true });
  writeFileSync('data/chains.json', JSON.stringify([...all, ...had.filter(c => !got.has(c.id))], null, 1));
  console.log(all.length, 'chains');
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
