#!/usr/bin/env python3
"""把大學周邊的猜測房屋換成有依據的輪廓，輸出 web/campuses/<代號>.json。

用法：python3 scripts/campus/build.py ncku
先跑 fetch.py。人工核對的樓層與外觀放 facts/<代號>.json，做法見 docs/CAMPUS.md。

  1 有測繪輪廓的建物（OSM、Overture）留用，只補樓高與屋頂色。
  2 猜測的小盒子全部拿掉，沿街按門牌的門口位置切成連棟街屋。
  3 影像上看得到屋頂、門牌又很多的大塊，合併成整棟公寓大樓。
  4 屋頂顏色、樹冠位置與鋪面範圍量自正射影像，影像本身不輸出。
"""
import base64, collections, io, json, math, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon, box, shape
from shapely.ops import nearest_points, unary_union
from frame import GUESS, RES, ROOT, WIDTH, Frame, find_sun, polys, shadow, tones

STOREY = 3.2
MAX_DEPTH = 20
ASPHALT = (112, 121, 122)   # 成大影像的柏油顏色，門檻以此為準
seed = lambda x, y, k=0: (math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453) % 1


def rows_of_doors(doors):
    """同一條路同一側、號碼相鄰又靠近的門口連成一排。號碼用掉的先後決定順序。"""
    side = collections.defaultdict(list)
    for d in doors:
        side[d['road'], d['lane'], (d['no'] or 0) % 2].append(d)
    rows = []
    for g in side.values():
        g.sort(key=lambda d: (d['no'] or 0, d['p'][0], d['p'][1]))
        left = g[:]
        while left:
            row = [left.pop(0)]
            while left:
                a = row[-1]
                near = [(math.dist(a['p'], b['p']) + abs((b['no'] or 0) - (a['no'] or 0)) * .12, i) for i, b in enumerate(left[:14]) if math.dist(a['p'], b['p']) < 13]
                near = [(s, i) for s, i in near if len(row) < 2 or turn(row[-2]['p'], a['p'], left[i]['p']) < 38]
                if not near:
                    break
                row.append(left.pop(min(near)[1]))
            rows.append(row)
    return rows


def turn(a, b, c):
    u, v = (b[0] - a[0], b[1] - a[1]), (c[0] - b[0], c[1] - b[1])
    return abs(math.degrees(math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])))


def lay_lots(rows, roads, blocked, roofish, fr):
    """每一排的門口連線就是臨街面；相鄰門口的中點是分戶牆，往內長到碰壁為止。"""
    tree = STRtree([l for _, l in roads])
    lots = []
    for row in rows:
        P = np.array([d['p'] for d in row])
        n = len(P)
        if n > 2:  # 門牌點有一兩公尺的誤差，臨街面取鄰近幾戶的平均線
            Q = P.copy()
            for i in range(n):
                k = slice(max(0, i - 2), i + 3)
                c = P[k].mean(0)
                t = np.linalg.svd(P[k] - c)[2][0]
                Q[i] = c + t * ((P[i] - c) @ t)
            P = Q
        near = [roads[i][1] for i in tree.query(Point(*P.mean(0)).buffer(30))]
        def inward(p, t):
            """牆內方向：離最近的路越遠越好，附近沒有路就看哪邊是屋頂。"""
            m = np.array([-t[1], t[0]])
            s = 0
            for l in near:
                q = np.array(nearest_points(l, Point(*p))[0].coords[0]) - p
                d = np.hypot(*q)
                if .3 < d < 13 and abs(q @ m) / d > .8:
                    s -= (q @ m) / d / d
            for v in (3, 5, 7):
                for k in (-1, 1):
                    u, w = fr.px(*(p + m * k * v))
                    if 0 <= u < fr.w and 0 <= w < fr.h:
                        s += k * .05 * (1 if roofish[int(w), int(u)] else -1)
            return m if s > 0 else -m
        gaps = np.hypot(*np.diff(P, axis=0).T) if n > 1 else np.array([])
        usual = float(np.clip(np.median(gaps), 3.6, 8)) if n > 1 else 5.5
        if n > 1:
            T = np.gradient(P, axis=0)
            T /= np.maximum(1e-6, np.hypot(*T.T))[:, None]
            votes = sum(np.sign(inward(P[i], T[i]) @ np.array([-T[i][1], T[i][0]])) for i in range(n))
            M = np.array([[-t[1], t[0]] for t in T]) * (1 if votes >= 0 else -1)
        else:
            l = min(near, key=lambda l: l.distance(Point(*P[0])), default=None)
            if l is None:
                continue
            k = l.project(Point(*P[0]))
            a, b = l.interpolate(max(0, k - 2)), l.interpolate(k + 2)
            t = np.array([b.x - a.x, b.y - a.y])
            if np.hypot(*t) < .5:
                continue
            T = (t / np.hypot(*t))[None]
            M = inward(P[0], T[0])[None]
        for i in range(n):
            lo = P[i] - (P[i] - P[i - 1]) / 2 if i and gaps[i - 1] < 1.75 * usual else P[i] - T[i] * usual / 2
            hi = P[i] + (P[i + 1] - P[i]) / 2 if i < n - 1 and gaps[i] < 1.75 * usual else P[i] + T[i] * usual / 2
            if math.dist(lo, hi) < 2.4:
                continue
            m0 = M[i] if not i or gaps[i - 1] >= 1.75 * usual else (M[i] + M[i - 1]) / 2
            m1 = M[i] if i == n - 1 or gaps[i] >= 1.75 * usual else (M[i] + M[i + 1]) / 2
            lots.append(dict(a=lo, b=hi, m0=m0 / np.hypot(*m0), m1=m1 / np.hypot(*m1), door=row[i], row=id(row), depth=0, go=True))
    # 所有戶同時往內長。背對背的兩排會在中間相遇，各分一半。
    owner = np.where(blocked, -2, -1).astype(np.int32)
    step = .5
    for s in range(1, int(MAX_DEPTH / step) + 1):
        for i, l in enumerate(lots):
            if not l['go']:
                continue
            v = s * step - step / 2
            q = [l['a'] * (1 - k) + l['b'] * k + (l['m0'] * (1 - k) + l['m1'] * k) * v for k in np.linspace(.12, .88, 8)]
            cells = [(int(y), int(x)) for x, y in (fr.px(*p) for p in q) if 0 <= x < fr.w and 0 <= y < fr.h]
            free = [c for c in cells if owner[c] in (-1, i)]
            # 前三公尺容許騎樓、樹蔭與門牌誤差
            if len(cells) < 8 or len(free) < (3 if v < 3 else 6):
                l['go'] = v < 1.5 and len(cells) == 8
                if not l['go']:
                    continue
            for c in free:
                owner[c] = i
            l['depth'] = s * step
    rowdepth = collections.defaultdict(list)
    for l in lots:
        rowdepth[l['row']].append(l['depth'])
    out = []
    for l in lots:
        d = min(l['depth'], 1.2 * float(np.median(rowdepth[l['row']])))
        if d < 4:
            continue
        g = Polygon([l['a'], l['b'], l['b'] + l['m1'] * d, l['a'] + l['m0'] * d]).buffer(0)
        if g.geom_type == 'Polygon' and g.area > 14:
            out.append(dict(g=g, door=l['door'], row=l['row']))
    return out


def merge_blocks(guess, a):
    """被切成碎片的大樓併回整棟。單戶小盒子不處理。"""
    big = [b for b in guess if b['src'] in ('v4_voro', 'v4_addr_h') and b['h'] >= 17]
    groups = collections.defaultdict(list)
    for b in big:
        groups[round(b['h'], 1)].append(b['g'].buffer(.6, join_style=2))
    out = []
    for h, gs in groups.items():
        for g in polys(unary_union(gs).buffer(-.6, join_style=2)):
            if g.area > 180:
                out.append(dict(g=g.simplify(.5), h=h))
    return out


def fill_ins(guess, covered, roofish):
    """街廓中段沒有門牌的屋子：衛星輪廓與影像屋頂都有，才放。"""
    out = []
    for b in sorted(guess, key=lambda b: -b['g'].area):
        if b['src'] == 'v4_addr':
            continue
        near = [covered['g'][i] for i in covered['tree'].query(b['g'], 'intersects')] + [g for g in out if g['g'].intersects(b['g'])]
        g = b['g'].difference(unary_union([x['g'] if isinstance(x, dict) else x for x in near])) if near else b['g']
        for p in polys(g.buffer(-1.4, join_style=2).buffer(1.35, join_style=2)):
            p = p.simplify(.5)
            if p.geom_type == 'Polygon' and 30 < p.area < 900 and covered['look'](p) > .62:
                out.append(dict(g=Polygon(p.exterior), h=b['h']))
    return out


def hip(g, slope=.5):
    """四坡屋頂：每個屋面點的高度＝離外牆的距離 × 斜率，屋脊落在中線上。"""
    from scipy.spatial import Delaunay, Voronoi
    g = g.simplify(.6)
    pts = []
    for r in [g.exterior, *g.interiors]:
        c = list(r.coords)
        for (x0, y0), (x1, y1) in zip(c, c[1:]):
            n = max(1, round(math.dist((x0, y0), (x1, y1)) / 2))
            pts += [(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n) for k in range(n)]
    edge = g.boundary
    mid = []
    for x, y in sorted(map(tuple, Voronoi(np.array(pts)).vertices), key=lambda p: -edge.distance(Point(*p))):
        p = Point(x, y)
        if g.contains(p) and edge.distance(p) > 1.2 and all(math.dist((x, y), q) > 1.6 for q in mid):
            mid.append((x, y))
    V = np.array(pts + mid)
    z = [0] * len(pts) + [min(4.5, edge.distance(Point(*p)) * slope) for p in mid]
    T = [t for t in Delaunay(V).simplices if g.buffer(.05).contains(Point(*V[t].mean(0)))]
    return [[round(v * 10) for (x, y), h in zip(V, z) for v in (x, y, h)], [int(i) for t in T for i in t]]


def crowns(green, tall):
    """樹冠：綠地距離場的高點。大片相連的樹叢也會拆成一棵棵。"""
    d = nd.distance_transform_edt(green) * RES
    d = nd.gaussian_filter(d, 1.2)
    out = []
    taken = np.zeros_like(green)
    # 冠幅由大到小放，後放的不壓在前面的樹心上
    top = (d == nd.maximum_filter(d, 5)) & (d > 1.25)
    ys, xs = np.nonzero(top)
    for y, x in sorted(zip(ys, xs), key=lambda q: -d[q]):
        if taken[y, x]:
            continue
        r = float(min(7.2, max(1.5, d[y, x] * 1.12)))
        k = int(r * .8 / RES)
        yy, xx = np.ogrid[-k:k + 1, -k:k + 1]
        y0, x0 = max(0, y - k), max(0, x - k)
        s = taken[y0:y + k + 1, x0:x + k + 1]
        s |= (yy ** 2 + xx ** 2 <= k * k)[y0 - y + k:y0 - y + k + s.shape[0], x0 - x + k:x0 - x + k + s.shape[1]]
        out.append((x, y, r))
    # 樹叢內部還空著的地方補滿
    rest = green & ~taken
    for _ in range(4):
        d = nd.distance_transform_edt(rest) * RES
        top = (d == nd.maximum_filter(d, 7)) & (d > 1.6)
        ys, xs = np.nonzero(top)
        if not len(ys):
            break
        for y, x in zip(ys, xs):
            if not rest[y, x]:
                continue
            r = float(min(5.5, d[y, x] * 1.35))
            k = int(r / RES)
            rest[max(0, y - k):y + k + 1, max(0, x - k):x + k + 1] = False
            out.append((x, y, r))
    return out


def main(name):
    fr = Frame(name)
    facts = json.loads((ROOT / 'scripts/campus/facts' / f'{name}.json').read_text()) if (ROOT / 'scripts/campus/facts' / f'{name}.json').exists() else {}
    B = fr.buildings()
    roads = list(fr.roads())
    # 各地影像色調不同：把柏油拉到同一個顏色，後面的門檻才能共用
    a = fr.photo()
    tar = fr.mask([l.buffer(3) for p, l in roads if p['highway'] in ('primary', 'secondary', 'tertiary')])
    a = np.clip(a + (np.array(ASPHALT) - np.median(a[tar], 0)), 0, 255).astype(np.float32)
    L, gr, gb = tones(a)
    at = lambda lon, lat: Point(*fr.xy(lon, lat))

    # 人工核對：拿掉的、改的
    gone = [at(*d['at']) for d in facts.get('remove', [])]
    B = [b for b in B if not any(b['g'].distance(p) < .5 for p in gone)]
    kept = [b for b in B if b['src'] not in GUESS]
    guess = [b for b in B if b['src'] in GUESS]

    school = [fr.local(shape(f['geometry'])).buffer(0) for f in fr.load('school.geojson')['features']]
    campus = unary_union(school)
    streets = [l.buffer(min(WIDTH[p['highway']], 16) / 2 * .8, cap_style=2) for p, l in roads if p['highway'] != 'service']
    known = [b for b in kept if b['src'] == 'ov_osm' and b.get('f') and 5 <= b['f'] <= 14 and 300 < b['g'].area < 3500]
    dark, sun, az, cot = find_sun(fr, L, known)
    cast = fr.mask([shadow(b['g'], min(b['h'], 60), sun) for b in kept + guess])
    water = fr.mask([fr.local(shape(f['geometry'])).buffer(0) for f in fr.layers('osm.json', 'water')])

    # 綠地、樹冠、屋頂樣子
    std = np.sqrt(np.maximum(0, nd.uniform_filter(a[..., 1] ** 2, 5) - nd.uniform_filter(a[..., 1], 5) ** 2))
    green = (gr > .155) & (L < 112) & ~water
    leafy = green & (~cast | (gb > .0))
    roofish = ((L > 118) | (gr < .05)) & ~green

    real = fr.mask([b['g'] for b in kept])
    paved_use = [fr.local(shape(f['geometry'])).buffer(0) for f in fr.layers('osm.json', 'landuse') if f['properties'].get('amenity') == 'parking' or f['properties'].get('leisure') in ('pitch', 'track', 'park', 'playground')]
    def look(g):
        x0, y1 = fr.px(*g.bounds[:2]); x1, y0 = fr.px(*g.bounds[2:])
        q = (slice(max(0, int(y0)), int(y1) + 1), slice(max(0, int(x0)), int(x1) + 1))
        m = small_mask(g, fr, q)
        return float(((L[q] > 132) | (gr[q] < -.05))[m].mean()) if m.any() else 0
    trees_solid = nd.binary_opening(leafy, iterations=4)

    # 街屋
    tree = STRtree([b['g'] for b in kept])
    blocks = merge_blocks(guess, a)
    btree = STRtree([b['g'] for b in blocks]) if blocks else None
    doors, inside_real = [], 0
    for d in fr.load('addr.json'):
        p = fr.xy(d['lon'], d['lat'])
        q = Point(*p)
        if not fr.zone.contains(q) or campus.buffer(-3).contains(q):
            continue
        d['p'] = p
        if len(tree.query(q.buffer(1.6), 'intersects')) or btree is not None and len(btree.query(q.buffer(1.6), 'intersects')):
            inside_real += 1
            continue
        doors.append(d)
    for k in facts.get('misplaced', []):   # 官方座標放錯街廓的門牌
        doors = [d for d in doors if not (d['road'] == k['road'] and d['no'] == k['no'])]
    rows = rows_of_doors(doors)
    blocked = real | fr.mask(streets) | fr.mask([b['g'] for b in blocks]) | fr.mask(paved_use) | trees_solid | water | fr.mask([campus])
    lots = lay_lots(rows, roads, blocked, roofish, fr)
    floors_near = collections.defaultdict(list)
    for l in lots:
        if 0 < l['door']['floor'] <= 7:
            floors_near[l['row']].append(l['door']['floor'])
    houses, odd = [], []
    for l in lots:
        c = l['g'].representative_point()
        # 同一排多半是同一批蓋的：先定整排樓數，少數幾戶高一層或低一層
        first = next(m for m in lots if m['row'] == l['row'])['g'].centroid
        k, j = seed(round(first.x), round(first.y)), seed(round(c.x), round(c.y), 1)
        usual = round(float(np.median(floors_near[l['row']]))) if floors_near[l['row']] else 2 if k < .22 else 3 if k < .72 else 4
        f = l['door']['floor'] or max(1, usual + (1 if j > .86 else -1 if j < .12 else 0))
        known_f = bool(l['door']['floor'])
        if f > 7 and l['g'].area < 160:   # 細長高樓多半是門牌座標放錯，不讓它長出來
            odd.append((l['door'], f))
            f, known_f = usual, False
        houses.append(dict(g=l['g'], f=f, known=known_f))
    for b in blocks:
        houses.append(dict(g=b['g'], f=max(1, round(b['h'] / STOREY)), known=True, block=True))
    cover = [b['g'] for b in kept] + [h['g'] for h in houses] + streets + [campus]
    extra = fill_ins(guess, dict(g=cover, tree=STRtree(cover), look=look), None)
    for b in extra:
        k = seed(round(b['g'].centroid.x), round(b['g'].centroid.y))
        houses.append(dict(g=b['g'], f=int(np.clip(round(b['h'] / STOREY), 1, 7 if b['g'].area > 160 else 4)), known=False))

    # 屋頂色：輪廓內縮後取中位數，拉回正射影像被壓低的對比
    white = np.mean(ASPHALT) - np.array(ASPHALT)   # 柏油當作中性灰，扣掉空氣的藍色調
    lo, hi = np.percentile(L, 4), np.percentile(L, 99.2)
    def roof(g):
        q = g.buffer(-1.2)
        q = g if q.is_empty else q
        x0, y1 = fr.px(q.bounds[0], q.bounds[1])
        x1, y0 = fr.px(q.bounds[2], q.bounds[3])
        s = (slice(max(0, int(y0)), int(y1) + 1), slice(max(0, int(x0)), int(x1) + 1))
        m = small_mask(q, fr, s)
        px = a[s][m]
        if len(px) < 6:
            return None, 0
        lit = px[~cast[s][m]]                       # 落在別棟影子裡的不算
        px = lit if len(lit) > len(px) * .25 else px
        lum = px @ [.299, .587, .114]
        px = px[lum >= np.percentile(lum, 35)]      # 女兒牆的影子與水塔也不算
        t = (np.median(px, 0) + white - lo * .55) / (hi - lo * .55)
        mean = t.mean()
        t = max(.16, mean) + np.clip((t - mean) * 1.35, -.22, .28)
        return [int(round(v * 255)) for v in np.clip(t, .08, .92)], float(green[s][m].mean())
    edits = []
    fixes = [(at(*e['at']), e) for e in facts.get('buildings', [])]
    dropped, used = [], []
    for b in kept:
        c, g = roof(b['g'])
        p = b['g'].representative_point()
        e = next((e for q, e in fixes if b['g'].contains(q) and not e.get('high')), None)
        # 沒有名字、整片是樹或草的估計輪廓不可信
        if e is None and b['src'] == 'ov_est' and g > .72:
            dropped.append(b)
            continue
        r = dict(at=[round(p.x, 1), round(p.y, 1)])
        if c:
            r['roof'] = '%02x%02x%02x' % tuple(c)
        if b.get('piece'):
            r['at'] = [round(b['piece'].x, 1), round(b['piece'].y, 1)]
            r['rings'] = [[round(v * 10) for c in q.coords[:-1] for v in c[:2]] for q in (b['g'].exterior, *b['g'].interiors)]
        if campus.contains(p):
            r['school'] = 1
        if e and e.get('form') == 'hip':
            r['hip'] = hip(b['g'])
        if e:
            used.append(e['name'])
            if not b.get('piece'):
                r['at'] = [round(v, 1) for v in fr.xy(*e['at'])]
            r.update({k: e[k] for k in ('name', 'h', 'f', 'wall', 'window', 'roof', 'high') if k in e})
        edits.append(r)
    solids = [b['g'] for b in kept if not any(b is d for d in dropped)] + [h['g'] for h in houses]
    out_houses = []
    for h in houses:
        c, g = roof(h['g'])
        ring = list(h['g'].exterior.coords)[:-1]
        out_houses.append([h['f'], int(h['known']), '%02x%02x%02x' % tuple(c or (140, 138, 132)), [round(v * 10) for p in ring for v in p]])

    # 樹：綠色減去影子、屋頂、水面與草坪
    built = fr.mask([g.buffer(.4) for g in solids])
    lawn = fr.mask([Polygon(q.exterior) for f in fr.layers('osm.json', 'landuse') if f['properties'].get('leisure') in ('pitch', 'track') for q in polys(fr.local(shape(f['geometry'])).buffer(0))])   # 跑道中間也算
    rough = nd.uniform_filter(std, 9)
    canopy = nd.binary_opening(leafy & ~built & ~lawn & (rough > 1.7), iterations=1)
    T = crowns(canopy, None)
    trees = []
    for x, y, r in T:
        h = min(17, max(3.4, (r / .92 - 1.15) / .34))
        trees += [round((x * RES - fr.X) * 10), round((fr.Y - y * RES) * 10), round(h * 10)]

    # 地面：1 公尺一格，0 不改 1 鋪面 2 綠地 3 裸土
    soil = (gr < -.035) & (L > 95) & ~built
    soft = green & (~cast | trees_solid) | nd.binary_dilation(canopy, iterations=2)
    kind = np.where(soft, 2, np.where(soil, 3, 1)).astype(np.uint8)
    kind[built] = 1
    kind = np.stack([nd.uniform_filter((kind == k).astype(np.float32), 5) for k in (1, 2, 3)]).argmax(0) + 1
    kind = kind.astype(np.uint8)
    kind[lawn | water] = 0
    kind = kind[::2, ::2]
    im = Image.fromarray(kind, 'P')
    im.putpalette([0, 0, 0, 150, 150, 150, 0, 160, 0, 170, 130, 90] + [0] * 756)
    buf = io.BytesIO()
    im.save(buf, 'PNG', optimize=True, bits=2)

    doc = dict(
        id=name, title=fr.site['title'], center=[fr.lon, fr.lat], metres=[fr.kx, fr.ky], extent=[round(fr.X, 1), round(fr.Y, 1)],
        guess=list(GUESS), storey=STOREY,
        note=dict(observed='屋頂顏色、樹冠位置與鋪面範圍：判讀內政部國土測繪中心正射影像（WMTS PHOTO2），影像本身未收錄',
                  mapped='校舍輪廓：© OpenStreetMap contributors（ODbL）與 Overture Maps；校區範圍：內政部國土測繪中心各級學校範圍圖；街屋臨街位置：縣市門牌坐標（政府資料開放授權條款第 1 版）',
                  inferred='街屋進深、沒有樓層門牌的街屋樓數為推估；houses 第二欄為 1 的樓數有依據'),
        remove=[[round(d['g'].representative_point().x, 1), round(d['g'].representative_point().y, 1)] for d in dropped] + [[round(p.x, 1), round(p.y, 1)] for p in gone],
        high=[dict({k: e[k] for k in ('name', 'h', 'f', 'wall', 'window') if k in e}, at=[round(v, 1) for v in fr.xy(*e['at'])]) for e in facts.get('buildings', []) if e.get('high')],
        add=[dict({k: v for k, v in e.items() if k not in ('ring', 'base')}, base=[round(v, 1) for v in fr.xy(*e['base'])], ring=[[round(v, 1) for v in fr.xy(*p)] for p in e['ring']]) for e in facts.get('towers', [])],
        edits=edits, houses=out_houses, trees=trees, ground=base64.b64encode(buf.getvalue()).decode())
    dst = ROOT / 'web/campuses' / f'{name}.json'
    text = json.dumps(doc, ensure_ascii=False, separators=(',', ':'))
    dst.write_text(text)
    idx = dst.parent / 'index.json'
    rows = [r for r in (json.loads(idx.read_text()) if idx.exists() else []) if r['id'] != name] + [dict(id=name, title=fr.site['title'], short=fr.site['short'], box=fr.site['bbox'])]
    idx.write_text(json.dumps(sorted(rows, key=lambda r: r['id']), ensure_ascii=False, indent=1) + '\n')
    zone_guess = len(guess)
    print(f'{name} 太陽 {az}° 影長比 {cot:.2f}；沿用輪廓 {len(edits)}、剔除 {len(dropped)}；猜測 {zone_guess} 棟 → 街屋 {len(lots)}、大樓 {len(blocks)}；門牌 {len(doors) + inside_real}（已有輪廓 {inside_real}）；樹 {len(T)}；{len(text) / 1024:.0f} KB')
    print('  補中段', len(extra), '；補回切半', [r.get('name', r['at']) for r in edits if 'rings' in r])
    print('  核對表沒對到輪廓：', [e['name'] for e in facts.get('buildings', []) if e['name'] not in used and not e.get('high')])
    print('  門牌樓層高得不合理、已改用同排樓層，請核對：', [(d['road'], d['lane'], d['no'], f) for d, f in odd])
    return fr, a, doc


def small_mask(g, fr, s):
    from PIL import ImageDraw
    h, w = s[0].stop - s[0].start, s[1].stop - s[1].start
    im = Image.new('1', (max(1, w), max(1, h)))
    d = ImageDraw.Draw(im)
    for p in polys(g):
        d.polygon([(u - s[1].start, v - s[0].start) for u, v in (fr.px(*c[:2]) for c in p.exterior.coords)], fill=1)
        for r in p.interiors:
            d.polygon([(u - s[1].start, v - s[0].start) for u, v in (fr.px(*c[:2]) for c in r.coords)], fill=0)
    return np.asarray(im)[:min(h, fr.h - s[0].start), :min(w, fr.w - s[1].start)]


if __name__ == '__main__':
    main(sys.argv[1])
