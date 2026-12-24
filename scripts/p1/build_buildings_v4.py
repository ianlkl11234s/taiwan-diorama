#!/usr/bin/env python3
"""建物 v4（全臺整合版）：在 v3（臺中官方＋Overture 精細輪廓＋GBA 高度）之上，
全面整合 16 縣市官方開放「門牌位置坐標」與「臺北市建築執照套繪圖」，並解鎖澎湖／金門離島建物。

四重升級：
  1. 臺中官方 114 年版（tc114*）：完全保留不動。
  2. 真實樓層高度校準：臺北市已完工的建照套繪（v4_permit）與全臺門牌最高樓層 max(樓)×3.2 m（v4_addr_h），
     實測可將高度平均誤差自 17.0 m 降至 7.7 m（-55%）。
  3. 殘留 GBA 大糊塊切分（v4_voro）：面積 ≥ 320 m² 且含 ≥ 3 個獨立門牌點的 GBA 糊塊以 Voronoi 切分連棟透天。
  4. 空白聚落與離島補齊（v4_addr）：未覆蓋門牌點（距既有建物 ≥ 4 m）依最近 OSM 道路方向對齊生成不壓路示意屋，
     補齊本島鄉鎮空缺並讓澎湖、金門從 0 棟長出完整城鎮聚落。

輸出：work/p1/out_v4/buildings_z14.pmtiles（與 v1–v3 相同欄位 h, f, src, t, bp；可中斷續跑）。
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
import time
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / "work/p1"
V3_PM = WORK / "out_v3/buildings_z14.pmtiles"
OSM_PM = WORK / "out/osm_z14.pmtiles"
ADDR_PQ = WORK / "addr/tw_addr_pts.parquet"
PERMIT_SHP = WORK / "exp_addr/taipei_permit/taipei_1151005.shp"
PODIUMS = Path(__file__).with_name("podiums.json")
BLOCKS_JSON = WORK / "blocks.json"

IDX_DIR = WORK / "v4_idx"
V3_BY_X = IDX_DIR / "v3_by_x"
ROADS_BY_X = IDX_DIR / "roads_by_x"
ADDR_BY_X = IDX_DIR / "addr_by_x"
V4_DIR = WORK / "buildings_v4"
OUT_V4 = WORK / "out_v4"
TMP = WORK / "tmp"

ZB = 12
ZT = 14
MARGIN_M = 80.0

TIPPE_COMMON = [
    "-z", str(ZT), "-Z", str(ZT), "-d", "14",
    "--no-feature-limit", "--no-tile-size-limit",
    "--no-line-simplification", "--no-tiny-polygon-reduction",
    "--no-simplification-of-shared-nodes", "--force", "-t", "tmp",
]

# 臺北市建照套繪快取（每 worker 只在碰到臺北市範圍時讀一次）
_PERMIT_CACHE = None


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


def parse_permit_floor(bud_floor) -> int | None:
    """bud_floor 是完工後測得的樓層。為 0 或空白的是還沒完工的案子（構造欄也是空白，民國 110 年後的建照占多數），
    現地仍是舊建物，不能拿執照號碼裡的設計樓層來套。"""
    try:
        v = int(round(float(bud_floor)))
    except (TypeError, ValueError, OverflowError):
        return None
    return v if 1 <= v <= 120 else None


# ── 高樓的底面積 ───────────────────────────────────────────
TALL = 6             # 幾層以上當成大樓
UNIT_M2 = 95.0       # 一戶連同公共空間的樓地板面積（推估）


def tall_area(fl: int, units: int) -> float:
    """同一門牌點的戶數 ÷ 樓層＝每層幾戶，推估大樓的底面積。"""
    return min(520.0, max(110.0, units / fl * UNIT_M2))


def has_units(fl: int, units: int) -> bool:
    """戶數撐得起這個樓層數，才相信真有這棟大樓。"""
    return units >= 0.6 * fl


def join_tall(blds: list[dict], gap: float) -> list[dict]:
    """同一棟大樓有好幾個門牌點，會被切成好幾塊。相鄰、樓層差一層以內的併回一塊。"""
    from shapely import STRtree
    from shapely.ops import unary_union
    tall = [b for b in blds if (b.get("f") or 0) >= TALL]
    if len(tall) < 2:
        return blds
    geoms = [b["g"].buffer(gap, join_style="mitre") for b in tall]
    tree = STRtree(geoms)
    boss = list(range(len(tall)))

    def top(i):
        while boss[i] != i:
            boss[i] = boss[boss[i]]
            i = boss[i]
        return i

    for i, g in enumerate(geoms):
        for j in tree.query(g):
            if j > i and abs(tall[i]["f"] - tall[j]["f"]) <= 1 and g.intersection(geoms[j]).area > 0.8 * gap:
                boss[top(j)] = top(i)
    groups = defaultdict(list)
    for i in range(len(tall)):
        groups[top(i)].append(i)
    out = [b for b in blds if (b.get("f") or 0) < TALL]
    for ids in groups.values():
        lead = max((tall[i] for i in ids), key=lambda b: (b.get("units") or 0, b["area"]))
        if len(ids) == 1:
            out.append(lead)
            continue
        u = unary_union([geoms[i] for i in ids]).buffer(-gap, join_style="mitre")
        for p in (u.geoms if hasattr(u, "geoms") else [u]):
            if p.geom_type == "Polygon" and p.area >= 12.0:
                p = p.simplify(0.15)
                out.append(dict(lead, g=p, area=p.area, units=sum(tall[i].get("units") or 0 for i in ids)))
    return out


def _get_taipei_permits():
    global _PERMIT_CACHE
    if _PERMIT_CACHE is not None:
        return _PERMIT_CACHE
    if not PERMIT_SHP.exists():
        _PERMIT_CACHE = []
        return _PERMIT_CACHE
    import geopandas as gpd
    from shapely.validation import make_valid

    gdf = gpd.read_file(PERMIT_SHP).to_crs("EPSG:4326")
    out = []
    for _, row in gdf.iterrows():
        fl = parse_permit_floor(row.get("bud_floor"))
        g = row.geometry
        if fl and fl >= 2 and g is not None and not g.is_empty:
            if not g.is_valid:
                g = make_valid(g)
            out.append((g.bounds, fl, g))
    _PERMIT_CACHE = out
    return _PERMIT_CACHE


def ensure_indices() -> None:
    import duckdb
    IDX_DIR.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect()
    con.execute("LOAD spatial; SET threads=4;")

    if not (V3_BY_X / "_DONE").exists():
        if V3_BY_X.exists():
            shutil.rmtree(V3_BY_X)
        V3_BY_X.mkdir(parents=True, exist_ok=True)
        log("依 z12 經度帶切分 v3 建物圖磚索引...")
        t0 = time.time()
        con.execute(f"""
            COPY (
              WITH raw AS (
                SELECT
                  mvt_id, h, f, src, t, bp,
                  ST_Transform(geom, 'EPSG:3857', 'EPSG:4326', always_xy := true) AS g4326
                FROM ST_Read('{V3_PM}', layer='buildings', open_options=['CLIP=NO'])  -- 預設會把建物裁到圖磚邊
                QUALIFY ROW_NUMBER() OVER (PARTITION BY mvt_id) = 1
              )
              SELECT
                CAST(FLOOR(((ST_XMin(g4326) + ST_XMax(g4326)) * 0.5 + 180.0) / 360.0 * {2 ** ZB}) AS INTEGER) AS tx,
                mvt_id, h, f, src, t, bp,
                ST_XMin(g4326) AS xmin, ST_YMin(g4326) AS ymin,
                ST_XMax(g4326) AS xmax, ST_YMax(g4326) AS ymax,
                ST_AsWKB(g4326) AS wkb
              FROM raw
            ) TO '{V3_BY_X}' (FORMAT PARQUET, PARTITION_BY (tx), COMPRESSION ZSTD);
        """)
        (V3_BY_X / "_DONE").write_text("ok")
        log(f"v3 建物切分完成（{time.time() - t0:.1f}s）")

    if not (ROADS_BY_X / "_DONE").exists():
        if ROADS_BY_X.exists():
            shutil.rmtree(ROADS_BY_X)
        ROADS_BY_X.mkdir(parents=True, exist_ok=True)
        log("依 z12 經度帶切分 OSM 道路索引（供門牌補屋對齊道路）...")
        t0 = time.time()
        con.execute(f"""
            COPY (
              WITH raw AS (
                SELECT
                  mvt_id,
                  ST_Transform(geom, 'EPSG:3857', 'EPSG:4326', always_xy := true) AS g4326
                FROM ST_Read('{OSM_PM}', layer='roads', open_options=['CLIP=NO'])
                QUALIFY ROW_NUMBER() OVER (PARTITION BY mvt_id) = 1
              )
              SELECT
                CAST(FLOOR(((ST_XMin(g4326) + ST_XMax(g4326)) * 0.5 + 180.0) / 360.0 * {2 ** ZB}) AS INTEGER) AS tx,
                ST_XMin(g4326) AS xmin, ST_YMin(g4326) AS ymin,
                ST_XMax(g4326) AS xmax, ST_YMax(g4326) AS ymax,
                ST_AsWKB(g4326) AS wkb
              FROM raw
            ) TO '{ROADS_BY_X}' (FORMAT PARQUET, PARTITION_BY (tx), COMPRESSION ZSTD);
        """)
        (ROADS_BY_X / "_DONE").write_text("ok")
        log(f"OSM 道路切分完成（{time.time() - t0:.1f}s）")

    if not (ADDR_BY_X / "_DONE").exists():
        if ADDR_BY_X.exists():
            shutil.rmtree(ADDR_BY_X)
        ADDR_BY_X.mkdir(parents=True, exist_ok=True)
        log("依 z12 經度帶切分全臺門牌索引...")
        t0 = time.time()
        con.execute(f"""
            COPY (
              SELECT tx, lon, lat, max_floor, units, county
              FROM read_parquet('{ADDR_PQ}')
            ) TO '{ADDR_BY_X}' (FORMAT PARQUET, PARTITION_BY (tx), COMPRESSION ZSTD);
        """)
        (ADDR_BY_X / "_DONE").write_text("ok")
        log(f"門牌切分完成（{time.time() - t0:.1f}s）")


def _cluster_distinct_fast(pts: list[dict], min_dist: float = 4.0) -> list[dict]:
    """空間網格加速 O(N) 聚類：將距離 < min_dist 的門牌聚成單一代表點。"""
    if not pts:
        return []
    ordered = sorted(pts, key=lambda p: (p["max_floor"] or 0, p["units"]), reverse=True)
    cell_sz = min_dist
    grid: dict[tuple[int, int], list[dict]] = defaultdict(list)
    kept = []
    md2 = min_dist * min_dist
    for p in ordered:
        gx, gy = int(math.floor(p["x"] / cell_sz)), int(math.floor(p["y"] / cell_sz))
        merged = False
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for k in grid.get((gx + dx, gy + dy), ()):
                    if (p["x"] - k["x"]) ** 2 + (p["y"] - k["y"]) ** 2 < md2:
                        k["units"] += p["units"]
                        if p["max_floor"] and (not k["max_floor"] or p["max_floor"] > k["max_floor"]):
                            k["max_floor"] = p["max_floor"]
                        merged = True
                        break
                if merged:
                    break
            if merged:
                break
        if not merged:
            rec = dict(p)
            kept.append(rec)
            grid[(gx, gy)].append(rec)
    return kept


def widen_tall(pieces: list[dict]) -> list[dict]:
    """切塊後仍比戶數該有的底面積小很多的大樓，把相鄰、沒有樓層資料的碎塊併進來。"""
    for b in sorted((p for p in pieces if p.get("sure") and (p["f"] or 0) >= TALL), key=lambda p: -p["f"]):
        want = 0.8 * tall_area(b["f"], b["units"])
        while b["area"] < want:
            near = b["g"].buffer(0.42, join_style="mitre")
            side = [(near.intersection(q["g"]).area, i) for i, q in enumerate(pieces) if q is not b and not q.get("gone") and not q["sure"] and near.intersects(q["g"])]
            if not side or max(side)[0] < 0.2:
                break
            q = pieces[max(side)[1]]
            g = near.union(q["g"].buffer(0.42, join_style="mitre")).buffer(-0.42, join_style="mitre")
            if g.geom_type != "Polygon":
                break
            q["gone"] = True
            b["g"], b["area"] = g, g.area
    return [p for p in pieces if not p.get("gone")]


def _nearest_road_angle(pt, road_tree, roads) -> float | None:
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


def _read_strip(base_dir: Path, x: int, sql_tail: str, params: list):
    import duckdb
    files = []
    for tx in (x - 1, x, x + 1):
        d = base_dir / f"tx={tx}"
        if d.exists():
            files.extend(str(p) for p in d.glob("*.parquet"))
    if not files:
        return []
    con = duckdb.connect()
    return con.execute(sql_tail, [files] + params).fetchall()


def process_block(x: int, y: int, force: bool = False) -> dict:
    import numpy as np
    from pyproj import Transformer
    from shapely import STRtree, wkb as swkb
    from shapely import transform as stransform
    from shapely.affinity import rotate
    from shapely.geometry import MultiPoint, Point, Polygon, box, mapping
    from shapely.ops import voronoi_diagram
    from shapely.validation import make_valid

    dst = V4_DIR / f"b_{x}_{y}.geojsonl"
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

    # 1) 讀取區塊內（含邊緣緩衝）v3 建物
    v3_rows = _read_strip(
        V3_BY_X, x,
        "SELECT mvt_id, h, f, src, t, bp, wkb FROM read_parquet(?) WHERE xmax >= ? AND xmin <= ? AND ymax >= ? AND ymin <= ?",
        [W, E, S, N],
    )
    blds_mine = []
    blds_ctx_geoms = []
    for mid, h, fl, src, t_name, bp, wb in v3_rows:
        try:
            g_xy = xy(swkb.loads(bytes(wb)))
        except Exception:
            continue
        if not g_xy.is_valid:
            g_xy = make_valid(g_xy)
        polys = [p for p in (g_xy.geoms if hasattr(g_xy, "geoms") else [g_xy]) if p.geom_type == "Polygon" and p.area >= 4.0]
        for p_xy in polys:
            blds_ctx_geoms.append(p_xy)
            c = p_xy.centroid
            lo, la = to_ll.transform(c.x, c.y)
            if w <= lo < e and s <= la < n:
                blds_mine.append({
                    "h": round(float(h), 1), "f": fl, "src": src or "gba",
                    "t": t_name, "bp": bp, "g": p_xy, "area": p_xy.area,
                })

    # 2) 讀取門牌點
    addr_rows = _read_strip(
        ADDR_BY_X, x,
        "SELECT lon, lat, max_floor, units FROM read_parquet(?) WHERE lon >= ? AND lon <= ? AND lat >= ? AND lat <= ?",
        [W, E, S, N],
    )

    # 快速通道：此區塊完全沒有門牌資料且不在臺北市建照範圍 → 原樣直出 v3 建物
    in_taipei = (E >= 121.44 and W <= 121.67 and N >= 24.95 and S <= 25.22)
    if not addr_rows and not in_taipei:
        base_id = (x * 4096 + y) * 1_000_000
        lines = []
        blds_mine.sort(key=lambda r: (round(r["g"].centroid.y, 1), round(r["g"].centroid.x, 1)))
        for i, b in enumerate(blds_mine):
            g_ll = ll(b["g"])
            geom = mapping(g_ll)
            geom["coordinates"] = [[[round(c[0], 7), round(c[1], 7)] for c in ring] for ring in geom["coordinates"]]
            props = {k: v for k, v in (("h", b["h"]), ("f", b.get("f")), ("src", b["src"]), ("t", b.get("t")), ("bp", b.get("bp"))) if v is not None}
            lines.append(json.dumps({"type": "Feature", "id": base_id + i, "properties": props, "geometry": geom}, ensure_ascii=False, separators=(",", ":")))
        atomic_write(dst, "\n".join(lines) + ("\n" if lines else ""))
        info = {"buildings": len(lines), "permit_fix": 0, "addr_h_fix": 0, "voro_blobs": 0, "voro_pieces": 0, "synth": 0, "synth_fl": 0}
        mark_done(dst, info)
        return info

    # 轉換門牌至局部座標
    addr_pts = []
    if addr_rows:
        lons = np.array([r[0] for r in addr_rows], dtype=np.float64)
        lats = np.array([r[1] for r in addr_rows], dtype=np.float64)
        xs, ys = to_xy.transform(lons, lats)
        for i, (_, _, mfl, units) in enumerate(addr_rows):
            px, py = float(xs[i]), float(ys[i])
            addr_pts.append({
                "x": px, "y": py, "lon": float(lons[i]), "lat": float(lats[i]),
                "max_floor": int(mfl) if mfl is not None else None,
                "units": int(units), "pt": Point(px, py),
                "in_core": (w <= lons[i] < e and s <= lats[i] < n),
            })

    addr_geoms = [p["pt"] for p in addr_pts]
    addr_tree = STRtree(addr_geoms) if addr_geoms else None

    # 臺北市建照套繪（僅在臺北市範圍內啟用）
    permits = []
    if in_taipei:
        for bnds, fl, g_ll in _get_taipei_permits():
            if bnds[2] < W or bnds[0] > E or bnds[3] < S or bnds[1] > N:
                continue
            g_xy = xy(g_ll)
            if not g_xy.is_empty:
                permits.append((fl, g_xy))
    permit_geoms = [p[1] for p in permits]
    permit_tree = STRtree(permit_geoms) if permit_geoms else None

    # 3) 實驗 1：高度校準（建照套繪 ＋ 門牌最高樓層）
    cnt_permit_fix = 0
    cnt_addr_h_fix = 0
    towers = []
    pods = [(Point(*to_xy.transform(*q["c"])), q) for q in json.loads(PODIUMS.read_text())["buildings"]] if in_taipei else []
    for b in blds_mine:
        src = b["src"]
        if src.startswith("tc114"):
            b["_addr_pts"] = []
            continue
        g = b["g"]
        old_h = b["h"]
        is_supertall = (b.get("bp") and b["bp"] >= 2) or (src == "ov_osm" and old_h >= 60.0)

        fl_addr = 0
        matched = []
        if addr_tree is not None:
            gb = g.buffer(2.2)
            for ai in addr_tree.query(gb):
                ap = addr_pts[ai]
                if gb.contains(ap["pt"]):
                    matched.append(ap)
                    if ap["max_floor"] and ap["max_floor"] > fl_addr and (ap["max_floor"] < TALL or has_units(ap["max_floor"], ap["units"])):
                        fl_addr = ap["max_floor"]
        b["_addr_pts"] = matched
        def spots(q):   # 塔樓位置，投影到這一區的公尺座標
            ax, ay = to_xy.transform(*q["c"])
            return [Polygon([(ax + u, ay + v) for u, v in tw["p"]]) for tw in q["towers"]]

        pod = next((q for pt, q in pods if g.area > 2500 and g.convex_hull.contains(pt)
                    and (not is_supertall or any(g.buffer(3.0).intersection(t).area > 0.3 * t.area for t in spots(q)))), None)
        if pod:   # 逐棟量過的「裙樓＋塔樓」
            rest = g
            for tw, spot in zip(pod["towers"], spots(pod)):
                p = g.buffer(3.0).intersection(spot)
                if p.area <= 0.3 * spot.area:   # 這座塔樓已有自己的輪廓
                    continue
                p = max((k for k in (p.geoms if hasattr(p, "geoms") else [p]) if k.geom_type == "Polygon"), key=lambda k: k.area)
                towers.append({"h": tw.get("h") or round(tw["f"] * 3.2, 1), "f": tw["f"], "src": "v4_permit", "t": None, "bp": None, "g": p, "area": p.area})
                rest = rest.difference(p.buffer(0.02, join_style="mitre"))
                cnt_permit_fix += 1
            for p in (rest.geoms if hasattr(rest, "geoms") else [rest]):
                if p.geom_type == "Polygon" and p.area >= 12.0:
                    towers.append({"h": round(pod["rest_f"] * 3.2, 1), "f": pod["rest_f"], "src": "ov_est", "t": None, "bp": None, "g": p, "area": p.area})
            b["g"] = None
            continue
        if is_supertall:
            continue

        fl_permit = 0
        part = []   # 建照只蓋住這棟的一部分
        if permit_tree is not None:
            for pi in permit_tree.query(g):
                pg = permit_geoms[pi]
                ia = g.intersection(pg).area if g.intersects(pg) else 0.0
                if ia >= 0.6 * g.area:
                    fl_permit = max(fl_permit, permits[pi][0])
                elif ia >= 0.35 * pg.area and ia >= 60.0:
                    part.append((permits[pi][0], pg))
        # 塔樓只長在建照的範圍上，其餘是裙樓或隔壁，保留原本的高度
        if not fl_permit and part:
            rest = g
            for fl, pg in sorted(part, key=lambda q: -q[0]):
                if abs(fl * 3.2 - old_h) < 2.5:
                    continue
                cut = rest.intersection(pg).buffer(-0.6, join_style="mitre").buffer(0.6, join_style="mitre")
                for p in (cut.geoms if hasattr(cut, "geoms") else [cut]):
                    if p.geom_type == "Polygon" and p.area >= 60.0:
                        towers.append({"h": round(fl * 3.2, 1), "f": fl, "src": "v4_permit", "t": b.get("t"), "bp": None, "g": p, "area": p.area})
                        rest = rest.difference(p.buffer(0.02, join_style="mitre"))
                        cnt_permit_fix += 1
            if rest is not g:
                left = rest.buffer(-0.6, join_style="mitre").buffer(0.6, join_style="mitre")
                left = [p for p in (left.geoms if hasattr(left, "geoms") else [left]) if p.geom_type == "Polygon" and p.area >= 12.0]
                b["g"] = max(left, key=lambda p: p.area) if left else None
                for p in left:
                    if p is not b["g"]:
                        towers.append({"h": old_h, "f": b["f"], "src": src, "t": None, "bp": None, "g": p, "area": p.area})
                if b["g"] is not None:
                    b["area"] = b["g"].area
                b["_addr_pts"] = []   # 門牌樓層可能屬於塔樓，不拿來改裙樓
                continue

        if fl_permit >= 2:
            new_h = round(fl_permit * 3.2, 1)
            if abs(new_h - old_h) >= 2.5:
                b["h"] = new_h
                b["f"] = fl_permit
                b["src"] = "v4_permit"
                cnt_permit_fix += 1
        elif fl_addr >= 2:
            new_h = round(fl_addr * 3.2, 1)
            if src == "ov_est" or (src != "ov_osm" and (fl_addr >= 3 or new_h > old_h + 2.0)):
                if abs(new_h - old_h) >= 2.0:
                    b["h"] = new_h
                    b["f"] = fl_addr
                    b["src"] = "v4_addr_h"
                    cnt_addr_h_fix += 1

    # 4) 實驗 2A：Voronoi 切分殘留 GBA 大糊塊
    blds_mine = [b for b in blds_mine if b["g"] is not None]
    final_blds = list(towers)
    cnt_voro_blobs = 0
    cnt_voro_pieces = 0
    for b in blds_mine:
        is_gba_blob = (not b["src"].startswith(("tc114", "ov_", "v4_permit"))) and b["area"] >= 320.0
        if is_gba_blob and len(b["_addr_pts"]) >= 3:
            distinct = _cluster_distinct_fast(b["_addr_pts"], 3.8)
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
                            sfl = su = 0
                            for dp in distinct:
                                if cell.contains(dp["pt"]) and dp["max_floor"] and (dp["max_floor"] < TALL or has_units(dp["max_floor"], dp["units"])):
                                    sfl, su = max(sfl, dp["max_floor"]), su + dp["units"]
                            sh = round(sfl * 3.2, 1) if sfl >= 2 else b["h"]
                            pieces.append({
                                "h": sh, "f": sfl if sfl >= 2 else b["f"], "src": "v4_voro",
                                "t": b.get("t"), "bp": None, "g": sp, "area": sp.area, "units": su, "sure": sfl >= 2,
                            })
                    pieces = widen_tall(join_tall(pieces, 0.24))
                    if len(pieces) >= 1:
                        cnt_voro_blobs += 1
                        cnt_voro_pieces += len(pieces)
                        final_blds.extend(pieces)
                        continue
                except Exception:
                    pass
        final_blds.append(b)

    # 5) 實驗 2B：未覆蓋門牌點補齊（含澎湖／金門）
    cnt_synth = 0
    cnt_synth_fl = 0
    if addr_pts:
        exist_geoms = blds_ctx_geoms
        exist_tree = STRtree(exist_geoms) if exist_geoms else None
        distinct_all = _cluster_distinct_fast(addr_pts, 4.2)
        # 社區的門牌點常打在大門或中庭。旁邊已經有高度相近的大樓，就是同一棟，不再補一棟
        tall_blds = [b for b in final_blds if b["area"] >= 150.0 and b["h"] >= 0.75 * TALL * 3.2]
        tall_tree = STRtree([b["g"] for b in tall_blds]) if tall_blds else None

        def has_tower(p) -> bool:
            fl = p["max_floor"] or 0
            return fl >= TALL and tall_tree is not None and any(
                tall_blds[k]["h"] >= 0.75 * fl * 3.2 for k in tall_tree.query(p["pt"], predicate="dwithin", distance=12.0))

        uncovered = []
        for p in distinct_all:
            if not p["in_core"]:
                continue
            if exist_tree is not None:
                hit = False
                for ei in exist_tree.query(p["pt"].buffer(4.5)):
                    if exist_geoms[ei].distance(p["pt"]) < 4.0:
                        hit = True
                        break
                if hit:
                    continue
            if has_tower(p):
                continue
            uncovered.append(p)

        if uncovered:
            # 僅在確實有未覆蓋門牌時才載入 OSM 道路
            road_rows = _read_strip(
                ROADS_BY_X, x,
                "SELECT wkb FROM read_parquet(?) WHERE xmax >= ? AND xmin <= ? AND ymax >= ? AND ymin <= ?",
                [W, E, S, N],
            )
            roads = []
            for (wb,) in road_rows:
                try:
                    rg = xy(swkb.loads(bytes(wb)))
                except Exception:
                    continue
                if rg.geom_type == "LineString" and rg.length >= 4.0:
                    roads.append(rg)
                elif hasattr(rg, "geoms"):
                    for sg in rg.geoms:
                        if sg.geom_type == "LineString" and sg.length >= 4.0:
                            roads.append(sg)
            road_tree = STRtree(roads) if roads else None
            road_buf = [r.buffer(2.4, cap_style="flat") for r in roads]
            road_buf_tree = STRtree(road_buf) if road_buf else None

            unc_pts = [p["pt"] for p in uncovered]
            unc_tree = STRtree(unc_pts)
            # 25 m 空間格加速已生成示意屋的重疊檢查（O(1) 查詢）
            synth_grid: dict[tuple[int, int], list] = defaultdict(list)

            uncovered.sort(key=lambda p: (p["max_floor"] or 0, p["units"]), reverse=True)
            tall_grid: dict[tuple[int, int], list] = defaultdict(list)
            synth = []
            for p in uncovered:
                cell = (int(math.floor(p["x"] / 25.0)), int(math.floor(p["y"] / 25.0)))
                if any(t.contains(p["pt"]) for t in tall_grid.get(cell, ())):
                    continue   # 這個門牌就在剛畫好的大樓裡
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
                if fl and fl >= TALL and not has_units(fl, p["units"]):
                    fl = None   # 只有一兩戶卻登記高樓層，多半是坐標放錯
                if fl and fl >= TALL:
                    w_m = math.sqrt(tall_area(fl, p["units"]) / 0.92)
                    for j in unc_tree.query(p["pt"].buffer(20.0)):   # 不蓋到旁邊有自己樓層的房子
                        q = uncovered[j]
                        if q["max_floor"] and q["max_floor"] != fl:
                            w_m = min(w_m, max(10.0, 2 * (math.hypot(q["x"] - p["x"], q["y"] - p["y"]) - 2.5)))
                    d_m = max(10.0, w_m * 0.92)
                elif fl and fl >= 3:
                    w_m = min(13.0, max(6.5, nn_d * 0.84))
                    d_m = min(13.0, max(8.5, w_m * 1.15))
                else:
                    w_m = min(10.5, max(4.6, nn_d * 0.84))
                    d_m = min(12.5, max(7.2, w_m * 1.32))

                rect = box(p["x"] - w_m / 2, p["y"] - d_m / 2, p["x"] + w_m / 2, p["y"] + d_m / 2)
                poly = rotate(rect, ang, origin=(p["x"], p["y"]))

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

                if f_val >= TALL:
                    for gx in range(bx0, bx1 + 1):
                        for gy in range(by0, by1 + 1):
                            tall_grid[(gx, gy)].append(best_p)
                synth.append({
                    "h": h_val, "f": f_val, "src": "v4_addr",
                    "t": None, "bp": None, "g": best_p, "area": best_p.area, "units": p["units"],
                })
                cnt_synth += 1

            towers = join_tall(synth, 0.4)
            for b in towers:
                # 併完仍不到 80 m² 卻有 9 層以上：門牌點落在社區大門或通道，本體在旁邊，這裡只留門房
                if b["f"] >= 9 and b["area"] < 80.0:
                    b["h"], b["f"] = 3.5, 1
            final_blds.extend(towers)

    # 6) 寫出 GeoJSONSeq
    base_id = (x * 4096 + y) * 1_000_000
    final_blds.sort(key=lambda r: (round(r["g"].centroid.y, 1), round(r["g"].centroid.x, 1)))
    lines = []
    for i, b in enumerate(final_blds):
        g_ll = ll(b["g"])
        geom = mapping(g_ll)
        geom["coordinates"] = [[[round(c[0], 7), round(c[1], 7)] for c in ring] for ring in geom["coordinates"]]
        props = {k: v for k, v in (("h", b["h"]), ("f", b.get("f")), ("src", b["src"]), ("t", b.get("t")), ("bp", b.get("bp"))) if v is not None}
        lines.append(json.dumps({"type": "Feature", "id": base_id + i, "properties": props, "geometry": geom}, ensure_ascii=False, separators=(",", ":")))

    atomic_write(dst, "\n".join(lines) + ("\n" if lines else ""))
    info = {
        "buildings": len(lines),
        "permit_fix": cnt_permit_fix,
        "addr_h_fix": cnt_addr_h_fix,
        "voro_blobs": cnt_voro_blobs,
        "voro_pieces": cnt_voro_pieces,
        "synth": cnt_synth,
        "synth_fl": cnt_synth_fl,
    }
    mark_done(dst, info)
    return info


def discover_all_blocks() -> list[dict]:
    import duckdb
    blocks = {(b["x"], b["y"]) for b in json.loads(BLOCKS_JSON.read_text())}
    con = duckdb.connect()
    extra = con.execute(f"SELECT tx, ty FROM read_parquet('{ADDR_PQ}') GROUP BY tx, ty HAVING COUNT(*) >= 5").fetchall()
    added = 0
    for tx, ty in extra:
        if (int(tx), int(ty)) not in blocks:
            blocks.add((int(tx), int(ty)))
            added += 1
    log(f"區塊總數：{len(blocks)}（本島 528 ＋ 新增離島／邊緣 {added} 區塊）")
    return [{"x": x, "y": y} for x, y in sorted(blocks)]


def pack_v4(blocks: list[dict]) -> None:
    OUT_V4.mkdir(parents=True, exist_ok=True)
    TMP.mkdir(parents=True, exist_ok=True)
    files = [f"{V4_DIR.name}/b_{b['x']}_{b['y']}.geojsonl" for b in blocks if (WORK / f"{V4_DIR.name}/b_{b['x']}_{b['y']}.geojsonl").exists()]
    dst = OUT_V4 / "buildings_z14.pmtiles"
    part = f"{OUT_V4.name}/buildings_z14.part.pmtiles"
    attrib = (
        "Overture Maps Buildings 2026-11 (© OpenStreetMap ODbL + Shi et al. 2023 CC BY 4.0) "
        "+ GlobalBuildingAtlas (TUM, CC BY-NC 4.0) "
        "+ 臺中市政府 臺中市建物圖(114年版) + 臺北市建築執照套繪圖 + 各縣市門牌位置坐標開放資料（政府資料開放授權條款-第1版）"
    )
    log(f"tippecanoe 打包 buildings_z14.pmtiles (v4，{len(files)} 區塊)...")
    t0 = time.time()
    cmd = [
        "tippecanoe", "-o", part, "-l", "buildings", "--no-clipping",
        "-n", "Taiwan diorama buildings v4 (Taichung official + Overture + Address floors/Voronoi/Islands + GBA)",
        "-A", attrib,
        "-y", "h", "-y", "f", "-y", "src", "-y", "t", "-y", "bp",
    ] + TIPPE_COMMON + files
    subprocess.run(cmd, cwd=WORK, check=True)
    os.replace(WORK / part, dst)

    totals = defaultdict(int)
    for b in blocks:
        dp = Path(str(V4_DIR / f"b_{b['x']}_{b['y']}.geojsonl") + ".done")
        if dp.exists():
            for k, v in json.loads(dp.read_text()).items():
                totals[k] += v
    info = dict(totals, n_blocks=len(blocks), bytes=dst.stat().st_size, at=time.strftime("%Y-%m-%dT%H:%M:%S"))
    mark_done(dst, info)
    log(f"v4 打包完成（{time.time() - t0:.1f}s，{dst.stat().st_size / 1e6:.1f} MB）：{json.dumps(dict(totals), ensure_ascii=False)}")


def main() -> None:
    ap = argparse.ArgumentParser(description="建置全臺建物 v4（整合 16 縣市門牌坐標、臺北市建照套繪與澎湖金門離島）")
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--cleanup", action="store_true", help="打包後清理中間索引與區塊 geojsonl 以省空間")
    args = ap.parse_args()

    ensure_indices()
    V4_DIR.mkdir(parents=True, exist_ok=True)
    blocks = discover_all_blocks()
    todo = [b for b in blocks if args.force or not is_done(V4_DIR / f"b_{b['x']}_{b['y']}.geojsonl")]
    log(f"v4 建物區塊：待跑 {len(todo)}／{len(blocks)}（{args.workers} 路平行）")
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

    pack_v4(blocks)
    if args.cleanup:
        if IDX_DIR.exists():
            shutil.rmtree(IDX_DIR)
        for p in V4_DIR.glob("*.geojsonl"):
            p.unlink(missing_ok=True)
        log("已清理 v4_idx 與 buildings_v4/*.geojsonl 中間檔以釋放磁碟空間")


if __name__ == "__main__":
    main()
