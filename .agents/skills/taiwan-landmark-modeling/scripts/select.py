"""Plan an ordered batch and persist progress separately from model files."""
import argparse
import json
import math
import re
from pathlib import Path

root = Path(__file__).resolve().parents[4]
p = argparse.ArgumentParser(description=__doc__)
p.add_argument('--mode', choices=['new','next','refine','review','research'],default='next')
for key in ('county','district','name','type','batch','done'):
    p.add_argument('--'+key)
p.add_argument('--near',nargs=2,type=float,metavar=('LON','LAT'))
p.add_argument('-n',type=int,default=5)
p.add_argument('--resume',action='store_true')
p.add_argument('--stage',choices=['candidate','researched','modeling','modeled','integrated-preview','visual-review','verified','needs-refinement','blocked','finished'])
args=p.parse_args()
rows=json.loads((root/'docs/landmark-studio/catalog.json').read_text())
lookup={r['id']:r for r in rows}
if args.near and not (118 <= args.near[0] <= 123 and 21 <= args.near[1] <= 27):
    p.error('Use WGS84 longitude then latitude in Taiwan')
if args.stage and not args.done:
    p.error('Stage requires --done ID')
if args.n<1 or (args.resume or args.done) and not args.batch:
    p.error('Use a positive limit and a named batch for checkpoint operations')
if args.batch and not re.fullmatch('[a-zA-Z0-9_-]+',args.batch):
    p.error('Use letters, digits, underscores and dashes')
file=root/'work/landmark-studio/jobs'/f'{args.batch}.json'
def key(r):
    if args.near:
        x,y=args.near
        return math.hypot((r['lon']-x)*math.cos(math.radians(y)),r['lat']-y)
    return (-r['priority'],r['id'])
def match(r):
    if args.name and args.name!=r['id'] and args.name.replace('台','臺') not in r['name'].replace('台','臺'):return False
    if any(v and v.replace('台','臺')!=r[k] for k,v in [('county',args.county),('district',args.district),('type',args.type)]):return False
    if args.mode=='review':return r['modelVersion'] is not None
    if args.mode=='refine':return bool(r['existing'] or r['modelVersion'])
    if args.mode=='research':return True
    if (root/'web/places/landmark-studio/models'/(r['id']+'.js')).exists():return False
    return not r['existing'] and not r['modelVersion'] and r['status'] in ('candidate','researched')

if args.resume or args.done:
    if not file.exists():p.error('Unknown batch')
    job=json.loads(file.read_text())
    if args.done:
        if args.done not in job or not args.stage:p.error('Select a batch ID and stage')
        if job[args.done]=='finished':p.error('Already finished')
        job[args.done]=args.stage
else:
    if args.batch and file.exists():p.error('Existing batch, use --resume')
    job={r['id']:r['status'] for r in sorted(filter(match,rows),key=key)[:args.n]}
if not job and not args.resume:
    p.error('No eligible candidates. Check names and mode, or research the site first.')
if args.batch and (not args.resume or args.done):
    file.parent.mkdir(parents=True,exist_ok=True)
    tmp=file.with_suffix('.tmp')
    tmp.write_text(json.dumps(job,indent=2))
    tmp.replace(file)
for k,status in job.items():
    if status!='finished':
        r=lookup[k]
        print(k,r['name'],r['county']+r['district'],r['type'],status,r['source'])
