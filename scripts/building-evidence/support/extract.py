"""Collect roof dependencies from the actual Worker, never the processed viewer."""
import hashlib
import json
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from run import WORK, HERE, prepare, generator_version, session, open_lab, digest, start, write

OUT = WORK / 'support'
READ = """indices => {
  const {buildings:b,features:f}=document.querySelector('#lab').contentWindow.__last;
  const parents=new Set(b.map(v=>v.on));
  return indices.map(i=>({i,roof:b[i],host:b[b[i].on]??null,
    tanks:f.tanks.filter(t=>t[4]===i),children:parents.has(i)}));
}"""


def version():
    return dict(data=prepare(), generator=generator_version(), quality=digest(HERE/'audit.js')[:16])


def sources(current):
    for cp in sorted((WORK/'runs/all').glob('f[0-9]*/checkpoint.json')):
        d = json.loads(cp.read_text())
        if d.get('partial'):
            continue
        if not d['audit'] or any(d.get(k) != v for k,v in current.items()):
            raise ValueError(f'Rerun audit for {cp}')
        issues = cp.parent/'issues.json'
        pending = [r for r in json.loads(issues.read_text()) if r['type']=='roof' and not r['after']]
        if not pending:
            continue
        tag = hashlib.sha256((digest(cp)+digest(issues)+digest(Path(__file__))).encode()).hexdigest()
        yield d['site'], pending, tag


def extract(page, errors):
    current = version()
    index = {}
    for site, pending, tag in sources(current):
        key = site['name']
        path = OUT/'raw'/f'{key}.json'
        index[key] = tag
        if path.exists() and json.loads(path.read_text()).get('tag')==tag:
            continue
        page.evaluate('s=>labAPI.load(s)',site)
        rows = page.evaluate(READ,[r['index'] for r in pending])
        for row, issue in zip(rows,pending,strict=True):
            roof = row['roof']
            if (roof.get('id') or (row['host'] or {}).get('id')) != issue['id'] or (
                roof['src'] != issue['src'] or roof['on'] != issue['evidence']['parent']):
                raise ValueError(f'Worker drift: {key} {issue["index"]}')
            row['issue'] = issue
        if errors:
            raise RuntimeError(errors)
        write(path,dict(tag=tag,site=site,rows=rows))
        print(key,len(rows),flush=True)
    write(OUT/'index.json',dict(version=current,frames=index))


if __name__ == '__main__':
    server = None if '--running' in sys.argv else start()
    try:
        with sync_playwright() as p:
            browser = session(p)
            extract(*open_lab(browser))
            browser.close()
    finally:
        if server:
            server.terminate()
            server.wait()
