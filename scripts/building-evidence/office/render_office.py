"""Turntable around one opt-in landmark in the isolated full-scene viewer."""
import argparse
import base64
import datetime
import json
import subprocess
import sys
import time
from pathlib import Path
from urllib.parse import urlparse

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent/'relief'))
from compare import WORK, VIEW, digest, open_lab, read, session, sites, start, version, write

OUT = WORK/'office'
# Azimuth from north, elevation, distance, local east/north and height above base.
POSES = {
    '01-front': [96, 8, 248, 0, 0, 22],
    '02-southeast': [132, 25, 250, 0, 0, 21],
    '03-northeast': [53, 19, 264, 0, 0, 22],
    '04-south': [186, 23, 242, 0, 0, 19],
    '05-southwest': [235, 27, 257, 0, 0, 19],
    '06-west': [276, 21, 265, 0, 0, 21],
    '07-northwest': [326, 32, 275, 0, 0, 18],
    '08-north': [6, 24, 263, 0, 0, 20],
    '09-plan': [96, 89, 232, 0, 0, 18],
    '10-portico': [122, 7, 72, 44, -3, 11],
    '11-crown': [65, 12, 93, 33, -3, 39],
    '12-corner': [133, 17, 106, 35, -50, 15],
    '13-courts': [112, 55, 258, 0, 0, 18],
    '14-city': [119, 30, 490, 0, 0, 15],
}


def serve(route):
    root = OUT/'viewer'
    path = (root/urlparse(route.request.url).path.lstrip('/')).resolve()
    if path.is_relative_to(root) and path.is_file():
        route.fulfill(path=path)
    else:
        route.continue_()


def capture(browser, current, resume):
    page, errors = open_lab(browser)
    page.on('pageerror', lambda e: print('PAGE',str(e)[:240],flush=True))
    page.set_viewport_size(dict(width=1200, height=958))
    page.route('**/assets/*', serve)
    page.route('**/web/viewer.html?*', serve)
    dem = set()
    def requested(req):
        path = urlparse(req.url).path
        if path.startswith('/dem/') and path.endswith('.png'):
            dem.add(path[5:].replace('/', '-'))
    page.context.on('request', requested)
    site = next(sites(['presidential-office']))
    t = time.monotonic()
    pack = page.evaluate('s=>labAPI.load(s)', site)
    page.evaluate("s=>{document.querySelector('#lab').contentWindow.__reliefSite=s}", site)
    result = page.evaluate("()=>labAPI.show('before')")
    load = round((time.monotonic()-t)*1000)
    if not dem or errors:
        raise RuntimeError(errors or 'Missing project DEM')
    current.update(site=site, elevation={n:digest(WORK/'terrain'/n) for n in sorted(dem)},
                   seed=20261211, gpu=result['gpu'])
    checkpoint = OUT/'capture.json'
    previous = read(checkpoint) if resume and checkpoint.exists() else {}
    shots = previous.get('shots', {}) if previous.get('version') == current else {}
    for label, pose in POSES.items():
        old = shots.get(label, {})
        if old and all((OUT/n).is_file() and digest(OUT/n)==sha for n,sha in old['files'].items()):
            continue
        target = [*pose[:5], result['office']['base']+pose[5]]
        view = page.evaluate('a=>'+VIEW+'.__reliefShot("angle",a)', target)
        pair, hashes = [], {}
        for mode, obj in zip(('before','after'), view['images'], strict=True):
            path = OUT/f'{label}-{mode}.png'
            path.write_bytes(base64.b64decode(obj.pop('image').split(',')[1]))
            hashes[path.name] = digest(path)
            im = Image.open(path).convert('RGB')
            if im.size!=(1200,900) or sum(n>0 for n in im.convert('L').histogram())<12:
                raise ValueError('Blank or wrong size '+str(path))
            pair.append(im)
        diff = ImageChops.difference(*pair)
        if errors or not diff.getbbox() or view['images'][0]['calls']!=view['images'][1]['calls']:
            raise RuntimeError(errors or 'Missing difference or draw call drift')
        shots[label] = dict(**view, files=hashes, bounds=diff.getbbox())
        write(checkpoint, dict(version=current, date=str(datetime.date.today()), packMs=pack,
                               loadMs=load, **result, shots=shots))
        print(label, diff.getbbox(), flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--running', action='store_true')
    parser.add_argument('--resume', action='store_true')
    args = parser.parse_args()
    current = version()
    current['office'] = {f:digest(HERE/f) for f in ['office.js','porch.js','viewer.mjs','render_office.py']}
    if json.loads(subprocess.check_output(['node', HERE.parent/'relief/anchors.mjs'])) != read(HERE.parent/'relief/anchors.json'):
        raise ValueError('Approach evidence changed')
    subprocess.run(['node', HERE/'viewer.mjs'], check=True)
    server = None if args.running else start()
    try:
        with sync_playwright() as p:
            browser = session(p)
            capture(browser, current, args.resume)
            browser.close()
    finally:
        if server:
            server.terminate()
            server.wait()


if __name__=='__main__':
    main()
