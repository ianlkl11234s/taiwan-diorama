"""OSM Taiwan → physical railway and street furniture. Requires pyosmium and tippecanoe."""
import collections
import csv
import json
import math
from pathlib import Path
import re
import subprocess
import sys

import osmium as osm

source = Path(next((a.split('=',1)[1] for a in sys.argv if a.startswith('--source=')), '../taipei-gis-analytics/data/raw/osm/taiwan-latest.osm.pbf'))
work = Path('work/transit')
work.mkdir(exist_ok=True, parents=True)
raw = work / 'source.jsonl'
tracks = ('rail', 'light_rail', 'subway', 'tram', 'monorail', 'narrow_gauge')
stops = ('station', 'halt', 'tram_stop', 'subway_entrance')
filters = [('railway', t) for t in tracks + stops] + [
    ('highway', 'traffic_signals'), ('railway', 'level_crossing'), ('highway', 'crossing'),
    ('highway', 'bus_stop'), ('amenity', 'bicycle_rental'), ('aerialway', 'gondola'),
    ('aerialway', 'station'), ('amenity', 'fuel'), ('leisure', 'pitch'), ('leisure', 'track'), ('highway', 'elevator')]
# Taipei Metro exits and exit lifts: Taipei City open data, Open Government Data License v1.
official = {
    'exits': 'https://data.taipei/api/dataset/cfa4778c-62c1-497b-b704-756231de348b/resource/307a7f61-e302-4108-a817-877ccbfca7c1/download',
    'lifts': 'https://data.taipei/api/dataset/0a3bb422-9eb5-459b-a9d4-138456516183/resource/61792c82-6609-41b2-9775-3a346934826d/download'}


def extract():
    stream = osm.FileProcessor(source).with_locations().with_filter(osm.filter.TagFilter(*filters))
    print(stream.header.get('osmosis_replication_timestamp'), flush=True)
    with raw.with_suffix('.tmp').open('w') as out:
        for obj in stream:
            if obj.is_node():
                coords = [obj.location.lon, obj.location.lat]
            elif obj.is_way() and (obj.tags.get('railway') in tracks or obj.tags.get('aerialway') == 'gondola' or
                                   obj.tags.get('amenity') == 'fuel' or obj.tags.get('leisure') in ('pitch', 'track')):
                if not all(n.location.valid() for n in obj.nodes):
                    continue
                coords = [[n.lon, n.lat] for n in obj.nodes]
            else:
                continue
            print(json.dumps([obj.id, dict(obj.tags), coords], ensure_ascii=False), file=out)
    raw.with_suffix('.tmp').replace(raw)
    # Stairs and passages that meet an entrance node give its real descent direction.
    doors = {i for i, t, c in map(json.loads, raw.open()) if t.get('railway') == 'subway_entrance'}
    links = collections.defaultdict(list)
    ways = osm.FileProcessor(source, osm.osm.NODE | osm.osm.WAY).with_locations()
    for w in ways.with_filter(osm.filter.EntityFilter(osm.osm.WAY)).with_filter(osm.filter.KeyFilter('highway')):
        refs = [n.ref for n in w.nodes]
        for i in doors.intersection(refs):
            if all(n.location.valid() for n in w.nodes):
                links[i].append([dict(w.tags), refs.index(i), [[n.lon, n.lat] for n in w.nodes]])
    (work / 'links.json').write_text(json.dumps(links, ensure_ascii=False))
    for key, url in official.items():
        body = subprocess.run(['curl', '-fsSL', '-m', '60', url], check=True, capture_output=True).stdout
        (work / f'{key}.csv').write_text(body.decode('cp950'))


def metres(a, b):
    return math.hypot((a[0] - b[0]) * 111320 * math.cos(math.radians(a[1])), (a[1] - b[1]) * 110574)


def underground(below, above):
    """Interchanges have both kinds of track, so a slightly nearer viaduct does not decide it."""
    return below < 250 and below <= above + 60


def descent(links):
    """Angle (radians, east = 0) and length of the mapped way that leads below ground."""
    best = None
    for tags, at, pts in links:
        below = str(tags.get('layer', '')).startswith('-') or '-' in tags.get('level', '') or tags.get('tunnel') == 'yes'
        stairs = tags.get('highway') == 'steps'
        if not below and not (stairs and tags.get('incline') in ('up', 'down')):
            continue
        if not below and metres(pts[0], pts[-1]) > 40:
            continue
        for step in (-1, 1):
            end, run = at, 0
            while 0 <= end + step < len(pts) and run < 9:
                run += metres(pts[end], pts[end + step])
                end += step
            if run < 3:
                continue
            a, b = pts[at], pts[end]
            angle = math.atan2((b[1] - a[1]) * 110574, (b[0] - a[0]) * 111320 * math.cos(math.radians(a[1])))
            rank = 2 * below + stairs
            if best is None or rank > best[0]:
                best = (rank, angle, run, 'escalator' if tags.get('conveying') else 'stairs' if stairs else 'passage')
    return best and best[1:]


def station_access(rows):
    """Yield street access points. Official points only fill gaps; OSM keeps its position."""
    tracks_, stations, doors, lifts = [], [], [], []
    for fid, tags, coords in rows:
        p = classify(tags)
        if not p:
            continue
        if p['kind'] == 'track' and p['sys'] in ('MRT', 'WENHU', 'LRT', 'TRA', 'THSR') and not p['service']:
            for a, b in zip(coords, coords[1:]):
                n = max(1, int(metres(a, b) // 25))
                tracks_ += [([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n], p['mode'], p['sys']) for i in range(n + 1)]
        elif p['kind'] == 'station' and p['sys'] != 'CABLE':
            stations.append((coords, tags.get('name', '')))
        elif p['kind'] == 'entrance' and not any(k in tags for k in ('construction', 'disused', 'abandoned')):
            doors.append((fid, tags, coords))
        elif p['kind'] == 'lift':
            lifts.append((fid, tags, coords))
    cells = collections.defaultdict(list)
    for q in tracks_:
        cells[round(q[0][0] / .003), round(q[0][1] / .003)].append(q)

    def near(c, modes, limit=260):
        x, y = round(c[0] / .003), round(c[1] / .003)
        return min((metres(c, q[0]) for i in (-1, 0, 1) for j in (-1, 0, 1) for q in cells[x + i, y + j]
                    if q[1] in modes and q[2] != 'THSR'), default=limit)

    links = json.loads((work / 'links.json').read_text())
    exits = [(r[1], r[2], [float(r[3]), float(r[4])], r[5]) for r in csv.reader((work / 'exits.csv').open()) if r[0].isdigit()]
    ramps = [(r[1], r[2], [float(r[3]), float(r[4])]) for r in csv.reader((work / 'lifts.csv').open())
             if r[0].isdigit() and r[3] and '電梯' in r[1]]
    used = {}
    pairs = sorted((metres(c, d[2]) + (0 if d[1].get('ref') == ref else 25), n, k)
                   for n, (_, ref, c, _) in enumerate(exits) for k, d in enumerate(doors) if metres(c, d[2]) < 45)
    for _, n, k in pairs:
        if n not in used and k not in used.values():
            used[n] = k
    for k, (fid, tags, c) in enumerate(doors):
        name = tags.get('name', '') or tags.get('name:zh', '')
        ref = tags.get('ref') or (re.search(r'(?:出(?:入)?口\s*)?([A-Z]?\d{1,2}[A-Z]?)\s*(?:號|$)', name) or [0, ''])[1]
        p = dict(kind='entrance', ref=ref[:4])
        found = descent(links.get(str(fid), []))
        if found:
            p.update(dir=round(found[0], 3), run=round(found[1], 1), form=found[2])
        below, above = near(c, ('tunnel',)), near(c, ('bridge', 'unknown', 'surface'))
        p['under'] = int(bool(found) or underground(below, above))
        yield fid, p, c, k
    for n, (name, ref, c, _) in enumerate(exits):
        if n in used:
            continue
        # A second record of a door that is already mapped is a duplicate, not a gap.
        if min((metres(c, d[2]) for d in doors), default=999) < 25:
            continue
        below, above = near(c, ('tunnel',)), near(c, ('bridge', 'unknown', 'surface'))
        yield 10**12 + n, dict(kind='entrance', ref='' if ref == '0' else ref, under=int(underground(below, above))), c, None
    kept = []
    for n, (name, ref, c) in enumerate(ramps):
        kept.append(c)
        yield 10**12 + 5000 + n, dict(kind='lift'), c, None
    for fid, tags, c in lifts:
        level = tags.get('level', '')
        street = not level or re.search(r'(?:^|;)0(?:;|$)|^-\d-\d$', level)
        if street and tags.get('access') not in ('private', 'no') and tags.get('indoor') != 'yes' and \
                min((metres(c, d[2]) for d in doors), default=999) < 60 and min((metres(c, q) for q in kept), default=999) > 25:
            kept.append(c)
            yield fid, dict(kind='lift'), c, None


def classify(t):
    rail = t.get('railway')
    name = ' '.join(t.get(k, '') for k in ('name', 'operator', 'network', 'brand', 'ref'))
    if t.get('amenity') == 'fuel':
        return dict(kind='fuel')
    if t.get('leisure') in ('pitch','track'):
        sport = t.get('sport')
        if sport in ('basketball','tennis','soccer','running'):
            return dict(kind=sport)
        return
    if rail == 'level_crossing':
        return dict(kind='crossing')
    if t.get('highway') == 'traffic_signals':
        return dict(kind='signal')
    if t.get('highway') == 'crossing':
        return dict(kind='zebra', markings=t.get('crossing:markings') or t.get('crossing'))
    if t.get('highway') == 'bus_stop':
        return dict(kind='bus', shelter=t.get('shelter'))
    if t.get('amenity') == 'bicycle_rental':
        if re.search(r'\b(?:you|u)bike|微笑單車', name, re.I):
            return dict(kind='bike', capacity=int(t['capacity']) if t.get('capacity', '').isdigit() else None)
        return
    if rail == 'subway_entrance':
        return dict(kind='entrance')
    if t.get('highway') == 'elevator':
        return dict(kind='lift')
    if t.get('aerialway') in ('station', 'gondola'):
        system = 'CABLE'
    elif rail == 'narrow_gauge' or rail not in tracks + stops:
        return
    elif '文湖' in name or re.search(r'\bBR\d+', name):
        system = 'WENHU'
    elif rail in ('tram', 'light_rail', 'tram_stop') or t.get('station') == 'light_rail' or '輕軌' in name:
        system = 'LRT'
    elif rail in ('subway', 'monorail') or t.get('station') == 'subway' or '捷運' in name:
        system = 'MRT'
    elif re.search('高鐵|高速鐵路|THSR', name):
        system = 'THSR'
    else:
        system = 'TRA'
    if rail in stops or t.get('aerialway') == 'station':
        return dict(kind='station', sys=system)
    layer = int(t['layer']) if re.fullmatch('-?[0-9]+', t.get('layer', '')) else 0
    if t.get('location') == 'underground' or t.get('tunnel', 'no') not in ('no', 'building_passage') or layer < 0:
        mode = 'tunnel'
    elif t.get('bridge', 'no') != 'no' or t.get('location') == 'overground' or layer > 0 or system == 'CABLE':
        mode = 'bridge'
    elif rail == 'subway' and t.get('location') != 'surface':
        mode = 'unknown'
    else:
        mode = 'surface'
    return dict(kind='track', sys=system, mode=mode, layer=layer,
                wire=t.get('electrified') == 'contact_line' and not (system == 'LRT' and '高雄' in name),
                service=t.get('service', ''))


def bake():
    counts = collections.Counter()
    path = work / 'transit.geojsonl'
    with raw.open() as src, path.open('w') as out:
        rows = [json.loads(line) for line in src]
        for fid, p, coords, _ in station_access(rows):
            counts[p['kind']] += 1
            counts['entrance direction'] += 'dir' in p
            counts['entrance underground'] += p.get('under', 0)
            print(json.dumps(dict(type='Feature', id=2*fid, geometry=dict(type='Point', coordinates=coords),
                                  properties=p), ensure_ascii=False), file=out)
        for fid, tags, coords in rows:
            p = classify(tags)
            if not p or p['kind'] in ('entrance', 'lift') or tags.get('disused') == 'yes':
                continue
            line = isinstance(coords[0], list)
            if line and p['kind'] in ('fuel','soccer','basketball','tennis','running'):
                if len(coords)<4 or coords[0]!=coords[-1]:
                    continue
                # Local principal axis from the longest straight boundary. Reject poorly fitting footprints.
                lon,lat=coords[0]
                scale=111320*math.cos(math.radians(lat))
                xy=[((x-lon)*scale,(y-lat)*110574) for x,y in coords]
                edges=list(zip(xy,xy[1:]))
                a,b=max(edges,key=lambda e: math.dist(*e))
                angle=math.atan2(b[1]-a[1],b[0]-a[0])
                co,si=math.cos(angle),math.sin(angle)
                u,v=zip(*[(x*co+y*si,y*co-x*si) for x,y in xy])
                length,width=max(u)-min(u),max(v)-min(v)
                area=abs(sum(x*k-y*j for (x,y),(j,k) in edges))/2
                if min(length,width)<7 or area<length*width*.64:
                    continue
                x,y=(min(u)+max(u))/2,(min(v)+max(v))/2
                coords=[lon+(x*co-y*si)/scale,lat+(x*si+y*co)/110574]
                if width>length:
                    length,width,angle=width,length,angle+math.pi/2
                p.update(angle=round(angle,4),length=round(length,1),width=round(width,1))
                fid=-fid
                line=False
            if p['kind'] in ('soccer','basketball','tennis','running') and 'length' not in p:
                continue
            if line != (p['kind'] == 'track') or (line and len(coords) < 2):
                continue
            if p['kind'] in ('station','track'):
                p['name'] = tags.get('name', '')
            counts[p.get('mode', p['kind'])] += 1
            shape = dict(type='LineString' if line else 'Point', coordinates=coords)
            print(json.dumps(dict(type='Feature', id=2*abs(fid)+int(line or fid<0), geometry=shape,
                                  properties=p), ensure_ascii=False), file=out)
    print(counts, flush=True)
    if not all(counts[k] for k in ('station','bike','bus','entrance','surface','bridge','tunnel','signal','crossing','zebra')):
        raise ValueError('Missing transport layer')
    # Keep whole ways so adjacent tiles share identical endpoints and can be deduplicated by id.
    dest = work / 'transit.pmtiles'
    subprocess.run(['tippecanoe','-q','-f','-Z13','-z13','-d15','-l','transit','-o',str(dest),
                    '--no-clipping','--no-line-simplification','--no-feature-limit','--no-tile-size-limit',
                    '--attribution=© OpenStreetMap contributors (ODbL)', str(path)],check=True)
    if dest.stat().st_size > 6 * 1024**2:
        raise ValueError('Exceeds bundled fallback limit')
    dest.replace('data/transit.pmtiles')


if __name__ == '__main__':
    if '--extract' in sys.argv or not raw.exists():
        extract()
    bake()
