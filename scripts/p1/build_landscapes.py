"""Build supplementary landscape tiles from the same Taiwan OSM extract as the base map.
Run from repo root with Python 3, Shapely 2, ogr2ogr and tippecanoe.
"""
import collections
import csv
import json
from pathlib import Path
import re
import subprocess
import sys
from shapely import STRtree, prepare
from shapely.geometry import shape, mapping
from shapely.ops import polygonize, unary_union

WORK = Path('work/landscape')
WORK.mkdir(parents=True, exist_ok=True)
SOURCE = Path('../taipei-gis-analytics/data')
OSM = SOURCE / 'raw/osm/taiwan-latest.osm.pbf'
BOUNDARY = SOURCE / 'shared/boundaries/statistics_township_reference.geojson'
FILTERS = {
    'multipolygons': """landuse IN ('orchard','vineyard','greenhouse_horticulture','plant_nursery','industrial','salt_pond','quarry')
        OR (landuse='farmland' AND other_tags LIKE '%"crop"%')
        OR natural IN ('beach','sand','wetland','bare_rock','scree','shingle','mud','grassland')
        OR tourism='camp_site' OR leisure IN ('beach_resort','marina','park','pitch','track') OR building='greenhouse'
        OR (building IS NULL AND amenity IN ('school','university','college'))
        OR man_made IN ('pier','breakwater','groyne') OR aeroway IN ('runway','taxiway','apron')
        OR other_tags LIKE '%"plant:source"=>"solar"%' OR other_tags LIKE '%"waterway"=>"dam"%'
        OR other_tags LIKE '%"harbour"=>"yes"%' OR other_tags LIKE '%"industrial"=>"container_terminal"%'""",
    'lines': """man_made IN ('pier','breakwater','groyne')
        OR waterway='dam' OR other_tags LIKE '%"man_made"=>"pier"%' OR other_tags LIKE '%"man_made"=>"breakwater"%'
        OR other_tags LIKE '%"man_made"=>"groyne"%' OR other_tags LIKE '%"aeroway"=>"runway"%' OR other_tags LIKE '%"aeroway"=>"taxiway"%'"""
}

def extract():
    for layer, where in {**FILTERS,'shore': '''other_tags LIKE '%"natural"=>"coastline"%' '''}.items():
        target = WORK / (layer + '.jsonl')
        partial=target.with_suffix('.partial.jsonl')
        partial.unlink(missing_ok=True)
        subprocess.run(['ogr2ogr', '-f', 'GeoJSONSeq', str(partial), str(OSM), 'lines' if layer=='shore' else layer,
                        '-where', where, '-lco', 'COORDINATE_PRECISION=7'], check=True)
        partial.replace(target)
        print(layer, target.stat().st_size, flush=True)

# Only annual, hectare-based perennial crops compete for the regional hint.
CROPS = {
    'mango': '改良種芒果 本地種芒果', 'grape': '巨峰葡萄 其他葡萄 黑后葡萄 金香葡萄 義大利葡萄',
    'tea': '茶', 'pineapple': '鳳梨', 'betel': '檳榔', 'banana': '香蕉', 'pear': '梨',
    'guava': '番石榴', 'persimmon': '柿', 'apple': '蘋果', 'papaya': '木瓜',
    'citrus': '文旦柚 葡萄柚 海梨柑 茂谷柑 其他柑桔 椪柑 柳橙 桶柑 檸檬 萊姆 白柚 斗柚 四季桔 金柑 溫洲蜜柑 晚崙西亞橙',
    'other': '龍眼 荔枝 橄欖 楊桃 紅龍果 油茶 李 枇杷 楊梅 桃 蓮霧 其他果樹 百香果 彌猴桃 咖啡 梅 愛玉子 番荔枝(鳳梨釋迦) 棗 酪梨 桑 栗 番荔枝(大目種) 可可椰子 可可 人心果'
}
TAGS = {
    'tea': 'tea tea_plants 茶', 'betel': 'betel_palms areca_palms 檳榔',
    'banana': 'banana banana_plants 香蕉', 'pineapple': 'pineapple pineapple_plants 鳳梨',
    'grape': 'grape grapes grapevines 葡萄', 'mango': 'mango mango_trees 芒果',
    'citrus': 'orange orange_trees citrus_trees lemon_trees 橘子 柳丁',
    'persimmon': 'persimmon_trees 柿子', 'pear': 'pear_trees 梨', 'apple': 'apple_trees 蘋果',
    'papaya': 'papaya papaya_trees 木瓜', 'guava': 'guava_trees 芭樂'
}
TAG_MAP = {tag: k for k, tags in TAGS.items() for tag in tags.split()}


def fetch():
    url = 'https://data.moa.gov.tw/Service/OpenData/FromM/TownCropData.aspx?FOTT=CSV&IsTransData=1&UnitId=038'
    for i in range(6):
        offset = i * 9999
        subprocess.run(['curl', '-fsSL', '--retry', '2', '--max-time', '75',
                        f'{url}&$top=9999&$skip={offset}', '-o', WORK / f'crop-{offset}.csv'], check=True)
    subprocess.run(['curl','-fsSL','https://data.itsmigu.com/site/marine/beach_water_quality.geojson',
                    '-o',WORK/'beach.geojson'],check=True)


def regional_hints():
    areas = collections.defaultdict(collections.Counter)
    families = {name: k for k, names in CROPS.items() for name in names.split()}
    seen = set()
    for i in range(6):
        with (WORK / f'crop-{i*9999}.csv').open(encoding='utf-8-sig') as stream:
            for row in csv.DictReader(stream):
                town = (row['縣市'] + row['鄉鎮']).replace('台','臺')
                key = town, row['期作'], row['作物代碼'].strip()
                if row['年度'] != '114' or key in seen:
                    raise ValueError(f'Unexpected year or duplicate crop observation {key}')
                seen.add(key)
                family = families.get(row['作物'])
                if family and row['期作'] == '全年':
                    areas[town][family] += float(row['種植面積/栽培量'])
    if len(seen) != 44032:
        raise ValueError('Unexpected survey snapshot; confirm pagination before rebuilding')
    boundaries = json.loads(BOUNDARY.read_text())['features']
    towns = [(f['properties']['COUNTYNAME']+f['properties']['TOWNNAME']).replace('台','臺') for f in boundaries]
    tree = STRtree([shape(f['geometry']) for f in boundaries])
    def hint(parcel):
        hits = tree.query(parcel.representative_point(), predicate='within')
        if len(hits) != 1:
            return {}
        town = towns[hits[0]]
        if not areas[town]:
            return {}
        crop, ha = areas[town].most_common(1)[0]
        if crop != 'other' and ha >= 15 and ha > sum(areas[town].values())*.5:
            return {'estimate':crop, 'town':town}
        return {}
    return hint


def classify(p):
    if p.get('building') == 'greenhouse':
        return 'greenhouse'
    if p.get('plant:source') == 'solar' and p.get('power') == 'plant':
        return 'solar'
    if p.get('industrial') == 'container_terminal' or (
            p.get('landuse') == 'industrial' and re.search('貨櫃(中心|碼頭|場|集散站)$',p.get('name',''))):
        return 'container_terminal'
    for field,values in [('tourism','camp_site'),('man_made','pier breakwater groyne'),('waterway','dam'),
                         ('aeroway','runway taxiway apron'),('leisure','beach_resort marina park pitch track'),
                         ('natural','wetland beach sand shingle scree bare_rock grassland mud'),
                         ('landuse','orchard vineyard plant_nursery greenhouse_horticulture salt_pond quarry industrial'),
                         ('amenity','school university college')]:
        value = p.get(field)
        if value in values.split():
            if value == 'wetland' and p.get('wetland') == 'mangrove':
                return 'mangrove'
            return 'university' if value == 'college' else value
    if p.get('harbour') == 'yes' and p.get('natural') == 'water':
        return 'harbour'
    if p.get('landuse') == 'farmland' and p.get('crop') in TAG_MAP:
        return 'orchard'


def crop_info(p, geom, hint):
    values = [p[key].lower().strip() for key in ('crop','trees') if p.get(key)]
    if not values and p.get('landuse') == 'orchard' and not p.get('name'):
        return hint(shape(geom))
    crops = {TAG_MAP.get(v,v) for v in values}
    if p.get('landuse') == 'vineyard':
        crops.add('grape')
    name = p.get('name','')
    names = {k for k, tags in TAGS.items() if any(v+'園' in name for v in tags.split() if not v.isascii())}
    if len(crops | names)>1:
        return {'conflict':1}
    return {'crop':next(iter(crops))} if len(crops)==1 and crops.issubset(TAGS) else {}


def build():
    hint = regional_hints()
    path = WORK/'landscape.jsonl'
    counts = collections.Counter()
    beaches, resorts, stations, ports = [], [], [], []
    with path.open('w') as out:
        def emit(geom,props):
            counts[props['kind']] += 1
            out.write(json.dumps({'type':'Feature','id':sum(counts.values()),'properties':props,
                                  'geometry':geom},ensure_ascii=False,separators=(',',':'))+'\n')
        for layer in FILTERS:
            with (WORK/f'{layer}.jsonl').open() as stream:
                for line in stream:
                    feature = json.loads(line)
                    p = feature['properties']
                    p.update(re.findall(r'"([^"]+)"=>"([^"]+)"',p.pop('other_tags','')))
                    kind = classify(p)
                    if not kind:
                        continue
                    geom = feature['geometry']
                    way = p.get('osm_way_id') or (layer=='lines' and p['osm_id'])
                    props = {'kind':kind, 'ref':'w'+way if way else 'r'+p['osm_id']}
                    for k in ('name','sport','wetland','surface'):
                        if p.get(k):
                            props[k] = p[k][:90]
                    if kind in ('orchard','vineyard'):
                        props.update(crop_info(p,geom,hint))
                    if kind in ('harbour','marina'):
                        ports.append(shape(geom))
                    if kind=='beach':
                        beaches.append(shape(geom))
                    if kind=='beach_resort':
                        resorts.append(shape(geom))
                    emit(geom,props)
        for f in json.loads((WORK/'beach.geojson').read_text())['features']:
            p = f['properties']
            if p['coord_status']=='ok':
                stations.append(shape(f['geometry']))
                emit(f['geometry'],dict(kind='station',name=p['name'],date=p['last_sample_date']))
        # 僅在本島封閉海岸、浴場、沙灘與測站相符時提供海側參考範圍。
        with (WORK/'shore.jsonl').open() as shore:
            islands = list(polygonize(shape(json.loads(line)['geometry']) for line in shore))
        mainland = max(islands,key=lambda p:p.area)
        if not mainland.is_valid or not 3 < mainland.area < 3.5:
            raise ValueError('Check Taiwan mainland coastline before rebuilding')
        for resort in resorts:
            sand = [b for b in beaches if b.is_valid and resort.intersects(b)]
            if not sand or not mainland.intersects(resort) or min(resort.distance(pt) for pt in stations)>.002:
                continue
            zone = resort.buffer(.006)
            dry = unary_union([p.intersection(zone) for p in islands if p.intersects(zone)] + sand)
            sea = zone.difference(dry.buffer(.00009))
            if sea.geom_type in ('MultiPolygon','Polygon') and not sea.is_empty:
                emit(mapping(sea),dict(kind='offshore'))
        # Satellite-assisted candidates only. Never treat an entire buffer as water.
        prepare(mainland)
        sand = [b for b in beaches if b.is_valid and mainland.intersects(b)]
        # Include harbour approaches where a beach-only buffer can stop in mid-channel.
        approaches = [p.buffer(.007,quad_segs=3) for p in ports if p.is_valid and mainland.distance(p)<.001]
        zones = unary_union([b.buffer(.004,quad_segs=3) for b in sand]+approaches)
        for zone in getattr(zones,'geoms',[zones]):
            dry = unary_union([p.intersection(zone) for p in islands if p.intersects(zone)] +
                              [b for b in sand if b.intersects(zone)])
            candidate = zone.difference(dry.buffer(.00013,quad_segs=2)).simplify(.00002)
            if candidate.geom_type in ('MultiPolygon','Polygon') and not candidate.is_empty:
                emit(mapping(candidate),dict(kind='coast_hint'))
        # Coarse inland hints only. Never publish the detector geometry as a parcel boundary.
        public_water = SOURCE / 'intermediate/fishery/aquaculture_water_satellite/aquaculture_water_satellite_pmtiles_input.geojson'
        with public_water.open() as stream:
            detections = json.load(stream)['features']
        plain = []
        for f in detections:
            p = f['properties']
            if p.get('nlsc_code') != '0102' or p.get('solar_symbiotic') is not False or any(
                    p.get(k) for k in ('solar_suspect','overlaps_solar','overlaps_lake','mountain_fp')):
                continue
            g = shape(f['geometry'])
            if g.is_valid and mainland.intersects(g):
                plain.append(g.simplify(.0001).buffer(.0008,quad_segs=2))
        areas = unary_union(plain).intersection(mainland.buffer(-.00018,quad_segs=2))
        for region in getattr(areas,'geoms',[areas]):
            if region.area > .000002:
                emit(mapping(region.simplify(.00005)),dict(kind='pond_plain'))
        # Keep nearby villages on the landward side of the mapped coastline.
        inland = unary_union([p.simplify(.0003).buffer(.009,quad_segs=2)
                              for p in getattr(areas,'geoms',[areas]) if p.area > .00001])
        inland = inland.intersection(mainland.buffer(-.00015,quad_segs=2))
        for region in getattr(inland,'geoms',[inland]):
            if region.area > .00001:
                emit(mapping(region.simplify(.000035)),dict(kind='pond_inland'))
        # Closed coastlines only. At runtime this seaward band also needs
        # a coherent water classification and a low, unobstructed surface.
        land = unary_union([p for p in islands if p.is_valid])
        marine = land.buffer(.018,quad_segs=2).difference(land.buffer(.00006,quad_segs=2))
        for region in getattr(marine,'geoms',[marine]):
            if region.geom_type=='Polygon' and region.area>.00001:
                emit(mapping(region.simplify(.000025)),dict(kind='outer_coast'))
    print(counts, flush=True)
    subprocess.run(['tippecanoe','-f','-q','-o',str(WORK/'landscape.pmtiles'),'-l','landscape',
                    '-Z13','-z13','-d14','-b0','-pf','-pk','--no-line-simplification',
                    '--no-tiny-polygon-reduction',str(path)],check=True)
    (WORK/'landscape.pmtiles').replace('data/landscape.pmtiles')


if __name__ == '__main__':
    if '--fetch' in sys.argv:
        fetch()
    if '--extract' in sys.argv:
        extract()
    build()
