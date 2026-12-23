"""大學周邊判讀共用的座標框、圖層讀取與栅格工具。"""
import json, math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from shapely import STRtree, affinity
from shapely.geometry import shape, box, Polygon, MultiPolygon
from shapely.ops import transform, unary_union

Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parents[2]
SITES = json.loads((Path(__file__).parent / 'sites.json').read_text())
RES = 0.5
# 只有門牌或模糊衛星影像撐著的輪廓，位置與形狀都是猜的
GUESS = ('v4_addr', 'v4_addr_h', 'v4_voro', 'ours2')
WIDTH = dict(motorway=22, trunk=18, primary=16, secondary=13, tertiary=10, residential=5.5, unclassified=5.5, living_street=4.5, service=3.6, pedestrian=4)


def polys(g):
    return [] if g.is_empty else [g] if g.geom_type == 'Polygon' else [p for q in getattr(g, 'geoms', []) for p in polys(q)]


class Frame:
    """x 向東、y 向北，公尺，原點在範圍中心。"""
    def __init__(self, name):
        self.name, self.site, self.dir = name, SITES[name], ROOT / 'work/campus' / name
        w, s, e, n = self.site['bbox']
        self.lon, self.lat = round((w + e) / 2, 6), round((s + n) / 2, 6)
        p = math.radians(self.lat)
        self.kx = round(111412.84 * math.cos(p) - 93.5 * math.cos(3 * p), 2)
        self.ky = round(111132.92 - 559.82 * math.cos(2 * p) + 1.175 * math.cos(4 * p), 2)
        self.X, self.Y = (e - w) / 2 * self.kx, (n - s) / 2 * self.ky
        self.zone = box(-self.X, -self.Y, self.X, self.Y)
        self.w, self.h = int(2 * self.X / RES), int(2 * self.Y / RES)

    def xy(self, lon, lat):
        return (lon - self.lon) * self.kx, (lat - self.lat) * self.ky

    def local(self, geom):
        return transform(lambda x, y, z=None: ((np.asarray(x) - self.lon) * self.kx, (np.asarray(y) - self.lat) * self.ky), geom)

    def load(self, name):
        return json.loads((self.dir / name).read_text())

    def layers(self, name, layer):
        for t in self.load(name)['features']:
            for l in t['features']:
                if l['properties']['layer'] == layer:
                    yield from l['features']

    def buildings(self):
        """圖磚邊界切開的同一棟（同編號）先併回來。"""
        parts = {}
        for i, f in enumerate(self.layers('buildings.json', 'buildings')):
            parts.setdefault(f.get('id', -i), (f['properties'], []))[1].append(shape(f['geometry']).buffer(0))
        out = []
        for p, gs in parts.values():
            for g in polys(self.local(unary_union(gs))):
                if g.area > 4 and self.zone.contains(g.representative_point()):
                    out.append(dict(p, g=g))
        return self.mend(out)

    def mend(self, B):
        """圖磚把跨邊界的建物只留下一半。貼著邊界的輪廓改用 Overture 原始輪廓。"""
        if not (self.dir / 'outlines.json').exists():
            return B
        n = 2 ** 14
        w, s, e, t = self.site['bbox']
        fy = lambda la: (1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * n
        X = [self.xy(x / n * 360 - 180, 0)[0] for x in range(int((w + 180) / 360 * n), int((e + 180) / 360 * n) + 2)]
        Y = [self.xy(0, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n)))))[1] for y in range(int(fy(t)), int(fy(s)) + 2)]
        full = [self.local(shape(r['geometry'])).buffer(0) for r in self.load('outlines.json') if r['kind'] == 'building']
        tree = STRtree(full)
        for b in B:
            x0, y0, x1, y1 = b['g'].bounds
            if not b['src'].startswith('ov_') or not (any(min(abs(x0 - x), abs(x1 - x)) < .4 for x in X) or any(min(abs(y0 - y), abs(y1 - y)) < .4 for y in Y)):
                continue
            b['cut'] = 1
            hit = [full[i] for i in tree.query(b['g'], 'intersects') if full[i].intersection(b['g']).area > .9 * b['g'].area]
            if hit and max(hit, key=lambda g: g.area).area > b['g'].area * 1.04:
                b.update(piece=b['g'].representative_point(), g=max(polys(max(hit, key=lambda g: g.area)), key=lambda g: g.area))
        return B

    def photo(self):
        m = self.load('ortho.json')
        N = 2 ** m['z'] * 256
        px = lambda lo, la: ((lo + 180) / 360 * N - m['x0'] * 256, (1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * N - m['y0'] * 256)
        w, s, e, n = self.site['bbox']
        a, b = px(w, n), px(e, s)
        im = Image.open(self.dir / 'ortho.png').convert('RGB')
        return np.asarray(im.resize((self.w, self.h), Image.BOX, box=(*a, *b))).astype(np.float32)

    def px(self, x, y):
        return (x + self.X) / RES, (self.Y - y) / RES

    def mask(self, geoms):
        im = Image.new('1', (self.w, self.h))
        d = ImageDraw.Draw(im)
        for g in geoms:
            for p in polys(g):
                if len(p.interiors):
                    x0, y0, x1, y1 = p.bounds
                    a, b = self.px(x0, y1), self.px(x1, y0)
                    o = int(a[0]) - 1, int(a[1]) - 1
                    t = Image.new('1', (int(b[0] - o[0]) + 3, int(b[1] - o[1]) + 3))
                    q = ImageDraw.Draw(t)
                    at = lambda r: [(u - o[0], v - o[1]) for u, v in (self.px(*c[:2]) for c in r.coords)]
                    q.polygon(at(p.exterior), fill=1)
                    for r in p.interiors:
                        q.polygon(at(r), fill=0)
                    d.bitmap(o, t, fill=1)
                else:
                    d.polygon([self.px(*c[:2]) for c in p.exterior.coords], fill=1)
        return np.asarray(im)

    def roads(self):
        for f in self.layers('osm.json', 'roads'):
            p = f['properties']
            if p.get('highway') in WIDTH and not p.get('tunnel'):
                for l in [shape(f['geometry'])] if f['geometry']['type'] == 'LineString' else shape(f['geometry']).geoms:
                    yield p, self.local(l)


def tones(a):
    """每個像素的明度與三種色差。先平滑到約 1.5 公尺，避開車輛與雜訊。"""
    f = nd.uniform_filter(a, (3, 3, 1))
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    L = .299 * r + .587 * g + .114 * b
    return L, (g - r) / L, (g - b) / L


def shadow(g, h, sun):
    """高 h 公尺的輪廓投在平地上的影子，不含自己。"""
    dx, dy = sun[0] * h, sun[1] * h
    out = []
    for p in polys(g):
        c = list(p.exterior.coords)
        out += [Polygon([a, b, (b[0] + dx, b[1] + dy), (a[0] + dx, a[1] + dy)]).buffer(0) for a, b in zip(c, c[1:])]
        out.append(affinity.translate(p, dx, dy))
    return unary_union(out).difference(g)


def find_sun(fr, L, known):
    """以已知樓高的建物反推日照：哪個方向與長度的影子帶最暗。回傳每公尺樓高的影子位移。"""
    walls = fr.mask([k['g'] for k in known])
    best = None
    lum = np.minimum(L, 160)
    def score(az, cot):
        v = (math.sin(az) * cot, math.cos(az) * cot)
        m = fr.mask([shadow(k['g'], k['h'] * .85, v) for k in known]) & ~walls
        return float(lum[m].mean()), v
    for step, span in ((20, 180), (5, 15), (2, 4)):
        c0, k0 = (0, .8) if best is None else best[2:]
        for a in range(-span, span + 1, step):
            if abs(c0 + a) > 110:   # 臺灣上午到下午的影子只會落在西、北、東
                continue
            for k in (.4, .6, .8, 1.0, 1.3) if best is None else (k0 - .15, k0, k0 + .15) if step == 5 else (k0 - .05, k0, k0 + .05):
                if k > .2:
                    s, v = score(math.radians(c0 + a), k)
                    if best is None or s < best[0]:
                        best = (s, v, c0 + a, k)
    return best


def veiled(a):
    """官方影像把部分設施打上馬賽克。那裡的顏色是色塊平均，不能拿來判讀屋頂、樹或鋪面。"""
    g = a.mean(2)
    flat = nd.maximum_filter(g, 3) - nd.minimum_filter(g, 3) < 4
    solid = nd.uniform_filter(flat.astype(np.float32), 21) > .97
    m = nd.binary_closing(np.pad(solid, 40), iterations=30)[40:-40, 40:-40]
    lab, n = nd.label(m)
    size = nd.sum(m, lab, range(1, n + 1)) * RES * RES
    keep = [i + 1 for i in range(n) if size[i] > 1200 and g[(lab == i + 1) & solid].std() > 7]   # 只有一種顏色的多半是水面或大屋頂
    return np.isin(lab, keep)
