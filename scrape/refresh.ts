// node scrape/refresh.ts [--minutes 240]: asks Google Maps about every shop again,
// the longest unseen first → data/places.ndjson.gz. An answer lists the shops next
// door too, so each question brings up to twenty of them up to date and finds the new ones.
import { pathToFileURL } from 'node:url';
import { HOST, searcher, type Entry } from './google.ts';
import { httpFor } from './http.ts';
import { placeFrom, readPlaces, writePlaces, type Place } from './place.ts';

/** Weeks running a shop may be missing from the answers before it goes. */
const MISSES = 2;

export class Round {
  readonly shops: Map<string, Place>;
  readonly today: string;
  readonly n = { asked: 0, failed: 0, missed: 0, closed: 0, fresh: 0 };
  private gone = new Set<string>();
  constructor(shops: Place[], today: string) {
    this.shops = new Map(shops.map(p => [p.id, p]));
    this.today = today;
  }
  learn(e: Entry) {
    const was = this.shops.get(e.id);
    const now = placeFrom(e, this.today, was);
    if (now) { if (!was) this.n.fresh++; this.shops.set(e.id, now); }
    else if (e.closed && was) { this.n.closed++; this.shops.delete(e.id); }
  }
  /** What an answer to a question about `id` says of it and of everything else in it. */
  answer(id: string, all: Entry[]) {
    this.n.asked++;
    for (const e of all) this.learn(e);
    const s = this.shops.get(id);
    if (!s || s.on === this.today || this.gone.has(id)) return;
    this.gone.add(id);
    this.n.missed++;
    if ((s.miss ?? 0) + 1 >= MISSES) this.shops.delete(id);
    else this.shops.set(id, { ...s, miss: (s.miss ?? 0) + 1 });
  }
  /** Why the round can't be believed, or ''. */
  wrong(before: number): string {
    if (!this.n.asked) return 'no answers at all';
    if (this.n.missed > 200 && this.n.missed > this.n.asked * 0.3) return `${this.n.missed} of ${this.n.asked} shops not found where they were`;
    return this.shops.size < before * 0.85 ? `only ${this.shops.size} of ${before} shops left` : '';
  }
}

async function main() {
  const flag = (k: string, d: number) => (process.argv.includes(`--${k}`) ? Number(process.argv[process.argv.indexOf(`--${k}`) + 1]) : d);
  const until = Date.now() + flag('minutes', 240) * 60_000, lanes = 12;
  const today = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
  const all = readPlaces().sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0)), round = new Round(all, today);
  const h = httpFor({ hosts: [HOST], gapMs: 100, lanes }), ask = searcher(h);
  let i = 0;
  await Promise.all(Array.from({ length: lanes }, async () => {
    while (!h.stopped && Date.now() < until && i < all.length && round.n.failed < 200 + round.n.asked * 0.05) {
      const s = all[i++];
      const now = round.shops.get(s.id);
      if (!now || now.on === today) continue;
      const got = await ask(s.n, s.at);
      if (!got) { round.n.failed++; continue; }
      round.answer(s.id, got);
      if (round.n.asked % 1000 === 0) console.log(new Date().toISOString().slice(11, 19), i, 'of', all.length, round.n);
    }
  }));
  if (h.stopped) console.log(`Google stopped answering: ${h.stopped}`);
  console.log(`${i} of ${all.length} gone through, ${round.shops.size} shops now, ${[...round.shops.values()].filter(s => s.v).length} with stars`, round.n);
  const wrong = round.wrong(all.length);
  if (wrong) { console.error(`not kept: ${wrong}`); process.exitCode = 1; return; }
  writePlaces(round.shops.values());
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
