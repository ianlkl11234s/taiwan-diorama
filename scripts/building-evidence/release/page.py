"""Smoke test dist/building-review at a nested base. No site deployment."""
from functools import partial
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
import shutil
import threading

from playwright.sync_api import sync_playwright


class Local(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass


def inspect(browser,url,width):
    page=browser.new_page(viewport=dict(width=width,height=900))
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.goto(url)
    def ready():
        page.wait_for_selector('#stage[aria-busy="false"] #pair img')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert page.evaluate('[...document.querySelectorAll("#pair img")].every(i=>i.naturalWidth===960 && i.naturalHeight===720)')
    ready()
    out=Path('work/evidence/exhibit')
    out.mkdir(exist_ok=True,parents=True)
    page.screenshot(path=out/f'page-{width}.png',full_page=True)
    for i in range(4):
        page.locator('#places button').nth(i).click()
        page.locator('#places button').nth(i).and_(page.locator('[aria-current=true]')).wait_for()
        for j in range(3):
            button=page.locator('#views button').nth(j)
            button.click()
            page.wait_for_function('j=>location.hash.endsWith("/"+j)',arg=j)
            ready()
            assert page.evaluate('[...document.querySelectorAll("#pair img")].every(i=>i.src.includes(location.hash.slice(1).replace("/","-")))')
    for i,v in enumerate([100,50,0]):
        page.locator('#modes button').nth(i).click()
        assert page.locator('#ratio').input_value()==str(v)
    page.locator('#ratio').press('ArrowRight')
    assert page.locator('#ratio').input_value()=='1'
    page.locator('#next').click()
    page.wait_for_function('location.hash==="#f335/0"')
    page.reload()
    ready()
    page.locator('#prev').click()
    page.wait_for_function('location.hash==="#f105/0"')
    ready()
    assert not errors,errors
    page.close()
    print(width,'ok')


if __name__=='__main__':
    if not Path('dist/building-review/index.html').exists():
        raise SystemExit('Run npm run build first')
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory='dist')) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
                for width in [1366,390,320]:
                    inspect(browser,f'http://127.0.0.1:{server.server_port}/building-review/',width)
                browser.close()
        finally:
            server.shutdown()
