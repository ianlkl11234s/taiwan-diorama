"""Build the actual generator's fixed 800 m scenes, with a reusable typed-array cache."""
import argparse,json,shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
from sources import fetch

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('ids',nargs='*')
parser.add_argument('--output',type=Path,default=Path('work/landmark-studio/packs'))
parser.add_argument('--refresh',action='store_true')
parser.add_argument('--port',type=int,default=4391)
args=parser.parse_args()
args.output.mkdir(exist_ok=True,parents=True)
sites=json.loads(Path('web/places/landmark-studio/sites.json').read_text())
serialize="""()=>JSON.stringify(__last,(k,v)=>{
  if(!ArrayBuffer.isView(v)&&!(v instanceof ArrayBuffer))return v;
  const bytes=new Uint8Array(v.buffer||v,v.byteOffset||0,v.byteLength);
  let text='';
  for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return {binary:btoa(text),type:v.constructor.name}
})"""
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page()
    page.route('https://*.itsmigu.com/**',fetch)
    page.goto(f'http://127.0.0.1:{args.port}/web/gen/test.html')
    page.wait_for_function('!!window.__gen')
    for key in args.ids or sites:
        x,y=sites[key]['center']
        path=args.output/(key+'.json')
        if path.exists() and not args.refresh:
            meta=json.loads(path.read_text())['meta']
            if meta['center']!={'lon':x,'lat':y} or meta['size_m']!=800:
                raise ValueError('Pack parameters changed, use --refresh for '+key)
            continue
        # A cold PMTiles download can exceed the generator's optional layer timeout.
        for attempt in range(2):
            result=page.evaluate('p=>__gen.run(p)',dict(lon=x,lat=y,size_m=800,name=key,seed=20261211))
            if 'error' in result:raise RuntimeError(result)
            if page.evaluate('!!__last.meta.satellite'):break
        else:raise RuntimeError('WorldCover unavailable for '+key+'; inspect sources before proceeding')
        tmp=path.with_suffix('.tmp')
        tmp.write_text(page.evaluate(serialize))
        tmp.replace(path)
        print(key,path)
    browser.close()
