import assert from 'node:assert/strict';
import { test } from 'node:test';
import { channelOf, readDish, tidy, neat } from '../scrape/dish.ts';

const kind = (n: string, area: string, p = 120, type?: string) => readDish(n, area, p, type).kind;

test('meals are meals', () => {
  for (const [n, area, p] of [
    ['紅燒牛肉麵', '麵類', 160], ['控肉便當', '便當', 100], ['火腿蛋炒飯', '飯類', 80], ['鮪魚蛋餅', '蛋餅', 55], ['泡菜豬肉鍋', '鍋物', 180],
    ['松露野菇燉飯', '義大利麵/燉飯', 260], ['親子丼', '丼飯', 150], ['卡啦雞腿堡', '漢堡', 75], ['水餃10顆', '餃子', 70], ['超大盛牛肉壽喜麵', '主餐', 195]
  ] as const) assert.equal(kind(n, area, p), 'main', n);
});

test('drinks, sides, desserts, add-ons and shop goods are not', () => {
  for (const [n, area, want] of [
    ['檸檬紅茶', '飲料', 'drink'], ['冰拿鐵', '咖啡', 'drink'], ['珍珠鮮奶茶', '人氣', 'drink'], ['提拉米蘇', '甜點', 'dessert'], ['花生厚片', '吐司', 'dessert'],
    ['薯條', '炸物', 'side'], ['燙青菜', '小菜', 'side'], ['白飯', '主食', 'side'], ['加蛋', '單點', 'extra'], ['加麵', '麵類', 'extra'],
    ['提袋', '其他', 'other'], ['咖啡豆半磅', '商品', 'other'], ['紅燒牛肉麵(冷凍)', '宅配', 'other'], ['兒童咖哩飯', '兒童餐', 'other']
  ] as const) assert.equal(kind(n, area), want, n);
});

test('a table for two or more is not one meal', () => {
  assert.equal(kind('四人套餐', '套餐', 1200), 'share');
  assert.equal(kind('韓式炒飯', '雙人分享餐', 500), 'share');
});

test('a name that does not say what is on the plate is left out', () => {
  for (const n of ['A餐', '5號餐', '主廚特餐', '每日套餐', '鍋燒系列', '便當']) assert.equal(kind(n, '套餐', 150, 'combo'), 'other', n);
});

test('the dish is named without the menu’s numbers, marks and small print', () => {
  const name = (n: string) => readDish(n, '飯類', 120).name;
  assert.equal(name('A1. 打拋豬肉飯'), '打拋豬肉飯');
  assert.equal(name('【新品】椒麻雞飯'), '椒麻雞飯');
  assert.equal(name('外帶-咖哩雞飯'), '咖哩雞飯');
  assert.equal(name('雞腿飯(附例湯、小菜)'), '雞腿飯');
  assert.equal(name('海南雞飯 Hainanese Chicken Rice'), '海南雞飯');
  assert.equal(name('豬肉鍋燒湯泡飯(含蛋)Rice in Soup with Pork & Egg'), '豬肉鍋燒湯泡飯');
  assert.equal(name('起司可樂餅咖哩烏龍麵 チーズコロッケカレーうどん'), '起司可樂餅咖哩烏龍麵');
  assert.equal(name('起司牛五花丼飯/チーズカルビ丼'), '起司牛五花丼飯');
  assert.equal(name('泰式炒河粉(豬肉) ผัดซีอิ๊วหมู'), '泰式炒河粉(豬肉)');
  assert.equal(name('VEGETABLE KORMA 蔬菜咖哩飯'), '蔬菜咖哩飯');
  assert.equal(name('1A_時蔬鮮菇義大利麵'), '時蔬鮮菇義大利麵');
  assert.equal(name('5號餐 無骨雞腿排飯'), '無骨雞腿排飯');
  assert.equal(name('【外】泰式炒泡麵'), '泰式炒泡麵');
  assert.equal(name('[特餐3.]雞排吐司'), '雞排吐司');
  assert.equal(name('椰香咖哩雞飯(蛋改太陽荷包蛋)'), '椰香咖哩雞飯');
  assert.equal(name('Quesadilla-黃金起司烤餅'), 'Quesadilla-黃金起司烤餅');
  assert.equal(name('@番茄蔬菜麵'), '番茄蔬菜麵');
  assert.equal(name('雞肉Taco'), '雞肉Taco');
  assert.equal(name('滷肉飯(大)'), '滷肉飯(大)');
  assert.equal(name('3人份炒飯'), '3人份炒飯');
});

test('a delivery-app list is told from the shop’s own', () => {
  assert.equal(channelOf('雞腿飯', '外送平台區'), 'delivery');
  assert.equal(channelOf('DEL-雞腿飯', '飯'), 'delivery');
  assert.equal(channelOf('外帶-雞腿飯', '飯'), 'takeout');
  assert.equal(channelOf('雞腿飯', '外帶/外送'), 'any');
  assert.equal(channelOf('雞腿飯', '飯'), 'any');
});

test('a phone number in a name is never kept', () => {
  for (const s of ['示範小吃 06-5550000', '示範小吃0900000000', '示範小吃 電話:(02)5555-0000', '示範小吃 02 5555 0000', '示範小吃 0900-000-000'])
    assert.equal(tidy(s), '示範小吃');
  assert.equal(tidy('示範路100號 2樓'), '示範路100號 2樓');
  assert.equal(tidy('雞腿飯 500g 2026'), '雞腿飯 500g 2026');
});

test('a menu code goes, a grade of beef stays, and a name is said once', () => {
  const name = (s: string) => readDish(s, '主餐', 150).name;
  assert.equal(name('S6辣醬豬肉鍋'), '辣醬豬肉鍋');
  assert.equal(name('sp10檳城大骨蝦麵'), '檳城大骨蝦麵');
  assert.equal(name('S03火腿蛋沙拉麵'), '火腿蛋沙拉麵');
  assert.equal(name('A5和牛丼飯'), 'A5和牛丼飯');
  assert.equal(name('M9 和牛牛排飯'), 'M9 和牛牛排飯');
  assert.equal(name('日式炒麵(日式炒麵)'), '日式炒麵');
});

test('a price written into the name comes off it', () => {
  assert.equal(readDish('鮪魚三明治45', '三明治', 45).name, '鮪魚三明治');
  assert.equal(readDish('鮪魚三明治45', '三明治', 60).name, '鮪魚三明治45');
});

test('names are shown without what a form or a photo left hanging', () => {
  for (const [from, to] of [['沙朗+沙朗', '雙份沙朗'], ['八色丼/八色丼', '八色丼'], ['單點)德國香腸堡', '德國香腸堡'], ['素)薑黃炒飯', '薑黃炒飯(素)'], ['辣)豆漿拉麵', '豆漿拉麵(辣)'], ['蚵仔)烘蛋', '蚵仔烘蛋'], ['泰式海陸炒飯)', '泰式海陸炒飯'], ['鵝肉片飯:)', '鵝肉片飯'], ['川味麻辣麵 +', '川味麻辣麵'], ['人份風味小火鍋', '風味小火鍋'], ['海鮮鍋(白蝦/鯛(吳郭魚)', '海鮮鍋(白蝦/鯛(吳郭魚))']]) assert.equal(neat(from), to);
  for (const n of ['牛肉麵', '水餃(10顆)', '起司蛋餅+奶茶', '炒飯/炒麵', '麻辣鍋(素)', 'BLT sandwich']) assert.equal(neat(n), n);
});
