"""Full-scene spot checks without modifying the prior six-case release."""
import argparse
import json
import subprocess

from playwright.sync_api import sync_playwright
from capture import HERE, ROOT, session, start, inputs
import visual


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('keys',nargs='+',help='frame-index, e.g. f046-1636')
    parser.add_argument('--running',action='store_true')
    parser.add_argument('--reverse',action='store_true')
    args=parser.parse_args()
    jobs=inputs()
    visual.OUT=ROOT/'context'
    (visual.OUT/'edits').mkdir(parents=True,exist_ok=True)
    subprocess.run(['node',HERE.parent/'support/viewer.mjs'],check=True)
    server=None if args.running else start()
    try:
        with sync_playwright() as pw:
            browser=session(pw)
            for key in args.keys:
                frame,idx=key.split('-')
                bundle,current,_,pending,_=jobs[frame]
                if int(idx) not in pending:
                    raise ValueError('Unknown candidate '+key)
                (visual.OUT/'edits'/f'{frame}.json').write_text(json.dumps(bundle))
                if args.reverse:
                    cp=json.loads((ROOT/frame/'checkpoint.json').read_text())
                    az=cp['shots'][idx]['top']['camera'][0]+180
                    visual.VIEWS={'top':[az,64,48],'angle':[az,45,92],'far':[az,32,660]}
                visual.capture(browser,current,frame,int(idx))
            browser.close()
    finally:
        if server:
            server.terminate()
            server.wait()
