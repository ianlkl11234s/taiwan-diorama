from playwright.sync_api import sync_playwright
from pathlib import Path
import json,shutil,sys
out=Path('work/landmark-studio')
out.mkdir(exist_ok=True,parents=True)
rows=json.loads(Path('public/landmarks/index.json').read_text())
reviewed={r['id']:r for r in json.loads(Path('docs/landmark-studio/catalog.json').read_text()) if r['visual']=='pass'}
assert len(rows)==len(reviewed) and {r['id'] for r in rows}==set(reviewed)
for row in rows:
    src=reviewed[row['id']]
    assert src['preview'] and src['modelVersion']
    assert all(row[k]==src[k] for k in ('county','district','lon','lat','feature'))
    assert row['name']==src['name'].replace('ˍ','・')
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=shutil.which('chromium'))
    for w in (390,1280):
        a=b.new_page(viewport=dict(width=w,height=900))
        errors=[]
        a.on('pageerror',lambda e:errors.append(str(e)))
        a.goto((sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:4394')+'/landmarks/')
        a.wait_for_selector('article img')
        assert a.locator('article').count()==len(rows)
        assert a.locator('article').evaluate_all('els=>els.map(el=>el.id)')==[r['id'] for r in rows]
        a.evaluate("""()=>Promise.all([...document.querySelectorAll('article img')].map(img=>{
          img.loading='eager';return img.decode()
        }))""")
        assert a.evaluate("""()=>performance.getEntriesByType('resource').every(
          entry=>!entry.name.endsWith('-before.webp')&&!entry.name.endsWith('-area.webp'))""")
        assert a.evaluate("""async ()=> {
          for(const card of document.querySelectorAll('article')) {
            for(const suffix of ['-before','-area']) {
              const img=new Image();
              img.src='./'+card.id+suffix+'.webp';
              await img.decode();
              if(img.naturalWidth!==480 || img.naturalHeight!==360) return false;
            }
          }
          return true;
        }""")
        assert a.evaluate('document.documentElement.scrollWidth===innerWidth')
        a.screenshot(path=out/f'gallery-{w}.png')
        search=a.locator('input[type=search]')
        search.fill('白沙岬')
        assert a.locator('article').count()==1
        a.get_by_text('看街區',exact=True).click()
        a.locator('article img').evaluate('img=>img.decode()')
        assert 'lon=121.076' in a.locator('article a').get_attribute('href')
        for suffix in ('-area','-before'):
            assert all((Path('public/landmarks')/(r['id']+suffix+'.webp')).exists() for r in rows)
        a.locator('.compare').click()
        a.locator('dialog img').evaluate_all('images=>Promise.all(images.map(img=>img.decode()))')
        assert a.locator('dialog').is_visible()
        slider=a.locator('input[type=range]')
        slider.press('ArrowLeft')
        assert slider.input_value()=='49'
        area=slider.bounding_box()
        a.mouse.click(area['x']+area['width']*.64,area['y']+area['height']/2)
        assert 60<int(slider.input_value())<70
        assert a.locator('dialog').evaluate('node=>node.scrollWidth===node.clientWidth')
        a.screenshot(path=out/f'compare-{w}.png')
        a.keyboard.press('Escape')
        assert not a.locator('dialog').is_visible()
        search.fill('baishajia')
        assert a.locator('article').count()==1
        search.fill('台北')
        assert a.locator('article').count()
        search.fill('XXXX')
        assert a.locator('article').count()==0
        search.fill('')
        a.locator('select').select_option(label='燈塔')
        assert a.locator('article').count()==sum(r['kind']=='燈塔' for r in rows)
        assert not errors,errors
        print(w,len(rows),a.title())
        a.close()
