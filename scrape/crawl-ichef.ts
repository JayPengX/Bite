// node scrape/crawl-ichef.ts [--minutes 110] [--limit n]: reads every shop not
// yet read this round, a line each into .cache/ichef.jsonl, so it can stop and
// carry on. Shuffled the same way each time: any part of it is a fair sample.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { http, readShop, sitemap } from './sources/ichef.ts';

const arg = (k: string, d: number) => Number(process.argv[process.argv.indexOf(`--${k}`) + 1] || d) || d;
const until = Date.now() + (process.argv.includes('--minutes') ? arg('minutes', 110) : 110) * 60_000;
const limit = process.argv.includes('--limit') ? arg('limit', 1e9) : 1e9;
const FILE = '.cache/ichef.jsonl';
mkdirSync('.cache', { recursive: true });
const have = new Set(existsSync(FILE) ? readFileSync(FILE, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l).id) : []);
const h = http();
const key = (s: string) => createHash('sha1').update(s).digest('hex');
const all = (await sitemap(h)).sort((a, b) => (key(a) < key(b) ? -1 : 1));
const todo = all.filter(id => !have.has(id)).slice(0, limit);
const today = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
console.log(`${all.length} shops, ${have.size} read, ${todo.length} to go`);
let n = 0, bad = 0;
for (const id of todo) {
  if (Date.now() > until) break;
  const s = await readShop(h, id, today);
  if (h.stopped) { console.log(`stopped: ${h.stopped}`); break; }
  if (!s) { if (++bad > 200) { console.log('too many failures'); break; } continue; }
  appendFileSync(FILE, JSON.stringify(s) + '\n');
  if (++n % 500 === 0) console.log(new Date().toISOString().slice(11, 19), n, 'read', bad, 'failed');
}
console.log(`done: ${n} read, ${bad} failed`);
