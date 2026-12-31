"""Reproducible inspection of app-generated packs. Run from the project root."""
import argparse, base64, csv, datetime, hashlib, json, math, os, shutil, subprocess, sys, time, tempfile
from pathlib import Path
from urllib.request import urlopen
from sources import ROOT, WORK, SRC, tiles, digest, probe

HERE=Path(__file__).resolve().parent
URL='http://127.0.0.1:4379/scripts/building-evidence/index.html'
VIEWS={'top':[172,72,2.25], 'angle':[145,45,2.5], 'far':[145,30,6.65]}
SIZE=(768,610)
DATE=str(datetime.date.today())
os.chdir(ROOT)

def write(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f: tmp=Path(f.name)
    tmp.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')
    tmp.replace(path)

def frame(key,name,region,x,y,size,batch=None,box=None):
    dy=size/221600
    dx=size/(222640*math.cos(math.radians(y)))
    return dict(name=key,title=name,region=region,lon=x,lat=y,size_m=size,batch=batch,
                bbox=box or [round(i,7) for i in (x-dx,y-dy,x+dx,y+dy)])

def select(a):
    cases=[frame(*r) for r in json.loads((HERE/'frames.json').read_text())]
    queue=[]
    with open('docs/coverage-queue.csv',encoding='utf-8-sig') as f:
        for r in csv.DictReader(f):
            box=[float(r[k]) for k in ('west','south','east','north')]
            w,s,e,n=box
            queue.append(frame(r['id'],r['name'],r['county'],(e+w)/2,(n+s)/2,1400,r['batch'],box))
    both=cases+queue
    norm=lambda s:s.replace('台','臺')
    if a.point:
        x,y,r=a.point
        if not(117<=x<=123 and 21<=y<=27 and 400<=r<=1500): raise ValueError('臺灣經緯度、半徑 400–1500 m')
        key=f'point-{x}-{y}-{r}'
        return [frame(key,key,'自選',x,y,round(2*r))]
    if a.frames:
        wanted=a.frames.split(',')
        return [{s['name']:s for s in both}[k] for k in dict.fromkeys(wanted)]
    if a.place: result=[s for s in both if norm(a.place) in norm(s['title']) or a.place==s['name']]
    elif a.region: result=[s for s in both if norm(a.region) in norm(s['region'])]
    elif a.batch: result=[s for s in queue if s['batch']==a.batch]
    elif a.all: result=queue
    elif a.holdout: result=cases[12:]
    else: result=cases[:12]
    if not result: raise ValueError('範圍沒有已登記取景框，請用 --point')
    return result

def revision(names):
    h=hashlib.sha256()
    for file in names:
        h.update(str(file.relative_to(ROOT)).encode())
        h.update(file.read_bytes())
    return h.hexdigest()[:16]

def prepare():
    manifest=tiles(['buildings','osm','poi','canopy','rail'])
    for key,name in SRC['files'].items():
        if name.startswith(('v5/','v6/')):
            manifest[key]=[name,digest(ROOT/'data'/Path(name).name)]
    write(WORK/'tiles.json',manifest)
    return revision([WORK/'tiles.json', ROOT/'web/data-sources.json'])

def start():
    subprocess.run(['node',HERE/'lab.mjs','--build'],check=True)
    server=subprocess.Popen(['node',HERE/'lab.mjs'])
    for _ in range(60):
        time.sleep(.25)
        if server.poll() is not None: raise RuntimeError('預覽埠已占用')
        try:
            with urlopen(URL,timeout=1) as r:
                if r.status==200: return server
        except OSError: pass
    server.terminate()
    raise RuntimeError('隔離預覽未啟動')

def session(p):
    opts=['--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--use-gl=angle','--use-angle=gl-egl','--enable-precise-memory-info']
    return p.chromium.launch(executable_path=shutil.which('chromium'),args=opts,
        env={**os.environ,'LP_NUM_THREADS':'3','EGL_PLATFORM':'surfaceless','LIBGL_ALWAYS_SOFTWARE':'1'})

def open_lab(browser):
    errors=[]
    page=browser.new_page(viewport=dict(width=SIZE[0],height=SIZE[1]),device_scale_factor=1)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text[:400]) if 'Shader Error' in m.text else None)
    page.add_init_script("localStorage.setItem('diorama.quality','eco')")
    page.goto(URL+'?auto')
    page.wait_for_function('!!window.labAPI')
    return page,errors


def execute(handle,site,folder,a):
    page,errors=handle
    errors.clear()
    try:
        ms=page.evaluate('s=>labAPI.load(s)',site)
        if not a.visual_only:
            report=page.evaluate('labAPI.audit()')
            write(folder/'issues.json',report.pop('issues'))
            write(folder/'overlay.json',report.pop('overlays'))
            write(folder/'audit.json',report)
        if a.visual or a.visual_only:
            from PIL import Image
            captures={}
            for mode in ['before','after']:
                stats=page.evaluate('args=>labAPI.show(...args)',[mode,a.type or ''])
                write(folder/(mode+'-changes.json'),stats.pop('changes'))
                print(site['name'],mode,round(stats['loadMs']),flush=True)
                for label,camera in VIEWS.items():
                    view=page.evaluate('args=>labAPI.capture(args)',camera)
                    image=folder/f'{label}-{mode}.png'
                    image.write_bytes(base64.b64decode(view.pop('image').split(',')[1]))
                    with Image.open(image) as im:
                        if im.width<500 or im.height<300 or sum(n>0 for n in im.convert('L').histogram())<40:
                            raise ValueError('blank capture')
                    if mode=='after' and view['camera']!=captures['before'][label]['camera']:
                        raise ValueError('camera drift')
                    stats[label]=view
                captures[mode]=stats
            write(folder/'perf.json',dict(packMs=ms,views=VIEWS,**captures))
        if errors: raise RuntimeError(errors)
    finally:
        if a.visual or a.visual_only: page.close()

def generator_version():
    inputs=sorted(p for p in (ROOT/'web').rglob('*') if p.suffix in {'.js','.json','.html'})
    inputs+=sorted(p for p in HERE.iterdir() if p.suffix in {'.js','.mjs','.html'} and p.name!='audit.js')
    return revision(inputs+[ROOT/'package-lock.json'])

def run(a):
    sites=select(a)
    if a.research:
        probe()
        print('範圍',len(sites),'舊佇列',sum(s['batch'] is not None for s in sites))
        return
    data=prepare()
    gen=generator_version()
    jobs=[]
    for site in sites:
        folder=WORK/'runs'/(a.type or 'all')/site['name']
        folder.mkdir(parents=True,exist_ok=True)
        stamp=folder/'checkpoint.json'
        meta=dict(site=site,data=data,generator=gen,kind=a.type,views=VIEWS,viewport=list(SIZE))
        old=json.loads(stamp.read_text()) if stamp.exists() else {}
        valid=all(old.get(k)==v for k,v in meta.items())
        meta['quality']=digest(HERE/'audit.js')[:16]
        done=(valid and old.get('audit') and old.get('quality')==meta['quality']
              and all((folder/k).exists() for k in ('audit.json','issues.json','overlay.json')))
        seen=valid and old.get('visual') and (folder/'perf.json').exists() and (folder/'after-changes.json').exists() and all((folder/f'{k}-{m}.png').exists() for k in VIEWS for m in ['before','after'])
        partial=valid and old.get('partial') and old.get('quality')==meta['quality'] and (folder/'raw.json').exists()
        if a.resume and not old.get('incomplete') and (done or partial or a.visual_only) and (seen or not (a.visual or a.visual_only)):
            continue
        jobs.append((site,folder,meta,done,seen))
    print('selected',len(sites),'pending',len(jobs),flush=True)
    if not jobs and not a.serve: return
    server=None if a.running else start()
    failures=[]
    try:
        if a.serve:
            if server is None: raise ValueError('Use --serve or --running, not both')
            server.wait()
            return
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            b=session(p)
            handle=None
            for site,folder,meta,done,seen in jobs[:a.limit]:
                try:
                    if not handle or handle[0].is_closed(): handle=open_lab(b)
                    # A partial restart must not make an old completion marker valid.
                    stamp=folder/'checkpoint.json'
                    write(stamp,dict(**meta,date=DATE,audit=bool(done and a.visual_only),
                        visual=bool(seen and not (a.visual or a.visual_only)),incomplete=True))
                    execute(handle,site,folder,a)
                    write(folder/'checkpoint.json',dict(**meta,date=DATE,audit=bool(done or not a.visual_only),
                        visual=bool(seen or a.visual or a.visual_only)))
                    print('checkpoint',site['name'],flush=True)
                except Exception as e:
                    if handle: handle[0].close()
                    if '沒有陸地' in str(e) and not (a.visual or a.visual_only):
                        raw=subprocess.check_output(['node',HERE/'review/tiles.mjs',*[str(site[k]) for k in ('lon','lat','size_m')]])
                        write(folder/'raw.json',json.loads(raw))
                        write(stamp,dict(**meta,date=DATE,audit=False,visual=False,partial='no-land'))
                        print('PARTIAL',site['name'],'raw only',flush=True)
                        continue
                    failures.append(site['name'])
                    print('ERROR',site['name'],e,flush=True)
                    if len(failures)>=5: break
            b.close()
    finally:
        if server: server.terminate(); server.wait()
    if failures: sys.exit('重跑 --resume '+','.join(failures))

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    g=p.add_mutually_exclusive_group()
    for key in ['place','region','frames','batch']: g.add_argument('--'+key)
    g.add_argument('--point',type=float,nargs=3,metavar=('LON','LAT','RADIUS_M'))
    for key in ['all','holdout']: g.add_argument('--'+key,action='store_true')
    for key in ['resume','visual','visual-only','research','serve','running']: p.add_argument('--'+key,action='store_true')
    p.add_argument('--type',choices='row walkup addition tower arcade factory farm market school hill'.split())
    p.add_argument('--limit',type=int)
    run(p.parse_args())
