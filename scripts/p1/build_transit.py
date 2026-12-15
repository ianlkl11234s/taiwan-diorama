"""OSM Taiwan → physical railway and street furniture. Requires pyosmium and tippecanoe."""
import collections
import json
import math
from pathlib import Path
import re
import subprocess
import sys

import osmium as osm

source = Path('../taipei-gis-analytics/data/raw/osm/taiwan-latest.osm.pbf')
work = Path('work/transit')
work.mkdir(exist_ok=True, parents=True)
raw = work / 'source.jsonl'
tracks = ('rail', 'light_rail', 'subway', 'tram', 'monorail', 'narrow_gauge')
stops = ('station', 'halt', 'tram_stop', 'subway_entrance')
filters = [('railway', t) for t in tracks + stops] + [
    ('highway', 'traffic_signals'), ('railway', 'level_crossing'), ('highway', 'crossing'),
    ('highway', 'bus_stop'), ('amenity', 'bicycle_rental'), ('aerialway', 'gondola'),
    ('aerialway', 'station'), ('amenity', 'fuel'), ('leisure', 'pitch'), ('leisure', 'track')]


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
        for fid, tags, coords in map(json.loads, src):
            p = classify(tags)
            if not p or tags.get('disused') == 'yes':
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
