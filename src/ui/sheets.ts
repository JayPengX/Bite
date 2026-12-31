import { RADII, type Want } from '../core/round.ts';
import { GROUPS, type Group } from '../core/types.ts';
import * as data from '../data.ts';
import type { Book } from '../store.ts';
import { dish } from './dishes.ts';
import { h, icon } from './dom.ts';

/** The tops of the ranges Google's visitors pick from. */
const BUDGETS = [200, 400, 600, 1000];
export const radius = (r: number) => (r < 1000 ? `${r} 公尺` : `${r / 1000} 公里`);
export const wantWords = (w: Want) => `${radius(w.radius)}${w.budget ? `・$${w.budget}` : ''}`;

function sheet(title: string, ...body: Parameters<typeof h>[2][]): HTMLDialogElement {
  const d = h('dialog.sheet', { 'aria-label': title },
    h('div.head', null, h('h2', { tabIndex: -1, autofocus: true }, title), h('button.x', { type: 'button', 'aria-label': '關閉', onclick: () => d.close() }, icon('close'))),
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
    h('button.quiet', { type: 'button', onclick: () => { b.ate = []; b.off = {}; b.taste = {}; b.been = []; delete b.going; change(); d.close(); } }, '全部清掉，連口味和找過的地方'));
}

const link = (href: string, text: string) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
const MAIL = 'hello@jaypengx.com';
export async function aboutSheet() {
  const count = h('b', null, '—'), fresh = h('b', null, '—');
  const fact = (name: Parameters<typeof icon>[0], title: string, words: string) => h('li', null, icon(name), h('div', null, h('b', null, title), h('span', null, words)));
  const write = `mailto:${MAIL}?subject=${encodeURIComponent('Bite 店家資料')}&body=${encodeURIComponent('店名和分店：\n要更正或移除：\n')}`;
  sheet('關於 Bite',
    h('p.lead', null, '不知道吃什麼，就幫你挑一家。'),
    h('div.count', null, h('p', null, count, h('span', null, '家店，全台灣')), h('p', null, fresh, h('span', null, '每週更新'))),
    h('ul.about', null,
      fact('again', '怎麼挑', '現在開著、離你近、合這個時間。你常選的多一點，剛吃過的少一點。'),
      fact('map', '資料來源', 'Google 地圖。店的種類是從店名和評論看的，偶爾會錯。'),
      fact('out', '叫外送', '有上外送的店才有圖示，按了直接到那家店。有放大鏡的是同名的店不只一家，幫你搜尋。'),
      fact('here', '你的位置', '只留在手機裡。Google 只知道你打字找的地方，和要拿哪家店的照片，不知道你在哪。')),
    h('div.owner', null,
      h('h3', null, '你是店家？'),
      h('p', null, '資料不對，或不想出現在這裡，寫信告訴我們店名和分店。'),
      h('a.quiet', { href: write }, icon('mail'), h('span', { translate: false }, MAIL))),
    h('p.small', null, '車站和行政區：', link('https://overturemaps.org/', 'Overture Maps Foundation'), '、', link('https://www.openstreetmap.org/copyright', '© OpenStreetMap 貢獻者'), '（ODbL）'));
  try {
    const ix = await data.index();
    count.textContent = ix.shops.toLocaleString('en-US');
    fresh.textContent = day(ix.built);
  } catch { /* offline: the rest still reads */ }
}
