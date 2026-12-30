// node scrape/sweep.ts [--minutes 110] [--lanes 16]: every place to eat Google
// Maps shows in Taiwan, block by block, for the ones the open map doesn't have.
// A block too full for one answer is cut in four. A line a search into
// .cache/sweep.jsonl, so it can stop and carry on; crawl.ts gmaps reads them.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { httpFor } from './http.ts';
import { ask, gmaps, nearby } from './sources/gmaps.ts';
import { inTaiwan } from '../src/core/geo.ts';

const flag = (k: string, d: number) => (process.argv.includes(`--${k}`) ? Number(process.argv[process.argv.indexOf(`--${k}`) + 1]) : d);
const until = Date.now() + flag('minutes', 110) * 60_000, lanes = flag('lanes', 16);
const FILE = '.cache/sweep.jsonl', MOST = 200;
// Each word finds what the others don't: a breakfast shop is not a 餐廳 to Google.
const WORDS = ['餐廳', '小吃', '早餐店', '麵店', '便當', '火鍋', '熱炒', '素食'];
// What those leave out, asked only where there is food.
const MORE = ['飯', '牛肉麵', '早午餐', '鹹酥雞', '滷味', '日本料理', '燒烤', '自助餐', '炒飯', '越南料理', '韓式料理', '炸雞', '咖哩', '粥', '海鮮', '羹'];
const SIDE = 0.04, LEAST = 0.0025;

interface Block { q: string; a: number; b: number; side: number }
const key = (x: Block) => `${x.q},${x.a.toFixed(5)},${x.b.toFixed(5)},${x.side}`;
const quarters = (x: Block): Block[] => [-1, 1].flatMap(i => [-1, 1].map(j => ({ ...x, a: x.a + (i * x.side) / 4, b: x.b + (j * x.side) / 4, side: x.side / 2 })));

const done = new Map<string, boolean>(), all = new Set<string>();
if (existsSync(FILE)) for (const l of readFileSync(FILE, 'utf8').split('\n').filter(Boolean)) {
  const r = JSON.parse(l);
  done.set(r.k, r.full);
  for (const n of r.near) all.add(n[0]);
}
// Every block with a place on the map, and the ones around it.
const map: [string, number, number][] = JSON.parse(readFileSync('.cache/food.json', 'utf8'));
const blocks = new Set<string>();
for (const [, a, b] of map) for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) blocks.add(`${Math.floor(a / SIDE) + i},${Math.floor(b / SIDE) + j}`);
// Not the coast across from 金門 and 馬祖.
for (const k of blocks) { const [i, j] = k.split(',').map(Number); if (![0, 0.5, 1].some(x => [0, 0.5, 1].some(y => inTaiwan([(i + x) * SIDE, (j + y) * SIDE])))) blocks.delete(k); }
const fed = new Set(map.map(([, a, b]) => `${Math.floor(a / SIDE)},${Math.floor(b / SIDE)}`).filter(k => blocks.has(k)));
const todo: Block[] = [...WORDS, ...MORE].flatMap(q => [...(MORE.includes(q) ? fed : blocks)].map(k => { const [i, j] = k.split(',').map(Number); return { q, a: (i + 0.5) * SIDE, b: (j + 0.5) * SIDE, side: SIDE }; }));

const h = httpFor({ hosts: gmaps.hosts, gapMs: 50, lanes });
let n = 0, bad = 0, i = 0, busy = 0;
async function worker() {
  while (!h.stopped && Date.now() < until && bad < 200 + n * 0.05) {
    if (i >= todo.length) { if (!busy) return; await new Promise(r => setTimeout(r, 200)); continue; }
    const x = todo[i++], k = key(x);
    let full = done.get(k);
    if (full === undefined) {
      busy++;
      const got = await ask(h, x.q, [x.a, x.b], x.side * 111_000, MOST);
      busy--;
      if (!got) { bad++; continue; }
      const near = nearby(got);
      // Nearest first: when most of the answer is inside the block, there was more to say.
      const inside = near.filter(p => Math.abs(p.at[0] - x.a) < x.side / 2 && Math.abs(p.at[1] - x.b) < x.side / 2).length;
      full = inside > 60 && inside > near.length * 0.35 && x.side > LEAST;
      const fresh = near.filter(p => !all.has(p.fid));
      for (const p of fresh) all.add(p.fid);
      appendFileSync(FILE, JSON.stringify({ k, full, got: near.length, near: fresh.map(p => [p.fid, p.name, ...p.at]) }) + '\n');
      if (++n % 200 === 0) console.log(new Date().toISOString().slice(11, 19), n, 'searches', bad, 'failed', all.size, 'places', todo.length - i, 'to go');
    }
    if (full) todo.push(...quarters(x));
  }
}
await Promise.all(Array.from({ length: lanes }, worker));
if (h.stopped) console.log(`stopped: ${h.stopped}`);
console.log(`sweep done: ${n} searches, ${bad} failed, ${all.size} places, ${todo.length - i} blocks left`);
if (h.stopped && !n) process.exitCode = 1;
