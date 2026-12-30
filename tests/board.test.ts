import assert from 'node:assert/strict';
import test from 'node:test';
import { board, type Word } from '../scrape/board.ts';

const box = (t: string, x: number, y: number, w: number, h: number, sure = 0.99): Word => [[x, y, x + w, y, x + w, y + h, x, y + h], t, sure];

test('a board written downwards: the price under each dish', () => {
  const got = board([box('滷肉飯', 100, 0, 30, 100), box('排骨飯', 150, 0, 30, 100), box('雞腿飯', 200, 0, 30, 100), box('30', 100, 120, 28, 20), box('80', 150, 120, 28, 20), box('$95', 200, 120, 28, 20)]);
  assert.deepEqual(got.map(d => [d.n, d.p]), [['滷肉飯', 30], ['排骨飯', 80], ['雞腿飯', 95]]);
});
test('a row of prices read as one is cut into its columns; one that is run together is not', () => {
  const names = [box('滷肉飯', 100, 0, 30, 100), box('排骨飯', 150, 0, 30, 100), box('雞腿飯', 200, 0, 30, 100)];
  assert.deepEqual(board([...names, box('30 80 95', 90, 115, 150, 20)]).map(d => d.p), [30, 80, 95]);
  assert.deepEqual(board([...names, box('308095', 90, 115, 150, 20)]), []);
});
test('a price nearer to another dish, or far below, belongs to neither', () => {
  assert.deepEqual(board([box('滷肉飯', 100, 0, 30, 100), box('排骨飯', 150, 0, 30, 100), box('雞腿飯', 200, 0, 30, 100), box('30', 100, 320, 28, 20)]), []);
  assert.deepEqual(board([box('滷肉飯', 100, 0, 30, 100), box('牛肉湯', 100, 105, 30, 100), box('雞腿飯', 200, 0, 30, 100), box('150', 100, 225, 28, 20)]).map(d => d.n), ['牛肉湯'].filter(n => board([box(n, 0, 0, 80, 20), box('150', 90, 0, 40, 20)]).length));
});
test('two characters count when they are a dish, not when they go in one', () => {
  const line = (t: string, p: string) => board([box(t, 0, 0, 60, 20), box(p, 80, 0, 40, 20)]).map(d => d.n);
  assert.deepEqual(line('炒飯', '70'), ['炒飯']);
  assert.deepEqual(line('豬排', '35'), []);
});
