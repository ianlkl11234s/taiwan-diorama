"""Capture real interactive preview controls with the project's cached tile server."""
import argparse
import base64
import hashlib
import io
import json
from pathlib import Path
import sys
from urllib.parse import urlparse
from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parents[1]))
from run import session,digest,WORK

ROOT=(WORK/'live/local').resolve()
OUT=WORK/'live/review'
PREFIX='/building-review/live/'
HOST='http://127.0.0.1:4379'
SITES=json.loads((HERE/'sites.json').read_text())

def serve(route):
    url=urlparse(route.request.url)
    path=(ROOT/(url.path[len(PREFIX):] or 'index.html')).resolve()
    if path.is_relative_to(ROOT) and path.is_file():
        route.fulfill(path=path)
    else:
        route.fulfill(status=404,body='Not found')


def render(page):
    return page.evaluate("""async()=>{
      const w=document.querySelector('iframe').contentWindow;
      const d=w.__diorama, study=w.__roofStudy;
      await new Promise(r=>w.requestAnimationFrame(()=>w.requestAnimationFrame(r)));
      const {renderer,buildings}=d._dbg(), info=renderer.info;
      info.autoReset=false;info.reset();
      const t=performance.now();
      try {
        d.renderNow();
        const gl=renderer.getContext();
        gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
        const ms=performance.now()-t;
        if(gl.getError() || gl.isContextLost() || !info.render.calls) throw Error('WebGL error');
        return {enabled:study.enabled(),vertices:buildings.geometry.attributes.position.count,
          camera:d.camera(),calls:info.render.calls,triangles:info.render.triangles,
          ms,geometries:info.memory.geometries,image:renderer.domElement.toDataURL('image/png')};
      } finally {info.autoReset=true}
    }""")


def shoot(browser,key,tag):
    folder=OUT/key
    folder.mkdir(exist_ok=True,parents=True)
    page=browser.new_page(viewport=dict(width=960,height=840),device_scale_factor=1)
    page.set_default_timeout(180000)
    errors=[]
    page.on('pageerror',lambda err:errors.append(str(err)))
    page.on('console',lambda msg:print(key,msg.text[:200],flush=True) if msg.type in ('warning','error') else None)
    page.add_init_script("localStorage.setItem('diorama.quality','eco')")
    page.context.route(HOST+PREFIX+'**',serve)
    try:
        page.goto(HOST+PREFIX+'#'+key)
        page.add_style_tag(content="main{height:720px;flex:none}iframe{width:960px;height:720px}")
        page.wait_for_selector('#panel:not([hidden]), #retry:not([hidden])')
        if page.locator('#panel').is_hidden():
            raise ValueError(page.locator('#status').text_content())
        meta=page.evaluate("""()=>{const w=document.querySelector('iframe').contentWindow;
            const {rows,chosen,vertices}=w.__roofStudy;
            return {rows,chosen,vertices,packMs:window.__roofDemo.packMs,readyMs:performance.now()}}""")
        print(key,meta['vertices'],flush=True)
        shots={}
        for i,label in enumerate(['block','roof','edge']):
            page.locator('.views button').nth(i).click()
            pair=[]
            for j,mode in enumerate(['before','after']):
                page.locator('.modes button').nth(j).click()
                result=render(page)
                if result['enabled']!=bool(j) or result['vertices']!=meta['vertices'][j]:
                    raise ValueError('Wrong version')
                im=Image.open(io.BytesIO(base64.b64decode(result.pop('image').split(',')[1]))).convert('RGB')
                if min(im.size)<300 or im.width*3!=im.height*4 or sum(n>0 for n in im.convert('L').histogram())<16:
                    raise ValueError(('Wrong size or blank',im.size))
                path=folder/f'{label}-{mode}.webp'
                im.save(path,lossless=True)
                pair.append((result,im))
                result['sha256']=digest(path)
            if pair[0][0]['camera']!=pair[1][0]['camera']:
                raise ValueError('Moving camera')
            diff=ImageChops.difference(pair[0][1],pair[1][1])
            shots[label]=dict(images=[r for r,im in pair],bounds=diff.getbbox(),dimensions=im.size)
            print(key,label,im.size,diff.getbbox(),flush=True)
        page.locator('.modes button').first.click()
        if render(page)['enabled'] or errors:
            raise ValueError(errors or 'Failed to restore')
        if len(meta['rows'])>1:
            page.locator('#next').click()
            page.locator('#prev').click()
            if not page.locator('#which').text_content().startswith('第 '+str(meta['chosen']+1)+' /'):
                raise ValueError('Invalid roof navigation')
        page.locator('.views button').first.click()
        page.screenshot(path=folder/'page.png')
        cp=folder/'checkpoint.json'
        tmp=cp.with_suffix('.tmp')
        tmp.write_text(json.dumps(dict(tag=tag,**meta,shots=shots)))
        tmp.replace(cp)
    finally:
        page.context.close()


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('frames',nargs='*')
    p.add_argument('--resume',action='store_true')
    args=p.parse_args()
    if not (ROOT/'index.html').is_file():
        p.error('Build with --local first')
    tag=hashlib.sha256(''.join(digest(f) for f in [Path(__file__),*sorted(ROOT.rglob('*'))] if f.is_file()).encode()).hexdigest()
    with sync_playwright() as pw:
        browser=session(pw)
        for key,*_ in SITES:
            if args.frames and key not in args.frames:
                continue
            cp=OUT/key/'checkpoint.json'
            if args.resume and cp.exists():
                c=json.loads(cp.read_text())
                if c['tag']==tag and all(digest(cp.parent/f'{label}-{side}.webp')==record['sha256']
                    for label,s in c['shots'].items() for side,record in zip(['before','after'],s['images'],strict=True)):
                    continue
            shoot(browser,key,tag)
        browser.close()
