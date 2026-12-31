"""Replay, then re-audit all queue overlays on freshly generated Worker output in memory."""
import sys,json,subprocess,hashlib
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from run import WORK, HERE, prepare, generator_version, session, open_lab, digest, start, write
from playwright.sync_api import sync_playwright

version=dict(data=prepare(),generator=generator_version(),quality=digest(HERE/'audit.js')[:16])
out=WORK/'replay'
out.mkdir(exist_ok=True)
script=out/'roundtrip.js'
subprocess.run(['node','node_modules/rolldown/bin/cli.mjs',str(HERE/'review/roundtrip.js'),
                '--format','iife','--name','twCheck','--file',str(script)],check=True)
server=None if '--running' in sys.argv else start()
try:
    with sync_playwright() as p:
        browser=session(p)
        page,errors=open_lab(browser)
        page.add_script_tag(path=script)
        result=[]
        for cp in sorted((WORK/'runs/all').glob('f[0-9]*/checkpoint.json')):
            d=json.loads(cp.read_text())
            if d.get('partial'): continue
            assert d['audit'] and all(d.get(k)==v for k,v in version.items()),cp
            changes=cp.parent/'overlay.json'
            edits=json.loads(changes.read_text())
            if not edits: continue
            key=d['site']['name']
            path=out/(key+'.json')
            tag=hashlib.sha256((digest(script)+digest(cp)+digest(changes)).encode()).hexdigest()
            cached=json.loads(path.read_text()) if path.exists() else {}
            if cached.get('tag')!=tag:
                page.evaluate('s=>labAPI.load(s)',d['site'])
                row=page.evaluate('args=>twCheck.check(...args)',[version,dict(**version,frame=key,edits=edits)])
                assert not errors,errors
                assert not row['residual'],row
                cached=dict(tag=tag,**row)
                write(path,cached)
                print(key,row['applied'],flush=True)
            result.append(cached)
        browser.close()
        summary=dict(version=version,frames=len(result),
            **{k:round(sum(r[k] for r in result),2) for k in ('applied','reducedM2','residual','remainingPatches')})
        print(summary)
        write(WORK/'roundtrip.json',summary)
finally:
    if server: server.terminate(); server.wait()
