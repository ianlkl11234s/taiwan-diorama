"""Decode all paired images from the offline archive, including retakes."""
import json
import tempfile
from pathlib import Path
from urllib.parse import urlparse
from zipfile import ZipFile
from render import ROOT, session, sync_playwright, digest


def check():
    with tempfile.TemporaryDirectory() as tmp, ZipFile(ROOT.with_suffix('.zip')) as z:
        base=Path(tmp)
        if len(z.namelist())!=len(set(z.namelist())) or z.testzip():
            raise ValueError('Archive corrupt')
        for path in z.namelist():
            if not (base/path).resolve().is_relative_to(base):
                raise ValueError('Path outside archive')
        z.extractall(base)
        for cp in base.rglob('checkpoint.json'):
            for name,fingerprint in json.loads(cp.read_text())['images'].items():
                if digest(cp.parent/name)!=fingerprint:
                    raise ValueError('Image mismatch '+name)
        with sync_playwright() as p:
            browser=session(p)
            page=browser.new_page()
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            # The managed browser disallows file: navigation. Serve only the
            # extracted contents on an intercepted loopback origin, no network.
            def serve(route):
                url=urlparse(route.request.url)
                path=(base/url.path.lstrip('/')).resolve()
                if url.hostname=='127.0.0.1' and path.is_relative_to(base) and path.is_file():
                    route.fulfill(path=path)
                else:
                    route.abort()
            page.route('**/*',serve)
            page.goto('http://127.0.0.1:4379/index.html')
            result=page.evaluate("""async()=>{
                const urls=new Set();
                for(const row of rows){
                  select.value=row.key;
                  draw();
                  const imgs=[...document.images];
                  if(!imgs.length || imgs.length!==row.views.length*2) throw Error(row.key);
                  for(const img of imgs){
                    await img.decode();
                    if(img.naturalWidth!==400 || img.naturalHeight!==300) throw Error(img.src);
                    urls.add(img.src);
                  }
                }
                q.value=String(rows[0].hosts[0]);
                filter();
                if(select.length!==1 || select.value!==rows[0].key) throw Error('Host lookup');
                q.value='';filter();move(1);
                if(select.value!==rows[1].key) throw Error('Navigation');
                return [rows.length,urls.size];
            }""")
            browser.close()
        if errors or result!=[len((base/'scene-progress.jsonl').read_text().splitlines()),len(list(base.rglob('*.png')))]:
            raise ValueError((result,errors))
        print('Decoded frames, PNGs',result)


if __name__=='__main__':
    check()
