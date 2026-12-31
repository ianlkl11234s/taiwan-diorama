"""Smoke test dist/building-review via local HTTP. No site deployment."""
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
    def browse(n):
        assert page.locator('#places button').count()==n
        for i in range(n):
            page.locator('#places button').nth(i).click()
            page.locator('#places button').nth(i).and_(page.locator('[aria-current=true]')).wait_for()
            for j in range(3):
                button=page.locator('#views button').nth(j)
                button.click()
                page.wait_for_function('j=>location.hash.endsWith("/"+j)',arg=j)
                ready()
                assert page.evaluate('[...document.querySelectorAll("#pair img")].every(i=>i.src.includes(location.hash.slice(1).replace("/","-")))')
    browse(6)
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
    page.wait_for_function('location.hash==="#f158/0"')
    ready()
    page.locator('#chapters a').last.click()
    page.wait_for_function('location.hash==="#f126/2"')
    ready()
    has_live=Path('dist/building-review/live/index.html').is_file()
    assert page.locator('#live').is_visible()==has_live
    assert page.locator('#live').get_attribute('href')=='live/#f126'
    page.screenshot(path=out/f'roofs-{width}.png',full_page=True)
    browse(6)
    page.reload()
    ready()
    page.locator('#next').click()
    page.wait_for_function('location.hash==="#f248/0"')
    ready()
    page.locator('#chapters a').first.click()
    page.wait_for_function('location.hash==="#f335/1"')
    ready()
    assert not page.locator('#live').is_visible()
    for key in ('f124','f158'):
        page.evaluate('k=>location.hash=k+"/2"',key)
        page.wait_for_function('k=>document.querySelector("#pair img")?.src.includes(k+"-2")',arg=key)
        ready()
        page.screenshot(path=out/f'{key}-{width}.png',full_page=True)
    assert page.locator('aside.roofs a').count()==2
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
                phone=browser.new_page(viewport=dict(width=390,height=800),is_mobile=True,has_touch=True)
                phone.goto(f'http://127.0.0.1:{server.server_port}/building-review/#f126/2')
                phone.wait_for_selector('#pair img')
                assert not phone.locator('#live').is_visible()
                assert phone.locator('#desktop').is_visible()==Path('dist/building-review/live/index.html').is_file()
                phone.screenshot(path='work/evidence/exhibit/touch.png',full_page=True)
                phone.close()
                browser.close()
        finally:
            server.shutdown()
