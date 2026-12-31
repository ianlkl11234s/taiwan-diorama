"""Supplement an obstructed street view using the same compiled city viewer."""
import argparse
import datetime
from pathlib import Path
import subprocess
from render import (HERE, ROOT, VIEW, digest, inputs, read, write, start, save,
                    sync_playwright, open_lab, session, serve)

EXTRA=ROOT/'reverse'


def shoot(page,errors,job):
    site,args,tag=job
    key=site['name']
    base=read(ROOT/key/'checkpoint.json')
    if base['tag']!=tag or 'reverse' in base['shots']:
        raise ValueError('Stale or already has a reverse pair '+key)
    folder=EXTRA/key
    folder.mkdir(parents=True,exist_ok=True)
    page.evaluate('s=>labAPI.load(s)',site)
    page.evaluate("a=>{document.querySelector('#lab').contentWindow.__sceneInput=a}",args)
    current=page.evaluate("labAPI.show('after')")
    if current['active']!=base['active'] or current['metrics']!=base['metrics']:
        raise ValueError('Different attachments '+key)
    raw=page.evaluate(VIEW+".__sceneShot('reverse',0)")
    if errors:
        raise RuntimeError(errors)
    hashes={}
    pair=save(folder,'reverse',raw,hashes)
    write(folder/'checkpoint.json',dict(tag=tag,images=hashes,pair=pair,date=str(datetime.date.today()),
                                         runner=digest(Path(__file__))))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--frames',required=True)
    parser.add_argument('--running',action='store_true')
    a=parser.parse_args()
    jobs=inputs()
    if not a.running:
        subprocess.run(['node',HERE/'viewer.mjs'],check=True)
    server=None if a.running else start()
    try:
        with sync_playwright() as p:
            browser=session(p)
            page,errors=open_lab(browser)
            page.set_viewport_size(dict(width=400,height=358))
            page.route('**/assets/*',serve)
            page.route('**/web/viewer.html?*',serve)
            for key in a.frames.split(','):
                shoot(page,errors,jobs[key])
            browser.close()
    finally:
        if server:
            server.terminate()
            server.wait()
