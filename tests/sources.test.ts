import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readBurgerKing, readListing, readLouisa, readMercuries, readSushiro } from '../scrape/chains.ts';
import { daysIn, shutDown, spotOf } from '../scrape/shop.ts';
import { dudooHours, dudooMenu } from '../scrape/sources/dudoo.ts';
import { ichef, ichefHours, servedAt, shopIds } from '../scrape/sources/ichef.ts';
import { idingAway, idingHours, idingMenu, idingOpen, idingShut, throughTheDay } from '../scrape/sources/iding.ts';
import { quickMenu } from '../scrape/sources/quickclick.ts';

test('dudoo: deleted, member-only and till-only lines stay out; sizes stay apart', () => {
  const m = dudooMenu({
    category: [{ category_id: '1', category_name: '飯', deleted: '0', pos_only: '0' }, { category_id: '2', category_name: '舊', deleted: '1' }],
    item: [
      { item_id: '10', item_name: '示範飯', category_id: '1', deleted: '0', pos_only: '0', is_set: '0' },
      { item_id: '11', item_name: '刪掉的', category_id: '1', deleted: '1' },
      { item_id: '12', item_name: '櫃檯用', category_id: '1', deleted: '0', pos_only: '1' },
      { item_id: '13', item_name: '舊菜', category_id: '2', deleted: '0' }
    ],
    price: [
      { item_id: '10', text: '大', price: '90', deleted: '0' }, { item_id: '10', text: '小', price: '70', deleted: '0' },
      { item_id: '10', text: '會員', price: '50', deleted: '0', is_member: '1' }
    ]
  });
  assert.deepEqual(m, [{ name: '飯', items: [{ name: '示範飯(大)', price: 90 }, { name: '示範飯(小)', price: 70 }] }]);
  assert.deepEqual(dudooHours([{ day: 1, startTime: '11:00:00', endTime: '14:00:00' }, { day: 2, startTime: '11:00:00', endTime: '14:00:00' }]), [{ days: [1, 2], start: '11:00', end: '14:00' }]);
});

test('iDing: hidden and platform lines stay out; week ranges are read', () => {
  const m = idingMenu({ data: {
    categories: [{ index: 1, name: '漢堡' }, { index: 2, name: '藏', hidden: true }],
    entrees: [{ name: '示範堡', price: 60, category_index: 1 }, { name: '藏起來', price: 1, category_index: 2 }, { name: '只搭套餐', price: 55, category_index: 1, combo_only: 1 }, { name: '平台用', price: 80, category_index: 1, delivery_platform_item: true }]
  } });
  assert.deepEqual(m, [{ name: '漢堡', items: [{ name: '示範堡', price: 60 }] }]);
  assert.deepEqual(daysIn('週一 ~ 週四'), [1, 2, 3, 4]);
  assert.deepEqual(daysIn('週日'), [7]);
  assert.deepEqual(idingHours([{ weekday: '週一 ~ 週二', hour: ['06:00 ~ 11:00'] }, { weekday: '週日', hour: ['店休'] }]), [{ days: [1, 2], start: '06:00', end: '11:00' }]);
});

test('iDing: a posted holiday counts only while it is on', () => {
  const holiday = [{ type: 'TemporaryHoliday', expire_time: '2026-05-31T15:59:00.000Z' }, { type: 'Other', expire_time: '2027-01-01T00:00:00.000Z' }];
  assert.deepEqual(idingAway({ is_holiday: true, holiday }), { until: '2026-05-31' });
  assert.deepEqual(idingAway({ is_holiday: false, holiday }), {});
});

test('a notice of closing for good is told from a break', () => {
  assert.ok(shutDown('本店將於六月底結束營業，謝謝大家'));
  assert.ok(!shutDown('春節 1/28-2/3 暫停營業'));
  for (const s of ['已歇業', '10/30結束營業', '將於4/30 結束營業！', '營業至3月27日 歇業 謝謝大家', '6/24 最後一天！即將歇業！', '本店已於2月8日結束營業，']) assert.ok(shutDown(s), s);
  for (const s of ['最後點餐時間，為當日結束營業三十分鐘以前', '可於前一天結束營業後送出隔天預訂餐點', '每週一歇業', '颱風停業一天', '21:00結束營業']) assert.ok(!shutDown(s), s);
});

test('QuickClick: products go under their own section', () => {
  assert.deepEqual(quickMenu([{ categoryId: 5, categoryName: '麵' }], [{ productName: '示範麵', productAmount: 80, productCategoryId: 5, isVisibled: 1 }, { productName: '藏', productAmount: 1, productCategoryId: 5, isVisibled: 0 }]),
    [{ name: '麵', items: [{ name: '示範麵', price: 80 }] }]);
});

test('iCHEF: shops from the sitemap, days by name, and a closed or foreign shop is gone', async () => {
  assert.deepEqual(shopIds('<loc>https://shop.ichefpos.com/store/abc_-1/ordering</loc><loc>https://shop.ichefpos.com/store/abc_-1/about</loc>'), ['abc_-1']);
  assert.deepEqual(ichefHours([{ start: '09:30', end: '15:30', weekdays: ['sunday', 'monday'] }]), [{ days: [7, 1], start: '09:30', end: '15:30' }]);
  const shop = (key: string) => ({ restaurant: { accountType: 'ACTIVE', region: { key }, onlineRestaurantInformation: { showPublicWebsite: true, name: '示範餐廳', address: '示範市示範路1號', openingHoursPeriods: [] }, onlineOrderingMenu: { menuHoursSnapshot: [{ categorySnapshotUuids: ['u1'] }] } } });
  const menu = { restaurant: { menu: { categoriesSnapshot: [{ name: '飯', menuItemSnapshot: [{ name: '示範飯', price: 90, menuItemType: 'item' }, { name: '示範套餐', price: 150, menuItemType: 'combo' }] }] } } };
  const h = (key: string) => ({ stopped: null, ask: async (u: string) => ({ state: 'ok' as const, status: 200, url: u, body: JSON.stringify({ data: u.includes('biteStore') ? shop(key) : menu }) }) });
  assert.equal((await ichef.read(h('SG'), 'x', '2026-01-01'))!.gone, true);
  assert.deepEqual((await ichef.read(h('TW'), 'x', '2026-01-01'))!.menu, [{ name: '飯', items: [{ name: '示範飯', price: 90 }, { name: '示範套餐', price: 150, type: 'combo' }] }]);
});

test('chains: each page gives names and whole prices', () => {
  assert.deepEqual(readMercuries('<h3>示範牛肉麵 <sub class="prize">建議售價：185 元</sub></h3>', 'd'), [{ area: '主餐', name: '示範牛肉麵', price: 185, at: 'd' }]);
  assert.deepEqual(readLouisa('<p class="mb0" id="a">示範蛋堡 <span>New</span><br />Egg</p>\n<div> $75</div>', 'd'), [{ area: '輕食', name: '示範蛋堡', price: 75, at: 'd' }]);
  assert.deepEqual(readSushiro('<h2 class="inner-content-title">麵類</h2><p class="sushi-name">示範拉麵</p> <p class="sushi-price">135元</p>', 'd'), [{ area: '麵類', name: '示範拉麵', price: 135, at: 'd' }]);
  assert.deepEqual(readBurgerKing('<div class="px-2 text-center text-lg"> 示範堡 </div><a><div class="m"> 單點 </div> <div> $164 </div></a><a><div class="m"> 套餐 </div><div> $219 </div></a>', 'd').map(l => [l.name, l.price]), [['示範堡', 164], ['示範堡套餐', 219]]);
});

test('the listing site: a price keeps the day it was checked, 起 stays 起, no price is no line', () => {
  const row = (n: string, spec: string, price: string) => `<tr> <td><a href="/b/x/${n}">${n}</a></td> <td class="small muted">${spec}</td> <td class="num">${price}</td> <td class="num">—</td></tr>`;
  const got = readListing(`<strong>最後更新：2026-12-25</strong><div class="menu-group"> <h3>主餐</h3> <table>${row('示範飯', '單點／起', '<span class="price">NT$ 99</span>')}${row('示範麵', '', '<span class="price">NT$ 1,120</span><br><span>2026-07-17 查證</span>')}${row('沒價', '', '—')}</table></div>`);
  assert.deepEqual(got.map(l => [l.name, l.price, l.from, l.at]), [['示範飯', 99, true, '2026-12-25'], ['示範麵', 1120, undefined, '2026-07-17']]);
});

test('a pin outside Taiwan is no pin', () => {
  assert.equal(spotOf('0', '0'), undefined);
  assert.deepEqual(spotOf('25.0000012', '121.5'), [25, 121.5]);
});

test('a shop with every way of ordering switched off is left out', () => {
  const off = [{ weekday: '週一 ~ 週日', hour: ['店休'] }], on = [{ weekday: '週一 ~ 週日', hour: ['06:30 ~ 13:30'] }];
  assert.equal(idingShut({ store: on, to_go: off, dine_in: off }), true);
  assert.equal(idingShut({ store: on, to_go: on, dine_in: off }), false);
  assert.equal(idingShut({ store: on, delivery: on }), false);
  assert.equal(idingShut({ store: on }), false);
});

test('a menu that changes through the day is read at each part of it', async () => {
  const dish = (name: string) => ({ name, items: [{ name: `${name}飯`, price: 90 }] });
  const all = [1, 2, 3, 4, 5, 6, 7], hours = [{ days: all, start: '06:00', end: '14:00' }, { days: all, start: '17:00', end: '20:00' }];
  const asked: string[] = [];
  const got = await throughTheDay(hours, 3, async t => { asked.push(t); return [...(t < '14:00' ? [dish('早')] : []), ...(t >= '10:30' ? [dish('麵')] : [])]; });
  assert.deepEqual(got!.map(c => [c.name, c.h!.map(h => `${h.start}-${h.end}`)]), [['早', ['06:00-14:00']], ['麵', ['10:30-14:00', '17:00-20:00']]]);
  assert.ok(asked.length < 14);
  // One menu all day says nothing about when.
  assert.equal((await throughTheDay(hours, 3, async () => [dish('早')]))![0].h, undefined);
  assert.equal(await throughTheDay(hours, 3, async () => null), null);
});

test('door hours never set give way to the takeaway hours', () => {
  const row = (...hour: string[]) => [{ weekday: '週一 ~ 週日', hour }];
  assert.deepEqual(idingOpen({ store: row('00:00 ~ 23:59'), to_go: row('07:00 ~ 13:30') }).map(h => h.start), ['07:00']);
  assert.deepEqual(idingOpen({ store: row('06:00 ~ 19:00'), to_go: row('07:00 ~ 13:30') }).map(h => h.start), ['06:00']);
  assert.deepEqual(idingOpen({ store: row('00:00 ~ 23:59'), to_go: row('00:00 ~ 23:59') }).map(h => h.start), ['00:00']);
});

test('iCHEF’s menus say when each part is served', () => {
  const m = servedAt([{ startTime: '11:00:00', endTime: '14:00:00', weekdays: ['MONDAY'], categorySnapshotUuids: ['a'] }, { startTime: '17:00', endTime: '20:00', weekdays: ['MONDAY'], categorySnapshotUuids: ['a', 'b'] }]);
  assert.deepEqual(m.get('a')!.map(h => h.start), ['11:00', '17:00']);
  assert.deepEqual(m.get('b'), [{ days: [1], start: '17:00', end: '20:00' }]);
});
