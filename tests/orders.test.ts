import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LISTS, matched, pageName, parts } from '../scrape/orders.ts';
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
  assert.deepEqual(uber(['示範阿明雞排'], [shop('a', '示範阿明雞排(示山)')], spots), { a: '?' }, 'it may be another town’s');
});

test('foodpanda’s names are read by their sound, and a short or foreign one is not enough', () => {
  assert.deepEqual(pageName('panda', 'dcg9/shi-fan-wan-dan-fan-dcg9'), ['shi', 'fan', 'wan', 'dan', 'fan']);
  const pages = ['ab12/a-ming-shan-hai-niu-rou-mian', 'cd34/he-ji-niu-rou-mian', 'ef56/yu-yong-heng'];
  assert.deepEqual([...matched([shop('a', '阿明山海牛肉麵'), shop('b', '何記牛肉麵'), shop('c', '魚バカ')], pages, 'panda')], [['a', pages[0]]]);
});

test('the pages reach the phone with their shop', () => {
  const s = (id: string, o?: [string, string]): Shop => ({ ...shop(id, id), h: [{ days: [6, 7], start: '18:00', end: '02:00' }], g: 'rice', k: [], ...(o ? { o } : {}) });
  const list = [s('a'), s('b', ['', 'ab12/shi-fan'])];
  assert.deepEqual(unpack(JSON.parse(JSON.stringify(pack(list)))), list);
  assert.equal('o' in pack([s('a')]), false);
});

test('the words for food and shop come and go, and what is its own must be the same', () => {
  assert.deepEqual(uber(['示範阿明-炒飯熱炒專賣店'], [shop('a', '示範阿明小吃店')]), { a: '示範阿明-炒飯熱炒專賣店' });
  assert.deepEqual(uber(['示家臭豆腐'], [shop('a', '示家牛肉麵')]), {}, 'a family name and another dish');
  assert.deepEqual(uber(['示範廚房-中山店'], [shop('a', '示範廚房早午餐中山店'), shop('b', '示範廚房 民權店'), shop('c', '示範廚房早午餐 新生店')]), { a: '示範廚房-中山店' });
});

test('a big chain’s page is its branch’s, whatever is written round it', () => {
  assert.deepEqual(uber(['麥當勞-示山民權-mcdonalds-s999', '肯德基kfc甜點專賣店-示山中正店', '肯德基kfc炸雞廚房-示山中正店'], [shop('a', '麥當勞-示山民權餐廳-設有得來速'), shop('b', '肯德基KFC-示山中正餐廳'), shop('c', '麥當勞-示山新生餐廳')]),
    { a: '麥當勞-示山民權-mcdonalds-s999', b: '肯德基kfc甜點專賣店-示山中正店' });
  assert.deepEqual([...matched([shop('a', '麥當勞-示山民權餐廳')], ['ab12/mai-dang-lao-s999-shi-shan-min-quan-dian', 'cd34/mai-dang-lao-huan-le-song-999shi-shan-min-quan-pandago'], 'panda')], [['a', 'ab12/mai-dang-lao-s999-shi-shan-min-quan-dian']]);
});

test('a closed account, a copy or a courier’s page is no place to order', () => {
  assert.deepEqual(uber(['示範阿明牛肉麵-lost', 'duplicate示範阿明牛肉麵', 'do-not-activated-|-示範阿明牛肉麵'], [shop('a', '示範阿明牛肉麵')]), {});
  assert.deepEqual([...matched([shop('a', '阿明山海牛肉麵')], ['ab12/a-ming-shan-hai-niu-rou-mian-pandago'], 'panda')], []);
});

test('Uber Eats’ list is every file its index names, in both of its languages', async t => {
  const at = 'https://www.ubereats.com/', id = (n: number) => `${U}${n}`, loc = (...a: string[]) => a.map(x => `<loc>${at}${x}</loc>`).join('');
  const site: Record<string, string> = {
    'robots.txt': `Sitemap: ${at}sitemap-index-1.xml.gz\nSitemap: ${at}sitemap-store-1-0.xml.gz\n`,
    'sitemap-index-1.xml.gz': loc('sitemap-store-1-0.xml.gz', 'sitemap-store-1-1.xml.gz', 'sitemap-geo-1-0.xml.gz'),
    'sitemap-store-1-0.xml.gz': loc(`tw/store/a/${id(0)}`, `jp/store/x/${id(1)}`),
    'sitemap-store-1-1.xml.gz': loc(`tw-en/store/b/${id(2)}`, `tw-en/store/a/${id(0)}`)
  };
  t.mock.method(globalThis, 'fetch', async (u: string) => (u.slice(at.length) in site ? new Response(site[u.slice(at.length)]) : new Response('', { status: 404 })));
  assert.deepEqual(await LISTS.uber(), [`a/${id(0)}`, `b/${id(2)}`]);
  delete site['sitemap-store-1-1.xml.gz'];
  await assert.rejects(LISTS.uber(), /404/, 'half a list is no list');
});
