"""Test the optional dist integration using only project tile fixtures."""
from pathlib import Path
import sys
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parents[1]))
from run import session,WORK


HOST='http://127.0.0.1:4379'


def cached(route):
    # Playwright request routing does not capture all fetches inside module
    # Workers. Load the same verified local Worker as capture.py. Do not
    # change TLS policy, production files, or any of the dist viewer scripts.
    root=Path('dist').resolve()
    path=(root/urlparse(route.request.url).path.lstrip('/')).resolve()
    if path.is_dir():
        path=path/'index.html'
    if not path.is_relative_to(root) or not path.is_file():
        route.fulfill(status=404,body='Not found')
    elif path.match('worker-*.js'):
        worker,=(WORK/'live/local/assets').glob('worker-*.js')
        route.fulfill(path=worker)
    else:
        route.fulfill(path=path)


def test(browser,base):
    ctx=browser.new_context(viewport=dict(width=1100,height=820))
    ctx.route(HOST+'/building-review/**',cached)
    ctx.route('https://**',lambda route:route.fulfill(status=404,body='offline'))
    page=ctx.new_page()
    page.add_init_script("localStorage.setItem('diorama.quality','eco')")
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('requestfailed',lambda r:print(r.url[:120],r.failure,flush=True))
    page.on('console',lambda msg:print(msg.text[:140],flush=True) if msg.type in ('error','warning') else None)
    page.set_default_timeout(180000)
    page.goto(base+'#f126/2')
    page.locator('#live').click()
    page.wait_for_selector('#panel:not([hidden]), #retry:not([hidden])')
    assert page.locator('#panel').is_visible(),page.locator('#status').text_content()
    page.locator('.views button').last.click()
    frame=page.frame_locator('iframe')
    canvas=frame.locator('#c')
    box=canvas.bounding_box()
    x,y=box['x']+box['width']*.6,box['y']+box['height']*.55
    camera="document.querySelector('iframe').contentWindow.__diorama.camera()"
    study="document.querySelector('iframe').contentWindow.__roofStudy"
    def rest():
        page.evaluate("""async()=>{const w=document.querySelector('iframe').contentWindow;
          await new Promise(r=>w.requestAnimationFrame(()=>w.requestAnimationFrame(r)))}""")
    rest()
    original=page.evaluate(camera)
    page.mouse.move(x,y)
    page.mouse.down()
    page.mouse.move(x+42,y+14,steps=3)
    page.mouse.up()
    rest()
    # OrbitControls continues damping after pointerup. Wait for <0.01 mm
    # per frame in viewer units, then check the swap itself synchronously.
    page.evaluate("""async()=>{const w=document.querySelector('iframe').contentWindow;
      let last=w.__diorama.camera(),stable=0;
      for(let i=0;i<240;i++){
        await new Promise(r=>w.requestAnimationFrame(r));
        const now=w.__diorama.camera();
        stable=now.every((v,j)=>Math.abs(v-last[j])<1e-8)?stable+1:0;
        if(stable>=3)return;
        last=now;
      }
      throw Error('camera still moving');
    }""")
    rotated=page.evaluate(camera)
    assert rotated!=original
    out=WORK/'live'
    out.mkdir(exist_ok=True,parents=True)
    for i in [1,0,1]:
        before,after=page.locator('.modes button').nth(i).evaluate("""b=>{
            const d=document.querySelector('iframe').contentWindow.__diorama;
            const p=d.camera();
            b.click();
            return [p,d.camera()];
        }""")
        assert before==after
        rest()
        assert page.evaluate(study+'.enabled()')==bool(i)
        assert max(abs(a-b) for a,b in zip(page.evaluate(camera),rotated))<1e-6
        page.screenshot(path=out/f'toggle-{i}.png')
    assert not errors,errors
    page.locator('#back').click()
    page.wait_for_selector('#pair img')
    assert page.url.endswith('#f126/1')
    ctx.close()
    print('dist: rotation, repeat swaps, return ok',flush=True)


if __name__=='__main__':
    if not Path('dist/building-review/live/index.html').is_file():
        raise SystemExit('Build with --dist first')
    with sync_playwright() as pw:
        browser=session(pw)
        test(browser,HOST+'/building-review/')
        browser.close()
