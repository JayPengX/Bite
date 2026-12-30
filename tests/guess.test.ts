import assert from 'node:assert/strict';
import test from 'node:test';
import { snacksOf } from '../scrape/build.ts';
import { core, Prices, Spends, type Priced } from '../scrape/guess.ts';
import type { Place } from '../scrape/said.ts';
import { fits, gather, START } from '../src/core/filter.ts';
import type { Tile } from '../src/core/types.ts';
import { unpack } from '../src/data.ts';

const HERE: [number, number] = [24.0, 121.0];
const noodles = (n: number, p: (i: number) => number, at = HERE): Priced[] =>
  Array.from({ length: n }, (_, i) => ({ n: '牛肉麵', s: 'noodle' as const, k: { shop: `示範${at[0]}-${i}`, at: [at[0] + i / 10_000, at[1]] as [number, number], p: p(i) } }));

test('a guess is a range from the same dish near by, not from across the island', () => {
  const prices = new Prices([...noodles(45, i => 120 + (i % 5) * 10), ...noodles(45, () => 300, [25.0, 121.5])]);
  const g = prices.guess('牛肉麵', 'x', HERE)!;
  assert.ok(g.lo >= 110 && g.hi <= 165, JSON.stringify(g));
  // A longer name goes by the plain dish in it.
  assert.equal(core('招牌紅燒牛肉麵').endsWith('牛肉麵'), true);
});
test('too few prices, or prices all over the place, are no guess', () => {
  assert.equal(new Prices(noodles(8, () => 100)).guess('牛肉麵', 'x', HERE), null);
  assert.equal(new Prices(noodles(40, i => (i % 2 ? 60 : 400))).guess('牛肉麵', 'x', HERE), null);
  assert.equal(new Prices(noodles(40, () => 100)).guess('披薩', 'x', HERE), null);
});
test("a shop's own price never helps to guess it", () => {
  const all = noodles(13, () => 100);
  assert.ok(new Prices(all).guess('牛肉麵', 'x', HERE));
  assert.equal(new Prices(all.slice(1)).guess('牛肉麵', all[1].k.shop, HERE), null);
});
test('only the kind of food known: what that style costs near by', () => {
  const prices = new Prices(noodles(40, () => 100));
  assert.equal(prices.guess('某種料理', 'x', HERE), null);
  assert.ok(prices.guess('某種料理', 'x', HERE, undefined, 'noodle'));
});
test('spend is borrowed only where most agree', () => {
  const place = (i: number, r?: [number, number]): Place => ({ c: `p${i}`, n: `示範${i}`, at: [24 + i / 10_000, 121], on: '2026-12-30', ...(r ? { r } : {}), d: [{ n: '麵', s: 'noodle', v: -1 }] });
  const most = Array.from({ length: 30 }, (_, i) => place(i, i % 5 ? [1, 200] : [200, 400]));
  assert.deepEqual(new Spends(most).spend(place(99)), [1, 200]);
  const split = Array.from({ length: 30 }, (_, i) => place(i, [[1, 200], [200, 400], [400, 600]][i % 3] as [number, number]));
  assert.equal(new Spends(split).spend(place(99)), null);
});

test('on the phone a guess stays a guess', () => {
  const tile: Tile = {
    shops: [], d: [['牛肉麵', 'noodle', 0]], on: ['2026-12-30', '2026-10'], g: [[100, 150]],
    p: [['甲麵', 24, 121, '1a', 0, -1, 0, 0, 5, 0, -2], ['乙麵', 24, 121, '1b', 0, -1, [1, 200, 1], 0, 5, 0, -1], ['丙麵', 24, 121, '1c', 0, -1, [1, 200], 0, -3, 130, 1], ['丁麵', 24, 121, '1d', 0, -1, [1, 200], 0, 5, 0, -1]]
  };
  const [a, b, c, d] = unpack(tile);
  assert.deepEqual([a.menu![0].p, a.menu![0].g], [0, [100, 150]]);
  assert.deepEqual([b.r, b.e, c.r, c.e], [[1, 200], 1, [1, 200], undefined]);
  assert.deepEqual([c.menu![0].p, c.menu![0].on, c.menu![0].g], [130, '2026-10', undefined]);
  const { offers } = gather([a, b, c, d], new Map(), new Map(), HERE, 1000, { date: '2026-12-30', day: 3, min: 720 });
  const names = (w: object) => offers.filter(o => fits(o, { ...START, ...w })).map(o => o.shop.n);
  // "Real prices only" leaves every guess out.
  assert.deepEqual(names({ priced: true }), ['丙麵']);
  // The top of the guess has to fit; a borrowed spend is never good enough for a budget.
  assert.deepEqual(names({ budget: 140 }), ['丙麵']);
  assert.deepEqual(names({ budget: 200 }), ['甲麵', '丙麵', '丁麵']);
});

test('a snack on a menu gives its price; an extra or the delivery list does not', () => {
  const menu = [{ name: '小點', items: [{ name: '蔥抓餅', price: 40 }, { name: '加蛋', price: 10 }, { name: '臭豆腐', price: 65 }] }, { name: 'Uber Eats 外送', items: [{ name: '蘿蔔糕', price: 60 }] }];
  const got = snacksOf({ id: '1', at: '2026-12-30', url: 'https://example.com', name: '示範小吃', menu } as never, 'x:1', HERE);
  assert.ok(got.every(([n]) => ['蔥抓餅', '臭豆腐'].includes(n)) && got.length > 0, JSON.stringify(got));
});
