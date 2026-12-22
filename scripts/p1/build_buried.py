"""OSM Taiwan → structures and passages that are wholly below ground. Requires pyosmium.

The building tiles carry them as surface blocks, and the road tiles drop the level tags
of station concourses, which would then be painted on the pavement above. Usage: build_buried.py [taiwan.osm.pbf]
"""
import json
import re
from pathlib import Path
import sys

import osmium as osm

source = Path(sys.argv[1] if len(sys.argv) > 1 else '../taipei-gis-analytics/data/raw/osm/taiwan-latest.osm.pbf')
# layer=-1 alone is not proof: hundreds of ordinary houses under a shared roof carry it.
SUBSURFACE = {'transportation', 'train_station', 'subway', 'subway_station', 'parking'}


def buried(t):
    if t.get('location') == 'underground':
        return True
    if not t.get('layer', '').startswith('-') or t.get('building:levels', '0') != '0' or t.get('height'):
        return False
    return t.get('building') in SUBSURFACE or 'building:levels:underground' in t or t.get('public_transport') == 'station'


rows = []
for area in osm.FileProcessor(source).with_areas().with_filter(osm.filter.KeyFilter('building')):
    if not area.is_area() or not buried(dict(area.tags)):
        continue
    for ring in area.outer_rings():
        rows.append([[round(n.lon, 6), round(n.lat, 6)] for n in ring][:-1])
rows = sorted(r for r in rows if len(r) > 2)
Path('web/gen/buried.json').write_text(json.dumps(rows, separators=(',', ':')) + '\n')
print(len(rows), 'underground footprints')

FOOT = {'footway', 'path', 'steps', 'corridor', 'pedestrian', 'cycleway'}


def passage(t):
    if t.get('highway') not in FOOT or t.get('covered') == 'no':
        return False
    levels = [float(v) for v in re.findall(r'-?\d+(?:\.\d+)?', re.sub(r'(?<=\d)-', ';', t.get('level', '')))]
    layer = t.get('layer', '0')
    return layer.startswith('-') or t.get('indoor') in ('yes', 'corridor', 'room') or bool(levels and min(levels) < 0)


ways = sorted(w.id for w in osm.FileProcessor(source, osm.osm.WAY).with_filter(osm.filter.KeyFilter('highway')) if passage(dict(w.tags)))
# Delta-coded ids keep the worker bundle small.
Path('web/gen/buried-ways.json').write_text(json.dumps([b - a for a, b in zip([0] + ways, ways)], separators=(',', ':')) + '\n')
print(len(ways), 'underground passages')
