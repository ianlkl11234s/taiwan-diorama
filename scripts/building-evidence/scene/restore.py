"""Rebuild exact reviewed dependencies locally, never recreate an approval."""
from contextlib import nullcontext
import argparse
import hashlib
import json
import subprocess
from render import HERE, DOC, ROOT, OUT, version, digest, read, write, open_lab, session, start, sync_playwright
from extract import READ
from run import select

DEST=ROOT/'restored'


def ledger(path):
    return {r['frame']:r for r in map(json.loads,(DOC/path).read_text().splitlines())}


def restore(check_cache=False,running=False,limit=None):
    current=dict(**version(),support=digest(HERE.parent/'support/fit.js')[:16])
    if current!=read(DOC/'cohort-results.json')['version']:
        raise ValueError('Regenerate QA and reviews for new version')
    tips=ledger('finish-progress.jsonl')
    progress=ledger('cohort-progress.jsonl')
    prior=read(DOC/'support-review.json')
    holds=read(DOC/'cohort-diagnostics.json')['isolated']
    expected=read(DOC/'scene-inputs.json')
    sites=select(argparse.Namespace(point=None,frames=','.join(progress)))[:limit]
    requests=[]
    server=browser=None
    with (nullcontext() if check_cache else sync_playwright()) as p:
        try:
            for site in sites:
                key=site['name']
                review=progress[key]
                targets={r['original']:r for r in review['results']}
                for i in review['prior']:
                    targets[i]=dict(id=prior[f'{key}-{i}']['id'],status='reviewed')
                indices=sorted(targets)
                cache=DEST/'raw'/f'{key}.json'
                if check_cache:
                    rows=[r for r in read(OUT/'raw'/f'{key}.json')['rows'] if r['i'] in targets]
                elif cache.is_file() and read(cache)['tag']==expected[key]:
                    rows=read(cache)['rows']
                else:
                    if browser is None:
                        if not running:
                            server=start()
                        browser=session(p)
                        page,errors=open_lab(browser)
                    page.evaluate('s=>labAPI.load(s)',site)
                    rows=page.evaluate(READ,indices)
                    if errors:
                        raise RuntimeError(errors)
                    write(cache,dict(tag=expected[key],rows=rows))
                    print(key,flush=True)
                requests.append(dict(rows=rows,frame=key,current=current,expected=targets,
                    tips=[r['original'] for r in tips.get(key,{}).get('results',[])]))
        finally:
            if browser:
                browser.close()
            if server:
                server.terminate()
                server.wait()
    output=json.loads(subprocess.check_output(['node',HERE/'restore.mjs'],input=json.dumps(requests).encode()))
    overlay=[]
    screened=[]
    for site,item in zip(sites,output,strict=True):
        key=site['name']
        row=item['row']
        screened.append(item['screened'])
        if row['bundle']['edits']:
            overlay.append(row)
        probe=None
        for e in item['screened']['edits']:
            hold=holds.get(f"{key}-{e['index']}")
            if hold:
                probe=dict(edit=e,other=hold['others'][0])
        args=dict(row=row,current=current,probe=probe)
        tag=hashlib.sha256(json.dumps([args,site],sort_keys=True).encode()).hexdigest()
        if tag!=expected[key]:
            raise ValueError('Dependency mismatch '+key)
    print('Verified',len(output),'frames',sum(len(r['bundle']['edits']) for r in overlay),'approved')
    if check_cache or limit is not None:
        return
    for site in sites:
        write(DEST/(site['name']+'.json'),dict(site=site,**current))
    for name,rows in [('overlay',overlay),('screened',screened)]:
        tmp=DEST/(name+'.tmp')
        tmp.write_text(''.join(json.dumps(row,separators=(',',':'))+'\n' for row in rows))
        tmp.replace(DEST/(name+'.jsonl'))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--running',action='store_true')
    parser.add_argument('--check-cache',action='store_true')
    parser.add_argument('--limit',type=int)
    restore(**vars(parser.parse_args()))
