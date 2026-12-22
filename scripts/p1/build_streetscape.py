"""OSM Taiwan → street furniture and boundaries (© OpenStreetMap contributors, ODbL).

Requires pyosmium and tippecanoe. Usage: build_streetscape.py [taiwan.osm.pbf]
Only mapped objects are written; the site adds nothing where the tile is empty.
"""
import collections
import json
import math
from pathlib import Path
import re
import subprocess
import sys

import osmium as osm

source = Path(sys.argv[1] if len(sys.argv) > 1 else '../taipei-gis-analytics/data/raw/osm/taiwan-latest.osm.pbf')
work = Path('work/streetscape')
work.mkdir(exist_ok=True, parents=True)
FOOT = {'footway', 'steps', 'path', 'pedestrian', 'cycleway'}
KEYS = ('amenity', 'barrier', 'leisure', 'natural', 'man_made', 'highway', 'aeroway', 'waterway')


def number(value, low, high):
    m = re.fullmatch(r'\s*(\d+(?:\.\d+)?)\s*m?\s*', value or '')
    return float(m[1]) if m and low <= float(m[1]) <= high else None


def classify(t, shape):
    """shape: point, line or area (closed way)."""
    if any(k in t for k in ('disused', 'abandoned', 'demolished', 'construction')) or t.get('indoor') == 'yes':
        return None
    if t.get('layer', '0').startswith('-') or t.get('location') in ('underground', 'indoor'):
        return None
    amenity, barrier, leisure = t.get('amenity'), t.get('barrier'), t.get('leisure')
    if shape == 'area':
        if amenity == 'parking' and t.get('parking', 'surface') in ('surface', 'street_side', 'lane') and 'building' not in t:
            return dict(kind='parking')
        if amenity == 'motorcycle_parking' and 'building' not in t:
            return dict(kind='scooters')
        if leisure == 'playground':
            return dict(kind='playground')
        if amenity == 'shelter' and t.get('shelter_type') != 'public_transport':
            return dict(kind='pavilion')
        if amenity in ('school', 'kindergarten', 'college') and not barrier:
            return dict(kind='campus')
    if shape == 'point':
        if amenity == 'taxi':
            return dict(kind='taxi')
        if amenity == 'motorcycle_parking':
            return dict(kind='scooters')
        if amenity == 'bench':
            return dict(kind='bench')
        if amenity == 'shelter' and t.get('shelter_type') != 'public_transport':
            return dict(kind='pavilion')
        if leisure == 'playground':
            return dict(kind='playground')
        if t.get('natural') == 'tree':
            return dict(kind='tree', h=number(t.get('height'), 2, 40))
        if barrier in ('gate', 'lift_gate', 'toll_booth'):
            return dict(kind=barrier)
        if t.get('highway') == 'traffic_mirror':
            return dict(kind='mirror')
        if t.get('waterway') in ('sluice_gate', 'floodgate') or t.get('flood_prone') == 'gate':
            return dict(kind='sluice')
    if t.get('aeroway') in ('tower', 'control_tower') or (t.get('man_made') == 'tower' and t.get('tower:type') in ('airport_control', 'aircraft_control', 'control', 'airport')) or \
            (t.get('man_made') == 'tower' and '塔台' in t.get('name', '')):
        return dict(kind='atc', h=number(t.get('height'), 8, 120))
    if t.get('man_made') in ('mast', 'communications_tower') or (t.get('man_made') == 'tower' and t.get('tower:type') == 'communication'):
        return dict(kind='mast', h=number(t.get('height'), 6, 150))
    if t.get('man_made') == 'water_tower':
        return dict(kind='water_tower', h=number(t.get('height'), 6, 60))
    if shape in ('line', 'area'):
        if barrier in ('wall', 'fence', 'hedge', 'retaining_wall', 'guard_rail', 'city_wall'):
            return dict(kind='wall' if barrier in ('wall', 'city_wall') else barrier, h=number(t.get('height'), .4, 12))
        if t.get('natural') == 'tree_row':
            return dict(kind='tree_row')
    return None


def ends(tags, pts):
    """Both mouths of a pedestrian underpass, with the direction that leads down."""
    if tags.get('highway') not in FOOT or tags.get('tunnel') != 'yes':
        return
    if tags.get('indoor') or 'level' in tags:
        return
    k = 111320 * math.cos(math.radians(pts[0][1]))
    length = sum(math.hypot((b[0] - a[0]) * k, (b[1] - a[1]) * 110574) for a, b in zip(pts, pts[1:]))
    if length < 14:
        return
    for p, q in ((pts[0], pts[1]), (pts[-1], pts[-2])):
        yield p, math.atan2((q[1] - p[1]) * 110574, (q[0] - p[0]) * k)


counts = collections.Counter()
rows, mouths = [], []
nodes = collections.Counter()
for f in osm.FileProcessor(source, osm.osm.NODE | osm.osm.WAY).with_locations().with_filter(osm.filter.KeyFilter(*KEYS)):
    t = dict(f.tags)
    if f.is_node():
        p = classify(t, 'point')
        if p:
            rows.append((2 * f.id, p, dict(type='Point', coordinates=[f.location.lon, f.location.lat])))
        continue
    if not all(n.location.valid() for n in f.nodes) or len(f.nodes) < 2:
        continue
    pts = [[round(n.lon, 7), round(n.lat, 7)] for n in f.nodes]
    closed = pts[0] == pts[-1] and len(pts) > 3
    for i, (p, angle) in enumerate(ends(t, pts)):
        mouths.append((4 * f.id + 2 * i + 1, tuple(p), angle))
        nodes[tuple(p)] += 1
    p = classify(t, 'area' if closed else 'line')
    if not p:
        continue
    if closed and p['kind'] in ('pavilion', 'atc', 'mast', 'water_tower', 'playground', 'scooters'):
        x, y = zip(*pts[:-1])
        k = 111320 * math.cos(math.radians(y[0]))
        a, b = max(zip(pts, pts[1:]), key=lambda e: math.hypot((e[1][0] - e[0][0]) * k, (e[1][1] - e[0][1]) * 110574))
        area = abs(sum((q[0] - x[0]) * (r[1] - y[0]) - (r[0] - x[0]) * (q[1] - y[0]) for q, r in zip(pts, pts[1:]))) / 2 * k * 110574
        p.update(size=round(math.sqrt(area), 1), angle=round(math.atan2((b[1] - a[1]) * 110574, (b[0] - a[0]) * k), 3))
        geometry = dict(type='Point', coordinates=[sum(x) / len(x), sum(y) / len(y)])
    elif p['kind'] == 'parking':
        geometry = dict(type='Polygon', coordinates=[pts])
    else:
        geometry = dict(type='LineString', coordinates=pts)
    rows.append((2 * f.id + 1, p, geometry))
# A point shared by two tunnel ways is a bend underground, not a mouth.
for fid, p, angle in mouths:
    if nodes[p] == 1:
        rows.append((fid, dict(kind='underpass', dir=round(angle, 3)), dict(type='Point', coordinates=list(p))))
path = work / 'streetscape.geojsonl'
with path.open('w') as out:
    for fid, p, geometry in rows:
        p = {k: v for k, v in p.items() if v is not None}
        counts[p['kind']] += 1
        print(json.dumps(dict(type='Feature', id=fid, geometry=geometry, properties=p)), file=out)
print(counts)
dest = work / 'streetscape.pmtiles'
subprocess.run(['tippecanoe', '-q', '-f', '-Z13', '-z13', '-d15', '-l', 'streetscape', '-o', str(dest), '--no-clipping',
                '--no-line-simplification', '--no-tiny-polygon-reduction', '--no-feature-limit', '--no-tile-size-limit',
                '--attribution=© OpenStreetMap contributors (ODbL)', str(path)], check=True)
dest.replace('data/streetscape.pmtiles')
print(Path('data/streetscape.pmtiles').stat().st_size, 'bytes')
