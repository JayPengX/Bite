import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { far, inTaiwan, metres, tilesAround } from '../src/core/geo.ts';
import { takenBy, whyNot } from '../src/photo.ts';
import { dayOf, dayWords, openAt, taiwan } from '../src/core/hours.ts';
import { alike, brand, calm, fits, fresh, nearest, openShops, pick, show, START, suits, type Offer } from '../src/core/round.ts';
import { merged, search } from '../src/core/search.ts';
import { GROUPS, type Group, type Shop } from '../src/core/types.ts';
import { DISHES, ROUND } from '../src/ui/dishes.ts';
import { hidden, lately, likes, read, visited } from '../src/store.ts';
import { askable } from '../src/find.ts';

const day = [1, 2, 3, 4, 5, 6, 7], HERE: [number, number] = [25.05, 121.52];
const shop = (id: string, o: Partial<Shop> = {}): Shop => ({ id, n: `${id}小館`, at: [25.051, 121.52], h: [{ days: day, start: '11:00', end: '20:00' }], r: [1, 200], g: 'rice', k: [], ...o });
const noon = { day: 3, min: 720, date: '2027-01-06' };
const offers = (...s: Shop[]) => openShops(s, HERE, 5000, noon);
const nobody = { taste: {}, lately: new Set<Group>() };
let x = 1;
const random = () => (x = (x * 48271) % 2147483647) / 2147483647;

test('open now, by Taiwan’s clock, past midnight too', () => {
  assert.deepEqual(taiwan(new Date('2027-01-03T17:30:00Z')), { day: 1, min: 90, date: '2027-01-04' });
  const late = [{ days: [6], start: '18:00', end: '02:00' }];
  assert.equal(openAt(late, { day: 7, min: 60, date: '' }).state, 'open');
  assert.equal(openAt(late, { day: 7, min: 180, date: '' }).state, 'closed');
  assert.deepEqual(openAt([{ days: [1], start: '11:00', end: '14:00' }], { day: 1, min: 600, date: '' }), { state: 'closed', next: '11:00' });
});

test('a photo names who took it, and why there is none is told apart', () => {
  const by = (x: unknown) => takenBy(encodeURIComponent(JSON.stringify(x)));
  assert.deepEqual(by(['示範客人', 'https://maps.google.com/maps/contrib/1']), ['示範客人', 'https://maps.google.com/maps/contrib/1']);
  assert.deepEqual(by(['示範客人', 'javascript:alert(1)']), ['示範客人', '']);
  assert.deepEqual([by(['', 'x']), by(3), takenBy(null), takenBy('%')], [undefined, undefined, undefined, undefined]);
  assert.deepEqual([whyNot(404, 'NO_PHOTO'), whyNot(404, 'NOT_FOUND'), whyNot(429, 'CAP_REACHED'), whyNot(429, 'RATE_LIMITED'), whyNot(502, 0)], ['none', 'failed', 'full', 'failed', 'failed']);
});

test('a day’s hours, as a bar and in words', () => {
  const h = [{ days: [1, 2, 6], start: '11:00', end: '14:00' }, { days: [1, 6], start: '17:00', end: '02:00' }, { days: [4], start: '00:00', end: '23:59' }, { days: [5], start: '18:00', end: '00:00' }];
  assert.deepEqual(dayOf(h, 1), [[660, 840], [1020, 1440]]);
  assert.deepEqual(dayOf(h, 2), [[0, 120], [660, 840]], 'last night runs on');
  assert.deepEqual(dayOf(h, 7), [[0, 120]]);
  assert.deepEqual([dayOf(h, 3), dayOf(h, 4), dayOf(h, 5)], [[], [[0, 1440]], [[1080, 1440]]]);
  assert.deepEqual([1, 3, 4, 5].map(d => dayWords(h, d)), ['11:00–14:00、17:00–02:00', '公休', '24 小時', '18:00–00:00']);
});

test('closed, closing, too far: never offered', () => {
  const list = offers(shop('a'), shop('b', { h: [{ days: day, start: '17:00', end: '20:00' }] }), shop('c', { h: [{ days: day, start: '06:00', end: '12:20' }] }), shop('d', { at: [25.2, 121.52] }));
  assert.deepEqual(list.map(o => o.shop.id), ['a']);
});

test('the filters, and each reason for turning one down', () => {
  const [near, far, dear, free, hot] = offers(shop('a'), shop('b', { at: [25.057, 121.52] }), shop('c', { r: [400, 600] }), shop('d', { r: undefined }), shop('e', { g: 'hotpot' }));
  const ok = (o: Offer, w = {}, m = {}) => fits(o, { ...START, ...w }, { ...calm(), ...m });
  assert.ok([near, far, dear, free, hot].every(o => ok(o)));
  assert.deepEqual([ok(far, { radius: 500 }), ok(far, {}, { within: 500 }), ok(near, {}, { within: 500 })], [false, false, true]);
  assert.deepEqual([ok(dear, { budget: 400 }), ok(free, { budget: 400 }), ok(near, { budget: 200 })], [false, false, true]);
  assert.deepEqual([ok(dear, {}, { under: 600 }), ok(near, {}, { under: 600 }), ok(free, {}, { under: 600 })], [false, true, false]);
  assert.deepEqual([ok(near, {}, { like: dear.shop }), ok(hot, {}, { like: dear.shop })], [true, false]);
  assert.equal(ok(hot, {}, { no: new Set<Group>(['hotpot']) }), false);
});

test('a reroll never repeats, and leaves a chain’s other branches for last', () => {
  assert.equal(brand('示範鍋貼-中山店'), brand('示範鍋貼 台北站前店'));
  assert.equal(brand('示範鍋貼中山店'), '示範鍋貼');
  const list = offers(shop('a', { n: '示範鍋貼-中山店' }), shop('b', { n: '示範鍋貼 站前店' }), shop('c'), shop('d'));
  for (let i = 0; i < 50; i++) {
    const seen = fresh(), got: string[] = [];
    for (let o; (o = pick(list, seen, nobody, calm(), 1000, 720, random)); ) { show(o, seen); got.push(o.shop.id); }
    assert.equal(new Set(got).size, 4);
    assert.ok('ab'.includes(got[3]), got.join());
  }
});

test('nearer and better liked come up more, and nothing is ever shut out', () => {
  const list = offers(shop('near', { g: 'noodle' }), shop('far', { at: [25.0635, 121.52], g: 'rice' }));
  const share = (taste: Partial<Record<Group, number>>) => { let n = 0; for (let i = 0; i < 4000; i++) if (pick(list, fresh(), { ...nobody, taste }, calm(), 1000, 720, random)!.shop.id === 'far') n++; return n / 4000; };
  const even = share({}), liked = share({ rice: 5, noodle: -5 });
  assert.ok(even > 0.12 && even < 0.35, `${even}`);
  assert.ok(liked > even + 0.3 && liked < 0.95, `${liked}`);
});

test('the hour, yesterday’s meal and the one before change what comes up, and shut nothing out', () => {
  assert.ok(suits('breakfast', 480) > 3 && suits('breakfast', 720) < 0.5 && suits('hotpot', 480) < 0.2 && suits('rice', 1439) === 1);
  const list = offers(shop('egg', { g: 'breakfast' }), shop('noodle', { g: 'noodle', k: ['牛肉麵'] }), shop('ramen', { g: 'japanese', k: ['紅燒牛肉麵'] }), shop('rice'), shop('stew', { g: 'taiwan' }));
  const share = (id: string, min = 720, lately: Group[] = [], before: Offer[] = []) => { let n = 0; for (let i = 0; i < 4000; i++) { const s = fresh(); s.shops.push(...before.map(o => o.shop)); if (pick(list, s, { taste: {}, lately: new Set(lately) }, calm(), 1000, min, random)!.shop.id === id) n++; } return n / 4000; };
  assert.ok(share('egg', 480) > 0.45 && share('egg') < 0.15 && share('egg') > 0.02);
  assert.ok(share('noodle', 720, ['noodle']) < share('noodle') * 0.75);
  const [, noodle] = list;
  assert.ok(share('ramen', 720, [], [noodle]) < share('ramen') * 0.6, 'the same food at another kind of place is no change');
});

test('many of one kind do not crowd out the few', () => {
  const list = offers(...Array.from({ length: 25 }, (_, i) => shop(`麵${i}`, { g: 'noodle' })), shop('curry', { g: 'southeast' }));
  let n = 0;
  for (let i = 0; i < 4000; i++) if (pick(list, fresh(), nobody, calm(), 1000, 720, random)!.shop.id === 'curry') n++;
  assert.ok(n / 4000 > 0.12 && n / 4000 < 0.22, `${n / 4000}`);
});

test('more like this one: the same food first, then the same kind', () => {
  const like = shop('like', { g: 'noodle', k: ['牛肉麵', '滷味'] }), beef = shop('beef', { g: 'taiwan', k: ['紅燒牛肉麵'] }), cold = shop('cold', { g: 'noodle', k: ['涼麵'] });
  assert.deepEqual([alike(like, beef), alike(like, cold), alike(cold, beef), alike(shop('p', { g: 'other' }), shop('q', { g: 'other' }))], [true, true, false, false]);
  assert.equal(alike(shop('p', { g: 'southeast', k: ['豆腐', '便當'] }), shop('q', { k: ['豆腐', '便當'] })), false, 'a side dish is no likeness');
  assert.equal(alike(shop('p', { g: 'veg', k: ['拉麵'] }), shop('q', { g: 'japanese', k: ['拉麵'] })), false, 'no meat for one who eats none');
  const m = { ...calm(), like }, list = offers(beef, cold, shop('rice')).filter(o => fits(o, START, m));
  assert.equal(list.length, 2);
  let n = 0;
  for (let i = 0; i < 2000; i++) if (pick(list, fresh(), nobody, m, 1000, 720, random)!.shop.id === 'beef') n++;
  assert.ok(n / 2000 > 0.58 && n / 2000 < 0.76, `${n / 2000}`);
});

test('at a shut door: the nearest other one, not the same chain', () => {
  const shut = shop('a', { n: '示範鍋貼-中山店' });
  const list = offers(shut, shop('b', { n: '示範鍋貼 站前店' }), shop('c', { at: [25.054, 121.52] }), shop('d', { at: [25.052, 121.52] }));
  assert.equal(nearest(list, shut, 720)!.shop.id, 'd');
  const stall = offers(shut, shop('s', { g: 'fried' }), shop('c', { at: [25.054, 121.52] }));
  assert.deepEqual([nearest(stall, shut, 720)!.shop.id, nearest(stall, shut, 900)!.shop.id, nearest(stall.slice(0, 2), shut, 720)!.shop.id], ['c', 's', 's'], 'no fried chicken for lunch while there is lunch');
  assert.equal(nearest(offers(shut), shut, 720), null);
});

test('what the phone remembers, and for how long', () => {
  const b = read(JSON.stringify({ want: { budget: 400, radius: 3 }, ate: [{ id: 'a', n: '甲', g: 'rice', on: '2027-01-01' }, { id: 'b', n: '乙', g: 'rice', on: '2026-12-01' }, { id: 5 }], off: { c: { n: '丙', on: '2020-01-01', why: 'never' }, d: { n: '丁', on: '2027-01-01', why: 'shut' }, e: { n: '戊', on: '2026-11-01', why: 'shut' } }, taste: { rice: 4, junk: 3 } }));
  assert.deepEqual(b.want, { budget: 400, radius: 1000 });
  assert.deepEqual([...hidden(b, '2027-01-06')].sort(), ['a', 'c', 'd']);
  likes(b, 'rice', 1); likes(b, 'rice', 1); likes(b, 'veg', -1);
  assert.deepEqual(b.taste, { rice: 5, veg: -1 });
  assert.deepEqual([[...lately(b, '2027-01-02')], [...lately(b, '2027-01-03')]], [['rice'], []]);
  for (const junk of [null, '', '{', '[]', '{"off":3,"ate":{},"taste":[1]}']) assert.deepEqual([read(junk).ate, read(junk).off, read(junk).want], [[], {}, START]);
});

test('a place to start from, and only the areas round it', () => {
  const spots = [{ n: '臺北站', a: '臺北市中正區', at: HERE, k: 'rail' }, { n: '中正區', a: '臺北市', at: HERE, k: 'district' }];
  assert.equal(search(spots, '台北車站')[0].n, '臺北站');
  assert.deepEqual(search(spots, ' '), []);
  assert.ok(tilesAround(HERE, 1000).length <= 4 && tilesAround([25.02, 121.52], 1000).length === 1);
  assert.ok(Math.abs(metres(HERE, [25.06, 121.52]) - 1106) < 5);
  assert.deepEqual([inTaiwan(HERE), inTaiwan([24.48, 118.09]), inTaiwan([35.6, 139.7])], [true, false, false]);
});

test('every kind of food has its dish, whole and drawn from nothing but shapes', () => {
  assert.deepEqual(Object.keys(DISHES).sort(), Object.keys(GROUPS).sort());
  for (const [g, art] of Object.entries(DISHES)) assert.ok(art.length > 200 && !/NaN|undefined|url|href|id=/.test(art), g);
  assert.equal(new Set(ROUND).size, 8);
});

test('`content` is only ever for something drawn: on a real element Safari puts it in the element’s place', () => {
  const css = readFileSync('src/ui/style.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, who] of css.matchAll(/([^{}]+)\{[^{}]*(?<![\w-])content:/g)) for (const one of who.split(',')) assert.match(one.trim(), /::(?:before|after)$/);
});

test('a distance is metres up to a kilometre', () => assert.deepEqual([4, 334, 994, 996, 1840].map(far), ['10 公尺', '330 公尺', '990 公尺', '1.0 公里', '1.8 公里']));

test('one list of places: the phone’s and Google’s, each once, the place before its parts and shops', () => {
  const at = (n: number): [number, number] => [24.5 + n / 100_000, 121.2];
  const known = [{ n: '示山站', a: '示範市', at: at(0), k: 'rail' }, { n: '大示山夜市', a: '示範市', at: at(9000), k: 'market' }];
  const google = [
    { id: '1', n: '示山車站', a: '示範市示範路1號', at: at(100), k: 'rail' },
    { id: '2', n: '示山百貨 停車場', a: '示範市', at: at(3000), k: 'place' },
    { id: '3', n: '示範燒肉-示山百貨店', a: '示範市', at: at(3000), k: 'place' },
    { id: '4', n: '示山百貨', a: '示範市', at: at(3500), k: 'place' },
    { id: '6', n: '示山百貨影城', a: '示範市', at: at(3520), k: 'place' },
    { id: '4', n: '示山百貨', a: '', k: 'place' },
    { id: '5', n: '示山高中', a: '示範縣', k: 'place' }
  ];
  assert.deepEqual(merged(known, google, '示山').map(f => f.n), ['示山站', '示山百貨', '示山高中', '示範燒肉-示山百貨店', '示山百貨 停車場', '大示山夜市']);
  assert.deepEqual(merged(known, [], '示山').map(f => f.n), ['示山站', '大示山夜市'], 'with no answer, what the phone knows');
  const uni = [{ id: '1', n: '臺大醫院示範分院', a: '示範市', k: 'big' }, { id: '2', n: '臺大示範小吃', a: '示範市', k: 'place' }, { id: '3', n: '國立臺灣大學', a: '示範市', k: 'big' }];
  assert.deepEqual(merged([], uni, '台大').map(f => f.id), ['3', '1', '2'], 'a university by its short name');
  assert.deepEqual(merged([], [{ id: '1', n: '巨山早餐', a: '示範市', k: 'place' }, { id: '2', n: 'Big 示範巨山購物中心', a: '示範市', k: 'big' }], '巨山').map(f => f.id), ['2', '1'], 'the mall before the shops by its name');
  assert.equal(merged([{ n: '示範夜市', a: '示範縣示範鎮', at: at(0), k: 'market' }], [{ id: '1', n: '示範夜市', a: '示範縣示範鎮示範路', k: 'big' }], '示範夜市').length, 1, 'the same place, its position not told');
  assert.equal(askable('示'), false);
  assert.equal(askable('示ㄕㄢ'), false, 'half spelled');
  assert.equal(askable('示山'), true);
});

test('the places looked up are kept, newest first, five of them', () => {
  const b = read(null), spot = (n: string) => ({ n, a: '示範市', at: [24.5, 121.2] as [number, number], k: 'place' });
  for (const n of ['一', '二', '三', '四', '五', '六', '三']) visited(b, spot(n));
  assert.deepEqual(read(JSON.stringify(b)).been.map(p => p.n), ['三', '六', '五', '四', '二']);
  assert.deepEqual(read('{"been":[{"n":"x"},3]}').been, []);
});
