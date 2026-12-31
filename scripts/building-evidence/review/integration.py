"""Exercise a patched main build in the same origin as a real, fresh project Worker."""
import json, sys
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from run import WORK, session, open_lab, start, prepare, frame

dist=WORK/'patched-main/dist'
assert (dist/'web/viewer.html').exists(), 'Build integration.patch in work/evidence/patched-main first'
def serve(route):
    path=(dist/urlparse(route.request.url).path.removeprefix('/patched/')).resolve()
    if path.is_relative_to(dist) and path.is_file(): route.fulfill(path=path)
    else: route.abort()

prepare()
server=None if '--running' in sys.argv else start()
try:
    with sync_playwright() as p:
        browser=session(p)
        page,errors=open_lab(browser)
        page.route('**/patched/**',serve)
        page.evaluate('s=>labAPI.load(s)',frame('courtyard','潭雅神綠園道','臺中市',120.6918416,24.2393813,800))
        stats=[]
        for mode in ['off','candidate']:
            result=page.evaluate("""async mode=>{
              const host=document.querySelector('#lab').contentWindow;
              const el=host.document.querySelector('#v'), old=el.contentDocument;
              el.style.display='block';
              el.src='/patched/web/viewer.html?gen=v&style=city&time=0.37&dof=off&lab=compose:0&buildings='+mode;
              const start=performance.now();
              while(el.contentDocument===old || !el.contentWindow.__diorama?.settled){
                if(performance.now()-start>150000) throw Error('patched viewer timeout');
                await new Promise(r=>setTimeout(r,100));
              }
              const d=el.contentWindow.__diorama;
              d.renderSync();
              const {blds,buildings,renderer}=d._dbg(), raw=host.__last.buildings;
              const at=list=>list.find(b=>b.id===14014179050936).rings.length;
              return {mode,raw:at(raw),rings:at(blds),count:blds.length,
                refined:blds.filter(b=>b.refinement).length,
                vertices:buildings.geometry.attributes.position.count,glError:renderer.getContext().getError()};
            }""",mode)
            print(result,flush=True)
            stats.append(result)
        a,b=stats
        assert not errors,errors
        assert a['raw']==b['raw']==a['rings']==1 and b['rings']==2
        assert a['count']==b['count'] and a['refined']==0 and b['refined']>0
        assert not (a['glError'] or b['glError'])
        (WORK/'integration.json').write_text(json.dumps(stats,indent=2)+'\n')
        browser.close()
finally:
    if server: server.terminate(); server.wait()
