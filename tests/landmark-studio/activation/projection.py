"""Check the entire silhouette against the unedited 800 m Worker scene."""
import json
import subprocess
import sys
from pathlib import Path

from shapely.geometry import Polygon, LineString
from shapely.ops import unary_union

here = Path(__file__).resolve().parent
packs = Path(sys.argv[1])
docs = Path('docs/landmark-studio')
ground = json.loads((docs / 'geo-report.json').read_text())
sites = json.loads(Path('web/places/landmark-studio/sites.json').read_text())


def polygon(rings):
    return Polygon(rings[0], rings[1:]).buffer(0)


def inspect(key, faces):
    row = sites[key]
    scene = json.loads((packs / (key+'.json')).read_text())
    assert scene['meta']['size_m']==800
    assert [scene['meta']['center'][k] for k in ('lon','lat')]==row['center']
    buildings = scene['buildings']
    footprint = unary_union([Polygon([(x,-z) for x,z in r]).buffer(0) for r in row['outlines']])
    selected = ground[key]['excluded']
    parents = [buildings[i] for i in selected if 'on' not in buildings[i]]
    owned = unary_union([polygon(b['rings']) for b in parents])
    shape = unary_union([face for tri in faces if (face:=Polygon([p[:2] for p in tri])).area>1e-9])
    assert not shape.is_empty
    west, south, east, north = shape.bounds
    def nearby(obj):
        return not (all(x>east for x,y in obj['rings'][0]) or all(x<west for x,y in obj['rings'][0])
                    or all(y>north for x,y in obj['rings'][0]) or all(y<south for x,y in obj['rings'][0]))
    neighbours = []
    for i,b in enumerate(buildings):
        if i in selected or not nearby(b):
            continue
        area = shape.intersection(polygon(b['rings'])).area
        if area>0.01:
            neighbours.append([b.get('id'),round(area,3)])
    water = sum(shape.intersection(polygon(w['rings'])).area for w in scene['water'] if w.get('rings') and nearby(w))
    streets = []
    for road in scene['roads']:
        if road['c'] in ['footway','path','steps','pedestrian','cycleway','track'] or len(road['pts'])<2:
            continue
        area = shape.intersection(LineString(road['pts']).buffer(road['w']/2)).area
        if area>0.001:
            streets.append([road['c'],round(area,3)])
    elevated = []
    for deck in scene['features']['elevated']:
        if len(deck['pts'])<2:
            continue
        area = shape.intersection(LineString([p[:2] for p in deck['pts']]).buffer(deck['w']/2)).area
        if area>0.001:
            elevated.append([deck['c'],round(area,3)])
    return dict(ids=[b.get('id') for b in parents], overlap=round(100*owned.intersection(footprint).area/
                owned.union(footprint).area,2), neighbours=neighbours,roads=streets,elevated=elevated,water=round(water,4))


with subprocess.Popen(['node',str(here/'project.mjs')],stdout=subprocess.PIPE,text=True) as process:
    checks = {}
    for line in process.stdout:
        result = json.loads(line)
        key = result['id']
        checks[key] = inspect(key,result['triangles'])
    assert process.wait()==0 and set(sites)==set(checks)
print(json.dumps(checks,ensure_ascii=False,indent=2))

# These thresholds quarantine doubtful cases for inspection. Ground contact and
# the entire projection intentionally use different tests (an eave can overhang).
rules = json.loads((docs/'viewer-allowlist.json').read_text())
for key,rule in rules.items():
    row = checks[key]
    assert row['ids']==[rule['id']] and row['overlap']>=99, (key,row)
    assert not (row['water'] or row['neighbours'] or row['roads'] or row['elevated']), (key,row)
    assert not any(ground[key][k] for k in ['otherIntersectionsM2','roadEnvelope','waterM2']), key
