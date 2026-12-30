import type { Mode, Want } from '../core/filter.ts';
import type { TagName } from '../core/tags.ts';
import * as data from '../data.ts';
import type { Meal } from '../store.ts';
import { h, icon } from './dom.ts';

export const RADII = [500, 1000, 2000, 4000];
export const BUDGETS = [80, 120, 160, 200, 300, 500];
const MODES: [Mode, string][] = [['any', '都可以'], ['in', '內用'], ['out', '外帶'], ['del', '外送']];
export const AVOID: [TagName, string][] = [
  ['beef', '牛肉'], ['pork', '豬肉'], ['chicken', '雞肉'], ['lamb', '羊肉'], ['duck', '鴨鵝'], ['seafood', '海鮮'], ['spicy', '辣的'], ['fried', '炸的'], ['offal', '內臟'], ['raw', '生食']
];
const radius = (r: number) => (r < 1000 ? `${r} 公尺` : `${r / 1000} 公里`);

export function wantWords(w: Want): string {
  return [radius(w.radius), w.budget ? `$${w.budget} 內` : '不限價', w.priced ? '有標價' : '', w.mode === 'any' ? '' : MODES.find(m => m[0] === w.mode)![1], w.avoid.length ? `避開 ${w.avoid.length} 樣` : ''].filter(Boolean).join('・');
}

function sheet(title: string, ...body: Parameters<typeof h>[2][]): HTMLDialogElement {
  const d = h('dialog.sheet', { 'aria-label': title },
    h('div.head', null, h('h2', null, title), h('button.x', { type: 'button', 'aria-label': '關閉', onclick: () => d.close() }, icon('close'))),
    h('div.body', null, ...body)) as HTMLDialogElement;
  // The dark around it closes it too.
  d.addEventListener('click', e => e.target === d && d.close());
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}

export function filterSheet(want: Want, count: (w: Want) => number | null, done: (w: Want) => void) {
  const w: Want = { ...want, avoid: [...want.avoid] };
  const go = h('button.main', { type: 'button', onclick: () => d.close() });
  const paint = () => {
    const n = count(w);
    go.textContent = n === null ? '找找看' : n ? `看這 ${n.toLocaleString('en-US')} 道` : '沒有符合的，還是看看';
  };
  const one = <T>(name: string, legend: string, options: [T, string][], get: () => T, set: (v: T) => void) =>
    h('fieldset', null, h('legend', null, legend), h('div.chips', null, options.map(([v, label], i) =>
      h('label', null, h('input', { type: 'radio', name, checked: get() === v, id: `${name}${i}`, onchange: () => { set(v); paint(); } }), h('span', null, label)))));
  const d = sheet('想怎麼吃',
    one<number | null>('budget', '一份最多', [[null, '不限'], ...BUDGETS.map(b => [b, `$${b}`] as [number, string])], () => w.budget, v => (w.budget = v)),
    one('radius', '直線距離', RADII.map(r => [r, radius(r)] as [number, string]), () => w.radius, v => (w.radius = v)),
    one('mode', '怎麼吃', MODES, () => w.mode, v => (w.mode = v)),
    h('fieldset', null, h('legend', null, '不想吃'), h('div.chips', null, AVOID.map(([id, label]) =>
      h('label', null, h('input', { type: 'checkbox', checked: w.avoid.includes(id), onchange: (e: Event) => {
        w.avoid = (e.target as HTMLInputElement).checked ? [...w.avoid, id] : w.avoid.filter(a => a !== id);
        paint();
      } }), h('span', null, label)))), h('p.small', null, '只看菜名判斷，不代表沒有過敏原。有過敏請直接問店家。')),
    h('label.switch', null, h('input', { type: 'checkbox', checked: w.priced, onchange: (e: Event) => { w.priced = (e.target as HTMLInputElement).checked; paint(); } }), h('span', null, '只看有真實價格的菜')),
    h('label.switch', null, h('input', { type: 'checkbox', checked: w.closed, onchange: (e: Event) => { w.closed = (e.target as HTMLInputElement).checked; paint(); } }), h('span', null, '也看現在休息的店')),
    h('div.foot', null, go)
  );
  // However it closes, what was chosen counts.
  d.addEventListener('close', () => JSON.stringify(w) !== JSON.stringify(want) && done(w));
  paint();
}

export function mealsSheet(meals: Meal[], clear: () => void) {
  const d = sheet('吃過的',
    h('p.small', null, '只存在這支手機。最近一週吃過的會少出現。'),
    h('ul.meals', null, meals.map(m => h('li', null, h('b', null, m.dish), h('span', null, `${m.shop}・${m.price ? `$${m.price}・` : ''}${+m.on.slice(5, 7)}/${+m.on.slice(8, 10)}`)))),
    h('button.quiet', { type: 'button', onclick: () => { d.close(); clear(); } }, '全部清掉'));
}

const link = (href: string, text: string) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);

export async function aboutSheet() {
  const facts = h('p', null, '正在讀取…');
  const list = h('ul.sources');
  sheet('關於資料',
    facts,
    h('h3', null, '價格從哪裡來'),
    h('p', null, '有線上點餐的店，Bite 讀店家自己的點餐頁，記下菜名、價格、店名、地址、營業時間和日期。每一道都標出來源和讀到的日期。'),
    h('p', null, '沒有線上菜單的店，看 Google 地圖：評論常提到的菜、招牌上的菜，或店家的類型。少數有顧客拍到或寫到的價格，會註明年月。其他寫「估計」的，是用附近同類餐點的真實價格算的範圍，拿已知的價格測試，大約每四次有三次落在範圍內。設了預算時，也會用估計的上限來挑。評論內容和留言的人都不會存。'),
    h('p', null, '連鎖店用官網公告的全國價格；官網沒有列價的，用第三方整理的官方價，並標明查證日。超過 90 天的價格會提醒你，也不會用來符合預算。'),
    h('p', null, '「外送平台」的價格是店家自己在點餐頁列的，不含外送費和服務費。沒有列的就不顯示。'),
    list,
    h('h3', null, '你的位置'),
    h('p', null, '確切位置只留在手機裡，不會存起來，也不會傳出去。Bite 只會下載你附近約 5 公里見方的菜單檔。打開地圖或點餐頁後，就由那個網站處理。'),
    h('h3', null, '你是店家？'),
    h('p', null, '價格不對，或不想出現在 Bite，請到 ', link('https://github.com/JayPengX/Bite/issues/new', 'Bite 的 GitHub'), ' 告訴我們店名和分店，會更正或移除。'),
    h('h3', null, '地圖資料'),
    h('p', null, '餐廳、門牌和行政區來自 ', link('https://overturemaps.org/', 'Overture Maps Foundation'), '（CDLA Permissive 2.0 等授權），車站和行政區含 ', link('https://www.openstreetmap.org/copyright', '© OpenStreetMap 貢獻者'), '（ODbL）。')
  );
  try {
    const [ix, chains] = await Promise.all([data.index(), data.chains()]);
    facts.textContent = `${ix.built} 整理：${ix.shops.toLocaleString('en-US')} 家餐廳，其中 ${ix.priced.toLocaleString('en-US')} 家有菜單和價格。`;
    list.replaceChildren(
      ...ix.sources.map(s => h('li', null, link(s.site, s.name), h('span', null, `${s.shops.toLocaleString('en-US')} 家`))),
      ...chains.map(c => h('li', null, link(c.url, c.name), h('span', null, c.kind === 'official' ? '官網' : '好食物（第三方）'))));
  } catch {
    facts.textContent = '現在連不上網路，讀不到最新的數字。';
  }
}
