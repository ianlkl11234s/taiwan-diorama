"""Read back the generated streets for a second, independent 2-D test.
Run with the frozen 769d89c lab on 4379. No viewer or tile edits.
"""
import argparse
import hashlib
import json
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent/'relief'))
from compare import WORK, OUT, read, write, digest, session, open_lab, sync_playwright

DEST = WORK/'road-pack'
DOC = HERE.parents[2]/'docs/building-evidence'


def reviewed_frames():
    return {r['site']['name']:r for path in DOC.glob('hills-*.jsonl')
            if path.stem.removeprefix('hills-').isdigit()
            for r in map(json.loads,path.read_text().splitlines())}


def export(browser, key, resume, version, reviews):
    # The tracked ledger has everything necessary for historical rows. Only
    # an unrecorded frame needs a local terrain checkpoint.
    cp = reviews.get(key) or read(OUT/key/'checkpoint.json')
    site = cp['site']
    if site['name'] != key or cp['landmark'] or cp.get('seed',20261211) != 20261211:
        raise ValueError('Expected ordinary frame')
    dest = DEST/(key+'.json')
    ids = sorted(w['id'] for w in cp['walls'])
    tag = hashlib.sha256(json.dumps([version, cp['tag'], ids]).encode()).hexdigest()
    sha = dest.with_suffix('.sha256')
    if resume and dest.exists() and sha.exists() and sha.read_text() == digest(dest) and read(dest)['tag'] == tag:
        return
    page,errors = open_lab(browser)
    try:
        page.evaluate('s=>labAPI.load(s)',site)
        data = page.evaluate("""ids=>{
          const p=document.querySelector('#lab').contentWindow.__last;
          const buildings=p.buildings.filter(b=>ids.includes(b.id)).map(({id,rings,src})=>({id,rings,src}));
          return {buildings,roads:p.roads.map(({pts,c,b,layer})=>({pts,c,b,layer})),
            center:p.meta.center, size:p.meta.size_m, date:p.meta.osm.pbf_date};
        }""",ids)
        if errors or data['size'] != site['size_m'] or any(
                abs(site[v]-data['center'][v])>1e-9 for v in ('lon','lat')):
            raise ValueError((key,errors,data['center']))
        write(dest,dict(tag=tag,frameTag=cp['tag'],**data))
        sha.write_text(digest(dest))
        print(key,len(ids),len(data['buildings']),len(data['roads']),flush=True)
    finally:
        page.context.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--frames', help='comma-separated relief frame IDs, default all reviewed wall trials')
    parser.add_argument('--resume',action='store_true')
    args = parser.parse_args()
    reviews = reviewed_frames()
    keys = args.frames.split(',') if args.frames else sorted(k for k,r in reviews.items() if r['walls'])
    if not all(len(k)==4 and k.startswith('f') and k[1:].isdigit() for k in keys):
        parser.error('Invalid frame IDs')
    DEST.mkdir(exist_ok=True,parents=True)
    version = [digest(Path(__file__)),digest(WORK/'tiles.json'),
               [digest(p) for p in sorted((WORK/'app/assets').glob('worker-*.js'))]]
    if not version[-1]:
        raise ValueError('Build the pinned lab first')
    with sync_playwright() as p:
        browser = session(p)
        for key in keys:
            export(browser,key,args.resume,version,reviews)
        browser.close()
