"""Exercise individual edits after the real viewer's campus/landmark/street processing."""
import base64
import json
import subprocess
import sys
from urllib.parse import urlparse
from pathlib import Path

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright
from extract import OUT, HERE, WORK, version, open_lab, session, digest, start, write

SCRIPTS = HERE/'support'
VIEWS = {'top':[172,74,64],'angle':[145,45,165],'far':[145,32,820]}
DIST = OUT/'viewer'


def serve(route):
    path = (DIST/urlparse(route.request.url).path.lstrip('/')).resolve()
    if path.is_relative_to(DIST) and path.is_file():
        route.fulfill(path=path)
    else:
        route.continue_()


def capture(browser, current, name, index):
    folder = OUT/'visual'/f'{name}-{index}'
    folder.mkdir(exist_ok=True,parents=True)
    cp = json.loads((WORK/'runs/all'/name/'checkpoint.json').read_text())
    bundle = json.loads((OUT/'edits'/f'{name}.json').read_text())
    edit = next(e for e in bundle['edits'] if e['index']==index)
    bundle['edits'] = [edit]
    page,errors = open_lab(browser)
    page.on("pageerror",lambda error:print(name,error,flush=True))
    page.on('console',lambda m: print(name,m.text[:300],flush=True) if m.type=='error' else None)
    failures=set()
    page.on('requestfailed',lambda r: failures.add((urlparse(r.url).path,r.failure or 'unknown')))
    page.route('**/assets/*',serve)
    page.route('**/web/viewer.html?*',serve)
    ms = page.evaluate('s=>labAPI.load(s)',cp['site'])
    stats = {}
    sheet = None
    for col,mode in enumerate(['before','after']):
        page.evaluate('args=>document.querySelector("#lab").contentWindow.__support=args',
                      dict(bundle=bundle,current=current,index=index,apply=bool(col)))
        try:
            result = page.evaluate("""async()=>{
              const v=document.querySelector('#lab').contentWindow.document.querySelector('#v');
              let timer;
              try {
                return await Promise.race([labAPI.show('after'),new Promise((_,reject)=>{
                  timer=setInterval(()=>{
                    const error=v.contentWindow?.__diorama?.failed;
                    if(error) reject(Error(error));
                  },150);
                })]);
              } finally { clearInterval(timer); }
            }""")
        except Exception:
            print(errors,flush=True)
            raise
        proof = page.evaluate("""()=>document.querySelector('#lab').contentWindow.document
            .querySelector('#v').contentWindow.__proof""")
        local = proof.pop('index')
        tanks = [t[:4]+[local]+t[5:] for t in edit['tanks']]
        result['localIndex'] = local
        if proof != dict(rings=edit['to' if col else 'from'],host=edit['id'],tanks=tanks):
            raise ValueError((name,proof))
        result['pitchSkips'] = page.evaluate("""()=>document.querySelector('#lab').contentWindow.document
            .querySelector('#v').contentWindow.__pitchSkips??[]""")
        if col and result['pitchSkips']!=stats['before']['pitchSkips']:
            raise ValueError('Different pitch fallback')
        result.pop('changes')
        print(name,mode,round(result['loadMs']),flush=True)
        for r,(label,cam) in enumerate(VIEWS.items()):
            data = page.evaluate('cam=>labAPI.capture(cam)',cam)
            path = folder/f'{label}-{mode}.png'
            path.write_bytes(base64.b64decode(data.pop('image').split(',')[1]))
            im = Image.open(path).convert('RGB')
            if im.width<500 or sum(n>0 for n in im.convert('L').histogram())<40:
                raise ValueError('Blank frame')
            w,h = 512,round(512*im.height/im.width)
            if sheet is None:
                sheet = Image.new('RGB',(2*w,3*h))
            sheet.paste(im.resize((w,h),Image.Resampling.LANCZOS),(w*col,h*r))
            if col:
                if data['camera']!=stats['before'][label]['camera']:
                    raise ValueError('Camera drift')
                diff = ImageChops.difference(im,Image.open(folder/f'{label}-before.png').convert('RGB'))
                data['changedPixels'] = sum(diff.convert('L').histogram()[1:])
                if label=='top' and not data['changedPixels']:
                    raise ValueError('No visible change')
            result[label]=data
        stats[mode]=result
    if errors:
        raise RuntimeError(errors)
    if failures:
        print(name,'Resource failures',sorted(failures),flush=True)
    sheet.save(folder/'sheet.jpg',quality=95)
    write(folder/'perf.json',dict(packMs=ms,views=VIEWS,failures=sorted(failures),**stats))
    write(folder/'checkpoint.json',dict(site=cp['site'],**current,edit=edit,seed=20261211,
        viewer=digest(SCRIPTS/'viewer.mjs'),guard=digest(SCRIPTS/'guard.js'),link=digest(SCRIPTS/'link.js'),capture=digest(Path(__file__)),
        images={p.name:digest(p) for p in sorted(folder.glob('*.png'))}))
    page.close()


if __name__ == '__main__':
    cases = [arg.split(':') for arg in sys.argv[1:] if arg!='--running']
    if not cases:
        raise SystemExit('Specify fNNN:index pairs, e.g. f005:4205')
    current = dict(**version(),support=digest(SCRIPTS/'fit.js')[:16])
    subprocess.run(['node',SCRIPTS/'summary.mjs',*(k for k,i in cases)],check=True)
    subprocess.run(['node',SCRIPTS/'viewer.mjs'],check=True)
    server = None if '--running' in sys.argv else start()
    try:
        with sync_playwright() as p:
            browser=session(p)
            failed=[]
            for key,i in cases:
                try:
                    capture(browser,current,key,int(i))
                except Exception as exc:
                    print(key,str(exc)[:400],flush=True)
                    failed.append((key,i))
                finally:
                    for context in list(browser.contexts):
                        context.close()
            if failed:
                raise RuntimeError(f'Incomplete visuals: {failed}')
            browser.close()
    finally:
        if server:
            server.terminate()
            server.wait()
