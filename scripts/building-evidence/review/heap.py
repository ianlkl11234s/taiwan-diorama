"""Separate the old iframe's transient memory from retained geometry on two scene types."""
import json, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from run import WORK, HERE, prepare, generator_version, session, open_lab, start, frame, write

result=dict(data=prepare(),generator=generator_version(),measurements=[])
server=None if '--running' in sys.argv else start()
try:
    with sync_playwright() as p:
        browser=session(p)
        sites={r[0]:frame(*r) for r in json.loads((HERE/'frames.json').read_text())}
        for key,modes in [('hsinchu',['before','after']),('sanchong',['after','before'])]:
            for mode in modes:
                page,errors=open_lab(browser)
                page.evaluate('s=>labAPI.load(s)',sites[key])
                stats=page.evaluate('m=>labAPI.show(m)',mode)
                page.request_gc()
                heap=page.evaluate('performance.memory.usedJSHeapSize')
                assert not errors,errors
                row=dict(key=key,mode=mode,heapMiB=round(heap/1048576,2),vertices=stats['vertices'],
                         bytes=stats['bytes'],objects=stats['objects'],loadMs=round(stats['loadMs']))
                print(row,flush=True)
                result['measurements'].append(row)
                write(WORK/'heap.json',result)
                page.context.close()
        browser.close()
finally:
    if server: server.terminate(); server.wait()
