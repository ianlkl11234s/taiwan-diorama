"""Reshoot reviewed hillside scenes at display resolution, using only the pinned viewer."""
import base64
import io
import json
from pathlib import Path
import sys
from urllib.parse import urlparse

from PIL import Image, ImageChops
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'relief'))
from compare import OUT, WORK, VIEW, session, read, write, open_lab, serve, sync_playwright, digest

CASES={'f124':['angle','detail','wall-214'],'f158':['angle','detail','wall-49'],
       'f008':['angle','detail','wall-174'],'f175':['angle','top','wall-748'],
       'f105':['angle','top','detail'],'f335':['angle','detail','wall-34']}
REVIEWS={r['site']['name']:r for file in Path('docs/building-evidence').glob('hills-*.jsonl')
         if file.stem.removeprefix('hills-').isdigit() for r in map(json.loads,file.read_text().splitlines())}
DEST=WORK/'exhibit'


def high(route):
    root=(OUT/'review-viewer').resolve()
    path=(root/urlparse(route.request.url).path.lstrip('/')).resolve()
    if path.is_relative_to(root) and path.suffix=='.js' and path.is_file():
        text=path.read_text()
        anchor='setSize(400,300,!1)'
        if anchor in text and '__reliefShot' in text:
            route.fulfill(body=text.replace(anchor,'setSize(960,720,!1)'),content_type='text/javascript')
            return
    serve(route)


def capture(browser,key):
    cp=read(OUT/key/'checkpoint.json')
    approved=REVIEWS[key]
    if cp['tag']!=approved['tag'] or cp['images']!=approved['review']['images']:
        raise ValueError('Unreviewed source '+key)
    if any(json.loads(line)['frame']==key for line in Path(
            'docs/building-evidence/wall-road-hold.jsonl').read_text().splitlines()):
        raise ValueError('Road hold in '+key)
    page,errors=open_lab(browser)
    page.set_viewport_size(dict(width=400,height=358))
    page.route('**/assets/*',high)
    page.route('**/web/viewer.html?*',serve)
    page.evaluate('s=>labAPI.load(s)',cp['site'])
    page.evaluate("s=>{document.querySelector('#lab').contentWindow.__reliefSite=s}",cp['site'])
    info=page.evaluate("()=>labAPI.show('before')")
    if info['walls']!=cp['walls'] or info['edits']!=cp['edits']:
        raise ValueError('Scene changed')
    shots={}
    for i,label in enumerate(CASES[key]):
        view=page.evaluate('k=>'+VIEW+'.__reliefShot(k)',label)
        if view['pose']!=cp['shots'][label]['pose']:
            raise ValueError('Camera changed')
        pair=[]
        for mode,record in zip(('before','after'),view['images'],strict=True):
            img=Image.open(io.BytesIO(base64.b64decode(record.pop('image').split(',')[1]))).convert('RGB')
            if img.size!=(960,720):
                raise ValueError(img.size)
            path=DEST/f'{key}-{i}-{mode}.webp'
            img.save(path,lossless=True)
            record['sha256']=digest(path)
            pair.append(img)
        diff=ImageChops.difference(*pair)
        view['bounds']=diff.getbbox()
        if not view['bounds']:
            raise ValueError('No visible changes')
        shots[label]=view
    if errors:
        raise ValueError(errors)
    write(DEST/(key+'.json'),dict(tag=cp['tag'],shots=shots))
    print(key,flush=True)
    page.context.close()


if __name__=='__main__':
    DEST.mkdir(exist_ok=True)
    with sync_playwright() as p:
        browser=session(p)
        for key in sys.argv[1:] or CASES:
            capture(browser,key)
        browser.close()
