import './ui/style.css';
import { compare } from './core/compare.ts';
import { fits, gather, loosen, type Offer, type Pool, type Want } from './core/filter.ts';
import { far, inTaiwan, type LatLng } from './core/geo.ts';
import { taiwan } from './core/hours.ts';
import { fresh, pick, show, type Seen } from './core/pick.ts';
import { search } from './core/search.ts';
import type { Spot } from './core/types.ts';
import * as data from './data.ts';
import { lately, load, save, type Saved } from './store.ts';
import { h, icon } from './ui/dom.ts';
import { aboutSheet, filterSheet, mealsSheet, RADII, BUDGETS, wantWords } from './ui/sheets.ts';

const app = document.getElementById('app')!;
const saved: Saved = load();

interface Here { name: string; at: LatLng; note?: string }
type Trouble = 'denied' | 'nowhere' | 'abroad' | 'offline';

let here: Here | null = null;
let pool: Pool | null = null;
let seen: Seen = fresh();
let now: Offer | null = null;
let chosen = false;
let ready = 0; // How far round the place is loaded, in metres.
let visit = 0; // A slower answer for a place already left is dropped.

const live = h('div.hush', { 'aria-live': 'polite' });
document.body.append(live);

function screen(name: string, ...kids: Parameters<typeof h>[2][]) {
  app.replaceChildren(h(`main.${name}`, null, ...kids));
  window.scrollTo(0, 0);
}

// Start ─────────────────────────────────────────────────────────────────────

const TROUBLE: Record<Trouble, [string, string]> = {
  denied: ['沒有拿到位置', '你可以在瀏覽器設定裡打開定位，或直接在下面找一個地方。'],
  nowhere: ['定位沒有成功', '訊號可能不好。再試一次，或在下面找一個地方。'],
  abroad: ['你好像不在台灣', 'Bite 目前只有台灣的菜單。想先看看，可以在下面找一個地方。'],
  offline: ['現在連不上網路', '菜單要連線才讀得到。有網路後再試一次。']
};

function start(trouble?: Trouble) {
  visit++;
  now = null;
  const results = h('ul.found', { role: 'listbox', id: 'found', 'aria-label': '找到的地方' });
  const box = h('input', {
    type: 'search', id: 'where', placeholder: '車站、地區、夜市', autocomplete: 'off', enterKeyHint: 'search',
    role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'found', 'aria-label': '找一個地方',
    oninput: () => void look(),
    onfocus: () => void data.spots().catch(() => {}),
    onkeydown: (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (e.key === 'Enter' || e.key === 'ArrowDown') {
        const first = results.querySelector('button');
        if (first) { e.preventDefault(); e.key === 'Enter' ? first.click() : first.focus(); }
      }
    }
  }) as HTMLInputElement;

  async function look() {
    const typed = box.value;
    let list: Spot[] = [];
    try {
      list = search(await data.spots(), typed);
    } catch {
      results.replaceChildren(h('li.none', null, '現在連不上網路，找不了地方。'));
      return;
    }
    if (typed !== box.value) return;
    box.setAttribute('aria-expanded', String(!!list.length));
    results.replaceChildren(
      ...list.map(s => h('li', null, h('button', { type: 'button', onclick: () => void go({ name: s.n, at: s.at }) }, h('b', null, s.n), h('span', null, s.a)))),
      ...(typed.trim() && !list.length ? [h('li.none', null, '找不到。試試附近的車站或行政區。')] : [])
    );
  }

  const spot = h('button.main', { type: 'button', onclick: () => void locate(spot as HTMLButtonElement) }, icon('here'), h('span', null, '用我的位置'));
  screen(
    'start',
    h('header', null, h('p.brand', null, 'Bite')),
    h('div.ask', null,
      h('h1', null, '今天吃什麼？'),
      h('p.lead', null, '從你附近真實的店，挑一道給你。'),
      trouble && h('div.notice', { role: 'alert' }, h('b', null, TROUBLE[trouble][0]), h('p', null, TROUBLE[trouble][1])),
      spot,
      h('div.or', null, h('label', { htmlFor: 'where' }, '或找一個地方'), h('div.box', null, icon('find'), box), results),
    ),
    h('footer', null,
      h('p', null, '你的確切位置只留在這支手機裡。'),
      h('nav', null,
        h('button.link', { type: 'button', onclick: () => void aboutSheet() }, '關於資料'),
        saved.meals.length > 0 && h('button.link', { type: 'button', onclick: () => meals() }, '吃過的')
      )
    )
  );
  if (trouble) live.textContent = TROUBLE[trouble][0];
}

function meals() {
  mealsSheet(saved.meals, () => {
    saved.meals = [];
    save(saved);
    seen.eaten = undefined;
    if (!here) start();
  });
}

function locate(button: HTMLButtonElement) {
  if (!navigator.geolocation) return start('nowhere');
  button.disabled = true;
  button.querySelector('span')!.textContent = '正在找你的位置…';
  const mine = visit;
  navigator.geolocation.getCurrentPosition(
    p => {
      if (mine !== visit) return;
      const at: LatLng = [p.coords.latitude, p.coords.longitude];
      if (!inTaiwan(at)) return start('abroad');
      void go({ name: '你的位置', at, note: p.coords.accuracy > 1500 ? `定位只準到約 ${far(p.coords.accuracy)}，距離可能有出入。` : undefined });
    },
    e => mine === visit && start(e.code === e.PERMISSION_DENIED ? 'denied' : 'nowhere'),
    { enableHighAccuracy: false, timeout: 12_000, maximumAge: 60_000 }
  );
}

// A place ───────────────────────────────────────────────────────────────────

async function go(to: Here) {
  const mine = ++visit;
  // The phone's back button leads to the start; the address never holds a place.
  if (!here && !history.state?.meal) history.pushState({ meal: true }, '');
  here = to;
  pool = null;
  ready = 0;
  waiting();
  try {
    await reach(Math.max(saved.want.radius, 2000));
  } catch {
    if (mine === visit) { here = null; start('offline'); }
    return;
  }
  if (mine !== visit) return;
  again();
  next();
}

function leave() {
  here = null;
  start();
}

async function reach(radius: number) {
  if (!here || ready >= radius) return;
  const at = here.at;
  const [ix, menus, shops] = await Promise.all([data.index(), data.chains(), data.shopsAround(at, radius)]);
  if (here?.at !== at) return;
  pool = gather(shops, new Map(menus.map(c => [c.id, c])), new Map(ix.sources.map(s => [s.id, s.site])), at, radius);
  ready = radius;
}

/** A new round: nothing shown yet. */
function again() {
  seen = fresh(lately(saved.meals, taiwan().date));
}

function next() {
  if (!pool) return;
  chosen = false;
  // Closing times move on while the page stays open.
  pool.clock = taiwan();
  const list = pool.offers.filter(o => fits(o, saved.want));
  let o = pick(list, seen, pool.clock, saved.want.radius);
  let round = false;
  if (!o && list.length) {
    again();
    if (now && list.length > 1) seen.keys.add(now.key);
    o = pick(list, seen, pool.clock, saved.want.radius);
    round = true;
  }
  if (!o) return void nothing();
  show(o, seen);
  now = o;
  result(o, list.length, round);
  live.textContent = `${o.dish.n}，${o.dish.p ? `${o.dish.p} 元` : o.dish.g ? `估計 ${o.dish.g[0]} 到 ${o.dish.g[1]} 元` : '沒有標價'}，${o.shop.n}`;
}

function waiting() {
  screen('meal', top(), h('div.slip.wait', { 'aria-busy': 'true' }, h('p.kind', null, '正在翻附近的菜單…'), h('div.bone.a'), h('div.bone.b'), h('div.bone.c')));
}

function top() {
  return h('header.top', null,
    h('button.place', { type: 'button', onclick: () => history.state?.meal ? history.back() : leave(), 'aria-label': `換地方，現在是${here?.name}` }, icon('back'), h('span', null, here?.name ?? '')),
    h('button.tune', { type: 'button', onclick: () => tune() }, icon('tune'), h('span', null, wantWords(saved.want)))
  );
}

async function change(want: Want) {
  const mine = visit;
  saved.want = want;
  save(saved);
  if (!here) return;
  if (want.radius > ready) {
    waiting();
    try {
      await reach(want.radius);
    } catch {
      if (mine === visit) { here = null; start('offline'); }
      return;
    }
    if (mine !== visit) return;
  }
  again();
  next();
}

function tune() {
  filterSheet(saved.want, w => (w.radius <= ready && pool ? pool.offers.filter(o => fits(o, w)).length : null), w => void change(w));
}

// The dish ──────────────────────────────────────────────────────────────────

const STYLE: Record<string, string> = {
  rice: '飯', noodle: '麵', soup: '湯餃羹', hotpot: '鍋物', burger: '漢堡三明治', breakfast: '早餐', western: '西式', japanese: '日式', fried: '炸物', light: '輕食', set: '套餐', snack: '小吃'
};
const day = (s: string) => `${+s.slice(5, 7)}/${+s.slice(8, 10)}`;
const spend = ([lo, hi]: [number, number]) => (lo <= 1 ? `$${hi.toLocaleString('en-US')} 以內` : `$${lo.toLocaleString('en-US')}–${hi.toLocaleString('en-US')}`);
/** Why Bite thinks a place with no menu serves this. */
const saidBy = (o: Offer) => {
  const v = o.dish.v ?? -1;
  const seen = `${o.on.slice(0, 4)}/${+o.on.slice(5, 7)}`;
  if (v === -3) return `顧客 ${seen} 拍的菜單。現在的價格以店裡為準`;
  if (v === -4) return `顧客 ${seen} 在 Google 評論寫的價格。現在的以店裡為準`;
  return v === -2 ? 'Google 地圖上有這道的照片' : v > 0 ? `Google 評論有 ${v.toLocaleString('en-US')} 則提到這道` : v === 0 ? '店名就寫著這道' : 'Google 地圖上寫的餐廳類型';
};
const PRICE_FROM: Record<Offer['from'], (o: Offer) => string> = {
  shop: o => `店家線上點餐價，${day(o.on)} 讀到`,
  chain: o => `官網公告價，${day(o.on)} 讀到。各分店可能不同`,
  map: o => (o.dish.p ? saidBy(o) : o.dish.g ? `看附近同類餐點估的，不是店家的價格。${o.shop.r && !o.shop.e ? `去過的人每人約花 ${spend(o.shop.r)}。` : ''}${saidBy(o)}` : o.shop.e ? `看附近同類的店估的，不是這家的消費。${saidBy(o)}` : `${saidBy(o)}，${day(o.on)} 讀到。菜單和價格請到店裡確認`),
  listing: o => `${o.chain!.via.replace('（第三方）', '')}整理的官方價，${day(o.on)} 查證。各分店可能不同`
};

export function mapLink(name: string, at: LatLng, address?: string): string {
  return address
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${address}`)}`
    : `https://www.google.com/maps/search/${encodeURIComponent(name)}/@${at[0]},${at[1]},17z`;
}

const mapOf = (o: Offer) => (o.from === 'map' ? o.url : mapLink(o.shop.n, o.shop.at, o.shop.a));

// A long name breaks between words, never inside one: 咖哩雞肉飯 / (無配菜).
const words = 'Segmenter' in Intl ? new Intl.Segmenter('zh-TW', { granularity: 'word' }) : null;
function byWord(name: string): (string | Node)[] {
  const parts: string[] = [];
  for (const { segment: s } of words?.segment(name) ?? []) {
    const last = parts.at(-1);
    // A lone 飯 or 堡, and a closing mark, stay with the word before.
    if (last && !/^[(（【「]/.test(s) && (([...s].length === 1 && [...last].length < 4) || /[(（【「]$/.test(last) || /^[)）】」!！]/.test(s))) parts[parts.length - 1] += s;
    else parts.push(s);
  }
  return parts.length ? parts.flatMap((p, i) => (i ? [h('wbr'), p] : [p])) : [name];
}

function openWords(o: Offer): string {
  if (o.open.state === 'open' && o.open.dish) return o.open.left <= 45 ? `這道再 ${o.open.left} 分鐘停止供應` : `這道供應到 ${o.open.until}`;
  if (o.open.state === 'open') return o.open.left <= 45 ? `再 ${o.open.left} 分鐘打烊` : o.open.left >= 1435 ? '全天營業' : `營業到 ${o.open.until}`;
  if (o.open.state === 'closed' && o.shop.x && o.shop.x >= taiwan().date) return `店家公告休到 ${day(o.shop.x)}`;
  if (o.open.state === 'closed' && o.open.dish) return o.open.next ? `這道 ${o.open.next} 開始供應` : '這道現在沒有供應';
  if (o.open.state === 'closed') return o.open.next ? `現在休息，${o.open.next} 開` : '今天休息或已打烊';
  return '沒有營業時間，出發前先確認';
}

function modeWords(o: Offer, w: Want): string {
  const m = o.shop.m;
  if (w.mode === 'in' && m?.in !== 1) return '店家沒說能不能內用，請先問一下。';
  if (w.mode === 'out' && m?.out !== 1) return '店家沒說能不能外帶，請先問一下。';
  if (w.mode === 'del') return '外送範圍、運費以店家點餐頁為準。';
  return '';
}

function result(o: Offer, count: number, round: boolean) {
  const c = compare(o);
  const mode = modeWords(o, saved.want);
  const size = o.dish.n.length > 16 ? 'long' : o.dish.n.length > 8 ? 'mid' : 'short';
  const slip = h('article.slip', { 'aria-label': '這一道' },
    h('div.said', null,
    h('p.kind', null, STYLE[o.dish.s] ?? '主餐'),
    h(`h1.dish.${size}`, { tabIndex: -1 }, ...byWord(o.dish.n)),
    o.dish.p
      ? h('p.price', null, h('span', null, 'NT$'), h('b', null, o.dish.p.toLocaleString('en-US')), o.dish.f && h('span', null, '起'))
      : h('p.price.about', null, o.dish.g ? [h('span', null, '估計'), h('b', null, spend(o.dish.g))] : o.shop.r ? [h('span', null, o.shop.e ? '估計每人' : '每人約'), h('b', null, spend(o.shop.r))] : h('span', null, '沒有標價')),
    h('p.source', { className: o.old ? 'source old' : 'source' }, o.old && o.dish.p ? (o.from === 'map' ? '這個價格有點久了。' : `這是 ${day(o.on)} 的價格，現在可能不同。`) : '', PRICE_FROM[o.from](o)),
    c && h('section.pair', { 'aria-label': '店裡和外送平台的價格' },
      h('div', null, h('span', null, '店家點餐'), h('b', null, `$${c.store}`)),
      h('div', null, h('span', null, '外送平台'), h('b', null, `$${c.delivery}`)),
      h('p', null, c.diff === 0 ? '兩邊一樣。' : c.diff > 0 ? `外送平台貴 $${c.diff}（${c.percent}%）。` : `外送平台便宜 $${-c.diff}（${-c.percent}%）。`, '店家自己列的價格，未含外送費與服務費。')
    )),
    h('hr'),
    h('div.shop', null,
      h('h2', null, o.shop.n),
      h('p', null, h('b', null, `直線 ${far(o.away)}`), h('span', null, openWords(o))),
      o.shop.a && h('p.address', null, o.shop.a),
      mode && h('p.mode', null, mode)
    ),
    h('div.links', null,
      h('a', { href: mapOf(o), target: '_blank', rel: 'noopener noreferrer' }, icon('map'), '地圖'),
      o.from !== 'map' && h('a', { href: o.url, target: '_blank', rel: 'noopener noreferrer' }, icon('out'), o.from === 'shop' ? '菜單和點餐' : '價格來源')
    )
  );
  const act = h('div.act', null,
    h('button.quiet', { type: 'button', onclick: () => take(o, slip, act) }, '就吃這個'),
    h('button.main', { type: 'button', onclick: () => next() }, icon('again'), h('span', null, '換一道'))
  );
  screen('meal', top(), here?.note && h('p.note', null, here.note), slip,
    h('p.count', null, round ? '這附近的都看過了，從頭再來一輪。' : `符合條件的有 ${count.toLocaleString('en-US')} 道`), act);
  slip.querySelector<HTMLElement>('h1')!.focus({ preventScroll: true });
}

function take(o: Offer, slip: HTMLElement, act: HTMLElement) {
  if (chosen) return;
  chosen = true;
  saved.meals = [{ dish: o.dish.n, shop: o.shop.n, price: o.dish.p, on: taiwan().date }, ...saved.meals].slice(0, 60);
  save(saved);
  slip.classList.add('taken');
  slip.querySelector('.price')!.append(h('strong.stamp', null, '就吃這個'));
  act.replaceChildren(
    h('button.quiet', { type: 'button', onclick: () => {
      // Changed their mind: it was never eaten.
      saved.meals = saved.meals.slice(1);
      save(saved);
      next();
    } }, '再想想'),
    h('a.main', { href: mapOf(o), target: '_blank', rel: 'noopener noreferrer' }, icon('map'), h('span', null, '怎麼去'))
  );
  live.textContent = `記下了：${o.dish.n}`;
}

// Nothing fits ──────────────────────────────────────────────────────────────

async function nothing() {
  if (!pool || !here) return;
  now = null;
  const mine = visit, at = here.at;
  const list = h('ul.others');
  const more = h('section.near', { hidden: true }, h('h2', null, '附近的餐廳'), h('p', null, '這些店 Bite 不知道賣什麼，先看看地圖再去。'), list);
  const ways = h('div.ways');
  const paint = () => {
    const found = loosen(pool!, saved.want, RADII.filter(r => r <= ready), BUDGETS);
    ways.replaceChildren(...found.map(l => h('button', { type: 'button', onclick: () => void change({ ...saved.want, ...l.change }) }, h('b', null, l.label), h('span', null, `${l.count} 道`))));
    return found.length;
  };
  screen('meal', top(),
    h('div.empty', { role: 'status' }, h('h1', null, '這裡沒有符合的'), h('p', null, `${wantWords(saved.want)}，找不到適合的主餐。`), ways),
    more);
  paint();
  try {
    await reach(4000);
    if (mine !== visit || at !== here?.at) return;
    if (!paint() && (saved.want.radius >= 4000 || !pool!.offers.length)) ways.replaceChildren(h('p', null, 'Bite 在這一帶還沒有讀到菜單。'));
    const near = await data.others(at, 1500);
    if (mine !== visit || at !== here?.at || !near.length) return;
    list.replaceChildren(...near.map(n => h('li', null, h('a', { href: mapLink(n.name, n.at), target: '_blank', rel: 'noopener noreferrer' }, h('b', null, n.name), h('span', null, `直線 ${far(n.away)}`)))));
    more.hidden = false;
  } catch {
    /* offline: what is on screen still stands */
  }
}

addEventListener('popstate', () => { document.querySelector('dialog')?.close(); leave(); });
if (history.state?.meal) history.replaceState(null, '');
start();
if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('./sw.js').catch(() => {});
