"""Decode the packaged archive with Chromium without network access."""
import hashlib
import json
from urllib.parse import urlparse
import zipfile

from compare import OUT, session, sync_playwright


def check():
    with zipfile.ZipFile(OUT/'comparison.zip') as archive, sync_playwright() as p:
        stats=json.loads(archive.read('relief-results.json'))
        rows=[json.loads(line) for line in archive.read('relief-progress.jsonl').splitlines()]
        expected=set()
        for row in rows:
            key=row['site']['name']
            cp=json.loads(archive.read(f'{key}/checkpoint.json'))
            proof=hashlib.sha256(json.dumps([cp['tag'],cp['images'],cp['elevation']],sort_keys=True).encode()).hexdigest()
            if row['review']['proof']!=proof:
                raise ValueError(key+' mismatched review')
            for name,sha in cp['images'].items():
                path=f'{key}/{name}'
                if hashlib.sha256(archive.read(path)).hexdigest()!=sha:
                    raise ValueError(path)
                expected.add(path)
        def respond(route):
            url=urlparse(route.request.url)
            path=url.path[1:]
            if url.netloc!='gallery.invalid' or path not in expected|{'index.html'}:
                route.abort()
                return
            route.fulfill(body=archive.read(path),content_type='image/png' if path.endswith('.png') else 'text/html')
        browser=session(p)
        page=browser.new_page()
        page.route('**/*',respond)
        page.goto('http://gallery.invalid/index.html')
        names=page.evaluate("""async()=>Promise.all(Array.from(document.images,async img=>{
          img.loading='eager';
          await img.decode();
          if(img.naturalWidth!==400||img.naturalHeight!==300) throw Error('wrong image size');
          return img.getAttribute('src');
        }))""")
        frames=page.locator('section').count()
        browser.close()
        if set(names)!=expected or len(expected)!=len(names) or len(names)!=stats['images'] or frames!=stats['frames']:
            raise ValueError('Mismatched gallery')
        print('Verified gallery',frames,'frames,',len(names),'PNGs')


if __name__=='__main__':
    check()
