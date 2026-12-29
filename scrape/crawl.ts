// node scrape/crawl.ts <source> [--minutes 110] [--limit n] [--part 1/4] [--lanes n]
// Reads every shop of one platform not yet read this round, a line each into
// .cache/<source>.jsonl, so it can stop and carry on. The order is shuffled the
// same way each time: any part of it is a fair sample of the whole.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { httpFor } from './http.ts';
import { SOURCES } from './sources/index.ts';

const flag = (k: string) => (process.argv.includes(`--${k}`) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : '');
const src = SOURCES.find(s => s.id === process.argv[2]);
if (!src) throw new Error(`which source? ${SOURCES.map(s => s.id).join(' ')}`);
const until = Date.now() + Number(flag('minutes') || 110) * 60_000;
const limit = Number(flag('limit') || 1e9);
const [part, parts] = (flag('part') || '1/1').split('/').map(Number);

mkdirSync('.cache', { recursive: true });
const file = `.cache/${src.id}.jsonl`;
const have = new Set(existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l).id) : []);
const linked: string[] = existsSync('.cache/links.json') ? JSON.parse(readFileSync('.cache/links.json', 'utf8')) : [];
const lanes = Number(flag('lanes') || src.lanes || 1);
const h = httpFor({ hosts: src.hosts, gapMs: src.gapMs, lanes });
const key = (s: string) => createHash('sha1').update(s).digest('hex');
const all = (await src.list(h, linked)).sort((a, b) => (key(a) < key(b) ? -1 : 1)).filter((_, i) => i % parts === part - 1);
const todo = all.filter(id => !have.has(id)).slice(0, limit);
const today = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
console.log(`${src.id}: ${all.length} shops, ${have.size} read, ${todo.length} to go`);
let n = 0, bad = 0, i = 0, stop = '';
async function worker() {
  while (!stop && i < todo.length && Date.now() < until) {
    const s = await src!.read(h, todo[i++], today);
    if (h.stopped) { stop ||= h.stopped; break; }
    // A run of failures, not a scatter of them, means something is wrong.
    if (!s) { if (++bad > 200 + n * 0.05) stop ||= 'too many failures'; continue; }
    appendFileSync(file, JSON.stringify(s) + '\n');
    if (++n % 500 === 0) console.log(new Date().toISOString().slice(11, 19), n, 'read', bad, 'failed');
  }
}
await Promise.all(Array.from({ length: lanes }, worker));
if (stop) console.log(`stopped: ${stop}`);
console.log(`${src.id} done: ${n} read, ${bad} failed`);
// Nothing at all is the source gone or refusing, not a quiet week.
if (!all.length || (h.stopped && !n)) process.exitCode = 1;
