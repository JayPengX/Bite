import { RADII, type Want } from '../core/round.ts';
import { GROUPS, type Group } from '../core/types.ts';
import * as data from '../data.ts';
import type { Book } from '../store.ts';
import { dish } from './dishes.ts';
import { h, icon } from './dom.ts';

/** The tops of the ranges Google's visitors pick from. */
const BUDGETS = [200, 400, 600, 1000];
export const radius = (r: number) => (r < 1000 ? `${r} 公尺` : `${r / 1000} 公里`);
export const wantWords = (w: Want) => `${radius(w.radius)}${w.budget ? `・$${w.budget} 內` : ''}`;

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

export function filterSheet(want: Want, done: (w: Want) => void) {
  const w = { ...want };
  const one = <T>(name: string, legend: string, options: [T, string][], get: () => T, set: (v: T) => void, note?: string) =>
    h('fieldset', null, h('legend', null, legend), h('div.chips', null, options.map(([v, label], i) =>
      h('label', null, h('input', { type: 'radio', name, checked: get() === v, id: `${name}${i}`, onchange: () => set(v) }), h('span', null, label)))), note && h('p.small', null, note));
  const d = sheet('距離和預算',
    one('radius', '直線距離', RADII.map(r => [r, radius(r)] as [number, string]), () => w.radius, v => (w.radius = v), '開著的店太少時，會自動找遠一點。'),
    one<number | null>('budget', '每人最多', [[null, '不限'], ...BUDGETS.map(b => [b, `$${b}`] as [number, string])], () => w.budget, v => (w.budget = v), '照去過的人說的花費挑。沒人說過的店不會出現。'),
    h('div.foot', null, h('button.main', { type: 'button', onclick: () => d.close() }, '好')));
  // However it closes, what was chosen counts.
  d.addEventListener('close', () => (w.budget !== want.budget || w.radius !== want.radius) && done(w));
}

/** The phone goes round the table: each crosses out kinds, unseen by the next. */
export function togetherSheet(kinds: [Group, number][], left: (no: Set<Group>) => number, done: (no: Set<Group>) => void) {
  const no = new Set<Group>();
  let who = 1, d: HTMLDialogElement;
  const body = h('div');
  const turn = () => {
    const mine = new Set<Group>();
    const all = () => new Set([...no, ...mine]);
    const next = h('button.quiet', { type: 'button', onclick: () => { for (const g of mine) no.add(g); who++; turn(); } }, '傳給下一位');
    const end = h('button.main', { type: 'button', onclick: () => { for (const g of mine) no.add(g); d.close(); done(no); } }, '選好了，挑一家');
    const note = h('p.small', { 'aria-live': 'polite' });
    const paint = () => {
      const n = left(all());
      note.textContent = n ? `還有 ${n.toLocaleString('en-US')} 家可以挑` : '這樣就沒有店了，留一種吧';
      for (const b of [next, end]) (b as HTMLButtonElement).disabled = !n;
    };
    body.replaceChildren(
      h('p', null, h('b', null, `第 ${who} 位`), '：點掉你今天不想吃的。'),
      h('div.chips.cross', { role: 'group', 'aria-label': '不想吃的' }, kinds.filter(([g]) => !no.has(g)).map(([g]) =>
        h('label', null, h('input', { type: 'checkbox', onchange: (e: Event) => { (e.target as HTMLInputElement).checked ? mine.add(g) : mine.delete(g); paint(); } }), h('span', null, dish(g), h('em', null, GROUPS[g]))))),
      note, h('div.foot.two', null, next, end));
    paint();
  };
  turn();
  d = sheet('大家一起選', body);
}

const day = (s: string) => `${+s.slice(5, 7)}/${+s.slice(8, 10)}`;
export function bookSheet(b: Book, change: () => void) {
  const row = (name: string, note: string, undo: string, act: () => void): HTMLElement => {
    const li = h('li', null, h('div', null, h('b', null, name), h('span', null, note)), h('button.soft', { type: 'button', 'aria-label': `${undo} ${name}`, onclick: () => { act(); change(); li.remove(); } }, undo));
    return li;
  };
  const off = Object.entries(b.off);
  const d = sheet('我的紀錄',
    h('p.small', null, '只存在這支手機。吃過的店兩週內不會再出現，沒開的店一個月內不會。'),
    b.ate.length > 0 && [h('h3', null, '吃過的'), h('ul.rows', null, b.ate.map(a => row(a.n, `${GROUPS[a.g]}・${day(a.on)}`, '刪掉', () => { b.ate = b.ate.filter(x => x !== a); })))],
    off.length > 0 && [h('h3', null, '不會出現的'), h('ul.rows', null, off.map(([id, o]) => row(o.n, o.why === 'never' ? '不再推薦' : `${day(o.on)} 沒開`, '恢復', () => { delete b.off[id]; })))],
    h('button.quiet', { type: 'button', onclick: () => { b.ate = []; b.off = {}; b.taste = {}; delete b.going; change(); d.close(); } }, '全部清掉，連口味一起'));
}

const link = (href: string, text: string) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
export async function aboutSheet() {
  const facts = h('p', null, '正在讀取…');
  sheet('關於 Bite',
    facts,
    h('h3', null, '店家資料從哪裡來'),
    h('p', null, '店名、營業時間、評論常提到的菜、評分和每人花費，都來自 Google 地圖，每週更新。沒有營業時間、評論太少或已歇業的店不會出現。評論內容和留言的人都不會存。'),
    h('p', null, '是哪一種店，是看店名和評論判斷的，偶爾會錯。Bite 沒有菜單，出發前可以按「看菜單」，在 Google 地圖確認。'),
    h('h3', null, '怎麼挑的'),
    h('p', null, '只挑現在開著、還來得及吃的店。早上多挑早餐，晚上多挑正餐；越近、越常被你選的種類越容易出現，昨天和今天吃過的種類會少一點，而且每次換都盡量不一樣。'),
    h('h3', null, '你的位置'),
    h('p', null, '確切位置只留在手機裡，不會存起來，也不會傳出去。Bite 只會下載你附近約 5 公里見方的店家資料。打開地圖後，就由那個網站處理。按「看照片」時，Bite 會問 Google 要那家店的照片，只說是哪家店，不說你在哪裡。'),
    h('h3', null, '你是店家？'),
    h('p', null, '資料不對，或不想出現在 Bite，請到 ', link('https://github.com/JayPengX/Bite/issues/new', 'Bite 的 GitHub'), ' 告訴我們店名和分店，會更正或移除。'),
    h('p.small', null, '車站和行政區來自 ', link('https://overturemaps.org/', 'Overture Maps Foundation'), '，含 ', link('https://www.openstreetmap.org/copyright', '© OpenStreetMap 貢獻者'), '（ODbL）。'));
  try {
    const ix = await data.index();
    facts.textContent = `不知道吃什麼的時候，幫你挑一家現在開著的店。目前有 ${ix.shops.toLocaleString('en-US')} 家，${day(ix.built)} 更新。`;
  } catch {
    facts.textContent = '現在連不上網路，讀不到最新的數字。';
  }
}
