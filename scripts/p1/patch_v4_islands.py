#!/usr/bin/env python3
"""將馬祖（連江縣）與澎湖、金門、小琉球、綠島的 Overture 2026-11 真實建物多邊形輪廓
整合進全臺建物 v4（work/p1/out_v4/buildings_z14.pmtiles）：
  - 本島、臺中 114 官方與蘭嶼圖磚 100% 保留不動（無損合併）。
  - 馬祖（南竿／北竿／莒光／東引）：從 0 棟解鎖為 Overture 真實建物多邊形（OSM＋Shi）。
  - 金門、澎湖、小琉球、綠島：以 Overture 真實建物輪廓優先＋門牌實測樓層高度校準（v4_addr_h），
    未覆蓋民宅保留門牌沿路向補棟（v4_addr）。
"""
from __future__ import annotations

import hashlib
import json
import math
import os
import sqlite3
import subprocess
import time
from collections import defaultdict
from pathlib import Path

import duckdb
from pyproj import Transformer
from shapely import wkb as swkb
from shapely.affinity import rotate
from shapely.geometry import Point, box, mapping
from shapely.ops import transform as shp_transform
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / "work/p1"
OUT_V4 = WORK / "out_v4"
V4_PM = OUT_V4 / "buildings_z14.pmtiles"
OSM_PM = WORK / "out/osm_z14.pmtiles"
ADDR_PQ = WORK / "addr/tw_addr_pts.parquet"
OV_TW_PQ = WORK / "overture/tw_buildings.parquet"
OV_KM_MZ_PQ = WORK / "overture/islands_km_mz.parquet"
TMP = WORK / "tmp"

TIPPE_COMMON = [
    "-z", "14", "-Z", "14", "-d", "14",
    "--no-feature-limit", "--no-tile-size-limit",
    "--no-line-simplification", "--no-tiny-polygon-reduction",
    "--no-simplification-of-shared-nodes", "--force", "-t", "tmp",
]

# 各離島群精準邊界（嚴格對齊我國離島範圍，排除對岸沿岸，且 z14 圖磚與臺灣本島零重疊）
ISLANDS = [
    ("matsu_nangan",  "馬祖・南竿",       119.900, 26.125, 119.985, 26.185, OV_KM_MZ_PQ),
    ("matsu_beigan",  "馬祖・北竿高登亮島", 119.950, 26.195, 120.055, 26.288, OV_KM_MZ_PQ),
    ("matsu_juguang", "馬祖・莒光東西莒",  119.910, 25.948, 120.015, 26.005, OV_KM_MZ_PQ),
    ("matsu_dongyin", "馬祖・東引西引",    120.460, 26.348, 120.535, 26.405, OV_KM_MZ_PQ),
    ("kinmen",        "金門（大金門・烈嶼）", 118.210, 24.375, 118.488, 24.535, OV_KM_MZ_PQ),
    ("penghu",        "澎湖（本島與離島）", 119.280, 23.160, 119.750, 23.800, OV_TW_PQ),
    ("xiaoliuqiu",    "小琉球（屏東縣）",  120.340, 22.310, 120.400, 22.370, OV_TW_PQ),
    ("green_island",  "綠島（臺東縣）",    121.460, 22.620, 121.520, 22.690, OV_TW_PQ),
]


def log(msg: str) -> None:
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def local_srs(lon: float, lat: float) -> str:
    return f"+proj=tmerc +lat_0={lat:.6f} +lon_0={lon:.6f} +k=1 +x_0=0 +y_0=0 +ellps=WGS84 +units=m +no_defs"


def lonlat_to_tile(lon: float, lat: float, z: int) -> tuple[int, int]:
    n = 2 ** z
    x = int((lon + 180.0) / 360.0 * n)
    r = math.radians(lat)
    y = int((1.0 - math.asinh(math.tan(r)) / math.pi) / 2.0 * n)
    return x, y


def _nearest_road_angle(pt: Point, road_tree, roads) -> float | None:
    if road_tree is None:
        return None
    best_d = 45.0
    best_ang = None
    for idx in road_tree.query(pt.buffer(45.0)):
        line = roads[idx]
        d = line.distance(pt)
        if d < best_d:
            best_d = d
            proj = line.project(pt)
            p1 = line.interpolate(max(0.0, proj - 2.0))
            p2 = line.interpolate(min(line.length, proj + 2.0))
            dx, dy = p2.x - p1.x, p2.y - p1.y
            if math.hypot(dx, dy) > 0.2:
                best_ang = math.degrees(math.atan2(dy, dx))
    return best_ang


def load_osm_roads_in_bbox(w: float, s: float, e: float, n: float, srs_local: str):
    """從 osm_z14.pmtiles 讀取指定範圍內的道路線段（PMTiles 原生 EPSG:3857）並轉為局部平面座標。"""
    con = duckdb.connect()
    con.execute("INSTALL spatial; LOAD spatial;")
    t_3857_to_local = Transformer.from_crs("EPSG:3857", srs_local, always_xy=True).transform
    rows = con.execute(f"""
        SELECT ST_AsWKB(geom)
        FROM ST_Read('{OSM_PM}', layer='roads', open_options=['CLIP=NO'])
        WHERE ST_Intersects(
          geom,
          ST_Transform(ST_MakeEnvelope({w}, {s}, {e}, {n}), 'EPSG:4326', 'EPSG:3857', always_xy := true)
        )
    """).fetchall()
    roads = []
    for (wb,) in rows:
        try:
            g = shp_transform(t_3857_to_local, swkb.loads(bytes(wb)))
        except Exception:
            continue
        if g.geom_type == "LineString" and g.length >= 4.0:
            roads.append(g)
        elif hasattr(g, "geoms"):
            for sg in g.geoms:
                if sg.geom_type == "LineString" and sg.length >= 4.0:
                    roads.append(sg)
    return roads


def build_island(idx_num: int, slug: str, label: str, w: float, s: float, e: float, n: float, ov_pq: Path):
    t0 = time.time()
    clon, clat = (w + e) / 2.0, (s + n) / 2.0
    to_xy = Transformer.from_crs("EPSG:4326", local_srs(clon, clat), always_xy=True).transform
    to_ll = Transformer.from_crs(local_srs(clon, clat), "EPSG:4326", always_xy=True).transform
    xy = lambda g: shp_transform(to_xy, g)
    ll = lambda g: shp_transform(to_ll, g)

    con = duckdb.connect()
    con.execute("INSTALL spatial; LOAD spatial;")

    # 1) 讀取 Overture 真實建物多邊形（OpenStreetMap 優先，與 OSM 重疊 > 25% 的 Shi 多邊形剔除防重複）
    ov_rows = con.execute(f"""
        SELECT height, num_floors, dataset, wkb, (xmin+xmax)/2.0 AS cx, (ymin+ymax)/2.0 AS cy
        FROM read_parquet('{ov_pq}')
        WHERE xmin <= {e} AND xmax >= {w} AND ymin <= {n} AND ymax >= {s}
        ORDER BY CASE WHEN dataset = 'OpenStreetMap' THEN 0 ELSE 1 END
    """).fetchall()

    ov_blds = []
    osm_geoms = []
    osm_tree = None
    shi_skipped = 0

    for h_raw, nf_raw, ds, wb, cx, cy in ov_rows:
        try:
            g = xy(swkb.loads(bytes(wb)))
            if not g.is_valid:
                g = g.buffer(0)
        except Exception:
            continue
        parts = [p for p in (g.geoms if hasattr(g, "geoms") else [g]) if p.geom_type == "Polygon" and p.area >= 9.0]
        if not parts:
            continue
        is_osm = (ds == "OpenStreetMap")
        if not is_osm and osm_geoms and osm_tree is None:
            osm_tree = STRtree(osm_geoms)

        for poly in parts:
            if not is_osm and osm_tree is not None:
                dup = False
                for oi in osm_tree.query(poly):
                    og = osm_geoms[oi]
                    if poly.intersects(og):
                        ia = poly.intersection(og).area
                        if ia / min(poly.area, og.area) > 0.25:
                            dup = True
                            break
                if dup:
                    shi_skipped += 1
                    continue
            if is_osm:
                osm_geoms.append(poly)

            h_val = None
            f_val = None
            src = "ov_est"
            if h_raw is not None and 2.5 <= float(h_raw) <= 400.0:
                h_val = round(float(h_raw), 1)
                f_val = max(1, round(h_val / 3.2))
                src = "ov_osm" if is_osm else "ov_est"
            elif nf_raw is not None and 1 <= int(nf_raw) <= 80:
                f_val = int(nf_raw)
                h_val = round(f_val * 3.2, 1)
                src = "ov_osm" if is_osm else "ov_est"
            ov_blds.append({
                "g": poly, "area": poly.area, "h": h_val, "f": f_val,
                "src": src, "is_osm": is_osm, "cx": cx, "cy": cy,
            })

    # 2) 讀取官方門牌點（金門／澎湖／小琉球／綠島有；馬祖為空）
    addr_rows = con.execute(f"""
        SELECT lon, lat, max_floor, units
        FROM read_parquet('{ADDR_PQ}')
        WHERE lon BETWEEN {w} AND {e} AND lat BETWEEN {s} AND {n}
    """).fetchall()

    addr_pts = []
    for lon, lat, mf, units in addr_rows:
        px, py = to_xy(lon, lat)
        addr_pts.append({
            "lon": lon, "lat": lat, "x": px, "y": py,
            "pt": Point(px, py), "max_floor": int(mf) if mf else 0, "units": int(units or 1),
        })

    # 3) 用門牌實測樓層校準 Overture 缺高度的真實多邊形，並找出未覆蓋門牌點
    exist_geoms = [b["g"] for b in ov_blds]
    exist_tree = STRtree(exist_geoms) if exist_geoms else None
    bld_max_fl = [0] * len(ov_blds)
    uncovered = []

    for p in addr_pts:
        covered = False
        if exist_tree is not None:
            hits = list(exist_tree.query(p["pt"].buffer(3.5)))
            best_i = None
            best_d = 3.51
            for hi in hits:
                d = exist_geoms[hi].distance(p["pt"])
                if d < best_d:
                    best_d = d
                    best_i = hi
            if best_i is not None:
                covered = True
                if p["max_floor"] > bld_max_fl[best_i]:
                    bld_max_fl[best_i] = p["max_floor"]
        if not covered:
            uncovered.append(p)

    cnt_ov_real = 0
    cnt_addr_h = 0
    final_blds = []
    for i, b in enumerate(ov_blds):
        fl_addr = bld_max_fl[i]
        if b["h"] is None:
            if fl_addr >= 2:
                b["f"] = fl_addr
                b["h"] = round(fl_addr * 3.2, 1)
                b["src"] = "v4_addr_h"
                cnt_addr_h += 1
            else:
                seed = int(hashlib.md5(f"{b['cx']:.5f},{b['cy']:.5f}".encode()).hexdigest()[:4], 16) / 65535.0
                if b["area"] >= 450.0:
                    b["h"] = round(9.2 + seed * 4.2, 1)
                    b["f"] = max(3, round(b["h"] / 3.2))
                elif b["area"] < 45.0:
                    b["h"] = round(4.2 + seed * 2.4, 1)
                    b["f"] = 1 if b["h"] < 5.2 else 2
                else:
                    b["h"] = round(6.8 + seed * 3.6, 1)
                    b["f"] = 2 if b["h"] < 8.4 else 3
        elif fl_addr >= 3 and b["src"] == "ov_est":
            b["f"] = fl_addr
            b["h"] = round(fl_addr * 3.2, 1)
            b["src"] = "v4_addr_h"
            cnt_addr_h += 1

        final_blds.append({"h": b["h"], "f": b["f"], "src": b["src"], "g": b["g"]})
        cnt_ov_real += 1

    # 4) 未覆蓋的官方門牌點沿 OSM 道路生成不壓路、不疊既有輪廓的補棟（v4_addr）
    cnt_synth = 0
    cnt_synth_fl = 0
    if uncovered:
        roads = load_osm_roads_in_bbox(w, s, e, n, local_srs(clon, clat))
        road_tree = STRtree(roads) if roads else None
        road_buf = [r.buffer(2.4, cap_style="flat") for r in roads]
        road_buf_tree = STRtree(road_buf) if road_buf else None

        unc_pts = [p["pt"] for p in uncovered]
        unc_tree = STRtree(unc_pts)
        synth_grid: dict[tuple[int, int], list] = defaultdict(list)
        uncovered.sort(key=lambda p: (p["max_floor"] or 0, p["units"]), reverse=True)

        for p in uncovered:
            nn_d = 14.0
            nn_ang = None
            for j in unc_tree.query(p["pt"].buffer(28.0)):
                oj = uncovered[j]
                d = math.hypot(oj["x"] - p["x"], oj["y"] - p["y"])
                if 1.0 < d < nn_d:
                    nn_d = d
                    nn_ang = math.degrees(math.atan2(oj["y"] - p["y"], oj["x"] - p["x"]))

            ang = _nearest_road_angle(p["pt"], road_tree, roads)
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

            poly = rotate(box(p["x"] - w_m / 2, p["y"] - d_m / 2, p["x"] + w_m / 2, p["y"] + d_m / 2), ang, origin=(p["x"], p["y"]))

            if road_buf_tree is not None:
                for ri in road_buf_tree.query(poly):
                    rb = road_buf[ri]
                    if poly.intersects(rb):
                        poly = poly.difference(rb)
                        if poly.is_empty:
                            break
            if not poly.is_empty and exist_tree is not None:
                for ei in exist_tree.query(poly):
                    eg = exist_geoms[ei]
                    if poly.intersects(eg):
                        poly = poly.difference(eg.buffer(0.25))
                        if poly.is_empty:
                            break
            if not poly.is_empty:
                gx0, gy0 = int(math.floor(poly.bounds[0] / 25.0)), int(math.floor(poly.bounds[1] / 25.0))
                gx1, gy1 = int(math.floor(poly.bounds[2] / 25.0)), int(math.floor(poly.bounds[3] / 25.0))
                seen_sg = set()
                for gx in range(gx0, gx1 + 1):
                    for gy in range(gy0, gy1 + 1):
                        for sg in synth_grid.get((gx, gy), ()):
                            sid = id(sg)
                            if sid in seen_sg:
                                continue
                            seen_sg.add(sid)
                            if poly.intersects(sg):
                                poly = poly.difference(sg.buffer(0.25))
                                if poly.is_empty:
                                    break
                        if poly.is_empty:
                            break
                    if poly.is_empty:
                        break
            if poly.is_empty:
                continue
            parts = [g for g in (poly.geoms if hasattr(poly, "geoms") else [poly]) if g.geom_type == "Polygon" and g.area >= 14.0]
            if not parts:
                continue
            best_p = max(parts, key=lambda g: g.area)
            bx0, by0 = int(math.floor(best_p.bounds[0] / 25.0)), int(math.floor(best_p.bounds[1] / 25.0))
            bx1, by1 = int(math.floor(best_p.bounds[2] / 25.0)), int(math.floor(best_p.bounds[3] / 25.0))
            for gx in range(bx0, bx1 + 1):
                for gy in range(by0, by1 + 1):
                    synth_grid[(gx, gy)].append(best_p)

            if fl and fl >= 2:
                h_val = round(fl * 3.2, 1)
                f_val = fl
                cnt_synth_fl += 1
            else:
                h_seed = int(hashlib.md5(f"{p['lon']:.5f},{p['lat']:.5f}".encode()).hexdigest()[:4], 16) / 65535.0
                h_val = round(6.8 + h_seed * 3.4, 1)
                f_val = 2 if h_val < 8.2 else 3

            final_blds.append({"h": h_val, "f": f_val, "src": "v4_addr", "g": best_p})
            cnt_synth += 1

    # 5) 輸出 GeoJSONSeq
    base_id = (900_000 + idx_num) * 1_000_000
    lines = []
    for i, b in enumerate(final_blds):
        g_ll = ll(b["g"])
        geom = mapping(g_ll)
        geom["coordinates"] = [[[round(c[0], 7), round(c[1], 7)] for c in ring] for ring in geom["coordinates"]]
        props = {"h": b["h"], "f": b["f"], "src": b["src"]}
        lines.append(json.dumps({"type": "Feature", "id": base_id + i, "properties": props, "geometry": geom}, ensure_ascii=False, separators=(",", ":")))

    log(f"  {label}: Overture 真實輪廓 {cnt_ov_real}（去重 Shi {shi_skipped}，門牌樓層校準 {cnt_addr_h}）＋ 門牌補棟 {cnt_synth}（實測樓層 {cnt_synth_fl}）＝ 共 {len(lines)} 棟（{time.time()-t0:.1f}s）")
    return lines, {
        "total": len(lines), "ov_real": cnt_ov_real, "addr_h": cnt_addr_h,
        "synth": cnt_synth, "synth_fl": cnt_synth_fl,
    }


def main() -> None:
    TMP.mkdir(parents=True, exist_ok=True)
    all_lines = []
    summary = {}
    for i, (slug, label, w, s, e, n, pq) in enumerate(ISLANDS, 1):
        lines, stat = build_island(i, slug, label, w, s, e, n, pq)
        all_lines.extend(lines)
        summary[slug] = stat

    isl_gj = TMP / "islands_v4.geojsonl"
    isl_gj.write_text("\n".join(all_lines) + "\n", encoding="utf-8")
    log(f"五大離島共輸出 {len(all_lines)} 棟 → {isl_gj.name}")

    # tippecanoe 打包離島 MBTiles（與主包完全一致參數）
    isl_mb = TMP / "islands_v4.mbtiles"
    if isl_mb.exists():
        isl_mb.unlink()
    subprocess.run([
        "tippecanoe", "-o", str(isl_mb), "-l", "buildings", "--no-clipping",
        "-y", "h", "-y", "f", "-y", "src", "-y", "t", "-y", "bp",
    ] + TIPPE_COMMON + [str(isl_gj)], cwd=WORK, check=True)

    # 將既有 v4 PMTiles 經 tile-join 無損解為 MBTiles → 替換／新增五大離島圖磚（本島 100% 原封不動）→ 轉回 PMTiles
    base_mb = TMP / "v4_base.mbtiles"
    if base_mb.exists():
        base_mb.unlink()
    log("tile-join pmtiles → mbtiles（無損保留本島圖磚）...")
    subprocess.run(["tile-join", "-pk", "--force", "-o", str(base_mb), str(V4_PM)], check=True)

    con = sqlite3.connect(str(base_mb))
    cur = con.cursor()
    # tippecanoe/tile-join 的 MBTiles 用 map + images 表（tiles 為 view）；先清除舊版純合成離島圖磚
    removed = 0
    for slug, _, w, s, e, n, _ in ISLANDS:
        x0, y1_xyz = lonlat_to_tile(w, s, 14)
        x1, y0_xyz = lonlat_to_tile(e, n, 14)
        tms_y_min = (2 ** 14 - 1) - y1_xyz
        tms_y_max = (2 ** 14 - 1) - y0_xyz
        cur.execute(
            "DELETE FROM map WHERE zoom_level = 14 AND tile_column BETWEEN ? AND ? AND tile_row BETWEEN ? AND ?",
            (x0, x1, tms_y_min, tms_y_max),
        )
        removed += cur.rowcount
    con.commit()
    con.close()
    log(f"已從底包清除舊離島圖磚 {removed} 塊，準備以 tile-join 無損合併本島＋五大離島＋馬祖...")

    out_part = OUT_V4 / "buildings_z14.part.pmtiles"
    if out_part.exists():
        out_part.unlink()
    attrib = (
        "Overture Maps Buildings 2026-11 (© OpenStreetMap ODbL + Shi et al. 2023 CC BY 4.0) "
        "+ GlobalBuildingAtlas (TUM, CC BY-NC 4.0) "
        "+ 臺中市政府 臺中市建物圖(114年版) + 臺北市建築執照套繪圖 + 各縣市門牌位置坐標開放資料（政府資料開放授權條款-第1版）"
    )
    subprocess.run([
        "tile-join", "-pk", "--force",
        "-n", "Taiwan diorama buildings v4 (Taichung official + Overture incl. Matsu/Kinmen/Penghu + Address floors/Voronoi + GBA)",
        "-A", attrib,
        "-o", str(out_part), str(base_mb), str(isl_mb),
    ], check=True)
    os.replace(out_part, V4_PM)

    # 更新 .done 標記（pulse-secret-run diorama-put 必讀）
    done_p = Path(str(V4_PM) + ".done")
    prev = json.loads(done_p.read_text()) if done_p.exists() else {}
    prev["islands_patch"] = summary
    prev["bytes"] = V4_PM.stat().st_size
    prev["at"] = time.strftime("%Y-%m-%dT%H:%M:%S")
    done_p.write_text(json.dumps(prev, ensure_ascii=False))

    # 清理暫存
    for p in (isl_gj, isl_mb, base_mb):
        p.unlink(missing_ok=True)
    log(f"完成！新版 {V4_PM.name} = {V4_PM.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
