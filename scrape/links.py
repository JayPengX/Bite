"""The ordering pages the map's places link to: dudoo and QuickClick publish no
list of their shops, so this is how theirs are found.

    python scrape/links.py    -> .cache/links.json
"""
import json

import duckdb

HOSTS = ('store.dudooeat.com', 'iding.tw', 'order.quickclick.cc')
rows = duckdb.sql("SELECT websites FROM '.cache/places.parquet' WHERE websites IS NOT NULL").fetchall()
links = sorted({u for (w,) in rows for u in w if any(h in u for h in HOSTS)})
json.dump(links, open('.cache/links.json', 'w'))
print(len(links), 'links')
