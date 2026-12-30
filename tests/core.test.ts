import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare } from '../src/core/compare.ts';
import { fits, gather, loosen, START, type Want } from '../src/core/filter.ts';
import { inTaiwan, metres, tilesAround } from '../src/core/geo.ts';
import { openAt, servedAt, taiwan } from '../src/core/hours.ts';
import { fresh, pick, show } from '../src/core/pick.ts';
import { search } from '../src/core/search.ts';
import { TAG, tagsOf } from '../src/core/tags.ts';
import type { ChainMenu, Dish, Shop } from '../src/core/types.ts';
import { lately, read } from '../src/store.ts';

const AT: [number, number] = [25.0478, 121.517];
const noon = taiwan(new Date('2026-01-07T04:00:00Z')); // Wednesday, 12:00
const dish = (n: string, p: number, more: Partial<Dish> = {}): Dish => ({ n, p, s: 'rice', t: tagsOf(n), ...more });
const shop = (id: string, north: number, menu: Dish[], more: Partial<Shop> = {}): Shop => ({ id, n: id, at: [AT[0] + north / 110_574, AT[1]], on: '2026-01-05', src: 'x', menu, ...more });
const pool = (shops: Shop[], chains: ChainMenu[] = []) => gather(shops, new Map(chains.map(c => [c.id, c])), new Map([['x', 'https://order.example.com']]), AT, 4000, noon);
const kept = (shops: Shop[], w: Partial<Want>, chains: ChainMenu[] = []) => pool(shops, chains).offers.filter(o => fits(o, { ...START, ...w })).map(o => o.dish.n);

test('the budget: at the edge is in, over it and any old price are out', () => {
  const s = [shop('a', 100, [dish('甲飯', 100), dish('乙飯', 101)]), shop('b', 100, [dish('丙飯', 50)], { on: '2025-09-01' })];
  assert.deepEqual(kept(s, { budget: 100 }), ['甲飯']);
  assert.deepEqual(kept(s, {}), ['甲飯', '乙飯', '丙飯']);
  assert.ok(pool(s).offers.find(o => o.dish.n === '丙飯')!.old);
});

test('distance, closed shops, and how to eat', () => {
  const s = [
    shop('near', 900, [dish('近飯', 100)], { m: { out: 1 } }), shop('far', 1100, [dish('遠飯', 100)]),
    shop('shut', 100, [dish('休飯', 100)], { h: [{ days: [3], start: '17:00', end: '21:00' }], m: { in: 0, del: 1 } })
  ];
  assert.deepEqual(kept(s, {}), ['近飯']);
  assert.deepEqual(kept(s, { radius: 2000, closed: true }), ['近飯', '遠飯', '休飯']);
  assert.deepEqual(kept(s, { radius: 2000, closed: true, mode: 'in' }), ['近飯', '遠飯']);
  assert.deepEqual(kept(s, { radius: 2000, closed: true, mode: 'del' }), ['休飯']);
});

test('a shop closing in minutes is not offered', () => {
  const s = (end: string) => [shop('a', 100, [dish('甲飯', 100)], { h: [{ days: [3], start: '08:00', end }] })];
  assert.deepEqual(kept(s('12:19'), {}), []);
  assert.deepEqual(kept(s('12:20'), {}), ['甲飯']);
  assert.deepEqual(kept(s('12:19'), { closed: true }), ['甲飯']);
});

test('a shop away until a date is closed until it has passed', () => {
  const s = (x: string) => [shop('a', 100, [dish('甲飯', 100)], { x, h: [{ days: [3], start: '08:00', end: '20:00' }] })];
  assert.deepEqual(kept(s('2026-01-07'), {}), []);
  assert.deepEqual(kept(s('2026-01-06'), {}), ['甲飯']);
});

test('avoiding a meat hides what names it and what does not say', () => {
  const s = [shop('a', 100, [dish('紅燒牛肉麵', 100), dish('牛奶鍋燒麵', 100), dish('雞腿飯', 100), dish('招牌飯', 100), dish('起司蛋餅', 50), dish('素牛肉飯', 90)])];
  assert.deepEqual(kept(s, { avoid: ['beef'] }), ['雞腿飯', '起司蛋餅', '素牛肉飯']);
  assert.deepEqual(kept(s, { avoid: ['spicy'] }).length, 6);
  assert.ok(tagsOf('排骨便當') & TAG.pork);
  assert.ok(!(tagsOf('排骨便當') & TAG.beef));
});

test('hours by Taiwan’s clock: past midnight, split days, unknown', () => {
  const at = (iso: string) => taiwan(new Date(iso));
  const night = [{ days: [3], start: '18:00', end: '02:00' }];
  assert.equal(openAt(night, at('2026-01-07T17:00:00Z')).state, 'open'); // Thursday 01:00
  assert.equal(openAt(night, at('2026-01-07T18:30:00Z')).state, 'closed');
  assert.deepEqual(openAt(night, noon), { state: 'closed', next: '18:00' });
  assert.deepEqual(openAt([{ days: [3], start: '11:00', end: '14:00' }], noon), { state: 'open', until: '14:00', left: 120 });
  assert.equal(openAt([{ days: [1, 2, 3, 4, 5, 6, 7], start: '00:00', end: '00:00' }], noon).state, 'open');
  assert.equal(openAt(undefined, noon).state, 'unknown');
  assert.equal(taiwan(new Date('2026-01-04T17:00:00Z')).day, 1);
});

const chain: ChainMenu = { id: 'c', name: '示範連鎖', kind: 'official', via: '示範連鎖官網', url: 'https://chain.example.com/', menu: [{ ...dish('連鎖飯', 99, { d: 120 }), on: '2026-01-05' }] };

test('a chain speaks once, from its nearest branch', () => {
  const p = pool([shop('c1', 800, [], { chain: 'c', src: 'chain' }), shop('c2', 300, [], { chain: 'c', src: 'chain' })], [chain]);
  assert.deepEqual(p.offers.map(o => [o.shop.id, o.from, o.url]), [['c2', 'chain', 'https://chain.example.com/']]);
});

test('comparing: the same branch’s own two prices only', () => {
  const one = (d: Dish, more: Partial<Shop> = {}) => compare(pool([shop('a', 100, [d], more)]).offers[0]);
  assert.deepEqual(one(dish('甲飯', 100, { d: 130 })), { store: 100, delivery: 130, diff: 30, percent: 30 });
  assert.equal(one(dish('甲飯', 100, { d: 90 }))!.diff, -10);
  assert.equal(one(dish('甲飯', 100)), null);
  assert.equal(one(dish('甲飯', 100, { d: 130, f: 1 })), null);
  assert.equal(one(dish('甲飯', 100, { d: 260 })), null);
  assert.equal(one(dish('甲飯', 100, { d: 130 }), { on: '2025-06-01' }), null);
  assert.equal(compare(pool([shop('c1', 100, [], { chain: 'c' })], [chain]).offers[0]), null);
});

test('rerolls: every dish once, no two alike, then nothing', () => {
  const p = pool([shop('a', 100, [dish('甲飯', 100), dish('乙飯', 100)]), shop('b', 200, [dish('丙飯', 100), dish('甲飯(大)', 120)])]);
  const seen = fresh(), got: string[] = [];
  for (let o; (o = pick(p.offers, seen, noon, 1000)); show(o, seen)) got.push(o.dish.n);
  assert.equal(got.length, 4);
  assert.equal(new Set(got).size, 4);
  // The twin of a dish already shown comes last.
  assert.match(got[3], /^甲飯/);
});

test('a shop with forty dishes is no likelier than one with two', () => {
  const p = pool([shop('big', 100, Array.from({ length: 40 }, (_, i) => dish(`大${i}飯`, 100))), shop('small', 100, [dish('小一飯', 100), dish('小二飯', 100)])]);
  let small = 0;
  for (let i = 0; i < 2000; i++) if (pick(p.offers, fresh(), noon, 1000)!.shop.id === 'small') small++;
  assert.ok(small > 880 && small < 1120, String(small));
});

test('nothing fits: each way out says how many it brings', () => {
  const p = pool([shop('a', 1500, [dish('甲飯', 150)])]);
  const w = { ...START, budget: 200 };
  assert.deepEqual(loosen(p, w, [500, 1000, 2000], [80, 200]).map(l => [l.label, l.count]), [['找到 2 公里內', 1]]);
  assert.deepEqual(loosen(p, { ...w, radius: 2000, budget: 80 }, [500, 1000, 2000], [80, 200]).map(l => l.label), ['預算到 $200']);
});

test('areas: only ones the circle touches, by their corner', () => {
  assert.deepEqual(tilesAround([25.025, 121.525], 1000), ['500_2430']);
  assert.equal(tilesAround([25.0005, 121.5005], 1000).length, 4);
  assert.ok(Math.abs(metres([25, 121.5], [25.01, 121.5]) - 1106) < 3);
});

test('search: 台 or 臺, with or without 車站, best first', () => {
  const spots = [['臺北小巨蛋站', '臺北市松山區', 'metro'], ['臺北站', '臺北市中正區', 'rail'], ['板橋區', '新北市', 'district'], ['板橋站', '新北市板橋區', 'rail']]
    .map(([n, a, k]) => ({ n, a, k, at: AT }));
  assert.equal(search(spots, '台北車站')[0].n, '臺北站');
  assert.equal(search(spots, '板橋')[0].n, '板橋站');
  assert.equal(search(spots, '新北板橋區').length, 0);
  assert.equal(search(spots, '新北市板橋區')[0].n, '板橋區');
  assert.deepEqual(search(spots, '  '), []);
});

test('what is stored is read back safely, and holds no place', () => {
  assert.deepEqual(read('{bad').want, START);
  const s = read(JSON.stringify({ want: { budget: -5, radius: 7, mode: 'x', avoid: ['beef', 3] }, meals: [{ dish: '甲飯', shop: '示範', price: 1, on: '2026-01-05' }, 7] }));
  assert.deepEqual(s.want, { ...START, avoid: ['beef'] });
  assert.equal(s.meals.length, 1);
  assert.deepEqual([...lately(s.meals, '2026-01-07')], ['甲飯']);
  assert.equal(lately(s.meals, '2026-02-07').size, 0);
});

test('a dish keeps its own serving times inside the shop’s', () => {
  const days = [1, 2, 3, 4, 5, 6, 7], shop = openAt([{ days, start: '06:00', end: '20:00' }], noon);
  const w = (start: string, end: string) => servedAt(shop, [{ days, start, end }], noon);
  assert.deepEqual(w('17:00', '20:00'), { state: 'closed', next: '17:00', dish: true });
  const o = w('06:00', '14:00');
  assert.ok(o.state === 'open' && o.until === '14:00' && o.dish);
  assert.deepEqual(servedAt(shop, undefined, noon), shop);
  assert.deepEqual(servedAt({ state: 'closed', next: '11:00' }, [{ days, start: '17:00', end: '20:00' }], noon), { state: 'closed', next: '11:00' });
});

test('金門 and 馬祖 are in Taiwan; the coast across the water is not', () => {
  for (const at of [[25.0478, 121.517], [22.0, 120.75], [22.05, 121.55], [23.57, 119.58], [24.4328, 118.3206], [24.4294, 118.2446], [26.1531, 119.9386], [25.972, 119.9327], [26.3668, 120.4904]]) assert.ok(inTaiwan(at as [number, number]), String(at));
  // 廈門, 大嶝, 泉州, 福州, 平潭, 黃岐
  for (const at of [[24.48, 118.09], [24.56, 118.32], [24.88, 118.6], [26.07, 119.3], [25.5, 119.79], [26.33, 119.88]]) assert.ok(!inTaiwan(at as [number, number]), String(at));
});
