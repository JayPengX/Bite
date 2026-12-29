"""How well twelve public landmarks are covered: main dishes and restaurants
within 1.5 km. While the crawl is part-way its order is shuffled, so the count
is scaled up by how much of it is done.

    python scrape/measure.py [share-done]
"""
import json
import math
import subprocess
import sys

SPOTS = {
    '臺北車站': (25.0478, 121.5170), '信義區市政府': (25.0408, 121.5678), '公館': (25.0143, 121.5345),
    '板橋車站': (25.0137, 121.4637), '桃園車站': (24.9891, 121.3137), '新竹車站': (24.8016, 120.9716),
    '臺中車站': (24.1369, 120.6851), '彰化車站': (24.0817, 120.5385), '嘉義車站': (23.4791, 120.4411),
    '臺南車站': (22.9971, 120.2126), '高雄美麗島': (22.6314, 120.3019), '花蓮車站': (23.9927, 121.6010),
}
share = float(sys.argv[1]) if len(sys.argv) > 1 else 1
geo = json.load(open('.cache/geo.json'))
mains = json.loads(subprocess.check_output(['node', 'scrape/mains.ts']))
ok = 0
for name, (lat, lng) in SPOTS.items():
    near = [mains[i] for i, g in geo.items() if i in mains and
            math.hypot((g[0] - lat) * 110.6, (g[1] - lng) * 111.3 * math.cos(math.radians(lat))) <= 1.5]
    shops, dishes = len(near) / share, sum(near) / share
    ok += shops >= 4 and dishes >= 8
    print(f'{name}\t{len(near)} read\t~{shops:.0f} restaurants\t~{dishes:.0f} mains')
print(ok, 'of', len(SPOTS), 'pass')
