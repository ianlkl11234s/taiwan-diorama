"""Replay audited wall trials minus source conflicts, on the pinned lab only."""
import json
from pathlib import Path
import subprocess
import sys

import compare
from compare import WORK, VIEW, session, read, save, write, open_lab, serve, sync_playwright, digest

HERE=Path(__file__).resolve().parent
BASE=HERE.parents[2]
OUT=(WORK/'guarded').resolve()


def replace(text,anchor,insert):
    if text.count(anchor)!=1:
        raise ValueError('Check frozen viewer '+anchor)
    return text.replace(anchor,insert)


def build():
    # pinned.py copied this module into its git-archive workspace.
    if BASE.name!='base-769d89c' or not (BASE/'ready').is_file():
        raise ValueError('Use pinned.py guarded')
    source=HERE.parent/'relief'
    viewer=replace((source/'viewer.mjs').read_text(),'work/evidence/relief/','work/evidence/guarded/')
    hook=replace((source/'shoot.js').read_text(),'  for(const {bid,bottom} of walls)',"""
  const blocked=walls.filter(w=>site.guard.some(([id,bid])=>id===w.id && bid===w.bid));
  if(blocked.length!==site.guard.length)throw Error('Stale road review');
  for(const item of blocked) walls.splice(walls.indexOf(item),1);
  for(const {bid,bottom} of walls)""")
    hook=replace(hook,'    for(const w of walls){',"""
    for(const w of blocked){
      if(Math.abs(low[w.bid]-w.base)>.001)throw Error('Changed blocked foundation');
    }
    for(const w of walls){""")
    hook=replace(hook,'return {walls,hold,','return {walls,hold,blocked,')
    (HERE/'shoot.js').write_text(hook)
    (HERE/'guarded.mjs').write_text(viewer)
    subprocess.run(['node',HERE/'guarded.mjs'],cwd=BASE,check=True)


def replay(browser,key,blocked):
    src=WORK/'relief'/key/'checkpoint.json'
    cp=read(src)
    if cp['site']['name']!=key or cp['landmark'] or cp['seed']!=20261211:
        raise ValueError('Unexpected scene')
    expected=[w for w in cp['walls'] if [w['id'],w['bid']] in blocked]
    if len(expected)!=len(blocked):
        raise ValueError('Check source IDs')
    if not blocked and cp['walls']:
        raise ValueError('For reframing only, use a terrain-only scene')
    page,errors=open_lab(browser)
    page.set_viewport_size(dict(width=400,height=358))
    page.route('**/assets/*',serve)
    page.route('**/web/viewer.html?*',serve)
    page.evaluate('s=>labAPI.load(s)',cp['site'])
    page.evaluate("s=>{document.querySelector('#lab').contentWindow.__reliefSite=s}",
                  dict(**cp['site'],guard=blocked))
    info=page.evaluate("()=>labAPI.show('before')")
    if (info['blocked']!=expected or info['walls']!=[w for w in cp['walls'] if w not in expected]
            or info['edits']!=cp['edits'] or info['landmark']):
        raise ValueError('Stale scenario')
    dest=OUT/key
    dest.mkdir(exist_ok=True,parents=True)
    hashes,shots={},{}
    for label in ['top','angle','detail']+['wall-'+str(w['bid']) for w in expected]:
        pose=cp['shots'][label]['pose'].copy()
        if not blocked and label!='detail':
            # Pull the wide camera target inside a conservative margin.
            limit=cp['site']['size_m']/2-pose[2]*.65
            pose[3:5]=[max(-limit,min(limit,v)) for v in pose[3:5]]
        view=page.evaluate('a=>'+VIEW+'.__reliefShot("detail",a)',pose)
        shots[label]=save(dest,label,view,hashes)
    if errors:
        raise ValueError(errors)
    write(dest/'checkpoint.json',dict(tag=cp['tag'],parent=digest(src),guard=blocked,
          shots=shots,images=hashes))
    print(key,len(expected),[s['changed'] for s in shots.values()],flush=True)
    page.context.close()


if __name__=='__main__':
    keys=sys.argv[1:]
    if not keys or any(len(k)!=4 or k[0]!='f' or not k[1:].isdigit() for k in keys):
        raise SystemExit('Expected ordinary frame IDs')
    doc=BASE.parents[1]/'docs/building-evidence'
    rows=list(map(json.loads,(doc/'road-review.jsonl').read_text().splitlines()))
    source=list(map(json.loads,(doc/'wall-road-hold.jsonl').read_text().splitlines()))
    for key in keys:
        cp=read(WORK/'relief'/key/'checkpoint.json')
        checked=[r for r in rows if r['frame']==key]
        if sorted((r['id'],r['bid'],r['frameTag']) for r in checked)!=sorted(
                (w['id'],w['bid'],cp['tag']) for w in cp['walls']):
            raise ValueError('Missing or stale street review '+key)
        blocked={(r['id'],r['bid']) for r in checked if r['action']=='hold'}
        if any((r['id'],r['bid']) not in blocked for r in source if r['frame']==key):
            raise ValueError('Unexpected approval '+key)
    rows=[r for r in rows if r['action']=='hold']
    compare.OUT=OUT
    build()
    with sync_playwright() as p:
        browser=session(p)
        for key in keys:
            replay(browser,key,[[r['id'],r['bid']] for r in rows if r['frame']==key])
        browser.close()
