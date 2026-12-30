import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dishesOf, looksRight, merge, partOfDay, shopFrom } from '../scrape/build.ts';
import { board, type Word } from '../scrape/board.ts';
import { mealsOf, onSign, lastPhoto, mealWord, paidFor, plainly, plated } from '../scrape/said.ts';
import type { Dish, Shop } from '../src/core/types.ts';

const d = (n: string, p: number): Dish => ({ n, p, s: 'rice', t: 0 });
const shop = (id: string, menu: Dish[], on = '2026-01-08'): Shop => ({ id, n: '示範餐廳', at: [25, 121.5], on, src: 'x', menu });
const six = [d('甲飯', 80), d('乙飯', 90), d('丙飯', 100), d('丁飯', 110), d('戊飯', 120), d('己飯', 130)];

test('one price a dish: sizes start from the lower, far-apart prices are left out', () => {
  const got = dishesOf([{ name: '飯', items: [
    { name: '示範雞腿飯', price: 100 }, { name: '示範雞腿飯', price: 120 }, { name: '示範牛肉飯', price: 90 }, { name: '示範牛肉飯', price: 400 }, { name: '示範排骨飯', price: 0 }, { name: '示範魚排飯', price: 99.5 }
  ] }]);
  assert.deepEqual(got.map(x => [x.n, x.p, x.f]), [['示範雞腿飯', 100, 1]]);
});

test('the delivery price goes beside the same dish; delivery-only dishes are left out', () => {
  const got = dishesOf([
    { name: '飯', items: [{ name: '示範雞腿飯', price: 100 }] },
    { name: '外送平台區', items: [{ name: '示範雞腿飯', price: 130 }, { name: '示範鰻魚飯', price: 300 }] }
  ]);
  assert.deepEqual(got.map(x => [x.n, x.p, x.d]), [['示範雞腿飯', 100, 130]]);
});

test('a long menu gives some of every section', () => {
  const many = (a: string, n: number) => ({ name: a, items: Array.from({ length: n }, (_, i) => ({ name: `${a}第${'甲乙丙丁戊己庚辛壬癸'[i % 10]}${'子丑寅卯辰巳'[Math.floor(i / 10)]}味炒飯`, price: 100 })) });
  const got = dishesOf([many('東', 50), many('西', 5)]);
  assert.equal(got.length, 40);
  assert.equal(got.filter(x => x.n.startsWith('西')).length, 5);
});

test('a menu that shrinks or jumps in price does not look right', () => {
  assert.ok(looksRight(six.map(x => ({ ...x, p: x.p + 10 })), six));
  assert.ok(!looksRight(six.slice(0, 1), six));
  assert.ok(!looksRight(six.map(x => ({ ...x, p: x.p * 3 })), six));
});

test('the last good copy stands: held once, kept when unread, let go when gone or old', () => {
  const wild = shop('a', six.map(x => ({ ...x, p: x.p * 3 })), '2026-01-15');
  const first = merge(new Map([['a', wild], ['b', null]]), [shop('a', six), shop('b', six), shop('c', six), shop('d', six, '2025-10-01')], '2026-01-15');
  assert.deepEqual(first.shops.map(s => [s.id, s.menu![0].p, s.held]), [['a', 80, '2026-01-15'], ['c', 80, undefined]]);
  // The next round says the same: it is the new price.
  assert.equal(merge(new Map([['a', wild]]), first.shops, '2026-01-22').shops.find(s => s.id === 'a')!.menu![0].p, 240);
});

test('a shop: no phone, no test shops, and the address beats a far-off pin', () => {
  const read = { id: '1', at: '2026-01-08', url: 'https://order.example.com/store/1', name: '假想餐廳(1/3店休)', address: '示範市示範路1號', spot: [25.1, 121.5] as [number, number], menu: [{ name: '飯', items: [{ name: '示範雞腿飯', price: 100 }] }] };
  const s = shopFrom('x', read, [25, 121.5, 0, '示範市'])!;
  assert.deepEqual([s.n, s.at, s.u], ['假想餐廳', [25, 121.5], '/store/1']);
  for (const name of ['測試店', '假想餐廳(暫停營業)', '假想餐廳 已歇業']) assert.equal(shopFrom('x', { ...read, name }, undefined), null);
  assert.equal(shopFrom('x', { ...read, spot: undefined }, undefined), null);
});

test('a dish served for part of the day says so; a kitchen closing a little early does not', () => {
  const days = [1, 2, 3, 4, 5, 6, 7], w = (start: string, end: string) => [{ days, start, end }];
  assert.equal(partOfDay(w('11:00', '19:30'), w('11:00', '20:00')), undefined);
  assert.deepEqual(partOfDay(w('11:00', '14:00'), w('11:00', '20:00')), w('11:00', '14:00'));
  assert.equal(partOfDay(w('17:00', '02:00'), w('18:00', '01:30')), undefined);
  assert.equal(partOfDay(undefined, w('11:00', '20:00')), undefined);
  const read = (hours: any, lunch: any, dinner: any) => shopFrom('x', { id: '1', at: '2026-01-08', url: 'https://order.example.com/1', name: '甲乙小館', spot: [25, 121.5], hours, menu: [
    { name: '午餐', h: lunch, items: [{ name: '示範雞腿飯', price: 100 }, { name: '示範排骨飯', price: 100 }] },
    { name: '全天', h: dinner, items: [{ name: '示範牛肉麵', price: 150 }, { name: '示範排骨飯', price: 100 }] }
  ] }, undefined)!;
  const s = read(w('11:00', '20:00'), w('11:00', '14:00'), w('11:00', '20:00'));
  assert.deepEqual(s.w, [w('11:00', '14:00')]);
  assert.deepEqual(s.menu!.map(x => [x.n, x.w]), [['示範雞腿飯', 0], ['示範排骨飯', undefined], ['示範牛肉麵', undefined]]);
  // Hours never set: the serving times stand in, or nothing does.
  assert.deepEqual(read(w('00:00', '23:59'), w('11:00', '20:00'), w('11:00', '20:00')).h, w('11:00', '20:00'));
  assert.equal(read(w('00:00', '23:59'), undefined, undefined).h, undefined);
});

test('a photographed menu: a price goes with the dish on its own line', () => {
  const w = (x: number, y: number, len: number, t: string, sure = 0.99, tilt = 0): Word => [[x, y, x + len, y + tilt, x + len, y + 30 + tilt, x, y + 30], t, sure];
  assert.deepEqual(board([w(10, 0, 150, '紅燒牛肉麵'), w(300, 2, 40, '150'), w(10, 60, 150, '榨菜肉絲麵'), w(300, 62, 40, '90'), w(10, 120, 150, '紅茶'), w(300, 122, 40, '25')])
    .map(x => [x.n, x.p]), [['紅燒牛肉麵', 150], ['榨菜肉絲麵', 90]]);
  // Two sizes: the smaller one, and said to be a start.
  assert.deepEqual(board([w(10, 0, 100, '滷肉飯便當'), w(200, 0, 40, '80'), w(300, 0, 40, '100')]).map(x => [x.p, x.f]), [[80, 1]]);
  // An unsure price, one with other words between, and two prices for one dish are left out.
  assert.deepEqual(board([w(10, 0, 100, '蝦仁炒飯'), w(300, 0, 40, '90', 0.8)]), []);
  assert.deepEqual(board([w(10, 0, 100, '蝦仁炒飯'), w(130, 0, 100, '加蛋'), w(300, 0, 40, '10')]), []);
  assert.deepEqual(board([w(10, 0, 100, '蝦仁炒飯'), w(300, 0, 40, '90'), w(10, 90, 100, '蝦仁炒飯'), w(300, 90, 40, '110')]), []);
});

test('a menu photo not read again keeps its prices, for two years', () => {
  const was = { c: 'a', n: '示範麵店', at: [23.5, 120.5] as [number, number], on: '2026-01-01', d: [{ n: '牛肉麵', s: 'noodle' as const, v: -3, p: 120, on: '2025-03' }, { n: '乾麵', s: 'noodle' as const, v: 4 }, { n: '湯麵', s: 'noodle' as const, v: -3, p: 60, on: '2023-01' }] };
  assert.deepEqual(lastPhoto(was, '2026-06-01').map(x => x.n), ['牛肉麵']);
  assert.deepEqual(lastPhoto(undefined, '2026-06-01'), []);
  // The same photo read again and now saying nothing takes its old word back; a newer one that can't be read doesn't.
  const month = lastPhoto(was, '2026-06-01')[0].on!;
  assert.deepEqual(lastPhoto(was, '2026-06-01', new Set([month])), []);
  assert.equal(lastPhoto(was, '2026-06-01', new Set(['2026-05-31'])).length, 1);
});

test('the plainest dishes count, by review and by sign', () => {
  assert.equal(mealWord('炒飯'), 'rice');
  assert.equal(onSign('示範扁食店')[0].n, '扁食');
  assert.equal(onSign('示範鹽水雞')[0].n, '鹽水雞');
});

test('a dish keeps its own name', () => {
  assert.equal(plainly('客家小炒'), '客家小炒');
  assert.equal(plainly('推關東壽喜豬肉鍋'), '關東壽喜豬肉鍋');
  assert.equal(plainly('一碗牛肉麵'), '牛肉麵');
  assert.equal(plainly('滷肉飯小碗'), '滷肉飯');
  assert.equal(plainly('大腸麵線'), '大腸麵線');
  assert.equal(plainly('魯肉飯(大)'), '滷肉飯');
});

test('what a place without a menu serves: reviews, captions, its sign, its kind', () => {
  const seen = { fid: '0x1:0x2', kinds: ['麵店'], reviews: 9, said: [['牛肉麵', 9], ['停車', 5], ['碗', 4]] as [string, number][], spent: {} };
  assert.deepEqual(mealsOf('示範麵館', seen).map(x => [x.n, x.v]), [['牛肉麵', 9], ['麵', 0]].slice(0, 1));
  assert.deepEqual(mealsOf('示範店', { ...seen, said: [] }).map(x => [x.n, x.v]), [['麵', -1]]);
  assert.deepEqual(onSign('示範羊肉麵').map(x => x.n), ['羊肉麵']);
  assert.deepEqual(paidFor([['點了牛肉炒飯', 80, '2026-09'], ['招牌乾麵從', 35, '2026-09'], ['排骨便當', 90, '2020-01']], '2026-12-30').map(x => [x.n, x.p, x.on]), [['牛肉炒飯', 80, '2026-09']]);
  assert.deepEqual(plated(['帶骨紅燒牛肉麵', '示範麵館招牌', '牛肉麵與小菜'], '示範麵館').map(x => x.n), ['帶骨紅燒牛肉麵']);
});
