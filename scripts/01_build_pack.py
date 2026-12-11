#!/usr/bin/env python3
"""微縮地景模型（diorama）資料包產生器。

輸入「中心經緯度＋邊長（m）＋名稱」，輸出網頁讀的資料包 data/packs/<name>/：
  meta.json        範圍、解析度、高程統計、檢查點、來源與日期
  height.f32       高程（Float32 little-endian，列由北到南、行由西到東，含外圈 pad 格）
  buildings.json   建物：footprint（以中心為原點的公尺座標，x＝東、y＝北）、h、樓層、底部 DTM 高程
  trees.f32        樹點（Float32 交錯 x, y, 樹高 m）
  water.json       水面（OSM 湖泊／池塘多邊形，有才輸出）

座標：以中心為原點的橫麥卡托（+proj=tmerc，k=1，WGS84），1 單位＝1 m。
三份來源（DTM 是 TWD97 TM2、建物與樹冠是 EPSG:3857）全部經 GDAL 轉到這個座標，
不直接拿 3857 的數值當公尺（北緯 25° 時 3857 一單位約 0.906 m）。

用法：
  python3 scripts/01_build_pack.py --name xiangshan-xinyi --lon 121.571 --lat 25.030 --size 2400 \
      --check 台北101:121.5645,25.0340 --check 象山:121.5762,25.0272
或從點餐單讀：python3 scripts/01_build_pack.py --recipe recipe.json xiangshan-xinyi
其餘參數有預設值（指向 GIS 工作區的上游檔案），見 --help。
"""
import argparse
import datetime as dt
import json
import re
import subprocess
import sys
import tempfile
from collections import defaultdict
from pathlib import Path

import numpy as np
from shapely.geometry import Polygon, box, mapping, shape
from shapely.ops import unary_union
from shapely.prepared import prep
from shapely import STRtree

HERE = Path(__file__).resolve().parent
PROJ = HERE.parent
import os
# 來源資料的根目錄：預設是本專案往上三層（GIS 工作區），獨立 clone 時用環境變數 DIORAMA_GIS_ROOT 指定
GIS = Path(os.environ.get("DIORAMA_GIS_ROOT") or (PROJ.parent if (PROJ.parent / "taipei-gis-analytics").exists() else PROJ.parents[2]))  # .../GIS
ANALYTICS = GIS / "taipei-gis-analytics"

def _rel_gis(p):
    """meta.json 只記相對 GIS 根目錄的路徑（<GIS>/...），不寫本機絕對路徑。"""
    try:
        return "<GIS>/" + str(Path(p).resolve().relative_to(GIS.resolve()))
    except ValueError:
        return Path(p).name


DEFAULTS = {
    "dem": ANALYTICS / "data/raw/base_map/dtm_20m/不分幅_台灣20MDEM(2024).tif",
    "buildings": GIS / "mini-taiwan-pulse/public/urban/buildings_value_taiwan.pmtiles",
    "canopy": ANALYTICS / "data/processed/forestry/canopy_height_meta/canopy_height_taiwan_10m.tif",
    "water": ANALYTICS / "data/processed/water_resources/lakes_ponds_osm/lakes_ponds_osm.fgb",
    "osm": ANALYTICS / "data/raw/osm/taiwan-latest.osm.pbf",
    "gebco": ANALYTICS / "data/raw/base_map/gebco_2025/gebco_2025_taiwan_subset.tif",
    # 官方建物（P1 official 階段從臺中市建物圖原檔產生；規則在 web/build-rules.json official_buildings）
    "official_tc114": PROJ / "work/p1/official/tc114.gpkg",
}

# 地區性預設與地標表：正本在 web/landmarks.json（瀏覽器生成也讀同一份）。
# 中心落在 region bbox 內、而且命令列沒有另外指定時套用路名路幅表與該區地標（101 拆塔樓）。
_LM = json.loads((PROJ / "web/landmarks.json").read_text())
_LM_BY_ID = {l["id"]: l for l in _LM["landmarks"]}
REGIONAL = [
    {"name": r["name"], "bbox": r["bbox"], "road_name_widths": r["road_name_widths"],
     "tower_split": [f"{_LM_BY_ID[i]['name']}:{_LM_BY_ID[i]['at'][0]},{_LM_BY_ID[i]['at'][1]}:{_LM_BY_ID[i]['side']}:{_LM_BY_ID[i]['podium_h']}"
                     for i in r.get("landmarks", []) if _LM_BY_ID[i]["kind"] == "101"]}
    for r in _LM["regions"]
]


def stage(msg):
    """給後端讀的進度行（scripts/serve.py 逐行讀 stdout）。"""
    print(f"[stage] {msg}", flush=True)

# 道路寬度預設（m，含人行道的大概路幅；單行分向道 ×0.6，見 road_width）。
# 對照：信義路五段、基隆路一段在 OSM 是 secondary（實際路幅約 40 m，多為雙向單線→20 m 偏窄但讀得出主幹）；
# 松仁路是 tertiary（實際約 30–40 m）。目的是讀出街道紋理，不是精確路幅。
ROAD_WIDTHS = {
    "motorway": 30, "trunk": 26, "primary": 24, "secondary": 20, "tertiary": 14,
    "motorway_link": 9, "trunk_link": 9, "primary_link": 9, "secondary_link": 8, "tertiary_link": 7,
    "unclassified": 8, "residential": 6, "living_street": 5, "service": 4.5, "pedestrian": 6,
    "track": 3, "cycleway": 2.5, "footway": 2, "steps": 2, "path": 1.5, "bridleway": 2,
}

DEM_NODATA = -32767.0


def run(cmd):
    r = subprocess.run([str(c) for c in cmd], capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit(f"指令失敗：{' '.join(map(str, cmd))}\n{r.stderr}")
    return r.stdout


def local_srs(lon, lat):
    return f"+proj=tmerc +lat_0={lat} +lon_0={lon} +k=1 +x_0=0 +y_0=0 +ellps=WGS84 +units=m +no_defs"


def lonlat_bbox(lon, lat, half_m):
    """框的經緯度外包（多留 10%，給 ogr／gdal 的空間篩選用）。"""
    dlat = half_m * 1.1 / 110_574.0
    dlon = half_m * 1.1 / (111_320.0 * np.cos(np.radians(lat)))
    return lon - dlon, lat - dlat, lon + dlon, lat + dlat


def warp_raster(src, srs, half, pad_cells, res, resampling, nodata_in, tmp, tag):
    """把 src 轉到局部座標的規則網格，回傳 (array, extent)。網格是「格點」語意：
    第 0 列中心在 y = half + pad*res，第 0 行中心在 x = -(half + pad*res)。"""
    ext = half + pad_cells * res
    # GDAL -te 是像素外緣，格點中心要往外推半格
    te = [-ext - res / 2, -ext - res / 2, ext + res / 2, ext + res / 2]
    out = Path(tmp) / f"{tag}.bin"
    cmd = ["gdalwarp", "-q", "-overwrite", "-t_srs", srs, "-te", *te, "-tr", res, res,
           "-r", resampling, "-of", "ENVI", "-ot", "Float32", "-dstnodata", "nan"]
    if nodata_in is not None:
        cmd += ["-srcnodata", nodata_in]
    run(cmd + [src, out])
    n = int(round((te[2] - te[0]) / res))
    arr = np.fromfile(out, dtype="<f4").reshape(n, n)
    return arr, ext


def sample_bilinear(arr, ext, res, x, y):
    """以局部公尺座標在格點網格上做雙線性取樣（列由北到南）。"""
    col = (np.asarray(x) + ext) / res
    row = (ext - np.asarray(y)) / res
    c0 = np.clip(np.floor(col).astype(int), 0, arr.shape[1] - 2)
    r0 = np.clip(np.floor(row).astype(int), 0, arr.shape[0] - 2)
    fc, fr = col - c0, row - r0
    a = arr[r0, c0] * (1 - fc) + arr[r0, c0 + 1] * fc
    b = arr[r0 + 1, c0] * (1 - fc) + arr[r0 + 1, c0 + 1] * fc
    return a * (1 - fr) + b * fr


def rings_of(poly, nd=1):
    def ring(coords):
        pts = [[round(x, nd), round(y, nd)] for x, y in coords]
        return pts[:-1] if pts[0] == pts[-1] else pts
    return [ring(poly.exterior.coords)] + [ring(r.coords) for r in poly.interiors]


RULES = json.loads((PROJ / "web/build-rules.json").read_text())


def building_sources(blds):
    """模型裡建物的來源統計與說明文字（瀏覽器 build.js buildingSources 同一套）：
    by_src＝各 src 棟數；official＝用到的官方建物 {key: {label, license}}；rest＝GBA／OSM 棟數（不含頂樓加蓋）。"""
    by_src = {}
    for b in blds:
        k = b.get("src") or "?"
        by_src[k] = by_src.get(k, 0) + 1
    official, parts, rest = {}, [], 0
    rules = {k: v for k, v in RULES.get("official_buildings", {}).items() if not k.startswith("_")}
    for k, n in sorted(by_src.items()):
        key = k[:-4] if k.endswith("_est") else k
        if key in rules:
            official[key] = {"label": rules[key]["label"], "license": rules[key]["license"]}
        elif k != "roof_add":
            rest += n
    for key in official:
        r = rules[key]
        n_est = by_src.get(f"{key}_est", 0)
        parts.append(f"{r['region']}官方建物＝地上樓層 × {r['floor_m']} m" + (f"，樓層缺值的 {n_est} 棟依房屋型態給預設樓層" if n_est else ""))
    if not official:
        est = "建物高度（GBA 推估值與 OSM 標註混合）"
    else:
        est = "建物高度（" + "；".join(parts) + ("；其餘為 GBA 推估值與 OSM 標註混合" if rest else "") + "）"
    return {"by_src": dict(sorted(by_src.items())), "official": official, "rest": rest, "estimate": est}


def official_sets(w, s, e, n):
    """方框（經緯度）碰到哪些官方建物範圍：[(key, 規則, 檔案)]。碰到但檔案不在就報錯，不安靜退回 GBA。"""
    out = []
    for key, rule in RULES.get("official_buildings", {}).items():
        if key.startswith("_"):
            continue
        bw, bs, be, bn = rule["bbox"]
        if e < bw or w > be or n < bs or s > bn:
            continue
        path = Path(DEFAULTS[f"official_{key}"])
        if not path.exists():
            raise SystemExit(f"方框碰到{rule['region']}，需要官方建物檔 {path.name}（work/p1/official/；先跑 python3 scripts/p1/run.py --stage official）")
        out.append((key, rule, path))
    return out


def read_official(sets, w, s, e, n, srs, tmp):
    """讀框內（經緯度 w,s,e,n，相交即收、不裁切）的官方建物，轉到局部座標：[(props, geom)]，依檔案順序。"""
    res = []
    for key, _rule, path in sets:
        out = Path(tmp) / f"official_{key}.geojson"
        out.unlink(missing_ok=True)
        run(["ogr2ogr", "-f", "GeoJSON", out, path, "-spat", w, s, e, n, "-t_srs", srs])
        for f in json.loads(out.read_text())["features"]:
            g = shape(f["geometry"])
            if not g.is_valid:   # 投影到局部座標後偶爾出現的極小自我相交：修好，拆開時取最大塊
                g = g.buffer(0)
                g = max(getattr(g, "geoms", [g]), key=lambda q: q.area)
            res.append((f["properties"], g))
        out.unlink()
    return res


def replace_by_official(items, official, cover):
    """既有建物 items（[(…, geom)]，geom 在最後）被官方建物蓋住 ≥ cover 比例的面積就拿掉。回傳 (留下的, 拿掉幾棟)。"""
    if not official:
        return items, 0
    from shapely import STRtree
    tree = STRtree([g for _, g in official])
    keep, dropped = [], 0
    for it in items:
        g = it[-1]
        a = sum(g.intersection(official[i][1]).area for i in tree.query(g, predicate="intersects"))
        if a >= cover * g.area:
            dropped += 1
        else:
            keep.append(it)
    return keep, dropped


def drop_small_holes(g, stat):
    """拿掉建物的小破洞（規則在 web/build-rules.json，瀏覽器版同一套）：面積太小、或三角形／四邊形且不大的洞補成實心。"""
    if not g.interiors:
        return g
    r = RULES["building_holes"]
    keep = []
    for h in g.interiors:
        a, nv = Polygon(h).area, len(h.coords) - 1
        if a < r["min_area_m2"] or (nv <= r["few_vertices_max"] and a < r["few_vertices_area_m2"]):
            stat["holes_removed"] += 1
        else:
            keep.append(h)
    stat["holes_kept"] += len(keep)
    return Polygon(g.exterior, keep) if len(keep) != len(g.interiors) else g


def build_buildings(args, srs, half, dem, ext, res, tmp, osm_parts=()):
    """讀建物圖磚 → 合併被圖磚切開的同一棟 → 裁到方框內。"""
    w, s, e, n = lonlat_bbox(args.lon, args.lat, half)
    out = Path(tmp) / "bld.geojson"
    run(["ogr2ogr", "-f", "GeoJSON", out, args.buildings, "buildings",
         "-oo", "ZOOM_LEVEL=16", "-spat_srs", "EPSG:4326", "-spat", w, s, e, n, "-t_srs", srs])
    feats = json.loads(out.read_text())["features"]
    n_pieces = len(feats)
    # 圖磚切割：同一棟被切成多片，屬性完全相同。依屬性分組後 union，
    # 再以 ±0.35 m 的 buffer 閉合量化造成的細縫，最後拆回單一多邊形。
    groups = defaultdict(list)
    for f in feats:
        p = f["properties"]
        if not p.get("h") or p["h"] <= 0:
            continue
        key = (p.get("h"), p.get("f"), p.get("src"), p.get("v"))
        groups[key].append(shape(f["geometry"]))
    clip = box(-half, -half, half, half)
    out_list = []
    hole_stat = {"holes_removed": 0, "holes_kept": 0}
    # 先合併（不裁切），官方建物取代要用完整輪廓判斷，和 P1 預烤一致
    whole = []
    for (h, fl, src, _v), geoms in groups.items():
        merged = unary_union(geoms)
        if len(geoms) > 1:
            merged = merged.buffer(args.seam_m, join_style="mitre").buffer(-args.seam_m, join_style="mitre")
        for g in getattr(merged, "geoms", [merged]):
            if g.geom_type == "Polygon":
                whole.append((h, fl, src, None, g))
    sets = [] if args.no_official else official_sets(w, s, e, n)
    off_stat = None
    if sets:
        mw, ms, me, mn = lonlat_bbox(args.lon, args.lat, half + 300)   # 外擴：框邊的既有建物也要看得到旁邊的官方建物
        official = read_official(sets, mw, ms, me, mn, srs, tmp)
        whole, dropped = replace_by_official(whole, official, sets[0][1]["replace_cover"])
        whole += [(p["h"], p.get("f"), p["src"], p.get("oid"), g) for p, g in official if g.intersects(clip)]
        off_stat = {"official_in": sum(1 for _, g in official if g.intersects(clip)), "replaced": dropped,
                    "sets": [k for k, _, _ in sets]}
    for h, fl, src, oid, g0 in whole:
        merged = g0.intersection(clip)
        parts = getattr(merged, "geoms", [merged])
        for g in parts:
            if g.geom_type != "Polygon" or g.area < args.min_bld_area:
                continue
            g = g.simplify(args.simplify_m, preserve_topology=True)
            if g.is_empty or g.geom_type != "Polygon":
                continue
            g = drop_small_holes(g, hole_stat)
            xs, ys = np.array(g.exterior.coords).T
            base = float(np.nanmin(sample_bilinear(dem, ext, res, np.r_[xs, g.centroid.x], np.r_[ys, g.centroid.y])))
            out_list.append({
                "h": round(float(h), 1), "f": fl, "src": src, **({"oid": oid} if oid is not None else {}), "base": round(base, 2),
                "rings": rings_of(g), "_geom": g,
            })
    splits = apply_tower_splits(args, srs, out_list, dem, ext, res, osm_parts)
    out_list.sort(key=lambda b: -b["h"])
    build_buildings.hole_stat = hole_stat   # 給 meta.buildings 記錄（清掉幾個小洞）
    build_buildings.official = off_stat
    return out_list, n_pieces, splits


def apply_tower_splits(args, srs, blds, dem, ext, res, osm_parts=()):
    """修正「塔樓＋裙樓畫成同一個 footprint、整塊給塔頂高度」（例：台北 101 整個基地 h=508）。
    --tower-split 名稱:lon,lat:邊長m:裙樓高m，找含該點的 footprint 後：
      1. 若 OSM 有落在這個 footprint 內、帶 height 的 building:part（例：台北101購物中心 height=30），
         裙樓＝那些 part（用 OSM 高度），塔樓＝footprint 扣掉裙樓後含塔樓點的那塊。
      2. 否則退回手動近似：以該點為中心、邊長 side 的方形當塔樓，其餘當裙樓（podium_h）。
    兩種都會記進 meta.buildings.tower_splits，DECISIONS／SOURCE 要寫明。"""
    from pyproj import Transformer
    from shapely.geometry import Point
    tr = Transformer.from_crs("EPSG:4326", srs, always_xy=True)
    done = []
    for spec in args.tower_split:
        name, ll, side, podium_h = spec.split(":")
        lo, la = map(float, ll.split(","))
        side, podium_h = float(side), float(podium_h)
        x, y = tr.transform(lo, la)
        pt = Point(x, y)
        hit = [b for b in blds if b["_geom"].contains(pt)]
        if not hit:
            print(f"  [tower-split] {name}：找不到含此點的建物，略過")
            continue
        b = hit[0]
        g = b["_geom"]
        parts = [q for q in osm_parts if q["h"] and q["geom"].intersection(g).area > 0.6 * q["geom"].area
                 and not q["geom"].contains(pt)]
        if parts:
            method = "OSM building:part"
            podiums = [(q["geom"].intersection(g), q["h"], q.get("name")) for q in parts]
            rest = g.difference(unary_union([pg for pg, _, _ in podiums]).buffer(0.01))
            rest_parts = [r for r in getattr(rest, "geoms", [rest]) if r.geom_type == "Polygon"]
            tower = next((r for r in rest_parts if r.contains(pt)), max(rest_parts, key=lambda r: r.area))
            tower = tower.buffer(-0.3, join_style="mitre").buffer(0.3, join_style="mitre")  # 去掉扣完留下的細條
        else:
            method = "手動近似（方形）"
            tower = box(x - side / 2, y - side / 2, x + side / 2, y + side / 2).intersection(g)
            podiums = [(g.difference(tower.buffer(0.01)), podium_h, None)]
        blds.remove(b)
        blds.append(dict(b, rings=rings_of(tower), _geom=tower, split=f"{name} 塔樓（{method}）"))
        for pg, ph, pn in podiums:
            for q in getattr(pg, "geoms", [pg]):
                if q.geom_type == "Polygon" and q.area > args.min_bld_area:
                    blds.append(dict(b, h=ph, f=None, rings=rings_of(q), _geom=q, split=f"{name} 裙樓（{method}{'：' + pn if pn else ''}）"))
        done.append({"name": name, "lon": lo, "lat": la, "method": method, "orig_area_m2": round(g.area), "orig_h": b["h"],
                     "tower_area_m2": round(tower.area), "podium_h": [ph for _, ph, _ in podiums],
                     "podium_names": [pn for _, _, pn in podiums]})
        print(f"  [tower-split] {name}（{method}）：原 footprint {g.area:.0f} m² h={b['h']} → 塔樓 {tower.area:.0f} m²＋裙樓 h={[ph for _, ph, _ in podiums]}")
    return done


# ---------- OSM：道路、地面分區、building:part ----------
TRAIL_CLASSES = {"footway", "path", "steps", "cycleway", "track", "bridleway", "pedestrian"}
ROAD_SKIP = {"construction", "proposed", "platform", "elevator", "corridor", "ladder", "abandoned", "raceway", "bus_stop"}


def osm_tags(other):
    """OGR OSM driver 的 other_tags 是 hstore 字串："k"=>"v","k2"=>"v2"。"""
    import re
    return dict(re.findall(r'"([^"]+)"=>"([^"]*)"', other or ""))


def osm_cache(args, tmp):
    """從全臺 pbf 用 ogr2ogr（OSM driver）裁出框附近的 lines／multipolygons，快取到 data/cache/（不進 git）。"""
    cache = PROJ / "data/cache" / f"osm_{args.name}.gpkg"
    if cache.exists() and not args.osm_refresh:
        return cache
    cache.parent.mkdir(parents=True, exist_ok=True)
    w, s, e, n = lonlat_bbox(args.lon, args.lat, args.size / 2)
    run(["ogr2ogr", "-f", "GPKG", cache, args.osm, "lines", "multipolygons", "-spat", w, s, e, n, "-overwrite"])
    return cache


def osm_read(cache, layer, where, srs, tmp, tag):
    out = Path(tmp) / f"{tag}.geojson"
    run(["ogr2ogr", "-f", "GeoJSON", out, cache, layer, "-where", where, "-t_srs", srs])
    return json.loads(out.read_text())["features"]


def road_width(hw, tags, widths, name=None, name_widths=None):
    """寬度（m），優先順序：
      1. 路名覆寫表（--road-name-widths：路名＝表中路名，或只多「X段」；巷、弄不套用。估計的實際路幅，含人行道）
      2. 數字 width 標籤
      3. lanes×3.3＋2
      4. 等級預設
    單行道（oneway）且等級 ≥ tertiary 多半是分向道路的一側：覆寫表的路幅 ×0.5（兩側各畫一半），等級預設 ×0.6。"""
    oneway = tags.get("oneway") == "yes" and hw.replace("_link", "") in ("trunk", "primary", "secondary", "tertiary")
    if name and name_widths:
        for k, v in name_widths.items():
            if not k.startswith("_") and name.startswith(k) and re.fullmatch(r"([一二三四五六七八九十]+段)?", name[len(k):]):
                return (v * 0.5 if oneway else v), "name"
    try:
        wv = float(tags.get("width", "").replace("m", "").strip())
        if 1 <= wv <= 80:
            return wv, "width"
    except ValueError:
        pass
    if tags.get("lanes", "").isdigit():
        return int(tags["lanes"]) * 3.3 + 2, "lanes"
    base = widths.get(hw, widths.get(hw.replace("_link", "") + "_link", 4))
    if oneway:
        base *= 0.6
    return base, "class"


from shapely.geometry import Point


def build_osm(args, srs, half, tmp, over_water=None):
    if not args.osm or not Path(args.osm).exists():
        return [], [], [], {}, [], [], []
    cache = osm_cache(args, tmp)
    clip = box(-half, -half, half, half)
    widths = json.loads(args.road_widths)
    name_widths = json.loads(args.road_name_widths)
    roads, bridges, ground_nodes = [], [], []
    stats = {"by_class": {}, "skipped_tunnel": 0, "skipped_sidewalk": 0, "bridges_draped": 0, "width_from": {}}
    for f in osm_read(cache, "lines", "highway IS NOT NULL", srs, tmp, "roads"):
        hw = f["properties"]["highway"]
        tags = osm_tags(f["properties"].get("other_tags"))
        if hw in ROAD_SKIP or tags.get("indoor") == "yes" or tags.get("area") == "yes":
            continue
        if tags.get("tunnel") in ("yes", "building_passage", "culvert") or tags.get("location") == "underground":
            stats["skipped_tunnel"] += 1
            continue
        if hw not in widths and hw.replace("_link", "") not in widths:
            continue
        # 貼著車道的人行道、斑馬線：已包含在路幅裡，再畫會讓路看起來重複變寬
        if hw == "footway" and tags.get("footway") in ("sidewalk", "crossing"):
            stats["skipped_sidewalk"] += 1
            continue
        g = shape(f["geometry"]).intersection(clip)
        if g.is_empty:
            continue
        name = f["properties"].get("name")
        w, src = road_width(hw, tags, widths, name, name_widths)
        bridge = tags.get("bridge") not in (None, "no")
        if bridge and is_elevated(hw, tags, name, shape(f["geometry"]).length):
            for ln in getattr(g, "geoms", [g]):
                if ln.geom_type == "LineString" and ln.length >= 2:
                    bridges.append({"c": hw, "w": round(w, 1), "name": name, "layer": tags.get("layer"),
                                    "height_tag": tags.get("height"), "_geom": ln})
            continue
        if bridge and over_water and tags.get("bridge") != "boardwalk" and over_water(shape(f["geometry"])) >= 0.3:
            # 跨河、跨海的橋：貼地會畫在河床上，改成離水面一點的平橋（不做坡道，網頁端把橋面拉平）
            for ln in getattr(g, "geoms", [g]):
                if ln.geom_type == "LineString" and ln.length >= 2:
                    bridges.append({"c": hw, "w": round(w, 1), "name": name, "layer": tags.get("layer"),
                                    "height_tag": None, "_geom": ln, "over_water": True})
            stats["bridges_over_water"] = stats.get("bridges_over_water", 0) + 1
            continue
        stats["bridges_draped"] += bridge
        for ln in getattr(g, "geoms", [g]):
            if ln.geom_type == "LineString":
                ground_nodes.extend(ln.coords)
        for ln in getattr(g, "geoms", [g]):
            if ln.geom_type != "LineString" or ln.length < 1:
                continue
            ln = ln.simplify(0.5)
            roads.append({"c": hw, "w": round(w, 1), "b": int(bridge), "name": f["properties"].get("name"),
                          "pts": [[round(x, 1), round(y, 1)] for x, y in ln.coords], "_geom": ln})
            stats["by_class"][hw] = stats["by_class"].get(hw, 0) + 1
            stats["width_from"][src] = stats["width_from"].get(src, 0) + 1

    # 地面分區（非建物的多邊形）
    green = {"park", "garden", "grass", "meadow", "recreation_ground", "village_green", "common", "playground",
             "pitch", "farmland", "forest", "wood", "scrub", "cemetery", "golf_course", "dog_park", "nature_reserve"}
    paved = {"parking", "parking_space", "motorcycle_parking", "bicycle_parking", "marketplace", "square",
             "pedestrian", "fuel", "track"}
    land, parts, temples = [], [], []
    for f in osm_read(cache, "multipolygons", "1=1", srs, tmp, "polys"):
        pr = f["properties"]
        tags = osm_tags(pr.get("other_tags"))
        if not f["geometry"]:
            continue
        if "building:part" in tags:
            h = tags.get("height", "").replace("m", "").strip()
            try:
                h = float(h)
            except ValueError:
                h = None
            parts.append({"h": h, "name": pr.get("name"), "geom": shape(f["geometry"]).buffer(0)})
            continue
        if pr.get("building") and (pr.get("building") == "temple" or tags.get("religion") in TEMPLE_RELIGIONS):
            g = shape(f["geometry"]).buffer(0)
            if g.intersects(clip):
                temples.append({"name": pr.get("name"), "religion": tags.get("religion"), "geom": g})
        if pr.get("building"):
            continue
        kinds = [pr.get("leisure"), pr.get("landuse"), pr.get("natural"), pr.get("amenity"), tags.get("highway"), tags.get("place")]
        c = "green" if any(k in green for k in kinds if k) else "paved" if any(k in paved for k in kinds if k) else None
        if not c:
            continue
        g = shape(f["geometry"]).buffer(0).intersection(clip)
        for q in getattr(g, "geoms", [g]):
            if q.geom_type == "Polygon" and q.area >= 20:
                q = q.simplify(0.5, preserve_topology=True)
                land.append({"c": c, "k": next(k for k in kinds if k), "rings": rings_of(q), "_geom": q})
    stats["landuse"] = {c: sum(1 for l in land if l["c"] == c) for c in ("green", "paved")}
    stats["building_parts"] = len(parts)
    stats["temples_osm"] = len(temples)
    return roads, land, parts, stats, bridges, ground_nodes, temples


TEMPLE_RELIGIONS = {"taoist", "buddhist", "chinese_folk"}


def is_elevated(hw, tags, name, length):
    """哪些 bridge 要做成立體高架：
      - 車道等級（trunk／primary／secondary…與 link）的 bridge＝高架道路（本塊：信義快速道路）
      - 名稱含「空橋／天橋／陸橋／彩虹橋」或長度 ≥ 30 m 的步道橋（本塊：信義區人行空橋系統）
    其餘（水溝上的短橋、山上木棧道 boardwalk）照舊貼地畫。"""
    if tags.get("bridge") == "boardwalk":
        return False
    if hw.replace("_link", "") in ("motorway", "trunk", "primary", "secondary", "tertiary"):
        return True
    if hw in ("footway", "path", "cycleway", "pedestrian", "steps"):
        return bool(name and any(k in name for k in ("空橋", "天橋", "陸橋", "彩虹橋"))) or length >= 30
    return False


def build_elevated(args, bridges, ground_nodes, buildings):
    """高架：沿線每 4 m 取一點，給「離地高度」剖面，並拿掉在建物 footprint 內的段（空橋接進商場的部分）。
    高度：OSM height 標籤（少見）優先；否則 layer（缺值當 1）× 每層高度（車道 --elev-road-m、步道 --elev-foot-m）。
    端點如果接到地面道路（1.5 m 內有地面道路節點），就在端點做坡道降到地面（車道 80 m、步道 15 m）；
    接到另一段高架或建物的端點維持高度。全部是推估，寫進 DECISIONS。"""
    from shapely import points
    from shapely.geometry import LineString
    gtree = STRtree(points(np.array(ground_nodes))) if ground_nodes else None
    ends = [Point(c) for b in bridges for c in (b["_geom"].coords[0], b["_geom"].coords[-1])]
    btree = STRtree([b["_geom"] for b in buildings])
    out = []
    for b in bridges:
        ln = b["_geom"]
        foot = b["c"] in TRAIL_CLASSES
        try:
            H = float((b["height_tag"] or "").replace("m", ""))
            src = "height"
        except ValueError:
            lay = int(b["layer"]) if (b["layer"] or "").lstrip("-").isdigit() else 1
            H = max(1, lay) * (args.elev_foot_m if foot else args.elev_road_m)
            src = "layer"
        ramp = 15.0 if foot else 80.0
        if b.get("over_water"):
            H, src, ramp = (2.5 if foot else 4.0), "over_water", 0.0

        def grounded(pt):
            p = Point(pt)
            if gtree is not None and len(gtree.query(p.buffer(1.5))):
                # 若同一點也接到其他高架段，就當作高架的延續
                others = sum(1 for e in ends if e.distance(p) < 1.5)
                return others <= 1
            return False

        g0, g1 = (False, False) if b.get("over_water") else (grounded(ln.coords[0]), grounded(ln.coords[-1]))
        L = ln.length
        n = max(2, int(L / 4) + 1)
        ss = np.linspace(0, L, n)
        pts = [ln.interpolate(t) for t in ss]
        hs = []
        for t in ss:
            k = 1.0
            if g0:
                k = min(k, t / min(ramp, L / 2))
            if g1:
                k = min(k, (L - t) / min(ramp, L / 2))
            hs.append(H * max(0.0, min(1.0, k)))
        # 拿掉在建物內的段
        mids = points([((pts[i].x + pts[i + 1].x) / 2) for i in range(n - 1)], [((pts[i].y + pts[i + 1].y) / 2) for i in range(n - 1)])
        inside = np.zeros(n - 1, bool)
        q = btree.query(mids, predicate="within")
        inside[q[0]] = True
        run_pts = []
        for i in range(n - 1):
            if inside[i]:
                if len(run_pts) >= 2:
                    out.append(dict(c=b["c"], w=b["w"], name=b["name"], H=H, src=src, foot=int(foot), pts=run_pts))
                run_pts = []
                continue
            if not run_pts:
                run_pts.append([round(pts[i].x, 1), round(pts[i].y, 1), round(hs[i], 2)])
            run_pts.append([round(pts[i + 1].x, 1), round(pts[i + 1].y, 1), round(hs[i + 1], 2)])
        if len(run_pts) >= 2:
            out.append(dict(c=b["c"], w=b["w"], name=b["name"], H=H, src=src, foot=int(foot), pts=run_pts))
    return out


def mark_landmarks(blds, temples):
    """標記特殊造型：
      - 台北 101 塔樓（tower-split 產生、h≥500）→ lm="101"，附最小外接矩形（中心、邊長、角度）給網頁做竹節造型
      - 廟宇：OSM building=temple 或 religion∈{taoist,buddhist,chinese_folk}，與建物 footprint 重疊 ≥50% → t=名稱，附外接矩形做燕尾屋脊
    """
    import math
    def rect(g):
        r = g.minimum_rotated_rectangle
        c = list(r.exterior.coords)[:4]
        e0 = (c[1][0] - c[0][0], c[1][1] - c[0][1]); e1 = (c[2][0] - c[1][0], c[2][1] - c[1][1])
        l0, l1 = math.hypot(*e0), math.hypot(*e1)
        ang = math.atan2(e0[1], e0[0]) if l0 >= l1 else math.atan2(e1[1], e1[0])
        return {"cx": round(r.centroid.x, 1), "cy": round(r.centroid.y, 1), "L": round(max(l0, l1), 1),
                "W": round(min(l0, l1), 1), "ang": round(ang, 4)}
    n101 = 0
    for b in blds:
        if b["h"] >= 500 and "塔樓" in (b.get("split") or ""):
            b["lm"] = "101"; b["rect"] = rect(b["_geom"]); n101 += 1
    if temples:
        tt = STRtree([t["geom"] for t in temples])
        for b in blds:
            if b.get("lm"):
                continue
            g = b["_geom"]
            for i in tt.query(g):
                t = temples[i]
                if g.intersection(t["geom"]).area >= 0.5 * min(g.area, t["geom"].area):
                    b["t"] = t["name"] or "廟"; b["rect"] = rect(g)
                    break
    return {"101": n101, "temples": sum(1 for b in blds if b.get("t"))}


def mulberry32(seed):
    """與瀏覽器版（web/gen/build.js）相同的小亂數產生器：回傳 0–1 的 float。"""
    st = [seed & 0xFFFFFFFF]
    def nxt():
        st[0] = (st[0] + 0x6D2B79F5) & 0xFFFFFFFF
        t = st[0]
        t = ((t ^ (t >> 15)) * (t | 1)) & 0xFFFFFFFF
        t ^= (t + (((t ^ (t >> 7)) * (t | 61)) & 0xFFFFFFFF)) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296
    return nxt


def fnv1a(s):
    h = 0x811C9DC5
    for b in s.encode():
        h = ((h ^ b) * 0x01000193) & 0xFFFFFFFF
    return h


def roof_rng(seed, g, h, oid=None):
    """每棟一個獨立亂數序列（種子＝全域種子＋重心取整到 1 m＋高度），與建物先後無關；Python 與瀏覽器版結果相同。"""
    if oid is not None:   # 官方建物：用原始建物編號（圖磚量化、簡化不會讓重心取整跨格，兩邊一定相同）
        return mulberry32(fnv1a(f"{seed}:o{oid}"))
    c = g.centroid
    r = lambda v: int(np.floor(v + 0.5))
    return mulberry32(fnv1a(f"{seed}:{r(c.x)}:{r(c.y)}:{r(h * 10)}"))


def build_roofs(args, blds, rng=None):
    """頂樓水塔與頂樓加蓋（示意；每棟用自己的亂數序列，同一地點每次相同）：
      對象：低層公寓（h ≤ roof_max_h、樓層 ≤ 7 或缺值）、footprint 60–800 m²、不是地標／廟／拆分出來的量體。
      - 加蓋：機率 roof_add_p；原 footprint 以重心縮 0.55–0.7 倍、往隨機方向偏移，與 footprint 取交集後
        再以自身重心縮到每邊約內縮 0.6 m（面積 ≥ 15 m² 才留）；高 3 m。以「疊在父建物屋頂上」的建物條目輸出（on＝父建物索引）。
      - 水塔：機率 tank_p；直徑 1.5–2.0 m、高 1.6–2.2 m（含 0.5 m 支架），放在屋頂（或加蓋屋頂）內、離邊 ≥ 1.2 m 的隨機點（最多試 12 次）。"""
    from shapely import affinity
    from shapely.geometry import Point
    adds, tanks = [], []
    n0 = len(blds)
    for i in range(n0):
        b = blds[i]
        g = b["_geom"]
        if b.get("lm") or b.get("t") or b.get("split") or b["h"] > args.roof_max_h or (b.get("f") or 0) > 7:
            continue
        if not (60 <= g.area <= 800):
            continue
        R = roof_rng(args.seed, g, b["h"], b.get("oid"))
        host, host_g = i, g
        if R() < args.roof_add_p:
            k = 0.55 + 0.15 * R()
            ang = 2 * np.pi * R()
            a = affinity.scale(g, k, k, origin=g.centroid)
            d = np.sqrt(g.area) * (1 - k) * 0.45
            a = affinity.translate(a, d * np.cos(ang), d * np.sin(ang)).intersection(g)
            if a.geom_type == "Polygon" and a.area > 0:
                s_ = max(0.5, 1 - 1.2 / np.sqrt(a.area))
                a = affinity.scale(a, s_, s_, origin=a.centroid)
            if a.geom_type == "Polygon" and a.area >= 15:
                a = a.simplify(0.3)
                blds.append({"h": 3.0, "f": 1, "src": "roof_add", "base": b["base"], "rings": rings_of(a), "_geom": a, "on": i})
                adds.append(len(blds) - 1)
                host, host_g = len(blds) - 1, a
        if R() < args.tank_p:
            minx, miny, maxx, maxy = host_g.bounds
            minx, miny, maxx, maxy = minx + 1.2, miny + 1.2, maxx - 1.2, maxy - 1.2
            if minx >= maxx or miny >= maxy:
                continue
            edge = host_g.exterior
            for _ in range(12):
                x, y = minx + (maxx - minx) * R(), miny + (maxy - miny) * R()
                p = Point(x, y)
                if host_g.contains(p) and edge.distance(p) >= 1.2:
                    tanks.append([round(x, 2), round(y, 2), round(0.75 + 0.25 * R(), 2), round(1.6 + 0.6 * R(), 2),
                                  host, int(R() < 0.3)])  # 最後一欄：1＝方形水塔
                    break
    return adds, tanks


def build_trees(args, srs, half, buildings, roads, land, tmp, rng):
    """樹冠高 10 m（3857）→ 局部 10 m 格網 → 每格依機率撒一點。排除：
      - 建物 footprint 內
      - 道路帶內（service 以上的車道，半寬＋1 m）與鋪面（停車場、廣場）
      - 城區雜點：不在綠地、且離建物 20 m 內的點，樹冠高要 ≥ tree_min_h_urban 才留（樹冠高模型在建物邊緣常有誤判）"""
    from shapely import points
    res = args.canopy_res
    arr, ext = warp_raster(args.canopy, srs, half, 0, res, "near", 0, tmp, "canopy")
    rows, cols = np.where(np.isfinite(arr) & (arr >= args.tree_min_h))
    x = -ext + cols * res + rng.uniform(-res / 2, res / 2, cols.size)
    y = ext - rows * res + rng.uniform(-res / 2, res / 2, rows.size)
    h = arr[rows, cols]
    keep = (np.abs(x) < half - 2) & (np.abs(y) < half - 2) & (rng.random(x.size) < args.tree_keep)
    x, y, h = x[keep], y[keep], h[keep]
    pts = points(x, y)
    n0 = x.size

    def hit_any(geoms, predicate="intersects"):
        m = np.zeros(x.size, bool)
        if geoms:
            pairs = STRtree(geoms).query(pts, predicate=predicate)
            m[pairs[0]] = True
        return m

    in_bld = hit_any([b["_geom"] for b in buildings])
    car = [r["_geom"].buffer(r["w"] / 2 + 1, cap_style="flat") for r in roads if r["c"] not in TRAIL_CLASSES]
    on_road = hit_any(car)
    on_paved = hit_any([l["_geom"] for l in land if l["c"] == "paved"])
    in_green = hit_any([l["_geom"] for l in land if l["c"] == "green"])
    near_bld = hit_any([b["_geom"].buffer(20) for b in buildings])
    urban_low = near_bld & ~in_green & (h < args.tree_min_h_urban)
    drop = in_bld | on_road | on_paved | urban_low
    stats = {"candidates": int(n0), "dropped_in_buildings": int(in_bld.sum()), "dropped_on_roads": int((on_road & ~in_bld).sum()),
             "dropped_on_paved": int((on_paved & ~in_bld & ~on_road).sum()),
             "dropped_urban_low": int((urban_low & ~in_bld & ~on_road & ~on_paved).sum()),
             "canopy_cells": int(np.isfinite(arr).sum()), "cells_ge_min_h": int((np.isfinite(arr) & (arr >= args.tree_min_h)).sum())}
    return np.c_[x[~drop], y[~drop], h[~drop]].astype("<f4"), stats


def build_sea(args, srs, half, dem, ext, res, tmp):
    """海（含感潮河段）：DTM 在海域是 ≤0 的平面或 nodata。取「nodata 或 DTM ≤ sea_level_m、且連到方框邊或 nodata」的區域，
    深度用 GEBCO（約 450 m 格，近岸可能是正值）夾到海平面以下，再依離岸距離做斜坡（1.5 m＋每公尺 0.04 m），取兩者較淺者。
    深度是推估；會直接改寫 dem（海域格變成負值），回傳統計，沒有海就回傳 None。"""
    from scipy import ndimage
    nan = np.isnan(dem)
    low = nan | (dem <= args.sea_level_m)
    lab, _ = ndimage.label(low)
    keep = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1], lab[nan]]))) - {0}
    sea = np.isin(lab, list(keep))
    p = args.pad
    if sea[p:-p, p:-p].sum() < 50:
        return None
    g = None
    if args.gebco and Path(args.gebco).exists():
        g, _ = warp_raster(args.gebco, srs, half, args.pad, res, "bilinear", None, tmp, "gebco")
    if g is None:
        g = np.full(dem.shape, -5.0, "f4")
    g = np.where(np.isnan(g), -5.0, g)
    dist = ndimage.distance_transform_edt(sea) * res
    depth = np.minimum(np.maximum(-g, 1.5), 1.5 + dist * 0.04)
    dem[sea] = -depth[sea]
    inner = sea[p:-p, p:-p]
    stats = {"level_m": 0.0, "cells": int(inner.sum()), "area_km2": round(float(inner.sum()) * res * res / 1e6, 3),
             "max_depth_m": round(float(depth[sea].max()), 1),
             "method": f"DTM nodata 或 ≤{args.sea_level_m} m 且連到框邊的區域＝海（含感潮河段）；深度＝GEBCO 夾到 ≤−1.5 m，並受離岸斜坡（1.5 m＋0.04×距離）限制（推估）"}
    stats["_mask"] = sea
    return stats


def build_water(args, srs, half, tmp, dem_raw, ext, res, sea):
    """海以外的水面：OSM（natural=water、landuse=reservoir／basin、waterway=riverbank）＋湖泊池塘檔，合併後切到方框。
    每塊估水位（框內 DTM 中位數；太小的池用邊界取樣）與池底（平底，深度＝clip(0.03×√面積, 1.5, 25) m，推估）。
    大半落在海裡的（感潮河段的河面）略過，交給海。"""
    from matplotlib.path import Path as MPath
    clip = box(-half, -half, half, half)
    srcs = []
    if args.osm and Path(args.osm).exists():
        cache = osm_cache(args, tmp)
        where = ("natural='water' OR landuse IN ('reservoir','basin') OR other_tags LIKE '%\"waterway\"=>\"riverbank\"%'")
        for f in osm_read(cache, "multipolygons", where, srs, tmp, "water_osm"):
            if f["geometry"] and not f["properties"].get("building"):
                tg = osm_tags(f["properties"].get("other_tags"))
                srcs.append((shape(f["geometry"]).buffer(0), f["properties"].get("name"), tg.get("water") or f["properties"].get("natural") or f["properties"].get("landuse")))
    if args.water and Path(args.water).exists():
        w, s_, e, n = lonlat_bbox(args.lon, args.lat, half)
        out = Path(tmp) / "water.geojson"
        try:
            run(["ogr2ogr", "-f", "GeoJSON", "-skipfailures", out, args.water, "-spat", w, s_, e, n, "-t_srs", srs])
            lake_feats = json.loads(out.read_text())["features"] if out.exists() else []
        except SystemExit:   # 框內沒有湖泊時 ogr2ogr 偶爾會報「Reprojection failed」
            lake_feats = []
        for f in lake_feats:
            pr = f["properties"]
            srcs.append((shape(f["geometry"]).buffer(0), pr.get("name"), pr.get("water") or pr.get("natural")))
    srcs = [(g.intersection(clip), nm, k) for g, nm, k in srcs if g.intersects(clip)]
    if not srcs:
        return []
    merged = unary_union([g for g, _, _ in srcs])
    n = dem_raw.shape[0]
    xs = -ext + np.arange(n) * res
    ys = ext - np.arange(n) * res
    X, Y = np.meshgrid(xs, ys)
    pts = np.column_stack([X.ravel(), Y.ravel()])
    seam = sea["_mask"] if sea else None
    out = []
    for p in getattr(merged, "geoms", [merged]):
        if p.geom_type != "Polygon" or p.area < args.min_water_area:
            continue
        p = p.simplify(0.5, preserve_topology=True)
        x0, y0, x1, y1 = p.bounds
        sel = (pts[:, 0] >= x0) & (pts[:, 0] <= x1) & (pts[:, 1] >= y0) & (pts[:, 1] <= y1)
        idx = np.nonzero(sel)[0]
        inside = idx[MPath(np.array(p.exterior.coords)).contains_points(pts[idx])] if len(idx) else idx
        if seam is not None and len(inside) and seam.ravel()[inside].mean() > 0.5:
            continue
        vals = dem_raw.ravel()[inside]
        vals = vals[~np.isnan(vals)]
        if len(vals) >= 4:
            level = float(np.median(vals))
            how = "框內 DTM 中位數"
        else:
            ring = np.array(p.exterior.coords)
            rv = sample_bilinear(np.nan_to_num(dem_raw, nan=0.0), ext, res, ring[:, 0], ring[:, 1])
            level = float(np.median(rv)) - 0.3
            how = "邊界 DTM 中位數 −0.3 m"
        src = max(((g.intersection(p).area, nm, k) for g, nm, k in srcs if g.intersects(p)), key=lambda t: t[0], default=(0, None, None))
        river = src[2] in ("river", "riverbank", "canal", "stream", "tidal")
        # 河面比湖淺：河 clip(0.004×√面積, 1.5, 8) m；湖、水庫、池 clip(0.03×√面積, 1.5, 25) m
        depth = float(np.clip((0.004 if river else 0.03) * np.sqrt(p.area), 1.5, 8 if river else 25))
        if seam is not None and len(inside) and seam.ravel()[inside].any() and level < 3:
            level, how = 0.0, "接海的感潮水面＝海平面 0 m"
        out.append({"name": src[1], "kind": src[2], "area": round(p.area), "level": round(level, 2),
                    "bottom": round(level - depth, 2), "est": f"水位＝{how}；池底平底、深 {depth:.1f} m（推估）",
                    "rings": rings_of(p), "_geom": p})
    return out


def make_over_water(water, sea, ext, res):
    """回傳 f(line)→跨水比例（海格或水面多邊形）。"""
    polys = unary_union([w["_geom"] for w in water]) if water else None
    pp = prep(polys) if polys is not None and not polys.is_empty else None
    seam = sea["_mask"] if sea else None

    def frac(line):
        L = line.length
        if L < 1 or (pp is None and seam is None):
            return 0.0
        k = max(2, int(L / 5) + 1)
        hit = 0
        for t in np.linspace(0, L, k):
            q = line.interpolate(t)
            if pp is not None and pp.contains(q):
                hit += 1
                continue
            if seam is not None:
                c = int(round((q.x + ext) / res)); r = int(round((ext - q.y) / res))
                if 0 <= r < seam.shape[0] and 0 <= c < seam.shape[1] and seam[r, c]:
                    hit += 1
        return hit / k
    return frac


def osm_date(pbf):
    """pbf 的資料時間（osmosis_replication_timestamp），讀不到就用檔案修改日。"""
    if not pbf or not Path(pbf).exists():
        return None
    try:
        info = run(["ogrinfo", "-so", "-ro", pbf, "points"])
        import re
        m = re.search(r"osmosis_replication_timestamp=(\S+)", info)
        if m:
            return m.group(1)
    except SystemExit:
        pass
    return dt.date.fromtimestamp(Path(pbf).stat().st_mtime).isoformat() + "（檔案修改日）"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--name", required=True)
    ap.add_argument("--title", default="", help="畫面銘牌用的名稱，例如「象山・信義」")
    ap.add_argument("--lon", type=float, required=True)
    ap.add_argument("--lat", type=float, required=True)
    ap.add_argument("--size", type=float, default=2400, help="方框邊長（m）")
    ap.add_argument("--check", action="append", default=[], help="檢查點 名稱:lon,lat（寫進 meta 讓網頁驗證方向）")
    ap.add_argument("--dem", default=DEFAULTS["dem"])
    ap.add_argument("--dem-res", type=float, default=20)
    ap.add_argument("--pad", type=int, default=3, help="高程外圈多留幾格（給 bicubic 上採樣）")
    ap.add_argument("--buildings", default=DEFAULTS["buildings"])
    ap.add_argument("--tower-split", action="append", default=[],
                    help="名稱:lon,lat:塔樓邊長m:裙樓高m（手動拆塔樓與裙樓，見 apply_tower_splits）")
    ap.add_argument("--seam-m", type=float, default=0.35, help="閉合圖磚切縫的 buffer 寬度")
    ap.add_argument("--no-official", action="store_true", help="不用官方建物（臺中市建物圖），只用 GBA＋OSM（v1 對照用）")
    ap.add_argument("--simplify-m", type=float, default=0.3)
    ap.add_argument("--min-bld-area", type=float, default=4.0)
    ap.add_argument("--canopy", default=DEFAULTS["canopy"])
    ap.add_argument("--canopy-res", type=float, default=10)
    ap.add_argument("--tree-min-h", type=float, default=3.0)
    ap.add_argument("--tree-keep", type=float, default=0.7, help="每個樹冠格撒點的機率")
    ap.add_argument("--tree-min-h-urban", type=float, default=6.0, help="城區（非綠地、離建物 20 m 內）的樹冠高門檻")
    ap.add_argument("--osm", default=DEFAULTS["osm"], help="OSM pbf（道路、地面分區、building:part）；空字串＝不用")
    ap.add_argument("--osm-refresh", action="store_true", help="重新從 pbf 裁切（否則用 data/cache 的快取）")
    ap.add_argument("--road-widths", default=json.dumps(ROAD_WIDTHS), help="各 highway 等級預設寬度（m，JSON）")
    ap.add_argument("--road-name-widths", default="{}", help="路名→路幅（m）覆寫表（JSON，路名開頭相符；估計值）")
    ap.add_argument("--elev-road-m", type=float, default=9.0, help="高架車道每個 layer 的高度（推估）")
    ap.add_argument("--elev-foot-m", type=float, default=6.5, help="人行空橋每個 layer 的高度（推估）")
    ap.add_argument("--roof-max-h", type=float, default=22.0, help="水塔／加蓋只放在這個高度以下的建物")
    ap.add_argument("--roof-add-p", type=float, default=0.22, help="頂樓加蓋機率")
    ap.add_argument("--tank-p", type=float, default=0.45, help="頂樓水塔機率")
    ap.add_argument("--water", default=DEFAULTS["water"])
    ap.add_argument("--gebco", default=DEFAULTS["gebco"], help="海底地形（DTM 海域是 ≤0 的平面或 nodata，用 GEBCO 補深度）")
    ap.add_argument("--sea-level-m", type=float, default=0.3, help="DTM ≤ 這個值、且連到方框邊或 nodata 的區域當海（含感潮河段）")
    ap.add_argument("--min-water-area", type=float, default=40.0)
    ap.add_argument("--seed", type=int, default=20261211)
    ap.add_argument("--out", default=PROJ / "data/packs")
    argv = sys.argv[1:]
    if argv[:1] == ["--recipe"]:
        # python3 scripts/01_build_pack.py --recipe recipe.json <pack 名稱>：參數從 recipe.json 的 packs.<名稱>.args 讀
        recipe = json.loads(Path(argv[1]).read_text())
        argv = ["--name", argv[2]] + recipe["packs"][argv[2]]["args"] + argv[3:]
    args = ap.parse_args(argv)
    region = next((r for r in REGIONAL if r["bbox"][0] <= args.lon <= r["bbox"][2] and r["bbox"][1] <= args.lat <= r["bbox"][3]), None)
    if region:
        if args.road_name_widths == "{}":
            args.road_name_widths = json.dumps(region["road_name_widths"], ensure_ascii=False)
        if not args.tower_split:
            args.tower_split = list(region["tower_split"])
    t_start = dt.datetime.now()

    half = args.size / 2
    srs = local_srs(args.lon, args.lat)
    out = Path(args.out) / args.name
    out.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(args.seed)

    with tempfile.TemporaryDirectory() as tmp:
        # 1) 高程
        res = args.dem_res
        stage("高程")
        dem, ext = warp_raster(args.dem, srs, half, args.pad, res, "cubic", DEM_NODATA, tmp, "dem")
        n_nodata = int(np.isnan(dem).sum())
        dem_raw = dem.copy()
        sea = build_sea(args, srs, half, dem, ext, res, tmp)
        if sea:
            n_nodata = int(np.isnan(dem).sum())
        if n_nodata:
            # 海岸或資料外：不可當 0。這裡用最近的有效值往外補，並在 meta 記數量，網頁另行標示。
            from scipy.ndimage import distance_transform_edt
            idx = distance_transform_edt(np.isnan(dem), return_distances=False, return_indices=True)
            dem = dem[tuple(idx)]
        dem.astype("<f4").tofile(out / "height.f32")
        inner = dem[args.pad:-args.pad, args.pad:-args.pad]
        r, c = np.unravel_index(np.argmax(inner), inner.shape)
        peak = {"x": round(float(-half + c * res), 1), "y": round(float(half - r * res), 1), "z": round(float(inner.max()), 2)}
        r, c = np.unravel_index(np.argmin(inner), inner.shape)
        low = {"x": round(float(-half + c * res), 1), "y": round(float(half - r * res), 1), "z": round(float(inner.min()), 2)}

        # 檢查點（方向驗證：網頁載入時用同一套取樣比對）
        checks = []
        if args.check:
            pts_ll = []
            for ck in args.check:
                nm, ll = ck.split(":")
                lo, la = map(float, ll.split(","))
                pts_ll.append((nm, lo, la))
            txt = "\n".join(f"{lo} {la}" for _, lo, la in pts_ll)
            r_ = subprocess.run(["gdaltransform", "-s_srs", "EPSG:4326", "-t_srs", srs, "-output_xy"],
                                input=txt, capture_output=True, text=True, check=True)
            for (nm, lo, la), line in zip(pts_ll, r_.stdout.strip().splitlines()):
                x, y = map(float, line.split()[:2])
                z_dtm = float(run(["gdallocationinfo", "-valonly", "-wgs84", args.dem, lo, la]).strip())
                checks.append({"name": nm, "lon": lo, "lat": la, "x": round(x, 1), "y": round(y, 1),
                               "z_dtm_point": round(z_dtm, 2),
                               "z_grid": round(float(sample_bilinear(dem, ext, res, x, y)), 2),
                               "inside": bool(abs(x) < half and abs(y) < half)})

        # 2) 水（海以外的河、湖、池；要先有，判斷哪些橋跨水）
        stage("水體")
        water = build_water(args, srs, half, tmp, dem_raw, ext, res, sea)
        # 3) OSM（道路、地面分區、building:part）
        stage("道路與分區（OSM）")
        over_water = make_over_water(water, sea, ext, res)
        roads, land, parts, osm_stats, bridges, ground_nodes, temples = build_osm(args, srs, half, tmp, over_water)
        stage("建物")
        blds, n_pieces, splits = build_buildings(args, srs, half, dem, ext, res, tmp, parts)
        lm_stats = mark_landmarks(blds, temples)
        elevated = build_elevated(args, bridges, ground_nodes, blds)
        roof_adds, tanks = build_roofs(args, blds)
        stage("樹")
        trees, tree_stats = build_trees(args, srs, half, blds, roads, land, tmp, rng)
        trees.tofile(out / "trees.f32")
        stage("寫出")

    bld_json = [{k: v for k, v in b.items() if k != "_geom"} for b in blds]
    (out / "buildings.json").write_text(json.dumps(bld_json, ensure_ascii=False, separators=(",", ":")))
    (out / "features.json").write_text(json.dumps({
        "elevated": elevated, "tanks": tanks,
        "_doc": "elevated：pts＝[x, y, 離地高度 m]；tanks：[x, y, 半徑 m, 高 m, 所在建物索引, 是否方形]",
    }, ensure_ascii=False, separators=(",", ":")))
    if roads:
        (out / "roads.json").write_text(json.dumps([{k: v for k, v in r.items() if k != "_geom"} for r in roads],
                                                   ensure_ascii=False, separators=(",", ":")))
        (out / "landuse.json").write_text(json.dumps([{k: v for k, v in l.items() if k != "_geom"} for l in land],
                                                     ensure_ascii=False, separators=(",", ":")))
    if water:
        (out / "water.json").write_text(json.dumps([{k: v for k, v in w.items() if k != "_geom"} for w in water],
                                                   ensure_ascii=False, separators=(",", ":")))
    elif (out / "water.json").exists():
        (out / "water.json").unlink()

    tallest = blds[0] if blds else None
    # 顯示用的基準高程（網頁把所有高程減掉它，免得高山上的方塊變成一根柱子）與建議垂直誇大
    lows = [float(inner.min())] + [w["bottom"] for w in water]
    zmin, zmax = min(lows), float(inner.max())
    base_m = 0.0 if (sea or zmin < 60) else float(np.floor((zmin - 30) / 10) * 10)
    relief = max(30.0, zmax - min(zmin, max(zmin, 0.0) if sea else zmin))
    suggest_exag = round(float(np.clip(320.0 / relief, 1.2, 3.0)), 1)
    bsrc = building_sources(blds)
    estimates = [bsrc["estimate"], "樹冠大小為示意"]
    if sea:
        estimates.append("海底深度（GEBCO＋離岸斜坡，推估）")
    if water:
        estimates.append("湖、池、河的水位與池底深度（推估，見 water.json 各塊 est）")
    if elevated:
        estimates.append(f"高架高度（每層車道 {args.elev_road_m} m／人行 {args.elev_foot_m} m；跨水橋車道 4 m／人行 2.5 m，推估）")
    if json.loads(args.road_name_widths or "{}"):
        estimates.append("主幹道路幅（路名覆寫表，估計值）")
    if splits:
        estimates.append("101 塔樓竹節比例（依外觀推估）")
    if tanks:
        estimates.append("頂樓水塔與加蓋（依規則隨機擺放的示意）")
    sea_meta = {k: v for k, v in sea.items() if k != "_mask"} if sea else None
    meta = {
        "name": args.name,
        "title": args.title or args.name,
        "center": {"lon": args.lon, "lat": args.lat},
        "size_m": args.size,
        "crs": srs,
        "axes": "x＝東、y＝北（公尺，原點在中心）；height.f32 列由北到南、行由西到東",
        "height": {
            "file": "height.f32", "dtype": "float32-le", "res_m": res, "pad_cells": args.pad,
            "n": int(dem.shape[0]), "extent_m": ext,
            "min_m": round(float(inner.min()), 2), "max_m": round(float(inner.max()), 2),
            "peak": peak, "low": low, "nodata_filled_cells": n_nodata,
        },
        "buildings": {
            "file": "buildings.json", "count": len(blds), "tile_pieces_in": n_pieces,
            "tallest": {"h": tallest["h"], "f": tallest["f"], "base": tallest["base"]} if tallest else None,
            "tower_splits": splits,
            "holes": {**getattr(build_buildings, "hole_stat", {}), "rule": "web/build-rules.json building_holes"},
            "by_src": bsrc["by_src"],
            "official_replace": getattr(build_buildings, "official", None),
            "seam_close_m": args.seam_m, "simplify_m": args.simplify_m,
            "base_note": "base＝footprint 頂點與重心處 DTM 雙線性取樣的最低值（m）",
        },
        "trees": {
            "file": "trees.f32", "layout": "float32-le 交錯 [x, y, h]", "count": int(len(trees)),
            "min_h_m": args.tree_min_h, "min_h_urban_m": args.tree_min_h_urban, "keep_prob": args.tree_keep,
            "canopy_res_m": args.canopy_res, **tree_stats,
        },
        "features": {"file": "features.json", "elevated_pieces": len(elevated),
                     "elevated_by_class": {c: sum(1 for e in elevated if e["c"] == c) for c in sorted({e["c"] for e in elevated})},
                     "elevated_heights_m": sorted({e["H"] for e in elevated}),
                     "elev_road_m": args.elev_road_m, "elev_foot_m": args.elev_foot_m,
                     "water_tanks": len(tanks), "roof_additions": len(roof_adds), **lm_stats,
                     "temple_names": sorted({b["t"] for b in blds if b.get("t")})},
        "osm": {"roads_file": "roads.json" if roads else None, "landuse_file": "landuse.json" if roads else None,
                "roads": len(roads), "pbf_date": osm_date(args.osm), **osm_stats,
                "road_note": "隧道（tunnel=yes／building_passage／culvert）不畫；高架（車道橋、人行空橋、≥30 m 步道橋）另做立體橋面＋橋墩（features.json），其餘短橋貼地畫；貼車道的人行道（footway=sidewalk／crossing）不畫，免得路面看起來重複變寬"},
        "base_m": base_m, "suggest_exag": suggest_exag, "relief_m": round(relief, 1),
        "sea": sea_meta,
        "region_defaults": region["name"] if region else None,
        "estimates": estimates,
        "build_seconds": round((dt.datetime.now() - t_start).total_seconds(), 1),
        "water": {"file": "water.json" if water else None, "count": len(water),
                  "names": sorted({w["name"] for w in water if w["name"]})},
        "checks": checks,
        "sources": {
            "dem": {"label": "內政部 20 m 數值地形模型（DTM）2024", "license": "政府資料開放授權條款第 1 版",
                    "path": str(Path(args.dem).relative_to(GIS)) if str(args.dem).startswith(str(GIS)) else str(args.dem)},
            "buildings": {"label": "GlobalBuildingAtlas（TUM）＋OpenStreetMap 建物高度", "license": "CC BY-NC 4.0（GBA，非商用）／ODbL（OSM）",
                          "path": str(Path(args.buildings).relative_to(GIS))} if bsrc["rest"] else None,
            **{f"buildings_{k}": v for k, v in bsrc["official"].items()},
            "canopy": {"label": "Meta × WRI Global Canopy Height Map v2", "license": "CC BY 4.0（Tolan et al. 2024）",
                       "path": str(Path(args.canopy).relative_to(GIS))},
            "osm": {"label": "OpenStreetMap 道路、地面分區、building:part", "license": "ODbL（© OpenStreetMap contributors）",
                    "path": str(Path(args.osm).relative_to(GIS)) if args.osm and str(args.osm).startswith(str(GIS)) else str(args.osm)},
            "water": {"label": "OpenStreetMap 水體（湖泊、池塘、水庫、河面）", "license": "ODbL",
                      "path": str(Path(args.water).relative_to(GIS))} if water else None,
            "sea": {"label": "GEBCO 2025 海底地形（約 450 m 格）", "license": "GEBCO 公開使用（需標示來源）",
                    "path": str(Path(args.gebco).relative_to(GIS))} if sea else None,
        },
        "built": dt.date.today().isoformat(),
        "args": {k: (_rel_gis(v) if isinstance(v, Path) else v) for k, v in vars(args).items()},
    }
    (out / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1))

    # 摘要
    print(f"[pack] {out}")
    print(f"  高程 {dem.shape[0]}×{dem.shape[1]} @ {res} m，框內 {inner.min():.1f}–{inner.max():.1f} m，最高點 {peak}，補 nodata {n_nodata} 格")
    for ck in checks:
        print(f"  檢查點 {ck['name']}: x={ck['x']} y={ck['y']} DTM={ck['z_dtm_point']} 網格={ck['z_grid']} 框內={ck['inside']}")
    print(f"  建物 圖磚片 {n_pieces} → 合併後 {len(blds)} 棟；最高 h={tallest['h'] if tallest else '-'}")
    tall = [b for b in blds if b["h"] >= 500]
    print(f"  h≥500 的多邊形數：{len(tall)}")
    print(f"  道路 {len(roads)} 段 {osm_stats.get('by_class')}；略過隧道 {osm_stats.get('skipped_tunnel')}、貼地橋 {osm_stats.get('bridges_draped')}；分區 {osm_stats.get('landuse')}")
    print(f"  樹 {tree_stats}")
    print(f"  高架 {len(elevated)} 段 {meta['features']['elevated_by_class']} 高度 {meta['features']['elevated_heights_m']}；水塔 {len(tanks)}、加蓋 {len(roof_adds)}；地標 {lm_stats}；廟 {meta['features']['temple_names']}")
    print(f"  樹點 {len(trees)}；水面 {len(water)} 塊 {meta['water']['names']}")
    for f in sorted(out.iterdir()):
        print(f"  {f.name}: {f.stat().st_size/1024:.0f} KB")
    # 寫在 data/packs 底下（不是後端的暫存資料夾）時，順便更新靜態清單 data/packs/index.json
    if out.parent.resolve() == (HERE.parent / "data/packs").resolve() and not out.name.startswith("."):
        sys.path.insert(0, str(HERE))
        from pack_index import write_index
        write_index()


if __name__ == "__main__":
    main()
