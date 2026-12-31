"""Smoke test both offline archives including all referenced local images."""
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from zipfile import ZipFile
from playwright.sync_api import sync_playwright
from capture import WORK,session


class Images(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def do_GET(self):
        name=self.path.lstrip('/')
        if name not in self.server.archive.NameToInfo or not (name=='index.html' or name.endswith('.png')):
            self.send_error(404)
            return
        data=self.server.archive.read(name)
        self.send_response(200)
        self.send_header('Content-Type','image/png' if name.endswith('.png') else 'text/html; charset=utf-8')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__=='__main__':
    with sync_playwright() as pw:
        browser=session(pw)
        for name in ['cohort','finish']:
            root=WORK/name
            page=browser.new_page()
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            server=ThreadingHTTPServer(('127.0.0.1',0),Images)
            server.archive=ZipFile(root.with_suffix('.zip'))
            assert server.archive.testzip() is None
            Thread(target=server.serve_forever,daemon=True).start()
            page.goto(f'http://127.0.0.1:{server.server_port}/index.html')
            count=page.locator('option').count()
            keys=json.loads((root/'observations.json').read_text())
            assert count==len(keys)
            for key in keys:
                page.select_option('select',key)
                assert page.evaluate("""async()=> {
                    const images=[...document.images];
                    await Promise.all(images.map(im=>im.decode()));
                    return images.length>=6 && images.every(im=>im.naturalWidth===384);
                }""")
            page.fill('input','f009')
            assert page.locator('option').count()>0
            assert page.locator('h2').inner_text().startswith('f009')
            page.fill('input','')
            prev=page.locator('h2').inner_text()
            page.click('#next')
            assert page.locator('h2').inner_text()!=prev
            page.click('#prev')
            assert page.locator('h2').inner_text()==prev
            assert not errors,errors
            print(name,count,'OK',flush=True)
            page.close()
            server.shutdown()
            server.server_close()
            server.archive.close()
        browser.close()
