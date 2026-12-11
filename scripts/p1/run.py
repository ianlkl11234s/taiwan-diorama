#!/usr/bin/env python3
"""P1 預烤資料：全臺建物、OSM、樹冠高圖磚與地名索引（只在本機產生，不上傳）。

單一入口，可以隨時中斷、重跑同一個指令就從斷點接著做：
  python3 scripts/p1/run.py                 # = --stage all
  python3 scripts/p1/run.py --stage osm     # 只跑某一階段
  python3 scripts/p1/run.py --pilot         # 只做涵蓋 5 個驗證點的區塊（試點）
  python3 scripts/p1/run.py --status        # 只印進度

設計：
- 全臺切成 z12 圖磚格（約 9.8 km 見方，只取 DTM 有陸地的格）。逐區塊的結果先寫暫存檔、完成後原子改名，
  再留 .done（內含該區塊統計）。中斷時半成品（*.part）會被丟棄重做。
- 每一批最多跑 --budget-min 分鐘（預設 8），時間到就做完手上的區塊後乾淨退出，重跑即接續。
- 每個區塊開始前檢查磁碟可用空間，低於 --min-free-gb（預設 8）就停。
- 進度：work/p1/PROGRESS.json（機器讀）＋ docs/P1-PROGRESS.md（人讀，每個階段完成時重寫）。
- 長步驟自動包在 `caffeinate -i` 裡（只防閒置睡眠）。
"""
import argparse
import concurrent.futures as cf
import csv
import datetime as dt
import hashlib
import importlib.util
import json
import math
import os
import shutil
import sqlite3
import subprocess
import sys
import time
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROJ = HERE.parents[1]
WORK = PROJ / "work/p1"
TMP = WORK / "tmp"
OUT = WORK / "out"
PROGRESS = WORK / "PROGRESS.json"
DOC = PROJ / "docs/P1-PROGRESS.md"

ZB = 12            # 區塊用的圖磚層級
ZT = 14            # 輸出圖磚層級
BLD_MARGIN_M = 400  # 建物區塊外擴（讀入範圍），用來把跨區塊的建物讀完整


def load_build_pack():
    """沿用 01_build_pack.py 的常數與判斷（道路等級、廟宇、other_tags 解析、來源路徑），兩邊規則一致。"""
    spec = importlib.util.spec_from_file_location("build_pack", PROJ / "scripts/01_build_pack.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


BP = load_build_pack()
SRC = {
    "buildings": Path(BP.DEFAULTS["buildings"]),
    "osm": Path(BP.DEFAULTS["osm"]),
    "canopy": Path(BP.DEFAULTS["canopy"]),
    "water": Path(BP.DEFAULTS["water"]),
    "dem": Path(BP.DEFAULTS["dem"]),
    "gazetteer": BP.ANALYTICS / "data/raw/base_map/gazetteer",
}

# 驗證點（也是試點區塊）：名稱、經度、緯度、邊長（與 recipe.json 一致；駁二是第五個，南部）
VERIFY = [
    ("xiangshan-xinyi", 121.5704, 25.0306, 2400),
    ("tamsui-estuary", 121.428, 25.166, 3000),
    ("jiufen", 121.844, 25.109, 2400),
    ("sun-moon-lake", 120.91, 23.865, 2400),
    ("kaohsiung-pier2", 120.2815, 22.6205, 2400),
]


# ---------------- 小工具 ----------------

def now():
    return dt.datetime.now().isoformat(timespec="seconds")


def log(msg):
    print(f"[{dt.datetime.now():%H:%M:%S}] {msg}", flush=True)


def run(cmd, cwd=None, env=None):
    r = subprocess.run([str(c) for c in cmd], capture_output=True, text=True, cwd=cwd, env=env)
    if r.returncode != 0:
        raise RuntimeError(f"指令失敗：{' '.join(map(str, cmd))}\n{r.stderr[-2000:]}")
    return r.stdout


def free_gb():
    return shutil.disk_usage(PROJ).free / 1e9


def dir_size(p):
    p = Path(p)
    if p.is_file():
        return p.stat().st_size
    return sum(f.stat().st_size for f in p.rglob("*") if f.is_file()) if p.exists() else 0


def human(n):
    for u in ("B", "KB", "MB", "GB"):
        if n < 1024 or u == "GB":
            return f"{n:.1f} {u}" if u != "B" else f"{n} B"
        n /= 1024


def atomic_write(path, data, mode="w"):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".part")
    with open(tmp, mode, **({"encoding": "utf-8"} if "b" not in mode else {})) as f:
        f.write(data)
    os.replace(tmp, path)


def is_done(path):
    return Path(str(path) + ".done").exists()


def mark_done(path, info=None):
    atomic_write(Path(str(path) + ".done"), json.dumps(info or {}, ensure_ascii=False))


def read_done(path):
    p = Path(str(path) + ".done")
    return json.loads(p.read_text()) if p.exists() else None


def clean_parts(d):
    """中斷留下的半成品一律丟掉重做。"""
    d = Path(d)
    if d.exists():
        for f in d.rglob("*.part"):
            f.unlink()


# ---------------- 圖磚數學 ----------------

def lonlat_to_tile(lon, lat, z):
    n = 2 ** z
    x = int((lon + 180) / 360 * n)
    y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    return x, y


def tile_bounds(z, x, y):
    """(west, south, east, north) 經緯度。"""
    n = 2 ** z
    def lat(yy):
        return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * yy / n))))
    return x / n * 360 - 180, lat(y + 1), (x + 1) / n * 360 - 180, lat(y)


def tile_bounds_3857(z, x, y):
    R = 20037508.342789244
    size = 2 * R / 2 ** z
    return -R + x * size, R - (y + 1) * size, -R + (x + 1) * size, R - y * size


# ---------------- 進度 ----------------

def load_progress():
    if PROGRESS.exists():
        return json.loads(PROGRESS.read_text())
    return {"stages": {}, "started": now()}


def save_progress(pg):
    pg["updated"] = now()
    pg["disk_free_gb"] = round(free_gb(), 1)
    pg["work_size"] = human(dir_size(WORK))
    atomic_write(PROGRESS, json.dumps(pg, ensure_ascii=False, indent=1))


def set_stage(pg, name, **kw):
    st = pg["stages"].setdefault(name, {})
    st.update(kw)
    save_progress(pg)


class Budget:
    def __init__(self, minutes, min_free):
        self.t0 = time.time()
        self.sec = minutes * 60
        self.min_free = min_free

    def left(self):
        return self.sec - (time.time() - self.t0)

    def ok(self):
        if free_gb() < self.min_free:
            raise SystemExit(f"⛔ 可用空間 {free_gb():.1f} GB 低於 {self.min_free} GB，停止。清出空間後重跑同一個指令即可接續。")
        return self.left() > 0


# ---------------- 階段 0：區塊清單 ----------------

def stage_blocks(args, pg, budget):
    """z12 圖磚格裡，DTM 有任何有效（陸地）像素的格。DTM 只涵蓋臺灣本島（建物、樹冠來源也只到 120°E 以東），
    澎湖、金門、馬祖、蘭嶼、綠島不在這份清單（OSM 與地名是全範圍，不受影響）。"""
    out = WORK / "blocks.json"
    if out.exists():
        return json.loads(out.read_text())
    from osgeo import gdal, osr
    gdal.UseExceptions()
    ds = gdal.Open(str(SRC["dem"]))
    band = ds.GetRasterBand(1)
    nd = band.GetNoDataValue()
    step = 10  # 20 m × 10 = 200 m 取樣
    bx, by = ds.RasterXSize // step, ds.RasterYSize // step
    arr = band.ReadAsArray(buf_xsize=bx, buf_ysize=by, resample_alg=gdal.GRIORA_NearestNeighbour)
    gt = ds.GetGeoTransform()
    src = osr.SpatialReference(wkt=ds.GetProjection())
    dst = osr.SpatialReference(); dst.ImportFromEPSG(4326)
    dst.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
    src.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
    tr = osr.CoordinateTransformation(src, dst)
    import numpy as np
    rows, cols = np.where((arr != nd) & (arr > -100))
    xs = gt[0] + (cols + 0.5) * step * gt[1]
    ys = gt[3] + (rows + 0.5) * step * gt[5]
    pts = tr.TransformPoints(list(zip(xs.tolist(), ys.tolist())))
    tiles = sorted({lonlat_to_tile(lo, la, ZB) for lo, la, *_ in pts})
    blocks = [{"x": x, "y": y} for x, y in tiles]
    atomic_write(out, json.dumps(blocks))
    set_stage(pg, "blocks", done=len(blocks), total=len(blocks), finished=now())
    log(f"區塊：z{ZB} 共 {len(blocks)} 格")
    return blocks


def pilot_blocks(blocks):
    keep = set()
    for _, lon, lat, size in VERIFY:
        d = size / 2 * 1.2
        dlat = d / 110574
        dlon = d / (111320 * math.cos(math.radians(lat)))
        x0, y1 = lonlat_to_tile(lon - dlon, lat - dlat, ZB)
        x1, y0 = lonlat_to_tile(lon + dlon, lat + dlat, ZB)
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                keep.add((x, y))
    # 建物外擴 400 m 在區塊邊上；鄰格的建物代表點也可能落進來，所以試點把鄰格一起做
    ring = {(x + dx, y + dy) for x, y in keep for dx in (-1, 0, 1) for dy in (-1, 0, 1)}
    return [b for b in blocks if (b["x"], b["y"]) in ring]


# ---------------- 階段 1：OSM ----------------

OSM_DIR = WORK / "osm"
LAND_GREEN = {"park", "garden", "grass", "meadow", "recreation_ground", "village_green", "common", "playground",
              "pitch", "farmland", "forest", "wood", "scrub", "cemetery", "golf_course", "dog_park", "nature_reserve"}
LAND_PAVED = {"parking", "parking_space", "motorcycle_parking", "bicycle_parking", "marketplace", "square",
              "pedestrian", "fuel", "track"}
ROAD_TAGS = ("bridge", "tunnel", "layer", "width", "lanes", "oneway", "footway", "location", "height", "indoor", "area")


def check_bp_sets():
    """land 的 green／paved 清單寫在 01_build_pack.build_osm 函式裡（不是模組常數），這裡複製一份；
    讀原始碼確認兩邊一致，避免日後改了一邊沒改另一邊。"""
    import inspect, re as _re
    src = inspect.getsource(BP.build_osm)
    for name, mine in (("green", LAND_GREEN), ("paved", LAND_PAVED)):
        m = _re.search(name + r"\s*=\s*\{([^}]*)\}", src)
        theirs = set(_re.findall(r'"([^"]+)"', m.group(1)))
        if theirs != mine:
            raise SystemExit(f"01_build_pack.py 的 {name} 清單和 p1 不一致：{sorted(theirs ^ mine)}")


def osm_id(props, kind):
    """全域唯一、< 2^53 的 feature id：way → 2×id，relation → 2×id+1（MVT 的 id 必須是非負整數）。"""
    if kind == "lines":
        return int(props["osm_id"]) * 2
    if props.get("osm_way_id"):
        return int(props["osm_way_id"]) * 2
    return int(props["osm_id"]) * 2 + 1


def stage_osm(args, pg, budget):
    """全臺 pbf 只掃兩次（lines、multipolygons；OGR OSM driver，與 01_build_pack 同一套線／面判定與 other_tags），
    再依 01_build_pack 的規則分成 roads／landuse／water／temples／building_part 五層。"""
    check_bp_sets()
    OSM_DIR.mkdir(parents=True, exist_ok=True)
    TMP.mkdir(parents=True, exist_ok=True)
    clean_parts(OSM_DIR); clean_parts(TMP)
    steps = ["lines", "multipolygons", "lakes", "split"]
    set_stage(pg, "osm", total=len(steps), done=sum(is_done(OSM_DIR / s) for s in steps))
    env = dict(os.environ, OSM_MAX_TMPFILE_SIZE="1024", OGR_INTERLEAVED_READING="YES")
    raw = {"lines": TMP / "osm_lines.geojsonl", "multipolygons": TMP / "osm_mp.geojsonl"}
    where = {
        "lines": "highway IS NOT NULL",
        "multipolygons": ("leisure IS NOT NULL OR landuse IS NOT NULL OR natural IS NOT NULL OR amenity IS NOT NULL "
                          "OR building='temple' OR other_tags LIKE '%\"religion\"=>%' OR other_tags LIKE '%\"building:part\"=>%' "
                          "OR other_tags LIKE '%\"highway\"=>%' OR other_tags LIKE '%\"place\"=>%' "
                          "OR other_tags LIKE '%\"waterway\"=>\"riverbank\"%'"),
    }
    for layer in ("lines", "multipolygons"):
        if is_done(OSM_DIR / layer):
            continue
        if not budget.ok():
            return False
        log(f"OSM：讀全臺 {layer}（約數分鐘）")
        t0 = time.time()
        part = raw[layer].with_name(raw[layer].name + ".part")
        if part.exists():
            part.unlink()
        run(["ogr2ogr", "-f", "GeoJSONSeq", part, SRC["osm"], layer, "-where", where[layer],
             "-lco", "COORDINATE_PRECISION=7"], env=env)
        os.replace(part, raw[layer])
        n = sum(1 for _ in open(raw[layer], encoding="utf-8"))
        mark_done(OSM_DIR / layer, {"features": n, "sec": round(time.time() - t0)})
        log(f"  {layer}：{n} 筆，{time.time() - t0:.0f} 秒")
    if not is_done(OSM_DIR / "lakes"):
        lk = TMP / "lakes.geojsonl"
        part = lk.with_name(lk.name + ".part")
        run(["ogr2ogr", "-f", "GeoJSONSeq", part, SRC["water"], "-lco", "COORDINATE_PRECISION=7"])
        os.replace(part, lk)
        mark_done(OSM_DIR / "lakes", {"features": sum(1 for _ in open(lk, encoding="utf-8"))})
    if not is_done(OSM_DIR / "split"):
        if not budget.ok():
            return False
        log("OSM：分層")
        stats = osm_split(raw)
        mark_done(OSM_DIR / "split", stats)
        # 驗證過的中間檔（原始 lines／multipolygons）可刪；之後只用分好的層
        for p in list(raw.values()) + [TMP / "lakes.geojsonl"]:
            p.unlink(missing_ok=True)
    set_stage(pg, "osm", done=len(steps), finished=pg["stages"]["osm"].get("finished") or now(), layers=read_done(OSM_DIR / "split"))
    return True


def osm_split(raw):
    names = ("roads", "landuse", "water", "temples", "building_part")
    fh = {n: open(OSM_DIR / f"{n}.geojsonl.part", "w", encoding="utf-8") for n in names}
    cnt = defaultdict(int)
    widths = BP.ROAD_WIDTHS

    def emit(layer, fid, props, geom):
        props = {k: v for k, v in props.items() if v not in (None, "")}
        fh[layer].write(json.dumps({"type": "Feature", "id": fid, "properties": props, "geometry": geom},
                                   ensure_ascii=False, separators=(",", ":")) + "\n")
        cnt[layer] += 1

    # 道路：01_build_pack 一定會略過的（施工、月台、室內、area=yes、不在寬度表的等級）先丟掉；
    # 隧道、人行道（footway=sidewalk／crossing）保留標籤，讓瀏覽器端照同一套規則判斷
    for line in open(raw["lines"], encoding="utf-8"):
        f = json.loads(line)
        p = f["properties"]
        hw = p.get("highway")
        tags = BP.osm_tags(p.get("other_tags"))
        if not hw or not f.get("geometry") or hw in BP.ROAD_SKIP or tags.get("indoor") == "yes" or tags.get("area") == "yes":
            cnt["roads_skipped"] += 1
            continue
        if hw not in widths and hw.replace("_link", "") not in widths:
            cnt["roads_skipped"] += 1
            continue
        props = {"highway": hw, "name": p.get("name")}
        props.update({k: tags.get(k) for k in ROAD_TAGS if k not in ("indoor", "area")})
        emit("roads", osm_id(p, "lines"), props, f["geometry"])

    for line in open(raw["multipolygons"], encoding="utf-8"):
        f = json.loads(line)
        p = f["properties"]
        if not f.get("geometry"):
            continue
        tags = BP.osm_tags(p.get("other_tags"))
        fid = osm_id(p, "mp")
        if "building:part" in tags:
            emit("building_part", fid, {"name": p.get("name"), "height": tags.get("height"),
                                        "building:part": tags.get("building:part")}, f["geometry"])
            continue   # 與 01_build_pack 相同：building:part 不再進其他層
        bld = p.get("building")
        if bld and (bld == "temple" or tags.get("religion") in BP.TEMPLE_RELIGIONS):
            emit("temples", fid, {"name": p.get("name"), "religion": tags.get("religion"), "building": bld}, f["geometry"])
        # 水面（01_build_pack.build_water 的 where 條件）
        if not bld and (p.get("natural") == "water" or p.get("landuse") in ("reservoir", "basin") or tags.get("waterway") == "riverbank"):
            emit("water", fid, {"src": "osm", "name": p.get("name"), "water": tags.get("water"),
                                "natural": p.get("natural"), "landuse": p.get("landuse")}, f["geometry"])
        if bld:
            continue
        kinds = {"leisure": p.get("leisure"), "landuse": p.get("landuse"), "natural": p.get("natural"),
                 "amenity": p.get("amenity"), "highway": tags.get("highway"), "place": tags.get("place")}
        vals = [v for v in kinds.values() if v]
        c = "green" if any(k in LAND_GREEN for k in vals) else "paved" if any(k in LAND_PAVED for k in vals) else None
        if c:
            emit("landuse", fid, dict(kinds, c=c), f["geometry"])

    # 湖泊池塘檔（lakes_ponds_osm，也是 OSM 衍生；01_build_pack 與 OSM 水面合併使用）
    lk = TMP / "lakes.geojsonl"
    for i, line in enumerate(open(lk, encoding="utf-8")):
        f = json.loads(line)
        p = f["properties"]
        if not f.get("geometry"):
            continue
        # id：2^51 以上避開 OSM 編號
        emit("water", 2 ** 51 + i, {"src": "lakes", "name": p.get("name"), "water": p.get("water"),
                                    "osm": f"{p.get('osm_type')}/{p.get('osm_id')}"}, f["geometry"])
    for n in names:
        fh[n].close()
        os.replace(OSM_DIR / f"{n}.geojsonl.part", OSM_DIR / f"{n}.geojsonl")
    log("  " + "、".join(f"{k} {v}" for k, v in cnt.items()))
    return dict(cnt)


# ---------------- 階段 2：建物（逐區塊） ----------------

BLD_DIR = WORK / "buildings"
BLD_DIR_V2 = WORK / "buildings_v2"   # 建物 v2：臺中改用官方建物（其餘與 v1 相同）
OUT_V2 = WORK / "out_v2"
OFF_DIR = WORK / "official"
# 官方建物原檔（analytics data/raw，不進 git；SOURCE.md 在同一目錄）
OFFICIAL_RAW = {"tc114": BP.ANALYTICS / "data/raw/base_map/taichung_buildings_114/01-SHP/114期末_B0001_1216n.shp"}
_OSM_SMALL = None


def _load_osm_small():
    """廟宇與 building:part（全臺量少），每個 worker 讀一次。"""
    global _OSM_SMALL
    if _OSM_SMALL is None:
        from shapely.geometry import shape
        out = {}
        for n in ("temples", "building_part"):
            feats = []
            for line in open(OSM_DIR / f"{n}.geojsonl", encoding="utf-8"):
                f = json.loads(line)
                g = shape(f["geometry"])
                feats.append((g.bounds, f["properties"], f["geometry"]))
            out[n] = feats
        _OSM_SMALL = out
    return _OSM_SMALL


def building_block(x, y, v2=False):
    """外擴 400 m 不夠（有建物碰到外擴邊界、重心又在本區塊＝可能被截斷）就加大到 1200、3000 m 重做。"""
    for margin in (BLD_MARGIN_M, 1200, 3000):
        info = _building_block(x, y, margin, v2)
        if info["edge_cut_in_core"] == 0:
            break
    return info


def building_block_v2(x, y):
    return building_block(x, y, v2=True)


def _building_block(x, y, margin, v2=False):
    """一個 z12 區塊：讀 z16 建物碎片（外擴 margin m）→ 依 01_build_pack 的規則合併 → 代表點（重心）落在本區塊才收。
    輸出經緯度 GeoJSONSeq，屬性 h、f、src，加上 t（廟宇名）、bp（OSM 有高度的 building:part 數）。"""
    import numpy as np
    from pyproj import Transformer
    from shapely import STRtree
    from shapely import transform as stransform
    from shapely.geometry import box, mapping, shape
    from shapely.ops import unary_union

    dst = (BLD_DIR_V2 if v2 else BLD_DIR) / f"b_{x}_{y}.geojsonl"
    w, s, e, n = tile_bounds(ZB, x, y)
    lat0, lon0 = (s + n) / 2, (w + e) / 2
    dlat = margin / 110574
    dlon = margin / (111320 * math.cos(math.radians(lat0)))
    W, S, E, N = w - dlon, s - dlat, e + dlon, n + dlat
    srs = BP.local_srs(lon0, lat0)
    raw = TMP / f"bld_{x}_{y}.geojson"
    raw.unlink(missing_ok=True)   # 上次中斷留下的暫存
    run(["ogr2ogr", "-f", "GeoJSON", raw, SRC["buildings"], "buildings", "-oo", "ZOOM_LEVEL=16",
         "-spat_srs", "EPSG:4326", "-spat", W, S, E, N, "-t_srs", srs])
    feats = json.loads(raw.read_text())["features"]
    raw.unlink()
    to_ll = Transformer.from_crs(srs, "EPSG:4326", always_xy=True)
    to_xy = Transformer.from_crs("EPSG:4326", srs, always_xy=True)

    def ll(g):
        return stransform(g, lambda c: np.column_stack(to_ll.transform(c[:, 0], c[:, 1])))

    def xy(g):
        return stransform(g, lambda c: np.column_stack(to_xy.transform(c[:, 0], c[:, 1])))

    # 讀入範圍的外框（局部座標）；碰到外框的建物可能被截斷
    win = xy(box(W, S, E, N)).boundary

    groups = defaultdict(list)
    for f in feats:
        p = f["properties"]
        if not p.get("h") or p["h"] <= 0:
            continue
        groups[(p.get("h"), p.get("f"), p.get("src"), p.get("v"))].append(shape(f["geometry"]))
    seam = 0.35   # 與 01_build_pack --seam-m 預設相同
    min_area = 4.0
    kept = []
    edge_cut = 0
    dropped_foreign = 0
    for (h, fl, src, _v), geoms in groups.items():
        merged = unary_union(geoms)
        if len(geoms) > 1:
            merged = merged.buffer(seam, join_style="mitre").buffer(-seam, join_style="mitre")
        for g in getattr(merged, "geoms", [merged]):
            if g.geom_type != "Polygon" or g.area < min_area:
                continue
            c = g.centroid
            lo, la = to_ll.transform(c.x, c.y)
            if not (w <= lo < e and s <= la < n):
                dropped_foreign += 1
                continue
            if g.distance(win) < 0.5:
                edge_cut += 1
            kept.append({"h": round(float(h), 1), "f": fl, "src": src, "_g": g})

    # id：區塊內依重心排序編號（v1 規則）。v2 先替既有建物照 v1 編號、官方建物另編（區塊 id＋500000 起），
    # 這樣跨市界的區塊裡，沒被取代的建物 id 和 v1 一樣，界外圖磚內容完全不變
    base_id = (x * 4096 + y) * 1_000_000
    kept.sort(key=lambda b: (round(b["_g"].centroid.y, 1), round(b["_g"].centroid.x, 1)))
    for i, b in enumerate(kept):
        b["_id"] = base_id + i
    # v2：官方建物取代（規則與 01_build_pack.build_buildings 相同：用完整輪廓判斷覆蓋比例，再收重心在本區塊的官方建物）
    off_info = {}
    if v2:
        sets = BP.official_sets(W, S, E, N)
        if sets:
            tmpd = TMP / f"off_{x}_{y}"   # 每個區塊自己的暫存目錄（平行跑不會互蓋）
            tmpd.mkdir(parents=True, exist_ok=True)
            official = BP.read_official(sets, W, S, E, N, srs, tmpd)
            tmpd.rmdir()
            items = [(b, b["_g"]) for b in kept]
            items, dropped = BP.replace_by_official(items, official, sets[0][1]["replace_cover"])
            kept = [b for b, _ in items]
            mine = []
            for p, g in official:
                c = g.centroid
                lo, la = to_ll.transform(c.x, c.y)
                if w <= lo < e and s <= la < n:
                    mine.append({"h": p["h"], "f": p.get("f"), "src": p["src"], "oid": p.get("oid"), "_g": g})
            mine.sort(key=lambda b: (round(b["_g"].centroid.y, 1), round(b["_g"].centroid.x, 1)))
            assert len(mine) < 500_000 and len(kept) < 500_000
            for j, b in enumerate(mine):
                b["_id"] = base_id + 500_000 + j
            kept += mine
            added = len(mine)
            off_info = {"official_added": added, "replaced": dropped}

    # 廟宇與 building:part（局部座標）
    osm = _load_osm_small()
    def local_feats(name):
        res = []
        for (bx0, by0, bx1, by1), props, geom in osm[name]:
            if bx1 < W or bx0 > E or by1 < S or by0 > N:
                continue
            g = xy(shape(geom)).buffer(0)
            if not g.is_empty:
                res.append((props, g))
        return res
    temples = local_feats("temples")
    parts = [(p, g) for p, g in local_feats("building_part") if p.get("height")]
    if temples:
        tt = STRtree([g for _, g in temples])
        for b in kept:
            g = b["_g"]
            for i in tt.query(g):
                tp, tg = temples[i]
                if g.intersection(tg).area >= 0.5 * min(g.area, tg.area):
                    b["t"] = tp.get("name") or "廟"
                    break
    if parts:
        pt = STRtree([g for _, g in parts])
        for b in kept:
            g = b["_g"]
            nbp = sum(1 for i in pt.query(g) if parts[i][1].intersection(g).area > 0.6 * parts[i][1].area)
            if nbp:
                b["bp"] = nbp

    kept.sort(key=lambda b: b["_id"])
    lines = []
    for b in kept:
        fid = b.pop("_id")
        g = ll(b.pop("_g"))
        geom = mapping(g)
        geom["coordinates"] = [[[round(c[0], 7), round(c[1], 7)] for c in ring] for ring in geom["coordinates"]]
        props = {k: v for k, v in b.items() if v is not None}
        lines.append(json.dumps({"type": "Feature", "id": fid, "properties": props, "geometry": geom},
                                ensure_ascii=False, separators=(",", ":")))
    atomic_write(dst, "\n".join(lines) + ("\n" if lines else ""))
    info = {"pieces_in": len(feats), "buildings": len(kept), "edge_cut_in_core": edge_cut,
            "temples": sum(1 for b in kept if b.get("t")), "with_parts": sum(1 for b in kept if b.get("bp")), "margin_m": margin, **off_info}
    mark_done(dst, info)
    return info


def run_blocks(name, fn, blocks, out_dir, suffix, pg, budget, workers):
    out_dir.mkdir(parents=True, exist_ok=True)
    TMP.mkdir(parents=True, exist_ok=True)
    clean_parts(out_dir)
    todo = [b for b in blocks if not is_done(out_dir / f"{suffix}_{b['x']}_{b['y']}.{ 'geojsonl' if suffix == 'b' else 'sqlite'}")]
    total = len(blocks)
    set_stage(pg, name, total=total, done=total - len(todo))
    if not todo:
        return True
    log(f"{name}：剩 {len(todo)}／{total} 區塊，{workers} 路平行")
    done_now = 0
    last_save = time.time()
    with cf.ProcessPoolExecutor(max_workers=workers) as ex:
        it = iter(todo)
        running = {}
        def submit():
            if not budget.ok():
                return False
            b = next(it, None)
            if b is None:
                return False
            running[ex.submit(fn, b["x"], b["y"])] = b
            return True
        for _ in range(workers):
            if not submit():
                break
        while running:
            fut = next(cf.as_completed(running))
            b = running.pop(fut)
            try:
                fut.result()
                done_now += 1
            except Exception as err:   # 單一區塊失敗：記下，重跑會再試
                log(f"  ⚠️ 區塊 {b['x']},{b['y']} 失敗：{str(err)[:300]}")
                pg.setdefault("errors", []).append({"stage": name, "x": b["x"], "y": b["y"], "err": str(err)[:300], "at": now()})
            if time.time() - last_save > 20:
                set_stage(pg, name, done=total - len(todo) + done_now)
                last_save = time.time()
                log(f"  {name}：{total - len(todo) + done_now}／{total}（剩 {budget.left() / 60:.1f} 分鐘預算）")
            submit()
    remaining = len(todo) - done_now
    set_stage(pg, name, done=total - remaining)
    return remaining == 0


# ---------------- 階段 2b：官方建物（v2） ----------------

def _file_sig(p):
    st = Path(p).stat()
    return f"{st.st_size}:{int(st.st_mtime)}"


def official_rule_sig(key):
    """官方建物規則＋原檔的指紋：規則或原檔變了就重做官方檔與 v2 圖磚。"""
    rule = BP.RULES["official_buildings"][key]
    return hashlib.sha1(json.dumps([rule, _file_sig(OFFICIAL_RAW[key])], ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:10]


def stage_official(args, pg, budget):
    """官方建物原檔 → work/p1/official/<key>.gpkg（EPSG:4326，屬性 h、f、src、oid）。規則在 web/build-rules.json official_buildings：
    - 幾何：去 Z、make valid、多部件拆開，面積 < min_area_m2 丟掉
    - 高度＝地上樓層 × floor_m；樓層 0／空值依房屋型態給預設樓層，src 標 <key>_est、f 留空
    - 自身重疊：被另一棟蓋住 ≥ self_overlap（以較小那棟的面積計）的兩棟，留高的（同高留面積大的）"""
    import numpy as np
    import shapely
    from osgeo import ogr
    from pyproj import Transformer
    ogr.UseExceptions()
    OFF_DIR.mkdir(parents=True, exist_ok=True)
    clean_parts(OFF_DIR)
    keys = [k for k in BP.RULES.get("official_buildings", {}) if not k.startswith("_")]
    set_stage(pg, "official", total=len(keys), done=sum((read_done(OFF_DIR / f"{k}.gpkg") or {}).get("sig") == official_rule_sig(k) for k in keys))
    for key in keys:
        dst = OFF_DIR / f"{key}.gpkg"
        sig = official_rule_sig(key)
        if (read_done(dst) or {}).get("sig") == sig:
            continue
        if not budget.ok():
            return False
        rule = BP.RULES["official_buildings"][key]
        log(f"官方建物 {key}：讀原檔")
        t0 = time.time()
        ds = ogr.Open(str(OFFICIAL_RAW[key]))
        ly = ds.GetLayer()
        srs_wkt = ly.GetSpatialRef().ExportToWkt()
        wkb, oid, floors, btype = [], [], [], []
        stat = defaultdict(int)
        for f in ly:
            g = f.GetGeometryRef()
            stat["raw"] += 1
            if g is None or g.IsEmpty():
                stat["empty"] += 1
                continue
            g.FlattenTo2D()
            wkb.append(bytes(g.ExportToWkb()))
            oid.append(f.GetField("ID")); floors.append(f.GetField("B1D") or 0); btype.append(f.GetField("B1B") or "")
        geoms = shapely.from_wkb(wkb)
        stat["invalid"] = int((~shapely.is_valid(geoms)).sum())
        geoms = shapely.make_valid(geoms)
        # 拆成單一多邊形（make_valid 可能產生 GeometryCollection；線、點丟掉）
        polys, idx = shapely.get_parts(geoms, return_index=True)
        isp = shapely.get_type_id(polys) == 3
        polys, idx = polys[isp], idx[isp]
        area = shapely.area(polys)
        big = area >= rule["min_area_m2"]
        stat["parts"] = int(len(polys)); stat["small_dropped"] = int((~big).sum())
        polys, idx, area = polys[big], idx[big], area[big]
        fl = np.array(floors)[idx]; bt = np.array(btype)[idx]
        est = fl <= 0
        dflt = np.array([rule["missing_floors"]["by_type"].get(t, rule["missing_floors"]["default"]) for t in bt])
        use_fl = np.where(est, dflt, fl)
        h = np.round(use_fl * rule["floor_m"], 1)
        stat["floors_missing"] = int(est.sum())
        # 自身重疊：被另一棟蓋住 ≥ 一半（以較小那棟計）→ 留高的、同高留面積大的
        tree = shapely.STRtree(polys)
        a_i, b_i = tree.query(polys, predicate="intersects")
        m = a_i < b_i
        a_i, b_i = a_i[m], b_i[m]
        inter = shapely.area(shapely.intersection(polys[a_i], polys[b_i]))
        hit = inter >= rule["self_overlap"] * np.minimum(area[a_i], area[b_i])
        drop = np.zeros(len(polys), bool)
        for i, j in sorted(zip(a_i[hit].tolist(), b_i[hit].tolist())):
            if drop[i] or drop[j]:
                continue
            lose = j if (h[i], area[i], -i) > (h[j], area[j], -j) else i
            drop[lose] = True
        stat["self_overlap_dropped"] = int(drop.sum())
        keep = ~drop
        polys, h, fl, est, oids = polys[keep], h[keep], fl[keep], est[keep], np.array(oid)[idx][keep]
        tr = Transformer.from_crs(srs_wkt, "EPSG:4326", always_xy=True)
        polys = shapely.transform(polys, lambda c: np.round(np.column_stack(tr.transform(c[:, 0], c[:, 1])), 7))
        # 座標取到 7 位小數（約 1 cm）後少數會自我相交：修好，拆開時取最大的那塊
        bad = ~shapely.is_valid(polys)
        stat["invalid_after_rounding"] = int(bad.sum())
        for i in np.where(bad)[0]:
            fixed = [q for q in shapely.get_parts(shapely.make_valid(polys[i])) if shapely.get_type_id(q) == 3]
            polys[i] = max(fixed, key=lambda q: q.area) if fixed else polys[i].buffer(0)
        part = OFF_DIR / f"{key}.geojsonl.part"
        with open(part, "w", encoding="utf-8") as fh:
            for g, hh, ff, ee, oo in zip(polys, h.tolist(), fl.tolist(), est.tolist(), oids.tolist()):
                geom = shapely.geometry.mapping(g)
                geom["coordinates"] = [[[round(c[0], 7), round(c[1], 7)] for c in ring] for ring in geom["coordinates"]]
                props = {"h": hh, "f": None if ee else int(ff), "src": f"{key}_est" if ee else key, "oid": int(oo)}
                fh.write(json.dumps({"type": "Feature", "properties": props, "geometry": geom}, ensure_ascii=False, separators=(",", ":")) + "\n")
        fgb_part = OFF_DIR / f"{key}.part.gpkg"
        fgb_part.unlink(missing_ok=True)
        run(["ogr2ogr", "-f", "GPKG", fgb_part, part, "-nln", key, "-a_srs", "EPSG:4326"])   # FlatGeobuf 在查詢框沒有資料時會回傳空殼（GDAL 3.13 實測），改用 GPKG
        part.unlink()
        os.replace(fgb_part, dst)
        stat.update(buildings=int(len(polys)), sig=sig, sec=round(time.time() - t0))
        mark_done(dst, dict(stat))
        log("  " + "、".join(f"{k} {v}" for k, v in stat.items()))
    set_stage(pg, "official", done=len(keys), finished=now(), **{k: read_done(OFF_DIR / f"{k}.gpkg") for k in keys})
    return True


def ensure_osm_small(args, pg, budget):
    """建物區塊要 OSM 的廟宇與 building:part；cleanup 之後這兩層已刪，就重做 OSM 分層（約 1–2 分鐘）。"""
    if all((OSM_DIR / f"{n}.geojsonl").exists() for n in ("temples", "building_part")):
        return True
    log("廟宇／building:part 中間檔已清掉，重做 OSM 分層")
    for st in ("lines", "multipolygons", "lakes", "split"):
        Path(str(OSM_DIR / st) + ".done").unlink(missing_ok=True)
    return stage_osm(args, pg, budget)


# ---------------- 階段 3：樹冠高（逐區塊） ----------------

CAN_DIR = WORK / "canopy"


def canopy_block(x, y):
    """z12 區塊 → 16 張 z14、256 px 灰階 PNG（像素值＝樹冠高公尺，0＝無資料／無樹；最近鄰取樣，無損）。
    整張都是 0 的圖磚不存。結果存成一個小 sqlite（z, x, y, png）。"""
    import io
    import numpy as np
    from osgeo import gdal
    from PIL import Image
    gdal.UseExceptions()
    k = 2 ** (ZT - ZB)
    px = 256 * k
    b = tile_bounds_3857(ZB, x, y)
    ds = gdal.Warp("", str(SRC["canopy"]), format="MEM", outputBounds=b, width=px, height=px,
                   resampleAlg="near", srcNodata=0, dstNodata=0, outputType=gdal.GDT_Byte)
    arr = ds.GetRasterBand(1).ReadAsArray()
    dst = CAN_DIR / f"c_{x}_{y}.sqlite"
    part = dst.with_name(dst.name + ".part")
    if part.exists():
        part.unlink()
    con = sqlite3.connect(part)
    con.execute("CREATE TABLE t (z INT, x INT, y INT, png BLOB)")
    n = 0
    nbytes = 0
    for r in range(k):
        for c in range(k):
            sub = arr[r * 256:(r + 1) * 256, c * 256:(c + 1) * 256]
            if not sub.any():
                continue
            buf = io.BytesIO()
            Image.fromarray(np.ascontiguousarray(sub), "L").save(buf, "PNG", optimize=True)
            con.execute("INSERT INTO t VALUES (?,?,?,?)", (ZT, x * k + c, y * k + r, buf.getvalue()))
            n += 1
            nbytes += buf.tell()
    con.commit(); con.close()
    os.replace(part, dst)
    info = {"tiles": n, "bytes": nbytes}
    mark_done(dst, info)
    return info


# ---------------- 階段 4：地名索引 ----------------

GAZ_FILES = [("moi_landmark_40454", "landmark.csv"), ("moi_settlement_53677", "settlement.csv"),
             ("moi_natural_40456", "natural.csv"), ("moi_admin_40281", "admin.csv")]
TYPE_CODE = {"具有地標意義公共設施": "L", "聚落": "S", "自然地理實體": "N", "行政區域": "A"}
GAZ_VERSION = 2          # 2：補 OSM 行政區＋正規化鍵（版本不同就重做這一階段）
GAZ_DIR = WORK / "gaz"
OSM_ADMIN_PLACES = ("city", "county", "town", "suburb")   # 臺灣 OSM 的縣市、鄉鎮市區地名點
ADMIN_SUFFIX = ("縣", "市", "區", "鄉", "鎮")


def norm_name(s):
    """搜尋正規化（P2 前端要用同一套）：NFKC（全形英數、空白轉半形）→ 去掉所有空白 → 「台」換成「臺」→ 英文小寫。"""
    import unicodedata
    s = unicodedata.normalize("NFKC", s or "")
    s = "".join(s.split())
    return s.replace("台", "臺").lower()


def _gaz_osm(budget):
    """從全臺 pbf 取縣市、鄉鎮市區地名點，以及 admin_level 4／7 行政界（只用來標示所在縣市、鄉鎮，不產生座標）。"""
    GAZ_DIR.mkdir(parents=True, exist_ok=True)
    clean_parts(GAZ_DIR)
    env = dict(os.environ, OSM_MAX_TMPFILE_SIZE="1024")
    jobs = {
        "places": ("points", "place IN ('city','county','town','suburb') AND name IS NOT NULL"),
        "admin": ("multipolygons", "boundary='administrative' AND admin_level IN ('4','7') AND name IS NOT NULL"),
    }
    for k, (layer, where) in jobs.items():
        dst = GAZ_DIR / f"{k}.geojsonl"
        if is_done(dst) and dst.exists():
            continue
        if not budget.ok():
            return False
        part = dst.with_name(dst.name + ".part")
        run(["ogr2ogr", "-f", "GeoJSONSeq", part, SRC["osm"], layer, "-where", where, "-lco", "COORDINATE_PRECISION=7"], env=env)
        os.replace(part, dst)
        mark_done(dst, {"features": sum(1 for _ in open(dst, encoding="utf-8"))})
    return True


def stage_gazetteer(args, pg, budget):
    dst = OUT / "placenames.json"
    if is_done(dst) and (read_done(dst) or {}).get("version") == GAZ_VERSION:
        info = read_done(dst)
        set_stage(pg, "gazetteer", done=1, total=1, finished=pg["stages"].get("gazetteer", {}).get("finished") or info.get("at")
                  or dt.datetime.fromtimestamp(dst.stat().st_mtime).isoformat(timespec="seconds"))
        return True
    if not _gaz_osm(budget):
        return False
    rows, skipped = [], defaultdict(int)
    seen = set()
    licenses = {}
    for d, fn in GAZ_FILES:
        rc = json.loads((SRC["gazetteer"] / d / "source_receipt.json").read_text())
        licenses[d] = {"src": "moi", "title": rc.get("release_title"), "publisher": rc.get("publisher"), "license": rc.get("license"),
                       "url": rc.get("landing_page"), "retrieved_at": rc.get("retrieved_at")}
        with open(SRC["gazetteer"] / d / fn, encoding="utf-8-sig") as f:
            for r in csv.DictReader(f):
                try:
                    lon, lat = float(r["Longitude"]), float(r["Latitude"])
                except (KeyError, ValueError, TypeError):
                    skipped[d + "：沒有座標"] += 1
                    continue
                if not (118 <= lon <= 123 and 21 <= lat <= 27):
                    skipped[d + "：座標超出臺灣範圍"] += 1
                    continue
                name = (r.get("PlaceName") or "").strip()
                if not name:
                    continue
                alias = [a.strip() for a in (r.get("AnotherName") or "").replace("；", "、").replace(";", "、").split("、") if a.strip() and a.strip() != name]
                key = (name, round(lon, 3), round(lat, 3))
                if key in seen:
                    skipped[d + "：重複"] += 1
                    continue
                seen.add(key)
                where = (r.get("County") or "") + (r.get("Town") or "")
                rows.append([name, "|".join(alias), round(lon, 5), round(lat, 5), TYPE_CODE.get(r.get("Type"), "?"), where, "moi"])

    # ---- OSM 行政區地名點 ----
    from shapely import STRtree
    from shapely.geometry import Point, shape
    admin = []
    for line in open(GAZ_DIR / "admin.geojsonl", encoding="utf-8"):
        f = json.loads(line)
        if f.get("geometry"):
            p = f["properties"]
            admin.append((int(p.get("admin_level") or 0), p["name"], shape(f["geometry"]).buffer(0)))
    tree = STRtree([g for _, _, g in admin])
    moi_by_name = defaultdict(list)
    for r in rows:
        moi_by_name[norm_name(r[0])].append((r[2], r[3]))
    cand = {}
    n_osm_in = 0
    for line in open(GAZ_DIR / "places.geojsonl", encoding="utf-8"):
        f = json.loads(line)
        p = f["properties"]
        name = (p.get("name") or "").strip()
        n_osm_in += 1
        if p.get("place") not in OSM_ADMIN_PLACES or not name.endswith(ADMIN_SUFFIX):
            skipped["osm：不是縣市或鄉鎮市區名稱"] += 1
            continue
        lon, lat = f["geometry"]["coordinates"][:2]
        tags = BP.osm_tags(p.get("other_tags"))
        pt = Point(lon, lat)
        inside = sorted((lv, nm) for i in tree.query(pt) for lv, nm, g in [admin[i]] if nm != name and g.contains(pt))
        # 所在：縣市層級（city／county）不標；鄉鎮市區只標所屬縣市（admin_level 4）
        where = "" if p.get("place") in ("city", "county") else "".join(nm for lv, nm in inside if lv == 4)
        k = norm_name(name)
        # 規則 1：內政部已有同名（正規化後相同）且相距 3 km 內 → 用內政部那筆
        if any(abs(lon - x) * 101 + abs(lat - y) * 111 < 3 for x, y in moi_by_name.get(k, [])):
            skipped["osm：內政部已有同名同地"] += 1
            continue
        alias = [a for a in (tags.get("alt_name") or "").split(";") if a.strip() and a.strip() != name]
        row = [name, "|".join(a.strip() for a in alias), round(lon, 5), round(lat, 5), "A", where, "osm"]
        # 規則 2：OSM 同名且所在縣市鄉鎮相同（同一地重複標點）→ 留一筆：有 admin_level 標籤者優先，其次 OSM id 小者
        rank = (0 if tags.get("admin_level") else 1, int(p.get("osm_id") or 0))
        old = cand.get((k, where))
        if old is None or rank < old[0]:
            if old is not None:
                skipped["osm：同名同區重複"] += 1
            cand[(k, where)] = (rank, row)
        else:
            skipped["osm：同名同區重複"] += 1
    osm_rows = [r for _, r in cand.values()]
    rows += osm_rows

    for r in rows:
        k = norm_name(r[0])
        r.append("" if k == r[0] else k)
    rows.sort(key=lambda r: (r[7] or r[0], r[5]))
    alias_index = sorted((norm_name(a), i) for i, r in enumerate(rows) for a in r[1].split("|") if a)
    licenses["osm"] = {"src": "osm", "title": "OpenStreetMap place 節點（city／county／town／suburb，名稱以縣市區鄉鎮結尾）",
                       "license": "ODbL 1.0（© OpenStreetMap contributors）", "url": "https://www.openstreetmap.org/copyright",
                       "file": "taiwan-latest.osm.pbf（2026-06-22）"}
    doc = {
        "_doc": "臺灣地名索引：內政部地名資料（src=moi）＋OpenStreetMap 縣市、鄉鎮市區地名點（src=osm，補內政部沒有座標的行政區）。"
                "座標都照來源，不推算。搜尋正規化 norm(s)＝NFKC（全形轉半形）→ 去掉所有空白 → 「台」換「臺」→ 英文小寫；"
                "rows 依 (key 或 name) 排序，key 只在正規化結果與 name 不同時才有值（空字串表示 key＝name）。"
                "前綴搜尋：對 norm(查詢字) 在 rows 上二分搜尋；別名用 alias_index（[norm(別名), rows 索引]，已排序）。"
                "建議排序：名稱完全相同 → 名稱前綴命中（別名命中排後）→ 行政區（type A）→ 名稱短者。"
                "type：L 地標／公共設施、S 聚落、N 自然地理、A 行政區域。where＝所在縣市＋鄉鎮（osm 的 where 由 OSM 行政界判斷）。",
        "fields": ["name", "alias", "lon", "lat", "type", "where", "src", "key"],
        "normalize": "NFKC → remove whitespace → 台→臺 → lowercase",
        "sources": licenses,
        "rows": rows,
        "alias_index": alias_index,
    }
    data = json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
    atomic_write(dst, data)
    import gzip
    info = {"version": GAZ_VERSION, "rows": len(rows), "rows_osm": len(osm_rows), "osm_place_nodes": n_osm_in,
            "bytes": len(data.encode()), "gzip_bytes": len(gzip.compress(data.encode())),
            "skipped": dict(skipped), "by_type": {t: sum(1 for r in rows if r[4] == t) for t in TYPE_CODE.values()}, "at": now()}
    mark_done(dst, info)
    set_stage(pg, "gazetteer", done=1, total=1, finished=now(), rows=len(rows), rows_osm=len(osm_rows))
    log(f"地名：{len(rows)} 筆（OSM 補 {len(osm_rows)}），{human(info['bytes'])}（gzip {human(info['gzip_bytes'])}）")
    for f in GAZ_DIR.glob("*.geojsonl"):
        f.unlink()     # 中間檔：驗證過就刪，留 .done
    return True


# ---------------- 階段 5：打包圖磚 ----------------

TIPPE_COMMON = ["-z", str(ZT), "-Z", str(ZT), "-d", "14", "--no-feature-limit", "--no-tile-size-limit",
                "--no-line-simplification", "--no-tiny-polygon-reduction", "--no-simplification-of-shared-nodes",
                "--force", "-t", "tmp"]


def blocks_hash(blocks, d=None, pat=None):
    """區塊清單（＋各區塊 .done 內容）的指紋：清單變了或某區塊重做過，打包就要重來。"""
    key = sorted((b["x"], b["y"]) for b in blocks)
    if d is not None:
        key = [(x, y, (Path(str(d / pat.format(x=x, y=y)) + ".done").read_text()
                       if Path(str(d / pat.format(x=x, y=y)) + ".done").exists() else "")) for x, y in key]
    return hashlib.sha1(json.dumps(key).encode()).hexdigest()[:10]


def tippe(args_, label):
    """tippecanoe 一律在 work/p1 底下用相對路徑跑：metadata 的 generator_options 不會帶本機絕對路徑。"""
    log(f"tippecanoe：{label}")
    t0 = time.time()
    run(["tippecanoe"] + args_, cwd=WORK)
    log(f"  {label}：{time.time() - t0:.0f} 秒")


def stage_tiles_buildings(args, pg, budget, blocks, v2=False):
    out_dir, bdir = (OUT_V2, BLD_DIR_V2) if v2 else (OUT, BLD_DIR)
    dst = out_dir / "buildings_z14.pmtiles"
    h = blocks_hash(blocks, bdir, "b_{x}_{y}.geojsonl")
    if v2:   # 區塊檔的官方規則指紋與格式也算進來（區塊統計不變、內容變了也要重打包）
        h = hashlib.sha1((h + (bdir / "official_sig.json").read_text()).encode()).hexdigest()[:10]
    if (read_done(dst) or {}).get("blocks") == h:
        return True
    files = [f"{bdir.name}/b_{b['x']}_{b['y']}.geojsonl" for b in blocks]
    missing = [f for f in files if not is_done(WORK / f)]
    if missing:
        log(f"建物區塊還沒做完（缺 {len(missing)}），先跑 --stage buildings")
        return False
    if not budget.ok():
        return False
    out_dir.mkdir(parents=True, exist_ok=True)
    part = f"{out_dir.name}/buildings_z14.part.pmtiles"
    attrib = "GlobalBuildingAtlas (TUM, Zhu et al. 2025, CC BY-NC 4.0) + OSM (© OpenStreetMap contributors, ODbL) + 內政部實價登錄"
    if v2:
        attrib += " + 臺中市政府 臺中市建物圖(114年版)，政府資料開放授權條款-第1版"
    tippe(["-o", part, "-l", "buildings", "--no-clipping",
           "-n", "Taiwan diorama buildings (merged, unclipped)" + (" v2: Taichung official buildings" if v2 else ""),
           "-A", attrib,
           "-y", "h", "-y", "f", "-y", "src", "-y", "t", "-y", "bp"] + (["-y", "oid"] if v2 else []) + TIPPE_COMMON + files,
          "建物" + (" v2" if v2 else ""))
    os.replace(WORK / part, dst)
    stats = defaultdict(int)
    for b in blocks:
        for k, v in read_done(bdir / f"b_{b['x']}_{b['y']}.geojsonl").items():
            if k == "margin_m":
                stats["blocks_margin_enlarged"] += int(v > BLD_MARGIN_M)
            else:
                stats[k] += v
    info = dict(stats, blocks=h, n_blocks=len(blocks), bytes=dst.stat().st_size, at=now())
    if v2:
        info["official"] = {k: {"sig": official_rule_sig(k), "buildings": (read_done(OFF_DIR / f"{k}.gpkg") or {}).get("buildings")}
                            for k in BP.RULES["official_buildings"] if not k.startswith("_")}
    mark_done(dst, info)
    set_stage(pg, "tiles_buildings_v2" if v2 else "tiles_buildings", done=1, total=1, finished=now(), **{k: v for k, v in info.items() if k != "blocks"})
    return True


def stage_tiles_osm(args, pg, budget):
    dst = OUT / "osm_z14.pmtiles"
    if is_done(dst):
        return True
    if not is_done(OSM_DIR / "split"):
        log("OSM 還沒分層，先跑 --stage osm")
        return False
    if not budget.ok():
        return False
    OUT.mkdir(parents=True, exist_ok=True)
    attr = ["-A", "© OpenStreetMap contributors (ODbL)"]
    # 線與小面：不切邊＋id（瀏覽器端依 id 去重，拿到完整幾何，橋長、道路長度與 01_build_pack 一致）
    tippe(["-o", "tmp/osm_a.pmtiles", "--no-clipping", "-n", "osm_a"] + attr
          + ["-L", "roads:osm/roads.geojsonl", "-L", "temples:osm/temples.geojsonl",
             "-L", "building_part:osm/building_part.geojsonl"] + TIPPE_COMMON, "OSM 道路、廟宇、建物分段")
    # 大面（森林、河面）：照一般方式切邊，避免一塊大森林被複製到幾百張圖磚；同一個 id 的碎片在瀏覽器端合併
    tippe(["-o", "tmp/osm_b.pmtiles", "-n", "osm_b", "-b", "2"] + attr
          + ["-L", "landuse:osm/landuse.geojsonl", "-L", "water:osm/water.geojsonl"] + TIPPE_COMMON, "OSM 地面分區、水體")
    part = OUT / "osm_z14.part.pmtiles"
    run(["tile-join", "-o", "out/osm_z14.part.pmtiles", "--force", "--no-tile-size-limit",
         "-n", "Taiwan diorama OSM layers", "-A", "© OpenStreetMap contributors (ODbL)",
         "tmp/osm_a.pmtiles", "tmp/osm_b.pmtiles"], cwd=WORK)
    os.replace(part, dst)
    for f in ("osm_a.pmtiles", "osm_b.pmtiles"):
        (TMP / f).unlink(missing_ok=True)
    info = {"bytes": dst.stat().st_size, "layers": read_done(OSM_DIR / "split"), "at": now()}
    mark_done(dst, info)
    set_stage(pg, "tiles_osm", done=1, total=1, finished=now(), bytes=info["bytes"])
    return True


def stage_tiles_canopy(args, pg, budget, blocks):
    dst = OUT / "canopy_z14.pmtiles"
    h = blocks_hash(blocks, CAN_DIR, "c_{x}_{y}.sqlite")
    if (read_done(dst) or {}).get("blocks") == h:
        return True
    files = [CAN_DIR / f"c_{b['x']}_{b['y']}.sqlite" for b in blocks]
    if any(not is_done(f) for f in files):
        log("樹冠區塊還沒做完，先跑 --stage canopy")
        return False
    if not budget.ok():
        return False
    mb = TMP / "canopy.mbtiles"
    mb.unlink(missing_ok=True)
    con = sqlite3.connect(mb)
    con.execute("CREATE TABLE metadata (name TEXT, value TEXT)")
    con.execute("CREATE TABLE tiles (zoom_level INT, tile_column INT, tile_row INT, tile_data BLOB)")
    lons, lats = [], []
    for b in blocks:
        w, s, e, n = tile_bounds(ZB, b["x"], b["y"])
        lons += [w, e]; lats += [s, n]
    meta = {"name": "Taiwan canopy height (m, 1 byte)", "format": "png", "type": "overlay",
            "minzoom": str(ZT), "maxzoom": str(ZT),
            "bounds": f"{min(lons)},{min(lats)},{max(lons)},{max(lats)}",
            "center": f"{(min(lons) + max(lons)) / 2},{(min(lats) + max(lats)) / 2},{ZT}",
            "attribution": "Meta & WRI High Resolution Canopy Height (CC BY 4.0)",
            "description": "灰階 PNG：像素值＝樹冠高（公尺，1–149）；0＝無資料或無樹。來源 10 m 網格，最近鄰取樣到 z14 256 px（約 9.6 m）。"}
    con.executemany("INSERT INTO metadata VALUES (?,?)", list(meta.items()))
    n = 0
    for f in files:
        src = sqlite3.connect(f)
        for z, x, y, png in src.execute("SELECT z, x, y, png FROM t"):
            con.execute("INSERT INTO tiles VALUES (?,?,?,?)", (z, x, (2 ** z - 1) - y, png))   # MBTiles 的 tile_row 是 TMS（y 反過來）
            n += 1
        src.close()
    con.execute("CREATE UNIQUE INDEX tile_index ON tiles (zoom_level, tile_column, tile_row)")
    con.commit(); con.close()
    part = OUT / "canopy_z14.part.pmtiles"
    run(["pmtiles", "convert", "tmp/canopy.mbtiles", "out/canopy_z14.part.pmtiles"], cwd=WORK)
    os.replace(part, dst)
    mb.unlink()
    info = {"tiles": n, "bytes": dst.stat().st_size, "blocks": h, "n_blocks": len(blocks), "at": now()}
    mark_done(dst, info)
    set_stage(pg, "tiles_canopy", done=1, total=1, finished=now(), tiles=n, bytes=info["bytes"])
    return True


# ---------------- 文件 ----------------

def write_doc(pg, blocks, pilot):
    def d(p):
        return read_done(p) or {}
    b = d(OUT / "buildings_z14.pmtiles")
    o = d(OUT / "osm_z14.pmtiles")
    c = d(OUT / "canopy_z14.pmtiles")
    g = d(OUT / "placenames.json")
    split = d(OSM_DIR / "split")
    st = pg.get("stages", {})
    def prog(name):
        s = st.get(name, {})
        return f"{s.get('done', 0)}／{s.get('total', '?')}" + (f"（完成 {s['finished']}）" if s.get("finished") else "")
    total_out = sum(f.stat().st_size for f in OUT.glob("*") if f.is_file() and not f.name.endswith((".done", ".part"))) if OUT.exists() else 0
    lines = [
        "# P1 預烤資料進度",
        "",
        f"> 自動產生（`scripts/p1/run.py` 每完成一個階段重寫）。最後更新 {now()}。",
        f"> 範圍：{'**試點**（涵蓋 5 個驗證點的區塊）' if pilot else '全臺'}，z{ZB} 區塊 {len(blocks)} 格。"
        f"工作目錄 `work/p1/`（不進 git），輸出在 `work/p1/out/`，**不上傳 R2**（上傳要站主同意）。",
        "",
        "## 接續指令",
        "",
        "```bash",
        "python3 scripts/p1/run.py            # 全部階段；已完成的自動跳過，每批最多約 8 分鐘",
        "python3 scripts/p1/run.py --status   # 只看進度",
        "python3 scripts/p1/verify.py         # 5 個地點比對（輸出 docs/P1-VERIFY.md）",
        "```",
        "",
        "重做：各階段驗證過的中間檔（區塊 GeoJSONSeq、樹冠 sqlite、OSM 分層檔）會在打包完成後刪除、只留 `.done` 標記，"
        "所以改了規則要重做時，刪掉 `work/p1/` 整個資料夾重跑（全部約 7 分鐘）。全臺成品已在時，`--pilot` 會拒絕執行（免得蓋成試點範圍）。",
        "",
        "實測耗時（2026-12-11，M3 MacBook、2 路平行）：OSM 讀檔＋分層約 1 分鐘、建物 528 區塊約 2 分鐘、樹冠約 30 秒、"
        "三份打包約 2.5 分鐘、地名 1 秒；全部約 6–7 分鐘。驗證 5 個地點約 1.5 分鐘。",
        "",
        "## 階段進度",
        "",
        "| 階段 | 進度 | 說明 |",
        "|---|---|---|",
        f"| blocks | {prog('blocks')} | z{ZB} 區塊清單（DTM 有陸地的格；只有臺灣本島） |",
        f"| osm | {prog('osm')} | 全臺 pbf 讀兩次＋湖泊池塘檔 → 五層 GeoJSONSeq |",
        f"| buildings | {prog('buildings')} | 逐區塊合併 z16 建物碎片 |",
        f"| canopy | {prog('canopy')} | 逐區塊切 z14 樹冠高 PNG |",
        f"| gazetteer | {prog('gazetteer')} | 地名索引 |",
        f"| tiles_buildings／tiles_osm／tiles_canopy | {prog('tiles_buildings')}／{prog('tiles_osm')}／{prog('tiles_canopy')} | tippecanoe／pmtiles 打包 |",
        f"| official／buildings_v2／tiles_buildings_v2 | {prog('official')}／{prog('buildings_v2')}／{prog('tiles_buildings_v2')} | 建物 v2：臺中改用官方建物（`work/p1/out_v2/`，規則見 notes/DECISIONS.md 第十輪） |",
        "",
        f"磁碟：工作目錄 {human(dir_size(WORK))}，輸出合計 {human(total_out)}，可用 {free_gb():.1f} GB（{now()}）。",
        "",
        "## 四份輸出",
        "",
        "| 檔案 | 內容 | 筆數 | 大小 | 來源與授權 | 產生時間 |",
        "|---|---|---|---|---|---|",
        f"| `buildings_z14.pmtiles` | 建物（圖層 buildings）：z16 碎片合併後的完整 footprint，z14 單一層級、不切邊（`--no-clipping`）、每棟有全域唯一 id；屬性 h（m）、f（樓層）、src、t（廟宇名）、bp（OSM 有高度的 building:part 數） | {b.get('buildings', '—')} 棟 | {human(b['bytes']) if b else '—'} | GlobalBuildingAtlas（TUM，CC BY-NC 4.0）＋OSM＋內政部實價登錄（經 Pulse `buildings_value_taiwan.pmtiles`）；廟宇標記來自 OSM（ODbL） | {b.get('at', '—')} |",
        f"| `osm_z14.pmtiles` | 圖層 roads（不切邊）、temples、building_part（不切邊）、landuse、water（切邊，同 id 碎片要合併） | 道路 {split.get('roads', '—')}、分區 {split.get('landuse', '—')}、水體 {split.get('water', '—')}、廟宇 {split.get('temples', '—')}、分段 {split.get('building_part', '—')} | {human(o['bytes']) if o else '—'} | OpenStreetMap `taiwan-latest.osm.pbf`（2026-06-22，ODbL，© OpenStreetMap contributors）；水體另含 lakes_ponds_osm（OSM 衍生） | {o.get('at', '—')} |",
        f"| `canopy_z14.pmtiles` | 樹冠高灰階 PNG（像素值＝公尺，0＝無資料／無樹），z14、256 px，只存有值的圖磚 | {c.get('tiles', '—')} 張 | {human(c['bytes']) if c else '—'} | Meta／WRI High Resolution Canopy Height（CC BY 4.0），`canopy_height_taiwan_10m.tif` | {c.get('at', '—')} |",
        f"| `placenames.json` | 地名索引（依正規化鍵排序，可前綴二分搜尋；另有別名索引） | {g.get('rows', '—')} 筆（其中 OSM 補行政區 {g.get('rows_osm', 0)} 筆） | {human(g['bytes']) if g else '—'}（gzip {human(g['gzip_bytes']) if g else '—'}） | 內政部地名資料（地標、聚落、自然地理、行政區域，src=moi），政府資料開放授權條款第 1 版；縣市、鄉鎮市區地名點（src=osm）OpenStreetMap，ODbL | {g.get('at') or pg['stages'].get('gazetteer', {}).get('finished') or '—'} |",
        "",
        "## 規則與取捨",
        "",
        "- **涵蓋範圍**：建物與樹冠來源都從東經 120.0° 起，DTM 也只有本島，所以**澎湖、金門、馬祖未涵蓋**（不是沒有建物）；OSM 與地名是全範圍。",
        f"- **建物合併**：每個 z{ZB} 區塊外擴 {BLD_MARGIN_M} m 讀 z16 碎片，照 `01_build_pack.py` 的規則合併（同屬性 h、f、src、v 一組 union，"
        "多片時 ±0.35 m buffer 閉合切縫，面積 < 4 m² 丟掉），重心落在本區塊的才收（跨區塊的建物只會被收一次）。"
        "`v`（價值）只當合併鍵、`ps`、`nm` 不輸出。不做簡化與裁切，瀏覽器端裁到方框後再照原規則簡化。"
        f"碰到外擴邊界、重心又在本區塊（可能被截斷）的建物數：{b.get('edge_cut_in_core', '—')}"
        f"（有這種建物的區塊會自動加大外擴到 1200／3000 m 重做；這次有 {b.get('blocks_margin_enlarged', 0)} 個區塊加大過）。",
        "- **道路**：`01_build_pack.py` 一定會丟掉的（施工、月台、室內、area=yes、不在寬度表的等級）先丟；隧道與人行道保留標籤，由瀏覽器照同一套規則判斷。",
        "- **地面分區**：只留會被分成 green／paved 的面，保留原始 leisure／landuse／natural／amenity／highway／place 讓瀏覽器重算分類（和 `01_build_pack.py` 同一套）。",
        f"- **地名**：來源有 {sum(v for k, v in g.get('skipped', {}).items() if '沒有座標' in k)} 筆沒有經緯度（多是地名辭書條目、行政區），"
        f"{sum(v for k, v in g.get('skipped', {}).items() if '重複' in k)} 筆同名同點重複，都沒收進來；不自行補座標。連江縣地名檔沒有座標、街道檔沒有座標，未納入。"
        "別名放在 alias 欄（| 分隔），另有已排序的 alias_index。",
        "- **地名：OSM 補行政區**：內政部的縣市、鄉鎮市區大多沒有座標，改從 OSM place 節點（city／county／town／suburb、名稱以縣市區鄉鎮結尾）補，"
        "座標照 OSM、不推算；所在欄由 OSM admin_level 4 行政界判斷（縣市本身不標）。OGR 讀不到行政界關聯的 label／admin_centre 成員，所以只用 place 節點。"
        "去重：(1) 內政部已有正規化後同名、相距 3 km 內的 → 用內政部那筆；(2) OSM 同名、所在縣市相同 → 留一筆（有 admin_level 標籤者優先，其次 OSM id 小者）。"
        "22 個縣市都有；村里先不做。",
        "- **搜尋正規化**（P2 前端用同一套，也寫在索引的 `_doc`／`normalize`）：NFKC（全形英數、全形空白轉半形）→ 去掉所有空白 → 「台」換「臺」→ 英文小寫。"
        "rows 依正規化鍵排序（key 欄只在與 name 不同時有值）。建議排序：名稱完全相同 → 名稱前綴命中（別名命中排後）→ 行政區 → 名稱短者。查詢結果見 P1-VERIFY.md。",
        "- **圖磚裡少掉的幾筆**：全檔不重複 id 數和分層統計對過——建物、廟宇、building:part、水體完全相同；"
        "道路少 3 筆（長度不到 1 cm 的退化線段）、地面分區少 4 筆（面積 0 的農地），tippecanoe 丟掉，`01_build_pack.py` 本來也會濾掉（線 < 1 m、面 < 20 m²）。",
        "- **feature id**：OSM way → 2×id、relation → 2×id＋1；湖泊池塘檔 2^51＋序號；建物（區塊 x×4096＋y）×10^6＋序號。都小於 2^53。",
        "- **DEM 不在這四份裡**：瀏覽器用既有的 `tiles.itsmigu.com/bathy` terrarium 圖磚；驗證時水位、海、跨水橋仍讀原 DTM（見 P1-VERIFY.md）。",
        "",
    ]
    if pg.get("errors"):
        lines += ["## 失敗紀錄（重跑會再試）", ""] + [f"- {e['at']} {e['stage']} {e.get('x')},{e.get('y')}：{e['err'][:160]}" for e in pg["errors"][-10:]] + [""]
    atomic_write(DOC, "\n".join(lines))


# ---------------- 主程式 ----------------

STAGES = ["blocks", "osm", "buildings", "canopy", "gazetteer", "tiles_osm", "tiles_buildings", "tiles_canopy",
          "official", "buildings_v2", "tiles_buildings_v2", "cleanup"]


def stage_cleanup(args, pg, budget, blocks):
    """三份圖磚都打包完成後，刪掉可重建的中間檔（區塊 GeoJSONSeq、樹冠 sqlite、OSM 分層檔），只留 .done 標記。試點模式不清。"""
    if args.pilot:
        return True
    if not all(is_done(OUT / f) for f in ("buildings_z14.pmtiles", "osm_z14.pmtiles", "canopy_z14.pmtiles")):
        return True
    freed = 0
    dirs = [("b_*.geojsonl", BLD_DIR), ("c_*.sqlite", CAN_DIR), ("*.geojsonl", OSM_DIR)]
    if is_done(OUT_V2 / "buildings_z14.pmtiles"):   # v2 打包好了才清 v2 區塊檔
        dirs.append(("b_*.geojsonl", BLD_DIR_V2))
    elif BLD_DIR_V2.exists() and any(BLD_DIR_V2.glob("b_*.geojsonl")):
        dirs = [d for d in dirs if d[1] != OSM_DIR]     # v2 還沒做完：廟宇／building:part 還要用
    for pat, d in dirs:
        for f in d.glob(pat):
            freed += f.stat().st_size
            f.unlink()
    if freed:
        log(f"清掉中間檔 {human(freed)}（保留 .done）")
    set_stage(pg, "cleanup", done=1, total=1, freed=human(freed), finished=now())
    return True


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--stage", default="all", choices=STAGES + ["all"])
    ap.add_argument("--pilot", action="store_true", help="只做涵蓋 5 個驗證點的區塊")
    ap.add_argument("--budget-min", type=float, default=8, help="這一批最多跑幾分鐘（到時做完手上區塊就停）")
    ap.add_argument("--min-free-gb", type=float, default=8)
    ap.add_argument("--workers", type=int, default=2, help="區塊平行數（最多 3）")
    ap.add_argument("--status", action="store_true")
    args = ap.parse_args()
    args.workers = max(1, min(3, args.workers))

    if args.status:
        print(PROGRESS.read_text() if PROGRESS.exists() else "還沒開始")
        return
    if not os.environ.get("P1_CAFFEINATED") and shutil.which("caffeinate"):
        os.environ["P1_CAFFEINATED"] = "1"
        os.execvp("caffeinate", ["caffeinate", "-i", sys.executable] + sys.argv)

    WORK.mkdir(parents=True, exist_ok=True)
    pg = load_progress()
    pg["pilot"] = args.pilot
    budget = Budget(args.budget_min, args.min_free_gb)
    budget.ok()
    blocks = stage_blocks(args, pg, budget)
    if args.pilot:
        blocks = pilot_blocks(blocks)
        log(f"試點：{len(blocks)} 個區塊")
        full = read_done(OUT / "buildings_z14.pmtiles") or {}
        if full.get("n_blocks", 0) > len(blocks):
            raise SystemExit("out/ 已經是全臺成品，--pilot 會把它蓋成試點範圍；要重做試點請先移走 work/p1/out/")
    want = STAGES if args.stage == "all" else [args.stage]
    complete = True
    for st in want:
        if st == "blocks":
            continue
        if not budget.ok():
            complete = False
            break
        if st == "osm":
            ok = stage_osm(args, pg, budget)
        elif st == "buildings":
            if not is_done(OSM_DIR / "split"):
                log("建物需要 OSM 的廟宇與 building:part，先跑 osm")
                ok = False
            else:
                ok = run_blocks("buildings", building_block, blocks, BLD_DIR, "b", pg, budget, args.workers)
        elif st == "canopy":
            ok = run_blocks("canopy", canopy_block, blocks, CAN_DIR, "c", pg, budget, args.workers)
        elif st == "gazetteer":
            ok = stage_gazetteer(args, pg, budget)
        elif st == "tiles_osm":
            ok = stage_tiles_osm(args, pg, budget)
        elif st == "tiles_buildings":
            ok = stage_tiles_buildings(args, pg, budget, blocks)
        elif st == "tiles_canopy":
            ok = stage_tiles_canopy(args, pg, budget, blocks)
        elif st == "official":
            ok = stage_official(args, pg, budget)
        elif st == "buildings_v2":
            ok = stage_official(args, pg, budget) and ensure_osm_small(args, pg, budget)
            if ok:
                # 官方檔或規則變了：v2 區塊全部重做
                sig = {k: official_rule_sig(k) for k in BP.RULES["official_buildings"] if not k.startswith("_")}
                sig["_format"] = 2   # 區塊檔格式：2＝官方建物帶 oid（頂樓亂數種子用）；改格式就加一，區塊全部重做
                sigf = BLD_DIR_V2 / "official_sig.json"
                if sigf.exists() and json.loads(sigf.read_text()) != sig:
                    for f in BLD_DIR_V2.glob("b_*"):
                        f.unlink()
                BLD_DIR_V2.mkdir(parents=True, exist_ok=True)
                atomic_write(sigf, json.dumps(sig))
                ok = run_blocks("buildings_v2", building_block_v2, blocks, BLD_DIR_V2, "b", pg, budget, args.workers)
        elif st == "tiles_buildings_v2":
            ok = stage_tiles_buildings(args, pg, budget, blocks, v2=True)
        elif st == "cleanup":
            ok = stage_cleanup(args, pg, budget, blocks)
        if st in ("buildings", "canopy", "buildings_v2") and ok and not pg["stages"].get(st, {}).get("finished"):
            set_stage(pg, st, finished=now())
        write_doc(pg, blocks, args.pilot)
        if not ok:
            complete = False
            break
    save_progress(pg)
    write_doc(pg, blocks, args.pilot)
    log(("✅ 這次要求的階段都完成了" if complete else "⏸ 這一批先停在這裡（時間預算到或前置未完成）；重跑同一個指令即可接續")
        + f"。work/p1 {human(dir_size(WORK))}，可用 {free_gb():.1f} GB")


if __name__ == "__main__":
    main()
