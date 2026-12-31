"""Produce one field-check row per frame / road, preserving all suspect IDs."""
import csv
import json
import sys
from collections import defaultdict
from pathlib import Path

DOC=Path(__file__).resolve().parents[3]/'docs/building-evidence'


def groups(rows):
    cases=defaultdict(list)
    for r in rows:
        if r['action']!='hold':
            continue
        if not r['source']:
            # No OSM ID survives generation. Don't pool unrelated buildings.
            cases[(r['frame'],'building-'+str(r['id']))].append((r,None))
        for hit in r['source']:
            cases[(r['frame'],'feature-'+str(hit['feature']))].append((r,hit))
    for (frame,key),items in sorted(cases.items(),key=lambda x:(-len(x[1]),x[0])):
        bids=[r['bid'] for r,_ in items]
        if len(set(bids))!=len(items):
            raise ValueError('Repeated source copy')
        hits=[h for r,h in items if h]
        yield [frame,key,len(items),items[0][0]['place'],
               hits[0]['kind'] if hits else '',max((h['depth_m'] for h in hits),default=''),
               ' '.join(str(v) for v in sorted(bids)),
               ' '.join(str(r['id']) for r,h in sorted(items,key=lambda v:v[0]['bid'])),
               ' '.join(sorted({r['match'] for r,h in items})), 'hold']


def write(output,rows):
    writer=csv.writer(output,lineterminator='\n')
    writer.writerow(['frame','tile_feature_or_building','count','place','road_kind','max_sample_depth_m',
                     'frame_indices','building_ids','comparison','action'])
    writer.writerows(groups(rows))


if __name__=='__main__':
    write(sys.stdout,map(json.loads,(DOC/'road-review.jsonl').read_text().splitlines()))
