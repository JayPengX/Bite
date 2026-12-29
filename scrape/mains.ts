// How many main dishes each read shop has, for measure.py.
import { readFileSync } from 'node:fs';
import { readDish } from './dish.ts';

const out: Record<string, number> = {};
for (const line of readFileSync('.cache/ichef.jsonl', 'utf8').split('\n').filter(Boolean)) {
  const s = JSON.parse(line);
  if (s.country !== 'TW' || !s.menu) continue;
  let n = 0;
  for (const c of s.menu) for (const i of c.items) if (i.price > 0 && readDish(i.name, c.name, i.price, i.type).kind === 'main') n++;
  if (n >= 2) out[s.id] = n;
}
console.log(JSON.stringify(out));
