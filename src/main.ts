import './ui/style.css';
import { far, inTaiwan, type LatLng } from './core/geo.ts';
import { dayOf, dayWords, taiwan } from './core/hours.ts';
import { alike, brand, calm, fits, fresh, nearest, openShops, pick, RADII, show, type Mood, type Offer, type Seen, type Want } from './core/round.ts';
import { search } from './core/search.ts';
import { GROUPS, type Group, type Shop, type Spot } from './core/types.ts';
import * as data from './data.ts';
import { photoHad, photoOf, photosOut, type NoPhoto, type Photo } from './photo.ts';
import { GOING, hidden, lately, likes, load, save, type Book } from './store.ts';
import { dish, table } from './ui/dishes.ts';
import { h, icon, mark } from './ui/dom.ts';
import { aboutSheet, bookSheet, filterSheet, radius, togetherSheet, wantWords } from './ui/sheets.ts';

const app = document.getElementById('app')!;
const book: Book = load();

interface Here { name: string; at: LatLng; note?: string }
type Trouble = 'denied' | 'nowhere' | 'abroad' | 'offline';

let here: Here | null = null;
let shops: Shop[] = [];
let mood: Mood = calm();
let seen: Seen = fresh();
let now: Offer | null = null;
let ready = 0; // How far round the place is loaded, in metres.
let visit = 0; // A slower answer for a place already left is dropped.

const live = h('div.hush', { 'aria-live': 'polite' });
document.body.append(live);
const today = () => taiwan().date;

function screen(name: string, ...kids: Parameters<typeof h>[2][]) {
  app.replaceChildren(h(`main.${name}`, null, ...kids));
  window.scrollTo(0, 0);
  // The strip under the status bar: the tablecloth at the start, else the page.
  const start = app.querySelector('.start .table');
  const page = (start ? getComputedStyle(start, '::before') : getComputedStyle(document.body)).backgroundColor;
  document.querySelectorAll<HTMLMetaElement>('meta[name=theme-color]').forEach(m => (m.content = page));
}

// Start ─────────────────────────────────────────────────────────────────────

const TROUBLE: Record<Trouble, [string, string]> = {
  denied: ['沒有拿到位置', '你可以在瀏覽器設定裡打開定位，或直接在下面找一個地方。'],
  nowhere: ['定位沒有成功', '訊號可能不好。再試一次，或在下面找一個地方。'],
  abroad: ['你好像不在台灣', 'Bite 只有台灣的店。想先看看，可以在下面找一個地方。'],
  offline: ['現在連不上網路', '店家資料要連線才讀得到。有網路後再試一次。']
};

function start(trouble?: Trouble) {
  visit++;
  here = null;
  now = null;
  const results = h('ul.found', { role: 'listbox', id: 'found', 'aria-label': '找到的地方' });
  const box = h('input', {
    type: 'search', id: 'where', placeholder: '車站、地區、夜市', autocomplete: 'off', enterKeyHint: 'search',
    role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'found', 'aria-label': '找一個地方',
    oninput: () => void look(),
    // Room for the places found, above the keyboard.
    onfocus: () => { app.querySelector('.start')?.classList.add('finding'); void data.spots().catch(() => {}); },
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
  const going = book.going && Date.now() - book.going.at < GOING ? book.going : undefined;
  screen(
    'start',
    h('header.table', null, h('p.brand', null, 'Bite'), table()),
    h('div.ask', null,
      h('h1', null, '今天吃什麼？'),
      h('p.lead', null, '不知道的話，幫你挑一家現在開著的店。'),
      trouble && h('div.notice', { role: 'alert' }, h('b', null, TROUBLE[trouble][0]), h('p', null, TROUBLE[trouble][1])),
      going && !trouble && h('div.notice.going', null, h('div', null, h('p', null, '剛剛選了'), h('b', null, going.shop.n)), h('button.soft', { type: 'button', onclick: () => void rescue(going.shop) }, '沒開，換一家')),
      spot,
      h('div.or', null, h('label', { htmlFor: 'where' }, '或找一個地方'), h('div.box', null, icon('find'), box), results)
    ),
    h('footer', null,
      h('p', null, '你的確切位置只留在這支手機裡。'),
      h('nav', null,
        h('button.link', { type: 'button', onclick: () => void aboutSheet() }, '關於 Bite'),
        (book.ate.length > 0 || Object.keys(book.off).length > 0) && h('button.link', { type: 'button', onclick: () => bookSheet(book, () => save(book)) }, '我的紀錄')
      )
    )
  );
  if (trouble) live.textContent = TROUBLE[trouble][0];
}

function locate(button: HTMLButtonElement) {
  if (!navigator.geolocation) return start('nowhere');
  button.disabled = true;
  app.querySelector('.table')?.classList.add('turning');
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

/** Puts Bite at a place with its shops loaded; false when that failed or was overtaken. */
async function arrive(to: Here): Promise<boolean> {
  const mine = ++visit;
  // The phone's back button leads to the start; the address never holds a place.
  if (!history.state?.meal) history.pushState({ meal: true }, '');
  here = to;
  ready = 0;
  seen = fresh();
  waiting();
  return (await reach(Math.max(book.want.radius, 2000))) && mine === visit;
}

async function go(to: Here) {
  mood = calm();
  if (await arrive(to)) await next();
}

/** Loads the shops that far round; false when offline or overtaken. */
async function reach(metres: number): Promise<boolean> {
  if (ready >= metres) return true;
  const mine = visit;
  try {
    const got = await data.shopsAround(here!.at, metres);
    if (mine !== visit) return false;
    shops = got;
    ready = metres;
    return true;
  } catch {
    if (mine === visit) start('offline');
    return false;
  }
}

/** The shops open now that are not hidden, by the clock as it is this minute. */
function around(): Offer[] {
  const off = hidden(book, today());
  return openShops(shops.filter(s => !off.has(s.id)), here!.at, ready);
}

const FEW = 5;
/** What suits; from further out when too few do. */
async function choices(): Promise<{ list: Offer[]; at: number } | null> {
  for (const r of [book.want.radius, ...RADII.filter(r => r > book.want.radius)]) {
    if (!(await reach(r))) return null;
    const list = around().filter(o => fits(o, { ...book.want, radius: r }, mood));
    if (list.length >= FEW || r === RADII.at(-1) || (mood.within !== undefined && r >= mood.within)) return { list, at: r };
  }
  return null;
}

async function next() {
  const got = await choices();
  if (!got) return;
  const { list, at } = got;
  const one = () => pick(list, seen, { taste: book.taste, lately: lately(book, today()) }, mood, at, taiwan().min);
  let o = one(), again = false;
  if (!o && list.length) {
    seen = fresh();
    if (now && list.length > 1) show(now, seen);
    o = one();
    again = true;
  }
  if (!o) return nothing();
  offer(o, again ? '合適的都看過了，從頭再來一輪。' : at > book.want.radius && o.away > book.want.radius ? `${radius(book.want.radius)}內開著的太少，找到了 ${radius(at)}。` : `附近還有 ${(list.length - 1).toLocaleString('en-US')} 家可以換`);
}

function offer(o: Offer, note: string) {
  show(o, seen);
  now = o;
  result(o, note);
  live.textContent = `${o.shop.n}，${GROUPS[o.shop.g]}，${far(o.away)}`;
}

/** Arrived, and it is shut: the nearest one open, from that door. */
async function rescue(shut: Shop) {
  mood = calm();
  // Noted once the shops are here: with no signal at the door, they can ask again.
  if (!(await arrive({ name: `${shut.n} 旁邊`, at: shut.at }))) return;
  book.off[shut.id] = { n: shut.n, on: today(), why: 'shut' };
  untake(shut);
  save(book);
  const got = await choices();
  if (!got) return;
  const o = nearest(got.list, shut, taiwan().min);
  if (!o) return nothing();
  offer(o, '離那裡最近、現在開著的');
}

function waiting() {
  screen('meal', top(), h('div.slip.wait', { 'aria-busy': 'true' }, h('div.table.turning', null, table()), h('p.finding', null, '正在看附近哪些店開著…')));
}

function top() {
  return h('header.top', null,
    h('button.place', { type: 'button', onclick: () => (history.state?.meal ? history.back() : start()), 'aria-label': `換地方，現在是${here?.name}` }, icon('back'), h('span', null, here?.name ?? '')),
    h('button.pill', { type: 'button', onclick: () => filterSheet(book.want, w => void change(w)) }, icon('tune'), h('span', null, wantWords(book.want))),
    h('button.pill', { type: 'button', onclick: together }, icon('people'), h('span', null, '一起選')));
}

async function change(want: Want) {
  book.want = want;
  save(book);
  if (!here) return;
  seen = fresh();
  await next();
}

/** What this meal has turned into, each undone with a tap. */
function steer() {
  const set = (f: () => void) => () => { f(); seen = fresh(); void next(); };
  const out: [string, () => void][] = [
    ...(mood.like ? [[`像${brand(mood.like.n)}的`, () => delete mood.like] as [string, () => void]] : []),
    ...(mood.within !== undefined ? [[`${far(mood.within)}內`, () => delete mood.within] as [string, () => void]] : []),
    ...(mood.under !== undefined ? [[`每人 $${mood.under} 以下`, () => delete mood.under] as [string, () => void]] : []),
    ...[...mood.no].map((g): [string, () => void] => [`不要${GROUPS[g]}`, () => mood.no.delete(g)])
  ];
  return out.length > 0 && h('div.out', { role: 'group', 'aria-label': '這次的條件' }, out.map(([label, undo]) => h('button', { type: 'button', 'aria-label': `取消「${label}」`, onclick: set(undo) }, h('span', null, label), icon('close'))));
}

function together() {
  if (!here) return;
  const all = around().filter(o => fits(o, { ...book.want, radius: Math.max(book.want.radius, 1000) }, calm()));
  const by = new Map<Group, number>();
  for (const o of all) by.set(o.shop.g, (by.get(o.shop.g) ?? 0) + 1);
  const kinds = [...by].filter(([g]) => g !== 'other').sort((a, b) => b[1] - a[1]);
  togetherSheet(kinds, no => all.filter(o => !no.has(o.shop.g)).length, no => { mood = { no }; seen = fresh(); void next(); });
}

// The shop ──────────────────────────────────────────────────────────────────

const spend = ([lo, hi]: [number, number]) => (lo <= 1 ? `$${hi.toLocaleString('en-US')} 以內` : `$${lo.toLocaleString('en-US')}–${hi.toLocaleString('en-US')}`);
const onMap = (s: Shop) => `https://www.google.com/maps?cid=${[...s.id].reduce((n, x) => n * 36n + BigInt(parseInt(x, 36)), 0n)}`;
/** Streets are longer than the straight line, and people walk about 75 m a minute. */
const walk = (m: number) => { const min = Math.max(1, Math.round((m * 1.3) / 75)); return min <= 30 ? min : 0; };
const openWords = (o: Offer): [string, string] => (o.open.state !== 'open' ? ['', ''] : o.open.left <= 60 ? ['快打烊了', `剩 ${o.open.left} 分`] : o.open.left >= 1435 ? ['營業', '24 小時'] : ['營業到', o.open.until]);

// A long name breaks between words, never inside one.
const words = 'Segmenter' in Intl ? new Intl.Segmenter('zh-TW', { granularity: 'word' }) : null;
function byWord(name: string): (string | Node)[] {
  const parts: string[] = [];
  for (const { segment: s } of words?.segment(name) ?? []) {
    const last = parts.at(-1);
    // A lone 飯 or 店, and a closing mark, stay with the word before.
    if (last && !/^[(（【「]/.test(s) && (([...s].length === 1 && [...last].length < 4) || /[(（【「]$/.test(last) || /^[)）】」!！]/.test(s))) parts[parts.length - 1] += s;
    else parts.push(s);
  }
  return parts.length ? parts.flatMap((p, i) => (i ? [h('wbr'), p] : [p])) : [name];
}

/** Today as a bar with the time it is now, and the whole week one tap away. */
function week(s: Shop) {
  const { day, min } = taiwan(), pc = (m: number) => `${((m / 1440) * 100).toFixed(2)}%`;
  return h('details.week', null,
    h('summary', null,
      h('span', null, h('small', null, '今天'), h('b', null, dayWords(s.h, day))), icon('down'),
      h('div.bar', { 'aria-hidden': 'true' }, dayOf(s.h, day).map(([a, b]) => h('i', { style: `left:${pc(a)};width:${pc(b - a)}` })), h('em', { style: `left:${pc(min)}` }))),
    h('ul', null, [1, 2, 3, 4, 5, 6, 7].map(d => h('li', { 'aria-current': d === day && 'date' }, h('span', null, `週${'一二三四五六日'[d - 1]}`), h('span', null, dayWords(s.h, d))))));
}

/** Long enough on a shop to be looking at it: one flicked past costs none of the month's photos. */
const LOOK = 600;
let looking = 0;
/** The shop's photo over its name, by itself. No photo, no space for one. */
function photo(s: Shop, said: HTMLElement, by: HTMLElement) {
  clearTimeout(looking);
  const put = (got: Photo | NoPhoto) => {
    said.classList.remove('waiting');
    if (typeof got !== 'string') {
      const [name, page] = got.by ?? [];
      said.classList.add('seen');
      said.prepend(h('img', { src: got.src, alt: `${s.n}的照片` }));
      by.replaceChildren('照片：', ...(name ? [page ? h('a', { href: page, target: '_blank', rel: 'noopener noreferrer' }, name) : name, '・'] : []), h('span', { translate: false }, 'Google Maps'));
      return;
    }
    said.classList.remove('seen');
    if (got === 'full') by.replaceChildren('這個月的照片額度用完了，下個月再回來。');
    if (got === 'failed') by.replaceChildren('照片沒有出來。', h('button', { type: 'button', onclick: () => ask() }, '再試一次'));
  };
  const ask = async () => { by.replaceChildren(); said.classList.add('seen', 'waiting'); put(await photoOf(s)); };
  const had = photoHad(s);
  if (had) return put(had);
  if (photosOut()) return put('full');
  said.classList.add('seen', 'waiting');
  looking = window.setTimeout(ask, LOOK);
}

const UBER = 'https://www.ubereats.com/tw/', PANDA = 'https://www.foodpanda.com.tw/';
/** Only the apps it is on: to its own page, or to a search, its name copied, when several there share the name. */
function orders(s: Shop) {
  const [uber, panda] = s.o ?? ['', ''], q = encodeURIComponent(s.n);
  const one = (app: string, look: 'uber' | 'panda', on: string, page: () => string, search: string) => on && h('a', {
    href: on === '?' ? search : page(), target: '_blank', rel: 'noopener noreferrer', 'aria-label': on === '?' ? `在 ${app} 搜尋這家` : `在 ${app} 訂這家`,
    onclick: on === '?' ? () => { navigator.clipboard?.writeText(s.n).then(() => { live.textContent = '店名已複製'; }, () => {}); } : undefined
  }, mark(look), on === '?' && h('i', null, icon('find')));
  return (uber || panda) && h('div.order', { role: 'group', 'aria-label': '外送' }, h('span', null, '外送'),
    one('Uber Eats', 'uber', uber, () => `${UBER}store/${uber.split('/').map(encodeURIComponent).join('/')}`, `${UBER}search?q=${q}`),
    one('foodpanda', 'panda', panda, () => `${PANDA}restaurant/${panda}`, `${PANDA}restaurants/new?lat=${s.at[0]}&lng=${s.at[1]}&vertical=restaurants&q=${q}`));
}

function result(o: Offer, note: string) {
  const s = o.shop, size = s.n.length > 14 ? 'long' : s.n.length > 7 ? 'mid' : 'short';
  /** Not this one, and why: the next is chosen by it. */
  const not = (f: () => void) => () => { f(); save(book); void next(); };
  const why: [string, () => void][] = [
    ...(!mood.like && around().some(x => x.shop.id !== s.id && alike(x.shop, s)) ? [['想吃這種，換別家', () => { mood.like = s; likes(book, s.g, 1); }] as [string, () => void]] : []),
    ...(o.away > 250 ? [['太遠', () => (mood.within = Math.max(200, Math.round((o.away * 0.7) / 50) * 50))] as [string, () => void]] : []),
    ...(s.r && s.r[1] > 200 ? [['太貴', () => (mood.under = s.r![1])] as [string, () => void]] : []),
    ...(s.g !== 'other' ? [[`不想吃${GROUPS[s.g]}`, () => { mood.no.add(s.g); if (mood.like?.g === s.g) delete mood.like; likes(book, s.g, -1); }] as [string, () => void]] : []),
    ['最近吃過', () => { book.ate.unshift({ id: s.id, n: s.n, g: s.g, on: today() }); }],
    ['不要再推薦', () => { book.off[s.id] = { n: s.n, on: today(), why: 'never' }; }]
  ];
  const fact = (label: string, value: string, more = '', cls = '') => value && h(`div${cls}`, null, h('dt', null, label), h('dd', null, h('b', null, value), more && h('span', null, more)));
  const feet = walk(o.away), soon = o.open.state === 'open' && o.open.left <= 60;
  const by = h('p.by', { 'aria-live': 'polite' });
  const slip = h(`article.slip.of-${s.g}`, { 'aria-label': '這一家' },
    h('div.said', null,
      h('div.tag', null,
        h('p.kind', null, GROUPS[s.g]),
        s.v && h('p.stars', null, h('b', null, icon('star'), s.v[0].toFixed(1)), h('span', null, `${s.v[1].toLocaleString('en-US')} 則評論`))),
      // What its reviews keep naming, hung up like the strips on a noodle shop's wall.
      s.k.length > 0 && h('div.wall', { role: 'group', 'aria-label': '評論常提到' }, h('small', null, '評論常提到'), s.k.map(k => h('span', null, k))),
      h(`h1.name.${size}`, { tabIndex: -1 }, ...byWord(s.n))),
    h('div.shop', null, by,
      h('dl.facts', null,
        feet ? fact('走路約', `${feet} 分鐘`, `直線 ${far(o.away)}`) : fact('直線', far(o.away)),
        s.r && fact('每人約', spend(s.r)),
        fact(...openWords(o), '', soon ? '.soon' : '')),
      week(s),
      h('div.links', null,
        h('a', { href: onMap(s), target: '_blank', rel: 'noopener noreferrer' }, icon('out'), '看菜單'),
        orders(s) || null)));
  photo(s, slip.querySelector<HTMLElement>('.said')!, by);
  const reasons = h('section.why', { 'aria-label': '換一家，順便說為什麼' }, h('p', null, note), h('div', null, why.map(([label, f]) => h('button', { type: 'button', onclick: not(f) }, label))));
  const act = h('div.act', null,
    h('button.quiet', { type: 'button', onclick: () => take(o, slip, reasons, act) }, '就吃這家'),
    h('button.main', { type: 'button', onclick: () => void next() }, icon('again'), h('span', null, '換一家')));
  screen('meal', top(), steer(), here?.note && h('p.note', null, here.note), slip, reasons, act);
  slip.querySelector<HTMLElement>('h1')!.focus({ preventScroll: true });
}

function take(o: Offer, slip: HTMLElement, reasons: HTMLElement, act: HTMLElement) {
  const s = o.shop;
  book.ate.unshift({ id: s.id, n: s.n, g: s.g, on: today() });
  likes(book, s.g, 1);
  book.going = { shop: s, at: Date.now() };
  save(book);
  slip.classList.add('taken');
  slip.querySelector('.tag')!.append(h('strong.stamp', null, '就吃這家'));
  reasons.replaceChildren(h('p', null, '到了卻沒開？'), h('div', null,
    h('button', { type: 'button', onclick: () => void rescue(s) }, '沒開，換最近的一家')));
  act.replaceChildren(
    h('button.quiet', { type: 'button', onclick: () => { untake(s); save(book); void next(); } }, '再想想'),
    h('a.main', { href: onMap(s), target: '_blank', rel: 'noopener noreferrer' }, icon('map'), h('span', null, '怎麼去')));
  act.querySelector<HTMLElement>('a')!.focus({ preventScroll: true });
  live.textContent = `記下了：${s.n}`;
}
/** Changed their mind, or it was shut: it was never eaten. */
function untake(s: Shop) {
  if (book.going?.shop.id !== s.id) return;
  delete book.going;
  const i = book.ate.findIndex(a => a.id === s.id);
  if (i >= 0) { book.ate.splice(i, 1); likes(book, s.g, -1); }
}

// Nothing fits ──────────────────────────────────────────────────────────────

function nothing() {
  now = null;
  const count = (w: Want, m: Mood) => around().filter(o => fits(o, { ...w, radius: ready }, m)).length;
  const ways: [string, number, () => void][] = [];
  const add = (label: string, w: Want, m: Mood) => { const n = count(w, m); if (n) ways.push([label, n, () => { mood = m; book.want = w; save(book); seen = fresh(); void next(); }]); };
  const { within: _w, under: _u, ...plain } = mood;
  if (mood.within !== undefined || mood.under !== undefined) add('遠一點、貴一點也可以', book.want, plain);
  if (mood.no.size) add('不避開任何一種', book.want, { ...mood, no: new Set() });
  if (mood.like) add('不同種的也可以', book.want, { ...mood, like: undefined });
  if (book.want.budget !== null) add('不限預算', { ...book.want, budget: null }, mood);
  if (!ways.length) add('全部重來', { ...book.want, budget: null }, calm());
  screen('meal', top(), steer(),
    h('div.empty', { role: 'status' }, dish('other'), h('h1', null, ways.length ? '沒有符合的店' : '附近的店都休息了'),
      h('p', null, ways.length ? `${radius(ready)}內現在開著的，都不符合。放寬一樣試試：` : `${radius(ready)}內，沒有 Bite 知道、現在還開著的店。晚點再試，或換個地方。`),
      h('div.ways', null, ways.map(([label, n, f]) => h('button', { type: 'button', onclick: f }, h('b', null, label), h('span', null, `${n.toLocaleString('en-US')} 家`))))));
  live.textContent = '沒有符合的店';
}

addEventListener('popstate', () => { document.querySelector('dialog')?.close(); start(); });
if (history.state?.meal) history.replaceState(null, '');
start();
if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('./sw.js').catch(() => {});
