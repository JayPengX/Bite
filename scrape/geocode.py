"""Puts each shop on the map from its own address: the door itself when the
house-number file has it, else the nearest door on the same street within 10
numbers, else a place of the map's own at that door or of that very name in
the same county, else the middle of a few businesses beside it on the same street
(the file has no 宜蘭縣, 南投縣 or 嘉義市). An address that could be two places is
left out, never guessed.

    python scrape/geocode.py    .cache/<source>.jsonl -> .cache/geo.json
    python scrape/geocode.py --check    how far off the last way is, where the door is known
"""
import json
import math
import os
import sys

import duckdb

from address import COUNTIES, name_key, parse

rows, shops = [], {}
for src in ('ichef', 'dudoo', 'iding', 'quickclick'):
    if os.path.exists(f'.cache/{src}.jsonl'):
        for line in open(f'.cache/{src}.jsonl'):
            s = json.loads(line)
            if s.get('menu'):
                shops[f"{src}:{s['id']}"] = {'id': f"{src}:{s['id']}", 'name': s['name'], 'address': s['address']}
shops = list(shops.values())
for r in shops:
    p = parse(r.get('address'))
    if p:
        rows.append((r['id'], *p))

db = duckdb.connect()
db.execute("SET memory_limit='6GB'")
db.execute('CREATE TABLE want(id VARCHAR, county VARCHAR, district VARCHAR, street VARCHAR, num INT, sub INT)')
db.executemany('INSERT INTO want VALUES (?,?,?,?,?,?)', rows)
wide = '０１２３４５６７８９台'
thin = '0123456789臺'
db.execute(f"""
CREATE TABLE door AS
SELECT county, district, street, num, sub, avg(x) x, avg(y) y, max(x)-min(x) dx, max(y)-min(y) dy FROM (
  SELECT address_levels[1].value county, address_levels[2].value district,
         translate(replace(street, ' ', ''), '{wide}', '{thin}') street,
         TRY_CAST(regexp_extract(translate(number, '{wide}', '{thin}'), '\\d+') AS INT) num,
         coalesce(TRY_CAST(nullif(regexp_extract(translate(coalesce(number,'') || coalesce(unit,''), '{wide}', '{thin}'), '^\\d+號?之(\\d+)', 1), '') AS INT), 0) sub,
         x, y
  FROM '.cache/addresses.parquet' WHERE country = 'TW')
WHERE num IS NOT NULL AND street IN (SELECT DISTINCT street FROM want)
GROUP BY ALL""")
found = db.execute("""
WITH hit AS (
  SELECT w.id, d.x, d.y, d.county, d.district, abs(d.num - w.num) off, (d.sub <> w.sub)::INT other
  FROM want w JOIN door d ON d.street = w.street AND abs(d.num - w.num) <= 10
   AND (w.county IS NULL OR w.county = d.county) AND (w.district IS NULL OR w.district[:-2] = d.district[:-2])
  WHERE d.dx < 0.004 AND d.dy < 0.004),
best AS (SELECT *, min(off * 2 + other) OVER (PARTITION BY id) low FROM hit)
SELECT id, avg(x), avg(y), max(x) - min(x), max(y) - min(y), min(off), min(county), min(district)
FROM best WHERE off * 2 + other = low GROUP BY id""").fetchall()
geo = {}
for i, x, y, dx, dy, off, county, district in found:
    if dx < 0.004 and dy < 0.004:
        geo[i] = [round(y, 5), round(x, 5), int(off), county + district]
doors = len(geo)

# The places: by their door, then by their name.
left = {r['id']: r for r in shops if r['id'] not in geo}
at = {r[0]: r[1:] for r in rows if r[0] in left}
by_door, by_name = {}, {}
for name, text, locality, x, y in db.execute("""SELECT names.primary, addresses[1].freeform, addresses[1].locality, x, y
  FROM '.cache/places.parquet' WHERE addresses[1].country = 'TW' AND taxonomy.hierarchy[1] = 'food_and_drink'""").fetchall():
    where = f'{locality or ""}{text or ""}'.replace('台', '臺')
    county = next((c for c in COUNTIES if c[:2] in where), None)
    p = parse(text)
    if p:
        by_door.setdefault((p[2], p[3]), []).append((p[0] or county, x, y))
    by_name.setdefault(name_key(name), []).append((county, x, y))


def one(found, county):
    found = [f for f in found if f[0] == county] if county else found
    xs, ys = [f[1] for f in found], [f[2] for f in found]
    if found and max(xs) - min(xs) < 0.004 and max(ys) - min(ys) < 0.004:
        return round(sum(ys) / len(ys), 5), round(sum(xs) / len(xs), 5)


# Any business on the same street with a door number near it. One pin of theirs
# may be wrong, so a few must agree, near the middle of the right district.
centre = {}
for name, where, lat, lng, kind in json.load(open('.cache/spots.json')):
    if kind == 'district':
        centre.setdefault(name, []).append((where[:3], lat, lng))
middles = [(name, lat, lng) for name, all in centre.items() for _, lat, lng in all]
wanted = {r[3] for r in rows}
along = {}
for text, locality, x, y in db.execute("""SELECT addresses[1].freeform, addresses[1].locality, x, y FROM '.cache/places.parquet'
  WHERE addresses[1].country = 'TW' AND addresses[1].freeform IS NOT NULL AND confidence > 0.3""").fetchall():
    p = parse(text)
    if p and p[2] in wanted:
        # Every town has a 中正路: the district it says, else the one whose middle is nearest.
        said = p[1] or (locality or '').replace('台', '臺')
        town = said if said in centre else min(middles, key=lambda c: (c[1] - y) ** 2 + (c[2] - x) ** 2)[0]
        # 嘉義市 is small and its addresses often leave out 東區 or 西區.
        if 23.43 < y < 23.52 and 120.38 < x < 120.51 and town in ('東區', '西區'):
            town = '嘉義市'
        along.setdefault((town, p[2]), []).append((p[3], x, y))


def beside(county, district, street, num):
    if county == '嘉義市':
        district = county
    mid = [c for c in centre.get(district, []) if not county or c[0] == county]
    if len(mid) != 1:
        return None
    _, lat, lng = mid[0]
    seen = sorted((abs(n - num) + (n - num) % 2 * 4, x, y) for n, x, y in along.get((district, street), [])
                  if abs(n - num) <= 40 and abs(y - lat) < 0.08 and abs(x - lng) < 0.09)
    for size in (7, 5, 3):
        near = seen[:size]
        if len(near) < 3:
            return None
        x, y = (sorted(v[k] for v in near)[len(near) // 2] for k in (1, 2))
        if sum(abs(v[1] - x) < 0.0025 and abs(v[2] - y) < 0.0025 for v in near) * 3 >= len(near) * 2:
            return round(y, 5), round(x, 5)
    return None


if '--check' in sys.argv:
    # How far off is the last way, where the door itself is known?
    off = []
    for i, *where, _ in rows:
        if i in geo and geo[i][2] == 0:
            spot = beside(*where)
            off.append(math.hypot((spot[0] - geo[i][0]) * 110_600, (spot[1] - geo[i][1]) * 101_500) if spot else None)
    got = sorted(o for o in off if o is not None)
    print(f'{len(got)} of {len(off)} placed; half within {got[len(got) // 2]:.0f} m, 90% within {got[len(got) * 9 // 10]:.0f} m, {sum(o > 500 for o in got)} over 500 m')
    sys.exit()

for i, r in left.items():
    text = (r.get('address') or '').replace('台', '臺')
    county = next((c for c in COUNTIES if c in text), None)
    spot = one(by_door.get((at[i][2], at[i][3]), []), county) if i in at and county else None
    key = name_key(r.get('name'))
    if not spot and county and len(key) >= 3:
        spot = one(by_name.get(key, []), county)
    if not spot and i in at:
        spot = beside(*at[i][:4])
        county = county or next((c[0] for c in centre.get(at[i][1], [])), None)
    if spot:
        d = at[i][1] if i in at and at[i][1] else ''
        geo[i] = [*spot, 0, county + d]
json.dump(geo, open('.cache/geo.json', 'w'), ensure_ascii=False)
print(f'{len(rows)} addresses read, {len(geo)} on the map, {doors} by house number, {len(geo) - doors} by the places')
