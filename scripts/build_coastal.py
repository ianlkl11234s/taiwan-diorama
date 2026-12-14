#!/usr/bin/env python3
"""Rebuild web/gen/coastal-sites.json from verified public source snapshots.

Inputs (not copied into this repository):
  - taipei-gis-analytics/data/processed/energy/osm_wind_turbines/
    osm_wind_turbines_20260615.geojson — OpenStreetMap, ODbL-1.0, 812 points.
  - taipei-gis-analytics/data/processed/fishery/aquaculture_cage_net/
    aquaculture_cage_net.geojson — data.gov.tw:127504, OGDL-Taiwan-1.0, 42 polygons.

  - transportation/light_house/lighthouse.geojson — data.gov.tw:6091, OGDL-Taiwan-1.0.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ANALYTICS = ROOT.parent / 'taipei-gis-analytics' / 'data' / 'processed'
OUT = ROOT / 'web' / 'gen' / 'coastal-sites.json'
WIND = ANALYTICS / 'energy' / 'osm_wind_turbines' / 'osm_wind_turbines_20260615.geojson'
CAGES = ANALYTICS / 'fishery' / 'aquaculture_cage_net' / 'aquaculture_cage_net.geojson'


def read(path):
    with path.open(encoding='utf-8') as stream:
        return json.load(stream)


def point_rows(features):
    rows = []
    for feature in features:
        geometry, properties = feature.get('geometry') or {}, feature.get('properties') or {}
        if geometry.get('type') != 'Point' or len(geometry.get('coordinates') or []) < 2:
            continue
        lon, lat = geometry['coordinates'][:2]
        osm_id = properties.get('osm_id')
        if not all(isinstance(value, (int, float)) for value in (lon, lat)) or osm_id is None:
            continue
        rows.append([round(lon, 6), round(lat, 6), osm_id])
    return rows


def cage_rows(features):
    rows = []
    for feature in features:
        geometry, properties = feature.get('geometry') or {}, feature.get('properties') or {}
        rings = geometry.get('coordinates') or []
        if geometry.get('type') != 'Polygon' or not rings or not properties.get('public_no'):
            continue
        ring = [[round(lon, 6), round(lat, 6)] for lon, lat, *_ in rings[0]]
        if len(ring) >= 4:
            rows.append([properties['public_no'], ring])
    return rows


def main():
    wind, cages = read(WIND), read(CAGES)
    towers = read(ANALYTICS / 'transportation/light_house/lighthouse.geojson')
    sites = {'sources': {
        'lighthouses': dict(source='data.gov.tw:6091 / 交通部航港局', license='OGDL-Taiwan-1.0', updated='2026-04-16'),
        'windTurbines': dict(source='OpenStreetMap Taiwan extract', license='ODbL-1.0', updated='2026-06-15'),
        'cageNets': dict(source='data.gov.tw:127504 / 農業部漁業署', license='政府資料開放授權條款-第1版', updated='2026-05-19'),
    }, 'lighthouses': []}
    for feature in towers['features']:
        x, y = feature['geometry']['coordinates']
        if 118 < x < 123 and 21 < y < 27:
            sites['lighthouses'].append([round(x, 6), round(y, 6), feature['properties']['Name']])
    sites['windTurbines'] = point_rows(wind.get('features') or [])
    sites['cageNets'] = cage_rows(cages.get('features') or [])
    if len(sites['windTurbines']) != 812 or len(sites['cageNets']) != 42:
        raise SystemExit(f"unexpected coverage: wind={len(sites['windTurbines'])}, cages={len(sites['cageNets'])}")
    OUT.write_text(json.dumps(sites, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    print(f'wrote {OUT}: {len(sites["windTurbines"])} wind turbines, {len(sites["cageNets"])} cage nets')


if __name__ == '__main__':
    main()
