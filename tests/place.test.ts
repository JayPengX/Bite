import assert from 'node:assert/strict';
import { test } from 'node:test';
import { entryOf, placesIn, type Entry } from '../scrape/google.ts';
import { cleanName, foodsOf, groupOf, perPerson, placeFrom, servesMeals } from '../scrape/place.ts';
import { Round } from '../scrape/refresh.ts';
import { pack } from '../scrape/tiles.ts';
import { unpack } from '../src/core/types.ts';

const HOURS = [{ days: [1, 2, 3, 4, 5], start: '11:00', end: '20:00' }];
const shop = (o: Partial<Entry> = {}): Entry => ({ id: 'aaa', name: '示範牛肉麵', at: [25.05, 121.52], closed: false, hours: HOURS, kinds: ['麵店'], reviews: 80, said: [['牛肉麵', 30], ['滷味', 9]], spent: { '1-200': 12, '200-400': 3 }, ...o });
/** An entry as Google's page nests it. */
const raw = (o: { id?: string; name?: string; tag?: string; reviews?: number; stars?: unknown }) => {
  const a: any[] = [];
  a[4] = []; a[4][8] = o.reviews ?? 80; a[4][7] = o.stars;
  a[9] = [null, null, 25.05, 121.52]; a[10] = `0x1:0x${o.id ?? 'ff'}`; a[11] = o.name ?? '示範牛肉麵'; a[13] = ['麵店'];
  if (o.tag) a[88] = [o.tag];
  a[203] = [[['星期一', 1, null, [['11:00–20:00', [[11], [20]]]]]]];
  return a;
};

test('a shop Google marks closed is closed, in each way it says so', () => {
  for (const tag of ['已歇業', '永久歇業', '暫停營業', '暫時關閉']) assert.equal(entryOf(raw({ tag }))!.closed, true, tag);
  const e = entryOf(raw({ tag: '早午餐' }))!;
  assert.equal(e.closed, false);
  assert.deepEqual([e.id, e.name, e.reviews, e.hours], ['73', '示範牛肉麵', 80, [{ days: [1], start: '11:00', end: '20:00' }]]);
  assert.equal(placesIn([[1, [raw({})]], [raw({ id: 'fe' })]]).length, 2);
});

test('stars are kept with how many gave them, and only when they can be stars', () => {
  assert.equal(entryOf(raw({ stars: 4.3000001 }))!.stars, 4.3);
  for (const stars of [undefined, null, 0, 80, '4.3']) assert.equal('stars' in entryOf(raw({ stars }))!, false);
  const s = placeFrom(shop({ stars: 4.3 }), '2027-01-05')!;
  assert.deepEqual(s.v, [4.3, 80]);
  assert.deepEqual(placeFrom(shop(), '2027-01-12', s)!.v, [4.3, 80], 'an answer without them takes nothing away');
});

test('only a shop that is surely there: open, with hours, reviews and meals, in Taiwan', () => {
  assert.ok(placeFrom(shop(), '2027-01-05'));
  for (const o of [{ closed: true }, { hours: [] }, { reviews: 9 }, { at: [24.48, 118.09] }, { name: '示範牛肉麵(已歇業)' }, { name: '示範蛋糕' }, { name: '示範月子餐', kinds: ['餐廳'] }, { name: '示範機場貴賓室' }, { kinds: ['咖啡店'], said: [] }] as Partial<Entry>[]) assert.equal(placeFrom(shop(o), '2027-01-05'), null, JSON.stringify(o));
  assert.equal(placeFrom(shop({ name: '示範燒仙草', said: [] }), '2027-01-05'), null, 'only sweets');
  assert.ok(placeFrom(shop({ name: '示範燒仙草 米糕', said: [] }), '2027-01-05') && placeFrom(shop({ name: '示範燒仙草' }), '2027-01-05'), 'sweets, and a meal too');
  assert.ok(placeFrom(shop({ name: '阿月子油飯' }), '2027-01-05'), 'a cook called 阿月子');
  assert.ok(placeFrom(shop({ name: '示範小館', kinds: ['咖啡店', '餐廳'], said: [['燉飯', 20]] }), '2027-01-05'), 'a café people eat rice at');
});

test('what it sells, mainly is, and is known for', () => {
  const s = placeFrom(shop(), '2027-01-05')!;
  assert.deepEqual([s.g, s.k, s.r], ['noodle', ['牛肉麵', '滷味'], [1, 200]]);
  assert.equal(groupOf('示範蔬食火鍋', ['火鍋餐廳'], []), 'veg');
  assert.equal(groupOf('示範小館', ['餐廳', '越南餐廳'], []), 'southeast');
  assert.equal(groupOf('示範小館', ['餐廳'], [['水餃', 8], ['炒飯', 2]]), 'dumpling');
  assert.equal(groupOf('示範小館', ['餐廳'], []), 'other');
  assert.deepEqual(foodsOf([['排隊', 50], ['白飯', 40], ['滷肉飯', 9], ['招牌滷肉飯', 12], ['雞腿', 8], ['酸辣湯', 7], ['水餃', 1]]), ['招牌滷肉飯', '雞腿', '酸辣湯']);
  assert.deepEqual(perPerson({ '1-200': 4, '200-400': 4 }), [1, 400]);
});

test('names lose what owners add for the search, and nothing else', () => {
  for (const [was, now] of [['示範麵館 | 必吃美食 |', '示範麵館'], ['示範小館(每週一公休)', '示範小館'], ['🔥示範鍋物🔥', '示範鍋物'], ['示範牛肉麵(中山店)', '示範牛肉麵(中山店)'], ['Demo Diner 示範店', 'Demo Diner 示範店'], ['示範便當 元旦連假休息', '示範便當'], ['示範炒飯(市話 00-0000000)', '示範炒飯'], ['示範素食店00-0000000負責人王示範', '示範素食店'], ['示範飯 官方LINE: @000demo', '示範飯'], ['示範早午餐/早餐/蛋餅/麵', '示範早午餐'], ['1/2-1/3店休 示範麵店', '示範麵店'], ['示範@麻辣小火鍋', '示範@麻辣小火鍋'], ['示範牛肉麵(中華店)休假時間依官網公佈', '示範牛肉麵(中華店)']]) assert.equal(cleanName(was), now);
});

test('a round: one answer brings all its shops up to date, and a missing one goes the second week', () => {
  const at = (id: string, on = '2026-12-29', more = {}) => ({ ...placeFrom(shop({ id }), on)!, ...more });
  const r = new Round([at('a'), at('b'), at('c'), at('d', '2026-12-22', { miss: 1 })], '2027-01-05');
  r.answer('a', [shop({ id: 'a', said: [] }), shop({ id: 'b', closed: true }), shop({ id: 'new' }), shop({ id: 'small', reviews: 2 })]);
  assert.deepEqual([...r.shops.keys()], ['a', 'c', 'd', 'new']);
  assert.equal(r.shops.get('a')!.on, '2027-01-05');
  assert.deepEqual(r.shops.get('a')!.k, ['牛肉麵', '滷味'], 'a list says nothing of reviews: what is known stands');
  r.answer('c', []);
  r.answer('d', []);
  assert.equal(r.shops.get('c')!.miss, 1);
  assert.equal(r.shops.has('d'), false);
  r.answer('c', [shop({ id: 'c' })]);
  assert.equal(r.shops.get('c')!.miss, undefined);
  assert.equal(r.wrong(3), '');
  assert.match(r.wrong(40), /only 3 of 40/);
  assert.match(new Round([], '2027-01-05').wrong(4), /no answers/);
});

test('a canteen, a caterer, a frozen-food seller or a whole night market is not a shop to send anyone to', () => {
  for (const n of ['示範市政府員工餐廳', '示範團膳', '示範中央廚房', '示範晚餐宅配', '示範食品有限公司', '示範夜市']) assert.equal(servesMeals(n, ['餐廳'], []), false, n);
  for (const n of ['示範員工食堂', '示範便當、團膳', '示範滷味-宅配', '示範雞排示範夜市店', '示範漢堡黃昏市場']) assert.equal(servesMeals(n, ['餐廳'], []), true, n);
});

test('a shop found again keeps its delivery pages', () => {
  const o: [string, string] = ['', 'ab12/shi-fan'], was = { ...placeFrom(shop(), '2027-01-05')!, o };
  assert.deepEqual(placeFrom(shop(), '2027-01-12', was)!.o, o);
});

test('an area file gives back what went in', () => {
  const a = placeFrom(shop(), '2027-01-05')!, b = placeFrom(shop({ id: 'bbb', spent: {}, said: [] }), '2027-01-05')!;
  const bare = ({ on: _, ...s }: typeof a) => s;
  assert.deepEqual(unpack(JSON.parse(JSON.stringify(pack([a, b])))), [bare(a), bare(b)]);
  const { at, g, ...before } = pack([a]);
  assert.throws(() => unpack(before as any), /another shape/);
  const c = placeFrom(shop({ id: 'ccc', stars: 4.6 }), '2027-01-05')!;
  assert.deepEqual(unpack(JSON.parse(JSON.stringify(pack([a, c, b])))), [bare(a), bare(c), bare(b)]);
});
