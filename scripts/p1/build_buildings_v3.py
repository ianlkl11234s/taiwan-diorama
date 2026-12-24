#!/usr/bin/env python3
"""建物 v3（路線 A）：臺中官方 114 年版 ＋ Overture Maps（OSM＋Shi）精細輪廓 ＋ GBA 高度回填與缺漏補底。

優先順序：
  1. 官方建物（tc114 / tc114_est，臺中市 1/1000 地形圖 114 年版）：原樣保留，蓋住 ≥ 10% 的 Overture／GBA 建物退讓。
  2. Overture Maps Buildings（release 2026-11-18.0：OSM 59 萬棟＋Shi 東亞 AI 136 萬棟）：
     - 都會區直接用 OSM 人工精繪輪廓，徹底消除 GBA 街廓黏合與歪斜三角破洞。
     - 高度序：OSM height → OSM num_floors × 3.2 m → 空間交疊面積加權回填 GBA 高度 → 依建物類型／面積保底。
     - 從重疊之 v2 建物承接廟宇名（t）與 building:part 數（bp）。
  3. GBA 缺漏補底：被（官方 ∪ Overture）覆蓋 < 10% 的 GBA 建物原樣保留，確保鄉鎮與郊區不變稀。

輸出：work/p1/out_v3/buildings_z14.pmtiles（與 v1/v2 相同欄位 h, f, src, t, bp；可中斷續跑）。
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import hashlib
import json
import math
import os
import shutil
import subprocess
import sys
import time
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / "work/p1"
V2_PMTILES = WORK / "out_v2/buildings_z14.pmtiles"
V3_DIR = WORK / "buildings_v3"
OV_DIR = WORK / "overture"
OV_PARQUET = OV_DIR / "tw_buildings.parquet"
OV_BY_X = OV_DIR / "by_x"
V2_BY_X = OV_DIR / "v2_by_x"
OUT_V3 = WORK / "out_v3"
TMP = WORK / "tmp"
BLOCKS_JSON = WORK / "blocks.json"

ZB = 12
ZT = 14
MARGIN_M = 120.0
REPLACE_COVER = 0.10
OVERTURE_RELEASE = "2026-11-18.0"

TIPPE_COMMON = [
    "-z", str(ZT), "-Z", str(ZT), "-d", "14",
    "--no-feature-limit", "--no-tile-size-limit",
    "--no-line-simplification", "--no-tiny-polygon-reduction",
    "--no-simplification-of-shared-nodes", "--force", "-t", "tmp",
]

CLASS_FALLBACK_H = {
    "apartments": 15.0,
    "residential": 10.5,
    "house": 8.0,
    "detached": 8.0,
    "terrace": 9.6,
    "commercial": 12.8,
    "office": 16.0,
    "retail": 9.0,
    "school": 12.8,
    "university": 14.0,
    "college": 13.0,
    "hospital": 16.0,
    "industrial": 7.5,
    "warehouse": 7.0,
    "factory": 7.5,
    "greenhouse": 4.0,
    "shed": 4.2,
    "garage": 4.0,
    "roof": 5.0,
    "stadium": 18.0,
    "religious": 9.5,
    "temple": 9.5,
}


def log(msg: str) -> None:
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def tile_bounds(z: int, x: int, y: int) -> tuple[float, float, float, float]:
    n = 2 ** z
    w = x / n * 360.0 - 180.0
    e = (x + 1) / n * 360.0 - 180.0
    lat_n = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n))))
    lat_s = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + 1) / n))))
    return w, lat_s, e, lat_n


def local_srs(lon: float, lat: float) -> str:
    return f"+proj=tmerc +lat_0={lat:.6f} +lon_0={lon:.6f} +k=1 +x_0=0 +y_0=0 +ellps=WGS84 +units=m +no_defs"


def is_done(p: Path) -> bool:
    return p.exists() and Path(str(p) + ".done").exists()


def mark_done(p: Path, info: dict) -> None:
    d = Path(str(p) + ".done")
    tmp = Path(str(d) + ".part")
    tmp.write_text(json.dumps(info, ensure_ascii=False))
    os.replace(tmp, d)


def atomic_write(p: Path, text: str) -> None:
    tmp = Path(str(p) + ".part")
    tmp.write_text(text)
    os.replace(tmp, p)


def ensure_overture_parquet() -> None:
    if OV_PARQUET.exists() and OV_PARQUET.stat().st_size > 10_000_000:
        return
    import duckdb
    OV_DIR.mkdir(parents=True, exist_ok=True)
    log(f"下載 Overture {OVERTURE_RELEASE} 臺灣建物 → {OV_PARQUET.name}")
    t0 = time.time()
    part = OV_DIR / "tw_buildings.part.parquet"
    con = duckdb.connect()
    con.execute("LOAD spatial; LOAD httpfs; SET s3_region='us-west-2'; SET threads=4;")
    con.execute(f"""
        COPY (
          SELECT
            id, height, num_floors, class, subtype,
            sources[1].dataset AS dataset,
            bbox.xmin AS xmin, bbox.ymin AS ymin,
            bbox.xmax AS xmax, bbox.ymax AS ymax,
            ST_AsWKB(geometry) AS wkb
          FROM read_parquet('s3://overturemaps-us-west-2/release/{OVERTURE_RELEASE}/theme=buildings/type=building/*',
                            filename=false, hive_partitioning=1)
          WHERE bbox.xmin <= 122.15 AND bbox.xmax >= 119.30
            AND bbox.ymin <= 25.35 AND bbox.ymax >= 21.85
        ) TO '{part}' (FORMAT PARQUET, COMPRESSION ZSTD);
    """)
    os.replace(part, OV_PARQUET)
    log(f"下載完成（{time.time() - t0:.1f}s，{OV_PARQUET.stat().st_size / 1e6:.1f} MB）")


def ensure_partitioned() -> None:
    import duckdb

    marker = OV_BY_X / "_DONE"
    if not marker.exists():
        if OV_BY_X.exists():
            shutil.rmtree(OV_BY_X)
        OV_BY_X.mkdir(parents=True, exist_ok=True)
        log("依 z12 經度帶切分 Overture 建物索引...")
        # 地下車站、地下街：輪廓很大又壓在馬路上，不能蓋成地面建物
        under = [b["id"] for b in json.loads(Path(__file__).with_name("underground.json").read_text())["buildings"]]
        t0 = time.time()
        con = duckdb.connect()
        con.execute("SET threads=4;")
        con.execute(f"""
            COPY (
              SELECT
                CAST(FLOOR(((xmin + xmax) * 0.5 + 180.0) / 360.0 * {2 ** ZB}) AS INTEGER) AS tx,
                height, num_floors, class, subtype, dataset, list_contains({under}, id) AS under,
                xmin, ymin, xmax, ymax, wkb
              FROM read_parquet('{OV_PARQUET}')
            ) TO '{OV_BY_X}' (FORMAT PARQUET, PARTITION_BY (tx), COMPRESSION ZSTD);
        """)
        marker.write_text("ok")
        log(f"Overture 切分完成（{time.time() - t0:.1f}s）")

    v2_marker = V2_BY_X / "_DONE"
    if not v2_marker.exists():
        if not V2_PMTILES.exists():
            raise FileNotFoundError(f"找不到 v2 建物圖磚：{V2_PMTILES}")
        if V2_BY_X.exists():
            shutil.rmtree(V2_BY_X)
        V2_BY_X.mkdir(parents=True, exist_ok=True)
        log("從 out_v2/buildings_z14.pmtiles 解出並依 z12 經度帶切分 v2 建物（含臺中官方與 GBA 高度）...")
        t0 = time.time()
        con = duckdb.connect()
        con.execute("LOAD spatial; SET threads=4;")
        con.execute(f"""
            COPY (
              WITH raw AS (
                SELECT
                  mvt_id, h, f, src, t, bp,
                  ST_Transform(geom, 'EPSG:3857', 'EPSG:4326', always_xy := true) AS g4326
                FROM ST_Read('{V2_PMTILES}', layer='buildings', open_options=['CLIP=NO'])  -- 預設會把建物裁到圖磚邊
                QUALIFY ROW_NUMBER() OVER (PARTITION BY mvt_id) = 1
              )
              SELECT
                CAST(FLOOR(((ST_XMin(g4326) + ST_XMax(g4326)) * 0.5 + 180.0) / 360.0 * {2 ** ZB}) AS INTEGER) AS tx,
                mvt_id, h, f, src, t, bp,
                ST_XMin(g4326) AS xmin, ST_YMin(g4326) AS ymin,
                ST_XMax(g4326) AS xmax, ST_YMax(g4326) AS ymax,
                ST_AsWKB(g4326) AS wkb
              FROM raw
            ) TO '{V2_BY_X}' (FORMAT PARQUET, PARTITION_BY (tx), COMPRESSION ZSTD);
        """)
        v2_marker.write_text("ok")
        log(f"v2 建物切分完成（{time.time() - t0:.1f}s）")


def _clean_polygon(geom, min_area: float = 4.0):
    from shapely.geometry import Polygon
    from shapely.validation import make_valid

    if geom is None or geom.is_empty:
        return []
    if not geom.is_valid:
        geom = make_valid(geom)
    out = []
    stack = [geom]
    while stack:
        g = stack.pop()
        if g.is_empty:
            continue
        if g.geom_type == "Polygon":
            if g.area < min_area:
                continue
            # 依 web/build-rules.json building_holes 補掉非中庭小破洞
            if g.interiors:
                kept_holes = []
                for ring in g.interiors:
                    hp = Polygon(ring)
                    ha = hp.area
                    n_pts = len(ring.coords) - 1
                    if ha < 40.0 or (n_pts <= 4 and ha < 200.0):
                        continue
                    kept_holes.append(ring)
                if len(kept_holes) != len(g.interiors):
                    g = Polygon(g.exterior, kept_holes)
            if g.area >= min_area:
                out.append(g)
        elif hasattr(g, "geoms"):
            stack.extend(g.geoms)
    return out


def _fallback_height(area: float, cls: str | None, subtype: str | None) -> float:
    for key in (cls, subtype):
        if key and key.lower() in CLASS_FALLBACK_H:
            return CLASS_FALLBACK_H[key.lower()]
    if area < 45.0:
        return 4.5
    if area < 120.0:
        return 8.5
    if area < 320.0:
        return 11.0
    return 9.5


def _load_v2_features(x: int, w: float, s: float, e: float, n: float, W: float, S: float, E: float, N: float):
    """載入落在 (W,S,E,N) 內的 v2 建物（含臺中官方與 GBA），並依重心標記是否屬於本區塊 (w,s,e,n)。"""
    import duckdb
    from shapely import wkb as swkb

    files = []
    for tx in (x - 1, x, x + 1):
        d = V2_BY_X / f"tx={tx}"
        if d.exists():
            files.extend(str(p) for p in d.glob("*.parquet"))
    if not files:
        return []
    con = duckdb.connect()
    rows = con.execute("""
        SELECT mvt_id, h, f, src, t, bp, wkb
        FROM read_parquet(?)
        WHERE xmax >= ? AND xmin <= ? AND ymax >= ? AND ymin <= ?
    """, [files, W, E, S, N]).fetchall()

    ctx = []
    for mvt_id, h, fl, src, t_name, bp, wkb_bytes in rows:
        try:
            g = swkb.loads(bytes(wkb_bytes))
        except Exception:
            continue
        c = g.centroid
        props = {"h": round(float(h), 1) if h is not None else None, "f": fl, "src": src, "t": t_name, "bp": bp}
        ctx.append({"props": props, "id": mvt_id, "geom_ll": g, "is_core": (w <= c.x < e and s <= c.y < n)})
    return ctx


def _load_overture_rows(x: int, W: float, S: float, E: float, N: float):
    import duckdb

    files = []
    for tx in (x - 1, x, x + 1):
        d = OV_BY_X / f"tx={tx}"
        if d.exists():
            files.extend(str(p) for p in d.glob("*.parquet"))
    if not files:
        return []
    con = duckdb.connect()
    return con.execute("""
        SELECT height, num_floors, class, subtype, dataset, wkb, under
        FROM read_parquet(?)
        WHERE xmax >= ? AND xmin <= ? AND ymax >= ? AND ymin <= ?
    """, [files, W, E, S, N]).fetchall()


def _own_height(r) -> float:
    """輪廓自己標的高度；沒有標就是 0。"""
    h, fl = r["h_raw"], r["fl_raw"]
    if h is not None and math.isfinite(h):
        return float(h)
    return fl * 3.2 if fl is not None and math.isfinite(fl) else 0.0


def _union_cover_ratio(geom, tree, geoms) -> float:
    from shapely.ops import unary_union
    idxs = tree.query(geom)
    if len(idxs) == 0:
        return 0.0
    inters = []
    for i in idxs:
        g2 = geoms[i]
        if geom.intersects(g2):
            ig = geom.intersection(g2)
            if not ig.is_empty and ig.area > 0:
                inters.append(ig)
    if not inters:
        return 0.0
    cov = inters[0].area if len(inters) == 1 else unary_union(inters).area
    return cov / max(1e-6, geom.area)


def process_block(x: int, y: int, force: bool = False) -> dict:
    import numpy as np
    from pyproj import Transformer
    from shapely import STRtree, wkb as swkb
    from shapely import transform as stransform
    from shapely.geometry import mapping

    dst = V3_DIR / f"b_{x}_{y}.geojsonl"
    if not force and is_done(dst):
        return json.loads(Path(str(dst) + ".done").read_text())

    w, s, e, n = tile_bounds(ZB, x, y)
    lat0, lon0 = (s + n) / 2.0, (w + e) / 2.0
    dlat = MARGIN_M / 110574.0
    dlon = MARGIN_M / (111320.0 * math.cos(math.radians(lat0)))
    W, S, E, N = w - dlon, s - dlat, e + dlon, n + dlat

    srs = local_srs(lon0, lat0)
    to_xy = Transformer.from_crs("EPSG:4326", srs, always_xy=True)
    to_ll = Transformer.from_crs(srs, "EPSG:4326", always_xy=True)

    def xy(g):
        return stransform(g, lambda c: np.column_stack(to_xy.transform(c[:, 0], c[:, 1])))

    def ll(g):
        return stransform(g, lambda c: np.column_stack(to_ll.transform(c[:, 0], c[:, 1])))

    v2_ctx = _load_v2_features(x, w, s, e, n, W, S, E, N)
    official_all = []
    official_mine = []
    gba_all = []
    gba_mine = []

    for rec in v2_ctx:
        g_xy = xy(rec["geom_ll"])
        if not g_xy.is_valid:
            g_xy = g_xy.buffer(0)
        if g_xy.is_empty:
            continue
        # PMTiles 讀出可能為 MultiPolygon，拆出有效 Polygon
        polys = [p for p in (g_xy.geoms if hasattr(g_xy, "geoms") else [g_xy]) if p.geom_type == "Polygon" and p.area >= 4.0]
        if not polys:
            continue
        src = rec["props"].get("src") or ""
        for p_xy in polys:
            c = p_xy.centroid
            lo, la = to_ll.transform(c.x, c.y)
            in_core = (w <= lo < e and s <= la < n)
            item = {"props": rec["props"], "id": rec["id"], "g": p_xy, "is_core": in_core}
            if src.startswith("tc114"):
                official_all.append(item)
                if in_core:
                    official_mine.append(item)
            else:
                gba_all.append(item)
                if in_core:
                    gba_mine.append(item)

    off_geoms = [r["g"] for r in official_all]
    off_tree = STRtree(off_geoms) if off_geoms else None
    gba_geoms = [r["g"] for r in gba_all]
    gba_tree = STRtree(gba_geoms) if gba_geoms else None

    # 讀 Overture 建物並篩除被臺中官方建物覆蓋 ≥ 10% 者
    ov_rows = _load_overture_rows(x, W, S, E, N)
    ov_candidates = []
    under = []
    for h_raw, fl_raw, cls, subtype, dataset, wkb_bytes, is_under in ov_rows:
        try:
            g_ll = swkb.loads(bytes(wkb_bytes))
        except Exception:
            continue
        g_xy_raw = xy(g_ll)
        if is_under:
            under.extend(_clean_polygon(g_xy_raw, 4.0))
            continue
        for g in _clean_polygon(g_xy_raw, 4.0):
            if off_tree is not None and _union_cover_ratio(g, off_tree, off_geoms) >= REPLACE_COVER:
                continue
            is_osm = (dataset == "OpenStreetMap")
            c = g.centroid
            lo, la = to_ll.transform(c.x, c.y)
            in_core = (w <= lo < e and s <= la < n)
            ov_candidates.append({
                "g": g, "area": g.area, "is_osm": is_osm, "in_core": in_core,
                "h_raw": h_raw, "fl_raw": fl_raw, "cls": cls, "subtype": subtype,
            })

    # v2 裡同一座地下車站的舊輪廓也要拿掉
    if under and gba_all:
        ut = STRtree(under)
        gone = {id(r) for r in gba_all if any(
            r["g"].intersection(under[k]).area >= 0.6 * max(r["g"].area, under[k].area) for k in ut.query(r["g"], predicate="intersects"))}
        gba_mine = [r for r in gba_mine if id(r) not in gone]
        gba_all = [r for r in gba_all if id(r) not in gone]
        gba_tree = STRtree([r["g"] for r in gba_all]) if gba_all else None

    # 去除 Overture 自身重疊碎片（優先保留 OSM、其次較大面積）
    ov_candidates.sort(key=lambda r: (1 if r["is_osm"] else 0, r["area"]), reverse=True)
    ov_kept_all = []
    ov_kept_geoms = []
    # 只在候選數 > 0 時做輕量空間去重
    if ov_candidates:
        cand_geoms = [r["g"] for r in ov_candidates]
        cand_tree = STRtree(cand_geoms)
        dropped_ov = set()
        for idx, r in enumerate(ov_candidates):
            if idx in dropped_ov:
                continue
            ov_kept_all.append(r)
            # 若後面的小碎片被這棟蓋住 ≥ 60%，略過該碎片
            for j in cand_tree.query(r["g"]):
                if j <= idx or j in dropped_ov:
                    continue
                gj = cand_geoms[j]
                if r["g"].intersects(gj):
                    inter = r["g"].intersection(gj).area
                    if inter >= 0.60 * gj.area:
                        # 裙樓上的塔樓不是重複碎片：自己有高度、又明顯高出底下那塊，就留著並從裙樓挖掉
                        if _own_height(ov_candidates[j]) >= max(20.0, 1.5 * _own_height(r)) and (r.get("carved") or gj.area < 0.9 * r["g"].area):
                            rest = max(_clean_polygon(r["g"].difference(gj.buffer(0.02, join_style="mitre")), 12.0), key=lambda q: q.area, default=None)
                            if rest is not None:
                                r["g"], r["area"], r["carved"] = rest, rest.area, True
                                continue
                            # 裙樓已被前面幾棟塔樓挖到只剩這棟的位置：由塔樓取代殘塊
                            ov_kept_all.remove(r)
                            break
                        dropped_ov.add(j)

    ov_kept_geoms = [r["g"] for r in ov_kept_all]

    # Priority 2：計算本區塊 Overture 建物的高度、src、t、bp
    ov_out = []
    stat_ov_osm = 0
    stat_ov_osm_gba = 0
    stat_ov_shi_gba = 0
    stat_ov_est = 0

    for r in ov_kept_all:
        if not r["in_core"]:
            continue
        g = r["g"]
        area = r["area"]
        is_osm = r["is_osm"]
        h = None
        fl = None
        src = None

        # (1) OSM/Overture 直接高度或樓層
        if r["h_raw"] is not None and math.isfinite(r["h_raw"]) and 2.5 <= float(r["h_raw"]) <= 550.0:
            h = round(float(r["h_raw"]), 1)
            if r["fl_raw"] is not None and math.isfinite(r["fl_raw"]) and 1 <= int(round(r["fl_raw"])) <= 160:
                fl = int(round(r["fl_raw"]))
            src = "ov_osm" if is_osm else "ov_shi"
            stat_ov_osm += 1
        elif r["fl_raw"] is not None and math.isfinite(r["fl_raw"]) and 1 <= int(round(r["fl_raw"])) <= 160:
            fl = int(round(r["fl_raw"]))
            h = round(fl * 3.2, 1)
            src = "ov_osm" if is_osm else "ov_shi"
            stat_ov_osm += 1

        # (2) 查重疊之 GBA/v2 建物（用於高度回填＋承接 t 廟宇與 bp 分段）
        best_gba = None
        best_inter = 0.0
        sum_inter = 0.0
        sum_hw = 0.0
        t_name = None
        bp_val = None

        if gba_tree is not None:
            for gi in gba_tree.query(g):
                gr = gba_all[gi]
                gg = gr["g"]
                if not g.intersects(gg):
                    continue
                ia = g.intersection(gg).area
                if ia <= 0:
                    continue
                sum_inter += ia
                gh = gr["props"].get("h")
                if gh and gh > 0:
                    sum_hw += ia * float(gh)
                if ia > best_inter:
                    best_inter = ia
                    best_gba = gr
                # 承接廟宇標記與 building:part 標記
                if gr["props"].get("t") and ia >= 0.45 * min(area, gg.area) and not t_name:
                    t_name = gr["props"]["t"]
                if gr["props"].get("bp") and ia >= 0.45 * min(area, gg.area):
                    bp_val = max(bp_val or 0, int(gr["props"]["bp"]))

        if h is None:
            min_match = max(12.0, 0.15 * area) if area >= 80.0 else 0.10 * area
            if sum_inter >= min_match and sum_hw > 0:
                h = round(max(3.0, min(550.0, sum_hw / sum_inter)), 1)
                if best_gba is not None and best_gba["props"].get("f"):
                    fl = best_gba["props"]["f"]
                if is_osm:
                    src = "ov_osm_gba"
                    stat_ov_osm_gba += 1
                else:
                    src = "ov_shi_gba"
                    stat_ov_shi_gba += 1
            else:
                h = round(_fallback_height(area, r["cls"], r["subtype"]), 1)
                src = "ov_est"
                stat_ov_est += 1

        props = {"h": h, "src": src}
        if fl is not None:
            props["f"] = fl
        if t_name:
            props["t"] = t_name
        if bp_val:
            props["bp"] = bp_val
        ov_out.append({"props": props, "g": g})

    # Priority 3：保留被（官方 ∪ Overture）覆蓋 < 10% 的 GBA 建物（缺漏補底）
    cover_geoms = off_geoms + ov_kept_geoms
    cover_tree = STRtree(cover_geoms) if cover_geoms else None
    gba_kept = []
    gba_dropped = 0
    for rec in gba_mine:
        if cover_tree is not None and _union_cover_ratio(rec["g"], cover_tree, cover_geoms) >= REPLACE_COVER:
            gba_dropped += 1
            continue
        gba_kept.append(rec)

    # 寫出 GeoJSONSeq（固定順序與唯一整數 id）
    base_id = (x * 4096 + y) * 1_000_000
    gba_kept.sort(key=lambda r: (round(r["g"].centroid.y, 1), round(r["g"].centroid.x, 1)))
    ov_out.sort(key=lambda r: (round(r["g"].centroid.y, 1), round(r["g"].centroid.x, 1)))
    official_mine.sort(key=lambda r: (round(r["g"].centroid.y, 1), round(r["g"].centroid.x, 1)))

    lines = []

    def emit(fid: int, props: dict, g_xy) -> None:
        g_ll = ll(g_xy)
        geom = mapping(g_ll)
        geom["coordinates"] = [[[round(c[0], 7), round(c[1], 7)] for c in ring] for ring in geom["coordinates"]]
        clean_p = {k: v for k, v in props.items() if v is not None}
        lines.append(json.dumps({"type": "Feature", "id": fid, "properties": clean_p, "geometry": geom},
                                ensure_ascii=False, separators=(",", ":")))

    for i, r in enumerate(gba_kept):
        emit(base_id + i, r["props"], r["g"])
    for i, r in enumerate(ov_out):
        emit(base_id + 400_000 + i, r["props"], r["g"])
    for i, r in enumerate(official_mine):
        emit(base_id + 500_000 + i, r["props"], r["g"])

    atomic_write(dst, "\n".join(lines) + ("\n" if lines else ""))
    info = {
        "buildings": len(lines),
        "official": len(official_mine),
        "ov_osm": stat_ov_osm,
        "ov_osm_gba": stat_ov_osm_gba,
        "ov_shi_gba": stat_ov_shi_gba,
        "ov_est": stat_ov_est,
        "gba_fallback": len(gba_kept),
        "gba_replaced": gba_dropped,
    }
    mark_done(dst, info)
    return info


def pack_v3(blocks: list[dict]) -> None:
    OUT_V3.mkdir(parents=True, exist_ok=True)
    TMP.mkdir(parents=True, exist_ok=True)
    files = [f"{V3_DIR.name}/b_{b['x']}_{b['y']}.geojsonl" for b in blocks]
    missing = [f for f in files if not is_done(WORK / f)]
    if missing:
        raise RuntimeError(f"尚缺 {len(missing)} 個區塊未完成")
    dst = OUT_V3 / "buildings_z14.pmtiles"
    part = f"{OUT_V3.name}/buildings_z14.part.pmtiles"
    attrib = (
        "Overture Maps Buildings 2026-11-18 (© OpenStreetMap contributors ODbL + Shi et al. 2023 CC BY 4.0) "
        "+ GlobalBuildingAtlas (TUM, CC BY-NC 4.0) "
        "+ 臺中市政府 臺中市建物圖(114年版)，政府資料開放授權條款-第1版"
    )
    log("tippecanoe 打包 buildings_z14.pmtiles (v3)...")
    t0 = time.time()
    cmd = [
        "tippecanoe", "-o", part, "-l", "buildings", "--no-clipping",
        "-n", "Taiwan diorama buildings v3 (Taichung official + Overture OSM/Shi + GBA heights)",
        "-A", attrib,
        "-y", "h", "-y", "f", "-y", "src", "-y", "t", "-y", "bp",
    ] + TIPPE_COMMON + files
    subprocess.run(cmd, cwd=WORK, check=True)
    os.replace(WORK / part, dst)
    totals = defaultdict(int)
    for b in blocks:
        d = json.loads(Path(str(V3_DIR / f"b_{b['x']}_{b['y']}.geojsonl") + ".done").read_text())
        for k, v in d.items():
            totals[k] += v
    info = dict(totals, n_blocks=len(blocks), bytes=dst.stat().st_size, release=OVERTURE_RELEASE, at=time.strftime("%Y-%m-%dT%H:%M:%S"))
    mark_done(dst, info)
    log(f"打包完成（{time.time() - t0:.1f}s，{dst.stat().st_size / 1e6:.1f} MB）：{json.dumps(dict(totals), ensure_ascii=False)}")


def main() -> None:
    ap = argparse.ArgumentParser(description="建置建物 v3（路線 A：臺中官方＋Overture 精細輪廓＋GBA 高度回填）")
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--blocks", help="只跑指定區塊（格式 x,y;x,y）")
    ap.add_argument("--no-pack", action="store_true")
    ap.add_argument("--cleanup-index", action="store_true", help="打包完成後清除 overture/by_x 分區索引以省空間")
    args = ap.parse_args()

    ensure_overture_parquet()
    ensure_partitioned()
    V3_DIR.mkdir(parents=True, exist_ok=True)
    blocks = json.loads(BLOCKS_JSON.read_text())

    if args.blocks:
        want = {tuple(map(int, s.split(","))) for s in args.blocks.split(";")}
        blocks = [b for b in blocks if (b["x"], b["y"]) in want]

    todo = [b for b in blocks if args.force or not is_done(V3_DIR / f"b_{b['x']}_{b['y']}.geojsonl")]
    log(f"v3 建物區塊：待跑 {len(todo)}／{len(blocks)}（{args.workers} 路平行）")
    t0 = time.time()
    if todo:
        done = 0
        with cf.ProcessPoolExecutor(max_workers=args.workers) as ex:
            futs = {ex.submit(process_block, b["x"], b["y"], args.force): b for b in todo}
            for fut in cf.as_completed(futs):
                fut.result()
                done += 1
                if done % 50 == 0 or done == len(todo):
                    log(f"  進度 {done}/{len(todo)}（{time.time() - t0:.1f}s）")

    if not args.no_pack and not args.blocks:
        pack_v3(blocks)
        if args.cleanup_index:
            for d in (OV_BY_X, V2_BY_X):
                if d.exists():
                    shutil.rmtree(d)
            log("已清除 overture/by_x 與 v2_by_x 分區暫存以節省磁碟空間")


if __name__ == "__main__":
    main()
