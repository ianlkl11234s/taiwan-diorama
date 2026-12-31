"""Re-derive committed TC114 candidates from fresh app Worker packs."""
from pathlib import Path
import json, subprocess, sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from run import ROOT, HERE, prepare, generator_version, session, open_lab, digest, start
from playwright.sync_api import sync_playwright

version=dict(data=prepare(),generator=generator_version(),quality=digest(HERE/'audit.js')[:16])
bundles=json.loads((ROOT/'docs/building-evidence/tc114.json').read_text())['frames']
server=None if '--running' in sys.argv else start()
try:
    with sync_playwright() as p:
        browser=session(p)
        page,errors=open_lab(browser)
        for bundle in bundles:
            page.evaluate('s=>labAPI.load(s)',bundle['site'])
            pack=page.evaluate("""()=>{
              const {buildings,roads,pois,meta,height,landscape,landuse,features}=document.querySelector('#lab').contentWindow.__last;
              return JSON.stringify({buildings,roads,pois,meta,height:[...new Float32Array(height)],landscape,landuse,features});
            }""")
            assert not errors,errors
            subprocess.run(['node',HERE/'review/verify.mjs'],check=True,
                           input='{"version":'+json.dumps(version)+',"pack":'+pack+'}',text=True)
        browser.close()
finally:
    if server: server.terminate(); server.wait()
