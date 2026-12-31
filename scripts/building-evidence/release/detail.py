"""Supplement only occluded wall views, without hiding neighbouring buildings."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'relief'))
from compare import OUT, WORK, VIEW, session, read, save, write, open_lab, serve, sync_playwright, digest


def inspect(browser,key,bids):
    folder=OUT/key
    cp=read(folder/'checkpoint.json')
    page,errors=open_lab(browser)
    page.set_viewport_size(dict(width=400,height=358))
    page.route('**/assets/*',serve)
    page.route('**/web/viewer.html?*',serve)
    page.evaluate('s=>labAPI.load(s)',cp['site'])
    page.evaluate("s=>{document.querySelector('#lab').contentWindow.__reliefSite=s}",cp['site'])
    info=page.evaluate("()=>labAPI.show('before')")
    if info['walls']!=cp['walls'] or info['edits']!=cp['edits']:
        raise ValueError('Scene changed')
    dest=WORK/'wall-review'/key
    dest.mkdir(exist_ok=True,parents=True)
    hashes,shots={},{}
    for bid in bids:
        label='wall-'+str(bid)
        a,e,d,x,y,z=cp['shots'][label]['pose']
        pose=[a,7,2.2,x,y,z-.18]
        view=page.evaluate('a=>'+VIEW+'.__reliefShot("detail",a)',pose)
        shots[label]=save(dest,label,view,hashes)
    if errors:
        raise ValueError(errors)
    write(dest/'checkpoint.json',dict(tag=cp['tag'],parent=digest(folder/'checkpoint.json'),
        shots=shots,images=hashes))
    print(key,[s['changed'] for s in shots.values()],flush=True)
    page.context.close()


if __name__=='__main__':
    with sync_playwright() as p:
        browser=session(p)
        for arg in sys.argv[1:]:
            key,*bids=arg.split(',')
            inspect(browser,key,bids)
        browser.close()
