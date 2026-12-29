"""What the map gives Bite: places to start from, the restaurants near you
when no menu is known, and where the chains' branches are.

    python scrape/places.py    -> .cache/spots.json, .cache/food.json, .cache/branches.json
"""
import json
import math
import os
import re

import duckdb

from address import COUNTIES, name_key

db = duckdb.connect()
P, D, I = "'.cache/places.parquet'", "'.cache/divisions.parquet'", "'.cache/infra.parquet'"


def metres(a, b):
    return math.hypot((a[0] - b[0]) * 110_600, (a[1] - b[1]) * 111_300 * math.cos(math.radians(a[0])))


class Near:
    """Points in a coarse grid, to ask what is already close."""

    def __init__(self, step=0.01):
        self.step, self.at = step, {}

    def add(self, spot, value):
        self.at.setdefault((int(spot[0] / self.step), int(spot[1] / self.step)), []).append((spot, value))

    def around(self, spot, r):
        i, j, n = int(spot[0] / self.step), int(spot[1] / self.step), int(r / (self.step * 100_000)) + 1
        for a in range(i - n, i + n + 1):
            for b in range(j - n, j + n + 1):
                for s, v in self.at.get((a, b), []):
                    d = metres(s, spot)
                    if d <= r:
                        yield d, v


# Districts: the real towns and city districts (the house numbers name them; the
# file has none for three counties, whose towns are marked as such), a point each.
real = set(db.execute("SELECT DISTINCT address_levels[1].value, address_levels[2].value FROM '.cache/addresses.parquet' WHERE country = 'TW'").fetchall())
covered = {c for c, _ in real}
districts, seen = [], set()
for name, cls, chain, x, y in db.execute(f"""SELECT names.primary, class, list_transform(hierarchies[1], lambda h: h.name), x, y FROM {D}
    WHERE country = 'TW' AND subtype = 'locality' AND regexp_matches(names.primary, '^.{{1,4}}[區鄉鎮市]$')""").fetchall():
    county = next((c for c in reversed(chain) if c in COUNTIES), None)
    if county and (county, name) not in seen and ((county, name) in real or (county not in covered and (cls in ('town', 'city') or county == '嘉義市'))):
        seen.add((county, name))
        districts.append((name, county, round(y, 4), round(x, 4)))
grid = Near(0.05)
for name, county, lat, lng in districts:
    grid.add((lat, lng), (county, name))


# Which district a spot is in: what the house numbers round it say. The nearest
# district's middle is only for where there are none.
doors = Near(0.01)
for county, name, lat, lng in db.execute("""SELECT mode(address_levels[1].value || '|' || address_levels[2].value) AS town, 0, avg(y), avg(x)
    FROM '.cache/addresses.parquet' WHERE country = 'TW' GROUP BY round(y / 0.002), round(x / 0.002)""").fetchall():
    doors.add((lat, lng), tuple(county.split('|')))


def where(spot):
    votes = {}
    for d, town in doors.around(spot, 700):
        votes[town] = votes.get(town, 0) + 1 / (d + 60) ** 2
    if votes:
        return max(votes, key=votes.get)
    near = min(grid.around(spot, 30_000), default=None)
    return near[1] if near else ('', '')


spots, taken = [], {}


def spot(name, kind, lat, lng, r=900):
    for s in taken.get(name, []):
        if metres(s, (lat, lng)) < r:
            return
    taken.setdefault(name, []).append((lat, lng))
    county, district = where((lat, lng))
    spots.append([name, f'{county}{district}' if county != district else county, round(lat, 4), round(lng, 4), kind])


# High-speed stations share a name with the old station in town, kilometres away.
HSR = {'桃園': (25.0130, 121.2149), '新竹': (24.8081, 121.0403), '苗栗': (24.6056, 120.8253), '臺中': (24.1121, 120.6157), '彰化': (23.8743, 120.5746),
       '雲林': (23.7362, 120.4166), '嘉義': (23.4595, 120.3234), '臺南': (22.9252, 120.2857)}
for name, (lat, lng) in HSR.items():
    spot(f'高鐵{name}站', 'rail', lat, lng)
for cls, x, y, name in db.execute(f"""SELECT class, x, y, names.primary FROM {I} WHERE class IN ('railway_station', 'subway_station')
    AND names.primary IS NOT NULL AND x > 119.4 ORDER BY class""").fetchall():
    n = (name.replace('台', '臺') if name.startswith('台') else name).replace('宫', '宮').replace('门', '門')
    if re.fullmatch(r'[\u4e00-\u9fff/．·（）()A-Za-z0-9]{1,14}', n) and where((y, x))[0]:
        stem = re.sub(r'(?<=.)(?:車站|站)$', '', n).removeprefix('高鐵')
        if stem in HSR and metres(HSR[stem], (y, x)) < 1500:
            continue
        spot(stem + '站', 'rail' if cls == 'railway_station' else 'metro', y, x)
for name, county, lat, lng in districts:
    spots.append([name if name != county else county, county, lat, lng, 'district'])
for name, x, y in db.execute(f"""SELECT names.primary, x, y FROM {P} WHERE addresses[1].country = 'TW' AND confidence > 0.85
    AND list_contains(taxonomy.hierarchy, 'night_market') AND regexp_matches(names.primary, '^[^-－— ]{{2,8}}夜市$') ORDER BY confidence DESC""").fetchall():
    spot(name, 'market', y, x)
for name, x, y in db.execute(f"""SELECT names.primary, x, y FROM {P} WHERE addresses[1].country = 'TW' AND confidence > 0.95
    AND taxonomy.hierarchy[1] = 'education' AND regexp_matches(names.primary, '^[^-－ ]{{2,9}}大學$') AND names.primary NOT LIKE '%社區大學' ORDER BY confidence DESC""").fetchall():
    spot(name, 'campus', y, x, 1500)
for name, kind, lat, lng in json.load(open(os.path.join(os.path.dirname(__file__), 'landmarks.json'))):
    spot(name, kind, lat, lng)
json.dump(spots, open('.cache/spots.json', 'w'), ensure_ascii=False)

food = db.execute(f"""SELECT names.primary, taxonomy.hierarchy, confidence, x, y FROM {P}
    WHERE addresses[1].country = 'TW' AND taxonomy.hierarchy[1] = 'food_and_drink' AND names.primary IS NOT NULL
    AND coalesce(operating_status, 'open') = 'open' ORDER BY confidence DESC""").fetchall()

# Each chain's branches: its name on the map, one a door.
chains = json.load(open('data/chains.json'))
branches = {}
keyed = [(name_key(f[0]), *f) for f in food]
for c in chains:
    rule, grid = re.compile(c['match']), Near(0.002)
    for key, name, _, sure, x, y in keyed:
        if sure < 0.5 or not rule.search(key) or len(key) > 24 or re.search('停車|招募|粉絲|總部|總公司|辦公室|外燴|倉庫|股份有限|分公司|冰果|bassotto', name, re.I):
            continue
        if any(True for _ in grid.around((y, x), 150)):
            continue
        grid.add((y, x), name)
        branches.setdefault(c['id'], []).append([name, round(y, 5), round(x, 5)])
json.dump(branches, open('.cache/branches.json', 'w'), ensure_ascii=False)

near, out = Near(0.002), []
for key, name, kind, sure, x, y in keyed:
    if sure < 0.75 or len(name) > 30 or len(kind) < 2 or kind[1] not in ('restaurant', 'casual_eatery'):
        continue
    if any(v == key for _, v in near.around((y, x), 150)):
        continue
    near.add((y, x), key)
    out.append([name, round(y, 5), round(x, 5)])
json.dump(out, open('.cache/food.json', 'w'), ensure_ascii=False)

print(len(spots), 'places to start from,', len(out), 'restaurants,', sum(map(len, branches.values())), 'chain branches')
print({k: len(v) for k, v in branches.items()})
