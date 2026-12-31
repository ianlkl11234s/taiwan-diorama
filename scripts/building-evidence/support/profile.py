"""Repeat a reviewed edit with independent Chromium contexts and reversed order."""
import json
import subprocess
import sys
from statistics import median

from playwright.sync_api import sync_playwright
from visual import OUT, SCRIPTS, VIEWS, WORK, version, session, open_lab, start, digest, write, serve


def measure(browser, current, bundle, site, apply):
    page,errors=open_lab(browser)
    page.route('**/assets/*',serve)
    page.route('**/web/viewer.html?*',serve)
    pack_ms=page.evaluate('s=>labAPI.load(s)',site)
    edit=bundle['edits'][0]
    page.evaluate('args=>document.querySelector("#lab").contentWindow.__support=args',
                  dict(bundle=bundle,current=current,index=edit['index'],apply=apply))
    data=page.evaluate("()=>labAPI.show('after')")
    data.pop('changes')
    rig=page.evaluate("""()=>document.querySelector('#lab').contentWindow.document
        .querySelector('#v').contentWindow.__proof""")
    if rig['host']!=edit['id'] or rig['rings']!=edit['to' if apply else 'from']:
        raise ValueError('Invalid profile target')
    times=[]
    for _ in range(5):
        view=page.evaluate("""async cam=>{
          const {frames,camera,calls,triangles}=await labAPI.capture(cam);
          return {frames,camera,calls,triangles};
        }""",VIEWS['angle'])
        times.extend(view['frames'])
    page.request_gc()
    heap=page.evaluate('performance.memory.usedJSHeapSize')
    if errors:
        raise RuntimeError(errors)
    page.context.close()
    return dict(mode='after' if apply else 'before',packMs=pack_ms,heapMiB=round(heap/1048576,2),
        **data,camera=view['camera'],calls=view['calls'],triangles=view['triangles'],
        framesMs=times,medianMs=round(median(times),1))


if __name__=='__main__':
    key,idx=sys.argv[1].split(':')
    if len(key)!=4 or key[0]!='f' or not key[1:].isdigit():
        raise ValueError('Specify a queue frame and index')
    current=dict(**version(),support=digest(SCRIPTS/'fit.js')[:16])
    bundle=json.loads((OUT/'edits'/f'{key}.json').read_text())
    bundle['edits']=[next(e for e in bundle['edits'] if e['index']==int(idx))]
    site=json.loads((WORK/'runs/all'/key/'checkpoint.json').read_text())['site']
    if '--running' not in sys.argv:
        subprocess.run(['node',SCRIPTS/'viewer.mjs'],check=True)
    server=None if '--running' in sys.argv else start()
    try:
        with sync_playwright() as p:
            browser=session(p)
            results=[]
            for apply in (True,False,False,True):
                item=measure(browser,current,bundle,site,apply)
                if results and item['camera']!=results[0]['camera']:
                    raise ValueError('Camera drift')
                results.append(item)
                print(item['mode'],item['heapMiB'],item['medianMs'],flush=True)
                write(OUT/'profile.json',dict(**current,frame=key,index=int(idx),runs=results))
            browser.close()
    finally:
        if server:
            server.terminate()
            server.wait()
