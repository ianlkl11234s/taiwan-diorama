#!/usr/bin/env python3
"""抓一所大學周邊的輸入資料，放進 work/campus/<代號>/（不進 git）。已有的檔案不重抓。

用法：python3 scripts/campus/fetch.py ncku [其他代號…]，或 all
需要：pmtiles、tippecanoe-decode（Homebrew），Python 的 pyproj、geopandas、shapely、Pillow、duckdb。

  buildings.json  目前圖磚裡的建物（data-sources.json 指定的版本）
  osm.json        道路、分區、水體
  outlines.json   Overture 原始輪廓與分段量體（圖磚把跨邊界的建物切掉一半，用這份補回）
  school.geojson  各級學校範圍圖（內政部國土測繪中心，政府資料開放授權條款第 1 版）
  addr.json       門牌點：位置、路名、號、樓層（縣市政府，政府資料開放授權條款第 1 版）
  ortho.png       正射影像拼圖。只供本機量測與核對，不進 git、不發布
"""
import csv, json, math, re, subprocess, sys, time, urllib.parse, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SITES = json.loads((Path(__file__).parent / 'sites.json').read_text())
SCHOOLS = 'https://www.tgos.tw/tgos/VirtualDir/Product/5f346c6b-edde-4fe7-8685-5585c0fb7852/各級學校範圍圖_121_1151110.zip'
UA = {'User-Agent': 'Mozilla/5.0'}
PAD = 0.0012
OVERTURE = '2026-11-18.0'   # 與圖磚同一版，輪廓才對得上


def get(url, path, timeout=100):
    if not path.exists():
        url = urllib.parse.quote(url, safe=':/?&=%')
        subprocess.run(['curl', '-fsSL', '-k', '--max-time', str(timeout), '-A', UA['User-Agent'], '-o', str(path) + '.part', url], check=True)
        Path(str(path) + '.part').rename(path)
    return path


def tiles(site, out):
    src = json.loads((ROOT / 'web/data-sources.json').read_text())
    w, s, e, n = site['bbox']
    box = f'--bbox={w - PAD},{s - PAD},{e + PAD},{n + PAD}'
    for key, name in (('buildings', 'buildings'), ('osm', 'osm')):
        dst = out / f'{name}.json'
        if dst.exists():
            continue
        pm = out / f'{name}.pmtiles'
        ver, _, file = src['files'][key].partition('/')
        local = ROOT / f'work/p1/out_{ver}' / file   # 本機剛做好、還沒上線的版本優先
        subprocess.run(['pmtiles', 'extract', str(local) if local.exists() else src['base'] + src['files'][key], str(pm), box], check=True, capture_output=True)
        dst.write_bytes(subprocess.run(['tippecanoe-decode', '-z14', '-Z14', str(pm)], check=True, capture_output=True).stdout)


def outlines(names):
    """幾個地點一起查，只掃一次雲端檔案。"""
    want = {k: SITES[k]['bbox'] for k in names if not (ROOT / 'work/campus' / k / 'outlines.json').exists()}
    if not want:
        return
    import duckdb
    con = duckdb.connect()
    con.execute("INSTALL spatial; LOAD spatial; INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2'; SET threads=4")
    hit = lambda x0, y0, x1, y1, b: x0 < b[2] + PAD and x1 > b[0] - PAD and y0 < b[3] + PAD and y1 > b[1] - PAD
    where = ' OR '.join(f'(bbox.xmin < {e + PAD} AND bbox.xmax > {w - PAD} AND bbox.ymin < {n + PAD} AND bbox.ymax > {s - PAD})' for w, s, e, n in want.values())
    rows = {k: [] for k in want}
    for kind in ('building', 'building_part'):
        for a, b, c, d, g, *box in con.execute(f'''
            SELECT names.primary, height, num_floors, min_height, ST_AsGeoJSON(geometry), bbox.xmin, bbox.ymin, bbox.xmax, bbox.ymax
            FROM read_parquet('s3://overturemaps-us-west-2/release/{OVERTURE}/theme=buildings/type={kind}/*', hive_partitioning=1)
            WHERE bbox.xmin < 122.2 AND bbox.xmax > 118 AND bbox.ymin < 26.5 AND bbox.ymax > 21.8 AND ({where})''').fetchall():
            for k, q in want.items():
                if hit(*box, q):
                    rows[k].append(dict(kind=kind, name=a, h=b, f=c, min_h=d, geometry=json.loads(g)))
    for k, r in rows.items():
        (ROOT / 'work/campus' / k).mkdir(parents=True, exist_ok=True)
        (ROOT / 'work/campus' / k / 'outlines.json').write_text(json.dumps(r, ensure_ascii=False))


def school(site, out):
    dst = out / 'school.geojson'
    if dst.exists() or not site.get('school'):   # 車站沒有校區
        return
    import geopandas as gpd
    from shapely.geometry import box
    shared = out.parent / 'schools'
    if not shared.exists():
        z = get(SCHOOLS, out.parent / 'schools.zip')
        with zipfile.ZipFile(z) as f:
            f.extractall(shared)
    g = gpd.read_file(next(shared.rglob('*.shp'))).to_crs(4326)
    g = g[g.BLOCKNAME.fillna('').str.contains(site['school']) & g.intersects(box(*site['bbox']))]
    if not len(g):
        sys.exit('學校範圍圖裡找不到：' + site['school'])
    g[['BLOCKNAME', 'YYYYMM', 'geometry']].to_file(dst, driver='GeoJSON')
    print('校區', list(g.BLOCKNAME))


FULL = str.maketrans('０１２３４５６７８９', '0123456789')
DIGIT = {c: i for i, c in enumerate('零一二三四五六七八九')}


def number(s):
    s = s.translate(FULL)
    if s.isdigit():
        return int(s)
    total = cur = 0
    for ch in s:
        if ch in DIGIT:
            cur = DIGIT[ch]
        elif ch == '十':
            total += (cur or 1) * 10
            cur = 0
    return total + cur


def door_url(spec):
    """政府資料開放平臺的資料集編號，加上挑檔案用的字樣（年度或行政區）。"""
    d = json.loads(get(f"https://data.gov.tw/api/v2/rest/dataset/{spec['dataset']}", ROOT / f"work/campus/dataset-{spec['dataset']}.json").read_text())['result']
    hit = [x['resourceDownloadUrl'] for x in d['distribution'] if (x.get('resourceFormat') or '').upper() == 'CSV' and spec.get('match', '') in (x.get('resourceDescription') or '')]
    if not hit:
        sys.exit('門牌資料集裡找不到：' + str(spec))
    return hit[-1].strip()


def addresses(site, out):
    dst = out / 'addr.json'
    if dst.exists() or not site.get('addresses'):   # 有些縣市沒有開放門牌
        return
    from pyproj import Transformer
    back = Transformer.from_crs(4326, 3826, always_xy=True)
    fwd = Transformer.from_crs(3826, 4326, always_xy=True)
    w, s, e, n = site['bbox']
    x0, y0 = back.transform(w - PAD, s - PAD)
    x1, y1 = back.transform(e + PAD, n + PAD)
    pts = {}
    spec, parts = site['addresses'], site['addresses'].get('match', '')
    for part in parts if isinstance(parts, list) else [parts]:   # 新竹市按行政區分檔，要全部讀
        spec = dict(spec, match=part)
        src = get(door_url(spec), out.parent / f"addresses-{spec['dataset']}-{part}.csv", 200)
        head = src.open('rb').read(4000)
        enc = 'utf-8-sig' if re.search('[坐座]標', head.decode('utf-8', 'ignore')) or b'x_3826' in head else 'cp950'
        with src.open(encoding=enc, errors='replace') as f:
            rows = csv.DictReader(f)
            # 各縣市欄名不同；新竹市只有一欄完整地址
            want = dict(x='橫[坐座]標|x_3826', y='縱[坐座]標|y_3826', road='街[、或]?路段|street|^地址$', place='^地區$', lane='^巷$|^lane$', alley='^弄$|^alley$', no='^號樓?$|^number$')
            col = {k: next((c for c in rows.fieldnames if re.search(t, c)), None) for k, t in want.items()}
            if not (col['x'] and col['y'] and col['road']):
                sys.exit(f'門牌欄位認不得：{rows.fieldnames}')
            for r in rows:
                try:
                    x, y = float(r[col['x']]), float(r[col['y']])
                except ValueError:
                    continue
                if not (x0 < x < x1 and y0 < y < y1):
                    continue
                if col['no']:
                    road, lane, no = r[col['road']] or col['place'] and r[col['place']] or '', (r[col['lane']] or '') + (r[col['alley']] or ''), r[col['no']] or ''
                else:
                    road, lane, no = re.match('(.*?(?:路|街|大道)(?:.段)?|)((?:[^號]*[巷弄])?)(.*)', r[col['road']]).groups()
                p = pts.setdefault((round(x, 1), round(y, 1)), dict(x=x, y=y, road=road, lane=lane, no=None, floor=0, units=0))
                m = re.search('([0-9０-９一二三四五六七八九十]+)樓', no)
                if m and '地下' not in no:
                    p['floor'] = max(p['floor'], number(m.group(1)))
                m = re.match('([0-9０-９]+)', no)
                if m:
                    k = int(m.group(1).translate(FULL))
                    p['no'] = k if p['no'] is None else min(p['no'], k)
                p['units'] += 1
    rows = []
    for p in pts.values():
        lon, lat = fwd.transform(p.pop('x'), p.pop('y'))
        rows.append(dict(lon=round(lon, 7), lat=round(lat, 7), **p))
    dst.write_text(json.dumps(rows, ensure_ascii=False))
    print('門牌點', len(rows))


def photo(site, out, z=19):
    dst = out / 'ortho.png'
    if dst.exists():
        return
    from PIL import Image
    N = 2 ** z
    w, s, e, n = site['bbox']
    fx = lambda lo: (lo + 180) / 360 * N
    fy = lambda la: (1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * N
    x0, x1, y0, y1 = int(fx(w)), int(fx(e)), int(fy(n)), int(fy(s))
    cache = out / 'tiles'
    cache.mkdir(exist_ok=True)

    def one(t):
        p = cache / f'{t[0]}_{t[1]}.jpg'
        for k in range(3):
            if p.exists():
                return t, p
            try:
                url = f'https://wmts.nlsc.gov.tw/wmts/PHOTO2/default/GoogleMapsCompatible/{z}/{t[1]}/{t[0]}'
                p.write_bytes(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20).read())
            except OSError:
                time.sleep(1 + k)
        return t, None

    with ThreadPoolExecutor(3) as ex:
        got = list(ex.map(one, [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]))
    lost = [t for t, p in got if p is None]
    if lost:
        sys.exit(f'影像缺 {len(lost)} 片，再跑一次即可續抓')
    im = Image.new('RGB', ((x1 - x0 + 1) * 256, (y1 - y0 + 1) * 256))
    for (x, y), p in got:
        im.paste(Image.open(p).convert('RGB'), ((x - x0) * 256, (y - y0) * 256))
    im.save(dst)
    (out / 'ortho.json').write_text(json.dumps(dict(z=z, x0=x0, y0=y0)))
    print('影像', im.size)


if __name__ == '__main__':
    names = list(SITES) if sys.argv[1:] == ['all'] else sys.argv[1:]
    t = time.time()
    with ThreadPoolExecutor(1) as cloud, ThreadPoolExecutor(3) as ex:
        far = cloud.submit(outlines, names)
        for name in names:   # 一個地點接一個，四份來源同時抓
            out = ROOT / 'work/campus' / name
            out.mkdir(parents=True, exist_ok=True)
            list(ex.map(lambda step: step(SITES[name], out), (tiles, school, addresses, photo)))
            print(name, f'{time.time() - t:.0f}s', flush=True)
        far.result()
    print('完成', f'{time.time() - t:.0f}s')
