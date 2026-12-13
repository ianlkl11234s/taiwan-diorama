#!/usr/bin/env python3
"""實驗 1＋2：利用官方開放「門牌位置坐標」＋「臺北市建照套繪圖」補足建物高度、切分 GBA 糊塊與補齊空白／離島聚落。

測試三區（各 1.6–1.8 km）：
  1. 臺北信義／大安（25.0337°N, 121.5550°E）：建照套繪高度＋門牌樓層校準＋切糊塊＋補空白
  2. 高雄愛河灣／鹽埕（22.6205°N, 120.2855°E）：115 年門牌樓層校準（修 ov_est 與高樓）＋切糊塊＋補空白
  3. 澎湖馬公市中心（23.5685°N, 119.5680°E）：原本 0 棟 → 用門牌＋OSM 道路方向從零長出馬公港城！

輸出：
  - work/p1/exp_addr/buildings_exp_z14.pmtiles（僅含三區測試圖磚，供本機實機前後對照）
  - 完整量化統計（包含以臺北市建照套繪當真值驗證門牌樓層準確度！）
"""
from __future__ import annotations

import csv
import hashlib
import json
import math
import os
import re
import subprocess
import time
from collections import defaultdict
from pathlib import Path

import duckdb
import geopandas as gpd
import numpy as np
from pyproj import Transformer
from shapely import STRtree, wkb as swkb
from shapely import transform as stransform
from shapely.affinity import rotate
from shapely.geometry import MultiPoint, Point, Polygon, box, mapping
from shapely.ops import nearest_points, voronoi_diagram
from shapely.validation import make_valid

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / "work/p1"
EXP = WORK / "exp_addr"
V3_PM = WORK / "out_v3/buildings_z14.pmtiles"
OSM_PM = WORK / "out/osm_z14.pmtiles"

SPOTS = [
    {"id": "taipei_daan", "title": "臺北信義大安", "lon": 121.5550, "lat": 25.0337, "size_m": 1600,
     "addr_csv": EXP / "taipei_addr.csv", "addr_crs": "EPSG:3826", "permit_shp": EXP / "taipei_permit/taipei_1151005.shp"},
    {"id": "kaohsiung_pier2", "title": "高雄愛河灣・鹽埕", "lon": 120.2855, "lat": 22.6205, "size_m": 1800,
     "addr_csv": EXP / "kaohsiung_addr.csv", "addr_crs": "EPSG:3826", "permit_shp": None},
    {"id": "penghu_magong", "title": "澎湖馬公市中心", "lon": 119.5680, "lat": 23.5685, "size_m": 1600,
     "addr_csv": EXP / "penghu_addr.csv", "addr_crs": "EPSG:3825", "permit_shp": None},
]

# ---------- 中文／全形數字樓層解析 ----------
CN_DIG = {"零": 0, "〇": 0, "一": 1, "二": 2, "兩": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9}
FW_TRANS = str.maketrans("０１２３４５６７８９Ｆｆ", "0123456789Ff")


def parse_cn_int(s: str) -> int | None:
    s = s.strip()
    if not s:
        return None
    if s.isdigit():
        return int(s)
    total = 0
    cur = 0
    for ch in s:
        if ch in CN_DIG:
            cur = CN_DIG[ch]
        elif ch == "十":
            total += (cur if cur else 1) * 10
            cur = 0
        elif ch == "百":
            total += (cur if cur else 1) * 100
            cur = 0
        else:
            return None
    val = total + cur
    return val if val > 0 else None


FLOOR_RE = re.compile(r"([0-9一二兩三四五六七八九十百零〇]{1,4})\s*樓")


def parse_floor(num_str: str) -> int | None:
    if not num_str:
        return None
    s = num_str.translate(FW_TRANS)
    if "地下" in s or "B" in s.upper():
        return None
    m = FLOOR_RE.search(s)
    if not m:
        return None
    v = parse_cn_int(m.group(1))
    if v is not None and 1 <= v <= 120:
        return v
    return None


def parse_permit_floor(bud_floor, budatt_no) -> int | None:
    try:
        if bud_floor is not None and math.isfinite(float(bud_floor)) and float(bud_floor) > 0:
            v = int(round(float(bud_floor)))
            if 1 <= v <= 120:
                return v
    except Exception:
        pass
    if budatt_no:
        m = re.search(r"(\d+)\s*[Ff]", str(budatt_no))
        if m:
            v = int(m.group(1))
            if 1 <= v <= 120:
                return v
    return None


def local_srs(lon: float, lat: float) -> str:
    return f"+proj=tmerc +lat_0={lat:.6f} +lon_0={lon:.6f} +k=1 +x_0=0 +y_0=0 +ellps=WGS84 +units=m +no_defs"


def load_addresses_in_box(csv_path: Path, src_crs: str, srs: str, half_m: float):
    """載入測試框內（含 60 m 緩衝）的門牌並依 1 m 格彙整成獨特建築點位 {x, y, max_floor, units}。"""
    to_local = Transformer.from_crs(src_crs, srs, always_xy=True)
    to_src = Transformer.from_crs(srs, src_crs, always_xy=True)
    lim = half_m + 60.0
    xs0, ys0 = to_src.transform([-lim, lim, -lim, lim], [-lim, -lim, lim, lim])
    sx0, sx1 = min(xs0) - 50, max(xs0) + 50
    sy0, sy1 = min(ys0) - 50, max(ys0) + 50

    buckets = {}  # (ix, iy) -> [sum_x, sum_y, cnt, max_fl]
    raw_in = 0
    with csv_path.open("r", encoding="utf-8-sig", errors="ignore") as fh:
        r = csv.DictReader(fh)
        for row in r:
            try:
                rx = float(row["橫座標"])
                ry = float(row["縱座標"])
            except Exception:
                continue
            if not (sx0 <= rx <= sx1 and sy0 <= ry <= sy1):
                continue
            lx, ly = to_local.transform(rx, ry)
            if abs(lx) > lim or abs(ly) > lim:
                continue
            raw_in += 1
            fl = parse_floor(row.get("號") or "")
            key = (int(round(lx)), int(round(ly)))
            b = buckets.get(key)
            if b is None:
                buckets[key] = [lx, ly, 1, fl or 0]
            else:
                b[0] += lx
                b[1] += ly
                b[2] += 1
                if fl and fl > b[3]:
                    b[3] = fl

    pts = []
    for sx, sy, cnt, mfl in buckets.values():
        pts.append({"x": sx / cnt, "y": sy / cnt, "units": cnt, "max_floor": mfl if mfl > 0 else None, "pt": Point(sx / cnt, sy / cnt)})
    return pts, raw_in


def cluster_distinct_points(pts: list[dict], min_dist: float = 3.5) -> list[dict]:
    """將距離 < min_dist（同一棟大樓不同出入口／微抖門牌）聚成單一代表點，取最大樓層與總戶數。"""
    if not pts:
        return []
    # 戶數多／有高樓層的優先當核心
    ordered = sorted(pts, key=lambda p: (p["max_floor"] or 0, p["units"]), reverse=True)
    kept = []
    geoms = []
    for p in ordered:
        merged = False
        for k in kept:
            if math.hypot(p["x"] - k["x"], p["y"] - k["y"]) < min_dist:
                k["units"] += p["units"]
                if p["max_floor"] and (not k["max_floor"] or p["max_floor"] > k["max_floor"]):
                    k["max_floor"] = p["max_floor"]
                merged = True
                break
        if not merged:
            kept.append(dict(p))
            geoms.append(p["pt"])
    return kept


def load_v3_buildings(lon: float, lat: float, srs: str, half_m: float):
    dlat = (half_m + 120) / 110574.0
    dlon = (half_m + 120) / (111320.0 * math.cos(math.radians(lat)))
    to_3857 = Transformer.from_crs("EPSG:4326", "EPSG:3857", always_xy=True)
    x0, y0 = to_3857.transform(lon - dlon, lat - dlat)
    x1, y1 = to_3857.transform(lon + dlon, lat + dlat)

    con = duckdb.connect()
    con.execute("LOAD spatial;")
    rows = con.execute(f"""
        SELECT mvt_id, h, f, src, t, bp,
               ST_AsWKB(ST_Transform(geom, 'EPSG:3857', 'EPSG:4326', always_xy := true)) AS wkb
        FROM ST_Read('{V3_PM}', layer='buildings')
        WHERE ST_Intersects(geom, ST_MakeEnvelope({x0}, {y0}, {x1}, {y1}))
        QUALIFY ROW_NUMBER() OVER (PARTITION BY mvt_id) = 1
    """).fetchall()

    to_xy = Transformer.from_crs("EPSG:4326", srs, always_xy=True)
    def xy(g):
        return stransform(g, lambda c: np.column_stack(to_xy.transform(c[:, 0], c[:, 1])))

    blds = []
    for mid, h, fl, src, t_name, bp, wb in rows:
        g = xy(swkb.loads(bytes(wb)))
        if not g.is_valid:
            g = make_valid(g)
        polys = [p for p in (g.geoms if hasattr(g, "geoms") else [g]) if p.geom_type == "Polygon" and p.area >= 4.0]
        for p in polys:
            blds.append({
                "id": int(mid), "h": round(float(h), 1), "f": fl, "src": src or "gba",
                "t": t_name, "bp": bp, "g": p, "area": p.area,
            })
    return blds


def load_osm_roads(lon: float, lat: float, srs: str, half_m: float):
    dlat = (half_m + 120) / 110574.0
    dlon = (half_m + 120) / (111320.0 * math.cos(math.radians(lat)))
    to_3857 = Transformer.from_crs("EPSG:4326", "EPSG:3857", always_xy=True)
    x0, y0 = to_3857.transform(lon - dlon, lat - dlat)
    x1, y1 = to_3857.transform(lon + dlon, lat + dlat)

    con = duckdb.connect()
    con.execute("LOAD spatial;")
    rows = con.execute(f"""
        SELECT ST_AsWKB(ST_Transform(geom, 'EPSG:3857', 'EPSG:4326', always_xy := true)) AS wkb
        FROM ST_Read('{OSM_PM}', layer='roads')
        WHERE ST_Intersects(geom, ST_MakeEnvelope({x0}, {y0}, {x1}, {y1}))
    """).fetchall()

    to_xy = Transformer.from_crs("EPSG:4326", srs, always_xy=True)
    def xy(g):
        return stransform(g, lambda c: np.column_stack(to_xy.transform(c[:, 0], c[:, 1])))

    roads = []
    for (wb,) in rows:
        g = xy(swkb.loads(bytes(wb)))
        if g.geom_type == "LineString" and g.length >= 4.0:
            roads.append(g)
        elif hasattr(g, "geoms"):
            for sg in g.geoms:
                if sg.geom_type == "LineString" and sg.length >= 4.0:
                    roads.append(sg)
    return roads


def nearest_road_angle_deg(pt: Point, road_tree: STRtree | None, roads: list) -> float | None:
    if road_tree is None:
        return None
    best_d = 45.0
    best_ang = None
    for idx in road_tree.query(pt.buffer(45.0)):
        line = roads[idx]
        d = pt.distance(line)
        if d < best_d:
            s = line.project(pt)
            p1 = line.interpolate(max(0.0, s - 3.0))
            p2 = line.interpolate(min(line.length, s + 3.0))
            dx, dy = p2.x - p1.x, p2.y - p1.y
            if math.hypot(dx, dy) > 0.5:
                best_d = d
                best_ang = math.degrees(math.atan2(dy, dx))
    return best_ang


def run_spot(spot: dict) -> tuple[list[dict], dict]:
    t0 = time.time()
    lon, lat, size_m = spot["lon"], spot["lat"], spot["size_m"]
    half_m = size_m / 2.0
    srs = local_srs(lon, lat)
    to_ll = Transformer.from_crs(srs, "EPSG:4326", always_xy=True)

    def ll(g):
        return stransform(g, lambda c: np.column_stack(to_ll.transform(c[:, 0], c[:, 1])))

    blds = load_v3_buildings(lon, lat, srs, half_m)
    addr_pts, raw_addr_cnt = load_addresses_in_box(spot["addr_csv"], spot["addr_crs"], srs, half_m)
    roads = load_osm_roads(lon, lat, srs, half_m)
    road_tree = STRtree(roads) if roads else None
    road_buf = [r.buffer(2.4, cap_style="flat") for r in roads]
    road_buf_tree = STRtree(road_buf) if road_buf else None

    # 載入臺北市建照套繪圖（如有）
    permits = []
    if spot["permit_shp"] and spot["permit_shp"].exists():
        gdf = gpd.read_file(spot["permit_shp"]).to_crs(srs)
        bb = box(-half_m - 60, -half_m - 60, half_m + 60, half_m + 60)
        gdf = gdf[gdf.geometry.intersects(bb)]
        for _, row in gdf.iterrows():
            fl = parse_permit_floor(row.get("bud_floor"), row.get("budatt_no"))
            g = row.geometry
            if fl and g is not None and not g.is_empty:
                if not g.is_valid:
                    g = make_valid(g)
                permits.append({"fl": fl, "g": g})
    permit_geoms = [p["g"] for p in permits]
    permit_tree = STRtree(permit_geoms) if permit_geoms else None

    addr_geoms = [p["pt"] for p in addr_pts]
    addr_tree = STRtree(addr_geoms) if addr_geoms else None

    # ---- 驗證：以臺北市建照套繪為真值，檢驗門牌 max_floor 準確度 ----
    val_errs_v3 = []
    val_errs_addr = []

    # ---- 實驗 1：樓層高度校準（建照套繪 ＋ 門牌最高樓層） ----
    cnt_permit_fix = 0
    cnt_addr_fix = 0
    addr_deltas = []

    for b in blds:
        g = b["g"]
        old_h = b["h"]
        # 保護已有精確高度的知名超高樓地標（如 101、85 大樓）
        is_supertall = (b.get("bp") and b["bp"] >= 2) or (b["src"] == "ov_osm" and old_h >= 60.0)

        # (1a) 找重疊門牌最高樓層
        fl_addr = 0
        matched_pts = []
        if addr_tree is not None:
            for ai in addr_tree.query(g.buffer(2.2)):
                ap = addr_pts[ai]
                if g.buffer(2.2).contains(ap["pt"]):
                    matched_pts.append(ap)
                    if ap["max_floor"] and ap["max_floor"] > fl_addr:
                        fl_addr = ap["max_floor"]
        b["_addr_pts"] = matched_pts

        # (1b) 找重疊建照套繪最高樓層
        fl_permit = 0
        if permit_tree is not None:
            for pi in permit_tree.query(g):
                pg = permit_geoms[pi]
                if g.intersects(pg):
                    ia = g.intersection(pg).area
                    if ia >= 0.35 * min(g.area, pg.area):
                        fl_permit = max(fl_permit, permits[pi]["fl"])

        # 記錄真值對照誤差（同時有建照樓層與門牌樓層者）
        if fl_permit >= 2 and fl_addr >= 2 and not is_supertall:
            true_h = fl_permit * 3.2
            val_errs_v3.append(abs(old_h - true_h))
            val_errs_addr.append(abs(fl_addr * 3.2 - true_h))

        if is_supertall:
            continue

        # 高度校準優先序：臺北市建照套繪 > 門牌 max_floor（針對 ov_est 或明顯偏差的 GBA 高度）
        if fl_permit >= 2:
            new_h = round(fl_permit * 3.2, 1)
            if abs(new_h - old_h) >= 2.5:
                b["h"] = new_h
                b["f"] = fl_permit
                b["src"] = "exp_permit"
                cnt_permit_fix += 1
                addr_deltas.append(new_h - old_h)
        elif fl_addr >= 2:
            new_h = round(fl_addr * 3.2, 1)
            # ov_est 一律採門牌樓層；GBA 推估高度（ov_*_gba / gba / clsm）當 fl_addr >= 3 或比原高更高時採納
            if b["src"] == "ov_est" or (b["src"] != "ov_osm" and (fl_addr >= 3 or new_h > old_h + 2.0)):
                if abs(new_h - old_h) >= 2.0:
                    b["h"] = new_h
                    b["f"] = fl_addr
                    b["src"] = "exp_addr_h"
                    cnt_addr_fix += 1
                    addr_deltas.append(new_h - old_h)

    # ---- 實驗 2A：用門牌 Voronoi 切分殘留 GBA 大糊塊 ----
    final_blds = []
    cnt_voro_blobs = 0
    cnt_voro_pieces = 0

    for b in blds:
        is_gba_blob = (not b["src"].startswith(("tc114", "ov_", "exp_permit"))) and b["area"] >= 320.0
        if is_gba_blob:
            distinct = cluster_distinct_points(b["_addr_pts"], 3.8)
            if len(distinct) >= 3:
                try:
                    mp = MultiPoint([p["pt"] for p in distinct])
                    vd = voronoi_diagram(mp, envelope=b["g"].envelope.buffer(30.0))
                    pieces = []
                    for cell in vd.geoms:
                        sub = b["g"].intersection(cell)
                        if sub.is_empty:
                            continue
                        sub = sub.buffer(-0.18, join_style="mitre")
                        polys = [p for p in (sub.geoms if hasattr(sub, "geoms") else [sub]) if p.geom_type == "Polygon" and p.area >= 12.0]
                        for sp in polys:
                            # 對應此切片自己的門牌樓層
                            sfl = 0
                            for dp in distinct:
                                if cell.contains(dp["pt"]) and dp["max_floor"]:
                                    sfl = max(sfl, dp["max_floor"])
                            sh = round(sfl * 3.2, 1) if sfl >= 2 else b["h"]
                            pieces.append({
                                "h": sh, "f": sfl if sfl >= 2 else b["f"], "src": "exp_voro",
                                "t": b.get("t"), "bp": None, "g": sp, "area": sp.area,
                            })
                    if len(pieces) >= 2:
                        cnt_voro_blobs += 1
                        cnt_voro_pieces += len(pieces)
                        final_blds.extend(pieces)
                        continue
                except Exception:
                    pass
        final_blds.append(b)

    # ---- 實驗 2B：空白門牌點補齊示意街屋（含解鎖澎湖馬公！） ----
    exist_geoms = [b["g"] for b in final_blds]
    exist_tree = STRtree(exist_geoms) if exist_geoms else None
    distinct_all = cluster_distinct_points(addr_pts, 4.2)

    uncovered = []
    for p in distinct_all:
        if abs(p["x"]) > half_m + 30 or abs(p["y"]) > half_m + 30:
            continue
        if exist_tree is not None:
            hit = False
            for ei in exist_tree.query(p["pt"].buffer(4.5)):
                if exist_geoms[ei].distance(p["pt"]) < 4.0:
                    hit = True
                    break
            if hit:
                continue
        uncovered.append(p)

    # 計算每個未覆蓋門牌到最近鄰門牌的距離，決定合理面寬避免互相撞疊
    unc_pts = [p["pt"] for p in uncovered]
    unc_tree = STRtree(unc_pts) if unc_pts else None
    synth_geoms = []
    synth_tree_list = []
    cnt_synth = 0
    cnt_synth_fl = 0

    # 高樓先放、再放透天，確保大社區大樓優先佔合理 footprint
    uncovered.sort(key=lambda p: (p["max_floor"] or 0, p["units"]), reverse=True)
    for idx, p in enumerate(uncovered):
        # 找最近鄰門牌距離與方向
        nn_d = 14.0
        nn_ang = None
        if unc_tree is not None:
            for j in unc_tree.query(p["pt"].buffer(28.0)):
                oj = uncovered[j]
                d = math.hypot(oj["x"] - p["x"], oj["y"] - p["y"])
                if 1.0 < d < nn_d:
                    nn_d = d
                    nn_ang = math.degrees(math.atan2(oj["y"] - p["y"], oj["x"] - p["x"]))

        ang = nearest_road_angle_deg(p["pt"], road_tree, roads)
        if ang is None:
            ang = nn_ang if nn_ang is not None else 0.0

        fl = p["max_floor"]
        if fl and fl >= 6:
            w_m = min(18.0, max(10.0, nn_d * 0.85))
            d_m = min(16.0, max(10.0, w_m * 0.92))
        elif fl and fl >= 3:
            w_m = min(13.0, max(6.5, nn_d * 0.84))
            d_m = min(13.0, max(8.5, w_m * 1.15))
        else:
            w_m = min(10.5, max(4.6, nn_d * 0.84))
            d_m = min(12.5, max(7.2, w_m * 1.32))

        rect = box(p["x"] - w_m / 2, p["y"] - d_m / 2, p["x"] + w_m / 2, p["y"] + d_m / 2)
        poly = rotate(rect, ang, origin=(p["x"], p["y"]))

        # 裁掉與道路重疊處（建物不壓到馬路上）
        if road_buf_tree is not None:
            for ri in road_buf_tree.query(poly):
                rb = road_buf[ri]
                if poly.intersects(rb):
                    poly = poly.difference(rb)
                    if poly.is_empty:
                        break
        # 裁掉與既有建物重疊處
        if not poly.is_empty and exist_tree is not None:
            for ei in exist_tree.query(poly):
                eg = exist_geoms[ei]
                if poly.intersects(eg):
                    poly = poly.difference(eg.buffer(0.25))
                    if poly.is_empty:
                        break
        # 裁掉與已生成示意屋的重疊處（留 0.25 m 縫隙）
        if not poly.is_empty and synth_geoms:
            for sg in synth_geoms:
                if poly.bounds[0] > sg.bounds[2] + 0.3 or poly.bounds[2] < sg.bounds[0] - 0.3 or poly.bounds[1] > sg.bounds[3] + 0.3 or poly.bounds[3] < sg.bounds[1] - 0.3:
                    continue
                if poly.intersects(sg):
                    poly = poly.difference(sg.buffer(0.25))
                    if poly.is_empty:
                        break

        if poly.is_empty:
            continue
        parts = [g for g in (poly.geoms if hasattr(poly, "geoms") else [poly]) if g.geom_type == "Polygon" and g.area >= 14.0]
        if not parts:
            continue
        best_p = max(parts, key=lambda g: g.area)
        synth_geoms.append(best_p)

        if fl and fl >= 2:
            h_val = round(fl * 3.2, 1)
            f_val = fl
            cnt_synth_fl += 1
        else:
            # 典型臺灣／離島透天 2–3 層（確定性微起伏避免整排死平）
            h_seed = int(hashlib.md5(f"{p['x']:.1f},{p['y']:.1f}".encode()).hexdigest()[:4], 16) / 65535.0
            h_val = round(6.8 + h_seed * 3.4, 1)
            f_val = 2 if h_val < 8.2 else 3

        final_blds.append({
            "h": h_val, "f": f_val, "src": "exp_addr",
            "t": None, "bp": None, "g": best_p, "area": best_p.area,
        })
        cnt_synth += 1

    # 輸出 GeoJSON features（WGS84）
    out_feats = []
    base_id = (abs(hash(spot["id"])) % 9000 + 1000) * 1_000_000
    for i, b in enumerate(final_blds):
        g_ll = ll(b["g"])
        geom = mapping(g_ll)
        geom["coordinates"] = [[[round(c[0], 7), round(c[1], 7)] for c in ring] for ring in geom["coordinates"]]
        props = {"h": b["h"], "src": b["src"]}
        if b.get("f") is not None:
            props["f"] = b["f"]
        if b.get("t"):
            props["t"] = b["t"]
        if b.get("bp"):
            props["bp"] = b["bp"]
        out_feats.append({"type": "Feature", "id": base_id + i, "properties": props, "geometry": geom})

    stats = {
        "spot": spot["id"],
        "title": spot["title"],
        "v3_buildings": len(blds),
        "exp_buildings": len(final_blds),
        "raw_addr_rows": raw_addr_cnt,
        "unique_addr_pts": len(addr_pts),
        "permit_height_fixed": cnt_permit_fix,
        "addr_height_fixed": cnt_addr_fix,
        "median_abs_delta_m": round(float(np.median(np.abs(addr_deltas))), 1) if addr_deltas else 0.0,
        "voro_blobs_split": cnt_voro_blobs,
        "voro_pieces_created": cnt_voro_pieces,
        "synth_missing_added": cnt_synth,
        "synth_with_real_floor": cnt_synth_fl,
        "permit_val_n": len(val_errs_v3),
        "permit_val_mae_v3_m": round(float(np.mean(val_errs_v3)), 1) if val_errs_v3 else None,
        "permit_val_mae_addr_m": round(float(np.mean(val_errs_addr)), 1) if val_errs_addr else None,
        "sec": round(time.time() - t0, 1),
    }
    return out_feats, stats


def main() -> None:
    all_feats = []
    all_stats = []
    for sp in SPOTS:
        feats, st = run_spot(sp)
        all_feats.extend(feats)
        all_stats.append(st)
        print(json.dumps(st, ensure_ascii=False), flush=True)

    gj = EXP / "buildings_exp.geojsonl"
    with gj.open("w", encoding="utf-8") as fh:
        for f in all_feats:
            fh.write(json.dumps(f, ensure_ascii=False, separators=(",", ":")) + "\n")

    pm = EXP / "buildings_exp_z14.pmtiles"
    cmd = [
        "tippecanoe", "-o", str(pm.relative_to(WORK)), "-l", "buildings", "--no-clipping",
        "-z", "14", "-Z", "14", "-d", "14", "--no-feature-limit", "--no-tile-size-limit",
        "--no-line-simplification", "--no-tiny-polygon-reduction", "--no-simplification-of-shared-nodes",
        "--force", "-t", "tmp", "-y", "h", "-y", "f", "-y", "src", "-y", "t", "-y", "bp",
        str(gj.relative_to(WORK)),
    ]
    subprocess.run(cmd, cwd=WORK, check=True)
    gj.unlink(missing_ok=True)
    print(f"\nPACKED: {pm} ({pm.stat().st_size / 1e6:.2f} MB)")
    (EXP / "stats.json").write_text(json.dumps(all_stats, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
