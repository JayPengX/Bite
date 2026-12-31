import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matched, pageName, parts } from '../scrape/orders.ts';
import { pack } from '../scrape/tiles.ts';
import { unpack, type Shop } from '../src/core/types.ts';

const U = 'abcdefghijklmnopqrstu', at: [number, number] = [25.05, 121.52];
const shop = (id: string, n: string) => ({ id, n, at });
const uber = (names: string[], shops: { id: string; n: string; at: [number, number] }[], spots = [] as any[]) =>
  Object.fromEntries([...matched(shops, names.map((n, i) => `${encodeURIComponent(n)}/${U}${i}`), 'uber', spots)].map(([id, p]) => [id, decodeURIComponent(p.split('/')[0])]));

test('a page is a shop’s when its brand and its branch both agree', () => {
  assert.deepEqual(parts('示範漢堡 (DEMO) 新生店'), { brand: '示範漢堡', branch: '新生店' });
  assert.equal(parts('示範鵝肉 專賣店').branch, '');
  assert.deepEqual(uber(['示範漢堡demo-burger-新生店', '示範漢堡demo-burger-中山店'], [shop('a', '示範漢堡 新生店'), shop('b', '示範漢堡 民權店')]), { a: '示範漢堡demo-burger-新生店' });
});

test('one that could be another shop is a search, and one that isn’t there is nothing', () => {
  assert.deepEqual(uber(['示範阿明牛肉麵'], [shop('a', '示範阿華水餃')]), {});
  assert.deepEqual(uber(['示範阿明牛肉麵', '示範阿明牛肉麵'], [shop('a', '示範阿明牛肉麵')]), { a: '?' }, 'two pages');
  assert.deepEqual(uber(['示範阿明牛肉麵'], [shop('a', '示範阿明牛肉麵'), shop('b', '示範阿明牛肉麵')]), { a: '?', b: '?' }, 'two shops');
  assert.deepEqual(uber(['牛肉麵店'], [shop('a', '牛肉麵店')]), {}, 'a name that only says what it sells');
  assert.deepEqual(uber(['示範阿明牛肉麵'], [shop('a', '示範阿明牛肉麵')]), { a: '示範阿明牛肉麵' });
});

test('a page that adds the town is the shop’s only near that town', () => {
  const spots = (p: [number, number]) => [{ n: '示山區', a: '', at: p, k: 'district' }];
  assert.deepEqual(uber(['阿明烏醋麵-示山店'], [shop('a', '阿明烏醋麵')], spots([25.06, 121.52])), { a: '阿明烏醋麵-示山店' });
  assert.deepEqual(uber(['阿明烏醋麵-示山店'], [shop('a', '阿明烏醋麵')], spots([24.1, 120.6])), {});
});

test('what the owner adds after the name is dropped, but never a town', () => {
  const spots = [{ n: '示山區', a: '', at, k: 'district' }];
  assert.deepEqual(uber(['示範阿明雞排'], [shop('a', '示範阿明雞排(炸物、飲料)')], spots), { a: '示範阿明雞排' });
  assert.deepEqual(uber(['示範阿明雞排'], [shop('a', '示範阿明雞排(示山)')], spots), {});
});

test('foodpanda’s names are read by their sound, and a short or foreign one is not enough', () => {
  assert.equal(pageName('panda', 'dcg9/shi-fan-wan-dan-fan-dcg9'), 'shifanwandanfan');
  const pages = ['ab12/a-ming-shan-hai-niu-rou-mian', 'cd34/he-ji-niu-rou-mian', 'ef56/yu-yong-heng'];
  assert.deepEqual([...matched([shop('a', '阿明山海牛肉麵'), shop('b', '何記牛肉麵'), shop('c', '魚バカ')], pages, 'panda')], [['a', pages[0]]]);
});

test('the pages reach the phone with their shop', () => {
  const s = (id: string, o?: [string, string]): Shop => ({ ...shop(id, id), h: [], g: 'rice', k: [], ...(o ? { o } : {}) });
  const list = [s('a'), s('b', ['', 'ab12/shi-fan'])];
  assert.deepEqual(unpack(JSON.parse(JSON.stringify(pack(list)))), list);
  assert.equal('o' in pack([s('a')]), false);
});
