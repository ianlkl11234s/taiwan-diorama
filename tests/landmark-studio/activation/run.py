"""Exercise the existing dev-only preview. No production modules are written."""
import argparse
import json
from pathlib import Path
import shutil
import sys
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(root/'scripts/landmark-studio'))
from sources import fetch

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--port',type=int,default=4391)
parser.add_argument('--packs',type=Path,default=Path('work/landmark-studio/packs'))
parser.add_argument('--output',type=Path)
parser.add_argument('--quick',action='store_true',help='Only listed scenes, negative cases and failure rollback')
args=parser.parse_args()
if args.output is None:
    args.output=Path('work/landmark-studio')/('activation-quick.json' if args.quick else 'activation.json')
rules=json.loads((root/'docs/landmark-studio/viewer-allowlist.json').read_text())
ground=json.loads((root/'docs/landmark-studio/geo-report.json').read_text())
sites=json.loads((root/'web/places/landmark-studio/sites.json').read_text())
url=f'http://127.0.0.1:{args.port}/web/gen/test.html'
probe="""async options=>(await import('/tests/landmark-studio/activation/inspect.mjs')).inspect(options)"""

def run(page,key,mode='',fail=False):
    previous=page.url
    location=url+('?studio='+mode if mode else '')
    if previous!=location:
        page.goto(location,wait_until='domcontentloaded')
    return page.evaluate(probe,dict(key=key,raw=(args.packs/(key+'.json')).read_text(),fail=fail))

def check_protected(page):
    targets={'presidential-office','cks-memorial','taipei-dome','taoyuan-arena',
             'sys-memorial','tainan-art-1','tainan-art-2'}
    markers=json.loads((root/'web/landmarks.json').read_text())['landmarks']
    page.route('https://*.itsmigu.com/**',fetch)
    page.goto(url+'?studio=unknown',wait_until='domcontentloaded')
    page.wait_for_function('!!window.__gen')
    result={}
    for mark in markers:
        if mark['id'] not in targets:
            continue
        x,y=mark['at']
        params=dict(lon=x,lat=y,size_m=800,seed=20261211,name=mark['id'])
        generated=page.evaluate('params=>__gen.run(params)',params)
        assert 'error' not in generated,generated
        raw=page.evaluate("""()=>JSON.stringify(__last,(k,v)=>{
          if(!ArrayBuffer.isView(v)&&!(v instanceof ArrayBuffer))return v;
          const bytes=new Uint8Array(v.buffer||v,v.byteOffset||0,v.byteLength);
          let text='';
          for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
          return {binary:btoa(text),type:v.constructor.name}
        })""")
        check=page.evaluate(probe,dict(key=mark['id'],raw=raw))
        assert mark['kind'] in check['named'] and check['protectedGrade'],(mark['id'],check)
        result[mark['id']]=check['named']
        print(mark['id'],check['named'],flush=True)
    assert set(result)==targets
    return result

with sync_playwright() as playwright:
    browser=playwright.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page()
    page.set_default_timeout(90000)
    imports=[]
    page.on('request',lambda r:imports.append(Path(r.url.split('?')[0]).stem)
            if '/landmark-studio/models/' in r.url else None)
    keys=list(rules)+([] if args.quick else [k for k in sites if k not in rules])
    off={key:run(page,key) for key in keys}
    assert run(page,'ntm','unknown')==off['ntm']
    assert not imports,imports
    results={}
    for key in keys:
        active=run(page,key,key)
        assert key in active['groups'] and active['named']==off[key]['named'],(key,active)
        assert sorted(active['groups'])==sorted(set(off[key]['groups'])|{key}),(key,off[key],active)
        assert len([i for i in imports if i==key])==1,(key,imports)
        if not sites[key].get('refine'):
            delta=set(active['removedAt'])-set(off[key]['removedAt'])
            assert delta==set(ground[key]['excluded']),(key,delta,ground[key]['excluded'])
        if key in rules:
            assert active['exact'] and active['protectedGrade'] and not off[key]['groups'],(key,active)
            assert run(page,key)==off[key],key
        results[key]=dict(original=off[key],preview=active)
        print(key,active,flush=True)
    assert sorted(imports)==sorted(keys),imports
    page.route('**/landmark-studio/models/ntm.js*',lambda route:route.abort())
    assert run(page,'ntm','ntm',fail=True)['failed']
    assert run(page,'ntm')==off['ntm']
    protected={} if args.quick else check_protected(page)
    browser.close()
args.output.parent.mkdir(exist_ok=True,parents=True)
args.output.write_text(json.dumps(dict(models=results,protected=protected),ensure_ascii=False,indent=2)+'\n')
print('PASS',len(results),len(protected))
