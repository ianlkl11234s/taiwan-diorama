from playwright.sync_api import sync_playwright
import shutil,sys
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=shutil.which('chromium'))
    for w in (390,1280):
        a=b.new_page(viewport=dict(width=w,height=900))
        a.goto((sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:4394')+'/landmarks/')
        a.wait_for_selector('article img')
        a.evaluate("()=>Promise.all([...document.images].map(img=>{img.loading='eager';return img.decode()}))")
        assert a.evaluate('document.documentElement.scrollWidth===innerWidth')
        a.screenshot(path=f'work/landmark-studio/gallery-{w}.png')
        a.locator('input').fill('白沙岬')
        assert a.locator('article').count()==1
        a.get_by_text('看街區',exact=True).click()
        a.locator('article img').evaluate('img=>img.decode()')
        assert 'lon=121.076' in a.locator('article a').get_attribute('href')
        print(w, a.title())
