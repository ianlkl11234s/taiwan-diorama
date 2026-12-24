#!/usr/bin/env python3
"""全臺「哪些地方最值得逐區細修」盤點。只讀資料、只寫 work/inventory/（不進 git）。

用法：python3 scripts/campus/inventory.py
      環境變數 DIORAMA_DIR／ANALYTICS_DIR 可改輸入位置（預設是工作樹旁的兩個 repo，唯讀）。
可中斷續跑：圖磚解碼按經度欄快取在 work/inventory/cache/，OSM 抽取也快取。

優先序公式
  錨點權重 w：見下方常數表（遊客數、古蹟等級、車站等級、大學……）
  框的值得程度 value = min(100, Σ w_i × DECAY^i)，w_i 由大到小，取框內所有錨點
  缺陷程度 defect = 100 × (0.55×guess + 0.20×cut_s + 0.15×needle_s + 0.10×tall_s) × (0.3 + 0.7×size)
      guess    = 門牌猜測比例 + 0.5×衛星推估比例
      cut_s    = min(1, 切半比例 / CUT_FULL)
      needle_s = min(1, 細針數 / NEEDLE_FULL)
      tall_s   = min(1, 推估高樓數 / TALL_FULL)
      size     = min(1, 建物數 / SIZE_FULL)   # 房子很少的框，比例再高也沒什麼好修
  優先序 priority = value × (0.4 + 0.6 × defect/100)
"""
import csv, functools, json, math, os, re, subprocess, sys, time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
O = Path(os.environ.get('DIORAMA_DIR', ROOT.parent / 'taiwan-diorama'))
A = Path(os.environ.get('ANALYTICS_DIR', ROOT.parent / 'taipei-gis-analytics')) / 'data'
OUT = ROOT / 'work/inventory'
CACHE = OUT / 'cache'
PM = Path(os.environ.get('BUILDINGS_PM', ROOT / 'work/p1/out_v7/buildings_z14.pmtiles'))

# ── 可調常數 ────────────────────────────────────────────────
SIDE_M, N_FRAMES, DECAY, MERGE_M = 1400, 400, 0.55, 150
CUT_EDGE_M = 0.4
CUT_FULL, NEEDLE_FULL, TALL_FULL, SIZE_FULL = 0.02, 20, 20, 500
W_VISITOR = 30          # 30×log10(2024 年遊客數/1 萬)：10 萬→30、100 萬→60、1000 萬→90
W_HERITAGE = {'國定古蹟': 40, '重要聚落建築群': 40, '聚落建築群': 25, '直轄市定古蹟': 15, '縣(市)定古蹟': 12,
              '重要文化景觀': 20, '文化景觀': 8, '紀念建築': 6, '歷史建築': 5, '史蹟': 4}   # 考古遺址沒有建物，不計
W_ATTRACTION = {'Culture': 3, 'Urban_Comm': 3, 'Leisure_Arts': 3, 'Other': 1, 'Nature': 0.5}
W_OLD_STREET, W_NIGHT_MARKET = 30, 20
W_STATION = dict(thsr=50, tra0=70, tra1=45, tra=12, metro=10, transfer=10, daily_cap=20)   # daily：每日停靠班次/30
W_UNIV_CAP, W_UNIV_PER = 40, 500     # 學生數/500
W_PORT = {'第一類': 20, '其他': 6}
W_MUSEUM, W_TOP100 = 8, 30

# 來源分類（①有測繪輪廓且樓高不是衛星／門牌猜的 ②衛星或形狀推估 ③門牌猜的）
SURVEYED = ('ov_osm', 'ov_shi', 'v4_permit', 'tc114', 'tc114_est')
# ours2、clsm、osm 是 GlobalBuildingAtlas 的輪廓出處代號，高度都是衛星推估
SATELLITE = ('ov_osm_gba', 'ov_shi_gba', 'ov_est', 'gba', 'ours2', 'clsm', 'osm')
ADDRESS = ('v4_addr', 'v4_addr_h', 'v4_voro')
GBA_HEIGHT = ('ov_osm_gba', 'ov_shi_gba', 'gba', 'ours2', 'clsm', 'osm')   # 高度來自衛星
# 有開放門牌坐標的縣市（docs/CAMPUS.md 的表）
HAS_ADDR = {'臺北市', '新北市', '桃園市', '新竹市', '臺南市', '新竹縣', '苗栗縣', '彰化縣', '嘉義縣', '澎湖縣',
            '高雄市', '屏東縣', '花蓮縣', '臺東縣', '金門縣'}

norm = lambda s: (s or '').replace('台', '臺').strip()


def load(p):
    return json.loads(Path(p).read_text())


def save(path, write):
    tmp = path.with_name('tmp_' + path.name)
    write(tmp)
    tmp.replace(path)


def dist_m(a, b):
    return math.hypot((a[0] - b[0]) * 111320 * math.cos(math.radians(a[1])), (a[1] - b[1]) * 110800)


# ── 1. 解圖磚 ──────────────────────────────────────────────
def tile_list():
    """讀 PMTiles 目錄列出所有 z14 圖磚。"""
    from pmtiles.reader import Reader, MmapSource, all_tiles
    with PM.open('rb') as f:
        return sorted((x, y) for (z, x, y), _ in all_tiles(MmapSource(f)) if z == 14)


def decode_column(job):
    """一個經度欄一個快取檔。圖磚沒有裁切（--no-clipping），同一棟會出現在鄰磚，只收中心落在本磚的。"""
    x, ys = job
    dst = CACHE / f'col_{x}.npz'
    if dst.exists():
        return
    n = 2 ** 14
    lat_of = lambda y: math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n))))
    cols = {k: [] for k in ('lon', 'lat', 'area', 'h', 'f', 'src', 'edge')}
    for y in ys:
        d = json.loads(subprocess.run(['tippecanoe-decode', str(PM), '14', str(x), str(y)], check=True, capture_output=True).stdout)
        stack = [d]
        w, e = x / n * 360 - 180, (x + 1) / n * 360 - 180
        north, south = lat_of(y), lat_of(y + 1)
        ky = 110800
        kx = 111320 * math.cos(math.radians((north + south) / 2))
        while stack:
            f = stack.pop()
            if f.get('type') == 'FeatureCollection':
                stack += f['features']
                continue
            g, p = f['geometry'], f['properties']
            if g['type'] not in ('Polygon', 'MultiPolygon'):
                continue
            rings = [g['coordinates'][0]] if g['type'] == 'Polygon' else [q[0] for q in g['coordinates']]
            xs = [c[0] for r in rings for c in r]
            la = [c[1] for r in rings for c in r]
            x0, x1, y0, y1 = min(xs), max(xs), min(la), max(la)
            cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
            if not (w <= cx < e and south < cy <= north):
                continue
            area = 0.0
            for r in rings:
                ox, oy = r[0][0], r[0][1]
                q = [((c[0] - ox) * kx, (c[1] - oy) * ky) for c in r]
                area += abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(q, q[1:]))) / 2
            # 外框四邊離最近 z14 切線的距離
            edge = min(min(abs(x0 - w), abs(x1 - w), abs(x0 - e), abs(x1 - e)) * kx,
                       min(abs(y0 - south), abs(y1 - south), abs(y0 - north), abs(y1 - north)) * ky)
            for k, v in zip(cols, (cx, cy, area, p.get('h') or 0, p.get('f') or 0, p.get('src') or '', edge)):
                cols[k].append(v)
    save(dst, lambda t: np.savez_compressed(t, **{k: np.array(v, dtype='U12' if k == 'src' else 'f8' if k in ('lon', 'lat') else 'f4') for k, v in cols.items()}))


def buildings():
    by_x = {}
    for x, y in tile_list():
        by_x.setdefault(x, []).append(y)
    todo = [(x, ys) for x, ys in by_x.items() if not (CACHE / f'col_{x}.npz').exists()]
    print(f'圖磚欄 {len(by_x)}，待解 {len(todo)}', flush=True)
    t = time.time()
    with ProcessPoolExecutor(3) as ex:
        list(ex.map(decode_column, todo))
    print(f'解碼 {time.time() - t:.0f}s', flush=True)
    parts = [np.load(CACHE / f'col_{x}.npz') for x in sorted(by_x)]
    return {k: np.concatenate([p[k] for p in parts]) for k in parts[0].files}


# ── 2. 縣市 ────────────────────────────────────────────────
class Counties:
    """縣市界柵格化（約 50 公尺），海岸外的點取最近的縣市。"""
    X0, Y0, X1, Y1, R = 118.0, 21.7, 122.2, 26.5, 0.0005

    def __init__(self):
        from PIL import Image, ImageDraw
        from scipy import ndimage as nd
        self.features = load(A / 'processed/demographics/county_boundary/county_boundary_20260626.geojson')['features']
        self.names = [norm(f['properties']['名稱']) for f in self.features]
        size = (int((self.X1 - self.X0) / self.R), int((self.Y1 - self.Y0) / self.R))
        im = Image.new('L', size, 0)
        d = ImageDraw.Draw(im)
        px = lambda r: [((c[0] - self.X0) / self.R, (self.Y1 - c[1]) / self.R) for c in r]
        polys = [(p, i) for i, f in enumerate(self.features)
                 for p in (f['geometry']['coordinates'] if f['geometry']['type'] == 'MultiPolygon' else [f['geometry']['coordinates']])]
        # 大的先畫：嘉義市在嘉義縣裡、臺北市在新北市裡，小的要蓋在上面（不處理內環）
        ring_area = lambda r: abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(r, r[1:])))
        for p, i in sorted(polys, key=lambda q: -ring_area(q[0][0])):
            d.polygon(px(p[0]), fill=i + 1)
        g = np.asarray(im)
        _, (r, c) = nd.distance_transform_edt(g == 0, return_indices=True)
        self.grid = g[r, c]

    def of(self, lon, lat):
        c = np.clip(((np.asarray(lon) - self.X0) / self.R).astype(int), 0, self.grid.shape[1] - 1)
        r = np.clip(((self.Y1 - np.asarray(lat)) / self.R).astype(int), 0, self.grid.shape[0] - 1)
        return self.grid[r, c].astype(int) - 1


@functools.cache
def county_grid():
    return Counties()


# ── 3. 錨點 ────────────────────────────────────────────────
def points(rel):
    for f in load(A / rel)['features']:
        if f.get('geometry') and f['geometry']['type'] == 'Point':
            lon, lat = f['geometry']['coordinates'][:2]
            if 117 < lon < 123 and 21 < lat < 27:
                yield f['properties'], (lon, lat)


def heritage():
    for p, c in points('processed/tourism/heritage/heritage_20261031.geojson'):
        g = p.get('grade') or p.get('category')
        yield p, c, g, W_HERITAGE.get(g, 0)


def attractions():
    return points('processed/tourism/attraction/attraction_20260722.geojson')


def visitors(counties=None, dropped=None):
    """遊客點的坐標是靠名稱比對來的；落點縣市與統計表的縣市不符就不用（不猜正確位置）。"""
    counties = counties or county_grid()
    for p, c in points('processed/tourism/visitor_stats/visitor_spot_points_20261031.geojson'):
        v = dict(zip(p['years'], p['annual_visitors'])).get(2024)
        if not v:
            continue
        got = counties.names[int(counties.of([c[0]], [c[1]])[0])]
        if got != norm(p['county']):
            if dropped is not None:
                dropped.append(dict(name=p['spot_name'], county=norm(p['county']), located=got, visitors_2024=v))
            continue
        yield p, c, v


def stations():
    """同站多線合併：同名（臺台不分）且相距 500 公尺內。"""
    import duckdb
    daily = dict(((s, i), n) for s, i, n in duckdb.sql(
        f"select system_id, station_id, sum(daily_stop_count) from '{A}/processed/transportation/rail_station_daily_trips/rail_station_daily_trips_20260530.parquet' group by all").fetchall())
    groups = []
    for p, c in points('processed/transportation/rail_stations/rail_stations_20260529.geojson'):
        name = norm(p['name']).removeprefix('高鐵').removesuffix('車站').removesuffix('站')
        name = ('高鐵' if p['system_id'] == 'thsr' else '') + name
        g = next((g for g in groups if g['name'] == name and dist_m(g['at'], c) < 500), None)
        if not g:
            g = dict(name=name, at=c, rows=[])
            groups.append(g)
        g['rows'].append(p)
    for g in groups:
        base, systems = [], set()
        for p in g['rows']:
            s, k = p['system_id'], str(p.get('station_class'))
            systems.add(s)
            base.append(W_STATION['thsr'] if s == 'thsr' else W_STATION['tra' + k] if s == 'tra' and k in '01' else W_STATION['tra'] if s == 'tra' else W_STATION['metro'])
        n = sum(daily.get((p['system_id'], p['station_id']), 0) for p in g['rows'])
        g.update(w=max(base) + W_STATION['transfer'] * (len(systems) - 1) + min(W_STATION['daily_cap'], n / 30), daily=n, systems=systems)
        g['major'] = any(p['system_id'] == 'thsr' or p['system_id'] == 'tra' and str(p.get('station_class')) in ('0', '1') for p in g['rows'])
    return groups


def anchors():
    out = []
    add = lambda name, c, w, kind: w > 0 and out.append(dict(name=norm(name), at=c, w=round(float(w), 1), kind=kind))
    for p, c, v in visitors():
        add(p['spot_name'], c, W_VISITOR * math.log10(max(v, 1) / 1e4), '遊客')
    for p, c, g, w in heritage():
        add(p['name'], c, w, g)
    for p, c in attractions():
        n = p['name']
        add(n, c, W_OLD_STREET if '老街' in n and '溪' not in n else W_NIGHT_MARKET if '夜市' in n else W_ATTRACTION.get(p['category'], 1), '景點')
    for g in stations():
        add(g['name'] + '站', g['at'], g['w'], '車站')
    for p, c in points('processed/education/university_students/university_students_20260807.geojson'):
        add(p['school_name'], c, min(W_UNIV_CAP, (p.get('students_total') or 0) / W_UNIV_PER), '大學')
    for p, c in points('processed/poi/night_markets/night_markets_95760.geojson'):
        add(p['name'], c, W_NIGHT_MARKET, '夜市')
    for p, c in points('processed/fishery/fishery_ports/fishery_ports.geojson'):
        add(p['漁港名稱'], c, W_PORT.get(p['分類'], W_PORT['其他']), '漁港')
    for p, c in points('processed/culture/cultural_facilities_moc/cultural_facilities_moc_20260716.geojson'):
        if re.search('博物館|美術館|文物館', p.get('facility_type', '') + p['name']):
            add(p['name'], c, W_MUSEUM, '博物館')
    for p, c in points('processed/religion/top100/top100_20260122.geojson'):
        add(p['name'], c, W_TOP100, '宗教百景')
    # 同一地點多個來源：MERGE_M 內名稱互相包含的併成一個（取最大權重）
    kept, cell = [], {}
    for a in sorted(out, key=lambda a: -a['w']):
        k = (int(a['at'][0] / .002), int(a['at'][1] / .002))
        near = (b for i in (-1, 0, 1) for j in (-1, 0, 1) for b in cell.get((k[0] + i, k[1] + j), []))
        if any(dist_m(a['at'], b['at']) < MERGE_M and (a['name'] in b['name'] or b['name'] in a['name']) for b in near):
            continue
        kept.append(a)
        cell.setdefault(k, []).append(a)
    return kept


# ── 4. 框 ─────────────────────────────────────────────────
def rect(c):
    dx = SIDE_M / 2 / (111320 * math.cos(math.radians(c[1])))
    dy = SIDE_M / 2 / 110800
    return (c[0] - dx, c[1] - dy, c[0] + dx, c[1] + dy)


def overlaps(a, b):
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def done_boxes():
    sites = load(ROOT / 'scripts/campus/sites.json')
    towns = load(ROOT / 'web/settlements/index.json')
    return [(k, v['bbox']) for k, v in sites.items()] + [(t['id'], t['box']) for t in towns]


def choose(anch):
    P = np.array([a['at'] for a in anch])
    W = np.array([a['w'] for a in anch])
    cand = []
    for i, a in enumerate(anch):
        r = rect(a['at'])
        inside = np.flatnonzero((P[:, 0] >= r[0]) & (P[:, 0] < r[2]) & (P[:, 1] >= r[1]) & (P[:, 1] < r[3]))
        ws = np.sort(W[inside])[::-1]
        raw = float((ws * DECAY ** np.arange(len(ws))).sum())
        cand.append((raw, a['w'], i, r, inside))
    taken = [b for _, b in done_boxes()]
    frames = []
    # 值得程度封頂 100；封頂後仍用原始值排先後
    for raw, _, i, r, inside in sorted(cand, key=lambda c: (-c[0], -c[1], c[2])):
        if any(overlaps(r, t) for t in taken):
            continue
        taken.append(r)
        top = sorted((anch[j] for j in inside), key=lambda a: -a['w'])
        frames.append(dict(name=top[0]['name'], center=anch[i]['name'], at=anch[i]['at'], box=r, raw=raw, value=min(100.0, raw), top=top))
        if len(frames) == N_FRAMES:
            break
    return frames


def measure(frames, B, county, counties):
    order = np.argsort(B['lon'], kind='stable')
    lon = B['lon'][order]
    her = [(p['name'], c, w) for p, c, g, w in heritage()]
    att = [(p['name'], c) for p, c in attractions()]
    for fr in frames:
        w, s, e, n = fr['box']
        i = order[np.searchsorted(lon, w):np.searchsorted(lon, e)]
        i = i[(B['lat'][i] >= s) & (B['lat'][i] < n)]
        src, total = B['src'][i], len(i)
        m = flags(B, i)
        share = lambda k: float(k.sum()) / total if total else 0.0
        sat, adr = share(np.isin(src, SATELLITE)), share(np.isin(src, ADDRESS))
        cut, needle, tall = int(m['cut'].sum()), int(m['needle'].sum()), int(m['tall'].sum())
        parts = {'門牌猜測': .55 * adr, '衛星推估': .55 * .5 * sat, '切半': .20 * min(1, cut / max(total, 1) / CUT_FULL),
                 '細針': .15 * min(1, needle / NEEDLE_FULL), '推估高樓': .10 * min(1, tall / TALL_FULL)}
        defect = 100 * sum(parts.values()) * (.3 + .7 * min(1, total / SIZE_FULL))
        inside = lambda c: w <= c[0] < e and s <= c[1] < n
        hs = [h for h in her if inside(h[1])]
        ats = [a for a in att if inside(a[1])]
        names = []
        for a in fr['top']:
            if not any(a['name'] in x or x in a['name'] for x in names):
                names.append(a['name'])
        ci = np.bincount(county[i] + 1).argmax() - 1 if total else int(counties.of([fr['at'][0]], [fr['at'][1]])[0])
        cn = counties.names[ci]
        fr.update(county=cn, buildings=total, surveyed=share(np.isin(src, SURVEYED)), satellite=sat, address=adr, addr_h=share(src == 'v4_addr_h'),
                  cut=cut, needle=needle, tall=tall, heritage=len(hs), attraction=len(ats), top5='、'.join(names[:5]), has_addr=cn in HAS_ADDR,
                  defect=defect, priority=fr['value'] * (.4 + .6 * defect / 100),
                  main='、'.join(f'{k}' for k, v in sorted(parts.items(), key=lambda kv: -kv[1])[:2] if v > .02) or ('幾乎沒有建物' if total < 50 else '輕微'))
    frames.sort(key=lambda f: (-f['priority'], -f['raw']))


def flags(B, i=slice(None)):
    src, h, f = B['src'][i], B['h'][i], B['f'][i]
    return dict(
        cut=(B['edge'][i] < CUT_EDGE_M) & ~np.isin(src, ('v4_addr', 'v4_voro')),
        needle=(h >= 30) & (B['area'][i] < 160) & (src != 'ov_osm'),
        tall=np.isin(src, GBA_HEIGHT) & ((f >= 8) | ((f == 0) & (h >= 25.6))))


# ── 5. 特色建物候選 ────────────────────────────────────────
def osm_buildings():
    """OSM 裡的體育場館、博物館、超高樓（名稱、位置、樓層）。"""
    dst = CACHE / 'osm_special.json'
    if dst.exists():
        return load(dst)
    pbf = A / 'raw/osm/taiwan-latest.osm.pbf'
    where = ("name IS NOT NULL AND (building IN ('stadium','sports_hall') OR leisure = 'stadium' OR tourism = 'museum' "
             "OR other_tags LIKE '%\"building:levels\"=>\"%' OR other_tags LIKE '%\"height\"=>\"%' OR other_tags LIKE '%\"tourism\"=>\"museum\"%' "
             "OR other_tags LIKE '%\"leisure\"=>\"stadium\"%')")
    tmp = CACHE / 'osm_raw.geojsonseq'
    tmp.unlink(missing_ok=True)
    sql = "SELECT * FROM multipolygons WHERE " + where
    subprocess.run(['ogr2ogr', '-f', 'GeoJSONSeq', str(tmp), str(pbf), '-dialect', 'OGRSQL', '-sql', sql], check=True, capture_output=True, timeout=1200)
    out = []
    for line in tmp.read_text().splitlines():
        f = json.loads(line.lstrip('\x1e'))
        p, g = f['properties'], f['geometry']
        tags = dict(re.findall(r'"((?:[^"\\]|\\.)*)"=>"((?:[^"\\]|\\.)*)"', p.get('other_tags') or ''))
        tags.update({k: v for k, v in p.items() if v and k != 'other_tags'})
        cs = g['coordinates']
        while isinstance(cs[0][0], list):
            cs = [c for q in cs for c in q]
        num = lambda k: float(m.group()) if (m := re.match(r'[\d.]+', tags.get(k, ''))) else 0
        out.append(dict(name=tags['name'], at=((min(c[0] for c in cs) + max(c[0] for c in cs)) / 2, (min(c[1] for c in cs) + max(c[1] for c in cs)) / 2),
                        building=tags.get('building', ''), leisure=tags.get('leisure', ''), tourism=tags.get('tourism', ''),
                        levels=num('building:levels'), height=num('height')))
    tmp.unlink()
    dst.write_text(json.dumps(out, ensure_ascii=False))
    return out


def existing_models():
    """已有特製模型的地點：places/index.js 的座標（含機場、校園）與 landmarks.json。"""
    js = (ROOT / 'web/places/index.js').read_text().split('};')[0]
    pts = [(float(a), float(b)) for a, b in re.findall(r':\s*\[\s*([\d.]+),\s*([\d.]+)\s*\]', js)]
    pts += [tuple(p['center']) for p in map(json.loads, re.findall(r'^"\w+":(\{.*?\}),?$', (ROOT / 'web/places/catalog.js').read_text(), re.M)) if p['kind'] != 'campus']
    L = load(ROOT / 'web/landmarks.json')
    pts += [tuple(p['at']) for p in L['landmarks'] + L['bridges']]
    names = list(load(ROOT / 'web/places/labels.json').values()) + [p['name'] for p in L['landmarks'] + L['bridges']]
    # 同一建築的別名（中正紀念堂園區登錄名、臺博館舊名不算）
    return pts, [norm(n) for n in names] + ['臺灣民主紀念園區']


def features(counties):
    pts, names = existing_models()
    vis = [(norm(p['spot_name']), c, v) for p, c, v in visitors()]
    near_vis = lambda c, r=200: max((v for _, q, v in vis if dist_m(c, q) < r), default=0)
    groups = {}
    put = lambda g, name, c, cat, why, score: groups.setdefault(g, []).append(dict(name=norm(name), at=c, category=cat, reason=why, score=score))
    for p, c, g, w in heritage():
        t = p.get('types') or ''
        if g == '國定古蹟' and not re.search('墓|碑|遺|城郭', t):
            v = near_vis(c)
            put('國定古蹟', p['name'], c, '國定古蹟（' + t + '）', f'國定古蹟' + (f'；2024 年遊客約 {v / 1e4:.0f} 萬' if v else ''),
                (v, bool(re.search('寺廟|衙署|車站|書院|教堂|宅第|產業', t))))
    for s in stations():
        if s['major']:
            put('代表性車站', s['name'] + '站', s['at'], '車站', ('高鐵站' if 'thsr' in s['systems'] else '臺鐵特等／一等站') + f'；每日停靠 {s["daily"]} 班', (s['w'], s['daily']))
    temple = re.compile('(宮|廟|寺|禪|佛|代天府|聖母)')
    for n, c, v in vis:
        if re.search('博物館|博物院|美術館|文化中心|藝術中心|故事館|文物館|文創|科學教育館|紀念堂|園邸', n):
            put('博物館與文化場館', n, c, '博物館／文化場館', f'2024 年遊客約 {v / 1e4:.0f} 萬', (v, 0))
        elif temple.search(n) and not re.search('公園|步道|老街|夜市|商圈|遊憩', n):
            put('知名廟宇', n, c, '廟宇', f'2024 年遊客約 {v / 1e4:.0f} 萬', (v, 0))
    osm = osm_buildings()
    for o in osm:
        c = tuple(o['at'])
        h = o['height'] or o['levels'] * 3.6
        if (o['leisure'] == 'stadium' or o['building'] in ('stadium', 'sports_hall')) and re.search('巨蛋|體育館|棒球場|體育場|足球場|綜合體育|小巨蛋', o['name']) \
                and not re.search('國小|國中|高中|高級|小學|中學|大學|學院|學校', o['name']):
            rank = next((k for k, t in enumerate(('巨蛋', '國際|國家|洲際', '棒球場', '縣立|市立|縣|市', '')) if re.search(t, o['name'])), 4)
            put('體育場館', o['name'], c, '體育場館', 'OSM 體育場館（大型屋頂，方盒表現不出來）', (-rank, bool(o['building'])))
        if o['tourism'] == 'museum' and re.search('博物館|美術館', o['name']):
            put('博物館與文化場館', o['name'], c, '博物館／文化場館', 'OSM 博物館', (near_vis(c), '國' in o['name']))
        # OSM 有把公尺數或樓層填錯的：樓層不到 28，或每層超過 7 公尺，就不採
        if 100 <= h <= 300 and o['building'] and not (o['levels'] and (o['levels'] < 28 or h / o['levels'] > 7)):
            put('代表性高樓', o['name'], c, '高樓', f'OSM 高度約 {h:.0f} 公尺' + (f'（{o["levels"]:.0f} 層）' if o['levels'] else ''), (h, 0))
    quota = {'國定古蹟': 55, '代表性車站': 30, '知名廟宇': 20, '博物館與文化場館': 18, '體育場館': 14, '代表性高樓': 13}
    ranked = {g: sorted(v, key=lambda x: x['score'], reverse=True) for g, v in groups.items()}
    chosen, seen = [], []

    def take(g, x):
        c = x['at']
        core = re.sub('^國定古蹟-?|[（(].*$', '', x['name'])
        if any(dist_m(c, q) < 250 for q in pts) or any(core in n or n in core for n in names if not core.startswith('高鐵')):
            return False
        if any(dist_m(c, y['at']) < 250 or core == y['core'] and dist_m(c, y['at']) < 1500 for y in seen):
            return False
        x.update(group=g, core=core)
        seen.append(x)
        chosen.append(x)
        return True

    used = {g: 0 for g in quota}
    for g, q in quota.items():
        for x in ranked.get(g, []):
            if used[g] >= q:
                break
            used[g] += take(g, x)
    for g in ('國定古蹟', '代表性高樓', '知名廟宇', '體育場館', '博物館與文化場館'):   # 名額沒用完的補滿 150
        for x in ranked.get(g, []):
            if len(chosen) >= 150:
                break
            if 'group' not in x:
                used[g] += take(g, x)
    # 前段穿插各類，避免前 30 名都是同一類
    by = {g: [x for x in chosen if x['group'] == g] for g in quota}
    mixed = []
    while any(by.values()):
        for g in quota:
            if by[g]:
                mixed.append(by[g].pop(0))
    for x in mixed[:150]:
        x['county'] = counties.names[int(counties.of([x['at'][0]], [x['at'][1]])[0])]
    return mixed[:150], used


# ── 6. 輸出 ────────────────────────────────────────────────
def write_csv(name, rows):
    def w(t):
        with t.open('w', encoding='utf-8-sig', newline='') as f:
            c = csv.DictWriter(f, fieldnames=list(rows[0]))
            c.writeheader()
            c.writerows(rows)
    save(OUT / name, w)


def overview(frames, counties):
    from PIL import Image, ImageDraw, ImageFont
    W, H = 1800, 2200
    im = Image.new('RGB', (W, H), '#f4f6f8')
    d = ImageDraw.Draw(im)
    font = lambda s: ImageFont.truetype('/System/Library/Fonts/STHeiti Medium.ttc', s)
    lo, hi = min(f['priority'] for f in frames), max(f['priority'] for f in frames)
    stops = [(255, 214, 102), (240, 130, 40), (196, 40, 40), (90, 0, 60)]
    ranks = {id(f): i for i, f in enumerate(frames)}

    def color(t):
        k = min(2, int(t * 3))
        u = t * 3 - k
        return tuple(int(a + (b - a) * u) for a, b in zip(stops[k], stops[k + 1]))

    def panel(box, at, width, title=None):
        x0, y0, x1, y1 = box
        k = width / ((x1 - x0) * math.cos(math.radians((y0 + y1) / 2)))
        kx = width / (x1 - x0)
        height = int((y1 - y0) * k)
        sub = Image.new('RGB', (width, height), '#dfeaf2')
        q = ImageDraw.Draw(sub)
        px = lambda c: ((c[0] - x0) * kx, (y1 - c[1]) * k)
        for f in counties.features:
            g = f['geometry']
            for p in g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]:
                if any(x0 - .3 < c[0] < x1 + .3 and y0 - .3 < c[1] < y1 + .3 for c in p[0][::50] or p[0]):
                    q.polygon([px(c) for c in p[0][::4] if len(p[0]) > 40] or [px(c) for c in p[0]], fill='#ffffff', outline='#9aa7b2')
        for f in sorted(frames, key=lambda f: f['priority']):
            a, b = px((f['box'][0], f['box'][3])), px((f['box'][2], f['box'][1]))
            cx, cy = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
            if 0 <= cx < width and 0 <= cy < height:
                r = max(6, (b[0] - a[0]) / 2)
                q.rectangle([cx - r, cy - r, cx + r, cy + r], fill=color((f['priority'] - lo) / (hi - lo or 1)), outline='#333333')
        for f in frames:
            i = ranks[id(f)]
            cx, cy = px(f['at'])
            if i < 20 and 0 <= cx < width and 0 <= cy < height:
                q.text((cx + 8, cy - 10), str(i + 1), font=font(20), fill='#111111', stroke_width=3, stroke_fill='#ffffff')
        if title:
            q.rectangle([0, 0, width - 1, height - 1], outline='#667788', width=2)
            q.text((10, 6), title, font=font(24), fill='#111111')
        im.paste(sub, at)

    panel((119.25, 21.85, 122.1, 25.35), (0, 100), 1500)
    panel((118.17, 24.36, 118.52, 24.56), (20, 130), 420, '金門')
    panel((119.88, 25.92, 120.55, 26.40), (20, 420), 420, '連江')
    d.text((30, 25), f'逐區細修候選 {len(frames)} 框（1.4 公里見方），依優先序上色；數字是前 20 名', font=font(38), fill='#111111')
    for i in range(200):
        d.line([(1540 + i, 140), (1540 + i, 170)], fill=color(i / 199))
    d.text((1540, 178), f'低 {lo:.0f}', font=font(24), fill='#111111')
    d.text((1680, 178), f'高 {hi:.0f}', font=font(24), fill='#111111')
    d.text((1540, 230), '前 20 名', font=font(28), fill='#111111')
    for i, f in enumerate(frames[:20]):
        d.text((1510, 275 + i * 40), f'{i + 1}. {f["name"][:11]}', font=font(23), fill='#111111')
    save(OUT / 'overview.png', lambda t: im.save(t))


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    B = buildings()
    total = len(B['lon'])
    counties = county_grid()
    dropped = []
    n_visitors = sum(1 for _ in visitors(counties, dropped))
    county = counties.of(B['lon'], B['lat'])
    anch = anchors()
    frames = choose(anch)
    measure(frames, B, county, counties)

    write_csv('frames.csv', [dict(rank=i + 1, name=f['name'], center=f['center'], county=f['county'], priority=round(f['priority'], 1), value=round(f['value'], 1),
                                  value_raw=round(f['raw'], 1), defect=round(f['defect'], 1), main_defect=f['main'], lon=round(f['at'][0], 6), lat=round(f['at'][1], 6),
                                  west=round(f['box'][0], 6), south=round(f['box'][1], 6), east=round(f['box'][2], 6), north=round(f['box'][3], 6),
                                  buildings=f['buildings'], share_surveyed=round(f['surveyed'], 3), share_satellite=round(f['satellite'], 3),
                                  share_address=round(f['address'], 3), share_v4_addr_h=round(f['addr_h'], 3), cut=f['cut'], needle=f['needle'], gba_tall=f['tall'],
                                  heritage=f['heritage'], attraction=f['attraction'], top5=f['top5'], has_address=int(f['has_addr'])) for i, f in enumerate(frames)])

    m = flags(B)
    cls = dict(surveyed=np.isin(B['src'], SURVEYED), satellite=np.isin(B['src'], SATELLITE), address=np.isin(B['src'], ADDRESS))

    def summary(sel, name):
        n = int(sel.sum())
        fs = [f for f in frames if name is None or f['county'] == name]
        return dict(county=name or '全臺', frames=len(fs), buildings=n, **{f'share_{k}': round(float(v[sel].sum()) / max(n, 1), 3) for k, v in cls.items()},
                    **{k: int(v[sel].sum()) for k, v in m.items()}, frame_buildings=sum(f['buildings'] for f in fs),
                    has_address='' if name is None else int(name in HAS_ADDR))

    rows = sorted((summary(county == i, n) for i, n in enumerate(counties.names)), key=lambda r: -r['buildings'])
    rows.append(summary(np.ones(total, bool), None))
    write_csv('counties.csv', rows)

    feats, used = features(counties)
    write_csv('features.csv', [dict(rank=i + 1, name=x['name'], county=x['county'], category=x['category'], group=x['group'], reason=x['reason'],
                                    lon=round(x['at'][0], 6), lat=round(x['at'][1], 6)) for i, x in enumerate(feats)])

    # 來源統計；edge 尖峰比 = 貼線 <0.4 公尺的棟數 ÷ 同寬度背景（0.4–4 公尺的平均），越大越確定是切線
    src = {}
    for s in np.unique(B['src']):
        k = B['src'] == s
        near = int((B['edge'][k] < CUT_EDGE_M).sum())
        base = float(((B['edge'][k] >= .4) & (B['edge'][k] < 4)).sum()) / 9
        src[str(s)] = dict(count=int(k.sum()), share=round(float(k.mean()), 4), near_edge=near, edge_baseline=round(base))
    done = done_boxes()
    bad_done = [(f['name'], k) for f in frames for k, b in done if overlaps(f['box'], b)]
    bad_pair = [(a['name'], b['name']) for i, a in enumerate(frames) for b in frames[i + 1:] if overlaps(a['box'], b['box'])]
    want = load(str(PM) + '.done')['buildings']
    check = dict(decoded=total, done_file=want, diff=total - want, done_areas=len(done), frames_overlapping_done=bad_done, frames_overlapping_each_other=bad_pair,
                 visitor_spots_2024=n_visitors, visitor_spots_dropped=dropped, anchors=len(anch), features_by_group=used)
    save(OUT / 'summary.json', lambda t: t.write_text(json.dumps(dict(sources=src, check=check, national=rows[-1]), ensure_ascii=False, indent=1)))
    overview(frames, counties)
    print(json.dumps(check, ensure_ascii=False))


if __name__ == '__main__':
    main()
