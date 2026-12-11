#!/usr/bin/env python3
"""P1 驗證：5 個地點，「只用 work/p1/out/ 的預烤檔」重建框內資料，和 01_build_pack.py（原始來源）的結果比。

做法：同一支 01_build_pack.py 跑兩次——
  ref：原始來源（建物 z16 碎片、全臺 pbf、樹冠 tif、湖泊池塘 fgb）
  p1 ：把讀檔那層換成讀 out/ 的四份檔（建物、OSM、樹冠 PMTiles），篩選、合併、撒樹等邏輯完全沿用
例外：高程（DTM）與海底（GEBCO）不在 P1 四份檔裡（瀏覽器用既有的 bathy terrarium 圖磚），兩邊都讀原 DTM。
比對結果寫到 docs/P1-VERIFY.md 與 work/p1/verify/result.json。可重跑：
  python3 scripts/p1/verify.py               # 5 個地點都跑
  python3 scripts/p1/verify.py --only jiufen # 只跑一個
"""
import argparse
import importlib.util
import json
import subprocess
import sys
import tempfile
from collections import defaultdict
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
PROJ = HERE.parents[1]
WORK = PROJ / "work/p1"
OUT = WORK / "out"
VDIR = WORK / "verify"
sys.path.insert(0, str(HERE))
from run import VERIFY, norm_name  # noqa: E402

GAZ_QUERIES = ["信義區", "大安區", "台北", "臺中市", "花蓮", "台中", "大 安 區", "九份", "駁二", "日月潭"]


def gaz_search(doc, q, limit=6):
    """P2 前端要用的同一套規則：norm(查詢) 在 rows（依 key 或 name 排序）上二分搜尋前綴，再加別名索引的命中。"""
    import bisect
    rows = doc["rows"]
    keys = [r[7] or r[0] for r in rows]
    k = norm_name(q)
    idx = []
    i = bisect.bisect_left(keys, k)
    while i < len(keys) and keys[i].startswith(k):
        idx.append(i); i += 1
    by_name = set(idx)
    ai = doc["alias_index"]
    j = bisect.bisect_left(ai, [k, -1])
    while j < len(ai) and ai[j][0].startswith(k):
        idx.append(ai[j][1]); j += 1
    # 排序：完全相同 → 行政區 → 名稱短
    idx = sorted(set(idx), key=lambda n: (norm_name(rows[n][0]) != k, n not in by_name, rows[n][4] != "A", len(rows[n][0]), rows[n][0]))
    return [rows[n] for n in idx[:limit]]


def gaz_section():
    doc = json.loads((OUT / "placenames.json").read_text())
    lines = ["## 地名索引查詢（前綴搜尋，正規化：全形轉半形、去空白、台＝臺、小寫）", "",
             "| 查詢 | 命中（名稱／類型／來源／所在／經緯度），最多 6 筆 |", "|---|---|"]
    for q in GAZ_QUERIES:
        hs = gaz_search(doc, q)
        cell = "<br>".join(f"{r[0]}／{r[4]}／{r[6]}／{r[5] or '—'}／{r[3]:.4f}°N {r[2]:.4f}°E" for r in hs) or "（查不到）"
        lines.append(f"| {q} | {cell} |")
    return lines + [""]


def recipe_args(name, lon, lat, size):
    rc = json.loads((PROJ / "recipe.json").read_text())["packs"]
    if name in rc:
        return ["--name", name] + rc[name]["args"]
    return ["--name", name, "--title", name, "--lon", str(lon), "--lat", str(lat), "--size", str(size)]


# ---------------- p1 模式：把 01_build_pack 的讀檔換成讀 out/ ----------------

def p1_main(argv):
    spec = importlib.util.spec_from_file_location("build_pack", PROJ / "scripts/01_build_pack.py")
    BP = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(BP)
    from shapely.geometry import box, mapping, shape
    from shapely.ops import unary_union

    def read_layer(path, layer, srs, lonlat_box, tmp, tag):
        """ogr2ogr 讀 PMTiles 的一層（z14），依 feature id 去重：線（不切邊）取第一份；面（可能被切成多片）union。"""
        w, s, e, n = lonlat_box
        out = Path(tmp) / f"p1_{tag}.geojson"
        subprocess.run(["ogr2ogr", "-f", "GeoJSON", str(out), str(path), layer, "-oo", "ZOOM_LEVEL=14", "-oo", "CLIP=NO",
                        "-spat_srs", "EPSG:4326", "-spat", str(w), str(s), str(e), str(n), "-t_srs", srs],
                       check=True, capture_output=True)
        feats = json.loads(out.read_text())["features"]
        by = defaultdict(list)
        for f in feats:
            fid = f["properties"].pop("mvt_id", None)
            if fid is None:
                fid = f.get("id")
            by[fid].append(f)
        res = []
        for fid, fs in by.items():
            f = fs[0]
            if len(fs) > 1 and f["geometry"]["type"] in ("Polygon", "MultiPolygon"):
                g = unary_union([shape(x["geometry"]).buffer(0) for x in fs])
                f = dict(f, geometry=mapping(g))
            res.append(f)
        return res, len(feats)

    def hstore(d):
        return ",".join(f'"{k}"=>"{v}"' for k, v in d.items() if v not in (None, ""))

    state = {}

    def osm_cache(args, tmp):
        state["args"] = args
        return "P1"

    def osm_read(cache, layer, where, srs, tmp, tag):
        args = state["args"]
        bb = BP.lonlat_bbox(args.lon, args.lat, args.size / 2)
        src = OUT / "osm_z14.pmtiles"
        out = []
        if tag == "roads":
            feats, _ = read_layer(src, "roads", srs, bb, tmp, "roads")
            for f in feats:
                p = f["properties"]
                other = {k: p.get(k) for k in p if k not in ("highway", "name")}
                out.append({"type": "Feature", "geometry": f["geometry"],
                            "properties": {"highway": p["highway"], "name": p.get("name"), "other_tags": hstore(other)}})
        elif tag == "polys":
            for f in read_layer(src, "building_part", srs, bb, tmp, "bp")[0]:
                p = f["properties"]
                out.append({"type": "Feature", "geometry": f["geometry"], "properties": {
                    "name": p.get("name"), "other_tags": hstore({"building:part": p.get("building:part"), "height": p.get("height")})}})
            for f in read_layer(src, "temples", srs, bb, tmp, "tp")[0]:
                p = f["properties"]
                out.append({"type": "Feature", "geometry": f["geometry"], "properties": {
                    "name": p.get("name"), "building": p.get("building"), "other_tags": hstore({"religion": p.get("religion")})}})
            for f in read_layer(src, "landuse", srs, bb, tmp, "lu")[0]:
                p = f["properties"]
                out.append({"type": "Feature", "geometry": f["geometry"], "properties": {
                    "leisure": p.get("leisure"), "landuse": p.get("landuse"), "natural": p.get("natural"), "amenity": p.get("amenity"),
                    "other_tags": hstore({"highway": p.get("highway"), "place": p.get("place")})}})
        elif tag == "water_osm":
            for f in read_layer(src, "water", srs, bb, tmp, "wo")[0]:
                p = f["properties"]
                if p.get("src") != "osm":
                    continue
                out.append({"type": "Feature", "geometry": f["geometry"], "properties": {
                    "name": p.get("name"), "natural": p.get("natural"), "landuse": p.get("landuse"),
                    "other_tags": hstore({"water": p.get("water")})}})
        else:
            raise RuntimeError(f"未預期的 osm_read tag：{tag}")
        return out

    def build_buildings(args, srs, half, dem, ext, res, tmp, osm_parts=()):
        """與 01_build_pack.build_buildings 相同的裁切、面積、簡化、底部高程；差別只在讀入的是已合併的建物（依 id 去重）。"""
        feats, n_pieces = read_layer(OUT / "buildings_z14.pmtiles", "buildings", srs,
                                     BP.lonlat_bbox(args.lon, args.lat, half), tmp, "bld")
        clip = box(-half, -half, half, half)
        out_list = []
        for f in feats:
            p = f["properties"]
            h, fl, src = p.get("h"), p.get("f"), p.get("src")
            if not h or h <= 0:
                continue
            g0 = shape(f["geometry"]).buffer(0).intersection(clip)
            for g in getattr(g0, "geoms", [g0]):
                if g.geom_type != "Polygon" or g.area < args.min_bld_area:
                    continue
                g = g.simplify(args.simplify_m, preserve_topology=True)
                if g.is_empty or g.geom_type != "Polygon":
                    continue
                xs, ys = np.array(g.exterior.coords).T
                base = float(np.nanmin(BP.sample_bilinear(dem, ext, res, np.r_[xs, g.centroid.x], np.r_[ys, g.centroid.y])))
                out_list.append({"h": round(float(h), 1), "f": fl, "src": src, "base": round(base, 2),
                                 "rings": BP.rings_of(g), "_geom": g})
        splits = BP.apply_tower_splits(args, srs, out_list, dem, ext, res, osm_parts)
        out_list.sort(key=lambda b: -b["h"])
        return out_list, n_pieces, splits

    BP.osm_cache = osm_cache
    BP.osm_read = osm_read
    BP.build_buildings = build_buildings
    sys.argv = ["01_build_pack.py"] + argv
    BP.main()


def lakes_geojson(name, lon, lat, size, path):
    """out/ 的 water 層裡 src=lakes 的部分（湖泊池塘檔的等價內容），寫成經緯度 GeoJSON 給 --water 用。"""
    from shapely.geometry import mapping, shape
    from shapely.ops import unary_union
    d = size / 2 * 1.3
    dlat = d / 110574
    dlon = d / (111320 * np.cos(np.radians(lat)))
    tmp = Path(path).with_suffix(".raw.geojson")
    subprocess.run(["ogr2ogr", "-f", "GeoJSON", str(tmp), str(OUT / "osm_z14.pmtiles"), "water", "-oo", "ZOOM_LEVEL=14", "-oo", "CLIP=NO",
                    "-spat", str(lon - dlon), str(lat - dlat), str(lon + dlon), str(lat + dlat), "-t_srs", "EPSG:4326",
                    "-where", "src = 'lakes'"], check=True, capture_output=True)
    by = defaultdict(list)
    for f in json.loads(tmp.read_text())["features"]:
        by[f["properties"].pop("mvt_id", None) or f.get("id")].append(f)
    feats = []
    for fs in by.values():
        g = unary_union([shape(x["geometry"]).buffer(0) for x in fs])
        feats.append({"type": "Feature", "properties": {"name": fs[0]["properties"].get("name"), "water": fs[0]["properties"].get("water")},
                      "geometry": mapping(g)})
    tmp.unlink()
    Path(path).write_text(json.dumps({"type": "FeatureCollection", "features": feats}, ensure_ascii=False))


def canopy_geotiff(lon, lat, size, path):
    """GDAL 讀不了點陣 PMTiles：用 pmtiles CLI 抽出框附近的 z14 PNG，拼成 3857 GeoTIFF 給 --canopy（值原封不動）。"""
    import io
    from osgeo import gdal
    from PIL import Image
    from run import lonlat_to_tile, tile_bounds_3857
    gdal.UseExceptions()
    d = size / 2 * 1.3
    dlat = d / 110574
    dlon = d / (111320 * np.cos(np.radians(lat)))
    x0, y1 = lonlat_to_tile(lon - dlon, lat - dlat, 14)
    x1, y0 = lonlat_to_tile(lon + dlon, lat + dlat, 14)
    nx, ny = x1 - x0 + 1, y1 - y0 + 1
    arr = np.zeros((ny * 256, nx * 256), np.uint8)
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            r = subprocess.run(["pmtiles", "tile", str(OUT / "canopy_z14.pmtiles"), "14", str(x), str(y)], capture_output=True)
            if r.returncode == 0 and r.stdout:
                arr[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = np.array(Image.open(io.BytesIO(r.stdout)))
    w, _, _, n = tile_bounds_3857(14, x0, y0)
    px = (tile_bounds_3857(14, x0, y0)[2] - w) / 256
    ds = gdal.GetDriverByName("GTiff").Create(str(path), arr.shape[1], arr.shape[0], 1, gdal.GDT_Byte)
    ds.SetGeoTransform((w, px, 0, n, 0, -px))
    ds.SetProjection("EPSG:3857")
    ds.GetRasterBand(1).WriteArray(arr)
    ds.GetRasterBand(1).SetNoDataValue(0)
    ds = None


# ---------------- 比對 ----------------

def load_pack(d):
    d = Path(d)
    meta = json.loads((d / "meta.json").read_text())
    def j(n):
        p = d / n
        return json.loads(p.read_text()) if p.exists() else []
    trees = np.fromfile(d / "trees.f32", dtype="<f4").reshape(-1, 3) if (d / "trees.f32").exists() else np.zeros((0, 3))
    return meta, j("buildings.json"), j("roads.json"), j("landuse.json"), j("water.json"), j("features.json") or {}, trees


def poly_area(rings):
    def a(r):
        r = np.asarray(r)
        x, y = r[:, 0], r[:, 1]
        return 0.5 * (np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1)))
    return abs(a(rings[0])) - sum(abs(a(r)) for r in rings[1:])


def line_len(pts):
    p = np.asarray(pts)
    return float(np.sum(np.hypot(*np.diff(p, axis=0).T))) if len(p) > 1 else 0.0


def compare(ref_dir, p1_dir):
    mr, br, rr, lr, wr, fr, tr = load_pack(ref_dir)
    mp, bp, rp, lp, wp, fp, tp = load_pack(p1_dir)
    rows = []
    # 頂樓加蓋（src=roof_add）與水塔是依亂數擺放的示意，排在建物清單裡；建物比對先排除，另列數量
    add_r = [b for b in br if b["src"] == "roof_add"]; add_p = [b for b in bp if b["src"] == "roof_add"]
    br = [b for b in br if b["src"] != "roof_add"]; bp = [b for b in bp if b["src"] != "roof_add"]

    def add(item, a, b, note=""):
        a, b = float(a), float(b)
        pct = (b - a) / a * 100 if a else (0.0 if b == 0 else float("inf"))
        rows.append({"item": item, "ref": round(a, 1), "p1": round(b, 1), "diff_pct": round(pct, 2), "note": note})

    add("建物棟數", len(br), len(bp))
    add("建物總面積 m²", sum(poly_area(b["rings"]) for b in br), sum(poly_area(b["rings"]) for b in bp))
    add("建物高度總和 m", sum(b["h"] for b in br), sum(b["h"] for b in bp))
    hr = np.array([b["h"] for b in br] or [0]); hp = np.array([b["h"] for b in bp] or [0])
    add("建物高度中位數 m", np.median(hr), np.median(hp))
    add("最高建物 m", hr.max(), hp.max())
    # 逐棟配對：同高度、footprint 交集／聯集 ≥ 0.8
    if br and bp:
        from shapely import STRtree
        from shapely.geometry import Polygon
        def P(b):
            return Polygon(b["rings"][0], b["rings"][1:]).buffer(0)
        gp = [P(b) for b in bp]
        tree = STRtree(gp)
        match = 0
        for b in br:
            g = P(b)
            for j in tree.query(g):
                if abs(bp[j]["h"] - b["h"]) < 0.05 and g.intersection(gp[j]).area >= 0.8 * g.union(gp[j]).area:
                    match += 1
                    break
        add("建物逐棟配對（同高度、IoU ≥ 0.8）", len(br), match)
    add("廟宇標記", mr["features"].get("temples", 0), mp["features"].get("temples", 0))
    add("101 竹節", mr["features"].get("101", 0), mp["features"].get("101", 0))
    add("頂樓水塔（亂數示意）", mr["features"].get("water_tanks", 0), mp["features"].get("water_tanks", 0))
    add("頂樓加蓋（亂數示意）", len(add_r), len(add_p))
    cls_r = defaultdict(int); cls_p = defaultdict(int); len_r = defaultdict(float); len_p = defaultdict(float)
    for r in rr:
        cls_r[r["c"]] += 1; len_r[r["c"]] += line_len(r["pts"])
    for r in rp:
        cls_p[r["c"]] += 1; len_p[r["c"]] += line_len(r["pts"])
    add("道路段數", len(rr), len(rp))
    add("道路總長 m", sum(len_r.values()), sum(len_p.values()))
    for c in sorted(set(cls_r) | set(cls_p), key=lambda c: -len_r.get(c, 0)):
        add(f"　道路 {c} 段數", cls_r.get(c, 0), cls_p.get(c, 0))
        add(f"　道路 {c} 長度 m", len_r.get(c, 0), len_p.get(c, 0))
    add("高架段數", len(fr.get("elevated", [])), len(fp.get("elevated", [])))
    for c in ("green", "paved"):
        add(f"地面分區 {c} 塊數", sum(1 for l in lr if l["c"] == c), sum(1 for l in lp if l["c"] == c))
        add(f"地面分區 {c} 面積 m²", sum(poly_area(l["rings"]) for l in lr if l["c"] == c), sum(poly_area(l["rings"]) for l in lp if l["c"] == c))
    add("水體塊數", len(wr), len(wp))
    add("水體面積 m²", sum(w["area"] for w in wr), sum(w["area"] for w in wp))
    add("樹點數", len(tr), len(tp))
    add("樹高平均 m", tr[:, 2].mean() if len(tr) else 0, tp[:, 2].mean() if len(tp) else 0)
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only")
    ap.add_argument("--p1-one", nargs=argparse.REMAINDER, help=argparse.SUPPRESS)
    ap.add_argument("--skip-ref", action="store_true", help="參考包已有就不重跑")
    ap.add_argument("--doc-only", action="store_true", help="只用既有 result.json 重寫文件（含地名查詢表）")
    a = ap.parse_args()
    if a.p1_one:
        p1_main(a.p1_one)
        return
    for f in ("buildings_z14.pmtiles", "osm_z14.pmtiles", "canopy_z14.pmtiles"):
        if not (OUT / f).exists():
            sys.exit(f"缺 {f}，先跑 scripts/p1/run.py")
    if a.doc_only:
        write_doc(json.loads((VDIR / "result.json").read_text()))
        return
    results = {}
    for name, lon, lat, size in VERIFY:
        if a.only and a.only != name:
            continue
        base = recipe_args(name, lon, lat, size)
        ref = VDIR / "ref"; p1 = VDIR / "p1"
        if not (a.skip_ref and (ref / name / "meta.json").exists()):
            print(f"[{name}] ref（原始來源）", flush=True)
            subprocess.run([sys.executable, str(PROJ / "scripts/01_build_pack.py")] + base + ["--out", str(ref)],
                           check=True, capture_output=True)
        print(f"[{name}] p1（只讀 out/）", flush=True)
        VDIR.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=VDIR) as td:   # 放在 GIS 底下：meta.json 只記相對路徑
            lk = Path(td) / "lakes.geojson"
            lakes_geojson(name, lon, lat, size, lk)
            cn = Path(td) / "canopy.tif"
            canopy_geotiff(lon, lat, size, cn)
            r = subprocess.run([sys.executable, str(Path(__file__)), "--p1-one"] + base +
                               ["--out", str(p1), "--water", str(lk), "--canopy", str(cn)],
                               capture_output=True, text=True)
            if r.returncode != 0:
                sys.exit(r.stderr[-3000:])
        results[name] = compare(ref / name, p1 / name)
        bad = [x for x in results[name] if abs(x["diff_pct"]) > 5]
        print(f"[{name}] 超過 5% 的項目：{len(bad)}", flush=True)
    prev = json.loads((VDIR / "result.json").read_text()) if (VDIR / "result.json").exists() else {}
    prev.update(results)
    (VDIR / "result.json").write_text(json.dumps(prev, ensure_ascii=False, indent=1))
    write_doc(prev)


def write_doc(results):
    titles = {n: n for n, *_ in VERIFY}
    lines = ["# P1 驗證：預烤檔 vs 原始來源", "",
             "> `python3 scripts/p1/verify.py` 自動產生。同一支 `01_build_pack.py` 跑兩次：ref 讀原始來源；p1 只讀 `work/p1/out/` 的建物、OSM、樹冠 PMTiles（篩選與合併邏輯完全沿用）。",
             "> 例外：高程與海底兩邊都讀原 DTM／GEBCO（不在 P1 四份檔裡；瀏覽器用既有 bathy 圖磚）。",
             "> 差異 > 5% 的列以 ⚠️ 標示，原因見文末「差異說明」。", ""]
    for name in [n for n, *_ in VERIFY if n in results]:
        lines += [f"## {titles[name]}", "", "| 項目 | ref | p1 | 差異 |", "|---|---:|---:|---:|"]
        for x in results[name]:
            flag = " ⚠️" if abs(x["diff_pct"]) > 5 else ""
            lines.append(f"| {x['item']} | {x['ref']:g} | {x['p1']:g} | {x['diff_pct']:+.2f}%{flag} |")
        lines.append("")
    lines += gaz_section()
    notes = PROJ / "docs/P1-VERIFY-notes.md"
    if notes.exists():
        lines += [notes.read_text()]
    (PROJ / "docs/P1-VERIFY.md").write_text("\n".join(lines))


if __name__ == "__main__":
    main()
